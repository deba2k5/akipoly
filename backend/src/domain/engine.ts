/**
 * AKIPOLY: DOOMSDAY — the pure game engine.
 *
 * No I/O and no clock of its own: every function takes the current state and
 * `now` (ms) and returns a NEW state. All randomness comes from VRF words passed
 * to applyDice, so a game can be replayed from its actions and words.
 *
 * Turn phases:
 *   pre ──roll──▶ rolling ──VRF word──▶ [dice] ──▶ move + land ──▶ buy / auction / debt ──▶ post ──end──▶ next pre
 *   (doubles send you back to `pre` for another roll; three doubles go to the Vault)
 *
 * The service layer persists the state, asks the chain for a word whenever
 * `rollSeq` goes up, and calls applyTimeout when `deadline` passes.
 */
import {
  ASSEMBLE_COST,
  ASSEMBLE_LIMIT,
  BOARD_SIZE,
  CLOCK_START,
  DECKS,
  DOOMSDAY_RENT_X,
  DOOM_EVENTS,
  DOOM_EVENT_AT,
  GAME_ROUNDS,
  HEROES,
  LAB_MULT,
  LAB_TILES,
  MAX_LEVEL,
  MAX_OPEN_OFFERS,
  MORTGAGE_INTEREST,
  FORGE_BONUS,
  ONYX_DISCOUNT,
  OWNABLE_TILES,
  SET_TILES,
  START_BONUS,
  START_CASH,
  TILES,
  TIMERS,
  TRAVEL_RENT,
  TRAVEL_TILES,
  UNSTABLE_RENT_X,
  VAULT_BAIL,
  VAULT_MAX_TRIES,
  VAULT_TILE,
  WORD_BITS,
  diceFromWord,
  isOwnable,
  pickFromWord,
  type DeckId,
  type DoomEventId,
  type HeroId,
  type SetId,
} from '../shared/board.js';

export class EngineError extends Error {}
const fail = (message: string): never => {
  throw new EngineError(message);
};

// ---------------------------------------------------------------- state

export type Phase = 'pre' | 'rolling' | 'dice' | 'buy' | 'auction' | 'debt' | 'post' | 'over';

export interface PlayerState {
  id: string;
  name: string;
  hero: HeroId;
  pos: number;
  cash: number;
  bankrupt: boolean;
  /** Final place; set on bankruptcy or at the end. */
  placement: number | null;
  /** Round the player went bankrupt in. */
  outRound: number | null;
  inVault: boolean;
  vaultTries: number;
  vaultPasses: number;
  /** Hero power uses left (0 for passives). */
  powerLeft: number;
  shield: boolean;
  veil: boolean;
}

export interface TileState {
  owner: string | null;
  level: number;
  mortgaged: boolean;
  /** Torn open by an Incursion: double rent for the rest of the game. */
  unstable: boolean;
}

export interface TradeSide {
  cash: number;
  tiles: number[];
  passes: number;
}

export interface Offer {
  id: number;
  from: string;
  to: string;
  /** What `from` hands over. */
  give: TradeSide;
  /** What `from` asks for in return. */
  get: TradeSide;
}

export type Payee = { to: 'bank' } | { to: 'rift' } | { to: 'player'; id: string } | { to: 'each'; ids: string[] };

export interface Debt {
  amount: number;
  payee: Payee;
  reason: string;
  /** What happens once it is paid: finish the landing, or move out of the Vault. */
  resume: 'after' | 'vaultMove';
}

export interface Auction {
  tile: number;
  bid: number;
  bidder: string | null;
  endsAt: number;
}

export type LogKind = 'move' | 'buy' | 'rent' | 'card' | 'doom' | 'vault' | 'trade' | 'power' | 'bank' | 'info';
export interface LogEntry {
  n: number;
  kind: LogKind;
  text: string;
}

export interface GameState {
  v: 1;
  /** Seat order. */
  order: string[];
  players: Record<string, PlayerState>;
  /** Index = tile; null for tiles nobody can own. */
  tiles: (TileState | null)[];
  turn: string;
  turnNo: number;
  round: number;
  phase: Phase;
  /** ms epoch when the current phase times out; null while waiting on the chain. */
  deadline: number | null;
  dice: [number, number] | null;
  /** VRF word behind the latest dice (decimal). */
  word: string | null;
  doubles: number;
  /** The current roll was doubles: roll again after landing. */
  again: boolean;
  /** Bumped on every roll request; the service draws one VRF word per value. */
  rollSeq: number;
  rollFor: 'move' | 'vault' | 'reroll';
  jumped: boolean;
  lastMove: { player: string; from: number; to: number; n: number } | null;
  auction: Auction | null;
  debt: Debt | null;
  /** Taxes and fines pile up here; landing on The Rift collects it. */
  rift: number;
  clock: number;
  assembles: number;
  assembledThisRound: string[];
  doomFired: number[];
  doomsday: boolean;
  finalRound: number | null;
  offers: Offer[];
  offerSeq: number;
  card: { deck: DeckId; index: number; player: string; n: number } | null;
  doomEvent: { id: DoomEventId; tiles: number[]; n: number } | null;
  log: LogEntry[];
  logSeq: number;
  winners: string[] | null;
}

// ---------------------------------------------------------------- actions

export type Action =
  | { t: 'roll' }
  | { t: 'accept' }
  | { t: 'reroll' }
  | { t: 'stretch'; dir: 1 | -1 }
  | { t: 'aim'; total: number }
  | { t: 'buy' }
  | { t: 'decline' }
  | { t: 'bid'; amount: number }
  | { t: 'build'; tile: number }
  | { t: 'sell'; tile: number }
  | { t: 'mortgage'; tile: number }
  | { t: 'unmortgage'; tile: number }
  | { t: 'bail' }
  | { t: 'pass' }
  | { t: 'power'; target?: string }
  | { t: 'jump'; tile: number }
  | { t: 'pay' }
  | { t: 'bankrupt' }
  | { t: 'end' }
  | { t: 'assemble' }
  | { t: 'offer'; to: string; give: TradeSide; get: TradeSide }
  | { t: 'acceptOffer'; id: number }
  | { t: 'declineOffer'; id: number }
  | { t: 'cancelOffer'; id: number };

// ---------------------------------------------------------------- setup

export interface Seat {
  id: string;
  name: string;
  hero: HeroId;
}

export function newGame(seats: readonly Seat[], now: number): GameState {
  if (seats.length < 2) fail('need at least two players');
  const players: Record<string, PlayerState> = {};
  for (const s of seats) {
    players[s.id] = {
      id: s.id,
      name: s.name,
      hero: s.hero,
      pos: 0,
      cash: START_CASH,
      bankrupt: false,
      placement: null,
      outRound: null,
      inVault: false,
      vaultTries: 0,
      vaultPasses: 0,
      powerLeft: HEROES[s.hero].uses,
      shield: false,
      veil: false,
    };
  }
  const s: GameState = {
    v: 1,
    order: seats.map((x) => x.id),
    players,
    tiles: TILES.map((t) => (isOwnable(t) ? { owner: null, level: 0, mortgaged: false, unstable: false } : null)),
    turn: seats[0]!.id,
    turnNo: 1,
    round: 1,
    phase: 'pre',
    deadline: now + TIMERS.pre,
    dice: null,
    word: null,
    doubles: 0,
    again: false,
    rollSeq: 0,
    rollFor: 'move',
    jumped: false,
    lastMove: null,
    auction: null,
    debt: null,
    rift: 0,
    clock: CLOCK_START,
    assembles: 0,
    assembledThisRound: [],
    doomFired: [],
    doomsday: false,
    finalRound: null,
    offers: [],
    offerSeq: 0,
    card: null,
    doomEvent: null,
    log: [],
    logSeq: 0,
    winners: null,
  };
  log(s, 'info', `The Doomsday Clock reads ${CLOCK_START}. ${players[s.turn]!.name} rolls first.`);
  return s;
}

// ---------------------------------------------------------------- read helpers (shared with the UI)

const roundTo10 = (x: number) => Math.round(x / 10) * 10;

export const aliveIds = (s: GameState) => s.order.filter((id) => !s.players[id]!.bankrupt);

export function ownsSet(s: GameState, id: string, set: SetId): boolean {
  return SET_TILES[set].every((i) => s.tiles[i]!.owner === id);
}

export function buildCost(s: GameState, id: string, tile: number): number {
  const def = TILES[tile]!;
  if (def.kind !== 'property') return 0;
  const discount = s.players[id]?.hero === 'sun' && def.set === 'kovara' ? ONYX_DISCOUNT : 1;
  return Math.round(def.buildCost * discount);
}

export const mortgageValue = (tile: number) => {
  const def = TILES[tile]!;
  return isOwnable(def) ? Math.floor(def.price / 2) : 0;
};
export const unmortgageCost = (tile: number) => Math.ceil(mortgageValue(tile) * MORTGAGE_INTEREST);

/** Rent a visitor owes on `tile` right now. */
export function rentFor(s: GameState, tile: number, diceSum: number): number {
  const t = s.tiles[tile];
  const def = TILES[tile]!;
  if (!t || !t.owner || t.mortgaged) return 0;
  let rent = 0;
  if (def.kind === 'property') {
    rent = t.level > 0 ? def.rent[t.level]! : def.rent[0] * (ownsSet(s, t.owner, def.set) ? 2 : 1);
  } else if (def.kind === 'travel') {
    const n = TRAVEL_TILES.filter((i) => s.tiles[i]!.owner === t.owner).length;
    rent = TRAVEL_RENT[n - 1]!;
  } else if (def.kind === 'lab') {
    const n = LAB_TILES.filter((i) => s.tiles[i]!.owner === t.owner).length;
    rent = diceSum * (n === 2 ? LAB_MULT.both : LAB_MULT.one);
  }
  if (t.unstable) rent *= UNSTABLE_RENT_X;
  if (s.doomsday) rent *= DOOMSDAY_RENT_X;
  return rent;
}

/** Cash + property value (half if mortgaged) + upgrades at cost. Decides the winner at Doomsday. */
export function netWorth(s: GameState, id: string): number {
  const p = s.players[id];
  if (!p || p.bankrupt) return 0;
  let w = p.cash;
  for (const i of OWNABLE_TILES) {
    const t = s.tiles[i]!;
    if (t.owner !== id) continue;
    const def = TILES[i]!;
    if (!isOwnable(def)) continue;
    w += t.mortgaged ? mortgageValue(i) : def.price;
    if (def.kind === 'property') w += t.level * def.buildCost;
  }
  return w;
}

export function canBuild(s: GameState, id: string, tile: number): string | null {
  const def = TILES[tile];
  const t = s.tiles[tile];
  if (!def || def.kind !== 'property' || !t) return 'only districts can be upgraded';
  if (t.owner !== id) return 'you do not own this';
  if (!ownsSet(s, id, def.set)) return 'own the whole set first';
  if (SET_TILES[def.set].some((i) => s.tiles[i]!.mortgaged)) return 'unmortgage the set first';
  if (t.level >= MAX_LEVEL) return 'already a Vanguard HQ';
  if (s.players[id]!.cash < buildCost(s, id, tile)) return 'not enough credits';
  return null;
}

export function canMortgage(s: GameState, id: string, tile: number): string | null {
  const def = TILES[tile];
  const t = s.tiles[tile];
  if (!def || !t || !isOwnable(def)) return 'not ownable';
  if (t.owner !== id) return 'you do not own this';
  if (t.mortgaged) return 'already mortgaged';
  if (def.kind === 'property' && SET_TILES[def.set].some((i) => s.tiles[i]!.level > 0)) {
    return 'sell the upgrades in this set first';
  }
  return null;
}

/** Ask the chain for a word? The service compares rollSeq before and after each call. */
export const awaitingRoll = (s: GameState) => s.phase === 'rolling';

// ---------------------------------------------------------------- internals

function log(s: GameState, kind: LogKind, text: string) {
  s.logSeq += 1;
  s.log.push({ n: s.logSeq, kind, text });
  if (s.log.length > 40) s.log.splice(0, s.log.length - 40);
}

const cur = (s: GameState) => s.players[s.turn]!;
const nameOf = (s: GameState, id: string) => s.players[id]?.name ?? 'someone';
const tileName = (i: number) => TILES[i]!.name;
const diceSum = (s: GameState) => (s.dice ? s.dice[0] + s.dice[1] : 0);
const clone = (s: GameState): GameState => structuredClone(s);

function setPhase(s: GameState, phase: Phase, now: number) {
  s.phase = phase;
  s.deadline =
    phase === 'rolling' || phase === 'over'
      ? null
      : phase === 'auction'
        ? s.auction!.endsAt
        : now + TIMERS[phase];
}

function credit(s: GameState, payee: Payee, amount: number) {
  if (payee.to === 'player') s.players[payee.id]!.cash += amount;
  else if (payee.to === 'rift') s.rift += amount;
  else if (payee.to === 'each') {
    const share = Math.floor(amount / Math.max(1, payee.ids.length));
    for (const id of payee.ids) s.players[id]!.cash += share;
  }
}

/**
 * The turn player pays. Returns true if paid on the spot; false means the game
 * is now in `debt` and continues from `resume` once the player raises the cash.
 */
function charge(
  s: GameState,
  amount: number,
  payee: Payee,
  reason: string,
  resume: Debt['resume'],
  now: number,
): boolean {
  const p = cur(s);
  if (amount <= 0) return true;
  if (p.cash >= amount) {
    p.cash -= amount;
    credit(s, payee, amount);
    return true;
  }
  s.debt = { amount, payee, reason, resume };
  log(s, 'bank', `${p.name} owes ₡${amount} (${reason}) but has ₡${p.cash}. Raise credits or go bankrupt.`);
  setPhase(s, 'debt', now);
  return false;
}

/** Someone who isn't the turn player pays what they can, never into debt. */
function skim(s: GameState, id: string, amount: number): number {
  const p = s.players[id]!;
  const take = Math.max(0, Math.min(p.cash, amount));
  p.cash -= take;
  return take;
}

/** The landing is fully resolved: roll again on doubles, else wrap up the turn. */
function afterResolve(s: GameState, now: number) {
  if (s.phase === 'over' || cur(s).bankrupt) return;
  if (s.again && !cur(s).inVault) {
    log(s, 'move', `Doubles — ${cur(s).name} rolls again.`);
    setPhase(s, 'pre', now);
  } else {
    setPhase(s, 'post', now);
  }
}

function goToVault(s: GameState, now: number) {
  const p = cur(s);
  p.pos = VAULT_TILE;
  p.inVault = true;
  p.vaultTries = 0;
  s.doubles = 0;
  s.again = false;
  log(s, 'vault', `${p.name} is locked in the Vault.`);
  setPhase(s, 'post', now);
}

function move(s: GameState, steps: number, now: number, opts: { doubleRent?: boolean } = {}) {
  const p = cur(s);
  const from = p.pos;
  const to = (((from + steps) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
  if (steps > 0 && from + steps >= BOARD_SIZE) {
    const bonus = START_BONUS + (p.hero === 'forge' ? FORGE_BONUS : 0);
    p.cash += bonus;
    log(s, 'bank', `${p.name} passes Vanguard Tower: +₡${bonus}.`);
  }
  p.pos = to;
  s.lastMove = { player: p.id, from, to, n: s.logSeq + 1 };
  log(s, 'move', `${p.name} moves to ${tileName(to)}.`);
  land(s, now, opts);
}

const moveTo = (s: GameState, target: number, now: number, opts: { doubleRent?: boolean } = {}) =>
  move(s, (target - cur(s).pos + BOARD_SIZE) % BOARD_SIZE || BOARD_SIZE, now, opts);

function land(s: GameState, now: number, opts: { doubleRent?: boolean }) {
  const p = cur(s);
  const i = p.pos;
  const def = TILES[i]!;
  if (p.veil) {
    p.veil = false;
    log(s, 'power', `${p.name} slips past ${def.name} unseen.`);
    return afterResolve(s, now);
  }
  switch (def.kind) {
    case 'start':
    case 'vault':
      return afterResolve(s, now);
    case 'rift':
      if (s.rift > 0) {
        log(s, 'bank', `${p.name} reaches into the Rift and pulls out ₡${s.rift}.`);
        p.cash += s.rift;
        s.rift = 0;
      }
      return afterResolve(s, now);
    case 'throne':
      log(s, 'vault', `${p.name} kneels at Dread's Throne.`);
      return goToVault(s, now);
    case 'tax': {
      const amount = def.tax === 'flat' ? def.amount : roundTo10((p.cash * def.amount) / 100);
      log(s, 'bank', `${def.name}: ${p.name} pays ₡${amount} into the Rift.`);
      if (charge(s, amount, { to: 'rift' }, def.name, 'after', now)) afterResolve(s, now);
      return;
    }
    case 'card':
      return drawCard(s, def.deck, now);
    case 'property':
    case 'travel':
    case 'lab': {
      const t = s.tiles[i]!;
      if (!t.owner) {
        setPhase(s, 'buy', now);
        return;
      }
      if (t.owner === p.id || t.mortgaged) return afterResolve(s, now);
      const rent = rentFor(s, i, diceSum(s)) * (opts.doubleRent ? 2 : 1);
      if (p.shield) {
        p.shield = false;
        log(s, 'power', `${p.name}'s shield blocks ₡${rent} rent at ${def.name}.`);
        return afterResolve(s, now);
      }
      log(s, 'rent', `${p.name} pays ₡${rent} rent to ${nameOf(s, t.owner)} at ${def.name}.`);
      if (charge(s, rent, { to: 'player', id: t.owner }, `rent at ${def.name}`, 'after', now)) afterResolve(s, now);
      return;
    }
  }
}

function drawCard(s: GameState, deck: DeckId, now: number) {
  const p = cur(s);
  const word = BigInt(s.word ?? '0');
  const cards = DECKS[deck].cards;
  const index = pickFromWord(word, WORD_BITS.card, cards.length);
  s.card = { deck, index, player: p.id, n: s.logSeq + 1 };
  log(s, 'card', `${DECKS[deck].name}: ${cards[index]}`);
  const others = aliveIds(s).filter((id) => id !== p.id);

  if (deck === 'incursion') {
    switch (index) {
      case 0:
        return moveTo(s, 0, now);
      case 1: {
        const steps = Math.min(...TRAVEL_TILES.map((t) => (t - p.pos + BOARD_SIZE) % BOARD_SIZE || BOARD_SIZE));
        return move(s, steps, now, { doubleRent: true });
      }
      case 2:
        return move(s, -3, now);
      case 3:
        return goToVault(s, now);
      case 4:
        p.vaultPasses += 1;
        return afterResolve(s, now);
      case 5:
        p.cash += 150;
        return afterResolve(s, now);
      case 6: {
        const levels = OWNABLE_TILES.reduce((n, i) => n + (s.tiles[i]!.owner === p.id ? s.tiles[i]!.level : 0), 0);
        if (charge(s, levels * 25, { to: 'rift' }, 'Incursion damage', 'after', now)) afterResolve(s, now);
        return;
      }
      case 7:
        return moveTo(s, 31, now);
      case 8: {
        const free = others.filter((id) => !s.players[id]!.inVault);
        if (free.length > 0) {
          const target = s.players[free[pickFromWord(word, WORD_BITS.cardTarget, free.length)]!]!;
          [p.pos, target.pos] = [target.pos, p.pos];
          log(s, 'move', `${p.name} and ${target.name} swap places.`);
        }
        return afterResolve(s, now);
      }
      default: {
        if (others.length === 0) return afterResolve(s, now);
        if (charge(s, 50 * others.length, { to: 'each', ids: others }, "Dread's tribute", 'after', now)) {
          afterResolve(s, now);
        }
        return;
      }
    }
  }

  switch (index) {
    case 0:
      p.cash += 200;
      return afterResolve(s, now);
    case 1:
      if (charge(s, 100, { to: 'rift' }, 'Med-bay bill', 'after', now)) afterResolve(s, now);
      return;
    case 2: {
      let got = 0;
      for (const id of others) got += skim(s, id, 50);
      p.cash += got;
      return afterResolve(s, now);
    }
    case 3:
      p.vaultPasses += 1;
      return afterResolve(s, now);
    case 4:
      return goToVault(s, now);
    case 5:
      p.cash += 100;
      return afterResolve(s, now);
    case 6:
      p.cash += 25;
      return afterResolve(s, now);
    case 7:
      return moveTo(s, 0, now);
    case 8:
      if (!s.doomsday) s.clock = Math.min(CLOCK_START, s.clock + 1);
      return afterResolve(s, now);
    default:
      tickClock(s, false);
      return afterResolve(s, now);
  }
}

/** Clock −1. `onWrap`: called as a new round begins (that round becomes the final one at zero). */
function tickClock(s: GameState, onWrap: boolean) {
  if (s.doomsday) return;
  s.clock -= 1;
  log(s, 'doom', `The Doomsday Clock ticks to ${Math.max(0, s.clock)}.`);
  if ((DOOM_EVENT_AT as readonly number[]).includes(s.clock) && !s.doomFired.includes(s.clock)) {
    s.doomFired.push(s.clock);
    doomEvent(s);
  }
  if (s.clock <= 0) {
    s.clock = 0;
    s.doomsday = true;
    s.finalRound = onWrap ? s.round : s.round + 1;
    log(s, 'doom', `DOOMSDAY. All rent is tripled. The game ends after round ${s.finalRound}.`);
  }
}

function doomEvent(s: GameState) {
  const word = BigInt(s.word ?? '0');
  const ids: DoomEventId[] = ['raid', 'levy', 'incursion'];
  let id = ids[pickFromWord(word, WORD_BITS.doomEvent, ids.length)]!;
  const tiles: number[] = [];

  if (id === 'raid') {
    let best = -1;
    for (const i of OWNABLE_TILES) {
      const t = s.tiles[i]!;
      if (t.level > 0 && (best < 0 || t.level >= s.tiles[best]!.level)) best = i;
    }
    if (best < 0) id = 'levy';
    else {
      s.tiles[best]!.level -= 1;
      tiles.push(best);
    }
  }
  if (id === 'levy') {
    for (const pid of aliveIds(s)) s.rift += skim(s, pid, roundTo10(netWorth(s, pid) * 0.05));
  }
  if (id === 'incursion') {
    const open = OWNABLE_TILES.filter((i) => !s.tiles[i]!.unstable);
    if (open.length > 0) {
      const a = open.splice(pickFromWord(word, WORD_BITS.doomTargetA, open.length), 1)[0]!;
      tiles.push(a);
      if (open.length > 0) tiles.push(open[pickFromWord(word, WORD_BITS.doomTargetB, open.length)]!);
      for (const i of tiles) s.tiles[i]!.unstable = true;
    }
  }
  s.doomEvent = { id, tiles, n: s.logSeq + 1 };
  const where = tiles.length ? ` (${tiles.map(tileName).join(', ')})` : '';
  log(s, 'doom', `BARON DREAD STRIKES. ${DOOM_EVENTS[id]}${where}`);
}

function startTurn(s: GameState, id: string, now: number) {
  s.turn = id;
  s.turnNo += 1;
  s.doubles = 0;
  s.again = false;
  s.jumped = false;
  s.rollFor = 'move';
  setPhase(s, 'pre', now);
}

function nextTurn(s: GameState, now: number) {
  const p = cur(s);
  p.shield = false;
  p.veil = false;
  if (aliveIds(s).length <= 1) return finish(s);
  const len = s.order.length;
  const idx = s.order.indexOf(s.turn);
  let j = idx;
  for (let k = 1; k <= len; k++) {
    j = (idx + k) % len;
    if (!s.players[s.order[j]!]!.bankrupt) break;
  }
  if (j <= idx) {
    s.round += 1;
    s.assembledThisRound = [];
    if (s.doomsday && s.finalRound !== null && s.round > s.finalRound) return finish(s);
    tickClock(s, true);
    // Hard cap: whatever cards did to the clock, the last round is always Doomsday.
    if (!s.doomsday && s.round >= GAME_ROUNDS) {
      s.clock = 0;
      s.doomsday = true;
      s.finalRound = s.round;
      log(s, 'doom', `DOOMSDAY. All rent is tripled. This is the final round.`);
    }
  }
  startTurn(s, s.order[j]!, now);
}

function finish(s: GameState) {
  const alive = aliveIds(s);
  const worth = new Map(alive.map((id) => [id, netWorth(s, id)]));
  for (const id of alive) {
    const w = worth.get(id)!;
    s.players[id]!.placement = 1 + alive.filter((o) => worth.get(o)! > w).length;
  }
  s.winners = alive.filter((id) => s.players[id]!.placement === 1);
  s.phase = 'over';
  s.deadline = null;
  s.auction = null;
  s.debt = null;
  s.offers = [];
  const names = s.winners.map((id) => nameOf(s, id)).join(' & ');
  log(s, 'info', s.winners.length === 1 ? `${names} wins the multiverse.` : `${names} share the multiverse.`);
}

function bankrupt(s: GameState, id: string, creditor: string | null, now: number) {
  const p = s.players[id]!;
  p.placement = aliveIds(s).length;
  p.outRound = s.round;
  // Upgrades go back to the bank at half price first.
  for (const i of OWNABLE_TILES) {
    const t = s.tiles[i]!;
    const def = TILES[i]!;
    if (t.owner !== id) continue;
    if (def.kind === 'property' && t.level > 0) {
      p.cash += Math.floor((t.level * def.buildCost) / 2);
      t.level = 0;
    }
    if (creditor) t.owner = creditor;
    else Object.assign(t, { owner: null, mortgaged: false });
  }
  if (creditor) {
    const c = s.players[creditor]!;
    c.cash += Math.max(0, p.cash);
    c.vaultPasses += p.vaultPasses;
  }
  p.cash = 0;
  p.vaultPasses = 0;
  p.bankrupt = true;
  p.inVault = false;
  s.offers = s.offers.filter((o) => o.from !== id && o.to !== id);
  log(s, 'bank', `${p.name} is bankrupt${creditor ? ` — everything goes to ${nameOf(s, creditor)}` : ''}.`);
  if (s.turn === id) {
    s.debt = null;
    s.again = false;
    nextTurn(s, now);
  } else if (aliveIds(s).length <= 1) finish(s);
}

function settleDebt(s: GameState, now: number) {
  const d = s.debt!;
  const p = cur(s);
  p.cash -= d.amount;
  credit(s, d.payee, d.amount);
  s.debt = null;
  log(s, 'bank', `${p.name} pays off ₡${d.amount}.`);
  if (d.resume === 'vaultMove') move(s, diceSum(s), now);
  else afterResolve(s, now);
}

function sellAll(s: GameState, id: string) {
  for (const i of [...OWNABLE_TILES].reverse()) {
    const t = s.tiles[i]!;
    const def = TILES[i]!;
    if (t.owner !== id) continue;
    if (def.kind === 'property' && t.level > 0) {
      s.players[id]!.cash += Math.floor((t.level * def.buildCost) / 2);
      t.level = 0;
    }
  }
  for (const i of OWNABLE_TILES) {
    const t = s.tiles[i]!;
    if (t.owner === id && !t.mortgaged) {
      t.mortgaged = true;
      s.players[id]!.cash += mortgageValue(i);
    }
  }
}

function requestRoll(s: GameState, rollFor: GameState['rollFor']) {
  s.rollFor = rollFor;
  s.rollSeq += 1;
  s.phase = 'rolling';
  s.deadline = null;
}

function startAuction(s: GameState, now: number) {
  const tile = cur(s).pos;
  s.auction = { tile, bid: 0, bidder: null, endsAt: now + TIMERS.auction };
  log(s, 'buy', `${tileName(tile)} goes to auction.`);
  setPhase(s, 'auction', now);
}

function closeAuction(s: GameState, now: number) {
  const a = s.auction!;
  s.auction = null;
  if (a.bidder && s.players[a.bidder]!.cash >= a.bid && !s.players[a.bidder]!.bankrupt) {
    s.players[a.bidder]!.cash -= a.bid;
    s.tiles[a.tile]!.owner = a.bidder;
    log(s, 'buy', `${nameOf(s, a.bidder)} wins ${tileName(a.tile)} for ₡${a.bid}.`);
  } else {
    log(s, 'buy', `No sale — ${tileName(a.tile)} stays free.`);
  }
  afterResolve(s, now);
}

function checkSide(s: GameState, owner: string, side: TradeSide) {
  const p = s.players[owner]!;
  const ints = [side.cash, side.passes, ...side.tiles];
  if (ints.some((n) => !Number.isInteger(n) || n < 0)) fail('bad trade numbers');
  if (side.cash > p.cash) fail(`${p.name} does not have ₡${side.cash}`);
  if (side.passes > p.vaultPasses) fail(`${p.name} does not have that many Vault Passes`);
  if (new Set(side.tiles).size !== side.tiles.length) fail('a tile is listed twice');
  for (const i of side.tiles) {
    const t = s.tiles[i];
    const def = TILES[i];
    if (!t || !def || t.owner !== owner) fail(`${p.name} does not own ${def?.name ?? 'that tile'}`);
    if (def!.kind === 'property' && SET_TILES[def!.set].some((k) => s.tiles[k]!.level > 0)) {
      fail(`sell the upgrades in ${def!.name}'s set before trading it`);
    }
  }
}

function moveSide(s: GameState, from: string, to: string, side: TradeSide) {
  s.players[from]!.cash -= side.cash;
  s.players[to]!.cash += side.cash;
  s.players[from]!.vaultPasses -= side.passes;
  s.players[to]!.vaultPasses += side.passes;
  for (const i of side.tiles) s.tiles[i]!.owner = to;
}

// ---------------------------------------------------------------- public transitions

/** A player acts. Throws EngineError if the action is not allowed right now. */
export function act(state: GameState, userId: string, action: Action, now: number): GameState {
  const s = clone(state);
  if (s.phase === 'over') fail('the game is over');
  const me = s.players[userId] ?? fail('you are not playing this game');
  if (me.bankrupt) fail('you are bankrupt — spectate till the end');
  const myTurn = s.turn === userId;
  const turnOnly = (...phases: Phase[]) => {
    if (!myTurn) fail("it's not your turn");
    if (!phases.includes(s.phase)) fail('not now');
  };

  switch (action.t) {
    case 'roll':
      turnOnly('pre');
      requestRoll(s, me.inVault ? 'vault' : 'move');
      return s;

    case 'accept':
      turnOnly('dice');
      move(s, diceSum(s), now);
      return s;

    case 'reroll':
      turnOnly('dice');
      if (me.hero !== 'thunder' || me.powerLeft <= 0) fail('only Thunder Warden can reroll');
      me.powerLeft -= 1;
      if (s.again) {
        s.doubles -= 1;
        s.again = false;
      }
      log(s, 'power', `${me.name} calls down Thunder Recall — reroll!`);
      requestRoll(s, 'reroll');
      return s;

    case 'stretch':
      turnOnly('dice');
      if (me.hero !== 'micro' || me.powerLeft <= 0) fail('only Micro Nova can shift size');
      if (action.dir !== 1 && action.dir !== -1) fail('stretch one tile');
      me.powerLeft -= 1;
      log(s, 'power', `${me.name} stretches ${action.dir > 0 ? 'one tile further' : 'one tile short'}.`);
      move(s, diceSum(s) + action.dir, now);
      return s;

    case 'aim':
      turnOnly('dice');
      if (me.hero !== 'arrow' || me.powerLeft <= 0) fail('only Arrow Ranger can take a trick shot');
      if (!Number.isInteger(action.total) || action.total < 2 || action.total > 12) fail('aim for 2 to 12');
      me.powerLeft -= 1;
      log(s, 'power', `${me.name} lines up a Trick Shot — exactly ${action.total}!`);
      move(s, action.total, now);
      return s;

    case 'buy': {
      turnOnly('buy');
      const def = TILES[me.pos]!;
      if (!isOwnable(def)) fail('nothing to buy');
      const price = (def as { price: number }).price;
      if (me.cash < price) fail('not enough credits — decline to auction it');
      me.cash -= price;
      s.tiles[me.pos]!.owner = me.id;
      log(s, 'buy', `${me.name} buys ${def.name} for ₡${price}.`);
      afterResolve(s, now);
      return s;
    }

    case 'decline':
      turnOnly('buy');
      startAuction(s, now);
      return s;

    case 'bid': {
      if (s.phase !== 'auction' || !s.auction) fail('no auction running');
      const a = s.auction!;
      const min = a.bidder ? a.bid + 10 : 10;
      if (!Number.isInteger(action.amount) || action.amount < min) fail(`bid at least ₡${min}`);
      if (action.amount > me.cash) fail('you cannot cover that bid');
      a.bid = action.amount;
      a.bidder = me.id;
      a.endsAt = Math.max(a.endsAt, now + TIMERS.auctionExtend);
      s.deadline = a.endsAt;
      log(s, 'buy', `${me.name} bids ₡${a.bid}.`);
      return s;
    }

    case 'build': {
      const why = canBuild(s, me.id, action.tile);
      if (why) fail(why);
      const cost = buildCost(s, me.id, action.tile);
      me.cash -= cost;
      const t = s.tiles[action.tile]!;
      t.level += 1;
      log(s, 'buy', `${me.name} builds a level ${t.level} upgrade on ${tileName(action.tile)} (₡${cost}).`);
      return s;
    }

    case 'sell': {
      const t = s.tiles[action.tile];
      const def = TILES[action.tile];
      if (!t || !def || def.kind !== 'property' || t.owner !== me.id || t.level === 0) fail('nothing to sell there');
      t!.level -= 1;
      const back = Math.floor(buildCost(s, me.id, action.tile) / 2);
      me.cash += back;
      log(s, 'bank', `${me.name} sells an upgrade on ${def!.name} for ₡${back}.`);
      return s;
    }

    case 'mortgage': {
      const why = canMortgage(s, me.id, action.tile);
      if (why) fail(why);
      s.tiles[action.tile]!.mortgaged = true;
      me.cash += mortgageValue(action.tile);
      log(s, 'bank', `${me.name} mortgages ${tileName(action.tile)} for ₡${mortgageValue(action.tile)}.`);
      return s;
    }

    case 'unmortgage': {
      const t = s.tiles[action.tile];
      if (!t || t.owner !== me.id || !t.mortgaged) fail('nothing to unmortgage there');
      const cost = unmortgageCost(action.tile);
      if (me.cash < cost) fail(`you need ₡${cost}`);
      me.cash -= cost;
      t!.mortgaged = false;
      log(s, 'bank', `${me.name} lifts the mortgage on ${tileName(action.tile)} (₡${cost}).`);
      return s;
    }

    case 'bail': {
      turnOnly('pre');
      if (!me.inVault) fail('you are not in the Vault');
      const cost = me.hero === 'rust' ? 0 : VAULT_BAIL;
      if (me.cash < cost) fail(`bail is ₡${cost}`);
      me.cash -= cost;
      s.rift += cost;
      me.inVault = false;
      me.vaultTries = 0;
      log(s, 'vault', cost ? `${me.name} pays ₡${cost} bail.` : `${me.name} punches through the Vault wall.`);
      return s;
    }

    case 'pass':
      turnOnly('pre');
      if (!me.inVault) fail('you are not in the Vault');
      if (me.vaultPasses <= 0) fail('no Vault Pass');
      me.vaultPasses -= 1;
      me.inVault = false;
      me.vaultTries = 0;
      log(s, 'vault', `${me.name} uses a Vault Pass.`);
      return s;

    case 'power': {
      turnOnly('pre');
      const hero = HEROES[me.hero];
      if (hero.trigger !== 'pre' && hero.trigger !== 'pre-target') fail(`${hero.name}'s power is not used like that`);
      if (me.powerLeft <= 0) fail('power already used');
      if (hero.trigger === 'pre') {
        if (me.hero === 'compass') me.shield = true;
        if (me.hero === 'viper') me.veil = true;
        log(s, 'power', `${me.name}: ${hero.power.split(' — ')[0]}!`);
      } else {
        const target = action.target ? s.players[action.target] : undefined;
        if (!target || target.bankrupt || target.id === me.id) fail('pick another player');
        if (target!.inVault || me.inVault) fail('nobody in the Vault can be moved');
        if (me.hero === 'mystic') {
          [me.pos, target!.pos] = [target!.pos, me.pos];
          log(s, 'power', `${me.name} swaps places with ${target!.name}.`);
        } else {
          const fwd = (me.pos - target!.pos + BOARD_SIZE) % BOARD_SIZE;
          const back = BOARD_SIZE - fwd;
          const step = fwd <= back ? Math.min(3, fwd) : -Math.min(3, back);
          target!.pos = (target!.pos + step + BOARD_SIZE) % BOARD_SIZE;
          log(s, 'power', `${me.name} drags ${target!.name} to ${tileName(target!.pos)}.`);
        }
      }
      me.powerLeft -= 1;
      return s;
    }

    case 'jump': {
      turnOnly('pre', 'post');
      if (s.jumped) fail('one jump per turn');
      if (me.inVault) fail('you are in the Vault');
      const here = s.tiles[me.pos];
      const there = s.tiles[action.tile];
      if (TILES[me.pos]!.kind !== 'travel' || here?.owner !== me.id) fail('stand on a transit you own');
      if (TILES[action.tile]?.kind !== 'travel' || there?.owner !== me.id || action.tile === me.pos) {
        fail('jump to another transit you own');
      }
      if (me.cash < 50) fail('a jump costs ₡50');
      me.cash -= 50;
      s.rift += 50;
      me.pos = action.tile;
      s.jumped = true;
      log(s, 'move', `${me.name} jumps to ${tileName(action.tile)}.`);
      return s;
    }

    case 'pay':
      turnOnly('debt');
      if (me.cash < s.debt!.amount) fail(`you still need ₡${s.debt!.amount - me.cash}`);
      settleDebt(s, now);
      return s;

    case 'bankrupt': {
      turnOnly('debt');
      const payee = s.debt!.payee;
      bankrupt(s, me.id, payee.to === 'player' ? payee.id : null, now);
      return s;
    }

    case 'end':
      turnOnly('post');
      nextTurn(s, now);
      return s;

    case 'assemble':
      if (s.doomsday) fail('too late — Doomsday is here');
      if (s.assembles >= ASSEMBLE_LIMIT) fail('the Vanguard cannot assemble again this game');
      if (s.assembledThisRound.includes(me.id)) fail('you already assembled this round');
      if (s.clock >= CLOCK_START) fail('the clock is already at its limit');
      if (me.cash < ASSEMBLE_COST) fail(`assembling costs ₡${ASSEMBLE_COST}`);
      me.cash -= ASSEMBLE_COST;
      s.clock += 1;
      s.assembles += 1;
      s.assembledThisRound.push(me.id);
      log(s, 'doom', `${me.name} assembles the Vanguard — the clock is pushed back to ${s.clock}.`);
      return s;

    case 'offer': {
      const to = s.players[action.to];
      if (!to || to.bankrupt || to.id === me.id) fail('pick another player');
      if (s.offers.filter((o) => o.from === me.id).length >= MAX_OPEN_OFFERS) fail('too many open offers');
      checkSide(s, me.id, action.give);
      checkSide(s, to!.id, action.get);
      const empty = (x: TradeSide) => x.cash === 0 && x.passes === 0 && x.tiles.length === 0;
      if (empty(action.give) && empty(action.get)) fail('an empty trade');
      s.offerSeq += 1;
      s.offers.push({ id: s.offerSeq, from: me.id, to: to!.id, give: action.give, get: action.get });
      log(s, 'trade', `${me.name} offers ${to!.name} a trade.`);
      return s;
    }

    case 'acceptOffer': {
      const o = s.offers.find((x) => x.id === action.id && x.to === me.id) ?? fail('offer not found');
      checkSide(s, o.from, o.give);
      checkSide(s, o.to, o.get);
      moveSide(s, o.from, o.to, o.give);
      moveSide(s, o.to, o.from, o.get);
      s.offers = s.offers.filter((x) => x.id !== o.id);
      // Offers that hand over the same tiles can no longer be honoured.
      s.offers = s.offers.filter((x) => {
        try {
          checkSide(s, x.from, x.give);
          checkSide(s, x.to, x.get);
          return true;
        } catch {
          return false;
        }
      });
      log(s, 'trade', `${nameOf(s, o.from)} and ${me.name} close a trade.`);
      return s;
    }

    case 'declineOffer':
    case 'cancelOffer': {
      const o =
        s.offers.find((x) => x.id === action.id && (action.t === 'declineOffer' ? x.to : x.from) === me.id) ??
        fail('offer not found');
      s.offers = s.offers.filter((x) => x.id !== o.id);
      if (action.t === 'declineOffer') log(s, 'trade', `${me.name} turns down ${nameOf(s, o.from)}'s offer.`);
      return s;
    }
  }
}

/** The chain answered the latest roll request. */
export function applyDice(state: GameState, word: bigint, now: number): GameState {
  const s = clone(state);
  if (s.phase !== 'rolling') fail('no roll pending');
  const dice = diceFromWord(word);
  s.dice = dice;
  s.word = word.toString();
  const p = cur(s);
  const sum = dice[0] + dice[1];
  const dbl = dice[0] === dice[1];
  log(s, 'move', `${p.name} rolls ${dice[0]} + ${dice[1]}${dbl ? ' — doubles!' : ''}`);

  if (s.rollFor === 'vault') {
    s.again = false;
    if (dbl) {
      p.inVault = false;
      p.vaultTries = 0;
      log(s, 'vault', `${p.name} breaks out of the Vault.`);
      move(s, sum, now);
    } else if (p.vaultTries + 1 >= VAULT_MAX_TRIES) {
      p.inVault = false;
      p.vaultTries = 0;
      log(s, 'vault', `${p.name} must pay ₡${VAULT_BAIL} bail to leave the Vault.`);
      if (charge(s, VAULT_BAIL, { to: 'rift' }, 'Vault bail', 'vaultMove', now)) move(s, sum, now);
    } else {
      p.vaultTries += 1;
      log(s, 'vault', `${p.name} stays in the Vault (${p.vaultTries}/${VAULT_MAX_TRIES}).`);
      setPhase(s, 'post', now);
    }
    return s;
  }

  if (dbl) {
    s.doubles += 1;
    if (s.doubles >= 3) {
      log(s, 'vault', `Three doubles — ${p.name} trips the alarm.`);
      goToVault(s, now);
      return s;
    }
    s.again = true;
  } else {
    s.again = false;
  }

  if (HEROES[p.hero].trigger === 'dice' && p.powerLeft > 0) {
    setPhase(s, 'dice', now);
    return s;
  }
  move(s, sum, now);
  return s;
}

/** The current phase's timer ran out: play the safe default for whoever is stalling. */
export function applyTimeout(state: GameState, now: number): GameState {
  if (state.deadline === null || now < state.deadline) return state;
  const s = clone(state);
  const p = cur(s);
  switch (s.phase) {
    case 'pre':
      log(s, 'info', `${p.name} ran out of time — auto-roll.`);
      requestRoll(s, p.inVault ? 'vault' : 'move');
      break;
    case 'dice':
      move(s, diceSum(s), now);
      break;
    case 'buy':
      startAuction(s, now);
      break;
    case 'auction':
      closeAuction(s, now);
      break;
    case 'debt':
      sellAll(s, p.id);
      if (p.cash >= s.debt!.amount) settleDebt(s, now);
      else {
        const payee = s.debt!.payee;
        bankrupt(s, p.id, payee.to === 'player' ? payee.id : null, now);
      }
      break;
    case 'post':
      nextTurn(s, now);
      break;
    default:
      break;
  }
  return s;
}

/**
 * The chain could not deliver a roll (VRF timeout). Nobody should profit:
 * the game ends right here and the pot is split evenly between everyone left.
 */
export function abortGame(state: GameState): GameState {
  const s = clone(state);
  const alive = aliveIds(s);
  for (const id of alive) s.players[id]!.placement = 1;
  s.winners = alive;
  s.phase = 'over';
  s.deadline = null;
  s.auction = null;
  s.debt = null;
  s.offers = [];
  log(s, 'info', 'The multiverse collapsed (no dice from the chain). The pot is split evenly.');
  return s;
}
