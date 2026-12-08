import { MAX_SATISFACTION, MAX_SHORTAGE_MEMORY, NEUTRAL_SATISFACTION } from '../models/class/colony-constants';
import type { ColonySatisfactionState } from '../models/interface/colony-satisfaction-state';
import { TaxRate } from '../models/enum/tax-rate';
import * as ColonyTaxes from './colony-taxes';

import type { SatisfactionConditions } from '../models/interface/satisfaction-conditions';

export function satisfaction(
  state: ColonySatisfactionState,
  conditions: SatisfactionConditions,
  employed: number,
  taxRate: TaxRate,
) {
  const { population, populationCapacity } = conditions;
  const hasResidents = population > 0;
  const reserve = Math.max(1, Math.floor(population / 10));
  const excessUnemployed = Math.max(0, population - employed - reserve);
  const contributions = {
    water: hasResidents ? 10 - 7 * state.waterShortage : 0,
    food: hasResidents ? 10 - 7 * state.foodShortage : 0,
    housing: hasResidents ? 15 - 35 * Math.max(0, population - populationCapacity) / population : 0,
    employment: hasResidents ? 15 - 30 * excessUnemployed / Math.max(1, population - reserve) : 0,
    taxes: hasResidents ? ColonyTaxes.taxDetails(taxRate).satisfaction : 0,
  };
  const total = NEUTRAL_SATISFACTION.current + Object.values(contributions).reduce((sum, value) => sum + value, 0);
  const target = Math.max(0, Math.min(MAX_SATISFACTION, total));
  const current = hasResidents ? state.current : NEUTRAL_SATISFACTION.current;
  const trend: 'rising' | 'falling' | 'stable' =
    target > current ? 'rising' : target < current ? 'falling' : 'stable';
  return { current, target, trend, contributions };
}

export function advanceSatisfaction(
  state: ColonySatisfactionState,
  conditions: SatisfactionConditions,
  employed: number,
  supply: { readonly waterSupplied: boolean; readonly foodSupplied: boolean },
  taxRate: TaxRate,
): ColonySatisfactionState {
  if (conditions.population === 0) return NEUTRAL_SATISFACTION;
  const next = {
    current: state.current,
    waterShortage: updateShortage(state.waterShortage, supply.waterSupplied),
    foodShortage: updateShortage(state.foodShortage, supply.foodSupplied),
  };
  const { target } = satisfaction(next, conditions, employed, taxRate);
  return {
    ...next,
    current: target < state.current
      ? Math.max(target, state.current - 2)
      : Math.min(target, state.current + 1),
  };
}

export function extractionMultiplier(current: number): number {
  return 1 + (current - NEUTRAL_SATISFACTION.current) / 500;
}

function updateShortage(memory: number, supplied: boolean): number {
  return supplied ? Math.max(0, memory - 1) : Math.min(MAX_SHORTAGE_MEMORY, memory + 1);
}
