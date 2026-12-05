import { create } from 'zustand';
import {
  ALL_NODE_TYPES,
  type AuditEventDto,
  type ChatMessageDto,
  type EdgeDto,
  type GraphSnapshotDto,
  type NodeDto,
  type NodeType,
  type OnlineUserDto,
  type UserDto,
} from '../types/graph';
import type { UndoEntry } from './undoManager';

export type ConnectionState = 'connected' | 'reconnecting' | 'disconnected';
export type GraphMode = 'explore' | 'edit';
export type FocusDepth = 1 | 2;
export type ToastKind = 'info' | 'error' | 'success';

export interface SpawnCoords {
  x: number;
  y: number;
}

export interface ToastItem {
  id: string;
  kind: ToastKind;
  message: string;
}

export interface CustomHighlight {
  label: string;
  kind: 'path' | 'availability';
  nodeIds: string[];
  edgeIds: string[];
}

export interface ViewPresetInput {
  visibleTypes: Record<NodeType, boolean>;
  selectedNodeId?: string | null;
  focusDepth?: FocusDepth;
}

export interface GraphState {
  // Server data
  currentUser: UserDto | null;
  nodesById: Record<string, NodeDto>;
  edgesById: Record<string, EdgeDto>;
  onlineUsers: OnlineUserDto[];
  chatMessages: ChatMessageDto[];
  auditEvents: AuditEventDto[];
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];
  isUndoRedoBusy: boolean;
  connectionState: ConnectionState;

  // Local UI state
  mode: GraphMode;
  selectedNodeId: string | null;
  focusDepth: FocusDepth;
  visibleTypes: Record<NodeType, boolean>;
  showEdgeLabels: boolean;
  pinnedNodeIds: Record<string, boolean>;
  spawnHints: Record<string, SpawnCoords>;
  customHighlight: CustomHighlight | null;
  toasts: ToastItem[];

  // Actions
  setCurrentUser: (user: UserDto | null) => void;
  setGraphSnapshot: (snapshot: GraphSnapshotDto) => void;
  upsertNode: (node: NodeDto) => void;
  removeNode: (nodeId: string, removedEdgeIds?: readonly string[]) => void;
  upsertEdge: (edge: EdgeDto) => void;
  removeEdge: (edgeId: string) => void;
  setMode: (mode: GraphMode) => void;
  selectNode: (nodeId: string | null) => void;
  setFocusDepth: (depth: FocusDepth) => void;
  toggleVisibleType: (nodeType: NodeType) => void;
  showAllTypes: () => void;
  applyViewPreset: (preset: ViewPresetInput) => void;
  setCustomHighlight: (highlight: CustomHighlight | null) => void;
  clearCustomHighlight: () => void;
  setShowEdgeLabels: (show: boolean) => void;
  togglePinNode: (nodeId: string) => void;
  clearAllPins: () => void;
  setSpawnHint: (key: string, coords: SpawnCoords) => void;
  consumeSpawnHint: (key: string) => SpawnCoords | undefined;
  setOnlineUsers: (users: OnlineUserDto[]) => void;
  setChatMessages: (messages: ChatMessageDto[]) => void;
  appendChatMessage: (message: ChatMessageDto) => void;
  setAuditEvents: (events: AuditEventDto[]) => void;
  prependAuditEvent: (event: AuditEventDto) => void;
  pushUndoEntry: (entry: UndoEntry) => void;
  setUndoRedoBusy: (busy: boolean) => void;
  applyUndoResult: (entry: UndoEntry, pushToRedo: boolean) => void;
  applyRedoResult: (entry: UndoEntry, pushToUndo: boolean) => void;
  setConnectionState: (connectionState: ConnectionState) => void;
  addToast: (kind: ToastKind, message: string) => string;
  dismissToast: (id: string) => void;
  resetSession: () => void;
}

function createAllVisibleTypes(): Record<NodeType, boolean> {
  const record = {} as Record<NodeType, boolean>;
  for (const nodeType of ALL_NODE_TYPES) {
    record[nodeType] = true;
  }
  return record;
}

function createToastId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `toast-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

const MAX_AUDIT_EVENTS = 100;
const MAX_UNDO_STACK = 30;

const INITIAL_DATA_AND_UI = {
  currentUser: null as UserDto | null,
  nodesById: {} as Record<string, NodeDto>,
  edgesById: {} as Record<string, EdgeDto>,
  onlineUsers: [] as OnlineUserDto[],
  chatMessages: [] as ChatMessageDto[],
  auditEvents: [] as AuditEventDto[],
  undoStack: [] as UndoEntry[],
  redoStack: [] as UndoEntry[],
  isUndoRedoBusy: false,
  connectionState: 'disconnected' as ConnectionState,
  mode: 'explore' as GraphMode,
  selectedNodeId: null as string | null,
  focusDepth: 1 as FocusDepth,
  showEdgeLabels: true,
  pinnedNodeIds: {} as Record<string, boolean>,
  spawnHints: {} as Record<string, SpawnCoords>,
  customHighlight: null as CustomHighlight | null,
  toasts: [] as ToastItem[],
};

export const useGraphStore = create<GraphState>((set, get) => ({
  ...INITIAL_DATA_AND_UI,
  visibleTypes: createAllVisibleTypes(),

  setCurrentUser: (user) => set({ currentUser: user }),

  setGraphSnapshot: (snapshot) =>
    set((state) => {
      const nodesById: Record<string, NodeDto> = {};
      for (const node of snapshot.nodes) {
        nodesById[node.id] = node;
      }

      const edgesById: Record<string, EdgeDto> = {};
      for (const edge of snapshot.edges) {
        if (nodesById[edge.sourceNodeId] && nodesById[edge.targetNodeId]) {
          edgesById[edge.id] = edge;
        }
      }

      const selectedNodeId =
        state.selectedNodeId && nodesById[state.selectedNodeId] ? state.selectedNodeId : null;

      const pinnedNodeIds: Record<string, boolean> = {};
      for (const [nodeId, pinned] of Object.entries(state.pinnedNodeIds)) {
        if (pinned && nodesById[nodeId]) {
          pinnedNodeIds[nodeId] = true;
        }
      }

      return {
        nodesById,
        edgesById,
        selectedNodeId,
        pinnedNodeIds,
      };
    }),

  upsertNode: (node) =>
    set((state) => ({
      nodesById: {
        ...state.nodesById,
        [node.id]: node,
      },
    })),

  removeNode: (nodeId, removedEdgeIds = []) =>
    set((state) => {
      const hasNode = nodeId in state.nodesById;
      const removedSet = new Set(removedEdgeIds);
      let edgesChanged = false;
      const nextEdgesById: Record<string, EdgeDto> = {};

      for (const [edgeId, edge] of Object.entries(state.edgesById)) {
        if (
          removedSet.has(edgeId) ||
          edge.sourceNodeId === nodeId ||
          edge.targetNodeId === nodeId
        ) {
          edgesChanged = true;
          continue;
        }
        nextEdgesById[edgeId] = edge;
      }

      if (
        !hasNode &&
        !edgesChanged &&
        state.selectedNodeId !== nodeId &&
        !(nodeId in state.pinnedNodeIds) &&
        !(nodeId in state.spawnHints)
      ) {
        return state;
      }

      const nextNodesById = { ...state.nodesById };
      delete nextNodesById[nodeId];

      const nextPinnedNodeIds = { ...state.pinnedNodeIds };
      delete nextPinnedNodeIds[nodeId];

      const nextSpawnHints = { ...state.spawnHints };
      delete nextSpawnHints[nodeId];

      return {
        nodesById: nextNodesById,
        edgesById: edgesChanged ? nextEdgesById : state.edgesById,
        selectedNodeId: state.selectedNodeId === nodeId ? null : state.selectedNodeId,
        pinnedNodeIds: nextPinnedNodeIds,
        spawnHints: nextSpawnHints,
      };
    }),

  upsertEdge: (edge) =>
    set((state) => ({
      edgesById: {
        ...state.edgesById,
        [edge.id]: edge,
      },
    })),

  removeEdge: (edgeId) =>
    set((state) => {
      if (!(edgeId in state.edgesById)) {
        return state;
      }
      const nextEdgesById = { ...state.edgesById };
      delete nextEdgesById[edgeId];
      return { edgesById: nextEdgesById };
    }),

  setMode: (mode) => set({ mode }),

  selectNode: (nodeId) =>
    set((state) => ({
      selectedNodeId: nodeId,
      customHighlight: nodeId !== null ? null : state.customHighlight,
    })),

  setFocusDepth: (depth) => set({ focusDepth: depth }),

  toggleVisibleType: (nodeType) =>
    set((state) => ({
      visibleTypes: {
        ...state.visibleTypes,
        [nodeType]: !state.visibleTypes[nodeType],
      },
    })),

  showAllTypes: () => set({ visibleTypes: createAllVisibleTypes() }),

  applyViewPreset: ({ visibleTypes, selectedNodeId, focusDepth }) =>
    set((state) => {
      const nextVisibleTypes = { ...visibleTypes };
      const nextFocusDepth = focusDepth ?? state.focusDepth;
      let nextSelectedNodeId = state.selectedNodeId;
      let nextCustomHighlight = state.customHighlight;

      if (selectedNodeId !== undefined) {
        nextSelectedNodeId =
          selectedNodeId && state.nodesById[selectedNodeId]
            ? selectedNodeId
            : null;
        if (nextSelectedNodeId !== null) {
          nextCustomHighlight = null;
        }
      }

      return {
        visibleTypes: nextVisibleTypes,
        selectedNodeId: nextSelectedNodeId,
        focusDepth: nextFocusDepth,
        customHighlight: nextCustomHighlight,
      };
    }),

  setCustomHighlight: (highlight) =>
    set((state) => ({
      customHighlight: highlight,
      selectedNodeId: highlight ? null : state.selectedNodeId,
    })),

  clearCustomHighlight: () => set({ customHighlight: null }),

  setShowEdgeLabels: (show) => set({ showEdgeLabels: show }),

  togglePinNode: (nodeId) =>
    set((state) => {
      const nextPinned = { ...state.pinnedNodeIds };
      if (nextPinned[nodeId]) {
        delete nextPinned[nodeId];
      } else {
        nextPinned[nodeId] = true;
      }
      return { pinnedNodeIds: nextPinned };
    }),

  clearAllPins: () => set({ pinnedNodeIds: {} }),

  setSpawnHint: (key, coords) =>
    set((state) => ({
      spawnHints: {
        ...state.spawnHints,
        [key]: coords,
      },
    })),

  consumeSpawnHint: (key) => {
    const hint = get().spawnHints[key];
    if (!hint) {
      return undefined;
    }
    set((state) => {
      if (!(key in state.spawnHints)) {
        return state;
      }
      const nextSpawnHints = { ...state.spawnHints };
      delete nextSpawnHints[key];
      return { spawnHints: nextSpawnHints };
    });
    return hint;
  },

  setOnlineUsers: (users) => set({ onlineUsers: users }),

  setChatMessages: (messages) =>
    set(() => {
      const seen = new Set<string>();
      const deduped: ChatMessageDto[] = [];
      for (const message of messages) {
        if (!seen.has(message.id)) {
          seen.add(message.id);
          deduped.push(message);
        }
      }
      return { chatMessages: deduped };
    }),

  appendChatMessage: (message) =>
    set((state) => {
      if (state.chatMessages.some((existing) => existing.id === message.id)) {
        return state;
      }
      return {
        chatMessages: [...state.chatMessages, message],
      };
    }),

  setAuditEvents: (events) =>
    set(() => {
      const seen = new Set<string>();
      const deduped: AuditEventDto[] = [];
      for (const event of events) {
        if (!seen.has(event.id)) {
          seen.add(event.id);
          deduped.push(event);
          if (deduped.length >= MAX_AUDIT_EVENTS) {
            break;
          }
        }
      }
      return { auditEvents: deduped };
    }),

  prependAuditEvent: (event) =>
    set((state) => {
      if (state.auditEvents.some((existing) => existing.id === event.id)) {
        return state;
      }
      return {
        auditEvents: [event, ...state.auditEvents].slice(0, MAX_AUDIT_EVENTS),
      };
    }),

  pushUndoEntry: (entry) =>
    set((state) => ({
      undoStack: [...state.undoStack, entry].slice(-MAX_UNDO_STACK),
      redoStack: [],
    })),

  setUndoRedoBusy: (busy) => set({ isUndoRedoBusy: busy }),

  applyUndoResult: (entry, pushToRedo) =>
    set((state) => {
      const idx = state.undoStack.lastIndexOf(entry);
      if (idx === -1) {
        return state;
      }
      const nextUndoStack = [
        ...state.undoStack.slice(0, idx),
        ...state.undoStack.slice(idx + 1),
      ];
      const nextRedoStack = pushToRedo
        ? [...state.redoStack, entry].slice(-MAX_UNDO_STACK)
        : state.redoStack;
      return {
        undoStack: nextUndoStack,
        redoStack: nextRedoStack,
      };
    }),

  applyRedoResult: (entry, pushToUndo) =>
    set((state) => {
      const idx = state.redoStack.lastIndexOf(entry);
      if (idx === -1) {
        return state;
      }
      const nextRedoStack = [
        ...state.redoStack.slice(0, idx),
        ...state.redoStack.slice(idx + 1),
      ];
      const nextUndoStack = pushToUndo
        ? [...state.undoStack, entry].slice(-MAX_UNDO_STACK)
        : state.undoStack;
      return {
        redoStack: nextRedoStack,
        undoStack: nextUndoStack,
      };
    }),

  setConnectionState: (connectionState) => set({ connectionState }),

  addToast: (kind, message) => {
    const id = createToastId();
    set((state) => ({
      toasts: [...state.toasts, { id, kind, message }],
    }));
    return id;
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id),
    })),

  resetSession: () =>
    set({
      ...INITIAL_DATA_AND_UI,
      visibleTypes: createAllVisibleTypes(),
    }),
}));
