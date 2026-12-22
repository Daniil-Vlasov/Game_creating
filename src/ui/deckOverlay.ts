import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { ELEMENTS, STR, elementById } from '../core/data';
import { deckRows, type DeckStack } from '../core/deck';
import { fmt, pluralRu } from '../core/format';
import { game } from '../core/GameState';
import { runeCost } from '../core/scoring';
import type { Card } from '../core/types';
import { uiPalette } from '../visual/palette';
import { MINI_H, MINI_W } from '../visual/textures';
import { openBag, type BagHandle } from './bagOverlay';
import { fixToScreen } from './itemWindow';
import { fullRect } from './viewport';
import { miniCardView } from './views';
import { FS, H, W, button, panel, txt } from './widgets';

/**
 * «Моя колода» (v0.10.1): все руны забега, ряд на стихию, по возрастанию Силы; одинаковые — стопкой «×N».
 * Касание руны — строка о ней внизу окна. Только просмотр: колода здесь не меняется.
 * Закрыть — кнопка, касание по фону или повторное касание значка колоды.
 */

/** Глубина — как у сумки: ниже верхней полосы (900), выше мира прогулки и развилки (500). */
const DEPTH = 800;
const WIN_W = 604;
const WIN_H = 360;
const WIN_Y = H / 2 + 8;
/** Ряд рун: левый край, ширина, верхний центр и шаг рядов. */
const ROW_X = 124;
const ROW_W = 480;
const ROW_Y = 100;
const ROW_DY = 57;

/** «Глаз» в паке: свои руны, оттуда же — артефакты и обратно. Только посмотреть. */
export function openLook(scene: Phaser.Scene): void {
  openDeck(scene, { label: STR.look.artifacts, fn: () => openBag(scene, { look: { label: STR.look.runes, fn: () => openLook(scene) } }) });
}

export function openDeck(scene: Phaser.Scene, side?: { label: string; fn: () => void }): BagHandle {
  const ui = uiPalette(game.darkness);
  const layer = scene.add.container(0, 0).setDepth(DEPTH);
  let isOpen = true;
  const close = (): void => {
    if (!isOpen) return;
    isOpen = false;
    layer.destroy();
  };
  const dim = fullRect(scene, 0x000000, 0.6).setInteractive();
  let armed = false;
  dim.on('pointerdown', () => (armed = true));
  dim.on('pointerup', () => {
    if (!armed) return;
    armed = false;
    Sound.click();
    close();
  });
  layer.add(dim);
  layer.add(panel(scene, W / 2, WIN_Y, WIN_W, WIN_H).setInteractive()); // касание по окну его не закрывает
  const n = game.deck.length;
  layer.add(txt(scene, W / 2, 50, `${STR.deckView.title} · ${n} ${pluralRu(n, STR.deckView.runes)}`, FS.title, ui.text));
  const info = txt(scene, W / 2, 330, STR.deckView.hint, FS.body, ui.textDim);
  const pick = scene.add.rectangle(0, 0, MINI_W + 2, MINI_H + 2).setStrokeStyle(3, ui.style === 'light' ? 0xc0301a : 0xffd860).setVisible(false);

  deckRows(game.deck, ELEMENTS.map((e) => e.id)).forEach((row, r) => {
    const y = ROW_Y + r * ROW_DY;
    const el = elementById(row.element);
    layer.add(scene.add.image(56, y - 10, `icon-${el.icon}`).setScale(2));
    layer.add(txt(scene, 72, y - 10, el.name, FS.body, ui.text, [0, 0.5]));
    layer.add(txt(scene, 72, y + 8, String(row.count), FS.body, ui.textDim, [0, 0.5]));
    // руны не помещаются в ряд — ложатся внахлёст; число Силы закрытой руны остаётся видно до ~20 разных рун
    const step = Math.min(MINI_W + 6, (ROW_W - MINI_W) / Math.max(1, row.stacks.length - 1));
    row.stacks.forEach((s, i) => {
      const v = miniCardView(scene, Math.round(ROW_X + MINI_W / 2 + i * step), y, s.card);
      if (s.n > 1) v.add(txt(scene, -MINI_W / 2 + 3, MINI_H / 2 - 8, fmt(STR.deckView.stack, { n: s.n }), FS.body, '#ffe9a0', [0, 0.5]).setStroke('#0a0610', 3));
      v.setInteractive({ useHandCursor: true });
      let down = false;
      v.on('pointerdown', () => (down = true));
      v.on('pointerout', () => (down = false));
      v.on('pointerup', () => {
        if (!down) return;
        down = false;
        Sound.click();
        pick.setPosition(v.x, v.y).setVisible(true);
        info.setText(runeLine(s)).setColor(ui.text);
      });
      layer.add(v);
    });
  });
  if (side) layer.add(button(scene, W / 2 + 160, 362, 140, 28, side.label, () => { close(); side.fn(); }));
  layer.add([pick, info, button(scene, W / 2, 362, 150, 28, STR.deckView.close, close)]);
  fixToScreen(layer);
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 140 });
  return { close, get open() { return isOpen; } };
}

/** «Огонь · Сила 12 · цена 2 эн. · редкая · закалена 2 раза · таких 3». */
function runeLine(s: DeckStack): string {
  const c: Card = s.card;
  const parts = [elementById(c.element).name, fmt(STR.deckView.power, { v: c.power }), fmt(STR.deckView.cost, { v: runeCost(c) })];
  if (c.rarity && c.rarity !== 'common') parts.push(STR.deckView.rarity[c.rarity]);
  const t = c.tempered ?? 0;
  if (t > 0) parts.push(fmt(STR.deckView.tempered, { n: t, w: pluralRu(t, STR.deckView.times) }));
  if (s.n > 1) parts.push(fmt(STR.deckView.same, { n: s.n }));
  return parts.join(' · ');
}
