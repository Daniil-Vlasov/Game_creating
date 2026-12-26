import { type EnvPalette, lerpColor, shade } from './palette';
import { Pix } from './pixelArt';
import { BRONZE, EMBER, banner, blocks, brazier, chain, hash, pillar, rubble, stoneKing, veinTone, wrap } from './depthScenery';
import { type CaveId, caveFar, caveGround, caveLandmark, caveMid, caveNear, caveVista, caveWall } from './waterHalls';
import { anvil, barrel, bench, bones, cart, chandelier, chest, hoard, lamp, mural, pick, root, table, timber, stoneDwarf } from './hallProps';

/**
 * Пять залов павшего королевства гномов (v0.13.17, владелец), всегда в одном порядке:
 * шахты -> кузни -> трапезная -> сокровищница -> тронный зал. По ним видно, что гномы сами докопались до того, что их погубило,
 * и что бежали в один вечер: столы накрыты, кирки брошены, у запертой двери кости.
 * Слои рисуются вместо неба, гор, холмов и поля; ключи текстур, размеры и параллакс общие (scenery.ts, battleScenery.ts).
 */
export type DepthId = 'mines' | 'forges' | 'feast' | 'treasury' | 'throne' | CaveId;
/** Что на ближнем плане можно коснуться: вид, X, высота над землей (тексты - lore.json). */
export type Spot = [string, number, number];
/** Огонь на картинке: координата для ореола. */
export type Mark = [number, number];

const TW = 640;
const cave = (id: DepthId): id is CaveId => id === 'lake' || id === 'chasm';
const mod = (x: number, m: number): number => ((x % m) + m) % m;
const LAVA = [0x5a1a0e, 0xa83a12, EMBER, 0xffb040] as const;

// ---------------------------------------------------------------- прогулка (вид сбоку)

/** Дикая скала: пласты и сколы, цвет к верху уходит в темноту. */
function rockWall(p: Pix, pal: EnvPalette, G: number, ox: number): void {
  const c = lerpColor(pal.skyMid, pal.mountainShadow, 0.75);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    // глыбы: у каждой свет слева сверху, по стыку темная щель
    const wx = x + ox, gx = Math.floor(wx / 40), gy = Math.floor(y / 27); let a = 1e9, b = 1e9, k = 0, sx = 0, sy = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = (gx + i + 0.15 + hash(gx + i, gy + j) * 0.7) * 40, Y = (gy + j + 0.15 + hash(gy + j, gx + i + 7) * 0.7) * 27, e = Math.abs(wx - X) * 0.62 + Math.abs(y - Y) + Math.hypot((wx - X) * 0.6, y - Y) * 0.5; if (e < a) { b = a; a = e; k = hash(gx + i + 3, gy + j); sx = wx - X; sy = y - Y; } else if (e < b) b = e; }
    const l = sx * 0.6 + sy;
    let q = shade(c, (k - 0.5) * 0.16 + (l < -9 ? 0.16 : l > 9 ? -0.14 : 0));
    if (b - a < 2) q = shade(c, -0.42); else if (b - a < 4 && l < 0) q = shade(c, 0.24);
    p.px(x, y, lerpColor(q, pal.skyTop, Math.max(0, 1 - y / (G * 0.6)) * 0.85));
  }
}

/** Дальняя стена вместо неба. ox - сдвиг мира: по краям экрана рисунок продолжается без шва. */
export function depthWall(p: Pix, pal: EnvPalette, id: DepthId, G: number, ox = 0): void {
  if (cave(id)) return caveWall(p, pal, id, G, ox);
  const each = (period: number, f: (cx: number, k: number) => void): void => { for (let k = Math.floor((ox - 80) / period); k <= Math.ceil((ox + p.w + 80) / period); k++) f(k * period + period / 2 - ox, k); };
  if (id === 'mines') {
    rockWall(p, pal, G, ox);
    // штольни на крепи, в редких еще горит фонарь
    each(160, (cx, k) => {
      const base = Math.round(G * (0.62 + hash(k, 2) * 0.2)), w = 44 + hash(k, 3) * 12, h = 46;
      for (let y = 0; y < h; y++) for (let x = -w / 2; x < w / 2; x++) p.px(cx + x, base - y, lerpColor(0x030305, pal.horizonGlow, Pix.bayer(Math.round(cx + x), y) < Math.max(0, 0.5 - Math.hypot(x, y - 14) / 34) ? 0.4 : 0));
      timber(p, pal, cx, base, w, h, { broken: hash(k, 5) < 0.3, lit: hash(k, 6) < 0.6, k: 0.5 });
      // лестница к следующему ярусу
      if (k & 1) for (let y = 0; y < 70; y++) { const c = shade(0x5a4030, -0.25); p.px(cx + 62, base - y + 30, c); p.px(cx + 72, base - y + 30, c); if (y % 7 === 0) p.rect(cx + 62, base - y + 30, 11, 1, shade(c, 0.2)); }
      // жила руды
      for (let i = 0; i < 26; i++) { const x = cx - 74 + i * 1.3, y = G * 0.3 + hash(k, 8) * 40 + i * 0.8 + Math.sin(i * 0.8) * 3; p.px(x, y, i % 4 ? 0x3e6a8a : 0x9ad4f0); if (i % 3 === 0) p.px(x + 1, y + 1, 0x2a4a66); }
    });
    return;
  }
  const wall = lerpColor(pal.skyMid, pal.mountainShadow, 0.7), dim = (c: number, y: number): number => lerpColor(c, pal.skyTop, Math.max(0, 1 - y / (G * 0.55)) * 0.85);
  const period = id === 'throne' ? 213.34 : id === 'feast' ? 128 : 160, half = id === 'throne' ? 66 : id === 'feast' ? 36 : id === 'forges' ? 46 : 0, spring = Math.round(G * (id === 'forges' ? 0.62 : id === 'throne' ? 0.42 : 0.5));
  const open = (x: number, y: number): boolean => { const d = Math.abs(mod(x + ox, period) - period / 2); return half > 0 && (y >= spring ? d < half : d * d + (y - spring) * (y - spring) * (id === 'throne' ? 0.42 : 0.7) < half * half); };
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const wx = x + ox, row = Math.floor(y / 14), off = (row % 2) * 16;
    if (open(x, y)) {
      const k = Math.max(0, 1 - Math.abs(y - G * 0.82) / (G * (id === 'forges' ? 0.22 : 0.5))), d = Math.abs(mod(wx, period) - period / 2) / half;
      let c = id === 'forges' ? 0x0a0606 : lerpColor(pal.skyTop, 0x000000, 0.3);
      if (Pix.bayer(x, y) < k * (1 - d * d * 0.6) * 0.8) c = id === 'forges' ? (Math.floor(wx / period) % 3 === 1 ? 0x7a2a10 : 0x1e1012) : lerpColor(pal.skyBottom, pal.horizonGlow, k * 0.6);
      p.px(x, y, c); continue;
    }
    let c = wall;
    if (y % 14 === 0 || mod(wx + off, 32) < 1) c = shade(wall, -0.3); else if (y % 14 === 1) c = shade(wall, 0.1);
    if (open(x + 3, y) || open(x, y + 3) || open(x - 3, y)) c = shade(wall, open(x + 3, y) ? -0.25 : 0.24);
    p.px(x, y, dim(c, y));
  }
  if (id === 'forges') each(160, (cx) => {
    // решетки горнов, копоть над ними, бронзовые трубы вдоль стены
    for (let x = -42; x <= 42; x += 12) for (let y = Math.round(G * 0.72); y < G + 10; y++) if (open(Math.round(cx + x), y)) { p.px(cx + x, y, 0x2a2228); p.px(cx + x + 1, y, 0x120c10); }
    for (let y = 0; y < 60; y++) for (let x = -30; x < 30; x++) if (Pix.bayer(Math.round(cx + x), y) < (y / 60) * (1 - Math.abs(x) / 30) * 0.6) p.px(cx + x, G * 0.3 - 26 + y, 0x07050a, 0.7);
  });
  if (id === 'forges') for (const yy of [0.2, 0.27]) for (let x = 0; x < p.w; x++) { const y = Math.round(G * yy), b = lerpColor(BRONZE, wall, 0.62), j = mod(x + ox, 80) < 5; for (let q = 0; q < 7; q++) p.px(x, y + q, shade(b, (q < 2 ? 0.25 : q > 4 ? -0.4 : 0) + (j ? 0.15 : 0))); }
  if (id === 'feast') each(128, (cx, k) => { banner(p, Math.round(cx + 64 - 9), Math.round(G * 0.2), 18, 74, lerpColor(k & 1 ? 0x7a2a30 : 0x3c4a6a, wall, 0.35)); });
  if (id === 'treasury') {
    // стена ячеек: решетки, за редкими еще блестит, прочие выломаны
    for (let r = 0; r < 6; r++) for (let k = Math.floor(ox / 40) - 1; k <= Math.ceil((ox + p.w) / 40); k++) {
      const x0 = k * 40 - ox + 5, y0 = Math.round(G * 0.16) + r * 42, v = hash(mod(k, 16), r), w = 28, h = 30;
      for (let y = -2; y < h + 2; y++) for (let x = -2; x < w + 2; x++) { const e = x < 0 || y < 0 || x >= w || y >= h; p.px(x0 + x, y0 + y, dim(e ? shade(wall, y < 0 || x < 0 ? -0.35 : 0.22) : 0x07070a, y0 + y)); }
      if (v > 0.5) for (let i = 0; i < 44; i++) { const a = hash(i, k + r) * w, t = 1 - Math.abs(a / w - 0.5) * 1.4; p.px(x0 + a, y0 + h - 1 - hash(k, i) * 13 * t, dim(hash(i, 3) > 0.8 ? 0xffe8a0 : hash(i, 5) > 0.4 ? 0xa87a2a : 0x6a4818, y0 + h)); }
      if (v < 0.72) for (let x = 3; x < w; x += 6) for (let y = 0; y < h; y++) if (v > 0.28 || y < 7 + hash(x, k) * 12) p.px(x0 + x + (v <= 0.28 ? Math.round(y * 0.2) : 0), y0 + y, dim(0x5a5a68, y0 + y));
    }
  }
  if (id === 'throne') each(213.34, (cx, k) => {
    // стрельчатые проемы без света, серая жила ползет по столбам
    for (let y = 6; y < G + 12; y++) { p.px(cx, y, dim(shade(wall, 0.05), y)); p.px(cx + 1, y, dim(shade(wall, -0.3), y)); }
    root(p, cx + 107, G + 10, 130 + hash(k, 1) * 60, (hash(k, 2) - 0.5) * 0.5, 5, mod(k, 3) * 7 + 3); root(p, cx + 84, G + 10, 80, -0.3, 3.4, mod(k, 3) * 5 + 2);
  });
}

/** Пыльная дымка под сводами вместо облаков. */
export function depthHaze(p: Pix, pal: EnvPalette, r: () => number): void {
  for (let i = 0; i < 9; i++) {
    const cx = r() * TW, cy = p.h * (0.35 + r() * 0.6), rx = 60 + r() * 70, ry = 4 + r() * 6;
    for (let y = -Math.ceil(ry); y <= ry; y++) for (let x = -Math.ceil(rx); x <= rx; x++) {
      const t = (x * x) / (rx * rx) + (y * y) / (ry * ry);
      if (t < 1 && Pix.bayer(Math.round(cx + x), Math.round(cy + y)) < (1 - t) * 0.4) p.px(wrap(cx + x), cy + y, pal.haze, 0.35);
    }
  }
}

/** Дальний ряд (вместо гор). */
export function depthFar(p: Pix, pal: EnvPalette, id: DepthId): void {
  if (cave(id)) return caveFar(p, pal, id);
  const c = lerpColor(pal.mountainShadow, pal.haze, 0.25), H = p.h;
  if (id === 'mines') {
    // леса в три яруса, на них лебедки и веревки
    const w = lerpColor(0x5a4232, c, 0.5), dk = shade(w, -0.35);
    for (const y of [H - 34, H - 74, H - 112]) for (let x = 0; x < TW; x++) if (hash(Math.floor(x / 46), y) > 0.22) { p.rect(x, y, 1, 3, w); p.px(x, y, shade(w, 0.3)); p.px(x, y + 3, dk); }
    for (let x = 14; x < TW; x += 46) { p.rect(x, 8, 4, H - 8, w); p.rect(x, 8, 1, H - 8, shade(w, 0.25)); if (hash(x, 1) > 0.35) { p.line(x + 4, H - 34, Math.min(TW - 1, x + 46), H - 73, dk); p.line(x + 4, H - 74, Math.min(TW - 1, x + 46), H - 111, dk); } }
    for (const x of [92, 300, 508]) { chain(p, x, 0, 78, dk, true); p.rect(x - 5, 78, 12, 9, w); p.rect(x - 5, 78, 12, 1, shade(w, 0.3)); }
    for (const x of [186, 414]) lamp(p, pal, x, H - 30, true);
    return;
  }
  if (id === 'forges') {
    for (let i = 0; i < 8; i++) {
      const x = i * 80 + 24; pillar(p, x, i === 5 ? 40 : -20, H, 9, c, { broken: i === 5, tile: true, bands: 40 });
      // ковши на цепях: полные застыли, один еще рдеет
      const cx = x + 40, y = 34 + (i % 3) * 16, m = lerpColor(0x4a464e, c, 0.35);
      chain(p, cx - 9, 0, y, shade(m, -0.3), true); chain(p, cx + 9, 0, y, shade(m, -0.3), true);
      for (let k = 0; k < 16; k++) { const w = 12 - k * 0.35; p.rect(cx - w, y + k, w * 2, 1, k < 2 ? shade(m, 0.3) : shade(m, -k * 0.02)); }
      p.rect(cx - 10, y, 20, 2, i === 2 || i === 6 ? 0xd8581a : 0x1a1216); if (i === 2 || i === 6) p.rect(cx - 7, y, 12, 1, 0xffb040);
    }
    return;
  }
  if (id === 'feast') {
    for (let x = 0; x < TW; x++) { p.rect(x, H - 40, 1, 3, shade(c, 0.12)); p.px(x, H - 37, shade(c, -0.3)); if (x % 7 < 3) p.rect(x, H - 36, 1, 10, x % 7 === 0 ? shade(c, 0.1) : c); p.rect(x, H - 26, 1, 26, shade(c, -0.18)); }
    for (let i = 0; i < 6; i++) { pillar(p, i * 107 + 24, -20, H, 8, c, { tile: true, bands: 30 }); chandelier(p, pal, i * 107 + 77, 40 + (i % 2) * 16, 22, 0, true); }
    return;
  }
  if (id === 'treasury') {
    for (let i = 0; i < 5; i++) { pillar(p, i * 128 + 20, -20, H, 10, c, { tile: true, bands: 26 }); if (i % 2 === 0) stoneKing(p, i * 128 + 84, H, 96, lerpColor(c, 0x6a5a30, 0.25), i === 2); else hoard(p, pal, i * 128 + 84, H, 84, 34, i, (x, y, q) => p.px(wrap(x), y, lerpColor(q, c, 0.45))); }
    return;
  }
  for (let i = 0; i < 6; i++) { const x = i * 107 + 20; pillar(p, x, i === 3 ? 30 : -20, H, 12, c, { broken: i === 3, tile: true, bands: 52 }); if (x + 54 < TW - 30) stoneKing(p, x + 54, H, 108, shade(c, 0.06), i === 1 || i === 4); }
}

/** Средний план (вместо холмов). */
export function depthMid(p: Pix, pal: EnvPalette, id: DepthId, r: () => number): void {
  if (cave(id)) return caveMid(p, pal, id, r);
  const H = p.h, c = pal.hill, lit = shade(c, 0.18), dk = shade(c, -0.3);
  if (id === 'mines') {
    const top = (x: number): number => Math.round(H - 30 - 9 * Math.sin((x / TW) * Math.PI * 4 + 0.6) - 4 * Math.sin((x / TW) * Math.PI * 18));
    for (let x = 0; x < TW; x++) { const t = top(x); for (let y = t; y < H; y++) { const n = Math.sin(x * 0.0982 + y * 0.3) + Math.sin(y * 0.5 + x * 0.0393); p.px(x, y, y - t < 2 ? lit : n > 0.9 ? shade(c, 0.07) : n < -0.9 ? dk : c); } }
    for (const x of [70, 250, 470]) cart(p, pal, x, top(x) + 1, 0.8);
    for (const x of [160, 370, 560]) timber(p, pal, x, top(x) + 4, 36, 38, { broken: x === 370, lit: x === 560, s: 0.9 });
    for (let i = 0; i < 40; i++) { const x = r() * TW, y = top(x) + 5 + r() * 16; p.rect(x, y, 2, 1, i % 3 ? 0x36607e : 0x8ac8e8); }
    return;
  }
  if (id === 'forges') {
    // уступ с желобом: металл еще течет ниткой
    for (let x = 0; x < TW; x++) { const h = 34; for (let y = H - h; y < H; y++) { const yy = y - H + h; p.px(x, y, yy === 0 ? lit : yy === 9 ? LAVA[2] : yy === 10 ? LAVA[Math.sin(x * 0.0982) > 0 ? 3 : 2] : yy === 8 || yy === 11 ? 0x1a0e0e : (yy % 11 === 0 || (x + Math.floor(yy / 11) * 12) % 32 === 0) ? dk : c); } }
    for (let i = 0; i < 90; i++) { const x = r() * TW; p.px(x, H - 22 + r() * 20, i % 2 ? 0x5a2014 : 0x7a2c14); }
    for (const x of [56, 210, 330, 520]) anvil(p, pal, x, H - 34, 1.1); for (const x of [128, 432]) barrel(p, pal, x, H - 34, 0.9);
    for (const x of [270, 590]) { p.rect(x - 16, H - 74, 32, 40, shade(c, 0.05)); p.rect(x - 16, H - 74, 32, 1, lit); p.rect(x - 9, H - 56, 18, 22, 0x0c0808); p.rect(x - 7, H - 40, 14, 5, LAVA[1]); p.rect(x - 4, H - 39, 8, 3, LAVA[2]); }
    return;
  }
  if (id === 'feast') {
    for (let x = 0; x < TW; x++) for (let y = H - 16; y < H; y++) { const yy = y - H + 16; p.px(x, y, yy === 0 ? lit : yy === 7 ? dk : x % 40 === 0 ? dk : c); }
    for (const [x, w] of [[84, 128], [252, 120], [412, 124], [566, 112]] as const) table(p, pal, x, H - 15, w, 1.25, x);
    bench(p, pal, 160, H - 14, 40, 1.2, true); bench(p, pal, 336, H - 14, 40, 1.2, true); bench(p, pal, 492, H - 14, 34, 1.2, true);
    return;
  }
  if (id === 'treasury') {
    for (let x = 0; x < TW; x++) for (let y = H - 12; y < H; y++) p.px(x, y, y === H - 12 ? lit : c);
    const put = (x: number, y: number, q: number): void => p.px(wrap(x), y, lerpColor(q, c, 0.18));
    for (const [x, w, h] of [[40, 120, 40], [150, 90, 24], [262, 150, 56], [390, 80, 22], [480, 130, 44], [590, 90, 28]] as const) hoard(p, pal, x, H - 8, w, h, x, put);
    chest(p, pal, 176, H - 10, 1.1); chest(p, pal, 420, H - 10, 1.1, false);
    return;
  }
  // тронный: широкие ступени, по ним вверх идет серая жила
  for (let k = 0; k < 4; k++) for (let x = 0; x < TW; x++) for (let y = H - 40 + k * 10; y < H - 30 + k * 10; y++) { const yy = y - H + 40 - k * 10; p.px(x, y, yy === 0 ? shade(c, 0.3 - k * 0.03) : yy === 9 ? dk : (x + k * 21) % 64 === 0 ? dk : c); }
  for (let i = 0; i < 7; i++) root(p, 40 + i * 92 + r() * 30, H, 46 + r() * 34, (r() - 0.5) * 1.2, 3.4, i + 2, true);
}

/** Крупный объект зала (холст 320×110, на экране ×2; в бою ×1 на помосте). */
export function depthLandmark(p: Pix, pal: EnvPalette, id: DepthId, ox: number, B: number, r: () => number): Mark[] {
  if (cave(id)) return caveLandmark(p, pal, id, ox, B);
  const c = lerpColor(pal.stone, pal.stoneDark, 0.3), dk = shade(c, -0.3);
  if (id === 'mines') {
    // пролом: та самая жила, которую не надо было копать. Крепь лопнула, серый камень полез наружу
    const cy = B - 50, R = (a: number): number => 44 + Math.sin(a * 5) * 2.5 + Math.sin(a * 11 + 1) * 1.6;
    for (let y = B - 106; y <= B; y++) for (let x = -120; x <= 120; x++) {
      const lim = 112 - (B - y) * 0.35 + Math.sin(y * 0.3) * 4; if (Math.abs(x) > lim) continue;
      const n = Math.sin(x * 0.12 + Math.sin(y * 0.1) * 2) + Math.sin(y * 0.2 + x * 0.05); p.px(ox + x, y, n > 1 ? shade(c, 0.12) : n < -0.9 ? dk : Math.abs(n) < 0.06 ? shade(c, -0.45) : shade(c, -0.08));
    }
    for (let y = -52; y <= 52; y++) for (let x = -52; x <= 52; x++) {
      const d = Math.hypot(x, y), a = Math.atan2(y, x), q = R(a); if (d > q + 5 || cy + y > B) continue;
      if (d > q) { p.px(ox + x, cy + y, Math.floor(a * 9) % 2 ? shade(0x6a4a32, -0.1) : shade(0x6a4a32, 0.15)); continue; }
      p.px(ox + x, cy + y, d > q - 2 ? 0x15161c : veinTone(ox + x, cy + y, -0.1 - Math.max(0, (d / q - 0.45) * 0.8)));
    }
    for (const [x, y] of [[-14, -8], [12, -16], [4, 12], [-22, 14], [24, 6]] as const) { p.rect(ox + x - 1, cy + y, 3, 1, 0xf0f8ff); p.rect(ox + x, cy + y - 1, 1, 3, 0xf0f8ff); }
    for (const x of [-20, 6, 26]) chain(p, ox + x, 0, cy + 6 + (x & 7) * 2, 0x4e4a54);
    for (let i = 0; i < 5; i++) root(p, ox - 36 + i * 18, B, 26 + i * 4, (i - 2) * -0.35, 2.6, i + 4);
    timber(p, pal, ox - 86, B, 40, 52, { lit: true }); timber(p, pal, ox + 88, B, 40, 52, { broken: true });
    rubble(p, ox + 60, B, 9, c, r); rubble(p, ox - 58, B, 6, c, r); pick(p, pal, ox - 52, B, 0.8); pick(p, pal, ox + 34, B, 0.8, true);
    return [[ox - 80, B - 40]];
  }
  if (id === 'forges') {
    // большой горн с лицом зева, перед ним наковальня в рост дома: на ней серый ком треснул ее до пола
    blocks(p, ox - 84, B - 104, 168, 105, c, 16, 8, (x, y) => { const d = Math.abs(x - ox); return y > B - 50 ? d < 54 : d * d + (y - B + 50) ** 2 * 1.5 < 54 * 54; });
    for (let y = B - 94; y <= B; y++) for (let x = -53; x < 54; x++) if (y > B - 50 || x * x + (y - B + 50) ** 2 * 1.5 < 54 * 54) p.px(ox + x, y, Pix.bayer(ox + x, y) < Math.max(0, 0.75 - (B - y) / 60) ? 0x6a2410 : 0x0c0708);
    p.rect(ox - 88, B - 108, 176, 5, shade(c, 0.12)); p.rect(ox - 88, B - 103, 176, 1, dk);
    for (const x of [-70, 70]) { pillar(p, ox + x * 1.5, -4, B, 9, c, { bands: 30 }); chain(p, ox + x * 1.12, 0, B - 52, 0x4e4a54); p.rect(ox + x * 1.12 - 7, B - 52, 16, 11, 0x3a363e); p.rect(ox + x * 1.12 - 7, B - 52, 16, 1, 0x6a6470); }
    const m = 0x3e3a44, q = (x: number, y: number, w: number, h: number, k = 0): void => { p.rect(ox + x, B - y - h, w, h, shade(m, k)); p.rect(ox + x, B - y - h, w, 1, shade(m, 0.35 + k)); };
    q(-24, 0, 48, 10, -0.15); q(-13, 10, 26, 14); q(-32, 24, 64, 16); q(-48, 30, 17, 9, 0.05);
    p.line(ox + 4, B - 40, ox - 3, B - 22, 0xc4cad6); p.line(ox - 3, B - 22, ox + 4, B - 8, 0x9aa0ac); p.line(ox + 4, B - 8, ox + 1, B, 0x70757f);
    for (let y = -9; y <= 9; y++) for (let x = -12; x <= 12; x++) { const d = Math.hypot(x / 12, y / 9); if (d < 1) p.px(ox + x, B - 48 + y, d > 0.86 ? 0x23252c : veinTone(ox + x, B - 48 + y, 0.12 - y * 0.03)); }
    rubble(p, ox + 62, B, 8, c, r); anvil(p, pal, ox - 116, B, 0.9); bones(p, pal, ox + 100, B, 0.9);
    return [[ox, B - 10]];
  }
  if (id === 'feast') {
    // королевский стол на помосте: камин в треть стены, пустое место короля
    blocks(p, ox - 66, B - 106, 132, 107, c, 14, 7, (x, y) => { const d = Math.abs(x - ox); return y > B - 62 && d < 44; });
    p.rect(ox - 44, B - 62, 88, 63, 0x0c0808); for (let y = 0; y < 40; y++) for (let x = -40; x < 40; x++) if (Pix.bayer(ox + x, B - 14 - y) < (1 - y / 40) * (1 - Math.abs(x) / 40) * 0.9) p.px(ox + x, B - 14 - y, y < 8 ? 0x5a5452 : 0x1c1614); // зола: огонь погас давно
    p.rect(ox - 70, B - 68, 140, 6, shade(c, 0.18)); p.rect(ox - 70, B - 62, 140, 1, dk);
    // рога над камином и щиты
    for (const s of [-1, 1]) { for (let i = 0; i < 20; i++) p.rect(ox + s * (4 + i), B - 84 - Math.round(Math.sin((i / 19) * 1.5) * 14), 2, 3, shade(0xb8a888, -i * 0.012)); p.circle(ox + s * 46, B - 86, 9, lerpColor(BRONZE, c, 0.3)); p.circle(ox + s * 46, B - 86, 7, 0x5a2a30); p.circle(ox + s * 46, B - 86, 2, lerpColor(BRONZE, c, 0.1)); }
    p.circle(ox, B - 84, 5, 0xa89878); p.rect(ox - 3, B - 85, 2, 2, 0x120c10); p.rect(ox + 2, B - 85, 2, 2, 0x120c10);
    for (const x of [-104, 104]) { pillar(p, ox + x, -4, B, 9, c, { bands: 28 }); banner(p, ox + x - (x < 0 ? -14 : 30), B - 100, 16, 56, x < 0 ? 0x7a2a30 : 0x3c4a6a); }
    for (let k = 0; k < 2; k++) { p.rect(ox - 96 + k * 8, B - 4 - k * 5, 192 - k * 16, 6, k ? c : shade(c, -0.08)); p.rect(ox - 96 + k * 8, B - 4 - k * 5, 192 - k * 16, 1, shade(c, 0.28)); }
    // кресло короля пустует, на нем серая пыль
    p.rect(ox - 11, B - 44, 22, 36, 0x4a3024); p.rect(ox - 11, B - 44, 22, 1, 0x8a6040); p.rect(ox - 8, B - 41, 16, 22, 0x6a2428); for (let i = 0; i < 40; i++) p.px(ox - 6 + r() * 12, B - 40 + r() * 20, 0x8a8f9a); p.rect(ox - 12, B - 47, 3, 4, lerpColor(BRONZE, c, 0.1)); p.rect(ox + 9, B - 47, 3, 4, lerpColor(BRONZE, c, 0.1));
    table(p, pal, ox, B - 9, 150, 1, 5); bench(p, pal, ox - 60, B - 1, 26, 1, true); bones(p, pal, ox + 74, B - 1, 0.8, { lying: true });
    return [];
  }
  if (id === 'treasury') {
    // круглая дверь-хранилище: заперлись внутри, дверь выдавлена изнутри
    blocks(p, ox - 90, B - 106, 180, 107, c, 15, 8);
    const cy = B - 48;
    for (let y = -50; y <= 48; y++) for (let x = -50; x <= 50; x++) { const d = Math.hypot(x, y); if (d < 48) p.px(ox + x, cy + y, d > 42 ? (Math.floor(Math.atan2(y, x) * 5) % 2 ? lerpColor(BRONZE, c, 0.2) : lerpColor(BRONZE, c, 0.45)) : Pix.bayer(ox + x, cy + y) < Math.max(0, (y + 10) / 60) ? 0x7a5418 : 0x070506); }
    // сама дверь повернута на петле, иссечена топорами
    for (let y = -40; y <= 40; y++) { const w = Math.sqrt(1600 - y * y) * 0.42; for (let x = -w; x <= w; x++) { const t = x / Math.max(1, w); p.px(ox - 58 + x, cy + y, Math.abs(t) > 0.86 ? shade(BRONZE, -0.2) : Math.hypot(x / 0.42, y) < 12 ? lerpColor(BRONZE, 0xffffff, 0.12) : shade(0x5e5c6a, t * -0.35 + (y % 13 === 0 ? -0.25 : 0))); } }
    for (let i = 0; i < 4; i++) p.line(ox - 70 + i * 5, cy - 22, ox - 62 + i * 5, cy + 20, 0x0a080c);
    hoard(p, pal, ox + 12, B, 88, 44, 7); hoard(p, pal, ox + 60, B, 70, 18, 9); chest(p, pal, ox + 92, B, 1); hoard(p, pal, ox - 26, B, 44, 14, 3);
    for (const x of [-116, 124]) stoneKing(p, ox + x, B, 82, c, x > 0);
    bones(p, pal, ox - 86, B, 0.8, { lying: true, flip: true }); bones(p, pal, ox + 34, B - 30, 0.7);
    return [[ox + 12, B - 40], [ox + 60, B - 14]];
  }
  // тронный зал: стена за троном раскрыта до скалы, из разлома выперла серая жила; два каменных предка по сторонам
  blocks(p, ox - 78, B - 107, 156, 108, c, 16, 8);
  for (let y = 0; y < 107; y++) { const w = 7 + (y / 107) * 20 + Math.sin(y * 0.33) * 5 + Math.sin(y * 0.9) * 2, m = Math.sin(y * 0.07) * 7; for (let x = -w - 3; x <= w + 3; x++) { const a = Math.abs(x); p.px(ox + m + x, B - 107 + y, a > w ? 0x16171d : veinTone(ox + Math.round(m + x), y, -0.05 - (a / w) * 0.3)); } }
  for (const [x, y] of [[-4, 24], [5, 40], [-9, 58], [8, 74], [-2, 88]] as const) { p.rect(ox + x - 1, B - 107 + y, 3, 1, 0xf0f8ff); p.rect(ox + x, B - 108 + y, 1, 3, 0xf0f8ff); }
  p.rect(ox - 82, B - 109, 60, 5, shade(c, 0.15)); p.rect(ox + 24, B - 109, 58, 5, shade(c, 0.15));
  for (const s of [-1, 1]) { banner(p, ox + s * 56 - 9, B - 100, 18, 66, 0x3a2030); stoneKing(p, ox + s * 104, B, 100, shade(c, 0.04), s > 0); for (let i = 0; i < 3; i++) root(p, ox + s * (24 + i * 14), B, 44 - i * 9, s * (0.5 + i * 0.2), 3.4, i * 3 + (s > 0 ? 5 : 2)); }
  for (let k = 0; k < 3; k++) { p.rect(ox - 72 + k * 9, B - 3 - k * 4, 144 - k * 18, 5, k % 2 ? c : shade(c, -0.08)); p.rect(ox - 72 + k * 9, B - 3 - k * 4, 144 - k * 18, 1, shade(c, 0.28)); }
  brazier(p, pal, ox - 68, B, 1, false); rubble(p, ox + 66, B, 7, c, r);
  return []; // лампы тронного зала не горят, пока не придет герой
}

/** Ближний план. Возвращает X огней (гномьи лампы). */
export function depthNear(p: Pix, pal: EnvPalette, id: DepthId, r: () => number, spots: Spot[] = [], gaps: readonly number[] = []): number[] {
  if (cave(id)) return caveNear(p, pal, id, spots);
  const base = p.h - 1, c = pal.stoneDark, lamps: number[] = [];
  const post = (x: number, br = false): void => { pillar(p, x, br ? base - 56 : -10, base, 11, c, { broken: br, tile: true, bands: 46 }); rubble(p, x + 22, base, br ? 7 : 3, c, r, true); };
  // в тронном зале до героя темно: лампы стоят, но не горят
  const fire = (x: number): void => { brazier(p, pal, x, base, 1, id !== 'throne'); if (id === 'throne') return; lamps.push(x); spots.push(['lantern', x, 34]); };
  // за гостем и событием на дороге фигур нет: одно на другом не стоит (владелец 2026-12-26)
  const shut = (x: number): boolean => gaps.some((g) => { const d = Math.abs(g - x) % TW; return Math.min(d, TW - d) < 66; });
  const dwarf: typeof stoneDwarf = (...a) => { if (shut(a[2])) return; stoneDwarf(...a); spots.push(['dwarf', a[2], 34 * a[4]]); }, stele = (x: number, n: number): void => { if (shut(x)) return; mural(p, pal, x, base, n); spots.push(['stele', x, 52]); };
  const dead: typeof bones = (...a) => { if (shut(a[2])) return; bones(...a); spots.push(['bones', a[2], a[5]?.lying ? 16 : 28]); };
  if (id === 'mines') {
    timber(p, pal, 60, base, 74, 96, {}); lamp(p, pal, 66, base - 90, true); lamps.push(66); spots.push(['lantern', 66, 88]);
    if (!shut(166)) { cart(p, pal, 166, base, 1.15); spots.push(['cart', 166, 26]); } pick(p, pal, 210, base); stele(292, 0); fire(352); dwarf(p, pal, 236, base, 1.35, 'pick'); dwarf(p, pal, 390, base, 1.3, 'pick', true);
    timber(p, pal, 426, base, 70, 96, { broken: true }); dead(p, pal, 470, base, 1.15); pick(p, pal, 498, base, 1, true); stele(572, 1); rubble(p, 620, base, 5, c, r, true);
  } else if (id === 'forges') {
    post(34); anvil(p, pal, 104, base, 1.5); spots.push(['anvil', 104, 36]); fire(160); stele(236, 2); barrel(p, pal, 300, base, 1.3); post(366, true); dead(p, pal, 408, base, 1.15, { lying: true });
    dwarf(p, pal, 72, base, 1.35, 'forge'); dwarf(p, pal, 556, base, 1.35, 'forge', true);
    fire(470); anvil(p, pal, 524, base, 1.5); barrel(p, pal, 584, base, 1.3, true);
  } else if (id === 'feast') {
    dwarf(p, pal, 62, base - 12, 1.4, 'feast'); dwarf(p, pal, 122, base - 12, 1.4, 'feast', true); dwarf(p, pal, 520, base - 12, 1.4, 'feast');
    if (!shut(92)) { table(p, pal, 92, base, 120, 1.7, 3); spots.push(['table', 92, 34]); } fire(178); post(222); bench(p, pal, 262, base, 40, 1.6, true); stele(330, 3); barrel(p, pal, 392, base, 1.5); barrel(p, pal, 428, base, 1.5, true);
    if (!shut(526)) { table(p, pal, 526, base, 90, 1.7, 8); spots.push(['table', 526, 34]); } fire(466); dead(p, pal, 618, base, 1.15, { flip: true });
  } else if (id === 'treasury') {
    post(30); hoard(p, pal, 104, base, 100, 34, 4); spots.push(['gold', 104, 34]); chest(p, pal, 168, base, 1.5); fire(220); stele(292, 4); chest(p, pal, 354, base, 1.4, false); post(410, true);
    dwarf(p, pal, 446, base, 1.35, 'pick', true); dwarf(p, pal, 326, base, 1.35, 'door'); hoard(p, pal, 486, base, 120, 26, 8); dead(p, pal, 556, base, 1.15, { lying: true }); fire(604);
  } else {
    post(36); root(p, 70, base, 70, 0.4, 5, 3); fire(118); stele(196, 5); post(280, true); root(p, 318, base, 90, -0.3, 6, 8); dwarf(p, pal, 150, base, 1.6, 'count'); dwarf(p, pal, 244, base, 1.6, 'fiddle'); dwarf(p, pal, 356, base, 1.6, 'court'); dwarf(p, pal, 488, base, 1.6, 'healer', true); fire(410); dead(p, pal, 450, base, 1.2, { flip: true });
    post(516); root(p, 552, base, 60, 0.5, 5, 5); banner(p, 590, base - 34, 26, 30, 0x4a2430); rubble(p, 606, base, 8, c, r, true);
  }
  return lamps;
}

/** Пол и полоса дороги. */
export function depthGround(p: Pix, pal: EnvPalette, id: DepthId, r: () => number, pathTop: number, pathH: number): void {
  if (cave(id)) return caveGround(p, pal, id, r, pathTop, pathH);
  const H = p.h, c = lerpColor(pal.stoneDark, pal.stone, 0.15);
  if (id === 'mines') for (let y = 0; y < H; y++) for (let x = 0; x < TW; x++) { const n = Math.sin(x * 0.0982 + y * 0.4) + Math.sin(y * 0.7 + x * 0.0393) + hash(x >> 1, y >> 1) * 0.9; p.px(x, y, n > 1.7 ? shade(c, 0.1) : n < -0.6 ? shade(c, -0.3) : shade(c, -0.14)); }
  else blocks(p, 0, 0, TW, H, shade(c, -0.12), id === 'throne' ? 64 : 40, id === 'feast' ? 9 : 13);
  p.rect(0, 0, TW, 1, shade(c, 0.35)); p.rect(0, 1, TW, 2, shade(c, 0.1)); p.rect(0, 3, TW, 1, shade(c, -0.45));
  if (pathH > 0) {
    if (id === 'mines') {
      // рельсы на шпалах вместо дороги
      const w = lerpColor(0x5a4030, pal.path, 0.35), m = lerpColor(0x8a8c98, pal.path, 0.3);
      for (let y = pathTop; y < pathTop + pathH; y++) for (let x = 0; x < TW; x++) { const t = (x + Math.floor((y - pathTop) * 0.4)) % 32; p.px(x, y, t < 11 ? shade(w, t < 2 ? 0.2 : t > 9 ? -0.35 : hash(x >> 2, y) * 0.16 - 0.08) : shade(pal.path, hash(x >> 1, y >> 1) * 0.24 - 0.3)); }
      for (const y of [pathTop + 4, pathTop + pathH - 9]) { p.rect(0, y, TW, 1, shade(m, 0.4)); p.rect(0, y + 1, TW, 2, m); p.rect(0, y + 3, TW, 2, shade(m, -0.5)); }
    } else {
      blocks(p, 0, pathTop, TW, pathH, id === 'feast' ? lerpColor(0x7a2c34, pal.path, 0.3) : pal.path, id === 'feast' ? 640 : 32, id === 'feast' ? 60 : 11);
      const b = lerpColor(BRONZE, pal.path, id === 'feast' ? 0.1 : 0.35);
      for (const y of [pathTop, pathTop + pathH - 4]) for (let x = 0; x < TW; x++) {
        const k = x % 16;
        for (let q = 0; q < 4; q++) p.px(x, y + q, shade(b, -0.5));
        if (k < 10) p.px(x, y + (k < 5 ? 1 : 2), b); if (k === 4 || k === 5) p.px(x, y + 1, shade(b, 0.25)); if (k === 12) p.px(x, y + 1, b);
      }
    }
  }
  const hot = id === 'forges' ? 0.55 : id === 'throne' ? 0.7 : 0;
  for (let i = 0; i < 26; i++) {
    let x = r() * TW, y = 5 + r() * (H - 10); const n = 5 + Math.floor(r() * (id === 'throne' ? 26 : 12)), h = r() < hot;
    for (let k = 0; k < n; k++) { p.px(wrap(x), y, h ? (id === 'throne' ? (k % 3 ? 0x8a8f9a : 0xe4f2ff) : k % 3 ? 0xa83a16 : EMBER) : shade(c, -0.55)); x += 1; y += Math.round((r() - 0.45) * 2); }
  }
  for (let i = 0; i < (id === 'treasury' ? 110 : 30); i++) { const x = Math.floor(r() * TW), y = 4 + Math.floor(r() * (id === 'treasury' ? H - 8 : 6)); if (id === 'treasury') { p.rect(x, y, 3, 2, 0xb8862c); p.px(x, y, 0xffe8a0); } else { p.rect(x, y, 2 + Math.floor(r() * 3), 2, shade(c, 0.1)); p.px(x, y, shade(c, 0.4)); } }
}

/** Передний план: темные обломки у нижнего края. */
export function depthFront(p: Pix, pal: EnvPalette, r: () => number): void {
  for (let x = 10; x < TW; x += 60 + Math.floor(r() * 80)) for (let k = 0; k < 4; k++) {
    const w = 8 + r() * 16, h = 5 + r() * 13, bx = x + (r() - 0.5) * 34;
    for (let y = 0; y < h; y++) for (let i = Math.round(y * 0.3); i < w - y * 0.5; i++) p.px(wrap(bx + i), p.h - 1 - y, pal.silhouette);
  }
}

// ---------------------------------------------------------------- бой (вид со спины)

/** Полоса у горизонта. */
export function depthBattleFar(p: Pix, pal: EnvPalette, id: DepthId): void {
  const c = lerpColor(pal.mountainShadow, pal.haze, 0.35), G = p.h, k = lerpColor(c, pal.stoneDark, 0.3);
  for (let x = 0; x < TW; x++) { const h = id === 'mines' ? 10 + 5 * Math.sin(x * 0.05) + 4 * Math.sin(x * 0.17) : 12; for (let y = Math.round(G - h); y < G; y++) p.px(x, y, y - (G - h) < 1 ? shade(c, 0.2) : id !== 'mines' && (y - G) % 5 === 0 ? shade(c, -0.25) : c); }
  for (let i = 0; i < 16; i++) {
    const x = 18 + i * 40;
    if (id === 'mines') { if (i % 2) timber(p, pal, x, G, 26, 34, { broken: i % 3 === 0, lit: i % 4 === 1, k: 0.55 }); else chain(p, x, 0, 20 + (i % 3) * 6, shade(c, -0.3)); }
    else if (id === 'treasury' && i % 2) hoard(p, pal, x, G, 38, 14, i, (a, b, q) => p.px(a, b, lerpColor(q, c, 0.4)));
    else if (id === 'throne' && i % 3 === 1) stoneKing(p, x, G, 50, k, i % 2 === 0);
    else if (id === 'feast' && i % 2) table(p, pal, x, G, 36, 0.8, i);
    else pillar(p, x, i % 5 === 3 ? G - 26 : -8, G, 4, k, { broken: i % 5 === 3, bands: 20 });
  }
}

/** Пол, сходящийся к горизонту; посередине дорога: рельсы, ковер или плиты с бронзой. */
export function depthFloor(p: Pix, pal: EnvPalette, id: DepthId, r: () => number, horizon: number, bottom: number, top: number): void {
  const c0 = pal.stoneDark, rail = id === 'mines';
  for (let y = 0; y < p.h; y++) {
    const s = Math.max(0, (y + top - horizon) / (bottom - horizon)), z = 1 / Math.max(0.02, s), row = Math.floor(z * 3.2), fz = z * 3.2 - row;
    for (let x = 0; x < TW; x++) {
      const wx = (x + 0.5 - 320) / Math.max(0.02, s), ax = Math.abs(wx), wide = rail ? 90 : 128, road = ax < wide, edge = !rail && Math.abs(ax - wide) < 9;
      const cell = road ? 64 : 92, off = (row & 1) * cell * 0.5, cx = Math.floor((wx + off) / cell), fx = (wx + off) / cell - cx, k = hash(cx, row);
      let c = road ? lerpColor(pal.path, pal.pathDark, 0.25) : c0;
      const seam = Math.min(0.12, 0.02 + 0.02 / Math.max(0.05, s));
      if (rail) {
        c = shade(c, hash(Math.floor(wx / 6), Math.floor(z * 26)) * 0.22 - 0.16);
        if (road && Math.floor(z * 9) % 2 === 0) c = lerpColor(0x5a4030, c0, 0.25);
        if (Math.abs(ax - 58) < 5) c = Math.abs(ax - 58) < 2 ? 0xb0b4c0 : 0x4e505c;
      } else if (id === 'feast' && road) { c = lerpColor(0x7a2830, c0, 0.25); if (ax < 44 && Math.floor(z * 7 + ax / 22) % 3 === 0) c = shade(c, 0.16); }
      else { c = shade(c, (k - 0.55) * 0.18); if (s > 0.1 && (fz < seam * 1.4 || fx < seam)) c = shade(c, -0.35); else if (s > 0.25 && fz > 1 - seam * 1.4) c = shade(c, 0.14); }
      if (edge) c = Math.floor(z * 14) % 3 === 0 ? shade(BRONZE, -0.5) : lerpColor(BRONZE, c0, id === 'feast' ? 0.25 : 0.5);
      if (s < 0.45) c = lerpColor(c, lerpColor(pal.haze, pal.skyBottom, 0.4), Math.min(0.8, (0.45 - s) * 1.7));
      p.px(x, y, c);
    }
  }
  const hotK = id === 'forges' ? 0.5 : id === 'throne' ? 0.75 : 0;
  for (let i = 0; i < 40; i++) {
    const y = Math.floor(8 + r() * (p.h - 10)), s = (y + top - horizon) / (bottom - horizon); let x = r() * TW, yy = y; const hot = r() < hotK;
    for (let k = 0; k < 4 + s * (id === 'throne' ? 34 : 16); k++) { p.px(x, yy, hot ? (id === 'throne' ? (k % 3 ? 0x8a8f9a : 0xe4f2ff) : k % 3 ? 0xa83a16 : EMBER) : shade(c0, -0.5)); x += 1; if (r() < 0.35) yy += r() < 0.5 ? 1 : -1; }
  }
  for (let i = 0; i < (id === 'treasury' ? 170 : 60); i++) { const y = Math.floor(6 + r() * (p.h - 8)), s = (y + top - horizon) / (bottom - horizon), x = Math.floor(r() * TW), gold = id === 'treasury'; if (!gold && Math.abs((x - 320) / Math.max(0.05, s)) < 140) continue; const w = Math.max(1, Math.round(1 + s * (gold ? 3 : 5) * r())); p.rect(x, y, w, Math.max(1, Math.round(w * 0.6)), gold ? 0xb0802a : shade(c0, 0.12)); p.rect(x, y, w, 1, gold ? 0xf0cc70 : shade(c0, 0.35)); }
}

/** Помост вместо холма: на нем крупный объект места. */
export function depthDais(p: Pix, pal: EnvPalette, cx: number, top: number, G: number): void {
  const c = lerpColor(pal.stoneDark, pal.haze, 0.35), n = 6, h = Math.ceil((G + 3 - top) / n);
  for (let k = 0; k < n; k++) { const hw = 150 + k * 9, y = top + k * h; p.rect(cx - hw, y, hw * 2, h, k % 2 ? c : shade(c, -0.08)); p.rect(cx - hw, y, hw * 2, 1, shade(c, 0.22)); p.rect(cx - hw, y + h - 1, hw * 2, 1, shade(c, -0.35)); }
}

/** Обстановка по сторонам поля боя; возвращает огни. */
export function depthProps(p: Pix, pal: EnvPalette, id: DepthId, r: () => number, horizon: number, bottom: number): number[][] {
  const at = (y: number): number => (y - horizon) / (bottom - horizon);
  const col = (y: number): number => { const s = at(y); return lerpColor(pal.stoneDark, lerpColor(pal.haze, pal.skyBottom, 0.4), Math.max(0, Math.min(0.75, (0.5 - s) * 1.5))); };
  const lights: number[][] = [[178, 160], [471, 158]];
  if (id === 'mines') {
    for (const z of [158, 176, 202]) { const s = at(z), dx = 40 + 300 * s, h = 60 + 150 * s; for (const d of [-1, 1]) if (d < 0 || z < 200) timber(p, pal, 320 + d * (dx + 40), z, 50, 60, { s: h / 60, broken: z === 176 && d > 0, lit: z !== 176, k: 0.2 + (0.5 - s) * 0.6 }); }
    cart(p, pal, 236, 176, 1); pick(p, pal, 192, 212, 1.5); stoneDwarf(p, pal, 602, 206, 1.8, 'pick', true); stoneDwarf(p, pal, 44, 214, 2, 'pick');
  } else {
    for (const [z, br] of [[156, false], [164, true], [178, false], [202, false]] as const) {
      const s = at(z), dx = 30 + 300 * s, hw = Math.max(2, Math.round(3 + 13 * s)), brk = br && id !== 'treasury';
      pillar(p, 320 - dx - 40, brk ? z - 30 - 60 * s : -10, z, hw, col(z), { broken: brk, bands: Math.round(20 + 60 * s) });
      if (z < 200) pillar(p, 320 + dx + 40, id === 'throne' && z === 178 ? z - 70 : -10, z, hw, col(z), { broken: id === 'throne' && z === 178, bands: Math.round(20 + 60 * s) });
    }
    if (id === 'forges') { anvil(p, pal, 232, 188, 1.4); anvil(p, pal, 62, 214, 1.8); stoneDwarf(p, pal, 42, 214, 2, 'forge'); stoneDwarf(p, pal, 602, 208, 1.8, 'forge', true); for (const x of [150, 480]) chain(p, x, 0, 70, 0x4e4a54); }
    if (id === 'feast') { table(p, pal, 214, 186, 66, 1.3, 4); stoneDwarf(p, pal, 30, 194, 1.8, 'feast'); stoneDwarf(p, pal, 78, 194, 1.8, 'feast', true); table(p, pal, 42, 212, 64, 1.9, 6); stoneDwarf(p, pal, 604, 194, 1.7, 'feast', true); table(p, pal, 632, 210, 40, 1.8, 9); bench(p, pal, 238, 206, 30, 1.6, true); chandelier(p, pal, 180, 46, 24, 0); chandelier(p, pal, 452, 40, 20, 0); }
    if (id === 'treasury') { hoard(p, pal, 30, 216, 130, 50, 5); hoard(p, pal, 628, 212, 110, 44, 6); hoard(p, pal, 222, 178, 70, 16, 2); stoneDwarf(p, pal, 604, 214, 1.9, 'door', true); stoneDwarf(p, pal, 44, 214, 1.9, 'pick'); chest(p, pal, 206, 212, 1.7); bones(p, pal, 262, 202, 1.3, { lying: true }); }
    if (id === 'throne') { for (const [x, y, l, a, w] of [[214, 190, 70, 0.3, 4], [46, 216, 110, 0.3, 7], [620, 214, 120, -0.3, 8], [446, 186, 60, 0.4, 4]] as const) root(p, x, y, l, a, w, x % 13); bones(p, pal, 250, 206, 1.5); for (const [x, y, s, f, j] of [[14, 192, 1.4, 0, 'fiddle'], [58, 212, 1.9, 0, 'court'], [612, 212, 1.9, 1, 'count']] as const) stoneDwarf(p, pal, x, y, s, j, !!f); }
  }
  if (id === 'mines' || id === 'forges' || id === 'throne') rubble(p, 40, 214, 7, col(214), r);
  rubble(p, 196, 172, 4, col(172), r);
  brazier(p, pal, 178, 214, 2, id !== 'throne');
  brazier(p, pal, 470, 196, 1.4, id !== 'throne');
  for (let y = bottom - 30; y <= bottom; y++) { const k = (y - bottom + 30) / 30; for (let x = 0; x < TW; x++) if (Pix.bayer(x, y) < k * 0.55) p.px(x, y, 0x020204, 0.35); }
  for (let y = 110; y <= bottom; y++) for (let x = 450; x < 630; x++) { const t = Math.hypot((x - 540) / 90, (y - 186) / 70); if (t < 1 && Pix.bayer(x, y) < (1 - t) * 0.7) p.px(x, y, 0x040408, 0.22); }
  return lights;
}

/** Вид за картинкой места на карточке и в событии: стена, ряд, пол. g - линия земли. */
export function depthVista(p: Pix, pal: EnvPalette, id: DepthId, g: number, seed: number): void {
  depthWall(p, pal, id, g, seed * 53);
  if (cave(id)) return caveVista(p, pal, id, g);
  const c = lerpColor(pal.mountainShadow, pal.haze, 0.35);
  if (id !== 'mines') for (let i = 0; i < 4; i++) { const br = (i + seed) % 3 === 0; pillar(p, ((i + 0.5) * p.w) / 4 + (hash(i, seed) - 0.5) * 12, br ? g * 0.5 : -8, g, 4, c, { broken: br, bands: 24 }); }
  if (id === 'treasury') hoard(p, pal, p.w * 0.2, g, p.w * 0.3, 14, seed);
  blocks(p, 0, g, p.w, p.h - g, pal.stoneDark, 18, 6);
  p.rect(0, g, p.w, 1, shade(pal.stoneDark, 0.4));
}
