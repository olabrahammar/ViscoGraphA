import {
  ApiError,
  deleteEdge,
  deleteNode,
  restoreEdge,
  restoreNode,
  updateEdge,
  updateNode,
} from '../api/apiClient';
import {
  EDGE_TYPE_META,
  type EdgeDto,
  type EdgeType,
  type NodeDto,
  type RestoreNodeResponse,
  type UpdateNodeRequest,
} from '../types/graph';
import { useGraphStore } from './useGraphStore';

export type UndoEntry =
  | { kind: 'createNode'; node: NodeDto; edge?: EdgeDto | null }
  | {
      kind: 'updateNode';
      nodeId: string;
      before: UpdateNodeRequest;
      after: UpdateNodeRequest;
    }
  | { kind: 'deleteNode'; node: NodeDto; removedEdgeIds: string[] }
  | { kind: 'createEdge'; edge: EdgeDto }
  | {
      kind: 'updateEdge';
      edgeId: string;
      beforeType: EdgeType;
      afterType: EdgeType;
    }
  | { kind: 'deleteEdge'; edge: EdgeDto };

export function describeUndoEntry(entry: UndoEntry): string {
  switch (entry.kind) {
    case 'createNode':
      return `create "${entry.node.name}"`;
    case 'updateNode':
      return `edit "${entry.after.name}"`;
    case 'deleteNode':
      return `delete "${entry.node.name}"`;
    case 'createEdge':
      return `create ${EDGE_TYPE_META[entry.edge.type].displayLabel} link`;
    case 'updateEdge':
      return `change link to ${EDGE_TYPE_META[entry.afterType].displayLabel}`;
    case 'deleteEdge':
      return `delete ${EDGE_TYPE_META[entry.edge.type].displayLabel} link`;
  }
}

function applyRestoredNode(res: RestoreNodeResponse): void {
  const store = useGraphStore.getState();
  if (!store.visibleTypes[res.node.type]) {
    store.toggleVisibleType(res.node.type);
  }
  store.upsertNode(res.node);
  for (const edge of res.restoredEdges) {
    store.upsertEdge(edge);
  }
  store.selectNode(res.node.id);
}

function applyUpdatedNode(updated: NodeDto): void {
  const store = useGraphStore.getState();
  if (!store.visibleTypes[updated.type]) {
    store.toggleVisibleType(updated.type);
  }
  store.upsertNode(updated);
}

function formatConflictMessage(err: ApiError, direction: 'undo' | 'redo'): string {
  const reason = err.detail || err.title;
  if (reason) {
    return `Cannot ${direction}: ${reason}`;
  }
  return `Cannot ${direction} because the item was modified or deleted.`;
}

export async function performUndo(): Promise<boolean> {
  const initial = useGraphStore.getState();
  if (initial.isUndoRedoBusy || initial.undoStack.length === 0) {
    return false;
  }

  const entry = initial.undoStack[initial.undoStack.length - 1];
  initial.setUndoRedoBusy(true);

  try {
    switch (entry.kind) {
      case 'createNode': {
        const res = await deleteNode(entry.node.id);
        useGraphStore.getState().removeNode(res.nodeId, res.removedEdgeIds);
        break;
      }
      case 'updateNode': {
        const updated = await updateNode(entry.nodeId, entry.before);
        applyUpdatedNode(updated);
        break;
      }
      case 'deleteNode': {
        const res = await restoreNode(entry.node.id, entry.removedEdgeIds);
        applyRestoredNode(res);
        break;
      }
      case 'createEdge': {
        await deleteEdge(entry.edge.id);
        useGraphStore.getState().removeEdge(entry.edge.id);
        break;
      }
      case 'updateEdge': {
        const updated = await updateEdge(entry.edgeId, { type: entry.beforeType });
        useGraphStore.getState().upsertEdge(updated);
        break;
      }
      case 'deleteEdge': {
        const restored = await restoreEdge(entry.edge.id);
        useGraphStore.getState().upsertEdge(restored);
        break;
      }
    }

    const store = useGraphStore.getState();
    store.applyUndoResult(entry, true);
    store.addToast('info', `Undid ${describeUndoEntry(entry)}`);
    return true;
  } catch (err) {
    const store = useGraphStore.getState();
    if (err instanceof ApiError && (err.status === 404 || err.status === 409)) {
      if (err.status === 404) {
        if (entry.kind === 'createNode') {
          store.removeNode(entry.node.id);
        } else if (entry.kind === 'createEdge') {
          store.removeEdge(entry.edge.id);
        }
      }
      store.applyUndoResult(entry, false);
      store.addToast('info', formatConflictMessage(err, 'undo'));
      return false;
    }

    store.addToast(
      'error',
      err instanceof Error ? err.message : 'Failed to undo last action.',
    );
    return false;
  } finally {
    useGraphStore.getState().setUndoRedoBusy(false);
  }
}

export async function performRedo(): Promise<boolean> {
  const initial = useGraphStore.getState();
  if (initial.isUndoRedoBusy || initial.redoStack.length === 0) {
    return false;
  }

  const entry = initial.redoStack[initial.redoStack.length - 1];
  initial.setUndoRedoBusy(true);

  try {
    switch (entry.kind) {
      case 'createNode': {
        const res = await restoreNode(
          entry.node.id,
          entry.edge ? [entry.edge.id] : [],
        );
        applyRestoredNode(res);
        break;
      }
      case 'updateNode': {
        const updated = await updateNode(entry.nodeId, entry.after);
        applyUpdatedNode(updated);
        break;
      }
      case 'deleteNode': {
        const res = await deleteNode(entry.node.id);
        useGraphStore.getState().removeNode(res.nodeId, res.removedEdgeIds);
        break;
      }
      case 'createEdge': {
        const restored = await restoreEdge(entry.edge.id);
        useGraphStore.getState().upsertEdge(restored);
        break;
      }
      case 'updateEdge': {
        const updated = await updateEdge(entry.edgeId, { type: entry.afterType });
        useGraphStore.getState().upsertEdge(updated);
        break;
      }
      case 'deleteEdge': {
        await deleteEdge(entry.edge.id);
        useGraphStore.getState().removeEdge(entry.edge.id);
        break;
      }
    }

    const store = useGraphStore.getState();
    store.applyRedoResult(entry, true);
    store.addToast('info', `Redid ${describeUndoEntry(entry)}`);
    return true;
  } catch (err) {
    const store = useGraphStore.getState();
    if (err instanceof ApiError && (err.status === 404 || err.status === 409)) {
      if (err.status === 404) {
        if (entry.kind === 'deleteNode') {
          store.removeNode(entry.node.id, entry.removedEdgeIds);
        } else if (entry.kind === 'deleteEdge') {
          store.removeEdge(entry.edge.id);
        }
      }
      store.applyRedoResult(entry, false);
      store.addToast('info', formatConflictMessage(err, 'redo'));
      return false;
    }

    store.addToast(
      'error',
      err instanceof Error ? err.message : 'Failed to redo action.',
    );
    return false;
  } finally {
    useGraphStore.getState().setUndoRedoBusy(false);
  }
}
