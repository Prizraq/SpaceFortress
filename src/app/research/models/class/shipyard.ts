import type { ResearchDefinition } from '../interface/research-definition';

export class Shipyard implements ResearchDefinition {
  readonly id = 'shipyard';
  readonly branch = 'space';
  readonly nameKey = 'game.research.shipyard.name';
  readonly descriptionKey = 'game.research.shipyard.description';
  readonly resultKey = 'game.research.shipyard.result';
  readonly requires = [];
  readonly column = 1;
  readonly research = { seconds: 100, cost: { minerals: 40, water: 20, gas: 25 } };
}
