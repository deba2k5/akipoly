/**
 * Minimal Groq chat client (OpenAI-compatible API) for the practice AI.
 * Always JSON mode, always a hard timeout, never throws: on any failure it
 * returns null and the caller falls back to the built-in planner.
 */
import { env } from '../config/env.js';
import { log } from '../log.js';

const URL = 'https://api.groq.com/openai/v1/chat/completions';

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export const aiEnabled = () => Boolean(env.GROQ_API_KEY);

/** After a rate limit, skip the model for a while (the built-in planner plays meanwhile). */
let coolUntil = 0;

type Opts = { effort?: 'low' | 'medium' | 'high'; timeoutMs?: number; maxTokens?: number };

export async function chatJson(messages: ChatMessage[], opts: Opts = {}): Promise<unknown | null> {
  if (!env.GROQ_API_KEY || Date.now() < coolUntil) return null;
  const started = Date.now();
  const first = await request(messages, opts);
  // Deeper reasoning can run out of tokens before the JSON: try once more, quick.
  if (first !== null || (opts.effort ?? 'medium') === 'low') return first;
  const left = (opts.timeoutMs ?? 12_000) - (Date.now() - started);
  return left > 1500 ? request(messages, { ...opts, effort: 'low', timeoutMs: left }) : null;
}

async function request(messages: ChatMessage[], opts: Opts): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 12_000);
  const started = Date.now();
  try {
    const res = await fetch(URL, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.GROQ_MODEL,
        messages,
        temperature: 1,
        top_p: 1,
        max_completion_tokens: opts.maxTokens ?? (opts.effort === 'low' ? 2048 : 4096),
        reasoning_effort: opts.effort ?? 'medium',
        response_format: { type: 'json_object' },
        stream: false,
      }),
    });
    if (res.status === 429) {
      const wait = Number(res.headers.get('retry-after'));
      coolUntil = Date.now() + (Number.isFinite(wait) && wait > 0 ? Math.min(wait, 120) * 1000 : 20_000);
    }
    if (!res.ok) {
      log.warn({ status: res.status, ms: Date.now() - started }, 'groq request failed');
      return null;
    }
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { total_tokens?: number } };
    const text = body.choices?.[0]?.message?.content;
    if (!text) return null;
    log.debug({ ms: Date.now() - started, tokens: body.usage?.total_tokens }, 'groq answered');
    return JSON.parse(text) as unknown;
  } catch (err) {
    log.warn({ err: (err as Error).name, ms: Date.now() - started }, 'groq request error');
    return null;
  } finally {
    clearTimeout(timer);
  }
}
