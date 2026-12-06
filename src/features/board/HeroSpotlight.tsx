import { HEROES } from '../../../backend/src/shared/board';
import type { GameState } from '../../../backend/src/shared/protocol';
import HeroArt from './HeroArt';

/** Big portrait of whoever's turn it is, with their power and uses left. */
export default function HeroSpotlight({ board, meId }: { board: GameState; meId: string | null }) {
  const p = board.players[board.turn];
  if (!p) return null;
  const hero = HEROES[p.hero];
  const mine = board.turn === meId;
  return (
    <section
      className={`dd-spot ${mine ? 'dd-spot--mine' : ''}`}
      style={{ ['--c' as string]: hero.color, ['--ink' as string]: hero.ink }}
      aria-label={`${p.name} is playing ${hero.name}`}
    >
      <div className="dd-spot__stage" aria-hidden="true">
        <span className="dd-spot__disc" />
        <HeroArt key={p.id} id={p.hero} view="three_quarter" className="dd-spot__art" />
      </div>
      <div className="dd-spot__info">
        <p className="dd-spot__who">{mine ? 'your turn' : `${p.name}'s turn`}</p>
        <h3 className="dd-spot__name">{hero.name}</h3>
        <p className="dd-spot__power">{hero.power}</p>
        {hero.uses > 0 && (
          <p className="dd-spot__uses" aria-label={`${p.powerLeft} of ${hero.uses} power uses left`}>
            {Array.from({ length: hero.uses }, (_, k) => (
              <i key={k} className={k < p.powerLeft ? 'on' : ''} />
            ))}
          </p>
        )}
      </div>
    </section>
  );
}
