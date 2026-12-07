import { describe, expect, it } from 'vitest';
import { PlanetService } from '../../shared/services/planet.service';
import { BuildingStatus } from '../models/enum/building-status';
import { BuildingType } from '../models/enum/building-type';
import { WorkerPriority } from '../models/enum/worker-priority';
import * as ColonyDiagnostics from './colony-diagnostics';
import * as ColonySimulation from './colony-simulation';

function colonyWith(population: number, ...types: BuildingType[]) {
  const initial = ColonySimulation.createColony(new PlanetService().getPlanets()[1]);
  return ColonySimulation.recalculateColony({
    ...initial,
    stocks: { ...initial.stocks, population, water: 10, food: 10 },
    buildings: [BuildingType.Base, ...types].map((type, index) => ({
      id: index + 1, type, tile: index, startedAt: 0, completesAt: 4000,
      completed: true, enabled: true, workerPriority: WorkerPriority.Normal,
      status: BuildingStatus.Working,
    })),
  });
}

describe('colony diagnostics', () => {
  it.each([[4, 0.1, 0.2], [5, 0, 0], [25, -2, -4]])(
    'distinguishes positive, zero and negative balances for %s residents with supplies available',
    (population, water, food) => {
      const report = ColonyDiagnostics.inspectColony(colonyWith(population));
      expect(report.water).toEqual({ stock: 10, balance: water });
      expect(report.food).toEqual({ stock: 10, balance: food });
      expect(report.problems).toEqual(population === 25 ? [
        { kind: 'supply-risk', resource: 'water', forecast: { stock: 10, balance: -2, seconds: 10 } },
        { kind: 'supply-risk', resource: 'food', forecast: { stock: 10, balance: -4, seconds: 5 } },
      ] : []);
    },
  );

  it('reports unmet resident demand without a countdown, but not an empty stock with sufficient production', () => {
    const empty = colonyWith(5);
    const stocks = { ...empty.stocks, water: 0, food: 0 };
    expect(ColonyDiagnostics.inspectColony({ ...empty, stocks }).problems).toEqual([]);
    expect(ColonyDiagnostics.inspectColony({ ...empty, stocks: { ...stocks, population: 6 } }).problems)
      .toEqual([
        { kind: 'supply-shortage', resource: 'water' },
        { kind: 'supply-shortage', resource: 'food' },
      ]);
  });

  it('counts deposit draw only with actual extraction and never forecasts exhaustion of an empty deposit', () => {
    const initial = colonyWith(5, BuildingType.Minerals);
    const colony = { ...initial, deposits: { ...initial.deposits, minerals: 20 } };
    expect(ColonyDiagnostics.inspectColony(colony).problems).toContainEqual({
      kind: 'deposit-risk', resource: 'minerals', forecast: { stock: 20, balance: -9.2, seconds: 5 },
    });
    const stalled = { ...colony, stocks: { ...colony.stocks, water: 0.5 } };
    const report = ColonyDiagnostics.inspectColony(stalled);
    expect(report.water.balance).toBe(-1);
    expect(report.problems.map((problem) => problem.kind)).toEqual(['understaffed']);
    const empty = { ...colony, deposits: { ...colony.deposits, minerals: 0 } };
    expect(ColonyDiagnostics.inspectColony(empty).problems).toContainEqual({
      kind: 'deposit-depleted', resource: 'minerals',
    });
  });

  it('distinguishes part-time staffing and manual and financial shutdowns, skipping construction', () => {
    const initial = colonyWith(5, BuildingType.Minerals, BuildingType.Gas, BuildingType.Farm, BuildingType.Water);
    const colony = {
      ...initial,
      buildings: initial.buildings.map((building) => {
        if (building.id === 5) return { ...building, completed: false };
        if (building.id === 3 || building.id === 4) {
          return { ...building, enabled: false, disabledByFinance: building.id === 3 };
        }
        return building;
      }),
    };
    const { problems, employed, available } = ColonyDiagnostics.inspectColony(colony);
    expect(problems.filter((problem) => problem.kind === 'disabled' || problem.kind === 'understaffed'))
      .toEqual([
        { kind: 'understaffed', buildingId: 2, buildingType: BuildingType.Minerals, assigned: 5, required: 6 },
        { kind: 'disabled', buildingId: 3, buildingType: BuildingType.Gas, financial: true },
        { kind: 'disabled', buildingId: 4, buildingType: BuildingType.Farm, financial: false },
      ]);
    expect([employed, available]).toEqual([5, 0]);
  });

  it('identifies local building-material blockages even with residents supplied by the base', () => {
    const colony = colonyWith(5);
    expect(ColonyDiagnostics.inspectColony({ ...colony, stocks: { ...colony.stocks, minerals: 0 } }).problems)
      .toContainEqual({ kind: 'bootstrap-blocked', resource: 'minerals' });
    expect(ColonyDiagnostics.inspectColony({ ...colony, stocks: { ...colony.stocks, water: 0, gas: 0 } }).problems)
      .toContainEqual({ kind: 'bootstrap-blocked', resource: 'water' });
  });
});
