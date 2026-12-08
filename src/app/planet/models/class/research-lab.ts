import { BuildingType } from '../enum/building-type';
import { Building } from './building';

export class ResearchLab extends Building {
  readonly type = BuildingType.ResearchLab;
  readonly code = 'LAB';
  readonly name = 'Исследовательская лаборатория';
  readonly overview =
    'Комплекс для исследований. Резервирует 20 энергии при строительстве и пока включён. Для полной скорости исследований нужно 8 работников.';
  readonly costCredits = 280;
  readonly costMinerals = 60;
  override readonly costWater = 20;
  override readonly costGas = 35;
  override readonly costEnergy = 20;
  readonly buildTime = 10;
  override readonly workersRequired = 8;
}
