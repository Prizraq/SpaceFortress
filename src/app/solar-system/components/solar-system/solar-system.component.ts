import {
  AfterViewInit,
  Component,
  ElementRef,
  inject,
  NgZone,
  OnDestroy,
  computed,
  effect,
  signal,
  untracked,
  ViewChild,
} from '@angular/core';
import { Planet } from '../../../shared/models/interface/planet';
import { SolarSystemRendererService } from '../../services/solar-system-renderer.service';
import { PlanetPanelComponent } from '../planet-panel/planet-panel.component';
import { PlanetMapComponent } from '../../../planet/components/planet-map/planet-map.component';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { GameSaveControlsComponent } from '../../../game-save/components/game-save-controls/game-save-controls.component';
import { GameIconComponent } from '../../../shared/components/game-icon/game-icon.component';
import { FinancialWarningsComponent } from '../../../game-session/components/financial-warnings/financial-warnings.component';
import { ColonyAdvisorComponent } from '../../../game-session/components/colony-advisor/colony-advisor.component';
import { ResearchDialogComponent } from '../../../research/components/research-dialog/research-dialog.component';
import { ShipyardDialogComponent } from '../../../shipyard/components/shipyard-dialog/shipyard-dialog.component';
import { CargoTradeDialogComponent } from '../../../shipyard/components/cargo-trade-dialog/cargo-trade-dialog.component';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';
import { LocalizationService } from '../../../localization/services/localization.service';
import type { ColonizationProblem, RecallFlightProblem } from '../../../game-session/models/interface/operation-problems';
import { ProducedResource } from '../../../planet/models/enum/produced-resource';

@Component({
  selector: 'app-solar-system',
  standalone: true,
  imports: [PlanetPanelComponent, PlanetMapComponent, GameSaveControlsComponent, GameIconComponent, FinancialWarningsComponent, ColonyAdvisorComponent, ResearchDialogComponent, ShipyardDialogComponent, CargoTradeDialogComponent],
  templateUrl: './solar-system.component.html',
  styleUrls: ['./solar-system.component.scss'],
  providers: [SolarSystemRendererService],
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class SolarSystemComponent implements AfterViewInit, OnDestroy {
  @ViewChild('pixiContainer', { static: true })
  pixiContainer!: ElementRef<HTMLDivElement>;

  private readonly ngZone = inject(NgZone);
  private readonly renderer = inject(SolarSystemRendererService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  readonly localization = inject(LocalizationService);
  readonly connectionDescription = computed(() => {
    if (this.game.systemPaused()) return this.localization.translate('solarSystem.connection.systemPaused');
    if (this.game.tabHidden()) return this.localization.translate('solarSystem.connection.tabHidden');
    if (this.game.manualPaused()) return this.localization.translate('solarSystem.connection.manualPaused');
    return this.localization.translate('solarSystem.connection.running');
  });
  readonly pauseLabel = computed(() =>
    this.localization.translate(this.game.paused()
      ? 'solarSystem.pause.resume'
      : 'solarSystem.pause.pause'),
  );
  readonly pauseTitle = computed(() =>
    this.localization.translate(this.game.paused()
      ? 'solarSystem.pause.resumeWithShortcut'
      : 'solarSystem.pause.pauseWithShortcut'),
  );
  readonly tradeNotice = signal<{ code: 'trade-sent'; destinationPlanetId: string } | null>(null);
  readonly tradeNoticeText = computed(() => {
    const notice = this.tradeNotice();
    if (!notice) return '';
    return this.localization.translate('solarSystem.notifications.tradeSent', {
      planet: this.planetName(notice.destinationPlanetId),
    });
  });
  readonly resourceNames = computed(() => ({
    minerals: this.presentation.resourceName(ProducedResource.Minerals),
    gas: this.presentation.resourceName(ProducedResource.Gas),
    water: this.presentation.resourceName(ProducedResource.Water),
    food: this.presentation.resourceName(ProducedResource.Food),
  }));

  get planets(): readonly Planet[] {
    return this.game.planets();
  }
  readonly selectedPlanet = signal<Planet | null>(null);
  readonly selectedFlightId = signal<number | null>(null);
  readonly selectedFlight = computed(() => {
    const id = this.selectedFlightId();
    return id === null
      ? null
      : (this.game.spaceships().flights ?? []).find((flight) => flight.id === id) ?? null;
  });
  readonly colonizationError = signal<ColonizationProblem | RecallFlightProblem | null>(null);
  readonly colonizationErrorText = computed(() => {
    const problem = this.colonizationError();
    if (!problem) return '';
    return problem.code === 'flight-missing' || problem.code === 'trade-recall-unsupported' || problem.code === 'already-recalling'
      ? this.presentation.recallFlightProblem(problem as RecallFlightProblem)
      : this.presentation.colonizationProblem(problem as ColonizationProblem);
  });
  readonly renderError = signal(false);
  readonly surfacePlanet = signal<Planet | null>(null);
  readonly researchDialog = signal<{ labId?: number } | null>(null);
  readonly shipyardDialog = signal<{ colonyId?: string } | null>(null);
  readonly tradeDestination = signal<string | null>(null);
  constructor() {
    effect(() => {
      this.renderer.setMotionPaused(this.game.paused());
    });
    effect(() => {
      const planets = this.game.planets();
      untracked(() => {
        this.selectedPlanet.set(null);
        this.selectedFlightId.set(null);
        this.surfacePlanet.set(null);
        this.researchDialog.set(null);
        this.shipyardDialog.set(null);
        this.renderer.selectPlanet(null);
        try {
          this.renderer.updatePlanets(planets);
          this.renderer.setPaused(false);
        } catch {
          this.renderError.set(true);
        }
      });
    });
    effect(() => {
      const flights = this.game.spaceships().flights ?? [];
      untracked(() => {
        this.renderer.setFlights(
          flights,
          (flight) => this.ngZone.run(() => {
            this.selectedPlanet.set(null);
            this.selectedFlightId.set(flight.id);
          }),
          () => this.game.clock(),
        );
      });
    });
    effect(() => {
      const flightId = this.selectedFlightId();
      untracked(() => this.renderer.selectFlight(flightId));
    });
  }

  ngAfterViewInit(): void {
    this.ngZone.runOutsideAngular(() => {
      void this.initPixi().catch(() => this.ngZone.run(() => this.renderError.set(true)));
    });
  }

  private initPixi(): Promise<void> {
    return this.renderer.init(
      this.pixiContainer.nativeElement,
      this.planets,
      (planet) => {
        this.ngZone.run(() => this.selectPlanet(planet));
      },
      (planet) => {
        this.ngZone.run(() => this.openPlanet(planet));
      },
    );
  }

  openPlanet(planet: Planet): void {
    this.selectPlanet(planet);
    this.surfacePlanet.set(planet);
    this.renderer.setPaused(true);
  }

  returnToSystem(): void {
    this.surfacePlanet.set(null);
    this.renderer.setPaused(false);
  }

  selectPlanet(planet: Planet): void {
    this.tradeDestination.set(null);
    this.tradeNotice.set(null);
    this.selectedFlightId.set(null);
    this.selectedPlanet.set(planet);
    this.renderer.selectPlanet(planet);
  }

  closePanel(): void {
    this.tradeDestination.set(null);
    this.selectedPlanet.set(null);
    this.selectedFlightId.set(null);
    this.renderer.selectPlanet(null);
  }

  colonizePlanet(planet: Planet): void {
    const problem = this.game.startColonization(planet.id);
    this.colonizationError.set(problem);
  }

  openTradeDialog(destinationPlanetId: string): void {
    this.tradeNotice.set(null);
    this.tradeDestination.set(destinationPlanetId);
  }

  showTradeSuccess(destinationName: string): void {
    const destination = this.game.planets().find((planet) =>
      this.presentation.planetName(planet) === destinationName || planet.name === destinationName,
    );
    this.tradeNotice.set({
      code: 'trade-sent',
      destinationPlanetId: destination?.id ?? destinationName,
    });
  }

  recallSelectedFlight(): void {
    const flight = this.selectedFlight();
    if (!flight) return;
    const problem = this.game.recallFlight(flight.id);
    this.colonizationError.set(problem);
  }

  planetName(planetId: string): string {
    const planet = this.game.planets().find((item) => item.id === planetId);
    return planet ? this.presentation.planetName(planet) : planetId;
  }

  togglePause(): void {
    if (this.game.systemPaused() || this.game.tabHidden()) return;
    this.game.setManualPaused(!this.game.manualPaused());
  }

  onKeydown(event: KeyboardEvent): void {
    if (
      event.code !== 'Space' ||
      event.repeat ||
      event.isComposing ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) return;
    if (
      event.target instanceof Element &&
      event.target.closest(
        'button, a, input, textarea, select, summary, dialog, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="alertdialog"]',
      )
    ) return;
    if (this.element.nativeElement.querySelector('[data-pause-blocker]:not([hidden])')) return;
    event.preventDefault();
    this.togglePause();
  }

  ngOnDestroy(): void {
    this.renderer.destroy();
  }
}
