import { BuildingType } from '../../planet/models/enum/building-type';
import type { Colony } from '../../planet/models/interface/colony';
import { SpaceshipType } from '../models/enum/spaceship-type';
import type { SpaceshipState } from '../models/interface/spaceship-state';
import type { TradeCargo } from '../models/interface/trade-cargo';
import type { TradeRoute } from '../models/interface/trade-route';
import { cargoSpace, validTradeCargo } from './trade-cargo';
import { ShipyardConstants } from '../models/class/shipyard-constants';

export function completedSpaceportColonies(colonies: readonly Colony[]): Colony[] {
  return colonies.filter((colony) => colony.buildings.some((building) =>
    building.type === BuildingType.Spaceport && building.completed,
  ));
}

export function availableRouteStartColonies(
  state: SpaceshipState,
  colonies: readonly Colony[],
): { colony: Colony; ships: readonly (SpaceshipState['ships'][number])[] }[] {
  const occupiedShips = new Set((state.routes ?? []).map((route) => route.spaceshipId));
  for (const flight of state.flights ?? []) occupiedShips.add(flight.id);
  return completedSpaceportColonies(colonies).map((colony) => ({
    colony,
    ships: state.ships.filter((ship) =>
      ship.type === SpaceshipType.Cargo &&
      ship.colonyId === colony.planet.id &&
      !occupiedShips.has(ship.id),
    ),
  })).filter((item) => item.ships.length > 0);
}

export function routeLegCount(route: Pick<TradeRoute, 'stops' | 'cyclic'>): number {
  return route.stops.length + (route.cyclic ? 1 : 0);
}

export function freeCargoShips(state: SpaceshipState, colonyId: string) {
  const assigned = new Set((state.routes ?? []).map((route) => route.spaceshipId));
  return state.ships.filter((ship) =>
    ship.type === SpaceshipType.Cargo &&
    ship.colonyId === colonyId &&
    !assigned.has(ship.id),
  );
}

export function routeUsesColony(state: SpaceshipState, colonyId: string): boolean {
  return (state.routes ?? []).some((route) =>
    route.originPlanetId === colonyId || route.stops.includes(colonyId),
  );
}

export const TRADE_ROUTE_RESOURCE_CHECK_INTERVAL = 10000;

export function partialRouteCargo(
  colony: Colony,
  target: TradeCargo,
): { cargo: TradeCargo; launchCost: number; canLaunch: boolean } {
  const launchCost = ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].launchCostGas;
  const cargo: TradeCargo = {
    minerals: Math.min(Math.max(0, colony.stocks.minerals), target.minerals),
    gas: Math.min(Math.max(0, colony.stocks.gas - launchCost), target.gas),
    water: Math.min(Math.max(0, colony.stocks.water), target.water),
    food: Math.min(Math.max(0, colony.stocks.food), target.food),
  };
  return {
    cargo,
    launchCost,
    canLaunch: colony.stocks.gas >= launchCost && cargoSpace(cargo) > 0,
  };
}

export function nextRouteLeg(
  route: TradeRoute,
  colonyId: string,
): { destinationPlanetId: string; cargoIndex: number } | null {
  if (colonyId === route.originPlanetId) {
    if (!route.stops.length) return null;
    return { destinationPlanetId: route.stops[0], cargoIndex: 0 };
  }
  const stopIndex = route.stops.indexOf(colonyId);
  if (stopIndex < 0) return null;
  if (stopIndex + 1 < route.stops.length)
    return {
      destinationPlanetId: route.stops[stopIndex + 1],
      cargoIndex: stopIndex + 1,
    };
  if (route.cyclic)
    return {
      destinationPlanetId: route.originPlanetId,
      cargoIndex: route.stops.length,
    };
  return null;
}

export function validateTradeRoute(
  state: SpaceshipState,
  originPlanetId: string,
  spaceshipId: number,
  stops: readonly string[],
  cargoByLeg: readonly TradeCargo[],
  cyclic: boolean,
  colonies: readonly Colony[],
  editingRouteId?: number,
): string | null {
  if (!originPlanetId) return 'Выберите начальную колонию.';
  if (!stops.length) return 'Добавьте хотя бы одну остановку.';
  if (stops.includes(originPlanetId)) return 'Начальная колония не должна повторяться в остановках.';
  if (new Set(stops).size !== stops.length) return 'Остановка не должна повторяться в маршруте.';
  const availableColonies = new Map(completedSpaceportColonies(colonies).map((colony) => [colony.planet.id, colony]));
  if (!availableColonies.has(originPlanetId)) return 'Начальная колония не имеет завершённого космодрома.';
  if (stops.some((stop) => !availableColonies.has(stop))) return 'Каждая остановка должна иметь завершённый космодром.';
  const ship = state.ships.find((item) => item.id === spaceshipId);
  const flying = (state.flights ?? []).some((flight) =>
    flight.id === spaceshipId && flight.type === SpaceshipType.Cargo,
  );
  if (!ship && !flying) return 'Выберите грузовой корабль.';
  if (ship && ship.type !== SpaceshipType.Cargo) return 'Выберите грузовой корабль.';
  if (ship && ship.colonyId !== originPlanetId) return 'Корабль должен находиться в начальной колонии.';
  const occupiedByOther = (state.routes ?? []).some((route) =>
    route.spaceshipId === spaceshipId && route.id !== editingRouteId,
  );
  if (occupiedByOther) return 'Этот грузовой корабль уже назначен на другой маршрут.';
  if (!editingRouteId && (state.flights ?? []).some((flight) => flight.id === spaceshipId))
    return 'Корабль занят другим игровым перелётом.';
  const expectedLegs = stops.length + (cyclic ? 1 : 0);
  if (cargoByLeg.length !== expectedLegs) return 'Для каждого участка маршрута должен быть настроен груз.';
  const capacity = ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].cargoCapacity;
  if (capacity === undefined) return 'У грузового корабля не задана грузоподъёмность.';
  for (const cargo of cargoByLeg) {
    if (!validTradeCargo(cargo)) return 'Груз может содержать только неотрицательные значения.';
    if (cargoSpace(cargo) > capacity) return `Груз участка превышает грузоподъёмность: ${capacity}.`;
  }
  return null;
}
