import type {
  AuditEventDto,
  ChatMessageDto,
  CreateEdgeRequest,
  CreateNodeRequest,
  CreateNodeResponse,
  DeleteNodeResponse,
  EdgeDto,
  GraphSnapshotDto,
  NodeDto,
  RestoreNodeRequest,
  RestoreNodeResponse,
  UpdateEdgeRequest,
  UpdateNodeRequest,
  UserDto,
} from '../types/graph';

export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors?: Record<string, string[]>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly title: string;
  readonly detail?: string;
  readonly problem?: ProblemDetails;

  constructor(status: number, title: string, detail?: string, problem?: ProblemDetails) {
    super(detail ? `${title}: ${detail}` : title);
    this.name = 'ApiError';
    this.status = status;
    this.title = title;
    this.detail = detail;
    this.problem = problem;
  }
}

export type AuthHeadersProvider = () => Promise<Record<string, string>>;

let registeredHeadersProvider: AuthHeadersProvider | null = null;

export function setApiAuthHeadersProvider(provider: AuthHeadersProvider | null): void {
  registeredHeadersProvider = provider;
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  const fallbackTitle = response.statusText || `HTTP ${response.status}`;
  const contentType = response.headers.get('content-type') ?? '';

  if (contentType.includes('json')) {
    try {
      const data = (await response.json()) as ProblemDetails;
      const title = data.title?.trim() || fallbackTitle;
      const firstValidationError = data.errors
        ? Object.values(data.errors).flat().find(Boolean)
        : undefined;
      const detail = data.detail?.trim() || firstValidationError;
      return new ApiError(data.status ?? response.status, title, detail, data);
    } catch {
      return new ApiError(response.status, fallbackTitle);
    }
  }

  try {
    const text = (await response.text()).trim();
    return new ApiError(response.status, text || fallbackTitle);
  } catch {
    return new ApiError(response.status, fallbackTitle);
  }
}

export interface ApiClient {
  getMe: () => Promise<UserDto>;
  getGraph: () => Promise<GraphSnapshotDto>;
  createNode: (req: CreateNodeRequest) => Promise<CreateNodeResponse>;
  updateNode: (id: string, req: UpdateNodeRequest) => Promise<NodeDto>;
  deleteNode: (id: string) => Promise<DeleteNodeResponse>;
  restoreNode: (id: string, restoreEdgeIds?: string[] | null) => Promise<RestoreNodeResponse>;
  createEdge: (req: CreateEdgeRequest) => Promise<EdgeDto>;
  updateEdge: (id: string, req: UpdateEdgeRequest) => Promise<EdgeDto>;
  deleteEdge: (id: string) => Promise<void>;
  restoreEdge: (id: string) => Promise<EdgeDto>;
  getChat: (limit?: number) => Promise<ChatMessageDto[]>;
  getAudit: (limit?: number) => Promise<AuditEventDto[]>;
}

export function createApiClient(getHeaders: AuthHeadersProvider): ApiClient {
  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const authHeaders = await getHeaders();
    const headers = new Headers(init.headers);

    for (const [key, value] of Object.entries(authHeaders)) {
      headers.set(key, value);
    }

    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const response = await fetch(path, {
      ...init,
      headers,
    });

    if (!response.ok) {
      throw await parseErrorResponse(response);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    if (!text) {
      return undefined as T;
    }

    return JSON.parse(text) as T;
  }

  return {
    getMe: () => request<UserDto>('/api/me'),
    getGraph: () => request<GraphSnapshotDto>('/api/graph'),
    createNode: (req: CreateNodeRequest) =>
      request<CreateNodeResponse>('/api/nodes', {
        method: 'POST',
        body: JSON.stringify(req),
      }),
    updateNode: (id: string, req: UpdateNodeRequest) =>
      request<NodeDto>(`/api/nodes/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(req),
      }),
    deleteNode: (id: string) =>
      request<DeleteNodeResponse>(`/api/nodes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    restoreNode: (id: string, restoreEdgeIds?: string[] | null) => {
      const body: RestoreNodeRequest = { restoreEdgeIds: restoreEdgeIds ?? null };
      return request<RestoreNodeResponse>(
        `/api/nodes/${encodeURIComponent(id)}/restore`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      );
    },
    createEdge: (req: CreateEdgeRequest) =>
      request<EdgeDto>('/api/edges', {
        method: 'POST',
        body: JSON.stringify(req),
      }),
    updateEdge: (id: string, req: UpdateEdgeRequest) =>
      request<EdgeDto>(`/api/edges/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(req),
      }),
    deleteEdge: (id: string) =>
      request<void>(`/api/edges/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    restoreEdge: (id: string) =>
      request<EdgeDto>(`/api/edges/${encodeURIComponent(id)}/restore`, {
        method: 'POST',
      }),
    getChat: (limit = 50) => {
      const params = new URLSearchParams({ limit: String(limit) });
      return request<ChatMessageDto[]>(`/api/chat?${params.toString()}`);
    },
    getAudit: (limit = 50) => {
      const params = new URLSearchParams({ limit: String(limit) });
      return request<AuditEventDto[]>(`/api/audit?${params.toString()}`);
    },
  };
}

const defaultClient = createApiClient(async () => {
  if (!registeredHeadersProvider) {
    throw new Error('API auth headers provider is not initialized.');
  }
  return registeredHeadersProvider();
});

export const getMe = defaultClient.getMe;
export const getGraph = defaultClient.getGraph;
export const createNode = defaultClient.createNode;
export const updateNode = defaultClient.updateNode;
export const deleteNode = defaultClient.deleteNode;
export const restoreNode = defaultClient.restoreNode;
export const createEdge = defaultClient.createEdge;
export const updateEdge = defaultClient.updateEdge;
export const deleteEdge = defaultClient.deleteEdge;
export const restoreEdge = defaultClient.restoreEdge;
export const getChat = defaultClient.getChat;
export const getAudit = defaultClient.getAudit;
