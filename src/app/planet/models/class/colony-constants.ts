import { Direction, defineHex } from 'honeycomb-grid';
import { BuildingType } from '../enum/building-type';
import { TaxRate } from '../enum/tax-rate';
import { WorkerPriority } from '../enum/worker-priority';
import type { ColonySatisfactionState } from '../interface/colony-satisfaction-state';
import { BUILDINGS_BY_TYPE } from './building-constants';

export const PRODUCTION_INTERVAL_MS = 2000;
export const HEX_RADIUS = 30;
export const COLONY_HEX = defineHex({ dimensions: HEX_RADIUS, origin: 'topLeft' });
export const HEX_DIRECTIONS = [Direction.NE, Direction.E, Direction.SE, Direction.SW, Direction.W, Direction.NW];

export const MAX_SATISFACTION = 100;
export const MAX_SHORTAGE_MEMORY = 5;
export const NEUTRAL_SATISFACTION: ColonySatisfactionState = Object.freeze({
  current: 50,
  waterShortage: 0,
  foodShortage: 0,
});

export const TAX_RATES: Readonly<Record<TaxRate, { readonly centsPerMinute: number; readonly satisfaction: number }>> = {
  [TaxRate.Low]: { centsPerMinute: 450, satisfaction: 10 },
  [TaxRate.Normal]: { centsPerMinute: 600, satisfaction: 0 },
  [TaxRate.High]: { centsPerMinute: 750, satisfaction: -10 },
};

export const WORKER_PRIORITY_RANK: Readonly<Record<WorkerPriority, number>> = {
  [WorkerPriority.High]: 0,
  [WorkerPriority.Normal]: 1,
  [WorkerPriority.Low]: 2,
};

export const SOLAR_STATION = BUILDINGS_BY_TYPE[BuildingType.Power];
export const SOLAR_STATION_JOBS = BigInt(SOLAR_STATION.workersRequired);
// The base has denominator jobs; the bonus rate has denominator 20 * jobs.
export const ENERGY_SCALE = 20n * SOLAR_STATION_JOBS * SOLAR_STATION_JOBS;
