import { SpaceshipType } from '../models/interface/spaceship-type';
import { availableSpaceshipTypes } from './shipyard-rules';

describe('availableSpaceshipTypes', () => {
  it('reveals each ship only after its research is completed', () => {
    expect(availableSpaceshipTypes(['shipyard'])).toEqual([]);
    expect(availableSpaceshipTypes(['shipyard', 'cargo-ship'])).toEqual([SpaceshipType.Cargo]);
    expect(availableSpaceshipTypes(['shipyard', 'cargo-ship', 'colony-ship']))
      .toEqual([SpaceshipType.Cargo, SpaceshipType.Colony]);
  });
});
