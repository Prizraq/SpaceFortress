import { NgTemplateOutlet } from '@angular/common';
import {
  AfterViewInit,
  Component,
  ElementRef,
  OnChanges,
  OnDestroy,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import * as ColonySimulation from '../../domain/colony-simulation';
import * as ColonySatisfaction from '../../domain/colony-satisfaction';
import * as ColonyTaxes from '../../domain/colony-taxes';
import * as ColonyWorkforce from '../../domain/colony-workforce';
import { afterDemolition } from '../../domain/demolition-rules';
import { housingClusters, isClusterProducer, isMine, MiningType, productionClusters } from '../../domain/building-clusters';
import { BuildingType } from '../../models/enum/building-type';
import { BuildError } from '../../models/enum/build-error';
import { BuildingStatus } from '../../models/enum/building-status';
import { BuildingOperationError } from '../../models/enum/building-operation-error';
import { DemolitionError } from '../../models/enum/demolition-error';
import { WorkerPriority } from '../../models/enum/worker-priority';
import { TaxRate } from '../../models/enum/tax-rate';
import { BuildingDefinition } from '../../models/interface/building-definition';
import { Colony } from '../../models/interface/colony';
import { PlacedBuilding } from '../../models/interface/placed-building';
import { Planet } from '../../../shared/models/interface/planet';
import { GameSessionService } from '../../../game-session/services/game-session.service';
import { GameIconComponent } from '../../../shared/components/game-icon/game-icon.component';
import { HUNDREDTHS_FORMAT_OPTIONS, INTEGER_FORMAT_OPTIONS, TENTHS_FORMAT_OPTIONS } from '../../../shared/models/class/number-format-constants';
import * as ColonyFinance from '../../domain/colony-finances';
import {
  BUILDING_IMAGES, CLUSTER_REASONS, CLUSTER_TYPES as clusterTypes, CONTRIBUTION_NUMBER_OPTIONS,
  HEADER_BALANCE_OPTIONS, HEADER_NUMBER_OPTIONS, HORIZON_CURVE, INSPECTOR_TABS, MAP_VERTICAL_SCALE, MAX_PANEL_WIDTH,
  MIN_PANEL_WIDTH, SATISFACTION_FACTORS, SKY_HEIGHT, TAX_OPTIONS,
  WORKER_PRIORITIES,
} from '../../models/class/planet-map-constants';
import { clusterOutline, createHexMap } from '../../helpers/hex-map';
import { createSurfaceTexture } from '../../helpers/surface-texture';
import { GamePresentationService } from '../../../localization/services/game-presentation.service';
import { ProducedResource } from '../../models/enum/produced-resource';
import { LocalizationService } from '../../../localization/services/localization.service';
import { NumberFormattingService } from '../../../localization/services/number-formatting.service';

type SidePanel = 'catalogue' | 'inspector';
type InspectorTab = 'overview' | 'building';

@Component({
  selector: 'app-planet-map',
  standalone: true,
  imports: [GameIconComponent, NgTemplateOutlet],
  templateUrl: './planet-map.component.html',
  styleUrls: ['./planet-map.component.scss'],
})
export class PlanetMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  private static nextSurfaceId = 0;
  readonly surfacePatternId = `planet-surface-${PlanetMapComponent.nextSurfaceId++}`;
  readonly planet = input.required<Planet>();
  readonly back = output<void>();
  readonly openResearch = output<number>();
  readonly openShipyard = output<string>();
  readonly game = inject(GameSessionService);
  readonly presentation = inject(GamePresentationService);
  readonly localization = inject(LocalizationService);
  private readonly numberFormatting = inject(NumberFormattingService);
  readonly text = (key: string, params?: Record<string, unknown>): string =>
    this.localization.translate(`planetMap.${key}`, params);
  readonly resource = ProducedResource;
  readonly catalogue: readonly BuildingDefinition[] = this.game.catalogue;
  readonly hasColony = computed(() => !!this.game.colonies()[this.planet().id]);
  readonly colony = computed(() =>
    this.game.colonies()[this.planet().id] ?? ColonySimulation.createColony(this.planet()),
  );
  readonly water = computed(() => ColonySimulation.waterEconomy(this.colony(), this.workforce()));
  readonly food = computed(() => ColonySimulation.foodEconomy(this.colony(), this.workforce()));
  readonly workforce = computed(() => ColonyWorkforce.colonyWorkforce(this.colony()));
  readonly satisfaction = computed(() => {
    const { stocks, satisfaction, taxRate } = this.colony();
    return ColonySatisfaction.satisfaction(satisfaction, stocks, this.workforce().employed, taxRate);
  });
  readonly satisfactionTrends = computed(() => ({
    rising: this.text('trend.rising'), falling: this.text('trend.falling'), stable: this.text('trend.stable'),
  }));
  readonly satisfactionFactors = computed(() => SATISFACTION_FACTORS.map((factor) => ({
    ...factor, label: this.text(`factor.${factor.key}`),
  })));
  readonly contributionNumbers = this.numberFormatting.formatter(CONTRIBUTION_NUMBER_OPTIONS);
  readonly foodLevel = computed(() => {
    const balance = this.food().balance;
    return balance < 0 ? 'deficit' : balance <= 0.2 ? 'balanced' : 'surplus';
  });
  readonly resourceNumbers = this.numberFormatting.formatter(TENTHS_FORMAT_OPTIONS);
  readonly integerNumbers = this.numberFormatting.formatter(INTEGER_FORMAT_OPTIONS);
  readonly planetNumbers = this.numberFormatting.formatter(HUNDREDTHS_FORMAT_OPTIONS);
  readonly headerNumbers = this.numberFormatting.formatter(HEADER_NUMBER_OPTIONS);
  readonly headerBalance = this.numberFormatting.formatter(HEADER_BALANCE_OPTIONS);
  readonly formatEnergy = this.numberFormatting.energyFormatter();
  readonly clusterReasons = computed(() => Object.fromEntries(
    Object.keys(CLUSTER_REASONS).map((key) => [key, this.text(`clusterReason.${key}`)]),
  ) as typeof CLUSTER_REASONS);
  readonly taxOptions = computed(() => TAX_OPTIONS.map((option) => ({
    ...option, label: this.text(`tax.${option.rate}`),
    credits: this.resourceNumbers.format(ColonyTaxes.taxDetails(option.rate).centsPerMinute / 100),
  })));
  readonly creditText = computed(() => this.numberFormatting.credits(this.game.wholeCredits(), this.game.creditRemainder()));
  readonly maintenancePerMinute = ColonyFinance.maintenancePerMinute;
  readonly buildingMaintenancePerMinute = ColonyFinance.buildingMaintenancePerMinute;
  readonly side = computed(() => this.game.gridSize(this.planet().radius));
  readonly blueprint = signal<BuildingType | null>(null);
  readonly dragging = signal<BuildingType | null>(null);
  readonly workerPriorities = WORKER_PRIORITIES;
  readonly buildingTypes = BuildingType;
  readonly solarBonus = computed(() => this.colony().researchBonuses?.[BuildingType.Power] ?? 0);
  readonly demolitionTarget = signal<number | null>(null);
  readonly buildingImages = BUILDING_IMAGES;
  readonly selectedTile = signal<number | null>(null);
  readonly message = signal<
    | { kind: 'build-error'; code: BuildError }
    | { kind: 'operation-error'; code: BuildingOperationError }
    | { kind: 'demolition-error'; code: DemolitionError }
    | { kind: 'tax-error'; code: 'paused' | 'colony-missing' | 'invalid-tax-rate' }
    | { kind: 'success'; code: 'construction-started' | 'building-demolished' | 'building-disabled' | 'building-enabled' }
    | null
  >(null);
  readonly messageText = computed(() => {
    const message = this.message();
    if (!message) return '';
    switch (message.kind) {
      case 'build-error': return this.presentation.buildError(message.code);
      case 'operation-error': return this.presentation.buildingOperationError(message.code);
      case 'demolition-error': return this.presentation.demolitionError(message.code);
      case 'tax-error': return this.presentation.taxError(message.code);
      case 'success': return this.presentation.gameMessage(message.code);
    }
  });
  readonly zoom = signal(1.5);
  readonly mapOffset = signal({ x: 0, y: 0 });
  readonly panning = signal(false);
  readonly tabs = computed(() => INSPECTOR_TABS.map((tab) => ({
    ...tab, label: this.text(`tab.${tab.id}`),
  })));
  readonly activeTab = signal<InspectorTab>('overview');
  readonly panelWidths = signal({ catalogue: 264, inspector: 320 });
  readonly minimumPanelWidth = MIN_PANEL_WIDTH;
  readonly maximumPanelWidth = signal(MAX_PANEL_WIDTH);
  private readonly workspace = viewChild.required<ElementRef<HTMLDivElement>>('workspace');
  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('panelTab');
  private readonly viewport = viewChild.required<ElementRef<HTMLDivElement>>('mapViewport');
  private resizeObserver?: ResizeObserver;
  private panelGesture: {
    panel: SidePanel;
    pointerId: number;
    startX: number;
    width: number;
  } | null = null;
  private panGesture: {
    pointerId: number;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    moved: boolean;
  } | null = null;
  private suppressMapClick = false;
  readonly tileBuildings = computed(
    () =>
      new Map<number, PlacedBuilding>(
        this.colony()?.buildings.map((building) => [building.tile, building]),
      ),
  );
  readonly inspected = computed(() => this.tileBuildings().get(this.selectedTile() ?? -1));
  readonly inspectedPower = computed(() =>
    this.workforce().power.stations.get(this.inspected()?.id ?? -1),
  );
  readonly housing = computed(() => housingClusters(this.colony()));
  readonly production = computed(() => {
    const colony = this.colony();
    const { efficiency, staffing } = this.workforce();
    return new Map(clusterTypes.filter(isClusterProducer)
      .filter((type) => colony.buildings.some((building) => building.type === type))
      .map((type) => [type, productionClusters(colony, type, efficiency, staffing).entries]));
  });
  readonly inspectedCluster = computed(() => {
    const building = this.inspected();
    if (!building) return;
    if (building.type === BuildingType.Housing) return this.housing().entries.get(building.id);
    if (isClusterProducer(building.type)) {
      return this.production().get(building.type)?.get(building.id);
    }
    return undefined;
  });
  readonly constructionForecast = computed(() => {
    const tile = this.selectedTile();
    const type = this.blueprint();
    if (!type || !clusterTypes.includes(type) || tile === null || this.inspected()) return null;
    const site = this.game.constructionForecast(this.planet(), type, tile);
    if (!site) return null;
    const projected = ColonyWorkforce.colonyWorkforce(site.colony);
    const housing = type === BuildingType.Housing ? housingClusters(site.colony) : null;
    const cluster = type === BuildingType.Power ? projected.power.stations.get(site.id) :
      isClusterProducer(type) ?
        productionClusters(site.colony, type, projected.efficiency, projected.staffing).entries.get(site.id) :
        housing?.entries.get(site.id);
    const impact = isClusterProducer(type) ? this.productionImpact(type, site.colony, projected) : housing ? {
      label: this.text('populationLimit'), before: this.colony().stocks.populationCapacity,
      after: this.colony().stocks.populationCapacity + this.game.definition(type).populationCapacity +
        housing.bonus - this.housing().bonus,
    } : null;
    return {
      type, projected, tiles: cluster?.tiles ?? [], impact,
    };
  });
  readonly clusterDemolition = computed(() => {
    const building = this.inspected();
    if (!building) return null;
    const type = building.type;
    if (type !== BuildingType.Housing && !isClusterProducer(type)) return null;
    const colony = this.colony();
    const remaining = { ...colony, buildings: colony.buildings.filter(({ id }) => id !== building.id) };
    if (isClusterProducer(type)) return this.productionImpact(type, remaining, this.demolitionForecast() ?? undefined);
    return {
      before: colony.stocks.populationCapacity,
      after: colony.stocks.populationCapacity -
        (building.completed ? this.game.definition(building.type).populationCapacity : 0) +
        housingClusters(remaining).bonus - this.housing().bonus,
      label: this.text('populationLimit'),
    };
  });
  readonly demolitionForecast = computed(() => {
    const building = this.inspected();
    return building && building.type !== BuildingType.Base
      ? afterDemolition(this.colony(), building.id)
      : null;
  });
  readonly demolitionProblem = computed(() => {
    const building = this.inspected();
    if (!building) return null;
    const problem = this.game.demolitionProblem(this.planet(), building.id);
    return problem;
  });
  readonly geometry = computed(() => createHexMap(this.side()));
  readonly clusterOutlines = computed(() => {
    const groups = new Set<readonly number[]>();
    for (const entries of [this.workforce().power.stations, this.housing().entries, ...this.production().values()]) {
      for (const { tiles } of entries.values()) if (tiles.length > 1) groups.add(tiles);
    }
    return [...groups].map((tiles) => clusterOutline(this.geometry().vertices, tiles));
  });
  readonly forecastOutline = computed(() => {
    const tiles = this.constructionForecast()?.tiles;
    return tiles && tiles.length > 1 ? clusterOutline(this.geometry().vertices, tiles) : null;
  });
  readonly surfaceBounds = computed(() => ({
    x: -96,
    y: -96 * MAP_VERTICAL_SCALE,
    width: this.geometry().width + 192,
    height: this.geometry().height + 192 * MAP_VERTICAL_SCALE,
  }));
  readonly surfaceTexture = computed(() => {
    const surface = this.surfaceBounds();
    return createSurfaceTexture(this.planet(), surface.width, surface.height / MAP_VERTICAL_SCALE);
  });
  readonly horizonPath = computed(() => {
    const surface = this.surfaceBounds();
    const top = surface.y + HORIZON_CURVE;
    return `M ${surface.x} ${top} Q ${surface.x + surface.width / 2} ${surface.y - HORIZON_CURVE} ${surface.x + surface.width} ${top}`;
  });
  readonly surfaceOutline = computed(() => {
    const surface = this.surfaceBounds();
    return `${this.horizonPath()} V ${surface.y + surface.height} H ${surface.x} Z`;
  });

  ngAfterViewInit(): void {
    const viewport = this.viewport().nativeElement;
    this.resizeObserver = new ResizeObserver(() => {
      const width = this.workspace().nativeElement.getBoundingClientRect().width;
      if (width > 900) {
        this.maximumPanelWidth.set(Math.min(MAX_PANEL_WIDTH, Math.floor(width * 0.35)));
        this.panelWidths.update((widths) => ({
          catalogue: this.clampPanelWidth(widths.catalogue),
          inspector: this.clampPanelWidth(widths.inspector),
        }));
      }
      this.fitMap(viewport);
    });
    this.resizeObserver.observe(viewport);
    this.resizeObserver.observe(this.workspace().nativeElement);
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
  }

  ngOnChanges(): void {
    this.game.viewPlanet(this.planet());
    this.blueprint.set(null);
    this.dragEnd();
    this.selectedTile.set(null);
    this.activeTab.set('overview');
    this.demolitionTarget.set(null);
    this.message.set(null);
    this.zoom.set(1.5);
    this.mapOffset.set({ x: 0, y: 0 });
    this.panGesture = null;
    this.panelGesture = null;
    this.panning.set(false);
    this.suppressMapClick = false;
    if (this.resizeObserver) this.fitMap(this.viewport().nativeElement);
  }

  choose(definition: BuildingDefinition): void {
    const problem = this.buildProblem(definition.type);
    if (problem) {
      this.message.set({ kind: 'build-error', code: problem });
      return;
    }
    this.demolitionTarget.set(null);
    this.blueprint.set(definition.type);
    this.message.set(null);
    const tile = this.selectedTile();
    if (tile !== null && !this.tileBuildings().has(tile)) this.preparePlacement(definition.type, tile);
  }

  selectTile(tile: number, event?: MouseEvent): void {
    if (event && this.suppressMapClick) {
      this.suppressMapClick = false;
      return;
    }
    this.selectedTile.set(tile);
    this.activeTab.set('building');
    this.demolitionTarget.set(null);
    this.message.set(null);
    const type = this.blueprint();
    if (type && !this.tileBuildings().has(tile)) this.preparePlacement(type, tile);
  }

  confirmClusterConstruction(): void {
    const tile = this.selectedTile();
    const forecast = this.constructionForecast();
    if (forecast && tile !== null) this.place(forecast.type, tile);
  }

  clusterTileNumbers(tiles: readonly number[]): string {
    return tiles.map((tile) => tile + 1).join(', ');
  }

  navigateTabs(event: KeyboardEvent, index: number): void {
    const tabs = this.tabs();
    let next: number;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    this.activeTab.set(tabs[next].id);
    this.tabButtons()[next].nativeElement.focus();
  }

  startPanelResize(event: PointerEvent, panel: SidePanel): void {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    handle.focus();
    handle.setPointerCapture(event.pointerId);
    this.panelGesture = {
      panel,
      pointerId: event.pointerId,
      startX: event.clientX,
      width: this.clampPanelWidth(this.panelWidths()[panel]),
    };
  }

  movePanelResize(event: PointerEvent): void {
    const gesture = this.panelGesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const delta = (event.clientX - gesture.startX) * (gesture.panel === 'catalogue' ? 1 : -1);
    this.setPanelWidth(gesture.panel, gesture.width + delta);
  }

  endPanelResize(event: PointerEvent): void {
    if (this.panelGesture?.pointerId !== event.pointerId) return;
    this.panelGesture = null;
    const handle = event.currentTarget as HTMLElement;
    if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
  }

  resizePanelWithKeyboard(event: KeyboardEvent, panel: SidePanel): void {
    const direction = panel === 'catalogue' ? 1 : -1;
    let width: number;
    if (event.key === 'ArrowLeft')
      width = this.clampPanelWidth(this.panelWidths()[panel]) - 16 * direction;
    else if (event.key === 'ArrowRight')
      width = this.clampPanelWidth(this.panelWidths()[panel]) + 16 * direction;
    else if (event.key === 'Home') width = MIN_PANEL_WIDTH;
    else if (event.key === 'End') width = this.maximumPanelWidth();
    else return;
    event.preventDefault();
    this.setPanelWidth(panel, width);
  }

  dragStart(event: DragEvent, definition: BuildingDefinition): void {
    this.demolitionTarget.set(null);
    const problem = this.buildProblem(definition.type);
    if (problem) {
      this.message.set({ kind: 'build-error', code: problem });
      event.preventDefault();
      return;
    }
    event.dataTransfer?.setData('text/plain', definition.type);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
    this.dragging.set(definition.type);
    this.message.set(null);
  }

  dragEnd(): void {
    this.dragging.set(null);
  }

  buildProblem(type: BuildingType): BuildError | null {
    if (!this.hasColony())
      return BuildError.ColonyMissing;
    const problem = this.game.buildProblem(this.planet(), type);
    return problem;
  }

  buildingYield(building: PlacedBuilding): number {
    const definition = this.game.definition(building.type);
    const rate = building.id === this.inspected()?.id ? this.inspectedCluster()?.rate ?? 0 : 0;
    return ColonySimulation.projectedProduction(this.colony(), definition, this.workforce().efficiency(building) * (1 + rate));
  }

  private productionImpact(
    type: BuildingType.Farm | BuildingType.Water | MiningType,
    projected: Colony,
    workforce?: ReturnType<typeof ColonyWorkforce.colonyWorkforce>,
  ) {
    if (type === BuildingType.Water) return {
      label: this.text('waterOutput'), before: this.water().production,
      after: ColonySimulation.waterEconomy(projected, workforce).production,
    };
    if (type === BuildingType.Farm) return {
      label: this.text('foodOutput'), before: this.food().production,
      after: ColonySimulation.foodEconomy(projected, workforce).production,
    };
    const colony = this.colony();
    const resource = type === BuildingType.Minerals ? 'minerals' : 'gas';
    const before = ColonySimulation.projectResourceSupply(colony, this.workforce()).deposits[resource];
    const after = ColonySimulation.projectResourceSupply(projected, workforce).deposits[resource];
    return {
      before: colony.deposits[resource] - before,
      after: projected.deposits[resource] - after,
      label: type === BuildingType.Minerals ? this.text('mineralExtraction') : this.text('gasExtraction'),
    };
  }

  changeTaxRate(select: HTMLSelectElement): void {
    const problem = this.game.setTaxRate(this.planet(), select.value);
    if (problem) select.value = this.colony().taxRate;
    this.message.set(problem ? { kind: 'tax-error', code: problem } : null);
  }

  paidBuildings(type: BuildingType): number {
    return this.colony().buildings.filter((building) =>
      building.type === type && ColonyFinance.buildingMaintenancePerMinute(building) > 0,
    ).length;
  }

  financiallyDisabledBuildings(type: BuildingType): number {
    return this.colony().buildings.filter((building) =>
      building.type === type && building.disabledByFinance,
    ).length;
  }

  requestDemolition(): void {
    const building = this.inspected();
    if (!building) return;
    const problem = this.demolitionProblem();
    if (problem) {
      this.message.set({ kind: 'demolition-error', code: problem });
      return;
    }

    this.demolitionTarget.set(building.id);
  }

  toggleBuilding(): void {
    const building = this.inspected();
    if (!building) return;
    this.demolitionTarget.set(null);
    const problem = this.game.toggleBuilding(this.planet(), building.id);
    this.message.set(problem ? { kind: 'operation-error', code: problem } : { kind: 'success', code: building.enabled ? 'building-disabled' : 'building-enabled' });
  }

  changeWorkerPriority(building: PlacedBuilding, select: HTMLSelectElement): void {
    const problem = this.game.setWorkerPriority(this.planet(), building.id, select.value);
    if (problem) select.value = building.workerPriority;
    this.message.set(problem ? { kind: 'operation-error', code: problem } : null);
  }

  confirmDemolition(): void {
    const id = this.demolitionTarget();
    if (id === null) return;
    const problem = this.game.demolish(this.planet(), id);
    this.demolitionTarget.set(null);
    if (problem) {
      this.message.set({ kind: 'demolition-error', code: problem });
      return;
    }
    this.blueprint.set(null);
    this.dragEnd();
    this.message.set({ kind: 'success', code: 'building-demolished' });
  }

  allowDrop(event: Event): void {
    event.preventDefault();
  }

  drop(event: Event, tile: number): void {
    event.preventDefault();
    this.dragEnd();
    const type = (event as DragEvent).dataTransfer?.getData('text/plain');
    const definition = this.game.catalogue.find((building) => building.type === type);
    if (definition) {
      this.demolitionTarget.set(null);
      this.selectedTile.set(tile);
      this.activeTab.set('building');
      this.preparePlacement(definition.type, tile);
    }
  }

  progress(building: PlacedBuilding): number {
    return Math.max(
      0,
      Math.min(
        100,
        Math.round(
          ((this.game.clock() - building.startedAt) / (building.completesAt - building.startedAt)) *
            100,
        ),
      ),
    );
  }

  remaining(building: PlacedBuilding): number {
    return Math.max(0, Math.ceil((building.completesAt - this.game.clock()) / 1000));
  }

  zoomMap(event: WheelEvent): void {
    event.preventDefault();
    if (event.deltaY === 0 || this.panGesture) return;
    const viewport = event.currentTarget as HTMLElement;
    const bounds = viewport.getBoundingClientRect();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1;
    const delta = Math.max(-500, Math.min(500, event.deltaY * unit));
    const previousZoom = this.zoom();
    const nextZoom = Math.max(
      this.minimumZoom(bounds),
      Math.min(3, previousZoom * Math.exp(-delta * 0.0015)),
    );
    const ratio = nextZoom / previousZoom;
    const anchorX = event.clientX - bounds.left - bounds.width / 2;
    const anchorY = event.clientY - bounds.top - bounds.height / 2;
    const offset = this.mapOffset();
    this.zoom.set(nextZoom);
    this.setMapOffset(
      anchorX - (anchorX - offset.x) * ratio,
      anchorY - (anchorY - offset.y) * ratio,
      viewport,
    );
  }

  startPan(event: PointerEvent): void {
    if (event.button !== 0 || !event.isPrimary || this.dragging()) return;
    this.fitMap(event.currentTarget as HTMLElement);
    const offset = this.mapOffset();
    this.suppressMapClick = false;
    this.panGesture = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: offset.x,
      offsetY: offset.y,
      moved: false,
    };
  }

  movePan(event: PointerEvent): void {
    const gesture = this.panGesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.moved && Math.hypot(dx, dy) < 5) return;
    const viewport = event.currentTarget as HTMLElement;
    if (!gesture.moved) {
      gesture.moved = true;
      viewport.setPointerCapture(event.pointerId);
      this.panning.set(true);
      this.suppressMapClick = true;
    }
    event.preventDefault();
    this.setMapOffset(gesture.offsetX + dx, gesture.offsetY + dy, viewport);
  }

  endPan(event: PointerEvent): void {
    if (this.panGesture?.pointerId !== event.pointerId) return;
    const viewport = event.currentTarget as HTMLElement;
    this.panGesture = null;
    this.panning.set(false);
    if (viewport.hasPointerCapture(event.pointerId))
      viewport.releasePointerCapture(event.pointerId);
  }

  leaveMap(event: PointerEvent): void {
    if (!this.panGesture?.moved) this.endPan(event);
  }

  revealTile(event: FocusEvent): void {
    const tile = event.target as SVGElement;
    if (!tile.matches(':focus-visible')) return;
    const viewport = event.currentTarget as HTMLElement;
    const bounds = viewport.getBoundingClientRect();
    const tileBounds = tile.getBoundingClientRect();
    const dx =
      Math.max(0, bounds.left - tileBounds.left) + Math.min(0, bounds.right - tileBounds.right);
    const dy =
      Math.max(0, bounds.top - tileBounds.top) + Math.min(0, bounds.bottom - tileBounds.bottom);
    const offset = this.mapOffset();
    this.setMapOffset(offset.x + dx, offset.y + dy, viewport);
  }

  private setMapOffset(x: number, y: number, viewport: HTMLElement): void {
    const bounds = viewport.getBoundingClientRect();
    const surface = this.surfaceBounds();
    const limitX = Math.max(0, (surface.width * this.zoom() - bounds.width) / 2);
    const minY = (bounds.height - surface.height * this.zoom()) / 2;
    const maxY = Math.max(minY, -minY + SKY_HEIGHT);
    this.mapOffset.set({
      x: Math.max(-limitX, Math.min(limitX, x)),
      y: Math.max(minY, Math.min(maxY, y)),
    });
  }

  private minimumZoom(bounds: { width: number; height: number }): number {
    const surface = this.surfaceBounds();
    return Math.max(
      0.6,
      bounds.width / surface.width,
      (bounds.height - SKY_HEIGHT) / surface.height,
    );
  }

  private fitMap(viewport: HTMLElement): void {
    this.zoom.update((zoom) => Math.max(zoom, this.minimumZoom(viewport.getBoundingClientRect())));
    const offset = this.mapOffset();
    this.setMapOffset(offset.x, offset.y, viewport);
  }

  private preparePlacement(type: BuildingType, tile: number): void {
    if (!clusterTypes.includes(type) || this.tileBuildings().has(tile) ||
      !Number.isInteger(tile) || tile < 0 || tile >= this.geometry().tiles.length) {
      this.place(type, tile);
      return;
    }
    this.activeTab.set('building');
    this.blueprint.set(type);
    const problem = this.buildProblem(type);
    this.message.set(problem ? { kind: 'build-error', code: problem } : null);
  }

  private place(type: BuildingType, tile: number): void {
    this.activeTab.set('building');
    const problem = this.game.build(this.planet(), type, tile);
    this.message.set(problem ? { kind: 'build-error', code: problem } : { kind: 'success', code: 'construction-started' });
    if (!problem) this.blueprint.set(null);
  }

  private clampPanelWidth(width: number): number {
    return Math.max(MIN_PANEL_WIDTH, Math.min(this.maximumPanelWidth(), width));
  }

  private setPanelWidth(panel: SidePanel, width: number): void {
    this.panelWidths.update((widths) => ({ ...widths, [panel]: this.clampPanelWidth(width) }));
  }
}
