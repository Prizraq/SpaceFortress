import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, type WritableSignal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import ru from '../../../../../public/assets/i18n/ru.json';
import en from '../../../../../public/assets/i18n/en.json';
import ja from '../../../../../public/assets/i18n/ja.json';
import { LanguageCode } from '../../../localization/models/enum/language-code';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { LocalizationService } from '../../../localization/services/localization.service';
import type { Colony } from '../../../planet/models/interface/colony';
import { PlanetService } from '../../../shared/services/planet.service';
import type { TradeRoute } from '../../models/interface/trade-route';
import { TradeRouteSummaryComponent } from './trade-route-summary.component';

function lookup(source: unknown, path: string, params?: Record<string, unknown>): string | undefined {
  const value = path.split('.').reduce<unknown>((current, part) =>
    current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, source);
  if (typeof value !== 'string') return undefined;
  return value.replace(/{{\s*(\w+)\s*}}/g, (_match, key: string) => String(params?.[key] ?? ''));
}

describe('TradeRouteSummaryComponent', () => {
  let fixture: ComponentFixture<TradeRouteSummaryComponent>;
  let routes: WritableSignal<readonly TradeRoute[]>;
  let activeLanguage: LanguageCode;
  let game: {
    tradeRoutes: WritableSignal<readonly TradeRoute[]>;
    colonies: WritableSignal<Record<string, Colony>>;
    toggleTradeRoutePaused: ReturnType<typeof vi.fn>;
    deleteTradeRoute: ReturnType<typeof vi.fn>;
    tradeRouteWaitStatus: ReturnType<typeof vi.fn>;
    manualLaunchTradeRoute: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    activeLanguage = LanguageCode.Russian;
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
          provide: TranslateService,
          useValue: {
            addLangs: vi.fn(),
            use: vi.fn((language: LanguageCode) => { activeLanguage = language; return of({}); }),
            instant: vi.fn((key: string, params?: Record<string, unknown>) =>
              lookup(activeLanguage === LanguageCode.Russian ? ru : activeLanguage === LanguageCode.English ? en : ja, key, params) ?? key),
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

  it('updates an existing route wait reason and manual-launch error through RU, EN, JA and back', async () => {
    game.tradeRouteWaitStatus.mockReturnValue({
      waiting: true,
      canManualLaunch: true,
      reason: 'waiting-resources',
    });
    routes.set([{ ...routes()[0], paused: true }]);
    game.manualLaunchTradeRoute.mockReturnValue({ code: 'route-paused' });
    fixture.componentInstance.manualLaunch(1);
    fixture.detectChanges();
    const waitText = () => fixture.nativeElement.querySelector('.waiting')?.textContent?.trim();
    const errorText = () => fixture.nativeElement.querySelector('[role="alert"]')?.textContent?.trim();
    const stateText = () => fixture.nativeElement.querySelector('[data-trade-route] header span')?.textContent?.trim();
    const editAria = () => fixture.nativeElement.querySelector('.actions button')?.getAttribute('aria-label');
    expect(waitText()).toBe('Корабль ожидает пополнения ресурсов.');
    expect(errorText()).toBe('Сначала возобновите торговый маршрут.');
    expect(stateText()).toBe('Приостановлен');
    expect(editAria()).toBe('Изменить маршрут корабля Малый грузовой корабль #7');
    const routeSnapshot = routes();

    for (const [language, expectedWait, expectedError, expectedState, expectedAria] of [
      [LanguageCode.English, 'The ship is waiting for resources to be replenished.', 'Resume the trade route first.', 'Paused', 'Edit route for Small Cargo Ship #7'],
      [LanguageCode.Japanese, '資源の補充を待っています。', '先に交易ルートを再開してください。', '一時停止中', '小型貨物船 #7のルートを編集'],
      [LanguageCode.Russian, 'Корабль ожидает пополнения ресурсов.', 'Сначала возобновите торговый маршрут.', 'Приостановлен', 'Изменить маршрут корабля Малый грузовой корабль #7'],
    ] as const) {
      await TestBed.inject(LocalizationService).switchLanguage(language);
      fixture.detectChanges();
      expect(waitText()).toBe(expectedWait);
      expect(errorText()).toBe(expectedError);
      expect(stateText()).toBe(expectedState);
      expect(editAria()).toBe(expectedAria);
      expect(routes()).toBe(routeSnapshot);
      expect(fixture.componentInstance.error()).toEqual({ code: 'route-paused' });
      expect(game.manualLaunchTradeRoute).toHaveBeenCalledTimes(1);
    }
  });
});
