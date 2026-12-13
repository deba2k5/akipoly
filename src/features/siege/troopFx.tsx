/**
 * Attack effects drawn over the troop rigs: slash trails, hit sparks, dust
 * kicks, shockwaves, gun smoke and casings. They are hidden unless the
 * sprite has .sg-attacking, and run on the same --atk cycle as the rig's
 * swing (siege.css, "troop attack fx"). Each element sets --h, the point in
 * the swing (0..1) where its effect starts, so a spark lands exactly when
 * the sword or fist does.
 *
 * Coordinates match troops.tsx: feet on y = 0, facing right.
 */
import type { CSSProperties, ReactNode } from 'react';
import type { TroopKind } from '../../../backend/src/shared/siege';
import { INK } from './troops';

const h = (v: number, extra: CSSProperties = {}): CSSProperties => ({ ['--h' as string]: v, ...extra });
const star = (r: number, n = 8) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const rr = i % 2 ? r * 0.38 : r;
    return `${(Math.cos(a) * rr).toFixed(2)},${(Math.sin(a) * rr).toFixed(2)}`;
  }).join(' ');

/** Bright impact star with a hot core and flying sparks. */
function Hit({ x, y, r = 6, at, c = '#fff6c8' }: { x: number; y: number; r?: number; at: number; c?: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="tpx tpx-pop" style={h(at)}>
        <circle r={r * 0.9} fill="url(#ak-fire)" opacity={0.75} />
        <polygon points={star(r)} fill={c} stroke="#ffb020" strokeWidth={0.6} strokeLinejoin="round" />
        <circle r={r * 0.32} fill="#fff" />
        {[20, 80, 150, 220, 290].map((a) => (
          <line key={a} x1={0} y1={0} x2={r * 1.7} y2={0} stroke="#ffd54a" strokeWidth={0.9} strokeLinecap="round" transform={`rotate(${a})`} strokeDasharray={`${r * 0.5} ${r * 0.7}`} strokeDashoffset={-r * 0.9} />
        ))}
      </g>
    </g>
  );
}

/** Dust kicked up at the feet, drifting to one side. */
function Dust({ x, at, dx = 4, big = 1 }: { x: number; at: number; dx?: number; big?: number }) {
  return (
    <g transform={`translate(${x} 0)`}>
      {[0, 1, 2].map((i) => (
        <ellipse
          key={i}
          cx={(i - 1) * 3.2 * big}
          cy={-1.2 - i * 0.4}
          rx={3.6 * big}
          ry={2.4 * big}
          fill="url(#ak-smoke)"
          className="tpx tpx-dust"
          style={h(at + i * 0.015, { ['--dx' as string]: `${(i - 1) * dx}px` })}
        />
      ))}
    </g>
  );
}

/** Crescent trail of a weapon swung around the shoulder. */
function Slash({ at, r1 = 24, r0 = 16, c = '#ffffff', edge = '#ffd54a', sx = 4, sy = -24, from = -82, to = 42 }: {
  at: number; r1?: number; r0?: number; c?: string; edge?: string; sx?: number; sy?: number; from?: number; to?: number;
}) {
  const p = (r: number, deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(sx + Math.cos(a) * r).toFixed(2)},${(sy + Math.sin(a) * r).toFixed(2)}`;
  };
  const d = `M${p(r1, from)} A${r1},${r1} 0 0 1 ${p(r1, to)} L${p(r0 + 2, to - 6)} A${r0},${r0} 0 0 0 ${p(r0, from + 10)} Z`;
  return (
    <g className="tpx tpx-slash" style={h(at, { transformOrigin: `${sx}px ${sy}px` })}>
      <path d={d} fill={c} opacity={0.82} />
      <path d={`M${p(r1, from)} A${r1},${r1} 0 0 1 ${p(r1, to)}`} fill="none" style={{ stroke: edge }} strokeWidth={1.4} strokeLinecap="round" />
    </g>
  );
}

/** Ground shockwave ring. */
function Ring({ x, y = 0, rx, at, c = '#fff3c4' }: { x: number; y?: number; rx: number; at: number; c?: string }) {
  return (
    <ellipse cx={x} cy={y} rx={rx} ry={rx * 0.34} fill="none" stroke={c} strokeWidth={1.8} className="tpx tpx-ring" style={h(at)} />
  );
}

/** Chunks of rubble flung out of an impact. */
function Debris({ x, y, at, n = 4 }: { x: number; y: number; at: number; n?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {Array.from({ length: n }, (_, i) => {
        const dx = (i - (n - 1) / 2) * 5 + 2;
        const dy = -6 - (i % 2) * 4;
        return (
          <rect key={i} x={-1.1} y={-1.1} width={2.2} height={2.2} rx={0.4} fill={i % 2 ? '#8d6e63' : '#b0a090'} stroke={INK} strokeWidth={0.5}
            className="tpx tpx-debris" style={h(at, { ['--dx' as string]: `${dx}px`, ['--dy' as string]: `${dy}px`, ['--ly' as string]: `${(i % 3) * 1.6 - 1}px` })} />
        );
      })}
    </g>
  );
}

/** Gun smoke drifting off a muzzle. */
function Smoke({ x, y, at }: { x: number; y: number; at: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0, 1, 2].map((i) => (
        <circle key={i} cx={i * 2.4} cy={-i * 1.2} r={2.2 + i * 0.6} fill="url(#ak-smoke)" className="tpx tpx-smoke" style={h(at + i * 0.03)} />
      ))}
    </g>
  );
}

const FX: Record<TroopKind, ReactNode> = {
  // Overhead sword chop lands at 56% of the swing.
  trooper: (
    <>
      <Slash at={0.42} />
      <Hit x={22} y={-9} r={8} at={0.55} />
      <Dust x={15} at={0.56} />
    </>
  ),
  // Ranger looses at 62%: a white streak chases the arrow off the bow.
  ranger: (
    <>
      <g className="tpx tpx-streak" style={h(0.62, { transformOrigin: '20px -22px' })}>
        <path d="M14,-22.2 L34,-23 L34,-21.4 Z" fill="#ffffff" opacity={0.85} />
        <line x1={20} y1={-22.2} x2={36} y2={-22.2} stroke="#8b5a2b" strokeWidth={1.4} />
        <path d="M36,-24 L39,-22.2 L36,-20.4 Z" fill="#cfd8dc" stroke={INK} strokeWidth={0.6} />
      </g>
      <circle cx={8} cy={-22.2} r={3} fill="#ffffff" className="tpx tpx-pop" style={h(0.62)} />
    </>
  ),
  // Looter stabs twice: 28% and 58%.
  looter: (
    <>
      <Hit x={17} y={-19} r={5.4} at={0.27} />
      <Hit x={17} y={-17} r={6} at={0.57} />
      <Dust x={6} at={0.26} dx={-3} big={0.8} />
    </>
  ),
  // Ram Drone slams at 60%: sparks and rubble.
  ram: (
    <>
      <Hit x={17} y={-14} r={9} at={0.58} />
      <Debris x={17} y={-12} at={0.6} n={4} />
    </>
  ),
  // Marksman fires at the start of each cycle: smoke, a ring and an ejected casing.
  marksman: (
    <>
      <circle cx={30} cy={-22.3} r={3.6} fill="none" stroke="#fff3c4" strokeWidth={1.2} className="tpx tpx-ring" style={h(0.01)} />
      <Smoke x={31} y={-23} at={0.02} />
      <rect x={6} y={-26} width={2.6} height={1.3} rx={0.5} fill="url(#ak-gold)" stroke={INK} strokeWidth={0.4} className="tpx tpx-casing" style={h(0.02)} />
    </>
  ),
  // Medic: rising heal crosses while the ring spreads.
  medic: (
    <>
      {[[-9, -18, 0.5], [9, -26, 0.58], [1, -36, 0.66]].map(([x, y, a]) => (
        <path key={a} d={`M${x},${y! - 2.6} V${y! + 2.6} M${x! - 2.6},${y} H${x! + 2.6}`} stroke="#2ecc71" strokeWidth={2.2} strokeLinecap="round"
          className="tpx tpx-rise" style={h(a!)} />
      ))}
    </>
  ),
  // Bulwark bashes with the shield at 55%.
  bulwark: (
    <>
      <g className="tpx tpx-speed" style={h(0.48)}>
        <path d="M-6,-24 h-7 M-7,-17 h-9 M-6,-10 h-7" stroke="#ffffff" strokeWidth={1.3} strokeLinecap="round" />
      </g>
      <Hit x={19} y={-14} r={9} at={0.54} />
      <Dust x={-2} at={0.5} dx={-4} />
    </>
  ),
  // Sky Wasp stings at the bottom of its dive (58%).
  wasp: (
    <>
      <Hit x={26} y={-18} r={6} at={0.57} c="#e7ffb0" />
      {[0, 1, 2].map((i) => (
        <circle key={i} cx={26 + i * 1.6} cy={-16 + i} r={1} fill="#9ccc65" stroke={INK} strokeWidth={0.4}
          className="tpx tpx-debris" style={h(0.58, { ['--dx' as string]: `${2 + i * 2}px`, ['--dy' as string]: `${6 + i * 2}px` })} />
      ))}
    </>
  ),
  // Blast Blimp's bomb reaches the ground at 82%.
  blimp: (
    <>
      <g transform="translate(0 1)">
        <g className="tpx tpx-pop" style={h(0.82)}>
          <circle r={9} fill="url(#ak-fire)" />
          <polygon points={star(9, 9)} fill="#fff6c8" opacity={0.9} />
          <circle r={3} fill="#fff" />
        </g>
      </g>
      <Ring x={0} y={1} rx={20} at={0.82} />
      <Smoke x={-3} y={-6} at={0.85} />
      <Debris x={0} y={0} at={0.83} n={5} />
    </>
  ),
  // Siege Titan slams both fists at 60%: shockwave, dust, rubble.
  titan: (
    <>
      <ellipse cx={14} cy={0} rx={16} ry={5.4} fill="rgba(255,236,170,0.55)" className="tpx tpx-ring" style={h(0.6)} />
      <Ring x={14} rx={20} at={0.6} />
      <Ring x={14} rx={13} at={0.64} c="#ffd54a" />
      <Hit x={16} y={-4} r={11} at={0.59} />
      <Dust x={4} at={0.6} dx={-5} big={1.3} />
      <Dust x={22} at={0.61} dx={5} big={1.3} />
      <Debris x={16} y={-2} at={0.61} n={5} />
      <path d="M10,1 l3,-1.4 l2,1.6 l3,-1.2 M16,0.6 l1,2" stroke={INK} strokeWidth={0.8} fill="none" className="tpx tpx-crack" style={h(0.6)} />
    </>
  ),
};

export function TroopFx({ kind }: { kind: TroopKind }) {
  return <g className="tpx-layer">{FX[kind]}</g>;
}

/** Melee heroes: a coloured sword trail and impact on their chop (56%). */
export function HeroFx() {
  return (
    <g className="tpx-layer tpx-layer--hero">
      <Slash at={0.42} r1={27} r0={18} edge="var(--hero, #ffd54a)" />
      <Hit x={24} y={-9} r={9} at={0.55} />
      <Dust x={16} at={0.56} />
    </g>
  );
}
