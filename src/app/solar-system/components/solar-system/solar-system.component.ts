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
import type { ColonizationProblem, RecallFlightProblem } from '../../../game-session/models/interface/operation-problems';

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
  readonly connectionDescription = computed(() => {
    if (this.game.systemPaused()) return 'Служебная остановка';
    if (this.game.tabHidden()) return 'Пауза: вкладка скрыта';
    if (this.game.manualPaused()) return 'Ручная пауза';
    return 'Игра идёт';
  });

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
  readonly tradeNotice = signal('');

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
    this.tradeNotice.set('');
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
    this.tradeNotice.set('');
    this.tradeDestination.set(destinationPlanetId);
  }

  showTradeSuccess(destinationName: string): void {
    this.tradeNotice.set(`Грузовой корабль отправлен на планету «${destinationName}».`);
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
