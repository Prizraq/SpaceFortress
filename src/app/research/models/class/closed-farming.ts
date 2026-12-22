import { BuildingType } from '../../../planet/models/enum/building-type';
import type { ResearchDefinition } from '../interface/research-definition';

export class ClosedFarming implements ResearchDefinition {
  readonly id = 'closed-farming';
  readonly branch = 'life';
  readonly nameKey = 'game.research.closed-farming.name';
  readonly descriptionKey = 'game.research.closed-farming.description';
  readonly resultKey = 'game.research.closed-farming.result';
  readonly requires = ['water-recycling'] as const;
  readonly column = 1;
  readonly research = { seconds: 100, cost: { minerals: 35, water: 30, gas: 20 }, building: BuildingType.Farm, bonus: 25 };
}
