import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import * as GameSaveValidation from '../domain/game-save-validation';
import { GameSave } from '../models/interface/game-save';
import { GameSaveFileService } from './game-save-file.service';

import { GAME_SAVE_STORAGE_KEY } from '../models/class/game-save-constants';
import { GameSavePresentationError } from '../models/class/game-save-presentation-error';

@Injectable({ providedIn: 'root' })
export class GameSaveStorageService {
  private readonly document = inject(DOCUMENT);
  private readonly files = inject(GameSaveFileService);

  private get storage(): Storage {
    const window = this.document.defaultView;
    if (!window) throw new GameSavePresentationError('gameSave.errors.browserStorageUnavailable', {}, 'Браузерное хранилище недоступно.');
    return window.localStorage;
  }

  readRaw(): string | null {
    try {
      return this.storage.getItem(GAME_SAVE_STORAGE_KEY);
    } catch (error) {
      throw new GameSavePresentationError('gameSave.errors.storageReadUnavailable', {}, 'Не удалось прочитать сохранение: localStorage недоступно.');
    }
  }

  read(): GameSave | null {
    const raw = this.readRaw();
    return raw === null ? null : GameSaveValidation.readGameSave(raw);
  }

  downloadRaw(raw: string): void {
    this.files.downloadOriginal(raw);
  }

  write(save: GameSave): void {
    const json = JSON.stringify(GameSaveValidation.readGameSave(save));
    try {
      this.storage.setItem(GAME_SAVE_STORAGE_KEY, json);
    } catch (error) {
      const quotaExceeded =
        (error instanceof DOMException || error instanceof Error) &&
        (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED');
      throw new GameSavePresentationError(
        quotaExceeded ? 'gameSave.errors.storageQuota' : 'gameSave.errors.storageWriteUnavailable',
        {},
        quotaExceeded
          ? 'Не удалось сохранить игру: превышена квота localStorage. Освободите место в хранилище браузера.'
          : 'Не удалось сохранить игру: localStorage недоступно.',
      );
    }
  }
}
