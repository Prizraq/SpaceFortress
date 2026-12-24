import { ENERGY_SCALE } from '../models/class/colony-constants';

export function formatEnergy(units: bigint, balance = false, fractionDigits: 0 | 2 = 2, locale = 'ru-RU'): string {
  const factor = fractionDigits === 0 ? 1n : 100n;
  const scaled = units * factor;
  const remainder = scaled % ENERGY_SCALE;
  let cents = scaled / ENERGY_SCALE;
  if (balance) {
    if (remainder < 0n) cents--;
  } else if (2n * remainder >= ENERGY_SCALE) {
    cents++;
  }
  const absolute = cents < 0n ? -cents : cents;
  const fractional = (absolute % factor).toString().padStart(fractionDigits, '0').replace(/0+$/, '');
  const numberFormat = new Intl.NumberFormat(locale);
  const decimal = numberFormat.formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? ',';
  const digits = numberFormat.format(absolute / factor) + (fractional ? decimal + fractional : '');
  return (remainder && !balance ? '≈' : '') + (cents < 0n ? '−' : '') + digits;
}
