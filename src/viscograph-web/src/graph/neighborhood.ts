import type { EdgeDto } from '../types/graph';

export interface NeighborhoodResult {
  nodeIds: Set<string>;
  edgeIds: Set<string>;
}

/**
 * Computes the 1-hop or 2-hop visible neighborhood around `rootNodeId` using BFS.
 */
export function computeNeighborhood(
  rootNodeId: string,
  edges: EdgeDto[],
  visibleNodeIds: Set<string>,
  depth: 1 | 2,
): NeighborhoodResult {
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();

  if (!visibleNodeIds.has(rootNodeId)) {
    return { nodeIds, edgeIds };
  }

  const visibleEdges = edges.filter(
    (edge) => visibleNodeIds.has(edge.sourceNodeId) && visibleNodeIds.has(edge.targetNodeId),
  );

  const adjacency = new Map<string, EdgeDto[]>();
  for (const edge of visibleEdges) {
    let sourceList = adjacency.get(edge.sourceNodeId);
    if (!sourceList) {
      sourceList = [];
      adjacency.set(edge.sourceNodeId, sourceList);
    }
    sourceList.push(edge);

    if (edge.targetNodeId !== edge.sourceNodeId) {
      let targetList = adjacency.get(edge.targetNodeId);
      if (!targetList) {
        targetList = [];
        adjacency.set(edge.targetNodeId, targetList);
      }
      targetList.push(edge);
    }
  }

  nodeIds.add(rootNodeId);
  const queue: Array<{ id: string; dist: number }> = [{ id: rootNodeId, dist: 0 }];
  let head = 0;

  while (head < queue.length) {
    const current = queue[head++];
    if (current.dist >= depth) {
      continue;
    }

    const incidentEdges = adjacency.get(current.id);
    if (!incidentEdges) {
      continue;
    }

    for (const edge of incidentEdges) {
      edgeIds.add(edge.id);
      const neighborId =
        edge.sourceNodeId === current.id ? edge.targetNodeId : edge.sourceNodeId;
      if (!nodeIds.has(neighborId)) {
        nodeIds.add(neighborId);
        queue.push({ id: neighborId, dist: current.dist + 1 });
      }
    }
  }

  return { nodeIds, edgeIds };
}
