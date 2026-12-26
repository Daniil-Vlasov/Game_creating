import { BURN_TURNS, MASTERY, REACTIONS, RESIST, STR, nativePhase, pairReaction, reactionById, runeByRank, statusById } from './data';
import type { FoeRules } from './enemyAI';
import { fmt } from './format';
import { type BattleRules, type CondCtx, type ElemCtx, condOk, type Past, elemCtx, mulFactor, perValue, rowOf, rulesFor, spellPopup } from './spells';
import type { Card, ElementId, FxType, Phase, ReactionDef, SpellDef } from './types';

/**
 * Подсчёт одной фазы (v0.10.0, docs/feedback/briefs/v0100.md): реакция по стихиям рун слева направо → база уровня мастерства →
 * Сила рун слева направо → заклинания `onScore` слева направо → множители фазы (Чистая / Буря, Уязвимость, заряд Атаки).
 * Чистая функция: ничего не меняет, поэтому её же вызывает живое превью и симулятор.
 */

export interface Track { power: number; mult: number }

/**
 * Шаг подсчёта — для анимации (руна/слот подсвечивается, звук с растущим питчем).
 * before / track — Сила и Множ. до и после шага; у шага mult — итог фазы до (from) и после (total).
 * pair — сошлись две стихии: идёт сразу за второй руной пары.
 */
export type ScoreStep =
  | { kind: 'reaction'; reaction: ReactionDef; name: string; level: number; before: Track; track: Track }
  | { kind: 'card'; card: Card; cursed: boolean; contrib: number; ratio: number; element: ElementId; resisted: boolean; foe?: string; before: Track; track: Track }
  | { kind: 'pair'; fx: PhaseFx; before: Track; track: Track }
  | { kind: 'spell'; slot: number; spell: SpellDef; text: string; popup: string; repeat: boolean; before: Track; track: Track }
  | { kind: 'mult'; text: string; from: number; total: number; foe?: string };

/** Попап над иконкой заклинания, усилившего реакцию. */
export interface StepPopup { slot: number; text: string }

/** Эффект реакции в этой фазе. */
export interface PhaseFx {
  reaction: ReactionDef;
  type: FxType;
  level: number;
  /** Число эффекта уровня с усилениями заклинаний. */
  value: number;
  /** Посчитанный итог: урон, Щит, лечение, Горение за ход (у шансов и процентов = value). */
  n: number;
  /** Две руны, давшие пару (у Чистой и Бури — пусто). */
  uids: number[];
  popups: StepPopup[];
  /** Магма/Туман в Защите, а враг в этот ход не бьёт: эффект пропадёт — так и пишем. */
  idle?: boolean;
}

type DistOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type StepIn = DistOmit<Exclude<ScoreStep, { kind: 'mult' }>, 'before' | 'track'>;

export interface RuneScore {
  card: Card;
  contrib: number;
  ratio: number;
  cursed: boolean;
}

export interface PhaseScore {
  phase: Phase;
  reaction: ReactionDef;
  name: string;
  level: number;
  /** Сколько уровней дали заклинания (для «ур. 2+1»). */
  levelBonus: number;
  silenced: boolean;
  /** База уровня [Сила, Множ.]. */
  base: [number, number];
  steps: ScoreStep[];
  track: Track;
  /** round(P × M) до множителей фазы. */
  raw: number;
  /** Итог фазы: Атака или Щит. */
  total: number;
  /** Эффекты реакций фазы: главная, затем вторая пара (Призма). «Без реакции» — пусто. */
  fx: PhaseFx[];
  runes: RuneScore[];
  /** id заклинаний, чей запас (storePower) израсходован. */
  clearStored: string[];
  physical: number;
  /** Реакция та же, что в прошлой фазе. */
  sameReaction: boolean;
  /** Пар стихий в фазе. */
  pairs: number;
  /** Стихийный контекст (условия elem/first/last, per elem.*) — для onPhaseEnd. */
  elem: ElemCtx;
}

export interface ScoreCtx {
  phase: Phase;
  mastery: Record<string, number>;
  spells: readonly SpellDef[];
  rules: BattleRules;
  /** Снимок статусов врага до розыгрыша. */
  enemy: Record<string, number>;
  silenced: boolean;
  /** Энергия, которая останется после оплаты этой фазы. */
  energyLeft: number;
  /** Проклятых рун, остающихся в руке (без сыгранных). */
  cursedInHand: number;
  /** Запас Силы заклинаний (storePower): id → value. */
  stored: Record<string, number>;
  cursed: (c: Card) => boolean;
  /** HP героя / макс. HP (условие heroHpBelow). */
  heroHpRatio: number;
  /** Стеки заклинаний за бой (addStack): id → count. */
  stacks: Record<string, number>;
  /** Резист врага этого хода (null — нет). */
  resist: ElementId | null;
  /** Реакция прошлой фазы (null — не было). */
  lastReaction: string | null;
  /** Пар стихий за бой до этой фазы. */
  battlePairs: number;
  /** Заряд следующей Атаки, % (Вспышка в Защите, Приливное зеркало). */
  nextAtk: number;
  /** Рун останется в руке. */
  handLeft: number;
  /** Реакция → сколько раз сыграна за бой до этой фазы. */
  plays: ReadonlyMap<string, number>;
  /** Герой терял HP после прошлой Атаки. */
  hurt: boolean;
  /** Стихии рун прошлой фазы. */
  prevElems: readonly string[];
  /** Не хватает HP до полного. */
  missingHp: number;
  /** Вылечено HP за бой. */
  healed: number;
  /** Враг в этот ход не ударит; у врага есть Щит; диковинок в запасе. */
  foeCalm: boolean;
  foeShield: boolean;
  foeStrong: boolean;
  curios: number;
  gold: number;
  turn: number;
  enemyHpRatio: number;
  /** Правила пассивок врага. */
  foe: FoeRules;
  /** Реакция прошлой Атаки и стихия, с которой она началась. */
  lastAtk: { reaction: string | null; element: ElementId | null };
  past: Past;
  /** Копится весь забег: id заклинания → count. */
  memory: Record<string, number>;
}

const VULN = statusById('vuln');

/** Цена руны в энергии: по рангу. */
export function runeCost(c: Card): number {
  return runeByRank(c.rank).cost;
}

/** Доля Силы стихии в чужой фазе по мастерству родства. */
export function affinityRatio(mastery: Record<string, number>, el: ElementId): number {
  const lvl = Math.max(1, Math.min(MASTERY.affinity.maxLevel, mastery[`affinity.${el}`] ?? 1));
  return MASTERY.affinity.ratios[lvl - 1] ?? 0.5;
}

/** Доля Силы руны в фазе (1 — родная фаза или affinityAll). */
export function runeRatio(c: Card, phase: Phase, mastery: Record<string, number>, affinityAll = false, waterAtk = 0): number {
  if (waterAtk && phase === 'atk' && c.element === 'water') return waterAtk;
  return affinityAll || nativePhase(c.element) === phase ? 1 : affinityRatio(mastery, c.element);
}

/** Реакция фазы и руны, которые её дали: индексы в порядке розыгрыша. second — вторая пара (Призма). */
export interface Detected { reaction: ReactionDef; idx: number[]; second?: { reaction: ReactionDef; idx: number[] } }

/**
 * Какую реакцию дают руны слева направо: 1 руна — нет; одна стихия — Чистая; 4 стихии — Буря;
 * 2–3 стихии — пара первых двух разных рун. thirdPair: третья стихия даёт ещё и пару со второй.
 */
export function detectReaction(els: readonly ElementId[], silenced = false, thirdPair = false): Detected {
  const lone: Detected = { reaction: reactionById('lone'), idx: [] };
  if (silenced || els.length < 2) return lone;
  const firsts: number[] = [];
  els.forEach((el, i) => { if (!firsts.some((j) => els[j] === el)) firsts.push(i); });
  if (firsts.length === 1) return { reaction: REACTIONS.find((r) => r.kind === 'pure')!, idx: [] };
  if (firsts.length >= 4) return { reaction: REACTIONS.find((r) => r.kind === 'all')!, idx: [] };
  const [a, b, c] = firsts;
  const out: Detected = { reaction: pairReaction(els[a], els[b]), idx: [a, b] };
  if (thirdPair && c !== undefined) out.second = { reaction: pairReaction(els[b], els[c]), idx: [b, c] };
  return out;
}

/** Потолки процентов: больше 100 % Щита не перенести, удар врага не ослабить сильнее, чем на 90 %. */
const FX_CAP: Partial<Record<FxType, number>> = { carry: 100, double: 100, weaken: 90 };

/** Число эффекта реакции на уровне с усилениями заклинаний. Шанс Тумана заклинания не меняют (решение владельца). */
function phaseFx(r: ReactionDef, phase: Phase, level: number, uids: number[], rules: BattleRules): PhaseFx {
  const def = r[phase];
  let value = def.value[Math.min(def.value.length, level) - 1];
  const popups: StepPopup[] = [];
  if (def.type !== 'dodge') {
    for (const m of rules.pairMods) {
      if (m.id !== r.id || (m.phase && m.phase !== phase)) continue;
      const next = m.kind === 'mult' ? Math.floor(value * m.value) : Math.max(value, m.value);
      if (next !== value) popups.push({ slot: m.src.slot, text: spellPopup(m.src.spell) || m.src.spell.name });
      value = next;
    }
  }
  if ((def.type === 'heal' || def.type === 'leech') && rules.healBonus) popups.push({ slot: rules.healBonus.src.slot, text: spellPopup(rules.healBonus.src.spell) });
  value = Math.min(FX_CAP[def.type] ?? Infinity, value);
  return { reaction: r, type: def.type, level, value, n: value, uids, popups };
}

/** Итог эффекта от удара/Щита фазы. */
function fxAmount(fx: PhaseFx, phase: Phase, total: number, healBonus = 0, healMult = 1): number {
  const part = (pct: number) => Math.floor((total * pct) / 100);
  switch (fx.type) {
    case 'burn':
    case 'burnGuard':
    case 'bolt':
    case 'shield':
    case 'carry':
      return part(fx.value);
    case 'leech':
    {
      const n = Math.min(fx.value, part(fx.reaction[phase].ratio ?? 10));
      return n > 0 ? Math.floor((n + healBonus) * healMult) : 0;
    }
    case 'heal':
      return Math.floor((fx.value + healBonus) * healMult);
    default:
      return fx.value;
  }
}

/** Строка эффекта для боя: «Враг горит 3 хода по 120». */
export function fxText(fx: PhaseFx, phase: Phase, burnTurns = 0): string {
  if (fx.idle) return STR.v2.foeIdle;
  return fmt(fx.reaction[phase].live, { v: fx.value, n: fx.n, t: BURN_TURNS + burnTurns });
}

/** Подсчёт фазы: played — руны в порядке розыгрыша (слева направо). */
export function scorePhase(played: Card[], ctx: ScoreCtx): PhaseScore {
  const { phase, rules } = ctx;
  // Проклятая руна - полный ноль: ни Силы, ни стихии, ни реакции, ни счета рун (Пожиратель порчи снимает это)
  const live = played.filter((c) => !ctx.cursed(c) || rules.cursedPowerRatio > 0);
  const els = live.map((c) => c.element);
  const hit = detectReaction(els, ctx.silenced, !!rules.thirdPair);
  const reaction = hit.reaction;
  const elem = elemCtx(els);
  const physical = live.length;
  const sameReaction = reaction.kind !== 'none' && reaction.id === ctx.lastReaction;
  // Шаг в сторону: в Защите реакция с Водой дает еще и Туман
  const wet = reaction.kind === 'all' || (reaction.kind === 'pure' && els[0] === 'water') || !!reaction.pair?.includes('water');
  const aside = phase === 'def' && rules.sideStep && wet && ![reaction.id, hit.second?.reaction.id].includes('steam') ? rules.sideStep : null;
  const cond: CondCtx = {
    phase, past: ctx.past, row0: els,
    reactions: [reaction.id, ...(hit.second ? [hit.second.reaction.id] : []), ...(aside ? ['steam'] : [])],
    runes: physical, enemy: ctx.enemy, sameReaction, heroHpRatio: ctx.heroHpRatio, ...elem,
    prevReaction: ctx.lastReaction, prevElems: ctx.prevElems, hurt: ctx.hurt, gold: ctx.gold, enemyHpRatio: ctx.enemyHpRatio,
    heroFull: ctx.missingHp <= 0, foeCalm: ctx.foeCalm, foeShield: ctx.foeShield, foeStrong: ctx.foeStrong,
    powers: live.map((c) => c.power), energyLeft: ctx.energyLeft, turn: ctx.turn,
  };

  // Уровень: мастерство + заклинания onReaction (без реакции — 1)
  let levelBonus = 0;
  const spellSteps: { slot: number; spell: SpellDef; text: string }[] = [];
  if (reaction.kind !== 'none') {
    for (const ref of rulesFor(ctx.spells, 'onReaction', phase)) {
      if (!condOk(ref.rule.if, cond)) continue;
      for (const a of ref.rule.do) {
        if (a.type !== 'levelBonus') continue;
        levelBonus += a.value ?? 0;
        spellSteps.push({ slot: ref.slot, spell: ref.spell, text: fmt(STR.v2.fxLevel, { v: a.value ?? 0 }) });
      }
    }
  }
  const levelOf = (id: string) => Math.max(1, Math.min(MASTERY.maxLevel, Math.max(1, ctx.mastery[id] ?? 1) + levelBonus));
  const level = levelOf(reaction.id);
  const stat = reaction.levels[level - 1] ?? reaction.levels[0];
  const base: [number, number] = live.length ? stat : [0, stat[1]];
  const uidsOf = (idx: number[]) => idx.map((i) => live[i].uid);
  const fx: PhaseFx[] = reaction.kind === 'none' ? [] : [phaseFx(reaction, phase, level, uidsOf(hit.idx), rules)];
  if (hit.second) {
    const second = phaseFx(hit.second.reaction, phase, levelOf(hit.second.reaction.id), uidsOf(hit.second.idx), rules);
    const p = rules.thirdPair!;
    second.popups.unshift({ slot: p.slot, text: spellPopup(p.spell) || p.spell.name });
    fx.push(second);
  }
  const pairFx = fx.filter((f) => f.reaction.kind === 'pair');
  // Око бури: реакция прошлой фазы даёт свой эффект этой фазы ещё раз
  const echoed = rules.echo && reaction.kind !== 'none' && ctx.lastReaction ? phaseFx(reactionById(ctx.lastReaction), phase, levelOf(ctx.lastReaction), [], rules) : null;
  if (echoed) fx.push(echoed);
  if (aside) fx.push(phaseFx(reactionById('steam'), phase, levelOf('steam'), [], rules));

  const track: Track = { power: base[0], mult: base[1] };
  const steps: ScoreStep[] = [];
  let before: Track = { power: 0, mult: 0 };
  /** Шаг с Силой/Множ. до и после; before сдвигается на текущее состояние. */
  const push = (st: StepIn): void => {
    const after = { ...track };
    steps.push({ ...st, before, track: after } as unknown as ScoreStep);
    before = after;
  };
  push({ kind: 'reaction', reaction, name: reaction.name, level });
  for (const s of spellSteps) push({ kind: 'spell', slot: s.slot, spell: s.spell, text: s.text, popup: spellPopup(s.spell) || s.text, repeat: false });

  // Руны слева направо; пара срабатывает на второй своей руне
  const runes: RuneScore[] = [];
  const own = played.map((c) => {
    const cursed = ctx.cursed(c);
    const ratio = runeRatio(c, phase, ctx.mastery, rules.affinityAll, rules.waterAtk);
    const resisted = !cursed && c.element === ctx.resist && !rules.resistFlip;
    const contrib = cursed ? Math.floor(c.power * rules.cursedPowerRatio) : Math.floor(c.power * ratio);
    return { cursed, ratio, resisted, contrib: resisted ? Math.floor(contrib * RESIST.powerMult) : contrib };
  });
  // Пассивки врага, которые глушат отдельные руны Атаки
  const foe: FoeRules = phase === 'atk' ? ctx.foe : {};
  const { sleep, echoFirst } = ctx.foe;
  const lead = echoFirst ? played.findIndex((c) => live.includes(c)) : -1;
  const top = foe.topRune ? own.reduce((m, r, i) => (r.contrib > own[m].contrib ? i : m), 0) : -1;
  const lastDef = phase === 'def' ? ctx.foe.lastDef : undefined;
  for (const [i, c] of played.entries()) {
    const { cursed, ratio, resisted } = own[i];
    let contrib = own[i].contrib;
    let by: string | undefined;
    const hush = (r?: { v: number; name: string }): void => { if (r && contrib > 0) { contrib = Math.floor(contrib * r.v); by = r.name; } };
    if (i === 0) hush(foe.firstRune);
    if (i === top) hush(foe.topRune);
    if (i === played.length - 1) hush(lastDef);
    if (live.includes(c) && c.element === ctx.lastAtk.element) hush(foe.echoElement);
    if (live.includes(c) && c.element === sleep?.v) hush({ v: 0.5, name: sleep.name });
    if (i === lead && contrib > 0) { contrib *= 2; by = echoFirst!.name; }
    track.power += contrib;
    runes.push({ card: c, contrib, ratio, cursed });
    push({ kind: 'card', card: c, cursed, contrib, ratio, element: c.element, resisted, foe: by });
    const key = rules.resistFlip;
    if (key && !cursed && c.element === ctx.resist && contrib > 0) {
      track.power += contrib;
      push({ kind: 'spell', slot: key.slot, spell: key.spell, text: fmt(STR.v2.fxPower, { v: contrib }), popup: spellPopup(key.spell), repeat: false });
    }
    for (const f of pairFx) {
      if (f.uids[1] !== c.uid) continue;
      if (f.type === 'power') track.power += f.value;
      push({ kind: 'pair', fx: f });
    }
  }

  if (echoed && rules.echo) {
    if (echoed.type === 'power') track.power += echoed.value;
    push({ kind: 'spell', slot: rules.echo.slot, spell: rules.echo.spell, text: echoed.reaction.name, popup: spellPopup(rules.echo.spell), repeat: false });
  }

  if (aside) push({ kind: 'spell', slot: aside.slot, spell: aside.spell, text: reactionById('steam').name, popup: spellPopup(aside.spell), repeat: false });

  // Заклинания onScore слева направо (repeatLeft повторяет левее)
  const clearStored: string[] = [];
  const refs = rulesFor(ctx.spells, 'onScore', phase);
  const seen = new Set([...ctx.plays.keys(), ...fx.map((f) => f.reaction.id)]).size;
  const run = (ref: (typeof refs)[number], repeat: boolean): void => {
    if (!condOk(ref.rule.if, { ...cond, row: ctx.spells, slot: ref.slot })) return;
    const near = [ctx.spells[ref.slot - 1], ctx.spells[ref.slot + 1]].filter(Boolean);
    const per = {
      neighbors: near.length, neighborPrice: near.reduce((n, s) => n + s.price, 0),
      pairs: pairFx.length, battlePairs: ctx.battlePairs + pairFx.length,
      runesPlayed: physical, energyLeft: ctx.energyLeft, spellsRight: Math.max(0, ctx.spells.length - 1 - ref.slot),
      enemy: ctx.enemy, cursedInHand: ctx.cursedInHand, stored: ctx.stored[ref.spell.id] ?? 0,
      elems: elem.elems, spellCount: ctx.spells.length, stacks: ctx.stacks[ref.spell.id] ?? 0,
      handLeft: ctx.handLeft, plays: ctx.plays, seen, turn: ctx.turn, missingHp: ctx.missingHp, healed: ctx.healed, curios: ctx.curios, tempered: live.filter((c) => (c.tempered ?? 0) > 0).length, memory: ctx.memory[ref.spell.id] ?? 0,
      sameRow: rowOf(ctx.past, physical), carry: ctx.past.carry, since: ctx.past.since,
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
        const r = runes.at(a.slot ?? 0);
        if (r && r.contrib > 0) {
          const add = r.contrib * (a.count ?? 1);
          track.power += add;
          text = fmt(STR.v2.fxPower, { v: add });
        }
      } else if (a.type === 'repeatTempered') {
        const v = runes.reduce((n, r) => n + ((r.card.tempered ?? 0) > 0 ? r.contrib : 0), 0) * (a.count ?? 1);
        if (v > 0) { track.power += v; text = fmt(STR.v2.fxPower, { v }); }
      } else if (a.type === 'repeatAll') {
        const v = Math.floor(runes.reduce((n, r) => n + r.contrib, 0) * (a.count ?? 1) + 1e-6);
        if (v !== 0) { track.power += v; text = fmt(STR.v2.fxPower, { v }).replace('+-', '-'); }
      } else if (a.type === 'repeatPrev' && !repeat) {
        const prev = ctx.spells[ref.slot - 1];
        if (prev && (prev.rarity === 'common' || prev.rarity === 'uncommon')) for (const r2 of refs) if (r2.slot === ref.slot - 1) run(r2, true);
      } else if (a.type === 'strongestTwice') {
        const v = Math.max(0, ...runes.map((r) => r.contrib)) * (a.count ?? 1);
        if (v > 0) { track.power += v; text = fmt(STR.v2.fxPower, { v }); }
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
  const mult = (pct: number, text: string, foe?: string): void => {
    const from = total;
    total = Math.floor((total * (100 + pct)) / 100);
    steps.push({ kind: 'mult', text, from, total, foe });
  };
  for (const f of fx) if (f.type === 'total') mult(f.value, fmt(STR.v2.multReaction, { v: f.value, name: f.reaction.name }));
  if (phase === 'atk') {
    if ((ctx.enemy.vuln ?? 0) > 0) {
      const v = VULN?.mult ?? 1.25;
      mult(Math.round((v - 1) * 100), fmt(STR.v2.multVuln, { v }));
    }
    if (ctx.nextAtk > 0) mult(ctx.nextAtk, fmt(STR.v2.multNext, { v: ctx.nextAtk }));
  }
  // Пассивки врага, которые режут итог фазы
  const foeCut = (name: string, pct: number): void => mult(-pct, fmt(STR.foe.cut, { name, v: pct }), name);
  const thin = phase === 'atk' ? ctx.foe.thinAtk : ctx.foe.thinDef;
  if (thin && physical <= thin.v.max) foeCut(thin.name, thin.v.pct);
  if (foe.damp) foeCut(foe.damp.name, foe.damp.v);
  if (foe.evade && ctx.turn % foe.evade.v === 0) foeCut(foe.evade.name, 100);
  if (foe.repeatAtk && reaction.kind !== 'none' && reaction.id === ctx.lastAtk.reaction) foeCut(foe.repeatAtk.name, foe.repeatAtk.v);
  for (const f of fx) f.n = fxAmount(f, phase, total, rules.healBonus?.value ?? 0, (ctx.foe.healMult?.v ?? 1) * rules.healTimes);

  return {
    phase, reaction, name: reaction.name, level, levelBonus, silenced: ctx.silenced,
    base: [base[0], base[1]], steps, track: { ...track }, raw, total, fx, runes, clearStored, physical, sameReaction,
    pairs: pairFx.length, elem,
  };
}
