import { SpaceshipType } from '../enum/spaceship-type';
import type { TradeCargo } from './trade-cargo';

export interface TradeFlight {
  readonly id: number;
  readonly type: SpaceshipType.Cargo;
  readonly mission: 'trade';
  readonly originPlanetId: string;
  readonly destinationPlanetId: string;
  readonly startedAt: number;
  readonly arrivesAt: number;
  readonly cargo: TradeCargo;
}
