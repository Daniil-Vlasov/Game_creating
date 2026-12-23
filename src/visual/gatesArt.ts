import { type EnvPalette, lerpColor, shade } from './palette';
import { GLYPHS, brazier, glyph, pillar, stoneKing } from './depthScenery';
import { Pix, canvasTexture, rng } from './pixelArt';
import { placePalette } from './places';
import { BLEED } from './scenery';

/**
 * Ворота подземелья (v0.13): гномья арка выше человека вчетверо, створки в знаках, которые среди людей понимает только герой, по сторонам каменные короли.
 * Один пиксель арта = 2 пикселя раскладки; холсты закрывают всю видимую область (BLEED).
 */
export const GATE_SCALE = 2;
const W = (BLEED.right - BLEED.left) / 2, H = (BLEED.bottom - BLEED.top) / 2;
const ax = (x: number): number => (x - BLEED.left) / 2, ay = (y: number): number => (y - BLEED.top) / 2;
/** Линия земли, полуширина проема, начало дуги - в раскладке. */
export const GATE = { x: 320, ground: 306, half: 118, spring: 172, top: 60 } as const;
const CX = ax(GATE.x), G = ay(GATE.ground), HW = GATE.half / 2, SP = ay(GATE.spring), TOP = ay(GATE.top);

/** Проем: прямые стороны и стрельчатая дуга. grow - на сколько шире. */
const inside = (x: number, y: number, grow = 0): boolean => {
  const d = Math.abs(x + 0.5 - CX), w = HW + grow, h = SP - TOP + grow;
  if (y > G) return false;
  if (y >= SP) return d < w;
  const t = (SP - y) / h;
  return t < 1 && d < w * Math.pow(1 - t * t, 0.62);
};

export interface GlyphSpot { x: number; y: number; n: number; size: number; /** -1 левая створка, 1 правая, 0 арка. */ side: -1 | 0 | 1 }
/** Где стоят знаки, в порядке загорания: створки снизу вверх, затем дуга от краев к середине. */
export function glyphSpots(): GlyphSpot[] {
  const out: GlyphSpot[] = [];
  let n = 0;
  for (const y of [276, 240, 197, 155, 118]) for (const side of [-1, 1] as const) {
    const wide = y > 130;
    for (const dx of wide ? (y === 240 ? [58, 90] : [32, 82]) : [30]) out.push({ x: GATE.x + side * dx, y, n: (n++ * 7) % GLYPHS, size: 26, side });
  }
  for (const a of [0, 1, 2, 3, 4]) for (const s of a === 4 ? [0] : [-1, 1]) {
    const t = (a / 4) * (Math.PI / 2), w = GATE.half + 16, h = GATE.spring - GATE.top + 15;
    const yy = GATE.spring - Math.sin(t) * h, k = Math.pow(Math.max(0, 1 - Math.sin(t) ** 2), 0.62);
    out.push({ x: GATE.x + s * w * k, y: yy, n: (n++ * 7) % GLYPHS, size: 18, side: 0 });
  }
  return out;
}

export function registerGatesArt(scene: Phaser.Scene): void {
  if (scene.textures.exists('gates-wall')) return;
  const pal: EnvPalette = placePalette(8, 0.72);
  const c = lerpColor(pal.stone, pal.stoneDark, 0.45), dk = shade(c, -0.35), lit = shade(c, 0.22), bronze = 0xa07a3c;

  // за створками: лестница вниз и холодный свет из глубины
  const bw = GATE.half + 8, bh = GATE.ground - GATE.top + 8;
  canvasTexture(scene, 'gates-back', bw, Math.ceil(bh / 2), (p) => {
    const mx = bw / 2, h = p.h;
    for (let y = 0; y < h; y++) for (let x = 0; x < bw; x++) {
      const k = Math.max(0, 1 - Math.hypot((x - mx) / (bw * 0.5), (y - h * 0.62) / (h * 0.55)));
      p.px(x, y, lerpColor(0x05080e, 0x7fa0c0, Math.min(1, Math.floor(k * 9 + Pix.bayer(x, y)) / 10)));
    }
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) pillar(p, mx + s * (18 + i * 11), -8, h - 14 + i * 5, 2 + i, lerpColor(0x4a5c74, 0x10151e, i / 4), { bands: 16 + i * 6 });
    for (let k = 0; k < 9; k++) { const w = 12 + k * 6, y = h - 32 + k * 4; p.rect(mx - w, y, w * 2, 4, lerpColor(0x6a84a0, 0x1c2634, k / 9)); p.rect(mx - w, y, w * 2, 1, lerpColor(0xa8c4dc, 0x3a4a5e, k / 9)); }
  });

  // створка: бронзовые полосы, филенки, кольцо
  for (const side of [-1, 1] as const) canvasTexture(scene, side < 0 ? 'gates-door-l' : 'gates-door-r', HW + 1, G - TOP + 1, (p) => {
    const stone = shade(lerpColor(c, 0x4a5a70, 0.35), -0.16);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const wx = side < 0 ? CX - HW + x : CX + x, wy = TOP + y;
      if (!inside(wx, wy, 1)) continue;
      const u = side < 0 ? p.w - 1 - x : x; // от щели к косяку
      let q = stone;
      if ((x * 7 + y * 13) % 29 === 0) q = shade(q, -0.14); else if ((x * 5 + y * 11) % 37 === 0) q = shade(q, 0.12);
      if (!inside(wx, wy, -3)) q = lerpColor(bronze, dk, 0.45);
      else if (!inside(wx, wy, -4)) q = shade(stone, -0.4);
      if (u < 3) q = u === 0 ? 0x0a0c10 : lerpColor(bronze, stone, u === 1 ? 0.15 : 0.5);
      const band = [18, 62, 104].some((b) => p.h - y >= b && p.h - y < b + 5);
      if (band && u >= 3) { const k = (p.h - y - 18) % 44 % 5; q = lerpColor(bronze, stone, 0.3); if (k === 0) q = shade(q, -0.4); if (k === 4) q = shade(q, 0.3); if (u % 9 === 5 && k === 2) q = shade(bronze, 0.45); }
      p.px(x, y, q);
    }
    // трещина через левую створку: воротам много лет
    if (side < 0) { let x = 14, y = 30; for (let i = 0; i < 46; i++) { if (p.filled(x, y)) { p.px(x, y, 0x10141c); p.px(x + 1, y, shade(stone, 0.2)); } y++; x += [0, 1, 0, -1, 1, 0, 1][i % 7]; } }
    // кольцо
    const rx = side < 0 ? p.w - 11 : 10, ry = p.h - 46;
    for (let a = 0; a < 40; a++) { const t = (a / 40) * Math.PI * 2; p.px(rx + Math.cos(t) * 5, ry + Math.sin(t) * 6, Math.sin(t) < -0.2 ? shade(bronze, 0.35) : bronze); p.px(rx + Math.cos(t) * 4, ry + Math.sin(t) * 5, shade(bronze, -0.4)); }
    p.rect(rx - 2, ry - 8, 5, 4, shade(bronze, 0.1));
  });

  // стена с проемом, короли, колонны, пол
  canvasTexture(scene, 'gates-wall', W, H, (p) => {
    const r = rng(4113), far = shade(c, -0.18);
    for (let y = 0; y < G; y++) for (let x = 0; x < W; x++) {
      if (inside(x, y)) continue;
      const row = Math.floor(y / 13), off = (row % 2) * 15, col = Math.floor((x + off) / 30), fx = (x + off) % 30, fy = y % 13, n = Math.sin(col * 91.7 + row * 47.3) * 43758.5, k = n - Math.floor(n);
      let q = k < 0.3 ? shade(far, -0.1) : k > 0.8 ? shade(far, 0.06) : far;
      if (fy === 0 || fx === 0) q = shade(far, -0.4); else if (fy === 1) q = shade(far, 0.12);
      // обрамление арки
      if (inside(x, y, 15)) { q = c; if (!inside(x, y, 13)) q = lit; else if (inside(x, y, 2)) q = dk; else if (inside(x, y, 3)) q = lerpColor(bronze, c, 0.2); else if (!inside(x, y, 12)) q = lerpColor(bronze, c, 0.45); }
      const shadow = Math.min(0.75, Math.max(0, Math.abs(x - CX) / (W * 0.62)) + Math.max(0, 1 - y / 74) * 0.35);
      p.px(x, y, lerpColor(q, 0x05070c, Math.floor(shadow * 10 + Pix.bayer(x, y)) / 11));
    }
    // пол: ступень и плиты
    for (let y = G; y < H; y++) for (let x = 0; x < W; x++) {
      const s = (y - G + 6) / (H - G), wx = (x - CX) / s, row = Math.floor(7 / s), fx = ((wx + (row % 2) * 24) % 48 + 48) % 48;
      let q = lerpColor(shade(c, -0.22), 0x0a0c12, Math.min(0.8, Math.abs(x - CX) / (W * 0.55)));
      if (fx < 1.4 / s || Math.floor(7 / ((y + 1 - G + 6) / (H - G))) !== row) q = shade(q, -0.4);
      if (y < G + 2) q = lit; else if (y < G + 7) q = shade(c, -0.05); else if (y === G + 7) q = 0x0a0c12;
      p.px(x, y, q);
    }
    for (const s of [-1, 1]) {
      pillar(p, CX + s * 164, -10, G + 4, 13, shade(c, -0.12), { bands: 58 });
      pillar(p, CX + s * 232, s > 0 ? 70 : -10, G + 6, 15, shade(c, -0.32), { broken: s > 0, bands: 58 });
      stoneKing(p, CX + s * 108, G + 5, 118, shade(c, -0.02), false);
    }
    brazier(p, pal, CX + 78, G + 8, 1);
    for (let i = 0; i < 26; i++) { const w = 3 + Math.floor(r() * 9), hh = 2 + Math.floor(r() * 6), x = CX + 150 + (r() - 0.5) * 60, y = G + 6 + r() * 8; p.rect(x, y - hh, w, hh, shade(c, -0.2 + r() * 0.15)); p.rect(x, y - hh, w, 1, lit); }
  });
  for (let n = 0; n < GLYPHS; n++) for (const size of [26, 18]) canvasTexture(scene, `glyph-${size}-${n}`, size / 2 + 4, size / 2 + 4, (p) => glyph(p, 2, 2, size / 2, n, 0xffffff));
}


/**
 * Створки, которые открываются внутрь (v0.13.10): рисунок створок со знаками перекладывается по столбцам в перспективе.
 * Петли на косяках, свободный край уходит вглубь и видна его толщина. draw(угол) - от 0 до PI/2.
 */
export function swingDoors(scene: Phaser.Scene): { key: string; draw: (angle: number) => void } {
  const key = 'gates-swing', w = HW + 1, h = G - TOP + 1, D = 190, eye = h - 34;
  const src = ([-1, 1] as const).map((side) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingEnabled = false;
    g.drawImage(scene.textures.get(side < 0 ? 'gates-door-l' : 'gates-door-r').getSourceImage() as HTMLCanvasElement, 0, 0);
    for (const s of glyphSpots()) if (s.side === side) { const t = scene.textures.get(`glyph-${s.size}-${s.n}`).getSourceImage() as HTMLCanvasElement; g.drawImage(t, Math.round((s.x - (side < 0 ? GATE.x - GATE.half : GATE.x)) / 2 - t.width / 2), Math.round(h - (GATE.ground - s.y) / 2 - t.height / 2)); }
    return g.getImageData(0, 0, w, h).data;
  });
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w * 2, h)!, ctx = tex.getContext(), img = ctx.createImageData(w * 2, h), out = img.data;
  const draw = (angle: number): void => {
    out.fill(0);
    const sn = Math.sin(angle), cs = Math.cos(angle), end = D / (D + (w - 1) * sn), tip = (-w + (w - 1) * cs) * end, thick = Math.round(5 * sn * end);
    for (let i = 0; i < w; i++) {
      const sx = i - w, u = (sx * D + w * D) / (D * cs - sx * sn), edge = sx > tip;
      if (edge && sx > tip + thick) continue;
      const uu = edge ? w - 1 : Math.max(0, Math.min(w - 1, u)), k = D / (D + uu * sn), dim = edge ? 0.8 : 1 - sn * (0.3 + 0.3 * (uu / w));
      for (const side of [0, 1]) {
        const data = src[side], ux = Math.round(side ? w - 1 - uu : uu), ox = side ? w * 2 - 1 - i : i;
        for (let y = 0; y < h; y++) {
          const sy = Math.round(eye + (y - eye) / k);
          if (sy < 0 || sy >= h) continue;
          const a = (sy * w + (edge ? (side ? 4 : w - 5) : ux)) * 4, o = (y * w * 2 + ox) * 4;
          if (!data[a + 3]) continue;
          // торец створки: камень с бронзовой кромкой, на него падает свет снизу
          const m = edge ? (sx - tip < 1 ? 1.25 : 0.62) : dim;
          out[o] = data[a] * m; out[o + 1] = data[a + 1] * m; out[o + 2] = data[a + 2] * m + (edge ? 14 : 0); out[o + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    tex.refresh();
  };
  draw(0);
  return { key, draw };
}
