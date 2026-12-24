import storyJson from '../data/story.json';
import { enemyById } from './data';
import { fmt } from './format';
import type { GameState } from './GameState';
import { profile, saveProfile } from './save';

/** Сквозной сюжет (v0.13.19), без Phaser: разговоры с боссами, их память о герое, алые слова. Тексты - story.json. */
interface Talk {
  lost: string[]; beaten: string[]; killed: string[]; many: string[];
  story: string[][]; loop: number[]; phase: string[][]; lantern: string[]; death: string[];
}
export interface Hint { id: string; who: string; from: string; text: string }
const TALKS = storyJson.talks as Record<string, Talk>;
export const HINTS = storyJson.hints as Hint[];

/** Что босс помнит: сколько было встреч, чем кончилась последняя, в каком по счету забеге она была, какой разговор последний, сколько разговоров по порядку уже выслушано. */
export interface BossMemory { met: number; end: '' | 'lost' | 'beaten'; run: number; last: number; told?: number }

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
  // каждую третью встречу он вспоминает счет, а не прошлый раз
  if (m.end && (m.met + 1) % 3) return pick(t[m.end], rnd);
  return fmt(pick(t.many, rnd), { n: m.met + 1 });
}

/** Алые слова этих строк уже все видены. */
export const allSeen = (lines: readonly string[]): boolean => lines.every((l) => pieces(l).every((p) => !p.hint || profile.hints.includes(p.hint)));

/**
 * Встреча с боссом: что он скажет. Сначала двенадцать разговоров по порядку, потом те из них, где он не видит героя впервые (loop, счет с 1).
 * В память встреча идет, когда разговор кончился (bossMet): закрыли игру посреди - он начнет заново.
 */
export function meetBoss(id: string, rnd: () => number = Math.random): string[] {
  const t = TALKS[id];
  if (!t) return [];
  const m: BossMemory = profile.bosses[id] ?? { met: 0, end: '', run: 0, last: -1 };
  let k = m.told ?? m.met;
  if (k >= t.story.length) k = pick(t.loop.map((n) => n - 1).filter((n) => n !== m.last), rnd);
  const first = opener(t, m, rnd);
  planned = { id, k };
  return first ? [first, ...t.story[k]] : [...t.story[k]];
}

let planned: { id: string; k: number } | null = null;
/** Разговор кончился или пропущен. Пропущенное алое слово не теряется: тот же разговор прозвучит в следующий раз. */
export function bossMet(): void {
  if (!planned) return;
  const { id, k } = planned, m = profile.bosses[id], told = m ? m.told ?? m.met : 0;
  planned = null;
  profile.bosses[id] = { met: (m?.met ?? 0) + 1, end: '', run: profile.stats.runs, last: k, told: k === told && allSeen(TALKS[id].story[k]) ? told + 1 : told };
  saveProfile();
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

/** Последние слова обычных врагов: говорят не все и редко, раз-два за забег. Гномы помнят последний день королевства. */
export const LAST = storyJson.last as Record<string, string[]>;
export const DWARVES = ['guard', 'ringer', 'king'];
/** Доля побед, где враг успевает сказать: первое слово за забег и второе. Проверки ставят единицу. */
export const lastChance = [0.5, 0.25];
export function lastWords(st: GameState, id: string, rnd: () => number = Math.random): string | null {
  const list = LAST[id];
  if (!list || st.lastSaid >= 2 || rnd() > lastChance[st.lastSaid]) return null;
  st.lastSaid++;
  const key = `last:${id}`, n = profile.heard[key] ?? 0;
  profile.heard[key] = n + 1;
  saveProfile();
  return list[n % list.length];
}

/** Алые слова показаны игроку. Возвращает true, если увидел их впервые. */
export function noteHint(id: string): boolean {
  if (profile.hints.includes(id) || !HINTS.some((h) => h.id === id)) return false;
  profile.hints.push(id);
  saveProfile();
  return true;
}
