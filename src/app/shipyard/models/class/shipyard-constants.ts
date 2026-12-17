import { CargoSpaceship } from './cargo-spaceship';
import { ColonySpaceship } from './colony-spaceship';
import type { Spaceship } from '../interface/spaceship';
import { SpaceshipType } from '../enum/spaceship-type';
import type { ResearchId } from '../../../research/models/interface/research-id';
import { freezeSpaceshipState } from '../../helpers/shipyard-snapshot';

export class ShipyardConstants {
  static readonly SPACESHIPS: Readonly<Record<SpaceshipType, Spaceship>> = Object.freeze({
    cargo: Object.freeze(new CargoSpaceship()),
    colony: Object.freeze(new ColonySpaceship()),
  });
  static readonly RESEARCH_BY_SPACESHIP: Readonly<Record<SpaceshipType, ResearchId>> = Object.freeze({
    [SpaceshipType.Cargo]: 'cargo-ship',
    [SpaceshipType.Colony]: 'colony-ship',
  });
  static readonly SPACESHIP_TYPES: readonly SpaceshipType[] = [SpaceshipType.Cargo, SpaceshipType.Colony];
  static readonly NEIGHBOR_BONUS = 0.05;
  static readonly MAX_NEIGHBORS = 3;
  static readonly EMPTY_SPACESHIP_STATE = freezeSpaceshipState({
    nextId: 1, ships: [], projects: [], flights: [], routes: [], nextRouteId: 1,
  });
}
