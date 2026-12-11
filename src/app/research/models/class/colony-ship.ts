import type { ResearchDefinition } from '../interface/research-definition';

export class ColonyShip implements ResearchDefinition {
  readonly id = 'colony-ship';
  readonly branch = 'space';
  readonly name = 'Колониальный корабль';
  readonly description = 'В его трюме — герметичные модули и всё, что понадобится для первой ночи под новым небом.';
  readonly result = 'Открывает производство Колониального корабля на верфи.';
  readonly requires = ['cargo-ship'] as const;
  readonly column = 0;
  readonly research = { seconds: 160, cost: { minerals: 70, water: 50, gas: 60 } };
}
