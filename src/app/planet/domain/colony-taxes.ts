import { TaxRate } from '../models/enum/tax-rate';

import { TAX_RATES } from '../models/class/colony-constants';

export function taxDetails(rate: TaxRate) {
  return TAX_RATES[rate];
}
