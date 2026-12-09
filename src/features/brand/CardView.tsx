import { useEffect, useState } from 'react';
import RaidCard from './RaidCard';
import { cardApi, type Card } from '../../lib/api';

const pad = (n: number) => String(n).padStart(4, '0');

/** The public card page body; refetches in the browser when the server render couldn't reach the API. */
export default function CardView({ n, initial, loaded }: { n: number; initial: Card | null; loaded: boolean }) {
  const [card, setCard] = useState(initial);
  const [done, setDone] = useState(loaded);
  useEffect(() => {
    if (loaded) return;
    cardApi<{ card: Card | null }>(`/${n}`, undefined, 60000)
      .then((r) => setCard(r.card))
      .catch(() => undefined)
      .finally(() => setDone(true));
  }, [n, loaded]);
  const num = pad(n);
  return (
    <>
      <h1 className="rh-h2">
        {!done ? (
          <>Card #{num}</>
        ) : card ? (
          <>
            #{num} belongs to <span>@{card.handle}</span>
          </>
        ) : (
          <>
            #{num} is <span>still free</span>
          </>
        )}
      </h1>
      <div className="rh-cardpage__card">
        <RaidCard number={n} handle={card?.handle ?? ''} preview={done && !card} className="rh-cardsvg" />
      </div>
      <p className="rh-sub" style={{ marginInline: 'auto' }}>
        {card
          ? 'Pick your own number from 1 to 9999 and join the RAIDHOLD waitlist. One card per X handle.'
          : 'Nobody has claimed this number yet. It could be yours.'}
      </p>
      <div className="rh-cta">
        <a className="rh-btn rh-btn--gold rh-btn--lg" href={card || !done ? '/#waitlist' : `/?n=${n}#waitlist`}>
          🎟 {card || !done ? 'Claim your number' : `Claim #${num}`}
        </a>
        <a className="rh-btn rh-btn--ghost rh-btn--lg" href="/">
          What is RAIDHOLD?
        </a>
      </div>
    </>
  );
}
