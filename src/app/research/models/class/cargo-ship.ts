import type { ResearchDefinition } from '../interface/research-definition';

export class CargoShip implements ResearchDefinition {
  readonly id = 'cargo-ship';
  readonly branch = 'space';
  readonly name = 'Малый грузовой корабль';
  readonly description = 'Сменные контейнеры превращают один и тот же буксир то в танкер, то в рудовоз.';
  readonly result = 'Открывает производство Малого грузового корабля на верфи.';
  readonly requires = ['shipyard'] as const;
  readonly column = 0;
  readonly research = { seconds: 120, cost: { minerals: 50, water: 30, gas: 35 } };
}
