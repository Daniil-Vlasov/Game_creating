import type Phaser from 'phaser';
import { canvasTexture } from './pixelArt';
import { Raster, ramp, type Ramp } from './spriteKit';

/**
 * Павшие у Пепельной башни (v0.13.20): кости и доспехи, без крови. Стража Вальмара - синие плащи и одинаковая броня,
 * искатели наживы прошлых веков - кожа, лопаты и мхи, рыцари чужих земель - у каждого свои цвета.
 * Один пиксель рисунка = 2 пикселя раскладки, как у героя на дороге.
 */
const BONE = ramp(0xd2c6ac), STEEL = ramp(0x868c9c), BLUE = ramp(0x2f58a8), WOOD = ramp(0x6a4a32), GOLD = ramp(0xd0a040), LEATHER = ramp(0x7a5638), DARK = 0x0c0a10, RED = ramp(0x8e2c34), BLACK = ramp(0x3a3642), MOSS = 0x5c7440;

/** Череп лицом к зрителю, x - середина, y - верх; tilt - набок. */
function skull(r: Raster, x: number, y: number, tilt = 0, b: Ramp = BONE): void {
  r.ellipse(x, y + 3, 3.6, 3.4, b); r.rect(x - 2, y + 6, 4, 2, b[1]); r.rect(x - 2 + tilt, y + 3, 2, 2, DARK); r.rect(x + 1 + tilt, y + 3, 2, 2, DARK); r.set(x + tilt, y + 5, DARK); r.set(x - 1, y + 7, DARK); r.set(x + 1, y + 7, DARK);
}
const bone = (r: Raster, x0: number, y0: number, x1: number, y1: number, b: Ramp = BONE): void => { r.line(x0, y0 + 1, x1, y1 + 1, b[1]); r.line(x0, y0, x1, y1, b[3]); };
const ribs = (r: Raster, x: number, y: number, n: number, w: number, b: Ramp = BONE): void => { r.rect(x, y, 1, n * 2, b[2]); for (let i = 0; i < n; i++) { r.rect(x - w + (i >> 1), y + i * 2, w * 2 + 1 - (i >> 1) * 2, 1, b[i ? 2 : 3]); r.set(x - w + (i >> 1), y + i * 2 + 1, b[1]); r.set(x + w - (i >> 1), y + i * 2 + 1, b[1]); } };
/** Каска стражи: купол с полями. */
const kettle = (r: Raster, x: number, y: number): void => { r.ellipse(x, y + 3, 4.4, 3.6, STEEL, { clip: (_a, b) => b < y + 4 }); r.rect(x - 7, y + 4, 14, 1, STEEL[3]); r.rect(x - 6, y + 5, 12, 1, STEEL[0]); };
/** Меч: рукоять вверху, острие внизу. */
const sword = (r: Raster, x: number, y: number, h: number, lean = 0): void => { for (let i = 0; i < h; i++) { const a = x + Math.round((i / h) * lean); r.set(a, y + i, i < 4 ? WOOD[2] : STEEL[4]); if (i > 4) r.set(a + 1, y + i, STEEL[1]); } r.rect(x - 3, y + 4, 8, 1, GOLD[2]); r.set(x, y - 1, GOLD[3]); };
/** Знак Вальмара: белый столб с золотой перевязью на синем. */
const crest = (r: Raster, x: number, y: number, h: number): void => { r.rect(x, y, 2, h, 0xdfe4f0); r.rect(x - 2, y + Math.floor(h / 3), 6, 1, GOLD[3]); };

const ART: Record<string, () => Raster> = {
  /** Страж сидит, привалившись к щиту. */
  guard: () => {
    const r = new Raster(40, 34);
    r.poly([[22, 8], [35, 9], [35, 24], [28.5, 33], [22, 24]], BLUE, { round: 0.6 }); r.rect(28, 9, 2, 21, 0xdfe4f0); r.rect(22, 15, 13, 2, GOLD[2]); r.line(24, 11, 33, 27, BLUE[0]);
    r.poly([[7, 17], [22, 16], [25, 33.5], [3, 33.5]], BLUE, { round: 0.7, bias: -0.04 }); r.poly([[9, 17], [20, 17], [19, 28], [10, 28]], STEEL, { round: 0.8 }); r.rect(10, 24, 10, 1, WOOD[1]);
    skull(r, 14, 8, -1); kettle(r, 14, 4); bone(r, 9, 19, 5, 27); bone(r, 5, 27, 9, 31); bone(r, 18, 29, 27, 26); bone(r, 27, 26, 31, 32); r.rect(30, 31, 6, 2, LEATHER[1]); bone(r, 13, 31, 21, 32); r.rect(20, 31, 5, 2, LEATHER[0]);
    return r;
  },
  /** Страж лежит ничком под плащом, рука тянется к мечу. */
  guardLie: () => {
    const r = new Raster(56, 16);
    r.poly([[12, 5], [30, 3], [42, 8], [44, 15.5], [9, 15.5]], BLUE, { round: 0.7 }); for (const x of [18, 25, 33]) r.line(x, 6, x - 2, 14, BLUE[0]); r.poly([[24, 5], [30, 4], [29, 9], [25, 9]], DARK); r.rect(25, 5, 4, 1, BONE[2]); r.rect(25, 7, 4, 1, BONE[2]);
    r.rect(1, 12, 9, 3, LEATHER[1]); r.rect(1, 12, 9, 1, LEATHER[3]); skull(r, 46, 7, 1); r.ellipse(46, 8, 4.6, 4.4, STEEL, { clip: (_x, y) => y < 9 }); r.rect(40, 9, 12, 1, STEEL[3]);
    bone(r, 38, 13, 50, 13); r.rect(49, 14, 7, 1, STEEL[4]); r.rect(48, 12, 1, 4, GOLD[2]);
    return r;
  },
  /** Знамя Вальмара на сломанном древке, под ним каска и щит. */
  banner: () => {
    const r = new Raster(34, 50);
    for (let y = 1; y < 49; y++) { r.set(12 + Math.floor(y / 14), y, WOOD[2]); r.set(13 + Math.floor(y / 14), y, WOOD[0]); } r.rect(10, 0, 4, 2, GOLD[2]); r.rect(9, 4, 19, 1, WOOD[1]);
    for (let y = 0; y < 27; y++) { const w = 17 - (y > 18 ? (y - 18) * 0.7 : 0) - ((y * 7) % 5 === 0 ? 2 : 0); for (let x = 0; x < w; x++) { if ((y > 20 && (x * 5 + y) % 7 < 2) || Math.hypot(x - 12, y - 15) < 2.4) continue; const f = Math.sin(x * 0.75 + y * 0.12); r.set(12 + x, 5 + y, BLUE[f > 0.55 ? 3 : f < -0.4 ? 1 : 2]); } } crest(r, 18, 9, 13);
    r.poly([[18, 38], [30, 36], [33, 44], [28, 49.5], [19, 48]], BLUE, { round: 0.6 }); r.line(24, 37, 26, 49, 0xdfe4f0); kettle(r, 7, 43);
    return r;
  },
  /** Искатель наживы: сидит у мешка, лопата рядом, кости позеленели. */
  seeker: () => {
    const r = new Raster(44, 34), old = ramp(0xb0a888);
    for (let y = 2; y < 33; y++) r.set(38 - Math.floor(y / 11), y, WOOD[y % 5 ? 2 : 1]); r.poly([[33, 26], [39, 26], [38, 33.5], [34, 33.5]], STEEL, { bias: -0.15 }); r.rect(35, 1, 6, 2, WOOD[1]);
    r.poly([[8, 17], [21, 17], [24, 33.5], [5, 33.5]], LEATHER, { round: 0.7, bias: -0.08 }); ribs(r, 14, 18, 4, 3, old); skull(r, 14, 8, 1, old);
    r.ellipse(14, 9, 8, 1.8, ramp(0x4e3a2c)); r.ellipse(14, 6.5, 4.4, 3.4, ramp(0x5c4432)); r.rect(10, 8, 9, 1, 0x2a1c18);
    bone(r, 9, 20, 5, 28, old); bone(r, 18, 20, 25, 24, old); bone(r, 15, 31, 25, 29, old); r.rect(25, 29, 3, 4, LEATHER[0]);
    r.ellipse(29, 29, 5, 4.4, ramp(0x8a7450)); r.rect(27, 24, 4, 1, 0x4a3a28); for (const [x, y] of [[25, 33], [27, 32], [30, 33], [33, 33], [28, 33]]) r.set(x, y, GOLD[3]);
    for (const [x, y] of [[7, 31], [8, 30], [10, 32], [20, 32], [11, 17], [12, 18], [36, 24], [6, 32], [18, 7]]) r.paint(x, y, MOSS);
    return r;
  },
  /** Искатель не дошел: лежит, рука в сундучке. */
  seekerLie: () => {
    const r = new Raster(54, 18), old = ramp(0xaaa284);
    r.poly([[8, 9], [28, 8], [30, 17.5], [6, 17.5]], ramp(0x5c4c3a), { round: 0.7 }); for (const x of [13, 17, 21, 25]) { r.rect(x, 9, 1, 7, old[2]); r.set(x, 8, old[3]); } bone(r, 8, 14, 0, 16, old); bone(r, 7, 12, 1, 12, old);
    skull(r, 33, 9, 1, old); r.ellipse(29, 7, 4, 2, ramp(0x4e3a2c)); bone(r, 28, 15, 40, 14, old); r.poly([[39, 9], [52, 9], [52, 17.5], [39, 17.5]], WOOD, { round: 0.4 }); r.rect(39, 9, 13, 1, WOOD[4]); r.rect(45, 9, 2, 8, STEEL[1]); r.poly([[41, 3], [53.5, 1], [52, 8], [40, 8]], WOOD, { bias: -0.2 }); for (const x of [41, 43, 48, 50]) r.set(x, 8, GOLD[3]);
    for (const [x, y] of [[9, 11], [10, 10], [23, 16], [29, 16], [50, 15], [51, 14], [31, 8]]) r.paint(x, y, MOSS);
    return r;
  },
  /** Чужой рыцарь: умер на колене, опершись на меч. */
  knight: () => {
    const r = new Raster(34, 42), c = ramp(0x9a8f86);
    r.poly([[6, 17], [19, 15], [23, 41.5], [2, 41.5]], RED, { round: 0.7, bias: -0.06 }); r.poly([[10, 16], [22, 16], [21, 30], [11, 30]], c, { round: 0.8 }); r.rect(11, 27, 11, 2, GOLD[1]); r.poly([[10, 30], [20, 30], [18, 41.5], [7, 41.5]], c, { bias: -0.1 }); r.poly([[17, 31], [27, 31], [28, 41.5], [22, 41.5]], c, { bias: 0.02 }); r.ellipse(24, 32, 3.4, 3, c);
    r.ellipse(16, 11, 5, 5.6, c); r.rect(13, 10, 8, 2, DARK); r.rect(16, 6, 2, 9, GOLD[2]); for (let i = 0; i < 11; i++) { r.set(15 - i, 5 - Math.round(Math.sin(i * 0.3) * 3), RED[3]); r.set(15 - i, 6 - Math.round(Math.sin(i * 0.3) * 3), RED[2]); r.set(14 - i, 7 - Math.round(Math.sin(i * 0.3) * 2), RED[1]); }
    r.ellipse(10, 18, 4, 3.4, c, { bias: 0.08 }); r.ellipse(22, 18, 3.6, 3.2, c); r.line(22, 20, 28, 22, c[1]); r.line(22, 21, 28, 23, c[2]); sword(r, 28, 17, 24); r.rect(26, 20, 4, 3, c[2]);
    return r;
  },
  /** Рыцарь с юга: черные латы, рогатый шлем, копье переломлено. */
  knightLie: () => {
    const r = new Raster(62, 20), g = ramp(0xc88a2c);
    r.line(2, 18, 30, 15, WOOD[2]); r.line(2, 19, 30, 16, WOOD[0]); r.line(34, 5, 58, 9, WOOD[2]); r.poly([[57, 7], [61.5, 10], [57, 11.5]], STEEL);
    r.poly([[14, 9], [38, 7], [40, 19.5], [12, 19.5]], BLACK, { round: 0.85 }); for (const x of [18, 24, 30]) r.line(x, 9, x - 1, 18, BLACK[0]); r.line(15, 10, 37, 8, g[3]); r.ellipse(27, 13, 3, 3, g); r.poly([[3, 12], [15, 11], [15, 16], [2, 17]], BLACK); r.poly([[1, 9], [5, 10], [5, 18], [2, 18]], BLACK, { bias: 0.1 });
    r.ellipse(40, 10, 4, 4, BLACK, { bias: 0.1 }); r.ellipse(47, 13, 5, 5.4, BLACK, { bias: 0.06 }); r.rect(47, 12, 5, 2, DARK); r.set(49, 12, BONE[2]); for (const s of [0, 1]) { r.line(45 + s * 3, 8, 43 + s * 7, 3, g[2]); r.line(43 + s * 7, 3, 44 + s * 7, 1, g[4]); }
    return r;
  },
  /** Оружие, воткнутое в землю, и щиты разных земель. */
  arms: () => {
    const r = new Raster(44, 34);
    sword(r, 6, 8, 26, 2); sword(r, 37, 5, 29, -3); for (let y = 0; y < 34; y++) r.set(20 + Math.floor(y / 9), y, WOOD[y % 6 ? 2 : 1]); r.poly([[18, 0], [20.5, -3], [23, 4], [20, 6]], STEEL);
    r.ellipse(14, 26, 7, 7, RED); r.ellipse(14, 26, 2.2, 2.2, GOLD); r.rect(8, 25, 4, 1, RED[4]); r.poly([[23, 18], [34, 18], [34, 27], [28.5, 33.5], [23, 27]], ramp(0x4c7a4c), { round: 0.6 }); r.line(24, 19, 32, 29, 0xe0d8b0); r.line(33, 19, 25, 29, 0xe0d8b0); kettle(r, 38, 28);
    return r;
  },
  /** Солдат короля на посту: синий плащ, каска, копье. */
  soldier: () => {
    const r = new Raster(26, 44), skin = ramp(0xd09a78);
    for (let y = 3; y < 43; y++) { r.set(22, y, WOOD[3]); r.set(23, y, WOOD[1]); } r.poly([[22.5, -1], [25.5, 5], [22.5, 8], [20, 5]], STEEL);
    r.poly([[6, 15], [18, 15], [20, 37], [3, 37]], BLUE, { round: 0.75 }); for (const s of [6, 12]) { r.poly([[s, 33], [s + 5, 33], [s + 5, 41], [s, 41]], ramp(0x4a4450)); r.rect(s - 1, 41, 7, 3, LEATHER[0]); r.rect(s - 1, 41, 7, 1, LEATHER[2]); }
    r.poly([[8, 16], [18, 16], [18, 34], [8, 34]], STEEL, { round: 0.85 }); r.rect(8, 27, 10, 2, LEATHER[1]); r.rect(12, 27, 2, 2, GOLD[3]); crest(r, 13, 18, 8);
    r.ellipse(12.5, 10.5, 4.2, 4.4, skin); r.rect(13, 10, 1, 2, DARK); r.rect(16, 10, 1, 2, DARK); r.rect(10, 13, 7, 2, ramp(0x6a4630)[2]); r.rect(14, 13, 2, 1, skin[1]); kettle(r, 12.5, 3);
    r.poly([[4, 17], [8, 16], [9, 27], [5, 28]], BLUE, { bias: 0.05 }); r.poly([[17, 17], [20, 18], [23, 24], [20, 26]], STEEL); r.ellipse(22, 24.5, 2, 2, LEATHER);
    return r;
  },
  /** Его товарищ, старый солдат Вальмара: форма и каска, голова и колено перевязаны, стоит на костыле. */
  veteran: () => {
    const r = new Raster(28, 44), skin = ramp(0xc08a6a), rag = ramp(0xe0d6bc), trouser = ramp(0x4a4450);
    // костыль: перекладина под мышкой, ручка, древко до земли
    r.line(21, 19, 24, 43, WOOD[3]); r.line(22, 19, 25, 43, WOOD[1]); r.rect(17, 17, 8, 2, WOOD[4]); r.rect(17, 19, 8, 1, WOOD[0]); r.rect(23, 42, 4, 2, DARK);
    r.poly([[5, 15], [18, 15], [19, 36], [3, 36]], BLUE, { round: 0.75 });
    r.poly([[5, 33], [10, 33], [10, 41], [5, 41]], trouser); r.rect(4, 41, 7, 3, LEATHER[0]); r.rect(4, 41, 7, 1, LEATHER[2]);
    // раненая нога не достает до земли, колено перетянуто
    r.poly([[12, 33], [17, 33], [18, 39], [13, 39]], trouser); r.rect(12, 34, 6, 3, rag[3]); r.rect(12, 36, 6, 1, rag[1]); r.rect(15, 34, 2, 2, 0x9a4a40); r.rect(13, 39, 6, 2, LEATHER[1]);
    r.poly([[7, 16], [17, 16], [17, 33], [7, 33]], STEEL, { round: 0.85 }); r.rect(7, 27, 10, 2, LEATHER[1]); r.rect(11, 27, 2, 2, GOLD[3]); crest(r, 12, 18, 8); r.line(8, 20, 11, 24, STEEL[0]);
    // лицо, бинт под каской закрывает один глаз, усы
    r.ellipse(12.5, 10.5, 4.2, 4.6, skin); r.rect(16, 10, 1, 2, DARK); r.line(8, 11, 16, 7, rag[3]); r.line(8, 12, 15, 9, rag[2]); r.rect(11, 9, 3, 3, rag[3]); r.rect(12, 10, 1, 1, 0x9a4a40); r.rect(11, 13, 6, 1, ramp(0x8a8078)[3]); r.rect(12, 14, 4, 1, skin[1]); kettle(r, 12.5, 2.4); r.rect(9, 3, 2, 1, STEEL[0]);
    r.poly([[3, 17], [7, 16], [8, 27], [4, 28]], BLUE, { bias: 0.05 }); r.ellipse(6, 28.5, 1.8, 1.8, skin); r.poly([[16, 16], [20, 18], [23, 26], [20, 28]], STEEL); r.ellipse(22, 27.5, 2, 1.8, skin);
    return r;
  },
  /** Перевернутая торговая повозка. */
  cart: () => {
    const r = new Raster(74, 40), cloth = ramp(0xb8a888);
    r.poly([[14, 14], [54, 8], [60, 24], [18, 32]], WOOD, { round: 0.3 }); for (const k of [0, 1, 2]) r.line(16 + k, 19 + k * 5, 56 + k * 2, 13 + k * 5, WOOD[0]); r.line(14, 14, 54, 8, WOOD[4]);
    r.poly([[24, 11], [48, 7], [44, 1], [35, -1], [27, 4]], cloth, { round: 0.6 }); r.line(33, 1, 31, 10, cloth[0]); r.line(41, 0, 43, 8, cloth[0]); r.poly([[36, 3], [40, 2], [39, 8], [35, 8]], DARK);
    const wheel = (x: number, y: number, q: number, broken = false): void => { for (let a = 0; a < 40; a++) { if (broken && a > 27 && a < 34) continue; const t = (a / 40) * Math.PI * 2; for (const d of [0, 1]) r.set(x + Math.cos(t) * (q - d), y + Math.sin(t) * (q - d), WOOD[d ? 1 : 3]); } for (let i = 0; i < 6; i++) { const t = i * 1.05 + 0.3; r.line(x, y, x + Math.cos(t) * (q - 2), y + Math.sin(t) * (q - 2), WOOD[2]); } r.ellipse(x, y, 2, 2, STEEL); };
    wheel(18, 29, 10, true); wheel(52, 28, 10); r.line(58, 20, 73, 37, WOOD[2]); r.line(58, 21, 73, 38, WOOD[0]);
    r.poly([[2, 33], [10, 32], [11, 39.5], [1, 39.5]], WOOD); r.rect(1, 35, 10, 1, WOOD[4]); r.ellipse(66, 37, 4, 2.6, cloth); for (const [x, y] of [[30, 38], [34, 39], [38, 38], [28, 39], [62, 39]]) r.set(x, y, 0xc25a3a);
    // борозды когтей
    for (const k of [0, 3, 6]) r.line(36 + k, 13, 40 + k, 23, DARK);
    return r;
  },
  /** Брошенная застава: частокол, пустая вышка, рваный флажок. */
  post: () => {
    const r = new Raster(96, 62), roof = ramp(0x4c4438);
    for (let i = 0; i < 15; i++) { const x = 2 + i * 6, h = i > 3 && i < 7 ? 8 + i : 24 + ((i * 7) % 5), lean = i === 3 ? 6 : 0; r.poly([[x + lean, 61.5 - h], [x + 2.5 + lean, 58 - h], [x + 5 + lean, 61.5 - h], [x + 5, 61.5], [x, 61.5]], WOOD, { bias: i % 2 ? -0.08 : 0 }); }
    r.rect(44, 45, 48, 2, WOOD[0]); r.rect(44, 44, 48, 1, WOOD[3]);
    for (const x of [58, 80]) { r.rect(x, 16, 4, 46, WOOD[2]); r.rect(x, 16, 1, 46, WOOD[4]); r.rect(x + 3, 16, 1, 46, WOOD[0]); } r.line(61, 60, 80, 32, WOOD[1]); r.line(80, 60, 61, 32, WOOD[1]);
    r.rect(54, 30, 34, 3, WOOD[3]); r.rect(54, 33, 34, 1, WOOD[0]); for (let x = 55; x < 87; x += 4) if (x !== 67 && x !== 71) r.rect(x, 24, 2, 6, WOOD[2]); r.rect(55, 23, 11, 2, WOOD[3]); r.rect(75, 23, 12, 2, WOOD[3]);
    r.poly([[50, 16], [71, 4], [92, 16]], roof); r.rect(50, 16, 42, 1, roof[0]); for (const [x, y] of [[64, 11], [65, 12], [76, 9], [77, 10], [78, 11]]) r.set(x, y, DARK);
    r.rect(70, -1, 1, 7, WOOD[1]); for (let y = 0; y < 5; y++) for (let x = 0; x < 11 - ((y * 3) % 4); x++) r.set(71 + x, y, BLUE[(x + y) % 5 === 0 ? 1 : 2]);
    kettle(r, 34, 55); r.ellipse(24, 58, 4, 4, BLUE); r.rect(24, 55, 1, 7, 0xdfe4f0);
    return r;
  },
  /** Рогатки поперек старой дороги. */
  spikes: () => {
    const r = new Raster(58, 26);
    r.line(2, 14, 56, 12, WOOD[3]); r.line(2, 15, 56, 13, WOOD[2]); r.line(2, 16, 56, 14, WOOD[0]);
    for (let i = 0; i < 6; i++) { const x = 6 + i * 9; for (const s of [-1, 1]) { r.line(x - s * 6, 25, x + s * 6, 2, WOOD[s < 0 ? 2 : 1]); r.line(x - s * 6 + 1, 25, x + s * 6 + 1, 2, WOOD[s < 0 ? 3 : 2]); r.set(x + s * 6, 2, WOOD[4]); } }
    r.poly([[20, 15], [27, 15], [26, 23], [23, 20], [21, 24]], BLUE); sword(r, 50, 8, 16, 2);
    return r;
  },
  /** Людской погост у сторожки: ровные холмики, доски с именами под двускатной крышкой, полевые цветы, низкий плетень. */
  yard: () => {
    const r = new Raster(74, 30), earth = ramp(0x5e4a36), turf = ramp(0x5f7a48);
    for (let i = 0; i < 3; i++) {
      const x = 12 + i * 24, top = 5 + (i % 2) * 2;
      r.rect(x - 1, top, 3, 21 - top, WOOD[2]); r.rect(x - 1, top, 1, 21 - top, WOOD[4]);
      r.rect(x - 4, top + 3, 9, 6, WOOD[3]); r.rect(x - 4, top + 8, 9, 1, WOOD[1]); r.rect(x - 2, top + 5, 5, 1, 0x3a2a1e); r.rect(x - 2, top + 7, 3, 1, 0x3a2a1e);
      r.line(x - 6, top + 3, x, top - 1, WOOD[1]); r.line(x + 1, top - 1, x + 6, top + 3, WOOD[0]);
      r.ellipse(x + 1, 23, 9, 3.6, earth); r.ellipse(x, 21.6, 7, 1.6, turf, { noHi: true });
      for (const [u, c] of [[-4, 0xf0e8d0], [-1, 0xe8b850], [3, 0xa8c0f0]] as const) if ((u + i) % 3 !== 0) { r.set(x + u, 20, c); r.set(x + u, 21, 0x4a6a34); }
    }
    for (let x = 2; x < 72; x += 7) { r.rect(x, 22, 2, 8, WOOD[2]); r.rect(x, 22, 1, 8, WOOD[4]); }
    for (let x = 2; x < 72; x++) { r.set(x, 25 + (Math.floor(x / 7) % 2), WOOD[3]); r.set(x, 27 + (Math.floor(x / 7 + 1) % 2), WOOD[1]); }
    return r;
  },
  /** Верстовой столб Вальмара: тесаный камень, синий щит с башней, черточки верст (0.15.13). */
  mile: () => {
    const r = new Raster(26, 40), stone = ramp(0x8a8678), gold = 0xd8b050;
    r.poly([[5, 8], [13, 2], [21, 8], [22, 38], [4, 38]], stone, { round: 0.4 }); r.poly([[2, 36], [24, 36], [25, 39.5], [1, 39.5]], stone);
    r.poly([[7, 10], [19, 10], [19, 18], [13, 24], [7, 18]], BLUE, { round: 0.3 }); r.line(7, 10, 19, 10, gold); r.line(7, 10, 7, 18, gold); r.line(7, 18, 13, 24, gold); r.line(19, 10, 19, 18, gold); r.line(19, 18, 13, 24, gold);
    r.rect(11, 13, 4, 7, 0xe6e2d2); for (const x of [11, 14]) r.set(x, 12, 0xe6e2d2); r.rect(12, 17, 2, 3, BLUE[0]);
    for (const [y, w] of [[27, 10], [30, 7], [33, 9]] as const) r.rect(8, y, w, 1, stone[0]);
    r.line(18, 25, 20, 32, stone[1]); for (const [x, y] of [[3, 37], [5, 35], [21, 36], [23, 38], [6, 38]]) r.set(x, y, 0x5f7a48);
    return r;
  },
  /** Доска с указами. */
  notice: () => {
    const r = new Raster(40, 42), pap = ramp(0xe0d0a4);
    for (const x of [5, 31]) { r.rect(x, 6, 4, 36, WOOD[2]); r.rect(x, 6, 1, 36, WOOD[4]); r.rect(x + 3, 6, 1, 36, WOOD[0]); } r.poly([[1, 7], [20, 0], [39, 7], [39, 9], [1, 9]], ramp(0x5a4638)); r.rect(4, 10, 32, 21, WOOD[1]); for (const y of [16, 23]) r.rect(4, y, 32, 1, WOOD[0]);
    for (const [x, y, w, h] of [[7, 12, 11, 15], [21, 11, 12, 9], [22, 22, 9, 8]]) { r.rect(x, y, w, h, pap[2]); r.rect(x, y, w, 1, pap[4]); r.rect(x + w - 1, y, 1, h, pap[1]); for (let k = 3; k < h - 2; k += 2) r.rect(x + 2, y + k, w - 4 - (k % 3), 1, 0x6a5844); r.set(x + (w >> 1), y, 0x3a3a44); } r.ellipse(14, 24, 1.8, 1.8, 0xb02a2a); r.rect(31, 27, 1, 3, WOOD[1]);
    return r;
  },
};

/** Кто лежит на дороге к башне; чем ближе к Личу, тем гуще. Порядок вперемежку: стража, искатели, рыцари. */
export const FALLEN = ['guard', 'arms', 'seekerLie', 'banner', 'knight', 'guardLie', 'seeker', 'knightLie'] as const;

/** На дороге: кто стоит или сидит за обочиной и кто лежит у ближнего края. */
export const STAND = ['guard', 'arms', 'seeker', 'banner', 'knight', 'spikes'] as const, LIE = ['seekerLie', 'knightLie', 'guardLie'] as const;

/** Что стоит у дороги от войны (v0.13.20). */
export type WarArt = 'soldier' | 'veteran' | 'cart' | 'post' | 'spikes' | 'notice' | 'yard' | 'mile';

export function fallenKey(scene: Phaser.Scene, id: (typeof FALLEN)[number] | WarArt): string {
  const key = `fallen-${id}`;
  if (!scene.textures.exists(key)) {
    const r = ART[id]().outlined(0x0c0a12);
    canvasTexture(scene, key, r.w, r.h, (p) => { for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const c = r.get(x, y); if (c >= 0) p.px(x, y, c); } });
  }
  return key;
}
export const fallenRasters = (): Raster[] => [...FALLEN, 'soldier', 'veteran', 'cart', 'post', 'spikes', 'notice', 'yard', 'mile'].map((id) => ART[id]().outlined(0x0c0a12));
