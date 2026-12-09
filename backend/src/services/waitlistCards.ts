/**
 * Waitlist cards: each raider picks a number (1–9999) and gets a shareable card.
 * One number per X handle; numbers are unique. Sharing on X is recorded when the
 * player clicks the share button (X can't be read from here, so it is on trust).
 *
 * The table is created on first use instead of by a migration, so a deploy never
 * waits on `npm run migrate` for this side feature.
 */
import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pool } from '../db/pool.js';
import { env } from '../config/env.js';
import { log } from '../log.js';

export const CARD_MIN = 1;
export const CARD_MAX = 9999;
const HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Claims allowed per network address per day: enough for a household, not for a script. */
const PER_IP_PER_DAY = 4;

export interface Card {
  number: number;
  handle: string;
  createdAt: string;
  shared: boolean;
}

interface Row {
  number: number;
  handle: string;
  created_at: Date;
  shared_at: Date | null;
}
const toCard = (r: Row): Card => ({ number: r.number, handle: r.handle, createdAt: r.created_at.toISOString(), shared: r.shared_at !== null });
const COLS = 'number, handle, created_at, shared_at';

let ready: Promise<void> | null = null;
function ensureTable() {
  ready ??= pool
    .query(
      `create table if not exists public.waitlist_cards (
         number int primary key check (number between ${CARD_MIN} and ${CARD_MAX}),
         handle text not null,
         handle_key text not null unique,
         email text,
         ip_hash text,
         created_at timestamptz not null default now(),
         shared_at timestamptz
       );
       create index if not exists waitlist_cards_ip on public.waitlist_cards (ip_hash, created_at);`,
    )
    .then(() => undefined)
    .catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}

export const cleanHandle = (h: string) =>
  h.trim().replace(/^@+/, '').replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, '').split(/[/?#]/)[0]!;
export const validNumber = (n: number) => Number.isInteger(n) && n >= CARD_MIN && n <= CARD_MAX;
const pad = (n: number) => String(n).padStart(4, '0');

export async function cardByNumber(n: number): Promise<Card | null> {
  await ensureTable();
  const r = await pool.query<Row>(`select ${COLS} from public.waitlist_cards where number = $1`, [n]);
  return r.rows[0] ? toCard(r.rows[0]) : null;
}

async function cardByHandle(handle: string): Promise<Card | null> {
  const r = await pool.query<Row>(`select ${COLS} from public.waitlist_cards where handle_key = $1`, [handle.toLowerCase()]);
  return r.rows[0] ? toCard(r.rows[0]) : null;
}

async function nearbyFree(n: number): Promise<number[]> {
  const near: number[] = [];
  for (let d = 1; d <= 40; d++) for (const m of [n + d, n - d]) if (validNumber(m)) near.push(m);
  const r = await pool.query<{ number: number }>('select number from public.waitlist_cards where number = any($1::int[])', [near]);
  const taken = new Set(r.rows.map((x) => x.number));
  return near.filter((m) => !taken.has(m)).slice(0, 4);
}

export async function lookup(n: number | null, handle: string | null) {
  await ensureTable();
  const total = Number((await pool.query<{ n: number }>('select count(*)::int as n from public.waitlist_cards')).rows[0]!.n);
  const mine = handle ? await cardByHandle(handle) : null;
  let available: boolean | null = null;
  let suggestions: number[] = [];
  if (n !== null) {
    available = (await pool.query('select 1 from public.waitlist_cards where number = $1', [n])).rowCount === 0;
    if (!available) suggestions = await nearbyFree(n);
  }
  return { total, mine, available, suggestions };
}

export type ClaimResult =
  | { ok: true; card: Card; existing: boolean }
  | { ok: false; error: string; status: number; suggestions?: number[] };

export async function claim(n: number, handle: string, email: string | null, ipHash: string): Promise<ClaimResult> {
  await ensureTable();
  const mine = await cardByHandle(handle);
  if (mine) return { ok: true, card: mine, existing: true };
  const recent = await pool.query<{ n: number }>(
    `select count(*)::int as n from public.waitlist_cards where ip_hash = $1 and created_at > now() - interval '1 day'`,
    [ipHash],
  );
  if (Number(recent.rows[0]!.n) >= PER_IP_PER_DAY) return { ok: false, error: 'Too many cards from this network today. Try again tomorrow.', status: 429 };
  try {
    const r = await pool.query<Row>(
      `insert into public.waitlist_cards (number, handle, handle_key, email, ip_hash) values ($1, $2, $3, $4, $5) returning ${COLS}`,
      [n, handle, handle.toLowerCase(), email, ipHash],
    );
    return { ok: true, card: toCard(r.rows[0]!), existing: false };
  } catch (e) {
    if ((e as { code?: string }).code !== '23505') throw e;
    const again = await cardByHandle(handle);
    if (again) return { ok: true, card: again, existing: true };
    return { ok: false, error: `#${pad(n)} was just taken. Pick another number.`, status: 409, suggestions: await nearbyFree(n) };
  }
}

export async function markShared(n: number, handle: string): Promise<boolean> {
  await ensureTable();
  const r = await pool.query(
    'update public.waitlist_cards set shared_at = coalesce(shared_at, now()) where number = $1 and handle_key = $2',
    [n, handle.toLowerCase()],
  );
  return (r.rowCount ?? 0) > 0;
}

// ---------------------------------------------------------------- HTTP

const allowed = new Set(
  env.ALLOWED_ORIGINS.split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

function ipHashOf(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  const ip = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';
  return createHash('sha256').update(`raidhold:${ip}`).digest('hex').slice(0, 32);
}

async function readBody(req: IncomingMessage, max = 2048): Promise<string | null> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > max) return null;
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Routes under /api/card. Returns false when the URL isn't ours.
 *   GET  /api/card?n=420&handle=name   → { total, available, suggestions, mine }
 *   GET  /api/card/0420                → { card }
 *   POST /api/card { number, handle, email? }          → claim
 *   POST /api/card { action: 'shared', number, handle } → record the X share
 */
export async function handleCardRoute(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname !== '/api/card' && !url.pathname.startsWith('/api/card/')) return false;

  const origin = req.headers.origin ?? '';
  const headers: Record<string, string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' };
  if (origin && (allowed.size === 0 || allowed.has(origin) || /^http:\/\/localhost:\d+$/.test(origin))) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  const send = (status: number, body: unknown) => {
    res.writeHead(status, headers);
    res.end(JSON.stringify(body));
  };
  if (req.method === 'OPTIONS') {
    res.writeHead(204, headers);
    res.end();
    return true;
  }

  try {
    if (req.method === 'GET') {
      const tail = url.pathname.slice('/api/card/'.length);
      if (url.pathname.startsWith('/api/card/') && tail) {
        const n = Number(tail);
        if (!validNumber(n)) return send(400, { error: 'Pick a whole number from 1 to 9999.' }), true;
        return send(200, { card: await cardByNumber(n) }), true;
      }
      const nRaw = url.searchParams.get('n');
      const n = nRaw === null || nRaw === '' ? null : Number(nRaw);
      if (n !== null && !validNumber(n)) return send(400, { error: 'Pick a whole number from 1 to 9999.' }), true;
      const h = url.searchParams.get('handle');
      const handle = h ? cleanHandle(h) : null;
      send(200, await lookup(n, handle && HANDLE_RE.test(handle) ? handle : null));
      return true;
    }
    if (req.method === 'POST') {
      const raw = await readBody(req);
      if (raw === null) return send(413, { error: 'Body too large.' }), true;
      let body: { action?: unknown; number?: unknown; handle?: unknown; email?: unknown };
      try {
        body = JSON.parse(raw);
      } catch {
        return send(400, { error: 'Invalid JSON.' }), true;
      }
      const n = Number(body.number);
      const handle = typeof body.handle === 'string' ? cleanHandle(body.handle) : '';
      if (!validNumber(n)) return send(400, { error: 'Pick a whole number from 1 to 9999.' }), true;
      if (!HANDLE_RE.test(handle)) return send(400, { error: 'Enter your X handle: letters, numbers and _ only, up to 15.' }), true;
      if (body.action === 'shared') {
        return (await markShared(n, handle)) ? send(200, { ok: true }) : send(404, { error: 'Card not found.' }), true;
      }
      const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim().toLowerCase().slice(0, 320) : null;
      if (email && !EMAIL_RE.test(email)) return send(400, { error: "That email doesn't look right." }), true;
      const r = await claim(n, handle, email, ipHashOf(req));
      if (r.ok) send(200, r);
      else send(r.status, { error: r.error, suggestions: r.suggestions ?? [] });
      return true;
    }
    send(405, { error: 'Method not allowed.' });
  } catch (err) {
    log.error({ err }, 'waitlist card request failed');
    send(500, { error: 'Something went wrong on our side. Try again in a minute.' });
  }
  return true;
}
