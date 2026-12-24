import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import ru from '../../../../../public/assets/i18n/ru.json';
import en from '../../../../../public/assets/i18n/en.json';
import ja from '../../../../../public/assets/i18n/ja.json';
import { LanguageCode } from '../../../localization/models/enum/language-code';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { LocalizationService } from '../../../localization/services/localization.service';
import { PlanetService } from '../../../shared/services/planet.service';
import { TradeRouteDialogComponent } from './trade-route-dialog.component';

describe('TradeRouteDialogComponent', () => {
  let fixture: ComponentFixture<TradeRouteDialogComponent>;
  let activeLanguage: LanguageCode;
  let game: {
    availableRouteStarts: ReturnType<typeof signal>;
    colonies: ReturnType<typeof signal>;
    planets: ReturnType<typeof signal>;
    paused: ReturnType<typeof signal<boolean>>;
    createTradeRoute: ReturnType<typeof vi.fn>;
    editTradeRoute: ReturnType<typeof vi.fn>;
  };
  let originalShowModal: PropertyDescriptor | undefined;
  let originalClose: PropertyDescriptor | undefined;

  beforeEach(async () => {
    activeLanguage = LanguageCode.Russian;
    originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true, value: vi.fn(function (this: HTMLDialogElement) { this.setAttribute('open', ''); }),
    });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true, value: vi.fn(function (this: HTMLDialogElement) { this.removeAttribute('open'); }),
    });
    const planets = new PlanetService().getPlanets();
    game = {
      availableRouteStarts: signal([]),
      colonies: signal({}),
      planets: signal(planets),
      paused: signal(false),
      createTradeRoute: vi.fn().mockReturnValue({ code: 'duplicate-stop' }),
      editTradeRoute: vi.fn().mockReturnValue({ code: 'duplicate-stop' }),
    };
    await TestBed.configureTestingModule({
      imports: [TradeRouteDialogComponent],
      providers: [
        { provide: GameSessionService, useValue: game },
        {
          provide: TranslateService,
          useValue: {
            addLangs: vi.fn(),
            use: vi.fn((language: LanguageCode) => { activeLanguage = language; return of({}); }),
            instant: vi.fn((key: string, params?: Record<string, unknown>) => {
              const source = activeLanguage === LanguageCode.Russian ? ru : activeLanguage === LanguageCode.English ? en : ja;
              const value = key.split('.').reduce<unknown>((current, part) =>
                current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, source);
              return typeof value === 'string'
                ? value.replace(/{{\s*(\w+)\s*}}/g, (_match, name: string) => String(params?.[name] ?? ''))
                : key;
            }),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TradeRouteDialogComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShowModal);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });

  it('presents local validation and operation failures through the presentation service', () => {
    const root: HTMLElement = fixture.nativeElement;
    expect(fixture.componentInstance.problem()).toEqual({ code: 'origin-required' });
    expect(root.querySelector('.problem')?.textContent?.trim()).toBe('Выберите начальную колонию.');

    fixture.componentInstance.originId.set('origin');
    fixture.componentInstance.spaceshipId.set(1);
    fixture.componentInstance.stops.set(['stop', 'stop']);
    fixture.componentInstance.cargoByLeg.set([
      { minerals: 0, gas: 0, water: 0, food: 0 },
      { minerals: 0, gas: 0, water: 0, food: 0 },
    ]);
    fixture.componentInstance.save();
    fixture.detectChanges();

    expect(game.createTradeRoute).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.error()).toEqual({ code: 'duplicate-stop' });
    expect(root.querySelector('[role="alert"]')?.textContent?.trim())
      .toBe('Остановка не должна повторяться в маршруте.');
  });

  it('updates the open dialog, fallback planet name, problem and accessibility text across languages', async () => {
    const root = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.planetName(null)).toBe('Не выбрано');
    const dialog = root.querySelector('dialog');
    const closeButton = root.querySelector('button[aria-label]');
    expect(root.querySelector('#trade-route-title')?.textContent).toBe('НОВЫЙ ТОРГОВЫЙ МАРШРУТ');
    for (const [language, title, fallback, originRequired, closeAria] of [
      [LanguageCode.English, 'NEW TRADE ROUTE', 'Not selected', 'Select a starting colony.', 'Close dialog'],
      [LanguageCode.Japanese, '新しい交易ルート', '未選択', '出発地のコロニーを選択してください。', 'ダイアログを閉じる'],
      [LanguageCode.Russian, 'НОВЫЙ ТОРГОВЫЙ МАРШРУТ', 'Не выбрано', 'Выберите начальную колонию.', 'Закрыть диалог'],
    ] as const) {
      await TestBed.inject(LocalizationService).switchLanguage(language);
      fixture.detectChanges();
      expect(root.querySelector('dialog')).toBe(dialog);
      expect(root.querySelector('#trade-route-title')?.textContent).toBe(title);
      expect(fixture.componentInstance.planetName(null)).toBe(fallback);
      expect(root.querySelector('.problem')?.textContent?.trim()).toBe(originRequired);
      expect(closeButton?.getAttribute('aria-label')).toBe(closeAria);
    }
  });
});
