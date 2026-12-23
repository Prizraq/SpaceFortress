import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProducedResource } from '../../planet/models/enum/produced-resource';
import type { Planet } from '../../shared/models/interface/planet';
import { LocalizationService } from './localization.service';
import { GamePresentationService } from './game-presentation.service';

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
});
