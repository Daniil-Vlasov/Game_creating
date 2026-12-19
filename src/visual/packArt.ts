import { lerpColor } from './palette';
import { Raster, ramp, type Ramp } from './spriteKit';
import { rarityColors } from './spellIcons';

/**
 * Бустер-паки v0.7 (дарк-фэнтези: старая кожа, воск, сургуч, почерневший металл, тлеющие руны).
 * Каждый тип — свой силуэт и свой цвет свечения:
 *   spell   — гримуар в бычьей коже, латунные уголки, ремень с красной сургучной печатью, янтарный сигил;
 *   rare    — реликварий из чёрного железа, золотые обручи, чёрная печать с золотом, свечение золотое;
 *   mastery — свиток на валиках, бечёвка и зелёная печать, болотно-бирюзовые руны;
 *   rune    — кисет из грубой кожи на шнурке, сизая печать, ледяная руна и рунный камень-бирка.
 * Растр 32×40 (+1px обводка = 34×42), ключи pack-<kind>-<frame>, кадры:
 *   0 — закрыт (руны едва тлеют), 1 — печать трескается (трещины, свет сочится),
 *   2 — клапан/крышка открыты, из пака бьют лучи, 3 — вспышка (ядро света, лучи до краёв).
 */

export type PackKind = 'spell' | 'rare' | 'mastery' | 'rune';
export const PACK_KINDS: PackKind[] = ['spell', 'rare', 'mastery', 'rune'];
export const PACK_FRAMES = 4;
export const PACK_W = 34;
export const PACK_H = 42;

/** Цвет свечения пака: [тёмный, основной, светлый, ядро]. */
export const PACK_GLOW: Record<PackKind, readonly [number, number, number, number]> = {
  spell: [0x8a3a10, 0xe8862a, 0xffc860, 0xfff0c0],
  rare: [0x7a5a1a, 0xd8a830, 0xf0d070, 0xfff8d8],
  mastery: [0x1e5a48, 0x3aa08a, 0x8ae0c0, 0xe0fff4],
  rune: [0x1e4a6a, 0x4ab0e0, 0x9ae4ff, 0xf0fcff],
};

const GOLD = ramp(0xb8902a);
const IRON = ramp(0x2c2832, 0x8a8498, 0x0a0410);

function sealRamp(kind: PackKind): Ramp {
  return kind === 'spell' ? ramp(0x8a2228) : kind === 'rare' ? ramp(0x2a2024, 0xd8a830) : kind === 'mastery' ? ramp(0x2e6a4a) : ramp(0x3a5470);
}

/** Сургучная печать: неровный круг, оттиск-сигил; cracked — трещины со светом. */
function seal(r: Raster, kind: PackKind, cx: number, cy: number, rad: number, cracked: boolean): void {
  const s = sealRamp(kind);
  const g = PACK_GLOW[kind];
  r.ellipse(cx, cy, rad + 0.6, rad, s);
  // натёки воска
  r.set(Math.round(cx - rad), Math.round(cy + rad - 1), s[1]);
  r.set(Math.round(cx + rad - 1), Math.round(cy + rad), s[0]);
  // оттиск: кольцо и руна
  const ix = Math.round(cx), iy = Math.round(cy);
  for (const [dx, dy] of [[-1, -1], [0, -2], [1, -1], [0, 0], [0, 1], [-1, 2], [1, 2]]) r.set(ix + dx, iy + dy, kind === 'rare' ? GOLD[3] : s[0]);
  r.set(ix - 1, iy - 2, s[4]);
  if (cracked) {
    for (const [dx, dy] of [[-2, -2], [-1, -1], [0, 0], [1, 0], [2, 1], [1, 2], [-1, 1], [-2, 2]]) r.set(ix + dx, iy + dy, g[2]);
    r.set(ix, iy, g[3]);
  }
}

/** Тлеющая руна-сигил (свет зависит от кадра). */
function sigil(r: Raster, kind: PackKind, cx: number, cy: number, f: number): void {
  const g = PACK_GLOW[kind];
  const c = f === 0 ? g[0] : f === 1 ? g[1] : g[2];
  const hi = f === 0 ? g[1] : g[3];
  const pts: [number, number][] = [[0, -4], [0, -3], [0, -2], [0, -1], [0, 0], [0, 1], [0, 2], [0, 3], [-1, -3], [-2, -2], [1, -3], [2, -2], [-2, 1], [-1, 2], [2, 1], [1, 2], [-3, 0], [3, 0]];
  for (const [dx, dy] of pts) r.set(cx + dx, cy + dy, c);
  r.set(cx, cy, hi); r.set(cx, cy - 3, hi);
}

/** Тонировать уже закрашенные пиксели в радиусе (отсвет). */
function tint(r: Raster, cx: number, cy: number, rad: number, col: number, k: number): void {
  for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
    if (!r.has(x, y)) continue;
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / rad;
    if (d >= 1) continue;
    r.set(x, y, lerpColor(r.get(x, y), col, Math.round(k * (1 - d) * 8) / 8));
  }
}

/** Лучи из точки в пустых пикселях (через один — пиксельный «пунктир» у кончиков). */
function rays(r: Raster, cx: number, cy: number, angles: number[], len: number, col: readonly [number, number, number, number], overAll = false): void {
  for (const a of angles) {
    const dx = Math.cos(a), dy = Math.sin(a);
    for (let s = 2; s < len; s++) {
      const x = Math.round(cx + dx * s), y = Math.round(cy + dy * s);
      if (!overAll && r.has(x, y)) continue;
      if (s > len * 0.7 && s % 2) continue;
      r.set(x, y, s < len * 0.35 ? col[3] : s < len * 0.6 ? col[2] : col[1]);
    }
  }
}

/** Вспышка кадра 3: ядро, ореол поверх пака, лучи до краёв растра. */
function burst(r: Raster, kind: PackKind, cx: number, cy: number): void {
  const g = PACK_GLOW[kind];
  tint(r, cx, cy, 16, g[2], 0.75);
  rays(r, cx, cy, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i * Math.PI) / 4 + Math.PI / 8), 22, g);
  rays(r, cx, cy, [0, 1, 2, 3].map((i) => (i * Math.PI) / 2), 14, g, true);
  r.ellipse(cx, cy, 4.5, 4.5, g[2]);
  r.ellipse(cx, cy, 3, 3, g[3]);
  r.set(Math.round(cx), Math.round(cy), 0xffffff);
}

// ------------------------------------------------------------------ гримуар

function spellPack(f: number): Raster {
  const r = new Raster(32, 40);
  const leather = ramp(0x5a2a1e, 0xe0a070, 0x140a1c);
  const page = ramp(0xc8b48a);
  const strap = ramp(0x2e1a14);
  const g = PACK_GLOW.spell;
  if (f < 2) {
    // обрез страниц справа/снизу, обложка
    r.rect(8, 6, 21, 31, page[2]);
    for (let y = 7; y < 37; y += 2) r.set(28, y, page[1]);
    for (let x = 9; x < 28; x += 2) r.set(x, 36, page[1]);
    r.poly([[5, 4], [27, 4], [27, 35], [5, 35]], leather, { round: 0.5, noHi: true, bias: -0.06 });
    // корешок с бинтами
    r.rect(5, 4, 3, 32, leather[1]);
    for (const y of [8, 14, 25, 31]) { r.rect(5, y, 3, 1, leather[3]); r.rect(5, y + 1, 3, 1, leather[0]); }
    // тиснёная рамка и потёртости
    for (let x = 10; x <= 24; x++) { r.set(x, 7, leather[1]); r.set(x, 32, leather[1]); }
    for (let y = 7; y <= 32; y++) { r.set(10, y, leather[1]); r.set(24, y, leather[1]); }
    for (const [x, y] of [[13, 10], [21, 28], [19, 9], [12, 29]]) r.set(x, y, leather[3]);
    // латунные уголки
    for (const [x, y, sx, sy] of [[27, 4, -1, 1], [27, 35, -1, -1], [8, 4, 1, 1], [8, 35, 1, -1]] as const) {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4 - i; j++) r.set(x + sx * j, y + sy * i, i + j === 0 ? GOLD[4] : (i + j) % 2 ? GOLD[1] : GOLD[2]);
    }
    // сигил в круге
    r.ellipse(17, 19.5, 5.5, 5.5, leather[1]);
    r.ellipse(17, 19.5, 4.5, 4.5, leather[0]);
    sigil(r, 'spell', 17, 20, f);
    if (f === 1) { tint(r, 17, 20, 9, g[1], 0.45); rays(r, 17, 20, [-2.2, -1.2, 0.3], 14, g); }
    // ремень-застёжка с печатью
    r.rect(22, 17, 9, 5, strap[2]);
    r.rect(22, 17, 9, 1, strap[3]); r.rect(22, 21, 9, 1, strap[0]);
    seal(r, 'spell', 26.5, 19.5, 3.3, f === 1);
  } else {
    // открыт: обложка отвернулась влево узкой трапецией, страницы светятся
    r.poly([[1, 6], [7, 4], [7, 35], [1, 38]], leather, { round: 0.4, bias: -0.1 });
    for (const y of [10, 20, 30]) r.set(2, y, GOLD[3]);
    r.poly([[7, 4], [29, 5], [29, 36], [7, 35]], page, { round: 0.3, bias: 0.1 });
    for (let y = 9; y <= 31; y += 3) for (let x = 10; x <= 26; x++) if ((x * 7 + y) % 5) r.set(x, y, page[1]);
    r.rect(17, 5, 1, 31, page[0]);
    tint(r, 18, 20, 13, g[2], 0.6);
    sigil(r, 'spell', 18, 20, 3);
    rays(r, 18, 4, [-2.4, -2, -1.57, -1.15, -0.75], 18, g);
    // половинки печати упали у нижнего края
    const s = sealRamp('spell');
    r.ellipse(27, 37.5, 2.2, 1.6, s); r.ellipse(31, 38.5, 1.5, 1.2, s);
    if (f === 3) burst(r, 'spell', 18, 19);
  }
  return r;
}

// ------------------------------------------------------------------ реликварий

function rarePack(f: number): Raster {
  const r = new Raster(32, 40);
  const g = PACK_GLOW.rare;
  const open = f >= 2;
  const lidDy = open ? -9 : 0;
  // корпус
  r.poly([[3, 20], [29, 20], [29, 36], [3, 36]], IRON, { round: 0.7, noHi: true, bias: -0.08 });
  // ножки-когти
  for (const x of [3, 26]) { r.rect(x, 36, 3, 2, GOLD[1]); r.set(x + (x < 10 ? 0 : 2), 38, GOLD[0]); }
  // обручи
  for (const x of [8, 23]) { r.rect(x, 20, 2, 16, GOLD[2]); r.rect(x, 20, 1, 16, GOLD[3]); }
  r.rect(3, 34, 27, 1, GOLD[1]);
  for (const [x, y] of [[5, 23], [5, 31], [27, 23], [27, 31], [12, 33], [20, 33]]) { r.set(x, y, GOLD[3]); r.set(x + 1, y + 1, GOLD[0]); }
  // замочная накладка с черепком-скважиной
  r.rect(13, 22, 7, 8, GOLD[2]); r.rect(13, 22, 7, 1, GOLD[4]); r.rect(19, 22, 1, 8, GOLD[0]);
  r.rect(16, 25, 1, 3, 0x0a0608); r.set(16, 24, 0x0a0608);
  if (open) {
    // щель с золотым светом между корпусом и поднятой крышкой
    r.poly([[3, 20], [29, 20], [29, 13], [3, 13]], g[2]);
    r.rect(5, 15, 23, 4, g[3]);
    for (const [x, y] of [[10, 17], [14, 16], [19, 17], [24, 16]]) r.set(x, y, 0xffffff);
    tint(r, 16, 20, 14, g[1], 0.5);
  }
  // крышка-купол
  r.poly([[3, 20 + lidDy], [3, 15 + lidDy], [7, 10 + lidDy], [25, 10 + lidDy], [29, 15 + lidDy], [29, 20 + lidDy]], IRON, { round: 0.8, noHi: true });
  for (const x of [8, 23]) { r.rect(x, 11 + lidDy, 2, 9, GOLD[2]); r.set(x, 11 + lidDy, GOLD[4]); }
  r.rect(3, 19 + lidDy, 27, 1, GOLD[1]);
  // филигрань на крышке
  for (let x = 11; x <= 21; x += 2) r.set(x, 14 + lidDy + (x % 4 === 1 ? 0 : 1), GOLD[3]);
  r.set(16, 12 + lidDy, GOLD[4]);
  if (!open) {
    if (f === 1) {
      for (let x = 4; x <= 28; x++) if (x % 3) r.set(x, 20, g[2]);
      rays(r, 16, 20, [Math.PI, 0], 20, g);
      tint(r, 16, 20, 10, g[1], 0.35);
    }
    seal(r, 'rare', 16, 20, 3.4, f === 1);
  } else {
    rays(r, 16, 12, [-2.6, -2.1, -1.57, -1.05, -0.55], 16, g);
    const s = sealRamp('rare');
    r.ellipse(6, 38.5, 2, 1.3, s); r.ellipse(29, 38, 1.6, 1.2, s);
    if (f === 3) burst(r, 'rare', 16, 16);
  }
  return r;
}

// ------------------------------------------------------------------ свиток

function masteryPack(f: number): Raster {
  const r = new Raster(32, 40);
  const g = PACK_GLOW.mastery;
  const parch = ramp(0xc8b48a, 0xfff0c8, 0x2a1a20);
  const wood = ramp(0x4a2e1c);
  const cord = ramp(0x5a3a22);
  /** Горизонтальный валик: тон по y. */
  const roller = (y0: number, y1: number, x0: number, x1: number, rp: Ramp) => {
    for (let y = y0; y <= y1; y++) {
      const t = (y - y0) / Math.max(1, y1 - y0);
      const k = t < 0.2 ? 3 : t < 0.45 ? 2 : t < 0.8 ? 1 : 0;
      for (let x = x0; x <= x1; x++) r.set(x, y, rp[k]);
    }
  };
  const knobs = (y: number) => {
    for (const x of [1, 29]) { r.rect(x, y - 2, 2, 5, wood[2]); r.set(x, y - 2, wood[4]); r.rect(x + 1, y - 2, 1, 5, wood[1]); }
    r.rect(3, y - 1, 26, 3, wood[1]);
  };
  if (f < 2) {
    // свёрнутый свиток на двух валиках, бечёвка с печатью
    knobs(13); knobs(27);
    roller(12, 28, 4, 27, parch);
    for (const x of [6, 25]) for (let y = 13; y <= 27; y++) r.set(x, y, parch[1]);
    // руны на внешнем витке
    for (const [x, y] of [[9, 16], [10, 17], [9, 18], [21, 15], [22, 16], [21, 17], [22, 18]]) r.set(x, y, f ? g[2] : g[0]);
    for (let y = 11; y <= 29; y++) r.set(16, y, y % 2 ? cord[2] : cord[1]);
    r.set(15, 29, cord[1]); r.set(17, 30, cord[1]); r.set(15, 31, cord[0]);
    seal(r, 'mastery', 16, 20, 3.4, f === 1);
    if (f === 1) { tint(r, 16, 20, 10, g[1], 0.4); rays(r, 16, 20, [-1.9, -1.25, 1.9, 1.25], 14, g); }
  } else {
    // развёрнут: верхний и нижний валики, лист с сияющим кругом рун
    r.poly([[4, 6], [27, 6], [27, 34], [4, 34]], parch, { round: 0.3, bias: 0.1 });
    knobs(5); knobs(35);
    for (let y = 8; y <= 32; y += 3) for (let x = 7; x <= 24; x++) if ((x * 5 + y * 3) % 7 > 1 && (y < 13 || y > 27)) r.set(x, y, parch[1]);
    tint(r, 16, 20, 12, g[1], 0.55);
    for (let a = 0; a < 24; a++) { const t = (a / 24) * Math.PI * 2; r.set(Math.round(16 + Math.cos(t) * 6), Math.round(20 + Math.sin(t) * 6), a % 3 ? g[2] : g[3]); }
    sigil(r, 'mastery', 16, 20, 3);
    rays(r, 16, 20, [Math.PI, 0, Math.PI * 0.85, Math.PI * 0.15, Math.PI * 1.15, -Math.PI * 0.15], 18, g);
    const s = sealRamp('mastery');
    r.ellipse(8, 38.5, 1.8, 1.3, s); r.ellipse(23, 38.5, 2, 1.3, s);
    if (f === 3) burst(r, 'mastery', 16, 20);
  }
  return r;
}

// ------------------------------------------------------------------ кисет

function runePack(f: number): Raster {
  const r = new Raster(32, 40);
  const g = PACK_GLOW.rune;
  const hide = ramp(0x5e5040, 0xe0c8a0, 0x140a20);
  const cord = ramp(0x3a2a1e);
  const stone = ramp(0x6a6672, 0xd0d8e0, 0x140a20);
  const open = f >= 2;
  // тело мешка
  r.ellipse(16, 27, 12, 10.5, hide, { bias: 0.02 });
  r.poly([[9, 19], [23, 19], [26, 24], [6, 24]], hide, { round: 0.8 });
  // швы и заплата
  for (let y = 22; y <= 36; y += 2) r.paint(6 + Math.round((y - 22) * 0.1), y, hide[0]);
  r.poly([[19, 30], [24, 29], [25, 33], [20, 34]], ramp(0x4a4034), { round: 0.5 });
  for (const [x, y] of [[19, 29], [21, 29], [23, 29], [25, 31], [25, 33], [20, 34], [22, 34]]) r.paint(x, y, 0xb0a080);
  // вышитая руна на брюхе
  const rc = f === 0 ? g[0] : f === 1 ? g[1] : g[2];
  for (const [x, y] of [[13, 24], [13, 25], [13, 26], [13, 27], [13, 28], [13, 29], [14, 25], [15, 26], [14, 27], [15, 28], [16, 29]]) r.set(x, y, rc);
  if (!open) {
    // горловина-сборка и раструб
    r.poly([[11, 15], [21, 15], [23, 19], [9, 19]], hide, { round: 0.9, bias: -0.1 });
    r.poly([[8, 8], [13, 11], [16, 9], [19, 11], [24, 8], [22, 14], [10, 14]], hide, { round: 0.9, bias: 0.05 });
    for (const x of [11, 14, 18, 21]) r.line(x, 10, x + (x < 16 ? 1 : -1), 14, hide[0]);
    // шнурок с узлом и печатью
    r.rect(9, 15, 15, 2, cord[2]); r.rect(9, 16, 15, 1, cord[0]);
    if (f === 1) { for (let x = 10; x <= 22; x += 2) r.set(x, 14, g[2]); rays(r, 16, 12, [-2.2, -1.57, -0.9], 12, g); tint(r, 16, 22, 10, g[1], 0.3); }
    seal(r, 'rune', 12, 17, 3, f === 1);
  } else {
    // раскрытая горловина, внутри ледяной свет и рунные камни
    r.poly([[3, 9], [29, 9], [24, 19], [8, 19]], hide, { round: 0.9, bias: 0.05 });
    r.ellipse(16, 11.5, 11, 3.2, g[2]);
    r.ellipse(16, 11.5, 8, 2, g[3]);
    r.ellipse(12, 12.5, 2.2, 1.6, stone); r.ellipse(19, 12.8, 2.4, 1.6, stone);
    r.set(12, 12, g[1]); r.set(19, 12, g[1]);
    tint(r, 16, 13, 12, g[1], 0.45);
    rays(r, 16, 9, [-2.5, -2.05, -1.57, -1.1, -0.65], 16, g);
    r.line(24, 19, 28, 24, cord[2]); r.line(28, 24, 27, 30, cord[1]);
    const s = sealRamp('rune');
    r.ellipse(5, 38.5, 1.8, 1.3, s); r.ellipse(9, 39, 1.3, 1, s);
    if (f === 3) burst(r, 'rune', 16, 13);
  }
  // рунный камень-бирка на шнурке
  r.line(23, 17, 26, 22, cord[1]);
  r.ellipse(26.5, 25, 3, 3.2, stone);
  for (const [x, y] of [[26, 23], [26, 24], [26, 25], [26, 26], [27, 24], [25, 25]]) r.set(x, y, f ? g[2] : g[1]);
  return r;
}

const DRAW: Record<PackKind, (f: number) => Raster> = { spell: spellPack, rare: rarePack, mastery: masteryPack, rune: runePack };

/** Растр кадра пака (34×42 с обводкой). */
export function packRaster(kind: PackKind, frame: number): Raster {
  return DRAW[kind](Math.max(0, Math.min(PACK_FRAMES - 1, frame))).outlined();
}

/** Все кадры всех паков: pack-<kind>-<0..3>. */
export function packRasters(): { key: string; raster: Raster }[] {
  return PACK_KINDS.flatMap((k) => [0, 1, 2, 3].map((f) => ({ key: `pack-${k}-${f}`, raster: packRaster(k, f) })));
}

/**
 * Пиксельное свечение редкости вокруг прямоугольника w×h (RGBA): ступенчатый ореол pad=6 с Bayer-дизерингом,
 * цвет — color/ink редкости; у проклятых — багрово-чёрный дым (тёмный ореол с алыми искрами).
 * Возвращает буфер (w + 12) × (h + 12); центр прямоугольника = центр буфера.
 */
export const GLOW_PAD = 6;
export function rarityGlowPixels(rarity: string, w: number, h: number): { w: number; h: number; data: Uint8ClampedArray } {
  const W = w + GLOW_PAD * 2, H = h + GLOW_PAD * 2;
  const data = new Uint8ClampedArray(W * H * 4);
  const col = rarityColors(rarity);
  const cursed = rarity === 'cursed';
  const B = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = Math.max(GLOW_PAD - x, 0, x - (W - 1 - GLOW_PAD));
    const dy = Math.max(GLOW_PAD - y, 0, y - (H - 1 - GLOW_PAD));
    const inside = dx === 0 && dy === 0;
    // внутри: только кромка 2px
    const din = inside ? Math.min(x - GLOW_PAD, y - GLOW_PAD, W - 1 - GLOW_PAD - x, H - 1 - GLOW_PAD - y) : -1;
    const d = inside ? (din <= 1 ? 0 : 99) : Math.hypot(dx, dy);
    if (d > GLOW_PAD) continue;
    const t = 1 - d / GLOW_PAD; // 1 у края карты → 0 снаружи
    const lv = Math.floor(t * 3.6 + (B[y & 3][x & 3] + 0.5) / 16 - 0.1);
    if (lv <= 0) continue;
    let c = lv >= 3 ? col.ink : lv === 2 ? col.base : lerpColor(col.base, col.dark, 0.5);
    let a = lv >= 3 ? 0.95 : lv === 2 ? 0.7 : 0.45;
    if (cursed) {
      c = lv >= 3 ? col.base : lv === 2 ? 0x2a0610 : 0x0a0204;
      a = lv >= 3 ? 0.95 : 0.75;
      if (lv >= 2 && ((x * 7 + y * 13) % 23 === 0)) { c = col.ink; a = 1; }
    }
    const i = (y * W + x) * 4;
    data[i] = (c >> 16) & 255; data[i + 1] = (c >> 8) & 255; data[i + 2] = c & 255; data[i + 3] = Math.round(a * 255);
  }
  return { w: W, h: H, data };
}
