import { ChevronDown, Download, FileJson, FileSpreadsheet } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  downloadGraphCsv,
  downloadGraphJson,
  selectGraphForExport,
  type ExportScope,
} from '../graph/exportGraph';
import { useGraphStore } from '../store/useGraphStore';

export interface ExportMenuProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
}

export function ExportMenu({ isOpen, onToggle, onClose }: ExportMenuProps) {
  const nodesById = useGraphStore((state) => state.nodesById);
  const edgesById = useGraphStore((state) => state.edgesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const addToast = useGraphStore((state) => state.addToast);

  const [scope, setScope] = useState<ExportScope>('visible');
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    function handleMouseDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        onClose();
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    }
    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen, onClose]);

  const previewCounts = useMemo(
    () => selectGraphForExport(nodesById, edgesById, visibleTypes, scope),
    [nodesById, edgesById, visibleTypes, scope],
  );

  function handleExportJson() {
    const exported = downloadGraphJson(nodesById, edgesById, visibleTypes, scope);
    addToast(
      'success',
      `Exported ${exported.nodes.length} nodes & ${exported.edges.length} edges to JSON`,
    );
    onClose();
  }

  function handleExportCsv() {
    const exported = downloadGraphCsv(nodesById, edgesById, visibleTypes, scope);
    addToast(
      'success',
      `Exported ${exported.nodes.length} nodes & ${exported.edges.length} edges to CSV`,
    );
    onClose();
  }

  return (
    <div ref={containerRef} className="vg-dropdown-anchor">
      <button
        type="button"
        className={`vg-tool-btn ${isOpen ? 'is-active' : ''}`}
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        title="Export graph data as JSON or CSV"
      >
        <Download size={14} aria-hidden="true" />
        <span>Export</span>
        <ChevronDown size={12} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          className="vg-filter-dropdown vg-export-dropdown vg-glass"
          role="menu"
          aria-label="Export graph"
        >
          <div className="vg-dropdown-section-title">
            <span>Export Scope</span>
            <span className="vg-dropdown-count">
              {previewCounts.nodes.length}n · {previewCounts.edges.length}e
            </span>
          </div>

          <div
            className="vg-segmented vg-segmented-full"
            role="group"
            aria-label="Export scope"
          >
            <button
              type="button"
              className={`vg-segmented-btn ${scope === 'visible' ? 'is-active' : ''}`}
              onClick={() => setScope('visible')}
              aria-pressed={scope === 'visible'}
            >
              Visible Subgraph
            </button>
            <button
              type="button"
              className={`vg-segmented-btn ${scope === 'full' ? 'is-active' : ''}`}
              onClick={() => setScope('full')}
              aria-pressed={scope === 'full'}
            >
              Full Graph
            </button>
          </div>

          <div className="vg-menu-divider" />

          <div className="vg-dropdown-list">
            <button
              type="button"
              role="menuitem"
              className="vg-dropdown-item"
              onClick={handleExportJson}
            >
              <span className="vg-dropdown-item-icon-label">
                <FileJson size={14} aria-hidden="true" />
                <span>Export JSON</span>
              </span>
              <span className="vg-dropdown-item-meta">.json</span>
            </button>

            <button
              type="button"
              role="menuitem"
              className="vg-dropdown-item"
              onClick={handleExportCsv}
            >
              <span className="vg-dropdown-item-icon-label">
                <FileSpreadsheet size={14} aria-hidden="true" />
                <span>Export CSV (Nodes + Edges)</span>
              </span>
              <span className="vg-dropdown-item-meta">2 files</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
