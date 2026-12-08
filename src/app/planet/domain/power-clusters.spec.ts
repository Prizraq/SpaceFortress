import { describe, expect, it } from 'vitest';
import { PlanetService } from '../../shared/services/planet.service';
import { BuildingStatus } from '../models/enum/building-status';
import { BuildingType } from '../models/enum/building-type';
import { WorkerPriority } from '../models/enum/worker-priority';
import { PlacedBuilding } from '../models/interface/placed-building';
import { createColony } from './colony-simulation';
import { powerClusters } from './power-clusters';

const planet = { ...new PlanetService().getPlanets()[1], radius: 2000, distanceFromSun: 1 };
const colony = createColony(planet);

function station(tile: number, overrides: Partial<PlacedBuilding> = {}): PlacedBuilding {
  return {
    id: tile + 100,
    tile,
    type: BuildingType.Power,
    enabled: true,
    completed: true,
    startedAt: 0,
    completesAt: 0,
    workerPriority: WorkerPriority.Normal,
    status: BuildingStatus.Working,
    ...overrides,
  };
}

function calculate(buildings: readonly PlacedBuilding[], staffing = buildings.map(() => 6)) {
  const workers = new Map(buildings.map(({ id }, index) => [id, staffing[index]]));
  return powerClusters({ ...colony, buildings }, workers);
}

describe('powerClusters (1/720 energy units)', () => {
  it('joins hexes sharing a side across rows, but not consecutive IDs at the row boundary', () => {
    const result = calculate([station(0), station(4), station(5)]);

    expect(result.stations.get(100)?.tiles).toEqual([0, 5]);
    expect(result.stations.get(104)).toEqual({
      tiles: [4], base: 11520n, bonus: 0n, total: 11520n, reason: 'isolated',
    });
    expect(result.stations.get(105)?.tiles).toEqual([0, 5]);
    expect(result.bonus).toBe(1152n);
  });

  it('joins a chain transitively and uses the assigned partial staff per station', () => {
    const buildings = [station(0), station(1), station(2)];
    const result = calculate(buildings, [6, 3, 6]);

    expect(result).toMatchObject({ base: 28800n, bonus: 2304n, total: 31104n });
    expect([...result.stations.values()]).toEqual([
      { tiles: [0, 1, 2], base: 11520n, bonus: 864n, total: 12384n, reason: null },
      { tiles: [0, 1, 2], base: 5760n, bonus: 576n, total: 6336n, reason: null },
      { tiles: [0, 1, 2], base: 11520n, bonus: 864n, total: 12384n, reason: null },
    ]);
    const reordered = calculate([buildings[2], buildings[0], buildings[1]], [6, 6, 3]);
    expect([...reordered.stations]).toEqual([...result.stations]);
    expect(reordered.total).toBe(result.total);
  });

  it.each([
    { overrides: { completed: false }, workers: 6, reason: 'construction' },
    { overrides: { enabled: false }, workers: 6, reason: 'disabled' },
    { overrides: {}, workers: 0, reason: 'no-workers' },
    { overrides: { type: BuildingType.Base }, workers: 6, reason: undefined },
  ])('does not bridge a cluster through a middle tile with reason $reason', ({
    overrides, workers, reason,
  }) => {
    const result = calculate([station(0), station(1, overrides), station(2)], [6, workers, 6]);

    expect(result.stations.get(100)?.tiles).toEqual([0]);
    expect(result.stations.get(102)?.tiles).toEqual([2]);
    expect(result.stations.get(101)).toEqual(reason === undefined ? undefined : {
      tiles: [], base: 0n, bonus: 0n, total: 0n, reason,
    });
    expect(result).toMatchObject({ base: 23040n, bonus: 0n, total: 23040n });
  });

  it('keeps the generation of a fifth station without increasing the 15% rate', () => {
    const result = calculate([0, 1, 2, 3, 4].map((tile) => station(tile)));

    expect(result).toMatchObject({ base: 57600n, bonus: 8640n, total: 66240n });
    expect([...result.stations.values()].map(({ bonus }) => bonus)).toEqual(Array(5).fill(1728n));
  });

  it('distinguishes a staffed station whose nominal generation rounds to zero', () => {
    const result = powerClusters({
      ...colony, planet: { ...planet, distanceFromSun: 40 }, buildings: [station(0)],
    }, new Map([[100, 6]]));

    expect(result.stations.get(100)).toEqual({
      tiles: [], base: 0n, bonus: 0n, total: 0n, reason: 'no-output',
    });
  });
});
