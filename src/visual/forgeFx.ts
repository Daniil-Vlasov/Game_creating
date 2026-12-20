import Phaser from 'phaser';
import { Raster, ramp, type Ramp } from './spriteKit';
import { lerpColor } from './palette';

/**
 * v0.8 «Огонь и камень»: костёр, закалка руны, свиток мастерства. Вызовы ставит @ui-designer.
 * Всё нарисовано в экранном размере 640×400 и показывается в scale 1: никаких апскейлов и твинов scale/angle
 * (иначе пиксели разного размера). Параметр scale у функций — только целый, по умолчанию 1.
 * Текстуры (registerForgeArt из generateStaticTextures):
 *   fire-0..7 32×44 — кадры пламени (анимация 'campfire-burn', 10 к/с); fire-base 56×18 — камни, поленья, угли;
 *   fire-light 120×24, fire-halo 72×72 — свет (ADD); coals 96×16 — ложе углей под свитком; ember-spark 3×3;
 *   rune-hot 56×84, rune-hot-mini 40×52 — накал таблички (ADD поверх карты);
 *   rune-forged-<1..3> 56×84, rune-forged-mini-<1..3> 40×52 — насечки закалки (поверх лица карты, ADD);
 *   scroll-paper 208×76, scroll-rod 12×88, mastery-seal 24×24, mastery-pip-on / mastery-pip-off 9×9.
 * Правило вида прокачанной руны: уровень 1 — насечка-накал на обеих боковых кромках внизу; 2 — две насечки и
 * раскалённая трещина в верхнем левом углу; 3+ — три насечки и тлеющий кант по периметру. Текст и цифры карты
 * не перекрываются (только кромка и угол). Пульс — addForgedGlow.
 */

const CW = 56, CH = 84, MW = 40, MH = 52;
/** Огонь: тёмный край → красный → оранжевый → жёлтый → светлое ядро. */
const FIRE = [0x6a1a12, 0xb8321c, 0xf0802a, 0xffcc50, 0xfff2c4] as const;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bay = (x: number, y: number): number => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

/** Чистка: одиночные пиксели тона без соседей своего тона → тон большинства соседей; торчащие пиксели контура — прочь. */
function tidy(r: Raster, passes = 2): void {
  for (let p = 0; p < passes; p++) {
    const src = Int32Array.from(r.c);
    const at = (x: number, y: number) => (x < 0 || y < 0 || x >= r.w || y >= r.h ? -1 : src[y * r.w + x]);
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      const c = at(x, y);
      const nb = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)];
      const filled = nb.filter((v) => v >= 0);
      if (c >= 0 && filled.length <= 1) { r.c[y * r.w + x] = -1; continue; }
      if (c < 0 && filled.length >= 3) { r.c[y * r.w + x] = filled[0]; continue; }
      if (c >= 0 && !nb.includes(c)) {
        const cnt = new Map<number, number>();
        for (const v of filled) cnt.set(v, (cnt.get(v) ?? 0) + 1);
        let best = c, bn = 0;
        cnt.forEach((k, v) => { if (k > bn) { bn = k; best = v; } });
        r.c[y * r.w + x] = best;
      }
    }
  }
}

/** Контур sel-out (тёмный оттенок соседа) внутри того же холста. */
function selOut(r: Raster, col?: number): Raster {
  const o = r.outlined(col), out = new Raster(r.w, r.h);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) out.c[y * r.w + x] = o.c[(y + 1) * o.w + x + 1];
  return out;
}

// ======================================== Текстуры ========================================

function flameFrame(f: number): Raster {
  const W = 32, H = 44, r = new Raster(W, H);
  const t = (f / 8) * Math.PI * 2;
  const tongues = [
    { x0: 16, h: 40, w: 9.5, ph: 0 }, { x0: 10.5, h: 25, w: 5, ph: 1.6 }, { x0: 21.5, h: 28, w: 5, ph: 3.3 }, { x0: 14, h: 33, w: 3.5, ph: 4.6 },
  ];
  const base = H - 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let I = 0;
    for (const g of tongues) {
      const h = g.h * (1 + 0.09 * Math.sin(t + g.ph));
      const v = (base - y) / h;
      if (v > 1 || v < -0.1) continue;
      const vv = Math.max(0, v);
      const round = vv < 0.18 ? 0.55 + 0.45 * Math.sqrt(vv / 0.18) : 1;
      const hw = g.w * Math.pow(1 - vv, 0.8) * round;
      const cx = g.x0 + Math.sin(vv * 3.4 - t - g.ph) * 1.7 * vv + Math.sin(t * 2 + g.ph) * 0.4 * vv;
      const k = (1 - Math.abs(x + 0.5 - cx) / hw) * Math.pow(1 - vv, 0.35);
      if (k > I) I = k;
    }
    if (I <= 0.02) continue;
    r.set(x, y, I > 0.66 ? FIRE[4] : I > 0.47 ? FIRE[3] : I > 0.27 ? FIRE[2] : I > 0.11 ? FIRE[1] : FIRE[0]);
  }
  tidy(r, 3);
  return r;
}

const STONE: Ramp = ramp(0x6a6470, 0xf0c090, 0x1a0c1c);
const LOG: Ramp = ramp(0x6e4628, 0xffb070, 0x1a0c10);

function fireBase(): Raster {
  const r = new Raster(56, 18);
  // ложе углей
  for (let y = 0; y < 18; y++) for (let x = 0; x < 56; x++) {
    const d = Math.hypot((x + 0.5 - 28) / 18, (y + 0.5 - 11) / 4.5);
    if (d > 1) continue;
    const k = d + (bay(x, y) - 0.5) * 0.12;
    r.set(x, y, k < 0.35 ? FIRE[3] : k < 0.6 ? FIRE[2] : k < 0.82 ? FIRE[1] : 0x3a1410);
  }
  // поленья крест-накрест (шесть-семь пикселей толщины, торцы с годовыми кольцами)
  r.poly([[9, 13], [12, 16], [36, 8], [33, 5]], LOG, { round: 1 });
  r.poly([[20, 5], [17, 8], [45, 16], [47, 13]], LOG, { round: 1 });
  r.ellipse(34.5, 6.5, 2.5, 2, ramp(0xb08050, 0xffd0a0, 0x3a1a10));
  r.set(34, 6, FIRE[2]); r.set(35, 6, FIRE[2]);
  r.ellipse(18.5, 6.5, 2.5, 2, ramp(0xb08050, 0xffd0a0, 0x3a1a10));
  r.set(18, 6, FIRE[1]);
  // кольцо камней: свет снизу от огня тёплый
  for (const [cx, cy, rx, ry] of [[4, 14, 4, 3.5], [12, 15.5, 4.5, 2.5], [22, 16, 5, 2], [33, 16, 5, 2], [43, 15.5, 4.5, 2.5], [51.5, 14, 4, 3.5]] as const) {
    r.ellipse(cx, cy, rx, ry, STONE, { bias: 0.05 });
  }
  return selOut(r);
}

function lightPool(W: number, H: number, peak: number, round = false): Raster {
  const r = new Raster(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = Math.hypot((x + 0.5 - W / 2) / (W / 2), (y + 0.5 - H / 2) / (H / 2));
    if (d >= 1) continue;
    const lv = (1 - d) * 4 + (bay(x, y) - 0.5) * 0.9; // дизеринг только на стыках 4 ступеней
    const k = Math.max(0, Math.min(4, Math.floor(lv)));
    if (k === 0 && !round) continue;
    if (k === 0) continue;
    r.set(x, y, lerpColor(0x000000, peak, k / 4));
  }
  return r;
}

function coalBed(): Raster {
  const r = new Raster(96, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 96; x++) {
    const d = Math.hypot((x + 0.5 - 48) / 46, (y + 0.5 - 9) / 6.5);
    if (d > 1) continue;
    const k = d + (bay(x, y) - 0.5) * 0.1;
    r.set(x, y, k < 0.3 ? FIRE[3] : k < 0.55 ? FIRE[2] : k < 0.8 ? FIRE[1] : 0x3a1410);
  }
  const lumps: [number, number, number, number][] = [[10, 10, 4, 2.5], [19, 8, 5, 3], [29, 11, 4, 2.5], [38, 7, 5, 3], [50, 10, 5, 3], [60, 7, 4, 2.5], [69, 10, 5, 3], [79, 8, 4, 2.5], [86, 11, 3, 2], [44, 12, 3, 2]];
  const COAL: Ramp = [0x120808, 0x241010, 0x3a1c16, 0x8a3a1a, 0xe07a30]; // верх лампы — отсвет жара
  for (const [cx, cy, rx, ry] of lumps) r.ellipse(cx, cy, rx, ry, COAL, { bias: 0.08 });
  return selOut(r, 0x0e070a);
}

/** Силуэт таблички (углы срезаны на 3 px), как в textures.ts. */
const tabIn = (W: number, H: number, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < W && y < H && Math.min(x, W - 1 - x) + Math.min(y, H - 1 - y) >= 3;

function hotTablet(W: number, H: number): Raster {
  const r = new Raster(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!tabIn(W, H, x, y)) continue;
    const e = Math.min(x, y, W - 1 - x, H - 1 - y) / (Math.min(W, H) / 2); // 0 у кромки, 1 в центре
    const lv = (1 - e) * 3 + (y / H) * 0.8 + (bay(x, y) - 0.5) * 0.6;
    const k = Math.floor(lv);
    if (k <= 0) continue;
    r.set(x, y, k >= 3 ? 0x7a3814 : k === 2 ? 0x4e1c0a : 0x2a0c04);
  }
  return r;
}

function forgedMarks(W: number, H: number, level: number): Raster {
  const r = new Raster(W, H);
  const n = Math.min(3, Math.max(1, level));
  // насечка: клин 4×3 — светлое ядро, раскалённый край
  const notch = (x0: number, y: number, dir: 1 | -1) => {
    const rows = ['hyyO', 'yOOr', 'Or..'];
    const col: Record<string, number> = { h: FIRE[4], y: FIRE[3], O: FIRE[2], r: FIRE[1] };
    rows.forEach((row, j) => [...row].forEach((ch, i) => { if (col[ch]) r.set(x0 + i * dir, y + j, col[ch]); }));
  };
  for (let i = 0; i < n; i++) { const y = H - 14 - i * 5; notch(1, y, 1); notch(W - 2, y, -1); }
  if (n >= 2) { // раскалённая трещина в верхнем левом углу: ступени 1-1-2-2
    const pts: [number, number, number][] = [[3, 1, 4], [4, 2, 4], [5, 3, 3], [5, 4, 3], [6, 5, 2], [7, 6, 2], [7, 7, 1]];
    for (const [x, y, k] of pts) r.set(x, y, FIRE[k]);
  }
  if (n >= 3) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!tabIn(W, H, x, y) || r.has(x, y)) continue;
    const edge = !tabIn(W, H, x - 1, y) || !tabIn(W, H, x + 1, y) || !tabIn(W, H, x, y - 1) || !tabIn(W, H, x, y + 1);
    if (!edge) continue;
    const lit = x < W / 2 && y < H / 2 ? 2 : x >= W / 2 && y >= H / 2 ? 0 : 1;
    r.set(x, y, FIRE[lit]);
  }
  return r;
}

const PAPER: Ramp = [0x6e5a3e, 0xa89270, 0xcdbd96, 0xe2d6b2, 0xf0e8cc];

function scrollPaper(): Raster {
  const W = 208, H = 76, r = new Raster(W, H);
  // кромки: пологая волна (ступени 1-2-3), без шума
  const top = (x: number) => Math.round(1 + Math.sin(x / 23) * 1 + Math.sin(x / 9 + 1) * 0.4);
  const bot = (x: number) => H - 2 - Math.round(1 + Math.sin(x / 19 + 2) * 1 + Math.sin(x / 11) * 0.4);
  const burns: [number, number, number][] = [[46, 0, 5], [151, 1, 4], [118, 2, 3], [70, 3, 4]]; // [x, край 0..3, радиус]
  for (let x = 0; x < W; x++) {
    let t0 = top(x), t1 = bot(x);
    for (const [bx, edge, br] of burns) {
      const dx = Math.abs(x - bx);
      if (dx >= br) continue;
      const depth = Math.round(Math.sqrt(br * br - dx * dx) * 0.6);
      if (edge < 2) t0 += depth; else t1 -= depth;
    }
    for (let y = t0; y <= t1; y++) {
      const de = Math.min(y - t0, t1 - y);
      // тон: края темнее (обугленная кайма), к валикам — цилиндрический загиб
      const curl = Math.min(x, W - 1 - x);
      let k = curl < 3 ? 1 : curl < 8 ? 2 : 3;
      if (curl >= 8 && curl < 12 && bay(x, y) < (12 - curl) / 4 * 0.5) k = 2;
      if (de === 0) r.set(x, y, 0x3e2618);
      else if (de === 1) r.set(x, y, 0x7a4a26);
      else if (de === 2) r.set(x, y, PAPER[1]);
      else r.set(x, y, PAPER[k]);
    }
  }
  // разделитель с ромбом под строкой комбинации
  const ly = 30;
  for (let x = 30; x < W - 30; x++) if (Math.abs(x - W / 2) > 5) r.set(x, ly, PAPER[0]);
  for (const [dx, dy] of [[0, -2], [-1, -1], [1, -1], [-2, 0], [2, 0], [-1, 1], [1, 1], [0, 2]]) r.set(W / 2 + dx, ly + dy, 0x8a2228);
  r.set(W / 2, ly, 0xc03a30);
  return r;
}

function scrollRod(): Raster {
  const r = new Raster(12, 88);
  const WOOD: Ramp = ramp(0x6e4628, 0xffc080, 0x1a0c10);
  r.poly([[3, 6], [9, 6], [9, 82], [3, 82]], WOOD, { round: 1, bias: 0.05 });
  const GOLD: Ramp = ramp(0xb8902a, 0xfff0b0, 0x2a1408);
  for (const cy of [4.5, 83.5]) { r.ellipse(6, cy, 5.5, 4, GOLD); r.ellipse(6, cy, 2, 1.5, GOLD, { bias: 0.25 }); }
  return selOut(r);
}

function seal(): Raster {
  const r = new Raster(24, 24);
  const WAX: Ramp = ramp(0x9a2228, 0xffa080, 0x200410);
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const dx = x + 0.5 - 12, dy = y + 0.5 - 12, a = Math.atan2(dy, dx);
    const R = 10 + Math.sin(a * 7) * 0.7;
    const d = Math.hypot(dx, dy) / R;
    if (d > 1) continue;
    const nx = dx / R, ny = dy / R;
    const l = -(nx + ny) * 0.7 + (1 - d) * 0.3;
    r.set(x, y, WAX[d > 0.86 ? (l > 0.2 ? 3 : 1) : l > 0.35 ? 3 : l > -0.15 ? 2 : 1]);
  }
  // вдавленное кольцо и знак мастерства (ромб с осью)
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const d = Math.hypot(x + 0.5 - 12, y + 0.5 - 12);
    if (Math.abs(d - 7) < 0.5) r.set(x, y, (x + y) < 24 ? WAX[0] : WAX[3]);
  }
  const rune = ['...a...', '..aba..', '.ab.ba.', 'ab...ba', '.ab.ba.', '..aba..', '...a...'];
  rune.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === 'a') r.set(9 + i, 9 + j, WAX[0]); else if (ch === 'b') r.set(9 + i, 9 + j, WAX[4]); }));
  return selOut(r);
}

function pip(on: boolean): Raster {
  const r = new Raster(9, 9);
  const SOCK: Ramp = ramp(0x4a3e3a, 0xd0b090, 0x100810);
  r.ellipse(4.5, 4.5, 4.5, 4.5, SOCK);
  if (on) r.ellipse(4.5, 4.5, 3, 3, [0x8a2414, 0xd0501c, 0xf08a2a, 0xffcc50, 0xfff2c4]);
  else r.ellipse(4.5, 4.5, 3, 3, [0x140a0c, 0x1e1214, 0x2a1c1e, 0x3a2a2a, 0x4a3a38]);
  return r;
}

/** Все растры костра/свитка/закалки. */
export function forgeRasters(): { key: string; raster: Raster }[] {
  const out: { key: string; raster: Raster }[] = [];
  for (let f = 0; f < 8; f++) out.push({ key: `fire-${f}`, raster: flameFrame(f) });
  out.push({ key: 'fire-base', raster: fireBase() }, { key: 'coals', raster: coalBed() });
  out.push({ key: 'fire-light', raster: lightPool(120, 24, 0xa04a18) }, { key: 'fire-halo', raster: lightPool(72, 72, 0x8a4418, true) });
  const sp = new Raster(3, 3); sp.set(1, 0, FIRE[2]); sp.set(0, 1, FIRE[2]); sp.set(2, 1, FIRE[2]); sp.set(1, 2, FIRE[2]); sp.set(1, 1, FIRE[4]);
  out.push({ key: 'ember-spark', raster: sp });
  out.push({ key: 'rune-hot', raster: hotTablet(CW, CH) }, { key: 'rune-hot-mini', raster: hotTablet(MW, MH) });
  for (let l = 1; l <= 3; l++) {
    out.push({ key: `rune-forged-${l}`, raster: forgedMarks(CW, CH, l) }, { key: `rune-forged-mini-${l}`, raster: forgedMarks(MW, MH, l) });
  }
  out.push({ key: 'scroll-paper', raster: scrollPaper() }, { key: 'scroll-rod', raster: scrollRod() }, { key: 'mastery-seal', raster: seal() });
  out.push({ key: 'mastery-pip-on', raster: pip(true) }, { key: 'mastery-pip-off', raster: pip(false) });
  return out;
}

/** Регистрация текстур и анимации пламени (вызывается из generateStaticTextures). */
export function registerForgeArt(scene: Phaser.Scene): void {
  for (const a of forgeRasters()) {
    if (scene.textures.exists(a.key)) scene.textures.remove(a.key);
    const tex = scene.textures.createCanvas(a.key, a.raster.w, a.raster.h)!;
    a.raster.drawTo(tex.getContext());
    tex.refresh();
  }
  if (!scene.anims.exists('campfire-burn')) {
    scene.anims.create({ key: 'campfire-burn', frames: [0, 1, 2, 3, 4, 5, 6, 7].map((f) => ({ key: `fire-${f}` })), frameRate: 10, repeat: -1 });
  }
}

// ======================================== Костёр ========================================

export interface Campfire {
  root: Phaser.GameObjects.Container;
  /** Мировые координаты «сердца» огня (куда класть руну). */
  heartX: number; heartY: number;
  /** Вспышка: второе пламя (ADD) ярче, свет сильнее, всплеск искр (≤ 12). */
  flare(power?: number): void;
  /** Выброс искр в мировой точке (≤ 12). */
  sparks(x: number, y: number, n?: number, spread?: number): void;
  destroy(): void;
}

/**
 * Живой костёр: x, y — земля под центром огня. scale — целый (по умолчанию 1, как весь экран 640×400).
 * Пламя 8 кадров, свет на земле и ореол мерцают ступенями, искры летят вверх (≤ 12 одновременно), дымок.
 */
export function addCampfire(scene: Phaser.Scene, x: number, y: number, scale = 1): Campfire {
  const S = Math.max(1, Math.round(scale));
  x = Math.round(x); y = Math.round(y);
  const root = scene.add.container(x, y);
  const light = scene.add.image(0, -3 * S, 'fire-light').setScale(S).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.85);
  const halo = scene.add.image(0, -22 * S, 'fire-halo').setScale(S).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.5);
  const base = scene.add.image(0, 0, 'fire-base').setOrigin(0.5, 1).setScale(S);
  const flame = scene.add.sprite(0, -6 * S, 'fire-0').setOrigin(0.5, 1).setScale(S);
  const boost = scene.add.sprite(0, -6 * S, 'fire-4').setOrigin(0.5, 1).setScale(S).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
  flame.play('campfire-burn');
  boost.play({ key: 'campfire-burn', startFrame: 4 });
  root.add([light, halo, base, flame, boost]);
  let live = 0;
  const spark = (sx: number, sy: number, spread: number, big: boolean) => {
    if (live >= 12) return;
    live++;
    const p = big ? scene.add.image(Math.round(sx), Math.round(sy), 'ember-spark') : scene.add.rectangle(Math.round(sx), Math.round(sy), 1, 1, Math.random() < 0.5 ? FIRE[3] : FIRE[2]);
    p.setBlendMode(Phaser.BlendModes.ADD).setDepth(root.depth + 1);
    const dx = (Math.random() - 0.5) * spread * S, dy = -(big ? 30 + Math.random() * 30 : 18 + Math.random() * 22) * S;
    scene.tweens.add({ targets: p, x: Math.round(sx + dx), y: Math.round(sy + dy), alpha: 0, duration: 800 + Math.random() * 600, ease: 'Sine.easeOut', onComplete: () => { p.destroy(); live--; } });
  };
  const sparks = (sx: number, sy: number, n = 10, spread = 24) => { for (let i = 0; i < Math.min(12, n); i++) spark(sx, sy, spread, i % 3 === 0); };
  const ev = scene.time.addEvent({
    delay: 150, loop: true, callback: () => {
      if (Math.random() < 0.6) spark(root.x + (Math.random() - 0.5) * 10 * S, root.y - 30 * S, 12, false);
      light.setAlpha([0.7, 0.8, 0.9][Math.floor(Math.random() * 3)]);
      halo.setAlpha([0.4, 0.5, 0.55][Math.floor(Math.random() * 3)]);
      if (Math.random() < 0.15) {
        const sm = scene.add.image(root.x + Math.round((Math.random() - 0.5) * 4 * S), root.y - 46 * S, 'fx-puff').setTint(0x5a5060).setAlpha(0.45).setScale(S).setDepth(root.depth);
        scene.tweens.add({ targets: sm, y: sm.y - 24 * S, x: sm.x + 6 * S, alpha: 0, duration: 1800, onComplete: () => sm.destroy() });
      }
    },
  });
  const fire: Campfire = {
    root, heartX: x, heartY: y - 14 * S,
    flare(power = 1) {
      scene.tweens.add({ targets: boost, alpha: Math.min(1, 0.5 + 0.5 * power), duration: 140, yoyo: true, hold: 260 });
      scene.tweens.add({ targets: halo, alpha: 0.95, duration: 140, yoyo: true, hold: 260 });
      sparks(root.x, root.y - 28 * S, Math.round(6 + 4 * power), 30);
    },
    sparks,
    destroy() { ev.remove(); root.destroy(); },
  };
  root.once(Phaser.GameObjects.Events.DESTROY, () => ev.remove());
  return fire;
}

// ======================================== Закалка руны ========================================

type Movable = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform & { depth: number; setDepth(d: number): unknown };

/**
 * «Руна ложится в огонь → накаляется → выходит улучшенной» (~1.8 с). card — карта с центром в (x, y)
 * (Container с детьми вокруг 0,0 или Image с origin 0.5), в scale 1. Карта опускается в пламя (на время накала
 * огонь рисуется поверх неё), без поворота и масштаба. backX/backY — куда вернуть (по умолчанию — откуда взяли).
 * onHot — пик накала: подмените лицо карты на улучшенное / добавьте addForgedGlow; onDone — карта на месте.
 */
export function playRuneForge(
  scene: Phaser.Scene, fire: Campfire, card: Movable,
  opts: { mini?: boolean; backX?: number; backY?: number; onHot?: () => void; onDone?: () => void } = {},
): void {
  const sx = card.x, sy = card.y, d0 = card.depth, fd0 = fire.root.depth;
  const bx = opts.backX ?? sx, by = opts.backY ?? sy;
  const H = opts.mini ? MH : CH;
  const hot = scene.add.image(sx, sy, opts.mini ? 'rune-hot-mini' : 'rune-hot').setScale(card.scaleX).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
  const sync = () => { card.x = Math.round(card.x); card.y = Math.round(card.y); hot.setPosition(card.x, card.y); };
  const lift = fire.heartY - Math.round(H * 0.5) - 8;
  // 1. руна поднимается над костром и опускается в пламя
  scene.tweens.add({
    targets: card, x: fire.heartX, y: lift, duration: 340, ease: 'Quad.easeOut', onUpdate: sync,
    onComplete: () => {
      card.setDepth(fd0 - 1); hot.setDepth(fd0 - 0.5);
      scene.tweens.add({
        targets: card, y: fire.heartY - Math.round(H * 0.15), duration: 260, ease: 'Quad.easeIn', onUpdate: sync,
        onComplete: () => {
          fire.flare(0.6);
          // 2. накал
          scene.tweens.add({ targets: hot, alpha: 0.9, duration: 520, ease: 'Sine.easeIn' });
          const yH = card.y;
          scene.tweens.add({ targets: card, y: yH + 1, duration: 60, yoyo: true, repeat: 3, ease: 'Stepped', onUpdate: sync });
          scene.time.delayedCall(600, () => {
            // 3. пик: искры, подмена лица
            fire.flare(1);
            fire.sparks(card.x, card.y - H / 2, 12, 40);
            opts.onHot?.();
            // 4. выходит улучшенной
            scene.tweens.add({
              targets: card, y: lift, duration: 280, ease: 'Quad.easeOut', onUpdate: sync,
              onComplete: () => {
                card.setDepth(d0); hot.setDepth(d0 + 0.5);
                scene.tweens.add({ targets: card, x: bx, y: by, duration: 380, ease: 'Quad.easeInOut', onUpdate: sync });
                scene.tweens.add({ targets: hot, alpha: 0, duration: 700, onComplete: () => { hot.destroy(); opts.onDone?.(); } });
              },
            });
          });
        },
      });
    },
  });
}

/**
 * Насечки закалки поверх лица карты с центром (x, y): уровень 1..3 (больше — как 3), мягкий пульс накала.
 * Добавьте в контейнер карты над лицом. Image.destroy() снимает твин. scale — как у карты (целый).
 */
export function addForgedGlow(scene: Phaser.Scene, x: number, y: number, level: number, mini = false, scale = 1): Phaser.GameObjects.Image {
  const l = Math.max(1, Math.min(3, Math.floor(level)));
  const img = scene.add.image(x, y, mini ? `rune-forged-mini-${l}` : `rune-forged-${l}`).setScale(Math.max(1, Math.round(scale))).setBlendMode(Phaser.BlendModes.ADD);
  const tw = scene.tweens.add({ targets: img, alpha: { from: 1, to: 0.65 }, duration: 900 + l * 100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  img.once(Phaser.GameObjects.Events.DESTROY, () => tw.remove());
  return img;
}

// ======================================== Свиток мастерства ========================================

/** Раскладка свитка в пикселях (scale 1; от верхнего левого угла бумаги). */
export const SCROLL_LAYOUT = { w: 208, h: 76, lineY: 20, pipsY: 50, sealX: 84, sealY: 20 } as const;

export interface MasteryScrollOpts {
  /** Целый масштаб, по умолчанию 1 (свиток 208×76 на экране 640×400). */
  scale?: number;
  fromLevel: number;
  toLevel: number;
  /** Свиток развернулся: добавьте текст в контейнер (координаты от центра; строка комбинации — на lineY, над разделителем). */
  onOpen?: (c: Phaser.GameObjects.Container, layout: { w: number; h: number; lineY: number; pipsY: number }) => void;
  /** Сколько держать развёрнутым после роста уровня, мс (по умолчанию 900). 0 — не сворачивать (уберите сами). */
  hold?: number;
  onDone?: () => void;
}

/**
 * Пак мастерства: над углями поднимается свиток, разворачивается, строка комбинации вспыхивает,
 * гнёзда уровня загораются от fromLevel до toLevel (≤ 10 гнёзд, искры ≤ 8 на гнездо), печать опускается; затем
 * свиток сворачивается и гаснет. x, y — центр свитка. Возвращает контейнер (destroy() — прервать).
 */
export function playMasteryScroll(scene: Phaser.Scene, x: number, y: number, opts: MasteryScrollOpts): Phaser.GameObjects.Container {
  const S = Math.max(1, Math.round(opts.scale ?? 1)), L = SCROLL_LAYOUT;
  x = Math.round(x); y = Math.round(y);
  const c = scene.add.container(x, y);
  const coalY = (L.h / 2 + 22) * S;
  const coalGlow = scene.add.image(0, coalY - 4 * S, 'fire-light').setScale(S).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.7);
  const coals = scene.add.image(0, coalY, 'coals').setScale(S);
  const paper = scene.add.image(0, 0, 'scroll-paper').setScale(S);
  const rodL = scene.add.image(0, 0, 'scroll-rod').setScale(S);
  const rodR = scene.add.image(0, 0, 'scroll-rod').setScale(S).setFlipX(true);
  const text = scene.add.container(0, 0).setAlpha(0);
  c.add([coalGlow, coals, paper, text, rodL, rodR]);
  c.setAlpha(0);
  const cy0 = y;
  c.y = y + 12 * S;
  const glowEv = scene.time.addEvent({ delay: 180, loop: true, callback: () => coalGlow.setAlpha([0.55, 0.7, 0.85][Math.floor(Math.random() * 3)]) });
  const toLocal = (v: number) => Math.round(v);
  const ember = (ex: number, ey: number, n: number) => {
    for (let i = 0; i < Math.min(8, n); i++) {
      const p = i % 2 ? scene.add.image(ex, ey, 'ember-spark') : scene.add.rectangle(ex, ey, S, S, FIRE[3]);
      p.setBlendMode(Phaser.BlendModes.ADD);
      c.add(p);
      const a = (i / n) * Math.PI * 2 + 0.3, d = (8 + (i % 3) * 4) * S;
      scene.tweens.add({ targets: p, x: toLocal(ex + Math.cos(a) * d), y: toLocal(ey + Math.sin(a) * d - 6 * S), alpha: 0, duration: 450 + (i % 3) * 100, onComplete: () => p.destroy() });
    }
  };
  // угли посылают искры вверх, к свитку
  const rise = scene.time.addEvent({
    delay: 140, loop: true, callback: () => {
      const p = scene.add.rectangle(Math.round((Math.random() - 0.5) * 80 * S), coalY - 6 * S, S, S, FIRE[Math.random() < 0.5 ? 2 : 3]).setBlendMode(Phaser.BlendModes.ADD);
      c.addAt(p, 2);
      scene.tweens.add({ targets: p, y: p.y - (16 + Math.random() * 12) * S, alpha: 0, duration: 900, onComplete: () => p.destroy() });
    },
  });
  c.once(Phaser.GameObjects.Events.DESTROY, () => { rise.remove(); glowEv.remove(); });
  const setOpen = (w: number) => {
    const iw = Math.round(w / 2) * 2;
    paper.setCrop((L.w - iw) / 2, 0, iw, L.h);
    rodL.x = -(iw / 2 + 4) * S; rodR.x = (iw / 2 + 4) * S;
  };
  setOpen(0);
  const prog = { w: 0 };
  scene.tweens.add({ targets: c, alpha: 1, y: cy0, duration: 320, ease: 'Quad.easeOut', onUpdate: () => { c.y = Math.round(c.y); } });
  scene.tweens.add({
    targets: prog, w: L.w, delay: 320, duration: 520, ease: 'Cubic.easeOut', onUpdate: () => setOpen(prog.w),
    onComplete: () => {
      if (!c.active) return;
      const lineY = (L.lineY - L.h / 2) * S, pipsY = (L.pipsY - L.h / 2) * S;
      opts.onOpen?.(text, { w: L.w * S, h: L.h * S, lineY, pipsY });
      scene.tweens.add({ targets: text, alpha: 1, duration: 160 });
      // вспышка строки комбинации
      const band = scene.add.rectangle(0, lineY, (L.w - 40) * S, 12 * S, 0xa05018).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
      c.add(band);
      scene.tweens.add({ targets: band, alpha: 0.85, duration: 110, yoyo: true, repeat: 1, onComplete: () => band.destroy() });
      ember(-(L.w / 2 - 24) * S, lineY, 4);
      ember((L.w / 2 - 24) * S, lineY, 4);
      // гнёзда уровня
      const total = Math.max(1, Math.min(10, opts.toLevel));
      const from = Math.max(0, Math.min(total, opts.fromLevel));
      const step = 12;
      const pips: Phaser.GameObjects.Image[] = [];
      for (let i = 0; i < total; i++) {
        const px = Math.round((i - (total - 1) / 2) * step) * S;
        pips.push(scene.add.image(px, pipsY, i < from ? 'mastery-pip-on' : 'mastery-pip-off').setScale(S));
      }
      c.add(pips);
      for (let i = from; i < total; i++) {
        scene.time.delayedCall(360 + (i - from) * 220, () => {
          if (!c.active) return;
          pips[i].setTexture('mastery-pip-on');
          scene.tweens.add({ targets: pips[i], y: pipsY - 3 * S, duration: 90, yoyo: true, ease: 'Quad.easeOut', onComplete: () => { pips[i].y = pipsY; } });
          ember(pips[i].x, pipsY, 8);
        });
      }
      const tSeal = 360 + (total - from) * 220 + 80;
      scene.time.delayedCall(tSeal, () => {
        if (!c.active) return;
        const sy = (L.sealY - L.h / 2) * S;
        const sl = scene.add.image(L.sealX * S, sy - 14 * S, 'mastery-seal').setScale(S).setAlpha(0);
        c.add(sl);
        scene.tweens.add({
          targets: sl, y: sy, alpha: 1, duration: 180, ease: 'Quad.easeIn', onUpdate: () => { sl.y = Math.round(sl.y); },
          onComplete: () => { scene.cameras.main.shake(80, 0.003); ember(sl.x, sl.y, 6); },
        });
      });
      const hold = opts.hold ?? 900;
      if (hold > 0) scene.time.delayedCall(tSeal + 200 + hold, () => {
        if (!c.active) return;
        scene.tweens.add({ targets: text, alpha: 0, duration: 120 });
        c.each((o: Phaser.GameObjects.GameObject) => { if (o !== paper && o !== rodL && o !== rodR && o !== coals && o !== coalGlow && o !== text) scene.tweens.add({ targets: o, alpha: 0, duration: 150 }); });
        scene.tweens.add({
          targets: prog, w: 0, duration: 380, ease: 'Cubic.easeIn', onUpdate: () => setOpen(prog.w),
          onComplete: () => scene.tweens.add({ targets: c, alpha: 0, y: cy0 - 10 * S, duration: 260, onUpdate: () => { c.y = Math.round(c.y); }, onComplete: () => { c.destroy(); opts.onDone?.(); } }),
        });
      });
    },
  });
  return c;
}
