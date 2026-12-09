import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  act,
  applyTimeout,
  armySpace,
  capacity,
  DREAD,
  dreadBase,
  EngineError,
  newGame,
  pairings,
  type GameState,
} from '../src/domain/engine.ts';
import { compareRaids, createSim, resolveBattle, runTo, type Building } from '../src/domain/battle.ts';
import { BATTLE_TICKS, GAME_ROUNDS, START_CREDITS, TICK_MS, TIMERS, WIN_BONUS, canDrop } from '../src/shared/siege.ts';

const T0 = 1_000_000;

const game = (n = 2) =>
  newGame(
    [
      { id: 'a', name: 'Ana', hero: 'sun' },
      { id: 'b', name: 'Ben', hero: 'rust' },
      { id: 'c', name: 'Cy', hero: 'thunder' },
      { id: 'd', name: 'Dee', hero: 'arrow' },
    ].slice(0, n) as never,
    T0,
  );

/** Everyone presses ready: the battle starts at `now`. */
function toBattle(s: GameState, now = T0): GameState {
  for (const id of s.order) s = act(s, id, { t: 'ready', ready: true }, now);
  return s;
}

/** Build a Hangar (Sun Regent pays ₡160) so the player can train. */
const withHangar = (s: GameState, id: string) => act(s, id, { t: 'place', kind: 'hangar', x: 5, y: 19 }, T0);

/** Let every timer run out until the phase changes. */
const timeout = (s: GameState) => applyTimeout(s, s.deadline!);

test('a new siege: starter base, credits, a build phase on a timer', () => {
  const s = game();
  assert.equal(s.kind, 'siege');
  assert.equal(s.phase, 'build');
  assert.equal(s.round, 1);
  assert.equal(s.deadline, T0 + TIMERS.firstBuild);
  const a = s.players.a!;
  assert.equal(a.credits, START_CREDITS);
  // Only the great hall stands at the start, in the middle of the field.
  assert.deepEqual(a.base, [{ id: 1, kind: 'core', level: 1, x: 12, y: 12 }]);
  assert.equal(s.v, 2);
  assert.throws(() => newGame([{ id: 'a', name: 'A', hero: 'sun' }], T0), EngineError);
});

test('building: placement rules, limits, upgrades gated by the core, selling', () => {
  let s = game();
  // Sun Regent: 20% off.
  s = act(s, 'a', { t: 'place', kind: 'cannon', x: 4, y: 4 }, T0);
  s = act(s, 'a', { t: 'place', kind: 'cannon', x: 22, y: 4 }, T0);
  s = act(s, 'a', { t: 'place', kind: 'cannon', x: 19, y: 12 }, T0);
  assert.equal(s.players.a!.credits, START_CREDITS - 3 * 176);
  assert.throws(() => act(s, 'a', { t: 'place', kind: 'mine', x: 5, y: 5 }, T0), /taken/); // overlaps the 2×2 cannon
  assert.throws(() => act(s, 'a', { t: 'place', kind: 'mine', x: 1, y: 5 }, T0), /inside the base/);
  assert.throws(() => act(s, 'a', { t: 'place', kind: 'mine', x: 14, y: 14 }, T0), /taken/); // the 4×4 core
  // Core level 1 allows 3 cannons.
  assert.throws(() => act(s, 'a', { t: 'place', kind: 'cannon', x: 4, y: 22 }, T0), /Omega Core/);
  const cannon = s.players.a!.base.find((b) => b.kind === 'cannon')!;
  assert.throws(() => act(s, 'a', { t: 'upgrade', id: cannon.id }, T0), /Omega Core first/);
  const core = s.players.a!.base.find((b) => b.kind === 'core')!;
  s = act(s, 'a', { t: 'upgrade', id: core.id }, T0);
  s = act(s, 'a', { t: 'upgrade', id: cannon.id }, T0);
  assert.equal(s.players.a!.base.find((b) => b.id === cannon.id)!.level, 2);
  const cost2 = 176 + 320;
  assert.throws(() => act(s, 'a', { t: 'sell', id: core.id }, T0), /cannot be sold/);
  const before = s.players.a!.credits;
  s = act(s, 'a', { t: 'sell', id: cannon.id }, T0);
  assert.equal(s.players.a!.credits, before + Math.floor(cost2 * 0.5));
  // Moving is free and checks the spot.
  s = act(s, 'a', { t: 'move', id: core.id, x: 3, y: 9 }, T0);
  assert.deepEqual([s.players.a!.base.find((b) => b.id === core.id)!.x, s.players.a!.base.find((b) => b.id === core.id)!.y], [3, 9]);
  assert.throws(() => act(s, 'a', { t: 'move', id: core.id, x: 22, y: 22 }, T0), /inside the base/);
});

test('training fills hangar space; untraining refunds', () => {
  let s = game();
  assert.equal(capacity(s.players.a!), 0);
  assert.throws(() => act(s, 'a', { t: 'train', unit: 'trooper', n: 1 }, T0), /hangar space/);
  s = withHangar(s, 'a');
  const a = s.players.a!;
  assert.equal(capacity(a), 12);
  s = act(s, 'a', { t: 'train', unit: 'titan', n: 2 }, T0);
  s = act(s, 'a', { t: 'train', unit: 'ram', n: 1 }, T0);
  assert.equal(armySpace(s.players.a!.army), 12);
  assert.throws(() => act(s, 'a', { t: 'train', unit: 'trooper', n: 1 }, T0), /hangar space/);
  s = act(s, 'a', { t: 'untrain', unit: 'titan', n: 1 }, T0);
  assert.equal(s.players.a!.credits, START_CREDITS - 160 - 120 - 50);
  assert.equal(capacity({ base: s.players.a!.base, hero: 'micro' }), 17);
});

test('all ready → battle; two players raid each other at the same time', () => {
  let s = game();
  s = act(s, 'a', { t: 'ready', ready: true }, T0);
  assert.equal(s.phase, 'build');
  s = act(s, 'b', { t: 'ready', ready: true }, T0 + 5);
  assert.equal(s.phase, 'battle');
  assert.equal(s.phaseStartedAt, T0 + 5);
  assert.deepEqual(
    s.raids.map((r) => [r.attacker, r.defender]),
    [
      ['a', 'b'],
      ['b', 'a'],
    ],
  );
  assert.throws(() => act(s, 'a', { t: 'place', kind: 'mine', x: 2, y: 2 }, T0 + 6), /between raids/);
});

test('round-robin pairings; the odd player out raids Baron Dread', () => {
  const four = ['a', 'b', 'c', 'd'];
  const met = new Set<string>();
  for (let r = 1; r <= 3; r++) {
    const pairs = pairings(four, r);
    assert.equal(pairs.length, 2);
    for (const [x, y] of pairs) met.add([x, y].sort().join());
  }
  assert.equal(met.size, 6); // everyone meets everyone once in three rounds
  const three = pairings(['a', 'b', 'c'], 1);
  assert.ok(three.some(([, y]) => y === DREAD));
  let s = toBattle(game(3));
  assert.equal(s.raids.length, 3);
  assert.equal(s.raids.find((r) => r.defender === DREAD)!.base.length, dreadBase(1).length);
});

test('drops: open ground only, from the army, hero once, stamped with the raid clock', () => {
  let s = withHangar(game(), 'a');
  s = act(s, 'a', { t: 'train', unit: 'trooper', n: 4 }, T0);
  s = toBattle(s, T0 + 1000);
  // Right next to Ben's core (12..15): not allowed. Open ground inside the base is fine.
  assert.throws(() => act(s, 'a', { t: 'drop', unit: 'trooper', x: 11, y: 13, n: 1 }, T0 + 1000), /open ground/);
  assert.throws(() => act(s, 'a', { t: 'drop', unit: 'trooper', x: 28, y: 3, n: 1 }, T0 + 1000), /open ground/);
  assert.ok(canDrop(s.raids[0]!.base, 22, 22));
  assert.throws(() => act(s, 'a', { t: 'drop', unit: 'ranger', x: 0, y: 0, n: 1 }, T0 + 1000), /left/);
  s = act(s, 'a', { t: 'drop', unit: 'trooper', x: 0, y: 3, n: 3 }, T0 + 1000 + 25 * TICK_MS);
  const raid = s.raids.find((r) => r.attacker === 'a')!;
  assert.equal(raid.army.trooper, 1);
  assert.deepEqual(raid.drops[0], { tick: 26, unit: 'trooper', x: 0, y: 3, n: 3 });
  s = act(s, 'a', { t: 'drop', unit: 'hero', x: 27, y: 27, n: 1 }, T0 + 1000);
  assert.throws(() => act(s, 'a', { t: 'drop', unit: 'hero', x: 27, y: 26, n: 1 }, T0 + 1000), /already/);
  assert.throws(() => act(s, 'a', { t: 'drop', unit: 'trooper', x: 0, y: 3, n: 1 }, T0 + 1000 + BATTLE_TICKS * TICK_MS), /over/);
});

const plainBase = (): Building[] => [
  { id: 1, kind: 'core', level: 1, x: 12, y: 12 },
  { id: 2, kind: 'mine', level: 1, x: 7, y: 7 },
  { id: 3, kind: 'cannon', level: 1, x: 17, y: 13 },
  { id: 4, kind: 'hangar', level: 1, x: 6, y: 18 },
];

test('battle sim: deterministic, troops destroy buildings, defenses kill troops', () => {
  const setup = {
    base: plainBase(),
    defenderHero: null,
    attackerHero: 'sun' as const,
    drops: [
      { tick: 1, unit: 'trooper' as const, x: 4, y: 12, n: 5 },
      { tick: 1, unit: 'hero' as const, x: 4, y: 13, n: 1 },
      { tick: 5, unit: 'ranger' as const, x: 4, y: 14, n: 5 },
    ],
  };
  const r1 = resolveBattle(setup);
  const r2 = resolveBattle(structuredClone(setup));
  assert.deepEqual(r1, r2);
  assert.ok(r1.destruction > 0, `some destruction (${r1.destruction}%)`);
  // Nothing dropped: nothing destroyed.
  assert.deepEqual(resolveBattle({ ...setup, drops: [] }), { destruction: 0, doneTick: 0, coreDown: false });
  // Defenses fire back.
  const sim = runTo(createSim({ ...setup, drops: [{ tick: 1, unit: 'ranger', x: 23, y: 13, n: 1 }] }));
  assert.ok(sim.units.every((u) => !u.alive), 'a lone ranger dies');
});

test('Barriers block the way; Ram Drones open them', () => {
  const walls: Building[] = [];
  let id = 10;
  for (let x = 11; x <= 16; x++) for (const y of [11, 16]) walls.push({ id: id++, kind: 'wall', level: 1, x, y });
  for (let y = 12; y <= 15; y++) for (const x of [11, 16]) walls.push({ id: id++, kind: 'wall', level: 1, x, y });
  const base: Building[] = [{ id: 1, kind: 'core', level: 1, x: 12, y: 12 }, ...walls];
  const troopers = [
    { tick: 1, unit: 'trooper' as const, x: 6, y: 13, n: 5 },
    { tick: 1, unit: 'trooper' as const, x: 6, y: 14, n: 5 },
  ];
  const slow = resolveBattle({ base, defenderHero: null, attackerHero: 'sun', drops: troopers });
  const rammed = resolveBattle({
    base,
    defenderHero: null,
    attackerHero: 'sun',
    drops: [{ tick: 1, unit: 'ram', x: 6, y: 13, n: 2 }, ...troopers],
  });
  assert.equal(rammed.destruction, 100);
  assert.ok(slow.destruction < 100 || rammed.doneTick < slow.doneTick, 'rams make it faster');
});

test('the defending hero fights raiders on its own base', () => {
  const setup = {
    base: plainBase().filter((b) => b.kind !== 'cannon'),
    defenderHero: null,
    attackerHero: 'sun' as const,
    drops: [{ tick: 1, unit: 'trooper' as const, x: 18, y: 18, n: 5 }],
  };
  const unguarded = runTo(createSim(setup));
  const guarded = runTo(createSim({ ...setup, defenderHero: 'rust' }));
  assert.ok(guarded.guard, 'the guard is posted');
  const alive = (sim: typeof guarded) => sim.units.filter((u) => u.alive).length;
  assert.ok(alive(guarded) < alive(unguarded) || guarded.destruction < unguarded.destruction, 'the guard makes the raid harder');
  assert.ok(guarded.guard!.hp < guarded.guard!.maxHp, 'troops fight back');
});

test('Spark Traps are hidden, go off once and hurt troops nearby', () => {
  const base: Building[] = [...plainBase(), { id: 9, kind: 'trap', level: 1, x: 5, y: 15 }];
  const drops = [{ tick: 1, unit: 'trooper' as const, x: 5, y: 13, n: 3 }];
  const sim = runTo(createSim({ base, defenderHero: null, attackerHero: 'sun', drops }), 80);
  const trap = sim.buildings.find((b) => b.kind === 'trap')!;
  assert.equal(trap.alive, false);
  assert.ok(sim.units.some((u) => u.hp < u.maxHp), 'the blast hurt someone');
  assert.equal(sim.total, 4, 'traps do not count toward destruction');
  assert.ok(canDrop(base, 5, 15), 'traps do not block drops');
});

test('duel winner: felling the core first, then deeper raid, then the faster one', () => {
  assert.equal(compareRaids({ destruction: 40, doneTick: 400, coreDown: true }, { destruction: 90, doneTick: 100, coreDown: false }), 1);
  assert.equal(compareRaids({ destruction: 80, doneTick: 400, coreDown: true }, { destruction: 60, doneTick: 100, coreDown: false }), 1);
  assert.equal(compareRaids({ destruction: 100, doneTick: 300, coreDown: true }, { destruction: 100, doneTick: 250, coreDown: true }), -1);
  assert.equal(compareRaids({ destruction: 0, doneTick: 0, coreDown: false }, { destruction: 0, doneTick: 0, coreDown: false }), 0);
});

test('a raid resolves into a crown, a bonus and loot', () => {
  let s = withHangar(game(), 'a');
  s = act(s, 'a', { t: 'train', unit: 'trooper', n: 10 }, T0);
  s = toBattle(s, T0);
  for (const y of [3, 6, 9, 12]) {
    s = act(s, 'a', { t: 'drop', unit: 'trooper', x: 0, y, n: 2 }, T0 + 100);
  }
  s = act(s, 'a', { t: 'drop', unit: 'hero', x: 0, y: 8, n: 1 }, T0 + 100);
  s = timeout(s); // battle → results
  assert.equal(s.phase, 'results');
  const ra = s.raids.find((r) => r.attacker === 'a')!;
  assert.ok(ra.result!.destruction > 0);
  assert.equal(s.duels[0]!.winner, 'a');
  assert.equal(s.players.a!.crowns, 1);
  assert.equal(s.players.a!.army.trooper, 2, 'undropped troops go home');
  assert.equal(s.players.a!.credits, START_CREDITS - 160 - 200 + WIN_BONUS + ra.loot);
  assert.equal(s.players.b!.credits, START_CREDITS - ra.loot);
});

test(`a match lasts ${GAME_ROUNDS} rounds; most crowns wins the pot`, () => {
  let s = withHangar(game(), 'a');
  let rounds = 0;
  for (let guard = 0; guard < 100 && s.phase !== 'over'; guard++) {
    if (s.phase === 'build') {
      rounds += 1;
      if (s.players.a!.credits >= 200 && s.players.a!.army.trooper === 0) s = act(s, 'a', { t: 'train', unit: 'trooper', n: 10 }, s.phaseStartedAt);
      s = toBattle(s, s.phaseStartedAt + 10);
      continue;
    }
    if (s.phase === 'battle') {
      const raid = s.raids.find((r) => r.attacker === 'a')!;
      if (raid.army.trooper > 0) s = act(s, 'a', { t: 'drop', unit: 'trooper', x: 0, y: 7, n: 5 }, s.phaseStartedAt);
      s = act(s, 'a', { t: 'drop', unit: 'hero', x: 0, y: 8, n: 1 }, s.phaseStartedAt);
    }
    s = timeout(s);
  }
  assert.equal(s.phase, 'over');
  assert.equal(rounds, GAME_ROUNDS);
  assert.deepEqual(s.winners, ['a']);
  assert.equal(s.players.a!.placement, 1);
  assert.equal(s.players.b!.placement, 2);
  assert.ok(s.players.b!.credits > 0, 'income keeps flowing');
});
