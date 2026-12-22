import { BuildingType } from '../enum/building-type';
import { ProducedResource } from '../enum/produced-resource';
import { Building } from './building';

export class GasMine extends Building {
  readonly type = BuildingType.Gas;
  readonly code = 'GAS';
  readonly nameKey = 'game.buildings.gas.name';
  readonly overviewKey = 'game.buildings.gas.overview';
  readonly costCredits = 120;
  override readonly maintenancePerMinute = 15;
  readonly costMinerals = 35;
  override readonly costWater = 10;
  override readonly costEnergy = 5;
  readonly buildTime = 6;
  override readonly production = ProducedResource.Gas;
  override readonly productionAmount = 12;
  override readonly workersRequired = 6;
  override readonly waterUse = 1;
}
