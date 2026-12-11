/**
 * Rigged troop art. Every troop is built from separate parts (legs, arms,
 * head, weapon) in named groups, so CSS can animate a real walk cycle and a
 * per-troop attack (see "troop rigs" in siege.css). The sprite adds
 * .sg-walking or .sg-attacking; with neither, troops idle and breathe.
 *
 * Coordinates: TROOP_VIEWBOX '-20 -46 40 50', feet on y = 0, facing right.
 * Light comes from the upper left, like the buildings: parts get a cel
 * shadow on their right side and a highlight on their left.
 */
import type { CSSProperties, ReactNode } from 'react';
import type { TroopKind } from '../../../backend/src/shared/siege';

const INK = '#171717';
const S = 1.2;

/** transform-origin in the SVG's own units (transform-box is view-box). */
const at = (x: number, y: number): CSSProperties => ({ transformOrigin: `${x}px ${y}px` });

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return `#${((ch((n >> 16) & 255) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).padStart(6, '0')}`;
}

/** A cel-shaded rounded bar (limbs, torsos). (x, y) is the top-left corner. */
function Bar({ x, y, w, h, c, r = w / 2 }: { x: number; y: number; w: number; h: number; c: string; r?: number }) {
  const sw = w * 0.42;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={r} fill={c} stroke={INK} strokeWidth={S} />
      <rect x={x + w - sw - 0.5} y={y + 0.7} width={sw} height={h - 1.4} rx={Math.min(r, sw / 2)} fill="rgba(0,0,0,0.24)" />
      <rect x={x + 0.9} y={y + 1.1} width={Math.max(0.9, w * 0.2)} height={h * 0.5} rx={0.6} fill="rgba(255,255,255,0.45)" />
    </g>
  );
}

/** A cel-shaded ball (heads, hands, fists, orbs). */
function Ball({ cx, cy, r, c, stroke = true }: { cx: number; cy: number; r: number; c: string; stroke?: boolean }) {
  const i = r - 0.7;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill={c} stroke={stroke ? INK : 'none'} strokeWidth={S} />
      <path d={`M${cx + i * 0.15},${cy - i} A${i},${i} 0 0 1 ${cx + i * 0.15},${cy + i} A${i * 0.62},${i} 0 0 0 ${cx + i * 0.15},${cy - i} Z`} fill="rgba(0,0,0,0.2)" />
      <ellipse cx={cx - r * 0.38} cy={cy - r * 0.42} rx={r * 0.3} ry={r * 0.2} fill="rgba(255,255,255,0.6)" />
    </g>
  );
}

function GroundShadow({ rx = 10, ry = 3.6 }: { rx?: number; ry?: number }) {
  return (
    <g className="tp-shadow" style={at(0, 0)}>
      <ellipse cx={0.6} cy={0.2} rx={rx} ry={ry} fill="rgba(23,23,23,0.32)" />
      <ellipse cx={0.6} cy={0.2} rx={rx * 0.6} ry={ry * 0.6} fill="rgba(23,23,23,0.18)" />
    </g>
  );
}

// ------------------------------------------------------------------ the humanoid rig

interface Rig {
  skin: string;
  shirt: string;
  sleeve?: string;
  pants: string;
  boots: string;
  /** Torso half-width, limb width and head radius. */
  bulk?: number;
  limb?: number;
  headR?: number;
  /** Headgear and face extras, drawn over the head. */
  head?: ReactNode;
  /** Replace the default face. */
  face?: ReactNode;
  /** Behind everything (capes, sacks, quivers). */
  back?: ReactNode;
  /** Over the torso (belts, crosses, plates). */
  chest?: ReactNode;
  /** Items held in the hands, drawn with the hand at (0, 0). */
  itemF?: ReactNode;
  itemB?: ReactNode;
  /** Rest angle of each arm in degrees (0 hangs straight down, negative swings forward). */
  restF?: number;
  restB?: number;
  /** Replace the arms entirely (aiming poses). Drawn in body space. */
  armsF?: ReactNode;
  armsB?: ReactNode;
  fist?: number;
}

function Humanoid(p: Rig) {
  const bulk = p.bulk ?? 6.5;
  const limb = p.limb ?? 4.4;
  const hr = p.headR ?? 7.4;
  const sleeve = p.sleeve ?? p.shirt;
  const fist = p.fist ?? 2.4;
  const hipY = -12.5;
  const shY = -24.5;
  const legB = -bulk * 0.42 - limb / 2;
  const legF = bulk * 0.25 - limb / 2;
  const shB = -bulk + 1.6;
  const shF = bulk - 2.2;
  const armLen = 10;
  const headY = shY - hr - 1.6;

  const leg = (x: number, c: string, b: string) => (
    <>
      <Bar x={x} y={hipY - 1} w={limb} h={-hipY - 1.4} c={c} r={limb / 2.4} />
      <path d={`M${x - 0.5},${-3.6} h${limb + 1.2} q2.6,0 2.6,2.2 v0.6 q0,1 -1,1 h${-(limb + 2.8)} q-0.8,0 -0.8,-0.9 Z`} fill={b} stroke={INK} strokeWidth={S} strokeLinejoin="round" />
    </>
  );
  const arm = (sx: number, rest: number, c: string, item: ReactNode, back: boolean) => (
    <g transform={`rotate(${rest} ${sx} ${shY})`}>
      {back && item}
      <Bar x={sx - limb / 2 + 0.2} y={shY - 1.4} w={limb - 0.4} h={armLen} c={c} />
      <Ball cx={sx} cy={shY + armLen - 0.6} r={fist} c={p.skin} />
      {!back && <g transform={`translate(${sx} ${shY + armLen - 0.6})`}>{item}</g>}
    </g>
  );

  return (
    <g className="tp-root" style={at(0, 0)}>
      <g className="tp-lean" style={at(0, 0)}>
        <g className="tp-legB" style={at(legB + limb / 2, hipY)}>
          {leg(legB, shade(p.pants, -0.22), shade(p.boots, -0.2))}
        </g>
        <g className="tp-bob" style={at(0, hipY)}>
          {p.back}
          {p.armsB ?? (
            <g className="tp-armB" style={at(shB, shY)}>
              {arm(shB, p.restB ?? 10, shade(sleeve, -0.22), <g transform={`translate(${shB} ${shY + armLen - 0.6})`}>{p.itemB}</g>, true)}
            </g>
          )}
        </g>
        <g className="tp-legF" style={at(legF + limb / 2, hipY)}>
          {leg(legF, p.pants, p.boots)}
        </g>
        <g className="tp-bob" style={at(0, hipY)}>
          <g className="tp-torso" style={at(0, hipY)}>
            <Bar x={-bulk} y={shY - 2} w={bulk * 2} h={-hipY + shY + 3.6} c={p.shirt} r={bulk * 0.55} />
            <rect x={-bulk + 0.6} y={hipY - 2.6} width={bulk * 2 - 1.2} height={2.6} fill={shade(p.pants, -0.35)} />
            {p.chest}
          </g>
          <g className="tp-head" style={at(0.5, shY)}>
            <Ball cx={1} cy={headY} r={hr} c={p.skin} />
            {p.face ?? (
              <g>
                <ellipse cx={4.6} cy={headY - 0.2} rx={1.5} ry={2} fill="#fff" stroke={INK} strokeWidth={0.7} />
                <circle cx={5.1} cy={headY + 0.1} r={0.95} fill={INK} />
                <ellipse cx={0.6} cy={headY - 0.2} rx={1.2} ry={1.8} fill="#fff" stroke={INK} strokeWidth={0.7} />
                <circle cx={1} cy={headY + 0.1} r={0.8} fill={INK} />
                <path d={`M3.4,${headY - 3} l2.8,-0.6 M-0.4,${headY - 2.8} l2.2,-0.3`} stroke={INK} strokeWidth={1} strokeLinecap="round" />
                <path d={`M2.6,${headY + 3.4} q1.6,1 3,0`} stroke={INK} strokeWidth={0.9} fill="none" strokeLinecap="round" />
                <ellipse cx={6.4} cy={headY + 2.4} rx={1.1} ry={0.7} fill="rgba(255,90,90,0.35)" />
              </g>
            )}
            {p.head}
          </g>
          {p.armsF ?? (
            <g className="tp-armF" style={at(shF, shY)}>
              {arm(shF, p.restF ?? -20, sleeve, p.itemF, false)}
            </g>
          )}
        </g>
      </g>
    </g>
  );
}

// ------------------------------------------------------------------ items

function Sword({ len = 15 }: { len?: number }) {
  return (
    <g transform="rotate(-48)">
      <rect x={-1.2} y={-1} width={2.4} height={5} rx={1} fill="#6d4c41" stroke={INK} strokeWidth={0.9} />
      <rect x={-4} y={-2.6} width={8} height={2} rx={1} fill="#e0b400" stroke={INK} strokeWidth={0.9} />
      <path d={`M-1.9,-2.6 L-1.9,${-len} L0,${-len - 3} L1.9,${-len} L1.9,-2.6 Z`} fill="#e8edf2" stroke={INK} strokeWidth={1} strokeLinejoin="round" />
      <path d={`M0,-3 L0,${-len - 1.5} L1.6,${-len} L1.6,-3 Z`} fill="rgba(0,0,0,0.18)" />
      <line x1={-0.9} y1={-4} x2={-0.9} y2={-len + 1} stroke="#fff" strokeWidth={0.8} opacity={0.8} />
    </g>
  );
}

function RoundShield() {
  return (
    <g>
      <ellipse cx={-1} cy={0} rx={6.6} ry={7.6} fill="#9b6a3c" stroke={INK} strokeWidth={S} />
      <ellipse cx={-1} cy={0} rx={4.6} ry={5.6} fill="#b98250" stroke="#6b4423" strokeWidth={0.8} />
      <path d="M-1,-7 A6,7 0 0 1 -1,7 A4,7 0 0 0 -1,-7 Z" fill="rgba(0,0,0,0.2)" />
      <Ball cx={-1} cy={0} r={1.9} c="#f1c40f" />
    </g>
  );
}

function Dagger() {
  return (
    <g transform="rotate(-70)">
      <rect x={-1} y={-1} width={2} height={3.6} rx={0.8} fill="#3e2723" stroke={INK} strokeWidth={0.8} />
      <rect x={-2.8} y={-2.2} width={5.6} height={1.4} rx={0.6} fill="#9aa0a6" stroke={INK} strokeWidth={0.7} />
      <path d="M-1.4,-2.2 L0,-10.5 L1.4,-2.2 Z" fill="#e8edf2" stroke={INK} strokeWidth={0.9} strokeLinejoin="round" />
      <path d="M0,-2.4 L0,-10 L1.2,-2.4 Z" fill="rgba(0,0,0,0.18)" />
    </g>
  );
}

// ------------------------------------------------------------------ troops

function Trooper() {
  return (
    <>
      <GroundShadow />
      <Humanoid
        skin="#f3c28f"
        shirt="#d9463b"
        sleeve="#c23a30"
        pants="#5a3d2b"
        boots="#3b2618"
        restF={-30}
        restB={18}
        itemF={<Sword />}
        itemB={<RoundShield />}
        chest={
          <>
            <path d="M-6.5,-22 L6.5,-16" stroke="#6b4423" strokeWidth={2} />
            <rect x={-2} y={-12.8} width={4} height={2.6} rx={0.6} fill="#f1c40f" stroke={INK} strokeWidth={0.7} />
          </>
        }
        head={
          <g>
            <path d="M-7,-36 Q-7,-44.4 1,-44.4 Q9,-44.4 9,-36 L8,-35 L-6,-35 Z" fill="#b7bec6" stroke={INK} strokeWidth={S} strokeLinejoin="round" />
            <path d="M1,-44.4 Q9,-44.4 9,-36 L8,-35 L4,-35 Q5.4,-40 1,-44.4 Z" fill="rgba(0,0,0,0.2)" />
            <path d="M-4.6,-41.6 Q-2,-43.4 0,-43.6" stroke="#fff" strokeWidth={1} fill="none" opacity={0.8} />
            <rect x={-7.2} y={-36.8} width={16.4} height={2.4} rx={1} fill="#8f969e" stroke={INK} strokeWidth={0.9} />
            <path d="M0.5,-44.4 Q-1,-49.4 -6.4,-49 Q-3.2,-46.6 -2.6,-44 Z" fill="#e53935" stroke={INK} strokeWidth={0.9} className="tp-plume" style={at(0.5, -44.4)} />
          </g>
        }
      />
    </>
  );
}

function Ranger() {
  // Aiming pose: both arms forward, bow in front; .tp-draw pulls the string.
  const bowX = 13.5;
  return (
    <>
      <GroundShadow />
      <Humanoid
        skin="#f0bf8c"
        shirt="#2e8b3e"
        pants="#5c4128"
        boots="#3a2a1a"
        back={
          <g>
            <rect x={-9.5} y={-30} width={4.6} height={14} rx={1.6} fill="#8b5a2b" stroke={INK} strokeWidth={S} transform="rotate(-18 -7 -23)" />
            <path d="M-12,-33 l1.6,-3 M-10,-33.6 l1.4,-3.2 M-8.2,-34 l1,-3" stroke="#f5f0e0" strokeWidth={1.3} strokeLinecap="round" />
          </g>
        }
        armsB={
          <g className="tp-draw" style={at(4, -22)}>
            <Bar x={-3.5} y={-24} w={10} h={3.8} c="#26702f" />
            <Ball cx={6.6} cy={-22.2} r={2.2} c="#f0bf8c" />
            <g className="tp-arrow">
              <line x1={4} y1={-22.2} x2={19} y2={-22.2} stroke="#8b5a2b" strokeWidth={1.4} />
              <path d="M19,-24 L22,-22.2 L19,-20.4 Z" fill="#cfd8dc" stroke={INK} strokeWidth={0.7} />
              <path d="M4,-22.2 l-2,-1.6 M4,-22.2 l-2,1.6" stroke="#e53935" strokeWidth={1.2} />
            </g>
          </g>
        }
        armsF={
          <g className="tp-bowarm" style={at(4, -23)}>
            <g className="tp-string" style={at(bowX, -22)}>
              <path d={`M${bowX},-33.5 L6.6,-22.2 L${bowX},-10.5`} fill="none" stroke="#f5f0e0" strokeWidth={0.7} />
            </g>
            <Bar x={2} y={-24.8} w={11} h={3.8} c="#2e8b3e" />
            <path d={`M${bowX},-34 Q${bowX + 7},-22 ${bowX},-10`} fill="none" stroke={INK} strokeWidth={3.6} strokeLinecap="round" />
            <path d={`M${bowX},-34 Q${bowX + 7},-22 ${bowX},-10`} fill="none" stroke="#a0662f" strokeWidth={2} strokeLinecap="round" />
            <Ball cx={bowX + 1.6} cy={-22.6} r={2.3} c="#f0bf8c" />
          </g>
        }
        head={
          <g>
            <path d="M-6.8,-28 Q-8.5,-41 1,-42.5 Q8,-43 9,-33 L7.2,-33.6 Q6,-38.4 1,-38.4 Q-3,-38 -3.4,-30 Z" fill="#1f6b2c" stroke={INK} strokeWidth={S} strokeLinejoin="round" />
            <path d="M-6.8,-28 Q-8.5,-41 1,-42.5 L-1,-39 Q-4.6,-37 -3.4,-30 Z" fill="rgba(255,255,255,0.14)" />
            <path d="M-2,-42 Q-7,-45 -10,-40 Q-6,-41.6 -4,-39 Z" fill="#1f6b2c" stroke={INK} strokeWidth={S} strokeLinejoin="round" />
          </g>
        }
      />
    </>
  );
}

function Looter() {
  return (
    <>
      <GroundShadow />
      <Humanoid
        skin="#e9b384"
        shirt="#3d4b56"
        pants="#262d33"
        boots="#1b1b1b"
        restF={-40}
        restB={30}
        itemF={<Dagger />}
        back={
          <g>
            <circle cx={-8.6} cy={-21} r={7.6} fill="#c9a46c" stroke={INK} strokeWidth={S} />
            <path d="M-8.6,-28.6 A7.6,7.6 0 0 1 -1.2,-21 A7.6,7.6 0 0 1 -8.6,-13.4 A5,7.6 0 0 0 -8.6,-28.6 Z" fill="rgba(0,0,0,0.2)" />
            <path d="M-11.6,-28 L-5.6,-28 L-8.6,-32.4 Z" fill="#8b6b47" stroke={INK} strokeWidth={0.9} />
            <text x={-9.4} y={-18} fontSize={8} fontWeight={900} textAnchor="middle" fill="#7a4a1e">₡</text>
          </g>
        }
        head={
          <g>
            <path d="M-6.4,-33 Q-6.6,-41.6 1,-41.6 Q8.6,-41.6 8.6,-33 L6.6,-34 Q6,-37.6 1,-37.6 Q-3.6,-37.6 -4,-32 Z" fill="#232a2f" stroke={INK} strokeWidth={S} />
            <rect x={-6.2} y={-35.4} width={15} height={3.6} rx={1.6} fill="#232a2f" stroke={INK} strokeWidth={0.9} />
            <circle cx={5} cy={-33.6} r={0.95} fill="#fff500" />
            <circle cx={1} cy={-33.6} r={0.8} fill="#fff500" />
            <path d="M-6,-34 Q-11,-33 -12.4,-29 Q-9,-31.4 -6.6,-31.6 Z" fill="#232a2f" stroke={INK} strokeWidth={0.8} className="tp-plume" style={at(-6, -33)} />
          </g>
        }
        face={
          <g>
            <path d="M2.6,-28.4 q1.6,0.6 3,-0.2" stroke={INK} strokeWidth={0.9} fill="none" strokeLinecap="round" />
          </g>
        }
      />
    </>
  );
}

function Marksman() {
  return (
    <>
      <GroundShadow />
      <Humanoid
        skin="#e8b98a"
        shirt="#5f6e3a"
        pants="#3f3524"
        boots="#2a2016"
        chest={<path d="M-6.5,-22 L6.5,-15.5" stroke="#3d4a24" strokeWidth={2.2} />}
        armsB={<Bar x={-4} y={-24} w={9} h={3.8} c="#4f5d2e" />}
        armsF={
          <g className="tp-gun" style={at(-2, -22)}>
            {/* rifle: stock at the shoulder, scope on top, long barrel */}
            <path d="M-5.5,-20.4 L4,-23.4 L4,-20 L-4.6,-17.6 Z" fill="#7a4f2e" stroke={INK} strokeWidth={S} strokeLinejoin="round" />
            <rect x={3} y={-23.6} width={21} height={2.6} rx={1} fill="#37474f" stroke={INK} strokeWidth={S} />
            <rect x={4} y={-22.6} width={18} height={0.8} fill="rgba(255,255,255,0.3)" />
            <rect x={7} y={-27.2} width={8} height={2.6} rx={1.2} fill="#263238" stroke={INK} strokeWidth={0.9} />
            <circle cx={15} cy={-25.9} r={1} fill="#4fc3f7" />
            <Bar x={1} y={-24.8} w={10} h={3.8} c="#5f6e3a" />
            <Ball cx={11} cy={-21.6} r={2.2} c="#e8b98a" />
            <g className="tp-flash" style={at(25, -22.3)}>
              <path d="M24,-22.3 L29,-26 L28,-23.4 L32,-22.3 L28,-21.2 L29,-18.6 Z" fill="#fff500" stroke="#ff8f00" strokeWidth={0.8} strokeLinejoin="round" />
            </g>
          </g>
        }
        head={
          <g>
            <path d="M-7,-36.4 Q-6.8,-44.6 1,-44.6 Q9.2,-44.6 9.2,-36.4 L12,-35.8 L-7.8,-35.6 Z" fill="#4e5b2e" stroke={INK} strokeWidth={S} strokeLinejoin="round" />
            <path d="M1,-44.6 Q9.2,-44.6 9.2,-36.4 L4,-36.4 Q5,-41 1,-44.6 Z" fill="rgba(0,0,0,0.18)" />
            <circle cx={-3} cy={-40.6} r={1} fill="#3d4a24" />
            <circle cx={3} cy={-42.2} r={1} fill="#3d4a24" />
          </g>
        }
      />
    </>
  );
}

function Medic() {
  return (
    <>
      <g className="tp-ring" style={at(0, 0)}>
        <ellipse cx={0} cy={0} rx={14} ry={5.6} fill="rgba(105,240,174,0.25)" stroke="#2ecc71" strokeWidth={1.4} />
      </g>
      <GroundShadow />
      <Humanoid
        skin="#f3c597"
        shirt="#fbfbf6"
        pants="#4f6470"
        boots="#2f3b42"
        restF={-8}
        restB={12}
        chest={<path d="M0,-22.4 V-15.6 M-3.4,-19 H3.4" stroke="#e53935" strokeWidth={2.6} />}
        itemF={
          <g>
            <rect x={-1} y={-24} width={2} height={30} rx={1} fill="#8b6b47" stroke={INK} strokeWidth={0.9} />
            <g className="tp-orb" style={at(0, -27)}>
              <circle cx={0} cy={-27} r={6} fill="rgba(105,240,174,0.35)" />
              <Ball cx={0} cy={-27} r={3.4} c="#69f0ae" />
            </g>
          </g>
        }
        itemB={
          <g>
            <rect x={-4} y={-3} width={8} height={7} rx={1.6} fill="#eceff1" stroke={INK} strokeWidth={S} />
            <path d="M0,-1.6 V2.6 M-2,0.5 H2" stroke="#e53935" strokeWidth={1.6} />
          </g>
        }
        head={
          <g>
            <path d="M-6.2,-35 Q-5,-42.6 1.4,-42.6 Q8,-42.6 8.4,-35 Z" fill="#fbfbf6" stroke={INK} strokeWidth={S} />
            <path d="M1.6,-41.6 V-37 M-0.7,-39.3 H3.9" stroke="#e53935" strokeWidth={1.6} />
          </g>
        }
      />
    </>
  );
}

function Bulwark() {
  return (
    <>
      <GroundShadow rx={12.5} ry={4.4} />
      <Humanoid
        skin="#e2ad7f"
        shirt="#6f7b86"
        sleeve="#5d6873"
        pants="#3a434b"
        boots="#22282d"
        bulk={8}
        limb={5.2}
        headR={7}
        restF={-12}
        restB={20}
        chest={
          <>
            <path d="M-8,-21 H8" stroke="#4b555e" strokeWidth={1.4} />
            <circle cx={-4} cy={-24.2} r={0.9} fill="#cfd8dc" />
            <circle cx={4} cy={-24.2} r={0.9} fill="#cfd8dc" />
          </>
        }
        itemB={
          <g transform="rotate(-30)">
            <rect x={-1} y={-12} width={2} height={13} rx={1} fill="#5d4037" stroke={INK} strokeWidth={0.9} />
            <Ball cx={0} cy={-13} r={3.2} c="#90a4ae" />
          </g>
        }
        itemF={
          <g className="tp-shield">
            <path d="M0,-17 L11,-14 L11,9 Q5.6,14 0,10 Z" fill="#a9b6bd" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
            <path d="M6,-15.4 L11,-14 L11,9 Q8.6,11.4 6,11.6 Z" fill="rgba(0,0,0,0.22)" />
            <path d="M2.4,-13.4 L8.6,-11.8 L8.6,7.4 Q5.4,10 2.4,8 Z" fill="#e0b400" stroke={INK} strokeWidth={0.9} />
            <path d="M5.5,-9 V5 M3,-2 H8" stroke="#7a4a1e" strokeWidth={1.8} />
            <path d="M1.4,-15 L1.4,6" stroke="#fff" strokeWidth={0.9} opacity={0.7} />
          </g>
        }
        head={
          <g>
            <path d="M-6,-32 Q-6,-40.6 1,-40.6 Q8,-40.6 8,-32 L8,-29 L-6,-29 Z" fill="#8f9aa3" stroke={INK} strokeWidth={S} strokeLinejoin="round" />
            <rect x={-1} y={-34.2} width={9.6} height={2.2} fill={INK} />
            <path d="M1,-40.6 Q8,-40.6 8,-32 L5,-32 Q5,-37 1,-40.6 Z" fill="rgba(0,0,0,0.2)" />
            <path d="M0.6,-40.6 V-45" stroke="#e53935" strokeWidth={2.4} strokeLinecap="round" />
          </g>
        }
        face={<g />}
      />
    </>
  );
}

function Titan() {
  return (
    <>
      <GroundShadow rx={15} ry={5.2} />
      <Humanoid
        skin="#8d97a8"
        shirt="#6a5acd"
        sleeve="#5a4bc0"
        pants="#4b4570"
        boots="#2f2b4a"
        bulk={11}
        limb={6.6}
        headR={5.6}
        fist={4.6}
        restF={-10}
        restB={14}
        chest={
          <>
            <rect x={-7} y={-24} width={14} height={7} rx={2} fill="#4b3fb0" stroke={INK} strokeWidth={0.9} />
            <circle cx={0} cy={-20.5} r={2.4} fill="#ff2e2e" className="sg-art-pulse" />
            <Ball cx={-11} cy={-24.6} r={4} c="#a5adb8" />
            <Ball cx={11} cy={-24.6} r={4} c="#a5adb8" />
          </>
        }
        face={
          <g>
            <rect x={-2.6} y={-33} width={9.4} height={2.8} rx={1.2} fill={INK} />
            <rect x={-1.6} y={-32.4} width={7.4} height={1.6} rx={0.8} fill="#ff2e2e" className="sg-art-pulse" />
          </g>
        }
        head={<path d="M1,-37.6 V-41 M-1,-41 h4" stroke={INK} strokeWidth={1.4} strokeLinecap="round" />}
      />
    </>
  );
}

function Ram() {
  return (
    <>
      <GroundShadow rx={11} ry={3.8} />
      <g className="tp-hover" style={at(0, -14)}>
        <g className="tp-ram" style={at(0, -14)}>
          {/* rotor mast and spinning blades */}
          <line x1={0} y1={-21} x2={0} y2={-29} stroke={INK} strokeWidth={1.8} />
          <g className="sg-art-prop" style={{ transformOrigin: '0px -30px' }}>
            <ellipse cx={0} cy={-30} rx={14} ry={2.4} fill="rgba(220,226,234,0.9)" stroke={INK} strokeWidth={1} />
          </g>
          <circle cx={0} cy={-30} r={1.8} fill="#e0b400" stroke={INK} strokeWidth={0.8} />
          {/* barrel body with iron bands */}
          <rect x={-12} y={-21} width={20} height={14} rx={6.5} fill="#9a6232" stroke={INK} strokeWidth={S} />
          <rect x={-11} y={-14} width={18} height={6.4} rx={3} fill="rgba(0,0,0,0.22)" />
          <rect x={-10.6} y={-20} width={16} height={2.2} rx={1} fill="rgba(255,255,255,0.3)" />
          <path d="M-6,-21 V-7 M2,-21 V-7" stroke="#4b5058" strokeWidth={2.4} />
          {/* iron ram head */}
          <path d="M7,-19.6 L14,-17.6 Q16.6,-14 14,-10.4 L7,-8.4 Z" fill="#78838f" stroke={INK} strokeWidth={S} strokeLinejoin="round" />
          <path d="M10,-18.6 L14,-17.6 Q16.6,-14 14,-10.4 L10,-9.4 Z" fill="rgba(0,0,0,0.22)" />
          <circle cx={12} cy={-14} r={1} fill="#cfd8dc" />
          {/* fuse spark */}
          <line x1={-11} y1={-18} x2={-15} y2={-23} stroke={INK} strokeWidth={1.1} />
          <circle cx={-15.6} cy={-23.6} r={2.2} fill="#fff500" className="sg-art-spark" />
        </g>
      </g>
    </>
  );
}

function Wasp() {
  return (
    <>
      <ellipse cx={0} cy={0} rx={9} ry={3} fill="rgba(23,23,23,0.22)" />
      <g className="tp-fly" style={at(0, -30)}>
        <g className="tp-sting" style={at(0, -30)}>
          <g className="sg-art-wing" style={{ transformOrigin: '-2px -34px' }}>
            <ellipse cx={-9} cy={-40} rx={9} ry={4} fill="rgba(220,240,255,0.85)" stroke={INK} strokeWidth={0.9} transform="rotate(-25 -9 -40)" />
          </g>
          {/* striped abdomen with stinger */}
          <ellipse cx={7} cy={-27} rx={10.4} ry={6.8} fill="#ffc400" stroke={INK} strokeWidth={S} />
          <path d="M3.4,-33.4 Q5.6,-27 3.4,-20.6 M9.4,-33.4 Q11.6,-27 9.4,-20.8" stroke={INK} strokeWidth={2.6} fill="none" />
          <path d="M7,-21 Q13,-22 17,-27 Q14,-22.6 8,-20.4 Z" fill="rgba(0,0,0,0.22)" />
          <ellipse cx={3} cy={-31} rx={3} ry={1.6} fill="rgba(255,255,255,0.55)" />
          <polygon points="16.6,-27.6 23,-25.4 16.6,-24.4" fill={INK} />
          {/* head and eyes */}
          <Ball cx={-5.4} cy={-30} r={6.6} c="#3b3b48" />
          <circle cx={-7.8} cy={-31} r={2.1} fill="#ff2e2e" />
          <circle cx={-3.6} cy={-32} r={2.1} fill="#ff2e2e" />
          <circle cx={-8.2} cy={-31.6} r={0.6} fill="#fff" />
          <circle cx={-4} cy={-32.6} r={0.6} fill="#fff" />
          <line x1={-7.6} y1={-36} x2={-11.6} y2={-42} stroke={INK} strokeWidth={1} />
          <line x1={-3.6} y1={-36} x2={-2.6} y2={-43} stroke={INK} strokeWidth={1} />
          <g className="sg-art-wing sg-art-wing--b" style={{ transformOrigin: '2px -34px' }}>
            <ellipse cx={8} cy={-41} rx={9} ry={4} fill="rgba(220,240,255,0.85)" stroke={INK} strokeWidth={0.9} transform="rotate(25 8 -41)" />
          </g>
        </g>
      </g>
    </>
  );
}

function Blimp() {
  return (
    <>
      <ellipse cx={0} cy={0} rx={13} ry={4} fill="rgba(23,23,23,0.2)" />
      <g className="tp-fly" style={at(0, -34)}>
        <ellipse cx={0} cy={-36} rx={19} ry={9.2} fill="#a7a7a7" stroke={INK} strokeWidth={1.3} />
        <path d="M-17,-32 Q0,-24 17,-32 Q10,-28 0,-27.6 Q-10,-28 -17,-32 Z" fill="rgba(0,0,0,0.22)" />
        <ellipse cx={-6} cy={-41} rx={9} ry={3} fill="#ffffff" opacity={0.4} />
        <path d="M-6,-45 Q0,-36 -6,-27 M6,-45 Q12,-36 6,-27" fill="none" stroke="#ff5722" strokeWidth={1.8} />
        <polygon points="17,-38 24.6,-44.6 24.6,-30.6 17,-34" fill="#ff5722" stroke={INK} strokeWidth={1} />
        <line x1={-5} y1={-28} x2={-4} y2={-23} stroke={INK} strokeWidth={1} />
        <line x1={5} y1={-28} x2={4} y2={-23} stroke={INK} strokeWidth={1} />
        <Bar x={-7.4} y={-23.4} w={14.8} h={6.4} c="#6d4c41" r={2} />
        <g className="tp-bomb" style={at(0, -13)}>
          <Ball cx={0} cy={-13} r={3.6} c="#2f3a40" />
          <line x1={0} y1={-16.6} x2={2} y2={-19} stroke="#ffb020" strokeWidth={1.3} />
        </g>
        <g className="sg-art-prop" style={{ transformOrigin: '-21px -36px' }}>
          <ellipse cx={-21} cy={-36} rx={1.6} ry={6.4} fill="#cfd3da" stroke={INK} strokeWidth={0.8} />
        </g>
      </g>
    </>
  );
}

export const TROOP_RIGS: Record<TroopKind, () => ReactNode> = {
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
