import cardsJson from '../data/cards.json';
import reactionsJson from '../data/reactions.json';
import statusesJson from '../data/statuses.json';
import runePropsJson from '../data/runeProperties.json';
import masteryJson from '../data/mastery.json';
import spellsJson from '../data/spells.json';
import enemiesJson from '../data/enemies.json';
import routeJson from '../data/route.json';
import eventsJson from '../data/events.json';
import stringsJson from '../data/strings.json';
import economyJson from '../data/economy.json';
import marksJson from '../data/marks.json';
import type {
  Affinity, ArchetypeDef, ExplosionDef, MarkDef, ResistDef, EconomyDef, PackDef, PackId, ElementId, EnemyDef, EventDef, MasteryTrack, Phase, RageDef, Rarity, ReactionDef,
  RouteNode, RunePropertyDef, SpellDef, StatusDef, TraitDef,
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
export const RUNE_PROPS = runePropsJson.properties as unknown as RunePropertyDef[];
export const MASTERY = masteryJson as unknown as {
  maxLevel: number;
  tracks: MasteryTrack[];
  affinity: { maxLevel: number; ratios: number[]; tracks: { id: string; element: ElementId; start: number }[] };
  pack: { offers: number; pick: number; affinityWeight: number; trackWeight: number };
};

export const SPELLS = spellsJson.spells as unknown as SpellDef[];
export const RARITIES = spellsJson.rarities as Record<Rarity, { name: string; color: string; ink: string; outline?: string; weight: number }>;
export const SHOP = spellsJson.shop;
export const ARCHETYPES = spellsJson.archetypes as unknown as ArchetypeDef[];
export const SPELL_PACK = spellsJson.pack;

export const ENEMIES = enemiesJson.enemies as unknown as EnemyDef[];
/** v0.8: сменный резист врагов. */
export const RESIST = (enemiesJson as unknown as { resist: ResistDef }).resist;
/** v0.8: метки и взрывы (marks.json). */
export const MARKS = marksJson as unknown as { limit: number; rule: string; weight?: number[]; marks: MarkDef[]; explosions: ExplosionDef[] };
/** v0.8: «вес» взрыва N меток (marks.json → weight[N]; нет таблицы или N за её краем — N). Эффект = perMark × вес. */
export const boomWeight = (n: number): number => MARKS.weight?.[n] ?? n;
export const markByElement = (el: ElementId): MarkDef => MARKS.marks.find((m) => m.element === el)!;
export const explosionById = (id: string): ExplosionDef | undefined => MARKS.explosions.find((x) => x.id === id);
/** Взрыв по неупорядоченной паре стихий. */
export const explosionFor = (a: ElementId, b: ElementId): ExplosionDef | undefined =>
  MARKS.explosions.find((x) => x.pair.includes(a) && x.pair.includes(b) && a !== b);
export const ENEMY_PACING = enemiesJson.pacing as { type: string; default: RageDef };
/** Маршрут-граф: слои по глубине; в каждой точке next — индексы точек следующего слоя. */
export const ROUTE_LAYERS = routeJson.layers as unknown as RouteNode[][];
export const ROUTE_CFG = { segmentLength: routeJson.segmentLength, poi: routeJson.poi, campfire: routeJson.campfire };
/** Роуд-муви v0.8: места по слою (min/max) и черновые подписи. */
export const ROUTE_PLACES = routeJson.places as { min: number[]; max: number[]; names: string[] };
export const EVENTS = eventsJson.events as unknown as EventDef[];

/** Проверка данных событий с кубиком: диапазоны покрывают 1–6 без дыр и пересечений (minigames-v0.6.md §1.1). */
for (const ev of EVENTS) {
  ev.options.forEach((o, i) => {
    if (!o.dice) return;
    const hit = [0, 0, 0, 0, 0, 0];
    for (const d of o.dice) for (let f = d.range[0]; f <= d.range[1]; f++) if (f >= 1 && f <= 6) hit[f - 1]++;
    console.assert(hit.every((n) => n === 1), `events.json: ${ev.id}[${i}] — диапазоны кубика должны покрывать 1–6 ровно по разу`);
  });
}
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
export const enemyById = (id: string) => {
  const e = ENEMIES.find((x) => x.id === id);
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
export const traitById = (id: string): TraitDef | undefined => TRAITS.find((t) => t.id === id);
export const propById = (id: string): RunePropertyDef | undefined => RUNE_PROPS.find((p) => p.id === id);
export const archetypeById = (id: string): ArchetypeDef | undefined => ARCHETYPES.find((a) => a.id === id);
export const runeByRank = (rank: number) => RUNES.find((r) => r.rank === rank) ?? RUNES[Math.max(0, Math.min(RUNES.length - 1, rank - 1))];
export const masteryTrack = (id: string): MasteryTrack | undefined => MASTERY.tracks.find((t) => t.id === id);

/** Акт по слою маршрута: действует акт с наибольшим fromLayer ≤ node. */
export function actOf(node: number): { act: number; name: string; fromLayer: number; energy: number } {
  let best = ENERGY.acts[0];
  for (const a of ENERGY.acts) if (a.fromLayer <= node && a.fromLayer >= best.fromLayer) best = a;
  return best;
}
