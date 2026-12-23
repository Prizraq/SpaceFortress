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
