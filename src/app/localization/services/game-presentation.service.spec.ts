import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProducedResource } from '../../planet/models/enum/produced-resource';
import type { Planet } from '../../shared/models/interface/planet';
import { LocalizationService } from './localization.service';
import { GamePresentationService } from './game-presentation.service';
import type { ColonyProblem } from '../../planet/models/interface/colony-problem';
import type { JournalEntry } from '../../game-session/models/interface/journal-entry';
import { BuildingType } from '../../planet/models/enum/building-type';
import type { ColonyIssue } from '../../game-session/models/interface/colony-issue';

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

  it('keeps advisor, journal and financial warning keys and interpolation parameters aligned', async () => {
    const locales = await Promise.all(['ru', 'en', 'ja'].map(async (locale) =>
      (await import(`../../../../public/assets/i18n/${locale}.json`)).default.game));
    const namespaces = [
      'advisor.ui', 'advisor.tabs', 'advisor.trends', 'advisor.deposits', 'advisor.warnings', 'advisor.actions',
      'journal.entries', 'journal.issues', 'messages.financialWarnings',
    ];
    const flatten = (value: unknown, prefix = ''): Record<string, string> => {
      if (typeof value === 'string') return { [prefix]: value };
      if (!value || typeof value !== 'object') return {};
      return Object.entries(value).flatMap(([key, child]) => Object.entries(flatten(child, prefix ? `${prefix}.${key}` : key)))
        .reduce<Record<string, string>>((result, [key, text]) => ({ ...result, [key]: text }), {});
    };
    for (const namespace of namespaces) {
      const path = namespace.split('.');
      const values = locales.map((locale) => path.reduce<unknown>((value, key) =>
        value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined, locale));
      const entries = values.map((value) => flatten(value));
      expect(Object.keys(entries[1]).sort()).toEqual(Object.keys(entries[0]).sort());
      expect(Object.keys(entries[2]).sort()).toEqual(Object.keys(entries[0]).sort());
      const interpolation = (text: string) => [...text.matchAll(/{{\s*(\w+)\s*}}/g)].map((match) => match[1]).sort();
      for (const key of Object.keys(entries[0])) {
        expect(interpolation(entries[1][key])).toEqual(interpolation(entries[0][key]));
        expect(interpolation(entries[2][key])).toEqual(interpolation(entries[0][key]));
        expect(entries[1][key]).not.toMatch(/[А-Яа-яЁё]/);
        expect(entries[2][key]).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
  });
});
