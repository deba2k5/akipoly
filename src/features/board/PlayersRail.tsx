import { HEROES, SETS, TILES } from '../../../backend/src/shared/board';
import { netWorth } from '../../../backend/src/domain/engine';
import type { Action, GameState, Offer, RollView } from '../../../backend/src/shared/protocol';
import { addressUrl, txUrl } from '../../lib/arc';
import { cr } from './layout';
import HeroArt from './HeroArt';

interface Props {
  board: GameState;
  roll: RollView | null;
  meId: string | null;
  busy: boolean;
  gameId: string;
  roundsContract: string | null;
  play: (a: Action) => void;
  onTrade: (withId: string) => void;
}

const shortHash = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`;

function describe(side: Offer["give"]): string {
  const parts = [
    ...side.tiles.map((i) => TILES[i]!.name),
    side.cash ? cr(side.cash) : '',
    side.passes ? `${side.passes} vault pass${side.passes > 1 ? 'es' : ''}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : 'nothing';
}

export default function PlayersRail({ board, roll, meId, busy, gameId, roundsContract, play, onTrade }: Props) {
  const ranked = [...board.order].sort((a, b) => {
    const pa = board.players[a]!;
    const pb = board.players[b]!;
    if (pa.bankrupt !== pb.bankrupt) return pa.bankrupt ? 1 : -1;
    return netWorth(board, b) - netWorth(board, a);
  });
  const myOffers = meId ? board.offers.filter((o) => o.to === meId || o.from === meId) : [];
  const canTrade = !!meId && board.phase !== 'over' && !board.players[meId]?.bankrupt;

  return (
    <aside className="dd-rail">
      <section className="dd-card">
        <h3 className="dd-card__title">heroes</h3>
        <ul className="dd-players">
          {ranked.map((id) => {
            const p = board.players[id]!;
            const h = HEROES[p.hero];
            const owned = board.tiles.flatMap((t, i) => (t?.owner === id ? [i] : []));
            return (
              <li
                key={id}
                className={`dd-player ${board.turn === id && board.phase !== 'over' ? 'dd-player--turn' : ''} ${p.bankrupt ? 'dd-player--out' : ''} ${id === meId ? 'dd-player--me' : ''}`}
              >
                <span className="dd-portrait" style={{ background: h.color }} aria-hidden="true">
                  <HeroArt id={p.hero} view="front" />
                </span>
                <span className="dd-player__main">
                  <strong>
                    {p.name}
                    {id === meId && ' (you)'}
                    {board.winners?.includes(id) && ' 👑'}
                  </strong>
                  <small>
                    {h.name}
                    {p.inVault && ' · in the Vault'}
                    {p.vaultPasses > 0 && ` · ${p.vaultPasses} pass`}
                    {h.uses > 0 && !p.bankrupt && ` · power ${p.powerLeft}/${h.uses}`}
                  </small>
                  <span className="dd-player__swatches" aria-label={`${owned.length} tiles`}>
                    {owned.map((i) => {
                      const def = TILES[i]!;
                      return (
                        <i
                          key={i}
                          title={def.name}
                          className={board.tiles[i]!.mortgaged ? 'mortgaged' : ''}
                          style={{ background: def.kind === 'property' ? SETS[def.set].color : '#FFFDF2' }}
                        />
                      );
                    })}
                  </span>
                </span>
                <span className="dd-player__money">
                  {p.bankrupt ? (
                    <b>out · #{p.placement}</b>
                  ) : (
                    <>
                      <b>{cr(p.cash)}</b>
                      <small>worth {cr(netWorth(board, id))}</small>
                    </>
                  )}
                </span>
                {canTrade && id !== meId && !p.bankrupt && (
                  <button type="button" className="dd-btn dd-btn--ghost dd-btn--sm" onClick={() => onTrade(id)}>
                    trade
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {meId && board.players[meId] && (
          <p className="dd-panel__hint">
            your power — {HEROES[board.players[meId]!.hero].power}
          </p>
        )}
      </section>

      {myOffers.length > 0 && (
        <section className="dd-card">
          <h3 className="dd-card__title">trade offers</h3>
          <ul className="dd-offers">
            {myOffers.map((o) => {
              const incoming = o.to === meId;
              return (
                <li key={o.id} className={`dd-offer ${incoming ? 'dd-offer--in' : ''}`}>
                  <p>
                    {incoming ? (
                      <>
                        <strong>{board.players[o.from]!.name}</strong> gives {describe(o.give)} — wants{' '}
                        {describe(o.get)}
                      </>
                    ) : (
                      <>
                        to <strong>{board.players[o.to]!.name}</strong>: you give {describe(o.give)} for{' '}
                        {describe(o.get)}
                      </>
                    )}
                  </p>
                  <div className="dd-row">
                    {incoming ? (
                      <>
                        <button type="button" className="dd-btn dd-btn--go dd-btn--sm" disabled={busy} onClick={() => play({ t: 'acceptOffer', id: o.id })}>
                          accept
                        </button>
                        <button type="button" className="dd-btn dd-btn--sm" disabled={busy} onClick={() => play({ t: 'declineOffer', id: o.id })}>
                          decline
                        </button>
                      </>
                    ) : (
                      <button type="button" className="dd-btn dd-btn--sm" disabled={busy} onClick={() => play({ t: 'cancelOffer', id: o.id })}>
                        withdraw
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="dd-card">
        <h3 className="dd-card__title">battle log</h3>
        <ol className="dd-log">
          {[...board.log].reverse().slice(0, 14).map((l) => (
            <li key={l.n} className={`dd-log__item dd-log__item--${l.kind}`}>
              {l.text}
            </li>
          ))}
        </ol>
      </section>

      {roll && (
        <details className="dd-card game__fair">
          <summary>provably fair dice</summary>
          {roll.phase === 'drawing' && <p>roll #{roll.number}: requested on Arc, waiting for the VRF proof…</p>}
          {roll.vrf && (
            <>
              <p>
                roll #{roll.number} request:{' '}
                <a href={txUrl(roll.vrf.requestTx)} target="_blank" rel="noreferrer">
                  <code>{shortHash(roll.vrf.requestTx)}</code>
                </a>
                {roll.vrf.fulfillTx && (
                  <>
                    {' '}
                    · proof verified on-chain:{' '}
                    <a href={txUrl(roll.vrf.fulfillTx)} target="_blank" rel="noreferrer">
                      <code>{shortHash(roll.vrf.fulfillTx)}</code>
                    </a>
                  </>
                )}
              </p>
              <p>
                random word: <code>{roll.vrf.randomWord}</code>
              </p>
            </>
          )}
          <p>
            die 1 = word mod 6 + 1 · die 2 = (word ÷ 6) mod 6 + 1. cards and Dread's strikes use higher bits of the same
            word. drawn by the{' '}
            {roundsContract ? (
              <a href={addressUrl(roundsContract)} target="_blank" rel="noreferrer">
                AkipolyRounds contract
              </a>
            ) : (
              'AkipolyRounds contract'
            )}{' '}
            · game {gameId}
          </p>
        </details>
      )}
    </aside>
  );
}
