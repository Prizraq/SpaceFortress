import { AfterViewInit, Component, ElementRef, OnInit, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { BuildingType } from '../../../planet/models/enum/building-type';
import { TENTHS_FORMAT_OPTIONS } from '../../../shared/models/class/number-format-constants';
import { cargoSpace, maxCargoAmount, validTradeCargo } from '../../domain/trade-cargo';
import { ShipyardConstants } from '../../models/class/shipyard-constants';
import { SpaceshipType } from '../../models/enum/spaceship-type';
import type { TradeCargo } from '../../models/interface/trade-cargo';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';
import { ProducedResource } from '../../../planet/models/enum/produced-resource';
import type { TradeProblem } from '../../../game-session/models/interface/operation-problems';
import { LocalizationService } from '../../../localization/services/localization.service';
import { NumberFormattingService } from '../../../localization/services/number-formatting.service';

@Component({
  selector: 'app-cargo-trade-dialog',
  standalone: true,
  templateUrl: './cargo-trade-dialog.component.html',
  styleUrl: './cargo-trade-dialog.component.scss',
})
export class CargoTradeDialogComponent implements AfterViewInit, OnInit {
  private readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  readonly localization = inject(LocalizationService);
  private readonly numberFormatting = inject(NumberFormattingService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly destinationPlanetId = input.required<string>();
  readonly closed = output<void>();
  readonly sent = output<string>();
  readonly colonyId = signal<string | null>(null);
  readonly cargo = signal<TradeCargo>({ minerals: 0, gas: 0, water: 0, food: 0 });
  readonly error = signal<TradeProblem | null>(null);
  readonly errorText = computed(() => {
    const problem = this.error();
    return problem ? this.presentation.tradeProblem(problem) : '';
  });
  readonly numbers = this.numberFormatting.formatter(TENTHS_FORMAT_OPTIONS);
  readonly launchCostGas = ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].launchCostGas;
  readonly launchGasName = computed(() => this.presentation.resourceName(ProducedResource.Gas));
  readonly cargoCapacity = ShipyardConstants.SPACESHIPS[SpaceshipType.Cargo].cargoCapacity ?? 0;
  readonly resources = computed((): readonly { key: keyof TradeCargo; label: string }[] => [
    { key: 'minerals', label: this.presentation.resourceName(ProducedResource.Minerals) },
    { key: 'gas', label: this.presentation.resourceName(ProducedResource.Gas) },
    { key: 'water', label: this.presentation.resourceName(ProducedResource.Water) },
    { key: 'food', label: this.presentation.resourceName(ProducedResource.Food) },
  ]);
  readonly destination = computed(() =>
    this.game.planets().find((planet) => planet.id === this.destinationPlanetId()),
  );
  readonly origins = computed(() => {
    const ships = this.game.spaceships().ships;
    const assignedShips = new Set((this.game.spaceships().routes ?? []).map((route) => route.spaceshipId));
    return Object.values(this.game.colonies())
      .filter((colony) =>
        colony.planet.id !== this.destinationPlanetId() &&
        colony.buildings.some((building) =>
          building.type === BuildingType.Spaceport && building.completed,
        ),
      )
      .map((colony) => ({
        colony,
        ships: ships.filter((ship) =>
          ship.type === SpaceshipType.Cargo &&
          ship.colonyId === colony.planet.id &&
          !assignedShips.has(ship.id),
        ),
      }))
      .filter((origin) => origin.ships.length > 0);
  });
  readonly origin = computed(() =>
    this.origins().find((item) => item.colony.planet.id === this.colonyId()),
  );
  readonly usedCapacity = computed(() => cargoSpace(this.cargo()));
  readonly remainingCapacity = computed(() => Math.max(0, this.cargoCapacity - this.usedCapacity()));
  readonly capacityPercent = computed(() =>
    Math.min(100, Math.max(0, this.usedCapacity() / Math.max(1, this.cargoCapacity) * 100)),
  );
  readonly problem = computed((): TradeProblem | null => {
    const destination = this.destination();
    const origin = this.origin()?.colony;
    const cargo = this.cargo();
    if (this.game.paused()) return { code: 'paused' };
    if (!destination) return { code: 'destination-planet-missing' };
    const destinationColony = this.game.colonies()[destination.id];
    if (!destinationColony) return { code: 'destination-colony-missing' };
    if (!destinationColony.buildings.some((building) =>
      building.type === BuildingType.Spaceport && building.completed,
    )) return { code: 'destination-spaceport-missing' };
    if (!origin) return { code: 'origin-required' };
    if (!validTradeCargo(cargo)) return { code: 'invalid-cargo' };
    if (this.usedCapacity() <= 0) return { code: 'empty-cargo' };
    if (this.usedCapacity() > this.cargoCapacity)
      return { code: 'over-capacity', used: this.usedCapacity().toString(), capacity: this.cargoCapacity };
    if (origin.stocks.minerals < cargo.minerals ||
      origin.stocks.water < cargo.water ||
      origin.stocks.food < cargo.food)
      return { code: 'resources-insufficient' };
    if (origin.stocks.gas < cargo.gas + this.launchCostGas)
      return { code: 'launch-gas-insufficient', requiredGas: cargo.gas + this.launchCostGas };
    return null;
  });

  ngOnInit(): void {
    const origins = this.origins();
    if (origins.length === 1) this.colonyId.set(origins[0].colony.planet.id);
  }

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  selectOrigin(value: string): void {
    this.colonyId.set(value || null);
    this.cargo.set({ minerals: 0, gas: 0, water: 0, food: 0 });
    this.error.set(null);
  }

  setCargo(resource: keyof TradeCargo, value: number): void {
    this.cargo.update((cargo) => ({
      ...cargo,
      [resource]: Number.isFinite(value) ? Math.max(0, value) : 0,
    }));
    this.error.set(null);
  }

  setCargoFromInput(resource: keyof TradeCargo, event: Event): void {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    this.setCargo(resource, target.valueAsNumber);
  }

  available(resource: keyof TradeCargo): number {
    const stocks = this.origin()?.colony.stocks;
    if (!stocks) return 0;
    return resource === 'gas'
      ? Math.max(0, stocks.gas - this.launchCostGas)
      : stocks[resource];
  }

  maxAmount(resource: keyof TradeCargo): number {
    return maxCargoAmount(this.cargo(), resource, this.available(resource), this.cargoCapacity);
  }

  fillMax(resource: keyof TradeCargo): void {
    this.setCargo(resource, this.maxAmount(resource));
  }

  start(): void {
    const originId = this.colonyId();
    const destinationId = this.destinationPlanetId();
    if (!originId || this.problem()) return;
    const problem = this.game.startTrade(originId, destinationId, this.cargo());
    if (problem) {
      this.error.set(problem);
      return;
    }
    const destination = this.destination();
    this.sent.emit(destination ? this.presentation.planetName(destination) : destinationId);
    this.close();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }
}
