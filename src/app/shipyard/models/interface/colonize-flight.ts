import { SpaceshipType } from '../enum/spaceship-type';

export interface ColonizeFlight {
  readonly id: number;
  readonly type: SpaceshipType.Colony;
  readonly mission: 'colonize';
  readonly originPlanetId: string;
  readonly destinationPlanetId: string;
  readonly startedAt: number;
  readonly arrivesAt: number;
  readonly recalling: boolean;
  readonly recallStartedAt?: number;
  readonly recallStartProgress?: number;
}
