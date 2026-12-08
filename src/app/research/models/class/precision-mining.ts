import { BuildingType } from '../../../planet/models/enum/building-type';
import type { ResearchDefinition } from '../interface/research-definition';

export class PrecisionMining implements ResearchDefinition {
  readonly id = 'precision-mining';
  readonly branch = 'industry';
  readonly name = 'Точная проходка';
  readonly description = 'Сейсмическая томография ведёт бур по жиле, а не сквозь пустую породу.';
  readonly result = '+25% к темпу добычи минералов во всех колониях. Объём месторождений не меняется.';
  readonly requires = [];
  readonly column = 1;
  readonly research = { seconds: 70, cost: { minerals: 30, water: 10, gas: 15 }, building: BuildingType.Minerals, bonus: 25 };
}
