/**
 * AKIPOLY: DOOMSDAY — Siege. Base-building and simultaneous raids.
 *
 * Every round has a Build phase (everyone works on their own base at once)
 * and a Battle phase (paired players raid each other's base at the same
 * time). The faster, deeper raid wins the duel and a crown; most crowns after
 * GAME_ROUNDS takes the USDC pot.
 *
 * Shared by server and client: definitions and tuning numbers only, no state.
 */

// ---------------------------------------------------------------- match

export const GAME_ROUNDS = 5;
export const MIN_PLAYERS = 2;
export const MAX_SEATS = 6;

export const START_CREDITS = 3000;
/** Paid to everyone at the start of every Build phase after the first. */
export const ROUND_INCOME = 450;
/** Share of the defender's credits an attacker loots at 100% destruction. */
export const LOOT_RATE = 0.2;
/** Credits for winning a duel. */
export const WIN_BONUS = 250;
/** Selling refunds this share of everything spent on a building. */
export const SELL_REFUND = 0.5;
/** Raiding Baron Dread's outpost (odd player out) wins the crown at this destruction (or by felling its core). */
export const DREAD_WIN_AT = 50;

// ---------------------------------------------------------------- time

/** One simulation step. The battle simulation is deterministic per tick. */
export const TICK_MS = 100;
/** Ticks per raid (45 s). */
export const BATTLE_TICKS = 450;

export const TIMERS = {
  /** Every build phase is 45 s, the first one included. */
  firstBuild: 45_000,
  build: 45_000,
  /** The raid itself plus a moment for the last shots to land on screen. */
  battle: BATTLE_TICKS * TICK_MS + 1_500,
  results: 7_000,
} as const;

// ---------------------------------------------------------------- field

/** The battlefield is GRID × GRID tiles. */
export const GRID = 28;
/** Buildings go on tiles BUILD_MIN..BUILD_MAX (inclusive); the border around them is open ground. */
export const BUILD_MIN = 3;
export const BUILD_MAX = 24;
/** Positions inside the simulation are in milli-tiles. */
export const UNIT = 1000;

export const inField = (x: number, y: number) => x >= 0 && y >= 0 && x < GRID && y < GRID;
export const inBuildArea = (x: number, y: number) =>
  x >= BUILD_MIN && x <= BUILD_MAX && y >= BUILD_MIN && y <= BUILD_MAX;

/**
 * Troops can be dropped on any tile that is not on or right next to a
 * building (hidden traps don't count). `base` is the defender's layout.
 */
export function canDrop(base: readonly { kind: BuildingKind; x: number; y: number }[], x: number, y: number): boolean {
  if (!inField(x, y)) return false;
  for (const b of base) {
    if (isTrap(b.kind)) continue;
    const s = BUILDINGS[b.kind].size;
    if (x >= b.x - 1 && x <= b.x + s && y >= b.y - 1 && y <= b.y + s) return false;
  }
  return true;
}

/** Every tile where troops may land, as a GRID×GRID mask (1 = allowed). */
export function dropMask(base: readonly { kind: BuildingKind; x: number; y: number }[]): Uint8Array {
  const m = new Uint8Array(GRID * GRID).fill(1);
  for (const b of base) {
    if (isTrap(b.kind)) continue;
    const s = BUILDINGS[b.kind].size;
    for (let y = b.y - 1; y <= b.y + s; y++) for (let x = b.x - 1; x <= b.x + s; x++) if (inField(x, y)) m[y * GRID + x] = 0;
  }
  return m;
}

/** The defender's hero guards its base: it stays within this reach of its post. */
export const GUARD_LEASH = 7000;
/** …and charges raiders that come this close to its post. */
export const GUARD_SIGHT = 6000;

// ---------------------------------------------------------------- heroes

/** The Omega Assembly: ten original blocky heroes (art in /public/heroes/<id>/). */
export type HeroId = 'forge' | 'compass' | 'thunder' | 'rust' | 'viper' | 'arrow' | 'mystic' | 'micro' | 'axiom' | 'sun';

export interface HeroDef {
  id: HeroId;
  name: string;
  /** Two letters, used where the art is too small to read. */
  tag: string;
  color: string;
  /** Text colour that reads on `color`. */
  ink: string;
  blurb: string;
  /** What the hero brings, in one line. */
  power: string;
}

export const HEROES: Record<HeroId, HeroDef> = {
  forge: {
    id: 'forge', name: 'Forge Sentinel', tag: 'FS', color: '#1C8A8C', ink: '#FFFDF2',
    blurb: 'Armoured engineer with a sun-core reactor.',
    power: 'Reactor Yield — your Quantum Mines produce 25% more.',
  },
  compass: {
    id: 'compass', name: 'Compass Captain', tag: 'CC', color: '#2F6B3A', ink: '#FFFDF2',
    blurb: 'Never lost, never retreats. Carries the star-plate shield.',
    power: 'Star-plate — every building on your base has 15% more HP.',
  },
  thunder: {
    id: 'thunder', name: 'Thunder Warden', tag: 'TW', color: '#2B3A8C', ink: '#FFFDF2',
    blurb: 'Storm-staff guardian of the sky gates.',
    power: 'Chain Strike — in a raid, your hero’s hits splash nearby buildings.',
  },
  rust: {
    id: 'rust', name: 'Rust Titan', tag: 'RT', color: '#C8602E', ink: '#171717',
    blurb: 'A walking landslide. Walls are a suggestion.',
    power: 'Landslide — your hero has 60% more HP and smashes Barriers ×3.',
  },
  viper: {
    id: 'viper', name: 'Shadow Viper', tag: 'SV', color: '#1E1E1E', ink: '#8BE02E',
    blurb: 'Silent, venom-green, gone before you look.',
    power: 'Venom Edge — all your troops deal 15% more damage.',
  },
  arrow: {
    id: 'arrow', name: 'Arrow Ranger', tag: 'AR', color: '#5B7A2E', ink: '#FFFDF2',
    blurb: 'Never misses. Never.',
    power: 'Long Shot — your hero fights from range 4.',
  },
  mystic: {
    id: 'mystic', name: 'Mystic Arcanist', tag: 'MA', color: '#6B3FA0', ink: '#FFFDF2',
    blurb: 'Folds space with a crystal sigil.',
    power: 'Mending Sigil — your hero heals troops around it.',
  },
  micro: {
    id: 'micro', name: 'Micro Nova', tag: 'MN', color: '#FF6B4A', ink: '#171717',
    blurb: 'Shrinks to a spark, hits like a comet.',
    power: 'Pocket Army — +5 army capacity.',
  },
  axiom: {
    id: 'axiom', name: 'Axiom Core', tag: 'AC', color: '#4FC3D9', ink: '#171717',
    blurb: 'Synthetic mind, density on demand.',
    power: 'Overclock — your defenses deal 15% more damage.',
  },
  sun: {
    id: 'sun', name: 'Sun Regent', tag: 'SR', color: '#E0A82E', ink: '#171717',
    blurb: 'Crowned ruler of golden Kovara.',
    power: 'Golden Treasury — buildings and upgrades cost 20% less.',
  },
};
export const HERO_IDS = Object.keys(HEROES) as HeroId[];

export type HeroView = 'front' | 'three_quarter' | 'side' | 'back';
export const heroArt = (id: HeroId, view: HeroView = 'three_quarter') => `/heroes/${id}/${view}.webp`;

// ---------------------------------------------------------------- buildings

export type BuildingKind =
  | 'core'
  | 'mine'
  | 'cannon'
  | 'coil'
  | 'lance'
  | 'mortar'
  | 'flak'
  | 'prism'
  | 'frost'
  | 'flame'
  | 'aegis'
  | 'wall'
  | 'trap'
  | 'airmine'
  | 'hangar';
export const MAX_LEVEL = 3;

export interface BuildingLevel {
  /** Credits to build (level 1) or to upgrade to this level. */
  cost: number;
  hp: number;
  /** Defenses: damage per shot. */
  damage?: number;
  /** Mines: credits per round. */
  income?: number;
  /** Hangars: army capacity. */
  capacity?: number;
  /** Aegis Generator: percent less damage taken by buildings in its aura. */
  reduce?: number;
}

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  /** Footprint in tiles (square). */
  size: 1 | 2 | 3 | 4;
  blurb: string;
  color: string;
  icon: string;
  levels: [BuildingLevel, BuildingLevel, BuildingLevel];
  /** Defenses only. Ranges are in milli-tiles, cooldowns in ticks. */
  range?: number;
  cooldown?: number;
  /** Splash radius (milli-tiles) for area damage. */
  splash?: number;
  /** Can't hit troops closer than this (milli-tiles). */
  minRange?: number;
  /** Traps: hidden from raiders, go off when a troop comes this close (milli-tiles). */
  trigger?: number;
  /** What it can shoot (or what sets a trap off). Defaults to ground troops only. */
  hits?: 'ground' | 'air' | 'both';
  /** Prism Beam: each hit on the same target adds this share of base damage, up to `rampMax`× (percent). */
  ramp?: number;
  rampMax?: number;
  /** Frost Tower: troops it hits move and attack at half speed for this many ticks. */
  slow?: number;
  /** Aegis Generator: shields buildings within this reach (milli-tiles). */
  aura?: number;
  /** How many the Omega Core allows at core level 1, 2, 3. */
  limit: [number, number, number];
}

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  core: {
    kind: 'core', name: 'Omega Core', size: 4, color: '#FFF500', icon: '◆',
    blurb: 'Your great hall. Protect it: if it falls, you lose the duel. Its level caps every other building.',
    levels: [{ cost: 0, hp: 4200 }, { cost: 900, hp: 6000 }, { cost: 1700, hp: 8200 }],
    limit: [1, 1, 1],
  },
  mine: {
    kind: 'mine', name: 'Quantum Mine', size: 2, color: '#A78BFA', icon: '₡',
    blurb: 'Earns credits every round.',
    levels: [{ cost: 150, hp: 700, income: 80 }, { cost: 280, hp: 950, income: 130 }, { cost: 450, hp: 1250, income: 190 }],
    limit: [3, 4, 5],
  },
  cannon: {
    kind: 'cannon', name: 'Pulse Cannon', size: 2, color: '#FF6B4A', icon: '◉',
    blurb: 'Steady single-target fire at ground troops.',
    levels: [{ cost: 220, hp: 900, damage: 38 }, { cost: 400, hp: 1200, damage: 56 }, { cost: 640, hp: 1600, damage: 78 }],
    range: 7000, cooldown: 8,
    limit: [3, 4, 5],
  },
  coil: {
    kind: 'coil', name: 'Arc Coil', size: 2, color: '#4FC3D9', icon: 'ϟ',
    blurb: 'Short-range lightning that hits every troop nearby, flying or not.',
    levels: [{ cost: 380, hp: 850, damage: 30 }, { cost: 620, hp: 1150, damage: 46 }, { cost: 900, hp: 1500, damage: 64 }],
    range: 4500, cooldown: 12, splash: 1500, hits: 'both',
    limit: [1, 2, 3],
  },
  lance: {
    kind: 'lance', name: 'Sky Lance', size: 2, color: '#2B3A8C', icon: '➶',
    blurb: 'A crossbow tower: slow, huge hits from across the base. Shoots fliers too.',
    levels: [{ cost: 340, hp: 800, damage: 110 }, { cost: 580, hp: 1080, damage: 160 }, { cost: 880, hp: 1420, damage: 220 }],
    range: 10_000, cooldown: 22, hits: 'both',
    limit: [2, 2, 3],
  },
  mortar: {
    kind: 'mortar', name: 'Quake Mortar', size: 2, color: '#8D6E63', icon: '⬤',
    blurb: 'Lobs shells deep across the base and splashes groups. Blind up close.',
    levels: [{ cost: 450, hp: 900, damage: 42 }, { cost: 700, hp: 1200, damage: 60 }, { cost: 1000, hp: 1550, damage: 82 }],
    range: 12_000, minRange: 3500, cooldown: 30, splash: 1700,
    limit: [1, 1, 2],
  },
  flak: {
    kind: 'flak', name: 'Flak Battery', size: 2, color: '#E0A82E', icon: '✺',
    blurb: 'Anti-air guns: shreds flying troops in bursts. Cannot hit ground troops.',
    levels: [{ cost: 400, hp: 800, damage: 65 }, { cost: 650, hp: 1100, damage: 95 }, { cost: 950, hp: 1450, damage: 135 }],
    range: 9000, cooldown: 10, splash: 1000, hits: 'air',
    limit: [1, 2, 2],
  },
  prism: {
    kind: 'prism', name: 'Prism Beam', size: 2, color: '#E040FB', icon: '◈',
    blurb: 'A crystal laser that burns hotter the longer it holds one target. Unlocks at Omega Core level 2.',
    levels: [{ cost: 800, hp: 1100, damage: 10 }, { cost: 1100, hp: 1400, damage: 14 }, { cost: 1500, hp: 1800, damage: 19 }],
    range: 6000, cooldown: 3, hits: 'both', ramp: 40, rampMax: 500,
    limit: [0, 1, 2],
  },
  frost: {
    kind: 'frost', name: 'Frost Tower', size: 2, color: '#81D4FA', icon: '❄',
    blurb: 'Fires ice shards that chill a whole group: chilled troops move and strike at half speed. Hits fliers too.',
    levels: [{ cost: 420, hp: 900, damage: 14 }, { cost: 680, hp: 1200, damage: 20 }, { cost: 980, hp: 1550, damage: 28 }],
    range: 6500, cooldown: 15, splash: 1400, slow: 30, hits: 'both',
    limit: [1, 1, 2],
  },
  flame: {
    kind: 'flame', name: 'Flame Vent', size: 2, color: '#FF5722', icon: '♨',
    blurb: 'A short-range fire jet that roasts every walker in front of it.',
    levels: [{ cost: 360, hp: 1000, damage: 34 }, { cost: 600, hp: 1300, damage: 50 }, { cost: 880, hp: 1700, damage: 70 }],
    range: 3200, cooldown: 6, splash: 1300,
    limit: [1, 2, 2],
  },
  aegis: {
    kind: 'aegis', name: 'Aegis Generator', size: 2, color: '#26C6DA', icon: '⛉',
    blurb: 'Projects a shield: buildings near it take less damage while it stands. Unlocks at Omega Core level 2.',
    levels: [{ cost: 700, hp: 1300, reduce: 20 }, { cost: 1000, hp: 1700, reduce: 28 }, { cost: 1400, hp: 2200, reduce: 35 }],
    aura: 4500,
    limit: [0, 1, 1],
  },
  wall: {
    kind: 'wall', name: 'Barrier', size: 1, color: '#8A8A8A', icon: '▦',
    blurb: 'Blocks the way. Troops must break through. Ring your Omega Core with them.',
    levels: [{ cost: 10, hp: 900 }, { cost: 30, hp: 1500 }, { cost: 70, hp: 2300 }],
    limit: [60, 90, 120],
  },
  trap: {
    kind: 'trap', name: 'Spark Trap', size: 1, color: '#FF2E2E', icon: '✸',
    blurb: 'Hidden from raiders. Blasts troops that walk over it, once.',
    levels: [{ cost: 60, hp: 1, damage: 150 }, { cost: 120, hp: 1, damage: 220 }, { cost: 200, hp: 1, damage: 300 }],
    splash: 1600, trigger: 1100,
    limit: [4, 6, 8],
  },
  airmine: {
    kind: 'airmine', name: 'Sky Mine', size: 1, color: '#7C4DFF', icon: '✦',
    blurb: 'Hidden from raiders. Blows a flying troop out of the sky, once.',
    levels: [{ cost: 90, hp: 1, damage: 380 }, { cost: 160, hp: 1, damage: 540 }, { cost: 260, hp: 1, damage: 720 }],
    splash: 700, trigger: 1600, hits: 'air',
    limit: [2, 3, 4],
  },
  hangar: {
    kind: 'hangar', name: 'Hangar', size: 3, color: '#00C853', icon: '⌂',
    blurb: 'Barracks for your army. More hangars, bigger raids.',
    levels: [{ cost: 200, hp: 900, capacity: 12 }, { cost: 380, hp: 1150, capacity: 18 }, { cost: 600, hp: 1450, capacity: 25 }],
    limit: [2, 3, 4],
  },
};
export const BUILDING_KINDS = Object.keys(BUILDINGS) as BuildingKind[];
export const DEFENSES: readonly BuildingKind[] = ['cannon', 'coil', 'lance', 'mortar', 'flak', 'prism', 'frost', 'flame'];
/** Hidden, single-use: they don't block drops and only their owner sees them. */
export const TRAPS: readonly BuildingKind[] = ['trap', 'airmine'];
export const isTrap = (k: BuildingKind) => TRAPS.includes(k);
/** Buildings that don't count toward destruction. */
export const UNCOUNTED: readonly BuildingKind[] = ['wall', 'trap', 'airmine'];
/** Whether a defense or trap of this kind can hit a troop that flies (or not). */
export const canHit = (k: BuildingKind, flying: boolean) => {
  const h = BUILDINGS[k].hits ?? 'ground';
  return h === 'both' || (h === 'air') === flying;
};
export const counts = (k: BuildingKind) => !UNCOUNTED.includes(k);
export const isDefense = (k: BuildingKind) => DEFENSES.includes(k);

// ---------------------------------------------------------------- troops

export type TroopKind = 'trooper' | 'ranger' | 'looter' | 'ram' | 'marksman' | 'medic' | 'bulwark' | 'wasp' | 'blimp' | 'titan';
export type UnitKind = TroopKind | 'hero';

export interface UnitDef {
  kind: UnitKind;
  name: string;
  icon: string;
  blurb: string;
  cost: number;
  /** Army space it takes. */
  space: number;
  hp: number;
  damage: number;
  /** Ticks between hits. */
  cooldown: number;
  /** Reach in milli-tiles. */
  range: number;
  /** Milli-tiles per tick. */
  speed: number;
  /** What it walks to first ('troops': stays with the army). */
  prefers: 'any' | 'defense' | 'wall' | 'mine' | 'troops';
  /** Damage multiplier against Barriers. */
  wallX: number;
  /** Damage multiplier against Quantum Mines. */
  mineX?: number;
  /** Flies: over Barriers, out of reach of ground-only defenses. */
  air?: boolean;
  /** HP restored each second to troops within HEAL_RADIUS. */
  heal?: number;
  /** Splash radius of its hits on buildings (milli-tiles). */
  splash?: number;
  /** Draws the fire of defenses in range. */
  taunt?: boolean;
}

/** Reach of healing (Field Medic, Mending Sigil), milli-tiles. */
export const HEAL_RADIUS = 2500;

export const UNITS: Record<UnitKind, UnitDef> = {
  trooper: {
    kind: 'trooper', name: 'Trooper', icon: '⚔', blurb: 'Cheap, tough enough, hits whatever is closest.',
    cost: 20, space: 1, hp: 150, damage: 16, cooldown: 10, range: 600, speed: 110, prefers: 'any', wallX: 1,
  },
  ranger: {
    kind: 'ranger', name: 'Ranger', icon: '➹', blurb: 'Fragile, fires from behind the line.',
    cost: 30, space: 1, hp: 75, damage: 14, cooldown: 10, range: 3500, speed: 125, prefers: 'any', wallX: 1,
  },
  looter: {
    kind: 'looter', name: 'Looter', icon: '₡', blurb: 'Fast and greedy: runs for Quantum Mines and wrecks them at double damage.',
    cost: 25, space: 1, hp: 95, damage: 18, cooldown: 9, range: 500, speed: 175, prefers: 'mine', wallX: 1, mineX: 2,
  },
  ram: {
    kind: 'ram', name: 'Ram Drone', icon: '✹', blurb: 'Rushes the nearest Barrier and blows a hole in it.',
    cost: 50, space: 2, hp: 70, damage: 80, cooldown: 1, range: 500, speed: 210, prefers: 'wall', wallX: 12,
  },
  marksman: {
    kind: 'marksman', name: 'Marksman', icon: '⌖', blurb: 'Fragile sharpshooter: hits defenses hard from far outside most of their reach.',
    cost: 45, space: 2, hp: 90, damage: 75, cooldown: 25, range: 6500, speed: 100, prefers: 'defense', wallX: 1,
  },
  medic: {
    kind: 'medic', name: 'Field Medic', icon: '✚', blurb: 'Never attacks. Follows your army and heals every troop around it.',
    cost: 70, space: 3, hp: 220, damage: 0, cooldown: 10, range: 1200, speed: 115, prefers: 'troops', wallX: 1, heal: 28,
  },
  bulwark: {
    kind: 'bulwark', name: 'Bulwark', icon: '⛊', blurb: 'Carries a tower shield and draws every defense in range onto itself.',
    cost: 60, space: 3, hp: 950, damage: 14, cooldown: 12, range: 600, speed: 95, prefers: 'defense', wallX: 1, taunt: true,
  },
  wasp: {
    kind: 'wasp', name: 'Sky Wasp', icon: '✈', blurb: 'Flies over Barriers. Cannons, Mortars and Spark Traps cannot touch it.',
    cost: 90, space: 4, hp: 300, damage: 32, cooldown: 10, range: 1000, speed: 145, prefers: 'any', wallX: 1, air: true,
  },
  blimp: {
    kind: 'blimp', name: 'Blast Blimp', icon: '◍', blurb: 'A slow airship that drifts over Barriers to defenses and drops bombs that splash.',
    cost: 110, space: 5, hp: 520, damage: 110, cooldown: 24, range: 400, speed: 80, prefers: 'defense', wallX: 1, air: true, splash: 1400,
  },
  titan: {
    kind: 'titan', name: 'Siege Titan', icon: '⛨', blurb: 'Huge armour, walks straight to the defenses.',
    cost: 120, space: 5, hp: 1400, damage: 40, cooldown: 15, range: 800, speed: 80, prefers: 'defense', wallX: 1,
  },
  hero: {
    kind: 'hero', name: 'Hero', icon: '★', blurb: 'Your Omega Assembly hero: raids with you for free, and guards your own base while you are away.',
    cost: 0, space: 0, hp: 1800, damage: 75, cooldown: 10, range: 800, speed: 110, prefers: 'any', wallX: 1,
  },
};
export const TROOP_KINDS: TroopKind[] = ['trooper', 'ranger', 'looter', 'ram', 'marksman', 'medic', 'bulwark', 'wasp', 'blimp', 'titan'];
/** Troops a player may drop on one tile in one tap. */
export const MAX_DROP = 5;

// ---------------------------------------------------------------- hero modifiers

export const heroMods = (hero: HeroId) => ({
  /** Mine income multiplier. */
  income: hero === 'forge' ? 1.25 : 1,
  /** Building HP multiplier when defending. */
  buildingHp: hero === 'compass' ? 1.15 : 1,
  /** Defense damage multiplier when defending. */
  defenseDamage: hero === 'axiom' ? 1.15 : 1,
  /** Troop damage multiplier when attacking. */
  troopDamage: hero === 'viper' ? 1.15 : 1,
  /** Build and upgrade cost multiplier. */
  cost: hero === 'sun' ? 0.8 : 1,
  /** Extra army space. */
  capacity: hero === 'micro' ? 5 : 0,
  heroHp: hero === 'rust' ? 1.6 : 1,
  heroWallX: hero === 'rust' ? 3 : 1,
  heroRange: hero === 'arrow' ? 4000 : null,
  heroSplash: hero === 'thunder' ? 1500 : 0,
  /** HP restored to nearby troops each second. */
  heroHeal: hero === 'mystic' ? 30 : 0,
});

export const buildCost = (kind: BuildingKind, level: number, hero: HeroId) =>
  Math.round(BUILDINGS[kind].levels[level - 1]!.cost * heroMods(hero).cost);
