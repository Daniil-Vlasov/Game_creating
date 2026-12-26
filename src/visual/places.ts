import { Pix } from './pixelArt';
import { type DepthId, depthLandmark } from './hallScenery';
import { type EnvPalette, envPalette, lerpColor, shade } from './palette';

/**
 * v0.8 «Роуд-муви по полю»: 7 мест подряд (тракт → мельница → мост → курганы → руины → топь → погост Лича).
 * Таблица мест, палитры и крупные объекты (landmark) — общие для прогулки (вид сбоку) и боя (вид со спины).
 * Названия мест — в JSON (lore-writer), здесь только id. Таблица: docs/design/places-v0.8.md.
 */

export type PlaceId = 'road' | 'mill' | 'bridge' | 'barrows' | 'ruins' | 'marsh' | 'graveyard' | 'tower' | DepthId;

export interface PlaceDef {
  id: PlaceId;
  /** Слои маршрута, на которых место допустимо (ориентир директора, источник истины — route.json → places). */
  minLayer: number;
  maxLayer: number;
  /** Диапазон darkness места: darkness маршрута зажимается в него (до погоста - день или вечер, от погоста темнеет к финалу). */
  dark: [number, number];
  /** Добавка к плотности тумана. */
  fog: number;
}

export const PLACES: readonly PlaceDef[] = [
  { id: 'road', minLayer: 0, maxLayer: 1, dark: [0, 0.42], fog: 0 },
  { id: 'mill', minLayer: 2, maxLayer: 3, dark: [0, 0.42], fog: 0 },
  { id: 'bridge', minLayer: 4, maxLayer: 5, dark: [0, 0.42], fog: 0.08 },
  { id: 'barrows', minLayer: 6, maxLayer: 7, dark: [0, 0.42], fog: 0.15 },
  { id: 'ruins', minLayer: 8, maxLayer: 9, dark: [0, 0.42], fog: 0.1 },
  { id: 'marsh', minLayer: 10, maxLayer: 10, dark: [0, 0.42], fog: 0.4 },
  { id: 'graveyard', minLayer: 11, maxLayer: 14, dark: [0.8, 1], fog: 0.15 },
  { id: 'tower', minLayer: 15, maxLayer: 15, dark: [0.86, 0.92], fog: 0.1 },
  // залы под землей: порядок всегда один (v0.13.17)
  { id: 'mines', minLayer: 13, maxLayer: 15, dark: [0.7, 0.8], fog: 0.05 },
  { id: 'forges', minLayer: 16, maxLayer: 17, dark: [0.76, 0.84], fog: 0.05 },
  { id: 'feast', minLayer: 18, maxLayer: 19, dark: [0.76, 0.84], fog: 0 },
  { id: 'treasury', minLayer: 20, maxLayer: 21, dark: [0.8, 0.9], fog: 0.05 },
  { id: 'throne', minLayer: 22, maxLayer: 23, dark: [0.9, 1], fog: 0.1 },
  // свои локации у двух событий (v0.13.36)
  { id: 'chasm', minLayer: 99, maxLayer: 99, dark: [0.74, 0.82], fog: 0.25 },
  { id: 'lake', minLayer: 99, maxLayer: 99, dark: [0.7, 0.78], fog: 0.1 },
];

const FIRST_HALL = PLACES.findIndex((p) => p.id === 'mines');
/** Место под землей: вместо неба, гор и поля - слои hallScenery.ts. null - обычное место. */
export function depthOf(place: number): DepthId | null {
  const id = PLACES[place]?.id;
  return place >= FIRST_HALL && id ? (id as DepthId) : null;
}

export type PlaceRef = number | PlaceId;

export function placeIndex(p: PlaceRef | undefined): number {
  if (p === undefined) return 0;
  if (typeof p === 'number') return Math.max(0, Math.min(PLACES.length - 1, Math.floor(p)));
  return Math.max(0, PLACES.findIndex((x) => x.id === p));
}

/** Место по умолчанию для слоя маршрута (если route.json → places ещё не задан). */
export function placeForLayer(layer: number): number {
  const i = PLACES.findIndex((p) => layer >= p.minLayer && layer <= p.maxLayer);
  return i >= 0 ? i : layer < 0 ? 0 : PLACES.length - 1;
}

/** darkness маршрута, зажатый в диапазон места. */
export function placeDarkness(place: PlaceRef, darkness: number): number {
  const [lo, hi] = PLACES[placeIndex(place)].dark;
  return Math.max(lo, Math.min(hi, darkness));
}

/** Палитра места: общая лайт→дарк интерполяция + оттенок места. */
export function placePalette(place: PlaceRef, d: number): EnvPalette {
  const pal = envPalette(d);
  const mix = (k: keyof EnvPalette, c: number, t: number) => (pal[k] = lerpColor(pal[k], c, t));
  switch (PLACES[placeIndex(place)].id) {
    case 'road':
      mix('horizonGlow', 0xffc890, 0.2);
      break;
    case 'mill':
      mix('grassLight', 0xe8c860, 0.5); mix('grassMid', 0xb09a40, 0.35); mix('grassDark', 0x6a6a2a, 0.2);
      mix('horizonGlow', 0xff9a50, 0.3); mix('skyBottom', 0xffb070, 0.25); mix('flower', 0xd8d070, 0.4);
      break;
    case 'bridge':
      mix('haze', 0xa8a8c8, 0.3); mix('fog', 0xc8c8e0, 0.3); mix('skyBottom', 0xe08060, 0.2);
      break;
    case 'barrows':
      mix('hill', 0x5a5a48, 0.35); mix('grassMid', 0x6a6a44, 0.3); mix('grassLight', 0x8a8a56, 0.3);
      mix('skyMid', 0x7a5a8a, 0.25); mix('forestMid', 0x3a3a34, 0.3);
      break;
    case 'ruins':
      mix('skyMid', 0x5a3a6a, 0.25); mix('haze', 0x6a5070, 0.25); mix('stone', 0x8a8090, 0.25);
      break;
    case 'marsh':
      mix('grassDark', 0x18261c, 0.55); mix('grassMid', 0x2e3e2a, 0.55); mix('grassLight', 0x4e5c40, 0.5);
      mix('fog', 0x8aa898, 0.5); mix('haze', 0x4a5a52, 0.45); mix('skyBottom', 0x40584c, 0.4); mix('skyMid', 0x1e2a2a, 0.3);
      mix('hill', 0x1e2a22, 0.45); mix('horizonGlow', 0x6a8a60, 0.35); mix('dirt', 0x22201a, 0.4);
      break;
    case 'graveyard':
      mix('grassMid', 0x34302e, 0.45); mix('grassLight', 0x4e4846, 0.45); mix('grassDark', 0x1a1616, 0.3);
      mix('fog', 0x8a6a7a, 0.2);
      break;
    case 'tower':
      // после Лича: зарева нет, холодная ночь и пепел на земле
      Object.assign(pal, { skyTop: 0x070a14, skyMid: 0x141a2c, skyBottom: 0x2c3248, horizonGlow: 0x4a4c62, haze: 0x2a2e40, fog: 0x7a7e92 });
      mix('grassLight', 0x6a6870, 0.75); mix('grassMid', 0x4a484e, 0.75); mix('grassDark', 0x2a282e, 0.7); mix('dirt', 0x302e34, 0.6);
      mix('path', 0x5a585e, 0.6); mix('pathLight', 0x787680, 0.6); mix('hill', 0x20222e, 0.7); mix('cloudLight', 0x343a52, 0.8); mix('cloudShadow', 0x1a1e2e, 0.8);
      mix('mountainLit', 0x2c3246, 0.7); mix('mountainShadow', 0x1a1e2c, 0.7);
      break;
    case 'mines':
      Object.assign(pal, { skyTop: 0x07080c, skyMid: 0x1a1c22, skyBottom: 0x2e3036, horizonGlow: 0x7a6a4a, haze: 0x3a3c44, fog: 0x74767e, mountainLit: 0x4c4a4c, mountainShadow: 0x2a2a2e, hill: 0x35342f, stone: 0x7c7a78, stoneDark: 0x4a4846, path: 0x5c5448, pathDark: 0x3a342c, pathLight: 0x7e7464, grassLight: 0x6a645a, grassMid: 0x4a463e, grassDark: 0x2c2a26, silhouette: 0x050506, lampGlow: 0xffb850 });
      break;
    case 'forges':
      Object.assign(pal, { skyTop: 0x0a0506, skyMid: 0x221416, skyBottom: 0x40221c, horizonGlow: 0xc05a20, haze: 0x40282a, fog: 0x7a5048, mountainLit: 0x5a3a36, mountainShadow: 0x2c1c1e, hill: 0x3c282a, stone: 0x86706c, stoneDark: 0x4c3c40, path: 0x5e4a48, pathDark: 0x382a2c, pathLight: 0x86706a, grassLight: 0x6a5450, grassMid: 0x463638, grassDark: 0x281e20, silhouette: 0x060304, lampGlow: 0xff9440 });
      break;
    case 'feast':
      Object.assign(pal, { skyTop: 0x0a0706, skyMid: 0x241a16, skyBottom: 0x46301f, horizonGlow: 0xc8843c, haze: 0x463628, fog: 0x8a745a, mountainLit: 0x6a5440, mountainShadow: 0x32261e, hill: 0x443226, stone: 0x9a8468, stoneDark: 0x5a4838, path: 0x7a4038, pathDark: 0x4a2a28, pathLight: 0xa07058, grassLight: 0x7a6248, grassMid: 0x54402e, grassDark: 0x32261c, silhouette: 0x060403, lampGlow: 0xffb450 });
      break;
    case 'treasury':
      Object.assign(pal, { skyTop: 0x060807, skyMid: 0x161d1a, skyBottom: 0x2a342c, horizonGlow: 0x9a8a3c, haze: 0x303c34, fog: 0x6a7a68, mountainLit: 0x4a5a4c, mountainShadow: 0x222c26, hill: 0x2c3830, stone: 0x7e8a7c, stoneDark: 0x46524a, path: 0x5a6458, pathDark: 0x363e36, pathLight: 0x80907e, grassLight: 0x66705c, grassMid: 0x444e40, grassDark: 0x28302a, silhouette: 0x040605, lampGlow: 0xffc858 });
      break;
    case 'chasm':
      Object.assign(pal, { skyTop: 0x05070c, skyMid: 0x161c26, skyBottom: 0x263444, horizonGlow: 0x3a566c, haze: 0x2c3e50, fog: 0x5a7488, mountainLit: 0x465262, mountainShadow: 0x222a36, hill: 0x2a3442, stone: 0x6c7484, stoneDark: 0x3a404e, path: 0x565c6a, pathDark: 0x3e4452 });
      break;
    case 'lake':
      Object.assign(pal, { skyTop: 0x040810, skyMid: 0x10202e, skyBottom: 0x1c4258, horizonGlow: 0x3a9ac0, haze: 0x22465a, fog: 0x5aa0b8, mountainLit: 0x3a5a6a, mountainShadow: 0x18303e, hill: 0x1e3a4a, stone: 0x6a7c88, stoneDark: 0x32424e, path: 0x4e5e6a, pathDark: 0x36444e });
      break;
    case 'throne':
      Object.assign(pal, { skyTop: 0x030308, skyMid: 0x0e0e1a, skyBottom: 0x1e1c30, horizonGlow: 0x6a3c4c, haze: 0x28243c, fog: 0x5a5474, mountainLit: 0x443e58, mountainShadow: 0x1c1a2a, hill: 0x282438, stone: 0x6c667c, stoneDark: 0x3a3648, path: 0x484258, pathDark: 0x2a2636, pathLight: 0x6c647c, grassLight: 0x504a5e, grassMid: 0x36323f, grassDark: 0x1e1c26, silhouette: 0x020206, lampGlow: 0xff8a38 });
      break;
  }
  return pal;
}

/** Палитра «в дымке» для дальних объектов (огни не тускнеют). */
export function hazePalette(pal: EnvPalette, t: number): EnvPalette {
  const out = { ...pal };
  const to = lerpColor(pal.haze, pal.skyBottom, 0.35);
  (Object.keys(out) as (keyof EnvPalette)[]).forEach((k) => {
    if (k !== 'lampGlow') out[k] = lerpColor(out[k], to, t);
  });
  return out;
}

export function waterColors(pal: EnvPalette): { deep: number; mid: number; hi: number } {
  const mid = lerpColor(lerpColor(lerpColor(pal.skyMid, pal.skyBottom, 0.3), 0x2a5070, 0.35), 0x14202c, 0.35);
  return { deep: shade(mid, -0.35), mid, hi: lerpColor(pal.skyBottom, 0xffffff, 0.25) };
}

// ---------------------------------------------------------------- примитивы

/** Кладка: ряды камня со смещёнными швами, светлая верхняя грань ряда. */
function masonry(p: Pix, x: number, y: number, w: number, h: number, base: number, rowH = 4, clip?: (xx: number, yy: number) => boolean): void {
  const lit = shade(base, 0.14), dk = shade(base, -0.22), mortar = shade(base, -0.42);
  for (let yy = 0; yy < h; yy++) {
    const row = Math.floor(yy / rowH);
    const off = (row % 2) * 4 + (row % 3);
    for (let xx = 0; xx < w; xx++) {
      if (clip && !clip(x + xx, y + yy)) continue;
      let c = base;
      if (yy % rowH === 0) c = mortar;
      else if ((xx + off) % 9 === 0) c = mortar;
      else if (yy % rowH === 1) c = lit;
      else if (((xx + off) * 7 + row * 13) % 17 === 0) c = dk;
      p.px(x + xx, y + yy, c);
    }
  }
}

/** Тёплый огонёк: ореол с дизерингом + яркое ядро. */
function warmLight(p: Pix, x: number, y: number, c: number, rad = 5): void {
  for (let yy = -rad; yy <= rad; yy++) for (let xx = -rad; xx <= rad; xx++) {
    const t = Math.hypot(xx, yy) / rad;
    if (t <= 1 && Pix.bayer(x + xx, y + yy) < (1 - t) * 0.6) p.px(x + xx, y + yy, c, 0.45);
  }
  p.rect(x - 1, y - 1, 2, 2, c);
  p.px(x, y - 1, 0xfff4d0);
}

function flame(p: Pix, x: number, y: number, pal: EnvPalette): void {
  p.rect(x - 1, y - 2, 3, 3, 0xd04a1a);
  p.rect(x, y - 4, 1, 3, 0xff9a30);
  p.px(x, y - 1, 0xffe070);
  p.px(x - 1, y - 3, 0xff7a20);
  warmLight(p, x, y - 2, pal.lampGlow, 6);
}

function windowLit(p: Pix, x: number, y: number, w: number, h: number, pal: EnvPalette, frame: number): void {
  p.rect(x - 1, y - 1, w + 2, h + 2, frame);
  p.rect(x, y, w, h, pal.lampGlow);
  p.rect(x, y + h - 1, w, 1, shade(pal.lampGlow, -0.2));
  if (w >= 4) p.rect(x + Math.floor(w / 2), y, 1, h, frame);
  if (h >= 4) p.rect(x, y + Math.floor(h / 2), w, 1, frame);
}

/**
 * v0.9.1 П91-8: вороны больше не рисуются в текстуру ориентира (нарисованная птица висела неподвижно).
 * Сидящие вороны — отдельные живые спрайты (scenery.ts), здесь только их кадры и насесты.
 * Кадр вороны 5×6 (1×, показывается ×2 вместе с ориентиром), якорь (1, 3) = прежняя точка crow(x, y):
 * 0 — сидит, 1 — клюёт (голова вниз, хвост вверх), 2 — крылья вверх, 3 — крылья в стороны.
 */
export const PERCH_W = 5, PERCH_H = 6, PERCH_AX = 1, PERCH_AY = 3, PERCH_FRAMES = 4;

export function perchedCrow(p: Pix, frame: number, c: number): void {
  const x = PERCH_AX, y = PERCH_AY;
  p.rect(x, y, 3, 2, c); p.px(x + 1, y + 2, c);
  if (frame === 1) { p.px(x + 3, y + 1, c); p.px(x - 1, y, c); return; }
  p.px(x + 3, y - 1, c); p.px(x - 1, y + 1, c);
  if (frame === 2) { p.px(x, y - 1, c); p.px(x - 1, y - 2, c); p.px(x + 2, y - 1, c); p.px(x + 2, y - 2, c); p.px(x + 2, y - 3, c); }
  if (frame === 3) { p.px(x - 1, y, c); p.px(x + 2, y - 1, c); p.px(x + 3, y - 2, c); }
}

/**
 * Насесты живых ворон ориентира: якорь кадра (лапа в (x+1, y+2)) в координатах холста ориентира (центр ox, основание B).
 * Лапа стоит на верхнем пикселе ветки/крыши/камня (проверено по альфе холста): прежние вороны частью висели в воздухе.
 * Не больше одной вороны на место, на курганах и погосте — до двух (правка директора v0.9.1). Мельница — без вороны
 * (там птица висела в небе у крыльев, а статичной птицы в небе быть не должно).
 */
export function landmarkPerches(place: PlaceRef, ox: number, B: number): [number, number][] {
  switch (PLACES[placeIndex(place)].id) {
    case 'road': return [[ox - 81, B - 25]]; // на указателе
    case 'bridge': return [[ox + 70, B - 39]]; // на парапете
    case 'barrows': return [[ox + 50, B - 80], [ox + 27, B - 74]]; // на мёртвом дереве
    case 'ruins': return [[ox + 136, B - 96]]; // на сломе башни
    case 'marsh': return [[ox - 84, B - 59]]; // на мёртвом дереве
    case 'graveyard': return [[ox - 84, B - 78], [ox - 1, B - 55]]; // на ветке дерева с фонарём и на коньке склепа
    default: return [];
  }
}

function smoke(p: Pix, x: number, y: number, pal: EnvPalette, r: () => number): void {
  for (let i = 0; i < 6; i++) {
    const sx = x + i * 3 + Math.round(r() * 2), sy = y - i * 5;
    p.circle(sx, sy, 2 + Math.floor(i / 2), lerpColor(pal.fog, pal.cloudShadow, 0.3), false, 0.35 - i * 0.04);
  }
}

function reeds(p: Pix, pal: EnvPalette, x: number, B: number, n: number, r: () => number, cattail = true): void {
  for (let i = 0; i < n; i++) {
    const rx = x + Math.round((r() - 0.5) * n * 2.4), h = 6 + Math.floor(r() * 9), lean = (r() - 0.5) * 0.25;
    for (let k = 0; k < h; k++) p.px(rx + Math.round(lean * k), B - k, k > h - 3 ? pal.grassLight : pal.grassDark);
    if (cattail && r() < 0.45) p.rect(rx + Math.round(lean * h) - 0, B - h - 2, 2, 3, pal.barkDark);
  }
}

function standingStone(p: Pix, pal: EnvPalette, x: number, B: number, w: number, h: number, lean: number): void {
  for (let y = 0; y < h; y++) {
    const ww = Math.round(w * (1 - (y / h) * 0.35)) - (y > h - 2 ? 1 : 0);
    const cx = x + Math.round(lean * y);
    for (let i = 0; i < ww; i++) p.px(cx + i - Math.floor(ww / 2), B - y, i === 0 ? shade(pal.silhouette, 0.1) : i < 2 ? pal.stone : i > ww - 2 ? shade(pal.stoneDark, -0.25) : pal.stoneDark);
  }
  // лишайник
  p.rect(x - Math.floor(w / 2) + 1, B - 3, 2, 2, pal.grassDark);
  p.px(x, B - Math.round(h * 0.6), lerpColor(pal.grassLight, pal.stone, 0.4));
}

function deadTreeSmall(p: Pix, pal: EnvPalette, x: number, B: number, size: number, r: () => number): void {
  const col = shade(pal.barkDark, -0.25);
  const branch = (x0: number, y0: number, ang: number, len: number, w: number, depth: number) => {
    const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
    for (let i = -Math.floor(w / 2); i <= Math.floor(w / 2); i++) p.line(x0 + i, y0, x1 + i, y1, col);
    if (depth <= 0) return;
    branch(x1, y1, ang - 0.45 - r() * 0.35, len * 0.7, Math.max(1, w - 1), depth - 1);
    branch(x1, y1, ang + 0.4 + r() * 0.35, len * 0.62, Math.max(1, w - 1), depth - 1);
  };
  branch(x, B, -Math.PI / 2 + (r() - 0.5) * 0.3, size, Math.max(1, Math.round(size / 7)), 3);
}

// ---------------------------------------------------------------- крупные объекты мест

export type LampPos = [number, number];

/** Тракт: придорожный двор (фахверк, соломенная крыша, дым), стог, указатель. Протяжённость ox−90 … ox+80. */
function road(p: Pix, pal: EnvPalette, d: number, ox: number, B: number, r: () => number): LampPos[] {
  const hx = ox - 30, wallH = 22, w = 58;
  const wall = lerpColor(0xe4d4b0, pal.stone, 0.15 + d * 0.6), beam = lerpColor(0x5a3a22, pal.barkDark, 0.4);
  const thatch = lerpColor(0xc49a52, 0x4a3a30, d), thatchDk = shade(thatch, -0.3);
  // каменный цоколь
  masonry(p, hx - 1, B - 5, w + 2, 6, lerpColor(pal.stone, pal.stoneDark, 0.3), 3);
  // стены с фахверком
  for (let y = 0; y < wallH; y++) for (let x = 0; x < w; x++) {
    let c = Pix.bayer(hx + x, B - 6 - y) < 0.08 ? shade(wall, -0.08) : wall;
    if (x === 0 || x === w - 1 || x % 14 === 0 || y === 0 || y === wallH - 1) c = beam;
    if (x % 14 !== 0 && (x % 14 === y % 14 || 14 - (x % 14) === y % 14) && y > 2 && y < wallH - 2 && x > 28) c = beam;
    p.px(hx + x, B - 6 - y, c);
  }
  p.rect(hx + w - 4, B - 6 - wallH + 1, 3, wallH - 1, shade(wall, -0.25)); // тень у угла
  // соломенная крыша-трапеция с нависанием и бахромой
  const roofH = 20;
  for (let k = 0; k < roofH; k++) {
    const inset = Math.round(k * 1.25);
    const x0 = hx - 5 + inset, x1 = hx + w + 5 - inset;
    for (let x = x0; x < x1; x++) {
      const stripe = (x * 3 + k * 5) % 7 === 0;
      const c = k < 2 ? thatchDk : stripe ? thatchDk : x - x0 < 3 ? shade(thatch, 0.15) : thatch;
      p.px(x, B - 6 - wallH - k, c);
    }
  }
  for (let x = hx - 5; x < hx + w + 5; x += 2) p.px(x, B - 5 - wallH, thatchDk);
  // труба и дым
  masonry(p, hx + w - 16, B - 6 - wallH - roofH - 6, 7, 14, lerpColor(pal.stone, 0x8a5a4a, 0.3), 3);
  smoke(p, hx + w - 13, B - 6 - wallH - roofH - 10, pal, r);
  // окна и дверь
  windowLit(p, hx + 6, B - 20, 6, 6, pal, beam);
  windowLit(p, hx + 34, B - 20, 6, 6, pal, beam);
  p.rect(hx + 18, B - 19, 8, 14, shade(beam, -0.2));
  p.rect(hx + 19, B - 18, 6, 13, lerpColor(0x7a4a2a, pal.barkDark, d));
  p.px(hx + 24, B - 11, 0xd8a830);
  // вывеска на кронштейне (кружка)
  p.rect(hx - 10, B - 26, 12, 1, beam);
  p.rect(hx - 9, B - 25, 1, 2, beam); p.rect(hx - 4, B - 25, 1, 2, beam);
  p.rect(hx - 11, B - 23, 9, 7, beam); p.rect(hx - 10, B - 22, 7, 5, lerpColor(0xb08040, pal.bark, 0.5));
  p.rect(hx - 8, B - 21, 3, 3, 0xe0c060); p.px(hx - 5, B - 20, 0xe0c060);
  // тележное колесо у стены
  const wx = hx + 50, wy = B - 6;
  for (let a = 0; a < 24; a++) { const t = (a / 24) * Math.PI * 2; p.px(wx + Math.round(Math.cos(t) * 5), wy + Math.round(Math.sin(t) * 5) - 1, beam); }
  for (let a = 0; a < 4; a++) { const t = (a / 4) * Math.PI; p.line(wx - Math.cos(t) * 4, wy - 1 - Math.sin(t) * 4, wx + Math.cos(t) * 4, wy - 1 + Math.sin(t) * 4, beam); }
  // стог сена
  const sx = ox + 62;
  for (let y = 0; y < 16; y++) {
    const ww = Math.round(Math.sqrt(1 - Math.pow(Math.max(0, 16 - y - 4) / 12, 2)) * 11);
    for (let i = -ww; i <= ww; i++) p.px(sx + i, B - 16 + y, (i * 2 + y * 3) % 5 === 0 ? thatchDk : i < -ww / 2 ? shade(thatch, 0.18) : i > ww / 2 ? shade(thatch, -0.15) : thatch);
  }
  p.rect(sx - 1, B - 19, 2, 4, beam);
  // указатель
  const px = ox - 80;
  p.rect(px, B - 22, 2, 22, beam);
  p.rect(px - 9, B - 20, 16, 4, lerpColor(0xa07848, pal.bark, 0.5)); p.px(px + 7, B - 18, lerpColor(0xa07848, pal.bark, 0.5));
  p.rect(px - 3, B - 14, 14, 4, lerpColor(0x8a6038, pal.bark, 0.5)); p.px(px - 4, B - 12, lerpColor(0x8a6038, pal.bark, 0.5));
  p.rect(px - 7, B - 19, 10, 1, beam); p.rect(px - 1, B - 13, 9, 1, beam);
  return [[hx + 9, B - 17], [hx + 37, B - 17]];
}

/** Мельница: каменная башня с крыльями, стога, мешки. ox−80 … ox+80. */
function mill(p: Pix, pal: EnvPalette, d: number, ox: number, B: number, r: () => number): LampPos[] {
  const H = 62;
  const stone = lerpColor(0xc8b898, pal.stone, 0.3 + d * 0.5);
  const lit = shade(stone, 0.15), dk = shade(stone, -0.28), mortar = shade(stone, -0.42);
  for (let k = 0; k < H; k++) {
    const hw = Math.round(13 - (k / H) * 5);
    const row = Math.floor(k / 4);
    for (let i = -hw; i <= hw; i++) {
      let c = i < -hw + 4 ? lit : i > hw - 5 ? dk : stone;
      if (k % 4 === 0 || (i + (row % 2) * 4 + 40) % 8 === 0) c = lerpColor(c, mortar, 0.6);
      if (i === -hw || i === hw) c = pal.silhouette;
      p.px(ox + i, B - k, c);
    }
  }
  // конусная крыша
  const roof = lerpColor(0x6a4030, pal.barkDark, 0.4);
  for (let k = 0; k < 14; k++) {
    const hw = Math.round(10 - k * 0.72);
    for (let i = -hw; i <= hw; i++) p.px(ox + i, B - H - k, i === -hw || i === hw ? pal.silhouette : i < 0 ? shade(roof, 0.15) : (k + i) % 3 === 0 ? shade(roof, -0.2) : roof);
  }
  // дверь, окна, балкон
  p.rect(ox - 4, B - 12, 8, 12, pal.silhouette); p.rect(ox - 3, B - 11, 6, 11, lerpColor(0x6a4428, pal.barkDark, 0.5));
  windowLit(p, ox - 2, B - 32, 4, 5, pal, pal.silhouette);
  windowLit(p, ox + 2, B - 50, 3, 4, pal, pal.silhouette);
  p.rect(ox - 14, B - 24, 28, 2, roof); for (let x = ox - 14; x <= ox + 13; x += 4) p.rect(x, B - 22, 1, 3, roof);
  // крылья (4 решётчатых паруса)
  const hx = ox + 2, hy = B - H + 4;
  const wood = lerpColor(0x5a3a24, pal.barkDark, 0.3);
  const canvas = lerpColor(0xece0c4, pal.cloudShadow, 0.2 + d * 0.5), canvasDk = shade(canvas, -0.22);
  for (let a = 0; a < 4; a++) {
    const ang = 0.35 + (a * Math.PI) / 2;
    const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
    for (let t = 9; t <= 42; t += 0.5) for (let w = 1; w <= 8; w++) {
      const torn = a === 3 && d > 0.2 && t > 30 && w > 4; // одно крыло порвано — тень с первых шагов
      if (torn) continue;
      const edge = w === 8 || Math.round(t) % 5 === 0 || w === 4;
      p.px(hx + dx * t + nx * w, hy + dy * t + ny * w, edge ? wood : (w < 4 ? canvas : canvasDk));
    }
    for (let t = 0; t <= 44; t += 0.5) { p.px(hx + dx * t, hy + dy * t, wood); p.px(hx + dx * t + nx, hy + dy * t + ny, shade(wood, -0.2)); }
  }
  p.circle(hx, hy, 2, shade(wood, -0.2)); p.px(hx, hy, 0xd8a830);
  // стога-скирды и мешки
  const wheat = lerpColor(0xe0c060, pal.grassMid, 0.2 + d * 0.4);
  for (const sx of [ox - 60, ox - 42, ox + 50, ox + 68]) {
    for (let y = 0; y < 13; y++) {
      const ww = Math.round(1 + y * 0.45);
      for (let i = -ww; i <= ww; i++) p.px(sx + i, B - 13 + y, (i + y) % 3 === 0 ? shade(wheat, -0.25) : i < 0 ? shade(wheat, 0.15) : wheat);
    }
    p.rect(sx - 4, B - 6, 9, 1, shade(wheat, -0.4));
  }
  for (const [mx, c] of [[ox + 18, 0xd8c8a0], [ox + 23, 0xc8b890]] as const) {
    const sc = lerpColor(c, pal.stoneDark, d * 0.6);
    p.rect(mx - 2, B - 6, 5, 6, sc); p.rect(mx - 1, B - 7, 3, 1, shade(sc, -0.2)); p.rect(mx + 2, B - 5, 1, 5, shade(sc, -0.25));
  }
  void r;
  return [[ox, B - 30], [ox + 3, B - 48]];
}

/** Каменный мост: три арки, парапет, два фонаря. Река рисуется отдельно (riverBand). ox−110 … ox+110. */
function bridge(p: Pix, pal: EnvPalette, d: number, ox: number, B: number, r: () => number): LampPos[] {
  const x0 = ox - 110, x1 = ox + 110, deck = B - 30;
  const stone = lerpColor(pal.stone, 0x9a8a78, 0.35);
  const arches = [ox - 72, ox, ox + 72];
  const open = (x: number, y: number) => arches.some((cx) => {
    const dx = (x - cx) / 28;
    return Math.abs(dx) < 1 && y > B - 4 - 20 * Math.sqrt(1 - dx * dx);
  });
  // пролёт с рампами к берегам
  for (let x = x0 - 24; x < x1 + 24; x++) {
    const ramp = x < x0 ? (x0 - x) / 24 : x >= x1 ? (x - x1 + 1) / 24 : 0;
    const top = Math.round(deck + ramp * 26);
    for (let y = top; y <= B; y++) {
      if (open(x, y)) continue;
      const yy = y - deck, row = Math.floor((yy + 40) / 4);
      let c = stone;
      if ((yy + 40) % 4 === 0 || (x + (row % 2) * 5) % 10 === 0) c = shade(stone, -0.38);
      else if ((yy + 40) % 4 === 1) c = shade(stone, 0.12);
      if (y === top) c = shade(stone, 0.3);
      p.px(x, y, c);
    }
  }
  // своды арок: клинчатые камни и тень внутри
  for (const cx of arches) {
    for (let a = 0; a <= 40; a++) {
      const t = Math.PI * (a / 40);
      const ax = cx - Math.cos(t) * 28, ay = B - 4 - Math.sin(t) * 20;
      p.px(ax, ay - 1, a % 4 === 0 ? shade(stone, -0.45) : shade(stone, 0.2));
      p.px(ax, ay - 2, shade(stone, -0.1));
      p.px(ax, ay, shade(stone, -0.5));
    }
  }
  // парапет с карнизом
  for (let x = x0 - 22; x < x1 + 22; x++) {
    const ramp = x < x0 ? (x0 - x) / 24 : x >= x1 ? (x - x1 + 1) / 24 : 0;
    const top = Math.round(deck + ramp * 26) - 6;
    for (let y = top; y < top + 6; y++) p.px(x, y, y === top ? shade(stone, 0.32) : y === top + 5 ? shade(stone, -0.4) : (x % 7 === 0 ? shade(stone, -0.25) : shade(stone, 0.05)));
  }
  // фонари на парапете
  const lamps: LampPos[] = [];
  for (const lx of [ox - 36, ox + 36]) {
    p.rect(lx, deck - 22, 2, 16, pal.barkDark);
    p.rect(lx - 2, deck - 27, 6, 6, 0x2a1a14); p.rect(lx - 1, deck - 26, 4, 4, pal.lampGlow); p.px(lx, deck - 25, 0xfff4d0);
    p.rect(lx - 2, deck - 28, 6, 1, pal.barkDark);
    lamps.push([lx + 1, deck - 24]);
  }
  // мох и трещина
  p.rect(ox + 30, deck + 2, 6, 2, pal.grassDark); p.rect(ox - 50, deck + 1, 4, 3, pal.grassDark);
  if (d > 0.3) p.line(ox + 52, deck + 1, ox + 47, deck + 12, shade(stone, -0.5));
  void r;
  return lamps;
}

/** Курганы: большой курган с дольменом и свечой, малые курганы, кольцо менгиров. ox−130 … ox+150. */
function barrows(p: Pix, pal: EnvPalette, d: number, ox: number, B: number, r: () => number): LampPos[] {
  const mound = (cx: number, hw: number, h: number) => {
    for (let x = -hw; x <= hw; x++) {
      const t = x / hw;
      const top = Math.round(B - h * Math.pow(1 - t * t, 0.7));
      for (let y = top; y <= B; y++) {
        const k = (y - top) / Math.max(1, B - top);
        let c = lerpColor(pal.hill, pal.grassMid, 0.35);
        if (t < -0.2 && y - top < 3) c = lerpColor(c, pal.grassLight, 0.5);
        if (Pix.bayer(cx + x, y) < k * 0.5 + (t > 0.3 ? 0.25 : 0)) c = shade(c, -0.18);
        if (y === top) c = shade(c, t < 0 ? 0.2 : -0.1);
        p.px(cx + x, y, c);
      }
      if (r() < 0.4) p.px(cx + x, top - 1, pal.grassMid);
    }
  };
  mound(ox - 100, 46, 22);
  mound(ox + 120, 36, 18);
  mound(ox, 78, 46);
  // дольмен-вход
  const st = pal.stoneDark;
  p.rect(ox - 15, B - 22, 30, 22, pal.silhouette);
  p.rect(ox - 10, B - 17, 20, 17, 0x0a060a);
  standingStone(p, pal, ox - 12, B, 6, 19, 0.02);
  standingStone(p, pal, ox + 12, B, 6, 19, -0.02);
  for (let x = -17; x <= 17; x++) for (let y = 0; y < 5; y++) p.px(ox + x, B - 23 + y, y === 0 ? pal.stone : x > 12 || y === 4 ? shade(st, -0.25) : st);
  // свеча в проходе — тёплый огонёк в темноте кургана
  p.rect(ox - 1, B - 5, 2, 4, 0xe8d8c0);
  flame(p, ox, B - 6, pal);
  // кольцо менгиров
  const ring = [[ox - 135, 18, 0.05], [ox - 118, 24, -0.03], [ox - 98, 20, 0], [ox - 80, 15, 0.08]] as const;
  for (const [x, h, l] of ring) standingStone(p, pal, x, B - Math.round(22 * Math.pow(1 - Math.pow((x - ox + 100) / 46, 2), 0.7)) + 1, 7, h, l);
  // мёртвое дерево и вороны на кургане
  deadTreeSmall(p, pal, ox + 34, B - 38, 22, r);
  // факел на шесте
  p.rect(ox + 54, B - 30, 2, 30, pal.barkDark);
  p.rect(ox + 53, B - 32, 4, 3, 0x3a2418);
  flame(p, ox + 55, B - 33, pal);
  void d;
  return [[ox, B - 8], [ox + 55, B - 35]];
}

/** Руины: стена с арочными окнами и воротами, обрушенная башня, плющ, факел. ox−140 … ox+170. */
function ruins(p: Pix, pal: EnvPalette, d: number, ox: number, B: number, r: () => number): LampPos[] {
  const stone = lerpColor(pal.stone, pal.stoneDark, 0.35);
  const x0 = ox - 140, x1 = ox + 124;
  const tops: number[] = [];
  for (let x = x0; x < x1; x++) {
    const t = (x - x0) / (x1 - x0);
    const h = 30 + 22 * Math.sin(t * Math.PI * 1.3 + 0.4) + 10 * Math.sin(t * 17) * (t > 0.15 && t < 0.85 ? 1 : 0.3) - (t < 0.06 ? (0.06 - t) * 500 : 0);
    tops.push(Math.round(B - Math.max(6, h)));
  }
  const windows = [ox - 100, ox - 56, ox - 12];
  const gate = ox + 50;
  const hole = (x: number, y: number) => {
    for (const wx of windows) {
      const dx = x - wx, cy = B - 26;
      if (Math.abs(dx) < 6 && y > cy - 12 && y < cy + 8 && (y > cy - 6 || dx * dx + (y - cy + 6) * (y - cy + 6) < 36)) return true;
    }
    const gx = x - gate;
    return Math.abs(gx) < 12 && (y > B - 22 || gx * gx + (y - B + 22) * (y - B + 22) < 144);
  };
  for (let x = x0; x < x1; x++) {
    const top = tops[x - x0];
    for (let y = top; y <= B; y++) {
      if (hole(x, y)) continue;
      const row = Math.floor((B - y) / 5), off = (row % 2) * 5;
      let c = stone;
      if ((B - y) % 5 === 4 || (x + off) % 10 === 0) c = shade(stone, -0.4);
      else if ((B - y) % 5 === 3) c = shade(stone, 0.13);
      else if (((x + off) * 7 + row * 13) % 17 === 0) c = shade(stone, -0.2);
      p.px(x, y, c);
    }
    p.px(x, top, shade(stone, 0.25));
    // зубчатый слом
    if ((x * 7) % 5 === 0) p.px(x, top - 1, shade(stone, 0.1));
  }
  // откосы окон и ворот
  for (const wx of windows) { p.rect(wx - 7, B - 18, 14, 2, shade(stone, 0.2)); p.rect(wx + 5, B - 37, 1, 19, shade(stone, -0.45)); }
  for (let a = 0; a <= 30; a++) { const t = Math.PI * (a / 30); p.px(gate - Math.cos(t) * 13, B - 22 - Math.sin(t) * 13, a % 3 === 0 ? shade(stone, -0.5) : shade(stone, 0.22)); }
  // обрушенная башня
  const tx = ox + 138, tw = 14;
  for (let y = 0; y < 96; y++) {
    const jag = y > 80 ? Math.round(Math.sin(y * 1.7) * 4 + (y - 80) * 0.6) : 0;
    for (let i = -tw; i <= tw - Math.max(0, jag); i++) {
      if (y > 84 && i < -tw + (y - 84) * 1.4) continue;
      const row = Math.floor(y / 5);
      let c = i < -tw + 3 ? shade(stone, 0.15) : i > tw - 6 ? shade(stone, -0.3) : stone;
      if (y % 5 === 0 || (i + (row % 2) * 4 + 40) % 9 === 0) c = shade(c, -0.35);
      p.px(tx + i, B - y, c);
    }
  }
  p.rect(tx - 2, B - 52, 3, 8, 0x0a060a); p.rect(tx - 2, B - 30, 3, 8, 0x0a060a);
  windowLit(p, tx - 3, B - 76, 4, 6, pal, 0x0a060a);
  // плющ
  for (let i = 0; i < 260; i++) {
    const x = x0 + Math.floor(r() * (x1 - x0));
    const top = tops[x - x0];
    const y = top + Math.floor(Math.pow(r(), 2) * 22);
    if (!hole(x, y)) p.px(x, y, r() < 0.5 ? pal.leafDark : pal.leafMid);
  }
  for (let i = 0; i < 40; i++) { const y = B - 96 + Math.floor(r() * 60); p.px(tx + tw - 2 - Math.floor(r() * 6), y, pal.leafDark); }
  // факел в воротах
  p.rect(gate + 9, B - 20, 3, 1, 0x3a2418); p.rect(gate + 10, B - 22, 2, 2, 0x3a2418);
  flame(p, gate + 11, B - 23, pal);
  // обломки
  for (let i = 0; i < 14; i++) {
    const x = x0 + 10 + Math.floor(r() * (tx - x0)), w = 3 + Math.floor(r() * 4), h = 2 + Math.floor(r() * 3);
    p.rect(x, B - h + 1, w, h, stone); p.rect(x, B - h + 1, w, 1, shade(stone, 0.25)); p.rect(x + w - 1, B - h + 1, 1, h, shade(stone, -0.35));
  }
  void d;
  return [[gate + 11, B - 26], [tx - 1, B - 73]];
}

/** Топь: изба на сваях с окном, фонарь на шесте, мёртвые деревья с мхом, рогоз, блуждающие огни. ox−130 … ox+130. */
function marsh(p: Pix, pal: EnvPalette, d: number, ox: number, B: number, r: () => number): LampPos[] {
  const wood = lerpColor(0x5a4030, pal.bark, 0.5), woodDk = shade(wood, -0.35);
  // мёртвые деревья с бородами мха
  const moss = lerpColor(0x6a7a58, pal.fog, 0.25);
  for (const [tx, s, lean] of [[ox - 100, 46, -0.15], [ox + 96, 38, 0.2], [ox - 48, 26, 0.1]] as const) {
    const col = shade(pal.barkDark, -0.2);
    const tips: [number, number][] = [];
    const branch = (x0: number, y0: number, ang: number, len: number, w: number, depth: number) => {
      const x1 = x0 + Math.cos(ang) * len, y1 = y0 + Math.sin(ang) * len;
      for (let i = -Math.floor(w / 2); i <= Math.floor(w / 2); i++) p.line(x0 + i, y0, x1 + i, y1, col);
      if (depth <= 0) { tips.push([Math.round(x1), Math.round(y1)]); return; }
      if (depth <= 2) tips.push([Math.round((x0 + x1) / 2), Math.round((y0 + y1) / 2)]);
      branch(x1, y1, ang - 0.6 - r() * 0.3, len * 0.66, Math.max(1, w - 1), depth - 1);
      branch(x1, y1, ang + 0.5 + r() * 0.3, len * 0.6, Math.max(1, w - 1), depth - 1);
    };
    branch(tx, B, -Math.PI / 2 + lean, s * 0.7, Math.max(2, Math.round(s / 8)), 4);
    for (const [mx, my] of tips) { const len = 3 + Math.floor(r() * 8); for (let k = 0; k < len; k++) if (r() < 0.85) p.px(mx + (k > 4 ? 1 : 0), my + k, k % 3 === 0 ? shade(moss, -0.2) : moss); }
  }
  // изба на сваях
  const hx = ox + 20, floor = B - 16;
  for (const sx of [hx - 16, hx - 5, hx + 6, hx + 16]) p.rect(sx, floor, 2, 17, woodDk);
  p.rect(hx - 22, floor - 2, 44, 3, wood); p.rect(hx - 22, floor - 2, 44, 1, shade(wood, 0.2));
  for (let y = 0; y < 18; y++) for (let x = -15; x <= 15; x++) p.px(hx + x, floor - 3 - y, y % 3 === 0 ? woodDk : x < -12 ? shade(wood, 0.12) : wood);
  const thatch = lerpColor(0x7a6a40, pal.barkDark, 0.35);
  for (let k = 0; k < 13; k++) {
    const sag = (x: number) => Math.round(Math.abs(x) < 8 ? 1 : 0);
    for (let x = -19 + k; x <= 19 - k; x++) p.px(hx + x, floor - 21 - k + sag(x), (x + k * 3) % 4 === 0 ? shade(thatch, -0.3) : thatch);
  }
  windowLit(p, hx - 9, floor - 15, 6, 5, pal, woodDk);
  p.rect(hx + 4, floor - 15, 6, 12, shade(woodDk, -0.3));
  // лестница и фонарь на шесте
  for (let y = 0; y < 16; y++) { p.px(hx + 24 + Math.round(y * 0.3), floor + y, woodDk); p.px(hx + 29 + Math.round(y * 0.3), floor + y, woodDk); if (y % 4 === 1) p.rect(hx + 24 + Math.round(y * 0.3), floor + y, 6, 1, wood); }
  const lx = hx - 36;
  p.rect(lx, B - 34, 2, 34, woodDk); p.rect(lx, B - 34, 8, 1, woodDk); p.rect(lx + 7, B - 33, 1, 2, woodDk);
  p.rect(lx + 5, B - 31, 5, 6, 0x2a1a14); p.rect(lx + 6, B - 30, 3, 4, pal.lampGlow); p.px(lx + 7, B - 29, 0xfff4d0);
  // рогоз
  reeds(p, pal, ox - 70, B, 10, r); reeds(p, pal, ox + 60, B, 8, r); reeds(p, pal, ox - 10, B, 6, r);
  // блуждающие огни — холодные, обманчивые
  for (const [wx, wy] of [[ox - 80, B - 20], [ox + 110, B - 14], [ox - 20, B - 28]] as const) {
    for (let yy = -3; yy <= 3; yy++) for (let xx = -3; xx <= 3; xx++) if (xx * xx + yy * yy <= 9 && Pix.bayer(wx + xx, wy + yy) < 0.4) p.px(wx + xx, wy + yy, 0x9ae0c8, 0.35);
    p.px(wx, wy, 0xe0fff0); p.px(wx + 1, wy, 0x9ae0c8);
  }
  void d;
  return [[hx - 6, floor - 13], [lx + 7, B - 28]];
}

/** Костяное поле (не людской погост у сторожки): склеп со свечой в проёме, костяная ограда, кресты, дерево с висячим фонарём. ox−140 … ox+150. */
function graveyard(p: Pix, pal: EnvPalette, d: number, ox: number, B: number, r: () => number): LampPos[] {
  const stone = lerpColor(pal.stone, 0x6a6470, 0.3), lit = shade(stone, 0.2), dk = shade(stone, -0.35);
  const bone = lerpColor(0xe0d8c4, pal.stone, 0.25), boneDk = shade(bone, -0.35);
  // надгробия позади
  const grave = (x: number, h: number, cross: boolean, lean: number) => {
    for (let y = 0; y < h; y++) {
      const sx = x + Math.round(lean * y);
      if (cross) {
        p.rect(sx - 1, B - y, 3, 1, y === h - 1 ? lit : dk); p.px(sx - 1, B - y, lit);
        if (y === Math.round(h * 0.72)) p.rect(sx - 4, B - y - 1, 9, 2, dk);
      } else {
        const w = y > h - 3 ? 3 - (y - h + 3) : 4;
        for (let i = -w; i <= w; i++) p.px(sx + i, B - y, i <= -w + 1 ? lit : dk);
      }
    }
  };
  [[ox - 130, 12, false, 0.05], [ox - 112, 15, true, -0.08], [ox - 92, 10, false, 0], [ox + 70, 13, true, 0.1], [ox + 92, 11, false, -0.06], [ox + 124, 16, true, 0.04], [ox + 140, 9, false, 0]]
    .forEach(([x, h, c, l]) => grave(x as number, h as number, c as boolean, l as number));
  // склеп
  const cw = 24;
  masonry(p, ox - cw, B - 36, cw * 2, 37, stone, 4);
  p.rect(ox - cw - 3, B - 3, cw * 2 + 6, 4, dk); p.rect(ox - cw - 3, B - 3, cw * 2 + 6, 1, lit);
  for (let k = 0; k < 16; k++) {
    const hw = Math.round(cw + 4 - k * 1.75);
    for (let i = -hw; i <= hw; i++) p.px(ox + i, B - 37 - k, i === -hw || i === hw || k === 0 ? dk : i < 0 ? lit : stone);
  }
  p.rect(ox - cw - 4, B - 38, cw * 2 + 8, 2, lit);
  // череп на фронтоне
  p.circle(ox, B - 44, 3, bone); p.px(ox - 1, B - 44, 0x1a1010); p.px(ox + 1, B - 44, 0x1a1010); p.rect(ox - 1, B - 41, 3, 1, boneDk);
  // колонны
  for (const cx of [ox - 18, ox + 14]) { p.rect(cx, B - 34, 4, 31, lit); p.rect(cx + 3, B - 34, 1, 31, dk); p.rect(cx - 1, B - 35, 6, 2, lit); }
  // проём с тёплым светом свечи
  for (let y = 0; y < 22; y++) for (let x = -7; x <= 7; x++) {
    if (y > 16 && x * x + (y - 16) * (y - 16) > 49) continue;
    p.px(ox + x, B - 4 - y, 0x0a060a);
  }
  for (let y = 0; y < 10; y++) for (let x = -5; x <= 5; x++) if (Pix.bayer(ox + x, B - 4 - y) < (1 - Math.hypot(x, y) / 9) * 0.9) p.px(ox + x, B - 4 - y, pal.lampGlow, 0.5);
  p.rect(ox - 3, B - 8, 2, 4, 0xe8d8c0); p.rect(ox + 2, B - 7, 2, 3, 0xe8d8c0);
  flame(p, ox - 2, B - 9, pal); p.px(ox + 2, B - 8, 0xffd060);
  if (d > 0.5) p.line(ox + 20, B - 30, ox + 16, B - 18, shade(stone, -0.55));
  // костяная ограда
  for (let x = ox - 145; x < ox + 160; x += 10) {
    if (Math.abs(x - ox) < 30) continue;
    const broken = (x * 13) % 7 === 0;
    const h = broken ? 9 : 17;
    p.rect(x, B - h, 2, h, bone); p.rect(x + 1, B - h, 1, h, boneDk);
    if (!broken && ((x / 10) | 0) % 3 === 0) { p.circle(x + 1, B - h - 2, 2, bone); p.px(x, B - h - 2, 0x1a1010); p.px(x + 2, B - h - 2, 0x1a1010); }
    if (!broken && x + 10 < ox + 160 && Math.abs(x + 10 - ox) >= 30) { p.rect(x + 2, B - 13, 8, 1, boneDk); p.rect(x + 2, B - 6, 8, 1, boneDk); }
  }
  // кривое дерево с висячим фонарём
  const tx = ox - 70;
  deadTreeSmall(p, pal, tx, B, 40, r);
  p.line(tx + 14, B - 44, tx + 14, B - 34, 0x2a1a14);
  p.rect(tx + 12, B - 34, 5, 6, 0x2a1a14); p.rect(tx + 13, B - 33, 3, 4, pal.lampGlow); p.px(tx + 14, B - 32, 0xfff4d0);
  return [[ox, B - 10], [tx + 14, B - 31]];
}

/** Пепельная башня: закопченный остов с угольями в щелях, лестница, горы пепла, пролом в подвал. ox−150 … ox+150. */
function tower(p: Pix, pal: EnvPalette, d: number, ox: number, B: number, r: () => number): LampPos[] {
  const c = lerpColor(pal.stone, 0x3c3a44, 0.55), dk = shade(c, -0.35), H = 104, tx = ox - 14;
  for (let k = 0; k < H; k++) {
    const hw = Math.round(30 - k * 0.1 + (k > 84 ? 4 : 0)), jag = k > 90 ? Math.sin(k * 1.9) * 5 + (k - 90) * 1.8 : 0;
    for (let i = -hw; i <= hw; i++) {
      if (k > 90 && (i > hw - jag || (i < -6 && i > -16 && k > 97))) continue;
      const row = Math.floor(k / 5), t = i / hw;
      let q = t < -0.55 ? shade(c, 0.2) : t > 0.45 ? shade(c, -0.25) : c;
      if (k % 5 === 0 || (i + (row % 2) * 5 + 60) % 11 === 0) q = shade(q, -0.35);
      if (Pix.bayer(tx + i, B - k) < (k / H) * 0.5) q = lerpColor(q, 0x0c0a0e, 0.5); // копоть вверх по стене
      p.px(tx + i, B - k, q);
    }
  }
  p.rect(tx - 34, B - 86, 68, 3, shade(c, 0.12)); p.rect(tx - 34, B - 83, 68, 1, dk);
  // окна-бойницы: внутри дотлевает
  for (const [x, y, hot] of [[-14, 72, true], [10, 58, false], [-6, 44, true], [16, 30, true], [-20, 26, false]] as const) {
    p.rect(tx + x - 1, B - y - 1, 6, 12, dk); p.rect(tx + x, B - y, 4, 10, 0x08060a);
    if (hot) { p.rect(tx + x, B - y + 6, 4, 4, 0x8a2c14); p.rect(tx + x + 1, B - y + 7, 2, 3, 0xff8a34); }
  }
  // трещина с жаром
  let cx = tx + 6, cy = B - 96;
  for (let i = 0; i < 62; i++) { p.px(cx, cy, i % 5 === 0 ? 0xc8481c : 0x140c10); p.px(cx + 1, cy, 0x140c10); cy++; if (r() < 0.5) cx += r() < 0.55 ? 1 : -1; }
  // обгоревшие балки
  for (const [x0, y0, x1, y1] of [[24, 84, 46, 100], [26, 66, 44, 74], [-28, 80, -44, 88]] as const) { p.line(tx + x0, B - y0, tx + x1, B - y1, 0x1a1216); p.line(tx + x0, B - y0 + 1, tx + x1, B - y1 + 1, 0x2c2026); }
  // рухнувшая стена и пролом
  for (let x = 24; x < 118; x++) { const h = Math.round(32 * Math.pow(1 - (x - 24) / 96, 0.8) + 4 * Math.sin(x * 0.7)); for (let y = 0; y < h; y++) { const q = (y % 5 === 0 || (x + (Math.floor(y / 5) % 2) * 4) % 9 === 0) ? dk : c; p.px(ox + x, B - y, y === h - 1 ? shade(c, 0.2) : q); } }
  // кучи пепла
  for (const [x, w, h] of [[-104, 38, 13], [-62, 22, 8], [96, 40, 11], [140, 22, 8]] as const) for (let i = -w; i <= w; i++) { const hh = Math.round(h * Math.pow(1 - (i / w) * (i / w), 0.8)); for (let y = 0; y <= hh; y++) p.px(ox + x + i, B - y, y === hh ? 0x9a98a2 : Pix.bayer(ox + x + i, B - y) < 0.3 ? 0x5c5a64 : 0x74727c); }
  // дверь башни: сорвана, за ней темно, у порога брошенный факел
  p.rect(tx - 9, B - 24, 18, 25, dk); p.rect(tx - 7, B - 22, 14, 23, 0x060408); p.rect(tx - 9, B - 26, 18, 2, shade(c, 0.2));
  p.line(tx + 14, B, tx + 24, B - 3, pal.barkDark); flame(p, tx + 25, B - 3, pal);
  void d;
  return [[tx + 25, B - 6], [tx + 17, B - 23]];
}

const depth = (id: DepthId) => (p: Pix, pal: EnvPalette, _d: number, ox: number, B: number, r: () => number): LampPos[] => depthLandmark(p, pal, id, ox, B, r);
const LANDMARKS = [road, mill, bridge, barrows, ruins, marsh, graveyard, tower, depth('mines'), depth('forges'), depth('feast'), depth('treasury'), depth('throne'), depth('chasm'), depth('lake')];

/** Крупный объект места с основанием на линии B и центром ox. Возвращает позиции тёплых огней. */
export function drawLandmark(p: Pix, pal: EnvPalette, place: PlaceRef, d: number, ox: number, B: number, r: () => number): LampPos[] {
  return LANDMARKS[placeIndex(place)](p, pal, d, ox, B, r);
}

/** Полоса реки (для моста): вода с бликами и тёмным берегом, от y0 до y1. */
export function riverBand(p: Pix, pal: EnvPalette, y0: number, y1: number, r: () => number, wrap = true): void {
  const w = waterColors(pal);
  for (let y = y0; y <= y1; y++) for (let x = 0; x < p.w; x++) {
    const k = (y - y0) / Math.max(1, y1 - y0);
    p.px(x, y, Pix.bayer(x, y) < k * 0.8 ? w.deep : w.mid);
  }
  for (let x = 0; x < p.w; x++) { p.px(x, y0, pal.grassDark); if (r() < 0.5) p.px(x, y0 + 1, shade(pal.grassDark, -0.2)); }
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(r() * p.w), y = y0 + 2 + Math.floor(r() * Math.max(1, y1 - y0 - 2)), len = 2 + Math.floor(r() * 6);
    for (let k = 0; k < len; k++) p.px(wrap ? (x + k) % p.w : x + k, y, w.hi, 0.6);
  }
}

/** Лужи топи (тёмная вода с бликом неба) в полосе y0..y1. */
export function marshPools(p: Pix, pal: EnvPalette, y0: number, y1: number, n: number, r: () => number): void {
  const w = waterColors(pal);
  for (let i = 0; i < n; i++) {
    const cx = r() * p.w, cy = y0 + r() * (y1 - y0), rx = 14 + r() * 30, ry = 2 + r() * 3;
    for (let y = -Math.ceil(ry); y <= ry; y++) for (let x = -Math.ceil(rx); x <= rx; x++) {
      if ((x * x) / (rx * rx) + (y * y) / (ry * ry) > 1) continue;
      const px = ((Math.round(cx + x) % p.w) + p.w) % p.w;
      p.px(px, Math.round(cy + y), y < 0 ? w.mid : w.deep);
    }
    for (let k = -Math.round(rx * 0.5); k < rx * 0.3; k++) p.px(((Math.round(cx + k) % p.w) + p.w) % p.w, Math.round(cy - ry * 0.3), w.hi, 0.5);
  }
}
