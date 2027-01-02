import type Phaser from 'phaser';
import { Pix, canvasTexture, rng } from './pixelArt';
import { touchTexture } from './textureCare';
import { type EnvPalette, envPalette, lerpColor, shade } from './palette';
import { depthBattleFar, depthDais, depthFloor, depthHaze, depthProps, depthWall } from './hallScenery';
import { BLEED, type Scenery, depthMotes, drawClouds, drawSky, mirrorWings, skyEdgeTexture, skyEdges } from './scenery';
import { PLACES, depthOf, drawLandmark, hazePalette, marshPools, placeIndex, placePalette, riverBand, waterColors } from './places';

/** Сложение света: само число, чтобы файл читался и без движка. */
const ADD = 1;

/**
 * Фон боя «из-за спины героя»: поле и тропа уходят к горизонту (одна точка схода),
 * по сторонам деревья, руины, фонари и ограда уменьшаются к горизонту.
 * Слои (сзади вперёд): небо → облака → дальние горы и руины → поле с тропой → предметы по сторонам →
 * туман у горизонта → частицы, вороны. Ключи текстур — env-battle-*.
 *
 * Композиция под вёрстку 640×400: центр (панель подсчёта 194..446 × 110..190) закрыт UI,
 * поэтому точка схода стоит за панелью, а «глубину» читают боковые колонки:
 * слева — герой со спины, справа — враг под колонкой намерения/ярости/HP.
 */

const TW = 640;
/** Линия горизонта (экранные px). */
export const BATTLE_HORIZON = 148;
/** Точка схода по X (за панелью подсчёта). */
const VPX = 320;

export interface BattleBackdropOpts {
  darkness: number;
  /** Нижний край фона — верх карточного стола. */
  bottom: number;
  seed?: number;
  /** v0.8: место поля 0..6 (places.ts). Крупный объект места стоит на холме по оси тропы, над панелью подсчёта. */
  place?: number;
}

/** Основание крупного объекта места в бою (вершина холма над панелью подсчёта 110..190). */
const LANDMARK_B = 110;
/** Центр крупного объекта в бою (левее центра: справа колонка намерения врага). */
const LANDMARK_X = 284;

const battleCache = new Map<string, { lamps: number[][]; marks: number[][] }>();

/** Масштаб глубины: 0 на горизонте, 1 у нижнего края фона. */
function depthScale(y: number, bottom: number): number {
  return Math.max(0, (y - BATTLE_HORIZON) / (bottom - BATTLE_HORIZON));
}

/** Дымка расстояния: смешение к цвету тумана. */
function hazed(c: number, pal: EnvPalette, s: number): number {
  return lerpColor(c, lerpColor(pal.haze, pal.skyBottom, 0.4), Math.max(0, Math.min(0.85, (0.45 - s) * 1.7)));
}

// ---------------------------------------------------------------- дальний план

function drawFar(p: Pix, pal: EnvPalette, d: number, r: () => number, place = -1): void {
  const H = p.h; // низ = горизонт + 2
  const G = H - 2;
  // горный хребет — низкий, в дымке
  for (let x = 0; x < TW; x++) {
    const top = Math.round(G - 16 - 9 * Math.sin(x * 0.011 + 1.3) - 5 * Math.sin(x * 0.037 + 0.4) - 2 * Math.sin(x * 0.11));
    for (let y = top; y < H; y++) {
      const k = (y - top) / Math.max(1, G - top);
      let c = lerpColor(pal.mountainLit, pal.mountainShadow, 0.2 + 0.55 * (Math.max(0, Math.min(1, (Math.sin(x * 0.037 + 0.4) + 0.5) / 1.4)) + (Pix.bayer(x, y) - 0.5) * 0.3));
      c = lerpColor(c, pal.haze, 0.35 + k * 0.35);
      if (y === top) c = shade(c, 0.12);
      p.px(x, y, c);
    }
  }
  // дальний лес у горизонта: зубчатая кромка
  for (let x = 0; x < TW; x++) {
    const h = 3 + Math.round(2 * Math.sin(x * 0.21) + 2 * Math.sin(x * 0.53 + 1) + r() * 1.5);
    const pine = (x * 7) % 11 < 2;
    for (let y = 0; y < h + (pine ? 3 : 0); y++) {
      const c = lerpColor(pal.forestDark, pal.haze, 0.35 + (y / 8) * 0.1);
      p.px(x, G - y + 1, c);
    }
  }
  if (place >= 0 && place !== 6) return; // в местах v0.8 крупный объект — на холме (drawPlaceHill)
  // слева: мельница (светлые этапы) → обломанная сторожевая башня (тёмные)
  const mx = 30, my = G - 2;
  if (place === 6) { /* погост: только замок Лича справа */ }
  else if (d < 0.5) {
    const c = lerpColor(0xc8b898, pal.haze, 0.3);
    for (let k = 0; k < 14; k++) p.rect(mx - 3 - Math.floor(k / 5), my - 14 + k, 7 + Math.floor(k / 2.5), 1, k < 2 ? shade(c, 0.1) : c);
    p.rect(mx - 1, my - 8, 2, 3, pal.lampGlow);
    const bc = lerpColor(0x6a5040, pal.haze, 0.3);
    p.line(mx - 9, my - 23, mx + 9, my - 5, bc);
    p.line(mx + 9, my - 23, mx - 9, my - 5, bc);
    p.px(mx, my - 14, shade(bc, -0.3));
  } else {
    const c = lerpColor(pal.mountainShadow, pal.silhouette, 0.5);
    p.rect(mx - 3, my - 20, 7, 21, c);
    p.rect(mx - 4, my - 23, 2, 4, c); p.rect(mx + 1, my - 22, 2, 3, c); p.rect(mx + 4, my - 21, 1, 2, c);
    p.rect(mx, my - 14, 1, 2, pal.lampGlow);
  }
  // справа: руина на холме → замок Лича с одним тёплым окном (кто-то ждёт)
  const cx = 612, cy = G - 4;
  const ruin = lerpColor(pal.mountainShadow, pal.silhouette, 0.35 + d * 0.4);
  for (let x = -22; x <= 22; x++) {
    const hh = Math.round(4 - (x * x) / 140);
    for (let y = 0; y < hh + 4; y++) p.px(cx + x, cy + 4 - y, lerpColor(pal.hill, pal.haze, 0.35));
  }
  p.rect(cx - 10, cy - 18, 6, 19, ruin);
  p.rect(cx - 11, cy - 20, 2, 3, ruin); p.rect(cx - 7, cy - 21, 2, 4, ruin);
  p.rect(cx - 4, cy - 8, 14, 9, ruin);
  for (let x = cx - 4; x < cx + 10; x += 3) p.rect(x, cy - 10, 2, 2, ruin);
  if (d > 0.55 || place === 6) {
    p.rect(cx + 6, cy - 26, 5, 27, ruin);
    p.rect(cx + 5, cy - 28, 7, 2, ruin); p.rect(cx + 8, cy - 32, 1, 4, ruin);
  }
  p.rect(cx - 8, cy - 13, 2, 2, pal.lampGlow);
  if (d > 0.55) p.px(cx + 8, cy - 20, pal.lampGlow);
}

// ---------------------------------------------------------------- поле и тропа

function drawField(p: Pix, pal: EnvPalette, d: number, r: () => number, bottom: number, place = -1): void {
  const G = BATTLE_HORIZON;
  const top = G - 2; // канвас начинается чуть выше горизонта
  const roadHW = (s: number) => 2 + 150 * s;
  for (let y = 0; y < p.h; y++) {
    const sy = y + top;
    const s = depthScale(sy, bottom);
    const z = 1 / Math.max(0.02, s);
    // полосы скошенной травы по глубине (растут к камере), дальние — сливаются в дымку
    const band = Math.floor(z * 2.2) % 2;
    const far = s < 0.12;
    const base = lerpColor(pal.grassMid, pal.grassDark, Math.min(1, s * 0.9));
    for (let x = 0; x < TW; x++) {
      let c = base;
      if (!far && band === 1) c = lerpColor(base, pal.grassLight, 0.28);
      if (far && Pix.bayer(x, sy) < 0.5 - s * 4) c = lerpColor(base, pal.grassLight, 0.2);
      // тропа: трапеция к точке схода, с колеями и булыжником вблизи
      const hw = roadHW(s) + Math.sin(sy * 0.7 + x * 0) * 0.6;
      const u = (x + 0.5 - VPX) / hw;
      if (Math.abs(u) < 1) {
        c = lerpColor(pal.path, pal.pathDark, Math.min(1, Math.abs(u) * 0.6 + (1 - s) * 0.2));
        if (Math.abs(Math.abs(u) - 0.45) < 0.07) c = pal.pathDark; // колеи
        if (s > 0.25) {
          const row = Math.floor(z * 6);
          const off = (row % 2) * 0.5;
          const cu = u * hw / (7 * s) + off;
          const fu = cu - Math.floor(cu), fz = z * 6 - row;
          if (Math.abs(u) < 0.34) {
            // булыжник: у каждого камня свой оттенок, светлая верхняя грань, тёмные швы
            const id = Math.floor(cu) * 7 + row * 13;
            const tint = ((id * 2654435761) >>> 0) % 3;
            if (fz < 0.1 || fu < 0.12) c = lerpColor(pal.pathDark, c, 0.3);
            else if (fz < 0.2) c = lerpColor(c, pal.pathLight, 0.6);
            else c = tint === 0 ? shade(c, -0.06) : tint === 1 ? lerpColor(c, pal.pathLight, 0.18) : c;
          }
        }
        if (Math.abs(u) > 0.93) c = pal.grassDark; // кромка травы
      }
      c = hazed(c, pal, s * 1.4);
      p.px(x, y, c);
    }
  }
  // пучки травы: высота растёт к камере
  for (let i = 0; i < 1400; i++) {
    const sy = G + 1 + Math.floor(Math.pow(r(), 0.7) * (bottom - G - 1));
    const s = depthScale(sy, bottom);
    const x = Math.floor(r() * TW);
    const u = (x - VPX) / (2 + 150 * s);
    if (Math.abs(u) < 0.85) continue;
    const h = Math.max(1, Math.round(1 + 5 * s * (0.6 + r() * 0.6)));
    const tint = hazed(r() < 0.5 ? pal.grassLight : pal.grassMid, pal, s * 1.4);
    const dark = hazed(pal.grassDark, pal, s * 1.4);
    for (let k = 0; k < h; k++) {
      p.px(x, sy - top - k, k === h - 1 ? tint : dark);
      if (s > 0.4) { if (k < h - 1) p.px(x - 1 - (k > h / 2 ? 1 : 0), sy - top - k, dark); p.px(x + 1 + (k > h / 2 ? 1 : 0), sy - top - k, k === h - 2 ? tint : dark); }
    }
  }
  // v0.8: река поперёк поля (мост), лужи топи по сторонам тропы
  const pid = place >= 0 ? PLACES[place].id : null;
  if (pid === 'bridge') {
    const y0 = 160 - top, y1 = 168 - top;
    const w = waterColors(pal);
    for (let y = y0; y <= y1; y++) for (let x = 0; x < TW; x++) {
      const s = depthScale(y + top, bottom);
      p.px(x, y, hazed(Pix.bayer(x, y) < (y - y0) / (y1 - y0) ? w.deep : w.mid, pal, s * 1.4));
    }
    for (let x = 0; x < TW; x++) { p.px(x, y0, hazed(pal.grassDark, pal, 0.3)); p.px(x, y1 + 1, pal.grassDark); }
    for (let i = 0; i < 50; i++) { const x = Math.floor(r() * TW), y = y0 + 2 + Math.floor(r() * (y1 - y0 - 2)); p.rect(x, y, 2 + Math.floor(r() * 5), 1, w.hi, 0.55); }
  }
  if (pid === 'marsh') {
    const w = waterColors(pal);
    for (let i = 0; i < 16; i++) {
      const sy = G + 8 + Math.floor(Math.pow(r(), 0.8) * (bottom - G - 12));
      const s = depthScale(sy, bottom);
      const cx = r() < 0.5 ? r() * 180 : TW - r() * 180;
      const rx = (8 + r() * 26) * (0.3 + s), ry = Math.max(1, (1 + r() * 3) * (0.3 + s));
      for (let y = -Math.ceil(ry); y <= ry; y++) for (let x = -Math.ceil(rx); x <= rx; x++) {
        if ((x * x) / (rx * rx) + (y * y) / (ry * ry) > 1) continue;
        p.px(Math.round(cx + x), Math.round(sy - top + y), hazed(y < 0 ? w.mid : w.deep, pal, s * 1.4));
      }
      p.rect(Math.round(cx - rx * 0.4), Math.round(sy - top - ry * 0.3), Math.max(1, Math.round(rx * 0.5)), 1, w.hi, 0.45);
    }
  }
  // цветы (светлые этапы) → грибы, кости, свечи (тёмные)
  for (let i = 0; i < 70; i++) {
    const sy = G + 10 + Math.floor(r() * (bottom - G - 10));
    const s = depthScale(sy, bottom);
    const x = Math.floor(r() * TW);
    if (Math.abs((x - VPX) / (2 + 150 * s)) < 1.05) continue;
    const y = sy - top;
    if (r() > d) {
      const c = r() < 0.5 ? pal.flower : pal.flower2;
      p.px(x, y, c);
      if (s > 0.5) { p.px(x - 1, y, c); p.px(x + 1, y, c); p.px(x, y - 1, c); p.px(x, y + 1, shade(c, -0.3)); p.px(x, y + 2, pal.grassDark); }
    } else if (r() < 0.45) {
      // мухомор
      p.rect(x - 1, y - 2, 3, 1, 0xa02a2a); p.px(x, y - 3, 0xc03a3a); p.px(x, y - 1, 0xe8d8c8);
      if (s > 0.5) { p.px(x - 1, y - 2, 0xffffff); p.rect(x - 2, y - 2, 5, 1, 0xa02a2a); p.px(x, y, 0xe8d8c8); }
    } else if (r() < 0.6) {
      // свеча на камне — тёплый огонёк во тьме
      p.rect(x - 1, y, 3, 1, pal.stoneDark); p.rect(x, y - 2, 1, 2, 0xe8d8c0); p.px(x, y - 3, pal.lampGlow);
    } else {
      p.rect(x - 1, y, 3, 1, 0xd8d0c0); p.px(x - 2, y - 1, 0xd8d0c0); p.px(x + 2, y + 1, 0xd8d0c0);
    }
  }
}

// ---------------------------------------------------------------- предметы по сторонам

function oak(p: Pix, pal: EnvPalette, x: number, base: number, size: number, s: number, r: () => number): void {
  const H = (c: number) => hazed(c, pal, s);
  const th = Math.round(size * 1.2);
  const tw = Math.max(1, Math.round(size * 0.16));
  for (let y = 0; y < th; y++) for (let i = -tw; i <= tw; i++) p.px(x + i, base - y, H(i < 0 ? shade(pal.bark, 0.12) : i > tw - 1 ? pal.barkDark : pal.bark));
  if (size > 10) { p.rect(x - tw - 2, base - 1, 3, 2, H(pal.barkDark)); p.rect(x + tw, base - 1, 3, 2, H(pal.barkDark)); }
  const cy = base - th - size * 0.45;
  const blobs: [number, number, number][] = [];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    blobs.push([x + Math.cos(a) * size * 0.7, cy + Math.sin(a) * size * 0.42, Math.max(1, Math.round(size * (0.42 + r() * 0.18)))]);
  }
  blobs.push([x, cy - size * 0.2, Math.max(1, Math.round(size * 0.65))]);
  for (const [bx, by, br] of blobs) p.circle(bx, by, br + 1, H(pal.silhouette));
  for (const [bx, by, br] of blobs) p.circle(bx, by, br, H(pal.leafDark));
  for (const [bx, by, br] of blobs) p.circle(bx - 1, by - 2, Math.max(1, br - 2), H(pal.leafMid));
  for (const [bx, by, br] of blobs) if (by <= cy + 1) p.circle(bx - Math.round(size * 0.15), by - Math.round(size * 0.18), Math.max(1, br - Math.round(size * 0.3)), H(pal.leafLight));
  for (let i = 0; i < size * 5; i++) {
    const lx = Math.round(x + (r() - 0.5) * size * 2), ly = Math.round(cy + (r() - 0.5) * size * 1.3);
    if (p.filled(lx, ly)) p.px(lx, ly, H(r() < 0.5 ? pal.leafLight : pal.leafDark));
  }
}

function pine(p: Pix, pal: EnvPalette, x: number, base: number, size: number, s: number): void {
  const H = (c: number) => hazed(c, pal, s);
  const trunk = Math.max(1, Math.round(size * 0.12));
  p.rect(x - trunk, base - Math.round(size * 0.3), trunk * 2, Math.round(size * 0.3), H(pal.barkDark));
  const tiers = size > 14 ? 5 : size > 6 ? 3 : 2;
  for (let t = 0; t < tiers; t++) {
    const tb = base - size * 0.25 - t * size * 0.42;
    const tw = Math.round(size * 0.55 * (1 - t / (tiers + 1)));
    const th = Math.max(2, Math.round(size * 0.6));
    for (let k = 0; k < th; k++) {
      const w = Math.round((k / th) * tw);
      for (let i = -w - 1; i <= w + 1; i++) {
        const edge = i === -w - 1 || i === w + 1;
        const c = edge ? pal.silhouette : i < -w / 3 ? shade(pal.leafMid, 0.05) : i < w / 3 ? pal.leafDark : shade(pal.leafDark, -0.25);
        p.px(x + i, Math.round(tb - th + k), H(c));
      }
    }
  }
}

function deadTree(p: Pix, pal: EnvPalette, x: number, base: number, size: number, s: number, r: () => number): void {
  const col = hazed(shade(pal.barkDark, -0.2), pal, s);
  const hi = hazed(pal.bark, pal, s);
  const branch = (x0: number, y0: number, ang: number, len: number, w: number, depth: number) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    for (let i = -Math.floor(w / 2); i <= Math.floor(w / 2); i++) p.line(x0 + i, y0, x1 + i, y1, col);
    if (w >= 3) p.line(x0 - Math.floor(w / 2), y0, x1 - Math.floor(w / 2), y1, hi);
    if (depth <= 0) return;
    branch(x1, y1, ang - 0.5 - r() * 0.3, len * 0.68, Math.max(1, w - 1), depth - 1);
    branch(x1, y1, ang + 0.4 + r() * 0.3, len * 0.64, Math.max(1, w - 1), depth - 1);
  };
  branch(x, base, -Math.PI / 2 + (r() - 0.5) * 0.2, size * 0.9, Math.max(1, Math.round(size * 0.14)), size > 20 ? 4 : 3);
  if (size > 12) p.rect(x - Math.round(size * 0.2), base - 1, Math.round(size * 0.4), 2, col);
}

/** Фонарный столб; возвращает центр фонаря (для свечения). */
function lampPost(p: Pix, pal: EnvPalette, x: number, base: number, h: number, s: number): [number, number] {
  const pole = hazed(pal.barkDark, pal, s);
  const w = Math.max(1, Math.round(h / 22));
  p.rect(x, base - h, w, h, pole);
  p.rect(x, base - h, Math.max(1, w - 1), h, hazed(pal.bark, pal, s));
  const arm = Math.max(2, Math.round(h * 0.16));
  p.rect(x - arm, base - h, arm + w, Math.max(1, Math.round(w * 0.8)), pole);
  const lw = Math.max(3, Math.round(h * 0.17)), lh = Math.max(3, Math.round(h * 0.22));
  const lx = x - arm - Math.floor(lw / 2), ly = base - h + w + 1;
  p.rect(lx - 1, ly - 1, lw + 2, lh + 2, 0x2a1a14);
  p.rect(lx, ly, lw, lh, pal.lampGlow);
  p.rect(lx + Math.floor(lw / 2), ly + 1, 1, Math.max(1, lh - 2), 0xfff4d0);
  p.rect(lx - 1, ly - 2, lw + 2, 1, pole);
  p.rect(x - w, base - 1, w * 3, 1, pole);
  return [lx + lw / 2, ly + lh / 2];
}

function column(p: Pix, pal: EnvPalette, x: number, base: number, h: number, s: number, broken: boolean): void {
  const w = Math.max(2, Math.round(h * 0.22));
  const lit = hazed(pal.stone, pal, s), dk = hazed(pal.stoneDark, pal, s), deep = hazed(shade(pal.stoneDark, -0.3), pal, s);
  p.rect(x - w - 1, base - 2, w * 2 + 3, 2, dk);
  for (let y = 2; y < h; y++) {
    const cut = broken && y > h - 4 ? ((x + y) % 3) - 1 : 0;
    for (let i = -w; i <= w + cut; i++) p.px(x + i, base - y, i < -w + 2 ? lit : i > w - 2 ? deep : (i + 99) % 3 === 0 ? deep : dk);
  }
  if (!broken) p.rect(x - w - 1, base - h - 1, w * 2 + 3, 2, lit);
  p.rect(x - w, base - 3, 2, 2, hazed(pal.grassDark, pal, s));
}

function grave(p: Pix, pal: EnvPalette, x: number, base: number, size: number, s: number, cross: boolean): void {
  const lit = hazed(pal.stone, pal, s), dk = hazed(pal.stoneDark, pal, s);
  const h = Math.round(size), w = Math.max(1, Math.round(size * 0.35));
  if (cross) {
    p.rect(x - 1, base - h, 2, h, dk); p.rect(x - 1, base - h, 1, h, lit);
    p.rect(x - w - 1, base - h + Math.round(h * 0.25), w * 2 + 2, Math.max(1, Math.round(h * 0.15)), dk);
  } else {
    for (let y = 0; y < h; y++) {
      const ww = y < w ? Math.round(Math.sqrt(w * w - (w - y) * (w - y))) : w;
      for (let i = -ww; i <= ww; i++) p.px(x + i, base - h + y, i <= -ww + 1 ? lit : dk);
    }
    if (h > 8) { p.rect(x - 1, base - h + 4, 3, 1, shade(dk, -0.3)); p.rect(x, base - h + 3, 1, 4, shade(dk, -0.3)); }
  }
  p.rect(x - w - 1, base - 1, w + 1, 1, hazed(pal.grassDark, pal, s));
}

/** Ограда справа, уходящая к горизонту: деревянная → костяная во тьме. */
function fence(p: Pix, pal: EnvPalette, d: number, bottom: number, top: number): void {
  const bone = d > 0.6;
  const X = 230; // мировое смещение вправо от центра тропы
  const posts: [number, number, number][] = [];
  for (let z = 1.0; z < 9; z *= 1.32) {
    const s = 1 / z;
    const y = BATTLE_HORIZON + (bottom - BATTLE_HORIZON) * s;
    posts.push([VPX + X * s, y, s]);
  }
  for (let i = 0; i + 1 < posts.length; i++) {
    const [x0, y0, s0] = posts[i], [x1, y1] = posts[i + 1];
    const rail = hazed(bone ? 0xc8c0b0 : pal.bark, pal, s0);
    const h0 = 16 * s0, h1 = 16 * posts[i + 1][2];
    p.line(x0, y0 - top - h0 * 0.7, x1, y1 - top - h1 * 0.7, rail);
    if (s0 > 0.3) p.line(x0, y0 - top - h0 * 0.35, x1, y1 - top - h1 * 0.35, rail);
  }
  for (const [x, y, s] of posts) {
    const h = Math.max(2, Math.round(20 * s)), w = Math.max(1, Math.round(3 * s));
    const c = hazed(bone ? 0xe0d8c8 : pal.bark, pal, s), c2 = hazed(bone ? 0x9a9080 : pal.barkDark, pal, s);
    p.rect(Math.round(x), Math.round(y - top - h), w, h, c);
    p.rect(Math.round(x) + w - 1, Math.round(y - top - h), 1, h, c2);
    if (bone && s > 0.25) {
      // череп на столбе
      const k = Math.max(2, Math.round(5 * s));
      p.circle(Math.round(x + w / 2), Math.round(y - top - h - k * 0.6), Math.max(1, Math.round(k * 0.6)), c);
      p.px(Math.round(x + w / 2) - 1, Math.round(y - top - h - k * 0.6), 0x1a1010);
      p.px(Math.round(x + w / 2) + 1, Math.round(y - top - h - k * 0.6), 0x1a1010);
    }
  }
}

/** Порода деревьев по месту: 0 дуб, 1 ель, 2 мёртвое; −1 — по darkness (старый фон). */
const TREE_BY_PLACE = [0, 0, 0, 1, 2, 2, 2, 2];

function drawProps(p: Pix, pal: EnvPalette, d: number, r: () => number, bottom: number, place = -1): number[][] {
  const lamps: number[][] = [];
  const sAt = (y: number) => depthScale(y, bottom);
  const tree = (x: number, base: number, size: number) => {
    const s = sAt(base);
    const roll = r();
    const kind = place >= 0 ? (roll < 0.25 && TREE_BY_PLACE[place] !== 2 ? 1 : TREE_BY_PLACE[place]) : -1;
    if (kind === 2 || (kind < 0 && (d > 0.7 || (d > 0.45 && roll < 0.4)))) deadTree(p, pal, x, base, size * 1.6, s, r);
    else if (kind === 1 || (kind < 0 && ((d > 0.3 && roll < 0.6) || roll < 0.25))) pine(p, pal, x, base, size * 1.4, s);
    else oak(p, pal, x, base, size, s, r);
  };
  // дальний ряд деревьев у горизонта (по обе стороны)
  for (let x = 6; x < TW; x += 9 + Math.floor(r() * 12)) {
    const base = BATTLE_HORIZON + 2 + Math.floor(r() * 4);
    if (Math.abs(x - VPX) < 40) continue;
    tree(x, base, 3 + r() * 3);
  }
  // средний план: руины и надгробия (старый фон, курганы, руины, погост)
  const id = place >= 0 ? PLACES[place].id : null;
  if (!id || id === 'ruins' || id === 'barrows') {
    column(p, pal, 22, 178, 26, sAt(178), true);
    column(p, pal, 40, 172, 22, sAt(172), id !== 'ruins');
  }
  if (!id || id === 'graveyard' || id === 'barrows') {
    grave(p, pal, 176, 174, 8, sAt(174), false);
    grave(p, pal, 188, 171, 7, sAt(171), true);
    grave(p, pal, 598, 186, 11, sAt(186), false);
    grave(p, pal, 616, 182, 10, sAt(182), true);
  }
  if (id === 'graveyard') { grave(p, pal, 30, 190, 13, sAt(190), true); grave(p, pal, 52, 182, 10, sAt(182), false); }
  if (id === 'mill' || id === 'road') {
    // стога у края поля
    for (const [x, y] of [[30, 176], [58, 168], [604, 182]] as const) {
      const s = sAt(y), h = Math.max(3, Math.round(16 * s)), c = hazed(pal.grassLight, pal, s);
      for (let k = 0; k < h; k++) { const w = Math.round(1 + k * 0.45); p.rect(x - w, y - h + k, w * 2 + 1, 1, k % 3 === 0 ? hazed(pal.grassDark, pal, s) : c); }
    }
  }
  if (id === 'bridge' || id === 'marsh') {
    for (const [x, y] of [[24, 196], [612, 200], [160, 176]] as const) {
      const s = sAt(y);
      for (let n = 0; n < 10; n++) {
        const rx = x + Math.round((r() - 0.5) * 30 * s), h = Math.max(2, Math.round((8 + r() * 12) * s));
        for (let k = 0; k < h; k++) p.px(rx, y - k, hazed(k > h - 3 ? pal.grassLight : pal.grassDark, pal, s));
        if (r() < 0.4) p.rect(rx, y - h - 2, 2, 3, hazed(pal.barkDark, pal, s));
      }
    }
  }
  tree(470, 166, 7);
  tree(160, 160, 6);
  // фонари — тёплые огни, которые не гаснут
  lamps.push(lampPost(p, pal, 178, 214, 54, sAt(214)));
  lamps.push(lampPost(p, pal, 470, 196, 38, sAt(196)));
  // ограда справа (деревянная → костяная на погосте)
  fence(p, pal, id ? (id === 'graveyard' ? 1 : 0) : d, bottom, 0);
  // ближний план по краям: рамка кадра
  tree(16, bottom + 8, 26);
  tree(632, bottom + 10, 18);
  if (place >= 0) {
    // режим боя: передний план притемнён, позади врага — мягкая тень (враг контрастнее фона)
    const veil = lerpColor(pal.silhouette, 0x000000, 0.4);
    for (let y = bottom - 30; y <= bottom; y++) {
      const k = (y - bottom + 30) / 30;
      for (let x = 0; x < TW; x++) if (Pix.bayer(x, y) < k * 0.55) p.px(x, y, veil, 0.35);
    }
    for (let y = 110; y <= bottom; y++) for (let x = 450; x < 630; x++) {
      const t = Math.hypot((x - 540) / 90, (y - 186) / 70);
      if (t < 1 && Pix.bayer(x, y) < (1 - t) * 0.7) p.px(x, y, veil, 0.22);
    }
  }
  return lamps;
}

/** Холм с крупным объектом места по оси тропы (над панелью подсчёта). Возвращает огни объекта. */
function drawPlaceHill(p: Pix, pal: EnvPalette, d: number, place: number, r: () => number): number[][] {
  const G = BATTLE_HORIZON;
  const far = hazePalette(pal, 0.28);
  const id = PLACES[place].id;
  const hw = id === 'bridge' ? 200 : 180;
  if (depthOf(place)) { depthDais(p, far, LANDMARK_X, LANDMARK_B, G); return drawLandmark(p, far, place, d, LANDMARK_X, LANDMARK_B, r); }
  // холм: вершина LANDMARK_B у объекта, склоны к горизонту
  for (let x = LANDMARK_X - hw; x <= LANDMARK_X + hw; x++) {
    const t = (x - LANDMARK_X) / hw;
    const top = Math.round(G + 2 - (G + 2 - LANDMARK_B) * Math.pow(Math.max(0, 1 - t * t), 0.45) + 2 * Math.sin(x * 0.2));
    for (let y = top; y <= G + 2; y++) {
      let c = lerpColor(far.hill, far.grassMid, 0.25);
      if (Pix.bayer(x, y) < ((y - top) / Math.max(1, G + 2 - top)) * 0.6) c = shade(c, -0.12);
      if (y === top) c = shade(c, 0.12);
      p.px(x, y, c);
    }
  }
  if (id === 'bridge') riverBand(p, far, LANDMARK_B - 12, LANDMARK_B + 4, r, false);
  if (id === 'marsh') marshPools(p, far, LANDMARK_B - 4, LANDMARK_B + 4, 4, r);
  return drawLandmark(p, far, place, d, LANDMARK_X, LANDMARK_B, r);
}

function drawFog(p: Pix, pal: EnvPalette, r: () => number): void {
  for (let i = 0; i < 10; i++) {
    const cx = r() * TW, cy = p.h * (0.35 + r() * 0.3), rx = 50 + r() * 70, ry = 4 + r() * 6;
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
      const t = (x * x) / (rx * rx) + (y * y) / (ry * ry);
      if (t > 1) continue;
      const px = ((Math.round(cx + x) % TW) + TW) % TW, py = Math.round(cy + y);
      if (Pix.bayer(px, py) < (1 - t) * 0.9) p.px(px, py, pal.fog, 0.4);
    }
  }
}

// ---------------------------------------------------------------- сборка

interface BattleTextureSet {
  keys: { sky: string; clouds: string; far: string; hill: string; ground: string; props: string; fog: string };
  lamps: number[][];
  marks: number[][];
  pal: EnvPalette;
  hasPlace: boolean;
  place: number;
}

/**
 * Текстуры фона боя по шагам (по одному холсту на шаг). Пустой список — всё уже в кэше.
 * Последний шаг кладёт огни в кэш. Для предзагрузки по кадру на шаг (preloadPlaces с mode: 'battle').
 */
export function battleTextureSteps(scene: Phaser.Scene, o: BattleBackdropOpts): (() => void)[] {
  return battleTextures(scene, o).steps;
}

function battleTextures(scene: Phaser.Scene, o: BattleBackdropOpts): { set: BattleTextureSet; steps: (() => void)[] } {
  const hasPlace = o.place !== undefined;
  const place = hasPlace ? placeIndex(o.place) : -1;
  const pal = hasPlace ? placePalette(place, o.darkness) : envPalette(o.darkness);
  const d = o.darkness;
  const G = BATTLE_HORIZON;
  const bottom = o.bottom;
  const seed = hasPlace ? 201 + place * 19 : o.seed ?? 7;
  const fieldTop = G - 2;
  const pre = hasPlace ? `env-battle-p${place}-${Math.round(d * 20)}-${bottom}-` : 'env-battle-';
  const keys = { sky: pre + 'sky', clouds: pre + 'clouds', far: pre + 'far', hill: pre + 'hill', ground: pre + 'ground', props: pre + 'props', fog: pre + 'fog' };
  const set: BattleTextureSet = { keys, lamps: [], marks: [], pal, hasPlace, place };
  const cache = hasPlace ? battleCache.get(pre) : undefined;
  if (cache && scene.textures.exists(keys.props)) {
    touchTexture(keys.props);
    set.lamps = cache.lamps;
    set.marks = cache.marks;
    return { set, steps: [] };
  }
  const deep = depthOf(place);
  const steps: (() => void)[] = [
    () => canvasTexture(scene, keys.sky, TW, G + 20, (p) => (deep ? depthWall(p, pal, deep, G) : drawSky(p, pal, d, G, rng(seed), { x: 150, y: Math.round(86 - d * 40) }))),
    () => skyEdgeTexture(scene, keys.sky, pal, d, G, seed, place),
    () => canvasTexture(scene, keys.clouds, TW, 70, (p) => (deep ? depthHaze(p, pal, rng(seed + 1)) : drawClouds(p, pal, d, rng(seed + 1)))),
    () => canvasTexture(scene, keys.far, TW, 50, (p) => (deep ? depthBattleFar(p, pal, deep) : drawFar(p, pal, d, rng(seed + 2), place))),
    () => {
      if (!hasPlace) return;
      canvasTexture(scene, keys.hill, TW, G + 3, (p) => (set.marks = drawPlaceHill(p, pal, d, place, rng(seed + 6))));
    },
    () => canvasTexture(scene, keys.ground, TW, bottom - fieldTop, (p) => (deep ? depthFloor(p, pal, deep, rng(seed + 3), G, bottom, fieldTop) : drawField(p, pal, d, rng(seed + 3), bottom, place))),
    () => canvasTexture(scene, keys.fog, TW, 40, (p) => drawFog(p, pal, rng(seed + 5))),
    () => {
      canvasTexture(scene, keys.props, TW, bottom + 1, (p) => (set.lamps = deep ? depthProps(p, pal, deep, rng(seed + 4), G, bottom) : drawProps(p, pal, d, rng(seed + 4), bottom, place)));
      if (hasPlace) battleCache.set(pre, { lamps: set.lamps, marks: set.marks });
    },
  ];
  return { set, steps };
}

/** Фон боя «из-за спины героя». Возвращает update(_, time) для анимации облаков, тумана, огней и ворон. */
export function buildBattleBackdrop(scene: Phaser.Scene, o: BattleBackdropOpts): Scenery {
  const { set, steps } = battleTextures(scene, o);
  steps.forEach((f) => f());
  const { keys, lamps, marks, pal, hasPlace, place } = set;
  const d = o.darkness;
  const G = BATTLE_HORIZON;
  const bottom = o.bottom;
  const fieldTop = G - 2;
  const fogK = hasPlace ? PLACES[place].fog : 0;

  // v0.9 «Сцена до краёв»: небо и тайлы — шире (BLEED), остальные слои — зеркальные крылья; центр 0..640 прежний
  const L = BLEED.left;
  const BW = BLEED.right - BLEED.left;
  const MIRROR = [(x: number) => x, (x: number) => -x, (x: number) => 2 * TW - x];
  scene.add.image(0, 0, keys.sky).setOrigin(0);
  skyEdges(scene, keys.sky, pal, d, G, hasPlace ? 201 + place * 19 : o.seed ?? 7, 1, place);
  const clouds = scene.add.tileSprite(L, 18, BW, 70, keys.clouds).setOrigin(0).setAlpha(0.9);
  scene.add.image(0, G + 2, keys.far).setOrigin(0, 1);
  mirrorWings(scene, keys.far, G + 2, 1);
  const fogFar = scene.add.tileSprite(L, G - 22, BW, 40, keys.fog).setOrigin(0).setAlpha(Math.min(1, 0.45 + d * 0.3 + fogK));
  const markGlows = marks.flatMap(([x, y]) => MIRROR.map((m) =>
    scene.add.image(m(x), y, 'glow').setBlendMode(ADD).setTint(pal.lampGlow).setAlpha(0.45 + d * 0.35).setScale(0.6),
  ));
  if (hasPlace) {
    scene.add.image(0, 0, keys.hill).setOrigin(0).setDepth(0);
    mirrorWings(scene, keys.hill, 0, 0, 0);
    markGlows.forEach((g) => g.setDepth(0));
  }
  scene.add.image(0, fieldTop, keys.ground).setOrigin(0);
  mirrorWings(scene, keys.ground, fieldTop);
  scene.add.image(0, 0, keys.props).setOrigin(0);
  mirrorWings(scene, keys.props, 0);
  const lampGlows = lamps.flatMap(([x, y], i) => MIRROR.map((m) =>
    scene.add.image(m(x), y, 'glow').setBlendMode(ADD).setTint(pal.lampGlow).setAlpha(0.55 + d * 0.35).setScale(i === 0 ? 1.3 : 0.9),
  ));
  const fogNear = scene.add.tileSprite(L, G - 6, BW, 40, keys.fog).setOrigin(0).setAlpha(Math.min(1, 0.2 + d * 0.35 + fogK * 0.6));
  fogNear.tilePositionX = 260 + L;
  const k = TW / BW;

  // Частицы: светлячки над полем (уют) → искры и пепел (мрак)
  const under = depthOf(place);
  if (under) depthMotes(scene, under, G, bottom, k, 1);
  const fireflies = under ? 0 : Math.round(12 * (1 - d));
  if (fireflies > 0) {
    scene.add.particles(0, 0, 'px', {
      x: { min: L, max: BLEED.right }, y: { min: G - 10, max: bottom - 10 },
      lifespan: 4000, speedX: { min: -8, max: 8 }, speedY: { min: -6, max: 4 },
      scale: { min: 0.5, max: 1 }, alpha: { start: 0, end: 0, ease: (t: number) => Math.sin(t * Math.PI) * 2 },
      tint: 0xe8ff80, blendMode: 'ADD', frequency: (4000 / fireflies) * k, quantity: 1,
    });
  }
  if (!under && d > 0.45) {
    scene.add.particles(0, 0, 'px', {
      x: { min: L, max: BLEED.right }, y: bottom, lifespan: 5000,
      speedY: { min: -30, max: -12 }, speedX: { min: -6, max: 10 },
      scale: { start: 1, end: 0.3 }, alpha: { start: 0.9, end: 0 },
      tint: [0xff7030, 0xffb040, 0xd04020], blendMode: 'ADD', frequency: (600 - d * 400) * k,
    });
  }
  if (!under && d > 0.65) {
    scene.add.particles(0, 0, 'px', {
      x: { min: L, max: BLEED.right + 100 }, y: 20, lifespan: 9000,
      speedY: { min: 10, max: 22 }, speedX: { min: -18, max: -6 },
      scale: 0.5, alpha: { start: 0.6, end: 0 }, tint: 0x9a8a90, frequency: 260 * k,
    });
  }

  // Вороны кружат над полем боя
  const crows: Phaser.GameObjects.Image[] = [];
  for (let i = 0; i < (under ? 0 : 2 + Math.round(d * 3)); i++) crows.push(scene.add.image(-20, 40, 'crow-0').setAlpha(0.85));

  return {
    lamps: [...lampGlows, ...markGlows],
    spots: [],
    update(_scrollX: number, time: number) {
      markGlows.forEach((g, j) => g.setScale(0.6 + Math.sin(time * 0.006 + Math.floor(j / 3) * 3) * 0.05));
      clouds.tilePositionX = L + time * 0.004;
      fogFar.tilePositionX = L + time * 0.005;
      fogNear.tilePositionX = L + 260 + time * 0.011;
      lampGlows.forEach((g, j) => {
        const i = Math.floor(j / 3);
        const base = i === 0 ? 1.3 : 0.9;
        g.setScale(base + Math.sin(time * 0.007 + i * 2) * 0.06 + Math.sin(time * 0.019 + i) * 0.04);
      });
      crows.forEach((c, i) => {
        const period = (16000 + i * 3700) / k;
        const t = ((time + i * 5300) % period) / period;
        c.x = L - 20 + t * (BW + 60);
        c.y = 30 + i * 9 + Math.sin(t * 18 + i) * 4;
        c.setTexture(Math.floor(time / 180 + i) % 2 ? 'crow-1' : 'crow-0');
      });
    },
  };
}

/** Пиксельная тень под врагом: эллипс с дизерингом шириной w (в px текстуры врага). Масштабируется как спрайт. */
export function shadowTexture(scene: Phaser.Scene, w: number): string {
  const key = `env-battle-shadow-${w}`;
  if (scene.textures.exists(key)) return key;
  const h = 7;
  canvasTexture(scene, key, w, h, (p) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const nx = (x + 0.5 - w / 2) / (w / 2), ny = (y + 0.5 - h / 2) / (h / 2);
      const t = nx * nx + ny * ny;
      if (t > 1) continue;
      p.px(x, y, 0x0a0410, t < 0.45 ? 0.55 : Pix.bayer(x, y) < 1 - t ? 0.4 : 0.2);
    }
  });
  return key;
}

/**
 * v0.9 «Сцена до краёв»: доски стола по бокам (−280..0 и 640..920) — та же формула дерева, что у стола
 * (`tableTexture` в ui/views.ts: доски по 80 px, гвозди), продолжение без шва; сукно остаётся в центре.
 */
export function tableWings(scene: Phaser.Scene, darkness: number, top: number, bottom = 400): void {
  const p = envPalette(darkness);
  const h = bottom - top;
  const ew = -BLEED.left;
  for (const [side, x0] of [['L', BLEED.left], ['R', TW]] as const) {
    const key = `table-wing-${side}-${Math.round(darkness * 20)}-${top}-${bottom}`;
    touchTexture(key);
    if (!scene.textures.exists(key)) {
      canvasTexture(scene, key, ew, h, (px) => {
        for (let y = 0; y < h; y++) for (let lx = 0; lx < ew; lx++) {
          const x = x0 + lx;
          const plank = Math.floor(x / 80);
          const grain = Math.sin(x * 0.05 + y * 0.9 + plank * 3) + Math.sin(y * 0.31 + plank);
          let c = grain > 1.2 ? p.woodLight : grain < -1.1 ? p.woodDark : p.wood;
          if (((x % 80) + 80) % 80 === 0) c = shade(p.woodDark, -0.3);
          px.px(lx, y, c);
        }
        px.rect(0, 0, ew, 2, shade(p.woodLight, 0.15));
        px.rect(0, 2, ew, 1, p.woodDark);
        for (let lx = 0; lx < ew; lx++) {
          if (((x0 + lx - 20) % 80 + 80) % 80 !== 0) continue;
          for (const y of [5, h - 4]) { px.px(lx, y, 0xe0b040); px.px(lx + 1, y, 0x8a6418); }
        }
      });
    }
    scene.add.image(x0, top, key).setOrigin(0);
    // ниже 400 (экраны 4:3) — тёмное дерево
    scene.add.rectangle(x0, bottom, ew, BLEED.bottom - bottom, shade(p.woodDark, -0.3)).setOrigin(0);
  }
  scene.add.rectangle(0, bottom, TW, BLEED.bottom - bottom, shade(p.woodDark, -0.3)).setOrigin(0);
}
