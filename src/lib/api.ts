/**
 * HTTP base of the game server (it also serves the waitlist-card API).
 * PUBLIC_API_URL overrides; otherwise it is derived from PUBLIC_WS_URL.
 */
const ws = (import.meta.env.PUBLIC_WS_URL as string | undefined) ?? 'wss://akipoly-game-server.onrender.com';
export const API_URL = ((import.meta.env.PUBLIC_API_URL as string | undefined) ?? ws.replace(/^ws(s?):/, 'http$1:')).replace(/\/+$/, '');

export interface Card {
  number: number;
  handle: string;
  shared: boolean;
}

export async function cardApi<T>(path = '', init?: RequestInit, timeoutMs = 20000): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`${API_URL}/api/card${path}`, { ...init, signal: ctl.signal });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error ?? `Request failed (${r.status})`), { data });
    return data as T;
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new Error('The server is waking up. Try again in a few seconds.');
    throw e;
  } finally {
    clearTimeout(t);
  }
}
