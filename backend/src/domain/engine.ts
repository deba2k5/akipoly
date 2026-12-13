/**
 * AKIPOLY: DOOMSDAY — Siege engine. Pure and deterministic.
 *
 * No I/O and no clock of its own: every function takes the current state and
 * `now` and returns a new state (the input is never mutated). The service
 * stores the result as games.state and mirrors `deadline` into the scheduler.
 *
 *   build  (everyone edits their own base and trains troops at the same time)
 *     → battle  (paired players raid each other's base simultaneously)
 *     → results (crowns and loot) → next round's build … → over
 *
 * Raids are scored by domain/battle.ts from the defender's base snapshot and
 * the timestamped drops, so the outcome never depends on who watched what.
 */
import {
  BATTLE_TICKS,
  BUILDINGS,
  DREAD_WIN_AT,
  GAME_ROUNDS,
  HEROES,
  LOOT_RATE,
  MAX_DROP,
  MAX_LEVEL,
  ROUND_INCOME,
  SELL_REFUND,
  START_CREDITS,
  TICK_MS,
  TIMERS,
  TROOP_KINDS,
  UNITS,
  WIN_BONUS,
  buildCost,
  heroMods,
  canDrop,
  inBuildArea,
  type BuildingKind,
  type HeroId,
  type TroopKind,
  type UnitKind,
} from '../shared/siege.js';
import { compareRaids, resolveBattle, type BattleResult, type Building, type Drop } from './battle.js';

export type { Building, Drop, BattleResult };

export class EngineError extends Error {}
const fail = (message: string): never => {
  throw new EngineError(message);
};

/** Baron Dread's outpost: the odd player out raids it. */
export const DREAD = 'dread';

/** Bumped when the field or rules change shape; older live games are wound up. */
export const SIEGE_VERSION = 3;

// ---------------------------------------------------------------- state

export type Phase = 'build' | 'battle' | 'results' | 'over';
export type Army = Record<TroopKind, number>;

export interface Player {
  id: string;
  name: string;
  hero: HeroId;
  credits: number;
  base: Building[];
  nextId: number;
  army: Army;
  crowns: number;
  /** Sum of the destruction of every raid this player made. */
  destructionTotal: number;
  /** Done building for this round. */
  ready: boolean;
  /** Credits earned at the start of the current round. */
  lastIncome: number;
  placement: number | null;
}

export interface Raid {
  attacker: string;
  /** Player id or DREAD. */
  defender: string;
  /** Defender's base as it stood when the battle began. */
  base: Building[];
  defenderHero: HeroId | null;
  attackerHero: HeroId;
  /** Troops still in the attacker's hangars for this raid. */
  army: Army;
  heroReady: boolean;
  drops: Drop[];
  result: BattleResult | null;
  /** Credits taken from the defender. */
  loot: number;
}

export interface Duel {
  a: string;
  /** Player id or DREAD. */
  b: string;
  /** Winner's id, or null for a draw / a failed raid on Dread. */
  winner: string | null;
}

export type LogKind = 'info' | 'build' | 'battle' | 'crown' | 'loot';

export interface LogLine {
  n: number;
  kind: LogKind;
  text: string;
}

export interface GameState {
  kind: 'siege';
  /** Rules version (see SIEGE_VERSION). */
  v?: number;
  phase: Phase;
  round: number;
  rounds: number;
  order: string[];
  players: Record<string, Player>;
  /** Epoch ms the current phase began (raid tick 0 for battles). */
  phaseStartedAt: number;
  /** Epoch ms the phase timer runs out. */
  deadline: number | null;
  raids: Raid[];
  duels: Duel[];
  winners: string[] | null;
  log: LogLine[];
  logSeq: number;
  /** Practice match: this seat is played by the server's AI. */
  ai?: { id: string; level: AiLevel };
}

export type AiLevel = 'easy' | 'normal' | 'hard';

export type Action =
  | { t: 'place'; kind: BuildingKind; x: number; y: number }
  | { t: 'move'; id: number; x: number; y: number }
  | { t: 'upgrade'; id: number }
  | { t: 'sell'; id: number }
  | { t: 'train'; unit: TroopKind; n: number }
  | { t: 'untrain'; unit: TroopKind; n: number }
  | { t: 'ready'; ready: boolean }
  | { t: 'drop'; unit: UnitKind; x: number; y: number; n: number };

// ---------------------------------------------------------------- helpers

const clone = <T>(v: T): T => structuredClone(v);
const emptyArmy = (): Army => Object.fromEntries(TROOP_KINDS.map((k) => [k, 0])) as Army;

/** Add a line to the game log (the AI uses this to talk). Mutates `s`. */
export function addLog(s: GameState, kind: LogKind, text: string) {
  log(s, kind, text);
}

function log(s: GameState, kind: LogKind, text: string) {
  s.logSeq += 1;
  s.log.push({ n: s.logSeq, kind, text });
  if (s.log.length > 60) s.log.splice(0, s.log.length - 60);
}

const nameOf = (s: GameState, id: string) => (id === DREAD ? "Baron Dread's outpost" : (s.players[id]?.name ?? 'someone'));

export const playerIds = (s: GameState) => s.order;

export const coreLevel = (base: Building[]) => base.find((b) => b.kind === 'core')?.level ?? 1;

export const countOf = (base: Building[], kind: BuildingKind) => base.filter((b) => b.kind === kind).length;

export const limitOf = (base: Building[], kind: BuildingKind) => BUILDINGS[kind].limit[coreLevel(base) - 1]!;

export function capacity(p: Pick<Player, 'base' | 'hero'>): number {
  let cap = heroMods(p.hero).capacity;
  for (const b of p.base) if (b.kind === 'hangar') cap += BUILDINGS.hangar.levels[b.level - 1]!.capacity!;
  return cap;
}

export const armySpace = (army: Army) => TROOP_KINDS.reduce((n, k) => n + army[k] * UNITS[k].space, 0);

export function incomeOf(p: Pick<Player, 'base' | 'hero'>): number {
  let mines = 0;
  for (const b of p.base) if (b.kind === 'mine') mines += BUILDINGS.mine.levels[b.level - 1]!.income!;
  return ROUND_INCOME + Math.round(mines * heroMods(p.hero).income);
}

/** Credits spent on a building so far (all its levels). */
export function spentOn(b: Building, hero: HeroId): number {
  let n = 0;
  for (let l = 1; l <= b.level; l++) n += buildCost(b.kind, l, hero);
  return n;
}

/** Why `kind` can't go at (x, y) on this base, or null if it can. `ignore` = a building being moved. */
export function placementError(base: Building[], kind: BuildingKind, x: number, y: number, ignore?: number): string | null {
  const size = BUILDINGS[kind].size;
  for (let dx = 0; dx < size; dx++) {
    for (let dy = 0; dy < size; dy++) {
      if (!inBuildArea(x + dx, y + dy)) return 'build inside the base area';
    }
  }
  for (const b of base) {
    if (b.id === ignore) continue;
    const s = BUILDINGS[b.kind].size;
    if (x < b.x + s && b.x < x + size && y < b.y + s && b.y < y + size) return 'that spot is taken';
  }
  return null;
}

/** Round-robin pairing for a round (1-based). An odd player out raids Baron Dread. */
export function pairings(order: string[], round: number): [string, string][] {
  const arr = [...order];
  if (arr.length % 2) arr.push(DREAD);
  const m = arr.length;
  const rest = arr.slice(1);
  const k = (round - 1) % (m - 1);
  const rot = [...rest.slice(rest.length - k), ...rest.slice(0, rest.length - k)];
  const full = [arr[0]!, ...rot];
  const pairs: [string, string][] = [];
  for (let i = 0; i < m / 2; i++) {
    const a = full[i]!;
    const b = full[m - 1 - i]!;
    pairs.push(a === DREAD ? [b, a] : [a, b]);
  }
  return pairs;
}

/** Lay a Barrier ring around a rect [x0..x1] × [y0..y1] (inclusive, tile coords). */
function ring(add: (kind: BuildingKind, x: number, y: number, level?: number) => void, x0: number, y0: number, x1: number, y1: number, level?: number) {
  for (let x = x0; x <= x1; x++) {
    add('wall', x, y0, level);
    add('wall', x, y1, level);
  }
  for (let y = y0 + 1; y < y1; y++) {
    add('wall', x0, y, level);
    add('wall', x1, y, level);
  }
}

/** Baron Dread's outpost, tougher every round. */
export function dreadBase(round: number): Building[] {
  const lvl = Math.min(MAX_LEVEL, 1 + Math.floor((round - 1) / 3));
  const base: Building[] = [];
  let id = 1;
  const add = (kind: BuildingKind, x: number, y: number, level = lvl) => {
    base.push({ id: id++, kind, level, x, y });
  };
  add('core', 12, 12);
  add('cannon', 8, 12);
  add('cannon', 18, 14);
  if (round >= 2) add('cannon', 13, 18);
  if (round >= 3) add('coil', 13, 8);
  if (round >= 3) add('lance', 18, 9);
  if (round >= 4) add('mortar', 8, 17);
  if (round >= 3) add('flak', 8, 8);
  if (round >= 5) add('prism', 18, 18);
  if (round >= 2) add('frost', 18, 6);
  if (round >= 4) add('flame', 5, 13);
  if (round >= 5) add('aegis', 8, 15);
  add('mine', 5, 5, 1);
  add('mine', 21, 21, 1);
  add('mine', 21, 5, 1);
  add('hangar', 5, 20, 1);
  // A Barrier ring hugging the core, a level behind the rest.
  ring(add, 11, 11, 16, 16, Math.max(1, lvl - 1));
  if (round >= 2) add('trap', 14, 21, 1);
  if (round >= 3) add('airmine', 10, 18, 1);
  return base;
}

function starterBase(): { base: Building[]; nextId: number } {
  const base: Building[] = [];
  let id = 1;
  const add = (kind: BuildingKind, x: number, y: number, level = 1) => {
    base.push({ id: id++, kind, level, x, y });
  };
  // The great hall stands in the middle, with one free Hangar so troops can be
  // trained from the very first build. Everything else is bought and built.
  add('core', 12, 12);
  add('hangar', 20, 20);
  return { base, nextId: id };
}

function setPhase(s: GameState, phase: Phase, now: number, ms: number | null) {
  s.phase = phase;
  s.phaseStartedAt = now;
  s.deadline = ms === null ? null : now + ms;
}

/** Raid clock: the tick a drop made at `now` lands on. */
export const raidTick = (s: Pick<GameState, 'phaseStartedAt'>, now: number) =>
  Math.max(1, Math.floor((now - s.phaseStartedAt) / TICK_MS) + 1);

// ---------------------------------------------------------------- setup

export function newGame(seats: { id: string; name: string; hero: HeroId }[], now: number): GameState {
  if (seats.length < 2) fail('need at least two players');
  const players: Record<string, Player> = {};
  for (const p of seats) {
    const { base, nextId } = starterBase();
    players[p.id] = {
      id: p.id,
      name: p.name,
      hero: p.hero,
      credits: START_CREDITS,
      base,
      nextId,
      army: emptyArmy(),
      crowns: 0,
      destructionTotal: 0,
      ready: false,
      lastIncome: 0,
      placement: null,
    };
  }
  const s: GameState = {
    kind: 'siege',
    v: SIEGE_VERSION,
    phase: 'build',
    round: 1,
    rounds: GAME_ROUNDS,
    order: seats.map((p) => p.id),
    players,
    phaseStartedAt: now,
    deadline: now + TIMERS.firstBuild,
    raids: [],
    duels: [],
    winners: null,
    log: [],
    logSeq: 0,
  };
  log(s, 'info', `Round 1 of ${GAME_ROUNDS}: 45 seconds to build your base and train an army in your Hangar. Raids start when the timer runs out.`);
  return s;
}

// ---------------------------------------------------------------- phases

function startBattle(s: GameState, now: number) {
  s.raids = [];
  s.duels = [];
  for (const [a, b] of pairings(s.order, s.round)) {
    const pa = s.players[a]!;
    const raid = (attacker: Player, defender: string): Raid => {
      const pd = s.players[defender];
      return {
        attacker: attacker.id,
        defender,
        base: pd ? clone(pd.base) : dreadBase(s.round),
        defenderHero: pd?.hero ?? null,
        attackerHero: attacker.hero,
        army: clone(attacker.army),
        heroReady: true,
        drops: [],
        result: null,
        loot: 0,
      };
    };
    s.raids.push(raid(pa, b));
    if (b !== DREAD) s.raids.push(raid(s.players[b]!, a));
    s.duels.push({ a, b, winner: null });
  }
  for (const id of s.order) s.players[id]!.ready = false;
  setPhase(s, 'battle', now, TIMERS.battle);
  log(s, 'battle', `Round ${s.round}: raids begin! ${s.duels.map((d) => `${nameOf(s, d.a)} ⚔ ${nameOf(s, d.b)}`).join(' · ')}`);
}

function resolveRound(s: GameState, now: number) {
  const creditsBefore = new Map(s.order.map((id) => [id, s.players[id]!.credits]));
  for (const r of s.raids) {
    r.result = resolveBattle({ base: r.base, defenderHero: r.defenderHero, attackerHero: r.attackerHero, drops: r.drops });
    const atk = s.players[r.attacker]!;
    atk.destructionTotal += r.result.destruction;
    // Troops that were dropped are spent; the rest go home.
    atk.army = r.army;
    const pool = r.defender === DREAD ? 120 * s.round : creditsBefore.get(r.defender)!;
    r.loot = Math.floor((pool * LOOT_RATE * r.result.destruction) / 100);
    if (r.defender !== DREAD) r.loot = Math.min(r.loot, s.players[r.defender]!.credits);
    if (r.loot > 0) {
      atk.credits += r.loot;
      if (r.defender !== DREAD) s.players[r.defender]!.credits -= r.loot;
    }
  }
  const raidOf = (attacker: string) => s.raids.find((r) => r.attacker === attacker)!;
  for (const d of s.duels) {
    const ra = raidOf(d.a).result!;
    if (d.b === DREAD) {
      d.winner = ra.destruction >= DREAD_WIN_AT || ra.coreDown ? d.a : null;
    } else {
      const c = compareRaids(ra, raidOf(d.b).result!);
      d.winner = c === 1 ? d.a : c === -1 ? d.b : null;
    }
    if (d.winner) {
      const w = s.players[d.winner]!;
      w.crowns += 1;
      w.credits += WIN_BONUS;
      const fell = (id: string) => (s.raids.find((r) => r.attacker === id)?.result?.coreDown ? ' — Omega Core destroyed!' : '');
      log(s, 'crown', `${w.name} wins the duel${fell(d.winner)} vs ${nameOf(s, d.winner === d.a ? d.b : d.a)} (${ra.destruction}% vs ${d.b === DREAD ? `${DREAD_WIN_AT}% needed` : `${raidOf(d.b).result!.destruction}%`}).`);
    } else {
      log(s, 'crown', d.b === DREAD ? `${nameOf(s, d.a)} fails to take Baron Dread's outpost (${ra.destruction}%).` : `${nameOf(s, d.a)} and ${nameOf(s, d.b)} draw.`);
    }
  }
  setPhase(s, 'results', now, TIMERS.results);
}

function nextRound(s: GameState, now: number) {
  s.round += 1;
  for (const id of s.order) {
    const p = s.players[id]!;
    p.lastIncome = incomeOf(p);
    p.credits += p.lastIncome;
    p.ready = false;
  }
  s.raids = [];
  s.duels = [];
  setPhase(s, 'build', now, TIMERS.build);
  log(s, 'info', `Round ${s.round} of ${s.rounds}: income paid. Build, upgrade and train.`);
}

/** Most crowns wins; total destruction breaks ties; a full tie shares the pot. */
function finish(s: GameState) {
  const rank = (id: string) => {
    const p = s.players[id]!;
    return p.crowns * 100_000 + p.destructionTotal;
  };
  for (const id of s.order) {
    const r = rank(id);
    s.players[id]!.placement = 1 + s.order.filter((o) => rank(o) > r).length;
  }
  s.winners = s.order.filter((id) => s.players[id]!.placement === 1);
  s.phase = 'over';
  s.deadline = null;
  log(s, 'info', `${s.winners.map((id) => nameOf(s, id)).join(' & ')} ${s.winners.length > 1 ? 'share' : 'wins'} the siege.`);
}

/** Score for standings: crowns first, destruction second. */
export const scoreOf = (s: GameState, id: string) => {
  const p = s.players[id]!;
  return p.crowns * 1000 + p.destructionTotal;
};

// ---------------------------------------------------------------- actions

export function act(prev: GameState, playerId: string, action: Action, now: number): GameState {
  if (prev.phase === 'over') fail('the game is over');
  const s = clone(prev);
  const me = s.players[playerId] ?? fail('you are not at this table');

  if (action.t === 'drop') {
    if (s.phase !== 'battle') fail('wait for the battle');
    const raid = s.raids.find((r) => r.attacker === me.id) ?? fail('you have no raid this round');
    const tick = raidTick(s, now);
    if (tick >= BATTLE_TICKS) fail('the raid is over');
    if (!canDrop(raid.base, action.x, action.y)) fail('drop troops on open ground, not right next to a building');
    if (action.unit === 'hero') {
      if (!raid.heroReady) fail('your hero is already in the fight');
      raid.heroReady = false;
      raid.drops.push({ tick, unit: 'hero', x: action.x, y: action.y, n: 1 });
      return s;
    }
    const n = Math.min(action.n, MAX_DROP);
    if (n < 1) fail('drop at least one');
    if (raid.army[action.unit] < n) fail(`no ${UNITS[action.unit].name}s left`);
    raid.army[action.unit] -= n;
    raid.drops.push({ tick, unit: action.unit, x: action.x, y: action.y, n });
    return s;
  }

  if (s.phase !== 'build') fail('you can only build between raids');

  switch (action.t) {
    case 'place': {
      if (action.kind === 'core') fail('you already have an Omega Core');
      if (countOf(me.base, action.kind) >= limitOf(me.base, action.kind)) fail(`upgrade your Omega Core to build more ${BUILDINGS[action.kind].name}s`);
      const err = placementError(me.base, action.kind, action.x, action.y);
      if (err) fail(err);
      const cost = buildCost(action.kind, 1, me.hero);
      if (me.credits < cost) fail(`needs ₡${cost}`);
      me.credits -= cost;
      me.base.push({ id: me.nextId++, kind: action.kind, level: 1, x: action.x, y: action.y });
      return s;
    }
    case 'move': {
      const b = me.base.find((x) => x.id === action.id) ?? fail('no such building');
      const err = placementError(me.base, b.kind, action.x, action.y, b.id);
      if (err) fail(err);
      b.x = action.x;
      b.y = action.y;
      return s;
    }
    case 'upgrade': {
      const b = me.base.find((x) => x.id === action.id) ?? fail('no such building');
      if (b.level >= MAX_LEVEL) fail('already at max level');
      if (b.kind !== 'core' && b.level + 1 > coreLevel(me.base)) fail('upgrade your Omega Core first');
      const cost = buildCost(b.kind, b.level + 1, me.hero);
      if (me.credits < cost) fail(`needs ₡${cost}`);
      me.credits -= cost;
      b.level += 1;
      if (b.kind === 'core') log(s, 'build', `${me.name} raises their Omega Core to level ${b.level}.`);
      return s;
    }
    case 'sell': {
      const i = me.base.findIndex((x) => x.id === action.id);
      if (i < 0) fail('no such building');
      const b = me.base[i]!;
      if (b.kind === 'core') fail('the Omega Core cannot be sold');
      me.credits += Math.floor(spentOn(b, me.hero) * SELL_REFUND);
      me.base.splice(i, 1);
      if (b.kind === 'hangar' && armySpace(me.army) > capacity(me)) fail('empty the hangar first: untrain some troops');
      return s;
    }
    case 'train': {
      const def = UNITS[action.unit];
      if (action.n < 1) fail('train at least one');
      if (armySpace(me.army) + def.space * action.n > capacity(me)) fail('not enough hangar space');
      const cost = def.cost * action.n;
      if (me.credits < cost) fail(`needs ₡${cost}`);
      me.credits -= cost;
      me.army[action.unit] += action.n;
      return s;
    }
    case 'untrain': {
      const n = Math.min(action.n, me.army[action.unit]);
      if (n < 1) fail('none to untrain');
      me.army[action.unit] -= n;
      me.credits += UNITS[action.unit].cost * n;
      return s;
    }
    case 'ready': {
      me.ready = action.ready;
      if (s.order.every((id) => s.players[id]!.ready)) startBattle(s, now);
      return s;
    }
  }
  return fail('unknown action');
}

/** The phase timer ran out: move on. */
export function applyTimeout(prev: GameState, now: number): GameState {
  if (prev.deadline === null || now < prev.deadline || prev.phase === 'over') return prev;
  const s = clone(prev);
  if (s.phase === 'build') startBattle(s, now);
  else if (s.phase === 'battle') resolveRound(s, now);
  else if (s.round >= s.rounds) finish(s);
  else nextRound(s, now);
  return s;
}

/** Something outside the game broke it: end with no winner (the pot is shared). */
export function abortGame(prev: GameState): GameState {
  const s = clone(prev);
  s.phase = 'over';
  s.deadline = null;
  s.winners = [];
  log(s, 'info', 'The game was stopped. The pot is shared.');
  return s;
}

/** For the UI: hero name. */
export const heroName = (id: HeroId) => HEROES[id].name;
