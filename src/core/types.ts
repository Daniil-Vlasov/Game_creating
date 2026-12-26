export type ElementId = 'fire' | 'air' | 'earth' | 'water';
export type Affinity = 'attack' | 'defense';
/** Фаза хода: Атака или Защита. */
export type Phase = 'atk' | 'def';
export type Target = 'atk' | 'def' | 'both';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'cursed';

/** Руна колоды забега: стихия, Сила и цена (по рангу). rank — неизменный ранг (имя, цена), power — Сила (меняется улучшениями). */
export interface Card {
  uid: number;
  element: ElementId;
  power: number;
  rank: number;
  rarity?: Rarity;
  /** Сколько раз руна закалена у костра за забег (насечки 1..3 на виде; Сила уже прибавлена в power). */
  tempered?: number;
}

// ---------------------------------------------------------------- реакции (v0.10.0), статусы, мастерство

/** Что делает эффект реакции (reactions.json → _effects). */
export type FxType =
  | 'none' | 'total' | 'power' | 'dodge' | 'burn' | 'burnGuard' | 'double' | 'nextAtk'
  | 'bolt' | 'weaken' | 'shield' | 'carry' | 'leech' | 'heal';

export interface ReactionPhaseDef {
  type: FxType;
  /** Число эффекта на уровнях мастерства 1..5. */
  value: number[];
  /** leech: доля удара, %. */
  ratio?: number;
  /** Строка справочника: {v} — число. */
  desc: string;
  /** Строка в бою: {v} — число, {n} — посчитанный итог, {t} — ходов Горения. */
  live: string;
}

export interface ReactionDef {
  id: string;
  name: string;
  icon: string;
  kind: 'none' | 'pure' | 'pair' | 'all';
  pair?: [ElementId, ElementId];
  /** База [Сила, Множ.] на уровнях 1..5. */
  levels: [number, number][];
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
  /** Горение: сколько ходов держится одно наложение. */
  turns?: number;
  healCut?: number;
  mult?: number;
}

export interface TraitDef {
  id: string;
  name: string;
  /** Жёсткость: 1 — начало пути … 4 — Лич. */
  tier: number;
  immune: string[];
  /** Чем пассивка ломает привычную тактику героя (v0.11). */
  rule?: TraitRule;
  /** Одна фраза о пассивке на постере боя, по-людски. */
  poster: string;
  /** Ослабление статуса: при наложении amount = floor(amount × mult), не ниже 1 (Пепельный: burn 0.5). */
  statusMult?: Record<string, number>;
  desc: string;
  /** Лечение врага снимает с него этот статус (slimy: burn). */
  healClears?: string;
}

/** Правила пассивки (statuses.json → traits.rule). Все числа — в данных. */
export interface TraitRule {
  /** Каждый ход корни держат столько рун руки: играть их нельзя. */
  roots?: number;
  /** Стихия, сыгранная больше всего за прошлый ход, дает ½ Силы. */
  gaze?: boolean;
  /** За каждый новый рекорд удара героя его удары сильнее на N % до конца боя. */
  pride?: number;
  /** Фонарь погашен: второй жизни нет. */
  noLamp?: boolean;
  /** Доля Силы первой руны Атаки. */
  firstRune?: number;
  /** Доля Силы самой сильной руны Атаки. */
  topRune?: number;
  /** Доля Силы рун стихии, с которой началась прошлая Атака. */
  echoElement?: number;
  /** Атака из max и меньше рун: −pct %. */
  thinAtk?: { max: number; pct: number };
  /** Щит из max и меньше рун: −pct %. */
  thinDef?: { max: number; pct: number };
  /** Реакция та же, что в прошлой Атаке: −N % Атаки. */
  repeatAtk?: number;
  /** Прибавка к пределу рун в фазе (отрицательная). */
  maxRunes?: number;
  /** Руны срабатывают справа налево. */
  reverse?: boolean;
  /** Какой артефакт молчит: случайный каждый ход или самый левый. */
  mute?: 'turn' | 'left';
  /** Множитель лечения героя. */
  healMult?: number;
  /** HP героя ниже доли below: удары сильнее на pct %. */
  lowHp?: { below: number; pct: number };
  /** Золото за ход, в который удар прошёл мимо Щита. */
  pickpocket?: number;
  /** Каждый ход забирает gold; нечем платить — удары сильнее на pct %. */
  tribute?: { gold: number; pct: number };
  /** % макс. HP врага за каждую неистраченную энергию фазы. */
  energyHeal?: number;
  /** % урона Атаки прибавится к следующему удару врага. */
  mirror?: number;
  /** Стая из n: бьют все живые (число по остатку HP); angry - на сколько % злее остальные за каждого павшего. */
  pack?: { n: number; angry?: number };
  /** Один раз за бой встает после смерти с таким % HP. */
  undying?: number;
  /** За одну Атаку теряет не больше N % макс. HP. */
  capHit?: number;
  /** Пока готовит удар, молчит самый левый артефакт. */
  chargeMute?: boolean;
  /** Каждая руна стихии element в Атаке героя: следующий удар врага сильнее на pct %. */
  feed?: { element: ElementId; pct: number };
  /** Доля Силы последней руны Защиты. */
  lastDef?: number;
  /** Сколько % Щита, оставшегося после его удара, он забирает себе в HP. */
  shieldFeed?: number;
  /** Темнота: каждый ход прячет n рун руки (видна только цена). Руна стихии light в Атаке открывает их. */
  dark?: { n: number; light: ElementId };
  /** Каждая руна Атаки сверх over снимает с героя hp. */
  scorch?: { over: number; hp: number };
  /** Гаснущий зал: огней turns, каждый ход гаснет один; погас последний - смерть. back - сколько зажигает фонарь, когда поднимает героя. */
  dusk?: { turns: number; back: number };
  // --- Асгал (asgal.json): правила полян действуют и на героя, и на врага
  /** Руны этой стихии дают половину Силы. */
  sleep?: ElementId;
  /** Первая руна фазы дает Силу дважды. */
  echoFirst?: boolean;
  /** Щит держится до следующего хода. */
  still?: boolean;
  /** Каждый N-й ход Атака героя не наносит урона. */
  evade?: number;
  /** Руна, которой выбили руну врага, пропадает до конца боя. */
  snatch?: boolean;
  /** Щит в начале хода t: N % макс. HP, умноженные на t. */
  tide?: number;
  /** Показывает две стихии: Атака, начатая ими, - удар hit % от обычного, иначе miss %. */
  dance?: { hit: number; miss: number };
  /** Гроза врага в Защите: ближайшая Атака героя слабее на N %. */
  damp?: number;
}

/** Руна в руке врага (Асгал): доля удара, которую она несет; out - выбита. */
export interface FoeRune { el: ElementId; w: number; out: boolean }

/** Сменный резист (enemies.json → resist): руны этой стихии дают powerMult Силы, реакцию дают как обычно. */
export interface ResistDef { every: number; powerMult: number }

/** Трек мастерства: id = id реакции, растит обе фазы. */
export interface MasteryTrack { id: string }

// ---------------------------------------------------------------- заклинания v2 (spells-v2.md)

export type SpellHook =
  | 'passive' | 'onBattleStart' | 'onTurnStart' | 'onReforge' | 'onEnergySpent' | 'onReaction' | 'onRunePlayed'
  | 'onScore' | 'onStatusApplied' | 'onEnemyHit' | 'onEnemyMiss' | 'onThorns' | 'onBurnTick' | 'onEnemyTurnEnd'
  | 'onEnemyAct' | 'onCurio' | 'onPhaseEnd' | 'onTurnEnd' | 'onVictory' | 'onBattleEnd';

export interface SpellCond {
  reaction?: string[];
  runes?: { min?: number; max?: number };
  enemyAny?: string[];
  enemyLacks?: string[];
  /** Реакция фазы та же, что в прошлой фазе («Без реакции» не считается). */
  sameReaction?: boolean;
  /** Каждый n-й розыгрыш реакции id за бой. */
  everyPlay?: { id: string; n: number };
  /** Реакция есть и не та, что в прошлой фазе. */
  otherReaction?: boolean;
  /** Реакция прошлой фазы — одна из этих. */
  prev?: string[];
  /** Стихия была среди рун прошлой фазы. */
  prevElem?: string;
  /** Каждая n-я одинаковая реакция подряд. */
  streak?: number;
  /** Сыграно проклятых рун не меньше. */
  cursedMin?: number;
  /** Проклятых рун в руке не меньше. */
  cursedHand?: number;
  /** Герой терял HP после прошлой Атаки. */
  hurt?: boolean;
  /** HP полное. */
  heroFull?: boolean;
  /** Враг в этот ход не ударит. */
  foeCalm?: boolean;
  /** У врага есть Щит. */
  foeShield?: boolean;
  /** Враг - элита или босс. */
  foeStrong?: boolean;
  /** Рун стихий в фазе от 2, и ни одна стихия не повторяется. */
  elemUnique?: boolean;
  /** Не меньше n рун, и Сила на них растет слева направо. */
  rising?: number;
  /** Энергия фазы потрачена вся. */
  energyAll?: boolean;
  /** Ход боя: не позже max, каждый every-й, нечетный / четный. */
  turn?: { min?: number; max?: number; every?: number; odd?: boolean };
  /** Герой лечился в этот ход / в прошлый ход. */
  healedNow?: boolean;
  healedPrev?: boolean;
  /** Рун столько же, сколько в прошлой фазе, / на n больше; в прошлой фазе их было ровно prevRunes. */
  sameCount?: boolean;
  countStep?: number;
  prevRunes?: number;
  /** Первая руна той же стихии, что последняя в прошлой фазе. */
  follows?: boolean;
  /** За прошлый ход ни одной реакции. */
  quiet?: boolean;
  /** Стихии те же и в том же порядке, что в прошлой Атаке. */
  chant?: boolean;
  /** Рун за ход столько же, сколько за прошлый: эта Защита и следующая Атака. */
  round?: boolean;
  /** Враг ударил сквозь Туман и ни разу не промахнулся. */
  through?: boolean;
  /** Рун стихии в фазе нет. */
  elemLacks?: string;
  /** Золота не меньше. */
  goldMin?: number;
  /** Золота меньше. */
  goldBelow?: number;
  /** Каждая n-я Атака боя. */
  everyAttack?: number;
  /** Атака сильнее прошлой Атаки этого боя. */
  stronger?: boolean;
  /** HP врага ниже этой доли. */
  enemyHpBelow?: number;
  /** Действие врага. */
  action?: string;
  status?: string;
  blocked?: { min: number };
  /** Артефакты есть и слева, и справа. */
  flanked?: boolean;
  /** Соседи слева и справа одной редкости. */
  alike?: boolean;
  /** Слева и справа поровну артефактов, и не ноль. */
  balanced?: boolean;
  win?: boolean;
  heroHpBelow?: number;
  /** v0.7 (jokers-v0.7.md): в фазе есть руна стихии (массив — все перечисленные). */
  elem?: string | string[];
  /** v0.7: рун стихии elem в фазе не меньше. */
  elemMin?: number;
  /** v0.7: стихия первой / последней руны фазы. */
  first?: string;
  last?: string;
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
  /** Реакция (pairMult, pairMin). */
  id?: string;
  /** Только в этой фазе (pairMult, pairMin). */
  phase?: Phase;
  delta?: number;
  /** v0.7 (jokers-v0.7.md): шаг растущего mulMult, вторая стихия elementAlias и т.п. */
  step?: number;
  also?: string;
  to?: string;
  slot?: number;
}

export interface SpellRule {
  trigger: SpellHook;
  phase?: Target;
  if?: SpellCond;
  do: SpellAction[];
  limit?: { perTurn?: number; perBattle?: number };
}

/** sell - ничего не продавать, rest - не отдыхать у костра, skip - не пропускать фаз, element - не играть одну стихию. */
export type Vow = 'sell' | 'rest' | 'skip' | 'element' | 'back';
/** Слово, которое просят жители Асгала. */
export type Word = 'rest' | 'element' | 'back';

export interface SpellDef {
  id: string;
  name: string;
  rarity: Rarity;
  price: number;
  icon: string;
  /** Правило: на карте пака и в окне, до 2 строк; проклятие - после «Проклятие:». */
  full: string;
  slotHint?: string;
  effect: SpellRule[];
  penalty?: SpellRule[];
  /** Встречается только в подземелье. */
  where?: 'deep';
  /** Вещь Асгала: после открытия выпадает везде, там - чаще. */
  wood?: boolean;
  /** Обещание: чего герой не делает, пока вещь при нем. Нарушил - вместо effect остается broken, вещь не снять и не продать. */
  vow?: Vow;
  /** Дана жителем Асгала за слово. */
  word?: boolean;
  broken?: SpellRule[];
  brokenText?: string;
  /** Слово уже нарушено. */
  spoiled?: boolean;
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

export type EnemyActionType = 'attack' | 'heavy' | 'block' | 'curse' | 'buff' | 'heal' | 'steal' | 'multi' | 'silence' | 'drain' | 'charge' | 'crush' | 'stagger' | 'words' | 'petals' | 'gloom' | 'aura';
/** Руна Асгала: Тьма или Свет. Своей стихии и Силы у нее нет. */
export type GlowId = 'dark' | 'light';

/** Действие врага (схема — docs/balance.md). Поля зависят от type. */
export interface EnemyAction {
  type: EnemyActionType;
  /** Свое имя действия на экране (Дор бьется лесом). */
  name?: string;
  /** petals: сколько HP снимет мимо Щита. */
  hp?: number;
  /** Урон одного удара (attack/heavy/multi/curse/steal/silence/drain) или величина (block/buff/heal). */
  value?: number;
  /** curse — сколько рун проклясть. */
  count?: number;
  /** steal — сколько золота украсть. */
  gold?: number;
  /** multi — число ударов. */
  hits?: number;
  /** multi стаи — бьют все живые: число ударов считается по остатку HP (пассивка pack). */
  pack?: boolean;
  /** charge — сколько ходов враг готовит удар; потом бьет на value (crush). */
  turns?: number;
  /** charge — какую долю макс. HP (в %) надо снять за время подготовки, чтобы удар сорвался. */
  break?: number;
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
  /** У фазы своя полоса HP: прошлая кончилась - враг встает в новом облике, лишний урон пропадает (Дор). */
  hp?: number;
  /** На таком % HP враг прекращает бой сам: это победа героя. */
  yield?: number;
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
  /** Встречается только как элита, со своими двумя пассивками. */
  unique?: boolean;
  id: string;
  name: string;
  /** Кто это и почему нападает: строка в карточке врага и в глоссарии. */
  about?: string;
  trait?: string;
  traits?: string[];
  hp: number;
  /** Устарело: [min,max] урона, только для совместимости. */
  attack?: [number, number];
  reward: number;
  sprite: string;
  boss: boolean;
  /** У босса свой вид на каждую фазу: спрайты enemy-<sprite>-1… */
  looks?: boolean;
  rage?: RageDef;
  actions?: EnemyActions;
  phases?: EnemyPhase[];
  /** v0.8: цикл сменного резиста. */
  resists?: ElementId[];
  /** Лич: на бой выпадает roll[0]–roll[1] пассивок из pool, по одной на фазу. */
  traitPool?: { pool: string[]; roll: [number, number] };
  /** Элитный враг: собран GameState.enemyOf из обычного. */
  elite?: boolean;
  /** Асгал: какие стихии приходят в руку, сколько рун в руке, правило поляны (asgal.json → rules), сильный враг. */
  runes?: ElementId[];
  hand?: number;
  glade?: string;
  strong?: boolean;
  /** Своя руна Света или Тьмы: сыграет раз за бой (ход - asgal.json → glow.foeTurn). */
  glow?: GlowId;
}

// ---------------------------------------------------------------- маршрут и события

export type RouteNodeBase =
  | { type: 'enemy'; id: string; elite?: boolean }
  | { type: 'event'; id: string }
  | { type: 'campfire' }
  /** Ворота подземелья (v0.13): привал перед спуском. */
  | { type: 'gates' }
  /** Кузница гномов (v0.13.2): перековка рун и полка диковинок. */
  | { type: 'forge' }
  /** Каменные кости (v0.13.3): гномья игра. */
  | { type: 'stones' };

/** Точка маршрута-графа: next — индексы точек следующего слоя, куда можно пойти. */
/** ids - несколько мест на выбор для точки-события: какое выпадет, решает сид забега; not - это место не выпадет, если в забеге уже было то. */
export type RouteNode = RouteNodeBase & { next?: number[]; ids?: string[]; not?: Record<string, string>; /** Точка есть, только если на прошлой развилке герой дрался. */ afterFight?: boolean };

export interface EventOutcome {
  gold?: number;
  hp?: number;
  spell?: Rarity;
  /** ±Сила случайной руне (отрицательное — ослабление, Сила не ниже 1). */
  upgradeRandom?: number;
  /** +N уровня случайному packable-треку мастерства (ниже maxLevel). */
  mastery?: number;
  /** Случайная руна подменена: другая стихия, Сила на столько больше (v0.12). */
  swap?: number;
  /** Случайная диковинка (v0.13.3); слоты полны - золото. */
  curio?: number;
  /** Схваченный артефакт пропал (неожиданные события, core/surprise.ts). */
  lose?: boolean;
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
  swap?: [number, number];
  curio?: number;
  lose?: boolean;
  outcome: string;
}

export interface EventOption {
  /** Подпись без чисел исхода (цена — в cost, экран показывает её сам). */
  label: string;
  /** Плата золотом: единственное число, видимое до выбора; списывается до розыгрыша. */
  cost?: number;
  /** Туман: набор исходов, выбирается один по весам. Нет — опция без исхода (уход, покер): result/outcome. */
  outcomes?: FogOutcome[];
  /** Гость на дороге называет цену на кнопке: плата или возможный штраф (вилка берется из outcomes). */
  tell?: 'pay' | 'fine';
  /** Бросок кубика после выбора — только анимация (грань не несёт смысла). */
  dice?: boolean;
  result?: EventOutcome;
  outcome?: string;
  minigame?: { type: 'poker'; table: string };
  /** Огонь, в котором герой закаляет руны: как у костра, за золото и сколько угодно раз; событие не кончается. */
  temper?: boolean;
  /** Разговор за этим вариантом: id для записи досье (when.events). */
  met?: string;
}

export interface EventDef {
  id: string;
  kind?: 'dice' | 'tavern';
  /** Только в подземелье (v0.13.3). */
  where?: 'deep';
  title: string;
  text: string;
  options: EventOption[];
}

// ---------------------------------------------------------------- экономика v0.6 (docs/systems/economy-v0.6.md)

export type PackId = 'spell' | 'spellRare' | 'mastery' | 'rune';

export interface PackDef {
  id: PackId;
  name: string;
  /** Как зовут этот пак люди: о рунах они не знают (владелец, 2026-12-24). */
  nameRoad?: string;
  icon: string;
  price: number;
  show: number;
  pick: number;
  desc: string;
  /** Шансы редкостей: артефакты - вес всей редкости (v0.11.2), руны - прибавка к Силе. */
  rarityWeights?: Partial<Record<Rarity, number>>;
  rankWeights?: number[];
  /** Пак рун: прибавка к Силе по редкости. */
  rarityPower?: Partial<Record<Rarity, number>>;
}

export type PackCard =
  | { kind: 'spell'; spell: SpellDef }
  | { kind: 'mastery'; track: string; from: number; to: number }
  | { kind: 'rune'; card: Card };

export interface PackOffer {
  pack: PackDef;
  cards: PackCard[];
  /** Не пак, а находка с дороги: артефакт из события, которому не хватило слота. */
  found?: boolean;
  /** Пак из Гнезда в шапке: обычный пак, но открывается на дороге. */
  nest?: boolean;
}

export interface EconomyDef {
  startGold: number;
  battleGold: {
    rewardMult: number;
    tempo: { max: number; per: number };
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
    rerollWeights: Record<string, number>;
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
  /** Ярость врага в конце боя. */
  rage: number;
  overkill: number;
  enemyMaxHp: number;
  distinctReactions: number;
  trackPlays: Map<string, number>;
  /** Реакция → порядковый номер последнего розыгрыша (равенство в Практике). */
  trackLast?: Map<string, number>;
}

export type GoldLineKey = 'reward' | 'tempo' | 'unhurt' | 'overkill' | 'variety' | 'spells' | 'interest' | 'curio';

export interface GoldLine {
  key: GoldLineKey;
  n?: number;
  gold: number;
}

export interface VictoryResult {
  lines: GoldLine[];
  gold: number;
  practice?: { track: string; level: number };
  /** Найденная диковинка. */
  curio?: string;
}
