import { SpaceshipType } from '../interface/spaceship-type';
import type { Spaceship } from '../interface/spaceship';

export class CargoSpaceship implements Spaceship {
  readonly type = SpaceshipType.Cargo;
  readonly name = 'Малый грузовой корабль';
  readonly description =
    'Компактный межпланетный транспорт класса «Каскад». Его усиленный трюм рассчитан на снабжение удалённых поселений, а маневровые двигатели позволяют работать с небольшими орбитальными доками. Пока корабль остаётся на орбите верфи: маршруты и перевозка грузов откроются на следующем этапе.';
  readonly image = 'assets/spaceships/CargoSpaceship.png';
  readonly buildTime = 90;
  readonly cost = Object.freeze({ credits: 400, minerals: 80, water: 30, gas: 50 });
  readonly launchCostGas = 30;
}
