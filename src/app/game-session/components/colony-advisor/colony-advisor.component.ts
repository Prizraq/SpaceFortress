import { Component, ElementRef, computed, inject, input, output, signal, viewChild, viewChildren } from '@angular/core';
import * as ColonyDiagnostics from '../../../planet/domain/colony-diagnostics';
import { formatEnergy } from '../../../planet/helpers/format-energy';
import { BuildingType } from '../../../planet/models/enum/building-type';
import { Colony } from '../../../planet/models/interface/colony';
import type { ColonyProblem } from '../../../planet/models/interface/colony-problem';
import { Planet } from '../../../shared/models/interface/planet';
import { formatDuration } from '../../../shared/helpers/format-duration';
import { HUNDREDTHS_FORMAT } from '../../../shared/models/class/number-format-constants';
import type { JournalEntry } from '../../models/interface/journal-entry';
import {
  DEPOSIT_MINES, DEPOSIT_NAMES, ISSUE_NAMES, SUMMARY_SIGNED_NUMBERS,
  SUMMARY_TABS, SUMMARY_TRENDS, SUPPLY_NAMES,
} from '../../models/class/game-session-constants';
import { GameSessionService } from '../../services/game-session.service';
import { FinancialSummaryComponent } from '../financial-summary/financial-summary.component';
import { ResearchSummaryComponent } from '../../../research/components/research-summary/research-summary.component';
import { ShipyardSummaryComponent } from '../../../shipyard/components/shipyard-summary/shipyard-summary.component';
import { TradeRouteSummaryComponent } from '../../../shipyard/components/trade-route-summary/trade-route-summary.component';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';

type Overview = ReturnType<typeof ColonyDiagnostics.inspectColony>;

@Component({
  selector: 'app-colony-advisor',
  standalone: true,
  imports: [FinancialSummaryComponent, ResearchSummaryComponent, ShipyardSummaryComponent, TradeRouteSummaryComponent],
  templateUrl: './colony-advisor.component.html',
  styleUrls: ['./colony-advisor.component.scss'],
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class ColonyAdvisorComponent {
  private readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>('toggle');
  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');
  readonly currentPlanetId = input<string>();
  readonly visit = output<Planet>();
  readonly openResearch = output<void>();
  readonly openShipyard = output<void>();
  readonly expanded = signal(false);
  readonly tabs = SUMMARY_TABS;
  readonly activeTab = signal<(typeof this.tabs)[number]['id']>('advisor');
  private readonly overviews = computed(() => Object.values(this.game.colonies()).map((colony) => ({
    colony, overview: ColonyDiagnostics.inspectColony(colony),
  })));
  readonly problemCount = computed(() => this.overviews().reduce((count, { overview }) => count + overview.problems.length, 0));
  readonly history = computed(() => {
    if (this.activeTab() !== 'journal') return [];
    const colonies = this.game.colonies();
    return this.game.journal().slice().reverse().map((entry) => ({
      entry,
      planet: colonies[entry.planetId].planet,
      title: this.entryTitle(entry),
    }));
  });
  readonly cards = computed(() => {
    if (this.activeTab() !== 'advisor') return [];
    const current = this.currentPlanetId();
    return this.overviews().map(({ colony, overview }) => ({
      ...overview,
      warnings: overview.problems.map((problem) => this.describe(problem, colony, overview)),
    })).sort((a, b) => Number(b.planet.id === current) - Number(a.planet.id === current));
  });
  readonly numbers = HUNDREDTHS_FORMAT;
  readonly formatEnergy = formatEnergy;
  readonly signed = SUMMARY_SIGNED_NUMBERS;
  readonly trends = SUMMARY_TRENDS;

  readonly time = formatDuration;

  openColony(planet: Planet): void {
    this.toggle().nativeElement.focus();
    this.expanded.set(false);
    if (this.currentPlanetId() !== planet.id) this.visit.emit(planet);
  }

  onKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || !this.expanded() || event.defaultPrevented || event.isComposing) return;
    if (event.target instanceof Element && event.target.closest('dialog[open]')) return;
    if (event.target instanceof Node && this.host.nativeElement.contains(event.target))
      this.toggle().nativeElement.focus();
    this.expanded.set(false);
    event.preventDefault();
  }

  onTabKey(event: KeyboardEvent, index: number): void {
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % this.tabs.length;
    else if (event.key === 'ArrowLeft') next = (index + this.tabs.length - 1) % this.tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = this.tabs.length - 1;
    else return;
    event.preventDefault();
    this.activeTab.set(this.tabs[next].id);
    this.tabButtons()[next].nativeElement.focus();
  }

  journalTime(gameTime: number): string {
    const seconds = Math.floor(gameTime / 1000);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map((part) => String(part).padStart(2, '0')).join(':');
  }

  private entryTitle(entry: JournalEntry): string {
    if ('issue' in entry) {
      const issue = entry.issue;
      const title = ISSUE_NAMES[issue.code];
      const detail = 'buildingId' in issue ? `: ${this.buildingName(issue.buildingType, issue.buildingId)}` : '';
      return `${entry.kind === 'problem-started' ? 'Появилась проблема' : 'Проблема устранена'} — ${title}${detail}`;
    }
    const building = this.buildingName(entry.buildingType, entry.buildingId);
    return entry.kind === 'construction-completed'
      ? `Завершено строительство: ${building}`
      : `Отключено из-за нехватки кредитов: ${building}`;
  }

  private buildingName(type: BuildingType, id: number): string {
    return `${this.presentation.buildingName(this.game.definition(type))} #${id}`;
  }

  private describe(problem: ColonyProblem, colony: Colony, overview: Overview) {
    switch (problem.kind) {
      case 'supply-shortage':
      case 'supply-risk':
        return {
          key: `supply:${problem.resource}`,
          title: `${SUPPLY_NAMES[problem.resource]}: ${problem.kind === 'supply-shortage' ? 'не хватает жителям' : 'запас сокращается'}`,
          action: this.supplyAction(colony, overview, problem.resource),
          forecast: problem.kind === 'supply-risk' ? problem.forecast : undefined,
        };
      case 'understaffed':
        return {
          key: `staffing:${problem.buildingId}`,
          title: `${this.presentation.buildingName(this.game.definition(problem.buildingType))} #${problem.buildingId}: работников ${problem.assigned} из ${problem.required}`,
          action: overview.employed > problem.assigned
            ? 'Измените приоритеты зданий, чтобы перераспределить работников.'
            : overview.residents >= overview.capacity && this.canBuild(colony, BuildingType.Housing)
              ? 'Постройте жилой комплекс, чтобы освободить место для новых жителей.'
              : undefined,
        };
      case 'disabled':
        return {
          key: `disabled:${problem.buildingId}`,
          title: `${this.presentation.buildingName(this.game.definition(problem.buildingType))} #${problem.buildingId}: отключено ${problem.financial ? 'из-за нехватки кредитов' : 'вручную'}`,
          action: problem.financial
            ? 'Включите здание вручную, когда общий бюджет сможет покрыть его содержание.'
            : 'Если здание нужно, включите его в инспекторе.',
        };
      case 'no-energy':
        return {
          key: `energy:${problem.buildingId}`,
          title: `${this.buildingName(problem.buildingType, problem.buildingId)}: недостаточно энергии`,
          action: 'Восстановите выработку энергостанций или сократите нагрузку.',
        };
      case 'deposit-depleted':
        return {
          key: `deposit:${problem.resource}`,
          title: `${DEPOSIT_NAMES[problem.resource]}: истощено`,
          action: colony.buildings.some((building) => building.type === DEPOSIT_MINES[problem.resource] && building.completed && building.enabled)
            ? 'Отключите шахту без запасов, чтобы не платить за её содержание.'
            : undefined,
        };
      case 'deposit-risk':
        return {
          key: `deposit:${problem.resource}`,
          title: `${DEPOSIT_NAMES[problem.resource]}: запас сокращается`,
          action: 'Если нужно сохранить остаток, временно отключите добывающие шахты.',
          forecast: problem.forecast,
        };
      case 'negative-finances':
        return {
          key: 'finances',
          title: 'Местные расходы превышают налоговый доход',
          action: 'Отключите ненужную платную шахту, чтобы снизить расходы общего бюджета.',
        };
      case 'bootstrap-blocked':
        return {
          key: `bootstrap:${problem.resource}`,
          title: problem.resource === 'minerals'
            ? 'Мало местных минералов для первой шахты. Кредиты не заменяют строительные материалы.'
            : 'Для водной станции не хватает газа, а для газовой шахты — воды. Кредиты сами по себе не устраняют этот тупик.',
        };
    }
  }

  private supplyAction(colony: Colony, overview: Overview, resource: 'water' | 'food'): string | undefined {
    const type = resource === 'water' ? BuildingType.Water : BuildingType.Farm;
    const buildings = colony.buildings.filter((building) => building.type === type);
    const name = resource === 'water' ? 'водную станцию' : 'ферму';
    if (buildings.some((building) => building.completed && !building.enabled))
      return `Включите ${name} в инспекторе и проверьте, хватает ли ей работников и энергии.`;
    if (overview.problems.some((problem) =>
      problem.kind === 'understaffed' && problem.buildingType === type && overview.employed > problem.assigned,
    )) return `Перераспределите работников на ${name} через приоритеты зданий.`;
    if (this.canBuild(colony, type))
      return `Постройте ${name}, если сможете обеспечить её работниками.`;
    if (resource === 'water' && overview.problems.some((problem) => problem.kind === 'deposit-risk'))
      return 'Приостановите ненужные шахты, чтобы сократить расход воды.';
    return undefined;
  }

  private canBuild(colony: Colony, type: BuildingType): boolean {
    return this.game.buildProblem(colony.planet, type) === null;
  }
}
