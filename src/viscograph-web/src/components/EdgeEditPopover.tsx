import { ArrowRight, Check, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { ApiError, deleteEdge, updateEdge } from '../api/apiClient';
import { getSuggestedEdgeTypes } from '../graph/smartRelations';
import { useGraphStore } from '../store/useGraphStore';
import {
  EDGE_TYPE_META,
  NODE_TYPE_META,
  type EdgeDto,
  type EdgeType,
  type NodeDto,
} from '../types/graph';
import {
  clampFloatingPosition,
  useMeasuredSize,
  type BoxSize,
  type Point2D,
} from './floatingPosition';

export interface EdgeEditPopoverProps {
  edge: EdgeDto;
  sourceNode: NodeDto;
  targetNode: NodeDto;
  anchorPos: Point2D;
  containerSize: BoxSize;
  onClose: () => void;
}

const FALLBACK_SIZE: BoxSize = { width: 276, height: 300 };

export function EdgeEditPopover({
  edge,
  sourceNode,
  targetNode,
  anchorPos,
  containerSize,
  onClose,
}: EdgeEditPopoverProps) {
  const upsertEdge = useGraphStore((state) => state.upsertEdge);
  const removeEdge = useGraphStore((state) => state.removeEdge);
  const pushUndoEntry = useGraphStore((state) => state.pushUndoEntry);
  const addToast = useGraphStore((state) => state.addToast);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const popoverRef = useRef<HTMLDivElement | null>(null);
  const size = useMeasuredSize(popoverRef, FALLBACK_SIZE);

  const orderedEdgeTypes = useMemo(
    () => getSuggestedEdgeTypes(sourceNode.type, targetNode.type),
    [sourceNode.type, targetNode.type],
  );

  const { left, top } = clampFloatingPosition(
    anchorPos.x - size.width / 2,
    anchorPos.y + 12,
    size,
    containerSize,
  );

  async function handleChangeType(nextType: EdgeType) {
    if (isSubmitting) {
      return;
    }
    if (nextType === edge.type) {
      onClose();
      return;
    }

    const beforeType = edge.type;
    setIsSubmitting(true);
    try {
      const updated = await updateEdge(edge.id, { type: nextType });
      upsertEdge(updated);
      pushUndoEntry({
        kind: 'updateEdge',
        edgeId: edge.id,
        beforeType,
        afterType: updated.type,
      });
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        addToast('info', 'That connection already exists.');
        setIsSubmitting(false);
        return;
      }
      const message =
        err instanceof ApiError ? err.message : 'Failed to update connection.';
      addToast('error', message);
      setIsSubmitting(false);
    }
  }

  async function handleDelete() {
    if (isSubmitting) {
      return;
    }
    setIsSubmitting(true);
    try {
      await deleteEdge(edge.id);
      removeEdge(edge.id);
      pushUndoEntry({ kind: 'deleteEdge', edge });
      onClose();
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Failed to delete connection.';
      addToast('error', message);
      setIsSubmitting(false);
    }
  }

  return (
    <div
      ref={popoverRef}
      className="vg-popover vg-popover-compact vg-glass"
      style={{ left, top }}
      role="dialog"
      aria-label="Edit connection"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="vg-popover-header">
        <span className="vg-popover-title">Edit connection</span>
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

      <div className="vg-edge-endpoints">
        <span className="vg-edge-endpoint" title={sourceNode.name}>
          <span
            className="vg-type-dot"
            style={{ backgroundColor: NODE_TYPE_META[sourceNode.type].color }}
            aria-hidden="true"
          />
          <span>{sourceNode.name}</span>
        </span>
        <ArrowRight size={13} className="vg-edge-arrow-icon" aria-hidden="true" />
        <span className="vg-edge-endpoint" title={targetNode.name}>
          <span
            className="vg-type-dot"
            style={{ backgroundColor: NODE_TYPE_META[targetNode.type].color }}
            aria-hidden="true"
          />
          <span>{targetNode.name}</span>
        </span>
      </div>

      <div className="vg-edge-option-list">
        {orderedEdgeTypes.map((edgeType) => {
          const meta = EDGE_TYPE_META[edgeType];
          const isCurrent = edge.type === edgeType;
          return (
            <button
              key={edgeType}
              type="button"
              className={`vg-edge-option-btn ${isCurrent ? 'is-active' : ''}`}
              onClick={() => void handleChangeType(edgeType)}
              disabled={isSubmitting}
            >
              <span className="vg-edge-option-left">
                <span
                  className="vg-edge-swatch"
                  style={{ borderColor: meta.color }}
                  aria-hidden="true"
                />
                <span>{meta.displayLabel}</span>
              </span>
              {isCurrent && (
                <Check size={14} className="vg-edge-check" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      <div className="vg-menu-divider" role="separator" />

      <button
        type="button"
        className="vg-menu-btn is-danger"
        onClick={() => void handleDelete()}
        disabled={isSubmitting}
      >
        <Trash2 size={14} aria-hidden="true" />
        <span>{isSubmitting ? 'Deleting…' : 'Delete connection'}</span>
      </button>
    </div>
  );
}
