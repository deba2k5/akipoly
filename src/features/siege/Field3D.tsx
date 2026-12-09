import { memo, useMemo, useRef, useState, type MouseEvent } from 'react';
import type { Shot, SimBuilding, SimGuard, SimUnit } from '../../../backend/src/domain/battle';
import type { Building } from '../../../backend/src/domain/engine';
import {
  BUILDINGS,
  BUILD_MAX,
  BUILD_MIN,
  GRID,
  HEROES,
  UNIT,
  dropMask,
  inBuildArea,
  type BuildingKind,
  type HeroId,
} from '../../../backend/src/shared/siege';
import type { RaidFrame } from './useRaid';
import HeroArt from './HeroArt';
import { ART_TOP, BuildingArt, DEFAULT_AIM, DecoArt, MUZZLE, TroopArt, type DecoKind } from './art';

/*
 * The field has two layers that line up exactly:
 *  - .sg-world: the ground, a CSS-3D isometric slab (rotateX 60°, rotateZ 45°);
 *  - .sg-sprites: a flat layer the size of the slab's projection, where buildings,
 *    units, scenery and shots are placed by projecting tile coordinates and sorted
 *    by depth. Taps are mapped back to tiles from this layer's screen rect.
 */

const SPAN = GRID * UNIT * 2;

/** Art is drawn a bit larger than its footprint so buildings read at a glance. */
const ART_SCALE: Record<BuildingKind, number> = {
  core: 1.02,
  mine: 1.08,
  cannon: 1.08,
  coil: 1.05,
  lance: 1.05,
  mortar: 1.08,
  wall: 1,
  trap: 1,
  hangar: 1,
};

const left = (x: number, y: number) => `${50 + ((x - y) / SPAN) * 100}%`;
const top = (x: number, y: number) => `${((x + y) / SPAN) * 100}%`;
const depth = (x: number, y: number) => Math.round((x + y) / 10);

/** Shot-space projection: viewBox "0 0 SPAN SPAN/2". */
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
  /** The base owner's hero: stands guard (edit mode) and fights raiders (from the sim). */
  ownerHero?: HeroId | null;
  /** The raiding hero. */
  attackerHero?: HeroId | null;
  /** Show the base's hidden traps (only to their owner). */
  revealTraps?: boolean;
  /** Seeds the scenery so every base looks its own. */
  seed?: string;
  ghost?: Ghost | null;
  selectedId?: number | null;
  /** A troop is picked: show where it can land. */
  armed?: boolean;
  onTile?: (x: number, y: number) => void;
  onHover?: (tile: { x: number; y: number } | null) => void;
  onBuilding?: (id: number) => void;
  label?: string;
}

// ------------------------------------------------------------------ ground

const tilePath = (mask: Uint8Array, want: number) => {
  let d = '';
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (mask[y * GRID + x] === want) d += `M${x} ${y}h1v1h-1z`;
  return d;
};

const CHECKER = (() => {
  let d = '';
  for (let y = BUILD_MIN; y <= BUILD_MAX; y++) for (let x = BUILD_MIN; x <= BUILD_MAX; x++) if ((x + y) % 2) d += `M${x} ${y}h1v1h-1z`;
  return d;
})();

const Ground = memo(function Ground({ mask, hover, armed }: { mask: Uint8Array | null; hover: { x: number; y: number } | null; armed: boolean }) {
  const allowed = useMemo(() => (mask ? tilePath(mask, 1) : ''), [mask]);
  const blocked = useMemo(() => (mask ? tilePath(mask, 0) : ''), [mask]);
  const span = BUILD_MAX - BUILD_MIN + 1;
  const hoverOk = hover && (!armed || !mask || mask[hover.y * GRID + hover.x] === 1);
  return (
    <svg className="sg-ground" viewBox={`0 0 ${GRID} ${GRID}`} preserveAspectRatio="none" aria-hidden="true">
      <rect x={0} y={0} width={GRID} height={GRID} className="sg-ground__wild" />
      <rect x={BUILD_MIN} y={BUILD_MIN} width={span} height={span} className="sg-ground__base" />
      <path d={CHECKER} className="sg-ground__check" />
      <rect x={BUILD_MIN} y={BUILD_MIN} width={span} height={span} className="sg-ground__edge" />
      {armed && mask && (
        <>
          <path d={allowed} className="sg-ground__ok" />
          <path d={blocked} className="sg-ground__no" />
        </>
      )}
      {hover && <rect x={hover.x} y={hover.y} width={1} height={1} className={`sg-ground__hover ${hoverOk ? '' : 'sg-ground__hover--bad'}`} />}
    </svg>
  );
});

// ------------------------------------------------------------------ scenery

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function scenery(seed: string): { x: number; y: number; kind: DecoKind }[] {
  let r = hash(seed) || 1;
  const rnd = () => {
    r ^= r << 13;
    r ^= r >>> 17;
    r ^= r << 5;
    return (r >>> 0) / 4294967296;
  };
  const kinds: DecoKind[] = ['tree', 'pine', 'pine', 'rock', 'bush', 'tree'];
  const out: { x: number; y: number; kind: DecoKind }[] = [];
  const used = new Set<string>();
  for (let i = 0; i < 90 && out.length < 26; i++) {
    const side = Math.floor(rnd() * 4);
    const along = Math.floor(rnd() * GRID);
    const depthIn = Math.floor(rnd() * (BUILD_MIN - 0.5));
    const [x, y] = side === 0 ? [along, depthIn] : side === 1 ? [GRID - 1 - depthIn, along] : side === 2 ? [along, GRID - 1 - depthIn] : [depthIn, along];
    const key = `${x},${y}`;
    if (used.has(key) || inBuildArea(x, y)) continue;
    used.add(key);
    out.push({ x: x * UNIT + 300 + Math.floor(rnd() * 400), y: y * UNIT + 300 + Math.floor(rnd() * 400), kind: kinds[Math.floor(rnd() * kinds.length)]! });
  }
  return out;
}

const Scenery = memo(function Scenery({ seed }: { seed: string }) {
  const items = useMemo(() => scenery(seed), [seed]);
  return (
    <>
      {items.map((d, i) => (
        <div key={i} className="sg-sprite sg-sprite--deco" style={{ left: left(d.x, d.y), top: top(d.x, d.y), zIndex: depth(d.x, d.y) }}>
          <DecoArt kind={d.kind} />
        </div>
      ))}
    </>
  );
});

// ------------------------------------------------------------------ sprites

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
  hidden,
  onClick,
}: {
  b: FieldBuilding;
  tick: number;
  units: Map<number, SimUnit> | null;
  selected: boolean;
  hidden: boolean;
  onClick?: () => void;
}) {
  const def = BUILDINGS[b.kind];
  const cx = (b.x + def.size / 2) * UNIT;
  const cy = (b.y + def.size / 2) * UNIT;
  const down = b.alive === false;
  if (hidden && !down) return null;
  const fresh = down && b.fellAt != null && tick - b.fellAt < 14;
  const hurt = !down && b.kind !== 'trap' && b.hp !== undefined && b.maxHp !== undefined && b.hp < b.maxHp;
  const target = b.target != null && units ? units.get(b.target) : undefined;
  const aim = target ? aimAt(cx, cy, target.x, target.y) : DEFAULT_AIM;
  const firing = !!target && b.cooldown !== undefined && def.cooldown !== undefined && b.cooldown >= def.cooldown - 1;
  return (
    <div
      className={`sg-sprite sg-sprite--bld ${onClick ? 'sg-sprite--click' : ''} ${b.kind === 'trap' ? 'sg-sprite--trap' : ''}`}
      style={{ left: left(cx, cy), top: top(cx, cy), zIndex: b.kind === 'trap' || down ? 1 : depth(cx, cy), ['--s' as string]: def.size * ART_SCALE[b.kind] }}
      onClick={
        onClick
          ? (e) => {
              e.stopPropagation();
              onClick();
            }
          : undefined
      }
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
        title={onClick ? `${def.name} · level ${b.level}` : undefined}
      />
      {hurt && (
        <span className="sg-hp" style={{ ['--top' as string]: ART_TOP[b.kind] }}>
          <i style={{ width: `${(100 * b.hp!) / b.maxHp!}%` }} />
        </span>
      )}
      {fresh && b.kind !== 'trap' && <span className="sg-boom" />}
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

function GuardSprite({ g, tick }: { g: Pick<SimGuard, 'x' | 'y' | 'hp' | 'maxHp' | 'alive' | 'hit' | 'facingLeft' | 'diedAt'> & { hero: HeroId }; tick: number }) {
  if (!g.alive && (g.diedAt === null || tick - g.diedAt > 10)) return null;
  return (
    <div className="sg-sprite sg-sprite--unit sg-sprite--hero sg-sprite--guard" style={{ left: left(g.x, g.y), top: top(g.x, g.y), zIndex: depth(g.x, g.y) + 1 }}>
      {g.alive ? (
        <>
          <span className={`sg-herofig ${g.hit ? 'sg-swing' : 'sg-herofig--idle'}`}>
            <i className="sg-herofig__shadow sg-herofig__shadow--guard" />
            <HeroArt id={g.hero} view={g.hit ? 'side' : 'front'} flip={g.hit && g.facingLeft} className="sg-herofig__art" />
          </span>
          <span className="sg-guardtag" style={{ background: HEROES[g.hero].color, color: HEROES[g.hero].ink }}>
            guard
          </span>
          {g.hp < g.maxHp && (
            <span className="sg-hp sg-hp--unit sg-hp--guard">
              <i style={{ width: `${(100 * g.hp) / g.maxHp}%` }} />
            </span>
          )}
        </>
      ) : (
        <span className="sg-ghost">✝</span>
      )}
    </div>
  );
}

function quad(a: [number, number], c: [number, number], b: [number, number], t: number): [number, number] {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
}

function ShotMark({ s, age }: { s: Shot & { key: string }; age: number }) {
  const lift = s.by === 'unit' || s.by === 'guard' ? 500 : (MUZZLE[s.by as BuildingKind] ?? 0) * 20 * 2;
  const [fx, fy0] = proj(s.fromX, s.fromY);
  const from: [number, number] = [fx, fy0 - lift];
  const to = proj(s.toX, s.toY);
  const t = Math.min(1, (age + 1) / 3);
  const splash = s.splash > 0 && age >= 2 && (
    <ellipse cx={to[0]} cy={to[1]} rx={s.splash * 1.414} ry={s.splash * 0.707} className={`sg-splash sg-splash--${s.by}`} />
  );
  if (s.by === 'trap') {
    return (
      <g className="sg-shot sg-shot--trap">
        <ellipse cx={to[0]} cy={to[1]} rx={s.splash * 1.414 * t} ry={s.splash * 0.707 * t} className="sg-blast" />
        <circle cx={to[0]} cy={to[1] - 400 * t} r={500 * (1 - t * 0.5)} className="sg-impact" />
      </g>
    );
  }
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
  if (s.by === 'unit' || s.by === 'guard') {
    const t0 = Math.max(0, t - 0.25);
    return (
      <g>
        <line
          x1={from[0] + (to[0] - from[0]) * t0}
          y1={from[1] + (to[1] - from[1]) * t0}
          x2={from[0] + (to[0] - from[0]) * t}
          y2={from[1] + (to[1] - from[1]) * t}
          className={s.by === 'guard' ? 'sg-arrow sg-arrow--guard' : 'sg-arrow'}
        />
        {splash}
      </g>
    );
  }
  // cannonball / mortar shell / lance bolt on an arc
  const arc = s.by === 'mortar' ? 5000 : s.by === 'cannon' ? 1600 : 700;
  const c: [number, number] = [(from[0] + to[0]) / 2, Math.min(from[1], to[1]) - arc];
  const p = quad(from, c, to, t);
  const prev = quad(from, c, to, Math.max(0, t - 0.22));
  return (
    <g className={`sg-shot sg-shot--${s.by}`}>
      {s.by === 'lance' ? (
        <>
          <line x1={prev[0]} y1={prev[1]} x2={p[0]} y2={p[1]} className="sg-lancebolt" />
          {age >= 2 && <circle cx={to[0]} cy={to[1]} r={500} className="sg-impact sg-impact--lance" />}
        </>
      ) : (
        <>
          <line x1={prev[0]} y1={prev[1]} x2={p[0]} y2={p[1]} className="sg-trail" />
          {age < 2 ? (
            <circle cx={p[0]} cy={p[1]} r={s.by === 'mortar' ? 220 : 150} className="sg-ball" />
          ) : (
            <circle cx={to[0]} cy={to[1]} r={s.by === 'mortar' ? 700 : 420} className="sg-impact" />
          )}
        </>
      )}
      {splash}
    </g>
  );
}

// ------------------------------------------------------------------ field

function Field3D({
  size,
  buildings,
  mode,
  frame,
  ownerHero,
  attackerHero,
  revealTraps = false,
  seed = 'akipoly',
  ghost,
  selectedId,
  armed,
  onTile,
  onHover,
  onBuilding,
  label,
}: Props) {
  const spritesRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const tick = frame?.sim.tick ?? 0;
  const live: FieldBuilding[] = frame?.sim.buildings ?? buildings;
  const units = frame ? new Map(frame.sim.units.map((u) => [u.id, u])) : null;
  const core = buildings.find((b) => b.kind === 'core');
  const ghostDef = ghost ? BUILDINGS[ghost.kind] : null;
  const ghostC = ghost && ghostDef ? ([(ghost.x + ghostDef.size / 2) * UNIT, (ghost.y + ghostDef.size / 2) * UNIT] as const) : null;
  const post = core ? ([(core.x + BUILDINGS.core.size) * UNIT + 600, (core.y + BUILDINGS.core.size) * UNIT + 600] as const) : null;
  const mask = useMemo(() => (mode === 'raid' ? dropMask(buildings) : null), [mode, buildings]);
  const simCore = frame?.sim.buildings.find((b) => b.kind === 'core');
  const coreFellAt = simCore && !simCore.alive ? simCore.fellAt : null;

  const tileAt = (e: MouseEvent) => {
    const el = spritesRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width;
    const fy = (e.clientY - r.top) / r.height;
    const d = (fx - 0.5) * SPAN; // x − y
    const s = fy * SPAN; // x + y
    const x = Math.floor((s + d) / 2 / UNIT);
    const y = Math.floor((s - d) / 2 / UNIT);
    return x >= 0 && y >= 0 && x < GRID && y < GRID ? { x, y } : null;
  };
  const interactive = !!onTile || !!onHover;
  const onMove = (e: MouseEvent) => {
    const t = tileAt(e);
    if (t?.x === hover?.x && t?.y === hover?.y) return;
    setHover(t);
    onHover?.(t);
  };

  return (
    <div
      className={`sg-scene sg-scene--${size} sg-scene--${mode} ${interactive ? 'sg-scene--interactive' : ''} ${armed ? 'sg-scene--armed' : ''}`}
      aria-label={label}
      onClick={
        onTile
          ? (e) => {
              const t = tileAt(e);
              if (t) onTile(t.x, t.y);
            }
          : undefined
      }
      onMouseMove={interactive ? onMove : undefined}
      onMouseLeave={
        interactive
          ? () => {
              setHover(null);
              onHover?.(null);
            }
          : undefined
      }
    >
      <div className="sg-world">
        <div className="sg-slab" aria-hidden="true">
          <i className="sg-slab__s" />
          <i className="sg-slab__e" />
        </div>
        <Ground mask={mask} hover={interactive && (mode !== 'raid' || armed) ? hover : null} armed={!!armed} />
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

      <div className="sg-sprites" ref={spritesRef}>
        <Scenery seed={seed} />
        {live.map((b) => (
          <BuildingSprite
            key={b.id}
            b={b}
            tick={tick}
            units={units}
            selected={selectedId === b.id}
            hidden={b.kind === 'trap' && !revealTraps}
            onClick={onBuilding && mode === 'edit' ? () => onBuilding(b.id) : undefined}
          />
        ))}
        {ghost && ghostDef && ghostC && (
          <div
            className={`sg-sprite sg-sprite--ghost ${ghost.ok ? '' : 'sg-sprite--bad'}`}
            style={{ left: left(...ghostC), top: top(...ghostC), zIndex: 90000, ['--s' as string]: ghostDef.size * ART_SCALE[ghost.kind] }}
          >
            <BuildingArt kind={ghost.kind} level={1} />
          </div>
        )}
        {ownerHero && frame?.sim.guard ? (
          <GuardSprite g={{ ...frame.sim.guard, hero: ownerHero }} tick={tick} />
        ) : (
          ownerHero &&
          post &&
          !frame && <GuardSprite g={{ x: post[0], y: post[1], hp: 1, maxHp: 1, alive: true, hit: false, facingLeft: false, diedAt: null, hero: ownerHero }} tick={0} />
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
      {coreFellAt != null && (
        <span key={coreFellAt} className={`sg-coredown ${tick - coreFellAt > 30 ? 'sg-coredown--small' : ''}`}>
          ◆ Omega Core destroyed!
        </span>
      )}
    </div>
  );
}

export default memo(Field3D);
