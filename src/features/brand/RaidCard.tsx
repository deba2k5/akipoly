/**
 * The Akipoly waitlist card: a 1200×675 SVG (X's 16:9 image size), so the same
 * markup renders on the page and rasterises to a PNG for download.
 * System fonts only: web fonts don't survive the trip through <canvas>.
 */
import { forwardRef } from 'react';
import { BuildingArt, TroopArt } from '../siege/art';
import { ArtDefsInline } from '../siege/artDefs';
import type { BuildingKind, TroopKind } from '../../../backend/src/shared/siege';

export const CARD_W = 1200;
export const CARD_H = 675;
const DISPLAY = "'Arial Black', 'Segoe UI Black', Impact, sans-serif";
const BODY = "'Segoe UI', Arial, sans-serif";
const INK = '#171717';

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
      aria-label={`Akipoly waitlist card number ${n} for ${name}`}
    >
      {/* the art's lighting, inside the card so it survives rasterising to PNG */}
      <ArtDefsInline />
      <defs>
        <pattern id="rc-dots" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="12" cy="12" r="2" fill="rgba(23,23,23,0.16)" />
        </pattern>
        <pattern id="rc-grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0H0V40" fill="none" stroke="rgba(23,23,23,0.12)" strokeWidth="2" />
        </pattern>
        <clipPath id="rc-right">
          <rect x="668" y="34" width="490" height="590" rx="18" />
        </clipPath>
      </defs>

      {/* hard shadow + card body */}
      <rect x="22" y="22" width={CARD_W - 30} height={CARD_H - 30} rx="30" fill={INK} />
      <rect x="8" y="8" width={CARD_W - 30} height={CARD_H - 30} rx="30" fill="#fff500" stroke={INK} strokeWidth="6" />
      <rect x="8" y="8" width={CARD_W - 30} height={CARD_H - 30} rx="30" fill="url(#rc-dots)" />

      {/* right art panel */}
      <rect x="676" y="42" width="490" height="590" rx="18" fill={INK} />
      <g clipPath="url(#rc-right)">
        <rect x="668" y="34" width="490" height="590" fill="#9db7fb" />
        <rect x="668" y="34" width="490" height="590" fill="url(#rc-grid)" />
        <path d="M913 380 L1153 500 L913 620 L673 500 Z" fill="#b8f28b" stroke={INK} strokeWidth="6" />
        <Placed cx={913} top={70} h={440}>
          <BuildingArt kind="core" level={3} />
        </Placed>
        <Placed cx={1070} top={330} h={220}>
          <BuildingArt kind={tower} level={2} />
        </Placed>
        <Placed cx={760} top={380} h={190}>
          <TroopArt kind={troop} />
        </Placed>
        <Placed cx={1060} top={50} h={150}>
          <TroopArt kind="wasp" />
        </Placed>
      </g>
      <rect x="668" y="34" width="490" height="590" rx="18" fill="none" stroke={INK} strokeWidth="6" />

      {/* left column */}
      <g fontFamily={DISPLAY}>
        <text x="64" y="122" fontSize="86" fill={INK} letterSpacing="1">
          AKIPOLY
        </text>
        <g transform="rotate(-3 220 172)">
          <rect x="70" y="146" width="320" height="50" rx="10" fill={INK} />
          <text x="230" y="180" fontSize="23" fill="#fff500" textAnchor="middle" letterSpacing="3">
            FOUNDING RAIDER
          </text>
        </g>
        <text x="72" y="396" fontSize="172" fill={INK} letterSpacing="-4">
          #{n}
        </text>
        <text x="64" y="388" fontSize="172" fill="#ffffff" stroke={INK} strokeWidth="6" paintOrder="stroke" letterSpacing="-4">
          #{n}
        </text>
      </g>
      <g fontFamily={BODY} fontWeight="800">
        <rect x="70" y="430" width="560" height="74" rx="14" fill={INK} />
        <rect x="64" y="424" width="560" height="74" rx="14" fill="#ffffff" stroke={INK} strokeWidth="5" />
        <text x="90" y="475" fontSize="42" fill={INK}>
          {name.length > 18 ? `${name.slice(0, 17)}…` : name}
        </text>
        <rect x="64" y="540" width="232" height="58" rx="12" fill="#9db7fb" stroke={INK} strokeWidth="5" />
        <path d="M86 584a16 16 0 0 1 32 0" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
        <path d="M95 584a7 7 0 0 1 14 0" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
        <text x="130" y="580" fontSize="26" fill={INK}>
          Built on Arc
        </text>
        <text x="314" y="580" fontSize="21" fill={INK} fontWeight="700">
          {preview ? 'preview · claim to make it yours' : 'Build. Raid. Take the pot.'}
        </text>
      </g>
    </svg>
  );
});

export default RaidCard;
