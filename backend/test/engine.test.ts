import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  act,
  applyDice,
  applyTimeout,
  netWorth,
  newGame,
  rentFor,
  EngineError,
  type GameState,
} from '../src/domain/engine.ts';
import { CLOCK_START, GAME_ROUNDS, START_CASH, TIMERS, VAULT_TILE, diceFromWord, pickFromWord, WORD_BITS } from '../src/shared/board.ts';

const T0 = 1_000_000;

/** A VRF word giving these dice (and, optionally, this card index). */
function word(d1: number, d2: number, card = 0): bigint {
  const high = BigInt(card) << BigInt(WORD_BITS.card);
  for (let low = 0n; low < 1000n; low++) {
    const w = high + low;
    const [a, b] = diceFromWord(w);
    if (a === d1 && b === d2 && pickFromWord(w, WORD_BITS.card, 10) === card) return w;
  }
  throw new Error('no word');
}

const game = (n = 2) =>
  newGame(
    [
      { id: 'a', name: 'Ana', hero: 'sun' },
      { id: 'b', name: 'Ben', hero: 'rust' },
      { id: 'c', name: 'Cy', hero: 'thunder' },
    ].slice(0, n) as never,
    T0,
  );

/** Roll for the turn player and feed the dice back. */
function roll(s: GameState, d1: number, d2: number, card = 0): GameState {
  s = act(s, s.turn, { t: 'roll' }, T0);
  assert.equal(s.phase, 'rolling');
  return applyDice(s, word(d1, d2, card), T0);
}

test('new game: everyone starts at Vanguard Tower with ₡1500', () => {
  const s = game(3);
  assert.equal(s.phase, 'pre');
  assert.equal(s.turn, 'a');
  assert.equal(s.clock, CLOCK_START);
  for (const id of s.order) assert.equal(s.players[id]!.cash, START_CASH);
});

test('roll, land on a free district, buy it, end the turn', () => {
  let s = roll(game(), 3, 4); // tile 7 Skullport Bazaar (₡120)
  assert.equal(s.players.a!.pos, 7);
  assert.equal(s.phase, 'buy');
  s = act(s, 'a', { t: 'buy' }, T0);
  assert.equal(s.tiles[7]!.owner, 'a');
  assert.equal(s.players.a!.cash, START_CASH - 120);
  assert.equal(s.phase, 'post');
  s = act(s, 'a', { t: 'end' }, T0);
  assert.equal(s.turn, 'b');
  assert.equal(s.rollSeq, 1);
});

test('only the turn player may roll', () => {
  assert.throws(() => act(game(), 'b', { t: 'roll' }, T0), EngineError);
});

test('doubles roll again; a tax goes into the Rift', () => {
  const s = roll(game(), 2, 2); // tile 4 Accords Fine
  assert.equal(s.players.a!.cash, START_CASH - 100);
  assert.equal(s.rift, 100);
  assert.equal(s.phase, 'pre'); // doubles: roll again
});

test('three doubles send you to the Vault', () => {
  let s = roll(game(), 3, 3); // 6 Skullport Docks
  s = act(s, 'a', { t: 'decline' }, T0);
  s = applyTimeout(s, T0 + TIMERS.auction); // nobody bid
  assert.equal(s.phase, 'pre');
  s = roll(s, 1, 1); // 8 Vault (visiting)
  s = roll(s, 2, 2);
  assert.equal(s.players.a!.inVault, true);
  assert.equal(s.players.a!.pos, VAULT_TILE);
  assert.equal(s.phase, 'post');
});

test('rent is paid to the owner and doubles with the full set', () => {
  let s = game();
  s.tiles[1]!.owner = 'b';
  assert.equal(rentFor(s, 1, 0), 4);
  s.tiles[3]!.owner = 'b';
  assert.equal(rentFor(s, 1, 0), 8);
  s = roll(s, 1, 2); // tile 3 Rooftop Row, base 6 ×2
  assert.equal(s.players.a!.cash, START_CASH - 12);
  assert.equal(s.players.b!.cash, START_CASH + 12);
});

test('Sun Regent builds on Kovara at a discount', () => {
  let s = game();
  s.tiles[17]!.owner = 'a';
  s.tiles[19]!.owner = 'a';
  s = act(s, 'a', { t: 'build', tile: 17 }, T0);
  assert.equal(s.tiles[17]!.level, 1);
  assert.equal(s.players.a!.cash, START_CASH - Math.round(150 * 0.75));
});

test('declined tiles are auctioned to the highest bidder', () => {
  let s = roll(game(), 3, 4);
  s = act(s, 'a', { t: 'decline' }, T0);
  assert.equal(s.phase, 'auction');
  s = act(s, 'b', { t: 'bid', amount: 50 }, T0);
  assert.throws(() => act(s, 'a', { t: 'bid', amount: 55 }, T0), /at least ₡60/);
  s = act(s, 'a', { t: 'bid', amount: 60 }, T0);
  s = act(s, 'b', { t: 'bid', amount: 90 }, T0 + 1000);
  s = applyTimeout(s, s.deadline!);
  assert.equal(s.tiles[7]!.owner, 'b');
  assert.equal(s.players.b!.cash, START_CASH - 90);
  assert.equal(s.phase, 'post');
});

test('a debt that times out is covered by auto-mortgaging', () => {
  let s = game();
  s.players.a!.cash = 10;
  s.tiles[1]!.owner = 'a';
  s.tiles[6]!.owner = 'b';
  s.tiles[7]!.owner = 'b';
  s = roll(s, 3, 4); // Skullport Bazaar: base 8 ×2 (full set) = 16 > 10
  assert.equal(s.phase, 'debt');
  s = applyTimeout(s, s.deadline!);
  assert.equal(s.tiles[1]!.mortgaged, true); // +30
  assert.equal(s.players.a!.cash, 10 + 30 - 16);
  assert.equal(s.players.b!.cash, START_CASH + 16);
  assert.equal(s.phase, 'post');
});

test('declaring bankruptcy hands everything to the creditor', () => {
  let s = game();
  s.players.a!.cash = 10;
  s.tiles[1]!.owner = 'a';
  s.tiles[6]!.owner = 'b';
  s.tiles[7]!.owner = 'b';
  s.tiles[7]!.level = 2; // rent 100
  s = roll(s, 3, 4);
  assert.equal(s.phase, 'debt');
  assert.throws(() => act(s, 'a', { t: 'pay' }, T0), /still need/);
  s = act(s, 'a', { t: 'bankrupt' }, T0);
  assert.equal(s.players.a!.bankrupt, true);
  assert.equal(s.tiles[1]!.owner, 'b');
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.winners, ['b']);
});

test('Rust Titan smashes out of the Vault for free', () => {
  let s = game();
  s = act(s, 'a', { t: 'roll' }, T0);
  s = applyDice(s, word(1, 2), T0);
  s = act(s, 'a', { t: 'decline' }, T0);
  s = applyTimeout(s, s.deadline!);
  s = act(s, 'a', { t: 'end' }, T0);
  s.players.b!.inVault = true;
  s.players.b!.pos = VAULT_TILE;
  s = act(s, 'b', { t: 'bail' }, T0);
  assert.equal(s.players.b!.inVault, false);
  assert.equal(s.players.b!.cash, START_CASH);
});

test('Thunder Warden may reroll once', () => {
  let s = game(3);
  s.turn = 'c';
  s = roll(s, 1, 2);
  assert.equal(s.phase, 'dice');
  s = act(s, 'c', { t: 'reroll' }, T0);
  assert.equal(s.phase, 'rolling');
  assert.equal(s.rollSeq, 2);
  s = applyDice(s, word(2, 3), T0);
  assert.equal(s.players.c!.pos, 5);
  assert.equal(s.phase, 'buy');
});

test('trades swap tiles and credits', () => {
  let s = game();
  s.tiles[1]!.owner = 'a';
  s = act(s, 'a', { t: 'offer', to: 'b', give: { cash: 0, tiles: [1], passes: 0 }, get: { cash: 100, tiles: [], passes: 0 } }, T0);
  const id = s.offers[0]!.id;
  assert.throws(() => act(s, 'a', { t: 'acceptOffer', id }, T0), /not found/);
  s = act(s, 'b', { t: 'acceptOffer', id }, T0);
  assert.equal(s.tiles[1]!.owner, 'b');
  assert.equal(s.players.a!.cash, START_CASH + 100);
  assert.equal(s.offers.length, 0);
});

test('assemble is off: games have a fixed number of rounds', () => {
  const s = game();
  s.clock = 2;
  assert.throws(() => act(s, 'b', { t: 'assemble' }, T0), /cannot assemble/);
});

test(`a game lasts exactly ${GAME_ROUNDS} rounds, the last one being Doomsday, even if a card pushes the clock back`, () => {
  let s = game();
  const endTurn = (st: GameState) => {
    st = act(st, st.turn, { t: 'roll' }, T0);
    st = applyDice(st, word(1, 4), T0); // +5 each time, no doubles
    if (st.phase === 'buy') st = act(st, st.turn, { t: 'decline' }, T0);
    if (st.phase === 'auction') st = applyTimeout(st, st.deadline!);
    if (st.phase === 'debt') st = act(st, st.turn, { t: 'bankrupt' }, T0);
    return st.phase === 'over' ? st : act(st, st.turn, { t: 'end' }, T0);
  };
  const rounds = new Set<number>();
  for (let k = 0; k < 40 && s.phase !== 'over'; k++) {
    rounds.add(s.round);
    if (s.round === 3) s.clock = CLOCK_START; // as if "Clock +1" cards fired
    if (s.round === GAME_ROUNDS) assert.equal(s.doomsday, true);
    s = endTurn(s);
  }
  assert.equal(s.phase, 'over');
  assert.equal(Math.max(...rounds), GAME_ROUNDS);
});

test('the clock ticks each round, Doomsday triples rent, and the game ends after the final round', () => {
  let s = game();
  s.clock = 1;
  s.tiles[1]!.owner = 'b';
  const endTurn = (st: GameState) => {
    st = act(st, st.turn, { t: 'roll' }, T0);
    st = applyDice(st, word(1, 4), T0); // +5 each time, no doubles
    if (st.phase === 'buy') st = act(st, st.turn, { t: 'decline' }, T0);
    if (st.phase === 'auction') st = applyTimeout(st, st.deadline!);
    return act(st, st.turn, { t: 'end' }, T0);
  };
  s = endTurn(s); // a
  s = endTurn(s); // b → round 2, clock 0 → Doomsday, final round 2
  assert.equal(s.doomsday, true);
  assert.equal(s.finalRound, 2);
  assert.equal(rentFor(s, 1, 0), 4 * 3);
  s = endTurn(s);
  s = endTurn(s); // round 3 > final → over
  assert.equal(s.phase, 'over');
  const wa = netWorth(s, 'a');
  const wb = netWorth(s, 'b');
  assert.deepEqual(s.winners, wa === wb ? ['a', 'b'] : [wa > wb ? 'a' : 'b']);
});

test('timeouts keep the game moving', () => {
  let s = game();
  s = applyTimeout(s, T0 + TIMERS.pre);
  assert.equal(s.phase, 'rolling');
  s = applyDice(s, word(1, 4), T0); // 5 Skyjet
  assert.equal(s.phase, 'buy');
  s = applyTimeout(s, s.deadline!);
  assert.equal(s.phase, 'auction');
  s = applyTimeout(s, s.deadline!);
  assert.equal(s.phase, 'post');
  s = applyTimeout(s, s.deadline!);
  assert.equal(s.turn, 'b');
});

test('Forge Sentinel earns ₡50 extra passing Vanguard Tower', () => {
  let s = game();
  s.players.a!.hero = 'forge';
  s.players.a!.pos = 30;
  s = roll(s, 1, 3); // 30 → 2 (card tile): passes START
  assert.ok(s.log.some((l) => l.text.includes('+₡250')));
});

test('Arrow Ranger picks the exact distance once', () => {
  let s = game();
  s.players.a!.hero = 'arrow';
  s.players.a!.powerLeft = 1;
  s = roll(s, 1, 2);
  assert.equal(s.phase, 'dice');
  assert.throws(() => act(s, 'a', { t: 'aim', total: 13 }, T0), /2 to 12/);
  s = act(s, 'a', { t: 'aim', total: 7 }, T0);
  assert.equal(s.players.a!.pos, 7);
  assert.equal(s.players.a!.powerLeft, 0);
});
