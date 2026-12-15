import type { SpaceshipType } from './spaceship-type';

export interface SpaceshipFlight {
  readonly id: number;
  readonly type: SpaceshipType;
  readonly mission: 'colonize';
  readonly originPlanetId: string;
  readonly destinationPlanetId: string;
  readonly startedAt: number;
  readonly arrivesAt: number;
  readonly recalling: boolean;
  readonly recallStartedAt?: number;
  readonly recallStartProgress?: number;
}
