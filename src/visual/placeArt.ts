import { DEEP_PLACES } from './deepPlaces';
import { Raster, ramp, type Ramp } from './spriteKit';

/**
 * Картинки мест тропы (v0.11): таверны, события, костёр, указатель развилки. Одна и та же картинка стоит на тропе,
 * на карточке развилки и на экране события. Растр 72×54, земля — нижняя строка; fx — что в сценке живёт
 * (дым, огонь, искры, вороны, туман, рябь): координаты в пикселях растра.
 */

export type PlaceFx =
  | { k: 'glow'; x: number; y: number; r: number; c: number }
  | { k: 'smoke'; x: number; y: number }
  | { k: 'sparks'; x: number; y: number; c: number }
  | { k: 'crows'; x: number; y: number; r: number }
  | { k: 'mist'; y: number }
  | { k: 'ripple'; x: number; y: number; w: number };

export interface PlaceArt { id: string; raster: Raster; fx: PlaceFx[] }

export const PLACE_W = 72;
export const PLACE_H = 54;
const B = PLACE_H - 1;

const P = (c: number): Ramp => ramp(c);
const WOOD = P(0x7a5232), DARKWOOD = P(0x4a3022), STONE = P(0x8a8690), MOSS = P(0x5a7a3a), GRASS = P(0x4a7038), BONE = P(0xe0d4b8), IRON = P(0x6a707c), GOLD = P(0xd8a830);
const LIT = [0xffa030, 0xffd060, 0xfff2b0] as const;

/** Клочок земли под местом: трава и камешки. */
function ground(r: Raster, x0: number, x1: number, tone: Ramp = GRASS): void {
  for (let x = x0; x <= x1; x++) {
    const edge = Math.min(x - x0, x1 - x);
    const h = edge < 3 ? 1 : 2 + ((x * 7) % 5 === 0 ? 1 : 0);
    for (let k = 0; k < h; k++) r.set(x, B - k, tone[k === h - 1 ? 3 : k ? 2 : 1]);
    if ((x * 13) % 11 === 0) r.set(x, B - h, tone[2]);
  }
}

/** Бревенчатая или каменная стена. */
function wall(r: Raster, x: number, y: number, w: number, h: number, t: Ramp, kind: 'logs' | 'stone'): void {
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    const side = xx > x + w * 0.72 ? 1 : 0;
    let k: number;
    if (kind === 'logs') { const m = (yy - y) % 4; k = m === 0 ? 3 : m === 3 ? 0 : 2; if ((xx * 5 + Math.floor((yy - y) / 4) * 7) % 17 === 0) k = 1; }
    else { const row = Math.floor((yy - y) / 4), off = row % 2 ? 3 : 0; k = (yy - y) % 4 === 3 || (xx + off) % 7 === 0 ? 1 : (xx + row) % 5 === 0 ? 3 : 2; }
    r.set(xx, yy, t[Math.max(0, k - side)]);
  }
}

/** Двускатная крыша черепицей: от (x, y) шириной w, высотой h. */
function roof(r: Raster, x: number, y: number, w: number, h: number, t: Ramp): void {
  for (let k = 0; k < h; k++) {
    const inset = Math.round(((h - 1 - k) / h) * (w * 0.3));
    for (let xx = x + inset; xx < x + w - inset; xx++) {
      const tile = (xx + (Math.floor(k / 3) % 2) * 2) % 5;
      let c = k % 3 === 2 ? 0 : tile === 0 ? 1 : 2;
      if (k % 3 === 0 && tile === 2) c = 3;
      if (xx > x + w * 0.72) c = Math.max(0, c - 1);
      r.set(xx, y + k, t[c]);
    }
  }
}

function window2(r: Raster, x: number, y: number, w = 6, h = 6, frame: Ramp = DARKWOOD): void {
  r.rect(x - 1, y - 1, w + 2, h + 2, frame[1]);
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) r.set(x + xx, y + yy, LIT[yy < 2 ? 1 : xx > 0 && xx < w - 1 && yy < h - 1 ? 2 : 1]);
  const cx = x + Math.floor(w / 2);
  for (let yy = 0; yy < h; yy++) r.set(cx, y + yy, frame[1]);
  r.line(x, y + Math.floor(h / 2), x + w - 1, y + Math.floor(h / 2), frame[1]);
  r.rect(x - 1, y + h, w + 2, 1, frame[3]);
}

function door(r: Raster, x: number, y: number, w: number, h: number, t: Ramp = DARKWOOD): void {
  r.rect(x - 1, y - 1, w + 2, h + 1, t[0]);
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) r.set(x + xx, y + yy, t[xx % 3 === 2 ? 1 : 3]);
  r.set(x + w - 2, y + Math.floor(h / 2), GOLD[3]);
}

function chimney(r: Raster, x: number, y: number, h: number): void {
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < 5; xx++) r.set(x + xx, y + yy, STONE[yy === 0 ? 3 : (yy + xx) % 3 === 0 ? 1 : 2]);
  r.rect(x - 1, y, 7, 1, STONE[3]);
}

/** Висячий фонарь. */
function lamp(r: Raster, x: number, y: number): void {
  r.set(x + 1, y - 1, IRON[1]); r.rect(x, y, 3, 1, IRON[0]);
  r.rect(x, y + 1, 3, 3, LIT[1]); r.set(x + 1, y + 2, 0xffffff); r.rect(x, y + 4, 3, 1, IRON[0]);
}

function flame(r: Raster, x: number, y: number, h: number): void {
  const w = Math.ceil(h * 0.7);
  r.poly([[x - w / 2, y], [x - w / 2 - 0.5, y - h * 0.4], [x - w * 0.12, y - h * 0.72], [x + 0.5, y - h], [x + w * 0.32, y - h * 0.55], [x + w / 2 + 0.5, y - h * 0.35], [x + w / 2, y]], 0xe0501c);
  r.poly([[x - w * 0.34, y], [x - w * 0.3, y - h * 0.35], [x, y - h * 0.72], [x + w * 0.3, y - h * 0.3], [x + w * 0.34, y]], LIT[0]);
  r.poly([[x - w * 0.18, y], [x, y - h * 0.45], [x + w * 0.2, y]], LIT[2]);
}

function tree(r: Raster, x: number, y: number, h: number, dead = false): void {
  const bark = P(dead ? 0x4a4048 : 0x5a4028);
  r.poly([[x - 1.6, y], [x - 0.8, y - h], [x + 0.8, y - h], [x + 1.8, y]], bark);
  for (const [k, d, l] of [[0.5, -1, 7], [0.65, 1, 8], [0.82, -1, 6], [0.92, 1, 5]] as const) {
    const y0 = y - h * k;
    r.line(x, y0, x + d * l, y0 - l * 0.7, bark[2]);
    r.line(x + d * l * 0.6, y0 - l * 0.42, x + d * l * 0.7, y0 - l * 1.1, bark[1]);
  }
  if (!dead) for (const [dx, dy, a] of [[-5, -h, 6], [5, -h + 1, 6.5], [0, -h - 5, 7]] as const) r.ellipse(x + dx, y + dy, a, a * 0.75, MOSS);
}

/** Сидячая фигура в плаще. */
function sitter(r: Raster, x: number, y: number, cloak: Ramp, face: number, beard?: number): void {
  r.poly([[x - 5, y], [x - 4, y - 8], [x, y - 11], [x + 4, y - 8], [x + 6, y]], cloak, { round: 0.9 });
  r.ellipse(x, y - 12, 3.4, 3.4, cloak);
  r.ellipse(x + 1, y - 11.5, 2, 2.2, face);
  r.set(x + 2, y - 12, 0x201018);
  if (beard !== undefined) { r.rect(x, y - 10, 3, 3, beard); r.set(x + 1, y - 7, beard); }
}

/** Бард с лютней на камне, рядом шапка с двумя монетами; (x, y) - где сидит. */
function bardMan(r: Raster, x: number, y: number): void {
  r.ellipse(x + 1, y + 2, 9, 4, STONE); r.rect(x - 7, y + 1, 16, 1, STONE[4]); r.rect(x + 1, y - 1, 3, 6, WOOD[1]); r.rect(x + 6, y, 3, 5, WOOD[0]);
  sitter(r, x, y + 1, P(0x9a3a4a), 0xd8a882);
  r.ellipse(x, y - 13, 5, 1.4, P(0x3a6a4a)); r.ellipse(x, y - 14, 3, 1.8, P(0x3a6a4a)); r.line(x + 2, y - 15, x + 7, y - 19, 0xf0e0c0); r.set(x + 7, y - 20, 0xe05040);
  r.ellipse(x + 3, y - 3, 4, 3.4, P(0xb87a3a)); r.ellipse(x + 3, y - 3, 1.2, 1.2, 0x2a1408); r.line(x + 6, y - 5, x + 13, y - 10, WOOD[1]); r.line(x + 4, y - 3, x + 12, y - 9, 0xf0e8c8);
  r.set(x - 1, y - 4, 0xd8a882); r.set(x + 9, y - 7, 0xd8a882);
  r.ellipse(x - 9, y + 4, 4, 1.6, P(0x4a3c5a)); r.set(x - 10, y + 3, 0xd08040); r.set(x - 8, y + 3, 0xd08040);
}

function crow(r: Raster, x: number, y: number, d = 1): void {
  r.ellipse(x, y, 2.4, 1.6, 0x1c1826); r.set(x + 2 * d, y - 2, 0x1c1826); r.set(x + 3 * d, y - 2, 0xb08a3a); r.set(x + 2 * d, y - 3, 0x1c1826);
  r.set(x - 3 * d, y + 1, 0x1c1826); r.set(x + 2 * d, y - 2, 0xd03030);
}

const ART: Record<string, () => { r: Raster; fx: PlaceFx[] }> = {
  /** «Хмельной грифон»: тёплая таверна с вывеской-кружкой. */
  tavern: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    ground(r, 1, 70);
    chimney(r, 48, 5, 12);
    wall(r, 13, 29, 44, 22, WOOD, 'logs');
    r.rect(13, 47, 44, 4, STONE[1]); for (let x = 14; x < 57; x += 5) r.rect(x, 48, 3, 2, STONE[3]);
    roof(r, 8, 11, 54, 19, P(0xa04a34));
    r.poly([[29, 24], [35, 16], [41, 24]], P(0x8a3a2a)); r.rect(31, 24, 9, 6, WOOD[2]); window2(r, 33, 24, 5, 4);
    window2(r, 18, 34, 8, 7); window2(r, 45, 34, 7, 7);
    door(r, 31, 35, 9, 16, P(0x5a3420)); r.rect(29, 51, 13, 1, STONE[4]);
    // вывеска с грифоном-кружкой
    r.rect(57, 31, 8, 1, IRON[1]); r.line(60, 32, 60, 33, IRON[2]); r.line(64, 32, 64, 33, IRON[2]);
    r.rect(58, 34, 9, 8, DARKWOOD[2]); r.rect(59, 35, 5, 5, GOLD[2]); r.rect(59, 35, 5, 1, 0xfff4e0); r.rect(64, 36, 2, 3, GOLD[1]); r.set(60, 37, GOLD[4]);
    // бочки
    for (const [x, y] of [[5, 44], [10, 46]] as const) { r.ellipse(x, y + 3, 4, 5, P(0x8a5a30)); r.line(x - 4, y + 1, x + 3, y + 1, IRON[1]); r.line(x - 4, y + 5, x + 3, y + 5, IRON[1]); }
    lamp(r, 27, 33);
    return { r, fx: [{ k: 'smoke', x: 50, y: 4 }, { k: 'glow', x: 22, y: 38, r: 1, c: 0xffb050 }, { k: 'glow', x: 48, y: 38, r: 0.9, c: 0xffb050 }, { k: 'glow', x: 28, y: 35, r: 0.7, c: 0xffd070 }] };
  },
  /** Подвал Пепельной башни: стена в копоти, люк откинут, из него ступени и холодный свет. */
  cellar: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    const ash = P(0x6a6872), brick = P(0x5c5862), cold = [0x3a5068, 0x6c8cac, 0xb4d0e8] as const;
    ground(r, 1, 70, P(0x56545c));
    wall(r, 6, 14, 60, 38, brick, 'stone');
    for (let x = 6; x < 66; x++) { const top = 14 + Math.round(Math.abs(Math.sin(x * 0.31)) * 5 + (x > 44 ? (x - 44) * 0.8 : 0) + (x < 14 ? (14 - x) : 0)); for (let y = 10; y < top; y++) r.clear(x, y); }
    for (let i = 0; i < 90; i++) { const x = 8 + (i * 37) % 56, y = 16 + (i * 23) % 18; if (r.has(x, y)) r.set(x, y, 0x221e26); }
    // арка входа с клиньями и ступени вниз
    r.ellipse(35, 32, 17, 17, STONE); r.rect(18, 32, 35, 20, STONE[2]); r.rect(18, 32, 2, 20, STONE[3]); r.rect(51, 32, 2, 20, STONE[1]);
    for (let a = 0; a <= 8; a++) { const t = Math.PI * (a / 8); r.line(35 - Math.cos(t) * 13, 32 - Math.sin(t) * 13, 35 - Math.cos(t) * 17, 32 - Math.sin(t) * 17, STONE[0]); }
    // створки закрыты: бронзовые полосы, кольца, знаки
    r.ellipse(35, 32, 13, 13, 0x4c5664); r.rect(22, 32, 27, 20, 0x4c5664); r.ellipse(33, 31, 9, 9, 0x5a6674); r.rect(35, 19, 1, 33, 0x1a1c26);
    for (const y of [27, 37, 47]) r.rect(22, y, 27, 2, 0x9a7434);
    r.rect(34, 20, 1, 32, 0x9a7434); r.rect(36, 20, 1, 32, 0x7a5a28); r.rect(31, 40, 2, 3, 0xe0b050); r.rect(38, 40, 2, 3, 0xe0b050);
    for (const [x, y] of [[26, 31], [30, 23], [40, 23], [44, 31], [25, 41], [45, 41]] as const) { r.rect(x - 1, y, 3, 1, cold[1]); r.rect(x, y - 1, 1, 4, cold[2]); r.set(x + 1, y + 2, cold[1]); }
    r.rect(14, 51, 43, 2, STONE[3]); r.rect(14, 53, 43, 1, STONE[1]);
    // пепел и потухшие угли
    r.ellipse(10, 52, 9, 4, ash); r.ellipse(62, 53, 8, 3, ash); r.set(7, 50, 0xff7030); r.set(12, 51, 0xc04018);
    return { r, fx: [{ k: 'glow', x: 35, y: 32, r: 1, c: 0x6c8cac }, { k: 'smoke', x: 9, y: 48 }, { k: 'sparks', x: 8, y: 50, c: 0xff8040 }] };
  },
  /** «Сухое весло»: корчма на сваях, от крыльца в реку уходит причал, у причала лодка. */
  tavern_ferry: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    const water = P(0x3a6a7e);
    for (let x = 0; x < 72; x++) for (let y = 47; y < 54; y++) r.set(x, y, water[(x * 3 + y * 11) % 13 === 0 ? 4 : y === 47 ? 3 : (x + y) % 7 === 0 ? 1 : 2]);
    chimney(r, 12, 7, 10);
    for (const x of [5, 16, 28, 38]) r.rect(x, 42, 3, 10, DARKWOOD[x > 24 ? 1 : 2]);
    wall(r, 4, 25, 37, 17, P(0x6a6250), 'logs');
    roof(r, 0, 10, 46, 16, P(0x8a7a48));
    for (let x = 2; x < 45; x += 3) r.set(x, 26, P(0x8a7a48)[1]);
    window2(r, 8, 30, 7, 6); door(r, 20, 29, 8, 12);
    for (let i = 0; i < 9; i++) for (let k = 0; k < 7; k++) if ((i + k) % 2 === 0) r.set(31 + i, 29 + k + Math.round(Math.sin(i / 3) * 1.5), 0xc8b890);
    lamp(r, 16, 28);
    // причал: настил на сваях, перила, весло-вывеска и фонарь на конце
    for (const x of [44, 53, 62, 69]) { r.rect(x, 41, 2, 12, WOOD[1]); r.rect(x, 41, 1, 12, WOOD[3]); r.rect(x - 1, 52, 4, 1, water[4]); }
    r.rect(0, 41, 72, 2, WOOD[3]); r.rect(0, 41, 72, 1, WOOD[4]); r.rect(0, 43, 72, 1, WOOD[0]); for (let x = 3; x < 72; x += 5) r.rect(x, 41, 1, 2, WOOD[1]);
    r.rect(69, 28, 2, 13, WOOD[2]); r.rect(69, 28, 1, 13, WOOD[4]); r.rect(64, 28, 6, 1, WOOD[3]); lamp(r, 63, 29);
    r.line(47, 24, 50, 40, WOOD[4]); r.line(48, 24, 51, 40, WOOD[1]); r.ellipse(46.6, 21, 2.2, 4, WOOD); r.rect(45, 19, 4, 1, 0xa03a2a);
    r.rect(55, 38, 5, 3, WOOD[2]); r.rect(55, 38, 5, 1, WOOD[4]); r.rect(56, 36, 4, 2, 0xc8b890);
    // лодка на привязи
    r.poly([[46, 46], [70, 46], [66, 52], [50, 52]], P(0x6a4430)); r.line(46, 46, 70, 46, WOOD[4]); r.line(49, 49, 67, 49, 0x2c1a10); r.rect(55, 46, 8, 1, DARKWOOD[0]); r.line(51, 46, 64, 43, 0xb09a70); r.line(68, 46, 70, 43, 0xb8a888);
    return { r, fx: [{ k: 'smoke', x: 14, y: 6 }, { k: 'glow', x: 11, y: 33, r: 0.9, c: 0xffb050 }, { k: 'glow', x: 17, y: 30, r: 0.7, c: 0xffd070 }, { k: 'glow', x: 64, y: 31, r: 0.9, c: 0xffc060 }, { k: 'ripple', x: 36, y: 51, w: 60 }] };
  },
  /** «Последний фонарь»: узкий трактир на краю курганов, над дверью — большой фонарь. */
  tavern_lantern: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    ground(r, 1, 70, P(0x4a5a48));
    for (const [x, w] of [[2, 14], [58, 13]] as const) r.ellipse(x + w / 2, 53, w / 2, 7, P(0x4a5248));
    chimney(r, 40, 2, 10);
    wall(r, 20, 26, 30, 25, P(0x5a4c58), 'stone');
    wall(r, 22, 17, 26, 10, P(0x5a4030), 'logs');
    roof(r, 16, 4, 38, 14, P(0x4a4468));
    window2(r, 25, 20, 5, 5); window2(r, 40, 20, 5, 5);
    door(r, 29, 35, 9, 16); window2(r, 42, 34, 5, 7);
    // кронштейн и большой фонарь
    r.rect(50, 24, 11, 2, IRON[1]); r.line(50, 30, 56, 26, IRON[1]); r.line(59, 26, 59, 28, IRON[2]);
    r.poly([[55, 31], [59.5, 28], [64, 31]], GOLD); r.rect(55, 31, 9, 1, GOLD[1]);
    r.rect(56, 32, 7, 9, LIT[0]); r.rect(57, 33, 5, 7, LIT[1]); r.rect(58, 34, 3, 5, LIT[2]); r.rect(59, 35, 1, 3, 0xffffff);
    r.rect(55, 32, 1, 9, GOLD[1]); r.rect(63, 32, 1, 9, GOLD[0]); r.rect(55, 41, 9, 1, GOLD[2]);
    tree(r, 9, 50, 26, true);
    return { r, fx: [{ k: 'smoke', x: 42, y: 1 }, { k: 'glow', x: 59, y: 36, r: 1.7, c: 0xffb040 }, { k: 'glow', x: 28, y: 22, r: 0.6, c: 0xffb050 }, { k: 'mist', y: 48 }] };
  },
  /** «Сторожка у погоста»: домик кладбищенского сторожа, лопаты у стены, фонарь над дверью. */
  tavern_crypt: () => {
    const r = new Raster(PLACE_W, PLACE_H), slab = P(0x7a7a80);
    ground(r, 1, 70, P(0x4a5648));
    // плиты погоста за домиком
    for (const [x, h] of [[2, 11], [66, 10]] as const) { r.rect(x, 51 - h, 5, h, slab[2]); r.rect(x + 1, 50 - h, 3, 1, slab[3]); r.rect(x, 51 - h, 1, h, slab[4]); r.rect(x + 4, 51 - h, 1, h, slab[0]); r.set(x + 2, 46, MOSS[3]); }
    chimney(r, 46, 4, 12);
    wall(r, 13, 25, 45, 26, P(0x7a6c5a), 'logs');
    roof(r, 8, 9, 55, 17, P(0x5c5a4c)); for (let x = 12; x < 60; x += 5) if (x % 3) { r.set(x, 24, MOSS[3]); r.set(x + 1, 23, MOSS[2]); }
    door(r, 31, 32, 10, 19); window2(r, 17, 32, 8, 7); window2(r, 48, 32, 6, 6);
    r.rect(29, 50, 14, 2, STONE[3]);
    // лопаты и кирка у стены
    for (const [x, t] of [[44, 30], [48, 33]] as const) { r.line(x + 1, t, x, 46, WOOD[4]); r.line(x + 2, t, x + 1, 46, WOOD[1]); r.rect(x - 1, 45, 4, 6, IRON[3]); r.rect(x + 2, 45, 1, 6, IRON[1]); r.rect(x, t - 1, 4, 1, WOOD[3]); }
    r.line(55, 34, 54, 51, WOOD[3]); r.line(50, 35, 55, 33, IRON[4]); r.line(55, 33, 60, 36, IRON[3]);
    // фонарь над дверью и на заборе
    r.rect(35, 26, 1, 3, IRON[1]); lamp(r, 34, 27); r.rect(8, 34, 2, 17, WOOD[2]); r.rect(8, 34, 1, 17, WOOD[4]); r.rect(4, 40, 9, 1, WOOD[3]); r.rect(4, 45, 9, 1, WOOD[3]); r.rect(4, 38, 2, 13, WOOD[1]); lamp(r, 7, 30);
    return { r, fx: [{ k: 'smoke', x: 48, y: 3 }, { k: 'glow', x: 36, y: 30, r: 1, c: 0xffc060 }, { k: 'glow', x: 21, y: 35, r: 0.8, c: 0xffb050 }, { k: 'glow', x: 51, y: 35, r: 0.6, c: 0xffb050 }, { k: 'glow', x: 9, y: 33, r: 0.8, c: 0xffc060 }, { k: 'mist', y: 50 }] };
  },
  /** Бард у каменного моста: сидит на берегу у въезда, мост лежит через реку от берега до берега. */
  bard: () => {
    const r = new Raster(PLACE_W, PLACE_H), water = P(0x4a8aa8), st = P(0x908a80);
    ground(r, 1, 70);
    for (let y = 34; y < 54; y++) { const x0 = Math.round(38 - (y - 34) * 0.35), x1 = 60 + Math.round((y - 34) * 0.3); for (let x = x0 - 1; x <= x1 + 1; x++) r.set(x, y, x < x0 || x > x1 ? 0x6a5238 : water[(x * 5 + y * 7) % 17 === 0 ? 4 : (x + y * 2) % 9 === 0 ? 1 : (x * 2 + y) % 7 === 0 ? 3 : 2]); }
    for (let x = 24; x < 72; x++) {
      const u = (x - 24) / 47, top = 32 - Math.round(Math.sin(u * Math.PI) * 9), arch = Math.abs(x - 48) < 12 ? 50 - Math.round(Math.sqrt(1 - ((x - 48) / 12) ** 2) * 12) : 53;
      for (let y = top; y < arch; y++) { const row = Math.floor((y - top) / 4); r.set(x, y, st[(y - top) % 4 === 3 || (x + row * 3) % 8 === 0 ? 1 : (x * 3 + row) % 11 === 0 ? 3 : 2]); }
      r.set(x, top, st[4]); r.set(x, top + 1, st[3]); if (arch < 53) { r.set(x, arch - 1, st[0]); r.set(x, arch - 2, st[3]); }
      if ((x - 24) % 9 === 0) { r.rect(x, top - 4, 3, 4, st[2]); r.rect(x, top - 4, 3, 1, st[4]); }
    }
    for (const [x, l] of [[27, 7], [33, 4], [64, 6], [68, 9]] as const) for (let k = 0; k < l; k++) r.set(x + (k % 3 === 1 ? 1 : 0), 35 + k, MOSS[k % 2 ? 2 : 3]);
    bardMan(r, 13, 48); lamp(r, 25, 27);
    return { r, fx: [{ k: 'glow', x: 26, y: 29, r: 1, c: 0xffc060 }, { k: 'ripple', x: 48, y: 51, w: 22 }, { k: 'sparks', x: 23, y: 37, c: 0xffe0a0 }] };
  },
  /** Заброшенный алтарь: мох, чаша, вороны на столбах. */
  altar: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    ground(r, 1, 70);
    const st = P(0x8a8a86);
    for (const [x, h, tilt] of [[8, 34, 2], [59, 28, -2]] as const) {
      r.poly([[x, 51], [x + tilt, 51 - h], [x + 6 + tilt, 50 - h], [x + 7, 51]], st, { round: 0.9 });
      for (let k = 0; k < h; k += 6) r.line(x + tilt * (k / h), 50 - k, x + 6 + tilt * (k / h), 50 - k, st[1]);
      r.ellipse(x + 3, 48, 4, 3, MOSS); r.rect(x + tilt - 1, 49 - h, 9, 2, st[3]);
    }
    crow(r, 13, 14, 1); crow(r, 60, 20, -1);
    r.rect(18, 46, 36, 5, st[2]); r.rect(18, 46, 36, 1, st[4]); r.rect(18, 50, 36, 1, st[0]);
    r.poly([[23, 45], [25, 33], [47, 33], [49, 45]], st, { round: 0.9 });
    r.rect(21, 30, 30, 3, st[3]); r.rect(21, 30, 30, 1, st[4]); r.rect(21, 33, 30, 1, st[0]);
    // резьба: круг и четыре стихии
    r.ellipse(36, 39, 4.6, 4.6, st[0]); r.ellipse(36, 39, 3.4, 3.4, st[2]); r.set(36, 36, 0xe0703a); r.set(33, 39, 0x7ec4e0); r.set(38, 39, 0xa07a3a); r.set(36, 41, 0x3a7ad0); r.set(36, 39, 0xffe0a0);
    for (const [x, w] of [[22, 6], [44, 7], [30, 4]] as const) for (let k = 0; k < w; k++) { r.set(x + k, 32, MOSS[3]); if (k % 2) { r.set(x + k, 33, MOSS[2]); r.set(x + k, 34 + (k % 3), MOSS[1]); } }
    // чаша
    r.poly([[29, 21], [43, 21], [41, 26], [37.5, 28], [34.5, 28], [31, 26]], GOLD, { round: 0.9 }); r.rect(34, 28, 4, 2, GOLD[1]); r.rect(29, 21, 14, 1, GOLD[4]); r.rect(31, 20, 10, 1, 0x3a2408);
    return { r, fx: [{ k: 'glow', x: 36, y: 21, r: 1.2, c: 0xffc070 }, { k: 'sparks', x: 36, y: 20, c: 0xffd890 }, { k: 'crows', x: 36, y: 8, r: 20 }] };
  },
  /** Тёмный идол из чёрного камня у кургана. */
  idol: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    r.ellipse(36, 58, 38, 19, P(0x4a5a42)); ground(r, 1, 70, P(0x44543e));
    const st = ramp(0x343040, 0x9a90c0, 0x06030a);
    r.rect(22, 46, 28, 5, st[2]); r.rect(22, 46, 28, 1, st[4]);
    r.poly([[25, 46], [23, 26], [27, 12], [36, 5], [45, 12], [49, 26], [47, 46]], st, { round: 0.95 });
    r.poly([[26, 14], [18, 4], [22, 5], [30, 11]], st, { bias: 0.08 }); r.poly([[46, 14], [54, 4], [50, 5], [42, 11]], st, { bias: -0.08 });
    r.line(28, 17, 34, 20, st[0]); r.line(44, 17, 38, 20, st[0]);
    for (const x of [29, 39]) { r.poly([[x, 19], [x + 4, 20.5], [x + 3, 23], [x, 22]], 0xc02040); r.set(x + 1, 20, 0xffb0a0); r.set(x + 2, 21, 0xff5060); }
    r.poly([[29, 29], [43, 29], [40, 35], [32, 35]], 0x0c0610); for (let x = 30; x < 43; x += 3) { r.set(x, 29, BONE[3]); r.set(x, 30, BONE[2]); r.set(x + 1, 34, BONE[1]); }
    for (const [x, y] of [[27, 38], [36, 40], [45, 38], [32, 43], [41, 43]] as const) { r.rect(x, y, 2, 2, 0x8a2a5a); r.set(x, y, 0xe060a0); }
    // подношения и свечи
    for (const x of [15, 18, 53, 57]) { r.rect(x, 46 + (x % 3), 2, 5 - (x % 3), 0xd8c8b0); r.set(x, 44 + (x % 3), LIT[1]); r.set(x, 45 + (x % 3), LIT[2]); }
    r.ellipse(10, 50, 3, 1.6, GOLD); r.set(8, 49, GOLD[4]); r.set(12, 48, GOLD[3]); r.ellipse(63, 50, 2.8, 2.2, BONE); r.set(62, 50, 0x201018); r.set(64, 50, 0x201018);
    return { r, fx: [{ k: 'glow', x: 36, y: 21, r: 1.5, c: 0xff3060 }, { k: 'glow', x: 16, y: 45, r: 0.7, c: 0xffb050 }, { k: 'glow', x: 56, y: 45, r: 0.7, c: 0xffb050 }, { k: 'sparks', x: 36, y: 30, c: 0xe060a0 }, { k: 'mist', y: 50 }] };
  },
  /** Брод в тумане: камни через реку, огонёк сторожки на том берегу. */
  ford: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    const water = P(0x5a7e8a);
    r.ellipse(52, 30, 24, 7, P(0x4a5c50));
    wall(r, 47, 15, 15, 12, P(0x5a4a40), 'logs'); roof(r, 44, 7, 21, 9, P(0x5a5268)); window2(r, 50, 18, 4, 4); door(r, 57, 19, 4, 8);
    tree(r, 38, 28, 17, true); tree(r, 69, 30, 20, true);
    // река течет из глубины и расширяется к зрителю: слева берег дальше, справа круче
    const near = (y: number): number => ((54 - y) / 23) ** 1.5;
    for (let y = 31; y < 54; y++) {
      const x0 = Math.round(near(y) * 27), x1 = 71 - Math.round(near(y) * 9);
      for (let x = x0; x <= x1; x++) r.set(x, y, Math.min(x - x0, x1 - x) < 2 && y < 49 ? GRASS[(x + y) % 3 ? 2 : 3] : water[(x * 3 + y * 13) % 23 === 0 ? 4 : (x + y * 5) % 11 === 0 ? 3 : (x * 2 + y) % 13 === 0 ? 1 : 2]);
    }
    for (let y = 31; y < 46; y += 2) for (let k = 0; k < 4; k++) if ((y + k) % 3) r.set(51 + k, y, LIT[(y >> 1) % 2 ? 0 : 1]);
    for (const [x, y, a] of [[50, 34, 3], [44, 37, 3.6], [36, 40, 4.4], [27, 43, 5.2], [16, 47, 6.4]] as const) { r.ellipse(x, y + 1, a + 1, a * 0.5, 0x34505c); r.ellipse(x, y, a, a * 0.5, STONE); r.set(x - 1, y, MOSS[3]); }
    // камыш и столб с верёвкой
    for (const [x, h] of [[9, 16], [12, 20], [15, 13], [57, 13], [60, 17], [63, 12]] as const) { r.line(x, 52, x, 53 - h, MOSS[2]); r.rect(x, 51 - h, 1, 4, 0x6a4a2a); r.line(x, 48, x + 2, 42, MOSS[1]); }
    r.rect(22, 30, 2, 23, WOOD[2]); r.rect(22, 30, 1, 23, WOOD[4]); r.line(23, 32, 44, 26, 0xb8a888); r.rect(20, 30, 6, 1, WOOD[1]);
    // лодка у ближнего берега, в ней паромщик с шестом
    r.ellipse(44, 51, 15, 2, 0x263c48); r.poly([[28, 41], [33, 45], [55, 45], [60, 41], [56, 51], [33, 51]], P(0x5a3820), { round: 0.4 });
    r.line(28, 41, 33, 45, 0xb07a44); r.line(33, 45, 55, 45, 0xb07a44); r.line(55, 45, 60, 41, 0xb07a44); r.line(33, 48, 55, 48, 0x2c1a10);
    r.poly([[41, 33], [47, 33], [49, 45], [39, 45]], P(0x6a3030), { round: 0.8 }); r.ellipse(44, 31, 3, 3, P(0xc89a78)); r.poly([[39, 30], [44, 26], [49, 30]], P(0x4a3828), { round: 0.3 }); r.set(43, 31, 0x201018); r.set(45, 31, 0x201018); r.rect(42, 33, 4, 2, 0x8a8078);
    r.line(53, 22, 51, 51, 0x9a7044); r.line(47, 36, 51, 39, 0x8a4444); r.set(52, 39, 0xe0b090);
    return { r, fx: [{ k: 'glow', x: 52, y: 20, r: 0.9, c: 0xffb050 }, { k: 'mist', y: 24 }, { k: 'mist', y: 32 }, { k: 'ripple', x: 40, y: 46, w: 50 }] };
  },
  /** Вороний пир: путник у дерева, погасший фонарь, вороны. */
  crows: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    ground(r, 1, 70, P(0x5a5a3a));
    tree(r, 54, 51, 40, true); r.line(54, 24, 40, 14, 0x4a4048); r.line(40, 14, 36, 14, 0x3a3038);
    crow(r, 40, 12, -1); crow(r, 63, 17, -1); crow(r, 47, 20, 1);
    // путник: лежит на спине головой к дереву; сапоги, ноги, плащ, лицо, рука у погасшего фонаря, сумка рядом
    const boot = P(0x4a3020), leg = P(0x5a5048), cloak = P(0x46608a), skin = P(0xd0b8a8);
    r.rect(9, 48, 10, 2, leg[1]); r.rect(9, 47, 10, 1, leg[2]); r.rect(8, 50, 11, 1, leg[0]);
    r.rect(4, 44, 3, 7, boot[1]); r.rect(4, 43, 2, 2, boot[2]); r.rect(7, 47, 3, 4, boot[1]); r.rect(4, 50, 6, 1, boot[0]);
    r.poly([[18, 51], [19, 46], [25, 44], [34, 44], [38, 47], [38, 51]], cloak, { round: 0.9 }); r.line(20, 48, 33, 48, 0x2a1a12); r.set(26, 48, GOLD[3]);
    r.ellipse(42, 47.5, 3.6, 3.4, skin); r.line(44, 44, 46, 49, 0x3a2418); r.line(43, 44, 45, 45, 0x3a2418); r.line(41, 50, 44, 51, 0x3a2418); r.set(41, 46, 0x201018); r.set(43, 46, 0x201018); r.set(40, 48, 0x6a4a40);
    r.line(35, 47, 32, 51, cloak[3]); r.line(34, 47, 31, 51, cloak[2]); r.rect(29, 50, 3, 2, skin[2]);
    r.rect(22, 49, 6, 4, IRON[1]); r.rect(23, 50, 4, 2, 0x15121a); r.rect(21, 49, 1, 4, IRON[2]); r.rect(28, 50, 1, 2, IRON[2]);
    r.ellipse(50, 49, 4.4, 3.4, P(0x9a6a3a)); r.rect(48, 45, 5, 2, 0x5a3a1c); r.set(50, 49, GOLD[3]);
    crow(r, 29, 42, 1); crow(r, 13, 45, 1); crow(r, 61, 48, -1);
    for (const [x, y] of [[22, 36], [51, 50], [5, 51]] as const) r.line(x, y, x + 2, y - 1, 0x2c2838);
    return { r, fx: [{ k: 'crows', x: 34, y: 14, r: 26 }, { k: 'crows', x: 30, y: 24, r: 16 }] };
  },
  /** Кузня под навесом: горн, наковальня, кузнец. */
  smith: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    ground(r, 1, 70, P(0x5a4a3c));
    wall(r, 8, 20, 22, 31, P(0x66606a), 'stone'); chimney(r, 14, 1, 14);
    wall(r, 30, 22, 34, 4, WOOD, 'logs'); r.rect(60, 24, 4, 27, DARKWOOD[2]); r.rect(60, 24, 1, 27, DARKWOOD[4]);
    roof(r, 5, 9, 63, 13, P(0x5a5464));
    // тёмное нутро и инструмент на стене
    r.rect(30, 26, 30, 22, 0x241a20);
    for (const x of [36, 42, 48]) { r.line(x, 27, x, 33, 0x7a5a3a); r.rect(x - 1, 33, 3, 2, IRON[2]); }
    // горн
    r.poly([[12, 51], [12, 36], [15, 32], [24, 32], [27, 36], [27, 51]], 0x2c1412); r.rect(13, 45, 14, 6, P(0x4a444c)[2]); r.rect(13, 45, 14, 1, STONE[4]);
    flame(r, 20, 45, 10); for (let x = 14; x < 26; x += 2) r.set(x, 44, LIT[x % 4 ? 0 : 1]);
    // кузнец: седой, фартук, молот занесён
    r.poly([[43, 49], [42, 35], [47, 32], [53, 35], [53, 49]], P(0x6a4a34)); r.rect(45, 37, 6, 12, P(0x8a5a34)[2]);
    r.ellipse(48, 29.5, 3.6, 3.8, 0xc88a62); r.rect(45, 26, 7, 2, 0xd8d4d0); r.rect(45, 31, 7, 4, 0xe4e0dc); r.set(46, 29, 0x201018); r.set(48, 29, 0x201018); r.rect(47, 32, 2, 1, 0xc88a62);
    r.poly([[43, 35], [38, 30], [36, 32], [41, 39]], 0xc88a62); r.line(37, 31, 32, 23, WOOD[3]); r.rect(28, 20, 7, 5, IRON[2]); r.rect(28, 20, 7, 1, IRON[4]);
    // наковальня с раскалённой руной
    r.rect(33, 48, 8, 3, DARKWOOD[1]); r.poly([[30, 41], [43, 41], [42, 44], [39, 45], [40, 48], [34, 48], [35, 45], [32, 44]], IRON); r.rect(35, 39, 5, 2, LIT[0]); r.set(37, 39, LIT[2]);
    lamp(r, 65, 27);
    return { r, fx: [{ k: 'smoke', x: 16, y: 0 }, { k: 'glow', x: 20, y: 40, r: 1.5, c: 0xff7a30 }, { k: 'sparks', x: 37, y: 39, c: 0xffc040 }, { k: 'glow', x: 66, y: 29, r: 0.6, c: 0xffd070 }] };
  },
  /** Часовня без крыши, на алтаре одна свеча. */
  chapel: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    ground(r, 1, 70, P(0x4a5450));
    const st = P(0x7c7888);
    // задняя стена с окном-розой и обломанным верхом
    for (let x = 10; x < 62; x++) { const top = 16 - Math.round(Math.max(0, 14 - Math.abs(x - 36) * 0.62)) + ((x * 7) % 5 === 0 ? 2 : 0) + (x > 46 ? (x - 46) >> 1 : 0); for (let y = Math.max(0, top); y < 51; y++) { const row = Math.floor(y / 4); r.set(x, y, st[y === top ? 3 : y % 4 === 3 || (x + (row % 2) * 4) % 8 === 0 ? 0 : 1]); } }
    r.ellipse(36, 17, 7.4, 7.4, st[4]); r.ellipse(36, 17, 6, 6, 0x5a6a9a); r.line(36, 11, 36, 23, st[3]); r.line(30, 17, 42, 17, st[3]); r.line(32, 13, 40, 21, st[2]); r.line(40, 13, 32, 21, st[2]); r.ellipse(36, 17, 1.6, 1.6, 0xc8d8f0);
    for (const x of [17, 50]) { r.poly([[x, 40], [x, 29], [x + 2.5, 25], [x + 5, 29], [x + 5, 40]], 0x4a587e); r.line(x + 2, 26, x + 2, 39, st[2]); }
    // башенки-контрфорсы
    for (const [x, t] of [[6, 12], [61, 26]] as const) { r.rect(x, t, 6, 51 - t, st[2]); r.rect(x, t, 1, 51 - t, st[4]); r.rect(x + 5, t, 1, 51 - t, st[0]); if (x < 20) r.poly([[x - 1, t], [x + 3, t - 9], [x + 7, t]], P(0x4a4860)); }
    // плющ
    for (const [x, y, l] of [[12, 22, 14], [57, 30, 12], [46, 14, 8]] as const) for (let k = 0; k < l; k++) { r.set(x + (k % 3) - 1, y + k, MOSS[k % 2 ? 2 : 1]); if (k % 3 === 0) r.set(x + 2, y + k, MOSS[3]); }
    // алтарь, покров, свеча
    r.rect(26, 40, 20, 11, st[2]); r.rect(24, 38, 24, 2, st[4]); r.rect(31, 38, 10, 9, 0x8a2a3a); r.rect(31, 46, 10, 1, GOLD[3]); r.rect(35, 40, 2, 5, GOLD[2]); r.rect(34, 41, 4, 1, GOLD[2]);
    r.rect(35, 30, 3, 8, 0xf4ecd8); r.rect(37, 31, 1, 7, 0xc8b898); r.set(34, 33, 0xf4ecd8); r.rect(33, 37, 7, 1, GOLD[3]);
    r.set(36, 25, LIT[0]); r.rect(35, 26, 3, 2, LIT[1]); r.rect(36, 27, 1, 2, 0xffffff); r.set(36, 29, 0x3a2418);
    for (const [x, y] of [[18, 49], [22, 50], [52, 49]] as const) r.ellipse(x, y, 2.4, 1.8, st);
    return { r, fx: [{ k: 'glow', x: 36, y: 27, r: 1.8, c: 0xffc860 }, { k: 'sparks', x: 36, y: 26, c: 0xffe0a0 }, { k: 'mist', y: 50 }] };
  },
  /** Ведьмин круг: кольцо светящихся грибов. */
  mushrooms: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    r.ellipse(36, 48, 35, 7, P(0x3a5a3a)); ground(r, 1, 70, P(0x3e6040));
    r.ellipse(36, 46, 20, 3.6, P(0x5a8a50)); r.ellipse(36, 46, 14, 2.2, 0x9ad890);
    tree(r, 8, 47, 24); tree(r, 64, 46, 20);
    // сова на ветке
    r.line(58, 26, 48, 22, 0x5a4028); r.ellipse(50, 18, 3, 4, P(0x8a6a4a)); r.rect(48, 16, 2, 2, 0xffe060); r.rect(51, 16, 2, 2, 0xffe060); r.set(49, 16, 0x201018); r.set(51, 16, 0x201018); r.set(50, 18, GOLD[2]); r.set(48, 13, 0x5a4028); r.set(52, 13, 0x5a4028);
    const shroom = (x: number, y: number, h: number, cap: number): void => {
      r.rect(x - 1, y - h, h > 9 ? 4 : 2, h, 0xf0e8d0); r.rect(x + (h > 9 ? 2 : 0), y - h, 1, h, 0xb8a890);
      const a = h * 0.62 + 1;
      r.ellipse(x + 0.5, y - h, a, a * 0.62, P(cap), { clip: (_x, yy) => yy <= y - h });
      r.rect(Math.round(x + 0.5 - a) + 1, y - h + 1, Math.round(a * 2) - 2, 1, 0xfff4c8);
      for (const d of [-0.5, 0.1, 0.55]) r.set(x + d * a, y - h - a * 0.32, 0xf8fff0);
    };
    shroom(22, 44, 7, 0x3a9ac0); shroom(35, 43, 6, 0x9a5ac8); shroom(48, 44, 8, 0x3a9ac0);
    shroom(15, 48, 11, 0xc84a5a); shroom(57, 48, 10, 0x9a5ac8);
    shroom(26, 51, 14, 0x4ab0b8); shroom(43, 51, 12, 0xc84a5a); shroom(35, 52, 6, 0x4ab0b8);
    return { r, fx: [{ k: 'glow', x: 26, y: 38, r: 1.1, c: 0x60e0d0 }, { k: 'glow', x: 48, y: 38, r: 0.9, c: 0x70b0ff }, { k: 'glow', x: 15, y: 40, r: 0.8, c: 0xff90a0 }, { k: 'sparks', x: 36, y: 42, c: 0xa0ffd8 }, { k: 'sparks', x: 24, y: 44, c: 0xd0ff90 }] };
  },
  /** Отшельник у костра, рядом кости и посох. */
  hermit: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    ground(r, 1, 70);
    // шалаш из веток
    r.poly([[30, 51], [48, 14], [70, 51]], P(0x6a5236), { round: 0.6 }); for (let k = 0; k < 7; k++) r.line(32 + k * 6, 51, 48 + (k - 3), 14, k % 2 ? 0x8a6c46 : 0x4a3622);
    r.poly([[40, 51], [48, 30], [58, 51]], 0x1c1218); r.line(44, 10, 50, 17, 0x8a6c46); r.line(52, 9, 47, 17, 0x6a5236);
    for (const [x, y] of [[36, 40], [62, 38], [57, 28]] as const) r.ellipse(x, y, 3, 2, MOSS);
    sitter(r, 42, 50, P(0x6a5a4a), 0xc89a72, 0xe0dcd4); r.line(35, 28, 34, 51, WOOD[3]); r.ellipse(35, 27, 2, 2, WOOD); r.set(35, 26, 0x8ad0e0);
    r.line(38, 44, 32, 42, 0xc89a72);
    // костёр
    for (const [x, y] of [[10, 51], [14, 52], [26, 52], [30, 51]] as const) r.ellipse(x, y, 2.2, 1.6, STONE);
    r.line(12, 51, 27, 47, DARKWOOD[3]); r.line(12, 47, 28, 51, DARKWOOD[2]); r.line(12, 48, 28, 52, DARKWOOD[1]);
    flame(r, 20, 49, 17);
    // кости на плоском камне
    r.ellipse(57, 51, 6, 2, STONE); r.rect(54, 46, 4, 4, 0xf4ecd8); r.set(55, 47, 0x201018); r.set(56, 48, 0x201018); r.rect(59, 47, 3, 3, 0xe0d4b8); r.set(60, 48, 0x201018);
    return { r, fx: [{ k: 'glow', x: 20, y: 42, r: 1.8, c: 0xff9a40 }, { k: 'sparks', x: 20, y: 34, c: 0xffb040 }, { k: 'smoke', x: 20, y: 30 }] };
  },
  /** Привал: костёр, котелок, бревно и скатка. */
  campfire: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    ground(r, 1, 70);
    tree(r, 63, 50, 30, true);
    r.poly([[4, 51], [15, 25], [27, 51]], P(0x9a8a62), { round: 0.7 }); r.poly([[12, 51], [15, 33], [19, 51]], 0x2a1c1c); r.line(15, 23, 15, 26, DARKWOOD[2]); r.line(4, 51, 15, 25, 0xd8c890);
    for (const [x, y] of [[28, 52], [32, 53], [45, 53], [49, 52]] as const) r.ellipse(x, y, 2.4, 1.7, STONE);
    r.line(30, 52, 47, 47, DARKWOOD[3]); r.line(30, 47, 47, 52, DARKWOOD[2]); r.line(30, 48, 47, 53, DARKWOOD[1]);
    flame(r, 38, 50, 18);
    // тренога и котелок
    r.line(27, 51, 38, 24, IRON[2]); r.line(50, 51, 39, 24, IRON[1]); r.line(38, 24, 38, 29, IRON[1]);
    r.ellipse(38.5, 33, 4.6, 3.8, P(0x3c3a44)); r.rect(34, 30, 10, 1, IRON[3]); r.rect(35, 31, 8, 1, 0x8a5a30);
    r.ellipse(56, 49, 7, 2.6, WOOD); r.ellipse(50, 49, 1.8, 2.4, 0xc89a62); r.ellipse(50, 49, 0.9, 1.3, WOOD[1]);
    r.rect(56, 44, 8, 3, 0x7a3a4a); r.rect(58, 44, 1, 3, 0xd8c890); r.rect(62, 44, 1, 3, 0xd8c890);
    return { r, fx: [{ k: 'glow', x: 38, y: 42, r: 2, c: 0xff9a40 }, { k: 'sparks', x: 38, y: 36, c: 0xffb040 }, { k: 'smoke', x: 38, y: 26 }] };
  },
  /** Каменные кости: плита, две кости и кубок, над ними гномья арка и жаровня. */
  stones: () => {
    const r = new Raster(PLACE_W, PLACE_H), ROCK = P(0x6a7080);
    ground(r, 1, 70, STONE);
    // арка
    for (const x of [6, 58]) { r.rect(x, 12, 8, 39, ROCK[2]); r.rect(x, 12, 2, 39, ROCK[4]); r.rect(x + 6, 12, 2, 39, ROCK[0]); for (const y of [18, 32, 45]) r.rect(x, y, 8, 2, GOLD[1]); }
    r.poly([[3, 14], [36, 2], [69, 14], [69, 8], [36, -3], [3, 8]], ROCK, { round: 0.3 }); r.rect(3, 12, 66, 2, ROCK[1]); r.rect(3, 11, 66, 1, ROCK[4]);
    r.ellipse(36, 9, 3, 3, 0x2a4a60); r.ellipse(36, 9, 1.6, 1.6, 0x9fd8ff);
    // плита
    r.rect(17, 37, 38, 4, STONE[3]); r.rect(17, 37, 38, 1, STONE[4]); r.rect(17, 40, 38, 1, STONE[0]); r.rect(22, 41, 7, 10, STONE[1]); r.rect(43, 41, 7, 10, STONE[1]); r.rect(22, 41, 2, 10, STONE[3]); r.rect(43, 41, 2, 10, STONE[3]);
    // кости
    for (const [x, y, v] of [[23, 27, 5], [35, 29, 2]] as const) {
      const s = v === 5 ? 10 : 8; r.rect(x, y, s, s, 0x181420); r.rect(x + 1, y + 1, s - 2, s - 2, 0xc8ccd8); r.rect(x + 1, y + 1, s - 2, 2, 0xf0f4fa);
      for (const [a, b] of v === 5 ? [[2, 3], [6, 3], [4, 5], [2, 7], [6, 7]] : [[2, 3], [4, 5]]) r.rect(x + a, y + b, v === 5 ? 2 : 1, v === 5 ? 1 : 1, 0x201828);
    }
    r.poly([[46, 28], [54, 28], [52, 37], [48, 37]], P(0xb87440), { round: 0.8 }); r.rect(46, 28, 8, 1, 0xffd890);
    for (const [x, y] of [[20, 36], [18, 35], [33, 36]] as const) { r.rect(x, y, 3, 1, GOLD[3]); }
    return { r, fx: [{ k: 'glow', x: 36, y: 9, r: 1, c: 0x9fd8ff }, { k: 'glow', x: 36, y: 34, r: 1.8, c: 0xffb050 }] };
  },
  /** Кузница гномов: каменный портал в скале, внутри горн, снаружи наковальня. */
  forge: () => {
    const r = new Raster(PLACE_W, PLACE_H), ROCK = P(0x6c6e7a);
    ground(r, 1, 70, STONE);
    r.poly([[4, 51], [8, 22], [20, 8], [38, 3], [54, 9], [64, 24], [68, 51]], ROCK, { round: 0.7 });
    for (const [x0, y0, x1, y1] of [[14, 20, 22, 30], [56, 16, 60, 28], [10, 36, 16, 42], [30, 6, 36, 12]] as const) r.line(x0, y0, x1, y1, ROCK[1]);
    // портал: колонны, балка с кованой полосой
    r.rect(20, 18, 34, 33, STONE[1]); r.rect(23, 23, 28, 28, 0x2a0c0a);
    for (const x of [19, 50]) { r.rect(x, 19, 5, 32, STONE[2]); r.rect(x, 19, 1, 32, STONE[4]); r.rect(x + 4, 19, 1, 32, STONE[0]); for (const y of [24, 36]) r.rect(x, y, 5, 2, GOLD[2]); }
    r.rect(16, 14, 42, 6, STONE[2]); r.rect(16, 14, 42, 1, STONE[4]); r.rect(16, 19, 42, 1, STONE[0]); for (let x = 20; x < 56; x += 7) r.rect(x, 16, 3, 2, GOLD[3]);
    // горн
    r.ellipse(37, 44, 11, 8, 0x8a2a12); r.ellipse(37, 46, 8, 5.5, 0xe0601c); flame(r, 37, 50, 17);
    // наковальня и молот у входа
    r.rect(6, 42, 13, 3, IRON[3]); r.rect(3, 43, 4, 1, IRON[2]); r.rect(10, 45, 5, 3, IRON[1]); r.rect(8, 48, 9, 3, IRON[2]);
    r.line(58, 50, 64, 38, WOOD[2]); r.line(59, 50, 65, 38, WOOD[1]); r.rect(60, 35, 9, 5, IRON[2]); r.rect(60, 35, 9, 1, IRON[4]);
    return { r, fx: [{ k: 'glow', x: 37, y: 42, r: 2.4, c: 0xff8a30 }, { k: 'sparks', x: 37, y: 36, c: 0xffb040 }, { k: 'smoke', x: 40, y: 4 }] };
  },
  /** Развилка: резной столб с тремя стрелками и фонарём. */
  sign: () => {
    const r = new Raster(PLACE_W, PLACE_H);
    ground(r, 12, 60);
    r.poly([[33, 51], [33.5, 5], [38.5, 5], [39, 51]], WOOD, { round: 0.9 }); r.poly([[32, 6], [36, 1], [40, 6]], WOOD); for (const y of [14, 30, 44]) r.line(33, y, 38, y, WOOD[0]);
    const arrow = (y: number, d: number, len: number, t: Ramp): void => {
      const x0 = 36 - d * 8, x1 = 36 + d * len;
      r.poly([[x0, y], [x1, y], [x1 + d * 5, y + 4], [x1, y + 8], [x0, y + 8]], t, { round: 0.3 });
      r.line(x0, y, x1, y, t[4]); r.line(x0, y + 8, x1, y + 8, t[0]);
      for (let k = 0; k < len - 4; k += 4) { r.rect(36 + d * (k + 1) - (d < 0 ? 2 : 0), y + 3, 3, 1, t[0]); if (k % 8 === 0) r.rect(36 + d * (k + 1) - (d < 0 ? 2 : 0), y + 5, 2, 1, t[0]); }
      r.set(36, y + 4, IRON[3]);
    };
    arrow(9, 1, 20, P(0xb0824a)); arrow(20, -1, 22, P(0x9a6e3e)); arrow(31, 1, 15, P(0xb0824a));
    r.rect(22, 12, 11, 1, IRON[1]); lamp(r, 22, 14);
    r.ellipse(29, 50, 4, 2.6, STONE); r.ellipse(45, 51, 3.4, 2, STONE); r.ellipse(47, 49, 3, 2.4, MOSS);
    return { r, fx: [{ k: 'glow', x: 23, y: 16, r: 1.1, c: 0xffc060 }] };
  },
};

/** Места у воды стоят на обочине за дорогой: линия земли выше, под ними - река (цвет воды места). */
export const RIVERSIDE: Record<string, number> = { tavern_ferry: 0x3a6a7e, ford: 0x5a7e8a };
/** У корчмы река идет вдоль всей дороги, а не лужей под крыльцом. */
export const LONG_RIVER = 'tavern_ferry';

/** Бард отдельно от моста: сидит на берегу, мост рисует crossing.ts. */
export function bardRaster(): Raster { const r = new Raster(34, 30); bardMan(r, 14, 23); return r.outlined(); }

/** Река вдоль обочины: неровные берега, рябь, концы уходят в землю. */
export function riverRaster(color: number, w = 220): Raster {
  const h = 9, r = new Raster(w, h), t = P(color);
  for (let x = 0; x < w; x++) {
    const end = Math.min(x, w - 1 - x);
    const top = Math.max(0, 5 - Math.floor(end / 5)) + (Math.sin(x / 7) > 0.6 ? 1 : 0);
    const low = h - 1 - Math.max(0, 4 - Math.floor(end / 7)) - (Math.sin(x / 5 + 2) > 0.7 ? 1 : 0);
    for (let y = top; y <= low; y++) r.set(x, y, y === top ? MOSS[3] : y === low ? 0x3a2418 : t[(x * 3 + y * 11) % 17 === 0 ? 4 : y === top + 1 ? 1 : (x + y * 3) % 9 === 0 ? 3 : 2]);
  }
  return r;
}

export const PLACE_IDS = Object.keys(ART);

export function placeArts(): PlaceArt[] {
  return Object.entries({ ...ART, ...DEEP_PLACES }).map(([id, f]) => { const { r, fx } = f(); return { id, raster: r.outlined(), fx: fx.map((x) => ({ ...x, y: x.y + 1, ...('x' in x ? { x: x.x + 1 } : {}) }) as PlaceFx) }; });
}
