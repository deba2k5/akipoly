import { test } from 'node:test';
import assert from 'node:assert/strict';
import { act, applyTimeout, armySpace, newGame, raidTick, type GameState } from '../src/domain/engine.ts';
import {
  cleanTaunt,
  entryPoint,
  parseBuildAdvice,
  parseRaidAdvice,
  planBuild,
  planRaid,
  type BuildAdvice,
} from '../src/ai/planner.ts';
import { BATTLE_TICKS, TICK_MS, canDrop, type HeroId } from '../src/shared/siege.ts';

const T0 = 1_000_000;
const game = (heroes: [HeroId, HeroId] = ['sun', 'rust']) =>
  newGame(
    [
      { id: 'me', name: 'Me', hero: heroes[0] },
      { id: 'ai', name: 'AI', hero: heroes[1] },
    ],
    T0,
  );

/** Apply a build plan the way the driver does: every action must be legal. */
function build(s: GameState, id: string, advice: BuildAdvice | null = null): GameState {
  for (const a of planBuild(s, id, advice)) s = act(s, id, a, s.phaseStartedAt);
  return s;
}

/** Drop a raid plan the way the driver does. */
function raid(s: GameState, id: string, level: 'easy' | 'normal' | 'hard' = 'normal'): GameState {
  const r = s.raids.find((x) => x.attacker === id)!;
  const start = raidTick(s, s.phaseStartedAt) + 5;
  for (const d of planRaid(r, level, null).plan) {
    const tick = start + d.tick;
    if (tick >= BATTLE_TICKS) break;
    s = act(s, id, { t: 'drop', unit: d.unit, x: d.x, y: d.y, n: d.n }, s.phaseStartedAt + (tick - 1) * TICK_MS);
  }
  return s;
}

test('round 1 build: legal, builds a base, trains an army, presses ready', () => {
  const s = build(game(), 'ai');
  const p = s.players.ai!;
  assert.equal(p.ready, true);
  assert.ok(p.base.some((b) => b.kind === 'hangar'), 'has a hangar');
  assert.ok(p.base.filter((b) => ['cannon', 'coil', 'lance', 'frost', 'mortar'].includes(b.kind)).length >= 2, 'has defenses');
  assert.ok(p.base.filter((b) => b.kind === 'wall').length >= 20, 'rings the core');
  assert.ok(armySpace(p.army) > 0, 'trained troops');
  assert.ok(p.credits >= 0 && p.credits < 400, `spent most credits (left ${p.credits})`);
});

test('advice is followed where legal and junk is ignored', () => {
  const advice = parseBuildAdvice({
    priorities: ['flak', 'nonsense', 'core', 42],
    upgrades: ['cannon'],
    army: { wasp: 2, dragon: 9, trooper: -3 },
    taunt: 'Your walls look\u0007 delicious <b>',
  })!;
  assert.deepEqual(advice.priorities, ['flak']);
  assert.deepEqual(advice.army, { wasp: 2 });
  assert.equal(advice.taunt, 'Your walls look delicious b');
  const s = build(game(), 'ai', advice);
  assert.ok(s.players.ai!.base.some((b) => b.kind === 'flak'));
  assert.equal(parseBuildAdvice('not json'), null);
  assert.equal(parseBuildAdvice({}), null);
});

test('raid advice parsing', () => {
  assert.deepEqual(parseRaidAdvice({ side: 'east', style: 'RUSH', taunt: 'hi there' }), { side: 'E', style: 'rush', taunt: 'hi there' });
  assert.deepEqual(parseRaidAdvice({ side: 'N', style: '??' }), { side: 'N', style: 'tank', taunt: null });
  assert.equal(parseRaidAdvice({ side: 'up' }), null);
  assert.equal(cleanTaunt('x'.repeat(500))!.length, 110);
});

test('raid plans land on legal tiles and do damage', () => {
  let s = build(build(game(), 'me'), 'ai');
  assert.equal(s.phase, 'battle');
  const r = s.raids.find((x) => x.attacker === 'ai')!;
  for (const level of ['easy', 'normal', 'hard'] as const) {
    const { plan, result } = planRaid(r, level, null);
    assert.ok(plan.length > 0);
    for (const d of plan) assert.ok(canDrop(r.base, d.x, d.y), `${level}: legal drop at ${d.x},${d.y}`);
    if (level !== 'easy') assert.ok(result!.destruction > 0, `${level} plan does damage`);
  }
  for (const side of ['N', 'E', 'S', 'W'] as const) {
    const p = entryPoint(r.base, side);
    assert.ok(p && canDrop(r.base, p[0], p[1]));
  }
  s = raid(s, 'ai');
  assert.ok(s.raids.find((x) => x.attacker === 'ai')!.drops.length > 0);
});

test('a full 5-round match with the planner on both seats finishes cleanly', () => {
  for (const heroes of [['sun', 'rust'], ['micro', 'forge'], ['viper', 'axiom']] as [HeroId, HeroId][]) {
    let s = game(heroes);
    let guard = 0;
    while (s.phase !== 'over' && guard++ < 40) {
      if (s.phase === 'build') s = build(build(s, 'me'), 'ai');
      else if (s.phase === 'battle') s = applyTimeout(raid(raid(s, 'me', 'easy'), 'ai', 'hard'), s.deadline!);
      else s = applyTimeout(s, s.deadline!);
    }
    assert.equal(s.phase, 'over', `${heroes} finished`);
    assert.ok(s.winners!.length >= 1);
    assert.ok(s.players.ai!.destructionTotal > 0 && s.players.me!.destructionTotal > 0);
  }
});
