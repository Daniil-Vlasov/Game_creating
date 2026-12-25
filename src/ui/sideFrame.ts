import Phaser from 'phaser';
import { ELEMENTS, STR } from '../core/data';
import { Sound } from '../audio/SoundEngine';
import { FS, txt } from './widgets';

/** Темно-синяя рамка вещей по бокам стола: диковинки слева, раскладка руки справа (владелец, 0.13.34). */
export function sideFrame(scene: Phaser.Scene, w: number, h: number, full = true): Phaser.GameObjects.GameObject[] {
  const l = -w / 2, t = -h / 2;
  const back = scene.add.rectangle(0, 0, w, h, full ? 0x121a2e : 0x0c1120, full ? 0.96 : 0.7);
  const rim = scene.add.rectangle(0, 0, w - 2, h - 2).setStrokeStyle(2, full ? 0x34558f : 0x24365c);
  const lines = scene.add.rectangle(0, 0, w - 7, h - 7).setStrokeStyle(1, 0x070b16, 0.9);
  const pins = [[l + 2, t + 2], [-l - 2, t + 2], [l + 2, -t - 2], [-l - 2, -t - 2]].map(([x, y]) => scene.add.rectangle(x, y, 4, 4, full ? 0x7ea6e4 : 0x3c5684));
  return [back, rim, lines, ...pins];
}

/** Крупная кнопка раскладки руки: рисунок и подпись. */
export function sortPlate(scene: Phaser.Scene, w: number, h: number, by: 'power' | 'element', onTap: () => void): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0, sideFrame(scene, w, h)).setDepth(30);
  const label = txt(scene, 0, h / 2 - 7, STR.v2.sorted[by].replace(' ', w < 76 && by === 'element' ? '\n' : ' '), FS.body, '#e6eefc').setOrigin(0.5, 1).setStroke('#070b16', 2).setLineSpacing(-5);
  c.add(label);
  const mid = (-h / 2 + 5 + h / 2 - 7 - label.height) / 2;
  if (by === 'power') [18, 14, 9, 5].forEach((n, i) => c.add(scene.add.rectangle(-15 + i * 8, mid + 9, 6, n, [0xffd070, 0xe8b050, 0xc08a3c, 0x8a6430][i]).setOrigin(0, 1)));
  else ELEMENTS.forEach((e, i) => c.add(scene.add.rectangle(-15 + i * 10, mid, 8, 14, Phaser.Display.Color.HexStringToColor(e.color).color).setStrokeStyle(1, 0x070b16)));
  c.setSize(w, h).setInteractive({ useHandCursor: true });
  let down = false;
  const up = (): void => { down = false; c.setScale(1); };
  c.on('pointerdown', () => { down = true; c.setScale(0.95); });
  c.on('pointerout', up);
  c.on('pointerup', () => { if (!down) return; up(); Sound.click(); onTap(); });
  return c;
}
