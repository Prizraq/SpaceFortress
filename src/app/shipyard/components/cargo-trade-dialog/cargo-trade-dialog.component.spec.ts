import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, type WritableSignal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ru from '../../../../../public/assets/i18n/ru.json';
import en from '../../../../../public/assets/i18n/en.json';
import ja from '../../../../../public/assets/i18n/ja.json';
import { LanguageCode } from '../../../localization/models/enum/language-code';
import { LocalizationService } from '../../../localization/services/localization.service';
import * as ColonySimulation from '../../../planet/domain/colony-simulation';
import { BuildingStatus } from '../../../planet/models/enum/building-status';
import { BuildingType } from '../../../planet/models/enum/building-type';
import { WorkerPriority } from '../../../planet/models/enum/worker-priority';
import type { Colony } from '../../../planet/models/interface/colony';
import type { Planet } from '../../../shared/models/interface/planet';
import { PlanetService } from '../../../shared/services/planet.service';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { SpaceshipType } from '../../models/enum/spaceship-type';
import type { SpaceshipState } from '../../models/interface/spaceship-state';
import { CargoTradeDialogComponent } from './cargo-trade-dialog.component';

function lookup(source: unknown, path: string, params?: Record<string, unknown>): string | undefined {
  const value = path.split('.').reduce<unknown>((current, part) =>
    current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, source);
  if (typeof value !== 'string') return undefined;
  return value.replace(/{{\s*(\w+)\s*}}/g, (_match, key: string) => String(params?.[key] ?? ''));
}

describe('CargoTradeDialogComponent', () => {
  let fixture: ComponentFixture<CargoTradeDialogComponent>;
  let game: {
    planets: WritableSignal<readonly Planet[]>;
    colonies: WritableSignal<Record<string, Colony>>;
    spaceships: WritableSignal<SpaceshipState>;
    paused: WritableSignal<boolean>;
    startTrade: ReturnType<typeof vi.fn>;
  };
  let showModal: ReturnType<typeof vi.fn>;
  let closeDialog: ReturnType<typeof vi.fn>;
  let originalShowModal: PropertyDescriptor | undefined;
  let originalClose: PropertyDescriptor | undefined;
  let activeLanguage: LanguageCode;
  const planets = new PlanetService().getPlanets();
  const [first, second, destination] = planets;

  function colony(
    planetId: string,
    spaceport: boolean,
    stocks = { minerals: 100, water: 100, food: 100, gas: 70 },
  ): Colony {
    const planet = planets.find((item) => item.id === planetId);
    if (!planet) throw new Error(`Missing test planet ${planetId}`);
    const initial = ColonySimulation.createColony(planet);
    return {
      ...initial,
      stocks: { ...initial.stocks, ...stocks },
      buildings: spaceport ? [{
        id: 1,
        type: BuildingType.Spaceport,
        tile: 1,
        startedAt: 0,
        completesAt: 0,
        completed: true,
        enabled: true,
        workerPriority: WorkerPriority.Normal,
        status: BuildingStatus.Working,
      }] : [],
    };
  }

  beforeEach(async () => {
    activeLanguage = LanguageCode.Russian;
    originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
    originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
    showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    closeDialog = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true, value: showModal,
    });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true, value: closeDialog,
    });

    const colonies = signal<Record<string, Colony>>({
      [first.id]: colony(first.id, true),
      [second.id]: colony(second.id, true, { minerals: 20, water: 30, food: 40, gas: 100 }),
      [destination.id]: colony(destination.id, true),
    });
    const spaceships = signal<SpaceshipState>({
      nextId: 5,
      ships: [
        { id: 1, type: SpaceshipType.Cargo, colonyId: first.id, builtAt: 0 },
        { id: 2, type: SpaceshipType.Cargo, colonyId: first.id, builtAt: 0 },
        { id: 3, type: SpaceshipType.Cargo, colonyId: second.id, builtAt: 0 },
      ],
      projects: [],
      flights: [],
    });
    const startTrade = vi.fn().mockReturnValue(null);
    game = {
      planets: signal(planets),
      colonies,
      spaceships,
      paused: signal(false),
      startTrade,
    };
    await TestBed.configureTestingModule({
      imports: [CargoTradeDialogComponent],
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
    fixture = TestBed.createComponent(CargoTradeDialogComponent);
    fixture.componentRef.setInput('destinationPlanetId', destination.id);
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    if (originalShowModal)
      Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShowModal);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    if (originalClose)
      Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });

  it('shows the fixed destination and only eligible origin colonies with ship counts', () => {
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('.destination')?.textContent).toContain(destination.name);
    expect([...root.querySelectorAll<HTMLInputElement>('.resource-row input')]
      .every((input) => input.step === '10')).toBe(true);
    const options = [...root.querySelectorAll<HTMLOptionElement>('#trade-origin option')];
    expect(options.map((option) => option.value)).toEqual(['', first.id, second.id]);
    expect(options[1].textContent).toContain('кораблей: 2');
    expect(root.querySelector('select#trade-destination')).toBeNull();
    expect(showModal).toHaveBeenCalledOnce();
    game.colonies.set({
      ...game.colonies(),
      [second.id]: colony(second.id, false),
    });
    fixture.detectChanges();
    expect([...root.querySelectorAll<HTMLOptionElement>('#trade-origin option')]
      .map((option) => option.value)).toEqual(['', first.id]);
  });

  it('updates stocks on origin changes and MAX respects cargo space and launch gas', () => {
    const root: HTMLElement = fixture.nativeElement;
    const select = root.querySelector<HTMLSelectElement>('#trade-origin');
    if (!select) throw new Error('Origin selector missing.');
    select.value = first.id;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    const gasMax = root.querySelector<HTMLButtonElement>('[aria-label="Максимум: Газ"]');
    gasMax?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.cargo().gas).toBe(40);

    const minerals = root.querySelector<HTMLInputElement>('#cargo-minerals');
    if (!minerals) throw new Error('Minerals input missing.');
    minerals.value = '70';
    minerals.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('[aria-label="Максимум: Вода"]')?.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.cargo().water).toBe(40);
    expect(fixture.componentInstance.usedCapacity()).toBe(120);
    expect(fixture.componentInstance.remainingCapacity()).toBe(0);
    expect(root.querySelector('.capacity-track span')?.getAttribute('style')).toContain('100%');

    select.value = second.id;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(root.querySelector('.stock')?.textContent).toContain('20');
    expect(fixture.componentInstance.cargo()).toEqual({ minerals: 0, gas: 0, water: 0, food: 0 });
  });

  it('blocks empty and over-capacity cargo, then starts and closes on success', () => {
    const root: HTMLElement = fixture.nativeElement;
    const submit = root.querySelector<HTMLButtonElement>('.primary');
    expect(submit?.disabled).toBe(true);

    const select = root.querySelector<HTMLSelectElement>('#trade-origin');
    if (!select) throw new Error('Origin selector missing.');
    select.value = first.id;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(submit?.disabled).toBe(true);

    fixture.componentInstance.setCargo('gas', 41);
    fixture.detectChanges();
    expect(submit?.disabled).toBe(true);
    fixture.componentInstance.setCargo('gas', 0);
    fixture.componentInstance.setCargo('minerals', 101);
    fixture.detectChanges();
    expect(submit?.disabled).toBe(true);
    fixture.componentInstance.setCargo('minerals', 121);
    fixture.detectChanges();
    expect(submit?.disabled).toBe(true);
    fixture.componentInstance.setCargo('minerals', 10);
    fixture.detectChanges();
    expect(submit?.disabled).toBe(false);
    submit?.click();
    fixture.detectChanges();
    expect(game.startTrade).toHaveBeenCalledWith(
      first.id, destination.id, { minerals: 10, gas: 0, water: 0, food: 0 },
    );
    expect(closeDialog).toHaveBeenCalledOnce();
  });

  it('keeps the dialog open and reports a game error', () => {
    game.startTrade.mockReturnValue({ code: 'resources-insufficient' });
    const root: HTMLElement = fixture.nativeElement;
    const select = root.querySelector<HTMLSelectElement>('#trade-origin');
    if (!select) throw new Error('Origin selector missing.');
    select.value = first.id;
    select.dispatchEvent(new Event('change'));
    fixture.componentInstance.setCargo('food', 10);
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.primary')?.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent)
      .toContain('На колонии отправления недостаточно выбранных ресурсов.');
    expect(closeDialog).not.toHaveBeenCalled();
  });

  it('updates a typed trade error and its parameters when the language changes', async () => {
    game.startTrade.mockReturnValue({ code: 'launch-gas-insufficient', requiredGas: 35 });
    const root: HTMLElement = fixture.nativeElement;
    const title = root.querySelector('#trade-title');
    const closeButton = root.querySelector('button.close');
    const select = root.querySelector<HTMLSelectElement>('#trade-origin')!;
    select.value = first.id;
    select.dispatchEvent(new Event('change'));
    fixture.componentInstance.setCargo('food', 10);
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('.primary')!.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent?.trim())
      .toBe('Для груза и запуска требуется 35 газа.');
    expect(title?.textContent).toBe('ТОРГОВАЯ ПЕРЕВОЗКА');
    expect(closeButton?.getAttribute('aria-label')).toBe('Закрыть диалог');
    expect(fixture.componentInstance.error()).toEqual({ code: 'launch-gas-insufficient', requiredGas: 35 });
    expect(game.startTrade).toHaveBeenCalledTimes(1);

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent?.trim())
      .toBe('The cargo and launch require 35 gas.');
    expect(title?.textContent).toBe('CARGO DELIVERY');
    expect(closeButton?.getAttribute('aria-label')).toBe('Close dialog');
    expect(fixture.componentInstance.error()).toEqual({ code: 'launch-gas-insufficient', requiredGas: 35 });
    expect(game.startTrade).toHaveBeenCalledTimes(1);

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent?.trim())
      .toBe('貨物の輸送と打ち上げには35ガスが必要です。');
    expect(title?.textContent).toBe('貨物輸送');
    expect(closeButton?.getAttribute('aria-label')).toBe('ダイアログを閉じる');
    expect(fixture.componentInstance.error()).toEqual({ code: 'launch-gas-insufficient', requiredGas: 35 });

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Russian);
    fixture.detectChanges();
    expect(root.querySelector('[role="alert"]')?.textContent?.trim())
      .toBe('Для груза и запуска требуется 35 газа.');
    expect(title?.textContent).toBe('ТОРГОВАЯ ПЕРЕВОЗКА');
    expect(closeButton?.getAttribute('aria-label')).toBe('Закрыть диалог');
    expect(fixture.componentInstance.error()).toEqual({ code: 'launch-gas-insufficient', requiredGas: 35 });
    expect(game.startTrade).toHaveBeenCalledTimes(1);
  });
});
