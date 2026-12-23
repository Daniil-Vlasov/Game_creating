import type Phaser from 'phaser';
import { type EnvPalette, lerpColor, shade } from './palette';
import { pillar } from './depthScenery';
import { Pix, canvasTexture, rng } from './pixelArt';
import { placePalette } from './places';
import { BLEED } from './scenery';

/**
 * Кузница гномов (v0.13.2): в стену вырублено лицо каменного мастера, вместо рта - горн. Перед ним наковальня,
 * справа хвостовой молот на оси, у стены полка. Один пиксель арта = 2 пикселя раскладки.
 */
export const FORGE_SCALE = 2;
const W = (BLEED.right - BLEED.left) / 2, H = (BLEED.bottom - BLEED.top) / 2;
const ax = (x: number): number => Math.round((x - BLEED.left) / 2), ay = (y: number): number => Math.round((y - BLEED.top) / 2);
/** Середина лица, пол, устье горна, глаза, верх наковальни, ось молота, полка - в раскладке. */
export const MASTER = { x: 320, ground: 300, mouthY: 232, eyeY: 130, eyeDx: 42, anvilTop: 304, pivotX: 462, pivotY: 264, shelfY: 214, shelfX: 556 } as const;
const CX = ax(MASTER.x), G = ay(MASTER.ground);

export function registerForgeArt(scene: Phaser.Scene): void {
  if (scene.textures.exists('forge-wall')) return;
  const pal: EnvPalette = placePalette(9, 0.8);
  const c = lerpColor(pal.stone, pal.stoneDark, 0.4), warm = 0xff8a3a, bronze = 0xa87838;

  canvasTexture(scene, 'forge-wall', W, H, (p) => {
    const r = rng(733), far = shade(c, -0.24);
    // кладка, согретая горном
    for (let y = 0; y < G; y++) for (let x = 0; x < W; x++) {
      const row = Math.floor(y / 12), off = (row % 2) * 14, col = Math.floor((x + off) / 28), fx = (x + off) % 28, fy = y % 12, n = Math.sin(col * 71.3 + row * 37.9) * 43758.5, k = n - Math.floor(n);
      let q = k < 0.3 ? shade(far, -0.1) : k > 0.82 ? shade(far, 0.07) : far;
      if (fy === 0 || fx === 0) q = shade(far, -0.42); else if (fy === 1) q = shade(far, 0.1);
      const heat = Math.max(0, 1 - Math.hypot((x - CX) / 130, (y - ay(MASTER.mouthY)) / 95));
      q = lerpColor(q, warm, Math.floor(heat * 0.45 * 12 + Pix.bayer(x, y)) / 12);
      const dark = Math.min(0.78, Math.abs(x - CX) / (W * 0.6) + Math.max(0, 1 - y / 60) * 0.4);
      p.px(x, y, lerpColor(q, 0x07060b, Math.floor(dark * 10 + Pix.bayer(x, y)) / 11));
    }
    // пол
    for (let y = G; y < H; y++) for (let x = 0; x < W; x++) {
      const s = (y - G + 7) / (H - G), wx = (x - CX) / s, row = Math.floor(6 / s), fx = ((wx + (row % 2) * 22) % 44 + 44) % 44;
      let q = lerpColor(shade(c, -0.2), 0x09080e, Math.min(0.82, Math.abs(x - CX) / (W * 0.5)));
      if (fx < 1.3 / s || Math.floor(6 / ((y + 1 - G + 7) / (H - G))) !== row) q = shade(q, -0.38);
      const heat = Math.max(0, 1 - Math.hypot((x - CX) / 96, (y - G) / 40));
      q = lerpColor(q, warm, Math.floor(heat * 0.5 * 10 + Pix.bayer(x, y)) / 10);
      if (y === G) q = shade(q, 0.3);
      p.px(x, y, q);
    }
    for (const s of [-1, 1]) {
      pillar(p, CX + s * 150, -10, G + 3, 12, shade(c, -0.18), { bands: 52 });
      pillar(p, CX + s * 226, s < 0 ? 60 : -10, G + 5, 14, shade(c, -0.36), { broken: s < 0, bands: 52 });
    }
    drawFace(p, c, bronze);
    // цепи под потолком и крюки
    for (const [x, len] of [[CX - 104, 52], [CX - 92, 34], [CX + 108, 26]] as const) {
      for (let y = 0; y < len; y++) if (y % 4 < 3) { p.px(x + (y % 8 < 4 ? 0 : 1), y, 0x5a5a66); p.px(x + (y % 8 < 4 ? 1 : 0), y, 0x2a2a32); }
      p.rect(x - 2, len, 5, 1, 0x6a6a76); p.rect(x + 2, len, 1, 5, 0x6a6a76); p.rect(x - 1, len + 5, 3, 1, 0x6a6a76);
    }
    // полка из плиты на двух скобах
    const sx = ax(MASTER.shelfX), sy = ay(MASTER.shelfY);
    p.rect(sx - 44, sy, 88, 5, shade(c, 0.12)); p.rect(sx - 44, sy, 88, 1, shade(c, 0.4)); p.rect(sx - 44, sy + 5, 88, 2, 0x0a0a10, 0.7);
    for (const d of [-34, 32]) { p.rect(sx + d, sy + 5, 4, 7, bronze); p.rect(sx + d, sy + 5, 1, 7, shade(bronze, 0.4)); }
    // щебень и слитки у стены
    for (let i = 0; i < 22; i++) { const w = 3 + Math.floor(r() * 8), h = 2 + Math.floor(r() * 5), x = CX - 186 + r() * 66, y = G + 4 + r() * 8; p.rect(x, y - h, w, h, shade(c, -0.25 + r() * 0.15)); p.rect(x, y - h, w, 1, shade(c, 0.1)); }
    for (const [x, y] of [[-118, 6], [-104, 7], [-111, 1]] as const) { p.rect(CX + x, G + y, 13, 5, bronze); p.rect(CX + x, G + y, 13, 1, shade(bronze, 0.5)); p.rect(CX + x + 12, G + y, 1, 5, shade(bronze, -0.4)); }
  });

  // наковальня: рог влево, тумба
  canvasTexture(scene, 'forge-anvil', 74, 34, (p) => {
    const m = 0x5c626e, l = 0xa4acba, d = 0x2c3038;
    for (let x = 0; x < 22; x++) { const h = Math.round(2 + (x / 22) * 6); p.rect(x, 3, 1, h, x < 3 ? l : m); p.px(x, 3, l); p.px(x, 2 + h, d); }
    p.rect(22, 1, 48, 10, m); p.rect(22, 1, 48, 2, l); p.rect(22, 10, 48, 1, d); p.rect(69, 1, 1, 10, d); p.rect(60, 3, 3, 3, d);
    p.rect(32, 11, 26, 8, shade(m, -0.2)); p.rect(32, 11, 2, 8, m); p.rect(56, 11, 2, 8, d);
    p.rect(24, 19, 42, 6, m); p.rect(24, 19, 42, 1, l); p.rect(24, 24, 42, 1, d);
    p.rect(20, 25, 50, 9, shade(c, -0.1)); p.rect(20, 25, 50, 1, shade(c, 0.3)); for (const x of [32, 45, 58]) p.rect(x, 26, 1, 8, shade(c, -0.45));
  });

  // хвостовой молот: ось справа, боек слева
  canvasTexture(scene, 'forge-hammer', 88, 34, (p) => {
    p.rect(18, 9, 66, 7, 0x5a3c26); p.rect(18, 9, 66, 1, 0x8a6240); p.rect(18, 15, 66, 1, 0x2a1a10);
    for (const x of [34, 52, 68]) { p.rect(x, 8, 4, 9, bronze); p.rect(x, 8, 1, 9, shade(bronze, 0.4)); }
    p.rect(2, 2, 18, 24, 0x6a707c); p.rect(2, 2, 18, 2, 0xa8b0be); p.rect(2, 2, 2, 24, 0x8a92a0); p.rect(18, 4, 2, 22, 0x343842); p.rect(0, 26, 22, 6, 0x4c525e); p.rect(0, 26, 22, 1, 0xa8b0be); p.rect(0, 31, 22, 1, 0x20242c);
    p.rect(7, 9, 8, 8, bronze); p.rect(9, 11, 4, 4, 0x2a1a10);
    p.circle(80, 12, 7, 0x4a4e5a); p.circle(80, 12, 4, bronze); p.circle(80, 12, 1.5, 0x1a1a20);
  });
  // стойка под осью
  canvasTexture(scene, 'forge-post', 30, 44, (p) => {
    for (let y = 0; y < 44; y++) { const w = 8 + Math.floor(y / 5); p.rect(15 - w, y, w * 2, 1, y < 2 ? shade(c, 0.3) : shade(c, -0.12 - (y % 11 === 0 ? 0.3 : 0))); p.px(15 - w, y, shade(c, 0.2)); p.px(14 + w, y, shade(c, -0.5)); }
  });
}

/** Лицо каменного мастера: шлем, брови, глазницы, нос, усы и борода прядями; рот - устье горна. */
function drawFace(p: Pix, c: number, bronze: number): void {
  const hi = shade(c, 0.28), md = shade(c, 0.05), dk = shade(c, -0.3), bk = shade(c, -0.55);
  const top = ay(34), eyeY = ay(MASTER.eyeY), mouth = ay(MASTER.mouthY), half = (y: number): number => {
    if (y < ay(84)) return 62 - Math.pow((ay(84) - y) / (ay(84) - top), 2) * 30;
    return y < mouth ? 62 : 62 + ((y - mouth) / (G - mouth)) * 14;
  };
  for (let y = top; y < G; y++) {
    const w = Math.round(half(y));
    for (let x = -w; x <= w; x++) {
      const u = x / w, side = Math.abs(u);
      let q = lerpColor(md, dk, Math.floor(Math.max(0, side * 1.1 - 0.25 + (u > 0 ? 0.12 : 0)) * 8 + Pix.bayer(CX + x, y)) / 9);
      if (side > 0.975) q = bk;
      if ((x * 7 + y * 13) % 41 === 0) q = shade(q, -0.14);
      p.px(CX + x, y, q);
    }
  }
  // шлем: обод и гребень
  const rim = ay(96);
  for (let x = -64; x <= 64; x++) { const y = rim + Math.round(Math.pow(Math.abs(x) / 64, 2) * 4); p.rect(CX + x, y, 1, 7, lerpColor(bronze, bk, Math.abs(x) / 100)); p.px(CX + x, y, shade(bronze, 0.4)); p.px(CX + x, y + 7, bk); if ((x + 64) % 16 === 8) p.rect(CX + x - 1, y + 2, 3, 3, shade(bronze, 0.35)); }
  for (let y = top - 4; y < rim + 3; y++) { p.rect(CX - 5, y, 10, 1, md); p.px(CX - 5, y, hi); p.px(CX + 4, y, bk); if ((y - top) % 9 === 0) p.rect(CX - 5, y, 10, 1, dk); }
  for (const s of [-1, 1]) {
    // надбровье нависает над глазницей
    for (let i = 0; i < 40; i++) { const x = CX + s * (6 + i), y = eyeY - 11 + Math.round(Math.pow((i - 14) / 14, 2) * 1.6); p.rect(x, y, 1, 7, i % 6 === 0 ? dk : hi); p.px(x, y + 7, bk); }
    // глазница: темная, внутри узкий глаз (свет кладет сцена)
    for (let y = 0; y < 13; y++) for (let i = 0; i < 26; i++) { const e = Math.hypot((i - 13) / 13, (y - 6) / 7); if (e < 1) p.px(CX + s * (8 + i), eyeY - 5 + y, lerpColor(0x07060b, bk, Math.max(0, e - 0.6) * 1.6)); }
    p.rect(CX + s * 21 - 6, eyeY, 12, 3, 0x3a2a24);
    // скула и щека
    for (let i = 0; i < 26; i++) { const x = CX + s * (20 + i), y = eyeY + 18 + Math.round(i * 0.35); p.rect(x, y, 1, 3, hi); p.rect(x, y + 3, 1, 2, dk); }
  }
  // нос
  for (let y = 0; y < 30; y++) { const w = 4 + Math.round((y / 30) * 8); p.rect(CX - w, eyeY - 4 + y, w * 2, 1, md); p.rect(CX - w, eyeY - 4 + y, 2, 1, hi); p.rect(CX + w - 3, eyeY - 4 + y, 3, 1, bk); }
  p.rect(CX - 11, eyeY + 25, 22, 2, bk);
  // устье горна: арка с раскаленным нутром
  const mw = 34, mt = mouth - 22, mb = G - 1;
  const open = (x: number, y: number, g: number): boolean => { const w = mw + g; if (y > mb) return false; return y >= mt + 14 ? Math.abs(x) < w : Math.hypot(x / w, (mt + 14 - y) / (14 + g)) < 1; };
  // усы и борода прядями вокруг устья
  for (let y = mt - 8; y < G; y++) for (let x = -76; x <= 76; x++) {
    if (open(x, y, 0) || Math.abs(x) > half(y) - 1) continue;
    const near = open(x, y, 4), wave = Math.floor((Math.abs(x) + Math.sin(y / 9) * 2) / 5);
    if (Math.abs(x) + (y - mt) * 0.6 < 26 && y < mt + 2) continue;
    const f = ((Math.abs(x) + Math.sin(y / 9) * 2) % 5 + 5) % 5;
    p.px(CX + x, y, near ? (open(x, y, 2) ? lerpColor(0xffa050, dk, 0.35) : lerpColor(0xff8a3a, md, 0.6)) : f < 1 ? bk : f < 2 ? hi : wave % 2 ? md : shade(md, -0.12));
  }
  for (let y = mt; y <= mb; y++) for (let x = -mw; x <= mw; x++) {
    if (!open(x, y, 0)) continue;
    const k = Math.max(0, 1 - Math.hypot(x / (mw * 0.95), (y - mb) / (mb - mt)));
    p.px(CX + x, y, lerpColor(0x3a0c08, 0xffc050, Math.floor(Math.min(1, k * 1.25) * 9 + Pix.bayer(CX + x, y)) / 10));
  }
  // решетка зубами
  for (const x of [-24, -12, 0, 12, 24]) { const h = 8 + (Math.abs(x) < 6 ? 0 : 3); for (let y = 0; y < h; y++) if (open(x, mt + y + 1, 0)) p.rect(CX + x - 2, mt + y + 1, 4, 1, y === h - 1 ? bk : lerpColor(c, 0xff8a3a, 0.25)); }
  // трещина через лоб
  let x = CX - 30, y = top + 8; for (let i = 0; i < 34; i++) { p.px(x, y, bk); p.px(x + 1, y, hi); y++; x += [0, -1, 0, 1, 0, -1, -1][i % 7]; }
}
