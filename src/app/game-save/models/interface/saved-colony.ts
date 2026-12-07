import { SavedBuilding } from './saved-building';
import { ColonySatisfactionState } from '../../../planet/models/interface/colony-satisfaction-state';
import { TaxRate } from '../../../planet/models/enum/tax-rate';

export interface SavedColony {
  readonly planetId: string;
  readonly satisfaction: ColonySatisfactionState;
  readonly taxRate: TaxRate;
  readonly growthHalfStep: boolean;
  readonly stocks: {
    readonly minerals: number;
    readonly water: number;
    readonly food: number;
    readonly gas: number;
    readonly population: number;
  };
  readonly deposits: {
    readonly minerals: number;
    readonly gas: number;
  };
  readonly buildings: readonly SavedBuilding[];
}
