import { memo, useEffect, useMemo, useRef, useState, type MouseEvent, type PointerEvent, type CSSProperties, type ReactNode } from 'react';
import type { Shot, SimBuilding, SimGuard, SimUnit } from '../../../backend/src/domain/battle';
import type { Building } from '../../../backend/src/domain/engine';
import {
  BUILDINGS,
  BUILD_MAX,
  BUILD_MIN,
  GRID,
  HEROES,
  UNIT,
  UNITS,
  dropMask,
  inBuildArea,
  isTrap,
  type BuildingKind,
  type HeroId,
} from '../../../backend/src/shared/siege';
import type { RaidFrame } from './useRaid';
import { HeroRig } from './heroes';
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
  flak: 1.08,
  prism: 1.05,
  frost: 1.05,
  flame: 1.08,
  aegis: 1.05,
  wall: 1,
  trap: 1,
  airmine: 1,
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
      <defs>
        <pattern id="ak-grass" width={2} height={2} patternUnits="userSpaceOnUse">
          <path d="M0.2,0.5 l0.08,-0.22 M0.3,0.52 l-0.04,-0.24 M1.2,1.4 l0.07,-0.2 M1.3,1.42 l-0.05,-0.22 M1.6,0.4 l0.06,-0.18 M0.7,1.7 l-0.06,-0.2" stroke="rgba(30,70,15,0.45)" strokeWidth={0.04} strokeLinecap="round" />
          <circle cx={0.9} cy={0.3} r={0.05} fill="rgba(255,255,220,0.35)" />
          <circle cx={1.7} cy={1.1} r={0.04} fill="rgba(255,240,120,0.4)" />
        </pattern>
        <radialGradient id="ak-vignette" cx="0.5" cy="0.5" r="0.72">
          <stop offset="0.55" stopColor="#000" stopOpacity={0} />
          <stop offset="1" stopColor="#0a2005" stopOpacity={0.45} />
        </radialGradient>
        <linearGradient id="ak-lawn" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity={0.14} />
          <stop offset="1" stopColor="#000" stopOpacity={0.1} />
        </linearGradient>
      </defs>
      <rect x={0} y={0} width={GRID} height={GRID} className="sg-ground__wild" />
      <rect x={BUILD_MIN} y={BUILD_MIN} width={span} height={span} className="sg-ground__base" />
      <path d={CHECKER} className="sg-ground__check" />
      <rect x={BUILD_MIN} y={BUILD_MIN} width={span} height={span} fill="url(#ak-lawn)" />
      <rect x={0} y={0} width={GRID} height={GRID} fill="url(#ak-grass)" />
      <rect x={0} y={0} width={GRID} height={GRID} fill="url(#ak-vignette)" />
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
  struck,
  onClick,
}: {
  b: FieldBuilding;
  tick: number;
  units: Map<number, SimUnit> | null;
  selected: boolean;
  hidden: boolean;
  struck: boolean;
  onClick?: () => void;
}) {
  const def = BUILDINGS[b.kind];
  const cx = (b.x + def.size / 2) * UNIT;
  const cy = (b.y + def.size / 2) * UNIT;
  const down = b.alive === false;
  // Sparkle only when the level goes up while this sprite is on screen.
  const firstLevel = useRef(b.level);
  const leveled = b.level > firstLevel.current;
  if (hidden && !down) return null;
  const fresh = down && b.fellAt != null && tick - b.fellAt < 14;
  const trap = isTrap(b.kind);
  const hurt = !down && !trap && b.hp !== undefined && b.maxHp !== undefined && b.hp < b.maxHp;
  const target = b.target != null && units ? units.get(b.target) : undefined;
  const aim = target ? aimAt(cx, cy, target.x, target.y) : DEFAULT_AIM;
  // Ticks since this defense last fired; the muzzle effects play for a few ticks after each shot.
  const since = b.cooldown !== undefined && def.cooldown !== undefined ? def.cooldown - b.cooldown : 99;
  const firing = !down && since >= 0 && since <= Math.min(6, (def.cooldown ?? 1) - 1);
  const shot = tick - since;
  return (
    <div
      className={`sg-sprite sg-sprite--bld ${onClick ? 'sg-sprite--click' : ''} ${trap ? 'sg-sprite--trap' : ''} ${struck ? 'sg-struck' : ''}`}
      style={{ left: left(cx, cy), top: top(cx, cy), zIndex: trap || down ? 1 : depth(cx, cy), ['--s' as string]: def.size * ART_SCALE[b.kind] }}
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
        idle={!target && !down}
        firing={firing}
        shot={shot}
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
      {hurt && b.kind !== 'wall' && b.hp! < b.maxHp! / 2 && (
        <span className="sg-fire" aria-hidden="true">
          <i />
          <i />
          <i />
          <b />
          <b />
        </span>
      )}
      {!down && leveled && <span key={`lv${b.level}`} className="sg-levelup" aria-hidden="true" />}
      {fresh && !trap && <span className="sg-boom" />}
      {fresh && !trap && b.kind !== 'wall' && (
        <span className="sg-debris" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
  );
}

function UnitSprite({ u, hero, tick }: { u: SimUnit; hero: HeroId | null; tick: number }) {
  const style = { left: left(u.x, u.y), top: top(u.x, u.y), zIndex: depth(u.x, u.y) + 1 };
  if (!u.alive) {
    return (
      <div className="sg-sprite sg-sprite--unit" style={style}>
        <span className="sg-poof" />
        <span className="sg-ghost">✝</span>
      </div>
    );
  }
  const walking = !u.hit && (u.px !== u.x || u.py !== u.y);
  // Standing still with something to hit (or someone to heal): play the attack loop.
  const attacking = !walking && (u.target !== null || u.blocker !== null || u.kind === 'medic' || u.hit);
  const spec = UNITS[u.kind];
  const rig = {
    ...style,
    '--walk': `${Math.round(Math.min(820, Math.max(300, 56_000 / spec.speed)))}ms`,
    '--atk': `${Math.max(340, spec.cooldown * 100)}ms`,
  } as CSSProperties;
  return (
    <div className={`sg-sprite sg-sprite--unit sg-sprite--${u.kind} ${walking ? 'sg-walking' : ''} ${attacking ? 'sg-attacking' : ''} ${u.air ? 'sg-sprite--air' : ''} ${u.slowUntil > tick ? 'sg-chilled' : ''}`} style={rig}>
      <span className="sg-dust" />
      <span className="sg-spawn">
        <span className="sg-unitshadow" />
        {u.kind === 'hero' ? (
          hero && (
            <span className={`sg-troopfig sg-herofig2 ${u.facingLeft ? 'sg-troopfig--flip' : ''}`} style={{ ['--hero' as string]: HEROES[hero].color }}>
              <i className="sg-heroaura" />
              <HeroRig id={hero} />
            </span>
          )
        ) : (
          <span className={`sg-troopfig ${u.facingLeft ? 'sg-troopfig--flip' : ''}`}>
            <TroopArt kind={u.kind} />
          </span>
        )}
      </span>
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
    <div
      className={`sg-sprite sg-sprite--unit sg-sprite--hero sg-sprite--guard ${g.hit ? 'sg-attacking' : ''}`}
      style={{ left: left(g.x, g.y), top: top(g.x, g.y), zIndex: depth(g.x, g.y) + 1, ['--atk' as string]: '700ms' }}
    >
      {g.alive ? (
        <>
          <span className={`sg-troopfig sg-herofig2 sg-herofig2--guard ${g.hit && g.facingLeft ? 'sg-troopfig--flip' : ''}`} style={{ ['--hero' as string]: HEROES[g.hero].color }}>
            <i className="sg-heroaura sg-heroaura--guard" />
            <HeroRig id={g.hero} />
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

/** How high a flier is drawn above its ground spot, in shot-space units. */
const AIR_LIFT = 1100;

/** Who fired a 'unit' or 'guard' shot, so it can be drawn as the right missile. */
type Shooter = { kind: SimUnit['kind'] | 'guard'; hero: HeroId | null };

/**
 * A missile on a quadratic arc, drawn in its own frame (pointing along +x) and
 * turned to follow the arc's tangent. The CSS transition glides it between
 * ticks, so arrows visibly fly and point where they're going.
 */
function Flyer({ from, to, arc, t, children }: { from: [number, number]; to: [number, number]; arc: number; t: number; children: ReactNode }) {
  const c: [number, number] = [(from[0] + to[0]) / 2, Math.min(from[1], to[1]) - arc];
  const p = quad(from, c, to, t);
  const dx = 2 * (1 - t) * (c[0] - from[0]) + 2 * t * (to[0] - c[0]);
  const dy = 2 * (1 - t) * (c[1] - from[1]) + 2 * t * (to[1] - c[1]);
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  return (
    <g className="sg-flyer" style={{ transform: `translate(${p[0]}px, ${p[1]}px) rotate(${ang}deg)` }}>
      {children}
    </g>
  );
}

function Trail({ from, to, arc, t, w, c }: { from: [number, number]; to: [number, number]; arc: number; t: number; w: number; c: string }) {
  const ctl: [number, number] = [(from[0] + to[0]) / 2, Math.min(from[1], to[1]) - arc];
  const a = quad(from, ctl, to, Math.max(0, t - 0.3));
  const b = quad(from, ctl, to, t);
  return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={c} strokeWidth={w} strokeLinecap="round" className="sg-trail2" />;
}

/** An arrow pointing along +x, tip at the origin. */
function ArrowShape({ len = 900, head = '#e8edf2', fletch = '#e53935', w = 60 }: { len?: number; head?: string; fletch?: string; w?: number }) {
  return (
    <g>
      <line x1={-len} y1={0} x2={-60} y2={0} stroke="#6d4424" strokeWidth={w} strokeLinecap="round" />
      <line x1={-len} y1={-w * 0.25} x2={-80} y2={-w * 0.25} stroke="rgba(255,235,200,0.5)" strokeWidth={w * 0.3} />
      <path d={`M0,0 L${-w * 4},${-w * 2.2} L${-w * 3},0 L${-w * 4},${w * 2.2} Z`} fill={head} stroke="#2a1d14" strokeWidth={w * 0.4} strokeLinejoin="round" />
      <path d={`M${-len + w * 4},0 L${-len - w},${-w * 2.4} L${-len - w * 0.2},0 Z`} fill={fletch} stroke="#2a1d14" strokeWidth={w * 0.3} />
      <path d={`M${-len + w * 4},0 L${-len - w},${w * 2.4} L${-len - w * 0.2},0 Z`} fill={fletch} stroke="#2a1d14" strokeWidth={w * 0.3} />
    </g>
  );
}

function Burst({ x, y, r, age, fire = true, debris = false }: { x: number; y: number; r: number; age: number; fire?: boolean; debris?: boolean }) {
  const span = 6;
  const k = Math.min(1, (age + 1) / span);
  return (
    <g className="sg-burst">
      <ellipse cx={x} cy={y} rx={r * (0.4 + k * 1.5)} ry={r * (0.2 + k * 0.75)} fill="none" stroke="rgba(255,244,214,0.9)" strokeWidth={Math.max(0, r * 0.1 * (1 - k))} />
      {fire && age < 1 && <circle cx={x} cy={y - r * 0.3} r={r * 0.9} fill="#fffbe0" opacity={0.9} />}
      {fire && <ellipse cx={x} cy={y - r * 0.25} rx={r * (0.7 + k * 0.6)} ry={r * (0.55 + k * 0.45)} fill="url(#ak-fire)" opacity={Math.max(0, 1.25 - k * 1.4)} />}
      <circle cx={x - r * 0.45} cy={y - r * (0.5 + k * 0.9)} r={r * 0.5 * (0.6 + k)} fill="url(#ak-smoke)" opacity={1 - k * 0.7} />
      <circle cx={x + r * 0.5} cy={y - r * (0.4 + k * 1.1)} r={r * 0.45 * (0.6 + k)} fill="url(#ak-smoke)" opacity={1 - k * 0.7} />
      <circle cx={x} cy={y - r * (0.7 + k * 1.4)} r={r * 0.4 * (0.6 + k)} fill="url(#ak-smoke)" opacity={0.9 - k * 0.7} />
      {[20, 75, 130, 200, 260, 320].map((a, i) => {
        const rad = (a * Math.PI) / 180;
        const d = r * (0.4 + k * 1.2);
        return <circle key={a} cx={x + Math.cos(rad) * d} cy={y + Math.sin(rad) * d * 0.5 - k * r * 0.4} r={r * 0.06} fill={i % 2 ? '#ffd54a' : '#ff8a3d'} opacity={1 - k} />;
      })}
      {debris &&
        [-150, -110, -70, -30, 15, 40].map((a, i) => {
          const rad = (a * Math.PI) / 180;
          const vx = Math.cos(rad) * r * 1.8;
          const vy = Math.sin(rad) * r * 2.2;
          const px = x + vx * k;
          const py = y + vy * k + r * 2.4 * k * k;
          const sz = r * (0.09 + (i % 3) * 0.03);
          return (
            <rect key={a} x={px - sz} y={py - sz} width={sz * 2} height={sz * 1.4} fill={i % 2 ? '#5d4a3a' : '#8a7f70'} stroke="#2a1d14" strokeWidth={sz * 0.25} transform={`rotate(${a + k * 360} ${px} ${py})`} opacity={1 - k * 0.6} />
          );
        })}
    </g>
  );
}

/** A defense locked on its target: a dashed sight line and a spinning reticle. */
function AimLine({ from, to, kind }: { from: [number, number]; to: [number, number]; kind: BuildingKind }) {
  return (
    <g className={`sg-aim sg-aim--${kind}`}>
      <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} className="sg-aim__line" />
      <g style={{ transform: `translate(${to[0]}px, ${to[1]}px)` }} className="sg-aim__at">
        <g className="sg-aim__ret">
          <ellipse cx={0} cy={0} rx={420} ry={240} className="sg-aim__ring" />
          <path d="M-560,0 H-300 M300,0 H560 M0,-330 V-170 M0,170 V330" className="sg-aim__tick" />
        </g>
      </g>
    </g>
  );
}

function ShotMark({ s, age, shooter }: { s: Shot & { key: string }; age: number; shooter: Shooter | null }) {
  const lift = s.by === 'unit' || s.by === 'guard' ? 500 : (MUZZLE[s.by as BuildingKind] ?? 0) * 20 * 2;
  const [fx, fy0] = proj(s.fromX, s.fromY);
  const from: [number, number] = [fx, fy0 - lift];
  const [tx, ty0] = proj(s.toX, s.toY);
  const to: [number, number] = [tx, ty0 - (s.air && s.by !== 'airmine' ? AIR_LIFT : 0)];
  /** Flight progress: launch on the tick it's fired, land two ticks later. */
  const t = Math.min(1, age / 2);
  const landed = age >= 2;
  const splash = s.splash > 0 && landed && (
    <ellipse cx={to[0]} cy={to[1]} rx={s.splash * 1.414} ry={s.splash * 0.707} className={`sg-splash sg-splash--${s.by}`} />
  );
  if (s.by === 'airmine') {
    const k = Math.min(1, (age + 1) / 3);
    return (
      <g className="sg-shot sg-shot--airmine">
        <line x1={to[0]} y1={to[1]} x2={to[0]} y2={to[1] - AIR_LIFT * k} className="sg-skyrocket" />
        <circle cx={to[0]} cy={to[1] - AIR_LIFT * k} r={300 + 600 * k} className="sg-impact sg-impact--sky" />
      </g>
    );
  }
  if (s.by === 'flak') {
    const t0 = Math.max(0, t - 0.4);
    return (
      <g className="sg-shot sg-shot--flak">
        {!landed && <line x1={from[0] + (to[0] - from[0]) * t0} y1={from[1] + (to[1] - from[1]) * t0} x2={from[0] + (to[0] - from[0]) * t} y2={from[1] + (to[1] - from[1]) * t} className="sg-tracer" />}
        {age >= 1 &&
          [
            [0, 0],
            [-380, -160],
            [340, 120],
          ].map(([dx, dy], i) => <circle key={i} cx={to[0] + dx!} cy={to[1] + dy!} r={260 + 160 * age} fill="url(#ak-smoke)" className="sg-flakpuff" />)}
      </g>
    );
  }
  if (s.by === 'frost') {
    return (
      <g className="sg-shot sg-shot--frost">
        {!landed && (
          <Flyer from={from} to={to} arc={300} t={t}>
            <path d="M0,0 L-260,-120 L-700,0 L-260,120 Z" fill="#e1f5fe" stroke="#4fc3f7" strokeWidth={40} />
          </Flyer>
        )}
        {age >= 1 && <ellipse cx={to[0]} cy={to[1]} rx={s.splash * 1.414 * Math.min(1, age / 2)} ry={s.splash * 0.707 * Math.min(1, age / 2)} className="sg-frostring" />}
      </g>
    );
  }
  if (s.by === 'flame') {
    const k = Math.min(1, (age + 1) / 2);
    return (
      <g className="sg-shot sg-shot--flame">
        <line x1={from[0]} y1={from[1]} x2={from[0] + (to[0] - from[0]) * k} y2={from[1] + (to[1] - from[1]) * k} className="sg-flamejet" />
        <line x1={from[0]} y1={from[1]} x2={from[0] + (to[0] - from[0]) * k} y2={from[1] + (to[1] - from[1]) * k} className="sg-flamecore" />
        {age >= 1 && <ellipse cx={to[0]} cy={to[1]} rx={s.splash * 1.1} ry={s.splash * 0.55} className="sg-scorch" />}
      </g>
    );
  }
  if (s.by === 'bomb') {
    const [bx, by0] = proj(s.toX, s.toY);
    const y = by0 - AIR_LIFT * (1 - t);
    return (
      <g className="sg-shot sg-shot--bomb">
        {!landed ? (
          <>
            <ellipse cx={bx} cy={by0} rx={200 + 200 * t} ry={100 + 100 * t} fill="rgba(0,0,0,0.25)" />
            <circle cx={bx} cy={y} r={220} fill="url(#ak-iron)" stroke="#2a1d14" strokeWidth={30} />
          </>
        ) : (
          <Burst x={bx} y={by0} r={Math.max(500, s.splash)} age={age - 2} debris />
        )}
        {splash}
      </g>
    );
  }
  if (s.by === 'prism') {
    return (
      <g className="sg-shot sg-shot--prism">
        <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} className="sg-beam-glow" />
        <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} className="sg-beam" />
        <circle cx={to[0]} cy={to[1]} r={320} fill="url(#ak-glow)" className="sg-impact--prism" />
      </g>
    );
  }
  if (s.by === 'trap') {
    return (
      <g className="sg-shot sg-shot--trap">
        <ellipse cx={to[0]} cy={to[1]} rx={s.splash * 1.414 * Math.min(1, (age + 1) / 3)} ry={s.splash * 0.707 * Math.min(1, (age + 1) / 3)} className="sg-blast" />
        <Burst x={to[0]} y={to[1]} r={650} age={age} debris />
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
        <circle cx={to[0]} cy={to[1]} r={380} fill="url(#ak-glow)" opacity={0.8} />
        {splash}
      </g>
    );
  }
  if (s.by === 'unit' || s.by === 'guard') {
    const kind = shooter?.kind;
    const hero = shooter?.hero ?? null;
    // Rifle round: a fast, nearly flat tracer.
    if (kind === 'marksman') {
      return (
        <g className="sg-shot sg-shot--bullet">
          {!landed && (
            <>
              <Trail from={from} to={to} arc={80} t={t} w={70} c="rgba(255,236,150,0.75)" />
              <Flyer from={from} to={to} arc={80} t={t}>
                <ellipse cx={-120} cy={0} rx={200} ry={55} fill="#fff8d0" stroke="#ffb020" strokeWidth={25} />
              </Flyer>
            </>
          )}
          {landed && <Burst x={to[0]} y={to[1]} r={260} age={age - 2} fire={false} />}
          {splash}
        </g>
      );
    }
    // Magic heroes hurl a glowing orb in their colour; the Arrow Ranger and Rangers shoot arrows.
    if (kind === 'hero' || kind === 'guard') {
      if (hero && hero !== 'arrow') {
        const c = HEROES[hero].color;
        return (
          <g className="sg-shot sg-shot--orb">
            {!landed && (
              <>
                <Trail from={from} to={to} arc={500} t={t} w={160} c={`${c}99`} />
                <Flyer from={from} to={to} arc={500} t={t}>
                  <circle r={260} fill={c} opacity={0.5} />
                  <circle r={260} fill="url(#ak-glow)" />
                </Flyer>
              </>
            )}
            {landed && (
              <g>
                <circle cx={to[0]} cy={to[1]} r={500} fill={c} opacity={0.35} />
                <circle cx={to[0]} cy={to[1]} r={500} fill="url(#ak-glow)" />
              </g>
            )}
            {splash}
          </g>
        );
      }
    }
    const gold = kind === 'hero' || kind === 'guard';
    return (
      <g className="sg-shot sg-shot--arrow">
        {!landed && (
          <>
            <Trail from={from} to={to} arc={600} t={t} w={40} c="rgba(255,255,255,0.55)" />
            <Flyer from={from} to={to} arc={600} t={t}>
              <ArrowShape len={gold ? 1000 : 850} head={gold ? '#ffd54a' : '#e8edf2'} fletch={s.by === 'guard' ? '#00c853' : gold ? '#ffd54a' : '#e53935'} w={gold ? 70 : 55} />
            </Flyer>
          </>
        )}
        {landed && age < 4 && (
          <g style={{ transform: `translate(${to[0]}px, ${to[1]}px) rotate(${(Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI}deg)` }}>
            <ArrowShape len={500} w={50} />
          </g>
        )}
        {splash}
      </g>
    );
  }
  if (s.by === 'lance') {
    return (
      <g className="sg-shot sg-shot--lance">
        {!landed && (
          <>
            <Trail from={from} to={to} arc={500} t={t} w={90} c="rgba(255,245,200,0.6)" />
            <Flyer from={from} to={to} arc={500} t={t}>
              <ArrowShape len={1500} head="#cfd8e0" fletch="#ffd54a" w={95} />
            </Flyer>
          </>
        )}
        {landed && <Burst x={to[0]} y={to[1]} r={420} age={age - 2} fire={false} />}
        {splash}
      </g>
    );
  }
  // cannonball and mortar shell on an arc, with a smoke trail; the mortar's landing spot is marked while it flies.
  const mortar = s.by === 'mortar';
  const arc = mortar ? 5200 : 1500;
  return (
    <g className={`sg-shot sg-shot--${s.by}`}>
      {age === 0 && (
        <g>
          <circle cx={from[0]} cy={from[1]} r={mortar ? 520 : 420} fill="url(#ak-fire)" />
          <circle cx={from[0]} cy={from[1] - 200} r={mortar ? 420 : 320} fill="url(#ak-smoke)" />
        </g>
      )}
      {!landed && mortar && (
        <g className="sg-landing">
          <ellipse cx={to[0]} cy={to[1]} rx={Math.max(700, s.splash * 1.414)} ry={Math.max(350, s.splash * 0.707)} className="sg-landing__ring" />
          <ellipse cx={to[0]} cy={to[1]} rx={260} ry={130} className="sg-landing__dot" />
        </g>
      )}
      {!landed && (
        <>
          <Trail from={from} to={to} arc={arc} t={t} w={mortar ? 180 : 130} c="rgba(220,214,206,0.55)" />
          <Flyer from={from} to={to} arc={arc} t={t}>
            <circle r={mortar ? 250 : 190} fill="url(#ak-iron)" stroke="#2a1d14" strokeWidth={28} />
            {mortar && <circle cx={-200} cy={-120} r={70} fill="#ffd54a" className="sg-art-spark" />}
          </Flyer>
        </>
      )}
      {landed && <Burst x={to[0]} y={to[1]} r={mortar ? 900 : 520} age={age - 2} debris />}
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
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const tick = frame?.sim.tick ?? 0;
  const live: FieldBuilding[] = frame?.sim.buildings ?? buildings;
  const units = frame ? new Map(frame.sim.units.map((u) => [u.id, u])) : null;
  /** The unit nearest a shot's origin fired it (shots don't carry their shooter). */
  const shooterOf = (sh: Shot): Shooter | null => {
    if (sh.by === 'guard') return { kind: 'guard', hero: ownerHero ?? null };
    let best: SimUnit | null = null;
    let bd = 2500;
    for (const u of frame?.sim.units ?? []) {
      const d = Math.abs(u.x - sh.fromX) + Math.abs(u.y - sh.fromY);
      if (d < bd) {
        bd = d;
        best = u;
      }
    }
    return best ? { kind: best.kind, hero: best.kind === 'hero' ? attackerHero ?? null : null } : null;
  };
  const core = buildings.find((b) => b.kind === 'core');
  const ghostDef = ghost ? BUILDINGS[ghost.kind] : null;
  const ghostC = ghost && ghostDef ? ([(ghost.x + ghostDef.size / 2) * UNIT, (ghost.y + ghostDef.size / 2) * UNIT] as const) : null;
  const post = core ? ([(core.x + BUILDINGS.core.size) * UNIT + 600, (core.y + BUILDINGS.core.size) * UNIT + 600] as const) : null;
  const mask = useMemo(() => (mode === 'raid' ? dropMask(buildings) : null), [mode, buildings]);
  const simCore = frame?.sim.buildings.find((b) => b.kind === 'core');
  const coreFellAt = simCore && !simCore.alive ? simCore.fellAt : null;

  // Buildings being hit this tick flash and shake; the field shakes when one falls.
  const struck = new Set<number>();
  let lastFall = -99;
  if (frame) {
    for (const u of frame.sim.units) if (u.alive && u.hit) struck.add(u.blocker ?? u.target ?? -1);
    for (const b of frame.sim.buildings) if (!b.alive && b.fellAt != null && b.kind !== 'wall' && !isTrap(b.kind)) lastFall = Math.max(lastFall, b.fellAt);
  }
  const quake = coreFellAt != null && tick - coreFellAt < 7;

  // Floating numbers: HP lost (red) or healed (green) since the last frame.
  const hpSeen = useRef(new Map<string, number>());
  const pops = useRef<{ key: string; x: number; y: number; n: number; tick: number; lift: number }[]>([]);
  const seenTick = useRef(-1);
  const milestones = useRef<{ text: string; tick: number } | null>(null);
  const lastPct = useRef(0);
  if (frame && tick !== seenTick.current) {
    const fresh = tick - seenTick.current <= 2 && seenTick.current >= 0;
    const next = new Map<string, number>();
    const note = (k: string, hp: number, x: number, y: number, lift: number, min: number) => {
      next.set(k, hp);
      const was = hpSeen.current.get(k);
      if (!fresh || was === undefined) return;
      const d = hp - was;
      if (Math.abs(d) >= min) pops.current.push({ key: `${k}:${tick}`, x, y, n: d, tick, lift });
    };
    for (const b of frame.sim.buildings) if (b.kind !== 'wall' && !isTrap(b.kind)) note(`b${b.id}`, b.hp, b.cx, b.cy, ART_TOP[b.kind] / 50, 8);
    for (const u of frame.sim.units) if (u.alive || hpSeen.current.has(`u${u.id}`)) note(`u${u.id}`, u.hp, u.x, u.y, u.air ? 1.9 : 1.3, 4);
    hpSeen.current = next;
    pops.current = pops.current.filter((p) => tick - p.tick < 8).slice(-40);
    const pct = frame.sim.destruction;
    if (fresh && lastPct.current < 50 && pct >= 50) milestones.current = { text: '★ 50% destroyed!', tick };
    if (fresh && lastPct.current < 100 && pct >= 100) milestones.current = { text: '★★★ 100% — total destruction!', tick };
    lastPct.current = pct;
    seenTick.current = tick;
  }
  // Scorch marks where heavy shells land; they fade over a few seconds.
  const scorches = useRef<{ key: string; x: number; y: number; r: number; tick: number }[]>([]);
  const scorchTick = useRef(-1);
  if (frame && tick !== scorchTick.current) {
    for (const sh of frame.shots) {
      if (tick - sh.tick !== 2 || !['mortar', 'cannon', 'bomb', 'trap'].includes(sh.by)) continue;
      if (scorches.current.some((m) => m.key === sh.key)) continue;
      const [sx, sy] = proj(sh.toX, sh.toY);
      scorches.current.push({ key: sh.key, x: sx, y: sy, r: sh.by === 'mortar' || sh.by === 'bomb' ? 900 : sh.by === 'trap' ? 700 : 450, tick });
    }
    scorches.current = scorches.current.filter((m) => tick - m.tick < 40 && tick >= m.tick).slice(-30);
    scorchTick.current = tick;
  }
  const heavyLanding = !!frame?.shots.some((sh) => (sh.by === 'mortar' || sh.by === 'bomb') && tick - sh.tick === 2);
  const banner = milestones.current && tick - milestones.current.tick < 22 ? milestones.current : null;
  const shake = !quake && (tick - lastFall < 3 || heavyLanding);

  // ---------------------------------------------------------------- camera
  const zoomable = size === 'lg';
  const [cam, setCam] = useState({ z: 1, x: 0, y: 0, ease: false });
  const camRef = useRef(cam);
  camRef.current = cam;
  const fit = (z: number, x: number, y: number, ease: boolean) => {
    const el = sceneRef.current;
    const w = el?.clientWidth ?? 0;
    const h = el?.clientHeight ?? 0;
    const zz = Math.min(2.6, Math.max(1, z));
    const mx = ((zz - 1) * w) / 2;
    const my = ((zz - 1) * h) / 2;
    return { z: zz, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)), ease };
  };
  /** Zoom by `f` keeping the screen point (cx, cy) still. */
  const zoomAt = (cx: number, cy: number, f: number, ease = false) => {
    const el = sceneRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = cx - (r.left + r.width / 2);
    const py = cy - (r.top + r.height / 2);
    const c = camRef.current;
    const z = Math.min(2.6, Math.max(1, c.z * f));
    const k = z / c.z;
    setCam(fit(z, px - (px - c.x) * k, py - (py - c.y) * k, ease));
  };
  const zoomBy = (f: number) => {
    const el = sceneRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, f, true);
  };
  useEffect(() => {
    const el = sceneRef.current;
    if (!el || !zoomable) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 1 / 1.12);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomable]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- taps
  const tileFrom = (clientX: number, clientY: number) => {
    const el = spritesRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const fx = (clientX - r.left) / r.width;
    const fy = (clientY - r.top) / r.height;
    const d = (fx - 0.5) * SPAN; // x − y
    const s = fy * SPAN; // x + y
    const x = Math.floor((s + d) / 2 / UNIT);
    const y = Math.floor((s - d) / 2 / UNIT);
    return x >= 0 && y >= 0 && x < GRID && y < GRID ? { x, y } : null;
  };
  const tileAt = (e: MouseEvent) => tileFrom(e.clientX, e.clientY);

  const [ripples, setRipples] = useState<{ id: number; x: number; y: number; ok: boolean }[]>([]);
  const rippleId = useRef(0);
  const fire = (clientX: number, clientY: number) => {
    const t = tileFrom(clientX, clientY);
    if (!t || !onTile) return;
    onTile(t.x, t.y);
    if (mode === 'raid') {
      const id = ++rippleId.current;
      const ok = !mask || mask[t.y * GRID + t.x] === 1;
      setRipples((rs) => [...rs.slice(-6), { id, x: (t.x + 0.5) * UNIT, y: (t.y + 0.5) * UNIT, ok }]);
      window.setTimeout(() => setRipples((rs) => rs.filter((r) => r.id !== id)), 650);
    }
  };

  // Tap = one action. Hold (in a raid) = keep dropping where the finger is. Drag = pan when zoomed. Two fingers = pinch zoom.
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const g = useRef({ sx: 0, sy: 0, lx: 0, ly: 0, moved: false, held: false, pinch: 0, timer: 0, every: 0, swallow: false });
  const [panning, setPanning] = useState(false);
  const stopHold = () => {
    window.clearTimeout(g.current.timer);
    window.clearInterval(g.current.every);
    g.current.timer = 0;
    g.current.every = 0;
  };
  useEffect(() => stopHold, []);
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const st = g.current;
    if (ptrs.current.size === 1) {
      Object.assign(st, { sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: false, held: false, pinch: 0, swallow: false });
      if (armed && onTile && mode === 'raid') {
        st.timer = window.setTimeout(() => {
          st.held = true;
          fire(st.lx, st.ly);
          st.every = window.setInterval(() => fire(st.lx, st.ly), 180);
        }, 280);
      }
    } else if (ptrs.current.size === 2 && zoomable) {
      stopHold();
      st.moved = true;
      const [p1, p2] = [...ptrs.current.values()];
      st.pinch = Math.hypot(p1!.x - p2!.x, p1!.y - p2!.y);
    }
  };
  const onPtrMove = (e: PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const st = g.current;
    if (ptrs.current.size >= 2 && zoomable && st.pinch > 0) {
      const [p1, p2] = [...ptrs.current.values()];
      const d = Math.hypot(p1!.x - p2!.x, p1!.y - p2!.y);
      if (d > 0) zoomAt((p1!.x + p2!.x) / 2, (p1!.y + p2!.y) / 2, d / st.pinch);
      st.pinch = d;
      return;
    }
    const dx = e.clientX - st.lx;
    const dy = e.clientY - st.ly;
    st.lx = e.clientX;
    st.ly = e.clientY;
    if (!st.moved && Math.hypot(e.clientX - st.sx, e.clientY - st.sy) > 8) {
      st.moved = true;
      if (!st.held) stopHold();
    }
    if (st.moved && !st.held && zoomable && camRef.current.z > 1) {
      const c = camRef.current;
      setCam(fit(c.z, c.x + dx, c.y + dy, false));
      if (!panning) setPanning(true);
    }
  };
  const onUp = (e: PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size > 0) return;
    const st = g.current;
    stopHold();
    st.swallow = st.moved || st.held;
    if (panning) setPanning(false);
  };

  const interactive = !!onTile || !!onHover;
  const onMove = (e: MouseEvent) => {
    const t = tileAt(e);
    if (t?.x === hover?.x && t?.y === hover?.y) return;
    setHover(t);
    onHover?.(t);
  };

  // Range ring for the picked defense while building.
  const sel = mode === 'edit' && selectedId != null ? live.find((b) => b.id === selectedId) : undefined;
  const selDef = sel ? BUILDINGS[sel.kind] : null;
  const ring = (r: number, min = false) =>
    sel && selDef ? (
      <span
        className={`sg-range ${min ? 'sg-range--min' : ''}`}
        style={{
          left: left((sel.x + selDef.size / 2) * UNIT, (sel.y + selDef.size / 2) * UNIT),
          top: top((sel.x + selDef.size / 2) * UNIT, (sel.y + selDef.size / 2) * UNIT),
          width: `${((2 * r * Math.SQRT2) / SPAN) * 100}%`,
          height: `${((2 * r * Math.SQRT2) / SPAN) * 100}%`,
        }}
      />
    ) : null;

  return (
    <div
      ref={sceneRef}
      className={`sg-scene sg-scene--${size} sg-scene--${mode} ${interactive ? 'sg-scene--interactive' : ''} ${armed ? 'sg-scene--armed' : ''} ${shake ? 'sg-scene--shake' : ''} ${quake ? 'sg-scene--quake' : ''} ${panning ? 'sg-scene--panning' : ''}`}
      aria-label={label}
      onPointerDown={onTile || zoomable ? onDown : undefined}
      onPointerMove={onTile || zoomable ? onPtrMove : undefined}
      onPointerUp={onTile || zoomable ? onUp : undefined}
      onPointerCancel={onTile || zoomable ? onUp : undefined}
      onClick={
        onTile
          ? (e) => {
              if (g.current.swallow) {
                g.current.swallow = false;
                return;
              }
              fire(e.clientX, e.clientY);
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
      <div className={`sg-cam ${cam.ease ? 'sg-cam--ease' : ''}`} style={zoomable ? { transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})` } : undefined}>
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
          {selDef?.range ? ring(selDef.range) : null}
          {selDef?.minRange ? ring(selDef.minRange, true) : null}
          {frame && scorches.current.length > 0 && (
            <svg className="sg-scorches" viewBox={`0 0 ${SPAN} ${SPAN / 2}`} preserveAspectRatio="none" aria-hidden="true">
              {scorches.current.map((m) => (
                <g key={m.key} opacity={Math.max(0, 1 - (tick - m.tick) / 40)}>
                  <ellipse cx={m.x} cy={m.y} rx={m.r * 1.3} ry={m.r * 0.65} fill="rgba(40,24,12,0.45)" />
                  <ellipse cx={m.x} cy={m.y} rx={m.r * 0.75} ry={m.r * 0.37} fill="rgba(20,12,6,0.55)" />
                  {tick - m.tick < 14 && <ellipse cx={m.x} cy={m.y} rx={m.r * 0.45} ry={m.r * 0.22} fill="rgba(255,120,30,0.5)" opacity={1 - (tick - m.tick) / 14} />}
                </g>
              ))}
            </svg>
          )}
          <Scenery seed={seed} />
          {live.map((b) => (
            <BuildingSprite
              key={b.id}
              b={b}
              tick={tick}
              units={units}
              selected={selectedId === b.id}
              hidden={isTrap(b.kind) && !revealTraps}
              struck={struck.has(b.id)}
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
            u.alive || (u.diedAt !== null && tick - u.diedAt < 8) ? <UnitSprite key={u.id} u={u} hero={attackerHero ?? null} tick={tick} /> : null,
          )}
          {frame &&
            pops.current.map((p) => (
              <span
                key={p.key}
                className={`sg-num ${p.n > 0 ? 'sg-num--heal' : ''}`}
                style={{ left: left(p.x, p.y), top: top(p.x, p.y), ['--lift' as string]: p.lift }}
              >
                {p.n > 0 ? `+${p.n}` : p.n}
              </span>
            ))}
          {ripples.map((r) => (
            <span key={r.id} className={`sg-ripple ${r.ok ? '' : 'sg-ripple--bad'}`} style={{ left: left(r.x, r.y), top: top(r.x, r.y) }} />
          ))}
          {frame && (
            <svg className="sg-shots" viewBox={`0 0 ${SPAN} ${SPAN / 2}`} preserveAspectRatio="none" aria-hidden="true">
              {frame.sim.buildings.map((b) => {
                if (!b.alive || b.target == null || !MUZZLE[b.kind]) return null;
                const u = units?.get(b.target);
                if (!u || !u.alive) return null;
                const [ax, ay] = proj(b.cx, b.cy);
                const [ux, uy] = proj(u.x, u.y);
                return <AimLine key={`aim${b.id}`} kind={b.kind} from={[ax, ay - MUZZLE[b.kind]! * 40]} to={[ux, uy - (u.air ? AIR_LIFT : 120)]} />;
              })}
              {frame.shots.map((s) => (
                <ShotMark key={s.key} s={s} age={tick - s.tick} shooter={s.by === 'unit' || s.by === 'guard' ? shooterOf(s) : null} />
              ))}
            </svg>
          )}
        </div>
      </div>

      {zoomable && (
        <div className="sg-zoom" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => zoomBy(1.3)} aria-label="Zoom in">
            +
          </button>
          <button type="button" onClick={() => zoomBy(1 / 1.3)} aria-label="Zoom out">
            −
          </button>
          {cam.z > 1 && (
            <button type="button" onClick={() => setCam({ z: 1, x: 0, y: 0, ease: true })} aria-label="Reset view">
              ⟲
            </button>
          )}
        </div>
      )}
      {mode !== 'edit' && attackerHero && (
        <span className="sg-scene__tag" style={{ background: HEROES[attackerHero].color, color: HEROES[attackerHero].ink }}>
          {label}
        </span>
      )}
      {banner && (
        <span key={banner.tick} className="sg-milestone">
          {banner.text}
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
