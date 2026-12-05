import { AlertTriangle, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ApiError, deleteNode } from '../api/apiClient';
import { useGraphStore } from '../store/useGraphStore';
import type { NodeDto } from '../types/graph';

export interface DeleteNodeDialogProps {
  node: NodeDto;
  onClose: () => void;
}

export function DeleteNodeDialog({ node, onClose }: DeleteNodeDialogProps) {
  const edgesById = useGraphStore((state) => state.edgesById);
  const removeNode = useGraphStore((state) => state.removeNode);
  const selectNode = useGraphStore((state) => state.selectNode);
  const pushUndoEntry = useGraphStore((state) => state.pushUndoEntry);
  const addToast = useGraphStore((state) => state.addToast);

  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const incidentEdgeCount = useMemo(() => {
    let count = 0;
    for (const edge of Object.values(edgesById)) {
      if (edge.sourceNodeId === node.id || edge.targetNodeId === node.id) {
        count += 1;
      }
    }
    return count;
  }, [edgesById, node.id]);

  async function handleConfirmDelete() {
    setIsDeleting(true);
    setError(null);
    try {
      const res = await deleteNode(node.id);
      removeNode(res.nodeId, res.removedEdgeIds);
      pushUndoEntry({
        kind: 'deleteNode',
        node,
        removedEdgeIds: res.removedEdgeIds,
      });
      selectNode(null);
      onClose();
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Failed to delete node.';
      setError(message);
      addToast('error', message);
      setIsDeleting(false);
    }
  }

  return (
    <div
      className="vg-modal-backdrop"
      role="presentation"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !isDeleting) {
          onClose();
        }
      }}
    >
      <div
        className="vg-modal vg-modal-sm vg-glass"
        role="alertdialog"
        aria-modal="true"
        aria-label={`Delete ${node.name}`}
      >
        <div className="vg-popover-header">
          <div className="vg-delete-title-wrap">
            <span className="vg-delete-icon" aria-hidden="true">
              <AlertTriangle size={18} />
            </span>
            <span className="vg-popover-title">Confirm deletion</span>
          </div>
          <button
            type="button"
            className="vg-icon-close-btn"
            onClick={onClose}
            disabled={isDeleting}
            aria-label="Close"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <p className="vg-delete-message">
          Delete <strong>{node.name}</strong>?{' '}
          {incidentEdgeCount > 0 ? (
            <>
              This will also remove{' '}
              <strong>
                {incidentEdgeCount} connected{' '}
                {incidentEdgeCount === 1 ? 'link' : 'links'}
              </strong>
              .
            </>
          ) : (
            'This node has no connected links.'
          )}
        </p>

        {error && <div className="vg-error-banner">{error}</div>}

        <div className="vg-popover-actions">
          <button
            type="button"
            className="vg-btn-secondary"
            onClick={onClose}
            disabled={isDeleting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="vg-btn-danger"
            onClick={() => void handleConfirmDelete()}
            disabled={isDeleting}
            autoFocus
          >
            <Trash2 size={14} aria-hidden="true" />
            <span>{isDeleting ? 'Deleting…' : 'Delete node'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
