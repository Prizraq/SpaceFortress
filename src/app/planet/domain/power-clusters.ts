import { BuildingType } from '../models/enum/building-type';
import { Colony } from '../models/interface/colony';
import { SOLAR_STATION as station, SOLAR_STATION_JOBS as jobs } from '../models/class/colony-constants';
import type { StationPower } from '../models/interface/station-power';
import { connectedTiles, gridSize } from './colony-grid';

export function solarPowerNominal(colony: Colony): bigint {
  return BigInt(station.energyGainFor(colony.planet)) + BigInt(colony.researchBonuses?.[BuildingType.Power] ?? 0);
}

export function powerClusters(colony: Colony, workers: ReadonlyMap<number, number>) {
  const stations = new Map<number, StationPower>();
  const active = new Map<number, { id: number; staffed: bigint }>();
  for (const building of colony.buildings) {
    if (building.type !== BuildingType.Power) continue;
    const staffed = BigInt(workers.get(building.id) ?? 0);
    const reason = !building.completed ? 'construction' : !building.enabled ? 'disabled' :
      staffed === 0n ? 'no-workers' : null;
    if (reason) {
      stations.set(building.id, { base: 0n, bonus: 0n, total: 0n, tiles: [], reason });
    } else {
      active.set(building.tile, { id: building.id, staffed });
    }
  }

  const nominal = active.size ? solarPowerNominal(colony) : 0n;
  let base = 0n;
  let bonus = 0n;
  if (nominal > 0n) {
    for (const tiles of connectedTiles(gridSize(colony.planet.radius), active.keys())) {
      const members = tiles.map((tile) => active.get(tile)!);
      const staffed = members.reduce((sum, member) => sum + member.staffed, 0n);
      for (const member of members) {
        const otherStaff = staffed - member.staffed;
        const cappedStaff = otherStaff < 3n * jobs ? otherStaff : 3n * jobs;
        const stationBase = nominal * member.staffed * 20n * jobs;
        const stationBonus = nominal * member.staffed * cappedStaff;
        base += stationBase;
        bonus += stationBonus;
        stations.set(member.id, {
          base: stationBase, bonus: stationBonus, total: stationBase + stationBonus,
          tiles, reason: tiles.length === 1 ? 'isolated' : null,
        });
      }
    }
  } else {
    for (const { id } of active.values()) {
      stations.set(id, { base: 0n, bonus: 0n, total: 0n, tiles: [], reason: 'no-output' });
    }
  }
  return {
    stations: new Map([...stations].sort(([a], [b]) => a - b)),
    base,
    bonus,
    total: base + bonus,
  };
}
