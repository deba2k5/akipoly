/**
 * The practice AI's brain, minus the network. Pure functions only.
 *
 * The language model (see groq.ts) gives *advice*: what to build, which army
 * to train, which side to raid from and how. This file turns advice into
 * actions the engine accepts:
 *
 * - Build: every action is tried against the real engine (`act`) on a working
 *   copy, so only legal actions come out, and positions are picked here (the
 *   model is bad at coordinates, we are good at them).
 * - Raid: candidate drop plans are scored with the same deterministic battle
 *   simulation the server uses, and the best one is played.
 *
 * With no advice (no API key, timeout, junk answer) the defaults here play a
 * sensible game on their own.
 */
import { z } from 'zod';
import {
  act,
  armySpace,
  capacity,
  coreLevel,
  countOf,
  DREAD,
  dreadBase,
  EngineError,
  limitOf,
  pairings,
  placementError,
  type Action,
  type AiLevel,
  type Army,
  type Building,
  type GameState,
  type Raid,
} from '../domain/engine.js';
import { compareRaids, resolveBattle, type BattleResult, type Drop } from '../domain/battle.js';
import {
  BUILD_MAX,
  BUILD_MIN,
  BUILDINGS,
  BUILDING_KINDS,
  buildCost,
  canDrop,
  GRID,
  HEROES,
  isDefense,
  isTrap,
  MAX_DROP,
  MAX_LEVEL,
  TROOP_KINDS,
  UNITS,
  type BuildingKind,
  type TroopKind,
} from '../shared/siege.js';

// ---------------------------------------------------------------- advice

export type Side = 'N' | 'E' | 'S' | 'W';
export type RaidStyle = 'tank' | 'rush' | 'air';
const SIDES: Side[] = ['N', 'E', 'S', 'W'];

export interface BuildAdvice {
  priorities: BuildingKind[];
  upgrades: BuildingKind[];
  upgradeCore: boolean;
  army: Partial<Record<TroopKind, number>>;
  taunt: string | null;
}

export interface RaidAdvice {
  side: Side;
  style: RaidStyle;
  taunt: string | null;
}

const PLACEABLE = BUILDING_KINDS.filter((k) => k !== 'core');

/** One short, printable line of trash talk, or null. */
export function cleanTaunt(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 110);
  return t.length >= 2 ? t : null;
}

const kindList = (v: unknown): BuildingKind[] =>
  Array.isArray(v) ? v.filter((k): k is BuildingKind => typeof k === 'string' && (PLACEABLE as string[]).includes(k)).slice(0, 24) : [];

const buildAdviceSchema = z.object({
  priorities: z.unknown().optional(),
  upgrades: z.unknown().optional(),
  upgradeCore: z.unknown().optional(),
  army: z.record(z.string(), z.unknown()).optional(),
  taunt: z.unknown().optional(),
});

/** Validate whatever the model said into usable advice (never throws). */
export function parseBuildAdvice(raw: unknown): BuildAdvice | null {
  const p = buildAdviceSchema.safeParse(raw);
  if (!p.success) return null;
  const army: Partial<Record<TroopKind, number>> = {};
  for (const [k, v] of Object.entries(p.data.army ?? {})) {
    const n = Math.floor(Number(v));
    if ((TROOP_KINDS as string[]).includes(k) && Number.isFinite(n) && n > 0) army[k as TroopKind] = Math.min(n, 40);
  }
  const advice: BuildAdvice = {
    priorities: kindList(p.data.priorities),
    upgrades: kindList(p.data.upgrades),
    upgradeCore: p.data.upgradeCore === true,
    army,
    taunt: cleanTaunt(p.data.taunt),
  };
  return advice.priorities.length || Object.keys(army).length ? advice : null;
}

export function parseRaidAdvice(raw: unknown): RaidAdvice | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const side = typeof r.side === 'string' ? (r.side.trim().toUpperCase()[0] as Side) : undefined;
  const style = typeof r.style === 'string' ? (r.style.trim().toLowerCase() as RaidStyle) : undefined;
  if (!side || !SIDES.includes(side)) return null;
  return { side, style: style && ['tank', 'rush', 'air'].includes(style) ? style : 'tank', taunt: cleanTaunt(r.taunt) };
}

// ---------------------------------------------------------------- geometry

/** Centre of a building footprint, in tiles. */
const centre = (b: { kind: BuildingKind; x: number; y: number }) => {
  const s = BUILDINGS[b.kind].size / 2;
  return [b.x + s, b.y + s] as const;
};
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

/** Ring of Barriers (and the gap inside it) around the starting core at 12..15. */
const RING = { x0: 10, y0: 10, x1: 17, y1: 17 };
const hitsRing = (x: number, y: number, size: number) =>
  x <= RING.x1 && x + size - 1 >= RING.x0 && y <= RING.y1 && y + size - 1 >= RING.y0;

function coreCentre(base: Building[]): [number, number] {
  const core = base.find((b) => b.kind === 'core');
  return core ? (centre(core) as [number, number]) : [14, 14];
}

/** Where to put the next building of `kind`, or null if there is no room. */
export function pickSpot(base: Building[], kind: BuildingKind): [number, number] | null {
  const size = BUILDINGS[kind].size;
  const [cx, cy] = coreCentre(base);
  const far = kind === 'mine' || kind === 'hangar';
  const others = base.filter((b) => b.kind !== 'wall' && b.kind !== 'core' && !isTrap(b.kind));
  const same = others.filter((b) => (far ? b.kind === 'mine' || b.kind === 'hangar' : isDefense(b.kind) || b.kind === 'aegis'));
  let best: [number, number] | null = null;
  let bestScore = Infinity;
  for (let pass = 0; pass < 2 && !best; pass++) {
    for (let y = BUILD_MIN; y <= BUILD_MAX - size + 1; y++) {
      for (let x = BUILD_MIN; x <= BUILD_MAX - size + 1; x++) {
        if (hitsRing(x, y, size)) continue;
        if (placementError(base, kind, x, y)) continue;
        // First pass keeps a one-tile lane around other buildings.
        if (pass === 0 && others.some((b) => {
          const s = BUILDINGS[b.kind].size;
          return x <= b.x + s && b.x <= x + size && y <= b.y + s && b.y <= y + size;
        })) continue;
        const mx = x + size / 2;
        const my = y + size / 2;
        const d = dist(mx, my, cx, cy);
        const spread = same.length ? Math.min(...same.map((b) => dist(mx, my, ...centre(b)))) : 8;
        const score = (far ? -d : isTrap(kind) ? Math.abs(d - 5.5) : d) - Math.min(spread, 8) * (far ? 1.2 : 0.9);
        if (score < bestScore - 1e-9) {
          bestScore = score;
          best = [x, y];
        }
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------- build

const DEFAULT_PRIORITIES: BuildingKind[] = [
  'hangar', 'cannon', 'mine', 'wall', 'cannon', 'coil', 'hangar', 'lance', 'frost', 'trap', 'mortar',
  'flak', 'mine', 'flame', 'trap', 'airmine', 'prism', 'aegis', 'cannon', 'mine', 'hangar', 'coil', 'lance',
];
const DEFAULT_UPGRADES: BuildingKind[] = ['cannon', 'coil', 'lance', 'frost', 'mortar', 'hangar', 'mine', 'flak', 'flame', 'prism', 'aegis', 'wall'];
/** Rough credits per army space, to keep money back for troops. */
const PER_SPACE = 30;

function opponentOf(s: GameState, id: string): string {
  const pair = pairings(s.order, s.round).find(([a, b]) => a === id || b === id);
  return pair ? (pair[0] === id ? pair[1] : pair[0]) : DREAD;
}

const airDefense = (base: Building[]) =>
  base.reduce((n, b) => n + (b.kind === 'flak' ? 2 : ['lance', 'coil', 'frost', 'airmine'].includes(b.kind) ? 1 : 0), 0);

/** The army the AI wants for `space` free hangar space against `enemy`. */
export function defaultArmy(space: number, enemy: Building[]): Partial<Record<TroopKind, number>> {
  const want: Partial<Record<TroopKind, number>> = {};
  let left = space;
  const take = (k: TroopKind, n: number) => {
    const can = Math.min(n, Math.floor(left / UNITS[k].space));
    if (can > 0) {
      want[k] = (want[k] ?? 0) + can;
      left -= can * UNITS[k].space;
    }
  };
  if (countOf(enemy, 'wall') > 4) take('ram', space >= 20 ? 2 : 1);
  if (space >= 28) take('titan', 1);
  take('bulwark', Math.max(1, Math.floor(space / 16)));
  if (space >= 18) take('medic', 1);
  if (airDefense(enemy) <= 1 && space >= 16) take('wasp', 2);
  if (countOf(enemy, 'mine') >= 2) take('looter', 3);
  take('marksman', 2);
  take('ranger', Math.floor(left / 2));
  take('trooper', left);
  return want;
}

/**
 * Plan this build phase for `aiId`. Returns engine actions in order (all
 * legal against `s`), ending with ready, plus the taunt to post.
 */
export function planBuild(s: GameState, aiId: string, advice: BuildAdvice | null): Action[] {
  const now = s.phaseStartedAt;
  let st = s;
  const out: Action[] = [];
  const tryAct = (a: Action): boolean => {
    try {
      st = act(st, aiId, a, now);
      out.push(a);
      return true;
    } catch (err) {
      if (err instanceof EngineError) return false;
      throw err;
    }
  };
  const me = () => st.players[aiId]!;
  const enemyId = opponentOf(s, aiId);
  const enemyBase = s.players[enemyId]?.base ?? dreadBase(s.round);
  const reserve = () => Math.max(0, capacity(me()) - armySpace(me().army)) * PER_SPACE;
  const affordable = (cost: number, keep = true) => me().credits - cost >= (keep ? reserve() : 0);

  const place = (kind: BuildingKind, keep = true): boolean => {
    const p = me();
    if (countOf(p.base, kind) >= limitOf(p.base, kind)) return false;
    if (kind === 'wall') {
      let any = false;
      for (let x = RING.x0; x <= RING.x1; x++) {
        for (const y of [RING.y0, RING.y1]) any = placeWall(x, y, keep) || any;
      }
      for (let y = RING.y0 + 1; y < RING.y1; y++) {
        for (const x of [RING.x0, RING.x1]) any = placeWall(x, y, keep) || any;
      }
      return any;
    }
    if (!affordable(buildCost(kind, 1, p.hero), keep)) return false;
    const spot = pickSpot(p.base, kind);
    return spot ? tryAct({ t: 'place', kind, x: spot[0], y: spot[1] }) : false;
  };
  const placeWall = (x: number, y: number, keep: boolean) =>
    !placementError(me().base, 'wall', x, y) && affordable(buildCost('wall', 1, me().hero), keep) && tryAct({ t: 'place', kind: 'wall', x, y });

  const upgrade = (kind: BuildingKind, keep = true): boolean => {
    const p = me();
    const cl = coreLevel(p.base);
    const cand = p.base
      .filter((b) => b.kind === kind && b.level < MAX_LEVEL && (kind === 'core' || b.level + 1 <= cl))
      .sort((a, b) => a.level - b.level)[0];
    if (!cand || !affordable(buildCost(kind, cand.level + 1, p.hero), keep)) return false;
    if (kind === 'wall') {
      // Walls go up together, cheapest first, while money lasts.
      let any = false;
      for (const w of p.base.filter((b) => b.kind === 'wall' && b.level === cand.level)) {
        if (!affordable(buildCost('wall', w.level + 1, p.hero), keep)) break;
        any = tryAct({ t: 'upgrade', id: w.id }) || any;
      }
      return any;
    }
    return tryAct({ t: 'upgrade', id: cand.id });
  };

  // 1. Hangars before anything: no hangar, no army.
  if (countOf(me().base, 'hangar') === 0) place('hangar', false);

  // 2. Bigger core = higher caps; worth it from round 2 when there is a base to cap.
  const coreUp = buildCost('core', Math.min(MAX_LEVEL, coreLevel(me().base) + 1), me().hero);
  const defenses = me().base.filter((b) => isDefense(b.kind)).length;
  if (coreLevel(me().base) < MAX_LEVEL && (advice?.upgradeCore || (s.round >= 2 && defenses >= 3 && me().credits >= coreUp + 500))) {
    upgrade('core', false);
  }

  // 3. New buildings in priority order, then upgrades, keeping money for troops.
  const order = [...(advice?.priorities ?? []), ...DEFAULT_PRIORITIES];
  for (const kind of order) place(kind);
  for (const kind of [...(advice?.upgrades ?? []), ...DEFAULT_UPGRADES]) upgrade(kind);

  // 4. Train the army: the model's wish list first, then the default mix for what is left.
  const train = (unit: TroopKind, n: number) => {
    for (let k = n; k > 0; k--) if (tryAct({ t: 'train', unit, n: k })) return;
  };
  for (const [unit, n] of Object.entries(advice?.army ?? {})) train(unit as TroopKind, n!);
  const free = capacity(me()) - armySpace(me().army);
  for (const [unit, n] of Object.entries(defaultArmy(free, enemyBase))) train(unit as TroopKind, n!);

  // 5. Money left over? Spend it on the base after all.
  for (const kind of order) place(kind, false);
  for (const kind of DEFAULT_UPGRADES) upgrade(kind, false);

  tryAct({ t: 'ready', ready: true });
  return out;
}

// ---------------------------------------------------------------- raid

const ORIGIN: Record<Side, [number, number]> = { N: [14, 0], S: [14, GRID - 1], W: [0, 14], E: [GRID - 1, 14] };

/** The droppable tile closest to the base when walking in from `side`, shifted sideways by `offset`. */
export function entryPoint(base: Building[], side: Side, offset = 0): [number, number] | null {
  const [ox0, oy0] = ORIGIN[side];
  const horizontal = side === 'N' || side === 'S';
  const ox = horizontal ? ox0 + offset : ox0;
  const oy = horizontal ? oy0 : oy0 + offset;
  const [tx, ty] = coreCentre(base);
  const steps = 60;
  let last: [number, number] | null = null;
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(ox + ((tx + (horizontal ? offset : 0) - ox) * i) / steps);
    const y = Math.round(oy + ((ty + (horizontal ? 0 : offset) - oy) * i) / steps);
    if (canDrop(base, x, y)) last = [x, y];
    else if (last) break;
  }
  return last;
}

/** Group sizes of at most MAX_DROP. */
function chunks(n: number): number[] {
  const out: number[] = [];
  while (n > 0) {
    out.push(Math.min(MAX_DROP, n));
    n -= MAX_DROP;
  }
  return out;
}

const WAVE: Record<RaidStyle, Partial<Record<TroopKind | 'hero', number>>> = {
  // Tanks soak the first volleys, the damage walks in behind them.
  tank: { titan: 0, bulwark: 0, ram: 3, wasp: 8, blimp: 8, trooper: 12, looter: 14, ranger: 18, marksman: 18, medic: 20, hero: 22 },
  // Everything at once: overwhelm before the defenses lock on.
  rush: { titan: 0, bulwark: 0, ram: 0, trooper: 1, looter: 1, ranger: 2, marksman: 2, medic: 3, wasp: 1, blimp: 1, hero: 2 },
  // Fliers first while the ground army waits for the air defenses to fall.
  air: { wasp: 0, blimp: 0, titan: 25, bulwark: 25, ram: 26, trooper: 30, looter: 30, ranger: 32, marksman: 32, medic: 34, hero: 34 },
};

/** A full drop plan (ticks from 0) using the whole army from one side. */
export function wavePlan(base: Building[], army: Army, heroReady: boolean, side: Side, style: RaidStyle): Drop[] {
  const points = [entryPoint(base, side, 0), entryPoint(base, side, 3), entryPoint(base, side, -3)].filter(
    (p): p is [number, number] => p !== null,
  );
  if (!points.length) return [];
  const drops: Drop[] = [];
  let k = 0;
  const units = [...TROOP_KINDS, 'hero' as const].sort((a, b) => (WAVE[style][a] ?? 10) - (WAVE[style][b] ?? 10));
  for (const unit of units) {
    const count = unit === 'hero' ? (heroReady ? 1 : 0) : army[unit];
    let tick = WAVE[style][unit] ?? 10;
    for (const n of chunks(count)) {
      const [x, y] = points[k++ % points.length]!;
      drops.push({ tick, unit, x, y, n });
      tick += 1;
    }
  }
  return drops.sort((a, b) => a.tick - b.tick);
}

const score = (base: Building[], raid: Pick<Raid, 'defenderHero' | 'attackerHero'>, plan: Drop[]): BattleResult =>
  resolveBattle({ base, defenderHero: raid.defenderHero, attackerHero: raid.attackerHero, drops: plan.map((d) => ({ ...d, tick: d.tick + 1 })) });

/**
 * The raid to play. `easy` trusts the advice blindly; `normal` tries every
 * side with the advised style; `hard` also tries every style.
 */
export function planRaid(raid: Raid, level: AiLevel, advice: RaidAdvice | null): { plan: Drop[]; side: Side; style: RaidStyle; result: BattleResult | null } {
  const base = raid.base;
  const style0: RaidStyle = advice?.style ?? (airDefense(base) <= 1 && raid.army.wasp + raid.army.blimp > 0 ? 'air' : 'tank');
  const side0: Side = advice?.side ?? weakestSide(base);
  if (level === 'easy') return { plan: wavePlan(base, raid.army, raid.heroReady, side0, style0), side: side0, style: style0, result: null };

  const styles: RaidStyle[] = level === 'hard' ? ['tank', 'rush', 'air'] : [style0];
  let best: { plan: Drop[]; side: Side; style: RaidStyle; result: BattleResult } | null = null;
  // The advised side goes first so it wins ties.
  for (const side of [side0, ...SIDES.filter((x) => x !== side0)]) {
    for (const style of styles) {
      const plan = wavePlan(base, raid.army, raid.heroReady, side, style);
      if (!plan.length) continue;
      const result = score(base, raid, plan);
      if (!best || compareRaids(result, best.result) === 1) best = { plan, side, style, result };
    }
  }
  return best ?? { plan: [], side: side0, style: style0, result: null };
}

/** Side with the least defense firepower facing it. */
export function weakestSide(base: Building[]): Side {
  const stats = sideStats(base);
  return SIDES.reduce((a, b) => (stats[b].defenses < stats[a].defenses ? b : a), 'W' as Side);
}

/** Which defenses face which side (by angle from the core). */
export function sideStats(base: Building[]): Record<Side, { defenses: number; air: number }> {
  const [cx, cy] = coreCentre(base);
  const out = Object.fromEntries(SIDES.map((s) => [s, { defenses: 0, air: 0 }])) as Record<Side, { defenses: number; air: number }>;
  for (const b of base) {
    if (!isDefense(b.kind)) continue;
    const [x, y] = centre(b);
    const dx = x - cx;
    const dy = y - cy;
    const side: Side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : dy > 0 ? 'S' : 'N';
    out[side].defenses += b.level;
    if (['flak', 'lance', 'coil', 'frost'].includes(b.kind)) out[side].air += b.kind === 'flak' ? 2 * b.level : b.level;
  }
  return out;
}

// ---------------------------------------------------------------- prompts

const SYSTEM =
  'You are the strategist for an AI opponent in Akipoly, an original isometric base-building raid game. ' +
  'Each round both players build a base around their Omega Core, train an army, then raid each other at the same time: ' +
  'more destruction (or felling the core) wins a crown; most crowns after 5 rounds wins. ' +
  'Answer with one JSON object only, exactly in the requested shape. The taunt is a short, playful, family-friendly line.';

/** Compact, static rules sheet for the model: kind → cost per level (and army space for troops). */
const catalogue = () => ({
  buildings: Object.fromEntries(PLACEABLE.map((k) => [k, BUILDINGS[k].levels.map((l) => l.cost).join('/')])),
  troops: Object.fromEntries(TROOP_KINDS.map((k) => [k, `${UNITS[k].cost}c ${UNITS[k].space}sp`])),
  notes:
    'hangar=army space; mine=income; wall=Barrier; coil hits air+ground; lance,frost hit air; flak air only; mortar splash, blind close; ' +
    'prism,aegis need core 2; trap,airmine hidden. ram breaks walls; wasp,blimp fly over walls; looter hunts mines; medic heals; bulwark,titan tank; marksman outranges defenses.',
});

const summarize = (base: Building[]) => {
  const out: Record<string, number[]> = {};
  for (const b of base) (out[b.kind] ??= []).push(b.level);
  return out;
};

export function buildPrompt(s: GameState, aiId: string): { system: string; user: string } {
  const me = s.players[aiId]!;
  const enemyId = opponentOf(s, aiId);
  const enemy = s.players[enemyId];
  const cl = coreLevel(me.base);
  const data = {
    round: `${s.round} of ${s.rounds}`,
    me: {
      hero: `${HEROES[me.hero].name}: ${HEROES[me.hero].power}`,
      credits: me.credits,
      crowns: me.crowns,
      coreLevel: cl,
      buildingsByKindWithLevels: summarize(me.base),
      limitsAtThisCoreLevel: Object.fromEntries(PLACEABLE.map((k) => [k, BUILDINGS[k].limit[cl - 1]])),
      army: me.army,
      armySpaceFree: capacity(me) - armySpace(me.army),
    },
    opponent: enemy
      ? { crowns: enemy.crowns, buildingsByKindWithLevels: summarize(enemy.base), army: enemy.army }
      : { note: "Baron Dread's outpost (a fixed bot base)" },
    catalogue: catalogue(),
  };
  const user =
    `Game state:\n${JSON.stringify(data)}\n\n` +
    'Plan this build phase. Without hangars you have no army space; Barriers ring the core; mines pay every round. ' +
    'Counter what the opponent builds and trains. Reply as JSON: ' +
    '{"priorities":[building kinds to add this round, most important first, max 10],' +
    '"upgrades":[building kinds to upgrade],"upgradeCore":true|false,' +
    '"army":{"troopKind":count,...} (fits armySpaceFree),"taunt":"max 90 chars"}';
  return { system: SYSTEM, user };
}

export function raidPrompt(raid: Raid): { system: string; user: string } {
  const data = {
    enemyBaseByKindWithLevels: summarize(raid.base),
    defenseLevelsFacingEachSide: sideStats(raid.base),
    walls: countOf(raid.base, 'wall'),
    myArmy: raid.army,
  };
  const user =
    `Raid planning:\n${JSON.stringify(data)}\n\n` +
    'Pick the side to attack from (weak or air-light sides are good) and a style: ' +
    '"tank" (tanks first, damage behind), "rush" (everything at once) or "air" (fliers first). ' +
    'Reply as JSON: {"side":"N"|"E"|"S"|"W","style":"tank"|"rush"|"air","taunt":"max 90 chars"}';
  return { system: SYSTEM, user };
}
