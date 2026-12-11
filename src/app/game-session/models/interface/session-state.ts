import type { Colony } from '../../../planet/models/interface/colony';
import type { ResearchState } from '../../../research/models/interface/research-state';
import type { SpaceshipState } from '../../../shipyard/models/interface/spaceship-state';
import type { Journal } from './journal';

export interface SessionState {
  readonly credits: number;
  readonly creditRemainder: number;
  readonly maintenanceShortfall: number;
  readonly planets: readonly Colony['planet'][];
  readonly colonies: Readonly<Record<string, Colony>>;
  readonly journal: Journal;
  readonly research: ResearchState;
  readonly spaceships: SpaceshipState;
  readonly gameTime: number;
  readonly lastProductionTick: number;
  readonly nextBuildingId: number;
  readonly manualPaused: boolean;
}
