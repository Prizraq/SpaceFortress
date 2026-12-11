import type { BuildingType } from '../../planet/models/enum/building-type';
import { TECHNOLOGIES } from '../models/class/research-constants';
import type { ResearchBonuses } from '../models/interface/research-bonuses';
import type { ResearchDefinition } from '../models/interface/research-definition';
import type { ResearchId } from '../models/interface/research-id';

export function isResearchId(value: unknown): value is ResearchId {
  return typeof value === 'string' && Object.hasOwn(TECHNOLOGIES, value);
}

export function technology(id: ResearchId): ResearchDefinition {
  return TECHNOLOGIES[id];
}

export function researchBonuses(completed: readonly ResearchId[]): ResearchBonuses {
  const bonuses: Partial<Record<BuildingType, number>> = {};
  for (const id of completed) {
    const effect = technology(id).research;
    if (effect?.building && effect.bonus !== undefined)
      bonuses[effect.building] = (bonuses[effect.building] ?? 0) + effect.bonus;
  }
  return Object.freeze(bonuses);
}
