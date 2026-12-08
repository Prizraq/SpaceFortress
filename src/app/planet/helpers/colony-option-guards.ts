import { TaxRate } from '../models/enum/tax-rate';
import { WorkerPriority } from '../models/enum/worker-priority';

export function isTaxRate(value: unknown): value is TaxRate {
  return value === TaxRate.Low || value === TaxRate.Normal || value === TaxRate.High;
}

export function isWorkerPriority(value: unknown): value is WorkerPriority {
  return (
    value === WorkerPriority.High ||
    value === WorkerPriority.Normal ||
    value === WorkerPriority.Low
  );
}
