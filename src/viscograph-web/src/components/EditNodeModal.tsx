import { Save, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError, updateNode } from '../api/apiClient';
import { useGraphStore } from '../store/useGraphStore';
import {
  ALL_NODE_TYPES,
  NODE_TYPE_META,
  type NodeDto,
  type NodeType,
  type UpdateNodeRequest,
} from '../types/graph';

export interface EditNodeModalProps {
  node: NodeDto;
  onClose: () => void;
}

export function EditNodeModal({ node, onClose }: EditNodeModalProps) {
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const toggleVisibleType = useGraphStore((state) => state.toggleVisibleType);
  const upsertNode = useGraphStore((state) => state.upsertNode);
  const pushUndoEntry = useGraphStore((state) => state.pushUndoEntry);
  const addToast = useGraphStore((state) => state.addToast);

  const [name, setName] = useState(node.name);
  const [type, setType] = useState<NodeType>(node.type);
  const [description, setDescription] = useState(node.description ?? '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Name cannot be empty.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const before: UpdateNodeRequest = {
      type: node.type,
      name: node.name,
      description: node.description ?? null,
    };
    const after: UpdateNodeRequest = {
      type,
      name: trimmedName,
      description: description.trim() || null,
    };

    try {
      const updated = await updateNode(node.id, after);

      if (!visibleTypes[updated.type]) {
        toggleVisibleType(updated.type);
      }
      upsertNode(updated);
      if (
        before.type !== after.type ||
        before.name !== after.name ||
        (before.description ?? null) !== (after.description ?? null)
      ) {
        pushUndoEntry({
          kind: 'updateNode',
          nodeId: node.id,
          before,
          after,
        });
      }
      onClose();
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Failed to update node.';
      setError(message);
      addToast('error', message);
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="vg-modal-backdrop"
      role="presentation"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        className="vg-modal vg-glass"
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${node.name}`}
      >
        <div className="vg-popover-header">
          <div className="vg-popover-title-wrap">
            <span className="vg-popover-title">Edit node details</span>
            <span className="vg-popover-subtitle">{node.name}</span>
          </div>
          <button
            type="button"
            className="vg-icon-close-btn"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <form className="vg-popover-form" onSubmit={(e) => void handleSubmit(e)}>
          <label className="vg-field">
            <span className="vg-field-label">Name</span>
            <input
              type="text"
              className="vg-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              disabled={isSubmitting}
            />
          </label>

          <label className="vg-field">
            <span className="vg-field-label">Type</span>
            <select
              className="vg-select"
              value={type}
              onChange={(e) => setType(e.target.value as NodeType)}
              disabled={isSubmitting}
            >
              {ALL_NODE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {NODE_TYPE_META[t].label}
                </option>
              ))}
            </select>
          </label>

          <label className="vg-field">
            <span className="vg-field-label">Description</span>
            <textarea
              className="vg-input vg-textarea"
              rows={3}
              placeholder="Optional description…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isSubmitting}
            />
          </label>

          {error && <div className="vg-error-banner">{error}</div>}

          <div className="vg-popover-actions">
            <button
              type="button"
              className="vg-btn-secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="vg-btn-primary vg-btn-sm"
              disabled={isSubmitting || !name.trim()}
            >
              <Save size={14} aria-hidden="true" />
              <span>{isSubmitting ? 'Saving…' : 'Save changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
