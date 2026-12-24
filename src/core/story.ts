import storyJson from '../data/story.json';
import { enemyById } from './data';
import { fmt } from './format';
import { profile, saveProfile } from './save';

/** Сквозной сюжет (v0.13.19), без Phaser: разговоры с боссами, их память о герое, алые слова. Тексты - story.json. */
interface Talk {
  lost: string[]; beaten: string[]; killed: string[]; many: string[];
  story: string[][]; phase: string[][]; lantern: string[]; death: string[];
}
export interface Hint { id: string; who: string; from: string; text: string }
const TALKS = storyJson.talks as Record<string, Talk>;
export const HINTS = storyJson.hints as Hint[];

/** Что босс помнит: сколько было встреч, чем кончилась последняя, в каком по счету забеге она была, какой разговор последний. */
export interface BossMemory { met: number; end: '' | 'lost' | 'beaten'; run: number; last: number }

export const hasTalk = (id: string): boolean => id in TALKS;

/** Кусок строки: обычный или алый (hint - id подсказки). */
export interface Piece { text: string; hint?: string }
export function pieces(line: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of line.matchAll(/\[(\w+):([^\]]+)\]/g)) {
    if (m.index > at) out.push({ text: line.slice(at, m.index) });
    out.push({ text: m[2], hint: m[1] });
    at = m.index + m[0].length;
  }
  if (at < line.length) out.push({ text: line.slice(at) });
  return out;
}

const pick = <T>(list: readonly T[], rnd: () => number): T => list[Math.min(list.length - 1, Math.floor(rnd() * list.length))];
/** Имя без титула: «Павший король: Шимелл 3» - «Шимелл 3». */
const shortName = (id: string): string => enemyById(id).name.split(': ').pop()!;

/** Фраза памяти перед разговором; null - герой пришел впервые. */
function opener(t: Talk, m: BossMemory, rnd: () => number): string | null {
  if (!m.met) return null;
  const last = profile.runHistory[0];
  // забеги после той встречи были, и до босса герой не дошел
  if (profile.stats.runs - m.run > 1 && last?.end === 'lose' && last.killer) return fmt(pick(t.killed, rnd), { who: shortName(last.killer) });
  if (m.end) return pick(t[m.end], rnd);
  return fmt(pick(t.many, rnd), { n: m.met + 1 });
}

/** Встреча с боссом: что он скажет. Встреча сразу записана в память. */
export function meetBoss(id: string, rnd: () => number = Math.random): string[] {
  const t = TALKS[id];
  if (!t) return [];
  const m: BossMemory = profile.bosses[id] ?? { met: 0, end: '', run: 0, last: -1 };
  let k = m.met;
  if (k >= t.story.length) { k = Math.floor(rnd() * (t.story.length - 1)); if (k >= m.last) k++; }
  const first = opener(t, m, rnd);
  profile.bosses[id] = { met: m.met + 1, end: '', run: profile.stats.runs, last: k };
  saveProfile();
  return first ? [first, ...t.story[k]] : [...t.story[k]];
}

/** Чем кончилась встреча: босс это запомнит. */
export function bossEnd(id: string, end: 'lost' | 'beaten'): void {
  const m = profile.bosses[id];
  if (!m) return;
  m.end = end;
  saveProfile();
}

/** Слова в бою. phase - номер новой фазы с нуля. */
export function bossLine(id: string, at: 'phase' | 'lantern' | 'death', phase = 1, rnd: () => number = Math.random): string | null {
  const t = TALKS[id];
  if (!t) return null;
  const list = at === 'phase' ? t.phase[phase - 1] : t[at];
  // «4|фраза» - не раньше четвертой встречи: сюжет не забегает вперед
  const met = profile.bosses[id]?.met ?? 1;
  const open = (list ?? []).map((l) => /^(?:(\d+)\|)?(.*)$/.exec(l)!).filter((m) => met >= Number(m[1] ?? 0)).map((m) => m[2]);
  return open.length ? pick(open, rnd) : null;
}

/** Алые слова показаны игроку. Возвращает true, если увидел их впервые. */
export function noteHint(id: string): boolean {
  if (profile.hints.includes(id) || !HINTS.some((h) => h.id === id)) return false;
  profile.hints.push(id);
  saveProfile();
  return true;
}
