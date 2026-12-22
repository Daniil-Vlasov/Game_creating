// Техасский холдем без лимита (NLHE), v0.7 — чистое ядро без Phaser.
// Спецификация: docs/design/holdem-v0.7.md. Данные: src/data/poker.json → holdem, deck, hands.
// Все суммы — в фишках; ставки и рейзы — «до» (итог вложенного в круге).
import pokerJson from '../data/poker.json';

// ---------- типы ----------
export type Rng = () => number;
export type Suit = 'fire' | 'air' | 'earth' | 'water';
export interface HCard { rank: number; suit: Suit }
export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'done';
export type PosName = 'BTN' | 'SB' | 'BB' | 'UTG';
export type ActionKind = 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin';
export interface HAction { kind: ActionKind; to?: number }

export interface HStyle {
  name: string; open: number; limp: number; call1: number; raise1: number; call2: number; raise2: number;
  steal: number; bluff3: number; openBB: number; reraiseMult: number; shortBB: number; shortShove: number;
  valueAt: number; raiseAt: number; callMargin: number; allInMargin: number; bluff: number; cbet: number;
  bluffRaise: number; betSize: number; raiseSize: number; sizeJitter: number; respect: number; tell: number;
}
export interface HTable {
  title: string; chipsPerGold: number; sb: number; bb: number; minBuyIn: number; maxBuyIn: number;
  maxHands: number;
  /** v0.9.1: места соперников по часовой от героя — только стек; кто сидит, решает раскладка забега (dealTableOpponents). Первое место — хозяин стола. */
  seats: { stack: number }[];
}
export interface HOpponent { name: string; portrait: string; style: string; trophy?: string }

export interface HPlayer {
  seat: number;
  inHand: boolean;        // сидит и имел фишки в начале раздачи
  stack: number;
  street: number;         // вложено в этом круге
  total: number;          // вложено за раздачу
  folded: boolean;
  allIn: boolean;
  acted: boolean;
  levelAtAct: number | null;
  hole: HCard[];
}
export interface HPot { amount: number; eligible: number[]; winners: number[]; refund: boolean }
export interface HLegal {
  fold: boolean; check: boolean; call: number; canBet: boolean; canRaise: boolean;
  minBetOrRaiseTo: number; maxTo: number; toCall: number;
}
export type HEvent =
  | { t: 'blind'; seat: number; amount: number; allIn: boolean }
  | { t: 'action'; seat: number; kind: ActionKind; to: number; allIn: boolean }
  | { t: 'collect' }
  | { t: 'street'; street: Street; cards: HCard[] }
  | { t: 'showdown'; order: number[] }
  | { t: 'award'; pot: number; amount: number; winners: number[]; refund: boolean };

export interface HandState {
  n: number; sb: number; bb: number;
  button: number; sbSeat: number; bbSeat: number;
  players: HPlayer[];
  board: HCard[];          // все 5 карт (заранее), видно boardShown
  boardShown: number;
  street: Street;
  currentBet: number;
  lastFullRaise: number;
  toAct: number;           // −1 — никто
  raisesPreflop: number;
  limpers: number;
  preflopAggressor: number;
  lastAggressor: number;   // в текущем круге, −1 — не было
  showdown: boolean;
  revealOrder: number[];
  pots: HPot[];
  events: HEvent[];
}

// ---------- данные ----------
interface HoldemData {
  brawl: { at: number; chance: number; step: number; max: number; win: number; hp: number; profit: number };
  rules: { burn: boolean; minBetBB: number; profitMult?: number };
  tables: Record<string, HTable>;
  opponents: Record<string, HOpponent>;
  preflop: {
    high: Record<string, number>; pairMult: number; pairMin: number; suited: number; gap: number[];
    connect: number; connectMaxRank: number; posAdj: Record<string, number>; playersAdj: Record<string, number>;
    commitFrac: number;
  };
  postflop: { samples: number; rejectTries: number; rangeBase: number; rangePressure: number; shoveAt: number; sprShove: number };
  styles: Record<string, HStyle>;
  hero: { presets: (string | number)[]; stepBB: number };
  timing: Record<string, number>;
}
export const HOLDEM = (pokerJson as unknown as { holdem: HoldemData }).holdem;
const SUITS = (pokerJson as unknown as { deck: { suits: Suit[] } }).deck.suits;
const RANKS = (pokerJson as unknown as { deck: { ranks: number[] } }).deck.ranks;
export const HAND_NAMES = (pokerJson as unknown as { hands: { list: { cat: number; name: string }[]; royalName?: string } }).hands;

// ---------- RNG и колода ----------
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function newDeck(): HCard[] {
  const d: HCard[] = [];
  for (const suit of SUITS) for (const rank of RANKS) d.push({ rank, suit });
  return d;
}
export function shuffle<T>(arr: T[], rnd: Rng): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const RANK_CH = '23456789TJQKA';
const SUIT_CH: Record<string, Suit> = { f: 'fire', a: 'air', e: 'earth', w: 'water' };
/** «AfKa» → карты (тесты, отладка). */
export function parseCards(s: string): HCard[] {
  const out: HCard[] = [];
  for (let i = 0; i + 1 < s.length; i += 2) {
    const r = RANK_CH.indexOf(s[i]) + 2;
    const suit = SUIT_CH[s[i + 1]];
    if (r < 2 || !suit) throw new Error(`bad card ${s.slice(i, i + 2)}`);
    out.push({ rank: r, suit });
  }
  return out;
}

// ---------- оценка руки ----------
export interface HandValue { cat: number; ranks: number[]; score: number }
const B = 15;
function scoreOf(cat: number, ranks: number[]): number {
  let s = cat;
  for (let i = 0; i < 5; i++) s = s * B + (ranks[i] ?? 0);
  return s;
}
export function evaluate5(c: HCard[]): HandValue {
  const counts = new Map<number, number>();
  for (const x of c) counts.set(x.rank, (counts.get(x.rank) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const flush = c.every((x) => x.suit === c[0].suit);
  let straightHigh = 0;
  if (groups.length === 5) {
    const rs = groups.map((g) => g[0]); // убывание
    if (rs[0] - rs[4] === 4) straightHigh = rs[0];
    else if (rs[0] === 14 && rs[1] === 5 && rs[4] === 2) straightHigh = 5; // колесо
  }
  let cat: number; let ranks: number[];
  if (straightHigh && flush) { cat = 8; ranks = [straightHigh]; }
  else if (groups[0][1] === 4) { cat = 7; ranks = [groups[0][0], groups[1][0]]; }
  else if (groups[0][1] === 3 && groups[1][1] === 2) { cat = 6; ranks = [groups[0][0], groups[1][0]]; }
  else if (flush) { cat = 5; ranks = groups.map((g) => g[0]); }
  else if (straightHigh) { cat = 4; ranks = [straightHigh]; }
  else if (groups[0][1] === 3) { cat = 3; ranks = groups.map((g) => g[0]); }
  else if (groups[0][1] === 2 && groups[1][1] === 2) { cat = 2; ranks = groups.map((g) => g[0]); }
  else if (groups[0][1] === 2) { cat = 1; ranks = groups.map((g) => g[0]); }
  else { cat = 0; ranks = groups.map((g) => g[0]); }
  return { cat, ranks, score: scoreOf(cat, ranks) };
}
/** Лучшая пятёрка из 5–7 карт. */
export function best7(cards: HCard[]): HandValue {
  const n = cards.length;
  if (n <= 5) return evaluate5(cards);
  let best: HandValue | null = null;
  const five: HCard[] = new Array(5);
  const rec = (start: number, k: number): void => {
    if (k === 5) { const v = evaluate5(five); if (!best || v.score > best.score) best = v; return; }
    for (let i = start; i <= n - (5 - k); i++) { five[k] = cards[i]; rec(i + 1, k + 1); }
  };
  rec(0, 0);
  return best!;
}
/** Пятёрка карт из 5–7, дающая лучшую руку (подсветка на вскрытии). */
export function bestFive(cards: HCard[]): HCard[] {
  const target = best7(cards).score;
  const n = cards.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++)
    for (let d = c + 1; d < n; d++) for (let e = d + 1; e < n; e++) {
      const five = [cards[a], cards[b], cards[c], cards[d], cards[e]];
      if (evaluate5(five).score === target) return five;
    }
  return cards.slice(0, 5);
}
const RANK_LABELS = (pokerJson as unknown as { deck: { rankLabels: Record<string, string> } }).deck.rankLabels;
export const rankLabel = (r: number): string => RANK_LABELS[String(r)] ?? String(r);
export function handName(v: HandValue): string {
  if (v.cat === 8 && v.ranks[0] === 14 && HAND_NAMES.royalName) return HAND_NAMES.royalName;
  return HAND_NAMES.list.find((h) => h.cat === v.cat)?.name ?? '';
}

// ---------- балл Чена ----------
export function chen(hole: HCard[]): number {
  const P = HOLDEM.preflop;
  const [x, y] = hole[0].rank >= hole[1].rank ? [hole[0], hole[1]] : [hole[1], hole[0]];
  const hv = (r: number) => P.high[String(r)] ?? r / 2;
  let s = hv(x.rank);
  if (x.rank === y.rank) return Math.ceil(Math.max(P.pairMin, s * P.pairMult));
  if (x.suit === y.suit) s += P.suited;
  const gap = x.rank - y.rank - 1;
  s += P.gap[Math.min(gap, P.gap.length - 1)];
  if (gap <= 1 && x.rank <= P.connectMaxRank) s += P.connect;
  return Math.ceil(s);
}

// ---------- позиции и баттон ----------
function nextActive(active: number[], seats: number, from: number, dir = 1): number {
  for (let k = 1; k <= seats; k++) {
    const s = (((from + dir * k) % seats) + seats) % seats;
    if (active.includes(s)) return s;
  }
  return -1;
}
export interface Positions { button: number; sb: number; bb: number; preflop: number[]; postflop: number[] }
function orderFrom(active: number[], seats: number, start: number): number[] {
  const out: number[] = [];
  let s = start;
  for (let k = 0; k < active.length; k++) { out.push(s); s = nextActive(active, seats, s); }
  return out;
}
function withOrders(active: number[], seats: number, button: number, sb: number, bb: number): Positions {
  return {
    button, sb, bb,
    preflop: orderFrom(active, seats, nextActive(active, seats, bb)),
    postflop: orderFrom(active, seats, nextActive(active, seats, button)),
  };
}
/** Первая раздача: баттон из розыгрыша, блайнды — следующие активные (хедз-ап: МБ = баттон). */
export function firstPositions(seats: number, active: number[], button: number): Positions {
  const sb = active.length === 2 ? button : nextActive(active, seats, button);
  return withOrders(active, seats, button, sb, nextActive(active, seats, sb));
}
/** «ББ всегда идёт вперёд» (2.4). */
export function nextPositions(seats: number, active: number[], prevBB: number): Positions {
  const bb = nextActive(active, seats, prevBB);
  let sb: number; let button: number;
  if (active.length === 2) { sb = button = nextActive(active, seats, bb); }
  else { sb = nextActive(active, seats, bb, -1); button = nextActive(active, seats, sb, -1); }
  return withOrders(active, seats, button, sb, bb);
}
/** Розыгрыш первого баттона по старшей карте; ничья — масть раньше в deck.suits старше. */
export function drawButton(active: number[], rnd: Rng): { button: number; cards: Record<number, HCard> } {
  const deck = shuffle(newDeck(), rnd);
  const cards: Record<number, HCard> = {};
  let best = -1; let bestKey = -1;
  active.forEach((s, i) => {
    const c = deck[i]; cards[s] = c;
    const key = c.rank * 4 + (3 - SUITS.indexOf(c.suit));
    if (key > bestKey) { bestKey = key; best = s; }
  });
  return { button: best, cards };
}
export function positionName(h: HandState, seat: number): PosName | null {
  if (seat === h.button) return 'BTN';
  if (seat === h.sbSeat) return 'SB';
  if (seat === h.bbSeat) return 'BB';
  return h.players[seat].inHand ? 'UTG' : null;
}

// ---------- раздача ----------
export interface HandConfig {
  stacks: number[];            // по местам; 0 — места нет в раздаче
  button: number;
  sbSeat?: number; bbSeat?: number;
  sb?: number; bb?: number;
  holes?: HCard[][];           // явная сдача (тесты)
  board?: HCard[];
  rnd?: Rng;
}

export function createHand(cfg: HandConfig): HandState {
  const n = cfg.stacks.length;
  const sb = cfg.sb ?? 1; const bb = cfg.bb ?? 2;
  const active = cfg.stacks.map((s, i) => (s > 0 ? i : -1)).filter((i) => i >= 0);
  const pos = firstPositions(n, active, cfg.button);
  const sbSeat = cfg.sbSeat ?? pos.sb; const bbSeat = cfg.bbSeat ?? pos.bb;
  const players: HPlayer[] = cfg.stacks.map((stack, seat) => ({
    seat, inHand: stack > 0, stack, street: 0, total: 0, folded: stack <= 0, allIn: false,
    acted: false, levelAtAct: null, hole: [],
  }));
  let board: HCard[] = [];
  if (cfg.holes && cfg.board) {
    cfg.holes.forEach((h, i) => { if (players[i]) players[i].hole = h; });
    board = cfg.board.slice(0, 5);
  } else {
    const deck = shuffle(newDeck(), cfg.rnd ?? Math.random);
    let k = 0;
    const order = orderFrom(active, n, sbSeat);
    for (let r = 0; r < 2; r++) for (const s of order) players[s].hole.push(deck[k++]);
    const burn = HOLDEM.rules.burn ? 1 : 0;
    k += burn; board.push(deck[k++], deck[k++], deck[k++]);
    k += burn; board.push(deck[k++]);
    k += burn; board.push(deck[k++]);
  }
  const h: HandState = {
    n, sb, bb, button: cfg.button, sbSeat, bbSeat, players, board, boardShown: 0, street: 'preflop',
    currentBet: 0, lastFullRaise: bb, toAct: -1, raisesPreflop: 0, limpers: 0, preflopAggressor: -1,
    lastAggressor: -1, showdown: false, revealOrder: [], pots: [], events: [],
  };
  postBlind(h, sbSeat, sb);
  postBlind(h, bbSeat, bb);
  h.currentBet = bb; // номинал, даже если ББ короткий (3.2)
  h.lastFullRaise = bb;
  h.toAct = findNext(h, bbSeat);
  if (h.toAct < 0) advance(h);
  return h;
}

function postBlind(h: HandState, seat: number, amount: number): void {
  const p = h.players[seat];
  const a = Math.min(amount, p.stack);
  put(p, a);
  h.events.push({ t: 'blind', seat, amount: a, allIn: p.allIn });
}
function put(p: HPlayer, a: number): void {
  p.stack -= a; p.street += a; p.total += a;
  if (p.stack === 0) p.allIn = true;
}
const live = (h: HandState) => h.players.filter((p) => p.inHand && !p.folded);
const canAct = (p: HPlayer) => p.inHand && !p.folded && !p.allIn;

function needsAct(h: HandState, p: HPlayer): boolean {
  if (!canAct(p)) return false;
  if (p.street < h.currentBet) return true;
  if (p.acted) return false;
  // единственный, кто может ходить, и ставку уже уравнял — торговаться не с кем
  return h.players.filter(canAct).length >= 2;
}
function findNext(h: HandState, from: number): number {
  for (let k = 1; k <= h.n; k++) {
    const s = (from + k) % h.n;
    if (needsAct(h, h.players[s])) return s;
  }
  return -1;
}

export function toCallOf(h: HandState, seat: number): number {
  return Math.max(0, h.currentBet - h.players[seat].street);
}
export function canRaiseOf(h: HandState, seat: number): boolean {
  const p = h.players[seat];
  if (h.currentBet === 0) return false;
  if (p.stack <= toCallOf(h, seat)) return false;
  if (p.levelAtAct !== null && h.currentBet - p.levelAtAct < h.lastFullRaise) return false;
  return h.players.some((q) => q.seat !== seat && q.inHand && !q.folded && q.stack > 0);
}
export function potTotal(h: HandState): number {
  return h.players.reduce((s, p) => s + p.total, 0);
}
export function legal(h: HandState, seat = h.toAct): HLegal {
  const p = h.players[seat];
  const toCall = toCallOf(h, seat);
  const all = p.street + p.stack;
  const canBet = h.currentBet === 0 && p.stack > 0 &&
    h.players.some((q) => q.seat !== seat && q.inHand && !q.folded && q.stack > 0);
  const canRaise = canRaiseOf(h, seat);
  const minTo = h.currentBet === 0 ? Math.min(h.bb * HOLDEM.rules.minBetBB, all) : Math.min(h.currentBet + h.lastFullRaise, all);
  return {
    fold: true, check: toCall === 0, call: Math.min(toCall, p.stack), canBet, canRaise,
    minBetOrRaiseTo: minTo, maxTo: all, toCall,
  };
}

/** Применить действие игрока на ходу. Возвращает null или текст ошибки (действие не применено). */
export function act(h: HandState, seat: number, a: HAction): string | null {
  if (h.street === 'done') return 'hand over';
  if (seat !== h.toAct) return `not your turn (to act: ${h.toAct})`;
  const p = h.players[seat];
  const toCall = toCallOf(h, seat);
  const all = p.street + p.stack;
  let kind = a.kind;
  let to = a.to ?? 0;
  if (kind === 'allin') {
    if (all <= h.currentBet) kind = 'call';
    else { kind = h.currentBet === 0 ? 'bet' : 'raise'; to = all; }
  }
  switch (kind) {
    case 'fold':
      p.folded = true;
      break;
    case 'check':
      if (toCall > 0) return 'cannot check facing a bet';
      break;
    case 'call':
      if (toCall === 0) return 'nothing to call';
      put(p, Math.min(toCall, p.stack));
      break;
    case 'bet':
    case 'raise': {
      if (kind === 'bet' && h.currentBet !== 0) return 'bet only when no bet';
      if (kind === 'raise' && h.currentBet === 0) return 'raise without bet';
      if (!Number.isInteger(to)) return 'amount must be integer';
      if (to > all) return 'not enough chips';
      if (to <= h.currentBet) return 'too small';
      if (kind === 'bet') {
        const canBet = h.players.some((q) => q.seat !== seat && q.inHand && !q.folded && q.stack > 0);
        if (!canBet) return 'nobody to bet against';
        if (to < h.bb * HOLDEM.rules.minBetBB && to !== all) return 'bet below min';
      } else {
        if (!canRaiseOf(h, seat)) return 'raise not allowed';
        if (to < h.currentBet + h.lastFullRaise && to !== all) return 'raise below min';
      }
      const inc = to - h.currentBet;
      if (inc >= h.lastFullRaise) h.lastFullRaise = inc;
      h.currentBet = to;
      put(p, to - p.street);
      for (const q of h.players) if (q !== p && canAct(q)) q.acted = false;
      h.lastAggressor = seat;
      if (h.street === 'preflop') { h.raisesPreflop++; h.preflopAggressor = seat; }
      break;
    }
  }
  if (kind === 'call' && h.street === 'preflop' && h.raisesPreflop === 0 && seat !== h.sbSeat) h.limpers++;
  p.acted = true;
  p.levelAtAct = h.currentBet;
  h.events.push({ t: 'action', seat, kind, to: p.street, allIn: p.allIn });
  if (live(h).length === 1) { finish(h); return null; }
  h.toAct = findNext(h, seat);
  if (h.toAct < 0) advance(h);
  return null;
}

function advance(h: HandState): void {
  for (;;) {
    h.events.push({ t: 'collect' });
    for (const p of h.players) { p.street = 0; p.acted = false; p.levelAtAct = null; }
    h.currentBet = 0; h.lastFullRaise = h.bb; h.lastAggressor = -1;
    if (h.street === 'river') { finish(h); return; }
    const next: Street = h.street === 'preflop' ? 'flop' : h.street === 'flop' ? 'turn' : 'river';
    const from = h.boardShown;
    h.boardShown = next === 'flop' ? 3 : next === 'turn' ? 4 : 5;
    h.street = next;
    h.events.push({ t: 'street', street: next, cards: h.board.slice(from, h.boardShown) });
    h.toAct = findNext(h, h.button);
    if (h.toAct >= 0) return;
  }
}

/** Банки по уровням вложений (5.1). */
export function buildPots(h: HandState): HPot[] {
  const lv = live(h);
  if (lv.length === 1) return [{ amount: potTotal(h), eligible: [lv[0].seat], winners: [], refund: false }];
  const levels = [...new Set(lv.map((p) => p.total))].sort((a, b) => a - b);
  const pots: HPot[] = [];
  let prev = 0;
  for (const L of levels) {
    let amount = 0;
    for (const p of h.players) amount += Math.min(p.total, L) - Math.min(p.total, prev);
    const eligible = lv.filter((p) => p.total >= L).map((p) => p.seat);
    const own = eligible.length === 1 && h.players.every((p) => p.seat === eligible[0] || Math.min(p.total, L) - Math.min(p.total, prev) === 0);
    pots.push({ amount, eligible, winners: [], refund: own });
    prev = L;
  }
  // страховка: вложенное сверх уровней живых (не должно случаться) — в последний банк
  const rest = potTotal(h) - pots.reduce((s, x) => s + x.amount, 0);
  if (rest > 0) pots[pots.length - 1].amount += rest;
  return pots;
}

function leftOfButtonOrder(h: HandState, seats: number[]): number[] {
  const out: number[] = [];
  for (let k = 1; k <= h.n; k++) { const s = (h.button + k) % h.n; if (seats.includes(s)) out.push(s); }
  return out;
}

function finish(h: HandState): void {
  h.toAct = -1;
  for (const p of h.players) p.street = 0;
  const lv = live(h);
  h.pots = buildPots(h);
  if (lv.length >= 2) {
    h.showdown = true;
    h.boardShown = 5;
    // порядок открытия: последний агрессор финального круга, иначе первый слева от баттона
    const seats = leftOfButtonOrder(h, lv.map((p) => p.seat));
    const first = h.lastAggressor >= 0 && seats.includes(h.lastAggressor) ? h.lastAggressor : seats[0];
    const i = seats.indexOf(first);
    h.revealOrder = [...seats.slice(i), ...seats.slice(0, i)];
    h.events.push({ t: 'showdown', order: h.revealOrder });
  }
  const values = new Map<number, number>();
  for (const p of lv) if (lv.length >= 2) values.set(p.seat, best7([...p.hole, ...h.board]).score);
  // раздел с последнего побочного к основному
  for (let pi = h.pots.length - 1; pi >= 0; pi--) {
    const pot = h.pots[pi];
    let winners: number[];
    if (pot.eligible.length === 1) winners = pot.eligible;
    else {
      const best = Math.max(...pot.eligible.map((s) => values.get(s)!));
      winners = leftOfButtonOrder(h, pot.eligible.filter((s) => values.get(s) === best));
    }
    pot.winners = winners;
    const share = Math.floor(pot.amount / winners.length);
    let odd = pot.amount - share * winners.length;
    for (const w of winners) { h.players[w].stack += share + (odd > 0 ? 1 : 0); if (odd > 0) odd--; }
    h.events.push({ t: 'award', pot: pi, amount: pot.amount, winners, refund: pot.refund });
  }
  for (const p of h.players) p.allIn = p.allIn && p.stack === 0;
  h.street = 'done';
}

export function handValueOf(h: HandState, seat: number): HandValue {
  return best7([...h.players[seat].hole, ...h.board.slice(0, Math.max(3, h.boardShown))]);
}

// ---------- визит (стол) ----------
export interface CashIn { canSit: boolean; buyInGold: number; chips: number; stackBB: number; goldLeft: number }
export function buyIn(tableId: string, gold: number): CashIn {
  const t = HOLDEM.tables[tableId];
  if (gold < t.minBuyIn) return { canSit: false, buyInGold: 0, chips: 0, stackBB: 0, goldLeft: gold };
  const g = Math.min(gold, t.maxBuyIn);
  const chips = g * t.chipsPerGold;
  return { canSit: true, buyInGold: g, chips, stackBB: chips / t.bb, goldLeft: gold - g };
}
export interface CashOut { gold: number; base: number; profit: number; tip: number }
/** v0.8: выплата = бай-ин + profitMult × чистый выигрыш; при проигрыше — остаток ×1 (economy-v0.8.md §2.1). */
export function cashOut(tableId: string, chips: number, buyInGold: number): CashOut {
  const t = HOLDEM.tables[tableId];
  const mult = HOLDEM.rules.profitMult ?? 1;
  const base = Math.floor(chips / t.chipsPerGold);
  const profit = Math.max(0, base - buyInGold);
  const gold = profit > 0 ? buyInGold + Math.floor(mult * profit) : base;
  return { gold, base, profit, tip: chips - base * t.chipsPerGold };
}
/**
 * Трофеи v0.9.1 (П91-1, решение владельца В3 «выбил сам — пак твой»): тип пака каждого соперника из v.trophies —
 * только тех, кого выбил герой (см. knockouts/endHand), по порядку выбывания.
 */
export function visitTrophies(v: Visit): string[] {
  return v.trophies.map((id) => HOLDEM.opponents[id]?.trophy).filter((t): t is string => !!t);
}

/** Id 20 соперников пула (poker.json → holdem.opponents, без служебных ключей). */
export function opponentPool(): string[] {
  return Object.keys(HOLDEM.opponents).filter((k) => !k.startsWith('_'));
}
/** Id столов (poker.json → holdem.tables, без служебных ключей), в порядке файла. */
export function tableIds(): string[] {
  return Object.keys(HOLDEM.tables).filter((k) => !k.startsWith('_'));
}
/**
 * Р-6: раскладка соперников забега — места всех столов заполняются случайно из пула без повторов
 * (столов-мест меньше, чем соперников в пуле). Результат: стол → id соперников по местам 1..n.
 */
export function dealTableOpponents(rnd: Rng): Record<string, string[]> {
  const pool = shuffle(opponentPool(), rnd);
  const out: Record<string, string[]> = {};
  let k = 0;
  for (const id of tableIds()) {
    out[id] = HOLDEM.tables[id].seats.map(() => pool[k++ % pool.length]);
  }
  return out;
}

/**
 * П91-1: кто выбит в законченной раздаче и кем. Выбывший — место, которое начало раздачу с фишками и закончило с нулём.
 * Для него берётся один банк — старший из тех, где он участвовал (туда ушли его последние фишки), и его победители
 * (событие award). При делёже победителей несколько.
 */
export function knockouts(h: HandState, before: number[]): { seat: number; pot: number; by: number[] }[] {
  const out: { seat: number; pot: number; by: number[] }[] = [];
  if (h.street !== 'done') return out;
  const awards = new Map<number, number[]>();
  for (const e of h.events) if (e.t === 'award') awards.set(e.pot, e.winners);
  h.players.forEach((p, seat) => {
    if (!(before[seat] > 0) || p.stack !== 0) return;
    let pot = -1;
    h.pots.forEach((x, i) => { if (x.eligible.includes(seat)) pot = i; });
    out.push({ seat, pot, by: pot >= 0 ? (awards.get(pot) ?? []) : [] });
  });
  return out;
}

export type VisitEnd = 'busted' | 'empty' | 'closed' | null;
export interface Visit {
  tableId: string; table: HTable;
  /** v0.9.1: id соперника на месте i+1 (раскладка забега). */
  opps: string[];
  stacks: number[];          // место 0 — герой, далее seats по часовой
  styles: string[];          // '' у героя
  /** П91-1: id соперников, которых выбил герой за визит (без дублей); остаются, даже если герой потом вылетел. */
  trophies: string[];
  handsPlayed: number;
  prevBB: number;            // −1 до первой раздачи
  button: number;
  hand: HandState | null;
  ended: VisitEnd;
  /** Сколько раздач подряд кто-то из оставшихся сидит почти без фишек после выбитого гостя (драка). */
  rage: number;
}
/**
 * opps — соперники по местам (из раскладки забега GameState.tableOpponents); без него — случайные из пула без повторов
 * (тесты и симуляция).
 */
export function createVisit(tableId: string, heroChips: number, rnd: Rng, opps?: string[]): Visit {
  const table = HOLDEM.tables[tableId];
  const ids = opps && opps.length === table.seats.length
    ? opps.slice()
    : shuffle(opponentPool(), rnd).slice(0, table.seats.length);
  const stacks = [heroChips, ...table.seats.map((s) => s.stack)];
  const styles = ['', ...ids.map((id) => HOLDEM.opponents[id].style)];
  const active = stacks.map((_, i) => i);
  return {
    tableId, table, opps: ids, stacks, styles, trophies: [], handsPlayed: 0, prevBB: -1,
    button: drawButton(active, rnd).button, hand: null, ended: null, rage: 0,
  };
}
export function startHand(v: Visit, rnd: Rng): HandState {
  const n = v.stacks.length;
  const active = v.stacks.map((s, i) => (s > 0 ? i : -1)).filter((i) => i >= 0);
  const pos = v.prevBB < 0 ? firstPositions(n, active, v.button) : nextPositions(n, active, v.prevBB);
  v.button = pos.button;
  v.hand = createHand({ stacks: v.stacks.slice(), button: pos.button, sbSeat: pos.sb, bbSeat: pos.bb, sb: v.table.sb, bb: v.table.bb, rnd });
  return v.hand;
}
/** После раздачи: перенос стеков, трофеи «выбил сам» (П91-1), проверка конца визита (1.3). */
export function endHand(v: Visit): VisitEnd {
  const h = v.hand!;
  const before = v.stacks.reduce((a, b) => a + b, 0);
  for (const k of knockouts(h, v.stacks)) {
    const id = v.opps[k.seat - 1];
    if (k.seat > 0 && id && k.by.includes(0) && !v.trophies.includes(id)) v.trophies.push(id);
  }
  v.stacks = h.players.map((p) => p.stack);
  if (v.stacks.reduce((a, b) => a + b, 0) !== before) throw new Error('holdem: chip sum changed');
  v.prevBB = h.bbSeat;
  v.handsPlayed++;
  if (v.stacks[0] === 0) v.ended = 'busted';
  else if (v.stacks.slice(1).every((s) => s === 0)) v.ended = 'empty';
  else if (v.handsPlayed >= v.table.maxHands) v.ended = 'closed';
  return v.ended;
}

// ---------- драка за столом ----------
/** Кто готов полезть в драку: герой уже выбил гостя, а этот проиграл почти все. −1 — никто. */
export function angrySeat(v: Visit): number {
  if (v.ended || !v.trophies.length) return -1;
  let seat = -1, low = HOLDEM.brawl.at;
  v.table.seats.forEach((s, i) => {
    const part = v.stacks[i + 1] / s.stack;
    if (part > 0 && part <= low) { low = part; seat = i + 1; }
  });
  return seat;
}
export const brawlChance = (rage: number): number => (rage > 0 ? Math.min(HOLDEM.brawl.max, HOLDEM.brawl.chance + HOLDEM.brawl.step * (rage - 1)) : 0);
/** После раздачи (за endHand): место того, кто бросился в драку, или −1. Шанс растет с каждой раздачей. */
export function rollBrawl(v: Visit, rnd: Rng): number {
  const seat = angrySeat(v);
  v.rage = seat < 0 ? 0 : v.rage + 1;
  return seat >= 0 && rnd() * 100 < brawlChance(v.rage) ? seat : -1;
}
export interface BrawlResult { win: boolean; hp: number; gold: number }
/** Чем кончилась драка: hp и gold — сколько герой теряет. */
export function brawlResult(die: number, payout: number, buyInGold: number, hp: number, maxHp: number): BrawlResult {
  const B = HOLDEM.brawl;
  if (die >= B.win) return { win: true, hp: 0, gold: 0 };
  return { win: false, hp: Math.max(0, Math.min(hp - 1, Math.round(maxHp * B.hp))), gold: Math.round(Math.max(0, payout - buyInGold) * B.profit) };
}

// ---------- ИИ ----------
export interface AiDecision { action: HAction; tell: boolean }

function allInFace(h: HandState, seat: number): boolean {
  const p = h.players[seat];
  if (toCallOf(h, seat) >= p.stack) return true;
  return h.lastAggressor >= 0 && h.players[h.lastAggressor].allIn;
}

/** Решение ИИ для игрока на ходу. Видит только свои карты и открытый борд. */
export function aiDecide(h: HandState, seat: number, styleId: string, rnd: Rng): AiDecision {
  const st = HOLDEM.styles[styleId];
  const p = h.players[seat];
  const lg = legal(h, seat);
  const all = p.street + p.stack;
  const raiseOr = (to: number, tell = false): AiDecision => {
    if (!(lg.canRaise || lg.canBet)) return { action: lg.toCall > 0 ? { kind: 'call' } : { kind: 'check' }, tell: false };
    let x = Math.max(lg.minBetOrRaiseTo, Math.round(to));
    const pot = potTotal(h);
    if (x >= all || all - x < (1 - HOLDEM.postflop.shoveAt) * all ||
        (h.street !== 'preflop' && all - x < HOLDEM.postflop.sprShove * pot)) return { action: { kind: 'allin' }, tell };
    x = Math.min(x, all);
    return { action: { kind: h.currentBet === 0 ? 'bet' : 'raise', to: x }, tell };
  };
  const passive = (): AiDecision => ({ action: lg.toCall > 0 ? { kind: 'fold' } : { kind: 'check' }, tell: false });
  const call = (): AiDecision => ({ action: lg.toCall > 0 ? { kind: 'call' } : { kind: 'check' }, tell: false });

  if (h.street === 'preflop') {
    const P = HOLDEM.preflop;
    const nLive = Math.max(2, Math.min(4, live(h).length));
    const pos = positionName(h, seat) ?? 'UTG';
    const score = chen(p.hole) + (P.posAdj[pos] ?? 0) + (P.playersAdj[String(nLive)] ?? 0);
    const big = lg.toCall >= P.commitFrac * all;
    const r = h.raisesPreflop;
    if (all <= st.shortBB * h.bb && score >= st.shortShove && r <= 1) {
      return lg.canRaise ? { action: { kind: 'allin' }, tell: false } : call();
    }
    if (r === 0) {
      const openTo = st.openBB * h.bb + h.bb * h.limpers;
      if (score >= st.open) return raiseOr(openTo);
      if ((pos === 'BTN' || pos === 'SB') && rnd() < st.steal) return raiseOr(openTo);
      if (score >= st.limp) return call();
      return passive();
    }
    if (r === 1 && !big) {
      if (score >= st.raise1 || (score >= st.open && rnd() < st.bluff3)) return raiseOr(h.currentBet * st.reraiseMult);
      if (score >= st.call1) return call();
      return passive();
    }
    if (score >= st.raise2) return lg.canRaise ? { action: { kind: 'allin' }, tell: false } : call();
    if (score >= st.call2) return call();
    return passive();
  }

  // постфлоп
  const opps = live(h).filter((q) => q.seat !== seat).length;
  const pot = potTotal(h);
  const pressure = Math.min(1, lg.toCall / Math.max(1, pot));
  const PF = HOLDEM.postflop;
  const minChen = Math.floor(st.respect * (PF.rangeBase + PF.rangePressure * pressure));
  const eq = equity(p.hole, h.board.slice(0, h.boardShown), opps, minChen, PF.samples, rnd);
  const s = Math.pow(eq, 1 / Math.max(1, opps));
  const jit = (x: number) => x * (1 + (rnd() * 2 - 1) * st.sizeJitter);
  if (lg.toCall === 0) {
    const betTo = jit(st.betSize * pot);
    if (s >= st.valueAt) return raiseOr(betTo);
    if (h.street === 'flop' && h.preflopAggressor === seat && rnd() < st.cbet) return raiseOr(betTo);
    if (rnd() < st.bluff) return raiseOr(betTo, rnd() < st.tell);
    return passive();
  }
  if (s >= st.raiseAt && lg.canRaise) return raiseOr(jit(h.currentBet + st.raiseSize * (pot + lg.toCall)));
  const potOdds = lg.toCall / (pot + lg.toCall);
  if (eq >= potOdds + (allInFace(h, seat) ? st.allInMargin : st.callMargin)) return call();
  if (h.street !== 'river' && eq >= 0.25 && lg.canRaise && rnd() < st.bluffRaise) {
    return raiseOr(jit(h.currentBet + st.raiseSize * (pot + lg.toCall)), rnd() < st.tell);
  }
  return passive();
}

/** Эквити Монте-Карло по известным ИИ картам; диапазон соперников сужен до chen ≥ minChen. */
export function equity(hole: HCard[], board: HCard[], opps: number, minChen: number, samples: number, rnd: Rng): number {
  const known = new Set([...hole, ...board].map((c) => c.rank * 4 + SUITS.indexOf(c.suit)));
  const unknown = newDeck().filter((c) => !known.has(c.rank * 4 + SUITS.indexOf(c.suit)));
  const tries = HOLDEM.postflop.rejectTries;
  let win = 0;
  for (let it = 0; it < samples; it++) {
    const pool = unknown.slice();
    let len = pool.length;
    const take = (): HCard => { const i = Math.floor(rnd() * len); const c = pool[i]; pool[i] = pool[--len]; pool[len] = c; return c; };
    const giveBack = () => { len += 2; };
    const oppHoles: HCard[][] = [];
    for (let o = 0; o < opps; o++) {
      let hc: HCard[] = [take(), take()];
      for (let t = 0; t < tries && chen(hc) < minChen; t++) { giveBack(); hc = [take(), take()]; }
      oppHoles.push(hc);
    }
    const full = board.slice();
    while (full.length < 5) full.push(take());
    const mine = best7([...hole, ...full]).score;
    let better = false; let ties = 0;
    for (const oh of oppHoles) {
      const v = best7([...oh, ...full]).score;
      if (v > mine) { better = true; break; }
      if (v === mine) ties++;
    }
    if (!better) win += 1 / (ties + 1);
  }
  return win / samples;
}
