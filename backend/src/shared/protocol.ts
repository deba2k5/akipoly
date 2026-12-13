/**
 * WebSocket protocol shared by server and client.
 *
 * Client → server messages are zod schemas (the server validates every frame).
 * The web client only imports *types* from here, so zod never ships to the
 * browser. Money is always a string of USDC base units (6 decimals).
 */
import { z } from 'zod';
import { BUILDING_KINDS, GRID, HERO_IDS, MAX_DROP, TROOP_KINDS, type BuildingKind, type HeroId, type TroopKind } from './siege.js';
import type { Action, AiLevel, GameState } from '../domain/engine.js';

export { BALL_MAX, BALL_MIN, MAX_PLAYERS } from './constants.js';
export type { Action, AiLevel, GameState, HeroId };

/** Legacy high/low call; kept for old games in reviews. */
export type Direction = 'higher' | 'lower';

const uuid = z.string().uuid();
const baseUnits = z.string().regex(/^\d{1,18}$/, 'amount must be base units');
const txHash = z.string().regex(/^0x[0-9a-fA-F]{64}$/, 'invalid tx hash');
const displayName = z.string().trim().min(1).max(32);
const reqId = z.string().max(64).optional();
const hero = z.enum(HERO_IDS as [HeroId, ...HeroId[]]);
const coord = z.number().int().min(0).max(GRID - 1);
const buildingId = z.number().int().min(1).max(1_000_000);
const troop = z.enum(TROOP_KINDS as [TroopKind, ...TroopKind[]]);
const placeable = z.enum(BUILDING_KINDS.filter((k) => k !== 'core') as [BuildingKind, ...BuildingKind[]]);

/** Everything a player can do in a siege. Validated again by the engine. */
export const actionSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('place'), kind: placeable, x: coord, y: coord }),
  z.object({ t: z.literal('move'), id: buildingId, x: coord, y: coord }),
  z.object({ t: z.literal('upgrade'), id: buildingId }),
  z.object({ t: z.literal('sell'), id: buildingId }),
  z.object({ t: z.literal('train'), unit: troop, n: z.number().int().min(1).max(50) }),
  z.object({ t: z.literal('untrain'), unit: troop, n: z.number().int().min(1).max(50) }),
  z.object({ t: z.literal('ready'), ready: z.boolean() }),
  z.object({
    t: z.literal('drop'),
    unit: z.union([troop, z.literal('hero')]),
    x: coord,
    y: coord,
    n: z.number().int().min(1).max(MAX_DROP),
  }),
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
  z.object({
    type: z.literal('lobby.practice'),
    reqId,
    displayName,
    hero: hero.optional(),
    level: z.enum(['easy', 'normal', 'hard']).default('normal'),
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
  /** Free practice match against the server's AI (no buy-in, no pot). */
  practice: boolean;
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
