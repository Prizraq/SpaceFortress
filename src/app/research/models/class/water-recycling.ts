import { BuildingType } from '../../../planet/models/enum/building-type';
import type { ResearchDefinition } from '../interface/research-definition';

export class WaterRecycling implements ResearchDefinition {
  readonly id = 'water-recycling';
  readonly branch = 'life';
  readonly name = 'Замкнутый водный цикл';
  readonly description = 'Мембраны из орбитальных сплавов извлекают воду даже из отходов, которые раньше выбрасывали из шлюза.';
  readonly result = '+20% к выработке водных станций во всех колониях.';
  readonly requires = [];
  readonly column = 1;
  readonly research = { seconds: 60, cost: { minerals: 20, water: 15, gas: 10 }, building: BuildingType.Water, bonus: 20 };
}
