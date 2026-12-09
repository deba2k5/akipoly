import { DREAD, type GameState, type Raid } from '../../../backend/src/domain/engine';
import { DREAD_WIN_AT, HEROES, TICK_MS, TROOP_KINDS, UNITS, type UnitKind } from '../../../backend/src/shared/siege';
import type { RaidFrame } from './useRaid';
import HeroArt from './HeroArt';
import { cr } from './BuildPanel';
import { TroopArt } from './art';

const nameOf = (board: GameState, id: string) => (id === DREAD ? 'Baron Dread' : (board.players[id]?.name ?? '?'));
const secs = (tick: number) => `${((tick * TICK_MS) / 1000).toFixed(1)}s`;

// ---------------------------------------------------------------- battle controls

interface BattleProps {
  raid: Raid | null;
  pick: UnitKind | null;
  setPick: (u: UnitKind | null) => void;
  count: number;
  setCount: (n: number) => void;
}

export function BattlePanel({ raid, pick, setPick, count, setCount }: BattleProps) {
  if (!raid) return <div className="sg-panel"><p className="sg-hint">You sit this raid out.</p></div>;
  const left = (u: UnitKind) => (u === 'hero' ? (raid.heroReady ? 1 : 0) : raid.army[u]);
  const kinds: UnitKind[] = ['hero', ...TROOP_KINDS];
  const total = TROOP_KINDS.reduce((n, k) => n + raid.army[k], 0) + (raid.heroReady ? 1 : 0);
  return (
    <div className="sg-panel sg-panel--battle">
      <p className="sg-hint">
        {total === 0 ? 'everything is on the field — watch it go.' : 'pick a troop, then tap any yellow open ground to drop it (not right next to buildings). Fell the Omega Core to win the duel!'}
      </p>
      <div className="sg-deck" role="radiogroup" aria-label="Troop to drop">
        {kinds.map((k, i) => {
          const n = left(k);
          const on = pick === k;
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={on}
              className={`sg-card ${on ? 'sg-card--on' : ''} ${k === 'hero' ? 'sg-card--hero' : ''}`}
              disabled={n === 0}
              onClick={() => setPick(on ? null : k)}
              style={k === 'hero' ? { ['--c' as string]: HEROES[raid.attackerHero].color } : undefined}
            >
              {k === 'hero' ? (
                <HeroArt id={raid.attackerHero} view="front" className="sg-card__art" />
              ) : (
                <span className="sg-card__icon"><TroopArt kind={k} /></span>
              )}
              <span className="sg-card__name">{k === 'hero' ? HEROES[raid.attackerHero].name.split(' ')[0] : UNITS[k].name}</span>
              <b className="sg-card__n">×{n}</b>
              <span className="sg-card__key">{i + 1}</span>
            </button>
          );
        })}
      </div>
      <div className="sg-count" role="radiogroup" aria-label="Drop size">
        {[1, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={count === n} className={count === n ? 'on' : ''} onClick={() => setCount(n)}>
            drop ×{n}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- live score

export function ScoreBar({
  board,
  mine,
  theirs,
  myFrame,
  theirFrame,
}: {
  board: GameState;
  mine: Raid | null;
  theirs: Raid | null;
  myFrame: RaidFrame | null;
  theirFrame: RaidFrame | null;
}) {
  const row = (raid: Raid | null, frame: RaidFrame | null, label: string, side: 'me' | 'them') => {
    if (!raid) return null;
    const d = frame?.sim.destruction ?? raid.result?.destruction ?? 0;
    const t = frame?.sim.doneTick ?? raid.result?.doneTick ?? 0;
    const core = frame?.sim.coreDown ?? raid.result?.coreDown ?? false;
    const hero = HEROES[raid.attackerHero];
    return (
      <div className={`sg-meter sg-meter--${side}`} style={{ ['--c' as string]: hero.color }}>
        <span className="sg-meter__face">
          <HeroArt id={raid.attackerHero} view="front" />
        </span>
        <div className="sg-meter__body">
          <span className="sg-meter__label">{label}</span>
          <span className="sg-meter__bar">
            <i style={{ width: `${d}%` }} />
            {raid.defender === DREAD && <em style={{ left: `${DREAD_WIN_AT}%` }} title="needed to win" />}
          </span>
        </div>
        <strong key={d} className="sg-meter__pct dd-pop">
          {d}%
        </strong>
        <small className="sg-meter__time">{d > 0 ? secs(t) : '—'}{core ? ' ◆' : ''}</small>
      </div>
    );
  };
  return (
    <div className="sg-score">
      {row(mine, myFrame, mine ? `you → ${nameOf(board, mine.defender)}` : '', 'me')}
      <span className="sg-score__vs">vs</span>
      {theirs
        ? row(theirs, theirFrame, `${nameOf(board, theirs.attacker)} → you`, 'them')
        : mine?.defender === DREAD && <p className="sg-score__dread">reach {DREAD_WIN_AT}% or fell the core to take the crown</p>}
    </div>
  );
}

// ---------------------------------------------------------------- round results

export function RoundResults({ board, meId, onClose }: { board: GameState; meId: string | null; onClose: () => void }) {
  const raidOf = (a: string) => board.raids.find((r) => r.attacker === a);
  return (
    <div className="sg-results" role="dialog" aria-label={`Round ${board.round} results`} onClick={onClose}>
      <div className="sg-results__card" onClick={(e) => e.stopPropagation()}>
        <p className="sg-results__kicker">round {board.round} of {board.rounds} · results</p>
        {board.duels.map((d) => {
          const ra = raidOf(d.a);
          const rb = d.b === DREAD ? null : raidOf(d.b);
          const side = (id: string, raid: typeof ra) => {
            const won = d.winner === id;
            const p = id === DREAD ? null : board.players[id];
            return (
              <div className={`sg-duel__side ${won ? 'sg-duel__side--won' : ''}`}>
                {p ? (
                  <span className="sg-duel__face" style={{ background: HEROES[p.hero].color }}>
                    <HeroArt id={p.hero} view={won ? 'three_quarter' : 'front'} />
                  </span>
                ) : (
                  <span className="sg-duel__face sg-duel__face--dread">☠</span>
                )}
                <strong>
                  {won && '♛ '}
                  {nameOf(board, id)}
                  {id === meId && ' (you)'}
                </strong>
                {raid?.result ? (
                  <span className="sg-duel__stat">
                    {raid.result.destruction}% {raid.result.destruction > 0 && `in ${secs(raid.result.doneTick)}`}
                    {raid.result.coreDown && <b className="sg-duel__core"> · ◆ core destroyed</b>}
                    {raid.loot > 0 && <em> · looted {cr(raid.loot)}</em>}
                  </span>
                ) : (
                  <span className="sg-duel__stat">{id === DREAD ? `needed ${DREAD_WIN_AT}%` : '—'}</span>
                )}
              </div>
            );
          };
          return (
            <div key={`${d.a}-${d.b}`} className="sg-duel">
              {side(d.a, ra)}
              <span className="sg-duel__vs">{d.winner ? '⚔' : '='}</span>
              {side(d.b, rb ?? undefined)}
            </div>
          );
        })}
        <p className="sg-fine">
          {board.round >= board.rounds ? 'final standings next…' : 'next round starts in a moment — income incoming.'}
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- players rail

export function SiegeRail({ board, meId }: { board: GameState; meId: string | null }) {
  const ids = [...board.order].sort((a, b) => {
    const pa = board.players[a]!;
    const pb = board.players[b]!;
    return pb.crowns - pa.crowns || pb.destructionTotal - pa.destructionTotal;
  });
  const opponent = (id: string) => {
    const d = board.duels.find((x) => x.a === id || x.b === id);
    return d ? (d.a === id ? d.b : d.a) : null;
  };
  return (
    <aside className="sg-rail" aria-label="Players">
      <h3>standings</h3>
      <ol>
        {ids.map((id) => {
          const p = board.players[id]!;
          const hero = HEROES[p.hero];
          const opp = board.phase !== 'build' ? opponent(id) : null;
          return (
            <li key={id} className={`sg-seat ${id === meId ? 'sg-seat--me' : ''}`} style={{ ['--c' as string]: hero.color }}>
              <span className="dd-portrait">
                <HeroArt id={p.hero} view="front" />
              </span>
              <div className="sg-seat__main">
                <strong>
                  {p.name}
                  {id === meId && ' (you)'}
                </strong>
                <small>
                  {hero.name}
                  {board.phase === 'build' && (p.ready ? ' · ready ✓' : ' · building…')}
                  {opp && ` · vs ${nameOf(board, opp)}`}
                </small>
              </div>
              <div className="sg-seat__score">
                <span className="sg-crowns" aria-label={`${p.crowns} crowns`}>
                  {'♛'.repeat(p.crowns) || '—'}
                </span>
                <small>{cr(p.credits)}</small>
              </div>
            </li>
          );
        })}
      </ol>
      <ul className="sg-log" aria-label="Game log">
        {board.log
          .slice(-6)
          .reverse()
          .map((l) => (
            <li key={l.n} className={`sg-log__${l.kind}`}>
              {l.text}
            </li>
          ))}
      </ul>
    </aside>
  );
}
