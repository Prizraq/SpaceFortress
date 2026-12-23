import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import ru from '../../../../../public/assets/i18n/ru.json';
import en from '../../../../../public/assets/i18n/en.json';
import ja from '../../../../../public/assets/i18n/ja.json';
import { LanguageCode } from '../../../localization/models/enum/language-code';
import { LocalizationService } from '../../../localization/services/localization.service';
import { BuildingType } from '../../../planet/models/enum/building-type';
import { GameSessionService } from '../../services/game-session.service';
import { ColonyAdvisorComponent } from './colony-advisor.component';

function lookup(source: unknown, path: string, params?: Record<string, unknown>): string | undefined {
  const value = path.split('.').reduce<unknown>((current, part) =>
    current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, source);
  if (typeof value !== 'string') return undefined;
  return value.replace(/{{\s*(\w+)\s*}}/g, (_match, key: string) => String(params?.[key] ?? ''));
}

describe('ColonyAdvisorComponent localization', () => {
  let fixture: ComponentFixture<ColonyAdvisorComponent>;
  let activeLanguage: LanguageCode;

  beforeEach(async () => {
    vi.useFakeTimers();
    activeLanguage = LanguageCode.Russian;
    await TestBed.configureTestingModule({
      imports: [ColonyAdvisorComponent],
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
    fixture = TestBed.createComponent(ColonyAdvisorComponent);
    fixture.componentInstance.expanded.set(true);
    const game = TestBed.inject(GameSessionService);
    const planet = game.planets()[1];
    game.setSystemPaused(false);
    game.openPlanet(planet);
    game.build(planet, BuildingType.Base, 0);
    vi.advanceTimersByTime(4000);
    game.build(planet, BuildingType.Farm, 1);
    vi.advanceTimersByTime(6000);
    const save = game.createSave(new Date());
    game.restoreSave({
      ...save,
      colonies: save.colonies.map((colony) => ({
        ...colony,
        stocks: { ...colony.stocks, population: 5, water: 0 },
      })),
      journal: [{
        gameTime: 4000,
        planetId: planet.id,
        kind: 'problem-started',
        issue: { code: 'water-shortage' },
      }],
    });
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('updates an already visible advisor warning and journal entry when the language changes', async () => {
    const warning = () => fixture.nativeElement.querySelector('[data-advisor-warning] strong')?.textContent?.trim();
    expect(warning()).toBe('Ферма #2: работников 5 из 6');
    expect(fixture.nativeElement.querySelector('[data-summary-toggle]')?.textContent).toContain('Сводка');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();
    expect(warning()).toBe('Farm #2: 5 of 6 workers assigned');
    expect(fixture.nativeElement.querySelector('[data-summary-toggle]')?.textContent).toContain('Overview');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    fixture.detectChanges();
    expect(warning()).toBe('農場 #2：6人中5人が配置');
    expect(fixture.nativeElement.querySelector('[data-summary-toggle]')?.textContent).toContain('概要');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Russian);
    fixture.detectChanges();
    expect(warning()).toBe('Ферма #2: работников 5 из 6');

    fixture.componentInstance.activeTab.set('journal');
    fixture.detectChanges();
    const journal = () => fixture.nativeElement.querySelector('[data-journal-planet] p')?.textContent?.trim();
    expect(journal()).toContain('Появилась проблема — нехватка воды для жителей');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();
    expect(journal()).toContain('Problem started — insufficient water for residents');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    fixture.detectChanges();
    expect(journal()).toContain('問題発生 — 住民向けの水が不足');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Russian);
    fixture.detectChanges();

    expect(journal()).toContain('Появилась проблема — нехватка воды для жителей');
  });
});
