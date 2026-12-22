import { BuildingType } from '../../../planet/models/enum/building-type';
import type { ResearchDefinition } from '../interface/research-definition';

export class PrecisionMining implements ResearchDefinition {
  readonly id = 'precision-mining';
  readonly branch = 'industry';
  readonly nameKey = 'game.research.precision-mining.name';
  readonly descriptionKey = 'game.research.precision-mining.description';
  readonly resultKey = 'game.research.precision-mining.result';
  readonly requires = [];
  readonly column = 1;
  readonly research = { seconds: 70, cost: { minerals: 30, water: 10, gas: 15 }, building: BuildingType.Minerals, bonus: 25 };
}
