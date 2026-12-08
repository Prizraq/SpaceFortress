import type { JournalEntry } from './journal-entry';
import type { JournalObservation } from './journal-observation';

export interface Journal {
  readonly entries: readonly JournalEntry[];
  readonly observed: ReadonlyMap<string, JournalObservation>;
}
