import storyJson from '../data/story.json';
import { ASGAL, ENEMY_POOLS, GATES_AT, enemyById } from './data';
import { fmt } from './format';
import type { GameState } from './GameState';
import { profile, saveProfile } from './save';

/** Сквозной сюжет (v0.13.19), без Phaser: разговоры с боссами, их память о герое, зацепки (алым). Тексты - story.json. */
interface Talk {
  lost: string[]; beaten: string[]; killed: string[]; many: string[];
  story: string[][]; jabs: string[]; /** Вместо jabs, если герой его уже побеждал. */ after?: string[]; phase: string[][]; lantern: string[]; death: string[]; /** Слова, от которых у героя уходит энергия (Дор). */ words?: string[];
}
export interface Hint { id: string; who: string; from: string; text: string; /** Где искать, пока не услышано. */ seek: string }
const TALKS = storyJson.talks as unknown as Record<string, Talk>;
export const HINTS = storyJson.hints as Hint[];

/** Что босс помнит: сколько было встреч, чем кончилась последняя, в каком по счету забеге она была, какой укол последний, сколько монологов по порядку уже выслушано. */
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
/** Имя без титула: «Обезумевший король: Шимелл 3» - «Шимелл 3». */
const shortName = (id: string): string => enemyById(id).name.split(': ').pop()!;

/** Босс знает только о тех смертях, что были в его мире: Шимелл - внизу, Лич - на тракте. */
const DEEP = ENEMY_POOLS.filter((p) => p.from > GATES_AT).flatMap((p) => [...p.ids, ...(p.elites ?? [])]);
const worldOf = (id: string): string => (ASGAL.foes.some((f) => f.id === id) ? 'wood' : id === 'snuffer' || DEEP.includes(id) ? 'deep' : 'road');
const sameWorld = (boss: string, killer: string): boolean => worldOf(boss) === worldOf(killer);

/** Фраза памяти перед разговором; null - герой пришел впервые. */
function opener(id: string, t: Talk, m: BossMemory, rnd: () => number): string | null {
  if (!m.met) return null;
  const last = profile.runHistory[0];
  // забеги после той встречи были, и до босса герой не дошел
  if (profile.stats.runs - m.run > 1 && last?.end === 'lose' && last.killer && last.killer !== id && sameWorld(id, last.killer)) return fmt(pick(t.killed, rnd), { who: shortName(last.killer) });
  // каждую третью встречу он вспоминает счет, а не прошлый раз
  // «*» - строка про горящий фонарь: только если он и правда заряжен
  if (m.end && (m.met + 1) % 3) return pick(t[m.end].filter((l) => profile.lantern.charged || !l.startsWith('*')), rnd).replace(/^\*/, '');
  return fmt(pick(t.many, rnd), { n: m.met + 1 });
}

/** Зацепки этих строк уже все видены. */
export const allSeen = (lines: readonly string[]): boolean => lines.every((l) => pieces(l).every((p) => !p.hint || profile.hints.includes(p.hint)));

/**
 * Встреча с боссом: что он скажет. Сначала монологи по порядку, один за встречу, перед ними фраза памяти.
 * Потом одна строка: укол или, через раз, память. В память встреча идет, когда он договорил (bossMet): закрыли игру посреди - он начнет заново.
 */
export function meetBoss(id: string, rnd: () => number = Math.random): string[] {
  const t = TALKS[id];
  if (!t) return [];
  const m: BossMemory = profile.bosses[id] ?? { met: 0, end: '', run: 0, last: -1 }, k = m.told ?? m.met, first = opener(id, t, m, rnd);
  if (k < t.story.length) {
    planned = { id, k, jab: -1 };
    const talk = t.story[k].filter((l) => profile.stats.kills[id] || !l.startsWith('!')).map((l) => l.replace(/^!/, ''));
    // первый монолог в прошлый раз пропустили: без приветствия незнакомцу
    if (first && !k) return [first, ...talk.slice(1)];
    return first ? [first, ...talk] : talk;
  }
  if (first && m.met % 2) { planned = { id, k, jab: m.last }; return [first]; }
  const list = t.after && profile.stats.kills[id] ? t.after : t.jabs, jab = (m.last + 1) % list.length;
  planned = { id, k, jab };
  return [list[jab]];
}

let planned: { id: string; k: number; jab: number } | null = null;
/** Разговор кончился. heard - дослушан: пропущенный монолог прозвучит в следующий раз. */
export function bossMet(heard = true): void {
  if (!planned) return;
  const { id, k, jab } = planned, m = profile.bosses[id], story = TALKS[id].story;
  planned = null;
  profile.bosses[id] = { met: (m?.met ?? 0) + 1, end: '', run: profile.stats.runs, last: jab, told: heard && k < story.length && allSeen(story[k]) ? k + 1 : k };
  saveProfile();
}

/** Список боев разраба: поставить босса на n-й разговор с нуля (0 - первая встреча). После монологов - уколы, after - уже побежден. */
export function setTalk(id: string, n: number, after = false): void {
  const len = TALKS[id].story.length, m = profile.bosses[id];
  profile.stats.kills[id] = after ? 1 : 0;
  if (!n) { delete profile.bosses[id]; return saveProfile(); }
  // после монологов каждое нажатие - следующая строка
  profile.bosses[id] = n >= len && m && (m.told ?? 0) >= len ? { ...m, end: 'lost' } : { met: n, told: n, end: 'lost', run: profile.stats.runs, last: -1 };
  saveProfile();
}
export const talkInfo = (id: string): { story: number; after: boolean } => ({ story: TALKS[id].story.length, after: !!TALKS[id].after });

/** Чем кончилась встреча: босс это запомнит. */
export function bossEnd(id: string, end: 'lost' | 'beaten'): void {
  const m = profile.bosses[id];
  if (!m) return;
  m.end = end;
  saveProfile();
}

/** Слова в бою. phase - номер новой фазы с нуля. */
export function bossLine(id: string, at: 'phase' | 'lantern' | 'death' | 'words', phase = 1, rnd: () => number = Math.random): string | null {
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

/** Зацепки показаны игроку. Возвращает true, если увидел их впервые. */
export function noteHint(id: string): boolean {
  if (profile.hints.includes(id) || !HINTS.some((h) => h.id === id)) return false;
  profile.hints.push(id);
  saveProfile();
  return true;
}

/** Голос короля под сводами при входе в Кхарадун: фразы по кругу, по одной за забег. Пока король незнаком, ремарка говорит о «чьем-то» голосе. */
export function hallVoice(): { note: string; line: string } {
  const V = storyJson.voice, n = profile.heard.voice ?? 0;
  profile.heard.voice = n + 1;
  saveProfile();
  return { note: profile.bosses.snuffer?.met ? V.king : V.stranger, line: V.lines[n % V.lines.length] };
}

/** Мысли героя звездочками (0.15.13, ответы владельца). У ворот первый раз обе, потом по одной; остальные по кругу. */
const THOUGHTS = storyJson.thoughts;
export function thoughts(at: 'gates' | 'tower' | 'road' | 'trade'): string[] {
  const list = THOUGHTS[at], key = `think:${at}`, n = profile.heard[key] ?? 0;
  profile.heard[key] = n + 1;
  saveProfile();
  return at === 'gates' && !n ? list : [list[(at === 'gates' ? n - 1 : n) % list.length]];
}

/** Страж портала (0.15.25): первый раз вся речь, потом по строке. turn - после какой строки монеты становятся листьями. fresh - показать первую встречу. */
export function keeperTalk(coins: number, fresh = false): { lines: string[]; turn: number; give: number } {
  const K = storyJson.keeper, n = fresh ? 0 : profile.heard.keeper ?? 0, poor = coins < 1;
  if (!fresh) { profile.heard.keeper = n + 1; saveProfile(); }
  if (!n) { const lines = poor ? K.firstPoor : K.first; return { lines, turn: K.turn, give: lines.length - 1 }; }
  const list = poor ? K.againPoor : K.again;
  return { lines: [list[(n - 1) % list.length]], turn: 0, give: 1 };
}

/** Дор говорит с героем в пути (0.15.4): на входе, на поляне, где летят годы, и перед дорогой к трону. По одной фразе за раз, по кругу. */
/** Герой нарушил слово: Дор говорит об этом один раз. null - говорить не о чем. */
export function brokenVoice(st: GameState): string | null {
  if (!st.wood?.remark) return null;
  st.wood.remark = false;
  const list = storyJson.talks.dor.broken, n = profile.heard['dor:broken'] ?? 0;
  profile.heard['dor:broken'] = n + 1;
  saveProfile();
  return list[n % list.length];
}
export type RoadVoice = 'enter' | 'way' | 'throne';
export function roadVoice(st: GameState, at: RoadVoice): string | null {
  const w = st.wood, list = storyJson.talks.dor.road[at], key = `dor:${at}`;
  if (!w || w.voices?.includes(at)) return null;
  w.voices = [...(w.voices ?? []), at];
  const n = profile.heard[key] ?? 0;
  profile.heard[key] = n + 1;
  saveProfile();
  return list[n % list.length];
}
