import type { BuildingType } from '../../../planet/models/enum/building-type';

export interface JournalBuilding {
  readonly buildingId: number;
  readonly buildingType: BuildingType;
}
