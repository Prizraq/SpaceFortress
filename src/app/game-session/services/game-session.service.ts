import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import * as BuildingCatalogue from '../../planet/models/class/building-constants';
import { PRODUCTION_INTERVAL_MS } from '../../planet/models/class/colony-constants';
import * as BuildingRules from '../../planet/domain/building-rules';
import * as DemolitionRules from '../../planet/domain/demolition-rules';
import * as GameSaveValidation from '../../game-save/domain/game-save-validation';
import * as ColonySimulation from '../../planet/domain/colony-simulation';
import { housingClusters } from '../../planet/domain/building-clusters';
import { BuildError } from '../../planet/models/enum/build-error';
import { BuildingOperationError } from '../../planet/models/enum/building-operation-error';
import { BuildingStatus } from '../../planet/models/enum/building-status';
import { BuildingType } from '../../planet/models/enum/building-type';
import { DemolitionError } from '../../planet/models/enum/demolition-error';
import { WorkerPriority } from '../../planet/models/enum/worker-priority';
import { isTaxRate, isWorkerPriority } from '../../planet/helpers/colony-option-guards';
import { BuildingDefinition } from '../../planet/models/interface/building-definition';
import { Colony } from '../../planet/models/interface/colony';
import { GAME_SAVE_VERSION } from '../../game-save/models/class/game-save-constants';
import type { GameSave } from '../../game-save/models/interface/game-save';
import { PlacedBuilding } from '../../planet/models/interface/placed-building';
import { Planet } from '../../shared/models/interface/planet';
import { PlanetService } from '../../shared/services/planet.service';
import * as ColonyFinance from '../../planet/domain/colony-finances';
import * as SessionMaintenance from '../domain/session-maintenance';
import * as SessionJournal from '../domain/session-journal';
import { researchBonuses, technology } from '../../research/domain/research-catalogue';
import * as ResearchRules from '../../research/domain/research-rules';
import { freezeResearch } from '../../research/helpers/research-snapshot';
import { EMPTY_RESEARCH, RESEARCH_RESOURCE_KEYS } from '../../research/models/class/research-constants';
import type { ResearchId } from '../../research/models/interface/research-id';
import * as ShipyardRules from '../../shipyard/domain/shipyard-rules';
import { ShipyardConstants } from '../../shipyard/models/class/shipyard-constants';
import { freezeSpaceshipState } from '../../shipyard/helpers/shipyard-snapshot';
import type { SpaceshipFlight } from '../../shipyard/models/interface/spaceship-flight';
import type { TradeFlight } from '../../shipyard/models/interface/trade-flight';
import type { SpaceshipType } from '../../shipyard/models/enum/spaceship-type';
import { SpaceshipType as SpaceshipTypeValue } from '../../shipyard/models/enum/spaceship-type';
import type { SessionState } from '../models/interface/session-state';
import type { TradeCargo } from '../../shipyard/models/interface/trade-cargo';
import { cargoSpace, validTradeCargo } from '../../shipyard/domain/trade-cargo';
import * as TradeRouteRules from '../../shipyard/domain/trade-route-rules';
import type { TradeRoute } from '../../shipyard/models/interface/trade-route';
import { GamePresentationService } from '../../localization/services/game-presentation.service';
import type { ResearchProblem, ResearchStopProblem, ShipyardProblem, ColonizationProblem, RecallFlightProblem } from '../models/interface/operation-problems';

@Injectable({ providedIn: 'root' })
export class GameSessionService {
  private readonly document = inject(DOCUMENT);
  private readonly planetFactory = inject(PlanetService);
  private readonly presentation = inject(GamePresentationService);
  private readonly sessionState = signal(this.initialSession());
  private readonly hiddenState = signal(this.document.visibilityState === 'hidden');
  private readonly systemPausedState = signal(true);
  private lastSample = performance.now();

  readonly credits = computed(
    () => this.sessionState().credits + this.sessionState().creditRemainder / 100,
  );
  readonly wholeCredits = computed(() => this.sessionState().credits);
  readonly creditRemainder = computed(() => this.sessionState().creditRemainder);
  readonly maintenanceShortfall = computed(() => this.sessionState().maintenanceShortfall / 100);
  readonly finances = computed(() => ColonyFinance.sessionFinances(Object.values(this.colonies())));
  readonly colonyFinances = computed(
    () => this.finances().colonies,
  );
  readonly planets = computed(() => this.sessionState().planets);
  readonly colonies = computed(() => this.sessionState().colonies);
  readonly journal = computed(() => this.sessionState().journal.entries);
  readonly research = computed(() => this.sessionState().research);
  readonly laboratories = computed(() => ResearchRules.laboratories(Object.values(this.colonies())));
  readonly spaceships = computed(() => this.sessionState().spaceships);
  readonly shipyards = computed(() => ShipyardRules.shipyards(Object.values(this.colonies())));
  readonly tradeRoutes = computed(() => this.sessionState().spaceships.routes ?? []);
  readonly availableRouteStarts = computed(() =>
    TradeRouteRules.availableRouteStartColonies(this.spaceships(), Object.values(this.colonies())),
  );
  readonly clock = computed(() => this.sessionState().gameTime);
  readonly manualPaused = computed(() => this.sessionState().manualPaused);
  readonly tabHidden = this.hiddenState.asReadonly();
  readonly systemPaused = this.systemPausedState.asReadonly();
  readonly paused = computed(() => this.manualPaused() || this.tabHidden() || this.systemPaused());
  readonly catalogue = BuildingCatalogue.BUILDING_CATALOGUE;
  readonly gridSize = ColonySimulation.gridSize;
  yieldFor(planet: Planet, definition: BuildingDefinition): number {
    return ColonySimulation.productionYield(planet, definition, this.colonies()[planet.id]?.researchBonuses?.[definition.type]);
  }

  constructor() {
    const timer = setInterval(() => this.tick(), PRODUCTION_INTERVAL_MS);
    const visibilityChanged = () => {
      this.tick();
      this.hiddenState.set(this.document.visibilityState === 'hidden');
    };
    this.document.addEventListener('visibilitychange', visibilityChanged);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      this.document.removeEventListener('visibilitychange', visibilityChanged);
    });
  }

  setManualPaused(paused: boolean): void {
    this.tick();
    this.sessionState.update((state) => ({ ...state, manualPaused: paused }));
  }

  setTaxRate(planet: Planet, rate: string): 'paused' | 'colony-missing' | 'invalid-tax-rate' | null {
    this.tick();
    if (this.paused()) return 'paused';
    const colony = this.colonies()[planet.id];
    if (!colony) return 'colony-missing';
    if (!isTaxRate(rate)) return 'invalid-tax-rate';
    if (colony.taxRate === rate) return null;
    const next = Object.freeze({ ...colony, taxRate: rate });
    this.sessionState.update((state) => this.withColony(state, next));
    return null;
  }

  setSystemPaused(paused: boolean): void {
    this.tick();
    this.systemPausedState.set(paused);
  }

  private initialSession(): SessionState {
    return {
      credits: 2000,
      creditRemainder: 0,
      maintenanceShortfall: 0,
      planets: Object.freeze(this.planetFactory.getPlanets().map(ColonySimulation.freezePlanet)),
      colonies: Object.freeze({}),
      journal: SessionJournal.initialize({}),
      research: EMPTY_RESEARCH,
      spaceships: ShipyardConstants.EMPTY_SPACESHIP_STATE,
      gameTime: 0,
      lastProductionTick: 0,
      nextBuildingId: 1,
      manualPaused: false,
    };
  }

  resetSession(): void {
    const wasSystemPaused = this.systemPaused();
    this.setSystemPaused(true);
    try {
      this.sessionState.set(this.initialSession());
    } finally {
      this.lastSample = performance.now();
      this.hiddenState.set(this.document.visibilityState === 'hidden');
      this.systemPausedState.set(wasSystemPaused);
    }
  }

  createSave(savedAt: Date): GameSave {
    const timestamp = savedAt.toISOString();
    this.tick();
    const state = this.sessionState();
    const colonies = Object.values(state.colonies);
    return {
      version: GAME_SAVE_VERSION,
      savedAt: timestamp,
      gameTime: state.gameTime,
      lastProductionTick: state.lastProductionTick,
      credits: state.credits,
      creditRemainder: state.creditRemainder,
      maintenanceShortfall: state.maintenanceShortfall,
      planets: state.planets.map((planet) => ({
        id: planet.id,
        name: planet.nameOverride ?? planet.name,
        radius: planet.radius,
        distanceFromSun: planet.distanceFromSun,
        orbitalPeriod: planet.orbitalPeriod,
        mass: planet.mass,
        gravity: planet.gravity,
        athmosphere: planet.athmosphere,
        resourses: {
          water: planet.resourses.water,
          minerals: planet.resourses.minerals,
          gas: planet.resourses.gas,
        },
      })),
      colonies: colonies.map((colony) => ({
        planetId: colony.planet.id,
        taxRate: colony.taxRate,
        growthHalfStep: colony.growthHalfStep,
        satisfaction: {
          current: colony.satisfaction.current,
          waterShortage: colony.satisfaction.waterShortage,
          foodShortage: colony.satisfaction.foodShortage,
        },
        stocks: {
          minerals: colony.stocks.minerals,
          water: colony.stocks.water,
          food: colony.stocks.food,
          gas: colony.stocks.gas,
          population: colony.stocks.population,
        },
        deposits: { minerals: colony.deposits.minerals, gas: colony.deposits.gas },
        buildings: colony.buildings.map((building) => ({
          id: building.id,
          type: building.type,
          tile: building.tile,
          startedAt: building.startedAt,
          completesAt: building.completesAt,
          completed: building.completed,
          enabled: building.enabled,
          workerPriority: building.workerPriority,
          disabledByFinance: building.disabledByFinance ?? false,
        })),
      })),
      journal: state.journal.entries.map((entry) => SessionJournal.copyEntry(entry)),
      research: state.research,
      spaceships: state.spaceships,
      nextBuildingId: state.nextBuildingId,
      manualPaused: state.manualPaused,
    };
  }

  restoreSave(input: unknown): void {
    const save = GameSaveValidation.readGameSave(input);
    const wasSystemPaused = this.systemPaused();
    this.setSystemPaused(true);
    try {
      const standardPlanets = this.planetFactory.getPlanets();
      const planets = Object.freeze(save.planets.map((savedPlanet) => {
        const standardPlanet = standardPlanets.find((planet) => planet.id === savedPlanet.id);
        const nameOverride = standardPlanet && savedPlanet.name !== standardPlanet.name
          ? savedPlanet.name
          : undefined;
        return ColonySimulation.freezePlanet({
          id: savedPlanet.id,
          name: nameOverride ?? standardPlanet?.name ?? savedPlanet.name,
          nameOverride,
          radius: savedPlanet.radius,
          distanceFromSun: savedPlanet.distanceFromSun,
          orbitalPeriod: savedPlanet.orbitalPeriod,
          mass: savedPlanet.mass,
          gravity: savedPlanet.gravity,
          athmosphere: savedPlanet.athmosphere,
          resourses: savedPlanet.resourses,
        });
      }));
      const byId = new Map(planets.map((planet) => [planet.id, planet]));
      const colonies: Record<string, Colony> = {};
      const bonuses = researchBonuses(save.research.completed);
      for (const saved of save.colonies) {
        const planet = byId.get(saved.planetId);
        if (!planet) throw new Error(`Missing validated planet: ${saved.planetId}`);
        const colony = ColonySimulation.recalculateColony({
          planet,
          taxRate: saved.taxRate,
          growthHalfStep: saved.growthHalfStep,
          satisfaction: saved.satisfaction,
          ...(save.research.completed.length ? { researchBonuses: bonuses } : {}),
          stocks: {
            minerals: saved.stocks.minerals,
            water: saved.stocks.water,
            food: saved.stocks.food,
            gas: saved.stocks.gas,
            population: saved.stocks.population,
            energy: 0,
            populationCapacity: 0,
          },
          deposits: { minerals: saved.deposits.minerals, gas: saved.deposits.gas },
          buildings: saved.buildings.map((building) => ({
            id: building.id,
            type: building.type,
            tile: building.tile,
            startedAt: building.startedAt,
            completesAt: building.completesAt,
            completed: building.completed,
            enabled: building.enabled,
            workerPriority: building.workerPriority,
            disabledByFinance: building.disabledByFinance,
            status: BuildingStatus.Working,
          })),
        });
        Object.defineProperty(colonies, saved.planetId, { value: colony, enumerable: true });
      }
      this.sessionState.set({
        credits: save.credits,
        creditRemainder: save.creditRemainder,
        maintenanceShortfall: save.maintenanceShortfall,
        planets,
        colonies: Object.freeze(colonies),
        journal: SessionJournal.initialize(colonies, save.journal),
        research: freezeResearch(save.research),
        spaceships: freezeSpaceshipState(save.spaceships),
        gameTime: save.gameTime,
        lastProductionTick: save.lastProductionTick,
        nextBuildingId: save.nextBuildingId,
        manualPaused: save.manualPaused,
      });
    } finally {
      this.lastSample = performance.now();
      this.hiddenState.set(this.document.visibilityState === 'hidden');
      this.systemPausedState.set(wasSystemPaused);
    }
  }

  openPlanet(planet: Planet): void {
    this.tick();
    if (this.colonies()[planet.id]) return;
    const state = this.sessionState();
    const source = state.planets.find((known) => known.id === planet.id) ?? ColonySimulation.freezePlanet(planet);
    const initial = ColonySimulation.createColony(source);
    const colony = state.research.completed.length
      ? ColonySimulation.freezeColony({ ...initial, researchBonuses: researchBonuses(state.research.completed) })
      : initial;
    this.sessionState.set({
      ...this.withColony(state, colony),
      planets: state.planets.includes(source)
        ? state.planets
        : Object.freeze([...state.planets, source]),
    });
  }

  viewPlanet(planet: Planet): void {
    if (Object.keys(this.colonies()).length === 0) this.openPlanet(planet);
    else this.tick();
  }

  private withColony(state: SessionState, colony: Colony): SessionState {
    const colonies = Object.freeze({ ...state.colonies, [colony.planet.id]: colony });
    return { ...state, colonies, journal: SessionJournal.advance(state.journal, colonies, state.gameTime) };
  }

  definition(type: BuildingType): BuildingDefinition {
    return BuildingCatalogue.BUILDINGS_BY_TYPE[type];
  }

  buildProblem(planet: Planet, type: BuildingType): BuildError | null {
    if (this.paused()) return BuildError.Paused;
    if (!Number.isSafeInteger(this.sessionState().nextBuildingId + 1))
      return BuildError.IdExhausted;
    const colony = this.colonies()[planet.id];
    if (!colony) return BuildError.ColonyMissing;
    if (
      (type === BuildingType.Shipyard && !this.research().completed.includes('shipyard')) ||
      (type === BuildingType.Spaceport && !this.research().completed.includes('spaceport'))
    )
      return BuildError.TechnologyRequired;
    return BuildingRules.buildProblem(
      colony,
      this.sessionState().credits,
      this.definition(type),
    );
  }

  build(planet: Planet, type: BuildingType, tile: number): BuildError | null {
    this.tick();
    const problem = this.buildProblem(planet, type);
    if (problem) return problem;
    const colony = this.colonies()[planet.id];
    if (!Number.isInteger(tile) || tile < 0 || tile >= ColonySimulation.gridSize(colony.planet.radius) ** 2)
      return BuildError.InvalidTile;
    if (colony.buildings.some((building) => building.tile === tile)) return BuildError.Occupied;
    const definition = this.definition(type);
    const state = this.sessionState();
    const building = this.constructionSite(type, tile);
    const next = ColonySimulation.freezeColony(
      ColonySimulation.recalculateColonyWorkforce({
        ...colony,
        stocks: {
          ...colony.stocks,
          minerals: colony.stocks.minerals - definition.costMinerals,
          water: Math.round((colony.stocks.water - definition.costWater) * 10) / 10,
          gas: colony.stocks.gas - definition.costGas,
        },
        buildings: [...colony.buildings, building],
      }),
    );
    this.sessionState.set({
      ...this.withColony(state, next),
      credits: state.credits - definition.costCredits,
      nextBuildingId: state.nextBuildingId + 1,
    });
    return null;
  }

  private constructionSite(type: BuildingType, tile: number): PlacedBuilding {
    const now = this.clock();
    return {
      id: this.sessionState().nextBuildingId,
      type,
      tile,
      startedAt: now,
      completesAt: now + this.definition(type).buildTime * 1000,
      completed: false,
      enabled: true,
      workerPriority: WorkerPriority.Normal,
      disabledByFinance: false,
      status: BuildingStatus.Construction,
    };
  }

  constructionForecast(planet: Planet, type: BuildingType, tile: number) {
    const colony = this.colonies()[planet.id];
    if (!colony || !Number.isInteger(tile) || tile < 0 ||
      tile >= this.gridSize(planet.radius) ** 2 || colony.buildings.some((building) => building.tile === tile))
      return null;
    const site = this.constructionSite(type, tile);
    return { id: site.id, colony: { ...colony, buildings: [...colony.buildings, { ...site, completed: true }] } };
  }

  demolitionProblem(planet: Planet, buildingId: number): DemolitionError | null {
    if (this.paused()) return DemolitionError.Paused;
    const colony = this.colonies()[planet.id];
    if (colony?.buildings.some((building) => building.id === buildingId) &&
      ResearchRules.assignedProject(this.research(), buildingId)) return DemolitionError.ResearchActive;
    if (this.spaceships().projects.some((project) => project.shipyardId === buildingId))
      return DemolitionError.ShipyardActive;
    const building = colony?.buildings.find((placed) => placed.id === buildingId);
    if (building?.completed && building.type === BuildingType.Spaceport &&
      TradeRouteRules.routeUsesColony(this.spaceships(), planet.id) &&
      !colony.buildings.some((placed) =>
        placed.id !== buildingId &&
        placed.completed &&
        placed.type === BuildingType.Spaceport,
      ))
      return DemolitionError.TradeRouteActive;
    return DemolitionRules.demolitionProblem(colony, buildingId);
  }

  toggleBuilding(planet: Planet, buildingId: number): BuildingOperationError | null {
    const before = this.colonies()[planet.id]?.buildings.find((placed) => placed.id === buildingId);
    this.tick();
    if (this.paused()) return BuildingOperationError.Paused;
    const colony = this.colonies()[planet.id];
    if (!colony) return BuildingOperationError.ColonyMissing;
    const building = colony.buildings.find((placed) => placed.id === buildingId);
    if (!building || !before) return BuildingOperationError.BuildingMissing;
    if (building.type === BuildingType.Base || building.type === BuildingType.Housing)
      return BuildingOperationError.Protected;
    if (!building.completed) return BuildingOperationError.Construction;
    const next = ColonySimulation.freezeColony(
      ColonySimulation.recalculateColonyWorkforce({
        ...colony,
        buildings: colony.buildings.map((placed) =>
          placed.id === buildingId
            ? { ...placed, enabled: !before.enabled, disabledByFinance: false }
            : placed,
        ),
      }),
    );
    this.sessionState.update((state) => this.withColony(state, next));
    return null;
  }

  setWorkerPriority(
    planet: Planet,
    buildingId: number,
    priority: string,
  ): BuildingOperationError | null {
    this.tick();
    if (this.paused()) return BuildingOperationError.Paused;
    if (!isWorkerPriority(priority)) return BuildingOperationError.InvalidWorkerPriority;
    const colony = this.colonies()[planet.id];
    if (!colony) return BuildingOperationError.ColonyMissing;
    const building = colony.buildings.find((placed) => placed.id === buildingId);
    if (!building) return BuildingOperationError.BuildingMissing;
    if (building.workerPriority === priority) return null;
    const next = ColonySimulation.freezeColony(
      ColonySimulation.recalculateColonyWorkforce({
        ...colony,
        buildings: colony.buildings.map((placed) =>
          placed === building ? { ...placed, workerPriority: priority } : placed,
        ),
      }),
    );
    this.sessionState.update((state) => this.withColony(state, next));
    return null;
  }

  demolish(planet: Planet, buildingId: number): DemolitionError | null {
    this.tick();
    const problem = this.demolitionProblem(planet, buildingId);
    if (problem) return problem;
    const colony = this.colonies()[planet.id];
    const building = colony.buildings.find((building) => building.id === buildingId);
    if (!building) return DemolitionError.BuildingMissing;
    const stocks = { ...colony.stocks };
    this.definition(building.type).demolish(stocks, building.completed);
    const remaining = { ...colony, stocks, buildings: colony.buildings.filter((placed) => placed.id !== buildingId) };
    if (building.type === BuildingType.Housing && building.completed) {
      stocks.populationCapacity += housingClusters(remaining).bonus - housingClusters(colony).bonus;
    }
    const next = ColonySimulation.freezeColony(
      ColonySimulation.recalculateColonyWorkforce(remaining),
    );
    this.sessionState.update((state) => this.withColony(state, next));
    return null;
  }

  startResearch(id: ResearchId, labId: number): ResearchProblem | null {
    this.tick();
    const state = this.sessionState();
    const definition = technology(id);
    const lab = this.laboratories().find((item) => item.id === labId);
    const problem = ResearchRules.startProblem(state.research, definition, lab, this.paused());
    if (problem) return problem;
    if (!lab || !definition.research) throw new Error('Validated research assignment is missing its lab or specification.');
    const { cost } = definition.research;
    const stocks = { ...lab.colony.stocks };
    for (const resource of RESEARCH_RESOURCE_KEYS) stocks[resource] -= cost[resource];
    const colony = ColonySimulation.freezeColony({ ...lab.colony, stocks });
    this.sessionState.set({
      ...this.withColony(state, colony),
      research: ResearchRules.assignLab(state.research, id, labId, cost, state.gameTime),
    });
    return null;
  }

  stopResearch(labId: number): ResearchStopProblem | null {
    this.tick();
    if (this.paused()) return { code: 'paused' };
    const state = this.sessionState();
    const project = ResearchRules.assignedProject(state.research, labId);
    const assignment = project?.labs.find((item) => item.labId === labId);
    const lab = this.laboratories().find((item) => item.id === labId);
    if (!project || !assignment || !lab) return { code: 'assignment-missing' };
    const refund = ResearchRules.refundFor(project, assignment.paid);
    const stocks = { ...lab.colony.stocks };
    for (const resource of RESEARCH_RESOURCE_KEYS) {
      const current = stocks[resource];
      const tenths = Math.round(current * 10);
      stocks[resource] = tenths / 10 === current
        ? (tenths + Math.round(refund[resource] * 10)) / 10 : current + refund[resource];
    }
    const colony = ColonySimulation.freezeColony({ ...lab.colony, stocks });
    this.sessionState.set({
      ...this.withColony(state, colony),
      research: ResearchRules.withdrawLab(state.research, project, labId),
    });
    return null;
  }

  startSpaceship(type: SpaceshipType, colonyId: string): ShipyardProblem | null {
    this.tick();
    const state = this.sessionState();
    const colonyYards = this.shipyards().filter((facility) => facility.colony.planet.id === colonyId);
    const busyIds = new Set(state.spaceships.projects.map((project) => project.shipyardId));
    const facility = colonyYards.find((item) => item.efficiency > 0 && !busyIds.has(item.id)) ??
      colonyYards.find((item) => !busyIds.has(item.id)) ?? colonyYards[0];
    const problem = ShipyardRules.startProblem(
      type, facility, colonyYards.length > 0 && colonyYards.every((item) => busyIds.has(item.id)),
      facility?.colony.stocks, state.credits, this.paused(), state.research.completed,
      ShipyardConstants.RESEARCH_BY_SPACESHIP[type],
    );
    if (problem) return problem;
    if (!facility) throw new Error('Validated shipyard assignment is missing its facility.');
    if (!Number.isSafeInteger(state.spaceships.nextId + 1))
      return { code: 'id-exhausted' };
    const definition = ShipyardConstants.SPACESHIPS[type];
    const stocks = {
      ...facility.colony.stocks,
      minerals: facility.colony.stocks.minerals - definition.cost.minerals,
      water: Math.round((facility.colony.stocks.water - definition.cost.water) * 10) / 10,
      gas: facility.colony.stocks.gas - definition.cost.gas,
    };
    const colony = ColonySimulation.freezeColony({ ...facility.colony, stocks });
    this.sessionState.set({
      ...this.withColony(state, colony),
      credits: state.credits - definition.cost.credits,
      spaceships: ShipyardRules.assignSpaceship(state.spaceships, type, facility, state.gameTime),
    });
    return null;
  }

  cancelSpaceship(projectId: number): ShipyardProblem | null {
    this.tick();
    if (this.paused()) return { code: 'paused' };
    const state = this.sessionState();
    const project = state.spaceships.projects.find((item) => item.id === projectId);
    if (!project) return { code: 'project-missing' };
    const colony = state.colonies[project.colonyId];
    if (!colony) return { code: 'colony-missing' };
    const refund = ShipyardRules.refundFor(project);
    const stocks = { ...colony.stocks };
    stocks.minerals += refund.minerals;
    stocks.water = Math.round((stocks.water + refund.water) * 10) / 10;
    stocks.gas += refund.gas;
    this.sessionState.set({
      ...this.withColony(state, ColonySimulation.freezeColony({ ...colony, stocks })),
      credits: state.credits + refund.credits,
      spaceships: freezeSpaceshipState({
        ...state.spaceships,
        projects: state.spaceships.projects.filter((item) => item.id !== projectId),
      }),
    });
    return null;
  }

  colonizationProblem(destinationPlanetId: string): ColonizationProblem | null {
    this.tick();
    if (this.paused()) return { code: 'paused' };
    if (this.colonies()[destinationPlanetId]) return { code: 'already-colonized' };
    if ((this.sessionState().spaceships.flights ?? []).some((flight) =>
      flight.mission === 'colonize' &&
      !flight.recalling &&
      flight.destinationPlanetId === destinationPlanetId,
    ))
      return { code: 'flight-already-destined' };
    const ship = this.sessionState().spaceships.ships.find((item) =>
      item.type === SpaceshipTypeValue.Colony,
    );
    if (!ship) return { code: 'colony-ship-missing' };
    const origin = this.colonies()[ship.colonyId];
    if (!origin) return { code: 'origin-missing' };
    const cost = ShipyardConstants.SPACESHIPS[SpaceshipTypeValue.Colony].launchCostGas;
    if (origin.stocks.gas < cost)
      return { code: 'launch-gas-insufficient', cost };
    return null;
  }

  startColonization(destinationPlanetId: string): ColonizationProblem | null {
    const problem = this.colonizationProblem(destinationPlanetId);
    if (problem) return problem;
    const state = this.sessionState();
    const ship = state.spaceships.ships.find((item) => item.type === SpaceshipTypeValue.Colony);
    if (!ship) return { code: 'colony-ship-missing' };
    const origin = state.colonies[ship.colonyId];
    const destination = state.planets.find((planet) => planet.id === destinationPlanetId);
    if (!origin) return { code: 'planet-missing', role: 'origin' };
    if (!destination) return { code: 'planet-missing', role: 'destination' };
    const definition = ShipyardConstants.SPACESHIPS[SpaceshipTypeValue.Colony];
    const distance = Math.abs(origin.planet.distanceFromSun - destination.distanceFromSun);
    const duration = 40000 + Math.round(distance * 13500);
    const stockpile = {
      ...origin.stocks,
      gas: origin.stocks.gas - definition.launchCostGas,
    };
    const flight = freezeSpaceshipState({
      ...state.spaceships,
      ships: state.spaceships.ships.filter((item) => item.id !== ship.id),
    });
    const flights = Object.freeze([
      ...(flight.flights ?? []),
      Object.freeze({
        id: ship.id,
        type: SpaceshipTypeValue.Colony,
        mission: 'colonize' as const,
        originPlanetId: ship.colonyId,
        destinationPlanetId,
        startedAt: state.gameTime,
        arrivesAt: state.gameTime + duration,
        recalling: false,
      }),
    ]);
    this.sessionState.set({
      ...this.withColony(state, ColonySimulation.freezeColony({ ...origin, stocks: stockpile })),
      spaceships: freezeSpaceshipState({ ...flight, flights }),
    });
    return null;
  }

  createTradeRoute(
    originPlanetId: string,
    spaceshipId: number,
    stops: readonly string[],
    cargoByLeg: readonly TradeCargo[],
    cyclic: boolean,
  ): string | null {
    this.tick();
    if (this.paused()) return 'Игра на пауза.';
    const state = this.sessionState();
    const problem = TradeRouteRules.validateTradeRoute(
      state.spaceships,
      originPlanetId,
      spaceshipId,
      stops,
      cargoByLeg,
      cyclic,
      Object.values(state.colonies),
    );
    if (problem) return problem;
    const nextRouteId = state.spaceships.nextRouteId ?? 1;
    if (!Number.isSafeInteger(nextRouteId + 1))
      return 'Исчерпан безопасный диапазон идентификаторов маршрутов.';
    const route: TradeRoute = Object.freeze({
      id: nextRouteId,
      spaceshipId,
      originPlanetId,
      stops: Object.freeze([...stops]),
      cargoByLeg: Object.freeze(cargoByLeg.map((cargo) => Object.freeze({ ...cargo }))),
      cyclic,
      paused: false,
    });
    this.sessionState.set({
      ...state,
      spaceships: freezeSpaceshipState({
        ...state.spaceships,
        routes: Object.freeze([...(state.spaceships.routes ?? []), route]),
        nextRouteId: nextRouteId + 1,
      }),
    });
    this.executeTradeRoutes();
    return null;
  }

  editTradeRoute(
    routeId: number,
    stops: readonly string[],
    cargoByLeg: readonly TradeCargo[],
    cyclic: boolean,
  ): string | null {
    this.tick();
    if (this.paused()) return 'Игра на пауза.';
    const state = this.sessionState();
    const route = (state.spaceships.routes ?? []).find((item) => item.id === routeId);
    if (!route) return 'Торговый маршрут больше не найден.';
    const problem = TradeRouteRules.validateTradeRoute(
      state.spaceships,
      route.originPlanetId,
      route.spaceshipId,
      stops,
      cargoByLeg,
      cyclic,
      Object.values(state.colonies),
      routeId,
    );
    if (problem) return problem;
    const updated: TradeRoute = Object.freeze({
      ...route,
      stops: Object.freeze([...stops]),
      cargoByLeg: Object.freeze(cargoByLeg.map((cargo) => Object.freeze({ ...cargo }))),
      cyclic,
    });
    this.sessionState.set({
      ...state,
      spaceships: freezeSpaceshipState({
        ...state.spaceships,
        routes: Object.freeze((state.spaceships.routes ?? []).map((item) =>
          item.id === routeId ? updated : item,
        )),
      }),
    });
    this.executeTradeRoutes();
    return null;
  }

  setTradeRoutePaused(routeId: number, paused: boolean): string | null {
    const state = this.sessionState();
    if (!this.tradeRoutes().some((route) => route.id === routeId))
      return 'Торговый маршрут больше не найден.';
    this.sessionState.set({
      ...state,
      spaceships: freezeSpaceshipState({
        ...state.spaceships,
        routes: Object.freeze((state.spaceships.routes ?? []).map((route) =>
          route.id === routeId
            ? Object.freeze({ ...route, paused, nextCheckAt: undefined })
            : route,
        )),
      }),
    });
    if (!paused) this.executeTradeRoutes();
    return null;
  }

  toggleTradeRoutePaused(routeId: number): string | null {
    const route = this.tradeRoutes().find((item) => item.id === routeId);
    return route ? this.setTradeRoutePaused(routeId, !route.paused) : 'Торговый маршрут больше не найден.';
  }

  pauseTradeRoute(routeId: number): string | null {
    return this.setTradeRoutePaused(routeId, true);
  }

  resumeTradeRoute(routeId: number): string | null {
    return this.setTradeRoutePaused(routeId, false);
  }

  deleteTradeRoute(routeId: number): string | null {
    const state = this.sessionState();
    if (!this.tradeRoutes().some((route) => route.id === routeId))
      return 'Торговый маршрут больше не найден.';
    this.sessionState.set({
      ...state,
      spaceships: freezeSpaceshipState({
        ...state.spaceships,
        routes: Object.freeze((state.spaceships.routes ?? []).filter((route) => route.id !== routeId)),
      }),
    });
    return null;
  }

  removeTradeRoute(routeId: number): string | null {
    return this.deleteTradeRoute(routeId);
  }

  tradeProblem(originPlanetId: string, destinationPlanetId: string, cargo: TradeCargo): string | null {
    this.tick();
    if (this.paused()) return 'Игра на паузе.';
    if (!validTradeCargo(cargo)) return 'Количество ресурсов должно быть неотрицательным допустимым числом.';
    if (cargoSpace(cargo) <= 0) return 'Нельзя отправить пустой груз.';
    if (originPlanetId === destinationPlanetId) return 'Колонии отправления и назначения должны различаться.';
    const state = this.sessionState();
    const origin = state.colonies[originPlanetId];
    const destination = state.colonies[destinationPlanetId];
    if (!origin) return 'Колония отправления не найдена.';
    if (!destination) return 'Колония назначения не найдена.';
    const ship = TradeRouteRules.freeCargoShips(state.spaceships, originPlanetId)[0];
    if (!ship) return 'Доступный грузовой корабль на колонии отправления отсутствует.';
    if (!origin.buildings.some((building) =>
      building.type === BuildingType.Spaceport && building.completed,
    ))
      return 'На колонии отправления нет завершённого космодрома.';
    if (!destination.buildings.some((building) =>
      building.type === BuildingType.Spaceport && building.completed,
    ))
      return 'На колонии назначения нет завершённого космодрома.';
    if (origin.stocks.minerals < cargo.minerals ||
      origin.stocks.gas < cargo.gas ||
      origin.stocks.water < cargo.water ||
      origin.stocks.food < cargo.food)
      return 'На колонии отправления недостаточно выбранных ресурсов.';
    const definition = ShipyardConstants.SPACESHIPS[SpaceshipTypeValue.Cargo];
    if (origin.stocks.gas < cargo.gas + definition.launchCostGas)
      return `Недостаточно газа для старта: требуется ${definition.launchCostGas} и выбранный груз.`;
    const capacity = definition.cargoCapacity;
    if (capacity === undefined) return 'У грузового корабля не задана грузоподъёмность.';
    if (cargoSpace(cargo) > capacity)
      return `Груз превышает грузоподъёмность: ${cargoSpace(cargo).toFixed(2)} из ${capacity}.`;
    return null;
  }

  startTrade(
    originPlanetId: string,
    destinationPlanetId: string,
    cargo: TradeCargo,
  ): string | null {
    const problem = this.tradeProblem(originPlanetId, destinationPlanetId, cargo);
    if (problem) return problem;
    const state = this.sessionState();
    const ship = TradeRouteRules.freeCargoShips(state.spaceships, originPlanetId)[0];
    const origin = state.colonies[originPlanetId];
    if (!ship || !origin) return 'Колония отправления или корабль не найдены.';
    const destination = state.planets.find((planet) => planet.id === destinationPlanetId);
    if (!destination) return 'Планета назначения не найдена.';
    const definition = ShipyardConstants.SPACESHIPS[SpaceshipTypeValue.Cargo];
    const distance = Math.abs(origin.planet.distanceFromSun - destination.distanceFromSun);
    const duration = 40000 + Math.round(distance * 13500);
    const stocks = {
      ...origin.stocks,
      minerals: origin.stocks.minerals - cargo.minerals,
      gas: origin.stocks.gas - cargo.gas - definition.launchCostGas,
      water: origin.stocks.water - cargo.water,
      food: origin.stocks.food - cargo.food,
    };
    const tradeFlight: TradeFlight = {
      id: ship.id,
      type: SpaceshipTypeValue.Cargo,
      mission: 'trade',
      originPlanetId,
      destinationPlanetId,
      startedAt: state.gameTime,
      arrivesAt: state.gameTime + duration,
      cargo: Object.freeze({ ...cargo }),
    };
    this.sessionState.set({
      ...this.withColony(state, ColonySimulation.freezeColony({ ...origin, stocks })),
      spaceships: freezeSpaceshipState({
        ...state.spaceships,
        ships: state.spaceships.ships.filter((item) => item.id !== ship.id),
        flights: Object.freeze([...(state.spaceships.flights ?? []), tradeFlight]),
      }),
    });
    return null;
  }

  tradeRouteWaitStatus(routeId: number): {
    waiting: boolean;
    canManualLaunch: boolean;
    reason: string | null;
  } {
    const state = this.sessionState();
    const route = (state.spaceships.routes ?? []).find((item) => item.id === routeId);
    if (!route || route.paused) return { waiting: false, canManualLaunch: false, reason: null };
    if ((state.spaceships.flights ?? []).some((flight) => flight.id === route.spaceshipId))
      return { waiting: false, canManualLaunch: false, reason: null };
    const ship = state.spaceships.ships.find((item) => item.id === route.spaceshipId);
    if (!ship) return { waiting: false, canManualLaunch: false, reason: null };
    const leg = TradeRouteRules.nextRouteLeg(route, ship.colonyId);
    if (!leg) return { waiting: false, canManualLaunch: false, reason: null };
    const target = route.cargoByLeg[leg.cargoIndex];
    const colony = state.colonies[ship.colonyId];
    if (!target || !colony) return { waiting: false, canManualLaunch: false, reason: null };
    const partial = TradeRouteRules.partialRouteCargo(colony, target);
    const full = colony.stocks.minerals >= target.minerals &&
      colony.stocks.gas >= target.gas + partial.launchCost &&
      colony.stocks.water >= target.water &&
      colony.stocks.food >= target.food;
    if (full) return { waiting: false, canManualLaunch: false, reason: null };
    if (colony.stocks.gas < partial.launchCost)
      return { waiting: true, canManualLaunch: false, reason: 'Недостаточно газа для запуска корабля.' };
    if (!partial.canLaunch)
      return { waiting: true, canManualLaunch: false, reason: 'Нет доступного груза для ручной загрузки.' };
    return {
      waiting: true,
      canManualLaunch: true,
      reason: 'Корабль ожидает пополнения ресурсов.',
    };
  }

  private executeTradeRoutes(): void {
    const state = this.sessionState();
    const progressed = this.advanceTradeRoutes(
      { ...state, gameTime: state.gameTime },
      state.colonies,
      state.spaceships,
      undefined,
      true,
    );
    this.sessionState.set({
      ...state,
      colonies: progressed.colonies,
      spaceships: progressed.spaceships,
    });
  }

  manualLaunchTradeRoute(routeId: number): string | null {
    this.tick();
    if (this.paused()) return 'Игра на паузе.';
    const state = this.sessionState();
    const route = (state.spaceships.routes ?? []).find((item) => item.id === routeId);
    if (!route) return 'Торговый маршрут больше не найден.';
    if (route.paused) return 'Сначала возобновите торговый маршрут.';
    if ((state.spaceships.flights ?? []).some((flight) => flight.id === route.spaceshipId))
      return 'Корабль уже находится в полёте.';
    const ship = state.spaceships.ships.find((item) =>
      item.id === route.spaceshipId && item.type === SpaceshipTypeValue.Cargo,
    );
    if (!ship) return 'Корабль находится не в колонии.';
    const leg = TradeRouteRules.nextRouteLeg(route, ship.colonyId);
    if (!leg) return 'Для текущей колонии нет следующего участка.';
    const target = route.cargoByLeg[leg.cargoIndex];
    const origin = state.colonies[ship.colonyId];
    if (!target || !origin) return 'Следующий участок маршрута недоступен.';
    const partial = TradeRouteRules.partialRouteCargo(origin, target);
    if (!partial.canLaunch)
      return origin.stocks.gas < partial.launchCost
        ? 'Недостаточно газа для запуска корабля.'
        : 'Нет доступного груза для ручной загрузки.';
    const definition = ShipyardConstants.SPACESHIPS[SpaceshipTypeValue.Cargo];
    const capacity = definition.cargoCapacity;
    if (capacity !== undefined && cargoSpace(partial.cargo) > capacity)
      return 'Частичный груз превышает грузоподъёмность.';
    const destination = state.colonies[leg.destinationPlanetId] ??
      state.planets.find((planet) => planet.id === leg.destinationPlanetId);
    if (!destination) return 'Колония назначения недоступна.';
    const originPlanet = origin.planet;
    const destinationPlanet = 'planet' in destination
      ? destination.planet
      : destination;
    const stocks = {
      ...origin.stocks,
      minerals: origin.stocks.minerals - partial.cargo.minerals,
      gas: origin.stocks.gas - partial.cargo.gas - partial.launchCost,
      water: origin.stocks.water - partial.cargo.water,
      food: origin.stocks.food - partial.cargo.food,
    };
    const distance = Math.abs(originPlanet.distanceFromSun - destinationPlanet.distanceFromSun);
    const duration = 40000 + Math.round(distance * 13500);
    const flight: TradeFlight = Object.freeze({
      id: ship.id,
      type: SpaceshipTypeValue.Cargo,
      mission: 'trade',
      originPlanetId: ship.colonyId,
      destinationPlanetId: leg.destinationPlanetId,
      startedAt: state.gameTime,
      arrivesAt: state.gameTime + duration,
      cargo: Object.freeze({ ...partial.cargo }),
    });
    this.sessionState.set({
      ...this.withColony(state, ColonySimulation.freezeColony({ ...origin, stocks })),
      spaceships: freezeSpaceshipState({
        ...state.spaceships,
        ships: state.spaceships.ships.filter((item) => item.id !== ship.id),
        flights: Object.freeze([...(state.spaceships.flights ?? []), flight]),
        routes: Object.freeze((state.spaceships.routes ?? []).map((item) =>
          item.id === routeId ? Object.freeze({ ...item, nextCheckAt: undefined }) : item,
        )),
      }),
    });
    return null;
  }

  private advanceTradeRoutes(
    state: SessionState,
    colonies: Readonly<Record<string, Colony>>,
    spaceships: SessionState['spaceships'],
    arrivedShipIds?: ReadonlySet<number>,
    forceResourceCheck = false,
  ): { colonies: Readonly<Record<string, Colony>>; spaceships: SessionState['spaceships'] } {
    let nextColonies = { ...colonies };
    const ships = [...spaceships.ships];
    const flights = [...(spaceships.flights ?? [])];
    const activeFlightIds = new Set(flights.map((flight) => flight.id));
    let changed = false;
    let nextRoutes = [...(spaceships.routes ?? [])];

    for (const route of spaceships.routes ?? []) {
      if (arrivedShipIds && !arrivedShipIds.has(route.spaceshipId)) continue;
      if (route.paused || activeFlightIds.has(route.spaceshipId)) continue;
      const shipIndex = ships.findIndex((ship) =>
        ship.id === route.spaceshipId &&
        ship.type === SpaceshipTypeValue.Cargo,
      );
      if (shipIndex < 0) continue;
      const ship = ships[shipIndex];
      if (!forceResourceCheck && !arrivedShipIds &&
        route.nextCheckAt !== undefined && state.gameTime < route.nextCheckAt)
        continue;
      const leg = TradeRouteRules.nextRouteLeg(route, ship.colonyId);
      if (!leg) {
        if (arrivedShipIds &&
          ship.colonyId !== route.originPlanetId &&
          !route.stops.includes(ship.colonyId))
          nextRoutes = nextRoutes.map((item) =>
            item.id === route.id ? Object.freeze({ ...item, paused: true, nextCheckAt: undefined }) : item,
          );
        changed = true;
        continue;
      }
      const cargo = route.cargoByLeg[leg.cargoIndex];
      if (!cargo) continue;
      const origin = nextColonies[ship.colonyId];
      const destination = nextColonies[leg.destinationPlanetId] ??
        state.planets.find((planet) => planet.id === leg.destinationPlanetId);
      if (!origin || !destination) continue;
      const definition = ShipyardConstants.SPACESHIPS[SpaceshipTypeValue.Cargo];
      if (origin.stocks.minerals < cargo.minerals ||
        origin.stocks.gas < cargo.gas + definition.launchCostGas ||
        origin.stocks.water < cargo.water ||
        origin.stocks.food < cargo.food) {
        nextRoutes = nextRoutes.map((item) =>
          item.id === route.id
            ? Object.freeze({
              ...item,
              nextCheckAt: forceResourceCheck || arrivedShipIds
                ? state.gameTime + TradeRouteRules.TRADE_ROUTE_RESOURCE_CHECK_INTERVAL
                : item.nextCheckAt ?? state.gameTime + TradeRouteRules.TRADE_ROUTE_RESOURCE_CHECK_INTERVAL,
            })
            : item,
        );
        changed = true;
        continue;
      }
      const stocks = {
        ...origin.stocks,
        minerals: origin.stocks.minerals - cargo.minerals,
        gas: origin.stocks.gas - cargo.gas - definition.launchCostGas,
        water: origin.stocks.water - cargo.water,
        food: origin.stocks.food - cargo.food,
      };
      nextColonies = {
        ...nextColonies,
        [ship.colonyId]: ColonySimulation.freezeColony({ ...origin, stocks }),
      };
      ships.splice(shipIndex, 1);
      const originPlanet = nextColonies[ship.colonyId]?.planet ??
        state.planets.find((planet) => planet.id === ship.colonyId);
      const destinationPlanet = nextColonies[leg.destinationPlanetId]?.planet ??
        state.planets.find((planet) => planet.id === leg.destinationPlanetId);
      if (!originPlanet || !destinationPlanet) continue;
      const distance = Math.abs(originPlanet.distanceFromSun - destinationPlanet.distanceFromSun);
      const duration = 40000 + Math.round(distance * 13500);
      const flight: TradeFlight = Object.freeze({
        id: ship.id,
        type: SpaceshipTypeValue.Cargo,
        mission: 'trade',
        originPlanetId: ship.colonyId,
        destinationPlanetId: leg.destinationPlanetId,
        startedAt: state.gameTime,
        arrivesAt: state.gameTime + duration,
        cargo: Object.freeze({ ...cargo }),
      });
      flights.push(flight);
      activeFlightIds.add(ship.id);
      nextRoutes = nextRoutes.map((item) =>
        item.id === route.id ? Object.freeze({ ...item, nextCheckAt: undefined }) : item,
      );
      changed = true;
    }

    if (!changed) return { colonies, spaceships };
    return {
      colonies: Object.freeze(nextColonies),
      spaceships: freezeSpaceshipState({
        ...spaceships,
        ships: Object.freeze(ships),
        flights: Object.freeze(flights),
        routes: Object.freeze(nextRoutes),
      }),
    };
  }

  recallFlight(flightId: number): RecallFlightProblem | null {
    this.tick();
    if (this.paused()) return { code: 'paused' };
    const state = this.sessionState();
    const flight = (state.spaceships.flights ?? []).find((item) => item.id === flightId);
    if (!flight) return { code: 'flight-missing' };
    if (flight.mission !== 'colonize') return { code: 'trade-recall-unsupported' };
    if (flight.recalling) return { code: 'already-recalling' };
    const duration = flight.arrivesAt - flight.startedAt;
    const progress = Math.max(0, Math.min(1, (state.gameTime - flight.startedAt) / duration));
    const remaining = Math.max(10000, duration * progress);
    const recalled = freezeSpaceshipState({
      ...state.spaceships,
      flights: (state.spaceships.flights ?? []).map((item) => item.id === flightId
        ? Object.freeze({
          ...item,
          recallStartedAt: state.gameTime,
          recallStartProgress: progress,
          arrivesAt: state.gameTime + remaining,
          recalling: true,
        })
        : item),
    });
    this.sessionState.set({ ...state, spaceships: recalled });
    return null;
  }

  private advanceFlights(
    state: SessionState,
    colonies: Readonly<Record<string, Colony>>,
    spaceships: SessionState['spaceships'],
  ): { colonies: Readonly<Record<string, Colony>>; spaceships: SessionState['spaceships']; nextBuildingId: number } {
    if (!(spaceships.flights?.length)) {
      return {
        colonies,
        spaceships: freezeSpaceshipState(spaceships),
        nextBuildingId: state.nextBuildingId,
      };
    }
    let nextColonies = { ...colonies };
    let nextBuildingId = state.nextBuildingId;
    const ships = [...spaceships.ships];
    const flights: SpaceshipFlight[] = [];
    const arrivedTradeShipIds = new Set<number>();
    for (const flight of spaceships.flights ?? []) {
      if (flight.arrivesAt > state.gameTime) {
        flights.push(flight);
        continue;
      }
      if (flight.mission === 'trade') {
        const destination = nextColonies[flight.destinationPlanetId];
        if (!destination) {
          throw new Error(`Торговый корабль ${flight.id} не может прибыть: колония назначения отсутствует.`);
        }
        const stocks = {
          ...destination.stocks,
          minerals: destination.stocks.minerals + flight.cargo.minerals,
          gas: destination.stocks.gas + flight.cargo.gas,
          water: destination.stocks.water + flight.cargo.water,
          food: destination.stocks.food + flight.cargo.food,
        };
        nextColonies = {
          ...nextColonies,
          [flight.destinationPlanetId]: ColonySimulation.recalculateColony({
            ...destination,
            stocks,
          }),
        };
        ships.push({
          id: flight.id,
          type: flight.type,
          colonyId: flight.destinationPlanetId,
          builtAt: flight.arrivesAt,
        });
        arrivedTradeShipIds.add(flight.id);
        continue;
      }
      if (flight.recalling) {
        ships.push({
          id: flight.id,
          type: flight.type,
          colonyId: flight.recallStartProgress === undefined
            ? flight.destinationPlanetId
            : flight.originPlanetId,
          builtAt: state.gameTime,
        });
        continue;
      }
      const planet = state.planets.find((item) => item.id === flight.destinationPlanetId);
      if (nextColonies[flight.destinationPlanetId] || !planet) {
        if (!nextColonies[flight.originPlanetId])
          throw new Error(`Колониальный корабль ${flight.id} не может вернуться: колония отправления отсутствует.`);
        const duration = flight.arrivesAt - flight.startedAt;
        flights.push(Object.freeze({
          ...flight,
          recallStartedAt: state.gameTime,
          recallStartProgress: 1,
          arrivesAt: state.gameTime + duration,
          recalling: true,
        }));
        continue;
      }
      const initial = ColonySimulation.createColony(planet);
      const building = Object.freeze({
        id: nextBuildingId++,
        type: BuildingType.Base,
        tile: 0,
        startedAt: flight.startedAt,
        completesAt: flight.arrivesAt,
        completed: true,
        enabled: true,
        workerPriority: WorkerPriority.Normal,
        disabledByFinance: false,
        status: BuildingStatus.Working,
      });
      const stocks = { ...initial.stocks, population: 5 };
      const colony = ColonySimulation.recalculateColony({
        ...initial,
        stocks,
        buildings: [building],
        ...(state.research.completed.length
          ? { researchBonuses: researchBonuses(state.research.completed) }
          : {}),
      });
      nextColonies = { ...nextColonies, [planet.id]: colony };
    }
    const progressedSpaceships = freezeSpaceshipState({
        ...spaceships,
        ships: Object.freeze(ships),
        flights: Object.freeze(flights),
    });
    if (!arrivedTradeShipIds.size) {
      return {
        colonies: Object.freeze(nextColonies),
        spaceships: progressedSpaceships,
        nextBuildingId,
      };
    }
    const routeProgressed = this.advanceTradeRoutes(
      { ...state, colonies: nextColonies, spaceships: progressedSpaceships },
      nextColonies,
      progressedSpaceships,
      arrivedTradeShipIds,
    );
    return {
      colonies: routeProgressed.colonies,
      spaceships: routeProgressed.spaceships,
      nextBuildingId,
    };
  }

  tick(): void {
    const now = Math.max(performance.now(), this.lastSample);
    const elapsed = now - this.lastSample;
    this.lastSample = now;
    if (this.paused()) return;
    const state = this.sessionState();
    const effectiveNow = state.gameTime + elapsed;
    let colonies = state.colonies;
    let journal = state.journal;
    let research = state.research;
    let spaceships = state.spaceships;
    let lastTick = state.lastProductionTick;
    let ledger = {
      credits: state.credits,
      creditRemainder: state.creditRemainder,
      maintenanceShortfall: state.maintenanceShortfall,
    };
    while (lastTick + PRODUCTION_INTERVAL_MS <= effectiveNow) {
      lastTick += PRODUCTION_INTERVAL_MS;
      const step = SessionMaintenance.applySessionMaintenance(Object.values(colonies), ledger.credits, ledger.creditRemainder);
      ledger = {
        credits: step.credits,
        creditRemainder: step.creditRemainder,
        maintenanceShortfall: step.maintenanceShortfall,
      };
      colonies = Object.fromEntries(
        step.colonies.map((colony) => [colony.planet.id, ColonySimulation.advanceColony(colony, lastTick)]),
      );
      spaceships = ShipyardRules.advanceProduction(
        spaceships,
        step.colonies,
        lastTick - PRODUCTION_INTERVAL_MS,
        lastTick,
      );
      const nextResearch = ResearchRules.advanceResearch(research, step.colonies, lastTick, PRODUCTION_INTERVAL_MS);
      if (nextResearch.completed.length !== research.completed.length) {
        const bonuses = researchBonuses(nextResearch.completed);
        colonies = Object.fromEntries(Object.values(colonies).map((colony) => [
          colony.planet.id, ColonySimulation.recalculateColony({ ...colony, researchBonuses: bonuses }),
        ]));
      }
      research = nextResearch;
      journal = SessionJournal.advance(journal, colonies, lastTick);
    }
    const progressed = this.advanceFlights(
      { ...state, gameTime: effectiveNow },
      colonies,
      spaceships,
    );
    colonies = progressed.colonies;
    spaceships = progressed.spaceships;
    const routeProgressed = this.advanceTradeRoutes(
      { ...state, gameTime: effectiveNow, colonies: progressed.colonies, spaceships: progressed.spaceships },
      progressed.colonies,
      progressed.spaceships,
    );
    colonies = routeProgressed.colonies;
    spaceships = routeProgressed.spaceships;
    const nextBuildingId = progressed.nextBuildingId;
    journal = SessionJournal.advance(journal, colonies, effectiveNow);
    this.sessionState.set({
      ...state,
      ...ledger,
      colonies: Object.freeze(colonies),
      journal,
      research,
      spaceships,
      gameTime: effectiveNow,
      lastProductionTick: lastTick,
      nextBuildingId,
    });
  }
}
