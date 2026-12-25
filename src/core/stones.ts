import json from '../data/stones.json';
import { CURIO_SLOTS, rollCurios } from './curios';
import type { GameState } from './GameState';

/** Каменные кости (v0.13.3): ход у того, кто отстает, - перебросить часть костей с ростом ставки или сдаться. Без Phaser. */
export interface StoneFoe { id: string; name: string; nerve: number; hello: string; lines: { win: string; lose: string; roll: string; fold: string } }
export const STONES = { dice: json.dice, rerolls: json.rerolls, rounds: json.rounds, stakes: json.stakes, prizeGold: json.prizeGold };
export const STONE_FOES = json.foes as StoneFoe[];

export type Side = 0 | 1; // 0 - герой, 1 - соперник
export interface StoneGame {
  stake: number;
  /** Сколько каждый уже поставил в этой партии. */
  bet: number;
  dice: [number[], number[]];
  left: [number, number];
  wins: [number, number];
  /** Чей ход: у этого меньше очков. */
  turn: Side;
  phase: 'play' | 'round' | 'end';
  /** Кто взял последнюю партию. */
  taken?: Side;
  net: number;
  prize?: string;
  prizeGold?: number;
}

/** Цена каждой кости: число на ней, умноженное на количество таких же. */
export const worth = (d: readonly number[]): number[] => d.map((v) => v * d.filter((x) => x === v).length);
export function total(d: readonly number[]): number {
  const n = [0, 0, 0, 0, 0, 0, 0];
  let sum = 0;
  for (const v of d) n[v]++;
  for (let v = 1; v < 7; v++) sum += v * n[v] * n[v];
  return sum;
}
export const raiseOf = (g: StoneGame): number => g.stake / 2;
const roll = (rnd: () => number): number => 1 + Math.floor(rnd() * 6);

/** Кто сидит за плитой в этом забеге. */
export const stoneFoe = (st: GameState): StoneFoe => STONE_FOES[(st.runSeed >>> 3) % STONE_FOES.length];
export const canSit = (st: GameState, stake: number): boolean => st.gold >= stake * 2;

function deal(st: GameState, g: StoneGame, rnd: () => number): void {
  do g.dice = [0, 1].map(() => Array.from({ length: STONES.dice }, () => roll(rnd))) as StoneGame['dice']; while (total(g.dice[0]) === total(g.dice[1]));
  g.left = [STONES.rerolls, STONES.rerolls];
  g.bet = g.stake;
  g.phase = 'play';
  g.taken = undefined;
  g.turn = total(g.dice[0]) < total(g.dice[1]) ? 0 : 1;
  st.gold -= g.stake;
}

export function sitDown(st: GameState, stake: number, rnd: () => number = Math.random): StoneGame | null {
  if (!canSit(st, stake)) return null;
  const g: StoneGame = { stake, bet: 0, dice: [[], []], left: [0, 0], wins: [0, 0], turn: 0, phase: 'play', net: 0 };
  deal(st, g, rnd);
  st.stones = g;
  return g;
}

/** Можно ли тому, чей ход, перебросить: остались броски, у героя есть золото на рост ставки. */
export const canRoll = (st: GameState, g: StoneGame): boolean => g.phase === 'play' && g.left[g.turn] > 0 && st.gold >= raiseOf(g);

function finish(st: GameState, g: StoneGame, who: Side, rnd: () => number): void {
  g.taken = who;
  g.wins[who]++;
  g.net += who ? -g.bet : g.bet;
  if (!who) st.gold += g.bet * 2;
  g.phase = g.wins[who] >= STONES.rounds ? 'end' : 'round';
  if (g.phase === 'end' && !who) {
    st.deed('stonesWin');
    if (st.curios.length < CURIO_SLOTS) st.curios.push(g.prize = rollCurios(1, st.curios, rnd)[0]);
    else st.gold += g.prizeGold = STONES.prizeGold;
  }
}

/** Сдаться: партию берет другой. */
export function fold(st: GameState, g: StoneGame, rnd: () => number = Math.random): void {
  if (g.phase === 'play') finish(st, g, g.turn ? 0 : 1, rnd);
}

/** Перебросить кости idx. Кто догнал или обошел - передает ход; не догнал и бросков нет - проиграл. */
export function reroll(st: GameState, g: StoneGame, idx: readonly number[], rnd: () => number = Math.random): boolean {
  if (!canRoll(st, g) || !idx.length) return false;
  const me = g.turn, other: Side = me ? 0 : 1;
  st.gold -= raiseOf(g);
  g.bet += raiseOf(g);
  g.left[me]--;
  for (const i of idx) g.dice[me][i] = roll(rnd);
  if (total(g.dice[me]) >= total(g.dice[other])) {
    g.turn = other;
    if (!g.left[other]) finish(st, g, me, rnd);
  } else if (!g.left[me]) finish(st, g, other, rnd);
  return true;
}

export function nextRound(st: GameState, g: StoneGame, rnd: () => number = Math.random): boolean {
  if (g.phase !== 'round' || st.gold < g.stake) return false;
  deal(st, g, rnd);
  return true;
}

/** Лучшие кости для переброса и шанс догнать target: полный перебор всех граней. */
export function bestReroll(d: readonly number[], target: number): { idx: number[]; p: number } {
  let best = { idx: d.map((_, i) => i), p: -1 };
  for (let mask = 1; mask < 1 << d.length; mask++) {
    const idx = d.map((_, i) => i).filter((i) => mask & (1 << i)), all = 6 ** idx.length, t = [...d];
    let hit = 0;
    for (let k = 0; k < all; k++) {
      let x = k;
      for (const i of idx) { t[i] = 1 + (x % 6); x = Math.floor(x / 6); }
      if (total(t) >= target) hit++;
    }
    if (hit / all > best.p + 1e-9) best = { idx, p: hit / all };
  }
  return best;
}

/** Решение соперника: какие кости бросить или null - сдается. */
export function foeMove(st: GameState, g: StoneGame, foe: StoneFoe): number[] | null {
  if (!canRoll(st, g)) return null;
  const b = bestReroll(g.dice[1], total(g.dice[0]));
  // две попытки в запасе - шанс выше
  const p = g.left[1] > 1 ? 1 - (1 - b.p) ** 2 : b.p;
  return p < foe.nerve ? null : b.idx;
}
