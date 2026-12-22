import type { ResearchDefinition } from '../interface/research-definition';

export class CargoShip implements ResearchDefinition {
  readonly id = 'cargo-ship';
  readonly branch = 'space';
  readonly nameKey = 'game.research.cargo-ship.name';
  readonly descriptionKey = 'game.research.cargo-ship.description';
  readonly resultKey = 'game.research.cargo-ship.result';
  readonly requires = ['shipyard'] as const;
  readonly column = 0;
  readonly research = { seconds: 120, cost: { minerals: 50, water: 30, gas: 35 } };
}
