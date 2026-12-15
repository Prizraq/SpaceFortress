import { GasMine } from './gas-mine';
import { Farm } from './farm';
import { MainBase } from './main-base';
import { MineralMine } from './mineral-mine';
import { PowerStation } from './power-station';
import { ResearchLab } from './research-lab';
import { Shipyard } from './shipyard';
import { Spaceport } from './spaceport';
import { ResidentialComplex } from './residential-complex';
import { WaterStation } from './water-station';
import { BuildingType } from '../enum/building-type';
import type { BuildingDefinition } from '../interface/building-definition';

const definitions: readonly BuildingDefinition[] = [
  new MainBase(),
  new PowerStation(),
  new WaterStation(),
  new MineralMine(),
  new GasMine(),
  new ResidentialComplex(),
  new Farm(),
  new ResearchLab(),
  new Shipyard(),
  new Spaceport(),
];

export const BUILDING_CATALOGUE = Object.freeze(
  definitions.map((definition) => Object.freeze(definition)),
);
export const BUILDINGS_BY_TYPE = Object.freeze(
  Object.fromEntries(BUILDING_CATALOGUE.map((definition) => [definition.type, definition])),
) as Readonly<Record<BuildingType, BuildingDefinition>>;
