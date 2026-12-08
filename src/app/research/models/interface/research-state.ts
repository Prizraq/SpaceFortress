import type { ResearchId } from './research-id';
import type { ResearchProject } from './research-project';

export interface ResearchState {
  readonly completed: readonly ResearchId[];
  readonly projects: readonly ResearchProject[];
}
