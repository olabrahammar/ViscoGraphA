import {
  ALL_EDGE_TYPES,
  type EdgeType,
  type NodeType,
} from '../types/graph';

export interface ChildPreset {
  childType: NodeType;
  edgeType: EdgeType;
  /**
   * Direction relative to the selected parent node:
   * - 'incoming': Child -> Parent (e.g. Office belongs_to Organization)
   * - 'outgoing': Parent -> Child (e.g. Person has_skill Skill)
   */
  direction: 'outgoing' | 'incoming';
  label: string;
}

const CHILD_PRESETS_BY_PARENT: Record<NodeType, ChildPreset[]> = {
  Organization: [
    {
      childType: 'Office',
      edgeType: 'belongs_to',
      direction: 'incoming',
      label: 'Office',
    },
    {
      childType: 'Department',
      edgeType: 'belongs_to',
      direction: 'incoming',
      label: 'Department',
    },
  ],
  Office: [
    {
      childType: 'Department',
      edgeType: 'belongs_to',
      direction: 'incoming',
      label: 'Department',
    },
    {
      childType: 'Person',
      edgeType: 'belongs_to',
      direction: 'incoming',
      label: 'Person',
    },
  ],
  Department: [
    {
      childType: 'Person',
      edgeType: 'belongs_to',
      direction: 'incoming',
      label: 'Person',
    },
    {
      childType: 'Software',
      edgeType: 'uses',
      direction: 'outgoing',
      label: 'Software',
    },
  ],
  Client: [
    {
      childType: 'Project',
      edgeType: 'belongs_to',
      direction: 'incoming',
      label: 'Project',
    },
  ],
  Project: [
    {
      childType: 'Project',
      edgeType: 'subproject_of',
      direction: 'incoming',
      label: 'Sub-project',
    },
    {
      childType: 'Software',
      edgeType: 'uses',
      direction: 'outgoing',
      label: 'Software',
    },
  ],
  Person: [
    {
      childType: 'Skill',
      edgeType: 'has_skill',
      direction: 'outgoing',
      label: 'Skill',
    },
    {
      childType: 'Software',
      edgeType: 'uses',
      direction: 'outgoing',
      label: 'Software',
    },
  ],
  Software: [
    {
      childType: 'Person',
      edgeType: 'uses',
      direction: 'incoming',
      label: 'Person',
    },
    {
      childType: 'Project',
      edgeType: 'uses',
      direction: 'incoming',
      label: 'Project',
    },
    {
      childType: 'Department',
      edgeType: 'uses',
      direction: 'incoming',
      label: 'Department',
    },
    {
      childType: 'Skill',
      edgeType: 'belongs_to',
      direction: 'outgoing',
      label: 'Skill',
    },
  ],
  Skill: [
    {
      childType: 'Person',
      edgeType: 'has_skill',
      direction: 'incoming',
      label: 'Person',
    },
    {
      childType: 'Software',
      edgeType: 'uses',
      direction: 'outgoing',
      label: 'Software',
    },
    {
      childType: 'Project',
      edgeType: 'belongs_to',
      direction: 'incoming',
      label: 'Project',
    },
  ],
};

export function getChildPresets(parentType: NodeType): ChildPreset[] {
  return CHILD_PRESETS_BY_PARENT[parentType];
}

export function getPrimarySuggestedEdgeType(
  sourceType: NodeType,
  targetType: NodeType,
): EdgeType | null {
  if (
    sourceType === 'Person' &&
    (targetType === 'Department' || targetType === 'Office')
  ) {
    return 'belongs_to';
  }
  if (
    sourceType === 'Department' &&
    (targetType === 'Office' || targetType === 'Organization')
  ) {
    return 'belongs_to';
  }
  if (sourceType === 'Office' && targetType === 'Organization') {
    return 'belongs_to';
  }
  if (
    sourceType === 'Project' &&
    (targetType === 'Client' || targetType === 'Department')
  ) {
    return 'belongs_to';
  }
  if (sourceType === 'Person' && targetType === 'Project') {
    return 'works_on';
  }
  if (sourceType === 'Project' && targetType === 'Project') {
    return 'subproject_of';
  }
  if (
    (sourceType === 'Person' ||
      sourceType === 'Project' ||
      sourceType === 'Department') &&
    targetType === 'Software'
  ) {
    return 'uses';
  }
  if (sourceType === 'Person' && targetType === 'Skill') {
    return 'has_skill';
  }
  return null;
}

export function getSuggestedEdgeTypes(
  sourceType: NodeType,
  targetType: NodeType,
): EdgeType[] {
  const primary = getPrimarySuggestedEdgeType(sourceType, targetType);
  if (!primary) {
    return [...ALL_EDGE_TYPES];
  }
  return [primary, ...ALL_EDGE_TYPES.filter((type) => type !== primary)];
}
