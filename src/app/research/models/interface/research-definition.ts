import type { BuildingType } from '../../../planet/models/enum/building-type';
import type { ResearchBranch } from './research-branch';
import type { ResearchCost } from './research-cost';
import type { ResearchId } from './research-id';

export interface ResearchDefinition {
  readonly id: ResearchId;
  readonly branch: ResearchBranch;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly resultKey: string;
  readonly requires: readonly ResearchId[];
  readonly column: 0 | 1 | 2;
  readonly research?: {
    readonly seconds: number;
    readonly cost: ResearchCost;
    readonly building?: BuildingType;
    readonly bonus?: number;
  };
}
