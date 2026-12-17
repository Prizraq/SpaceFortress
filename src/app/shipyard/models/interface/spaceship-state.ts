import type { BuiltSpaceship } from './built-spaceship';
import type { SpaceshipProject } from './spaceship-project';
import type { SpaceshipFlight } from './spaceship-flight';
import type { TradeRoute } from './trade-route';

export interface SpaceshipState {
  readonly nextId: number;
  readonly ships: readonly BuiltSpaceship[];
  readonly projects: readonly SpaceshipProject[];
  readonly flights?: readonly SpaceshipFlight[];
  readonly routes?: readonly TradeRoute[];
  readonly nextRouteId?: number;
}
