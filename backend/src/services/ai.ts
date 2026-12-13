/**
 * Practice AI driver. Listens for game changes and plays the AI seat:
 *
 * - Build phase: asks the model for a plan (what to build, train, upgrade),
 *   turns it into legal actions (ai/planner.ts) and presses ready.
 * - Battle phase: asks the model which side and style to raid with, scores
 *   candidate drop plans with the battle simulation and drops the best one.
 *
 * Every step works without the model too (no key, slow, junk answer): the
 * planner's defaults play on their own. Single process, in-memory bookkeeping;
 * after a restart live practice games are picked up again.
 */
import { pool } from '../db/pool.js';
import { events } from '../events.js';
import { log } from '../log.js';
import { addLog, act, EngineError, raidTick, type GameState } from '../domain/engine.js';
import { aiEnabled, chatJson } from '../ai/groq.js';
import { buildPrompt, parseBuildAdvice, parseRaidAdvice, planBuild, planRaid, raidPrompt } from '../ai/planner.js';
import { AI_NAME } from '../ai/identity.js';
import { applyAiTurn } from './game.js';
import { BATTLE_TICKS, TICK_MS } from '../shared/siege.js';

/** Turns already taken, as gameId:round:phase. */
const done = new Set<string>();
const busy = new Set<string>();

export function startAi(): void {
  events.on('lobby', (lobbyId) => void nudge(lobbyId));
  pool
    .query<{ lobby_id: string }>(
      `select g.lobby_id from public.games g join public.lobbies l on l.id = g.lobby_id where l.practice and g.status = 'live'`,
    )
    .then((r) => r.rows.forEach((row) => void nudge(row.lobby_id)))
    .catch((err) => log.warn({ err }, 'ai: could not resume practice games'));
  log.info({ model: aiEnabled() ? 'groq' : 'built-in' }, 'practice ai ready');
}

async function nudge(lobbyId: string): Promise<void> {
  let row: { id: string; state: GameState | null } | undefined;
  try {
    row = (
      await pool.query<{ id: string; state: GameState | null }>(
        `select g.id, g.state from public.games g join public.lobbies l on l.id = g.lobby_id
          where g.lobby_id = $1 and g.status = 'live' and l.practice`,
        [lobbyId],
      )
    ).rows[0];
  } catch (err) {
    log.warn({ err, lobbyId }, 'ai: read failed');
    return;
  }
  const s = row?.state;
  if (!row || !s?.ai || busy.has(row.id)) return;
  const me = s.players[s.ai.id];
  if (!me) return;

  const key = `${row.id}:${s.round}:${s.phase}`;
  const wantsBuild = s.phase === 'build' && !me.ready;
  const wantsRaid = s.phase === 'battle' && (s.raids.find((r) => r.attacker === me.id)?.drops.length ?? 1) === 0;
  if ((!wantsBuild && !wantsRaid) || done.has(key)) return;

  // Keys only stop repeats; the state checks above are what keep turns single.
  if (done.size > 10_000) done.clear();
  done.add(key);
  busy.add(row.id);
  try {
    if (wantsBuild) await takeBuild(row.id, s);
    else await takeRaid(row.id, s);
  } catch (err) {
    log.error({ err, gameId: row.id }, 'ai turn failed');
  } finally {
    busy.delete(row.id);
  }
  // The turn itself may have moved the game on (e.g. into the battle).
  void nudge(lobbyId);
}

const say = (s: GameState, text: string | null | undefined) => {
  if (text) addLog(s, 'info', `${AI_NAME}: “${text}”`);
};

async function takeBuild(gameId: string, snapshot: GameState): Promise<void> {
  const ai = snapshot.ai!;
  const { system, user } = buildPrompt(snapshot, ai.id);
  const advice = parseBuildAdvice(
    await chatJson(
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      { effort: ai.level === 'hard' ? 'medium' : 'low', timeoutMs: 15_000 },
    ),
  );
  await applyAiTurn(gameId, { round: snapshot.round, phase: 'build' }, (state) => {
    if (state.players[ai.id]?.ready) return null;
    const now = Date.now();
    let next = state;
    for (const a of planBuild(state, ai.id, advice)) {
      try {
        next = act(next, ai.id, a, now);
      } catch (err) {
        if (!(err instanceof EngineError)) throw err;
      }
    }
    if (next === state) return null;
    say(next, advice?.taunt);
    return next;
  });
  log.info({ gameId, round: snapshot.round, model: advice ? 'groq' : 'built-in' }, 'ai built');
}

async function takeRaid(gameId: string, snapshot: GameState): Promise<void> {
  const ai = snapshot.ai!;
  const raid = snapshot.raids.find((r) => r.attacker === ai.id);
  if (!raid) return;
  const { system, user } = raidPrompt(raid);
  const advice = parseRaidAdvice(
    await chatJson(
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      { effort: 'low', timeoutMs: 6_000, maxTokens: 1024 },
    ),
  );
  await applyAiTurn(gameId, { round: snapshot.round, phase: 'battle' }, (state) => {
    const r = state.raids.find((x) => x.attacker === ai.id);
    if (!r || r.drops.length) return null;
    const { plan, side, style } = planRaid(r, ai.level, advice);
    // Land the first wave half a second from now; the plan's own timing follows.
    const start = raidTick(state, Date.now()) + 5;
    let next = state;
    for (const d of plan) {
      const tick = start + d.tick;
      if (tick >= BATTLE_TICKS) break;
      try {
        next = act(next, ai.id, { t: 'drop', unit: d.unit, x: d.x, y: d.y, n: d.n }, state.phaseStartedAt + (tick - 1) * TICK_MS);
      } catch (err) {
        if (!(err instanceof EngineError)) throw err;
      }
    }
    if (next === state) return null;
    say(next, advice?.taunt);
    log.info({ gameId, round: state.round, side, style, drops: plan.length, model: advice ? 'groq' : 'built-in' }, 'ai raids');
    return next;
  });
}
