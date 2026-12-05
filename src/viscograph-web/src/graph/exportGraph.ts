import type { EdgeDto, NodeDto, NodeType } from '../types/graph';

export type ExportScope = 'visible' | 'full';

export interface ExportSubgraph {
  nodes: NodeDto[];
  edges: EdgeDto[];
}

export function selectGraphForExport(
  nodesById: Record<string, NodeDto>,
  edgesById: Record<string, EdgeDto>,
  visibleTypes: Record<NodeType, boolean>,
  scope: ExportScope,
): ExportSubgraph {
  const allNodes = Object.values(nodesById);
  const allEdges = Object.values(edgesById);

  if (scope === 'full') {
    return {
      nodes: allNodes.slice().sort((a, b) => a.name.localeCompare(b.name)),
      edges: allEdges.slice(),
    };
  }

  const visibleNodes = allNodes
    .filter((node) => visibleTypes[node.type])
    .sort((a, b) => a.name.localeCompare(b.name));
  const visibleNodeIds = new Set(visibleNodes.map((node) => node.id));
  const visibleEdges = allEdges.filter(
    (edge) =>
      visibleNodeIds.has(edge.sourceNodeId) &&
      visibleNodeIds.has(edge.targetNodeId),
  );

  return {
    nodes: visibleNodes,
    edges: visibleEdges,
  };
}

/**
 * Escapes a single cell value according to RFC-4180 CSV rules.
 */
export function escapeCsvCell(value: string | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (
    str.includes('"') ||
    str.includes(',') ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvRow(cells: Array<string | null | undefined>): string {
  return cells.map((cell) => escapeCsvCell(cell)).join(',');
}

export function buildNodesCsv(nodes: readonly NodeDto[]): string {
  const header = toCsvRow([
    'id',
    'type',
    'name',
    'description',
    'createdByUserId',
    'createdAt',
    'updatedAt',
  ]);
  const rows = nodes.map((node) =>
    toCsvRow([
      node.id,
      node.type,
      node.name,
      node.description,
      node.createdByUserId,
      node.createdAt,
      node.updatedAt,
    ]),
  );
  return [header, ...rows].join('\r\n');
}

export function buildEdgesCsv(
  edges: readonly EdgeDto[],
  nodesById: Record<string, NodeDto>,
): string {
  const header = toCsvRow([
    'id',
    'type',
    'sourceNodeId',
    'sourceNodeName',
    'targetNodeId',
    'targetNodeName',
    'createdByUserId',
    'createdAt',
  ]);
  const rows = edges.map((edge) =>
    toCsvRow([
      edge.id,
      edge.type,
      edge.sourceNodeId,
      nodesById[edge.sourceNodeId]?.name ?? '',
      edge.targetNodeId,
      nodesById[edge.targetNodeId]?.name ?? '',
      edge.createdByUserId,
      edge.createdAt,
    ]),
  );
  return [header, ...rows].join('\r\n');
}

function triggerDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 200);
}

export function downloadGraphJson(
  nodesById: Record<string, NodeDto>,
  edgesById: Record<string, EdgeDto>,
  visibleTypes: Record<NodeType, boolean>,
  scope: ExportScope,
): ExportSubgraph {
  const subgraph = selectGraphForExport(
    nodesById,
    edgesById,
    visibleTypes,
    scope,
  );
  const payload = {
    exportedAt: new Date().toISOString(),
    scope,
    nodes: subgraph.nodes,
    edges: subgraph.edges,
  };
  triggerDownload(
    'viscograph-export.json',
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8',
  );
  return subgraph;
}

export function downloadGraphCsv(
  nodesById: Record<string, NodeDto>,
  edgesById: Record<string, EdgeDto>,
  visibleTypes: Record<NodeType, boolean>,
  scope: ExportScope,
): ExportSubgraph {
  const subgraph = selectGraphForExport(
    nodesById,
    edgesById,
    visibleTypes,
    scope,
  );
  const nodesCsv = buildNodesCsv(subgraph.nodes);
  const edgesCsv = buildEdgesCsv(subgraph.edges, nodesById);

  triggerDownload(
    'viscograph-nodes.csv',
    nodesCsv,
    'text/csv;charset=utf-8',
  );
  window.setTimeout(() => {
    triggerDownload(
      'viscograph-edges.csv',
      edgesCsv,
      'text/csv;charset=utf-8',
    );
  }, 120);

  return subgraph;
}
