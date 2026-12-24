import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import type { Decree } from '../core/war';
import { canvasTexture } from '../visual/pixelArt';
import { fixToScreen } from './itemWindow';
import { menuButton } from './menuButton';
import { INK } from './spread';
import { fullRect } from './viewport';
import { FS, W, txt } from './widgets';

/** Лист с доски указов: бумага на гвозде, крупно текст, внизу кто подписал. */
export function openDecree(scene: Phaser.Scene, d: Decree, onClose: () => void): void {
  const layer = scene.add.container(0, 0).setDepth(990), w = 340, h = 210, y = 176;
  const close = (): void => { if (!layer.active) return; Sound.click(); layer.destroy(); onClose(); };
  const dim = fullRect(scene, 0x000000, 0.6).setInteractive();
  dim.on('pointerup', close);
  const key = 'decree-paper';
  if (!scene.textures.exists(key)) {
    canvasTexture(scene, key, w / 2, h / 2, (p) => {
      for (let b = 0; b < p.h; b++) for (let a = 0; a < p.w; a++) {
        const n = Math.sin(a * 0.35 + b * 0.11) + Math.sin(b * 0.5 - a * 0.07), e = Math.min(a - (b * 7 % 3), p.w - 1 - a - (b * 5 % 3), b - (a * 3 % 2), p.h - 1 - b - (a * 7 % 4 === 0 ? 2 : 0));
        if (e < 0) continue;
        p.px(a, b, e < 2 ? 0x9a7a4a : e < 6 && (a + b) % 2 ? 0xcbb382 : n > 1.5 ? 0xe6d8b0 : 0xdccb9c);
      }
      p.circle(p.w / 2, 5, 2, 0x3a3a44); p.px(p.w / 2 - 1, 4, 0xa8a8b8);
      p.circle(p.w - 22, p.h - 20, 8, 0x9a2424); p.circle(p.w - 23, p.h - 21, 5, 0xb83a34); p.rect(p.w - 24, p.h - 25, 2, 8, 0x7a1818);
    });
  }
  const text = txt(scene, W / 2, y - 6, d.text, FS.title, INK.main).setWordWrapWidth(w - 50).setAlign('center');
  layer.add([dim, scene.add.image(W / 2, y, key).setScale(2), txt(scene, W / 2, y - 76, d.head, FS.title, INK.red), text, txt(scene, W / 2 - 14, y + 78, d.sign, FS.body, INK.dim), menuButton(scene, W / 2, y + h / 2 + 32, 140, 32, STR.itemClose, close)]);
  fixToScreen(layer);
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 140 });
}
