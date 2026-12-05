export type NodeType =
  | 'Organization'
  | 'Office'
  | 'Department'
  | 'Client'
  | 'Project'
  | 'Person'
  | 'Software'
  | 'Skill';

export type EdgeType =
  | 'belongs_to'
  | 'works_on'
  | 'subproject_of'
  | 'uses'
  | 'has_skill';

export const ALL_NODE_TYPES: readonly NodeType[] = [
  'Organization',
  'Office',
  'Department',
  'Client',
  'Project',
  'Person',
  'Software',
  'Skill',
];

export const ALL_EDGE_TYPES: readonly EdgeType[] = [
  'belongs_to',
  'works_on',
  'subproject_of',
  'uses',
  'has_skill',
];

export interface UserDto {
  id: string;
  displayName: string;
  email: string;
  linkedPersonNodeId: string | null;
}

export interface NodeDto {
  id: string;
  type: NodeType;
  name: string;
  description: string | null;
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface EdgeDto {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  type: EdgeType;
  createdByUserId: string;
  createdAt: string;
}

export interface GraphSnapshotDto {
  nodes: NodeDto[];
  edges: EdgeDto[];
}

export interface InitialEdgeInput {
  otherNodeId: string;
  direction: 'outgoing' | 'incoming';
  type: EdgeType;
}

export interface CreateNodeRequest {
  type: NodeType;
  name: string;
  description?: string | null;
  initialEdge?: InitialEdgeInput | null;
}

export interface CreateNodeResponse {
  node: NodeDto;
  edge: EdgeDto | null;
}

export interface UpdateNodeRequest {
  type: NodeType;
  name: string;
  description?: string | null;
}

export interface DeleteNodeResponse {
  nodeId: string;
  removedEdgeIds: string[];
}

export interface CreateEdgeRequest {
  sourceNodeId: string;
  targetNodeId: string;
  type: EdgeType;
}

export interface UpdateEdgeRequest {
  type: EdgeType;
}

export interface OnlineUserDto {
  userId: string;
  displayName: string;
  email: string;
}

export interface ChatMessageDto {
  id: string;
  userId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export type AuditActionType =
  | 'NodeCreated'
  | 'NodeUpdated'
  | 'NodeDeleted'
  | 'NodeRestored'
  | 'EdgeCreated'
  | 'EdgeUpdated'
  | 'EdgeDeleted'
  | 'EdgeRestored';

export interface AuditEventDto {
  id: string;
  actorUserId: string;
  actorName: string;
  actionType: AuditActionType;
  entityType: string;
  entityId: string;
  entityLabel: string;
  beforeJson: string | null;
  afterJson: string | null;
  createdAt: string;
}

export interface RestoreNodeRequest {
  restoreEdgeIds?: string[] | null;
}

export interface RestoreNodeResponse {
  node: NodeDto;
  restoredEdges: EdgeDto[];
}

export type NodeShapeKind =
  | 'hexagon'
  | 'rounded-square'
  | 'diamond'
  | 'circle'
  | 'pill'
  | 'square'
  | 'octagon'
  | 'badge';

export interface NodeTypeMeta {
  label: string;
  color: string;
  fill: string;
  border: string;
  shape: NodeShapeKind;
}

export const NODE_TYPE_META: Record<NodeType, NodeTypeMeta> = {
  Organization: {
    label: 'Organization',
    color: '#818cf8',
    fill: 'rgba(99, 102, 241, 0.22)',
    border: '#818cf8',
    shape: 'hexagon',
  },
  Office: {
    label: 'Office',
    color: '#38bdf8',
    fill: 'rgba(56, 189, 248, 0.18)',
    border: '#38bdf8',
    shape: 'rounded-square',
  },
  Department: {
    label: 'Department',
    color: '#a78bfa',
    fill: 'rgba(167, 139, 250, 0.18)',
    border: '#a78bfa',
    shape: 'diamond',
  },
  Client: {
    label: 'Client',
    color: '#fbbf24',
    fill: 'rgba(251, 191, 36, 0.18)',
    border: '#fbbf24',
    shape: 'octagon',
  },
  Project: {
    label: 'Project',
    color: '#34d399',
    fill: 'rgba(52, 211, 153, 0.18)',
    border: '#34d399',
    shape: 'pill',
  },
  Person: {
    label: 'Person',
    color: '#f472b6',
    fill: 'rgba(244, 114, 182, 0.18)',
    border: '#f472b6',
    shape: 'circle',
  },
  Software: {
    label: 'Software',
    color: '#22d3ee',
    fill: 'rgba(34, 211, 238, 0.18)',
    border: '#22d3ee',
    shape: 'square',
  },
  Skill: {
    label: 'Skill',
    color: '#fb923c',
    fill: 'rgba(251, 146, 60, 0.18)',
    border: '#fb923c',
    shape: 'badge',
  },
};

export interface EdgeTypeMeta {
  label: string;
  displayLabel: string;
  color: string;
  strokeDasharray: string | null;
  hasArrow: boolean;
}

export const EDGE_TYPE_META: Record<EdgeType, EdgeTypeMeta> = {
  belongs_to: {
    label: 'belongs_to',
    displayLabel: 'belongs to',
    color: '#94a3b8',
    strokeDasharray: null,
    hasArrow: true,
  },
  works_on: {
    label: 'works_on',
    displayLabel: 'works on',
    color: '#34d399',
    strokeDasharray: null,
    hasArrow: true,
  },
  subproject_of: {
    label: 'subproject_of',
    displayLabel: 'subproject of',
    color: '#60a5fa',
    strokeDasharray: '6 4',
    hasArrow: true,
  },
  uses: {
    label: 'uses',
    displayLabel: 'uses',
    color: '#22d3ee',
    strokeDasharray: '3 3',
    hasArrow: true,
  },
  has_skill: {
    label: 'has_skill',
    displayLabel: 'has skill',
    color: '#fb923c',
    strokeDasharray: '2 4',
    hasArrow: true,
  },
};
