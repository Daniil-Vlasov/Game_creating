import json from '../data/tavern.json';
import { fmt } from './format';
import { profile, saveProfile } from './save';
import { allSeen } from './story';

/** Голоса таверн (v0.13.21), без Phaser: обрывки в зале, подозрения, память и истории игроков за столом. Тексты - tavern.json. */
export interface RivalMemory { met: number; end: '' | 'won' | 'lost'; tale: number }
interface Rival { greet: string; won: string; lost: string; tell: string; win: string; lose: string; chat: string[]; call: string; acts: Partial<Record<'fold' | 'check' | 'call' | 'bet' | 'raise', string>> }
export const RIVALS = json.rivals as Record<string, Rival>;
export const TALES = json.tales as Record<string, string[][]>;
export const HALL = json.hall as Record<string, string[]>;
export const SUSPICION = json.suspicion as string[][];
export const DUO = json.duo as string[][];

/** Глава ждет чужой истории: [кто, сколько глав он уже рассказал]. Кремень не помянет Гришку, пока Гриша его не нашел. */
const AFTER: Record<string, [string, number][]> = { 'miner:5': [['prentice', 4]] };

/** Следующая строка из списка: по кругу, счетчик в профиле, чтобы не повторяться от забега к забегу. */
function next(key: string, list: readonly string[]): string {
  let n = profile.heard[key] ?? 0;
  // алое прошлого раза не дочитали: то же самое еще раз
  if (n && !allSeen([list[(n - 1) % list.length]])) n--;
  profile.heard[key] = n + 1;
  return list[n % list.length];
}

/** Как давно его тут видят: 0 чужой, 1 примелькался, 2 ходит давно. О его победах никто не знает. */
export const suspicion = (runs: number): number => (runs >= 15 ? 2 : runs >= 5 ? 1 : 0);

/** Что слышно в зале: обрывок на тему этой таверны и, если героя уже знают, шепот о нем. */
export function hallTalk(tavern: string): string[] {
  const level = suspicion(profile.stats.runs), out = [next(tavern, HALL[tavern])];
  if (profile.stats.runs > 0) out.push(next(`sus${level}`, SUSPICION[level]));
  saveProfile();
  return out;
}

const mem = (id: string): RivalMemory => profile.rivals[id] ?? { met: 0, end: '', tale: 0 };
/** Чем встречает: помнит, кто взял верх в прошлый раз. */
export const rivalGreet = (id: string): string => { const m = mem(id); return RIVALS[id][m.end || 'greet']; };
/** Кто встречает героя: тот, кто помнит прошлую игру, из них - самый старый знакомый; место за столом с 1. */
export function rivalHost(ids: readonly string[]): number {
  let at = 0;
  ids.forEach((id, i) => { const a = mem(id), b = mem(ids[at]); if ((a.end ? 1e6 : 0) + a.met > (b.end ? 1e6 : 0) + b.met) at = i; });
  return at + 1;
}
/** Меньше этой доли своих фишек - не победа и не проигрыш, запоминать нечего. */
const NOTABLE = 0.2;
/**
 * Вечер кончен. Каждый запомнил только то, что было: герой взял верх, если он в плюсе, а этот игрок заметно потратился, и наоборот.
 * net - итог героя, gains - итог каждого в долях от его фишек на входе. Возвращает место того, кому есть что сказать (0 - некому).
 */
export function rivalsDone(ids: readonly string[], net: number, gains: readonly number[]): number {
  let say = 0, top = 0;
  ids.forEach((id, i) => {
    const m = mem(id), g = gains[i], end = net > 0 && g <= -NOTABLE ? 'won' : net < 0 && g >= NOTABLE ? 'lost' : '';
    profile.rivals[id] = { ...m, met: m.met + 1, end };
    if (end && Math.abs(g) > top) { top = Math.abs(g); say = i + 1; }
  });
  saveProfile();
  return say;
}
/** Слова к самому ходу: только когда ход такой и есть, и не чаще раза из трех. */
export function actLine(id: string, kind: string, rnd: () => number = Math.random): string {
  const line = RIVALS[id]?.acts[kind as 'fold'];
  return line && rnd() < 0.35 ? line : '';
}

/** tale - чья глава истории: засчитать ее, когда договорит (taleTold). */
export interface Said { seat: number; line: string; tale?: string }
/** Глава дослушана: в следующую встречу пойдет дальше. */
export function taleTold(id: string): void {
  const m = mem(id);
  profile.rivals[id] = { ...m, tale: m.tale + 1 };
  saveProfile();
}
/** Разговор в начале раздачи hand (с 1). seats - кто еще за столом: место и id. Пусто - играют молча. */
export function tableTalk(hand: number, seats: readonly { seat: number; id: string }[], rnd: () => number = Math.random): Said[] {
  if (!seats.length) return [];
  // вторая раздача - своя история у кого-то из шестерых: у того, кто рассказал меньше
  if (hand === 2) {
    const t = seats.filter((s) => TALES[s.id] && mem(s.id).tale < TALES[s.id].length && !(AFTER[`${s.id}:${mem(s.id).tale}`] ?? []).some(([id, n]) => mem(id).tale < n)).sort((a, b) => mem(a.id).tale - mem(b.id).tale)[0];
    if (t) {
      const lines = TALES[t.id][mem(t.id).tale];
      return lines.map((line, i) => (i === lines.length - 1 ? { seat: t.seat, line, tale: t.id } : { seat: t.seat, line }));
    }
  }
  if (hand % 2) return [];
  if (seats.length > 1 && hand % 4 === 0) {
    const i = Math.floor(rnd() * seats.length), a = seats[i], b = seats[(i + 1 + Math.floor(rnd() * (seats.length - 1))) % seats.length];
    const names = { a: RIVALS[a.id].call, b: RIVALS[b.id].call };
    const d = DUO[(profile.heard.duo = (profile.heard.duo ?? 0) + 1) % DUO.length];
    const say = (t: string): string => { const l = fmt(t, names); return l[0].toUpperCase() + l.slice(1); };
    return [{ seat: a.seat, line: say(d[0]) }, { seat: b.seat, line: say(d[1]) }];
  }
  const s = seats[Math.floor(rnd() * seats.length)];
  return [{ seat: s.seat, line: next(`chat:${s.id}`, RIVALS[s.id].chat) }];
}
