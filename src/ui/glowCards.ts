import Phaser from 'phaser';
import { STR } from '../core/data';
import type { GlowId } from '../core/types';
import { lerpColor } from '../visual/palette';
import { canvasTexture, Pix } from '../visual/pixelArt';
import { CARD_H, CARD_W } from '../visual/textures';
import { FS, txt } from './widgets';

/** Руны Света и Тьмы (0.15.16): стоят справа от руки, места в ней не занимают. Одинаковые лежат стопкой с числом. */
export interface GlowView extends Phaser.GameObjects.Container { id: GlowId; glow: Phaser.GameObjects.Image; many: Phaser.GameObjects.Text }

/** Картинка руны: затмение в черной дымке или золотой цветок света. */
export function glowTexture(scene: Phaser.Scene, id: GlowId): string {
  const key = `card-glow-${id}`, W = CARD_W, H = CARD_H, cx = (W - 1) / 2, cy = H / 2 - 5;
  if (!scene.textures.exists(key)) canvasTexture(scene, key, W, H, (p) => {
    const dark = id === 'dark', rim = dark ? [0x2a1c58, 0x7a5cc8, 0xc4b0ff] : [0x8a5410, 0xf0b840, 0xfff2b8], deep = dark ? 0x07050f : 0x6a3c10, near = dark ? 0x2c1c56 : 0xe8a030;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const e = Math.min(x, y, W - 1 - x, H - 1 - y), corner = Math.min(x, W - 1 - x) + Math.min(y, H - 1 - y);
      if (corner < 3) continue;
      if (e === 0 || corner === 3) { p.px(x, y, rim[0]); continue; }
      if (e === 1 || corner === 4) { p.px(x, y, x + y < (W + H) / 2 ? rim[2] : rim[1]); continue; }
      if (e === 2) { p.px(x, y, rim[0]); continue; }
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx), q = (Pix.bayer(x, y) - 0.5) * 0.16;
      let k = Math.max(0, 1 - d / 30) + q, c: number;
      if (dark) {
        const wisp = 12 + Math.sin(a * 5 + 0.8) * 2.4 + Math.sin(a * 9) * 1.2;
        c = d < 9.2 ? 0x040308 : d < 10.6 ? 0xf0e4ff : d < wisp ? lerpColor(0xa888f0, 0x4a3490, (d - 10.6) / 4 + q) : lerpColor(deep, near, Math.max(0, Math.min(1, k * 1.5)));
      } else {
        const petal = 9.5 + Math.abs(Math.cos(a * 4)) ** 0.7 * 6.5;
        k = Math.max(0, Math.min(1, k * 1.5));
        c = d < 3.4 ? 0xffffff : d < 5 ? 0xffc850 : d < petal ? lerpColor(0xffffe8, 0xffd060, Math.max(0, Math.min(1, (d - 5) / 9 + q))) : d < petal + 1 ? 0xc87820 : lerpColor(deep, near, k);
      }
      p.px(x, y, c);
    }
  });
  return key;
}

export function glowView(scene: Phaser.Scene, x: number, y: number, id: GlowId, n: number): GlowView {
  const c = scene.add.container(x, y) as GlowView;
  c.id = id;
  c.glow = scene.add.image(0, 0, 'card-glow').setVisible(false);
  c.many = txt(scene, CARD_W / 2 - 8, -CARD_H / 2 + 10, n > 1 ? String(n) : '', FS.title, '#ffffff').setStroke('#000000', 3);
  c.add([c.glow, scene.add.image(0, 0, glowTexture(scene, id)), txt(scene, 0, CARD_H / 2 - 10, STR.glow.name[id], FS.body, id === 'dark' ? '#dccfff' : '#fff6d0').setStroke(id === 'dark' ? '#0a0616' : '#5a3208', 2), c.many]);
  c.setSize(CARD_W, CARD_H);
  return c;
}

const PAD = 20;
/** Черный туман или золотой свет: кольцо вокруг руны, сама руна видна. */
function auraTexture(scene: Phaser.Scene, id: GlowId): string {
  const key = `glow-ring-${id}`, W = CARD_W + PAD * 2, H = CARD_H + PAD * 2, dark = id === 'dark';
  if (!scene.textures.exists(key)) canvasTexture(scene, key, W, H, (p) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = Math.max(PAD - x, 0, x - (W - 1 - PAD)), dy = Math.max(PAD - y, 0, y - (H - 1 - PAD)), out = Math.hypot(dx, dy), inn = out ? 0 : Math.min(x - PAD, y - PAD, W - 1 - PAD - x, H - 1 - PAD - y) + 1;
      const a = Math.atan2(y - H / 2, x - W / 2), curl = dark ? 13 + Math.sin(a * 7) * 4 + Math.sin(a * 11 + 1.7) * 2.5 : 15;
      const k = inn ? Math.max(0, 1 - inn / 7) * 0.7 : Math.max(0, 1 - out / curl) ** (dark ? 0.65 : 1.5);
      if (k > 0.03) p.px(x, y, dark ? lerpColor(0x5a3ca8, 0x05030c, Math.min(1, k * 1.7)) : lerpColor(0xffb030, 0xfff0b0, k), k * (dark ? 0.95 : 0.8));
    }
  });
  return key;
}
/** Дымка Тьмы или теплый свет вокруг руны; лежит поверх нее, иначе ее закрыли бы соседние. */
export function glowAura(scene: Phaser.Scene, id: GlowId): Phaser.GameObjects.Image {
  const im = scene.add.image(0, 0, auraTexture(scene, id)).setAlpha(0.8);
  scene.tweens.add({ targets: im, scaleX: 1.07, scaleY: 1.05, alpha: 1, duration: 850, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  return im;
}
