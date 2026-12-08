export interface StationPower {
  readonly base: bigint;
  readonly bonus: bigint;
  readonly total: bigint;
  readonly tiles: readonly number[];
  readonly reason: 'construction' | 'disabled' | 'no-workers' | 'no-output' | 'isolated' | null;
}
