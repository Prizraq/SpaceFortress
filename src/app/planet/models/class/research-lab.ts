import { BuildingType } from '../enum/building-type';
import { Building } from './building';

export class ResearchLab extends Building {
  readonly type = BuildingType.ResearchLab;
  readonly code = 'LAB';
  readonly nameKey = 'game.buildings.research-lab.name';
  readonly overviewKey = 'game.buildings.research-lab.overview';
  readonly costCredits = 280;
  readonly costMinerals = 60;
  override readonly costWater = 20;
  override readonly costGas = 35;
  override readonly costEnergy = 20;
  readonly buildTime = 10;
  override readonly workersRequired = 8;
}
