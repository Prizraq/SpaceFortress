import { BuildingType } from '../models/enum/building-type';
import { Colony } from '../models/interface/colony';
import { PlacedBuilding } from '../models/interface/placed-building';
import { BUILDINGS_BY_TYPE } from '../models/class/building-constants';
import { connectedTiles, gridSize } from './colony-grid';
import { extractionMultiplier } from './colony-satisfaction';

export type MiningType = BuildingType.Minerals | BuildingType.Gas;
type ProductionType = BuildingType.Farm | BuildingType.Water | MiningType;
type ClusterType = ProductionType | BuildingType.Housing;
export type ClusterReason = 'construction' | 'disabled' | 'no-workers' | 'no-energy' | 'no-output' | 'isolated';

function clusters(
  colony: Colony, type: ClusterType, weight: (building: PlacedBuilding) => number,
  baseFor: (building: PlacedBuilding) => number,
  inactiveReason: (building: PlacedBuilding) => ClusterReason,
) {
  const buildings = new Map<number, PlacedBuilding>();
  const entries = new Map<number, {
    tiles: readonly number[]; base: number; bonus: number; rate: number; reason: ClusterReason | null;
  }>();
  for (const building of colony.buildings) {
    if (building.type !== type) continue;
    if (building.completed && building.enabled && weight(building) > 0) {
      buildings.set(building.tile, building);
    } else {
      entries.set(building.id, {
        tiles: [], base: 0, bonus: 0, rate: 0,
        reason: !building.completed ? 'construction' : !building.enabled ? 'disabled' : inactiveReason(building),
      });
    }
  }
  let bonus = 0;
  for (const tiles of connectedTiles(gridSize(colony.planet.radius), buildings.keys())) {
    const members = tiles.map((tile) => buildings.get(tile)!);
    const totalWeight = members.reduce((sum, member) => sum + weight(member), 0);
    for (const member of members) {
      const rate = Math.min(3, totalWeight - weight(member)) / 20;
      const base = baseFor(member);
      bonus += base * rate;
      entries.set(member.id, {
        tiles, base, rate, bonus: base * rate, reason: tiles.length === 1 ? 'isolated' : null,
      });
    }
  }
  return { entries, bonus };
}

export function isMine(type: BuildingType): type is MiningType {
  return type === BuildingType.Minerals || type === BuildingType.Gas;
}

export function isClusterProducer(type: BuildingType): type is ProductionType {
  return type === BuildingType.Farm || type === BuildingType.Water || isMine(type);
}

export function productionClusters(
  colony: Colony,
  type: ProductionType,
  efficiency: (building: PlacedBuilding) => number,
  staffing: (building: PlacedBuilding) => number,
) {
  const nominal = BUILDINGS_BY_TYPE[type].yieldFor(colony.planet) * (1 + (colony.researchBonuses?.[type] ?? 0) / 100);
  const multiplier = isMine(type) ? extractionMultiplier(colony.satisfaction.current) : 1;
  const dryPlanet = type === BuildingType.Water && nominal === 0;
  return clusters(colony, type, dryPlanet ? () => 0 : efficiency,
    (building) => nominal * efficiency(building) * multiplier,
    (building) => staffing(building) === 0 ? 'no-workers' :
      efficiency(building) === 0 ? 'no-energy' : 'no-output',
  );
}

export function housingClusters(colony: Colony) {
  return clusters(colony, BuildingType.Housing, () => 1,
    () => BUILDINGS_BY_TYPE[BuildingType.Housing].populationCapacity, () => 'isolated',
  );
}
