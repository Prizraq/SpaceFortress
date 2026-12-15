import type { BuiltSpaceship } from './built-spaceship';
import type { SpaceshipProject } from './spaceship-project';
import type { SpaceshipFlight } from './spaceship-flight';

export interface SpaceshipState {
  readonly nextId: number;
  readonly ships: readonly BuiltSpaceship[];
  readonly projects: readonly SpaceshipProject[];
  readonly flights?: readonly SpaceshipFlight[];
}
