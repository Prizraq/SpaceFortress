import type { ResearchDefinition } from '../interface/research-definition';

export class ColonyShip implements ResearchDefinition {
  readonly id = 'colony-ship';
  readonly branch = 'space';
  readonly name = 'Колониальный корабль';
  readonly description = 'В его трюме — герметичные модули и всё, что понадобится для первой ночи под новым небом.';
  readonly result = 'Планируется: основание колоний на других планетах.';
  readonly requires = ['shipyard'] as const;
  readonly column = 0;
}
