import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, type WritableSignal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { LocalizationService } from '../../../localization/services/localization.service';
import type { Colony } from '../../../planet/models/interface/colony';
import { PlanetService } from '../../../shared/services/planet.service';
import type { TradeRoute } from '../../models/interface/trade-route';
import { TradeRouteSummaryComponent } from './trade-route-summary.component';

describe('TradeRouteSummaryComponent', () => {
  let fixture: ComponentFixture<TradeRouteSummaryComponent>;
  let routes: WritableSignal<readonly TradeRoute[]>;
  let game: {
    tradeRoutes: WritableSignal<readonly TradeRoute[]>;
    colonies: WritableSignal<Record<string, Colony>>;
    toggleTradeRoutePaused: ReturnType<typeof vi.fn>;
    deleteTradeRoute: ReturnType<typeof vi.fn>;
    tradeRouteWaitStatus: ReturnType<typeof vi.fn>;
    manualLaunchTradeRoute: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    const planets = new PlanetService().getPlanets();
    routes = signal([{
      id: 1,
      spaceshipId: 7,
      originPlanetId: planets[0].id,
      stops: [planets[1].id],
      cargoByLeg: [{ minerals: 10, gas: 0, water: 0, food: 0 }],
      cyclic: false,
      paused: false,
    }]);
    game = {
      tradeRoutes: routes,
      colonies: signal({}),
      toggleTradeRoutePaused: vi.fn().mockReturnValue(null),
      deleteTradeRoute: vi.fn().mockReturnValue(null),
      tradeRouteWaitStatus: vi.fn().mockReturnValue({
        waiting: false,
        canManualLaunch: false,
        reason: null,
      }),
      manualLaunchTradeRoute: vi.fn().mockReturnValue(null),
    };
    await TestBed.configureTestingModule({
      imports: [TradeRouteSummaryComponent],
      providers: [
        { provide: GameSessionService, useValue: game },
        {
          provide: LocalizationService,
          useValue: {
            translate: (key: string) => ({
              'game.errors.tradeRoute.wait.launch-gas-insufficient': 'Недостаточно газа для запуска корабля.',
              'game.errors.tradeRoute.wait.cargo-unavailable': 'Нет доступного груза для ручной загрузки.',
              'game.errors.tradeRoute.wait.waiting-resources': 'Корабль ожидает пополнения ресурсов.',
              'game.errors.tradeRoute.route-paused': 'Сначала возобновите торговый маршрут.',
            } as Record<string, string>)[key] ?? key,
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TradeRouteSummaryComponent);
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('renders route state and actions', () => {
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[data-trade-route="1"]')).not.toBeNull();
    expect(element.textContent).toContain('Активен');
    expect(element.textContent).toContain('Открытый');
  });

  it('toggles a route through the game session', () => {
    fixture.componentInstance.toggle(routes()[0]);
    expect(game.toggleTradeRoutePaused).toHaveBeenCalledWith(1);
  });

  it('localizes the typed resource-wait reason and manual-launch problem', () => {
    game.tradeRouteWaitStatus.mockReturnValue({
      waiting: true,
      canManualLaunch: true,
      reason: 'waiting-resources',
    });
    routes.set([...routes()]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.waiting')?.textContent?.trim())
      .toBe('Корабль ожидает пополнения ресурсов.');

    game.manualLaunchTradeRoute.mockReturnValue({ code: 'route-paused' });
    fixture.componentInstance.manualLaunch(1);
    fixture.detectChanges();
    expect(fixture.componentInstance.error()).toEqual({ code: 'route-paused' });
    expect(fixture.componentInstance.errorText()).toBe('Сначала возобновите торговый маршрут.');
  });
});
