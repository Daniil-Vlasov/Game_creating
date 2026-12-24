import json from '../data/tavern.json';
import { fmt } from './format';
import type { GameState } from './GameState';
import { HOLDEM } from './holdem';
import { profile, saveProfile } from './save';
import { allSeen } from './story';

/** Голоса таверн (v0.13.21), без Phaser: обрывки в зале, подозрения, память и истории игроков за столом. Тексты - tavern.json. */
export interface RivalMemory { met: number; end: '' | 'won' | 'lost'; tale: number }
interface Rival { greet: string; won: string; lost: string; tell: string; win: string; lose: string; chat: string[] }
export const RIVALS = json.rivals as Record<string, Rival>;
export const TALES = json.tales as Record<string, string[][]>;
export const HALL = json.hall as Record<string, string[]>;
export const SUSPICION = json.suspicion as string[][];
export const DUO = json.duo as string[][];

/** Следующая строка из списка: по кругу, счетчик в профиле, чтобы не повторяться от забега к забегу. */
function next(key: string, list: readonly string[]): string {
  let n = profile.heard[key] ?? 0;
  // алое прошлого раза не дочитали: то же самое еще раз
  if (n && !allSeen([list[(n - 1) % list.length]])) n--;
  profile.heard[key] = n + 1;
  return list[n % list.length];
}

/** Насколько люди его боятся: 0 чужак, 1 слишком удачлив, 2 убил Лича, 3 вернулся из-под земли. */
export function suspicion(st: GameState): number {
  const k = profile.stats.kills, now = st.tally.kills, sum = (id: string): number => (k[id] ?? 0) + (now[id] ?? 0);
  if (sum('snuffer')) return 3;
  if (sum('lich')) return 2;
  return Object.values(k).reduce((a, b) => a + b, 0) >= 25 ? 1 : 0;
}

/** Что слышно в зале: обрывок на тему этой таверны и, если героя уже знают, шепот о нем. */
export function hallTalk(tavern: string, st: GameState): string[] {
  const level = suspicion(st), out = [next(tavern, HALL[tavern])];
  if (level > 0 || profile.stats.runs > 0) out.push(next(`sus${level}`, SUSPICION[level]));
  saveProfile();
  return out;
}

const mem = (id: string): RivalMemory => profile.rivals[id] ?? { met: 0, end: '', tale: 0 };
/** Чем встречает: помнит, кто взял верх в прошлый раз. */
export const rivalGreet = (id: string): string => { const m = mem(id); return RIVALS[id][m.end || 'greet']; };
/** Вечер кончен: каждый за столом запомнил, кто взял верх. net - итог героя. */
export function rivalsDone(ids: readonly string[], net: number): void {
  for (const id of ids) { const m = mem(id); profile.rivals[id] = { ...m, met: m.met + 1, end: net > 0 ? 'won' : net < 0 ? 'lost' : m.end }; }
  saveProfile();
}

export interface Said { seat: number; line: string }
/** Разговор в начале раздачи hand (с 1). seats - кто еще за столом: место и id. Пусто - играют молча. */
export function tableTalk(hand: number, seats: readonly { seat: number; id: string }[], rnd: () => number = Math.random): Said[] {
  if (!seats.length) return [];
  // вторая раздача - своя история у кого-то из шестерых: у того, кто рассказал меньше
  if (hand === 2) {
    const t = seats.filter((s) => TALES[s.id] && mem(s.id).tale < TALES[s.id].length).sort((a, b) => mem(a.id).tale - mem(b.id).tale)[0];
    if (t) {
      const m = mem(t.id), lines = TALES[t.id][m.tale];
      profile.rivals[t.id] = { ...m, tale: m.tale + 1 };
      saveProfile();
      return lines.map((line) => ({ seat: t.seat, line }));
    }
  }
  if (hand % 2) return [];
  if (seats.length > 1 && hand % 4 === 0) {
    const i = Math.floor(rnd() * seats.length), a = seats[i], b = seats[(i + 1 + Math.floor(rnd() * (seats.length - 1))) % seats.length];
    const names = { a: HOLDEM.opponents[a.id].name, b: HOLDEM.opponents[b.id].name };
    const d = DUO[(profile.heard.duo = (profile.heard.duo ?? 0) + 1) % DUO.length];
    return [{ seat: a.seat, line: fmt(d[0], names) }, { seat: b.seat, line: fmt(d[1], names) }];
  }
  const s = seats[Math.floor(rnd() * seats.length)];
  return [{ seat: s.seat, line: next(`chat:${s.id}`, RIVALS[s.id].chat) }];
}
