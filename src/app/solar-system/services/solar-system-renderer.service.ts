import { effect, Injectable, inject } from '@angular/core';
import { Application, Circle, Container, Graphics, Rectangle, Sprite, Text, Texture, Ticker } from 'pixi.js';
import { Planet } from '../../shared/models/interface/planet';
import { createPlanetPixels } from '../helpers/planet-texture';
import { createSunPixels } from '../helpers/sun-texture';
import type { PlanetView } from '../models/interface/planet-view';
import type { SpaceshipFlight } from '../../shipyard/models/interface/spaceship-flight';
import { LocalizationService } from '../../localization/services/localization.service';
import { GamePresentationService } from '../../localization/services/game-presentation.service';

@Injectable()
export class SolarSystemRendererService {
  private readonly localization = inject(LocalizationService);
  private readonly presentation = inject(GamePresentationService);
  private app: Application | null = null;
  private destroyed = false;
  private textures: Texture[] = [];
  private selectedPlanet: Planet | null = null;
  private paused = false;
  private motionPaused = false;
  private initializing = false;
  private animation: ((ticker: Ticker) => void) | null = null;
  private sceneContainer: Container | null = null;
  private sunLabel: Text | null = null;
  private planetLabels: Array<{ label: Text; planet: Planet }> = [];
  private planetViews: readonly PlanetView[] = [];
  private flightContainer: Container | null = null;
  private flights: readonly SpaceshipFlight[] = [];
  private flightClock: () => number = () => 0;
  private onFlightSelect: ((flight: SpaceshipFlight) => void) | null = null;
  private selectedFlightId: number | null = null;
  private flightGlowTexture: Texture | null = null;
  private exhaustTexture: Texture | null = null;
  private flightVisuals: Array<{
    flight: SpaceshipFlight;
    origin: PlanetView;
    destination: PlanetView;
    line: Graphics;
    ship: Container;
    updateHighlight: () => void;
  }> = [];
  private readonly labelTranslationEffect = effect(() => {
    this.localization.currentLanguage();
    this.updateLabels();
  });
  private scene: {
    planets: readonly Planet[];
    onSelect: (planet: Planet) => void;
    onOpen: (planet: Planet) => void;
  } | null = null;
  async init(
    host: HTMLDivElement,
    planets: readonly Planet[],
    onSelect: (planet: Planet) => void,
    onOpen: (planet: Planet) => void = onSelect,
  ): Promise<void> {
    if (this.destroyed) return;
    if (this.initializing || this.app) throw new Error('Renderer is already initialized');
    this.initializing = true;
    this.scene = { planets, onSelect, onOpen };
    const app = new Application();
    let initialized = false;
    try {
      await app.init({
        backgroundColor: 0x060c0e,
        antialias: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
        autoStart: false,
      });
      initialized = true;
      if (this.destroyed) return;
      app.resizeTo = host;
      host.appendChild(app.canvas);
      app.canvas.style.display = 'block';
      this.createScene(app, this.scene.planets, onSelect, onOpen);
      if (!this.paused) app.start();
      this.app = app;
    } finally {
      this.initializing = false;
      if (this.app !== app) this.releaseApplication(app, initialized);
    }
  }

  updatePlanets(planets: readonly Planet[]): void {
    if (!this.scene) return;
    this.scene = { ...this.scene, planets };
    const app = this.app;
    if (!app) return;
    try {
      if (this.animation) app.ticker.remove(this.animation);
      this.animation = null;
      this.destroyFlightVisuals();
      app.stage.removeChildren().forEach((child) => child.destroy({ children: true }));
      this.clearLabelReferences();
      this.releaseTextures();
      this.createScene(app, planets, this.scene.onSelect, this.scene.onOpen);
    } catch (error) {
      this.app = null;
      this.releaseApplication(app, true);
      throw error;
    }
  }

  private createScene(
    app: Application,
    planets: readonly Planet[],
    onSelect: (planet: Planet) => void,
    onOpen: (planet: Planet) => void,
  ): void {
    const stars = this.createStars(app.stage);
    const scene = app.stage.addChild(new Container());
    this.sceneContainer = scene;
    const maxDistance = Math.max(1, ...planets.map((planet) => planet.distanceFromSun));
    this.createGrid(scene);
    this.createOrbits(
      scene,
      planets.map((planet) => (planet.distanceFromSun / maxDistance) * 300),
    );
    this.createSun(scene);
    const views = planets.map((planet, index) =>
      this.createPlanet(scene, planet, index, maxDistance, onSelect, onOpen),
    );
    this.planetViews = views;
    this.createFlightVisuals(scene);
    this.startAnimation(app, scene, stars, views);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) this.app?.stop();
    else {
      this.app?.resize();
      this.app?.start();
    }
  }

  selectPlanet(planet: Planet | null): void {
    this.selectedPlanet = planet;
  }

  setMotionPaused(paused: boolean): void {
    this.motionPaused = paused;
  }

  setFlights(
    flights: readonly SpaceshipFlight[],
    onSelect: (flight: SpaceshipFlight) => void,
    clock: () => number,
  ): void {
    this.flights = flights;
    this.onFlightSelect = onSelect;
    this.flightClock = clock;
    if (this.sceneContainer) this.updateFlightVisuals(this.sceneContainer);
  }

  selectFlight(flightId: number | null): void {
    this.selectedFlightId = flightId;
    this.flightVisuals.forEach(({ updateHighlight }) => updateHighlight());
  }

  destroy(): void {
    this.destroyed = true;
    this.labelTranslationEffect.destroy();
    const app = this.app;
    this.app = null;
    if (app) this.releaseApplication(app, true);
    this.selectedPlanet = null;
    this.scene = null;
  }

  private releaseApplication(app: Application, initialized: boolean): void {
    try {
      if (initialized) {
        app.destroy(true, { children: true });
      } else {
        try {
          app.ticker?.destroy();
        } finally {
          try {
            app.stage.destroy({ children: true });
          } finally {
            app.renderer?.destroy(true);
          }
        }
      }
    } finally {
      this.animation = null;
      this.clearLabelReferences();
      this.clearFlightHandlers();
      this.clearFlightVisuals();
      this.releaseTextures();
    }
  }

  private releaseTextures(): void {
    const textures = this.textures;
    this.textures = [];
    textures.forEach((texture) => texture.destroy(true));
    this.flightGlowTexture = null;
    this.exhaustTexture = null;
  }

  private createStars(parent: Container): Graphics {
    const stars = parent.addChild(new Graphics());
    for (let index = 0; index < 220; index++) {
      const horizontal = (((Math.sin(index * 127.1 + 4) * 43758.5453) % 1) + 1) % 1;
      const vertical = (((Math.sin(index * 311.7 + 7) * 22578.1459) % 1) + 1) % 1;
      stars
        .circle(horizontal * 2000, vertical * 1400, index % 9 === 0 ? 1.1 : 0.55)
        .fill({ color: index % 5 === 0 ? 0xf0cd91 : 0xb7d2d3, alpha: 0.15 + (index % 4) * 0.12 });
    }
    return stars;
  }

  private createGrid(parent: Container): Graphics {
    const grid = parent.addChild(new Graphics());
    for (let coordinate = -480; coordinate <= 480; coordinate += 40) {
      grid.moveTo(coordinate, -360).lineTo(coordinate, 360);
      grid.moveTo(-480, coordinate).lineTo(480, coordinate);
    }
    return grid.stroke({ width: 0.5, color: 0x79e7ec, alpha: 0.055 });
  }

  private createOrbits(parent: Container, radii: readonly number[]): Graphics {
    const orbit = parent.addChild(new Graphics());
    radii.forEach((orbitRadius) => {
      orbit
        .ellipse(0, 0, orbitRadius, orbitRadius * 0.65)
        .stroke({ width: 1, color: 0x79e7ec, alpha: 0.2 });
    });
    for (let index = 0; index < 72; index++) {
      const angle = (index * Math.PI) / 36;
      const length = index % 6 === 0 ? 8 : 3;
      orbit
        .moveTo(Math.cos(angle) * 330, Math.sin(angle) * 215)
        .lineTo(Math.cos(angle) * (330 + length), Math.sin(angle) * (215 + length * 0.65));
    }
    return orbit.stroke({ width: 1, color: 0x79e7ec, alpha: 0.25 });
  }

  private createSun(parent: Container): Container {
    const container = parent.addChild(new Container());
    const texture = this.createTexture(createSunPixels(512), 512);
    this.textures.push(texture);
    const sun = container.addChild(new Sprite(texture));
    sun.anchor.set(0.5);
    sun.width = sun.height = 256;
    const label = new Text({
      text: this.localization.translate('solarSystem.map.starName'),
      style: { fontFamily: 'Consolas, monospace', fontSize: 10, fill: 0xffe6b2 },
    });
    label.anchor.set(0.5, 0);
    label.position.set(0, 56);
    container.addChild(label);
    this.sunLabel = label;
    return container;
  }

  private createPlanet(
    parent: Container,
    data: Planet,
    index: number,
    maxDistance: number,
    onSelect: (planet: Planet) => void,
    onOpen: (planet: Planet) => void,
  ): PlanetView {
    const container = parent.addChild(new Container());
    const body = container.addChild(new Container());
    const size = Math.max(20, Math.min(44, 36 * Math.sqrt(data.radius / 6371)));
    body.scale.set((size * 0.75) / 36);
    container.eventMode = 'static';
    container.cursor = 'pointer';
    container.hitArea = new Circle(0, 0, size + 12);
    const texture = this.createTexture(createPlanetPixels(data, index, 192), 192);
    this.textures.push(texture);
    const globe = new Sprite(texture);
    globe.anchor.set(0.5);
    globe.width = globe.height = 72;
    const reticle = new Graphics()
      .arc(0, 0, 47, -0.5, 0.5)
      .stroke({ width: 1.5, color: 0x79e7ec })
      .arc(0, 0, 47, Math.PI - 0.5, Math.PI + 0.5)
      .stroke({ width: 1.5, color: 0x79e7ec });
    reticle.alpha = 0.55;
    body.addChild(
      this.createAtmosphere(data.athmosphere),
      globe,
      this.createCoordinates(),
      reticle,
    );
    container.on('pointerdown', () => onSelect(data));
    container.on('pointertap', (event) => {
      if (event.detail === 2) onOpen(data);
    });
    container.on('pointerover', () => {
      reticle.alpha = 1;
    });
    container.on('pointerout', () => {
      reticle.alpha = 0.55;
    });
    const label = new Text({
      text: this.presentation.planetName(data).toUpperCase(),
      style: { fontFamily: 'Consolas, monospace', fontSize: 11, fill: 0xa2dbde },
    });
    label.anchor.set(0.5, 0);
    parent.addChild(label);
    this.planetLabels.push({ label, planet: data });
    return {
      data,
      container,
      label,
      reticle,
      orbitRadius: (data.distanceFromSun / maxDistance) * 300,
      angle: -2.6 + index * 1.95,
    };
  }

  private updateLabels(): void {
    if (this.sunLabel) {
      this.sunLabel.text = this.localization.translate('solarSystem.map.starName');
    }
    this.planetLabels.forEach(({ label, planet }) => {
      label.text = this.presentation.planetName(planet).toUpperCase();
    });
  }

  private clearLabelReferences(): void {
    this.sunLabel = null;
    this.planetLabels = [];
  }

  private createAtmosphere(visible: boolean): Graphics {
    const atmosphere = new Graphics();
    if (visible) {
      for (let radius = 46; radius > 35; radius--) {
        atmosphere.circle(0, 0, radius).fill({ color: 0x69dce9, alpha: 0.025 });
      }
    }
    return atmosphere
      .circle(0, 0, 36)
      .stroke({ width: 1, color: 0x9df4ef, alpha: visible ? 0.8 : 0.25 });
  }

  private createCoordinates(): Graphics {
    const coordinates = new Graphics();
    [-18, 0, 18].forEach((offset) => {
      const width = Math.sqrt(36 * 36 - offset * offset);
      coordinates.ellipse(0, offset, width, 5).stroke({ width: 0.6, color: 0x9df4ef, alpha: 0.3 });
    });
    [12, 26, 36].forEach((width) => {
      coordinates.ellipse(0, 0, width, 36).stroke({ width: 0.6, color: 0x9df4ef, alpha: 0.22 });
    });
    return coordinates;
  }

  private startAnimation(
    app: Application,
    scene: Container,
    stars: Graphics,
    views: PlanetView[],
  ): void {
    let layoutWidth = -1;
    let layoutHeight = -1;
    const update = (deltaMS: number) => {
      const { width, height } = app.screen;
      if (width !== layoutWidth || height !== layoutHeight) {
        layoutWidth = width;
        layoutHeight = height;
        const mobile = width <= 700;
        const scale = Math.min(1.35, (width - (mobile ? 32 : 380)) / 760, height / 680);
        scene.scale.set(Math.max(0.35, scale));
        scene.position.set(width * (mobile ? 0.5 : 0.38), height * (mobile ? 0.31 : 0.53));
        stars.scale.set(width / 2000, height / 1400);
      }
      const deltaSeconds = this.motionPaused ? 0 : Math.max(0, Math.min(deltaMS, 1000 / 30)) / 1000;
      views.forEach((view) => {
        view.angle += (0.014 * deltaSeconds * 365) / view.data.orbitalPeriod;
        view.container.position.set(
          Math.cos(view.angle) * view.orbitRadius,
          Math.sin(view.angle) * view.orbitRadius * 0.65,
        );
        view.label.position.set(view.container.x, view.container.y + 60);
        view.reticle.rotation = view.angle * 3;
        view.reticle.tint = this.selectedPlanet === view.data ? 0xffd18a : 0x79e7ec;
      });
      this.updateFlightPositions();
    };
    update(0);
    this.animation = (ticker) => update(ticker.deltaMS);
    app.ticker.add(this.animation);
  }

  private createFlightVisuals(parent: Container): void {
    this.destroyFlightVisuals();
    if (!this.flights.length) return;
    this.flightContainer = parent.addChild(new Container());
    for (const flight of this.flights) {
      const origin = this.planetViews.find((view) => view.data.id === flight.originPlanetId);
      const destination = this.planetViews.find((view) => view.data.id === flight.destinationPlanetId);
      if (!origin || !destination) continue;
      this.createFlightVisual(flight, origin, destination);
    }
    this.updateFlightPositions();
  }

  private updateFlightVisuals(parent: Container): void {
    const visualsById = new Map(this.flightVisuals.map((visual) => [visual.flight.id, visual]));
    const nextVisuals: typeof this.flightVisuals = [];
    for (const flight of this.flights) {
      const origin = this.planetViews.find((view) => view.data.id === flight.originPlanetId);
      const destination = this.planetViews.find((view) => view.data.id === flight.destinationPlanetId);
      if (!origin || !destination) continue;
      const visual = visualsById.get(flight.id);
      if (
        visual &&
        visual.origin.data.id === flight.originPlanetId &&
        visual.destination.data.id === flight.destinationPlanetId
      ) {
        visual.flight = flight;
        visual.origin = origin;
        visual.destination = destination;
        visual.updateHighlight();
        nextVisuals.push(visual);
        visualsById.delete(flight.id);
        continue;
      }
      if (visual) {
        this.destroyFlightVisual(visual);
        visualsById.delete(flight.id);
      }
      if (!this.flightContainer) this.flightContainer = parent.addChild(new Container());
      this.createFlightVisual(flight, origin, destination);
      const created = this.flightVisuals[this.flightVisuals.length - 1];
      nextVisuals.push(created);
    }
    for (const visual of visualsById.values()) this.destroyFlightVisual(visual);
    this.flightVisuals = nextVisuals;
    if (!this.flightVisuals.length) {
      this.flightContainer?.removeFromParent();
      this.flightContainer?.destroy({ children: true });
      this.flightContainer = null;
    }
    this.updateFlightPositions();
  }

  private createFlightVisual(
    flight: SpaceshipFlight,
    origin: PlanetView,
    destination: PlanetView,
  ): void {
    if (!this.flightContainer) throw new Error('Flight container is unavailable');
    const line = this.flightContainer.addChild(new Graphics());
    const ship = this.flightContainer.addChild(new Container());
    ship.eventMode = 'static';
    ship.cursor = 'pointer';
    ship.hitArea = new Rectangle(-20, -20, 40, 42);
    const glow = ship.addChild(new Sprite(this.getFlightGlowTexture()));
    glow.anchor.set(0.5);
    glow.position.set(0, 8);
    glow.width = 24;
    glow.height = 30;
    glow.alpha = 0.48;
    const exhaust = ship.addChild(new Sprite(this.getExhaustTexture()));
    exhaust.anchor.set(0.5, 0);
    exhaust.position.set(0, 5);
    exhaust.width = 7;
    exhaust.height = 18;
    const hull = ship.addChild(new Graphics());
    hull
      .moveTo(0, -8)
      .lineTo(2, -3)
      .lineTo(2, 3)
      .lineTo(5, 5)
      .lineTo(5, 7)
      .lineTo(0, 5)
      .lineTo(-5, 7)
      .lineTo(-5, 5)
      .lineTo(-2, 3)
      .lineTo(-2, -3)
      .closePath()
      .fill({ color: 0x0b2228, alpha: 0.9 })
      .stroke({ width: 0.85, color: 0x9ce8e7, alpha: 0.9 });
    hull
      .moveTo(0, -5)
      .lineTo(0, 4)
      .moveTo(-2, 0)
      .lineTo(2, 0)
      .stroke({ width: 0.6, color: 0x79e7ec, alpha: 0.68 });
    const reticle = ship.addChild(new Graphics());
    reticle.moveTo(-8, -5).lineTo(-8, -9).lineTo(-4, -9);
    reticle.moveTo(4, -9).lineTo(8, -9).lineTo(8, -5);
    reticle.moveTo(-8, 5).lineTo(-8, 9).lineTo(-4, 9);
    reticle.moveTo(4, 9).lineTo(8, 9).lineTo(8, 5);
    reticle.stroke({ width: 0.85, color: 0x79e7ec });
    let hovered = false;
    let visual: (typeof this.flightVisuals)[number];
    const updateHighlight = () => {
      const selected = this.selectedFlightId === visual.flight.id;
      hull.tint = selected ? 0xffa24a : 0xffffff;
      hull.alpha = hovered || selected ? 1 : 0.82;
      reticle.tint = selected ? 0xffa24a : 0x79e7ec;
      reticle.alpha = hovered || selected ? 1 : 0.5;
    };
    visual = { flight, origin, destination, line, ship, updateHighlight };
    ship.on('pointerover', () => {
      hovered = true;
      updateHighlight();
    });
    ship.on('pointerout', () => {
      hovered = false;
      updateHighlight();
    });
    updateHighlight();
    ship.on('pointertap', () => this.ngFlightSelect(visual.flight));
    this.flightVisuals.push(visual);
  }

  private destroyFlightVisuals(): void {
    this.clearFlightHandlers();
    this.clearFlightVisuals();
    this.flightContainer?.removeFromParent();
    this.flightContainer?.destroy({ children: true });
    this.flightContainer = null;
  }

  private destroyFlightVisual(visual: (typeof this.flightVisuals)[number]): void {
    visual.line.removeFromParent();
    visual.line.removeAllListeners();
    visual.line.destroy();
    visual.ship.removeFromParent();
    visual.ship.removeAllListeners();
    visual.ship.destroy({ children: true });
  }

  private clearFlightVisuals(): void {
    this.flightVisuals = [];
    this.flightContainer = null;
  }

  private clearFlightHandlers(): void {
    this.flightVisuals.forEach((visual) => {
      visual.line.removeAllListeners();
      visual.ship.removeAllListeners();
    });
  }

  private getFlightGlowTexture(): Texture {
      if (this.flightGlowTexture) return this.flightGlowTexture;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas 2D context is unavailable');
      const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 62);
      gradient.addColorStop(0, 'rgba(145, 250, 255, 0.46)');
      gradient.addColorStop(0.2, 'rgba(73, 203, 255, 0.22)');
      gradient.addColorStop(0.55, 'rgba(56, 160, 255, 0.07)');
      gradient.addColorStop(1, 'rgba(40, 140, 220, 0)');
      context.fillStyle = gradient;
      context.fillRect(0, 0, 128, 128);
      this.flightGlowTexture = Texture.from(canvas);
      this.textures.push(this.flightGlowTexture);
      return this.flightGlowTexture;
    }

  private getExhaustTexture(): Texture {
      if (this.exhaustTexture) return this.exhaustTexture;
      const canvas = document.createElement('canvas');
      canvas.width = 64;
      canvas.height = 144;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas 2D context is unavailable');
      const gradient = context.createLinearGradient(0, 0, 0, 144);
      gradient.addColorStop(0, 'rgba(195, 255, 255, 0.8)');
      gradient.addColorStop(0.12, 'rgba(117, 230, 235, 0.72)');
      gradient.addColorStop(0.32, 'rgba(47, 201, 215, 0.54)');
      gradient.addColorStop(0.68, 'rgba(49, 125, 155, 0.22)');
      gradient.addColorStop(1, 'rgba(49, 104, 155, 0)');
      context.beginPath();
      context.moveTo(32, 0);
      context.bezierCurveTo(47, 24, 43, 88, 32, 144);
      context.bezierCurveTo(21, 88, 17, 24, 32, 0);
      context.closePath();
      context.fillStyle = gradient;
      context.fill();
      this.exhaustTexture = Texture.from(canvas);
      this.textures.push(this.exhaustTexture);
      return this.exhaustTexture;
  }

  private ngFlightSelect(flight: SpaceshipFlight): void {
    this.onFlightSelect?.(flight);
  }

  private updateFlightPositions(): void {
    const now = this.flightClock();
    for (const visual of this.flightVisuals) {
      const origin = visual.origin.container.position;
      const destination = visual.destination.container.position;
      visual.line.clear();
      visual.line.moveTo(origin.x, origin.y).lineTo(destination.x, destination.y)
        .stroke({ width: 1, color: 0x79e7ec, alpha: 0.42 });
      const duration = Math.max(1, visual.flight.arrivesAt - visual.flight.startedAt);
      const outboundProgress = Math.max(0, Math.min(1, (now - visual.flight.startedAt) / duration));
      let progress = outboundProgress;
      let returning = false;
      const recallStartedAt = visual.flight.mission === 'colonize'
        ? visual.flight.recallStartedAt
        : undefined;
      const recallStartProgress = visual.flight.mission === 'colonize'
        ? visual.flight.recallStartProgress
        : undefined;
      if (
        visual.flight.mission === 'colonize' &&
        visual.flight.recalling &&
        recallStartedAt !== undefined &&
        recallStartProgress !== undefined
      ) {
        const returnProgress = Math.max(
          0,
          Math.min(
            1,
            (now - recallStartedAt) /
              Math.max(1, visual.flight.arrivesAt - recallStartedAt),
          ),
        );
        progress = recallStartProgress * (1 - returnProgress);
        returning = true;
      }
      visual.ship.position.set(
        origin.x + (destination.x - origin.x) * progress,
        origin.y + (destination.y - origin.y) * progress,
      );
      visual.ship.rotation =
        Math.atan2(destination.y - origin.y, destination.x - origin.x) +
        (returning ? Math.PI : 0) +
        Math.PI / 2;
    }
  }

  private createTexture(pixels: Uint8ClampedArray, size: number): Texture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context is unavailable');
    const image = context.createImageData(size, size);
    image.data.set(pixels);
    context.putImageData(image, 0, 0);
    return Texture.from(canvas);
  }
}
