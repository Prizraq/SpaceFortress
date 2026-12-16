import type { SpaceshipCost } from './spaceship-cost';
import type { SpaceshipType } from '../enum/spaceship-type';

export interface Spaceship {
  readonly type: SpaceshipType;
  readonly name: string;
  readonly description: string;
  readonly image: string;
  readonly buildTime: number;
  readonly cost: SpaceshipCost;
  readonly launchCostGas: number;
  readonly cargoCapacity?: number;
}
