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

/** Route a voice through an optional stereo pan (-1 left … 1 right). */
function out(a: AudioContext, node: AudioNode, pan: number) {
  if (pan && typeof a.createStereoPanner === 'function') {
    const p = a.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    node.connect(p).connect(a.destination);
  } else node.connect(a.destination);
}

function tone(freq: number, at: number, dur: number, type: OscillatorType = 'square', vol = 0.06, slideTo?: number, pan = 0) {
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
  o.connect(g);
  out(a, g, pan);
  o.start(t);
  o.stop(t + dur + 0.02);
}

const noiseCache = new Map<number, AudioBuffer>();
/** White noise with a falling envelope; `lowpass` (Hz) makes it a rumble instead of a hiss. */
function noise(at: number, dur: number, vol = 0.05, pan = 0, lowpass = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const len = Math.ceil(a.sampleRate * dur);
  let buf = noiseCache.get(len);
  if (!buf) {
    buf = a.createBuffer(1, len, a.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    noiseCache.set(len, buf);
  }
  const src = a.createBufferSource();
  const g = a.createGain();
  g.gain.value = vol;
  src.buffer = buf;
  if (lowpass) {
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lowpass;
    src.connect(f).connect(g);
  } else src.connect(g);
  out(a, g, pan);
  src.start(t);
}

/** Battle sounds come in bursts: each kind plays at most once per `gap` ms. */
const lastPlayed = new Map<string, number>();
function throttle(name: string, gap: number) {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - (lastPlayed.get(name) ?? -1e9) < gap) return false;
  lastPlayed.set(name, now);
  return true;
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
  lose: () => {
    [392, 330, 262, 196].forEach((f, i) => tone(f, i * 0.16, 0.26, 'triangle', 0.05));
  },
  /** A tap that can't be done (dropping next to a building, no troops left…). */
  deny: () => {
    if (!throttle('deny', 120)) return;
    tone(180, 0, 0.08, 'square', 0.04);
    tone(140, 0.09, 0.12, 'square', 0.04);
  },
  /** Picking a troop card. */
  select: () => tone(880, 0, 0.05, 'triangle', 0.05, 1320),
  /** The last seconds of a phase. */
  tick: (urgent = false) => tone(urgent ? 1200 : 900, 0, 0.04, 'square', urgent ? 0.05 : 0.03),
  /** A duel was won: a crown. */
  crown: () => {
    [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.08, 0.18, 'triangle', 0.06));
    noise(0.3, 0.2, 0.02);
  },

  // ---------------------------------------------------------- battle
  cannon: (pan = 0) => {
    if (!throttle('cannon', 90)) return;
    noise(0, 0.16, 0.08, pan, 900);
    tone(130, 0, 0.18, 'square', 0.05, 55, pan);
  },
  mortar: (pan = 0) => {
    if (!throttle('mortar', 150)) return;
    tone(240, 0, 0.12, 'square', 0.05, 90, pan);
    noise(0, 0.1, 0.05, pan, 600);
    // the shell lands a beat later
    noise(0.28, 0.4, 0.09, pan, 400);
    tone(70, 0.28, 0.35, 'sawtooth', 0.05, 35, pan);
  },
  coil: (pan = 0) => {
    if (!throttle('coil', 90)) return;
    tone(1400, 0, 0.09, 'sawtooth', 0.025, 220, pan);
    noise(0, 0.08, 0.03, pan);
  },
  lance: (pan = 0) => {
    if (!throttle('lance', 120)) return;
    tone(560, 0, 0.14, 'triangle', 0.06, 240, pan);
    noise(0, 0.05, 0.03, pan);
  },
  flak: (pan = 0) => {
    if (!throttle('flak', 120)) return;
    for (let i = 0; i < 3; i++) {
      noise(i * 0.06, 0.05, 0.06, pan, 1500);
      tone(320, i * 0.06, 0.04, 'square', 0.03, 160, pan);
    }
  },
  prism: (pan = 0) => {
    if (!throttle('prism', 160)) return;
    tone(980, 0, 0.16, 'sine', 0.035, 1480, pan);
    tone(1960, 0, 0.12, 'sine', 0.012, 2960, pan);
  },
  trap: (pan = 0) => {
    if (!throttle('trap', 120)) return;
    noise(0, 0.45, 0.11, pan, 700);
    tone(90, 0, 0.4, 'sawtooth', 0.06, 40, pan);
  },
  frost: (pan = 0) => {
    if (!throttle('frost', 180)) return;
    tone(1760, 0, 0.12, 'sine', 0.025, 2640, pan);
    tone(2350, 0.04, 0.14, 'triangle', 0.015, 1180, pan);
    noise(0, 0.12, 0.02, pan);
  },
  flame: (pan = 0) => {
    if (!throttle('flame', 200)) return;
    noise(0, 0.28, 0.07, pan, 900);
    tone(120, 0, 0.25, 'sawtooth', 0.02, 80, pan);
  },
  bomb: (pan = 0) => {
    if (!throttle('bomb', 160)) return;
    tone(900, 0, 0.18, 'sine', 0.02, 300, pan);
    noise(0.18, 0.5, 0.12, pan, 500);
    tone(70, 0.18, 0.4, 'sine', 0.08, 35, pan);
  },
  skymine: (pan = 0) => {
    if (!throttle('skymine', 120)) return;
    tone(380, 0, 0.18, 'sawtooth', 0.04, 1600, pan);
    noise(0.18, 0.3, 0.09, pan, 2000);
  },
  /** A ranged troop or the guard fires. */
  pew: (pan = 0) => {
    if (!throttle('pew', 110)) return;
    tone(1000, 0, 0.06, 'square', 0.015, 520, pan);
  },
  /** Melee blows on buildings. */
  clank: (pan = 0) => {
    if (!throttle('clank', 140)) return;
    tone(260 + Math.random() * 80, 0, 0.04, 'square', 0.022, undefined, pan);
    noise(0, 0.03, 0.025, pan, 3000);
  },
  /** A troop falls. */
  oof: (pan = 0) => {
    if (!throttle('oof', 110)) return;
    tone(320, 0, 0.13, 'triangle', 0.045, 110, pan);
  },
  /** A Barrier crumbles. */
  crumble: (pan = 0) => {
    if (!throttle('crumble', 120)) return;
    noise(0, 0.22, 0.07, pan, 1200);
    tone(150, 0, 0.12, 'square', 0.025, 80, pan);
  },
  /** A building is destroyed. */
  collapse: (pan = 0) => {
    if (!throttle('collapse', 150)) return;
    noise(0, 0.5, 0.11, pan, 800);
    tone(95, 0, 0.45, 'sawtooth', 0.06, 35, pan);
    noise(0.12, 0.3, 0.05, pan, 2500);
  },
  /** The Omega Core falls. */
  coreDown: () => {
    noise(0, 1.1, 0.14, 0, 500);
    tone(110, 0, 1.0, 'sawtooth', 0.08, 30);
    tone(55, 0.1, 1.2, 'square', 0.05, 28);
    [523, 659, 784].forEach((f, i) => tone(f, 0.6 + i * 0.12, 0.25, 'square', 0.04));
  },
  /** Your hero hits the field. */
  heroDrop: () => {
    tone(196, 0, 0.18, 'square', 0.06, 392);
    tone(392, 0.15, 0.25, 'triangle', 0.06, 784);
    noise(0, 0.15, 0.05, 0, 900);
  },
};
