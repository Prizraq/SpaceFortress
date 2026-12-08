import { BuildingType } from '../models/enum/building-type';
import { DemolitionError } from '../models/enum/demolition-error';
import { Colony } from '../models/interface/colony';
import * as BuildingCatalogue from '../models/class/building-constants';
import * as ColonyWorkforce from './colony-workforce';
import { solarPowerNominal } from './power-clusters';

export function afterDemolition(colony: Colony, buildingId: number) {
  return ColonyWorkforce.colonyWorkforce({
    ...colony,
    buildings: colony.buildings.filter((placed) => placed.id !== buildingId),
  });
}

export function demolitionProblem(
  colony: Colony | undefined,
  buildingId: number,
): DemolitionError | null {
  if (!colony) return DemolitionError.ColonyMissing;
  const building = colony.buildings.find((building) => building.id === buildingId);
  if (!building) return DemolitionError.BuildingMissing;
  if (building.type === BuildingType.Base) return DemolitionError.BaseProtected;
  const definition = BuildingCatalogue.BUILDINGS_BY_TYPE[building.type];
  const suppliesPower = building.type === BuildingType.Power
    ? solarPowerNominal(colony) > 0n : definition.energyGainFor(colony.planet) > 0;
  if (building.completed && suppliesPower) {
    const before = ColonyWorkforce.colonyWorkforce(colony).energyUnits;
    if (afterDemolition(colony, buildingId).energyUnits < (before < 0n ? before : 0n))
      return DemolitionError.Energy;
  }
  return null;
}
