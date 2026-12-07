export enum TaxRate {
  Low = 'low',
  Normal = 'normal',
  High = 'high',
}

export function isTaxRate(value: unknown): value is TaxRate {
  return value === TaxRate.Low || value === TaxRate.Normal || value === TaxRate.High;
}
