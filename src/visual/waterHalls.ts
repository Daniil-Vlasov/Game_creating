import { type EnvPalette, lerpColor, shade } from './palette';
import { Pix } from './pixelArt';
import { BRONZE, blocks, brazier, chain, hash, pillar, stoneKing, wrap } from './depthScenery';
import { bones, lamp, pick, stoneDwarf } from './hallProps';
import type { Mark, Spot } from './hallScenery';

/**
 * Два места подземелья, у которых своя локация (v0.13.36, владелец): подземное озеро между трапезной и сокровищницей
 * и провал с цепным мостом. Слои те же, что у залов (hallScenery.ts), но зала тут нет: природная пещера.
 */
export type CaveId = 'lake' | 'chasm';
const TW = 640;
const GLOWS = [0x2a88b8, 0x4cc0e8, 0xa8f4ff] as const;

/** Светящиеся грибы кустиком: низ в (x, y). */
function shrooms(p: Pix, x: number, y: number, s: number, seed: number, tile = false): void {
  const X = (a: number): number => (tile ? wrap(a) : Math.round(a));
  for (let i = 0; i < 4; i++) {
    const dx = (i - 1.5) * 5 * s + hash(i, seed) * 2, h = (5 + hash(seed, i) * 7) * s, w = (2 + hash(i + 3, seed) * 2) * s;
    for (let k = 0; k < h; k++) p.px(X(x + dx), y - k, lerpColor(0x7ab8c0, 0x2a4a58, k / h * 0.5 + 0.2));
    for (let a = -w; a <= w; a++) { const t = Math.round(Math.sqrt(Math.max(0, 1 - (a / w) ** 2)) * w * 0.7); for (let k = 0; k <= t; k++) p.px(X(x + dx + a), y - h - k, k === t ? GLOWS[2] : a < 0 ? GLOWS[1] : GLOWS[0]); }
  }
}
/** Сталактит (dir 1) или сталагмит (dir -1) с бликом слева. */
function spike(p: Pix, x: number, y: number, h: number, w: number, c: number, dir: 1 | -1, tile = false): void {
  for (let k = 0; k < h; k++) {
    const q = w * (1 - k / h) ** 1.25 + 0.6 + Math.sin(k * 0.5 + x) * 0.5;
    for (let a = -q; a <= q; a++) p.px(tile ? wrap(x + a) : x + a, y + dir * k, a < -q * 0.4 ? shade(c, 0.24) : a > q * 0.45 ? shade(c, -0.32) : c);
  }
}

/** Дальняя стена пещеры. ox - сдвиг мира, чтобы края экрана продолжались без шва. */
export function caveWall(p: Pix, pal: EnvPalette, id: CaveId, G: number, ox: number): void {
  const base = lerpColor(pal.skyMid, pal.mountainShadow, 0.6);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const wx = x + ox, u = y / G, n = Math.sin(wx * 0.035 + Math.sin(y * 0.045) * 2.2) + Math.sin(wx * 0.011 + y * 0.028) + Math.sin(wx * 0.09 + y * 0.06) * 0.35;
    let c = n > 0.95 ? shade(base, 0.12) : n < -0.95 ? shade(base, -0.18) : Math.abs(n) < 0.05 ? shade(base, -0.28) : base;
    if (id === 'lake') {
      // над водой стена светлее: ее подсвечивает озеро
      const k = Math.max(0, (u - 0.45) / 0.5) * (0.8 + 0.2 * Math.sin(wx * 0.05 + Math.sin(y * 0.3)));
      if (Pix.bayer(x, y) < k * 0.75) c = lerpColor(c, 0x2a6a8a, 0.55);
      c = lerpColor(c, pal.skyTop, Math.max(0, 1 - u / 0.5) * 0.85);
    } else {
      // провал: стена уходит вниз, и чем ниже, тем плотнее голубая мгла
      const k = Math.max(0, (u - 0.35) / 0.7);
      c = lerpColor(lerpColor(c, pal.skyTop, Math.max(0, 1 - u / 0.4) * 0.8), Pix.bayer(x, y) < 0.5 ? 0x24384c : 0x1e3042, Math.min(0.9, k));
    }
    p.px(x, y, c);
  }
  // каменные сосульки под сводом, ближние крупнее; на концах редкая капля
  for (let i = Math.floor((ox - 60) / 23); i < (ox + p.w + 60) / 23; i++) {
    const x = i * 23 + hash(i, 1) * 16 - ox, big = hash(i, 2) > 0.72, h = big ? 74 + hash(i, 3) * 60 : 18 + hash(i, 3) * 34;
    spike(p, x, 0, h, big ? 11 : 5, lerpColor(pal.mountainShadow, pal.skyTop, big ? 0.15 : 0.5), 1);
    if (big && id === 'lake') p.px(x, h + 1, GLOWS[2]);
  }
  if (id === 'lake') for (let i = Math.floor(ox / 9); i < (ox + p.w) / 9; i++) { const y = G * (0.3 + hash(i, 5) * 0.5), x = i * 9 + hash(i, 6) * 8 - ox; if (hash(i, 7) > 0.45) { p.px(x, y, GLOWS[hash(i, 8) > 0.7 ? 2 : 1]); if (hash(i, 9) > 0.6) p.px(x + 1, y, GLOWS[0]); } }
}

/** Дальний ряд: у озера - затопленная колоннада, у провала - столбы и обрубок старого моста. */
export function caveFar(p: Pix, pal: EnvPalette, id: CaveId): void {
  const H = p.h, c = lerpColor(pal.mountainShadow, pal.haze, id === 'lake' ? 0.3 : 0.45);
  if (id === 'lake') {
    for (let i = 0; i < 8; i++) { const x = i * 80 + 30, br = [2, 5, 6].includes(i); pillar(p, x, br ? H - 34 - (i % 3) * 14 : -20, H, 7, c, { broken: br, tile: true, bands: 34 }); }
    for (let x = 0; x < TW; x++) if (hash(Math.floor(x / 80), 4) > 0.3) { p.rect(x, 12, 1, 7, shade(c, -0.08)); p.px(x, 12, shade(c, 0.25)); p.px(x, 19, shade(c, -0.4)); }
    for (let i = 0; i < 14; i++) shrooms(p, i * 46 + hash(i, 2) * 20, H - 2, 0.7, i, true);
    return;
  }
  for (let i = 0; i < 7; i++) {
    const x = i * 92 + 36, w = 13 + hash(i, 1) * 14, top = 18 + hash(i, 2) * 60;
    for (let y = top; y < H; y++) { const q = w * (0.75 + 0.25 * Math.sin(y * 0.06 + i)) + (y - top) * 0.06; for (let a = -q; a <= q; a++) { const t = (y - top) / (H - top), k = a < -q * 0.4 ? 0.2 : a > q * 0.5 ? -0.25 : (Math.floor(y / 9) + Math.floor(a / 7)) % 4 === 0 ? -0.08 : 0; p.px(wrap(x + a), y, lerpColor(shade(c, k), 0x24384c, t * 0.85)); } }
  }
  // мост гномов, который не дотянулся: две опоры и оборванный пролет
  for (let x = 250; x < 420; x++) { if (x > 318 && x < 366) continue; const y = 40 + Math.round(Math.sin(x * 0.4) * 0.6); p.rect(x, y, 1, 9, shade(c, 0.12)); p.px(x, y, shade(c, 0.4)); if (x % 12 < 2) p.rect(x, y - 6, 1, 6, shade(c, 0.05)); }
}

/** Средний план: гладь озера или край дальней стены в мгле. */
export function caveMid(p: Pix, pal: EnvPalette, id: CaveId, r: () => number): void {
  const H = p.h;
  if (id === 'lake') {
    const top = H - 52;
    for (let y = top; y < H; y++) for (let x = 0; x < TW; x++) {
      const t = (y - top) / 52, wave = Math.sin(x * 0.0982 * 2 + y * 1.7 + Math.sin(x * 0.0393) * 2) + Math.sin(x * 0.0589 - y * 0.9);
      let c = lerpColor(0x1c5a80, 0x0f3450, t);
      if (Math.abs(x - 320) < 210 - t * 60 && Pix.bayer(x, y) < 0.55 - Math.abs(x - 320) / 420) c = lerpColor(c, 0x4cc0e8, 0.55);
      if (wave > 1.35) c = lerpColor(c, 0xa8f4ff, 0.5 - t * 0.2); else if (wave < -1.4) c = shade(c, -0.22);
      if (y === top) c = 0x8fe6ff;
      p.px(x, y, c);
    }
    for (let i = 0; i < 70; i++) { const x = r() * TW, y = top + 2 + r() * 46, w = 3 + r() * 11; for (let k = 0; k < w; k++) p.px(wrap(x + k), y, 0xc8f8ff, 0.7); }
    // верхушки камней над водой, вокруг круги
    for (const [x, w] of [[74, 12], [206, 8], [468, 14], [590, 9]] as const) { for (let a = -w; a <= w; a++) { const h = Math.round(Math.sqrt(1 - (a / w) ** 2) * w * 0.6); for (let k = 0; k < h; k++) p.px(x + a, H - 26 - k, a < -w * 0.3 ? shade(pal.stoneDark, 0.25) : pal.stoneDark); } p.rect(x - w - 4, H - 25, w * 2 + 8, 1, 0x8fe6ff); }
    return;
  }
  // мгла над провалом, из нее торчат острые верхушки
  for (let i = 0; i < 13; i++) { const x = i * 50 + r() * 26, h = 26 + r() * 40; spike(p, x, H, h, 9 + r() * 6, lerpColor(pal.hill, 0x24384c, 0.55), -1, true); }
  for (let y = H - 58; y < H; y++) for (let x = 0; x < TW; x++) { const k = (y - H + 58) / 58, n = Math.sin(x * 0.0393 + y * 0.12) + Math.sin(x * 0.0196 - y * 0.05); if (Pix.bayer(x, y) < k * 0.95 + n * 0.1) p.px(x, y, lerpColor(0x2a4256, 0x3a566c, k)); }
}

/** Крупный объект: король по грудь в воде; у провала - устои и цепи старой переправы. */
export function caveLandmark(p: Pix, pal: EnvPalette, id: CaveId, ox: number, B: number): Mark[] {
  if (id === 'lake') {
    const c = lerpColor(pal.stone, 0x3a7a94, 0.3), w = B - 16;
    stoneKing(p, ox, B + 40, 128, c, false);
    // вода закрывает статую по грудь: отражение и рябь поверх
    for (let y = w; y <= B + 2; y++) for (let x = -66; x <= 66; x++) {
      const e = 66 - (y - w) * 1.6; if (Math.abs(x) > e) { if (p.filled(ox + x, y)) p.px(ox + x, y, lerpColor(0x1c5a80, 0x0f3450, (y - w) / 18)); continue; }
      const n = Math.sin(x * 0.3 + y * 1.6); p.px(ox + x, y, y === w && Math.abs(x) < 42 ? 0xc8f8ff : Math.abs(x) < 26 - (y - w) && n > -0.5 ? lerpColor(c, 0x1c6a90, 0.6) : n > 0.8 ? 0x6ad0ee : lerpColor(0x1c5a80, 0x0f3450, (y - w) / 18));
    }
    // рука с кубком над водой, водоросли на короне
    for (let i = 0; i < 9; i++) { const x = ox - 22 + i * 5; for (let k = 0; k < 4 + (i * 5) % 9; k++) p.px(x + (k & 1), B - 80 + k + Math.abs(i - 4), 0x3a8a7a); }
    return [];
  }
  const c = lerpColor(pal.stone, pal.stoneDark, 0.25);
  for (const s of [-1, 1]) {
    const x = ox + s * 96;
    blocks(p, x - 17, B - 92, 34, 95, c, 12, 8); p.rect(x - 21, B - 98, 42, 7, shade(c, 0.15)); p.rect(x - 21, B - 98, 42, 1, shade(c, 0.4)); p.rect(x - 21, B - 91, 42, 1, shade(c, -0.4));
    p.rect(x - 10, B - 80, 20, 2, lerpColor(BRONZE, c, 0.2)); p.rect(x - 10, B - 30, 20, 2, lerpColor(BRONZE, c, 0.2));
    // лик предка на устое
    p.rect(x - 7, B - 68, 14, 24, shade(c, 0.12)); p.rect(x - 7, B - 68, 14, 4, shade(c, 0.3)); p.rect(x - 5, B - 60, 4, 2, 0x0c0e14); p.rect(x + 2, B - 60, 4, 2, 0x0c0e14); p.rect(x - 1, B - 59, 2, 6, shade(c, 0.3)); for (let k = 0; k < 12; k++) p.rect(x - 7 + k * 0.4, B - 52 + k, 14 - k * 0.8, 1, k % 3 ? shade(c, 0.2) : shade(c, -0.15));
    for (let k = 0; k < 96; k++) { const t = k / 96, y = B - 88 + Math.sin(t * Math.PI) * 30 * (s < 0 ? 1 : 0.8) + (s > 0 && k > 40 ? (k - 40) * 1.4 : 0); if (y < B) p.px(x - s * (17 + k), y, k % 3 ? 0x5a6070 : 0x8a92a4); if (k % 3 && y < B) p.px(x - s * (17 + k), y + 1, 0x343a48); }
  }
  return [];
}

/** Ближний план. */
export function caveNear(p: Pix, pal: EnvPalette, id: CaveId, spots: Spot[]): number[] {
  const base = p.h - 1, c = lerpColor(pal.stoneDark, pal.stone, 0.2), lamps: number[] = [];
  const fire = (x: number): void => { brazier(p, pal, x, base); lamps.push(x); spots.push(['lantern', x, 34]); };
  if (id === 'lake') {
    for (const [x, h, w] of [[18, 70, 12], [42, 36, 8], [196, 28, 9], [330, 44, 10], [352, 24, 7], [548, 78, 13], [576, 40, 9], [622, 30, 8]] as const) spike(p, x, base, h, w, c, -1, true);
    for (const [x, n] of [[66, 1], [172, 2], [312, 3], [376, 4], [520, 5], [602, 6]] as const) { shrooms(p, x, base, 1.7, n, true); spots.push(['shroom', x, 22]); }
    fire(120); fire(452);
    stoneDwarf(p, pal, 252, base, 1.35, 'healer'); spots.push(['dwarf', 252, 46]);
    bones(p, pal, 414, base, 1.1, { lying: true }); // почти целиком под водой: строку о них не показываем
    return lamps;
  }
  for (const [x, h, w] of [[30, 40, 11], [206, 26, 9], [418, 52, 12], [448, 28, 8], [610, 34, 9]] as const) spike(p, x, base, h, w, c, -1, true);
  fire(96); fire(372); fire(560);
  stoneDwarf(p, pal, 150, base, 1.35, 'pick'); stoneDwarf(p, pal, 304, base, 1.35, 'door', true); spots.push(['dwarf', 150, 46], ['dwarf', 304, 46]);
  for (const x of [250, 500]) { p.rect(x - 4, base - 58, 9, 59, c); p.rect(x - 4, base - 58, 2, 59, shade(c, 0.28)); p.rect(x + 3, base - 58, 2, 59, shade(c, -0.35)); p.rect(x - 7, base - 62, 15, 5, shade(c, 0.12)); for (let k = 0; k < 40; k++) p.px(x + 8 + k * 0.6, base - 52 + k * k * 0.032, k % 3 ? 0x7a8090 : 0x4a5060); chain(p, x - 9, base - 56, base - 8, 0x6a7080); }
  pick(p, pal, 466, base); lamp(p, pal, 500, base - 50, false); bones(p, pal, 216, base, 1.1); spots.push(['bones', 216, 30]);
  return lamps;
}

/** Берег или кромка обрыва и тропа. */
export function caveGround(p: Pix, pal: EnvPalette, id: CaveId, r: () => number, pathTop: number, pathH: number): void {
  const H = p.h, c = lerpColor(pal.stoneDark, pal.stone, 0.2);
  for (let y = 0; y < H; y++) for (let x = 0; x < TW; x++) {
    const n = Math.sin(x * 0.0982 + y * 0.5) + Math.sin(y * 0.8 + x * 0.0393) + hash(x >> 1, y >> 1) * 0.8, path = y >= pathTop && y < pathTop + pathH;
    let q = n > 1.6 ? shade(c, 0.14) : n < -0.6 ? shade(c, -0.26) : shade(c, -0.1);
    if (path) { const row = Math.floor((y - pathTop) / 11), k = hash(Math.floor((x + row * 17) / 32), row); q = shade(pal.path, (k - 0.5) * 0.16); if ((y - pathTop) % 11 === 0 || (x + row * 17) % 32 === 0) q = shade(pal.path, -0.4); else if ((y - pathTop) % 11 === 1) q = shade(pal.path, 0.14); }
    if (id === 'lake') {
      const shore = 15 + Math.sin(x * 0.0589) * 3 + Math.sin(x * 0.0982 * 2 + 1) * 1.6;
      if (y < shore) { const w = Math.sin(x * 0.196 + y * 1.4) + Math.sin(x * 0.0589 - y); q = lerpColor(0x1c6a94, 0x3aa8d0, y / 18); if (w > 1.2) q = 0xa8f4ff; else if (w < -1.3) q = 0x155070; if (shore - y < 1.6) q = 0xd8fcff; } else if (y < shore + 4) q = shade(c, -0.34);
    } else {
      const edge = 5 + Math.sin(x * 0.0589 + 1) * 3 + (hash(x >> 3, 2) > 0.6 ? 2 : 0);
      if (y < edge) q = Pix.bayer(x, y) < 0.5 ? 0x24384c : 0x1e3042; else if (y < edge + 2) q = shade(c, 0.42); else if (y < edge + 3) q = shade(c, 0.1);
    }
    p.px(x, y, q);
  }
  for (let i = 0; i < 44; i++) { const x = Math.floor(r() * TW), y = 22 + Math.floor(r() * (H - 26)); if (y > pathTop && y < pathTop + pathH) continue; p.rect(x, y, 2 + Math.floor(r() * 4), 2, shade(c, 0.12)); p.px(x, y, shade(c, 0.45)); }
  if (id === 'lake') for (let i = 0; i < 12; i++) { const x = r() * TW, y = pathTop + 4 + r() * (pathH - 8), w = 8 + r() * 16; for (let a = -w; a <= w; a++) { p.px(wrap(x + a), y, 0x4aa0c0, 0.55); if (Math.abs(a) < w * 0.6) p.px(wrap(x + a), y + 1, 0x8fe0f4, 0.45); } }
}

/** Вид за картинкой места: пещера без колонн. */
export function caveVista(p: Pix, pal: EnvPalette, id: CaveId, g: number): void {
  for (let y = g; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, shade(pal.stoneDark, hash(x >> 1, y >> 1) * 0.3 - 0.2));
  if (id === 'lake') for (let y = Math.round(g * 0.78); y < g; y++) for (let x = 0; x < p.w; x++) p.px(x, y, (x * 3 + y * 7) % 13 === 0 ? 0xa8f4ff : lerpColor(0x4cc0e8, 0x1c5a80, (y - g * 0.78) / (g * 0.22)));
}
