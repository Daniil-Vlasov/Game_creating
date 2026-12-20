import { ENERGY, PHASES, REFORGE, STR, actOf, propById, statusById, traitById } from './data';
import { BattleDeck } from './deck';
import { EnemyState, hitsOf, isDamaging, pickCurseTargets, type EnemyEvent, type PhaseEvent } from './enemyAI';
import { fmt } from './format';
import { type BoomEffect, type PhaseScore, type RuneBattleState, type ScoreCtx, runeCost, runePower, scorePhase } from './scoring';
import { type BattleRules, type CondCtx, type PerCtx, type RuleRef, buildRules, condOk, maxRunesOf, perValue, rulesFor, spellPopup } from './spells';
import type { Card, ElementId, EnemyAction, MarksState, EnemyActionType, EnemyDef, Phase, ReactionEffect, SpellAction, SpellDef, SpellHook } from './types';

/**
 * Бой v2 (docs/design/cards-v2-spec.md, раздел 2; docs/systems/spells-v2.md): энергия, две фазы хода,
 * реакции, статусы на враге и герое, ход врага, тики, конец хода и движок правил заклинаний.
 * Чистая логика без Phaser — ей пользуются BattleScene (с анимацией по событиям) и симулятор.
 *
 * Порядок использования:
 *   start() → [reforge()] → commit('atk', uids) | skip() → commit('def', uids) | skip() → finishTurn() → …
 * Каждый вызов возвращает события BEvent[] в порядке, в котором их надо анимировать (состояние уже изменено).
 */

/** Герой и забег: GameState реализует этот интерфейс. */
export interface HeroLike {
  hp: number;
  maxHp: number;
  gold: number;
  node: number;
  deck: Card[];
  spells: SpellDef[];
  mastery: Record<string, number>;
  heal(n: number): number;
}

export type BEvent =
  | { k: 'turnStart'; turn: number; energy: number }
  | { k: 'energySpent'; amount: number; left: number }
  | { k: 'energy'; amount: number; next: boolean }
  | { k: 'heroHp'; delta: number }
  | { k: 'shieldBreak'; amount: number }
  | { k: 'strike'; attack: number; absorbed: number; damage: number; broke: boolean; pierce: boolean; hp: number }
  | { k: 'enemyDamage'; amount: number; hp: number; source: 'blast' | 'thorns' | 'reflect' | 'burn' }
  | { k: 'status'; target: 'enemy' | 'hero'; id: string; amount: number; total: number }
  | { k: 'statusFail'; id: string; reason: 'immune' | 'stunImmune' }
  | { k: 'statusRemoved'; id: string }
  | { k: 'heroShield'; amount: number; total: number }
  | { k: 'frozen'; amount: number; total: number }
  | { k: 'draw'; count: number }
  | { k: 'cleanse'; count: number }
  | { k: 'spell'; slot: number; text: string; popup: string }
  | { k: 'rune'; uid: number; text: string }
  | { k: 'curse'; uids: number[] }
  | { k: 'enemy'; ev: EnemyEvent }
  | { k: 'action'; type: EnemyActionType }
  | { k: 'hit'; index: number; hits: number; damage: number; blocked: number; taken: number; shieldLeft: number }
  | { k: 'steal'; gold: number }
  | { k: 'stealFailed' }
  | { k: 'silence' }
  | { k: 'drain'; energy: number }
  | { k: 'phaseChange'; ev: PhaseEvent }
  | { k: 'gold'; amount: number }
  | { k: 'growth'; uids: number[] }
  | { k: 'explosion'; id: string; marks: number; effect: BoomEffect }
  | { k: 'marks'; marks: MarksState; delta: number }
  | { k: 'resist'; element: ElementId | null; prev: ElementId | null }
  | { k: 'victory' }
  | { k: 'defeat' };

export type BattlePhase = 'atk' | 'def' | 'enemy' | 'over';

interface RuneState { growth: number; wear: number; cursedUntil: number }

/** Заметка превью: что ляжет и что не сработает (bad — красным). */
export interface PreviewNote { text: string; bad: boolean }

export interface Preview {
  score: PhaseScore;
  cost: number;
  energyLeft: number;
  affordable: boolean;
  /** Атака: добьёт врага. */
  lethal: boolean;
  /** Защита: сколько HP герой потеряет от намерения врага (с этим Щитом). */
  willTake: number;
  heal: number;
  /** Потеря HP при подтверждении (Кровь, заклинания onEnergySpent). */
  hpLoss: number;
  selfLethal: boolean;
  notes: PreviewNote[];
}

const STUN = statusById('stun');
const BURN = statusById('burn');
const HERO_TARGET = new Set(['draw', 'thorns', 'carryShield', 'healPerRune', 'heal', 'cleanse', 'energyNext', 'thornsBurn']);
const statusName = (id: string) => statusById(id)?.name ?? id;

export class Battle {
  readonly enemy: EnemyState;
  readonly deck: BattleDeck;
  hand: Card[] = [];
  turn = 1;
  phase: BattlePhase = 'atk';
  energy = 0;
  carry = 0;
  drained = 0;
  /** Истощение, применённое в этом ходу (бьёт и по запасу Защиты). */
  drainNow = 0;
  /** energyNext: прибавка к запасу в конце хода сверх carryMax. */
  energyNextBonus = 0;
  heroShield = 0;
  frozen = 0;
  nextShield = 0;
  thorns = 0;
  silenced = false;
  pendingSilence = false;
  thornsBurnTurn = false;
  sproutBonus = 0;
  reforgeUsed = 0;
  reforgedThisTurn = false;
  pendingCurse = 0;
  playedThisTurn = new Set<number>();
  stored: Record<string, number> = {};
  /** Стеки заклинаний за бой (addStack, per: "stacks"). */
  stacks: Record<string, number> = {};
  rules: BattleRules;
  damageTaken = 0;
  won = false;
  lost = false;
  /** Итог последней Атаки (для overkill / статистики). */
  lastAttack = 0;
  /** Перебор добивающей Атаки: урон сверх оставшегося HP врага (после его Щита); добивание не Атакой — 0. */
  overkill = 0;
  /** Разные реакции, сыгранные героем за бой (без Одиночной). */
  readonly reactionsPlayed = new Set<string>();
  /** «реакция.фаза» → сколько раз сыграна за бой (без Одиночной) — для Практики. */
  readonly trackPlays = new Map<string, number>();
  /** «реакция.фаза» → порядковый номер последнего розыгрыша (при равенстве Практика берёт сыгранный последним). */
  readonly trackLast = new Map<string, number>();
  private playSeq = 0;
  /** v0.8: взрывов за бой (per battleExplosions). */
  battleBooms = 0;
  /** v0.8: keepMarks сработал в этом ходу (раз, общий для фаз). */
  keepUsedTurn = 0;
  /** v0.8 статистика: урон от взрывов (доля Пара в Атаке + тики Горения Магмы). */
  boomDamage = 0;
  /** v0.8 статистика: часть Горения на враге, наложенная Магмой. */
  private burnFromBooms = 0;
  private readonly rs = new Map<number, RuneState>();
  private readonly turnCount = new Map<string, number>();
  private readonly battleCount = new Map<string, number>();
  private readonly firing = new Set<string>();
  private readonly rnd: () => number;

  constructor(readonly hero: HeroLike, def: EnemyDef, rnd: () => number = Math.random) {
    this.rnd = rnd;
    this.enemy = new EnemyState(def, rnd);
    this.deck = new BattleDeck(hero.deck, rnd);
    this.rules = buildRules(hero.spells);
  }

  // ---------------------------------------------------------------- геттеры

  get spells(): SpellDef[] {
    return this.hero.spells;
  }

  get actEnergy(): number {
    return actOf(this.hero.node).energy;
  }

  get handSize(): number {
    return Math.max(3, PHASES.handSize + this.rules.handSizeDelta);
  }

  /** Предел рун в фазе (4 + maxRunes). */
  get maxRunes(): number {
    return maxRunesOf(this.rules);
  }

  get over(): boolean {
    return this.won || this.lost;
  }

  /** Перестановка/продажа заклинаний пересобирает пассивные правила. */
  refreshRules(): void {
    this.rules = buildRules(this.hero.spells);
  }

  private st(uid: number): RuneState {
    let s = this.rs.get(uid);
    if (!s) { s = { growth: 0, wear: 0, cursedUntil: 0 }; this.rs.set(uid, s); }
    return s;
  }

  isCursed(uid: number): boolean {
    return (this.rs.get(uid)?.cursedUntil ?? 0) >= this.turn;
  }

  runeState(c: Card): RuneBattleState {
    const s = this.st(c.uid);
    return { growth: s.growth, wear: s.wear, cursed: this.isCursed(c.uid) };
  }

  /** Сила руны сейчас (с Ростом и износом). */
  runePowerNow(c: Card): number {
    return runePower(c, this.runeState(c));
  }

  cost(cards: Card[]): number {
    return cards.reduce((s, c) => s + runeCost(c), 0);
  }

  /** Можно ли добавить руну c к выбранным (лимит рун и энергия). */
  canAdd(selected: Card[], c: Card): 'ok' | 'max' | 'energy' {
    if (selected.length >= this.maxRunes) return 'max';
    if (this.cost(selected) + runeCost(c) > this.energy) return 'energy';
    return 'ok';
  }

  get reforgeCost(): number {
    return this.reforgeUsed < REFORGE.freePerBattle ? 0 : REFORGE.cost;
  }

  get canReforge(): boolean {
    return this.phase === 'atk' && !this.reforgedThisTurn && this.reforgeCost <= this.energy && this.hand.length > 0;
  }

  // ---------------------------------------------------------------- старт и начало хода

  start(): BEvent[] {
    const ev: BEvent[] = [];
    this.drawCards(this.handSize, ev, false);
    this.fire('onBattleStart', ev, {});
    this.startTurn(ev);
    return ev;
  }

  private startTurn(ev: BEvent[]): void {
    this.drainNow = this.drained;
    this.energy = Math.max(0, this.actEnergy + this.carry - this.drainNow);
    this.carry = 0;
    this.drained = 0;
    this.heroShield = this.nextShield;
    this.nextShield = 0;
    this.playedThisTurn.clear();
    this.reforgedThisTurn = false;
    this.turnCount.clear();
    this.keepUsedTurn = 0;
    this.phase = 'atk';
    ev.push({ k: 'turnStart', turn: this.turn, energy: this.energy });
    this.fire('onTurnStart', ev, { cond: { enemy: this.enemy.status } });
    this.checkEnd(ev);
  }

  // ---------------------------------------------------------------- Переплавка

  reforge(uids: number[]): BEvent[] {
    const ev: BEvent[] = [];
    const cards = this.hand.filter((c) => uids.includes(c.uid));
    if (!this.canReforge || cards.length < 1 || cards.length > REFORGE.maxRunes) return ev;
    const paid = this.reforgeCost > 0;
    if (paid) {
      this.energy -= this.reforgeCost;
      ev.push({ k: 'energySpent', amount: this.reforgeCost, left: this.energy });
    }
    this.reforgeUsed++;
    this.reforgedThisTurn = true;
    this.hand = this.hand.filter((c) => !uids.includes(c.uid));
    for (const c of cards) this.rs.delete(c.uid);
    this.deck.discard(cards);
    this.drawCards(cards.length, ev, false);
    this.fire('onReforge', ev, {});
    return ev;
  }

  // ---------------------------------------------------------------- подсчёт и превью

  private scoreCtx(phase: Phase, played: Card[], energyLeft: number): ScoreCtx {
    const playedSet = new Set(played.map((c) => c.uid));
    return {
      phase,
      mastery: this.hero.mastery,
      spells: this.spells,
      rules: this.rules,
      enemy: this.enemy.snapshot(),
      enemyShield: this.enemy.shield,
      silenced: this.silenced,
      energyLeft,
      cursedInHand: this.hand.filter((c) => !playedSet.has(c.uid) && this.isCursed(c.uid)).length,
      stored: this.stored,
      rune: (c) => this.runeState(c),
      replayed: (c) => this.playedThisTurn.has(c.uid),
      heroHpRatio: this.hero.hp / Math.max(1, this.hero.maxHp),
      stacks: this.stacks,
      marks: { ...this.enemy.marks },
      resist: this.enemy.resist,
      markLimit: this.enemy.markLimit,
      battleBooms: this.battleBooms,
      keepUsed: this.keepUsedTurn,
      statusSim: (snap, id, amount) => this.statusNext(snap, id, amount).next,
    };
  }

  /** Живое превью фазы для выбранных рун (ничего не меняет). */
  preview(uids: number[]): Preview | null {
    if (this.phase !== 'atk' && this.phase !== 'def') return null;
    const phase = this.phase;
    const played = uids.map((u) => this.hand.find((c) => c.uid === u)).filter((c): c is Card => !!c);
    if (played.length === 0) return null;
    const cost = this.cost(played);
    const energyLeft = this.energy - cost;
    const score = scorePhase(played, this.scoreCtx(phase, played, energyLeft));
    let hpLoss = score.bloodLoss;
    for (const ref of rulesFor(this.spells, 'onEnergySpent', phase)) {
      if (!condOk(ref.rule.if, { enemy: this.enemy.status })) continue;
      for (const a of ref.rule.do) if (a.type === 'loseHp') hpLoss += a.value ?? 0;
    }
    const notes = this.previewNotes(score);
    let lethal = false;
    let willTake = 0;
    let heal = 0;
    if (phase === 'atk') {
      const shield = score.pierce || score.broken > 0 ? 0 : this.enemy.shield;
      lethal = score.total >= shield + this.enemy.hp;
    } else {
      for (const e of score.effects) {
        if (e.type === 'healPerRune') heal += (e.value ?? 0) * (e.elements ?? []).reduce((s, el) => s + score.counts[el], 0);
        if (e.type === 'heal') heal += e.value ?? 0;
      }
      willTake = this.projectIncoming(this.heroShield + score.total, this.boomStunMult(score));
    }
    for (const b of score.booms) if (b.effect.type === 'heal') heal += b.effect.amount;
    return {
      score, cost, energyLeft, affordable: energyLeft >= 0 && played.length <= this.maxRunes,
      lethal, willTake, heal, hpLoss, selfLethal: hpLoss >= this.hero.hp, notes,
    };
  }

  /** Сколько HP заберёт текущее намерение врага при заданной обороне (без смерти врага от Шипов). */
  projectIncoming(shield = this.heroShield, stunMult = this.enemy.stunMult): number {
    const a = this.enemy.intent;
    if (!isDamaging(a)) return 0;
    const per = Math.floor(this.enemy.rawPerHit(a) * stunMult);
    let taken = 0;
    for (let i = 0; i < hitsOf(a); i++) {
      const d = per;
      const b = Math.min(shield, d);
      shield -= b;
      taken += d - b;
    }
    return taken;
  }

  /** Множитель удара врага после взрывов фазы (Гроза ляжет, если враг ещё не Оглушён и нет Стойкости). */
  private boomStunMult(score: PhaseScore): number {
    let m = this.enemy.stunMult;
    let stunned = this.enemy.st('stun') > 0;
    let snap = this.enemy.snapshot();
    for (const b of score.booms) {
      if (b.effect.type !== 'stun') continue;
      const next = this.statusNext(snap, 'stun', 1).next;
      if (!stunned && next > 0) { m = b.effect.mult; stunned = true; }
      snap = { ...snap, stun: next };
    }
    return m;
  }

  private previewNotes(score: PhaseScore): PreviewNote[] {
    const notes: PreviewNote[] = [];
    // v0.8: взрывы («Пар +40» и т. п.) и их неудачи — первыми
    let bsnap = this.enemy.snapshot();
    for (const step of score.steps) {
      if (step.kind !== 'explosion') continue;
      const fx = step.effect;
      if (fx.type === 'status' || fx.type === 'stun') {
        const id = fx.type === 'stun' ? 'stun' : fx.status;
        const r = this.statusNext(bsnap, id, fx.type === 'stun' ? 1 : fx.amount);
        bsnap = { ...bsnap, [id]: r.next };
        if (r.fail) { notes.push({ text: `${step.def.name}: ${STR.v2.willFail}`, bad: true }); continue; }
      }
      notes.push({ text: step.text, bad: false });
    }
    if (score.silenced) return notes;
    const snap = this.enemy.status;
    const sumOf = (els?: string[]) => (els ?? []).reduce((s, el) => s + (score.sums[el as keyof typeof score.sums] ?? 0), 0);
    const fail = (name: string) => notes.push({ text: `${name}: ${STR.v2.willFail}`, bad: true });
    const traitName = (id: string) => this.enemy.traits.map((t) => traitById(t)!).find((t) => t.immune.includes(id))?.name ?? STR.v2.immune;
    for (const e of score.effects) {
      const add = (id: string, v: number) => notes.push({ text: fmt(STR.v2.fxStatus, { name: statusName(id), v }), bad: false });
      switch (e.type) {
        case 'burn': {
          const v = this.enemy.scaleStatus('burn', Math.floor((e.ratio ?? 1) * sumOf(e.elements)) + (this.rules.statusBonus.burn ?? 0));
          if (v <= 0) break;
          if (this.enemy.isImmune('burn')) fail(traitName('burn'));
          else add('burn', v);
          break;
        }
        case 'stun':
          if (e.ifEnemy === 'shieldBroken' && score.broken <= 0) break;
          if (this.enemy.st('stunImmune') > 0) notes.push({ text: `${fmt(STR.v2.stunImmune, { n: this.enemy.st('stunImmune') })}: ${STR.v2.willFail}`, bad: true });
          else notes.push({ text: statusName('stun'), bad: false });
          break;
        case 'vuln':
          if (e.unlessEnemy && (snap[e.unlessEnemy] ?? 0) > 0) break;
          add('vuln', e.count ?? 0);
          break;
        case 'shieldBreak':
          if (score.broken > 0) notes.push({ text: fmt(STR.v2.shieldBreak, { v: score.broken }), bad: false });
          break;
        case 'pierce':
          notes.push({ text: STR.v2.pierce, bad: false });
          break;
        case 'thorns': {
          const v = Math.floor((e.ratio ?? 1) * sumOf(e.elements));
          if (v > 0) notes.push({ text: fmt(STR.v2.fxThorns, { v }), bad: false });
          break;
        }
        case 'draw':
          notes.push({ text: fmt(STR.v2.fxDraw, { v: e.count ?? 0 }), bad: false });
          break;
        case 'carryShield':
          notes.push({ text: fmt(STR.v2.fxFrozen, { v: Math.floor(score.total * (e.ratio ?? 0)) }), bad: false });
          break;
        case 'cleanse':
          notes.push({ text: STR.v2.fxCleanse, bad: false });
          break;
        case 'energyNext':
          notes.push({ text: fmt(STR.v2.fxEnergyNext, { v: e.value ?? 0 }), bad: false });
          break;
      }
    }
    if (score.stoneFrozen > 0) notes.push({ text: fmt(STR.v2.fxFrozen, { v: score.stoneFrozen }), bad: false });
    return notes;
  }

  // ---------------------------------------------------------------- розыгрыш фазы

  /** Подтвердить фазу: 1–maxRunes рун в рамках энергии. Возвращает подсчёт (для анимации) и события. */
  commit(uids: number[]): { score: PhaseScore | null; events: BEvent[] } {
    const ev: BEvent[] = [];
    if (this.phase !== 'atk' && this.phase !== 'def') return { score: null, events: ev };
    const phase = this.phase;
    const played = uids.map((u) => this.hand.find((c) => c.uid === u)).filter((c): c is Card => !!c);
    const cost = this.cost(played);
    if (played.length < PHASES.minRunes || played.length > this.maxRunes || cost > this.energy) return { score: null, events: ev };

    // Оплата: энергия, Кровь, onEnergySpent
    this.energy -= cost;
    ev.push({ k: 'energySpent', amount: cost, left: this.energy });
    const snap = this.enemy.snapshot();
    const score = scorePhase(played, this.scoreCtx(phase, played, this.energy));
    if (score.bloodLoss > 0) this.loseHp(score.bloodLoss, ev);
    this.fire('onEnergySpent', ev, { phase, cond: { enemy: this.enemy.status } });
    if (this.checkEnd(ev)) return { score, events: ev };

    this.notePlay(score, phase);
    const playedSet = new Set(played.map((c) => c.uid));
    this.hand = this.hand.filter((c) => !playedSet.has(c.uid));
    for (const id of score.clearStored) this.stored[id] = 0;
    for (const c of played) this.st(c.uid).growth = 0;

    if (phase === 'atk') {
      if (score.broken > 0) {
        this.enemy.shield = 0;
        ev.push({ k: 'shieldBreak', amount: score.broken });
      }
      const hpBefore = this.enemy.hp;
      const r = this.enemy.takeAttack(score.total, score.pierce);
      if (score.boomPower > 0 && score.track.power > 0) this.boomDamage += Math.floor(r.damage * score.boomPower / score.track.power);
      this.lastAttack = score.total;
      if (this.enemy.isDead) this.overkill = Math.max(0, score.total - r.absorbed - hpBefore);
      ev.push({ k: 'strike', attack: score.total, absorbed: r.absorbed, damage: r.damage, broke: r.broke, pierce: score.pierce, hp: this.enemy.hp });
      if ((snap.vuln ?? 0) > 0 && score.total > 0) this.enemy.setSt('vuln', this.enemy.st('vuln') - 1);
    } else {
      this.heroShield += score.total;
      ev.push({ k: 'heroShield', amount: score.total, total: this.heroShield });
      if (score.stoneFrozen > 0) {
        this.frozen += score.stoneFrozen;
        ev.push({ k: 'frozen', amount: score.stoneFrozen, total: this.frozen });
      }
    }

    this.applyBooms(score, ev);
    this.resolveEffects(score, snap, ev);

    // Заклинания onPhaseEnd (до свойств afterPhase)
    const returnUids: number[] = [];
    const boomIds = score.booms.map((b) => b.id);
    const boomList = score.booms.map((b) => ({ id: b.id, marks: b.marks }));
    this.fire('onPhaseEnd', ev, {
      phase, result: score.total, played, returnUids, contrib: new Map(score.runes.map((r) => [r.card.uid, r.contrib])),
      cond: { reaction: score.reaction.id, runes: score.physical, enemy: score.enemyAfter, echoPlay: score.echoPlay, heroHpRatio: this.hpRatio, ...score.elem,
        booms: boomIds, marks: { ...score.marksAfter } },
      per: { runesPlayed: score.physical, energyLeft: this.energy, enemy: score.enemyAfter, elems: score.elem.elems,
        booms: boomList, marks: { ...score.marksAfter }, battleBooms: this.battleBooms },
    });
    this.afterPhase(phase, played, returnUids, ev);
    for (const c of played) this.playedThisTurn.add(c.uid);
    if (!this.checkEnd(ev)) this.nextPhase(phase, ev);
    return { score, events: ev };
  }

  /** v0.8: эффекты взрывов по порядку шагов; метки врага → итог фазы. */
  private applyBooms(score: PhaseScore, ev: BEvent[]): void {
    const en = this.enemy;
    for (const b of score.booms) {
      ev.push({ k: 'explosion', id: b.id, marks: b.marks, effect: b.effect });
      const fx = b.effect;
      if (fx.type === 'status') {
        const added = this.applyStatus(fx.status, fx.amount, ev);
        if (fx.status === 'burn') this.burnFromBooms += added;
      } else if (fx.type === 'stun') {
        if (this.applyStatus('stun', 1, ev) > 0) en.stunPower = fx.mult;
      } else if (fx.type === 'frozen' && fx.amount > 0) {
        this.frozen += fx.amount;
        ev.push({ k: 'frozen', amount: fx.amount, total: this.frozen });
      } else if (fx.type === 'heal') {
        this.healHero(fx.amount, ev);
      }
    }
    this.battleBooms += score.booms.length;
    this.keepUsedTurn += score.keepUsed;
    const m = score.marksAfter;
    if (m.count !== en.marks.count || m.element !== en.marks.element) {
      const delta = m.element === en.marks.element ? m.count - en.marks.count : m.count;
      en.marks = { ...m };
      ev.push({ k: 'marks', marks: { ...m }, delta });
    }
  }

  /** Статистика розыгрыша для экономики (Разнообразие, Практика). Одиночная (и всё под Немотой) не считается. */
  private notePlay(score: PhaseScore, phase: Phase): void {
    const id = score.reaction.id;
    if (id === 'lone') return;
    this.reactionsPlayed.add(id);
    const key = `${id}.${phase}`;
    this.trackPlays.set(key, (this.trackPlays.get(key) ?? 0) + 1);
    this.trackLast.set(key, ++this.playSeq);
  }

  private get hpRatio(): number {
    return this.hero.hp / Math.max(1, this.hero.maxHp);
  }

  /** Переход после фазы: у Защиты свой запас энергии (9 + 9 за ход); energyCarry добавляет остаток Атаки. */
  private nextPhase(phase: Phase, ev: BEvent[]): void {
    if (phase === 'atk') {
      const left = this.rules.energyCarry ? Math.max(0, this.energy) : 0;
      this.phase = 'def';
      this.energy = Math.max(0, this.actEnergy - this.drainNow) + left;
      if (left > 0) ev.push({ k: 'energy', amount: left, next: false });
    } else {
      this.phase = 'enemy';
    }
  }

  /** Пропустить фазу: ничего не тратится, onPhaseEnd с runes = 0. */
  skip(): BEvent[] {
    const ev: BEvent[] = [];
    if (this.phase !== 'atk' && this.phase !== 'def') return ev;
    const phase = this.phase;
    this.fire('onPhaseEnd', ev, {
      phase, result: 0, played: [], returnUids: [],
      cond: { reaction: null, runes: 0, enemy: this.enemy.snapshot(), heroHpRatio: this.hpRatio, elems: {}, firstElems: [], lastElems: [] },
      per: { runesPlayed: 0, energyLeft: this.energy, enemy: this.enemy.snapshot() },
    });
    if (!this.checkEnd(ev)) this.nextPhase(phase, ev);
    return ev;
  }

  /** Эффекты реакции (раздел 2.8): сначала на врага, затем на героя. */
  private resolveEffects(score: PhaseScore, snap: Record<string, number>, ev: BEvent[]): void {
    if (score.silenced) return;
    const sumOf = (els?: string[]) => (els ?? []).reduce((s, el) => s + (score.sums[el as keyof typeof score.sums] ?? 0), 0);
    const enemyFx = score.effects.filter((e) => !HERO_TARGET.has(e.type));
    const heroFx = score.effects.filter((e) => HERO_TARGET.has(e.type));
    for (const e of enemyFx) this.applyEffect(e, score, snap, ev, sumOf);
    for (const e of heroFx) this.applyEffect(e, score, snap, ev, sumOf);
  }

  private applyEffect(e: ReactionEffect, score: PhaseScore, snap: Record<string, number>, ev: BEvent[], sumOf: (els?: string[]) => number): void {
    const en = this.enemy;
    switch (e.type) {
      case 'burn': {
        const v = Math.floor((e.ratio ?? 1) * sumOf(e.elements));
        if (v > 0) this.applyStatus('burn', v, ev);
        break;
      }
      case 'stun':
        if (e.ifEnemy === 'shieldBroken') { if (score.broken <= 0) break; }
        else if (e.ifEnemy && (snap[e.ifEnemy] ?? 0) <= 0) break;
        this.applyStatus('stun', 1, ev);
        break;
      case 'vuln':
        if (e.unlessEnemy && (snap[e.unlessEnemy] ?? 0) > 0) break;
        this.applyStatus('vuln', e.count ?? 0, ev);
        break;
      case 'burnDecay':
        if (en.st('burn') > 0) en.burnDecay = Math.max(en.burnDecay, e.value ?? 0);
        break;
      case 'burnNoDecay':
        en.burnNoDecay += e.count ?? 0;
        break;
      case 'burnMult':
        if (en.st('burn') > 0) {
          const before = en.st('burn');
          en.setSt('burn', Math.min(BURN?.maxStack ?? 999, Math.floor(before * (e.value ?? 1))));
          ev.push({ k: 'status', target: 'enemy', id: 'burn', amount: en.st('burn') - before, total: en.st('burn') });
        }
        break;
      case 'instantDamage': {
        const src = en.st(e.fromStatus ?? 'burn');
        const dmg = Math.floor((e.ratio ?? 1) * src);
        if (dmg > 0) {
          const d = en.damageDirect(dmg);
          ev.push({ k: 'enemyDamage', amount: d, hp: en.hp, source: 'blast' });
        }
        break;
      }
      case 'removeStatus':
        if (e.status && en.st(e.status) > 0) {
          en.setSt(e.status, 0);
          ev.push({ k: 'statusRemoved', id: e.status });
        }
        break;
      // герой
      case 'draw':
        this.drawCards(e.count ?? 0, ev, true);
        break;
      case 'thorns': {
        const v = Math.floor((e.ratio ?? 1) * sumOf(e.elements));
        if (v > 0) this.heroStatus('thorns', v, ev);
        break;
      }
      case 'carryShield': {
        const v = Math.floor(score.total * Math.min(1, e.ratio ?? 0));
        if (v > 0) {
          this.frozen += v;
          ev.push({ k: 'frozen', amount: v, total: this.frozen });
        }
        break;
      }
      case 'healPerRune': {
        const n = (e.elements ?? []).reduce((s, el) => s + score.counts[el], 0);
        if (n > 0) this.healHero((e.value ?? 0) * n, ev);
        break;
      }
      case 'heal':
        this.healHero(e.value ?? 0, ev);
        break;
      case 'cleanse': {
        let n = 0;
        for (const c of this.hand) if (this.isCursed(c.uid)) { this.st(c.uid).cursedUntil = 0; n++; }
        ev.push({ k: 'cleanse', count: n });
        break;
      }
      case 'energyNext':
        this.energyNextBonus += e.value ?? 0;
        ev.push({ k: 'energy', amount: e.value ?? 0, next: true });
        break;
      case 'thornsBurn':
        this.thornsBurnTurn = true;
        break;
      // подсчётные (уже учтены в scorePhase): shieldBreak, pierce, shieldMult, runePowerMult, attackMultIf, breakBonus
    }
  }

  /** Наложить статус на врага по правилам statuses.json (stack, maxStack, иммунитеты, Стойкость). */
  /** Итог наложения статуса врага на снимок snap (без побочных эффектов): иммунитеты, statusBonus, ослабление, Стойкость, стек. */
  statusNext(snap: Record<string, number>, id: string, amount: number): { next: number; fail?: 'immune' | 'stunImmune' } {
    const def = statusById(id);
    const cur = snap[id] ?? 0;
    if (!def || def.on === 'hero') return { next: cur };
    const en = this.enemy;
    if (en.isImmune(id)) return { next: cur, fail: 'immune' };
    if (id !== 'stun') amount += this.rules.statusBonus[id] ?? 0;
    if (amount <= 0) return { next: cur };
    amount = en.scaleStatus(id, amount);
    if (id === 'stun') {
      if ((snap.stunImmune ?? 0) > 0) return { next: cur, fail: 'stunImmune' };
      if (cur > 0) return { next: cur };
    }
    let next = cur;
    if (def.stack === 'add') next = Math.min(def.maxStack, cur + amount);
    else if (def.stack === 'max') next = Math.max(cur, Math.min(def.maxStack, amount));
    else if (cur <= 0) next = Math.min(def.maxStack, amount);
    return { next };
  }

  private applyStatus(id: string, amount: number, ev: BEvent[]): number {
    const def = statusById(id);
    if (!def) return 0;
    if (def.on === 'hero') return this.heroStatus(id, amount, ev);
    const en = this.enemy;
    const cur = en.st(id);
    const r = this.statusNext(en.status, id, amount);
    if (r.fail) {
      ev.push({ k: 'statusFail', id, reason: r.fail });
      return 0;
    }
    const next = r.next;
    if (next === cur) return 0;
    en.setSt(id, next);
    ev.push({ k: 'status', target: 'enemy', id, amount: next - cur, total: next });
    this.fire('onStatusApplied', ev, { cond: { status: id, enemy: en.status } });
    return next - cur;
  }

  private heroStatus(id: string, amount: number, ev: BEvent[]): number {
    if (amount <= 0) return 0;
    amount += this.rules.statusBonus[id] ?? 0;
    const max = statusById(id)?.maxStack ?? 999;
    if (id !== 'thorns') return 0;
    const total = this.thorns = Math.min(max, this.thorns + amount);
    ev.push({ k: 'status', target: 'hero', id, amount, total });
    this.fire('onStatusApplied', ev, { cond: { status: id, enemy: this.enemy.status } });
    return amount;
  }

  private healHero(n: number, ev: BEvent[]): void {
    if (n <= 0) return;
    const d = this.hero.heal(n);
    if (d !== 0) ev.push({ k: 'heroHp', delta: d });
  }

  private loseHp(n: number, ev: BEvent[]): void {
    if (n <= 0) return;
    const d = this.hero.heal(-n);
    this.damageTaken += -d;
    ev.push({ k: 'heroHp', delta: d });
  }

  /** Свойства afterPhase: Тлеющая возвращается, затем Петля времени, затем добор Побега, затем Искра. */
  private afterPhase(phase: Phase, played: Card[], returnUids: number[], ev: BEvent[]): void {
    const back: Card[] = [];
    const discard: Card[] = [];
    let sprout = 0;
    let spark = 0;
    const smolder = propById('smolder');
    const wearStep = this.rules.propParam.smolder?.wear ?? smolder?.wear ?? 2;
    const sproutDraw = this.rules.propParam.sprout?.draw ?? propById('sprout')?.draw ?? 1;
    for (const c of played) {
      const s = this.st(c.uid);
      const cursed = this.isCursed(c.uid);
      if (!cursed && c.props.includes('sprout')) sprout += sproutDraw;
      if (!cursed && c.props.includes('spark')) spark += propById('spark')?.energy ?? 1;
      if (!cursed && c.props.includes('smolder')) {
        s.wear += wearStep;
        if (runePower(c, this.runeState(c)) > 0) {
          back.push(c);
          ev.push({ k: 'rune', uid: c.uid, text: STR.v2.fxReturn });
          continue;
        }
        s.wear = 0;
      }
      if (returnUids.includes(c.uid)) {
        back.push(c);
        ev.push({ k: 'rune', uid: c.uid, text: STR.v2.fxReturn });
        continue;
      }
      discard.push(c);
    }
    // Проклятие сыгранной руны снимается вместе с уходом из руки
    for (const c of discard) { const s = this.st(c.uid); s.cursedUntil = 0; s.growth = 0; }
    this.deck.discard(discard);
    this.hand.push(...back);
    if (sprout > 0) {
      if (phase === 'atk') this.drawCards(sprout, ev, true);
      else this.sproutBonus += sprout;
    }
    if (spark > 0) {
      this.energy += spark;
      ev.push({ k: 'energy', amount: spark, next: false });
    }
  }

  private drawCards(n: number, ev: BEvent[], announce: boolean): Card[] {
    if (n <= 0) return [];
    const cards = this.deck.draw(n);
    for (const c of cards) { const s = this.st(c.uid); s.growth = 0; s.cursedUntil = 0; }
    this.hand.push(...cards);
    if (announce && cards.length > 0) ev.push({ k: 'draw', count: cards.length });
    return cards;
  }

  // ---------------------------------------------------------------- ход врага, тики, конец хода

  /** Ход врага → Тики → конец хода → начало следующего хода. */
  finishTurn(): BEvent[] {
    const ev: BEvent[] = [];
    if (this.over) return ev;
    if (this.phase === 'atk' || this.phase === 'def') this.phase = 'enemy';
    this.enemyAct(ev);
    if (this.checkEnd(ev)) return ev;
    this.ticks(ev);
    if (this.checkEnd(ev)) return ev;
    this.endTurn(ev);
    return ev;
  }

  private enemyAct(ev: BEvent[]): void {
    const en = this.enemy;
    for (const e of en.beginAct()) ev.push({ k: 'enemy', ev: e });
    const a: EnemyAction = en.intent;
    ev.push({ k: 'action', type: a.type });
    if (isDamaging(a)) {
      const hits = hitsOf(a);
      let takenTotal = 0;
      for (let i = 0; i < hits; i++) {
        const d = en.strikeDamage(a);
        const blocked = Math.min(this.heroShield, d);
        this.heroShield -= blocked;
        const taken = d - blocked;
        takenTotal += taken;
        if (taken > 0) { this.hero.heal(-taken); this.damageTaken += taken; }
        ev.push({ k: 'hit', index: i, hits, damage: d, blocked, taken, shieldLeft: this.heroShield });
        if (this.thorns > 0) {
          const t = en.damageDirect(this.thorns);
          ev.push({ k: 'enemyDamage', amount: t, hp: en.hp, source: 'thorns' });
          this.fire('onThorns', ev, { cond: { enemy: en.status } });
          if ((this.thornsBurnTurn || this.rules.thornsBurn) && !en.isDead) this.applyStatus('burn', this.thorns, ev);
        }
        this.fire('onEnemyHit', ev, { cond: { blocked, enemy: en.status }, blocked });
        if (en.isDead || this.hero.hp <= 0) return;
      }
      if (a.type === 'curse') this.pendingCurse = Math.max(0, a.count ?? 0);
      if (a.type === 'steal') {
        if (takenTotal > 0) {
          const g = Math.min(Math.max(0, this.hero.gold), a.gold ?? 0);
          this.hero.gold -= g;
          ev.push({ k: 'steal', gold: g });
        } else ev.push({ k: 'stealFailed' });
      }
      if (a.type === 'silence') { this.pendingSilence = true; ev.push({ k: 'silence' }); }
      if (a.type === 'drain') {
        this.drained = Math.min(statusById('drained')?.maxStack ?? 3, this.drained + (a.energy ?? 0));
        ev.push({ k: 'drain', energy: a.energy ?? 0 });
      }
    } else {
      if (a.type === 'curse') this.pendingCurse = Math.max(0, a.count ?? 0);
      for (const e of en.applyInstant(a)) ev.push({ k: 'enemy', ev: e });
    }
    en.endAct();
    this.fire('onEnemyTurnEnd', ev, { cond: { enemy: en.status }, heroShieldLeft: this.heroShield });
  }

  private ticks(ev: BEvent[]): void {
    const en = this.enemy;
    const n = en.st('burn');
    if (n > 0) {
      const d = en.damageDirect(n);
      this.boomDamage += Math.floor(d * Math.min(1, this.burnFromBooms / n));
      ev.push({ k: 'enemyDamage', amount: d, hp: en.hp, source: 'burn' });
      this.fire('onBurnTick', ev, { cond: { enemy: en.status } });
      if (en.isDead) return;
      if (en.burnNoDecay > 0) en.burnNoDecay--;
      else {
        const f = Math.max(BURN?.decayFactor ?? 0.5, this.rules.burnDecayFactor ?? 0, en.burnDecay);
        const next = f >= 1 ? n : Math.floor(n * f);
        en.setSt('burn', next);
        this.burnFromBooms = Math.floor(Math.min(this.burnFromBooms, n) * (next / n));
        if (next <= 0) ev.push({ k: 'statusRemoved', id: 'burn' });
      }
    }
    // v0.8: Зыбкий теряет метки после Горения
    const decay = en.traitSum('markDecay');
    if (decay > 0) {
      const d = en.shiftMarks(-decay);
      if (d !== 0) ev.push({ k: 'marks', marks: { ...en.marks }, delta: d });
    }
    en.setSt('stunImmune', en.st('stunImmune') - 1);
    if (en.stunFired) {
      en.stunFired = false;
      en.setSt('stunImmune', this.rules.stunImmuneTurns ?? STUN?.immuneTurns ?? 2);
    }
    this.thorns = 0;
    this.heroShield = 0;
    this.nextShield = this.frozen;
    this.frozen = 0;
    this.thornsBurnTurn = false;
    // Рост: руны в руке +1 (не больше +4)
    const g = propById('growth');
    const grown: number[] = [];
    for (const c of this.hand) {
      if (!c.props.includes('growth') || this.isCursed(c.uid)) continue;
      const s = this.st(c.uid);
      const nv = Math.min(g?.max ?? 4, s.growth + (g?.perTurn ?? 1));
      if (nv !== s.growth) { s.growth = nv; grown.push(c.uid); }
    }
    if (grown.length) ev.push({ k: 'growth', uids: grown });
    this.silenced = this.pendingSilence;
    this.pendingSilence = false;
    // Проклятия, наложенные в прошлом ходу (и свечой — в этом), снимаются
    for (const c of this.hand) { const s = this.st(c.uid); if (s.cursedUntil > 0 && s.cursedUntil <= this.turn) s.cursedUntil = 0; }
  }

  private endTurn(ev: BEvent[]): void {
    this.fire('onTurnEnd', ev, { per: { energyLeft: this.energy } });
    this.carry = Math.min(ENERGY.carryMax, this.energy) + this.energyNextBonus;
    this.energyNextBonus = 0;
    const need = this.handSize + this.sproutBonus - this.hand.length;
    this.sproutBonus = 0;
    this.drawCards(need, ev, false);
    if (this.pendingCurse > 0) {
      this.curseRunes(this.pendingCurse, this.turn + 1, ev);
      this.pendingCurse = 0;
    }
    const prevResist = this.enemy.resist;
    const ph = this.enemy.endTurn();
    if (ph) ev.push({ k: 'phaseChange', ev: ph });
    if (this.enemy.resist !== prevResist) ev.push({ k: 'resist', element: this.enemy.resist, prev: prevResist });
    this.turn++;
    this.startTurn(ev);
  }

  /** Проклясть count случайных непроклятых рун руки без Оберега; проклятие живёт до Тиков хода until. */
  private curseRunes(count: number, until: number, ev: BEvent[]): void {
    const cand = this.hand.filter((c) => !this.isCursed(c.uid) && !c.props.includes('ward')).map((c) => c.uid);
    const uids = pickCurseTargets(cand, count, this.rnd);
    for (const u of uids) this.st(u).cursedUntil = until;
    if (uids.length) ev.push({ k: 'curse', uids });
  }

  private checkEnd(ev: BEvent[]): boolean {
    if (this.over) return true;
    if (this.enemy.isDead) {
      this.won = true;
      this.phase = 'over';
      ev.push({ k: 'victory' });
      return true;
    }
    if (this.hero.hp <= 0) {
      this.lost = true;
      this.phase = 'over';
      ev.push({ k: 'defeat' });
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- движок правил (крючки с побочными эффектами)

  private fire(hook: SpellHook, ev: BEvent[], o: {
    phase?: Phase; cond?: CondCtx; per?: PerCtx; result?: number; played?: Card[]; returnUids?: number[];
    contrib?: Map<number, number>; blocked?: number; heroShieldLeft?: number;
  }): void {
    for (const ref of rulesFor(this.spells, hook, o.phase)) {
      if (this.firing.has(ref.key)) continue; // защита от рекурсии onStatusApplied
      if (!condOk(ref.rule.if, o.cond ?? {})) continue;
      const lim = ref.rule.limit;
      if (lim?.perTurn !== undefined && (this.turnCount.get(ref.key) ?? 0) >= lim.perTurn) continue;
      if (lim?.perBattle !== undefined && (this.battleCount.get(ref.key) ?? 0) >= lim.perBattle) continue;
      this.turnCount.set(ref.key, (this.turnCount.get(ref.key) ?? 0) + 1);
      this.battleCount.set(ref.key, (this.battleCount.get(ref.key) ?? 0) + 1);
      this.firing.add(ref.key);
      try {
        for (const a of ref.rule.do) this.exec(ref, a, ev, o);
      } finally {
        this.firing.delete(ref.key);
      }
    }
  }

  private exec(ref: RuleRef, a: SpellAction, ev: BEvent[], o: {
    per?: PerCtx; result?: number; played?: Card[]; returnUids?: number[]; contrib?: Map<number, number>; blocked?: number; heroShieldLeft?: number;
  }): void {
    const say = (text: string) => ev.push({ k: 'spell', slot: ref.slot, text, popup: spellPopup(ref.spell) || text });
    const per: PerCtx = { ...o.per, spellsRight: Math.max(0, this.spells.length - 1 - ref.slot), stored: this.stored[ref.spell.id] ?? 0,
      cursedInHand: this.hand.filter((c) => this.isCursed(c.uid)).length, spellCount: this.spells.length, stacks: this.stacks[ref.spell.id] ?? 0 };
    switch (a.type) {
      case 'applyStatus': {
        if (!a.status) break;
        const v = perValue({ ...a, value: a.amount ?? a.value }, per);
        if (v <= 0) break;
        say(fmt(STR.v2.fxStatus, { name: statusName(a.status), v }));
        this.applyStatus(a.status, v, ev);
        break;
      }
      case 'burnTick': {
        const n = this.enemy.st('burn');
        if (n <= 0 || this.enemy.isDead) break;
        const d = this.enemy.damageDirect(n);
        say(fmt(STR.v2.fxTick, { v: d }));
        ev.push({ k: 'enemyDamage', amount: d, hp: this.enemy.hp, source: 'burn' });
        this.fire('onBurnTick', ev, { cond: { enemy: this.enemy.status } });
        if (a.decay) this.enemy.setSt('burn', Math.floor(n * Math.max(BURN?.decayFactor ?? 0.5, this.rules.burnDecayFactor ?? 0)));
        break;
      }
      case 'carryShield': {
        const v = Math.floor((o.result ?? 0) * Math.min(1, a.ratio ?? 0));
        if (v <= 0) break;
        this.frozen += v;
        say(fmt(STR.v2.fxFrozen, { v }));
        ev.push({ k: 'frozen', amount: v, total: this.frozen });
        break;
      }
      case 'damageEnemy': {
        const v = Math.floor((a.from === 'result' ? o.result ?? 0 : o.blocked ?? 0) * (a.ratio ?? 0));
        if (this.enemy.isDead) break;
        if (v <= 0) break;
        const d = this.enemy.damageDirect(v);
        say(fmt(STR.v2.fxReflect, { v: d }));
        ev.push({ k: 'enemyDamage', amount: d, hp: this.enemy.hp, source: 'reflect' });
        break;
      }
      case 'storePower': {
        const v = Math.min(a.max ?? Infinity, Math.floor((o.heroShieldLeft ?? 0) * (a.ratio ?? 0)));
        this.stored[ref.spell.id] = Math.max(0, v);
        if (v > 0) say(fmt(STR.v2.spellStored, { v }));
        break;
      }
      case 'clearStored':
        this.stored[ref.spell.id] = 0;
        break;
      case 'addStack':
        this.stacks[ref.spell.id] = (this.stacks[ref.spell.id] ?? 0) + (a.count ?? 1);
        break;
      case 'returnRune': {
        const played = (o.played ?? []).filter((c) => !this.isCursed(c.uid) && !c.props.includes('smolder'));
        if (!played.length || !o.returnUids) break;
        // сильнейшая по вкладу; при равенстве — левее
        const val = (c: Card) => o.contrib?.get(c.uid) ?? this.runePowerNow(c);
        let best = played[0];
        for (const c of played) if (val(c) > val(best)) best = c;
        o.returnUids.push(best.uid);
        say(STR.v2.fxReturn);
        break;
      }
      case 'draw': {
        const got = this.drawCards(a.count ?? 0, ev, true);
        if (got.length) say(fmt(STR.v2.fxDraw, { v: got.length }));
        break;
      }
      case 'energyNow': {
        const v = a.value ?? 0;
        this.energy = Math.max(0, this.energy + v);
        say(fmt(STR.v2.fxEnergy, { v }));
        ev.push({ k: 'energy', amount: v, next: false });
        break;
      }
      case 'energyNext': {
        const v = a.value ?? 0;
        this.energyNextBonus += v;
        say(fmt(STR.v2.fxEnergyNext, { v }));
        break;
      }
      case 'loseHp':
        say(fmt(STR.v2.hpLoss, { v: a.value ?? 0 }));
        this.loseHp(a.value ?? 0, ev);
        break;
      case 'gold': {
        const g = a.value ?? 0;
        this.hero.gold = Math.max(0, this.hero.gold + g);
        say(fmt(STR.v2.fxGold, { v: g }));
        ev.push({ k: 'gold', amount: g });
        break;
      }
      case 'heal':
        if ((a.value ?? 0) > 0) say(fmt(STR.v2.fxHeal, { v: a.value ?? 0 }));
        this.healHero(a.value ?? 0, ev);
        break;
      case 'curseHand':
        say(STR.v2.fxCurse);
        this.curseRunes(a.count ?? 1, this.turn, ev);
        break;
    }
  }
}
