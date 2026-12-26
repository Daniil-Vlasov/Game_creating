import { foot, lute, type Tone } from './bard';

/**
 * Музыка Асгала (0.15.0, выбор владельца): тихий напев на карте и в пути, мелодия с ритмом и голосом - в бою.
 * Ноты - ступени по восьмым: ' выше, запятая ниже, - тянуть, . пауза. Черновики - scripts/playtest/asgal-music.cjs.
 */
const MODES = { ionian: [0, 2, 4, 5, 7, 9, 11], dorian: [0, 2, 3, 5, 7, 9, 10] } as const;
interface Tune { step: number; root: number; mode: keyof typeof MODES; bars: string[][]; ch: number[] }
const cut = (s: string): string[][] => s.split('/').map((b) => b.trim().split(/\s+/));
export const WOOD = {
  walk: {
    step: 6, root: 62, mode: 'ionian', ch: [1, 6, 4, 1, 1, 6, 4, 5, 4, 1, 4, 1],
    bars: cut(". . . 5, 1 2 / 3 - - - 2 1 / 2 - - 6, - - / 5, - - - - - / . . 5, 1 2 3 / 5 - - - 3 2 / 4 - 3 2 - 1 / 2 - - - - - / 6 - - 5 3 - / 5 - - 2 - - / 4 - 3 1 - 2 / 1 - - - - -"),
  },
  battle: {
    step: 8, root: 62, mode: 'dorian', ch: [1, 3, 4, 7, 1, 3, 7, 1, 1, 7, 4, 5, 1, 7, 7, 1],
    bars: cut("1 - 5 - 4 5 3 - / 1 - 3 4 5 - - - / 6 - 5 - 4 3 4 - / 2 - - - - - 7, - / 1 - 5 - 4 5 7 - / 1' - 7 5 6 - - - / 5 - 4 3 4 - 2 - / 1 - - - - - - - / 1' - - 7 5 - 6 - / 7 - 5 - 4 - - - / 6 - - 5 3 - 4 - / 5 - - - 2 - 3 - / 1' - - 7 5 - 6 - / 1' - 2' - 7 - - - / 5 - 4 3 2 - 7, - / 1 - - - - - - -"),
  },
  // Дор (0.15.15): вторая мелодия, выбор владельца; под ней барабаны и два тянущих голоса
  dor: {
    step: 8, root: 62, mode: 'dorian', ch: [1, 7, 3, 5, 1, 7, 4, 1, 1, 7, 4, 5, 1, 7, 4, 1],
    bars: cut("5 - - 4 5 - 1' - / 7 - 5 - 4 - - - / 3 - - 4 5 - 3 - / 2 - - - - - . . / 5 - - 4 5 - 1' - / 2' - 1' - 7 - 5 - / 6 - 5 - 4 - 2 - / 1 - - - - - . . / 1' - - 2' 3' - 2' - / 1' - 7 - 5 - - - / 6 - - 7 1' - 6 - / 5 - - - - - 4 5 / 1' - - 2' 3' - 2' - / 1' - 7 - 5 - 4 - / 3 - 5 - 4 - 2 - / 1 - - - - - - -"),
  },
} satisfies Record<string, Tune>;

const freq = (m: number): number => 440 * 2 ** ((m - 69) / 12);

function bells(c: AudioContext, dest: AudioNode, m: number, t: number, d: number, v: number, parts: readonly (readonly [number, number, number])[], atk = 0.004): Tone {
  const env = c.createGain(), srcs: AudioScheduledSourceNode[] = [], nodes: AudioNode[] = [env];
  env.connect(dest);
  for (const [r, a, k] of parts) {
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = freq(m) * r;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v * a, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0003, t + d * k);
    o.connect(g).connect(env);
    o.start(t); o.stop(t + d * k + 0.02);
    srcs.push(o); nodes.push(o, g);
  }
  return { srcs, nodes, env, end: t + d + 0.05 };
}

/** Дышащий голос без слов: две чуть расстроенные ноты с дрожью и шум дыхания. */
function voice(c: AudioContext, dest: AudioNode, m: number, t: number, d: number, v: number, air: AudioBuffer): Tone {
  const env = c.createGain(), srcs: AudioScheduledSourceNode[] = [], nodes: AudioNode[] = [env];
  env.connect(dest);
  for (const det of [-5, 4]) {
    const o = c.createOscillator(), g = c.createGain(), vb = c.createOscillator(), vg = c.createGain(), lp = c.createBiquadFilter();
    o.type = 'triangle'; o.detune.value = det;
    o.frequency.setValueAtTime(freq(m) * 0.985, t);
    o.frequency.exponentialRampToValueAtTime(freq(m), t + 0.12);
    vb.frequency.value = 5.1;
    vg.gain.setValueAtTime(0, t);
    vg.gain.linearRampToValueAtTime(freq(m) * 0.007, t + Math.max(0.35, d * 0.7));
    vb.connect(vg).connect(o.frequency);
    lp.type = 'lowpass'; lp.frequency.value = freq(m) * 2.6;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v * 0.5, t + Math.min(0.16, d * 0.4));
    g.gain.setValueAtTime(v * 0.5, t + d * 0.8);
    g.gain.linearRampToValueAtTime(0, t + d + 0.18);
    o.connect(lp).connect(g).connect(env);
    o.start(t); vb.start(t); o.stop(t + d + 0.2); vb.stop(t + d + 0.2);
    srcs.push(o, vb); nodes.push(o, g, vb, vg, lp);
  }
  const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
  s.buffer = air; s.loop = true;
  bp.type = 'bandpass'; bp.frequency.value = freq(m) * 3; bp.Q.value = 2.5;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(v * 0.09, t + 0.08);
  g.gain.linearRampToValueAtTime(0, t + d);
  s.connect(bp).connect(g).connect(env);
  s.start(t); s.stop(t + d + 0.05);
  srcs.push(s); nodes.push(s, bp, g);
  return { srcs, nodes, env, end: t + d + 0.25 };
}

/** Тихая подложка аккорда. */
function pad(c: AudioContext, dest: AudioNode, notes: readonly number[], t: number, d: number, v: number): Tone {
  const env = c.createGain(), lp = c.createBiquadFilter(), srcs: AudioScheduledSourceNode[] = [], nodes: AudioNode[] = [env, lp];
  lp.type = 'lowpass'; lp.frequency.value = 700;
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(v / 3, t + d * 0.35);
  env.gain.linearRampToValueAtTime(0, t + d * 1.25);
  lp.connect(env).connect(dest);
  for (const m of notes) for (const det of [-7, 6]) {
    const o = c.createOscillator();
    o.type = 'sawtooth'; o.detune.value = det; o.frequency.value = freq(m);
    o.connect(lp); o.start(t); o.stop(t + d * 1.3);
    srcs.push(o); nodes.push(o);
  }
  return { srcs, nodes, env, end: t + d * 1.35 };
}

let breath: AudioBuffer | null = null;
function airOf(c: AudioContext): AudioBuffer {
  if (breath && breath.sampleRate === c.sampleRate) return breath;
  breath = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = breath.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return breath;
}

/** Все, что звучит на восьмой step (мелодия ходит по кругу): st - длина восьмой, с. */
export function woodStep(c: AudioContext, out: AudioNode, id: keyof typeof WOOD, step: number, t: number, st: number): Tone[] {
  const T: Tune = WOOD[id], n = T.bars.length, at = step % (n * T.step), i = Math.floor(at / T.step), k = at % T.step, row = T.bars[i], ch = T.ch[i], full = i >= n / 2, m = MODES[T.mode], list: Tone[] = [], war = id === 'dor', battle = id === 'battle' || war;
  const deg = (d: number, oct = 0): number => { const x = d - 1; return T.root + m[((x % 7) + 7) % 7] + 12 * (Math.floor(x / 7) + oct); };
  const x = row[k];
  if (x !== '-' && x !== '.') {
    let len = 1;
    while (k + len < row.length && row[k + len] === '-') len++;
    const note = deg(+x[0], x.includes("'") ? 1 : x.includes(',') ? -1 : 0), d = len * st;
    if (battle) {
      list.push(lute(c, out, note + 12, t, d, 0.34));
      if (full) list.push(voice(c, out, note + 12, t, d, 0.17, airOf(c)));
    } else {
      list.push(voice(c, out, note, t, d, 0.3, airOf(c)));
      if (full) list.push(voice(c, out, note + ((m as readonly number[]).includes((note - T.root + 16) % 12) ? 4 : 3), t, d, 0.1, airOf(c)));
    }
  }
  list.push(lute(c, out, deg(ch + (battle ? [0, 4, 7, 4, 9, 7, 4, 7] : [0, 4, 7, 9, 7, 4])[k], -1), t, st * 2, k ? 0.15 : 0.22));
  if (k === 0) {
    list.push(pad(c, out, [0, 2, 4].map((a) => deg(ch + a, -1)), t, st * T.step, 0.11 + (full ? 0.03 : 0)));
    list.push(bells(c, out, deg(ch, -2), t, st * T.step * 1.3, 0.16, [[1, 1, 1], [2, 0.2, 0.6]], 0.03));
  }
  const box = (note: number, v: number): void => { list.push(bells(c, out, note, t, 1.9, v, [[1, 1, 1], [2.01, 0.28, 0.6], [4.02, 0.16, 0.3]])); };
  if (!battle && i % 2 && k === 3) box(deg(ch + 4, 1), 0.07);
  if (war) {
    if (k === 0 || k === 3 || k === 4 || k === 6) list.push(foot(c, out, false, t, k ? 0.4 : 0.75));
    if (full && k % 2) list.push(foot(c, out, true, t, 0.16));
    if (k === 0) for (const a of [0, 4]) list.push(voice(c, out, deg(ch + a, -1), t, st * T.step * 0.95, full ? 0.2 : 0.12, airOf(c)));
  } else if (battle && k % 2 === 0) list.push(foot(c, out, k % 4 === 2, t, k % 4 === 2 ? 0.22 : 0.42));
  if (battle && full && (k === 3 || k === 7)) box(deg(ch + 4, 1), 0.05);
  return list;
}
