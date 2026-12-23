import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BuildingType } from '../../../planet/models/enum/building-type';
import { GameSessionService } from '../../services/game-session.service';
import { FinancialWarningsComponent } from './financial-warnings.component';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import ru from '../../../../../public/assets/i18n/ru.json';
import en from '../../../../../public/assets/i18n/en.json';
import ja from '../../../../../public/assets/i18n/ja.json';
import { LanguageCode } from '../../../localization/models/enum/language-code';
import { LocalizationService } from '../../../localization/services/localization.service';

function lookup(source: unknown, path: string, params?: Record<string, unknown>): string | undefined {
  const value = path.split('.').reduce<unknown>((current, part) =>
    current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, source);
  if (typeof value !== 'string') return undefined;
  return value.replace(/{{\s*(\w+)\s*}}/g, (_match, key: string) => String(params?.[key] ?? ''));
}

describe('FinancialWarningsComponent', () => {
  let fixture: ComponentFixture<FinancialWarningsComponent>;
  let game: GameSessionService;
  let activeLanguage: LanguageCode;

  beforeEach(async () => {
    vi.useFakeTimers();
    activeLanguage = LanguageCode.Russian;
    await TestBed.configureTestingModule({
      imports: [FinancialWarningsComponent],
      providers: [{
        provide: TranslateService,
        useValue: {
          addLangs: vi.fn(),
          use: vi.fn((language: LanguageCode) => { activeLanguage = language; return of({}); }),
          instant: vi.fn((key: string, params?: Record<string, unknown>) =>
            lookup(activeLanguage === LanguageCode.Russian ? ru : activeLanguage === LanguageCode.English ? en : ja, key, params) ?? key),
        },
      }],
    }).compileComponents();
    fixture = TestBed.createComponent(FinancialWarningsComponent);
    game = TestBed.inject(GameSessionService);
    game.setSystemPaused(false);
    fixture.detectChanges();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });
  const prepare = (credits: number) => {
    const planet = game.planets()[1];
    game.openPlanet(planet);
    game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    game.build(planet, BuildingType.Minerals, 1);
    game.build(planet, BuildingType.Gas, 2);
    vi.advanceTimersByTime(6000);
    const save = game.createSave(new Date());
    game.restoreSave({
      ...save,
      credits,
      creditRemainder: 0,
      colonies: save.colonies.map((colony) => ({
        ...colony,
        stocks: { ...colony.stocks, population: 1 },
      })),
    });
    fixture.detectChanges();
    return planet;
  };
  const notification = () =>
    fixture.nativeElement.querySelector('[data-financial-notification]')?.textContent;

  it('announces a deficit once, without restarting its lifetime on repeated production steps', () => {
    const planet = prepare(10);
    expect(notification()).toContain('Отрицательный регулярный баланс');
    vi.advanceTimersByTime(4000);
    fixture.detectChanges();
    expect(game.finances().balance).toBeLessThan(0);
    expect(notification()).toBeUndefined();
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(notification()).toBeUndefined();
    game.toggleBuilding(planet, 2);
    game.toggleBuilding(planet, 3);
    fixture.detectChanges();
    expect(notification()).toContain('Финансовая проблема устранена');
    fixture.nativeElement.querySelector('button').click();
    fixture.detectChanges();
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(notification()).toBeUndefined();
  });

  it('announces new financial shutdowns and distinguishes a resolved deficit from still-disabled buildings', () => {
    const planet = prepare(0);
    vi.advanceTimersByTime(2000);
    fixture.detectChanges();
    expect(notification()).toContain('отключено зданий — 2');
    expect(notification()).toContain('баланс устранён');
    expect(notification()).not.toContain('Финансовая проблема устранена');
    fixture.componentInstance.dismiss();
    vi.advanceTimersByTime(6000);
    fixture.detectChanges();
    expect(notification()).toBeUndefined();
    const save = game.createSave(new Date());
    game.restoreSave({ ...save, credits: 100 });
    fixture.detectChanges();
    expect(notification()).toBeUndefined();
    expect(game.colonies()[planet.id].buildings[1].enabled).toBe(false);
    game.toggleBuilding(planet, 2);
    game.toggleBuilding(planet, 3);
    fixture.detectChanges();
    expect(notification()).toContain('Финансовая проблема устранена');
  });

  it('clears notifications and their lifetime when starting a new game', () => {
    prepare(10);
    expect(notification()).toBeDefined();
    game.resetSession();
    fixture.detectChanges();
    expect(notification()).toBeUndefined();
    vi.advanceTimersByTime(4000);
    fixture.detectChanges();
    expect(notification()).toBeUndefined();
  });

  it('updates a visible financial notification after switching language without changing its structured result', async () => {
    prepare(10);
    fixture.detectChanges();
    const result = fixture.componentInstance.message();
    expect(notification()).toContain('Отрицательный регулярный баланс');
    expect(result).toEqual([{ code: 'deficit-started' }]);

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();

    expect(notification()).toContain('The regular balance is negative');
    expect(fixture.componentInstance.message()).toEqual(result);

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    fixture.detectChanges();
    expect(notification()).toContain('定期収支が赤字です');
    expect(fixture.componentInstance.message()).toEqual(result);

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Russian);
    fixture.detectChanges();
    expect(notification()).toContain('Отрицательный регулярный баланс');
    expect(fixture.componentInstance.message()).toEqual(result);
  });
});
