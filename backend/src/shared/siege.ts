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

export const START_CREDITS = 1200;
/** Paid to everyone at the start of every Build phase after the first. */
export const ROUND_INCOME = 250;
/** Share of the defender's credits an attacker loots at 100% destruction. */
export const LOOT_RATE = 0.2;
/** Credits for winning a duel. */
export const WIN_BONUS = 150;
/** Selling refunds this share of everything spent on a building. */
export const SELL_REFUND = 0.5;
/** Raiding Baron Dread's outpost (odd player out) wins the crown at this destruction. */
export const DREAD_WIN_AT = 50;

// ---------------------------------------------------------------- time

/** One simulation step. The battle simulation is deterministic per tick. */
export const TICK_MS = 100;
/** Ticks per raid (45 s). */
export const BATTLE_TICKS = 450;

export const TIMERS = {
  firstBuild: 75_000,
  build: 45_000,
  /** The raid itself plus a moment for the last shots to land on screen. */
  battle: BATTLE_TICKS * TICK_MS + 1_500,
  results: 7_000,
} as const;

// ---------------------------------------------------------------- field

/** The battlefield is GRID × GRID tiles. */
export const GRID = 16;
/** Buildings go on tiles BUILD_MIN..BUILD_MAX (inclusive); the ring around them is the drop zone. */
export const BUILD_MIN = 2;
export const BUILD_MAX = 13;
/** Positions inside the simulation are in milli-tiles. */
export const UNIT = 1000;

export const inBuildArea = (x: number, y: number) =>
  x >= BUILD_MIN && x <= BUILD_MAX && y >= BUILD_MIN && y <= BUILD_MAX;
export const inDropZone = (x: number, y: number) =>
  x >= 0 && y >= 0 && x < GRID && y < GRID && !inBuildArea(x, y);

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

export type BuildingKind = 'core' | 'mine' | 'cannon' | 'coil' | 'lance' | 'wall' | 'hangar';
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
}

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  /** Footprint in tiles (square). */
  size: 1 | 2;
  blurb: string;
  color: string;
  icon: string;
  levels: [BuildingLevel, BuildingLevel, BuildingLevel];
  /** Defenses only. Ranges are in milli-tiles, cooldowns in ticks. */
  range?: number;
  cooldown?: number;
  /** Splash radius (milli-tiles) for area damage. */
  splash?: number;
  /** How many the Omega Core allows at core level 1, 2, 3. */
  limit: [number, number, number];
}

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  core: {
    kind: 'core', name: 'Omega Core', size: 2, color: '#FFF500', icon: '◆',
    blurb: 'Your headquarters. Its level caps every other building.',
    levels: [{ cost: 0, hp: 1600 }, { cost: 700, hp: 2300 }, { cost: 1300, hp: 3100 }],
    limit: [1, 1, 1],
  },
  mine: {
    kind: 'mine', name: 'Quantum Mine', size: 1, color: '#A78BFA', icon: '₡',
    blurb: 'Earns credits every round.',
    levels: [{ cost: 150, hp: 420, income: 70 }, { cost: 260, hp: 560, income: 115 }, { cost: 420, hp: 720, income: 170 }],
    limit: [2, 3, 4],
  },
  cannon: {
    kind: 'cannon', name: 'Pulse Cannon', size: 1, color: '#FF6B4A', icon: '◉',
    blurb: 'Steady single-target fire.',
    levels: [{ cost: 220, hp: 560, damage: 34 }, { cost: 380, hp: 760, damage: 50 }, { cost: 600, hp: 1000, damage: 70 }],
    range: 4500, cooldown: 8,
    limit: [2, 3, 4],
  },
  coil: {
    kind: 'coil', name: 'Arc Coil', size: 1, color: '#4FC3D9', icon: 'ϟ',
    blurb: 'Short-range arcs that hit every troop nearby.',
    levels: [{ cost: 380, hp: 500, damage: 26 }, { cost: 600, hp: 680, damage: 40 }, { cost: 880, hp: 880, damage: 56 }],
    range: 3000, cooldown: 12, splash: 1300,
    limit: [1, 2, 2],
  },
  lance: {
    kind: 'lance', name: 'Sky Lance', size: 1, color: '#2B3A8C', icon: '➶',
    blurb: 'Slow, huge hits from across the base.',
    levels: [{ cost: 340, hp: 460, damage: 95 }, { cost: 560, hp: 620, damage: 140 }, { cost: 860, hp: 820, damage: 195 }],
    range: 7000, cooldown: 24,
    limit: [1, 1, 2],
  },
  wall: {
    kind: 'wall', name: 'Barrier', size: 1, color: '#8A8A8A', icon: '▦',
    blurb: 'Blocks the way. Troops must break through.',
    levels: [{ cost: 15, hp: 700 }, { cost: 35, hp: 1150 }, { cost: 70, hp: 1700 }],
    limit: [24, 36, 48],
  },
  hangar: {
    kind: 'hangar', name: 'Hangar', size: 1, color: '#00C853', icon: '⌂',
    blurb: 'Holds your army. More hangars, bigger raids.',
    levels: [{ cost: 200, hp: 520, capacity: 10 }, { cost: 360, hp: 680, capacity: 15 }, { cost: 560, hp: 860, capacity: 21 }],
    limit: [2, 3, 3],
  },
};
export const BUILDING_KINDS = Object.keys(BUILDINGS) as BuildingKind[];
export const DEFENSES: readonly BuildingKind[] = ['cannon', 'coil', 'lance'];
export const isDefense = (k: BuildingKind) => DEFENSES.includes(k);

// ---------------------------------------------------------------- troops

export type TroopKind = 'trooper' | 'ranger' | 'ram' | 'titan';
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
  /** What it walks to first. */
  prefers: 'any' | 'defense' | 'wall';
  /** Damage multiplier against Barriers. */
  wallX: number;
}

export const UNITS: Record<UnitKind, UnitDef> = {
  trooper: {
    kind: 'trooper', name: 'Trooper', icon: '⚔', blurb: 'Cheap, tough enough, hits whatever is closest.',
    cost: 20, space: 1, hp: 120, damage: 13, cooldown: 10, range: 600, speed: 100, prefers: 'any', wallX: 1,
  },
  ranger: {
    kind: 'ranger', name: 'Ranger', icon: '➹', blurb: 'Fragile, fires from behind the line.',
    cost: 30, space: 1, hp: 60, damage: 11, cooldown: 10, range: 3000, speed: 120, prefers: 'any', wallX: 1,
  },
  ram: {
    kind: 'ram', name: 'Ram Drone', icon: '✹', blurb: 'Rushes the nearest Barrier and blows a hole in it.',
    cost: 50, space: 2, hp: 55, damage: 70, cooldown: 1, range: 500, speed: 200, prefers: 'wall', wallX: 12,
  },
  titan: {
    kind: 'titan', name: 'Siege Titan', icon: '⛨', blurb: 'Huge armour, walks straight to the defenses.',
    cost: 120, space: 5, hp: 950, damage: 32, cooldown: 15, range: 800, speed: 70, prefers: 'defense', wallX: 1,
  },
  hero: {
    kind: 'hero', name: 'Hero', icon: '★', blurb: 'Your Omega Assembly hero. One per raid, free.',
    cost: 0, space: 0, hp: 1300, damage: 62, cooldown: 10, range: 800, speed: 100, prefers: 'any', wallX: 1,
  },
};
export const TROOP_KINDS: TroopKind[] = ['trooper', 'ranger', 'ram', 'titan'];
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
