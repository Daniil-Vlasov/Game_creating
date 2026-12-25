import json from '../data/tavern.json';
import { fmt } from './format';
import { dealTableOpponents, mulberry32 } from './holdem';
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
/** Свои разговоры у каждой пары: «кто начинает:кто отвечает», строки по очереди. */
export const PAIRS = json.pairs as Record<string, string[][]>;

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

/** tale - чья глава истории: засчитать ее, когда договорит (taleTold); pair - разговор пары подошел к концу (pairTold). */
export interface Said { seat: number; line: string; tale?: string; pair?: string }
/** Глава дослушана: в следующую встречу пойдет дальше. */
export function taleTold(id: string): void {
  const m = mem(id);
  profile.rivals[id] = { ...m, tale: m.tale + 1 };
  saveProfile();
}
/** Разговор пары услышан: в другой раз у них будет следующий. */
export function pairTold(key: string): void { profile.heard[`pair:${key}`] = (profile.heard[`pair:${key}`] ?? 0) + 1; saveProfile(); }
/**
 * Разговор двоих: сперва те пары за столом, у кого есть неслышанное, из них - кого слышали реже.
 * Все услышано - общие перебранки, а когда и они кончились, пары начинают сначала.
 */
function pairTalk(seats: readonly { seat: number; id: string }[], rnd: () => number, done: ReadonlySet<string>): Said[] {
  const at = (id: string): { seat: number; id: string } | undefined => seats.find((s) => s.id === id);
  const own = Object.entries(PAIRS).map(([key, talks]) => { const [a, b] = key.split(':').map(at), n = profile.heard[`pair:${key}`] ?? 0; return { key, a, b, n, talks }; })
    .filter((p) => p.a && p.b), left = own.filter((p) => !done.has(p.key)); // у пары одна часть за вечер, продолжение - в другой раз
  if (!left.length) return [];
  // сперва начатые истории, потом новые, рассказанные до конца - последними
  const rank = (p: { n: number; talks: string[][] }): number => (p.n >= p.talks.length ? 99 : p.n ? 0 : 1);
  left.sort((p, q) => rank(p) - rank(q) || p.n - q.n); const few = left.filter((p) => rank(p) === rank(left[0]) && p.n === left[0].n), p = few[Math.floor(rnd() * few.length)], shared = profile.heard.duo ?? 0;
  if (p && (p.n < p.talks.length || shared >= DUO.length)) {
    const lines = p.talks[p.n % p.talks.length];
    return lines.map((line, i) => ({ seat: (i % 2 ? p.b! : p.a!).seat, line, ...(i === lines.length - 1 ? { pair: p.key } : {}) })).filter((x) => x.line); // пустая первая строка: начинает второй
  }
  const i = Math.floor(rnd() * seats.length), a = seats[i], b = seats[(i + 1 + Math.floor(rnd() * (seats.length - 1))) % seats.length];
  const names = { a: RIVALS[a.id].call, b: RIVALS[b.id].call }, d = DUO[(profile.heard.duo = shared + 1) % DUO.length];
  const say = (t: string): string => { const l = fmt(t, names); return l[0].toUpperCase() + l.slice(1); };
  return [{ seat: a.seat, line: say(d[0]) }, { seat: b.seat, line: say(d[1]) }];
}
/**
 * Говорят трижды за вечер из десяти раздач (владелец, 0.13.38: «в два раза поменьше»): на 2-й, 5-й и 8-й.
 * Разговор в начале раздачи hand (с 1). seats - кто еще за столом: место и id. Пусто - играют молча. done - чей разговор сегодня уже был. */
export function tableTalk(hand: number, seats: readonly { seat: number; id: string }[], rnd: () => number = Math.random, done: ReadonlySet<string> = new Set()): Said[] {
  if (!seats.length) return [];
  // вторая раздача - своя история у кого-то из шестерых: у того, кто рассказал меньше
  if (hand === 2) {
    const t = seats.filter((s) => TALES[s.id] && mem(s.id).tale < TALES[s.id].length && !(AFTER[`${s.id}:${mem(s.id).tale}`] ?? []).some(([id, n]) => mem(id).tale < n)).sort((a, b) => mem(a.id).tale - mem(b.id).tale)[0];
    if (t) {
      const lines = TALES[t.id][mem(t.id).tale];
      return lines.map((line, i) => (i === lines.length - 1 ? { seat: t.seat, line, tale: t.id } : { seat: t.seat, line }));
    }
  }
  if (hand % 3 !== 2) return [];
  // двоим есть что сказать друг другу; одному - раз за вечер
  if (seats.length > 1) { const said = pairTalk(seats, rnd, done); if (said.length) return said; }
  const s = seats[Math.floor(rnd() * seats.length)];
  return [{ seat: s.seat, line: next(`chat:${s.id}`, RIVALS[s.id].chat) }];
}

/** Кто где сидит в новом забеге: из двадцати раскладов берем тот, где больше пар с начатым, но не законченным разговором. */
export function seatFriends(st: { runSeed: number; tableOpponents: Record<string, string[]> }): void {
  const open = (t: Record<string, string[]>): number => Object.entries(PAIRS).filter(([key, talks]) => { const n = profile.heard[`pair:${key}`] ?? 0, [a, b] = key.split(':'); return n > 0 && n < talks.length && Object.values(t).some((ids) => ids.includes(a) && ids.includes(b)); }).length;
  let best = st.tableOpponents, top = open(best);
  for (let i = 1; i < 20; i++) { const t = dealTableOpponents(mulberry32((st.runSeed ^ Math.imul(i, 0x9e3779b1)) >>> 0)), n = open(t); if (n > top) { best = t; top = n; } }
  st.tableOpponents = best;
}
