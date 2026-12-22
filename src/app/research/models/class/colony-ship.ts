import type { ResearchDefinition } from '../interface/research-definition';

export class ColonyShip implements ResearchDefinition {
  readonly id = 'colony-ship';
  readonly branch = 'space';
  readonly nameKey = 'game.research.colony-ship.name';
  readonly descriptionKey = 'game.research.colony-ship.description';
  readonly resultKey = 'game.research.colony-ship.result';
  readonly requires = ['cargo-ship'] as const;
  readonly column = 0;
  readonly research = { seconds: 160, cost: { minerals: 70, water: 50, gas: 60 } };
}
