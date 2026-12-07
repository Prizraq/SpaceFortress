import { TaxRate } from '../models/enum/tax-rate';

const RATES: Readonly<Record<TaxRate, { readonly centsPerMinute: number; readonly satisfaction: number }>> = {
  [TaxRate.Low]: { centsPerMinute: 450, satisfaction: 10 },
  [TaxRate.Normal]: { centsPerMinute: 600, satisfaction: 0 },
  [TaxRate.High]: { centsPerMinute: 750, satisfaction: -10 },
};

export function taxDetails(rate: TaxRate) {
  return RATES[rate];
}
