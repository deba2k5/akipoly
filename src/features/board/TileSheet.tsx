import {
  HEROES,
  LAB_MULT,
  LEVEL_NAMES,
  SETS,
  TILES,
  TRAVEL_RENT,
  isOwnable,
} from '../../../backend/src/shared/board';
import {
  buildCost,
  canBuild,
  canMortgage,
  mortgageValue,
  rentFor,
  unmortgageCost,
} from '../../../backend/src/domain/engine';
import type { Action, GameState } from '../../../backend/src/shared/protocol';
import { cr } from './layout';

interface Props {
  board: GameState;
  tile: number;
  meId: string | null;
  busy: boolean;
  play: (a: Action) => void;
  onClose: () => void;
}

const ABOUT: Record<string, string> = {
  start: 'Pass or land here to collect ₡200 from the Vanguard.',
  vault: "Baron Dread's prison. Just visiting unless you were sent here.",
  rift: 'Every tax, fine and bail falls into the Rift. Land here to take it all.',
  throne: "Kneel before Baron Dread — go straight to the Vault.",
  card: 'Draw a card. The card is picked by the same on-chain VRF word as your dice.',
};

/** Details of one tile, and the owner's management buttons. */
export default function TileSheet({ board, tile, meId, busy, play, onClose }: Props) {
  const def = TILES[tile]!;
  const t = board.tiles[tile];
  const owner = t?.owner ? board.players[t.owner] : null;
  const mineTile = !!meId && t?.owner === meId && board.phase !== 'over';

  return (
    <div className="dd-sheet" role="dialog" aria-label={def.name}>
      <div className="dd-sheet__card">
        <header
          className="dd-sheet__head"
          style={def.kind === 'property' ? { background: SETS[def.set].color } : undefined}
        >
          {def.kind === 'property' && <p className="dd-sheet__set">{SETS[def.set].name}</p>}
          <h3>{def.name}</h3>
          <button type="button" className="dd-sheet__close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>

        <div className="dd-sheet__body">
          {!isOwnable(def) && (
            <p>
              {def.kind === 'tax'
                ? def.tax === 'flat'
                  ? `Pay ₡${def.amount} into the Rift.`
                  : `Pay ${def.amount}% of your cash into the Rift.`
                : ABOUT[def.kind]}
              {def.kind === 'rift' && board.rift > 0 && <strong> Right now: {cr(board.rift)}.</strong>}
            </p>
          )}

          {isOwnable(def) && (
            <>
              <p className="dd-sheet__meta">
                price {cr(def.price)} · mortgage {cr(mortgageValue(tile))}
                {def.kind === 'property' && ` · upgrade ${cr(meId ? buildCost(board, meId, tile) : def.buildCost)}`}
              </p>
              {def.kind === 'property' && (
                <table className="dd-rent">
                  <tbody>
                    {def.rent.map((r, lvl) => (
                      <tr key={lvl} className={t?.level === lvl ? 'on' : ''}>
                        <th>{lvl === 0 ? 'base (×2 with full set)' : LEVEL_NAMES[lvl]}</th>
                        <td>{cr(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {def.kind === 'travel' && (
                <p>
                  rent by transits owned: {TRAVEL_RENT.map((r) => cr(r)).join(' / ')}. owners may jump between their transits
                  for ₡50.
                </p>
              )}
              {def.kind === 'lab' && (
                <p>
                  rent = dice × {LAB_MULT.one}, or × {LAB_MULT.both} if both labs have one owner.
                </p>
              )}
              <p className="dd-sheet__owner">
                {owner ? (
                  <>
                    owner: <strong>{owner.name}</strong> ({HEROES[owner.hero].name})
                    {t!.mortgaged ? ' · mortgaged' : ` · rent now ${cr(rentFor(board, tile, 7))}${def.kind === 'lab' ? ' on a 7' : ''}`}
                  </>
                ) : (
                  'unowned'
                )}
                {t?.unstable && <span className="dd-sheet__warn"> · torn by an Incursion: rent ×2</span>}
                {board.doomsday && <span className="dd-sheet__warn"> · Doomsday: rent ×3</span>}
              </p>
            </>
          )}

          {mineTile && t && (
            <div className="dd-row">
              {def.kind === 'property' && (
                <>
                  <button
                    type="button"
                    className="dd-btn dd-btn--go"
                    disabled={busy || !!canBuild(board, meId!, tile)}
                    title={canBuild(board, meId!, tile) ?? ''}
                    onClick={() => play({ t: 'build', tile })}
                  >
                    upgrade ({cr(buildCost(board, meId!, tile))})
                  </button>
                  <button type="button" className="dd-btn" disabled={busy || t.level === 0} onClick={() => play({ t: 'sell', tile })}>
                    sell upgrade
                  </button>
                </>
              )}
              {!t.mortgaged ? (
                <button
                  type="button"
                  className="dd-btn"
                  disabled={busy || !!canMortgage(board, meId!, tile)}
                  title={canMortgage(board, meId!, tile) ?? ''}
                  onClick={() => play({ t: 'mortgage', tile })}
                >
                  mortgage +{cr(mortgageValue(tile))}
                </button>
              ) : (
                <button
                  type="button"
                  className="dd-btn"
                  disabled={busy || board.players[meId!]!.cash < unmortgageCost(tile)}
                  onClick={() => play({ t: 'unmortgage', tile })}
                >
                  unmortgage −{cr(unmortgageCost(tile))}
                </button>
              )}
            </div>
          )}
          {mineTile && def.kind === 'property' && canBuild(board, meId!, tile) && (
            <p className="dd-panel__hint">{canBuild(board, meId!, tile)}</p>
          )}
        </div>
      </div>
    </div>
  );
}
