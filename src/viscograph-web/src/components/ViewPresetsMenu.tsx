import { Bookmark, Check, ChevronDown, Layers, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useGraphStore, type FocusDepth } from '../store/useGraphStore';
import { ALL_NODE_TYPES, type NodeType } from '../types/graph';

const SAVED_VIEWS_STORAGE_KEY = 'viscograph.savedViews';

interface BuiltInPreset {
  id: string;
  name: string;
  types: readonly NodeType[];
}

const BUILT_IN_PRESETS: readonly BuiltInPreset[] = [
  {
    id: 'all-visco',
    name: 'All Visco',
    types: ALL_NODE_TYPES,
  },
  {
    id: 'people-skills',
    name: 'People & Skills',
    types: ['Person', 'Skill', 'Office', 'Department'],
  },
  {
    id: 'clients-projects',
    name: 'Clients & Projects',
    types: ['Client', 'Project', 'Person'],
  },
  {
    id: 'software-stack',
    name: 'Software Stack',
    types: ['Software', 'Project', 'Person', 'Department'],
  },
];

interface SavedView {
  id: string;
  name: string;
  visibleTypes: Record<NodeType, boolean>;
  selectedNodeId?: string | null;
  focusDepth?: FocusDepth;
  createdAt: string;
}

function buildVisibleTypesMap(types: readonly NodeType[]): Record<NodeType, boolean> {
  const allowed = new Set(types);
  const record = {} as Record<NodeType, boolean>;
  for (const nodeType of ALL_NODE_TYPES) {
    record[nodeType] = allowed.has(nodeType);
  }
  return record;
}

function normalizeVisibleTypes(
  raw: unknown,
): Record<NodeType, boolean> | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const source = raw as Record<string, unknown>;
  const record = {} as Record<NodeType, boolean>;
  for (const nodeType of ALL_NODE_TYPES) {
    record[nodeType] = Boolean(source[nodeType]);
  }
  return record;
}

function loadSavedViews(): SavedView[] {
  try {
    const raw = window.localStorage.getItem(SAVED_VIEWS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    const result: SavedView[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const candidate = item as Record<string, unknown>;
      const visibleTypes = normalizeVisibleTypes(candidate.visibleTypes);
      if (
        typeof candidate.id !== 'string' ||
        typeof candidate.name !== 'string' ||
        !visibleTypes
      ) {
        continue;
      }
      result.push({
        id: candidate.id,
        name: candidate.name,
        visibleTypes,
        selectedNodeId:
          typeof candidate.selectedNodeId === 'string'
            ? candidate.selectedNodeId
            : null,
        focusDepth:
          candidate.focusDepth === 1 || candidate.focusDepth === 2
            ? candidate.focusDepth
            : undefined,
        createdAt:
          typeof candidate.createdAt === 'string'
            ? candidate.createdAt
            : new Date().toISOString(),
      });
    }
    return result;
  } catch {
    return [];
  }
}

function persistSavedViews(views: readonly SavedView[]): void {
  try {
    window.localStorage.setItem(SAVED_VIEWS_STORAGE_KEY, JSON.stringify(views));
  } catch {
    // Ignore quota or storage restriction errors silently.
  }
}

function visibleTypesEqual(
  a: Record<NodeType, boolean>,
  b: Record<NodeType, boolean>,
): boolean {
  return ALL_NODE_TYPES.every((t) => Boolean(a[t]) === Boolean(b[t]));
}

export interface ViewPresetsMenuProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onZoomToNode: (nodeId: string) => void;
}

export function ViewPresetsMenu({
  isOpen,
  onToggle,
  onClose,
  onZoomToNode,
}: ViewPresetsMenuProps) {
  const nodesById = useGraphStore((state) => state.nodesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const selectedNodeId = useGraphStore((state) => state.selectedNodeId);
  const focusDepth = useGraphStore((state) => state.focusDepth);
  const applyViewPreset = useGraphStore((state) => state.applyViewPreset);
  const addToast = useGraphStore((state) => state.addToast);

  const [savedViews, setSavedViews] = useState<SavedView[]>(() => loadSavedViews());
  const [viewName, setViewName] = useState('');
  const [includeFocus, setIncludeFocus] = useState(true);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const selectedNode = selectedNodeId ? nodesById[selectedNodeId] ?? null : null;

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

  const builtInMaps = useMemo(
    () =>
      BUILT_IN_PRESETS.map((preset) => ({
        ...preset,
        map: buildVisibleTypesMap(preset.types),
      })),
    [],
  );

  function handleApplyBuiltIn(map: Record<NodeType, boolean>) {
    applyViewPreset({ visibleTypes: map });
    onClose();
  }

  function handleApplySaved(view: SavedView) {
    applyViewPreset({
      visibleTypes: view.visibleTypes,
      selectedNodeId: view.selectedNodeId ?? null,
      focusDepth: view.focusDepth,
    });
    if (view.selectedNodeId && nodesById[view.selectedNodeId]) {
      onZoomToNode(view.selectedNodeId);
    }
    onClose();
  }

  function handleSaveView(event: FormEvent) {
    event.preventDefault();
    const trimmed = viewName.trim();
    if (!trimmed) {
      return;
    }

    const newView: SavedView = {
      id: `view-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: trimmed,
      visibleTypes: { ...visibleTypes },
      selectedNodeId: includeFocus && selectedNode ? selectedNode.id : null,
      focusDepth: includeFocus && selectedNode ? focusDepth : undefined,
      createdAt: new Date().toISOString(),
    };

    const next = [newView, ...savedViews];
    setSavedViews(next);
    persistSavedViews(next);
    setViewName('');
    addToast('success', `Saved view "${trimmed}"`);
  }

  function handleDeleteSaved(viewId: string) {
    const next = savedViews.filter((v) => v.id !== viewId);
    setSavedViews(next);
    persistSavedViews(next);
  }

  return (
    <div ref={containerRef} className="vg-dropdown-anchor">
      <button
        type="button"
        className={`vg-tool-btn ${isOpen ? 'is-active' : ''}`}
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        title="Filter presets and saved personal views"
      >
        <Layers size={14} aria-hidden="true" />
        <span>Views</span>
        <ChevronDown size={12} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          className="vg-filter-dropdown vg-glass vg-scroll"
          role="menu"
          aria-label="Filter presets and saved views"
        >
          <div className="vg-dropdown-section">
            <div className="vg-dropdown-section-title">Built-in Presets</div>
            <div className="vg-dropdown-list">
              {builtInMaps.map((preset) => {
                const isActive = visibleTypesEqual(visibleTypes, preset.map);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitem"
                    className={`vg-dropdown-item ${isActive ? 'is-active' : ''}`}
                    onClick={() => handleApplyBuiltIn(preset.map)}
                  >
                    <span className="vg-dropdown-item-label">{preset.name}</span>
                    <span className="vg-dropdown-item-meta">
                      {isActive ? (
                        <Check size={13} aria-hidden="true" />
                      ) : (
                        `${preset.types.length} types`
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="vg-menu-divider" />

          <div className="vg-dropdown-section">
            <div className="vg-dropdown-section-title">
              <span>Saved Personal Views</span>
              <span className="vg-dropdown-count">{savedViews.length}</span>
            </div>

            {savedViews.length === 0 ? (
              <div className="vg-dropdown-empty">
                No saved views yet. Save your current filters below.
              </div>
            ) : (
              <div className="vg-dropdown-list">
                {savedViews.map((view) => {
                  const enabledCount = ALL_NODE_TYPES.filter(
                    (t) => view.visibleTypes[t],
                  ).length;
                  const focusNode = view.selectedNodeId
                    ? nodesById[view.selectedNodeId]
                    : null;
                  const isActive =
                    visibleTypesEqual(visibleTypes, view.visibleTypes) &&
                    (view.selectedNodeId ?? null) === selectedNodeId;

                  return (
                    <div
                      key={view.id}
                      className={`vg-saved-view-row ${isActive ? 'is-active' : ''}`}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        className="vg-saved-view-apply"
                        onClick={() => handleApplySaved(view)}
                        title={
                          focusNode
                            ? `${view.name} · Focus: ${focusNode.name}`
                            : view.name
                        }
                      >
                        <Bookmark size={12} aria-hidden="true" />
                        <span className="vg-saved-view-name">{view.name}</span>
                        <span className="vg-dropdown-item-meta">
                          {focusNode
                            ? `${enabledCount}t · ${focusNode.name}`
                            : `${enabledCount} types`}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="vg-saved-view-delete"
                        onClick={() => handleDeleteSaved(view.id)}
                        title={`Delete "${view.name}"`}
                        aria-label={`Delete saved view ${view.name}`}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="vg-menu-divider" />

          <form className="vg-save-view-form" onSubmit={handleSaveView}>
            <div className="vg-save-view-row">
              <input
                type="text"
                className="vg-input vg-input-sm"
                placeholder="Name current view…"
                value={viewName}
                maxLength={48}
                onChange={(e) => setViewName(e.target.value)}
                aria-label="New saved view name"
              />
              <button
                type="submit"
                className="vg-btn-primary vg-btn-xs"
                disabled={!viewName.trim()}
              >
                Save
              </button>
            </div>
            {selectedNode && (
              <label className="vg-checkbox-row">
                <input
                  type="checkbox"
                  checked={includeFocus}
                  onChange={(e) => setIncludeFocus(e.target.checked)}
                />
                <span>
                  Include focus: <strong>{selectedNode.name}</strong> ({focusDepth}
                  -hop)
                </span>
              </label>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
