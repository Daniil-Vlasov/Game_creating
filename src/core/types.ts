export type ElementId = 'fire' | 'air' | 'earth' | 'water';
export type Affinity = 'attack' | 'defense';
/** Фаза хода: Атака или Защита. */
export type Phase = 'atk' | 'def';
export type Target = 'atk' | 'def' | 'both';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'cursed';

/** Руна колоды забега. rank — неизменный ранг (имя, цена, свойство), power — Сила (меняется улучшениями). */
export interface Card {
  uid: number;
  element: ElementId;
  power: number;
  rank: number;
  /** props[0] — свойство ранга, props[1..] — из паков. */
  props: string[];
  rarity?: Rarity;
  /** Сколько раз руна закалена у костра за забег (насечки 1..3 на виде; Сила уже прибавлена в power). */
  tempered?: number;
}

// ---------------------------------------------------------------- реакции, статусы, свойства, мастерство

/** Эффект реакции/печати/детонации (cards-v2-spec.md, раздел 5). Параметры зависят от type. */
export interface ReactionEffect {
  type: string;
  elements?: ElementId[];
  element?: ElementId;
  ratio?: number;
  turns?: number;
  count?: number;
  value?: number;
  perRune?: number;
  hits?: number;
  cut?: number;
  status?: string;
  fromStatus?: string;
  id?: string;
  ifEnemy?: string;
  unlessEnemy?: string;
}

export interface ReactionPhaseDef {
  name: string;
  desc: string;
  effects: ReactionEffect[];
}

export interface ReactionDef {
  id: string;
  name: string;
  icon: string;
  requirement: { type: string; element?: ElementId; a?: ElementId; b?: ElementId; count?: number };
  levels: { atk: [number, number][]; def: [number, number][] };
  atk: ReactionPhaseDef;
  def: ReactionPhaseDef;
}

export interface StatusDef {
  id: string;
  name: string;
  on: 'enemy' | 'hero';
  icon: string;
  stack: 'add' | 'max' | 'none';
  maxStack: number;
  decay: string;
  desc: string;
  decayFactor?: number;
  healCut?: number;
  mult?: number;
  immuneTurns?: number;
  cut?: number;
}

export interface TraitDef {
  id: string;
  name: string;
  icon: string;
  immune: string[];
  /** Ослабление статуса: при наложении amount = floor(amount × mult), не ниже 1 (Пепельный: burn 0.5). */
  statusMult?: Record<string, number>;
  desc: string;
  /** v0.8: лечение врага меняет число меток (slimy: −2). */
  marksOnHeal?: number;
  /** v0.8: лимит меток на враге вместо marks.json → limit (feral: 3). */
  markLimit?: number;
  /** v0.8: в Тиках метки −N (fading). */
  markDecay?: number;
}

// ---------------------------------------------------------------- метки и взрывы v0.8 (docs/design/marks-v0.8.md)

export type MarkId = 'heat' | 'draft' | 'dust' | 'damp';
export type ExplosionId = 'steam' | 'magma' | 'flare' | 'storm' | 'sandwall' | 'spring';

export interface MarkDef { id: MarkId; element: ElementId; name: string; icon: string; desc: string }

export type ExplosionEffect =
  | { type: 'phasePower'; perMark: number }
  | { type: 'status'; status: 'burn' | 'vuln'; perMark: number; round?: 'ceil' | 'floor' }
  | { type: 'stunScaled'; perMark: number; minMult: number }
  | { type: 'frozenShield'; perMark: number }
  | { type: 'heal'; perMark: number };

export interface ExplosionDef { id: ExplosionId; pair: [ElementId, ElementId]; name: string; icon: string; effect: ExplosionEffect; desc: string }

/** Метки на враге: одна стихия, count 0..limit. */
export interface MarksState { element: ElementId | null; count: number }

/** Сменный резист (enemies.json → resist). */
export interface ResistDef { every: number; powerMult: number; blocksMarks: boolean }

export interface RunePropertyDef {
  id: string;
  name: string;
  short?: string;
  source: 'rank' | 'pack';
  rank?: number;
  rarity?: Rarity;
  when: string;
  icon: string;
  desc: string;
  perTurn?: number;
  max?: number;
  draw?: number;
  wear?: number;
  mult?: number;
  minRunes?: number;
  power?: number;
  levels?: number;
  energy?: number;
  powerMult?: number;
  cost?: number;
  penalty?: { type: string; value: number };
}

export interface MasterySeal {
  level: number;
  name: string;
  desc: string;
  set?: Record<string, number | string[]>;
  add?: ReactionEffect[];
}

export interface MasteryTrack {
  id: string;
  reaction: string;
  phase: Phase;
  start: number;
  packable: boolean;
  seals: MasterySeal[];
}

// ---------------------------------------------------------------- заклинания v2 (spells-v2.md)

export type ArchetypeId = 'burn' | 'storm' | 'bulwark' | 'echo' | 'thrift' | 'hex' | 'boom';

export interface ArchetypeDef {
  id: ArchetypeId;
  name: string;
  color: string;
  icon: string;
  desc: string;
}

export type SpellHook =
  | 'passive' | 'onBattleStart' | 'onTurnStart' | 'onReforge' | 'onEnergySpent' | 'onReaction' | 'onRunePlayed'
  | 'onScore' | 'onStatusApplied' | 'onEnemyHit' | 'onThorns' | 'onBurnTick' | 'onEnemyTurnEnd'
  | 'onPhaseEnd' | 'onTurnEnd' | 'onBattleEnd';

export interface SpellCond {
  reaction?: string[];
  runes?: { min?: number; max?: number };
  enemyAny?: string[];
  enemyLacks?: string[];
  echoPlay?: boolean;
  status?: string;
  blocked?: { min: number };
  win?: boolean;
  heroHpBelow?: number;
  /** v0.7 (jokers-v0.7.md): в фазе есть руна стихии (массив — все перечисленные). */
  elem?: string | string[];
  /** v0.7: рун стихии elem в фазе не меньше. */
  elemMin?: number;
  /** v0.7: стихия первой / последней руны фазы. */
  first?: string;
  last?: string;
  /** v0.8: в фазе был взрыв (any) или взрыв одного из id. */
  exploded?: 'any' | string[];
  /** v0.8: на враге ≥ min меток (с element — только этой стихии). */
  marks?: { element?: ElementId; min: number };
}

/** Действие правила (раздел 4.3–4.4): параметры зависят от type. */
export interface SpellAction {
  type: string;
  value?: number;
  per?: string;
  div?: number;
  max?: number;
  min?: number;
  status?: string;
  amount?: number;
  decay?: boolean;
  ratio?: number;
  from?: string;
  pick?: string;
  count?: number;
  minusPer?: string;
  param?: string;
  prop?: string;
  id?: string;
  delta?: number;
  /** v0.7 (jokers-v0.7.md): шаг растущего mulMult, вторая стихия elementAlias и т.п. */
  step?: number;
  also?: string;
  to?: string;
  slot?: number;
  /** v0.8: стихия (marksPerRune, keepMarks, selfExplode). */
  element?: ElementId;
  /** v0.8: взрыв selfExplode. */
  explosion?: string;
  /** v0.8: keepMarks — не больше раз за ход. */
  perTurn?: number;
}

export interface SpellRule {
  trigger: SpellHook;
  phase?: Target;
  if?: SpellCond;
  do: SpellAction[];
  limit?: { perTurn?: number; perBattle?: number };
}

export interface SpellDef {
  id: string;
  name: string;
  rarity: Rarity;
  price: number;
  icon: string;
  archetypes: ArchetypeId[];
  desc: string;
  slotHint?: string;
  effect: SpellRule[];
  penalty?: SpellRule[];
  /** v0.7: стихийная пассивка (значок стихии на иконке). */
  element?: ElementId | 'circle';
  /** v0.7: mult (×Множ.) или rule (ломка правил). */
  kind?: 'mult' | 'rule';
  /** v0.7: подпись срабатывания ≤ 6 символов; «N» → фактический множитель. */
  popup?: string;
  /** v0.7: ключ новой иконки (до неё — icon). */
  iconNew?: string;
}

// ---------------------------------------------------------------- враги

export type EnemyActionType = 'attack' | 'heavy' | 'block' | 'curse' | 'buff' | 'heal' | 'steal' | 'multi' | 'silence' | 'drain';

/** Действие врага (схема — docs/balance.md). Поля зависят от type. */
export interface EnemyAction {
  type: EnemyActionType;
  /** Урон одного удара (attack/heavy/multi/curse/steal/silence/drain) или величина (block/buff/heal). */
  value?: number;
  /** curse — сколько рун проклясть. */
  count?: number;
  /** steal — сколько золота украсть. */
  gold?: number;
  /** multi — число ударов. */
  hits?: number;
  /** drain — сколько энергии отнять в следующем ходу героя. */
  energy?: number;
  /** weighted — вес выбора. */
  weight?: number;
}

export interface EnemyActions {
  mode: 'cycle' | 'weighted';
  list: EnemyAction[];
}

export interface EnemyPhase {
  /** Доля HP, при которой (и ниже) фаза включается. */
  from: number;
  title: string;
  onEnter?: EnemyAction;
  actions: EnemyActions;
  /** Черты фазы — заменяют черты врага, пока фаза активна. */
  traits?: string[];
}

export interface RageDef {
  from: number;
  step: number;
}

export interface EnemyDef {
  id: string;
  name: string;
  trait?: string;
  traits?: string[];
  hp: number;
  /** Устарело: [min,max] урона, только для совместимости. */
  attack?: [number, number];
  reward: number;
  sprite: string;
  boss: boolean;
  rage?: RageDef;
  actions?: EnemyActions;
  phases?: EnemyPhase[];
  /** v0.8: цикл сменного резиста. */
  resists?: ElementId[];
}

// ---------------------------------------------------------------- маршрут и события

export type RouteNodeBase =
  | { type: 'enemy'; id: string }
  | { type: 'event'; id: string }
  | { type: 'campfire' };

/** Точка маршрута-графа: next — индексы точек следующего слоя, куда можно пойти. */
export type RouteNode = RouteNodeBase & { next?: number[] };

export interface EventOutcome {
  gold?: number;
  hp?: number;
  spell?: Rarity;
  /** ±Сила случайной руне (отрицательное — ослабление, Сила не ниже 1). */
  upgradeRandom?: number;
  /** +N уровня случайному packable-треку мастерства (ниже maxLevel). */
  mastery?: number;
}

/**
 * Исход «Тумана» (v0.9, docs/design/events-fog-v0.9.md §1): выбирается по weight; числа — [min, max] включительно,
 * бросаются заново при каждом розыгрыше. В outcome подстановки {hp} {gold} {rune} — модуль выпавшего числа.
 */
export interface FogOutcome {
  weight: number;
  hp?: [number, number];
  gold?: [number, number];
  upgradeRandom?: [number, number];
  spell?: Rarity;
  mastery?: number;
  outcome: string;
}

export interface EventOption {
  /** Подпись без чисел исхода (цена — в cost, экран показывает её сам). */
  label: string;
  /** Плата золотом: единственное число, видимое до выбора; списывается до розыгрыша. */
  cost?: number;
  /** Туман: набор исходов, выбирается один по весам. Нет — опция без исхода (уход, покер): result/outcome. */
  outcomes?: FogOutcome[];
  /** Бросок кубика после выбора — только анимация (грань не несёт смысла). */
  dice?: boolean;
  result?: EventOutcome;
  outcome?: string;
  minigame?: { type: 'poker'; table: string };
}

export interface EventDef {
  id: string;
  kind?: 'dice' | 'tavern';
  title: string;
  text: string;
  options: EventOption[];
}

// ---------------------------------------------------------------- экономика v0.6 (docs/systems/economy-v0.6.md)

export type PackId = 'spell' | 'spellRare' | 'mastery' | 'rune';

export interface RunePackRules {
  sparkChance: number;
  sparkProp: string;
  maxRank: number;
  wardChance: number;
  wardProp: string;
  twinChance: number;
  twinProp: string;
  cursedProp: string;
  excludeProps: string[];
}

export interface PackDef {
  id: PackId;
  name: string;
  icon: string;
  price: number;
  show: number;
  pick: number;
  desc: string;
  rarities?: Rarity[];
  /** Редкий пак: хотя бы одна карта этих редкостей (v0.7). */
  guarantee?: Rarity[];
  rarityWeights?: Record<Rarity, number>;
  rankWeights?: number[];
  rarityRules?: RunePackRules;
}

export type PackCard =
  | { kind: 'spell'; spell: SpellDef }
  | { kind: 'mastery'; track: string; from: number; to: number }
  | { kind: 'rune'; card: Card };

export interface PackOffer {
  pack: PackDef;
  cards: PackCard[];
}

export interface EconomyDef {
  startGold: number;
  battleGold: {
    rewardMult: number;
    tempo: { max: number; perStack: number };
    unhurt: { max: number; step: number };
    overkill: { max: number; step: number };
    variety: { max: number; per: number };
    interest: { per: number; max: number };
  };
  shop: {
    slots: number;
    secondSlot: Record<string, number>;
    weights: Record<string, number>;
    rareFromAct: number;
    rareChance: number;
    rerollBase: number;
    rerollStep: number;
  };
  packs: PackDef[];
  mastery: { practiceMin: number; practiceCap: number; playedWeight: number };
  qa: { goldPerFight: number };
}

/** Статистика боя для золота и Практики (GameState.applyVictory). */
export interface BattleStats {
  turns: number;
  damageTaken: number;
  rageStacks: number;
  overkill: number;
  enemyMaxHp: number;
  distinctReactions: number;
  trackPlays: Map<string, number>;
  /** «реакция.фаза» → порядковый номер последнего розыгрыша (равенство в Практике). */
  trackLast?: Map<string, number>;
}

export type GoldLineKey = 'reward' | 'tempo' | 'unhurt' | 'overkill' | 'variety' | 'spells' | 'interest';

export interface GoldLine {
  key: GoldLineKey;
  n?: number;
  gold: number;
}

export interface VictoryResult {
  lines: GoldLine[];
  gold: number;
  practice?: { track: string; level: number };
}
