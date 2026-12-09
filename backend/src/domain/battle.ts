/**
 * Deterministic raid simulation, shared by server and client.
 *
 * The server only stores the defender's base and the timestamped drops; the
 * outcome is whatever this simulation says at BATTLE_TICKS. Clients run the
 * very same code to animate the raid live, so what you see is what is scored.
 *
 * Integer milli-tile coordinates and integer HP keep it identical everywhere.
 */
import {
  BATTLE_TICKS,
  BUILDINGS,
  GRID,
  GUARD_LEASH,
  GUARD_SIGHT,
  HEAL_RADIUS,
  canHit,
  counts,
  isTrap,
  UNIT,
  UNITS,
  heroMods,
  isDefense,
  type BuildingKind,
  type HeroId,
  type UnitKind,
} from '../shared/siege.js';

export interface Building {
  id: number;
  kind: BuildingKind;
  level: number;
  /** Top-left tile. */
  x: number;
  y: number;
}

export interface Drop {
  /** Simulation tick the troops land on (1-based). */
  tick: number;
  unit: UnitKind;
  /** Drop tile. */
  x: number;
  y: number;
  n: number;
}

export interface BattleSetup {
  base: Building[];
  defenderHero: HeroId | null;
  attackerHero: HeroId;
  drops: Drop[];
}

export interface SimBuilding {
  id: number;
  kind: BuildingKind;
  level: number;
  x: number;
  y: number;
  size: number;
  /** Rect in milli-tiles, [x0, x1) × [y0, y1). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  cooldown: number;
  target: number | null;
  damage: number;
  range: number;
  splash: number;
  /** Tick it fell, for the rubble animation. */
  fellAt: number | null;
  /** Prism Beam: consecutive hits on the current target. */
  streak: number;
  /** Aegis Generator: percent damage reduction it grants, and its reach. */
  reduce: number;
  aura: number;
}

export interface SimUnit {
  id: number;
  kind: UnitKind;
  x: number;
  y: number;
  /** Position one tick ago, for smooth drawing. */
  px: number;
  py: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  cooldown: number;
  target: number | null;
  /** A Barrier in the way, attacked before carrying on to `target`. */
  blocker: number | null;
  damage: number;
  range: number;
  speed: number;
  prefers: 'any' | 'defense' | 'wall' | 'mine' | 'troops';
  wallX: number;
  mineX: number;
  /** Flies over Barriers; only some defenses can hit it. */
  air: boolean;
  /** Draws defense fire. */
  taunt: boolean;
  /** Chilled by a Frost Tower until this tick: half speed. */
  slowUntil: number;
  splash: number;
  heal: number;
  /** Faces left when it last moved left. */
  facingLeft: boolean;
  diedAt: number | null;
  /** Attacked this tick (for the swing animation). */
  hit: boolean;
}

/** The defender's hero, fighting raiders on its own base. */
export interface SimGuard {
  hero: HeroId;
  x: number;
  y: number;
  homeX: number;
  homeY: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  cooldown: number;
  target: number | null;
  damage: number;
  range: number;
  speed: number;
  splash: number;
  facingLeft: boolean;
  hit: boolean;
  diedAt: number | null;
}

export interface Shot {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  /** Defense kind, 'unit' for an attacker's ranged hit, 'guard' for the defending hero. */
  by: BuildingKind | 'unit' | 'guard' | 'bomb';
  splash: number;
  /** The target flies (for drawing the hit up in the air). */
  air?: boolean;
}

export interface Sim {
  tick: number;
  buildings: SimBuilding[];
  units: SimUnit[];
  /** Shots fired this tick. */
  shots: Shot[];
  destroyed: number;
  /** Non-Barrier buildings: these count toward destruction. */
  total: number;
  /** 0–100. */
  destruction: number;
  /** Tick the current destruction was reached (the tiebreak: faster wins). */
  doneTick: number;
  coreDown: boolean;
  /** Next drop to spawn. */
  nextDrop: number;
  drops: Drop[];
  attackerHero: HeroId;
  nextUnitId: number;
  /** Wall id on each tile (or -1). */
  wallAt: Int32Array;
  /** The defender's hero, or null (Baron Dread has none). */
  guard: SimGuard | null;
}

export interface BattleResult {
  destruction: number;
  doneTick: number;
  coreDown: boolean;
}

const SPAWN_OFFSETS: [number, number][] = [
  [0, 0],
  [260, 0],
  [-260, 0],
  [0, 260],
  [0, -260],
];

const dist2ToRect = (b: SimBuilding, x: number, y: number) => {
  const dx = Math.max(b.x0 - x, 0, x - (b.x1 - 1));
  const dy = Math.max(b.y0 - y, 0, y - (b.y1 - 1));
  return dx * dx + dy * dy;
};

const dist2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

function makeGuard(hero: HeroId, buildings: SimBuilding[]): SimGuard | null {
  const core = buildings.find((b) => b.kind === 'core');
  if (!core) return null;
  const mods = heroMods(hero);
  const def = UNITS.hero;
  const hp = Math.round(def.hp * mods.heroHp);
  // Posted just outside the front corner of the core.
  const homeX = core.x1 + 600;
  const homeY = core.y1 + 600;
  return {
    hero,
    x: homeX,
    y: homeY,
    homeX,
    homeY,
    hp,
    maxHp: hp,
    alive: true,
    cooldown: 0,
    target: null,
    damage: def.damage,
    range: mods.heroRange ?? def.range,
    speed: def.speed,
    splash: mods.heroSplash,
    facingLeft: true,
    hit: false,
    diedAt: null,
  };
}

/** Lay out a battle at tick 0. */
export function createSim(setup: BattleSetup): Sim {
  const dMods = setup.defenderHero ? heroMods(setup.defenderHero) : null;
  const wallAt = new Int32Array(GRID * GRID).fill(-1);
  const buildings: SimBuilding[] = setup.base.map((b) => {
    const def = BUILDINGS[b.kind];
    const lvl = def.levels[b.level - 1]!;
    const hp = Math.round(lvl.hp * (dMods?.buildingHp ?? 1));
    const x0 = b.x * UNIT;
    const y0 = b.y * UNIT;
    const size = def.size;
    if (b.kind === 'wall') wallAt[b.y * GRID + b.x] = b.id;
    return {
      id: b.id,
      kind: b.kind,
      level: b.level,
      x: b.x,
      y: b.y,
      size,
      x0,
      y0,
      x1: x0 + size * UNIT,
      y1: y0 + size * UNIT,
      cx: x0 + (size * UNIT) / 2,
      cy: y0 + (size * UNIT) / 2,
      hp,
      maxHp: hp,
      alive: true,
      cooldown: 0,
      target: null,
      damage: Math.round((lvl.damage ?? 0) * (dMods?.defenseDamage ?? 1)),
      range: def.range ?? 0,
      splash: def.splash ?? 0,
      fellAt: null,
      streak: 0,
      reduce: lvl.reduce ?? 0,
      aura: def.aura ?? 0,
    };
  });
  const drops = setup.drops
    .map((d, i) => ({ d, i }))
    .sort((a, b) => a.d.tick - b.d.tick || a.i - b.i)
    .map(({ d }) => d);
  return {
    tick: 0,
    buildings,
    units: [],
    shots: [],
    destroyed: 0,
    total: buildings.filter((b) => counts(b.kind)).length,
    destruction: 0,
    doneTick: 0,
    coreDown: false,
    nextDrop: 0,
    drops,
    attackerHero: setup.attackerHero,
    nextUnitId: 1,
    wallAt,
    guard: setup.defenderHero ? makeGuard(setup.defenderHero, buildings) : null,
  };
}

function spawn(sim: Sim, drop: Drop) {
  const mods = heroMods(sim.attackerHero);
  const def = UNITS[drop.unit];
  const isHero = drop.unit === 'hero';
  for (let k = 0; k < drop.n; k++) {
    const [ox, oy] = SPAWN_OFFSETS[k % SPAWN_OFFSETS.length]!;
    const x = drop.x * UNIT + UNIT / 2 + ox;
    const y = drop.y * UNIT + UNIT / 2 + oy;
    const hp = Math.round(def.hp * (isHero ? mods.heroHp : 1));
    sim.units.push({
      id: sim.nextUnitId++,
      kind: drop.unit,
      x,
      y,
      px: x,
      py: y,
      hp,
      maxHp: hp,
      alive: true,
      cooldown: 0,
      target: null,
      blocker: null,
      damage: Math.round(def.damage * mods.troopDamage),
      range: isHero && mods.heroRange ? mods.heroRange : def.range,
      speed: def.speed,
      prefers: def.prefers,
      wallX: def.wallX * (isHero ? mods.heroWallX : 1),
      mineX: def.mineX ?? 1,
      air: def.air ?? false,
      taunt: def.taunt ?? false,
      slowUntil: 0,
      splash: isHero ? mods.heroSplash : (def.splash ?? 0),
      heal: isHero ? mods.heroHeal : (def.heal ?? 0),
      facingLeft: false,
      diedAt: null,
      hit: false,
    });
  }
}

function pickTarget(sim: Sim, u: SimUnit): number | null {
  const pick = (ok: (b: SimBuilding) => boolean) => {
    let best: SimBuilding | null = null;
    let bestD = Infinity;
    for (const b of sim.buildings) {
      if (!b.alive || !ok(b)) continue;
      const d = dist2ToRect(b, u.x, u.y);
      if (d < bestD || (d === bestD && best && b.id < best.id)) {
        best = b;
        bestD = d;
      }
    }
    return best?.id ?? null;
  };
  if (u.prefers === 'defense') return pick((b) => isDefense(b.kind)) ?? pick((b) => counts(b.kind));
  if (u.prefers === 'wall') return pick((b) => b.kind === 'wall') ?? pick((b) => counts(b.kind));
  if (u.prefers === 'mine') return pick((b) => b.kind === 'mine') ?? pick((b) => counts(b.kind));
  return pick((b) => counts(b.kind));
}

function damageBuilding(sim: Sim, b: SimBuilding, amount: number) {
  if (!b.alive) return;
  // The strongest Aegis Generator in reach shields it.
  let shield = 0;
  for (const a of sim.buildings) {
    if (a.aura > 0 && a.alive && a.reduce > shield && dist2ToRect(b, a.cx, a.cy) <= a.aura * a.aura) shield = a.reduce;
  }
  if (shield > 0) amount = Math.max(1, Math.floor((amount * (100 - shield)) / 100));
  b.hp -= amount;
  if (b.hp > 0) return;
  b.hp = 0;
  b.alive = false;
  b.fellAt = sim.tick;
  if (b.kind === 'wall') {
    sim.wallAt[b.y * GRID + b.x] = -1;
    return;
  }
  if (!counts(b.kind)) return;
  if (b.kind === 'core') sim.coreDown = true;
  sim.destroyed += 1;
  const pct = Math.floor((sim.destroyed * 100) / sim.total);
  if (pct > sim.destruction) {
    sim.destruction = pct;
    sim.doneTick = sim.tick;
  }
}

/** Chilled troops move at half speed and reload every other tick. */
const chilled = (sim: Sim, u: SimUnit) => u.slowUntil > sim.tick;
const speedOf = (sim: Sim, u: SimUnit) => (chilled(sim, u) ? u.speed >> 1 : u.speed);

function unitAct(sim: Sim, u: SimUnit, byId: Map<number, SimBuilding>) {
  u.px = u.x;
  u.py = u.y;
  u.hit = false;
  if (u.cooldown > 0 && (!chilled(sim, u) || sim.tick % 2 === 0)) u.cooldown -= 1;

  if (u.prefers === 'troops') {
    medicAct(sim, u);
    return;
  }

  // Fight the defending hero when it gets in reach (Ram Drones only want walls).
  const g = sim.guard;
  if (g && g.alive && u.kind !== 'ram' && u.damage > 0 && dist2(u.x, u.y, g.x, g.y) <= (u.range + 350) * (u.range + 350)) {
    if (u.cooldown > 0) return;
    u.cooldown = UNITS[u.kind].cooldown;
    u.hit = true;
    u.facingLeft = g.x < u.x;
    if (u.range >= 2000) sim.shots.push({ fromX: u.x, fromY: u.y, toX: g.x, toY: g.y, by: 'unit', splash: 0 });
    hurtGuard(sim, g, u.damage);
    return;
  }

  if (u.blocker !== null && !byId.get(u.blocker)?.alive) u.blocker = null;
  if (u.target === null || !byId.get(u.target)?.alive) {
    u.target = pickTarget(sim, u);
    u.blocker = null;
  }
  if (u.target === null) return;
  const goal = byId.get(u.blocker ?? u.target)!;

  if (dist2ToRect(goal, u.x, u.y) <= u.range * u.range) {
    if (u.cooldown > 0) return;
    u.cooldown = UNITS[u.kind].cooldown;
    u.hit = true;
    const hit = goal.kind === 'wall' ? u.damage * u.wallX : goal.kind === 'mine' ? u.damage * u.mineX : u.damage;
    if (u.kind === 'blimp') sim.shots.push({ fromX: u.x, fromY: u.y, toX: goal.cx, toY: goal.cy, by: 'bomb', splash: u.splash, air: true });
    else if (u.range >= 2000) sim.shots.push({ fromX: u.x, fromY: u.y, toX: goal.cx, toY: goal.cy, by: 'unit', splash: u.splash });
    damageBuilding(sim, goal, hit);
    if (u.splash > 0) {
      for (const b of sim.buildings) {
        if (b !== goal && b.alive && dist2ToRect(b, goal.cx, goal.cy) <= u.splash * u.splash) {
          damageBuilding(sim, b, Math.floor(hit / 2));
        }
      }
    }
    if (u.kind === 'ram') {
      // Blows itself up, cracking every Barrier around the target.
      for (const b of sim.buildings) {
        if (b !== goal && b.alive && b.kind === 'wall' && dist2ToRect(b, goal.cx, goal.cy) <= 1500 * 1500) {
          damageBuilding(sim, b, Math.floor(hit / 2));
        }
      }
      u.alive = false;
      u.hp = 0;
      u.diedAt = sim.tick;
    }
    return;
  }

  // Walk toward the nearest point of the goal.
  const nx = Math.min(Math.max(u.x, goal.x0), goal.x1 - 1);
  const ny = Math.min(Math.max(u.y, goal.y0), goal.y1 - 1);
  const dx = nx - u.x;
  const dy = ny - u.y;
  const len = Math.floor(Math.sqrt(dx * dx + dy * dy));
  if (len === 0) return;
  const step = Math.min(speedOf(sim, u), len);
  const tx = u.x + Math.trunc((dx * step) / len);
  const ty = u.y + Math.trunc((dy * step) / len);
  const tileX = Math.floor(tx / UNIT);
  const tileY = Math.floor(ty / UNIT);
  if (!u.air && tileX >= 0 && tileY >= 0 && tileX < GRID && tileY < GRID) {
    const wall = sim.wallAt[tileY * GRID + tileX]!;
    if (wall >= 0 && wall !== goal.id) {
      // A Barrier is in the way: break it first.
      u.blocker = wall;
      return;
    }
  }
  if (dx < 0) u.facingLeft = true;
  else if (dx > 0) u.facingLeft = false;
  u.x = tx;
  u.y = ty;
}

/** Field Medic: keeps close to the nearest fighting troop (it heals in `step`). */
function medicAct(sim: Sim, u: SimUnit) {
  let best: SimUnit | null = null;
  let bestD = Infinity;
  for (const o of sim.units) {
    if (!o.alive || o === u || o.prefers === 'troops') continue;
    const d = dist2(o.x, o.y, u.x, u.y);
    if (d < bestD || (d === bestD && best && o.id < best.id)) {
      best = o;
      bestD = d;
    }
  }
  if (!best) return;
  const dx = best.x - u.x;
  const dy = best.y - u.y;
  const len = Math.floor(Math.sqrt(dx * dx + dy * dy));
  const keep = 900;
  if (len <= keep) return;
  const step = Math.min(speedOf(sim, u), len - keep);
  const tx = u.x + Math.trunc((dx * step) / len);
  const ty = u.y + Math.trunc((dy * step) / len);
  const tileX = Math.floor(tx / UNIT);
  const tileY = Math.floor(ty / UNIT);
  // Medics don't break Barriers: they wait behind them.
  if (tileX >= 0 && tileY >= 0 && tileX < GRID && tileY < GRID && sim.wallAt[tileY * GRID + tileX]! >= 0) return;
  if (dx < 0) u.facingLeft = true;
  else if (dx > 0) u.facingLeft = false;
  u.x = tx;
  u.y = ty;
}

function hurtGuard(sim: Sim, g: SimGuard, amount: number) {
  g.hp -= amount;
  if (g.hp <= 0) {
    g.hp = 0;
    g.alive = false;
    g.diedAt = sim.tick;
  }
}

function hurtUnit(sim: Sim, u: SimUnit, amount: number) {
  if (!u.alive) return;
  u.hp -= amount;
  if (u.hp <= 0) {
    u.hp = 0;
    u.alive = false;
    u.diedAt = sim.tick;
  }
}

/** The defending hero: charges raiders near its post, never strays past its leash. */
function guardAct(sim: Sim, g: SimGuard, unitsById: Map<number, SimUnit>) {
  g.hit = false;
  if (g.cooldown > 0) g.cooldown -= 1;
  const near = (u: SimUnit) => u.alive && dist2(u.x, u.y, g.homeX, g.homeY) <= GUARD_SIGHT * GUARD_SIGHT;
  let t = g.target !== null ? unitsById.get(g.target) : undefined;
  if (!t || !near(t)) {
    t = undefined;
    let bestD = Infinity;
    for (const u of sim.units) {
      if (!near(u)) continue;
      const d = dist2(u.x, u.y, g.x, g.y);
      if (d < bestD || (d === bestD && t && u.id < t.id)) {
        bestD = d;
        t = u;
      }
    }
    g.target = t?.id ?? null;
  }
  const walkTo = (x: number, y: number, stopAt: number) => {
    const dx = x - g.x;
    const dy = y - g.y;
    const len = Math.floor(Math.sqrt(dx * dx + dy * dy));
    if (len <= stopAt) return;
    const step = Math.min(g.speed, len - stopAt);
    const nx = g.x + Math.trunc((dx * step) / len);
    const ny = g.y + Math.trunc((dy * step) / len);
    if (dist2(nx, ny, g.homeX, g.homeY) > GUARD_LEASH * GUARD_LEASH) return;
    if (dx < 0) g.facingLeft = true;
    else if (dx > 0) g.facingLeft = false;
    g.x = nx;
    g.y = ny;
  };
  if (!t) {
    walkTo(g.homeX, g.homeY, 0);
    return;
  }
  if (dist2(t.x, t.y, g.x, g.y) > g.range * g.range) {
    walkTo(t.x, t.y, g.range - 100);
    return;
  }
  if (g.cooldown > 0) return;
  g.cooldown = UNITS.hero.cooldown;
  g.hit = true;
  g.facingLeft = t.x < g.x;
  if (g.range >= 2000 || g.splash > 0) sim.shots.push({ fromX: g.x, fromY: g.y, toX: t.x, toY: t.y, by: 'guard', splash: g.splash, air: t.air });
  const victims = g.splash > 0 ? sim.units.filter((u) => u.alive && dist2(u.x, u.y, t!.x, t!.y) <= g.splash * g.splash) : [t];
  for (const u of victims) hurtUnit(sim, u, g.damage);
}

/** Hidden traps go off once when a troop they can hit comes close (Spark Traps: walkers, Sky Mines: fliers). */
function trapAct(sim: Sim, b: SimBuilding) {
  const r = BUILDINGS[b.kind].trigger!;
  const ok = (u: SimUnit) => u.alive && canHit(b.kind, u.air);
  if (!sim.units.some((u) => ok(u) && dist2(u.x, u.y, b.cx, b.cy) <= r * r)) return;
  b.alive = false;
  b.hp = 0;
  b.fellAt = sim.tick;
  sim.shots.push({ fromX: b.cx, fromY: b.cy, toX: b.cx, toY: b.cy, by: b.kind, splash: b.splash, air: b.kind === 'airmine' });
  for (const u of sim.units) if (ok(u) && dist2(u.x, u.y, b.cx, b.cy) <= Math.max(b.splash, r) * Math.max(b.splash, r)) hurtUnit(sim, u, b.damage);
}

function defenseAct(sim: Sim, b: SimBuilding, unitsById: Map<number, SimUnit>) {
  if (b.cooldown > 0) b.cooldown -= 1;
  const minR = BUILDINGS[b.kind].minRange ?? 0;
  const inRange = (u: SimUnit) => {
    if (!u.alive || !canHit(b.kind, u.air)) return false;
    const d = dist2(u.x, u.y, b.cx, b.cy);
    return d <= b.range * b.range && d >= minR * minR;
  };
  let t = b.target !== null ? unitsById.get(b.target) : undefined;
  // A Bulwark in range pulls the fire off anything else.
  const taunting = !t?.taunt && sim.units.some((u) => u.taunt && inRange(u));
  if (!t || !inRange(t) || taunting) {
    t = undefined;
    let bestD = Infinity;
    let bestTaunt = false;
    for (const u of sim.units) {
      if (!inRange(u)) continue;
      const d = dist2(u.x, u.y, b.cx, b.cy);
      if ((u.taunt && !bestTaunt) || (u.taunt === bestTaunt && d < bestD)) {
        bestD = d;
        bestTaunt = u.taunt;
        t = u;
      }
    }
    b.target = t?.id ?? null;
    b.streak = 0;
  }
  if (!t || b.cooldown > 0) return;
  const def = BUILDINGS[b.kind];
  b.cooldown = def.cooldown!;
  // Prism Beam: hotter with every consecutive hit on the same target.
  const dmg = def.ramp ? Math.floor((b.damage * Math.min(def.rampMax ?? 100, 100 + def.ramp * b.streak)) / 100) : b.damage;
  b.streak += 1;
  sim.shots.push({ fromX: b.cx, fromY: b.cy, toX: t.x, toY: t.y, by: b.kind, splash: b.splash, air: t.air });
  const victims = b.splash > 0 ? sim.units.filter((u) => u.alive && canHit(b.kind, u.air) && dist2(u.x, u.y, t!.x, t!.y) <= b.splash * b.splash) : [t];
  for (const u of victims) {
    hurtUnit(sim, u, dmg);
    if (def.slow) u.slowUntil = Math.max(u.slowUntil, sim.tick + def.slow);
  }
}

/** Advance one tick. */
export function step(sim: Sim): void {
  if (sim.tick >= BATTLE_TICKS) return;
  sim.tick += 1;
  sim.shots = [];
  while (sim.nextDrop < sim.drops.length && sim.drops[sim.nextDrop]!.tick <= sim.tick) {
    spawn(sim, sim.drops[sim.nextDrop]!);
    sim.nextDrop += 1;
  }
  if (sim.destruction >= 100) return;

  const byId = new Map(sim.buildings.map((b) => [b.id, b]));
  for (const u of sim.units) if (u.alive) unitAct(sim, u, byId);

  // Field Medics and the Mending Sigil: once a second, heal troops around them.
  if (sim.tick % 10 === 0) {
    for (const h of sim.units) {
      if (!h.alive || h.heal <= 0) continue;
      for (const u of sim.units) {
        if (u.alive && u !== h && dist2(u.x, u.y, h.x, h.y) <= HEAL_RADIUS * HEAL_RADIUS) u.hp = Math.min(u.maxHp, u.hp + h.heal);
      }
    }
  }

  const unitsById = new Map(sim.units.map((u) => [u.id, u]));
  if (sim.guard?.alive) guardAct(sim, sim.guard, unitsById);
  for (const b of sim.buildings) {
    if (!b.alive) continue;
    if (isTrap(b.kind)) trapAct(sim, b);
    else if (b.damage > 0) defenseAct(sim, b, unitsById);
  }
}

/** Run to `tick` (or the end). */
export function runTo(sim: Sim, tick: number = BATTLE_TICKS): Sim {
  const end = Math.min(tick, BATTLE_TICKS);
  while (sim.tick < end) step(sim);
  return sim;
}

/** The official outcome of a raid. */
export function resolveBattle(setup: BattleSetup): BattleResult {
  const sim = runTo(createSim(setup));
  return { destruction: sim.destruction, doneTick: sim.doneTick, coreDown: sim.coreDown };
}

/**
 * Who won a mutual raid: felling the enemy Omega Core comes first, then deeper
 * destruction, then the faster raid. Returns 1 if a won, -1 if b won, 0 for a draw.
 */
export function compareRaids(a: BattleResult, b: BattleResult): 1 | -1 | 0 {
  if (a.coreDown !== b.coreDown) return a.coreDown ? 1 : -1;
  if (a.destruction !== b.destruction) return a.destruction > b.destruction ? 1 : -1;
  if (a.destruction === 0) return 0;
  if (a.doneTick !== b.doneTick) return a.doneTick < b.doneTick ? 1 : -1;
  return 0;
}
