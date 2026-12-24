import { DatePipe } from '@angular/common';
import { Component, inject, output, signal } from '@angular/core';
import * as GameSaveValidation from '../../domain/game-save-validation';
import { GameSave } from '../../models/interface/game-save';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { GameSaveStorageService } from '../../services/game-save-storage.service';
import { GameSaveService } from '../../services/game-save.service';
import { LanguageSwitcherComponent } from '../../../localization/components/language-switcher/language-switcher.component';
import { LocalizationService } from '../../../localization/services/localization.service';
import { GameSavePresentationError } from '../../models/class/game-save-presentation-error';
import type { SaveFeedback } from '../../models/interface/save-feedback';

@Component({
  selector: 'app-game-start',
  imports: [DatePipe, LanguageSwitcherComponent],
  templateUrl: './game-start.component.html',
  styleUrl: './game-start.component.scss',
})
export class GameStartComponent {
  private readonly game = inject(GameSessionService);
  private readonly storage = inject(GameSaveStorageService);
  private readonly saves = inject(GameSaveService);
  readonly localization = inject(LocalizationService);
  readonly started = output<void>();
  readonly saved = signal<GameSave | null>(null);
  readonly rawSave = signal<string | null>(null);
  readonly error = signal<SaveFeedback | null>(null);
  readonly confirmingNewGame = signal(false);

  constructor() {
    this.inspectSave();
  }

  inspectSave(): void {
    this.saved.set(null);
    this.rawSave.set(null);
    this.error.set(null);
    this.confirmingNewGame.set(false);
    try {
      const raw = this.storage.readRaw();
      this.rawSave.set(raw);
      if (raw !== null) this.saved.set(GameSaveValidation.readGameSave(raw));
    } catch (error) {
      this.showError(error);
    }
  }

  continueGame(): void {
    try {
      const saved = this.saved();
      if (!saved) throw new GameSavePresentationError('gameSave.errors.noValidSaveToContinue');
      this.game.restoreSave(saved);
      this.finishStartup();
    } catch (error) {
      this.showError(error);
    }
  }

  requestNewGame(): void {
    if (this.rawSave() !== null || this.error() !== null) {
      this.confirmingNewGame.set(true);
    } else {
      this.startNewGame();
    }
  }

  cancelNewGame(): void {
    this.confirmingNewGame.set(false);
  }

  confirmNewGame(): void {
    if (!this.confirmingNewGame()) {
      this.showError(new GameSavePresentationError('gameSave.errors.newGameConfirmationRequired'));
      return;
    }
    this.startNewGame();
  }

  downloadOriginal(): void {
    try {
      const raw = this.rawSave();
      if (raw === null) throw new GameSavePresentationError('gameSave.errors.originalSaveUnavailable');
      this.storage.downloadRaw(raw);
    } catch (error) {
      this.showError(error);
    }
  }

  private startNewGame(): void {
    try {
      this.game.resetSession();
      this.finishStartup();
    } catch (error) {
      this.showError(error);
    }
  }

  private finishStartup(): void {
    this.saves.startSession();
    this.game.setSystemPaused(false);
    this.started.emit();
  }

  private showError(error: unknown): void {
    if (error instanceof Error && error.message.includes('localStorage недоступно')) {
      this.error.set({ code: 'gameSave.errors.storageReadUnavailable' });
      return;
    }
    this.error.set(
      error instanceof GameSavePresentationError
        ? { code: error.code, params: error.params }
        : { code: 'gameSave.errors.prepareGameFailed' },
    );
  }
}
