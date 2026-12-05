import { X } from 'lucide-react';
import {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { useGraphStore } from '../store/useGraphStore';
import {
  ALL_EDGE_TYPES,
  EDGE_TYPE_META,
  NODE_TYPE_META,
} from '../types/graph';
import { useForceSimulation } from './useForceSimulation';

export interface GraphCanvasHandle {
  zoomToNode: (nodeId: string) => void;
  fitAll: () => void;
  reheat: () => void;
}

export const GraphCanvas = forwardRef<GraphCanvasHandle>(function GraphCanvas(
  _props,
  ref,
) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const { zoomToNode, fitAll, reheat } = useForceSimulation(svgRef);

  useImperativeHandle(
    ref,
    () => ({
      zoomToNode,
      fitAll,
      reheat,
    }),
    [zoomToNode, fitAll, reheat],
  );

  const nodesById = useGraphStore((state) => state.nodesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const selectedNodeId = useGraphStore((state) => state.selectedNodeId);
  const focusDepth = useGraphStore((state) => state.focusDepth);
  const selectNode = useGraphStore((state) => state.selectNode);
  const setFocusDepth = useGraphStore((state) => state.setFocusDepth);
  const showAllTypes = useGraphStore((state) => state.showAllTypes);

  const selectedNode = selectedNodeId ? nodesById[selectedNodeId] ?? null : null;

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

  return (
    <div className="vg-canvas-container">
      <svg
        ref={svgRef}
        className="vg-graph-svg"
        role="img"
        aria-label="ViscoGraph organization knowledge graph"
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
        </defs>

        <g className="vg-viewport">
          <g className="vg-edges" />
          <g className="vg-edge-labels" />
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
                  Create your first node or connect to the workspace to begin exploring.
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
        <div className="vg-focus-pill vg-glass" role="region" aria-label="Focused node controls">
          <div className="vg-focus-pill-name">
            <span
              className="vg-type-dot"
              style={{ backgroundColor: NODE_TYPE_META[selectedNode.type].color }}
              aria-hidden="true"
            />
            <span className="vg-focus-label">Focused:</span>
            <strong title={selectedNode.name}>{selectedNode.name}</strong>
          </div>

          <div className="vg-segmented" role="group" aria-label="Focus neighborhood depth">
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
    </div>
  );
});
