/*
 * Shared SVG lighting for all the game art.
 *
 * The gradients are colour-free overlays (white to black at low alpha) in
 * objectBoundingBox units, so one set lights any shape of any colour: draw the
 * flat colour first, then the same shape again with fill="url(#ak-…)". They are
 * mounted once in a hidden <svg> at the top of <body> and every inline SVG on
 * the page refers to them by id. Light comes from the upper left.
 */

export const ART_DEFS = `
<linearGradient id="ak-faceL" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity="0.22"/>
  <stop offset="0.55" stop-color="#fff" stop-opacity="0"/>
  <stop offset="1" stop-color="#000" stop-opacity="0.22"/>
</linearGradient>
<linearGradient id="ak-faceR" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#000" stop-opacity="0.02"/>
  <stop offset="1" stop-color="#000" stop-opacity="0.34"/>
</linearGradient>
<linearGradient id="ak-top" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity="0.42"/>
  <stop offset="0.6" stop-color="#fff" stop-opacity="0.06"/>
  <stop offset="1" stop-color="#000" stop-opacity="0.08"/>
</linearGradient>
<linearGradient id="ak-cyl" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#000" stop-opacity="0.12"/>
  <stop offset="0.22" stop-color="#fff" stop-opacity="0.38"/>
  <stop offset="0.42" stop-color="#fff" stop-opacity="0.05"/>
  <stop offset="0.75" stop-color="#000" stop-opacity="0.18"/>
  <stop offset="1" stop-color="#000" stop-opacity="0.42"/>
</linearGradient>
<linearGradient id="ak-metal" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#fff" stop-opacity="0.5"/>
  <stop offset="0.3" stop-color="#fff" stop-opacity="0.08"/>
  <stop offset="0.55" stop-color="#000" stop-opacity="0.12"/>
  <stop offset="0.8" stop-color="#fff" stop-opacity="0.12"/>
  <stop offset="1" stop-color="#000" stop-opacity="0.35"/>
</linearGradient>
<radialGradient id="ak-ball" cx="0.36" cy="0.32" r="0.75">
  <stop offset="0" stop-color="#fff" stop-opacity="0.65"/>
  <stop offset="0.25" stop-color="#fff" stop-opacity="0.12"/>
  <stop offset="0.7" stop-color="#000" stop-opacity="0.12"/>
  <stop offset="1" stop-color="#000" stop-opacity="0.45"/>
</radialGradient>
<radialGradient id="ak-shadow" cx="0.5" cy="0.5" r="0.5">
  <stop offset="0" stop-color="#0b1a06" stop-opacity="0.5"/>
  <stop offset="0.65" stop-color="#0b1a06" stop-opacity="0.28"/>
  <stop offset="1" stop-color="#0b1a06" stop-opacity="0"/>
</radialGradient>
<radialGradient id="ak-glow" cx="0.5" cy="0.5" r="0.5">
  <stop offset="0" stop-color="#fff" stop-opacity="0.95"/>
  <stop offset="0.35" stop-color="#fff" stop-opacity="0.45"/>
  <stop offset="1" stop-color="#fff" stop-opacity="0"/>
</radialGradient>
<radialGradient id="ak-fire" cx="0.5" cy="0.5" r="0.5">
  <stop offset="0" stop-color="#fffbe0"/>
  <stop offset="0.3" stop-color="#ffd54a"/>
  <stop offset="0.65" stop-color="#ff7a1a" stop-opacity="0.85"/>
  <stop offset="1" stop-color="#ff3d00" stop-opacity="0"/>
</radialGradient>
<radialGradient id="ak-smoke" cx="0.5" cy="0.5" r="0.5">
  <stop offset="0" stop-color="#d6d2cc" stop-opacity="0.85"/>
  <stop offset="0.7" stop-color="#8f8a84" stop-opacity="0.45"/>
  <stop offset="1" stop-color="#6d6863" stop-opacity="0"/>
</radialGradient>
<radialGradient id="ak-iron" cx="0.35" cy="0.3" r="0.7">
  <stop offset="0" stop-color="#9aa3ad"/>
  <stop offset="0.35" stop-color="#4a525c"/>
  <stop offset="1" stop-color="#14181d"/>
</radialGradient>
<linearGradient id="ak-gold" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#fff3b0"/>
  <stop offset="0.35" stop-color="#ffc928"/>
  <stop offset="0.7" stop-color="#d48a00"/>
  <stop offset="1" stop-color="#8a5200"/>
</linearGradient>
<linearGradient id="ak-steel" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#ffffff"/>
  <stop offset="0.4" stop-color="#cfd8e0"/>
  <stop offset="1" stop-color="#7d8a96"/>
</linearGradient>
<linearGradient id="ak-wood" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#b07a45"/>
  <stop offset="0.5" stop-color="#8a5a30"/>
  <stop offset="1" stop-color="#5e3b1d"/>
</linearGradient>
<linearGradient id="ak-trail" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#fff" stop-opacity="0"/>
  <stop offset="1" stop-color="#fff" stop-opacity="0.85"/>
</linearGradient>
`;

let mounted = false;

/** Mounts the shared gradients once. Safe to call on every render. */
export function ensureArtDefs() {
  if (mounted || typeof document === 'undefined') return;
  if (document.getElementById('ak-art-defs')) {
    mounted = true;
    return;
  }
  const host = document.body ?? document.documentElement;
  if (!host) return;
  mounted = true;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('id', 'ak-art-defs');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  // Not display:none: browsers skip gradients that live in an undisplayed SVG.
  svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none');
  svg.innerHTML = `<defs>${ART_DEFS}</defs>`;
  host.prepend(svg);
}

ensureArtDefs();

/** The gradients as a <defs> to put inside an SVG that must stand alone (rasterised cards). */
export function ArtDefsInline() {
  return <defs dangerouslySetInnerHTML={{ __html: ART_DEFS }} />;
}

/** The hidden host SVG for server-rendered pages, so the art is lit before any script runs. */
export function ArtDefsHost() {
  return (
    <svg
      id="ak-art-defs"
      aria-hidden="true"
      width={0}
      height={0}
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}
    >
      <ArtDefsInline />
    </svg>
  );
}
