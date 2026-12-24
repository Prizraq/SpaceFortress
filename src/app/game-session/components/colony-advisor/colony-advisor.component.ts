import { Component, ElementRef, computed, inject, input, output, signal, viewChild, viewChildren } from '@angular/core';
import * as ColonyDiagnostics from '../../../planet/domain/colony-diagnostics';
import { BuildingType } from '../../../planet/models/enum/building-type';
import { ProducedResource } from '../../../planet/models/enum/produced-resource';
import { Colony } from '../../../planet/models/interface/colony';
import type { ColonyProblem } from '../../../planet/models/interface/colony-problem';
import type { DepletionForecast } from '../../../planet/models/interface/depletion-forecast';
import { Planet } from '../../../shared/models/interface/planet';
import { formatDuration } from '../../../shared/helpers/format-duration';
import { HUNDREDTHS_FORMAT_OPTIONS, INTEGER_FORMAT_OPTIONS } from '../../../shared/models/class/number-format-constants';
import type { JournalEntry } from '../../models/interface/journal-entry';
import type { AdvisorRecommendation } from '../../models/interface/colony-advisor-presentation';
import {
  DEPOSIT_MINES, SUMMARY_SIGNED_NUMBER_OPTIONS, SUMMARY_TABS,
} from '../../models/class/game-session-constants';
import { GameSessionService } from '../../services/game-session.service';
import { FinancialSummaryComponent } from '../financial-summary/financial-summary.component';
import { ResearchSummaryComponent } from '../../../research/components/research-summary/research-summary.component';
import { ShipyardSummaryComponent } from '../../../shipyard/components/shipyard-summary/shipyard-summary.component';
import { TradeRouteSummaryComponent } from '../../../shipyard/components/trade-route-summary/trade-route-summary.component';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';
import { NumberFormattingService } from '../../../localization/services/number-formatting.service';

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
  private readonly numberFormatting = inject(NumberFormattingService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly toggle = viewChild.required<ElementRef<HTMLButtonElement>>('toggle');
  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');
  readonly currentPlanetId = input<string>();
  readonly visit = output<Planet>();
  readonly openResearch = output<void>();
  readonly openShipyard = output<void>();
  readonly expanded = signal(false);
  readonly tabs = SUMMARY_TABS;
  readonly resources = ProducedResource;
  readonly activeTab = signal<(typeof this.tabs)[number]>('advisor');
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
  readonly numbers = this.numberFormatting.formatter(HUNDREDTHS_FORMAT_OPTIONS);
  readonly integers = this.numberFormatting.formatter(INTEGER_FORMAT_OPTIONS);
  readonly formatEnergy = this.numberFormatting.energyFormatter();
  readonly signed = this.numberFormatting.formatter(SUMMARY_SIGNED_NUMBER_OPTIONS);

  readonly time = formatDuration;

  warningTitle(problem: ColonyProblem): string {
    const buildingName = 'buildingType' in problem
      ? this.presentation.buildingName(this.game.definition(problem.buildingType))
      : undefined;
    return this.presentation.advisorWarningTitle(problem, buildingName);
  }

  journalTitle(entry: JournalEntry): string {
    const building = 'buildingType' in entry
      ? this.buildingName(entry.buildingType, entry.buildingId)
      : 'issue' in entry && 'buildingType' in entry.issue
        ? this.buildingName(entry.issue.buildingType, entry.issue.buildingId)
        : undefined;
    return this.presentation.journalEntry(entry, building);
  }

  recommendationText(recommendation: AdvisorRecommendation): string {
    return this.presentation.advisorRecommendation(recommendation);
  }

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
    this.activeTab.set(this.tabs[next]);
    this.tabButtons()[next].nativeElement.focus();
  }

  journalTime(gameTime: number): string {
    const seconds = Math.floor(gameTime / 1000);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map((part) => String(part).padStart(2, '0')).join(':');
  }

  private buildingName(type: BuildingType, id: number): string {
    return `${this.presentation.buildingName(this.game.definition(type))} #${id}`;
  }

  private describe(problem: ColonyProblem, colony: Colony, overview: Overview): {
    key: string;
    problem: ColonyProblem;
    recommendation?: AdvisorRecommendation;
    forecast?: DepletionForecast;
  } {
    switch (problem.kind) {
      case 'supply-shortage':
      case 'supply-risk':
        return {
          key: `supply:${problem.resource}`,
          problem,
          recommendation: this.supplyAction(colony, overview, problem.resource),
          forecast: problem.kind === 'supply-risk' ? problem.forecast : undefined,
        };
      case 'understaffed':
        return {
          key: `staffing:${problem.buildingId}`,
          problem,
          recommendation: overview.employed > problem.assigned
            ? { code: 'rebalance-workers' }
            : overview.residents >= overview.capacity && this.canBuild(colony, BuildingType.Housing)
              ? { code: 'build-housing' }
              : undefined,
        };
      case 'disabled':
        return {
          key: `disabled:${problem.buildingId}`,
          problem,
          recommendation: { code: problem.financial ? 'enable-financial-building' : 'enable-building' },
        };
      case 'no-energy':
        return {
          key: `energy:${problem.buildingId}`,
          problem,
          recommendation: { code: 'restore-energy' },
        };
      case 'deposit-depleted':
        return {
          key: `deposit:${problem.resource}`,
          problem,
          recommendation: colony.buildings.some((building) => building.type === DEPOSIT_MINES[problem.resource] && building.completed && building.enabled)
            ? { code: 'disable-empty-mine' }
            : undefined,
        };
      case 'deposit-risk':
        return {
          key: `deposit:${problem.resource}`,
          problem,
          recommendation: { code: 'preserve-deposit' },
          forecast: problem.forecast,
        };
      case 'negative-finances':
        return {
          key: 'finances',
          problem,
          recommendation: { code: 'reduce-maintenance' },
        };
      case 'bootstrap-blocked':
        return {
          key: `bootstrap:${problem.resource}`,
          problem,
        };
    }
  }

  private supplyAction(colony: Colony, overview: Overview, resource: 'water' | 'food'): AdvisorRecommendation | undefined {
    const type = resource === 'water' ? BuildingType.Water : BuildingType.Farm;
    const buildings = colony.buildings.filter((building) => building.type === type);
    if (buildings.some((building) => building.completed && !building.enabled))
      return { code: 'enable-supply', resource };
    if (overview.problems.some((problem) =>
      problem.kind === 'understaffed' && problem.buildingType === type && overview.employed > problem.assigned,
    )) return { code: 'rebalance-supply', resource };
    if (this.canBuild(colony, type))
      return { code: 'build-supply', resource };
    if (resource === 'water' && overview.problems.some((problem) => problem.kind === 'deposit-risk'))
      return { code: 'reduce-water-use' };
    return undefined;
  }

  private canBuild(colony: Colony, type: BuildingType): boolean {
    return this.game.buildProblem(colony.planet, type) === null;
  }
}
