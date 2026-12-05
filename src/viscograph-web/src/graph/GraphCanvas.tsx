import { Pencil, X } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { AddChildNodePopover } from '../components/AddChildNodePopover';
import { CanvasContextMenu } from '../components/CanvasContextMenu';
import { DeleteNodeDialog } from '../components/DeleteNodeDialog';
import { EdgeEditPopover } from '../components/EdgeEditPopover';
import { EdgeTypePicker } from '../components/EdgeTypePicker';
import { EditNodeModal } from '../components/EditNodeModal';
import {
  NodeContextMenu,
  type NodeScreenBounds,
} from '../components/NodeContextMenu';
import { useMeasuredSize, type Point2D } from '../components/floatingPosition';
import { useGraphStore } from '../store/useGraphStore';
import {
  ALL_EDGE_TYPES,
  EDGE_TYPE_META,
  NODE_TYPE_META,
} from '../types/graph';
import {
  useForceSimulation,
  type DraftEdgeState,
} from './useForceSimulation';

export interface GraphCanvasHandle {
  zoomToNode: (nodeId: string) => void;
  fitAll: () => void;
  reheat: () => void;
}

type AuthoringState =
  | { kind: 'addChild'; nodeId: string }
  | { kind: 'editNode'; nodeId: string }
  | { kind: 'deleteNode'; nodeId: string }
  | { kind: 'canvasMenu'; anchorPos: Point2D; worldPos: Point2D }
  | { kind: 'edgePicker'; sourceNodeId: string; targetNodeId: string }
  | { kind: 'edgeEdit'; edgeId: string };

const FALLBACK_CONTAINER_SIZE = { width: 960, height: 640 };

function coordsNearlyEqual(a: Point2D | null, b: Point2D | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
}

function boundsNearlyEqual(
  a: { nodeId: string; bounds: NodeScreenBounds } | null,
  b: { nodeId: string; bounds: NodeScreenBounds } | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.nodeId === b.nodeId &&
    Math.abs(a.bounds.x - b.bounds.x) < 0.5 &&
    Math.abs(a.bounds.y - b.bounds.y) < 0.5 &&
    Math.abs(a.bounds.halfWidth - b.bounds.halfWidth) < 0.5 &&
    Math.abs(a.bounds.halfHeight - b.bounds.halfHeight) < 0.5
  );
}

export const GraphCanvas = forwardRef<GraphCanvasHandle>(function GraphCanvas(
  _props,
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const containerSize = useMeasuredSize(containerRef, FALLBACK_CONTAINER_SIZE);

  const nodesById = useGraphStore((state) => state.nodesById);
  const edgesById = useGraphStore((state) => state.edgesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const mode = useGraphStore((state) => state.mode);
  const selectedNodeId = useGraphStore((state) => state.selectedNodeId);
  const focusDepth = useGraphStore((state) => state.focusDepth);
  const pinnedNodeIds = useGraphStore((state) => state.pinnedNodeIds);
  const customHighlight = useGraphStore((state) => state.customHighlight);
  const setMode = useGraphStore((state) => state.setMode);
  const selectNode = useGraphStore((state) => state.selectNode);
  const setFocusDepth = useGraphStore((state) => state.setFocusDepth);
  const togglePinNode = useGraphStore((state) => state.togglePinNode);
  const showAllTypes = useGraphStore((state) => state.showAllTypes);
  const clearCustomHighlight = useGraphStore(
    (state) => state.clearCustomHighlight,
  );

  const [draftEdge, setDraftEdge] = useState<DraftEdgeState | null>(null);
  const [authoring, setAuthoring] = useState<AuthoringState | null>(null);

  const [selectedBounds, setSelectedBounds] = useState<{
    nodeId: string;
    bounds: NodeScreenBounds;
  } | null>(null);
  const [anchorPos, setAnchorPos] = useState<Point2D | null>(null);
  const [parentWorldPos, setParentWorldPos] = useState<Point2D | null>(null);
  const [frozenDraftLine, setFrozenDraftLine] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  const handleDraftComplete = useCallback(
    (sourceNodeId: string, targetNodeId: string) => {
      if (sourceNodeId === targetNodeId) {
        return;
      }
      setAuthoring({ kind: 'edgePicker', sourceNodeId, targetNodeId });
    },
    [],
  );

  const handleEdgeClick = useCallback((edgeId: string) => {
    setAuthoring({ kind: 'edgeEdit', edgeId });
  }, []);

  const {
    zoomToNode,
    fitAll,
    reheat,
    getNodeScreenPosition,
    getNodeWorldPosition,
    screenToWorld,
    worldToScreen,
    subscribePositions,
    cancelDraft,
  } = useForceSimulation(svgRef, {
    onDraftChange: setDraftEdge,
    onDraftComplete: handleDraftComplete,
    onEdgeClick: handleEdgeClick,
  });

  useImperativeHandle(
    ref,
    () => ({
      zoomToNode,
      fitAll,
      reheat,
    }),
    [zoomToNode, fitAll, reheat],
  );

  // Derive valid authoring state against current mode & graph entities
  const effectiveAuthoring = useMemo<AuthoringState | null>(() => {
    if (!authoring) {
      return null;
    }
    switch (authoring.kind) {
      case 'addChild':
      case 'editNode':
      case 'deleteNode':
        if (mode !== 'explore' || !nodesById[authoring.nodeId]) {
          return null;
        }
        return authoring;
      case 'edgePicker':
        if (
          mode !== 'edit' ||
          !nodesById[authoring.sourceNodeId] ||
          !nodesById[authoring.targetNodeId]
        ) {
          return null;
        }
        return authoring;
      case 'edgeEdit':
        if (mode !== 'edit' || !edgesById[authoring.edgeId]) {
          return null;
        }
        return authoring;
      case 'canvasMenu':
        return authoring;
    }
  }, [authoring, mode, nodesById, edgesById]);

  const selectedNode =
    selectedNodeId && visibleTypes[nodesById[selectedNodeId]?.type]
      ? (nodesById[selectedNodeId] ?? null)
      : null;

  // Keep floating menu & popover screen positions synced to pan/zoom and physics ticks
  useEffect(() => {
    const syncPositions = () => {
      if (mode === 'explore' && selectedNode && !effectiveAuthoring) {
        const bounds = getNodeScreenPosition(selectedNode.id);
        const next = bounds ? { nodeId: selectedNode.id, bounds } : null;
        setSelectedBounds((prev) => (boundsNearlyEqual(prev, next) ? prev : next));
      } else {
        setSelectedBounds((prev) => (prev === null ? null : null));
      }

      if (effectiveAuthoring?.kind === 'addChild') {
        const screen = getNodeScreenPosition(effectiveAuthoring.nodeId);
        const world = getNodeWorldPosition(effectiveAuthoring.nodeId);
        if (screen && world) {
          const nextAnchor = { x: screen.x + screen.halfWidth, y: screen.y };
          setAnchorPos((prev) =>
            coordsNearlyEqual(prev, nextAnchor) ? prev : nextAnchor,
          );
          setParentWorldPos((prev) =>
            coordsNearlyEqual(prev, world) ? prev : world,
          );
        }
      } else if (effectiveAuthoring?.kind === 'edgePicker') {
        const s = getNodeWorldPosition(effectiveAuthoring.sourceNodeId);
        const t = getNodeWorldPosition(effectiveAuthoring.targetNodeId);
        if (s && t) {
          setFrozenDraftLine({ x1: s.x, y1: s.y, x2: t.x, y2: t.y });
          const midScreen = worldToScreen((s.x + t.x) / 2, (s.y + t.y) / 2);
          setAnchorPos((prev) =>
            coordsNearlyEqual(prev, midScreen) ? prev : midScreen,
          );
        }
      } else if (effectiveAuthoring?.kind === 'edgeEdit') {
        const edge = edgesById[effectiveAuthoring.edgeId];
        if (edge) {
          const s = getNodeWorldPosition(edge.sourceNodeId);
          const t = getNodeWorldPosition(edge.targetNodeId);
          if (s && t) {
            const midScreen = worldToScreen((s.x + t.x) / 2, (s.y + t.y) / 2);
            setAnchorPos((prev) =>
              coordsNearlyEqual(prev, midScreen) ? prev : midScreen,
            );
          }
        }
      } else {
        setFrozenDraftLine((prev) => (prev === null ? null : null));
      }
    };

    const rafId = window.requestAnimationFrame(syncPositions);
    const unsubscribe = subscribePositions(syncPositions);
    return () => {
      window.cancelAnimationFrame(rafId);
      unsubscribe();
    };
  }, [
    mode,
    selectedNode,
    effectiveAuthoring,
    edgesById,
    getNodeScreenPosition,
    getNodeWorldPosition,
    worldToScreen,
    subscribePositions,
  ]);

  // Global Escape key priority:
  // active rubber-band draft -> open authoring popover/modal -> edit mode -> customHighlight -> selectedNodeId
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        return;
      }

      if (draftEdge !== null) {
        event.preventDefault();
        cancelDraft();
        return;
      }

      if (effectiveAuthoring !== null) {
        event.preventDefault();
        setAuthoring(null);
        return;
      }

      if (mode === 'edit') {
        event.preventDefault();
        setMode('explore');
        return;
      }

      if (customHighlight !== null) {
        event.preventDefault();
        clearCustomHighlight();
        return;
      }

      if (selectedNodeId !== null) {
        event.preventDefault();
        selectNode(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    draftEdge,
    effectiveAuthoring,
    mode,
    customHighlight,
    selectedNodeId,
    cancelDraft,
    setMode,
    clearCustomHighlight,
    selectNode,
  ]);

  const { totalNodeCount, visibleNodeCount } = useMemo(() => {
    const all = Object.values(nodesById);
    let visible = 0;
    for (const node of all) {
      if (visibleTypes[node.type]) {
        visible += 1;
      }
    }
    return { totalNodeCount: all.length, visibleNodeCount: visible };
  }, [nodesById, visibleTypes]);

  function handleSvgContextMenu(event: ReactMouseEvent<SVGSVGElement>) {
    const target = event.target as Element | null;
    if (target?.closest('.vg-graph-node, .vg-graph-edge-group')) {
      return;
    }

    event.preventDefault();
    const containerEl = containerRef.current;
    const worldPos = screenToWorld(event.clientX, event.clientY);
    if (!containerEl || !worldPos) {
      return;
    }
    const rect = containerEl.getBoundingClientRect();
    setAuthoring({
      kind: 'canvasMenu',
      anchorPos: {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      },
      worldPos,
    });
  }

  function handleSvgPointerDown(event: ReactMouseEvent<SVGSVGElement>) {
    if (event.target === svgRef.current && effectiveAuthoring !== null) {
      setAuthoring(null);
    }
  }

  const displayedDraftLine =
    draftEdge ??
    (effectiveAuthoring?.kind === 'edgePicker' ? frozenDraftLine : null);

  const editEdge =
    effectiveAuthoring?.kind === 'edgeEdit'
      ? edgesById[effectiveAuthoring.edgeId]
      : undefined;
  const editEdgeSource = editEdge ? nodesById[editEdge.sourceNodeId] : undefined;
  const editEdgeTarget = editEdge ? nodesById[editEdge.targetNodeId] : undefined;

  return (
    <div
      ref={containerRef}
      className={`vg-canvas-container ${mode === 'edit' ? 'is-edit-mode' : ''}`}
    >
      {mode === 'edit' && (
        <div className="vg-edit-banner vg-glass" role="status">
          <Pencil size={14} className="vg-edit-banner-icon" aria-hidden="true" />
          <span className="vg-edit-banner-text">
            <strong>Edit Mode</strong> — Drag from one node to another to connect
            them, or click any link to change/delete it.{' '}
            <span className="vg-edit-banner-hint">(Esc to finish)</span>
          </span>
          <button
            type="button"
            className="vg-edit-done-btn"
            onClick={() => {
              setAuthoring(null);
              setMode('explore');
            }}
          >
            Done
          </button>
        </div>
      )}

      <svg
        ref={svgRef}
        className="vg-graph-svg"
        role="img"
        aria-label="ViscoGraph organization knowledge graph"
        onContextMenu={handleSvgContextMenu}
        onPointerDown={handleSvgPointerDown}
      >
        <defs>
          {ALL_EDGE_TYPES.map((edgeType) => {
            const meta = EDGE_TYPE_META[edgeType];
            return (
              <marker
                key={edgeType}
                id={`vg-arrow-${edgeType}`}
                viewBox="0 0 10 10"
                refX="8.5"
                refY="5"
                markerWidth="8"
                markerHeight="8"
                markerUnits="userSpaceOnUse"
                orient="auto-start-reverse"
              >
                <path
                  d="M 1 1.5 L 9 5 L 1 8.5 z"
                  fill={meta.color}
                  fillOpacity={0.9}
                />
              </marker>
            );
          })}
          <marker
            id="vg-arrow-draft"
            viewBox="0 0 10 10"
            refX="8.5"
            refY="5"
            markerWidth="8"
            markerHeight="8"
            markerUnits="userSpaceOnUse"
            orient="auto-start-reverse"
          >
            <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="#f59e0b" fillOpacity={0.95} />
          </marker>
        </defs>

        <g className="vg-viewport">
          <g className="vg-edges" />
          <g className="vg-edge-labels" />
          <g className="vg-draft-layer">
            {displayedDraftLine && (
              <line
                className="vg-draft-edge"
                x1={displayedDraftLine.x1}
                y1={displayedDraftLine.y1}
                x2={displayedDraftLine.x2}
                y2={displayedDraftLine.y2}
                strokeDasharray="5,4"
                markerEnd="url(#vg-arrow-draft)"
              />
            )}
          </g>
          <g className="vg-nodes" />
        </g>
      </svg>

      {visibleNodeCount === 0 && (
        <div className="vg-canvas-empty" role="status">
          <div className="vg-glass vg-canvas-empty-card">
            {totalNodeCount === 0 ? (
              <>
                <div className="vg-canvas-empty-title">No graph nodes yet</div>
                <div className="vg-canvas-empty-subtitle">
                  Right-click anywhere on the canvas to add your first node.
                </div>
              </>
            ) : (
              <>
                <div className="vg-canvas-empty-title">All node types hidden</div>
                <div className="vg-canvas-empty-subtitle">
                  Adjust the type filter chips above to display matching nodes.
                </div>
                <button
                  type="button"
                  className="vg-btn-secondary"
                  onClick={showAllTypes}
                >
                  Show all types
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {selectedNode && (
        <div
          className="vg-focus-pill vg-glass"
          role="region"
          aria-label="Focused node controls"
        >
          <div className="vg-focus-pill-name">
            <span
              className="vg-type-dot"
              style={{ backgroundColor: NODE_TYPE_META[selectedNode.type].color }}
              aria-hidden="true"
            />
            <span className="vg-focus-label">Focused:</span>
            <strong title={selectedNode.name}>{selectedNode.name}</strong>
          </div>

          <div
            className="vg-segmented"
            role="group"
            aria-label="Focus neighborhood depth"
          >
            <button
              type="button"
              className={`vg-segmented-btn ${focusDepth === 1 ? 'is-active' : ''}`}
              onClick={() => setFocusDepth(1)}
              aria-pressed={focusDepth === 1}
            >
              1-hop
            </button>
            <button
              type="button"
              className={`vg-segmented-btn ${focusDepth === 2 ? 'is-active' : ''}`}
              onClick={() => setFocusDepth(2)}
              aria-pressed={focusDepth === 2}
            >
              2-hop
            </button>
          </div>

          <button
            type="button"
            className="vg-focus-clear-btn"
            onClick={() => selectNode(null)}
            title="Clear selection"
          >
            <X size={13} aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      )}

      {customHighlight && !selectedNode && (
        <div
          className="vg-focus-pill vg-highlight-pill vg-glass"
          role="region"
          aria-label="Active graph highlight"
        >
          <div className="vg-focus-pill-name">
            <span
              className={`vg-highlight-dot is-${customHighlight.kind}`}
              aria-hidden="true"
            />
            <span className="vg-focus-label">Highlight:</span>
            <strong title={customHighlight.label}>{customHighlight.label}</strong>
          </div>

          <button
            type="button"
            className="vg-focus-clear-btn"
            onClick={clearCustomHighlight}
            title="Clear highlight (Esc)"
          >
            <X size={13} aria-hidden="true" />
            <span>Clear</span>
          </button>
        </div>
      )}

      {mode === 'explore' &&
        selectedNode &&
        effectiveAuthoring === null &&
        selectedBounds &&
        selectedBounds.nodeId === selectedNode.id && (
          <NodeContextMenu
            node={selectedNode}
            screenPos={selectedBounds.bounds}
            containerSize={containerSize}
            isPinned={Boolean(pinnedNodeIds[selectedNode.id])}
            focusDepth={focusDepth}
            onAddChild={() => {
              const screen = getNodeScreenPosition(selectedNode.id);
              const world = getNodeWorldPosition(selectedNode.id);
              if (screen && world) {
                setAnchorPos({ x: screen.x + screen.halfWidth, y: screen.y });
                setParentWorldPos(world);
              }
              setAuthoring({ kind: 'addChild', nodeId: selectedNode.id });
            }}
            onEdit={() =>
              setAuthoring({ kind: 'editNode', nodeId: selectedNode.id })
            }
            onToggleFocusDepth={() =>
              setFocusDepth(focusDepth === 1 ? 2 : 1)
            }
            onTogglePin={() => togglePinNode(selectedNode.id)}
            onDelete={() =>
              setAuthoring({ kind: 'deleteNode', nodeId: selectedNode.id })
            }
          />
        )}

      {effectiveAuthoring?.kind === 'addChild' &&
        nodesById[effectiveAuthoring.nodeId] &&
        anchorPos &&
        parentWorldPos && (
          <AddChildNodePopover
            parent={nodesById[effectiveAuthoring.nodeId]}
            parentWorldPos={parentWorldPos}
            anchorPos={anchorPos}
            containerSize={containerSize}
            onClose={() => setAuthoring(null)}
          />
        )}

      {effectiveAuthoring?.kind === 'editNode' &&
        nodesById[effectiveAuthoring.nodeId] && (
          <EditNodeModal
            node={nodesById[effectiveAuthoring.nodeId]}
            onClose={() => setAuthoring(null)}
          />
        )}

      {effectiveAuthoring?.kind === 'deleteNode' &&
        nodesById[effectiveAuthoring.nodeId] && (
          <DeleteNodeDialog
            node={nodesById[effectiveAuthoring.nodeId]}
            onClose={() => setAuthoring(null)}
          />
        )}

      {effectiveAuthoring?.kind === 'canvasMenu' && (
        <CanvasContextMenu
          anchorPos={effectiveAuthoring.anchorPos}
          worldPos={effectiveAuthoring.worldPos}
          containerSize={containerSize}
          onClose={() => setAuthoring(null)}
        />
      )}

      {effectiveAuthoring?.kind === 'edgePicker' &&
        nodesById[effectiveAuthoring.sourceNodeId] &&
        nodesById[effectiveAuthoring.targetNodeId] &&
        anchorPos && (
          <EdgeTypePicker
            sourceNode={nodesById[effectiveAuthoring.sourceNodeId]}
            targetNode={nodesById[effectiveAuthoring.targetNodeId]}
            anchorPos={anchorPos}
            containerSize={containerSize}
            onClose={() => setAuthoring(null)}
          />
        )}

      {effectiveAuthoring?.kind === 'edgeEdit' &&
        editEdge &&
        editEdgeSource &&
        editEdgeTarget &&
        anchorPos && (
          <EdgeEditPopover
            edge={editEdge}
            sourceNode={editEdgeSource}
            targetNode={editEdgeTarget}
            anchorPos={anchorPos}
            containerSize={containerSize}
            onClose={() => setAuthoring(null)}
          />
        )}
    </div>
  );
});
