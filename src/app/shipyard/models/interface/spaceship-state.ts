import type { BuiltSpaceship } from './built-spaceship';
import type { SpaceshipProject } from './spaceship-project';

export interface SpaceshipState {
  readonly nextId: number;
  readonly ships: readonly BuiltSpaceship[];
  readonly projects: readonly SpaceshipProject[];
}
