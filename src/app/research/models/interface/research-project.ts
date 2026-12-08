import type { ResearchAssignment } from './research-assignment';
import type { ResearchId } from './research-id';

export interface ResearchProject {
  readonly technologyId: ResearchId;
  readonly progress: number;
  readonly labs: readonly ResearchAssignment[];
}
