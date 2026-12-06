/**
 * USDC settlement rules. No I/O — unit tested.
 *
 * Gameplay itself lives in ./engine.ts (credits only). Real money moves only
 * here: the pot built from buy-ins goes to the winner(s) at the end.
 */

export type PayoutReasonOut = 'pot' | 'split';

export interface Payout {
  userId: string;
  amount: bigint;
  reason: PayoutReasonOut;
}

export const applyFee = (amount: bigint, feeBps: number) => (amount * BigInt(feeBps)) / 10_000n;

/**
 * Pot settlement at game end.
 * - one winner: winner takes pot minus fee.
 * - several winners (tied net worth at Doomsday): pot minus fee split evenly.
 * - nobody (should not happen): pot split evenly among `fallback`, no fee.
 * Integer division dust stays in the treasury.
 */
export function settlePot(
  pot: bigint,
  feeBps: number,
  winners: readonly string[],
  fallback: readonly string[],
): { fee: bigint; payouts: Payout[] } {
  if (winners.length === 1) {
    const fee = applyFee(pot, feeBps);
    return { fee, payouts: [{ userId: winners[0]!, amount: pot - fee, reason: 'pot' }] };
  }
  const sharers = winners.length > 0 ? winners : fallback;
  if (sharers.length === 0) return { fee: 0n, payouts: [] };
  const fee = winners.length > 0 ? applyFee(pot, feeBps) : 0n;
  const share = (pot - fee) / BigInt(sharers.length);
  return {
    fee,
    payouts: share > 0n ? sharers.map((userId) => ({ userId, amount: share, reason: 'split' as const })) : [],
  };
}
