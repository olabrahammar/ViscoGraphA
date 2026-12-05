import { Plus, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { ApiError, createNode } from '../api/apiClient';
import { useGraphStore } from '../store/useGraphStore';
import {
  ALL_NODE_TYPES,
  NODE_TYPE_META,
  type NodeType,
} from '../types/graph';
import {
  clampFloatingPosition,
  useMeasuredSize,
  type BoxSize,
  type Point2D,
} from './floatingPosition';

export interface CanvasContextMenuProps {
  anchorPos: Point2D;
  worldPos: Point2D;
  containerSize: BoxSize;
  onClose: () => void;
}

const FALLBACK_SIZE: BoxSize = { width: 320, height: 320 };

export function CanvasContextMenu({
  anchorPos,
  worldPos,
  containerSize,
  onClose,
}: CanvasContextMenuProps) {
  const nodesById = useGraphStore((state) => state.nodesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const toggleVisibleType = useGraphStore((state) => state.toggleVisibleType);
  const setSpawnHint = useGraphStore((state) => state.setSpawnHint);
  const upsertNode = useGraphStore((state) => state.upsertNode);
  const selectNode = useGraphStore((state) => state.selectNode);
  const pushUndoEntry = useGraphStore((state) => state.pushUndoEntry);
  const addToast = useGraphStore((state) => state.addToast);

  const isGraphEmpty = Object.keys(nodesById).length === 0;
  const [nodeType, setNodeType] = useState<NodeType>(
    isGraphEmpty ? 'Organization' : 'Software',
  );
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const menuRef = useRef<HTMLDivElement | null>(null);
  const size = useMeasuredSize(menuRef, FALLBACK_SIZE);

  const { left, top } = clampFloatingPosition(
    anchorPos.x,
    anchorPos.y,
    size,
    containerSize,
  );

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter a node name.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await createNode({
        type: nodeType,
        name: trimmedName,
        description: description.trim() || null,
      });

      setSpawnHint(res.node.id, worldPos);
      if (!visibleTypes[res.node.type]) {
        toggleVisibleType(res.node.type);
      }
      upsertNode(res.node);
      pushUndoEntry({
        kind: 'createNode',
        node: res.node,
        edge: res.edge ?? null,
      });
      selectNode(res.node.id);
      onClose();
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Failed to create node.';
      setError(message);
      addToast('error', message);
      setIsSubmitting(false);
    }
  }

  return (
    <div
      ref={menuRef}
      className="vg-popover vg-glass"
      style={{ left, top }}
      role="dialog"
      aria-label="Add independent node"
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="vg-popover-header">
        <div className="vg-popover-title-wrap">
          <span className="vg-popover-title">Add independent node</span>
          <span className="vg-popover-subtitle">
            Spawn at clicked canvas position
          </span>
        </div>
        <button
          type="button"
          className="vg-icon-close-btn"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="Close"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="vg-type-chip-grid" role="radiogroup" aria-label="Node type">
        {ALL_NODE_TYPES.map((t) => {
          const meta = NODE_TYPE_META[t];
          const isActive = nodeType === t;
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={isActive}
              className={`vg-chip-btn ${isActive ? 'is-active' : ''}`}
              style={
                isActive
                  ? {
                      borderColor: `${meta.color}88`,
                      backgroundColor: meta.fill,
                    }
                  : undefined
              }
              onClick={() => setNodeType(t)}
              disabled={isSubmitting}
            >
              <span
                className="vg-type-dot"
                style={{ backgroundColor: meta.color }}
                aria-hidden="true"
              />
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>

      <form className="vg-popover-form" onSubmit={(e) => void handleSubmit(e)}>
        <label className="vg-field">
          <span className="vg-field-label">Name</span>
          <input
            type="text"
            className="vg-input vg-input-sm"
            placeholder={`New ${NODE_TYPE_META[nodeType].label.toLowerCase()} name…`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            disabled={isSubmitting}
          />
        </label>

        <label className="vg-field">
          <span className="vg-field-label">Description (optional)</span>
          <input
            type="text"
            className="vg-input vg-input-sm"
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
            <Plus size={14} aria-hidden="true" />
            <span>{isSubmitting ? 'Adding…' : 'Add node'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
