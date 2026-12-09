import { useEffect, useRef, useState } from 'react';
import RaidCard, { CARD_H, CARD_W } from './RaidCard';
import { cardApi as api } from '../../lib/api';

import type { Card } from '../../lib/api';

const KEY = 'raidhold:card';
const HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;
const pad = (n: number) => String(n).padStart(4, '0');
const clean = (h: string) => h.trim().replace(/^@+/, '').replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, '').split(/[/?#]/)[0]!;

export function shareText(n: number) {
  return `I claimed RAIDHOLD founding raider card #${pad(n)} ⚔️\n\nBuild your hold. Raid theirs. A base-building raid game with USDC pots, built on Arc.\n\nPick your number 👇`;
}
export const shareUrl = (n: number) =>
  `https://x.com/intent/post?text=${encodeURIComponent(shareText(n))}&url=${encodeURIComponent(`${location.origin}/card/${pad(n)}`)}`;

/** Rasterise the card SVG to a PNG and download it. */
async function downloadPng(svg: SVGSVGElement, n: number) {
  const text = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = CARD_W * 2;
  c.height = CARD_H * 2;
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `raidhold-card-${pad(n)}.png`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export default function WaitlistClaim() {
  const [handle, setHandle] = useState('');
  const [num, setNum] = useState(777);
  const [email, setEmail] = useState('');
  const [avail, setAvail] = useState<{ n: number; ok: boolean; suggestions: number[] } | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  // A returning raider sees their card again.
  useEffect(() => {
    const pre = Number(new URLSearchParams(location.search).get('n'));
    setNum(Number.isInteger(pre) && pre >= 1 && pre <= 9999 ? pre : 1 + Math.floor(Math.random() * 9999));
    let saved: Card | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch {
      saved = null;
    }
    const q = saved ? `?handle=${encodeURIComponent(saved.handle)}` : '';
    api<{ total: number; mine: Card | null }>(q)
      .then((r) => {
        setTotal(r.total);
        if (r.mine) {
          setCard(r.mine);
          localStorage.setItem(KEY, JSON.stringify(r.mine));
        }
      })
      .catch(() => undefined);
  }, []);

  // Live availability for the number being typed.
  useEffect(() => {
    if (card || !Number.isInteger(num) || num < 1 || num > 9999) return;
    const t = setTimeout(() => {
      api<{ total: number; available: boolean; suggestions: number[] }>(`?n=${num}`)
        .then((r) => {
          setTotal(r.total);
          setAvail({ n: num, ok: r.available, suggestions: r.suggestions });
        })
        .catch(() => setAvail(null));
    }, 300);
    return () => clearTimeout(t);
  }, [num, card]);

  const h = clean(handle);
  const handleOk = HANDLE_RE.test(h);
  const numOk = Number.isInteger(num) && num >= 1 && num <= 9999;
  const free = avail && avail.n === num ? avail.ok : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!handleOk) return setError('Enter your X handle: letters, numbers and _ only, up to 15.');
    if (!numOk) return setError('Pick a whole number from 1 to 9999.');
    setBusy(true);
    try {
      const r = await api<{ card: Card; existing: boolean }>('', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number: num, handle: h, email }),
      });
      setCard(r.card);
      localStorage.setItem(KEY, JSON.stringify(r.card));
      if (r.existing && r.card.number !== num) setError(`@${r.card.handle} already holds #${pad(r.card.number)}. One card per raider.`);
    } catch (err) {
      const e2 = err as Error & { data?: { suggestions?: number[] } };
      setError(e2.message);
      if (e2.data?.suggestions?.length) setAvail({ n: num, ok: false, suggestions: e2.data.suggestions });
    } finally {
      setBusy(false);
    }
  };

  const share = () => {
    if (!card) return;
    window.open(shareUrl(card.number), '_blank', 'noopener,noreferrer');
    if (!card.shared) {
      const next = { ...card, shared: true };
      setCard(next);
      localStorage.setItem(KEY, JSON.stringify(next));
      api('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'shared', number: card.number, handle: card.handle }) }).catch(() => undefined);
    }
  };

  const copy = async () => {
    if (!card) return;
    await navigator.clipboard.writeText(`${location.origin}/card/${pad(card.number)}`).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className={`rh-claim ${card ? 'rh-claim--done' : ''}`}>
      <div className="rh-claim__card">
        <RaidCard ref={svgRef} number={card?.number ?? (numOk ? num : 0)} handle={card?.handle ?? h} preview={!card} className="rh-cardsvg" />
        {card && <span className={`rh-claim__stamp ${card.shared ? 'on' : ''}`}>{card.shared ? '✓ on the list' : 'reserved'}</span>}
      </div>

      {!card ? (
        <form className="rh-claim__form" onSubmit={submit} noValidate>
          <label className="rh-field">
            <span>Your X handle</span>
            <div className="rh-input rh-input--at">
              <i aria-hidden="true">@</i>
              <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="yourhandle" autoComplete="off" maxLength={40} spellCheck={false} />
            </div>
          </label>
          <label className="rh-field">
            <span>Pick your number (1 – 9999)</span>
            <div className="rh-numrow">
              <div className="rh-input rh-input--num">
                <i aria-hidden="true">#</i>
                <input
                  type="number"
                  min={1}
                  max={9999}
                  inputMode="numeric"
                  value={Number.isFinite(num) ? num : ''}
                  onChange={(e) => setNum(Math.trunc(Number(e.target.value)))}
                />
              </div>
              <button type="button" className="rh-btn rh-btn--ghost" onClick={() => setNum(1 + Math.floor(Math.random() * 9999))} title="Random number">
                🎲
              </button>
            </div>
            <em className={`rh-avail ${free === true ? 'ok' : free === false ? 'no' : ''}`} aria-live="polite">
              {!numOk ? 'from 1 to 9999' : free === true ? `#${pad(num)} is free` : free === false ? `#${pad(num)} is taken` : 'checking…'}
            </em>
            {free === false && avail!.suggestions.length > 0 && (
              <span className="rh-suggest">
                try{' '}
                {avail!.suggestions.map((s) => (
                  <button type="button" key={s} onClick={() => setNum(s)}>
                    #{pad(s)}
                  </button>
                ))}
              </span>
            )}
          </label>
          <label className="rh-field">
            <span>
              Email <small>(optional: we'll tell you when the season opens)</small>
            </span>
            <div className="rh-input">
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
            </div>
          </label>
          {error && (
            <p className="rh-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="rh-btn rh-btn--gold rh-btn--lg" disabled={busy || free === false}>
            {busy ? 'Claiming…' : `Claim #${numOk ? pad(num) : '????'}`}
          </button>
          {total !== null && total > 0 && <p className="rh-fine">{total.toLocaleString('en-US')} raiders already on the list</p>}
        </form>
      ) : (
        <div className="rh-claim__form">
          <h3 className="rh-claim__title">#{pad(card.number)} is yours, @{card.handle}.</h3>
          <p className="rh-claim__copy">
            {card.shared
              ? "You're on the waitlist. Keep sharing: every raider you bring in makes the first season bigger."
              : 'Last step: share your card on X to lock in your spot on the waitlist.'}
          </p>
          {error && <p className="rh-error">{error}</p>}
          <button type="button" className="rh-btn rh-btn--x rh-btn--lg" onClick={share}>
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M18.9 2H22l-7.6 8.7L23 22h-6.8l-5.3-6.9L4.8 22H1.7l8.1-9.3L1 2h7l4.8 6.3L18.9 2Zm-1.2 18h1.7L6.4 3.9H4.6L17.7 20Z" />
            </svg>
            {card.shared ? 'Share again on X' : 'Share on X to join'}
          </button>
          <div className="rh-claim__row">
            <button type="button" className="rh-btn rh-btn--ghost" onClick={() => svgRef.current && void downloadPng(svgRef.current, card.number)}>
              ⬇ Download card
            </button>
            <button type="button" className="rh-btn rh-btn--ghost" onClick={copy}>
              {copied ? '✓ Copied' : '🔗 Copy link'}
            </button>
            <a className="rh-btn rh-btn--ghost" href={`/card/${pad(card.number)}`}>
              View card page
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
