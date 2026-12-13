import { memo, type ReactNode } from 'react';
import { TROOP_RIGS } from './troops';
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
  mine: 58,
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

function Mine({ level }: { level: number }) {
  const metal = ['#9c8fb8', '#8a7fc4', '#7a5cff'][level - 1]!;
  const s = 1 + (level - 1) * 0.18;
  return (
    <>
      <Shadow rx={44} ry={22} />
      <Box a={42} h={5} c={STONE} />
      <Cyl x={17} y={-12} r={11} h={34} c={metal} />
      <path d={`M6,-46 A11,8 0 0 1 28,-46`} fill={shade(metal, 0.2)} stroke={INK} strokeWidth={SW} />
      <line x1={-2} y1={-34} x2={10} y2={-40} stroke={INK} strokeWidth={3} />
      <Box x={-10} y={-2} a={24} h={20} c="#b8a07e">
        <path d="M-27,-8 L-19,-4 L-19,-11 L-27,-15 Z" fill="#fff500" opacity={0.85} />
        <path d="M-2,4 L6,0 L6,-10 L-2,-6 Z" fill="#3b2a1a" />
      </Box>
      <Box x={-10} y={-22} a={26} h={3} c={shade(metal, -0.25)} />
      <g className="sg-art-bob" style={{ transformOrigin: '-10px -40px' }}>
        <g transform={`translate(-10 -40) scale(${s})`}>
          <polygon points="-7,0 0,-14 7,0 0,10" fill="#a78bfa" stroke={INK} strokeWidth={SW} />
          <polygon points="0,-14 7,0 0,10" fill="#7c4dff" />
          <polygon points="-7,0 0,-14 0,10" fill="#d1c4ff" opacity={0.6} />
        </g>
      </g>
      {level >= 3 && <polygon points="14,-58 18,-66 22,-58 18,-52" fill="#d1c4ff" stroke={INK} strokeWidth={1} className="sg-art-pulse" />}
    </>
  );
}

function Cannon({ level, aim, firing, idle }: { level: number; aim: number; firing: boolean; idle?: boolean }) {
  const barrel = ['#b87333', '#4b5058', '#26262e'][level - 1]!;
  const band = ['#7a4a1e', '#2b2e33', '#e0b400'][level - 1]!;
  const turret = ['#8b6b47', '#6b7079', '#3b3b48'][level - 1]!;
  const rad = (aim * Math.PI) / 180;
  const up = Math.sin(rad) < 0;
  const gun = (
    <g transform={`translate(0 -27) rotate(${aim}) scale(1 0.82)`}>
      <g className={idle ? 'sg-art-scan' : undefined}>
      <g className={firing ? 'sg-art-recoil' : undefined}>
        {/* breech ball, tapered barrel, reinforcing rings, flared muzzle */}
        <circle cx={-4} cy={0} r={9} fill={barrel} stroke={INK} strokeWidth={SW} />
        <circle cx={-4} cy={0} r={9} fill="url(#ak-ball)" />
        <path d="M-2,-9 L36,-6.5 L36,6.5 L-2,9 Z" fill={barrel} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <path d="M-2,-9 L36,-6.5 L36,6.5 L-2,9 Z" fill="url(#ak-metal)" />
        <rect x={6} y={-9.5} width={4} height={19} rx={1} fill={band} stroke={INK} strokeWidth={1} />
        <rect x={22} y={-8} width={3.5} height={16} rx={1} fill={band} stroke={INK} strokeWidth={1} />
        <path d="M34,-8 L44,-10 L44,10 L34,8 Z" fill={shade(barrel, -0.15)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <path d="M34,-8 L44,-10 L44,10 L34,8 Z" fill="url(#ak-metal)" />
        <ellipse cx={44} cy={0} rx={3} ry={8} fill={INK} />
        {firing && (
          <g className="sg-art-flash">
            <ellipse cx={56} cy={0} rx={18} ry={11} fill="url(#ak-fire)" />
            <path d="M44,-3 L70,0 L44,3 Z" fill="#fffbe0" />
            <circle cx={72} cy={-6} r={8} fill="url(#ak-smoke)" />
            <circle cx={64} cy={6} r={6} fill="url(#ak-smoke)" />
          </g>
        )}
      </g>
      </g>
    </g>
  );
  return (
    <>
      <Shadow rx={42} ry={21} />
      <Cyl r={36} h={13} c={STONE} />
      {[-28, -14, 0, 14, 28].map((x) => (
        <ellipse key={x} cx={x} cy={-13 + Math.sqrt(Math.max(0, 1 - (x / 36) ** 2)) * 16} rx={6} ry={3.5} fill="#c8b98f" stroke={INK} strokeWidth={1} />
      ))}
      {up && gun}
      <Cyl y={-13} r={17} h={8} c={turret} />
      <path d="M-11,-21 L-8,-34 L-2,-34 L1,-21 Z" fill={shade(turret, -0.1)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <path d="M-1,-21 L2,-34 L8,-34 L11,-21 Z" fill={shade(turret, -0.3)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      {!up && gun}
    </>
  );
}

function Coil({ level, firing }: { level: number; firing: boolean }) {
  const rings = 2 + level;
  return (
    <>
      <Shadow rx={36} ry={18} />
      <Box a={28} h={8} c={STONE} />
      <polygon points="-12,-6 -5,-62 5,-62 12,-6" fill="#7d8590" stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points="0,-62 5,-62 12,-6 0,0" fill="rgba(0,0,0,0.25)" />
      {Array.from({ length: rings }, (_, i) => {
        const y = -16 - i * (40 / rings);
        const rx = 12 - i * (5 / rings);
        return <ellipse key={i} cx={0} cy={y} rx={rx} ry={rx / 2.6} fill="none" stroke="#c87533" strokeWidth={3} />;
      })}
      <circle cx={0} cy={-72} r={9 + level} fill="#4fc3d9" stroke={INK} strokeWidth={SW} className={firing ? 'sg-art-flash' : 'sg-art-pulse'} />
      <circle cx={-3} cy={-76} r={3} fill="#fffdf2" opacity={0.8} />
      <polyline points="-12,-80 -18,-86 -14,-90 -22,-96" fill="none" stroke="#b3f5ff" strokeWidth={1.6} className="sg-art-spark" />
      <polyline points="12,-66 19,-70 16,-76 24,-80" fill="none" stroke="#b3f5ff" strokeWidth={1.6} className="sg-art-spark sg-art-spark--b" />
    </>
  );
}

function Lance({ level, aim, firing, idle }: { level: number; aim: number; firing: boolean; idle?: boolean }) {
  const wood = ['#8b6b47', '#6f7480', '#2b3a8c'][level - 1]!;
  return (
    <>
      <Shadow rx={34} ry={17} dx={8} />
      <Box a={30} h={8} c={STONE} />
      {/* four legs */}
      <line x1={-16} y1={-8} x2={-7} y2={-70} stroke={INK} strokeWidth={4.5} />
      <line x1={16} y1={-8} x2={7} y2={-70} stroke={INK} strokeWidth={4.5} />
      <line x1={-16} y1={-8} x2={-7} y2={-70} stroke={wood} strokeWidth={2.5} />
      <line x1={16} y1={-8} x2={7} y2={-70} stroke={wood} strokeWidth={2.5} />
      <line x1={0} y1={0} x2={0} y2={-70} stroke={INK} strokeWidth={4.5} />
      <line x1={0} y1={0} x2={0} y2={-70} stroke={shade(wood, -0.2)} strokeWidth={2.5} />
      {[-22, -40, -56].map((y) => (
        <line key={y} x1={-14 + (-8 - y) * 0.13} y1={y} x2={14 - (-8 - y) * 0.13} y2={y} stroke={INK} strokeWidth={2} />
      ))}
      <Box y={-70} a={20} h={6} c={shade(wood, 0.1)} />
      <g transform={`translate(0 -84) rotate(${aim}) scale(1 0.8)`}>
        <g className={idle ? 'sg-art-scan' : undefined}>
        <g className={firing ? 'sg-art-recoil' : undefined}>
          <path d="M2,-18 Q12,0 2,18" fill="none" stroke={INK} strokeWidth={4} />
          <path d="M2,-18 Q12,0 2,18" fill="none" stroke="#8b5a2b" strokeWidth={2} />
          <line x1={2} y1={-18} x2={-6} y2={0} stroke="#fffdf2" strokeWidth={0.8} />
          <line x1={2} y1={18} x2={-6} y2={0} stroke="#fffdf2" strokeWidth={0.8} />
          <rect x={-10} y={-3} width={24} height={6} rx={1} fill="#5a4632" stroke={INK} strokeWidth={1.2} />
          {!firing && <polygon points="-6,-1.5 22,-1.5 30,0 22,1.5 -6,1.5" fill="#fff500" stroke={INK} strokeWidth={1} />}
        </g>
        </g>
      </g>
      {level >= 2 && <circle cx={0} cy={-98} r={3} fill="#fff500" stroke={INK} strokeWidth={1} className="sg-art-pulse" />}
    </>
  );
}

function Wall({ level }: { level: number }) {
  const c = ['#b3a993', '#8e96a3', '#5c6178'][level - 1]!;
  const h = 24;
  const a = 49;
  const ink = 'rgba(23,23,23,0.45)';
  const lf = (x: number) => (x + a) / 2; // left face bottom y at x
  const rf = (x: number) => a / 2 - x / 2; // right face bottom y at x
  return (
    <>
      <Shadow rx={46} ry={23} dx={3} />
      <Box a={a} h={h} c={c} />
      {[8, 16].map((k) => (
        <g key={k}>
          <line x1={-a} y1={-k} x2={0} y2={a / 2 - k} stroke={ink} strokeWidth={1} />
          <line x1={0} y1={a / 2 - k} x2={a} y2={-k} stroke={ink} strokeWidth={1} />
        </g>
      ))}
      {[
        [-37, 0], [-13, 0], [-25, 8], [-1, 8], [-37, 16], [-13, 16],
      ].map(([x, k]) => (
        <line key={`l${x}${k}`} x1={x} y1={lf(x!) - k!} x2={x} y2={lf(x!) - k! - 8} stroke={ink} strokeWidth={1} />
      ))}
      {[
        [12, 0], [36, 0], [24, 8], [1, 8], [12, 16], [36, 16],
      ].map(([x, k]) => (
        <line key={`r${x}${k}`} x1={x} y1={rf(x!) - k!} x2={x} y2={rf(x!) - k! - 8} stroke={ink} strokeWidth={1} />
      ))}
      {level >= 3 && (
        <>
          <line x1={-a} y1={-12} x2={0} y2={a / 2 - 12} stroke="#4fc3d9" strokeWidth={2.5} className="sg-art-pulse" />
          <line x1={0} y1={a / 2 - 12} x2={a} y2={-12} stroke="#4fc3d9" strokeWidth={2.5} className="sg-art-pulse" />
        </>
      )}
      {level >= 2 && (
        <polygon points={pts([[0, -h - 16], [14, -h - 9], [0, -h - 2], [-14, -h - 9]])} fill={shade(c, 0.25)} stroke={INK} strokeWidth={1} />
      )}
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

function Mortar({ level, aim, firing }: { level: number; aim: number; firing: boolean }) {
  const tube = ['#5d4037', '#4b5058', '#2b2b38'][level - 1]!;
  const band = ['#b87333', '#8a8f98', '#e0b400'][level - 1]!;
  // The tube leans toward its target.
  const lean = Math.cos((aim * Math.PI) / 180) * 14;
  return (
    <>
      <Shadow rx={44} ry={22} />
      {/* sandbag pit */}
      <Cyl r={38} h={10} c="#a1887f" />
      {[-30, -18, -6, 6, 18, 30].map((x) => (
        <ellipse key={x} cx={x} cy={-10 + Math.sqrt(Math.max(0, 1 - (x / 38) ** 2)) * 17} rx={7} ry={4} fill="#d7c49e" stroke={INK} strokeWidth={1} />
      ))}
      <ellipse cx={0} cy={-10} rx={28} ry={13} fill="#5d4a3a" stroke={INK} strokeWidth={SW} />
      <g transform={`translate(0 -12) rotate(${lean})`}>
        <g className={firing ? 'sg-art-recoil-y' : undefined}>
          <path d="M-11,2 L-9,-26 L9,-26 L11,2 Z" fill={tube} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
          <path d="M-6,0 L-5,-24" stroke="rgba(255,255,255,0.3)" strokeWidth={3} />
          <rect x={-11} y={-14} width={22} height={4} fill={band} stroke={INK} strokeWidth={1} />
          <ellipse cx={0} cy={-26} rx={10} ry={4.5} fill={shade(tube, -0.2)} stroke={INK} strokeWidth={SW} />
          <ellipse cx={0} cy={-26} rx={6.5} ry={2.6} fill={INK} />
          {firing && (
            <g className="sg-art-flash">
              <circle cx={0} cy={-36} r={10} fill="#fff500" />
              <circle cx={4} cy={-48} r={7} fill="rgba(140,140,140,0.75)" />
            </g>
          )}
        </g>
      </g>
      <circle cx={-16} cy={-2} r={4} fill="#3b3b3b" stroke={INK} strokeWidth={1} />
      <circle cx={-9} cy={1} r={4} fill="#3b3b3b" stroke={INK} strokeWidth={1} />
    </>
  );
}

function Trap({ level }: { level: number }) {
  return (
    <>
      <polygon points="0,-16 32,0 0,16 -32,0" fill="rgba(23,23,23,0.18)" />
      <polygon points="0,-12 24,0 0,12 -24,0" fill="#6b6f78" stroke={INK} strokeWidth={SW} />
      <polygon points="0,-7 14,0 0,7 -14,0" fill="#4b4f58" stroke={INK} strokeWidth={1} />
      <circle cx={0} cy={-3} r={3 + level} fill="#ff2e2e" stroke={INK} strokeWidth={1} className="sg-art-pulse" />
      <line x1={-18} y1={0} x2={-10} y2={4} stroke="#e0b400" strokeWidth={1.5} />
      <line x1={10} y1={-4} x2={18} y2={0} stroke="#e0b400" strokeWidth={1.5} />
    </>
  );
}

function Flak({ level, aim, firing, idle }: { level: number; aim: number; firing: boolean; idle?: boolean }) {
  const steel = ['#7d8590', '#5c6673', '#3b4250'][level - 1]!;
  const trim = ['#e0a82e', '#ffcf1a', '#ff6b4a'][level - 1]!;
  const rad = (aim * Math.PI) / 180;
  // Twin barrels point up into the sky, swung toward the target.
  const bx = Math.cos(rad) * 18;
  const by = Math.sin(rad) * 9 - 26;
  const barrel = (off: number) => (
    <g key={off}>
      <line x1={off} y1={-32} x2={off + bx} y2={-32 + by} stroke={INK} strokeWidth={6} strokeLinecap="round" />
      <line x1={off} y1={-32} x2={off + bx} y2={-32 + by} stroke={steel} strokeWidth={3.6} strokeLinecap="round" />
      <circle cx={off + bx} cy={-32 + by} r={2.4} fill={INK} />
    </g>
  );
  return (
    <>
      <Shadow rx={42} ry={21} />
      <Box a={40} h={9} c="#a1887f" />
      {[-26, -10, 6, 22].map((x) => (
        <ellipse key={x} cx={x} cy={-9 + (Math.abs(x) < 12 ? 6 : 2)} rx={7} ry={3.5} fill="#d7c49e" stroke={INK} strokeWidth={1} />
      ))}
      <Box x={-26} y={-7} a={8} h={7} c="#6d8a3a" />
      <Box x={26} y={-7} a={8} h={7} c="#6d8a3a" />
      <Cyl y={-9} r={16} h={14} c={steel} />
      <rect x={-16} y={-17} width={32} height={3} fill={trim} stroke={INK} strokeWidth={0.8} />
      <g className={idle ? 'sg-art-scan' : undefined} style={{ transformOrigin: '0px -32px' }}>
        <g className={firing ? 'sg-art-recoil-y' : undefined}>
          {barrel(-6)}
          {barrel(6)}
        </g>
      </g>
      <Box y={-23} a={9} h={9} c={shade(steel, 0.15)} />
      {firing && (
        <g className="sg-art-flash">
          <circle cx={-6 + bx} cy={-34 + by} r={7} fill="#fff500" />
          <circle cx={6 + bx} cy={-34 + by} r={7} fill="#ffb020" />
        </g>
      )}
      {level >= 2 && <circle cx={0} cy={-26} r={2.5} fill="#ff2e2e" className="sg-art-pulse" />}
    </>
  );
}

function Prism({ level, firing }: { level: number; firing: boolean }) {
  const glow = ['#e040fb', '#ff4fd8', '#ff2e8a'][level - 1]!;
  const h = 40 + level * 4;
  return (
    <>
      <Shadow rx={38} ry={19} />
      <Box a={30} h={10} c="#5c5470" />
      <Box y={-10} a={20} h={8} c="#7a6f96" />
      {/* the floating crystal */}
      <g className="sg-art-bob">
        <ellipse cx={0} cy={-26} rx={14} ry={6} fill={glow} opacity={firing ? 0.7 : 0.35} className="sg-art-pulse" />
        <polygon points={pts([[0, -34 - h], [11, -26 - h / 2], [0, -30], [-11, -26 - h / 2]])} fill={shade(glow, 0.35)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <polygon points={pts([[0, -34 - h], [11, -26 - h / 2], [0, -30]])} fill={shade(glow, -0.15)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <polygon points={pts([[-4, -24 - h], [0, -30 - h * 0.85], [-2, -28 - h / 2]])} fill="#fffdf2" opacity={0.75} />
        {firing && <circle cx={0} cy={-26 - h / 2} r={14} fill={glow} opacity={0.55} className="sg-art-flash" />}
      </g>
      {Array.from({ length: level + 1 }, (_, i) => (
        <g key={i} className="sg-art-spin" style={{ transformOrigin: `0px ${-26 - h / 2}px`, animationDuration: `${2.2 + i * 0.7}s` }}>
          <polygon points={pts([[18 + i * 3, -26 - h / 2], [21 + i * 3, -31 - h / 2], [24 + i * 3, -26 - h / 2], [21 + i * 3, -22 - h / 2]])} fill={shade(glow, 0.2)} stroke={INK} strokeWidth={0.8} />
        </g>
      ))}
    </>
  );
}

function Frost({ level, firing }: { level: number; firing: boolean }) {
  const ice = ['#b3e5fc', '#81d4fa', '#4fc3f7'][level - 1]!;
  return (
    <>
      <Shadow rx={36} ry={18} />
      <Box a={30} h={9} c="#90a4ae" top="#e3f2fd" />
      {/* a frozen stone column */}
      <Box y={-9} a={14} h={36} c="#78909c" />
      {[-14, -26, -38].map((y) => (
        <path key={y} d={`M-14,${y} q4,6 7,0 q3,7 7,0 q4,6 7,0 q3,7 7,0`} fill="none" stroke="#e1f5fe" strokeWidth={2} />
      ))}
      {/* the crystal cluster */}
      <g className={firing ? 'sg-art-flash' : 'sg-art-bob'}>
        <polygon points={pts([[0, -88], [8, -62], [0, -54], [-8, -62]])} fill={ice} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <polygon points={pts([[0, -88], [8, -62], [0, -54]])} fill={shade(ice, -0.2)} />
        <polygon points={pts([[-9, -74], [-3, -58], [-10, -52], [-15, -60]])} fill={shade(ice, 0.25)} stroke={INK} strokeWidth={1.1} strokeLinejoin="round" />
        <polygon points={pts([[10, -72], [15, -60], [9, -52], [4, -59]])} fill={shade(ice, 0.1)} stroke={INK} strokeWidth={1.1} strokeLinejoin="round" />
        <polygon points={pts([[-2, -82], [1, -66], [-3, -64]])} fill="#ffffff" opacity={0.8} />
      </g>
      {Array.from({ length: level + 1 }, (_, i) => (
        <circle key={i} cx={-14 + i * 12} cy={-92 + (i % 2) * 8} r={1.8} fill="#ffffff" className="sg-art-spark" style={{ animationDelay: `${i * 130}ms` }} />
      ))}
    </>
  );
}

function Flame({ level, aim, firing, idle }: { level: number; aim: number; firing: boolean; idle?: boolean }) {
  const metal = ['#6d4c41', '#5d6470', '#3b3b48'][level - 1]!;
  const rad = (aim * Math.PI) / 180;
  const nx = Math.cos(rad) * 22;
  const ny = Math.sin(rad) * 11 - 22;
  return (
    <>
      <Shadow rx={42} ry={21} />
      <Box a={40} h={7} c="#5d4037" />
      {/* grate with embers */}
      <polygon points="0,-17 28,-7 0,3 -28,-7" fill="#2b1d16" stroke={INK} strokeWidth={SW} />
      {[-14, -5, 4, 13].map((x) => (
        <line key={x} x1={x - 8} y1={-7 + (x - 8) * 0} x2={x + 8} y2={-7} stroke="#ff7043" strokeWidth={1.4} className="sg-art-pulse" />
      ))}
      <Cyl y={-7} r={11} h={14} c={metal} />
      <rect x={-11} y={-15} width={22} height={3} fill="#ffb020" stroke={INK} strokeWidth={0.8} />
      <g className={idle ? 'sg-art-scan' : undefined} style={{ transformOrigin: '0px -22px' }}>
        <line x1={0} y1={-22} x2={nx} y2={ny} stroke={INK} strokeWidth={8} strokeLinecap="round" />
        <line x1={0} y1={-22} x2={nx} y2={ny} stroke={shade(metal, 0.2)} strokeWidth={5} strokeLinecap="round" />
        <circle cx={nx} cy={ny} r={4} fill={INK} />
      </g>
      <circle cx={0} cy={-24} r={1.8 + level * 0.4} fill="#ff5722" className="sg-art-pulse" />
      {firing && (
        <g className="sg-art-flash">
          <circle cx={nx * 1.35} cy={ny - 2} r={9} fill="#ffb020" />
          <circle cx={nx * 1.6} cy={ny - 4} r={7} fill="#ff5722" opacity={0.9} />
          <circle cx={nx * 1.2} cy={ny - 1} r={4} fill="#fff5b0" />
        </g>
      )}
    </>
  );
}

function Aegis({ level }: { level: number }) {
  const c = ['#26c6da', '#00bcd4', '#00acc1'][level - 1]!;
  return (
    <>
      <Shadow rx={40} ry={20} />
      <Box a={34} h={8} c="#546e7a" />
      <Cyl y={-8} r={18} h={10} c="#607d8b" />
      <Cyl y={-18} r={10} h={22} c="#78909c" />
      {[0, 1, 2].map((i) => (
        <ellipse key={i} cx={0} cy={-24 - i * 7} rx={11} ry={4} fill="none" stroke={c} strokeWidth={2} className="sg-art-pulse" style={{ animationDelay: `${i * 200}ms` }} />
      ))}
      <circle cx={0} cy={-46} r={7} fill={c} stroke={INK} strokeWidth={SW} className="sg-art-pulse" />
      {/* the shield dome */}
      <path d="M-34,-6 A34,40 0 0 1 34,-6" fill={c} fillOpacity={0.14 + level * 0.04} stroke={c} strokeWidth={2} strokeOpacity={0.8} className="sg-art-dome" />
      <path d="M-34,-6 A34,17 0 0 0 34,-6" fill="none" stroke={c} strokeWidth={1.4} strokeOpacity={0.6} strokeDasharray="4 3" />
      <path d="M-20,-34 A24,26 0 0 1 4,-44" fill="none" stroke="#ffffff" strokeWidth={2} strokeOpacity={0.6} />
    </>
  );
}

function SkyMine({ level }: { level: number }) {
  const c = ['#7c4dff', '#651fff', '#4a148c'][level - 1]!;
  return (
    <>
      <polygon points="0,-12 24,0 0,12 -24,0" fill="rgba(23,23,23,0.18)" />
      <line x1={0} y1={0} x2={0} y2={-22} stroke={INK} strokeWidth={1.2} strokeDasharray="2 2" />
      <g className="sg-art-bob">
        {[0, 45, 90, 135].map((a) => (
          <line key={a} x1={-15} y1={-28} x2={15} y2={-28} stroke={INK} strokeWidth={2} transform={`rotate(${a} 0 -28)`} />
        ))}
        <circle cx={0} cy={-28} r={9 + level} fill={c} stroke={INK} strokeWidth={SW} />
        <circle cx={-3} cy={-31} r={3} fill="#fffdf2" opacity={0.6} />
        <circle cx={0} cy={-28} r={2.5} fill="#ff2e2e" className="sg-art-pulse" />
      </g>
    </>
  );
}

function Crater({ fresh }: { fresh: boolean }) {
  return (
    <>
      <ellipse cx={0} cy={0} rx={30} ry={15} fill="rgba(40,25,15,0.6)" />
      <ellipse cx={0} cy={0} rx={18} ry={8} fill="rgba(20,12,8,0.7)" />
      {fresh && (
        <g className="sg-art-smoke">
          <circle cx={0} cy={-16} r={14} fill="#ff6b4a" />
          <circle cx={-6} cy={-24} r={10} fill="#fff500" />
          <circle cx={8} cy={-30} r={9} fill="#7a716a" />
        </g>
      )}
    </>
  );
}

function Rubble({ big, fresh }: { big: boolean; fresh: boolean }) {
  return (
    <g transform={big ? 'scale(1)' : undefined}>
      <ellipse cx={0} cy={0} rx={40} ry={20} fill="rgba(40,30,25,0.55)" />
      {[
        [-18, -2, 9, '#8d8577'], [8, -8, 7, '#6d6559'], [16, 4, 10, '#9a917f'], [-4, 8, 6, '#5a524a'], [-26, 6, 5, '#7a7166'], [26, -4, 5, '#6d6559'],
      ].map(([x, y, r, c], i) => (
        <polygon
          key={i}
          points={pts([[x as number - (r as number), y as number], [x as number - 2, (y as number) - (r as number)], [x as number + (r as number), (y as number) - 2], [x as number + 1, (y as number) + (r as number) / 2]])}
          fill={c as string}
          stroke={INK}
          strokeWidth={1}
        />
      ))}
      <line x1={-10} y1={-2} x2={4} y2={-12} stroke={INK} strokeWidth={2} />
      {fresh && (
        <g className="sg-art-smoke">
          <circle cx={-6} cy={-14} r={10} fill="#5d5650" />
          <circle cx={8} cy={-20} r={8} fill="#7a716a" />
          <circle cx={-2} cy={-30} r={6} fill="#9a918a" />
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
  else if (kind === 'mortar') body = <Mortar level={level} aim={aim} firing={firing} />;
  else if (kind === 'flak') body = <Flak level={level} aim={aim} firing={firing} idle={idle} />;
  else if (kind === 'prism') body = <Prism level={level} firing={firing} />;
  else if (kind === 'frost') body = <Frost level={level} firing={firing} />;
  else if (kind === 'flame') body = <Flame level={level} aim={aim} firing={firing} idle={idle} />;
  else if (kind === 'aegis') body = <Aegis level={level} />;
  else if (kind === 'trap') body = <Trap level={level} />;
  else if (kind === 'airmine') body = <SkyMine level={level} />;
  else if (kind === 'core') body = <Core level={level} />;
  else if (kind === 'mine') body = <Mine level={level} />;
  else if (kind === 'cannon') body = <Cannon level={level} aim={aim} firing={firing} idle={idle} />;
  else if (kind === 'coil') body = <Coil level={level} firing={firing} />;
  else if (kind === 'lance') body = <Lance level={level} aim={aim} firing={firing} idle={idle} />;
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
