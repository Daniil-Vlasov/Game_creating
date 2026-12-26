import { ASGAL, ENEMY_PACING, RESIST, STR, gladeRule, statusById, traitById } from './data';
import { fmt, pluralRu } from './format';
import { detectReaction } from './scoring';
import type { FoeRune, Phase, ReactionDef, ElementId, EnemyAction, EnemyActions, EnemyActionType, EnemyDef, RageDef, TraitRule } from './types';

/**
 * ИИ врага: намерения, Щит, ярость, фазы босса и статусы на враге (v0.4). Чистая логика без Phaser.
 * Ход врага целиком (удары через Щит героя, Шипы, тики) ведёт core/battle.ts; здесь — только то, что касается самого врага:
 *   `beginAct()` → `strikeDamage()` / `applyInstant()` → `endAct()` → (тики) → `endTurn()`.
 */

/** Событие действия врага — в порядке, в котором его надо анимировать. */
export type EnemyEvent =
  | { kind: 'shieldExpired'; amount: number }
  | { kind: 'rage'; added: number; total: number }
  | { kind: 'block'; shield: number }
  | { kind: 'buff'; value: number; total: number }
  | { kind: 'heal'; amount: number; hp: number }
  | { kind: 'cleared'; status: string };

export interface AttackResult {
  /** Сколько Атаки поглотил Щит врага. */
  absorbed: number;
  /** Урон по HP врага. */
  damage: number;
  /** Атака пробила Щит врага (Щит был и обнулился, остаток прошёл в HP). */
  broke: boolean;
  /** Урон упёрся в предел пассивки capHit. */
  capped: boolean;
}

export interface PhaseEvent {
  index: number;
  title: string;
  onEnter?: EnemyAction;
  /** События onEnter (buff/heal/block), применённые мгновенно. */
  events: EnemyEvent[];
  /** Статусы, снятые новыми чертами фазы (Горение у Огнеупорного, Промокание у Сухого). */
  removed: string[];
  /** Пассивки, которые открылись с этой фазой (Лич). */
  traits: string[];
}

export interface IntentView {
  type: EnemyActionType;
  /** Короткая метка рядом с иконкой: «45», «3×38», «2 · 40», «30 · 3» (с поправкой на статусы). */
  label: string;
  /** Метка без поправки на статусы (если отличается — показывается мелко и перечёркнуто). */
  baseLabel: string;
  /** Подсказка из strings.json → intents.<type>.hint. */
  hint: string;
  /** Строка в колонке над врагом, если полная подсказка повторяет число (пусто - строки нет). */
  brief?: string;
  name: string;
  /** Урон одного удара с учётом buff, ярости и статусов (0 — не атакующее). */
  perHit: number;
  hits: number;
}

const DAMAGING: ReadonlySet<EnemyActionType> = new Set(['attack', 'heavy', 'multi', 'curse', 'steal', 'silence', 'drain', 'crush', 'petals']);

export const isDamaging = (a: EnemyAction): boolean => DAMAGING.has(a.type) && (a.value ?? 0) > 0;
export const hitsOf = (a: EnemyAction): number => (a.type === 'multi' ? Math.max(1, a.hits ?? 1) : isDamaging(a) ? 1 : 0);

const BURN = statusById('burn');

/** Правила действующих пассивок; у каждого — имя пассивки, чтобы показать, кто виноват. */
export type FoeRules = { [K in keyof TraitRule]?: { v: NonNullable<TraitRule[K]>; name: string } };

const rulesCache = new Map<string, FoeRules>();
/** Правила набора пассивок (набор меняется только со сменой фазы — считаем один раз). */
export function foeRules(traits: readonly string[], glade?: string): FoeRules {
  const key = `${traits.join()}|${glade ?? ''}`;
  let r = rulesCache.get(key);
  if (!r) {
    r = {};
    for (const id of traits) {
      const t = traitById(id)!;
      for (const [k, v] of Object.entries(t.rule ?? {})) (r as Record<string, unknown>)[k] = { v, name: t.name };
    }
    const g = glade ? gladeRule(glade) : undefined;
    if (g) for (const [k, v] of Object.entries(g.rule)) (r as Record<string, unknown>)[k] = { v, name: g.name };
    rulesCache.set(key, r);
  }
  return r;
}

export class EnemyState {
  readonly def: EnemyDef;
  /** Слои Горения: урон за ход и сколько ходов осталось. */
  burns: { dmg: number; left: number }[] = [];
  maxHp: number;
  hp: number;
  /** Щит врага (поглощает Атаку игрока на следующем ходу). */
  shield = 0;
  /** Постоянная прибавка к каждому удару (buff, onEnter). */
  buff = 0;
  /** Накопленная ярость (прибавляется к каждому удару). */
  rage = 0;
  /** Число выполненных действий = номер последнего хода игрока. */
  turn = 0;
  /** Индекс активной фазы (только у боссов с phases). */
  phase = 0;
  /** Пассивки, выпавшие на этот бой: каждая фаза открывает следующую. */
  rolled: string[] = [];
  /** На сколько % сильнее удары из-за пассивки (Падальщик, Дань мертвым); считает Battle. */
  boost = 0;
  /** Урон, который вернётся со следующим атакующим действием (Костяное зеркало). */
  grudge = 0;
  /** На сколько % слабее текущее действие (Откупная монета). */
  cut = 0;
  /** Статусы на враге: burn (сумма слоёв burns), weak (%), vuln. */
  status: Record<string, number> = {};
  /** v0.8: номер хода для цикла резиста (растёт только в endTurn). */
  resistTurn = 1;
  /** Подготовка страшного удара: сколько урона уже получено и сколько нужно, чтобы сорвать (0 - срывать нечего). */
  windTaken = 0;
  windNeed = 0;
  /** Вечный дозор уже сработал. */
  risen = false;
  /** Руны Огня раскалили врага: на сколько % сильнее следующий удар. */
  stoke = 0;
  /** Дор: на сколько % сильнее удары за рекорды героя; на какую стихию он смотрит. */
  proud = 0;
  gaze: ElementId | null = null;
  /** Что случилось от последнего урона: Battle забирает и показывает. */
  news: ('rise' | 'snap' | 'descend')[] = [];
  /** Свинцовая пломба: пассивки молчат до конца хода. */
  hushed = false;
  /** Закопченное стекло: до этого хода резиста сопротивления нет. */
  bareUntil = 0;
  /** Асгал: рука рун этого хода (пусто - у врага рук нет, бьет как обычно). */
  hand: FoeRune[] = [];
  /** Какие две стихии зовет сыграть (Плясунья) и как ответил герой: множитель удара, %. */
  steps: ElementId[] = [];
  /** Стоячая вода: Щит, поставленный в этот ход, и тот, что достоял с прошлого. */
  fresh = 0;
  stale = 0;
  danced = 100;
  /** Руна Тьмы: во сколько раз сильнее следующий удар. Своя руна Света или Тьмы уже сыграна. */
  gloom = 1;
  glowed = false;
  /** Артефакты героя: Ярость позже на столько ходов; состояния не проходят. */
  rageDelay = 0;
  hold = false;
  /** Реакция его Защиты до следующего его хода: шанс промаха героя, ожог напавшему, слабее Атака героя, доля Щита на потом (%). */
  guard = { veil: 0, sear: 0, damp: 0, keep: 0 };
  intent!: EnemyAction;
  intentIndex = -1;
  private cursor = 0;
  private readonly rageDef: RageDef;
  private readonly rnd: () => number;

  constructor(def: EnemyDef, rnd: () => number = Math.random) {
    this.def = def;
    this.maxHp = def.hp;
    this.hp = def.hp;
    this.rnd = rnd;
    this.rageDef = def.rage ?? ENEMY_PACING.default;
    if (def.traitPool) {
      const { pool, roll: [lo, hi] } = def.traitPool;
      const left = [...pool];
      const n = lo + Math.floor(rnd() * (hi - lo + 1));
      while (this.rolled.length < n && left.length) this.rolled.push(left.splice(Math.floor(rnd() * left.length), 1)[0]);
    }
    this.pickNext();
    this.dealHand();
  }

  /** Снимок для сохранения боя: всё, кроме описания врага и ГПСЧ. */
  save(): Record<string, unknown> {
    const { def: _d, rageDef: _r, rnd: _n, ...state } = this as unknown as Record<string, unknown>;
    return structuredClone(state);
  }

  load(s: Record<string, unknown>): void {
    Object.assign(this, structuredClone(s));
  }

  get isDead(): boolean {
    return this.hp <= this.floor;
  }

  /** Ниже этого HP не опускается: враг сам прекращает бой. */
  get floor(): number {
    return Math.ceil((this.maxHp * (this.def.phases?.[this.phase]?.yield ?? 0)) / 100);
  }

  /** За этой полосой HP у него есть еще одна, в новом облике. */
  get hasNext(): boolean {
    return !!this.def.phases?.[this.phase + 1]?.hp;
  }

  get phaseTitle(): string | null {
    return this.def.phases?.[this.phase]?.title ?? null;
  }

  /** Черты врага: у фазы босса со своими traits — они, иначе черты врага. */
  get traits(): string[] {
    return this.hushed ? [] : this.ownTraits;
  }

  /** Все пассивки, даже если сейчас они молчат. */
  private get ownTraits(): string[] {
    const p = this.def.phases?.[this.phase];
    return [...(p?.traits ?? this.def.traits ?? []), ...this.rolled.slice(0, this.phase + 1)].filter((t) => !!traitById(t));
  }

  get rules(): FoeRules {
    const r = foeRules(this.traits, this.def.glade);
    return this.guard.damp ? { ...r, damp: { v: this.guard.damp, name: STR.asgal.damp } } : r;
  }

  // ---------------------------------------------------------------- рука рун (Асгал)

  /** Новая рука: стихии из набора врага, доли удара чуть разные, вместе дают весь удар. */
  dealHand(): void {
    const { runes, hand } = this.def;
    if (!runes || !hand) return;
    // ход на Свет или Тьму: обычных рун в руке нет
    if (this.intent.type === 'gloom' || this.intent.type === 'aura') return void (this.hand = []);
    const raw = Array.from({ length: hand }, () => ({ el: runes[Math.floor(this.rnd() * runes.length)], w: 1 + (this.rnd() * 2 - 1) * ASGAL.hand.spread }));
    const sum = raw.reduce((s, r) => s + r.w, 0);
    this.hand = raw.map((r) => ({ el: r.el, w: r.w / sum, out: false }));
  }

  /** Какие руны врага выбьют руны героя таких стихий: одна за одну, слева направо. [номер руны героя, номер руны врага] */
  knocks(els: readonly ElementId[]): [number, number][] {
    const out: [number, number][] = [], gone = new Set<number>();
    els.forEach((el, i) => {
      const k = this.hand.findIndex((r, j) => !r.out && r.el === el && !gone.has(j));
      if (k >= 0) { gone.add(k); out.push([i, k]); }
    });
    return out;
  }

  /** Все руны выбиты: в этот ход он ничего не сделает. */
  get disarmed(): boolean {
    return this.hand.length > 0 && this.hand.every((r) => r.out);
  }

  /** Что он делает рунами: бьет или закрывается. */
  get handPhase(): Phase {
    return this.intent.type === 'block' ? 'def' : 'atk';
  }

  /** Реакция оставшихся рун - по тем же правилам, что у героя. */
  get handReaction(): ReactionDef | null {
    if (!this.hand.length) return null;
    return this.reactionOf(this.hand.filter((r) => !r.out));
  }
  private reactionOf(live: FoeRune[]): ReactionDef | null {
    if (!live.length) return null;
    const row = this.rules.reverse ? [...live].reverse() : live;
    return detectReaction(row.map((r) => r.el)).reaction;
  }

  /** Число эффекта реакции врага в этой фазе (0 - реакция другая). */
  fxOf(id: keyof typeof ASGAL.foeFx.atk, phase: Phase = this.handPhase): number {
    return this.handReaction?.id === id ? ASGAL.foeFx[phase][id] : 0;
  }

  /** Какая доля удара или Щита осталась у руки: доли рун, правило поляны, реакция. whole - как если бы ничего не выбили. */
  private handShare(phase: Phase, whole = false): number {
    if (!this.hand.length) return 1;
    const live = whole ? this.hand : this.hand.filter((r) => !r.out);
    if (!live.length) return 0;
    const { sleep, echoFirst, reverse } = this.rules, first = reverse ? live[live.length - 1] : live[0];
    const sum = live.reduce((s, r) => s + r.w * (r.el === sleep?.v ? 0.5 : 1) * (echoFirst && r === first ? 2 : 1), 0);
    const id = this.reactionOf(live)!.id, fx = ASGAL.foeFx[phase];
    const pct = id === 'pure' ? fx.pure : id === 'circle' ? fx.circle : id === 'steam' && phase === 'atk' ? fx.steam : 0;
    return sum * (1 + pct / 100);
  }

  /** Сила руны врага, как она написана на экране: сколько уйдет из удара (или Щита) вместе с ней. */
  runePower(i: number): number {
    const r = this.hand[i], def = this.handPhase === 'def', { sleep, echoFirst, reverse } = this.rules;
    const live = this.hand.filter((x) => !x.out), first = reverse ? live[live.length - 1] : live[0];
    const full = def ? Math.max(0, this.intent.value ?? 0) : ((this.intent.value ?? 0) + this.buff + this.projectedRage) * this.temper;
    return Math.round(full * r.w * (r.el === sleep?.v ? 0.5 : 1) * (echoFirst && r === first ? 2 : 1));
  }

  /** Иммунитет к статусу по чертам (Огнеупорный → burn). */
  isImmune(status: string): boolean {
    return this.traits.some((t) => traitById(t)!.immune.includes(status));
  }

  /** Множитель наложения статуса по чертам (произведение statusMult; 1 — без ослабления). */
  statusMult(status: string): number {
    return this.traits.reduce((m, t) => m * (traitById(t)!.statusMult?.[status] ?? 1), 1);
  }

  /** Итог наложения статуса с учётом ослабления чертами: floor(amount × mult), не ниже 1, если было > 0. */
  scaleStatus(status: string, amount: number): number {
    const m = this.statusMult(status);
    if (m === 1 || amount <= 0) return amount;
    return Math.max(1, Math.floor(amount * m));
  }

  /** v0.8: резист на ходу t цикла (null — у врага нет resists). */
  resistAt(t: number): ElementId | null {
    if (t < this.bareUntil) return null;
    if (this.rules.gaze) return this.gaze;
    const list = this.def.resists ?? [];
    if (!list.length) return null;
    return list[Math.floor((t - 1) / Math.max(1, RESIST.every)) % list.length];
  }

  get resist(): ElementId | null {
    return this.resistAt(this.resistTurn);
  }

  /** Через сколько ходов сменится резист (1 — со следующего хода). */
  get resistLeft(): number {
    const every = Math.max(1, RESIST.every);
    return every - ((this.resistTurn - 1) % every);
  }

  st(id: string): number {
    return this.status[id] ?? 0;
  }

  /** Сколько в стае живых (0 - враг один). */
  get packLeft(): number {
    const p = foeRules(this.ownTraits).pack?.v;
    return p ? Math.max(this.hp > 0 ? 1 : 0, Math.ceil((this.hp / this.maxHp) * p.n - 1e-9)) : 0;
  }

  /** Множитель злости стаи и жара печи. */
  private get temper(): number {
    const p = this.rules.pack?.v;
    return (p?.angry ? 1 + ((p.n - this.packLeft) * p.angry) / 100 : 1) * (1 + this.stoke / 100) * (1 + this.proud / 100) * this.gloom;
  }

  /** Больше этого за одну Атаку не снять (Каменное сердце). */
  get hitCap(): number {
    return this.rules.capHit ? Math.round((this.maxHp * this.rules.capHit.v) / 100) : Infinity;
  }

  /** Готовит страшный удар или уже бьет им. */
  get winding(): boolean {
    return this.intent.type === 'charge' || this.intent.type === 'crush';
  }

  /** Сколько урона осталось нанести, чтобы удар сорвался. */
  get windLeft(): number {
    return Math.max(0, this.windNeed - this.windTaken);
  }

  /** После любого урона: подняться (Вечный дозор), сорвать подготовку, пересчитать стаю. */
  private wound(d: number): void {
    if (this.hp <= 0 && this.hasNext) return this.descend();
    const up = this.rules.undying?.v;
    if (this.hp <= 0 && up && !this.risen) {
      this.risen = true;
      this.hp = Math.round((this.maxHp * up) / 100);
      this.status = {};
      this.burns = [];
      this.news.push('rise');
    }
    if (d > 0 && this.windNeed > 0 && this.winding) {
      this.windTaken += d;
      if (this.windTaken >= this.windNeed) {
        this.windNeed = this.windTaken = 0;
        this.intent = { type: 'stagger' };
        this.news.push('snap');
      }
    }
    if (this.intent.pack) this.intent = { ...this.intent, hits: this.packLeft };
  }

  /** Полоса кончилась, под ней другая: новый облик, все наложенное на него снято. */
  private descend(): void {
    this.phase++;
    this.maxHp = this.hp = this.def.phases![this.phase].hp!;
    this.shield = this.fresh = this.stale = this.windNeed = this.windTaken = this.cursor = 0;
    this.intentIndex = -1;
    this.gaze = null;
    this.status = {};
    this.burns = [];
    this.news.push('descend');
    this.pickNext();
  }

  /** Проверка разраба «убивать с одного удара»: сколько HP это сняло. */
  slay(): number {
    const d = Math.max(0, this.hp - this.floor);
    this.hp = this.floor;
    this.shield = 0;
    this.wound(d);
    return d;
  }

  /** Сколько HP снимет удар мимо Щита. */
  bypass(a: EnemyAction = this.intent, weak = this.st('weak'), poison = this.st('poison')): number {
    return Math.max(1, Math.round((a.hp ?? 0) * this.temper * EnemyState.weakMult(weak) * EnemyState.weakMult(poison)));
  }

  /** Железный клин: ход пропущен, подготовка сорвана. */
  jam(): void {
    this.release();
    this.intent = { type: 'stagger' };
  }

  /** Ледяная соль: ярость и прибавка к ударам пропадают. */
  calm(): void {
    this.rage = this.buff = this.stoke = this.grudge = 0;
  }

  /** Удар уже летит: сорвать его нельзя. */
  release(): void {
    this.windNeed = this.windTaken = 0;
  }

  setSt(id: string, v: number): void {
    if (v <= 0) delete this.status[id];
    else this.status[id] = v;
    if (id === 'burn' && v <= 0) this.burns = [];
  }

  /** Поджечь: слой Горения dmg на turns ходов; слои с тем же сроком сливаются. */
  addBurn(dmg: number, turns: number): void {
    const same = this.burns.find((b) => b.left === turns);
    if (same) same.dmg += dmg;
    else this.burns.push({ dmg, left: turns });
    this.status.burn = this.burns.reduce((s, b) => s + b.dmg, 0);
  }

  /** Горение разгорается: каждый слой ×k, сумма не выше max. */
  growBurn(k: number, max: number): void {
    let room = Math.max(0, max - this.st('burn'));
    for (const b of this.burns) {
      const add = Math.min(room, Math.floor(b.dmg * (k - 1)));
      b.dmg += add;
      room -= add;
    }
    this.setSt('burn', this.burns.reduce((s, b) => s + b.dmg, 0));
  }

  /** Конец хода: у каждого слоя Горения −1 ход, догоревшие снимаются. Возвращает остаток Горения. */
  fadeBurn(): number {
    for (const b of this.burns) b.left--;
    this.burns = this.burns.filter((b) => b.left > 0);
    const n = this.burns.reduce((s, b) => s + b.dmg, 0);
    this.setSt('burn', n);
    return n;
  }

  /** Сколько ходов ещё будет гореть самый долгий слой. */
  get burnLeft(): number {
    return this.burns.reduce((m, b) => Math.max(m, b.left), 0);
  }

  /** Снимок статусов (условия «по снимку до розыгрыша»). */
  snapshot(): Record<string, number> {
    return { ...this.status };
  }

  /** Текущий список действий (фаза босса или actions; запасной вариант — старое поле attack). */
  get actions(): EnemyActions {
    if (this.def.phases && this.def.phases.length > 0) return this.def.phases[this.phase].actions;
    if (this.def.actions && this.def.actions.list.length > 0) return this.def.actions;
    const [lo, hi] = this.def.attack ?? [10, 10];
    return { mode: 'cycle', list: [{ type: 'attack', value: Math.round((lo + hi) / 2) }] };
  }

  get rageFrom(): number {
    return this.rageDef.from + this.rageDelay;
  }

  get rageStep(): number {
    return this.rageDef.step;
  }

  /** Ярость в момент следующего действия. */
  get projectedRage(): number {
    const grows = this.turn + 1 >= this.rageFrom;
    return this.rage + (grows ? this.rageDef.step : 0);
  }

  /** Доля удара, которая остаётся при Слабости weak %. */
  static weakMult(weak: number): number {
    return Math.max(0, 1 - weak / 100);
  }

  /** Урон одного удара без статусов (value + buff + ярость). */
  rawPerHit(a: EnemyAction = this.intent, rage = this.projectedRage): number {
    if (!isDamaging(a)) return 0;
    return Math.floor(((a.value ?? 0) + this.buff + rage + Math.floor(this.grudge / Math.max(1, hitsOf(a)))) * this.handShare('atk', true) + 1e-6);
  }

  /** Урон одного удара со Слабостью (до Щита героя). weak — подменить Слабость (превью). */
  perHit(a: EnemyAction = this.intent, rage = this.projectedRage, weak = this.st('weak'), poison = this.st('poison'), cut = this.cut, boost = this.boost): number {
    const hand = this.hand.length ? this.handShare('atk') / this.handShare('atk', true) : 1;
    return Math.floor(this.rawPerHit(a, rage) * hand * (this.danced / 100) * (1 + boost / 100) * this.temper * EnemyState.weakMult(weak) * EnemyState.weakMult(poison) * EnemyState.weakMult(cut) + 1e-6);
  }

  /** Сила готовящегося удара к его ходу: с Яростью, которая до него нарастет, и без Слабости (она спадет). */
  private crushAt(a: EnemyAction): number {
    const n = a.turns ?? 1, grown = Array.from({ length: n + 1 }, (_, i) => this.turn + 1 + i).filter((t) => t >= this.rageFrom).length;
    return this.perHit({ ...a, type: 'crush' }, this.rage + grown * this.rageDef.step, 0, 0, 0);
  }

  /** Величина block/buff/heal. */
  instantValue(a: EnemyAction = this.intent): number {
    const v = Math.max(0, a.value ?? 0);
    return a.type === 'block' ? Math.round(v * this.handShare('def')) : v;
  }

  describeIntent(): IntentView {
    const a = this.intent;
    const s = (STR.intents as Record<string, { name: string; hint: string; brief?: string }>)[a.type] ?? { name: a.type, hint: '' };
    const per = this.perHit(a);
    const raw = this.rawPerHit(a);
    const hits = hitsOf(a);
    const mk = (p: number, instant: number): string => {
      switch (a.type) {
        case 'attack':
        case 'heavy':
        case 'silence':
        case 'crush':
          return String(p);
        case 'charge':
          return String(this.crushAt(a));
        case 'stagger':
          return '';
        case 'gloom':
          return `x${ASGAL.glow.dark[0]}`;
        case 'aura':
          return `${ASGAL.glow.light.steam} %`;
        case 'petals':
          return `${this.bypass(a)} HP`;
        case 'words':
          return `-${a.energy ?? 0}`;
        case 'multi':
          return `${hits}×${p}`;
        case 'curse':
          return p > 0 ? `${a.count ?? 1} · ${p}` : String(a.count ?? 1);
        case 'steal':
          return `${p} · ${a.gold ?? 0}`;
        case 'drain':
          return `${p} · -${a.energy ?? 0}`;
        default:
          return String(instant);
      }
    };
    const inst = this.instantValue(a);
    const label = mk(per, inst);
    const baseLabel = mk(raw, Math.round(Math.max(0, a.value ?? 0) * (a.type === 'block' ? this.handShare('def', true) : 1)));
    const v = a.type === 'petals' ? this.bypass(a) : a.type === 'charge' ? this.crushAt(a) : isDamaging(a) ? per : inst;
    const n = a.type === 'charge' ? a.turns ?? 1 : a.type === 'multi' ? hits : a.type === 'drain' || a.type === 'words' ? a.energy ?? 0 : a.count ?? 0;
    const hint = fmt(s.hint, { v, n, g: a.gold ?? 0, d: this.windLeft, r: pluralRu(n, a.type === 'charge' ? STR.intents.charge.turnForms : STR.intents.curse.runeForms) });
    return { type: a.type, label, baseLabel, hint, brief: a.name ?? s.brief, name: a.name ?? s.name, perHit: per, hits };
  }

  /** Атака игрока: сначала Щит врага (если не pierce), остаток — по HP. capped - Каменное сердце не дало снять больше. */
  takeAttack(attack: number, pierce = false): AttackResult {
    const had = this.shield;
    const absorbed = pierce ? 0 : Math.min(this.shield, Math.max(0, attack));
    this.shield -= absorbed;
    const full = Math.max(0, attack - absorbed), cap = this.hitCap;
    const damage = Math.min(full, cap);
    this.hp = Math.max(this.floor, this.hp - damage);
    this.wound(damage);
    return { absorbed, damage, capped: full > cap, broke: had > 0 && absorbed === had && damage > 0 };
  }

  /** Урон мимо Щита (Горение, Шипы, Молния, отражение). */
  damageDirect(n: number): number {
    const d = Math.max(0, Math.min(this.hp - this.floor, Math.floor(n)));
    this.hp -= d;
    this.wound(d);
    return d;
  }

  /** Шаги 4.1–4.2: Щит врага сгорает, растёт Ярость (Увяз — без прироста). */
  beginAct(): EnemyEvent[] {
    const events: EnemyEvent[] = [];
    this.turn++;
    const kept = this.rules.still ? Math.min(this.shield, this.fresh) : Math.floor((this.shield * this.guard.keep) / 100);
    if (this.shield > kept) events.push({ kind: 'shieldExpired', amount: this.shield - kept });
    this.shield = this.stale = kept;
    this.guard = { veil: 0, sear: 0, damp: 0, keep: 0 };
    if (this.turn >= this.rageFrom && this.rageDef.step > 0) {
      this.rage += this.rageDef.step;
      events.push({ kind: 'rage', added: this.rageDef.step, total: this.rage });
    }
    return events;
  }

  /** Урон одного удара текущего действия (Ярость уже прибавлена в beginAct). */
  strikeDamage(a: EnemyAction = this.intent): number {
    return this.perHit(a, this.rage);
  }

  /** Шаг 4.5: ударивший враг стряхивает Слабость (промах и Щит/лечение её не тратят). */
  endAct(struck: boolean): void {
    if (struck) { if (!this.hold) this.setSt('weak', 0); this.grudge = 0; this.stoke = 0; }
    this.cut = 0;
    this.fresh = Math.max(0, this.shield - this.stale);
  }

  /** Мгновенные действия без урона: block / buff / heal (также onEnter фазы). */
  applyInstant(a: EnemyAction): EnemyEvent[] {
    let v = this.instantValue(a);
    switch (a.type) {
      case 'block':
        this.shield += v;
        return [{ kind: 'block', shield: this.shield }];
      case 'buff':
        this.buff += v;
        return [{ kind: 'buff', value: v, total: this.buff }];
      case 'heal': {
        if (this.st('burn') > 0) v = Math.floor(v * (BURN?.healCut ?? 0.5));
        const before = this.hp;
        this.hp = Math.min(this.maxHp, this.hp + v);
        const out: EnemyEvent[] = [{ kind: 'heal', amount: this.hp - before, hp: this.hp }];
        for (const t of this.traits) {
          const id = traitById(t)!.healClears;
          if (id && this.st(id) > 0) { this.setSt(id, 0); out.push({ kind: 'cleared', status: id }); }
        }
        return out;
      }
      case 'gloom':
        this.gloom = ASGAL.glow.dark[0];
        return [];
      case 'aura':
        this.guard.veil = ASGAL.glow.light.steam;
        return [];
      default:
        return [];
    }
  }

  /** Шаг 6.3: проверка фазы (только вперёд, с onEnter и сменой черт) и выбор следующего намерения. */
  endTurn(): PhaseEvent | null {
    const ev = this.checkPhase();
    this.resistTurn++;
    const a = this.intent;
    if (!ev && a.type === 'charge') this.intent = (a.turns ?? 1) > 1 ? { ...a, turns: (a.turns ?? 1) - 1 } : { type: 'crush', value: a.value };
    else if (this.def.glow && !this.glowed && this.turn + 1 >= ASGAL.glow.foeTurn) { this.glowed = true; this.intent = { type: this.def.glow === 'dark' ? 'gloom' : 'aura' }; }
    else this.pickNext();
    this.dealHand();
    return ev;
  }

  private checkPhase(): PhaseEvent | null {
    const phases = this.def.phases;
    if (!phases || phases.length < 2) return null;
    const ratio = this.hp / this.maxHp;
    // Активна фаза с наименьшим from, для которого ratio ≤ from.
    let target = this.phase;
    let best = Infinity;
    phases.forEach((p, i) => {
      if (ratio <= p.from && p.from < best) { best = p.from; target = i; }
    });
    if (target <= this.phase) return null;
    const events: EnemyEvent[] = [];
    // Пропущенные фазы тоже «входят» — их onEnter применяется по порядку.
    for (let i = this.phase + 1; i <= target; i++) {
      const on = phases[i].onEnter;
      if (on) events.push(...this.applyInstant(on));
    }
    const before = this.traits;
    this.phase = target;
    this.cursor = 0;
    this.intentIndex = -1;
    const removed: string[] = [];
    for (const id of Object.keys(this.status)) {
      if (this.isImmune(id)) { this.setSt(id, 0); removed.push(id); }
    }
    const p = phases[target];
    return { index: target, title: p.title, onEnter: p.onEnter, events, removed, traits: this.traits.filter((t) => !before.includes(t)) };
  }

  private pickNext(): void {
    const { mode, list } = this.actions;
    let idx: number;
    if (mode === 'weighted' && list.length > 1) {
      const pool = list.map((a, i) => ({ i, w: Math.max(0, a.weight ?? 1) })).filter((x) => x.i !== this.intentIndex && x.w > 0);
      const total = pool.reduce((s, x) => s + x.w, 0);
      let r = this.rnd() * total;
      idx = pool[pool.length - 1]?.i ?? 0;
      for (const x of pool) {
        r -= x.w;
        if (r < 0) { idx = x.i; break; }
      }
    } else {
      idx = this.cursor % list.length;
      this.cursor = (this.cursor + 1) % list.length;
    }
    this.intentIndex = idx;
    this.intent = list[idx];
    this.windTaken = 0;
    this.windNeed = this.intent.type === 'charge' ? Math.round((this.maxHp * (this.intent.break ?? 30)) / 100) : 0;
    if (this.intent.pack) this.intent = { ...this.intent, hits: this.packLeft };
  }
}

/** Выбирает count случайных рун руки (uid) из кандидатов (непроклятые — фильтрует вызывающий). */
export function pickCurseTargets(candidates: number[], count: number, rnd: () => number = Math.random): number[] {
  const pool = [...candidates];
  const out: number[] = [];
  while (out.length < count && pool.length > 0) {
    out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  }
  return out;
}
