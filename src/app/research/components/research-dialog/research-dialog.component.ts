import {
  AfterViewInit, Component, ElementRef, OnInit, computed, inject, input, output, signal, viewChild, viewChildren,
} from '@angular/core';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { BUILDING_STATUS_LABELS } from '../../../planet/models/class/building-label-constants';
import { formatDuration } from '../../../shared/helpers/format-duration';
import { TENTHS_FORMAT } from '../../../shared/models/class/number-format-constants';
import { technology } from '../../domain/research-catalogue';
import { assignedProject, estimateSeconds, missingRequirements, progressFraction, startProblem } from '../../domain/research-rules';
import { researchGraph } from '../../helpers/research-graph';
import { RESEARCH_BRANCHES, RESEARCH_BRANCH_KEYS, RESEARCH_RESOURCES, RESEARCH_RESOURCE_KEYS } from '../../models/class/research-constants';
import type { ResearchBranch } from '../../models/interface/research-branch';
import type { ResearchDefinition } from '../../models/interface/research-definition';
import type { ResearchId } from '../../models/interface/research-id';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';
import { ProducedResource } from '../../../planet/models/enum/produced-resource';

@Component({
  selector: 'app-research-dialog',
  templateUrl: './research-dialog.component.html',
  styleUrl: './research-dialog.component.scss',
})
export class ResearchDialogComponent implements AfterViewInit, OnInit {
  private readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly panels = viewChild.required<ElementRef<HTMLDivElement>>('panels');
  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('branchTab');
  readonly preferredLab = input<number>();
  readonly closed = output<void>();
  readonly split = signal(54);
  readonly branch = signal<ResearchBranch>('life');
  readonly selected = signal<ResearchId>('water-recycling');
  readonly labId = signal<number | null>(null);
  readonly error = signal<import('../../../game-session/models/interface/operation-problems').ResearchProblem | null>(null);
  readonly branches = RESEARCH_BRANCH_KEYS;
  readonly branchNames = RESEARCH_BRANCHES;
  readonly researchTime = formatDuration;
  readonly numbers = TENTHS_FORMAT;
  readonly labs = this.game.laboratories;
  private readonly workingLabIds = computed(() =>
    new Set(this.labs().filter((lab) => lab.efficiency > 0).map((lab) => lab.id)),
  );
  readonly definition = computed(() => technology(this.selected()));
  readonly research = this.game.research;
  readonly lab = computed(() => this.labs().find((item) => item.id === this.labId()));
  readonly project = computed(() => this.research().projects.find((item) => item.technologyId === this.selected()));
  readonly joining = computed(() => Boolean(this.project()?.labs.length));
  readonly missing = computed(() => missingRequirements(this.research(), this.definition()).map(technology));
  readonly problem = computed(() => startProblem(this.research(), this.definition(), this.lab(), this.game.paused()));
  readonly problemText = computed(() => { const value = this.problem(); return value ? this.presentation.researchProblem(value) : ''; });
  readonly errorText = computed(() => { const value = this.error(); return value ? this.presentation.researchProblem(value) : ''; });
  readonly completion = computed(() => {
    const definition = this.definition();
    if (!definition.research || this.research().completed.includes(definition.id)) return null;
    const id = this.labId();
    const available = this.lab()?.efficiency && id !== null && !assignedProject(this.research(), id) ? id : undefined;
    return estimateSeconds(definition.id, this.project(), this.labs(), available);
  });
  readonly resources = computed(() => {
    const spec = this.definition().research;
    if (!spec) return [];
    const stocks = this.lab()?.colony.stocks;
    return RESEARCH_RESOURCE_KEYS.map((key) => ({
      key, name: this.presentation.resourceName(key as ProducedResource), required: spec.cost[key],
      available: stocks?.[key], enough: stocks !== undefined && stocks[key] >= spec.cost[key],
    }));
  });
  readonly graph = computed(() => researchGraph(this.branch()));

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  ngOnInit(): void {
    const preferred = this.preferredLab();
    const labs = this.labs();
    this.labId.set(labs.find((lab) => lab.id === preferred)?.id ??
      labs.find((lab) => lab.efficiency && !assignedProject(this.research(), lab.id))?.id ?? labs[0]?.id ?? null);
  }

  state(definition: ResearchDefinition): string {
    if (!definition.research) return 'Скоро';
    if (this.research().completed.includes(definition.id)) return 'Изучено';
    const project = this.research().projects.find((item) => item.technologyId === definition.id);
    if (project) {
      return !this.game.paused() && project.labs.some((lab) => this.workingLabIds().has(lab.labId))
        ? 'В работе' : 'Приостановлено';
    }
    return missingRequirements(this.research(), definition).length ? 'Закрыто' : 'Открыто';
  }

  labLabel(id: number): string {
    const lab = this.labs().find((item) => item.id === id);
    if (!lab) return `Лаборатория #${id}`;
    const assigned = assignedProject(this.research(), id);
    const status = assigned ? this.presentation.researchName(technology(assigned.technologyId)) :
      lab.status ? BUILDING_STATUS_LABELS[lab.status] : 'Свободна';
    return `${this.presentation.planetName(lab.colony.planet)} · #${id} · ${status}`;
  }

  progressLabel(): string {
    const project = this.project();
    return project ? `${Math.floor(progressFraction(project) * 100)}%` : '';
  }

  select(id: ResearchId): void {
    this.selected.set(id);
    this.error.set(null);
  }

  selectBranch(branch: ResearchBranch): void {
    this.branch.set(branch);
    this.select(this.graph().nodes[0].definition.id);
  }

  tabKey(event: KeyboardEvent, index: number): void {
    const count = this.branches.length;
    const next = event.key === 'ArrowRight' ? (index + 1) % count :
      event.key === 'ArrowLeft' ? (index + count - 1) % count :
        event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : undefined;
    if (next === undefined) return;
    event.preventDefault();
    this.selectBranch(this.branches[next]);
    this.tabButtons()[next].nativeElement.focus();
  }

  changeLab(value: string): void {
    this.labId.set(value ? Number(value) : null);
    this.error.set(null);
  }

  start(): void {
    const id = this.labId();
    if (id === null) return;
    const error = this.game.startResearch(this.selected(), id);
    if (error) this.error.set(error);
    else this.close();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  resize(event: PointerEvent, handle: HTMLElement): void {
    if (event.type === 'pointerdown') {
      if (event.button !== 0) return;
      handle.setPointerCapture(event.pointerId);
    } else if (!handle.hasPointerCapture(event.pointerId)) return;
    const bounds = this.panels().nativeElement.getBoundingClientRect();
    if (bounds.width) this.setSplit((event.clientX - bounds.left) * 100 / bounds.width);
  }

  resizeKey(event: KeyboardEvent): void {
    const next = event.key === 'ArrowLeft' ? this.split() - 2 : event.key === 'ArrowRight' ? this.split() + 2 :
      event.key === 'Home' ? 35 : event.key === 'End' ? 65 : undefined;
    if (next === undefined) return;
    event.preventDefault();
    this.setSplit(next);
  }

  private setSplit(value: number): void {
    this.split.set(Math.round(Math.max(35, Math.min(65, value))));
  }
}
