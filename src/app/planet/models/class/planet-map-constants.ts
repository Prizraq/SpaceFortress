import { BuildingType } from '../enum/building-type';
import { TaxRate } from '../enum/tax-rate';
import { WorkerPriority } from '../enum/worker-priority';

export const HORIZON_CURVE = 12;
export const SKY_HEIGHT = 24;
export const MIN_PANEL_WIDTH = 200;
export const MAX_PANEL_WIDTH = 480;
export const MAP_VERTICAL_SCALE = 0.75;

export const CLUSTER_TYPES: readonly BuildingType[] = [
  BuildingType.Power, BuildingType.Farm, BuildingType.Housing, BuildingType.Minerals, BuildingType.Gas, BuildingType.Water,
];
export const SATISFACTION_TRENDS = { rising: 'Растёт', falling: 'Снижается', stable: 'Стабильна' };
export const SATISFACTION_FACTORS = [
  { key: 'water', label: 'Вода' },
  { key: 'food', label: 'Пища' },
  { key: 'housing', label: 'Жильё' },
  { key: 'employment', label: 'Занятость' },
  { key: 'taxes', label: 'Налоги' },
] as const;
export const CLUSTER_REASONS = {
  construction: 'Строительство не завершено',
  disabled: 'Станция отключена',
  'no-workers': 'Нет персонала',
  'no-output': 'Нет базовой выработки',
  'no-energy': 'Недостаточно энергии',
  isolated: 'Нет подходящих построек на соседних участках',
};
export const TAX_OPTIONS = [
  { rate: TaxRate.Low, label: 'Низкая' },
  { rate: TaxRate.Normal, label: 'Обычная' },
  { rate: TaxRate.High, label: 'Высокая' },
];
export const WORKER_PRIORITIES = Object.values(WorkerPriority);
export const BUILDING_IMAGES: Readonly<Record<BuildingType, string>> = {
  [BuildingType.Base]: 'assets/buildings/MainBase.png',
  [BuildingType.Power]: 'assets/buildings/SolarPower.png',
  [BuildingType.Water]: 'assets/buildings/WaterPurification.png',
  [BuildingType.Minerals]: 'assets/buildings/MineralExtractionFacility.png',
  [BuildingType.Gas]: 'assets/buildings/GasExtractor.png',
  [BuildingType.Housing]: 'assets/buildings/ResidentialHabitat.png',
  [BuildingType.Farm]: 'assets/buildings/Farm.png',
  [BuildingType.ResearchLab]: 'assets/buildings/ScienseLaboratory.png',
  [BuildingType.Shipyard]: 'assets/buildings/shipyard.png',
  [BuildingType.Spaceport]: 'assets/buildings/Spaceport.png',
};
export const INSPECTOR_TABS = [
  { id: 'overview', label: 'Планета' },
  { id: 'building', label: 'Здание' },
] as const;

export const CONTRIBUTION_NUMBER_OPTIONS: Intl.NumberFormatOptions = {
  maximumFractionDigits: 1, signDisplay: 'exceptZero',
};
export const HEADER_NUMBER_OPTIONS: Intl.NumberFormatOptions = { maximumFractionDigits: 0 };
export const HEADER_BALANCE_OPTIONS: Intl.NumberFormatOptions = { maximumFractionDigits: 0, signDisplay: 'exceptZero' };
