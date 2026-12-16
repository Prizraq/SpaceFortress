import type { SpaceshipCost } from './spaceship-cost';
import type { SpaceshipType } from '../enum/spaceship-type';

export interface SpaceshipProject {
  readonly id: number;
  readonly type: SpaceshipType;
  readonly colonyId: string;
  readonly shipyardId: number;
  readonly startedAt: number;
  readonly progress: number;
  readonly paid: SpaceshipCost;
}
