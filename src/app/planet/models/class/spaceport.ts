import { BuildingType } from '../enum/building-type';
import { Building } from './building';

export class Spaceport extends Building {
  readonly type = BuildingType.Spaceport;
  readonly code = 'SPT';
  readonly name = 'Космодром';
  readonly overview =
    'Орбитальный терминал для запуска, разгрузки и обслуживания межпланетных кораблей.';
  readonly costCredits = 800;
  readonly costMinerals = 160;
  override readonly costWater = 60;
  override readonly costGas = 90;
  override readonly costEnergy = 40;
  readonly buildTime = 60;
  override readonly workersRequired = 16;
}
