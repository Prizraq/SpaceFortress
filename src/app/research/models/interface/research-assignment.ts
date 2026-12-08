import type { ResearchCost } from './research-cost';

export interface ResearchAssignment {
  readonly labId: number;
  readonly startedAt: number;
  readonly paid: ResearchCost;
}
