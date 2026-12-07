import { describe, expect, it } from 'vitest';
import { TaxRate } from '../models/enum/tax-rate';
import { NEUTRAL_SATISFACTION } from '../models/interface/colony-satisfaction-state';
import * as ColonySatisfaction from './colony-satisfaction';

const conditions = { population: 20, populationCapacity: 20 };
const supplied = { waterSupplied: true, foodSupplied: true };
const dry = { ...supplied, waterSupplied: false };

describe('colony satisfaction', () => {
  it('distinguishes one water shortage from a sustained one and recovers gradually', () => {
    const healthy = { ...NEUTRAL_SATISFACTION, current: 100 };
    const step = (state: typeof healthy, supply: typeof supplied) =>
      ColonySatisfaction.advanceSatisfaction(state, conditions, 18, supply, TaxRate.Normal);
    const brief = step(healthy, dry);
    expect(brief).toEqual({ current: 98, waterShortage: 1, foodShortage: 0 });
    const assessment = ColonySatisfaction.satisfaction(brief, conditions, 18, TaxRate.Normal);
    expect(assessment).toMatchObject({ target: 93, trend: 'falling', contributions: { water: 3, food: 10 } });
    expect(step(brief, supplied).current).toBe(99);
    expect(step(step(brief, supplied), supplied)).toEqual(healthy);

    let prolonged = brief;
    for (let i = 0; i < 4; i++) prolonged = step(prolonged, dry);
    expect(prolonged).toEqual({ current: 90, waterShortage: 5, foodShortage: 0 });
    expect(step(prolonged, dry).waterShortage).toBe(5);
    const recovery = Array.from({ length: 6 }, () => {
      prolonged = step(prolonged, supplied);
      return prolonged.current;
    });
    expect(recovery).toEqual([88, 86, 86, 87, 88, 89]);
    expect(prolonged.waterShortage).toBe(0);
  });

  it('scores housing, independent food shortages and unemployment beyond the reserve', () => {
    const mood = ColonySatisfaction.advanceSatisfaction(NEUTRAL_SATISFACTION, conditions, 18, {
      ...supplied, foodSupplied: false,
    }, TaxRate.Normal);
    expect(ColonySatisfaction.satisfaction(mood, conditions, 18, TaxRate.Normal).contributions).toEqual({
      water: 10, food: 3, housing: 15, employment: 15, taxes: 0,
    });
    expect(ColonySatisfaction.satisfaction(mood, conditions, 9, TaxRate.Normal).contributions.employment).toBe(0);
    expect(ColonySatisfaction.satisfaction(mood, { ...conditions, populationCapacity: 10 }, 0, TaxRate.Normal))
      .toMatchObject({ contributions: { housing: -2.5, employment: -15 } });
  });

  it('reports neutral conditions with no residents and clears the shortage memory', () => {
    const state = { current: 20, waterShortage: 5, foodShortage: 4 };
    const empty = { ...conditions, population: 0 };
    expect(ColonySatisfaction.satisfaction(state, empty, 0, TaxRate.High)).toEqual({
      current: 50, target: 50, trend: 'stable',
      contributions: { water: 0, food: 0, housing: 0, employment: 0, taxes: 0 },
    });
    expect(ColonySatisfaction.advanceSatisfaction(state, empty, 0, supplied, TaxRate.High)).toEqual(NEUTRAL_SATISFACTION);
  });
});
