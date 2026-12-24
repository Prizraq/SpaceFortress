import { Injectable, inject } from '@angular/core';
import type { BuildingDefinition } from '../../planet/models/interface/building-definition';
import type { ResearchDefinition } from '../../research/models/interface/research-definition';
import type { Spaceship } from '../../shipyard/models/interface/spaceship';
import type { Planet } from '../../shared/models/interface/planet';
import type { ProducedResource } from '../../planet/models/enum/produced-resource';
import { BuildingStatus } from '../../planet/models/enum/building-status';
import { WorkerPriority } from '../../planet/models/enum/worker-priority';
import { BuildError } from '../../planet/models/enum/build-error';
import { BuildingOperationError } from '../../planet/models/enum/building-operation-error';
import { DemolitionError } from '../../planet/models/enum/demolition-error';
import type { ResearchProblem, ResearchStopProblem, ShipyardProblem, ColonizationProblem, RecallFlightProblem, TradeProblem, TradeRouteProblem, TradeRouteWaitReason } from '../../game-session/models/interface/operation-problems';
import type { ColonyProblem } from '../../planet/models/interface/colony-problem';
import type { ColonyIssue } from '../../game-session/models/interface/colony-issue';
import type { JournalEntry } from '../../game-session/models/interface/journal-entry';
import type { AdvisorRecommendation, AdvisorUiText } from '../../game-session/models/interface/colony-advisor-presentation';
import type { FinancialWarningMessage } from '../../game-session/models/interface/financial-warning-message';
import { SUMMARY_TABS } from '../../game-session/models/class/game-session-constants';
import { LocalizationService } from './localization.service';
import { NumberFormattingService } from './number-formatting.service';

@Injectable({ providedIn: 'root' })
export class GamePresentationService {
  private readonly localization = inject(LocalizationService);
  private readonly numberFormatting = inject(NumberFormattingService);
  private text(key: string): string {
    return this.localization.translate(key);
  }

  buildingStatus(status: BuildingStatus): string { return this.text(`game.status.building.${status}`); }
  workerPriority(priority: WorkerPriority): string { return this.text(`game.status.workerPriority.${priority}`); }
  buildError(error: BuildError): string { return this.text(`game.errors.build.${error}`); }
  mapLoadError(): string { return this.text('game.errors.map-load'); }
  buildingOperationError(error: BuildingOperationError): string { return this.text(`game.errors.buildingOperation.${error}`); }
  demolitionError(error: DemolitionError): string { return this.text(`game.errors.demolition.${error}`); }
  taxError(code: 'paused' | 'colony-missing' | 'invalid-tax-rate'): string { return this.text(`game.errors.tax.${code}`); }
  gameMessage(code: 'construction-started' | 'building-demolished' | 'building-disabled' | 'building-enabled'): string {
    return this.text(`game.messages.${code}`);
  }
  researchProblem(problem: ResearchProblem | ResearchStopProblem): string { return this.text(`game.errors.research.${problem.code}`); }
  shipyardProblem(problem: ShipyardProblem): string {
    return this.text(problem.code === 'research-required'
      ? `game.errors.shipyard.research-required` : `game.errors.shipyard.${problem.code}`);
  }
  colonizationProblem(problem: ColonizationProblem): string {
    const key = `game.errors.colonization.${problem.code}`;
    return this.localization.translate(key, problem.code === 'launch-gas-insufficient' ? { cost: problem.cost } : {});
  }
  recallFlightProblem(problem: RecallFlightProblem): string { return this.text(`game.errors.flight.${problem.code}`); }
  tradeProblem(problem: TradeProblem): string {
    const params = problem.code === 'launch-gas-insufficient'
      ? { requiredGas: problem.requiredGas }
      : problem.code === 'over-capacity'
        ? { used: this.numberFormatting.format(Number(problem.used), { maximumFractionDigits: 2 }), capacity: this.numberFormatting.format(problem.capacity) }
        : {};
    return this.localization.translate(`game.errors.trade.${problem.code}`, params);
  }
  tradeRouteProblem(problem: TradeRouteProblem): string {
    const params = problem.code === 'over-capacity' || problem.code === 'partial-over-capacity'
      ? { capacity: problem.capacity }
      : {};
    return this.localization.translate(`game.errors.tradeRoute.${problem.code}`, params);
  }
  tradeRouteWaitReason(reason: TradeRouteWaitReason): string {
    return this.text(`game.errors.tradeRoute.wait.${reason}`);
  }
  advisorTabLabel(tab: (typeof SUMMARY_TABS)[number]): string { return this.text(`game.advisor.tabs.${tab}`); }
  advisorText(code: AdvisorUiText, params?: Record<string, unknown>): string {
    return this.localization.translate(`game.advisor.ui.${code}`, params);
  }
  advisorTrendLabel(trend: 'rising' | 'falling' | 'stable'): string {
    return this.text(`game.advisor.trends.${trend}`);
  }
  advisorWarningTitle(problem: ColonyProblem, buildingName?: string): string {
    const building = buildingName ?? '';
    switch (problem.kind) {
      case 'supply-shortage':
      case 'supply-risk':
        return this.localization.translate(`game.advisor.warnings.${problem.kind}`, {
          resource: this.text(`game.resources.${problem.resource}.name`),
        });
      case 'understaffed':
        return this.localization.translate('game.advisor.warnings.understaffed', {
          building: `${building} #${problem.buildingId}`, assigned: problem.assigned, required: problem.required,
        });
      case 'disabled':
        return this.localization.translate(`game.advisor.warnings.building-disabled-${problem.financial ? 'financial' : 'manual'}`, {
          building: `${building} #${problem.buildingId}`,
        });
      case 'no-energy':
        return this.localization.translate('game.advisor.warnings.no-energy', { building: `${building} #${problem.buildingId}` });
      case 'deposit-depleted':
      case 'deposit-risk':
        return this.localization.translate(`game.advisor.warnings.${problem.kind}`, {
          deposit: this.localization.translate(`game.advisor.deposits.${problem.resource}`),
        });
      case 'negative-finances':
        return this.text('game.advisor.warnings.negative-finances');
      case 'bootstrap-blocked':
        return this.text(`game.advisor.warnings.bootstrap-${problem.resource}`);
    }
  }
  advisorRecommendation(recommendation: AdvisorRecommendation): string {
    const key = recommendation.code === 'enable-supply' || recommendation.code === 'rebalance-supply' || recommendation.code === 'build-supply'
      ? `game.advisor.actions.${recommendation.code}.${recommendation.resource}`
      : `game.advisor.actions.${recommendation.code}`;
    return this.text(key);
  }
  journalIssue(issue: ColonyIssue, buildingName?: string): string {
    return this.localization.translate(`game.journal.issues.${issue.code}`, buildingName ? { building: buildingName } : {});
  }
  journalEntry(entry: JournalEntry, buildingName?: string): string {
    if (entry.kind === 'construction-completed' || entry.kind === 'financial-shutdown') {
      return this.localization.translate(`game.journal.entries.${entry.kind}`, {
        building: buildingName ?? `#${entry.buildingId}`,
      });
    }
    if ('issue' in entry) {
      return this.localization.translate(`game.journal.entries.${entry.kind}`, {
        issue: this.journalIssue(entry.issue, buildingName),
      });
    }
    return this.text(`game.journal.entries.${entry.kind}`);
  }
  financialWarning(message: FinancialWarningMessage): string {
    return this.localization.translate(`game.messages.financialWarnings.${message.code}`,
      message.code === 'buildings-disabled' ? { count: message.count } : {});
  }

  buildingName(definition: BuildingDefinition): string {
    return this.text(definition.nameKey);
  }

  buildingOverview(definition: BuildingDefinition): string {
    return this.text(definition.overviewKey);
  }

  researchName(definition: ResearchDefinition): string {
    return this.text(definition.nameKey);
  }

  researchDescription(definition: ResearchDefinition): string {
    return this.text(definition.descriptionKey);
  }

  researchResult(definition: ResearchDefinition): string {
    return this.text(definition.resultKey);
  }

  spaceshipName(definition: Spaceship): string {
    return this.text(definition.nameKey);
  }

  spaceshipDescription(definition: Spaceship): string {
    return this.text(definition.descriptionKey);
  }

  resourceName(resource: ProducedResource): string {
    return this.text(`game.resources.${resource}.name`);
  }

  planetName(planet: Planet): string {
    if (planet.nameOverride) return planet.nameOverride;
    const nameKey = `game.planets.${planet.id}.name`;
    const translated = this.text(nameKey);
    return translated === nameKey ? planet.name : translated;
  }
}
