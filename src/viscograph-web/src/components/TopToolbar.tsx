import {
  Compass,
  LogOut,
  Maximize2,
  Network,
  Pencil,
  PinOff,
  Redo2,
  Tag,
  Undo2,
} from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import {
  describeUndoEntry,
  performRedo,
  performUndo,
} from '../store/undoManager';
import { useGraphStore } from '../store/useGraphStore';
import { SearchBox } from './SearchBox';

export interface TopToolbarProps {
  onZoomToNode: (nodeId: string) => void;
  onFitAll: () => void;
}

export function TopToolbar({ onZoomToNode, onFitAll }: TopToolbarProps) {
  const { authMode, devUserKey, entraAccount, signOut } = useAuth();
  const currentUser = useGraphStore((state) => state.currentUser);
  const mode = useGraphStore((state) => state.mode);
  const showEdgeLabels = useGraphStore((state) => state.showEdgeLabels);
  const pinnedNodeIds = useGraphStore((state) => state.pinnedNodeIds);
  const undoStack = useGraphStore((state) => state.undoStack);
  const redoStack = useGraphStore((state) => state.redoStack);
  const isUndoRedoBusy = useGraphStore((state) => state.isUndoRedoBusy);
  const setMode = useGraphStore((state) => state.setMode);
  const setShowEdgeLabels = useGraphStore((state) => state.setShowEdgeLabels);
  const clearAllPins = useGraphStore((state) => state.clearAllPins);
  const resetSession = useGraphStore((state) => state.resetSession);

  const pinnedCount = Object.keys(pinnedNodeIds).length;
  const topUndo = undoStack[undoStack.length - 1];
  const topRedo = redoStack[redoStack.length - 1];

  const displayLabel =
    currentUser?.displayName ??
    entraAccount?.name ??
    entraAccount?.username ??
    devUserKey ??
    'Signed in user';

  async function handleSignOut() {
    resetSession();
    await signOut();
  }

  return (
    <header className="vg-toolbar vg-glass">
      <div className="vg-toolbar-left">
        <div className="vg-toolbar-brand">
          <div className="vg-brand-mark vg-brand-mark-sm" aria-hidden="true">
            <Network size={16} />
          </div>
          <span className="vg-toolbar-title">ViscoGraph</span>
        </div>

        <SearchBox onZoomToNode={onZoomToNode} />
      </div>

      <div className="vg-toolbar-center">
        <div className="vg-segmented" role="group" aria-label="Interaction mode">
          <button
            type="button"
            className={`vg-segmented-btn ${mode === 'explore' ? 'is-active' : ''}`}
            onClick={() => setMode('explore')}
            aria-pressed={mode === 'explore'}
          >
            <Compass size={13} aria-hidden="true" />
            <span>Explore</span>
          </button>
          <button
            type="button"
            className={`vg-segmented-btn ${mode === 'edit' ? 'is-active' : ''}`}
            onClick={() => setMode('edit')}
            aria-pressed={mode === 'edit'}
          >
            <Pencil size={13} aria-hidden="true" />
            <span>Edit Connections</span>
          </button>
        </div>

        <button
          type="button"
          className="vg-tool-btn"
          onClick={onFitAll}
          title="Fit all visible nodes in view"
        >
          <Maximize2 size={14} aria-hidden="true" />
          <span>Fit All</span>
        </button>

        <button
          type="button"
          className={`vg-tool-btn ${showEdgeLabels ? 'is-active' : ''}`}
          onClick={() => setShowEdgeLabels(!showEdgeLabels)}
          aria-pressed={showEdgeLabels}
          title="Toggle relationship edge labels"
        >
          <Tag size={14} aria-hidden="true" />
          <span>Labels</span>
        </button>

        <div className="vg-undo-redo-group" role="group" aria-label="Undo and redo">
          <button
            type="button"
            className="vg-tool-btn vg-tool-btn-icon"
            onClick={() => void performUndo()}
            disabled={!topUndo || isUndoRedoBusy}
            title={
              topUndo
                ? `Undo ${describeUndoEntry(topUndo)} (Ctrl+Z)`
                : 'Nothing to undo (Ctrl+Z)'
            }
            aria-label="Undo"
          >
            <Undo2 size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="vg-tool-btn vg-tool-btn-icon"
            onClick={() => void performRedo()}
            disabled={!topRedo || isUndoRedoBusy}
            title={
              topRedo
                ? `Redo ${describeUndoEntry(topRedo)} (Ctrl+Y)`
                : 'Nothing to redo (Ctrl+Y)'
            }
            aria-label="Redo"
          >
            <Redo2 size={14} aria-hidden="true" />
          </button>
        </div>

        {pinnedCount > 0 && (
          <button
            type="button"
            className="vg-tool-btn vg-tool-btn-warn"
            onClick={clearAllPins}
            title="Release all pinned nodes"
          >
            <PinOff size={14} aria-hidden="true" />
            <span>Unpin All ({pinnedCount})</span>
          </button>
        )}
      </div>

      <div className="vg-toolbar-right">
        <div className="vg-user-badge" title={`${displayLabel} (${authMode})`}>
          <span className="vg-user-dot" aria-hidden="true" />
          <span className="vg-user-name">{displayLabel}</span>
        </div>

        <button
          type="button"
          className="vg-tool-btn"
          onClick={() => void handleSignOut()}
          title="Sign out"
        >
          <LogOut size={14} aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>
    </header>
  );
}
