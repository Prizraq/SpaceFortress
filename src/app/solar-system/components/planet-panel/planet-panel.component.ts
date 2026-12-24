import { Component, computed, inject, input, output } from '@angular/core';
import { Planet } from '../../../shared/models/interface/planet';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { BuildingType } from '../../../planet/models/enum/building-type';
import { SpaceshipType } from '../../../shipyard/models/enum/spaceship-type';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';
import { ProducedResource } from '../../../planet/models/enum/produced-resource';
import { LocalizationService } from '../../../localization/services/localization.service';
import { HUNDREDTHS_FORMAT_OPTIONS, INTEGER_FORMAT_OPTIONS } from '../../../shared/models/class/number-format-constants';
import { NumberFormattingService } from '../../../localization/services/number-formatting.service';

@Component({
  selector: 'app-planet-panel',
  standalone: true,
  templateUrl: './planet-panel.component.html',
  styleUrls: ['./planet-panel.component.scss'],
})
export class PlanetPanelComponent {
  readonly planet = input.required<Planet>();
  private readonly game = inject(GameSessionService);
  readonly localization = inject(LocalizationService);
  readonly presentation = inject(GamePresentationService);
  private readonly numberFormatting = inject(NumberFormattingService);
  readonly resource = ProducedResource;
  readonly finances = computed(() =>
    this.game.colonyFinances().find((colony) => colony.planetId === this.planet().id),
  );
  readonly numbers = this.numberFormatting.formatter(HUNDREDTHS_FORMAT_OPTIONS);
  readonly integers = this.numberFormatting.formatter(INTEGER_FORMAT_OPTIONS);
  readonly closed = output<void>();
  readonly opened = output<void>();
  readonly colonized = output<void>();
  readonly tradeRequested = output<string>();
  readonly canColonize = computed(() =>
    !this.game.colonies()[this.planet().id] &&
    this.game.spaceships().ships.some((ship) => ship.type === 'colony'),
  );
  readonly canRequestTrade = computed(() => {
    const destination = this.game.colonies()[this.planet().id];
    if (!destination?.buildings.some((building) =>
      building.type === BuildingType.Spaceport && building.completed,
    )) return false;
    return Object.values(this.game.colonies()).some((colony) =>
      colony.planet.id !== this.planet().id &&
      colony.buildings.some((building) =>
        building.type === BuildingType.Spaceport && building.completed,
      ) &&
      this.game.spaceships().ships.some((ship) =>
        ship.type === SpaceshipType.Cargo && ship.colonyId === colony.planet.id,
      ),
    );
  });
}
