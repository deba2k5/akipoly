/**
 * Tiny synthesized sound effects (WebAudio, no files). Muted state is kept in
 * localStorage. Browsers only allow audio after a user gesture; until then
 * every call is a silent no-op.
 */
const KEY = 'akipoly:mute';
let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
})();
const listeners = new Set<(m: boolean) => void>();

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(KEY, m ? '1' : '0');
  } catch {
    /* ignore */
  }
  for (const l of listeners) l(m);
}
export function onMuteChange(l: (m: boolean) => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function audio(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx.state === 'running' ? ctx : null;
  } catch {
    return null;
  }
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = 'square', vol = 0.06, slideTo?: number) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(at: number, dur: number, vol = 0.05) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = a.createBufferSource();
  const g = a.createGain();
  g.gain.value = vol;
  src.buffer = buf;
  src.connect(g).connect(a.destination);
  src.start(t);
}

export const sfx = {
  click: () => tone(660, 0, 0.05, 'square', 0.03),
  rattle: () => {
    for (let i = 0; i < 6; i++) noise(i * 0.07, 0.04, 0.04);
  },
  land: () => {
    tone(180, 0, 0.12, 'triangle', 0.09);
    tone(240, 0.08, 0.1, 'triangle', 0.07);
  },
  step: () => tone(420 + Math.random() * 80, 0, 0.04, 'square', 0.02),
  buy: () => {
    tone(880, 0, 0.08, 'square', 0.05);
    tone(1320, 0.08, 0.16, 'square', 0.05);
  },
  coin: () => {
    tone(1046, 0, 0.06, 'square', 0.04);
    tone(1568, 0.06, 0.12, 'square', 0.04);
  },
  pay: () => tone(400, 0, 0.18, 'sawtooth', 0.04, 160),
  card: () => {
    tone(523, 0, 0.08, 'triangle', 0.06);
    tone(659, 0.08, 0.08, 'triangle', 0.06);
    tone(784, 0.16, 0.14, 'triangle', 0.06);
  },
  turn: () => tone(587, 0, 0.12, 'triangle', 0.05, 880),
  doom: () => {
    tone(110, 0, 0.9, 'sawtooth', 0.08, 40);
    noise(0, 0.6, 0.06);
  },
  /** A building collapses. */
  boom: () => {
    noise(0, 0.35, 0.07);
    tone(90, 0, 0.3, 'sawtooth', 0.05, 40);
  },
  /** Troops hit the ground. */
  drop: () => {
    tone(300, 0, 0.06, 'square', 0.03, 520);
    noise(0.03, 0.08, 0.03);
  },
  /** Arc Coil / Sky Lance fire. */
  zap: () => tone(1200, 0, 0.07, 'sawtooth', 0.02, 300),
  /** Something was built or upgraded. */
  build: () => {
    tone(392, 0, 0.06, 'square', 0.04);
    tone(523, 0.06, 0.06, 'square', 0.04);
    noise(0, 0.05, 0.03);
  },
  win: () => {
    [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, i * 0.11, 0.22, 'square', 0.05));
  },
};
