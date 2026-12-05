import * as d3 from 'd3';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type RefObject,
} from 'react';
import { useGraphStore } from '../store/useGraphStore';
import {
  EDGE_TYPE_META,
  NODE_TYPE_META,
  type EdgeDto,
  type EdgeType,
  type NodeDto,
} from '../types/graph';
import { computeNeighborhood } from './neighborhood';
import {
  clipEdgeEndpoints,
  getCollideRadius,
  getInitials,
  getNodeGeometry,
  getPersonWorkloadCue,
  truncateLabel,
  type SimLink,
  type SimNode,
} from './nodeShapes';

const LINK_DISTANCE_BY_TYPE: Record<EdgeType, number> = {
  belongs_to: 120,
  subproject_of: 105,
  works_on: 135,
  uses: 120,
  has_skill: 105,
};

function getInitialCoords(index: number): { x: number; y: number } {
  // Golden-angle spiral keeps initial layout balanced without stacking at (0, 0).
  const angle = index * 2.399963229728653;
  const radius = 50 + Math.sqrt(index + 1) * 34;
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius,
  };
}

function renderNodeShapeContent(
  group: d3.Selection<SVGGElement, SimNode, null, undefined>,
  node: SimNode,
): void {
  const meta = NODE_TYPE_META[node.type];
  const geom = getNodeGeometry(node.type, node.isSubproject);

  group.selectAll('*').remove();

  // Selection ring (styled via CSS when .is-selected or .is-highlighted is present)
  if (geom.kind === 'circle') {
    const projectCount = node.activeProjectCount ?? 0;
    const workloadCue =
      node.type === 'Person' ? getPersonWorkloadCue(projectCount) : null;

    group
      .append('circle')
      .attr('class', 'vg-node-selection-ring')
      .attr('r', geom.radius + 6)
      .attr('fill', 'none')
      .attr('stroke', meta.border)
      .attr('stroke-width', 2)
      .attr('stroke-opacity', 0);

    if (workloadCue) {
      group
        .append('circle')
        .attr('class', 'vg-node-allocation-ring')
        .attr('r', geom.radius + 3)
        .attr('fill', 'none')
        .attr('stroke', workloadCue.ringStroke)
        .attr('stroke-width', 1.5)
        .attr('stroke-opacity', 0.72)
        .attr('pointer-events', 'none');
    }

    group
      .append('circle')
      .attr('class', 'vg-node-body')
      .attr('r', geom.radius)
      .attr('fill', meta.fill)
      .attr('stroke', meta.border)
      .attr('stroke-width', 1.75);

    group
      .append('text')
      .attr('class', 'vg-node-initials')
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'central')
      .attr('y', 0)
      .attr('fill', '#f8fafc')
      .attr('font-size', '12px')
      .attr('font-weight', '700')
      .attr('pointer-events', 'none')
      .text(getInitials(node.name));

    group
      .append('text')
      .attr('class', 'vg-node-sublabel')
      .attr('text-anchor', 'middle')
      .attr('y', geom.radius + 15)
      .attr('fill', '#e2e8f0')
      .attr('font-size', '11px')
      .attr('font-weight', '500')
      .attr('pointer-events', 'none')
      .text(truncateLabel(node.name, 18));

    if (workloadCue) {
      const badge = group
        .append('g')
        .attr('class', 'vg-node-count-badge')
        .attr('transform', `translate(${geom.radius - 2}, ${-geom.radius + 2})`)
        .attr('pointer-events', 'none');

      badge
        .append('circle')
        .attr('r', 8)
        .attr('fill', '#0f172a')
        .attr('stroke', workloadCue.badgeStroke)
        .attr('stroke-width', 1.5);

      badge
        .append('text')
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .attr('fill', workloadCue.badgeText)
        .attr('font-size', '9px')
        .attr('font-weight', '700')
        .text(String(projectCount));
    }
  } else {
    const halfW = geom.width / 2;
    const halfH = geom.height / 2;

    group
      .append('rect')
      .attr('class', 'vg-node-selection-ring')
      .attr('x', -halfW - 4)
      .attr('y', -halfH - 4)
      .attr('width', geom.width + 8)
      .attr('height', geom.height + 8)
      .attr('rx', geom.rx + 3)
      .attr('fill', 'none')
      .attr('stroke', meta.border)
      .attr('stroke-width', 2)
      .attr('stroke-opacity', 0);

    // Solid dark backdrop behind translucent fill so edges never show through
    group
      .append('rect')
      .attr('x', -halfW)
      .attr('y', -halfH)
      .attr('width', geom.width)
      .attr('height', geom.height)
      .attr('rx', geom.rx)
      .attr('fill', '#0f172a');

    group
      .append('rect')
      .attr('class', 'vg-node-body')
      .attr('x', -halfW)
      .attr('y', -halfH)
      .attr('width', geom.width)
      .attr('height', geom.height)
      .attr('rx', geom.rx)
      .attr('fill', meta.fill)
      .attr('stroke', meta.border)
      .attr('stroke-width', node.type === 'Organization' ? 2 : 1.5);

    if (geom.doubleBorder) {
      group
        .append('rect')
        .attr('x', -halfW + 4)
        .attr('y', -halfH + 4)
        .attr('width', geom.width - 8)
        .attr('height', geom.height - 8)
        .attr('rx', Math.max(4, geom.rx - 3))
        .attr('fill', 'none')
        .attr('stroke', meta.border)
        .attr('stroke-opacity', 0.45)
        .attr('stroke-width', 1)
        .attr('pointer-events', 'none');
    }

    if (node.type === 'Office') {
      // Subtle location accent dot on the left side
      group
        .append('circle')
        .attr('cx', -halfW + 14)
        .attr('cy', 0)
        .attr('r', 4)
        .attr('fill', meta.border)
        .attr('pointer-events', 'none');

      group
        .append('circle')
        .attr('cx', -halfW + 14)
        .attr('cy', 0)
        .attr('r', 7)
        .attr('fill', 'none')
        .attr('stroke', meta.border)
        .attr('stroke-opacity', 0.45)
        .attr('stroke-width', 1)
        .attr('pointer-events', 'none');
    } else if (node.type === 'Skill') {
      group
        .append('circle')
        .attr('cx', -halfW + 11)
        .attr('cy', 0)
        .attr('r', 3)
        .attr('fill', meta.border)
        .attr('pointer-events', 'none');
    }

    if (node.type === 'Project' && node.isSubproject) {
      const subBadge = group
        .append('g')
        .attr('transform', `translate(${-halfW + 6}, ${-halfH - 6})`)
        .attr('pointer-events', 'none');

      subBadge
        .append('rect')
        .attr('width', 28)
        .attr('height', 13)
        .attr('rx', 4)
        .attr('fill', '#0f172a')
        .attr('stroke', '#60a5fa')
        .attr('stroke-width', 1);

      subBadge
        .append('text')
        .attr('x', 14)
        .attr('y', 6.5)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .attr('fill', '#93c5fd')
        .attr('font-size', '8px')
        .attr('font-weight', '700')
        .attr('letter-spacing', '0.04em')
        .text('SUB');
    }

    const labelX =
      node.type === 'Office' ? 6 : node.type === 'Skill' ? 5 : 0;
    const maxChars =
      node.type === 'Organization'
        ? 17
        : node.type === 'Office'
          ? 13
          : node.type === 'Project' && node.isSubproject
            ? 12
            : node.type === 'Software'
              ? 13
              : node.type === 'Skill'
                ? 11
                : 15;

    group
      .append('text')
      .attr('class', 'vg-node-label')
      .attr('x', labelX)
      .attr('y', node.type === 'Organization' ? -3 : 0)
      .attr('text-anchor', 'middle')
      .attr('dominant-baseline', 'central')
      .attr('fill', '#f8fafc')
      .attr('font-size', node.type === 'Organization' ? '12.5px' : '11.5px')
      .attr('font-weight', node.type === 'Organization' ? '700' : '600')
      .attr('pointer-events', 'none')
      .text(truncateLabel(node.name, maxChars));

    if (node.type === 'Organization') {
      group
        .append('text')
        .attr('x', 0)
        .attr('y', 12)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'central')
        .attr('fill', '#a5b4fc')
        .attr('font-size', '9px')
        .attr('font-weight', '600')
        .attr('letter-spacing', '0.06em')
        .attr('pointer-events', 'none')
        .text('ORG');
    }
  }

  // Subtle pin glyph (visibility controlled via .vg-node-pin-glyph / .is-pinned)
  const pinX = geom.kind === 'circle' ? -geom.radius + 2 : geom.width / 2 - 4;
  const pinY = geom.kind === 'circle' ? -geom.radius + 2 : -geom.height / 2 + 4;
  const pinGlyph = group
    .append('g')
    .attr('class', 'vg-node-pin-glyph')
    .attr('transform', `translate(${pinX}, ${pinY})`)
    .attr('pointer-events', 'none');

  pinGlyph
    .append('circle')
    .attr('r', 6.5)
    .attr('fill', '#0f172a')
    .attr('stroke', '#fbbf24')
    .attr('stroke-width', 1.25);

  pinGlyph
    .append('circle')
    .attr('r', 2.2)
    .attr('fill', '#fbbf24');

  let titleText = `${node.name} · ${meta.label}`;
  if (node.type === 'Person') {
    const count = node.activeProjectCount ?? 0;
    const cue = getPersonWorkloadCue(count);
    const projectWord = count === 1 ? 'active project' : 'active projects';
    titleText = `${node.name} · ${meta.label} · ${count} ${projectWord} (${cue.label})`;
  }
  group.append('title').text(titleText);
}

export interface DraftEdgeState {
  sourceNodeId: string;
  targetNodeId: string | null;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface NodeScreenPosition {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
}

export interface UseForceSimulationOptions {
  onDraftChange?: (draft: DraftEdgeState | null) => void;
  onDraftComplete?: (sourceNodeId: string, targetNodeId: string) => void;
  onEdgeClick?: (edgeId: string, midpointWorld: { x: number; y: number }) => void;
}

export interface UseForceSimulationResult {
  zoomToNode: (nodeId: string) => void;
  fitAll: () => void;
  reheat: () => void;
  getNodeScreenPosition: (nodeId: string) => NodeScreenPosition | null;
  getNodeWorldPosition: (nodeId: string) => { x: number; y: number } | null;
  screenToWorld: (clientX: number, clientY: number) => { x: number; y: number } | null;
  worldToScreen: (worldX: number, worldY: number) => { x: number; y: number };
  subscribePositions: (listener: () => void) => () => void;
  cancelDraft: () => void;
}

function getSourceEventClientCoords(
  sourceEvent: unknown,
): { clientX: number; clientY: number } | null {
  if (!sourceEvent || typeof sourceEvent !== 'object') {
    return null;
  }
  const ev = sourceEvent as {
    clientX?: number;
    clientY?: number;
    touches?: ArrayLike<{ clientX: number; clientY: number }>;
    changedTouches?: ArrayLike<{ clientX: number; clientY: number }>;
  };
  if (typeof ev.clientX === 'number' && typeof ev.clientY === 'number') {
    return { clientX: ev.clientX, clientY: ev.clientY };
  }
  const touch = ev.touches?.[0] ?? ev.changedTouches?.[0];
  if (touch) {
    return { clientX: touch.clientX, clientY: touch.clientY };
  }
  return null;
}

function distanceToNodeBoundary(
  wx: number,
  wy: number,
  node: SimNode,
): number {
  const nx = node.x ?? 0;
  const ny = node.y ?? 0;
  const geom = getNodeGeometry(node.type, node.isSubproject);
  if (geom.kind === 'circle') {
    return Math.hypot(wx - nx, wy - ny) - geom.radius;
  }
  const dx = Math.max(0, Math.abs(wx - nx) - geom.width / 2);
  const dy = Math.max(0, Math.abs(wy - ny) - geom.height / 2);
  return Math.hypot(dx, dy);
}

export function useForceSimulation(
  svgRef: RefObject<SVGSVGElement | null>,
  options: UseForceSimulationOptions = {},
): UseForceSimulationResult {
  const nodesById = useGraphStore((state) => state.nodesById);
  const edgesById = useGraphStore((state) => state.edgesById);
  const visibleTypes = useGraphStore((state) => state.visibleTypes);
  const pinnedNodeIds = useGraphStore((state) => state.pinnedNodeIds);
  const selectedNodeId = useGraphStore((state) => state.selectedNodeId);
  const focusDepth = useGraphStore((state) => state.focusDepth);
  const customHighlight = useGraphStore((state) => state.customHighlight);
  const showEdgeLabels = useGraphStore((state) => state.showEdgeLabels);
  const mode = useGraphStore((state) => state.mode);
  const selectNode = useGraphStore((state) => state.selectNode);
  const togglePinNode = useGraphStore((state) => state.togglePinNode);
  const consumeSpawnHint = useGraphStore((state) => state.consumeSpawnHint);

  const nodesMapRef = useRef<Map<string, SimNode>>(new Map());
  const simulationRef = useRef<d3.Simulation<SimNode, SimLink> | null>(null);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const zoomTransformRef = useRef<d3.ZoomTransform>(d3.zoomIdentity);
  const hasCenteredRef = useRef(false);
  const hasAutoFittedRef = useRef(false);
  const spawnCounterRef = useRef(0);
  const positionListenersRef = useRef<Set<() => void>>(new Set());
  const rafPendingRef = useRef<number | null>(null);
  const draftCancelledRef = useRef(false);

  const pinnedIdsRef = useRef(pinnedNodeIds);
  const visibleTypesRef = useRef(visibleTypes);
  const selectNodeRef = useRef(selectNode);
  const togglePinNodeRef = useRef(togglePinNode);
  const showEdgeLabelsRef = useRef(showEdgeLabels);
  const modeRef = useRef(mode);
  const onDraftChangeRef = useRef(options.onDraftChange);
  const onDraftCompleteRef = useRef(options.onDraftComplete);
  const onEdgeClickRef = useRef(options.onEdgeClick);

  useEffect(() => {
    pinnedIdsRef.current = pinnedNodeIds;
    visibleTypesRef.current = visibleTypes;
    selectNodeRef.current = selectNode;
    togglePinNodeRef.current = togglePinNode;
    showEdgeLabelsRef.current = showEdgeLabels;
    modeRef.current = mode;
    onDraftChangeRef.current = options.onDraftChange;
    onDraftCompleteRef.current = options.onDraftComplete;
    onEdgeClickRef.current = options.onEdgeClick;
  }, [
    pinnedNodeIds,
    visibleTypes,
    selectNode,
    togglePinNode,
    showEdgeLabels,
    mode,
    options.onDraftChange,
    options.onDraftComplete,
    options.onEdgeClick,
  ]);

  // Derived visible data & neighborhood focus sets
  const { visibleNodes, visibleEdges, neighborhood } = useMemo(() => {
    const allNodes = Object.values(nodesById);
    const allEdges = Object.values(edgesById);

    const visNodes: NodeDto[] = [];
    const visNodeIds = new Set<string>();
    for (const node of allNodes) {
      if (visibleTypes[node.type]) {
        visNodes.push(node);
        visNodeIds.add(node.id);
      }
    }

    const visEdges: EdgeDto[] = [];
    for (const edge of allEdges) {
      if (visNodeIds.has(edge.sourceNodeId) && visNodeIds.has(edge.targetNodeId)) {
        visEdges.push(edge);
      }
    }

    const focus =
      selectedNodeId && visNodeIds.has(selectedNodeId)
        ? computeNeighborhood(selectedNodeId, visEdges, visNodeIds, focusDepth)
        : null;

    return {
      visibleNodes: visNodes,
      visibleEdges: visEdges,
      neighborhood: focus,
    };
  }, [nodesById, edgesById, visibleTypes, selectedNodeId, focusDepth]);

  const customHighlightSets = useMemo(() => {
    if (!customHighlight) {
      return null;
    }
    return {
      nodeIds: new Set(customHighlight.nodeIds),
      edgeIds: new Set(customHighlight.edgeIds),
    };
  }, [customHighlight]);

  const schedulePositionNotify = useCallback(() => {
    if (
      positionListenersRef.current.size === 0 ||
      rafPendingRef.current !== null
    ) {
      return;
    }
    rafPendingRef.current = window.requestAnimationFrame(() => {
      rafPendingRef.current = null;
      for (const listener of positionListenersRef.current) {
        listener();
      }
    });
  }, []);

  const updateTickPositions = useCallback(() => {
    const svgEl = svgRef.current;
    if (!svgEl) {
      return;
    }

    const svg = d3.select(svgEl);

    svg
      .select<SVGGElement>('g.vg-nodes')
      .selectAll<SVGGElement, SimNode>('g.vg-graph-node')
      .attr('transform', (d) => `translate(${d.x ?? 0}, ${d.y ?? 0})`);

    svg
      .select<SVGGElement>('g.vg-edges')
      .selectAll<SVGGElement, SimLink>('g.vg-graph-edge-group')
      .each(function (d) {
        const source = d.source as SimNode;
        const target = d.target as SimNode;
        const clipped = clipEdgeEndpoints(source, target);
        const g = d3.select(this);
        g.select('line.vg-graph-edge-hit')
          .attr('x1', clipped.x1)
          .attr('y1', clipped.y1)
          .attr('x2', clipped.x2)
          .attr('y2', clipped.y2);
        g.select('line.vg-graph-edge')
          .attr('x1', clipped.x1)
          .attr('y1', clipped.y1)
          .attr('x2', clipped.x2)
          .attr('y2', clipped.y2);
      });

    if (showEdgeLabelsRef.current) {
      svg
        .select<SVGGElement>('g.vg-edge-labels')
        .selectAll<SVGGElement, SimLink>('g.vg-graph-edge-label')
        .attr('transform', (d) => {
          const source = d.source as SimNode;
          const target = d.target as SimNode;
          const mx = ((source.x ?? 0) + (target.x ?? 0)) / 2;
          const my = ((source.y ?? 0) + (target.y ?? 0)) / 2;
          return `translate(${mx}, ${my})`;
        });
    }

    schedulePositionNotify();
  }, [svgRef, schedulePositionNotify]);

  const fitAll = useCallback(() => {
    const svgEl = svgRef.current;
    const zoom = zoomRef.current;
    if (!svgEl || !zoom) {
      return;
    }

    const width = svgEl.clientWidth || 960;
    const height = svgEl.clientHeight || 640;

    const activeNodes = Array.from(nodesMapRef.current.values()).filter(
      (node) => visibleTypesRef.current[node.type],
    );

    if (activeNodes.length === 0) {
      const reset = d3.zoomIdentity.translate(width / 2, height / 2);
      d3.select(svgEl)
        .transition()
        .duration(360)
        .ease(d3.easeCubicOut)
        .call(zoom.transform, reset);
      return;
    }

    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const node of activeNodes) {
      const geom = getNodeGeometry(node.type, node.isSubproject);
      const halfW = geom.kind === 'circle' ? geom.radius + 20 : geom.width / 2;
      const halfH = geom.kind === 'circle' ? geom.radius + 24 : geom.height / 2;
      const nx = node.x ?? 0;
      const ny = node.y ?? 0;
      minX = Math.min(minX, nx - halfW);
      maxX = Math.max(maxX, nx + halfW);
      minY = Math.min(minY, ny - halfH);
      maxY = Math.max(maxY, ny + halfH);
    }

    const padding = 68;
    const boxW = Math.max(120, maxX - minX);
    const boxH = Math.max(120, maxY - minY);
    const scale = Math.max(
      0.2,
      Math.min(
        1.35,
        Math.min((width - padding * 2) / boxW, (height - padding * 2) / boxH),
      ),
    );
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const nextTransform = d3.zoomIdentity
      .translate(width / 2 - cx * scale, height / 2 - cy * scale)
      .scale(scale);

    d3.select(svgEl)
      .transition()
      .duration(450)
      .ease(d3.easeCubicOut)
      .call(zoom.transform, nextTransform);
  }, [svgRef]);

  const zoomToNode = useCallback(
    (nodeId: string) => {
      const svgEl = svgRef.current;
      const zoom = zoomRef.current;
      const node = nodesMapRef.current.get(nodeId);
      if (!svgEl || !zoom || !node) {
        return;
      }

      const width = svgEl.clientWidth || 960;
      const height = svgEl.clientHeight || 640;
      const targetScale = Math.min(
        1.6,
        Math.max(zoomTransformRef.current.k, 1.15),
      );
      const nx = node.x ?? 0;
      const ny = node.y ?? 0;

      const nextTransform = d3.zoomIdentity
        .translate(width / 2 - nx * targetScale, height / 2 - ny * targetScale)
        .scale(targetScale);

      d3.select(svgEl)
        .transition()
        .duration(450)
        .ease(d3.easeCubicOut)
        .call(zoom.transform, nextTransform);
    },
    [svgRef],
  );

  const reheat = useCallback(() => {
    const sim = simulationRef.current;
    if (!sim) {
      return;
    }
    sim.alpha(0.6).restart();
  }, []);

  const getNodeWorldPosition = useCallback((nodeId: string) => {
    const node = nodesMapRef.current.get(nodeId);
    if (!node) {
      return null;
    }
    return {
      x: node.x ?? 0,
      y: node.y ?? 0,
    };
  }, []);

  const getNodeScreenPosition = useCallback((nodeId: string) => {
    const node = nodesMapRef.current.get(nodeId);
    if (!node) {
      return null;
    }
    const transform = zoomTransformRef.current;
    const geom = getNodeGeometry(node.type, node.isSubproject);
    const halfWidth =
      (geom.kind === 'circle' ? geom.radius : geom.width / 2) * transform.k;
    const halfHeight =
      (geom.kind === 'circle' ? geom.radius : geom.height / 2) * transform.k;

    return {
      x: transform.applyX(node.x ?? 0),
      y: transform.applyY(node.y ?? 0),
      halfWidth,
      halfHeight,
    };
  }, []);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const svgEl = svgRef.current;
      if (!svgEl) {
        return null;
      }
      const rect = svgEl.getBoundingClientRect();
      const [x, y] = zoomTransformRef.current.invert([
        clientX - rect.left,
        clientY - rect.top,
      ]);
      return { x, y };
    },
    [svgRef],
  );

  const worldToScreen = useCallback((worldX: number, worldY: number) => {
    const transform = zoomTransformRef.current;
    return {
      x: transform.applyX(worldX),
      y: transform.applyY(worldY),
    };
  }, []);

  const subscribePositions = useCallback((listener: () => void) => {
    positionListenersRef.current.add(listener);
    return () => {
      positionListenersRef.current.delete(listener);
    };
  }, []);

  const cancelDraft = useCallback(() => {
    draftCancelledRef.current = true;
    const svgEl = svgRef.current;
    if (svgEl) {
      d3.select(svgEl)
        .select<SVGGElement>('g.vg-nodes')
        .selectAll<SVGGElement, SimNode>('g.vg-graph-node')
        .classed('is-draft-target', false);
    }
    onDraftChangeRef.current?.(null);
  }, [svgRef]);

  // Initialize simulation & zoom behavior once when SVG mounts
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) {
      return;
    }

    const svg = d3.select(svgEl);
    const viewport = svg.select<SVGGElement>('g.vg-viewport');

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.15, 3.5])
      .on('zoom', (event: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        zoomTransformRef.current = event.transform;
        viewport.attr('transform', event.transform.toString());
        schedulePositionNotify();
      });

    svg.call(zoom);
    zoomRef.current = zoom;

    if (!hasCenteredRef.current) {
      const width = svgEl.clientWidth || 960;
      const height = svgEl.clientHeight || 640;
      const initialTransform = d3.zoomIdentity.translate(width / 2, height / 2);
      svg.call(zoom.transform, initialTransform);
      hasCenteredRef.current = true;
    }

    svg.on('click', (event: MouseEvent) => {
      if (event.defaultPrevented) {
        return;
      }
      if (event.target === svgEl) {
        selectNodeRef.current(null);
      }
    });

    const simulation = d3
      .forceSimulation<SimNode, SimLink>([])
      .force(
        'link',
        d3
          .forceLink<SimNode, SimLink>([])
          .id((d) => d.id)
          .distance((link) => LINK_DISTANCE_BY_TYPE[link.type] ?? 120)
          .strength(0.65),
      )
      .force(
        'charge',
        d3.forceManyBody<SimNode>().strength(-460).distanceMax(650),
      )
      .force(
        'collide',
        d3
          .forceCollide<SimNode>()
          .radius((d) => getCollideRadius(d.type, d.isSubproject) + 18)
          .strength(0.85),
      )
      .force('x', d3.forceX<SimNode>(0).strength(0.04))
      .force('y', d3.forceY<SimNode>(0).strength(0.04))
      .alphaDecay(0.028)
      .on('tick', updateTickPositions);

    simulationRef.current = simulation;

    return () => {
      simulation.stop();
      simulationRef.current = null;
      if (rafPendingRef.current !== null) {
        window.cancelAnimationFrame(rafPendingRef.current);
        rafPendingRef.current = null;
      }
      svg.on('.zoom', null);
      svg.on('click', null);
    };
  }, [svgRef, updateTickPositions, schedulePositionNotify]);

  // Reconcile graph data, visibility filters, and pin states cleanly
  useEffect(() => {
    const svgEl = svgRef.current;
    const simulation = simulationRef.current;
    if (!svgEl || !simulation) {
      return;
    }

    const allEdges = Object.values(edgesById);

    // Precompute derived node badges across all known edges
    const subprojectNodeIds = new Set<string>();
    const personProjectCounts = new Map<string, number>();

    for (const edge of allEdges) {
      if (edge.type === 'subproject_of') {
        subprojectNodeIds.add(edge.sourceNodeId);
      } else if (edge.type === 'works_on') {
        const sourceNode = nodesById[edge.sourceNodeId];
        const targetNode = nodesById[edge.targetNodeId];
        if (sourceNode?.type === 'Person') {
          personProjectCounts.set(
            sourceNode.id,
            (personProjectCounts.get(sourceNode.id) ?? 0) + 1,
          );
        }
        if (targetNode?.type === 'Person') {
          personProjectCounts.set(
            targetNode.id,
            (personProjectCounts.get(targetNode.id) ?? 0) + 1,
          );
        }
      }
    }

    const existingMap = nodesMapRef.current;
    // Remove deleted nodes
    for (const existingId of existingMap.keys()) {
      if (!(existingId in nodesById)) {
        existingMap.delete(existingId);
      }
    }

    let topologyChanged = false;
    let pinUnpinned = false;

    // Upsert all nodes without clobbering existing simulation coordinates
    for (const dto of Object.values(nodesById)) {
      const isSubproject =
        dto.type === 'Project' && subprojectNodeIds.has(dto.id);
      const activeProjectCount =
        dto.type === 'Person' ? (personProjectCounts.get(dto.id) ?? 0) : undefined;
      const isPinned = Boolean(pinnedNodeIds[dto.id]);

      const existing = existingMap.get(dto.id);
      if (existing) {
        const wasPinned = existing.fx !== null && existing.fx !== undefined;
        existing.type = dto.type;
        existing.name = dto.name;
        existing.description = dto.description;
        existing.createdByUserId = dto.createdByUserId;
        existing.createdAt = dto.createdAt;
        existing.updatedAt = dto.updatedAt;
        existing.isSubproject = isSubproject;
        existing.activeProjectCount = activeProjectCount;

        if (isPinned) {
          existing.fx = existing.x ?? 0;
          existing.fy = existing.y ?? 0;
        } else if (wasPinned) {
          existing.fx = null;
          existing.fy = null;
          pinUnpinned = true;
        }
      } else {
        topologyChanged = true;
        const hint = consumeSpawnHint(dto.id);
        let x: number;
        let y: number;

        if (hint) {
          x = hint.x;
          y = hint.y;
        } else {
          // Try spawning near an already-placed connected neighbor if one exists
          let neighbor: SimNode | undefined;
          for (const edge of allEdges) {
            if (edge.sourceNodeId === dto.id) {
              neighbor = existingMap.get(edge.targetNodeId);
            } else if (edge.targetNodeId === dto.id) {
              neighbor = existingMap.get(edge.sourceNodeId);
            }
            if (neighbor) {
              break;
            }
          }

          if (neighbor && neighbor.x !== undefined && neighbor.y !== undefined) {
            const angle = (spawnCounterRef.current++ * 1.9) % (Math.PI * 2);
            x = neighbor.x + Math.cos(angle) * 90;
            y = neighbor.y + Math.sin(angle) * 90;
          } else {
            const coords = getInitialCoords(spawnCounterRef.current++);
            x = coords.x;
            y = coords.y;
          }
        }

        const simNode: SimNode = {
          ...dto,
          isSubproject,
          activeProjectCount,
          x,
          y,
          fx: isPinned ? x : null,
          fy: isPinned ? y : null,
        };
        existingMap.set(dto.id, simNode);
      }
    }

    const simNodes: SimNode[] = [];
    for (const visNode of visibleNodes) {
      const simNode = existingMap.get(visNode.id);
      if (simNode) {
        simNodes.push(simNode);
      }
    }

    const simLinks: SimLink[] = [];
    for (const edge of visibleEdges) {
      const sourceNode = existingMap.get(edge.sourceNodeId);
      const targetNode = existingMap.get(edge.targetNodeId);
      if (sourceNode && targetNode) {
        simLinks.push({
          id: edge.id,
          type: edge.type,
          sourceId: edge.sourceNodeId,
          targetId: edge.targetNodeId,
          source: sourceNode,
          target: targetNode,
        });
      }
    }

    const prevNodeCount = simulation.nodes().length;
    const prevLinkCount =
      simulation.force<d3.ForceLink<SimNode, SimLink>>('link')?.links().length ?? 0;

    if (
      prevNodeCount !== simNodes.length ||
      prevLinkCount !== simLinks.length
    ) {
      topologyChanged = true;
    }

    const svg = d3.select(svgEl);

    // Join edges (every edge <g> has a wide invisible hit-target + visible stroke)
    const edgesGroup = svg.select<SVGGElement>('g.vg-edges');
    const edgeGroups = edgesGroup
      .selectAll<SVGGElement, SimLink>('g.vg-graph-edge-group')
      .data(simLinks, (d) => d.id)
      .join((enter) => {
        const g = enter.append('g').attr('class', 'vg-graph-edge-group');
        g.append('line')
          .attr('class', 'vg-graph-edge-hit')
          .attr('stroke', 'transparent')
          .attr('stroke-width', 14)
          .attr('stroke-linecap', 'round');
        g.append('line')
          .attr('class', 'vg-graph-edge')
          .attr('stroke-linecap', 'round')
          .attr('pointer-events', 'none');
        return g;
      });

    edgeGroups
      .select<SVGLineElement>('line.vg-graph-edge')
      .attr('stroke', (d) => EDGE_TYPE_META[d.type].color)
      .attr('stroke-width', 1.65)
      .attr('stroke-opacity', 0.72)
      .attr('stroke-dasharray', (d) => EDGE_TYPE_META[d.type].strokeDasharray)
      .attr('marker-end', (d) =>
        EDGE_TYPE_META[d.type].hasArrow ? `url(#vg-arrow-${d.type})` : null,
      );

    edgeGroups.on('click', (event: MouseEvent, d) => {
      if (modeRef.current !== 'edit') {
        return;
      }
      event.stopPropagation();
      const source = d.source as SimNode;
      const target = d.target as SimNode;
      const mx = ((source.x ?? 0) + (target.x ?? 0)) / 2;
      const my = ((source.y ?? 0) + (target.y ?? 0)) / 2;
      onEdgeClickRef.current?.(d.id, { x: mx, y: my });
    });

    // Join edge midpoint labels
    const edgeLabelsGroup = svg.select<SVGGElement>('g.vg-edge-labels');
    edgeLabelsGroup.style('display', showEdgeLabels ? '' : 'none');

    const labelData = showEdgeLabels ? simLinks : [];
    const labelSelection = edgeLabelsGroup
      .selectAll<SVGGElement, SimLink>('g.vg-graph-edge-label')
      .data(labelData, (d) => d.id)
      .join((enter) => {
        const g = enter.append('g').attr('class', 'vg-graph-edge-label');
        g.append('rect')
          .attr('rx', 6)
          .attr('height', 16)
          .attr('y', -8)
          .attr('fill', 'rgba(11, 17, 32, 0.88)')
          .attr('stroke-width', 0.9);
        g.append('text')
          .attr('text-anchor', 'middle')
          .attr('dominant-baseline', 'central')
          .attr('y', 0)
          .attr('font-size', '9.5px')
          .attr('font-weight', '600');
        return g;
      });

    labelSelection.each(function (d) {
      const meta = EDGE_TYPE_META[d.type];
      const textWidth = Math.max(36, meta.displayLabel.length * 5.6 + 12);
      const g = d3.select(this);
      g.select('rect')
        .attr('width', textWidth)
        .attr('x', -textWidth / 2)
        .attr('stroke', meta.color)
        .attr('stroke-opacity', 0.4);
      g.select('text')
        .attr('fill', meta.color)
        .text(meta.displayLabel);
    });

    // Drag behavior for nodes: physics move in Explore mode, rubber-band draft in Edit mode
    let dragMoved = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let activeDraftTargetId: string | null = null;

    const dragBehavior = d3
      .drag<SVGGElement, SimNode>()
      .on('start', (event: d3.D3DragEvent<SVGGElement, SimNode, SimNode>, d) => {
        event.sourceEvent.stopPropagation();
        dragMoved = false;
        activeDraftTargetId = null;

        if (modeRef.current === 'edit') {
          draftCancelledRef.current = false;
          const coords = getSourceEventClientCoords(event.sourceEvent);
          dragStartX = coords?.clientX ?? 0;
          dragStartY = coords?.clientY ?? 0;
          return;
        }

        dragStartX = event.x;
        dragStartY = event.y;
        if (!event.active) {
          simulation.alphaTarget(0.28).restart();
        }
        d.fx = d.x;
        d.fy = d.y;
      })
      .on('drag', (event: d3.D3DragEvent<SVGGElement, SimNode, SimNode>, d) => {
        if (modeRef.current === 'edit') {
          if (draftCancelledRef.current) {
            return;
          }
          const coords = getSourceEventClientCoords(event.sourceEvent);
          if (!coords) {
            return;
          }
          if (
            !dragMoved &&
            Math.hypot(coords.clientX - dragStartX, coords.clientY - dragStartY) <= 4
          ) {
            return;
          }
          dragMoved = true;

          const world = screenToWorld(coords.clientX, coords.clientY);
          if (!world) {
            return;
          }

          let bestTarget: SimNode | null = null;
          let bestDist = 16;
          for (const candidate of nodesMapRef.current.values()) {
            if (
              candidate.id === d.id ||
              !visibleTypesRef.current[candidate.type]
            ) {
              continue;
            }
            const dist = distanceToNodeBoundary(world.x, world.y, candidate);
            if (dist < bestDist) {
              bestDist = dist;
              bestTarget = candidate;
            }
          }

          activeDraftTargetId = bestTarget?.id ?? null;
          svg
            .select<SVGGElement>('g.vg-nodes')
            .selectAll<SVGGElement, SimNode>('g.vg-graph-node')
            .classed('is-draft-target', (node) => node.id === activeDraftTargetId);

          onDraftChangeRef.current?.({
            sourceNodeId: d.id,
            targetNodeId: activeDraftTargetId,
            x1: d.x ?? 0,
            y1: d.y ?? 0,
            x2: bestTarget ? (bestTarget.x ?? world.x) : world.x,
            y2: bestTarget ? (bestTarget.y ?? world.y) : world.y,
          });
          return;
        }

        if (Math.hypot(event.x - dragStartX, event.y - dragStartY) > 3) {
          dragMoved = true;
        }
        d.fx = event.x;
        d.fy = event.y;
      })
      .on('end', (event: d3.D3DragEvent<SVGGElement, SimNode, SimNode>, d) => {
        if (modeRef.current === 'edit') {
          svg
            .select<SVGGElement>('g.vg-nodes')
            .selectAll<SVGGElement, SimNode>('g.vg-graph-node')
            .classed('is-draft-target', false);

          const wasCancelled = draftCancelledRef.current;
          draftCancelledRef.current = false;
          onDraftChangeRef.current?.(null);

          if (!wasCancelled && dragMoved && activeDraftTargetId) {
            onDraftCompleteRef.current?.(d.id, activeDraftTargetId);
          }
          activeDraftTargetId = null;
          return;
        }

        if (!event.active) {
          simulation.alphaTarget(0);
        }
        if (pinnedIdsRef.current[d.id]) {
          d.fx = d.x;
          d.fy = d.y;
        } else {
          d.fx = null;
          d.fy = null;
        }
      });

    // Join nodes
    const nodesGroup = svg.select<SVGGElement>('g.vg-nodes');
    const nodeSelection = nodesGroup
      .selectAll<SVGGElement, SimNode>('g.vg-graph-node')
      .data(simNodes, (d) => d.id)
      .join((enter) =>
        enter
          .append('g')
          .attr('class', 'vg-graph-node')
          .attr('transform', (d) => `translate(${d.x ?? 0}, ${d.y ?? 0})`),
      );

    nodeSelection.each(function (d) {
      const el = d3.select<SVGGElement, SimNode>(this);
      const countKey = d.type === 'Person' ? (d.activeProjectCount ?? 0) : '';
      const sig = `${d.type}|${d.name}|${Boolean(d.isSubproject)}|${countKey}`;
      if (el.attr('data-render-sig') !== sig) {
        el.attr('data-render-sig', sig);
        renderNodeShapeContent(el, d);
      }
    });

    nodeSelection
      .call(dragBehavior)
      .on('click', (event: MouseEvent, d) => {
        event.stopPropagation();
        if (event.defaultPrevented || dragMoved) {
          dragMoved = false;
          return;
        }
        selectNodeRef.current(d.id);
      })
      .on('dblclick', (event: MouseEvent, d) => {
        event.stopPropagation();
        event.preventDefault();
        togglePinNodeRef.current(d.id);
      });

    // Apply simulation data & forces
    simulation.nodes(simNodes);
    const linkForce =
      simulation.force<d3.ForceLink<SimNode, SimLink>>('link');
    if (linkForce) {
      linkForce.links(simLinks);
    }

    updateTickPositions();

    if (topologyChanged) {
      simulation.alpha(0.75).restart();
    } else if (pinUnpinned) {
      simulation.alpha(0.25).restart();
    }
  }, [
    svgRef,
    nodesById,
    edgesById,
    visibleNodes,
    visibleEdges,
    pinnedNodeIds,
    showEdgeLabels,
    consumeSpawnHint,
    updateTickPositions,
    screenToWorld,
  ]);

  // Auto-fit once after initial non-empty graph load settles
  useEffect(() => {
    if (hasAutoFittedRef.current || visibleNodes.length === 0) {
      return;
    }
    hasAutoFittedRef.current = true;
    const timer = window.setTimeout(() => {
      fitAll();
    }, 450);
    return () => {
      window.clearTimeout(timer);
    };
  }, [visibleNodes.length, fitAll]);

  // Apply selection, pin glyph, custom highlight, and neighborhood dimming classes without restarting physics
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) {
      return;
    }

    const svg = d3.select(svgEl);
    const activeHighlight = neighborhood === null ? customHighlightSets : null;

    svg
      .select<SVGGElement>('g.vg-nodes')
      .selectAll<SVGGElement, SimNode>('g.vg-graph-node')
      .classed('is-selected', (d) => d.id === selectedNodeId)
      .classed('is-pinned', (d) => Boolean(pinnedNodeIds[d.id]))
      .classed(
        'is-highlighted',
        (d) => activeHighlight !== null && activeHighlight.nodeIds.has(d.id),
      )
      .classed('is-dimmed', (d) => {
        if (neighborhood !== null) {
          return !neighborhood.nodeIds.has(d.id);
        }
        if (activeHighlight !== null) {
          return !activeHighlight.nodeIds.has(d.id);
        }
        return false;
      });

    svg
      .select<SVGGElement>('g.vg-edges')
      .selectAll<SVGGElement, SimLink>('g.vg-graph-edge-group')
      .select<SVGLineElement>('line.vg-graph-edge')
      .classed(
        'is-highlighted',
        (d) => activeHighlight !== null && activeHighlight.edgeIds.has(d.id),
      )
      .classed('is-dimmed', (d) => {
        if (neighborhood !== null) {
          return !neighborhood.edgeIds.has(d.id);
        }
        if (activeHighlight !== null) {
          return !activeHighlight.edgeIds.has(d.id);
        }
        return false;
      })
      .attr('stroke-width', (d) => {
        if (neighborhood !== null && neighborhood.edgeIds.has(d.id)) {
          return 2.15;
        }
        if (activeHighlight !== null && activeHighlight.edgeIds.has(d.id)) {
          return 2.6;
        }
        return 1.65;
      });

    svg
      .select<SVGGElement>('g.vg-edge-labels')
      .selectAll<SVGGElement, SimLink>('g.vg-graph-edge-label')
      .classed('is-dimmed', (d) => {
        if (neighborhood !== null) {
          return !neighborhood.edgeIds.has(d.id);
        }
        if (activeHighlight !== null) {
          return !activeHighlight.edgeIds.has(d.id);
        }
        return false;
      });
  }, [
    svgRef,
    selectedNodeId,
    pinnedNodeIds,
    neighborhood,
    customHighlightSets,
    visibleNodes,
    visibleEdges,
    showEdgeLabels,
  ]);

  return {
    zoomToNode,
    fitAll,
    reheat,
    getNodeScreenPosition,
    getNodeWorldPosition,
    screenToWorld,
    worldToScreen,
    subscribePositions,
    cancelDraft,
  };
}
