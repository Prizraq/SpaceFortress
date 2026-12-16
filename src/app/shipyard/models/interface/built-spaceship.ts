import type { SpaceshipType } from '../enum/spaceship-type';

export interface BuiltSpaceship {
  readonly id: number;
  readonly type: SpaceshipType;
  readonly colonyId: string;
  readonly builtAt: number;
}
