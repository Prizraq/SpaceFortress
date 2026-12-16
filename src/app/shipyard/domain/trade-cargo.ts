import type { TradeCargo } from '../models/interface/trade-cargo';

export const TRADE_CARGO_COEFFICIENTS = Object.freeze({
  minerals: 1,
  gas: 1,
  water: 0.25,
  food: 0.25,
});

export function cargoSpace(cargo: TradeCargo): number {
  return cargo.minerals * TRADE_CARGO_COEFFICIENTS.minerals +
    cargo.gas * TRADE_CARGO_COEFFICIENTS.gas +
    cargo.water * TRADE_CARGO_COEFFICIENTS.water +
    cargo.food * TRADE_CARGO_COEFFICIENTS.food;
}

export function maxCargoAmount(
  cargo: TradeCargo,
  resource: keyof TradeCargo,
  available: number,
  capacity: number,
): number {
  const coefficient = TRADE_CARGO_COEFFICIENTS[resource];
  const freeSpace = Math.max(0, capacity - cargoSpace(cargo) + cargo[resource] * coefficient);
  const amount = Math.max(0, Math.min(available, freeSpace / coefficient));
  return Math.floor((amount + Number.EPSILON) * 10) / 10;
}

export function validTradeCargo(cargo: TradeCargo): boolean {
  return Object.values(cargo).every((amount) =>
    typeof amount === 'number' && Number.isFinite(amount) && amount >= 0,
  );
}
