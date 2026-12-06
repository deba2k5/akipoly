import { useState } from 'react';
import { SET_TILES, SETS, TILES } from '../../../backend/src/shared/board';
import type { Action, GameState } from '../../../backend/src/shared/protocol';
import { cr } from './layout';

interface Props {
  board: GameState;
  meId: string;
  withId: string;
  busy: boolean;
  play: (a: Action) => Promise<boolean>;
  onClose: () => void;
}

/** Tiles a player could hand over: owned, and no upgrades anywhere in their set. */
function tradable(board: GameState, owner: string): number[] {
  return board.tiles.flatMap((t, i) => {
    if (!t || t.owner !== owner) return [];
    const def = TILES[i]!;
    if (def.kind === 'property' && SET_TILES[def.set].some((k) => board.tiles[k]!.level > 0)) return [];
    return [i];
  });
}

function Side({
  title,
  board,
  owner,
  picked,
  setPicked,
  cash,
  setCash,
  passes,
  setPasses,
}: {
  title: string;
  board: GameState;
  owner: string;
  picked: Set<number>;
  setPicked: (s: Set<number>) => void;
  cash: number;
  setCash: (n: number) => void;
  passes: number;
  setPasses: (n: number) => void;
}) {
  const p = board.players[owner]!;
  const tiles = tradable(board, owner);
  return (
    <fieldset className="dd-trade__side">
      <legend>{title}</legend>
      <label className="dd-trade__cash">
        credits (max {cr(p.cash)})
        <input
          type="number"
          min={0}
          max={p.cash}
          step={10}
          value={cash}
          onChange={(e) => setCash(Math.max(0, Math.min(p.cash, Math.floor(Number(e.target.value) || 0))))}
        />
      </label>
      {p.vaultPasses > 0 && (
        <label className="dd-trade__cash">
          vault passes (max {p.vaultPasses})
          <input
            type="number"
            min={0}
            max={p.vaultPasses}
            value={passes}
            onChange={(e) => setPasses(Math.max(0, Math.min(p.vaultPasses, Math.floor(Number(e.target.value) || 0))))}
          />
        </label>
      )}
      <ul className="dd-trade__tiles">
        {tiles.length === 0 && <li className="dd-panel__hint">no tradable tiles</li>}
        {tiles.map((i) => {
          const def = TILES[i]!;
          const on = picked.has(i);
          return (
            <li key={i}>
              <label className={`dd-chip ${on ? 'dd-chip--on' : ''}`}>
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => {
                    const next = new Set(picked);
                    if (on) next.delete(i);
                    else next.add(i);
                    setPicked(next);
                  }}
                />
                {def.kind === 'property' && <i style={{ background: SETS[def.set].color }} />}
                {def.name}
                {board.tiles[i]!.mortgaged && ' (mortgaged)'}
              </label>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}

export default function TradeModal({ board, meId, withId, busy, play, onClose }: Props) {
  const [give, setGive] = useState<Set<number>>(new Set());
  const [get, setGet] = useState<Set<number>>(new Set());
  const [giveCash, setGiveCash] = useState(0);
  const [getCash, setGetCash] = useState(0);
  const [givePasses, setGivePasses] = useState(0);
  const [getPasses, setGetPasses] = useState(0);
  const them = board.players[withId]!;
  const empty = give.size + get.size + giveCash + getCash + givePasses + getPasses === 0;

  const send = async () => {
    const ok = await play({
      t: 'offer',
      to: withId,
      give: { cash: giveCash, tiles: [...give], passes: givePasses },
      get: { cash: getCash, tiles: [...get], passes: getPasses },
    });
    if (ok) onClose();
  };

  return (
    <div className="dd-sheet" role="dialog" aria-label={`Trade with ${them.name}`}>
      <div className="dd-sheet__card dd-trade">
        <header className="dd-sheet__head dd-sheet__head--trade">
          <h3>trade with {them.name}</h3>
          <button type="button" className="dd-sheet__close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="dd-trade__cols">
          <Side
            title="you give"
            board={board}
            owner={meId}
            picked={give}
            setPicked={setGive}
            cash={giveCash}
            setCash={setGiveCash}
            passes={givePasses}
            setPasses={setGivePasses}
          />
          <Side
            title={`you get from ${them.name}`}
            board={board}
            owner={withId}
            picked={get}
            setPicked={setGet}
            cash={getCash}
            setCash={setGetCash}
            passes={getPasses}
            setPasses={setGetPasses}
          />
        </div>
        <p className="dd-panel__hint">tiles with upgrades in their set can't be traded — sell the upgrades first.</p>
        <div className="dd-row">
          <button type="button" className="dd-btn dd-btn--go" disabled={busy || empty} onClick={() => void send()}>
            send offer
          </button>
          <button type="button" className="dd-btn dd-btn--ghost" onClick={onClose}>
            cancel
          </button>
        </div>
      </div>
    </div>
  );
}
