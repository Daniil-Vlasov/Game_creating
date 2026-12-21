import { ECONOMY, ELEMENTS, ELEMENT_ORDER, MARKS, MASTERY, RARITIES, REACTIONS, RUNES, SPELLS, SPELL_PACK, STR, actOf, masteryTrack, packById, runeByRank } from './data';
import { fmt } from './format';
import { nextUid } from './deck';
import { battleEndGold, buildRules } from './spells';
import { affinityRatio, scorePhase, type ScoreCtx } from './scoring';
import type { BattleStats, Card, ElementId, GoldLine, PackCard, PackDef, PackId, Rarity, SpellDef } from './types';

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
  lines.push({ key: 'tempo', n: s.rageStacks, gold: Math.max(0, bg.tempo.max - s.rageStacks * bg.tempo.perStack) });
  lines.push({ key: 'unhurt', n: s.damageTaken, gold: Math.max(0, bg.unhurt.max - Math.floor(s.damageTaken / bg.unhurt.step)) });
  const okStep = Math.max(1, s.enemyMaxHp * bg.overkill.step);
  lines.push({ key: 'overkill', n: s.overkill, gold: Math.min(bg.overkill.max, Math.floor(s.overkill / okStep)) });
  lines.push({ key: 'variety', n: s.distinctReactions, gold: Math.min(bg.variety.max, Math.floor(s.distinctReactions / bg.variety.per)) });
  lines.push({ key: 'spells', gold: battleEndGold(spells, true, s.turns) });
  lines.push({ key: 'interest', n: goldBefore, gold: Math.min(bg.interest.max, Math.floor(Math.max(0, goldBefore) / bg.interest.per)) });
  return lines.filter((l) => l.key === 'reward' || l.gold !== 0);
}

/**
 * Практика (раздел 5): трек, сыгранный в бою чаще всех (при равенстве — последним), packable,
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
  if (!tr || !tr.packable || bn < ECONOMY.mastery.practiceMin) return undefined;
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
  return mastery[id] ?? masteryTrack(id)?.start ?? 1;
}

export function masteryMax(id: string): number {
  return isAffinity(id) ? MASTERY.affinity.maxLevel : MASTERY.maxLevel;
}

/** Что даёт карточка мастерства: для UI (карточка К1 — фаза, рецепт, «было → стало», печать). */
export interface MasteryCardInfo {
  affinity: boolean;
  /** Название реакции (для родства — нет). */
  reaction?: string;
  /** id реакции (рецепт значками: reactions.json → requirement). */
  reactionId?: string;
  element?: ElementId;
  phase?: 'atk' | 'def';
  /** Прирост базы: Сила и Множ. (stat − was). */
  power: number;
  mult: number;
  /** База реакции [Сила, Множ.] до и после — тем же подсчётом, что в бою (scorePhase). */
  was?: [number, number];
  stat?: [number, number];
  /** Родство: доля Силы в чужой фазе до и после (affinityRatio из подсчёта боя). */
  ratioFrom: number;
  ratioTo: number;
  seal?: string;
}

/** Руны-пример для реакции: Одиночная — 1 руна, Чистая — 2 руны одной стихии, иначе k разных стихий. */
function sampleRunes(reactionId: string): Card[] {
  const q = REACTIONS.find((r) => r.id === reactionId)?.requirement;
  const k = q?.type === 'distinct' ? q.count ?? 1 : 0;
  const els: ElementId[] = k === 0 ? ['fire'] : k === 1 ? ['fire', 'fire'] : ELEMENT_ORDER.slice(0, k);
  return els.map((element, i) => ({ uid: -1 - i, element, power: 1, rank: 1, props: [], rarity: 'common' as Rarity }));
}

/**
 * База реакции [Сила, Множ.] при уровне мастерства трека — тем же scorePhase, что считает розыгрыш в бою
 * («превью = факт»): без заклинаний, статусов и меток, только уровень мастерства (Корона/заклинания не учитываются).
 */
function battleBase(reactionId: string, phase: 'atk' | 'def', track: string, level: number): [number, number] {
  const ctx: ScoreCtx = {
    phase, mastery: { [track]: level }, spells: [], rules: buildRules([]), enemy: {}, enemyShield: 0, silenced: false,
    energyLeft: 0, cursedInHand: 0, stored: {}, rune: () => ({ growth: 0, wear: 0, cursed: false }), replayed: () => false,
    heroHpRatio: 1, stacks: {}, marks: { element: null, count: 0 }, resist: null, markLimit: MARKS.limit, battleBooms: 0,
    keepUsed: 0, statusSim: (snap, id, amount) => (snap[id] ?? 0) + amount,
  };
  const base = scorePhase(sampleRunes(reactionId), ctx).base;
  return [base[0], base[1]];
}

export function masteryCardInfo(track: string, from: number, to: number): MasteryCardInfo {
  if (isAffinity(track)) {
    const el = MASTERY.affinity.tracks.find((x) => x.id === track)?.element;
    if (!el) return { affinity: true, power: 0, mult: 0, ratioFrom: 0, ratioTo: 0 };
    return { affinity: true, element: el, power: 0, mult: 0, ratioFrom: affinityRatio({ [track]: from }, el), ratioTo: affinityRatio({ [track]: to }, el) };
  }
  const tr = masteryTrack(track);
  const re = REACTIONS.find((x) => x.id === tr?.reaction);
  const phase = tr?.phase ?? 'atk';
  const seal = tr?.seals.find((s) => s.level === to)?.name;
  if (!re) return { affinity: false, phase, power: 0, mult: 0, ratioFrom: 0, ratioTo: 0, seal };
  const was = battleBase(re.id, phase, track, from);
  const stat = battleBase(re.id, phase, track, to);
  return { affinity: false, reaction: re.name, reactionId: re.id, phase, power: stat[0] - was[0], mult: stat[1] - was[1], was, stat, ratioFrom: 0, ratioTo: 0, seal };
}

/** Подпись трека: «Пожар · Атака» или «Родство: Огонь». */
export function trackTitle(track: string): string {
  const E = STR.economy;
  if (isAffinity(track)) {
    const el = MASTERY.affinity.tracks.find((x) => x.id === track)?.element;
    return fmt(E.affinityCardTitle, { el: ELEMENTS.find((x) => x.id === el)?.name ?? track });
  }
  const tr = masteryTrack(track);
  const re = REACTIONS.find((x) => x.id === tr?.reaction);
  return fmt(E.masteryCardTitle, { reaction: re?.name ?? track, phase: tr?.phase === 'def' ? E.masteryPhaseDef : E.masteryPhaseAtk });
}

/**
 * Случайный packable-трек мастерства ниже maxLevel для исходов событий (minigames-v0.6.md §1.3):
 * трек, сыгранный в этом забеге, — с весом economy.mastery.playedWeight. null — все треки на пределе.
 */
export function randomMasteryTrack(h: EconHero, rnd: Rnd): string | null {
  const cands = MASTERY.tracks
    .filter((t) => t.packable && masteryLevel(h.mastery, t.id) < MASTERY.maxLevel)
    .map((t) => ({ id: t.id, w: (h.runTrackPlays.get(t.id) ?? 0) > 0 ? ECONOMY.mastery.playedWeight : 1 }));
  return pickWeighted(cands, (x) => x.w, rnd)?.id ?? null;
}

function masteryCandidates(h: EconHero): { id: string; w: number }[] {
  const out: { id: string; w: number }[] = [];
  for (const t of MASTERY.tracks) {
    if (!t.packable || masteryLevel(h.mastery, t.id) >= MASTERY.maxLevel) continue;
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

export const rerollCostOf = (rerolls: number) => ECONOMY.shop.rerollBase + ECONOMY.shop.rerollStep * rerolls;

function spellPool(h: EconHero, pack: PackDef): SpellDef[] {
  const owned = new Set(h.spells.map((s) => s.id));
  return SPELLS.filter((s) => !owned.has(s.id) && (!pack.rarities || pack.rarities.includes(s.rarity)));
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
    const ownedArch = new Set(h.spells.flatMap((s) => s.archetypes));
    const w = (s: SpellDef) => RARITIES[s.rarity].weight * (s.archetypes.some((a) => ownedArch.has(a)) ? SPELL_PACK.ownedArchetypeWeight : 1);
    const out: PackCard[] = [];
    // v0.8 (jokers-v0.8.md, разд. 5): в обычном паке ровно elementGuarantee карт со стихией на случайных местах,
    // остальные — без стихии; редкость и вес — внутри своего пула; пустой пул → карта из другого.
    const eg = pack.id === 'spell' ? Math.min(pack.show, SPELL_PACK.elementGuarantee ?? 0) : 0;
    const elemSlots = new Set<number>();
    while (elemSlots.size < eg) elemSlots.add(Math.min(pack.show - 1, Math.floor(rnd() * pack.show)));
    for (let i = 0; i < pack.show && pool.length > 0; i++) {
      let sub = pool;
      if (eg > 0) {
        const wantElem = elemSlots.has(i);
        const own = pool.filter((x) => (x.element !== undefined) === wantElem);
        if (own.length > 0) sub = own;
      }
      const s = pickWeighted(sub, w, rnd)!;
      out.push({ kind: 'spell', spell: s });
      pool.splice(pool.indexOf(s), 1);
    }
    // Гарантия редкого пака (economy.json → packs.spellRare.guarantee): хотя бы одна карта эпик+ без проклятия.
    const g = pack.guarantee;
    if (g?.length && out.length && !out.some((c) => c.kind === 'spell' && g.includes(c.spell.rarity))) {
      const gp = pool.filter((s) => g.includes(s.rarity));
      const s = pickWeighted(gp, w, rnd);
      if (s) out[out.length - 1] = { kind: 'spell', spell: s };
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

const ELEMENTS_EQ: ElementId[] = ['fire', 'air', 'earth', 'water'];

/** Руна из пака (раздел 4.3, runeProperties.json → _packRarity, числа — economy.json → packs.rune.rarityRules). */
export function makePackRune(pack: PackDef, rnd: Rnd): Card {
  const rr = pack.rarityRules!;
  const element = ELEMENTS_EQ[Math.min(ELEMENTS_EQ.length - 1, Math.floor(rnd() * ELEMENTS_EQ.length))];
  const rw = pack.rankWeights ?? RUNES.map(() => 1);
  let rank = (pickWeighted([...rw.keys()], (i) => rw[i], rnd) ?? 0) + 1;
  const rws = pack.rarityWeights ?? ({ common: 1 } as Record<Rarity, number>);
  const rarity = (pickWeighted(Object.keys(rws) as Rarity[], (k) => rws[k], rnd) ?? 'common') as Rarity;
  const extra: string[] = [];
  if (rarity === 'uncommon') {
    if (rnd() < rr.sparkChance) extra.push(rr.sparkProp);
    else rank = Math.min(rr.maxRank, rank + 1);
  }
  const base = runeByRank(rank);
  const props = [base.prop];
  const rankProps = RUNES.map((r) => r.prop).filter((p) => !rr.excludeProps.includes(p));
  const randomRankProp = (): string | null => {
    const pool = rankProps.filter((p) => !props.includes(p) && !extra.includes(p));
    return pool.length ? pool[Math.floor(rnd() * pool.length)] : null;
  };
  const rareProp = (): string | null => (rnd() < rr.wardChance && !extra.includes(rr.wardProp) ? rr.wardProp : randomRankProp());
  if (rarity === 'rare') { const p = rareProp(); if (p) extra.push(p); }
  if (rarity === 'epic') {
    for (let i = 0; i < 2; i++) { const p = rareProp(); if (p) extra.push(p); }
  }
  if (rarity === 'legendary') {
    const first = rnd() < rr.twinChance ? rr.twinProp : rareProp();
    if (first) extra.push(first);
    const second = rareProp();
    if (second) extra.push(second);
  }
  if (rarity === 'cursed') extra.push(rr.cursedProp);
  return { uid: nextUid(), element, power: base.power, rank: base.rank, props: [...props, ...extra], rarity };
}
