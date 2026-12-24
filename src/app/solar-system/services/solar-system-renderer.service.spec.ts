import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Application as PixiApplication, Circle, Sprite, Text, Texture } from 'pixi.js';
import { SolarSystemRendererService } from './solar-system-renderer.service';
import { PlanetService } from '../../shared/services/planet.service';
import { createPlanetPixels } from '../helpers/planet-texture';
import { createSunPixels } from '../helpers/sun-texture';
import { SpaceshipType } from '../../shipyard/models/enum/spaceship-type';
import type { SpaceshipFlight } from '../../shipyard/models/interface/spaceship-flight';
import { LocalizationService } from '../../localization/services/localization.service';
import { GamePresentationService } from '../../localization/services/game-presentation.service';

const mocks = vi.hoisted(() => ({
  applications: [] as PixiApplication[],
  initialize: vi.fn<(app: PixiApplication) => Promise<void>>(),
}));

vi.mock('pixi.js', () => {
  class Container {
    children: Container[] = [];
    parent: Container | null = null;
    listeners = new Map<string, (...args: unknown[]) => void>();
    scale = { set: vi.fn() };
    position = {
      x: 0,
      y: 0,
      set: vi.fn((x: number, y: number) => {
        this.position.x = x;
        this.position.y = y;
      }),
    };
    anchor = { set: vi.fn() };
    addChild(...children: Container[]) {
      this.children.push(...children);
      children.forEach((child) => {
        child.parent = this;
      });
      return children[0];
    }
    removeChild(child: Container) {
      const index = this.children.indexOf(child);
      if (index >= 0) this.children.splice(index, 1);
      child.parent = null;
      return child;
    }
    removeFromParent = vi.fn(() => {
      this.parent?.removeChild(this);
    });
    removeChildren() {
      const children = this.children.splice(0);
      children.forEach((child) => {
        child.parent = null;
      });
      return children;
    }
    destroy = vi.fn(() => this.children.forEach((child) => child.destroy()));
    on(event: string, callback: (...args: unknown[]) => void) {
      this.listeners.set(event, callback);
      return this;
    }
    removeAllListeners = vi.fn(() => this.listeners.clear());
  }
  class Graphics extends Container {
    circle() {
      return this;
    }
    ellipse() {
      return this;
    }
    arc() {
      return this;
    }
    moveTo() {
      return this;
    }
    lineTo() {
      return this;
    }
    clear() {
      return this;
    }
    fill() {
      return this;
    }
    stroke() {
      return this;
    }
    poly() {
      return this;
    }
    closePath() {
      return this;
    }
  }
  class Application {
    stage = new Container();
    renderer: { canvas: HTMLCanvasElement } | undefined;
    screen = { width: 1200, height: 800 };
    ticker = { add: vi.fn(), remove: vi.fn(), destroy: vi.fn() };
    constructor() {
      mocks.applications.push(this as unknown as PixiApplication);
    }
    async init() {
      await mocks.initialize(this as unknown as PixiApplication);
      this.renderer = { canvas: document.createElement('canvas') };
    }
    get canvas() {
      return this.renderer!.canvas;
    }
    start = vi.fn();
    stop = vi.fn();
    resize = vi.fn();
    destroy = vi.fn(() => {
      this.stage.destroy();
      this.renderer?.canvas.remove();
    });
  }
  class Text extends Container {
    text: string;
    style: unknown;
    constructor(options: { text: string; style: unknown }) {
      super();
      this.text = options.text;
      this.style = options.style;
    }
  }
  return {
    Application,
    Container,
    Graphics,
    Sprite: Container,
    Text,
    Circle: class {
      constructor(public x: number, public y: number, public radius: number) {}
    },
    Rectangle: class {
      constructor(public x: number, public y: number, public width: number, public height: number) {}
    },
    Texture: { from: vi.fn() },
  };
});

describe('SolarSystemRendererService lifecycle', () => {
  let service: SolarSystemRendererService;
  let host: HTMLDivElement;
  let language: ReturnType<typeof signal<string>>;
  let localization: { currentLanguage: () => string; translate: (key: string) => string };
  let presentation: { planetName: (planet: import('../../shared/models/interface/planet').Planet) => string };

  beforeEach(() => {
    mocks.applications.length = 0;
    mocks.initialize.mockReset().mockResolvedValue(undefined);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      createImageData: (width: number, height: number) => ({
        data: new Uint8ClampedArray(width * height * 4),
      }),
      createRadialGradient: () => ({ addColorStop: vi.fn() }),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      bezierCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      fillRect: vi.fn(),
      putImageData: vi.fn(),
    } as unknown as ReturnType<HTMLCanvasElement['getContext']>);
    vi.mocked(Texture.from)
      .mockReset()
      .mockImplementation(() => ({ destroy: vi.fn() }) as unknown as Texture);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    language = signal('ru');
    localization = {
      currentLanguage: language,
      translate: (key) => (({ ru: 'ГЕЛИОС', en: 'HELIOS', ja: 'ヘリオス' } as Record<string, string>)[language()] ?? key),
    };
    presentation = { planetName: (planet) => planet.nameOverride ?? `${language()}-${planet.name}` };
    TestBed.configureTestingModule({
      providers: [
        { provide: LocalizationService, useValue: localization },
        { provide: GamePresentationService, useValue: presentation },
      ],
    });
    service = TestBed.runInInjectionContext(() => new SolarSystemRendererService());
    host = document.createElement('div');
  });
  afterEach(() => {
    service.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it('releases the stage when renderer initialization rejects', async () => {
    const error = new Error('No rendering backend');
    mocks.initialize.mockRejectedValueOnce(error);
    await expect(service.init(host, [], vi.fn())).rejects.toBe(error);
    expect(mocks.applications[0].stage.destroy).toHaveBeenCalledOnce();
    expect(mocks.applications[0].destroy).not.toHaveBeenCalled();
    expect(host.children).toHaveLength(0);
  });

  it('cleans up a renderer created before init rejects', async () => {
    const destroy = vi.fn();
    const error = new Error('Initialization interrupted');
    mocks.initialize.mockImplementationOnce(async (app) => {
      app.renderer = { destroy } as unknown as PixiApplication['renderer'];
      throw error;
    });
    await expect(service.init(host, [], vi.fn())).rejects.toBe(error);
    expect(destroy).toHaveBeenCalledWith(true);
    expect(mocks.applications[0].ticker.destroy).toHaveBeenCalledOnce();
    expect(mocks.applications[0].stage.destroy).toHaveBeenCalledOnce();
  });

  it('defers destruction until a pending initialization settles', async () => {
    let resolve!: () => void;
    mocks.initialize.mockImplementationOnce(
      () =>
        new Promise<void>((complete) => {
          resolve = complete;
        }),
    );
    const initialization = service.init(host, [], vi.fn());
    const app = mocks.applications[0];
    service.setPaused(true);
    service.destroy();
    expect(app.destroy).not.toHaveBeenCalled();
    resolve();
    await initialization;
    expect(app.destroy).toHaveBeenCalledOnce();
    expect(app.start).not.toHaveBeenCalled();
    expect(host.children).toHaveLength(0);
  });

  it('releases a partial scene and owned textures on construction failure', async () => {
    const texture = { destroy: vi.fn() };
    const error = new Error('Texture creation failed');
    vi.mocked(Texture.from)
      .mockReturnValueOnce(texture as unknown as Texture)
      .mockImplementationOnce(() => {
        throw error;
      });
    await expect(service.init(host, new PlanetService().getPlanets(), vi.fn())).rejects.toBe(error);
    const app = mocks.applications[0];
    expect(app.stage.children.length).toBeGreaterThan(0);
    expect(app.destroy).toHaveBeenCalledOnce();
    expect(app.start).not.toHaveBeenCalled();
    expect(texture.destroy).toHaveBeenCalledWith(true);
    service.setPaused(false);
    service.destroy();
    expect(app.start).not.toHaveBeenCalled();
    expect(app.destroy).toHaveBeenCalledOnce();
    expect(texture.destroy).toHaveBeenCalledOnce();
    expect(host.children).toHaveLength(0);
  });

  it('keeps an initially paused scene stopped and destroys it exactly once', async () => {
    service.setPaused(true);
    await service.init(host, [], vi.fn());
    const app = mocks.applications[0];
    expect(host.querySelector('canvas')).not.toBeNull();
    expect(app.start).not.toHaveBeenCalled();
    service.setPaused(false);
    expect(app.resize).toHaveBeenCalledOnce();
    expect(app.start).toHaveBeenCalledOnce();
    service.destroy();
    service.destroy();
    expect(app.destroy).toHaveBeenCalledOnce();
    expect(host.children).toHaveLength(0);
  });

  it('updates existing star and planet text across languages while paused', async () => {
    const planets = new PlanetService().getPlanets();
    const customPlanet = { ...planets[0], name: 'Terra', nameOverride: 'My Terra' };
    await service.init(host, [customPlanet, planets[1]], vi.fn());
    service.setPaused(true);
    const app = mocks.applications[0];
    const scene = app.stage.children[1];
    const starText = scene.children[2].children[1] as unknown as Text;
    const planetTexts = scene.children.filter((child => child instanceof Text)) as unknown as Text[];
    const planetText = planetTexts[0];
    const localizedPlanetText = planetTexts[1];
    expect(starText.text).toBe('ГЕЛИОС');
    expect(planetText.text).toBe('MY TERRA');
    expect(localizedPlanetText.text).toBe(`RU-${planets[1].name}`.toUpperCase());

    language.set('en');
    TestBed.flushEffects();
    expect(starText.text).toBe('HELIOS');
    expect(planetText.text).toBe('MY TERRA');
    expect(localizedPlanetText.text).toBe(`EN-${planets[1].name}`.toUpperCase());
    language.set('ja');
    TestBed.flushEffects();
    expect(starText.text).toBe('ヘリオス');
    expect(localizedPlanetText.text).toBe(`JA-${planets[1].name}`.toUpperCase());
    expect(app.start).toHaveBeenCalledOnce();
    expect(app.ticker.add).toHaveBeenCalledOnce();
  });

  it('rejects concurrent initialization and ignores initialization after destruction', async () => {
    const initialization = service.init(host, [], vi.fn());
    await expect(service.init(host, [], vi.fn())).rejects.toThrow('already initialized');
    await initialization;
    service.destroy();
    await service.init(host, [], vi.fn());
    expect(mocks.applications).toHaveLength(1);
  });

  it('rebuilds restored planets without retaining old animation callbacks, scene, or textures', async () => {
    const planets = new PlanetService().getPlanets();
    await service.init(host, planets.slice(0, 1), vi.fn());
    const app = mocks.applications[0];
    const children = [...app.stage.children];
    const animation = vi.mocked(app.ticker.add).mock.calls[0][0];
    const textures = vi.mocked(Texture.from).mock.results.map((result) => result.value as Texture);
    service.updatePlanets(planets);
    expect(app.ticker.remove).toHaveBeenCalledExactlyOnceWith(animation);
    expect(app.ticker.add).toHaveBeenCalledTimes(2);
    children.forEach((child) => expect(child.destroy).toHaveBeenCalledOnce());
    textures.forEach((texture) => expect(texture.destroy).toHaveBeenCalledExactlyOnceWith(true));
    const scene = app.stage.children[1];
    expect(scene.children.filter((child) => child.hitArea)).toHaveLength(3);
    expect(host.querySelectorAll('canvas')).toHaveLength(1);
    expect(app.destroy).not.toHaveBeenCalled();
  });

  it('draws a compact flight marker with a generous click target', async () => {
    const planets = new PlanetService().getPlanets();
    service.setFlights([{
      id: 1,
      type: SpaceshipType.Colony,
      mission: 'colonize',
      originPlanetId: planets[0].id,
      destinationPlanetId: planets[1].id,
      startedAt: 0,
      arrivesAt: 10000,
      recalling: false,
    }], vi.fn(), () => 0);

    await service.init(host, planets, vi.fn());

    const scene = mocks.applications[0].stage.children[1];
    const flightLayers = scene.children[scene.children.length - 1];
    const marker = flightLayers.children[1];
    expect(marker.hitArea).toMatchObject({ width: 40, height: 42 });
    expect(marker.children).toHaveLength(4);
    expect(Texture.from).not.toHaveBeenCalledWith('assets/spaceships/Colony.png');
    service.selectFlight(1);
    expect(marker.children[2].tint).toBe(0xffa24a);
    expect(marker.children[3].tint).toBe(0xffa24a);
    service.selectFlight(null);
    expect(marker.children[2].tint).toBe(0xffffff);
  });

  it('reuses flight visuals when only flight data changes', async () => {
    const planets = new PlanetService().getPlanets();
    const flight = {
      id: 1,
      type: SpaceshipType.Colony,
      mission: 'colonize',
      originPlanetId: planets[0].id,
      destinationPlanetId: planets[1].id,
      startedAt: 0,
      arrivesAt: 10000,
      recalling: false,
    } satisfies SpaceshipFlight;
    service.setFlights([flight], vi.fn(), () => 0);
    await service.init(host, planets, vi.fn());
    const scene = mocks.applications[0].stage.children[1];
    const flightLayer = scene.children[scene.children.length - 1];
    const line = flightLayer.children[0];
    const marker = flightLayer.children[1];
    const textureCount = vi.mocked(Texture.from).mock.calls.length;

    service.setFlights([{ ...flight, arrivesAt: 12000 }], vi.fn(), () => 1000);

    expect(scene.children[scene.children.length - 1]).toBe(flightLayer);
    expect(flightLayer.children[0]).toBe(line);
    expect(flightLayer.children[1]).toBe(marker);
    expect(line.destroy).not.toHaveBeenCalled();
    expect(marker.destroy).not.toHaveBeenCalled();
    expect(Texture.from).toHaveBeenCalledTimes(textureCount);
  });

  it('creates and destroys visuals for added and removed flights', async () => {
    const planets = new PlanetService().getPlanets();
    const createFlight = (id: number, destinationPlanetId: string): SpaceshipFlight => ({
      id,
      type: SpaceshipType.Colony,
      mission: 'colonize',
      originPlanetId: planets[0].id,
      destinationPlanetId,
      startedAt: 0,
      arrivesAt: 10000,
      recalling: false,
    });
    service.setFlights(
      [createFlight(1, planets[1].id), createFlight(2, planets[2].id)],
      vi.fn(),
      () => 0,
    );
    await service.init(host, planets, vi.fn());
    const scene = mocks.applications[0].stage.children[1];
    const flightLayer = scene.children[scene.children.length - 1];
    const changedLine = flightLayer.children[0];
    const changedMarker = flightLayer.children[1];
    const removedLine = flightLayer.children[2];
    const removedMarker = flightLayer.children[3];

    service.setFlights(
      [createFlight(1, planets[2].id), createFlight(3, planets[2].id)],
      vi.fn(),
      () => 0,
    );

    expect(flightLayer.children).toHaveLength(4);
    expect(changedLine.removeFromParent).toHaveBeenCalledOnce();
    expect(changedLine.destroy).toHaveBeenCalledOnce();
    expect(changedMarker.removeFromParent).toHaveBeenCalledOnce();
    expect(changedMarker.destroy).toHaveBeenCalledExactlyOnceWith({ children: true });
    expect(removedLine.removeFromParent).toHaveBeenCalledOnce();
    expect(removedLine.removeAllListeners).toHaveBeenCalledOnce();
    expect(removedLine.destroy).toHaveBeenCalledOnce();
    expect(removedMarker.removeFromParent).toHaveBeenCalledOnce();
    expect(removedMarker.removeAllListeners).toHaveBeenCalledOnce();
    expect(removedMarker.destroy).toHaveBeenCalledExactlyOnceWith({ children: true });

    service.setFlights([], vi.fn(), () => 0);
    expect(flightLayer.destroy).toHaveBeenCalledExactlyOnceWith({ children: true });
    expect(scene.children[scene.children.length - 1]).not.toBe(flightLayer);
  });

  it('updates recall data and selection callbacks on an existing flight visual', async () => {
    const planets = new PlanetService().getPlanets();
    let now = 0;
    const flight = {
      id: 1,
      type: SpaceshipType.Colony,
      mission: 'colonize',
      originPlanetId: planets[0].id,
      destinationPlanetId: planets[1].id,
      startedAt: 0,
      arrivesAt: 10000,
      recalling: false,
    } satisfies SpaceshipFlight;
    const onSelect = vi.fn();
    service.setFlights([flight], onSelect, () => now);
    await service.init(host, planets, vi.fn());
    const scene = mocks.applications[0].stage.children[1];
    const flightLayer = scene.children[scene.children.length - 1];
    const marker = flightLayer.children[1];
    const origin = scene.children.find((child) => child.hitArea && child !== marker)!;
    const destination = scene.children.filter((child) => child.hitArea)[1];
    const recalledFlight = {
      ...flight,
      recalling: true,
      recallStartedAt: 4000,
      recallStartProgress: 0.5,
    };
    now = 5000;

    service.setFlights([recalledFlight], onSelect, () => now);

    const progress = 0.5 * (1 - (now - recalledFlight.recallStartedAt!) /
      (recalledFlight.arrivesAt - recalledFlight.recallStartedAt!));
    expect(marker.position.set).toHaveBeenLastCalledWith(
      origin.position.x + (destination.position.x - origin.position.x) * progress,
      origin.position.y + (destination.position.y - origin.position.y) * progress,
    );
    expect(marker.rotation).toBeCloseTo(
      Math.atan2(
        destination.position.y - origin.position.y,
        destination.position.x - origin.position.x,
      ) + Math.PI + Math.PI / 2,
    );
    const markerListeners = (
      marker as unknown as {
        listeners: Map<string, (...args: unknown[]) => void>;
      }
    ).listeners;
    markerListeners.get('pointertap')!();
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(recalledFlight);
  });

  it('destroys flight visuals and cached textures exactly once', async () => {
    const planets = new PlanetService().getPlanets();
    service.setFlights([{
      id: 1,
      type: SpaceshipType.Colony,
      mission: 'colonize',
      originPlanetId: planets[0].id,
      destinationPlanetId: planets[1].id,
      startedAt: 0,
      arrivesAt: 10000,
      recalling: false,
    }], vi.fn(), () => 0);
    await service.init(host, planets, vi.fn());
    const app = mocks.applications[0];
    const scene = app.stage.children[1];
    const flightLayer = scene.children[scene.children.length - 1];
    const line = flightLayer.children[0];
    const marker = flightLayer.children[1];
    const textures = vi.mocked(Texture.from).mock.results.map((result) => result.value as Texture);

    service.destroy();
    service.destroy();

    expect(app.destroy).toHaveBeenCalledOnce();
    expect(line.destroy).toHaveBeenCalledOnce();
    expect(marker.destroy).toHaveBeenCalledOnce();
    expect(line.removeAllListeners).toHaveBeenCalledOnce();
    expect(marker.removeAllListeners).toHaveBeenCalledOnce();
    textures.forEach((texture) => expect(texture.destroy).toHaveBeenCalledExactlyOnceWith(true));
  });

  it('uses the restored planets if they change while initialization is pending', async () => {
    let resolve!: () => void;
    mocks.initialize.mockImplementationOnce(() => new Promise<void>((complete) => {
      resolve = complete;
    }));
    const planets = new PlanetService().getPlanets();
    const initialization = service.init(host, planets.slice(0, 1), vi.fn());
    service.updatePlanets(planets);
    resolve();
    await initialization;
    const scene = mocks.applications[0].stage.children[1];
    expect(scene.children.filter((child) => child.hitArea)).toHaveLength(3);
    expect(mocks.applications[0].ticker.add).toHaveBeenCalledOnce();
  });

  it('keeps visible planets smaller than the sun without shrinking their click areas', async () => {
    const planets = [1, 3389, 6371, 8500, 100000].map((radius) => ({
      ...new PlanetService().getPlanets()[0],
      radius,
    }));
    await service.init(host, planets, vi.fn());
    const scene = mocks.applications[0].stage.children[1];
    const sun = scene.children[2].children[0] as Sprite;
    const canvas = vi.mocked(Texture.from).mock.calls[0][0] as HTMLCanvasElement;
    const pixels = createSunPixels(canvas.width);
    let opaquePixels = 0;
    for (let x = 0; x < canvas.width; x++) {
      if (pixels[((canvas.height / 2) * canvas.width + x) * 4 + 3] === 255) opaquePixels++;
    }
    const sunDiameter = (opaquePixels / canvas.width) * sun.width;
    const markers = scene.children.filter((child) => child.hitArea);
    expect(markers).toHaveLength(planets.length);
    markers.forEach((marker, index) => {
      const body = marker.children[0];
      const globe = body.children[1] as Sprite;
      const scale = vi.mocked(body.scale.set).mock.calls[0][0]!;
      const previousRadius = Math.max(20, Math.min(44, 36 * Math.sqrt(planets[index].radius / 6371)));
      const diameter = globe.width * scale;
      expect(diameter).toBeCloseTo(previousRadius * 2 * 0.75);
      expect(sunDiameter).toBeGreaterThan(diameter);
      expect(marker.hitArea).toBeInstanceOf(Circle);
      expect((marker.hitArea as Circle).radius).toBeCloseTo(previousRadius + 12);
      expect(marker.eventMode).toBe('static');
      expect(marker.cursor).toBe('pointer');
    });
  });

  it('releases the partial renderer and textures when rebuilding a restored scene fails', async () => {
    await service.init(host, [], vi.fn());
    const error = new Error('Texture creation failed');
    const texture = { destroy: vi.fn() };
    vi.mocked(Texture.from)
      .mockReturnValueOnce(texture as unknown as Texture)
      .mockImplementationOnce(() => { throw error; });
    expect(() => service.updatePlanets(new PlanetService().getPlanets())).toThrow(error);
    expect(texture.destroy).toHaveBeenCalledExactlyOnceWith(true);
    expect(mocks.applications[0].destroy).toHaveBeenCalledOnce();
    expect(host.children).toHaveLength(0);
  });

  it.each([true, false])(
    'always animates smoothly with reducedMotion=%s',
    async (reducedMotion) => {
      vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));
      service = TestBed.runInInjectionContext(() => new SolarSystemRendererService());
      vi.mocked(Texture.from).mockReturnValue({ destroy: vi.fn() } as unknown as Texture);
      await service.init(host, new PlanetService().getPlanets().slice(0, 1), vi.fn());
      const app = mocks.applications[0];
      const scene = app.stage.children[1];
      const marker = scene.children.find((child) => child.hitArea)!;
      const positions = vi.mocked(marker.position.set);
      const update = vi.mocked(app.ticker.add).mock.calls[0][0] as (ticker: {
        deltaMS: number;
      }) => void;
      const initial = positions.mock.lastCall;
      for (const fps of [30, 60, 144]) {
        for (let frame = 0; frame < fps; frame++) update({ deltaMS: 1000 / fps });
        const elapsedSeconds = [30, 60, 144].indexOf(fps) + 1;
        const planet = new PlanetService().getPlanets()[0];
        const angle = -2.6 + (0.014 * elapsedSeconds * 365) / planet.orbitalPeriod;
        const radius = (planet.distanceFromSun / Math.max(1, planet.distanceFromSun)) * 300;
        expect(positions.mock.lastCall![0]).toBeCloseTo(Math.cos(angle) * radius, 8);
        expect(positions.mock.lastCall![1]).toBeCloseTo(Math.sin(angle) * radius * 0.65, 8);
      }
      expect(positions.mock.lastCall).not.toEqual(initial);
      const beforeSpike = positions.mock.lastCall!;
      update({ deltaMS: 1000 });
      expect(
        Math.hypot(
          positions.mock.lastCall![0]! - beforeSpike[0]!,
          positions.mock.lastCall![1]! - beforeSpike[1]!,
        ),
      ).toBeLessThan(1);
      expect(scene.scale.set).toHaveBeenCalledOnce();
      const label = scene.children[scene.children.length - 1] as Text;
      expect(label.anchor.set).toHaveBeenCalledExactlyOnceWith(0.5, 0);
      app.screen.width = 390;
      update({ deltaMS: 1000 / 60 });
      expect(scene.scale.set).toHaveBeenCalledTimes(2);
      expect(app.ticker.add).toHaveBeenCalledOnce();
    },
  );

  it('freezes orbital positions on pause while allowing selection and resize, then resumes without catch-up', async () => {
    const planets = new PlanetService().getPlanets().slice(0, 1);
    service.setMotionPaused(true);
    await service.init(host, planets, vi.fn());
    const app = mocks.applications[0];
    const scene = app.stage.children[1];
    const marker = scene.children.find((child) => child.hitArea)!;
    const reticle = marker.children[0].children[3];
    const positions = vi.mocked(marker.position.set);
    const initial = positions.mock.lastCall;
    const rotation = reticle.rotation;
    const update = vi.mocked(app.ticker.add).mock.calls[0][0] as (ticker: {
      deltaMS: number;
    }) => void;

    service.selectPlanet(planets[0]);
    app.screen.width = 390;
    for (let frame = 0; frame < 120; frame++) update({ deltaMS: 1000 / 60 });
    expect(positions.mock.lastCall).toEqual(initial);
    expect(reticle.rotation).toBe(rotation);
    expect(reticle.tint).toBe(0xffd18a);
    expect(scene.scale.set).toHaveBeenCalledTimes(2);
    expect(app.stop).not.toHaveBeenCalled();

    service.setMotionPaused(false);
    update({ deltaMS: 1000 / 60 });
    const angle = -2.6 + (0.014 * (1 / 60) * 365) / planets[0].orbitalPeriod;
    const radius = (planets[0].distanceFromSun / Math.max(1, planets[0].distanceFromSun)) * 300;
    expect(positions.mock.lastCall![0]).toBeCloseTo(Math.cos(angle) * radius, 8);
    expect(positions.mock.lastCall![1]).toBeCloseTo(Math.sin(angle) * radius * 0.65, 8);
    service.setMotionPaused(true);
    const resumed = positions.mock.lastCall;
    update({ deltaMS: 1000 });
    expect(positions.mock.lastCall).toEqual(resumed);
  });

  it('generates deterministic nonblank planet pixels with transparent corners', () => {
    const [dry, wet] = new PlanetService().getPlanets();
    const pixels = createPlanetPixels(wet, 1, 32);
    expect(pixels).toHaveLength(32 * 32 * 4);
    expect(pixels[3]).toBe(0);
    expect(pixels[(16 * 32 + 16) * 4 + 3]).toBe(255);
    expect(pixels[(16 * 32 + 16) * 4 + 2]).toBeGreaterThan(0);
    expect(pixels).toEqual(createPlanetPixels(wet, 1, 32));
    expect(pixels).not.toEqual(createPlanetPixels(dry, 0, 32));
  });

  it('renders an emissive sun with a bright core and a fading transparent corona', () => {
    const size = 64;
    const pixels = createSunPixels(size);
    const pixel = (x: number, y: number) =>
      pixels.slice((y * size + x) * 4, (y * size + x) * 4 + 4);
    expect(pixel(0, 0)[3]).toBe(0);
    expect(pixel(32, 32)[3]).toBe(255);
    expect(pixel(32, 32)[1]).toBeGreaterThan(235);
    expect(pixel(32, 32)[2]).toBeGreaterThan(190);
    expect(pixel(46, 32)[3]).toBeGreaterThan(pixel(60, 32)[3]);
    expect(pixel(60, 32)[3]).toBeGreaterThan(0);
    const quadrants = [pixel(28, 28), pixel(35, 28), pixel(28, 35), pixel(35, 35)];
    for (const sample of quadrants) {
      expect(sample[0]).toBe(255);
      expect(sample[1]).toBeGreaterThan(220);
      expect(sample[3]).toBe(255);
    }
    expect(pixels).toEqual(createSunPixels(size));
  });
});
