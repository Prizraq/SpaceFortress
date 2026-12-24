export const JOURNAL_LIMIT = 20;

export const COLONY_ISSUES = [
  'water-shortage', 'food-shortage', 'water-risk', 'food-risk',
  'minerals-depleted', 'gas-depleted', 'minerals-risk', 'gas-risk',
  'negative-finances', 'minerals-blocked', 'water-blocked',
] as const;

export const DEPOSIT_MINES = { minerals: BuildingType.Minerals, gas: BuildingType.Gas };
export const SUMMARY_TABS = [
  'advisor', 'journal', 'finances', 'research', 'ships', 'routes',
] as const;
export const SUMMARY_SIGNED_NUMBER_OPTIONS: Intl.NumberFormatOptions = { maximumFractionDigits: 2, signDisplay: 'exceptZero' };
export const FINANCIAL_NUMBER_OPTIONS: Intl.NumberFormatOptions = {
  useGrouping: false, maximumFractionDigits: 2,
};
import { BuildingType } from '../../../planet/models/enum/building-type';

