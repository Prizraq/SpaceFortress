import { Component, ElementRef, computed, inject, output, signal, viewChild } from '@angular/core';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { formatDuration } from '../../../shared/helpers/format-duration';
import { TENTHS_FORMAT } from '../../../shared/models/class/number-format-constants';
import { BUILDING_STATUS_LABELS } from '../../../planet/models/class/building-label-constants';
import { estimateSeconds, productionProgress, refundFor } from '../../domain/shipyard-rules';
import { ShipyardConstants } from '../../models/class/shipyard-constants';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';

@Component({
  selector: 'app-shipyard-summary',
  templateUrl: './shipyard-summary.component.html',
  styleUrl: './shipyard-summary.component.scss',
})
export class ShipyardSummaryComponent {
  private readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  private readonly confirmation = viewChild.required<ElementRef<HTMLDialogElement>>('confirmation');
  readonly openShipyard = output<void>();
  readonly pending = signal<number | null>(null);
  readonly error = signal<import('../../../game-session/models/interface/operation-problems').ShipyardProblem | null>(null);
  readonly errorText = computed(() => { const problem = this.error(); return problem ? this.presentation.shipyardProblem(problem) : ''; });
  readonly paused = this.game.paused;
  readonly numbers = TENTHS_FORMAT;
  readonly time = formatDuration;
  readonly definitions = ShipyardConstants.SPACESHIPS;
  readonly hasCompletedShipyard = computed(() => this.game.shipyards().length > 0);
  readonly groups = computed(() => {
    const facilities = this.game.shipyards();
    return Object.values(this.game.colonies())
      .map((colony) => ({
        planet: colony.planet,
        ships: this.game.spaceships().ships.filter((ship) => ship.colonyId === colony.planet.id),
        projects: this.game.spaceships().projects
          .filter((project) => project.colonyId === colony.planet.id)
          .map((project) => {
            const facility = facilities.find((item) => item.id === project.shipyardId);
            return {
              project,
              name: this.presentation.spaceshipName(ShipyardConstants.SPACESHIPS[project.type]),
              progress: Math.floor(productionProgress(project, ShipyardConstants.SPACESHIPS[project.type]) * 100),
              eta: facility ? estimateSeconds(project, facility) : null,
              refund: refundFor(project),
              status: facility?.status ? BUILDING_STATUS_LABELS[facility.status] : null,
            };
          }),
      }))
      .filter((group) => group.ships.length || group.projects.length);
  });
  readonly selected = computed(() => this.groups().flatMap((group) => group.projects)
    .find((item) => item.project.id === this.pending()));
  readonly refundLabel = computed(() => {
    const refund = this.selected()?.refund;
    return refund
      ? `Кредиты: ${this.numbers.format(refund.credits)} · минералы: ${this.numbers.format(refund.minerals)} · вода: ${this.numbers.format(refund.water)} · газ: ${this.numbers.format(refund.gas)}`
      : '';
  });

  ask(projectId: number): void {
    this.error.set(null);
    this.pending.set(projectId);
    this.confirmation().nativeElement.showModal();
  }

  close(): void {
    this.confirmation().nativeElement.close();
  }

  cancelProduction(): void {
    const id = this.pending();
    if (id === null) return;
    const error = this.game.cancelSpaceship(id);
    if (error) this.error.set(error);
    else this.close();
  }
}
