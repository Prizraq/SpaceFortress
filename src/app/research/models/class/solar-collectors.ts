import { BuildingType } from '../../../planet/models/enum/building-type';
import type { ResearchDefinition } from '../interface/research-definition';

export class SolarCollectors implements ResearchDefinition {
  readonly id = 'solar-collectors';
  readonly branch = 'industry';
  readonly nameKey = 'game.research.solar-collectors.name';
  readonly descriptionKey = 'game.research.solar-collectors.description';
  readonly resultKey = 'game.research.solar-collectors.result';
  readonly requires = ['precision-mining'] as const;
  readonly column = 2;
  readonly research = { seconds: 120, cost: { minerals: 50, water: 20, gas: 30 }, building: BuildingType.Power, bonus: 4 };
}
