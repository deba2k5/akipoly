import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settlePot } from '../src/domain/rules.ts';
import { ballFromRandomWord } from '../src/domain/fairness.ts';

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
  }
});

