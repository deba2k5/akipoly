import { useState } from 'react';
import {
  armySpace,
  capacity,
  coreLevel,
  countOf,
  incomeOf,
  limitOf,
  spentOn,
  type Action,
  type GameState,
  type Player,
} from '../../../backend/src/domain/engine';
import {
  BUILDINGS,
  MAX_LEVEL,
  SELL_REFUND,
  TROOP_KINDS,
  UNITS,
  buildCost,
  type BuildingKind,
} from '../../../backend/src/shared/siege';
import { BuildingArt, TroopArt } from './art';

export type Tool = { type: 'place'; kind: BuildingKind } | { type: 'move'; id: number } | null;

interface Props {
  board: GameState;
  me: Player;
  tool: Tool;
  setTool: (t: Tool) => void;
  selected: number | null;
  setSelected: (id: number | null) => void;
  busy: boolean;
  play: (a: Action) => void;
}

const SHOP: BuildingKind[] = ['wall', 'cannon', 'lance', 'coil', 'mortar', 'flak', 'prism', 'frost', 'flame', 'aegis', 'trap', 'airmine', 'mine', 'hangar'];

export const cr = (n: number) => `₡${n.toLocaleString('en-US')}`;

function statLine(kind: BuildingKind, level: number): string {
  const def = BUILDINGS[kind];
  const l = def.levels[level - 1]!;
  const bits = def.trigger ? [] : [`${l.hp} hp`];
  if (l.damage) bits.push(`${l.damage} dmg`);
  if (l.damage && def.range) bits.push(`range ${(def.range / 1000).toFixed(0)}${def.minRange ? ` (blind < ${def.minRange / 1000})` : ''}`);
  if (def.trigger) bits.push('hidden, single use');
  if (def.splash) bits.push('splash');
  if (def.hits === 'air') bits.push('air only');
  if (def.hits === 'both' && !def.trigger) bits.push('hits air + ground');
  if (def.ramp) bits.push('ramps up on one target');
  if (def.slow) bits.push('chills troops');
  if (def.hits === 'ground' && l.damage && !def.trigger) bits.push('ground only');
  if (l.reduce) bits.push(`shields nearby −${l.reduce}% dmg`);
  if (l.income) bits.push(`+${cr(l.income)}/round`);
  if (l.capacity) bits.push(`${l.capacity} army space`);
  return bits.join(' · ');
}

export default function BuildPanel({ board, me, tool, setTool, selected, setSelected, busy, play }: Props) {
  const [tab, setTab] = useState<'base' | 'army'>('base');
  const sel = selected !== null ? me.base.find((b) => b.id === selected) ?? null : null;
  const cap = capacity(me);
  const used = armySpace(me.army);
  const readyCount = board.order.filter((id) => board.players[id]!.ready).length;
  const cl = coreLevel(me.base);

  return (
    <div className="sg-panel">
      <div className="sg-purse">
        <div>
          <span>credits</span>
          <strong key={me.credits} className="dd-pop">
            {cr(me.credits)}
          </strong>
        </div>
        <div>
          <span>next income</span>
          <strong>+{cr(incomeOf(me))}</strong>
        </div>
        <button
          type="button"
          className={`sg-purse__army ${tab === 'army' ? 'on' : ''}`}
          onClick={() => setTab('army')}
          title="Train troops"
        >
          <span>army · train ▸</span>
          <strong>
            {used}/{cap}
          </strong>
        </button>
      </div>

      <div className="sg-tabs sg-tabs--main" role="tablist" aria-label="Build or train">
        <button type="button" role="tab" aria-selected={tab === 'base'} className={tab === 'base' ? 'on' : ''} onClick={() => setTab('base')}>
          <span aria-hidden="true">⌂</span> build base
        </button>
        <button type="button" role="tab" aria-selected={tab === 'army'} className={tab === 'army' ? 'on' : ''} onClick={() => setTab('army')}>
          <span aria-hidden="true">⚔</span> train troops <b className="sg-tabs__badge">{used}/{cap}</b>
        </button>
      </div>

      {tab === 'base' && (
        <>
          {sel ? (
            <div className="sg-inspect" style={{ ['--c' as string]: BUILDINGS[sel.kind].color }}>
              <div className="sg-inspect__head">
                <span className="sg-inspect__icon"><BuildingArt kind={sel.kind} level={sel.level} icon /></span>
                <div>
                  <strong>{BUILDINGS[sel.kind].name}</strong>
                  <small>
                    level {sel.level}/{MAX_LEVEL}
                  </small>
                </div>
                <button type="button" className="sg-x" onClick={() => setSelected(null)} aria-label="Close">
                  ✕
                </button>
              </div>
              <p className="sg-inspect__stats">{statLine(sel.kind, sel.level)}</p>
              {sel.level < MAX_LEVEL && (
                <p className="sg-inspect__next">next: {statLine(sel.kind, sel.level + 1)}</p>
              )}
              <div className="sg-inspect__actions">
                {sel.level < MAX_LEVEL &&
                  (() => {
                    const cost = buildCost(sel.kind, sel.level + 1, me.hero);
                    const gated = sel.kind !== 'core' && sel.level + 1 > cl;
                    return (
                      <button
                        type="button"
                        className="dd-btn dd-btn--go"
                        disabled={busy || gated || me.credits < cost}
                        onClick={() => play({ t: 'upgrade', id: sel.id })}
                        title={gated ? 'upgrade your Omega Core first' : undefined}
                      >
                        {gated ? `needs core lv ${sel.level + 1}` : `upgrade ${cr(cost)}`}
                      </button>
                    );
                  })()}
                <button
                  type="button"
                  className={`dd-btn ${tool?.type === 'move' ? 'dd-btn--power' : ''}`}
                  disabled={busy}
                  onClick={() => setTool(tool?.type === 'move' ? null : { type: 'move', id: sel.id })}
                >
                  {tool?.type === 'move' ? 'pick a new spot…' : 'move'}
                </button>
                {sel.kind !== 'core' && (
                  <button
                    type="button"
                    className="dd-btn dd-btn--ghost"
                    disabled={busy}
                    onClick={() => {
                      play({ t: 'sell', id: sel.id });
                      setSelected(null);
                    }}
                  >
                    sell +{cr(Math.floor(spentOn(sel, me.hero) * SELL_REFUND))}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p className="sg-hint">
              {tool?.type === 'place'
                ? `tap an empty tile to place a ${BUILDINGS[tool.kind].name}.`
                : 'pick something to build, or tap a building on your base to upgrade, move or sell it.'}
            </p>
          )}

          <ul className="sg-shop">
            {SHOP.map((kind) => {
              const def = BUILDINGS[kind];
              const cost = buildCost(kind, 1, me.hero);
              const n = countOf(me.base, kind);
              const lim = limitOf(me.base, kind);
              const full = n >= lim;
              const on = tool?.type === 'place' && tool.kind === kind;
              return (
                <li key={kind}>
                  <button
                    type="button"
                    className={`sg-item ${on ? 'sg-item--on' : ''}`}
                    style={{ ['--c' as string]: def.color }}
                    disabled={busy || full || me.credits < cost}
                    onClick={() => {
                      setSelected(null);
                      setTool(on ? null : { type: 'place', kind });
                    }}
                    title={def.blurb}
                  >
                    <span className="sg-item__icon"><BuildingArt kind={kind} level={1} icon /></span>
                    <span className="sg-item__name">{def.name}</span>
                    <span className="sg-item__cost">{cr(cost)}</span>
                    {lim === 0 ? (
                      <span className="sg-item__lock">🔒 core lv {BUILDINGS[kind].limit.findIndex((x) => x > 0) + 1}</span>
                    ) : (
                      <span className="sg-item__count">
                        {n}/{lim}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="sg-trainbar" onClick={() => setTab('army')}>
            <span className="sg-trainbar__icon" aria-hidden="true">⚔</span>
            <span className="sg-trainbar__text">
              <strong>train your army</strong>
              <small>
                {cap === 0 ? 'build a Hangar to house troops' : `${used}/${cap} army space used · ${cap - used} free`}
              </small>
            </span>
            <span className="sg-trainbar__go" aria-hidden="true">▸</span>
          </button>
          <p className="sg-fine">Omega Core level {cl} sets how many of each you can build and how far they upgrade. If your core falls in a raid, you lose the duel — wall it in.</p>
        </>
      )}

      {tab === 'army' && cap === 0 && (
        <div className="sg-warn sg-warn--act">
          <p>Your army lives in Hangars. Build one to train troops.</p>
          <button
            type="button"
            className="dd-btn dd-btn--go dd-btn--sm"
            disabled={busy || me.credits < buildCost('hangar', 1, me.hero)}
            onClick={() => {
              setSelected(null);
              setTool({ type: 'place', kind: 'hangar' });
              setTab('base');
            }}
          >
            build a hangar · {cr(buildCost('hangar', 1, me.hero))}
          </button>
        </div>
      )}
      {tab === 'army' && cap > 0 && (
        <p className="sg-hint sg-army__hint">
          Tap <b>+1</b> or <b>+5</b> to train. Troops stay in your Hangars until you drop them in the raid. {cap - used} space free.
        </p>
      )}
      {tab === 'army' && (
        <ul className="sg-army">
          {TROOP_KINDS.map((k) => {
            const def = UNITS[k];
            const room = Math.floor((cap - used) / def.space);
            return (
              <li key={k} className="sg-troop-row">
                <span className="sg-chip"><TroopArt kind={k} /></span>
                <div className="sg-troop-row__info">
                  <strong>
                    {def.name} <em>×{me.army[k]}</em>
                  </strong>
                  <small>
                    {cr(def.cost)} · {def.space} space · {def.blurb}
                  </small>
                </div>
                <div className="sg-troop-row__btns">
                  <button
                    type="button"
                    className="dd-btn dd-btn--sm dd-btn--ghost"
                    disabled={busy || me.army[k] === 0}
                    onClick={() => play({ t: 'untrain', unit: k, n: 1 })}
                    aria-label={`Untrain one ${def.name}`}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="dd-btn dd-btn--sm"
                    disabled={busy || room < 1 || me.credits < def.cost}
                    onClick={() => play({ t: 'train', unit: k, n: 1 })}
                    aria-label={`Train one ${def.name}`}
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    className="dd-btn dd-btn--sm"
                    disabled={busy || room < 5 || me.credits < def.cost * 5}
                    onClick={() => play({ t: 'train', unit: k, n: 5 })}
                    aria-label={`Train five ${def.name}s`}
                  >
                    +5
                  </button>
                </div>
              </li>
            );
          })}
          <li className="sg-fine">Your hero joins every raid for free. Troops you drop are spent; the rest stay home.</li>
        </ul>
      )}

      <button
        type="button"
        className={`dd-btn dd-btn--xl ${me.ready ? 'dd-btn--ghost' : 'dd-btn--go'} sg-ready`}
        disabled={busy}
        onClick={() => play({ t: 'ready', ready: !me.ready })}
      >
        {me.ready ? `ready ✓ — waiting (${readyCount}/${board.order.length})` : 'ready for battle ⚔'}
      </button>
    </div>
  );
}
