import { AfterViewInit, Component, ElementRef, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { ShipyardConstants } from '../../models/class/shipyard-constants';
import { cargoSpace, maxCargoAmount } from '../../domain/trade-cargo';
import type { TradeCargo } from '../../models/interface/trade-cargo';
import type { TradeRoute } from '../../models/interface/trade-route';
import { BuildingType } from '../../../planet/models/enum/building-type';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';
import { ProducedResource } from '../../../planet/models/enum/produced-resource';
import type { TradeRouteProblem } from '../../../game-session/models/interface/operation-problems';
import { LocalizationService } from '../../../localization/services/localization.service';

const EMPTY_CARGO: TradeCargo = { minerals: 0, gas: 0, water: 0, food: 0 };

@Component({
  selector: 'app-trade-route-dialog',
  standalone: true,
  templateUrl: './trade-route-dialog.component.html',
  styleUrl: './trade-route-dialog.component.scss',
})
export class TradeRouteDialogComponent implements AfterViewInit, OnInit {
  private readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  readonly localization = inject(LocalizationService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly route = input<TradeRoute | null>(null);
  readonly closed = output<void>();
  readonly originId = signal<string | null>(null);
  readonly spaceshipId = signal<number | null>(null);
  readonly stops = signal<string[]>([]);
  readonly cargoByLeg = signal<TradeCargo[]>([EMPTY_CARGO]);
  readonly cyclic = signal(false);
  readonly selectedLeg = signal(0);
  readonly error = signal<TradeRouteProblem | null>(null);
  readonly errorText = computed(() => {
    const problem = this.error();
    return problem ? this.presentation.tradeRouteProblem(problem) : '';
  });
  readonly capacity = ShipyardConstants.SPACESHIPS.cargo.cargoCapacity ?? 0;
  readonly resources = computed((): readonly { key: keyof TradeCargo; label: string }[] => [
    { key: 'minerals', label: this.presentation.resourceName(ProducedResource.Minerals) },
    { key: 'gas', label: this.presentation.resourceName(ProducedResource.Gas) },
    { key: 'water', label: this.presentation.resourceName(ProducedResource.Water) },
    { key: 'food', label: this.presentation.resourceName(ProducedResource.Food) },
  ]);
  readonly starts = this.game.availableRouteStarts;
  readonly allStopColonies = computed(() =>
    Object.values(this.game.colonies()).filter((colony) =>
      colony.buildings.some((building) => building.type === BuildingType.Spaceport && building.completed),
    ),
  );
  readonly origin = computed(() => this.starts().find((item) => item.colony.planet.id === this.originId()));
  readonly editing = computed(() => this.route() !== null);
  readonly legCount = computed(() => this.stops().length + (this.cyclic() ? 1 : 0));
  readonly legCargo = computed(() => this.cargoByLeg()[this.selectedLeg()] ?? EMPTY_CARGO);
  readonly usedCapacity = computed(() => cargoSpace(this.legCargo()));
  readonly remainingCapacity = computed(() => Math.max(0, this.capacity - this.usedCapacity()));
  readonly legLabel = computed(() => {
    const index = this.selectedLeg();
    const stops = this.stops();
    const from = index === 0
      ? this.planetName(this.originId())
      : this.planetName(stops[index - 1]);
    const to = this.cyclic() && index === stops.length
      ? this.planetName(this.originId())
      : this.planetName(stops[index]);
    return `${from} → ${to}`;
  });
  readonly problem = computed((): TradeRouteProblem | null => {
    if (this.game.paused()) return { code: 'paused' };
    if (!this.originId()) return { code: 'origin-required' };
    if (!this.spaceshipId()) return { code: 'ship-required' };
    if (!this.stops().length) return { code: 'stops-required' };
    if (this.cargoByLeg().length !== this.legCount()) return { code: 'cargo-leg-count' };
    if (this.cargoByLeg().some((cargo) => cargoSpace(cargo) > this.capacity))
      return { code: 'over-capacity', capacity: this.capacity };
    return null;
  });

  ngOnInit(): void {
    const existing = this.route();
    if (existing) {
      this.originId.set(existing.originPlanetId);
      this.spaceshipId.set(existing.spaceshipId);
      this.stops.set([...existing.stops]);
      this.cargoByLeg.set(existing.cargoByLeg.map((cargo) => ({ ...cargo })));
      this.cyclic.set(existing.cyclic);
      this.selectedLeg.set(0);
      return;
    }
    const first = this.starts()[0];
    if (first) {
      this.originId.set(first.colony.planet.id);
      this.spaceshipId.set(first.ships[0]?.id ?? null);
    }
  }

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  selectOrigin(value: string): void {
    this.originId.set(value || null);
    const start = this.starts().find((item) => item.colony.planet.id === value);
    this.spaceshipId.set(start?.ships[0]?.id ?? null);
    this.error.set(null);
  }

  selectShip(value: string): void {
    this.spaceshipId.set(value ? Number(value) : null);
    this.error.set(null);
  }

  addStop(value: string): void {
    if (!value) return;
    if (this.stops().includes(value) || value === this.originId()) return;
    this.stops.update((stops) => [...stops, value]);
    this.normalizeCargo();
    this.error.set(null);
  }

  removeStop(index: number): void {
    this.stops.update((stops) => stops.filter((_, stopIndex) => stopIndex !== index));
    this.normalizeCargo();
  }

  moveStop(index: number, offset: number): void {
    const target = index + offset;
    const stops = [...this.stops()];
    if (target < 0 || target >= stops.length) return;
    [stops[index], stops[target]] = [stops[target], stops[index]];
    this.stops.set(stops);
    this.normalizeCargo();
  }

  setCyclic(value: boolean): void {
    this.cyclic.set(value);
    this.normalizeCargo();
  }

  setCargo(resource: keyof TradeCargo, value: number): void {
    const index = this.selectedLeg();
    this.cargoByLeg.update((legs) => legs.map((cargo, legIndex) =>
      legIndex === index
        ? { ...cargo, [resource]: Number.isFinite(value) ? Math.max(0, value) : 0 }
        : cargo,
    ));
  }

  setCargoFromInput(resource: keyof TradeCargo, event: Event): void {
    const target = event.target;
    if (target instanceof HTMLInputElement) this.setCargo(resource, target.valueAsNumber);
  }

  fillMax(resource: keyof TradeCargo): void {
    const cargo = this.legCargo();
    const amount = maxCargoAmount(cargo, resource, Number.MAX_SAFE_INTEGER, this.capacity);
    this.setCargo(resource, amount);
  }

  save(): void {
    const existing = this.route();
    const stops = [...this.stops()];
    const cargo = this.cargoByLeg().map((item) => ({ ...item }));
    const error = existing
      ? this.game.editTradeRoute(existing.id, stops, cargo, this.cyclic())
      : this.game.createTradeRoute(this.originId() ?? '', this.spaceshipId() ?? 0, stops, cargo, this.cyclic());
    if (error) this.error.set(error);
    else this.close();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }

  private normalizeCargo(): void {
    const count = this.stops().length + (this.cyclic() ? 1 : 0);
    const legs = [...this.cargoByLeg()];
    while (legs.length < count) legs.push({ ...EMPTY_CARGO });
    this.cargoByLeg.set(legs.slice(0, count));
    this.selectedLeg.set(Math.min(this.selectedLeg(), Math.max(0, count - 1)));
  }

  planetName(id: string | null): string {
    if (!id) return this.localization.translate('tradeRouteDialog.notSelected');
    const planet = this.game.colonies()[id]?.planet ?? this.game.planets().find((item) => item.id === id);
    return planet ? this.presentation.planetName(planet) : id;
  }
}
