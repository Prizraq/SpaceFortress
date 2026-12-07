import { BuildingType } from '../../../planet/models/enum/building-type';

export const JOURNAL_LIMIT = 20;

export const COLONY_ISSUES = [
  'water-shortage', 'food-shortage', 'water-risk', 'food-risk',
  'minerals-depleted', 'gas-depleted', 'minerals-risk', 'gas-risk',
  'negative-finances', 'minerals-blocked', 'water-blocked',
] as const;

interface JournalBuilding {
  readonly buildingId: number;
  readonly buildingType: BuildingType;
}

export type ColonyIssue =
  | { readonly code: (typeof COLONY_ISSUES)[number] }
  | ({ readonly code: 'understaffed' | 'disabled' | 'financially-disabled' } & JournalBuilding);

export type JournalEntry = { readonly gameTime: number; readonly planetId: string } & (
  | ({ readonly kind: 'construction-completed' | 'financial-shutdown' } & JournalBuilding)
  | { readonly kind: 'problem-started' | 'problem-resolved'; readonly issue: ColonyIssue }
);
