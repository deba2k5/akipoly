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
  placementError,
  SIEGE_VERSION,
  type GameState,
} from '../src/domain/engine.ts';
import { compareRaids, createSim, resolveBattle, runTo, step, type Building } from '../src/domain/battle.ts';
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
  assert.equal(s.v, SIEGE_VERSION);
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

// ---------------------------------------------------------------- new troops and buildings

const core = (): Building => ({ id: 1, kind: 'core', level: 1, x: 12, y: 12 });

test('Sky Wasps fly over Barriers and ignore Pulse Cannons; Flak Batteries shoot them down', () => {
  // The core is fully walled in: walkers must break a Barrier, fliers just go.
  const walls: Building[] = [];
  let id = 10;
  for (let x = 11; x <= 16; x++) walls.push({ id: id++, kind: 'wall', level: 3, x, y: 11 }, { id: id++, kind: 'wall', level: 3, x, y: 16 });
  for (let y = 12; y <= 15; y++) walls.push({ id: id++, kind: 'wall', level: 3, x: 11, y }, { id: id++, kind: 'wall', level: 3, x: 16, y });
  const base = [core(), ...walls, { id: 2, kind: 'cannon' as const, level: 3, x: 18, y: 13 }];
  const drops = [{ tick: 1, unit: 'wasp' as const, x: 4, y: 13, n: 2 }];
  const sim = runTo(createSim({ base, defenderHero: null, attackerHero: 'sun', drops }), 120);
  const wasps = sim.units.filter((u) => u.kind === 'wasp');
  assert.ok(wasps.every((u) => u.alive && u.hp === u.maxHp), 'the cannon never fired at them');
  assert.ok(sim.buildings.filter((b) => b.kind === 'wall').every((b) => b.alive), 'no Barrier was broken');
  assert.ok(sim.buildings.find((b) => b.kind === 'core')!.hp < sim.buildings.find((b) => b.kind === 'core')!.maxHp, 'they reached the core');

  const flakBase = [...base, { id: 3, kind: 'flak' as const, level: 3, x: 7, y: 13 }];
  const shot = runTo(createSim({ base: flakBase, defenderHero: null, attackerHero: 'sun', drops }), 120);
  assert.ok(shot.units.filter((u) => u.kind === 'wasp').some((u) => !u.alive), 'flak brings wasps down');

  // …and flak ignores walkers.
  const walkers = runTo(createSim({ base: flakBase, defenderHero: null, attackerHero: 'sun', drops: [{ tick: 1, unit: 'trooper', x: 4, y: 13, n: 1 }] }), 60);
  assert.ok(!walkers.buildings.find((b) => b.kind === 'flak')!.target, 'flak never locks on to a trooper');
});

test('Sky Mines only go off under fliers; Spark Traps only under walkers', () => {
  const base: Building[] = [core(), { id: 2, kind: 'airmine', level: 1, x: 8, y: 13 }, { id: 3, kind: 'trap', level: 1, x: 8, y: 14 }];
  const air = runTo(createSim({ base, defenderHero: null, attackerHero: 'sun', drops: [{ tick: 1, unit: 'wasp', x: 4, y: 13, n: 1 }] }), 80);
  assert.equal(air.buildings.find((b) => b.kind === 'airmine')!.alive, false, 'sky mine went off');
  assert.equal(air.buildings.find((b) => b.kind === 'trap')!.alive, true, 'spark trap stayed hidden');
  const ground = runTo(createSim({ base, defenderHero: null, attackerHero: 'sun', drops: [{ tick: 1, unit: 'titan', x: 4, y: 14, n: 1 }] }), 80);
  assert.equal(ground.buildings.find((b) => b.kind === 'airmine')!.alive, true, 'sky mine ignores walkers');
  assert.equal(ground.buildings.find((b) => b.kind === 'trap')!.alive, false, 'spark trap went off');
});

test('Field Medics never attack but keep troops alive; Looters go for mines first', () => {
  const base: Building[] = [core(), { id: 2, kind: 'cannon', level: 1, x: 17, y: 13 }, { id: 3, kind: 'mine', level: 1, x: 20, y: 20 }];
  const titan = [{ tick: 1, unit: 'titan' as const, x: 22, y: 13, n: 1 }];
  const alone = runTo(createSim({ base, defenderHero: null, attackerHero: 'sun', drops: titan }), 200);
  const healed = runTo(createSim({ base, defenderHero: null, attackerHero: 'sun', drops: [...titan, { tick: 1, unit: 'medic', x: 23, y: 13, n: 1 }] }), 200);
  const hp = (s: typeof alone) => s.units.find((u) => u.kind === 'titan')!.hp;
  assert.ok(hp(healed) > hp(alone), `healed titan ${hp(healed)} > ${hp(alone)}`);

  const medicOnly = runTo(createSim({ base, defenderHero: null, attackerHero: 'sun', drops: [{ tick: 1, unit: 'medic', x: 22, y: 13, n: 1 }] }));
  assert.equal(medicOnly.destruction, 0, 'medics deal no damage');

  const loot = createSim({ base, defenderHero: null, attackerHero: 'sun', drops: [{ tick: 1, unit: 'looter', x: 22, y: 13, n: 1 }] });
  step(loot);
  step(loot);
  assert.equal(loot.units[0]!.target, 3, 'the looter heads for the mine, not the closer cannon');
});

test('Prism Beam burns hotter the longer it holds a target, and unlocks at core level 2', () => {
  const base: Building[] = [core(), { id: 2, kind: 'prism', level: 1, x: 17, y: 13 }];
  const sim = createSim({ base, defenderHero: null, attackerHero: 'sun', drops: [{ tick: 1, unit: 'titan', x: 21, y: 13, n: 1 }] });
  const hits: number[] = [];
  let last = -1;
  for (let i = 0; i < 80; i++) {
    step(sim);
    const t = sim.units[0]!;
    if (last >= 0 && t.hp < last) hits.push(last - t.hp);
    last = t.hp;
  }
  assert.ok(hits.length >= 4, 'the beam fired');
  assert.ok(hits[hits.length - 1]! > hits[0]!, `damage ramps: ${hits[0]} → ${hits[hits.length - 1]}`);

  let s = game();
  assert.equal(placementError(s.players.a!.base, 'prism', 4, 4), null);
  assert.throws(() => act(s, 'a', { t: 'place', kind: 'prism', x: 4, y: 4 }, T0), EngineError, 'locked at core level 1');
  s = act(s, 'a', { t: 'upgrade', id: 1 }, T0);
  s = act(s, 'a', { t: 'place', kind: 'prism', x: 4, y: 4 }, T0);
  assert.equal(s.players.a!.base.filter((b) => b.kind === 'prism').length, 1);
});

test('the new troops can be trained and dropped', () => {
  let s = withHangar(withHangar(game(), 'a'), 'b');
  s = act(s, 'a', { t: 'place', kind: 'hangar', x: 9, y: 19 }, T0);
  for (const unit of ['looter', 'medic', 'wasp'] as const) s = act(s, 'a', { t: 'train', unit, n: 1 }, T0);
  assert.equal(armySpace(s.players.a!.army), 1 + 3 + 4);
  s = toBattle(s, T0);
  for (const [i, unit] of (['looter', 'medic', 'wasp'] as const).entries()) s = act(s, 'a', { t: 'drop', unit, x: 0, y: 3 + i * 3, n: 1 }, T0 + 100);
  const raid = s.raids.find((r) => r.attacker === 'a')!;
  assert.equal(raid.drops.length, 3);
});

// ---------------------------------------------------------------- round three: more troops and buildings

test('Frost Tower chills troops: they cover less ground', () => {
  const far = (base: Building[]) => {
    const sim = runTo(createSim({ base, defenderHero: null, attackerHero: 'sun', drops: [{ tick: 1, unit: 'titan', x: 2, y: 13, n: 1 }] }), 40);
    return sim.units[0]!.x;
  };
  const plain = far([core()]);
  const frosty = far([core(), { id: 2, kind: 'frost', level: 1, x: 5, y: 17 }]);
  assert.ok(frosty < plain, `chilled titan got to x=${frosty}, unchilled to x=${plain}`);
});

test('a Bulwark draws the fire of defenses in range', () => {
  const base: Building[] = [core(), { id: 2, kind: 'cannon', level: 1, x: 8, y: 13 }];
  const sim = createSim({
    base,
    defenderHero: null,
    attackerHero: 'sun',
    drops: [
      { tick: 1, unit: 'trooper', x: 3, y: 13, n: 1 },
      { tick: 1, unit: 'bulwark', x: 2, y: 16, n: 1 },
    ],
  });
  runTo(sim, 30);
  const cannon = sim.buildings.find((b) => b.kind === 'cannon')!;
  const bulwark = sim.units.find((u) => u.kind === 'bulwark')!;
  assert.equal(cannon.target, bulwark.id, 'the cannon shoots the Bulwark, not the closer trooper');
  assert.equal(sim.units.find((u) => u.kind === 'trooper')!.hp, sim.units.find((u) => u.kind === 'trooper')!.maxHp);
});

test('an Aegis Generator shields the buildings around it', () => {
  const hit = (base: Building[]) => {
    const sim = runTo(createSim({ base, defenderHero: null, attackerHero: 'sun', drops: [{ tick: 1, unit: 'trooper', x: 9, y: 13, n: 5 }] }), 120);
    const c = sim.buildings.find((b) => b.kind === 'core')!;
    return c.maxHp - c.hp;
  };
  const bare = hit([core()]);
  const shielded = hit([core(), { id: 2, kind: 'aegis', level: 1, x: 18, y: 13 }]);
  assert.ok(shielded < bare, `shielded core took ${shielded}, bare core ${bare}`);
});

test('Blast Blimps fly over Barriers and bomb with splash; Marksmen hit from range', () => {
  const walls: Building[] = [];
  let id = 10;
  for (let y = 3; y <= 24; y++) walls.push({ id: id++, kind: 'wall', level: 3, x: 6, y });
  const base: Building[] = [core(), { id: 2, kind: 'cannon', level: 1, x: 8, y: 12 }, { id: 3, kind: 'mine', level: 1, x: 8, y: 14 }, ...walls];
  const sim = runTo(createSim({ base, defenderHero: null, attackerHero: 'sun', drops: [{ tick: 1, unit: 'blimp', x: 2, y: 13, n: 1 }] }), 200);
  assert.ok(sim.buildings.filter((b) => b.kind === 'wall').every((b) => b.alive), 'flew over the Barriers');
  assert.ok(sim.buildings.find((b) => b.kind === 'cannon')!.hp < sim.buildings.find((b) => b.kind === 'cannon')!.maxHp, 'bombed the cannon');
  assert.ok(sim.buildings.find((b) => b.kind === 'mine')!.hp < sim.buildings.find((b) => b.kind === 'mine')!.maxHp, 'the splash hit the mine next to it');

  const ms = createSim({ base: [core(), { id: 2, kind: 'cannon', level: 1, x: 12, y: 3 }], defenderHero: null, attackerHero: 'sun', drops: [{ tick: 1, unit: 'marksman', x: 13, y: 0, n: 1 }] });
  let firstHitAt: number | null = null;
  for (let i = 0; i < 60 && firstHitAt === null; i++) {
    runTo(ms, ms.tick + 1);
    if (ms.buildings.find((b) => b.kind === 'cannon')!.hp < ms.buildings.find((b) => b.kind === 'cannon')!.maxHp) firstHitAt = ms.tick;
  }
  assert.ok(firstHitAt !== null, 'the marksman hit the cannon');
});
