/** Счётчики для статистики (v0.10.4): один набор полей у забега и у всей игры. */
export type Counts = Record<string, number>;
export const bump = (c: Counts, k: string, n = 1): void => { c[k] = (c[k] ?? 0) + n; };

/** Счётчики: одни и те же у забега (GameState.tally) и у всей игры (Profile.stats). */
export interface Tally {
  /** Самый сильный удар и реакция, которой он нанесён. */
  best: number;
  bestReaction: string;
  gold: number;
  damageTaken: number;
  healed: number;
  turns: number;
  kills: Counts;
  elements: Counts;
  reactions: Counts;
  poker: { visits: number; hands: number; won: number; net: number; best: number; trophies: number };
  dice: { rolls: number; sum: number; six: number; one: number };
  camp: { rest: number; temper: number };
  /** Дела забега, за которые открываются артефакты (core/unlocks.ts). */
  deeds: Counts;
  /** Сколько побед подряд без раны (дело для unlocks.json). */
  cleanRow?: number;
  events: number;
  lantern: number;
  /** Время в забеге, мс. */
  ms: number;
}

export const newTally = (): Tally => ({
  best: 0, bestReaction: '', gold: 0, damageTaken: 0, healed: 0, turns: 0, kills: {}, elements: {}, reactions: {},
  poker: { visits: 0, hands: 0, won: 0, net: 0, best: 0, trophies: 0 }, dice: { rolls: 0, sum: 0, six: 0, one: 0 },
  camp: { rest: 0, temper: 0 }, deeds: {}, events: 0, lantern: 0, ms: 0,
});
