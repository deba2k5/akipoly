/**
 * WebSocket protocol shared by server and client.
 *
 * Client → server messages are zod schemas (the server validates every frame).
 * The web client only imports *types* from here, so zod never ships to the
 * browser. Money is always a string of USDC base units (6 decimals).
 */
import { z } from 'zod';
import { HERO_IDS, type HeroId } from './board.js';
import type { Action, GameState, Offer } from '../domain/engine.js';

export { BALL_MAX, BALL_MIN, MAX_PLAYERS } from './constants.js';
export type { Action, GameState, HeroId, Offer };

/** Legacy high/low call; kept for old games in reviews. */
export type Direction = 'higher' | 'lower';

const uuid = z.string().uuid();
const baseUnits = z.string().regex(/^\d{1,18}$/, 'amount must be base units');
const txHash = z.string().regex(/^0x[0-9a-fA-F]{64}$/, 'invalid tx hash');
const displayName = z.string().trim().min(1).max(32);
const reqId = z.string().max(64).optional();
const hero = z.enum(HERO_IDS as [HeroId, ...HeroId[]]);
const tile = z.number().int().min(0).max(31);
const credits = z.number().int().min(0).max(10_000_000);
const playerId = z.string().min(1).max(256);
const tradeSide = z.object({
  cash: credits,
  tiles: z.array(tile).max(32),
  passes: z.number().int().min(0).max(32),
});
const offerId = z.object({ id: z.number().int().min(1) });

/** Everything a player can do on the board. Validated again by the engine. */
export const actionSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('roll') }),
  z.object({ t: z.literal('accept') }),
  z.object({ t: z.literal('reroll') }),
  z.object({ t: z.literal('stretch'), dir: z.union([z.literal(1), z.literal(-1)]) }),
  z.object({ t: z.literal('aim'), total: z.number().int().min(2).max(12) }),
  z.object({ t: z.literal('buy') }),
  z.object({ t: z.literal('decline') }),
  z.object({ t: z.literal('bid'), amount: credits }),
  z.object({ t: z.literal('build'), tile }),
  z.object({ t: z.literal('sell'), tile }),
  z.object({ t: z.literal('mortgage'), tile }),
  z.object({ t: z.literal('unmortgage'), tile }),
  z.object({ t: z.literal('bail') }),
  z.object({ t: z.literal('pass') }),
  z.object({ t: z.literal('power'), target: playerId.optional() }),
  z.object({ t: z.literal('jump'), tile }),
  z.object({ t: z.literal('pay') }),
  z.object({ t: z.literal('bankrupt') }),
  z.object({ t: z.literal('end') }),
  z.object({ t: z.literal('assemble') }),
  z.object({ t: z.literal('offer'), to: playerId, give: tradeSide, get: tradeSide }),
  z.object({ t: z.literal('acceptOffer') }).merge(offerId),
  z.object({ t: z.literal('declineOffer') }).merge(offerId),
  z.object({ t: z.literal('cancelOffer') }).merge(offerId),
]);

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('auth'), reqId, token: z.string().min(10).max(8192) }),
  z.object({ type: z.literal('lobbies.watch'), reqId }),
  z.object({ type: z.literal('lobby.watch'), reqId, lobbyId: uuid }),
  z.object({ type: z.literal('lobby.unwatch'), reqId }),
  z.object({
    type: z.literal('lobby.create'),
    reqId,
    name: z.string().trim().min(1).max(64),
    displayName,
    buyIn: baseUnits,
    hero: hero.optional(),
  }),
  z.object({ type: z.literal('lobby.join'), reqId, lobbyId: uuid, displayName, hero: hero.optional() }),
  z.object({ type: z.literal('lobby.hero'), reqId, lobbyId: uuid, hero }),
  z.object({ type: z.literal('lobby.leave'), reqId, lobbyId: uuid }),
  z.object({ type: z.literal('lobby.ready'), reqId, lobbyId: uuid, txHash }),
  z.object({ type: z.literal('lobby.unready'), reqId, lobbyId: uuid }),
  z.object({ type: z.literal('game.act'), reqId, gameId: uuid, action: actionSchema }),
  z.object({ type: z.literal('career.get'), reqId }),
  z.object({ type: z.literal('game.review'), reqId, gameId: uuid }),
  z.object({ type: z.literal('leaderboard.get'), reqId }),
]);

export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type ClientMessageType = ClientMessage['type'];

// ---------------------------------------------------------------------------
// Server → client views
// ---------------------------------------------------------------------------

export type LobbyStatus = 'waiting' | 'starting' | 'live' | 'finished' | 'cancelled';

export interface LobbySummary {
  id: string;
  name: string;
  buyIn: string;
  maxPlayers: number;
  status: LobbyStatus;
  playerIds: string[];
  createdAt: string;
}

export interface LobbyPlayerView {
  userId: string;
  displayName: string;
  ready: boolean;
  hero: HeroId | null;
}

export interface LobbyView {
  id: string;
  name: string;
  ownerUserId: string;
  buyIn: string;
  maxPlayers: number;
  status: LobbyStatus;
  /** ISO time the game starts once everyone is ready. */
  startsAt: string | null;
  gameId: string | null;
  players: LobbyPlayerView[];
}

/** drawing (VRF requested on-chain) → rolling (word known, dice tumbling) → settled (move applied). */
export type RoundPhase = 'betting' | 'drawing' | 'rolling' | 'settled';

/**
 * The on-chain VRF draw behind a roll. Anyone can check it on Arc: the
 * coordinator verified the proof in the fulfill tx; the dice are
 * d1 = word % 6 + 1, d2 = (word / 6) % 6 + 1.
 */
export interface RoundVrf {
  requestId: string;
  /** AkipolyRounds.requestBall, sent by the treasury when the player rolled. */
  requestTx: string;
  requestBlock: string;
  /** AkipolyVRFCoordinator.fulfillRandomWords: the proof, verified on-chain. Null if fulfilled by someone else. */
  fulfillTx: string | null;
  /** uint256 word the coordinator delivered. */
  randomWord: string;
}

/** Where the VRF lives, so clients can verify against the chain themselves. */
export interface VrfContracts {
  rounds: string;
  coordinator: string;
}
export type RoundOutcome = 'higher' | 'lower' | 'push' | 'void' | 'opening' | 'roll';

/** The latest dice roll. */
export interface RollView {
  /** = the engine's rollSeq. */
  number: number;
  phase: RoundPhase;
  /** Known once the VRF answered. */
  dice: [number, number] | null;
  vrf: RoundVrf | null;
  phaseEndsAt: string;
}

export interface GameView {
  id: string;
  lobbyId: string;
  status: 'live' | 'finished';
  /** USDC pot (base units). */
  pot: string;
  fee: string;
  winnerUserId: string | null;
  /** The whole board — every bit of it is public information. */
  board: GameState;
  roll: RollView | null;
  me: { userId: string } | null;
}

export interface CareerEntry {
  gameId: string;
  lobbyId: string;
  status: 'live' | 'finished';
  lobbyName: string;
  startedAt: string;
  endedAt: string | null;
  placement: number | null;
  eliminatedRound: number | null;
  buyIn: string;
  /** Buy-in plus accepted side bets. */
  paidIn: string;
  /** Pot/split payouts plus side-bet winnings and refunds. */
  won: string;
}

/** One wallet on the leaderboard, ranked by its on-chain USDC balance. */
export interface LeaderboardEntry {
  /** 1-based; wallets with equal balances share a rank. */
  rank: number;
  walletAddress: string;
  balance: string;
  isMe: boolean;
}

export interface LeaderboardView {
  /** Top wallets, highest balance first. */
  entries: LeaderboardEntry[];
  /** The viewer's own row when it falls outside `entries`. */
  me: LeaderboardEntry | null;
  /** Wallets ranked in total. */
  total: number;
  /** ISO time the balances were read from the chain. */
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Game review (career → click a game)
// ---------------------------------------------------------------------------

export type PayoutStatus = 'pending' | 'sent' | 'confirmed' | 'failed' | 'held';

/** One USDC movement for the viewing player. in = player → treasury, out = treasury → player. */
export interface LedgerEntry {
  flow: 'in' | 'out';
  kind: 'buy_in' | 'side_bet' | PayoutReason;
  amount: string;
  txHash: string | null;
  status: PayoutStatus;
  roundNumber: number | null;
  at: string;
}

export interface ReviewRoll {
  number: number;
  dice: [number, number];
  /** What AkipolyRounds stored on-chain for this draw (word % 17); used to verify. */
  ball: number;
  vrf: RoundVrf | null;
}

export interface GameReview {
  gameId: string;
  lobbyId: string;
  lobbyName: string;
  status: 'live' | 'finished';
  startedAt: string;
  endedAt: string | null;
  buyIn: string;
  pot: string;
  fee: string;
  winnerUserId: string | null;
  treasury: string;
  vrfContracts: VrfContracts;
  players: {
    userId: string;
    displayName: string;
    hero: HeroId | null;
    placement: number | null;
    /** Round they went bankrupt in. */
    eliminatedRound: number | null;
    netWorth: number | null;
  }[];
  /** Dice rolls drawn on-chain, in order. */
  rolls: ReviewRoll[];
  /** Last lines of the game log. */
  log: string[];
  ledger: LedgerEntry[];
  me: { userId: string; placement: number | null; eliminatedRound: number | null };
}

export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'CONFLICT'
  | 'NO_WALLET'
  | 'PAYMENT_INVALID'
  /** Tx not mined/visible yet — retry the same request later. */
  | 'PAYMENT_PENDING'
  | 'RATE_LIMITED'
  | 'INTERNAL';

export type ServerMessage =
  | {
      type: 'auth_ok';
      reqId?: string;
      userId: string;
      walletAddress: string | null;
      network: 'testnet' | 'mainnet';
      treasury: string;
      vrfContracts: VrfContracts;
      limits: { minBuyIn: string; maxBuyIn: string };
      timing: { rollingMs: number };
      serverNow: number;
    }
  | { type: 'ack'; reqId?: string; data?: unknown }
  | { type: 'error'; reqId?: string; code: ErrorCode; message: string }
  | { type: 'lobbies'; lobbies: LobbySummary[] }
  | { type: 'lobby'; lobby: LobbyView | null; serverNow: number }
  | { type: 'game'; game: GameView; serverNow: number }
  | { type: 'career'; reqId?: string; games: CareerEntry[] }
  | { type: 'payout'; amount: string; reason: PayoutReason; txHash: string };

export type PayoutReason = 'refund' | 'pot' | 'side_win' | 'side_refund' | 'split';
