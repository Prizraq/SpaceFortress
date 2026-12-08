import type { ResearchDefinition } from '../interface/research-definition';

export class CargoShip implements ResearchDefinition {
  readonly id = 'cargo-ship';
  readonly branch = 'space';
  readonly name = 'Грузовой корабль';
  readonly description = 'Сменные контейнеры превращают один и тот же буксир то в танкер, то в рудовоз.';
  readonly result = 'Планируется: перевозка запасов между колониями.';
  readonly requires = ['shipyard'] as const;
  readonly column = 2;
}
