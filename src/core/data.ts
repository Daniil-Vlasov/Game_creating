import cardsJson from '../data/cards.json';
import reactionsJson from '../data/reactions.json';
import statusesJson from '../data/statuses.json';
import masteryJson from '../data/mastery.json';
import spellsJson from '../data/spells.json';
import enemiesJson from '../data/enemies.json';
import routeJson from '../data/route.json';
import eventsJson from '../data/events.json';
import stringsJson from '../data/strings.json';
import economyJson from '../data/economy.json';
import progressJson from '../data/progress.json';
import asgalJson from '../data/asgal.json';
import type { SpellRule, Word } from './types';
import type {
  Affinity, ResistDef, TraitRule, EconomyDef, PackDef, PackId, ElementId, EnemyDef, EventDef, MasteryTrack, Phase, RageDef, Rarity, ReactionDef,
  RouteNode, SpellDef, StatusDef, TraitDef,
} from './types';

export const ELEMENTS = cardsJson.elements as { id: ElementId; name: string; affinity: Affinity; color: string; icon: string }[];
export const ELEMENT_ORDER: ElementId[] = ['fire', 'air', 'earth', 'water'];
export const RUNES = cardsJson.runes;
export const RULES = cardsJson.rules;
/** Энергия по актам и запас (cards.json → energy). */
export const ENERGY = cardsJson.energy;
/** Лимиты фаз и размер руки (cards.json → phases). */
export const PHASES = cardsJson.phases;
export const AFFINITY = cardsJson.affinity;
export const REFORGE = cardsJson.reforge;

// JSON-литералы типизируются как string, а не как union-литералы — поэтому каст через unknown.
export const REACTIONS = reactionsJson.reactions as unknown as ReactionDef[];
export const STATUSES = statusesJson.statuses as unknown as StatusDef[];
export const TRAITS = statusesJson.traits as unknown as TraitDef[];
/** Асгал (asgal.json): карта, правила полян, враги с рукой рун. */
export type GladeArt = 'throne' | 'meadow' | 'giants' | 'lakes' | 'crowns' | 'gardens';
export interface GladeRule { id: string; name: string; desc: string; rule: TraitRule }
type FoeFx = Record<'pure' | 'circle' | 'steam' | 'magma' | 'flare' | 'storm' | 'sandwall' | 'spring', number>;
export const ASGAL = asgalJson as unknown as {
  /** Артефакты про золото, лавку, таверну, кузницу и диковинки: в паки Асгала не попадают. */
  noUse: string[];
  /** Во сколько раз чаще в самом Асгале попадаются его артефакты. */
  woodWeight: number;
  moves: number;
  map: { start: { x: number; y: number; links: number[] }; throne: { x: number; y: number }; spots: { x: number; y: number; links: number[] }[]; fires: number; guests: number; years: number[] };
  /** Руны Света и Тьмы. */
  glow: { dark: number[]; light: { steam: number; magma: number }; max: number; foeTurn: number; blood: number };
  guests: { id: string; gives: string }[];
  /** Обещания жителям: какие, чем вредит нарушенное, сколько держать сразу. */
  words: { max: number; rarity: Rarity[] } & Record<Word, { text: string; effect: SpellRule[]; broken: string }>;
  flute: { good: number; from: number; songs: number } & Record<'easy' | 'hard', { min: number; fly: number; hit: number; near: number; lanes: number; hold: number }>;
  arts: Record<Exclude<GladeArt, 'throne'>, { name: string; foes: string[] }>;
  hand: { by: [number, number][]; spread: number };
  growth: { hp: number; hit: number };
  foeFx: { atk: FoeFx; def: FoeFx; burnTurns: number };
  rules: GladeRule[];
  foes: EnemyDef[];
  traits: TraitDef[];
};
export const gladeRule = (id: string): GladeRule | undefined => ASGAL.rules.find((r) => r.id === id);
export const MASTERY = masteryJson as unknown as {
  maxLevel: number;
  tracks: MasteryTrack[];
  affinity: { maxLevel: number; ratios: number[]; tracks: { id: string; element: ElementId; start: number }[] };
  pack: { offers: number; pick: number; affinityWeight: number; trackWeight: number };
};

export const SPELLS = spellsJson.spells as unknown as SpellDef[];
export const RARITIES = spellsJson.rarities as Record<Rarity, { name: string; nameRune: string; color: string; ink: string; outline?: string; weight: number }>;
export const SHOP = spellsJson.shop;
export const SPELL_PACK = spellsJson.pack;

export const ENEMIES = enemiesJson.enemies as unknown as EnemyDef[];
/** v0.8: сменный резист врагов. */
export const RESIST = (enemiesJson as unknown as { resist: ResistDef }).resist;
/** Элита (enemies.json → elite): множители, вторая пассивка и пак в награду. */
export const HARD_FOES: readonly string[] = enemiesJson.danger.hard;
export const ELITE = enemiesJson.elite as unknown as { steps: { from: number; hp: number; hit: number }[]; soft: Record<string, number>; reward: number; pack: PackId; tiers: [number, number][]; extra: string[] };
/** Рост врагов по слоям пути (enemies.json → growth). */
/** Рана от пробитого Щита: какая доля удара прошла, такую долю от max и теряет герой (enemies.json → wound). */
export const WOUND = enemiesJson.wound as { max: number };
export const woundOf = (passed: number, whole: number): number => (passed <= 0 ? 0 : Math.min(passed, Math.ceil((passed / Math.max(1, whole)) * WOUND.max)));
export const GROWTH = enemiesJson.growth as unknown as { home: Record<string, [number, number]>; hp: number[]; hit: number[] };
export const ENEMY_PACING = enemiesJson.pacing as { type: string; default: RageDef };
/** Маршрут-граф: слои по глубине; в каждой точке next — индексы точек следующего слоя. */
export const ROUTE_LAYERS = routeJson.layers as unknown as RouteNode[][];
/** Локации забега: отрезки слоев маршрута (v0.13 - тракт и подземелье). */
export interface LocationDef { id: 'road' | 'depth'; name: string; from: number; to: number }
export const LOCATIONS = routeJson.locations as LocationDef[];
export const locationOf = (node: number): LocationDef => LOCATIONS.find((l) => node <= l.to) ?? LOCATIONS[LOCATIONS.length - 1];
/** Сколько точек пройдено (done, с начала забега) - шаг внутри локации. */
export function stepIn(done: number): { loc: LocationDef; n: number; t: number } {
  const loc = locationOf(Math.max(0, done - 1));
  return { loc, n: done - loc.from, t: loc.to - loc.from + 1 };
}
/** «Тракт, 7 из 10»: место и шаг в нем; done - сколько точек пройдено. */
export const stepArgs = (done: number): { place: string; n: number; t: number } => { const { loc, n, t } = stepIn(done); return { place: loc.name, n, t }; };
/** Точка, на которой забег остановился (node - ее слой; пройденная дорога - последняя точка). */
export const reached = (node: number): number => Math.min(ROUTE_LAYERS.length, node + 1);
/** Привал у ворот подземелья: доля лечения. */
export const HALT = routeJson.halt;
/** Кто встречается на какой части пути (route.json → pools). */
export const ENEMY_POOLS: { from: number; to: number; ids: string[]; elites?: string[] }[] = routeJson.pools.list;
/** Точка ворот: все, что дальше, - уже Кхарадун. */
export const GATES_AT = routeJson.locations[1].from;
export const ROUTE_CFG = { segmentLength: routeJson.segmentLength, time: routeJson.time, poi: routeJson.poi, campfire: routeJson.campfire, eventPlace: routeJson.eventPlace as Record<string, number> };
/** Роуд-муви v0.8: места по слою (min/max) и черновые подписи. */
export const ROUTE_PLACES = routeJson.places as { min: number[]; max: number[]; names: string[] };
export const EVENTS = eventsJson.events as unknown as EventDef[];

/** Флаги экрана событий (events.json → ui): значок кубика до выбора (решение владельца В7 — «Без значка»). */
export const EVENT_UI = (eventsJson as unknown as { ui?: { dieIconBeforeChoice?: boolean } }).ui ?? {};

/** Проверка исходов «Тумана» (events-fog-v0.9.md §1): веса > 0, концы диапазона одного знака, min ≤ max. */
for (const ev of EVENTS) {
  ev.options.forEach((o, i) => {
    for (const f of o.outcomes ?? []) {
      console.assert(f.weight > 0, `events.json: ${ev.id}[${i}] — вес исхода должен быть > 0`);
      for (const r of [f.hp, f.gold, f.upgradeRandom]) {
        if (!r) continue;
        console.assert(r[0] <= r[1] && Math.sign(r[0]) * Math.sign(r[1]) >= 0, `events.json: ${ev.id}[${i}] — диапазон [${r}] должен быть [min, max] одного знака`);
      }
    }
  });
}
/** Прогресс между забегами: фонарь возрождения, длина истории (progress.json). */
export const PROGRESS = progressJson;
export const STR = stringsJson;
/** Экономика v0.6: золото за победу, витрина паков, рост мастерства (economy.json). */
export const ECONOMY = economyJson as unknown as EconomyDef;
export const packById = (id: PackId): PackDef => {
  const p = ECONOMY.packs.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown pack ${id}`);
  return p;
};

export const elementById = (id: ElementId) => ELEMENTS.find((e) => e.id === id)!;
export const isAttackElement = (id: ElementId) => elementById(id).affinity === 'attack';
/** Родная фаза стихии. */
export const nativePhase = (id: ElementId): Phase => (isAttackElement(id) ? 'atk' : 'def');
/** Реакция пары стихий (порядок не важен). */
export const pairReaction = (a: ElementId, b: ElementId): ReactionDef =>
  REACTIONS.find((r) => r.pair && a !== b && r.pair.includes(a) && r.pair.includes(b))!;
export const enemyById = (id: string) => {
  const e = ENEMIES.find((x) => x.id === id) ?? ASGAL.foes.find((x) => x.id === id);
  if (!e) throw new Error(`Unknown enemy ${id}`);
  return e;
};
export const eventById = (id: string) => {
  const e = EVENTS.find((x) => x.id === id);
  if (!e) throw new Error(`Unknown event ${id}`);
  return e;
};
export const reactionById = (id: string): ReactionDef => {
  const r = REACTIONS.find((x) => x.id === id);
  if (!r) throw new Error(`Unknown reaction ${id}`);
  return r;
};
export const statusById = (id: string): StatusDef | undefined => STATUSES.find((s) => s.id === id);
export const traitById = (id: string): TraitDef | undefined => TRAITS.find((t) => t.id === id) ?? ASGAL.traits.find((t) => t.id === id);
export const runeByRank = (rank: number) => RUNES.find((r) => r.rank === rank) ?? RUNES[Math.max(0, Math.min(RUNES.length - 1, rank - 1))];
export const masteryTrack = (id: string): MasteryTrack | undefined => MASTERY.tracks.find((t) => t.id === id);

/** Акт по слою маршрута: действует акт с наибольшим fromLayer ≤ node. */
export function actOf(node: number): { act: number; name: string; fromLayer: number; energy: number } {
  let best = ENERGY.acts[0];
  for (const a of ENERGY.acts) if (a.fromLayer <= node && a.fromLayer >= best.fromLayer) best = a;
  return best;
}

/** Сколько ходов держится одно наложение Горения (statuses.json → burn.turns). */
export const BURN_TURNS = statusById('burn')?.turns ?? 3;
