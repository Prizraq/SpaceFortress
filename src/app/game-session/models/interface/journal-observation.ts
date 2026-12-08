import type { Colony } from '../../../planet/models/interface/colony';
import type { ColonyIssue } from './colony-issue';

export interface JournalObservation {
  readonly colony: Colony;
  readonly issues: ReadonlyMap<string, ColonyIssue>;
}
