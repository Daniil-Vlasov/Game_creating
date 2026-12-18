import { RARITIES, STR } from './data';
import { fmt } from './format';
import type { DiceOutcome, EventOption, EventOutcome } from './types';

/**
 * События с кубиком 1–6 (docs/design/minigames-v0.6.md, §1). Чистая логика без Phaser:
 * бросок, выбор исхода по грани, строки предпросмотра, общий розыгрыш опции события (для сцены и симулятора).
 */

type Rnd = () => number;

export const rollD6 = (rnd: Rnd): number => Math.min(6, 1 + Math.floor(rnd() * 6));

/** Исход опции для грани roll (диапазоны покрывают 1–6, проверка — в data.ts). */
export function pickDice(opt: EventOption, roll: number): DiceOutcome {
  const list = opt.dice ?? [];
  return list.find((d) => roll >= d.range[0] && roll <= d.range[1]) ?? list[list.length - 1];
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
  return parts.length ? parts.join(', ') : D.nothing;
}

/** Подпись диапазона: «1» или «2–4». */
export function rangeLabel(d: DiceOutcome): string {
  const D = STR.minigames.dice;
  const [a, b] = d.range;
  return a === b ? fmt(D.rangeOne, { a }) : fmt(D.range, { a, b });
}

/** Строки предпросмотра: «1: −14 HP», «2–4: +2 зол.», «5–6: +7 зол.». */
export function previewDice(opt: EventOption): string[] {
  return (opt.dice ?? []).map((d) => `${rangeLabel(d)}: ${describeOutcome(d.result)}`);
}

/** Результат розыгрыша опции события (без побочных эффектов: применяет GameState.applyOutcome). */
export interface OptionRoll {
  /** Грань кубика (только для опций с dice). */
  roll?: number;
  /** Индекс исхода в dice (для подсветки превью). */
  diceIndex?: number;
  result: EventOutcome;
  outcome: string;
}

/** Розыгрыш опции: кубик (dice), шанс (chance/fail) или гарантированный исход. Плату списывает вызывающий. */
export function rollOption(opt: EventOption, rnd: Rnd): OptionRoll {
  if (opt.dice && opt.dice.length) {
    const roll = rollD6(rnd);
    const d = pickDice(opt, roll);
    return { roll, diceIndex: opt.dice.indexOf(d), result: d.result, outcome: d.outcome };
  }
  const success = opt.chance === undefined || rnd() < opt.chance;
  return success
    ? { result: opt.result ?? {}, outcome: opt.outcome ?? '' }
    : { result: opt.fail ?? {}, outcome: opt.failOutcome ?? '' };
}
