import { ArrowLeftRight, ArrowRight, Route, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { findShortestPath } from '../graph/pathFinder';
import { useGraphStore } from '../store/useGraphStore';
import { EDGE_TYPE_META, NODE_TYPE_META, type NodeDto } from '../types/graph';

export interface PathFinderModalProps {
  onClose: () => void;
  onFitAll: () => void;
  onZoomToNode: (nodeId: string) => void;
}

interface NodePickerFieldProps {
  id: string;
  label: string;
  selectedId: string;
  nodes: readonly NodeDto[];
  nodesById: Record<string, NodeDto>;
  onSelect: (nodeId: string) => void;
}

function NodePickerField({
  id,
  label,
  selectedId,
  nodes,
  nodesById,
  onSelect,
}: NodePickerFieldProps) {
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const selectedNode = selectedId ? nodesById[selectedId] ?? null : null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return nodes.slice(0, 12);
    }
    return nodes
      .filter(
        (n) =>
          n.name.toLowerCase().includes(q) ||
          n.type.toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [nodes, query]);

  const inputValue = dropdownOpen ? query : (selectedNode?.name ?? query);

  return (
    <div className="vg-field vg-path-picker">
      <label className="vg-field-label" htmlFor={id}>
        {label}
      </label>
      <div className="vg-search-input-wrap">
        <input
          id={id}
          type="text"
          className="vg-input vg-input-sm"
          placeholder={`Search ${label.toLowerCase()} node…`}
          value={inputValue}
          onFocus={() => {
            setQuery('');
            setDropdownOpen(true);
          }}
          onBlur={() => {
            window.setTimeout(() => setDropdownOpen(false), 120);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setDropdownOpen(true);
          }}
        />
        {selectedNode && !dropdownOpen && (
          <button
            type="button"
            className="vg-search-clear"
            aria-label={`Clear ${label}`}
            onClick={() => {
              onSelect('');
              setQuery('');
            }}
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </div>

      {dropdownOpen && (
        <div className="vg-path-picker-dropdown vg-glass vg-scroll" role="listbox">
          {filtered.length === 0 ? (
            <div className="vg-search-empty">No matching nodes</div>
          ) : (
            filtered.map((node) => {
              const meta = NODE_TYPE_META[node.type];
              return (
                <button
                  key={node.id}
                  type="button"
                  role="option"
                  aria-selected={node.id === selectedId}
                  className={`vg-search-option ${
                    node.id === selectedId ? 'is-active' : ''
                  }`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onSelect(node.id);
                    setQuery(node.name);
                    setDropdownOpen(false);
                  }}
                >
                  <span className="vg-search-option-left">
                    <span
                      className="vg-type-dot"
                      style={{ backgroundColor: meta.color }}
                      aria-hidden="true"
                    />
                    <span className="vg-search-option-name">{node.name}</span>
                  </span>
                  <span
                    className="vg-search-type-pill"
                    style={{
                      color: meta.color,
                      borderColor: `${meta.color}55`,
                      backgroundColor: meta.fill,
                    }}
                  >
                    {meta.label}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function PathFinderModal({
  onClose,
  onFitAll,
  onZoomToNode,
}: PathFinderModalProps) {
  const nodesById = useGraphStore((state) => state.nodesById);
  const edgesById = useGraphStore((state) => state.edgesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const selectedNodeId = useGraphStore((state) => state.selectedNodeId);
  const toggleVisibleType = useGraphStore((state) => state.toggleVisibleType);
  const setCustomHighlight = useGraphStore((state) => state.setCustomHighlight);

  const [fromId, setFromId] = useState<string>(() =>
    selectedNodeId && nodesById[selectedNodeId] ? selectedNodeId : '',
  );
  const [toId, setToId] = useState<string>('');
  const [visibleOnly, setVisibleOnly] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose]);

  const sortedNodes = useMemo(() => {
    const all = Object.values(nodesById);
    const list = visibleOnly
      ? all.filter((node) => visibleTypes[node.type])
      : all;
    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [nodesById, visibleOnly, visibleTypes]);

  const pathResult = useMemo(() => {
    if (!fromId || !toId || !nodesById[fromId] || !nodesById[toId]) {
      return null;
    }
    const allowedNodeIds = visibleOnly
      ? new Set(
          Object.values(nodesById)
            .filter((node) => visibleTypes[node.type])
            .map((node) => node.id),
        )
      : undefined;
    return findShortestPath(
      fromId,
      toId,
      Object.values(edgesById),
      allowedNodeIds,
    );
  }, [fromId, toId, nodesById, edgesById, visibleOnly, visibleTypes]);

  const fromNode = fromId ? nodesById[fromId] : null;
  const toNode = toId ? nodesById[toId] : null;

  function handleSwap() {
    setFromId(toId);
    setToId(fromId);
  }

  function handleHighlightPath() {
    if (!pathResult || !fromNode || !toNode) {
      return;
    }

    const neededTypes = new Set<NodeDto['type']>();
    for (const id of pathResult.nodeIds) {
      const node = nodesById[id];
      if (node && !visibleTypes[node.type]) {
        neededTypes.add(node.type);
      }
    }
    for (const nodeType of neededTypes) {
      toggleVisibleType(nodeType);
    }

    const hopWord = pathResult.hops === 1 ? 'hop' : 'hops';
    setCustomHighlight({
      kind: 'path',
      label: `Path: ${fromNode.name} ↔ ${toNode.name} (${pathResult.hops} ${hopWord})`,
      nodeIds: pathResult.nodeIds,
      edgeIds: pathResult.edgeIds,
    });

    if (pathResult.nodeIds.length === 1) {
      onZoomToNode(pathResult.nodeIds[0]);
    } else {
      onFitAll();
    }
    onClose();
  }

  return createPortal(
    <div
      className="vg-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="vg-modal vg-modal-md vg-glass"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vg-pathfinder-title"
      >
        <div className="vg-popover-header">
          <div className="vg-popover-title-wrap">
            <span id="vg-pathfinder-title" className="vg-popover-title">
              Shortest-Path Finder
            </span>
            <span className="vg-popover-subtitle">
              Discover how any two nodes connect across the organization
            </span>
          </div>
          <button
            type="button"
            className="vg-icon-close-btn"
            onClick={onClose}
            aria-label="Close path finder"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="vg-path-inputs-grid">
          <NodePickerField
            id="vg-path-from"
            label="From"
            selectedId={fromId}
            nodes={sortedNodes}
            nodesById={nodesById}
            onSelect={setFromId}
          />

          <button
            type="button"
            className="vg-tool-btn vg-tool-btn-icon vg-path-swap-btn"
            onClick={handleSwap}
            title="Swap From and To"
            aria-label="Swap From and To nodes"
          >
            <ArrowLeftRight size={14} aria-hidden="true" />
          </button>

          <NodePickerField
            id="vg-path-to"
            label="To"
            selectedId={toId}
            nodes={sortedNodes}
            nodesById={nodesById}
            onSelect={setToId}
          />
        </div>

        <label className="vg-checkbox-row">
          <input
            type="checkbox"
            checked={visibleOnly}
            onChange={(e) => setVisibleOnly(e.target.checked)}
          />
          <span>Restrict path search to currently visible node types</span>
        </label>

        <div className="vg-path-preview">
          {!fromNode || !toNode ? (
            <div className="vg-path-empty">
              Select both a <strong>From</strong> and <strong>To</strong> node to
              find the shortest connection path.
            </div>
          ) : !pathResult ? (
            <div className="vg-path-empty">
              No connection path found between <strong>{fromNode.name}</strong> and{' '}
              <strong>{toNode.name}</strong>.
            </div>
          ) : (
            <div className="vg-path-steps-wrap">
              <div className="vg-path-summary-row">
                <span className="vg-path-hops-badge">
                  {pathResult.hops} {pathResult.hops === 1 ? 'hop' : 'hops'}
                </span>
                <span className="vg-path-summary-sub">
                  {pathResult.nodeIds.length} nodes along shortest path
                </span>
              </div>

              <div className="vg-path-steps vg-scroll">
                {pathResult.nodeIds.map((nodeId, idx) => {
                  const node = nodesById[nodeId];
                  const edgeId =
                    idx < pathResult.edgeIds.length
                      ? pathResult.edgeIds[idx]
                      : null;
                  const edge = edgeId ? edgesById[edgeId] : null;
                  if (!node) {
                    return null;
                  }
                  const meta = NODE_TYPE_META[node.type];
                  return (
                    <span key={nodeId} className="vg-path-step-group">
                      <span className="vg-path-node-chip">
                        <span
                          className="vg-type-dot"
                          style={{ backgroundColor: meta.color }}
                          aria-hidden="true"
                        />
                        <span>{node.name}</span>
                      </span>
                      {edge && (
                        <span className="vg-path-edge-connector">
                          <ArrowRight size={12} aria-hidden="true" />
                          <span className="vg-path-edge-label">
                            {EDGE_TYPE_META[edge.type].displayLabel}
                          </span>
                          <ArrowRight size={12} aria-hidden="true" />
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="vg-popover-actions">
          <button type="button" className="vg-btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="vg-btn-primary vg-btn-sm"
            disabled={!pathResult}
            onClick={handleHighlightPath}
          >
            <Route size={14} aria-hidden="true" />
            <span>Highlight Path</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
