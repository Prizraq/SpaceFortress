import { technology } from '../domain/research-catalogue';
import { RESEARCH_CATALOGUE } from '../models/class/research-constants';
import type { ResearchBranch } from '../models/interface/research-branch';
import type { ResearchDefinition } from '../models/interface/research-definition';

function depth(definition: ResearchDefinition): number {
  return definition.requires.length ? 1 + Math.max(...definition.requires.map((id) => depth(technology(id)))) : 0;
}

export function researchGraph(branch: ResearchBranch) {
  const nodes = RESEARCH_CATALOGUE.filter((definition) => definition.branch === branch).map((definition) => ({
    definition, x: 84 + 156 * definition.column, y: 60 + 114 * depth(definition),
  }));
  const edges = nodes.flatMap((node) => node.definition.requires.map((id) => {
    const parent = nodes.find((item) => item.definition.id === id);
    if (!parent) throw new Error(`Missing research graph parent: ${id}`);
    return { id: `${id}/${node.definition.id}`, from: parent, to: node };
  }));
  return { nodes, edges, height: Math.max(...nodes.map((node) => node.y)) + 62 };
}
