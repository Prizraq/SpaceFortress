import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import type { TradeRouteProblem } from '../../../game-session/models/interface/operation-problems';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';
import { LocalizationService } from '../../../localization/services/localization.service';
import { ShipyardConstants } from '../../models/class/shipyard-constants';
import type { TradeRoute } from '../../models/interface/trade-route';
import { TradeRouteDialogComponent } from '../trade-route-dialog/trade-route-dialog.component';

@Component({
  selector: 'app-trade-route-summary',
  standalone: true,
  imports: [TradeRouteDialogComponent],
  templateUrl: './trade-route-summary.component.html',
  styleUrl: './trade-route-summary.component.scss',
})
export class TradeRouteSummaryComponent {
  private readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  readonly localization = inject(LocalizationService);
  private readonly confirmation = viewChild.required<ElementRef<HTMLDialogElement>>('confirmation');
  readonly dialogOpen = signal(false);
  readonly editing = signal<TradeRoute | null>(null);
  readonly pendingDelete = signal<number | null>(null);
  readonly error = signal<TradeRouteProblem | null>(null);
  readonly errorText = computed(() => {
    const problem = this.error();
    return problem ? this.presentation.tradeRouteProblem(problem) : '';
  });
  readonly routes = computed(() => this.game.tradeRoutes().map((route) => ({
    route,
    shipName: `${this.presentation.spaceshipName(ShipyardConstants.SPACESHIPS.cargo)} #${route.spaceshipId}`,
    origin: this.game.colonies()[route.originPlanetId]
      ? this.presentation.planetName(this.game.colonies()[route.originPlanetId].planet)
      : route.originPlanetId,
    stops: route.stops.map((id) => {
      const planet = this.game.colonies()[id]?.planet;
      return planet ? this.presentation.planetName(planet) : id;
    }),
    wait: this.game.tradeRouteWaitStatus(route.id),
  })));

  openCreate(): void {
    this.editing.set(null);
    this.dialogOpen.set(true);
  }

  openEdit(route: TradeRoute): void {
    this.editing.set(route);
    this.dialogOpen.set(true);
  }

  dialogClosed(): void {
    this.dialogOpen.set(false);
    this.editing.set(null);
  }

  toggle(route: TradeRoute): void {
    this.error.set(this.game.toggleTradeRoutePaused(route.id));
  }

  manualLaunch(routeId: number): void {
    this.error.set(this.game.manualLaunchTradeRoute(routeId));
  }

  askDelete(routeId: number): void {
    this.error.set(null);
    this.pendingDelete.set(routeId);
    this.confirmation().nativeElement.showModal();
  }

  closeConfirmation(): void {
    this.confirmation().nativeElement.close();
  }

  deleteRoute(): void {
    const id = this.pendingDelete();
    if (id === null) return;
    const error = this.game.deleteTradeRoute(id);
    if (error) this.error.set(error);
    else this.closeConfirmation();
  }
}
