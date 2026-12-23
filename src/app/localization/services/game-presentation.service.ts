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
import { LocalizationService } from './localization.service';

@Injectable({ providedIn: 'root' })
export class GamePresentationService {
  private readonly localization = inject(LocalizationService);
  private text(key: string): string {
    return this.localization.translate(key);
  }

  buildingStatus(status: BuildingStatus): string { return this.text(`game.status.building.${status}`); }
  workerPriority(priority: WorkerPriority): string { return this.text(`game.status.workerPriority.${priority}`); }
  buildError(error: BuildError): string { return this.text(`game.errors.build.${error}`); }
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
        ? { used: problem.used, capacity: problem.capacity }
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
