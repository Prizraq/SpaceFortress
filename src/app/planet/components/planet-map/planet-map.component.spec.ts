import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BuildingType } from '../../models/enum/building-type';
import { BuildError } from '../../models/enum/build-error';
import { WorkerPriority } from '../../models/enum/worker-priority';
import { TaxRate } from '../../models/enum/tax-rate';
import { PlanetService } from '../../../shared/services/planet.service';
import { PlanetMapComponent } from './planet-map.component';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { LocalizationService } from '../../../localization/services/localization.service';
import { LanguageCode } from '../../../localization/models/enum/language-code';
import ru from '../../../../../public/assets/i18n/ru.json';
import en from '../../../../../public/assets/i18n/en.json';
import ja from '../../../../../public/assets/i18n/ja.json';

function lookup(source: unknown, path: string): string | undefined {
  const value = path.split('.').reduce<unknown>((current, part) =>
    current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, source);
  return typeof value === 'string' ? value : undefined;
}

describe('PlanetMapComponent', () => {
  let fixture: ComponentFixture<PlanetMapComponent>;
  let component: PlanetMapComponent;
  let resizeViewport: () => void;
  const disconnectObserver = vi.fn<() => void>();
  let activeLanguage = 'ru';

  beforeEach(async () => {
    activeLanguage = 'ru';
    vi.useFakeTimers();
    disconnectObserver.mockClear();
    vi.stubGlobal(
      'ResizeObserver',
      class implements ResizeObserver {
        constructor(callback: ResizeObserverCallback) {
          resizeViewport = () => callback([], this);
        }
        observe(_target: Element): void {}
        unobserve(_target: Element): void {}
        disconnect(): void {
          disconnectObserver();
        }
      },
    );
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
    await TestBed.configureTestingModule({
      imports: [PlanetMapComponent],
      providers: [{
        provide: TranslateService,
        useValue: {
          addLangs: vi.fn(),
          use: vi.fn((language: string) => { activeLanguage = language; return of({}); }),
          instant: vi.fn((key: string, params?: Record<string, unknown>) => {
            const value = lookup(activeLanguage === 'ru' ? ru : activeLanguage === 'en' ? en : ja, key) ?? key;
            return value.replace(/{{\s*(\w+)\s*}}/g, (match, name: string) =>
              params?.[name] === undefined ? match : String(params[name]));
          }),
        },
      }],
    }).compileComponents();
    fixture = TestBed.createComponent(PlanetMapComponent);
    component = fixture.componentInstance;
    component.game.setSystemPaused(false);
    fixture.componentRef.setInput('planet', new PlanetService().getPlanets()[1]);
    fixture.detectChanges();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const mapViewport = () => {
    const viewport = fixture.nativeElement.querySelector('.map-viewport') as HTMLDivElement;
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 30, 500, 400));
    let captured = false;
    viewport.setPointerCapture = vi.fn(() => {
      captured = true;
    });
    viewport.hasPointerCapture = vi.fn(() => captured);
    viewport.releasePointerCapture = vi.fn(() => {
      captured = false;
    });
    return viewport;
  };
  const pointer = (
    target: Element,
    type: string,
    x: number,
    y: number,
    options: PointerEventInit = {},
  ) =>
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        isPrimary: true,
        button: 0,
        clientX: x,
        clientY: y,
        ...options,
      }),
    );

  it('updates map labels and accessibility text when the language changes', async () => {
    const back = fixture.nativeElement.querySelector('.back-button') as HTMLButtonElement;
    const resources = fixture.nativeElement.querySelector('.resource-bar') as HTMLElement;
    const tile = fixture.nativeElement.querySelector('[data-tile="0"]') as Element;
    expect(back.textContent?.trim()).toBe('К системе');
    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();
    expect(back.textContent?.trim()).toBe('Back to system');
    expect(resources.getAttribute('aria-label')).toBe('Colony resources');
    expect(tile.getAttribute('aria-label')).toBe('Tile 1');
    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    fixture.detectChanges();
    expect(back.textContent?.trim()).toBe('恒星系へ');
    expect(tile.getAttribute('aria-label')).toBe('区画 1');
  });

  it('switches between the live colony overview and building details without losing selection', () => {
    const tabs = Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    const panels = Array.from(fixture.nativeElement.querySelectorAll('[role="tabpanel"]')) as HTMLElement[];
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual(['Планета', 'Здание']);
    expect(panels.map((panel) => panel.hidden)).toEqual([false, true]);
    expect(panels[0].textContent).toContain('Гравитация');
    expect(fixture.nativeElement.textContent).not.toContain('Планетарная сетка');
    component.game.build(component.planet(), BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    fixture.detectChanges();
    expect(panels[0].querySelector('[data-colony-overview]')?.textContent).toContain('5 / 5');
    component.selectTile(0);
    fixture.detectChanges();
    expect(panels.map((panel) => panel.hidden)).toEqual([true, false]);
    expect(panels[1].textContent).toContain('Главная база');
    tabs[0].click();
    tabs[1].click();
    fixture.detectChanges();
    expect(component.selectedTile()).toBe(0);
    expect(panels[1].hidden).toBe(false);
    fixture.componentRef.setInput('planet', new PlanetService().getPlanets()[0]);
    fixture.detectChanges();
    expect(panels[0].hidden).toBe(false);
    expect(component.selectedTile()).toBeNull();
  });

  it('updates an existing operation message when the language changes', async () => {
    const build = vi.spyOn(component.game, 'build');
    component.message.set({ kind: 'build-error', code: BuildError.Occupied });
    fixture.detectChanges();
    const message = () => fixture.nativeElement.querySelector('.action-message').textContent;
    expect(message()).toContain('Участок уже занят');
    const storedMessage = component.message();
    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();
    expect(message()).toContain('Tile is already occupied');
    expect(component.message()).toEqual(storedMessage);
    expect(build).not.toHaveBeenCalled();
    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    fixture.detectChanges();
    expect(message()).toContain('区画はすでに使用中です');
    expect(component.message()).toEqual(storedMessage);
    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Russian);
    fixture.detectChanges();
    expect(message()).toContain('Участок уже занят');
    expect(component.message()).toEqual(storedMessage);
    expect(build).not.toHaveBeenCalled();
  });

  it('updates a displayed building status when switching RU, EN and JA', async () => {
    const planet = new PlanetService().getPlanets()[1];
    component.game.openPlanet(planet);
    component.game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.selectedTile.set(0);
    fixture.detectChanges();
    const status = () => fixture.nativeElement.querySelector('.inspector dl dd')?.textContent?.trim();
    expect(status()).toBe('Работает');
    for (const [language, expected] of [
      [LanguageCode.English, 'Working'], [LanguageCode.Japanese, '稼働中'], [LanguageCode.Russian, 'Работает'],
    ] as const) {
      await TestBed.inject(LocalizationService).switchLanguage(language);
      fixture.detectChanges();
      expect(status()).toBe(expected);
    }
  });

  it('opens an uncolonized surface as a read-only survey without a black screen', () => {
    const uncolonized = new PlanetService().getPlanets()[0];
    fixture.componentRef.setInput('planet', uncolonized);
    fixture.detectChanges();

    expect(component.hasColony()).toBe(false);
    expect(fixture.nativeElement.querySelector('.back-button')).not.toBeNull();
    expect(component.buildProblem(BuildingType.Base)).toBe('colony-missing');
    expect(
      fixture.nativeElement.querySelector(
        'button[aria-label="Строить: Главная база"]',
      ).disabled,
    ).toBe(true);
    expect(component.game.colonies()[uncolonized.id]).toBeUndefined();
  });

  it('supports arrow, Home and End navigation between information tabs', () => {
    const tabs = Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    tabs[0].focus();
    tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(tabs[0].tabIndex).toBe(-1);
    tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(tabs[0]);
    tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(tabs[1]);
    tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    fixture.detectChanges();
    expect(document.activeElement).toBe(tabs[0]);
  });

  it.each([
    { index: 0, delta: 80, width: '344px', property: '--catalogue-width' },
    { index: 1, delta: -80, width: '400px', property: '--inspector-width' },
  ])('resizes side panel $index with pointer capture and stops on cancellation', ({ index, delta, width, property }) => {
    const handles = fixture.nativeElement.querySelectorAll('[role="separator"]') as NodeListOf<HTMLElement>;
    const handle = handles[index];
    handle.setPointerCapture = vi.fn();
    handle.hasPointerCapture = vi.fn(() => true);
    handle.releasePointerCapture = vi.fn();
    pointer(handle, 'pointerdown', 500, 100);
    pointer(handle, 'pointermove', 500 + delta, 100, { pointerId: 2 });
    expect(component.panelWidths()).toEqual({ catalogue: 264, inspector: 320 });
    pointer(handle, 'pointermove', 500 + delta, 100);
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('.workspace') as HTMLElement).style.getPropertyValue(property)).toBe(width);
    expect(handle.setPointerCapture).toHaveBeenCalledWith(1);
    pointer(handle, 'pointercancel', 500 + delta, 100);
    expect(handle.releasePointerCapture).toHaveBeenCalledWith(1);
    pointer(handle, 'pointermove', 1000, 100);
    fixture.detectChanges();
    expect((fixture.nativeElement.querySelector('.workspace') as HTMLElement).style.getPropertyValue(property)).toBe(width);
  });

  it('bounds keyboard resizing and adapts panel widths when the workspace shrinks', () => {
    const handles = fixture.nativeElement.querySelectorAll('[role="separator"]') as NodeListOf<HTMLElement>;
    const key = (index: number, value: string) =>
      handles[index].dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true }));
    key(0, 'ArrowRight');
    key(1, 'ArrowLeft');
    expect(component.panelWidths()).toEqual({ catalogue: 280, inspector: 336 });
    key(0, 'Home');
    key(0, 'ArrowLeft');
    key(1, 'End');
    key(1, 'ArrowLeft');
    expect(component.panelWidths()).toEqual({ catalogue: 200, inspector: 480 });
    const workspace = fixture.nativeElement.querySelector('.workspace') as HTMLElement;
    vi.spyOn(workspace, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1000, 600));
    resizeViewport();
    fixture.detectChanges();
    expect(component.panelWidths()).toEqual({ catalogue: 200, inspector: 350 });
    expect(handles[1].getAttribute('aria-valuemax')).toBe('350');
    expect(handles[1].getAttribute('aria-valuenow')).toBe('350');
  });

  it('shows building upkeep during construction, operation and after disabling', () => {
    const game = component.game;
    const planet = component.planet();
    game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    game.build(planet, BuildingType.Minerals, 1);
    component.selectTile(1);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-building-price]').textContent).toContain('120 кредитов');
    expect(fixture.nativeElement.querySelector('[data-building-maintenance-rate]').textContent.trim()).toBe('15');
    expect(fixture.nativeElement.querySelector('[data-building-payment]').textContent).toContain('строительство не завершено');
    expect(fixture.nativeElement.querySelector('[data-building-maintenance]').textContent.trim())
      .toBe('0');
    expect(fixture.nativeElement.querySelectorAll('[data-catalogue-maintenance]')[3].textContent)
      .toContain('15 / игровую мин');
    vi.advanceTimersByTime(6000);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-building-payment]').textContent).toContain('Требуется, даже при простое');
    expect(fixture.nativeElement.querySelectorAll('[data-catalogue-maintenance]')[3].textContent).toContain('оплачиваются: 1');
    expect(fixture.nativeElement.querySelector('[data-building-maintenance]').textContent.trim())
      .toBe('15');
    component.toggleBuilding();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-building-maintenance]').textContent.trim())
      .toBe('0');
    expect(fixture.nativeElement.querySelector('[data-building-maintenance-rate]').textContent.trim()).toBe('15');
    expect(fixture.nativeElement.querySelector('[data-building-payment]').textContent).toContain('здание отключено');
    expect(fixture.nativeElement.querySelectorAll('[data-catalogue-maintenance]')[3].textContent).toContain('оплачиваются: 0');
  });

  it('shows whole credits without losing the exact balance in the tooltip', () => {
    const game = component.game;
    game.restoreSave({ ...game.createSave(new Date()), credits: Number.MAX_SAFE_INTEGER, creditRemainder: 65 });
    fixture.detectChanges();
    const credits = fixture.nativeElement.querySelector('[data-resource="credits"]');
    expect(credits.textContent).toBe('9007199254740991');
    expect(credits.title).toBe('9007199254740991,65');
  });

  it('shows the financial disable reason without pretending unpaid mines keep working', () => {
    const game = component.game;
    const planet = component.planet();
    game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    game.build(planet, BuildingType.Minerals, 1);
    game.build(planet, BuildingType.Gas, 2);
    vi.advanceTimersByTime(6000);
    const saved = game.createSave(new Date());
    game.restoreSave({
      ...saved, credits: 0, creditRemainder: 0,
      colonies: saved.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, population: 1 },
      })),
    });
    vi.advanceTimersByTime(2000);
    component.selectTile(1);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-maintenance-shortfall]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.inspector').textContent)
      .toContain('Отключено: недостаточно кредитов');
    expect(fixture.nativeElement.querySelector('[data-building-financial-disable]').textContent).toContain('Включение — вручную');
    expect(fixture.nativeElement.querySelectorAll('[data-catalogue-financial-disable]')).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('[data-resource="credits"]').textContent).toBe('0');
  });

  it('shows free upkeep and updates the paid building count after demolition', () => {
    const planet = component.planet();
    component.game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.selectTile(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-building-payment]').textContent).toContain('Не требуется');
    expect(fixture.nativeElement.querySelector('[data-building-price]').textContent).toContain('200 кредитов');
    component.game.build(planet, BuildingType.Minerals, 1);
    vi.advanceTimersByTime(6000);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[data-catalogue-maintenance]')[3].textContent)
      .toContain('оплачиваются: 1');
    component.game.demolish(planet, 2);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[data-catalogue-maintenance]')[3].textContent)
      .toContain('оплачиваются: 0');
  });

  it('uses shared game time for construction displays through the completion boundary', () => {
    const game = component.game;
    const planet = component.planet();
    game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(5000);
    game.build(planet, BuildingType.Minerals, 1);
    component.selectTile(1);
    const minerals = component.colony().stocks.minerals;
    const expectProgress = (percent: number, seconds: number) => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-tile="1"] text').textContent.trim())
        .toBe(`${percent}%`);
      const bar = fixture.nativeElement.querySelector('.construction-progress span') as HTMLElement;
      expect(bar.style.width).toBe(`${percent}%`);
      const rows = fixture.nativeElement.querySelectorAll(
        '.inspector dl > div',
      ) as NodeListOf<HTMLDivElement>;
      const remaining = Array.from(rows).find(
        (row) => row.querySelector('dt')?.textContent?.trim() === 'До завершения',
      );
      expect(remaining?.querySelector('dd')?.textContent?.trim()).toBe(`${seconds} с`);
    };
    expectProgress(0, 6);
    vi.advanceTimersByTime(2000);
    game.tick();
    expectProgress(33, 4);
    vi.setSystemTime(new Date('2040-01-01'));
    game.tick();
    expectProgress(33, 4);
    vi.setSystemTime(new Date('2000-01-01'));
    game.tick();
    expectProgress(33, 4);
    vi.advanceTimersByTime(4000);
    game.tick();
    expect(game.clock()).toBe(11000);
    expect(component.inspected()!.completed).toBe(false);
    expectProgress(100, 0);
    vi.advanceTimersByTime(999);
    game.tick();
    expectProgress(100, 0);
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(component.inspected()!.completed).toBe(true);
    expect(component.colony().stocks.minerals).toBe(minerals);
    expect(fixture.nativeElement.querySelector('.construction-progress')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-tile="1"] text').textContent.trim())
      .toBe('MIN');
    expect(fixture.nativeElement.querySelector('.inspector').textContent)
      .not.toContain('До завершения');
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(component.colony().stocks.minerals).toBe(minerals + 9.2);
  });

  it('freezes all construction displays on pause while allowing inspection and navigation', () => {
    component.game.build(component.planet(), BuildingType.Base, 0);
    component.selectTile(0);
    vi.advanceTimersByTime(1000);
    component.game.setManualPaused(true);
    fixture.detectChanges();
    const building = component.inspected()!;
    expect(component.progress(building)).toBe(25);
    expect(component.remaining(building)).toBe(3);
    expect(fixture.nativeElement.querySelector('[data-tile="0"] text').textContent.trim()).toBe('25%');
    const progress = fixture.nativeElement.querySelector('.construction-progress span') as HTMLElement;
    expect(progress.style.width).toBe('25%');
    vi.advanceTimersByTime(60000);
    component.selectTile(1);
    expect(component.selectedTile()).toBe(1);
    component.selectTile(0);
    fixture.detectChanges();
    expect(component.progress(component.inspected()!)).toBe(25);
    expect(component.remaining(component.inspected()!)).toBe(3);
    expect(progress.style.width).toBe('25%');
    expect(Array.from(
      fixture.nativeElement.querySelectorAll('.catalogue .build-button') as NodeListOf<HTMLButtonElement>,
    ).every((button) => button.disabled)).toBe(true);
    expect(fixture.nativeElement.querySelector('.catalogue').textContent).toContain('Игра на паузе');
    const back = vi.fn();
    component.back.subscribe(back);
    (fixture.nativeElement.querySelector('.back-button') as HTMLButtonElement).click();
    expect(back).toHaveBeenCalledOnce();
    expect(component.game.paused()).toBe(true);
  });

  it.each(['manual', 'system'])(
    'blocks pending placement, drag, demolition confirmation, and switching during %s pause',
    (reason) => {
      const planet = component.planet();
      component.game.build(planet, BuildingType.Base, 0);
      vi.advanceTimersByTime(4000);
      component.game.build(planet, BuildingType.Minerals, 1);
      vi.advanceTimersByTime(6000);
      component.selectTile(1);
      component.requestDemolition();
      component.blueprint.set(BuildingType.Power);
      if (reason === 'manual') component.game.setManualPaused(true);
      else component.game.setSystemPaused(true);
      fixture.detectChanges();
      const snapshot = component.game.colonies();
      const toggle = fixture.nativeElement.querySelector(
        '[data-building-toggle]',
      ) as HTMLButtonElement;
      const confirm = fixture.nativeElement.querySelector(
        '[role="group"] .demolish-button',
      ) as HTMLButtonElement;
      expect(toggle.disabled).toBe(true);
      expect(toggle.title).toContain('Игра на паузе');
      expect(confirm.disabled).toBe(true);
      component.confirmDemolition();
      expect(component.message()).toMatchObject({ kind: 'demolition-error', code: 'paused' });
      component.toggleBuilding();
      expect(component.message()).toMatchObject({ kind: 'operation-error', code: 'paused' });
      component.selectTile(2);
      expect(component.message()).toMatchObject({ kind: 'build-error', code: 'paused' });
      const definition = component.game.definition(BuildingType.Power);
      const drag = new Event('dragstart', { cancelable: true }) as DragEvent;
      component.dragStart(drag, definition);
      expect(drag.defaultPrevented).toBe(true);
      const drop = new Event('drop', { cancelable: true });
      Object.defineProperty(drop, 'dataTransfer', {
        value: { getData: () => BuildingType.Power },
      });
      component.drop(drop, 2);
      expect(component.message()).toMatchObject({ kind: 'build-error', code: 'paused' });
      expect(component.game.colonies()).toBe(snapshot);
    },
  );

  it('shares one continuous texture across hexagons and regenerates only on planet changes', () => {
    const terrain = fixture.nativeElement.querySelector('.surface-terrain') as SVGImageElement;
    expect(terrain.getAttribute('href')).toBe('data:image/png;base64,surface');
    expect(HTMLCanvasElement.prototype.toDataURL).toHaveBeenCalledOnce();
    const fills = Array.from(
      fixture.nativeElement.querySelectorAll(
        '.hex-tile > polygon',
      ) as NodeListOf<SVGPolygonElement>,
      (polygon) => polygon.getAttribute('fill'),
    );
    expect(new Set(fills)).toEqual(new Set(['transparent']));
    expect(fixture.nativeElement.querySelector('.surface-background').getAttribute('fill')).toBe(
      `url(#${component.surfacePatternId})`,
    );
    component.selectTile(0);
    mapViewport().dispatchEvent(new WheelEvent('wheel', { deltaY: -100 }));
    vi.advanceTimersByTime(6000);
    fixture.detectChanges();
    expect(HTMLCanvasElement.prototype.toDataURL).toHaveBeenCalledOnce();
    fixture.componentRef.setInput('planet', new PlanetService().getPlanets()[0]);
    fixture.detectChanges();
    expect(HTMLCanvasElement.prototype.toDataURL).toHaveBeenCalledTimes(2);
    expect(terrain.getAttribute('href')).toBe('data:image/png;base64,surface');
  });

  it('extends the terrain beyond hexagons and clips its upper edge to a shallow horizon', () => {
    const background = fixture.nativeElement.querySelector(
      'rect.surface-background',
    ) as SVGRectElement;
    const pattern = fixture.nativeElement.querySelector('pattern') as SVGPatternElement;
    const terrain = fixture.nativeElement.querySelector('.surface-terrain') as SVGImageElement;
    const left = Number(background.getAttribute('x'));
    const top = Number(background.getAttribute('y'));
    const right = left + Number(background.getAttribute('width'));
    const bottom = top + Number(background.getAttribute('height'));
    const corners = component
      .geometry()
      .tiles.flatMap((tile) => tile.points.split(' ').map((point) => point.split(',').map(Number)));
    expect(left).toBeLessThan(Math.min(...corners.map(([x]) => x)));
    expect(top).toBeLessThan(Math.min(...corners.map(([, y]) => y)));
    expect(right).toBeGreaterThan(Math.max(...corners.map(([x]) => x)));
    expect(bottom).toBeGreaterThan(Math.max(...corners.map(([, y]) => y)));
    expect(background.getAttribute('fill')).toBe(`url(#${component.surfacePatternId})`);
    expect(background.getAttribute('pointer-events')).toBe('none');
    expect(background.getAttribute('clip-path')).toBe(`url(#${component.surfacePatternId}-clip)`);
    const clip = fixture.nativeElement.querySelector('clipPath path') as SVGPathElement;
    expect(clip.getAttribute('d')).toBe(component.surfaceOutline());
    const curve = component
      .horizonPath()
      .match(/-?\d+(?:\.\d+)?/g)!
      .map(Number);
    const [startX, startY, controlX, controlY, endX, endY] = curve;
    expect(startX).toBe(left);
    expect(endX).toBe(right);
    expect(controlX).toBeCloseTo((left + right) / 2);
    expect(startY).toBe(endY);
    expect(controlY).toBeLessThan(startY);
    expect((startY + controlY) / 2).toBe(top);
    expect(startY).toBeLessThan(Math.min(...corners.map(([, y]) => y)));
    for (const attribute of ['x', 'y', 'width', 'height']) {
      expect(pattern.getAttribute(attribute)).toBe(background.getAttribute(attribute));
    }
    for (const attribute of ['width', 'height']) {
      expect(terrain.getAttribute(attribute)).toBe(background.getAttribute(attribute));
    }
  });

  it('compresses the ground to 75% height without compressing building sprites', () => {
    const tile = component.geometry().tiles.find((tile) => tile.id === 0)!;
    const corners = tile.points.split(' ').map((point) => point.split(',').map(Number));
    const width = Math.max(...corners.map(([x]) => x)) - Math.min(...corners.map(([x]) => x));
    const height = Math.max(...corners.map(([, y]) => y)) - Math.min(...corners.map(([, y]) => y));
    expect(width).toBeCloseTo(30 * Math.sqrt(3));
    expect(height).toBeCloseTo(60 * 0.75);
    const surface = component.surfaceBounds();
    const unprojectedHeight = surface.height / 0.75;
    const textureScale = Math.min(1.5, 1200 / Math.max(surface.width, unprojectedHeight));
    const canvas = vi.mocked(HTMLCanvasElement.prototype.toDataURL).mock.instances[0];
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Missing terrain canvas');
    expect(canvas.height).toBe(Math.min(1200, Math.ceil(unprojectedHeight * textureScale)));
    component.selectTile(tile.id);
    component.choose(component.game.definition(BuildingType.Base));
    fixture.detectChanges();
    const group = fixture.nativeElement.querySelector(`[data-tile="${tile.id}"]`) as SVGGElement;
    const sprite = group.querySelector('.building-sprite')!;
    expect(Number(sprite.getAttribute('width'))).toBe(50);
    expect(Number(sprite.getAttribute('height'))).toBe(40);
    const spriteTop = Number(sprite.getAttribute('y'));
    expect(spriteTop).toBeGreaterThanOrEqual(Math.min(...corners.map(([, y]) => y)));
    expect(spriteTop + 40).toBeLessThanOrEqual(Math.max(...corners.map(([, y]) => y)));
    expect(Number(sprite.getAttribute('y')) + Number(sprite.getAttribute('height'))).toBe(
      tile.y + 18,
    );
    expect(Number(group.querySelector('.building-shadow')!.getAttribute('cy'))).toBe(tile.y + 18);
  });

  it('renders hexagons back-to-front while preserving their logical tile ids', () => {
    const tiles = component.geometry().tiles;
    const ids = Array.from(
      fixture.nativeElement.querySelectorAll('.hex-tile') as NodeListOf<SVGGElement>,
      (tile) => Number(tile.getAttribute('data-tile')),
    );
    expect([...ids].sort((a, b) => a - b)).toEqual(
      Array.from({ length: component.side() ** 2 }, (_, id) => id),
    );
    const depthOrder = [...tiles].sort((a, b) => a.y - b.y || a.x - b.x);
    expect(ids).toEqual(depthOrder.map((tile) => tile.id));
    const nearest = depthOrder[depthOrder.length - 1];
    const group = fixture.nativeElement.querySelector(`[data-tile="${nearest.id}"]`) as SVGGElement;
    group.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    component.choose(component.game.definition(BuildingType.Base));
    expect(component.selectedTile()).toBe(nearest.id);
    expect(component.colony().buildings[0].tile).toBe(nearest.id);
  });

  it('opens at 150% and zooms toward the cursor without zoom buttons', () => {
    const viewport = mapViewport();
    const svg = fixture.nativeElement.querySelector('.hex-map') as SVGElement;
    expect(Number.parseFloat(svg.style.width)).toBe(component.geometry().width * 1.5);
    expect(fixture.nativeElement.querySelector('.zoom-controls')).toBeNull();
    const event = new WheelEvent('wheel', {
      deltaY: -100,
      clientX: 400,
      clientY: 310,
      bubbles: true,
      cancelable: true,
    });
    viewport.dispatchEvent(event);
    fixture.detectChanges();
    expect(event.defaultPrevented).toBe(true);
    expect(component.zoom()).toBeGreaterThan(1.5);
    expect((130 - component.mapOffset().x) / component.zoom()).toBeCloseTo(130 / 1.5);
    expect((80 - component.mapOffset().y) / component.zoom()).toBeCloseTo(80 / 1.5);
    expect(Number.parseFloat(svg.style.width)).toBe(component.geometry().width * component.zoom());
    for (let step = 0; step < 20; step++)
      viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -1000 }));
    expect(component.zoom()).toBe(3);
    for (let step = 0; step < 20; step++)
      viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: 1000 }));
    const surface = component.surfaceBounds();
    expect(component.zoom()).toBeCloseTo(
      Math.max(0.6, 500 / surface.width, (400 - 24) / surface.height),
    );
  });

  it.each([
    { mode: 0, delta: -16, pixels: 16 },
    { mode: 1, delta: -1, pixels: 16 },
    { mode: 2, delta: -1, pixels: 400 },
  ])('normalizes wheel delta mode $mode', ({ mode, delta, pixels }) => {
    const viewport = mapViewport();
    viewport.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: delta,
        deltaMode: mode,
        clientX: 270,
        clientY: 230,
      }),
    );
    expect(component.zoom()).toBeCloseTo(1.5 * Math.exp(pixels * 0.0015));
    expect(component.mapOffset()).toEqual({ x: 0, y: 0 });
  });

  it('pans without selecting or building, while allowing a short click to build', () => {
    const viewport = mapViewport();
    const tile = fixture.nativeElement.querySelector('[data-tile="0"]') as SVGElement;
    component.choose(component.game.definition(BuildingType.Base));
    pointer(tile, 'pointerdown', 100, 100);
    pointer(viewport, 'pointermove', 140, 120);
    fixture.detectChanges();
    expect(component.panning()).toBe(true);
    expect(component.mapOffset()).toEqual({ x: 40, y: 20 });
    expect(viewport.setPointerCapture).toHaveBeenCalledWith(1);
    pointer(viewport, 'pointerup', 140, 120);
    tile.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(component.selectedTile()).toBeNull();
    expect(component.colony().buildings).toHaveLength(0);
    expect(component.blueprint()).toBe(BuildingType.Base);
    expect(component.panning()).toBe(false);
    expect(viewport.releasePointerCapture).toHaveBeenCalledWith(1);
    pointer(tile, 'pointerdown', 100, 100);
    pointer(viewport, 'pointermove', 103, 100);
    pointer(tile, 'pointerup', 103, 100);
    tile.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(component.selectedTile()).toBe(0);
    expect(component.colony().buildings).toHaveLength(1);
  });

  it('bounds panning, ignores other pointers, and ends a cancelled gesture', () => {
    const viewport = mapViewport();
    pointer(viewport, 'pointerdown', 100, 100);
    pointer(viewport, 'pointermove', 200, 200, { pointerId: 2 });
    expect(component.mapOffset()).toEqual({ x: 0, y: 0 });
    pointer(viewport, 'pointermove', 10000, 10000);
    const offset = component.mapOffset();
    expect(offset.x).toBe((component.surfaceBounds().width * 1.5 - 500) / 2);
    expect(offset.y).toBe((component.surfaceBounds().height * 1.5 - 400) / 2 + 24);
    viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -100 }));
    expect(component.zoom()).toBe(1.5);
    pointer(viewport, 'pointercancel', 10000, 10000);
    pointer(viewport, 'pointermove', 10, 10);
    expect(component.mapOffset()).toEqual(offset);
    expect(component.panning()).toBe(false);
    pointer(viewport, 'pointerdown', 100, 100, { button: 2 });
    pointer(viewport, 'pointermove', 200, 200);
    expect(component.mapOffset()).toEqual(offset);
    fixture.componentRef.setInput('planet', new PlanetService().getPlanets()[0]);
    fixture.detectChanges();
    expect(component.mapOffset()).toEqual({ x: 0, y: 0 });
    expect(component.zoom()).toBe(1.5);
  });

  it('keeps the viewport inside the surface at every pan edge and at minimum zoom', () => {
    const viewport = mapViewport();
    const surface = component.surfaceBounds();
    const expectCovered = () => {
      const zoom = component.zoom();
      const offset = component.mapOffset();
      const left = 250 + offset.x - (surface.width * zoom) / 2;
      const top = 200 + offset.y - (surface.height * zoom) / 2;
      expect(left).toBeLessThanOrEqual(0.000001);
      expect(left + surface.width * zoom).toBeGreaterThanOrEqual(500 - 0.000001);
      expect(top).toBeLessThanOrEqual(24 + 0.000001);
      expect(top + surface.height * zoom).toBeGreaterThanOrEqual(400 - 0.000001);
    };
    for (const [x, y] of [
      [10000, 10000],
      [-10000, -10000],
      [10000, -10000],
      [-10000, 10000],
    ]) {
      pointer(viewport, 'pointerdown', 200, 200);
      pointer(viewport, 'pointermove', x, y);
      pointer(viewport, 'pointerup', x, y);
      expectCovered();
    }
    for (let step = 0; step < 20; step++) {
      viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: 1000, clientX: 21, clientY: 31 }));
      expectCovered();
    }
    expect(component.colony().buildings).toHaveLength(0);
  });

  it('refits on resize and planet changes, even when filling requires more than 300% zoom', () => {
    const viewport = mapViewport();
    vi.mocked(viewport.getBoundingClientRect).mockReturnValue(new DOMRect(0, 0, 2500, 1200));
    resizeViewport();
    const expectFitted = () => {
      const surface = component.surfaceBounds();
      expect(surface.width * component.zoom()).toBeGreaterThanOrEqual(2500);
      expect(surface.height * component.zoom()).toBeGreaterThanOrEqual(1200 - 24);
      const offset = component.mapOffset();
      expect(Math.abs(offset.x)).toBeLessThanOrEqual((surface.width * component.zoom() - 2500) / 2);
    };
    expectFitted();
    expect(component.zoom()).toBeGreaterThan(3);
    viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: 1000 }));
    expectFitted();
    fixture.componentRef.setInput('planet', new PlanetService().getPlanets()[0]);
    fixture.detectChanges();
    expectFitted();
    vi.mocked(viewport.getBoundingClientRect).mockReturnValue(new DOMRect(0, 0, 500, 400));
    resizeViewport();
    viewport.dispatchEvent(new WheelEvent('wheel', { deltaY: -1000 }));
    expect(component.zoom()).toBe(3);
    fixture.destroy();
    expect(disconnectObserver).toHaveBeenCalledOnce();
  });

  it('creates radius-dependent hexagons and displays global and planetary resources', () => {
    expect(fixture.nativeElement.querySelectorAll('.hex-tile')).toHaveLength(81);
    expect(fixture.nativeElement.querySelector('[data-resource="credits"]').textContent).toBe(
      '2000',
    );
    expect(fixture.nativeElement.querySelector('[data-resource="minerals"]').textContent).toBe(
      '240',
    );
    const images = fixture.nativeElement.querySelectorAll(
      '.building-option img',
    ) as NodeListOf<HTMLImageElement>;
    expect(Array.from(images, (image) => image.getAttribute('src'))).toEqual([
      'assets/buildings/MainBase.png',
      'assets/buildings/SolarPower.png',
      'assets/buildings/WaterPurification.png',
      'assets/buildings/MineralExtractionFacility.png',
      'assets/buildings/GasExtractor.png',
      'assets/buildings/ResidentialHabitat.png',
      'assets/buildings/Farm.png',
      'assets/buildings/ScienseLaboratory.png',
      'assets/buildings/shipyard.png',
      'assets/buildings/Spaceport.png',
    ]);
  });

  it('builds through the catalogue and tile, then displays the completed building overview', () => {
    (fixture.nativeElement.querySelector('.build-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (fixture.nativeElement.querySelector('[data-tile="0"]') as SVGElement).dispatchEvent(
      new MouseEvent('click'),
    );
    fixture.detectChanges();
    expect(component.colony().buildings).toHaveLength(1);
    expect(component.remaining(component.inspected()!)).toBe(4);
    expect(component.game.credits()).toBe(1800);
    expect(fixture.nativeElement.querySelector('[data-tile="0"] image').getAttribute('href')).toBe(
      'assets/buildings/MainBase.png',
    );
    expect(fixture.nativeElement.querySelector('.inspector img').getAttribute('src')).toBe(
      'assets/buildings/MainBase.png',
    );
    vi.advanceTimersByTime(4000);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-tile="0"] text').textContent.trim()).toBe(
      'HQ',
    );
    expect(fixture.nativeElement.querySelector('.inspector h3').textContent).toBe('Главная база');
    expect(component.inspected()!.completed).toBe(true);
    expect(component.colony().stocks.population).toBe(5);
  });

  it('displays free power and population capacity instead of per-tick energy production', () => {
    const resource = (name: string) =>
      fixture.nativeElement.querySelector(`[data-resource="${name}"]`).textContent.trim();
    expect(resource('energy')).toBe('0');
    expect(resource('population')).toBe('0 / 0');
    component.game.build(component.planet(), BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.selectTile(0);
    fixture.detectChanges();
    expect(resource('energy')).toBe('10');
    expect(resource('population')).toBe('5 / 5');
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain(
      'Выработка энергии',
    );
    expect(fixture.nativeElement.querySelector('.catalogue').textContent).toContain('+16 энергии');
    expect(fixture.nativeElement.querySelector('.catalogue').textContent).toContain(
      '+20 к лимиту населения',
    );
    component.game.build(component.planet(), BuildingType.Housing, 1);
    component.selectTile(1);
    vi.advanceTimersByTime(6000);
    fixture.detectChanges();
    expect(resource('energy')).toBe('0');
    expect(resource('population')).toBe('5 / 25');
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain(
      'Лимит населения',
    );
    expect(fixture.nativeElement.querySelector('[data-building-toggle]')).toBeNull();
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(resource('population')).toBe('6 / 25');
    expect(resource('energy')).toBe('0');
  });

  it.each([
    { index: 0, power: 25, water: 1, balance: '30' },
    { index: 1, power: 16, water: 12, balance: '23' },
    { index: 2, power: 10, water: 8, balance: '18' },
  ])('shows planet-specific station output for planet $index', ({ index, power, water, balance }) => {
    fixture.componentRef.setInput('planet', new PlanetService().getPlanets()[index]);
    component.game.openPlanet(component.planet());
    fixture.detectChanges();
    const options = fixture.nativeElement.querySelectorAll('.building-option');
    expect(options[1].textContent).toContain(`+${power} энергии`);
    expect(options[2].textContent).toContain(`+${water} / 2 с`);
    component.game.build(component.planet(), BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.game.build(component.planet(), BuildingType.Power, 1);
    component.selectTile(1);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain(`+${power}`);
    vi.advanceTimersByTime(4000);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-resource="energy"]').textContent).toBe(
      balance,
    );
    component.game.build(component.planet(), BuildingType.Water, 2);
    component.selectTile(2);
    vi.advanceTimersByTime(4000);
    const save = component.game.createSave(new Date());
    component.game.restoreSave({
      ...save,
      colonies: save.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, population: 9 },
      })),
    });

    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain(`+${water}`);
    expect(fixture.nativeElement.querySelector('[data-water-balance]').textContent.trim()).toBe(
      `+${water} / цикл`,
    );
  });

  it('previews a station cluster before committing and highlights the actual cluster after completion', () => {
    const planet = component.planet();
    component.game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.game.build(planet, BuildingType.Power, 1);
    vi.advanceTimersByTime(4000);
    component.game.build(planet, BuildingType.Housing, 4);
    vi.advanceTimersByTime(6000);
    const save = component.game.createSave(new Date());
    component.game.restoreSave({
      ...save,
      colonies: save.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, population: 12 },
      })),
    });
    const before = component.colony();
    component.choose(component.game.definition(BuildingType.Power));
    component.selectTile(2);
    fixture.detectChanges();

    expect(component.colony()).toBe(before);
    expect(component.game.createSave(new Date()).nextBuildingId).toBe(save.nextBuildingId);
    const projectedBalance = component.constructionForecast()?.projected.energyUnits;
    expect(fixture.nativeElement.querySelector('[data-energy-forecast]').textContent).toContain('0 → 1,6');
    expect(fixture.nativeElement.querySelectorAll('.power-forecast')).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('.forecast-outline').getAttribute('stroke-dasharray')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.cluster-outline')).toBeNull();
    (fixture.nativeElement.querySelector('[data-confirm-cluster-construction]') as HTMLButtonElement).click();
    vi.advanceTimersByTime(4000);
    fixture.detectChanges();

    expect(component.workforce().energyUnits).toBe(projectedBalance);
    expect(fixture.nativeElement.querySelectorAll('.power-cluster')).toHaveLength(2);
    expect(fixture.nativeElement.querySelectorAll('.power-forecast')).toHaveLength(0);
    component.selectTile(0);
    fixture.detectChanges();
    const outlines = fixture.nativeElement.querySelectorAll('.cluster-outline');
    expect(outlines).toHaveLength(1);
    expect(outlines[0].getAttribute('d').match(/M/g)).toHaveLength(10);
    component.selectTile(2);
    component.toggleBuilding();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.cluster-outline')).toBeNull();
  });

  it('previews extra housing slots, then shows the cluster and the full capacity loss on demolition', () => {
    const planet = component.planet();
    expect(component.game.build(planet, BuildingType.Base, 0)).toBeNull();
    vi.advanceTimersByTime(4000);
    expect(component.game.build(planet, BuildingType.Power, 1)).toBeNull();
    vi.advanceTimersByTime(4000);
    expect(component.game.build(planet, BuildingType.Housing, 3)).toBeNull();
    vi.advanceTimersByTime(6000);

    component.selectTile(4);
    component.choose(component.game.definition(BuildingType.Housing));
    fixture.detectChanges();
    const inspector = () => fixture.nativeElement.querySelector('.inspector');
    expect(inspector().textContent).toContain('25 → 47');
    expect(fixture.nativeElement.querySelectorAll('.power-forecast')).toHaveLength(2);
    (fixture.nativeElement.querySelector('[data-confirm-cluster-construction]') as HTMLButtonElement).click();
    vi.advanceTimersByTime(6000);
    fixture.detectChanges();

    expect(component.colony().stocks.populationCapacity).toBe(47);
    expect(fixture.nativeElement.querySelectorAll('.power-cluster')).toHaveLength(2);
    expect(inspector().textContent).toContain('47 → 25');
    component.requestDemolition();
    fixture.detectChanges();
    expect(inspector().textContent).toContain('Лимит населения уменьшится на 22');
  });

  it('shows colony employment, per-building staffing, and fractional production', () => {
    const planet = component.planet();
    component.game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.game.build(planet, BuildingType.Power, 1);
    vi.advanceTimersByTime(4000);
    component.game.build(planet, BuildingType.Housing, 4);
    vi.advanceTimersByTime(6000);
    component.game.build(planet, BuildingType.Minerals, 2);
    component.game.build(planet, BuildingType.Gas, 3);
    component.selectTile(3);
    fixture.detectChanges();
    const workers = () =>
      fixture.nativeElement.querySelector('[data-building-workers]').textContent.trim();
    const employed = () =>
      fixture.nativeElement.querySelector('[data-employed]').textContent.trim();
    expect(workers()).toBe('0 / 6');
    expect(employed()).toBe('Работает: 5');
    vi.advanceTimersByTime(6000);
    const save = component.game.createSave(new Date());
    component.game.restoreSave({
      ...save,
      colonies: save.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, population: 15 },
      })),
    });
    fixture.detectChanges();
    expect(workers()).toBe('3 / 6');
    expect(employed()).toBe('Работает: 15');
    expect(
      fixture.nativeElement.querySelector('[data-building-efficiency]').textContent.trim(),
    ).toBe('50%');
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain('+2,5');
    const gas = component.colony().stocks.gas;
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(component.colony().stocks.gas).toBe(gas + 2.5);
    expect(fixture.nativeElement.querySelector('[data-resource="gas"]').textContent).toBe(
      component.resourceNumbers.format(gas + 3),
    );
    const mine = component.colony().buildings.find((building) => building.tile === 2)!;
    expect(component.game.demolish(planet, mine.id)).toBeNull();
    fixture.detectChanges();
    expect(workers()).toBe('6 / 6');
    expect(employed()).toBe('Работает: 12');
    expect(
      fixture.nativeElement.querySelector('[data-building-efficiency]').textContent.trim(),
    ).toBe('100%');
  });

  it('changes the colony tax rate from the planet overview and updates satisfaction', () => {
    const planet = component.planet();
    const other = component.game.planets().find((body) => body.id !== planet.id)!;
    component.game.openPlanet(other);
    component.game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    fixture.detectChanges();
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('[data-tax-rate]');
    expect(select.closest('.overview[role="tabpanel"]:not([hidden])')).not.toBeNull();
    expect(Array.from(select.options, (option) => option.textContent?.trim())).toEqual([
      'Низкая · 4,5', 'Обычная · 6', 'Высокая · 7,5',
    ]);
    expect(select.value).toBe(TaxRate.Normal);
    select.value = TaxRate.High;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(component.game.colonies()[other.id].taxRate).toBe(TaxRate.Normal);
    expect(component.game.colonies()[planet.id].taxRate).toBe(TaxRate.High);
    expect(component.satisfaction().contributions.taxes).toBe(-10);
  });

  it('shows the colony satisfaction trend and factor contributions once residents arrive', () => {
    const mood = (): HTMLElement => fixture.nativeElement.querySelector('[data-colony-satisfaction]');
    expect(mood().textContent).toContain('Нет жителей');
    expect(component.game.build(component.planet(), BuildingType.Base, 0)).toBeNull();
    vi.advanceTimersByTime(4000);
    fixture.detectChanges();
    expect(Array.from(mood().querySelectorAll('dd'), (item) => item.textContent?.trim()))
      .toEqual(['50 / 100', 'Растёт', '+10', '+10', '+15', '-15', '0']);
  });

  it('changes worker priority from the inspector and displays the selected building priority', () => {
    const planet = component.planet();
    component.game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.game.build(planet, BuildingType.Minerals, 1);
    component.game.build(planet, BuildingType.Gas, 2);
    vi.advanceTimersByTime(6000);
    component.selectTile(2);
    fixture.detectChanges();
    const priority = (): HTMLSelectElement =>
      fixture.nativeElement.querySelector('[data-worker-priority]');
    const workers = () =>
      fixture.nativeElement.querySelector('[data-building-workers]').textContent.trim();
    expect(priority().value).toBe(WorkerPriority.Normal);
    expect(workers()).toBe('0 / 6');
    priority().value = WorkerPriority.High;
    priority().dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(workers()).toBe('5 / 6');
    component.selectTile(1);
    fixture.detectChanges();
    expect(priority().value).toBe(WorkerPriority.Normal);
    expect(workers()).toBe('0 / 6');
    component.selectTile(2);
    fixture.detectChanges();
    expect(priority().value).toBe(WorkerPriority.High);
    component.game.setManualPaused(true);
    fixture.detectChanges();
    expect(priority().disabled).toBe(true);
  });

  it('switches a completed mine off and on from the inspector without removing it', () => {
    const planet = component.planet();
    component.game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.selectTile(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-building-toggle]')).toBeNull();
    component.game.build(planet, BuildingType.Minerals, 1);
    component.selectTile(1);
    fixture.detectChanges();
    const toggle = () =>
      fixture.nativeElement.querySelector('[data-building-toggle]') as HTMLButtonElement;
    expect(toggle().disabled).toBe(true);
    vi.advanceTimersByTime(6000);
    fixture.detectChanges();
    expect(toggle().disabled).toBe(false);
    toggle().click();
    fixture.detectChanges();
    expect(toggle().textContent).toContain('Включить здание');
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain('Отключено');
    expect(fixture.nativeElement.querySelector('[data-employed]').textContent).toContain(
      'Работает: 0',
    );
    expect(fixture.nativeElement.querySelector('[data-resource="energy"]').textContent).toBe('10');
    const stats = fixture.nativeElement
      .querySelector('.inspector dl')
      .textContent.replace(/\s+/g, '');
    expect(stats).toContain('Занимаемаяэнергия0');
    expect(stats).toContain('Вода/2с0');
    expect(stats).toContain('Производство/2с+0');
    const disabled = component.colony();
    vi.advanceTimersByTime(4000);
    expect(component.colony().stocks).toEqual(disabled.stocks);
    expect(component.colony().buildings).toHaveLength(2);
    toggle().click();
    fixture.detectChanges();
    expect(toggle().textContent).toContain('Отключить здание');
    expect(fixture.nativeElement.querySelector('[data-employed]').textContent).toContain(
      'Работает: 5',
    );
    const mine = component.colony().buildings[1];
    const expected = component.buildingYield(mine);
    vi.advanceTimersByTime(2000);
    expect(component.colony().stocks.minerals).toBeCloseTo(disabled.stocks.minerals + expected);
  });

  it('shows water demand while a staffed mine is stalled and resumes after reallocating workers', () => {
    component.game.build(component.planet(), BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.game.build(component.planet(), BuildingType.Minerals, 1);
    component.game.build(component.planet(), BuildingType.Gas, 2);
    vi.advanceTimersByTime(6000);
    component.selectTile(1);
    fixture.detectChanges();
    const balance = () => fixture.nativeElement.querySelector('[data-water-balance]');
    expect(balance().textContent.trim()).toBe('-1 / цикл');
    expect(balance().classList.contains('water-deficit')).toBe(true);
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain('Вода / 2 с');
    vi.advanceTimersByTime(260000);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-resource="water"]').textContent).toBe('0');
    expect(balance().textContent.trim()).toBe('-1 / цикл');
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain(
      'Недостаточно воды',
    );
    expect(component.water().populationSupplied).toBe(true);
    const gasMine = component
      .colony()
      .buildings.find((building) => building.type === BuildingType.Gas)!;
    expect(component.game.demolish(component.planet(), gasMine.id)).toBeNull();
    const mine = component.colony().buildings.find((building) => building.type === BuildingType.Minerals)!;
    expect(component.game.demolish(component.planet(), mine.id)).toBeNull();
    component.game.build(component.planet(), BuildingType.Water, 4);
    vi.advanceTimersByTime(6000);
    expect(component.game.build(component.planet(), BuildingType.Minerals, 1)).toBeNull();
    vi.advanceTimersByTime(8000);
    fixture.detectChanges();
    expect(balance().textContent.trim()).toBe('+11 / цикл');
    expect(balance().classList.contains('water-deficit')).toBe(false);
    expect(component.colony().stocks.water).toBeGreaterThan(0);
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain('Работает');
    expect(fixture.nativeElement.querySelector('[role="status"]').textContent).not.toContain(
      'население убывает',
    );
  });

  it('renders farm artwork and food colors through surplus, near balance, deficit, and famine', () => {
    const save = component.game.createSave(new Date());
    component.game.restoreSave({
      ...save,
      colonies: save.colonies.map((colony) => ({
        ...colony, stocks: { ...colony.stocks, minerals: 1000 },
      })),
    });
    component.game.build(component.planet(), BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.game.build(component.planet(), BuildingType.Power, 1);
    component.game.build(component.planet(), BuildingType.Water, 2);
    component.game.build(component.planet(), BuildingType.Farm, 3);
    vi.advanceTimersByTime(6000);
    component.game.build(component.planet(), BuildingType.Housing, 6);
    vi.advanceTimersByTime(26000);
    component.selectTile(3);
    fixture.detectChanges();
    const indicator = () => fixture.nativeElement.querySelector('.food');
    const balance = () =>
      fixture.nativeElement.querySelector('[data-food-balance]').textContent.trim();
    expect(indicator().classList.contains('food-surplus')).toBe(true);
    expect(balance()).toBe('+2 / цикл');
    expect(fixture.nativeElement.querySelector('[data-tile="3"] image').getAttribute('href')).toBe(
      'assets/buildings/Farm.png',
    );
    expect(fixture.nativeElement.querySelector('.inspector img').getAttribute('src')).toBe(
      'assets/buildings/Farm.png',
    );
    component.game.build(component.planet(), BuildingType.Power, 5);
    vi.advanceTimersByTime(4000);
    component.game.build(component.planet(), BuildingType.Housing, 7);
    vi.advanceTimersByTime(12000);
    fixture.detectChanges();
    expect(component.colony().stocks.population).toBe(23);
    expect(indicator().classList.contains('food-surplus')).toBe(true);
    expect(balance()).toBe('0 / цикл');
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(indicator().classList.contains('food-balanced')).toBe(true);
    expect(balance()).toBe('0 / цикл');
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(balance()).toBe('0 / цикл');
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(indicator().classList.contains('food-deficit')).toBe(true);
    expect(balance()).toBe('0 / цикл');
    expect(indicator().querySelector('.hunger')).toBeNull();
    vi.advanceTimersByTime(400000);
    fixture.detectChanges();
    expect(component.colony().stocks.population).toBe(25);
    expect(component.colony().stocks.food).toBe(0);
    expect(indicator().classList.contains('food-balanced')).toBe(true);
    expect(indicator().querySelector('.hunger').textContent).toBe('Голод!');
  });

  it('protects the base and confirms or cancels demolition through the inspector', () => {
    component.game.build(component.planet(), BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.selectTile(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.inspector .demolish-button')).toBeNull();
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain('Пища / 2 с');
    component.game.build(component.planet(), BuildingType.Housing, 1);
    component.selectTile(1);
    fixture.detectChanges();
    const demolitionButton = () =>
      fixture.nativeElement.querySelector('.inspector .demolish-button') as HTMLButtonElement;
    expect(demolitionButton().textContent).toContain('Отменить строительство');
    demolitionButton().click();
    fixture.detectChanges();
    const cancel = fixture.nativeElement.querySelector(
      '[aria-label="Подтверждение сноса"] button:last-child',
    ) as HTMLButtonElement;
    cancel.click();
    fixture.detectChanges();
    expect(component.colony().buildings).toHaveLength(2);
    expect(component.demolitionTarget()).toBeNull();
    demolitionButton().click();
    fixture.detectChanges();
    demolitionButton().click();
    fixture.detectChanges();
    expect(component.colony().buildings).toHaveLength(1);
    expect(component.colony().stocks.energy).toBe(10);
    expect(component.blueprint()).toBeNull();
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain(
      'Свободный участок',
    );
    expect(component.message()).toMatchObject({ kind: 'success', code: 'building-demolished' });
    component.game.build(component.planet(), BuildingType.Power, 1);
    component.selectTile(1);
    component.requestDemolition();
    component.selectTile(0);
    component.confirmDemolition();
    expect(component.colony().buildings).toHaveLength(2);
  });

  it('explains why a needed power station cannot be demolished', () => {
    component.game.build(component.planet(), BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.game.build(component.planet(), BuildingType.Power, 1);
    vi.advanceTimersByTime(4000);
    component.game.build(component.planet(), BuildingType.Housing, 2);
    component.game.build(component.planet(), BuildingType.Water, 3);
    component.selectTile(1);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector(
      '.inspector .demolish-button',
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain(
      'Сначала освободите энергию',
    );
    component.requestDemolition();
    expect(component.demolitionTarget()).toBeNull();
    expect(component.message()).toMatchObject({ kind: 'demolition-error', code: 'energy' });
  });

  it('supports drop placement and rejects occupied tiles and unknown drag payloads', () => {
    component.game.build(component.planet(), BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    const drop = (type: string, tile: number) => {
      const event = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { getData: () => type } });
      fixture.nativeElement.querySelector(`[data-tile="${tile}"]`).dispatchEvent(event);
      fixture.detectChanges();
    };
    drop('minerals', 1);
    expect(component.colony().buildings).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('.inspector').textContent).toContain('Добыча минералов / 2 с');
    (fixture.nativeElement.querySelector('[data-confirm-cluster-construction]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.colony().buildings).toHaveLength(2);
    const credits = component.game.credits();
    drop('gas', 1);
    expect(component.message()).toMatchObject({ kind: 'build-error', code: 'occupied' });
    expect(fixture.nativeElement.querySelector('[data-tile="1"] image').getAttribute('href')).toBe(
      'assets/buildings/MineralExtractionFacility.png',
    );
    drop('unknown', 2);
    expect(component.colony().buildings).toHaveLength(2);
    expect(component.game.credits()).toBe(credits);
  });

  it('preserves colonies and global credits when switching planets', () => {
    const first = component.planet();
    component.game.build(first, BuildingType.Base, 0);
    fixture.componentRef.setInput('planet', new PlanetService().getPlanets()[0]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.hex-tile')).toHaveLength(36);
    expect(component.colony().buildings).toHaveLength(0);
    expect(component.colony().stocks.minerals).toBe(240);
    expect(component.game.credits()).toBe(1800);
    fixture.componentRef.setInput('planet', first);
    fixture.detectChanges();
    expect(component.colony().buildings).toHaveLength(1);
    expect(component.colony().stocks.minerals).toBe(180);
  });

  it('does not arm click construction after a cancelled drag', () => {
    component.game.build(component.planet(), BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    fixture.detectChanges();
    const option = fixture.nativeElement.querySelectorAll('.building-option')[1];
    const event = new Event('dragstart', { bubbles: true, cancelable: true });
    const setData = vi.fn();
    Object.defineProperty(event, 'dataTransfer', { value: { setData } });
    option.dispatchEvent(event);
    fixture.detectChanges();
    expect(setData).toHaveBeenCalledWith('text/plain', 'power');
    expect(component.dragging()).toBe('power');
    expect(component.blueprint()).toBeNull();
    option.dispatchEvent(new Event('dragend', { bubbles: true }));
    component.selectTile(1);
    fixture.detectChanges();
    expect(component.dragging()).toBeNull();
    expect(component.colony().buildings).toHaveLength(1);
    expect(component.game.credits()).toBe(1800);
  });

  it('keeps an explicitly chosen blueprint separate from drag state', () => {
    component.game.build(component.planet(), BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    component.choose(component.game.definition(BuildingType.Water));
    const event = {
      preventDefault: vi.fn(),
      dataTransfer: { setData: vi.fn() },
    } as unknown as DragEvent;
    component.dragStart(event, component.game.definition(BuildingType.Power));
    component.dragEnd();
    expect(component.blueprint()).toBe('water');
    component.selectTile(1);
    component.confirmClusterConstruction();
    expect(component.colony().buildings[1].type).toBe('water');
  });

  it('previews boosted water output before building a second station and loses the bonus on removal', () => {
    const planet = component.planet();
    expect(component.game.build(planet, BuildingType.Base, 0)).toBeNull();
    vi.advanceTimersByTime(4000);
    expect(component.game.build(planet, BuildingType.Water, 1)).toBeNull();
    vi.advanceTimersByTime(4000);
    component.selectTile(2);
    component.choose(component.game.definition(BuildingType.Water));
    fixture.detectChanges();

    const inspector = () => fixture.nativeElement.querySelector('.inspector');
    expect(inspector().textContent).toContain('12,5 → 21,3');
    expect(fixture.nativeElement.querySelectorAll('.power-forecast')).toHaveLength(2);
    (fixture.nativeElement.querySelector('[data-confirm-cluster-construction]') as HTMLButtonElement).click();
    vi.advanceTimersByTime(4000);
    fixture.detectChanges();
    expect(component.water().production).toBeCloseTo(21.3);
    expect(fixture.nativeElement.querySelectorAll('.power-cluster')).toHaveLength(2);
    expect(inspector().textContent).toContain('21,3 → 12,5');
  });
});
