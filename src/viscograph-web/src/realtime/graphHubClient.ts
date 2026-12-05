import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';
import { getAudit, getChat, getGraph } from '../api/apiClient';
import type { AuthMode } from '../auth/AuthProvider';
import { useGraphStore } from '../store/useGraphStore';
import type {
  AuditEventDto,
  ChatMessageDto,
  DeleteNodeResponse,
  EdgeDto,
  NodeDto,
  OnlineUserDto,
} from '../types/graph';

const RECONNECT_DELAYS_MS = [0, 2000, 5000, 10000];
const GRAPH_HUB_PATH = '/hubs/graph';

export interface GraphHubConnectOptions {
  authMode: AuthMode;
  getSignalRToken: () => Promise<string | null>;
}

export interface GraphHubSession {
  dispose: () => void;
}

let activeConnection: HubConnection | null = null;

function isAbortError(err: unknown): boolean {
  if (!(err instanceof Error)) {
    return false;
  }
  const msg = err.message.toLowerCase();
  return (
    err.name === 'AbortError' ||
    msg.includes('stopped during negotiation') ||
    msg.includes('connection was stopped')
  );
}

/**
 * Starts a SignalR connection to `/hubs/graph` with automatic reconnect and
 * safe disposal across React StrictMode mount/unmount cycles.
 */
export function connectGraphHub({
  authMode,
  getSignalRToken,
}: GraphHubConnectOptions): GraphHubSession {
  let disposed = false;
  let connection: HubConnection | null = null;

  async function startSession(): Promise<void> {
    let builtConnection: HubConnection;

    if (authMode === 'DevMock') {
      const token = await getSignalRToken();
      if (disposed || !token) {
        return;
      }
      const url = `${GRAPH_HUB_PATH}?dev_user=${encodeURIComponent(token)}`;
      builtConnection = new HubConnectionBuilder()
        .withUrl(url)
        .withAutomaticReconnect(RECONNECT_DELAYS_MS)
        .configureLogging(LogLevel.Warning)
        .build();
    } else {
      builtConnection = new HubConnectionBuilder()
        .withUrl(GRAPH_HUB_PATH, {
          accessTokenFactory: async () => (await getSignalRToken()) ?? '',
        })
        .withAutomaticReconnect(RECONNECT_DELAYS_MS)
        .configureLogging(LogLevel.Warning)
        .build();
    }

    if (disposed) {
      return;
    }

    connection = builtConnection;
    activeConnection = builtConnection;

    builtConnection.on('NodeCreated', (node: NodeDto) => {
      if (!disposed) {
        useGraphStore.getState().upsertNode(node);
      }
    });

    builtConnection.on('NodeUpdated', (node: NodeDto) => {
      if (!disposed) {
        useGraphStore.getState().upsertNode(node);
      }
    });

    builtConnection.on('NodeDeleted', (payload: DeleteNodeResponse) => {
      if (!disposed) {
        useGraphStore
          .getState()
          .removeNode(payload.nodeId, payload.removedEdgeIds);
      }
    });

    builtConnection.on('EdgeCreated', (edge: EdgeDto) => {
      if (!disposed) {
        useGraphStore.getState().upsertEdge(edge);
      }
    });

    builtConnection.on('EdgeUpdated', (edge: EdgeDto) => {
      if (!disposed) {
        useGraphStore.getState().upsertEdge(edge);
      }
    });

    builtConnection.on('EdgeDeleted', (edgeId: string) => {
      if (!disposed) {
        useGraphStore.getState().removeEdge(edgeId);
      }
    });

    builtConnection.on('PresenceUpdated', (users: OnlineUserDto[]) => {
      if (!disposed) {
        useGraphStore.getState().setOnlineUsers(users);
      }
    });

    builtConnection.on('ChatMessageReceived', (message: ChatMessageDto) => {
      if (!disposed) {
        useGraphStore.getState().appendChatMessage(message);
      }
    });

    builtConnection.on('AuditEventCreated', (event: AuditEventDto) => {
      if (!disposed) {
        useGraphStore.getState().prependAuditEvent(event);
      }
    });

    builtConnection.onreconnecting(() => {
      if (!disposed) {
        useGraphStore.getState().setConnectionState('reconnecting');
      }
    });

    builtConnection.onreconnected(async () => {
      if (disposed) {
        return;
      }
      useGraphStore.getState().setConnectionState('connected');
      try {
        const [snapshot, messages, auditEvents] = await Promise.all([
          getGraph(),
          getChat(50),
          getAudit(50),
        ]);
        if (disposed) {
          return;
        }
        const store = useGraphStore.getState();
        store.setGraphSnapshot(snapshot);
        store.setChatMessages(messages);
        store.setAuditEvents(auditEvents);
      } catch (err) {
        if (!disposed) {
          useGraphStore
            .getState()
            .addToast(
              'error',
              err instanceof Error
                ? `Reconnect sync failed: ${err.message}`
                : 'Failed to sync workspace after reconnecting.',
            );
        }
      }
    });

    builtConnection.onclose(() => {
      if (activeConnection === builtConnection) {
        activeConnection = null;
      }
      if (!disposed) {
        useGraphStore.getState().setConnectionState('disconnected');
      }
    });

    try {
      await builtConnection.start();
      if (disposed) {
        await builtConnection.stop().catch(() => undefined);
        return;
      }
      useGraphStore.getState().setConnectionState('connected');
    } catch (err) {
      if (activeConnection === builtConnection) {
        activeConnection = null;
      }
      if (disposed || isAbortError(err)) {
        return;
      }
      useGraphStore.getState().setConnectionState('disconnected');
      useGraphStore
        .getState()
        .addToast(
          'error',
          err instanceof Error
            ? `Real-time sync disconnected: ${err.message}`
            : 'Unable to establish real-time SignalR connection.',
        );
    }
  }

  void startSession();

  return {
    dispose: () => {
      disposed = true;
      const conn = connection;
      connection = null;
      if (conn && activeConnection === conn) {
        activeConnection = null;
      }
      if (activeConnection === null) {
        useGraphStore.getState().setConnectionState('disconnected');
      }
      if (conn) {
        void conn.stop().catch(() => undefined);
      }
    },
  };
}

/**
 * Invokes `SendChatMessage` on the active SignalR hub connection.
 */
export async function sendChatMessage(content: string): Promise<void> {
  const trimmed = content.trim();
  if (!trimmed) {
    return;
  }

  const connection = activeConnection;
  if (!connection || connection.state !== HubConnectionState.Connected) {
    throw new Error('Cannot send message while real-time chat is disconnected.');
  }

  await connection.invoke('SendChatMessage', trimmed);
}
