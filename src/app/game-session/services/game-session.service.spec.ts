import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as BuildingCatalogue from '../../planet/models/class/building-constants';
import * as BuildingRules from '../../planet/domain/building-rules';
import * as ColonyWorkforce from '../../planet/domain/colony-workforce';
import { ENERGY_SCALE, NEUTRAL_SATISFACTION } from '../../planet/models/class/colony-constants';
import * as ColonySatisfaction from '../../planet/domain/colony-satisfaction';
import * as ColonyDiagnostics from '../../planet/domain/colony-diagnostics';
import * as DemolitionRules from '../../planet/domain/demolition-rules';
import * as ColonySimulation from '../../planet/domain/colony-simulation';
import { BuildError } from '../../planet/models/enum/build-error';
import { BuildingStatus } from '../../planet/models/enum/building-status';
import { BuildingOperationError } from '../../planet/models/enum/building-operation-error';
import { BuildingType } from '../../planet/models/enum/building-type';
import { DemolitionError } from '../../planet/models/enum/demolition-error';
import { WorkerPriority } from '../../planet/models/enum/worker-priority';
import { TaxRate } from '../../planet/models/enum/tax-rate';
import { Colony } from '../../planet/models/interface/colony';
import { GameSave } from '../../game-save/models/interface/game-save';
import { GameSessionService } from './game-session.service';
import { PlanetService } from '../../shared/services/planet.service';
import { advanceResearch, assignLab, estimateSeconds, laboratories, researchRate } from '../../research/domain/research-rules';
import { EMPTY_RESEARCH } from '../../research/models/class/research-constants';
import { SpaceshipType } from '../../shipyard/models/enum/spaceship-type';
import { ShipyardConstants } from '../../shipyard/models/class/shipyard-constants';
import { refundFor } from '../../shipyard/domain/shipyard-rules';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { GamePresentationService } from '../../localization/services/game-presentation.service';

describe('GameSessionService and simulation', () => {
  let service: GameSessionService;
  let delayedTime = 0;
  const delayCallbacks = (milliseconds: number) => {
    delayedTime += milliseconds;
  };
  const planets = () => new PlanetService().getPlanets();
  const completedColony = (...types: BuildingType[]) => {
    const colony = ColonySimulation.createColony(planets()[1]);
    return {
      ...colony,
      stocks: { ...colony.stocks, population: 5, populationCapacity: 25 },
      buildings: types.map((type, id) => ({
        id,
        type,
        tile: id,
        startedAt: 0,
        completesAt: 0,
        completed: true,
        enabled: true,
        workerPriority: WorkerPriority.Normal,
        status: BuildingStatus.Working,
      })),
    };
  };
  const completedShipyardSave = (population = 200): GameSave => {
    const planet = planets()[1];
    const source = service.createSave(new Date('2030-01-01T00:00:00.000Z'));
    const types = [
      BuildingType.Base,
      ...Array.from({ length: 5 }, () => BuildingType.Power),
      BuildingType.Shipyard,
      BuildingType.Shipyard,
    ];
    const tiles = [0, 1, 2, 3, 4, 5, 7, 8];
    return {
      ...source,
      gameTime: 12000,
      lastProductionTick: 12000,
      nextBuildingId: types.length + 1,
      credits: 5000,
      research: { completed: ['shipyard', 'cargo-ship'], projects: [] },
      colonies: [{
        planetId: planet.id,
        taxRate: TaxRate.Normal,
        growthHalfStep: false,
        satisfaction: NEUTRAL_SATISFACTION,
        stocks: { minerals: 500, water: 10000, food: 10000, gas: 500, population },
        deposits: { minerals: 1000, gas: 1000 },
        buildings: types.map((type, index) => ({
          id: index + 1,
          type,
          tile: tiles[index],
          startedAt: index === 0 ? 0 : type === BuildingType.Shipyard ? 10000 : 4000,
          completesAt: index === 0 ? 4000 : type === BuildingType.Shipyard ? 12000 : 10000,
          completed: true,
          enabled: true,
          workerPriority: WorkerPriority.Normal,
          disabledByFinance: false,
        })),
      }],
    };
  };
  const colonizationSave = (shipIds: readonly number[] = [1]): GameSave => {
    const origin = planets()[1];
    const source = completedShipyardSave();
    return {
      ...source,
      colonies: [{
        ...source.colonies[0],
        planetId: origin.id,
        stocks: { minerals: 240, water: 160, food: 100, gas: 120, population: 200 },
        buildings: source.colonies[0].buildings.filter(
          (building) => building.type === BuildingType.Base,
        ),
      }],
      spaceships: {
        nextId: Math.max(...shipIds) + 1,
        ships: shipIds.map((id) => ({
          id,
          type: SpaceshipType.Colony,
          colonyId: origin.id,
          builtAt: 0,
        })),
        projects: [],
        flights: [],
      },
    };
  };
  const tradeSave = (): GameSave => {
    const [destination, origin] = planets();
    const source = completedShipyardSave();
    const originSave = {
      ...source.colonies[0],
      planetId: origin.id,
      stocks: { minerals: 240, water: 160, food: 100, gas: 120, population: 20 },
      buildings: [
        ...source.colonies[0].buildings,
        {
          id: 20,
          type: BuildingType.Spaceport,
          tile: 20,
          startedAt: 4000,
          completesAt: 12000,
          completed: true,
          enabled: true,
          workerPriority: WorkerPriority.Normal,
          disabledByFinance: false,
        },
      ],
    };
    const destinationSave = {
      ...originSave,
      planetId: destination.id,
      stocks: { minerals: 20, water: 20, food: 20, gas: 20, population: 10 },
      buildings: originSave.buildings.map((building) => ({
        ...building,
        id: building.id + 100,
      })),
    };
    return {
      ...source,
      colonies: [originSave, destinationSave],
      nextBuildingId: 121,
      spaceships: {
        nextId: 2,
        ships: [{ id: 1, type: SpaceshipType.Cargo, colonyId: origin.id, builtAt: 0 }],
        projects: [],
        flights: [],
      },
    };
  };

  beforeEach(() => {
    vi.useFakeTimers();
    delayedTime = 0;
    const now = performance.now.bind(performance);
    vi.spyOn(performance, 'now').mockImplementation(() => now() + delayedTime);
    TestBed.configureTestingModule({
      providers: [{
        provide: TranslateService,
        useValue: {
          addLangs: vi.fn(),
          use: vi.fn(() => of({})),
          instant: vi.fn((key: string) => ({
            'game.research.cargo-ship.name': 'Малый грузовой корабль',
            'game.research.colony-ship.name': 'Колониальный корабль',
            'game.planets.terra-3.name': 'Localized Terra',
          } as Record<string, string>)[key] ?? key),
        },
      }],
    });
    service = TestBed.inject(GameSessionService);
    service.setSystemPaused(false);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('does not treat a standard Russian planet name as a user override after restore', () => {
    const standardPlanet = planets()[1];
    const save = service.createSave(new Date('2030-01-01T00:00:00.000Z'));
    service.restoreSave(save);

    const restored = service.planets().find((planet) => planet.id === standardPlanet.id)!;
    const presentation = TestBed.inject(GamePresentationService);

    expect(restored.name).toBe('Терра-3');
    expect(restored.nameOverride).toBeUndefined();
    expect(presentation.planetName(restored)).toBe('Localized Terra');
  });

  it('restores a legacy planet name override when it differs from the standard name', () => {
    const planet = planets()[1];
    const save = service.createSave(new Date('2030-01-01T00:00:00.000Z'));
    const renamedSave = {
      ...save,
      planets: save.planets.map((savedPlanet) =>
        savedPlanet.id === planet.id
          ? { ...savedPlanet, name: 'Restored Terra' }
          : savedPlanet,
      ),
    };

    service.restoreSave(renamedSave);

    const restored = service.planets().find((item) => item.id === planet.id)!;
    const presentation = TestBed.inject(GamePresentationService);

    expect(restored.name).toBe('Restored Terra');
    expect(restored.nameOverride).toBe('Restored Terra');
    expect(presentation.planetName(restored)).toBe('Restored Terra');
  });

  it('surveys uncolonized planets without provisioning another colony', () => {
    const [first, second] = planets();
    service.viewPlanet(first);
    expect(service.colonies()[first.id]).toBeDefined();
    service.viewPlanet(second);
    expect(service.colonies()[second.id]).toBeUndefined();
    expect(service.buildProblem(second, BuildingType.Base)).toBe(BuildError.ColonyMissing);
  });

  it('loads v1 with unchanged purchasing power and starts taxes only on the next saved step', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const source = service.createSave(date);
    const legacy = {
      ...source,
      version: 1, credits: 150, gameTime: 7000, lastProductionTick: 6000,
      colonies: source.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, population: 3 },
      })),
    };
    Reflect.deleteProperty(legacy, 'creditRemainder');
    Reflect.deleteProperty(legacy, 'maintenanceShortfall');
    service.setSystemPaused(true);
    delayCallbacks(86400000);
    service.restoreSave(JSON.stringify(legacy));
    service.setSystemPaused(false);
    expect(service.createSave(date)).toMatchObject({
      version: 11, credits: 150, creditRemainder: 0, gameTime: 7000, lastProductionTick: 6000,
    });
    expect(service.build(planet, BuildingType.Power, 1)).toBeNull();
    expect(service.credits()).toBe(50);
    vi.advanceTimersByTime(999);
    service.tick();
    expect(service.credits()).toBe(50);
    vi.advanceTimersByTime(1);
    service.tick();
    expect(service.createSave(date)).toMatchObject({ credits: 50, creditRemainder: 60 });
  });

  it('measures the actual Terra construction chain and subsequent material and credit recovery', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    const chain: [BuildingType, number][] = [
      [BuildingType.Base, 4000], [BuildingType.Power, 4000], [BuildingType.Housing, 6000],
      [BuildingType.Water, 4000], [BuildingType.Farm, 6000], [BuildingType.Minerals, 6000],
    ];
    for (const [tile, [type, duration]] of chain.entries()) {
      expect(service.build(planet, type, tile)).toBeNull();
      vi.advanceTimersByTime(duration);
    }
    expect(service.clock()).toBe(30000);
    expect(service.credits()).toBe(1258.6);
    expect(service.colonies()[planet.id].stocks.population).toBe(13);
    expect(service.colonies()[planet.id].stocks.minerals).toBe(15);
    vi.advanceTimersByTime(16000);
    expect(service.colonies()[planet.id].stocks.minerals).toBe(43.5);
    expect(service.buildProblem(planet, BuildingType.Power)).toBeNull();
    vi.advanceTimersByTime(18000);
    expect(service.clock()).toBe(64000);
    expect(service.credits()).toBe(1319.5);
    expect(service.finances()).toMatchObject({ income: 150, maintenance: 15, balance: 135 });
    const date = new Date('2030-01-01T00:00:00.000Z');
    const mature = { ...service.createSave(date), credits: 0, creditRemainder: 0 };
    service.restoreSave(mature);
    vi.advanceTimersByTime(44000);
    expect(service.buildProblem(planet, BuildingType.Power)).toBe(BuildError.Credits);
    vi.advanceTimersByTime(2000);
    expect(service.credits()).toBe(103.5);
    expect(service.build(planet, BuildingType.Power, 6)).toBeNull();
    vi.advanceTimersByTime(4000);
    vi.advanceTimersByTime(52000);
    expect(service.buildProblem(planet, BuildingType.Gas)).toBeNull();
    expect(service.build(planet, BuildingType.Gas, 7)).toBeNull();
    vi.advanceTimersByTime(6000);
    expect(service.finances()).toMatchObject({ income: 150, maintenance: 30, balance: 120 });
  });

  it('requires the corresponding research before building a shipyard or producing ship types', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    expect(service.buildProblem(planet, BuildingType.Shipyard)).toBe(BuildError.TechnologyRequired);
    expect(service.build(planet, BuildingType.Shipyard, 0)).toBe(BuildError.TechnologyRequired);
    expect(service.startSpaceship(SpaceshipType.Cargo, planet.id))
      .toEqual({ code: 'research-required', researchId: 'cargo-ship' });
    expect(service.startSpaceship(SpaceshipType.Colony, planet.id))
      .toEqual({ code: 'research-required', researchId: 'colony-ship' });

    const shipyardOnly = {
      ...completedShipyardSave(),
      research: { completed: ['shipyard'] as const, projects: [] },
    };
    service.restoreSave(shipyardOnly);
    expect(service.startSpaceship(SpaceshipType.Cargo, planet.id))
      .toEqual({ code: 'research-required', researchId: 'cargo-ship' });
    expect(service.startSpaceship(SpaceshipType.Colony, planet.id))
      .toEqual({ code: 'research-required', researchId: 'colony-ship' });
    expect(service.buildProblem(planet, BuildingType.Shipyard)).toBeNull();

    const cargoUnlocked = {
      ...shipyardOnly,
      research: { completed: ['shipyard', 'cargo-ship'] as const, projects: [] },
    };
    service.restoreSave(cargoUnlocked);
    expect(service.startSpaceship(SpaceshipType.Cargo, planet.id)).toBeNull();
    expect(service.startSpaceship(SpaceshipType.Colony, planet.id))
      .toEqual({ code: 'research-required', researchId: 'colony-ship' });
  });

  it('requires completed spaceport research before building a spaceport', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    expect(service.buildProblem(planet, BuildingType.Spaceport)).toBe(BuildError.TechnologyRequired);
    expect(service.build(planet, BuildingType.Spaceport, 0)).toBe(BuildError.TechnologyRequired);

    const unlocked = {
      ...completedShipyardSave(),
      research: { completed: ['shipyard', 'spaceport'] as const, projects: [] },
    };
    service.restoreSave(unlocked);
    expect(service.buildProblem(planet, BuildingType.Spaceport)).not.toBe(BuildError.TechnologyRequired);
  });

  it('starts a mixed cargo trade, deducts cargo and launch gas, and removes the ship', () => {
    const [destination, origin] = planets();
    service.restoreSave(tradeSave());
    const cargo = { minerals: 20, gas: 10, water: 40, food: 40 };
    expect(service.tradeProblem(origin.id, destination.id, cargo)).toBeNull();
    expect(service.startTrade(origin.id, destination.id, cargo)).toBeNull();
    expect(service.colonies()[origin.id].stocks).toMatchObject({
      minerals: 220,
      gas: 80,
      water: 120,
      food: 60,
    });
    expect(service.spaceships().ships).toHaveLength(0);
    expect(service.spaceships().flights?.[0]).toMatchObject({
      id: 1,
      type: SpaceshipType.Cargo,
      mission: 'trade',
      originPlanetId: origin.id,
      destinationPlanetId: destination.id,
      cargo,
    });
  });

  it('rejects a one-shot trade for a cargo ship assigned to a route', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      colonies: source.colonies.map((colony) => colony.planetId === origin.id
        ? { ...colony, stocks: { ...colony.stocks, minerals: 119 } }
        : colony),
      spaceships: {
        ...source.spaceships,
        nextRouteId: 2,
        routes: [{
          id: 1,
          spaceshipId: 1,
          originPlanetId: origin.id,
          stops: [destination.id],
          cargoByLeg: [{ minerals: 120, gas: 0, water: 0, food: 0 }],
          cyclic: false,
          paused: false,
        }],
      },
    });
    const cargo = { minerals: 10, gas: 0, water: 0, food: 0 };
    const stocksBefore = { ...service.colonies()[origin.id].stocks };
    const routesBefore = service.tradeRoutes();
    expect(service.tradeProblem(origin.id, destination.id, cargo)).toEqual({ code: 'ship-missing' });
    expect(service.startTrade(origin.id, destination.id, cargo)).toEqual({ code: 'ship-missing' });
    expect(service.colonies()[origin.id].stocks).toEqual(stocksBefore);
    expect(service.tradeRoutes().map((route) => ({
      id: route.id,
      spaceshipId: route.spaceshipId,
      originPlanetId: route.originPlanetId,
      stops: route.stops,
    }))).toEqual(routesBefore.map((route) => ({
      id: route.id,
      spaceshipId: route.spaceshipId,
      originPlanetId: route.originPlanetId,
      stops: route.stops,
    })));
  });

  it('uses a free cargo ship when another ship on the colony is assigned to a route', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      spaceships: {
        ...source.spaceships,
        nextId: 3,
        nextRouteId: 2,
        ships: [
          ...source.spaceships.ships,
          { id: 2, type: SpaceshipType.Cargo, colonyId: origin.id, builtAt: 0 },
        ],
        routes: [{
          id: 1,
          spaceshipId: 1,
          originPlanetId: origin.id,
          stops: [destination.id],
          cargoByLeg: [{ minerals: 1, gas: 0, water: 0, food: 0 }],
          cyclic: false,
          paused: false,
        }],
      },
    });
    expect(service.startTrade(origin.id, destination.id, { minerals: 10, gas: 0, water: 0, food: 0 })).toBeNull();
    const freeShipFlight = service.spaceships().flights?.find((flight) => flight.id === 2);
    expect(freeShipFlight).toMatchObject({ originPlanetId: origin.id });
    expect(service.tradeRoutes()[0].spaceshipId).toBe(1);
  });

  it('makes a routed ship available for one-shot trade after route deletion', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      spaceships: {
        ...source.spaceships,
        nextRouteId: 2,
        routes: [{
          id: 1,
          spaceshipId: 1,
          originPlanetId: origin.id,
          stops: [destination.id],
          cargoByLeg: [{ minerals: 1, gas: 0, water: 0, food: 0 }],
          cyclic: false,
          paused: false,
        }],
      },
    });
    expect(service.deleteTradeRoute(1)).toBeNull();
    expect(service.tradeProblem(origin.id, destination.id, { minerals: 10, gas: 0, water: 0, food: 0 })).toBeNull();
  });

  it('automatically starts an active route and deducts its first-leg cargo', () => {
    const [destination, origin] = planets();
    service.restoreSave(tradeSave());
    const stocksBefore = { ...service.colonies()[origin.id].stocks };
    const cargo = { minerals: 10, gas: 5, water: 10, food: 10 };
    expect(service.createTradeRoute(origin.id, 1, [destination.id], [cargo], false)).toBeNull();
    expect(service.manualLaunchTradeRoute(service.tradeRoutes()[0].id)).toEqual({ code: 'ship-in-flight' });
    expect(service.spaceships().ships).toHaveLength(0);
    expect(service.spaceships().flights?.[0]).toMatchObject({
      id: 1,
      mission: 'trade',
      originPlanetId: origin.id,
      destinationPlanetId: destination.id,
      cargo,
    });
    expect(service.colonies()[origin.id].stocks).toMatchObject({
      minerals: stocksBefore.minerals - 10,
      gas: stocksBefore.gas - 5 - ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].launchCostGas,
      water: stocksBefore.water - 10,
      food: stocksBefore.food - 10,
    });
  });

  it('credits arrival cargo and starts the next leg or stops for an open route', () => {
    const [destination, origin] = planets();
    service.restoreSave(tradeSave());
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 10, gas: 0, water: 0, food: 0 }], false)).toBeNull();
    let flight = service.spaceships().flights?.[0];
    if (!flight) throw new Error('Expected first route flight.');
    vi.advanceTimersByTime(flight.arrivesAt - service.clock());
    service.tick();
    expect(service.colonies()[destination.id].stocks.minerals).toBe(30);
    expect(service.spaceships().ships.some((ship) => ship.id === 1 && ship.colonyId === destination.id)).toBe(true);
    expect(service.spaceships().flights ?? []).toHaveLength(0);
  });

  it('continues a cyclic route from the final stop back to the origin', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      colonies: source.colonies.map((colony) => colony.planetId === destination.id
        ? { ...colony, stocks: { ...colony.stocks, gas: 120 } }
        : colony),
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 5, gas: 0, water: 0, food: 0 }, { minerals: 6, gas: 0, water: 0, food: 0 }],
      true)).toBeNull();
    let flight = service.spaceships().flights?.[0];
    if (!flight) throw new Error('Expected first cyclic flight.');
    vi.advanceTimersByTime(flight.arrivesAt - service.clock());
    service.tick();
    flight = service.spaceships().flights?.[0];
    if (!flight) throw new Error('Expected return leg.');
    expect(flight.originPlanetId).toBe(destination.id);
    expect(flight.destinationPlanetId).toBe(origin.id);
  });

  it('does not start a paused route and resumes it from the current colony', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      colonies: source.colonies.map((colony) => colony.planetId === destination.id
        ? { ...colony, stocks: { ...colony.stocks, gas: 120 } }
        : colony),
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 5, gas: 0, water: 0, food: 0 }, { minerals: 6, gas: 0, water: 0, food: 0 }],
      true)).toBeNull();
    const route = service.tradeRoutes()[0];
    expect(service.pauseTradeRoute(route.id)).toBeNull();
    expect(service.spaceships().flights?.length).toBe(1);
    const flight = service.spaceships().flights?.[0];
    if (!flight) throw new Error('Expected active flight.');
    vi.advanceTimersByTime(flight.arrivesAt - service.clock());
    service.tick();
    expect(service.spaceships().ships.some((ship) => ship.id === 1 && ship.colonyId === destination.id)).toBe(true);
    expect(service.spaceships().flights ?? []).toHaveLength(0);
    expect(service.resumeTradeRoute(route.id)).toBeNull();
    const resumed = service.spaceships().flights?.[0];
    if (!resumed) throw new Error('Expected resumed route flight.');
    expect(resumed.originPlanetId).toBe(destination.id);
    expect(resumed.destinationPlanetId).toBe(origin.id);
  });

  it('pauses a route when a flight arrives at a colony removed by editing', () => {
    const [destination, origin] = planets();
    const third = planets()[2];
    const source = tradeSave();
    service.restoreSave({
      ...source,
      nextBuildingId: 322,
      colonies: [
        ...source.colonies,
        {
          ...source.colonies[0],
          planetId: third.id,
          deposits: { minerals: 100, gas: 100 },
          stocks: { minerals: 100, water: 100, food: 100, gas: 100, population: 20 },
          buildings: source.colonies[0].buildings.map((building) => ({
            ...building,
            id: building.id + 300,
          })),
        },
      ],
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 5, gas: 0, water: 0, food: 0 }], false)).toBeNull();
    const route = service.tradeRoutes()[0];
    const flight = service.spaceships().flights?.[0];
    if (!flight) throw new Error('Expected active flight.');
    expect(service.editTradeRoute(route.id, [third.id],
      [{ minerals: 5, gas: 0, water: 0, food: 0 }], false)).toBeNull();
    vi.advanceTimersByTime(flight.arrivesAt - service.clock());
    service.tick();
    expect(service.tradeRoutes()[0].paused).toBe(true);
    expect(service.spaceships().ships.some((ship) => ship.id === 1 && ship.colonyId === destination.id)).toBe(true);
    expect(service.spaceships().flights ?? []).toHaveLength(0);
  });

  it('applies an open route edit after the unchanged active flight arrives', () => {
    const [destination, origin] = planets();
    const third = planets()[2];
    const source = tradeSave();
    service.restoreSave({
      ...source,
      nextBuildingId: 322,
      colonies: [
        ...source.colonies,
        {
          ...source.colonies[0],
          planetId: third.id,
          deposits: { minerals: 100, gas: 100 },
          stocks: { minerals: 100, water: 100, food: 100, gas: 100, population: 20 },
          buildings: source.colonies[0].buildings.map((building) => ({
            ...building,
            id: building.id + 300,
          })),
        },
      ],
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 5, gas: 0, water: 0, food: 0 }],
      false)).toBeNull();
    const route = service.tradeRoutes()[0];
    const flight = service.spaceships().flights?.[0];
    if (!flight) throw new Error('Expected active flight.');
    expect(service.editTradeRoute(route.id, [third.id],
      [{ minerals: 5, gas: 0, water: 0, food: 0 }], false)).toBeNull();
    vi.advanceTimersByTime(flight.arrivesAt - service.clock());
    service.tick();
    expect(service.spaceships().ships.some((ship) => ship.id === 1 && ship.colonyId === destination.id)).toBe(true);
    expect(service.spaceships().flights ?? []).toHaveLength(0);
  });

  it('does not make a cyclic route ship stuck when edit removes its arrival colony', () => {
    const [destination, origin] = planets();
    const third = planets()[2];
    const source = tradeSave();
    service.restoreSave({
      ...source,
      nextBuildingId: 322,
      colonies: [
        ...source.colonies,
        {
          ...source.colonies[0],
          planetId: third.id,
          deposits: { minerals: 100, gas: 100 },
          stocks: { minerals: 100, water: 100, food: 100, gas: 100, population: 20 },
          buildings: source.colonies[0].buildings.map((building) => ({
            ...building,
            id: building.id + 300,
          })),
        },
      ],
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 5, gas: 0, water: 0, food: 0 }, { minerals: 5, gas: 0, water: 0, food: 0 }],
      true)).toBeNull();
    const route = service.tradeRoutes()[0];
    const flight = service.spaceships().flights?.[0];
    if (!flight) throw new Error('Expected active flight.');
    expect(service.editTradeRoute(route.id, [third.id],
      [{ minerals: 5, gas: 0, water: 0, food: 0 }, { minerals: 5, gas: 0, water: 0, food: 0 }],
      true)).toBeNull();
    vi.advanceTimersByTime(flight.arrivesAt - service.clock());
    service.tick();
    expect(service.spaceships().ships.some((ship) => ship.id === 1 && ship.colonyId === destination.id)).toBe(true);
    expect(service.spaceships().flights ?? []).toHaveLength(0);
  });

  it('deletes a route during flight without cancelling it', () => {
    const [destination, origin] = planets();
    service.restoreSave(tradeSave());
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 5, gas: 0, water: 0, food: 0 }], false)).toBeNull();
    const route = service.tradeRoutes()[0];
    const flight = service.spaceships().flights?.[0];
    if (!flight) throw new Error('Expected route flight.');
    expect(service.deleteTradeRoute(route.id)).toBeNull();
    vi.advanceTimersByTime(flight.arrivesAt - service.clock());
    service.tick();
    expect(service.tradeRoutes()).toHaveLength(0);
    expect(service.spaceships().ships.some((ship) => ship.id === 1 && ship.colonyId === destination.id)).toBe(true);
    expect(service.spaceships().flights ?? []).toHaveLength(0);
  });

  it('waits for full cargo and launch gas then launches automatically at the check interval', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      colonies: source.colonies.map((colony) => colony.planetId === origin.id
        ? { ...colony, stocks: { ...colony.stocks, minerals: 2, gas: 40 } }
        : colony),
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 10, gas: 0, water: 0, food: 0 }], false)).toBeNull();
    const route = service.tradeRoutes()[0];
    expect(service.tradeRouteWaitStatus(route.id)).toMatchObject({
      waiting: true,
      canManualLaunch: true,
      reason: 'waiting-resources',
    });
    expect(service.spaceships().flights ?? []).toHaveLength(0);
    vi.advanceTimersByTime(9000);
    service.tick();
    expect(service.spaceships().flights ?? []).toHaveLength(0);
    service.restoreSave({
      ...service.createSave(new Date('2030-01-01T00:00:00.000Z')),
      colonies: service.createSave(new Date('2030-01-01T00:00:00.000Z')).colonies.map((colony) =>
        colony.planetId === origin.id
          ? { ...colony, stocks: { ...colony.stocks, minerals: 100, gas: 100 } }
          : colony,
      ),
    });
    vi.advanceTimersByTime(10000);
    service.tick();
    expect(service.spaceships().flights?.[0]).toMatchObject({
      originPlanetId: origin.id,
      destinationPlanetId: destination.id,
    });
  });

  it('manually loads partial cargo without exceeding target or capacity', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      colonies: source.colonies.map((colony) => colony.planetId === origin.id
        ? { ...colony, stocks: { ...colony.stocks, minerals: 4, gas: 50, water: 3, food: 2 } }
        : colony),
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 10, gas: 20, water: 10, food: 10 }], false)).toBeNull();
    const route = service.tradeRoutes()[0];
    expect(service.manualLaunchTradeRoute(route.id)).toBeNull();
    const flight = service.spaceships().flights?.[0];
    if (!flight || flight.mission !== 'trade') throw new Error('Expected partial trade flight.');
    expect(flight.cargo).toEqual({
      minerals: 4,
      gas: 20,
      water: 3,
      food: 2,
    });
  });

  it('rejects manual launch without launch gas or without cargo and deducts nothing', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    const launchCost = ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].launchCostGas;
    service.restoreSave({
      ...source,
      colonies: source.colonies.map((colony) => colony.planetId === origin.id
        ? { ...colony, stocks: { ...colony.stocks, minerals: 0, gas: launchCost - 1, water: 0, food: 0 } }
        : colony),
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 10, gas: 0, water: 10, food: 10 }], false)).toBeNull();
    const route = service.tradeRoutes()[0];
    const stocks = { ...service.colonies()[origin.id].stocks };
    expect(service.tradeRouteWaitStatus(route.id)).toMatchObject({
      waiting: true,
      canManualLaunch: false,
      reason: 'launch-gas-insufficient',
    });
    expect(service.manualLaunchTradeRoute(route.id)).toEqual({ code: 'launch-gas-insufficient' });
    expect(service.colonies()[origin.id].stocks).toEqual(stocks);

    const noCargo = tradeSave();
    service.restoreSave({
      ...noCargo,
      colonies: noCargo.colonies.map((colony) => colony.planetId === origin.id
        ? { ...colony, stocks: { ...colony.stocks, minerals: 0, gas: launchCost, water: 0, food: 0 } }
        : colony),
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 10, gas: 0, water: 0, food: 0 }], false)).toBeNull();
    const noCargoRoute = service.tradeRoutes()[0];
    expect(service.tradeRouteWaitStatus(noCargoRoute.id)).toMatchObject({
      waiting: true,
      canManualLaunch: false,
      reason: 'cargo-unavailable',
    });
    expect(service.manualLaunchTradeRoute(noCargoRoute.id)).toEqual({ code: 'cargo-unavailable' });
  });

  it('rejects manual route launch while the game is paused', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      colonies: source.colonies.map((colony) => colony.planetId === origin.id
        ? { ...colony, stocks: { ...colony.stocks, minerals: 2 } }
        : colony),
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 10, gas: 0, water: 0, food: 0 }], false)).toBeNull();
    const route = service.tradeRoutes()[0];
    const stocks = { ...service.colonies()[origin.id].stocks };
    service.setManualPaused(true);
    expect(service.manualLaunchTradeRoute(route.id)).toEqual({ code: 'paused' });
    expect(service.colonies()[origin.id].stocks).toEqual(stocks);
    expect(service.spaceships().flights ?? []).toHaveLength(0);
  });

  it('returns typed errors for invalid route creation and missing route operations', () => {
    const [destination, origin] = planets();
    service.restoreSave(tradeSave());
    const cargo = [{ minerals: 1, gas: 0, water: 0, food: 0 }];
    service.setManualPaused(true);
    expect(service.createTradeRoute(origin.id, 1, [destination.id], cargo, false)).toEqual({ code: 'paused' });
    service.setManualPaused(false);
    expect(service.createTradeRoute(origin.id, 1, [], [], false)).toEqual({ code: 'stops-required' });
    expect(service.createTradeRoute(origin.id, 1, [destination.id, destination.id], [
      ...cargo, ...cargo,
    ], false)).toEqual({ code: 'duplicate-stop' });
    expect(service.editTradeRoute(999, [destination.id], cargo, false)).toEqual({ code: 'route-missing' });
    expect(service.manualLaunchTradeRoute(999)).toEqual({ code: 'route-missing' });
    expect(service.deleteTradeRoute(999)).toEqual({ code: 'route-missing' });
    const source = tradeSave();
    service.restoreSave({
      ...source,
      spaceships: { ...source.spaceships, nextRouteId: Number.MAX_SAFE_INTEGER },
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id], cargo, false))
      .toEqual({ code: 'route-id-exhausted' });
  });

  it('returns a typed problem when manually launching a paused trade route', () => {
    const [destination, origin] = planets();
    service.restoreSave(tradeSave());
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 1, gas: 0, water: 0, food: 0 }], false)).toBeNull();
    const route = service.tradeRoutes()[0];
    expect(service.pauseTradeRoute(route.id)).toBeNull();
    expect(service.manualLaunchTradeRoute(route.id)).toEqual({ code: 'route-paused' });
  });

  it('does not partially load or start a route when resources are insufficient', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      colonies: source.colonies.map((colony) => colony.planetId === origin.id
        ? { ...colony, stocks: { ...colony.stocks, minerals: 2 } }
        : colony),
    });
    const stocksBefore = { ...service.colonies()[origin.id].stocks };
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 10, gas: 0, water: 0, food: 0 }], false)).toBeNull();
    expect(service.spaceships().flights ?? []).toHaveLength(0);
    expect(service.spaceships().ships.some((ship) => ship.id === 1)).toBe(true);
    expect(service.colonies()[origin.id].stocks).toEqual(stocksBefore);
  });

  it('does not start or retry a route when launch gas is insufficient', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    const launchCost = ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].launchCostGas;
    service.restoreSave({
      ...source,
      colonies: source.colonies.map((colony) => colony.planetId === origin.id
        ? { ...colony, stocks: { ...colony.stocks, gas: launchCost - 1 } }
        : colony),
    });
    const stocksBefore = { ...service.colonies()[origin.id].stocks };
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 0, gas: 0, water: 0, food: 0 }], false)).toBeNull();
    expect(service.spaceships().flights ?? []).toHaveLength(0);
    expect(service.colonies()[origin.id].stocks).toEqual(stocksBefore);

    vi.advanceTimersByTime(60000);
    service.tick();
    expect(service.spaceships().flights ?? []).toHaveLength(0);
    expect(service.spaceships().ships.some((ship) => ship.id === 1)).toBe(true);
  });

  it('does not retry a cargo-deficient route after resources accumulate', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      colonies: source.colonies.map((colony) => colony.planetId === origin.id
        ? { ...colony, stocks: { ...colony.stocks, minerals: 2 } }
        : colony),
    });
    expect(service.createTradeRoute(origin.id, 1, [destination.id],
      [{ minerals: 10, gas: 0, water: 0, food: 0 }], false)).toBeNull();

    service.restoreSave({
      ...service.createSave(new Date('2030-01-01T00:00:00.000Z')),
      colonies: service.createSave(new Date('2030-01-01T00:00:00.000Z')).colonies.map((colony) =>
        colony.planetId === origin.id
          ? { ...colony, stocks: { ...colony.stocks, minerals: 100 } }
          : colony,
      ),
    });
    vi.advanceTimersByTime(60000);
    service.tick();
    expect(service.spaceships().flights ?? []).toHaveLength(0);
    expect(service.spaceships().ships.some((ship) => ship.id === 1)).toBe(true);
  });

  it('rejects trade for missing ships, ports, resources, gas, capacity, empty and invalid cargo', () => {
    const [destination, origin] = planets();
    service.restoreSave(tradeSave());
    service.setManualPaused(true);
    expect(service.tradeProblem(origin.id, destination.id, { minerals: 1, gas: 0, water: 0, food: 0 }))
      .toEqual({ code: 'paused' });
    service.setManualPaused(false);
    expect(service.tradeProblem(origin.id, destination.id, { minerals: -1, gas: 0, water: 0, food: 0 }))
      .toEqual({ code: 'invalid-cargo' });
    expect(service.tradeProblem('missing-origin', destination.id, { minerals: 1, gas: 0, water: 0, food: 0 }))
      .toEqual({ code: 'origin-colony-missing' });
    expect(service.tradeProblem(origin.id, 'missing-destination', { minerals: 1, gas: 0, water: 0, food: 0 }))
      .toEqual({ code: 'destination-colony-missing' });
    expect(service.tradeProblem(origin.id, destination.id, { minerals: 0, gas: 0, water: 0, food: 0 }))
      .toEqual({ code: 'empty-cargo' });
    expect(service.tradeProblem(origin.id, destination.id, { minerals: 121, gas: 0, water: 0, food: 0 }))
      .toEqual({ code: 'over-capacity', used: '121.00', capacity: 120 });
    expect(service.tradeProblem(origin.id, destination.id, { minerals: 241, gas: 0, water: 0, food: 0 }))
      .toEqual({ code: 'resources-insufficient' });
    expect(service.tradeProblem(origin.id, destination.id, { minerals: 0, gas: 120, water: 0, food: 0 }))
      .toEqual({ code: 'launch-gas-insufficient', requiredGas: 150 });
    expect(service.tradeProblem(origin.id, origin.id, { minerals: 1, gas: 0, water: 0, food: 0 }))
      .toEqual({ code: 'same-colony' });
    const noShip = tradeSave();
    service.restoreSave({
      ...noShip,
      spaceships: { ...noShip.spaceships, ships: [] },
    });
    expect(service.tradeProblem(origin.id, destination.id, { minerals: 1, gas: 0, water: 0, food: 0 }))
      .toEqual({ code: 'ship-missing' });
    const noOriginPort = tradeSave();
    service.restoreSave({
      ...noOriginPort,
      colonies: noOriginPort.colonies.map((colony) => colony.planetId === origin.id
        ? { ...colony, buildings: [] }
        : colony),
    });
    expect(service.tradeProblem(origin.id, destination.id, { minerals: 1, gas: 0, water: 0, food: 0 }))
      .toEqual({ code: 'origin-spaceport-missing' });
    const noDestinationPort = tradeSave();
    service.restoreSave({
      ...noDestinationPort,
      colonies: noDestinationPort.colonies.map((colony) => colony.planetId === destination.id
        ? { ...colony, buildings: [] }
        : colony),
    });
    expect(service.tradeProblem(origin.id, destination.id, { minerals: 1, gas: 0, water: 0, food: 0 }))
      .toEqual({ code: 'destination-spaceport-missing' });
  });

  it('delivers trade cargo once and returns the ship to the destination', () => {
    const [destination, origin] = planets();
    service.restoreSave(tradeSave());
    const cargo = { minerals: 20, gas: 10, water: 40, food: 40 };
    expect(service.startTrade(origin.id, destination.id, cargo)).toBeNull();
    const flight = service.spaceships().flights?.[0];
    if (!flight) throw new Error('Expected trade flight.');
    const savedBeforeArrival = service.createSave(new Date('2030-01-01T00:00:00.000Z'));
    service.restoreSave(savedBeforeArrival);
    vi.advanceTimersByTime(flight.arrivesAt - service.clock());
    service.tick();
    expect(service.colonies()[destination.id].stocks.minerals).toBeGreaterThanOrEqual(40);
    expect(service.colonies()[destination.id].stocks.gas).toBeGreaterThanOrEqual(30);
    expect(service.spaceships().ships).toContainEqual({
      id: 1,
      type: SpaceshipType.Cargo,
      colonyId: destination.id,
      builtAt: flight.arrivesAt,
    });
    expect(service.spaceships().flights ?? []).toHaveLength(0);
    vi.advanceTimersByTime(10000);
    service.tick();
    expect(service.colonies()[destination.id].stocks.minerals).toBeGreaterThanOrEqual(40);
    expect(service.colonies()[destination.id].stocks.gas).toBeGreaterThanOrEqual(30);
  });

  it('rejects a second active colonization flight to the same destination', () => {
    const [firstDestination, origin, secondDestination] = planets();
    service.restoreSave(colonizationSave([1, 2]));

    expect(service.startColonization(firstDestination.id)).toBeNull();
    expect(service.startColonization(firstDestination.id)).toEqual({ code: 'flight-already-destined' });
    expect(service.spaceships().flights).toHaveLength(1);
    expect(service.spaceships().ships).toHaveLength(1);

    expect(service.startColonization(secondDestination.id)).toBeNull();
    expect(service.spaceships().flights).toHaveLength(2);
    expect(service.spaceships().flights?.map((flight) => flight.destinationPlanetId))
      .toEqual([firstDestination.id, secondDestination.id]);
    expect(service.colonies()[origin.id].stocks.gas).toBe(0);
  });

  it('allows colonization flights to different destinations', () => {
    const [firstDestination, , secondDestination] = planets();
    service.restoreSave(colonizationSave([1, 2]));

    expect(service.startColonization(firstDestination.id)).toBeNull();
    expect(service.startColonization(secondDestination.id)).toBeNull();
    expect(service.spaceships().flights?.map((flight) => flight.destinationPlanetId))
      .toEqual([firstDestination.id, secondDestination.id]);
  });

  it('returns a colony ship when its destination becomes colonized during the flight', () => {
    const [destination, origin] = planets();
    service.restoreSave(colonizationSave());
    expect(service.startColonization(destination.id)).toBeNull();
    const outbound = service.spaceships().flights?.[0];
    if (!outbound) throw new Error('Expected a colonization flight.');

    service.openPlanet(destination);
    vi.advanceTimersByTime(outbound.arrivesAt - service.clock());
    service.tick();
    expect(service.spaceships().flights?.[0]).toMatchObject({
      id: outbound.id,
      recalling: true,
      recallStartProgress: 1,
    });
    expect(service.spaceships().ships).toHaveLength(0);

    const returning = service.spaceships().flights?.[0];
    if (!returning) throw new Error('Expected a return flight.');
    vi.advanceTimersByTime(returning.arrivesAt - service.clock());
    service.tick();
    expect(service.spaceships().ships).toContainEqual({
      id: outbound.id,
      type: 'colony',
      colonyId: origin.id,
      builtAt: returning.arrivesAt,
    });
    expect(service.spaceships().flights ?? []).toHaveLength(0);
  });

  it('does not discard a failed flight when the original colony no longer exists', () => {
    const [destination, origin] = planets();
    const source = colonizationSave();
    const save: GameSave = {
      ...source,
      colonies: source.colonies.map((colony) =>
        colony.planetId === origin.id ? { ...colony, planetId: destination.id } : colony,
      ),
      spaceships: {
        nextId: 2,
        ships: [],
        projects: [],
        flights: [{
          id: 1,
          type: SpaceshipType.Colony,
          mission: 'colonize',
          originPlanetId: origin.id,
          destinationPlanetId: destination.id,
          startedAt: 0,
          arrivesAt: source.gameTime,
          recalling: false,
        }],
      },
    };
    service.restoreSave(save);

    expect(() => service.tick()).toThrow('колония отправления отсутствует');
    expect(service.spaceships().flights).toHaveLength(1);
    expect(service.spaceships().ships).toHaveLength(0);
  });

  it('processes multiple arrivals at different destinations during the same tick', () => {
    const [firstDestination, , secondDestination] = planets();
    service.restoreSave(colonizationSave([1, 2]));
    expect(service.startColonization(firstDestination.id)).toBeNull();
    expect(service.startColonization(secondDestination.id)).toBeNull();
    const flights = service.spaceships().flights;
    if (!flights) throw new Error('Expected colonization flights.');
    const latestArrival = Math.max(...flights.map((flight) => flight.arrivesAt));

    vi.advanceTimersByTime(latestArrival - service.clock());
    service.tick();
    expect(service.colonies()[firstDestination.id]).toBeDefined();
    expect(service.colonies()[secondDestination.id]).toBeDefined();
    expect(service.spaceships().flights ?? []).toHaveLength(0);
  });

  it('starts and recalls a colony ship, then creates a colony with a main base', () => {
    const [destination, origin] = planets();
    service.restoreSave(colonizationSave());
    expect(service.colonizationProblem(destination.id)).toBeNull();
    expect(service.startColonization(destination.id)).toBeNull();
    expect(service.spaceships().ships).toHaveLength(0);
    expect(service.spaceships().flights).toHaveLength(1);
    expect(service.colonies()[destination.id]).toBeUndefined();
    expect(service.colonies()[origin.id].stocks.gas).toBe(60);

    const savedFlight = service.createSave(new Date('2030-01-01T00:00:00.000Z'));
    service.restoreSave(savedFlight);
    expect(service.spaceships().flights).toHaveLength(1);
    const flight = service.spaceships().flights![0];
    vi.advanceTimersByTime(Math.floor((flight.arrivesAt - flight.startedAt) * 0.4));
    service.tick();
    const progressAtRecall = (service.clock() - flight.startedAt) /
      (flight.arrivesAt - flight.startedAt);
    expect(progressAtRecall).toBeGreaterThan(0.3);
    expect(progressAtRecall).toBeLessThan(0.5);
    expect(service.recallFlight(flight.id)).toBeNull();
    const recalled = service.spaceships().flights![0];
    if (recalled.mission !== 'colonize') throw new Error('Expected a colonization flight.');
    expect(recalled.recalling).toBe(true);
    expect(recalled.originPlanetId).toBe(flight.originPlanetId);
    expect(recalled.destinationPlanetId).toBe(flight.destinationPlanetId);
    expect(recalled.recallStartProgress).toBeGreaterThan(0.3);
    vi.advanceTimersByTime(recalled.arrivesAt - service.clock() + 4000);
    expect(service.spaceships().ships.some((ship) =>
      ship.type === 'colony' && ship.colonyId === origin.id,
    )).toBe(true);
  });

  it('returns typed colonization problems for pause, occupied destination, missing ship, and launch gas', () => {
    const [destination] = planets();
    service.restoreSave(colonizationSave());
    service.setManualPaused(true);
    expect(service.colonizationProblem(destination.id)).toEqual({ code: 'paused' });
    service.setManualPaused(false);
    service.openPlanet(destination);
    expect(service.colonizationProblem(destination.id)).toEqual({ code: 'already-colonized' });

    const withShip = colonizationSave();
    const noShip: GameSave = {
      ...withShip,
      spaceships: { ...withShip.spaceships, ships: [] },
    };
    service.restoreSave(noShip);
    expect(service.startColonization(destination.id)).toEqual({ code: 'colony-ship-missing' });

    const lowGas: GameSave = { ...colonizationSave(), colonies: colonizationSave().colonies.map((colony) => ({
      ...colony, stocks: { ...colony.stocks, gas: 59 },
    })) };
    service.restoreSave(lowGas);
    expect(service.colonizationProblem(destination.id)).toEqual({ code: 'launch-gas-insufficient', cost: 60 });
  });

  it('distinguishes missing origin and destination planets in defensive colonization results', () => {
    const [destination] = planets();
    service.restoreSave(colonizationSave());
    vi.spyOn(service, 'colonizationProblem').mockImplementation(() => {
      const state = (service as unknown as { sessionState: { update(fn: (value: any) => any): void } }).sessionState;
      state.update((current) => ({ ...current, colonies: {} }));
      return null;
    });
    expect(service.startColonization(destination.id)).toEqual({ code: 'planet-missing', role: 'origin' });

    service.restoreSave(colonizationSave());
    vi.spyOn(service, 'colonizationProblem').mockImplementation(() => {
      const state = (service as unknown as { sessionState: { update(fn: (value: any) => any): void } }).sessionState;
      state.update((current) => ({ ...current, planets: current.planets.filter((planet: { id: string }) => planet.id !== destination.id) }));
      return null;
    });
    expect(service.startColonization(destination.id)).toEqual({ code: 'planet-missing', role: 'destination' });
  });

  it('returns typed recall problems for pause, missing flight, and trade flight', () => {
    service.restoreSave(colonizationSave());
    service.setManualPaused(true);
    expect(service.recallFlight(999)).toEqual({ code: 'paused' });
    service.setManualPaused(false);
    expect(service.recallFlight(999)).toEqual({ code: 'flight-missing' });
    const [destination, origin] = planets();
    service.restoreSave(tradeSave());
    expect(service.startTrade(origin.id, destination.id, { minerals: 1, gas: 0, water: 0, food: 0 })).toBeNull();
    const tradeFlight = service.spaceships().flights?.[0];
    if (!tradeFlight) throw new Error('Expected a trade flight.');
    expect(service.recallFlight(tradeFlight.id)).toEqual({ code: 'trade-recall-unsupported' });
  });

  it('recalls a ship shortly after departure and prevents a second recall', () => {
    const [destination, origin] = planets();
    service.restoreSave(colonizationSave());
    expect(service.startColonization(destination.id)).toBeNull();
    const outbound = service.spaceships().flights?.[0];
    if (!outbound) throw new Error('Expected a colonization flight.');

    vi.advanceTimersByTime(1000);
    expect(service.recallFlight(outbound.id)).toBeNull();
    expect(service.recallFlight(outbound.id)).toEqual({ code: 'already-recalling' });
    const recalled = service.spaceships().flights?.[0];
    if (!recalled) throw new Error('Expected a recalled flight.');
    if (recalled.mission !== 'colonize') throw new Error('Expected a colonization flight.');
    expect(recalled.recallStartProgress).toBeGreaterThan(0);
    expect(recalled.recallStartProgress).toBeLessThan(0.1);

    vi.advanceTimersByTime(recalled.arrivesAt - service.clock());
    service.tick();
    expect(service.colonies()[destination.id]).toBeUndefined();
    expect(service.spaceships().ships).toContainEqual({
      id: outbound.id,
      type: 'colony',
      colonyId: origin.id,
      builtAt: recalled.arrivesAt,
    });
  });

  it('rebuilds a credit reserve after spending the last credits on a base and free-maintenance power', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.restoreSave({ ...service.createSave(new Date()), credits: 200 });
    expect(service.build(planet, BuildingType.Base, 0)).toBeNull();
    expect(service.credits()).toBe(0);
    vi.advanceTimersByTime(4000);
    expect(service.credits()).toBe(0);
    expect(service.colonies()[planet.id].stocks.population).toBe(5);
    vi.advanceTimersByTime(200000);
    expect(service.credits()).toBe(100);
    expect(service.build(planet, BuildingType.Power, 1)).toBeNull();
    expect(service.credits()).toBe(0);
    vi.advanceTimersByTime(4000);
    expect(service.credits()).toBe(2);
    expect(service.finances()).toMatchObject({ income: 30, maintenance: 0, balance: 30 });
    expect(service.colonies()[planet.id].buildings[1].disabledByFinance).toBe(false);
  });

  it('builds and saves a research lab with a persistent 20-energy reservation', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    const colony = () => service.colonies()[planet.id];
    const lab = () => colony().buildings.find((building) => building.type === BuildingType.ResearchLab)!;
    const build = (type: BuildingType, tile: number, duration: number) => {
      expect(service.build(planet, type, tile)).toBeNull();
      vi.advanceTimersByTime(duration);
    };

    build(BuildingType.Base, 0, 4000);
    build(BuildingType.Power, 1, 4000);
    build(BuildingType.Housing, 2, 6000);
    expect(service.build(planet, BuildingType.ResearchLab, 4)).toBe(BuildError.Energy);
    vi.advanceTimersByTime(14000);
    build(BuildingType.Power, 3, 4000);

    const before = colony().stocks;
    const credits = service.credits();
    expect(service.build(planet, BuildingType.ResearchLab, 4)).toBeNull();
    expect(colony().stocks).toMatchObject({
      energy: before.energy - 20,
      minerals: before.minerals - 60,
      water: before.water - 20,
      gas: before.gas - 35,
    });
    expect(service.credits()).toBeCloseTo(credits - 280);
    expect(lab().status).toBe(BuildingStatus.Construction);

    vi.advanceTimersByTime(10000);
    expect(lab().status).toBe(BuildingStatus.Working);
    expect(colony().stocks.energy).toBe(before.energy - 20);

    service.restoreSave(JSON.stringify(service.createSave(new Date())));
    expect(lab()).toMatchObject({ tile: 4, completed: true, status: BuildingStatus.Working });
    expect(colony().stocks.energy).toBe(before.energy - 20);

    const station = colony().buildings.find((building) => building.tile === 3)!;
    expect(service.toggleBuilding(planet, station.id)).toBeNull();
    expect(lab().status).toBe(BuildingStatus.NoEnergy);
    expect(service.toggleBuilding(planet, station.id)).toBeNull();
    expect(lab().status).toBe(BuildingStatus.Working);
  });

  it('runs parallel research, joins across colonies, refunds one assignment, and applies the completed technology globally', () => {
    const known = planets().slice(0, 2);
    for (const planet of known) service.openPlanet(planet);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const seed = service.createSave(date);
    service.restoreSave({
      ...seed, gameTime: 10000, lastProductionTick: 10000, nextBuildingId: 13,
      colonies: seed.colonies.map((colony, index) => ({
        ...colony,
        stocks: { minerals: 500, water: 500, food: 500, gas: 500, population: 25 },
        buildings: [BuildingType.Base, BuildingType.Housing, BuildingType.Power, BuildingType.Power,
          BuildingType.ResearchLab, BuildingType.Water].map((type, tile) => ({
          ...completedColony(type).buildings[0], id: index * 6 + tile + 1, tile,
          startedAt: tile === 0 ? 0 : 4000, completesAt: tile === 0 ? 4000 : 10000,
          disabledByFinance: false,
        })),
      })),
    });
    const [first, second] = known;
    const stocks = (index: number) => service.colonies()[known[index].id].stocks;
    const waterStation = service.definition(BuildingType.Water);
    const originalYield = known.map((planet) => service.yieldFor(planet, waterStation));

    expect(service.startResearch('closed-farming', 5)).toEqual({ code: 'requirements-incomplete' });
    expect(service.startResearch('spaceport', 5)).toEqual({ code: 'requirements-incomplete' });
    expect(stocks(0).minerals).toBe(500);
    expect(service.startResearch('water-recycling', 5)).toBeNull();
    expect(stocks(0)).toMatchObject({ minerals: 480, water: 485, gas: 490 });
    expect(stocks(1)).toMatchObject({ minerals: 500, water: 500, gas: 500 });
    expect(service.startResearch('precision-mining', 11)).toBeNull();
    expect(service.research().projects.map((project) => project.technologyId)).toEqual([
      'water-recycling', 'precision-mining',
    ]);
    expect(service.startResearch('water-recycling', 11)).toEqual({ code: 'lab-busy' });
    expect(service.stopResearch(11)).toBeNull();
    expect(stocks(1)).toMatchObject({ minerals: 500, water: 500, gas: 500 });
    expect(service.startResearch('water-recycling', 11)).toBeNull();
    expect(estimateSeconds('water-recycling', service.research().projects[0], service.laboratories())).toBe(34);
    expect(service.demolitionProblem(first, 5)).toBe(DemolitionError.ResearchActive);

    vi.advanceTimersByTime(10000);
    expect(service.research().projects[0].progress).toBe(18000);
    service.setManualPaused(true);
    vi.advanceTimersByTime(20000);
    expect(service.research().projects[0].progress).toBe(18000);
    service.setManualPaused(false);
    const snapshot = service.createSave(date);
    service.restoreSave(JSON.stringify(snapshot));
    expect(service.research()).toEqual(snapshot.research);

    const before = stocks(1);
    expect(service.stopResearch(11)).toBeNull();
    expect(stocks(1).minerals - before.minerals).toBe(14);
    expect(stocks(1).water - before.water).toBeCloseTo(10.5);
    expect(stocks(1).gas - before.gas).toBe(7);
    expect(service.research().projects[0].labs.map((lab) => lab.labId)).toEqual([5]);

    vi.advanceTimersByTime(42000);
    expect(service.research()).toEqual({ completed: ['water-recycling'], projects: [] });
    expect(known.map((planet) => service.yieldFor(planet, waterStation))).toEqual(
      originalYield.map((value) => value * 1.2),
    );
    const terra = service.colonies()[second.id];
    expect(ColonySimulation.waterEconomy(terra).production).toBeCloseTo(
      waterStation.yieldFor(second) * 1.2 + 0.5, 1,
    );
    expect(service.startResearch('closed-farming', 5)).toBeNull();
  });

  it('pauses research without power and resumes at half speed with half the lab staff', () => {
    const initial = completedColony(BuildingType.Base, BuildingType.Power, BuildingType.ResearchLab);
    const colony = { ...initial, stocks: { ...initial.stocks, population: 14 } };
    const cost = { minerals: 20, water: 15, gas: 10 };
    const project = assignLab(EMPTY_RESEARCH, 'water-recycling', 2, cost, 0);
    const started = advanceResearch(project, [colony], 2000, 2000);
    expect(started.projects[0].progress).toBe(2000);

    const unpowered = {
      ...colony,
      buildings: colony.buildings.map((building) =>
        building.type === BuildingType.Power ? { ...building, enabled: false } : building),
    };
    expect(laboratories([unpowered])[0].status).toBe(BuildingStatus.NoEnergy);
    const paused = advanceResearch(started, [unpowered], 4000, 2000);
    expect(paused.projects[0].progress).toBe(2000);

    const halfStaffed = { ...colony, stocks: { ...colony.stocks, population: 10 } };
    const resumed = advanceResearch(paused, [halfStaffed], 6000, 2000);
    expect(resumed.projects[0].progress).toBe(3000);
  });

  it('adds local adjacency bonuses without backdating the same-project bonus to before a lab joined', () => {
    const initial = completedColony(BuildingType.Base, BuildingType.Power, BuildingType.Power,
      BuildingType.Power, BuildingType.ResearchLab, BuildingType.ResearchLab);
    const colony = { ...initial, stocks: { ...initial.stocks, population: 40 } };
    const labs = laboratories([colony]);
    const sum = (ids: number[]) => [...researchRate(labs, ids).values()].reduce((total, rate) => total + rate, 0);
    expect(sum([4])).toBeCloseTo(1.05);
    expect(sum([4, 5])).toBeCloseTo(2.07);
    const cost = { minerals: 20, water: 15, gas: 10 };
    const solo = assignLab(EMPTY_RESEARCH, 'water-recycling', 4, cost, 0);
    const joined = assignLab(solo, 'water-recycling', 5, cost, 1000);
    expect(advanceResearch(joined, [colony], 2000, 2000).projects[0].progress).toBeCloseTo(3120);
    const offline = {
      ...colony,
      buildings: colony.buildings.map((building) => building.id === 5 ? { ...building, enabled: false } : building),
    };
    expect(advanceResearch(joined, [offline], 2000, 2000).projects[0].progress).toBe(2000);
  });

  it('builds and saves ships, pauses without power, and refunds the unbuilt share on cancellation', () => {
    const planet = planets()[1];
    const date = new Date('2030-01-01T00:00:00.000Z');
    service.restoreSave(completedShipyardSave());
    const colony = () => service.colonies()[planet.id];
    const initial = colony().stocks;
    expect(service.shipyards().map((yard) => yard.neighbors.length)).toEqual([1, 1]);
    expect(service.startSpaceship(SpaceshipType.Cargo, planet.id)).toBeNull();
    expect(colony().stocks).toMatchObject({
      minerals: initial.minerals - ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].cost.minerals,
      water: initial.water - ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].cost.water,
      gas: initial.gas - ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].cost.gas,
    });
    expect(service.credits()).toBe(4600);
    const projectId = service.spaceships().projects[0].id;
    expect(service.demolitionProblem(planet, 7)).toBe(DemolitionError.ShipyardActive);

    vi.advanceTimersByTime(2000);
    expect(service.spaceships().projects[0].progress).toBe(2100);
    vi.advanceTimersByTime(43000);
    const beforePowerLoss = service.spaceships().projects[0].progress;
    const snapshot = service.createSave(date);
    service.restoreSave(JSON.stringify(snapshot));
    expect(service.spaceships().projects[0].progress).toBe(beforePowerLoss);

    for (const id of [2, 3, 4, 5, 6]) expect(service.toggleBuilding(planet, id)).toBeNull();
    vi.advanceTimersByTime(4000);
    expect(service.spaceships().projects[0].progress).toBe(beforePowerLoss);
    const project = service.spaceships().projects[0];
    const refund = refundFor(project);
    const stocksBeforeCancel = colony().stocks;
    const creditsBeforeCancel = service.credits();
    expect(service.cancelSpaceship(projectId)).toBeNull();
    expect(service.spaceships().projects).toHaveLength(0);
    expect(colony().stocks.minerals).toBeCloseTo(stocksBeforeCancel.minerals + refund.minerals);
    expect(colony().stocks.water).toBeCloseTo(stocksBeforeCancel.water + refund.water);
    expect(colony().stocks.gas).toBeCloseTo(stocksBeforeCancel.gas + refund.gas);
    expect(service.credits()).toBeCloseTo(creditsBeforeCancel + refund.credits);
    expect(service.demolitionProblem(planet, 7)).toBeNull();
  });

  it('completes a fully staffed cargo ship with its adjacent-shipyard production bonus', () => {
    const planet = planets()[1];
    service.restoreSave(completedShipyardSave());
    expect(service.startSpaceship(SpaceshipType.Cargo, planet.id)).toBeNull();
    vi.advanceTimersByTime(86000);
    expect(service.spaceships().projects).toHaveLength(0);
    expect(service.spaceships().ships).toMatchObject([
      { type: SpaceshipType.Cargo, colonyId: planet.id },
    ]);
  });

  it('scales ship production with the assigned workforce', () => {
    const planet = planets()[1];
    service.restoreSave(completedShipyardSave(36));
    expect(service.startSpaceship(SpaceshipType.Cargo, planet.id)).toBeNull();
    vi.advanceTimersByTime(2000);
    expect(service.spaceships().projects[0].progress).toBe(1000);
  });

  it('demonstrates a reachable local-resource dead end after cancelling first mines in every colony', () => {
    const known = planets();
    for (const planet of known) {
      service.openPlanet(planet);
      expect(service.build(planet, BuildingType.Base, 0)).toBeNull();
    }
    vi.advanceTimersByTime(4000);
    for (const planet of known) {
      for (let attempt = 0; attempt < 6; attempt++) {
        for (let step = 0; step < 40 && service.credits() < 120; step++) vi.advanceTimersByTime(2000);
        expect(service.build(planet, BuildingType.Minerals, 1)).toBeNull();
        const site = service.colonies()[planet.id].buildings[1];
        expect(service.demolish(planet, site.id)).toBeNull();
      }
    }
    expect(service.clock()).toBe(512000);
    expect(service.credits()).toBe(2);
    const journal = service.journal();
    expect(journal.filter((entry) => entry.kind === 'problem-started' && entry.issue.code === 'minerals-blocked')
      .map((entry) => entry.planetId)).toEqual(known.map((planet) => planet.id));
    vi.advanceTimersByTime(600000);
    expect(service.credits()).toBe(902);
    expect(service.journal()).toEqual(journal);
    for (const planet of known) {
      const colony = service.colonies()[planet.id];
      expect(colony.stocks.population).toBe(5);
      expect(colony.stocks.minerals).toBe(0);
      expect(colony.deposits.minerals).toBeGreaterThan(0);
      expect(colony.buildings).toHaveLength(1);
      expect(service.buildProblem(planet, BuildingType.Minerals)).toBe(BuildError.Minerals);
      expect(service.buildProblem(planet, BuildingType.Water)).toBe(BuildError.Minerals);
      expect(ColonyDiagnostics.inspectColony(colony).problems)
        .toContainEqual({ kind: 'bootstrap-blocked', resource: 'minerals' });
    }
    expect(service.finances()).toMatchObject({ income: 90, maintenance: 0, balance: 90 });
  });

  it.each([0, 2])('allows early expansion on planet %s with larger crews and limited initial population', (planetIndex) => {
    const planet = planets()[planetIndex];
    service.openPlanet(planet);
    const build = (type: BuildingType) => {
      const tile = service.colonies()[planet.id].buildings.length;
      for (let step = 0; step < 100 && service.buildProblem(planet, type) !== null; step++) {
        vi.advanceTimersByTime(2000);
      }
      expect(service.build(planet, type, tile)).toBeNull();
      vi.advanceTimersByTime(service.definition(type).buildTime * 1000);
    };
    for (const type of [
      BuildingType.Base, BuildingType.Power, BuildingType.Housing,
      BuildingType.Water, BuildingType.Minerals, BuildingType.Power, BuildingType.Farm,
    ]) {
      build(type);
    }
    for (let step = 0; step < 100 && service.colonies()[planet.id].stocks.population < 25; step++) {
      vi.advanceTimersByTime(2000);
    }
    expect(service.colonies()[planet.id].stocks.population).toBe(25);
    expect(service.colonies()[planet.id].deposits.minerals).toBeLessThan(planet.resourses.minerals * 1000);
    expect(service.finances()).toMatchObject({ income: 150, maintenance: 15, balance: 135 });
    const workforce = ColonyWorkforce.colonyWorkforce(service.colonies()[planet.id]);
    expect(workforce.employed).toBe(25);
    const farm = service.colonies()[planet.id].buildings.find((building) => building.type === BuildingType.Farm)!;
    expect(workforce.staffing(farm)).toBeCloseTo(4 / 6);
  });

  it('demonstrates water and gas bootstrap deadlock despite available credits and mineral deposits', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(6000);
    vi.advanceTimersByTime(218000);
    expect(service.colonies()[planet.id].stocks.water).toBe(21);
    for (let attempt = 0; attempt < 12; attempt++) {
      expect(service.build(planet, BuildingType.Power, 2)).toBeNull();
      expect(service.demolish(planet, service.colonies()[planet.id].buildings[2].id)).toBeNull();
    }
    expect(service.colonies()[planet.id].stocks.gas).toBe(0);
    vi.advanceTimersByTime(62000);
    const colony = service.colonies()[planet.id];
    expect(colony.stocks.water).toBe(0);
    expect(colony.stocks.minerals).toBeGreaterThan(35);
    expect(colony.stocks.population).toBe(5);
    expect(service.buildProblem(planet, BuildingType.Water)).toBe(BuildError.Gas);
    expect(service.buildProblem(planet, BuildingType.Gas)).toBe(BuildError.Water);
    service.toggleBuilding(planet, 2);
    const journal = service.journal();
    expect(journal).toContainEqual(
      expect.objectContaining({ planetId: planet.id, kind: 'problem-started', issue: { code: 'water-blocked' } }),
    );
    vi.advanceTimersByTime(600000);
    expect(service.journal()).toEqual(journal);
    expect(service.colonies()[planet.id].stocks.water).toBe(0);
    expect(service.colonies()[planet.id].stocks.gas).toBe(0);
    expect(service.credits()).toBeGreaterThan(120);
    expect(service.buildProblem(planet, BuildingType.Water)).toBe(BuildError.Gas);
    expect(service.buildProblem(planet, BuildingType.Gas)).toBe(BuildError.Water);
    expect(ColonyDiagnostics.inspectColony(service.colonies()[planet.id]).problems)
      .toContainEqual({ kind: 'bootstrap-blocked', resource: 'water' });
  });

  it.each(['ares-2', 'terra-3', 'boreya-4'])(
    'replays the same stage 3 supply crisis and recovery on %s across callbacks, pauses and saves',
    (planetId) => {
      const planet = planets().find((body) => body.id === planetId)!;
      const date = new Date('2030-01-01T00:00:00.000Z');
      const types = [
        BuildingType.Base, BuildingType.Power, BuildingType.Water, BuildingType.Water,
        BuildingType.Water, BuildingType.Farm, BuildingType.Housing, BuildingType.Minerals,
      ];
      const supply = (type: BuildingType) => type === BuildingType.Water || type === BuildingType.Farm;
      const seed: GameSave = {
        ...service.createSave(date),
        gameTime: 11000, lastProductionTick: 10000, nextBuildingId: 9,
        colonies: [{
          planetId, taxRate: TaxRate.Normal, growthHalfStep: false,
          satisfaction: { ...NEUTRAL_SATISFACTION, current: 70 },
          stocks: { population: 25, water: 0, food: 0, minerals: 150, gas: 120 },
          deposits: { minerals: 1000, gas: 1000 },
          buildings: types.map((type, index) => ({
            id: index + 1, tile: index, type,
            startedAt: index === 0 ? 0 : 4000, completesAt: index === 0 ? 4000 : 10000,
            completed: true, enabled: !supply(type), disabledByFinance: false,
            workerPriority: WorkerPriority.Normal,
          })),
        }],
      };
      const colony = () => service.colonies()[planetId];
      const problems = () => ColonyDiagnostics.inspectColony(colony()).problems;
      const prepareRecovery = () => {
        expect(colony().stocks.population).toBe(24);
        expect(colony().satisfaction).toMatchObject({ waterShortage: 1, foodShortage: 1 });
        for (const building of colony().buildings.filter(({ type }) => supply(type))) {
          expect(service.setWorkerPriority(planet, building.id, WorkerPriority.High)).toBeNull();
          expect(service.toggleBuilding(planet, building.id)).toBeNull();
        }
        expect(problems()).toContainEqual({
          kind: 'understaffed', buildingId: 8, buildingType: BuildingType.Minerals,
          assigned: 3, required: 6,
        });
        expect(service.setTaxRate(planet, TaxRate.High)).toBeNull();
        expect(service.finances().incomeCentsPerStep).toBe(600);
      };

      service.restoreSave(seed);
      expect(problems()).toEqual(expect.arrayContaining([
        { kind: 'supply-shortage', resource: 'water' }, { kind: 'supply-shortage', resource: 'food' },
      ]));
      service.setManualPaused(true);
      const paused = service.createSave(date);
      delayCallbacks(60000);
      expect(service.createSave(date)).toEqual(paused);
      service.setManualPaused(false);
      vi.advanceTimersByTime(1000);
      service.tick();
      prepareRecovery();
      vi.advanceTimersByTime(1000);
      const partial = service.createSave(date);
      expect(partial.gameTime - partial.lastProductionTick).toBe(1000);
      vi.advanceTimersByTime(8500);
      const uninterrupted = service.createSave(date);
      expect(colony().stocks.population).toBe(25);
      expect(colony().satisfaction).toMatchObject({ waterShortage: 0, foodShortage: 0 });
      expect(uninterrupted.journal).toEqual(expect.arrayContaining([
        expect.objectContaining({ planetId, kind: 'problem-resolved', issue: { code: 'water-shortage' } }),
        expect.objectContaining({ planetId, kind: 'problem-resolved', issue: { code: 'food-shortage' } }),
      ]));

      service.setSystemPaused(true);
      delayCallbacks(24 * 60 * 60 * 1000);
      service.restoreSave(JSON.stringify(partial));
      expect(service.createSave(date)).toEqual(partial);
      service.setSystemPaused(false);
      vi.advanceTimersByTime(8500);
      expect(service.createSave(date)).toEqual(uninterrupted);

      service.restoreSave(seed);
      delayCallbacks(1000);
      service.tick();
      prepareRecovery();
      delayCallbacks(9500);
      expect(service.createSave(date)).toEqual(uninterrupted);
    },
  );

  it.each([0, 1, 2])('verifies that the proposed bootstrap resources permit normal paid construction on planet %s', (planetIndex) => {
    const planet = planets()[planetIndex];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const source = service.createSave(new Date());
    service.restoreSave({
      ...source, credits: 210, creditRemainder: 0,
      colonies: source.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, minerals: 55, water: 0, food: 0, gas: 5 },
      })),
    });
    expect(service.build(planet, BuildingType.Water, 1)).toBeNull();
    vi.advanceTimersByTime(4000);
    for (let step = 0; step < 10 && service.colonies()[planet.id].stocks.water < 10; step++) {
      vi.advanceTimersByTime(2000);
    }
    expect(service.build(planet, BuildingType.Minerals, 2)).toBeNull();
    expect(service.colonies()[planet.id].stocks.minerals).toBe(0);
    expect(service.colonies()[planet.id].stocks.gas).toBe(0);
    vi.advanceTimersByTime(6000);
    vi.advanceTimersByTime(10000);
    expect(service.colonies()[planet.id].stocks.minerals).toBeGreaterThan(0);
    expect(service.colonies()[planet.id].stocks.population).toBe(5);
    expect(service.finances()).toMatchObject({ income: 30, maintenance: 15, balance: 15 });
  });

  it.each([6000, 7000])('continues v3 saved at %s ms with fractional credits exactly as uninterrupted play', (savedTime) => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const source = service.createSave(date);
    service.restoreSave({
      ...source, credits: 10, creditRemainder: 73,
      colonies: source.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, population: 3 },
      })),
    });
    vi.advanceTimersByTime(savedTime - 4000);
    const saved = service.createSave(date);
    expect(saved).toMatchObject({
      version: 11, credits: 11, creditRemainder: 33,
      lastProductionTick: 6000, gameTime: savedTime,
    });
    expect(saved).not.toHaveProperty('finances');
    expect(saved).not.toHaveProperty('colonyFinances');
    expect(saved.colonies[0]).not.toHaveProperty('income');
    expect(saved.colonies[0].buildings[0]).not.toHaveProperty('maintenancePerMinute');
    const remaining = 14000 - savedTime;
    vi.advanceTimersByTime(remaining);
    const uninterrupted = service.createSave(date);
    expect(uninterrupted).toMatchObject({ credits: 15, creditRemainder: 13 });
    service.setSystemPaused(true);
    delayCallbacks(86400000);
    service.restoreSave(JSON.stringify(saved));
    expect(service.createSave(date)).toEqual(saved);
    service.restoreSave(saved);
    expect(service.createSave(date)).toEqual(saved);
    service.setSystemPaused(false);
    vi.advanceTimersByTime(remaining);
    expect(service.createSave(date)).toEqual(uninterrupted);
  });

  it('starts base taxes on the next step, charges construction once and combines unopened colonies', () => {
    const [first, second] = planets();
    service.openPlanet(first);
    service.openPlanet(second);
    service.build(first, BuildingType.Base, 0);
    service.build(second, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    expect(service.credits()).toBe(1600);
    expect(service.finances()).toMatchObject({ income: 60, maintenance: 0, balance: 60 });
    vi.advanceTimersByTime(60000);
    expect(service.credits()).toBe(1660);
    expect(service.colonyFinances().map((colony) => colony.balance)).toEqual([30, 30]);
    service.tick();
    service.tick();
    expect(service.credits()).toBe(1660);
  });

  it('replays taxes with growth per step and preserves exact cents across a partial-step save', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Power, 1);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Water, 2);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Farm, 3);
    vi.advanceTimersByTime(6000);
    service.build(planet, BuildingType.Housing, 4);
    vi.advanceTimersByTime(8000);
    expect(service.build(planet, BuildingType.Minerals, 5)).toBeNull();
    vi.advanceTimersByTime(6000);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const start = { ...service.createSave(date), credits: 0, creditRemainder: 0 };
    service.restoreSave(start);
    vi.advanceTimersByTime(7000);
    const partial = service.createSave(date);
    expect(partial.credits).toBe(4);
    expect(partial.creditRemainder).toBe(50);
    expect(partial.gameTime - partial.lastProductionTick).toBe(1000);
    vi.advanceTimersByTime(33000);
    const regular = service.createSave(date);
    expect(service.colonies()[planet.id].stocks.population).toBe(25);
    expect(service.credits()).toBe(62.8);
    expect(service.finances()).toMatchObject({ income: 150, maintenance: 15, balance: 135 });
    service.restoreSave(start);
    delayCallbacks(40000);
    service.tick();
    expect(service.createSave(date)).toEqual(regular);
    service.restoreSave(partial);
    delayCallbacks(86400000);
    service.restoreSave(partial);
    delayCallbacks(33000);
    service.tick();
    expect(service.createSave(date)).toEqual(regular);
    vi.advanceTimersByTime(32000);
    expect(service.credits()).toBe(134.8);
  });

  it('uses the population before each starvation step rather than the final population for delayed taxes', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const saved = service.createSave(date);
    const starving = {
      ...saved, credits: 0,
      colonies: saved.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, water: 0, food: 0, population: 8 },
      })),
    };
    service.restoreSave(starving);
    vi.advanceTimersByTime(6000);
    const regular = service.createSave(date);
    expect(service.credits()).toBe(4.2);
    expect(service.colonies()[planet.id].stocks.population).toBe(5);
    service.restoreSave(starving);
    delayCallbacks(6000);
    service.tick();
    expect(service.createSave(date)).toEqual(regular);
  });

  it('disables unaffordable mines before production and preserves their financial reason on load', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    service.build(planet, BuildingType.Gas, 2);
    vi.advanceTimersByTime(6000);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const saved = service.createSave(date);
    service.restoreSave({
      ...saved, credits: 0, creditRemainder: 0,
      colonies: saved.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, population: 1 },
      })),
    });
    const minerals = service.colonies()[planet.id].stocks.minerals;
    expect(service.finances()).toMatchObject({ income: 6, maintenance: 30, balance: -24 });
    vi.advanceTimersByTime(2000);
    expect(service.credits()).toBe(0.2);
    expect(service.maintenanceShortfall()).toBe(0);
    expect(service.colonies()[planet.id].stocks.minerals).toBe(minerals);
    expect(service.colonies()[planet.id].buildings.slice(1).every((building) =>
      !building.enabled && building.disabledByFinance &&
      building.status === BuildingStatus.FinanciallyDisabled,
    )).toBe(true);
    const accrued = service.createSave(date);
    service.restoreSave(JSON.stringify(accrued));
    expect(service.credits()).toBe(0.2);
    service.toggleBuilding(planet, 2);
    service.toggleBuilding(planet, 3);
    vi.advanceTimersByTime(2000);
    expect(service.maintenanceShortfall()).toBe(0);
    expect(service.credits()).toBe(0.1);
  });

  it.each(['manual', 'hidden', 'system'])('never accrues finances during %s pause', (reason) => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(7000);
    const stop = (paused: boolean) => {
      if (reason === 'manual') service.setManualPaused(paused);
      else if (reason === 'system') service.setSystemPaused(paused);
      else {
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(paused ? 'hidden' : 'visible');
        document.dispatchEvent(new Event('visibilitychange'));
      }
    };
    stop(true);
    const saved = service.createSave(new Date());
    delayCallbacks(86400000);
    stop(false);
    expect(service.createSave(new Date())).toMatchObject({
      credits: saved.credits, creditRemainder: saved.creditRemainder, gameTime: saved.gameTime,
    });
    vi.advanceTimersByTime(1000);
    service.tick();
    expect(service.credits()).toBe(saved.credits + saved.creditRemainder / 100 + 0.5);
  });

  it.each(['toggle', 'demolish'])('settles past maintenance before %s without retroactive or future charges', (command) => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(6000);
    const date = new Date('2030-01-01T00:00:00.000Z');
    service.restoreSave({ ...service.createSave(date), credits: 10, creditRemainder: 73 });
    delayCallbacks(2000);
    expect(command === 'toggle' ? service.toggleBuilding(planet, 2) : service.demolish(planet, 2)).toBeNull();
    expect(service.credits()).toBe(11.23);
    delayCallbacks(4000);
    service.tick();
    expect(service.credits()).toBe(13.23);
  });

  it('preserves a manual disable intent when the pending step disables that mine financially', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(6000);
    const source = service.createSave(new Date());
    service.restoreSave({
      ...source, credits: 0, creditRemainder: 0,
      colonies: source.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, population: 1 },
      })),
    });
    delayCallbacks(2000);
    expect(service.toggleBuilding(planet, 2)).toBeNull();
    expect(service.colonies()[planet.id].buildings[1]).toMatchObject({
      enabled: false, disabledByFinance: false, status: BuildingStatus.Disabled,
    });
    expect(service.credits()).toBe(0.2);
  });

  it('replays shared-budget shutdowns chronologically and resumes a partial save regardless of colony order', () => {
    const date = new Date('2030-01-01T00:00:00.000Z');
    const source: GameSave = {
      ...service.createSave(date), gameTime: 10000, lastProductionTick: 10000,
      credits: 0, creditRemainder: 20, nextBuildingId: 12,
      colonies: planets().slice(0, 2).map((planet, index) => ({
        planetId: planet.id,
        satisfaction: NEUTRAL_SATISFACTION,
        taxRate: TaxRate.Normal, growthHalfStep: false,
        stocks: { minerals: 100, water: 100, food: 100, gas: 100, population: 1 },
        deposits: { minerals: 1000, gas: 1000 },
        buildings: [BuildingType.Base, index === 0 ? BuildingType.Minerals : BuildingType.Gas]
          .map((type, buildingIndex) => ({
            id: (index === 0 ? 1 : 10) + buildingIndex, type, tile: buildingIndex,
            startedAt: type === BuildingType.Base ? 0 : 4000,
            completesAt: type === BuildingType.Base ? 4000 : 10000,
            completed: true, enabled: true, disabledByFinance: false,
            workerPriority: WorkerPriority.Normal,
          })),
      })),
    };
    const normalize = (save: GameSave) => ({
      ...save, colonies: [...save.colonies].sort((a, b) => a.planetId.localeCompare(b.planetId)),
    });
    service.restoreSave(source);
    vi.advanceTimersByTime(2500);
    const partial = service.createSave(date);
    expect(partial).toMatchObject({ credits: 0, creditRemainder: 10, gameTime: 12500, lastProductionTick: 12000 });
    expect(partial.colonies[1].buildings[1].disabledByFinance).toBe(true);
    expect(partial.journal.filter((entry) =>
      entry.planetId === partial.colonies[1].planetId &&
      (entry.kind === 'financial-shutdown' ||
        (entry.kind === 'problem-started' && entry.issue.code === 'disabled')),
    )).toEqual([{
      kind: 'financial-shutdown', planetId: partial.colonies[1].planetId,
      gameTime: 12000, buildingId: 11, buildingType: BuildingType.Gas,
    }]);
    vi.advanceTimersByTime(7500);
    const regular = service.createSave(date);
    expect(service.credits()).toBe(3.7);
    service.restoreSave({ ...source, colonies: [...source.colonies].reverse() });
    delayCallbacks(10000);
    service.tick();
    expect(normalize(service.createSave(date))).toEqual(normalize(regular));
    delayCallbacks(86400000);
    service.restoreSave(JSON.stringify({ ...partial, colonies: [...partial.colonies].reverse() }));
    expect(normalize(service.createSave(date))).toEqual(normalize(partial));
    delayCallbacks(7500);
    service.tick();
    expect(normalize(service.createSave(date))).toEqual(normalize(regular));
    expect(service.colonies()[source.colonies[1].planetId].buildings[1]).toMatchObject({
      enabled: false, disabledByFinance: true, status: BuildingStatus.FinanciallyDisabled,
    });
  });

  it('keeps freezing separate from recalculating staffing-derived energy and statuses', () => {
    const initial = completedColony(BuildingType.Base, BuildingType.Power, BuildingType.Water);
    const source: Colony = {
      ...initial,
      stocks: { ...initial.stocks, energy: 999 },
      buildings: initial.buildings.map((building) => ({
        ...building,
        status: BuildingStatus.NoWorkers,
      })),
    };
    const frozen = ColonySimulation.freezeColony(source);
    expect(frozen).toEqual(source);
    expect(frozen.stocks.energy).toBe(999);
    expect(frozen.buildings[1].status).toBe(BuildingStatus.NoWorkers);

    const recalculated = ColonySimulation.recalculateColonyWorkforce(frozen);
    expect(recalculated.stocks.energy).toBeCloseTo(10 + 16 * 5 / 6 - 5);
    expect(recalculated.buildings.map((building) => building.status)).toEqual([
      BuildingStatus.Working, BuildingStatus.Working, BuildingStatus.NoWorkers,
    ]);
    expect(frozen).toEqual(source);
  });

  it('keeps taxes and idle maintenance exact over 24 hours, matching delayed steps and preserving the partial phase', () => {
    const [first, second] = planets();
    for (const planet of [first, second]) {
      service.openPlanet(planet);
      service.build(planet, BuildingType.Base, 0);
    }
    vi.advanceTimersByTime(4000);
    service.build(first, BuildingType.Minerals, 1);
    service.build(second, BuildingType.Minerals, 1);
    service.build(second, BuildingType.Gas, 2);
    vi.advanceTimersByTime(7000);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const saved = service.createSave(date);
    const source: GameSave = {
      ...saved, credits: 10, creditRemainder: 73,
      colonies: saved.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, water: 0, food: 0 },
      })),
    };
    service.restoreSave(source);
    expect(service.finances()).toMatchObject({ income: 60, maintenance: 45, balance: 15 });
    vi.advanceTimersByTime(86400000);
    const regular = service.createSave(date);
    expect(regular).toMatchObject({
      credits: 21610, creditRemainder: 73, maintenanceShortfall: 0,
      gameTime: 86411000, lastProductionTick: 86410000,
    });
    expect(regular.colonies.map((colony) => colony.stocks.population)).toEqual([5, 5]);
    expect(regular.colonies.flatMap((colony) => colony.buildings).every((building) => building.enabled)).toBe(true);
    service.restoreSave(JSON.stringify(source));
    delayCallbacks(86400000);
    service.tick();
    expect(service.createSave(date)).toEqual(regular);
    service.tick();
    expect(service.createSave(date)).toEqual(regular);
  }, 30000);

  it('starts at zero and shares monotonic time across colonies regardless of calendar changes', () => {
    expect(service.clock()).toBe(0);
    const [first, second] = planets();
    service.openPlanet(first);
    vi.advanceTimersByTime(1000);
    vi.setSystemTime(new Date('2040-01-01'));
    service.openPlanet(second);
    expect(service.clock()).toBe(1000);
    vi.setSystemTime(new Date('2000-01-01'));
    service.build(first, BuildingType.Base, 0);
    service.build(second, BuildingType.Base, 0);
    for (const colony of Object.values(service.colonies())) {
      expect(colony.buildings[0]).toMatchObject({ startedAt: 1000, completesAt: 5000 });
    }
    service.openPlanet(first);
    expect(service.clock()).toBe(1000);
    vi.advanceTimersByTime(5000);
    expect(service.clock()).toBe(6000);
    expect(Object.values(service.colonies()).every((colony) => colony.buildings[0].completed)).toBe(
      true,
    );
  });

  it('starts under a system stop and discards all time before startup finishes', () => {
    TestBed.resetTestingModule();
    service = TestBed.inject(GameSessionService);
    expect(service.systemPaused()).toBe(true);
    vi.advanceTimersByTime(60000);
    service.setManualPaused(true);
    service.setManualPaused(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(service.clock()).toBe(0);
    expect(service.colonies()).toEqual({});
    service.setSystemPaused(false);
    vi.advanceTimersByTime(1500);
    service.tick();
    expect(service.createSave(new Date())).toMatchObject({
      gameTime: 1500,
      lastProductionTick: 0,
    });
  });

  it.each([false, true])('resets the entire session while preserving system stop %s', (stopped) => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    service.setManualPaused(true);
    service.restoreSave({
      ...service.createSave(new Date()),
      creditRemainder: 73,
      maintenanceShortfall: 125,
    });
    service.setSystemPaused(stopped);
    const oldPlanets = service.planets();
    const oldColonies = service.colonies();
    delayCallbacks(60000);
    service.resetSession();
    expect(service.systemPaused()).toBe(stopped);
    expect(service.planets()).not.toBe(oldPlanets);
    expect(service.colonies()).not.toBe(oldColonies);
    expect(Object.isFrozen(service.planets()[1].resourses)).toBe(true);
    expect(service.createSave(new Date())).toMatchObject({
      credits: 2000,
      creditRemainder: 0,
      maintenanceShortfall: 0,
      colonies: [],
      gameTime: 0,
      lastProductionTick: 0,
      nextBuildingId: 1,
      manualPaused: false,
    });
    expect(oldColonies[planet.id].buildings).toHaveLength(2);
    service.setSystemPaused(false);
    service.openPlanet(service.planets()[1]);
    service.build(service.planets()[1], BuildingType.Base, 0);
    expect(service.colonies()[planet.id].buildings[0].id).toBe(1);
    delayCallbacks(1500);
    service.tick();
    expect(service.clock()).toBe(1500);
    expect(service.colonies()[planet.id].buildings[0].completed).toBe(false);
  });

  it('does not produce or move construction deadlines when the calendar changes', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(6000);
    service.build(planet, BuildingType.Power, 2);
    const snapshot = service.colonies()[planet.id];
    const time = service.clock();
    for (const date of ['2040-01-01', '2000-01-01']) {
      vi.setSystemTime(new Date(date));
      service.tick();
      expect(service.clock()).toBe(time);
      expect(service.colonies()[planet.id]).toBe(snapshot);
    }
    vi.advanceTimersByTime(1999);
    service.tick();
    expect(service.colonies()[planet.id]).toBe(snapshot);
    vi.advanceTimersByTime(1);
    const next = service.colonies()[planet.id];
    expect(next.stocks.minerals).toBe(snapshot.stocks.minerals + 9.2);
    expect(next.deposits.minerals).toBe(snapshot.deposits.minerals - 9.2);
    expect(next.buildings[2]).toMatchObject({
      startedAt: time,
      completesAt: time + 4000,
      completed: false,
    });
    vi.advanceTimersByTime(2000);
    expect(service.colonies()[planet.id].buildings[2].completed).toBe(true);
  });

  it('completes unaligned construction only at a production boundary, without early output', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    vi.advanceTimersByTime(1000);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(3999);
    service.tick();
    expect(service.colonies()[planet.id].buildings[0].completed).toBe(false);
    vi.advanceTimersByTime(1);
    service.tick();
    expect(service.clock()).toBe(5000);
    expect(service.colonies()[planet.id].buildings[0].completed).toBe(false);
    vi.advanceTimersByTime(1000);
    const completed = service.colonies()[planet.id];
    expect(completed.buildings[0].completed).toBe(true);
    expect(completed.stocks.water).toBe(140);
    vi.advanceTimersByTime(2000);
    expect(service.colonies()[planet.id].stocks.water).toBe(140);
    expect(service.colonies()[planet.id].stocks.population).toBe(5);
  });

  it.each([0, 1000])(
    'starts extraction one production step after completion with placement offset %s ms',
    (offset) => {
      const planet = planets()[1];
      service.openPlanet(planet);
      service.build(planet, BuildingType.Base, 0);
      vi.advanceTimersByTime(4000 + offset);
      expect(service.build(planet, BuildingType.Minerals, 1)).toBeNull();
      const initial = service.colonies()[planet.id];
      const startedAt = 4000 + offset;
      const completesAt = startedAt + 6000;
      expect(initial.buildings[1]).toMatchObject({ startedAt, completesAt, completed: false });

      vi.advanceTimersByTime(5999);
      service.tick();
      expect(service.colonies()[planet.id].buildings[1].completed).toBe(false);
      expect(service.colonies()[planet.id].stocks.minerals).toBe(initial.stocks.minerals);
      vi.advanceTimersByTime(1);
      service.tick();
      expect(service.colonies()[planet.id].buildings[1].completed).toBe(offset === 0);

      const completionStep = Math.ceil(completesAt / 2000) * 2000;
      vi.advanceTimersByTime(completionStep - completesAt);
      service.tick();
      const completed = service.colonies()[planet.id];
      expect(completed.buildings[1].completed).toBe(true);
      expect(completed.stocks.minerals).toBe(initial.stocks.minerals);
      expect(completed.deposits.minerals).toBe(initial.deposits.minerals);
      vi.advanceTimersByTime(1999);
      service.tick();
      expect(service.colonies()[planet.id]).toBe(completed);
      vi.advanceTimersByTime(1);
      const produced = service.colonies()[planet.id];
      expect(produced.stocks.minerals).toBe(initial.stocks.minerals + 9.2);
      expect(produced.deposits.minerals).toBe(initial.deposits.minerals - 9.2);
      service.tick();
      expect(service.colonies()[planet.id]).toBe(produced);
    },
  );

  it('freezes manual pause without losing a partial step or catching up paused time', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(1000);
    service.setManualPaused(true);
    const snapshot = service.colonies();
    expect(service.clock()).toBe(1000);
    vi.advanceTimersByTime(60000);
    service.openPlanet(planet);
    service.tick();
    expect(service.clock()).toBe(1000);
    expect(service.colonies()).toBe(snapshot);
    service.setManualPaused(false);
    vi.advanceTimersByTime(999);
    service.tick();
    expect(service.clock()).toBe(1999);
    expect(service.colonies()[planet.id]).toBe(snapshot[planet.id]);
    vi.advanceTimersByTime(1);
    service.tick();
    expect(service.clock()).toBe(2000);
    expect(service.colonies()[planet.id]).not.toBe(snapshot[planet.id]);
    service.tick();
    expect(service.clock()).toBe(2000);
  });

  it('accounts for active time before system stop and never replays time stopped without callbacks', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(6000);
    service.build(planet, BuildingType.Power, 2);
    const before = service.colonies()[planet.id];
    delayCallbacks(3000);
    service.setSystemPaused(true);
    expect(service.clock()).toBe(13000);
    const stopped = service.colonies()[planet.id];
    expect(stopped.stocks.minerals).toBe(before.stocks.minerals + 9.2);
    expect(stopped.buildings[2].completed).toBe(false);
    const credits = service.credits();
    vi.advanceTimersByTime(60000);
    expect(service.clock()).toBe(13000);
    expect(service.colonies()[planet.id]).toBe(stopped);
    delayCallbacks(60000);
    service.setSystemPaused(false);
    expect(service.clock()).toBe(13000);
    expect(service.colonies()[planet.id]).toBe(stopped);
    expect(service.credits()).toBe(credits);
    vi.advanceTimersByTime(999);
    service.tick();
    expect(service.colonies()[planet.id]).toBe(stopped);
    vi.advanceTimersByTime(1);
    service.tick();
    const resumed = service.colonies()[planet.id];
    expect(service.clock()).toBe(14000);
    expect(resumed.buildings[2].completed).toBe(true);
    expect(resumed.stocks.minerals).toBeCloseTo(stopped.stocks.minerals + 9.2);
    service.tick();
    expect(service.colonies()[planet.id]).toBe(resumed);
  });

  it.each(['manual', 'hidden', 'system'])(
    'keeps all pause reasons independent until the last %s reason is cleared',
    (last) => {
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      const setPaused = (reason: string, paused: boolean) => {
        if (reason === 'manual') service.setManualPaused(paused);
        else if (reason === 'system') service.setSystemPaused(paused);
        else {
          visibility.mockReturnValue(paused ? 'hidden' : 'visible');
          document.dispatchEvent(new Event('visibilitychange'));
        }
      };
      const reasons = ['manual', 'hidden', 'system'];
      delayCallbacks(1000);
      for (const reason of reasons) setPaused(reason, true);
      expect(service.clock()).toBe(1000);
      expect(service.manualPaused()).toBe(true);
      expect(service.tabHidden()).toBe(true);
      expect(service.systemPaused()).toBe(true);
      for (const reason of reasons.filter((reason) => reason !== last)) {
        delayCallbacks(60000);
        setPaused(reason, false);
        expect(service.paused()).toBe(true);
        expect(service.clock()).toBe(1000);
      }
      delayCallbacks(60000);
      setPaused(last, false);
      expect(service.paused()).toBe(false);
      expect(service.clock()).toBe(1000);
      vi.advanceTimersByTime(1000);
      service.tick();
      expect(service.clock()).toBe(2000);
    },
  );

  it.each([false, true])('excludes hidden time and preserves manual pause: %s', (manual) => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    vi.advanceTimersByTime(1000);
    service.setManualPaused(manual);
    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(service.paused()).toBe(true);
    expect(service.tabHidden()).toBe(true);
    vi.advanceTimersByTime(60000);
    document.dispatchEvent(new Event('visibilitychange'));
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(service.paused()).toBe(manual);
    expect(service.manualPaused()).toBe(manual);
    expect(service.clock()).toBe(1000);
    service.setManualPaused(false);
    vi.advanceTimersByTime(1000);
    service.tick();
    expect(service.clock()).toBe(2000);
  });

  it('starts frozen in a hidden tab and cannot resume manually until it becomes visible', () => {
    TestBed.resetTestingModule();
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    service = TestBed.inject(GameSessionService);
    service.setSystemPaused(false);
    vi.advanceTimersByTime(60000);
    service.setManualPaused(true);
    service.setManualPaused(false);
    expect(service.clock()).toBe(0);
    expect(service.paused()).toBe(true);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(2000);
    expect(service.clock()).toBe(2000);
  });

  it.each(['manual', 'hidden', 'system'])(
    'rejects all building mutations during %s pause without side effects',
    (reason) => {
      const planet = planets()[1];
      service.openPlanet(planet);
      service.build(planet, BuildingType.Base, 0);
      vi.advanceTimersByTime(4000);
      service.build(planet, BuildingType.Minerals, 1);
      service.build(planet, BuildingType.Gas, 2);
      vi.advanceTimersByTime(6000);
      const [base, mine, gas] = service.colonies()[planet.id].buildings;
      service.toggleBuilding(planet, gas.id);
      service.build(planet, BuildingType.Power, 3);
      const construction = service.colonies()[planet.id].buildings[3];
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
      if (reason === 'manual') service.setManualPaused(true);
      else if (reason === 'system') service.setSystemPaused(true);
      else {
        visibility.mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
      }
      const snapshot = service.colonies();
      const credits = service.credits();
      expect(service.buildProblem(planet, BuildingType.Housing)).toBe(BuildError.Paused);
      expect(service.build(planet, BuildingType.Housing, 4)).toBe(BuildError.Paused);
      expect(service.demolitionProblem(planet, mine.id)).toBe(DemolitionError.Paused);
      for (const building of [base, mine, construction]) {
        expect(service.demolish(planet, building.id)).toBe(DemolitionError.Paused);
      }
      for (const building of [mine, gas]) {
        expect(service.toggleBuilding(planet, building.id)).toBe(BuildingOperationError.Paused);
      }
      expect(service.colonies()).toBe(snapshot);
      expect(service.credits()).toBe(credits);
      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      service.setManualPaused(false);
      service.setSystemPaused(false);
      expect(service.build(planet, BuildingType.Power, 4)).toBeNull();
      expect(service.colonies()[planet.id].buildings[4].id).toBe(construction.id + 1);
    },
  );

  it('keeps stocks per stable planet id and credits shared, even after renaming', () => {
    const [first, second] = planets();
    service.openPlanet(first);
    service.build(first, BuildingType.Base, 0);
    service.openPlanet({ ...second, name: first.name });
    expect(service.colonies()[second.id].stocks.minerals).toBe(240);
    expect(service.credits()).toBe(1800);
    service.openPlanet({ ...first, name: 'Renamed' });
    expect(Object.keys(service.colonies())).toHaveLength(2);
    expect(service.colonies()[first.id].buildings).toHaveLength(1);
    expect(service.colonies()[first.id].stocks.minerals).toBe(180);
  });

  it('rejects duplicate bases and invalid or occupied tiles without charging', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    expect(service.build(planet, BuildingType.Power, 0)).toBe('base-required');
    expect(service.build(planet, BuildingType.Base, -1)).toBe('invalid-tile');
    expect(service.build(planet, BuildingType.Base, 81)).toBe('invalid-tile');
    expect(service.build(planet, BuildingType.Base, 0.5)).toBe('invalid-tile');
    expect(service.build(planet, BuildingType.Base, 0)).toBeNull();
    expect(service.build(planet, BuildingType.Base, 1)).toBe('base-exists');
    vi.advanceTimersByTime(4000);
    expect(service.build(planet, BuildingType.Power, 0)).toBe('occupied');
    expect(service.credits()).toBe(1800);
    expect(
      service.colonies()[planet.id].buildings.filter((building) => building.completed),
    ).toHaveLength(1);
  });

  it('produces with available workers every two seconds without consuming reserved energy', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    service.build(planet, BuildingType.Gas, 2);
    vi.advanceTimersByTime(6000);
    const before = service.colonies()[planet.id];
    expect(before.stocks.population).toBe(5);
    expect(before.stocks.energy).toBe(0);
    vi.advanceTimersByTime(1999);
    expect(service.colonies()[planet.id]).toBe(before);
    vi.advanceTimersByTime(1);
    const after = service.colonies()[planet.id];
    expect(after.stocks.minerals).toBe(before.stocks.minerals + 9.2);
    expect(after.stocks.gas).toBe(before.stocks.gas);
    expect(after.stocks.population).toBe(5);
    expect(after.deposits.minerals).toBe(before.deposits.minerals - 9.2);
    expect(after.deposits.gas).toBe(before.deposits.gas);
    expect(after.stocks.energy).toBe(0);
    vi.advanceTimersByTime(6000);
    expect(service.colonies()[planet.id].stocks.minerals).toBeCloseTo(after.stocks.minerals + 27.8);
    expect(service.colonies()[planet.id].stocks.gas).toBe(after.stocks.gas);
    expect(service.colonies()[planet.id].stocks.energy).toBe(0);
  });

  it('checks unaffordable construction through pure rules', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    const colony = service.colonies()[planet.id];
    expect(BuildingRules.buildProblem(colony, 0, BuildingCatalogue.BUILDINGS_BY_TYPE[BuildingType.Base])).toBe('credits');
    expect(
      BuildingRules.buildProblem(
        { ...colony, stocks: { ...colony.stocks, minerals: 0 } },
        2000,
        BuildingCatalogue.BUILDINGS_BY_TYPE[BuildingType.Base],
      ),
    ).toBe('minerals');
    expect(service.colonies()[planet.id]).toBe(colony);
  });

  it('caps extraction at remaining deposits and stops when depleted', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    service.build(planet, BuildingType.Gas, 2);
    vi.advanceTimersByTime(6000);
    const snapshot = service.colonies()[planet.id];
    const depleted = ColonySimulation.advanceColony(
      {
        ...snapshot,
        stocks: { ...snapshot.stocks, population: 12, populationCapacity: 12 },
        deposits: { minerals: 3, gas: 2 },
      },
      service.clock(),
    );
    expect(depleted.stocks.minerals).toBe(snapshot.stocks.minerals + 3);
    expect(depleted.stocks.gas).toBe(snapshot.stocks.gas + 2);
    expect(depleted.deposits).toEqual({ minerals: 0, gas: 0 });
    expect(ColonySimulation.advanceColony(depleted, service.clock()).buildings[1].status).toBe('depleted');
    expect(service.colonies()[planet.id]).toBe(snapshot);
  });

  it.each([
    { index: 0, power: 25, water: 1 },
    { index: 1, power: 16, water: 12 },
    { index: 2, power: 10, water: 8 },
  ])('scales stations by orbit and water abundance on planet $index', ({ index, power, water }) => {
    const planet = planets()[index];
    expect(service.yieldFor(planet, service.definition(BuildingType.Water))).toBe(water);
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    expect(service.colonies()[planet.id].stocks.energy).toBe(10);
    service.build(planet, BuildingType.Water, 1);
    service.build(planet, BuildingType.Power, 2);
    vi.advanceTimersByTime(3999);
    expect(service.colonies()[planet.id].stocks.energy).toBe(5);
    vi.advanceTimersByTime(1);
    const before = service.colonies()[planet.id].stocks;
    expect(before.energy).toBeCloseTo(5 + power / 3);
    vi.advanceTimersByTime(2000);
    expect(service.colonies()[planet.id].stocks.water).toBe(before.water + water);
    expect(service.colonies()[planet.id].stocks.energy).toBeCloseTo(5 + power / 3);
    vi.advanceTimersByTime(20000);
    expect(service.colonies()[planet.id].stocks.energy).toBeCloseTo(5 + power / 3);
    const [base, waterStation, powerStation] = service.colonies()[planet.id].buildings;
    expect(service.demolish(planet, waterStation.id)).toBeNull();
    expect(service.demolish(planet, powerStation.id)).toBeNull();
    expect(service.colonies()[planet.id].stocks.energy).toBe(10);
    expect(service.colonies()[planet.id].buildings).toEqual([base]);
  });

  it.each([0, 1, 2])('checks demolition against actual solar capacity on planet %s', (index) => {
    const planet = planets()[index];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Power, 1);
    vi.advanceTimersByTime(4000);
    const powerId = service.colonies()[planet.id].buildings[1].id;
    service.build(planet, BuildingType.Housing, 2);
    expect(service.demolitionProblem(planet, powerId)).toBeNull();
    service.build(planet, BuildingType.Water, 3);
    expect(service.demolish(planet, powerId)).toBe(DemolitionError.Energy);
    const waterId = service.colonies()[planet.id].buildings[3].id;
    expect(service.demolish(planet, waterId)).toBeNull();
    expect(service.demolish(planet, powerId)).toBeNull();
    expect(service.colonies()[planet.id].stocks.energy).toBe(0);
  });

  it.each([0, -1, NaN, Infinity])('rejects invalid solar distance %s', (distanceFromSun) => {
    const planet = { ...planets()[1], distanceFromSun };
    expect(() => service.definition(BuildingType.Power).energyGainFor(planet)).toThrow(RangeError);
  });

  it('matches regular and delayed simulation including completions', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    const initial = service.colonies()[planet.id];
    const start = service.clock();
    let expected = initial;
    for (let step = 1; step <= 12; step++) expected = ColonySimulation.advanceColony(expected, start + step * 2000);
    delayCallbacks(24000);
    service.tick();
    expect(service.colonies()[planet.id]).toEqual(expected);
    expect(expected.stocks.population).toBe(5);
    expect(expected.stocks.energy).toBe(10);
    service.tick();
    expect(service.colonies()[planet.id]).toEqual(expected);
    delayCallbacks(1000);
    service.tick();
    expect(service.colonies()[planet.id]).toEqual(expected);
  });

  it('catches up before placement without producing retroactively', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const before = service.colonies()[planet.id];
    const definition = service.definition(BuildingType.Minerals);
    delayCallbacks(20000);
    expect(service.build(planet, BuildingType.Minerals, 1)).toBeNull();
    const minerals = before.stocks.minerals - definition.costMinerals;
    expect(service.clock()).toBe(24000);
    expect(service.colonies()[planet.id].stocks.minerals).toBe(minerals);
    expect(service.colonies()[planet.id].buildings[1]).toMatchObject({
      startedAt: 24000,
      completesAt: 30000,
      completed: false,
    });
    delayCallbacks(6000);
    service.tick();
    expect(service.colonies()[planet.id].buildings[1].completed).toBe(true);
    expect(service.colonies()[planet.id].stocks.minerals).toBe(minerals);
    delayCallbacks(2000);
    service.tick();
    const produced = service.colonies()[planet.id];
    expect(produced.stocks.minerals).toBe(minerals + 9.4);
    service.tick();
    expect(service.colonies()[planet.id]).toBe(produced);
    vi.advanceTimersByTime(2000);
    expect(service.colonies()[planet.id].stocks.minerals).toBe(minerals + 18.8);
  });

  it('shares finite deposits by placement id independently of array order', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    service.build(planet, BuildingType.Minerals, 2);
    vi.advanceTimersByTime(6000);
    const snapshot = service.colonies()[planet.id];
    const results = [snapshot.buildings, [...snapshot.buildings].reverse()].map((buildings) =>
      ColonySimulation.advanceColony(
        {
          ...snapshot,
          stocks: { ...snapshot.stocks, population: 12, populationCapacity: 12 },
          buildings,
          deposits: { minerals: 15, gas: 0 },
        },
        service.clock(),
      ),
    );
    expect(results[0].stocks).toEqual(results[1].stocks);
    expect(results[0].stocks.energy).toBe(0);
    expect(results[0].stocks.minerals).toBe(snapshot.stocks.minerals + 15);
    expect(results[0].deposits.minerals).toBe(0);
  });

  it('reserves energy immediately and rejects overbooking without charging resources', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    expect(service.colonies()[planet.id].stocks.energy).toBe(10);
    expect(service.build(planet, BuildingType.Water, 1)).toBeNull();
    expect(service.colonies()[planet.id].stocks.energy).toBe(5);
    expect(service.build(planet, BuildingType.Minerals, 2)).toBeNull();
    const snapshot = service.colonies()[planet.id];
    const credits = service.credits();
    expect(snapshot.stocks.energy).toBe(0);
    expect(service.build(planet, BuildingType.Gas, 3)).toBe('energy');
    expect(service.colonies()[planet.id]).toBe(snapshot);
    expect(service.credits()).toBe(credits);
    expect(service.build(planet, BuildingType.Power, 3)).toBeNull();
    expect(service.build(planet, BuildingType.Gas, 4)).toBe('energy');
    vi.advanceTimersByTime(4000);
    expect(service.colonies()[planet.id].stocks.energy).toBeCloseTo(16 / 3);
    expect(service.build(planet, BuildingType.Gas, 4)).toBeNull();
    expect(service.colonies()[planet.id].stocks.energy).toBeCloseTo(16 / 3 - 5);
  });

  it('grows population only up to completed housing capacity and resumes with more housing', () => {
    const initial = completedColony(BuildingType.Base, BuildingType.Housing);
    let colony: Colony = {
      ...initial,
      stocks: { ...initial.stocks, water: 1000, food: 1000, populationCapacity: 5 },
      buildings: initial.buildings.map((building) =>
        building.type === BuildingType.Housing
          ? {
              ...building,
              completed: false,
              status: BuildingStatus.Construction,
              completesAt: 6000,
            }
          : building,
      ),
    };
    colony = ColonySimulation.advanceColony(colony, 4000);
    expect(colony.stocks.populationCapacity).toBe(5);
    colony = ColonySimulation.advanceColony(colony, 6000);
    expect(colony.stocks.population).toBe(5);
    expect(colony.stocks.populationCapacity).toBe(25);
    colony = ColonySimulation.advanceColony(colony, 8000);
    expect(colony.stocks.population).toBe(6);
    for (let now = 10000; now <= 80000; now += 2000) colony = ColonySimulation.advanceColony(colony, now);
    expect(colony.stocks.population).toBe(25);
    colony = {
      ...colony,
      buildings: [
        ...colony.buildings,
        { ...initial.buildings[1], id: 2, tile: 2, completed: false, completesAt: 86000 },
      ],
    };
    colony = ColonySimulation.advanceColony(colony, 86000);
    expect(colony.stocks.population).toBe(25);
    expect(colony.stocks.populationCapacity).toBe(47);
    for (let now = 88000; now <= 140000; now += 2000) colony = ColonySimulation.advanceColony(colony, now);
    expect(colony.stocks.population).toBe(47);
  });

  it('supplies residents before mines, loses a resident on shortage, and resumes when supplied', () => {
    const initial = completedColony(BuildingType.Base, BuildingType.Minerals, BuildingType.Gas);
    initial.stocks.water = 0;
    initial.stocks.population = 6;
    expect(ColonySimulation.waterEconomy(initial).balance).toBe(-1.1);
    expect(ColonySimulation.waterEconomy(initial).populationSupplied).toBe(false);
    const starved = ColonySimulation.advanceColony(initial, 0);
    expect(starved.stocks.water).toBe(0);
    expect(starved.stocks.population).toBe(5);
    expect(starved.stocks.minerals).toBe(initial.stocks.minerals);
    expect(starved.stocks.gas).toBe(initial.stocks.gas);
    expect(starved.buildings.slice(1).map((building) => building.status)).toEqual([
      BuildingStatus.NoWater,
      BuildingStatus.NoWorkers,
    ]);
    expect(ColonySimulation.waterEconomy(starved).balance).toBe(-1);
    expect(ColonySimulation.waterEconomy(starved).populationSupplied).toBe(true);
    const supplied = ColonySimulation.advanceColony({ ...starved, stocks: { ...starved.stocks, water: 2 } }, 2000);
    expect(supplied.stocks.water).toBe(1);
    expect(supplied.stocks.population).toBe(6);
    expect(supplied.stocks.minerals).toBe(initial.stocks.minerals + 9.2);
    expect(supplied.stocks.gas).toBe(initial.stocks.gas);
    expect(supplied.buildings[1].status).toBe(BuildingStatus.Working);
    expect(supplied.buildings[2].status).toBe(BuildingStatus.NoWorkers);
    expect(initial.stocks.water).toBe(0);
  });

  it('does not partially charge a stalled mine and allocates scarce water by placement id', () => {
    const initial = completedColony(BuildingType.Base, BuildingType.Minerals, BuildingType.Gas);
    initial.stocks.population = 12;
    initial.stocks.water = 1.9;
    const results = [initial.buildings, [...initial.buildings].reverse()].map((buildings) =>
      ColonySimulation.advanceColony({ ...initial, buildings }, 0),
    );
    expect(results[0].stocks).toEqual(results[1].stocks);
    expect(results[0].stocks.water).toBe(0.2);
    expect(results[0].stocks.minerals).toBe(initial.stocks.minerals + 11);
    expect(results[0].stocks.gas).toBe(initial.stocks.gas);
    expect(results[0].deposits.gas).toBe(initial.deposits.gas);
    expect(results[0].buildings[2].status).toBe(BuildingStatus.NoWater);
  });

  it('runs water stations before all consumers and excludes depleted and unfinished mines from demand', () => {
    const initial = {
      ...completedColony(
        BuildingType.Base,
        BuildingType.Minerals,
        BuildingType.Gas,
        BuildingType.Water,
        BuildingType.Power,
      ),
      deposits: { minerals: 3, gas: 1000 },
    };
    initial.stocks.water = 0;
    initial.stocks.population = 21;
    const result = ColonySimulation.advanceColony(initial, 0);
    expect(result.stocks.water).toBe(8.4);
    expect(result.stocks.population).toBe(22);
    expect(result.stocks.minerals).toBe(initial.stocks.minerals + 3);
    expect(result.stocks.gas).toBe(initial.stocks.gas + 5);
    const next = ColonySimulation.advanceColony(result, 2000);
    expect(next.stocks.water).toBe(17.7);
    expect(next.buildings[1].status).toBe(BuildingStatus.Depleted);
    const unfinished = {
      ...initial,
      buildings: initial.buildings.map((building) =>
        building.type === BuildingType.Gas ? { ...building, completed: false } : building,
      ),
      deposits: { minerals: 0, gas: initial.deposits.gas },
    };
    expect(ColonySimulation.waterEconomy(unfinished).balance).toBe(10.4);
    expect(ColonySimulation.waterEconomy(unfinished).populationSupplied).toBe(true);
  });

  it('keeps fractional consumption exact and replays starvation after delayed callbacks', () => {
    const initial = completedColony(BuildingType.Base);
    let expected: Colony = {
      ...initial,
      stocks: { ...initial.stocks, water: 1, population: 6, populationCapacity: 6 },
    };
    for (let step = 0; step < 10; step++) expected = ColonySimulation.advanceColony(expected, step * 2000);
    expect(expected.stocks.water).toBe(0);
    expect(ColonySimulation.advanceColony(expected, 20000).stocks.population).toBe(5);
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Housing, 1);
    const start = service.clock();
    let delayed = service.colonies()[planet.id];
    for (let step = 1; step <= 120; step++) delayed = ColonySimulation.advanceColony(delayed, start + step * 2000);
    delayCallbacks(240000);
    service.tick();
    expect(service.colonies()[planet.id]).toEqual(delayed);
    expect(delayed.stocks.food).toBe(0);
    expect(delayed.stocks.population).toBe(5);
    expect(delayed.stocks.water).toBeGreaterThanOrEqual(0);
  });

  it('charges farm construction separately and starts fixed food production on the next tick', () => {
    const [dry, wet] = planets();
    expect(service.yieldFor(dry, service.definition(BuildingType.Farm))).toBe(4);
    expect(service.yieldFor(wet, service.definition(BuildingType.Farm))).toBe(4);
    service.openPlanet(wet);
    service.build(wet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const initial = service.colonies()[wet.id].stocks;
    expect(service.build(wet, BuildingType.Farm, 1)).toBeNull();
    expect(service.colonies()[wet.id].stocks.food).toBe(initial.food);
    expect(service.colonies()[wet.id].stocks.water).toBe(initial.water - 10);
    expect(service.colonies()[wet.id].stocks.energy).toBe(5);
    vi.advanceTimersByTime(6000);
    const completed = service.colonies()[wet.id];
    expect(completed.stocks.food).toBe(initial.food);
    vi.advanceTimersByTime(2000);
    const producing = service.colonies()[wet.id];
    expect(producing.stocks.food).toBe(completed.stocks.food + 3.3);
    expect(producing.stocks.water).toBe(completed.stocks.water - 1);
    expect(producing.stocks.population).toBe(5);
  });

  it('gradually starves to a sustainable population without oscillation, then resumes growth with more food', () => {
    const initial = completedColony(
      BuildingType.Base,
      BuildingType.Water,
      BuildingType.Farm,
      BuildingType.Power,
    );
    let colony: Colony = {
      ...initial,
      stocks: { ...initial.stocks, food: 0, population: 30, populationCapacity: 50 },
    };
    for (let step = 1; step <= 5; step++) {
      colony = ColonySimulation.advanceColony(colony, step * 2000);
      expect(colony.stocks.population).toBe(30 - step);
      expect(colony.stocks.food).toBe(0);
    }
    for (let step = 6; step <= 30; step++) colony = ColonySimulation.advanceColony(colony, step * 2000);
    expect(colony.stocks.population).toBe(25);
    expect(colony.stocks.food).toBe(0);
    expect(ColonySimulation.foodEconomy(colony).balance).toBe(0);
    colony = ColonySimulation.advanceColony(
      { ...colony, buildings: [...colony.buildings, { ...initial.buildings[2], id: 4, tile: 4 }] },
      62000,
    );
    expect(colony.stocks.population).toBe(26);
    expect(colony.stocks.food).toBe(4);
    expect(initial.stocks.food).toBe(100);
  });

  it.each([
    { food: 0.9, population: 9, remaining: 0 },
    { food: 1, population: 10, remaining: 0 },
    { food: 1.2, population: 11, remaining: 0.2 },
  ])('handles the exact food boundary with $food food', ({ food, population, remaining }) => {
    const initial = completedColony(BuildingType.Base);
    const result = ColonySimulation.advanceColony(
      { ...initial, stocks: { ...initial.stocks, food, population: 10 } },
      0,
    );
    expect(result.stocks.population).toBe(population);
    expect(result.stocks.food).toBe(remaining);
  });

  it('accounts for water shortages in food output and prioritizes farms over mines', () => {
    const initial = completedColony(BuildingType.Base, BuildingType.Minerals, BuildingType.Farm);
    initial.stocks.population = 12;
    const dry = { ...initial, stocks: { ...initial.stocks, water: 1, food: 0 } };
    expect(ColonySimulation.foodEconomy(dry)).toEqual({ production: 1, consumption: 2.4, balance: -1.4 });
    const starved = ColonySimulation.advanceColony(dry, 0);
    expect(starved.stocks.population).toBe(11);
    expect(starved.buildings[2].status).toBe(BuildingStatus.NoWater);
    const supplied = { ...initial, stocks: { ...initial.stocks, water: 2, food: 0 } };
    const results = [supplied.buildings, [...supplied.buildings].reverse()].map((buildings) =>
      ColonySimulation.advanceColony({ ...supplied, buildings }, 0),
    );
    expect(results[0].stocks).toEqual(results[1].stocks);
    expect(results[0].stocks.food).toBe(2.6);
    expect(results[0].stocks.water).toBe(0.3);
    expect(results[0].stocks.minerals).toBe(initial.stocks.minerals);
    expect(results[0].buildings[1].status).toBe(BuildingStatus.NoWater);
    expect(results[0].buildings[2].status).toBe(BuildingStatus.Working);
    expect(ColonySimulation.waterEconomy(supplied).balance).toBe(-2.7);
  });

  it('allows housing construction during famine, without food charges or population growth', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Power, 1);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Housing, 2);
    vi.advanceTimersByTime(220000);
    expect(service.colonies()[planet.id].stocks.food).toBe(0);
    expect(service.colonies()[planet.id].stocks.population).toBe(5);
    expect(service.build(planet, BuildingType.Housing, 3)).toBeNull();
    vi.advanceTimersByTime(6000);
    expect(service.colonies()[planet.id].stocks.populationCapacity).toBe(47);
    expect(service.colonies()[planet.id].stocks.population).toBe(5);
    expect(service.colonies()[planet.id].stocks.food).toBe(0);
  });

  it.each([0, 1, 2])(
    'keeps five residents alive indefinitely on planet %s with only the base',
    (index) => {
      const planet = planets()[index];
      service.openPlanet(planet);
      service.build(planet, BuildingType.Base, 0);
      const unfinished = service.colonies()[planet.id];
      expect(ColonySimulation.waterEconomy(unfinished).production).toBe(0);
      expect(ColonySimulation.foodEconomy(unfinished).production).toBe(0);
      vi.advanceTimersByTime(4000);
      const completed = service.colonies()[planet.id];
      expect(completed.stocks.water).toBe(140);
      expect(completed.stocks.food).toBe(100);
      vi.advanceTimersByTime(3600000);
      const colony = service.colonies()[planet.id];
      expect(colony.stocks).toEqual(completed.stocks);
      expect(ColonySimulation.waterEconomy(colony)).toEqual({
        production: 0.5,
        consumption: 0.5,
        balance: 0,
        populationSupplied: true,
      });
      expect(ColonySimulation.foodEconomy(colony)).toEqual({ production: 1, consumption: 1, balance: 0 });
      const empty = { ...colony, stocks: { ...colony.stocks, water: 0, food: 0 } };
      const next = ColonySimulation.advanceColony(empty, service.clock());
      expect(next.stocks.population).toBe(5);
      expect(next.stocks.water).toBe(0);
      expect(next.stocks.food).toBe(0);
    },
  );

  it('protects the base and rejects missing buildings and colonies', () => {
    const planet = planets()[1];
    expect(service.demolish(planet, 1)).toBe(DemolitionError.ColonyMissing);
    service.openPlanet(planet);
    expect(service.demolish(planet, 1)).toBe(DemolitionError.BuildingMissing);
    service.build(planet, BuildingType.Base, 0);
    const id = service.colonies()[planet.id].buildings[0].id;
    expect(service.demolish(planet, id)).toBe(DemolitionError.BaseProtected);
    vi.advanceTimersByTime(4000);
    expect(service.demolish(planet, id)).toBe(DemolitionError.BaseProtected);
  });

  it('blocks demolition of a route origin when it is the only completed spaceport', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      spaceships: {
        ...source.spaceships,
        nextRouteId: 2,
        routes: [{
          id: 1,
          spaceshipId: 1,
          originPlanetId: origin.id,
          stops: [destination.id],
          cargoByLeg: [{ minerals: 1, gas: 0, water: 0, food: 0 }],
          cyclic: false,
          paused: false,
        }],
      },
    });
    expect(service.demolitionProblem(origin, 20)).toBe(DemolitionError.TradeRouteActive);
    expect(service.demolish(origin, 20)).toBe(DemolitionError.TradeRouteActive);
  });

  it('blocks demolition of an intermediate route stop with only one completed spaceport', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      spaceships: {
        ...source.spaceships,
        nextRouteId: 2,
        routes: [{
          id: 1,
          spaceshipId: 1,
          originPlanetId: origin.id,
          stops: [destination.id],
          cargoByLeg: [{ minerals: 1, gas: 0, water: 0, food: 0 }],
          cyclic: false,
          paused: false,
        }],
      },
    });
    expect(service.demolitionProblem(destination, 120)).toBe(DemolitionError.TradeRouteActive);
  });

  it('allows demolition of one route spaceport when another completed spaceport remains', () => {
    const [destination, origin] = planets();
    const source = tradeSave();
    service.restoreSave({
      ...source,
      nextBuildingId: 122,
      colonies: source.colonies.map((colony) => colony.planetId === origin.id
        ? {
          ...colony,
          buildings: [
            ...colony.buildings,
            {
              id: 21,
              type: BuildingType.Spaceport,
              tile: 21,
              startedAt: 4000,
              completesAt: 12000,
              completed: true,
              enabled: true,
              workerPriority: WorkerPriority.Normal,
              disabledByFinance: false,
            },
          ],
        }
        : colony),
      spaceships: {
        ...source.spaceships,
        nextRouteId: 2,
        routes: [{
          id: 1,
          spaceshipId: 1,
          originPlanetId: origin.id,
          stops: [destination.id],
          cargoByLeg: [{ minerals: 1, gas: 0, water: 0, food: 0 }],
          cyclic: false,
          paused: false,
        }],
      },
    });
    expect(service.demolitionProblem(origin, 20)).toBeNull();
  });

  it('allows demolition of a spaceport in a colony unused by routes', () => {
    const planet = planets()[2];
    const source = tradeSave();
    service.restoreSave({
      ...source,
      nextBuildingId: 322,
      colonies: [
        ...source.colonies,
        {
          ...source.colonies[0],
          planetId: planet.id,
          buildings: source.colonies[0].buildings.map((building) => ({
            ...building,
            id: building.id + 300,
          })),
        },
      ],
    });
    const colony = service.colonies()[planet.id];
    const spaceport = colony?.buildings.find((building) =>
      building.type === BuildingType.Spaceport && building.completed,
    );
    if (!spaceport) throw new Error('Expected unused colony spaceport.');
    expect(service.demolitionProblem(planet, spaceport.id)).toBeNull();
  });

  it('cancels construction, releases reserved energy without refunds, and allows rebuilding', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Housing, 1);
    const before = service.colonies()[planet.id];
    const credits = service.credits();
    const site = before.buildings[1];
    expect(service.demolish(planet, site.id)).toBeNull();
    const after = service.colonies()[planet.id];
    expect(after.stocks).toEqual({ ...before.stocks, energy: before.stocks.energy + 10 });
    expect(after.buildings.map((building) => building.tile)).toEqual([0]);
    expect(service.credits()).toBe(credits);
    expect(Object.isFrozen(after.stocks)).toBe(true);
    expect(before.buildings).toHaveLength(2);
    vi.advanceTimersByTime(6000);
    expect(service.colonies()[planet.id].stocks.populationCapacity).toBe(5);
    expect(service.build(planet, BuildingType.Power, 1)).toBeNull();
    expect(service.colonies()[planet.id].buildings[1].id).toBeGreaterThan(site.id);
    expect(service.demolish(planet, service.colonies()[planet.id].buildings[1].id)).toBeNull();
    expect(service.colonies()[planet.id].stocks.energy).toBe(10);
  });

  it('blocks demolition of needed power and removes completed production without retroactive losses', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Power, 1);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Housing, 2);
    service.build(planet, BuildingType.Minerals, 3);
    service.build(planet, BuildingType.Water, 4);
    vi.advanceTimersByTime(6000);
    const powerId = service.colonies()[planet.id].buildings[1].id;
    expect(service.demolitionProblem(planet, powerId)).toBe(DemolitionError.Energy);
    const snapshot = service.colonies()[planet.id];
    expect(service.demolish(planet, powerId)).toBe(DemolitionError.Energy);
    expect(service.colonies()[planet.id]).toBe(snapshot);
    const mineId = snapshot.buildings[3].id;
    delayCallbacks(2000);
    expect(service.demolish(planet, mineId)).toBeNull();
    expect(service.colonies()[planet.id].stocks.minerals).toBe(snapshot.stocks.minerals);
    const minerals = service.colonies()[planet.id].stocks.minerals;
    vi.advanceTimersByTime(2000);
    expect(service.colonies()[planet.id].stocks.minerals).toBe(minerals);
    const housingId = service
      .colonies()
      [planet.id].buildings.find((b) => b.type === BuildingType.Housing)!.id;
    expect(service.demolish(planet, housingId)).toBeNull();
    expect(service.demolish(planet, powerId)).toBeNull();
    expect(service.colonies()[planet.id].stocks.energy).toBe(5);
  });

  it('reduces excess population gradually after housing demolition, without double deaths during famine', () => {
    const initial = completedColony(
      BuildingType.Base,
      BuildingType.Housing,
      BuildingType.Water,
      BuildingType.Farm,
    );
    const stocks = { ...initial.stocks, energy: 0, population: 10, water: 0, food: 0 };
    BuildingCatalogue.BUILDINGS_BY_TYPE[BuildingType.Housing].demolish(stocks, true);
    expect(stocks.populationCapacity).toBe(5);
    expect(stocks.population).toBe(10);
    let colony: Colony = {
      ...initial,
      stocks,
      buildings: initial.buildings.filter((b) => b.type !== BuildingType.Housing),
    };
    for (let step = 1; step <= 5; step++) {
      colony = ColonySimulation.advanceColony(colony, step * 2000);
      expect(colony.stocks.population).toBe(10 - step);
    }
    expect(ColonySimulation.advanceColony(colony, 12000).stocks.population).toBe(5);
    const hungry = {
      ...colony,
      stocks: { ...colony.stocks, population: 10, food: 0, water: 0 },
      buildings: colony.buildings.filter((b) => b.type !== BuildingType.Farm),
    };
    expect(ColonySimulation.advanceColony(hungry, 14000).stocks.population).toBe(9);
  });

  it('reallocates scarce workers by priority, keeping partial staffing and restoring from save', () => {
    const planet = planets()[1];
    const date = new Date('2030-01-01T00:00:00.000Z');
    const snapshot = service.createSave(date);
    const buildings = [BuildingType.Base, BuildingType.Minerals, BuildingType.Gas, BuildingType.Water]
      .map((type, tile) => ({
        id: tile + 1, type, tile,
        startedAt: tile === 0 ? 0 : tile === 3 ? 10000 : 4000,
        completesAt: tile === 0 ? 4000 : tile === 3 ? 14000 : 10000,
        completed: tile !== 3, enabled: true, disabledByFinance: false,
        workerPriority: WorkerPriority.Normal,
      }));
    service.restoreSave({
      ...snapshot, gameTime: 10000, lastProductionTick: 10000, nextBuildingId: 5,
      colonies: [{
        planetId: planet.id,
        satisfaction: NEUTRAL_SATISFACTION,
        taxRate: TaxRate.Normal, growthHalfStep: false,
        stocks: { minerals: 100, water: 100, food: 100, gas: 100, population: 8 },
        deposits: { minerals: 1000, gas: 1000 },
        buildings: buildings.reverse(),
      }],
    });
    const staffing = () => {
      const workers = ColonyWorkforce.allocateWorkers(service.colonies()[planet.id]);
      return [2, 3, 4].map((id) => workers.get(id));
    };
    expect(staffing()).toEqual([6, 2, 0]);
    expect(service.setWorkerPriority(planet, 2, WorkerPriority.Low)).toBeNull();
    expect(staffing()).toEqual([2, 6, 0]);
    expect(service.setWorkerPriority(planet, 3, WorkerPriority.High)).toBeNull();
    expect(service.setWorkerPriority(planet, 2, WorkerPriority.Normal)).toBeNull();
    expect(service.setWorkerPriority(planet, 4, WorkerPriority.High)).toBeNull();
    expect(staffing()).toEqual([2, 6, 0]);
    expect(service.toggleBuilding(planet, 3)).toBeNull();
    expect(staffing()).toEqual([6, 0, 0]);
    expect(service.toggleBuilding(planet, 3)).toBeNull();
    expect(staffing()).toEqual([2, 6, 0]);
    const save = service.createSave(date);
    expect(save.colonies[0].buildings.find((building) => building.id === 3)).toMatchObject({
      workerPriority: WorkerPriority.High,
    });
    service.setWorkerPriority(planet, 3, WorkerPriority.Low);
    expect(staffing()).toEqual([6, 2, 0]);
    service.restoreSave(JSON.stringify(save));
    expect(staffing()).toEqual([2, 6, 0]);
    expect(service.createSave(date)).toEqual(save);
  });

  it('keeps ascending ID order for energy even when a later building has higher worker priority', () => {
    const colony = completedColony(BuildingType.Base, BuildingType.Minerals, BuildingType.Gas, BuildingType.Farm);
    const buildings = colony.buildings.map((building) =>
      building.type === BuildingType.Farm ? { ...building, workerPriority: WorkerPriority.High } : building,
    );
    const workforce = ColonyWorkforce.colonyWorkforce({
      ...colony, stocks: { ...colony.stocks, population: 18 }, buildings: [...buildings].reverse(),
    });
    expect(buildings.slice(1).map(workforce.staffing)).toEqual([1, 1, 1]);
    expect(buildings.slice(1).map(workforce.efficiency)).toEqual([1, 1, 0]);
  });

  it.each([
    [TaxRate.Low, 31.5, 105, 80, 71],
    [TaxRate.Normal, 42, 140, 70, 70],
    [TaxRate.High, 52.5, 175, 60, 68],
  ])('forecasts and charges %s taxes from the population at the beginning of the step', (
    rate, forecast, cents, target, current,
  ) => {
    const [planet, other] = planets();
    for (const body of [planet, other]) {
      service.openPlanet(body);
      service.build(body, BuildingType.Base, 0);
    }
    vi.advanceTimersByTime(4000);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const snapshot = service.createSave(date);
    service.restoreSave({
      ...snapshot, credits: 10, creditRemainder: 97,
      colonies: snapshot.colonies.map((colony) => ({
        ...colony,
        stocks: { ...colony.stocks, population: colony.planetId === planet.id ? 7 : 5 },
        satisfaction: { ...NEUTRAL_SATISFACTION, current: 70 },
      })),
    });
    expect(service.setTaxRate(planet, rate)).toBeNull();
    expect(service.colonies()[other.id].taxRate).toBe(TaxRate.Normal);
    expect(service.colonyFinances()[0]).toMatchObject({ income: forecast, incomeCentsPerStep: cents });
    expect(service.finances().incomeCentsPerStep).toBe(cents + 100);
    vi.advanceTimersByTime(2000);
    expect(service.colonies()[planet.id].stocks.population).toBe(6);
    const after = service.createSave(date);
    expect(after.credits * 100 + after.creditRemainder - 1097).toBe(cents + 100);
    expect(after.colonies[0].taxRate).toBe(rate);
    service.restoreSave(JSON.stringify(after));
    expect(service.colonies()[planet.id].taxRate).toBe(rate);
    const supported = { population: 5, populationCapacity: 5 };
    const mood = { ...NEUTRAL_SATISFACTION, current: 70 };
    expect(ColonySatisfaction.satisfaction(mood, supported, 0, rate).target).toBe(target);
    expect(ColonySatisfaction.advanceSatisfaction(mood, supported, 0, {
      waterSupplied: true, foodSupplied: true,
    }, rate).current).toBe(current);
  });

  it('settles elapsed steps at the old rate before applying a rate change', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const opening = service.credits();
    delayCallbacks(2000);
    expect(service.setTaxRate(planet, TaxRate.High)).toBeNull();
    expect(service.credits()).toBe(opening + 1);
    delayCallbacks(2000);
    service.tick();
    expect(service.credits()).toBe(opening + 2.25);
  });

  it('retains a half-step on save and resumes full growth after recovery, including from zero', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Housing, 1);
    vi.advanceTimersByTime(6000);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const source = service.createSave(date);
    const seeded = {
      ...source.colonies[0],
      stocks: { ...source.colonies[0].stocks, population: 6, water: 10, food: 10 },
      satisfaction: { ...NEUTRAL_SATISFACTION, current: 0 },
    };
    service.restoreSave({ ...source, colonies: [seeded] });
    vi.advanceTimersByTime(2000);
    const waiting = service.createSave(date);
    expect(waiting.colonies[0]).toMatchObject({ growthHalfStep: true, stocks: { population: 6 } });
    vi.advanceTimersByTime(2000);
    const grown = service.createSave(date);
    expect(grown.colonies[0]).toMatchObject({ growthHalfStep: false, stocks: { population: 7 } });
    service.restoreSave(JSON.stringify(waiting));
    vi.advanceTimersByTime(2000);
    expect(service.createSave(date)).toEqual(grown);

    const colony = { ...service.colonies()[planet.id], growthHalfStep: true };
    const starved = ColonySimulation.advanceColony({
      ...colony, stocks: { ...colony.stocks, water: 0, food: 0 },
    }, 16000);
    expect(starved).toMatchObject({ growthHalfStep: false, stocks: { population: 6 } });
    const resupplied = ColonySimulation.advanceColony({
      ...starved, stocks: { ...starved.stocks, water: 10, food: 10 },
    }, 18000);
    expect(resupplied).toMatchObject({ growthHalfStep: true, stocks: { population: 6 } });
    const full = ColonySimulation.advanceColony({
      ...colony, stocks: { ...colony.stocks, populationCapacity: 7 },
    }, 16000);
    expect(full).toMatchObject({ growthHalfStep: false, stocks: { population: 7 } });
    const empty = ColonySimulation.advanceColony({
      ...starved, stocks: { ...starved.stocks, population: 0 },
    }, 18000);
    expect(empty).toMatchObject({
      growthHalfStep: false, stocks: { population: 1 }, satisfaction: NEUTRAL_SATISFACTION,
    });
    expect(ColonySimulation.advanceColony(empty, 20000).stocks.population).toBe(2);
  });

  it.each([[0, 9.9, 4.5], [50, 11, 5], [100, 12.1, 5.5]])(
    'limits industrial extraction at satisfaction %s without scaling water, food or energy',
    (current, minerals, gas) => {
      const initial = completedColony(
        BuildingType.Base, BuildingType.Power, BuildingType.Water, BuildingType.Farm,
        BuildingType.Minerals, BuildingType.Gas,
      );
      const colony = {
        ...initial,
        stocks: { ...initial.stocks, population: 30, populationCapacity: 30 },
        satisfaction: { ...initial.satisfaction, current },
      };
      const result = ColonySimulation.advanceColony(colony, 2000);
      expect(result.stocks.minerals).toBe(colony.stocks.minerals + minerals);
      expect(result.stocks.gas).toBe(colony.stocks.gas + gas);
      expect(result.deposits.minerals).toBe(colony.deposits.minerals - minerals);
      expect(result.deposits.gas).toBe(colony.deposits.gas - gas);
      expect(result.stocks).toMatchObject({ water: 166.5, food: 99, energy: 6, population: 30 });
    },
  );

  it('rounds fractional extraction to tenths and transfers only the exact last available amount', () => {
    const initial = completedColony(BuildingType.Base, BuildingType.Minerals);
    const mine = service.definition(BuildingType.Minerals);
    const colony = {
      ...initial,
      satisfaction: { ...initial.satisfaction, current: 60 },
    };
    expect(ColonySimulation.projectedProduction(colony, mine, 5 / 6)).toBe(9.4);
    const produced = ColonySimulation.advanceColony(colony, 2000);
    expect(produced.stocks.minerals).toBe(249.4);
    const last = ColonySimulation.advanceColony({
      ...colony, deposits: { ...colony.deposits, minerals: 0.05 },
    }, 2000);
    expect(last.stocks.minerals).toBe(240.05);
    expect(last.deposits.minerals).toBe(0);
  });

  it('tracks actual shortages only on production steps and resumes their memory after loading', () => {
    const planet = planets()[1];
    const date = new Date('2030-01-01T00:00:00.000Z');
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const snapshot = service.createSave(date);
    const savedColony = snapshot.colonies[0];
    service.restoreSave({
      ...snapshot,
      colonies: [{
        ...savedColony,
        stocks: { ...savedColony.stocks, population: 10, water: 2, food: 10 },
        satisfaction: { current: 73, waterShortage: 0, foodShortage: 0 },
      }],
    });
    const colony = () => service.colonies()[planet.id];
    const mood = () => colony().satisfaction;
    expect(ColonySimulation.waterEconomy(colony()).balance).toBeLessThan(0);
    expect(ColonySimulation.foodEconomy(colony()).balance).toBeLessThan(0);
    vi.advanceTimersByTime(1000);
    expect(service.createSave(date).colonies[0].satisfaction.current).toBe(73);
    vi.advanceTimersByTime(1000);
    expect(mood()).toMatchObject({ waterShortage: 0, foodShortage: 0 });
    const stocked = service.createSave(date);
    service.restoreSave({
      ...stocked,
      colonies: [{
        ...stocked.colonies[0],
        stocks: { ...stocked.colonies[0].stocks, water: 0 },
      }],
    });
    vi.advanceTimersByTime(2500);
    const interrupted = service.createSave(date);
    expect(interrupted.colonies[0].satisfaction).toEqual({
      current: 69, waterShortage: 1, foodShortage: 0,
    });
    expect(Object.isFrozen(mood())).toBe(true);
    vi.advanceTimersByTime(8000);
    const uninterrupted = service.createSave(date);
    service.restoreSave(JSON.stringify(interrupted));
    expect(mood()).toEqual(interrupted.colonies[0].satisfaction);
    vi.advanceTimersByTime(8000);
    expect(service.createSave(date)).toEqual(uninterrupted);
  });

  it('creates a JSON save with source data, unfinished construction, and a partial production step', () => {
    const knownPlanets = planets();
    const planet = knownPlanets[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(5000);
    service.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(6000);
    service.setManualPaused(true);
    service.openPlanet(knownPlanets[0]);
    const save = service.createSave(new Date('2030-01-02T03:04:05.000Z'));

    expect(save).toEqual({
      version: 11,
      spaceships: { nextId: 1, ships: [], projects: [], routes: [], nextRouteId: 1 },
      research: { completed: [], projects: [] },
      journal: [{
        gameTime: 4000, planetId: planet.id, kind: 'construction-completed',
        buildingId: 1, buildingType: BuildingType.Base,
      }],
      savedAt: '2030-01-02T03:04:05.000Z',
      gameTime: 11000,
      lastProductionTick: 10000,
      credits: 1683,
      creditRemainder: 0,
      maintenanceShortfall: 0,
      planets: knownPlanets,
      colonies: [
        {
          planetId: planet.id,
          satisfaction: { current: 53, waterShortage: 0, foodShortage: 0 },
          taxRate: TaxRate.Normal, growthHalfStep: false,
          stocks: { minerals: 150, water: 130, food: 100, gas: 120, population: 5 },
          deposits: { minerals: 84000, gas: 35000 },
          buildings: [
            {
              id: 1,
              type: BuildingType.Base,
              tile: 0,
              startedAt: 0,
              completesAt: 4000,
              completed: true,
              enabled: true,
              disabledByFinance: false,
              workerPriority: WorkerPriority.Normal,
            },
            {
              id: 2,
              type: BuildingType.Minerals,
              tile: 1,
              startedAt: 5000,
              completesAt: 11000,
              completed: false,
              enabled: true,
              disabledByFinance: false,
              workerPriority: WorkerPriority.Normal,
            },
          ],
        },
        {
          planetId: knownPlanets[0].id,
          satisfaction: NEUTRAL_SATISFACTION,
          taxRate: TaxRate.Normal, growthHalfStep: false,
          stocks: { minerals: 240, water: 160, food: 100, gas: 120, population: 0 },
          deposits: { minerals: 94000, gas: 12000 },
          buildings: [],
        },
      ],
      nextBuildingId: 3,
      manualPaused: true,
    });
    expect(JSON.parse(JSON.stringify(save))).toStrictEqual(save);
  });

  it('records both ends of a food shortage inside one delayed callback and preserves them on load', () => {
    const planet = planets()[1];
    const date = new Date('2030-01-01T00:00:00.000Z');
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const initial = service.createSave(date);
    const source = {
      ...initial,
      colonies: initial.colonies.map((colony) => ({
        ...colony,
        stocks: { ...colony.stocks, food: 0.6, population: 8 },
      })),
    };
    const foodEntries = () =>
      service.journal().filter((entry) => 'issue' in entry && entry.issue.code === 'food-shortage');
    service.restoreSave(source);
    expect(service.journal()).toEqual(initial.journal);
    vi.advanceTimersByTime(2000);
    const active = service.createSave(date);
    expect(foodEntries()).toMatchObject([
      { kind: 'problem-started', gameTime: 6000, planetId: planet.id },
    ]);
    service.restoreSave(JSON.stringify(active));
    expect(service.journal()).toEqual(active.journal);
    vi.advanceTimersByTime(2000);
    expect(foodEntries()).toHaveLength(1);
    vi.advanceTimersByTime(2000);
    const regular = service.createSave(date);
    expect(foodEntries()).toMatchObject([
      { kind: 'problem-started', gameTime: 6000, planetId: planet.id },
      { kind: 'problem-resolved', gameTime: 10000, planetId: planet.id },
    ]);
    service.restoreSave(source);
    delayCallbacks(6000);
    service.tick();
    expect(service.createSave(date)).toEqual(regular);
  });

  it('merges unchanged warnings, records recurrence, and retains only the newest 20 entries', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(6000);
    const mine = service.colonies()[planet.id].buildings[1];
    const disable = () => service.toggleBuilding(planet, mine.id);
    expect(disable()).toBeNull();
    vi.advanceTimersByTime(6000);
    expect(disable()).toBeNull();
    expect(disable()).toBeNull();
    const disabledEntries = () =>
      service.journal().filter((entry) => 'issue' in entry && entry.issue.code === 'disabled');
    expect(disabledEntries().map((entry) => entry.kind)).toEqual([
      'problem-started',
      'problem-resolved',
      'problem-started',
    ]);
    const old = service.journal()[0];
    for (let index = 0; index < 12; index++) expect(disable()).toBeNull();
    expect(service.journal()).toHaveLength(20);
    expect(service.journal()).not.toContain(old);
    const save = service.createSave(new Date());
    service.restoreSave(JSON.stringify(save));
    expect(service.journal()).toEqual(save.journal);
    service.resetSession();
    expect(service.journal()).toEqual([]);
  });

  it('does not record an existing shortage from a legacy save as a new incident', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const save = service.createSave(new Date());
    service.restoreSave({
      ...save,
      version: 6,
      journal: undefined,
      colonies: save.colonies.map((colony) => ({
        ...colony,
        stocks: { ...colony.stocks, population: 6, food: 0, water: 0 },
      })),
    });
    expect(service.journal()).toEqual([]);
    vi.advanceTimersByTime(2000);
    expect(service.journal()).toMatchObject([
      {
        kind: 'problem-resolved',
        issue: { code: 'food-shortage' },
        planetId: planet.id,
        gameTime: 6000,
      },
      {
        kind: 'problem-resolved',
        issue: { code: 'water-shortage' },
        planetId: planet.id,
        gameTime: 6000,
      },
    ]);
  });

  it('samples active time and preserves disabled buildings, consumed ids, and independent planet data', () => {
    const knownPlanets = planets();
    const planet = knownPlanets[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(6000);
    service.toggleBuilding(planet, 2);
    service.build(planet, BuildingType.Power, 2);
    service.demolish(planet, 3);
    planet.distanceFromSun = 99;
    planet.resourses.minerals = 0;
    delayCallbacks(1000);
    const save = service.createSave(new Date('2040-01-01T00:00:00.000Z'));
    expect(save.gameTime).toBe(11000);
    expect(save.lastProductionTick).toBe(10000);
    expect(save.nextBuildingId).toBe(4);
    expect(save.colonies[0].buildings[1]).toMatchObject({ id: 2, completed: true, enabled: false });
    expect(save.planets.find((saved) => saved.id === planet.id)).toMatchObject({
      distanceFromSun: 1,
      resourses: { minerals: 84 },
    });
    expect(new Set(save.planets.map((saved) => saved.id)).size).toBe(knownPlanets.length);
    const serialized = JSON.stringify(save);
    knownPlanets[0].name = 'Renamed';
    knownPlanets[0].resourses.water = 0;
    service.toggleBuilding(planet, 2);
    service.build(planet, BuildingType.Power, 2);
    vi.advanceTimersByTime(6000);
    expect(JSON.stringify(save)).toBe(serialized);
    expect(service.colonies()[planet.id].buildings).toHaveLength(3);
  });

  it('does not store automatic or system pause or advance stopped time while creating a save', () => {
    const knownPlanets = planets();
    const planet = knownPlanets[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(1000);
    service.setSystemPaused(true);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    delayCallbacks(86400000);
    const colonies = service.colonies();
    const save = service.createSave(new Date('2050-01-01T00:00:00.000Z'));
    expect(save.gameTime).toBe(1000);
    expect(save.lastProductionTick).toBe(0);
    expect(save.manualPaused).toBe(false);
    expect(save).not.toHaveProperty('systemPaused');
    expect(save).not.toHaveProperty('tabHidden');
    expect(save).not.toHaveProperty('paused');
    expect(save.planets).toHaveLength(3);
    expect(save.planets[1].id).toBe(planet.id);
    expect(save.colonies[0].buildings[0].completed).toBe(false);
    expect(service.paused()).toBe(true);
    expect(service.colonies()).toBe(colonies);
  });

  it.each([9000, 11000, 13000])(
    'restores the entire session saved at %s ms and repeats its subsequent development',
    (savedTime) => {
      const planet = planets()[1];
      const date = new Date('2030-01-01T00:00:00.000Z');
      service.openPlanet(planet);
      service.build(planet, BuildingType.Base, 0);
      vi.advanceTimersByTime(5000);
      service.build(planet, BuildingType.Minerals, 1);
      service.build(planet, BuildingType.Power, 2);
      service.demolish(planet, 3);
      vi.advanceTimersByTime(savedTime - 5000);
      const saved = service.createSave(date);
      expect(saved.gameTime - saved.lastProductionTick).toBe(1000);
      expect(saved.nextBuildingId).toBe(4);
      vi.advanceTimersByTime(6000);
      const expected = service.createSave(date);
      service.build(planet, BuildingType.Power, 2);
      service.openPlanet(planets()[0]);
      service.build(planets()[0], BuildingType.Base, 0);
      service.setManualPaused(true);
      delayCallbacks(86400000);
      vi.setSystemTime(new Date('2050-01-01T00:00:00.000Z'));

      service.restoreSave(saved);
      expect(service.createSave(date)).toEqual(saved);
      expect(service.systemPaused()).toBe(false);
      expect(service.paused()).toBe(false);
      expect(Object.keys(service.colonies())).toEqual([planet.id]);
      const restored = service.colonies()[planet.id];
      expect(restored.buildings[1].completed).toBe(savedTime >= 12000);
      vi.advanceTimersByTime(999);
      service.tick();
      expect(service.colonies()[planet.id]).toBe(restored);
      vi.advanceTimersByTime(1);
      service.tick();
      expect(service.colonies()[planet.id].stocks.minerals).toBe(
        restored.stocks.minerals + (savedTime >= 12000 ? 9.2 : 0),
      );
      vi.advanceTimersByTime(5000);
      expect(service.createSave(date)).toEqual(expected);
      expect(service.build(planet, BuildingType.Power, 2)).toBeNull();
      expect(service.colonies()[planet.id].buildings[2].id).toBe(4);
    },
  );

  it('preserves historical construction deadlines and uses current balance only for new buildings', () => {
    const planet = planets()[1];
    const date = new Date('2030-01-01T00:00:00.000Z');
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(5000);
    service.build(planet, BuildingType.Minerals, 1);
    const saved = service.createSave(date);
    const historical: GameSave = {
      ...saved,
      colonies: saved.colonies.map((colony) => ({
        ...colony,
        buildings: colony.buildings.map((building) => ({
          ...building,
          completesAt: building.type === BuildingType.Base ? 2000 : building.startedAt + 9000,
        })),
      })),
    };

    service.restoreSave(JSON.stringify(historical));
    expect(service.createSave(date)).toEqual(historical);
    vi.advanceTimersByTime(7000);
    expect(service.colonies()[planet.id].buildings[1].completed).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(service.colonies()[planet.id].buildings[1]).toMatchObject({
      completesAt: 14000,
      completed: true,
    });

    expect(service.build(planet, BuildingType.Minerals, 2)).toBeNull();
    const colony = service.colonies()[planet.id];
    const next = colony.buildings[2];
    expect(next.completesAt - next.startedAt).toBe(
      BuildingCatalogue.BUILDINGS_BY_TYPE[BuildingType.Minerals].buildTime * 1000,
    );
    vi.advanceTimersByTime(2000);
    expect(service.colonies()[planet.id].stocks.minerals).toBe(colony.stocks.minerals + 9.3);
  });

  it('restores manual pause, refreshes visibility, and preserves an existing system stop', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(1000);
    service.setManualPaused(true);
    const saved = service.createSave(new Date('2030-01-01T00:00:00.000Z'));
    service.setManualPaused(false);
    vi.advanceTimersByTime(10000);
    service.setSystemPaused(true);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    delayCallbacks(60000);
    service.restoreSave(saved);
    expect(service.clock()).toBe(1000);
    expect(service.manualPaused()).toBe(true);
    expect(service.systemPaused()).toBe(true);
    expect(service.tabHidden()).toBe(true);
    expect(service.colonies()[planet.id].stocks.population).toBe(0);
    service.setSystemPaused(false);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(60000);
    expect(service.clock()).toBe(1000);
    service.setManualPaused(false);
    vi.advanceTimersByTime(3000);
    service.tick();
    expect(service.clock()).toBe(4000);
    expect(service.colonies()[planet.id].stocks.population).toBe(5);
  });

  it.each([5, 30])(
    'recomputes capacity, staffing, power, and statuses without changing %s saved residents or resources',
    (population) => {
      const date = new Date('2030-01-01T00:00:00.000Z');
      const types = [
        BuildingType.Base,
        BuildingType.Power,
        BuildingType.Housing,
        BuildingType.Minerals,
        BuildingType.Gas,
        BuildingType.Farm,
      ];
      const original = service.createSave(date);
      const buildings = types.map((type, index) => ({
        id: index + 1,
        type,
        tile: index,
        startedAt: type === BuildingType.Base ? 0 : 4000,
        completesAt:
          (type === BuildingType.Base ? 0 : 4000) + BuildingCatalogue.BUILDINGS_BY_TYPE[type].buildTime * 1000,
        completed: true,
        enabled: type !== BuildingType.Gas,
        disabledByFinance: false,
        workerPriority: WorkerPriority.Normal,
      }));
      const save: GameSave = {
        ...original,
        gameTime: 11000,
        lastProductionTick: 10000,
        nextBuildingId: 8,
        colonies: [
          {
            planetId: original.planets[1].id,
            satisfaction: NEUTRAL_SATISFACTION,
            taxRate: TaxRate.Normal, growthHalfStep: false,
            stocks: { minerals: 50, water: 0, food: 10, gas: 10, population },
            deposits: { minerals: 0, gas: 100 },
            buildings: [
              ...buildings,
              {
                id: 7,
                type: BuildingType.Water,
                tile: 6,
                startedAt: 10000,
                completesAt: 14000,
                completed: false,
                enabled: true,
                disabledByFinance: false,
                workerPriority: WorkerPriority.Normal,
              },
            ],
          },
        ],
      };
      service.restoreSave(save);
      const colony = service.colonies()[save.colonies[0].planetId];
      expect(colony.stocks.populationCapacity).toBe(25);
      expect(colony.stocks.population).toBe(population);
      expect(colony.stocks.energy).toBeCloseTo(population === 5 ? -5 / 3 : 1);
      const workforce = ColonyWorkforce.colonyWorkforce(colony);
      expect([...workforce.workers.values()]).toEqual([
        0, population === 5 ? 5 : 6, 0, population === 5 ? 0 : 6, 0,
        population === 5 ? 0 : 6, 0,
      ]);
      expect(colony.buildings.map((building) => building.status)).toEqual([
        BuildingStatus.Working,
        BuildingStatus.Working,
        BuildingStatus.Working,
        population === 5 ? BuildingStatus.NoWorkers : BuildingStatus.Depleted,
        BuildingStatus.Disabled,
        population === 5 ? BuildingStatus.NoWorkers : BuildingStatus.NoWater,
        BuildingStatus.Construction,
      ]);
      expect(service.createSave(date)).toEqual(save);
      expect(colony.planet).not.toBe(save.planets[1]);
      expect(colony.buildings[0]).not.toBe(save.colonies[0].buildings[0]);
      expect(Object.isFrozen(service.planets())).toBe(true);
      expect(Object.isFrozen(service.planets()[1].resourses)).toBe(true);
      expect(Object.isFrozen(colony.stocks)).toBe(true);
      expect(Object.isFrozen(colony.deposits)).toBe(true);
      expect(Object.isFrozen(colony.buildings[0])).toBe(true);
      const mutable = {
        ...save,
        planets: save.planets.map((planet) => ({ ...planet, resourses: { ...planet.resourses } })),
        colonies: save.colonies.map((saved) => ({
          ...saved,
          stocks: { ...saved.stocks },
          deposits: { ...saved.deposits },
          buildings: saved.buildings.map((building) => ({ ...building })),
        })),
      };
      service.restoreSave(mutable);
      mutable.planets[1].resourses.water = 0;
      mutable.colonies[0].stocks.population = 100;
      mutable.colonies[0].buildings[0].completed = false;
      expect(service.createSave(date)).toEqual(save);
    },
  );

  it('rejects invalid snapshots without changing a manually paused session', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    service.setManualPaused(true);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const saved = service.createSave(date);
    const colonies = service.colonies();
    const invalid: GameSave = {
      ...saved,
      credits: 1,
      colonies: [...saved.colonies, { ...saved.colonies[0], planetId: 'missing' }],
    };
    expect(() => service.restoreSave(invalid)).toThrow('colonies[1].planetId');
    expect(service.colonies()).toBe(colonies);
    expect(service.createSave(date)).toEqual(saved);
    expect(service.manualPaused()).toBe(true);
    expect(service.systemPaused()).toBe(false);
  });

  it.each(['JSON', 'version', 'structure'])(
    'rejects invalid %s before sampling elapsed active time or replacing any session state',
    (kind) => {
      const planet = planets()[1];
      service.openPlanet(planet);
      service.build(planet, BuildingType.Base, 0);
      const date = new Date('2030-01-01T00:00:00.000Z');
      const saved = service.createSave(date);
      const colonies = service.colonies();
      const originalPlanets = service.planets();
      const timers = vi.getTimerCount();
      const tick = vi.spyOn(service, 'tick');
      delayCallbacks(5000);
      const input: unknown =
        kind === 'JSON'
          ? '{"version":'
          : kind === 'version'
            ? { ...saved, version: 999 }
            : { ...saved, nextBuildingId: 1 };
      expect(() => service.restoreSave(input)).toThrow('Сохранение');
      expect(tick).not.toHaveBeenCalled();
      expect(service.clock()).toBe(saved.gameTime);
      expect(service.credits()).toBe(saved.credits);
      expect(service.colonies()).toBe(colonies);
      expect(service.planets()).toBe(originalPlanets);
      expect(service.manualPaused()).toBe(false);
      expect(service.systemPaused()).toBe(false);
      expect(service.tabHidden()).toBe(false);
      expect(vi.getTimerCount()).toBe(timers);
      service.tick();
      const later = service.createSave(date);
      expect(later.gameTime).toBe(5000);
      expect(later.lastProductionTick).toBe(4000);
      expect(later.nextBuildingId).toBe(saved.nextBuildingId);
      expect(later.colonies[0].buildings[0].completed).toBe(true);
    },
  );

  it('restores validated JSON and does not overflow building identifiers at the safe integer limit', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    const source = service.createSave(new Date('2030-01-01T00:00:00.000Z'));
    service.restoreSave(JSON.stringify({ ...source, nextBuildingId: Number.MAX_SAFE_INTEGER - 1 }));
    expect(service.build(planet, BuildingType.Base, 0)).toBeNull();
    expect(service.colonies()[planet.id].buildings[0].id).toBe(Number.MAX_SAFE_INTEGER - 1);
    vi.advanceTimersByTime(4000);
    expect(service.buildProblem(planet, BuildingType.Power)).toBe(BuildError.IdExhausted);
    expect(service.build(planet, BuildingType.Power, 1)).toBe(BuildError.IdExhausted);
    expect(service.createSave(new Date()).nextBuildingId).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('exposes immutable snapshots and serializable building parameters', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    const colony = service.colonies()[planet.id];
    expect('set' in service.credits).toBe(false);
    expect('update' in service.colonies).toBe(false);
    expect(Object.isFrozen(colony.stocks)).toBe(true);
    expect(Object.isFrozen(colony.buildings[0])).toBe(true);
    planet.resourses.water = 0;
    expect(colony.planet.resourses.water).toBe(92);
    expect(JSON.parse(JSON.stringify(service.catalogue))).toEqual(service.catalogue);
  });

  it('clears the production timer and visibility listener when destroyed', () => {
    const tick = vi.spyOn(service, 'tick');
    TestBed.resetTestingModule();
    vi.advanceTimersByTime(6000);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(tick).not.toHaveBeenCalled();
    service = TestBed.inject(GameSessionService);
    service.setSystemPaused(false);
    const liveTick = vi.spyOn(service, 'tick');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(liveTick).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(2000);
    expect(liveTick).toHaveBeenCalledTimes(2);
    expect(tick).not.toHaveBeenCalled();
  });

  it.each([
    { water: 0, population: 5, remaining: 0 },
    { water: 0.1, population: 6, remaining: 0 },
    { water: 0.2, population: 7, remaining: 0.1 },
  ])(
    'handles the exact water boundary with $water stored water',
    ({ water, population, remaining }) => {
      const initial = completedColony(BuildingType.Base);
      const result = ColonySimulation.advanceColony(
        {
          ...initial,
          stocks: { ...initial.stocks, water, population: 6 },
        },
        0,
      );
      expect(result.stocks.population).toBe(population);
      expect(result.stocks.water).toBe(remaining);
    },
  );

  it('loses at most one resident for simultaneous shortages and does not oscillate after dehydration', () => {
    const initial = completedColony(BuildingType.Base);
    const starving = ColonySimulation.advanceColony(
      {
        ...initial,
        stocks: { ...initial.stocks, water: 0, food: 0, population: 6, populationCapacity: 4 },
      },
      0,
    );
    expect(starving.stocks.population).toBe(5);
    let colony: Colony = {
      ...initial,
      stocks: { ...initial.stocks, water: 0, population: 6 },
    };
    for (let step = 0; step < 20; step++) {
      colony = ColonySimulation.advanceColony(colony, step * 2000);
      expect(colony.stocks.population).toBe(5);
      expect(colony.stocks.water).toBe(0);
    }
    expect(
      ColonySimulation.advanceColony(
        {
          ...colony,
          stocks: { ...colony.stocks, water: 1 },
        },
        40000,
      ).stocks.population,
    ).toBe(6);
  });

  it.each([
    BuildingType.Minerals,
    BuildingType.Gas,
    BuildingType.Farm,
    BuildingType.Water,
    BuildingType.Power,
  ])(
    'switches %s off without consumption, production, or demolition, and resumes when enabled',
    (type) => {
      const planet = planets()[1];
      service.openPlanet(planet);
      service.build(planet, BuildingType.Base, 0);
      vi.advanceTimersByTime(4000);
      expect(service.build(planet, type, 1)).toBeNull();
      vi.advanceTimersByTime(6000);
      const before = service.colonies()[planet.id];
      const building = before.buildings[1];
      const credits = service.credits();
      expect(service.toggleBuilding(planet, building.id)).toBeNull();
      expect(service.credits()).toBe(credits);
      const disabled = service.colonies()[planet.id];
      expect(disabled.buildings[1].enabled).toBe(false);
      expect(disabled.buildings[1].status).toBe(BuildingStatus.Disabled);
      expect(disabled.stocks.energy).toBe(10);
      expect(ColonyWorkforce.colonyWorkforce(disabled).employed).toBe(0);
      vi.advanceTimersByTime(4000);
      expect(service.colonies()[planet.id].stocks).toEqual(disabled.stocks);
      expect(service.colonies()[planet.id].deposits).toEqual(before.deposits);
      expect(service.colonies()[planet.id].buildings).toHaveLength(2);
      expect(service.credits()).toBe(credits + 2);
      expect(service.toggleBuilding(planet, building.id)).toBeNull();
      expect(service.colonies()[planet.id].buildings[1].enabled).toBe(true);
      const definition = service.definition(type);
      const enabled = service.colonies()[planet.id];
      const workforce = ColonyWorkforce.colonyWorkforce(enabled);
      expect(workforce.employed).toBe(
        Math.min(5, definition.workersRequired),
      );
      vi.advanceTimersByTime(2000);
      const active = service.colonies()[planet.id];
      if (definition.production) {
        expect(active.stocks[definition.production]).toBe(
          Math.round((disabled.stocks[definition.production] +
            ColonySimulation.projectedProduction(enabled, definition, workforce.efficiency(enabled.buildings[1]))) * 10) / 10,
        );
      } else {
        expect(active.stocks.energy).toBeCloseTo(10 + 16 * 5 / 6);
      }
      expect(before.buildings[1].enabled).toBe(true);
      expect(Object.isFrozen(disabled.buildings[1])).toBe(true);
    },
  );

  it('rejects switching missing, protected, and unfinished buildings without changing state', () => {
    const planet = planets()[1];
    expect(service.toggleBuilding(planet, 1)).toBe(BuildingOperationError.ColonyMissing);
    service.openPlanet(planet);
    expect(service.toggleBuilding(planet, 1)).toBe(BuildingOperationError.BuildingMissing);
    service.build(planet, BuildingType.Base, 0);
    expect(service.toggleBuilding(planet, service.colonies()[planet.id].buildings[0].id)).toBe(
      BuildingOperationError.Protected,
    );
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Water, 1);
    const before = service.colonies()[planet.id];
    expect(service.toggleBuilding(planet, before.buildings[1].id)).toBe(
      BuildingOperationError.Construction,
    );
    expect(service.colonies()[planet.id]).toBe(before);
    vi.advanceTimersByTime(4000);
    service.toggleBuilding(planet, before.buildings[1].id);
    expect(service.build(planet, BuildingType.Housing, 2)).toBeNull();
    vi.advanceTimersByTime(6000);
    const housing = service.colonies()[planet.id].buildings[2];
    expect(service.toggleBuilding(planet, housing.id)).toBe(BuildingOperationError.Protected);
    expect(service.colonies()[planet.id].buildings[2].enabled).toBe(true);
  });

  it('catches up before switching so disabled buildings cannot change earlier production', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(6000);
    const before = service.colonies()[planet.id];
    delayCallbacks(6000);
    expect(service.toggleBuilding(planet, before.buildings[1].id)).toBeNull();
    expect(service.colonies()[planet.id].stocks.minerals).toBeCloseTo(before.stocks.minerals + 27.7);
    const stopped = service.colonies()[planet.id];
    vi.advanceTimersByTime(4000);
    expect(service.colonies()[planet.id].stocks.minerals).toBe(stopped.stocks.minerals);
    delayCallbacks(6000);
    expect(service.toggleBuilding(planet, before.buildings[1].id)).toBeNull();
    expect(service.colonies()[planet.id].stocks.minerals).toBe(stopped.stocks.minerals);
    const restarted = service.colonies()[planet.id];
    const expected = ColonySimulation.projectedProduction(
      restarted, service.definition(BuildingType.Minerals),
      ColonyWorkforce.colonyWorkforce(restarted).efficiency(restarted.buildings[1]),
    );
    vi.advanceTimersByTime(2000);
    expect(service.colonies()[planet.id].stocks.minerals).toBeCloseTo(stopped.stocks.minerals + expected);
  });

  it('reassigns released workers immediately and restores original priority when switched back on', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Power, 1);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Minerals, 2);
    service.build(planet, BuildingType.Gas, 3);
    vi.advanceTimersByTime(6000);
    const save = service.createSave(new Date());
    service.restoreSave({
      ...save,
      colonies: save.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, population: 15 },
      })),
    });
    const before = service.colonies()[planet.id];
    const mine = before.buildings[2];
    const gas = before.buildings[3];
    expect(ColonyWorkforce.allocateWorkers(before).get(gas.id)).toBe(3);
    expect(service.toggleBuilding(planet, mine.id)).toBeNull();
    const released = ColonyWorkforce.colonyWorkforce(service.colonies()[planet.id]);
    expect(released.workers.get(gas.id)).toBe(6);
    expect(released.employed).toBe(12);
    expect(service.toggleBuilding(planet, mine.id)).toBeNull();
    const resumed = ColonyWorkforce.colonyWorkforce(service.colonies()[planet.id]);
    expect(resumed.workers.get(mine.id)).toBe(6);
    expect(resumed.workers.get(gas.id)).toBe(3);
    expect(resumed.employed).toBe(15);
  });

  it('sheds newer consumers when a power station is disabled and restarts them when enabled', () => {
    const planet = planets()[1];
    service.openPlanet(planet);
    service.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Power, 1);
    vi.advanceTimersByTime(4000);
    service.build(planet, BuildingType.Housing, 2);
    service.build(planet, BuildingType.Minerals, 3);
    vi.advanceTimersByTime(6000);
    const station = service.colonies()[planet.id].buildings[1];
    expect(service.toggleBuilding(planet, station.id)).toBeNull();
    const disabled = service.colonies()[planet.id];
    expect(disabled.stocks.energy).toBe(-5);
    expect(disabled.buildings[3].status).toBe(BuildingStatus.NoEnergy);
    expect(disabled.stocks.populationCapacity).toBe(25);
    expect(service.toggleBuilding(planet, station.id)).toBeNull();
    expect(service.colonies()[planet.id].stocks.energy).toBeCloseTo(10 + 16 * 5 / 6 - 15);
    expect(service.colonies()[planet.id].buildings[3].status).toBe(BuildingStatus.NoWorkers);
  });

  it('allocates whole workers by placement id, skipping construction, bases, and housing', () => {
    const colony = completedColony(
      BuildingType.Base,
      BuildingType.Minerals,
      BuildingType.Gas,
      BuildingType.Farm,
      BuildingType.Water,
      BuildingType.Housing,
    );
    const site = { ...colony.buildings[1], id: -1, completed: false };
    const buildings = [...colony.buildings, site];
    const forward = ColonyWorkforce.allocateWorkers({ ...colony, buildings });
    const reversed = ColonyWorkforce.allocateWorkers({ ...colony, buildings: [...buildings].reverse() });
    expect([...forward]).toEqual([...reversed]);
    expect([...forward.values()]).toEqual([0, 0, 5, 0, 0, 0, 0]);
    expect(ColonyWorkforce.colonyWorkforce({ ...colony, buildings }).employed).toBe(5);
    expect(
      ColonyWorkforce.colonyWorkforce({
        ...colony,
        stocks: { ...colony.stocks, population: 20 },
      }).employed,
    ).toBe(20);
  });

  it('scales extraction by staffing before capping deposits and releases workers on demolition', () => {
    const colony = completedColony(BuildingType.Base, BuildingType.Minerals, BuildingType.Gas);
    colony.stocks.population = 1;
    colony.stocks.populationCapacity = 1;
    const partial = ColonySimulation.advanceColony(colony, 0);
    expect(partial.stocks.minerals).toBe(colony.stocks.minerals + 1.8);
    expect(partial.deposits.minerals).toBe(colony.deposits.minerals - 1.8);
    expect(partial.stocks.gas).toBe(colony.stocks.gas);
    expect(partial.buildings[2].status).toBe(BuildingStatus.NoWorkers);
    expect(partial.stocks.water).toBe(159.4);
    const final = ColonySimulation.advanceColony({ ...colony, deposits: { minerals: 1, gas: 10 } }, 0);
    expect(final.stocks.minerals).toBe(colony.stocks.minerals + 1);
    expect(final.deposits.minerals).toBe(0);
    const demolished = ColonySimulation.advanceColony(
      {
        ...colony,
        buildings: colony.buildings.filter((building) => building.id !== 1),
      },
      0,
    );
    expect(demolished.stocks.gas).toBe(colony.stocks.gas + 0.8);
    expect(colony.stocks.minerals).toBe(240);
  });

  it('employs 45 residents across colony facilities and scales a short-staffed mine without blocking construction', () => {
    const colony = completedColony(
      BuildingType.Base, BuildingType.Housing, BuildingType.Housing,
      BuildingType.Power, BuildingType.Power, BuildingType.Power,
      BuildingType.Water, BuildingType.Farm, BuildingType.Farm,
      BuildingType.Minerals, BuildingType.Gas,
    );
    colony.stocks.population = 45;
    colony.stocks.populationCapacity = 45;
    const gas = colony.buildings[10];
    const full = ColonyWorkforce.colonyWorkforce(colony);
    expect(full.employed).toBe(45);
    expect(colony.buildings.every((building) => full.efficiency(building) === 1)).toBe(true);
    const short = { ...colony, stocks: { ...colony.stocks, population: 42 } };
    const partial = ColonyWorkforce.colonyWorkforce(short);
    expect(partial.employed).toBe(42);
    expect(partial.workers.get(gas.id)).toBe(3);
    expect(partial.efficiency(gas)).toBe(0.5);
    expect(ColonySimulation.advanceColony(short, 0).stocks.gas).toBe(colony.stocks.gas + 2.5);
    expect(BuildingRules.buildProblem(short, 2000, BuildingCatalogue.BUILDINGS_BY_TYPE[BuildingType.Gas])).toBeNull();
  });

  it.each([
    { count: 1, population: 6, base: 16, bonus: 0 },
    { count: 2, population: 12, base: 32, bonus: 1152 },
    { count: 2, population: 9, base: 24, bonus: 576 },
    { count: 3, population: 18, base: 48, bonus: 3456 },
    { count: 3, population: 15, base: 40, bonus: 2304 },
    { count: 5, population: 30, base: 80, bonus: 8640 },
  ])('uses the exact cluster bonus for $count stations and $population residents', ({
    count, population, base, bonus,
  }) => {
    const colony = completedColony(...Array<BuildingType>(count).fill(BuildingType.Power));
    colony.stocks.population = population;
    // Staff the middle of the three-station chain last.
    const buildings = colony.buildings.map((building) => ({
      ...building,
      workerPriority: building.tile === 1 && count === 3 ? WorkerPriority.Low : WorkerPriority.Normal,
    }));
    const workforce = ColonyWorkforce.colonyWorkforce({ ...colony, buildings });
    expect(workforce.power.base).toBe(BigInt(base) * ENERGY_SCALE);
    expect(workforce.power.bonus).toBe(BigInt(bonus));
    expect(workforce.power.stations.get(0)?.tiles).toEqual(buildings.map(({ tile }) => tile));
    const reversed = ColonyWorkforce.colonyWorkforce({ ...colony, buildings: [...buildings].reverse() });
    expect(reversed.power).toEqual(workforce.power);
  });

  it('does not connect stations across a row boundary or through a building under construction', () => {
    const colony = completedColony(BuildingType.Power, BuildingType.Power, BuildingType.Power);
    colony.stocks.population = 18;
    const lastInRow = ColonySimulation.gridSize(colony.planet.radius) - 1;
    const workforce = ColonyWorkforce.colonyWorkforce({
      ...colony,
      buildings: colony.buildings.map((building, index) => ({
        ...building, tile: lastInRow + index, completed: index !== 2,
      })),
    });
    expect(workforce.power.bonus).toBe(0n);
    expect(workforce.power.stations.get(0)?.tiles).toEqual([lastInRow]);
    expect(workforce.power.stations.get(2)?.reason).toBe('construction');
  });

  it('accepts a building at an exact energy threshold but not after a worker leaves the cluster', () => {
    const colony = completedColony(
      BuildingType.Base, BuildingType.Power, BuildingType.Power, BuildingType.Power,
      BuildingType.Housing, BuildingType.Housing, BuildingType.Housing, BuildingType.Housing,
      BuildingType.Farm,
    );
    colony.stocks.population = 14;
    const water = BuildingCatalogue.BUILDINGS_BY_TYPE[BuildingType.Water];
    expect(ColonyWorkforce.colonyWorkforce(colony).energyUnits).toBe(5n * ENERGY_SCALE);
    expect(BuildingRules.buildProblem(colony, 2000, water)).toBeNull();
    const short = { ...colony, stocks: { ...colony.stocks, population: 13 } };
    expect(BuildingRules.buildProblem(short, 2000, water)).toBe(BuildError.Energy);
  });

  it('sheds and restores a consumer when a station breaks a chain that cannot be demolished', () => {
    const colony = completedColony(
      BuildingType.Base, BuildingType.Power, BuildingType.Power, BuildingType.Power,
      BuildingType.Housing, BuildingType.Housing, BuildingType.Housing,
      BuildingType.Housing, BuildingType.Housing, BuildingType.Farm, BuildingType.Water,
    );
    colony.stocks.population = 25;
    const bridge = colony.buildings[2];
    const consumer = colony.buildings[10];
    const connected = ColonySimulation.recalculateColonyWorkforce(colony);
    expect(connected.stocks.energy).toBe(2.8);
    expect(connected.buildings[10].status).toBe(BuildingStatus.Working);
    expect(DemolitionRules.demolitionProblem(connected, bridge.id)).toBe(DemolitionError.Energy);
    const disconnected = ColonySimulation.recalculateColonyWorkforce({
      ...connected,
      buildings: connected.buildings.map((building) =>
        building.id === bridge.id ? { ...building, enabled: false } : building,
      ),
    });
    expect(disconnected.stocks.energy).toBe(-18);
    expect(disconnected.buildings.find(({ id }) => id === consumer.id)?.status).toBe(BuildingStatus.NoEnergy);
    const restored = ColonySimulation.recalculateColonyWorkforce({
      ...disconnected,
      buildings: disconnected.buildings.map((building) =>
        building.id === bridge.id ? { ...building, enabled: true } : building,
      ),
    });
    expect(restored.buildings[10].status).toBe(BuildingStatus.Working);
  });

  it('updates cluster power on session actions and records real power transitions once, including across reload', () => {
    const planet = planets()[1];
    const date = new Date();
    const types = [
      BuildingType.Base, BuildingType.Power, BuildingType.Power,
      BuildingType.Housing, BuildingType.Housing, BuildingType.Housing,
      BuildingType.Housing, BuildingType.Housing, BuildingType.Farm, BuildingType.Water,
    ];
    const bridgeId = types.length + 1;
    const consumerId = types.length;
    const seed: GameSave = {
      ...service.createSave(date),
      gameTime: 10000,
      lastProductionTick: 10000,
      nextBuildingId: bridgeId,
      colonies: [{
        planetId: planet.id,
        taxRate: TaxRate.Normal,
        growthHalfStep: false,
        satisfaction: NEUTRAL_SATISFACTION,
        stocks: { population: 27, water: 160, food: 100, minerals: 240, gas: 120 },
        deposits: { minerals: 1000, gas: 1000 },
        buildings: types.map((type, index) => ({
          id: index + 1, tile: index < 2 ? index : index + 1, type,
          startedAt: index === 0 ? 0 : 4000, completesAt: index === 0 ? 4000 : 10000,
          completed: true, enabled: true,
          disabledByFinance: false, workerPriority: WorkerPriority.Normal,
        })),
      }],
    };
    const colony = () => service.colonies()[planet.id];
    const power = () => ColonyWorkforce.colonyWorkforce(colony()).power;
    const consumer = () => colony().buildings.find(({ id }) => id === consumerId);
    const transitions = () => service.journal().flatMap((entry) =>
      'issue' in entry && entry.issue.code === 'no-energy' &&
      entry.issue.buildingId === consumerId ? [entry.kind] : [],
    );
    const advisor = () => ColonyDiagnostics.inspectColony(colony()).problems;
    const warning = { kind: 'no-energy', buildingId: consumerId, buildingType: BuildingType.Water };

    service.restoreSave(seed);
    expect(colony().stocks.energy).toBe(-18);
    expect(advisor()).toContainEqual(warning);
    expect(transitions()).toEqual([]);
    expect(service.build(planet, BuildingType.Power, 2)).toBeNull();
    expect(power().stations.get(bridgeId)?.reason).toBe('construction');
    expect(colony().stocks.energy).toBe(-18);
    vi.advanceTimersByTime(4000);
    expect(ColonyWorkforce.colonyWorkforce(colony()).baseCapacity).toBe(58n * ENERGY_SCALE);
    expect(colony().stocks.energy).toBe(2.8);
    expect(consumer()?.status).not.toBe(BuildingStatus.NoEnergy);
    expect(advisor()).not.toContainEqual(warning);
    expect(transitions()).toEqual(['problem-resolved']);

    const before = colony();
    expect(service.demolish(planet, bridgeId)).toBe(DemolitionError.Energy);
    expect(colony()).toBe(before);
    expect(service.toggleBuilding(planet, bridgeId)).toBeNull();
    expect(power().bonus).toBe(0n);
    expect(consumer()?.status).toBe(BuildingStatus.NoEnergy);
    expect(advisor()).toContainEqual(warning);
    vi.advanceTimersByTime(2000);
    expect(transitions()).toEqual(['problem-resolved', 'problem-started']);

    service.restoreSave(JSON.stringify(service.createSave(date)));
    expect(consumer()?.status).toBe(BuildingStatus.NoEnergy);
    expect(transitions()).toEqual(['problem-resolved', 'problem-started']);
    expect(service.toggleBuilding(planet, bridgeId)).toBeNull();
    expect(advisor()).not.toContainEqual(warning);
    expect(transitions()).toEqual(['problem-resolved', 'problem-started', 'problem-resolved']);

    const online = service.createSave(date);
    service.restoreSave({
      ...online, colonies: online.colonies.map((saved) => ({
        ...saved, satisfaction: NEUTRAL_SATISFACTION, stocks: { ...saved.stocks, population: 26 },
      })),
    });
    expect(colony().stocks.energy).toBeLessThan(0);
    expect(consumer()?.status).toBe(BuildingStatus.NoEnergy);
    expect(service.setWorkerPriority(planet, bridgeId, WorkerPriority.High)).toBeNull();
    expect(colony().stocks.energy).toBe(2.8);
    expect(consumer()?.status).not.toBe(BuildingStatus.NoEnergy);
    expect(service.setWorkerPriority(planet, bridgeId, WorkerPriority.Normal)).toBeNull();
    expect(consumer()?.status).toBe(BuildingStatus.NoEnergy);
    vi.advanceTimersByTime(2000);
    expect(colony().stocks.population).toBe(27);
    expect(colony().stocks.energy).toBe(2.8);
    expect(consumer()?.status).not.toBe(BuildingStatus.NoEnergy);

    expect(service.demolish(planet, 4)).toBeNull();
    expect(service.demolish(planet, 5)).toBeNull();
    expect(service.demolish(planet, bridgeId)).toBeNull();
    expect(power().bonus).toBe(0n);
    expect(colony().stocks.energy).toBe(2);
  });

  it('projects partial farm output consistently and keeps base supplies independent of workers', () => {
    const colony = completedColony(BuildingType.Base, BuildingType.Farm);
    colony.stocks.population = 1;
    colony.stocks.populationCapacity = 1;
    expect(ColonySimulation.foodEconomy(colony)).toEqual({ production: 1.7, consumption: 0.2, balance: 1.5 });
    expect(ColonySimulation.waterEconomy(colony).balance).toBe(-0.6);
    expect(ColonySimulation.advanceColony(colony, 0).stocks.food).toBe(101.5);
    const empty = { ...colony, stocks: { ...colony.stocks, population: 0, populationCapacity: 0 } };
    const result = ColonySimulation.advanceColony(empty, 0);
    expect(result.stocks.food).toBe(101);
    expect(result.stocks.water).toBe(160.5);
    expect(result.buildings[1].status).toBe(BuildingStatus.NoWorkers);
    expect(
      ColonySimulation.advanceColony(
        {
          ...result,
          stocks: { ...result.stocks, population: 1, populationCapacity: 1 },
        },
        2000,
      ).stocks.food,
    ).toBe(102.5);
  });

  it('boosts adjacent powered farms without extra water and stops production when water runs out', () => {
    const adjacent = completedColony(BuildingType.Base, BuildingType.Farm, BuildingType.Farm);
    adjacent.stocks.population = 12;
    adjacent.stocks.populationCapacity = 12;
    const distant = {
      ...adjacent, buildings: adjacent.buildings.map((building) =>
        building.id === 2 ? { ...building, tile: 4 } : building,
      ),
    };
    expect(ColonySimulation.foodEconomy(adjacent).production).toBe(9.4);
    expect(ColonySimulation.foodEconomy(distant).production).toBe(9);
    const boosted = ColonySimulation.advanceColony(adjacent, 2000);
    const ordinary = ColonySimulation.advanceColony(distant, 2000);
    expect(boosted.stocks.water).toBe(ordinary.stocks.water);
    expect(boosted.stocks.energy).toBe(ordinary.stocks.energy);
    expect(boosted.stocks.food - ordinary.stocks.food).toBeCloseTo(0.4);
    const dry = { ...adjacent, stocks: { ...adjacent.stocks, water: 0 } };
    expect(ColonySimulation.foodEconomy(dry).production).toBe(1);
    const partial = { ...adjacent, stocks: { ...adjacent.stocks, population: 9 } };
    expect(ColonySimulation.foodEconomy(partial).production).toBe(7.2);
    const unpowered = {
      ...adjacent,
      stocks: { ...adjacent.stocks, population: 18, populationCapacity: 18 },
      buildings: [...adjacent.buildings, { ...adjacent.buildings[1], id: 3, tile: 3 }],
    };
    expect(ColonySimulation.foodEconomy(unpowered).production).toBe(9.4);
    const result = ColonySimulation.advanceColony(unpowered, 2000);
    expect(result.buildings[3].status).toBe(BuildingStatus.NoEnergy);
  });

  it.each([
    { type: BuildingType.Minerals, resource: 'minerals', regular: 22, boosted: 23.2, partial: 17.1, limited: 11.2 },
    { type: BuildingType.Gas, resource: 'gas', regular: 10, boosted: 10.6, partial: 7.7, limited: 5.2 },
  ] as const)('boosts adjacent $resource mines without raising operating costs or exceeding reserves', ({
    type, resource, regular, boosted, partial, limited,
  }) => {
    const initial = completedColony(BuildingType.Base, type, type);
    const adjacent = { ...initial, deposits: { ...initial.deposits, [resource]: 100 } };
    adjacent.stocks.population = 12;
    adjacent.stocks.populationCapacity = 12;
    const distant = {
      ...adjacent, buildings: adjacent.buildings.map((building) =>
        building.id === 2 ? { ...building, tile: 4 } : building,
      ),
    };
    const before = ColonySimulation.advanceColony(distant, 2000);
    const after = ColonySimulation.advanceColony(adjacent, 2000);
    expect(100 - before.deposits[resource]).toBeCloseTo(regular);
    expect(100 - after.deposits[resource]).toBeCloseTo(boosted);
    expect(after.stocks.water).toBe(before.stocks.water);
    expect(after.stocks.energy).toBe(before.stocks.energy);
    expect(ColonySimulation.projectResourceSupply(adjacent).deposits[resource]).toBe(after.deposits[resource]);
    const short = { ...adjacent, stocks: { ...adjacent.stocks, population: 9 } };
    expect(100 - ColonySimulation.projectResourceSupply(short).deposits[resource]).toBeCloseTo(partial);

    const depleted = ColonySimulation.advanceColony({
      ...adjacent, deposits: { ...adjacent.deposits, [resource]: limited },
    }, 2000);
    expect(depleted.deposits[resource]).toBe(0);
    expect(depleted.buildings[2].status).toBe(BuildingStatus.Depleted);
  });

  it('uses the same water cluster output in the balance and in production, even from an empty stock', () => {
    const adjacent = completedColony(BuildingType.Base, BuildingType.Water, BuildingType.Water);
    adjacent.stocks.population = 6;
    adjacent.stocks.populationCapacity = 6;
    adjacent.stocks.water = 0;
    const distant = {
      ...adjacent, buildings: adjacent.buildings.map((building) =>
        building.id === 2 ? { ...building, tile: 4 } : building,
      ),
    };
    expect(ColonySimulation.waterEconomy(distant).production).toBe(24.5);
    expect(ColonySimulation.waterEconomy(adjacent).production).toBeCloseTo(25.7);
    const result = ColonySimulation.advanceColony(adjacent, 2000);
    expect(result.stocks.water).toBe(25.1);
    expect(result.stocks.energy).toBe(0);
    expect(ColonySimulation.projectResourceSupply(adjacent).water.remaining).toBe(result.stocks.water);

    const short = { ...adjacent, stocks: { ...adjacent.stocks, population: 4 } };
    expect(ColonySimulation.waterEconomy(short).production).toBeCloseTo(16.9);
    const overloaded = {
      ...adjacent,
      stocks: { ...adjacent.stocks, population: 9 },
      buildings: [...adjacent.buildings, { ...adjacent.buildings[2], id: 3, tile: 3 }],
    };
    expect(ColonySimulation.waterEconomy(overloaded).production).toBeCloseTo(25.7);
    expect(ColonySimulation.advanceColony(overloaded, 2000).buildings[3].status).toBe(BuildingStatus.NoEnergy);
  });

  it('does not form mixed clusters from adjacent mineral and gas mines', () => {
    const colony = completedColony(BuildingType.Base, BuildingType.Minerals, BuildingType.Gas);
    colony.stocks.population = 12;
    const { deposits } = ColonySimulation.projectResourceSupply(colony);
    expect(colony.deposits.minerals - deposits.minerals).toBe(11);
    expect(colony.deposits.gas - deposits.gas).toBe(5);
  });

  it('rebuilds passive housing capacity on load, adds the bonus at completion and removes it on demolition', () => {
    const planet = planets()[1];
    const date = new Date();
    const seed: GameSave = {
      ...service.createSave(date),
      gameTime: 10000,
      lastProductionTick: 10000,
      nextBuildingId: 5,
      colonies: [{
        planetId: planet.id, taxRate: TaxRate.Normal, growthHalfStep: false,
        satisfaction: NEUTRAL_SATISFACTION,
        stocks: { population: 12, water: 160, food: 100, minerals: 240, gas: 120 },
        deposits: { minerals: 1000, gas: 1000 },
        buildings: [BuildingType.Base, BuildingType.Housing, BuildingType.Housing, BuildingType.Housing]
          .map((type, index) => ({
            id: index + 1, tile: index, type, enabled: true, completed: index !== 3,
            startedAt: index === 0 ? 0 : 4000, completesAt: index === 0 ? 4000 : index === 3 ? 12000 : 10000,
            disabledByFinance: false, workerPriority: WorkerPriority.Normal,
          })),
      }],
    };
    const colony = () => service.colonies()[planet.id];
    service.restoreSave(seed);
    expect(colony().stocks.populationCapacity).toBe(47);
    expect(colony().buildings[2].status).toBe(BuildingStatus.NoEnergy);
    vi.advanceTimersByTime(2000);
    expect(colony().stocks.populationCapacity).toBe(71);
    service.restoreSave(JSON.stringify(service.createSave(date)));
    expect(colony().stocks.populationCapacity).toBe(71);
    expect(service.demolish(planet, 3)).toBeNull();
    expect(colony().stocks.populationCapacity).toBe(45);
  });

  it('scales power with staffing, sheds newest consumers, and restores them automatically', () => {
    const colony = completedColony(
      BuildingType.Base,
      BuildingType.Minerals,
      BuildingType.Gas,
      BuildingType.Farm,
      BuildingType.Water,
      BuildingType.Power,
    );
    colony.stocks.population = 24;
    colony.stocks.populationCapacity = 24;
    const result = ColonySimulation.advanceColony(colony, 0);
    expect(result.stocks.energy).toBe(-2);
    expect(result.buildings[4].status).toBe(BuildingStatus.NoEnergy);
    expect(result.stocks.water).toBe(155.1);
    expect(result.stocks.minerals).toBe(251);
    expect(result.stocks.gas).toBe(125);
    expect(ColonySimulation.waterEconomy(colony).production).toBe(0.5);
    expect(ColonySimulation.foodEconomy(colony).production).toBe(5);
    const reverse = ColonySimulation.advanceColony({ ...colony, buildings: [...colony.buildings].reverse() }, 0);
    expect(reverse.stocks).toEqual(result.stocks);
    expect(reverse.buildings.map((building) => building.status).reverse()).toEqual(
      result.buildings.map((building) => building.status),
    );
    const lower = ColonySimulation.advanceColony(
      {
        ...result,
        stocks: { ...result.stocks, population: 21, populationCapacity: 21 },
      },
      2000,
    );
    expect(lower.stocks.energy).toBe(-10);
    expect(lower.buildings[3].status).toBe(BuildingStatus.NoEnergy);
    const restored = ColonySimulation.advanceColony(
      {
        ...lower,
        stocks: { ...lower.stocks, population: 27, populationCapacity: 27 },
      },
      4000,
    );
    expect(restored.stocks.energy).toBe(6);
    expect(restored.buildings.every((building) => building.status === BuildingStatus.Working)).toBe(
      true,
    );
    expect(restored.stocks.water).toBe(lower.stocks.water + 6.8);
    expect(BuildingRules.buildProblem(result, 2000, BuildingCatalogue.BUILDINGS_BY_TYPE[BuildingType.Water])).toBe('energy');
    expect(BuildingRules.buildProblem(result, 2000, BuildingCatalogue.BUILDINGS_BY_TYPE[BuildingType.Power])).toBeNull();
    expect(DemolitionRules.demolitionProblem(result, result.buildings[5].id)).toBe(DemolitionError.Energy);
  });
});
