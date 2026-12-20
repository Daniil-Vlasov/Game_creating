import { ENEMY_PACING, MARKS, RESIST, STR, statusById, traitById } from './data';
import { fmt, pluralRu } from './format';
import type { ElementId, EnemyAction, EnemyActions, EnemyActionType, EnemyDef, MarksState, RageDef } from './types';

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
  | { kind: 'marks'; marks: MarksState; delta: number };

export interface AttackResult {
  /** Сколько Атаки поглотил Щит врага. */
  absorbed: number;
  /** Урон по HP врага. */
  damage: number;
  /** Атака пробила Щит врага (Щит был и обнулился, остаток прошёл в HP). */
  broke: boolean;
}

export interface PhaseEvent {
  index: number;
  title: string;
  onEnter?: EnemyAction;
  /** События onEnter (buff/heal/block), применённые мгновенно. */
  events: EnemyEvent[];
  /** Статусы, снятые новыми чертами фазы (Горение у Огнеупорного, Промокание у Сухого). */
  removed: string[];
}

export interface IntentView {
  type: EnemyActionType;
  /** Короткая метка рядом с иконкой: «45», «3×38», «2 · 40», «30 · 3» (с поправкой на статусы). */
  label: string;
  /** Метка без поправки на статусы (если отличается — показывается мелко и перечёркнуто). */
  baseLabel: string;
  /** Подсказка из strings.json → intents.<type>.hint. */
  hint: string;
  name: string;
  /** Урон одного удара с учётом buff, ярости и статусов (0 — не атакующее). */
  perHit: number;
  hits: number;
}

const DAMAGING: ReadonlySet<EnemyActionType> = new Set(['attack', 'heavy', 'multi', 'curse', 'steal', 'silence', 'drain']);

export const isDamaging = (a: EnemyAction): boolean => DAMAGING.has(a.type) && (a.value ?? 0) > 0;
export const hitsOf = (a: EnemyAction): number => (a.type === 'multi' ? Math.max(1, a.hits ?? 1) : isDamaging(a) ? 1 : 0);

const STUN = statusById('stun');
const BURN = statusById('burn');

export class EnemyState {
  readonly def: EnemyDef;
  readonly maxHp: number;
  hp: number;
  /** Щит врага (поглощает Атаку игрока на следующем ходу). */
  shield = 0;
  /** Постоянная прибавка к каждому удару (buff, onEnter). */
  buff = 0;
  /** Накопленная ярость (прибавляется к каждому удару). */
  rage = 0;
  /** Сколько раз за бой Ярость действительно выросла (Увяз не считается) — для Темпа (economy.json → battleGold.tempo). */
  rageStacks = 0;
  /** Число выполненных действий = номер последнего хода игрока. */
  turn = 0;
  /** Индекс активной фазы (только у боссов с phases). */
  phase = 0;
  /** Статусы на враге: burn, stun (0/1), stunImmune, vuln. */
  status: Record<string, number> = {};
  /** decayFactor текущего Горения от печати «Раздувай» (0 — нет); снимается, когда Горение гаснет. */
  burnDecay = 0;
  /** Сколько ближайших тиков Горение не уменьшается. */
  burnNoDecay = 0;
  /** Оглушение сработало в этом ходу (в Тиках станет Стойкостью). */
  stunFired = false;
  /** v0.8: метки на враге (одна стихия, 0..markLimit). */
  marks: MarksState = { element: null, count: 0 };
  /** v0.8: номер хода для цикла резиста (растёт только в endTurn). */
  resistTurn = 1;
  /** v0.8: множитель Оглушения от Грозы (null — statuses.json → stun.mult). */
  stunPower: number | null = null;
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
    this.pickNext();
  }

  get isDead(): boolean {
    return this.hp <= 0;
  }

  get phaseTitle(): string | null {
    return this.def.phases?.[this.phase]?.title ?? null;
  }

  /** Черты врага: у фазы босса со своими traits — они, иначе черты врага. */
  get traits(): string[] {
    const p = this.def.phases?.[this.phase];
    return (p?.traits ?? this.def.traits ?? []).filter((t) => !!traitById(t));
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

  /** v0.8: лимит меток без джокеров (черта markLimit или marks.json → limit). */
  get markLimit(): number {
    for (const t of this.traits) { const v = traitById(t)!.markLimit; if (v !== undefined) return v; }
    return MARKS.limit;
  }

  /** v0.8: резист на ходу t цикла (null — у врага нет resists). */
  resistAt(t: number): ElementId | null {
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

  /** Изменить число меток на delta (не ниже 0; 0 → без стихии). Возвращает фактическое изменение. */
  shiftMarks(delta: number): number {
    if (this.marks.count <= 0 || delta === 0) return 0;
    const next = Math.max(0, Math.min(this.markLimit, this.marks.count + delta));
    const d = next - this.marks.count;
    this.marks = next > 0 ? { element: this.marks.element, count: next } : { element: null, count: 0 };
    return d;
  }

  /** Сумма поля черт (markDecay / marksOnHeal). */
  traitSum(key: 'markDecay' | 'marksOnHeal'): number {
    return this.traits.reduce((s, t) => s + (traitById(t)![key] ?? 0), 0);
  }

  st(id: string): number {
    return this.status[id] ?? 0;
  }

  setSt(id: string, v: number): void {
    if (v <= 0) delete this.status[id];
    else this.status[id] = v;
    if (id === 'burn' && v <= 0) { this.burnDecay = 0; this.burnNoDecay = 0; }
    if (id === 'stun' && v <= 0) this.stunPower = null;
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
    return this.rageDef.from;
  }

  get rageStep(): number {
    return this.rageDef.step;
  }

  /** Ярость в момент следующего действия. */
  get projectedRage(): number {
    const grows = this.turn + 1 >= this.rageDef.from;
    return this.rage + (grows ? this.rageDef.step : 0);
  }

  get stunMult(): number {
    return this.st('stun') > 0 ? this.stunPower ?? STUN?.mult ?? 0.5 : 1;
  }

  /** Урон одного удара без статусов (value + buff + ярость). */
  rawPerHit(a: EnemyAction = this.intent, rage = this.projectedRage): number {
    if (!isDamaging(a)) return 0;
    return (a.value ?? 0) + this.buff + rage;
  }

  /** Урон одного удара с Оглушением (до Щита героя). */
  perHit(a: EnemyAction = this.intent, rage = this.projectedRage): number {
    return Math.floor(Math.floor(this.rawPerHit(a, rage) * this.stunMult));
  }

  /** Величина block/buff/heal с Оглушением. */
  instantValue(a: EnemyAction = this.intent): number {
    return Math.floor(Math.max(0, a.value ?? 0) * this.stunMult);
  }

  describeIntent(): IntentView {
    const a = this.intent;
    const s = (STR.intents as Record<string, { name: string; hint: string }>)[a.type] ?? { name: a.type, hint: '' };
    const per = this.perHit(a);
    const raw = this.rawPerHit(a);
    const hits = hitsOf(a);
    const mk = (p: number, instant: number): string => {
      switch (a.type) {
        case 'attack':
        case 'heavy':
        case 'silence':
          return String(p);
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
    const baseLabel = mk(raw, Math.max(0, a.value ?? 0));
    const v = isDamaging(a) ? per : inst;
    const n = a.type === 'multi' ? hits : a.type === 'drain' ? a.energy ?? 0 : a.count ?? 0;
    const hint = fmt(s.hint, { v, n, g: a.gold ?? 0, r: pluralRu(n, STR.intents.curse.runeForms) });
    return { type: a.type, label, baseLabel, hint, name: s.name, perHit: per, hits };
  }

  /** Атака игрока: сначала Щит врага (если не pierce), остаток — по HP. */
  takeAttack(attack: number, pierce = false): AttackResult {
    const had = this.shield;
    const absorbed = pierce ? 0 : Math.min(this.shield, Math.max(0, attack));
    this.shield -= absorbed;
    const damage = Math.max(0, attack - absorbed);
    this.hp = Math.max(0, this.hp - damage);
    return { absorbed, damage, broke: had > 0 && this.shield === 0 && damage > 0 };
  }

  /** Урон мимо Щита (Горение, Шипы, Паровой взрыв, отражение). */
  damageDirect(n: number): number {
    const d = Math.max(0, Math.min(this.hp, Math.floor(n)));
    this.hp -= d;
    return d;
  }

  /** Шаги 4.1–4.2: Щит врага сгорает, растёт Ярость (Увяз — без прироста). */
  beginAct(): EnemyEvent[] {
    const events: EnemyEvent[] = [];
    this.turn++;
    if (this.shield > 0) {
      events.push({ kind: 'shieldExpired', amount: this.shield });
      this.shield = 0;
    }
    if (this.turn >= this.rageDef.from && this.rageDef.step > 0) {
      this.rage += this.rageDef.step;
      this.rageStacks++;
      events.push({ kind: 'rage', added: this.rageDef.step, total: this.rage });
    }
    return events;
  }

  /** Урон одного удара текущего действия (Ярость уже прибавлена в beginAct). */
  strikeDamage(a: EnemyAction = this.intent): number {
    return this.perHit(a, this.rage);
  }

  /** Шаг 4.5: Оглушение снимается (→ Стойкость в Тиках). */
  endAct(): void {
    if (this.st('stun') > 0) {
      this.stunFired = true;
      this.setSt('stun', 0);
    }
  }

  /** Мгновенные действия без урона: block / buff / heal (также onEnter фазы — без Оглушения). */
  applyInstant(a: EnemyAction, stunned = true): EnemyEvent[] {
    let v = Math.max(0, a.value ?? 0);
    if (stunned) v = Math.floor(v * this.stunMult);
    switch (a.type) {
      case 'block':
        this.shield = v;
        return [{ kind: 'block', shield: v }];
      case 'buff':
        this.buff += v;
        return [{ kind: 'buff', value: v, total: this.buff }];
      case 'heal': {
        if (this.st('burn') > 0) v = Math.floor(v * (BURN?.healCut ?? 0.5));
        const before = this.hp;
        this.hp = Math.min(this.maxHp, this.hp + v);
        const out: EnemyEvent[] = [{ kind: 'heal', amount: this.hp - before, hp: this.hp }];
        const d = this.shiftMarks(this.traitSum('marksOnHeal'));
        if (d !== 0) out.push({ kind: 'marks', marks: { ...this.marks }, delta: d });
        return out;
      }
      default:
        return [];
    }
  }

  /** Шаг 6.3: проверка фазы (только вперёд, с onEnter и сменой черт) и выбор следующего намерения. */
  endTurn(): PhaseEvent | null {
    const ev = this.checkPhase();
    this.resistTurn++;
    this.pickNext();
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
      if (on) events.push(...this.applyInstant(on, false));
    }
    this.phase = target;
    this.cursor = 0;
    this.intentIndex = -1;
    const removed: string[] = [];
    for (const id of Object.keys(this.status)) {
      if (this.isImmune(id)) { this.setSt(id, 0); removed.push(id); }
    }
    const p = phases[target];
    return { index: target, title: p.title, onEnter: p.onEnter, events, removed };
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
  }
}

/** Выбирает count случайных рун руки (uid) из кандидатов (непроклятые, без Оберега — фильтрует вызывающий). */
export function pickCurseTargets(candidates: number[], count: number, rnd: () => number = Math.random): number[] {
  const pool = [...candidates];
  const out: number[] = [];
  while (out.length < count && pool.length > 0) {
    out.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  }
  return out;
}
