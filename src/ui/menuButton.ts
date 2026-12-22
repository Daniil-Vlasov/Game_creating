import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { Pix, canvasTexture } from '../visual/pixelArt';
import { lerpColor } from '../visual/palette';
import { FS, txt } from './widgets';

/** Дощечка ночного меню: тёмное дерево с латунной кромкой; hot — главная кнопка с углями внутри. */
function plankTexture(scene: Phaser.Scene, w: number, h: number, hot: boolean): string {
  const key = `plank-${w}x${h}-${hot ? 1 : 0}`;
  if (scene.textures.exists(key)) return key;
  const aw = Math.round(w / 2), ah = Math.round(h / 2);
  canvasTexture(scene, key, aw, ah, (p) => {
    const [top, bot, rim] = hot ? [0x9a4a1c, 0x5a2410, 0xffc860] : [0x3a2c34, 0x1e1722, 0x8a6a3a];
    for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) {
      const edge = Math.min(x, y, aw - 1 - x, ah - 1 - y);
      if ((x === 0 || x === aw - 1) && (y === 0 || y === ah - 1)) continue;
      if (edge === 0) { p.px(x, y, 0x0c0810); continue; }
      if (edge === 1) { p.px(x, y, y === 1 || x === 1 ? rim : lerpColor(rim, 0x1a0c08, 0.55)); continue; }
      const t = y / ah + (Pix.bayer(x, y) - 0.5) * 0.35;
      const grain = (x * 3 + y * 17 + ((x * x) >> 5)) % 23 < 2 ? 0.16 : 0;
      p.px(x, y, lerpColor(lerpColor(top, bot, Math.max(0, Math.min(1, t))), 0x000000, grain));
    }
    for (const [x, y] of [[3, 3], [aw - 4, 3], [3, ah - 4], [aw - 4, ah - 4]]) p.px(x, y, rim);
  });
  return key;
}

/** Кнопка ночного меню: дощечка ×2; закрытый пункт — тусклый, с замком (касание всё равно отвечает). */
export function menuButton(scene: Phaser.Scene, x: number, y: number, w: number, h: number, label: string, onClick: () => void, o: { hot?: boolean; locked?: boolean } = {}): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  const bg = scene.add.image(0, 0, plankTexture(scene, w, h, !!o.hot)).setScale(2).setAlpha(o.locked ? 0.72 : 0.94);
  const t = txt(scene, o.locked ? 8 : 0, 0, label, h >= 34 ? FS.title : FS.body, o.locked ? '#9a90a4' : o.hot ? '#fff2cc' : '#f0dcb4');
  c.add([bg, t]);
  if (o.locked) c.add(scene.add.image(Math.round(-t.width / 2) - 2, -1, 'icon-lock').setScale(1.5).setAlpha(0.85));
  c.setSize(w, h).setInteractive({ useHandCursor: true });
  let down = false;
  const up = (): void => { down = false; bg.setY(0).clearTint(); t.setY(0); };
  c.on('pointerdown', () => { down = true; bg.setY(2).setTint(0xd0c0c0); t.setY(2); });
  c.on('pointerout', up);
  c.on('pointerup', () => { const hit = down; up(); if (hit) { Sound.unlock(); Sound.click(); onClick(); } });
  return c;
}
