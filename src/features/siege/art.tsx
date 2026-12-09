import { memo, type ReactNode } from 'react';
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
  core: 84,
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

const INK = '#171717';
const SW = 1.4;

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

/** An isometric box standing on (x, y): half-width a (screen units), height h. */
function Box({ x = 0, y = 0, a, h, c, top, children }: { x?: number; y?: number; a: number; h: number; c: string; top?: string; children?: ReactNode }) {
  const b = a / 2;
  return (
    <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
      <polygon points={pts([[x - a, y - h], [x, y + b - h], [x, y + b], [x - a, y]])} fill={shade(c, -0.18)} />
      <polygon points={pts([[x, y + b - h], [x + a, y - h], [x + a, y], [x, y + b]])} fill={shade(c, -0.38)} />
      <polygon points={pts([[x, y - b - h], [x + a, y - h], [x, y + b - h], [x - a, y - h]])} fill={top ?? shade(c, 0.12)} />
      {children}
    </g>
  );
}

/** An upright cylinder standing on (x, y). */
function Cyl({ x = 0, y = 0, r, h, c, cap = true }: { x?: number; y?: number; r: number; h: number; c: string; cap?: boolean }) {
  const ry = r / 2;
  return (
    <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
      <path d={`M${x - r},${y - h} V${y} A${r},${ry} 0 0 0 ${x + r},${y} V${y - h} Z`} fill={shade(c, -0.2)} />
      <path d={`M${x - r * 0.55},${y - h} V${y + ry * 0.82} `} stroke="rgba(255,255,255,0.28)" strokeWidth={r * 0.35} fill="none" />
      <path d={`M${x + r * 0.55},${y - h} V${y + ry * 0.82}`} stroke="rgba(0,0,0,0.22)" strokeWidth={r * 0.4} fill="none" />
      {cap && <ellipse cx={x} cy={y - h} rx={r} ry={ry} fill={shade(c, 0.12)} />}
    </g>
  );
}

function Cone({ x, y, r, h, c }: { x: number; y: number; r: number; h: number; c: string }) {
  return (
    <g stroke={INK} strokeWidth={SW} strokeLinejoin="round">
      <path d={`M${x - r},${y} L${x},${y - h} L${x + r},${y} A${r},${r / 2} 0 0 1 ${x - r},${y} Z`} fill={c} />
      <path d={`M${x},${y - h} L${x + r},${y} A${r},${r / 2} 0 0 1 ${x},${y + r / 2} Z`} fill="rgba(0,0,0,0.22)" stroke="none" />
    </g>
  );
}

function Shadow({ rx = 46, ry = 23, dx = 5 }: { rx?: number; ry?: number; dx?: number }) {
  return <ellipse cx={dx} cy={4} rx={rx} ry={ry} fill="rgba(23,23,23,0.28)" />;
}

const STONE = '#9a917c';

// ------------------------------------------------------------------ buildings

function Core({ level }: { level: number }) {
  const wall = ['#d8cfb6', '#cfd3da', '#b9c0d6'][level - 1]!;
  const roof = ['#c9a227', '#e0b400', '#ffcf1a'][level - 1]!;
  return (
    <>
      <Shadow rx={48} ry={24} />
      <Box a={46} h={8} c={STONE} />
      <Cyl x={0} y={-23} r={8} h={40} c={wall} />
      <Cone x={0} y={-63} r={10} h={14} c={roof} />
      <Cyl x={-30} y={-8} r={8} h={38} c={wall} />
      <Cone x={-30} y={-46} r={10} h={14} c={roof} />
      <Cyl x={30} y={-8} r={8} h={38} c={wall} />
      <Cone x={30} y={-46} r={10} h={14} c={roof} />
      <Box y={-8} a={28} h={30} c={wall}>
        {/* gate */}
        <path d="M-20,-9 L-20,-20 Q-14,-30 -8,-14 L-8,-3 Z" fill="#3b2a1a" />
        <path d="M10,-4 L10,-12 L18,-16 L18,-8 Z" fill="#2b3a8c" />
      </Box>
      {/* battlement teeth on the front edges */}
      {[-24, -16, -8].map((x) => (
        <rect key={x} x={x - 2.5} y={-38 + (x + 28) / 2 - 4} width={5} height={5} fill={shade(wall, -0.1)} stroke={INK} strokeWidth={1} />
      ))}
      {[8, 16, 24].map((x) => (
        <rect key={x} x={x - 2.5} y={-38 + (28 - x) / 2 - 4} width={5} height={5} fill={shade(wall, -0.3)} stroke={INK} strokeWidth={1} />
      ))}
      {/* energy dome */}
      <path d="M-14,-38 A14,13 0 0 1 14,-38 A14,7 0 0 1 -14,-38 Z" fill="#fff500" stroke={INK} strokeWidth={SW} />
      <ellipse cx={-4} cy={-46} rx={4} ry={3} fill="#fffdf2" opacity={0.8} />
      {level >= 3 && <ellipse cx={0} cy={-38} rx={18} ry={9} fill="none" stroke="#ff6b4a" strokeWidth={2} className="sg-art-spin" />}
      <line x1={0} y1={-51} x2={0} y2={-74} stroke={INK} strokeWidth={2} />
      <circle cx={0} cy={-77} r={4} fill="#fff500" stroke={INK} strokeWidth={1.2} className="sg-art-pulse" />
      <Cyl x={0} y={7} r={8} h={38} c={wall} />
      <Cone x={0} y={-31} r={10} h={14} c={roof} />
      {level >= 2 && (
        <>
          <line x1={-30} y1={-60} x2={-30} y2={-72} stroke={INK} strokeWidth={1.4} />
          <polygon points="-30,-72 -20,-69 -30,-65" fill="#ff2e2e" stroke={INK} strokeWidth={1} className="sg-art-flag" />
          <line x1={30} y1={-60} x2={30} y2={-72} stroke={INK} strokeWidth={1.4} />
          <polygon points="30,-72 40,-69 30,-65" fill="#ff2e2e" stroke={INK} strokeWidth={1} className="sg-art-flag" />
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
        <path d="M-2,-9 L36,-6.5 L36,6.5 L-2,9 Z" fill={barrel} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <path d="M0,-6 L34,-4.2" stroke="rgba(255,255,255,0.35)" strokeWidth={2.5} />
        <rect x={6} y={-9.5} width={4} height={19} rx={1} fill={band} stroke={INK} strokeWidth={1} />
        <rect x={22} y={-8} width={3.5} height={16} rx={1} fill={band} stroke={INK} strokeWidth={1} />
        <path d="M34,-8 L44,-10 L44,10 L34,8 Z" fill={shade(barrel, -0.15)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
        <ellipse cx={44} cy={0} rx={3} ry={8} fill={INK} />
        {firing && (
          <g className="sg-art-flash">
            <circle cx={54} cy={0} r={12} fill="#fff500" />
            <circle cx={52} cy={0} r={6} fill="#fffdf2" />
            <circle cx={66} cy={-4} r={5} fill="rgba(120,120,120,0.7)" />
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
  const wood = ['#a7713f', '#9a6a3c', '#7d8594'][level - 1]!;
  const roof = ['#2e7d32', '#00c853', '#1b5e20'][level - 1]!;
  return (
    <>
      <Shadow rx={44} ry={22} />
      <Box a={42} h={5} c={STONE} />
      <Box y={-5} a={32} h={18} c={wood}>
        <path d="M-26,-14 L-20,-11 L-20,-17 L-26,-20 Z" fill="#fff500" opacity={0.8} />
        <path d="M-14,-8 L-8,-5 L-8,-11 L-14,-14 Z" fill="#fff500" opacity={0.8} />
        <path d="M9,1 L23,-6 L23,-17 Q16,-22 9,-10 Z" fill="#3b2a1a" />
      </Box>
      {/* gabled roof */}
      <polygon points={pts([[-16, -47], [0, -39], [32, -23], [16, -31]])} fill={shade(roof, -0.35)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={pts([[0, -7], [32, -23], [16, -31]])} fill={shade(wood, 0.08)} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      <polygon points={pts([[-32, -23], [0, -7], [16, -31], [-16, -47]])} fill={roof} stroke={INK} strokeWidth={SW} strokeLinejoin="round" />
      {level === 3 && <line x1={-16} y1={-47} x2={16} y2={-31} stroke="#e0b400" strokeWidth={2.5} />}
      <line x1={-16} y1={-47} x2={-16} y2={-68} stroke={INK} strokeWidth={1.6} />
      <polygon points="-16,-68 -2,-64 -16,-60" fill="#ff2e2e" stroke={INK} strokeWidth={1} className="sg-art-flag" />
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

// ------------------------------------------------------------------ troops

function Trooper() {
  return (
    <>
      <ellipse cx={0} cy={0} rx={10} ry={4} fill="rgba(23,23,23,0.3)" />
      <rect x={-5} y={-12} width={4} height={12} rx={1.5} fill="#3b2a1a" stroke={INK} strokeWidth={1} />
      <rect x={1} y={-12} width={4} height={12} rx={1.5} fill="#3b2a1a" stroke={INK} strokeWidth={1} />
      <rect x={-7} y={-28} width={14} height={17} rx={3} fill="#c0392b" stroke={INK} strokeWidth={1.2} />
      <rect x={-7} y={-16} width={14} height={3} fill="#5d4037" />
      <circle cx={0} cy={-33} r={6} fill="#f1c27d" stroke={INK} strokeWidth={1.2} />
      <path d="M-7,-34 A7,7 0 0 1 7,-34 L8,-32 L-8,-32 Z" fill="#9aa0a6" stroke={INK} strokeWidth={1.2} />
      <line x1={7} y1={-20} x2={17} y2={-37} stroke="#dfe3e6" strokeWidth={2.5} strokeLinecap="round" />
      <line x1={5} y1={-22} x2={10} y2={-18} stroke="#5d4037" strokeWidth={2.5} />
      <circle cx={-8} cy={-20} r={7} fill="#8d6e63" stroke={INK} strokeWidth={1.2} />
      <circle cx={-8} cy={-20} r={2.2} fill="#e0b400" />
    </>
  );
}

function Ranger() {
  return (
    <>
      <ellipse cx={0} cy={0} rx={9} ry={3.6} fill="rgba(23,23,23,0.3)" />
      <rect x={-4} y={-10} width={3} height={10} fill="#3b2a1a" />
      <rect x={1} y={-10} width={3} height={10} fill="#3b2a1a" />
      <rect x={-10} y={-30} width={4} height={14} rx={1} fill="#8b5a2b" stroke={INK} strokeWidth={1} transform="rotate(-15 -8 -23)" />
      <path d="M-7,-9 L-5,-30 L5,-30 L7,-9 Z" fill="#2e7d32" stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
      <circle cx={0} cy={-33} r={5.5} fill="#f1c27d" stroke={INK} strokeWidth={1.2} />
      <path d="M-7,-30 Q-7,-42 0,-42 Q7,-42 7,-30 L4,-31 Q4,-38 0,-38 Q-4,-38 -4,-31 Z" fill="#1b5e20" stroke={INK} strokeWidth={1.1} />
      <path d="M9,-38 Q18,-24 9,-10" fill="none" stroke="#8b5a2b" strokeWidth={2.4} />
      <line x1={9} y1={-38} x2={9} y2={-10} stroke="#fffdf2" strokeWidth={0.7} />
      <line x1={4} y1={-24} x2={16} y2={-24} stroke={INK} strokeWidth={1.4} />
    </>
  );
}

function Ram() {
  return (
    <>
      <ellipse cx={0} cy={0} rx={11} ry={4} fill="rgba(23,23,23,0.3)" />
      <line x1={0} y1={-22} x2={0} y2={-30} stroke={INK} strokeWidth={1.6} />
      <g className="sg-art-prop" style={{ transformOrigin: '0px -31px' }}>
        <ellipse cx={0} cy={-31} rx={13} ry={2.2} fill="#cfd3da" stroke={INK} strokeWidth={1} />
      </g>
      <ellipse cx={0} cy={-13} rx={12} ry={9} fill="#8d5524" stroke={INK} strokeWidth={1.3} />
      <path d="M-7,-20 V-6 M7,-20 V-6" stroke="#4b5058" strokeWidth={2.4} />
      <ellipse cx={-4} cy={-16} rx={3} ry={2} fill="rgba(255,255,255,0.35)" />
      <line x1={10} y1={-18} x2={15} y2={-24} stroke={INK} strokeWidth={1.2} />
      <circle cx={16} cy={-25} r={2.6} fill="#fff500" className="sg-art-spark" />
    </>
  );
}

function Titan() {
  return (
    <>
      <ellipse cx={0} cy={0} rx={15} ry={5} fill="rgba(23,23,23,0.32)" />
      <rect x={-10} y={-14} width={8} height={14} rx={2} fill="#4b4570" stroke={INK} strokeWidth={1.2} />
      <rect x={2} y={-14} width={8} height={14} rx={2} fill="#4b4570" stroke={INK} strokeWidth={1.2} />
      <rect x={-14} y={-36} width={28} height={24} rx={7} fill="#6a5acd" stroke={INK} strokeWidth={1.4} />
      <path d="M-10,-30 H10 M-10,-22 H10" stroke="#a78bfa" strokeWidth={2} />
      <circle cx={-17} cy={-30} r={6} fill="#9aa0a6" stroke={INK} strokeWidth={1.2} />
      <circle cx={17} cy={-30} r={6} fill="#9aa0a6" stroke={INK} strokeWidth={1.2} />
      <rect x={-21} y={-26} width={7} height={13} rx={3} fill="#6a5acd" stroke={INK} strokeWidth={1.1} />
      <rect x={14} y={-26} width={7} height={13} rx={3} fill="#6a5acd" stroke={INK} strokeWidth={1.1} />
      <circle cx={-17.5} cy={-11} r={4.5} fill="#4b5058" stroke={INK} strokeWidth={1.1} />
      <circle cx={17.5} cy={-11} r={4.5} fill="#4b5058" stroke={INK} strokeWidth={1.1} />
      <rect x={-6} y={-44} width={12} height={9} rx={3} fill="#4b5058" stroke={INK} strokeWidth={1.2} />
      <rect x={-4} y={-41} width={8} height={2.5} fill="#ff2e2e" className="sg-art-pulse" />
    </>
  );
}

function Looter() {
  return (
    <>
      <ellipse cx={0} cy={0} rx={9} ry={3.6} fill="rgba(23,23,23,0.3)" />
      <rect x={-4} y={-10} width={3} height={10} fill="#2b2b2b" />
      <rect x={1} y={-10} width={3} height={10} fill="#2b2b2b" />
      {/* loot sack */}
      <circle cx={-9} cy={-22} r={8} fill="#c8a26b" stroke={INK} strokeWidth={1.2} />
      <path d="M-12,-29 L-6,-29 L-9,-33 Z" fill="#8b6b47" stroke={INK} strokeWidth={1} />
      <text x={-9} y={-19} fontSize={8} fontWeight={800} textAnchor="middle" fill="#7a4a1e">₡</text>
      <path d="M-6,-9 L-4,-27 L5,-27 L7,-9 Z" fill="#37474f" stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
      <circle cx={0} cy={-31} r={5} fill="#f1c27d" stroke={INK} strokeWidth={1.2} />
      <path d="M-6,-30 Q-6,-40 0,-40 Q6,-40 6,-30 L4,-31 Q4,-36 0,-36 Q-4,-36 -4,-31 Z" fill="#263238" stroke={INK} strokeWidth={1} />
      <rect x={-5} y={-33} width={10} height={2.6} fill="#263238" />
      <circle cx={2} cy={-31.6} r={0.9} fill="#fff500" />
      <line x1={6} y1={-18} x2={13} y2={-27} stroke="#9aa0a6" strokeWidth={2.2} strokeLinecap="round" />
    </>
  );
}

function Medic() {
  return (
    <>
      <ellipse cx={0} cy={0} rx={10} ry={4} fill="rgba(23,23,23,0.3)" />
      <circle cx={0} cy={-20} r={15} fill="rgba(0,200,83,0.18)" className="sg-art-pulse" />
      <rect x={-5} y={-11} width={4} height={11} rx={1.5} fill="#455a64" stroke={INK} strokeWidth={1} />
      <rect x={1} y={-11} width={4} height={11} rx={1.5} fill="#455a64" stroke={INK} strokeWidth={1} />
      <rect x={-12} y={-27} width={8} height={11} rx={2} fill="#eceff1" stroke={INK} strokeWidth={1} />
      <path d="M-8,-25 V-18 M-11.5,-21.5 H-4.5" stroke="#ff2e2e" strokeWidth={2.2} />
      <rect x={-7} y={-28} width={14} height={18} rx={3} fill="#fffdf2" stroke={INK} strokeWidth={1.2} />
      <path d="M0,-25 V-17 M-4,-21 H4" stroke="#ff2e2e" strokeWidth={2.6} />
      <circle cx={0} cy={-33} r={6} fill="#f1c27d" stroke={INK} strokeWidth={1.2} />
      <path d="M-6,-35 Q0,-41 6,-35 Z" fill="#fffdf2" stroke={INK} strokeWidth={1} />
      <line x1={10} y1={-4} x2={10} y2={-38} stroke="#8b6b47" strokeWidth={2.2} />
      <circle cx={10} cy={-40} r={3.6} fill="#69f0ae" stroke={INK} strokeWidth={1} className="sg-art-pulse" />
    </>
  );
}

function Wasp() {
  return (
    <>
      {/* shadow stays on the ground; the wasp hovers well above it */}
      <ellipse cx={0} cy={0} rx={9} ry={3} fill="rgba(23,23,23,0.22)" />
      <g className="sg-art-bob">
        <g className="sg-art-wing" style={{ transformOrigin: '-2px -34px' }}>
          <ellipse cx={-9} cy={-40} rx={9} ry={4} fill="rgba(220,240,255,0.85)" stroke={INK} strokeWidth={0.9} transform="rotate(-25 -9 -40)" />
        </g>
        <g className="sg-art-wing sg-art-wing--b" style={{ transformOrigin: '2px -34px' }}>
          <ellipse cx={8} cy={-41} rx={9} ry={4} fill="rgba(220,240,255,0.85)" stroke={INK} strokeWidth={0.9} transform="rotate(25 8 -41)" />
        </g>
        <ellipse cx={6} cy={-28} rx={10} ry={6.5} fill="#ffc400" stroke={INK} strokeWidth={1.2} />
        <path d="M3,-34 Q5,-28 3,-22 M9,-34 Q11,-28 9,-22" stroke={INK} strokeWidth={2.4} fill="none" />
        <polygon points="15,-28 21,-26 15,-25" fill={INK} />
        <circle cx={-6} cy={-31} r={6.5} fill="#3b3b48" stroke={INK} strokeWidth={1.2} />
        <circle cx={-8.5} cy={-32} r={2} fill="#ff2e2e" />
        <circle cx={-4.5} cy={-33} r={2} fill="#ff2e2e" />
        <line x1={-8} y1={-37} x2={-12} y2={-43} stroke={INK} strokeWidth={1} />
        <line x1={-4} y1={-37} x2={-3} y2={-44} stroke={INK} strokeWidth={1} />
      </g>
    </>
  );
}

function Marksman() {
  return (
    <>
      <ellipse cx={0} cy={0} rx={9} ry={3.6} fill="rgba(23,23,23,0.3)" />
      <rect x={-4} y={-11} width={3} height={11} fill="#3e2723" />
      <rect x={1} y={-11} width={3} height={11} fill="#3e2723" />
      <path d="M-7,-10 L-6,-29 L6,-29 L7,-10 Z" fill="#5d6b3a" stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
      <path d="M-6,-24 L6,-16" stroke="#3e4a24" strokeWidth={2} />
      <circle cx={0} cy={-33} r={5.5} fill="#f1c27d" stroke={INK} strokeWidth={1.2} />
      <path d="M-7,-33 Q-6,-41 0,-41 Q7,-41 8,-33 L10,-32 L-8,-32 Z" fill="#4e5b2e" stroke={INK} strokeWidth={1} />
      {/* long rifle with scope */}
      <line x1={-8} y1={-20} x2={22} y2={-29} stroke={INK} strokeWidth={3.4} strokeLinecap="round" />
      <line x1={-8} y1={-20} x2={22} y2={-29} stroke="#6d4c41" strokeWidth={1.8} strokeLinecap="round" />
      <rect x={2} y={-29} width={9} height={3.4} rx={1.4} fill="#263238" stroke={INK} strokeWidth={0.8} transform="rotate(-17 6 -27)" />
      <circle cx={13} cy={-29.6} r={1.2} fill="#ff2e2e" className="sg-art-pulse" />
    </>
  );
}

function Bulwark() {
  return (
    <>
      <ellipse cx={0} cy={0} rx={13} ry={4.6} fill="rgba(23,23,23,0.32)" />
      <rect x={-7} y={-13} width={6} height={13} rx={2} fill="#37474f" stroke={INK} strokeWidth={1.1} />
      <rect x={1} y={-13} width={6} height={13} rx={2} fill="#37474f" stroke={INK} strokeWidth={1.1} />
      <rect x={-10} y={-32} width={18} height={21} rx={4} fill="#8d6e63" stroke={INK} strokeWidth={1.2} />
      <circle cx={-1} cy={-37} r={6} fill="#f1c27d" stroke={INK} strokeWidth={1.2} />
      <path d="M-8,-37 A7,7 0 0 1 6,-37 L7,-34 L-9,-34 Z" fill="#9aa0a6" stroke={INK} strokeWidth={1.1} />
      <line x1={-1} y1={-44} x2={-1} y2={-48} stroke="#ff2e2e" strokeWidth={2.4} strokeLinecap="round" />
      {/* the tower shield */}
      <path d="M4,-38 L18,-34 L18,-8 Q11,0 4,-4 Z" fill="#b0bec5" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
      <path d="M7,-33 L15,-31 L15,-10 Q11,-5 7,-7 Z" fill="#e0b400" stroke={INK} strokeWidth={0.9} />
      <path d="M11,-28 V-12 M8,-21 H14" stroke="#7a4a1e" strokeWidth={2} />
    </>
  );
}

function Blimp() {
  return (
    <>
      <ellipse cx={0} cy={0} rx={13} ry={4} fill="rgba(23,23,23,0.2)" />
      <g className="sg-art-bob">
        {/* envelope */}
        <ellipse cx={0} cy={-36} rx={19} ry={9} fill="#9e9e9e" stroke={INK} strokeWidth={1.3} />
        <path d="M-19,-36 Q0,-30 19,-36" fill="none" stroke="#7b7b7b" strokeWidth={1.4} />
        <ellipse cx={-6} cy={-40} rx={8} ry={3} fill="#ffffff" opacity={0.35} />
        <path d="M-6,-45 Q0,-36 -6,-27 M6,-45 Q12,-36 6,-27" fill="none" stroke="#ff5722" strokeWidth={1.6} />
        <polygon points="17,-38 24,-44 24,-31 17,-34" fill="#ff5722" stroke={INK} strokeWidth={1} />
        {/* gondola and bomb */}
        <line x1={-5} y1={-28} x2={-4} y2={-23} stroke={INK} strokeWidth={1} />
        <line x1={5} y1={-28} x2={4} y2={-23} stroke={INK} strokeWidth={1} />
        <rect x={-7} y={-23} width={14} height={6} rx={2} fill="#6d4c41" stroke={INK} strokeWidth={1.1} />
        <circle cx={0} cy={-13} r={3.6} fill="#263238" stroke={INK} strokeWidth={1} />
        <line x1={0} y1={-17} x2={2} y2={-19} stroke="#ffb020" strokeWidth={1.2} />
        <g className="sg-art-prop" style={{ transformOrigin: '-21px -36px' }}>
          <ellipse cx={-21} cy={-36} rx={1.5} ry={6} fill="#cfd3da" stroke={INK} strokeWidth={0.8} />
        </g>
      </g>
    </>
  );
}

const TROOP_ART: Record<TroopKind, () => ReactNode> = {
  trooper: Trooper,
  ranger: Ranger,
  looter: Looter,
  ram: Ram,
  marksman: Marksman,
  medic: Medic,
  bulwark: Bulwark,
  wasp: Wasp,
  blimp: Blimp,
  titan: Titan,
};

export const TroopArt = memo(function TroopArt({ kind, className = '' }: { kind: TroopKind; className?: string }) {
  const Art = TROOP_ART[kind];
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
  return (
    <svg viewBox={DECO_VIEWBOX} className="sg-deco" aria-hidden="true">
      <ellipse cx={3} cy={1} rx={kind === 'rock' ? 15 : 13} ry={6} fill="rgba(23,23,23,0.25)" />
      {kind === 'tree' && (
        <>
          <rect x={-3} y={-22} width={6} height={22} rx={2} fill="#6d4c41" stroke={INK} strokeWidth={1.2} />
          <circle cx={0} cy={-34} r={15} fill="#43a047" stroke={INK} strokeWidth={1.3} />
          <circle cx={-8} cy={-28} r={9} fill="#388e3c" stroke={INK} strokeWidth={1.1} />
          <circle cx={8} cy={-26} r={8} fill="#2e7d32" stroke={INK} strokeWidth={1.1} />
          <circle cx={-4} cy={-40} r={5} fill="#81c784" />
        </>
      )}
      {kind === 'pine' && (
        <>
          <rect x={-2.5} y={-12} width={5} height={12} fill="#5d4037" stroke={INK} strokeWidth={1.1} />
          <polygon points="0,-56 14,-30 -14,-30" fill="#2e7d32" stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
          <polygon points="0,-42 17,-12 -17,-12" fill="#388e3c" stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
          <polygon points="0,-42 17,-12 0,-12" fill="rgba(0,0,0,0.18)" />
        </>
      )}
      {kind === 'rock' && (
        <>
          <polygon points="-15,0 -12,-12 -2,-18 10,-14 15,-3 8,3 -8,3" fill="#9e9e9e" stroke={INK} strokeWidth={1.3} strokeLinejoin="round" />
          <polygon points="-2,-18 10,-14 15,-3 4,-6" fill="#757575" />
          <polygon points="-12,-12 -2,-18 -4,-9" fill="#bdbdbd" />
        </>
      )}
      {kind === 'bush' && (
        <>
          <circle cx={-6} cy={-7} r={8} fill="#558b2f" stroke={INK} strokeWidth={1.1} />
          <circle cx={6} cy={-8} r={9} fill="#689f38" stroke={INK} strokeWidth={1.1} />
          <circle cx={0} cy={-13} r={7} fill="#7cb342" stroke={INK} strokeWidth={1.1} />
          <circle cx={4} cy={-10} r={1.6} fill="#ff2e2e" />
          <circle cx={-5} cy={-9} r={1.6} fill="#ff2e2e" />
        </>
      )}
    </svg>
  );
});
