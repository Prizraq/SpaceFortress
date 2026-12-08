import { BuildingType } from '../../../planet/models/enum/building-type';
import type { ResearchDefinition } from '../interface/research-definition';

export class ClosedFarming implements ResearchDefinition {
  readonly id = 'closed-farming';
  readonly branch = 'life';
  readonly name = 'Орбитальная агрономия';
  readonly description = 'Растения перестают ждать рассвета: ферма подбирает спектр и длину светового дня для каждого яруса.';
  readonly result = '+25% к выработке пищи фермами во всех колониях, без дополнительного расхода воды.';
  readonly requires = ['water-recycling'] as const;
  readonly column = 1;
  readonly research = { seconds: 100, cost: { minerals: 35, water: 30, gas: 20 }, building: BuildingType.Farm, bonus: 25 };
}
