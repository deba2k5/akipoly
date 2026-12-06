import { useCallback, useEffect, useRef, useState } from 'react';
import { ASSEMBLE_COST, ASSEMBLE_LIMIT, CLOCK_START } from '../../../backend/src/shared/board';
import type { Action, GameState, GameView, LobbyView, RollView } from '../../../backend/src/shared/protocol';
import { useGameSocket } from '../../features/game/GameSocket';
import Board3D from '../../features/board/Board3D';
import DoomClock from '../../features/board/DoomClock';
import ActionPanel from '../../features/board/ActionPanel';
import PlayersRail from '../../features/board/PlayersRail';
import TileSheet from '../../features/board/TileSheet';
import TradeModal from '../../features/board/TradeModal';
import HeroSpotlight from '../../features/board/HeroSpotlight';
import { MomentLayer, Victory, useMoments } from '../../features/board/Overlays';
import { preloadHeroes } from '../../features/board/HeroArt';
import { isMuted, onMuteChange, setMuted, sfx } from '../../features/board/sfx';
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
      {muted ? '🔇 sound off' : '🔊 sound on'}
    </button>
  );
}

interface TableProps {
  title: string;
  board: GameState;
  roll: RollView | null;
  meId: string | null;
  pot: string;
  prize: string;
  ended: boolean;
  msLeft: number;
  busy: boolean;
  play: (a: Action) => Promise<boolean>;
  onLeave: () => void;
  rail: { gameId: string; roundsContract: string | null };
}

/** The full game screen. Shared by the live game and the local preview. */
export function GameTable({ title, board, roll, meId, pot, prize, ended, msLeft, busy, play, onLeave, rail }: TableProps) {
  const me = meId ? board.players[meId] : null;
  const active = me && !me.bankrupt ? meId : null;
  const [selected, setSelected] = useState<number | null>(null);
  const [tradeWith, setTradeWith] = useState<string | null>(null);
  const { moment, skip } = useMoments(board);
  const stageRef = useRef<HTMLElement | null>(null);
  const confettiDone = useRef(false);

  useEffect(() => preloadHeroes(board.order.map((id) => board.players[id]!.hero)), [board.order.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const iWon = !!meId && !!board.winners?.includes(meId);
  useEffect(() => {
    if (!ended || !iWon || confettiDone.current) return;
    confettiDone.current = true;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = stageRef.current?.getBoundingClientRect();
    if (r) burst(r.left + r.width / 2, r.top + r.height * 0.35, 60);
  }, [ended, iWon]);

  const rolling = board.phase === 'rolling';
  const dice = rolling ? (roll && roll.phase !== 'drawing' ? roll.dice : null) : board.dice;
  const tumbling = rolling && !dice;

  const canAssemble =
    !!me &&
    !me.bankrupt &&
    !busy &&
    !board.doomsday &&
    board.assembles < ASSEMBLE_LIMIT &&
    board.clock < CLOCK_START &&
    me.cash >= ASSEMBLE_COST &&
    !board.assembledThisRound.includes(me.id);

  const act = (a: Action) => void play(a);

  return (
    <div className={`dd ${board.doomsday ? 'dd--doomsday' : ''}`}>
      <header className="dd-bar">
        <div className="dd-bar__title">
          <span className="dd-bar__eyebrow">akipoly: doomsday · omega assembly</span>
          <h2>{title}</h2>
        </div>
        <dl className="dd-bar__stats">
          <div>
            <dt>round</dt>
            <dd key={board.round} className="dd-pop">
              {board.round}
            </dd>
          </div>
          <div>
            <dt>the rift</dt>
            <dd key={board.rift} className="dd-pop">
              ₡{board.rift}
            </dd>
          </div>
          <div className="dd-bar__pot">
            <dt>pot</dt>
            <dd>
              {pot} <small>usdc</small>
            </dd>
          </div>
        </dl>
        <MuteButton />
      </header>

      <div className="dd-main">
        <section className="dd-stage" ref={stageRef} aria-label="Board">
          <Board3D
            board={board}
            meId={meId}
            selected={selected}
            onSelect={setSelected}
            dice={dice}
            tumbling={tumbling}
            rollKey={String(board.rollSeq)}
            shake={moment?.kind === 'doom'}
          />
          <MomentLayer board={board} meId={meId} moment={moment} onSkip={skip} />

          {!ended && (
            <div className="dd-hud">
              <HeroSpotlight board={board} meId={meId} />
              <ActionPanel board={board} roll={roll} meId={active} msLeft={msLeft} busy={busy} play={act} />
              <DoomClock board={board} canAssemble={canAssemble} onAssemble={() => act({ t: 'assemble' })} />
            </div>
          )}
          {!meId && !ended && <p className="dd-me-hint">you are watching this table.</p>}
          {me?.bankrupt && !ended && <p className="dd-me-hint">you are bankrupt — spectate till the end.</p>}
          {active && !ended && <p className="dd-me-hint">tap any tile for details, upgrades and mortgages · move the mouse to tilt the board</p>}
        </section>

        <PlayersRail
          board={board}
          roll={roll}
          meId={active}
          busy={busy}
          gameId={rail.gameId}
          roundsContract={rail.roundsContract}
          play={act}
          onTrade={setTradeWith}
        />
      </div>

      {selected !== null && (
        <TileSheet board={board} tile={selected} meId={active} busy={busy} play={act} onClose={() => setSelected(null)} />
      )}
      {tradeWith && active && board.players[tradeWith] && (
        <TradeModal board={board} meId={active} withId={tradeWith} busy={busy} play={play} onClose={() => setTradeWith(null)} />
      )}
      {ended && <Victory board={board} meId={meId} prize={prize} onLeave={onLeave} />}
    </div>
  );
}

interface Props {
  lobby: LobbyView;
  game: GameView;
  onLeave: () => void;
}

export default function LiveGame({ lobby, game, onLeave }: Props) {
  const { session, clockOffset, request, toast } = useGameSocket();
  const board = game.board;
  const msLeft = useMsLeft(board.deadline, clockOffset);
  const [busy, setBusy] = useState(false);

  const play = useCallback(
    async (action: Action): Promise<boolean> => {
      setBusy(true);
      sfx.click();
      try {
        await request({ type: 'game.act', gameId: game.id, action });
        if (action.t === 'buy' || action.t === 'build') sfx.buy();
        return true;
      } catch (err) {
        toast((err as Error).message);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [request, toast, game.id],
  );

  return (
    <GameTable
      title={lobby.name}
      board={board}
      roll={game.roll}
      meId={game.me?.userId ?? null}
      pot={formatUsdc(game.pot)}
      prize={formatUsdc(BigInt(game.pot) - BigInt(game.fee))}
      ended={game.status === 'finished' || board.phase === 'over'}
      msLeft={msLeft}
      busy={busy}
      play={play}
      onLeave={onLeave}
      rail={{ gameId: game.id, roundsContract: session?.vrfContracts.rounds ?? null }}
    />
  );
}
