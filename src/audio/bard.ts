import type { SongDef } from '../core/songs';

/**
 * Песни барда (v0.12.3): ноты из songs.json разворачиваются в список событий (лютня, бас, напев, притоп),
 * инструменты - чистые функции Web Audio, поэтому песню можно и сыграть вживую, и отрендерить офлайн для проверки.
 * Форма круга: куплет, куплет с концовкой, припев, куплет с концовкой; второй проход - с напевом и подголоском.
 */
const MODES: Record<string, readonly number[]> = {
  ionian: [0, 2, 4, 5, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10],
};

export interface SongEvent { at: number; kind: 'lute' | 'hum' | 'foot'; midi: number; dur: number; vol: number }
export interface Song { events: SongEvent[]; length: number }
export interface Tone { srcs: AudioScheduledSourceNode[]; nodes: AudioNode[]; env: GainNode; end: number }

/** Ступень («5», «1'», «7,») → номер ступени от тоники (0 = тоника). */
const degree = (t: string): number => Number(t[0]) - 1 + (t.includes("'") ? 7 : 0) - (t.includes(',') ? 7 : 0);
export const stepsPerBar = (meter: string): number => (meter === '4/4' ? 8 : 6);
export const bars = (s: string): string[][] => s.split('/').map((b) => b.trim().split(/\s+/));

export function songNote(d: SongDef, deg: number): number {
  const m = MODES[d.mode], o = Math.floor(deg / 7);
  return d.root + m[deg - o * 7] + o * 12;
}

/** Рисунки аккомпанемента на такт: [шаг, голос, громкость, доля]; голос 0 - бас, 1-3 - звуки аккорда, 9 - весь аккорд. */
type Hit = [number, number, number];
const ACC: Record<string, Record<string, Hit[]>> = {
  '4/4': {
    strum: [[0, 0, 0.55], [2, 9, 0.26], [4, 0, 0.45], [6, 9, 0.28], [7, 9, 0.14]],
    march: [[0, 0, 0.6], [2, 9, 0.24], [4, 0, 0.5], [6, 9, 0.24]],
    arp: [[0, 0, 0.5], [1, 1, 0.24], [2, 2, 0.26], [3, 3, 0.24], [4, 0, 0.38], [5, 2, 0.24], [6, 3, 0.26], [7, 2, 0.2]],
    roll: [[0, 0, 0.5], [2, 1, 0.26], [4, 2, 0.28], [6, 3, 0.26]],
    drone: [[0, 0, 0.55], [0, 2, 0.2], [4, 9, 0.2]],
  },
  '6/8': {
    jig: [[0, 0, 0.58], [2, 9, 0.24], [3, 0, 0.42], [5, 9, 0.26]],
    roll: [[0, 0, 0.5], [1, 1, 0.22], [2, 2, 0.26], [3, 3, 0.28], [4, 2, 0.24], [5, 1, 0.2]],
  },
  '3/4': {
    waltz: [[0, 0, 0.56], [2, 9, 0.24], [4, 9, 0.24]],
    arp: [[0, 0, 0.5], [1, 1, 0.2], [2, 2, 0.25], [3, 3, 0.25], [4, 2, 0.24], [5, 1, 0.18]],
    roll: [[0, 0, 0.5], [2, 1, 0.24], [4, 3, 0.24]],
  },
};

export function compileSong(d: SongDef): Song {
  const spb = stepsPerBar(d.meter), step = 60 / d.bpm / (d.meter === '6/8' ? 3 : 2);
  const A = bars(d.a), E = bars(d.end), B = bars(d.b);
  const ac = d.ac.split(' '), ec = d.ec.split(' '), bc = d.bc.split(' ');
  const verse = { n: A, c: ac }, close = { n: [A[0], A[1], ...E], c: [ac[0], ac[1], ...ec] }, chorus = { n: B, c: bc };
  const ev: SongEvent[] = [];
  const sad = d.mood === 'sad', merry = d.mood === 'merry';
  const put = (s: number, kind: SongEvent['kind'], midi: number, len: number, vol: number, late = 0): void => { ev.push({ at: s * step + late, kind, midi, dur: len * step, vol }); };
  let s0 = 0;
  const accomp = (chord: string, at: number, full: boolean): void => {
    const halves = chord.split('/').map((c) => Number(c) - 1);
    for (const [s, v, vol] of ACC[d.meter][d.acc]) {
      const root = halves[halves.length > 1 && s >= spb / 2 ? 1 : 0];
      const tone = (k: number): number => { let m = songNote(d, root + k * 2); while (m > 64) m -= 12; while (m < 50) m += 12; return m; };
      if (v === 0) {
        // бас: тоника аккорда, на слабой половине - квинта
        let m = songNote(d, root + (s > 0 && halves.length === 1 && !sad ? 4 : 0));
        while (m > 50) m -= 12;
        put(at + s, 'lute', m, spb / 2, vol);
      } else if (v === 9) [0, 1, 2].map(tone).sort((x, y) => x - y).forEach((m, i) => put(at + s, 'lute', m, 2, vol * (full ? 1 : 0.8), i * (sad ? 0.028 : 0.012)));
      else put(at + s, 'lute', [0, 1, 2].map(tone).sort((x, y) => x - y)[v - 1], 3, vol);
    }
    if (merry) { put(at, 'foot', 0, 1, 0.5); put(at + (d.meter === '3/4' ? 4 : spb / 2), 'foot', 1, 1, 0.28); }
  };
  // вступление: два такта аккомпанемента
  for (const c of [ac[0], ec[0]]) { accomp(c, s0, false); s0 += spb; }
  [0, 1].forEach((pass) => [verse, close, chorus, close].forEach((part, pi) => {
    part.n.forEach((_, bi) => accomp(part.c[bi], s0 + bi * spb, pass === 1 || pi === 2));
    const line = part.n.flat();
    for (let i = 0; i < line.length; i++) {
      if (line[i] === '-' || line[i] === '.') continue;
      let len = 1;
      while (line[i + len] === '-') len++;
      const deg = degree(line[i]), at = s0 + i, strong = i % spb === 0;
      const midi = songNote(d, deg);
      // напев: в грустных - с припева, в остальных - на втором проходе; на своем припеве лютня уступает
      const sung = sad ? pi === 2 || pass === 1 : pass === 1 && pi !== 0;
      put(at, 'lute', midi, Math.max(2, len), (strong ? 0.95 : 0.78) * (sung ? 0.72 : 1));
      // долгую ноту лютня дробит: застольные - восьмыми, остальные - один отклик через октаву
      if (len >= 4 && !sung) { if (merry) put(at + 2, 'lute', midi, 2, 0.4); else put(at + len / 2, 'lute', midi + 12, 2, 0.24); }
      if (pass === 1 && pi !== 2 && strong && !sad) put(at, 'lute', songNote(d, deg - 2), 2, 0.34, 0.014);
      if (merry && pass === 1 && len >= 2 && strong) put(at, 'lute', songNote(d, deg + 1), 0.4, 0.3, -0.055);
      if (sung) put(at, 'hum', midi - 12, len, 0.5);
    }
    s0 += line.length;
  }));
  ev.sort((x, y) => x.at - y.at);
  // медленные песни звучат реже: добираем громкость
  const k = sad ? 1.3 : d.mood === 'road' ? 1.12 : 1;
  return { events: ev.map((e) => ({ ...e, vol: e.vol * k, at: Math.max(0, e.at) })), length: s0 * step };
}

// ---------------- инструменты ----------------

const RATE = 22050;
const strings = new Map<number, AudioBuffer>();

/** Струна (Карплус - Стронг): шумовой щипок бежит по кольцу и теряет верха. Буфер на ноту считается один раз. */
function stringBuffer(ctx: BaseAudioContext, midi: number): AudioBuffer {
  const have = strings.get(midi);
  if (have) return have;
  const f = 440 * 2 ** ((midi - 69) / 12), n = Math.round(RATE / f - 0.5);
  const len = Math.round(RATE * (midi < 52 ? 2.6 : 2)), b = ctx.createBuffer(1, len, RATE), y = b.getChannelData(0);
  const ring = new Float32Array(n + 1);
  let lp = 0, seed = midi * 7919;
  for (let i = 0; i <= n; i++) { seed = (seed * 16807) % 2147483647; lp += 0.55 * ((seed / 2147483647) * 2 - 1 - lp); ring[i] = lp; }
  // щипок у розетки: гребенка убирает часть обертонов, звук круглее
  const pos = Math.max(1, Math.round(n * 0.22)), src = ring.slice();
  for (let i = 0; i <= n; i++) ring[i] = src[i] - 0.8 * src[(i + n + 1 - pos) % (n + 1)];
  let mean = 0;
  for (let i = 0; i <= n; i++) mean += ring[i] / (n + 1);
  const loss = 10 ** (-3 / (f * (midi < 52 ? 3.4 : 2.6)));
  let peak = 0;
  for (let i = 0; i < len; i++) {
    const a = i <= n ? ring[i] - mean : loss * 0.5 * (y[i - n] + y[i - n - 1]);
    y[i] = a;
    peak = Math.max(peak, Math.abs(a));
  }
  const fade = Math.round(RATE * 0.15);
  for (let i = 0; i < len; i++) y[i] = (y[i] / peak) * Math.min(1, i / 24, (len - i) / fade);
  strings.set(midi, b);
  return b;
}

export function lute(ctx: BaseAudioContext, dest: AudioNode, midi: number, t: number, dur: number, vol: number): Tone {
  const f = 440 * 2 ** ((midi - 69) / 12), s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = stringBuffer(ctx, midi);
  // длина кольца целая: точную высоту дает скорость проигрывания
  s.playbackRate.value = (f * (Math.round(RATE / f - 0.5) + 0.5)) / RATE;
  const hold = Math.min(1.8, dur + 0.35);
  g.gain.setValueAtTime(vol, t);
  g.gain.setValueAtTime(vol, t + hold * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0008, t + hold);
  s.connect(g).connect(dest);
  s.start(t);
  s.stop(t + hold + 0.03);
  return { srcs: [s], nodes: [s, g], env: g, end: t + hold + 0.03 };
}

/** Напев с закрытым ртом: мягкая пила через два горловых резонанса, вибрато приходит к концу ноты. */
export function hum(ctx: BaseAudioContext, dest: AudioNode, midi: number, t: number, dur: number, vol: number): Tone {
  const f = 440 * 2 ** ((midi - 69) / 12), g = ctx.createGain(), o = ctx.createOscillator(), o2 = ctx.createOscillator();
  o.type = 'sawtooth';
  o2.type = 'triangle';
  for (const x of [o, o2]) { x.frequency.setValueAtTime(f * 0.972, t); x.frequency.exponentialRampToValueAtTime(f, t + 0.09); }
  const vib = ctx.createOscillator(), depth = ctx.createGain();
  vib.frequency.value = 4.9;
  depth.gain.setValueAtTime(0, t);
  depth.gain.setValueAtTime(0, t + Math.min(0.25, dur * 0.4));
  depth.gain.linearRampToValueAtTime(f * 0.008, t + Math.max(0.3, dur));
  vib.connect(depth);
  depth.connect(o.frequency);
  depth.connect(o2.frequency);
  const nodes: AudioNode[] = [o, o2, vib, depth, g];
  for (const [freq, q, v] of [[290, 3, 0.9], [640, 5, 0.3]]) {
    const b = ctx.createBiquadFilter(), bg = ctx.createGain();
    b.type = 'bandpass'; b.frequency.value = freq; b.Q.value = q; bg.gain.value = v;
    o.connect(b).connect(bg).connect(g);
    nodes.push(b, bg);
  }
  const body = ctx.createGain();
  body.gain.value = 0.35;
  o2.connect(body).connect(g);
  nodes.push(body);
  const end = t + dur, atk = Math.min(0.11, dur * 0.35);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + atk);
  g.gain.setValueAtTime(vol, Math.max(t + atk, end - 0.1));
  g.gain.linearRampToValueAtTime(0.0001, end + 0.04);
  g.connect(dest);
  const srcs = [o, o2, vib];
  for (const s of srcs) { s.start(t); s.stop(end + 0.07); }
  return { srcs, nodes, env: g, end: end + 0.07 };
}

/** Притоп сапогом (0) и каблуком (1). */
export function foot(ctx: BaseAudioContext, dest: AudioNode, heel: boolean, t: number, vol: number): Tone {
  const o = ctx.createOscillator(), g = ctx.createGain(), d = heel ? 0.07 : 0.14;
  o.frequency.setValueAtTime(heel ? 210 : 105, t);
  o.frequency.exponentialRampToValueAtTime(heel ? 120 : 52, t + d);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0008, t + d);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + d + 0.02);
  return { srcs: [o], nodes: [o, g], env: g, end: t + d + 0.02 };
}

export function playEvent(ctx: BaseAudioContext, dest: AudioNode, e: SongEvent, t: number): Tone {
  return e.kind === 'lute' ? lute(ctx, dest, e.midi, t, e.dur, e.vol) : e.kind === 'hum' ? hum(ctx, dest, e.midi, t, e.dur, e.vol) : foot(ctx, dest, e.midi === 1, t, e.vol);
}
