import Phaser from 'phaser';
import { ELEMENTS, STR } from '../core/data';
import { game } from '../core/GameState';
import type { Card } from '../core/types';
import { miniCardView } from './views';
import { FS, H, W, button, panel, txt } from './widgets';
import { MINI_H, MINI_W } from '../visual/textures';
import { uiPalette } from '../visual/palette';
import { fullRect } from './viewport';

/** Оверлей выбора руны из колоды (для улучшения/удаления). Сетка мини-рун 40×52 в масштабе ×1 (чёткий текст). */
export function openDeckPicker(scene: Phaser.Scene, title: string, onPick: (card: Card) => void): void {
  const ui = uiPalette(game.darkness);
  const layer = scene.add.container(0, 0).setDepth(500);
  const close = () => layer.destroy();
  layer.add(fullRect(scene, 0x000000, 0.65).setInteractive()); // Р-9: затемнение до краёв экрана
  layer.add(panel(scene, W / 2, H / 2 + 8, 600, 360));
  layer.add(txt(scene, W / 2, 46, title, FS.title, ui.text).setWordWrapWidth(560));

  const order = ELEMENTS.map((e) => e.id);
  const cards = [...game.deck].sort((a, b) => order.indexOf(a.element) - order.indexOf(b.element) || a.power - b.power);
  const cols = cards.length > 52 ? 14 : cards.length > 40 ? 13 : 10;
  const rows = Math.ceil(cards.length / cols);
  const dx = Math.min(MINI_W + 4, Math.floor(568 / cols));
  const dy = Math.min(MINI_H + 4, Math.floor(272 / Math.max(1, rows)));
  cards.forEach((c, i) => {
    const v = miniCardView(scene, Math.round(W / 2 - ((cols - 1) * dx) / 2 + (i % cols) * dx), 92 + Math.floor(i / cols) * dy, c);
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
}
