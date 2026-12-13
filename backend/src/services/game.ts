/**
 * AKIPOLY: DOOMSDAY — Siege game service: runs the pure engine
 * (domain/engine.ts) against Postgres.
 *
 * - The whole match is one jsonb document per game (games.state), changed only
 *   under a row lock, so actions and phase timeouts never race each other.
 * - games.deadline_at mirrors the engine's phase timer; the scheduler applies
 *   the timeout (build → battle → results → next round) when it passes.
 * - Raids are scored by the deterministic battle simulation when the battle
 *   timer runs out.
 * - When the engine says `over`, the USDC pot is paid out (rules.settlePot).
 *
 * Rounds rows and VRF draws belonged to the dice game; old ones are still
 * closed by advanceRound.
 */
import type pg from 'pg';
import { env } from '../config/env.js';
import { withTx } from '../db/pool.js';
import {
  abortGame,
  act,
  applyTimeout,
  EngineError,
  newGame,
  playerIds,
  scoreOf,
  SIEGE_VERSION,
  type Action,
  type GameState,
} from '../domain/engine.js';
import { settlePot } from '../domain/rules.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { lobbyChanged } from '../events.js';
import { log } from '../log.js';
import { enqueuePayouts } from './payouts.js';
import { HERO_IDS, type HeroId } from '../shared/siege.js';

const ms = (n: number) => `${n} milliseconds`;

export interface RoundRow {
  id: string;
  game_id: string;
  lobby_id: string;
  pot: bigint;
  round_number: number;
  phase: 'betting' | 'drawing' | 'rolling' | 'settled';
  prev_ball: number | null;
  ball: number | null;
  vrf_random_word: string | null;
  phase_ends_at: Date;
}

interface GameRow {
  id: string;
  lobby_id: string;
  pot: bigint;
  status: 'live' | 'finished';
  state: GameState | null;
}

/** Games started before the siege rewrite carry another engine's state. */
const isSiege = (st: GameState | null): st is GameState => !!st && (st as { kind?: string }).kind === 'siege';

async function lockGame(c: pg.PoolClient, gameId: string, skipLocked = false): Promise<GameRow | undefined> {
  return (
    await c.query<GameRow>(
      `select id, lobby_id, pot, status, state from public.games where id = $1 for update${skipLocked ? ' skip locked' : ''}`,
      [gameId],
    )
  ).rows[0];
}

/** Create the game for a lobby whose countdown finished. Lobby row must be locked. */
export async function startGame(
  c: pg.PoolClient,
  lobbyId: string,
  buyIn: bigint,
  opts: { ai?: GameState['ai'] } = {},
): Promise<string | null> {
  const players = (
    await c.query<{ user_id: string; display_name: string; hero: HeroId | null }>(
      `select user_id, display_name, hero from public.lobby_players where lobby_id = $1 and ready order by joined_at`,
      [lobbyId],
    )
  ).rows;
  const seated = Number(
    (await c.query<{ n: bigint }>('select count(*) as n from public.lobby_players where lobby_id = $1', [lobbyId]))
      .rows[0]!.n,
  );
  if (players.length < 2 || players.length !== seated) {
    await c.query(`update public.lobbies set status = 'waiting', starts_at = null, updated_at = now() where id = $1`, [
      lobbyId,
    ]);
    return null;
  }

  // Anyone who didn't pick a hero gets the first free one.
  const taken = new Set(players.map((p) => p.hero).filter(Boolean));
  const free = HERO_IDS.filter((h) => !taken.has(h));
  const seats = players.map((p) => ({ id: p.user_id, name: p.display_name, hero: p.hero ?? free.shift()! }));
  const state = newGame(seats, Date.now());
  if (opts.ai) state.ai = opts.ai;

  const gameId = (
    await c.query<{ id: string }>(
      `insert into public.games (lobby_id, pot, state, deadline_at)
       values ($1, $2, $3, to_timestamp($4::float8 / 1000)) returning id`,
      [lobbyId, buyIn * BigInt(players.length), JSON.stringify(state), state.deadline],
    )
  ).rows[0]!.id;
  await c.query(
    `insert into public.game_players (game_id, user_id, display_name, buy_in, hero)
     select $1, u, n, $4, h from unnest($2::text[], $3::text[], $5::text[]) as t(u, n, h)`,
    [gameId, seats.map((p) => p.id), seats.map((p) => p.name), buyIn, seats.map((p) => p.hero)],
  );
  await c.query(`update public.lobbies set status = 'live', starts_at = null, updated_at = now() where id = $1`, [
    lobbyId,
  ]);
  return gameId;
}

/**
 * Persist an engine transition: the new state and its timer, and the payout if
 * the game just ended. Returns true when the game finished.
 */
async function save(c: pg.PoolClient, game: GameRow, before: GameState, after: GameState, feeBps = env.HOUSE_FEE_BPS) {
  await c.query(
    `update public.games set state = $2, deadline_at = to_timestamp($3::float8 / 1000) where id = $1`,
    [game.id, JSON.stringify(after), after.deadline],
  );
  if (after.phase === 'over' && before.phase !== 'over') {
    await finishGame(c, game, after, feeBps);
    return true;
  }
  return false;
}

async function finishGame(c: pg.PoolClient, game: GameRow, s: GameState, feeBps: number) {
  const winners = s.winners ?? [];
  const { fee, payouts } = settlePot(game.pot, feeBps, winners, playerIds(s));
  await enqueuePayouts(
    c,
    payouts.map((p) => ({
      key: `pot:${game.id}:${p.userId}`,
      userId: p.userId,
      amount: p.amount,
      reason: p.reason,
      gameId: game.id,
    })),
  );
  const ids = s.order;
  await c.query(
    `update public.game_players gp
        set placement = t.placement, eliminated_round = t.out_round, net_worth = t.worth
       from unnest($2::text[], $3::int[], $4::int[], $5::int[]) as t(user_id, placement, out_round, worth)
      where gp.game_id = $1 and gp.user_id = t.user_id`,
    [
      game.id,
      ids,
      ids.map((id) => s.players[id]!.placement),
      ids.map(() => null),
      ids.map((id) => scoreOf(s, id)),
    ],
  );
  await c.query(
    `update public.games set status = 'finished', fee = $2, winner_user_id = $3, ended_at = now(), deadline_at = null
      where id = $1`,
    [game.id, fee, winners.length === 1 ? winners[0] : null],
  );
  await c.query(`update public.lobbies set status = 'finished', updated_at = now() where id = $1`, [game.lobby_id]);
  log.info({ gameId: game.id, winners, fee: fee.toString() }, 'game finished');
}

/** A player acts on the board. */
export async function playAction(userId: string, gameId: string, action: Action): Promise<void> {
  const lobbyId = await withTx(async (c) => {
    const game = await lockGame(c, gameId);
    if (!game) throw notFound('game not found');
    if (game.status !== 'live' || !isSiege(game.state)) throw conflict('this game is over');
    if (game.state.v !== SIEGE_VERSION) throw conflict('this game used older rules and is being wound up');
    let next: GameState;
    try {
      next = act(game.state, userId, action as Action, Date.now());
    } catch (err) {
      if (err instanceof EngineError) throw badRequest(err.message);
      throw err;
    }
    await save(c, game, game.state, next);
    return game.lobby_id;
  });
  lobbyChanged(lobbyId);
}

/**
 * The practice AI takes its turn: `turn` gets the locked, current state and
 * returns the next one (or null to do nothing). Skipped if the game moved on
 * from the round/phase the AI was planning for.
 */
export async function applyAiTurn(
  gameId: string,
  expect: { round: number; phase: GameState['phase'] },
  turn: (state: GameState) => GameState | null,
): Promise<boolean> {
  const lobbyId = await withTx(async (c) => {
    const game = await lockGame(c, gameId);
    if (!game || game.status !== 'live' || !isSiege(game.state) || game.state.v !== SIEGE_VERSION) return null;
    if (game.state.round !== expect.round || game.state.phase !== expect.phase) return null;
    const next = turn(game.state);
    if (!next) return null;
    await save(c, game, game.state, next);
    return game.lobby_id;
  });
  if (lobbyId) lobbyChanged(lobbyId);
  return lobbyId !== null;
}

/** End a practice match early (the player left or started another). No money is involved. */
export async function forfeitGame(c: pg.PoolClient, lobbyId: string): Promise<void> {
  const id = (await c.query<{ id: string }>(`select id from public.games where lobby_id = $1 and status = 'live'`, [lobbyId])).rows[0]?.id;
  const game = id ? await lockGame(c, id) : undefined;
  if (!game || game.status !== 'live' || !isSiege(game.state)) {
    await c.query(`update public.lobbies set status = 'finished', updated_at = now() where id = $1 and status <> 'finished'`, [lobbyId]);
    return;
  }
  await save(c, game, game.state, abortGame(game.state), 0);
}

/** Scheduler: a game's phase timer ran out. Returns the lobby id if something changed. */
export async function timeoutGame(c: pg.PoolClient, gameId: string): Promise<{ lobbyId: string; finished: boolean } | null> {
  const game = await lockGame(c, gameId, true);
  if (!game || game.status !== 'live' || !isSiege(game.state) || game.state.deadline === null) return null;
  // A game started under older rules can't be played on the new field: end it, pot shared.
  if (game.state.v !== SIEGE_VERSION) {
    const finished = await save(c, game, game.state, abortGame(game.state));
    log.warn({ gameId: game.id }, 'old-rules siege game wound up, pot shared');
    return { lobbyId: game.lobby_id, finished };
  }
  // The database decided it is due; never let a little clock skew stall the table.
  const next = applyTimeout(game.state, Math.max(Date.now(), game.state.deadline));
  if (next === game.state) {
    await c.query(`update public.games set deadline_at = null where id = $1`, [game.id]);
    return null;
  }
  const finished = await save(c, game, game.state, next);
  return { lobbyId: game.lobby_id, finished };
}

/**
 * Close a due `rounds` row. Siege games don't draw rounds; these are leftovers
 * of the dice game, or a draw whose game is gone. Round row must be locked.
 * A dice game that was still waiting on the chain is aborted (pot shared).
 */
export async function advanceRound(c: pg.PoolClient, round: RoundRow): Promise<{ finished: boolean }> {
  await c.query(
    `update public.vrf_jobs
        set status = case when status in ('pending', 'requested') then 'held' else status end,
            last_error = coalesce(last_error, 'round closed: the game moved on'),
            updated_at = now()
      where round_id = $1`,
    [round.id],
  );
  await c.query(`update public.rounds set phase = 'settled', outcome = coalesce(outcome, 'void') where id = $1`, [round.id]);
  const game = await lockGame(c, round.game_id);
  if (!game || game.status !== 'live' || !game.state || isSiege(game.state)) return { finished: false };
  // A dice-era game still waiting on the chain: stop it and share the pot, no fee.
  const order = (game.state as unknown as { order: string[] }).order ?? [];
  const { payouts } = settlePot(game.pot, 0, [], order);
  await enqueuePayouts(
    c,
    payouts.map((p) => ({ key: `pot:${game.id}:${p.userId}`, userId: p.userId, amount: p.amount, reason: p.reason, gameId: game.id })),
  );
  await c.query(
    `update public.games set status = 'finished', fee = 0, winner_user_id = null, ended_at = now(), deadline_at = null where id = $1`,
    [game.id],
  );
  await c.query(`update public.lobbies set status = 'finished', updated_at = now() where id = $1`, [game.lobby_id]);
  log.warn({ gameId: game.id }, 'legacy dice game aborted, pot shared');
  return { finished: true };
}
