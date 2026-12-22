import { SpaceshipType } from '../enum/spaceship-type';
import type { Spaceship } from '../interface/spaceship';

export class CargoSpaceship implements Spaceship {
  readonly type = SpaceshipType.Cargo;
  readonly nameKey = 'game.spaceships.cargo.name';
  readonly descriptionKey = 'game.spaceships.cargo.description';
  readonly image = 'assets/spaceships/CargoSpaceship.png';
  readonly buildTime = 90;
  readonly cost = Object.freeze({ credits: 400, minerals: 80, water: 30, gas: 50 });
  readonly launchCostGas = 30;
  readonly cargoCapacity = 120;
}
