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
import { BuildingStatus } from '../../../planet/models/enum/building-status';
import { SpaceshipType } from '../../models/enum/spaceship-type';
import { ShipyardSummaryComponent } from './shipyard-summary.component';

function lookup(source: unknown, path: string, params?: Record<string, unknown>): string | undefined {
  const value = path.split('.').reduce<unknown>((current, part) =>
    current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, source);
  return typeof value === 'string'
    ? value.replace(/{{\s*(\w+)\s*}}/g, (_match, key: string) => String(params?.[key] ?? `{{${key}}}`))
    : undefined;
}

describe('ShipyardSummaryComponent', () => {
  let fixture: ComponentFixture<ShipyardSummaryComponent>;
  let activeLanguage: LanguageCode;
  let shipyardFacilities: WritableSignal<Array<{ id: number; status: BuildingStatus; efficiency: number; neighbors: number[] }>>;
  let coloniesData: WritableSignal<Record<string, { planet: { id: string; name: string } }>>;
  let spaceshipData: WritableSignal<{ nextId: number; ships: unknown[]; projects: Array<Record<string, unknown>> }>;

  beforeEach(async () => {
    activeLanguage = LanguageCode.Russian;
    shipyardFacilities = signal([]);
    coloniesData = signal({});
    spaceshipData = signal({ nextId: 1, ships: [], projects: [] });
    const game = {
      shipyards: () => shipyardFacilities(),
      colonies: () => coloniesData(),
      spaceships: () => spaceshipData(),
      paused: () => false,
    };
    await TestBed.configureTestingModule({
      imports: [ShipyardSummaryComponent],
      providers: [
        { provide: GameSessionService, useValue: game },
        {
          provide: TranslateService,
          useValue: {
            addLangs: vi.fn(),
            use: vi.fn((language: LanguageCode) => { activeLanguage = language; return of({}); }),
            instant: vi.fn((key: string, params?: Record<string, unknown>) => lookup(
              activeLanguage === LanguageCode.Russian ? ru : activeLanguage === LanguageCode.English ? en : ja, key,
              params,
            ) ?? key),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ShipyardSummaryComponent);
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('updates the existing summary text through RU, EN and JA', async () => {
    const root = fixture.nativeElement as HTMLElement;
    const title = root.querySelector('h2');
    const empty = root.querySelector('p');
    const button = root.querySelector('button');
    expect(title?.textContent).toBe('Корабли и производство');
    expect(empty?.textContent?.trim()).toBe('Построенных кораблей и активного производства пока нет.');

    for (const [language, expectedTitle, expectedEmpty, expectedButton] of [
      [LanguageCode.English, 'Ships and Production', 'No completed ships or active production yet.', 'Build a ship'],
      [LanguageCode.Japanese, '宇宙船と生産', '完成した宇宙船も進行中の生産もありません。', '宇宙船を建造'],
      [LanguageCode.Russian, 'Корабли и производство', 'Построенных кораблей и активного производства пока нет.', 'Построить корабль'],
    ] as const) {
      await TestBed.inject(LocalizationService).switchLanguage(language);
      fixture.detectChanges();
      expect(root.querySelector('h2')).toBe(title);
      expect(root.querySelector('p')).toBe(empty);
      expect(root.querySelector('button')).toBe(button);
      expect(title?.textContent).toBe(expectedTitle);
      expect(empty?.textContent?.trim()).toBe(expectedEmpty);
      expect(button?.textContent?.trim()).toBe(expectedButton);
    }
  });

  it('translates a paused shipyard status on the existing project through RU, EN and JA', async () => {
    shipyardFacilities.set([{ id: 41, status: BuildingStatus.NoWorkers, efficiency: 0, neighbors: [] }]);
    coloniesData.set({ terra: { planet: { id: 'terra', name: 'Terra' } } });
    spaceshipData.update((state) => ({ ...state, projects: [{
      id: 3, type: SpaceshipType.Colony, colonyId: 'terra', shipyardId: 41,
      startedAt: 0, progress: 0, paid: { credits: 0, minerals: 0, water: 0, gas: 0 },
    }] }));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const status = root.querySelector('.project-status span');
    const project = root.querySelector('[data-ship-project="3"]');
    expect(status?.textContent).toContain('Нет работников');
    expect(fixture.componentInstance.groups()[0].projects[0].status).toBe(BuildingStatus.NoWorkers);

    for (const [language, expected] of [
      [LanguageCode.English, 'No workers'],
      [LanguageCode.Japanese, '作業員なし'],
      [LanguageCode.Russian, 'Нет работников'],
    ] as const) {
      await TestBed.inject(LocalizationService).switchLanguage(language);
      fixture.detectChanges();
      expect(root.querySelector('[data-ship-project="3"]')).toBe(project);
      expect(status?.textContent).toContain(expected);
      expect(fixture.componentInstance.groups()[0].projects[0].status).toBe(BuildingStatus.NoWorkers);
    }
  });
});
