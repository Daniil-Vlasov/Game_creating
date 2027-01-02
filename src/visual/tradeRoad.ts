import type Phaser from 'phaser';
import { BLEED as VIEW_MAX } from './scenery';
import { hash } from './depthScenery';
import { lerpColor } from './palette';
import { Pix, canvasTexture } from './pixelArt';
import { grain, quant, relief, rock } from './portalArt';

/**
 * Старая торговая дорога гномов за троном (0.15.13, владелец 2026-12-26): «не пещера такая, заброшенное королевство».
 * Сводчатая улица: колонны, арки с пустыми лавками, брошенные телеги и сундуки. Рисунок мелкий, как у портала.
 */
export const ROAD = { w: 1500, floor: 330 } as const;
const BAY = 250, WALL = ROAD.floor - 30, SPRING = 196, HALF = 90, RISE = 72, OY = VIEW_MAX.top;
type Tones = readonly [number, number];
const STONE: Tones = [0x0d0f15, 0x5c606c], PALE: Tones = [0x14161c, 0x767a86], WOOD: Tones = [0x140e0c, 0x6e5038], BRONZE: Tones = [0x1c130c, 0x94683a], IRON: Tones = [0x0e0f14, 0x5a5e6a];

/** Тон тесаной кладки: ряды вперевязку, у каждого камня свой оттенок, скос и темный шов. */
export function mason(x: number, y: number, bw: number, bh: number): number {
  const row = Math.floor(y / bh), sx = x + (row & 1) * bw * 0.5 + hash(row, 3) * 9, col = Math.floor(sx / bw), u = sx - col * bw, v = y - row * bh, k = hash(col, row + 11);
  const wob = (grain(x / 6, y / 6) - 0.5) * 1.6, e = Math.min(u, v, bw - u, bh - v) + wob;
  if (e < 0.9) return 0.04;
  let t = 0.4 + (k - 0.5) * 0.2 + relief((a, b) => rock(a, b) * 7, x, y) * 0.2;
  if (Math.min(u, v) + wob < 2.4) t += 0.17; else if (Math.min(bw - u, bh - v) + wob < 2.6) t -= 0.15;
  // скол угла у части камней
  if (k > 0.8 && u + v < 9 + wob * 2) t -= 0.22;
  return t;
}

class Street {
  constructor(private readonly p: Pix, private readonly x0: number) {}
  px(x: number, y: number, c: number, a = 1): void { const X = Math.round(x) - this.x0; if (X >= 0 && X < this.p.w) this.p.px(X, Math.round(y) - OY, c, a); }
  tone(x: number, y: number, r: Tones, t: number): void { this.px(x, y, quant(r[0], r[1], t, Math.round(x), Math.round(y))); }
  /** Брус, доска, плита: свет сверху слева, волокна вдоль длинной стороны. */
  slab(x: number, y: number, w: number, h: number, r: Tones, t = 0.5): void {
    const s = hash(Math.round(x), Math.round(y)) * 90;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const g = w > h ? grain((x + i) / 16 + s, (y + j) / 1.8) : grain((x + i) / 1.8, (y + j) / 16 + s);
      this.tone(x + i, y + j, r, t + (g - 0.5) * 0.34 + (j < 1.5 || i < 1 ? 0.24 : 0) - (j > h - 2 || i > w - 2 ? 0.24 : 0));
    }
  }
  disc(x: number, y: number, rad: number, r: Tones, t = 0.5, hole = 0): void {
    for (let j = -rad; j <= rad; j++) for (let i = -rad; i <= rad; i++) { const d = Math.hypot(i, j); if (d <= rad && d >= hole) this.tone(x + i, y + j, r, t - (i + j) / rad * 0.17 + (grain((x + i) / 3, (y + j) / 3) - 0.5) * 0.25); }
  }
  /** Тряпица: полосы, складки, рваный край. */
  cloth(x: number, y: number, w: number, h: number, a: Tones, b: Tones, slant = 0): void {
    for (let i = 0; i < w; i++) {
      const end = h * (0.8 + grain(i / 9, x) * 0.34) - (hash(Math.floor(i / 7), Math.round(x)) > 0.72 ? h * 0.4 * grain(i / 3, 9) : 0), fold = Math.sin(i * 0.42 + grain(i / 11, 4) * 5);
      for (let j = 0; j < end; j++) { if (grain((x + i) / 5, (y + j) / 5) > 0.83) continue; this.tone(x + i + (slant * j) / h, y + j + Math.sin((i / w) * Math.PI) * 3, Math.floor(i / 14) % 2 ? a : b, 0.52 + fold * 0.16 - (j / h) * 0.14 + (j < 2 ? 0.2 : 0)); }
    }
  }
  chain(x: number, y0: number, y1: number): void { for (let y = y0; y < y1; y++) { const k = y % 7; if (k < 5) { this.tone(x - 1, y, IRON, k ? 0.6 : 0.9); this.tone(x + 1, y, IRON, 0.35); } else this.tone(x, y, IRON, 0.7); } }
  web(x: number, y: number, n: number, d: 1 | -1): void {
    for (const a of [0.08, 0.5, 0.95, 1.45]) for (let k = 0; k < n; k++) this.px(x + d * Math.cos(a) * k, y + Math.sin(a) * k, 0xb8b6b0, 0.34);
    for (const q of [0.35, 0.6, 0.88]) for (let t = 0; t <= 30; t++) { const f = (t / 30) * 1.45, r = n * q * (1 - Math.abs(Math.sin(f * 6.5)) * 0.07); this.px(x + d * Math.cos(f) * r, y + Math.sin(f) * r, 0xb8b6b0, 0.28); }
  }
  chest(x: number, y: number, s: number, open: boolean): void {
    const w = 44 * s, h = 20 * s;
    if (open) { this.slab(x - w / 2 + 2, y - h - 17 * s, w - 4, 15 * s, WOOD, 0.26); this.slab(x - w / 2 + 1, y - h - 18 * s, w - 2, 3, BRONZE, 0.55); for (let i = 0; i < w - 4; i++) for (let j = 0; j < 4; j++) this.px(x - w / 2 + 2 + i, y - h - 3 + j, 0x08070a); }
    else { for (let j = 0; j < 12 * s; j++) { const q = w / 2 - Math.max(0, 4 - j) ** 1.4 * 0.7; for (let i = -q; i < q; i++) this.tone(x + i, y - h - 12 * s + j, WOOD, 0.72 - j * 0.02 + (grain((x + i) / 14, j / 2) - 0.5) * 0.3); } }
    this.slab(x - w / 2, y - h, w, h, WOOD, 0.44);
    for (const a of [-w / 2, -3 * s, w / 2 - 6 * s]) this.slab(x + a, y - h - (open ? 0 : 11 * s), 6 * s, h + (open ? 0 : 11 * s), BRONZE, 0.42);
    this.slab(x - 4 * s, y - h - 1, 9 * s, 8 * s, BRONZE, 0.62); this.px(x, y - h + 3, 0x08070a); this.px(x, y - h + 4, 0x08070a);
  }
  crate(x: number, y: number, w: number, h: number): void { this.slab(x, y - h, w, h, WOOD, 0.3); for (let j = 3; j < h - 8; j += 8) this.slab(x + 3, y - h + j, w - 6, 7, WOOD, 0.44); for (const a of [0, w - 5]) this.slab(x + a, y - h, 5, h, WOOD, 0.54); this.slab(x, y - h, w, 4, WOOD, 0.6); }
  barrel(x: number, y: number, s: number): void {
    const h = 38 * s;
    for (let j = 0; j < h; j++) { const q = (11 + Math.sin((j / h) * Math.PI) * 4) * s, hoop = [4, 12, 26, 34].some((k) => Math.abs(j - k * s) < 1.4 * s); for (let i = -q; i <= q; i++) this.tone(x + i, y - h + j, hoop ? IRON : WOOD, 0.56 - (i / q) * 0.3 + (Math.floor((i + 40) / (5 * s)) % 2 ? 0.05 : -0.04) + (grain((x + i) / 2, j / 12) - 0.5) * 0.24); }
    for (let i = -10 * s; i <= 10 * s; i++) for (let j = -2; j <= 1; j++) this.tone(x + i, y - h + j, WOOD, 0.24 + (j < -1 ? 0.4 : 0));
  }
  /** Торговая телега с высокими колесами; без колеса - завалилась на бок. */
  wagon(x: number, y: number, broken: boolean): void {
    const tilt = broken ? 0.16 : 0, Y = (a: number): number => a * tilt;
    for (let row = 0; row < 4; row++) for (let i = -52; i < 52; i++) for (let j = 0; j < 9; j++) this.tone(x + i, y - 58 + row * 9 + j + Y(i), WOOD, 0.46 + (row % 2 ? 0.05 : 0) + (grain((x + i) / 18, row * 7 + j / 2) - 0.5) * 0.36 + (j < 1 ? 0.25 : j > 7 ? -0.28 : 0));
    for (const a of [-52, -18, 16, 46]) for (let j = -7; j < 38; j++) for (let i = 0; i < 6; i++) this.tone(x + a + i, y - 58 + j + Y(a), WOOD, 0.64 - i * 0.06 - (j > 34 ? 0.2 : 0));
    for (let i = 0; i < 52; i++) for (let j = 0; j < 5; j++) this.tone(x + 50 + i, y - 26 + i * (broken ? 0.46 : 0.34) + j, WOOD, 0.62 - j * 0.09);
    const wheel = (cx: number, cy: number): void => { for (let k = 0; k < 8; k++) { const a = k * 0.785 + 0.3; for (let r = 4; r < 20; r += 0.7) for (const d of [-1, 0, 1]) this.tone(cx + Math.cos(a) * r - Math.sin(a) * d, cy + Math.sin(a) * r + Math.cos(a) * d, WOOD, 0.6 - d * 0.16); } this.disc(cx, cy, 22, WOOD, 0.52, 17.5); this.disc(cx, cy, 23, IRON, 0.5, 21.6); this.disc(cx, cy, 5, IRON, 0.55); };
    if (broken) { wheel(x - 30, y - 24); for (let i = -25; i < 25; i++) for (let j = -5; j < 5; j++) { const d = (i / 25) ** 2 + (j / 5) ** 2; if (d < 1 && d > 0.55) this.tone(x + 70 + i, y - 4 + j, WOOD, 0.55 - j * 0.05); } }
    else { wheel(x - 32, y - 22); wheel(x + 30, y - 22); }
  }
}

/** Вывеска над лавкой: чем тут торговали. */
const SIGNS: Record<string, readonly string[]> = {
  anvil: ['..........', '.########.', '##########', '..######..', '...####...', '...####...', '..######..', '.########.'],
  mug: ['.######...', '.########.', '.######.##', '.######.##', '.######.##', '.########.', '.######...', '.######...'],
  gem: ['...####...', '..######..', '.########.', '##########', '.########.', '..######..', '...####...', '....##....'],
};

/** Лавка в арке: полки, прилавок, рваный навес, вывеска. */
function stall(s: Street, cx: number, sign: keyof typeof SIGNS, a: Tones, b: Tones, fallen = false): void {
  for (const y of [204, 234]) { s.slab(cx - 74, y, 148, 5, WOOD, 0.4); for (const x of [-60, 0, 56]) s.slab(cx + x, y + 5, 4, 8, WOOD, 0.28); }
  // на полках почти пусто: битый кувшин, миска, забытый слиток
  for (const [x, y, k] of [[-44, 204, 0], [30, 234, 1], [52, 204, 2]] as const) if (k === 0) { s.disc(cx + x, y - 7, 7, BRONZE, 0.36); s.slab(cx + x - 3, y - 16, 6, 4, BRONZE, 0.42); } else if (k === 1) s.slab(cx + x, y - 6, 17, 6, IRON, 0.6); else { s.disc(cx + x, y - 5, 5, PALE, 0.4); s.slab(cx + x - 7, y - 10, 9, 5, STONE, 0.1); }
  s.web(cx - 74, 174, 34, 1);
  for (const x of [-82, 76]) s.slab(cx + x, 168, 7, WALL - 160, WOOD, 0.46);
  s.cloth(cx - 88, 160, 176, fallen ? 24 : 34, a, b, 0);
  if (fallen) s.cloth(cx + 20, 178, 62, 74, a, b, 10);
  s.slab(cx - 88, 157, 176, 5, WOOD, 0.58);
  // прилавок
  s.slab(cx - 78, WALL - 36, 156, 44, WOOD, 0.26); for (let i = 0; i < 6; i++) s.slab(cx - 76 + i * 26, WALL - 31, 24, 38, WOOD, 0.38 + (hash(i, cx) - 0.5) * 0.12);
  s.slab(cx - 86, WALL - 42, 172, 8, WOOD, 0.6); for (let i = 0; i < 60; i++) s.px(cx - 80 + hash(i, cx) * 160, WALL - 42, 0xa39c90, 0.5);
  // весы на прилавке, одна чаша ниже
  s.slab(cx + 34, WALL - 68, 3, 26, BRONZE, 0.6); s.slab(cx + 28, WALL - 45, 15, 3, BRONZE, 0.5); for (let i = -20; i <= 20; i++) { s.tone(cx + 35 + i, WALL - 66 + i * 0.16, BRONZE, 0.8); s.tone(cx + 35 + i, WALL - 65 + i * 0.16, BRONZE, 0.4); }
  for (const d of [-20, 20]) { const y = WALL - 66 + d * 0.16; for (let j = 0; j < 9; j++) { s.tone(cx + 35 + d - j * 0.5, y + j, BRONZE, 0.5); s.tone(cx + 35 + d + j * 0.5, y + j, BRONZE, 0.5); } for (let i = -6; i <= 6; i++) for (let j = 0; j < 3 - Math.abs(i) / 4; j++) s.tone(cx + 35 + d + i, y + 9 + j, BRONZE, 0.7 - j * 0.2); }
  // вывеска на цепях
  const y0 = fallen ? 132 : 122; s.chain(cx - 24, 104, y0); s.chain(cx + 24, 104, fallen ? 118 : y0);
  s.slab(cx - 31, y0, 62, 28, WOOD, 0.4); s.slab(cx - 31, y0, 62, 3, BRONZE, 0.55); s.slab(cx - 31, y0 + 25, 62, 3, BRONZE, 0.4);
  SIGNS[sign].forEach((l, j) => [...l].forEach((ch, i) => { if (ch === '#') for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) s.tone(cx - 10 + i * 2 + u, y0 + 6 + j * 2 + v, BRONZE, 0.86 - j * 0.04 - u * 0.1); }));
}

export function passageTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('passage-0')) return;
  const H = VIEW_MAX.bottom - VIEW_MAX.top, part = 500;
  for (let k = 0; k < 3; k++) canvasTexture(scene, `passage-${k}`, part, H, (p) => {
    for (let py = 0; py < H; py++) for (let px = 0; px < part; px++) {
      const x = px + k * part, y = py + OY, bay = Math.floor(x / BAY), dx = x - (bay * BAY + BAY / 2), up = Math.max(0, SPRING - y), d = Math.hypot(dx / HALF, up / RISE);
      let c: number;
      if (y >= WALL) {
        // плиты мостовой; колеи от тяжелых телег
        const v = (y - WALL) / 74, sy = Math.sqrt(Math.max(0, v)) * 5.2, row = Math.floor(sy), w = 58 + row * 13, sx = x + row * 27 + hash(row, 5) * 30, u = ((sx % w) + w) % w, e = Math.min(u, w - u), f = Math.min(sy - row, row + 1 - sy) * 12;
        const rut = [0.36, 0.62].some((q) => Math.abs(v - q - (grain(x / 60, 12) - 0.5) * 0.03) < 0.032);
        let t = 0.44 + (hash(Math.floor(sx / w), row) - 0.5) * 0.18 + relief((a, b) => rock(a * 0.7, b * 1.8) * 8, x, y) * 0.22 - Math.max(0, y - 350) / 200;
        if (Math.min(e, f) < 0.9) t = 0.1; else if (Math.min(u, (sy - row) * 12) < 2.2) t += 0.14;
        if (rut) t -= 0.16;
        c = quant(PALE[0], PALE[1], t, px, py); if (y < WALL + 5) c = quant(STONE[0], STONE[1], y < WALL + 2 ? 0.75 : 0.22, px, py);
        else { const q = grain(x / 26, y / 9) - 0.56; if (q > 0) c = lerpColor(c, 0x8a8478, Math.min(0.16, q * 0.7)); }
      } else if (y >= SPRING ? Math.abs(dx) < HALF : d < 1) {
        // внутри арки: дальняя стенка, темная кверху
        const q = Math.min(1, y >= SPRING ? 1 - Math.abs(dx) / HALF : 1 - d);
        c = quant(0x07080c, 0x30333d, mason(x * 1.25, y * 1.25, 30, 17) * 0.8 - (q < 0.12 ? 0.25 : 0), px, py);
        if (bay === 2) c = lerpColor(0x030408, c, Math.max(0, Math.min(1, (Math.abs(dx) - 44) / 20)));
      } else if (d < 1.19 && y < SPRING) {
        // клинчатые камни арки
        const a = Math.atan2(up / RISE, dx / HALF), n = 11, s = (a / Math.PI) * n, u = s - Math.floor(s), key = Math.floor(s) === 5;
        let t = 0.5 + (hash(Math.floor(s), bay) - 0.5) * 0.16 + relief((q, w) => rock(q, w) * 8, x, y) * 0.22 + (d > 1.15 ? 0.14 : d < 1.03 ? -0.16 : 0); if (Math.min(u, 1 - u) < 0.035) t = 0.04;
        c = quant(key ? BRONZE[0] : PALE[0], key ? BRONZE[1] : PALE[1], t, px, py);
      } else if (y > 96) c = quant(STONE[0], STONE[1], mason(x, y, 40, 22) - Math.max(0, 150 - y) / 300, px, py);
      else if (y > 82) { const j = y - 82; c = quant(PALE[0], PALE[1], (j < 2 ? 0.75 : j > 11 ? 0.12 : 0.44) + ((Math.floor(x / 10) & 1) && j > 4 && j < 10 ? -0.2 : 0) + (grain(x / 7, y / 5) - 0.5) * 0.2, px, py); }
      else { const rib = Math.abs(((x + BAY / 2) % 125) - 62.5); c = quant(0x06070a, 0x2c2f38, 0.24 + (rib < 7 ? 0.34 - rib * 0.02 : 0) + relief((a, b) => rock(a, b) * 9, x, y) * 0.16 - (82 - y) / 190, px, py); }
      p.px(px, py, c);
    }
    const s = new Street(p, k * part), red: Tones = [0x160a0c, 0x7a3436], sand: Tones = [0x17130f, 0x84765a], blue: Tones = [0x0b1018, 0x3e5678], moss: Tones = [0x0d120d, 0x4e6448];
    // колонны с бронзовыми поясами
    for (let i = 0; i <= 6; i++) {
      const cx = i * BAY, broken = i === 4;
      for (let y = broken ? 214 : 60; y < WALL + 8; y++) {
        const fb = WALL + 8 - y, ft = y - 96, w = fb < 13 ? 28 : fb < 20 ? 24 : !broken && ft < 13 ? 28 : !broken && ft < 20 ? 24 : 19, band = [130, 206, 262].some((b) => y >= b && y < b + 7);
        for (let x = -w; x <= w; x++) {
          if (broken && y - 214 < 10 + Math.sin(x * 0.5) * 5 + x * 0.35 + (grain(x / 3, 2) - 0.5) * 7) continue;
          const face = Math.floor(((x + w) / (w * 2 + 1)) * 5), t = [0.42, 0.7, 0.56, 0.36, 0.2][face] + relief((a, b) => rock(a, b) * 7, cx + x, y) * 0.16 - (fb === 13 || fb === 20 || ft === 13 || ft === 20 ? 0.2 : 0) - (y < 96 ? 0.2 : 0);
          s.tone(cx + x, y, band ? BRONZE : PALE, band ? t + ((x + y) % 7 === 0 ? -0.2 : 0.06) : t);
        }
      }
      if (!broken && i % 2) s.web(cx + 24, 118, 30, 1);
    }
    stall(s, 125, 'mug', red, sand);
    stall(s, 375, 'anvil', blue, sand, true);
    stall(s, 875, 'gem', moss, sand);
    // между лавками: боковой ход с погасшим фонарем, склад, застрявшая телега
    s.chain(625, 128, 172); s.slab(614, 172, 23, 4, IRON, 0.6); s.slab(616, 176, 19, 24, [0x0a0b0e, 0x2e3036], 0.4); for (const x of [614, 624, 634]) s.slab(x, 176, 3, 24, IRON, 0.5); s.slab(612, 200, 27, 4, IRON, 0.5); s.web(638, 178, 20, 1);
    s.crate(548, WALL + 4, 40, 36); s.crate(556, WALL - 32, 30, 28); s.chest(690, WALL + 8, 1.05, true); s.chest(1080, WALL + 6, 1.1, false); s.chest(1130, WALL + 8, 0.95, true); s.crate(1060, WALL - 26, 34, 26); s.barrel(1176, WALL + 8, 1.05); s.barrel(1040, WALL + 6, 1);
    for (const y of [206, 240]) { s.slab(1046, y, 158, 5, WOOD, 0.38); } s.disc(1090, 199, 7, BRONZE, 0.36); s.slab(1150, 200, 20, 6, IRON, 0.5); s.web(1046, 172, 40, 1);
    s.wagon(250, WALL + 14, true); s.wagon(1385, WALL + 12, false); s.cloth(1340, WALL - 58, 84, 34, sand, sand);
    s.barrel(208, WALL + 14, 0.95); s.barrel(782, WALL + 10, 1.05); s.crate(966, WALL + 12, 34, 30);
    // знамена цехов на простенках у колонн
    for (const [x, r] of [[500, red], [750, blue], [1250, moss]] as const) { s.slab(x - 17, 142, 34, 4, BRONZE, 0.6); s.cloth(x - 14, 146, 28, 62, r, r); for (const [u, v, w, h] of [[-6, 164, 13, 6], [-1, 170, 3, 13]] as const) s.slab(x + u, v, w, h, BRONZE, 0.5); }
    // обломки свода у рухнувшей колонны и по краю дороги
    // камень граненый: светлый верх, темный бок
    const stone = (x: number, y: number, r: number): void => { for (let b = -r; b <= r * 0.6; b++) for (let a = -r * 1.3; a <= r * 1.3; a++) { const u = a / (r * 1.3), v = b / r, k = hash(Math.round(x), 81) * 0.7; if (Math.max(Math.abs(u) + k * Math.abs(v) * 0.6, Math.abs(v) + (0.7 - k) * Math.abs(u) * 0.5, Math.abs(u * 0.7 + v * 0.7)) < 0.94) s.tone(x + a, y + b, STONE, (v < -0.25 + u * (k - 0.3) ? 0.74 : u < 0 ? 0.46 : 0.26) + (rock(x + a, y + b) - 0.5) * 0.4); } };
    for (let i = 0; i < 15; i++) stone(1000 + (hash(i, 71) - 0.5) * 120, WALL + 6 + hash(i, 72) * 14, 4 + hash(i, 73) * 10);
    for (let i = 0; i < 34; i++) stone(hash(i, 51) * ROAD.w, ROAD.floor + 22 + hash(i, 52) * 34, 2 + hash(i, 53) * 4);
  });
}
