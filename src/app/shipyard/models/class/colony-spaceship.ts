import { SpaceshipType } from '../interface/spaceship-type';
import type { Spaceship } from '../interface/spaceship';

export class ColonySpaceship implements Spaceship {
  readonly type = SpaceshipType.Colony;
  readonly name = 'Корабль-колонизатор';
  readonly description =
    'Автономный модуль «Новый горизонт» объединяет жилой блок, навигационный комплекс и комплект оборудования для первой базы. Он создан для долгого перелёта с колонистами и позволяет начать освоение нового мира после запуска экспедиции.';
  readonly image = 'assets/spaceships/Colony.png';
  readonly buildTime = 300;
  readonly cost = Object.freeze({ credits: 1200, minerals: 220, water: 120, gas: 180 });
  readonly launchCostGas = 60;
}
