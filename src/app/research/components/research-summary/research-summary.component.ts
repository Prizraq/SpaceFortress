import { Component, ElementRef, computed, inject, output, signal, viewChild } from '@angular/core';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { BUILDING_STATUS_LABELS } from '../../../planet/models/class/building-label-constants';
import { technology } from '../../domain/research-catalogue';
import { estimateSeconds, Laboratory, progressFraction, refundFor, researchRate } from '../../domain/research-rules';
import { formatDuration } from '../../../shared/helpers/format-duration';
import { TENTHS_FORMAT } from '../../../shared/models/class/number-format-constants';
import { RESEARCH_RESOURCES, RESEARCH_RESOURCE_KEYS } from '../../models/class/research-constants';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';

@Component({
  selector: 'app-research-summary',
  templateUrl: './research-summary.component.html',
  styleUrl: './research-summary.component.scss',
})
export class ResearchSummaryComponent {
  private readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  private readonly confirmation = viewChild.required<ElementRef<HTMLDialogElement>>('confirmation');
  readonly openResearch = output<void>();
  readonly pending = signal<number | null>(null);
  readonly error = signal<import('../../../game-session/models/interface/operation-problems').ResearchStopProblem | null>(null);
  readonly errorText = computed(() => { const problem = this.error(); return problem ? this.presentation.researchProblem(problem) : ''; });
  readonly paused = this.game.paused;
  readonly time = formatDuration;
  readonly numbers = TENTHS_FORMAT;
  readonly hasCompletedLaboratory = computed(() =>
    this.game.laboratories().some((lab) => lab.building.completed),
  );
  readonly groups = computed(() => {
    const labs = this.game.laboratories();
    const assigned = new Map(this.game.research().projects.flatMap((project) => {
      const name = this.presentation.researchName(technology(project.technologyId));
      const eta = estimateSeconds(project.technologyId, project, labs);
      const progress = Math.floor(progressFraction(project) * 100);
      const rates = researchRate(labs, project.labs.map((assignment) => assignment.labId));
      return project.labs.map((assignment) => [
        assignment.labId, {
          name, eta, progress, rate: rates.get(assignment.labId) ?? 0, refund: refundFor(project, assignment.paid),
        },
      ] as const);
    }));
    const byPlanet = new Map<string, Laboratory[]>();
    for (const lab of labs) {
      const id = lab.colony.planet.id;
      const items = byPlanet.get(id);
      if (items) items.push(lab);
      else byPlanet.set(id, [lab]);
    }
    return [...byPlanet.values()].map((items) => ({
      planet: items[0].colony.planet,
      labs: items.map((lab) => ({
        id: lab.id,
        status: lab.status ? BUILDING_STATUS_LABELS[lab.status] : null,
        project: assigned.get(lab.id),
      })),
    }));
  });
  readonly selected = computed(() => this.groups().flatMap((group) => group.labs)
    .find((lab) => lab.id === this.pending())?.project);
  readonly refunds = computed(() => {
    const selected = this.selected();
    return selected ? RESEARCH_RESOURCE_KEYS.map((key) =>
      `${RESEARCH_RESOURCES[key]}: ${this.numbers.format(selected.refund[key])}`).join(' · ') : '';
  });

  ask(id: number): void {
    this.error.set(null);
    this.pending.set(id);
    this.confirmation().nativeElement.showModal();
  }

  close(): void {
    this.confirmation().nativeElement.close();
  }

  cancelAssignment(): void {
    const id = this.pending();
    if (id === null) return;
    const error = this.game.stopResearch(id);
    if (error) this.error.set(error);
    else this.close();
  }
}
