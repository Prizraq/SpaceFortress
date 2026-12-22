import { BuildingType } from '../enum/building-type';
import { Building } from './building';

export class Shipyard extends Building {
  readonly type = BuildingType.Shipyard;
  readonly code = 'SYD';
  readonly nameKey = 'game.buildings.shipyard.name';
  readonly overviewKey = 'game.buildings.shipyard.overview';
  readonly costCredits = 600;
  readonly costMinerals = 120;
  override readonly costWater = 50;
  override readonly costGas = 70;
  override readonly costEnergy = 30;
  readonly buildTime = 45;
  override readonly workersRequired = 12;
}
