import { BuildingType } from '../enum/building-type';
import { Building } from './building';

export class MainBase extends Building {
  readonly type = BuildingType.Base;
  readonly code = 'HQ';
  readonly nameKey = 'game.buildings.base.name';
  readonly overviewKey = 'game.buildings.base.overview';
  readonly costCredits = 200;
  readonly costMinerals = 60;
  override readonly costWater = 20;
  readonly buildTime = 4;
  override readonly energyGain = 10;
  override readonly populationGain = 5;
  override readonly populationCapacity = 5;
  override readonly waterSupply = 0.5;
  override readonly foodSupply = 1;
}
