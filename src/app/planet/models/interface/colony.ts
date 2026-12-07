import { PlacedBuilding } from './placed-building';
import { Planet } from '../../../shared/models/interface/planet';
import { PlanetStockpile } from './planet-stockpile';
import { ColonySatisfactionState } from './colony-satisfaction-state';
import { TaxRate } from '../enum/tax-rate';

export interface Colony {
  readonly planet: Readonly<Omit<Planet, 'resourses'>> & {
    readonly resourses: Readonly<Planet['resourses']>;
  };
  readonly stocks: Readonly<PlanetStockpile>;
  readonly satisfaction: ColonySatisfactionState;
  readonly taxRate: TaxRate;
  readonly growthHalfStep: boolean;
  readonly deposits: Readonly<{ minerals: number; gas: number }>;
  readonly buildings: readonly PlacedBuilding[];
}
