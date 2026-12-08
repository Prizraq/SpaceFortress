import { BuildingType } from '../../../planet/models/enum/building-type';
import type { ResearchDefinition } from '../interface/research-definition';

export class SolarCollectors implements ResearchDefinition {
  readonly id = 'solar-collectors';
  readonly branch = 'industry';
  readonly name = 'Многослойные коллекторы';
  readonly description = 'Каждый слой панели ловит свою часть спектра. Даже в дальних колониях рассеянный свет теперь идёт в сеть.';
  readonly result = '+4 к базовой мощности каждой полностью укомплектованной энергостанции во всех колониях.';
  readonly requires = ['precision-mining'] as const;
  readonly column = 2;
  readonly research = { seconds: 120, cost: { minerals: 50, water: 20, gas: 30 }, building: BuildingType.Power, bonus: 4 };
}
