import type { ResearchDefinition } from '../interface/research-definition';

export class Shipyard implements ResearchDefinition {
  readonly id = 'shipyard';
  readonly branch = 'space';
  readonly name = 'Верфь';
  readonly description = 'На сборочной раме секции корпуса сходятся в тишине, без веса и без ветра.';
  readonly result = 'Планируется: строительство кораблей.';
  readonly requires = ['spaceport'] as const;
  readonly column = 1;
}
