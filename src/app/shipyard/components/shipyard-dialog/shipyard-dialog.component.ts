import { AfterViewInit, Component, ElementRef, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { TENTHS_FORMAT_OPTIONS } from '../../../shared/models/class/number-format-constants';
import { formatDuration } from '../../../shared/helpers/format-duration';
import { SpaceshipType } from '../../models/enum/spaceship-type';
import { ShipyardConstants } from '../../models/class/shipyard-constants';
import { availableSpaceshipTypes, productionRate, startProblem } from '../../domain/shipyard-rules';
import type { ShipyardFacility } from '../../domain/shipyard-rules';
import { technology } from '../../../research/domain/research-catalogue';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';
import { LocalizationService } from '../../../localization/services/localization.service';
import { ProducedResource } from '../../../planet/models/enum/produced-resource';
import { NumberFormattingService } from '../../../localization/services/number-formatting.service';

@Component({
  selector: 'app-shipyard-dialog',
  templateUrl: './shipyard-dialog.component.html',
  styleUrl: './shipyard-dialog.component.scss',
})
export class ShipyardDialogComponent implements AfterViewInit, OnInit {
  private readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  readonly localization = inject(LocalizationService);
  private readonly numberFormatting = inject(NumberFormattingService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly panels = viewChild.required<ElementRef<HTMLDivElement>>('panels');
  readonly preferredColony = input<string>();
  readonly closed = output<void>();
  readonly split = signal(58);
  private readonly requestedType = signal<SpaceshipType | null>(null);
  readonly shipTypes = computed(() => availableSpaceshipTypes(this.game.research().completed));
  readonly selectedType = computed(() => {
    const available = this.shipTypes();
    const requested = this.requestedType();
    return requested && available.includes(requested) ? requested : available[0] ?? null;
  });
  readonly colonyId = signal<string | null>(null);
  readonly error = signal<import('../../../game-session/models/interface/operation-problems').ShipyardProblem | null>(null);
  readonly definitions = ShipyardConstants.SPACESHIPS;
  readonly ships = this.game.spaceships;
  readonly paused = this.game.paused;
  readonly numbers = this.numberFormatting.formatter(TENTHS_FORMAT_OPTIONS);
  readonly duration = formatDuration;
  readonly colonies = computed(() => {
    const groups = new Map<string, { id: string; name: string; facilities: ShipyardFacility[] }>();
    for (const facility of this.game.shipyards()) {
      const id = facility.colony.planet.id;
      const group = groups.get(id);
      if (group) group.facilities.push(facility);
      else groups.set(id, { id, name: this.presentation.planetName(facility.colony.planet), facilities: [facility] });
    }
    return [...groups.values()];
  });
  readonly colony = computed(() => this.colonies().find((item) => item.id === this.colonyId()));
  readonly selected = computed(() => {
    const type = this.selectedType();
    return type ? this.definitions[type] : null;
  });
  readonly busyYards = computed(() => new Set(this.ships().projects.map((project) => project.shipyardId)));
  readonly availableFacility = computed(() => {
    const facilities = this.colony()?.facilities ?? [];
    return facilities.find((item) => item.efficiency > 0 && !this.busyYards().has(item.id)) ??
      facilities.find((item) => !this.busyYards().has(item.id)) ?? facilities[0];
  });
  readonly problem = computed(() => {
    const type = this.selectedType();
    if (!type) return this.localization.translate('shipyardDialog.noResearch');
    const colony = this.colony();
    const facilities = colony?.facilities ?? [];
    const problem = startProblem(
      type,
      this.availableFacility(),
      facilities.length > 0 && facilities.every((item) => this.busyYards().has(item.id)),
      this.availableFacility()?.colony.stocks,
      this.game.wholeCredits(),
      this.paused(),
      this.game.research().completed,
      ShipyardConstants.RESEARCH_BY_SPACESHIP[type],
    );
    return problem ? this.presentation.shipyardProblem(problem) : null;
  });
  readonly resources = computed(() => {
    const cost = this.selected()?.cost;
    if (!cost) return [];
    const stocks = this.availableFacility()?.colony.stocks;
    return [
      { key: 'credits', label: this.localization.translate('game.resources.credits.name'), required: cost.credits, available: this.game.wholeCredits() },
      { key: 'minerals', label: this.presentation.resourceName(ProducedResource.Minerals), required: cost.minerals, available: stocks?.minerals },
      { key: 'water', label: this.presentation.resourceName(ProducedResource.Water), required: cost.water, available: stocks?.water },
      { key: 'gas', label: this.presentation.resourceName(ProducedResource.Gas), required: cost.gas, available: stocks?.gas },
    ].map((item) => ({ ...item, enough: item.available !== undefined && item.available >= item.required }));
  });
  readonly estimate = computed(() => {
    const facility = this.availableFacility();
    const rate = facility ? productionRate(facility) : 0;
    const buildTime = this.selected()?.buildTime;
    return rate && buildTime ? Math.ceil(buildTime / rate) : null;
  });

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  ngOnInit(): void {
    const colonies = this.colonies();
    const preferred = this.preferredColony();
    this.colonyId.set(colonies.find((item) => item.id === preferred)?.id ?? colonies[0]?.id ?? null);
  }

  selectType(type: SpaceshipType): void {
    if (!this.shipTypes().includes(type)) return;
    this.requestedType.set(type);
    this.error.set(null);
  }

  selectColony(value: string): void {
    this.colonyId.set(value || null);
    this.error.set(null);
  }

  start(): void {
    const id = this.colonyId();
    const type = this.selectedType();
    if (!id || !type) return;
    const error = this.game.startSpaceship(type, id);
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
    if (bounds.width)
      this.split.set(Math.round(Math.max(35, Math.min(68, (event.clientX - bounds.left) * 100 / bounds.width))));
  }

  resizeKey(event: KeyboardEvent): void {
    const value = event.key === 'ArrowLeft' ? this.split() - 2 :
      event.key === 'ArrowRight' ? this.split() + 2 :
        event.key === 'Home' ? 35 : event.key === 'End' ? 68 : undefined;
    if (value === undefined) return;
    event.preventDefault();
    this.split.set(Math.max(35, Math.min(68, value)));
  }

  readonly neighborBonus = ShipyardConstants.NEIGHBOR_BONUS * 100;
  readonly maxNeighbors = ShipyardConstants.MAX_NEIGHBORS;
}
