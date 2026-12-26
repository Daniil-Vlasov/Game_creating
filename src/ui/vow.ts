import type Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { ELEMENTS, STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { touchRun } from '../core/save';
import type { Vow } from '../core/types';
import { openDialog } from './dialog';

const V = STR.vow;

/** Артефакт просит слово о стихии (Молчание о стихии): окно не закрыть, пока стихия не выбрана. */
export function askVow(scene: Phaser.Scene): Promise<void> {
  const s = game.vowEl ? undefined : game.spells.find((x) => x.vow === 'element' && !x.spoiled);
  if (!s) return Promise.resolve();
  return new Promise((ok) => openDialog(scene, {
    title: s.name, lines: [V.element, V.elementText], must: true, grid: true,
    buttons: ELEMENTS.map((e) => ({ label: e.name, fn: () => { game.vowEl = e.id; Sound.cast(1); touchRun(); ok(); } })),
  }));
}

/** Дело нарушит слово: сперва спросить. Слова нет - сразу делаем. */
export function guardVow(scene: Phaser.Scene, v: Vow, go: () => void): void {
  const s = game.spells.find((x) => x.vow === v && !x.spoiled);
  if (!s) return go();
  openDialog(scene, { title: V.sure, lines: [fmt(V.ask, { name: s.name })], buttons: [{ label: V.keep, good: true }, { label: V.do, danger: true, fn: go }] });
}
