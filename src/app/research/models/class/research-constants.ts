import { freezeResearch } from '../../helpers/research-snapshot';
import type { ResearchBranch } from '../interface/research-branch';
import type { ResearchCost } from '../interface/research-cost';
import type { ResearchDefinition } from '../interface/research-definition';
import type { ResearchId } from '../interface/research-id';
import { CargoShip } from './cargo-ship';
import { ClosedFarming } from './closed-farming';
import { ColonyShip } from './colony-ship';
import { GasSeparation } from './gas-separation';
import { PrecisionMining } from './precision-mining';
import { Shipyard } from './shipyard';
import { SolarCollectors } from './solar-collectors';
import { Spaceport } from './spaceport';
import { WaterRecycling } from './water-recycling';

export const RESEARCH_BRANCHES = {
  life: 'Жизнеобеспечение',
  industry: 'Промышленность и энергетика',
  space: 'Космонавтика',
} as const satisfies Record<ResearchBranch, string>;

export const RESEARCH_BRANCH_KEYS: readonly ResearchBranch[] = ['life', 'industry', 'space'];
export const RESEARCH_RESOURCES = {
  minerals: 'Минералы', water: 'Вода', gas: 'Газ',
} as const satisfies Record<keyof ResearchCost, string>;
export const RESEARCH_RESOURCE_KEYS = ['minerals', 'water', 'gas'] as const satisfies readonly (keyof ResearchCost)[];

export const EMPTY_RESEARCH = freezeResearch({ completed: [], projects: [] });

export const TECHNOLOGIES = {
  'water-recycling': new WaterRecycling(),
  'closed-farming': new ClosedFarming(),
  'precision-mining': new PrecisionMining(),
  'gas-separation': new GasSeparation(),
  'solar-collectors': new SolarCollectors(),
  spaceport: new Spaceport(),
  shipyard: new Shipyard(),
  'colony-ship': new ColonyShip(),
  'cargo-ship': new CargoShip(),
} satisfies Record<ResearchId, ResearchDefinition>;

export const RESEARCH_CATALOGUE: readonly ResearchDefinition[] = Object.values(TECHNOLOGIES);
