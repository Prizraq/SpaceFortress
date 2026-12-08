import type { ColonyIssue } from './colony-issue';
import type { JournalBuilding } from './journal-building';

export type JournalEntry = { readonly gameTime: number; readonly planetId: string } & (
  | ({ readonly kind: 'construction-completed' | 'financial-shutdown' } & JournalBuilding)
  | { readonly kind: 'problem-started' | 'problem-resolved'; readonly issue: ColonyIssue }
);
