import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settlePot } from '../src/domain/rules.ts';
import { ballFromRandomWord } from '../src/domain/fairness.ts';
import { diceFromWord } from '../src/shared/board.ts';

test('pot: single winner pays fee', () => {
  assert.deepEqual(settlePot(10_000_000n, 250, ['w'], ['w', 'x']), {
    fee: 250_000n,
    payouts: [{ userId: 'w', amount: 9_750_000n, reason: 'pot' }],
  });
});

test('pot: tied winners split after fee', () => {
  const r = settlePot(10_000_000n, 1000, ['a', 'b'], ['a', 'b', 'c']);
  assert.equal(r.fee, 1_000_000n);
  assert.deepEqual(r.payouts.map((p) => [p.userId, p.amount, p.reason]), [
    ['a', 4_500_000n, 'split'],
    ['b', 4_500_000n, 'split'],
  ]);
});

test('pot: no winner splits the fallback without fee', () => {
  const r = settlePot(10n, 1000, [], ['a', 'b', 'c']);
  assert.equal(r.fee, 0n);
  assert.deepEqual(r.payouts.map((p) => p.amount), [3n, 3n, 3n]);
});

test('fairness: ball and dice from the on-chain word are deterministic and in range', () => {
  for (let i = 0n; i < 500n; i++) {
    const w = i * 0x9e3779b97f4a7c15f39cc0605cedc834n;
    const b = ballFromRandomWord(w);
    assert.equal(b, ballFromRandomWord(w));
    assert.ok(b >= 0 && b <= 16);
    const [d1, d2] = diceFromWord(w);
    assert.ok(d1 >= 1 && d1 <= 6 && d2 >= 1 && d2 <= 6);
  }
});

test('fairness: dice are uniform over 36 outcomes', () => {
  const counts = new Map<string, number>();
  for (let i = 0n; i < 36n * 100n; i++) {
    const k = diceFromWord(i).join();
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  assert.equal(counts.size, 36);
  for (const n of counts.values()) assert.equal(n, 100);
});
