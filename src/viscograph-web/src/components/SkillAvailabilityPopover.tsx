import { ChevronDown, Sparkles, UserCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getPersonWorkloadCue } from '../graph/nodeShapes';
import { useGraphStore } from '../store/useGraphStore';
import { NODE_TYPE_META, type NodeDto } from '../types/graph';

type MaxProjectsOption = 0 | 1 | 2 | null;

const MAX_PROJECT_OPTIONS: ReadonlyArray<{
  value: MaxProjectsOption;
  label: string;
}> = [
  { value: 0, label: '0 (Free)' },
  { value: 1, label: '≤ 1' },
  { value: 2, label: '≤ 2' },
  { value: null, label: 'Any' },
];

export interface SkillAvailabilityPopoverProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onZoomToNode: (nodeId: string) => void;
  onFitAll: () => void;
}

interface PersonAvailabilityRow {
  person: NodeDto;
  projectCount: number;
  orgContextLabel: string;
  hasSkillEdgeId: string;
  belongsToNodeIds: string[];
  belongsToEdgeIds: string[];
}

export function SkillAvailabilityPopover({
  isOpen,
  onToggle,
  onClose,
  onZoomToNode,
  onFitAll,
}: SkillAvailabilityPopoverProps) {
  const nodesById = useGraphStore((state) => state.nodesById);
  const edgesById = useGraphStore((state) => state.edgesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const toggleVisibleType = useGraphStore((state) => state.toggleVisibleType);
  const selectNode = useGraphStore((state) => state.selectNode);
  const setCustomHighlight = useGraphStore((state) => state.setCustomHighlight);

  const [selectedSkillId, setSelectedSkillId] = useState<string>('');
  const [maxProjects, setMaxProjects] = useState<MaxProjectsOption>(1);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const skillNodes = useMemo(
    () =>
      Object.values(nodesById)
        .filter((node) => node.type === 'Skill')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [nodesById],
  );

  const effectiveSkillId = useMemo(() => {
    if (selectedSkillId && nodesById[selectedSkillId]?.type === 'Skill') {
      return selectedSkillId;
    }
    return skillNodes[0]?.id ?? '';
  }, [selectedSkillId, nodesById, skillNodes]);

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

  const matches = useMemo<PersonAvailabilityRow[]>(() => {
    if (!effectiveSkillId) {
      return [];
    }

    const allEdges = Object.values(edgesById);
    const projectCounts = new Map<string, number>();
    const personHasSkillEdge = new Map<string, string>();
    const belongsEdgesByNode = new Map<
      string,
      Array<{ edgeId: string; targetNode: NodeDto }>
    >();

    for (const edge of allEdges) {
      const source = nodesById[edge.sourceNodeId];
      const target = nodesById[edge.targetNodeId];
      if (!source || !target) {
        continue;
      }

      if (edge.type === 'works_on') {
        if (source.type === 'Person') {
          projectCounts.set(source.id, (projectCounts.get(source.id) ?? 0) + 1);
        }
        if (target.type === 'Person') {
          projectCounts.set(target.id, (projectCounts.get(target.id) ?? 0) + 1);
        }
      } else if (edge.type === 'has_skill') {
        if (source.type === 'Person' && target.id === effectiveSkillId) {
          personHasSkillEdge.set(source.id, edge.id);
        } else if (target.type === 'Person' && source.id === effectiveSkillId) {
          personHasSkillEdge.set(target.id, edge.id);
        }
      } else if (edge.type === 'belongs_to') {
        if (
          (source.type === 'Person' || source.type === 'Department') &&
          (target.type === 'Department' || target.type === 'Office')
        ) {
          const list = belongsEdgesByNode.get(source.id) ?? [];
          list.push({ edgeId: edge.id, targetNode: target });
          belongsEdgesByNode.set(source.id, list);
        }
      }
    }

    const rows: PersonAvailabilityRow[] = [];

    for (const [personId, hasSkillEdgeId] of personHasSkillEdge.entries()) {
      const person = nodesById[personId];
      if (!person || person.type !== 'Person') {
        continue;
      }

      const projectCount = projectCounts.get(personId) ?? 0;
      if (maxProjects !== null && projectCount > maxProjects) {
        continue;
      }

      const directBelongs = belongsEdgesByNode.get(personId) ?? [];
      const belongsToNodeIds = new Set<string>();
      const belongsToEdgeIds = new Set<string>();
      const deptNames: string[] = [];
      const officeNames: string[] = [];

      for (const rel of directBelongs) {
        belongsToNodeIds.add(rel.targetNode.id);
        belongsToEdgeIds.add(rel.edgeId);
        if (rel.targetNode.type === 'Department') {
          deptNames.push(rel.targetNode.name);
          const deptBelongs = belongsEdgesByNode.get(rel.targetNode.id) ?? [];
          for (const deptRel of deptBelongs) {
            if (deptRel.targetNode.type === 'Office') {
              belongsToNodeIds.add(deptRel.targetNode.id);
              belongsToEdgeIds.add(deptRel.edgeId);
              officeNames.push(deptRel.targetNode.name);
            }
          }
        } else if (rel.targetNode.type === 'Office') {
          officeNames.push(rel.targetNode.name);
        }
      }

      const contextParts = [
        ...new Set(deptNames),
        ...new Set(officeNames),
      ];

      rows.push({
        person,
        projectCount,
        orgContextLabel:
          contextParts.length > 0 ? contextParts.join(' · ') : 'No office/dept',
        hasSkillEdgeId,
        belongsToNodeIds: Array.from(belongsToNodeIds),
        belongsToEdgeIds: Array.from(belongsToEdgeIds),
      });
    }

    rows.sort(
      (a, b) =>
        a.projectCount - b.projectCount ||
        a.person.name.localeCompare(b.person.name),
    );
    return rows;
  }, [effectiveSkillId, edgesById, nodesById, maxProjects]);

  const selectedSkill = effectiveSkillId ? nodesById[effectiveSkillId] : null;

  function ensureNodeTypesVisible(nodeIds: Iterable<string>) {
    const neededTypes = new Set<NodeDto['type']>();
    for (const id of nodeIds) {
      const node = nodesById[id];
      if (node && !visibleTypes[node.type]) {
        neededTypes.add(node.type);
      }
    }
    for (const nodeType of neededTypes) {
      toggleVisibleType(nodeType);
    }
  }

  function handleClickPerson(personId: string) {
    ensureNodeTypesVisible([personId]);
    selectNode(personId);
    onZoomToNode(personId);
    onClose();
  }

  function handleHighlightOnGraph() {
    if (!selectedSkill || matches.length === 0) {
      return;
    }

    const nodeIdSet = new Set<string>([selectedSkill.id]);
    const edgeIdSet = new Set<string>();

    for (const row of matches) {
      nodeIdSet.add(row.person.id);
      edgeIdSet.add(row.hasSkillEdgeId);
      for (const nId of row.belongsToNodeIds) {
        nodeIdSet.add(nId);
      }
      for (const eId of row.belongsToEdgeIds) {
        edgeIdSet.add(eId);
      }
    }

    ensureNodeTypesVisible(nodeIdSet);

    const maxLabel =
      MAX_PROJECT_OPTIONS.find((opt) => opt.value === maxProjects)?.label ??
      'Any';

    setCustomHighlight({
      kind: 'availability',
      label: `${selectedSkill.name} (${maxLabel} · ${matches.length})`,
      nodeIds: Array.from(nodeIdSet),
      edgeIds: Array.from(edgeIdSet),
    });

    onFitAll();
    onClose();
  }

  return (
    <div ref={containerRef} className="vg-dropdown-anchor">
      <button
        type="button"
        className={`vg-tool-btn ${isOpen ? 'is-active' : ''}`}
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        title="Find available people by skill and workload"
      >
        <UserCheck size={14} aria-hidden="true" />
        <span>Available</span>
        <ChevronDown size={12} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          className="vg-filter-dropdown vg-availability-popover vg-glass"
          role="dialog"
          aria-label="Available people by skill"
        >
          <div className="vg-dropdown-section-title">
            <span>Find Available by Skill</span>
            {selectedSkill && (
              <span className="vg-dropdown-count">{matches.length} found</span>
            )}
          </div>

          {skillNodes.length === 0 ? (
            <div className="vg-dropdown-empty">
              No Skill nodes exist in the graph yet.
            </div>
          ) : (
            <>
              <div className="vg-field">
                <label className="vg-field-label" htmlFor="vg-avail-skill">
                  Skill
                </label>
                <select
                  id="vg-avail-skill"
                  className="vg-select"
                  value={effectiveSkillId}
                  onChange={(e) => setSelectedSkillId(e.target.value)}
                >
                  {skillNodes.map((skill) => (
                    <option key={skill.id} value={skill.id}>
                      {skill.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="vg-field">
                <span className="vg-field-label">Max active projects</span>
                <div
                  className="vg-segmented vg-segmented-full"
                  role="group"
                  aria-label="Maximum active projects"
                >
                  {MAX_PROJECT_OPTIONS.map((opt) => (
                    <button
                      key={String(opt.value)}
                      type="button"
                      className={`vg-segmented-btn ${
                        maxProjects === opt.value ? 'is-active' : ''
                      }`}
                      onClick={() => setMaxProjects(opt.value)}
                      aria-pressed={maxProjects === opt.value}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="vg-availability-list vg-scroll">
                {matches.length === 0 ? (
                  <div className="vg-dropdown-empty">
                    No people with {selectedSkill?.name} match this workload limit.
                  </div>
                ) : (
                  matches.map((row) => {
                    const cue = getPersonWorkloadCue(row.projectCount);
                    return (
                      <button
                        key={row.person.id}
                        type="button"
                        className="vg-availability-row"
                        onClick={() => handleClickPerson(row.person.id)}
                        title={`Zoom to ${row.person.name}`}
                      >
                        <div className="vg-availability-row-main">
                          <span
                            className="vg-type-dot"
                            style={{
                              backgroundColor: NODE_TYPE_META.Person.color,
                            }}
                            aria-hidden="true"
                          />
                          <div className="vg-availability-row-text">
                            <span className="vg-availability-name">
                              {row.person.name}
                            </span>
                            <span className="vg-availability-context">
                              {row.orgContextLabel}
                            </span>
                          </div>
                        </div>
                        <span
                          className="vg-workload-pill"
                          style={{
                            borderColor: cue.badgeStroke,
                            color: cue.badgeText,
                          }}
                        >
                          {row.projectCount}{' '}
                          {row.projectCount === 1 ? 'proj' : 'projs'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="vg-availability-footer">
                <button
                  type="button"
                  className="vg-btn-primary vg-btn-sm vg-btn-full"
                  disabled={matches.length === 0}
                  onClick={handleHighlightOnGraph}
                >
                  <Sparkles size={13} aria-hidden="true" />
                  <span>Highlight on Graph</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
