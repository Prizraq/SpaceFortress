import { describe, expect, it } from 'vitest';
import { PlanetService } from '../../shared/services/planet.service';
import * as ColonySimulation from '../../planet/domain/colony-simulation';
import { BuildingStatus } from '../../planet/models/enum/building-status';
import { BuildingType } from '../../planet/models/enum/building-type';
import { WorkerPriority } from '../../planet/models/enum/worker-priority';
import { SpaceshipType } from '../models/enum/spaceship-type';
import type { SpaceshipState } from '../models/interface/spaceship-state';
import { availableRouteStartColonies, validateTradeRoute } from './trade-route-rules';

function colony(planetId: string, spaceport: boolean) {
  const planet = new PlanetService().getPlanets().find((item) => item.id === planetId)!;
  const initial = ColonySimulation.createColony(planet);
  return {
    ...initial,
    buildings: spaceport ? [{
      id: 1,
      type: BuildingType.Spaceport,
      tile: 1,
      startedAt: 0,
      completesAt: 0,
      completed: true,
      enabled: true,
      workerPriority: WorkerPriority.Normal,
      status: BuildingStatus.Working,
    }] : [],
  };
}

describe('trade route rules', () => {
  it('filters start colonies and excludes ships already assigned or in flight', () => {
    const planets = new PlanetService().getPlanets();
    const [origin, other] = planets;
    const state: SpaceshipState = {
      nextId: 5,
      ships: [
        { id: 1, type: SpaceshipType.Cargo, colonyId: origin.id, builtAt: 0 },
        { id: 2, type: SpaceshipType.Cargo, colonyId: origin.id, builtAt: 0 },
        { id: 3, type: SpaceshipType.Cargo, colonyId: other.id, builtAt: 0 },
      ],
      projects: [],
      flights: [{ id: 2, type: SpaceshipType.Cargo, mission: 'trade' as const,
        originPlanetId: origin.id, destinationPlanetId: other.id, startedAt: 0, arrivesAt: 1000,
        cargo: { minerals: 1, gas: 0, water: 0, food: 0 } }],
      routes: [{ id: 1, spaceshipId: 3, originPlanetId: other.id, stops: [origin.id],
        cargoByLeg: [{ minerals: 1, gas: 0, water: 0, food: 0 }],
        cyclic: false, paused: false }],
    };
    const starts = availableRouteStartColonies(state, [colony(origin.id, true), colony(other.id, true)]);
    expect(starts.map((item) => item.colony.planet.id)).toEqual([origin.id]);
    expect(starts[0].ships.map((ship) => ship.id)).toEqual([1]);
  });

  it('validates stops, ship ownership, duplicate assignment and cargo capacity', () => {
    const planets = new PlanetService().getPlanets();
    const [origin, stop] = planets;
    const colonies = [colony(origin.id, true), colony(stop.id, true)];
    const state: SpaceshipState = {
      nextId: 2,
      ships: [{ id: 1, type: SpaceshipType.Cargo, colonyId: origin.id, builtAt: 0 }],
      projects: [],
      routes: [],
      flights: [],
    };
    const cargo = { minerals: 10, gas: 10, water: 20, food: 20 };
    expect(validateTradeRoute(state, origin.id, 1, [stop.id], [cargo], false, colonies)).toBeNull();
    expect(validateTradeRoute(state, origin.id, 1, [], [], false, colonies)).toContain('остановку');
    expect(validateTradeRoute(state, origin.id, 1, [origin.id], [cargo], false, colonies)).toContain('повторяться');
    expect(validateTradeRoute(state, origin.id, 1, [stop.id], [
      { minerals: 121, gas: 0, water: 0, food: 0 },
    ], false, colonies)).toContain('грузоподъёмность');
  });
});
