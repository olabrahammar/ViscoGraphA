import { Route } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useGraphStore } from '../store/useGraphStore';
import {
  ALL_NODE_TYPES,
  NODE_TYPE_META,
  type NodeType,
} from '../types/graph';
import { ExportMenu } from './ExportMenu';
import { PathFinderModal } from './PathFinderModal';
import { SkillAvailabilityPopover } from './SkillAvailabilityPopover';
import { ViewPresetsMenu } from './ViewPresetsMenu';

export interface FilterBarProps {
  onZoomToNode: (nodeId: string) => void;
  onFitAll: () => void;
}

type OpenMenuKind = 'views' | 'available' | 'export' | null;

export function FilterBar({ onZoomToNode, onFitAll }: FilterBarProps) {
  const nodesById = useGraphStore((state) => state.nodesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const toggleVisibleType = useGraphStore((state) => state.toggleVisibleType);
  const showAllTypes = useGraphStore((state) => state.showAllTypes);

  const [openMenu, setOpenMenu] = useState<OpenMenuKind>(null);
  const [isPathFinderOpen, setIsPathFinderOpen] = useState(false);

  const counts = useMemo(() => {
    const tally = {} as Record<NodeType, number>;
    for (const nodeType of ALL_NODE_TYPES) {
      tally[nodeType] = 0;
    }
    for (const node of Object.values(nodesById)) {
      tally[node.type] = (tally[node.type] ?? 0) + 1;
    }
    return tally;
  }, [nodesById]);

  const isAllVisible = ALL_NODE_TYPES.every((nodeType) => visibleTypes[nodeType]);

  return (
    <nav className="vg-filter-bar" aria-label="Filter graph nodes and tools">
      <div className="vg-filter-chips vg-glass-subtle vg-scroll">
        <button
          type="button"
          className={`vg-filter-all-btn ${isAllVisible ? 'is-active' : ''}`}
          onClick={showAllTypes}
          aria-pressed={isAllVisible}
        >
          All
        </button>

        <span className="vg-filter-divider" aria-hidden="true" />

        {ALL_NODE_TYPES.map((nodeType) => {
          const meta = NODE_TYPE_META[nodeType];
          const isVisible = visibleTypes[nodeType];
          const count = counts[nodeType];

          return (
            <button
              key={nodeType}
              type="button"
              className={`vg-filter-chip ${isVisible ? 'is-active' : 'is-inactive'}`}
              style={
                isVisible
                  ? {
                      borderColor: `${meta.color}66`,
                      backgroundColor: meta.fill,
                    }
                  : undefined
              }
              onClick={() => toggleVisibleType(nodeType)}
              aria-pressed={isVisible}
            >
              <span
                className="vg-type-dot"
                style={{
                  backgroundColor: meta.color,
                  opacity: isVisible ? 1 : 0.4,
                }}
                aria-hidden="true"
              />
              <span className="vg-filter-chip-label">{meta.label}</span>
              <span className="vg-filter-chip-count">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="vg-filter-utils vg-glass-subtle">
        <ViewPresetsMenu
          isOpen={openMenu === 'views'}
          onToggle={() =>
            setOpenMenu((prev) => (prev === 'views' ? null : 'views'))
          }
          onClose={() => setOpenMenu((prev) => (prev === 'views' ? null : prev))}
          onZoomToNode={onZoomToNode}
        />

        <SkillAvailabilityPopover
          isOpen={openMenu === 'available'}
          onToggle={() =>
            setOpenMenu((prev) => (prev === 'available' ? null : 'available'))
          }
          onClose={() =>
            setOpenMenu((prev) => (prev === 'available' ? null : prev))
          }
          onZoomToNode={onZoomToNode}
          onFitAll={onFitAll}
        />

        <button
          type="button"
          className={`vg-tool-btn ${isPathFinderOpen ? 'is-active' : ''}`}
          onClick={() => {
            setOpenMenu(null);
            setIsPathFinderOpen(true);
          }}
          title="Find shortest path between two nodes"
        >
          <Route size={14} aria-hidden="true" />
          <span>Find Path</span>
        </button>

        <ExportMenu
          isOpen={openMenu === 'export'}
          onToggle={() =>
            setOpenMenu((prev) => (prev === 'export' ? null : 'export'))
          }
          onClose={() =>
            setOpenMenu((prev) => (prev === 'export' ? null : prev))
          }
        />
      </div>

      {isPathFinderOpen && (
        <PathFinderModal
          onClose={() => setIsPathFinderOpen(false)}
          onFitAll={onFitAll}
          onZoomToNode={onZoomToNode}
        />
      )}
    </nav>
  );
}
