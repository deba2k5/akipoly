import { useEffect, useState } from 'react';
import { HEROES, heroArt, type HeroId, type HeroView } from '../../../backend/src/shared/board';

const TURNTABLE: HeroView[] = ['front', 'three_quarter', 'side', 'back'];

interface Props {
  id: HeroId;
  view?: HeroView;
  /** Mirror horizontally (side view facing left). */
  flip?: boolean;
  className?: string;
  /** Cycle through the four renders like a turntable. */
  spin?: boolean;
  spinMs?: number;
  alt?: string;
}

/** One of the Omega Assembly renders. Decorative unless `alt` is given. */
export default function HeroArt({ id, view = 'three_quarter', flip, className = '', spin, spinMs = 260, alt }: Props) {
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (!spin) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => setFrame((f) => (f + 1) % TURNTABLE.length), spinMs);
    return () => window.clearInterval(t);
  }, [spin, spinMs]);
  const v = spin ? TURNTABLE[frame]! : view;
  return (
    <img
      className={`hero-art ${flip ? 'hero-art--flip' : ''} ${className}`}
      src={heroArt(id, v)}
      alt={alt ?? ''}
      aria-hidden={alt ? undefined : true}
      draggable={false}
      loading="lazy"
      decoding="async"
      style={{ ['--hero' as string]: HEROES[id].color }}
    />
  );
}

/** Warm the cache so walking pawns never flash an empty frame. */
export function preloadHeroes(ids: HeroId[]) {
  for (const id of ids) {
    for (const v of TURNTABLE) {
      const img = new Image();
      img.src = heroArt(id, v);
    }
  }
}
