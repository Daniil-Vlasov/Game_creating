import Phaser from 'phaser';
import { ELEMENTS, STR } from '../core/data';
import { Sound } from '../audio/SoundEngine';
import { Pix, canvasTexture } from '../visual/pixelArt';
import { shade } from '../visual/palette';
import { FS, txt } from './widgets';

/** Темно-синяя рамка диковинок слева от стола (владелец, 0.13.34). */
export function sideFrame(scene: Phaser.Scene, w: number, h: number, full = true): Phaser.GameObjects.GameObject[] {
  const l = -w / 2, t = -h / 2;
  const back = scene.add.rectangle(0, 0, w, h, full ? 0x121a2e : 0x0c1120, full ? 0.96 : 0.7);
  const rim = scene.add.rectangle(0, 0, w - 2, h - 2).setStrokeStyle(2, full ? 0x34558f : 0x24365c);
  const lines = scene.add.rectangle(0, 0, w - 7, h - 7).setStrokeStyle(1, 0x070b16, 0.9);
  const pins = [[l + 2, t + 2], [-l - 2, t + 2], [l + 2, -t - 2], [-l - 2, -t - 2]].map(([x, y]) => scene.add.rectangle(x, y, 4, 4, full ? 0x7ea6e4 : 0x3c5684));
  return [back, rim, lines, ...pins];
}

/** Дощечка раскладки: то же дерево, что у стола, латунная кромка, утопленное окошко под рисунок. */
function sortTexture(scene: Phaser.Scene, w: number, h: number, by: 'power' | 'element', well: number): string {
  const key = `sort-${by}-${w}x${h}-${well}`;
  if (scene.textures.exists(key)) return key;
  canvasTexture(scene, key, w, h + 3, (p) => {
    p.rect(1, 4, w - 2, h - 1, 0x000000, 0.45);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = Math.min(x, w - 1 - x), dy = Math.min(y, h - 1 - y), edge = Math.min(dx, dy);
      if (dx + dy < 2) continue;
      if (edge === 0 || dx + dy === 2) { p.px(x, y, 0x120a0c); continue; }
      const lit = y < h / 2 ? 0.1 : -0.12;
      if (edge === 1) { p.px(x, y, shade(0x8a6434, y === 1 ? 0.35 : y === h - 2 ? -0.45 : lit)); continue; }
      if (edge === 2) { p.px(x, y, 0x20120f); continue; }
      const grain = Math.sin(y * 1.7 + Math.sin(x * 0.11 + y * 0.6) * 1.6) > 0.72 ? -0.2 : 0;
      p.px(x, y, shade(0x56332a, 0.14 - (y / h) * 0.34 + (Pix.bayer(x, y) - 0.5) * 0.1 + grain));
    }
    p.rect(3, 3, w - 6, 1, shade(0x56332a, 0.4));
    for (const [x, y] of [[5, 5], [w - 7, 5]]) { p.rect(x, y, 2, 2, 0xc09048); p.px(x, y, 0xffe0a0); p.px(x + 1, y + 1, 0x6a4420); }
    // окошко: темный камень рун
    const ww = Math.min(w - 16, 58), x0 = Math.round((w - ww) / 2), y0 = 6;
    p.rect(x0, y0, ww, well, 0x140c10); p.rect(x0 + 1, y0 + 1, ww - 2, well - 2, 0x261c24); p.rect(x0 + 1, y0 + well - 2, ww - 2, 1, 0x44323a); p.rect(x0 + 1, y0 + 1, ww - 2, 1, 0x1a1218);
    if (by !== 'power') return;
    // четыре руны по росту: каменные плашки с гнездом, первая горячее других
    const n = 4, step = 11, left = Math.round(w / 2 - (n * step - 2) / 2);
    [well - 5, well - 8, well - 11, well - 14].forEach((hh, i) => {
      const x = left + i * step, y = y0 + well - 2 - hh, metal = [0xe0a848, 0xb8843c, 0x8c6638, 0x6c5440][i];
      p.rect(x, y, 9, hh, 0x0c0709); p.rect(x + 1, y + 1, 7, hh - 2, shade(metal, -0.1)); p.rect(x + 1, y + 1, 7, 1, shade(metal, 0.4)); p.rect(x + 1, y + 1, 1, hh - 2, shade(metal, 0.2)); p.rect(x + 7, y + 2, 1, hh - 3, shade(metal, -0.4));
      p.rect(x + 2, y + 3, 5, Math.max(1, hh - 5), 0x2a1a18);
      if (hh > 8) { const c = Math.round(y + hh / 2); p.rect(x + 4, c - 1, 1, 3, shade(metal, 0.5)); p.rect(x + 3, c, 3, 1, shade(metal, 0.5)); }
    });
  });
  return key;
}

/** Крупная кнопка раскладки руки: дощечка в цвет стола, рисунок и подпись. */
export function sortPlate(scene: Phaser.Scene, w: number, h: number, by: 'power' | 'element', onTap: () => void): Phaser.GameObjects.Container {
  const c = scene.add.container(0, 0).setDepth(30), face = scene.add.container(0, 0);
  w = Math.round(w / 2) * 2;
  const label = txt(scene, 0, h / 2 - 5, STR.v2.sorted[by].replace(' ', w < 76 && by === 'element' ? '\n' : ' '), FS.body, '#f6e4c0').setOrigin(0.5, 1).setStroke('#1a0c0a', 2).setLineSpacing(-6);
  const well = Math.max(15, Math.min(24, Math.floor(h - label.height - 9)));
  const bg = scene.add.image(0, 1.5, sortTexture(scene, w, h, by, well));
  face.add([bg, label]);
  if (by === 'element') ELEMENTS.forEach((e, i) => face.add(scene.add.image((i - 1.5) * (w < 76 ? 11 : 13.5), -h / 2 + 6 + well / 2, `icon-${e.icon}`)));
  c.add(face).setSize(w, h).setInteractive({ useHandCursor: true });
  let down = false;
  const up = (): void => { down = false; face.setY(0); bg.clearTint(); };
  c.on('pointerdown', () => { down = true; face.setY(2); bg.setTint(0xd8c8c0); });
  c.on('pointerout', up);
  c.on('pointerup', () => { if (!down) return; up(); Sound.click(); onTap(); });
  return c;
}
