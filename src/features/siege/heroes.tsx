/**
 * Rigged hero art for the battlefield. Each hero is the troop Humanoid rig
 * scaled up, with a cape, a signature weapon and headgear in the hero's own
 * colours, so heroes walk, swing and shoot with the same CSS rig animations
 * as troops (see "hero rigs" in siege.css). Portraits elsewhere still use the
 * rendered hero images.
 *
 * Coordinates match troops.tsx: feet on y = 0, facing right.
 */
import { memo, type ReactNode } from 'react';
import type { HeroId } from '../../../backend/src/shared/siege';
import { Ball, Bar, GroundShadow, Humanoid, INK, RoundShield, Sword, at, shade } from './troops';
import { HeroFx } from './troopFx';
import './artDefs';

export const HERO_VIEWBOX = '-24 -58 48 62';

/** A cape hanging from the shoulders, swaying behind the hero. */
function Cape({ c, trim = 'url(#ak-gold)', long = 1 }: { c: string; trim?: string; long?: number }) {
  const bottom = -3 + (1 - long) * 10;
  const d = `M-4.5,-26.5 Q-11,-16 -14,${bottom} Q-8,${bottom + 2.5} -2,${bottom - 1} Q0,-14 3,-26.5 Z`;
  return (
    <g className="tp-cape" style={at(-1, -26)}>
      <path d={d} fill={shade(c, -0.15)} stroke={INK} strokeWidth={1} strokeLinejoin="round" />
      <path d={d} fill="url(#ak-faceL)" />
      <path d={`M-14,${bottom} Q-8,${bottom + 2.5} -2,${bottom - 1}`} fill="none" stroke={trim} strokeWidth={1.4} />
    </g>
  );
}

function Crown({ y = -41, c = 'url(#ak-gold)', gem = '#ff2e63' }: { y?: number; c?: string; gem?: string }) {
  return (
    <g>
      <path d={`M-6,${y + 2} L-6.5,${y - 4} L-3,${y - 1} L1,${y - 6} L5,${y - 1} L8.5,${y - 4} L8,${y + 2} Z`} fill={c} stroke={INK} strokeWidth={0.9} strokeLinejoin="round" />
      <circle cx={1} cy={y - 0.6} r={1.4} fill={gem} stroke={INK} strokeWidth={0.5} />
      <circle cx={1} cy={y - 6.4} r={1} fill="#fffbe0" />
    </g>
  );
}

function Hammer() {
  return (
    <g transform="rotate(-40)">
      <rect x={-1.2} y={-15} width={2.4} height={18} rx={1} fill="url(#ak-wood)" stroke={INK} strokeWidth={0.8} />
      <rect x={-6} y={-21} width={12} height={7.5} rx={1.6} fill="#5c6670" stroke={INK} strokeWidth={1} />
      <rect x={-6} y={-21} width={12} height={7.5} rx={1.6} fill="url(#ak-metal)" />
      <rect x={-6.5} y={-18.6} width={13} height={2.4} fill="url(#ak-gold)" stroke={INK} strokeWidth={0.5} />
    </g>
  );
}

function Staff({ orb, len = 30, glow }: { orb: string; len?: number; glow?: boolean }) {
  return (
    <g>
      <rect x={-1.1} y={-len + 4} width={2.2} height={len} rx={1} fill="url(#ak-wood)" stroke={INK} strokeWidth={0.8} />
      <path d={`M-3,${-len + 6} Q0,${-len + 1} 3,${-len + 6}`} fill="none" stroke="url(#ak-gold)" strokeWidth={1.4} />
      <g className="tp-orb" style={at(0, -len)}>
        {glow && <circle cx={0} cy={-len} r={7} fill={orb} opacity={0.35} className="sg-art-pulse" />}
        <Ball cx={0} cy={-len} r={3.6} c={orb} />
      </g>
    </g>
  );
}

function Blade({ c = '#7cf7ff', len = 17 }: { c?: string; len?: number }) {
  return (
    <g transform="rotate(-50)">
      <rect x={-1.2} y={-1} width={2.4} height={5} rx={1} fill="#2b3440" stroke={INK} strokeWidth={0.8} />
      <rect x={-3.6} y={-2.6} width={7.2} height={1.8} rx={0.8} fill="#9aa6b4" stroke={INK} strokeWidth={0.7} />
      <path d={`M-1.7,-2.6 L-1.7,${-len} L0,${-len - 3} L1.7,${-len} L1.7,-2.6 Z`} fill={c} stroke={INK} strokeWidth={0.8} />
      <path d={`M-0.6,-3 L-0.6,${-len}`} stroke="#fff" strokeWidth={0.8} opacity={0.9} />
      <path d={`M-1.7,-2.6 L-1.7,${-len} L0,${-len - 3} L1.7,${-len} L1.7,-2.6 Z`} fill={c} opacity={0.35} className="sg-art-pulse" transform="scale(1.5 1.05)" />
    </g>
  );
}

function StarShield({ c }: { c: string }) {
  return (
    <g>
      <ellipse cx={-1} cy={0} rx={7.4} ry={8.4} fill={c} stroke={INK} strokeWidth={1} />
      <ellipse cx={-1} cy={0} rx={7.4} ry={8.4} fill="url(#ak-ball)" />
      <ellipse cx={-1} cy={0} rx={7.4} ry={8.4} fill="none" stroke="url(#ak-gold)" strokeWidth={1.6} />
      <path d="M-1,-5 L0.4,-1.6 L4,-1.4 L1.2,0.9 L2.2,4.4 L-1,2.4 L-4.2,4.4 L-3.2,0.9 L-6,-1.4 L-2.4,-1.6 Z" fill="url(#ak-gold)" stroke={INK} strokeWidth={0.5} />
    </g>
  );
}

function Dagger({ c = '#b6ff5e' }: { c?: string }) {
  return (
    <g transform="rotate(-70)">
      <rect x={-1} y={-1} width={2} height={3.6} rx={0.8} fill="#1b1b1b" stroke={INK} strokeWidth={0.7} />
      <path d="M-1.5,-2.2 L0,-12 L1.5,-2.2 Z" fill={c} stroke={INK} strokeWidth={0.8} strokeLinejoin="round" />
      <path d="M0,-2.4 L0,-11 L1.2,-2.4 Z" fill="rgba(0,0,0,0.25)" />
    </g>
  );
}

function Gauntlet({ c }: { c: string }) {
  return (
    <g>
      <circle cx={0} cy={0} r={6} fill={c} opacity={0.35} className="sg-art-pulse" />
      <Ball cx={0} cy={0} r={3.6} c={c} />
      <path d="M-2,-3.6 L1,-7 L0.4,-3.4 L3.4,-4.4" fill="none" stroke="#fffbe0" strokeWidth={0.9} className="sg-art-spark" />
    </g>
  );
}

/** The ranged hero's draw-and-loose arms, like the Ranger's but gilded. */
function BowArms({ shirt, skin }: { shirt: string; skin: string }) {
  const bowX = 13.5;
  return {
    back: (
      <g className="tp-draw" style={at(4, -22)}>
        <Bar x={-3.5} y={-24} w={10} h={3.8} c={shade(shirt, -0.2)} />
        <Ball cx={6.6} cy={-22.2} r={2.2} c={skin} />
        <g className="tp-arrow">
          <line x1={4} y1={-22.2} x2={19} y2={-22.2} stroke="#8b5a2b" strokeWidth={1.4} />
          <path d="M19,-24 L22.5,-22.2 L19,-20.4 Z" fill="url(#ak-steel)" stroke={INK} strokeWidth={0.6} />
          <path d="M4,-22.2 l-2.4,-1.8 M4,-22.2 l-2.4,1.8" stroke="#ffd54a" strokeWidth={1.2} />
        </g>
      </g>
    ),
    front: (
      <g className="tp-bowarm" style={at(4, -23)}>
        <g className="tp-string" style={at(bowX, -22)}>
          <path d={`M${bowX},-35 L6.6,-22.2 L${bowX},-9`} fill="none" stroke="#f5f0e0" strokeWidth={0.7} />
        </g>
        <Bar x={2} y={-24.8} w={11} h={3.8} c={shirt} />
        <path d={`M${bowX},-35.5 Q${bowX + 8},-22 ${bowX},-8.5`} fill="none" stroke={INK} strokeWidth={3.8} strokeLinecap="round" />
        <path d={`M${bowX},-35.5 Q${bowX + 8},-22 ${bowX},-8.5`} fill="none" stroke="url(#ak-gold)" strokeWidth={2.2} strokeLinecap="round" />
        <Ball cx={bowX + 1.6} cy={-22.6} r={2.3} c={skin} />
      </g>
    ),
  };
}

function Pauldrons({ c }: { c: string }) {
  return (
    <>
      <Ball cx={-6} cy={-24.5} r={3.6} c={c} />
      <Ball cx={6} cy={-24.5} r={3.6} c={c} />
    </>
  );
}

const HERO_RIGS: Record<HeroId, () => ReactNode> = {
  forge: () => (
    <Humanoid
      skin="#e6b48a"
      shirt="#1C8A8C"
      sleeve="#17777a"
      pants="#2c3e46"
      boots="#1d272c"
      bulk={7.6}
      limb={5}
      restF={-34}
      restB={16}
      back={<Cape c="#1C8A8C" />}
      itemF={<Hammer />}
      chest={
        <>
          <Pauldrons c="#7d8a96" />
          <circle cx={0.5} cy={-19.5} r={4} fill="#ff9d2e" opacity={0.5} className="sg-art-pulse" />
          <Ball cx={0.5} cy={-19.5} r={2.6} c="#ffcf5a" />
          <circle cx={0.5} cy={-19.5} r={3.4} fill="none" stroke="url(#ak-gold)" strokeWidth={1} />
        </>
      }
      head={
        <g>
          <path d="M-6.8,-34 Q-7,-44 1,-44 Q9,-44 9,-34 L9,-31 L-6.8,-31 Z" fill="#7d8a96" stroke={INK} strokeWidth={1} />
          <path d="M-6.8,-34 Q-7,-44 1,-44 Q9,-44 9,-34 L9,-31 L-6.8,-31 Z" fill="url(#ak-metal)" />
          <rect x={0} y={-35.2} width={9.6} height={2.6} rx={1} fill="#ffb02e" stroke={INK} strokeWidth={0.6} />
          <path d="M1,-44 V-48" stroke="#1C8A8C" strokeWidth={2.2} strokeLinecap="round" />
        </g>
      }
      face={<path d="M3,-28 q1.6,0.8 3,0" stroke={INK} strokeWidth={0.8} fill="none" />}
    />
  ),
  compass: () => (
    <Humanoid
      skin="#eec08f"
      shirt="#2F6B3A"
      sleeve="#285c32"
      pants="#3a3226"
      boots="#24170c"
      bulk={7}
      restF={-34}
      restB={14}
      back={<Cape c="#2F6B3A" />}
      itemF={<Sword len={17} />}
      itemB={<StarShield c="#2a5fa8" />}
      chest={
        <>
          <Pauldrons c="#c9a227" />
          <path d="M-7,-22 L7,-15" stroke="url(#ak-gold)" strokeWidth={1.8} />
        </>
      }
      head={
        <g>
          <path d="M-9,-37 Q1,-41 11,-37 L9,-35 Q1,-37.5 -7,-35 Z" fill="#2b2118" stroke={INK} strokeWidth={0.9} />
          <path d="M-5,-37.5 Q-4.5,-46 1.5,-46 Q7.5,-46 7.5,-37.5 Z" fill="#2b2118" stroke={INK} strokeWidth={0.9} />
          <path d="M-5,-38.5 Q1,-40 7.5,-38.5" fill="none" stroke="url(#ak-gold)" strokeWidth={1.2} />
          <path d="M-3,-44 Q-10,-50 -13,-44 Q-8,-45 -5,-42 Z" fill="#fff4d6" stroke={INK} strokeWidth={0.7} className="tp-plume" style={at(-3, -44)} />
        </g>
      }
    />
  ),
  thunder: () => (
    <Humanoid
      skin="#e3b087"
      shirt="#2B3A8C"
      sleeve="#24317a"
      pants="#1f2650"
      boots="#141832"
      restF={-14}
      restB={14}
      back={<Cape c="#2B3A8C" trim="#7cd3ff" />}
      itemF={<Staff orb="#7cd3ff" glow />}
      chest={<path d="M0,-24 L-2,-19 L1,-19 L-1,-14" fill="none" stroke="#ffe14a" strokeWidth={1.6} strokeLinejoin="round" />}
      head={
        <g>
          <path d="M-8,-29 Q-9.5,-46 1,-46.5 Q11,-46 10,-31 L8,-33 Q7,-39.5 1,-39.5 Q-4,-39 -5,-29 Z" fill="#24317a" stroke={INK} strokeWidth={1} />
          <path d="M-8,-29 Q-9.5,-46 1,-46.5 L-1,-41 Q-4.6,-38 -5,-29 Z" fill="rgba(255,255,255,0.14)" />
          <path d="M0,-27 Q4,-20 8,-26 Q6,-23 3.6,-23.4 Z" fill="#e8ecf2" stroke={INK} strokeWidth={0.6} />
        </g>
      }
    />
  ),
  rust: () => (
    <Humanoid
      skin="#a1673f"
      shirt="#C8602E"
      sleeve="#a84f25"
      pants="#5a3a24"
      boots="#3a2414"
      bulk={11.5}
      limb={6.8}
      headR={6}
      fist={5}
      restF={-12}
      restB={14}
      chest={
        <>
          <Ball cx={-11} cy={-25.5} r={4.6} c="#8d7a68" />
          <Ball cx={11} cy={-25.5} r={4.6} c="#8d7a68" />
          <path d="M-7,-23 L-3,-17 L2,-21 L6,-15" fill="none" stroke="#ffb74d" strokeWidth={1.4} className="sg-art-pulse" />
        </>
      }
      face={
        <g>
          <rect x={-2} y={-33} width={9} height={2.6} rx={1} fill="#2a1408" />
          <rect x={-1} y={-32.4} width={7} height={1.4} rx={0.7} fill="#ffb74d" className="sg-art-pulse" />
        </g>
      }
      head={<path d="M-4,-38 L-1,-41 L2,-38.6 L5,-41.4 L7,-37.6" fill="none" stroke="#5a3a24" strokeWidth={1.6} strokeLinejoin="round" />}
    />
  ),
  viper: () => (
    <Humanoid
      skin="#cfa07a"
      shirt="#262626"
      sleeve="#1e1e1e"
      pants="#161616"
      boots="#0d0d0d"
      restF={-44}
      restB={-20}
      back={<Cape c="#232323" trim="#8BE02E" />}
      itemF={<Dagger />}
      itemB={<Dagger />}
      chest={<path d="M-6.5,-22 L6.5,-16 M-6.5,-16 L6.5,-22" stroke="#8BE02E" strokeWidth={1} opacity={0.8} />}
      head={
        <g>
          <path d="M-7.6,-29 Q-9,-45.5 1,-45.5 Q10.6,-45.5 9.6,-31 L8.6,-29 L-5,-29 Z" fill="#1e1e1e" stroke={INK} strokeWidth={1} />
          <rect x={-1.5} y={-35.5} width={10.6} height={3.4} rx={1.4} fill="#0d0d0d" />
          <circle cx={5.4} cy={-33.8} r={1} fill="#8BE02E" />
          <circle cx={1.4} cy={-33.8} r={0.9} fill="#8BE02E" />
          <path d="M-7.6,-31 Q-12,-29 -13,-24 Q-10,-27 -7,-27.4 Z" fill="#1e1e1e" stroke={INK} strokeWidth={0.7} className="tp-plume" style={at(-7, -30)} />
        </g>
      }
      face={<g />}
    />
  ),
  arrow: () => {
    const arms = BowArms({ shirt: '#5B7A2E', skin: '#eec08f' });
    return (
      <Humanoid
        skin="#eec08f"
        shirt="#5B7A2E"
        pants="#5c4128"
        boots="#3a2a1a"
        back={
          <>
            <Cape c="#4a6626" trim="#c9a227" />
            <rect x={-9.5} y={-31} width={4.6} height={14} rx={1.6} fill="url(#ak-wood)" stroke={INK} strokeWidth={0.9} transform="rotate(-18 -7 -24)" />
            <path d="M-12,-34 l1.6,-3 M-10,-34.6 l1.4,-3.2 M-8.2,-35 l1,-3" stroke="#ffd54a" strokeWidth={1.3} strokeLinecap="round" />
          </>
        }
        armsB={arms.back}
        armsF={arms.front}
        chest={<path d="M-6.5,-22 L6.5,-16" stroke="#7a4a1e" strokeWidth={1.8} />}
        head={
          <g>
            <path d="M-6.8,-28 Q-8.5,-42 1,-43.5 Q8.4,-44 9.4,-33 L7.4,-33.6 Q6,-38.8 1,-38.8 Q-3,-38.4 -3.4,-30 Z" fill="#4a6626" stroke={INK} strokeWidth={1} />
            <path d="M-2,-43 Q-8,-46 -11,-40.5 Q-6.5,-42 -4,-39.6 Z" fill="#4a6626" stroke={INK} strokeWidth={0.9} />
            <path d="M3,-43.6 L9,-49 L7,-42.6 Z" fill="#d8d0c0" stroke={INK} strokeWidth={0.6} />
          </g>
        }
      />
    );
  },
  mystic: () => (
    <Humanoid
      skin="#eac3a0"
      shirt="#6B3FA0"
      sleeve="#5a338a"
      pants="#3a2463"
      boots="#24163e"
      restF={-14}
      restB={16}
      back={<Cape c="#4a2a78" trim="#ff9df5" long={1.1} />}
      itemF={<Staff orb="#e45cff" glow len={32} />}
      chest={
        <>
          <path d="M-6.5,-13 L6.5,-13" stroke="url(#ak-gold)" strokeWidth={1.6} />
          <polygon points="0.5,-23 3,-19.5 0.5,-16 -2,-19.5" fill="#e45cff" stroke={INK} strokeWidth={0.6} className="sg-art-pulse" />
        </>
      }
      head={
        <g>
          <path d="M-9.5,-36 Q1,-39 12,-36 L10,-34.4 Q1,-36.6 -7.5,-34.4 Z" fill="#4a2a78" stroke={INK} strokeWidth={0.9} />
          <path d="M-5.6,-37 Q0,-41 7,-37 L3,-52 Q1,-54.5 -1,-51 Z" fill="#5a338a" stroke={INK} strokeWidth={1} strokeLinejoin="round" />
          <path d="M-5.6,-37 Q0,-41 7,-37 L3,-52 Q1,-54.5 -1,-51 Z" fill="url(#ak-cyl)" />
          <path d="M-5,-38.6 Q0.6,-41.4 6.4,-38.6" fill="none" stroke="url(#ak-gold)" strokeWidth={1.2} />
          <circle cx={1.6} cy={-46} r={1.2} fill="#ffe14a" className="sg-art-spark" />
        </g>
      }
    />
  ),
  micro: () => (
    <Humanoid
      skin="#f3c597"
      shirt="#FF6B4A"
      sleeve="#e2563a"
      pants="#3b2a4a"
      boots="#23162e"
      bulk={5.8}
      limb={4}
      headR={7.8}
      restF={-40}
      restB={20}
      back={<Cape c="#ff8f6b" trim="#fff35a" long={0.8} />}
      itemF={<Gauntlet c="#ffb02e" />}
      itemB={<Gauntlet c="#ffb02e" />}
      chest={<path d="M-2,-24 L1.6,-19 L-0.4,-19 L2.6,-14" fill="none" stroke="#fff35a" strokeWidth={1.6} strokeLinejoin="round" />}
      head={
        <g>
          <path d="M-7,-37 Q-6,-44.6 1,-44.6 Q8.6,-44.6 9,-37" fill="#ff8f6b" stroke={INK} strokeWidth={1} />
          <rect x={-6.6} y={-37.6} width={16.4} height={4.2} rx={2} fill="#2b3440" stroke={INK} strokeWidth={0.8} />
          <circle cx={5.4} cy={-35.5} r={1.9} fill="#7cf7ff" stroke={INK} strokeWidth={0.5} />
          <circle cx={1} cy={-35.5} r={1.7} fill="#7cf7ff" stroke={INK} strokeWidth={0.5} />
          <path d="M-1,-44.4 Q2,-50 7,-48 Q3,-47 2,-44.2 Z" fill="#fff35a" stroke={INK} strokeWidth={0.6} className="tp-plume" style={at(1, -44.4)} />
        </g>
      }
    />
  ),
  axiom: () => (
    <Humanoid
      skin="#cfe0ea"
      shirt="#4FC3D9"
      sleeve="#3aa9bf"
      pants="#3b4b5c"
      boots="#222c36"
      restF={-36}
      restB={14}
      back={<Cape c="#2e8ea3" trim="#e8fbff" long={0.9} />}
      itemF={<Blade />}
      chest={
        <>
          <Pauldrons c="#9fb3c2" />
          <rect x={-4} y={-23} width={9} height={6} rx={1.4} fill="#1f2a36" stroke={INK} strokeWidth={0.7} />
          <rect x={-3} y={-22} width={7} height={1.2} fill="#7cf7ff" className="sg-art-pulse" />
          <rect x={-3} y={-19.6} width={4.6} height={1.2} fill="#7cf7ff" className="sg-art-pulse" />
        </>
      }
      face={
        <g>
          <rect x={-1.6} y={-35.6} width={10.8} height={4} rx={2} fill="#14202b" />
          <rect x={-0.6} y={-34.4} width={8.8} height={1.6} rx={0.8} fill="#7cf7ff" className="sg-art-pulse" />
        </g>
      }
      head={
        <g>
          <path d="M1,-41.4 V-46" stroke="#9fb3c2" strokeWidth={1.4} />
          <circle cx={1} cy={-46.6} r={1.6} fill="#7cf7ff" className="sg-art-pulse" />
        </g>
      }
    />
  ),
  sun: () => (
    <Humanoid
      skin="#efc495"
      shirt="#E0A82E"
      sleeve="#c99322"
      pants="#7a2f2a"
      boots="#3e1714"
      bulk={7}
      restF={-26}
      restB={14}
      back={<Cape c="#a3242c" long={1.15} />}
      itemF={<Staff orb="#ffe14a" glow len={26} />}
      itemB={<RoundShield />}
      chest={
        <>
          <Pauldrons c="#ffd54a" />
          <path d="M-6.5,-16 L6.5,-16" stroke="#a3242c" strokeWidth={2} />
          <circle cx={0.5} cy={-21} r={2.2} fill="url(#ak-gold)" stroke={INK} strokeWidth={0.6} />
        </>
      }
      head={<Crown />}
    />
  ),
};

/** Ranged heroes loose arrows; the rest swing. */
export const RANGED_HEROES = new Set<HeroId>(['arrow']);

export const HeroRig = memo(function HeroRig({ id, className = '' }: { id: HeroId; className?: string }) {
  const Art = HERO_RIGS[id];
  return (
    <svg viewBox={HERO_VIEWBOX} className={`sg-tart sg-herorig sg-herorig--${id} ${RANGED_HEROES.has(id) ? 'sg-herorig--ranged' : ''} ${className}`} aria-hidden="true">
      <GroundShadow rx={12} ry={4.4} />
      <Art />
      {!RANGED_HEROES.has(id) && <HeroFx />}
    </svg>
  );
});
