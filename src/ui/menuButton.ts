import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { plankTexture } from './plank';
import { FS, txt } from './widgets';

/** Кнопка ночного меню: дощечка ×2; закрытый пункт — тусклый, с замком (касание всё равно отвечает). */
export function menuButton(scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, onClick: () => void, o: { hot?: boolean; locked?: boolean } = {}): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  const bg = scene.add.image(0, 0, plankTexture(scene, w, h, !!o.hot)).setScale(2).setAlpha(o.locked ? 0.72 : 0.94);
  const t = txt(scene, o.locked ? 8 : 0, 0, label, h >= 34 ? FS.title : FS.body, o.locked ? '#9a90a4' : o.hot ? '#fff2cc' : '#f0dcb4');
  const room = w - (o.locked ? 30 : 14);
  if (t.width > room) t.setScale(room / t.width);
  c.add([bg, t]);
  if (o.locked) c.add(scene.add.image(Math.round(-t.displayWidth / 2) - 2, -1, 'icon-lock').setScale(1.5).setAlpha(0.85));
  c.setSize(w, h).setInteractive({ useHandCursor: true });
  let down = false;
  const up = (): void => { down = false; bg.setY(0).clearTint(); t.setY(0); };
  c.on('pointerdown', () => { down = true; bg.setY(2).setTint(0xd0c0c0); t.setY(2); });
  c.on('pointerout', up);
  c.on('pointerup', () => { const hit = down; up(); if (hit) { Sound.unlock(); Sound.click(); onClick(); } });
  return c;
}
