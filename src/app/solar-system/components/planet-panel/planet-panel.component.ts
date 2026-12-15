import { Component, computed, inject, input, output } from '@angular/core';
import { Planet } from '../../../shared/models/interface/planet';
import { GameSessionService } from '../../../game-session/services/game-session.service';

@Component({
  selector: 'app-planet-panel',
  standalone: true,
  templateUrl: './planet-panel.component.html',
  styleUrls: ['./planet-panel.component.scss'],
})
export class PlanetPanelComponent {
  readonly planet = input.required<Planet>();
  private readonly game = inject(GameSessionService);
  readonly finances = computed(() =>
    this.game.colonyFinances().find((colony) => colony.planetId === this.planet().id),
  );
  readonly numbers = HUNDREDTHS_FORMAT;
  readonly closed = output<void>();
  readonly opened = output<void>();
  readonly colonized = output<void>();
  readonly canColonize = computed(() =>
    !this.game.colonies()[this.planet().id] &&
    this.game.spaceships().ships.some((ship) => ship.type === 'colony'),
  );
}
import { HUNDREDTHS_FORMAT } from '../../../shared/models/class/number-format-constants';
