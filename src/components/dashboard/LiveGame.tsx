import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { placementError, type Action, type GameState } from '../../../backend/src/domain/engine';
import type { GameView, LobbyView } from '../../../backend/src/shared/protocol';
import { BUILDINGS, HEROES, TIMERS, TROOP_KINDS, canDrop, type BuildingKind, type UnitKind } from '../../../backend/src/shared/siege';
import { useGameSocket } from '../../features/game/GameSocket';
import Field3D, { type Ghost } from '../../features/siege/Field3D';
import BuildPanel, { type Tool } from '../../features/siege/BuildPanel';
import { BattlePanel, RoundResults, ScoreBar, SiegeRail } from '../../features/siege/SiegeParts';
import HeroArt, { preloadHeroes } from '../../features/siege/HeroArt';
import { useRaid } from '../../features/siege/useRaid';
import { isMuted, onMuteChange, setMuted, sfx } from '../../features/siege/sfx';
import { formatUsdc } from '../../lib/arc';
import { burst } from '../../scripts/fx-lib';

/** ms until an epoch deadline, ticking locally against server time. */
export function useMsLeft(deadline: number | null, clockOffset: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const t = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(t);
  }, [deadline]);
  return deadline === null ? 0 : Math.max(0, deadline - (now + clockOffset));
}

export function MuteButton() {
  const [muted, set] = useState(isMuted);
  useEffect(() => {
    const off = onMuteChange(set);
    return () => {
      off();
    };
  }, []);
  return (
    <button
      type="button"
      className="dd-btn dd-btn--ghost dd-btn--sm dd-mute"
      aria-pressed={muted}
      onClick={() => setMuted(!muted)}
      title={muted ? 'sound off' : 'sound on'}
    >
      {muted ? '🔇' : '🔊'}
      <span className="sg-btnlabel">{muted ? ' sound off' : ' sound on'}</span>
    </button>
  );
}

type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void; webkitFullscreenEnabled?: boolean };
type LockableOrientation = ScreenOrientation & { lock?: (o: string) => Promise<void> };

/** Puts the siege screen into fullscreen and, where the phone allows it, locks it to landscape. */
function FullscreenButton({ target }: { target: RefObject<HTMLDivElement | null> }) {
  const [on, setOn] = useState(false);
  const [can, setCan] = useState(false);
  useEffect(() => {
    const d = document as FsDoc;
    setCan(!!(d.fullscreenEnabled || d.webkitFullscreenEnabled));
    const sync = () => setOn(!!(d.fullscreenElement || d.webkitFullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, []);
  if (!can) return null;
  const toggle = async () => {
    const d = document as FsDoc;
    try {
      if (d.fullscreenElement || d.webkitFullscreenElement) {
        await (d.exitFullscreen ? d.exitFullscreen() : d.webkitExitFullscreen?.());
        return;
      }
      const el = target.current as FsEl | null;
      if (!el) return;
      await (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen?.());
      await (screen.orientation as LockableOrientation | undefined)?.lock?.('landscape').catch(() => undefined);
    } catch {
      // Some browsers refuse fullscreen or orientation lock; the landscape layout still works when the phone is turned.
    }
  };
  return (
    <button type="button" className="dd-btn dd-btn--ghost dd-btn--sm dd-mute sg-fs" onClick={() => void toggle()} title={on ? 'exit fullscreen' : 'play fullscreen in landscape'}>
      {on ? '⤡' : '⤢'}
      <span className="sg-btnlabel">{on ? ' exit' : ' fullscreen'}</span>
    </button>
  );
}

const PHASE_LABEL: Record<GameState['phase'], string> = {
  build: 'build phase',
  battle: 'battle!',
  results: 'results',
  over: 'game over',
};

function Victory({ board, meId, prize, onLeave }: { board: GameState; meId: string | null; prize: string; onLeave: () => void }) {
  const practice = Boolean(board.ai);
  const winners = board.winners ?? [];
  const played = useRef(false);
  useEffect(() => {
    if (played.current) return;
    played.current = true;
    sfx.win();
  }, []);
  return (
    <div className="dd-victory" role="status">
      <div className="dd-victory__rays" aria-hidden="true" />
      <div className="dd-victory__heroes">
        {winners.map((id) => (
          <HeroArt key={id} id={board.players[id]!.hero} spin spinMs={320} className="dd-victory__art" />
        ))}
      </div>
      <p className="dd-victory__kicker">{winners.includes(meId ?? '') ? 'your base stands — you win' : 'the siege is over'}</p>
      <h3 className="dd-victory__title">
        {winners.length
          ? `${winners.map((id) => board.players[id]!.name).join(' & ')} ${winners.length > 1 ? 'share the win' : 'wins'}`
          : practice
            ? 'match ended early'
            : 'no winner — pot shared'}
      </h3>
      <p className="dd-victory__sub">
        {winners.map((id) => `${'♛'.repeat(board.players[id]!.crowns)} ${board.players[id]!.crowns} crowns`).join(' · ')}
      </p>
      <p className="dd-victory__prize">{practice ? 'practice match · no usdc at stake' : `${prize} usdc`}</p>
      <button type="button" className="dd-btn dd-btn--go dd-btn--xl" onClick={onLeave}>
        back to tables
      </button>
    </div>
  );
}

interface TableProps {
  title: string;
  board: GameState;
  meId: string | null;
  clockOffset: number;
  pot: string;
  prize: string;
  ended: boolean;
  msLeft: number;
  busy: boolean;
  play: (a: Action) => Promise<boolean>;
  onLeave: () => void;
}

/** The full siege screen. */
export function SiegeTable({ title, board, meId, clockOffset, pot, prize, ended, msLeft, busy, play, onLeave }: TableProps) {
  const me = meId ? board.players[meId] ?? null : null;
  const rootRef = useRef<HTMLDivElement>(null);
  const [tool, setTool] = useState<Tool>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [pick, setPick] = useState<UnitKind | null>('hero');
  const [count, setCount] = useState(1);
  const [showResults, setShowResults] = useState(true);
  /** Which base fills the big view during a battle: your raid, or your own base under attack. */
  const [focus, setFocus] = useState<'raid' | 'home'>('raid');
  const [railOpen, setRailOpen] = useState(false);
  /** Drops sent but not yet confirmed, so holding to drop never asks for troops you no longer have. */
  // Drops sent but not yet reflected in the army count: `base` is the count when the first went out.
  const pending = useRef<Record<string, { base: number; n: number; at: number }>>({});
  const raidRef = useRef<(typeof board.raids)[number] | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const confettiDone = useRef(false);

  useEffect(() => preloadHeroes(board.order.map((id) => board.players[id]!.hero)), [board.order.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset tools between phases.
  useEffect(() => {
    setTool(null);
    setSelected(null);
    setPick('hero');
    setShowResults(true);
    setFocus('raid');
    if (board.phase === 'battle') sfx.doom();
    if (board.phase === 'results' && meId) {
      const duel = board.duels.find((d) => d.a === meId || d.b === meId);
      if (duel?.winner === meId) sfx.crown();
      else if (duel?.winner) sfx.lose();
    }
    else if (board.phase === 'build' && board.round > 1) sfx.coin();
  }, [board.phase, board.round]);

  const iWon = !!meId && !!board.winners?.includes(meId);
  useEffect(() => {
    if (!ended || !iWon || confettiDone.current) return;
    confettiDone.current = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = stageRef.current?.getBoundingClientRect();
    if (r) burst(r.left + r.width / 2, r.top + r.height * 0.35, 60);
  }, [ended, iWon]);

  const act = (a: Action) => void play(a);
  const inRaid = board.phase === 'battle' || board.phase === 'results';
  const myRaid = inRaid && meId ? board.raids.find((r) => r.attacker === meId) ?? null : null;
  raidRef.current = myRaid;
  const theirRaid = inRaid && meId ? board.raids.find((r) => r.defender === meId) ?? null : null;
  // Spectators watch the first duel.
  const watchA = !meId && inRaid ? board.raids[0] ?? null : null;
  const watchB = !meId && inRaid && watchA ? board.raids.find((r) => r.attacker === watchA.defender) ?? null : null;
  const mainRaid = myRaid ?? watchA;
  const sideRaid = theirRaid ?? watchB;
  const live = board.phase === 'battle';
  const mainFrame = useRaid(mainRaid, board.phaseStartedAt, clockOffset, { live, sound: true });
  const sideFrame = useRaid(sideRaid, board.phaseStartedAt, clockOffset, { live, sound: false });

  // Big buildings are centred on the pointer: the tile under it maps to their top-left corner.
  const corner = (kind: BuildingKind, x: number, y: number) => {
    const h = Math.floor((BUILDINGS[kind].size - 1) / 2);
    return { x: x - h, y: y - h };
  };

  // Build-phase ghost.
  let ghost: Ghost | null = null;
  if (board.phase === 'build' && me && hover && tool) {
    if (tool.type === 'place') {
      const c = corner(tool.kind, hover.x, hover.y);
      ghost = { kind: tool.kind, ...c, ok: placementError(me.base, tool.kind, c.x, c.y) === null };
    } else {
      const b = me.base.find((x) => x.id === tool.id);
      if (b) {
        const c = corner(b.kind, hover.x, hover.y);
        ghost = { kind: b.kind, ...c, ok: placementError(me.base, b.kind, c.x, c.y, b.id) === null };
      }
    }
  }

  const onBuildTile = async (hx: number, hy: number) => {
    if (!me || !tool) return;
    const kind = tool.type === 'place' ? tool.kind : me.base.find((z) => z.id === tool.id)?.kind;
    if (!kind) return;
    const { x, y } = corner(kind, hx, hy);
    if (tool.type === 'place') {
      if (placementError(me.base, tool.kind, x, y)) return;
      if (await play({ t: 'place', kind: tool.kind, x, y })) sfx.build();
      // Keep placing Barriers in a row; other buildings are one at a time.
      if (tool.kind !== 'wall') setTool(null);
    } else {
      const b = me.base.find((z) => z.id === tool.id);
      if (!b || placementError(me.base, b.kind, x, y, b.id)) return;
      await play({ t: 'move', id: tool.id, x, y });
      setTool(null);
    }
  };

  const onDropTile = async (x: number, y: number) => {
    const raid = raidRef.current;
    if (!raid || !pick) return;
    if (!canDrop(raid.base, x, y)) {
      sfx.deny();
      return;
    }
    const unit = pick;
    const have = unit === 'hero' ? (raid.heroReady ? 1 : 0) : raid.army[unit];
    let p: { base: number; n: number; at: number } | undefined = pending.current[unit];
    // Once the count moves (or 3 s pass) the server has answered: start counting afresh.
    if (p && (have !== p.base || Date.now() - p.at > 3000)) p = undefined;
    const left = have - (p?.n ?? 0);
    if (left < 1) {
      sfx.deny();
      return;
    }
    const n = unit === 'hero' ? 1 : Math.min(count, left);
    pending.current[unit] = { base: have, n: (p?.n ?? 0) + n, at: Date.now() };
    if (unit === 'hero') setPick(null);
    if (await play({ t: 'drop', unit, x, y, n })) {
      if (unit === 'hero') sfx.heroDrop();
      else sfx.drop();
    } else delete pending.current[unit];
  };

  // Number keys pick troops in deck order: 1 is the hero, then the troops.
  useEffect(() => {
    if (board.phase !== 'battle' || !myRaid) return;
    const order: UnitKind[] = ['hero', ...TROOP_KINDS];
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const i = e.key === '0' ? 9 : Number(e.key) - 1;
      if (i >= 0 && i < order.length) {
        setFocus('raid');
        setPick(order[i]!);
        sfx.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [board.phase, !!myRaid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clock ticks through the last ten seconds of building and battle.
  const secsForTick = Math.ceil(msLeft / 1000);
  useEffect(() => {
    if ((board.phase === 'build' || board.phase === 'battle') && board.deadline !== null && secsForTick > 0 && secsForTick <= 10) sfx.tick(secsForTick <= 3);
  }, [secsForTick]); // eslint-disable-line react-hooks/exhaustive-deps

  const opponentName = (id: string) => (id === 'dread' ? "Baron Dread's outpost" : `${board.players[id]?.name ?? '?'}'s base`);
  const secsLeft = Math.ceil(msLeft / 1000);
  const total = board.phase === 'build' ? (board.round === 1 ? TIMERS.firstBuild : TIMERS.build) : board.phase === 'battle' ? TIMERS.battle : TIMERS.results;

  return (
    <div className={`dd sg sg--${board.phase} ${railOpen ? 'sg--rail' : ''}`} ref={rootRef}>
      <p className="sg-rotate" aria-hidden="true">
        <span>📱↻</span> turn your phone sideways to play in landscape
      </p>
      <header className="dd-bar">
        <div className="dd-bar__title">
          <span className="dd-bar__eyebrow">akipoly · built on arc</span>
          <h2>{title}</h2>
        </div>
        <dl className="dd-bar__stats">
          <div>
            <dt>round</dt>
            <dd key={board.round} className="dd-pop">
              {board.round}/{board.rounds}
            </dd>
          </div>
          <div className={`sg-phase sg-phase--${board.phase}`}>
            <dt>{PHASE_LABEL[board.phase]}</dt>
            <dd>{board.deadline !== null ? `${secsLeft}s` : '—'}</dd>
          </div>
          {board.ai ? (
            <div className="dd-bar__pot dd-bar__pot--ai">
              <dt>vs ai</dt>
              <dd>
                {board.ai.level} <small>practice</small>
              </dd>
            </div>
          ) : (
            <div className="dd-bar__pot">
              <dt>pot</dt>
              <dd>
                {pot} <small>usdc</small>
              </dd>
            </div>
          )}
        </dl>
        <div className="sg-bar__tools">
          {board.ai && !ended && (
            <button type="button" className="dd-btn dd-btn--ghost dd-btn--sm sg-railbtn" onClick={onLeave}>
              quit
            </button>
          )}
          <button
            type="button"
            className={`dd-btn dd-btn--ghost dd-btn--sm dd-mute sg-railbtn ${railOpen ? 'on' : ''}`}
            aria-pressed={railOpen}
            onClick={() => setRailOpen((v) => !v)}
          >
            🏆<span className="sg-btnlabel"> standings</span>
          </button>
          <FullscreenButton target={rootRef} />
          <MuteButton />
        </div>
      </header>
      {board.deadline !== null && (
        <div className={`sg-clock ${secsLeft <= 5 ? 'sg-clock--urgent' : ''}`} aria-hidden="true">
          <i style={{ width: `${Math.max(0, Math.min(100, (msLeft * 100) / total))}%` }} />
        </div>
      )}

      <div className="dd-main sg-main">
        <section className="dd-stage sg-stage" ref={stageRef} aria-label="Battlefield">
          {board.phase === 'build' && me && (
            <div className="sg-buildview">
              <Field3D
                size="lg"
                mode="edit"
                buildings={me.base}
                ownerHero={me.hero}
                revealTraps
                seed={me.id}
                ghost={ghost}
                selectedId={selected}
                onTile={(x, y) => void onBuildTile(x, y)}
                onHover={setHover}
                onBuilding={(id) => {
                  if (tool) return;
                  setSelected(id === selected ? null : id);
                }}
                label="Your base"
              />
              <BuildPanel
                board={board}
                me={me}
                tool={tool}
                setTool={setTool}
                selected={selected}
                setSelected={setSelected}
                busy={busy}
                play={act}
              />
            </div>
          )}
          {board.phase === 'build' && !me && <p className="sg-hint sg-hint--big">players are building their bases…</p>}

          {inRaid && (
            <>
              <ScoreBar board={board} mine={mainRaid} theirs={sideRaid} myFrame={mainFrame} theirFrame={sideFrame} />
              {(() => {
                const raidName = mainRaid
                  ? myRaid
                    ? `your raid on ${opponentName(mainRaid.defender)}`
                    : `${board.players[mainRaid.attacker]?.name} raids ${opponentName(mainRaid.defender)}`
                  : '';
                const homeName = sideRaid
                  ? myRaid
                    ? `${board.players[sideRaid.attacker]?.name} raids your base`
                    : `${board.players[sideRaid.attacker]?.name} raids back`
                  : '';
                const raidBig = focus === 'raid' || !sideRaid;
                const raidField = (big: boolean) =>
                  mainRaid && (
                    <Field3D
                      size={big ? 'lg' : 'sm'}
                      mode={myRaid && live && big ? 'raid' : 'watch'}
                      buildings={mainRaid.base}
                      frame={mainFrame}
                      attackerHero={mainRaid.attackerHero}
                      ownerHero={mainRaid.defenderHero}
                      seed={mainRaid.defender}
                      armed={big && !!myRaid && live && !!pick}
                      onTile={big && myRaid && live ? (x, y) => void onDropTile(x, y) : undefined}
                      label={raidName}
                    />
                  );
                const homeField = (big: boolean) =>
                  sideRaid && (
                    <Field3D
                      size={big ? 'lg' : 'sm'}
                      mode="watch"
                      buildings={sideRaid.base}
                      frame={sideFrame}
                      attackerHero={sideRaid.attackerHero}
                      ownerHero={sideRaid.defenderHero}
                      revealTraps={sideRaid.defender === meId}
                      seed={sideRaid.defender}
                      label={homeName}
                    />
                  );
                return (
                  <div className="sg-arena">
                    <div className="sg-arena__main">
                      {raidBig ? raidField(true) : homeField(true)}
                      {sideRaid ? (
                        <button type="button" className="sg-pip" onClick={() => setFocus(raidBig ? 'home' : 'raid')} title="Swap views">
                          {raidBig ? homeField(false) : raidField(false)}
                          <span className="sg-pip__label">{raidBig ? '⛨ your base — tap to watch' : '⚔ back to your raid'}</span>
                        </button>
                      ) : (
                        <span className="sg-pip sg-pip--empty">no one raids your base this round</span>
                      )}
                    </div>
                    {board.phase === 'battle' && myRaid && (
                      <BattlePanel
                        raid={myRaid}
                        pick={raidBig ? pick : null}
                        setPick={(u) => {
                          setFocus('raid');
                          setPick(u);
                          if (u) sfx.select();
                        }}
                        count={count}
                        setCount={setCount}
                      />
                    )}
                  </div>
                );
              })()}
            </>
          )}
          {board.phase === 'results' && showResults && <RoundResults board={board} meId={meId} onClose={() => setShowResults(false)} />}
        </section>

        <SiegeRail board={board} meId={meId} />
      </div>

      {ended && <Victory board={board} meId={meId} prize={prize} onLeave={onLeave} />}
      {me && board.phase === 'build' && board.round === 1 && (
        <p className="dd-me-hint">
          {HEROES[me.hero].name}: {HEROES[me.hero].power} · tip: guard your {BUILDINGS.core.name} with Barriers and defenses.
        </p>
      )}
    </div>
  );
}

interface Props {
  lobby: LobbyView;
  game: GameView;
  onLeave: () => void;
}

export default function LiveGame({ lobby, game, onLeave }: Props) {
  const { clockOffset, request, toast } = useGameSocket();
  // Leaving a practice match that is still running ends it on the server.
  const leave = useCallback(() => {
    if (lobby.practice && game.status === 'live' && game.board.phase !== 'over') {
      void request({ type: 'lobby.leave', lobbyId: lobby.id }).catch(() => undefined);
    }
    onLeave();
  }, [lobby.practice, lobby.id, game.status, game.board.phase, request, onLeave]);
  const board = game.board;
  const msLeft = useMsLeft(board.deadline, clockOffset);
  const [busy, setBusy] = useState(false);

  const play = useCallback(
    async (action: Action): Promise<boolean> => {
      // Drops must not wait on each other: the raid clock is running.
      const blocking = action.t !== 'drop';
      if (blocking) setBusy(true);
      if (action.t !== 'drop') sfx.click();
      try {
        await request({ type: 'game.act', gameId: game.id, action });
        return true;
      } catch (err) {
        toast((err as Error).message);
        return false;
      } finally {
        if (blocking) setBusy(false);
      }
    },
    [request, toast, game.id],
  );

  return (
    <SiegeTable
      title={lobby.name}
      board={board}
      meId={game.me?.userId ?? null}
      clockOffset={clockOffset}
      pot={formatUsdc(game.pot)}
      prize={formatUsdc(BigInt(game.pot) - BigInt(game.fee))}
      ended={game.status === 'finished' || board.phase === 'over'}
      msLeft={msLeft}
      busy={busy}
      play={play}
      onLeave={leave}
    />
  );
}
