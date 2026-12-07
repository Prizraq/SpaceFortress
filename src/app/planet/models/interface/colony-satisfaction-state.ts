export interface ColonySatisfactionState {
  readonly current: number;
  readonly waterShortage: number;
  readonly foodShortage: number;
}

export const MAX_SATISFACTION = 100;
export const MAX_SHORTAGE_MEMORY = 5;
export const NEUTRAL_SATISFACTION: ColonySatisfactionState = Object.freeze({
  current: 50,
  waterShortage: 0,
  foodShortage: 0,
});
