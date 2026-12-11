import type { ResearchDefinition } from '../interface/research-definition';

export class Shipyard implements ResearchDefinition {
  readonly id = 'shipyard';
  readonly branch = 'space';
  readonly name = 'Верфь';
  readonly description = 'На сборочной раме секции корпуса сходятся в тишине, без веса и без ветра.';
  readonly result = 'Открывает строительство верфи.';
  readonly requires = [];
  readonly column = 1;
  readonly research = { seconds: 100, cost: { minerals: 40, water: 20, gas: 25 } };
}
