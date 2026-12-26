import { ASGAL, ECONOMY, ELEMENTS, ELEMENT_ORDER, MASTERY, REACTIONS, RULES, RUNES, SPELLS, STR, actOf, locationOf, masteryTrack, packById, runeByRank } from './data';
import { fmt } from './format';
import { canDrop } from './unlocks';
import { nextUid } from './deck';
import { battleEndGold } from './spells';
import { affinityRatio } from './scoring';
import type { BattleStats, Card, ElementId, GoldLine, Phase, ReactionDef, PackCard, PackDef, PackId, Rarity, SpellDef } from './types';

/**
 * Экономика v0.6 (docs/systems/economy-v0.6.md): золото за победу по статистике боя, витрина бустер-паков,
 * генерация карт паков, рост мастерства (паки и Практика). Чистая логика без Phaser — её зовут GameState,
 * сцены (через GameState) и симулятор. Все числа — economy.json, mastery.json, spells.json.
 */

/** Что нужно экономике от забега (GameState реализует). */
export interface EconHero {
  gold: number;
  node: number;
  deck: Card[];
  spells: SpellDef[];
  mastery: Record<string, number>;
  runTrackPlays: Map<string, number>;
  /** Забег в Асгале: там нет золота, лавок и диковинок. */
  wood?: unknown;
}

type Rnd = () => number;

export function pickWeighted<T>(items: readonly T[], weight: (x: T) => number, rnd: Rnd): T | null {
  const total = items.reduce((a, x) => a + Math.max(0, weight(x)), 0);
  if (items.length === 0 || total <= 0) return null;
  let r = rnd() * total;
  for (const x of items) {
    r -= Math.max(0, weight(x));
    if (r <= 0) return x;
  }
  return items[items.length - 1];
}

// ---------------------------------------------------------------- золото за победу

/** Построчная раскладка золота за победу (раздел 2): все слагаемые — от золота ДО награды. */
export function victoryGoldLines(goldBefore: number, enemyReward: number, spells: readonly SpellDef[], s: BattleStats): GoldLine[] {
  const bg = ECONOMY.battleGold;
  const lines: GoldLine[] = [];
  lines.push({ key: 'reward', gold: Math.round(enemyReward * bg.rewardMult) });
  lines.push({ key: 'tempo', n: s.rage, gold: Math.min(bg.tempo.max, Math.floor(s.rage / bg.tempo.per)) });
  lines.push({ key: 'unhurt', n: s.damageTaken, gold: Math.max(0, bg.unhurt.max - Math.floor(s.damageTaken / bg.unhurt.step)) });
  const okStep = Math.max(1, s.enemyMaxHp * bg.overkill.step);
  lines.push({ key: 'overkill', n: s.overkill, gold: Math.min(bg.overkill.max, Math.floor(s.overkill / okStep)) });
  lines.push({ key: 'variety', n: s.distinctReactions, gold: Math.min(bg.variety.max, Math.floor(s.distinctReactions / bg.variety.per)) });
  lines.push({ key: 'spells', gold: battleEndGold(spells, true, s.turns) });
  lines.push({ key: 'interest', n: goldBefore, gold: Math.min(bg.interest.max, Math.floor(Math.max(0, goldBefore) / bg.interest.per)) });
  return lines.filter((l) => l.key === 'reward' || l.gold !== 0);
}

/**
 * Практика (раздел 5): трек, сыгранный в бою чаще всех (при равенстве — последним),
 * не меньше practiceMin раз и с уровнем < practiceCap → +1 уровень. Возвращает трек и новый уровень.
 */
export function practiceTrack(mastery: Record<string, number>, s: BattleStats): { track: string; level: number } | undefined {
  let best = '';
  let bn = 0;
  let bl = -1;
  for (const [k, v] of s.trackPlays) {
    const last = s.trackLast?.get(k) ?? 0;
    if (v > bn || (v === bn && last > bl)) { best = k; bn = v; bl = last; }
  }
  const tr = masteryTrack(best);
  if (!tr || bn < ECONOMY.mastery.practiceMin) return undefined;
  const lvl = masteryLevel(mastery, best);
  if (lvl >= ECONOMY.mastery.practiceCap || lvl >= MASTERY.maxLevel) return undefined;
  return { track: best, level: lvl + 1 };
}

// ---------------------------------------------------------------- мастерство

const isAffinity = (id: string) => id.startsWith('affinity.');

export function masteryLevel(mastery: Record<string, number>, id: string): number {
  if (isAffinity(id)) {
    const t = MASTERY.affinity.tracks.find((x) => x.id === id);
    return mastery[id] ?? t?.start ?? 1;
  }
  return mastery[id] ?? 1;
}

export function masteryMax(id: string): number {
  return isAffinity(id) ? MASTERY.affinity.maxLevel : MASTERY.maxLevel;
}

/** Строка эффекта реакции: {v} → число уровня; с to — «12 → 15» («было → стало» словами). */
export function reactionDesc(r: ReactionDef, phase: Phase, level = 1, to?: number): string {
  const v = r[phase].value;
  const at = (l: number) => v[Math.min(v.length, Math.max(1, l)) - 1];
  const a = at(level);
  return fmt(r[phase].desc, { v: to !== undefined && at(to) !== a ? `${a} → ${at(to)}` : a });
}

/** Что даёт карточка мастерства — для UI (К1): реакция, эффект обеих фаз «было → стало», база. */
export interface MasteryCardInfo {
  affinity: boolean;
  /** Трек реакции (для родства — нет). */
  reaction?: ReactionDef;
  element?: ElementId;
  /** Эффект «было → стало» словами. */
  atk?: string;
  def?: string;
  /** База реакции [Сила, Множ.] до и после. */
  was?: [number, number];
  stat?: [number, number];
  /** Родство: доля Силы в чужой фазе до и после (affinityRatio из подсчёта боя). */
  ratioFrom: number;
  ratioTo: number;
}

export function masteryCardInfo(track: string, from: number, to: number): MasteryCardInfo {
  if (isAffinity(track)) {
    const el = MASTERY.affinity.tracks.find((x) => x.id === track)?.element;
    if (!el) return { affinity: true, ratioFrom: 0, ratioTo: 0 };
    return { affinity: true, element: el, ratioFrom: affinityRatio({ [track]: from }, el), ratioTo: affinityRatio({ [track]: to }, el) };
  }
  const r = REACTIONS.find((x) => x.id === track);
  if (!r) return { affinity: false, ratioFrom: 0, ratioTo: 0 };
  return {
    affinity: false, reaction: r, atk: reactionDesc(r, 'atk', from, to), def: reactionDesc(r, 'def', from, to),
    was: r.levels[from - 1], stat: r.levels[to - 1], ratioFrom: 0, ratioTo: 0,
  };
}

/** Подпись трека: «Родник» или «Родство: Огонь». */
export function trackTitle(track: string): string {
  if (isAffinity(track)) {
    const el = MASTERY.affinity.tracks.find((x) => x.id === track)?.element;
    return fmt(STR.economy.affinityCardTitle, { el: ELEMENTS.find((x) => x.id === el)?.name ?? track });
  }
  return REACTIONS.find((x) => x.id === track)?.name ?? track;
}

/**
 * Случайный трек реакции мастерства ниже maxLevel для исходов событий (minigames-v0.6.md §1.3):
 * трек, сыгранный в этом забеге, — с весом economy.mastery.playedWeight. null — все треки на пределе.
 */
export function randomMasteryTrack(h: EconHero, rnd: Rnd): string | null {
  const cands = MASTERY.tracks
    .filter((t) => masteryLevel(h.mastery, t.id) < MASTERY.maxLevel)
    .map((t) => ({ id: t.id, w: (h.runTrackPlays.get(t.id) ?? 0) > 0 ? ECONOMY.mastery.playedWeight : 1 }));
  return pickWeighted(cands, (x) => x.w, rnd)?.id ?? null;
}

function masteryCandidates(h: EconHero): { id: string; w: number }[] {
  const out: { id: string; w: number }[] = [];
  for (const t of MASTERY.tracks) {
    if (masteryLevel(h.mastery, t.id) >= MASTERY.maxLevel) continue;
    const played = (h.runTrackPlays.get(t.id) ?? 0) > 0;
    out.push({ id: t.id, w: MASTERY.pack.trackWeight * (played ? ECONOMY.mastery.playedWeight : 1) });
  }
  for (const t of MASTERY.affinity.tracks) {
    if (masteryLevel(h.mastery, t.id) < MASTERY.affinity.maxLevel) out.push({ id: t.id, w: MASTERY.pack.affinityWeight });
  }
  return out;
}

// ---------------------------------------------------------------- витрина

/** Витрина лавки (раздел 4.1): слот 1 — заклинания (с акта rareFromAct — шанс Редкого), слот 2 — по secondSlot, далее — по weights. */
export function rollShopPacks(node: number, rnd: Rnd): PackDef[] {
  const sh = ECONOMY.shop;
  const out: PackDef[] = [];
  const rare = actOf(node).act >= sh.rareFromAct && rnd() < sh.rareChance;
  out.push(packById(rare ? 'spellRare' : 'spell'));
  const byWeights = (w: Record<string, number>) => packById(pickWeighted(Object.keys(w), (k) => w[k], rnd) as PackId);
  if (sh.slots > 1) out.push(byWeights(sh.secondSlot));
  while (out.length < sh.slots) out.push(byWeights(sh.weights));
  return out;
}

/** Обновленная витрина: каждый слот независимо от других (возможны три одинаковых вида), но набор не повторяет прежний. */
export function rerollShopPacks(node: number, old: readonly (PackDef | null)[], rnd: Rnd): PackDef[] {
  const sh = ECONOMY.shop, w: Record<string, number> = sh.rerollWeights;
  const key = (l: readonly (PackDef | null)[]): string => l.map((p) => p?.id ?? '-').sort().join();
  const one = (): PackDef => {
    const id = pickWeighted(Object.keys(w), (k) => w[k], rnd) as PackId;
    return packById(id === 'spell' && actOf(node).act >= sh.rareFromAct && rnd() < sh.rareChance ? 'spellRare' : id);
  };
  let out: PackDef[] = [];
  for (let i = 0; i < 20; i++) {
    out = Array.from({ length: sh.slots }, one);
    if (key(out) !== key(old)) break;
  }
  return out;
}

export const rerollCostOf = (rerolls: number) => ECONOMY.shop.rerollBase + ECONOMY.shop.rerollStep * rerolls;

function spellPool(h: EconHero, pack: PackDef): SpellDef[] {
  const owned = new Set(h.spells.map((s) => s.id));
  const deep = locationOf(h.node).id === 'depth';
  return SPELLS.filter((s) => !owned.has(s.id) && (deep || !s.where) && !(h.wood && ASGAL.noUse.includes(s.id)) && canDrop(s) && (pack.rarityWeights?.[s.rarity] ?? 0) > 0);
}

/** Есть ли из чего собрать пак (пустой пул — пак не продаётся). */
export function packAvailable(h: EconHero, pack: PackDef): boolean {
  if (pack.id === 'spell' || pack.id === 'spellRare') return spellPool(h, pack).length > 0;
  if (pack.id === 'mastery') return masteryCandidates(h).length > 0;
  return true;
}

// ---------------------------------------------------------------- открытие пака

/** Карты пака (раздел 4.2): без дубликатов; пустой пул — сколько есть. */
export function openPackCards(h: EconHero, pack: PackDef, rnd: Rnd): PackCard[] {
  if (pack.id === 'spell' || pack.id === 'spellRare') {
    const pool = spellPool(h, pack);
    // v0.11.2: сначала редкость по весам пака, потом артефакт поровну внутри нее: шанс не зависит от того, сколько
    // артефактов этой редкости есть в игре. Пак не подсказывает и не подгоняет сочетания, их находит игрок.
    const w = pack.rarityWeights!;
    const out: PackCard[] = [];
    for (let i = 0; i < pack.show && pool.length > 0; i++) {
      const left = [...new Set(pool.map((s) => s.rarity))];
      const rarity = pickWeighted(left, (r) => w[r] ?? 0, rnd)!;
      const s = pickWeighted(pool.filter((x) => x.rarity === rarity), (x) => (h.wood && x.wood ? ASGAL.woodWeight : 1), rnd)!; // вещи Асгала в самом Асгале попадаются чаще
      out.push({ kind: 'spell', spell: s });
      pool.splice(pool.indexOf(s), 1);
    }
    return out;
  }
  if (pack.id === 'mastery') {
    const cands = masteryCandidates(h);
    const out: PackCard[] = [];
    while (out.length < pack.show && cands.length > 0) {
      const c = pickWeighted(cands, (x) => x.w, rnd)!;
      const from = masteryLevel(h.mastery, c.id);
      out.push({ kind: 'mastery', track: c.id, from, to: from + 1 });
      cands.splice(cands.indexOf(c), 1);
    }
    return out;
  }
  return Array.from({ length: pack.show }, () => ({ kind: 'rune' as const, card: makePackRune(pack, rnd) }));
}

/** Руна из пака: стихия — поровну, ранг и редкость — по весам, редкость = прибавка к Силе (economy.json → packs.rune.rarityPower). */
export function makePackRune(pack: PackDef, rnd: Rnd): Card {
  const element = ELEMENT_ORDER[Math.min(ELEMENT_ORDER.length - 1, Math.floor(rnd() * ELEMENT_ORDER.length))];
  const rw = pack.rankWeights ?? RUNES.map(() => 1);
  const base = runeByRank((pickWeighted([...rw.keys()], (i) => rw[i], rnd) ?? 0) + 1);
  const rws = pack.rarityWeights ?? ({ common: 1 } as Record<Rarity, number>);
  const rarity = (pickWeighted(Object.keys(rws) as Rarity[], (k) => rws[k] ?? 0, rnd) ?? 'common') as Rarity;
  const power = Math.min(RULES.maxRunePower, base.power + (pack.rarityPower?.[rarity] ?? 0));
  return { uid: nextUid(), element, power, rank: base.rank, rarity };
}
