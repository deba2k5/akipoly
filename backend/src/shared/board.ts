/**
 * AKIPOLY: DOOMSDAY — board, heroes, cards and tuning numbers.
 *
 * Shared by the server engine and the web client, so it stays dependency-free.
 * All in-game money is ₡ "credits" (plain integers). Real USDC only moves at
 * buy-in and payout; credits never leave a game.
 */

export const BOARD_SIZE = 32;
export const START_CASH = 1500;
export const START_BONUS = 200;
export const VAULT_TILE = 8;
export const VAULT_BAIL = 50;
export const VAULT_MAX_TRIES = 3;
export const MAX_LEVEL = 4;
export const MORTGAGE_INTEREST = 1.1;

/** Hard length of a game in rounds; the last one is the Doomsday round. */
export const GAME_ROUNDS = 5;
/** Doomsday Clock: starts here, ticks −1 every full round, hits 0 as the last round starts. */
export const CLOCK_START = GAME_ROUNDS - 1;
/** Clock values at which Baron Dread strikes (each fires once per game). */
export const DOOM_EVENT_AT = [3, 1] as const;
/** Cost of "Vanguard Assemble" (clock +1). */
export const ASSEMBLE_COST = 200;
/** How many times the table may assemble in one game. 0 = off: games have a fixed length. */
export const ASSEMBLE_LIMIT = 0;
/** Rent multiplier once the clock hits zero. */
export const DOOMSDAY_RENT_X = 3;
/** Rent multiplier on tiles torn open by an Incursion. */
export const UNSTABLE_RENT_X = 2;
export const MAX_OPEN_OFFERS = 3;

export const MIN_PLAYERS = 2;
export const MAX_SEATS = 6;

/** Phase timers (ms). When one runs out the server plays the safe default. */
export const TIMERS = {
  pre: 25_000, // → auto roll
  dice: 8_000, // → accept the roll
  buy: 15_000, // → decline (goes to auction)
  auction: 10_000,
  auctionExtend: 5_000,
  debt: 40_000, // → auto-liquidate, then pay or go bankrupt
  post: 20_000, // → end turn
} as const;

export const LEVEL_NAMES = ['—', 'Outpost', 'Base', 'Fortress', 'Vanguard HQ'] as const;

// ---------------------------------------------------------------- sets

export type SetId = 'borough' | 'skullport' | 'arcanum' | 'valhold' | 'kovara' | 'spire' | 'haven' | 'varkovia';

export interface SetDef {
  id: SetId;
  name: string;
  color: string;
  /** Text colour that reads on `color`. */
  ink: string;
}

export const SETS: Record<SetId, SetDef> = {
  borough: { id: 'borough', name: 'The Borough', color: '#C08457', ink: '#171717' },
  skullport: { id: 'skullport', name: 'Skullport', color: '#9DB7FB', ink: '#171717' },
  arcanum: { id: 'arcanum', name: 'The Arcanum', color: '#FF80B5', ink: '#171717' },
  valhold: { id: 'valhold', name: 'New Valhold', color: '#FF6B4A', ink: '#171717' },
  kovara: { id: 'kovara', name: 'Kovara', color: '#A78BFA', ink: '#171717' },
  spire: { id: 'spire', name: 'The Spire', color: '#FFF500', ink: '#171717' },
  haven: { id: 'haven', name: 'Haven', color: '#2EC4B6', ink: '#171717' },
  varkovia: { id: 'varkovia', name: 'Varkovia', color: '#00C853', ink: '#171717' },
};

// ---------------------------------------------------------------- tiles

export type TileDef =
  | { kind: 'start'; name: string }
  | { kind: 'vault'; name: string }
  | { kind: 'rift'; name: string }
  | { kind: 'throne'; name: string }
  | {
      kind: 'property';
      name: string;
      set: SetId;
      price: number;
      buildCost: number;
      /** Rent at level 0..4. Level 0 doubles when the whole set is owned. */
      rent: [number, number, number, number, number];
    }
  | { kind: 'travel'; name: string; price: number }
  | { kind: 'lab'; name: string; price: number }
  | { kind: 'card'; name: string; deck: DeckId }
  | { kind: 'tax'; name: string; tax: 'flat' | 'dust'; amount: number };

export type OwnableKind = 'property' | 'travel' | 'lab';
export type OwnableTile = Extract<TileDef, { kind: OwnableKind }>;

const prop = (
  name: string,
  set: SetId,
  price: number,
  buildCost: number,
  rent: [number, number, number, number, number],
): TileDef => ({ kind: 'property', name, set, price, buildCost, rent });

/** 32 tiles, clockwise from START. Corners at 0, 8, 16, 24. */
export const TILES: readonly TileDef[] = [
  { kind: 'start', name: 'Vanguard Tower' }, // 0
  prop('Ferry Street', 'borough', 60, 50, [4, 20, 60, 180, 320]),
  { kind: 'card', name: 'Incursion', deck: 'incursion' },
  prop('Rooftop Row', 'borough', 60, 50, [6, 30, 90, 270, 400]),
  { kind: 'tax', name: 'Accords Fine', tax: 'flat', amount: 100 },
  { kind: 'travel', name: 'Skyjet', price: 200 },
  prop('Skullport Docks', 'skullport', 100, 50, [6, 30, 90, 270, 450]),
  prop('Skullport Bazaar', 'skullport', 120, 50, [8, 40, 100, 300, 500]),
  { kind: 'vault', name: 'The Vault' }, // 8
  prop('Arcanum Library', 'arcanum', 140, 100, [10, 50, 150, 450, 625]),
  { kind: 'lab', name: 'Forge Industries', price: 150 },
  prop('Mirror Hall', 'arcanum', 160, 100, [12, 60, 180, 500, 700]),
  { kind: 'card', name: 'Vanguard Files', deck: 'files' },
  { kind: 'travel', name: 'Starbridge', price: 200 },
  prop('Valhold Harbor', 'valhold', 180, 100, [14, 70, 200, 550, 750]),
  prop('Valhold Hall', 'valhold', 200, 100, [16, 80, 220, 600, 800]),
  { kind: 'rift', name: 'The Rift' }, // 16
  prop('Kovara Mines', 'kovara', 220, 150, [18, 90, 250, 700, 875]),
  { kind: 'card', name: 'Incursion', deck: 'incursion' },
  prop('Golden City', 'kovara', 240, 150, [20, 100, 300, 750, 925]),
  { kind: 'travel', name: 'Rift Tunnel', price: 200 },
  prop('Spire Labs', 'spire', 260, 150, [22, 110, 330, 800, 975]),
  { kind: 'lab', name: 'Atom Labs', price: 150 },
  prop('Spire Summit', 'spire', 280, 150, [24, 120, 360, 850, 1025]),
  { kind: 'throne', name: "Dread's Throne" }, // 24
  prop('Haven Academy', 'haven', 300, 200, [26, 130, 390, 900, 1100]),
  prop('Haven Sanctuary', 'haven', 320, 200, [28, 150, 450, 1000, 1200]),
  { kind: 'card', name: 'Vanguard Files', deck: 'files' },
  { kind: 'travel', name: 'Mystic Gate', price: 200 },
  { kind: 'tax', name: 'Dust Tax', tax: 'dust', amount: 10 },
  prop('Varkov Square', 'varkovia', 350, 200, [35, 175, 500, 1100, 1300]),
  prop('Dread Citadel', 'varkovia', 400, 200, [50, 200, 600, 1400, 1700]),
];

export const TRAVEL_RENT = [25, 50, 100, 200] as const;
export const LAB_MULT = { one: 4, both: 10 } as const;

export function isOwnable(t: TileDef): t is OwnableTile {
  return t.kind === 'property' || t.kind === 'travel' || t.kind === 'lab';
}

export const SET_TILES: Record<SetId, number[]> = Object.fromEntries(
  (Object.keys(SETS) as SetId[]).map((s) => [
    s,
    TILES.flatMap((t, i) => (t.kind === 'property' && t.set === s ? [i] : [])),
  ]),
) as Record<SetId, number[]>;

export const TRAVEL_TILES = TILES.flatMap((t, i) => (t.kind === 'travel' ? [i] : []));
export const LAB_TILES = TILES.flatMap((t, i) => (t.kind === 'lab' ? [i] : []));
export const OWNABLE_TILES = TILES.flatMap((t, i) => (isOwnable(t) ? [i] : []));

// ---------------------------------------------------------------- heroes

/** The Omega Assembly: ten original blocky heroes (art in /public/heroes/<id>/). */
export type HeroId =
  | 'forge'
  | 'compass'
  | 'thunder'
  | 'rust'
  | 'viper'
  | 'arrow'
  | 'mystic'
  | 'micro'
  | 'axiom'
  | 'sun';

export interface HeroDef {
  id: HeroId;
  name: string;
  /** Two letters, used where the art is too small to read. */
  tag: string;
  /** Signature colour (token base, highlights). */
  color: string;
  /** Text colour that reads on `color`. */
  ink: string;
  /** One-line flavour for the hero card. */
  blurb: string;
  power: string;
  /** Uses per game; 0 = always-on passive. */
  uses: number;
  /** How the power is triggered. */
  trigger: 'passive' | 'pre' | 'pre-target' | 'dice';
}

export const HEROES: Record<HeroId, HeroDef> = {
  forge: {
    id: 'forge',
    name: 'Forge Sentinel',
    tag: 'FS',
    color: '#1C8A8C',
    ink: '#FFFDF2',
    blurb: 'Armoured engineer with a sun-core reactor.',
    power: 'Repulsor Payday — collect ₡50 extra every time you pass Vanguard Tower. Always on.',
    uses: 0,
    trigger: 'passive',
  },
  compass: {
    id: 'compass',
    name: 'Compass Captain',
    tag: 'CC',
    color: '#2F6B3A',
    ink: '#FFFDF2',
    blurb: 'Never lost, never retreats. Carries the star-plate shield.',
    power: 'Shield Up — arm before rolling: the next rent you owe that turn is blocked. Once.',
    uses: 1,
    trigger: 'pre',
  },
  thunder: {
    id: 'thunder',
    name: 'Thunder Warden',
    tag: 'TW',
    color: '#2B3A8C',
    ink: '#FFFDF2',
    blurb: 'Storm-staff guardian of the sky gates.',
    power: 'Thunder Recall — reroll both dice once per game.',
    uses: 1,
    trigger: 'dice',
  },
  rust: {
    id: 'rust',
    name: 'Rust Titan',
    tag: 'RT',
    color: '#C8602E',
    ink: '#171717',
    blurb: 'A walking landslide. Walls are a suggestion.',
    power: 'Unbreakable — smash out of the Vault for free, every time.',
    uses: 0,
    trigger: 'passive',
  },
  viper: {
    id: 'viper',
    name: 'Shadow Viper',
    tag: 'SV',
    color: '#1E1E1E',
    ink: '#8BE02E',
    blurb: 'Silent, venom-green, gone before you look.',
    power: 'Unseen — arm before rolling: the tile you land on does nothing. Once.',
    uses: 1,
    trigger: 'pre',
  },
  arrow: {
    id: 'arrow',
    name: 'Arrow Ranger',
    tag: 'AR',
    color: '#5B7A2E',
    ink: '#FFFDF2',
    blurb: 'Never misses. Never.',
    power: 'Trick Shot — after a roll, choose to move any number from 2 to 12 instead. Once.',
    uses: 1,
    trigger: 'dice',
  },
  mystic: {
    id: 'mystic',
    name: 'Mystic Arcanist',
    tag: 'MA',
    color: '#6B3FA0',
    ink: '#FFFDF2',
    blurb: 'Folds space with a crystal sigil.',
    power: 'Portal Swap — trade board positions with any player. Once.',
    uses: 1,
    trigger: 'pre-target',
  },
  micro: {
    id: 'micro',
    name: 'Micro Nova',
    tag: 'MN',
    color: '#FF6B4A',
    ink: '#171717',
    blurb: 'Shrinks to a spark, hits like a comet.',
    power: 'Size Shift — after a roll, move one tile more or less. 3 uses.',
    uses: 3,
    trigger: 'dice',
  },
  axiom: {
    id: 'axiom',
    name: 'Axiom Core',
    tag: 'AC',
    color: '#4FC3D9',
    ink: '#171717',
    blurb: 'Synthetic mind, density on demand.',
    power: 'Gravity Well — drag an opponent 3 tiles toward you. Once.',
    uses: 1,
    trigger: 'pre-target',
  },
  sun: {
    id: 'sun',
    name: 'Sun Regent',
    tag: 'SR',
    color: '#E0A82E',
    ink: '#171717',
    blurb: 'Crowned ruler of golden Kovara.',
    power: 'Kovarite Engineering — Kovara upgrades cost 25% less. Always on.',
    uses: 0,
    trigger: 'passive',
  },
};

export const HERO_IDS = Object.keys(HEROES) as HeroId[];
export const ONYX_DISCOUNT = 0.75;
export const FORGE_BONUS = 50;

/** The four camera angles each hero was rendered from. */
export type HeroView = 'front' | 'three_quarter' | 'side' | 'back';
export const heroArt = (id: HeroId, view: HeroView = 'three_quarter') => `/heroes/${id}/${view}.webp`;

// ---------------------------------------------------------------- cards

export type DeckId = 'incursion' | 'files';

export const DECKS: Record<DeckId, { name: string; cards: readonly string[] }> = {
  incursion: {
    name: 'Incursion',
    cards: [
      'Portal to Vanguard Tower — advance to START and collect ₡200.',
      'Hitch a ride: advance to the nearest transit. If owned, pay double rent.',
      'Time slip! Go back 3 tiles.',
      "Captured by Dread's sentries. Go to the Vault.",
      'Vault Pass — keep it to walk out of the Vault for free.',
      'Multiverse dividend: collect ₡150.',
      'Incursion damage: pay ₡25 for every upgrade level you own.',
      'Summoned to Varkovia — advance to Dread Citadel.',
      'Reality swap: trade places with a random player.',
      "Dread's tribute: pay every player ₡50.",
    ],
  },
  files: {
    name: 'Vanguard Files',
    cards: [
      'Vanguard payday: collect ₡200.',
      'Med-bay bill: pay ₡100.',
      'Team-up! Collect ₡50 from every player.',
      'Vault Pass — keep it to walk out of the Vault for free.',
      'Framed by the Trickster. Go to the Vault.',
      'Insurance payout: collect ₡100.',
      'Training bonus: collect ₡25.',
      'Advance to Vanguard Tower and collect ₡200.',
      "Sabotage Dread's machine: Doomsday Clock +1.",
      "Dread's spies strike: Doomsday Clock −1.",
    ],
  },
};

export const DOOM_EVENTS = {
  raid: 'Doombot Raid — the most fortified tile on the board loses one upgrade level.',
  levy: 'Varkov Levy — every player pays 5% of their net worth into the Rift.',
  incursion: 'Incursion — two tiles tear open. Their rent is doubled for the rest of the game.',
} as const;
export type DoomEventId = keyof typeof DOOM_EVENTS;

// ---------------------------------------------------------------- randomness

/**
 * Everything random comes from one on-chain VRF word per roll. Different bit
 * ranges feed different decisions, so anyone can recompute them from the word.
 */
export function diceFromWord(word: bigint): [number, number] {
  return [Number(word % 6n) + 1, Number((word / 6n) % 6n) + 1];
}

/** An independent pick in [0, n) from bits `shift`.. of the word. */
export function pickFromWord(word: bigint, shift: number, n: number): number {
  if (n <= 0) return 0;
  return Number((word >> BigInt(shift)) % BigInt(n));
}

export const WORD_BITS = {
  card: 64,
  cardTarget: 96,
  doomEvent: 128,
  doomTargetA: 160,
  doomTargetB: 192,
} as const;
