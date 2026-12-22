import { boomWeight, ELEMENT_ORDER, elementById, explosionById, explosionFor, MASTERY, REACTIONS, RESIST, STR, masteryTrack, nativePhase, propById, runeByRank, statusById } from './data';
import { fmt } from './format';
import { type BattleRules, type ElemCtx, condOk, elemCtx, elementsOf, mulFactor, perValue, rulesFor, spellPopup } from './spells';
import type { Card, ElementId, ExplosionDef, MarksState, MasterySeal, Phase, ReactionDef, ReactionEffect, SpellDef } from './types';

/**
 * Подсчёт одной фазы (cards-v2-spec.md, раздел 3): реакция по стихиям → база уровня мастерства →
 * руны слева направо → заклинания `onScore` слева направо → множители фазы (Щит ×, Уязвимость, Цепная молния, Извержение).
 * Чистая функция: ничего не меняет, поэтому её же вызывает живое превью и симулятор.
 */

export interface Track { power: number; mult: number }

/**
 * Шаг подсчёта — для анимации (руна/слот подсвечивается, звук с растущим питчем).
 * before / track — Сила и Множ. до и после шага (UI показывает, как ×2 удвоил накопленное);
 * у шага mult — итог фазы до (from) и после (total).
 */
export type ScoreStep =
  | { kind: 'reaction'; reaction: ReactionDef; name: string; level: number; echo: boolean; before: Track; track: Track }
  | { kind: 'card'; card: Card; cursed: boolean; contrib: number; ratio: number; element: ElementId; note: string; resisted: boolean; before: Track; track: Track }
  | { kind: 'mark'; card: Card; element: ElementId; added: number; marksBefore: MarksState; marksAfter: MarksState; popups: StepPopup[]; before: Track; track: Track }
  | { kind: 'explosion'; card: Card; def: ExplosionDef; marks: number; effect: BoomEffect; text: string; marksBefore: MarksState; marksAfter: MarksState; popups: StepPopup[]; before: Track; track: Track }
  | { kind: 'spell'; slot: number; spell: SpellDef; text: string; popup: string; repeat: boolean; before: Track; track: Track }
  | { kind: 'mult'; text: string; from: number; total: number };

/** Попап над иконкой заклинания, изменившего метку/взрыв. */
export interface StepPopup { slot: number; text: string }

/** Эффект взрыва (marks-v0.8.md разд. 2): факт применяет их по порядку шагов. */
export type BoomEffect =
  | { type: 'power'; amount: number }
  | { type: 'status'; status: string; amount: number }
  | { type: 'stun'; mult: number }
  | { type: 'frozen'; amount: number }
  | { type: 'heal'; amount: number };

export interface BoomRecord { id: string; marks: number; effect: BoomEffect }

type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type StepIn = DistOmit<Exclude<ScoreStep, { kind: 'mult' }>, 'before' | 'track'>;

export interface RuneScore {
  card: Card;
  /** Стихия руны в этом розыгрыше (Исток — выбранная). */
  element: ElementId;
  contrib: number;
  ratio: number;
  cursed: boolean;
}

export interface PhaseScore {
  phase: Phase;
  reaction: ReactionDef;
  /** Название фазового варианта («Пар» / «Туман»). */
  name: string;
  desc: string;
  level: number;
  /** Сколько уровней дали Корона и заклинания (для «ур.2+1»). */
  levelBonus: number;
  echo: boolean;
  silenced: boolean;
  /** База уровня [Сила, Множ.] (до Эха). */
  base: [number, number];
  steps: ScoreStep[];
  track: Track;
  /** round(P × M) до множителей фазы. */
  raw: number;
  /** Итог фазы: Атака или Щит. */
  total: number;
  /** Эффекты реакции и печатей (уже с Эхом), включая подсчётные (shieldMult, pierce…). */
  effects: ReactionEffect[];
  seals: MasterySeal[];
  /** Σ Силы стихии (вклады рун). */
  sums: Record<ElementId, number>;
  /** Число рун каждой стихии (физических). */
  counts: Record<ElementId, number>;
  runes: RuneScore[];
  pierce: boolean;
  /** Сколько Щита врага снимет Раскол (0 — нет Раскола). */
  broken: number;
  /** Застывший щит от Камня (Страж) в Защите. */
  stoneFrozen: number;
  /** Сколько ступеней реакции добавили заклинания (Призма) — фактически, с учётом максимума. */
  stepBonus: number;
  /** Выбор стихии Истоков: uid → стихия. */
  sourceChoice: Record<number, ElementId>;
  /** id заклинаний, чей запас (storePower) израсходован. */
  clearStored: string[];
  physical: number;
  echoPlay: boolean;
  /** Потеря HP от Крови. */
  bloodLoss: number;
  /** Стихийный контекст (условия elem/first/last, per elem.*) — для onPhaseEnd. */
  elem: ElemCtx;
  /** v0.8: метки врага до и после рун фазы. */
  marksBefore: MarksState;
  marksAfter: MarksState;
  /** v0.8: взрывы фазы по порядку (marks = N до explosionMult). */
  booms: BoomRecord[];
  /** v0.8: срабатываний keepMarks в этой фазе. */
  keepUsed: number;
  /** v0.8: статусы врага после эффектов взрывов (условия onScore / onPhaseEnd). */
  enemyAfter: Record<string, number>;
  /** v0.8: Сила от взрывов (Пар) — для статистики. */
  boomPower: number;
}

export interface RuneBattleState {
  growth: number;
  wear: number;
  cursed: boolean;
}

export interface ScoreCtx {
  phase: Phase;
  mastery: Record<string, number>;
  spells: readonly SpellDef[];
  rules: BattleRules;
  /** Снимок статусов врага до розыгрыша. */
  enemy: Record<string, number>;
  enemyShield: number;
  silenced: boolean;
  /** Энергия, которая останется после оплаты этой фазы. */
  energyLeft: number;
  /** Проклятых рун, остающихся в руке (без сыгранных). */
  cursedInHand: number;
  /** Запас Силы заклинаний (storePower): id → value. */
  stored: Record<string, number>;
  rune: (c: Card) => RuneBattleState;
  /** Руна уже была сыграна в этом ходу (повтор → Отзвук). */
  replayed: (c: Card) => boolean;
  /** HP героя / макс. HP (условие heroHpBelow). */
  heroHpRatio: number;
  /** Стеки заклинаний за бой (addStack): id → count. */
  stacks: Record<string, number>;
  /** v0.8: метки врага в начале фазы. */
  marks: MarksState;
  /** v0.8: резист врага этого хода (null — нет). */
  resist: ElementId | null;
  /** v0.8: лимит меток врага без джокеров (feral — 3, иначе marks.json → limit). */
  markLimit: number;
  /** v0.8: взрывов за бой до этой фазы. */
  battleBooms: number;
  /** v0.8: keepMarks уже сработал в этом ходу (раз). */
  keepUsed: number;
  /** v0.8: наложение статуса на снимок врага (иммунитеты, maxStack, statusBonus) — новый итог, без побочных эффектов. */
  statusSim: (snap: Record<string, number>, id: string, amount: number) => number;
}

const has = (c: Card, prop: string) => c.props.includes(prop);
const PROP = (id: string) => propById(id);
const VULN = statusById('vuln');

/** Цена руны в энергии: по рангу; Кровь — 0. */
export function runeCost(c: Card): number {
  if (has(c, 'blood')) return PROP('blood')?.cost ?? 0;
  return runeByRank(c.rank).cost;
}

/** Сила руны с Ростом и износом (до родства). */
export function runePower(c: Card, s: RuneBattleState): number {
  return c.power + s.growth - s.wear;
}

/** Доля Силы стихии в чужой фазе по мастерству родства. */
export function affinityRatio(mastery: Record<string, number>, el: ElementId): number {
  const lvl = Math.max(1, Math.min(MASTERY.affinity.maxLevel, mastery[`affinity.${el}`] ?? 1));
  return MASTERY.affinity.ratios[lvl - 1] ?? 0.5;
}

/** Доля Силы руны в фазе (1 — родная фаза, Странник, Исток, affinityAll). */
export function runeRatio(c: Card, phase: Phase, cursed: boolean, mastery: Record<string, number>, affinityAll = false): number {
  if (affinityAll || nativePhase(c.element) === phase) return 1;
  if (!cursed && (has(c, 'wanderer') || has(c, 'source'))) return 1;
  return affinityRatio(mastery, c.element);
}

/**
 * Определение реакции (v0.7, cards-v2-spec.md 3.0): по числу РАЗНЫХ стихий розыгрыша.
 * 1 руна (Двойник = 2) или Немота → single; иначе requirement {type: 'distinct', count: k}.
 * rules: elementAlias добавляет стихии рун, reactionStep поднимает k (не выше максимума).
 */
export function detectReaction(runes: { element: ElementId; twin: boolean }[], silenced: boolean, rules?: BattleRules): ReactionDef {
  const lone = REACTIONS.find((r) => r.requirement.type === 'single')!;
  if (silenced || runes.length === 0) return lone;
  const total = runes.reduce((s, r) => s + (r.twin ? 2 : 1), 0);
  if (total <= 1) return lone;
  const set = new Set<ElementId>();
  for (const r of runes) for (const el of rules ? elementsOf(r.element, rules) : [r.element]) set.add(el);
  const maxK = Math.max(...REACTIONS.map((r) => (r.requirement.type === 'distinct' ? r.requirement.count ?? 0 : 0)));
  const k = Math.min(maxK, set.size + (rules?.reactionStep ?? 0));
  return REACTIONS.find((r) => r.requirement.type === 'distinct' && r.requirement.count === k) ?? lone;
}

/** Из чего сложилась реакция — для подписи в бою (v0.9.2). */
export interface ReactionParts {
  /** Стихии обычных рун и Истоков, засчитанных своей стихией (слева направо, без повторов). */
  elements: ElementId[];
  /** Истоки, засчитанные НЕ той стихией, что написана на карте. */
  turned: { uid: number; from: ElementId; to: ElementId }[];
  /** Ступени от заклинаний (Призма). */
  step: number;
}

export function reactionParts(s: PhaseScore): ReactionParts {
  const elements: ElementId[] = [];
  const turned: ReactionParts['turned'] = [];
  for (const r of s.runes) {
    if (r.element !== r.card.element) turned.push({ uid: r.card.uid, from: r.card.element, to: r.element });
    else if (!elements.includes(r.element)) elements.push(r.element);
  }
  return { elements, turned, step: s.stepBonus };
}

/** Эффекты фазы: база реакции + печати открытых уровней, затем удвоение Эхом. */
export function phaseEffects(r: ReactionDef, phase: Phase, level: number, echo: boolean, silenced: boolean): { effects: ReactionEffect[]; seals: MasterySeal[] } {
  if (silenced) return { effects: [], seals: [] };
  const effects: ReactionEffect[] = r[phase].effects.map((e) => ({ ...e, elements: e.elements ? [...e.elements] : undefined }));
  const seals = (masteryTrack(`${r.id}.${phase}`)?.seals ?? []).filter((s) => level >= s.level).sort((a, b) => a.level - b.level);
  for (const s of seals) {
    for (const [key, v] of Object.entries(s.set ?? {})) {
      const [type, param] = key.split('.');
      for (const e of effects) if (e.type === type) (e as unknown as Record<string, unknown>)[param] = Array.isArray(v) ? [...v] : v;
    }
    for (const e of s.add ?? []) effects.push({ ...e, elements: e.elements ? [...e.elements] : undefined });
  }
  return { effects: echo ? effects.map(echoDouble) : effects, seals };
}

/** Эхо: числа ×2 (runeProperties.json → echo._sem). */
function echoDouble(e: ReactionEffect): ReactionEffect {
  const d = { ...e };
  switch (e.type) {
    case 'burn':
    case 'thorns':
      d.ratio = (e.ratio ?? 1) * 2;
      break;
    case 'heal':
    case 'healPerRune':
      d.value = (e.value ?? 0) * 2;
      break;
    case 'vuln':
    case 'draw':
      d.count = (e.count ?? 0) * 2;
      break;
    case 'carryShield':
      d.ratio = Math.min(1, (e.ratio ?? 0) * 2);
      break;
    case 'shieldMult':
    case 'totalMult':
    case 'runePowerMult':
      d.value = 1 + 2 * ((e.value ?? 1) - 1);
      break;
    case 'repeatTop':
      d.count = (e.count ?? 1) * 2;
      break;
  }
  return d;
}

const emptyEl = (): Record<ElementId, number> => ({ fire: 0, air: 0, earth: 0, water: 0 });

/** Подсчёт фазы. При Истоках перебираются стихии, берётся вариант с наибольшим итогом. */
export function scorePhase(played: Card[], ctx: ScoreCtx): PhaseScore {
  const sources = played.filter((c) => has(c, 'source') && !ctx.rune(c).cursed);
  if (sources.length === 0) return scoreWith(played, ctx, {});
  let best: PhaseScore | null = null;
  const n = sources.length;
  const combos = 4 ** n;
  for (let m = 0; m < combos; m++) {
    const choice: Record<number, ElementId> = {};
    let k = m;
    // старшая «цифра» — первый Исток: порядок перебора fire, air, earth, water
    for (let i = n - 1; i >= 0; i--) { choice[sources[i].uid] = ELEMENT_ORDER[k % 4]; k = Math.floor(k / 4); }
    const r = scoreWith(played, ctx, choice);
    if (!best || r.total > best.total) best = r;
  }
  return best!;
}

function scoreWith(played: Card[], ctx: ScoreCtx, choice: Record<number, ElementId>): PhaseScore {
  const phase = ctx.phase;
  const st = played.map((c) => ctx.rune(c));
  const elOf = (c: Card): ElementId => choice[c.uid] ?? c.element;
  const elRunes = played.map((c, i) => ({ element: elOf(c), twin: !st[i].cursed && has(c, 'twin') }));
  const reaction = detectReaction(elRunes, ctx.silenced, ctx.rules);
  const plain = ctx.rules.reactionStep !== 0 ? detectReaction(elRunes, ctx.silenced, { ...ctx.rules, reactionStep: 0 }) : reaction;
  const stepBonus = (reaction.requirement.count ?? 0) - (plain.requirement.count ?? 0);
  const elem = elemCtx(elRunes, ctx.rules);
  const physical = played.length;
  const echo = played.some((c, i) => !st[i].cursed && has(c, 'echo'));
  const echoPlay = echo || played.some((c) => ctx.replayed(c));

  // Уровень: мастерство + Короны + заклинания onReaction (под Немотой — 1)
  let levelBonus = 0;
  let level = 1;
  const spellSteps: { slot: number; spell: SpellDef; text: string }[] = [];
  const baseCond = { reaction: reaction.id, runes: physical, enemy: ctx.enemy, echoPlay, heroHpRatio: ctx.heroHpRatio, ...elem };
  if (!ctx.silenced) {
    const crowns = played.filter((c, i) => !st[i].cursed && has(c, 'crown')).length * (PROP('crown')?.levels ?? 1);
    levelBonus += crowns;
    for (const ref of rulesFor(ctx.spells, 'onReaction', phase)) {
      if (!condOk(ref.rule.if, baseCond)) continue;
      for (const a of ref.rule.do) {
        if (a.type !== 'levelBonus') continue;
        levelBonus += a.value ?? 0;
        spellSteps.push({ slot: ref.slot, spell: ref.spell, text: fmt(STR.v2.fxLevel, { v: a.value ?? 0 }) });
      }
    }
    level = Math.min(MASTERY.maxLevel, Math.max(1, ctx.mastery[`${reaction.id}.${phase}`] ?? 1) + levelBonus);
  }
  const base = reaction.levels[phase][level - 1] ?? reaction.levels[phase][0];
  const track: Track = { power: base[0], mult: base[1] };
  if (echo) { track.power *= 2; track.mult *= 2; }
  const { effects, seals } = phaseEffects(reaction, phase, level, echo, ctx.silenced);
  const steps: ScoreStep[] = [];
  const snap = (): Track => ({ ...track });
  let before: Track = { power: 0, mult: 0 };
  /** Шаг с Силой/Множ. до и после; before сдвигается на текущее состояние. */
  const push = (st: StepIn): void => {
    const after = snap();
    steps.push({ ...st, before, track: after } as unknown as ScoreStep);
    before = after;
  };
  push({ kind: 'reaction', reaction, name: reaction[phase].name, level, echo });
  for (const s of spellSteps) push({ kind: 'spell', slot: s.slot, spell: s.spell, text: s.text, popup: spellPopup(s.spell) || s.text, repeat: false });

  // Метки и взрывы v0.8 (marks-v0.8.md разд. 2)
  const mods = ctx.rules.marks;
  let marks: MarksState = { ...ctx.marks };
  const marksBefore: MarksState = { ...ctx.marks };
  const limit = ctx.markLimit + mods.markLimit;
  const booms: BoomRecord[] = [];
  let enemyAfter: Record<string, number> = { ...ctx.enemy };
  let keepUsed = 0;
  let boomPower = 0;
  const popupOf = (src: { slot: number; spell: SpellDef }): StepPopup => ({ slot: src.slot, text: spellPopup(src.spell) || src.spell.name });
  const boomMult = (id: string): { value: number; popups: StepPopup[] } => {
    let value = 1;
    const popups: StepPopup[] = [];
    for (const key of [id, 'any']) {
      const m = mods.explosionMult[key];
      if (!m) continue;
      value *= m.value;
      popups.push(...m.src.map(popupOf));
    }
    return { value, popups };
  };
  const explode = (c: Card, def: ExplosionDef, n: number, keep: boolean, extra: StepPopup[]): void => {
    const { value: k, popups } = boomMult(def.id);
    const e = def.effect;
    const raw = e.perMark * boomWeight(n) * k;
    let effect: BoomEffect;
    let text: string;
    switch (e.type) {
      case 'phasePower': {
        const v = Math.floor(raw);
        track.power += v;
        boomPower += v;
        effect = { type: 'power', amount: v };
        text = fmt(STR.marks.boomPower, { name: def.name, v });
        break;
      }
      case 'status': {
        const v = e.round === 'ceil' ? Math.ceil(raw - 1e-9) : Math.floor(raw + 1e-9);
        effect = { type: 'status', status: e.status, amount: v };
        const next = ctx.statusSim(enemyAfter, e.status, v);
        enemyAfter = { ...enemyAfter, [e.status]: next };
        text = fmt(STR.marks.boomStatus, { name: def.name, status: statusById(e.status)?.name ?? e.status, v });
        break;
      }
      case 'stunScaled': {
        const mult = Math.round(Math.max(e.minMult, 1 - raw) * 100) / 100;
        effect = { type: 'stun', mult };
        const next = ctx.statusSim(enemyAfter, 'stun', 1);
        enemyAfter = { ...enemyAfter, stun: next };
        text = fmt(STR.marks.boomStun, { name: def.name, v: mult });
        break;
      }
      case 'frozenShield': {
        const v = Math.floor(raw);
        effect = { type: 'frozen', amount: v };
        text = fmt(STR.marks.boomFrozen, { name: def.name, v });
        break;
      }
      default: {
        const v = Math.floor(raw);
        effect = { type: 'heal', amount: v };
        text = fmt(STR.marks.boomHeal, { name: def.name, v });
      }
    }
    booms.push({ id: def.id, marks: n, effect });
    const prev = marks;
    if (!keep) marks = { element: null, count: 0 };
    push({ kind: 'explosion', card: c, def, marks: n, effect, text, marksBefore: prev, marksAfter: { ...marks }, popups: [...extra, ...popups] });
  };
  const runeMarks = (c: Card, el: ElementId): void => {
    if (marks.count > 0 && marks.element !== null && marks.element !== el) {
      const def = explosionFor(marks.element, el);
      if (!def) return;
      const km = mods.keepMarks[marks.element] ?? mods.keepMarks.all;
      const keep = !!km && ctx.keepUsed + keepUsed < km.perTurn;
      if (keep) keepUsed++;
      explode(c, def, marks.count, keep, keep && km ? [popupOf(km.src)] : []);
      return;
    }
    if (el === ctx.resist && RESIST.blocksMarks) return;
    const se = mods.selfExplode;
    if (marks.count >= limit && se && (se.element === null || se.element === el)) {
      const def = explosionById(se.explosion);
      if (def) { explode(c, def, marks.count, false, [popupOf(se.src)]); return; }
    }
    const mpr = mods.marksPerRune[el] ?? mods.marksPerRune.all;
    const add = (has(c, 'twin') ? 2 : 1) * (mpr?.value ?? 1);
    const prev = { ...marks };
    const count = Math.min(limit, (marks.element === el ? marks.count : 0) + add);
    if (count <= prev.count && prev.element === el) return;
    marks = { element: el, count };
    push({ kind: 'mark', card: c, element: el, added: count - (prev.element === el ? prev.count : 0), marksBefore: prev, marksAfter: { ...marks }, popups: mpr && mpr.value !== 1 ? [popupOf(mpr.src)] : [] });
  };

  // Руны слева направо
  const runePowerMult = effects.filter((e) => e.type === 'runePowerMult').reduce((m, e) => m * (e.value ?? 1), 1);
  const rallyN = played.filter((c, i) => !st[i].cursed && has(c, 'rally')).length;
  const rallyPower = PROP('rally')?.power ?? 2;
  const sums = emptyEl();
  const counts = emptyEl();
  const runes: RuneScore[] = [];
  let bloodLoss = 0;
  for (let i = 0; i < played.length; i++) {
    const c = played[i];
    const s = st[i];
    const el = elOf(c);
    if (has(c, 'blood')) bloodLoss += PROP('blood')?.penalty?.value ?? 0;
    const ratio = runeRatio(c, phase, s.cursed, ctx.mastery, ctx.rules.affinityAll);
    let contrib: number;
    let note = '';
    let resisted = false;
    if (s.cursed) {
      contrib = ctx.rules.cursedPowerRatio > 0 ? Math.floor(Math.max(0, runePower(c, s)) * ctx.rules.cursedPowerRatio) : 0;
    } else {
      const bp = Math.max(0, runePower(c, s)) * (has(c, 'blood') ? PROP('blood')?.powerMult ?? 2 : 1);
      contrib = Math.floor(bp * ratio);
      if (el === ctx.resist) { contrib = Math.floor(contrib * RESIST.powerMult); resisted = true; }
      contrib += rallyPower * (rallyN - (has(c, 'rally') ? 1 : 0));
      if (choice[c.uid]) note = fmt(STR.v2.sourceAs, { el: elementById(el).name });
    }
    contrib = Math.floor(contrib * runePowerMult);
    track.power += contrib;
    if (!s.cursed) {
      if (has(c, 'vow') && physical >= (PROP('vow')?.minRunes ?? 3)) track.mult += PROP('vow')?.mult ?? 2;
      if (has(c, 'source')) track.mult += PROP('source')?.mult ?? 2;
    }
    sums[el] += contrib;
    counts[el] += 1;
    runes.push({ card: c, element: el, contrib, ratio, cursed: s.cursed });
    push({ kind: 'card', card: c, cursed: s.cursed, contrib, ratio, element: el, note, resisted });
    if (!s.cursed) runeMarks(c, el);
  }

  // Триада: сильнейшая руна засчитывается ещё count раз (после Сплочения и runePowerMult)
  const repeatN = effects.filter((e) => e.type === 'repeatTop').reduce((n, e) => n + (e.count ?? 1), 0);
  if (repeatN > 0) {
    const top = runes.filter((r) => !r.cursed).sort((a, b) => b.contrib - a.contrib)[0];
    if (top && top.contrib > 0) {
      const add = top.contrib * repeatN;
      track.power += add;
      sums[top.element] += add;
      push({ kind: 'card', card: top.card, cursed: false, contrib: add, ratio: top.ratio, element: top.element, note: fmt(STR.v2.repeatTop, { n: repeatN }), resisted: false });
    }
  }

  // Заклинания onScore слева направо (repeatLeft повторяет левее)
  const clearStored: string[] = [];
  const refs = rulesFor(ctx.spells, 'onScore', phase);
  const boomList = booms.map((b) => ({ id: b.id, marks: b.marks }));
  const scoreCond = { ...baseCond, enemy: enemyAfter, booms: booms.map((b) => b.id), marks: { ...marks } };
  const run = (ref: (typeof refs)[number], repeat: boolean): void => {
    if (!condOk(ref.rule.if, scoreCond)) return;
    const per = {
      booms: boomList, marks: { ...marks }, battleBooms: ctx.battleBooms + booms.length,
      runesPlayed: physical, energyLeft: ctx.energyLeft, spellsRight: Math.max(0, ctx.spells.length - 1 - ref.slot),
      enemy: ctx.enemy, cursedInHand: ctx.cursedInHand, stored: ctx.stored[ref.spell.id] ?? 0,
      elems: elem.elems, spellCount: ctx.spells.length, stacks: ctx.stacks[ref.spell.id] ?? 0,
    };
    for (const a of ref.rule.do) {
      let text = '';
      let n: number | undefined;
      if (a.type === 'addPower') {
        const v = perValue(a, per);
        if (v !== 0) { track.power += v; text = fmt(STR.v2.fxPower, { v }); }
      } else if (a.type === 'addMult') {
        const v = perValue(a, per);
        if (v !== 0) { track.mult += v; text = fmt(STR.v2.fxMult, { v }); }
      } else if (a.type === 'mulMult') {
        n = mulFactor(a, per);
        if (n !== 1) {
          track.mult = Math.round(track.mult * n * 100) / 100;
          text = fmt(STR.v2.fxMulMult, { v: Math.round(n * 100) / 100 });
        }
      } else if (a.type === 'repeatSlot') {
        const r = runes[a.slot ?? 0];
        if (r && r.contrib > 0) {
          const add = r.contrib * (a.count ?? 1);
          track.power += add;
          sums[r.element] += add;
          text = fmt(STR.v2.fxPower, { v: add });
        }
      } else if (a.type === 'clearStored') {
        if (!clearStored.includes(ref.spell.id)) clearStored.push(ref.spell.id);
      } else if (a.type === 'repeatLeft' && !repeat) {
        for (const r2 of refs) {
          if (r2.slot >= ref.slot || r2.rule.do.some((x) => x.type === 'repeatLeft')) continue;
          run(r2, true);
        }
      }
      if (text) {
        const popup = spellPopup(ref.spell, n) || text;
        push({ kind: 'spell', slot: ref.slot, spell: ref.spell, text: repeat ? `${STR.v2.spellRepeat} ${text}` : text, popup, repeat });
      }
    }
  };
  for (const ref of refs) run(ref, false);

  // Множители фазы
  const raw = Math.round(track.power * track.mult);
  let total = raw;
  let reactionMult = 1;
  for (const e of effects) if (e.type === 'totalMult') reactionMult *= e.value ?? 1;
  if (reactionMult !== 1) {
    const from = total;
    total = Math.floor(total * reactionMult);
    steps.push({ kind: 'mult', text: fmt(STR.v2.multReaction, { v: reactionMult, name: reaction.name }), from, total });
  }
  const broken = effects.some((e) => e.type === 'shieldBreak') ? Math.max(0, ctx.enemyShield) : 0;
  let shieldMult = 1;
  if (phase === 'def') {
    for (const e of effects) if (e.type === 'shieldMult') shieldMult *= e.value ?? 1;
    if (shieldMult !== 1) {
      const from = total;
      total = Math.floor(total * shieldMult);
      steps.push({ kind: 'mult', text: fmt(STR.v2.multShield, { v: shieldMult }), from, total });
    }
  } else {
    for (const e of effects) {
      if (e.type !== 'attackMultIf') continue;
      if (e.ifEnemy && (ctx.enemy[e.ifEnemy] ?? 0) <= 0) continue;
      const from = total;
      total = Math.floor(total * (e.value ?? 1));
      steps.push({ kind: 'mult', text: fmt(STR.v2.multIf, { v: e.value ?? 1, name: statusById(e.ifEnemy ?? '')?.name ?? '' }), from, total });
    }
    if ((ctx.enemy.vuln ?? 0) > 0) {
      const v = VULN?.mult ?? 1.25;
      const from = total;
      total = Math.floor(total * v);
      steps.push({ kind: 'mult', text: fmt(STR.v2.multVuln, { v }), from, total });
    }
    for (const e of effects) {
      if (e.type !== 'breakBonus' || broken <= 0) continue;
      const add = Math.floor(broken * (e.ratio ?? 0));
      const from = total;
      total += add;
      steps.push({ kind: 'mult', text: fmt(STR.v2.breakBonus, { v: add }), from, total });
    }
  }
  let stoneFrozen = 0;
  if (phase === 'def') {
    for (const r of runes) if (!r.cursed && has(r.card, 'stone')) stoneFrozen += Math.floor(r.contrib * track.mult * shieldMult * reactionMult);
  }

  return {
    phase, reaction, name: reaction[phase].name, desc: reaction[phase].desc, level, levelBonus, echo, silenced: ctx.silenced,
    base: [base[0], base[1]], steps, track: { ...track }, raw, total, effects, seals, sums, counts, runes,
    pierce: effects.some((e) => e.type === 'pierce'), broken, stoneFrozen, stepBonus, sourceChoice: choice, clearStored, physical, echoPlay, bloodLoss, elem,
    marksBefore, marksAfter: { ...marks }, booms, keepUsed, enemyAfter, boomPower,
  };
}
