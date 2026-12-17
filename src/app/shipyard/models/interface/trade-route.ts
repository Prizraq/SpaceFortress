import type { TradeCargo } from './trade-cargo';

export interface TradeRoute {
  readonly id: number;
  readonly spaceshipId: number;
  readonly originPlanetId: string;
  readonly stops: readonly string[];
  readonly cargoByLeg: readonly TradeCargo[];
  readonly cyclic: boolean;
  readonly paused: boolean;
  readonly nextCheckAt?: number;
}
