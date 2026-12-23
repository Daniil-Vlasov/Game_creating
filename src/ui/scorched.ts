import Phaser from 'phaser';
import { lerpColor } from '../visual/palette';
import { canvasTexture, rng } from '../visual/pixelArt';
import { Raster, ramp } from '../visual/spriteKit';
import { FS, txt } from './widgets';

/** Чернила темного свитка (v0.11): светлый текст, бледный, золото, киноварь, зелень, синева. */
export const GLOW = { main: '#f4e6c8', dim: '#c8b08c', gold: '#ffd060', red: '#ff8a70', green: '#a8e088', blue: '#a8d0ff' } as const;

/** Подпаленный темный свиток: рваный обугленный край с углями, пятна, тонкая золотая рамка. w×h - в px раскладки. */
export function scorchTexture(scene: Phaser.Scene, w: number, h: number): string {
  const aw = Math.round(w / 2), ah = Math.round(h / 2), key = `scorch-${aw}x${ah}`;
  if (scene.textures.exists(key)) return key;
  canvasTexture(scene, key, aw, ah, (p) => {
    const r = rng(aw * 31 + ah * 7);
    // глубина обугливания вдоль края: плавный шум плюс редкие прогары
    const wave = (n: number): number[] => {
      const a = r() * 6, b = r() * 6, out: number[] = [];
      for (let i = 0; i < n; i++) out.push(2.2 + Math.sin(i / 7 + a) * 1.1 + Math.sin(i / 2.7 + b) * 0.8 + (r() < 0.12 ? 1.2 : 0));
      for (let k = 0; k < n / 46; k++) { const c = Math.floor(r() * n), s = 3 + r() * 4; for (let i = -7; i <= 7; i++) if (out[c + i] !== undefined) out[c + i] += s * Math.max(0, 1 - Math.abs(i) / 7); }
      return out;
    };
    const t = wave(aw), b = wave(aw), l = wave(ah), rr = wave(ah);
    const spots = Array.from({ length: Math.round((aw * ah) / 1500) + 3 }, () => [r() * aw, r() * ah, 7 + r() * 17] as const);
    for (let y = 0; y < ah; y++) for (let x = 0; x < aw; x++) {
      const e = Math.min(y - t[x], ah - 1 - y - b[x], x - l[y], aw - 1 - x - rr[y]);
      if (e < -1.2) continue;
      if (e < 0) { p.px(x, y, 0x0a0507); continue; }
      if (e < 1) { p.px(x, y, r() < 0.2 ? 0xe06a24 : r() < 0.4 ? 0x9a3814 : 0x3a140c); continue; }
      if (e < 2.4) { p.px(x, y, r() < 0.06 ? 0xc04c1a : 0x1c0e0c); continue; }
      const cx = Math.abs(x / aw - 0.5) * 2, cy = Math.abs(y / ah - 0.5) * 2;
      let c = lerpColor(0x44342a, 0x2a1e1c, Math.min(1, (cx * cx + cy * cy) * 0.62));
      for (const [sx, sy, sr] of spots) { const d = Math.hypot(x - sx, y - sy) / sr; if (d < 1) c = lerpColor(c, 0x201513, (1 - d) * 0.35 + (d > 0.88 ? 0.14 : 0)); }
      c = lerpColor(c, 0x180d0c, Math.max(0, 1 - (e - 2.4) / 7) * 0.85);
      const g = r();
      if (g < 0.05) c = lerpColor(c, 0x6a5240, 0.4); else if (g > 0.96) c = lerpColor(c, 0x120a0a, 0.4);
      p.px(x, y, c);
    }
    // рамка: тонкая золотая черта, у углов - ромбы и завитки
    const m = 8, G = 0x9a7430, L = 0xd8a848;
    for (let x = m + 5; x < aw - m - 5; x++) { p.px(x, m, G, 0.75); p.px(x, ah - 1 - m, G, 0.75); }
    for (let y = m + 5; y < ah - m - 5; y++) { p.px(m, y, G, 0.75); p.px(aw - 1 - m, y, G, 0.75); }
    for (const [cx, sx] of [[m, 1], [aw - 1 - m, -1]] as const) for (const [cy, sy] of [[m, 1], [ah - 1 - m, -1]] as const) {
      for (const [dx, dy] of [[0, 2], [2, 0], [1, 1], [3, 3], [2, 2], [4, 2], [2, 4], [5, 1], [1, 5]] as const) p.px(cx + sx * dx, cy + sy * dy, L);
      p.px(cx + sx * 2, cy + sy * 2, 0xfff0b0);
    }
  });
  return key;
}

/** Свиток центром в (x, y). */
export function scorched(scene: Phaser.Scene, x: number, y: number, w: number, h: number): Phaser.GameObjects.Image {
  return scene.add.image(x, y, scorchTexture(scene, w, h)).setScale(2);
}

function rasterKey(scene: Phaser.Scene, key: string, make: () => Raster): string {
  if (!scene.textures.exists(key)) {
    const r = make();
    const tex = scene.textures.createCanvas(key, r.w, r.h)!;
    r.drawTo(tex.getContext());
    tex.refresh();
  }
  return key;
}

/** Круглая сургучная печать без лент: ровный борт и крупный золотой фонарь с огоньком (0.12.1). */
export function waxSeal(scene: Phaser.Scene, x: number, y: number): Phaser.GameObjects.Image {
  const key = rasterKey(scene, 'wax-seal', () => {
    const r = new Raster(40, 40), wax = ramp(0xa81c22), gold = ramp(0xe0a838, 0xfff0b0, 0x5a1c10), c = 20;
    r.ellipse(c, c, 19, 19, wax);
    r.ellipse(c, c, 15.5, 15.5, wax[0]); r.ellipse(c, c + 0.6, 14.6, 14.6, wax[1]);
    for (let k = 0; k < 24; k++) { const a = (k * Math.PI) / 12; r.set(Math.round(c + Math.cos(a) * 17), Math.round(c + Math.sin(a) * 17), wax[k > 12 ? 4 : 0]); } // насечка борта
    const row = (yy: number, w: number, col: number): void => r.rect(c - w, yy, w * 2 + 1, 1, col);
    // кольцо
    for (const [dx, yy] of [[-2, 8], [-2, 9], [2, 8], [2, 9], [-1, 7], [0, 7], [1, 7]]) r.set(c + dx, yy, gold[3]);
    // крыша, широкий карниз
    row(10, 1, gold[3]); row(11, 3, gold[3]); row(12, 5, gold[2]); row(13, 8, gold[3]); row(14, 8, gold[1]);
    // стекло: темное, чтобы огонь читался; стойки по бокам
    r.rect(c - 6, 15, 13, 11, 0x3a0a10);
    r.rect(c - 7, 15, 2, 11, gold[2]); r.rect(c + 6, 15, 2, 11, gold[1]);
    // огонек
    for (const [yy, w, col] of [[16, 0, 0xffc040], [17, 0, 0xffc040], [18, 1, 0xffc040], [19, 1, 0xffe080], [20, 2, 0xffe080], [21, 3, 0xffc040], [22, 3, 0xffc040], [23, 3, 0xffa030], [24, 2, 0xff8a20]] as const) row(yy, w, col);
    r.rect(c, 20, 1, 4, 0xffffff); r.rect(c - 1, 22, 3, 1, 0xffffff);
    // донце
    row(26, 8, gold[3]); row(27, 8, gold[1]); row(28, 6, gold[2]);
    return r.outlined();
  });
  return scene.add.image(x, y, key).setScale(2);
}

/** Заголовок раздела: имя и черта с ромбом, гаснущая вправо. Возвращает y под ним. */
export function scorchHead(scene: Phaser.Scene, add: (o: Phaser.GameObjects.GameObject) => unknown, x: number, y: number, w: number, text: string): number {
  const t = txt(scene, x, y, text, FS.body, GLOW.gold, [0, 0]);
  add(t);
  const lx = x + Math.ceil(t.width) + 14;
  add(scene.add.rectangle(lx - 6, y + 8, 4, 4, 0xd8a848).setAngle(45));
  add(scene.add.rectangle(lx, y + 8, Math.max(4, x + w - lx), 1, 0x9a7430, 0.7).setOrigin(0, 0.5));
  return y + 18;
}

/** Плотнее обычного: у Kurale одно начертание, вес дает тонкая обводка цветом букв. */
export function bold<T extends Phaser.GameObjects.Text>(t: T, color: string): T {
  t.style.setStroke(color, 0.7);
  return t;
}
