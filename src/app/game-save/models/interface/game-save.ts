import { SavedColony } from './saved-colony';
import { SavedPlanet } from './saved-planet';
import { JournalEntry } from '../../../game-session/models/interface/journal-entry';

export const GAME_SAVE_VERSION = 7;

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
  readonly nextBuildingId: number;
  readonly manualPaused: boolean;
}
