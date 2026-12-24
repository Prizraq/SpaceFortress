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
import type { SpaceshipState } from '../../../shipyard/models/interface/spaceship-state';
import { SpaceshipType } from '../../../shipyard/models/enum/spaceship-type';
import type { Planet } from '../../../shared/models/interface/planet';
import { PlanetService } from '../../../shared/services/planet.service';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { PlanetPanelComponent } from './planet-panel.component';

function lookup(source: unknown, path: string): string | undefined {
  const value = path.split('.').reduce<unknown>((current, part) =>
    current && typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined, source);
  return typeof value === 'string' ? value : undefined;
}

describe('PlanetPanelComponent', () => {
  let fixture: ComponentFixture<PlanetPanelComponent>;
  let colonies: WritableSignal<Record<string, Colony>>;
  let spaceships: WritableSignal<SpaceshipState>;
  let finances: WritableSignal<Array<{ planetId: string; income: number; maintenance: number; balance: number }>>;
  let activeLanguage: LanguageCode;
  const planets = new PlanetService().getPlanets();
  const [origin, destination] = planets;

  function colony(planet: Planet, hasSpaceport: boolean): Colony {
    const initial = ColonySimulation.createColony(planet);
    return {
      ...initial,
      buildings: hasSpaceport ? [{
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
    colonies = signal<Record<string, Colony>>({});
    spaceships = signal<SpaceshipState>({ nextId: 1, ships: [], projects: [] });
    finances = signal<Array<{ planetId: string; income: number; maintenance: number; balance: number }>>([]);
    await TestBed.configureTestingModule({
      imports: [PlanetPanelComponent],
      providers: [
        {
          provide: GameSessionService,
          useValue: {
            colonyFinances: finances,
            colonies,
            spaceships,
          },
        },
        {
          provide: TranslateService,
          useValue: {
            addLangs: vi.fn(),
            use: vi.fn((language: LanguageCode) => { activeLanguage = language; return of({}); }),
            instant: vi.fn((key: string) => lookup(
              activeLanguage === LanguageCode.Russian ? ru : activeLanguage === LanguageCode.English ? en : ja,
              key,
            ) ?? key),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PlanetPanelComponent);
    fixture.componentRef.setInput('planet', destination);
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

  it('localizes the visible panel through RU, EN and JA without recreating the component', async () => {
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('ПЛАНЕТАРНАЯ ТЕЛЕМЕТРИЯ');
    expect(root.textContent).toContain('Период обращения');
    expect(root.querySelector('.close-button')?.getAttribute('aria-label')).toBe('Закрыть панель');

    const component = fixture.componentInstance;
    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();
    expect(fixture.componentInstance).toBe(component);
    expect(root.textContent).toContain('PLANETARY TELEMETRY');
    expect(root.textContent).toContain('Orbital period');
    expect(root.querySelector('.close-button')?.getAttribute('aria-label')).toBe('Close panel');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    fixture.detectChanges();
    expect(fixture.componentInstance).toBe(component);
    expect(root.textContent).toContain('惑星テレメトリー');
    expect(root.textContent).toContain('公転周期');
    expect(root.querySelector('.close-button')?.getAttribute('aria-label')).toBe('パネルを閉じる');
  });

  it('shows atmosphere presence and absence in the active language', async () => {
    const root: HTMLElement = fixture.nativeElement;
    fixture.componentRef.setInput('planet', { ...destination, athmosphere: true });
    fixture.detectChanges();
    expect(root.textContent).toContain('АТМОСФЕРА ОБНАРУЖЕНА');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();
    expect(root.textContent).toContain('ATMOSPHERE DETECTED');

    fixture.componentRef.setInput('planet', { ...destination, athmosphere: false });
    fixture.detectChanges();
    expect(root.textContent).toContain('NO ATMOSPHERE');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    fixture.detectChanges();
    expect(root.textContent).toContain('大気なし');
  });

  it('shows and localizes the conditional finance block', async () => {
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[data-panel-finances]')).toBeNull();

    finances.set([{ planetId: destination.id, income: 125, maintenance: 50, balance: 75 }]);
    fixture.detectChanges();
    expect(root.querySelector('[data-panel-finances]')?.textContent).toContain('Налоговый доход');
    expect(root.querySelector('[data-panel-finances]')?.textContent).toContain('+75');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.English);
    fixture.detectChanges();
    expect(root.querySelector('[data-panel-finances]')?.textContent).toContain('Tax income');

    await TestBed.inject(LocalizationService).switchLanguage(LanguageCode.Japanese);
    fixture.detectChanges();
    expect(root.querySelector('[data-panel-finances]')?.textContent).toContain('税収');
  });

  it('shows colonization and trade actions only when their conditions are met', () => {
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelector('[data-trade-action]')).toBeNull();
    expect(root.textContent).not.toContain('Колонизировать');

    colonies.set({ [origin.id]: colony(origin, true) });
    spaceships.set({
      nextId: 2,
      ships: [{ id: 1, type: SpaceshipType.Colony, colonyId: origin.id, builtAt: 0 }],
      projects: [],
    });
    fixture.detectChanges();
    expect(root.textContent).toContain('Колонизировать');

    colonies.set({
      [origin.id]: colony(origin, true),
      [destination.id]: colony(destination, true),
    });
    spaceships.set({
      nextId: 3,
      ships: [
        { id: 1, type: SpaceshipType.Colony, colonyId: origin.id, builtAt: 0 },
        { id: 2, type: SpaceshipType.Cargo, colonyId: origin.id, builtAt: 0 },
      ],
      projects: [],
    });
    fixture.detectChanges();
    expect(root.querySelector('[data-trade-action]')).not.toBeNull();
  });

  it('only shows a compact trade action for a port colony with an eligible other origin', () => {
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).not.toContain('Отправить грузовой корабль');
    expect(root.querySelector('input, select')).toBeNull();

    colonies.set({
      [origin.id]: colony(origin, true),
      [destination.id]: colony(destination, true),
    });
    spaceships.set({
      nextId: 2,
      ships: [{ id: 1, type: SpaceshipType.Cargo, colonyId: origin.id, builtAt: 0 }],
      projects: [],
    });
    fixture.detectChanges();
    const button = root.querySelector<HTMLButtonElement>('[data-trade-action]');
    expect(button?.textContent?.trim()).toBe('Отправить грузовой корабль');

    let requested = '';
    fixture.componentInstance.tradeRequested.subscribe((id) => requested = id);
    button?.click();
    expect(requested).toBe(destination.id);

    colonies.set({
      [origin.id]: colony(origin, false),
      [destination.id]: colony(destination, true),
    });
    fixture.detectChanges();
    expect(root.querySelector('[data-trade-action]')).toBeNull();

    colonies.set({
      [origin.id]: colony(origin, true),
      [destination.id]: colony(destination, false),
    });
    fixture.detectChanges();
    expect(root.querySelector('[data-trade-action]')).toBeNull();
  });
});
