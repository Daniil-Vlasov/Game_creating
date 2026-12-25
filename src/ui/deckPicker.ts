import Phaser from 'phaser';
import { ELEMENTS, ROUTE_CFG, RULES, STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { Card } from '../core/types';
import { miniCardView } from './views';
import { FS, H, W, button, panel, txt } from './widgets';
import { MINI_H, MINI_W } from '../visual/textures';
import { uiPalette } from '../visual/palette';
import { fixToScreen } from './itemWindow';
import { fullRect } from './viewport';

/**
 * Оверлей выбора руны из колоды (для улучшения/удаления). Сетка мини-рун 40×52 в масштабе ×1 (чёткий текст).
 * skipCapped — руны, которые больше не закалить (предел Силы или насечек), затемнены, подписаны «Предел» и не выбираются (улучшение сгорело бы впустую).
 */
export function openDeckPicker(scene: Phaser.Scene, title: string, onPick: (card: Card) => void, opts: { skipCapped?: boolean; exclude?: number } = {}): void {
  const ui = uiPalette(game.darkness);
  const layer = scene.add.container(0, 0).setDepth(940);
  const close = () => layer.destroy();
  layer.add(fullRect(scene, 0x000000, 0.65).setInteractive()); // Р-9: затемнение до краёв экрана
  layer.add(panel(scene, W / 2, H / 2 + 8, 600, 360));
  layer.add(txt(scene, W / 2, 46, title, FS.title, ui.text).setWordWrapWidth(560));

  if (opts.skipCapped && game.deck.some((c) => !game.temperable(c))) {
    layer.add(txt(scene, W / 2, 338, fmt(STR.runeCapHint, { max: RULES.maxRunePower, n: ROUTE_CFG.campfire.temperMax }), FS.body, ui.textDim));
  }
  const order = ELEMENTS.map((e) => e.id);
  const cards = [...game.deck].sort((a, b) => order.indexOf(a.element) - order.indexOf(b.element) || a.power - b.power);
  const cols = cards.length > 52 ? 14 : cards.length > 40 ? 13 : 10;
  const rows = Math.ceil(cards.length / cols);
  const dx = Math.min(MINI_W + 4, Math.floor(568 / cols));
  const dy = Math.min(MINI_H + 4, Math.floor(272 / Math.max(1, rows)));
  cards.forEach((c, i) => {
    const v = miniCardView(scene, Math.round(W / 2 - ((cols - 1) * dx) / 2 + (i % cols) * dx), 92 + Math.floor(i / cols) * dy, c);
    const taken = c.uid === opts.exclude;
    if (taken || (opts.skipCapped && !game.temperable(c))) {
      v.add(scene.add.rectangle(0, 0, MINI_W, MINI_H, 0x0a0610, 0.62));
      v.add(txt(scene, 0, MINI_H / 2 - 9, taken ? STR.forge.taken : STR.runeCapped, FS.body, '#f0e4cc').setStroke('#0a0610', 2));
      layer.add(v);
      return;
    }
    v.setInteractive({ useHandCursor: true });
    let armed = false;
    v.on('pointerdown', () => (armed = true));
    v.on('pointerout', () => (armed = false));
    v.on('pointerup', () => {
      if (!armed) return;
      close();
      onPick(c);
    });
    layer.add(v);
  });
  layer.add(button(scene, W / 2, 362, 150, 28, STR.cancel, close));
  fixToScreen(layer); // на тропе камера прокручена
}
