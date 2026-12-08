import type { COLONY_ISSUES } from '../class/game-session-constants';
import type { JournalBuilding } from './journal-building';

export type ColonyIssue =
  | { readonly code: (typeof COLONY_ISSUES)[number] }
  | ({ readonly code: 'understaffed' | 'no-energy' | 'disabled' | 'financially-disabled' } & JournalBuilding);
