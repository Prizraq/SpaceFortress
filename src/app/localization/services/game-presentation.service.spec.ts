import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProducedResource } from '../../planet/models/enum/produced-resource';
import type { Planet } from '../../shared/models/interface/planet';
import { LocalizationService } from './localization.service';
import { GamePresentationService } from './game-presentation.service';
import type { ColonyProblem } from '../../planet/models/interface/colony-problem';
import type { JournalEntry } from '../../game-session/models/interface/journal-entry';
import { BuildingType } from '../../planet/models/enum/building-type';
import type { ColonyIssue } from '../../game-session/models/interface/colony-issue';
import { BuildError } from '../../planet/models/enum/build-error';
import { BuildingStatus } from '../../planet/models/enum/building-status';
import { BuildingOperationError } from '../../planet/models/enum/building-operation-error';
import { DemolitionError } from '../../planet/models/enum/demolition-error';
import { WorkerPriority } from '../../planet/models/enum/worker-priority';
import type { ResearchProblem, ShipyardProblem, ColonizationProblem, RecallFlightProblem, TradeProblem, TradeRouteProblem } from '../../game-session/models/interface/operation-problems';
import type { FinancialWarningMessage } from '../../game-session/models/interface/financial-warning-message';
import type { AdvisorRecommendation } from '../../game-session/models/interface/colony-advisor-presentation';
import ru from '../../../../public/assets/i18n/ru.json';
import en from '../../../../public/assets/i18n/en.json';
import ja from '../../../../public/assets/i18n/ja.json';
import { LanguageCode } from '../models/enum/language-code';

function lookup(source: unknown, path: string, params?: Record<string, unknown>): string | undefined {
  const value = path.split('.').reduce<unknown>((current, part) =>
    current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, source);
  if (typeof value !== 'string') return undefined;
  return value.replace(/{{\s*(\w+)\s*}}/g, (_match, key: string) => String(params?.[key] ?? ''));
}

@Component({
  standalone: true,
  template: `
    <p data-build>{{ presentation.buildError(buildError) }}</p>
    <p data-status>{{ presentation.buildingStatus(status) }}</p>
    <p data-priority>{{ presentation.workerPriority(priority) }}</p>
    <p data-demolition>{{ presentation.demolitionError(demolition) }}</p>
    <p data-building-operation>{{ presentation.buildingOperationError(buildingOperation) }}</p>
    <p data-tax>{{ presentation.taxError('paused') }}</p>
    <p data-success>{{ presentation.gameMessage('construction-started') }}</p>
    <p data-research>{{ presentation.researchProblem(research) }}</p>
    <p data-shipyard>{{ presentation.shipyardProblem(shipyard) }}</p>
    <p data-colonization>{{ presentation.colonizationProblem(colonization) }}</p>
    <p data-flight>{{ presentation.recallFlightProblem(flight) }}</p>
    <p data-trade>{{ presentation.tradeProblem(trade) }}</p>
    <p data-route>{{ presentation.tradeRouteProblem(route) }}</p>
    <p data-wait>{{ presentation.tradeRouteWaitReason(wait) }}</p>
    <p data-advisor>{{ presentation.advisorWarningTitle(advisor) }}</p>
    <p data-recommendation>{{ presentation.advisorRecommendation(recommendation) }}</p>
    <p data-journal>{{ presentation.journalEntry(journal) }}</p>
    <p data-finance>{{ presentation.financialWarning(finance) }}</p>
    <p data-map>{{ presentation.mapLoadError() }}</p>
  `,
})
class StageFourPresentationHarness {
  readonly presentation = inject(GamePresentationService);
  readonly buildError = BuildError.Occupied;
  readonly status = BuildingStatus.Working;
  readonly priority = WorkerPriority.High;
  readonly demolition = DemolitionError.BaseProtected;
  readonly buildingOperation = BuildingOperationError.Paused;
  readonly research: ResearchProblem = { code: 'paused' };
  readonly shipyard: ShipyardProblem = { code: 'research-required', researchId: 'cargo-ship' };
  readonly colonization: ColonizationProblem = { code: 'launch-gas-insufficient', cost: 60 };
  readonly flight: RecallFlightProblem = { code: 'already-recalling' };
  readonly trade: TradeProblem = { code: 'launch-gas-insufficient', requiredGas: 35 };
  readonly route: TradeRouteProblem = { code: 'over-capacity', capacity: 120 };
  readonly wait = 'waiting-resources' as const;
  readonly advisor: ColonyProblem = { kind: 'understaffed', buildingId: 2, buildingType: BuildingType.Farm, assigned: 5, required: 6 };
  readonly recommendation: AdvisorRecommendation = { code: 'rebalance-workers' };
  readonly journal: JournalEntry = {
    gameTime: 1000, planetId: 'terra-3', kind: 'problem-started', issue: { code: 'water-shortage' },
  };
  readonly finance: FinancialWarningMessage = { code: 'buildings-disabled', count: 2 };
}

describe('Stage 4 presentation language regression', () => {
  let activeLanguage: LanguageCode;

  beforeEach(() => {
    activeLanguage = LanguageCode.Russian;
    TestBed.configureTestingModule({
      imports: [StageFourPresentationHarness],
      providers: [{
        provide: TranslateService,
        useValue: {
          addLangs: vi.fn(),
          use: vi.fn((language: LanguageCode) => { activeLanguage = language; return of({}); }),
          instant: vi.fn((key: string, params?: Record<string, unknown>) => {
            const catalog = activeLanguage === LanguageCode.Russian ? ru :
              activeLanguage === LanguageCode.English ? en : ja;
            return lookup(catalog, key, params) ?? key;
          }),
        },
      }],
    });
  });

  it('updates already rendered stage 4 errors, statuses, warnings, journal and notifications across RU/EN/JA', async () => {
    const fixture = TestBed.createComponent(StageFourPresentationHarness);
    fixture.detectChanges();
    const output = () => [...fixture.nativeElement.querySelectorAll('p')]
      .map((element: Element) => element.textContent?.trim());
    const rendered = [
      'Участок уже занят', 'Работает', 'Высокий', 'Главную базу нельзя снести',
      'Игра на паузе: изменение зданий недоступно', 'Игра на паузе: изменение налога недоступно', 'Строительство начато',
      'Игра на паузе: исследования недоступны',
      'Сначала изучите технологию производства этого корабля', 'Недостаточно газа для старта: требуется 60.',
      'Корабль уже отозван.', 'Для груза и запуска требуется 35 газа.',
      'Груз участка превышает грузоподъёмность: 120.', 'Корабль ожидает пополнения ресурсов.',
      '#2: работников 5 из 6', 'Измените приоритеты зданий, чтобы перераспределить работников.',
      'Появилась проблема — нехватка воды для жителей',
      'Недостаточно кредитов: отключено зданий — 2. Включение только вручную.',
      'Не удалось загрузить карту. Перезагрузите страницу.',
    ];
    const expectedByLanguage: Record<LanguageCode, string[]> = {
      [LanguageCode.Russian]: rendered,
      [LanguageCode.English]: [
        'Tile is already occupied', 'Working', 'High', 'The main base cannot be demolished',
        'The game is paused; building changes are unavailable', 'The game is paused; tax changes are unavailable', 'Construction started',
        'The game is paused; research is unavailable',
        'Research the technology required to build this ship first', 'Insufficient launch gas: 60 required.',
        'The ship is already returning.', 'The cargo and launch require 35 gas.',
        'The leg cargo exceeds the ship capacity of 120.', 'The ship is waiting for resources to be replenished.',
        '#2: 5 of 6 workers assigned', 'Adjust building priorities to reassign workers.',
        'Problem started — insufficient water for residents',
        'Insufficient credits: 2 buildings disabled. They can only be enabled manually.',
        'Could not load the map. Reload the page.',
      ],
      [LanguageCode.Japanese]: [
        '区画はすでに使用中です', '稼働中', '高', '本部基地は解体できません',
        'ゲームが一時停止中のため建物操作はできません', 'ゲームが一時停止中のため税率を変更できません', '建設を開始しました',
        'ゲームが一時停止中のため研究を開始できません',
        '先にこの船の建造に必要な技術を研究してください', '打ち上げ用ガスが不足しています。必要量：60。',
        '船はすでに帰還中です。', '貨物の輸送と打ち上げには35ガスが必要です。',
        '区間の貨物が船の容量120を超えています。', '資源の補充を待っています。',
        '#2：6人中5人が配置', '施設の優先度を調整して作業員を再配置してください。',
        '問題発生 — 住民向けの水が不足',
        'クレジット不足により2件の施設が停止しました。再稼働は手動で行ってください。',
        'マップを読み込めませんでした。ページを再読み込みしてください。',
      ],
    };
    expect(output()).toEqual(rendered);
    const state = [fixture.componentInstance.research, fixture.componentInstance.shipyard,
      fixture.componentInstance.colonization, fixture.componentInstance.flight, fixture.componentInstance.trade,
      fixture.componentInstance.route, fixture.componentInstance.advisor, fixture.componentInstance.journal,
      fixture.componentInstance.finance];

    for (const language of [LanguageCode.English, LanguageCode.Japanese, LanguageCode.Russian]) {
      await TestBed.inject(LocalizationService).switchLanguage(language);
      fixture.detectChanges();
      expect(output()).toEqual(expectedByLanguage[language]);
      expect([fixture.componentInstance.research, fixture.componentInstance.shipyard,
        fixture.componentInstance.colonization, fixture.componentInstance.flight, fixture.componentInstance.trade,
        fixture.componentInstance.route, fixture.componentInstance.advisor, fixture.componentInstance.journal,
        fixture.componentInstance.finance]).toEqual(state);
    }
  });
});

describe('GamePresentationService', () => {
  const translations: Record<string, string> = {
    'game.resources.minerals.name': 'Minerals', 'game.resources.water.name': 'Water',
    'game.resources.gas.name': 'Gas', 'game.resources.energy.name': 'Energy',
    'game.resources.food.name': 'Food', 'game.planets.terra-3.name': 'Terra-3',
    'game.errors.trade.launch-gas-insufficient': 'Trade needs {{requiredGas}} gas.',
    'game.errors.tradeRoute.over-capacity': 'Route capacity is {{capacity}}.',
    'game.errors.tradeRoute.wait.waiting-resources': 'Waiting for resources.',
  };
  beforeEach(() => TestBed.configureTestingModule({ providers: [{
    provide: LocalizationService,
    useValue: {
      translate: vi.fn((key: string, params?: Record<string, unknown>) =>
        (translations[key] ?? key).replace(/{{\s*(\w+)\s*}}/g, (_match, name: string) => String(params?.[name] ?? ''))),
    },
  }] }));

  it('looks up every resource name by stable resource identifier', () => {
    const service = TestBed.inject(GamePresentationService);
    expect(Object.values(ProducedResource).map((resource) => service.resourceName(resource)))
      .toEqual(['Minerals', 'Water', 'Gas', 'Energy', 'Food']);
  });

  it('localizes standard planet names and preserves custom overrides', () => {
    const service = TestBed.inject(GamePresentationService);
    const planet = { id: 'terra-3', name: 'Терра-3', radius: 1, distanceFromSun: 1,
      orbitalPeriod: 1, mass: 1, gravity: 1, athmosphere: true,
      resourses: { water: 1, minerals: 1, gas: 1 } } satisfies Planet;
    expect(service.planetName(planet)).toBe('Terra-3');
    expect(service.planetName({ ...planet, name: 'Custom', nameOverride: 'Custom' })).toBe('Custom');
  });

  it('maps typed trade and route errors with parameters and wait reasons', () => {
    const service = TestBed.inject(GamePresentationService);
    expect(service.tradeProblem({ code: 'launch-gas-insufficient', requiredGas: 35 }))
      .toBe('Trade needs 35 gas.');
    expect(service.tradeRouteProblem({ code: 'over-capacity', capacity: 120 }))
      .toBe('Route capacity is 120.');
    expect(service.tradeRouteWaitReason('waiting-resources')).toBe('Waiting for resources.');
  });

  it('maps all advisor warning variants to translation paths and parameters', () => {
    const translate = vi.mocked(TestBed.inject(LocalizationService).translate);
    const service = TestBed.inject(GamePresentationService);
    const buildingName = 'Farm';
    const warnings: ColonyProblem[] = [
      { kind: 'supply-shortage', resource: 'water' },
      { kind: 'supply-risk', resource: 'food', forecast: { stock: 2, balance: -1, seconds: 4 } },
      { kind: 'understaffed', buildingId: 7, buildingType: BuildingType.Farm, assigned: 2, required: 4 },
      { kind: 'disabled', buildingId: 7, buildingType: BuildingType.Farm, financial: true },
      { kind: 'disabled', buildingId: 7, buildingType: BuildingType.Farm, financial: false },
      { kind: 'no-energy', buildingId: 7, buildingType: BuildingType.Farm },
      { kind: 'deposit-depleted', resource: 'minerals' },
      { kind: 'deposit-risk', resource: 'gas', forecast: { stock: 2, balance: -1, seconds: 4 } },
      { kind: 'negative-finances' },
      { kind: 'bootstrap-blocked', resource: 'minerals' },
      { kind: 'bootstrap-blocked', resource: 'water' },
    ];
    warnings.forEach((warning) => service.advisorWarningTitle(warning, buildingName));
    const keys = translate.mock.calls.map(([key]) => key);
    expect(keys).toEqual([
      'game.resources.water.name', 'game.advisor.warnings.supply-shortage',
      'game.resources.food.name', 'game.advisor.warnings.supply-risk',
      'game.advisor.warnings.understaffed', 'game.advisor.warnings.building-disabled-financial',
      'game.advisor.warnings.building-disabled-manual', 'game.advisor.warnings.no-energy',
      'game.advisor.deposits.minerals', 'game.advisor.warnings.deposit-depleted',
      'game.advisor.deposits.gas', 'game.advisor.warnings.deposit-risk',
      'game.advisor.warnings.negative-finances', 'game.advisor.warnings.bootstrap-minerals',
      'game.advisor.warnings.bootstrap-water',
    ]);
    expect(translate.mock.calls.find(([key]) => key.endsWith('.understaffed'))?.[1])
      .toEqual({ building: 'Farm #7', assigned: 2, required: 4 });
    expect(translate.mock.calls.find(([key]) => key.endsWith('.supply-shortage'))?.[1])
      .toEqual({ resource: 'Water' });
  });

  it('maps every journal issue code and all journal entry variants', () => {
    const translate = vi.mocked(TestBed.inject(LocalizationService).translate);
    const service = TestBed.inject(GamePresentationService);
    const issueCodes: ColonyIssue['code'][] = [
      'water-shortage', 'food-shortage', 'water-risk', 'food-risk', 'minerals-depleted', 'gas-depleted',
      'minerals-risk', 'gas-risk', 'negative-finances', 'minerals-blocked', 'water-blocked',
      'understaffed', 'no-energy', 'disabled', 'financially-disabled',
    ];
    for (const code of issueCodes) service.journalIssue({ code } as ColonyIssue, 'Farm #7');
    const mappedIssueKeys = translate.mock.calls.map(([key]) => key);
    const base = { gameTime: 1000, planetId: 'terra-3', buildingId: 7, buildingType: BuildingType.Farm };
    const entries: JournalEntry[] = [
      { ...base, kind: 'construction-completed' }, { ...base, kind: 'financial-shutdown' },
      { gameTime: 1000, planetId: 'terra-3', kind: 'problem-started', issue: { code: 'understaffed', buildingId: 7, buildingType: BuildingType.Farm } },
      { gameTime: 1000, planetId: 'terra-3', kind: 'problem-resolved', issue: { code: 'water-shortage' } },
    ];
    entries.forEach((entry) => service.journalEntry(entry, 'Farm #7'));
    expect(mappedIssueKeys).toEqual(issueCodes.map((code) => `game.journal.issues.${code}`));
    expect(translate.mock.calls.filter(([key]) => key.startsWith('game.journal.entries.')).map(([key]) => key))
      .toEqual(['game.journal.entries.construction-completed', 'game.journal.entries.financial-shutdown',
        'game.journal.entries.problem-started', 'game.journal.entries.problem-resolved']);
  });

  it('maps financial notification codes with the disabled building count', () => {
    const translate = vi.mocked(TestBed.inject(LocalizationService).translate);
    const service = TestBed.inject(GamePresentationService);
    for (const message of [
      { code: 'deficit-started' }, { code: 'buildings-disabled', count: 3 },
      { code: 'recovery-complete' }, { code: 'deficit-resolved-buildings-still-disabled' },
    ] as const) service.financialWarning(message);
    expect(translate.mock.calls.map(([key]) => key)).toEqual([
      'game.messages.financialWarnings.deficit-started', 'game.messages.financialWarnings.buildings-disabled',
      'game.messages.financialWarnings.recovery-complete',
      'game.messages.financialWarnings.deficit-resolved-buildings-still-disabled',
    ]);
    expect(translate.mock.calls[1][1]).toEqual({ count: 3 });
  });
});

// Catalogs must expose identical entity/field shapes in every supported locale.
describe('catalog translation key completeness', () => {
  it('keeps all five catalog groups structurally aligned across locales', async () => {
    const localeFiles = await Promise.all(['ru', 'en', 'ja'].map(async (locale) => {
      const module = await import(`../../../../public/assets/i18n/${locale}.json`);
      return module.default.game;
    }));
    for (const group of ['buildings', 'research', 'spaceships', 'planets', 'resources'] as const) {
      expect(Object.keys(localeFiles[1][group]).sort()).toEqual(Object.keys(localeFiles[0][group]).sort());
      expect(Object.keys(localeFiles[2][group]).sort()).toEqual(Object.keys(localeFiles[0][group]).sort());
      for (const id of Object.keys(localeFiles[0][group])) {
        expect(Object.keys(localeFiles[1][group][id as keyof typeof localeFiles[1][typeof group]]).sort())
          .toEqual(Object.keys(localeFiles[0][group][id as keyof typeof localeFiles[0][typeof group]]).sort());
        expect(Object.keys(localeFiles[2][group][id as keyof typeof localeFiles[2][typeof group]]).sort())
          .toEqual(Object.keys(localeFiles[0][group][id as keyof typeof localeFiles[0][typeof group]]).sort());
      }
    }
  });

  it('keeps every game namespace complete and aligned across all locales', async () => {
    const locales = await Promise.all(['ru', 'en', 'ja'].map(async (locale) =>
      (await import(`../../../../public/assets/i18n/${locale}.json`)).default.game));
    const flatten = (value: unknown, prefix = ''): Record<string, string> => {
      if (typeof value === 'string') return { [prefix]: value };
      if (!value || typeof value !== 'object') return {};
      return Object.entries(value).flatMap(([key, child]) => Object.entries(flatten(child, prefix ? `${prefix}.${key}` : key)))
        .reduce<Record<string, string>>((result, [key, text]) => ({ ...result, [key]: text }), {});
    };
    const entries = locales.map((locale) => flatten(locale));
    expect(Object.keys(entries[1]).sort()).toEqual(Object.keys(entries[0]).sort());
    expect(Object.keys(entries[2]).sort()).toEqual(Object.keys(entries[0]).sort());
    const interpolation = (text: string) => [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map((match) => match[1]).sort();
    for (const key of Object.keys(entries[0])) {
      expect(entries[0][key].trim()).not.toBe('');
      expect(entries[1][key].trim()).not.toBe('');
      expect(entries[2][key].trim()).not.toBe('');
      expect(interpolation(entries[1][key])).toEqual(interpolation(entries[0][key]));
      expect(interpolation(entries[2][key])).toEqual(interpolation(entries[0][key]));
      expect(entries[1][key]).not.toMatch(/[А-Яа-яЁё]/);
      expect(entries[2][key]).not.toMatch(/[А-Яа-яЁё]/);
    }
  });
});
