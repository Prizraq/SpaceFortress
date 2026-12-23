import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { GameSessionService } from '../../services/game-session.service';
import type { FinancialWarningMessage } from '../../models/interface/financial-warning-message';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';

@Component({
  selector: 'app-financial-warnings',
  standalone: true,
  templateUrl: './financial-warnings.component.html',
  styleUrls: ['./financial-warnings.component.scss'],
})
export class FinancialWarningsComponent {
  private readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  private previousDeficit = false;
  private previousDisabled = new Set<number>();
  private messageTimer: ReturnType<typeof setTimeout> | null = null;
  readonly message = signal<readonly FinancialWarningMessage[] | null>(null);
  readonly messageText = computed(() => this.message()?.map((item) => this.presentation.financialWarning(item)).join(' ') ?? null);

  constructor() {
    effect(() => {
      const colonies = Object.values(this.game.colonies());
      const deficit = this.game.finances().balance < 0;
      const disabled = new Set(
        colonies.flatMap((colony) =>
          colony.buildings
            .filter((building) => building.disabledByFinance)
            .map((building) => building.id),
        ),
      );
      const newlyDisabled = [...disabled].filter((id) => !this.previousDisabled.has(id)).length;
      const messages: FinancialWarningMessage[] = [];
      if (colonies.length === 0) {
        this.dismiss();
      } else {
        if (deficit && !this.previousDeficit)
          messages.push({ code: 'deficit-started' });
        if (newlyDisabled)
          messages.push({ code: 'buildings-disabled', count: newlyDisabled });
        if (!deficit && disabled.size === 0 && (this.previousDeficit || this.previousDisabled.size))
          messages.push({ code: 'recovery-complete' });
        else if (!deficit && this.previousDeficit)
          messages.push({ code: 'deficit-resolved-buildings-still-disabled' });
        if (messages.length) this.showMessage(messages);
      }
      this.previousDeficit = deficit;
      this.previousDisabled = disabled;
    });
    inject(DestroyRef).onDestroy(() => this.dismiss());
  }

  dismiss(): void {
    if (this.messageTimer !== null) clearTimeout(this.messageTimer);
    this.messageTimer = null;
    this.message.set(null);
  }

  private showMessage(message: readonly FinancialWarningMessage[]): void {
    this.dismiss();
    this.message.set(message);
    this.messageTimer = setTimeout(() => this.dismiss(), 4000);
  }
}
