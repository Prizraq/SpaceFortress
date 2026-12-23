import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { LocalizationService } from '../../../localization/services/localization.service';
import { PlanetService } from '../../../shared/services/planet.service';
import { TradeRouteDialogComponent } from './trade-route-dialog.component';

describe('TradeRouteDialogComponent', () => {
  let fixture: ComponentFixture<TradeRouteDialogComponent>;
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
          provide: LocalizationService,
          useValue: {
            translate: (key: string) => ({
              'game.errors.tradeRoute.origin-required': 'Выберите начальную колонию.',
              'game.errors.tradeRoute.duplicate-stop': 'Остановка не должна повторяться в маршруте.',
            } as Record<string, string>)[key] ?? key,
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
});
