import { SpaceshipType } from '../enum/spaceship-type';
import type { Spaceship } from '../interface/spaceship';

export class ColonySpaceship implements Spaceship {
  readonly type = SpaceshipType.Colony;
  readonly nameKey = 'game.spaceships.colony.name';
  readonly descriptionKey = 'game.spaceships.colony.description';
  readonly image = 'assets/spaceships/Colony.png';
  readonly buildTime = 300;
  readonly cost = Object.freeze({ credits: 1200, minerals: 220, water: 120, gas: 180 });
  readonly launchCostGas = 60;
}
