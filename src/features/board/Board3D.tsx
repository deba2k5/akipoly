/**
 * The Doomsday board in CSS 3D: a tilted slab with standing hero pawns,
 * stacked upgrade blocks, owner flags and real 3D dice in the middle.
 *
 * Layers inside the tilted `.dd-world` (transform-style: preserve-3d):
 *   .dd-base     the slab's thickness (edges)
 *   .dd-board    the flat, clickable tile grid (painted surface)
 *   .dd-pieces   everything that stands up: flags, blocks, dice, pawns
 * Upright things counter-rotate by the camera angle so they face the viewer.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { HEROES, LEVEL_NAMES, TILES, isOwnable } from '../../../backend/src/shared/board';
import type { GameState } from '../../../backend/src/shared/protocol';
import HeroArt from './HeroArt';
import { KIND_GLYPH, cellOf, cr, tileColor } from './layout';
import { usePawns } from './usePawns';
import { sfx } from './sfx';

const SIZES = [1.35, 1, 1, 1, 1, 1, 1, 1, 1.35];
const TOTAL = SIZES.reduce((a, b) => a + b, 0);
const mid = (k: number) => ((SIZES.slice(0, k).reduce((a, b) => a + b, 0) + SIZES[k]! / 2) / TOTAL) * 100;

/** Centre of a tile in % of the board. */
export function tileCenter(i: number): { x: number; y: number } {
  const { row, col } = cellOf(i);
  return { x: mid(col - 1), y: mid(row - 1) };
}

/** Where flags/blocks sit: towards the tile's inner edge. */
function innerSpot(i: number): { x: number; y: number } {
  const c = tileCenter(i);
  const { side } = cellOf(i);
  const k = 2.6;
  if (side === 'bottom') return { x: c.x, y: c.y - k };
  if (side === 'top') return { x: c.x, y: c.y + k };
  if (side === 'left') return { x: c.x + k, y: c.y };
  if (side === 'right') return { x: c.x - k, y: c.y };
  return c;
}

// ---------------------------------------------------------------- dice

/** Rotation that brings face `v` up (faces: 1 front, 6 back, 2 right, 5 left, 3 top, 4 bottom). */
const FACE_ROT: Record<number, [number, number]> = {
  1: [0, 0],
  6: [0, 180],
  2: [0, -90],
  5: [0, 90],
  3: [-90, 0],
  4: [90, 0],
};
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};
const FACES: [number, string][] = [
  [1, 'front'],
  [6, 'back'],
  [2, 'right'],
  [5, 'left'],
  [3, 'top'],
  [4, 'bottom'],
];

function Die3D({ value, tumbling, delay }: { value: number; tumbling: boolean; delay: number }) {
  const [rx, ry] = FACE_ROT[value] ?? [0, 0];
  return (
    <div
      className={`dd-cube ${tumbling ? 'dd-cube--tumble' : 'dd-cube--land'}`}
      style={{ ['--rx' as string]: `${rx}deg`, ['--ry' as string]: `${ry}deg`, animationDelay: `${delay}ms` } as CSSProperties}
    >
      {FACES.map(([n, face]) => (
        <span key={face} className={`dd-cube__face dd-cube__face--${face}`}>
          {Array.from({ length: 9 }, (_, i) => (
            <i key={i} className={PIPS[n]!.includes(i) ? 'on' : ''} />
          ))}
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- props

/** A block of `w`×`w` and height `h` (px) standing on the board. */
function Block({ color, h = 12, w = 11, style }: { color: string; h?: number; w?: number; style?: CSSProperties }) {
  return (
    <span
      className="dd-block"
      style={{ ...style, ['--c' as string]: color, ['--h' as string]: `${h}px`, ['--w' as string]: `${w}px` } as CSSProperties}
    >
      <i className="dd-block__top" />
      <i className="dd-block__front" />
      <i className="dd-block__right" />
      <i className="dd-block__left" />
      <i className="dd-block__back" />
    </span>
  );
}

// ---------------------------------------------------------------- board

interface Props {
  board: GameState;
  meId: string | null;
  selected: number | null;
  onSelect: (tile: number) => void;
  /** Dice to show resting on the board (null = none yet). */
  dice: [number, number] | null;
  /** The chain is still drawing: dice tumble. */
  tumbling: boolean;
  /** Changes on every new roll, so the landing animation replays. */
  rollKey: string;
  shake: boolean;
  children?: ReactNode;
}

interface Float {
  key: number;
  id: string;
  amount: number;
}

export default function Board3D({ board, meId, selected, onSelect, dice, tumbling, rollKey, shake, children }: Props) {
  const pawns = usePawns(board);
  const [flat, setFlat] = useState(false);
  const [lean, setLean] = useState({ x: 0, y: 0 });
  const sceneRef = useRef<HTMLDivElement | null>(null);

  // Floating "+₡200" over pawns whenever someone's credits change.
  const [floats, setFloats] = useState<Float[]>([]);
  const lastCash = useRef<Record<string, number> | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    const now = Object.fromEntries(board.order.map((id) => [id, board.players[id]!.cash]));
    const prev = lastCash.current;
    lastCash.current = now;
    if (!prev) return;
    const fresh: Float[] = [];
    for (const id of board.order) {
      const d = now[id]! - (prev[id] ?? now[id]!);
      if (d !== 0) fresh.push({ key: ++seq.current, id, amount: d });
    }
    if (!fresh.length) return;
    if (fresh.some((f) => f.amount > 0 && f.id === meId)) sfx.coin();
    else if (fresh.some((f) => f.amount < 0 && f.id === meId)) sfx.pay();
    setFloats((f) => [...f, ...fresh]);
    const keys = new Set(fresh.map((f) => f.key));
    window.setTimeout(() => setFloats((f) => f.filter((x) => !keys.has(x.key))), 1800);
  }, [board, meId]);

  // Dice sounds.
  const wasTumbling = useRef(tumbling);
  useEffect(() => {
    if (tumbling && !wasTumbling.current) sfx.rattle();
    if (!tumbling && wasTumbling.current && dice) sfx.land();
    wasTumbling.current = tumbling;
  }, [tumbling, dice]);

  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const r = sceneRef.current?.getBoundingClientRect();
    if (!r) return;
    setLean({ x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5 });
  };

  const tilt = flat ? 0 : 48 + lean.y * 6;
  const spin = flat ? 0 : lean.x * -8;
  const byTile = new Map<number, string[]>();
  for (const id of board.order) {
    if (board.players[id]!.bankrupt) continue;
    const p = pawns[id]?.pos ?? board.players[id]!.pos;
    byTile.set(p, [...(byTile.get(p) ?? []), id]);
  }
  const auctionTile = board.auction?.tile ?? null;

  return (
    <div
      ref={sceneRef}
      className={`dd-scene ${flat ? 'dd-scene--flat' : ''} ${shake ? 'dd-scene--shake' : ''} ${board.doomsday ? 'dd-scene--doom' : ''}`}
      onPointerMove={onMove}
      onPointerLeave={() => setLean({ x: 0, y: 0 })}
    >
      <button
        type="button"
        className="dd-scene__cam"
        onClick={() => setFlat((f) => !f)}
        aria-pressed={flat}
        title="switch camera"
      >
        {flat ? '3D view' : 'top view'}
      </button>

      <div className="dd-world" style={{ ['--tilt' as string]: `${tilt}deg`, ['--spin' as string]: `${spin}deg` } as CSSProperties}>
        <div className="dd-base" aria-hidden="true">
          <i className="dd-base__edge dd-base__edge--front" />
          <i className="dd-base__edge dd-base__edge--left" />
          <i className="dd-base__edge dd-base__edge--right" />
        </div>

        <div className="dd-board" role="grid" aria-label="Game board">
          {TILES.map((def, i) => {
            const { row, col, side } = cellOf(i);
            const t = board.tiles[i];
            const owner = t?.owner ? board.players[t.owner] : null;
            const color = tileColor(def);
            return (
              <button
                key={i}
                type="button"
                className={[
                  'dd-tile',
                  `dd-tile--${side}`,
                  `dd-tile--${def.kind}`,
                  t?.mortgaged ? 'dd-tile--mortgaged' : '',
                  t?.unstable ? 'dd-tile--unstable' : '',
                  selected === i ? 'dd-tile--selected' : '',
                  auctionTile === i ? 'dd-tile--auction' : '',
                ].join(' ')}
                style={{ gridRow: row, gridColumn: col, ...(owner ? { ['--own' as string]: HEROES[owner.hero].color } : {}) }}
                onClick={() => {
                  sfx.click();
                  onSelect(i);
                }}
                aria-label={`${def.name}${owner ? `, owned by ${owner.name}` : ''}${t?.level ? `, ${LEVEL_NAMES[t.level]}` : ''}`}
              >
                {color && <span className="dd-tile__band" style={{ background: color }} />}
                <span className="dd-tile__body">
                  {!color && KIND_GLYPH[def.kind] && (
                    <span className="dd-tile__glyph" aria-hidden="true">
                      {KIND_GLYPH[def.kind]}
                    </span>
                  )}
                  <span className="dd-tile__name">{def.name}</span>
                  {isOwnable(def) && !owner && <span className="dd-tile__price">{cr(def.price)}</span>}
                  {t?.unstable && <span className="dd-tile__warn">×2</span>}
                </span>
              </button>
            );
          })}
          <div className="dd-board__center">
            <p className="dd-emblem" aria-hidden="true">
              <span>akipoly</span>
              <b>doomsday</b>
            </p>
            {children}
          </div>
        </div>

        <div className="dd-pieces" aria-hidden="true">
          {/* owner flags + upgrade blocks */}
          {board.tiles.map((t, i) => {
            if (!t?.owner) return null;
            const owner = board.players[t.owner]!;
            const hero = HEROES[owner.hero];
            const s = innerSpot(i);
            return (
              <div key={`p${i}`} className="dd-piece" style={{ left: `${s.x}%`, top: `${s.y}%` }}>
                {t.level > 0 ? (
                  Array.from({ length: t.level }, (_, k) => (
                    <Block
                      key={k}
                      color={t.level === 4 ? '#FFF500' : hero.color}
                      h={t.level === 4 ? 22 : 10 + k * 2}
                      style={{ transform: `translate3d(${(k - (t.level - 1) / 2) * 13}px, 0, 0)` }}
                    />
                  ))
                ) : (
                  <span className="dd-flag" style={{ ['--c' as string]: hero.color, ['--ink' as string]: hero.ink } as CSSProperties}>
                    <i className="dd-flag__pole" />
                    <b className="dd-flag__cloth">{hero.tag}</b>
                  </span>
                )}
              </div>
            );
          })}

          {/* dice */}
          <div className="dd-piece dd-dice3d" style={{ left: '50%', top: '57%' }}>
            {dice || tumbling ? (
              <>
                <Die3D key={`a${rollKey}`} value={dice?.[0] ?? 1} tumbling={tumbling || !dice} delay={0} />
                <Die3D key={`b${rollKey}`} value={dice?.[1] ?? 1} tumbling={tumbling || !dice} delay={90} />
              </>
            ) : null}
          </div>

          {/* pawns */}
          {[...byTile.entries()].flatMap(([tile, ids]) =>
            ids.map((id, k) => {
              const p = board.players[id]!;
              const hero = HEROES[p.hero];
              const pawn = pawns[id];
              const c = tileCenter(tile);
              const spread = (k - (ids.length - 1) / 2) * 2.6;
              const isTurn = board.turn === id && board.phase !== 'over';
              return (
                <div
                  key={id}
                  className={`dd-pawn-spot ${isTurn ? 'dd-pawn-spot--turn' : ''}`}
                  style={{ left: `${c.x + spread}%`, top: `${c.y + (k % 2) * 1.2}%`, zIndex: Math.round(c.y * 10) }}
                >
                  <span className="dd-pawn-shadow" />
                  {isTurn && <span className="dd-pawn-ring" style={{ ['--c' as string]: hero.color } as CSSProperties} />}
                  <div className="dd-billboard">
                    <div
                      key={`${pawn?.hop ?? 0}-${pawn?.warp ?? 0}`}
                      className={`dd-pawn ${pawn?.walking ? 'dd-pawn--walk' : ''} ${pawn?.warp ? 'dd-pawn--warp' : ''} ${p.inVault ? 'dd-pawn--jailed' : ''} ${id === meId ? 'dd-pawn--me' : ''} ${isTurn && !pawn?.walking ? 'dd-pawn--idle' : ''}`}
                    >
                      <HeroArt id={p.hero} view={pawn?.view ?? 'three_quarter'} flip={pawn?.flip} />
                      <span className="dd-pawn__name" style={{ background: hero.color, color: hero.ink }}>
                        {id === meId ? 'you' : p.name}
                      </span>
                    </div>
                    {floats
                      .filter((f) => f.id === id)
                      .map((f) => (
                        <span key={f.key} className={`dd-float ${f.amount > 0 ? 'dd-float--up' : 'dd-float--down'}`}>
                          {f.amount > 0 ? '+' : '−'}
                          {cr(Math.abs(f.amount))}
                        </span>
                      ))}
                  </div>
                </div>
              );
            }),
          )}
        </div>
      </div>
    </div>
  );
}
