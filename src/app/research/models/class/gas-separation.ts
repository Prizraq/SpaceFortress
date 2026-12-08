import { BuildingType } from '../../../planet/models/enum/building-type';
import type { ResearchDefinition } from '../interface/research-definition';

export class GasSeparation implements ResearchDefinition {
  readonly id = 'gas-separation';
  readonly branch = 'industry';
  readonly name = 'Криосепарация';
  readonly description = 'Каскад охлаждения удерживает летучие фракции, прежде чем они успеют уйти в атмосферу.';
  readonly result = '+25% к темпу добычи газа во всех колониях. Объём месторождений не меняется.';
  readonly requires = ['precision-mining'] as const;
  readonly column = 0;
  readonly research = { seconds: 100, cost: { minerals: 40, water: 20, gas: 25 }, building: BuildingType.Gas, bonus: 25 };
}
