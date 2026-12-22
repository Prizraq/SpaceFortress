import { Component, computed, inject, input } from '@angular/core';
import { GameSessionService } from '../../services/game-session.service';
import { formatCredits } from '../../helpers/format-credits';
import { FINANCIAL_NUMBERS } from '../../models/class/game-session-constants';
import * as ColonyFinance from '../../../planet/domain/colony-finances';
import * as ColonyTaxes from '../../../planet/domain/colony-taxes';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';

@Component({
  selector: 'app-financial-summary',
  standalone: true,
  templateUrl: './financial-summary.component.html',
  styleUrls: ['./financial-summary.component.scss'],
})
export class FinancialSummaryComponent {
  readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  readonly creditText = computed(() =>
    formatCredits(this.game.wholeCredits(), this.game.creditRemainder()),
  );
  readonly currentPlanetId = input<string>();
  readonly depletionSeconds = computed(() =>
    ColonyFinance.creditDepletionSeconds(this.game.credits(), this.game.finances().balance),
  );
  readonly financiallyDisabled = computed(() =>
    Object.values(this.game.colonies()).flatMap((colony) =>
      colony.buildings
        .filter((building) => building.disabledByFinance)
        .map((building) => ({
          id: building.id,
          colonyName: this.presentation.planetName(colony.planet),
          name: this.presentation.buildingName(this.game.definition(building.type)),
        })),
    ),
  );
  readonly numbers = FINANCIAL_NUMBERS;

  taxPerResident(colonyId: string): string {
    return this.numbers.format(ColonyTaxes.taxDetails(this.game.colonies()[colonyId].taxRate).centsPerMinute / 100);
  }

  depletionTime(seconds: number): string {
    const minutes = Math.floor(seconds / 60);
    return minutes ? `${this.numbers.format(minutes)} мин ${seconds % 60} с` : `${seconds} с`;
  }
}
