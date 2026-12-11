import { SavedColony } from './saved-colony';
import { SavedPlanet } from './saved-planet';
import { JournalEntry } from '../../../game-session/models/interface/journal-entry';
import type { ResearchState } from '../../../research/models/interface/research-state';
import type { SavedSpaceshipState } from './saved-spaceship-state';

import type { GAME_SAVE_VERSION } from '../class/game-save-constants';

export interface GameSave {
  readonly version: typeof GAME_SAVE_VERSION;
  readonly savedAt: string;
  readonly gameTime: number;
  readonly lastProductionTick: number;
  readonly credits: number;
  readonly creditRemainder: number;
  readonly maintenanceShortfall: number;
  readonly planets: readonly SavedPlanet[];
  readonly colonies: readonly SavedColony[];
  readonly journal: readonly JournalEntry[];
  readonly research: ResearchState;
  readonly spaceships: SavedSpaceshipState;
  readonly nextBuildingId: number;
  readonly manualPaused: boolean;
}
