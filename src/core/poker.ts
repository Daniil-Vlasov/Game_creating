import { POKER } from './data';
import type { PokerAiProfile, PokerTable } from './types';

/**
 * Покер в таверне (docs/design/minigames-v0.6.md, §2): пятикарточный дро один на один, фиксированный лимит.
 * Чистая логика без Phaser: колода, оценка рук, ИИ соперника (ставки, блеф, примета, обмен), сессия визита
 * с лимитом потерь и кошелём соперника. Все числа — poker.json. Сцена только рисует состояние и вызывает act/draw/nextHand.
 */

type Rnd = () => number;

/** Карта: r — достоинство 2..14 (14 — Туз), s — масть (индекс в poker.json → deck.suits). */
export interface PCard {
  r: number;
  s: 0 | 1 | 2 | 3;
}

export interface HandValue {
  /** Категория 0..8 (poker.json → hands.list). */
  cat: number;
  /** Достоинства для сравнения: сначала группы (по размеру, затем по старшинству), потом кикеры. */
  ranks: number[];
}

export const handName = (cat: number): string => POKER.hands.list.find((h) => h.cat === cat)?.name ?? '';
export const rankLabel = (r: number): string => POKER.deck.rankLabels[String(r)] ?? String(r);

// ---------------------------------------------------------------- колода и оценка

export function newDeck(rnd: Rnd): PCard[] {
  const d: PCard[] = [];
  POKER.deck.suits.forEach((_, s) => { for (const r of POKER.deck.ranks) d.push({ r, s: s as PCard['s'] }); });
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

/** Группы одинаковых достоинств: [достоинство, число], по убыванию числа, затем достоинства. */
function groups(hand: PCard[]): [number, number][] {
  const m = new Map<number, number>();
  for (const c of hand) m.set(c.r, (m.get(c.r) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
}

/** Старшая карта стрита (5 для A-2-3-4-5) или 0. */
function straightHigh(ranks: number[]): number {
  const u = [...new Set(ranks)].sort((a, b) => b - a);
  if (u.length !== 5) return 0;
  if (u[0] - u[4] === 4) return u[0];
  if (u[0] === 14 && u[1] === 5 && u[4] === 2) return 5;
  return 0;
}

export function evaluate(hand: PCard[]): HandValue {
  const g = groups(hand);
  const flush = hand.every((c) => c.s === hand[0].s);
  const sh = straightHigh(hand.map((c) => c.r));
  const byGroups = g.map(([r]) => r);
  if (sh && flush) return { cat: 8, ranks: [sh] };
  if (g[0][1] === 4) return { cat: 7, ranks: byGroups };
  if (g[0][1] === 3 && g[1]?.[1] === 2) return { cat: 6, ranks: byGroups };
  if (flush) return { cat: 5, ranks: byGroups };
  if (sh) return { cat: 4, ranks: [sh] };
  if (g[0][1] === 3) return { cat: 3, ranks: byGroups };
  if (g[0][1] === 2 && g[1]?.[1] === 2) return { cat: 2, ranks: byGroups };
  if (g[0][1] === 2) return { cat: 1, ranks: byGroups };
  return { cat: 0, ranks: byGroups };
}

export function compare(a: HandValue, b: HandValue): -1 | 0 | 1 {
  if (a.cat !== b.cat) return a.cat > b.cat ? 1 : -1;
  for (let i = 0; i < Math.max(a.ranks.length, b.ranks.length); i++) {
    const x = a.ranks[i] ?? 0, y = b.ranks[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

// ---------------------------------------------------------------- ИИ соперника

export function profileOf(id: string): PokerAiProfile {
  return POKER.ai[id] as PokerAiProfile;
}

/** Сила руки s ∈ [0..1] (poker.json → strength): base[cat] + span[cat] × (старшее достоинство группы − 2) / 12. */
export function strength(hand: PCard[], post: boolean): number {
  const v = evaluate(hand);
  const t = post ? POKER.strength.post : POKER.strength.pre;
  return (t.base[v.cat] ?? 0) + (t.span[v.cat] ?? 0) * ((v.ranks[0] ?? 2) - 2) / 12;
}

export type ActionKind = 'check' | 'bet' | 'call' | 'raise' | 'fold';

export interface AiDecision {
  kind: ActionKind;
  bluff: boolean;
}

/** Решение соперника: без ставки — ставка / блеф / чек; против ставки — повысить / уравнять / пас. */
export function aiDecide(hand: PCard[], ctx: { post: boolean; facing: boolean; canRaise: boolean; canBet: boolean }, p: PokerAiProfile, rnd: Rnd): AiDecision {
  const s = strength(hand, ctx.post) + (ctx.post ? p.post : 0);
  if (!ctx.facing) {
    if (!ctx.canBet) return { kind: 'check', bluff: false };
    if (s >= p.betAt) return { kind: 'bet', bluff: false };
    if (rnd() < p.bluff) return { kind: 'bet', bluff: true };
    return { kind: 'check', bluff: false };
  }
  if (s >= p.raiseAt && ctx.canRaise) return { kind: 'raise', bluff: false };
  if (s >= p.callAt) return { kind: 'call', bluff: false };
  return { kind: 'fold', bluff: false };
}

/** Индексы карт, которые держит правило keep (poker.json → ai.draw). */
function keepIdx(hand: PCard[], keep: string): number[] {
  const all = hand.map((_, i) => i);
  const g = groups(hand);
  const ofRanks = (rs: number[]) => all.filter((i) => rs.includes(hand[i].r));
  switch (keep) {
    case 'all': return all;
    case 'trips': return ofRanks([g[0][0]]);
    case 'twoPair': return ofRanks([g[0][0], g[1][0]]);
    case 'pair': return ofRanks([g[0][0]]);
    case 'flush4': {
      const s = flushSuit4(hand);
      return all.filter((i) => hand[i].s === s);
    }
    case 'straight4': return straight4(hand) ?? all;
    default: return [...all].sort((a, b) => hand[b].r - hand[a].r).slice(0, 2);
  }
}

function flushSuit4(hand: PCard[]): number {
  for (let s = 0; s < 4; s++) if (hand.filter((c) => c.s === s).length === 4) return s;
  return -1;
}

/** Индексы четырёх карт подряд (Туз — и младший), если есть. */
function straight4(hand: PCard[]): number[] | null {
  for (let hi = 14; hi >= 5; hi--) {
    const need = [hi, hi - 1, hi - 2, hi - 3].map((r) => (r === 1 ? 14 : r));
    const idx: number[] = [];
    for (const r of need) {
      const i = hand.findIndex((c, k) => c.r === r && !idx.includes(k));
      if (i < 0) break;
      idx.push(i);
    }
    if (idx.length === 4) return idx;
  }
  return null;
}

function drawRuleMatches(hand: PCard[], cond: string): boolean {
  const cat = evaluate(hand).cat;
  const m = /^cat(>=|==)(\d)$/.exec(cond);
  if (m) return m[1] === '>=' ? cat >= Number(m[2]) : cat === Number(m[2]);
  if (cond === 'fourFlush') return flushSuit4(hand) >= 0;
  if (cond === 'openStraight4') return straight4(hand) !== null;
  return cond === 'else';
}

/** Какие карты меняет соперник (индексы, не больше maxDraw): первое подходящее правило таблицы ai.draw. */
export function aiDraw(hand: PCard[]): number[] {
  const rule = POKER.ai.draw.list.find((r) => drawRuleMatches(hand, r.if)) ?? { keep: 'top2' };
  const keep = new Set(keepIdx(hand, rule.keep));
  return hand.map((_, i) => i).filter((i) => !keep.has(i)).slice(0, POKER.rules.maxDraw);
}

// ---------------------------------------------------------------- сессия (визит)

export type PokerState = 'intro' | 'bet1' | 'draw' | 'bet2' | 'handEnd' | 'visitEnd';

export interface PokerAction {
  kind: ActionKind;
  /** Сколько игрок доплачивает этим действием. */
  pay: number;
  /** Ставка урезана лимитом («Всё, что есть»). */
  capped?: boolean;
  /** Итоговый вклад игрока в раздачу после действия (для «Поднять до N»). */
  to: number;
}

export interface OppAction {
  kind: ActionKind;
  /** Вклад соперника в текущем торге после действия (для подписи «ставка N», «поднимает до N»). */
  amount: number;
  tell: boolean;
}

export interface HandResult {
  winner: 'player' | 'opp' | 'split';
  showdown: boolean;
  /** Кто спасовал (если без вскрытия). */
  folded?: 'player' | 'opp';
  playerHand?: HandValue;
  oppHand?: HandValue;
  /** Изменение net за раздачу. */
  delta: number;
  jackpot: number;
  pot: number;
}

export class PokerSession {
  readonly table: PokerTable;
  readonly profile: PokerAiProfile;
  state: PokerState = 'intro';
  /** Номер текущей раздачи (1..maxHands; 0 — ещё не сели). */
  hand = 0;
  /** Итог визита без кружки таверны (+ — игрок в плюсе). */
  net = 0;
  /** Бонусы кружки таверны за визит (сверх банка). */
  jackpot = 0;
  player: PCard[] = [];
  opp: PCard[] = [];
  oppDrew = -1;
  lastOppAction: OppAction | null = null;
  result: HandResult | null = null;
  /** Почему визит окончен: maxHands | left | cap | bank. */
  endReason: 'maxHands' | 'left' | 'cap' | 'bank' | null = null;

  private deck: PCard[] = [];
  /** Вклады в раздачу (анте + все торги). */
  pc = 0;
  oc = 0;
  /** Вклады в начале текущего торга (для подписи суммы ставки). */
  roundBase = 0;
  private raises = 0;
  /** Потолок вклада одной стороны в раздачу (лимит потерь игрока и кошель соперника). */
  private cap = 0;
  private playerActed = false;

  constructor(table: PokerTable, private readonly playerGold: number, private readonly rnd: Rnd) {
    this.table = table;
    this.profile = profileOf(table.ai);
  }

  get maxHands(): number { return POKER.rules.maxHands; }
  get pot(): number { return this.pc + this.oc; }
  /** Сколько игрок ещё может проиграть за визит (лимит и своё золото). */
  get lossLeft(): number { return Math.max(0, Math.min(this.table.lossCap + this.net, this.playerGold + this.net)); }
  /** Остаток кошеля соперника. */
  get bankLeft(): number { return Math.max(0, this.table.bank - this.net); }
  get minGold(): number { return POKER.rules.minGoldAntes * this.table.ante; }
  get canSit(): boolean { return this.playerGold >= this.minGold; }
  /** Итог визита в золоте (net + кружка). */
  get total(): number { return this.net + this.jackpot; }

  private get betSize(): number {
    return this.table.ante * (POKER.rules.betMult[this.state === 'bet2' ? 1 : 0] ?? 1);
  }

  /** Сесть за стол / следующая раздача. */
  nextHand(): void {
    if (this.state !== 'intro' && this.state !== 'handEnd') return;
    if (this.state === 'intro' && !this.canSit) { this.finish('cap'); return; }
    if (this.checkVisitEnd()) return;
    this.hand++;
    this.result = null;
    this.oppDrew = -1;
    this.deck = newDeck(this.rnd);
    this.player = this.deck.splice(0, 5);
    this.opp = this.deck.splice(0, 5);
    this.cap = Math.min(this.lossLeft, this.bankLeft);
    const ante = Math.min(this.table.ante, this.cap);
    this.pc = ante;
    this.oc = ante;
    this.startRound('bet1');
  }

  /** Встать из-за стола между раздачами. */
  leave(): void {
    if (this.state === 'intro' || this.state === 'handEnd') this.finish('left');
  }

  private finish(reason: NonNullable<PokerSession['endReason']>): void {
    this.state = 'visitEnd';
    this.endReason = reason;
  }

  private checkVisitEnd(): boolean {
    if (this.hand >= this.maxHands) { this.finish('maxHands'); return true; }
    if (this.bankLeft <= 0) { this.finish('bank'); return true; }
    if (this.lossLeft < this.table.ante) { this.finish('cap'); return true; }
    return false;
  }

  private startRound(st: 'bet1' | 'bet2'): void {
    this.state = st;
    this.raises = 0;
    this.roundBase = this.pc;
    this.playerActed = false;
    this.lastOppAction = null;
    if (POKER.rules.firstToAct === 'opponent') this.oppAct();
  }

  /** Ход соперника в торге (первым или в ответ на ставку игрока). */
  private oppAct(): void {
    const facing = this.pc > this.oc;
    const canBet = this.oc < this.cap;
    const d = aiDecide(this.opp, { post: this.state === 'bet2', facing, canRaise: this.raises < POKER.rules.maxRaises && this.pc < this.cap, canBet }, this.profile, this.rnd);
    let kind = d.kind;
    if (kind === 'bet') this.oc = Math.min(this.oc + this.betSize, this.cap);
    else if (kind === 'call') this.oc = this.pc;
    else if (kind === 'raise') { this.oc = Math.min(this.pc + this.betSize, this.cap); this.raises++; }
    if (kind === 'raise' && this.oc <= this.pc) { kind = 'call'; this.oc = this.pc; }
    const tell = d.bluff && this.rnd() < this.profile.tell;
    this.lastOppAction = { kind, amount: this.oc - this.roundBase, tell };
    if (kind === 'fold') { this.endHand({ folded: 'opp' }); return; }
    // торг окончен: соперник уравнял / ответил чеком на чек игрока
    if (kind === 'call' || (kind === 'check' && this.playerActed)) this.endRound();
  }

  /** Разрешённые действия игрока в торге. */
  legalActions(): PokerAction[] {
    if (this.state !== 'bet1' && this.state !== 'bet2') return [];
    const out: PokerAction[] = [];
    const B = this.betSize;
    if (this.oc === this.pc) {
      out.push({ kind: 'check', pay: 0, to: this.pc });
      if (this.pc < this.cap) {
        const to = Math.min(this.pc + B, this.cap);
        out.push({ kind: 'bet', pay: to - this.pc, to, capped: to < this.pc + B });
      }
    } else {
      out.push({ kind: 'call', pay: this.oc - this.pc, to: this.oc });
      if (this.raises < POKER.rules.maxRaises && this.oc < this.cap) {
        const to = Math.min(this.oc + B, this.cap);
        out.push({ kind: 'raise', pay: to - this.pc, to, capped: to < this.oc + B });
      }
      out.push({ kind: 'fold', pay: 0, to: this.pc });
    }
    return out;
  }

  act(kind: ActionKind): void {
    const a = this.legalActions().find((x) => x.kind === kind);
    if (!a) return;
    this.playerActed = true;
    if (kind === 'fold') { this.endHand({ folded: 'player' }); return; }
    this.pc = a.to;
    if (kind === 'raise') this.raises++;
    if (kind === 'call') { this.endRound(); return; }
    if (kind === 'check') {
      // соперник говорил первым и тоже чек — торг окончен; иначе (игрок первый) — ход соперника
      if (POKER.rules.firstToAct === 'opponent' && this.lastOppAction) this.endRound();
      else this.oppAct();
      return;
    }
    this.oppAct(); // bet / raise — соперник отвечает
  }

  private endRound(): void {
    if (this.state === 'bet1') {
      this.state = 'draw';
      if (POKER.rules.firstToAct !== 'opponent') this.lastOppAction = null;
    } else this.endHand({});
  }

  /** Обмен игрока (индексы карт, не больше maxDraw), затем обмен соперника и торг 2. */
  draw(idx: number[]): void {
    if (this.state !== 'draw') return;
    const uniq = [...new Set(idx)].filter((i) => i >= 0 && i < 5).slice(0, POKER.rules.maxDraw);
    for (const i of uniq) this.player[i] = this.deck.shift()!;
    const od = aiDraw(this.opp);
    for (const i of od) this.opp[i] = this.deck.shift()!;
    this.oppDrew = od.length;
    this.startRound('bet2');
  }

  private endHand(o: { folded?: 'player' | 'opp' }): void {
    const pot = this.pot;
    let r: HandResult;
    if (o.folded === 'player') r = { winner: 'opp', showdown: false, folded: 'player', delta: -this.pc, jackpot: 0, pot };
    else if (o.folded === 'opp') r = { winner: 'player', showdown: false, folded: 'opp', delta: this.oc, jackpot: 0, pot };
    else {
      const ph = evaluate(this.player), oh = evaluate(this.opp);
      const c = compare(ph, oh);
      let jackpot = 0;
      if (c > 0) for (const j of POKER.rules.jackpot.list) if (ph.cat >= j.cat) jackpot = Math.max(jackpot, j.gold);
      // ничья: вклады равны (торг окончен уравниванием), банк пополам — нечётная монета игроку
      const delta = c > 0 ? this.oc : c < 0 ? -this.pc : Math.ceil(pot / 2) - this.pc;
      r = { winner: c > 0 ? 'player' : c < 0 ? 'opp' : 'split', showdown: true, playerHand: ph, oppHand: oh, delta, jackpot, pot };
    }
    this.net += r.delta;
    this.jackpot += r.jackpot;
    this.result = r;
    this.state = 'handEnd';
    this.checkVisitEnd();
  }
}
