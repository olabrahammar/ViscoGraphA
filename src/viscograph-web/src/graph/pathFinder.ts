import type { EdgeDto } from '../types/graph';

export interface ShortestPathResult {
  nodeIds: string[];
  edgeIds: string[];
  hops: number;
}

/**
 * Finds the shortest undirected path between `startId` and `endId` via BFS.
 * Optionally restricts traversal to `allowedNodeIds`.
 */
export function findShortestPath(
  startId: string,
  endId: string,
  edges: readonly EdgeDto[],
  allowedNodeIds?: ReadonlySet<string>,
): ShortestPathResult | null {
  if (!startId || !endId) {
    return null;
  }

  if (allowedNodeIds && (!allowedNodeIds.has(startId) || !allowedNodeIds.has(endId))) {
    return null;
  }

  if (startId === endId) {
    return {
      nodeIds: [startId],
      edgeIds: [],
      hops: 0,
    };
  }

  const adjacency = new Map<string, EdgeDto[]>();
  for (const edge of edges) {
    if (
      allowedNodeIds &&
      (!allowedNodeIds.has(edge.sourceNodeId) ||
        !allowedNodeIds.has(edge.targetNodeId))
    ) {
      continue;
    }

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

  const visited = new Set<string>([startId]);
  const parent = new Map<string, { prevNodeId: string; edgeId: string }>();
  const queue: string[] = [startId];
  let head = 0;

  while (head < queue.length) {
    const currentId = queue[head++];
    const incidentEdges = adjacency.get(currentId);
    if (!incidentEdges) {
      continue;
    }

    for (const edge of incidentEdges) {
      const nextId =
        edge.sourceNodeId === currentId ? edge.targetNodeId : edge.sourceNodeId;
      if (visited.has(nextId)) {
        continue;
      }

      visited.add(nextId);
      parent.set(nextId, { prevNodeId: currentId, edgeId: edge.id });

      if (nextId === endId) {
        const nodeIds: string[] = [endId];
        const edgeIds: string[] = [];
        let cursor = endId;

        while (cursor !== startId) {
          const step = parent.get(cursor);
          if (!step) {
            return null;
          }
          nodeIds.push(step.prevNodeId);
          edgeIds.push(step.edgeId);
          cursor = step.prevNodeId;
        }

        nodeIds.reverse();
        edgeIds.reverse();

        return {
          nodeIds,
          edgeIds,
          hops: edgeIds.length,
        };
      }

      queue.push(nextId);
    }
  }

  return null;
}
