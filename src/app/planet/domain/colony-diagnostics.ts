import { BuildingType } from '../models/enum/building-type';
import { BuildingStatus } from '../models/enum/building-status';
import { Colony } from '../models/interface/colony';
import type { ColonyProblem } from '../models/interface/colony-problem';
import type { DepletionForecast } from '../models/interface/depletion-forecast';
import * as BuildingCatalogue from '../models/class/building-constants';
import { PRODUCTION_INTERVAL_MS } from '../models/class/colony-constants';
import * as ColonyFinance from './colony-finances';
import * as ColonySatisfaction from './colony-satisfaction';
import * as ColonySimulation from './colony-simulation';
import * as ColonyWorkforce from './colony-workforce';

export function inspectColony(colony: Colony) {
  const workforce = ColonyWorkforce.colonyWorkforce(colony);
  const supply = ColonySimulation.projectResourceSupply(colony, workforce);
  const finances = ColonyFinance.colonyFinances(colony);
  const { stocks, buildings } = colony;
  const problems: ColonyProblem[] = [];
  for (const resource of ['water', 'food'] as const) {
    const { populationSupplied, balance } = supply[resource];
    if (!populationSupplied) {
      problems.push({ kind: 'supply-shortage', resource });
    } else {
      const draw = resource === 'water' ? stockBalance(stocks.water, supply.water.remaining) : balance;
      const forecast = depletion(stocks[resource], draw);
      if (forecast) problems.push({ kind: 'supply-risk', resource, forecast });
    }
  }
  for (const building of buildings) {
    if (!building.completed) continue;
    if (!building.enabled) {
      problems.push({
        kind: 'disabled', buildingId: building.id, buildingType: building.type, financial: !!building.disabledByFinance,
      });
      continue;
    }
    const assigned = workforce.workers.get(building.id) ?? 0;
    const required = BuildingCatalogue.BUILDINGS_BY_TYPE[building.type].workersRequired;
    if (assigned < required) {
      problems.push({ kind: 'understaffed', buildingId: building.id, buildingType: building.type, assigned, required });
    }
    if (workforce.status(building) === BuildingStatus.NoEnergy) {
      problems.push({ kind: 'no-energy', buildingId: building.id, buildingType: building.type });
    }
  }
  for (const [resource, type] of [['minerals', BuildingType.Minerals], ['gas', BuildingType.Gas]] as const) {
    if (!buildings.some((building) => building.completed && building.type === type)) continue;
    const stock = colony.deposits[resource];
    if (stock === 0) {
      problems.push({ kind: 'deposit-depleted', resource });
    } else {
      const forecast = depletion(stock, stockBalance(stock, supply.deposits[resource]));
      if (forecast) problems.push({ kind: 'deposit-risk', resource, forecast });
    }
  }
  if (finances.balance < 0) problems.push({ kind: 'negative-finances' });
  const bootstrap = blockedBootstrap(colony, supply.water.production - ColonySimulation.populationWaterDemand(stocks.population));
  if (bootstrap) problems.push({ kind: 'bootstrap-blocked', resource: bootstrap });
  return {
    planet: colony.planet,
    residents: stocks.population,
    capacity: stocks.populationCapacity,
    employed: workforce.employed,
    available: stocks.population - workforce.employed,
    satisfaction: ColonySatisfaction.satisfaction(colony.satisfaction, stocks, workforce.employed, colony.taxRate),
    water: { stock: stocks.water, balance: supply.water.balance },
    food: { stock: stocks.food, balance: supply.food.balance },
    energyUnits: workforce.energyUnits,
    finances,
    problems,
  };
}

function depletion(stock: number, balance: number): DepletionForecast | undefined {
  if (stock <= 0 || balance >= 0) return undefined;
  const stepSeconds = PRODUCTION_INTERVAL_MS / 1000;
  return { stock, balance, seconds: Math.ceil(stock * stepSeconds / -balance) };
}

function stockBalance(stock: number, remaining: number): number {
  const before = Math.round(stock * 10);
  const after = Math.round(remaining * 10);
  return before / 10 === stock && after / 10 === remaining ? (after - before) / 10 : remaining - stock;
}

function blockedBootstrap(colony: Colony, waterBalanceWithoutIndustry: number): 'minerals' | 'water' | undefined {
  const { stocks, buildings, deposits } = colony;
  const has = (type: BuildingType) => buildings.some((building) => building.type === type);
  if (!buildings.some((building) => building.type === BuildingType.Base && building.completed)) return;
  const definitions = BuildingCatalogue.BUILDINGS_BY_TYPE;
  if (
    deposits.minerals > 0 && !has(BuildingType.Minerals) &&
    stocks.minerals < definitions[BuildingType.Minerals].costMinerals
  ) return 'minerals';
  if (
    colony.planet.resourses.water > 0 && deposits.gas > 0 &&
    !has(BuildingType.Water) && !has(BuildingType.Gas) &&
    stocks.water === 0 && waterBalanceWithoutIndustry <= 0 &&
    stocks.gas < definitions[BuildingType.Water].costGas
  ) return 'water';
  return undefined;
}
