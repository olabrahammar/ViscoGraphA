import { ArrowLeftRight, Plus, X } from 'lucide-react';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiError, createNode } from '../api/apiClient';
import { getChildPresets, type ChildPreset } from '../graph/smartRelations';
import { useGraphStore } from '../store/useGraphStore';
import {
  ALL_EDGE_TYPES,
  ALL_NODE_TYPES,
  EDGE_TYPE_META,
  NODE_TYPE_META,
  type EdgeType,
  type NodeDto,
  type NodeType,
} from '../types/graph';
import {
  clampFloatingPosition,
  useMeasuredSize,
  type BoxSize,
  type Point2D,
} from './floatingPosition';

export interface AddChildNodePopoverProps {
  parent: NodeDto;
  parentWorldPos: Point2D;
  anchorPos: Point2D;
  containerSize: BoxSize;
  onClose: () => void;
}

const FALLBACK_SIZE: BoxSize = { width: 320, height: 340 };

export function AddChildNodePopover({
  parent,
  parentWorldPos,
  anchorPos,
  containerSize,
  onClose,
}: AddChildNodePopoverProps) {
  const edgesById = useGraphStore((state) => state.edgesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const toggleVisibleType = useGraphStore((state) => state.toggleVisibleType);
  const setSpawnHint = useGraphStore((state) => state.setSpawnHint);
  const upsertNode = useGraphStore((state) => state.upsertNode);
  const upsertEdge = useGraphStore((state) => state.upsertEdge);
  const selectNode = useGraphStore((state) => state.selectNode);
  const pushUndoEntry = useGraphStore((state) => state.pushUndoEntry);
  const addToast = useGraphStore((state) => state.addToast);

  const presets = useMemo(() => getChildPresets(parent.type), [parent.type]);
  const initialPreset = presets[0];

  const [childType, setChildType] = useState<NodeType>(
    initialPreset?.childType ?? 'Person',
  );
  const [edgeType, setEdgeType] = useState<EdgeType>(
    initialPreset?.edgeType ?? 'belongs_to',
  );
  // Relative to parent: 'incoming' means Child -> Parent, 'outgoing' means Parent -> Child
  const [direction, setDirection] = useState<'outgoing' | 'incoming'>(
    initialPreset?.direction ?? 'incoming',
  );
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const size = useMeasuredSize(popoverRef, FALLBACK_SIZE);

  const { left, top } = clampFloatingPosition(
    anchorPos.x + 16,
    anchorPos.y - 24,
    size,
    containerSize,
  );

  function applyPreset(preset: ChildPreset) {
    setChildType(preset.childType);
    setEdgeType(preset.edgeType);
    setDirection(preset.direction);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter a name.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      // Fan children out neatly around parent at ~90px distance
      const incidentCount = Object.values(edgesById).filter(
        (e) => e.sourceNodeId === parent.id || e.targetNodeId === parent.id,
      ).length;
      const angle = (incidentCount * 1.15 + 0.4) % (Math.PI * 2);
      const spawnX = parentWorldPos.x + Math.cos(angle) * 90;
      const spawnY = parentWorldPos.y + Math.sin(angle) * 90;

      // Backend InitialEdgeInput.direction is relative to the newly created node:
      // 'outgoing' => newNode -> parent; 'incoming' => parent -> newNode
      const apiDirection = direction === 'incoming' ? 'outgoing' : 'incoming';

      const res = await createNode({
        type: childType,
        name: trimmedName,
        description: description.trim() || null,
        initialEdge: {
          otherNodeId: parent.id,
          direction: apiDirection,
          type: edgeType,
        },
      });

      setSpawnHint(res.node.id, { x: spawnX, y: spawnY });

      if (!visibleTypes[res.node.type]) {
        toggleVisibleType(res.node.type);
      }

      upsertNode(res.node);
      if (res.edge) {
        upsertEdge(res.edge);
      }
      pushUndoEntry({
        kind: 'createNode',
        node: res.node,
        edge: res.edge ?? null,
      });
      selectNode(res.node.id);
      onClose();
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : 'Failed to create child node.';
      setError(message);
      addToast('error', message);
      setIsSubmitting(false);
    }
  }

  const edgeSummary =
    direction === 'incoming'
      ? `${NODE_TYPE_META[childType].label} → ${parent.name}`
      : `${parent.name} → ${NODE_TYPE_META[childType].label}`;

  return (
    <div
      ref={popoverRef}
      className="vg-popover vg-glass"
      style={{ left, top }}
      role="dialog"
      aria-label={`Add child node under ${parent.name}`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="vg-popover-header">
        <div className="vg-popover-title-wrap">
          <span className="vg-popover-title">Add child node</span>
          <span className="vg-popover-subtitle">under {parent.name}</span>
        </div>
        <button
          type="button"
          className="vg-icon-close-btn"
          onClick={onClose}
          aria-label="Close"
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      {presets.length > 0 && (
        <div className="vg-preset-chips" aria-label="Suggested child presets">
          {presets.map((preset) => {
            const meta = NODE_TYPE_META[preset.childType];
            const isActive =
              childType === preset.childType &&
              edgeType === preset.edgeType &&
              direction === preset.direction;
            return (
              <button
                key={`${preset.label}-${preset.edgeType}-${preset.direction}`}
                type="button"
                className={`vg-chip-btn ${isActive ? 'is-active' : ''}`}
                onClick={() => applyPreset(preset)}
              >
                <span
                  className="vg-type-dot"
                  style={{ backgroundColor: meta.color }}
                  aria-hidden="true"
                />
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>
      )}

      <form className="vg-popover-form" onSubmit={(e) => void handleSubmit(e)}>
        <label className="vg-field">
          <span className="vg-field-label">Name</span>
          <input
            type="text"
            className="vg-input vg-input-sm"
            placeholder={`New ${NODE_TYPE_META[childType].label.toLowerCase()} name…`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            disabled={isSubmitting}
          />
        </label>

        <div className="vg-field-row">
          <label className="vg-field">
            <span className="vg-field-label">Node type</span>
            <select
              className="vg-select"
              value={childType}
              onChange={(e) => setChildType(e.target.value as NodeType)}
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
            <span className="vg-field-label">Relationship</span>
            <select
              className="vg-select"
              value={edgeType}
              onChange={(e) => setEdgeType(e.target.value as EdgeType)}
              disabled={isSubmitting}
            >
              {ALL_EDGE_TYPES.map((et) => (
                <option key={et} value={et}>
                  {EDGE_TYPE_META[et].displayLabel}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="vg-direction-row">
          <span className="vg-direction-preview" title={edgeSummary}>
            {edgeSummary}
          </span>
          <button
            type="button"
            className="vg-chip-btn"
            onClick={() =>
              setDirection((d) => (d === 'incoming' ? 'outgoing' : 'incoming'))
            }
            title="Flip edge direction"
            disabled={isSubmitting}
          >
            <ArrowLeftRight size={12} aria-hidden="true" />
            <span>Flip</span>
          </button>
        </div>

        <label className="vg-field">
          <span className="vg-field-label">Description (optional)</span>
          <input
            type="text"
            className="vg-input vg-input-sm"
            placeholder="Role, location, or notes…"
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
            <span>{isSubmitting ? 'Creating…' : 'Create & Link'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
