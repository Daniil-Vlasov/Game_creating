import Phaser from 'phaser';
import { Pix, canvasTexture } from './pixelArt';
import { lerpColor, shade } from './palette';

/**
 * Карты рун v0.8.1 — «табличка из базальта в кованой оправе» (дарк-фэнтези).
 * Та же раскладка, что у прежней каменной таблички (CARD_LAYOUT): плашка Силы → гнездо знака → подпись стихии →
 * строка свойства → лента имени. Всё рисуется в целевом размере (1 px текстуры = 1 игровой пиксель), без шума:
 * знаки стихий и руны-насечки — ручные карты пикселей, камень — ровные тона с упорядоченным дизерингом.
 * Яркие акценты — только свечение стихии в гнезде и раскалённая эмаль плашки. Редкость — металл оправы (оверлей).
 */

/** Карта руны: 56×84 — рука из 8 карт помещается в 640 по ширине (шаг 62). */
export const CARD_W = 56;
export const CARD_H = 84;
/** Мини-карта (выбор руны из колоды): 40×52. */
export const MINI_W = 40;
export const MINI_H = 52;
/** Раскладка лица карты (координаты от верхнего левого угла текстуры). */
export const CARD_LAYOUT = {
  headerTop: 4, headerH: 18, // плашка Силы
  socketY: 35, socketR: 11, // гнездо иконки стихии
  captionY: 52, // подпись стихии
  propY: 62, // зона «свойства руны» (v0.4)
  ribbonTop: 69, ribbonH: 12, // лента имени
};
/** Мини-руна: центр гнезда и плашка Силы. */
export const MINI_LAYOUT = { plaqueY: 5, plaqueH: 16, socketY: 36, socketR: 10 };

const OUT = 0x08060a; // контур
const DEEP = 0x0e0b10; // глубокая тень / вырезанная канавка
/** Базальт: три тона сверху вниз + скол-блик. */
const BASALT = { top: 0x3a3640, mid: 0x2e2a33, low: 0x221f27, chip: 0x4c4754 };

interface Metal { hi: number; mid: number; lo: number }
/** Металл оправы по редкости — приглушённый, без радуги. */
export const TRIM_METAL: Record<string, Metal> = {
  common: { hi: 0x7a7582, mid: 0x4a4652, lo: 0x28252e }, // чёрное железо
  uncommon: { hi: 0x8e9a70, mid: 0x5a6646, lo: 0x2e3624 }, // бронза с патиной
  rare: { hi: 0x8ea6c6, mid: 0x4c6286, lo: 0x26324a }, // воронёная сталь
  epic: { hi: 0xa486c2, mid: 0x5e467a, lo: 0x30243f }, // аметистовое железо
  legendary: { hi: 0xe6c674, mid: 0xa47e32, lo: 0x56401a }, // старое золото
  cursed: { hi: 0xb04848, mid: 0x6a1a22, lo: 0x30080e }, // кровавое железо
};

// ---------------------------------------------------------------- знаки стихий 15×15 (ручные карты)
// 17×17. o — контур, d — тень, m — средний тон, l — светлый, h — раскалённое ядро
const SIGNS: Record<string, { rows: string[]; pal: Record<string, number> }> = {
  fire: {
    rows: [
      '........o........',
      '.......olo.......',
      '.......olo.......',
      '......olmo.....o.',
      '......olmdo...odo',
      '.....olllmo..omdo',
      '....ollhlmdo.omdo',
      '....olhhlmmdoomdo',
      '...olhhhlmmmdmmdo',
      '...olhhhhlmmmmdo.',
      '..olhhhhhlmmmmdo.',
      '..olhhhhhhlmmmdo.',
      '..ollhhhhhlmmmdo.',
      '..ollhhhhllmmddo.',
      '...olllllmmmddo..',
      '....oddmmmmddo...',
      '.....ooooooooo...',
    ],
    pal: { o: 0x2a0806, d: 0x8a1e0c, m: 0xd8521c, l: 0xf8a034, h: 0xffeaa8 },
  },
  air: {
    rows: [
      '.................',
      '.................',
      '.................',
      '...........oo....',
      '..........ollo...',
      '.........omoolo..',
      '.oooooooooooolo..',
      'olllllllllllmo...',
      '.oooooooooooo....',
      '.....ommmmo......',
      '.ooooooooooooo...',
      'ohhhhhhhhhhhhlo..',
      '.ooooooooooooolo.',
      '..omllllllllldo..',
      '...ooooooooooo...',
      '.................',
      '.................',
    ],
    pal: { o: 0x0c2230, d: 0x3a7a96, m: 0x6ab0d0, l: 0xa8def2, h: 0xf0fcff },
  },
  earth: {
    rows: [
      '.................',
      '......o..........',
      '.....oho.........',
      '.....oho.........',
      '....ohlmo...o....',
      '....ohlmo..olo...',
      '...ohllmdo.olo...',
      '...ohlmmdoomldo..',
      '..ohllmmddmmlddo.',
      '..ohllmmddmmlddo.',
      '.ollllmmdddmmlddo',
      '.ollllmmdddmmlddo',
      'olllllmmddddmlddo',
      'ollmllmmddddmmddo',
      '.ooooooooooooooo.',
      '.................',
      '.................',
    ],
    pal: { o: 0x1c1208, d: 0x5a3a18, m: 0x8e6632, l: 0xc49c5a, h: 0xf2dca0 },
  },
  water: {
    rows: [
      '........o........',
      '.......olo.......',
      '.......olo.......',
      '......olmmo......',
      '......olmmo......',
      '.....olhlmmo.....',
      '....olhlmmmdo....',
      '....olhlmmmdo....',
      '...olhlmmmmmdo...',
      '...olhlmmmmmdo...',
      '..ollhlmmmmmmdo..',
      '..olllmmmmmmmdo..',
      '..ollmmmmmmlmdo..',
      '..olmmmmmmlmddo..',
      '...ommmmmmmddo...',
      '....oddmmmddo....',
      '.....ooooooo.....',
    ],
    pal: { o: 0x081a3a, d: 0x1c4a96, m: 0x3a7ad8, l: 0x86baf4, h: 0xe0f2ff },
  },
};

// ---------------------------------------------------------------- руны-насечки 3×5
const GLYPHS: string[][] = [
  ['x.x', 'xx.', 'x.x', 'x..', 'x..'], // феху
  ['x.x', 'x.x', '.x.', '.x.', '.x.'], // альгиз
  ['xx.', 'x.x', 'xx.', 'x.x', 'x.x'], // райдо
  ['.x.', 'x.x', '.x.', '.x.', '.x.'], // тейваз
  ['x..', 'xx.', 'x.x', 'xx.', 'x..'], // турисаз
];

function drawMap(p: Pix, x0: number, y0: number, rows: readonly string[], pal: Record<string, number>): void {
  rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) { const c = pal[row[x]]; if (c !== undefined) p.px(x0 + x, y0 + y, c); } });
}

/** Вырезанная руна: канавка + тлеющее дно цвета стихии, блик кромки снизу. */
function carveGlyph(p: Pix, x0: number, y0: number, g: string[], glow: number): void {
  g.forEach((row, y) => {
    for (let x = 0; x < 3; x++) if (row[x] === 'x') {
      p.px(x0 + x, y0 + y, glow);
      if (g[y + 1]?.[x] !== 'x') p.px(x0 + x, y0 + y + 1, BASALT.chip);
    }
  });
}

/** Расстояние до края силуэта (4-связно, 0 = вне) для таблички со срезанными углами. */
function depthMap(W: number, H: number, cut = 3): Int16Array {
  const d = new Int16Array(W * H);
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && Math.min(x, W - 1 - x) + Math.min(y, H - 1 - y) >= cut;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[y * W + x] = inside(x, y) ? 999 : 0;
  for (let pass = 0; pass < 8; pass++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!d[i]) continue;
    const n = Math.min(x > 0 ? d[i - 1] : 0, x < W - 1 ? d[i + 1] : 0, y > 0 ? d[i - W] : 0, y < H - 1 ? d[i + W] : 0);
    d[i] = Math.min(d[i], n + 1);
  }
  return d;
}

/**
 * Оправа: контур, кованая полоса 2 px (свет сверху-слева), внутренняя тень; угловые скобы с заклёпками.
 * trimOnly — рисовать только металл редкости (оверлей поверх базовой карты).
 */
function ironFrame(p: Pix, W: number, H: number, m: Metal, trimOnly: boolean): void {
  const d = depthMap(W, H);
  const lit = (x: number, y: number) => x + y < (W + H) / 2 ? (y < 3 || x < 3) : !(y > H - 4 || x > W - 4);
  if (!trimOnly) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = d[y * W + x];
      if (k === 1) p.px(x, y, OUT);
      else if (k === 2 || k === 3) {
        const L = lit(x, y);
        let c = k === 2 ? (L ? m.hi : m.mid) : (L ? m.mid : m.lo);
        // кованые вмятины: редкие тёмные штрихи вдоль полосы
        if (k === 3 && (x * 7 + y * 3) % 23 === 0) c = m.lo;
        p.px(x, y, c);
      } else if (k === 4) p.px(x, y, DEEP);
    }
  }
  // угловые скобы: L-пластины (толщина 4, плечо 11) с контуром и заклёпкой
  const arm = 11, th = 5;
  const inBracket = (x: number, y: number) => {
    const cx = Math.min(x, W - 1 - x), cy = Math.min(y, H - 1 - y);
    return d[y * W + x] > 0 && ((cx < th && cy < arm) || (cy < th && cx < arm));
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inBracket(x, y)) continue;
    const k = d[y * W + x];
    const edge = !inBracket(x - 1, y) || !inBracket(x + 1, y) || !inBracket(x, y - 1) || !inBracket(x, y + 1);
    if (k === 1) p.px(x, y, OUT);
    else if (edge) p.px(x, y, OUT);
    else {
      const L = lit(x, y);
      p.px(x, y, k === 2 ? (L ? m.hi : m.mid) : L ? m.mid : shade(m.lo, 0.1));
    }
  }
  const rivet = (x: number, y: number) => { p.px(x, y, m.hi); p.px(x + 1, y, m.mid); p.px(x, y + 1, m.mid); p.px(x + 1, y + 1, OUT); };
  rivet(2, 2); rivet(W - 4, 2); rivet(2, H - 4); rivet(W - 4, H - 4);
  // заклёпки по бокам — на середине высоты
  rivet(1, (H >> 1) - 1); rivet(W - 3, (H >> 1) - 1);
}

/** Базальтовое поле внутри оправы: ровный тон (без шума), тень под оправой, сколы-блики по заданным местам. */
function basaltFace(p: Pix, W: number, H: number, tint: number, chips: [number, number, number][]): void {
  const mid = lerpColor(BASALT.mid, tint, 0.07);
  p.rect(4, 4, W - 8, H - 8, mid);
  // внутренняя тень под оправой сверху и слева, отсвет снизу и справа
  p.rect(4, 4, W - 8, 1, shade(mid, -0.45)); p.rect(4, 4, 1, H - 8, shade(mid, -0.35));
  p.rect(5, H - 5, W - 9, 1, shade(mid, 0.12)); p.rect(W - 5, 5, 1, H - 9, shade(mid, 0.08));
  // сколы: короткая канавка + блик кромки снизу (ручные места)
  for (const [x, y, len] of chips) for (let i = 0; i < len; i++) { p.px(x + i, y + (i >> 1), DEEP); p.px(x + i, y + (i >> 1) + 1, BASALT.chip); }
}

/**
 * Плашка Силы: кованая рамка + раскалённая эмаль. Сверху — остывшая корка, к низу — жар углей;
 * один ряд дизеринга на стыке тонов, жилки жара (ручные точки) между числом и камнем цены.
 */
function emberPlaque(p: Pix, x: number, y: number, w: number, h: number, el: number, veins: boolean): void {
  p.rect(x - 1, y - 1, w + 2, h + 2, OUT);
  const crust = lerpColor(el, 0x0a0406, 0.74), ash = lerpColor(el, 0x0a0406, 0.48), hot = shade(el, 0.3), core = shade(el, 0.7);
  const bands: [number, number, number][] = [ // [до доли высоты, тон, тон-дизеринг]
    [0.07, shade(crust, -0.4), -1], [0.6, crust, -1], [0.67, crust, ash], [0.8, ash, -1], [0.86, ash, el], [0.93, el, -1], [1.01, hot, -1],
  ];
  for (let yy = 0; yy < h; yy++) {
    const t = (yy + 0.5) / h;
    const [, c1, c2] = bands.find(([lim]) => t < lim)!;
    for (let xx = 0; xx < w; xx++) p.px(x + xx, y + yy, c2 >= 0 && (xx + yy) % 2 === 0 ? c2 : c1);
  }
  for (let xx = 3; xx < w - 2; xx += 7) p.px(x + xx, y + h - 1, core);
  if (veins) {
    // трещины в корке: жар пробивается снизу вверх (ручные точки)
    const v: [number, number][] = [[21, 12], [21, 11], [22, 10], [22, 9], [27, 12], [28, 11], [28, 10], [29, 9], [30, 9], [30, 8]];
    for (const [vx, vy] of v) if (vy < h) p.px(x + vx, y + vy, vy >= h - 4 ? hot : shade(el, 0.1));
  }
  // кромка рамки плашки: блик снизу (на камне)
  p.rect(x - 1, y + h + 1, w + 2, 1, BASALT.chip);
}

/** Гнездо знака: ореол на камне, кованый безель (металл редкости) с 4 заклёпками, светящееся дно, знак стихии. */
function socket(p: Pix, cx: number, cy: number, r: number, el: number, sign: string, m: Metal, trimOnly: boolean): void {
  if (!trimOnly) {
    // ореол: ступенчатые кольца с упорядоченным дизерингом
    for (let y = -r - 6; y <= r + 6; y++) for (let x = -r - 6; x <= r + 6; x++) {
      const dd = Math.hypot(x, y);
      if (dd > r + 1.5 && dd < r + 6 && Pix.bayer(cx + x, cy + y) < (1 - (dd - r - 1.5) / 4.5) * 0.5) p.px(cx + x, cy + y, el, 0.22);
    }
    const well = 0x0c0a0f, warm = lerpColor(el, well, 0.62), glow = lerpColor(el, well, 0.3);
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const dd = Math.hypot(x, y) / (r - 1);
      if (dd >= 1) continue;
      p.px(cx + x, cy + y, dd < 0.5 ? glow : dd < 0.8 ? warm : well);
    }
    const s = SIGNS[sign];
    if (s) drawMap(p, cx - 8, cy - 8, s.rows, s.pal);
  }
  for (let y = -r - 2; y <= r + 2; y++) for (let x = -r - 2; x <= r + 2; x++) {
    const dd = Math.hypot(x, y);
    const L = x + y < 0;
    if (dd >= r - 1 && dd < r) p.px(cx + x, cy + y, L ? OUT : m.lo); // внутренняя кромка
    else if (dd >= r && dd < r + 1) p.px(cx + x, cy + y, L ? m.hi : m.mid);
    else if (dd >= r + 1 && dd < r + 2) p.px(cx + x, cy + y, L ? m.mid : m.lo);
    else if (dd >= r + 2 && dd < r + 2.6) p.px(cx + x, cy + y, OUT);
  }
  // заклёпки безеля по диагоналям
  const q = Math.round((r + 1) * 0.707);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = cx + sx * q - (sx > 0 ? 1 : 0), y = cy + sy * q - (sy > 0 ? 1 : 0);
    p.px(x, y, m.hi); p.px(x + 1, y, m.mid); p.px(x, y + 1, m.mid); p.px(x + 1, y + 1, OUT);
  }
}

const SIGN_OF: Record<string, string> = { fire: 'fire', air: 'air', earth: 'earth', water: 'water' };

/** Лицо руны 56×84. */
function cardFace(p: Pix, el: string, elColor: number, m: Metal, trimOnly: boolean): void {
  const W = CARD_W, H = CARD_H, L = CARD_LAYOUT;
  if (!trimOnly) {
    basaltFace(p, W, H, elColor, [[40, 50, 4], [8, 60, 3], [44, 63, 3]]);
    // руны-насечки по бокам гнезда, тлеющие цветом стихии
    const g = lerpColor(elColor, DEEP, 0.35);
    carveGlyph(p, 7, 27, GLYPHS[0], g); carveGlyph(p, 7, 36, GLYPHS[2], g);
    carveGlyph(p, 46, 39, GLYPHS[1], g);
    // подпись стихии: утопленная полоса
    p.rect(6, L.captionY - 6, W - 12, 1, DEEP);
    p.rect(6, L.captionY - 5, W - 12, 11, lerpColor(BASALT.low, elColor, 0.06));
    // строка свойства: двойная канавка
    p.rect(6, L.propY - 6, W - 12, 1, DEEP); p.rect(6, L.propY - 5, W - 12, 1, BASALT.chip);
    p.rect(6, L.propY + 5, W - 12, 1, DEEP); p.rect(6, L.propY + 6, W - 12, 1, BASALT.chip);
    emberPlaque(p, 6, L.headerTop + 2, W - 12, L.headerH - 2, elColor, true);
  }
  ironFrame(p, W, H, m, trimOnly);
  if (!trimOnly) {
    // лента имени: кованая полоса, сливается с нижней оправой
    const rt = L.ribbonTop, base = lerpColor(0x1e1b22, elColor, 0.12);
    p.rect(4, rt - 1, W - 8, 1, OUT);
    p.rect(4, rt, W - 8, 1, shade(base, 0.35));
    p.ditherV(4, rt + 1, W - 8, L.ribbonH - 2, shade(base, 0.08), shade(base, -0.25));
    p.rect(4, rt + L.ribbonH - 1, W - 8, 1, OUT);
  }
  // заклёпки ленты — металл редкости
  for (const x of [6, W - 8]) { p.px(x, L.ribbonTop + 5, m.hi); p.px(x + 1, L.ribbonTop + 5, m.mid); p.px(x, L.ribbonTop + 6, m.mid); p.px(x + 1, L.ribbonTop + 6, OUT); }
  socket(p, W / 2, L.socketY, L.socketR, elColor, SIGN_OF[el], m, trimOnly);
}

/** Мини-руна 40×52: оправа, плашка Силы, гнездо со знаком. */
function miniFace(p: Pix, el: string, elColor: number, m: Metal, trimOnly: boolean): void {
  const W = MINI_W, H = MINI_H, M = MINI_LAYOUT;
  if (!trimOnly) {
    basaltFace(p, W, H, elColor, [[30, 45, 3], [7, 47, 2]]);
    emberPlaque(p, 6, M.plaqueY, W - 12, M.plaqueH, elColor, false);
  }
  ironFrame(p, W, H, m, trimOnly);
  socket(p, W / 2, M.socketY, M.socketR, elColor, SIGN_OF[el], m, trimOnly);
}

/** Рубашка: базальт в кованой оправе, медальон с тлеющим полумесяцем тропы, руны по кругу. */
function cardBack(p: Pix): void {
  const W = CARD_W, H = CARD_H, m = TRIM_METAL.common, ember = 0xe0702a;
  basaltFace(p, W, H, 0x3a2440, [[9, 14, 4], [40, 66, 3], [12, 70, 3]]);
  // рамка-канавка внутри поля
  p.rect(8, 8, W - 16, 1, DEEP); p.rect(8, H - 9, W - 16, 1, BASALT.chip);
  p.rect(8, 8, 1, H - 16, DEEP); p.rect(W - 9, 8, 1, H - 16, BASALT.chip);
  ironFrame(p, W, H, m, false);
  const cx = W / 2, cy = H / 2;
  // медальон: безель + тёмное дно
  socket(p, cx, cy, 11, 0x4a2014, '', m, false);
  // полумесяц: круг минус смещённый круг (ровная геометрия, без шума)
  for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) {
    const a = Math.hypot(x, y), b = Math.hypot(x - 3, y + 2);
    if (a <= 7.2 && b > 6.2) p.px(cx + x, cy + y, a > 6.2 || b < 7.2 ? 0xa04018 : x < -3 ? 0xffc870 : 0xf08a34);
  }
  p.px(cx + 2, cy + 2, 0xffe8b0); p.px(cx + 3, cy + 2, 0xf08a34); // искра-глаз
  // руны над и под медальоном
  const g = lerpColor(ember, DEEP, 0.3);
  carveGlyph(p, cx - 6, 14, GLYPHS[0], g); carveGlyph(p, cx - 1, 14, GLYPHS[3], g); carveGlyph(p, cx + 4, 14, GLYPHS[1], g);
  carveGlyph(p, cx - 6, H - 21, GLYPHS[2], g); carveGlyph(p, cx - 1, H - 21, GLYPHS[4], g); carveGlyph(p, cx + 4, H - 21, GLYPHS[0], g);
}

/** Камень цены 15×15: огранённый синий камень в железной оправе (текст цифры рисует ui/views.ts). */
function costGem(p: Pix): void {
  const m = TRIM_METAL.common;
  for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) {
    const d = Math.hypot(x, y);
    const X = 7 + x, Y = 7 + y;
    if (d > 7.4) continue;
    if (d > 6.4) p.px(X, Y, OUT);
    else if (d > 5.2) p.px(X, Y, x + y < 0 ? m.hi : m.lo);
    else p.px(X, Y, x + y < -3 ? 0x6ab0f0 : x + y > 3 ? 0x163a7a : x < y ? 0x2a62b8 : 0x3a7ad0);
  }
  p.px(5, 4, 0xe0f4ff); p.px(4, 5, 0xa8d4ff);
}

export function registerRuneCards(scene: Phaser.Scene, elementColors: Record<string, number>): void {
  for (const [el, c] of Object.entries(elementColors)) {
    canvasTexture(scene, `card-${el}`, CARD_W, CARD_H, (p) => cardFace(p, el, c, TRIM_METAL.common, false));
    canvasTexture(scene, `card-mini-${el}`, MINI_W, MINI_H, (p) => miniFace(p, el, c, TRIM_METAL.common, false));
  }
  for (const [r, m] of Object.entries(TRIM_METAL)) {
    if (r === 'common') continue;
    canvasTexture(scene, `card-trim-${r}`, CARD_W, CARD_H, (p) => cardFace(p, 'fire', 0, m, true));
    canvasTexture(scene, `card-mini-trim-${r}`, MINI_W, MINI_H, (p) => miniFace(p, 'fire', 0, m, true));
  }
  canvasTexture(scene, 'card-back', CARD_W, CARD_H, cardBack);
  canvasTexture(scene, 'card-cost-gem', 15, 15, costGem);
}
