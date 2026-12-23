import type Phaser from 'phaser';
import { type EnvPalette, lerpColor, shade } from './palette';
import { brazier, glyph, pillar } from './depthScenery';
import { Pix, canvasTexture, rng } from './pixelArt';
import { placePalette } from './places';
import { BLEED } from './scenery';
import { Raster, ramp, type Ramp } from './spriteKit';

/** Каменные кости (v0.13.3): зал, плита-стол, кости и три соперника по пояс, лицом к игроку. Пиксель арта - 2 пикселя раскладки. */
export const STONES_SCALE = 2;
export const SLAB = { top: 150, bottom: 400 } as const;
const W = (BLEED.right - BLEED.left) / 2, H = (BLEED.bottom - BLEED.top) / 2;
const ax = (x: number): number => Math.round((x - BLEED.left) / 2), ay = (y: number): number => Math.round((y - BLEED.top) / 2);
const P = (c: number): Ramp => ramp(c, 0xffe8c0, 0x0a0a20);
const PIPS: Record<number, [number, number][]> = { 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [2, 0], [0, 2], [2, 2]], 5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]], 6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]] };

function room(p: Pix, pal: EnvPalette): void {
  const c = lerpColor(pal.stone, pal.stoneDark, 0.35), far = shade(c, -0.3), T = ay(SLAB.top), CX = ax(320), r = rng(411);
  for (let y = 0; y < T + 4; y++) for (let x = 0; x < W; x++) {
    const row = Math.floor(y / 13), off = (row % 2) * 16, col = Math.floor((x + off) / 32), fx = (x + off) % 32, fy = y % 13, n = Math.sin(col * 53.1 + row * 71.7) * 43758.5, k = n - Math.floor(n);
    let q = k < 0.3 ? shade(far, -0.12) : k > 0.8 ? shade(far, 0.08) : far;
    if (fy === 0 || fx === 0) q = shade(far, -0.42); else if (fy === 1) q = shade(far, 0.1);
    const lit = Math.max(0, 1 - Math.hypot((x - CX) / 150, (y - T * 0.6) / 70));
    q = lerpColor(0x06070c, q, Math.floor((0.25 + lit * 0.8) * 10 + Pix.bayer(x, y)) / 11);
    p.px(x, y, q);
  }
  for (const s of [-1, 1]) { pillar(p, CX + s * 104, -10, T + 6, 12, shade(c, -0.22), { bands: 44 }); pillar(p, CX + s * 190, -10, T + 6, 14, shade(c, -0.4), { broken: s > 0, bands: 44 }); }
  brazier(p, pal, CX - 146, T + 5, 1); brazier(p, pal, CX + 146, T + 5, 1);
  // плита: дальний край уже ближнего, по кромке знаки
  const B = H, hw = (y: number): number => 150 + ((y - T) / (B - T)) * 74;
  for (let y = T; y < B; y++) {
    const w = hw(y);
    for (let x = 0; x < W; x++) {
      const d = Math.abs(x - CX);
      if (d > w) { p.px(x, y, lerpColor(0x05060a, shade(c, -0.5), Math.max(0, 0.7 - (d - w) / 60 - (y - T) / 200))); continue; }
      const u = d / w, n = Math.sin(Math.floor(x / 3) * 12.9 + Math.floor(y / 2) * 78.2) * 43758.5, g = n - Math.floor(n);
      let q = lerpColor(shade(c, 0.04), shade(c, -0.34), Math.floor(Math.min(1, u * u * 0.9 + (y - T) / 260) * 8 + Pix.bayer(x, y)) / 9);
      if (g > 0.93) q = shade(q, -0.12); else if (g < 0.05) q = shade(q, 0.1);
      if (y < T + 2) q = shade(c, 0.34); else if (y < T + 9) q = shade(c, y === T + 8 ? -0.5 : -0.1);
      if (w - d < 2) q = shade(q, -0.4);
      p.px(x, y, q);
    }
  }
  for (let i = -9; i <= 9; i++) glyph(p, CX + i * 15 - 2, T + 2, 5, (i + 9) % 7, 0x8fb4d0, 0.7);
  // желоб между рядами костей: сюда кладут ставки
  const my = ay(243);
  for (let y = my - 9; y <= my + 9; y++) for (let x = CX - 122; x <= CX + 122; x++) {
    const e = Math.max(0, Math.abs(x - CX) - 113), inside = Math.hypot(e, y - my) <= 9;
    if (inside) p.px(x, y, y < my - 6 ? shade(c, -0.6) : y > my + 7 ? shade(c, 0.12) : lerpColor(shade(c, -0.42), shade(c, -0.3), Pix.bayer(x, y)));
  }
  // трещины и выбоины
  for (const [x0, y0, n] of [[CX - 128, T + 24, 34], [CX + 96, T + 78, 40], [CX + 134, T + 20, 22]] as const) { let x = x0, y = y0; for (let i = 0; i < n; i++) { p.px(x, y, shade(c, -0.55)); p.px(x + 1, y + 1, shade(c, 0.12)); x += r() < 0.7 ? 1 : 0; y += r() < 0.55 ? 1 : r() < 0.3 ? -1 : 0; } }
}

/** Кость 28×30: верхняя грань и лицо с вырубленными точками. hot - кость в наборе одинаковых: точки светятся. */
function die(v: number, hot: boolean): Raster {
  const r = new Raster(28, 30), S = P(hot ? 0x8c97a8 : 0x7c7a80);
  for (let y = 0; y < 30; y++) for (let x = 0; x < 28; x++) {
    const corner = (x < 2 || x > 25) && (y < 2 || y > 27) && !((x === 1 || x === 26) && (y === 1 || y === 28));
    if (corner) continue;
    const top = y < 6, n = Math.sin(x * 12.9 + y * 78.2 + v * 3) * 43758.5, g = n - Math.floor(n);
    let k = top ? 4 : x < 2 ? 3 : x > 25 || y > 27 ? 0 : 2;
    if (y === 6) k = 1;
    if (!top && g > 0.9) k = Math.max(0, k - 1); else if (!top && g < 0.06) k = Math.min(4, k + 1);
    r.set(x, y, S[k]);
  }
  for (const [px, py] of PIPS[v]) {
    const cx = 7 + px * 7, cy = 11 + py * 6;
    r.rect(cx - 2, cy - 2, 5, 5, S[0]); r.rect(cx - 1, cy - 1, 4, 4, hot ? 0x4aa8e0 : 0x18141c); r.rect(cx - 1, cy + 2, 4, 1, hot ? 0x8fd8ff : S[1]); r.rect(cx - 2, cy + 3, 5, 1, S[3]);
    if (hot) { r.rect(cx, cy, 2, 2, 0xe6f8ff); }
  }
  return r.outlined();
}

/** Призрак рудокопа: каска со свечой, вместо глаз огоньки, борода тает книзу. */
function miner(): Raster {
  const r = new Raster(76, 62), G = P(0x6fa6c4), L = P(0xa8d4e8), D = P(0x3a5c7c), cx = 38;
  // плечи и руки на плите
  r.poly([[8, 61], [12, 40], [24, 32], [52, 32], [64, 40], [68, 61]], D, { round: 0.8 });
  r.poly([[24, 34], [30, 34], [36, 61], [28, 61]], G); r.poly([[46, 34], [52, 34], [48, 61], [40, 61]], G, { bias: -0.08 });
  for (const s of [-1, 1]) { r.ellipse(cx + s * 25, 57, 8, 5, G, { bias: s < 0 ? 0.05 : -0.08 }); for (let k = -1; k <= 1; k++) r.line(cx + s * 25 + k * 4, 57, cx + s * 25 + k * 4, 61, D[1]); }
  // лицо
  r.ellipse(cx, 25, 11.5, 11, L);
  r.ellipse(cx, 27.5, 3.4, 3.6, L, { bias: 0.1 }); r.line(cx - 3, 31, cx + 3, 31, G[1]);
  for (const s of [-1, 1]) {
    r.ellipse(cx + s * 5.4, 23, 3.4, 2.9, 0x12243a); r.ellipse(cx + s * 5.4, 23, 1.5, 1.5, 0xe8ffff);
    r.poly([[cx + s * 1.6, 19.5], [cx + s * 9.6, 18], [cx + s * 9.6, 20.4], [cx + s * 2, 21.4]], D);
  }
  // борода
  r.poly([[cx - 11.5, 27], [cx - 5, 30.5], [cx, 32.4], [cx + 5, 30.5], [cx + 11.5, 27], [cx + 12, 38], [cx + 7, 49], [cx, 56], [cx - 7, 49], [cx - 12, 38]], L, { round: 0.8 });
  for (const d of [-8, -4, 0, 4, 8]) r.line(cx + d, 34, cx + d * 0.55, 49 - Math.abs(d) * 0.3, G[1]);
  r.poly([[cx - 8, 31], [cx, 29], [cx + 8, 31], [cx + 4, 34.4], [cx, 33], [cx - 4, 34.4]], P(0xd0ecf8));
  // каска и свеча
  r.poly([[cx - 13, 17], [cx - 11, 8], [cx, 3], [cx + 11, 8], [cx + 13, 17]], G, { round: 0.9 }); r.rect(cx - 16, 16, 33, 3, D[2]); r.rect(cx - 16, 16, 33, 1, L[4]); r.rect(cx - 1, 4, 3, 12, G[4]);
  r.rect(cx - 3, 8, 7, 6, D[1]); r.rect(cx - 1, 3, 3, 7, 0xf4ecd0); r.ellipse(cx + 0.5, 0.5, 2, 3, 0xffc040); r.set(cx, 1, 0xfff6d0);
  // тает
  for (let y = 48; y < 62; y++) for (let x = 0; x < 76; x++) if (((x * 7 + y * 13) % 17) < (y - 47) * 0.7) r.clear(x, y);
  return r.outlined(0x14283c);
}

/** Счетовод: медная голова-касса с двумя линзами, усы из шестерен, счеты в руках. */
function clerk(): Raster {
  const r = new Raster(76, 62), C = P(0xb87440), D = P(0x5a4438), I = P(0x7a8290), cx = 38;
  r.poly([[12, 61], [14, 38], [24, 33], [52, 33], [62, 38], [64, 61]], C, { round: 0.5 });
  r.rect(26, 38, 24, 15, D[1]); r.rect(27, 39, 22, 13, 0x201820);
  for (const [y, on] of [[42, [29, 32, 41, 44]], [46, [29, 38, 41, 44]], [50, [29, 32, 35, 44]]] as const) { r.line(27, y, 48, y, I[1]); for (const x of on) { r.rect(x, y - 1, 2, 3, 0xd8b060); r.set(x, y - 1, 0xfff0b0); } }
  for (const [x, y] of [[17, 42], [59, 42], [17, 55], [59, 55], [22, 36], [54, 36]] as const) { r.set(x, y, C[4]); r.set(x + 1, y + 1, C[0]); }
  for (const s of [-1, 1]) { r.ellipse(cx + s * 27, 45, 6, 6, I, { bias: s < 0 ? 0.04 : -0.08 }); r.ellipse(cx + s * 27, 45, 2, 2, D[1]); r.poly([[cx + s * 24, 50], [cx + s * 31, 50], [cx + s * 31, 61], [cx + s * 23, 61]], C, { bias: s < 0 ? 0 : -0.1 }); r.rect(Math.round(cx + s * 27) - 5, 57, 11, 5, I[2]); r.rect(Math.round(cx + s * 27) - 5, 57, 11, 1, I[4]); }
  r.rect(33, 28, 11, 6, I[1]); r.rect(33, 30, 11, 1, I[3]);
  // голова
  r.poly([[22, 8], [54, 8], [56, 28], [20, 28]], C, { round: 0.45 }); r.rect(20, 27, 37, 3, D[2]); r.rect(20, 27, 37, 1, C[4]);
  r.poly([[24, 8], [29, 2], [47, 2], [52, 8]], C, { bias: 0.05, round: 0.5 }); r.rect(35, 0, 7, 2, I[3]);
  for (const s of [-1, 1]) {
    r.ellipse(cx + s * 7.5, 16, 6, 6, I); r.ellipse(cx + s * 7.5, 16, 4.4, 4.4, 0x2a1a14); r.ellipse(cx + s * 7.5, 16, 3, 3, 0xe08a28); r.ellipse(cx + s * 7.5, 16, 1.5, 1.5, 0xfff0b0); r.set(cx + s * 7.5 - 2, 13, 0xffffff);
    // ус-шестеренка
    for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4; r.rect(cx + s * 8 + Math.cos(a) * 4.4 - 0.5, 25.5 + Math.sin(a) * 4.4 - 0.5, 2, 2, 0xd8b060); }
    r.ellipse(cx + s * 8, 25.5, 3.6, 3.6, P(0xc89a48)); r.ellipse(cx + s * 8, 25.5, 1.2, 1.2, D[1]);
  }
  r.rect(cx - 2, 12, 4, 9, C[1]); r.rect(cx - 2, 12, 1, 9, C[4]);
  for (const [x, y] of [[24, 11], [52, 11]] as const) { r.set(x, y, C[4]); r.set(x + 1, y + 1, C[0]); }
  r.line(53, 13, 50, 19, D[1]);
  return r.outlined();
}

/** Кладоискатель: капюшон, глаза в тени, шарф до носа, на поясе кирка и мешки. */
function seeker(): Raster {
  const r = new Raster(76, 62), K = P(0x6a4c3a), S = P(0x8a3a34), L = P(0x9a7a54), H2 = P(0x54606a), cx = 38;
  // кирка за спиной
  r.line(58, 4, 66, 50, 0x6a4a30); r.line(59, 4, 67, 50, 0x8a6240); r.poly([[46, 6], [56, 1], [66, 3], [74, 11], [66, 7], [57, 6]], P(0x8a929e));
  r.poly([[8, 61], [12, 42], [24, 33], [52, 33], [64, 42], [68, 61]], K, { round: 0.8 });
  r.poly([[18, 36], [24, 34], [54, 61], [46, 61]], L); for (const [x, y] of [[26, 41], [34, 49], [42, 57]] as const) r.rect(x, y, 3, 3, 0xd8b060);
  // капюшон
  r.poly([[20, 34], [19, 18], [26, 6], [38, 1], [50, 6], [57, 18], [56, 34], [47, 40], [29, 40]], K, { round: 0.85 });
  r.ellipse(cx, 20.5, 12.5, 14, 0x140e14);
  // верх лица в тени, два светлых глаза
  r.ellipse(cx, 21, 9.6, 9, 0x4a3430); r.poly([[cx - 10, 19], [cx - 9, 11], [cx, 8], [cx + 9, 11], [cx + 10, 19]], 0x1e1418);
  for (const s of [-1, 1]) { r.rect(cx + (s < 0 ? -7 : 3), 20, 5, 2, 0xf0e4c8); r.rect(cx + (s < 0 ? -5 : 4), 20, 2, 2, 0x3a5a3a); r.rect(cx + (s < 0 ? -8 : 3), 18, 6, 1, 0x140c10); }
  r.poly([[cx - 1.6, 21], [cx + 1.6, 21], [cx + 2.4, 25], [cx - 2.4, 25]], 0x5e443a);
  // шарф
  r.poly([[24, 25], [31, 24], [38, 26], [45, 24], [52, 25], [53, 35], [38, 41], [23, 35]], S, { round: 0.7 }); r.line(25, 29, 38, 32, S[1]); r.line(38, 32, 51, 29, S[1]); r.line(26, 34, 38, 37, S[1]); r.line(38, 37, 50, 34, S[1]);
  r.poly([[27, 36], [35, 38], [33, 54], [26, 52]], S, { bias: -0.06 });
  // руки в перчатках на плите
  for (const s of [-1, 1]) { r.ellipse(cx + s * 24, 56, 8, 5.4, H2, { bias: s < 0 ? 0.05 : -0.08 }); for (let k = -1; k <= 1; k++) r.line(cx + s * 24 + k * 4, 57, cx + s * 24 + k * 4, 61, H2[0]); r.rect(Math.round(cx + s * 24) - 7, 50, 14, 2, L[2]); }
  return r.outlined();
}

export function registerStonesArt(scene: Phaser.Scene): void {
  if (scene.textures.exists('stones-room')) return;
  canvasTexture(scene, 'stones-room', W, H, (p) => room(p, placePalette(10, 0.9)));
  const put = (key: string, r: Raster): void => { const t = scene.textures.createCanvas(key, r.w, r.h)!; r.drawTo(t.getContext()); t.refresh(); };
  for (let v = 1; v <= 6; v++) { put(`stone-${v}`, die(v, false)); put(`stone-${v}-hot`, die(v, true)); }
  put('stones-miner', miner()); put('stones-clerk', clerk()); put('stones-seeker', seeker());
}
