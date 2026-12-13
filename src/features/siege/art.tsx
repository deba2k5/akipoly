import { memo, type ReactNode } from 'react';
import { TROOP_RIGS } from './troops';
import { TroopFx } from './troopFx';
import { ensureArtDefs } from './artDefs';
import type { BuildingKind, TroopKind } from '../../../backend/src/shared/siege';

/*
 * Isometric building and troop art, drawn as SVG.
 *
 * Buildings use the viewBox "-50 -130 100 160": the footprint is the 2:1 diamond
 * (0,-25) (50,0) (0,25) (-50,0) centred on (0,0), so one art unit is 1/100 of the
 * footprint's on-screen width. Troops use "-20 -46 40 50" with their feet on (0,0).
 */

export const BUILDING_VIEWBOX = '-50 -130 100 160';
/** Fraction of the art's height that sits below the anchor (for CSS placement). */
export const BUILDING_BELOW = 30 / 160;
export const TROOP_VIEWBOX = '-20 -46 40 50';
export const TROOP_BELOW = 4 / 50;

/** How tall each building's art reaches above its anchor, in art units. */
export const ART_TOP: Record<BuildingKind, number> = {
  core: 98,
  mine: 60,
  cannon: 46,
  coil: 86,
  lance: 100,
  mortar: 40,
  flak: 62,
  prism: 104,
  frost: 92,
  flame: 50,
  aegis: 76,
  wall: 50,
  trap: 14,
  airmine: 40,
  hangar: 66,
};

/** Where shots leave each defense, in art units above the anchor. */
export const MUZZLE: Partial<Record<BuildingKind, number>> = { cannon: 26, coil: 74, lance: 84, mortar: 34, flak: 44, prism: 82, frost: 74, flame: 30 };

const INK = '#2a1d14';
const SW = 1.05;

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => {
    const out = amt < 0 ? v * (1 + amt) : v + (255 - v) * amt;
    return Math.max(0, Math.min(255, Math.round(out)));
  };
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const pts = (p: [number, number][]) => p.map(([x, y]) => `${x},${y}`).join(' ');

/**
 * An isometric box standing on (x, y): half-width a (screen units), height h.
 * Faces get the shared lighting gradients; `bricks` scores the walls with
 * staggered stone courses.
 */
function Box({ x = 0, y = 0, a, h, c, top, bricks = false, children }: { x?: number; y?: number; a: number; h: number; c: string; top?: string; bricks?: boolean; children?: ReactNode }) {
  const b = a / 2;
  const L = pts([[x - a, y - h], [x, y + b - h], [x, y + b], [x - a, y]]);
  const R = pts([[x, y + b - h], [x + a, y - h], [x + a, y], [x, y + b]]);
  const T = pts([[x, y - b - h], [x + a, y - h], [x, y + b - h], [x - a, y - h]]);
  const courses: ReactNode[] = [];
  if (bricks && h >= 10) {
    const rows = Math.max(2, Math.round(h / 7));
    for (let i = 1; i < rows; i++) {
      const k = (h * i) / rows;
      courses.push(<polyline key={`c${i}`} points={pts([[x - a, y - k], [x, y + b - k], [x + a, y - k]])} fill="none" stroke="rgba(40,28,18,0.32)" strokeWidth={0.7} />);
      const step = a / 3;
      for (let j = 0; j < 3; j++) {
        const off = (i % 2 ? 0.5 : 0) * step + j * step + step * 0.25;
        if (off >= a - 1) continue;
        const lx = x - a + off;
        const ly = y - k + off / 2;
        courses.push(<line key={`l${i}-${j}`} x1={lx} y1={ly} x2={lx} y2={ly + h / rows} stroke="rgba(40,28,18,0.26)" strokeWidth={0.6} />);
        const rx = x + off;
        const ry = y + b - k - off / 2;
        courses.push(<line key={`r${i}-${j}`} x1={rx} y1={ry} x2={rx} y2={ry + h / rows} stroke="rgba(20,12,6,0.3)" strokeWidth={0.6} />);
      }
    }
  }
  return (
    <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
      <polygon points={L} fill={shade(c, -0.08)} />
      <polygon points={R} fill={shade(c, -0.32)} />
      <g stroke="none">
        <polygon points={L} fill="url(#ak-faceL)" />
        <polygon points={R} fill="url(#ak-faceR)" />
      </g>
      {courses}
      <polygon points={T} fill={top ?? shade(c, 0.16)} />
      <polygon points={T} fill="url(#ak-top)" stroke="none" />
      {/* bevel light along the lit front edges */}
      <polyline points={pts([[x - a + 1, y - h + 0.2], [x, y + b - h - 0.6], [x + a - 1, y - h + 0.2]])} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth={0.9} />
      <line x1={x} y1={y + b - h} x2={x} y2={y + b} stroke="rgba(255,255,255,0.22)" strokeWidth={0.8} />
      {children}
    </g>
  );
}

/** An upright cylinder standing on (x, y). */
function Cyl({ x = 0, y = 0, r, h, c, cap = true, bands = 0 }: { x?: number; y?: number; r: number; h: number; c: string; cap?: boolean; bands?: number }) {
  const ry = r / 2;
  const body = `M${x - r},${y - h} V${y} A${r},${ry} 0 0 0 ${x + r},${y} V${y - h} A${r},${ry} 0 0 1 ${x - r},${y - h} Z`;
  return (
    <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
      <path d={body} fill={shade(c, -0.12)} />
      <path d={body} fill="url(#ak-cyl)" stroke="none" />
      {Array.from({ length: bands }, (_, i) => {
        const by = y - (h * (i + 1)) / (bands + 1);
        return <path key={i} d={`M${x - r},${by} A${r},${ry} 0 0 0 ${x + r},${by}`} fill="none" stroke="rgba(30,20,12,0.35)" strokeWidth={0.8} />;
      })}
      {cap && (
        <>
          <ellipse cx={x} cy={y - h} rx={r} ry={ry} fill={shade(c, 0.14)} />
          <ellipse cx={x} cy={y - h} rx={r} ry={ry} fill="url(#ak-top)" stroke="none" />
        </>
      )}
    </g>
  );
}

function Cone({ x, y, r, h, c }: { x: number; y: number; r: number; h: number; c: string }) {
  const d = `M${x - r},${y} L${x},${y - h} L${x + r},${y} A${r},${r / 2} 0 0 1 ${x - r},${y} Z`;
  return (
    <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
      <path d={d} fill={c} />
      <path d={d} fill="url(#ak-cyl)" stroke="none" />
      {/* tile courses */}
      <path d={`M${x - r * 0.66},${y - h * 0.34} A${r * 0.66},${r * 0.33} 0 0 0 ${x + r * 0.66},${y - h * 0.34}`} fill="none" stroke="rgba(30,15,5,0.3)" strokeWidth={0.7} />
      <path d={`M${x - r * 0.34},${y - h * 0.66} A${r * 0.34},${r * 0.17} 0 0 0 ${x + r * 0.34},${y - h * 0.66}`} fill="none" stroke="rgba(30,15,5,0.3)" strokeWidth={0.7} />
      <circle cx={x} cy={y - h} r={Math.max(1.2, r * 0.14)} fill="url(#ak-gold)" stroke={INK} strokeWidth={0.6} />
    </g>
  );
}

function Shadow({ rx = 46, ry = 23, dx = 5 }: { rx?: number; ry?: number; dx?: number }) {
  return <ellipse cx={dx} cy={4} rx={rx * 1.12} ry={ry * 1.12} fill="url(#ak-shadow)" />;
}

/** A soft glowing light (lamps, crystals, cores). */
function Glow({ x, y, r, c, className }: { x: number; y: number; r: number; c: string; className?: string }) {
  return (
    <g className={className}>
      <circle cx={x} cy={y} r={r} fill={c} opacity={0.35} />
      <circle cx={x} cy={y} r={r} fill="url(#ak-glow)" opacity={0.9} />
    </g>
  );
}

/** A muzzle blast at (x, y): fireball, starburst and sparks. Plays once when mounted. */
function Blast({ x, y, r, sparks = 6 }: { x: number; y: number; r: number; sparks?: number }) {
  const star: [number, number][] = Array.from({ length: 16 }, (_, i) => {
    const a = (i * Math.PI) / 8;
    const d = i % 2 ? r * 0.45 : r * 1.25;
    return [x + Math.cos(a) * d, y + Math.sin(a) * d];
  });
  return (
    <g className="ak-blast" style={{ transformOrigin: `${x}px ${y}px` }}>
      <circle cx={x} cy={y} r={r * 1.7} fill="url(#ak-fire)" />
      <polygon points={pts(star)} fill="#fff6c8" opacity={0.95} />
      <circle cx={x} cy={y} r={r * 0.45} fill="#ffffff" />
      {Array.from({ length: sparks }, (_, i) => {
        const a = (i / sparks) * Math.PI * 2 + 0.3;
        return (
          <line
            key={i}
            x1={x + Math.cos(a) * r * 0.9}
            y1={y + Math.sin(a) * r * 0.9}
            x2={x + Math.cos(a) * r * 2.3}
            y2={y + Math.sin(a) * r * 2.3}
            stroke="#ffd54a"
            strokeWidth={1.2}
            strokeLinecap="round"
          />
        );
      })}
    </g>
  );
}

/** Gun smoke that billows out and drifts up. */
function Puffs({ at: list }: { at: [number, number, number][] }) {
  return (
    <g>
      {list.map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill="url(#ak-smoke)" className="ak-puff" style={{ transformOrigin: `${x}px ${y}px`, animationDelay: `${i * 45}ms` }} />
      ))}
    </g>
  );
}

/** A ring of dust kicked up around a gun's base when it fires. */
function DustRing({ x = 0, y, rx }: { x?: number; y: number; rx: number }) {
  return <ellipse cx={x} cy={y} rx={rx} ry={rx / 2} fill="none" stroke="rgba(235,220,190,0.85)" strokeWidth={3} className="ak-ring" style={{ transformOrigin: `${x}px ${y}px` }} />;
}

const STONE = '#9a917c';

// ------------------------------------------------------------------ buildings

/** A hipped (pyramid) roof over a box top of half-width a centred at (x, y), apex lifted by h. */
function HipRoof({ x = 0, y, a, h, c }: { x?: number; y: number; a: number; h: number; c: string }) {
  const b = a / 2;
  const apex: [number, number] = [x, y - h];
  const L = pts([[x - a - 3, y + 1], [x, y + b + 2.5], apex]);
  const R = pts([[x, y + b + 2.5], [x + a + 3, y + 1], apex]);
  const rows = 4;
  const tiles: ReactNode[] = [];
  for (let i = 1; i < rows; i++) {
    const f = i / rows;
    const side = y + 1 - (h + 1) * f;
    const front = y + b + 2.5 - (h + b + 1.5) * f;
    tiles.push(<polyline key={i} points={pts([[x - (a + 3) * (1 - f), side], [x, front], [x + (a + 3) * (1 - f), side]])} fill="none" stroke="rgba(20,10,4,0.35)" strokeWidth={0.8} />);
  }
  return (
    <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
      <polygon points={L} fill={shade(c, 0.05)} />
      <polygon points={R} fill={shade(c, -0.3)} />
      <polygon points={L} fill="url(#ak-top)" stroke="none" />
      <polygon points={R} fill="url(#ak-faceR)" stroke="none" />
      {tiles}
      <line x1={x} y1={y + b + 2.5} x2={apex[0]} y2={apex[1]} stroke="url(#ak-gold)" strokeWidth={2} />
      <polyline points={pts([[x - a - 3, y + 1], [x, y + b + 2.5], [x + a + 3, y + 1]])} fill="none" stroke="url(#ak-gold)" strokeWidth={1.8} />
    </g>
  );
}

function Core({ level }: { level: number }) {
  const wall = ['#d9cdb0', '#d4d6dc', '#cfd2e6'][level - 1]!;
  const roof = ['#a0522d', '#2f5fb8', '#6a2fb0'][level - 1]!;
  const cone = ['#b5562e', '#2a54a8', '#5b28a0'][level - 1]!;
  const gem = ['#ffd84a', '#5ee7ff', '#ff5ee8'][level - 1]!;
  const tower = (tx: number, ty: number, h: number) => (
    <g>
      <Cyl x={tx} y={ty} r={8.5} h={h} c={wall} bands={2} />
      {/* crenellations */}
      {[-6, -2, 2, 6].map((d) => (
        <rect key={d} x={tx + d - 1.6} y={ty - h - 3.4 + Math.abs(d) * 0.18} width={3.2} height={3.4} fill={shade(wall, d > 0 ? -0.25 : 0)} stroke={INK} strokeWidth={0.6} />
      ))}
      <Cone x={tx} y={ty - h - 1} r={10.5} h={17} c={cone} />
      <rect x={tx - 1.6} y={ty - h * 0.55} width={3.2} height={5} rx={1.6} fill="#ffcf5a" stroke={INK} strokeWidth={0.6} />
    </g>
  );
  return (
    <>
      <Shadow rx={50} ry={25} />
      {/* paved plinth with front steps */}
      <Box a={47} h={9} c="#a59a84" top="#cbbf9f" bricks />
      <Box y={17} a={11} h={5} c="#a59a84" top="#d6cba9" />
      <Box y={21} a={8} h={2.5} c="#a59a84" top="#d6cba9" />
      {tower(0, -26, 34)}
      {/* the keep */}
      <Box y={-9} a={29} h={30} c={wall} bricks>
        {/* gate arch with wooden doors and gold trim */}
        <path d="M-17,-7 L-17,-19 Q-12,-27 -6,-14 L-6,-2 Z" fill="#3e2716" />
        <path d="M-17,-7 L-17,-19 Q-12,-27 -6,-14 L-6,-2" fill="none" stroke="url(#ak-gold)" strokeWidth={1.6} />
        <line x1={-11.5} y1={-21} x2={-11.5} y2={-4.5} stroke="#24160c" strokeWidth={0.8} />
        {/* lit windows */}
        <path d="M-26,-23 L-22,-21 L-22,-27 L-26,-29 Z" fill="#ffcf5a" stroke={INK} strokeWidth={0.6} />
        <path d="M8,-6 L12,-8 L12,-15 L8,-13 Z" fill="#ffcf5a" stroke={INK} strokeWidth={0.6} />
        <path d="M18,-11 L22,-13 L22,-20 L18,-18 Z" fill="#ffcf5a" stroke={INK} strokeWidth={0.6} />
        {/* hanging banner */}
        <path d="M2,-12 L7,-14.5 L7,-1 L4.5,-3.5 L2,1.5 Z" fill={roof} stroke={INK} strokeWidth={0.7} />
        <circle cx={4.5} cy={-8} r={1.4} fill="url(#ak-gold)" />
      </Box>
      <HipRoof y={-39} a={29} h={30} c={roof} />
      {tower(-31, -9, 30)}
      {tower(31, -9, 30)}
      {/* the Omega crystal floats over the roof */}
      <g className="sg-art-bob">
        <Glow x={0} y={-80} r={14 + level * 2} c={gem} className="sg-art-pulse" />
        <polygon points={pts([[0, -96], [7, -82], [0, -70], [-7, -82]])} fill={gem} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <polygon points={pts([[0, -96], [7, -82], [0, -70]])} fill="rgba(0,0,0,0.22)" />
        <polygon points={pts([[0, -96], [-7, -82], [-2, -82]])} fill="rgba(255,255,255,0.7)" />
      </g>
      {level >= 3 && <ellipse cx={0} cy={-80} rx={20} ry={7} fill="none" stroke="url(#ak-gold)" strokeWidth={1.8} className="sg-art-spin" />}
      {level >= 2 && (
        <>
          <line x1={-31} y1={-56} x2={-31} y2={-70} stroke={INK} strokeWidth={1.2} />
          <path d="M-31,-70 Q-25,-72 -19,-68 Q-25,-66 -31,-64 Z" fill={roof} stroke={INK} strokeWidth={0.8} className="sg-art-flag" />
          <line x1={31} y1={-56} x2={31} y2={-70} stroke={INK} strokeWidth={1.2} />
          <path d="M31,-70 Q37,-72 43,-68 Q37,-66 31,-64 Z" fill={roof} stroke={INK} strokeWidth={0.8} className="sg-art-flag" />
        </>
      )}
    </>
  );
}

/** A wooden beam between two points. */
function Post({ x1, y1, x2, y2, w = 2.6, c = '#8b5e34' }: { x1: number; y1: number; x2: number; y2: number; w?: number; c?: string }) {
  return (
    <g strokeLinecap="round">
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={INK} strokeWidth={w + 1.8} />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={c} strokeWidth={w} />
      <line x1={x1 - w * 0.25} y1={y1} x2={x2 - w * 0.25} y2={y2} stroke="rgba(255,255,255,0.25)" strokeWidth={w * 0.3} />
    </g>
  );
}

/** A glowing crystal shard standing on (x, y). */
function Shard({ x, y, h, w, c }: { x: number; y: number; h: number; w: number; c: string }) {
  return (
    <g>
      <polygon points={pts([[x - w, y - h * 0.35], [x, y - h], [x + w, y - h * 0.35], [x, y]])} fill={c} stroke={INK} strokeWidth={0.8} strokeLinejoin="round" />
      <polygon points={pts([[x, y - h], [x + w, y - h * 0.35], [x, y]])} fill="rgba(0,0,0,0.25)" />
      <polygon points={pts([[x - w * 0.6, y - h * 0.4], [x - w * 0.1, y - h * 0.9], [x - w * 0.2, y - h * 0.3]])} fill="rgba(255,255,255,0.65)" />
    </g>
  );
}

function Mine({ level }: { level: number }) {
  const glow = ['#b388ff', '#9c6bff', '#e040fb'][level - 1]!;
  const trim = level === 3 ? 'url(#ak-gold)' : '#6b4423';
  const ties = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => [-34 + 38 * t, -6 + 19 * t] as const);
  return (
    <>
      <Shadow rx={46} ry={23} />
      <Box a={44} h={5} c="#8f8676" top="#a99f88" bricks />
      {/* cart track */}
      {ties.map(([x, y], i) => (
        <line key={i} x1={x - 2} y1={y + 1} x2={x + 8} y2={y - 4} stroke="#5d3f24" strokeWidth={2.2} />
      ))}
      <path d="M-34,-6 L4,13 M-28,-9 L10,10" stroke="#3b3a3e" strokeWidth={1.4} fill="none" />
      <path d="M-34,-6.8 L4,12.2 M-28,-9.8 L10,9.2" stroke="#c9ccd2" strokeWidth={0.6} fill="none" />
      {/* the shaft and its headframe */}
      <ellipse cx={-14} cy={-12} rx={9} ry={4.5} fill="#1b1020" stroke={INK} strokeWidth={0.9} />
      <ellipse cx={-14} cy={-12} rx={7} ry={3.2} fill={glow} opacity={0.55} className="sg-art-pulse" />
      <Post x1={-14} y1={-19} x2={-14} y2={-50} />
      <Post x1={-25} y1={-10} x2={-14} y2={-50} />
      <Post x1={-21} y1={-26} x2={-7} y2={-26} w={1.8} />
      <line x1={-14} y1={-44} x2={-14} y2={-13} stroke="#2b2118" strokeWidth={0.8} />
      <line x1={-9} y1={-53} x2={9} y2={-30} stroke="#2b2118" strokeWidth={0.8} />
      <g className="sg-art-spin" style={{ animationDuration: '2.4s' }}>
        <circle cx={-14} cy={-52} r={7} fill="none" stroke={INK} strokeWidth={3.2} />
        <circle cx={-14} cy={-52} r={7} fill="none" stroke={trim} strokeWidth={1.8} />
        <path d="M-21,-52 H-7 M-14,-59 V-45" stroke={trim} strokeWidth={1.2} />
      </g>
      <circle cx={-14} cy={-52} r={1.6} fill="url(#ak-gold)" stroke={INK} strokeWidth={0.5} />
      <Post x1={-3} y1={-10} x2={-14} y2={-50} />
      {/* winch shed */}
      <Box x={17} y={-9} a={17} h={15} c="#a77a4c">
        <path d="M22,-8 L30,-12 L30,-20 L22,-16 Z" fill="#3e2716" />
        <path d="M5,-15 L10,-12.5 L10,-18 L5,-20.5 Z" fill="#ffcf5a" stroke={INK} strokeWidth={0.5} />
      </Box>
      <HipRoof x={17} y={-24} a={17} h={11} c="#5d6b78" />
      {/* loaded ore cart */}
      <Box x={-4} y={7} a={8} h={6} c="#5a5f68" />
      <Shard x={-6} y={1} h={8} w={2.6} c={glow} />
      <Shard x={-2} y={2} h={6} w={2.2} c={shade(glow, 0.3)} />
      <circle cx={-10} cy={6} r={1.6} fill="#222" />
      <circle cx={2} cy={12} r={1.6} fill="#222" />
      {/* crystal vein breaking the surface */}
      <g className={level >= 2 ? 'sg-art-bob' : undefined}>
        <Glow x={28} y={-6} r={10 + level * 2} c={glow} className="sg-art-pulse" />
        <Shard x={26} y={2} h={12 + level * 2} w={3.6} c={glow} />
        <Shard x={31} y={0} h={8 + level} w={2.8} c={shade(glow, 0.25)} />
        {level >= 2 && <Shard x={21} y={0} h={7} w={2.4} c={shade(glow, -0.1)} />}
      </g>
    </>
  );
}

function Cannon({ level, aim, firing, idle, shot = 0 }: { level: number; aim: number; firing: boolean; idle?: boolean; shot?: number }) {
  const barrel = ['#9c6b3a', '#4b5058', '#2a2a33'][level - 1]!;
  const band = ['#6b4423', '#2b2e33', '#e0b400'][level - 1]!;
  const rad = (aim * Math.PI) / 180;
  const up = Math.sin(rad) < 0;
  const gun = (
    <g transform={`translate(0 -27) rotate(${aim}) scale(1 0.82)`}>
      <g className={idle ? 'sg-art-scan' : undefined}>
        <g key={firing ? `r${shot}` : 'r'} className={firing ? 'sg-art-recoil' : undefined}>
          <circle cx={-4} cy={0} r={9} fill={barrel} stroke={INK} strokeWidth={SW} />
          <circle cx={-4} cy={0} r={9} fill="url(#ak-ball)" />
          <circle cx={-13} cy={0} r={3} fill={band} stroke={INK} strokeWidth={0.8} />
          <path d="M-2,-9 L36,-6.5 L36,6.5 L-2,9 Z" fill={barrel} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M-2,-9 L36,-6.5 L36,6.5 L-2,9 Z" fill="url(#ak-metal)" />
          <rect x={6} y={-9.5} width={4} height={19} rx={1} fill={band} stroke={INK} strokeWidth={0.9} />
          <rect x={22} y={-8} width={3.5} height={16} rx={1} fill={band} stroke={INK} strokeWidth={0.9} />
          <path d="M34,-8 L44,-10 L44,10 L34,8 Z" fill={shade(barrel, -0.15)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M34,-8 L44,-10 L44,10 L34,8 Z" fill="url(#ak-metal)" />
          <ellipse cx={44} cy={0} rx={3} ry={8} fill="#120c08" />
          {firing && (
            <g key={shot}>
              <Blast x={53} y={0} r={9} sparks={7} />
              <path d="M44,-3.4 L78,0 L44,3.4 Z" fill="#fffbe0" className="ak-blast" style={{ transformOrigin: '44px 0px' }} />
              <Puffs at={[[60, -8, 8], [70, 6, 9], [82, -2, 11], [94, -8, 10]]} />
            </g>
          )}
        </g>
      </g>
    </g>
  );
  const rim = (x: number) => -12 + Math.sqrt(Math.max(0, 1 - (x / 37) ** 2)) * 18.5;
  return (
    <>
      <Shadow rx={44} ry={22} />
      {/* round stone emplacement */}
      <Cyl r={37} h={12} c="#9a917c" bands={1} />
      <ellipse cx={0} cy={-12} rx={30} ry={15} fill="#857b68" stroke={INK} strokeWidth={0.8} />
      <ellipse cx={0} cy={-12} rx={30} ry={15} fill="url(#ak-faceR)" />
      {level === 3 && <ellipse cx={0} cy={-12} rx={37} ry={18.5} fill="none" stroke="url(#ak-gold)" strokeWidth={1.6} />}
      {/* cannonball pile */}
      {[
        [-26, -12],
        [-20, -11],
        [-23, -15.5],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={3.2} fill="url(#ak-iron)" stroke={INK} strokeWidth={0.6} />
      ))}
      {up && gun}
      {/* wooden carriage on an iron turntable */}
      <Cyl y={-12} r={16} h={4} c="#4b5058" />
      <path d="M-12,-16 L-9,-33 L-2,-33 L2,-16 Z" fill="url(#ak-wood)" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <path d="M-2,-16 L2,-33 L9,-33 L12,-16 Z" fill="#5e3b1d" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <circle cx={-6} cy={-18} r={3.4} fill="#3b2a1a" stroke={INK} strokeWidth={0.8} />
      <circle cx={6} cy={-18} r={3.4} fill="#2b1d12" stroke={INK} strokeWidth={0.8} />
      {!up && gun}
      {firing && <DustRing key={`d${shot}`} y={-12} rx={36} />}
      {/* stone crenels along the front rim */}
      {[-30, -15, 0, 15, 30].map((x) => (
        <Box key={x} x={x} y={rim(x) + 2} a={4.5} h={5} c="#a59a84" />
      ))}
    </>
  );
}

function Coil({ level, firing, shot = 0 }: { level: number; firing: boolean; shot?: number }) {
  const orb = ['#4fc3d9', '#40c4ff', '#7cf7ff'][level - 1]!;
  const pylon = (x: number, y: number) => (
    <g key={`${x},${y}`}>
      <Cyl x={x} y={y} r={2.6} h={13} c="#5d6670" />
      <circle cx={x} cy={y - 14.5} r={2.4} fill={orb} stroke={INK} strokeWidth={0.6} className="sg-art-pulse" />
    </g>
  );
  return (
    <>
      <Shadow rx={38} ry={19} />
      <Box a={30} h={8} c="#7d7468" bricks />
      {pylon(0, -20)}
      {pylon(-20, -8)}
      <Cyl y={-8} r={11} h={8} c="#4f5a66" bands={1} />
      {/* copper-wound column with ceramic insulators */}
      <Cyl y={-16} r={6.5} h={46} c="#c07a3c" bands={8 + level * 2} />
      {[-28, -42, -56].map((y) => (
        <g key={y}>
          <ellipse cx={0} cy={y} rx={10} ry={4} fill="#ece6d4" stroke={INK} strokeWidth={0.8} />
          <ellipse cx={0} cy={y} rx={10} ry={4} fill="url(#ak-top)" />
        </g>
      ))}
      <ellipse cx={0} cy={-62} rx={13} ry={5} fill="none" stroke={INK} strokeWidth={3.4} />
      <ellipse cx={0} cy={-62} rx={13} ry={5} fill="none" stroke={level === 3 ? 'url(#ak-gold)' : '#c07a3c'} strokeWidth={2} />
      <Glow key={firing ? `f${shot}` : 'f'} x={0} y={-72} r={firing ? 26 + level * 2 : 15 + level * 2} c={orb} className={firing ? 'ak-blast' : 'sg-art-pulse'} />
      {firing && (
        <g key={`b${shot}`} className="ak-blast" style={{ transformOrigin: '0px -72px' }}>
          {[0, 72, 144, 216, 288].map((a) => (
            <polyline key={a} points="0,-72 6,-80 3,-86 10,-94" fill="none" stroke="#e0fbff" strokeWidth={1.4} transform={`rotate(${a} 0 -72)`} />
          ))}
        </g>
      )}
      <circle cx={0} cy={-72} r={8 + level} fill={orb} stroke={INK} strokeWidth={SW} />
      <circle cx={0} cy={-72} r={8 + level} fill="url(#ak-ball)" />
      <polyline points="-12,-80 -18,-86 -14,-90 -22,-96" fill="none" stroke="#e0fbff" strokeWidth={1.6} className="sg-art-spark" />
      <polyline points="12,-66 19,-70 16,-76 24,-80" fill="none" stroke="#e0fbff" strokeWidth={1.6} className="sg-art-spark sg-art-spark--b" />
      <polyline points="-20,-23 -12,-30 -14,-36 -6,-44" fill="none" stroke="#b3f5ff" strokeWidth={1} className="sg-art-spark sg-art-spark--b" />
      {pylon(20, -8)}
      {pylon(0, 4)}
    </>
  );
}

function Lance({ level, aim, firing, idle, shot = 0 }: { level: number; aim: number; firing: boolean; idle?: boolean; shot?: number }) {
  const wood = ['#8b5e34', '#7a5634', '#5b4a3a'][level - 1]!;
  const arms = level === 3 ? 'url(#ak-gold)' : level === 2 ? '#9aa3ad' : '#a0662f';
  return (
    <>
      <Shadow rx={36} ry={18} dx={8} />
      <Box a={30} h={7} c="#8f8676" bricks />
      {/* four-legged watchtower */}
      <Post x1={0} y1={-21} x2={0} y2={-74} c={shade(wood, -0.25)} />
      <Post x1={-17} y1={-8} x2={-10} y2={-70} c={wood} />
      <Post x1={17} y1={-8} x2={10} y2={-70} c={shade(wood, -0.15)} />
      {[-26, -48].map((y) => {
        const k = (-8 - y) / 62;
        const xl = -17 + 7 * k;
        return (
          <g key={y}>
            <Post x1={xl} y1={y} x2={0} y2={y + 8 - k * 4} w={1.6} c={wood} />
            <Post x1={0} y1={y + 8 - k * 4} x2={-xl} y2={y} w={1.6} c={shade(wood, -0.15)} />
          </g>
        );
      })}
      <Post x1={-17} y1={-8} x2={0} y2={-56} w={1.4} c={shade(wood, -0.1)} />
      <Post x1={0} y1={6} x2={0} y2={-66} c={wood} />
      {/* plank platform with a rail */}
      <Box y={-66} a={19} h={5} c={wood} top={shade(wood, 0.25)} />
      {[
        [-19, -71],
        [19, -71],
        [0, -61.5],
      ].map(([x, y]) => (
        <Post key={x} x1={x!} y1={y!} x2={x!} y2={y! - 6} w={1.4} c={wood} />
      ))}
      <polyline points="-19,-77 0,-67.5 19,-77" fill="none" stroke={INK} strokeWidth={2.4} />
      <polyline points="-19,-77 0,-67.5 19,-77" fill="none" stroke={shade(wood, 0.2)} strokeWidth={1.2} />
      {/* the ballista turns to aim */}
      <g transform={`translate(0 -82) rotate(${aim}) scale(1 0.8)`}>
        <g className={idle ? 'sg-art-scan' : undefined}>
          <g key={firing ? `r${shot}` : 'r'} className={firing ? 'sg-art-recoil' : undefined}>
            <rect x={-12} y={-3.2} width={26} height={6.4} rx={1.5} fill="url(#ak-wood)" stroke={INK} strokeWidth={1.1} />
            <circle cx={-9} cy={0} r={3.4} fill="#4b5058" stroke={INK} strokeWidth={0.8} />
            <path d="M8,-21 Q16,-12 9,-2 M8,21 Q16,12 9,2" fill="none" stroke={INK} strokeWidth={4.2} strokeLinecap="round" />
            <path d="M8,-21 Q16,-12 9,-2 M8,21 Q16,12 9,2" fill="none" stroke={arms} strokeWidth={2.4} strokeLinecap="round" />
            <path d={firing ? 'M8,-21 L10,0 L8,21' : 'M8,-21 L-6,0 L8,21'} fill="none" stroke="#f5f0e0" strokeWidth={0.8} />
            {firing && (
              <g key={shot}>
                <Puffs at={[[18, -4, 5], [22, 4, 4]]} />
                <path d="M10,-8 L22,0 L10,8" fill="none" stroke="#fff6c8" strokeWidth={1.4} className="ak-blast" style={{ transformOrigin: '10px 0px' }} />
              </g>
            )}
            {!firing && (
              <g>
                <line x1={-6} y1={0} x2={24} y2={0} stroke="#6d4424" strokeWidth={2} />
                <polygon points="24,-2.6 31,0 24,2.6" fill="url(#ak-steel)" stroke={INK} strokeWidth={0.6} />
                <path d="M-6,0 l-3,-2.4 M-6,0 l-3,2.4" stroke="#ffd54a" strokeWidth={1.2} />
              </g>
            )}
          </g>
        </g>
      </g>
      <line x1={19} y1={-77} x2={19} y2={-94} stroke={INK} strokeWidth={1.2} />
      <path d="M19,-94 Q25,-96 31,-92 Q25,-90 19,-88 Z" fill="#d8402f" stroke={INK} strokeWidth={0.7} className="sg-art-flag" />
    </>
  );
}

function Wall({ level }: { level: number }) {
  const c = ['#b8ae97', '#9aa1ad', '#6c7286'][level - 1]!;
  return (
    <>
      <Shadow rx={46} ry={23} dx={3} />
      <Box a={46} h={19} c={c} bricks />
      <Box y={-19} a={49} h={4} c={shade(c, 0.12)} />
      {level >= 2 && (
        <>
          <Box x={-24} y={-23} a={11} h={7} c={shade(c, 0.05)} />
          <Box x={24} y={-23} a={11} h={7} c={shade(c, 0.05)} />
        </>
      )}
      {level >= 3 && (
        <>
          <line x1={-46} y1={-9} x2={0} y2={14} stroke="#4fc3d9" strokeWidth={2.2} className="sg-art-pulse" />
          <line x1={0} y1={14} x2={46} y2={-9} stroke="#4fc3d9" strokeWidth={2.2} className="sg-art-pulse" />
          <polyline points="-49,-23 0,1.5 49,-23" fill="none" stroke="url(#ak-gold)" strokeWidth={1.4} />
        </>
      )}
      {/* capstone joints */}
      <path d="M-24.5,-35.25 L24.5,-10.75 M24.5,-35.25 L-24.5,-10.75" stroke="rgba(40,28,18,0.25)" strokeWidth={0.8} />
      {/* moss on the lit face */}
      <path d="M-40,-3 q5,-3 10,0 q4,-2 7,1" fill="none" stroke="#6f8f3a" strokeWidth={2.2} strokeLinecap="round" opacity={0.8} />
    </>
  );
}

function Hangar({ level }: { level: number }) {
  const wood = ['#b07a45', '#a06e40', '#8d95a4'][level - 1]!;
  const roof = ['#3f8f3a', '#2f9e5a', '#1f6e4a'][level - 1]!;
  const ridgeL: [number, number] = [-16, -49];
  const ridgeR: [number, number] = [16, -33];
  const roofL = pts([[-35, -22], [-3, -6], ridgeR, ridgeL]);
  const gable = pts([[-3, -6], [35, -24], ridgeR]);
  return (
    <>
      <Shadow rx={46} ry={23} />
      <Box a={43} h={6} c="#a59a84" top="#c9bc9a" bricks />
      {/* stone footing, timber-framed walls */}
      <Box y={-6} a={32} h={6} c="#9b9283" bricks />
      <Box y={-12} a={32} h={13} c={wood}>
        {/* timber frame */}
        {[-30, -18, -6].map((x) => (
          <line key={x} x1={x} y1={-12 + (x + 32) / 2 - 12.5} x2={x} y2={-12 + (x + 32) / 2 - 0.5} stroke="#4a2e16" strokeWidth={1.4} />
        ))}
        <polyline points={pts([[-32, -24.5], [0, -8.5]])} fill="none" stroke="#4a2e16" strokeWidth={1.4} />
        <path d="M-27,-20 L-21,-17 L-21,-22 L-27,-25 Z" fill="#ffcf5a" stroke={INK} strokeWidth={0.6} />
        <path d="M-15,-14 L-9,-11 L-9,-16 L-15,-19 Z" fill="#ffcf5a" stroke={INK} strokeWidth={0.6} />
        {/* big double door on the right face */}
        <path d="M8,-1 L24,-9 L24,-19 Q16,-24 8,-11 Z" fill="#3e2716" stroke={INK} strokeWidth={0.8} />
        <line x1={16} y1={-5} x2={16} y2={-18} stroke="#24160c" strokeWidth={0.8} />
        <path d="M8,-11 Q16,-24 24,-19" fill="none" stroke="url(#ak-gold)" strokeWidth={1.2} />
      </Box>
      {/* gabled tile roof */}
      <polygon points={gable} fill={shade(wood, 0.1)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={gable} fill="url(#ak-faceR)" />
      <circle cx={17} cy={-22} r={2.6} fill="#ffcf5a" stroke={INK} strokeWidth={0.6} />
      <polygon points={roofL} fill={roof} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={roofL} fill="url(#ak-top)" />
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={-35 + 19 * f} y1={-22 - 27 * f} x2={-3 + 19 * f} y2={-6 - 27 * f} stroke="rgba(10,30,10,0.4)" strokeWidth={0.8} />
      ))}
      {[0.2, 0.4, 0.6, 0.8].map((f) => (
        <line key={`v${f}`} x1={-35 + 32 * f} y1={-22 + 16 * f} x2={-16 + 32 * f} y2={-49 + 16 * f} stroke="rgba(10,30,10,0.25)" strokeWidth={0.6} />
      ))}
      <line x1={ridgeL[0]} y1={ridgeL[1]} x2={ridgeR[0]} y2={ridgeR[1]} stroke={level === 3 ? 'url(#ak-gold)' : shade(roof, -0.35)} strokeWidth={2.6} strokeLinecap="round" />
      {/* crossed-swords banner */}
      <line x1={-16} y1={-49} x2={-16} y2={-70} stroke={INK} strokeWidth={1.4} />
      <path d="M-16,-70 Q-8,-72 -2,-67 Q-8,-64 -16,-61 Z" fill="#d8402f" stroke={INK} strokeWidth={0.8} className="sg-art-flag" />
      <circle cx={-16} cy={-71} r={1.6} fill="url(#ak-gold)" />
    </>
  );
}

function Mortar({ level, aim, firing, shot = 0 }: { level: number; aim: number; firing: boolean; shot?: number }) {
  const tube = ['#5d4037', '#4b5058', '#2b2b38'][level - 1]!;
  const band = ['#b87333', '#a0a6ae', '#e0b400'][level - 1]!;
  const lean = Math.cos((aim * Math.PI) / 180) * 14;
  const bag = (x: number) => -9 + Math.sqrt(Math.max(0, 1 - (x / 38) ** 2)) * 17;
  return (
    <>
      <Shadow rx={44} ry={22} />
      <Cyl r={38} h={9} c="#8a7f70" />
      <ellipse cx={0} cy={-9} rx={29} ry={13.5} fill="#4a3b2e" stroke={INK} strokeWidth={SW} />
      <ellipse cx={0} cy={-9} rx={29} ry={13.5} fill="url(#ak-faceR)" />
      {/* ammo crate with shells */}
      <Box x={-22} y={-10} a={7} h={5} c="#8b5e34" />
      <circle cx={-24} cy={-17} r={2.2} fill="url(#ak-iron)" />
      <circle cx={-20} cy={-16} r={2.2} fill="url(#ak-iron)" />
      <Cyl y={-9} r={13} h={3} c="#4b5058" />
      <g transform={`translate(0 -12) rotate(${lean})`}>
        <g key={firing ? `r${shot}` : 'r'} className={firing ? 'sg-art-recoil-y' : undefined} style={{ transformOrigin: '0px 3px' }}>
          <line x1={-10} y1={0} x2={-16} y2={8} stroke={INK} strokeWidth={2.4} />
          <line x1={10} y1={0} x2={16} y2={8} stroke={INK} strokeWidth={2.4} />
          <path d="M-13,3 L-11,-26 L11,-26 L13,3 Z" fill={tube} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M-13,3 L-11,-26 L11,-26 L13,3 Z" fill="url(#ak-cyl)" />
          <rect x={-13} y={-6} width={26} height={4} rx={1} fill={band} stroke={INK} strokeWidth={0.8} />
          <rect x={-12} y={-18} width={24} height={3.4} rx={1} fill={band} stroke={INK} strokeWidth={0.8} />
          <ellipse cx={0} cy={-26} rx={12.5} ry={5} fill={shade(tube, -0.15)} stroke={INK} strokeWidth={SW} />
          <ellipse cx={0} cy={-26} rx={8} ry={3} fill="#120c08" />
          {firing && (
            <g key={shot}>
              <ellipse cx={0} cy={-44} rx={11} ry={22} fill="url(#ak-fire)" className="ak-blast" style={{ transformOrigin: '0px -27px' }} />
              <Blast x={0} y={-31} r={10} sparks={9} />
              <ellipse cx={0} cy={-50} rx={14} ry={5} fill="none" stroke="rgba(232,228,220,0.95)" strokeWidth={4.5} className="ak-smokering" style={{ transformOrigin: '0px -50px' }} />
              <Puffs at={[[0, -60, 11], [-10, -50, 9], [10, -52, 9], [0, -72, 8]]} />
            </g>
          )}
        </g>
      </g>
      {firing && (
        <g key={`d${shot}`}>
          <DustRing y={-9} rx={34} />
          <DustRing y={-9} rx={44} />
        </g>
      )}
      {/* sandbag rim in front */}
      {[-32, -20, -8, 4, 16, 28].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy={bag(x)} rx={7.4} ry={4.2} fill="#cdb98f" stroke={INK} strokeWidth={0.8} />
          <ellipse cx={x} cy={bag(x)} rx={7.4} ry={4.2} fill="url(#ak-ball)" />
        </g>
      ))}
    </>
  );
}

function Trap({ level }: { level: number }) {
  return (
    <>
      <ellipse cx={0} cy={1} rx={30} ry={14} fill="#6b4f33" opacity={0.55} />
      <ellipse cx={0} cy={0} rx={23} ry={10.5} fill="#7a5c3c" stroke={INK} strokeWidth={0.9} />
      <polygon points="0,-8 16,0 0,8 -16,0" fill="#6b6f78" stroke={INK} strokeWidth={SW} />
      <polygon points="0,-8 16,0 0,8 -16,0" fill="url(#ak-metal)" />
      <path d="M-6,-2 l3,-3 l3,3 l3,-3 l3,3" fill="none" stroke="#c9ccd2" strokeWidth={1.1} />
      {[
        [-20, -3],
        [20, -3],
        [-10, 7],
        [10, 7],
        [0, -9],
      ].map(([x, y]) => (
        <polygon key={`${x},${y}`} points={`${x! - 1.6},${y} ${x},${y! - 5} ${x! + 1.6},${y}`} fill="url(#ak-steel)" stroke={INK} strokeWidth={0.5} />
      ))}
      <circle cx={0} cy={-3} r={2.6 + level} fill="#ff2e2e" stroke={INK} strokeWidth={0.8} className="sg-art-pulse" />
      <circle cx={-0.8} cy={-4} r={1} fill="#fff" opacity={0.8} />
    </>
  );
}

function Flak({ level, aim, firing, idle, shot = 0 }: { level: number; aim: number; firing: boolean; idle?: boolean; shot?: number }) {
  const steel = ['#7d8590', '#5c6673', '#3b4250'][level - 1]!;
  const trim = ['#e0a82e', '#ffcf1a', '#ff6b4a'][level - 1]!;
  const rad = (aim * Math.PI) / 180;
  const bx = Math.cos(rad) * 20;
  const by = Math.sin(rad) * 9 - 28;
  const barrel = (off: number) => (
    <g key={off}>
      <line x1={off} y1={-32} x2={off + bx} y2={-32 + by} stroke={INK} strokeWidth={6.4} strokeLinecap="round" />
      <line x1={off} y1={-32} x2={off + bx} y2={-32 + by} stroke={steel} strokeWidth={4} strokeLinecap="round" />
      <line x1={off - 0.8} y1={-32.6} x2={off + bx - 0.8} y2={-32.6 + by} stroke="rgba(255,255,255,0.35)" strokeWidth={1.2} />
      <circle cx={off + bx} cy={-32 + by} r={3.2} fill={shade(steel, -0.3)} stroke={INK} strokeWidth={0.8} />
    </g>
  );
  return (
    <>
      <Shadow rx={42} ry={21} />
      <Box a={40} h={8} c="#8f8676" bricks />
      <Box x={-26} y={-8} a={8} h={7} c="#5d7a33" />
      <Box x={-12} y={-1} a={6} h={5} c="#5d7a33" />
      <Cyl y={-8} r={17} h={10} c={steel} bands={1} />
      <rect x={-17} y={-15} width={34} height={2.6} fill={trim} stroke={INK} strokeWidth={0.6} />
      {level >= 2 && (
        <g>
          <line x1={24} y1={-12} x2={24} y2={-24} stroke={INK} strokeWidth={1.4} />
          <path d="M18,-30 Q24,-22 31,-27 Q25,-33 18,-30 Z" fill="#cfd8e0" stroke={INK} strokeWidth={0.8} />
          <circle cx={24.5} cy={-28} r={1.2} fill="#ff2e2e" className="sg-art-pulse" />
        </g>
      )}
      <g className={idle ? 'sg-art-scan' : undefined} style={{ transformOrigin: '0px -32px' }}>
        <g key={firing ? `r${shot}` : 'r'} className={firing ? 'sg-art-recoil-y' : undefined} style={{ transformOrigin: '0px -32px' }}>
          {barrel(-6)}
          {barrel(6)}
        </g>
      </g>
      {/* armoured gun house */}
      <Box y={-18} a={12} h={11} c={shade(steel, 0.12)}>
        <path d="M-8,-23 L-3,-20.5 L-3,-24 L-8,-26.5 Z" fill="#101418" />
      </Box>
      {firing && (
        <g key={shot}>
          <Blast x={-6 + bx * 1.15} y={-32 + by * 1.15} r={6} sparks={5} />
          <Blast x={6 + bx * 1.15} y={-32 + by * 1.15} r={6} sparks={5} />
          <Puffs at={[[-6 + bx * 1.4, -36 + by * 1.4, 6], [6 + bx * 1.4, -36 + by * 1.4, 6]]} />
          {[0, 1].map((i) => (
            <rect key={i} x={12 + i * 3} y={-27 - i * 2} width={2.4} height={4.6} rx={0.8} fill="url(#ak-gold)" stroke={INK} strokeWidth={0.4} className="ak-casing" style={{ transformOrigin: `${13 + i * 3}px ${-25 - i * 2}px`, animationDelay: `${i * 70}ms` }} />
          ))}
        </g>
      )}
    </>
  );
}

function Prism({ level, firing, shot = 0 }: { level: number; firing: boolean; shot?: number }) {
  const glow = ['#e040fb', '#ff4fd8', '#ff2e8a'][level - 1]!;
  const h = 40 + level * 4;
  const pillar = (x: number, y: number) => (
    <g key={`${x},${y}`}>
      <Cyl x={x} y={y} r={2.8} h={18} c="#e6def8" />
      <circle cx={x} cy={y - 19} r={2} fill={glow} className="sg-art-pulse" />
    </g>
  );
  return (
    <>
      <Shadow rx={38} ry={19} />
      <Box a={30} h={8} c="#4a4360" bricks />
      <Box y={-8} a={22} h={6} c="#6a5f8c" top="#8e82b8" />
      <polyline points="-22,-14 0,-3 22,-14" fill="none" stroke="url(#ak-gold)" strokeWidth={1.4} />
      {pillar(0, -22)}
      {pillar(-15, -14)}
      {pillar(15, -14)}
      <ellipse cx={0} cy={-34} rx={16} ry={7} fill="none" stroke={glow} strokeWidth={1.6} opacity={0.8} className="sg-art-pulse" />
      <g className="sg-art-bob">
        <Glow key={firing ? `f${shot}` : 'f'} x={0} y={-30 - h / 2} r={firing ? 24 : 16} c={glow} className={firing ? 'ak-blast' : 'sg-art-pulse'} />
        <polygon points={pts([[0, -36 - h], [11, -30 - h / 2], [0, -32], [-11, -30 - h / 2]])} fill={shade(glow, 0.35)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <polygon points={pts([[0, -36 - h], [11, -30 - h / 2], [0, -32]])} fill={shade(glow, -0.15)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <polygon points={pts([[-4, -26 - h], [0, -32 - h * 0.85], [-2, -30 - h / 2]])} fill="#fffdf2" opacity={0.8} />
      </g>
      {Array.from({ length: level + 1 }, (_, i) => (
        <g key={i} className="sg-art-spin" style={{ transformOrigin: `0px ${-30 - h / 2}px`, animationDuration: `${2.2 + i * 0.7}s` }}>
          <polygon points={pts([[18 + i * 3, -30 - h / 2], [21 + i * 3, -35 - h / 2], [24 + i * 3, -30 - h / 2], [21 + i * 3, -26 - h / 2]])} fill={shade(glow, 0.2)} stroke={INK} strokeWidth={0.8} />
        </g>
      ))}
      {pillar(0, -6)}
    </>
  );
}

function Frost({ level, firing, shot = 0 }: { level: number; firing: boolean; shot?: number }) {
  const ice = ['#b3e5fc', '#81d4fa', '#4fc3f7'][level - 1]!;
  const L = pts([[-12, -8], [0, -2], [0, -53.5], [-5, -56]]);
  const R = pts([[0, -2], [12, -8], [5, -56], [0, -53.5]]);
  return (
    <>
      <Shadow rx={36} ry={18} />
      <Box a={30} h={8} c="#7d8a96" top="#f2f8ff" bricks />
      {/* the ice obelisk */}
      <polygon points={L} fill={shade(ice, 0.2)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={L} fill="url(#ak-faceL)" />
      <polygon points={R} fill={shade(ice, -0.25)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={R} fill="url(#ak-faceR)" />
      <path d="M-8,-14 L-4,-26 L-7,-34 L-3,-46 M5,-12 L3,-24 L7,-36" fill="none" stroke="#ffffff" strokeWidth={0.9} opacity={0.8} />
      <polygon points={pts([[-5, -56], [0, -58.5], [5, -56], [0, -53.5]])} fill="#ffffff" stroke={INK} strokeWidth={0.8} />
      {/* snow drifts */}
      <path d="M-24,-6 q6,-5 12,0 q4,-3 8,1 Z" fill="#ffffff" stroke={INK} strokeWidth={0.7} />
      <path d="M8,2 q5,-4 10,0 q4,-3 7,0 Z" fill="#ffffff" stroke={INK} strokeWidth={0.7} />
      {/* the crystal crown */}
      {firing && <circle key={`f${shot}`} cx={0} cy={-70} r={22} fill="none" stroke="#e1f5fe" strokeWidth={3} className="ak-ring" style={{ transformOrigin: '0px -70px' }} />}
      <g className="sg-art-bob">
        <Glow x={0} y={-70} r={14 + level * 2} c={ice} className="sg-art-pulse" />
        <polygon points={pts([[0, -90], [8, -64], [0, -56], [-8, -64]])} fill={ice} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <polygon points={pts([[0, -90], [8, -64], [0, -56]])} fill={shade(ice, -0.2)} />
        <polygon points={pts([[-9, -76], [-3, -60], [-10, -54], [-15, -62]])} fill={shade(ice, 0.25)} stroke={INK} strokeWidth={1} strokeLinejoin="round" />
        <polygon points={pts([[10, -74], [15, -62], [9, -54], [4, -61]])} fill={shade(ice, 0.1)} stroke={INK} strokeWidth={1} strokeLinejoin="round" />
        <polygon points={pts([[-2, -84], [1, -68], [-3, -66]])} fill="#ffffff" opacity={0.85} />
      </g>
      {Array.from({ length: level + 2 }, (_, i) => (
        <circle key={i} cx={-16 + i * 9} cy={-94 + (i % 2) * 8} r={1.6} fill="#ffffff" className="sg-art-spark" style={{ animationDelay: `${i * 130}ms` }} />
      ))}
    </>
  );
}

function Flame({ level, aim, firing, idle, shot = 0 }: { level: number; aim: number; firing: boolean; idle?: boolean; shot?: number }) {
  const metal = ['#6d4c41', '#5d6470', '#3b3b48'][level - 1]!;
  const rad = (aim * Math.PI) / 180;
  const nx = Math.cos(rad) * 22;
  const ny = Math.sin(rad) * 11 - 26;
  return (
    <>
      <Shadow rx={42} ry={21} />
      <Box a={40} h={6} c="#5d4a3e" bricks />
      {/* fuel tanks */}
      <Cyl x={-26} y={-4} r={5} h={12} c="#c0392b" bands={1} />
      <Cyl x={-17} y={1} r={5} h={12} c="#c0392b" bands={1} />
      {/* brick forge with a glowing mouth */}
      <Box y={-6} a={22} h={14} c="#9a4f35" bricks>
        <path d="M-17,-14 L-7,-9 L-7,-15 Q-12,-21 -17,-19 Z" fill="url(#ak-fire)" stroke={INK} strokeWidth={0.7} className="sg-art-pulse" />
      </Box>
      <Cyl x={13} y={-17} r={4} h={20} c="#6d4c41" bands={2} />
      <g className="sg-art-smoke sg-art-smoke--loop">
        <circle cx={14} cy={-42} r={5} fill="url(#ak-smoke)" />
        <circle cx={18} cy={-49} r={4} fill="url(#ak-smoke)" />
      </g>
      <Cyl y={-20} r={9} h={5} c={metal} />
      <rect x={-9} y={-24} width={18} height={2.4} fill="#ffb020" stroke={INK} strokeWidth={0.6} />
      <g className={idle ? 'sg-art-scan' : undefined} style={{ transformOrigin: '0px -26px' }}>
        <line x1={0} y1={-26} x2={nx} y2={ny} stroke={INK} strokeWidth={8.4} strokeLinecap="round" />
        <line x1={0} y1={-26} x2={nx} y2={ny} stroke={shade(metal, 0.2)} strokeWidth={5.4} strokeLinecap="round" />
        <circle cx={nx} cy={ny} r={4.4} fill="#2a1d14" />
        <circle cx={nx} cy={ny} r={2} fill="#ff7a1a" className="sg-art-pulse" />
      </g>
      {firing && (
        <g key={shot}>
          <Blast x={nx * 1.2} y={ny + (ny + 26) * 0.2} r={7} sparks={6} />
          {[1.45, 1.75, 2.05].map((f, i) => (
            <ellipse key={f} cx={nx * f} cy={-26 + (ny + 26) * f - i * 2} rx={10 + i * 3} ry={7 + i * 2} fill="url(#ak-fire)" className="ak-blast" style={{ transformOrigin: `${nx * f}px ${-26 + (ny + 26) * f}px`, animationDelay: `${i * 50}ms` }} />
          ))}
          <Puffs at={[[nx * 2.2, ny - 10, 8], [nx * 1.8, ny - 14, 7]]} />
        </g>
      )}
      {level >= 2 && <circle cx={0} cy={-27} r={1.6 + level * 0.5} fill="#ffcf5a" className="sg-art-pulse" />}
    </>
  );
}

function Aegis({ level }: { level: number }) {
  const c = ['#26c6da', '#00bcd4', '#18ffff'][level - 1]!;
  return (
    <>
      <Shadow rx={40} ry={20} />
      <Box a={34} h={8} c="#4f6470" bricks />
      <Cyl y={-8} r={16} h={7} c="#5f7a88" bands={1} />
      <Cyl y={-15} r={8} h={20} c="#8fa3b0" bands={2} />
      {/* three emitter prongs around a glowing core */}
      {[
        [-15, -50],
        [0, -54],
        [15, -50],
      ].map(([x, y]) => (
        <g key={x}>
          <path d={`M${x! * 0.3},-34 Q${x! * 0.9},-40 ${x},${y}`} fill="none" stroke={INK} strokeWidth={3.4} strokeLinecap="round" />
          <path d={`M${x! * 0.3},-34 Q${x! * 0.9},-40 ${x},${y}`} fill="none" stroke="url(#ak-steel)" strokeWidth={2} strokeLinecap="round" />
          <circle cx={x} cy={y} r={2.4} fill={c} stroke={INK} strokeWidth={0.6} className="sg-art-pulse" />
        </g>
      ))}
      <Glow x={0} y={-42} r={12 + level * 2} c={c} className="sg-art-pulse" />
      <circle cx={0} cy={-42} r={6} fill={c} stroke={INK} strokeWidth={SW} />
      <circle cx={0} cy={-42} r={6} fill="url(#ak-ball)" />
      <path d="M-36,-6 A36,44 0 0 1 36,-6" fill={c} fillOpacity={0.12 + level * 0.04} stroke={c} strokeWidth={1.8} strokeOpacity={0.85} className="sg-art-dome" />
      <path d="M-36,-6 A36,18 0 0 0 36,-6" fill="none" stroke={c} strokeWidth={1.2} strokeOpacity={0.6} strokeDasharray="4 3" />
      <path d="M-22,-36 A26,28 0 0 1 2,-48" fill="none" stroke="#ffffff" strokeWidth={2} strokeOpacity={0.6} />
    </>
  );
}

function SkyMine({ level }: { level: number }) {
  const c = ['#7c4dff', '#651fff', '#4a148c'][level - 1]!;
  return (
    <>
      <ellipse cx={0} cy={1} rx={14} ry={6} fill="url(#ak-shadow)" />
      <Cyl r={3.4} h={4} c="#4b5058" />
      <line x1={0} y1={-4} x2={0} y2={-20} stroke="#2a1d14" strokeWidth={0.9} strokeDasharray="2 1.6" />
      <g className="sg-art-bob">
        {[0, 45, 90, 135].map((a) => (
          <g key={a} transform={`rotate(${a} 0 -28)`}>
            <line x1={-16} y1={-28} x2={16} y2={-28} stroke={INK} strokeWidth={2.6} />
            <line x1={-16} y1={-28} x2={16} y2={-28} stroke="#c9ccd2" strokeWidth={1.2} />
          </g>
        ))}
        <circle cx={0} cy={-28} r={9 + level} fill={c} stroke={INK} strokeWidth={SW} />
        <circle cx={0} cy={-28} r={9 + level} fill="url(#ak-ball)" />
        <ellipse cx={0} cy={-28} rx={9 + level} ry={2.4} fill="none" stroke="url(#ak-gold)" strokeWidth={1.2} />
        <circle cx={0} cy={-28} r={2.6} fill="#ff2e2e" className="sg-art-pulse" />
      </g>
    </>
  );
}

function Crater({ fresh }: { fresh: boolean }) {
  return (
    <>
      <ellipse cx={0} cy={0} rx={30} ry={15} fill="rgba(60,40,22,0.65)" />
      <ellipse cx={0} cy={1} rx={18} ry={8} fill="rgba(20,12,8,0.75)" />
      {fresh && (
        <g className="sg-art-smoke">
          <circle cx={0} cy={-16} r={16} fill="url(#ak-fire)" />
          <circle cx={8} cy={-30} r={11} fill="url(#ak-smoke)" />
        </g>
      )}
    </>
  );
}

function Rubble({ big, fresh }: { big: boolean; fresh: boolean }) {
  const stones: [number, number, number, string][] = [
    [-18, -2, 9, '#8d8577'],
    [8, -8, 7, '#6d6559'],
    [16, 4, 10, '#9a917f'],
    [-4, 8, 6, '#5a524a'],
    [-26, 6, 5, '#7a7166'],
    [26, -4, 5, '#6d6559'],
    [-8, -10, 6, '#a39a86'],
  ];
  return (
    <g transform={big ? 'scale(1.1)' : undefined}>
      <ellipse cx={0} cy={1} rx={42} ry={21} fill="rgba(60,42,28,0.55)" />
      <line x1={-14} y1={-1} x2={12} y2={-14} stroke={INK} strokeWidth={3.4} />
      <line x1={-14} y1={-1} x2={12} y2={-14} stroke="#6b4423" strokeWidth={2} />
      {stones.map(([x, y, r, c], i) => {
        const p = pts([[x - r, y], [x - 2, y - r], [x + r, y - 2], [x + 1, y + r / 2]]);
        return (
          <g key={i}>
            <polygon points={p} fill={c} stroke={INK} strokeWidth={0.9} strokeLinejoin="round" />
            <polygon points={p} fill="url(#ak-top)" />
          </g>
        );
      })}
      {fresh && (
        <g className="sg-art-smoke">
          <circle cx={-6} cy={-14} r={12} fill="url(#ak-smoke)" />
          <circle cx={8} cy={-22} r={10} fill="url(#ak-smoke)" />
          <circle cx={-2} cy={-32} r={8} fill="url(#ak-smoke)" />
        </g>
      )}
    </g>
  );
}

interface BuildingArtProps {
  kind: BuildingKind;
  level: number;
  /** Screen-space aim angle in degrees (defenses). */
  aim?: number;
  /** No target: the gun sweeps slowly, looking for one. */
  idle?: boolean;
  firing?: boolean;
  /** Tick the current shot was fired on: restarts the muzzle effects for each shot. */
  shot?: number;
  down?: boolean;
  fresh?: boolean;
  damaged?: boolean;
  selected?: boolean;
  className?: string;
  onClick?: () => void;
  title?: string;
  /** Tighter framing for use as an icon. */
  icon?: boolean;
}

export const DEFAULT_AIM = 153;

export const BuildingArt = memo(function BuildingArt({
  kind,
  level,
  aim = DEFAULT_AIM,
  idle = false,
  firing = false,
  shot = 0,
  down = false,
  fresh = false,
  damaged = false,
  selected = false,
  className = '',
  onClick,
  title,
  icon = false,
}: BuildingArtProps) {
  ensureArtDefs();
  let body: ReactNode;
  if (down) body = kind === 'trap' || kind === 'airmine' ? <Crater fresh={fresh} /> : <Rubble big={kind === 'core'} fresh={fresh} />;
  else if (kind === 'mortar') body = <Mortar level={level} aim={aim} firing={firing} shot={shot} />;
  else if (kind === 'flak') body = <Flak level={level} aim={aim} firing={firing} idle={idle} shot={shot} />;
  else if (kind === 'prism') body = <Prism level={level} firing={firing} shot={shot} />;
  else if (kind === 'frost') body = <Frost level={level} firing={firing} shot={shot} />;
  else if (kind === 'flame') body = <Flame level={level} aim={aim} firing={firing} idle={idle} shot={shot} />;
  else if (kind === 'aegis') body = <Aegis level={level} />;
  else if (kind === 'trap') body = <Trap level={level} />;
  else if (kind === 'airmine') body = <SkyMine level={level} />;
  else if (kind === 'core') body = <Core level={level} />;
  else if (kind === 'mine') body = <Mine level={level} />;
  else if (kind === 'cannon') body = <Cannon level={level} aim={aim} firing={firing} idle={idle} shot={shot} />;
  else if (kind === 'coil') body = <Coil level={level} firing={firing} shot={shot} />;
  else if (kind === 'lance') body = <Lance level={level} aim={aim} firing={firing} idle={idle} shot={shot} />;
  else if (kind === 'wall') body = <Wall level={level} />;
  else body = <Hangar level={level} />;
  return (
    <svg viewBox={icon ? `-54 ${-ART_TOP[kind] - 6} 108 ${ART_TOP[kind] + 34}` : BUILDING_VIEWBOX} className={`sg-art ${icon ? 'sg-art--icon' : ''} ${className}`} onClick={onClick} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      {selected && (
        <polygon points="0,-27 53,0 0,27 -53,0" fill="rgba(255,245,0,0.3)" stroke="#fff500" strokeWidth={3} strokeDasharray="6 4" className="sg-art-sel" />
      )}
      {body}
      {damaged && !down && (
        <g className="sg-art-smoke sg-art-smoke--loop">
          <circle cx={6} cy={-ART_TOP[kind] + 6} r={7} fill="#6d655e" />
          <circle cx={12} cy={-ART_TOP[kind] - 2} r={5} fill="#8d857e" />
        </g>
      )}
    </svg>
  );
});

// ------------------------------------------------------------------ troops (rigged, see troops.tsx)

export const TroopArt = memo(function TroopArt({ kind, className = '' }: { kind: TroopKind; className?: string }) {
  ensureArtDefs();
  const Art = TROOP_RIGS[kind];
  return (
    <svg viewBox={TROOP_VIEWBOX} className={`sg-tart ${className}`} aria-hidden="true">
      <Art />
      <TroopFx kind={kind} />
    </svg>
  );
});

// ------------------------------------------------------------------ scenery

export type DecoKind = 'tree' | 'pine' | 'rock' | 'bush';
export const DECO_VIEWBOX = '-25 -60 50 66';
export const DECO_BELOW = 6 / 66;

export const DecoArt = memo(function DecoArt({ kind }: { kind: DecoKind }) {
  const blob = (cx: number, cy: number, r: number, c: string) => (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={c} stroke={INK} strokeWidth={0.9} />
      <circle cx={cx} cy={cy} r={r} fill="url(#ak-ball)" />
    </g>
  );
  return (
    <svg viewBox={DECO_VIEWBOX} className="sg-deco" aria-hidden="true">
      <ellipse cx={4} cy={1} rx={kind === 'rock' ? 17 : 15} ry={7} fill="url(#ak-shadow)" />
      {kind === 'tree' && (
        <>
          <path d="M-3,0 L-2,-22 L2,-22 L3,0 Z" fill="url(#ak-wood)" stroke={INK} strokeWidth={0.9} />
          {blob(-8, -27, 10, '#3f8f3a')}
          {blob(8, -26, 9.5, '#2f7d32')}
          {blob(0, -36, 13, '#4caf50')}
          {blob(-5, -42, 7, '#66bb6a')}
          <circle cx={4} cy={-30} r={1.6} fill="#ffb74d" />
          <circle cx={-7} cy={-24} r={1.4} fill="#ff8a65" />
        </>
      )}
      {kind === 'pine' && (
        <>
          <rect x={-2.5} y={-12} width={5} height={12} fill="url(#ak-wood)" stroke={INK} strokeWidth={0.9} />
          {[
            [-12, 17, '#2e7d32'],
            [-27, 14, '#388e3c'],
            [-40, 10, '#43a047'],
          ].map(([y, w, c], i) => (
            <g key={i}>
              <polygon points={`0,${(y as number) - 18} ${w},${y} ${-(w as number)},${y}`} fill={c as string} stroke={INK} strokeWidth={0.9} strokeLinejoin="round" />
              <polygon points={`0,${(y as number) - 18} ${w},${y} 0,${y}`} fill="rgba(0,0,0,0.2)" />
              <polygon points={`0,${(y as number) - 18} ${-(w as number)},${y} ${-(w as number) * 0.4},${y}`} fill="rgba(255,255,255,0.14)" />
              <path d={`M${-(w as number)},${y} q${w},4 ${(w as number) * 2},0`} fill="none" stroke="rgba(0,40,0,0.35)" strokeWidth={0.8} />
            </g>
          ))}
          <circle cx={0} cy={-58} r={1.4} fill="#e8f5e9" />
        </>
      )}
      {kind === 'rock' && (
        <>
          <polygon points="-15,0 -12,-12 -2,-18 10,-14 15,-3 8,3 -8,3" fill="#a3a09a" stroke={INK} strokeWidth={1} strokeLinejoin="round" />
          <polygon points="-15,0 -12,-12 -2,-18 10,-14 15,-3 8,3 -8,3" fill="url(#ak-ball)" />
          <polygon points="-2,-18 10,-14 15,-3 4,-6" fill="rgba(0,0,0,0.22)" />
          <path d="M-10,-4 q4,-3 8,-1" stroke="#6f8f3a" strokeWidth={2.4} fill="none" strokeLinecap="round" />
        </>
      )}
      {kind === 'bush' && (
        <>
          {blob(-6, -7, 8, '#4f8f2f')}
          {blob(6, -8, 9, '#5fa03a')}
          {blob(0, -13, 7, '#76b947')}
          <circle cx={4} cy={-10} r={1.6} fill="#ff4f6d" />
          <circle cx={-5} cy={-9} r={1.6} fill="#ff4f6d" />
          <circle cx={1} cy={-16} r={1.4} fill="#fff3a0" />
        </>
      )}
    </svg>
  );
});
