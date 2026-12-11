import { colonyGrid, gridSize } from '../../planet/domain/colony-grid';
import { colonyWorkforce } from '../../planet/domain/colony-workforce';
import { BuildingType } from '../../planet/models/enum/building-type';
import type { Colony } from '../../planet/models/interface/colony';
import { ShipyardConstants } from '../models/class/shipyard-constants';
import { freezeSpaceshipState } from '../helpers/shipyard-snapshot';
import { technology } from '../../research/domain/research-catalogue';
import type { ResearchId } from '../../research/models/interface/research-id';
import type { Spaceship } from '../models/interface/spaceship';
import type { SpaceshipCost } from '../models/interface/spaceship-cost';
import type { SpaceshipType } from '../models/interface/spaceship-type';
import type { SpaceshipProject } from '../models/interface/spaceship-project';
import type { SpaceshipState } from '../models/interface/spaceship-state';

export function shipyards(colonies: readonly Colony[]) {
  return colonies.flatMap((colony) => {
    const buildings = colony.buildings.filter(
      (building) => building.type === BuildingType.Shipyard && building.completed,
    );
    if (!buildings.length) return [];
    const workforce = colonyWorkforce(colony);
    const active = new Map(
      buildings.filter((building) => workforce.efficiency(building) > 0)
        .map((building) => [building.tile, building.id]),
    );
    const { neighbors } = colonyGrid(gridSize(colony.planet.radius));
    return buildings.map((building) => ({
      id: building.id,
      colony,
      building,
      status: workforce.status(building),
      efficiency: workforce.efficiency(building),
      neighbors: neighbors[building.tile].flatMap((tile) => {
        const id = active.get(tile);
        return id === undefined ? [] : [id];
      }),
    }));
  });
}

export type ShipyardFacility = ReturnType<typeof shipyards>[number];

export function availableSpaceshipTypes(completed: readonly ResearchId[]): SpaceshipType[] {
  return ShipyardConstants.SPACESHIP_TYPES.filter((type) =>
    completed.includes(ShipyardConstants.RESEARCH_BY_SPACESHIP[type]),
  );
}

export function productionRate(facility: ShipyardFacility): number {
  if (facility.efficiency <= 0) return 0;
  return facility.efficiency *
    (1 + ShipyardConstants.NEIGHBOR_BONUS * Math.min(ShipyardConstants.MAX_NEIGHBORS, facility.neighbors.length));
}

export function productionProgress(project: SpaceshipProject, definition: Spaceship): number {
  return project.progress / (definition.buildTime * 1000);
}

export function estimateSeconds(project: SpaceshipProject, facility: ShipyardFacility): number | null {
  const rate = productionRate(facility);
  return rate
    ? Math.ceil((ShipyardConstants.SPACESHIPS[project.type].buildTime * 1000 - project.progress) / rate / 1000)
    : null;
}

export function startProblem(
  type: SpaceshipType,
  facility: ShipyardFacility | undefined,
  busy: boolean,
  stocks: Colony['stocks'] | undefined,
  credits: number,
  paused: boolean,
  completedResearch: readonly ResearchId[],
): string | null {
  if (paused) return 'Игра на паузе.';
  if (!availableSpaceshipTypes(completedResearch).includes(type))
    return `Сначала завершите исследование «${technology(ShipyardConstants.RESEARCH_BY_SPACESHIP[type]).name}».`;
  if (!facility) return 'В выбранной колонии нет завершённой верфи.';
  if (facility.efficiency <= 0) return 'Верфи нужны энергия и работники.';
  if (busy) return 'Эта верфь уже занята. Выберите другую верфь или дождитесь завершения.';
  const { cost } = ShipyardConstants.SPACESHIPS[type];
  if (!stocks || stocks.minerals < cost.minerals || stocks.water < cost.water || stocks.gas < cost.gas)
    return 'Не хватает местных ресурсов.';
  if (credits < cost.credits) return 'Недостаточно кредитов.';
  return null;
}

export function assignSpaceship(
  state: SpaceshipState,
  type: SpaceshipType,
  facility: ShipyardFacility,
  startedAt: number,
): SpaceshipState {
  const definition = ShipyardConstants.SPACESHIPS[type];
  return freezeSpaceshipState({
    ...state,
    nextId: state.nextId + 1,
    projects: [...state.projects, {
      id: state.nextId,
      type,
      colonyId: facility.colony.planet.id,
      shipyardId: facility.id,
      startedAt,
      progress: 0,
      paid: definition.cost,
    }],
  });
}

export function refundFor(project: SpaceshipProject): SpaceshipCost {
  const remaining = Math.max(0, 1 - productionProgress(project, ShipyardConstants.SPACESHIPS[project.type]));
  const refund = (amount: number) => Math.floor(amount * remaining * 10 + 1e-9) / 10;
  return {
    credits: Math.floor(project.paid.credits * remaining + 1e-9),
    minerals: refund(project.paid.minerals),
    water: refund(project.paid.water),
    gas: refund(project.paid.gas),
  };
}

export function advanceProduction(
  state: SpaceshipState,
  colonies: readonly Colony[],
  start: number,
  end: number,
): SpaceshipState {
  if (!state.projects.length) return state;
  const facilities = new Map(shipyards(colonies).map((facility) => [facility.id, facility]));
  let changed = false;
  const ships = [...state.ships];
  const projects = state.projects.flatMap((project) => {
    const facility = facilities.get(project.shipyardId);
    const rate = facility ? productionRate(facility) : 0;
    const activeFrom = Math.max(start, project.startedAt);
    const available = Math.max(0, end - activeFrom);
    const work = rate * available;
    if (!work) return [project];
    changed = true;
    const required = ShipyardConstants.SPACESHIPS[project.type].buildTime * 1000;
    const progress = project.progress + work;
    if (progress + 1e-8 < required) return [{ ...project, progress }];
    const completedAt = activeFrom + Math.max(0, required - project.progress) / rate;
    ships.push({
      id: project.id,
      type: project.type,
      colonyId: project.colonyId,
      builtAt: completedAt,
    });
    return [];
  });
  return changed ? freezeSpaceshipState({ ...state, ships, projects }) : state;
}
