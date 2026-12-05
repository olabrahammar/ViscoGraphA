import { Search, X } from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useGraphStore } from '../store/useGraphStore';
import { NODE_TYPE_META, type NodeDto } from '../types/graph';

export interface SearchBoxProps {
  onZoomToNode: (nodeId: string) => void;
}

const MAX_RESULTS = 10;

export function SearchBox({ onZoomToNode }: SearchBoxProps) {
  const nodesById = useGraphStore((state) => state.nodesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const toggleVisibleType = useGraphStore((state) => state.toggleVisibleType);
  const selectNode = useGraphStore((state) => state.selectNode);

  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const matches = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const allNodes = Object.values(nodesById);
    if (!trimmed) {
      return allNodes
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, MAX_RESULTS);
    }

    const scored: Array<{ node: NodeDto; score: number }> = [];
    for (const node of allNodes) {
      const nameLower = node.name.toLowerCase();
      const typeLower = node.type.toLowerCase();
      const metaLabelLower = NODE_TYPE_META[node.type].label.toLowerCase();

      if (nameLower.startsWith(trimmed)) {
        scored.push({ node, score: 0 });
      } else if (nameLower.includes(trimmed)) {
        scored.push({ node, score: 1 });
      } else if (typeLower.includes(trimmed) || metaLabelLower.includes(trimmed)) {
        scored.push({ node, score: 2 });
      }
    }

    scored.sort(
      (a, b) => a.score - b.score || a.node.name.localeCompare(b.node.name),
    );
    return scored.slice(0, MAX_RESULTS).map((item) => item.node);
  }, [nodesById, query]);

  const safeActiveIndex =
    matches.length > 0 ? Math.min(activeIndex, matches.length - 1) : 0;

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    function handleGlobalKeyDown(event: globalThis.KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setIsOpen(true);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleGlobalKeyDown);
    };
  }, []);

  function commitSelection(node: NodeDto) {
    if (!visibleTypes[node.type]) {
      toggleVisibleType(node.type);
    }
    selectNode(node.id);
    onZoomToNode(node.id);
    setQuery(node.name);
    setIsOpen(false);
    inputRef.current?.blur();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setIsOpen(false);
      inputRef.current?.blur();
      return;
    }

    if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      setIsOpen(true);
      return;
    }

    if (matches.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % matches.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + matches.length) % matches.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = matches[safeActiveIndex] ?? matches[0];
      if (target) {
        commitSelection(target);
      }
    }
  }

  return (
    <div ref={containerRef} className="vg-search">
      <div className="vg-search-input-wrap">
        <Search size={14} className="vg-search-icon" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          className="vg-search-input"
          placeholder="Search nodes or types… (Ctrl+K)"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          role="combobox"
          aria-expanded={isOpen}
          aria-controls="vg-search-listbox"
          aria-autocomplete="list"
          aria-label="Search graph nodes"
        />
        {query && (
          <button
            type="button"
            className="vg-search-clear"
            aria-label="Clear search"
            onClick={() => {
              setQuery('');
              setActiveIndex(0);
              inputRef.current?.focus();
              setIsOpen(true);
            }}
          >
            <X size={13} aria-hidden="true" />
          </button>
        )}
      </div>

      {isOpen && (
        <div
          id="vg-search-listbox"
          role="listbox"
          className="vg-search-dropdown vg-glass vg-scroll"
        >
          {matches.length === 0 ? (
            <div className="vg-search-empty">No matching nodes found</div>
          ) : (
            matches.map((node, index) => {
              const meta = NODE_TYPE_META[node.type];
              const isHidden = !visibleTypes[node.type];
              const isActive = index === safeActiveIndex;
              return (
                <button
                  key={node.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  className={`vg-search-option ${isActive ? 'is-active' : ''}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(event) => {
                    // Commit before blur closes dropdown
                    event.preventDefault();
                    commitSelection(node);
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
                  <span className="vg-search-option-right">
                    {isHidden && (
                      <span className="vg-search-hidden-tag">hidden</span>
                    )}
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
