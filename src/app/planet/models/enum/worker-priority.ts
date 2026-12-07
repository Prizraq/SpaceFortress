export enum WorkerPriority {
  High = 'high',
  Normal = 'normal',
  Low = 'low',
}

export function isWorkerPriority(value: unknown): value is WorkerPriority {
  return (
    value === WorkerPriority.High ||
    value === WorkerPriority.Normal ||
    value === WorkerPriority.Low
  );
}
