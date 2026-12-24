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

/** Заводной рудокоп: железная каска с лампой, вместо рта решетка, вместо кисти клещи. */
function miner(): Raster {
  const r = new Raster(76, 62), I = P(0x6c7684), C = P(0xa86a3c), D = P(0x3c3a44), Y = P(0xc89a48), cx = 38;
  // котел-туловище с заклепками, на груди заслонка
  r.poly([[13, 61], [12, 44], [20, 34], [56, 34], [64, 44], [63, 61]], I, { round: 0.7 }); r.rect(13, 47, 50, 2, I[0]); r.rect(13, 49, 50, 1, I[4]);
  r.rect(28, 38, 21, 8, D[1]); for (let k = 0; k < 6; k++) r.rect(29 + k * 3.4, 39, 2, 6, k % 2 ? 0xd06a24 : 0x8a3414);
  for (const x of [17, 24, 52, 59]) { r.set(x, 44, I[4]); r.set(x + 1, 45, I[0]); r.set(x, 53, I[4]); r.set(x + 1, 54, I[0]); }
  // руки: шарниры и клещи на плите
  for (const s of [-1, 1]) {
    r.ellipse(cx + s * 27, 41, 6, 6, C, { bias: s < 0 ? 0.05 : -0.08 }); r.ellipse(cx + s * 27, 41, 2, 2, D[1]);
    r.poly([[cx + s * 25, 46], [cx + s * 31, 46], [cx + s * 31, 56], [cx + s * 25, 56]], I, { bias: s < 0 ? 0.03 : -0.1 });
    r.poly([[cx + s * 24, 55], [cx + s * 33, 55], [cx + s * 34, 61], [cx + s * 30, 61], [cx + s * 29, 58], [cx + s * 27, 58], [cx + s * 25, 61], [cx + s * 21, 61]], Y);
  }
  r.rect(32, 30, 13, 5, D[2]); r.rect(32, 32, 13, 1, I[3]);
  // лицо: медная маска, два круглых глаза, решетка вместо рта
  r.poly([[25, 14], [51, 14], [52, 26], [47, 32], [29, 32], [24, 26]], C, { round: 0.6 });
  for (const s of [-1, 1]) { r.ellipse(cx + s * 6.5, 19.5, 4.4, 4, D[1]); r.ellipse(cx + s * 6.5, 19.5, 3, 2.7, 0xd88a28); r.ellipse(cx + s * 6.5, 19.5, 1.4, 1.3, 0xfff0b0); }
  r.poly([[36, 20], [41, 20], [42, 25], [35, 25]], C, { bias: 0.12 });
  r.rect(31, 26, 15, 5, D[0]); for (let x = 32; x < 46; x += 3) r.rect(x, 26, 1, 5, Y[3]);
  for (const x of [27, 49]) { r.set(x, 16, C[4]); r.set(x, 28, C[4]); }
  // каска и лампа
  r.poly([[23, 15], [25, 7], [34, 3], [42, 3], [51, 7], [53, 15]], I, { round: 0.9 }); r.rect(20, 14, 37, 3, I[1]); r.rect(20, 14, 37, 1, I[4]);
  r.rect(33, 4, 11, 9, Y[1]); r.rect(34, 5, 9, 7, 0xffc460); r.rect(36, 6, 5, 5, 0xfff8d8); r.rect(33, 4, 11, 1, Y[4]); r.rect(38, 5, 1, 7, Y[2]);
  return r.outlined();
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

/** Кладоискатель: медная машина на гнутой шее, вместо глаза лупа в оправе, прибор со стрелкой на груди, совок вместо руки. */
function seeker(): Raster {
  const r = new Raster(76, 62), G = P(0xa8683a), Y = P(0xc89a48), D = P(0x3a3438), I = P(0x7a8290), cx = 38;
  // короб для золота с крышкой
  r.poly([[14, 61], [14, 38], [20, 34], [56, 34], [62, 38], [62, 61]], G, { round: 0.35 }); r.rect(14, 38, 49, 2, Y[1]); r.rect(14, 38, 49, 1, Y[4]);
  for (const x of [17, 58]) for (const y of [43, 57]) { r.set(x, y, Y[4]); r.set(x + 1, y + 1, G[0]); }
  // прибор: дуга, деления, стрелка
  r.ellipse(cx, 52, 12, 9.6, Y); r.ellipse(cx, 52, 10, 7.8, 0xe8dcc0);
  for (let k = 0; k < 7; k++) { const a = Math.PI + (k * Math.PI) / 6; r.set(cx + Math.cos(a) * 8, 54 + Math.sin(a) * 7, k > 4 ? 0xb03020 : 0x3a2a20); }
  r.line(cx, 56, cx + 5, 48, 0xb03020); r.rect(cx - 1, 55, 3, 2, D[1]);
  // шея гармошкой
  for (let k = 0; k < 5; k++) { r.rect(33 - (k % 2), 33 - k * 2, 11 + (k % 2) * 2, 2, k % 2 ? I[3] : I[1]); }
  // голова: медный колокол с клепаным ободом, лупа на откидной дужке
  r.poly([[25, 24], [22, 14], [27, 5], [38, 1], [49, 5], [54, 14], [51, 24]], G, { round: 0.8 }); r.rect(24, 22, 29, 3, I[1]); r.rect(24, 22, 29, 1, I[4]); for (const x of [27, 33, 43, 49]) r.set(x, 23, Y[4]);
  r.rect(37, 0, 3, 5, I[2]); r.line(cx + 9, 14, cx + 18, 9, I[3]); r.line(cx + 9, 15, cx + 18, 10, I[0]); r.ellipse(cx + 18, 10, 2.6, 2.6, I);
  r.ellipse(cx, 13, 9.4, 8.8, I); r.ellipse(cx, 13, 7.4, 7, 0x2a1a14); r.ellipse(cx, 13, 5.8, 5.4, 0xb86a20); r.ellipse(cx, 13.5, 3.6, 3.3, 0xe8a040); r.ellipse(cx, 14, 1.6, 1.5, 0xfff0b0); r.line(cx - 4, 11, cx - 1, 8, 0xffe8c0); r.set(cx - 4, 12, 0xffe8c0);
  // левая рука - совок, правая - катушка с проводом
  r.ellipse(11, 42, 5.4, 5.4, I); r.rect(8, 46, 5, 9, I[1]); r.rect(8, 46, 2, 9, I[3]); r.poly([[2, 54], [18, 54], [20, 61], [0, 61]], Y, { round: 0.4 });
  r.ellipse(65, 42, 5.4, 5.4, I, { bias: -0.08 }); r.rect(63, 46, 5, 8, I[1]); r.ellipse(65, 57, 8, 5, P(0x9a5a34)); for (const k of [-4, -1, 2, 5]) r.line(65 + k, 53, 65 + k, 61, 0x5a2c18);
  return r.outlined();
}

/** Лавка-автомат: строгое каменное лицо, как в кузнице, в плите стены; рот - щель для монет, под ней лоток. */
export function vendorRaster(): Raster {
  const r = new Raster(54, 47), C = P(0x5a5260), B = P(0xa87838), W0 = P(0x3e3a46), cx = 27, BK = 0x0c0a10;
  // плита стены с кладкой
  r.poly([[1, 46], [1, 3], [4, 0], [50, 0], [53, 3], [53, 46]], W0, { round: 0.15 }); for (const y of [10, 21, 32]) { r.rect(1, y, 52, 1, W0[0]); r.rect(1, y + 1, 52, 1, W0[3]); }
  // лицо: шлем с ободом и гребнем
  r.poly([[9, 46], [8, 18], [12, 8], [20, 2], [34, 2], [42, 8], [46, 18], [45, 46]], C, { round: 0.55 });
  r.poly([[8, 14], [cx, 11], [46, 14], [46, 17], [cx, 14], [8, 17]], B); for (const x of [12, 19, 35, 42]) r.set(x, 14, B[4]);
  r.rect(cx - 2, 1, 4, 13, C[3]); r.rect(cx - 2, 1, 1, 13, C[4]); r.rect(cx + 1, 1, 1, 13, C[0]);
  for (const s of [-1, 1]) {
    r.ellipse(cx + s * 9, 22, 6, 3.4, BK); r.rect(cx + s * 9 - 3, 22, 6, 1, 0xffb050); r.rect(cx + s * 9 - 1, 22, 2, 1, 0xfff0b0);
    // тяжелая бровь
    r.poly([[cx + s * 2, 20], [cx + s * 16, 17], [cx + s * 17, 20], [cx + s * 3, 22]], C, { bias: 0.16 });
    r.line(cx + s * 7, 27, cx + s * 15, 29, C[4]); r.line(cx + s * 7, 28, cx + s * 15, 30, C[0]);
  }
  r.poly([[25, 19], [29, 19], [32, 29], [22, 29]], C, { bias: 0.1 }); r.rect(22, 29, 10, 1, C[0]);
  // борода прядями вокруг щели
  for (let y = 30; y < 46; y++) for (let x = 11; x < 44; x++) { const d = Math.abs(x - cx); if (d < 8 && y > 32 && y < 40) continue; r.set(x, y, C[(d + (y >> 3)) % 5 === 0 ? 1 : (d + (y >> 3)) % 5 === 1 ? 3 : 2]); }
  r.rect(cx - 8, 33, 16, 7, BK); r.rect(cx - 8, 33, 16, 1, B[1]); r.rect(cx - 7, 37, 14, 3, 0x6a2a10); r.rect(cx - 5, 38, 10, 2, 0xe08a28); r.rect(cx - 2, 38, 4, 2, 0xffe08a);
  // усы: две пряди от носа вниз, закрывают верх щели
  for (const s of [-1, 1]) r.poly([[cx, 30], [cx + s * 9, 31], [cx + s * 14, 38], [cx + s * 11, 39], [cx + s * 7, 35], [cx, 34]], C, { bias: 0.12 });
  r.rect(cx - 12, 43, 24, 4, B[2]); r.rect(cx - 12, 43, 24, 1, B[4]); r.rect(cx - 10, 45, 20, 1, BK);
  return r.outlined();
}

export function registerStonesArt(scene: Phaser.Scene): void {
  if (scene.textures.exists('stones-room')) return;
  canvasTexture(scene, 'stones-room', W, H, (p) => room(p, placePalette(10, 0.9)));
  const put = (key: string, r: Raster): void => { const t = scene.textures.createCanvas(key, r.w, r.h)!; r.drawTo(t.getContext()); t.refresh(); };
  for (let v = 1; v <= 6; v++) { put(`stone-${v}`, die(v, false)); put(`stone-${v}-hot`, die(v, true)); }
  put('stones-miner', miner()); put('stones-clerk', clerk()); put('stones-seeker', seeker());
}
