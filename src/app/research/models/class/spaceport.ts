import type { ResearchDefinition } from '../interface/research-definition';

export class Spaceport implements ResearchDefinition {
  readonly id = 'spaceport';
  readonly branch = 'space';
  readonly name = 'Космодром';
  readonly description = 'Посадочные маяки, топливные фермы и диспетчерская связывают поверхность с орбитой.';
  readonly result = 'Открывает строительство космодрома.';
  readonly requires = ['shipyard'] as const;
  readonly column = 2;
  readonly research = { seconds: 120, cost: { minerals: 60, water: 30, gas: 40 } };
}
