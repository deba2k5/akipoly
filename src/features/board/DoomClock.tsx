import { useEffect, useRef, useState } from 'react';
import { ASSEMBLE_COST, ASSEMBLE_LIMIT, CLOCK_START, DOOM_EVENT_AT, GAME_ROUNDS } from '../../../backend/src/shared/board';
import type { GameState } from '../../../backend/src/shared/protocol';

interface Props {
  board: GameState;
  canAssemble: boolean;
  onAssemble: () => void;
}

/** Baron Dread's countdown: one block burns out per round. */
export default function DoomClock({ board, canAssemble, onAssemble }: Props) {
  const [shake, setShake] = useState(false);
  const prev = useRef(board.clock);
  useEffect(() => {
    if (prev.current === board.clock) return;
    prev.current = board.clock;
    setShake(true);
    const t = window.setTimeout(() => setShake(false), 700);
    return () => window.clearTimeout(t);
  }, [board.clock]);

  const blocks = Array.from({ length: CLOCK_START }, (_, i) => CLOCK_START - i);
  return (
    <section
      className={`dd-clock ${board.doomsday ? 'dd-clock--doom' : ''} ${shake ? 'dd-clock--shake' : ''}`}
      aria-label={`Doomsday Clock: ${board.clock}`}
    >
      <p className="dd-clock__label">{board.doomsday ? 'doomsday' : 'doomsday clock'}</p>
      <p className="dd-clock__value">{board.doomsday ? '00' : String(board.clock).padStart(2, '0')}</p>
      <ol className="dd-clock__blocks" aria-hidden="true">
        {blocks.map((n) => (
          <li
            key={n}
            className={`dd-clock__block ${n <= board.clock ? 'dd-clock__block--on' : ''} ${
              (DOOM_EVENT_AT as readonly number[]).includes(n) ? 'dd-clock__block--event' : ''
            }`}
          />
        ))}
      </ol>
      <p className="dd-clock__note">
        {board.doomsday
          ? `rent ×3 · final round ${board.finalRound}`
          : `round ${board.round} of ${GAME_ROUNDS} · Dread strikes at ${DOOM_EVENT_AT.join(', ')}`}
      </p>
      {ASSEMBLE_LIMIT > 0 && !board.doomsday && board.phase !== 'over' && (
        <button type="button" className="dd-btn dd-btn--assemble" disabled={!canAssemble} onClick={onAssemble}>
          assemble +1 · {`₡${ASSEMBLE_COST}`}
          <small>
            {board.assembles}/{ASSEMBLE_LIMIT} used
          </small>
        </button>
      )}
    </section>
  );
}
