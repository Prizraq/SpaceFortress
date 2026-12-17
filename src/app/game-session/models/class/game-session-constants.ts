export const JOURNAL_LIMIT = 20;

export const COLONY_ISSUES = [
  'water-shortage', 'food-shortage', 'water-risk', 'food-risk',
  'minerals-depleted', 'gas-depleted', 'minerals-risk', 'gas-risk',
  'negative-finances', 'minerals-blocked', 'water-blocked',
] as const;

export const SUPPLY_NAMES = { water: 'Вода', food: 'Пища' };
export const DEPOSIT_NAMES = { minerals: 'Минеральное месторождение', gas: 'Газовое месторождение' };
export const DEPOSIT_MINES = { minerals: BuildingType.Minerals, gas: BuildingType.Gas };
export const ISSUE_NAMES: Record<ColonyIssue['code'], string> = {
  'water-shortage': 'нехватка воды для жителей',
  'food-shortage': 'нехватка пищи для жителей',
  'water-risk': 'риск исчерпания запаса воды',
  'food-risk': 'риск исчерпания запаса пищи',
  'minerals-depleted': 'истощение минерального месторождения',
  'gas-depleted': 'истощение газового месторождения',
  'minerals-risk': 'риск исчерпания минерального месторождения',
  'gas-risk': 'риск исчерпания газового месторождения',
  'negative-finances': 'местные расходы превышают доходы',
  'minerals-blocked': 'не хватает минералов для первой шахты',
  'water-blocked': 'не хватает материалов для водной станции и газовой шахты',
  understaffed: 'нехватка работников',
  'no-energy': 'недостаточно энергии',
  disabled: 'здание отключено вручную',
  'financially-disabled': 'финансовое отключение',
};
export const SUMMARY_TABS = [
  { id: 'advisor', label: 'Помощник' },
  { id: 'journal', label: 'Журнал' },
  { id: 'finances', label: 'Финансы' },
  { id: 'research', label: 'Исследование' },
  { id: 'ships', label: 'Корабли' },
  { id: 'routes', label: 'Торговые маршруты' },
] as const;
export const SUMMARY_TRENDS = { rising: 'растёт', falling: 'снижается', stable: 'стабильна' };
export const SUMMARY_SIGNED_NUMBERS = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
export const FINANCIAL_NUMBERS = new Intl.NumberFormat('ru-RU', {
  useGrouping: false, maximumFractionDigits: 2,
});
import { BuildingType } from '../../../planet/models/enum/building-type';
import type { ColonyIssue } from '../interface/colony-issue';

