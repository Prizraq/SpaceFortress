import { BuildingType } from '../../planet/models/enum/building-type';
import { WorkerPriority } from '../../planet/models/enum/worker-priority';
import { TaxRate } from '../../planet/models/enum/tax-rate';
import { isTaxRate, isWorkerPriority } from '../../planet/helpers/colony-option-guards';
import {
  MAX_SATISFACTION, MAX_SHORTAGE_MEMORY, NEUTRAL_SATISFACTION, PRODUCTION_INTERVAL_MS,
} from '../../planet/models/class/colony-constants';
import type { ColonySatisfactionState } from '../../planet/models/interface/colony-satisfaction-state';
import { GAME_SAVE_VERSION } from '../models/class/game-save-constants';
import type { GameSave } from '../models/interface/game-save';
import { SavedBuilding } from '../models/interface/saved-building';
import { SavedColony } from '../models/interface/saved-colony';
import { SavedPlanet } from '../models/interface/saved-planet';
import * as BuildingCatalogue from '../../planet/models/class/building-constants';
import * as ColonySimulation from '../../planet/domain/colony-simulation';
import { COLONY_ISSUES, JOURNAL_LIMIT } from '../../game-session/models/class/game-session-constants';
import type { ColonyIssue } from '../../game-session/models/interface/colony-issue';
import type { JournalEntry } from '../../game-session/models/interface/journal-entry';
import { isResearchId, technology } from '../../research/domain/research-catalogue';
import { EMPTY_RESEARCH } from '../../research/models/class/research-constants';
import type { ResearchId } from '../../research/models/interface/research-id';
import type { ResearchState } from '../../research/models/interface/research-state';
import { ShipyardConstants } from '../../shipyard/models/class/shipyard-constants';
import type { SpaceshipState } from '../../shipyard/models/interface/spaceship-state';
import { SpaceshipType } from '../../shipyard/models/enum/spaceship-type';
import { cargoSpace, validTradeCargo } from '../../shipyard/domain/trade-cargo';
import type { TradeCargo } from '../../shipyard/models/interface/trade-cargo';
import type { TradeRoute } from '../../shipyard/models/interface/trade-route';
import { GameSavePresentationError } from '../models/class/game-save-presentation-error';

function invalid(path: string, reason: string): never {
  throw new GameSavePresentationError(
    'gameSave.errors.invalidSave',
    { path, reason },
    `Сохранение: ${path} — ${reason}.`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) invalid(path, 'ожидается объект');
  return value;
}

function field(value: Record<string, unknown>, key: string, path = ''): unknown {
  if (!Object.hasOwn(value, key))
    invalid(path ? `${path}.${key}` : key, 'обязательное поле отсутствует');
  return value[key];
}

function array(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) invalid(path, 'ожидается массив');
  return value;
}

function number(value: unknown, path: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    invalid(path, `ожидается конечное число от ${min} до ${max}`);
  return value;
}

function integer(value: unknown, path: string, min = 0): number {
  const result = number(value, path, min);
  if (!Number.isSafeInteger(result)) invalid(path, 'ожидается безопасное целое число');
  return result;
}

function positive(value: unknown, path: string): number {
  const result = number(value, path);
  if (result === 0) invalid(path, 'число должно быть больше нуля');
  return result;
}

function boolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') invalid(path, 'ожидается логическое значение');
  return value;
}

function text(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim().length === 0)
    invalid(path, 'ожидается непустая строка');
  return value;
}

function identifier(value: unknown, path: string): string {
  const result = text(value, path);
  if (Object.hasOwn(Object.prototype, result)) invalid(path, 'служебное имя недопустимо');
  return result;
}

function readPlanet(input: unknown, path: string): SavedPlanet {
  const value = record(input, path);
  const resourcesPath = `${path}.resourses`;
  const resources = record(field(value, 'resourses', path), resourcesPath);
  const planet: SavedPlanet = {
    id: identifier(field(value, 'id', path), `${path}.id`),
    name: text(field(value, 'name', path), `${path}.name`),
    radius: positive(field(value, 'radius', path), `${path}.radius`),
    distanceFromSun: positive(field(value, 'distanceFromSun', path), `${path}.distanceFromSun`),
    orbitalPeriod: positive(field(value, 'orbitalPeriod', path), `${path}.orbitalPeriod`),
    mass: positive(field(value, 'mass', path), `${path}.mass`),
    gravity: positive(field(value, 'gravity', path), `${path}.gravity`),
    athmosphere: boolean(field(value, 'athmosphere', path), `${path}.athmosphere`),
    resourses: {
      minerals: number(
        field(resources, 'minerals', resourcesPath),
        `${resourcesPath}.minerals`,
        0,
        100,
      ),
      water: number(field(resources, 'water', resourcesPath), `${resourcesPath}.water`, 0, 100),
      gas: number(field(resources, 'gas', resourcesPath), `${resourcesPath}.gas`, 0, 100),
    },
  };
  if (!Number.isSafeInteger(BuildingCatalogue.BUILDINGS_BY_TYPE[BuildingType.Power].energyGainFor(planet)))
    invalid(`${path}.distanceFromSun`, 'расстояние даёт недопустимую энергомощность');
  if (!Number.isFinite(365 / planet.orbitalPeriod))
    invalid(`${path}.orbitalPeriod`, 'период слишком мал для орбитальной анимации');
  return planet;
}

function readBuildingType(value: unknown, path: string): BuildingType {
  for (const type of Object.values(BuildingType)) {
    if (value === type) return type;
  }
  return invalid(path, 'неизвестный тип здания');
}

function readWorkerPriority(value: unknown, path: string): WorkerPriority {
  if (!isWorkerPriority(value)) invalid(path, 'неизвестный приоритет работников');
  return value;
}

function readSatisfaction(input: unknown, path: string): ColonySatisfactionState {
  const value = record(input, path);
  const readMemory = (key: string) => {
    const memoryPath = `${path}.${key}`;
    const memory = integer(field(value, key, path), memoryPath);
    if (memory > MAX_SHORTAGE_MEMORY) invalid(memoryPath, `максимум ${MAX_SHORTAGE_MEMORY}`);
    return memory;
  };
  return {
    current: number(field(value, 'current', path), `${path}.current`, 0, MAX_SATISFACTION),
    waterShortage: readMemory('waterShortage'),
    foodShortage: readMemory('foodShortage'),
  };
}

function readBuilding(
  input: unknown,
  path: string,
  planet: SavedPlanet,
  gameTime: number,
  lastTick: number,
  ids: Set<number>,
  tiles: Set<number>,
  version: number,
): SavedBuilding {
  const value = record(input, path);
  const building: SavedBuilding = {
    id: integer(field(value, 'id', path), `${path}.id`, 1),
    type: readBuildingType(field(value, 'type', path), `${path}.type`),
    tile: integer(field(value, 'tile', path), `${path}.tile`),
    startedAt: number(field(value, 'startedAt', path), `${path}.startedAt`),
    completesAt: number(field(value, 'completesAt', path), `${path}.completesAt`),
    completed: boolean(field(value, 'completed', path), `${path}.completed`),
    enabled: boolean(field(value, 'enabled', path), `${path}.enabled`),
    workerPriority: version < 4
      ? WorkerPriority.Normal
      : readWorkerPriority(field(value, 'workerPriority', path), `${path}.workerPriority`),
    disabledByFinance: version < 3
      ? false
      : boolean(field(value, 'disabledByFinance', path), `${path}.disabledByFinance`),
  };
  if (ids.has(building.id)) invalid(`${path}.id`, 'идентификатор здания повторяется');
  ids.add(building.id);
  if (building.tile >= ColonySimulation.gridSize(planet.radius) ** 2)
    invalid(`${path}.tile`, 'клетка находится за пределами карты');
  if (tiles.has(building.tile)) invalid(`${path}.tile`, 'клетка уже занята');
  tiles.add(building.tile);
  if (building.startedAt > gameTime) invalid(`${path}.startedAt`, 'стройка ещё не могла начаться');
  if (building.completesAt <= building.startedAt)
    invalid(`${path}.completesAt`, 'срок должен быть позже начала строительства');
  if (building.completed && building.completesAt > lastTick)
    invalid(`${path}.completed`, 'здание завершено раньше производственного шага');
  if (!building.completed && building.completesAt <= lastTick)
    invalid(`${path}.completed`, 'пропущено завершение на уже обработанном шаге');
  if (
    !building.enabled &&
    (!building.completed ||
      building.type === BuildingType.Base ||
      building.type === BuildingType.Housing)
  )
    invalid(`${path}.enabled`, 'незавершённое или защищённое здание нельзя отключить');
  if (
    building.disabledByFinance &&
    (building.enabled || !building.completed ||
      building.type === BuildingType.Base || building.type === BuildingType.Housing)
  )
    invalid(`${path}.disabledByFinance`, 'финансовое отключение требует завершённого отключённого незащищённого здания');
  return building;
}

function readColony(
  input: unknown,
  path: string,
  planets: ReadonlyMap<string, SavedPlanet>,
  gameTime: number,
  lastTick: number,
  colonyIds: Set<string>,
  buildingIds: Set<number>,
  version: number,
): SavedColony {
  const value = record(input, path);
  const planetId = identifier(field(value, 'planetId', path), `${path}.planetId`);
  const planet = planets.get(planetId);
  if (!planet) invalid(`${path}.planetId`, 'планета отсутствует в сохранении');
  if (colonyIds.has(planetId)) invalid(`${path}.planetId`, 'колония этой планеты уже указана');
  colonyIds.add(planetId);
  const stocksPath = `${path}.stocks`;
  const stocks = record(field(value, 'stocks', path), stocksPath);
  const depositsPath = `${path}.deposits`;
  const deposits = record(field(value, 'deposits', path), depositsPath);
  const tiles = new Set<number>();
  const buildings = Array.from(
    array(field(value, 'buildings', path), `${path}.buildings`),
    (building, index) =>
      readBuilding(
        building,
        `${path}.buildings[${index}]`,
        planet,
        gameTime,
        lastTick,
        buildingIds,
        tiles,
        version,
      ),
  );
  const bases = buildings.filter((building) => building.type === BuildingType.Base);
  if (bases.length > 1) invalid(`${path}.buildings`, 'в колонии может быть только одна база');
  for (const building of buildings) {
    if (building.type === BuildingType.Base) continue;
    const base = bases[0];
    if (
      !base?.completed ||
      building.startedAt <
        Math.ceil(base.completesAt / PRODUCTION_INTERVAL_MS) * PRODUCTION_INTERVAL_MS
    )
      invalid(`${path}.buildings`, 'здания требуют ранее завершённую главную базу');
  }
  const taxRate = version < 6 ? TaxRate.Normal : field(value, 'taxRate', path);
  if (!isTaxRate(taxRate)) invalid(`${path}.taxRate`, 'неизвестная ставка налога');
  return {
    planetId,
    taxRate,
    growthHalfStep: version < 6 ? false : boolean(field(value, 'growthHalfStep', path), `${path}.growthHalfStep`),
    satisfaction: version < 5
      ? { ...NEUTRAL_SATISFACTION }
      : readSatisfaction(field(value, 'satisfaction', path), `${path}.satisfaction`),
    stocks: {
      minerals: number(field(stocks, 'minerals', stocksPath), `${stocksPath}.minerals`),
      water: number(field(stocks, 'water', stocksPath), `${stocksPath}.water`),
      food: number(field(stocks, 'food', stocksPath), `${stocksPath}.food`),
      gas: number(field(stocks, 'gas', stocksPath), `${stocksPath}.gas`),
      population: integer(field(stocks, 'population', stocksPath), `${stocksPath}.population`),
    },
    deposits: {
      minerals: number(
        field(deposits, 'minerals', depositsPath),
        `${depositsPath}.minerals`,
        0,
        planet.resourses.minerals * 1000,
      ),
      gas: number(
        field(deposits, 'gas', depositsPath),
        `${depositsPath}.gas`,
        0,
        planet.resourses.gas * 1000,
      ),
    },
    buildings,
  };
}

function readJournal(input: unknown, gameTime: number, colonyIds: Set<string>, nextBuildingId: number): JournalEntry[] {
  const entries = array(input, 'journal');
  if (entries.length > JOURNAL_LIMIT) invalid('journal', `максимум ${JOURNAL_LIMIT} записей`);
  let previousTime = 0;
  return Array.from(entries, (input, index) => {
    const path = `journal[${index}]`;
    const value = record(input, path);
    const time = number(field(value, 'gameTime', path), `${path}.gameTime`, previousTime, gameTime);
    previousTime = time;
    const planetId = identifier(field(value, 'planetId', path), `${path}.planetId`);
    if (!colonyIds.has(planetId)) invalid(`${path}.planetId`, 'колония отсутствует в сохранении');
    const common = { gameTime: time, planetId };
    const kind = field(value, 'kind', path);
    if (kind === 'construction-completed' || kind === 'financial-shutdown')
      return { ...common, kind, ...readJournalBuilding(value, path, nextBuildingId) };
    if (kind === 'problem-started' || kind === 'problem-resolved') {
      const issuePath = `${path}.issue`;
      const issue = record(field(value, 'issue', path), issuePath);
      const code = field(issue, 'code', issuePath);
      if (code === 'understaffed' || code === 'no-energy' || code === 'disabled' || code === 'financially-disabled') {
        if (code === 'financially-disabled' && kind === 'problem-started')
          invalid(`${issuePath}.code`, 'финансовое отключение должно быть отдельной записью');
        return { ...common, kind, issue: { code, ...readJournalBuilding(issue, issuePath, nextBuildingId) } };
      }
      const known = COLONY_ISSUES.find((entry) => entry === code);
      if (known) return { ...common, kind, issue: { code: known } satisfies ColonyIssue };
      return invalid(`${issuePath}.code`, 'неизвестная проблема');
    }
    return invalid(`${path}.kind`, 'неизвестный вид записи');
  });
}

function readJournalBuilding(value: Record<string, unknown>, path: string, nextBuildingId: number) {
  const buildingId = integer(field(value, 'buildingId', path), `${path}.buildingId`, 1);
  if (buildingId >= nextBuildingId) invalid(`${path}.buildingId`, 'здание ещё не могло существовать');
  return { buildingId, buildingType: readBuildingType(field(value, 'buildingType', path), `${path}.buildingType`) };
}

function readResearch(input: unknown, colonies: readonly SavedColony[], gameTime: number): ResearchState {
  const value = record(input, 'research');
  const readId = (id: unknown, path: string) => {
    if (!isResearchId(id) || !technology(id).research) invalid(path, 'неизвестная или недоступная технология');
    return id;
  };
  const completed = Array.from(array(field(value, 'completed', 'research'), 'research.completed'), (id, index) =>
    readId(id, `research.completed[${index}]`));
  const completedIds = new Set(completed);
  if (completed.length !== completedIds.size || completed.some((id) => technology(id).requires.some(
    (required) => !completedIds.has(required),
  ))) invalid('research.completed', 'дубликат или не выполнены условия открытия');

  const labs = new Map(colonies.flatMap((colony) => colony.buildings
    .filter((building) => building.type === BuildingType.ResearchLab && building.completed)
    .map((building) => [building.id, building] as const)));
  const assigned = new Set<number>();
  const projectsSeen = new Set<ResearchId>();
  const projects = Array.from(array(field(value, 'projects', 'research'), 'research.projects'), (item, index) => {
    const path = `research.projects[${index}]`;
    const project = record(item, path);
    const technologyId = readId(field(project, 'technologyId', path), `${path}.technologyId`);
    const definition = technology(technologyId);
    if (projectsSeen.has(technologyId) || completedIds.has(technologyId) ||
      definition.requires.some((id) => !completedIds.has(id)))
      invalid(`${path}.technologyId`, 'дубликат, технология завершена или не выполнены условия открытия');
    projectsSeen.add(technologyId);
    const progress = number(field(project, 'progress', path), `${path}.progress`);
    if (!definition.research || progress >= definition.research.seconds * 1000)
      invalid(`${path}.progress`, 'проект уже завершён');
    const assignments = Array.from(array(field(project, 'labs', path), `${path}.labs`), (entry, labIndex) => {
      const labPath = `${path}.labs[${labIndex}]`;
      const assignment = record(entry, labPath);
      const labId = integer(field(assignment, 'labId', labPath), `${labPath}.labId`, 1);
      const lab = labs.get(labId);
      if (!lab || assigned.has(labId)) invalid(`${labPath}.labId`, 'лаборатория не построена или уже назначена');
      assigned.add(labId);
      const startedAt = number(field(assignment, 'startedAt', labPath), `${labPath}.startedAt`, lab.completesAt, gameTime);
      const paidPath = `${labPath}.paid`;
      const paid = record(field(assignment, 'paid', labPath), paidPath);
      return { labId, startedAt, paid: {
        minerals: integer(field(paid, 'minerals', paidPath), `${paidPath}.minerals`, 1),
        water: integer(field(paid, 'water', paidPath), `${paidPath}.water`, 1),
        gas: integer(field(paid, 'gas', paidPath), `${paidPath}.gas`, 1),
      } };
    });
    if (!progress && !assignments.length) invalid(path, 'у проекта нет прогресса или лабораторий');
    return { technologyId, progress, labs: assignments };
  });
  return { completed, projects };
}

function readSpaceshipType(value: unknown, path: string): SpaceshipType {
  const type = ShipyardConstants.SPACESHIP_TYPES.find((candidate) => candidate === value);
  if (!type) invalid(path, 'неизвестный тип корабля');
  return type;
}

function readSpaceshipState(
  input: unknown,
  colonies: readonly SavedColony[],
  planets: readonly SavedPlanet[],
  gameTime: number,
  version: number,
): SpaceshipState {
  const value = record(input, 'spaceships');
  const ids = new Set<number>();
  const buildings = new Map(colonies.flatMap((colony) => colony.buildings
    .map((building) => [building.id, { building, colonyId: colony.planetId }] as const)));
  const ships = Array.from(array(field(value, 'ships', 'spaceships'), 'spaceships.ships'), (item, index) => {
    const path = `spaceships.ships[${index}]`;
    const ship = record(item, path);
    const type = readSpaceshipType(field(ship, 'type', path), `${path}.type`);
    const id = integer(field(ship, 'id', path), `${path}.id`, 1);
    if (ids.has(id)) invalid(`${path}.id`, 'идентификатор корабля повторяется');
    ids.add(id);
    const colonyId = identifier(field(ship, 'colonyId', path), `${path}.colonyId`);
    if (!colonies.some((colony) => colony.planetId === colonyId))
      invalid(`${path}.colonyId`, 'колония отсутствует в сохранении');
    return {
      id,
      type,
      colonyId,
      builtAt: number(field(ship, 'builtAt', path), `${path}.builtAt`, 0, gameTime),
    };
  });
  const assignedYards = new Set<number>();
  const projects = Array.from(
    array(field(value, 'projects', 'spaceships'), 'spaceships.projects'),
    (item, index) => {
      const path = `spaceships.projects[${index}]`;
      const project = record(item, path);
      const type = readSpaceshipType(field(project, 'type', path), `${path}.type`);
      const id = integer(field(project, 'id', path), `${path}.id`, 1);
      if (ids.has(id)) invalid(`${path}.id`, 'идентификатор корабля повторяется');
      ids.add(id);
      const colonyId = identifier(field(project, 'colonyId', path), `${path}.colonyId`);
      const shipyardId = integer(field(project, 'shipyardId', path), `${path}.shipyardId`, 1);
      const yard = buildings.get(shipyardId);
      if (!yard || yard.colonyId !== colonyId || yard.building.type !== BuildingType.Shipyard ||
        !yard.building.completed)
        invalid(`${path}.shipyardId`, 'завершённая верфь в указанной колонии отсутствует');
      if (assignedYards.has(shipyardId)) invalid(`${path}.shipyardId`, 'верфь уже занята');
      assignedYards.add(shipyardId);
      const definition = ShipyardConstants.SPACESHIPS[type];
      const startedAt = number(
        field(project, 'startedAt', path), `${path}.startedAt`, yard.building.completesAt, gameTime,
      );
      const progress = number(field(project, 'progress', path), `${path}.progress`);
      if (progress >= definition.buildTime * 1000)
        invalid(`${path}.progress`, 'проект уже завершён');
      const paidPath = `${path}.paid`;
      const paid = record(field(project, 'paid', path), paidPath);
      const cost = {
        credits: integer(field(paid, 'credits', paidPath), `${paidPath}.credits`),
        minerals: integer(field(paid, 'minerals', paidPath), `${paidPath}.minerals`),
        water: integer(field(paid, 'water', paidPath), `${paidPath}.water`),
        gas: integer(field(paid, 'gas', paidPath), `${paidPath}.gas`),
      };
      if (cost.credits !== definition.cost.credits ||
        cost.minerals !== definition.cost.minerals ||
        cost.water !== definition.cost.water ||
        cost.gas !== definition.cost.gas)
        invalid(`${path}.paid`, 'оплаченная стоимость не совпадает с каталогом кораблей');
      return { id, type, colonyId, shipyardId, startedAt, progress, paid: cost };
    },
  );
  const flights = Object.hasOwn(value, 'flights')
    ? Array.from(array(field(value, 'flights', 'spaceships'), 'spaceships.flights'), (item, index) => {
      const path = `spaceships.flights[${index}]`;
      const flight = record(item, path);
      const id = integer(field(flight, 'id', path), `${path}.id`, 1);
      if (ids.has(id)) invalid(`${path}.id`, 'идентификатор корабля повторяется');
      ids.add(id);
      const type = readSpaceshipType(field(flight, 'type', path), `${path}.type`);
      const mission = field(flight, 'mission', path);
      if (mission !== 'colonize' && mission !== 'trade')
        invalid(`${path}.mission`, 'неизвестная миссия корабля');
      const originPlanetId = identifier(field(flight, 'originPlanetId', path), `${path}.originPlanetId`);
      const destinationPlanetId = identifier(field(flight, 'destinationPlanetId', path), `${path}.destinationPlanetId`);
      if (!planets.some((planet) => planet.id === originPlanetId) ||
        !planets.some((planet) => planet.id === destinationPlanetId) ||
        originPlanetId === destinationPlanetId)
        invalid(path, 'маршрут перелёта содержит неизвестную планету');
      const startedAt = number(field(flight, 'startedAt', path), `${path}.startedAt`, 0, gameTime);
      const arrivesAt = number(field(flight, 'arrivesAt', path), `${path}.arrivesAt`, startedAt);
      if (arrivesAt <= startedAt) invalid(`${path}.arrivesAt`, 'время прибытия должно быть позже старта');
      if (mission === 'trade') {
        if (type !== SpaceshipType.Cargo)
          invalid(`${path}.type`, 'торговый перелёт должен использовать грузовой корабль');
        if (!colonies.some((colony) => colony.planetId === originPlanetId) ||
          !colonies.some((colony) => colony.planetId === destinationPlanetId))
          invalid(path, 'маршрут торгового перелёта не связан с двумя колониями');
        if (Object.hasOwn(flight, 'recalling') || Object.hasOwn(flight, 'recallStartedAt') ||
          Object.hasOwn(flight, 'recallStartProgress'))
          invalid(path, 'торговый перелёт не поддерживает отзыв');
        const cargoPath = `${path}.cargo`;
        const cargoValue = record(field(flight, 'cargo', cargoPath), cargoPath);
        const cargo = {
          minerals: number(field(cargoValue, 'minerals', cargoPath), `${cargoPath}.minerals`),
          gas: number(field(cargoValue, 'gas', cargoPath), `${cargoPath}.gas`),
          water: number(field(cargoValue, 'water', cargoPath), `${cargoPath}.water`),
          food: number(field(cargoValue, 'food', cargoPath), `${cargoPath}.food`),
        };
        if (!validTradeCargo(cargo)) invalid(cargoPath, 'ресурсы должны быть неотрицательными допустимыми числами');
        if (cargoSpace(cargo) <= 0) invalid(cargoPath, 'груз не должен быть пустым');
        const capacity = ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].cargoCapacity;
        if (capacity === undefined || cargoSpace(cargo) > capacity)
          invalid(cargoPath, `груз превышает грузоподъёмность ${capacity ?? 0}`);
        return {
          id, type, mission: 'trade' as const, originPlanetId, destinationPlanetId,
          startedAt, arrivesAt, cargo,
        };
      }
      if (type !== SpaceshipType.Colony)
        invalid(`${path}.type`, 'колонизационный перелёт должен использовать корабль-колонизатор');
      if (!colonies.some((colony) =>
        colony.planetId === originPlanetId || colony.planetId === destinationPlanetId,
      ))
        invalid(path, 'маршрут перелёта не связан с колонией');
      const recalling = boolean(field(flight, 'recalling', path), `${path}.recalling`);
      const hasRecallStartedAt = Object.hasOwn(flight, 'recallStartedAt');
      const hasRecallStartProgress = Object.hasOwn(flight, 'recallStartProgress');
      if (hasRecallStartedAt !== hasRecallStartProgress ||
        (!recalling && hasRecallStartedAt))
        invalid(path, 'неполные параметры отзыва корабля');
      const recallStartedAt = hasRecallStartedAt
        ? number(field(flight, 'recallStartedAt', path), `${path}.recallStartedAt`, startedAt, gameTime)
        : undefined;
      const recallStartProgress = hasRecallStartProgress
        ? number(field(flight, 'recallStartProgress', path), `${path}.recallStartProgress`, 0, 1)
        : undefined;
      return {
        id, type, mission: 'colonize' as const, originPlanetId, destinationPlanetId,
        startedAt, arrivesAt, recalling,
        ...(recallStartedAt !== undefined ? { recallStartedAt } : {}),
        ...(recallStartProgress !== undefined ? { recallStartProgress } : {}),
      };
    })
    : [];
  const nextId = integer(field(value, 'nextId', 'spaceships'), 'spaceships.nextId', 1);
  if ([...ids].some((id) => id >= nextId))
    invalid('spaceships.nextId', 'следующий идентификатор должен быть больше всех существующих');
  const routeIds = new Set<number>();
  const routeShips = new Set<number>();
  const routes: TradeRoute[] = version < 11
    ? []
    : Array.from(Object.hasOwn(value, 'routes')
      ? array(field(value, 'routes', 'spaceships'), 'spaceships.routes')
      : [], (item, index) => {
        const path = `spaceships.routes[${index}]`;
        const route = record(item, path);
        const id = integer(field(route, 'id', path), `${path}.id`, 1);
        if (routeIds.has(id)) invalid(`${path}.id`, 'идентификатор маршрута повторяется');
        routeIds.add(id);
        const spaceshipId = integer(field(route, 'spaceshipId', path), `${path}.spaceshipId`, 1);
        if (routeShips.has(spaceshipId)) invalid(`${path}.spaceshipId`, 'корабль назначен на несколько маршрутов');
        routeShips.add(spaceshipId);
        const originPlanetId = identifier(field(route, 'originPlanetId', path), `${path}.originPlanetId`);
        const ship = ships.find((candidate) => candidate.id === spaceshipId);
        const tradeFlight = flights.find((candidate) =>
          candidate.id === spaceshipId &&
          candidate.type === SpaceshipType.Cargo &&
          candidate.mission === 'trade',
        );
        if (!ship && !tradeFlight)
          invalid(`${path}.spaceshipId`, 'маршрут назначен на отсутствующий или некорректный корабль');
        if (ship && ship.type !== SpaceshipType.Cargo)
          invalid(`${path}.spaceshipId`, 'маршрут назначен на некорректный тип корабля');
        if (ship && ship.colonyId !== originPlanetId)
          invalid(`${path}.originPlanetId`, 'начальная колония не совпадает с местом корабля');
        const stops = Array.from(
          array(field(route, 'stops', path), `${path}.stops`),
          (stop, stopIndex) => identifier(stop, `${path}.stops[${stopIndex}]`),
        );
        if (!stops.length) invalid(`${path}.stops`, 'маршрут требует хотя бы одну остановку');
        if (stops.includes(originPlanetId)) invalid(`${path}.stops`, 'начальная колония не должна повторяться');
        if (new Set(stops).size !== stops.length) invalid(`${path}.stops`, 'остановки маршрута не должны повторяться');
        for (const planetId of [originPlanetId, ...stops]) {
          const colony = colonies.find((candidate) => candidate.planetId === planetId);
          if (!colony) invalid(path, 'маршрут содержит неизвестную колонию');
          if (!colony.buildings.some((building) =>
            building.type === BuildingType.Spaceport && building.completed,
          )) invalid(path, 'у колонии маршрута нет завершённого космодрома');
        }
        const cyclic = boolean(field(route, 'cyclic', path), `${path}.cyclic`);
        const paused = Object.hasOwn(route, 'paused')
          ? boolean(field(route, 'paused', path), `${path}.paused`)
          : false;
        const cargoByLeg = Array.from(
          array(field(route, 'cargoByLeg', path), `${path}.cargoByLeg`),
          (cargoItem, cargoIndex) => {
            const cargoPath = `${path}.cargoByLeg[${cargoIndex}]`;
            const cargoValue = record(cargoItem, cargoPath);
            const cargo: TradeCargo = {
              minerals: number(field(cargoValue, 'minerals', cargoPath), `${cargoPath}.minerals`),
              gas: number(field(cargoValue, 'gas', cargoPath), `${cargoPath}.gas`),
              water: number(field(cargoValue, 'water', cargoPath), `${cargoPath}.water`),
              food: number(field(cargoValue, 'food', cargoPath), `${cargoPath}.food`),
            };
            if (!validTradeCargo(cargo)) invalid(cargoPath, 'ресурсы должны быть неотрицательными');
            const capacity = ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].cargoCapacity;
            if (capacity === undefined || cargoSpace(cargo) > capacity)
              invalid(cargoPath, `груз превышает грузоподъёмность ${capacity ?? 0}`);
            return cargo;
          },
        );
        if (cargoByLeg.length !== stops.length + (cyclic ? 1 : 0))
          invalid(`${path}.cargoByLeg`, 'количество участков не совпадает с маршрутом');
        const nextCheckAt = Object.hasOwn(route, 'nextCheckAt')
          ? number(field(route, 'nextCheckAt', path), `${path}.nextCheckAt`, 0)
          : undefined;
        return {
          id, spaceshipId, originPlanetId, stops, cargoByLeg, cyclic, paused,
          ...(nextCheckAt !== undefined ? { nextCheckAt } : {}),
        };
      });
  const nextRouteId = version < 11 ? 1 : integer(
    Object.hasOwn(value, 'nextRouteId')
      ? field(value, 'nextRouteId', 'spaceships')
      : 1,
    'spaceships.nextRouteId',
    1,
  );
  for (const route of routes) if (route.id >= nextRouteId)
    invalid('spaceships.nextRouteId', 'следующий идентификатор маршрута должен быть больше всех существующих');
  return {
    nextId,
    ships,
    projects,
    ...(Object.hasOwn(value, 'flights') ? { flights } : {}),
    routes,
    nextRouteId,
  };
}

function readSnapshot(value: Record<string, unknown>, version: number): GameSave {
  const savedAt = text(field(value, 'savedAt'), 'savedAt');
  const date = new Date(savedAt);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== savedAt)
    invalid('savedAt', 'ожидается корректная дата ISO 8601 UTC');
  const gameTime = number(field(value, 'gameTime'), 'gameTime');
  const lastTick = integer(field(value, 'lastProductionTick'), 'lastProductionTick');
  if (
    lastTick % PRODUCTION_INTERVAL_MS !== 0 ||
    gameTime < lastTick ||
    gameTime - lastTick >= PRODUCTION_INTERVAL_MS
  )
    invalid('lastProductionTick', 'граница шага не согласована с игровым временем');
  const planets = Array.from(array(field(value, 'planets'), 'planets'), (planet, index) =>
    readPlanet(planet, `planets[${index}]`),
  );
  if (planets.length === 0) invalid('planets', 'требуется хотя бы одна планета');
  const byId = new Map<string, SavedPlanet>();
  for (const planet of planets) {
    if (byId.has(planet.id)) invalid('planets', `повторяется идентификатор ${planet.id}`);
    byId.set(planet.id, planet);
  }
  const buildingIds = new Set<number>();
  const colonyIds = new Set<string>();
  const colonies = Array.from(array(field(value, 'colonies'), 'colonies'), (colony, index) =>
    readColony(colony, `colonies[${index}]`, byId, gameTime, lastTick, colonyIds, buildingIds, version),
  );
  const nextBuildingId = integer(field(value, 'nextBuildingId'), 'nextBuildingId', 1);
  for (const id of buildingIds) {
    if (id >= nextBuildingId)
      invalid('nextBuildingId', 'следующий идентификатор должен быть больше всех существующих');
  }
  const creditRemainder = version === 1
    ? 0
    : integer(field(value, 'creditRemainder'), 'creditRemainder');
  if (creditRemainder >= 100)
    invalid('creditRemainder', 'остаток должен быть от 0 до 99 сотых кредита');
  return {
    version: GAME_SAVE_VERSION,
    savedAt,
    gameTime,
    lastProductionTick: lastTick,
    credits: integer(field(value, 'credits'), 'credits'),
    creditRemainder,
    maintenanceShortfall: version === 1
      ? 0
      : integer(field(value, 'maintenanceShortfall'), 'maintenanceShortfall'),
    planets,
    colonies,
    journal: version < 7 ? [] : readJournal(field(value, 'journal'), gameTime, colonyIds, nextBuildingId),
    research: version < 8 ? EMPTY_RESEARCH : readResearch(field(value, 'research'), colonies, gameTime),
    spaceships: version < 9
      ? ShipyardConstants.EMPTY_SPACESHIP_STATE
      : readSpaceshipState(field(value, 'spaceships'), colonies, planets, gameTime, version),
    nextBuildingId,
    manualPaused: boolean(field(value, 'manualPaused'), 'manualPaused'),
  };
}

export function readGameSave(input: unknown): GameSave {
  let decoded: unknown = input;
  if (typeof input === 'string') {
    try {
      decoded = JSON.parse(input);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      throw new GameSavePresentationError('gameSave.errors.invalidJson', {}, 'Сохранение: некорректный JSON.');
    }
  }
  const value = record(decoded, 'корень');
  const version = integer(field(value, 'version'), 'version');
  switch (version) {
    case 1:
    case 2:
    case 3:
    case 4:
    case 5:
    case 6:
    case 7:
    case 8:
    case 9:
    case 10:
    case GAME_SAVE_VERSION:
      return readSnapshot(value, version);
    default:
      throw new GameSavePresentationError('gameSave.errors.unsupportedVersion', {
        version,
        latestVersion: GAME_SAVE_VERSION,
      }, `Сохранение: версия ${version} не поддерживается (поддерживаются версии 1–${GAME_SAVE_VERSION})`);
  }
}
