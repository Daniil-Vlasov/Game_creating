import type Phaser from 'phaser';
import { Fine, type Paint } from './fineKit';
import { lerpColor, shade } from './palette';
import { Pix, canvasTexture } from './pixelArt';
import { hash } from './depthScenery';
import { VIEW_MAX } from '../ui/viewport';

/**
 * Каменный портал за троном (0.15.10, владелец 2026-12-26): «он весь в пыли и паутине, такой темно серый камен грубоватый»,
 * «портал наполняется бирюзовой консистенцией». Рисунок мелкий: пиксель картинки - единица экрана.
 */
export const PORTAL = { x: 320, y: 196, rx: 92, ry: 122, rim: 42, ground: 318 } as const;
export const TEAL = [0x04242c, 0x0a5560, 0x14949a, 0x3cd8cc, 0xc8fff4] as const;
const P = PORTAL, OX = VIEW_MAX.left, OY = VIEW_MAX.top;

const N = 256, NOISE = Float32Array.from({ length: N * N }, (_, i) => hash(i % N, Math.floor(i / N) + 0.5));
/** Плавный шум камня: значения из таблицы, иначе на телефоне пещера рисуется секундами. */
export function grain(x: number, y: number): number {
  const X = Math.floor(x), Y = Math.floor(y), a = x - X, b = y - Y, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), x0 = X & 255, x1 = (X + 1) & 255, r0 = (Y & 255) * N, r1 = ((Y + 1) & 255) * N;
  return (NOISE[r0 + x0] * (1 - u) + NOISE[r0 + x1] * u) * (1 - v) + (NOISE[r1 + x0] * (1 - u) + NOISE[r1 + x1] * u) * v;
}
const rock = (x: number, y: number): number => grain(x / 34, y / 26) * 0.5 + grain(x / 13, y / 11) * 0.3 + grain(x / 4.5, y / 4) * 0.2;

/** Камни кольца: угол начала и конца, высота выступа наружу. Грубые, все разные. */
export interface Block { a0: number; a1: number; out: number; in: number; tone: number }
export const BLOCKS: Block[] = (() => {
  const l: Block[] = []; let a = -Math.PI * 1.22; const end = Math.PI * 0.22;
  for (let i = 0; a < end - 0.02; i++) { const w = Math.min(end - a, 0.29 + hash(i, 31) * 0.16), last = end - a - w < 0.18; l.push({ a0: a, a1: last ? end : a + w, out: (hash(i, 32) - 0.4) * 13, in: hash(i, 33) * 6, tone: hash(i, 34) * 0.16 - 0.08 }); if (last) break; a += w; }
  return l;
})();
/** Точка проема: внутри ли она. */
export const inPortal = (x: number, y: number): boolean => ((x - P.x) / P.rx) ** 2 + ((y - P.y) / P.ry) ** 2 < 1 && y < P.ground;

/** Свет сверху слева по рельефу: перепад высоты соседних точек. */
const relief = (h: (x: number, y: number) => number, x: number, y: number): number => (h(x, y) - h(x - 1.5, y - 1.5));
const quant = (c0: number, c1: number, t: number, x: number, y: number): number => lerpColor(c0, c1, Math.max(0, Math.min(1, (Math.floor(t * 14 + Pix.bayer(x, y)) / 14))));

/** Пещера и портал: стена, кольцо камней, ступени, пыль и осыпь. Проем прозрачный: за ним слой с туманом. */
export function portalTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('portal-cave')) return;
  const W = VIEW_MAX.right - VIEW_MAX.left, H = VIEW_MAX.bottom - VIEW_MAX.top, wall = (x: number, y: number): number => rock(x, y) * 9 + Math.abs(grain(x / 60, y / 90) - 0.5) * 8;
  canvasTexture(scene, 'portal-cave', W, H, (p) => {
    const ground = (x: number): number => P.ground - 4 + (grain(x / 40, 3) - 0.5) * 7;
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const x = px + OX, y = py + OY, dx = (x - P.x), dy = (y - P.y), d = Math.hypot(dx / P.rx, dy / P.ry), g = ground(x);
      if (inPortal(x, y)) continue;
      const ang = Math.atan2(dy / P.ry, dx / P.rx), far = Math.hypot(dx / 300, (y - 210) / 240);
      let c: number;
      if (y > g) {
        // пол: плоский камень с пылью, к зрителю светлее
        const k = (y - g) / 90, r = relief((a, b) => rock(a * 0.6, b * 2.4) * 8, x, y);
        c = quant(0x14161c, 0x4a4c54, 0.32 + k * 0.22 + r * 0.32 - far * 0.42, px, py);
        if (rock(x * 0.5, y * 1.6 + 90) > 0.6) c = lerpColor(c, 0x6c6a66, 0.2);
        if (y < g + 2) c = shade(c, 0.12);
      } else c = quant(0x0c0e13, 0x383b45, 0.36 + relief(wall, x, y) * 0.3 + (grain(x / 80, y / 60) - 0.5) * 0.25 - far * 0.4, px, py);
      // кольцо: у каждого камня своя высота, скол и трещина
      const b = BLOCKS.find((q) => ang >= q.a0 && ang < q.a1) ?? BLOCKS.find((q) => ang - Math.PI * 2 >= q.a0 && ang - Math.PI * 2 < q.a1);
      if (b) {
        const an = ang >= b.a0 && ang < b.a1 ? ang : ang - Math.PI * 2, R = (d - 1) * (Math.abs(Math.cos(ang)) * P.rx + Math.abs(Math.sin(ang)) * P.ry), wob = (rock(x * 1.4, y * 1.4) - 0.5) * 7;
        const side = Math.min(an - b.a0, b.a1 - an) * (P.rx + 20) + (grain(x / 7, y / 7) - 0.5) * 3.4, top = P.rim + b.out + wob - R, low = R - 0 + wob * 0.3;
        const e = Math.min(side, top, low + 2);
        if (R >= -1 && top > 0) {
          if (side < 1.4) c = 0x07080b;
          else {
            const bump = (q: number, w: number): number => rock(q * 1.3 + b.tone * 900, w * 1.3) * 11, nx = dx / 130, ny = dy / 150, edge = Math.max(0, 1 - e / 7), lx = top < side ? nx : 0, ly = top < side ? ny : 0;
            let t = 0.42 + b.tone + relief(bump, x, y) * 0.3 + (grain(x / 16, y / 16) - 0.5) * 0.22 + edge * (-lx * 0.5 - ly * 0.75);
            if (low < 8) t -= (1 - low / 8) * 0.3;
            if (Math.abs(grain(x / 22 + b.tone * 50, y / 30) - 0.5) < 0.012) t -= 0.35;
            c = quant(0x15161b, 0x7e8088, t - Math.max(0, y - 250) / 420, px, py);
            // пыль лежит на верхних гранях
            if (top < 9 && ny < 0.1 && grain(x / 9, y / 5) > 0.3 + top * 0.05) c = lerpColor(c, 0xa39c90, 0.42);
          }
        }
      }
      p.px(px, py, c);
    }
    // две плоские ступени перед порталом
    for (const [w, y0, h] of [[128, P.ground - 6, 9], [158, P.ground + 3, 11]] as const) for (let y = 0; y < h; y++) for (let x = -w; x <= w; x++) {
      const X = P.x + x, Y = y0 + y, wob = (grain(X / 9, y0) - 0.5) * 8; if (Math.abs(x) > w - 6 + wob) continue;
      const lip = 3 + Math.round(grain(X / 6, y0 + 7) * 2), seam = hash(Math.floor((X + y0 * 3) / 46), y0) > 0.4 && (X + y0 * 3) % 46 < 1.5;
      let c = y < lip ? quant(0x3c3e46, 0x7c7b7a, 0.4 + (rock(X, Y * 3) - 0.5) * 0.9 - Math.abs(x) / 420, X - OX, Y - OY) : quant(0x101116, 0x40424a, 0.4 + relief((a, b) => rock(a, b) * 9, X, Y) * 0.3 - (y / h) * 0.2 - Math.abs(x) / 500, X - OX, Y - OY);
      if (seam) c = shade(c, -0.5);
      p.px(X - OX, Y - OY, c);
    }
    // осыпь у основания
    for (let i = 0; i < 46; i++) {
      const s = i % 2 ? 1 : -1, x = P.x + s * (118 + hash(i, 61) * 90), y = P.ground + 4 + hash(i, 62) * 26, r = 2 + hash(i, 63) * (i < 12 ? 11 : 5);
      for (let b = -r; b <= r * 0.5; b++) for (let a = -r * 1.4; a <= r * 1.4; a++) { const q = (a / (r * 1.4)) ** 2 + (b / r) ** 2 + (grain((x + a) / 4, (y + b) / 4) - 0.5) * 0.5; if (q < 0.9) p.px(Math.round(x + a - OX), Math.round(y + b - OY), quant(0x15161b, 0x6a6c74, 0.45 - a / r * 0.2 - b / r * 0.3 + (rock(x + a, y + b) - 0.5) * 0.7, Math.round(x + a - OX), Math.round(y + b - OY))); }
    }
  });
  // глубина за кольцом, пока портал спит: ниша из того же камня, черная к середине
  canvasTexture(scene, 'portal-deep', P.rx * 2 + 4, P.ground - (P.y - P.ry) + 2, (p) => {
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const X = x - P.rx - 2, Y = y - P.ry, d = Math.hypot(X / P.rx, Y / P.ry); if (d < 1.03) p.px(x, y, quant(0x050609, 0x2a2d35, 0.1 + Math.max(0, d - 0.55) * 0.75 + relief((a, b) => rock(a, b) * 9, x, y) * 0.16, x, y)); }
  });
  for (let i = 0; i < WEBS.length; i++) webTexture(scene, i);
  // трещины-молнии по камням: загораются, когда фонарь рядом
  canvasTexture(scene, 'portal-cracks', W, H, (p) => {
    const run = (x: number, y: number, a: number, n: number, w: number, s: number): void => { for (let i = 0; i < n; i++) { a += (hash(i, s) - 0.5) * 0.9; x += Math.cos(a) * 1.6; y += Math.sin(a) * 1.6; if (inPortal(x, y)) return; p.px(Math.round(x - OX), Math.round(y - OY), 0xe8fffa); if (w > 1) { p.px(Math.round(x + 1 - OX), Math.round(y - OY), 0x58e8dc); p.px(Math.round(x - OX), Math.round(y + 1 - OY), 0x2ab8b4); } if (hash(s, i) > 0.9 && w > 1) run(x, y, a + (hash(i, s + 9) > 0.5 ? 1 : -1), Math.floor(n * 0.4), 1, s + i + 20); } };
    BLOCKS.forEach((b, i) => { const a = b.a0 + 0.02; run(P.x + Math.cos(a) * (P.rx + 2), P.y + Math.sin(a) * (P.ry + 2), Math.atan2(Math.sin(a) * P.ry, Math.cos(a) * P.rx), 24, 2, 300 + i); if (hash(i, 77) > 0.4) { const m = (b.a0 + b.a1) / 2; run(P.x + Math.cos(m) * (P.rx + 3), P.y + Math.sin(m) * (P.ry + 3), m + 0.8, 15, 1, 500 + i); } });
  });
}

/** Паутина: ступица и опоры вокруг нее; почти все опоры на камнях, одна-две - на нити, натянутой поперек проема. Все разные. */
export const WEBS = [
  { c: [266, 132], to: [[228, 168], [236, 130], [254, 100], [284, 80], [312, 76], [296, 118], [272, 158], [246, 186]] },
  { c: [376, 146], to: [[346, 78], [376, 90], [398, 122], [410, 158], [412, 196], [384, 178], [360, 138], [350, 106]] },
  { c: [250, 276], to: [[229, 226], [232, 262], [244, 296], [262, 317], [284, 318], [268, 284], [246, 246]] },
  { c: [392, 268], to: [[412, 216], [408, 256], [396, 294], [376, 317], [366, 296], [380, 252]] },
  { c: [320, 100], to: [[296, 76], [320, 73], [346, 77], [340, 106], [326, 126], [308, 112]] },
] as const;
function webTexture(scene: Phaser.Scene, k: number): void {
  const w = WEBS[k], [cx, cy] = w.c, n = w.to.length;
  canvasTexture(scene, `portal-web-${k}`, 200, 280, (p) => {
    const X0 = 220, Y0 = 56, dust = 0xc2beb4;
    const line = (x0: number, y0: number, x1: number, y1: number, sag: number, al: number): void => { const m = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.1); for (let i = 0; i <= m; i++) { const t = i / m; p.px(Math.round(x0 + (x1 - x0) * t - X0), Math.round(y0 + (y1 - y0) * t + Math.sin(t * Math.PI) * sag - Y0), dust, al * (0.55 + grain(i / 5, k * 9 + x0) * 0.7)); } };
    const at = (i: number, q: number): [number, number] => { const [x, y] = w.to[i % n]; return [cx + (x - cx) * q, cy + (y - cy) * q]; };
    // пыльная пленка между нитями
    for (let y = 0; y < 280; y++) for (let x = 0; x < 200; x++) { const X = x + X0, Y = y + Y0; let ins = false; for (let i = 0, j = n - 1; i < n; j = i++) { const [ax, ay] = w.to[i], [bx, by] = w.to[j]; if (ay > Y !== by > Y && X < ((bx - ax) * (Y - ay)) / (by - ay) + ax) ins = !ins; } if (ins) p.px(x, y, dust, 0.03 + Math.max(0, grain(X / 11, Y / 9) - 0.45) * 0.34); }
    for (let i = 0; i < n; i++) line(w.to[i][0], w.to[i][1], cx, cy, 2, 0.6);
    for (let r = 1; r < 8; r++) for (let i = 0; i < n; i++) { if (hash(i + r * 7, k) > 0.88) continue; const q = r / 8 + (hash(i, r) - 0.5) * 0.03, u = at(i, q), v = at(i + 1, q); line(u[0], u[1], v[0], v[1], 1 + q * 3.4, 0.42); }
    for (let i = 0; i < n; i++) { const u = w.to[i], v = w.to[(i + 1) % n]; line(u[0], u[1], v[0], v[1], 3, 0.5); }
    // свисающие пыльные нити
    for (let i = 0; i < 6; i++) { const u = at(i * 2 + 1, 0.4 + hash(i, k) * 0.6), len = 12 + hash(k, i) * 30; for (let j = 0; j < len; j++) p.px(Math.round(u[0] + Math.sin(j * 0.16 + i) * 1.6 - X0), Math.round(u[1] + j - Y0), dust, 0.44 * (1 - j / len)); }
  });
}
export const WEB_AT = { x: 220, y: 56 } as const;

/** Густая бирюза в проеме: level 0..1 - сколько налилось. Рисуется на холст с нуля каждый кадр. */
export class PortalPool {
  static readonly S = 1.5;
  readonly w = Math.ceil((P.rx * 2) / PortalPool.S); readonly h = Math.ceil((P.ground - P.y + P.ry) / PortalPool.S);
  private readonly img: ImageData; private readonly mask: Float32Array; private readonly lut: number[] = [];
  constructor(private readonly ctx: CanvasRenderingContext2D) {
    this.img = ctx.createImageData(this.w, this.h); this.mask = new Float32Array(this.w * this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.mask[y * this.w + x] = Math.hypot((x * PortalPool.S - P.rx) / P.rx, (y * PortalPool.S - P.ry) / P.ry);
    for (let i = 0; i < 64; i++) { const v = (i / 63) * 3.999, k = Math.floor(v); this.lut.push(lerpColor(TEAL[k], TEAL[k + 1], v - k)); }
  }
  draw(t: number, level: number): void {
    const { w, h, img, mask, lut } = this, D = img.data, top = h * (1 - level * 1.06);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, m = mask[i], o = i * 4, surf = top + Math.sin(x * 0.12 + t * 2.1) * 2.4 + Math.sin(x * 0.29 - t * 3.3) * 1.1;
      if (m >= 1 || y < surf) { D[o + 3] = 0; continue; }
      // тягучие складки: шум закручен вокруг середины и медленно ползет сам в себя
      const dx = x - w / 2, dy = (y - h * 0.46) * 0.78, r = Math.sqrt(dx * dx + dy * dy), s = 2.6 * Math.exp(-r / 34) + t * 0.16, cs = Math.cos(s), sn = Math.sin(s), u = (dx * cs - dy * sn) / 21 + 40, q = (dx * sn + dy * cs) / 21 + 40;
      const w1 = grain(u + t * 0.12, q), w2 = grain(u + 9, q - t * 0.15), n = grain(u * 1.5 + w1 * 2.6, q * 1.5 + w2 * 2.6 + t * 0.1), fold = 1 - Math.min(1, Math.abs(n - 0.52) * 7);
      let v = 0.2 + n * 0.5 + fold * fold * 0.24 + Math.max(0, 1 - r / 58) * 0.14;
      if (m > 0.94) v += (m - 0.94) * 5; if (y - surf < 2.2 && level < 0.99) v = 0.98;
      const c = lut[Math.max(0, Math.min(63, Math.floor((v + (Pix.bayer(x, y) - 0.5) * 0.05) * 63)))];
      D[o] = c >> 16; D[o + 1] = (c >> 8) & 255; D[o + 2] = c & 255; D[o + 3] = 255;
    }
    this.ctx.putImageData(img, 0, 0);
  }
}

/** Темнота вокруг фонаря: прозрачная середина, к краям почти черно. Ставится серединой на фонарь. */
export function gloomTexture(scene: Phaser.Scene, key: string, rx: number, ry: number, deep: number): void {
  canvasTexture(scene, key, 600, 300, (p) => { for (let y = 0; y < 300; y++) for (let x = 0; x < 600; x++) { const d = Math.hypot((x - 300) * 4 / rx, (y - 150) * 4 / ry), k = Math.max(0, Math.min(1, d)) ** 1.15 * deep; p.px(x, y, 0x020308, Math.floor(k * 24 + Pix.bayer(x, y)) / 24); } });
}

/** Переход: длинная пещера сбоку, без кладки. far - стена, near - тропа и камни спереди. */
export const CAVE = { w: 1500, floor: 330 } as const;
export function passageTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('passage-0')) return;
  const H = VIEW_MAX.bottom - VIEW_MAX.top, part = 500, roof = (x: number): number => 78 + (grain(x / 110, 5) - 0.5) * 70 + (grain(x / 28, 6) - 0.5) * 22, floor = (x: number): number => CAVE.floor - 30 + (grain(x / 70, 8) - 0.5) * 12, wall = (x: number, y: number): number => rock(x, y) * 10 + Math.abs(grain(x / 90, y / 120) - 0.5) * 12;
  for (let k = 0; k < 3; k++) canvasTexture(scene, `passage-${k}`, part, H, (p) => {
    for (let py = 0; py < H; py++) for (let px = 0; px < part; px++) {
      const x = px + k * part, y = py + OY, r = roof(x), f = floor(x); let c: number;
      if (y < r) c = quant(0x050609, 0x1e2027, 0.2 + relief(wall, x, y) * 0.2 + (y > r - 5 ? 0.22 : 0), px, py);
      else if (y > f) {
        const path = y > CAVE.floor - 14 && y < CAVE.floor + 14, q = relief((a, b) => rock(a * 0.6, b * 2.2) * 8, x, y);
        c = quant(0x16181e, 0x6e6e74, (path ? 0.46 : 0.3) + q * 0.3 - Math.max(0, y - 350) / 200, px, py);
        if (y < f + 2) c = shade(c, 0.16);
      } else { const u = (y - r) / (f - r); c = quant(0x0d0f15, 0x565a66, 0.3 + relief(wall, x, y) * 0.28 + (grain(x / 70, y / 50) - 0.5) * 0.3 + Math.sin(u * Math.PI) * 0.12, px, py); }
      p.px(px, py, c);
    }
    // каменные сосульки и столбы
    const spike = (x: number, y: number, h: number, w: number, dir: 1 | -1, s: number): void => { for (let j = 0; j < h; j++) { const q = w * (1 - j / h) ** 1.3 + 0.7 + (grain(j / 5, s) - 0.5) * 1.8; for (let a = -q; a <= q; a++) { const X = Math.round(x + a) - k * part, Y = Math.round(y + dir * j) - OY; if (X >= 0 && X < part) p.px(X, Y, quant(0x0d0f14, 0x565a66, 0.46 - (a / q) * 0.3 + (rock(x + a, y + j) - 0.5) * 0.6 - (dir > 0 ? (1 - j / h) * 0.24 : 0), X, Y)); } } };
    for (let i = 0; i < 46; i++) { const x = i * 34 + hash(i, 41) * 26, big = hash(i, 42) > 0.76; spike(x, roof(x) - 6, big ? 60 + hash(i, 43) * 46 : 14 + hash(i, 43) * 26, big ? 9 : 3.4, 1, i); if (hash(i, 44) > 0.6) spike(x + 12, floor(x + 12) + 7, big ? 46 : 14 + hash(i, 45) * 20, big ? 9 : 5, -1, i + 90); }
    for (let i = 0; i < 60; i++) { const x = hash(i, 51) * CAVE.w, y = CAVE.floor + 18 + hash(i, 52) * 36, r = 2 + hash(i, 53) * 5; for (let b = -r; b <= r * 0.5; b++) for (let a = -r * 1.5; a <= r * 1.5; a++) { const X = Math.round(x + a) - k * part; if (X >= 0 && X < part && (a / (r * 1.5)) ** 2 + (b / r) ** 2 < 0.9) p.px(X, Math.round(y + b - OY), quant(0x15161b, 0x64666e, 0.5 - (b / r) * 0.35 - (a / r) * 0.12, X, Math.round(y + b))); } }
  });
}

const paint = (r: readonly number[], m: Paint['m']): Paint => ({ r: r as unknown as Paint['r'], m });
const MAIL = paint([0x120e14, 0x2c2530, 0x4c4248, 0x74665f, 0xb09c88], 'skin'), GOLD = paint([0x3a2010, 0x6a4418, 0xa87428, 0xdca840, 0xffe89a], 'skin'), ROBE = paint([0x14060e, 0x2c0c18, 0x4c1624, 0x702434, 0x96404a], 'skin');
const BEARD = paint([0x100d16, 0x2c2636, 0x4c445a, 0x736a84, 0xa69cb6], 'fur'), SKIN = paint([0x08070c, 0x16121a, 0x29222c, 0x40363f, 0x5c4e54], 'skin'), STONE = paint([0x14131c, 0x26252f, 0x3c3c48, 0x585866, 0x80808e], 'bark'), BOOT = paint([0x100a0a, 0x241a18, 0x3c2c26, 0x5c4638, 0x7e6450], 'skin');

/** Король спит на спине, головой влево: корона на голове, борода на груди, руки сложены на животе. */
export const SLEEP_KING = { w: 92, h: 40, ground: 37 } as const;
export function sleepingKing(): Fine {
  const r = new Fine(SLEEP_KING.w, SLEEP_KING.h), G = SLEEP_KING.ground;
  // плащ постелен под ним
  r.shape([[9, G - 5], [18, G - 8], [44, G - 7], [68, G - 7], [80, G - 3], [84, G], [60, G + 0.8], [30, G + 0.4], [10, G + 0.9], [5, G - 1]], ROBE, { soft: 3 });
  for (const x of [22, 36, 52, 66]) r.hair([[x, G - 6], [x + 2, G - 3], [x + 1, G]], ROBE.r[0], 1, 0.6, true);
  r.hair([[7, G - 0.6], [30, G - 0.4], [56, G], [82, G - 0.6]], GOLD.r[2], 2, 0.9, true);
  // ноги в сапогах, носки вверх
  for (const [d, b] of [[1.6, -0.14], [0, 0]] as const) {
    r.tube([[54 + d, G - 8], [63 + d, G - 8.4], [71 + d, G - 5]], 5.4, 4.2, MAIL, b); r.blob(63.5 + d, G - 10, 4.2, 3.6, GOLD, { bias: b });
    r.shape([[69 + d, G - 9], [75 + d, G - 9.4], [76.4 + d, G - 15.4], [80 + d, G - 16.4], [81.6 + d, G - 13], [80.4 + d, G - 4], [79 + d, G - 0.6], [71 + d, G - 0.8]], BOOT, { soft: 2.6, bias: b + 0.04 }); r.hair([[70.4 + d, G - 8.8], [71.4 + d, G - 4], [71.6 + d, G - 1]], GOLD.r[3], 2, 0.8, true);
  }
  // бочка-туловище в латах
  r.shape([[25, G - 5], [27, G - 14], [34, G - 20], [44, G - 21.6], [53, G - 18], [58, G - 11], [58, G - 4], [50, G - 1], [32, G - 1]], MAIL, { soft: 8 });
  for (const [x, y] of [[50, 19], [54, 16]] as const) r.hair([[x, G - y], [x + 2.6, G - y / 2], [x + 1.6, G - 2]], MAIL.r[0], 1, 0.7, true);
  r.shape([[47.4, G - 20.9], [50.6, G - 19.6], [54, G - 10], [53.6, G - 1.4], [49.6, G - 1.2], [50.4, G - 10]], GOLD, { soft: 1.6 });
  // голова на полу, шлем и корона: корона обращена влево
  r.shape([[14, G - 1], [11.4, G - 7], [13, G - 14], [19, G - 17.4], [25, G - 15.4], [27, G - 8], [25, G - 1.4]], MAIL, { soft: 5 });
  r.shape([[18, G - 16], [24.6, G - 15.4], [26.6, G - 10.6], [23.4, G - 6.6], [19, G - 7.4], [17.4, G - 11.6]], SKIN, { soft: 3 });
  r.blob(20.6, G - 16.4, 2.2, 2.5, SKIN, { bias: 0.08 }); // лицо и в бою в тени шлема; нос смотрит вверх
  r.hair([[17.2, G - 14.6], [18.2, G - 13.4], [18.4, G - 11.8]], 0x1a0e10, 2); r.hair([[16.4, G - 15.4], [16.9, G - 13.4]], BEARD.r[3], 3); // закрытый глаз и бровь
  for (const [y, h] of [[16.6, 4], [12.6, 5.4], [8, 6.6], [3.6, 5]] as const) r.shape([[13.6, G - y - 2.2], [13.6 - h, G - y], [13.6, G - y + 2.2]], GOLD, { soft: 1.2, sharp: true });
  r.shape([[13, G - 17.6], [16.4, G - 17], [16, G - 8], [16.8, G - 0.4], [12.4, G - 0.4], [11.6, G - 9]], GOLD, { soft: 2 }); r.dot(14.2, G - 12, 1, 0x7a1428); r.dot(13.9, G - 6, 1, 0x7a1428);
  // борода течет по груди
  r.shape([[22, G - 15.6], [26, G - 17.8], [32, G - 20.8], [40, G - 23.4], [46, G - 22.4], [47.6, G - 19.4], [44, G - 16], [36, G - 12.4], [28, G - 7.4], [23, G - 6]], BEARD, { soft: 4 });
  for (const [a, b, c, d] of [[24, 14.6, 45.6, 21.2], [24, 12.4, 43.6, 18.4], [24, 9.6, 39, 14.8]] as const) { r.hair([[a, G - b], [(a + c) / 2, G - (b + d) / 2 - 1.6], [c, G - d]], BEARD.r[0], 1, 0.75, true); r.hair([[a, G - b - 0.6], [(a + c) / 2, G - (b + d) / 2 - 2.2], [c, G - d - 0.5]], BEARD.r[4], 1, 0.5, true); }
  // оплечье и рука: латная кисть лежит на животе; дальняя рука каменная
  r.tube([[44, G - 21], [49, G - 21.4]], 2.4, 2.8, STONE); r.blob(50.4, G - 21, 3, 2.4, STONE);
  r.tube([[31, G - 9], [36, G - 6], [44, G - 11.6]], 3.8, 3.2, MAIL, 0.05); r.shape([[41.4, G - 15.4], [44.6, G - 15.6], [47, G - 10.6], [44.2, G - 8.4]], GOLD, { soft: 1.4 });
  r.blob(47.6, G - 14.4, 3.6, 2.9, MAIL, { bias: 0.14 }); for (const i of [0, 1, 2]) r.hair([[48.6 + i * 0.9, G - 16.6 + i * 1.5], [51 + i * 0.4, G - 15.6 + i * 1.5]], MAIL.r[0], 1, 0.8, true);
  r.blob(29.4, G - 11, 6, 5.2, GOLD, { bias: -0.02 }); r.shape([[26, G - 14], [27.4, G - 19.6], [31, G - 15.2]], GOLD, { soft: 1.2, sharp: true }); r.dot(29.6, G - 10.6, 1.2, 0x8a1a2c); r.hair([[24.4, G - 8.4], [29, G - 6.6], [34.4, G - 8.6]], GOLD.r[0], 1, 0.8, true);
  return r;
}
