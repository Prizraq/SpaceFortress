import type { BuildingType } from '../enum/building-type';
import type { DepletionForecast } from './depletion-forecast';

type SupplyResource = 'water' | 'food';
type DepositResource = 'minerals' | 'gas';

export type ColonyProblem =
  | { readonly kind: 'supply-shortage'; readonly resource: SupplyResource }
  | { readonly kind: 'supply-risk'; readonly resource: SupplyResource; readonly forecast: DepletionForecast }
  | { readonly kind: 'understaffed'; readonly buildingId: number; readonly buildingType: BuildingType; readonly assigned: number; readonly required: number }
  | { readonly kind: 'no-energy'; readonly buildingId: number; readonly buildingType: BuildingType }
  | { readonly kind: 'disabled'; readonly buildingId: number; readonly buildingType: BuildingType; readonly financial: boolean }
  | { readonly kind: 'deposit-depleted'; readonly resource: DepositResource }
  | { readonly kind: 'deposit-risk'; readonly resource: DepositResource; readonly forecast: DepletionForecast }
  | { readonly kind: 'negative-finances' }
  | { readonly kind: 'bootstrap-blocked'; readonly resource: 'minerals' | 'water' };
