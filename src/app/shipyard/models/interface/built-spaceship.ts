import type { SpaceshipType } from './spaceship-type';

export interface BuiltSpaceship {
  readonly id: number;
  readonly type: SpaceshipType;
  readonly colonyId: string;
  readonly builtAt: number;
}
