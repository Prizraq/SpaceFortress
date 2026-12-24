import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { vi } from 'vitest';
import ru from '../../../../../public/assets/i18n/ru.json';
import en from '../../../../../public/assets/i18n/en.json';
import ja from '../../../../../public/assets/i18n/ja.json';
import { LanguageCode } from '../../../localization/models/enum/language-code';
import { LocalizationService } from '../../../localization/services/localization.service';
import { PlanetMapComponent } from '../../../planet/components/planet-map/planet-map.component';
import { BuildingType } from '../../../planet/models/enum/building-type';
import { SolarSystemRendererService } from '../../services/solar-system-renderer.service';
import { SolarSystemComponent } from './solar-system.component';

function lookup(source: unknown, path: string, params?: Record<string, unknown>): string | undefined {
  const value = path.split('.').reduce<unknown>((current, part) =>
    current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, source);
  if (typeof value !== 'string') return undefined;
  return value.replace(/{{\s*(\w+)\s*}}/g, (_match, key: string) => String(params?.[key] ?? ''));
}

describe('SolarSystemComponent', () => {
  let component: SolarSystemComponent;
  let fixture: ComponentFixture<SolarSystemComponent>;
  let activeLanguage: LanguageCode;
  let renderer: {
    init: ReturnType<typeof vi.fn>;
    updatePlanets: ReturnType<typeof vi.fn>;
    selectPlanet: ReturnType<typeof vi.fn>;
    setFlights: ReturnType<typeof vi.fn>;
    selectFlight: ReturnType<typeof vi.fn>;
    setPaused: ReturnType<typeof vi.fn>;
    setMotionPaused: ReturnType<typeof vi.fn>;
    destroy: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    activeLanguage = LanguageCode.Russian;
    vi.useFakeTimers();
    vi.stubGlobal('ResizeObserver', class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      createImageData: (width: number, height: number): ImageData => ({
        data: new Uint8ClampedArray(width * height * 4),
        width,
        height,
        colorSpace: 'srgb',
      }),
      putImageData(_image: ImageData, _x: number, _y: number): void {},
    } as unknown as ReturnType<HTMLCanvasElement['getContext']>);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,surface',
    );
    renderer = {
      init: vi.fn().mockResolvedValue(undefined),
      updatePlanets: vi.fn(),
      selectPlanet: vi.fn(),
      setFlights: vi.fn(),
      selectFlight: vi.fn(),
      setPaused: vi.fn(),
      setMotionPaused: vi.fn(),
      destroy: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [SolarSystemComponent],
      providers: [{
        provide: TranslateService,
        useValue: {
          addLangs: vi.fn(),
          use: vi.fn((language: LanguageCode) => { activeLanguage = language; return of({}); }),
          instant: vi.fn((key: string, params?: Record<string, unknown>) =>
            lookup(activeLanguage === LanguageCode.Russian ? ru : activeLanguage === LanguageCode.English ? en : ja, key, params) ?? key),
        },
      }],
    })
      .overrideComponent(SolarSystemComponent, {
        set: { providers: [{ provide: SolarSystemRendererService, useValue: renderer }] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(SolarSystemComponent);
    component = fixture.componentInstance;
    component.game.setSystemPaused(false);
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('opens the cargo dialog for the planet selected as the destination and confirms success', () => {
    const destination = component.planets[0];
    component.openTradeDialog(destination.id);
    expect(component.tradeDestination()).toBe(destination.id);
    component.showTradeSuccess(destination.name);
    expect(component.tradeNoticeText()).toContain(destination.name);
  });

  it.each([
    [LanguageCode.Russian, 'НАВИГАЦИОННЫЙ КОМПЛЕКС / 01', 'Система Гелиос', 'Связь установлена'],
    [LanguageCode.English, 'NAVIGATION COMPLEX / 01', 'Helios System', 'Connection established'],
    [LanguageCode.Japanese, 'ナビゲーション複合施設 / 01', 'ヘリオス星系', '接続確立'],
  ] as const)('localizes main solar-system elements in %s', async (language, eyebrow, systemName, connection) => {
    await TestBed.inject(LocalizationService).switchLanguage(language);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('.eyebrow')?.textContent?.trim()).toBe(eyebrow);
    expect(root.querySelector('.map-header h1')?.textContent?.trim()).toBe(systemName);
    expect(root.querySelector('[data-connection]')?.textContent?.trim()).toContain(connection);
  });

  it('keeps connectionDescription reactive and covers all pause states', async () => {
    expect(component.connectionDescription()).toBe('Игра идёт');
    component.game.setManualPaused(true);
    fixture.detectChanges();
    expect(component.connectionDescription()).toBe('Ручная пауза');
    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    expect(component.connectionDescription()).toBe('Manual pause');

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
    expect(component.connectionDescription()).toBe('Paused: tab hidden');

    component.game.setSystemPaused(true);
    fixture.detectChanges();
    expect(component.connectionDescription()).toBe('Service stop');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    expect(component.connectionDescription()).toBe('サービス停止');
  });

  it('updates pause button labels, title and Space shortcut in every language', async () => {
    const expected = [
      [LanguageCode.Russian, 'Приостановить игру', 'Приостановить игру (Пробел)'],
      [LanguageCode.English, 'Pause game', 'Pause game (Space)'],
      [LanguageCode.Japanese, 'ゲームを一時停止', 'ゲームを一時停止（Space）'],
    ] as const;
    for (const [language, label, title] of expected) {
      await TestBed.inject(LocalizationService).switchLanguage(language);
      fixture.detectChanges();
      const pause = fixture.nativeElement.querySelector('[data-pause-toggle]') as HTMLButtonElement;
      expect(pause.getAttribute('aria-label')).toBe(label);
      expect(pause.title).toBe(title);
    }

    component.game.setManualPaused(true);
    fixture.detectChanges();
    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();
    const pause = fixture.nativeElement.querySelector('[data-pause-toggle]') as HTMLButtonElement;
    expect(pause.getAttribute('aria-label')).toBe('Resume game');
    expect(pause.title).toBe('Resume game (Space)');
  });

  it('localizes planet selection labels and updates the same fixture without recreation', async () => {
    const fixtureId = fixture.componentInstance;
    for (const [language, planetName, label] of [
      [LanguageCode.Russian, 'Борея-4', 'Выбрать планету Борея-4'],
      [LanguageCode.English, 'Boreya-4', 'Select planet Boreya-4'],
      [LanguageCode.Japanese, 'ボレア4', 'ボレア4を選択'],
    ] as const) {
      await TestBed.inject(LocalizationService).switchLanguage(language);
      fixture.detectChanges();
      expect(fixture.componentInstance).toBe(fixtureId);
      const targets = Array.from(
        fixture.nativeElement.querySelectorAll('.planet-target'),
      ) as HTMLButtonElement[];
      const target = targets.find((item) => item.textContent?.includes(planetName));
      expect(target).toBeTruthy();
      expect(target?.getAttribute('aria-label')).toBe(label);
    }
  });

  it('localizes trade and colonization flight panels with dynamic planet names and cargo resources', async () => {
    const [origin, destination] = component.planets;
    component.game.openPlanet(origin);
    component.game.openPlanet(destination);
    const save = component.game.createSave(new Date());
    component.game.restoreSave({
      ...save,
      spaceships: {
        nextId: 3,
        ships: [],
        projects: [],
        flights: [
          {
            id: 1, type: 'cargo', mission: 'trade',
            originPlanetId: origin.id, destinationPlanetId: destination.id,
            startedAt: save.gameTime, arrivesAt: save.gameTime + 6000,
            cargo: { minerals: 12, gas: 3, water: 4, food: 5 },
          },
          {
            id: 2, type: 'colony', mission: 'colonize',
            originPlanetId: origin.id, destinationPlanetId: destination.id,
            startedAt: save.gameTime, arrivesAt: save.gameTime + 8000,
            recalling: false,
          },
        ],
      },
    });
    expect(component.game.spaceships().flights?.map((flight) => flight.id)).toEqual([1, 2]);
    fixture.detectChanges();
    component.selectedFlightId.set(1);
    fixture.detectChanges();
    expect(component.selectedFlight()?.id).toBe(1);
    expect(fixture.nativeElement.querySelector('.flight-panel')?.textContent).toContain('ТОРГОВЫЙ ГРУЗ');
    expect(fixture.nativeElement.querySelector('.flight-panel')?.textContent).toContain('12 Минералы');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.flight-panel')?.textContent).toContain('TRADE CARGO');
    expect(fixture.nativeElement.querySelector('.flight-panel')?.textContent).toContain('Minerals');

    component.selectedFlightId.set(2);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.flight-panel')?.textContent).toContain('COLONIZATION');
    expect(fixture.nativeElement.querySelector('.flight-action')?.getAttribute('aria-label')).toBe('Recall');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.flight-panel')?.textContent).toContain('植民地化');
  });

  it('updates successful trade notice and colonization/recall errors when language changes', async () => {
    const destination = component.planets[0];
    component.showTradeSuccess(destination.name);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.trade-notice')?.textContent)
      .toContain(destination.name);

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.trade-notice')?.textContent)
      .toContain('The cargo ship was sent to planet');
    expect(fixture.nativeElement.querySelector('.trade-notice')?.textContent)
      .toContain(component.presentation.planetName(destination));

    component.colonizationError.set({ code: 'flight-missing' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.action-error')?.textContent)
      .toBe('Flight not found.');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Russian);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.action-error')?.textContent)
      .toBe('Перелёт больше не найден.');
  });

  it('provides loading and error texts for all three defer components in all languages', async () => {
    for (const [language, loading, error] of [
      [LanguageCode.Russian, 'Загрузка производственного контура…', 'Не удалось загрузить производственный контур. Перезагрузите страницу.'],
      [LanguageCode.English, 'Loading production line…', 'Could not load the production line. Reload the page.'],
      [LanguageCode.Japanese, '生産ラインを読み込み中…', '生産ラインを読み込めませんでした。ページを再読み込みしてください。'],
    ] as const) {
      await TestBed.inject(LocalizationService).switchLanguage(language);
      const localization = TestBed.inject(LocalizationService);
      expect(localization.translate('solarSystem.defer.shipyardLoading')).toBe(loading);
      expect(localization.translate('solarSystem.defer.shipyardError')).toBe(error);
      expect(localization.translate('solarSystem.defer.researchLoading')).toBeTruthy();
      expect(localization.translate('solarSystem.defer.researchError')).toBeTruthy();
      expect(localization.translate('solarSystem.defer.tradeLoading')).toBeTruthy();
      expect(localization.translate('solarSystem.defer.tradeError')).toBeTruthy();
    }
  });

  it('updates an existing colonization result in the DOM when the language changes without retrying the operation', async () => {
    const destination = component.planets[0];
    const startColonization = vi.spyOn(component.game, 'startColonization')
      .mockReturnValue({ code: 'launch-gas-insufficient', cost: 60 });

    component.colonizePlanet(destination);
    fixture.detectChanges();
    const alert = () => fixture.nativeElement.querySelector('.action-error')?.textContent?.trim();
    expect(alert()).toBe('Недостаточно газа для старта: требуется 60.');
    expect(startColonization).toHaveBeenCalledTimes(1);
    expect(component.colonizationError()).toEqual({ code: 'launch-gas-insufficient', cost: 60 });

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();

    expect(alert()).toBe('Insufficient launch gas: 60 required.');
    expect(component.colonizationError()).toEqual({ code: 'launch-gas-insufficient', cost: 60 });
    expect(startColonization).toHaveBeenCalledTimes(1);

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    fixture.detectChanges();
    expect(alert()).toBe('打ち上げ用ガスが不足しています。必要量：60。');
    expect(component.colonizationError()).toEqual({ code: 'launch-gas-insufficient', cost: 60 });

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Russian);
    fixture.detectChanges();
    expect(alert()).toBe('Недостаточно газа для старта: требуется 60.');
    expect(startColonization).toHaveBeenCalledTimes(1);
  });

  it('localizes an already visible map-load failure through all languages without changing game state', async () => {
    const before = component.game.createSave(new Date('2030-01-01T00:00:00.000Z'));
    renderer.init.mockRejectedValueOnce(new Error('renderer init failure'));
    component.ngAfterViewInit();
    await Promise.resolve();
    fixture.detectChanges();
    const alert = () => fixture.nativeElement.querySelector('.render-error')?.textContent?.trim();
    expect(alert()).toBe('Не удалось загрузить карту. Перезагрузите страницу.');

    for (const [language, expected] of [
      [LanguageCode.English, 'Could not load the map. Reload the page.'],
      [LanguageCode.Japanese, 'マップを読み込めませんでした。ページを再読み込みしてください。'],
      [LanguageCode.Russian, 'Не удалось загрузить карту. Перезагрузите страницу.'],
    ] as const) {
      await TestBed.inject(LocalizationService).switchLanguage(language);
      fixture.detectChanges();
      expect(alert()).toBe(expected);
      expect(component.renderError()).toBe(true);
      expect(component.game.createSave(new Date('2030-01-01T00:00:00.000Z'))).toEqual(before);
    }
  });

  it('keeps the shared budget in the summary finances tab on the orbit and surface', () => {
    const [first, second] = component.planets;
    component.game.openPlanet(first);
    component.game.openPlanet(second);
    component.game.build(first, BuildingType.Base, 0);
    component.game.build(second, BuildingType.Base, 0);
    vi.advanceTimersByTime(6000);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const toggle = root.querySelector<HTMLButtonElement>('[data-summary-toggle]')!;
    const summary = root.querySelector<HTMLElement>('#colony-finances-panel')!;
    expect(summary.hidden).toBe(true);
    expect(root.querySelector('#colony-summary')?.hasAttribute('inert')).toBe(true);
    expect(root.querySelector('.game-wrapper [data-financial-summary]')).toBeNull();
    toggle.click();
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('#colony-advisor-tab')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('#colony-research-tab')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(summary.hidden).toBe(false);
    expect(summary.querySelector('[data-financial-credits]')?.textContent?.trim()).toBe('1602');
    expect(summary.querySelector('[data-financial-balance]')?.textContent?.trim()).toBe('+60');
    expect(summary.querySelectorAll('[data-colony-finances]')).toHaveLength(2);
    expect(summary.querySelector('details')?.open).toBe(false);
    expect(summary.querySelector('[aria-current]')).toBeNull();
    expect(component.surfacePlanet()).toBeNull();
    component.selectPlanet(first);
    fixture.detectChanges();
    const panel = fixture.nativeElement.querySelector('[data-panel-finances]');
    expect([...panel.querySelectorAll('dd')].map((value) => value.textContent.trim())).toEqual(['30', '0', '+30']);
    component.openPlanet(first);
    fixture.detectChanges();
    expect(summary.hidden).toBe(false);
    expect(root.querySelectorAll('[data-financial-summary]')).toHaveLength(1);
    const currentContribution = summary.querySelector('[data-colony-finances][aria-current="true"]');
    expect(currentContribution?.getAttribute('data-colony-finances')).toBe(first.id);
    expect(currentContribution?.closest('details')?.open).toBe(true);
    component.openPlanet(second);
    fixture.detectChanges();
    expect(summary.querySelector('[data-colony-finances][aria-current="true"]')
      ?.getAttribute('data-colony-finances')).toBe(second.id);
    expect(fixture.nativeElement.querySelectorAll('app-financial-warnings')).toHaveLength(1);
  });

  it('shows independent advisory cards and one shared budget forecast, then opens the chosen surface', () => {
    const [first, second] = component.planets;
    const game = component.game;
    const root: HTMLElement = fixture.nativeElement;
    const toggle = root.querySelector<HTMLButtonElement>('[data-summary-toggle]')!;
    toggle.click();
    fixture.detectChanges();
    expect(root.querySelector('#colony-advisor-panel')?.textContent).toContain('Нет открытых колоний');
    for (const planet of [first, second]) {
      game.openPlanet(planet);
      game.build(planet, BuildingType.Base, 0);
    }
    vi.advanceTimersByTime(4000);
    game.build(second, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(6000);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const source = game.createSave(date);
    game.restoreSave({
      ...source, credits: 10,
      colonies: source.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, population: 1 },
      })),
    });
    const before = game.createSave(date);
    fixture.detectChanges();
    const empty = root.querySelector(`[data-advisor-colony="${first.id}"]`)!;
    const active = root.querySelector(`[data-advisor-colony="${second.id}"]`)!;
    expect(empty.textContent).toContain('Предупреждений нет');
    expect(active.querySelector('[data-advisor-warning="finances"]')?.textContent).toContain(
      'Местные расходы превышают налоговый доход',
    );
    expect(active.querySelectorAll('[data-advisor-countdown]')).toHaveLength(2);
    expect(root.querySelector('[data-summary-count]')?.textContent)
      .toBe(String(active.querySelectorAll('[data-advisor-warning]').length));
    expect(active.querySelector('[data-advisor-warning="finances"] [data-advisor-countdown]')).toBeNull();
    expect(active.textContent).toContain('Удовлетворённость');
    expect(root.querySelector('#colony-finances-panel [data-financial-deficit]')).not.toBeNull();
    expect(game.createSave(date)).toEqual(before);
    active.querySelector('button')!.click();
    fixture.detectChanges();
    expect(component.surfacePlanet()?.id).toBe(second.id);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(root.querySelector('[data-advisor-colony]')).toBe(active);
    expect(active.querySelector('button')?.textContent).toContain('К карте');
  });

  it('explains both material dead ends without a countdown or a suggested fix', () => {
    const [first, second] = component.planets;
    const game = component.game;
    for (const planet of [first, second]) {
      game.openPlanet(planet);
      expect(game.build(planet, BuildingType.Base, 0)).toBeNull();
    }
    vi.advanceTimersByTime(4000);
    const date = new Date('2030-01-01T00:00:00.000Z');
    const save = game.createSave(date);
    game.restoreSave({
      ...save,
      colonies: save.colonies.map((colony) => ({
        ...colony,
        stocks: {
          ...colony.stocks, population: 5,
          ...(colony.planetId === first.id ? { minerals: 0 } : { water: 0, gas: 0 }),
        },
      })),
    });
    const root: HTMLElement = fixture.nativeElement;
    root.querySelector<HTMLButtonElement>('[data-summary-toggle]')!.click();
    fixture.detectChanges();

    const minerals = root.querySelector(`[data-advisor-colony="${first.id}"] [data-advisor-warning="bootstrap:minerals"]`)!;
    const water = root.querySelector(`[data-advisor-colony="${second.id}"] [data-advisor-warning="bootstrap:water"]`)!;
    expect(minerals.textContent).toContain('Кредиты не заменяют строительные материалы');
    expect(water.textContent).toContain('Для водной станции не хватает газа, а для газовой шахты — воды');
    expect(water.textContent).toContain('Кредиты сами по себе не устраняют этот тупик');
    expect(minerals.querySelector('div')).toBeNull();
    expect(water.querySelector('div')).toBeNull();
  });

  it('keeps the selected tab across navigation and only switches the surface for another colony', () => {
    const [first, second] = component.planets;
    component.game.openPlanet(first);
    component.game.openPlanet(second);
    component.game.build(first, BuildingType.Base, 0);
    vi.advanceTimersByTime(2000);
    component.game.build(second, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.openPlanet(first);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const toggle = root.querySelector<HTMLButtonElement>('[data-summary-toggle]')!;
    const panel = root.querySelector('#colony-summary')!;
    const advisorTab = root.querySelector<HTMLButtonElement>('#colony-advisor-tab')!;
    const journalTab = root.querySelector<HTMLButtonElement>('#colony-journal-tab')!;
    expect(panel.hasAttribute('inert')).toBe(true);
    toggle.click();
    fixture.detectChanges();
    advisorTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(panel.hasAttribute('inert')).toBe(false);
    expect(journalTab.getAttribute('aria-selected')).toBe('true');
    expect(root.querySelector<HTMLElement>('#colony-advisor-panel')?.hidden).toBe(true);
    const entries = Array.from(root.querySelectorAll<HTMLElement>('[data-journal-planet]'));
    expect(entries.map((entry) => entry.getAttribute('data-journal-planet'))).toEqual([second.id, first.id]);
    expect(entries[0].textContent).toContain('00:00:06');
    expect(entries[0].textContent).toContain('Завершено строительство');
    const navigate = vi.spyOn(component, 'openPlanet');
    entries[1].querySelector('button')!.click();
    fixture.detectChanges();
    expect(navigate).not.toHaveBeenCalled();
    expect(panel.hasAttribute('inert')).toBe(true);
    toggle.click();
    fixture.detectChanges();
    expect(journalTab.getAttribute('aria-selected')).toBe('true');
    entries[0].querySelector('button')!.click();
    fixture.detectChanges();
    expect(component.surfacePlanet()?.id).toBe(second.id);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    component.returnToSystem();
    fixture.detectChanges();
    toggle.click();
    fixture.detectChanges();
    expect(journalTab.getAttribute('aria-selected')).toBe('true');
    journalTab.focus();
    journalTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });

  it('pauses orbital motion with the game while keeping rendering independent', () => {
    const pause = fixture.nativeElement.querySelector('[data-pause-toggle]') as HTMLButtonElement;
    expect(renderer.setMotionPaused).toHaveBeenLastCalledWith(false);
    expect(fixture.nativeElement.querySelector('[data-game-time]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-connection]').textContent).toContain('Связь установлена');
    component.openPlanet(component.planets[1]);
    fixture.detectChanges();
    expect(renderer.setPaused).toHaveBeenLastCalledWith(true);
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(component.game.clock()).toBe(2000);
    pause.click();
    fixture.detectChanges();
    expect(pause.getAttribute('aria-pressed')).toBe('true');
    expect(pause.getAttribute('aria-label')).toBe('Продолжить игру');
    expect(renderer.setMotionPaused).toHaveBeenLastCalledWith(true);
    expect(fixture.nativeElement.querySelector('[data-connection]').textContent).toContain('Связь прервана');
    expect(fixture.nativeElement.querySelector('.connection.disconnected')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.signal-interference')).not.toBeNull();
    component.returnToSystem();
    fixture.detectChanges();
    expect(renderer.setPaused).toHaveBeenLastCalledWith(false);
    expect(renderer.setMotionPaused).toHaveBeenLastCalledWith(true);
    vi.advanceTimersByTime(60000);
    expect(component.game.clock()).toBe(2000);
    expect(component.game.paused()).toBe(true);
    pause.click();
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(component.game.clock()).toBe(4000);
    expect(pause.getAttribute('aria-pressed')).toBe('false');
    expect(renderer.setMotionPaused).toHaveBeenLastCalledWith(false);
    expect(fixture.nativeElement.querySelector('.signal-interference')).toBeNull();
  });

  it('toggles pause with Space on both screens without scrolling or handling repeats', () => {
    const press = (options: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', {
        code: 'Space', bubbles: true, cancelable: true, ...options,
      });
      document.dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };
    expect(press().defaultPrevented).toBe(true);
    expect(component.game.manualPaused()).toBe(true);
    press({ repeat: true });
    expect(component.game.manualPaused()).toBe(true);
    component.openPlanet(component.planets[1]);
    fixture.detectChanges();
    press();
    expect(component.game.manualPaused()).toBe(false);
  });

  it('does not intercept Space for interactive controls, editing, modifiers or an open menu', () => {
    const root: HTMLElement = fixture.nativeElement;
    for (const tag of ['button', 'input', 'textarea', 'select', 'a', 'div']) {
      const element = document.createElement(tag);
      if (tag === 'div') element.setAttribute('contenteditable', 'true');
      root.append(element);
      const event = new KeyboardEvent('keydown', { code: 'Space', bubbles: true, cancelable: true });
      element.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
      expect(component.game.manualPaused()).toBe(false);
      element.remove();
    }
    for (const option of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }]) {
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', ...option }));
      expect(component.game.manualPaused()).toBe(false);
    }
    root.querySelector<HTMLButtonElement>('[data-game-menu-toggle]')!.click();
    fixture.detectChanges();
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    expect(component.game.manualPaused()).toBe(false);
  });

  it('keeps restored paused sessions still until manual pause is cleared', () => {
    const saved = component.game.createSave(new Date());
    component.game.restoreSave({ ...saved, manualPaused: true });
    fixture.detectChanges();
    expect(renderer.updatePlanets).toHaveBeenLastCalledWith(component.planets);
    expect(renderer.setMotionPaused).toHaveBeenLastCalledWith(true);
    component.game.setManualPaused(false);
    fixture.detectChanges();
    expect(renderer.setMotionPaused).toHaveBeenLastCalledWith(false);
  });

  it('shows automatic pause without turning it into manual pause', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
    const pause = fixture.nativeElement.querySelector('[data-pause-toggle]') as HTMLButtonElement;
    expect(fixture.nativeElement.querySelector('[data-connection]').title).toContain('вкладка скрыта');
    expect(pause.getAttribute('aria-pressed')).toBe('false');
    expect(renderer.setMotionPaused).toHaveBeenLastCalledWith(true);
    vi.advanceTimersByTime(60000);
    expect(component.game.clock()).toBe(0);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    fixture.detectChanges();
    expect(renderer.setMotionPaused).toHaveBeenLastCalledWith(false);
  });

  it('shows system stop globally and cannot clear it with the manual pause button or navigation', () => {
    const game = component.game;
    game.setSystemPaused(true);
    fixture.detectChanges();
    const pause = fixture.nativeElement.querySelector('[data-pause-toggle]') as HTMLButtonElement;
    expect(component.selectedPlanet()).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-connection]').title)
      .toContain('Служебная остановка');
    pause.click();
    fixture.detectChanges();
    expect(game.manualPaused()).toBe(false);
    expect(pause.disabled).toBe(true);
    pause.click();
    fixture.detectChanges();
    expect(game.manualPaused()).toBe(false);
    expect(game.systemPaused()).toBe(true);
    expect(game.paused()).toBe(true);
    expect(renderer.setMotionPaused).toHaveBeenLastCalledWith(true);
    component.openPlanet(component.planets[1]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-pause-toggle]')).toBe(pause);
    expect(fixture.nativeElement.querySelector('[data-connection]').title)
      .toContain('Служебная остановка');
    expect(Array.from(
      fixture.nativeElement.querySelectorAll('.catalogue .build-button') as NodeListOf<HTMLButtonElement>,
    ).every((button) => button.disabled)).toBe(true);
    component.returnToSystem();
    fixture.detectChanges();
    vi.advanceTimersByTime(60000);
    expect(game.clock()).toBe(0);
    game.setSystemPaused(false);
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(game.clock()).toBe(2000);
    expect(renderer.setMotionPaused).toHaveBeenLastCalledWith(false);
    expect(fixture.nativeElement.querySelector('[data-connection]').textContent).toContain('Связь установлена');
  });

  it('should initialize the renderer with all three planets', () => {
    expect(component.planets).toHaveLength(3);
    expect(renderer.init).toHaveBeenCalledWith(
      component.pixiContainer.nativeElement,
      component.planets,
      expect.any(Function),
      expect.any(Function),
    );
    expect(fixture.nativeElement.querySelectorAll('.planet-target')).toHaveLength(3);
  });

  it('should show data for each selected planet', () => {
    const buttons = fixture.nativeElement.querySelectorAll(
      '.planet-target',
    ) as NodeListOf<HTMLButtonElement>;
    component.planets.forEach((planet, index) => {
      buttons[index].click();
      fixture.detectChanges();
      expect(component.selectedPlanet()).toBe(planet);
      expect(renderer.selectPlanet).toHaveBeenLastCalledWith(planet);
      expect(fixture.nativeElement.querySelector('.planet-panel h2').textContent).toBe(planet.name);
      const resources = fixture.nativeElement.querySelectorAll('.resource strong');
      expect(Array.from(resources, (resource) => (resource as HTMLElement).textContent)).toEqual([
        `${planet.resourses.minerals}%`,
        `${planet.resourses.water}%`,
        `${planet.resourses.gas}%`,
      ]);
    });
  });

  it('should handle selection from the canvas and clear it when closed', () => {
    const onSelect = renderer.init.mock.calls[0][2];
    onSelect(component.planets[1]);
    fixture.detectChanges();
    expect(component.selectedPlanet()).toBe(component.planets[1]);
    (fixture.nativeElement.querySelector('.close-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.selectedPlanet()).toBeNull();
    expect(renderer.selectPlanet).toHaveBeenLastCalledWith(null);
    expect(fixture.nativeElement.querySelector('.ui-panel')).toBeNull();
  });

  it('should release renderer resources on destruction', () => {
    fixture.destroy();
    expect(renderer.destroy).toHaveBeenCalledOnce();
  });

  it('keeps one simulation timer alive between screen instances', () => {
    const game = component.game;
    const planet = component.planets[1];
    game.openPlanet(planet);
    game.build(planet, BuildingType.Base, 0);
    const tick = vi.spyOn(game, 'tick');
    fixture.destroy();
    vi.advanceTimersByTime(6000);
    expect(game.clock()).toBe(6000);
    expect(game.colonies()[planet.id].buildings[0].completed).toBe(true);
    expect(tick).toHaveBeenCalledTimes(3);

    fixture = TestBed.createComponent(SolarSystemComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    expect(component.game).toBe(game);
    vi.advanceTimersByTime(2000);
    expect(game.clock()).toBe(8000);
    expect(tick).toHaveBeenCalledTimes(4);
  });

  it('should open the surface from the panel and return without resetting the map', () => {
    component.selectPlanet(component.planets[1]);
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('.open-surface') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.surfacePlanet()).toBe(component.planets[1]);
    expect(renderer.setPaused).toHaveBeenLastCalledWith(true);
    expect(fixture.nativeElement.querySelectorAll('.hex-tile')).toHaveLength(81);
    (fixture.nativeElement.querySelector('.back-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.surfacePlanet()).toBeNull();
    expect(renderer.setPaused).toHaveBeenLastCalledWith(false);
  });

  it('hides the selected flight panel when its ship arrives', () => {
    const [origin, destination] = component.planets;
    component.game.openPlanet(origin);
    const save = component.game.createSave(new Date('2030-01-01T00:00:00.000Z'));
    component.game.restoreSave({
      ...save,
      spaceships: {
        nextId: 2,
        ships: [],
        projects: [],
        flights: [{
          id: 1,
          type: 'colony',
          mission: 'colonize',
          originPlanetId: origin.id,
          destinationPlanetId: destination.id,
          startedAt: save.gameTime,
          arrivesAt: save.gameTime + 6000,
          recalling: false,
        }],
      },
    });
    fixture.detectChanges();
    component.selectedFlightId.set(1);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.flight-panel .flight-action')).not.toBeNull();

    vi.advanceTimersByTime(10000);
    fixture.detectChanges();

    expect(component.selectedFlight()).toBeNull();
    expect(fixture.nativeElement.querySelector('.flight-panel')).toBeNull();
  });

  it.each(['orbit', 'another colony'])(
    'finishes construction while viewing %s and restores the completed surface',
    (screen) => {
      const planet = component.planets[1];
      const game = component.game;
      component.openPlanet(planet);
      fixture.detectChanges();
      game.build(planet, BuildingType.Base, 0);
      vi.advanceTimersByTime(4000);
      game.build(planet, BuildingType.Minerals, 1);
      vi.advanceTimersByTime(2000);
      const surface = fixture.debugElement.query(By.directive(PlanetMapComponent))
        .injector.get(PlanetMapComponent);
      surface.selectTile(1);
      fixture.detectChanges();
      expect(surface.progress(surface.inspected()!)).toBe(33);
      const minerals = game.colonies()[planet.id].stocks.minerals;

      component.returnToSystem();
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.directive(PlanetMapComponent))).toBeNull();
      if (screen === 'another colony') {
        game.openPlanet(component.planets[0]);
        component.openPlanet(component.planets[0]);
        fixture.detectChanges();
        game.build(component.planets[0], BuildingType.Base, 0);
      }
      vi.advanceTimersByTime(4000);
      expect(game.clock()).toBe(10000);
      expect(game.colonies()[planet.id].buildings[1].completed).toBe(true);
      expect(game.colonies()[planet.id].stocks.minerals).toBe(minerals);
      if (screen === 'another colony') {
        expect(game.colonies()[component.planets[0].id].buildings[0].completed).toBe(true);
      }

      component.returnToSystem();
      fixture.detectChanges();
      component.openPlanet(planet);
      fixture.detectChanges();
      expect(game.clock()).toBe(10000);
      const reopened = fixture.debugElement.query(By.directive(PlanetMapComponent))
        .injector.get(PlanetMapComponent);
      reopened.selectTile(1);
      fixture.detectChanges();
      expect(reopened).not.toBe(surface);
      expect(fixture.nativeElement.querySelector('[data-tile="1"] text').textContent.trim())
        .toBe('MIN');
      expect(fixture.nativeElement.querySelector('.construction-progress')).toBeNull();
      vi.advanceTimersByTime(2000);
      fixture.detectChanges();
      expect(game.colonies()[planet.id].stocks.minerals).toBe(minerals + 9.2);
      expect(fixture.nativeElement.querySelector('[data-resource="minerals"]').textContent.trim())
        .toBe(reopened.resourceNumbers.format(minerals + 9.2));
    },
  );

  it('should open a planet from the renderer double-click callback', () => {
    renderer.init.mock.calls[0][3](component.planets[0]);
    expect(component.surfacePlanet()).toBe(component.planets[0]);
  });

  it('reconnects the screens and renderer to restored session data without changing its time', () => {
    const game = component.game;
    const date = new Date('2030-01-01T00:00:00.000Z');
    component.openPlanet(component.planets[1]);
    fixture.detectChanges();
    const planet = component.planets[1];
    game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(5000);
    game.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(4000);
    const original = game.createSave(date);
    const saved = {
      ...original,
      planets: original.planets.map((entry) => ({
        ...entry,
        name: entry.id === planet.id ? 'Restored Terra' : entry.name,
      })),
    };
    vi.advanceTimersByTime(10000);
    component.returnToSystem();
    fixture.detectChanges();
    component.openPlanet(component.planets[0]);
    fixture.detectChanges();

    game.restoreSave(saved);
    fixture.detectChanges();
    expect(game.clock()).toBe(9000);
    expect(component.surfacePlanet()).toBeNull();
    expect(component.selectedPlanet()).toBeNull();
    expect(fixture.debugElement.query(By.directive(PlanetMapComponent))).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Restored Terra');
    expect(renderer.updatePlanets).toHaveBeenLastCalledWith(game.planets());
    expect(Object.keys(game.colonies())).toEqual([planet.id]);
    component.openPlanet(component.planets[1]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.planet-name h1').textContent).toBe('Restored Terra');
    expect(game.colonies()[planet.id].buildings[1].completed).toBe(false);
    const minerals = game.colonies()[planet.id].stocks.minerals;
    vi.advanceTimersByTime(3000);
    fixture.detectChanges();
    expect(game.colonies()[planet.id].buildings[1].completed).toBe(true);
    expect(game.colonies()[planet.id].stocks.minerals).toBe(minerals);
    vi.advanceTimersByTime(2000);
    expect(game.colonies()[planet.id].stocks.minerals).toBe(minerals + 9.2);
  });

  it('drops the old surface and colony after a confirmed session reset', () => {
    const game = component.game;
    const planet = component.planets[1];
    component.openPlanet(planet);
    fixture.detectChanges();
    const oldSurface = fixture.debugElement.query(By.directive(PlanetMapComponent))
      .injector.get(PlanetMapComponent);
    game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const oldColony = oldSurface.colony();
    oldSurface.selectTile(0);
    game.resetSession();
    fixture.detectChanges();
    expect(component.surfacePlanet()).toBeNull();
    expect(component.selectedPlanet()).toBeNull();
    expect(fixture.debugElement.query(By.directive(PlanetMapComponent))).toBeNull();
    expect(renderer.updatePlanets).toHaveBeenLastCalledWith(game.planets());
    expect(game.colonies()).toEqual({});
    component.openPlanet(component.planets[1]);
    fixture.detectChanges();
    const newSurface = fixture.debugElement.query(By.directive(PlanetMapComponent))
      .injector.get(PlanetMapComponent);
    expect(newSurface).not.toBe(oldSurface);
    expect(newSurface.colony()).not.toBe(oldColony);
    expect(newSurface.colony().buildings).toEqual([]);
    expect(newSurface.selectedTile()).toBeNull();
    expect(game.clock()).toBe(0);
    expect(oldColony.buildings[0].completed).toBe(true);
  });

  it('does not require a motion toggle to display the orbital map', () => {
    expect(fixture.nativeElement.querySelector('.motion-toggle')).toBeNull();
    expect(renderer.init).toHaveBeenCalledOnce();
  });
});
