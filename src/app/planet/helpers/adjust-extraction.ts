export function adjustExtraction(amount: number, delta: number): number {
  const tenths = Math.round(amount * 10);
  const deltaTenths = Math.round(delta * 10);
  // Older snapshots may have reserves or stockpiles off the tenths grid.
  return tenths / 10 === amount && deltaTenths / 10 === delta
    ? (tenths + deltaTenths) / 10
    : amount + delta;
}
