import { BuildingType } from '../../../planet/models/enum/building-type';
import type { ResearchDefinition } from '../interface/research-definition';

export class WaterRecycling implements ResearchDefinition {
  readonly id = 'water-recycling';
  readonly branch = 'life';
  readonly nameKey = 'game.research.water-recycling.name';
  readonly descriptionKey = 'game.research.water-recycling.description';
  readonly resultKey = 'game.research.water-recycling.result';
  readonly requires = [];
  readonly column = 1;
  readonly research = { seconds: 60, cost: { minerals: 20, water: 15, gas: 10 }, building: BuildingType.Water, bonus: 20 };
}
