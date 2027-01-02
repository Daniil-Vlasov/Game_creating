import type Phaser from 'phaser';
import { Pix, canvasTexture, rng } from './pixelArt';
import { touchTexture } from './textureCare';
import { type EnvPalette, envPalette, lerpColor, shade } from './palette';
import { PERCH_AX, PERCH_AY, PERCH_FRAMES, PERCH_H, PERCH_W, PLACES, type PlaceRef, depthOf, drawLandmark, landmarkPerches, marshPools, perchedCrow, placeDarkness, placeIndex, placePalette, riverBand } from './places';
import { depthFar, depthFront, depthGround, depthHaze, depthMid, depthNear, depthWall, type Spot } from './hallScenery';
import { battleTextureSteps, buildBattleBackdrop } from './battleScenery';

/** Сложение света. Само число: картинки рисует и фоновый поток, где движка нет. */
const ADD = 1;

/**
 * Многослойный параллакс-фон «уют с тенью», вид сбоку.
 * Слои (сзади вперёд): небо → облака → дальние горы с руиной → холмы с деревней и лесом →
 * ближние деревья/фонари/надгробия → земля с тропой → туман → частицы → передний план → виньетка.
 * Все слои шириной 640 и тайлятся по X. Ключи текстур стабильны (env-*), финальные арты можно подменить.
 */

const TW = 640;

/**
 * v0.9 «Сцена до краёв»: сколько максимум бывает видно за пределами 640×400 (логические px; соотношение до 3:1 и до 4:3).
 * Фоны рисуются до этих границ сразу — смена размера окна их не трогает. Рисунок в центре 0..640 не меняется.
 * Реэкспорт для UI — `VIEW_MAX` в src/ui/viewport.ts.
 */
export const BLEED = { left: -280, right: TW + 280, top: -70, bottom: 400 + 70 } as const;
/** Ширина боковой полосы фона (слева −280..0 и справа 640..920). */
export const EDGE_W = -BLEED.left;
const BLEED_W = BLEED.right - BLEED.left;

/**
 * Боковые продолжения 640-картинки: зеркальные копии слева и справа (шов без разрыва — соседние пиксели совпадают).
 * Для слоёв, которые не тайлятся (дальний план боя, земля, реквизит). Возвращает созданные копии.
 */
export function mirrorWings(scene: Phaser.Scene, key: string, y: number, originY = 0, depth?: number): Phaser.GameObjects.Image[] {
  return [-TW, TW].map((x) => {
    const im = scene.add.image(x, y, key).setOrigin(0, originY).setFlipX(true);
    if (depth !== undefined) im.setDepth(depth);
    return im;
  });
}

/** Небо по краям: тот же градиент и звёзды, без светила (иначе второе солнце у края). Ключ — `${skyKey}-edge`. */
/** Цвет светила: солнце, луна, к концу дороги - багровая. */
export const discColor = (pal: EnvPalette, d: number): number => (d < 0.5 ? pal.sun : lerpColor(pal.sun, 0xd04040, Math.max(0, (d - 0.7) * 2.5)));

export function skyEdgeTexture(scene: Phaser.Scene, skyKey: string, pal: EnvPalette, d: number, G: number, seed: number, place = -1): string {
  const key = `${skyKey}-edge`;
  const deep = depthOf(place);
  if (deep) {
    // под землей у левого и правого края - свои куски стены, без шва
    for (const [k, x] of [[key, BLEED.left], [`${key}-r`, TW]] as const) if (!scene.textures.exists(k)) canvasTexture(scene, k, EDGE_W, G + 20, (p) => depthWall(p, pal, deep, G, x));
    return key;
  }
  if (!scene.textures.exists(key)) canvasTexture(scene, key, EDGE_W, G + 20, (p) => drawSky(p, pal, d, G, rng(seed + 977), null));
  return key;
}
export function skyEdges(scene: Phaser.Scene, skyKey: string, pal: EnvPalette, d: number, G: number, seed: number, scrollFactor = 1, place = -1): void {
  const key = skyEdgeTexture(scene, skyKey, pal, d, G, seed, place), deep = depthOf(place) !== null;
  for (const x of [BLEED.left, TW]) scene.add.image(x, 0, deep && x > 0 ? `${key}-r` : key).setOrigin(0).setScrollFactor(scrollFactor);
  // выше неба (экраны 4:3) — цвет верха неба
  scene.add.rectangle(BLEED.left, BLEED.top, BLEED_W, -BLEED.top, pal.skyTop).setOrigin(0).setScrollFactor(scrollFactor);
}
/** Холст крупного объекта места (1×, на экране ×2). */
const LM_W = 320;
const LM_H = 110;

export interface SceneryOpts {
  darkness: number;
  groundY: number;
  /** Нижняя граница отрисовки (для боя — край стола). */
  bottom?: number;
  seed?: number;
  foreground?: boolean;
  particles?: boolean;
  /** v0.8: место поля (0..6 или id из places.ts). Без place — старый фон (титул, таверна). */
  place?: PlaceRef;
  /** Сколько уже пройдено по этому месту: слои начинаются отсюда, соседние точки не выглядят одинаково. */
  from?: number;
  /** v0.8: 'walk' — вид сбоку (по умолчанию), 'battle' — вид со спины героя (BATTLE_HORIZON, bottom = верх стола). */
  mode?: 'walk' | 'battle';
}

export interface Scenery {
  update(scrollX: number, time: number): void;
  /** Крупный объект места окажется серединой в x экрана, когда камера дойдет до scrollX (башня над воротами Кхарадуна). */
  aim?(x: number, scrollX: number): void;
  lamps: Phaser.GameObjects.Image[];
  /** Что можно коснуться на ближнем плане (подземелье): [вид, X, высота]. */
  spots: Spot[];
  /** Кхарадун: убрать фигуры ближнего плана в этих местах рисунка (0-640). Звать до касаний по spots. */
  gaps?(xs: number[]): void;
}

// ---------------------------------------------------------------- небо

/** Небо до горизонта G (+20px запаса). sun — своя позиция светила (бой «из-за спины»). */
export function drawSky(p: Pix, pal: EnvPalette, d: number, G: number, r: () => number, sun?: { x: number; y: number } | null): void {
  const SW = p.w; // 640 — основное небо; EDGE_W — боковые полосы (v0.9)
  const mid = Math.round(G * 0.5);
  p.ditherV(0, 0, SW, mid, pal.skyTop, pal.skyMid);
  p.ditherV(0, mid, SW, G - mid + 20, pal.skyMid, pal.skyBottom);
  // Свечение горизонта (закат с первых шагов — уют, переходящий в тревогу)
  const gh = 46;
  for (let y = 0; y < gh; y++) {
    const a = (y / gh) * (0.55 + d * 0.25);
    for (let x = 0; x < SW; x++) if (Pix.bayer(x, y) < a) p.px(x, G - gh + y, pal.horizonGlow, 0.6);
  }
  // Звёзды
  if (d > 0.2) {
    const k = Math.min(1, (d - 0.2) * 1.6);
    for (let i = 0, n = Math.round((160 * SW) / TW); i < n; i++) {
      const x = Math.floor(r() * SW), y = Math.floor(r() * G * 0.6);
      const big = r() < 0.08;
      p.px(x, y, pal.star, k * (0.4 + r() * 0.6));
      if (big) { p.px(x - 1, y, pal.star, k * 0.5); p.px(x + 1, y, pal.star, k * 0.5); p.px(x, y - 1, pal.star, k * 0.5); p.px(x, y + 1, pal.star, k * 0.5); }
    }
  }
  // Солнце → кровавая луна (боковые полосы неба — без светила)
  if (sun === null) return;
  const sx = Math.round(sun?.x ?? 500 - d * 330);
  // вечером солнце садится за горы
  const sy = Math.round(sun?.y ?? G * (d < 0.5 ? 0.42 + Math.min(1, d / 0.42) * 0.26 : 0.42 - d * 0.22));
  const disc = discColor(pal, d);
  for (const [rad, a] of [[30, 0.12], [22, 0.2], [16, 0.35]] as const) {
    for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
      if (x * x + y * y <= rad * rad && Pix.bayer(sx + x, sy + y) < a * 2) p.px(sx + x, sy + y, disc, 0.5);
    }
  }
  p.circle(sx, sy, 11, disc);
  if (d >= 0.5) {
    // кратеры
    p.circle(sx - 4, sy - 3, 2, shade(disc, -0.15));
    p.circle(sx + 3, sy + 4, 3, shade(disc, -0.12));
    p.circle(sx + 5, sy - 5, 1, shade(disc, -0.18));
  } else {
    p.circle(sx - 3, sy - 3, 5, shade(disc, 0.4));
  }
}

export function drawClouds(p: Pix, pal: EnvPalette, d: number, r: () => number): void {
  const count = 6;
  for (let i = 0; i < count; i++) {
    const cx = (i / count) * TW + r() * 60;
    const cy = 14 + r() * (p.h - 40);
    const len = 30 + r() * 50;
    const puffs = 5 + Math.floor(r() * 4);
    const pts: [number, number, number][] = [];
    for (let k = 0; k < puffs; k++) {
      const t = k / (puffs - 1);
      pts.push([cx + t * len, cy - Math.sin(t * Math.PI) * (6 + r() * 6), 5 + Math.round(Math.sin(t * Math.PI) * 7 + r() * 3)]);
    }
    const a = 0.95 - d * 0.25;
    for (const [x, y, rad] of pts) p.circle(x + 1, y + 3, rad, pal.cloudShadow, true, a);
    for (const [x, y, rad] of pts) p.circle(x, y, rad - 1, pal.cloudLight, true, a);
    for (const [x, y, rad] of pts) p.circle(x - 2, y - 2, Math.max(1, rad - 4), shade(pal.cloudLight, 0.25), true, a * 0.8);
    // плоское дно
    for (let x = Math.floor(cx - 6); x < cx + len + 6; x++) p.px(((x % TW) + TW) % TW, Math.round(cy + 6), pal.cloudShadow, a * 0.8);
  }
}

// ---------------------------------------------------------------- горы и холмы

function ridge(x: number, waves: [number, number, number][]): number {
  let h = 0;
  for (const [k, amp, ph] of waves) h += amp * Math.sin((x / TW) * Math.PI * 2 * k + ph);
  return h;
}

function drawMountains(p: Pix, pal: EnvPalette, d: number, place = -1): void {
  const H = p.h;
  const waves: [number, number, number][] = [[1, 18, 0.4], [3, 14, 1.2], [7, 6, 2.1], [13, 2.5, 0.3]];
  let peakX = 0, peakH = -1e9;
  const tops: number[] = [];
  for (let x = 0; x < TW; x++) {
    const top = Math.round(H * 0.42 - ridge(x, waves));
    tops.push(top);
    if (-top > peakH) { peakH = -top; peakX = x; }
  }
  const mid = lerpColor(pal.mountainLit, pal.mountainShadow, 0.5);
  for (let x = 0; x < TW; x++) {
    const top = tops[x];
    for (let y = top; y < H; y++) {
      const dy = y - top;
      const depth = dy / (H - top);
      // Освещённость по нормали: сравниваем высоту хребта слева/справа на расстоянии, растущем с глубиной
      const k = 3 + Math.floor(dy * 0.7);
      const slope = tops[(x + k) % TW] - tops[(x - k + TW) % TW];
      let c = slope > 0 ? pal.mountainLit : pal.mountainShadow;
      c = lerpColor(c, mid, Math.min(1, depth * 1.4));
      if (dy < 4 && top < H * 0.32 && d < 0.75) c = lerpColor(pal.snow, c, dy / 4);
      if (dy === 0) c = shade(c, 0.12);
      const hz = Math.min(1, depth * 1.2);
      if (Pix.bayer(x, y) < hz * 0.7) c = lerpColor(c, pal.haze, 0.4);
      p.px(x, y, c);
    }
  }
  // Руина башни на самой высокой вершине — тень с первых шагов; на погосте — замок Лича
  const bx = peakX, by = tops[peakX];
  const tower = shade(pal.mountainShadow, -0.35);
  if (place === 6) {
    const c = lerpColor(pal.mountainShadow, pal.silhouette, 0.6);
    p.rect(bx - 16, by - 18, 33, 20, c);
    for (const [tx, th, tw] of [[-14, 34, 5], [-4, 48, 7], [8, 38, 5], [15, 26, 4]] as const) {
      p.rect(bx + tx, by - th, tw, th, c);
      for (let k = 0; k < 7; k++) p.rect(bx + tx + Math.floor(k / 3), by - th - k, Math.max(1, tw - Math.floor(k / 3) * 2), 1, c);
    }
    for (let x = bx - 16; x < bx + 17; x += 3) p.rect(x, by - 20, 2, 2, c);
    p.rect(bx - 1, by - 36, 2, 3, pal.lampGlow); // одно тёплое окно — кто-то ждёт
    p.px(bx + 10, by - 26, 0xb040ff);
    return;
  }
  p.rect(bx - 4, by - 22, 9, 24, tower);
  p.rect(bx - 6, by - 4, 13, 6, tower);
  for (let i = 0; i < 9; i += 2) p.rect(bx - 4 + i, by - 25 + ((i * 3) % 4), 1, 3, tower); // обломанный край
  p.rect(bx - 1, by - 16, 2, 3, d > 0.4 ? pal.lampGlow : shade(tower, -0.3)); // окно (во тьме — кто-то зажёг свечу)
}

function drawHills(p: Pix, pal: EnvPalette, d: number, r: () => number, place = -1): number[] {
  const H = p.h;
  const waves: [number, number, number][] = [[2, 9, 1.0], [5, 5, 0.2], [9, 2, 1.7]];
  const tops: number[] = [];
  for (let x = 0; x < TW; x++) tops.push(Math.round(H * 0.45 - ridge(x, waves)));
  for (let x = 0; x < TW; x++) {
    for (let y = tops[x]; y < H; y++) {
      let c = pal.hill;
      if (Pix.bayer(x, y) < ((y - tops[x]) / (H - tops[x])) * 0.6) c = shade(c, -0.12);
      p.px(x, y, c);
    }
  }
  // Лесные кроны вдоль гребня
  for (let x = 0; x < TW; x += 4 + Math.floor(r() * 5)) {
    const rad = 3 + Math.floor(r() * 4);
    const y = tops[x] + 2;
    const pine = r() < 0.3 + d * 0.4;
    if (pine) {
      for (let k = 0; k < rad * 3; k++) {
        const w = Math.round((k / (rad * 3)) * rad);
        for (let i = -w; i <= w; i++) p.px(((x + i) % TW + TW) % TW, y - rad * 3 + k, i < 0 ? pal.forestMid : pal.forestDark);
      }
    } else {
      p.circle(x + 1, y - rad + 1, rad, pal.forestDark, true);
      p.circle(x, y - rad, rad - 1, pal.forestMid, true);
      p.circle(x - 1, y - rad - 1, Math.max(1, rad - 3), pal.forestLight, true);
    }
  }
  // Деревня: домики с тёплыми окнами (огни не гаснут даже во тьме)
  const vx = 140;
  const houses = place < 0 ? 3 : place <= 2 ? 3 - place : 0;
  for (let i = 0; i < houses; i++) {
    const hx = vx + i * 16, hy = tops[hx] + 4;
    const wall = d < 0.5 ? 0xd8c8a8 : 0x3a2a30;
    const roof = d < 0.5 ? 0xa04a3a : 0x2a1418;
    p.rect(hx, hy - 8, 11, 8, shade(wall, -0.1 * d));
    for (let k = 0; k < 5; k++) p.rect(hx - 1 + k, hy - 9 - k, 13 - k * 2, 1, roof);
    p.rect(hx + 3, hy - 6, 2, 2, pal.lampGlow);
    p.rect(hx + 7, hy - 6, 2, 2, d > 0.8 && i === 1 ? shade(wall, -0.3) : pal.lampGlow);
    if (i === 1) { p.rect(hx + 8, hy - 16, 2, 4, shade(roof, -0.2)); }
  }
  // Мельница (светлые этапы) → сломанная сторожевая башня (тёмные); в местах v0.8 её место у крупного объекта
  const mx = place >= 0 ? 60 : 430, my = tops[mx] + 3;
  if (place >= 0 && (place < 3 || place > 5)) { /* без дальней башни */ }
  else if (d < 0.5 && place < 0) {
    const c = 0xc8b898;
    for (let k = 0; k < 16; k++) p.rect(mx - 3 - Math.floor(k / 6), my - 16 + k, 7 + Math.floor(k / 3), 1, shade(c, -0.05));
    p.rect(mx - 1, my - 8, 2, 3, pal.lampGlow);
    const bc = 0x6a5040;
    p.line(mx - 10, my - 26, mx + 10, my - 6, bc);
    p.line(mx + 10, my - 26, mx - 10, my - 6, bc);
    p.circle(mx, my - 16, 1, 0x3a2a20);
  } else {
    const c = shade(pal.hill, -0.4);
    p.rect(mx - 3, my - 20, 7, 21, c);
    p.rect(mx - 4, my - 22, 2, 3, c); p.rect(mx + 1, my - 21, 2, 2, c);
    p.rect(mx, my - 14, 1, 2, pal.lampGlow);
  }
  return tops;
}

// ---------------------------------------------------------------- ближний план

function drawRoundTree(p: Pix, pal: EnvPalette, x: number, base: number, size: number, r: () => number): void {
  const th = Math.round(size * 1.3);
  // ствол с корой и корнями
  for (let y = 0; y < th; y++) {
    const w = 3 + Math.round((1 - y / th) * 2);
    for (let i = -w; i <= w; i++) p.px(x + i, base - y, i < -w + 2 ? shade(pal.bark, 0.15) : i > w - 2 ? pal.barkDark : (y * 5 + i * 3) % 11 === 0 ? pal.barkDark : pal.bark);
  }
  p.rect(x - 6, base - 1, 3, 2, pal.barkDark); p.rect(x + 4, base - 1, 3, 2, pal.barkDark);
  // крона: кластеры кругов в 3 тона + контур
  const cy = base - th - size * 0.5;
  const blobs: [number, number, number][] = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    blobs.push([x + Math.cos(a) * size * 0.75, cy + Math.sin(a) * size * 0.45, Math.round(size * (0.45 + r() * 0.2))]);
  }
  blobs.push([x, cy - size * 0.2, Math.round(size * 0.7)]);
  for (const [bx, by, br] of blobs) p.circle(bx, by, br + 1, pal.silhouette, true);
  for (const [bx, by, br] of blobs) p.circle(bx, by, br, pal.leafDark, true);
  for (const [bx, by, br] of blobs) p.circle(bx - 1, by - 2, br - 2, pal.leafMid, true);
  for (const [bx, by, br] of blobs) {
    if (by > cy + 2) continue;
    p.circle(bx - 3, by - 4, Math.max(1, br - 5), pal.leafLight, true);
  }
  // листовая фактура
  for (let i = 0; i < size * 6; i++) {
    const lx = Math.round(x + (r() - 0.5) * size * 2.2), ly = Math.round(cy + (r() - 0.5) * size * 1.4);
    if (p.filled(((lx % TW) + TW) % TW, ly)) p.px(((lx % TW) + TW) % TW, ly, r() < 0.5 ? pal.leafLight : pal.leafDark);
  }
}

function drawPine(p: Pix, pal: EnvPalette, x: number, base: number, size: number): void {
  p.rect(x - 2, base - 8, 4, 8, pal.barkDark);
  const tiers = 5;
  for (let t = 0; t < tiers; t++) {
    const tb = base - 6 - t * size * 0.45;
    const tw = Math.round(size * (1 - t / (tiers + 1)));
    const th = Math.round(size * 0.7);
    for (let k = 0; k < th; k++) {
      const w = Math.round((k / th) * tw);
      for (let i = -w - 1; i <= w + 1; i++) {
        const edge = i === -w - 1 || i === w + 1;
        const c = edge ? pal.silhouette : i < -w / 3 ? shade(pal.leafMid, 0.05) : i < w / 3 ? pal.leafDark : shade(pal.leafDark, -0.25);
        p.px(((x + i) % TW + TW) % TW, tb - th + k, c);
      }
    }
  }
}

function drawDeadTree(p: Pix, pal: EnvPalette, x: number, base: number, size: number, r: () => number): void {
  const col = shade(pal.barkDark, -0.2);
  const branch = (x0: number, y0: number, ang: number, len: number, w: number, depth: number) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    for (let i = -Math.floor(w / 2); i <= Math.floor(w / 2); i++) p.line(x0 + i, y0, x1 + i, y1, col);
    if (depth <= 0) return;
    branch(x1, y1, ang - 0.5 - r() * 0.3, len * 0.7, Math.max(1, w - 1), depth - 1);
    branch(x1, y1, ang + 0.4 + r() * 0.3, len * 0.65, Math.max(1, w - 1), depth - 1);
  };
  branch(x, base, -Math.PI / 2 + (r() - 0.5) * 0.2, size * 1.1, 5, 4);
  p.rect(x - 5, base - 1, 11, 2, col);
}

function drawLamp(p: Pix, pal: EnvPalette, x: number, base: number): void {
  const pole = pal.barkDark;
  p.rect(x, base - 30, 2, 30, pole);
  p.rect(x - 4, base - 30, 6, 2, pole);
  p.rect(x - 6, base - 28, 5, 7, 0x2a1a14);
  p.rect(x - 5, base - 27, 3, 5, pal.lampGlow);
  p.px(x - 4, base - 26, 0xffffff);
  p.rect(x - 2, base - 1, 6, 1, pole);
}

function drawGrave(p: Pix, pal: EnvPalette, x: number, base: number, cross: boolean): void {
  if (cross) {
    p.rect(x - 1, base - 14, 3, 14, pal.stoneDark);
    p.rect(x - 5, base - 11, 11, 3, pal.stoneDark);
    p.rect(x - 1, base - 14, 1, 14, pal.stone);
  } else {
    for (let y = 0; y < 12; y++) {
      const w = y < 3 ? 3 + y : 6;
      for (let i = -w; i <= w; i++) p.px(x + i, base - 12 + y, i < -w + 2 ? pal.stone : pal.stoneDark);
    }
    p.rect(x - 2, base - 8, 4, 1, shade(pal.stoneDark, -0.3));
    p.rect(x, base - 10, 1, 5, shade(pal.stoneDark, -0.3));
  }
  // мох
  p.rect(x - 4, base - 2, 3, 2, pal.grassDark);
}

function drawRuneStone(p: Pix, pal: EnvPalette, x: number, base: number, d: number): void {
  for (let y = 0; y < 22; y++) {
    const w = Math.round(4 + Math.sin((y / 22) * Math.PI) * 2);
    for (let i = -w; i <= w; i++) p.px(x + i, base - 22 + y, i < -w + 2 ? pal.stone : i > w - 2 ? shade(pal.stoneDark, -0.2) : pal.stoneDark);
  }
  const glow = d < 0.5 ? 0x7ad0e0 : 0xd04a8a;
  p.rect(x - 1, base - 17, 2, 8, glow, 0.8);
  p.rect(x - 3, base - 14, 6, 1, glow, 0.8);
}

function drawBush(p: Pix, pal: EnvPalette, x: number, base: number, size: number, r: () => number): void {
  for (let k = 0; k < 4; k++) {
    const bx = x + (k - 1.5) * size * 0.6, rad = Math.round(size * 0.5 + r() * 2);
    p.circle(bx, base - rad + 1, rad + 1, pal.silhouette, true);
    p.circle(bx, base - rad + 1, rad, pal.leafDark, true);
    p.circle(bx - 1, base - rad, Math.max(1, rad - 2), pal.leafMid, true);
  }
  for (let k = 0; k < 3; k++) p.px(x + (r() - 0.5) * size * 2, base - size * 0.6, pal.flower, 1);
}

type NearKind = 'tree' | 'oak' | 'pine' | 'dead' | 'lamp' | 'graves' | 'rune' | 'sheaf' | 'reeds' | 'column' | 'menhir';

/** Ближний план по местам v0.8: 7 слотов, слоты 2 и 5 — всегда фонари (тёплый свет в каждом месте). */
const NEAR_BY_PLACE: NearKind[][] = [
  ['oak', 'oak', 'lamp', 'tree', 'oak', 'lamp', 'pine'],
  ['oak', 'sheaf', 'lamp', 'oak', 'sheaf', 'lamp', 'tree'],
  ['oak', 'reeds', 'lamp', 'pine', 'reeds', 'lamp', 'oak'],
  ['pine', 'menhir', 'lamp', 'pine', 'rune', 'lamp', 'dead'],
  ['dead', 'column', 'lamp', 'pine', 'column', 'lamp', 'dead'],
  ['dead', 'reeds', 'lamp', 'dead', 'reeds', 'lamp', 'dead'],
  ['dead', 'graves', 'lamp', 'dead', 'graves', 'lamp', 'dead'],
  ['dead', 'column', 'lamp', 'dead', 'column', 'lamp', 'dead'],
];

function drawColumnSide(p: Pix, pal: EnvPalette, x: number, base: number, h: number, broken: boolean): void {
  const w = 5;
  p.rect(x - w - 2, base - 3, w * 2 + 5, 3, pal.stoneDark); p.rect(x - w - 2, base - 3, w * 2 + 5, 1, pal.stone);
  for (let y = 3; y < h; y++) {
    const cut = broken && y > h - 6 ? ((x + y * 3) % 5) - 2 : 0;
    for (let i = -w; i <= w + cut; i++) p.px(x + i, base - y, i < -w + 2 ? pal.stone : i > w - 2 ? shade(pal.stoneDark, -0.3) : (i + 99) % 3 === 0 ? shade(pal.stoneDark, -0.2) : pal.stoneDark);
  }
  if (!broken) { p.rect(x - w - 2, base - h - 2, w * 2 + 5, 3, pal.stone); p.rect(x - w - 2, base - h + 1, w * 2 + 5, 1, shade(pal.stoneDark, -0.3)); }
  else { p.rect(x + w + 4, base - 4, 7, 4, pal.stoneDark); p.rect(x + w + 4, base - 4, 7, 1, pal.stone); }
  for (let i = 0; i < 10; i++) p.px(x - w + ((i * 5) % (w * 2)), base - 3 - ((i * 7) % Math.max(1, h - 6)), pal.leafDark);
}

function drawSheaves(p: Pix, pal: EnvPalette, x: number, base: number): void {
  for (const dx of [-8, 6]) {
    for (let y = 0; y < 16; y++) {
      const w = Math.round(1 + y * 0.4);
      for (let i = -w; i <= w; i++) p.px(x + dx + i, base - 16 + y, (i + y) % 3 === 0 ? pal.grassDark : i < 0 ? pal.grassLight : pal.grassMid);
    }
    p.rect(x + dx - 4, base - 8, 9, 1, pal.barkDark);
  }
}

function drawNear(p: Pix, pal: EnvPalette, d: number, r: () => number, place = -1): { lamps: number[] } {
  const base = p.h - 1;
  const lamps: number[] = [];
  const slots = [40, 130, 205, 300, 380, 470, 560];
  const plan = place >= 0 ? NEAR_BY_PLACE[place] : null;
  slots.forEach((x, i) => {
    const kind = r();
    const s = 18 + Math.floor(r() * 10);
    const k: NearKind = plan ? plan[i] : i === 2 || i === 5 ? 'lamp' : i === 3 ? 'graves' : i === 6 ? 'rune' : 'tree';
    switch (k) {
      case 'lamp': drawLamp(p, pal, x, base); lamps.push(x - 3); return;
      case 'graves': drawGrave(p, pal, x - 10, base, false); drawGrave(p, pal, x + 8, base, true); if (plan) drawGrave(p, pal, x + 24, base, (i & 1) === 0); return;
      case 'rune': drawRuneStone(p, pal, x, base, d); drawBush(p, pal, x + 22, base, 9, r); return;
      case 'menhir': drawRuneStone(p, pal, x - 8, base, 1); drawGrave(p, pal, x + 12, base, false); return;
      case 'sheaf': drawSheaves(p, pal, x, base); return;
      case 'column': drawColumnSide(p, pal, x, base, 34 + (i % 2) * 14, i === 4); return;
      case 'reeds':
        for (let n = 0; n < 16; n++) {
          const rx = x + Math.round((r() - 0.5) * 34), h = 8 + Math.floor(r() * 14);
          for (let y = 0; y < h; y++) p.px(rx, base - y, y > h - 3 ? pal.grassLight : pal.grassDark);
          if (r() < 0.4) p.rect(rx, base - h - 3, 2, 4, pal.barkDark);
        }
        return;
      case 'oak': drawRoundTree(p, pal, x, base, s, r); break;
      case 'pine': drawPine(p, pal, x, base, s); break;
      case 'dead': drawDeadTree(p, pal, x, base, s * 2.2, r); break;
      default:
        if (d > 0.68 || (d > 0.45 && kind < 0.35)) drawDeadTree(p, pal, x, base, s * 2.2, r);
        else if (d > 0.3 && kind < 0.6) drawPine(p, pal, x, base, s);
        else drawRoundTree(p, pal, x, base, s, r);
    }
    if (r() < 0.6 && k !== 'dead') drawBush(p, pal, x + 18, base, 8, r);
  });
  // Изгородь (у жилья) → костяная ограда (погост)
  if (place < 0 || place <= 1) {
    for (let x = 230; x < 290; x += 8) {
      p.rect(x, base - 12, 2, 12, pal.bark);
      if (!(d > 0.6 && x === 262)) p.rect(x - 3, base - 9, 9, 2, shade(pal.bark, 0.1));
    }
  } else if (place === 6) {
    for (let x = 226; x < 290; x += 9) {
      p.rect(x, base - 14, 2, 14, 0xb8b0a0); p.rect(x + 1, base - 14, 1, 14, 0x7a7068);
      if (x % 27 === 1) p.circle(x + 1, base - 16, 2, 0xc8c0b0);
      p.rect(x + 2, base - 10, 7, 1, 0x8a8078);
    }
  }
  return { lamps };
}

// ---------------------------------------------------------------- земля

function drawGround(p: Pix, pal: EnvPalette, d: number, r: () => number, pathTop: number, pathH: number, place = -1): void {
  const H = p.h;
  p.ditherV(0, 6, TW, H - 6, pal.dirt, pal.dirtDark);
  // трава
  for (let x = 0; x < TW; x++) {
    const blade = 2 + Math.floor(r() * 5);
    for (let y = 0; y < 8; y++) p.px(x, y + 2, y < 2 ? pal.grassLight : y < 5 ? pal.grassMid : pal.grassDark);
    for (let y = 0; y < blade; y++) p.px(x, 2 - y + 1, y === blade - 1 ? pal.grassLight : pal.grassMid);
  }
  // свисающая трава над землёй
  for (let x = 0; x < TW; x += 2 + Math.floor(r() * 3)) p.rect(x, 10, 1, 1 + Math.floor(r() * 3), pal.grassDark);
  // тропа из булыжников
  if (pathH > 0) {
    p.rect(0, pathTop, TW, pathH, pal.pathDark);
    for (let row = 0; row < pathH; row += 5) {
      let x = (row * 7) % 9 - 6;
      while (x < TW) {
        const w = 5 + Math.floor(r() * 6), h = 4;
        for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
          if ((xx === 0 || xx === w - 1) && (yy === 0 || yy === h - 1)) continue;
          const c = yy === 0 ? pal.pathLight : yy === h - 1 ? shade(pal.path, -0.18) : pal.path;
          p.px((x + xx + TW) % TW, pathTop + row + yy, c);
        }
        x += w + 1;
      }
    }
    // края тропы
    for (let x = 0; x < TW; x++) { p.px(x, pathTop, pal.grassDark); if (r() < 0.4) p.px(x, pathTop - 1, pal.grassMid); }
  }
  // цветы (светлые) → грибы, кости, свечи (тёмные)
  for (let i = 0; i < 60; i++) {
    const x = Math.floor(r() * TW), y = 3 + Math.floor(r() * 5);
    if (r() > d) {
      p.px(x, y - 1, r() < 0.5 ? pal.flower : pal.flower2);
      p.px(x, y, pal.grassDark);
    } else if (r() < 0.5) {
      p.rect(x - 1, y - 2, 3, 1, 0xa02a2a); p.px(x, y - 3, 0xa02a2a); p.px(x, y - 1, 0xe8d8c8); p.px(x - 1, y - 2, 0xffffff);
    } else {
      p.rect(x - 1, y, 3, 1, 0xd8d0c0); p.px(x - 2, y - 1, 0xd8d0c0); p.px(x + 2, y + 1, 0xd8d0c0);
    }
  }
  // камни в земле
  for (let i = 0; i < 30; i++) {
    const x = Math.floor(r() * TW), y = pathTop + pathH + 3 + Math.floor(r() * Math.max(1, H - pathTop - pathH - 6));
    if (y >= H - 1) continue;
    p.rect(x, y, 3, 2, pal.stoneDark); p.px(x, y, pal.stone);
  }
  // v0.8: детали мест у кромки поля
  if (place === 1) {
    // колосья у тропы
    for (let x = 0; x < TW; x += 2) {
      const h = 4 + Math.floor(r() * 5);
      for (let y = 0; y < h; y++) p.px(x, 4 - y, y >= h - 2 ? lerpColor(pal.grassLight, 0xf0d070, 0.4) : pal.grassMid);
    }
  } else if (place === 5) {
    marshPools(p, pal, pathTop + pathH + 6, H - 4, 7, r);
  } else if (place === 6) {
    for (let i = 0; i < 12; i++) {
      const x = Math.floor(r() * TW), y = pathTop + pathH + 6 + Math.floor(r() * Math.max(1, H - pathTop - pathH - 10));
      p.rect(x - 1, y, 3, 1, pal.stoneDark); p.rect(x, y - 2, 1, 2, 0xe8d8c0); p.px(x, y - 3, pal.lampGlow);
    }
  }
}

function drawForeground(p: Pix, pal: EnvPalette, r: () => number): void {
  const H = p.h;
  for (let x = 0; x < TW; x += 30 + Math.floor(r() * 70)) {
    const h = 12 + Math.floor(r() * 30);
    for (let k = 0; k < 9; k++) {
      const lean = (k - 4) * (0.25 + r() * 0.2);
      const bh = h * (0.5 + r() * 0.5);
      for (let y = 0; y < bh; y++) p.px(((Math.round(x + lean * y) % TW) + TW) % TW, H - 1 - y, pal.silhouette);
    }
  }
}

function drawFog(p: Pix, pal: EnvPalette, r: () => number): void {
  for (let i = 0; i < 9; i++) {
    const cx = r() * TW, cy = p.h * (0.3 + r() * 0.4), rx = 40 + r() * 60, ry = 6 + r() * 8;
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
      const t = (x * x) / (rx * rx) + (y * y) / (ry * ry);
      if (t > 1) continue;
      const px = ((Math.round(cx + x) % TW) + TW) % TW, py = Math.round(cy + y);
      if (Pix.bayer(px, py) < (1 - t) * 0.9) p.px(px, py, pal.fog, 0.35);
    }
  }
}

// ---------------------------------------------------------------- сборка

/** Кэш огней по ключу набора текстур места (текстуры мест не перерисовываются при повторном входе). */
const placeLampCache = new Map<string, { lamps: number[]; marks: [number, number][]; spots: Spot[] }>();

export interface SceneryTextureSet {
  keys: { sky: string; clouds: string; mountains: string; hills: string; landmark: string | null; near: string; ground: string; fog: string; fg: string };
  lamps: number[];
  /** Огни крупного объекта места: [x, y от низа слоя landmark]. */
  marks: [number, number][];
  /** Что на ближнем плане можно коснуться (подземелье). */
  spots: Spot[];
}

export function generateSceneryTextures(scene: Phaser.Scene, o: SceneryOpts): SceneryTextureSet {
  const hasPlace = o.place !== undefined;
  const place = hasPlace ? placeIndex(o.place) : -1;
  const d = hasPlace ? placeDarkness(place, o.darkness) : o.darkness;
  const pal = hasPlace ? placePalette(place, d) : envPalette(d);
  const G = o.groundY;
  const bottom = o.bottom ?? 400;
  const seed = o.seed ?? 7;
  // Места кэшируются по (место, ступень темноты, геометрия); seed у мест фиксирован — одно место выглядит одинаково.
  const pre = hasPlace ? `env-p${place}-${Math.round(d * 20)}-${G}-${bottom}-${o.foreground ? 1 : 0}-` : 'env-';
  const pseed = hasPlace ? 101 + place * 17 : seed;
  const keys = {
    sky: pre + 'sky', clouds: pre + 'clouds', mountains: pre + 'mountains', hills: pre + 'hills',
    landmark: hasPlace ? pre + 'landmark' : null, near: pre + 'near', ground: pre + 'ground', fog: pre + 'fog', fg: pre + 'fg',
  };
  const cached = hasPlace ? placeLampCache.get(pre) : undefined;
  if (cached && scene.textures.exists(keys.ground) && scene.textures.exists(keys.near)) { touchTexture(keys.ground); return { keys, ...cached }; }
  const deep = depthOf(place);
  canvasTexture(scene, keys.sky, TW, G + 20, (p) => (deep ? depthWall(p, pal, deep, G) : drawSky(p, pal, d, G, rng(pseed))));
  canvasTexture(scene, keys.clouds, TW, Math.round(G * 0.55), (p) => (deep ? depthHaze(p, pal, rng(pseed + 1)) : drawClouds(p, pal, d, rng(pseed + 1))));
  canvasTexture(scene, keys.mountains, TW, 130, (p) => (deep ? depthFar(p, pal, deep) : drawMountains(p, pal, d, place)));
  canvasTexture(scene, keys.hills, TW, 90, (p) => (deep ? depthMid(p, pal, deep, rng(pseed + 2)) : void drawHills(p, pal, d, rng(pseed + 2), place)));
  let marks: [number, number][] = [];
  if (keys.landmark) {
    // Крупный объект места рисуется в 1× на холсте 320×LM_H и показывается ×2 (средний план, плотность пикселя как у героя).
    canvasTexture(scene, keys.landmark, LM_W, LM_H, (p) => {
      const r = rng(pseed + 7);
      const B = p.h - 3;
      if (PLACES[place].id === 'bridge') riverBand(p, pal, B - 7, p.h - 1, r);
      if (PLACES[place].id === 'marsh') marshPools(p, pal, B - 3, p.h - 1, 6, r);
      marks = drawLandmark(p, pal, place, d, LM_W / 2, B, r).map(([x, y]) => [x * 2, (p.h - y) * 2] as [number, number]);
    });
    // v0.9.1 П91-8: кадры живой вороны на ориентире (цвет силуэта места)
    for (let f = 0; f < PERCH_FRAMES; f++) canvasTexture(scene, `${pre}perch-${f}`, PERCH_W, PERCH_H, (p) => perchedCrow(p, f, pal.silhouette));
  }
  let lamps: number[] = [];
  const spots: Spot[] = [];
  canvasTexture(scene, keys.near, TW, 150, (p) => (lamps = deep ? depthNear(p, pal, deep, rng(pseed + 3), spots) : drawNear(p, pal, d, rng(pseed + 3), place).lamps));
  const gh = bottom - G;
  const pathTop = Math.min(gh - 4, gh > 60 ? 30 : 14);
  const pathH = gh > 60 ? 34 : Math.max(0, gh - pathTop - 2);
  canvasTexture(scene, keys.ground, TW, gh, (p) => (deep ? depthGround(p, pal, deep, rng(pseed + 4), pathTop, pathH) : drawGround(p, pal, d, rng(pseed + 4), pathTop, pathH, place)));
  canvasTexture(scene, keys.fog, TW, 60, (p) => drawFog(p, pal, rng(pseed + 5)));
  if (o.foreground) canvasTexture(scene, keys.fg, TW, 50, (p) => (deep ? depthFront(p, pal, rng(pseed + 6)) : drawForeground(p, pal, rng(pseed + 6))));
  if (hasPlace) placeLampCache.set(pre, { lamps, marks, spots });
  return { keys, lamps, marks, spots };
}

export interface PreloadOpts {
  /** walk — слои прогулки (вид сбоку), battle — фон боя (вид со спины героя). */
  mode?: 'walk' | 'battle';
  /** Горизонт прогулки (для battle не нужен). */
  groundY?: number;
  /** Нижний край фона: 400 для прогулки, верх стола для боя. */
  bottom?: number;
}

/**
 * Шаги генерации текстур мест: для боя — по холсту на шаг, для прогулки — по месту на шаг.
 * Уже готовые (в кэше) шаги не попадают в список. Выполнять подряд или по кадру на шаг (без рывка).
 */
export function placeSteps(scene: Phaser.Scene, places: { place: PlaceRef; darkness: number }[], o: PreloadOpts = {}): (() => void)[] {
  const out: (() => void)[] = [];
  for (const q of places) {
    if (o.mode === 'battle') {
      const place = placeIndex(q.place);
      out.push(...battleTextureSteps(scene, { place, darkness: placeDarkness(place, q.darkness), bottom: o.bottom ?? 232 }));
    } else {
      out.push(() => void generateSceneryTextures(scene, { place: q.place, darkness: q.darkness, groundY: o.groundY ?? 300, bottom: o.bottom ?? 400, foreground: true }));
    }
  }
  return out;
}

/** Заранее сгенерировать текстуры мест (без рывка при смене места или входе в бой) — сразу, одним вызовом. */
export function preloadPlaces(scene: Phaser.Scene, places: { place: PlaceRef; darkness: number }[], o: PreloadOpts = {}): void {
  for (const f of placeSteps(scene, places, o)) f();
}

/** Пыль в свете жаровен; на дне - искры снизу. */
export function depthMotes(scene: Phaser.Scene, id: string, G: number, bottom: number, k: number, scroll: number): void {
  const L = BLEED.left, R = BLEED.right;
  scene.add.particles(0, 0, 'px', {
    x: { min: L, max: R }, y: { min: 30, max: bottom - 20 }, lifespan: 6000, speedX: { min: -5, max: 5 }, speedY: { min: -4, max: 5 },
    scale: { min: 0.4, max: 0.9 }, alpha: { start: 0, end: 0, ease: (t: number) => Math.sin(t * Math.PI) * 0.8 }, tint: 0xa8bcd4, frequency: 260 * k,
  }).setScrollFactor(scroll);
  if (id === 'lake') scene.add.particles(0, 0, 'px', { // капли со свода
    x: { min: L, max: R }, y: 24, lifespan: 1500, speedY: 40, gravityY: 190, scaleY: 1.6, scaleX: 0.5, alpha: 0.8, tint: 0xa8f4ff, frequency: 420 * k,
  }).setScrollFactor(scroll);
  if (id === 'forges' || id === 'throne') scene.add.particles(0, 0, 'px', {
    x: { min: L, max: R }, y: G + 20, lifespan: 5200, speedY: { min: -46, max: -16 }, speedX: { min: -8, max: 10 },
    scale: { start: 1, end: 0.3 }, alpha: { start: 0.9, end: 0 }, tint: [0xff7030, 0xffb040, 0xd04020], blendMode: 'ADD', frequency: 170 * k,
  }).setScrollFactor(scroll);
}

/** Создаёт слои сцены. Возвращает update(scrollX, time) для параллакса и анимации. */
export function buildScenery(scene: Phaser.Scene, o: SceneryOpts): Scenery {
  const hasPlace = o.place !== undefined;
  const place = hasPlace ? placeIndex(o.place) : -1;
  const d = hasPlace ? placeDarkness(place, o.darkness) : o.darkness;
  if (o.mode === 'battle') return buildBattleBackdrop(scene, { darkness: d, bottom: o.bottom ?? 232, seed: o.seed, place: hasPlace ? place : undefined });
  const { keys, lamps, marks, spots } = generateSceneryTextures(scene, o);
  const pal = hasPlace ? placePalette(place, d) : envPalette(d);
  const G = o.groundY;
  const bottom = o.bottom ?? 400;
  const fogK = hasPlace ? PLACES[place].fog : 0, under = depthOf(place);
  const fix = <T extends Phaser.GameObjects.Components.ScrollFactor>(g: T) => g.setScrollFactor(0);

  // v0.9: слои-тайлы шириной BLEED (−280..920) со сдвигом тайла на BLEED.left — центр 0..640 пиксель в пиксель как раньше
  const L = BLEED.left;
  fix(scene.add.image(0, 0, keys.sky).setOrigin(0));
  skyEdges(scene, keys.sky, pal, d, G, hasPlace ? 101 + place * 17 : (o.seed ?? 7), 0, place);
  const clouds = fix(scene.add.tileSprite(L, 4, BLEED_W, Math.round(G * 0.55), keys.clouds).setOrigin(0));
  const mountains = fix(scene.add.tileSprite(L, G - 20, BLEED_W, 130, keys.mountains).setOrigin(0, 1));
  const fogFar = fix(scene.add.tileSprite(L, G - 70, BLEED_W, 60, keys.fog).setOrigin(0).setAlpha(Math.min(1, 0.5 + d * 0.3 + fogK)));
  const hills = fix(scene.add.tileSprite(L, G + 2, BLEED_W, 90, keys.hills).setOrigin(0, 1));
  const landmark = keys.landmark
    ? [0, 1, 2, 3].map(() => fix(scene.add.image(0, G + 4, keys.landmark!).setOrigin(0, 1).setScale(2)))
    : null;
  // v0.9.1 П91-8: вороны, сидящие на ориентире, — живые спрайты поверх каждой копии ориентира (тот же параллакс).
  // Каждые 0,62–0,93 с ворона меняет позу по кругу «сидит → клюёт → повернулась → машет крыльями»:
  // за любую секунду поза сменяется 1–2 раза и не повторяется — неподвижной вороны нет. Без твинов и частиц.
  const perches = keys.landmark ? landmarkPerches(place, LM_W / 2, LM_H - 3) : [];
  const perchKey = keys.landmark ? keys.landmark.replace(/landmark$/, 'perch-') : '';
  const perched = landmark ? landmark.map(() => perches.map(() => fix(scene.add.image(0, 0, perchKey + '0').setOrigin(0).setScale(2)))) : [];
  const POSES: [number, boolean][] = [[0, false], [1, false], [0, true], [2, true]];
  // огни повторяются через 640 — копии слева и справа, чтобы на боковых полосах они тоже светились
  const COPIES = [0, -TW, TW];
  const markGlows = marks.flatMap(([, y]) => COPIES.map(() =>
    fix(scene.add.image(0, G + 3 - y, 'glow').setBlendMode(ADD).setTint(pal.lampGlow).setAlpha(0.5 + d * 0.35).setScale(0.8))),
  );
  const fogMid = landmark && fogK > 0 ? fix(scene.add.tileSprite(L, G - 34, BLEED_W, 60, keys.fog).setOrigin(0).setAlpha(fogK * 1.4)) : null;
  const near = fix(scene.add.tileSprite(L, G + 4, BLEED_W, 150, keys.near).setOrigin(0, 1));
  const lampGlows = lamps.flatMap(() => COPIES.map(() =>
    fix(scene.add.image(0, G + 4 - 24, 'glow').setBlendMode(ADD).setTint(pal.lampGlow).setAlpha(under ? 0.34 : 0.55 + d * 0.3).setScale(1.2))),
  );
  const ground = fix(scene.add.tileSprite(L, G, BLEED_W, bottom - G, keys.ground).setOrigin(0));
  const fogNear = fix(scene.add.tileSprite(L, G - 40, BLEED_W, 60, keys.fog).setOrigin(0).setAlpha(Math.min(1, 0.25 + d * 0.45 + fogK * 0.5)));
  fogNear.tilePositionX = 200 + L;
  // плотность частиц прежняя: область шире в BLEED_W / TW раз — частиц во столько же раз чаще
  const k = TW / BLEED_W;

  // Частицы: светлячки (уют) → угли и пепел (мрак)
  if (under && o.particles !== false) depthMotes(scene, under, G, bottom, k, 0);
  if (!under && o.particles !== false) {
    const fireflies = Math.round(14 * (1 - d));
    if (fireflies > 0) {
      scene.add.particles(0, 0, 'px', {
        x: { min: BLEED.left, max: BLEED.right }, y: { min: G - 90, max: G + 10 },
        lifespan: 4000, speedX: { min: -8, max: 8 }, speedY: { min: -6, max: 4 },
        scale: { min: 0.5, max: 1 }, alpha: { start: 0, end: 0, ease: (t: number) => Math.sin(t * Math.PI) * 2 },
        tint: 0xe8ff80, blendMode: 'ADD', frequency: (4000 / fireflies) * k, quantity: 1,
      }).setScrollFactor(0);
    }
    if (d > 0.45) {
      scene.add.particles(0, 0, 'px', {
        x: { min: BLEED.left, max: BLEED.right }, y: G + 20, lifespan: 5000,
        speedY: { min: -30, max: -12 }, speedX: { min: -6, max: 10 },
        scale: { start: 1, end: 0.3 }, alpha: { start: 0.9, end: 0 },
        tint: [0xff7030, 0xffb040, 0xd04020], blendMode: 'ADD', frequency: (600 - d * 400) * k,
      }).setScrollFactor(0);
    }
    if (d > 0.65) {
      scene.add.particles(0, 0, 'px', {
        x: { min: BLEED.left, max: BLEED.right + 100 }, y: -4, lifespan: 9000,
        speedY: { min: 10, max: 22 }, speedX: { min: -18, max: -6 },
        scale: 0.5, alpha: { start: 0.6, end: 0 }, tint: 0x9a8a90, frequency: 260 * k,
      }).setScrollFactor(0);
    }
  }

  // Вороны — тень, пролетающая над уютом
  const crows: Phaser.GameObjects.Image[] = [];
  const crowCount = under ? 0 : 2 + Math.round(d * 4);
  for (let i = 0; i < crowCount; i++) {
    crows.push(fix(scene.add.image(-20, 30 + i * 13, 'crow-0').setScale(1).setAlpha(0.85)));
  }

  let fg: Phaser.GameObjects.TileSprite | null = null;
  if (o.foreground) fg = fix(scene.add.tileSprite(L, bottom, BLEED_W, 50, keys.fg).setOrigin(0, 1).setDepth(50));

  let shift = 0;
  return {
    aim(x: number, camX: number) { shift = x - (LM_W / 2 - 14) * 2 + (camX + (o.from ?? 0)) * 0.4; },
    lamps: [...lampGlows, ...markGlows],
    spots: [...spots],
    gaps(xs: number[]) {
      if (!under) return;
      const key = `${keys.near}-g${xs.map((x) => Math.round(x)).join('_')}`, left: Spot[] = [];
      if (scene.textures.exists(key)) scene.textures.remove(key);
      canvasTexture(scene, key, TW, 150, (p) => void depthNear(p, pal, under, rng(101 + place * 17 + 3), left, xs));
      near.setTexture(key);
      this.spots.splice(0, this.spots.length, ...left);
    },
    update(camX: number, time: number) {
      const scrollX = camX + (o.from ?? 0);
      clouds.tilePositionX = L + scrollX * 0.04 + time * 0.004;
      mountains.tilePositionX = L + scrollX * 0.1;
      fogFar.tilePositionX = L + scrollX * 0.15 + time * 0.006;
      hills.tilePositionX = L + scrollX * 0.25;
      if (landmark) {
        const lx = -((((scrollX * 0.4 - shift) % TW) + TW) % TW);
        landmark[0].x = Math.round(lx / 2) * 2;
        landmark[1].x = landmark[0].x + TW;
        landmark[2].x = landmark[0].x - TW;
        landmark[3].x = landmark[0].x + 2 * TW;
        perched.forEach((row, c) => row.forEach((img, i) => {
          const [px, py] = perches[i];
          img.x = landmark[c].x + (px - PERCH_AX) * 2;
          img.y = landmark[c].y - (LM_H - (py - PERCH_AY)) * 2;
          const beat = 620 + i * 170 + place * 23;
          const step = Math.floor((time + i * 1300) / beat);
          const [f, flip] = POSES[step % POSES.length];
          // взмах: в позе «крылья» кадры 2 и 3 чередуются
          const frame = f === 2 && Math.floor(time / 140) % 2 ? 3 : f;
          img.setTexture(perchKey + frame).setFlipX(flip);
        }));
      }
      if (fogMid) fogMid.tilePositionX = L + 90 + scrollX * 0.45 + time * 0.009;
      markGlows.forEach((g, j) => {
        const i = Math.floor(j / COPIES.length);
        const lx = marks[i][0] - scrollX * 0.4;
        g.x = (((lx % TW) + TW) % TW) + COPIES[j % COPIES.length];
        g.setScale(0.75 + Math.sin(time * 0.006 + i * 3) * 0.06 + Math.sin(time * 0.017 + i) * 0.04);
      });
      near.tilePositionX = L + scrollX * 0.55;
      ground.tilePositionX = L + scrollX;
      fogNear.tilePositionX = L + 200 + scrollX * 0.8 + time * 0.012;
      if (fg) fg.tilePositionX = L + scrollX * 1.35;
      lampGlows.forEach((g, j) => {
        const i = Math.floor(j / COPIES.length);
        const lx = lamps[i] - scrollX * 0.55;
        g.x = (((lx % TW) + TW) % TW) + COPIES[j % COPIES.length];
        g.setScale((under ? 0.8 : 1.15) + Math.sin(time * 0.007 + i * 2) * 0.06 + Math.sin(time * 0.019 + i) * 0.04);
      });
      crows.forEach((c, i) => {
        // путь через всю ширину BLEED, скорость прежняя (период длиннее во столько же раз)
        const period = (14000 + i * 3100) / k;
        const t = ((time + i * 4700) % period) / period;
        c.x = BLEED.left - 20 + t * (BLEED_W + 60);
        c.y = 26 + i * 11 + Math.sin(t * 20 + i) * 4;
        c.setTexture(Math.floor(time / 180 + i) % 2 ? 'crow-1' : 'crow-0');
      });
    },
  };
}

/** Виньетка поверх всего — сильнее во тьме. */
export function addVignette(scene: Phaser.Scene, darkness: number, depth = 800): Phaser.GameObjects.Image {
  return scene.add.image(0, 0, 'vignette').setOrigin(0).setScrollFactor(0).setDepth(depth).setAlpha(0.45 + darkness * 0.45);
}

/** Тёплое освещение персонажей во тьме (умножающий тинт). */
export function ambientTint(darkness: number): number {
  return lerpColor(0xffffff, 0x9a88b0, darkness * 0.8);
}
