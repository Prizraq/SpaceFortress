export function formatCredits(credits: number, creditRemainder: number, locale = 'ru-RU'): string {
  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(credits);
  if (creditRemainder === 0) return whole;
  const fraction = creditRemainder.toString().padStart(2, '0').replace(/0$/, '');
  const decimal = new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? ',';
  return `${whole}${decimal}${fraction}`;
}
