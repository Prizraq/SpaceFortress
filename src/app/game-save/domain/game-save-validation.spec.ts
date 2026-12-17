import { describe, expect, it } from 'vitest';
import { PlanetService } from '../../shared/services/planet.service';
import { BuildingType } from '../../planet/models/enum/building-type';
import { WorkerPriority } from '../../planet/models/enum/worker-priority';
import { TaxRate } from '../../planet/models/enum/tax-rate';
import { JournalEntry } from '../../game-session/models/interface/journal-entry';
import { NEUTRAL_SATISFACTION } from '../../planet/models/class/colony-constants';
import * as GameSaveValidation from './game-save-validation';

function validSave() {
  return {
    version: 11,
    journal: [],
    research: { completed: [], projects: [] },
    spaceships: { nextId: 1, ships: [], projects: [], routes: [], nextRouteId: 1 },
    savedAt: '2030-01-01T00:00:00.000Z',
    gameTime: 101000,
    lastProductionTick: 100000,
    credits: 1680,
    creditRemainder: 0,
    maintenanceShortfall: 0,
    planets: new PlanetService().getPlanets(),
    colonies: [
      {
        planetId: 'terra-3',
        satisfaction: { ...NEUTRAL_SATISFACTION },
        taxRate: TaxRate.Normal,
        growthHalfStep: false,
        stocks: { minerals: 5.5, water: 0, food: 0, gas: 120, population: 30 },
        deposits: { minerals: 0, gas: 35000 },
        buildings: [
          {
            id: 1,
            type: BuildingType.Base,
            tile: 0,
            startedAt: 0,
            completesAt: 4000,
            completed: true,
            enabled: true,
            workerPriority: WorkerPriority.Normal,
            disabledByFinance: false,
          },
          {
            id: 8,
            type: BuildingType.Minerals,
            tile: 1,
            startedAt: 95000,
            completesAt: 101000,
            completed: false,
            enabled: true,
            workerPriority: WorkerPriority.Normal,
            disabledByFinance: false,
          },
        ],
      },
    ],
    nextBuildingId: 9,
    manualPaused: false,
  };
}

type Fixture = ReturnType<typeof validSave>;

describe('game save validation', () => {
  it('reads and rejects invalid trade routes', () => {
    const source = validSave();
    const planet = new PlanetService().getPlanets().find((item) => item.id === source.colonies[0].planetId)!;
    const destination = new PlanetService().getPlanets().find((item) => item.id !== planet.id)!;
    const withStops = {
      ...source,
      nextBuildingId: 203,
      colonies: [
        ...source.colonies,
        {
          ...source.colonies[0],
          planetId: destination.id,
          deposits: { minerals: 100, gas: 100 },
          buildings: source.colonies[0].buildings.map((building) => ({
            ...building,
            id: building.id + 100,
          })),
        },
      ],
      spaceships: {
        nextId: 2,
        nextRouteId: 2,
        ships: [{ id: 1, type: 'cargo', colonyId: planet.id, builtAt: 0 }],
        projects: [],
        flights: [],
        routes: [{
          id: 1,
          spaceshipId: 1,
          originPlanetId: planet.id,
          stops: [destination.id],
          cargoByLeg: [{ minerals: 10, gas: 5, water: 20, food: 20 }],
          cyclic: false,
          paused: false,
        }],
      },
    };
    withStops.colonies[0].buildings.push({
      id: 201,
      type: BuildingType.Spaceport,
      tile: 20,
      startedAt: 4000,
      completesAt: 100000,
      completed: true,
      enabled: true,
      workerPriority: WorkerPriority.Normal,
      disabledByFinance: false,
    });
    withStops.colonies[1].buildings.push({
      id: 202,
      type: BuildingType.Spaceport,
      tile: 21,
      startedAt: 4000,
      completesAt: 100000,
      completed: true,
      enabled: true,
      workerPriority: WorkerPriority.Normal,
      disabledByFinance: false,
    });
    expect(GameSaveValidation.readGameSave(withStops).spaceships.routes).toHaveLength(1);
    const inFlight = {
      ...withStops,
      spaceships: {
        nextId: 2,
        nextRouteId: 2,
        ships: [],
        projects: [],
        flights: [{
          id: 1,
          type: 'cargo',
          mission: 'trade',
          originPlanetId: planet.id,
          destinationPlanetId: destination.id,
          startedAt: 100000,
          arrivesAt: 200000,
          cargo: { minerals: 10, gas: 5, water: 20, food: 20 },
        }],
        routes: withStops.spaceships.routes,
      },
    };
    expect(GameSaveValidation.readGameSave(inFlight).spaceships.routes).toHaveLength(1);
    const duplicate = structuredClone(withStops);
    duplicate.spaceships.routes.push({ ...duplicate.spaceships.routes[0], id: 2 });
    duplicate.spaceships.nextRouteId = 3;
    expect(() => GameSaveValidation.readGameSave(duplicate)).toThrow('несколько маршрутов');
  });

  it('reads and preserves a trade flight without applying its cargo twice', () => {
    const source = validSave();
    const planets = new PlanetService().getPlanets();
    const destination = planets.find((planet) => planet.id !== source.colonies[0].planetId);
    if (!destination) throw new Error('Expected a destination planet.');
    const tradeSave = {
      ...source,
      nextBuildingId: 202,
      colonies: [
        ...source.colonies,
        {
          ...source.colonies[0],
          planetId: destination.id,
          deposits: { minerals: 100, gas: 100 },
          buildings: source.colonies[0].buildings.map((building) => ({
            ...building,
            id: building.id + 100,
          })).concat([{
            id: 201,
            type: BuildingType.Spaceport,
            tile: 20,
            startedAt: 4000,
            completesAt: 100000,
            completed: true,
            enabled: true,
            workerPriority: WorkerPriority.Normal,
            disabledByFinance: false,
          }]),
        },
      ],
      spaceships: {
        nextId: 2,
        ships: [],
        projects: [],
        flights: [{
          id: 1,
          type: 'cargo',
          mission: 'trade',
          originPlanetId: source.colonies[0].planetId,
          destinationPlanetId: destination.id,
          startedAt: 100000,
          arrivesAt: 200000,
          cargo: { minerals: 10, gas: 5, water: 20, food: 20 },
        }],
      },
    };
    const read = GameSaveValidation.readGameSave(tradeSave);
    expect(read.spaceships.flights?.[0]).toMatchObject({
      mission: 'trade',
      cargo: { minerals: 10, gas: 5, water: 20, food: 20 },
    });
  });

  it('rejects unknown missions and invalid trade cargo', () => {
    const source = validSave();
    const flight = {
      id: 1,
      type: 'cargo',
      mission: 'unknown',
      originPlanetId: 'terra-3',
      destinationPlanetId: 'terra-3',
      startedAt: 100000,
      arrivesAt: 200000,
      cargo: { minerals: 1, gas: 1, water: 1, food: 1 },
    };
    expect(() => GameSaveValidation.readGameSave({
      ...source,
      nextBuildingId: 202,
      spaceships: { nextId: 2, ships: [], projects: [], flights: [flight] },
    })).toThrow('mission');

    const planets = new PlanetService().getPlanets();
    const destination = planets.find((planet) => planet.id !== 'terra-3');
    if (!destination) throw new Error('Expected a destination planet.');
    const trade = {
      ...flight,
      mission: 'trade',
      destinationPlanetId: destination.id,
      cargo: { minerals: -1, gas: 1, water: 1, food: 1 },
    };
    expect(() => GameSaveValidation.readGameSave({
      ...source,
      nextBuildingId: 202,
      colonies: [
        ...source.colonies,
        {
          ...source.colonies[0],
          planetId: destination.id,
          deposits: { minerals: 100, gas: 100 },
          buildings: source.colonies[0].buildings.map((building) => ({
            ...building,
            id: building.id + 100,
          })),
        },
      ],
      spaceships: { nextId: 2, ships: [], projects: [], flights: [trade] },
    })).toThrow('cargo.minerals');
  });

  it.each([1, 2, 3, 4, 5, 6])('migrates v%s to an empty journal without changing other state', (version) => {
    const source = validSave();
    const legacy = { ...source, version, credits: Number.MAX_SAFE_INTEGER };
    Reflect.deleteProperty(legacy, 'journal');
    if (version === 1) {
      Reflect.deleteProperty(legacy, 'creditRemainder');
      Reflect.deleteProperty(legacy, 'maintenanceShortfall');
    }
    for (const colony of legacy.colonies) {
      if (version < 6) {
        Reflect.deleteProperty(colony, 'taxRate');
        Reflect.deleteProperty(colony, 'growthHalfStep');
      }
      if (version < 5) Reflect.deleteProperty(colony, 'satisfaction');
      for (const building of colony.buildings) {
        if (version < 4) Reflect.deleteProperty(building, 'workerPriority');
        if (version < 3) Reflect.deleteProperty(building, 'disabledByFinance');
      }
    }
    expect(GameSaveValidation.readGameSave(JSON.stringify(legacy))).toEqual({
      ...validSave(), credits: Number.MAX_SAFE_INTEGER,
    });
  });

  it('preserves exact cents and the historical unpaid step on v7 migration', () => {
    const source = { ...validSave(), creditRemainder: 25, maintenanceShortfall: 110 };
    const { research, ...legacy } = source;
    expect(GameSaveValidation.readGameSave({ ...legacy, version: 7 })).toEqual({ ...source, research });
  });

  it('retains historical building entries even when the building no longer exists', () => {
    const entry: JournalEntry = {
      gameTime: 5000, planetId: 'terra-3', kind: 'construction-completed',
      buildingId: 2, buildingType: BuildingType.Water,
    };
    expect(GameSaveValidation.readGameSave({ ...validSave(), journal: [entry] }).journal).toEqual([entry]);
  });

  it('rejects a laboratory assigned twice or a project without its prerequisites', () => {
    const source = validSave();
    const lab = source.colonies[0].buildings[1];
    Object.assign(lab, { type: BuildingType.ResearchLab, completed: true, completesAt: 100000 });
    const assignment = { labId: lab.id, startedAt: 100000, paid: { minerals: 20, water: 15, gas: 10 } };
    const project = { technologyId: 'water-recycling', progress: 0, labs: [assignment] };
    expect(() => GameSaveValidation.readGameSave({
      ...source, research: { completed: [], projects: [project, { ...project, technologyId: 'precision-mining' }] },
    })).toThrow('research.projects[1].labs[0].labId');
    expect(() => GameSaveValidation.readGameSave({
      ...source, research: { completed: [], projects: [{ ...project, technologyId: 'closed-farming' }] },
    })).toThrow('research.projects[0].technologyId');
  });

  it.each([
    ['planetId', 'missing-colony'],
    ['gameTime', 102000],
    ['kind', 'unknown'],
  ])('rejects invalid journal entry %s=%s', (key, value) => {
    const entry = {
      gameTime: 5000, planetId: 'terra-3', kind: 'problem-started', issue: { code: 'food-shortage' },
      [key]: value,
    };
    expect(() => GameSaveValidation.readGameSave({ ...validSave(), journal: [entry] })).toThrow(`journal[0].${key}`);
  });

  it('rejects an overlong or out-of-order journal', () => {
    const entry = {
      gameTime: 5000, planetId: 'terra-3', kind: 'problem-started', issue: { code: 'food-shortage' },
    };
    expect(() => GameSaveValidation.readGameSave({ ...validSave(), journal: Array(21).fill(entry) })).toThrow('journal');
    expect(() => GameSaveValidation.readGameSave({
      ...validSave(), journal: [entry, { ...entry, gameTime: 4000 }],
    })).toThrow('journal[1].gameTime');
  });

  it.each([['taxRate', 'none'], ['taxRate', undefined], ['growthHalfStep', 1]])(
    'rejects an incorrect v6 colony field %s=%s', (key, value) => {
      const source = validSave();
      Object.assign(source.colonies[0], { [key]: value });
      expect(() => GameSaveValidation.readGameSave(JSON.stringify(source))).toThrow(`colonies[0].${key}`);
    },
  );

  it('migrates a manually disabled v2 mine without inventing a financial reason or changing money', () => {
    const source = validSave();
    source.colonies[0].buildings[1] = {
      ...source.colonies[0].buildings[1], startedAt: 4000, completesAt: 10000,
      completed: true, enabled: false,
    };
    const legacy = { ...source, version: 2, creditRemainder: 73, maintenanceShortfall: 50 };
    for (const building of legacy.colonies[0].buildings)
      Reflect.deleteProperty(building, 'disabledByFinance');
    expect(GameSaveValidation.readGameSave(JSON.stringify(legacy))).toEqual({
      ...source, creditRemainder: 73, maintenanceShortfall: 50,
      colonies: source.colonies.map((colony) => ({
        ...colony, buildings: colony.buildings.map((building) => ({
          ...building, disabledByFinance: false,
        })),
      })),
    });
  });

  it.each([3, 4])('preserves the persistent financial reason from v%s', (version) => {
    const source = validSave();
    source.colonies[0].buildings[1] = {
      ...source.colonies[0].buildings[1], startedAt: 4000, completesAt: 10000,
      completed: true, enabled: false, disabledByFinance: true,
    };
    const input = {
      ...source, version,
      colonies: source.colonies.map((colony) => ({
        ...colony,
        buildings: colony.buildings.map((building) => ({
          ...building, workerPriority: version === 3 ? undefined : building.workerPriority,
        })),
      })),
    };
    expect(GameSaveValidation.readGameSave(JSON.stringify(input))).toEqual(source);
  });

  it.each([undefined, 'urgent', 1])('rejects an invalid v4 worker priority: %s', (priority) => {
    const source = { ...validSave(), version: 4 };
    Object.assign(source.colonies[0].buildings[0], { workerPriority: priority });
    expect(() => GameSaveValidation.readGameSave(JSON.stringify(source))).toThrow(
      'colonies[0].buildings[0].workerPriority',
    );
  });

  it.each([
    ['current', -1],
    ['current', 101],
    ['waterShortage', 6],
    ['foodShortage', 1.5],
    ['foodShortage', undefined],
  ])('rejects incorrect v5 satisfaction field %s=%s', (key, value) => {
    const source = validSave();
    Object.assign(source.colonies[0].satisfaction, { [key]: value });
    expect(() => GameSaveValidation.readGameSave(JSON.stringify(source))).toThrow(`satisfaction.${key}`);
  });

  it.each(['missing', 'string', 'enabled', 'construction', 'base', 'housing'])(
    'rejects an invalid financial reason: %s', (reason) => {
      const source = validSave();
      const building = source.colonies[0].buildings[1];
      Object.assign(building, {
        startedAt: 0, completesAt: 6000, completed: true,
        enabled: false, disabledByFinance: true,
      });
      if (reason === 'missing') Reflect.deleteProperty(building, 'disabledByFinance');
      if (reason === 'string') Object.assign(building, { disabledByFinance: 'true' });
      if (reason === 'enabled') building.enabled = true;
      if (reason === 'construction') {
        Object.assign(building, {
          startedAt: 95000, completesAt: 101000, completed: false, enabled: true,
        });
      }
      if (reason === 'base' || reason === 'housing') {
        building.type = reason === 'base' ? BuildingType.Base : BuildingType.Housing;
        building.enabled = true;
      }
      expect(() => GameSaveValidation.readGameSave(source)).toThrow('disabledByFinance');
    },
  );

  it.each([
    ['creditRemainder', -1], ['creditRemainder', 100], ['creditRemainder', 0.5],
    ['maintenanceShortfall', -1], ['maintenanceShortfall', 0.1],
    ['credits', 1.5], ['credits', Number.MAX_SAFE_INTEGER + 1],
    ['creditRemainder', '25'], ['creditRemainder', NaN], ['creditRemainder', Infinity],
    ['maintenanceShortfall', Number.MAX_SAFE_INTEGER + 1],
  ])('rejects invalid %s=%s', (key, amount) => {
    expect(() => GameSaveValidation.readGameSave({ ...validSave(), [key]: amount })).toThrow(key);
  });

  it('accepts JSON and unknown objects with crisis states and construction due between ticks', () => {
    const source = validSave();
    const input: unknown = source;
    const saved = GameSaveValidation.readGameSave(input);
    expect(saved).toStrictEqual(source);
    expect(GameSaveValidation.readGameSave(JSON.stringify(source))).toStrictEqual(source);
    expect(saved.colonies[0].stocks.population).toBe(30);
    expect(saved.colonies[0].buildings[1].completed).toBe(false);
    expect(saved.planets).not.toBe(source.planets);
    expect(saved.planets[1].resourses).not.toBe(source.planets[1].resourses);
    expect(saved.colonies[0].stocks).not.toBe(source.colonies[0].stocks);
    expect(saved.colonies[0].buildings[0]).not.toBe(source.colonies[0].buildings[0]);
  });

  it('accepts fractional game time, completed disabled production, and unused identifier gaps', () => {
    const source = validSave();
    source.gameTime = 102000.25;
    source.lastProductionTick = 102000;
    source.colonies[0].buildings[1].startedAt = 8191.9;
    source.colonies[0].buildings[1].completesAt = 8191.9 + 6000;
    source.colonies[0].buildings[1].completed = true;
    source.colonies[0].buildings[1].enabled = false;
    source.nextBuildingId = Number.MAX_SAFE_INTEGER;
    expect(GameSaveValidation.readGameSave(source)).toStrictEqual(source);
  });

  it('keeps only schema fields, never trusting injected computed values', () => {
    const source = validSave();
    Object.assign(source, {
      tabHidden: true, systemPaused: true,
      finances: { income: 999, incomeCentsPerStep: 999, maintenance: 999, balance: 999 },
      colonyFinances: [{ income: 999 }],
    });
    Object.assign(source.colonies[0], { income: 999, maintenance: 999, balance: 999, workers: { 1: 999 } });
    Object.assign(source.colonies[0].satisfaction, {
      target: 999, trend: 'invalid', contributions: { water: 999 },
    });
    Object.assign(source.colonies[0].stocks, { energy: Infinity, populationCapacity: -1 });
    Object.assign(source.colonies[0].buildings[0], {
      status: 'invalid', maintenancePerMinute: 999, assignedWorkers: 999,
    });
    expect(GameSaveValidation.readGameSave(source)).toStrictEqual(validSave());
  });

  it.each([
    [2000, true],
    [8000, false],
  ] as const)(
    'accepts a historical %s ms construction duration with completed=%s',
    (duration, completed) => {
      const source = validSave();
      source.colonies[0].buildings[0].completesAt = 2000;
      const mine = source.colonies[0].buildings[1];
      mine.completesAt = mine.startedAt + duration;
      mine.completed = completed;
      expect(GameSaveValidation.readGameSave(JSON.stringify(source))).toStrictEqual(source);
    },
  );

  it.each([
    ['broken JSON', '{"version":', 'JSON'],
    ['null JSON', 'null', 'корень'],
    ['array JSON', '[]', 'корень'],
    ['non-object', false, 'корень'],
    ['missing version', {}, 'version'],
    ['string version', { version: '1' }, 'version'],
    ['unsupported version', { version: 999 }, 'не поддерживается'],
  ])('rejects %s', (_name, input: unknown, reason) => {
    expect(() => GameSaveValidation.readGameSave(input)).toThrow(`${reason}`);
  });

  it.each([
    'savedAt',
    'gameTime',
    'lastProductionTick',
    'credits',
    'creditRemainder',
    'maintenanceShortfall',
    'planets',
    'colonies',
    'nextBuildingId',
    'manualPaused',
  ])('requires %s', (key) => {
    const source = validSave();
    Reflect.deleteProperty(source, key);
    expect(() => GameSaveValidation.readGameSave(source)).toThrow(key);
  });

  const invalidCases: [string, (save: Fixture) => void, string][] = [
    [
      'invalid date',
      (save) => {
        save.savedAt = '2030-02-30T00:00:00.000Z';
      },
      'savedAt',
    ],
    ['wrong boolean', (save) => Object.assign(save, { manualPaused: 'false' }), 'manualPaused'],
    ['wrong numeric type', (save) => Object.assign(save, { credits: '100' }), 'credits'],
    [
      'non-finite credits',
      (save) => {
        save.credits = NaN;
      },
      'credits',
    ],
    [
      'negative credits',
      (save) => {
        save.credits = -1;
      },
      'credits',
    ],
    [
      'fractional population',
      (save) => {
        save.colonies[0].stocks.population = 1.5;
      },
      'population',
    ],
    [
      'negative water',
      (save) => {
        save.colonies[0].stocks.water = -1;
      },
      'stocks.water',
    ],
    [
      'non-finite stocks',
      (save) => {
        save.colonies[0].stocks.food = Infinity;
      },
      'stocks.food',
    ],
    [
      'excess deposits',
      (save) => {
        save.colonies[0].deposits.gas = 35001;
      },
      'deposits.gas',
    ],
    [
      'invalid abundance',
      (save) => {
        save.planets[1].resourses.water = 101;
      },
      'resourses.water',
    ],
    [
      'zero distance',
      (save) => {
        save.planets[1].distanceFromSun = 0;
      },
      'distanceFromSun',
    ],
    [
      'overflowing power',
      (save) => {
        save.planets[1].distanceFromSun = Number.MIN_VALUE;
      },
      'distanceFromSun',
    ],
    [
      'zero period',
      (save) => {
        save.planets[1].orbitalPeriod = 0;
      },
      'orbitalPeriod',
    ],
    [
      'invalid radius',
      (save) => {
        save.planets[1].radius = -1;
      },
      'radius',
    ],
    [
      'empty planets',
      (save) => {
        save.planets = [];
      },
      'planets',
    ],
    ['wrong array', (save) => Object.assign(save, { colonies: {} }), 'colonies'],
    [
      'negative game time',
      (save) => {
        save.gameTime = -1;
      },
      'gameTime',
    ],
    [
      'partial tick boundary',
      (save) => {
        save.lastProductionTick = 100001;
      },
      'lastProductionTick',
    ],
    [
      'future tick',
      (save) => {
        save.lastProductionTick = 102000;
      },
      'lastProductionTick',
    ],
    [
      'unprocessed ticks',
      (save) => {
        save.lastProductionTick = 98000;
      },
      'lastProductionTick',
    ],
    [
      'unknown building',
      (save) => Object.assign(save.colonies[0].buildings[1], { type: 'unknown' }),
      '.type',
    ],
    [
      'duplicate building id',
      (save) => {
        save.colonies[0].buildings[1].id = 1;
      },
      'buildings[1].id',
    ],
    [
      'invalid building id',
      (save) => {
        save.colonies[0].buildings[1].id = 0;
      },
      'buildings[1].id',
    ],
    [
      'outside map',
      (save) => {
        save.colonies[0].buildings[1].tile = 81;
      },
      'buildings[1].tile',
    ],
    [
      'fractional tile',
      (save) => {
        save.colonies[0].buildings[1].tile = 1.5;
      },
      'buildings[1].tile',
    ],
    [
      'overlapping buildings',
      (save) => {
        save.colonies[0].buildings[1].tile = 0;
      },
      'buildings[1].tile',
    ],
    [
      'future construction',
      (save) => {
        save.colonies[0].buildings[1].startedAt = 102000;
        save.colonies[0].buildings[1].completesAt = 108000;
      },
      '.startedAt',
    ],
    [
      'zero duration',
      (save) => {
        const building = save.colonies[0].buildings[1];
        building.completesAt = building.startedAt;
      },
      '.completesAt',
    ],
    [
      'negative duration',
      (save) => {
        const building = save.colonies[0].buildings[1];
        building.completesAt = building.startedAt - 1;
      },
      '.completesAt',
    ],
    [
      'missed completion',
      (save) => {
        save.colonies[0].buildings[1].startedAt = 94000;
        save.colonies[0].buildings[1].completesAt = 100000;
      },
      '.completed',
    ],
    [
      'early completion',
      (save) => {
        save.colonies[0].buildings[1].completed = true;
      },
      '.completed',
    ],
    [
      'disabled construction',
      (save) => {
        save.colonies[0].buildings[1].enabled = false;
      },
      '.enabled',
    ],
    [
      'disabled base',
      (save) => {
        save.colonies[0].buildings[0].enabled = false;
      },
      '.enabled',
    ],
    [
      'missing base',
      (save) => {
        save.colonies[0].buildings = save.colonies[0].buildings.slice(1);
      },
      '.buildings',
    ],
    [
      'duplicate base',
      (save) => {
        save.colonies[0].buildings.push({ ...save.colonies[0].buildings[0], id: 9, tile: 2 });
      },
      '.buildings',
    ],
    [
      'construction before the base completion tick',
      (save) => {
        save.colonies[0].buildings[0].startedAt = 0.25;
        save.colonies[0].buildings[0].completesAt = 4000.25;
        save.colonies[0].buildings[1].startedAt = 5000;
        save.colonies[0].buildings[1].completesAt = 11000;
        save.colonies[0].buildings[1].completed = true;
      },
      '.buildings',
    ],
    [
      'disabled housing',
      (save) => {
        Object.assign(save.colonies[0].buildings[1], {
          type: BuildingType.Housing,
          startedAt: 4000,
          completesAt: 10000,
          completed: true,
          enabled: false,
        });
      },
      '.enabled',
    ],
    [
      'missing planet',
      (save) => {
        save.colonies[0].planetId = 'missing';
      },
      '.planetId',
    ],
    [
      'reserved identifier',
      (save) => {
        save.planets[0] = { ...save.planets[0], id: '__proto__' };
      },
      '.id',
    ],
    [
      'duplicate planet',
      (save) => {
        save.planets.push({ ...save.planets[0] });
      },
      'planets',
    ],
    [
      'duplicate colony',
      (save) => {
        save.colonies.push({ ...save.colonies[0] });
      },
      '.planetId',
    ],
    [
      'global duplicate building',
      (save) => {
        save.colonies.push({ ...save.colonies[0], planetId: save.planets[0].id });
      },
      '.buildings[0].id',
    ],
    [
      'unsafe next id',
      (save) => {
        save.nextBuildingId = Number.MAX_SAFE_INTEGER + 1;
      },
      'nextBuildingId',
    ],
    [
      'fractional next id',
      (save) => {
        save.nextBuildingId = 9.5;
      },
      'nextBuildingId',
    ],
    [
      'reused next id',
      (save) => {
        save.nextBuildingId = 8;
      },
      'nextBuildingId',
    ],
  ];

  it.each(invalidCases)('rejects %s with a field-specific reason', (_name, change, reason) => {
    const source = validSave();
    change(source);
    expect(() => GameSaveValidation.readGameSave(source)).toThrow(reason);
  });
});
