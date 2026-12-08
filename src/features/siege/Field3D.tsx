import { memo, useRef } from 'react';
import type { SimBuilding, SimUnit } from '../../../backend/src/domain/battle';
import type { Building } from '../../../backend/src/domain/engine';
import {
  BUILDINGS,
  GRID,
  HEROES,
  UNITS,
  UNIT,
  inDropZone,
  type BuildingKind,
  type HeroId,
} from '../../../backend/src/shared/siege';
import type { RaidFrame } from './useRaid';
import HeroArt from './HeroArt';

/** Box height of each building, in tiles. */
const HEIGHT: Record<BuildingKind, number> = {
  core: 1.25,
  mine: 0.6,
  cannon: 0.75,
  coil: 1.05,
  lance: 1.2,
  wall: 0.5,
  hangar: 0.7,
};

const SHOT_COLOR: Record<string, string> = {
  cannon: '#FF6B4A',
  coil: '#4FC3D9',
  lance: '#FFF500',
  unit: '#FFFDF2',
};

export interface Ghost {
  kind: BuildingKind;
  x: number;
  y: number;
  ok: boolean;
}

type FieldBuilding = Building & Partial<Pick<SimBuilding, 'hp' | 'maxHp' | 'alive' | 'fellAt'>>;

interface Props {
  size: 'lg' | 'sm';
  buildings: FieldBuilding[];
  mode: 'edit' | 'raid' | 'watch';
  frame?: RaidFrame | null;
  /** Shown standing by the core in edit mode, and as the raiding hero. */
  ownerHero?: HeroId | null;
  attackerHero?: HeroId | null;
  ghost?: Ghost | null;
  selectedId?: number | null;
  /** Drop ring is armed (a troop is picked). */
  armed?: boolean;
  onTile?: (x: number, y: number) => void;
  onHover?: (tile: { x: number; y: number } | null) => void;
  onBuilding?: (id: number) => void;
  label?: string;
}

function Box({ b, selected, tick, onClick }: { b: FieldBuilding; selected: boolean; tick: number; onClick?: () => void }) {
  const def = BUILDINGS[b.kind];
  const down = b.alive === false;
  const fresh = down && b.fellAt != null && tick - b.fellAt < 12;
  const hurt = !down && b.hp !== undefined && b.maxHp !== undefined && b.hp < b.maxHp;
  const style = {
    left: `calc(var(--t) * ${b.x})`,
    top: `calc(var(--t) * ${b.y})`,
    ['--w' as string]: `calc(var(--t) * ${def.size})`,
    ['--h' as string]: `calc(var(--t) * ${down ? 0.08 : HEIGHT[b.kind]})`,
    ['--c' as string]: def.color,
  };
  return (
    <div
      className={`sg-box sg-box--${b.kind} ${down ? 'sg-box--down' : ''} ${fresh ? 'sg-box--boom' : ''} ${selected ? 'sg-box--sel' : ''} ${
        onClick ? 'sg-box--click' : ''
      }`}
      style={style}
      onClick={onClick}
      title={`${def.name} · level ${b.level}`}
    >
      <i className="sg-box__s" />
      <i className="sg-box__e" />
      <i className="sg-box__top">
        {!down && (
          <>
            <b>{def.icon}</b>
            <span className="sg-pips">
              {Array.from({ length: b.level }, (_, i) => (
                <em key={i} />
              ))}
            </span>
          </>
        )}
      </i>
      {hurt && (
        <span className="sg-bb sg-hp-anchor" style={{ left: `calc(var(--w) / 2)`, top: `calc(var(--w) / 2)` }}>
          <span className="sg-hp" style={{ bottom: `calc(var(--h) + 8px)` }}>
            <i style={{ width: `${(100 * b.hp!) / b.maxHp!}%` }} />
          </span>
        </span>
      )}
      {fresh && <span className="sg-bb sg-boom-anchor" style={{ left: `calc(var(--w) / 2)`, top: `calc(var(--w) / 2)` }}><span className="sg-boom" /></span>}
    </div>
  );
}

function Unit({ u, hero }: { u: SimUnit; hero: HeroId | null }) {
  const def = UNITS[u.kind];
  const style = {
    left: `calc(var(--t) * ${u.x / UNIT})`,
    top: `calc(var(--t) * ${u.y / UNIT})`,
  };
  if (!u.alive) {
    return (
      <div className="sg-unit sg-unit--dead" style={style}>
        <span className="sg-bb">
          <span className="sg-ghost">✝</span>
        </span>
      </div>
    );
  }
  return (
    <div className={`sg-unit sg-unit--${u.kind}`} style={style}>
      <i className="sg-unit__shadow" />
      <span className="sg-bb">
        {u.kind === 'hero' && hero ? (
          <span className={`sg-herofig ${u.hit ? 'sg-swing' : ''}`}>
            <HeroArt id={hero} view="side" flip={u.facingLeft} className="sg-herofig__art" />
          </span>
        ) : (
          <span className={`sg-troop ${u.hit ? 'sg-swing' : ''}`} title={def.name}>
            {def.icon}
          </span>
        )}
        {u.hp < u.maxHp && (
          <span className="sg-hp sg-hp--unit">
            <i style={{ width: `${(100 * u.hp) / u.maxHp}%` }} />
          </span>
        )}
      </span>
    </div>
  );
}

const TILES = (() => {
  const out: { x: number; y: number; ring: boolean }[] = [];
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) out.push({ x, y, ring: inDropZone(x, y) });
  return out;
})();

/** The 16×16 tile grid. Memoised and event-delegated: it only re-renders when the drop ring arms. */
const Ground = memo(function Ground({
  armed,
  clickable,
  hoverable,
  tileRef,
  hoverRef,
}: {
  armed: boolean;
  clickable: boolean;
  hoverable: boolean;
  tileRef: { current: Props['onTile'] };
  hoverRef: { current: Props['onHover'] };
}) {
  const at = (e: { target: EventTarget }) => {
    const el = e.target as HTMLElement;
    if (!el.dataset || el.dataset.x === undefined) return null;
    return { x: Number(el.dataset.x), y: Number(el.dataset.y) };
  };
  return (
    <div
      className="sg-ground"
      onClick={clickable ? (e) => { const t = at(e); if (t) tileRef.current?.(t.x, t.y); } : undefined}
      onMouseOver={hoverable ? (e) => { const t = at(e); if (t) hoverRef.current?.(t); } : undefined}
      onMouseLeave={hoverable ? () => hoverRef.current?.(null) : undefined}
    >
      {TILES.map((t) => (
        <i
          key={`${t.x},${t.y}`}
          data-x={t.x}
          data-y={t.y}
          className={`sg-tile ${t.ring ? 'sg-tile--ring' : (t.x + t.y) % 2 ? 'sg-tile--a' : 'sg-tile--b'} ${
            armed && t.ring ? 'sg-tile--armed' : ''
          }`}
          style={{ left: `calc(var(--t) * ${t.x})`, top: `calc(var(--t) * ${t.y})` }}
        />
      ))}
    </div>
  );
});

function Field3D({
  size,
  buildings,
  mode,
  frame,
  ownerHero,
  attackerHero,
  ghost,
  selectedId,
  armed,
  onTile,
  onHover,
  onBuilding,
  label,
}: Props) {
  const tileRef = useRef(onTile);
  tileRef.current = onTile;
  const hoverRef = useRef(onHover);
  hoverRef.current = onHover;
  const tick = frame?.sim.tick ?? 0;
  const live = frame?.sim.buildings ?? buildings;
  const core = buildings.find((b) => b.kind === 'core');
  const ghostDef = ghost ? BUILDINGS[ghost.kind] : null;

  return (
    <div className={`sg-scene sg-scene--${size} sg-scene--${mode}`} aria-label={label}>
      <div className="sg-world">
        <div className="sg-slab" aria-hidden="true">
          <i className="sg-slab__s" />
          <i className="sg-slab__e" />
        </div>
        <Ground armed={!!armed} clickable={!!onTile} hoverable={!!onHover} tileRef={tileRef} hoverRef={hoverRef} />

        {ghost && ghostDef && (
          <div
            className={`sg-ghostprint ${ghost.ok ? 'sg-ghostprint--ok' : 'sg-ghostprint--bad'}`}
            style={{
              left: `calc(var(--t) * ${ghost.x})`,
              top: `calc(var(--t) * ${ghost.y})`,
              width: `calc(var(--t) * ${ghostDef.size})`,
              height: `calc(var(--t) * ${ghostDef.size})`,
            }}
          >
            {ghostDef.icon}
          </div>
        )}

        {frame && frame.shots.length > 0 && (
          <svg className="sg-shots" viewBox={`0 0 ${GRID * UNIT} ${GRID * UNIT}`} aria-hidden="true">
            {frame.shots.map((s) => (
              <g key={s.key} className={`sg-shot sg-shot--${s.by}`}>
                <line x1={s.fromX} y1={s.fromY} x2={s.toX} y2={s.toY} stroke={SHOT_COLOR[s.by] ?? '#fff'} />
                {s.splash > 0 && <circle cx={s.toX} cy={s.toY} r={s.splash} fill={SHOT_COLOR[s.by] ?? '#fff'} />}
              </g>
            ))}
          </svg>
        )}

        <div className="sg-things">
          {live.map((b) => (
            <Box
              key={b.id}
              b={b as FieldBuilding}
              tick={tick}
              selected={selectedId === b.id}
              onClick={onBuilding && mode === 'edit' ? () => onBuilding(b.id) : undefined}
            />
          ))}
          {mode === 'edit' && ownerHero && core && (
            <div className="sg-unit sg-unit--guard" style={{ left: `calc(var(--t) * ${core.x + 2.4})`, top: `calc(var(--t) * ${core.y + 2.2})` }}>
              <i className="sg-unit__shadow" />
              <span className="sg-bb">
                <span className="sg-herofig sg-herofig--idle">
                  <HeroArt id={ownerHero} view="front" className="sg-herofig__art" />
                </span>
              </span>
            </div>
          )}
          {frame?.sim.units.map((u) =>
            u.alive || (u.diedAt !== null && tick - u.diedAt < 8) ? <Unit key={u.id} u={u} hero={attackerHero ?? null} /> : null,
          )}
        </div>
      </div>
      {mode !== 'edit' && attackerHero && (
        <span className="sg-scene__tag" style={{ background: HEROES[attackerHero].color, color: HEROES[attackerHero].ink }}>
          {label}
        </span>
      )}
    </div>
  );
}

export default memo(Field3D);
