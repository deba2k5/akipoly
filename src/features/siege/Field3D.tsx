import { memo, useRef } from 'react';
import type { Shot, SimBuilding, SimUnit } from '../../../backend/src/domain/battle';
import type { Building } from '../../../backend/src/domain/engine';
import { BUILDINGS, GRID, HEROES, UNIT, inDropZone, type BuildingKind, type HeroId } from '../../../backend/src/shared/siege';
import type { RaidFrame } from './useRaid';
import HeroArt from './HeroArt';
import { ART_TOP, BuildingArt, DEFAULT_AIM, MUZZLE, TroopArt } from './art';

/*
 * The field has two layers that line up exactly:
 *  - .sg-world: the ground, a CSS-3D isometric slab (rotateX 60°, rotateZ 45°);
 *  - .sg-sprites: a flat layer the size of the slab's projection, where buildings,
 *    units and shots are placed by projecting tile coordinates, sorted by depth.
 * A point (x, y) in milli-tiles lands at left = 50% + (x − y)/320 %, top = (x + y)/320 %.
 */

/** Art is drawn a bit larger than its footprint so small buildings read at a glance. */
const ART_SCALE: Record<BuildingKind, number> = { core: 1.12, mine: 1.4, cannon: 1.4, coil: 1.35, lance: 1.35, wall: 1, hangar: 1.4 };

const SPAN = GRID * UNIT * 2; // 32000: projected width in shot-space units

const left = (x: number, y: number) => `${50 + ((x - y) / SPAN) * 100}%`;
const top = (x: number, y: number) => `${((x + y) / SPAN) * 100}%`;
const depth = (x: number, y: number) => Math.round((x + y) / 10);

/** Shot-space projection: viewBox "0 0 32000 16000". */
const proj = (x: number, y: number): [number, number] => [x - y + GRID * UNIT, (x + y) / 2];

export interface Ghost {
  kind: BuildingKind;
  x: number;
  y: number;
  ok: boolean;
}

type FieldBuilding = Building & Partial<Pick<SimBuilding, 'hp' | 'maxHp' | 'alive' | 'fellAt' | 'target' | 'cooldown'>>;

interface Props {
  size: 'lg' | 'sm';
  buildings: FieldBuilding[];
  mode: 'edit' | 'raid' | 'watch';
  frame?: RaidFrame | null;
  /** Shown standing by the core in edit mode. */
  ownerHero?: HeroId | null;
  /** The raiding hero. */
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
      onClick={
        clickable
          ? (e) => {
              const t = at(e);
              if (t) tileRef.current?.(t.x, t.y);
            }
          : undefined
      }
      onMouseOver={
        hoverable
          ? (e) => {
              const t = at(e);
              if (t) hoverRef.current?.(t);
            }
          : undefined
      }
      onMouseLeave={hoverable ? () => hoverRef.current?.(null) : undefined}
    >
      {TILES.map((t) => (
        <i
          key={`${t.x},${t.y}`}
          data-x={t.x}
          data-y={t.y}
          className={`sg-tile ${t.ring ? 'sg-tile--ring' : (t.x + t.y) % 2 ? 'sg-tile--a' : 'sg-tile--b'} ${armed && t.ring ? 'sg-tile--armed' : ''}`}
          style={{ left: `calc(var(--t) * ${t.x})`, top: `calc(var(--t) * ${t.y})` }}
        />
      ))}
    </div>
  );
});

/** Screen angle (degrees) from a building's centre to a point, in the projected view. */
function aimAt(cx: number, cy: number, x: number, y: number) {
  const dx = x - cx;
  const dy = y - cy;
  return Math.round((Math.atan2((dx + dy) / 2, dx - dy) * 180) / Math.PI / 5) * 5;
}

function BuildingSprite({
  b,
  tick,
  units,
  selected,
  onClick,
}: {
  b: FieldBuilding;
  tick: number;
  units: Map<number, SimUnit> | null;
  selected: boolean;
  onClick?: () => void;
}) {
  const def = BUILDINGS[b.kind];
  const cx = (b.x + def.size / 2) * UNIT;
  const cy = (b.y + def.size / 2) * UNIT;
  const down = b.alive === false;
  const fresh = down && b.fellAt != null && tick - b.fellAt < 14;
  const hurt = !down && b.hp !== undefined && b.maxHp !== undefined && b.hp < b.maxHp;
  const target = b.target != null && units ? units.get(b.target) : undefined;
  const aim = target ? aimAt(cx, cy, target.x, target.y) : DEFAULT_AIM;
  const firing = !!target && b.cooldown !== undefined && def.cooldown !== undefined && b.cooldown >= def.cooldown - 1;
  return (
    <div
      className={`sg-sprite sg-sprite--bld ${onClick ? 'sg-sprite--click' : ''}`}
      style={{ left: left(cx, cy), top: top(cx, cy), zIndex: depth(cx, cy), ['--s' as string]: def.size * ART_SCALE[b.kind] }}
    >
      <BuildingArt
        kind={b.kind}
        level={b.level}
        aim={aim}
        firing={firing}
        down={down}
        fresh={fresh}
        damaged={hurt && b.hp! < b.maxHp! / 2}
        selected={selected}
        onClick={onClick}
        title={onClick ? `${def.name} · level ${b.level}` : undefined}
      />
      {hurt && (
        <span className="sg-hp" style={{ ['--top' as string]: ART_TOP[b.kind] }}>
          <i style={{ width: `${(100 * b.hp!) / b.maxHp!}%` }} />
        </span>
      )}
      {fresh && <span className="sg-boom" />}
    </div>
  );
}

function UnitSprite({ u, hero }: { u: SimUnit; hero: HeroId | null }) {
  const style = { left: left(u.x, u.y), top: top(u.x, u.y), zIndex: depth(u.x, u.y) + 1 };
  if (!u.alive) {
    return (
      <div className="sg-sprite sg-sprite--unit" style={style}>
        <span className="sg-ghost">✝</span>
      </div>
    );
  }
  return (
    <div className={`sg-sprite sg-sprite--unit sg-sprite--${u.kind}`} style={style}>
      {u.kind === 'hero' ? (
        hero && (
          <span className={`sg-herofig ${u.hit ? 'sg-swing' : ''}`}>
            <i className="sg-herofig__shadow" />
            <HeroArt id={hero} view="side" flip={u.facingLeft} className="sg-herofig__art" />
          </span>
        )
      ) : (
        <span className={`sg-troopfig ${u.hit ? 'sg-swing' : ''} ${u.facingLeft ? 'sg-troopfig--flip' : ''}`}>
          <TroopArt kind={u.kind} />
        </span>
      )}
      {u.hp < u.maxHp && (
        <span className="sg-hp sg-hp--unit">
          <i style={{ width: `${(100 * u.hp) / u.maxHp}%` }} />
        </span>
      )}
    </div>
  );
}

function quad(a: [number, number], c: [number, number], b: [number, number], t: number): [number, number] {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
}

function ShotMark({ s, age }: { s: Shot & { key: string }; age: number }) {
  const lift = s.by !== 'unit' ? (MUZZLE[s.by as BuildingKind] ?? 20) * 20 : 450;
  const [fx, fy0] = proj(s.fromX, s.fromY);
  const from: [number, number] = [fx, fy0 - lift];
  const to = proj(s.toX, s.toY);
  const t = Math.min(1, (age + 1) / 3);
  const splash = s.splash > 0 && age >= 2 && (
    <ellipse cx={to[0]} cy={to[1]} rx={s.splash * 1.414} ry={s.splash * 0.707} className={`sg-splash sg-splash--${s.by}`} />
  );
  if (s.by === 'coil') {
    const n = 6;
    const p: string[] = [];
    let seed = s.key.length * 97 + s.fromX + s.toY + age * 13;
    for (let i = 0; i <= n; i++) {
      seed = (seed * 9301 + 49297) % 233280;
      const j = i === 0 || i === n ? 0 : (seed / 233280 - 0.5) * 900;
      p.push(`${from[0] + ((to[0] - from[0]) * i) / n + j},${from[1] + ((to[1] - from[1]) * i) / n - j * 0.4}`);
    }
    return (
      <g className="sg-shot sg-shot--coil">
        <polyline points={p.join(' ')} className="sg-bolt-outer" />
        <polyline points={p.join(' ')} className="sg-bolt-inner" />
        {splash}
      </g>
    );
  }
  if (s.by === 'unit') {
    const t0 = Math.max(0, t - 0.25);
    return (
      <line
        x1={from[0] + (to[0] - from[0]) * t0}
        y1={from[1] + (to[1] - from[1]) * t0}
        x2={from[0] + (to[0] - from[0]) * t}
        y2={from[1] + (to[1] - from[1]) * t}
        className="sg-arrow"
      />
    );
  }
  // cannonball / lance bolt on an arc
  const arc = s.by === 'cannon' ? 1600 : 700;
  const c: [number, number] = [(from[0] + to[0]) / 2, Math.min(from[1], to[1]) - arc];
  const p = quad(from, c, to, t);
  const prev = quad(from, c, to, Math.max(0, t - 0.22));
  return (
    <g className={`sg-shot sg-shot--${s.by}`}>
      {s.by === 'cannon' ? (
        <>
          <line x1={prev[0]} y1={prev[1]} x2={p[0]} y2={p[1]} className="sg-trail" />
          {age < 2 ? <circle cx={p[0]} cy={p[1]} r={150} className="sg-ball" /> : <circle cx={to[0]} cy={to[1]} r={420} className="sg-impact" />}
        </>
      ) : (
        <>
          <line x1={prev[0]} y1={prev[1]} x2={p[0]} y2={p[1]} className="sg-lancebolt" />
          {age >= 2 && <circle cx={to[0]} cy={to[1]} r={500} className="sg-impact sg-impact--lance" />}
        </>
      )}
      {splash}
    </g>
  );
}

function Field3D({ size, buildings, mode, frame, ownerHero, attackerHero, ghost, selectedId, armed, onTile, onHover, onBuilding, label }: Props) {
  const tileRef = useRef(onTile);
  tileRef.current = onTile;
  const hoverRef = useRef(onHover);
  hoverRef.current = onHover;
  const tick = frame?.sim.tick ?? 0;
  const live: FieldBuilding[] = frame?.sim.buildings ?? buildings;
  const units = frame ? new Map(frame.sim.units.map((u) => [u.id, u])) : null;
  const core = buildings.find((b) => b.kind === 'core');
  const ghostDef = ghost ? BUILDINGS[ghost.kind] : null;
  const ghostC = ghost && ghostDef ? [(ghost.x + ghostDef.size / 2) * UNIT, (ghost.y + ghostDef.size / 2) * UNIT] as const : null;
  const guard = core ? ([(core.x + 2.7) * UNIT, (core.y + 0.9) * UNIT] as const) : null;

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
          />
        )}
      </div>

      <div className="sg-sprites">
        {live.map((b) => (
          <BuildingSprite
            key={b.id}
            b={b}
            tick={tick}
            units={units}
            selected={selectedId === b.id}
            onClick={onBuilding && mode === 'edit' ? () => onBuilding(b.id) : undefined}
          />
        ))}
        {ghost && ghostDef && ghostC && (
          <div
            className={`sg-sprite sg-sprite--ghost ${ghost.ok ? '' : 'sg-sprite--bad'}`}
            style={{ left: left(...ghostC), top: top(...ghostC), zIndex: 9000, ['--s' as string]: ghostDef.size * ART_SCALE[ghost.kind] }}
          >
            <BuildingArt kind={ghost.kind} level={1} />
          </div>
        )}
        {mode === 'edit' && ownerHero && guard && (
          <div className="sg-sprite sg-sprite--unit" style={{ left: left(...guard), top: top(...guard), zIndex: depth(...guard) }}>
            <span className="sg-herofig sg-herofig--idle sg-herofig--guard">
              <i className="sg-herofig__shadow" />
              <HeroArt id={ownerHero} view="front" className="sg-herofig__art" />
            </span>
          </div>
        )}
        {frame?.sim.units.map((u) =>
          u.alive || (u.diedAt !== null && tick - u.diedAt < 8) ? <UnitSprite key={u.id} u={u} hero={attackerHero ?? null} /> : null,
        )}
        {frame && frame.shots.length > 0 && (
          <svg className="sg-shots" viewBox={`0 0 ${SPAN} ${SPAN / 2}`} preserveAspectRatio="none" aria-hidden="true">
            {frame.shots.map((s) => (
              <ShotMark key={s.key} s={s} age={tick - s.tick} />
            ))}
          </svg>
        )}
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
