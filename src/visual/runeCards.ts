import Phaser from 'phaser';
import { Pix, canvasTexture } from './pixelArt';
import { lerpColor, shade } from './palette';

/**
 * Карты рун v0.8.1 — «табличка из базальта в кованой оправе» (дарк-фэнтези).
 * Та же раскладка, что у прежней каменной таблички (CARD_LAYOUT): плашка Силы → гнездо знака → подпись стихии →
 * строка свойства → лента имени. Всё рисуется в целевом размере (1 px текстуры = 1 игровой пиксель), без шума:
 * знаки стихий и руны-насечки — ручные карты пикселей, камень — ровные тона с упорядоченным дизерингом.
 * Яркие акценты — только свечение стихии в гнезде и раскалённая эмаль плашки. Оправа — металл стихии; редкость — безель гнезда с камнями (оверлей).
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
/**
 * v0.8.3: оправа, скобы и заклёпки — металл СТИХИИ (одна стихия = одна оправа на всех картах),
 * редкость — только безель гнезда и камни в нём (оверлей card-trim-*).
 */
export const ELEMENT_METAL: Record<string, Metal> = {
  fire: { hi: 0xd27a4c, mid: 0x86361e, lo: 0x38120a }, // тёмная медь / калёное железо
  air: { hi: 0xc4d6e0, mid: 0x6a7e8c, lo: 0x283440 }, // холодная сталь
  earth: { hi: 0xc09a56, mid: 0x6e5024, lo: 0x30220e }, // бронза с охрой
  water: { hi: 0x78a0d6, mid: 0x2c4a7e, lo: 0x101c38 }, // воронёная синяя сталь
};
/** Безель гнезда по редкости: common — тёмное железо без камней. */
export const TRIM_METAL: Record<string, Metal> = {
  common: { hi: 0x6a6470, mid: 0x3c3842, lo: 0x1e1c22 }, // чёрное железо: самое тёмное
  uncommon: { hi: 0xe0a060, mid: 0x9a5c2a, lo: 0x4a2810 }, // тёплая бронза (медно-рыжая)
  rare: { hi: 0xf0f4f8, mid: 0xa4aebc, lo: 0x4a5260 }, // светлая полированная сталь: почти белый блик, нейтральный серый
  epic: { hi: 0xc496f0, mid: 0x7444a8, lo: 0x341c52 }, // аметистовое железо
  legendary: { hi: 0xfff0a0, mid: 0xd8a830, lo: 0x6a4a10 }, // старое золото: жёлтое, светлее бронзы
  cursed: { hi: 0xe05050, mid: 0x7a1420, lo: 0x2c040a }, // кровавое железо
};
/** Камни в безеле (4 по диагоналям): [блик, тон, тень]. У common камней нет — железные заклёпки. */
const RARITY_GEM: Record<string, [number, number, number]> = {
  uncommon: [0xffd8a0, 0xd88a3c, 0x6a3410], // янтарь
  rare: [0xffffff, 0xc8e4f4, 0x5a7488], // горный хрусталь
  epic: [0xf0d0ff, 0xa860e8, 0x4a1c78], // аметист
  legendary: [0xfffbe0, 0xffd040, 0x8a5a08], // солнечный камень
  cursed: [0xff9090, 0xd01828, 0x40040c], // кровавый камень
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
    // v0.8.2: заснеженный пик с двумя отрогами, свет слева / тень справа, на тёмном склоне — жила раскалённой руды;
    // силуэт вписан в круг r≈8.5 — не срезается безелем и в мини-гнезде (r 10)
    rows: [
      '.................',
      '........o........',
      '.......oho.......',
      '.......ohlo......',
      '......ohhlo......',
      '......ohhllo.....',
      '.....olhhldo.o...',
      '.....ollhmddoho..',
      '..o.olllhmddohlo.',
      '.oho.olllmdgdolmo',
      '.olmollllmdgdomdo',
      '.omolllllmddgdodo',
      '..olllllllmgddoo.',
      '..ollmllllmdgdo..',
      '..ooooooooooooo..',
      '.................',
      '.................',
    ],
    pal: { o: 0x1a0e06, d: 0x5e381a, m: 0xa47038, l: 0xf0c472, h: 0xfff6dc, g: 0xffaa2c },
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

/** Прямоугольник, где оправа «утоплена»: остаются только слои глубины ≤ keep (1 — контур, 2 — внешняя полоса металла). */
interface Hole { x0: number; y0: number; x1: number; y1: number; keep: number }
const inHole = (holes: readonly Hole[], x: number, y: number): Hole | undefined =>
  holes.find((h) => x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1);

/**
 * Оправа: контур, кованая полоса 2 px (свет сверху-слева), внутренняя тень; угловые скобы с заклёпками.
 * trimOnly — рисовать только металл редкости (оверлей поверх базовой карты).
 * holes — места, где поверх оправы лежат плашки с текстом (оправа там тоньше, скоб нет).
 */
function ironFrame(p: Pix, W: number, H: number, m: Metal, trimOnly: boolean, holes: readonly Hole[] = []): void {
  const d = depthMap(W, H);
  const lit = (x: number, y: number) => x + y < (W + H) / 2 ? (y < 3 || x < 3) : !(y > H - 4 || x > W - 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = d[y * W + x];
    if (k < 1 || k > 4) continue;
    const hole = inHole(holes, x, y);
    if (hole && k > hole.keep) continue;
    if (k === 1) { if (!trimOnly) p.px(x, y, OUT); }
    else if (k === 2 || k === 3) {
      const L = lit(x, y);
      let c = k === 2 ? (L ? m.hi : m.mid) : (L ? m.mid : m.lo);
      // кованые вмятины: редкие тёмные штрихи вдоль полосы
      if (k === 3 && (x * 7 + y * 3) % 23 === 0) c = m.lo;
      p.px(x, y, c);
    } else if (!trimOnly) p.px(x, y, DEEP);
  }
  // угловые скобы: L-пластины (толщина 5, плечо 11) с контуром и заклёпкой
  const arm = 11, th = 5;
  const inBracket = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= W || y >= H || inHole(holes, x, y)) return false;
    const cx = Math.min(x, W - 1 - x), cy = Math.min(y, H - 1 - y);
    return d[y * W + x] > 0 && ((cx < th && cy < arm) || (cy < th && cx < arm));
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inBracket(x, y)) continue;
    const k = d[y * W + x];
    const edge = !inBracket(x - 1, y) || !inBracket(x + 1, y) || !inBracket(x, y - 1) || !inBracket(x, y + 1);
    if (k === 1 || edge) p.px(x, y, OUT);
    else {
      const L = lit(x, y);
      p.px(x, y, k === 2 ? (L ? m.hi : m.mid) : L ? m.mid : shade(m.lo, 0.1));
    }
  }
  const rivet = (x: number, y: number) => {
    if (inHole(holes, x, y) || inHole(holes, x + 1, y + 1)) return;
    p.px(x, y, m.hi); p.px(x + 1, y, m.mid); p.px(x, y + 1, m.mid); p.px(x + 1, y + 1, OUT);
  };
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

/** Рваная кромка остывшей корки: сдвиг границы по колонкам (ступеньки 2–4 px, без шахматки). */
const CRUST_EDGE = [0, 0, 1, 1, 1, 0, 0, -1, -1, 0, 0, 0, 1, 1, 0, -1, -1, -1, 0, 0, 1, 0, 0, -1, 0, 1, 1];

/**
 * Плашка Силы: кованая рамка + раскалённая эмаль. Сверху — остывшая корка, к низу — жар углей.
 * Границы тонов — рваные ступеньки (корка «наплывает» на жар), без дизеринга;
 * жилки жара (ручные точки) между числом и камнем цены.
 */
function emberPlaque(p: Pix, x: number, y: number, w: number, h: number, el: number, veins: boolean): void {
  p.rect(x - 1, y - 1, w + 2, h + 2, OUT);
  const crust = lerpColor(el, 0x0a0406, 0.74), ash = lerpColor(el, 0x0a0406, 0.48), hot = shade(el, 0.3), core = shade(el, 0.7);
  // [нижняя граница тона в строках, тон, фаза кромки]
  const b1 = Math.round(h * 0.58), b2 = Math.round(h * 0.8), b3 = h - 1;
  for (let xx = 0; xx < w; xx++) {
    const e = (ph: number) => CRUST_EDGE[(xx + ph) % CRUST_EDGE.length];
    const y1 = b1 + e(0), y2 = b2 + e(9);
    for (let yy = 0; yy < h; yy++) {
      const c = yy === 0 ? shade(crust, -0.4) : yy < y1 ? crust : yy < y2 ? ash : yy < b3 ? el : hot;
      p.px(x + xx, y + yy, c);
    }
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
function socket(p: Pix, cx: number, cy: number, r: number, el: number, sign: string, m: Metal, trimOnly: boolean, rarity = 'common'): void {
  if (rarity === 'legendary') {
    // свечение золота: редкий дизеринг вокруг безеля (только по бокам, не залезая на плашку и подпись)
    for (let y = -r; y <= r; y++) for (let x = -r - 6; x <= r + 6; x++) {
      const dd = Math.hypot(x, y);
      if (dd > r + 2.6 && dd < r + 5.5 && Pix.bayer(cx + x, cy + y) < (1 - (dd - r - 2.6) / 2.9) * 0.55) p.px(cx + x, cy + y, 0xffd040, 0.55);
    }
  }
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
  const gem = RARITY_GEM[rarity];
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = cx + sx * q - (sx > 0 ? 1 : 0), y = cy + sy * q - (sy > 0 ? 1 : 0);
    if (gem) {
      // камень 2×2 в контуре: огранка светом сверху-слева
      p.rect(x - 1, y - 1, 4, 4, OUT);
      p.px(x, y, gem[0]); p.px(x + 1, y, gem[1]); p.px(x, y + 1, gem[1]); p.px(x + 1, y + 1, gem[2]);
    } else { p.px(x, y, m.hi); p.px(x + 1, y, m.mid); p.px(x, y + 1, m.mid); p.px(x + 1, y + 1, OUT); }
  }
}

const SIGN_OF: Record<string, string> = { fire: 'fire', air: 'air', earth: 'earth', water: 'water' };

/**
 * Полосы текста лица карты (подпись стихии + свойство, лента имени) лежат поверх оправы до её внешней полосы:
 * так 6 букв по 8 px (47 px чернил) получают 2–3 px воздуха от металла с обеих сторон.
 */
const CARD_HOLES: Hole[] = [
  { x0: 0, y0: CARD_LAYOUT.captionY - 5, x1: CARD_W - 1, y1: CARD_LAYOUT.propY + 5, keep: 2 },
  { x0: 0, y0: CARD_LAYOUT.ribbonTop - 1, x1: CARD_W - 1, y1: CARD_LAYOUT.ribbonTop + CARD_LAYOUT.ribbonH - 1, keep: 2 },
];

/** Лицо руны 56×84. */
function cardFace(p: Pix, el: string, elColor: number, rarity: string, trimOnly: boolean): void {
  const m = ELEMENT_METAL[el] ?? TRIM_METAL.common, rm = TRIM_METAL[rarity] ?? TRIM_METAL.common;
  const W = CARD_W, H = CARD_H, L = CARD_LAYOUT;
  if (!trimOnly) {
    basaltFace(p, W, H, elColor, [[42, 22, 3], [8, 24, 3]]);
    emberPlaque(p, 6, L.headerTop + 2, W - 12, L.headerH - 2, elColor, true);
  }
  if (!trimOnly) ironFrame(p, W, H, m, false, CARD_HOLES);
  if (!trimOnly) {
    // подпись стихии + строка свойства: утопленная плита поверх оправы, канавка между строками
    const top = L.captionY - 5, bot = L.propY + 5, x0 = 2, x1 = W - 3;
    const plate = lerpColor(BASALT.low, elColor, 0.06);
    p.rect(x0, top, x1 - x0 + 1, bot - top + 1, plate);
    p.rect(x0, top, x1 - x0 + 1, 1, DEEP); // тень верхней кромки
    p.rect(x0, top + 1, x1 - x0 + 1, 1, shade(plate, -0.25));
    p.rect(x0 + 2, L.propY - 5, x1 - x0 - 3, 1, DEEP); p.rect(x0 + 2, L.propY - 4, x1 - x0 - 3, 1, shade(plate, 0.22));
    p.rect(x0, bot, x1 - x0 + 1, 1, shade(plate, 0.28)); // блик нижней кромки
    // лента имени: кованая полоса поверх оправы, сливается с нижней кромкой
    const rt = L.ribbonTop, base = lerpColor(0x1e1b22, elColor, 0.12);
    p.rect(x0, rt - 1, x1 - x0 + 1, 1, OUT);
    p.rect(x0, rt, x1 - x0 + 1, 1, shade(base, 0.35));
    p.ditherV(x0, rt + 1, x1 - x0 + 1, L.ribbonH - 2, shade(base, 0.08), shade(base, -0.25));
    p.rect(x0, rt + L.ribbonH - 1, x1 - x0 + 1, 1, OUT);
  }
  socket(p, W / 2, L.socketY, L.socketR, elColor, SIGN_OF[el], rm, trimOnly, rarity);
}

/** Мини-руна 40×52: оправа, плашка Силы (во всю ширину поля — двузначная Сила не упирается в края), гнездо со знаком. */
function miniFace(p: Pix, el: string, elColor: number, rarity: string, trimOnly: boolean): void {
  const m = ELEMENT_METAL[el] ?? TRIM_METAL.common, rm = TRIM_METAL[rarity] ?? TRIM_METAL.common;
  const W = MINI_W, H = MINI_H, M = MINI_LAYOUT;
  const px = 4, pw = W - 8;
  const holes: Hole[] = [{ x0: px - 1, y0: M.plaqueY - 1, x1: px + pw, y1: M.plaqueY + M.plaqueH + 1, keep: 3 }];
  if (!trimOnly) {
    basaltFace(p, W, H, elColor, [[30, 45, 3], [7, 47, 2]]);
  }
  if (!trimOnly) ironFrame(p, W, H, m, false, holes);
  if (!trimOnly) emberPlaque(p, px, M.plaqueY, pw, M.plaqueH, elColor, false);
  socket(p, W / 2, M.socketY, M.socketR, elColor, SIGN_OF[el], rm, trimOnly, rarity);
}

/** Рубашка: базальт в кованой оправе, медальон с тлеющим полумесяцем тропы, руны над и под ним. */
function cardBack(p: Pix, W: number, H: number): void {
  const m = TRIM_METAL.common, ember = 0xe0702a;
  basaltFace(p, W, H, 0x3a2440, [[9, 14, 4], [W - 16, H - 18, 3], [12, H - 14, 3]]);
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
  // руны над и под медальоном (зазор до безеля ≥ 3 px)
  const g = lerpColor(ember, DEEP, 0.3), gy = Math.min(14, cy - 21);
  carveGlyph(p, cx - 6, gy, GLYPHS[0], g); carveGlyph(p, cx - 1, gy, GLYPHS[3], g); carveGlyph(p, cx + 4, gy, GLYPHS[1], g);
  carveGlyph(p, cx - 6, H - gy - 7, GLYPHS[2], g); carveGlyph(p, cx - 1, H - gy - 7, GLYPHS[4], g); carveGlyph(p, cx + 4, H - gy - 7, GLYPHS[0], g);
}

/** Рубашка колоды в бою: 44×66 — рисуется в целевом размере (масштаб 1, ровные пиксели). */
export const DECK_W = 44;
export const DECK_H = 66;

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
    canvasTexture(scene, `card-${el}`, CARD_W, CARD_H, (p) => cardFace(p, el, c, 'common', false));
    canvasTexture(scene, `card-mini-${el}`, MINI_W, MINI_H, (p) => miniFace(p, el, c, 'common', false));
  }
  // оверлей редкости: только безель гнезда с камнями (оправа остаётся цвета стихии)
  for (const r of Object.keys(TRIM_METAL)) {
    if (r === 'common') continue;
    canvasTexture(scene, `card-trim-${r}`, CARD_W, CARD_H, (p) => cardFace(p, 'fire', 0, r, true));
    canvasTexture(scene, `card-mini-trim-${r}`, MINI_W, MINI_H, (p) => miniFace(p, 'fire', 0, r, true));
  }
  canvasTexture(scene, 'card-back', CARD_W, CARD_H, (p) => cardBack(p, CARD_W, CARD_H));
  canvasTexture(scene, 'card-back-deck', DECK_W, DECK_H, (p) => cardBack(p, DECK_W, DECK_H));
  canvasTexture(scene, 'card-cost-gem', 15, 15, costGem);
}
