import { useEffect, useMemo, useState } from 'react';
import type { GameReview as Review, LedgerEntry } from '../../../backend/src/shared/protocol';
import { HEROES } from '../../../backend/src/shared/siege';
import { useGameSocket } from '../../features/game/GameSocket';
import { addressUrl, formatUsdc, readRoundDraw, txUrl } from '../../lib/arc';
import { verifyVrfRound } from '../../lib/fairness';
import { cr } from '../../features/siege/BuildPanel';

interface Props {
  gameId: string;
  onBack: () => void;
}

const kindLabel: Record<LedgerEntry['kind'], string> = {
  buy_in: 'buy-in',
  side_bet: 'side bet',
  pot: 'pot won',
  split: 'pot split',
  side_win: 'side bet won',
  side_refund: 'side bet refunded',
  refund: 'refund',
};

const shortHash = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`;
const usdc = (v: bigint | string) => `${formatUsdc(v)} usdc`;

export default function GameReview({ gameId, onBack }: Props) {
  const { request, status } = useGameSocket();
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState<string | null>(null);
  // true = verified, false = mismatch, null = couldn't check (chain unreachable).
  const [fair, setFair] = useState<Map<number, boolean | null>>(new Map());

  useEffect(() => {
    if (status !== 'ready') return;
    setError(null);
    request<Review>({ type: 'game.review', gameId })
      .then(setReview)
      .catch((err: Error) => setError(err.message));
  }, [status, gameId, request]);

  // Re-check every roll from the browser against the Arc contract directly (not our server).
  useEffect(() => {
    if (!review) return;
    let cancelled = false;
    Promise.all(
      review.rolls.map(async (r): Promise<readonly [number, boolean | null]> => {
        if (!r.vrf) return [r.number, false] as const;
        const v = await verifyVrfRound(readRoundDraw(review.vrfContracts.rounds), review.gameId, r.number, r.ball, r.vrf);
        return [r.number, v === 'unavailable' ? null : v === 'verified'] as const;
      }),
    )
      .then((checks) => {
        if (!cancelled) setFair(new Map(checks));
      })
      .catch(() => {
        if (!cancelled) setFair(new Map(review.rolls.map((r) => [r.number, null])));
      });
    return () => {
      cancelled = true;
    };
  }, [review]);

  const money = useMemo(() => {
    if (!review) return null;
    const totalIn = review.ledger.filter((l) => l.flow === 'in').reduce((s, l) => s + BigInt(l.amount), 0n);
    const outs = review.ledger.filter((l) => l.flow === 'out' && l.status !== 'failed');
    const totalOut = outs.reduce((s, l) => s + BigInt(l.amount), 0n);
    return { totalIn, totalOut, net: totalOut - totalIn, unsettled: outs.some((l) => l.status !== 'confirmed') };
  }, [review]);

  if (error) {
    return (
      <div className="career__error">
        {error}
        <button type="button" className="btn career__retry" onClick={onBack}>
          back to career
        </button>
      </div>
    );
  }
  if (!review || !money) return <p className="career__loading">loading the replay…</p>;

  const isMe = (id: string) => id === review.me.userId;
  const winner = review.players.find((p) => p.userId === review.winnerUserId)?.displayName ?? null;
  const placement = review.me.placement;
  const checked = [...fair.values()];
  const verified = checked.filter((v) => v === true).length;

  return (
    <div className="review">
      <button type="button" className="review__back" onClick={onBack}>
        ‹ career
      </button>

      <header className="review__head">
        <h2 className="dash__heading">{review.lobbyName}</h2>
        <p className="review__sub">
          {new Date(review.startedAt).toLocaleString()} · buy-in {usdc(review.buyIn)} · {review.players.length} heroes
          {review.status === 'live' && ' · still playing'}
        </p>
        <p className="review__verdict">
          {placement === 1 ? '🏆 you saved the multiverse.' : winner ? `${winner} won this table.` : 'the win was shared.'}
        </p>
      </header>

      <section className="review__summary" aria-label="Summary">
        <div className="review__stat">
          <span>placement</span>
          <strong>{placement === 1 ? '🏆 1st' : placement ? `#${placement}` : '—'}</strong>
        </div>
        <div className="review__stat">
          <span>money in</span>
          <strong>{usdc(money.totalIn)}</strong>
        </div>
        <div className="review__stat">
          <span>money out{money.unsettled ? ' *' : ''}</span>
          <strong>{usdc(money.totalOut)}</strong>
        </div>
        <div className={`review__stat review__stat--${money.net >= 0n ? 'up' : 'down'}`}>
          <span>net</span>
          <strong>
            {money.net >= 0n ? '+' : '−'}
            {usdc(money.net >= 0n ? money.net : -money.net)}
          </strong>
        </div>
        {review.rolls.length > 0 && (
          <>
            <div className="review__stat">
              <span>dice rolls</span>
              <strong>{review.rolls.length}</strong>
            </div>
            <div className="review__stat">
              <span>verified on Arc</span>
              <strong>
                {verified}/{review.rolls.length}
              </strong>
            </div>
          </>
        )}
        <div className="review__stat">
          <span>pot · fee</span>
          <strong>
            {formatUsdc(review.pot)} · {formatUsdc(review.fee)}
          </strong>
        </div>
      </section>
      {money.unsettled && <p className="review__note">* includes payouts still on their way.</p>}

      <section aria-labelledby="review-standings">
        <h3 id="review-standings" className="review__title">
          final standings
        </h3>
        <ul className="career__list">
          {review.players.map((p) => (
            <li key={p.userId} className={`career__row ${isMe(p.userId) ? 'review__me' : ''}`}>
              <span className="career__place">{p.placement === 1 ? '🏆' : p.placement ? `#${p.placement}` : '—'}</span>
              <span className="career__meta">
                <strong>
                  {p.displayName}
                  {isMe(p.userId) && ' (you)'}
                </strong>
                <small>
                  {p.hero ? HEROES[p.hero].name : 'hero'}
                  {p.eliminatedRound !== null
                    ? ` · out in round ${p.eliminatedRound}`
                    : p.netWorth !== null && review.rolls.length === 0
                      ? ` · ${Math.floor(p.netWorth / 1000)} crowns, ${p.netWorth % 1000}% total destruction`
                      : p.netWorth !== null
                      ? ` · net worth ${cr(p.netWorth)}`
                      : review.status === 'live'
                        ? ' · still in'
                        : ''}
                </small>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {review.rolls.length > 0 && (
      <section aria-labelledby="review-dice">
        <h3 id="review-dice" className="review__title">
          dice, drawn on-chain
        </h3>
        <ol className="dd-review-dice">
          {review.rolls.map((r) => {
            const ok = fair.get(r.number);
            return (
              <li key={r.number} className={`dd-review-roll ${ok === false ? 'dd-review-roll--bad' : ''}`}>
                <span className="dd-review-roll__n">#{r.number}</span>
                <b>
                  {r.dice[0]}+{r.dice[1]}
                </b>
                <span
                  title={
                    ok === true
                      ? 'matches the VRF word stored by the AkipolyRounds contract on Arc'
                      : ok === false
                        ? 'does NOT match the chain'
                        : 'could not reach the chain to check'
                  }
                >
                  {ok === true ? '✓' : ok === false ? '✗' : '…'}
                </span>
                {r.vrf?.fulfillTx && (
                  <a href={txUrl(r.vrf.fulfillTx)} target="_blank" rel="noreferrer" aria-label={`proof for roll ${r.number}`}>
                    ↗
                  </a>
                )}
              </li>
            );
          })}
        </ol>
        <p className="review__note">
          each roll is one VRF draw on Arc: die 1 = word mod 6 + 1, die 2 = (word ÷ 6) mod 6 + 1. your browser reads the
          word straight from the{' '}
          <a href={addressUrl(review.vrfContracts.rounds)} target="_blank" rel="noopener noreferrer">
            AkipolyRounds contract ↗
          </a>
        </p>
      </section>
      )}

      {review.log.length > 0 && (
        <section aria-labelledby="review-log">
          <h3 id="review-log" className="review__title">
            how it ended
          </h3>
          <ol className="dd-log dd-log--review">
            {[...review.log].reverse().map((l, i) => (
              <li key={i} className="dd-log__item">
                {l}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-labelledby="review-money">
        <h3 id="review-money" className="review__title">
          your money
        </h3>
        {review.ledger.length === 0 ? (
          <p className="review__note">no transfers recorded for you in this game.</p>
        ) : (
          <table className="review__ledger">
            <thead>
              <tr>
                <th>when</th>
                <th>what</th>
                <th>amount</th>
                <th>status</th>
                <th>tx</th>
              </tr>
            </thead>
            <tbody>
              {review.ledger.map((l, i) => (
                <tr key={`${l.txHash ?? 'q'}-${i}`}>
                  <td data-label="when">{new Date(l.at).toLocaleTimeString()}</td>
                  <td data-label="what">{kindLabel[l.kind]}</td>
                  <td data-label="amount" className={`review__amt review__amt--${l.flow}`}>
                    {l.flow === 'in' ? '−' : '+'}
                    {usdc(l.amount)}
                  </td>
                  <td data-label="status">
                    <span className={`review__badge review__badge--${l.status}`}>{l.status}</span>
                  </td>
                  <td data-label="tx">
                    {l.txHash ? (
                      <a href={txUrl(l.txHash)} target="_blank" rel="noopener noreferrer">
                        {shortHash(l.txHash)} ↗
                      </a>
                    ) : (
                      'queued'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="review__note">
          all payments go to and come from the table treasury{' '}
          <a href={addressUrl(review.treasury)} target="_blank" rel="noopener noreferrer">
            {shortHash(review.treasury)} ↗
          </a>
        </p>
      </section>
    </div>
  );
}
