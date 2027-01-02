import type { BattleSnap } from './battle';
import { canDrop } from './unlocks';
import { ASGAL, ECONOMY, ELEMENT_ORDER, ELITE, ENEMY_POOLS, GROWTH, EVENTS, HALT, MASTERY, PROGRESS, RARITIES, ROUTE_CFG, ROUTE_LAYERS, ROUTE_PLACES, RULES, SHOP, STR, SPELLS, actOf, elementById, enemyById, eventById, locationOf, packById, traitById } from './data';
import { CURIO_DROP, CURIO_SLOTS, FORGE, curioById, rollCurios, type ForgeWork } from './curios';
import type { StoneGame } from './stones';
import { createDeck, nextUid } from './deck';
import { masteryLevel, openPackCards, packAvailable, practiceTrack, randomMasteryTrack, rerollCostOf, rerollShopPacks, rollShopPacks, trackTitle, victoryGoldLines } from './economy';
import { fmt } from './format';
import { dealTableOpponents, mulberry32, type Visit } from './holdem';
import { growArts, handSizeOf, roadSum, spoil, vowed } from './spells';
import { bump, newTally, type Tally } from './tally';
import { DOR, enterGlade, glade, leaveGlade, newWood, quiet, stepCost, woodFoe, woodMap, type Ask, type WoodState } from './wood';
import type { BattleStats, Card, ElementId, EnemyDef, EventOutcome, GlowId, PackDef, PackId, PackOffer, Rarity, RouteNode, SpellDef, VictoryResult, Vow, Word } from './types';

/** Покер в сохранении. brawl — место того, кто полез в драку (кубик еще не брошен); paid — золото уже выдано, left — неоткрытые трофеи. */
export interface PokerSave {
  eventId: string;
  optionIndex: number;
  visit: Visit;
  buyInGold: number;
  brawl: number;
  paid?: { payout: number; left: string[] };
  /** Глава истории за этим столом уже рассказана. */
  told?: boolean;
}

/** Погост: отсюда и до башни всегда темно. */
const GRAVE = 6;
const GATES = ROUTE_LAYERS.findIndex((l) => l[0].type === 'gates');
const gap = (p: { from: number; to: number }, n: number): number => Math.max(p.from - n, n - p.to, 0);

/** Состояние забега (без Phaser-зависимостей). */
export class GameState {
  hp = RULES.heroMaxHp;
  maxHp = RULES.heroMaxHp;
  gold = ECONOMY.startGold;
  /** Слой маршрута-графа (глубина), к которому идём / на котором стоим. */
  node = 0;
  /** Индекс выбранной точки в слое node (−1 — ещё не выбрана на развилке). */
  choice = -1;
  /** Индекс точки, пройденной в предыдущем слое (−1 — нет, доступен весь слой). */
  prevChoice = -1;
  deck: Card[] = createDeck();
  spells: SpellDef[] = [];
  /** Мастерство: «реакция.фаза» и «affinity.стихия» → уровень (нет ключа — 1). Сбрасывается вместе с забегом. */
  mastery: Record<string, number> = {};
  /** Накопления джокеров за забег (Голодная тень). */
  memory: Record<string, number> = {};
  /** Куплен ли пак в этой лавке (Тёплый очаг). */
  packBought = false;
  /** Обновлений витрины в текущей лавке. */
  rerolls = 0;
  /** Витрина паков текущей лавки (null — продано); живёт до advance(). */
  packs: (PackDef | null)[] = [];
  /** Слой, для которого витрина уже выложена (повторный вход в лавку не перекатывает). */
  packsNode = -1;
  /** Сумма trackPlays за забег («реакция.фаза» → розыгрышей). */
  runTrackPlays = new Map<string, number>();
  /** id событий, уже пройденных в этом забеге (каждое событие — не чаще раза за забег). */
  visitedEvents: string[] = [];
  /** Враги этого забега, до которых герой уже дошел, и те, кого показала прошлая развилка: их пул берет в последнюю очередь. */
  met: string[] = [];
  offered: string[] = [];
  /** На прошлой развилке герой выбрал бой (таверны не в счет). */
  fought = true;
  /** Сид забега для детерминированной подмены повторных событий (новый при reset()). */
  runSeed = Math.floor(Math.random() * 0x7fffffff);
  /** Р-6 (v0.9.1): соперники холдема забега — стол → id по местам; 20 из пула без повторов, от сида забега (новый состав при reset()). */
  tableOpponents: Record<string, string[]> = dealTableOpponents(mulberry32(this.runSeed ^ 0x5eed));
  /** Роуд-муви v0.8: индекс места поля (route.json → places), меняется после победы. */
  place = 0;
  /** Место предыдущей прогулки (для плавного перехода в WalkScene). */
  prevPlace = 0;
  /** Победа на текущем слое (место сдвинется при advance()). */
  wonHere = false;
  /** Счётчики забега; в статистику профиля уходят в его конце (save.ts → endRun). */
  tally: Tally = newTally();
  /** Открытый, но ещё не разобранный пак: после перезапуска игры лавка откроет его снова. */
  offer: PackOffer | null = null;
  /** Где стоят артефакты: id по слотам, null - пусто. Порядок в spells всегда как в слотах (seat()). */
  seats: (string | null)[] = [];
  /** Артефакты, открытые в этом забеге (для итогов). */
  opened: string[] = [];
  /** Записи мира, прочитанные в этом забеге (начала строк): второй раз не показываются. */
  loreSeen: string[] = [];
  /** Запасной слот: сюда уходит артефакт, уступивший место; в лавке продается сам. */
  spare: SpellDef | null = null;
  /** Что продалось из запасного слота при входе в лавку. */
  spareSold: { name: string; gold: number } | null = null;
  /** Исход события или костра уже получен (сохранение: событие не проходится второй раз). */
  eventDone = false;
  /** Незаконченный визит за покерный стол: «Продолжить» возвращает за него, в ту же раздачу. */
  poker: PokerSave | null = null;
  /** Фонарь спас героя, и HP ещё не поднялись до четверти: «Последний вздох» молчит. */
  rescued = false;
  /** Снимок боя, который продолжает BattleScene (после «Продолжить»). */
  resume: BattleSnap | null = null;
  /** Дары круга перед дорогой: что уже взято и сколько просмотров набрано на артефакт. */
  /** got - что герой унес из пака и на выбор (id артефактов). */
  gifts: { pack: boolean; artifact: boolean; views: number; got?: [string?, string?] } = { pack: false, artifact: false, views: 0 };
  /** Неожиданные события (core/surprise.ts): какие уже были и слой, где последнее случилось. */
  surprised: string[] = [];
  surpriseNode = -1;
  /** Точка, где босс уже договорил: после «Продолжить» разговор не повторяется. */
  metNode = -1;
  /** Сколько чудищ за забег сказали что-то перед смертью (core/story.ts → lastWords). */
  lastSaid = 0;
  /** Партия в каменные кости (core/stones.ts), пока герой за плитой. */
  stones: StoneGame | null = null;
  /** Диковинки: разовые вещи, до трех (curios.json). */
  curios: string[] = [];
  /** Полка кузницы этого слоя (null - продано) и сколько работ каждого вида сделано за забег. */
  shelf: (string | null)[] = [];
  shelfNode = -1;
  forged: Record<ForgeWork, number> = { merge: 0, element: 0, temper: 0 };
  /** Закалки за рекламу на точке node. */
  adTempers = { node: -1, n: 0 };
  /** Руны Света и Тьмы этого забега. */
  glows: GlowId[] = [];
  /** Артефакты, слово о которых герой нарушил (id), и стихия, от которой отказался ради Молчания о стихии. */
  spoiled: string[] = [];
  vowEl: ElementId | null = null;
  /** Что дано жителями Асгала за слово: артефакт - обещание. */
  words: Record<string, Word> = {};
  /** Лавка, где артефакт уже обменяли (Обмен без слов). */
  tradedNode = -1;
  /** На тракте день: ночь пережили у костра. Следующий костер вернет вечер. */
  day = false;
  /** Асгал: забег по карте полян (null - герой еще на тракте или в Кхарадуне). */
  wood: WoodState | null = null;

  reset(): void {
    Object.assign(this, new GameState());
  }

  /** Число слоёв маршрута. */
  get routeLength(): number {
    return ROUTE_LAYERS.length;
  }

  private get layer(): RouteNode[] {
    return ROUTE_LAYERS[Math.min(this.node, ROUTE_LAYERS.length - 1)];
  }

  /** Индексы точек текущего слоя, доступные с пройденной точки. */
  get options(): number[] {
    const layer = this.layer;
    const prev = this.node > 0 && this.prevChoice >= 0 ? ROUTE_LAYERS[this.node - 1]?.[this.prevChoice] : undefined;
    const idx = prev?.next?.filter((i) => i >= 0 && i < layer.length) ?? [];
    const all = idx.length > 0 ? idx : layer.map((_, i) => i);
    return this.fought ? all : all.filter((i) => !layer[i].afterFight);
  }

  /** Точка i текущего слоя — уже с подменой повторного события (её и показывать на развилке). */
  optionNode(i: number): RouteNode {
    return this.resolve(this.layer[i] ?? this.layer[0], i);
  }

  /**
   * Событие не чаще одного раза за забег: уже посещённое событие подменяется ещё не посещённым из events.json
   * (выбор детерминирован от сида забега, слоя, индекса точки и списка посещённых), а если все посещены — костром.
   * Таверны (kind: tavern) в подмене не участвуют: вторая таверна не возникнет вместо другого события.
   */
  resolve(n: RouteNode, slot: number): RouteNode {
    if (this.qaFoe && n.type === 'enemy') return { ...n, ...this.qaFoe };
    if (n.type === 'enemy') { const id = this.rolledFoes[slot]; return id ? { ...n, id } : n; }
    if (n.type !== 'event') return n;
    // у точки может быть несколько мест на выбор: какое выпадет, решает сид забега
    if (n.ids) {
      const not = n.not ?? {}, ids = n.ids.filter((id) => !this.visitedEvents.includes(not[id]));
      n = { ...n, id: ids[hashStr(`place:${this.runSeed}:${this.node}`) % ids.length] };
    }
    if (!this.visitedEvents.includes(n.id)) return n;
    const fresh = EVENTS.filter((e) => e.kind !== 'tavern' && !e.where && !this.visitedEvents.includes(e.id));
    if (fresh.length === 0) return { type: 'campfire', next: n.next };
    const h = hashStr(`${this.runSeed}:${this.node}:${slot}:${this.visitedEvents.join(',')}`);
    return { type: 'event', id: fresh[h % fresh.length].id, next: n.next };
  }

  /** Враги точек этого слоя: от сида забега, без повторов в слое, сначала те, кого герой в забеге еще не видел. */
  private get rolledFoes(): (string | undefined)[] {
    const key = `${this.runSeed}:${this.node}:${this.met.join()}:${this.offered.join()}`;
    if (foes.key === key) return foes.row;
    const band = ENEMY_POOLS.find((p) => this.node >= p.from && this.node <= p.to), used: string[] = [];
    const seen = (id: string): number => (this.met.includes(id) ? 2 : 0) + (this.offered.includes(id) ? 1 : 0);
    foes.key = key;
    return foes.row = this.layer.map((n, slot) => {
      if (n.type !== 'enemy' || !band || enemyById(n.id).boss) return undefined;
      const pool = n.elite && band.elites ? band.elites : band.ids, free = pool.filter((id) => !used.includes(id)), all = free.length ? free : pool;
      const least = Math.min(...all.map(seen)), from = all.filter((id) => seen(id) === least);
      const id = from[hashStr(`foe:${this.runSeed}:${this.node}:${slot}`) % from.length];
      used.push(id);
      return id;
    });
  }

  /** У башни Лича, у ворот и внизу людей нет: торгует гномья машина. */
  get noPeople(): boolean {
    return this.node >= GATES - 1;
  }

  /** Имя пака: люди не знают, что продают руны. */
  packName(p: PackDef): string {
    return this.noPeople ? p.name : p.nameRoad ?? p.name;
  }

  /** Что откроется на развилке после этой точки (для лавки): те же места, забег не меняется. */
  get ahead(): RouteNode[] {
    return this.aheadOf(this.choice);
  }

  /** Есть ли среди артефактов пассивка такого вида. */
  hasArt(type: string): boolean {
    return roadSum(this.spells, type) > 0;
  }

  /** Что ждет дальше, если выбрать точку choice (Чужой календарь). */
  aheadOf(choice: number): RouteNode[] {
    if (this.isLastNode) return [];
    const next = Object.assign(new GameState(), this, { choice, spells: [], visitedEvents: [...this.visitedEvents], met: [...this.met], tally: structuredClone(this.tally), memory: { ...this.memory } });
    next.advance();
    return next.options.map((i) => next.optionNode(i));
  }

  /** Нужно ли выбирать путь на развилке перед текущим слоем. */
  get needsChoice(): boolean {
    return this.choice < 0 && this.options.length > 1;
  }

  choose(i: number): void {
    this.choice = i;
  }

  get current(): RouteNode {
    if (this.wood?.road) return { type: 'enemy', id: DOR, next: [] };
    if (this.wood) return glade(this.wood) && glade(this.wood)!.kind !== 'foe' ? { type: 'campfire', next: [] } : { type: 'enemy', id: glade(this.wood)?.foe ?? 'warden', next: [] };
    const i = this.choice >= 0 ? this.choice : this.options[0];
    return this.optionNode(i);
  }

  get isLastNode(): boolean {
    return !this.wood && this.node >= ROUTE_LAYERS.length - 1;
  }

  /** Победа здесь кончает забег: Дор. За Шимеллом дорога ведет в Асгал. */
  get isFinal(): boolean {
    return !!this.wood?.road;
  }

  /** На этой точке босс (Лич или босс глубины): фонарь поднимает героя в том же бою, а не уносит с него. */
  get atBoss(): boolean {
    const n = this.current;
    return n.type === 'enemy' && enemyById(n.id).boss;
  }

  /** Привал у ворот: костер лечит один раз. Возвращает, сколько HP вернулось. */
  restAtGates(): number {
    if (this.eventDone) return 0;
    this.eventDone = true;
    const hp = this.restHp(HALT.healPercent);
    this.rested();
    return this.heal(hp);
  }

  /** Сколько HP дает отдых у костра: доля от полных и прибавка артефактов. */
  restHp(percent: number): number {
    return Math.round((this.maxHp * percent * (roadSum(this.spells, 'restHalf') ? 0.5 : 1)) / 100) + roadSum(this.spells, 'restBonus');
  }

  /** Отдых прошел: растут артефакты, что греются у костра. */
  rested(): void {
    growArts(this.spells, this.memory, 'rest');
    this.breakVow('rest');
  }
  /** Отдых полезен и здоровому: он растит артефакт. */
  get restGrows(): boolean {
    return this.spells.some((s) => s.effect.some((r) => r.do.some((a) => a.type === 'growOn' && a.from === 'rest')));
  }

  /** Сколько Силы дает закалка (костер, кузница) с прибавкой артефактов. */
  temperPower(base: number): number {
    return base + roadSum(this.spells, 'temperBonus');
  }

  /** Герой нарушил слово: вещи с таким обещанием чернеют до конца забега. Возвращает их места в ряду. */
  breakVow(v: Vow): number[] {
    const out: number[] = [];
    this.spells.forEach((s, i) => {
      if (s.vow !== v || s.spoiled) return;
      this.spoiled.push(s.id);
      this.spells[i] = spoil(s);
      out.push(i);
    });
    if (out.length && this.wood) this.wood.remark = true;
    return out;
  }
  /** Держит ли герой слово такого вида. */
  keeps(v: Vow): boolean {
    return this.spells.some((s) => s.vow === v && !s.spoiled);
  }

  /** Войти на поляну и записать это в дела забега. */
  enterGlade(i: number): boolean {
    const w = this.wood!, cost = stepCost(w, i), seen = quiet(w, i), g = woodMap(w.seed)[i], ahead = enterGlade(w, i), d = this.tally.deeds;
    if (seen) { this.deed('w:back'); this.breakVow('back'); }
    else {
      this.deed(`w:art:${g.art}`);
      this.deed('w:glades');
      if (cost > 1) { this.deed('w:year'); d['w:lived'] = (d['w:lived'] ?? 0) + cost * 10; }
    }
    return ahead;
  }

  /** Герой вошел в Асгал: золото превратилось в листья. */
  enterWood(seed = this.runSeed): void {
    this.node = ROUTE_LAYERS.length - 1;
    this.wood = { ...newWood(seed), coins: this.gold };
    this.gold = 0;
    this.offer = null;
    this.eventDone = false;
  }

  /** Герой в подземелье: здесь встречаются и его собственные артефакты. */
  get isDeep(): boolean {
    return locationOf(this.node).id === 'depth';
  }

  /** 0 = лайт-фэнтези, 1 = дарк-фэнтези; плавно растёт с глубиной маршрута (можно дробный индекс слоя). */
  darknessAt(progress: number): number {
    // тракт до погоста: вечер или день, их меняют костры (владелец 2026-12-26)
    const at = Math.max(0, Math.min(ROUTE_PLACES.min.length - 1, Math.ceil(progress)));
    if (at < GATES && ROUTE_PLACES.min[at] < GRAVE) return ROUTE_CFG.time[this.day ? 'day' : 'evening'];
    const L = locationOf(Math.max(0, progress)), t = Math.max(0, progress - L.from) / (L.to - L.from);
    // подземелье начинается в темноте: ворота ночью, лестница чуть светлее, дно - черное
    return Math.min(1, L.id === 'road' ? t : t === 0 ? 0.9 : 0.7 + 0.3 * t);
  }

  get darkness(): number {
    return this.wood ? 0 : this.darknessAt(this.node);
  }

  enemyOf(n: RouteNode): EnemyDef {
    // точка без боя: ближайший враг этой же локации - чудища разных миров не пересекаются
    if (n.type !== 'enemy') { const near = [...ENEMY_POOLS].sort((a, b) => gap(a, this.node) - gap(b, this.node)).find((p) => (p.from > GATES) === (this.node >= GATES))!; return grown(enemyById(near.ids[0]), this.node); }
    return n.elite ? this.eliteOf(n.id) : grown(enemyById(n.id), this.node);
  }

  /** Элитный враг слоя: крепче обычного, со второй пассивкой по силе слоя (от сида забега — на развилке и в бою одна). */
  private eliteOf(id: string): EnemyDef {
    const def = grown(enemyById(id), this.node);
    // особая элита (глубина) уже со своими числами и двумя пассивками
    if (def.unique) return { ...def, elite: true };
    const own = def.traits ?? [];
    const tier = ELITE.tiers.reduce((t, [from, v]) => (this.node >= from ? v : t), 1);
    const pool = ELITE.extra.filter((t) => !own.includes(t) && traitById(t)!.tier <= tier && traitById(t)!.tier >= tier - 1);
    const extra = pool[hashStr(`elite:${this.runSeed}:${this.node}:${id}`) % pool.length];
    const step = ELITE.steps.reduce((s, x) => (this.node >= x.from ? x : s)), soft = ELITE.soft[id] ?? 1;
    const k = { hp: step.hp * soft, hit: step.hit * soft };
    const list = def.actions!.list.map((a) => (a.value ? { ...a, value: Math.round(a.value * k.hit) } : a));
    return {
      ...def, elite: true, hp: Math.round(def.hp * k.hp), reward: Math.round(def.reward * ELITE.reward),
      traits: [...own, extra], actions: { ...def.actions!, list },
    };
  }

  get enemy(): EnemyDef {
    return this.wood ? woodFoe(this.wood) : this.enemyOf(this.current);
  }

  /** Размер руки: phases.handSize + правила handSize заклинаний (Пустая корона −1). */
  get handSize(): number {
    return handSizeOf(this.spells);
  }

  /** Акт по слою маршрута (энергия хода 3/4/5). */
  get act(): { act: number; name: string; energy: number } {
    return actOf(this.node);
  }

  /** Выбранное событие живет в своей локации (мост над провалом): герой сворачивает туда. true - место сменилось. */
  turnAside(): boolean {
    const n = this.current, p = n.type === 'event' ? ROUTE_CFG.eventPlace[n.id] : undefined;
    if (p === undefined || p === this.place) return false;
    this.prevPlace = this.place;
    this.place = p;
    return true;
  }

  advance(): void {
    if (this.wood && glade(this.wood)?.kind === 'fire') this.deed('w:peace');
    if (this.wood) { leaveGlade(this.wood, this.wonHere); this.wonHere = this.eventDone = false; return; }
    const cur = this.current;
    if (cur.type === 'event' && !this.visitedEvents.includes(cur.id)) this.visitedEvents.push(cur.id);
    if (cur.type === 'enemy') this.met.push(cur.id);
    if (cur.type === 'event') this.deed(`ev:${cur.id}`);
    if (cur.type === 'campfire') { this.deed('camp'); this.day = !this.day; }
    if (this.packsNode === this.node && this.gold === 0) this.deed('broke');
    const foes = this.rolledFoes.filter((id): id is string => !!id);
    if (foes.length) this.offered = foes;
    if (cur.type !== 'event' || eventById(cur.id).kind !== 'tavern') this.fought = cur.type === 'enemy';
    this.prevChoice = this.choice >= 0 ? this.choice : this.options[0];
    this.choice = -1;
    this.node++;
    this.prevPlace = this.place;
    this.place = placeAfter(this.place, this.node, this.wonHere);
    this.wonHere = false;
    this.rerolls = 0;
    this.packs = [];
    this.packsNode = -1;
    this.offer = null;
    this.eventDone = false;
    this.nest();
  }

  /** Гнездо в шапке: каждые несколько точек дороги в нем лежит пак артефактов. */
  private nest(): void {
    const every = roadSum(this.spells, 'nest');
    if (!every) return;
    this.memory.hatNest = (this.memory.hatNest ?? 0) + 1;
    if (this.memory.hatNest % every) return;
    const pack = packById('spell'), cards = openPackCards(this, pack, Math.random);
    if (cards.length) this.offer = { pack, cards, nest: true };
  }

  /** Дело сделано: по этим счетчикам открываются артефакты. */
  deed(k: string): void { bump(this.tally.deeds, k); }

  heal(n: number): number {
    const before = this.hp;
    if (n > 0 && before >= this.maxHp) this.deed('overheal');
    this.hp = Math.max(0, Math.min(Math.max(before, this.maxHp + roadSum(this.spells, 'overMax')), this.hp + n));
    if (this.hp >= this.maxHp * PROGRESS.lantern.muteBelow) this.rescued = false;
    if (this.hp > before) this.tally.healed += this.hp - before;
    if (this.wood && this.hp > before) this.tally.deeds['w:healed'] = (this.tally.deeds['w:healed'] ?? 0) + this.hp - before;
    return this.hp - before;
  }

  /** Дух фонаря уносит с боя: награды нет, тропа идёт дальше; в бою с боссом герой встаёт на месте (save.ts → reviveInBattle). */
  rescue(): void {
    const boss = this.atBoss;
    this.hp = boss ? PROGRESS.lantern.hpBoss : PROGRESS.lantern.hp;
    this.rescued = this.hp < this.maxHp * PROGRESS.lantern.muteBelow; // у босса HP хватает: «Последний вздох» работает дальше
    this.tally.lantern++;
    if (!boss) this.advance();
  }

  /**
   * Награда за победу (economy-v0.6.md, раздел 2): построчная раскладка золота от статистики боя
   * (все слагаемые — от золота до награды), затем Практика (раздел 5).
   */
  applyVictory(s: BattleStats, rnd: () => number = Math.random): VictoryResult {
    this.wonHere = true;
    if (this.wood) return this.woodVictory(s, rnd);
    const lines = victoryGoldLines(this.gold, this.enemy.reward, this.spells, s);
    // находка в подземелье: диковинка, а в полные слоты - золото
    let curio: string | undefined;
    if (this.isDeep && !this.enemy.boss && rnd() * 100 < (roadSum(this.spells, 'curioAlways') ? 100 : this.enemy.elite ? CURIO_DROP.elite : CURIO_DROP.foe)) {
      if (this.curios.length < CURIO_SLOTS) this.curios.push(curio = rollCurios(1, this.curios, rnd)[0]);
      else lines.push({ key: 'curio', gold: CURIO_DROP.fullGold + roadSum(this.spells, 'curioAlways') });
    }
    const gold = lines.reduce((a, l) => a + l.gold, 0);
    this.gold = Math.max(0, this.gold + gold);
    this.tally.gold += Math.max(0, gold);
    this.tally.turns += s.turns;
    this.tally.damageTaken += s.damageTaken;
    bump(this.tally.kills, this.enemy.id);
    for (const [k, v] of s.trackPlays) this.runTrackPlays.set(k, (this.runTrackPlays.get(k) ?? 0) + v);
    if (this.enemy.elite) {
      // пак элиты: лавка откроет его первым, бесплатно
      const pack = packById(ELITE.pack);
      const cards = openPackCards(this, pack, rnd);
      if (cards.length) this.offer = { pack, cards };
    }
    const practice = practiceTrack(this.mastery, s);
    if (practice) this.mastery[practice.track] = practice.level;
    return { lines, gold, practice, curio };
  }

  /** Что просит житель этой поляны: каждый раз разное, но всегда то, что у героя есть. */
  get guestAsk(): Ask {
    const w = this.wood!, asks = (w.asks ??= {}), can: Record<Ask, boolean> = { rune: this.deck.length > 12, trophy: w.trophies > 0, blood: this.hp > ASGAL.glow.blood, spare: !!this.spare };
    if (asks[w.at] && can[asks[w.at]]) return asks[w.at];
    const used = Object.values(asks), all = (Object.keys(can) as Ask[]).filter((a) => can[a]), fresh = all.filter((a) => !used.includes(a)), from = fresh.length ? fresh : all.length ? all : (['rune'] as Ask[]);
    return asks[w.at] = from[hashStr(`ask:${w.seed}:${w.at}`) % from.length];
  }

  /** Сколько песен герой еще может сыграть на дудочке в этом забеге. */
  get songsLeft(): number { return Math.max(0, ASGAL.flute.songs - (this.wood?.songs?.length ?? 0)); }
  /** Песня понравилась настолько, что житель ничего не просит. */
  get guestFree(): boolean { return (this.wood?.sung?.[this.wood.at] ?? -1) >= 1; }
  /** Сколько рун даст житель: после хорошей песни две. */
  get guestRunes(): number { return Math.min((this.wood?.sung?.[this.wood.at] ?? -1) >= 0 ? 2 : 1, ASGAL.glow.max - this.glows.length); }

  /** Обмен с жителем: герой отдает, что просят, и получает руну. uid - выбранная руна колоды. false - не вышло. */
  guestTrade(uid?: number): boolean {
    const w = this.wood, who = w && glade(w)?.who, gives = ASGAL.guests.find((g) => g.id === who)?.gives as GlowId | undefined;
    if (!w || !gives || this.guestRunes < 1) return false;
    const ask = this.guestFree ? null : this.guestAsk;
    if (ask === 'rune') { if (!this.deck.some((c) => c.uid === uid)) return false; this.deck = this.deck.filter((c) => c.uid !== uid); }
    if (ask === 'trophy') w.trophies--;
    if (ask === 'blood') this.heal(-ASGAL.glow.blood);
    if (ask === 'spare') this.spare = null;
    for (let n = this.guestRunes; n > 0; n--) this.glows.push(gives);
    this.deed('w:trade'); this.deed(`w:trade:${who}`); if (ask) this.deed(`w:pay:${ask}`); this.deed('w:peace');
    leaveGlade(w, true);
    return true;
  }

  /** Что житель даст за слово: сильный артефакт и обещание. null - слов уже два или дать нечего. */
  get guestWord(): { spell: SpellDef; vow: Word } | null {
    const w = this.wood!, W = ASGAL.words, kept = this.spells.filter((s) => s.vow && !s.spoiled);
    const held = new Set([...this.spells.map((s) => s.id), this.spare?.id]), old = w.gifts?.[w.at];
    if (kept.length >= W.max) return null;
    if (old && !held.has(old.id) && !kept.some((s) => s.vow === old.vow)) return { spell: vowed(SPELLS.find((s) => s.id === old.id)!, old.vow), vow: old.vow };
    const vows = (['rest', 'element', 'back'] as Word[]).filter((v) => !kept.some((s) => s.vow === v)), rnd = mulberry32(hashStr(`word:${w.seed}:${w.at}`));
    const spell = this.weightedPick(SPELLS.filter((s) => W.rarity.includes(s.rarity) && !s.vow && !held.has(s.id) && !ASGAL.noUse.includes(s.id) && canDrop(s)), rnd);
    if (!spell || !vows.length) return null;
    const vow = vows[Math.floor(rnd() * vows.length)];
    (w.gifts ??= {})[w.at] = { id: spell.id, vow };
    return { spell: vowed(spell, vow), vow };
  }
  /** Герой дал слово. Места нет - вещь ждет выбора на карте. */
  giveWord(): boolean {
    const g = this.guestWord, w = this.wood!;
    if (!g) return false;
    this.words[g.spell.id] = g.vow;
    if (this.spells.length < RULES.maxSpellSlots) this.spells.push(g.spell);
    else this.offer = { pack: packById('spell'), cards: [{ kind: 'spell', spell: g.spell }], found: true };
    this.deed('w:peace');
    leaveGlade(w, true);
    return true;
  }

  /** Песня на дудочке: hits из total нот, clean - ни одной ошибки. Возвращает, как вышло: -1 не понравилось, 0 хорошо, 1 и 2 - лучше. */
  played(hits: number, total: number, clean: boolean, hard: boolean, sad: boolean, song = ''): number {
    const w = this.wood!, foe = glade(w)?.kind === 'foe', good = total > 0 && hits / total >= ASGAL.flute.good, level = good ? Number(hard) + Number(clean) : -1;
    (w.sung ??= {})[w.at] = level;
    (w.songs ??= []).push(song);
    if (!good) return level;
    this.deed('w:songs');
    if (hard) this.deed('w:songHard');
    if (clean) this.deed('w:songClean');
    if (!foe) { this.deed('w:song'); if (sad) this.deed('w:songSad'); return level; }
    // враг уснул без боя; лучшая песня дает и то, что дала бы победа
    this.deed('w:songSleep'); this.deed('w:peace');
    if (level >= 1) w.trophies++;
    if (level >= 2) this.gladePack(Math.random);
    leaveGlade(w, true);
    return level;
  }

  /** Пак поляны, один из трех. Где идут годы - пак редких артефактов. */
  private gladePack(rnd: () => number): void {
    const years = (glade(this.wood!)?.cost ?? 1) > 1, kinds = (years ? ['spellRare'] : ['spell', 'mastery', 'rune']) as PackId[], first = Math.floor(rnd() * kinds.length);
    for (let i = 0; i < kinds.length && !this.offer; i++) {
      const pack = packById(kinds[(first + i) % kinds.length]), cards = openPackCards(this, pack, rnd).slice(0, 3);
      if (cards.length) this.offer = { pack, cards };
    }
  }

  /** Победа на поляне: трофей уснувшего и пак, один из трех. Где идут годы - пак редких артефактов. Золота в Асгале нет. */
  private woodVictory(s: BattleStats, rnd: () => number): VictoryResult {
    const w = this.wood!;
    if (!w.road) w.trophies++;
    this.tally.turns += s.turns;
    this.tally.damageTaken += s.damageTaken;
    bump(this.tally.kills, this.enemy.id);
    if (w.road) return { lines: [], gold: 0 };
    this.gladePack(rnd);
    const practice = practiceTrack(this.mastery, s);
    if (practice) this.mastery[practice.track] = practice.level;
    return { lines: [], gold: 0, practice };
  }

  randomSpell(rarity?: Rarity, rnd: () => number = Math.random): SpellDef | null {
    const owned = new Set(this.spells.map((s) => s.id));
    const pool = SPELLS.filter((s) => !owned.has(s.id) && (this.isDeep || !s.where) && canDrop(s));
    // нужной редкости еще нет среди открытых - берем из ближайшей попроще
    const want = rarity ? pool.filter((s) => s.rarity === rarity) : pool;
    if (rarity && !want.length) { const low = FALLBACK[rarity]; return low ? this.randomSpell(low, rnd) : null; }
    return this.weightedPick(want, rnd);
  }

  // ---------------------------------------------------------------- лавка паков (раздел 4)

  /** Выложить витрину при входе в лавку (если ещё не выложена на этом слое). */
  enterShop(rnd: () => number = Math.random): void {
    if (this.spare && !this.keeps('sell')) {
      this.spareSold = { name: this.spare.name, gold: this.sellPrice(this.spare) };
      this.gold += this.spareSold.gold;
      this.deed('sell');
      this.spare = null;
    }
    if (this.packsNode === this.node && this.packs.length > 0) return;
    this.rerolls = 0;
    this.packBought = false;
    this.rollPacks(rnd);
  }

  rollPacks(rnd: () => number = Math.random): void {
    this.packs = rollShopPacks(this.node, rnd);
    this.packsNode = this.node;
  }

  get rerollCost(): number {
    return this.rerolls < roadSum(this.spells, 'freeReroll') ? 0 : rerollCostOf(this.rerolls);
  }

  /** «Обновить паки»: списать цену и выставить три новых пака, даже если старые скуплены. */
  rerollPacks(rnd: () => number = Math.random): boolean {
    if (this.gold < this.rerollCost) return false;
    this.gold -= this.rerollCost;
    this.rerolls++;
    this.deed('reroll');
    this.packs = rerollShopPacks(this.node, this.packs, rnd);
    return true;
  }

  /** Цена пака с учётом джокеров: Тёплый очаг — первый купленный в лавке вдвое дешевле. */
  packPrice(p: PackDef): number {
    const half = !this.packBought && this.spells.some((s) => s.effect.some((r) => r.trigger === 'passive' && r.do.some((a) => a.type === 'halfPack')));
    const price = Math.max(1, p.price - (p.id === 'mastery' ? roadSum(this.spells, 'masteryCheaper') : 0));
    return half ? Math.ceil(price / 2) : price;
  }

  /** Пак в слоте i можно купить (не продан и пул не пуст). */
  packOnSale(i: number): boolean {
    const p = this.packs[i];
    return !!p && packAvailable(this, p);
  }

  /** Купить пак: списать цену, сгенерировать карты, слот → «Продано». null — нельзя (нет денег / пустой пул). */
  buyPack(i: number, rnd: () => number = Math.random): PackOffer | null {
    const pack = this.packs[i];
    if (!pack || this.gold < this.packPrice(pack) || !packAvailable(this, pack)) return null;
    const cards = openPackCards(this, pack, rnd);
    if (cards.length === 0) return null;
    this.gold -= this.packPrice(pack);
    this.packBought = true;
    this.packs[i] = null;
    this.heal(roadSum(this.spells, 'buyHeal'));
    this.offer = { pack, cards };
    return this.offer;
  }

  /** Нужна ли замена заклинания для карты idx (все слоты заняты). */
  needsReplace(o: PackOffer, idx: number): boolean {
    return o.cards[idx]?.kind === 'spell' && this.spells.length >= RULES.maxSpellSlots;
  }

  /**
   * Взять карту idx из открытого пака. Заклинание при полных слотах — только с replaceSlot: новое встаёт на его место,
   * старое продаётся по sellRatio или (toSpare) уходит в запасной слот. Возвращает false, если взять нельзя.
   */
  takeFromPack(o: PackOffer, idx: number, replaceSlot?: number, toSpare = false): boolean {
    const c = o.cards[idx];
    if (!c) return false;
    if (c.kind === 'spell') {
      if (this.spells.length < RULES.maxSpellSlots) this.spells.push(c.spell);
      else {
        if (replaceSlot === undefined || replaceSlot < 0 || replaceSlot >= this.spells.length) return false;
        if (this.spells[replaceSlot].spoiled) return false;
        const old = this.spells[replaceSlot], seat = this.seat().indexOf(old);
        const sold = toSpare ? this.spare : old;
        if (sold) this.soldArt(sold);
        if (toSpare) this.spare = old;
        this.spells[replaceSlot] = c.spell;
        this.seats[seat] = c.spell.id;
        if (sold) this.breakVow('sell');
      }
    } else if (c.kind === 'mastery') {
      this.mastery[c.track] = c.to;
    } else {
      this.deck.push(c.card);
    }
    return true;
  }

  /** QA ?node=N: старт со слоя N с золотом startGold + goldPerFight × (слоёв с боем до N). */
  /** Враг из списка боев разраба вместо выпавшего. */
  qaFoe: { id: string; elite: boolean } | null = null;
  qaStartAt(n: number): void {
    this.node = n;
    this.place = this.prevPlace = placeAfter(ROUTE_PLACES.max[Math.min(n, ROUTE_PLACES.max.length - 1)] ?? 0, n, false);
    const fights = ROUTE_LAYERS.slice(0, n).filter((l) => l.some((x) => x.type === 'enemy')).length;
    this.gold = ECONOMY.startGold + ECONOMY.qa.goldPerFight * fights;
  }

  private soldArt(s: SpellDef): void {
    delete this.words[s.id];
    this.gold += this.sellPrice(s);
    this.deed('sell');
    if (s.vow === 'element') this.vowEl = null;
  }

  /** Продать артефакт из ряда. Возвращает места вещей, слово о которых этим нарушено; null - продать нельзя. */
  sellArt(i: number): number[] | null {
    const s = this.spells[i];
    if (!s || s.spoiled) return null;
    this.soldArt(s);
    this.spells.splice(i, 1);
    return this.breakVow('sell');
  }

  /** Обмен без слов: можно ли сейчас и сам обмен на другой той же редкости. */
  get canTrade(): boolean {
    return this.hasArt('swapArt') && this.tradedNode !== this.node;
  }
  tradeArt(i: number, rnd: () => number = Math.random): SpellDef | null {
    const old = this.spells[i], owned = new Set(this.spells.map((s) => s.id));
    if (!old || old.spoiled || !this.canTrade) return null;
    const got = this.weightedPick(SPELLS.filter((s) => s.rarity === old.rarity && !owned.has(s.id) && s.id !== this.spare?.id && (this.isDeep || !s.where) && canDrop(s)), rnd);
    if (!got) return null;
    const seat = this.seat().indexOf(old);
    this.spells[i] = got;
    this.seats[seat] = got.id;
    this.tradedNode = this.node;
    return got;
  }

  sellPrice(s: SpellDef): number {
    return Math.max(1, Math.floor(s.price * SHOP.sellRatio)) + roadSum(this.spells, 'sellBonus');
  }

  /**
   * Артефакты по слотам. Проданный оставляет пустое место, остальные стоят, где стояли; новый встает в первое пустое.
   * Заодно выстраивает spells в порядке слотов (массив тот же: на него смотрит бой).
   */
  seat(): (SpellDef | null)[] {
    const left = [...this.spells];
    const row = Array.from({ length: RULES.maxSpellSlots }, (_, i) => {
      const k = left.findIndex((s) => s.id === this.seats[i]);
      return k < 0 ? null : left.splice(k, 1)[0];
    });
    for (const s of left) { const k = row.indexOf(null); if (k >= 0) row[k] = s; else row.push(s); }
    this.seats = row.map((s) => s?.id ?? null);
    this.spells.splice(0, this.spells.length, ...row.filter((s): s is SpellDef => s !== null));
    return row;
  }

  /**
   * Перестановка артефакта из слота в слот (порядок важен: срабатывают слева направо). Пустой слот - просто встает туда;
   * занятый - соседи сдвигаются к ближайшему пустому месту со стороны, откуда артефакт пришел.
   */
  moveSpell(from: number, to: number): boolean {
    const row = this.seat(), s = row[from];
    if (!s || to < 0 || to >= row.length || to === from) return false;
    row[from] = null;
    const d = from < to ? -1 : 1;
    let hole = to;
    while (row[hole]) hole += d;
    for (; hole !== to; hole -= d) row[hole] = row[hole - d];
    row[to] = s;
    this.seats = row.map((x) => x?.id ?? null);
    this.seat();
    return true;
  }

  /** Запас и слот меняются местами: артефакт уходит в запас, запасной встает на его место (владелец 2026-12-26). Любая сторона может быть пустой. */
  swapSpare(seat: number): boolean {
    const row = this.seat(), was = row[seat] ?? null;
    if (seat < 0 || seat >= row.length || (!was && !this.spare) || was?.spoiled) return false;
    row[seat] = this.spare;
    this.spare = was;
    this.seats = row.map((x) => x?.id ?? null);
    this.spells.splice(0, this.spells.length, ...row.filter((x): x is SpellDef => x !== null));
    return true;
  }

  upgradeCard(uid: number, amount: number): void {
    const c = this.deck.find((x) => x.uid === uid);
    if (c) c.power = Math.max(1, Math.min(RULES.maxRunePower, c.power + amount));
  }

  /** Руна на пределе Силы: усиливать её нельзя — улучшение сгорело бы впустую (v0.9.2). */
  atPowerCap(c: Card): boolean {
    return c.power >= RULES.maxRunePower;
  }

  /** Есть ли в колоде хоть одна руна ниже предела Силы (иначе закалка недоступна). */
  get canTemper(): boolean {
    return this.deck.some((c) => this.temperable(c));
  }

  /** Руну еще можно закалить: Сила ниже предела и насечек меньше четырех. */
  temperable(c: Card): boolean {
    return !this.atPowerCap(c) && (c.tempered ?? 0) < ROUTE_CFG.campfire.temperMax;
  }

  /** Сколько закалок за рекламу осталось на этом привале. */
  get temperAds(): number {
    return ROUTE_CFG.campfire.temperAds - (this.adTempers.node === this.adKey ? this.adTempers.n : 0);
  }
  private spendAd(): void {
    this.adTempers = { node: this.adKey, n: ROUTE_CFG.campfire.temperAds - this.temperAds + 1 };
  }

  /** Бросок кубика события - от сида забега: «Продолжить» не дает бросить заново. */
  diceRnd(eventId: string, option: number, again: boolean): () => number {
    return mulberry32(hashStr(`roll:${this.runSeed}:${this.node}:${eventId}:${option}:${again ? 1 : 0}`));
  }

  /**
   * Закалка у костра: +Сила (как upgradeCard) и +1 уровень закалки руны (живёт в колоде весь забег). Возвращает новый уровень;
   * 0 — руны нет или она на пределе Силы: ничего не меняется, попытка не тратится.
   */
  temperCard(uid: number, amount: number): number {
    const c = this.deck.find((x) => x.uid === uid);
    if (!c || !this.temperable(c)) return 0;
    this.upgradeCard(uid, amount);
    c.tempered = (c.tempered ?? 0) + 1;
    return c.tempered;
  }

  /** Цена закалки у костра; Ручной горн делает одну бесплатной. */
  /** Просмотры за закалку считаются по местам: точка дороги или костер Асгала. */
  private get adKey(): number { return this.wood ? 1000 + this.wood.at : this.node; }

  get temperCost(): number {
    if (this.wood) return 0; // в Асгале платят трофеем
    return this.freeTemper < 0 ? ROUTE_CFG.campfire.temperCost : 0;
  }
  get freeTemper(): number {
    return this.curios.findIndex((id) => curioById(id).do === 'temper');
  }

  /** Закалить руну в костре за золото или за рекламу (ad). Возвращает новый уровень закалки, 0 - не хватило золота или предел. */
  campTemper(uid: number, ad = false): number {
    const cost = ad ? 0 : this.temperCost, free = ad ? -1 : this.freeTemper, w = ad ? null : this.wood;
    if (w && free < 0 && w.trophies < 1) return 0;
    if (this.gold < cost || (ad && this.temperAds <= 0)) return 0;
    const level = this.temperCard(uid, this.temperPower(ROUTE_CFG.campfire.upgradeAmount));
    if (level && w && free < 0) w.trophies--;
    if (level) { this.gold -= cost; this.tally.camp.temper++; this.deed('temper'); growArts(this.spells, this.memory, 'temper'); if (ad) this.spendAd(); if (free >= 0) this.curios.splice(free, 1); }
    return level;
  }

  // ---------------------------------------------------------------- кузница и диковинки (v0.13.2)

  forgePrice(w: ForgeWork): number {
    return Math.max(1, FORGE[w].base + FORGE[w].step * this.forged[w] - (w === 'temper' ? 0 : roadSum(this.spells, 'forgeCheaper'))); // закалка везде стоит одинаково
  }

  /** Выложить полку при входе в кузницу. */
  enterForge(rnd: () => number = Math.random): void {
    if (this.shelfNode === this.node) return;
    this.shelf = rollCurios(FORGE.shelf, this.curios, rnd);
    this.shelfNode = this.node;
  }

  /** Цена диковинки на полке кузницы. */
  curioPrice(id: string): number {
    return Math.ceil(curioById(id).price / (roadSum(this.spells, 'curioHalf') ? 2 : 1));
  }

  /** Купить диковинку с полки; false - нет денег или свободного слота. */
  buyCurio(i: number): boolean {
    const id = this.shelf[i];
    if (!id || this.curios.length >= CURIO_SLOTS || this.gold < this.curioPrice(id)) return false;
    this.gold -= this.curioPrice(id);
    this.curios.push(id);
    this.deed('buyCurio');
    this.shelf[i] = null;
    return true;
  }

  private payForge(w: ForgeWork): boolean {
    const p = this.forgePrice(w);
    if (this.gold < p) return false;
    this.gold -= p;
    this.forged[w]++;
    if (w !== 'temper') this.deed('forge');
    if (w === 'merge') this.deed('merge');
    return true;
  }

  /** Какой станет руна, слитая из двух: Силы складываются до предела, цена и вид - от старшей, стихия el. */
  mergeResult(a: Card, b: Card, el: ElementId): Card {
    const top = b.rank > a.rank ? b : a, rare = RARITY_ORDER.indexOf(b.rarity ?? 'common') > RARITY_ORDER.indexOf(a.rarity ?? 'common') ? b : a;
    const tempered = Math.min(ROUTE_CFG.campfire.temperMax, (a.tempered ?? 0) + (b.tempered ?? 0));
    return { uid: 0, element: el, rank: top.rank, power: Math.min(RULES.maxRunePower, a.power + b.power + roadSum(this.spells, 'mergeBonus')), ...(rare.rarity ? { rarity: rare.rarity } : {}), ...(tempered ? { tempered } : {}) };
  }

  /** Из колоды можно убрать руну: на полную руку должно хватить. */
  get canThin(): boolean {
    return this.deck.length > RULES.handSize;
  }

  /** Слить две руны колоды в одну. */
  forgeMerge(aUid: number, bUid: number, el: ElementId): Card | null {
    const a = this.deck.find((c) => c.uid === aUid), b = this.deck.find((c) => c.uid === bUid);
    if (!a || !b || a === b || !this.canThin || (el !== a.element && el !== b.element) || !this.payForge('merge')) return null;
    const c = { ...this.mergeResult(a, b, el), uid: nextUid() };
    this.deck = this.deck.filter((x) => x !== a && x !== b);
    this.deck.push(c);
    return c;
  }

  /** Сменить стихию руны. */
  forgeElement(uid: number, el: ElementId): boolean {
    const c = this.deck.find((x) => x.uid === uid);
    if (!c || c.element === el || !this.payForge('element')) return false;
    c.element = el;
    return true;
  }

  forgeTemper(uid: number, ad = false): boolean {
    const c = this.deck.find((x) => x.uid === uid);
    if (!c || !this.temperable(c) || (ad ? this.temperAds <= 0 : !this.payForge('temper'))) return false;
    if (ad) this.spendAd();
    this.temperCard(uid, this.temperPower(FORGE.temper.amount));
    growArts(this.spells, this.memory, 'temper');
    return true;
  }

  /** Есть ли толк от диковинки на тропе. charged - фонарь уже горит. */
  curioOnRoad(slot: number, charged: boolean): boolean {
    const id = this.curios[slot], c = id ? curioById(id) : null;
    if (!c || c.where === 'fight') return false;
    return c.do === 'heal' ? this.hp < this.maxHp : c.do === 'oil' ? !charged : c.do === 'temper' ? false : c.do === 'remove' ? this.canThin : true;
  }

  /** Применить диковинку на тропе (масло фонаря доливает save.ts → oilLantern). Возвращает руну, которую она изменила. */
  useCurio(slot: number, uid?: number): Card | null {
    const c = curioById(this.curios[slot]), card = this.deck.find((x) => x.uid === uid) ?? null;
    if (c.do === 'temper') return null; // горн работает сам, у костра
    if (c.do === 'copy' || c.do === 'remove') {
      if (!card || (c.do === 'remove' && !this.canThin)) return null;
    }
    this.curios.splice(slot, 1);
    this.deed('curio');
    this.gold += roadSum(this.spells, 'curioGold');
    if (c.do === 'heal') this.heal(c.value);
    if (c.do === 'remove') this.removeCard(card!.uid);
    if (c.do === 'copy') { const made = { ...card!, uid: nextUid() }; this.deck.push(made); return made; }
    return card;
  }

  removeCard(uid: number): void {
    if (this.deck.length <= RULES.handSize) return; // не даём выродить колоду
    this.deck = this.deck.filter((c) => c.uid !== uid);
  }

  /** Золото сверх выигрыша, если герой встал из-за покерного стола в плюсе. */
  tableBonus(total: number): number {
    const g = total > 0 ? roadSum(this.spells, 'tableGold') : 0;
    this.gold += g;
    if (total > 0) this.deed('tableWin');
    if (total < 0 && this.gold <= 0) this.deed('tableBust');
    return g;
  }

  /** Золото за любую встречу от артефактов. */
  get meetGold(): number {
    return roadSum(this.spells, 'meetGold');
  }

  /** Применяет исход события, возвращает список изменений для показа. */
  applyOutcome(o: EventOutcome, rnd: () => number = Math.random): string[] {
    const log: string[] = [];
    const meet = this.meetGold;
    this.applyResult(o, log, rnd);
    if (meet) { this.gold += meet; log.push(fmt(STR.economy.meetGold, { n: meet })); }
    return log;
  }

  private applyResult(o: EventOutcome, log: string[], rnd: () => number): string[] {
    // HP — первым. Предохранитель Тумана (events-fog-v0.9.md §1.7): исход события не опускает HP ниже 1.
    if (o.hp) {
      const d = this.heal(Math.max(o.hp, Math.min(0, 1 - this.hp)));
      if (d < 0) this.tally.damageTaken -= d;
      log.push(`${d > 0 ? '+' : ''}${d} HP`);
      if (this.hp <= 0) return log;
    }
    if (o.gold) {
      const before = this.gold;
      this.gold = Math.max(0, this.gold + o.gold);
      const d = this.gold - before;
      log.push(`${d > 0 ? '+' : ''}${d} золота`);
    }
    if (o.upgradeRandom) {
      // усиление — только руне ниже предела; если все на пределе — золото вместо Силы (исход не сгорает)
      const pool = o.upgradeRandom > 0 ? this.deck.filter((x) => !this.atPowerCap(x)) : this.deck;
      const c = pool[Math.floor(rnd() * pool.length)];
      if (c) {
        this.upgradeCard(c.uid, o.upgradeRandom);
        log.push(o.upgradeRandom > 0 ? fmt(STR.runeTempered, { p: c.power }) : fmt(STR.minigames.dice.runeWeakened, { p: c.power }));
      } else {
        this.gold += o.upgradeRandom;
        log.push(fmt(STR.runesCappedGold, { v: o.upgradeRandom }));
      }
    }
    if (o.swap !== undefined) {
      const c = this.deck[Math.floor(rnd() * this.deck.length)];
      const other = ELEMENT_ORDER.filter((e) => e !== c.element), was = `${elementById(c.element).name} ${c.power}`;
      c.element = other[Math.floor(rnd() * other.length)];
      c.power = Math.max(1, Math.min(RULES.maxRunePower, c.power + o.swap));
      log.push(fmt(STR.surprise.swapped, { a: was, b: `${elementById(c.element).name} ${c.power}` }));
    }
    for (let i = 0; i < (o.mastery ?? 0); i++) {
      const t = randomMasteryTrack(this, rnd);
      if (!t) { log.push(STR.minigames.dice.masteryMaxed); break; }
      this.mastery[t] = Math.min(MASTERY.maxLevel, masteryLevel(this.mastery, t) + 1);
      log.push(fmt(STR.minigames.dice.masteryLog, { t: trackTitle(t), n: this.mastery[t] }));
    }
    if (o.spell) {
      const s = this.randomSpell(o.spell, rnd);
      if (s && this.spells.length < RULES.maxSpellSlots) { this.spells.push(s); log.push(fmt(STR.economy.packSpellGot, { name: s.name })); }
      else if (s) { this.offer = { pack: packById('spell'), cards: [{ kind: 'spell', spell: s }], found: true }; log.push(fmt(STR.economy.foundFull, { name: s.name })); }
    }
    if (o.curio) {
      if (this.curios.length < CURIO_SLOTS) { const id = rollCurios(1, this.curios, rnd)[0]; this.curios.push(id); log.push(fmt(STR.minigames.dice.curioGot, { name: curioById(id).name })); }
      else { this.gold += CURIO_DROP.fullGold; log.push(fmt(STR.minigames.dice.curioFull, { v: CURIO_DROP.fullGold })); }
    }
    return log;
  }

  private weightedPick(pool: SpellDef[], rnd: () => number): SpellDef | null {
    if (pool.length === 0) return null;
    const total = pool.reduce((a, s) => a + RARITIES[s.rarity].weight, 0);
    let r = rnd() * total;
    for (const s of pool) {
      r -= RARITIES[s.rarity].weight;
      if (r <= 0) return s;
    }
    return pool[pool.length - 1];
  }
}


const FALLBACK: Partial<Record<Rarity, Rarity>> = { legendary: 'epic', cursed: 'rare', epic: 'rare', rare: 'uncommon', uncommon: 'common' };
const RARITY_ORDER = Object.keys(RARITIES) as Rarity[];
const foes: { key: string; row: (string | undefined)[] } = { key: '', row: [] };

/** Враг на слое node: записанные числа, помноженные на рост пути (enemies.json → growth). */
export function grown(def: EnemyDef, node: number): EnemyDef {
  const home = GROWTH.home[def.id];
  if (!home || !def.actions) return def;
  const at = (row: number[]): number => row[Math.min(node, row.length - 1)];
  const hp = at(GROWTH.hp) / home[0], hit = at(GROWTH.hit) / home[1];
  const list = def.actions.list.map((a) => (a.value ? { ...a, value: Math.round(a.value * (a.type === 'block' || a.type === 'heal' ? hp : hit)) } : a));
  return { ...def, hp: Math.round(def.hp * hp), actions: { ...def.actions, list } };
}

/** FNV-1a: стабильный хэш строки (детерминированный выбор без побочного расхода ГПСЧ). */
function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export const game = new GameState();

/**
 * Место поля на слое layer (ревью директора 2026-12-20): после победы place + 1, но не выше max[слой];
 * при входе на слой — не ниже min[слой].
 */
export function placeAfter(place: number, layer: number, won: boolean): number {
  const i = Math.max(0, Math.min(layer, ROUTE_PLACES.min.length - 1));
  let p = won ? Math.min(place + 1, ROUTE_PLACES.max[i]) : place;
  p = Math.min(Math.max(p, ROUTE_PLACES.min[i]), ROUTE_PLACES.max[i]); // из боковой локации (мост) - обратно в залы
  return Math.max(0, Math.min(ROUTE_PLACES.names.length - 1, p));
}
