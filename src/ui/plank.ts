import type Phaser from 'phaser';
import { Pix, canvasTexture } from '../visual/pixelArt';
import { lerpColor } from '../visual/palette';

/** Дощечка ночного меню: тёмное дерево с латунной кромкой; hot — главная кнопка с углями внутри. */
export function plankTexture(scene: Phaser.Scene, w: number, h: number, hot: boolean, tone?: number): string {
  const key = `plank-${w}x${h}-${hot ? 1 : 0}${tone ?? ''}`;
  if (scene.textures.exists(key)) return key;
  const aw = Math.round(w / 2), ah = Math.round(h / 2);
  canvasTexture(scene, key, aw, ah, (p) => {
    const [top, bot, rim] = tone !== undefined ? [lerpColor(tone, 0x3a2010, 0.35), lerpColor(tone, 0x140a08, 0.65), 0xffc860] : hot ? [0x9a4a1c, 0x5a2410, 0xffc860] : [0x3a2c34, 0x1e1722, 0x8a6a3a];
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
