import { RARITIES, STR } from './data';
import { fmt } from './format';
import type { EventOption, EventOutcome, FogOutcome } from './types';

/**
 * События «Туман» (v0.9, docs/design/events-fog-v0.9.md). Чистая логика без Phaser: выбор исхода по весам,
 * бросок чисел из диапазонов, текст исхода с подстановками, ожидание для симулятора.
 * Исход выбирают веса, грань показывает, насколько он хорош: 1 - худшее, 6 - лучшее (faceOf); одно число одного варианта всегда значит один и тот же исход.
 */

type Rnd = () => number;

/** Насколько исход хорош: урон внизу, артефакты и мастерство наверху. */
const RARE: Record<string, number> = { cursed: 18, common: 20, uncommon: 34, rare: 60 };
function worth(o: FogOutcome): number {
  const mid = (r?: [number, number]): number => (r ? (r[0] + r[1]) / 2 : 0);
  return mid(o.hp) + mid(o.gold) * 3 + (mid(o.upgradeRandom) + mid(o.swap)) * 5 + (o.spell ? RARE[o.spell] ?? 40 : 0) + (o.mastery ?? 0) * 40 + (o.curio ? 36 : 0) - (o.lose ? 100 : 0);
}
/** Грани исходов: худшему достаются малые числа, лучшему большие, каждому хотя бы одна, доля граней - по весу. */
export function facesOf(list: readonly FogOutcome[]): Map<FogOutcome, [number, number]> {
  const order = [...list].sort((a, b) => worth(a) - worth(b)), total = order.reduce((a, o) => a + Math.max(0, o.weight), 0), out = new Map<FogOutcome, [number, number]>();
  let from = 1, sum = 0;
  order.forEach((o, i) => { sum += Math.max(0, o.weight); const to = i === order.length - 1 ? 6 : Math.min(6 - (order.length - 1 - i), Math.max(from, Math.round((sum / total) * 6))); out.set(o, [from, to]); from = to + 1; });
  return out;
}

/** Целое в [a, b] включительно (равномерно). */
const rollRange = ([a, b]: [number, number], rnd: Rnd): number => {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return Math.min(hi, lo + Math.floor(rnd() * (hi - lo + 1)));
};

/** Исход по весам (целые, сумма любая). */
export function pickOutcome(list: FogOutcome[], rnd: Rnd): FogOutcome {
  const total = list.reduce((a, o) => a + Math.max(0, o.weight), 0);
  let r = rnd() * total;
  for (const o of list) {
    r -= Math.max(0, o.weight);
    if (r < 0) return o;
  }
  return list[list.length - 1];
}

/** Числа исхода: каждый диапазон бросается заново. */
export function rollFog(o: FogOutcome, rnd: Rnd): EventOutcome {
  const r: EventOutcome = {};
  if (o.hp) r.hp = rollRange(o.hp, rnd);
  if (o.gold) r.gold = rollRange(o.gold, rnd);
  if (o.upgradeRandom) r.upgradeRandom = rollRange(o.upgradeRandom, rnd);
  if (o.spell) r.spell = o.spell;
  if (o.mastery) r.mastery = o.mastery;
  if (o.swap) r.swap = rollRange(o.swap, rnd);
  if (o.curio) r.curio = o.curio;
  if (o.lose) r.lose = true;
  return r;
}

/** Текст исхода: {hp} {gold} {rune} — модуль числа (знак несёт сам текст: «−{hp} HP»). */
export function fillOutcome(text: string, r: EventOutcome): string {
  return fmt(text, { hp: Math.abs(r.hp ?? 0), gold: Math.abs(r.gold ?? 0), rune: Math.abs(r.upgradeRandom ?? 0) });
}

const signed = (v: number): string => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');

/** Короткое описание исхода: «+2 зол., −4 HP» (пусто — minigames.dice.nothing). */
export function describeOutcome(o: EventOutcome): string {
  const D = STR.minigames.dice;
  const parts: string[] = [];
  if (o.gold) parts.push(fmt(D.fxGold, { v: signed(o.gold) }));
  if (o.hp) parts.push(fmt(D.fxHp, { v: signed(o.hp) }));
  const rune = (o.upgradeRandom ?? 0) + (o.swap ?? 0);
  if (rune) parts.push(fmt(D.fxPower, { v: signed(rune) }));
  if (o.mastery) parts.push(fmt(D.fxMastery, { v: signed(o.mastery) }));
  if (o.spell) parts.push(fmt(D.fxSpell, { r: (RARITIES[o.spell]?.name ?? o.spell).toLowerCase() }));
  if (o.curio) parts.push(D.fxCurio);
  return parts.length ? parts.join(', ') : D.nothing;
}

/** Результат розыгрыша опции события (без побочных эффектов: применяет GameState.applyOutcome). */
export interface OptionRoll {
  /** Грань кубика (только для опций с dice: true) — чем больше, тем лучше исход (facesOf). */
  roll?: number;
  result: EventOutcome;
  /** Текст исхода с подстановками выпавших чисел. */
  outcome: string;
  /** Текст исхода без подстановок (сцена подставляет фактические числа, если их срезали пределы: HP ≥ 1, золото ≥ 0, Сила ≥ 1). */
  template: string;
}

/** Розыгрыш опции: исход по весам + числа из диапазонов (+ грань для анимации). Плату списывает вызывающий. */
export function rollOption(opt: EventOption, rnd: Rnd): OptionRoll {
  if (opt.outcomes && opt.outcomes.length) {
    const o = pickOutcome(opt.outcomes, rnd);
    const result = rollFog(o, rnd);
    const roll = opt.dice ? rollRange(facesOf(opt.outcomes).get(o)!, rnd) : undefined;
    return { roll, result, outcome: fillOutcome(o.outcome, result), template: o.outcome };
  }
  const text = opt.outcome ?? '';
  return { result: opt.result ?? {}, outcome: text, template: text };
}

/**
 * Ожидание опции для симулятора: исходы с вероятностями (по весам), числа — середины диапазонов (дробные).
 * Опция без outcomes — один исход result с вероятностью 1.
 */
export function optionExpectations(opt: EventOption): { p: number; result: EventOutcome }[] {
  if (!opt.outcomes || !opt.outcomes.length) return [{ p: 1, result: opt.result ?? {} }];
  const total = opt.outcomes.reduce((a, o) => a + Math.max(0, o.weight), 0) || 1;
  const mid = (r?: [number, number]): number | undefined => (r ? (r[0] + r[1]) / 2 : undefined);
  return opt.outcomes.map((o) => ({
    p: Math.max(0, o.weight) / total,
    result: { hp: mid(o.hp), gold: mid(o.gold), upgradeRandom: mid(o.upgradeRandom), spell: o.spell, mastery: o.mastery, swap: mid(o.swap), curio: o.curio, lose: o.lose },
  }));
}
