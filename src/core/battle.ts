import { ASGAL, ELEMENT_ORDER, BURN_TURNS, ENERGY, MASTERY, PHASES, REFORGE, STR, actOf, statusById, traitById, woundOf } from './data';
import { curioById, type CurioDef } from './curios';
import { BattleDeck } from './deck';
import { EnemyState, hitsOf, isDamaging, pickCurseTargets, type EnemyEvent, type PhaseEvent } from './enemyAI';
import { fmt } from './format';
import { bump, type Counts } from './tally';
import { type PhaseFx, type PhaseScore, type ScoreCtx, fxText, runeCost, scorePhase } from './scoring';
import { type BattleRules, type CondCtx, type Past, type PerCtx, newPast, roundOf, rowOf, type RuleRef, buildRules, condOk, counterText, maxRunesOf, perCount, perValue, rulesFor, spellPopup } from './spells';
import type { Card, ElementId, EnemyAction, GlowId, EnemyActionType, EnemyDef, Phase, SpellAction, SpellDef, SpellHook, SpellRule, Vow } from './types';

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
  /** Накопления джокеров за забег (addMemory): id → count. */
  memory?: Record<string, number>;
  /** Герой только что спасён фонарём и ещё не подлечился (условие heroHpBelow не срабатывает). */
  rescued?: boolean;
  /** Диковинки в слотах. */
  curios?: string[];
  /** Руны Света и Тьмы, собранные за забег: каждая играется раз за бой. */
  glows?: GlowId[];
  heal(n: number): number;
  /** Счетчики дел забега (core/unlocks.ts). */
  tally?: { deeds: Counts; cleanRow?: number };
  /** Стихия, от которой герой отказался; нарушить слово: какие слоты почернели. */
  vowEl?: ElementId | null;
  breakVow?(v: Vow): number[];
}

export type BEvent =
  | { k: 'turnStart'; turn: number; energy: number }
  | { k: 'energySpent'; amount: number; left: number }
  | { k: 'energy'; amount: number; next: boolean }
  | { k: 'heroHp'; delta: number; hp?: number }
  | { k: 'strike'; attack: number; absorbed: number; damage: number; broke: boolean; hp: number }
  | { k: 'enemyDamage'; amount: number; hp: number; source: 'bolt' | 'thorns' | 'reflect' | 'burn' | 'blast' }
  | { k: 'status'; target: 'enemy' | 'hero'; id: string; amount: number; total: number }
  | { k: 'statusFail'; id: string; reason: 'immune' }
  | { k: 'statusRemoved'; id: string }
  | { k: 'heroShield'; amount: number; total: number }
  | { k: 'frozen'; amount: number; total: number }
  | { k: 'draw'; count: number }
  | { k: 'spell'; slot: number; text: string; popup: string }
  /** Джокеры, усилившие друг друга в этой фазе (слоты слева направо). */
  | { k: 'chain'; slots: number[] }
  | { k: 'rune'; uid: number; text: string }
  | { k: 'curse'; uids: number[] }
  /** Темнота спрятала руны; пусто - руна Огня их открыла. */
  | { k: 'dark'; uids: number[]; by: string }
  /** Огней в зале осталось left; back - зажег фонарь. */
  | { k: 'dusk'; left: number; back?: boolean }
  | { k: 'enemy'; ev: EnemyEvent }
  | { k: 'action'; type: EnemyActionType; by: string[] }
  /** Вечный дозор: враг встал; подготовка удара сорвана; пассивка name сработала. */
  | { k: 'rise'; hp: number } | { k: 'snap' } | { k: 'foe'; name: string; text?: string }
  | { k: 'hit'; index: number; hits: number; damage: number; blocked: number; taken: number; shieldLeft: number; hp?: number }
  /** Удар index из hits прошел мимо: Туман бросает на каждый удар отдельно. */
  | { k: 'miss'; index: number; hits: number }
  | { k: 'double'; total: number }
  | { k: 'nextAtk'; value: number }
  | { k: 'steal'; gold: number; by?: string }
  | { k: 'stealFailed' }
  | { k: 'silence' }
  | { k: 'drain'; energy: number }
  /** Артефакт молчит (Дурной глаз, Печать молчания); slot −1 — снова говорит. */
  | { k: 'mute'; slot: number }
  | { k: 'phaseChange'; ev: PhaseEvent }
  | { k: 'roots'; uids: number[]; by: string }
  | { k: 'words'; energy: number }
  | { k: 'gold'; amount: number }
  /** Герой нарушил слово: артефакт в слоте почернел. */
  | { k: 'vow'; slot: number }
  | { k: 'curio'; id: string }
  /** Асгал: руны героя (uid) выбили руны врага (номера в руке); taken - эти руны он унес до конца боя. */
  | { k: 'knock'; pairs: { uid: number; foe: number }[]; taken: boolean }
  /** Враг взял новую руку; показал шаги; герой попал в шаг или сбился; враг остался без рун и пропускает ход. */
  | { k: 'hand' } | { k: 'steps'; els: ElementId[] } | { k: 'danced'; right: boolean } | { k: 'disarmed' }
  /** Герой загорелся от Магмы врага (hp за ход, turns ходов) или горит. */
  | { k: 'scald'; hp: number; turns: number }
  /** Из колоды пришли руны Света и Тьмы; герой сыграл Тьму или ждал под ней (n - пропусков подряд, 0 - туман ушел в удар); сыгран Свет. */
  | { k: 'glow'; got: GlowId[] } | { k: 'gloom'; n: number } | { k: 'aura' }
  | { k: 'resist'; element: ElementId | null; prev: ElementId | null }
  | { k: 'victory' }
  | { k: 'defeat' };

/** Точный снимок боя (JSON): поля Battle, где Map и Set — массивы, руны — uid. */
export interface BattleSnap {
  fields: Record<string, unknown>;
  maps: Record<string, [unknown, unknown][]>;
  made: [string, string[]][];
  reactionsPlayed: string[];
  hand: number[];
  pile: number[];
  discard: number[];
  enemy: Record<string, unknown>;
  rng?: number;
}

const SNAP_MAPS = ['trackPlays', 'trackLast', 'curses', 'turnCount', 'battleCount'] as const;
/** Не поля состояния: ссылки, пересобираемое и то, что сохраняется отдельно. */
const SNAP_SKIP = new Set<string>(['hero', 'enemy', 'deck', 'rules', 'rnd', 'rng', 'firing', 'hand', 'made', 'reactionsPlayed', ...SNAP_MAPS]);

/** ГПСЧ боя с видимым состоянием: после «Продолжить» туман и добор выпадут так же, как выпали бы без выхода. */
export class BattleRng {
  constructor(public state = Math.floor(Math.random() * 0x7fffffff)) {}
  readonly next = (): number => {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type BattlePhase = 'atk' | 'def' | 'enemy' | 'over';

/** Заметка превью: что ляжет и что не сработает (bad — красным). */
export interface PreviewNote { told?: boolean; text: string; bad: boolean }

export interface Preview {
  score: PhaseScore;
  cost: number;
  energyLeft: number;
  affordable: boolean;
  /** Атака: добьёт врага. */
  lethal: boolean;
  /** Защита: сколько HP герой потеряет от намерения врага (с этим Щитом), если враг не промахнётся. */
  willTake: number;
  /** Удар смертелен, но враг падет вместе с ним: победа с 1 HP. */
  standing: boolean;
  /** Туман: шанс промаха врага, % (0 — нет). */
  dodge: number;
  heal: number;
  /** Потеря HP при подтверждении (заклинания onEnergySpent). */
  hpLoss: number;
  selfLethal: boolean;
  /** Среди выбранных есть руна, спрятанная темнотой: итог игроку не показываем. */
  blind: boolean;
  notes: PreviewNote[];
  /** Асгал, Атака: какие руны врага она выбьет (номера в руке) и чем он тогда ответит: удар или Щит. null - рук нет. */
  knocks: number[];
  foeAfter: number | null;
}

/** Доля итога фазы, с которой взаимное усиление двух джокеров заметно. */
const CHAIN_SHARE = 0.08;

/** Что правило создаёт для других джокеров. */
const madeBy = (rule: SpellRule): string[] => rule.do.flatMap((a) =>
  a.type === 'applyStatus' && a.status ? [a.status] : a.type === 'loseHp' ? ['wound'] : a.type === 'curseHand' ? ['curse'] : a.type === 'heal' ? ['heal'] : a.type === 'nextAtk' ? ['charge'] : []);

/** Чем правило пользуется. */
const usedBy = (rule: SpellRule): string[] => [
  ...(rule.if?.enemyAny ?? []), ...(rule.if?.hurt ? ['wound'] : []), ...(rule.if?.cursedMin || rule.if?.cursedHand ? ['curse'] : []),
  ...rule.do.flatMap((a) => (a.type === 'burnTick' ? ['burn'] : a.per === 'missingHp' ? ['wound'] : a.per === 'cursedInHand' ? ['curse'] : a.per === 'healed' ? ['heal'] : [])),
];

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
  /** Руны, которые в этот ход держат корни. */
  held: number[] = [];
  /** Лучший удар героя в этом бою. */
  private bestHit = 0;
  /** Память о прошлых фазах и ходах (артефакты Асгала). */
  past: Past = newPast();
  /** В этот ход уже была реакция. */
  private reacted = false;
  /** Невыпавший снег: сколько ударит в начале следующего хода. */
  snow = 0;
  /** Боль на потом: урон сквозь Щит, который придет на следующем ходу врага, и удар, от которого он остался. */
  pain = { raw: 0, base: 0 };
  /** Вежливый туман: на сколько % ослабнет следующая атака врага. */
  private hush = 0;
  /** Итоги прошлых Атак (последние три). */
  private strikes: number[] = [];
  /** Стихии рун, сыгранных за этот ход. */
  private turnEls: ElementId[] = [];
  /** Истощение, применённое в этом ходу (бьёт и по запасу Защиты). */
  drainNow = 0;
  /** energyNext: прибавка к запасу в конце хода сверх carryMax. */
  energyNextBonus = 0;
  /** Руны Света и Тьмы: еще в колоде (на какой по счету руне придут) и уже на руках. Место в руке не занимают. */
  glowPile: { id: GlowId; at: number }[] = [];
  glowHand: GlowId[] = [];
  private drawn = 0;
  /** Тьма: сколько Атак подряд герой под ней пропустил (0 - тумана нет). */
  gloom = 0;
  heroShield = 0;
  frozen = 0;
  /** Стоячая вода: сколько Щита пришло с прошлого хода (в конце этого он гаснет) и сколько поставлено сейчас. */
  oldShield = 0;
  newShield = 0;
  nextShield = 0;
  thorns = 0;
  silenced = false;
  pendingSilence = false;
  /** Туман этого хода: шанс, что враг пропустит атаку, %. */
  fog = 0;
  /** Магма в Защите: Горение тому, кто ударит в этом ходу (N за ход). */
  burnGuard = 0;
  /** Заряд следующей Атаки, % (Вспышка в Защите, Приливное зеркало). */
  nextAtk = 0;
  /** Реакция прошлой фазы (null — не было или фаза пропущена). */
  lastReaction: string | null = null;
  /** Стихии рун прошлой фазы (пропуск — пусто). */
  lastElems: ElementId[] = [];
  /** Одинаковых реакций подряд, включая последнюю. */
  streak = 0;
  /** Герой терял HP после прошлой Атаки. */
  hurt = false;
  /** Герой горит от Магмы врага: HP за ход и сколько ходов осталось. */
  scald = { hp: 0, left: 0 };
  /** Прошлая Атака: реакция и стихия первой руны (пассивки, которые её помнят). */
  lastAtk: { reaction: string | null; element: ElementId | null } = { reaction: null, element: null };
  /** Артефакт, который сейчас молчит из-за пассивки врага. */
  mutedId: string | null = null;
  /** Сыграно Атак за бой. */
  attacks = 0;
  /** Вылечено HP за бой. */
  /** Проверка по ссылке беты: любая Атака убивает. */
  oneHit = false;
  /** Сколько HP пытались вылечить за бой, вместе с лишним. */
  healed = 0;
  /** Кто из джокеров создал то, чем пользуются другие (Горение, Яд, рана, проклятие…): что → id. */
  private readonly made = new Map<string, Set<string>>();
  /** Шипы, которые держатся до конца боя (Терновая изгородь). */
  thornsBase = 0;
  /** Горение в этот ход не слабеет (Урна с пеплом). */
  burnHeld = false;
  /** Уровни реакций, набранные за бой (Наставник). */
  readonly raised: Record<string, number> = {};
  /** Пар стихий за бой (Грозовой барабан). */
  battlePairs = 0;
  reforgeUsed = 0;
  reforgedThisTurn = false;
  pendingCurse = 0;
  stored: Record<string, number> = {};
  /** Стеки заклинаний за бой (addStack, per: "stacks"). */
  stacks: Record<string, number> = {};
  rules: BattleRules;
  damageTaken = 0;
  won = false;
  lost = false;
  /** Где пал герой: фаза, посреди хода врага (act), на тиках или в самом начале хода. Отсюда бой продолжит revive(). */
  private lostAt: Phase | 'act' | 'ticks' | 'start' = 'act';
  /** Итог последней Атаки (для overkill / статистики). */
  lastAttack = 0;
  /** Перебор добивающей Атаки: урон сверх оставшегося HP врага (после его Щита); добивание не Атакой — 0. */
  overkill = 0;
  /** Разные реакции, сыгранные героем за бой. */
  readonly reactionsPlayed = new Set<string>();
  /** Реакция → сколько раз сыграна за бой — для Практики и «каждая третья Магма». */
  readonly trackPlays = new Map<string, number>();
  /** Реакция → порядковый номер последнего розыгрыша (при равенстве Практика берёт сыгранный последним). */
  readonly trackLast = new Map<string, number>();
  private playSeq = 0;
  /** Идёт действие врага: сила его ударов уже решена. */
  private acting = false;
  /** Проклятые руны: uid → последний ход проклятия. */
  private readonly curses = new Map<number, number>();
  /** Руны, спрятанные темнотой в этом ходу (uid): видна только цена. */
  dark: number[] = [];
  /** Сколько огней зала уже погасло. */
  burnt = 0;
  private readonly turnCount = new Map<string, number>();
  private readonly battleCount = new Map<string, number>();
  private readonly firing = new Set<string>();
  private readonly rnd: () => number;
  private readonly rng?: BattleRng;

  constructor(readonly hero: HeroLike, def: EnemyDef, rnd: (() => number) | BattleRng = Math.random) {
    this.rng = rnd instanceof BattleRng ? rnd : undefined;
    rnd = rnd instanceof BattleRng ? rnd.next : rnd;
    this.rnd = rnd;
    this.enemy = new EnemyState(def, rnd);
    this.deck = new BattleDeck(hero.deck, rnd);
    this.glowPile = (hero.glows ?? []).map((id) => ({ id, at: Math.floor(rnd() * hero.deck.length * 0.75) }));
    this.rules = buildRules(hero.spells);
    this.refreshRules();
    this.syncBoost();
  }

  // ---------------------------------------------------------------- сохранение

  snapshot(): BattleSnap {
    const self = this as unknown as Record<string, unknown>;
    const fields = Object.fromEntries(Object.entries(self).filter(([k]) => !SNAP_SKIP.has(k)));
    return {
      fields: structuredClone(fields), maps: Object.fromEntries(SNAP_MAPS.map((k) => [k, [...this[k]]])),
      made: [...this.made].map(([k, v]) => [k, [...v]]), reactionsPlayed: [...this.reactionsPlayed],
      hand: this.hand.map((c) => c.uid), ...this.deck.piles(), enemy: this.enemy.save(), rng: this.rng?.state,
    };
  }

  /** Бой со снимка: тот же ход, рука, статусы и удача. Руны — те же объекты, что в колоде героя. */
  static restore(hero: HeroLike, def: EnemyDef, s: BattleSnap): Battle {
    const b = new Battle(hero, def, new BattleRng(s.rng));
    const byUid = new Map(hero.deck.map((c) => [c.uid, c]));
    const cards = (uids: number[]): Card[] => uids.map((u) => {
      const c = byUid.get(u);
      if (!c) throw new Error(`Нет руны ${u}`);
      return c;
    });
    Object.assign(b, structuredClone(s.fields));
    for (const k of SNAP_MAPS) for (const [a, v] of s.maps[k]) (b[k] as Map<unknown, unknown>).set(a, v);
    for (const [k, v] of s.made) b.made.set(k, new Set(v));
    for (const r of s.reactionsPlayed) b.reactionsPlayed.add(r);
    b.hand = cards(s.hand);
    b.deck.restore(cards(s.pile), cards(s.discard));
    b.enemy.load(s.enemy);
    b.refreshRules();
    b.rng!.state = s.rng ?? b.rng!.state;
    return b;
  }

  // ---------------------------------------------------------------- геттеры

  get spells(): SpellDef[] {
    const id = this.mutedId;
    return id === null ? this.hero.spells : this.hero.spells.map((s) => (s.id === id ? { ...s, effect: [] } : s));
  }

  /** Слот артефакта, который молчит (−1 — все говорят). */
  get mutedSlot(): number {
    return this.mutedId === null ? -1 : this.hero.spells.findIndex((s) => s.id === this.mutedId);
  }

  get actEnergy(): number {
    return actOf(this.hero.node).energy;
  }

  get handSize(): number {
    return Math.max(3, PHASES.handSize + this.rules.handSizeDelta);
  }

  /** Почему рун в фазе меньше, чем обещают артефакты: пассивка врага или артефакт, который молчит. */
  get runeCapWhy(): { foe?: string; mute?: string } {
    const muted = this.hero.spells.find((s) => s.id === this.mutedId);
    if (muted && maxRunesOf(buildRules([muted])) > maxRunesOf(buildRules([]))) return { mute: muted.name };
    const r = this.enemy.rules.maxRunes;
    return r && r.v < 0 ? { foe: r.name } : {};
  }

  /** Предел рун в фазе (4 + maxRunes). */
  get maxRunes(): number {
    return Math.max(2, maxRunesOf(this.rules) + (this.enemy.rules.maxRunes?.v ?? 0));
  }

  /** До скольких HP лечит бой: Имя на воде поднимает выше полного. */
  get hpCap(): number {
    return this.hero.maxHp + this.rules.overMax;
  }

  get over(): boolean {
    return this.won || this.lost;
  }

  /** Перестановка/продажа заклинаний пересобирает пассивные правила. */
  refreshRules(): void {
    const mute = this.enemy.rules.mute?.v;
    const { rules } = this.enemy;
    if (mute === 'left' || (rules.chargeMute && this.enemy.winding)) this.mutedId = this.hero.spells[0]?.id ?? null;
    else if (!mute) this.mutedId = null;
    this.rules = buildRules(this.spells);
    this.enemy.rageDelay = this.rules.rageLater;
    this.enemy.hold = this.rules.hold;
  }

  /** Новости врага после урона: встал, сбился. */
  private hearNews(ev: BEvent[]): void {
    for (const n of this.enemy.news.splice(0)) {
      if (n === 'rise') ev.push({ k: 'rise', hp: this.enemy.hp });
      else if (n === 'descend') this.newShape(ev);
      else {
        ev.push({ k: 'snap' });
        this.deed('snap');
        const was = this.mutedId;
        this.refreshRules();
        if (this.mutedId !== was) ev.push({ k: 'mute', slot: this.mutedSlot });
      }
    }
  }

  /** Враг встал в новом облике: с героя снято все, что тот на него наложил, HP не меняется. */
  private newShape(ev: BEvent[]): void {
    const en = this.enemy;
    // эффекты добивающего удара (Магма, Молния) достались прежнему облику
    en.hp = en.maxHp; en.status = {}; en.burns = [];
    this.held = [];
    this.curses.clear();
    this.dark = [];
    this.drained = this.drainNow = this.pendingCurse = 0;
    this.scald = { hp: 0, left: 0 };
    this.silenced = this.pendingSilence = false;
    this.refreshRules();
    this.syncBoost();
    ev.push({ k: 'phaseChange', ev: { index: en.phase, title: en.phaseTitle ?? '', events: [], removed: [], traits: en.traits } }, { k: 'resist', element: en.resist, prev: null });
  }

  /** Вторая жизнь: фонарь погашен врагом. */
  get lampOut(): boolean { return !!this.enemy.rules.noLamp; }

  /** Взгляд: стихия, которой за прошлый ход сыграно больше всего рун; поровну - та, что сыграна раньше. */
  private stare(ev: BEvent[]): void {
    const en = this.enemy, els = this.turnEls.splice(0);
    if (!en.rules.gaze) return;
    const was = en.gaze, n = (e: ElementId): number => els.filter((x) => x === e).length;
    en.gaze = els.reduce<ElementId | null>((best, e) => (!best || n(e) > n(best) ? e : best), null);
    if (en.gaze !== was) ev.push({ k: 'resist', element: en.gaze, prev: was });
  }

  /** Корни: на этот ход держат случайные руны руки. */
  private grip(ev: BEvent[]): void {
    const r = this.enemy.rules.roots;
    if (!r || this.over) return void (this.held = []);
    this.held = pickCurseTargets(this.hand.map((c) => c.uid), r.v, this.rnd);
    if (this.held.length) ev.push({ k: 'roots', uids: [...this.held], by: r.name });
  }

  /** Дурной глаз: в начале хода замолкает другой артефакт; единственный молчит через ход. */
  private shiftMute(ev: BEvent[]): void {
    const was = this.mutedId;
    if (this.enemy.rules.mute?.v === 'turn') {
      const pool = this.hero.spells.filter((s) => s.id !== was);
      this.mutedId = pool.length ? pool[Math.floor(this.rnd() * pool.length)].id : null;
    }
    this.refreshRules();
    if (this.mutedId !== was) ev.push({ k: 'mute', slot: this.mutedSlot });
  }

  /** Порядок розыгрыша: Обратный ход пускает руны справа налево. */
  private order(cards: Card[]): Card[] {
    return this.enemy.rules.reverse ? [...cards].reverse() : cards;
  }

  /** На сколько % сильнее удары врага при таких HP и золоте героя. */
  private boostAt(hp: number, gold: number): number {
    const { lowHp, tribute } = this.enemy.rules;
    return (lowHp && hp < this.hero.maxHp * lowHp.v.below ? lowHp.v.pct : 0) + (tribute && gold < tribute.v.gold ? tribute.v.pct : 0);
  }

  /** Имена пассивок, которые сейчас усиливают удар врага: экран пишет их кровью над героем. */
  private boostBy(hp: number, gold: number): string[] {
    const { lowHp, tribute } = this.enemy.rules, out: string[] = [];
    if (lowHp && hp < this.hero.maxHp * lowHp.v.below) out.push(lowHp.name);
    if (tribute && gold < tribute.v.gold) out.push(tribute.name);
    return out;
  }

  private syncBoost(): void {
    if (!this.acting) this.enemy.boost = this.boostAt(this.hero.hp, this.hero.gold);
  }

  isCursed(uid: number): boolean {
    return (this.curses.get(uid) ?? 0) >= this.turn;
  }

  /**
   * Переставить руну в руке на место index (0 — самая левая). Порядок руки = порядок розыгрыша: от него зависит,
   * какие две стихии дают пару. Добор кладёт новые руны справа и порядок не меняет.
   */
  moveCard(uid: number, index: number): boolean {
    const from = this.hand.findIndex((c) => c.uid === uid);
    if (from < 0) return false;
    const to = Math.max(0, Math.min(this.hand.length - 1, Math.round(index)));
    if (to === from) return false;
    const [c] = this.hand.splice(from, 1);
    this.hand.splice(to, 0, c);
    return true;
  }

  /** Разложить руку: по Силе (сильные слева) или по стихиям (внутри стихии - тоже по Силе). Руны рубашкой вверх встают вместе со всеми. */
  sortHand(by: 'power' | 'element'): void {
    const el = (c: Card): number => ELEMENT_ORDER.indexOf(c.element);
    this.hand.sort((a, b) => (by === 'power' ? b.power - a.power || el(a) - el(b) : el(a) - el(b) || b.power - a.power));
  }

  cost(cards: Card[]): number {
    return cards.reduce((s, c) => s + runeCost(c), 0);
  }

  /** Можно ли добавить руну c к выбранным (лимит рун и энергия). */
  canAdd(selected: Card[], c: Card): 'ok' | 'max' | 'energy' | 'held' {
    if (this.held.includes(c.uid)) return 'held';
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
    this.fire('onBattleStart', ev, { cond: { heroHpRatio: this.hpRatio } });
    this.startTurn(ev);
    return ev;
  }

  private startTurn(ev: BEvent[]): void {
    if (this.enemy.shield > 0) this.foeShut = true;
    this.drainNow = this.drained;
    this.energy = Math.max(0, this.actEnergy + this.carry - this.drainNow);
    this.carry = 0;
    this.drained = 0;
    this.heroShield = this.oldShield = this.nextShield;
    this.nextShield = 0;
    this.reforgedThisTurn = false;
    this.turnCount.clear();
    this.phase = 'atk';
    this.shiftMute(ev);
    this.syncBoost();
    ev.push({ k: 'turnStart', turn: this.turn, energy: this.energy });
    this.fire('onTurnStart', ev, { cond: { enemy: this.enemy.status, turn: this.turn } });
    this.fade(ev);
    if (this.snow > 0 && !this.enemy.isDead) {
      const slot = this.spells.findIndex((s) => s.effect.some((r) => r.do.some((a) => a.type === 'lateStrike'))), d = this.enemy.damageDirect(this.snow);
      if (slot >= 0) ev.push({ k: 'spell', slot, text: spellPopup(this.spells[slot]), popup: spellPopup(this.spells[slot]) });
      ev.push({ k: 'enemyDamage', amount: d, hp: this.enemy.hp, source: 'reflect' });
    }
    this.snow = 0;
    this.checkEnd(ev, 'start');
    this.dim(ev);
    this.stare(ev);
    this.grip(ev);
    if (!this.over) this.foeTurn(ev);
  }

  /** Асгал, начало хода: Прилив поднимает Щит, Плясунья показывает два шага. Рука рун уже сдана. */
  private foeTurn(ev: BEvent[]): void {
    const en = this.enemy, { tide, dance } = en.rules;
    if (en.hand.length) ev.push({ k: 'hand' });
    if (tide) {
      en.shield += Math.round((en.maxHp * tide.v * this.turn) / 100);
      ev.push({ k: 'foe', name: tide.name }, { k: 'enemy', ev: { kind: 'block', shield: en.shield } });
    }
    en.danced = 100;
    en.steps = [];
    if (!dance) return;
    // шаги берутся из руки героя: станцевать можно всегда, порядок рун в руке меняется перетаскиванием
    const own = this.hand.filter((c) => !this.isCursed(c.uid)), duos = own.flatMap((a) => own.filter((b) => b !== a && this.cost([a, b]) <= this.energy).map((b) => [a.element, b.element]));
    if (!duos.length) return;
    en.steps = duos[Math.floor(this.rnd() * duos.length)];
    ev.push({ k: 'steps', els: [...en.steps] });
  }

  /** Стихии рун Атаки, которые идут в счет: по ним выбиваются руны врага и сверяются шаги. */
  private liveRunes(played: Card[]): Card[] {
    return played.filter((c) => !this.isCursed(c.uid) || this.rules.cursedPowerRatio > 0);
  }

  /** Попал ли герой в шаги Плясуньи. */
  private inStep(played: Card[]): boolean {
    const live = this.liveRunes(played);
    return this.enemy.steps.every((el, i) => live[i]?.element === el);
  }

  /** Руны Атаки выбивают руны врага той же стихии. Возвращает uid рун, которые он унес. */
  private knockOut(played: Card[], ev: BEvent[]): Set<number> {
    const en = this.enemy, live = this.liveRunes(played), taken = new Set<number>();
    if (en.isDead) return taken;
    if (en.steps.length) {
      const right = this.inStep(played);
      en.danced = right ? en.rules.dance?.v.hit ?? 100 : en.rules.dance?.v.miss ?? 100;
      ev.push({ k: 'danced', right });
    }
    const pairs = en.knocks(live.map((c) => c.element)).map(([i, k]) => ({ uid: live[i].uid, foe: k }));
    if (!pairs.length) return taken;
    for (const p of pairs) { en.hand[p.foe].out = true; if (en.rules.snatch) taken.add(p.uid); }
    this.deed('knock');
    ev.push({ k: 'knock', pairs, taken: taken.size > 0 });
    return taken;
  }

  /** Чем враг ответит, если его рук не трогать. */
  get foeNow(): number {
    const en = this.enemy;
    return isDamaging(en.intent) ? en.perHit(en.intent) * hitsOf(en.intent) : en.instantValue();
  }

  /** Чем враг ответит, если сыграть такую Атаку: рука и шаги меняются на миг и возвращаются. */
  private foeAfter(played: Card[]): number | null {
    const en = this.enemy;
    if (!en.hand.length) return null;
    const was = en.hand.map((r) => r.out), step = en.danced;
    for (const [, k] of en.knocks(this.liveRunes(played).map((c) => c.element))) en.hand[k].out = true;
    if (en.steps.length && en.rules.dance) en.danced = this.inStep(played) ? en.rules.dance.v.hit : en.rules.dance.v.miss;
    const v = isDamaging(en.intent) ? en.perHit(en.intent) * hitsOf(en.intent) : en.instantValue();
    en.hand.forEach((r, i) => { r.out = was[i]; });
    en.danced = step;
    return v;
  }

  /** Огни зала (враг с правилом dusk): сколько горит. null - у врага такого нет. */
  get lights(): { left: number; of: number } | null {
    const d = this.enemy.rules.dusk;
    return d ? { left: Math.max(0, d.v.turns - this.burnt), of: d.v.turns } : null;
  }

  /** Героя забрала темнота: погас последний огонь зала. */
  get swallowed(): boolean { return this.lights?.left === 0; }

  /** Гаснущий зал: с каждым новым ходом на огонь меньше, без последнего герою не жить. */
  private fade(ev: BEvent[]): void {
    const d = this.enemy.rules.dusk;
    if (!d || this.turn < 2 || this.hero.hp <= 0 || this.enemy.isDead) return;
    this.burnt++;
    ev.push({ k: 'dusk', left: this.lights!.left });
    if (this.burnt >= d.v.turns) this.loseHp(this.hero.hp, ev);
  }

  /** Темнота: в начале хода прячет случайные руны руки. */
  private dim(ev: BEvent[]): void {
    const d = this.enemy.rules.dark;
    if (!d || this.over) return void (this.dark = []);
    this.dark = pickCurseTargets(this.hand.map((c) => c.uid), d.v.n, this.rnd);
    if (this.dark.length) ev.push({ k: 'dark', uids: [...this.dark], by: d.name });
  }

  /** Темнота: пока в Атаке выбрана видимая руна Огня, спрятанные руны видны. В Защите света нет (владелец, 0.13.34). */
  lamplit(uids: readonly number[]): boolean {
    const d = this.enemy.rules.dark;
    return !!d && this.phase === 'atk' && this.hand.some((c) => uids.includes(c.uid) && c.element === d.v.light && !this.dark.includes(c.uid) && !this.curses.has(c.uid));
  }

  // ---------------------------------------------------------------- Переплавка

  reforge(uids: number[]): BEvent[] {
    const ev: BEvent[] = [];
    const cards = this.hand.filter((c) => uids.includes(c.uid) && !this.held.includes(c.uid));
    if (!this.canReforge || cards.length < 1 || cards.length > REFORGE.maxRunes) return ev;
    const paid = this.reforgeCost > 0;
    if (paid) {
      this.energy -= this.reforgeCost;
      ev.push({ k: 'energySpent', amount: this.reforgeCost, left: this.energy });
    }
    this.reforgeUsed++;
    this.reforgedThisTurn = true;
    this.hand = this.hand.filter((c) => !cards.includes(c));
    for (const c of cards) this.curses.delete(c.uid);
    this.dark = this.dark.filter((u) => !uids.includes(u));
    this.deck.discard(cards);
    this.drawCards(cards.length, ev, false);
    this.fire('onReforge', ev, {});
    return ev;
  }

  // ---------------------------------------------------------------- диковинки

  /** Есть ли сейчас толк от диковинки: вещь не пропадет зря. */
  curioOk(c: CurioDef): boolean {
    if ((this.phase !== 'atk' && this.phase !== 'def') || c.where === 'road') return false;
    const en = this.enemy;
    switch (c.do) {
      case 'heal': return this.hero.hp < this.hero.maxHp;
      case 'charge': return this.nextAtk < c.value;
      case 'skip': return en.intent.type !== 'stagger';
      case 'calm': return en.rage + en.buff + en.stoke + en.grudge > 0;
      case 'hush': return en.traits.length > 0;
      case 'bare': return en.resist !== null;
      default: return true;
    }
  }

  /** Применить диковинку из слота: ход и энергия не тратятся. Пусто - нельзя. */
  useCurio(slot: number): BEvent[] {
    const ev: BEvent[] = [], id = this.hero.curios?.[slot], c = id ? curioById(id) : null;
    if (!c || !this.curioOk(c)) return ev;
    const en = this.enemy, phase = this.phase as Phase;
    this.hero.curios!.splice(slot, 1);
    ev.push({ k: 'curio', id: c.id });
    this.deed('curio');
    if (en.def.elite) this.deed('curioElite');
    switch (c.do) {
      case 'blast': {
        const d = en.damageDirect(Math.round((en.maxHp * c.value) / 100));
        ev.push({ k: 'enemyDamage', amount: d, hp: en.hp, source: 'blast' });
        break;
      }
      case 'charge': this.chargeAttack(c.value, ev); break;
      case 'shield': this.heroShield += c.value; ev.push({ k: 'heroShield', amount: c.value, total: this.heroShield }); break;
      case 'heal': this.healHero(c.value * this.rules.healTimes, ev); break;
      case 'skip': en.jam(); ev.push({ k: 'snap' }); this.refreshRules(); break;
      case 'calm': en.calm(); break;
      case 'hush': {
        const was = this.mutedId;
        en.hushed = true;
        this.mutedId = null;
        this.refreshRules();
        if (was !== null) ev.push({ k: 'mute', slot: -1 });
        break;
      }
      case 'bare': {
        const prev = en.resist;
        en.bareUntil = en.resistTurn + c.value;
        ev.push({ k: 'resist', element: null, prev });
        break;
      }
    }
    if (!en.isDead) this.fire('onCurio', ev, { cond: { enemy: en.status } });
    this.syncBoost();
    this.checkEnd(ev, phase);
    return ev;
  }

  // ---------------------------------------------------------------- подсчёт и превью

  private scoreCtx(phase: Phase, played: Card[], energyLeft: number): ScoreCtx {
    const playedSet = new Set(played.map((c) => c.uid));
    return {
      phase,
      mastery: this.masteryNow,
      spells: this.spells,
      rules: this.rules,
      enemy: this.enemy.snapshot(),
      silenced: this.silenced,
      energyLeft,
      cursedInHand: this.hand.filter((c) => !playedSet.has(c.uid) && this.isCursed(c.uid)).length,
      stored: this.stored,
      cursed: (c) => this.isCursed(c.uid),
      heroHpRatio: this.hpRatio,
      stacks: this.stacks,
      resist: this.enemy.resist,
      lastReaction: this.lastReaction,
      battlePairs: this.battlePairs,
      nextAtk: this.nextAtk,
      handLeft: this.hand.length - played.length,
      plays: this.trackPlays,
      hurt: this.hurt,
      prevElems: this.lastElems,
      missingHp: Math.max(0, this.hero.maxHp - this.hero.hp),
      healed: this.healed,
      gold: this.hero.gold,
      foeCalm: !isDamaging(this.enemy.intent),
      foeShield: this.enemy.shield > 0,
      foeStrong: this.foeStrong,
      curios: this.hero.curios?.length ?? 0,
      memory: this.hero.memory ?? {},
      foe: this.enemy.rules,
      lastAtk: this.lastAtk,
      past: this.past,
      turn: this.turn,
      enemyHpRatio: this.enemy.hp / this.enemy.maxHp,
    };
  }

  /** Мастерство с уровнями, набранными за бой. */
  private get masteryNow(): Record<string, number> {
    const m = { ...this.hero.mastery };
    for (const [id, n] of Object.entries(this.raised)) m[id] = Math.min(MASTERY.maxLevel, (m[id] ?? 1) + n);
    return m;
  }

  /** Что накопил джокер — подпись на его иконке. */
  counter(spell: SpellDef): string {
    if (this.pain.raw > 0 && spell === this.rules.laterPain?.spell) return `−${woundOf(this.pain.raw, this.pain.base)}`;
    return counterText(spell, { stacks: this.stacks[spell.id] ?? 0, stored: this.stored[spell.id] ?? 0, battlePairs: this.battlePairs,
      plays: this.trackPlays, seen: this.reactionsPlayed.size, turn: this.turn, memory: this.hero.memory?.[spell.id] ?? 0,
      missingHp: Math.max(0, this.hero.maxHp - this.hero.hp), healed: this.healed, attacks: this.attacks, sameRow: this.past.row, since: this.past.since });
  }

  /** Условия конца фазы — одни и те же у розыгрыша и превью. */
  private endCond(score: PhaseScore, streak: number, plays: ReadonlyMap<string, number>, prevAttack = 0): CondCtx {
    return { past: this.past, phase: score.phase, reactions: score.fx.length ? score.fx.map((f) => f.reaction.id) : [score.reaction.id], runes: score.physical, enemy: this.enemy.snapshot(),
      sameReaction: score.sameReaction, plays, heroHpRatio: this.hpRatio, ...score.elem, prevReaction: this.lastReaction, prevElems: this.lastElems,
      streak, cursedPlayed: score.runes.filter((r) => r.cursed).length, gold: this.hero.gold,
      heroFull: this.hero.hp >= this.hero.maxHp, foeCalm: !isDamaging(this.enemy.intent), foeShield: this.enemy.shield > 0, foeStrong: this.foeStrong, turn: this.turn, energyLeft: this.energy,
      attackNo: score.phase === 'atk' ? this.attacks : 0, stronger: score.phase === 'atk' && prevAttack > 0 && score.total > prevAttack };
  }

  // ---------------------------------------------------------------- Свет и Тьма

  /** Можно ли сыграть Тьму: только в Атаке, вместо удара, и пока прежний туман не ушел. */
  get canDark(): boolean {
    return this.phase === 'atk' && this.gloom === 0 && this.glowHand.includes('dark');
  }

  /** Во сколько раз Тьма усилит ближайшую Атаку (1 - тумана нет). */
  get darkMult(): number {
    return this.gloom ? ASGAL.glow.dark[Math.min(this.gloom, ASGAL.glow.dark.length) - 1] : 1;
  }

  /** Подходит ли Свет к выбранным рунам: в Защите к Туману, Магме и Пыли. */
  canLight(uids: number[]): boolean {
    if (this.phase !== 'def' || !this.glowHand.includes('light')) return false;
    return !!this.preview(uids)?.score.fx.some((f) => f.type === 'dodge' || f.type === 'burnGuard' || f.type === 'carry');
  }

  /** Свет делает эффект защитной реакции сильнее. */
  private shine(score: PhaseScore): void {
    const L = ASGAL.glow.light;
    for (const f of score.fx) {
      if (f.type === 'dodge') f.value = f.n = Math.max(f.n, L.steam);
      else if (f.type === 'burnGuard') { f.n *= L.magma; f.value = f.n; }
      else if (f.type === 'carry') { f.value = 100; f.n = this.heroShield + score.total; }
    }
  }

  /** Тьма умножает готовый итог Атаки. */
  private shroud(score: PhaseScore): void {
    const m = this.darkMult;
    if (m === 1 || score.phase !== 'atk' || score.total <= 0) return;
    const from = score.total;
    score.total = from * m;
    score.steps.push({ kind: 'mult', text: fmt(STR.glow.mult, { v: m }), from, total: score.total });
  }

  /** Живое превью фазы для выбранных рун (ничего не меняет). */
  preview(uids: number[], light = false): Preview | null {
    if (this.phase !== 'atk' && this.phase !== 'def') return null;
    const phase = this.phase;
    const played = this.order(uids.map((u) => this.hand.find((c) => c.uid === u)).filter((c): c is Card => !!c));
    if (played.length === 0) return null;
    const cost = this.cost(played);
    const energyLeft = this.energy - cost;
    const score = scorePhase(played, this.scoreCtx(phase, played, energyLeft));
    this.shroud(score);
    if (light) this.shine(score);
    let hpLoss = 0;
    for (const ref of rulesFor(this.spells, 'onEnergySpent', phase)) {
      if (!condOk(ref.rule.if, { enemy: this.enemy.status })) continue;
      for (const a of ref.rule.do) if (a.type === 'loseHp') hpLoss += a.value ?? 0;
    }
    if (phase === 'atk') hpLoss += this.scorchOf(played.length);
    const notes = this.previewNotes(score);
    const knocks = phase === 'atk' ? this.enemy.knocks(this.liveRunes(played).map((c) => c.element)).map(([, k]) => k) : [];
    if (phase === 'atk' && this.enemy.guard.veil > 0) notes.push({ text: fmt(STR.asgal.veil, { v: this.enemy.guard.veil }), bad: true });
    let lethal = false;
    let willTake = 0;
    let dodge = 0;
    const sum = (...types: string[]) => score.fx.filter((f) => types.includes(f.type)).reduce((s, f) => s + f.n, 0);
    if (phase === 'atk') {
      const en = this.enemy, full = Math.max(0, score.total - (this.rules.pierce ? 0 : en.shield)), hit = Math.min(full, en.hitCap), dealt = hit + sum('bolt');
      const down = dealt >= en.hp - en.floor && !en.hasNext, rises = !!en.rules.undying && !en.risen;
      lethal = down && !rises;
      if (en.rules.pride && this.bestHit > 0 && score.total > this.bestHit) notes.push({ text: fmt(STR.foe.record, { v: en.rules.pride.v }), bad: true });
      if (hit < full) notes.push({ text: fmt(STR.foe.capped, { name: en.rules.capHit!.name, v: hit }), bad: true });
      if (down && rises) notes.push({ text: fmt(STR.foe.willRise, { name: en.rules.undying!.name }), bad: true });
      else if (!down && en.winding && en.windNeed > 0 && dealt >= en.windLeft) notes.push({ text: STR.foe.willSnap, bad: false });
    } else {
      dodge = isDamaging(this.enemy.intent) ? Math.max(this.fog, sum('dodge')) : 0;
      // Джокеры конца фазы, меняющие ближайший удар: Слабость, Яд, лечение
      let snap = this.enemy.snapshot();
      const put = (id: string, v: number) => { snap = { ...snap, [id]: this.statusNext(snap, id, v).next }; };
      if (sum('weaken') > 0) put('weak', sum('weaken'));
      const cond = this.endCond(score, 0, this.trackPlays);
      let extra = 0;
      for (const ref of rulesFor(this.spells, 'onPhaseEnd', phase)) {
        if (ref.rule.if?.streak || !condOk(ref.rule.if, cond)) continue;
        for (const a of ref.rule.do) {
          if (a.type === 'applyStatus' && !a.from && (a.status === 'weak' || a.status === 'poison')) put(a.status, a.amount ?? 0);
          if (a.type === 'applyStatus' && a.status === 'burn' && a.from === 'result') put('burn', this.fromAmount(a, score.total, score.elem.elems));
          if (a.type === 'heal') { const h = perValue(a, { elems: score.elem.elems }); if (h > 0) extra += this.healOf(h); }
        }
      }
      const over = Math.max(0, sum('heal') + extra - Math.max(0, this.hpCap - this.hero.hp));
      const cup = Math.floor(over * (this.rules.overheal?.ratio ?? 0));
      willTake = this.projectIncoming(this.heroShield + score.total + cup, snap.weak ?? 0, snap.poison ?? 0, snap,
        this.boostAt(Math.min(this.hpCap, this.hero.hp - hpLoss + sum('heal') + extra), this.hero.gold), sum('heal') + extra > 0);
    }
    // удар смертелен, но отражение или Шипы добьют врага: прогноз честно проигрывает ход на копии боя
    const standing = phase === 'def' && energyLeft >= 0 && dodge === 0 && willTake >= this.hero.hp && /damageEnemy|thorns/i.test(JSON.stringify(this.spells.map((s) => s.effect))) && this.outlives(uids, light);
    const heal = Math.min(sum('heal', 'leech'), Math.max(0, this.hpCap - this.hero.hp));
    return {
      score, cost, energyLeft, affordable: energyLeft >= 0 && played.length <= this.maxRunes,
      lethal, willTake: standing ? this.hero.hp - 1 : willTake, standing, dodge, heal, hpLoss, selfLethal: hpLoss >= this.hero.hp, notes, blind: played.some((c) => this.dark.includes(c.uid)) && !this.lamplit(uids),
      knocks, foeAfter: phase === 'atk' ? this.foeAfter(played) : null,
    };
  }

  /** Сколько HP заберёт текущее намерение врага при заданной обороне (без промаха и без смерти врага от Шипов). */
  projectIncoming(shield = this.heroShield, weak = this.enemy.st('weak'), poison = this.enemy.st('poison'), status = this.enemy.status, boost = this.enemy.boost, healed = false): number {
    const a = this.enemy.intent, late = (left: number): number => (this.pain.raw > 0 ? woundOf(this.pain.raw - Math.min(left, this.pain.raw), this.pain.base) : 0);
    if (!isDamaging(a) || this.enemy.disarmed) return late(shield);
    if (a.type === 'petals') return this.enemy.bypass(a, weak, poison) + late(shield);
    const past = this.enemy.fxOf('storm');
    const d = this.enemy.perHit(a, this.enemy.projectedRage, weak, poison, this.strikeCut(a, status, healed), boost);
    let taken = 0;
    for (let i = 0; i < hitsOf(a); i++) {
      const b = Math.min(shield, d - Math.floor((d * past) / 100));
      shield -= b;
      if (!this.rules.laterPain) taken += woundOf(d - b, d * hitsOf(a));
    }
    return taken + late(shield);
  }

  /** На сколько % ослабят этот удар правила onEnemyAct (Откупная монета), если хватит золота. */
  private strikeCut(a: EnemyAction, status: Record<string, number>, healed = false): number {
    let cut = 0;
    const past = healed ? { ...this.past, healNow: true } : this.past;
    for (const ref of rulesFor(this.spells, 'onEnemyAct')) {
      if (!condOk(ref.rule.if, { action: a.type, gold: this.hero.gold, enemy: status, past })) continue;
      for (const x of ref.rule.do) if (x.type === 'cutStrike') cut = Math.max(cut, x.value ?? 0);
    }
    return cut;
  }

  /** Магма и Туман в Защите ждут удара; если враг в этот ход не бьёт, эффект пропадёт. */
  private markIdle(score: PhaseScore): void {
    if (isDamaging(this.enemy.intent)) return;
    for (const f of score.fx) if (f.type === 'burnGuard' || f.type === 'dodge') f.idle = true;
  }

  /** Чем кончится ход, если сыграть эти руны: на копии боя, сам бой не меняется. */
  private outlives(uids: number[], light: boolean): boolean {
    const h = this.hero, cap = this.hpCap;
    const hero: HeroLike = {
      hp: h.hp, maxHp: h.maxHp, gold: h.gold, node: h.node, deck: structuredClone([...new Set([...h.deck, ...this.hand])]), spells: h.spells, mastery: { ...h.mastery },
      memory: { ...h.memory }, rescued: h.rescued, curios: [...(h.curios ?? [])],
      heal(n: number): number { const was = this.hp; this.hp = Math.max(0, Math.min(Math.max(was, cap), was + n)); return this.hp - was; },
    };
    const b = Battle.restore(hero, this.enemy.def, this.snapshot());
    b.commit(uids, light);
    if (b.phase === 'enemy') b.finishTurn();
    return b.won;
  }

  /** Что сделает реакция — теми же числами, что применит commit; неудача (иммунитет) — красным. */
  private previewNotes(score: PhaseScore): PreviewNote[] {
    this.markIdle(score);
    const left = this.energy - this.cost(score.runes.map((r) => r.card));
    const fed = this.leftoverHeal(left);
    const warn: PreviewNote[] = fed > 0 ? [{ text: fmt(STR.foe.feeds, { v: fed }), bad: true }] : [];
    if (this.breaks(score.runes.map((r) => r.card))) warn.push({ text: STR.vow.willBreak, bad: true });
    return [...warn, ...score.fx.map((f) => {
      if (f.idle) return { text: STR.v2.foeIdle, bad: true };
      const burn = f.type === 'burn' || f.type === 'burnGuard';
      const r = burn ? this.statusNext(this.enemy.status, 'burn', f.n) : null;
      if (r?.fail) {
        const name = this.enemy.traits.map((t) => traitById(t)!).find((t) => t.immune.includes('burn'))?.name ?? STR.v2.immune;
        return { text: `${name}: ${STR.v2.willFail}`, bad: true };
      }
      // лечение - сколько прибавится на деле: оно идет до удара, лишнее пропадает
      const room = Math.max(0, this.hpCap - this.hero.hp);
      if (f.type === 'heal' && room < f.n) return this.rules.overheal ? { text: fxText(f, score.phase), bad: false } : { text: room > 0 ? fxText({ ...f, n: room }, score.phase) : STR.v2.healNone, bad: false };
      const fx = r ? { ...f, n: r.next - this.enemy.st('burn') } : f.type === 'weaken' ? { ...f, value: this.enemy.scaleStatus('weak', f.value) } : f;
      return { text: fxText(fx, score.phase, this.rules.burnTurns), bad: false, told: f.type === 'dodge' };
    })];
  }

  // ---------------------------------------------------------------- розыгрыш фазы

  /** Подтвердить фазу: 1–maxRunes рун в рамках энергии. Возвращает подсчёт (для анимации) и события. */
  commit(uids: number[], light = false): { score: PhaseScore | null; events: BEvent[] } {
    const ev: BEvent[] = [];
    if (this.phase !== 'atk' && this.phase !== 'def') return { score: null, events: ev };
    const phase = this.phase;
    const played = this.order(uids.map((u) => this.hand.find((c) => c.uid === u)).filter((c): c is Card => !!c));
    const cost = this.cost(played);
    if (played.some((c) => this.held.includes(c.uid))) return { score: null, events: ev };
    if (played.length < PHASES.minRunes || played.length > this.maxRunes || cost > this.energy) return { score: null, events: ev };

    light &&= this.canLight(uids);
    // Оплата: энергия, onEnergySpent
    this.energy -= cost;
    ev.push({ k: 'energySpent', amount: cost, left: this.energy });
    const vuln = this.enemy.st('vuln');
    const ctx = this.scoreCtx(phase, played, this.energy);
    const score = scorePhase(played, ctx);
    this.shroud(score);
    if (light) { this.shine(score); this.glowHand.splice(this.glowHand.indexOf('light'), 1); ev.push({ k: 'aura' }); }
    if (phase === 'atk') this.past.since = 0;
    const prevAttack = this.lastAttack;
    this.fullRow = this.energy === 0 ? this.fullRow + 1 : 0;
    this.peak('energyRow', this.fullRow);
    if (phase === 'atk') this.attacks++;
    if (phase === 'atk') this.hurt = false;
    this.fire('onEnergySpent', ev, { phase, cond: { enemy: this.enemy.status, gold: this.hero.gold } });
    if (this.checkEnd(ev, phase)) return { score, events: ev };

    this.markIdle(score);
    this.notePlay(score);
    if (this.breaks(played)) this.breakVow('element', ev);
    const playedSet = new Set(played.map((c) => c.uid));
    this.hand = this.hand.filter((c) => !playedSet.has(c.uid));
    for (const id of score.clearStored) { this.stored[id] = 0; this.stacks[id] = 0; }

    if (phase === 'atk') {
      const veiled = this.enemy.guard.veil > 0 && this.rnd() * 100 < this.enemy.guard.veil;
      if (veiled) this.blankAttack(score, ev);
      this.rollDouble(score, ev);
      if (score.total > 0 && this.gloom) { this.gloom = 0; ev.push({ k: 'gloom', n: 0 }); }
      if (score.total > 0) this.nextAtk = 0; // заряд не сгорает на ударе, который не достал врага
      const hpBefore = this.enemy.hp;
      const pride = this.enemy.rules.pride;
      const r = this.enemy.takeAttack(score.total, !!this.rules.pierce);
      if (this.oneHit && !this.enemy.news.includes('descend')) r.damage += this.enemy.slay();
      if (this.rules.pierce && this.enemy.shield > 0) { const p = this.rules.pierce, t = spellPopup(p.spell); ev.push({ k: 'spell', slot: p.slot, text: t, popup: t }); }
      this.lastAttack = score.total;
      if (this.enemy.isDead) this.overkill = Math.max(0, score.total - r.absorbed - hpBefore);
      ev.push({ k: 'strike', attack: score.total, absorbed: r.absorbed, damage: r.damage, broke: r.broke, hp: this.enemy.news.includes('descend') ? 0 : this.enemy.hp });
      if (pride && this.bestHit > 0 && score.total > this.bestHit && !this.enemy.isDead) { this.enemy.proud += pride.v; ev.push({ k: 'foe', name: pride.name, text: `+${this.enemy.proud} %` }); }
      this.bestHit = Math.max(this.bestHit, score.total);
      if (this.enemy.guard.sear > 0 && !this.enemy.isDead) this.burnHero(this.enemy.guard.sear, ev);
      if (r.capped) ev.push({ k: 'foe', name: this.enemy.rules.capHit!.name });
      const feed = this.enemy.rules.feed, hot = feed ? score.runes.filter((x) => !x.cursed && x.card.element === feed.v.element).length : 0;
      if (feed && hot > 0 && !this.enemy.isDead) { this.enemy.stoke += hot * feed.v.pct; ev.push({ k: 'foe', name: feed.name, text: `+${this.enemy.stoke} %` }); }
      const back = this.enemy.rules.mirror;
      if (back) this.enemy.grudge = Math.floor((r.damage * back.v) / 100);
      this.lastAtk = { reaction: score.reaction.kind === 'none' ? null : score.reaction.id, element: score.runes.find((r) => !r.cursed || this.rules.cursedPowerRatio > 0)?.card.element ?? null };
      if (vuln > 0 && score.total > 0 && !this.rules.hold) this.enemy.setSt('vuln', vuln - 1);
      if (this.enemy.isDead && score.runes.some((x) => !x.cursed && x.card.element === this.enemy.resist)) this.deed('resistKill');
      if (this.lastReaction === 'steam' && score.reaction.id === 'steam') this.deed('steamTwice');
    } else {
      if (this.lastElems.includes('water') && played.some((c) => c.element === 'fire')) this.deed('swap');
      this.deed(`def:${score.reaction.id}`);
      this.heroShield += score.total;
      ev.push({ k: 'heroShield', amount: score.total, total: this.heroShield });
    }
    for (const f of score.fx) this.applyFx(f, ev);

    // Заклинания onPhaseEnd
    const returnUids: number[] = [];
    this.fire('onPhaseEnd', ev, {
      phase, result: score.total, played, returnUids, contrib: new Map(score.runes.map((r) => [r.card.uid, r.contrib])),
      reaction: score.reaction.id,
      cond: this.endCond(score, this.streak, this.trackPlays, prevAttack),
      per: { runesPlayed: score.physical, energyLeft: this.energy, enemy: this.enemy.snapshot(), elems: score.elem.elems,
        pairs: score.pairs, battlePairs: this.battlePairs },
    });
    this.remember(phase, score);
    const hot = phase === 'atk' && !this.enemy.isDead ? this.scorchOf(played.length) : 0;
    if (hot > 0) {
      ev.push({ k: 'foe', name: this.enemy.rules.scorch!.name });
      this.loseHp(hot, ev);
    }
    this.dark = this.dark.filter((u) => !played.some((c) => c.uid === u));
    const slots = this.chainOf(played, ctx, score, ev);
    if (slots.length > 1) ev.push({ k: 'chain', slots });
    this.lastReaction = score.reaction.kind === 'none' ? null : score.reaction.id;
    this.lastElems = played.map((c) => c.element);
    this.turnEls.push(...this.lastElems as ElementId[]);
    const taken = phase === 'atk' ? this.knockOut(played, ev) : new Set<number>();
    this.leaveHand(played, returnUids, ev, taken);
    if (!this.checkEnd(ev, phase)) this.nextPhase(phase, ev);
    return { score, events: ev };
  }

  /** Играет ли герой стихию, от которой дал слово отказаться. */
  private breaks(cards: readonly Card[]): boolean {
    return !!this.hero.vowEl && this.hero.spells.some((s) => s.vow === 'element' && !s.spoiled) && cards.some((c) => c.element === this.hero.vowEl);
  }

  private breakVow(v: Vow, ev: BEvent[]): void {
    for (const slot of this.hero.breakVow?.(v) ?? []) ev.push({ k: 'vow', slot });
    this.refreshRules();
  }

  /** Фаза сыграна (score) или пропущена: что запомнят следующие. */
  private remember(phase: Phase, score: PhaseScore | null): void {
    const p = this.past, n = score?.physical ?? 0, live = score?.runes.filter((r) => !r.cursed || this.rules.cursedPowerRatio > 0) ?? [];
    p.danced = phase === 'def' ? roundOf(p, n, phase) : false;
    p.row = rowOf(p, n);
    p.runes = n;
    p.last = live.at(-1)?.card.element ?? null;
    p.carry = live.at(-1)?.contrib ?? 0;
    p.turnRunes += n;
    if (score && score.reaction.kind !== 'none') this.reacted = true;
    if (phase !== 'atk') return;
    if (!score) return;
    p.atk = live.map((r) => r.card.element);
    this.strikes = [...this.strikes, score.total].slice(-3);
  }

  /** Туман врага: Атака прошла мимо - ни урона, ни того, что считается от удара. */
  private blankAttack(score: PhaseScore, ev: BEvent[]): void {
    score.steps.push({ kind: 'mult', text: STR.asgal.missed, from: score.total, total: 0, foe: STR.asgal.missed });
    score.total = 0;
    for (const f of score.fx) f.n = 0;
    ev.push({ k: 'foe', name: STR.asgal.missed });
  }

  /** Магма врага поджигает героя: горит от сильнейшего огня, срок обновляется. */
  private burnHero(hp: number, ev: BEvent[]): void {
    this.scald = { hp: Math.max(hp, this.scald.left > 0 ? this.scald.hp : 0), left: ASGAL.foeFx.burnTurns };
    ev.push({ k: 'scald', hp: this.scald.hp, turns: this.scald.left });
  }

  /** Вспышка в Атаке: бросок при ударе — превью показывает только шанс. Удача удваивает итог шагом подсчёта. */
  private rollDouble(score: PhaseScore, ev: BEvent[]): void {
    const f = score.fx.find((x) => x.type === 'double');
    if (!f || score.total <= 0 || this.rnd() * 100 >= f.value) return;
    const from = score.total;
    score.total = from * 2;
    score.steps.push({ kind: 'mult', text: STR.v2.multDouble, from, total: score.total });
    ev.push({ k: 'double', total: score.total });
  }

  /** Эффект реакции после удара / Щита. Числа — те же, что в превью (fx.n). */
  private applyFx(f: PhaseFx, ev: BEvent[]): void {
    const en = this.enemy;
    switch (f.type) {
      case 'burn':
        if (!en.isDead) this.applyStatus('burn', f.n, ev);
        break;
      case 'burnGuard':
        this.burnGuard += f.n;
        break;
      case 'bolt': {
        const d = en.damageDirect(f.n);
        if (d > 0) ev.push({ k: 'enemyDamage', amount: d, hp: en.hp, source: 'bolt' });
        break;
      }
      case 'weaken':
        this.applyStatus('weak', f.n, ev);
        break;
      case 'dodge':
        this.fog = Math.max(this.fog, f.n);
        break;
      case 'nextAtk':
        this.chargeAttack(f.n, ev);
        break;
      case 'shield':
        if (f.n <= 0) break;
        this.heroShield += f.n;
        ev.push({ k: 'heroShield', amount: f.n, total: this.heroShield });
        break;
      case 'carry':
        if (f.n <= 0) break;
        this.frozen += f.n;
        ev.push({ k: 'frozen', amount: f.n, total: this.frozen });
        break;
      case 'leech':
      case 'heal':
        this.healHero(f.n, ev);
        break;
      // total, power, double — уже в итоге фазы
    }
  }

  /** Заряд следующей Атаки: не складывается, держится до ближайшей Атаки. */
  private chargeAttack(pct: number, ev: BEvent[]): void {
    if (pct <= this.nextAtk) return;
    this.nextAtk = pct;
    ev.push({ k: 'nextAtk', value: pct });
  }

  /** Статистика розыгрыша: реакции фазы — для Практики, Разнообразия, барабана и «каждой третьей Магмы». */
  private notePlay(score: PhaseScore): void {
    this.playSeq++;
    this.streak = score.reaction.kind === 'none' ? 0 : score.sameReaction ? this.streak + 1 : 1;
    for (const { reaction } of score.fx) {
      this.reactionsPlayed.add(reaction.id);
      this.trackPlays.set(reaction.id, (this.trackPlays.get(reaction.id) ?? 0) + 1);
      this.trackLast.set(reaction.id, this.playSeq);
    }
    this.battlePairs += score.pairs;
    for (const [id, n] of this.trackPlays) { this.peak(`fight:${id}`, n); this.peak('fight:same', n); }
    this.peak('fight:kinds', this.reactionsPlayed.size);
    this.peak('fight:pairs', [...this.reactionsPlayed].filter((id) => id !== 'pure' && id !== 'circle').length);
  }

  /** Доля HP для условия heroHpBelow; после спасения фонарём, пока герой не подлечится, — как здоровый. */
  private get foeStrong(): boolean {
    return !!this.enemy.def.elite || !!this.enemy.def.boss;
  }

  private get hpRatio(): number {
    return this.hero.rescued ? 1 : this.hero.hp / Math.max(1, this.hero.maxHp);
  }

  /** Переход после фазы: у Защиты свой запас энергии (9 + 9 за ход); energyCarry добавляет остаток Атаки. */
  private nextPhase(phase: Phase, ev: BEvent[]): void {
    const fed = Math.min(this.leftoverHeal(this.energy), this.enemy.maxHp - this.enemy.hp);
    if (fed > 0) {
      this.enemy.hp += fed;
      ev.push({ k: 'enemy', ev: { kind: 'heal', amount: fed, hp: this.enemy.hp } });
    }
    if (phase === 'atk') {
      const left = this.rules.energyCarry ? Math.max(0, this.energy) : 0;
      this.phase = 'def';
      this.energy = Math.max(0, this.actEnergy - this.drainNow) + left;
      if (left > 0) ev.push({ k: 'energy', amount: left, next: false });
    } else {
      this.phase = 'enemy';
    }
  }

  /** Раскаленная корка: сколько HP стоят герою руны Атаки сверх предела. */
  private scorchOf(runes: number): number {
    const s = this.enemy.rules.scorch;
    return s ? Math.max(0, runes - s.v.over) * s.v.hp : 0;
  }

  /** Душевная десятина: сколько HP даст врагу неистраченная энергия фазы. */
  private leftoverHeal(energy: number): number {
    const t = this.enemy.rules.energyHeal;
    return t ? Math.floor((this.enemy.maxHp * t.v * Math.max(0, energy)) / 100) : 0;
  }

  /** Пропустить фазу: ничего не тратится, onPhaseEnd с runes = 0. dark - вместо Атаки сыграна руна Тьмы. */
  skip(dark = false): BEvent[] {
    const ev: BEvent[] = [];
    if (this.phase !== 'atk' && this.phase !== 'def') return ev;
    const phase = this.phase;
    if (phase === 'atk') {
      const fresh = dark && this.canDark;
      if (fresh) this.glowHand.splice(this.glowHand.indexOf('dark'), 1);
      if (fresh || (this.gloom > 0 && this.gloom < ASGAL.glow.dark.length)) ev.push({ k: 'gloom', n: ++this.gloom });
    }
    if (phase === 'atk') { this.lastAtk = { reaction: null, element: null }; this.waited = true; this.knockOut([], ev); }
    this.fullRow = 0;
    this.lastReaction = null;
    this.lastElems = [];
    this.streak = 0;
    this.fire('onPhaseEnd', ev, {
      phase, result: 0, played: [], returnUids: [],
      cond: { runes: 0, enemy: this.enemy.snapshot(), heroHpRatio: this.hpRatio },
      per: { runesPlayed: 0, energyLeft: this.energy, enemy: this.enemy.snapshot() },
    });
    this.remember(phase, null);
    this.breakVow('skip', ev);
    if (!this.checkEnd(ev, phase)) this.nextPhase(phase, ev);
    return ev;
  }

  /** Итог наложения статуса врага на снимок snap (без побочных эффектов): иммунитеты, statusBonus, ослабление чертой, стек. */
  statusNext(snap: Record<string, number>, id: string, amount: number): { next: number; fail?: 'immune' } {
    const def = statusById(id);
    const cur = snap[id] ?? 0;
    if (!def || def.on === 'hero') return { next: cur };
    const en = this.enemy;
    if (amount <= 0) return { next: cur };
    if (en.isImmune(id)) return { next: cur, fail: 'immune' };
    amount = en.scaleStatus(id, amount + (this.rules.statusBonus[id] ?? 0));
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
    if (id === 'burn') this.lit = true;
    if (id === 'burn') en.addBurn(next - cur, BURN_TURNS + this.rules.burnTurns);
    else en.setSt(id, next);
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

  /** Итог действия «доля от итога фазы» (Кремень: доля за каждую руну Огня). */
  private fromAmount(a: SpellAction, base: number, elems?: Record<string, number>): number {
    return Math.floor(base * (a.ratio ?? 0) * (a.per ? perCount(a.per, { elems }) : 1) + 1e-6);
  }

  /** Лечение артефактом: с Росой и пассивкой врага. У реакций они уже в числе эффекта. */
  private healOf(n: number): number {
    return Math.floor((n + (this.rules.healBonus?.value ?? 0)) * (this.enemy.rules.healMult?.v ?? 1) * this.rules.healTimes);
  }

  private healHero(n: number, ev: BEvent[]): void {
    if (n <= 0) return;
    const d = this.hero.heal(n);
    this.syncBoost();
    this.past.healNow = true;
    this.past.since += n;
    this.healed += n; // считается и лечение сверх полного HP (Живая вода)
    if (d !== 0) ev.push({ k: 'heroHp', delta: d, hp: this.hero.hp });
    const { healStrike, overheal } = this.rules;
    if (healStrike && d > 0 && !this.enemy.isDead) {
      const amount = this.enemy.damageDirect(Math.floor(d * healStrike.ratio));
      ev.push({ k: 'spell', slot: healStrike.src.slot, text: fmt(STR.v2.fxHealStrike, { v: amount }), popup: spellPopup(healStrike.src.spell) });
      ev.push({ k: 'enemyDamage', amount, hp: this.enemy.hp, source: 'reflect' });
    }
    if (overheal && n > d) {
      const amount = Math.floor((n - d) * overheal.ratio);
      this.heroShield += amount;
      ev.push({ k: 'spell', slot: overheal.src.slot, text: `${STR.shield} +${amount}`, popup: spellPopup(overheal.src.spell) });
      ev.push({ k: 'heroShield', amount, total: this.heroShield });
    }
  }

  private loseHp(n: number, ev: BEvent[]): void {
    if (n <= 0) return;
    const d = this.hero.heal(-n);
    this.syncBoost();
    this.damageTaken += -d;
    if (d < 0) this.hurt = true;
    ev.push({ k: 'heroHp', delta: d, hp: this.hero.hp });
  }

  /** Сыгранные руны уходят в сброс (проклятие с них спадает); Петля времени возвращает выбранную в руку. */
  private leaveHand(played: Card[], returnUids: number[], ev: BEvent[], taken: ReadonlySet<number> = new Set()): void {
    const discard: Card[] = [];
    for (const c of played) {
      if (taken.has(c.uid)) { this.curses.delete(c.uid); continue; } // унесена до конца боя: ни в руку, ни в сброс
      if (returnUids.includes(c.uid)) {
        this.hand.push(c);
        ev.push({ k: 'rune', uid: c.uid, text: STR.v2.fxReturn });
      } else {
        this.curses.delete(c.uid);
        discard.push(c);
      }
    }
    this.deck.discard(discard);
  }

  private drawCards(n: number, ev: BEvent[], announce: boolean): Card[] {
    if (n <= 0) return [];
    const cards = this.deck.draw(n);
    for (const c of cards) this.curses.delete(c.uid);
    this.hand.push(...cards);
    this.drawn += cards.length;
    const got = this.glowPile.filter((g) => g.at < this.drawn).map((g) => g.id);
    if (got.length) { this.glowPile = this.glowPile.filter((g) => g.at >= this.drawn); this.glowHand.push(...got); ev.push({ k: 'glow', got }); }
    if (announce && cards.length > 0) ev.push({ k: 'draw', count: cards.length });
    return cards;
  }

  // ---------------------------------------------------------------- ход врага, тики, конец хода

  /** Ход врага → Тики → конец хода → начало следующего хода. */
  finishTurn(): BEvent[] {
    const ev: BEvent[] = [];
    if (this.over) return ev;
    if (this.phase === 'atk' || this.phase === 'def') this.phase = 'enemy';
    this.newShield = Math.max(0, this.heroShield - this.oldShield);
    this.enemyAct(ev);
    if (this.checkEnd(ev, 'act')) return ev;
    this.ticks(ev);
    if (this.checkEnd(ev, 'ticks')) return ev;
    this.endTurn(ev);
    return ev;
  }

  /** Фонарь поднял героя прямо в бою (Лич): HP уже вернули, враг остался как был, бой идет дальше с того же места. */
  revive(): BEvent[] {
    const ev: BEvent[] = [];
    if (!this.lost || this.hero.hp <= 0) return ev;
    const at = this.lostAt;
    this.lost = false;
    this.dark = []; // фонарь светит до следующего хода
    const hall = this.enemy.rules.dusk;
    if (hall && this.burnt > 0) { this.burnt = Math.max(0, Math.min(this.burnt, hall.v.turns) - hall.v.back); ev.push({ k: 'dusk', left: this.lights!.left, back: true }); }
    this.syncBoost();
    if (at === 'start') { this.phase = 'atk'; return ev; }
    if (at === 'atk' || at === 'def') { this.nextPhase(at, ev); return ev; }
    this.phase = 'enemy';
    if (at === 'act') {
      // свет обрывает удар: остаток серии и то, что шло следом, не случилось
      this.enemy.endAct(true);
      this.ticks(ev);
      if (this.checkEnd(ev, 'ticks')) return ev;
    }
    this.endTurn(ev);
    return ev;
  }

  private enemyAct(ev: BEvent[]): void {
    this.syncBoost();
    this.acting = true;
    this.enemyDeed(ev);
    this.acting = false;
  }

  /** Боль на потом: вчерашний урон встречает сегодняшний Щит, что остался после удара. */
  private settle(due: { raw: number; base: number }, ev: BEvent[]): void {
    if (due.raw <= 0 || this.hero.hp <= 0) return;
    const b = Math.min(this.heroShield, due.raw), hp = woundOf(due.raw - b, due.base), src = this.rules.laterPain;
    this.heroShield -= b;
    if (src) ev.push({ k: 'spell', slot: src.slot, text: spellPopup(src.spell), popup: spellPopup(src.spell) });
    if (b > 0) ev.push({ k: 'heroShield', amount: -b, total: this.heroShield });
    this.loseHp(hp, ev);
  }

  private enemyDeed(ev: BEvent[]): void {
    const en = this.enemy, lost = this.damageTaken, due = this.pain;
    let through = false;
    this.pain = { raw: 0, base: 0 };
    for (const e of en.beginAct()) ev.push({ k: 'enemy', ev: e });
    let a: EnemyAction = en.intent;
    if (en.disarmed) {
      ev.push({ k: 'disarmed' });
      en.endAct(false);
      this.settle(due, ev);
      this.fire('onEnemyTurnEnd', ev, { cond: { enemy: en.status, hurt: this.damageTaken > lost }, heroShieldLeft: this.heroShield });
      return;
    }
    // Вспышка врага: шанс ударить дважды
    if (isDamaging(a) && this.rnd() * 100 < en.fxOf('flare')) { a = { ...a, type: 'multi', hits: hitsOf(a) * 2 }; ev.push({ k: 'foe', name: en.handReaction!.name, text: 'x2' }); }
    const past = en.fxOf('storm'), fxNow = en.handReaction?.id ?? '', phaseNow = en.handPhase;
    if (a.type === 'crush') en.release();
    ev.push({ k: 'action', type: a.type, by: isDamaging(a) ? this.boostBy(this.hero.hp, this.hero.gold) : [] });
    if (isDamaging(a)) {
      // Туман: у каждого удара свой бросок; если мимо прошли все, не случилось и то, что шло с ударом
      const gone = Array.from({ length: hitsOf(a) }, () => this.fog > 0 && this.rnd() * 100 < this.fog), landed = gone.some((m) => !m);
      let missed = 0;
      if (landed) this.fire('onEnemyAct', ev, { cond: { action: a.type, gold: this.hero.gold, enemy: en.status } });
      const hits = hitsOf(a);
      let takenTotal = 0, guarded = false, dealt = 0;
      for (let i = 0; i < hits; i++) {
        const past1 = a.type === 'petals', d = past1 ? en.bypass(a) : en.strikeDamage(a);
        if (gone[i]) { missed += d; ev.push({ k: 'miss', index: i, hits }); continue; }
        const blocked = past1 ? 0 : Math.min(this.heroShield, d - Math.floor((d * past) / 100));
        dealt += d;
        this.heroShield -= blocked;
        const late = !past1 && !!this.rules.laterPain && d > blocked;
        if (late) this.pain = { raw: this.pain.raw + d - blocked, base: d * hits };
        const taken = past1 ? d : late ? 0 : woundOf(d - blocked, d * hits);
        takenTotal += taken;
        if (taken > 0) { this.hero.heal(-taken); this.damageTaken += taken; this.hurt = true; }
        ev.push({ k: 'hit', index: i, hits, damage: d, blocked, taken, shieldLeft: this.heroShield, hp: this.hero.hp });
        if (this.thorns > 0) {
          const t = this.direct(this.thorns, ev);
          ev.push({ k: 'enemyDamage', amount: t, hp: en.hp, source: 'thorns' });
          this.fire('onThorns', ev, { cond: { enemy: en.status } });
          if (this.rules.thornsBurn && !en.isDead) this.applyStatus('burn', this.thorns, ev);
        }
        if (!guarded && this.burnGuard > 0 && !en.isDead) this.applyStatus('burn', this.burnGuard, ev);
        guarded = true;
        this.fire('onEnemyHit', ev, { cond: { blocked, enemy: en.status }, blocked });
        if (en.isDead || this.hero.hp <= 0) return;
      }
      through = this.fog > 0 && !gone.some((m) => m);
      if (missed > 0) this.deed('miss');
      if (hits > 1 && !landed) this.deed('missAll');
      if (landed && a.type === 'heavy' && takenTotal === 0 && en.def.id === 'lich') this.deed('lichBlock');
      if (missed > 0) this.fire('onEnemyMiss', ev, { cond: { enemy: en.status }, strike: missed });
      if (landed && a.type === 'curse') this.pendingCurse = Math.max(0, a.count ?? 0);
      const pick = takenTotal > 0 ? Math.min(Math.max(0, this.hero.gold), en.rules.pickpocket?.v ?? 0) : 0;
      if (pick > 0) { this.hero.gold -= pick; ev.push({ k: 'steal', gold: pick, by: en.rules.pickpocket?.name }); }
      if (landed && a.type === 'steal') {
        if (takenTotal > 0) {
          const g = Math.min(Math.max(0, this.hero.gold), a.gold ?? 0);
          this.hero.gold -= g;
          ev.push({ k: 'steal', gold: g });
        } else ev.push({ k: 'stealFailed' });
      }
      if (landed && a.type === 'silence') { this.pendingSilence = true; ev.push({ k: 'silence' }); }
      if (landed && a.type === 'drain') {
        this.drained = Math.min(statusById('drained')?.maxStack ?? 3, this.drained + (a.energy ?? 0));
        ev.push({ k: 'drain', energy: a.energy ?? 0 });
      }
      if (landed) this.foeAttackFx(fxNow, dealt, ev);
      en.gloom = 1;
      en.endAct(landed);
      if (this.hush) { this.applyStatus('weak', this.hush, ev); this.hush = 0; }
    } else {
      if (a.type === 'words') { this.drained = a.energy ?? 0; ev.push({ k: 'words', energy: this.drained }); }
      if (a.type === 'curse') this.pendingCurse = Math.max(0, a.count ?? 0);
      for (const e of en.applyInstant(a)) ev.push({ k: 'enemy', ev: e });
      if (phaseNow === 'def') this.foeGuardFx(fxNow, ev);
      en.endAct(false);
    }
    const sip = en.rules.shieldFeed;
    if (sip && isDamaging(a) && this.heroShield > 0) {
      const v = Math.min(en.maxHp - en.hp, Math.floor((this.heroShield * sip.v) / 100));
      if (v > 0) { en.hp += v; ev.push({ k: 'foe', name: sip.name }); ev.push({ k: 'enemy', ev: { kind: 'heal', amount: v, hp: en.hp } }); }
    }
    const dues = Math.min(this.hero.gold, en.rules.tribute?.v.gold ?? 0);
    if (dues > 0 && en.rules.tribute && this.hero.gold >= en.rules.tribute.v.gold) { this.hero.gold -= dues; ev.push({ k: 'steal', gold: dues, by: en.rules.tribute.name }); }
    this.settle(due, ev);
    this.fire('onEnemyTurnEnd', ev, { cond: { enemy: en.status, hurt: this.damageTaken > lost, through }, heroShieldLeft: this.heroShield });
  }

  private foeHeal(pct: number, ev: BEvent[]): void {
    const en = this.enemy, v = Math.min(en.maxHp - en.hp, Math.round((en.maxHp * pct) / 100));
    if (v > 0) { en.hp += v; ev.push({ k: 'enemy', ev: { kind: 'heal', amount: v, hp: en.hp } }); }
  }

  /** Реакция рук врага после удара: те же эффекты, что у героя в Атаке. */
  private foeAttackFx(id: string, dealt: number, ev: BEvent[]): void {
    const fx = ASGAL.foeFx.atk, en = this.enemy;
    if (en.isDead || this.hero.hp <= 0) return;
    if (id === 'magma') this.burnHero(fx.magma, ev);
    if (id === 'sandwall') { en.shield += Math.round((dealt * fx.sandwall) / 100); ev.push({ k: 'enemy', ev: { kind: 'block', shield: en.shield } }); }
    if (id === 'spring') this.foeHeal(fx.spring, ev);
  }

  /** Реакция рук врага в Защите: держится до его следующего хода. */
  private foeGuardFx(id: string, ev: BEvent[]): void {
    const fx = ASGAL.foeFx.def, g = this.enemy.guard;
    if (id === 'steam') g.veil = fx.steam;
    if (id === 'magma') g.sear = fx.magma;
    if (id === 'storm') g.damp = fx.storm;
    if (id === 'sandwall') g.keep = fx.sandwall;
    if (id === 'flare') this.enemy.stoke += fx.flare;
    if (id === 'spring') this.foeHeal(fx.spring, ev);
  }

  /** Горение, Шипы и отраженный удар: урон мимо Щита с учетом «Белого жара». */
  private direct(n: number, ev: BEvent[]): number {
    const b = this.rules.direct;
    if (b && n > 0) ev.push({ k: 'spell', slot: b.src.slot, text: spellPopup(b.src.spell), popup: spellPopup(b.src.spell) });
    return this.enemy.damageDirect(b ? n * b.mult : n);
  }

  private ticks(ev: BEvent[]): void {
    const en = this.enemy;
    this.burnRow = this.lit ? this.burnRow + 1 : 0;
    this.lit = false;
    this.peak('burnRow', this.burnRow);
    const n = en.st('burn');
    if (n > 0) {
      const d = this.direct(n, ev);
      ev.push({ k: 'enemyDamage', amount: d, hp: en.hp, source: 'burn' });
      this.fire('onBurnTick', ev, { cond: { enemy: en.status } });
      if (en.isDead) return;
      if (!this.rules.burnForever && !this.rules.hold && !this.burnHeld && en.fadeBurn() <= 0) ev.push({ k: 'statusRemoved', id: 'burn' });
      if (this.rules.burnGrow > 1) en.growBurn(this.rules.burnGrow, statusById('burn')?.maxStack ?? 999);
    }
    if (this.scald.left > 0) {
      this.scald.left--;
      this.loseHp(this.scald.hp, ev);
      ev.push({ k: 'scald', hp: this.scald.hp, turns: this.scald.left });
    }
    this.burnHeld = false;
    this.thorns = this.thornsBase;
    this.nextShield = Math.max(this.frozen, en.rules.still ? Math.min(this.heroShield, this.newShield) : 0);
    this.heroShield = 0;
    this.frozen = 0;
    this.fog = 0;
    this.burnGuard = 0;
    this.silenced = this.pendingSilence;
    this.pendingSilence = false;
    // Проклятия, наложенные в прошлом ходу (и свечой — в этом), снимаются
    for (const [uid, until] of this.curses) if (until <= this.turn) this.curses.delete(uid);
  }

  private endTurn(ev: BEvent[]): void {
    this.fire('onTurnEnd', ev, { per: { energyLeft: this.energy } });
    this.carry = Math.min(Math.max(ENERGY.carryMax, this.rules.seed), this.energy) + this.energyNextBonus;
    const p = this.past;
    p.healPrev = p.healNow; p.healNow = false;
    p.quiet = !this.reacted; this.reacted = false;
    p.turnPrev = p.turnRunes; p.turnRunes = 0;
    this.energyNextBonus = 0;
    this.drawCards(this.handSize - this.hand.length, ev, false);
    if (this.pendingCurse > 0) {
      this.curseRunes(this.pendingCurse, this.turn + 1, ev);
      this.pendingCurse = 0;
    }
    this.enemy.hushed = false;
    const prevResist = this.enemy.resist;
    const ph = this.enemy.endTurn();
    if (ph) ev.push({ k: 'phaseChange', ev: ph });
    if (this.enemy.resist !== prevResist) ev.push({ k: 'resist', element: this.enemy.resist, prev: prevResist });
    this.turn++;
    this.startTurn(ev);
  }

  /** Проклясть count случайных непроклятых рун руки; проклятие живёт до Тиков хода until. */
  private curseRunes(count: number, until: number, ev: BEvent[]): void {
    const cand = this.hand.filter((c) => !this.isCursed(c.uid)).map((c) => c.uid);
    const uids = pickCurseTargets(cand, count, this.rnd);
    for (const u of uids) this.curses.set(u, until);
    if (uids.length) { this.wasCursed = true; ev.push({ k: 'curse', uids }); }
  }

  // дела для открытия артефактов (core/unlocks.ts)
  private waited = false;
  private lit = false;
  private burnRow = 0;
  private fullRow = 0;
  private wasCursed = false;
  private foeShut = false;
  private deed(k: string): void { if (this.hero.tally) bump(this.hero.tally.deeds, k); }
  private peak(k: string, v: number): void { const d = this.hero.tally?.deeds; if (d && v > (d[k] ?? 0)) d[k] = v; }

  private noteWin(): void {
    const { def } = this.enemy, clean = this.damageTaken === 0, hp = this.hero.hp, wood = !!def.runes, deep = this.hero.node > 12 && !wood;
    this.deed(`kill:${def.id}`);
    if (def.elite) { this.deed(`elite:${def.id}`); if (deep) this.deed('eliteDeep'); else if (this.hero.node >= 6) this.deed('eliteRoad'); if (clean) this.deed('cleanElite'); }
    if (deep) { this.deed('deepWins'); if (!this.foeShut) this.deed('noShieldWin'); }
    const t = this.hero.tally;
    if (t) t.cleanRow = clean ? (t.cleanRow ?? 0) + 1 : 0;
    this.peak('cleanRow', t?.cleanRow ?? 0);
    if (def.elite && this.reforgeUsed === 0) this.deed('elitePlain');
    if (wood) {
      this.deed('w:wins');
      if (clean) this.deed(`w:clean:${def.id}`);
      if (hp < 10) this.deed('w:thin');
      if (this.turn > 8) this.deed('w:long');
      if (this.reactionsPlayed.has('steam')) this.deed('w:fog');
    }
    if (hp < 10) this.deed('thinWin');
    if (hp <= 10 && def.boss) this.deed('thinBoss');
    if (this.wasCursed) this.deed('curseWin');
    if (this.waited) this.deed('skipWin');
    if (def.id === 'lich' && this.turn < 10) this.deed('fastLich');
    if ((this.lights?.left ?? 0) >= 4) this.deed('lamps');
    if (this.hand.filter((c) => this.isCursed(c.uid)).length >= 3) this.deed('cursedWin');
  }

  /** Герой пал и забег окончен. */
  noteFall(): void {
    if (this.enemy.st('burn') > 0) this.deed('dieBurn');
    if (this.enemy.hp < this.enemy.maxHp * 0.1) this.deed('dieClose');
    if (this.enemy.def.id === 'snuffer') this.deed('dieShimell');
  }

  private checkEnd(ev: BEvent[], at: Phase | 'act' | 'ticks' | 'start'): boolean {
    if (this.over) return true;
    this.hearNews(ev);
    if (this.enemy.isDead) {
      this.won = true;
      // оба пали от одного удара: победа, герой устоял с 1 HP (владелец, 2026-12-25)
      if (this.hero.hp <= 0) ev.push({ k: 'heroHp', delta: this.hero.heal(1 - this.hero.hp), hp: this.hero.hp });
      this.fire('onVictory', ev, { cond: { gold: this.hero.gold, heroHpRatio: this.hpRatio, cursedHand: this.hand.filter((c) => this.isCursed(c.uid)).length } });
      this.phase = 'over';
      this.noteWin();
      ev.push({ k: 'victory' });
      return true;
    }
    if (this.hero.hp <= 0) {
      this.lost = true;
      this.lostAt = at;
      this.phase = 'over';
      ev.push({ k: 'defeat' });
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- движок правил (крючки с побочными эффектами)

  private fire(hook: SpellHook, ev: BEvent[], o: {
    phase?: Phase; cond?: CondCtx; per?: PerCtx; result?: number; played?: Card[]; returnUids?: number[];
    contrib?: Map<number, number>; blocked?: number; heroShieldLeft?: number; strike?: number; reaction?: string;
  }): void {
    for (const ref of rulesFor(this.spells, hook, o.phase)) {
      if (this.firing.has(ref.key)) continue; // защита от рекурсии onStatusApplied
      if (!condOk(ref.rule.if, { past: this.past, ...o.cond, row: this.spells, slot: ref.slot })) continue;
      const lim = ref.rule.limit;
      if (lim?.perTurn !== undefined && (this.turnCount.get(ref.key) ?? 0) >= lim.perTurn) continue;
      if (lim?.perBattle !== undefined && (this.battleCount.get(ref.key) ?? 0) >= lim.perBattle) continue;
      this.turnCount.set(ref.key, (this.turnCount.get(ref.key) ?? 0) + 1);
      this.battleCount.set(ref.key, (this.battleCount.get(ref.key) ?? 0) + 1);
      this.firing.add(ref.key);
      for (const id of madeBy(ref.rule)) { if (!this.made.has(id)) this.made.set(id, new Set()); this.made.get(id)!.add(ref.spell.id); }
      try {
        for (const a of ref.rule.do) this.exec(ref, a, ev, o);
      } finally {
        this.firing.delete(ref.key);
      }
    }
  }

  /**
   * Какие джокеры усилили друг друга в этой фазе. Подсчёт: вдвоём дают заметно больше, чем порознь (проба без каждого).
   * Между фазами: один создал то, чем пользуется другой (поджёг — и бьёт по горящему).
   */
  private chainOf(played: Card[], ctx: ScoreCtx, score: PhaseScore, ev: BEvent[]): number[] {
    const inScore = new Set(score.steps.flatMap((s) => (s.kind === 'spell' ? [s.slot] : [])));
    const fired = new Set([...inScore, ...ev.flatMap((e) => (e.k === 'spell' ? [e.slot] : []))]);
    if (fired.size < 1 || this.spells.length < 2) return [];
    const out = new Set<number>();
    const total = (skip: number[]): number => {
      const spells = this.spells.filter((_, i) => !skip.includes(i));
      return scorePhase(played, { ...ctx, spells, rules: buildRules(spells) }).total;
    };
    const list = [...inScore];
    if (list.length > 1) {
      const all = total([]);
      const solo = new Map(list.map((i) => [i, total([i])]));
      list.forEach((i, k) => list.slice(k + 1).forEach((j) => {
        if (all - solo.get(i)! - solo.get(j)! + total([i, j]) >= all * CHAIN_SHARE) { out.add(i); out.add(j); }
      }));
    }
    for (const slot of fired) for (const rule of this.spells[slot]?.effect ?? []) for (const id of usedBy(rule)) {
      for (const by of this.made.get(id) ?? []) {
        const from = this.spells.findIndex((s) => s.id === by);
        if (from >= 0 && from !== slot) { out.add(from); out.add(slot); }
      }
    }
    return [...out].sort((a, b) => a - b);
  }

  private exec(ref: RuleRef, a: SpellAction, ev: BEvent[], o: {
    per?: PerCtx; result?: number; played?: Card[]; returnUids?: number[]; contrib?: Map<number, number>; blocked?: number; heroShieldLeft?: number;
    strike?: number; reaction?: string;
  }): void {
    const src = (from?: string) => (from === 'result' ? o.result : from === 'strike' ? o.strike : from === 'past3' ? this.strikes.reduce((n, v) => n + v, 0) : o.blocked) ?? 0;
    const say = (text: string) => ev.push({ k: 'spell', slot: ref.slot, text, popup: spellPopup(ref.spell) || text });
    const per: PerCtx = { ...o.per, spellsRight: Math.max(0, this.spells.length - 1 - ref.slot), stored: this.stored[ref.spell.id] ?? 0,
      cursedInHand: this.hand.filter((c) => this.isCursed(c.uid)).length, spellCount: this.spells.length, stacks: this.stacks[ref.spell.id] ?? 0 };
    switch (a.type) {
      case 'applyStatus': {
        if (!a.status) break;
        const v = a.from ? this.fromAmount(a, src(a.from), o.per?.elems) : perValue({ ...a, value: a.amount ?? a.value }, per);
        if (v <= 0) break;
        say(fmt(STR.v2.fxStatus, { name: statusName(a.status), v }));
        this.applyStatus(a.status, v, ev);
        break;
      }
      case 'burnTick': {
        const n = this.enemy.st('burn');
        if (n <= 0 || this.enemy.isDead) break;
        const d = this.direct(n, ev);
        say(fmt(STR.v2.fxTick, { v: d }));
        ev.push({ k: 'enemyDamage', amount: d, hp: this.enemy.hp, source: 'burn' });
        this.fire('onBurnTick', ev, { cond: { enemy: this.enemy.status } });
        break;
      }
      case 'nextAtk':
        say(fmt(STR.v2.fxNextAtk, { v: a.value ?? 0 }));
        this.chargeAttack(a.value ?? 0, ev);
        break;
      case 'carryShield': {
        const v = Math.floor((o.result ?? 0) * Math.min(1, a.ratio ?? 0));
        if (v <= 0) break;
        this.frozen += v;
        say(fmt(STR.v2.fxFrozen, { v }));
        ev.push({ k: 'frozen', amount: v, total: this.frozen });
        break;
      }
      case 'damageEnemy': {
        const v = Math.floor(src(a.from) * (a.ratio ?? 0));
        if (this.enemy.isDead) break;
        if (v <= 0) break;
        const d = a.from === 'result' || a.from === 'past3' ? this.enemy.damageDirect(v) : this.direct(v, ev);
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
      case 'lateStrike':
        this.snow = Math.floor((o.result ?? 0) * (a.ratio ?? 0));
        break;
      case 'weakNext':
        this.hush = Math.max(this.hush, a.value ?? 0);
        say(spellPopup(ref.spell));
        break;
      case 'jam':
        this.enemy.jam();
        this.refreshRules();
        say(spellPopup(ref.spell));
        ev.push({ k: 'snap' });
        break;
      case 'keepShield': {
        const v = Math.floor((o.heroShieldLeft ?? 0) * (a.ratio ?? 0));
        if (v <= 0) break;
        this.frozen += v;
        say(fmt(STR.v2.fxFrozen, { v }));
        ev.push({ k: 'frozen', amount: v, total: this.frozen });
        break;
      }
      case 'clearStored':
        this.stored[ref.spell.id] = 0;
        break;
      case 'addStack':
        this.stacks[ref.spell.id] = (this.stacks[ref.spell.id] ?? 0) + (a.count ?? 1);
        break;
      case 'addMemory':
        if (this.hero.memory) this.hero.memory[ref.spell.id] = (this.hero.memory[ref.spell.id] ?? 0) + (a.count ?? 1);
        say(STR.v2.fxMemory);
        break;
      case 'holdBurn':
        this.burnHeld = true;
        break;
      case 'growThorns': {
        const v = Math.floor((o.result ?? 0) * (a.ratio ?? 0));
        if (v <= 0) break;
        this.thornsBase += v;
        say(fmt(STR.v2.fxStatus, { name: statusName('thorns'), v }));
        this.applyStatus('thorns', v, ev);
        break;
      }
      case 'raiseReaction':
        if (!o.reaction || (this.masteryNow[o.reaction] ?? 1) >= MASTERY.maxLevel) break;
        this.raised[o.reaction] = (this.raised[o.reaction] ?? 0) + 1;
        say(fmt(STR.v2.fxLevel, { v: 1 }));
        break;
      case 'cutStrike':
        this.enemy.cut = Math.max(this.enemy.cut, a.value ?? 0);
        break;
      case 'returnRune': {
        const played = (o.played ?? []).filter((c) => !this.isCursed(c.uid));
        if (!played.length || !o.returnUids) break;
        // сильнейшая по вкладу; при равенстве — левее
        const val = (c: Card) => o.contrib?.get(c.uid) ?? c.power;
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
      case 'loseHp': {
        const v = perValue(a, per);
        if (v <= 0) break;
        say(fmt(STR.v2.hpLoss, { v }));
        // после победы штраф не убивает
        this.loseHp(this.won ? Math.min(v, this.hero.hp - 1) : v, ev);
        break;
      }
      case 'gold': {
        const g = a.value ?? 0;
        this.hero.gold = Math.max(0, this.hero.gold + g);
        this.syncBoost();
        say(fmt(STR.v2.fxGold, { v: g }));
        ev.push({ k: 'gold', amount: g });
        break;
      }
      case 'heal': {
        const v = perValue(a, per);
        if (v <= 0) break;
        say(fmt(STR.v2.fxHeal, { v: this.healOf(v) }));
        this.healHero(this.healOf(v), ev);
        break;
      }
      case 'curseHand':
        say(STR.v2.fxCurse);
        this.curseRunes(a.count ?? 1, this.turn, ev);
        break;
    }
  }
}
