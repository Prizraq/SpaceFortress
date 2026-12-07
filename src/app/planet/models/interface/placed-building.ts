import { BuildingStatus } from '../enum/building-status';
import { BuildingType } from '../enum/building-type';
import { WorkerPriority } from '../enum/worker-priority';

export interface PlacedBuilding {
  readonly id: number;
  readonly type: BuildingType;
  readonly tile: number;
  readonly startedAt: number;
  readonly completesAt: number;
  readonly completed: boolean;
  readonly enabled: boolean;
  readonly workerPriority: WorkerPriority;
  readonly disabledByFinance?: boolean;
  readonly status: BuildingStatus;
}
