import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, type WritableSignal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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

describe('PlanetPanelComponent', () => {
  let fixture: ComponentFixture<PlanetPanelComponent>;
  let colonies: WritableSignal<Record<string, Colony>>;
  let spaceships: WritableSignal<SpaceshipState>;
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
    colonies = signal<Record<string, Colony>>({});
    spaceships = signal<SpaceshipState>({ nextId: 1, ships: [], projects: [] });
    await TestBed.configureTestingModule({
      imports: [PlanetPanelComponent],
      providers: [{
        provide: GameSessionService,
        useValue: {
          colonyFinances: signal([]),
          colonies,
          spaceships,
        },
      }],
    }).compileComponents();
    fixture = TestBed.createComponent(PlanetPanelComponent);
    fixture.componentRef.setInput('planet', destination);
    fixture.detectChanges();
  });

  afterEach(() => TestBed.resetTestingModule());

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
