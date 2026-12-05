import type * as d3 from 'd3';
import type { EdgeType, NodeDto, NodeType } from '../types/graph';

export interface SimNode extends d3.SimulationNodeDatum, NodeDto {
  isSubproject?: boolean;
  activeProjectCount?: number;
}

export interface SimLink extends d3.SimulationLinkDatum<SimNode> {
  id: string;
  type: EdgeType;
  sourceId: string;
  targetId: string;
}

export type NodeShapeGeometry =
  | {
      kind: 'circle';
      radius: number;
    }
  | {
      kind: 'rect';
      width: number;
      height: number;
      rx: number;
      doubleBorder?: boolean;
    };

export function getNodeGeometry(
  type: NodeType,
  isSubproject = false,
): NodeShapeGeometry {
  switch (type) {
    case 'Organization':
      return { kind: 'rect', width: 144, height: 48, rx: 12 };
    case 'Office':
      return { kind: 'rect', width: 128, height: 42, rx: 10 };
    case 'Department':
      return { kind: 'rect', width: 124, height: 38, rx: 8 };
    case 'Client':
      return { kind: 'rect', width: 126, height: 40, rx: 10, doubleBorder: true };
    case 'Project':
      return isSubproject
        ? { kind: 'rect', width: 108, height: 32, rx: 8 }
        : { kind: 'rect', width: 126, height: 38, rx: 8 };
    case 'Person':
      return { kind: 'circle', radius: 22 };
    case 'Software':
      return { kind: 'rect', width: 108, height: 30, rx: 15 };
    case 'Skill':
      return { kind: 'rect', width: 98, height: 28, rx: 8 };
  }
}

export interface WorkloadCue {
  label: 'Available' | 'Balanced' | 'High load';
  ringStroke: string;
  badgeStroke: string;
  badgeText: string;
}

export function getPersonWorkloadCue(activeProjectCount: number): WorkloadCue {
  if (activeProjectCount <= 0) {
    return {
      label: 'Available',
      ringStroke: '#10b981',
      badgeStroke: '#10b981',
      badgeText: '#6ee7b7',
    };
  }
  if (activeProjectCount <= 2) {
    return {
      label: 'Balanced',
      ringStroke: '#6366f1',
      badgeStroke: '#6366f1',
      badgeText: '#a5b4fc',
    };
  }
  const isVeryHigh = activeProjectCount >= 4;
  return {
    label: 'High load',
    ringStroke: isVeryHigh ? '#f43f5e' : '#f59e0b',
    badgeStroke: isVeryHigh ? '#f43f5e' : '#f59e0b',
    badgeText: isVeryHigh ? '#fda4af' : '#fcd34d',
  };
}

export function getCollideRadius(type: NodeType, isSubproject = false): number {
  const geom = getNodeGeometry(type, isSubproject);
  if (geom.kind === 'circle') {
    // Include space below the circle for the full-name label.
    return geom.radius + 14;
  }
  return Math.hypot(geom.width / 2, geom.height / 2);
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function truncateLabel(text: string, max: number): string {
  const trimmed = text.trim();
  if (max <= 0) {
    return '';
  }
  if (trimmed.length <= max) {
    return trimmed;
  }
  if (max <= 1) {
    return trimmed.slice(0, max);
  }
  return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

function getBoundaryDistance(
  geom: NodeShapeGeometry,
  dx: number,
  dy: number,
  padding: number,
): number {
  const len = Math.hypot(dx, dy);
  if (len === 0) {
    return 0;
  }

  if (geom.kind === 'circle') {
    return geom.radius + padding;
  }

  const halfW = geom.width / 2 + padding;
  const halfH = geom.height / 2 + padding;
  const ux = Math.abs(dx) / len;
  const uy = Math.abs(dy) / len;

  const tx = ux > 1e-6 ? halfW / ux : Number.POSITIVE_INFINITY;
  const ty = uy > 1e-6 ? halfH / uy : Number.POSITIVE_INFINITY;
  return Math.min(tx, ty);
}

export interface ClippedEndpoints {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function clipEdgeEndpoints(
  source: SimNode,
  target: SimNode,
): ClippedEndpoints {
  const sx = source.x ?? 0;
  const sy = source.y ?? 0;
  const tx = target.x ?? 0;
  const ty = target.y ?? 0;

  const dx = tx - sx;
  const dy = ty - sy;
  const dist = Math.hypot(dx, dy);

  if (dist < 1e-3) {
    return { x1: sx, y1: sy, x2: tx, y2: ty };
  }

  const ux = dx / dist;
  const uy = dy / dist;

  const sourceGeom = getNodeGeometry(source.type, source.isSubproject);
  const targetGeom = getNodeGeometry(target.type, target.isSubproject);

  const sourceOffset = getBoundaryDistance(sourceGeom, dx, dy, 2);
  const targetOffset = getBoundaryDistance(targetGeom, -dx, -dy, 4);

  if (sourceOffset + targetOffset >= dist) {
    const midX = (sx + tx) / 2;
    const midY = (sy + ty) / 2;
    return { x1: midX, y1: midY, x2: midX, y2: midY };
  }

  return {
    x1: sx + ux * sourceOffset,
    y1: sy + uy * sourceOffset,
    x2: tx - ux * targetOffset,
    y2: ty - uy * targetOffset,
  };
}
