import { RARITIES, STR } from './data';
import { fmt } from './format';
import type { EventOption, EventOutcome, FogOutcome } from './types';

/**
 * События «Туман» (v0.9, docs/design/events-fog-v0.9.md). Чистая логика без Phaser: выбор исхода по весам,
 * бросок чисел из диапазонов, текст исхода с подстановками, ожидание для симулятора.
 * Кубик — только анимация: грань (rollD6) бросается отдельно и с исходом не связана.
 */

type Rnd = () => number;

export const rollD6 = (rnd: Rnd): number => Math.min(6, 1 + Math.floor(rnd() * 6));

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
  if (o.upgradeRandom) parts.push(fmt(D.fxPower, { v: signed(o.upgradeRandom) }));
  if (o.mastery) parts.push(fmt(D.fxMastery, { v: signed(o.mastery) }));
  if (o.spell) parts.push(fmt(D.fxSpell, { r: (RARITIES[o.spell]?.name ?? o.spell).toLowerCase() }));
  if (o.curio) parts.push(D.fxCurio);
  return parts.length ? parts.join(', ') : D.nothing;
}

/** Результат розыгрыша опции события (без побочных эффектов: применяет GameState.applyOutcome). */
export interface OptionRoll {
  /** Грань кубика (только для опций с dice: true) — случайная, с исходом не связана. */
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
    const roll = opt.dice ? rollD6(rnd) : undefined;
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
