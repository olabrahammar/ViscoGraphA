import { ArrowLeftRight, ArrowRight, Sparkles, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { ApiError, createEdge } from '../api/apiClient';
import {
  getPrimarySuggestedEdgeType,
  getSuggestedEdgeTypes,
} from '../graph/smartRelations';
import { useGraphStore } from '../store/useGraphStore';
import {
  EDGE_TYPE_META,
  NODE_TYPE_META,
  type EdgeType,
  type NodeDto,
} from '../types/graph';
import {
  clampFloatingPosition,
  useMeasuredSize,
  type BoxSize,
  type Point2D,
} from './floatingPosition';

export interface EdgeTypePickerProps {
  sourceNode: NodeDto;
  targetNode: NodeDto;
  anchorPos: Point2D;
  containerSize: BoxSize;
  onClose: () => void;
}

const FALLBACK_SIZE: BoxSize = { width: 280, height: 290 };

export function EdgeTypePicker({
  sourceNode,
  targetNode,
  anchorPos,
  containerSize,
  onClose,
}: EdgeTypePickerProps) {
  const upsertEdge = useGraphStore((state) => state.upsertEdge);
  const pushUndoEntry = useGraphStore((state) => state.pushUndoEntry);
  const addToast = useGraphStore((state) => state.addToast);

  const [isFlipped, setIsFlipped] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const pickerRef = useRef<HTMLDivElement | null>(null);
  const size = useMeasuredSize(pickerRef, FALLBACK_SIZE);

  const effectiveSource = isFlipped ? targetNode : sourceNode;
  const effectiveTarget = isFlipped ? sourceNode : targetNode;

  const primaryType = useMemo(
    () =>
      getPrimarySuggestedEdgeType(effectiveSource.type, effectiveTarget.type),
    [effectiveSource.type, effectiveTarget.type],
  );

  const orderedEdgeTypes = useMemo(
    () => getSuggestedEdgeTypes(effectiveSource.type, effectiveTarget.type),
    [effectiveSource.type, effectiveTarget.type],
  );

  const { left, top } = clampFloatingPosition(
    anchorPos.x - size.width / 2,
    anchorPos.y + 14,
    size,
    containerSize,
  );

  async function handleSelectType(edgeType: EdgeType) {
    if (isSubmitting) {
      return;
    }
    setIsSubmitting(true);

    try {
      const created = await createEdge({
        sourceNodeId: effectiveSource.id,
        targetNodeId: effectiveTarget.id,
        type: edgeType,
      });
      upsertEdge(created);
      pushUndoEntry({ kind: 'createEdge', edge: created });
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        addToast('info', 'That connection already exists.');
        onClose();
        return;
      }
      const message =
        err instanceof ApiError ? err.message : 'Failed to create connection.';
      addToast('error', message);
      setIsSubmitting(false);
    }
  }

  return (
    <div
      ref={pickerRef}
      className="vg-popover vg-popover-compact vg-glass"
      style={{ left, top }}
      role="dialog"
      aria-label="Choose connection type"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="vg-popover-header">
        <span className="vg-popover-title">Connect nodes</span>
        <div className="vg-popover-header-actions">
          <button
            type="button"
            className="vg-chip-btn"
            onClick={() => setIsFlipped((prev) => !prev)}
            disabled={isSubmitting}
            title="Flip connection direction"
          >
            <ArrowLeftRight size={12} aria-hidden="true" />
            <span>Flip direction</span>
          </button>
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
      </div>

      <div className="vg-edge-endpoints">
        <span className="vg-edge-endpoint" title={effectiveSource.name}>
          <span
            className="vg-type-dot"
            style={{ backgroundColor: NODE_TYPE_META[effectiveSource.type].color }}
            aria-hidden="true"
          />
          <span>{effectiveSource.name}</span>
        </span>
        <ArrowRight size={13} className="vg-edge-arrow-icon" aria-hidden="true" />
        <span className="vg-edge-endpoint" title={effectiveTarget.name}>
          <span
            className="vg-type-dot"
            style={{ backgroundColor: NODE_TYPE_META[effectiveTarget.type].color }}
            aria-hidden="true"
          />
          <span>{effectiveTarget.name}</span>
        </span>
      </div>

      <div className="vg-edge-option-list">
        {orderedEdgeTypes.map((edgeType) => {
          const meta = EDGE_TYPE_META[edgeType];
          const isSuggested = primaryType === edgeType;
          return (
            <button
              key={edgeType}
              type="button"
              className={`vg-edge-option-btn ${isSuggested ? 'is-suggested' : ''}`}
              onClick={() => void handleSelectType(edgeType)}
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
              {isSuggested && (
                <span className="vg-suggested-badge">
                  <Sparkles size={11} aria-hidden="true" />
                  <span>Suggested</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
