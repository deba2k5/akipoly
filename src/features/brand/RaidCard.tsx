/**
 * The RAIDHOLD waitlist card: a 1200×675 SVG (X's 16:9 image size), so the same
 * markup renders on the page and rasterises to a PNG for download.
 * System fonts only: web fonts don't survive the trip through <canvas>.
 */
import { forwardRef } from 'react';
import { BuildingArt, TroopArt } from '../siege/art';
import type { BuildingKind, TroopKind } from '../../../backend/src/shared/siege';

export const CARD_W = 1200;
export const CARD_H = 675;
const DISPLAY = "'Arial Black', 'Segoe UI Black', Impact, sans-serif";
const BODY = "'Segoe UI', Arial, sans-serif";

/** Nested art SVGs fill the whole card viewport; this scales one to `h` px tall at (cx, top). */
function Placed({ cx, top, h, children }: { cx: number; top: number; h: number; children: React.ReactNode }) {
  const s = h / CARD_H;
  return <g transform={`translate(${cx - (CARD_W / 2) * s} ${top}) scale(${s})`}>{children}</g>;
}

const TROOPS: TroopKind[] = ['trooper', 'bulwark', 'marksman', 'wasp', 'blimp', 'medic', 'ranger', 'titan'];
const TOWERS: BuildingKind[] = ['cannon', 'frost', 'prism', 'flame', 'lance', 'coil'];

interface Props {
  number: number;
  handle: string;
  /** Not yet claimed: drawn as a preview. */
  preview?: boolean;
  className?: string;
}

const RaidCard = forwardRef<SVGSVGElement, Props>(function RaidCard({ number, handle, preview = false, className }, ref) {
  const n = String(number).padStart(4, '0');
  const troop = TROOPS[number % TROOPS.length]!;
  const tower = TOWERS[Math.floor(number / 7) % TOWERS.length]!;
  const name = handle ? `@${handle}` : '@yourhandle';
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${CARD_W} ${CARD_H}`}
      width={CARD_W}
      height={CARD_H}
      className={className}
      role="img"
      aria-label={`RAIDHOLD waitlist card number ${n} for ${name}`}
    >
      <defs>
        <radialGradient id="rc-bg" cx="70%" cy="40%" r="85%">
          <stop offset="0" stopColor="#3f8a2a" />
          <stop offset="0.45" stopColor="#173d16" />
          <stop offset="1" stopColor="#07140a" />
        </radialGradient>
        <linearGradient id="rc-gold" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6b0" />
          <stop offset="0.5" stopColor="#ffd23f" />
          <stop offset="1" stopColor="#f08c00" />
        </linearGradient>
        <linearGradient id="rc-frame" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe68a" />
          <stop offset="0.5" stopColor="#c98a12" />
          <stop offset="1" stopColor="#ffe68a" />
        </linearGradient>
        <pattern id="rc-grid" width="64" height="32" patternUnits="userSpaceOnUse">
          <path d="M0 16 L32 0 L64 16 L32 32 Z" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="1.5" />
        </pattern>
        <radialGradient id="rc-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="rgba(255,214,80,0.45)" />
          <stop offset="1" stopColor="rgba(255,214,80,0)" />
        </radialGradient>
        <clipPath id="rc-clip">
          <rect x="18" y="18" width={CARD_W - 36} height={CARD_H - 36} rx="34" />
        </clipPath>
      </defs>

      <rect width={CARD_W} height={CARD_H} rx="44" fill="#1a0e00" />
      <rect x="8" y="8" width={CARD_W - 16} height={CARD_H - 16} rx="40" fill="url(#rc-frame)" />
      <g clipPath="url(#rc-clip)">
        <rect width={CARD_W} height={CARD_H} fill="url(#rc-bg)" />
        <rect width={CARD_W} height={CARD_H} fill="url(#rc-grid)" />
        <ellipse cx="910" cy="400" rx="330" ry="250" fill="url(#rc-glow)" />
        {/* ground */}
        <path d={`M590 560 L910 400 L1230 560 L910 720 Z`} fill="#5aa832" stroke="#2f6b1c" strokeWidth="6" />
        <Placed cx={910} top={130} h={400}>
          <BuildingArt kind="core" level={3} />
        </Placed>
        <Placed cx={1065} top={345} h={210}>
          <BuildingArt kind={tower} level={2} />
        </Placed>
        <Placed cx={730} top={390} h={170}>
          <TroopArt kind={troop} />
        </Placed>
        <Placed cx={770} top={60} h={150}>
          <TroopArt kind="wasp" />
        </Placed>
      </g>
      <rect x="18" y="18" width={CARD_W - 36} height={CARD_H - 36} rx="34" fill="none" stroke="#1a0e00" strokeWidth="5" />

      {/* left column */}
      <g fontFamily={DISPLAY}>
        <text x="70" y="118" fontSize="74" fill="url(#rc-gold)" stroke="#2a1500" strokeWidth="9" paintOrder="stroke" letterSpacing="2">
          RAIDHOLD
        </text>
        <rect x="70" y="150" width="330" height="46" rx="23" fill="rgba(0,0,0,0.55)" stroke="#ffd23f" strokeWidth="3" />
        <text x="235" y="182" fontSize="22" fill="#ffd23f" textAnchor="middle" letterSpacing="4">
          FOUNDING RAIDER
        </text>
        <text x="62" y="400" fontSize="178" fill="url(#rc-gold)" stroke="#2a1500" strokeWidth="14" paintOrder="stroke" letterSpacing="-4">
          #{n}
        </text>
        <text x="72" y="492" fontSize="52" fill="#ffffff" stroke="#07140a" strokeWidth="8" paintOrder="stroke" fontFamily={BODY} fontWeight="800">
          {name.length > 16 ? `${name.slice(0, 15)}…` : name}
        </text>
      </g>
      <g fontFamily={BODY} fontWeight="700">
        <rect x="70" y="548" width="250" height="56" rx="14" fill="#0b1f3a" stroke="#6ab7ff" strokeWidth="3" />
        <circle cx="102" cy="576" r="13" fill="none" stroke="#6ab7ff" strokeWidth="5" />
        <path d="M95 581 L102 566 L109 581" fill="none" stroke="#6ab7ff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <text x="126" y="585" fontSize="26" fill="#ffffff">
          Built on Arc
        </text>
        <text x="342" y="585" fontSize="24" fill="#d8f5c8">
          {preview ? 'preview · claim it to make it yours' : 'Build your hold. Raid theirs.'}
        </text>
      </g>
    </svg>
  );
});

export default RaidCard;
