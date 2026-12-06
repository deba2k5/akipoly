import { useEffect, useState } from 'react';
import { HEROES, TILES, TIMERS, VAULT_BAIL, isOwnable } from '../../../backend/src/shared/board';
import type { Action, GameState, RollView } from '../../../backend/src/shared/protocol';
import { PHASE_TEXT, cr } from './layout';

interface Props {
  board: GameState;
  roll: RollView | null;
  meId: string | null;
  msLeft: number;
  busy: boolean;
  play: (a: Action) => void;
}

const sum = (d: [number, number] | null) => (d ? d[0] + d[1] : 0);

function Timer({ msLeft, total }: { msLeft: number; total: number }) {
  const pct = Math.max(0, Math.min(100, (msLeft * 100) / total));
  return (
    <div className={`dd-timer ${msLeft < 5000 ? 'dd-timer--urgent' : ''}`} aria-label={`${Math.ceil(msLeft / 1000)} seconds left`}>
      <span style={{ width: `${pct}%` }} />
      <b>{Math.ceil(msLeft / 1000)}s</b>
    </div>
  );
}

function Auction({ board, meId, msLeft, busy, play }: Props) {
  const a = board.auction!;
  const min = a.bidder ? a.bid + 10 : 10;
  const [bid, setBid] = useState(min);
  useEffect(() => setBid((b) => Math.max(b, min)), [min]);
  const me = meId ? board.players[meId] : null;
  const canBid = !!me && !me.bankrupt;
  return (
    <div className="dd-panel dd-panel--auction">
      <p className="dd-panel__kicker">auction</p>
      <h3 className="dd-panel__title">{TILES[a.tile]!.name}</h3>
      <p className="dd-panel__line">
        {a.bidder ? (
          <>
            top bid <strong>{cr(a.bid)}</strong> by {board.players[a.bidder]!.name}
          </>
        ) : (
          'no bids yet — opens at ₡10'
        )}
      </p>
      <Timer msLeft={msLeft} total={TIMERS.auction} />
      {canBid && (
        <div className="dd-bid">
          <button type="button" className="dd-btn dd-btn--ghost" onClick={() => setBid((b) => Math.max(min, b - 10))}>
            −10
          </button>
          <input
            type="number"
            min={min}
            step={10}
            value={bid}
            onChange={(e) => setBid(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
            aria-label="Your bid"
          />
          <button type="button" className="dd-btn dd-btn--ghost" onClick={() => setBid((b) => b + 50)}>
            +50
          </button>
          <button
            type="button"
            className="dd-btn dd-btn--go"
            disabled={busy || bid < min || bid > me!.cash}
            onClick={() => play({ t: 'bid', amount: bid })}
          >
            bid {cr(bid)}
          </button>
        </div>
      )}
    </div>
  );
}

/** What the player can do right now, by phase. */
export default function ActionPanel(props: Props) {
  const { board, roll, meId, msLeft, busy, play } = props;
  const [target, setTarget] = useState<string | null>(null);
  const turn = board.players[board.turn]!;
  const mine = meId === board.turn;
  const me = meId ? board.players[meId] : null;

  if (board.phase === 'over') return null;
  if (board.phase === 'auction' && board.auction) return <Auction {...props} />;

  const rolling = board.phase === 'rolling';
  const diceShown = rolling ? (roll?.phase !== 'drawing' ? roll?.dice ?? null : null) : board.dice;
  const timerTotal = board.phase === 'rolling' ? 1 : TIMERS[board.phase as keyof typeof TIMERS] ?? 1;

  const header = (
    <>
      <p className="dd-panel__kicker">
        {mine ? 'your turn' : `${turn.name}'s turn`} · {HEROES[turn.hero].name}
      </p>
      {board.deadline !== null && <Timer msLeft={msLeft} total={timerTotal} />}
    </>
  );

  if (!mine || !me) {
    return (
      <div className="dd-panel">
        {header}
        <p className="dd-panel__line">
          {rolling && !diceShown ? 'dice are being drawn on Arc…' : `${turn.name} is ${PHASE_TEXT[board.phase]}.`}
          {board.phase === 'debt' && board.debt && ` (owes ${cr(board.debt.amount)})`}
        </p>
      </div>
    );
  }

  const hero = HEROES[me.hero];
  const here = TILES[me.pos]!;
  const ownTransits = board.tiles
    .map((t, i) => (t?.owner === me.id && TILES[i]!.kind === 'travel' && i !== me.pos ? i : -1))
    .filter((i) => i >= 0);
  const canJump =
    (board.phase === 'pre' || board.phase === 'post') &&
    !board.jumped &&
    !me.inVault &&
    here.kind === 'travel' &&
    board.tiles[me.pos]?.owner === me.id &&
    ownTransits.length > 0 &&
    me.cash >= 50;
  const others = board.order.filter((id) => id !== me.id && !board.players[id]!.bankrupt && !board.players[id]!.inVault);

  return (
    <div className="dd-panel">
      {header}

      {board.phase === 'pre' && (
        <>
          {me.inVault && (
            <div className="dd-row">
              <p className="dd-panel__line">you are in the Vault (try {me.vaultTries + 1}/3).</p>
              <button
                type="button"
                className="dd-btn"
                disabled={busy || me.cash < (me.hero === 'rust' ? 0 : VAULT_BAIL)}
                onClick={() => play({ t: 'bail' })}
              >
                {me.hero === 'rust' ? 'smash out (free)' : `pay bail ${cr(VAULT_BAIL)}`}
              </button>
              {me.vaultPasses > 0 && (
                <button type="button" className="dd-btn" disabled={busy} onClick={() => play({ t: 'pass' })}>
                  use vault pass ({me.vaultPasses})
                </button>
              )}
            </div>
          )}
          <button type="button" className="dd-btn dd-btn--go dd-btn--xl" disabled={busy} onClick={() => play({ t: 'roll' })}>
            {me.inVault ? 'roll for doubles' : board.again ? 'roll again' : 'roll the dice'}
          </button>
          {me.powerLeft > 0 && hero.trigger === 'pre' && !me.shield && !me.veil && (
            <button type="button" className="dd-btn dd-btn--power" disabled={busy} onClick={() => play({ t: 'power' })}>
              ⚡ {hero.power.split(' — ')[0]}
            </button>
          )}
          {(me.shield || me.veil) && <p className="dd-panel__line dd-panel__line--power">power armed for this roll.</p>}
          {me.powerLeft > 0 && hero.trigger === 'pre-target' && !me.inVault && others.length > 0 && (
            <div className="dd-row">
              <select value={target ?? ''} onChange={(e) => setTarget(e.target.value || null)} aria-label="Power target">
                <option value="">pick a target…</option>
                {others.map((id) => (
                  <option key={id} value={id}>
                    {board.players[id]!.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="dd-btn dd-btn--power"
                disabled={busy || !target}
                onClick={() => target && play({ t: 'power', target })}
              >
                ⚡ {hero.power.split(' — ')[0]}
              </button>
            </div>
          )}
        </>
      )}

      {board.phase === 'rolling' && (
        <p className="dd-panel__line">{diceShown ? `you rolled ${sum(diceShown)}…` : 'drawing your dice on Arc…'}</p>
      )}

      {board.phase === 'dice' && (
        <>
          <p className="dd-panel__line">
            you rolled <strong>{sum(board.dice)}</strong>. use your power?
          </p>
          <div className="dd-row">
            <button type="button" className="dd-btn dd-btn--go" disabled={busy} onClick={() => play({ t: 'accept' })}>
              move {sum(board.dice)}
            </button>
            {me.hero === 'thunder' && (
              <button type="button" className="dd-btn dd-btn--power" disabled={busy} onClick={() => play({ t: 'reroll' })}>
                ⚡ reroll
              </button>
            )}
            {me.hero === 'micro' && (
              <>
                <button type="button" className="dd-btn dd-btn--power" disabled={busy} onClick={() => play({ t: 'stretch', dir: -1 })}>
                  ⚡ move {sum(board.dice) - 1}
                </button>
                <button type="button" className="dd-btn dd-btn--power" disabled={busy} onClick={() => play({ t: 'stretch', dir: 1 })}>
                  ⚡ move {sum(board.dice) + 1}
                </button>
              </>
            )}
          </div>
          {me.hero === 'arrow' && (
            <div className="dd-aim" role="group" aria-label="Trick Shot: pick your distance">
              {Array.from({ length: 11 }, (_, k) => k + 2).map((n) => (
                <button key={n} type="button" className="dd-btn dd-btn--power dd-btn--sm" disabled={busy} onClick={() => play({ t: 'aim', total: n })}>
                  🎯 {n}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {board.phase === 'buy' && isOwnable(here) && (
        <>
          <h3 className="dd-panel__title">{here.name}</h3>
          <div className="dd-row">
            <button
              type="button"
              className="dd-btn dd-btn--go"
              disabled={busy || me.cash < here.price}
              onClick={() => play({ t: 'buy' })}
            >
              buy {cr(here.price)}
            </button>
            <button type="button" className="dd-btn" disabled={busy} onClick={() => play({ t: 'decline' })}>
              send to auction
            </button>
          </div>
        </>
      )}

      {board.phase === 'debt' && board.debt && (
        <>
          <p className="dd-panel__line dd-panel__line--danger">
            you owe <strong>{cr(board.debt.amount)}</strong> ({board.debt.reason}). you have {cr(me.cash)}.
          </p>
          <p className="dd-panel__hint">tap your tiles to sell upgrades or mortgage, or trade for credits.</p>
          <div className="dd-row">
            <button
              type="button"
              className="dd-btn dd-btn--go"
              disabled={busy || me.cash < board.debt.amount}
              onClick={() => play({ t: 'pay' })}
            >
              pay {cr(board.debt.amount)}
            </button>
            <button type="button" className="dd-btn dd-btn--danger" disabled={busy} onClick={() => play({ t: 'bankrupt' })}>
              declare bankruptcy
            </button>
          </div>
        </>
      )}

      {board.phase === 'post' && (
        <button type="button" className="dd-btn dd-btn--go dd-btn--xl" disabled={busy} onClick={() => play({ t: 'end' })}>
          end turn
        </button>
      )}

      {canJump && (
        <div className="dd-row">
          {ownTransits.map((i) => (
            <button key={i} type="button" className="dd-btn dd-btn--ghost" disabled={busy} onClick={() => play({ t: 'jump', tile: i })}>
              ✈ jump to {TILES[i]!.name} (₡50)
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
