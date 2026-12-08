import type { GameSave } from './game-save';

export interface ImportOperation {
  readonly previousSystemPause: boolean;
  readonly controller: AbortController;
  saved?: GameSave;
}
