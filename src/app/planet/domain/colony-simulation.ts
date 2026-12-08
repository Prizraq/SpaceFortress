import { BuildingStatus } from '../models/enum/building-status';
import { BuildingType } from '../models/enum/building-type';
import { ProducedResource } from '../models/enum/produced-resource';
import { TaxRate } from '../models/enum/tax-rate';
import { BuildingDefinition } from '../models/interface/building-definition';
import { Colony } from '../models/interface/colony';
import { NEUTRAL_SATISFACTION } from '../models/class/colony-constants';
import { PlanetStockpile } from '../models/interface/planet-stockpile';
import { Planet } from '../../shared/models/interface/planet';
import * as BuildingCatalogue from '../models/class/building-constants';
import * as ColonySatisfaction from './colony-satisfaction';
import * as ColonyWorkforce from './colony-workforce';
import { housingClusters, isMine, productionClusters } from './building-clusters';

export { gridSize } from './colony-grid';

export function productionYield(planet: Colony['planet'], definition: BuildingDefinition, bonus = 0): number {
  return definition.yieldFor(planet) * (1 + bonus / 100);
}

function productionEfficiency(
  colony: Colony, definition: BuildingDefinition, efficiency: number,
): number {
  const withResearch = efficiency * (1 + (colony.researchBonuses?.[definition.type] ?? 0) / 100);
  return definition.production === ProducedResource.Minerals ||
    definition.production === ProducedResource.Gas
    ? withResearch * ColonySatisfaction.extractionMultiplier(colony.satisfaction.current)
    : withResearch;
}

export function projectedProduction(
  colony: Colony, definition: BuildingDefinition, efficiency: number,
): number {
  return definition.productionFor(
    colony.planet, colony.deposits, productionEfficiency(colony, definition, efficiency),
  );
}

export function populationWaterDemand(population: number): number {
  return population / 10;
}

export function populationFoodDemand(population: number): number {
  return population / 5;
}

export function foodEconomy(colony: Colony, workforce = ColonyWorkforce.colonyWorkforce(colony)) {
  const stocks = { ...colony.stocks };
  const { foodProduction } = runLifeSupport(
    colony,
    stocks,
    { ...colony.deposits },
    new Map<number, BuildingStatus>(),
    workforce,
  );
  return foodBalance(colony.stocks.population, foodProduction);
}

function foodBalance(population: number, foodProduction: number) {
  const consumption = populationFoodDemand(population);
  return {
    production: foodProduction,
    consumption,
    balance: Math.round((foodProduction - consumption) * 10) / 10,
  };
}

export function waterEconomy(colony: Colony, workforce = ColonyWorkforce.colonyWorkforce(colony)) {
  let production = 0;
  let consumption = populationWaterDemand(colony.stocks.population);
  const populationDemand = consumption;
  const stations = productionClusters(colony, BuildingType.Water, workforce.efficiency, workforce.staffing);
  for (const building of colony.buildings) {
    if (!building.completed || !building.enabled) continue;
    const definition = BuildingCatalogue.BUILDINGS_BY_TYPE[building.type];
    production += definition.waterSupply;
    const efficiency = workforce.efficiency(building) * (1 + (stations.entries.get(building.id)?.rate ?? 0));
    const amount = projectedProduction(colony, definition, efficiency);
    if (definition.production === ProducedResource.Water) production += Math.round(amount * 10) / 10;
    if (amount > 0) consumption += definition.waterUse;
  }
  return {
    production,
    consumption,
    balance: Math.round((production - consumption) * 10) / 10,
    populationSupplied: colony.stocks.water + production >= populationDemand,
  };
}

export function projectResourceSupply(
  colony: Colony, workforce = ColonyWorkforce.colonyWorkforce(colony),
) {
  const stocks = { ...colony.stocks };
  const deposits = { ...colony.deposits };
  const statuses = new Map<number, BuildingStatus>();
  const lifeSupport = runLifeSupport(colony, stocks, deposits, statuses, workforce);
  const food = foodBalance(stocks.population, lifeSupport.foodProduction);
  const foodSupplied = stocks.food >= food.consumption;
  runIndustry(colony, stocks, deposits, statuses, lifeSupport);
  return {
    water: {
      ...waterEconomy(colony, workforce),
      populationSupplied: lifeSupport.waterSupplied,
      remaining: stocks.water,
    },
    food: { ...food, populationSupplied: foodSupplied },
    deposits,
  };
}

export function freezePlanet(planet: Colony['planet']): Colony['planet'] {
  return Object.freeze({
    ...planet,
    resourses: Object.freeze({ ...planet.resourses }),
  });
}

export function freezeColony(colony: Colony): Colony {
  return Object.freeze({
    ...colony,
    planet: freezePlanet(colony.planet),
    stocks: Object.freeze({ ...colony.stocks }),
    satisfaction: Object.isFrozen(colony.satisfaction)
      ? colony.satisfaction
      : Object.freeze({ ...colony.satisfaction }),
    deposits: Object.freeze({ ...colony.deposits }),
    buildings: Object.freeze(colony.buildings.map((building) => Object.freeze({ ...building }))),
  });
}

export function recalculateColonyWorkforce(
  colony: Colony,
  workforce = ColonyWorkforce.colonyWorkforce(colony),
): Colony {
  return {
    ...colony,
    stocks: { ...colony.stocks, energy: workforce.energy },
    buildings: colony.buildings.map((building) => ({
      ...building,
      status:
        workforce.status(building) ??
        (building.status === BuildingStatus.NoWorkers ||
        building.status === BuildingStatus.NoEnergy ||
        building.status === BuildingStatus.Disabled ||
        building.status === BuildingStatus.FinanciallyDisabled
          ? BuildingStatus.Working
          : building.status),
    })),
  };
}

export function createColony(planet: Planet): Colony {
  return freezeColony({
    planet,
    stocks: {
      minerals: 240,
      water: 160,
      food: 100,
      gas: 120,
      energy: 0,
      population: 0,
      populationCapacity: 0,
    },
    deposits: { minerals: planet.resourses.minerals * 1000, gas: planet.resourses.gas * 1000 },
    satisfaction: NEUTRAL_SATISFACTION,
    taxRate: TaxRate.Normal,
    growthHalfStep: false,
    buildings: [],
  });
}

export function recalculateColony(colony: Colony): Colony {
  const stocks = {
    ...colony.stocks,
    populationCapacity: colony.buildings.reduce(
      (capacity, building) =>
        capacity + (building.completed ? BuildingCatalogue.BUILDINGS_BY_TYPE[building.type].populationCapacity : 0),
      0,
    ) + housingClusters(colony).bonus,
  };
  const restored = { ...colony, stocks };
  const projectedStocks = { ...stocks };
  const deposits = { ...colony.deposits };
  const statuses = new Map<number, BuildingStatus>();
  const lifeSupport = runLifeSupport(restored, projectedStocks, deposits, statuses);
  runIndustry(restored, projectedStocks, deposits, statuses, lifeSupport);
  return freezeColony(
    recalculateColonyWorkforce({
      ...restored,
      buildings: colony.buildings.map((building) => ({
        ...building,
        status: statuses.get(building.id) ?? BuildingStatus.Working,
      })),
    }),
  );
}

export function advanceColony(colony: Colony, now: number): Colony {
  if (!colony.buildings.length) {
    if (colony.stocks.population > 0) return colony;
    return colony.satisfaction === NEUTRAL_SATISFACTION && !colony.growthHalfStep
      ? colony
      : freezeColony({ ...colony, satisfaction: NEUTRAL_SATISFACTION, growthHalfStep: false });
  }
  const stocks = { ...colony.stocks };
  const deposits = { ...colony.deposits };
  const statuses = new Map<number, BuildingStatus>();
  const lifeSupport = runLifeSupport(colony, stocks, deposits, statuses);
  const { waterSupplied, waterProduction, foodProduction } = lifeSupport;
  const foodSupplied = stocks.food >= populationFoodDemand(stocks.population);
  stocks.food = Math.max(0, Math.round(stocks.food * 10) - stocks.population * 2) / 10;
  let growthHalfStep = false;
  if (!foodSupplied || !waterSupplied || stocks.population > stocks.populationCapacity) {
    stocks.population = Math.max(0, stocks.population - 1);
  } else if (
    stocks.population < stocks.populationCapacity &&
    (stocks.water > 0 || waterProduction >= populationWaterDemand(stocks.population + 1)) &&
    (stocks.food > 0 || foodProduction >= populationFoodDemand(stocks.population + 1))
  ) {
    if (
      stocks.population === 0 ||
      colony.satisfaction.current >= NEUTRAL_SATISFACTION.current ||
      colony.growthHalfStep
    ) {
      stocks.population++;
    } else {
      growthHalfStep = true;
    }
  }
  runIndustry(colony, stocks, deposits, statuses, lifeSupport);
  const buildings = colony.buildings.map((building) => {
    if (!building.completed && now >= building.completesAt) {
      BuildingCatalogue.BUILDINGS_BY_TYPE[building.type].complete(stocks);
      return { ...building, completed: true, status: BuildingStatus.Working };
    }
    return { ...building, status: statuses.get(building.id) ?? building.status };
  });
  const next = { ...colony, stocks, deposits, buildings, growthHalfStep };
  if (buildings.some((building, index) =>
    building.type === BuildingType.Housing && building.completed && !colony.buildings[index].completed,
  )) {
    stocks.populationCapacity += housingClusters(next).bonus - housingClusters(colony).bonus;
  }
  const workforce = ColonyWorkforce.colonyWorkforce(next);
  const satisfaction = colony.stocks.population === 0
    ? NEUTRAL_SATISFACTION
    : ColonySatisfaction.advanceSatisfaction(
        colony.satisfaction, stocks, workforce.employed, { waterSupplied, foodSupplied }, colony.taxRate,
      );
  return freezeColony(recalculateColonyWorkforce({ ...next, satisfaction }, workforce));
}

function runIndustry(
  colony: Colony,
  stocks: PlanetStockpile,
  deposits: Colony['deposits'],
  statuses: Map<number, BuildingStatus>,
  { active, workforce }: ReturnType<typeof runLifeSupport>,
): void {
  const mines = new Map(
    ([BuildingType.Minerals, BuildingType.Gas] as const)
      .filter((type) => active.some((building) => building.type === type))
      .map((type) => [type, productionClusters(colony, type, workforce.efficiency, workforce.staffing)]),
  );
  for (const building of active) {
    const definition = BuildingCatalogue.BUILDINGS_BY_TYPE[building.type];
    if (
      definition.production === ProducedResource.Water ||
      definition.production === ProducedResource.Food
    )
      continue;
    const rate = isMine(building.type) ? mines.get(building.type)?.entries.get(building.id)?.rate ?? 0 : 0;
    statuses.set(
      building.id,
      definition.produce(
        colony.planet, stocks, deposits,
        productionEfficiency(colony, definition, workforce.efficiency(building) * (1 + rate)),
      ),
    );
  }
}

function runLifeSupport(
  colony: Colony,
  stocks: PlanetStockpile,
  deposits: Pick<PlanetStockpile, 'minerals' | 'gas'>,
  statuses: Map<number, BuildingStatus>,
  workforce = ColonyWorkforce.colonyWorkforce(colony),
) {
  const active = colony.buildings
    .filter((building) => {
      const status = workforce.status(building);
      if (status) statuses.set(building.id, status);
      return building.completed && status === null;
    })
    .sort((first, second) => first.id - second.id);
  const initialFood = stocks.food;
  const initialWater = stocks.water;
  for (const building of active) {
    BuildingCatalogue.BUILDINGS_BY_TYPE[building.type].provideLifeSupport(stocks);
  }
  const stations = productionClusters(colony, BuildingType.Water, workforce.efficiency, workforce.staffing);
  for (const building of active) {
    const definition = BuildingCatalogue.BUILDINGS_BY_TYPE[building.type];
    if (definition.production !== ProducedResource.Water) continue;
    statuses.set(
      building.id,
      definition.produce(
        colony.planet, stocks, deposits,
        productionEfficiency(colony, definition, workforce.efficiency(building) * (1 + (stations.entries.get(building.id)?.rate ?? 0))),
      ),
    );
  }
  const waterProduction = Math.round((stocks.water - initialWater) * 10) / 10;
  const waterSupplied = stocks.water >= populationWaterDemand(stocks.population);
  // Keep tenths exact so repeated consumption cannot leave floating-point residue.
  stocks.water = Math.max(0, Math.round(stocks.water * 10) - stocks.population) / 10;
  const farms = productionClusters(colony, BuildingType.Farm, workforce.efficiency, workforce.staffing);
  for (const building of active) {
    const definition = BuildingCatalogue.BUILDINGS_BY_TYPE[building.type];
    if (definition.production !== ProducedResource.Food) continue;
    statuses.set(
      building.id,
      definition.produce(
        colony.planet, stocks, deposits,
        productionEfficiency(colony, definition, workforce.efficiency(building) * (1 + (farms.entries.get(building.id)?.rate ?? 0))),
      ),
    );
  }
  return {
    active,
    workforce,
    waterSupplied,
    waterProduction,
    foodProduction: Math.round((stocks.food - initialFood) * 10) / 10,
  };
}
