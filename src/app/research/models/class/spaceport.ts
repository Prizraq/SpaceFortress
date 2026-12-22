import type { ResearchDefinition } from '../interface/research-definition';

export class Spaceport implements ResearchDefinition {
  readonly id = 'spaceport';
  readonly branch = 'space';
  readonly nameKey = 'game.research.spaceport.name';
  readonly descriptionKey = 'game.research.spaceport.description';
  readonly resultKey = 'game.research.spaceport.result';
  readonly requires = ['shipyard'] as const;
  readonly column = 2;
  readonly research = { seconds: 120, cost: { minerals: 60, water: 30, gas: 40 } };
}
