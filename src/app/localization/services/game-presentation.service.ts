import { Injectable, inject } from '@angular/core';
import type { BuildingDefinition } from '../../planet/models/interface/building-definition';
import type { ResearchDefinition } from '../../research/models/interface/research-definition';
import type { Spaceship } from '../../shipyard/models/interface/spaceship';
import type { Planet } from '../../shared/models/interface/planet';
import type { ProducedResource } from '../../planet/models/enum/produced-resource';
import { LocalizationService } from './localization.service';

@Injectable({ providedIn: 'root' })
export class GamePresentationService {
  private readonly localization = inject(LocalizationService);
  private text(key: string): string {
    return this.localization.translate(key);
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
