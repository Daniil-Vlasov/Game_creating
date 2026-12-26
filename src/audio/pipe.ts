import type { SongDef } from '../core/songs';
import { bars, songNote, stepsPerBar } from './bard';

/** Ноты для дудочки (0.15.21): мелодия песни барда. Из простой берем редкие ноты, из трудной почти все. */
export interface PipeNote { at: number; dur: number; midi: number; lane: number }
export interface PipeSong { notes: PipeNote[]; bass: { at: number; midi: number }[]; length: number }
const degree = (t: string): number => Number(t[0]) - 1 + (t.includes("'") ? 7 : 0) - (t.includes(',') ? 7 : 0);

/** min - самая короткая пауза между нотами, from - после какой секунды песня кончается на границе такта. */
export function pipeSong(d: SongDef, min: number, from: number): PipeSong {
  const spb = stepsPerBar(d.meter), step = 60 / d.bpm / (d.meter === '6/8' ? 3 : 2), A = bars(d.a), B = bars(d.b), E = bars(d.end);
  const ac = d.ac.split(' '), bc = d.bc.split(' '), ec = d.ec.split(' '), verse = A.map((n, i) => ({ n, c: ac[i] })), close = [...verse.slice(0, 2), ...E.map((n, i) => ({ n, c: ec[i] }))], round = [...verse, ...close, ...B.map((n, i) => ({ n, c: bc[i] })), ...close];
  const all: { at: number; dur: number; midi: number }[] = [], bass: PipeSong['bass'] = [];
  let bar = 0;
  // песня кончается концовкой: последние такты куплета - после того, как набралось время
  for (; (bar + E.length) * spb * step < from || bar % 2; bar++) put(round[bar % round.length], bar);
  E.forEach((n, i) => put({ n, c: ec[i] }, bar + i));
  function put(b: { n: string[]; c: string }, i: number): void {
    const t0 = i * spb * step;
    bass.push({ at: t0, midi: songNote(d, Number(b.c.split('/')[0]) - 1) - 12 });
    b.n.forEach((t, s) => { if (t === '-' && all.length) all[all.length - 1].dur += step; else if (/\d/.test(t)) all.push({ at: t0 + s * step, dur: step, midi: songNote(d, degree(t)) + 12 }); });
  }
  const kept: typeof all = [];
  for (const n of all) { const last = kept[kept.length - 1]; if (!last || n.at - last.at >= min - 1e-6) kept.push(n); }
  // четыре круга: от низких нот к высоким
  const row = [...kept.map((n) => n.midi)].sort((a, b) => a - b), q = [0.25, 0.5, 0.75].map((k) => row[Math.floor(row.length * k)]);
  let lane = -1, run = 0;
  const notes = kept.map((n): PipeNote => {
    let l = q.filter((v) => n.midi >= v).length;
    // одна и та же нота подряд долго не стоит на одном круге
    run = l === lane ? run + 1 : 0; if (run > 1) { l = l === 3 ? 2 : l + 1; run = 0; }
    lane = l;
    return { ...n, lane: l };
  });
  return { notes, bass, length: (bar + E.length) * spb * step };
}
