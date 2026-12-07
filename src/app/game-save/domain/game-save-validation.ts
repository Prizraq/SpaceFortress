import { BuildingType } from '../../planet/models/enum/building-type';
import { WorkerPriority, isWorkerPriority } from '../../planet/models/enum/worker-priority';
import { TaxRate, isTaxRate } from '../../planet/models/enum/tax-rate';
import {
  ColonySatisfactionState,
  MAX_SATISFACTION,
  MAX_SHORTAGE_MEMORY,
  NEUTRAL_SATISFACTION,
} from '../../planet/models/interface/colony-satisfaction-state';
import { GAME_SAVE_VERSION, GameSave } from '../models/interface/game-save';
import { SavedBuilding } from '../models/interface/saved-building';
import { SavedColony } from '../models/interface/saved-colony';
import { SavedPlanet } from '../models/interface/saved-planet';
import * as BuildingCatalogue from '../../planet/domain/building-catalogue';
import * as ColonySimulation from '../../planet/domain/colony-simulation';
import { COLONY_ISSUES, ColonyIssue, JOURNAL_LIMIT, JournalEntry } from '../../game-session/models/interface/journal-entry';

function invalid(path: string, reason: string): never {
  throw new Error(`Сохранение: ${path} — ${reason}.`);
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
        Math.ceil(base.completesAt / ColonySimulation.PRODUCTION_INTERVAL_MS) * ColonySimulation.PRODUCTION_INTERVAL_MS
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
      if (code === 'understaffed' || code === 'disabled' || code === 'financially-disabled') {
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

function readSnapshot(value: Record<string, unknown>, version: number): GameSave {
  const savedAt = text(field(value, 'savedAt'), 'savedAt');
  const date = new Date(savedAt);
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== savedAt)
    invalid('savedAt', 'ожидается корректная дата ISO 8601 UTC');
  const gameTime = number(field(value, 'gameTime'), 'gameTime');
  const lastTick = integer(field(value, 'lastProductionTick'), 'lastProductionTick');
  if (
    lastTick % ColonySimulation.PRODUCTION_INTERVAL_MS !== 0 ||
    gameTime < lastTick ||
    gameTime - lastTick >= ColonySimulation.PRODUCTION_INTERVAL_MS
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
      throw new Error('Сохранение: некорректный JSON.', { cause: error });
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
    case GAME_SAVE_VERSION:
      return readSnapshot(value, version);
    default:
      return invalid(
        'version',
        `версия ${version} не поддерживается (поддерживаются версии 1–${GAME_SAVE_VERSION})`,
      );
  }
}
