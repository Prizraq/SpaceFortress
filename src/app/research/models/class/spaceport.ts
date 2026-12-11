import type { ResearchDefinition } from '../interface/research-definition';

export class Spaceport implements ResearchDefinition {
  readonly id = 'spaceport';
  readonly branch = 'space';
  readonly name = 'Космодром';
  readonly description = 'Посадочные маяки, топливные фермы и диспетчерская связывают поверхность с орбитой.';
  readonly result = 'Планируется: запуск и приём кораблей.';
  readonly requires = ['shipyard'] as const;
  readonly column = 2;
}
