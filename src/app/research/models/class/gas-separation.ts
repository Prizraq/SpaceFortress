import { BuildingType } from '../../../planet/models/enum/building-type';
import type { ResearchDefinition } from '../interface/research-definition';

export class GasSeparation implements ResearchDefinition {
  readonly id = 'gas-separation';
  readonly branch = 'industry';
  readonly nameKey = 'game.research.gas-separation.name';
  readonly descriptionKey = 'game.research.gas-separation.description';
  readonly resultKey = 'game.research.gas-separation.result';
  readonly requires = ['precision-mining'] as const;
  readonly column = 0;
  readonly research = { seconds: 100, cost: { minerals: 40, water: 20, gas: 25 }, building: BuildingType.Gas, bonus: 25 };
}
