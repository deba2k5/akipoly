/** Short, skippable cinematic moments layered over the board. */
import { useEffect, useRef, useState } from 'react';
import { DECKS, DOOM_EVENTS, HEROES } from '../../../backend/src/shared/board';
import type { GameState } from '../../../backend/src/shared/protocol';
import HeroArt from './HeroArt';
import { sfx } from './sfx';

type Moment =
  | { kind: 'turn'; key: string; id: string }
  | { kind: 'card'; key: string; deck: keyof typeof DECKS; index: number; player: string }
  | { kind: 'doom'; key: string; event: keyof typeof DOOM_EVENTS };

const DURATION: Record<Moment['kind'], number> = { turn: 1500, card: 4200, doom: 4200 };

/** Watches the board and plays one moment at a time (doom > card > turn). */
export function useMoments(board: GameState): { moment: Moment | null; skip: () => void } {
  const [queue, setQueue] = useState<Moment[]>([]);
  const seen = useRef<{ turnNo: number; card: number; doom: number } | null>(null);

  useEffect(() => {
    const card = board.card?.n ?? 0;
    const doom = board.doomEvent?.n ?? 0;
    const prev = seen.current;
    seen.current = { turnNo: board.turnNo, card, doom };
    if (!prev) return;
    const add: Moment[] = [];
    if (doom > prev.doom && board.doomEvent) add.push({ kind: 'doom', key: `d${doom}`, event: board.doomEvent.id });
    if (card > prev.card && board.card) {
      add.push({ kind: 'card', key: `c${card}`, deck: board.card.deck, index: board.card.index, player: board.card.player });
    }
    if (board.turnNo !== prev.turnNo && board.phase !== 'over') add.push({ kind: 'turn', key: `t${board.turnNo}`, id: board.turn });
    if (add.length) setQueue((q) => [...q.filter((m) => m.kind !== 'turn'), ...add].slice(-4));
  }, [board]);

  const moment = queue[0] ?? null;
  useEffect(() => {
    if (!moment) return;
    if (moment.kind === 'doom') sfx.doom();
    else if (moment.kind === 'card') sfx.card();
    else sfx.turn();
    const t = window.setTimeout(() => setQueue((q) => q.slice(1)), DURATION[moment.kind]);
    return () => window.clearTimeout(t);
  }, [moment]);

  return { moment, skip: () => setQueue((q) => q.slice(1)) };
}

export function MomentLayer({ board, meId, moment, onSkip }: { board: GameState; meId: string | null; moment: ReturnType<typeof useMoments>['moment']; onSkip: () => void }) {
  if (!moment) return null;

  if (moment.kind === 'turn') {
    const p = board.players[moment.id];
    if (!p) return null;
    const hero = HEROES[p.hero];
    return (
      <div key={moment.key} className="dd-moment dd-turnbanner" onClick={onSkip} role="status" style={{ ['--c' as string]: hero.color, ['--ink' as string]: hero.ink }}>
        <HeroArt id={p.hero} view="three_quarter" className="dd-turnbanner__art" />
        <p className="dd-turnbanner__text">
          <small>{hero.name}</small>
          {moment.id === meId ? 'your turn!' : `${p.name}'s turn`}
        </p>
      </div>
    );
  }

  if (moment.kind === 'card') {
    const deck = DECKS[moment.deck];
    const who = board.players[moment.player];
    return (
      <div key={moment.key} className="dd-moment dd-cardstage" onClick={onSkip} role="status">
        <div className={`dd-flipcard dd-flipcard--${moment.deck}`}>
          <div className="dd-flipcard__back">
            <b>?</b>
            <span>{deck.name}</span>
          </div>
          <div className="dd-flipcard__front">
            <p className="dd-flipcard__deck">
              {deck.name}
              {who && ` · ${who.name}`}
            </p>
            <p className="dd-flipcard__text">{deck.cards[moment.index]}</p>
            {who && <HeroArt id={who.hero} view="front" className="dd-flipcard__hero" />}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div key={moment.key} className="dd-moment dd-doomstrike" onClick={onSkip} role="alert">
      <div className="dd-doomstrike__flash" />
      <p className="dd-doomstrike__stamp">baron dread strikes</p>
      <p className="dd-doomstrike__text">{DOOM_EVENTS[moment.event]}</p>
    </div>
  );
}

/** Full-screen finale: the winning heroes on a turntable. */
export function Victory({ board, meId, prize, onLeave }: { board: GameState; meId: string | null; prize: string; onLeave: () => void }) {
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
      <p className="dd-victory__kicker">{winners.includes(meId ?? '') ? 'you saved the multiverse' : 'the multiverse is saved'}</p>
      <h3 className="dd-victory__title">
        {winners.map((id) => board.players[id]!.name).join(' & ')} {winners.length > 1 ? 'share the win' : 'wins'}
      </h3>
      <p className="dd-victory__prize">{prize} usdc</p>
      <button type="button" className="dd-btn dd-btn--go dd-btn--xl" onClick={onLeave}>
        back to tables
      </button>
    </div>
  );
}
