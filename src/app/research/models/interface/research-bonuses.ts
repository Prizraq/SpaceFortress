import type { BuildingType } from '../../../planet/models/enum/building-type';

export type ResearchBonuses = Readonly<Partial<Record<BuildingType, number>>>;
