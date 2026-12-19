import { lerpColor } from './palette';
import { Raster, ramp } from './spriteKit';
import { rimRight, type SpriteArt } from './battleSprites';

/**
 * Соперники за покерным столом таверны (вид со спины героя — лицом к экрану).
 * Портреты-бюсты 46×46 (+1px обводка = 48×48), в сцене масштаб ×2 → 96×96 (центр 320, 96).
 * Кадр 0 — спокойный; кадр 1 (`*-1`) — «примета блефа»:
 *   npc-wagoner-1 — повязка дёрнулась вверх, здоровый глаз прищурен, бровь подскочила, капля пота;
 *   npc-fisher-1  — прикусил трубку: она задралась, уголёк вспыхнул, дым гуще, бровь опустилась;
 *   npc-seer-1    — пламя свечи вздрогнуло, склонилось и посинело, отсвет на лице стал холодным.
 * Финальные PNG подменят их с теми же ключами и размерами (docs/ASSETS.md).
 */

const P = (base: number) => ramp(base);
const GOLD = P(0xd8a830);
const STEEL = P(0xb8c0cc);

/** Локальный свет точечного источника: тонирование пикселей в радиусе rad. */
function glow(r: Raster, cx: number, cy: number, rad: number, col: number, k: number, skip?: (x: number, y: number) => boolean): void {
  for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) {
    if (!r.has(x, y) || skip?.(x, y)) continue;
    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / rad;
    if (d >= 1) continue;
    const f = k * (1 - d);
    r.set(x, y, lerpColor(r.get(x, y), col, Math.round(f * 8) / 8)); // квантуем, чтобы не плодить тона
  }
}

/** Нижняя кромка закрашенного в столбце x (в пределах y0..y1), −1 если пусто. */
function bottomAt(r: Raster, x: number, y0: number, y1: number): number {
  for (let y = y1; y >= y0; y--) if (r.has(x, y)) return y;
  return -1;
}

// ------------------------------------------------------------------ Одноглазый возница

function wagoner(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const coat = ramp(0x5e3e28, 0xe8b070, 0x1a0c2c);
  const patchC = P(0x5a6a3a);
  const shirt = P(0xc8b48a);
  const scarf = P(0xb05a2a);
  const skin = P(0xc8906a);
  const nose = P(0xc8745e);
  const beard = P(0x8a7c6c);
  const felt = P(0x5a4634);
  const band = P(0x2e2018);
  const wood = P(0x8a5a30);
  const foam = P(0xf0e4c0);
  const strap = 0x24140e;

  // кафтан: широкие сутулые плечи (низ закрыт краем стола)
  r.poly([[2, 46], [3.5, 36], [10, 30.5], [36, 30.5], [42.5, 36], [44, 46]], coat, { round: 0.95, noHi: true, bias: -0.08 });
  r.poly([[18, 30], [28, 30], [23, 41]], shirt, { round: 0.6, bias: -0.1 });
  // лацканы
  r.line(18, 30, 23, 41, coat[0]); r.line(28, 30, 23, 41, coat[0]);
  r.line(17, 31, 22, 42, coat[3]); r.line(29, 31, 24, 42, coat[1]);
  // складки и пуговицы
  r.line(9, 39, 8, 46, coat[1]); r.line(37, 39, 38, 46, coat[0]);
  for (const [bx, by] of [[17, 40], [17, 44], [29, 40], [29, 44]] as const) { r.set(bx, by, GOLD[2]); r.set(bx - 1, by - 1, GOLD[4]); r.set(bx, by + 1, GOLD[0]); }
  // заплата на плече с грубыми стежками
  r.poly([[5, 34.5], [12, 32.5], [13, 38.5], [6.5, 39.5]], patchC, { round: 0.6 });
  for (const [sx, sy] of [[6, 34], [8, 33], [10, 33], [12, 34], [13, 36], [13, 38], [7, 39], [9, 39], [11, 39], [5, 36], [6, 38]] as const) r.paint(sx, sy, 0xd8c8a0);
  // шейный платок с узлом
  r.poly([[15, 27.5], [31, 27.5], [32, 31.5], [23, 33.5], [14, 31.5]], scarf, { round: 0.9 });
  r.poly([[24, 33], [27, 33], [28.5, 40], [25, 38.5]], scarf, { round: 0.7, bias: -0.05 });
  r.ellipse(25.5, 32.6, 2.2, 1.8, scarf, { bias: 0.05 });
  r.line(17, 30, 21, 31, scarf[1]); r.line(29, 30, 27, 31, scarf[1]);

  // уши и голова
  r.ellipse(14.5, 21.5, 2, 2.8, skin, { bias: 0.05 });
  r.ellipse(31.5, 21.5, 2, 2.8, skin, { bias: -0.1 });
  r.set(14, 22, skin[0]); r.set(32, 22, skin[0]);
  r.ellipse(23, 20, 8.5, 9.5, skin);
  // борода: широкая, лохматая, с проседью
  r.poly([[14.8, 21], [17, 24.5], [20, 25.5], [26, 25.5], [29, 24.5], [31.2, 21], [31.6, 27], [29.5, 32], [26, 34.6], [23, 35.2], [20, 34.6], [16.5, 32], [14.4, 27]], beard, { round: 0.9 });
  for (let x = 16; x <= 30; x++) {
    const by = bottomAt(r, x, 30, 36);
    if (by > 0 && x % 2 === 0) r.set(x, by + 1, beard[1]);
  }
  for (const [gx, gy] of [[18, 29], [21, 32], [27, 30], [24, 33], [16, 27], [29, 27]] as const) r.paint(gx, gy, beard[4]);
  for (const [gx, gy] of [[19, 31], [25, 32], [28, 29], [17, 30]] as const) r.paint(gx, gy, beard[0]);
  // рот в бороде
  r.rect(21, 29, 5, 1, 0x3a1a14);
  r.rect(22, 30, 3, 1, 0x9a5a4a);
  // глиняная трубка в углу рта и струйка дыма
  r.line(26, 30, 30, 31, 0xe0d4c0); r.line(26, 31, 29, 32, 0xa89880);
  r.rect(30, 29, 2, 3, 0xd8c8b0); r.set(30, 29, 0xf0e8d8); r.set(31, 31, 0x8a7a68);
  r.set(30, 28, 0xff8a30); r.set(31, 28, 0xc04a20);
  for (const [mx, my, c] of [[31, 26, 0xb8b0b8], [32, 25, 0xa0a0b0], [32, 23, 0x9898a8], [33, 22, 0x8a8aa0]] as const) r.set(mx, my, c);
  // усы
  r.poly([[17.5, 27.6], [23, 26], [28.5, 27.6], [29.8, 30.2], [27, 29], [23, 28.4], [19, 29], [16.2, 30.2]], beard, { round: 0.8, bias: 0.12 });
  r.line(19, 28, 22, 27, beard[4]);
  // нос картошкой, красный от ветра и эля
  r.ellipse(23, 23.2, 2.2, 2.6, nose);
  r.set(22, 25, skin[0]); r.set(24, 25, skin[0]);
  r.paint(18, 24, lerpColor(skin[2], 0xd05050, 0.35)); r.paint(19, 24, lerpColor(skin[2], 0xd05050, 0.25));
  r.paint(28, 24, lerpColor(skin[1], 0xd05050, 0.35));
  // морщины
  r.paint(16, 20, skin[1]); r.paint(16, 21, skin[1]); r.paint(21, 15, skin[1]); r.paint(24, 15, skin[1]);

  // здоровый глаз (слева от зрителя)
  for (let x = 17; x <= 20; x++) r.paint(x, 21, skin[1]);
  if (tell) {
    // прищур: щель и задранная бровь над повязкой
    r.rect(17, 20, 4, 1, 0x2a1810);
    r.set(16, 19, skin[0]); r.set(21, 21, skin[0]);
    r.rect(16, 17, 6, 2, beard[1]);
    for (let x = 16; x <= 21; x += 2) r.set(x, 17, beard[3]);
  } else {
    r.rect(17, 19, 4, 2, 0xece2d0);
    r.set(17, 20, 0xc8b8a8);
    r.rect(19, 19, 2, 2, 0x3a2416);
    r.set(19, 19, 0x6a4a2a); r.set(20, 19, 0xfff4d8);
    r.rect(17, 18, 4, 1, skin[0]);
    r.rect(16, 16, 6, 2, beard[1]);
    for (let x = 16; x <= 21; x += 2) r.set(x, 16, beard[3]);
  }
  // повязка (справа от зрителя) и шрам; в примете — дёргается вверх
  const py = tell ? 19 : 20;
  r.line(30, py - 5, 26, py + 5, 0xa05a50);
  r.line(31, py - 5, 27, py + 5, lerpColor(skin[2], 0xe0a090, 0.4));
  r.line(26, py - 2, 22, 13, strap);
  r.line(30, py, 32, py + 1, strap);
  r.ellipse(27.5, py + 0.5, 3, 2.5, 0x1e120c);
  for (let x = 26; x <= 29; x++) r.set(x, py - 1, 0x4a3226);
  r.set(26, py - 1, 0x7a5a40); r.set(28, py + 2, 0x0e0806);
  r.rect(25, tell ? py - 5 : py - 4, 5, 1, beard[1]);
  if (tell) {
    r.set(29, py - 4, beard[1]); r.set(24, py - 3, beard[0]);
    // капля пота на виске
    r.set(32, 15, 0xe8f6ff); r.set(32, 16, 0xa0d0f0); r.set(33, 16, 0x6a9ac0);
  }

  // шляпа: широкие поля, мятая тулья, лента с пряжкой
  r.ellipse(23, 13, 18, 2.6, felt, { noHi: true, bias: -0.04 });
  for (let x = 6; x <= 40; x++) { const by = bottomAt(r, x, 10, 16); if (by > 13) r.set(x, by, felt[0]); }
  r.poly([[13.5, 12.5], [14, 5], [16.5, 2], [21, 1], [23, 2.6], [25, 1], [29.5, 2], [32, 5], [32.5, 12.5]], felt, { round: 0.9, noHi: true });
  for (let y = 2; y <= 5; y++) r.paint(23, y, felt[0]);
  r.paint(22, 3, felt[3]);
  for (let x = 13; x <= 33; x++) { r.paint(x, 9, band[2]); r.paint(x, 10, band[1]); }
  r.rect(16, 9, 3, 2, GOLD[2]); r.set(16, 9, GOLD[4]); r.set(17, 10, band[0]);
  // тень полей на лбу
  for (let x = 15; x <= 31; x++) { const c = r.get(x, 16); if (c === skin[2] || c === skin[3] || c === skin[4]) r.set(x, 16, skin[1]); }
  // воронье перо за лентой — тень на уютном образе
  r.line(31, 10, 37, 1, 0x1a1420); r.line(32, 10, 38, 2, 0x2a2438);
  for (const [fx, fy] of [[36, 4], [35, 5], [34, 7], [38, 4], [37, 6], [36, 7]] as const) r.set(fx, fy, 0x1a1420);
  r.set(37, 2, 0x4a4a6a); r.set(35, 5, 0x3a3a5a);

  // кружка эля на столе (передний план справа)
  r.poly([[34.5, 37], [41.5, 37], [41.8, 46], [34.2, 46]], wood, { round: 0.85 });
  for (const y of [39, 44]) for (let x = 34; x <= 42; x++) r.paint(x, y, x < 37 ? GOLD[3] : GOLD[1]);
  for (const x of [36, 39]) for (let y = 40; y <= 43; y++) r.paint(x, y, wood[1]);
  r.rect(42, 39, 2, 1, wood[2]); r.rect(43, 40, 1, 4, wood[1]); r.rect(42, 44, 2, 1, wood[0]);
  r.ellipse(38, 36.6, 4.6, 1.8, foam, { noHi: true });
  r.set(35, 37, foam[3]); r.set(36, 38, foam[2]); r.set(40, 38, foam[2]);

  // тёплый отсвет очага справа
  rimRight(r, 3, 36, 0xffb050, 0.35, 10);
  return r;
}

// ------------------------------------------------------------------ Ворожея Мара

function seer(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const shawl = P(0x5e2c62);
  const lining = P(0x2a1430);
  const dress = P(0x2a6a66);
  const skin = P(0xe4bca4);
  const hair = P(0x2e1a2c);
  const wax = P(0xe8dcb0);
  const raven = P(0x2a2234);
  const kohl = 0x1a0c18;
  const iris = 0x3ad0b0;

  // шаль-капюшон
  r.poly([[23, 1], [30, 3], [34.5, 9], [36, 18], [36.5, 25], [41, 31], [44.5, 38], [45, 46], [1, 46], [1.5, 38], [5, 31], [9.5, 25], [10, 18], [11.5, 9], [16, 3]], shawl, { round: 0.95, noHi: true, bias: -0.06 });
  r.ellipse(23, 19, 9.6, 12.2, lining, { noHi: true, bias: -0.42, clip: (_x, y) => y <= 31 });
  // светлая кромка капюшона вокруг тени
  for (let y = 6; y <= 30; y++) for (let x = 1; x < 45; x++) {
    const c = r.get(x, y);
    if (!lining.includes(c)) continue;
    if (shawl.includes(r.get(x - 1, y))) r.set(x - 1, y, shawl[3]);
    if (shawl.includes(r.get(x + 1, y))) r.set(x + 1, y, shawl[1]);
  }
  for (let x = 14; x <= 32; x++) for (let y = 4; y <= 10; y++) if (lining.includes(r.get(x, y)) && shawl.includes(r.get(x, y - 1))) r.set(x, y - 1, shawl[3]);

  // платье в вырезе, шея
  r.poly([[16, 30], [30, 30], [23, 43]], dress, { round: 0.6 });
  r.ellipse(23, 29, 3.4, 3.4, skin, { bias: -0.18, noHi: true });
  // волосы за лицом
  r.poly([[14.5, 12], [23, 9], [31.5, 12], [33, 22], [32.5, 31], [29, 30], [28.5, 20], [17.5, 20], [17, 30], [13.5, 31], [13, 22]], hair, { round: 0.9, noHi: true, bias: -0.15 });
  for (const sx of [15, 31]) for (let y = 22; y <= 30; y += 2) r.paint(sx, y, hair[3]);
  // лицо: узкое, бледное
  r.ellipse(23, 19.5, 6.2, 7.8, skin);
  // пробор и чёлка
  r.poly([[16.5, 13.5], [23, 10.4], [29.5, 13.5], [27, 15], [23, 13.2], [19, 15]], hair, { round: 0.8, noHi: true, bias: -0.1 });
  r.set(23, 11, hair[0]); r.set(21, 12, hair[3]);
  // налобная цепочка с монетами и бирюзой
  for (let x = 16; x <= 30; x++) r.paint(x, Math.round(13 + Math.abs(x - 23) * 0.16), x % 2 ? STEEL[0] : hair[0]);
  for (const cx of [17, 20, 26, 29]) {
    const cy = Math.round(13.5 + Math.abs(cx - 23) * 0.16);
    r.set(cx, cy, STEEL[3]); r.set(cx + 1, cy, STEEL[1]); r.set(cx, cy + 1, STEEL[1]); r.set(cx + 1, cy + 1, STEEL[0]);
  }
  r.ellipse(23.5, 14, 1.7, 1.7, GOLD);
  r.set(23, 14, 0x50e0c0); r.set(23, 13, 0xc0fff0);
  // брови тонкой дугой
  for (const [bx, by] of [[18, 17], [19, 16], [20, 16], [21, 16], [25, 16], [26, 16], [27, 16], [28, 17]] as const) r.set(bx, by, hair[1]);
  // глаза: полуприкрытые, подведённые, с бирюзовым отблеском
  for (const [x0, wing] of [[19, -1], [25, 1]] as const) {
    r.rect(x0 - 1, 19, 5, 1, kohl);
    r.set(wing < 0 ? x0 - 2 : x0 + 4, 18, kohl);
    r.rect(x0, 20, 3, 1, 0xf0e2dc);
    r.set(x0 + 1, 20, iris);
    r.set(wing < 0 ? x0 + 2 : x0, 20, 0x2a8a7a);
    for (let x = x0; x <= x0 + 2; x++) r.set(x, 21, skin[1]);
    r.set(x0 + 1, 18, skin[3]);
  }
  // нос, губы с лукавой полуулыбкой, родинка
  r.set(24, 21, skin[1]); r.set(24, 22, skin[1]); r.set(24, 23, skin[0]); r.set(22, 23, skin[1]);
  r.set(22, 24, 0x9a3a54); r.set(24, 24, 0x9a3a54);
  r.rect(21, 25, 5, 1, 0x7a2240); r.set(26, 24, 0x7a2240);
  r.rect(22, 26, 3, 1, 0xb05068); r.set(22, 26, 0xd07890);
  r.set(27, 23, 0x6a3a3a);
  r.paint(19, 23, lerpColor(skin[2], 0xd06070, 0.3)); r.paint(27, 22, lerpColor(skin[2], 0xd06070, 0.3));
  // серьги-кольца
  for (const ex of [16, 30]) for (const [dx, dy] of [[0, -1], [-1, 0], [-1, 1], [0, 2], [1, 1], [1, 0]] as const) r.set(ex + dx, 24 + dy, dy < 1 ? GOLD[3] : GOLD[1]);
  // бусы и подвеска-полумесяц
  for (let x = 18; x <= 28; x++) r.paint(x, Math.round(30 + ((x - 23) * (x - 23)) / 12), x % 2 === 0 ? GOLD[3] : 0x50c0b0);
  for (const [mx, my, c] of [[23, 33, STEEL[4]], [22, 34, STEEL[3]], [22, 35, STEEL[2]], [23, 36, STEEL[1]], [24, 36, STEEL[0]], [24, 33, STEEL[2]]] as const) r.set(mx, my, c);
  // полы шали поверх платья, вышитая кайма
  r.poly([[9, 29.5], [17, 29.5], [22.5, 46], [3.5, 46]], shawl, { round: 0.8, bias: 0.04 });
  r.poly([[29, 29.5], [37, 29.5], [42.5, 46], [23.5, 46]], shawl, { round: 0.8, bias: -0.06 });
  for (let y = 31; y <= 45; y++) {
    const lx = Math.round(17 + (y - 29.5) * (5.5 / 16.5)), rx = Math.round(29 - (y - 29.5) * (5.5 / 16.5));
    r.set(lx, y, y % 2 ? GOLD[2] : shawl[0]); r.set(rx, y, y % 2 ? GOLD[1] : shawl[0]);
    r.set(lx - 1, y, shawl[1]);
  }
  for (const [sx, sy] of [[8, 39], [36, 36], [13, 43], [31, 42]] as const) {
    r.set(sx, sy, GOLD[3]); r.paint(sx - 1, sy, GOLD[1]); r.paint(sx + 1, sy, GOLD[1]); r.paint(sx, sy - 1, GOLD[1]); r.paint(sx, sy + 1, GOLD[1]);
  }
  // кисти бахромы у плеч
  for (let x = 3; x <= 9; x += 2) { r.set(x, 33 + (x % 4 === 1 ? 1 : 0), shawl[0]); }

  // ворон на плече (слева от зрителя)
  r.ellipse(6, 26.5, 4.2, 3.4, raven, { bias: -0.05 });
  r.poly([[2.5, 27], [0.2, 33], [2.5, 32], [4.5, 29]], raven, { round: 0.4 });
  r.ellipse(8.4, 22.6, 2.6, 2.4, raven);
  r.poly([[10.5, 22], [13.5, 23.2], [10.5, 23.8]], 0x3a3440);
  r.set(11, 22, 0x6a6474);
  r.set(9, 22, 0xffd040); r.set(9, 21, raven[0]);
  for (const [wx, wy] of [[4, 26], [5, 27], [6, 28], [7, 27]] as const) r.paint(wx, wy, raven[3]);
  r.set(6, 30, 0x4a3a2a); r.set(8, 30, 0x4a3a2a);

  // свеча на блюдце (передний план справа)
  r.ellipse(39, 44.6, 5.2, 1.6, GOLD, { noHi: true });
  r.poly([[37, 36], [41, 36], [41, 44], [37, 44]], wax, { round: 0.8 });
  r.set(38, 36, wax[4]); r.set(37, 37, wax[3]); r.set(37, 38, wax[3]); r.set(36, 38, wax[3]); r.set(36, 39, wax[2]);
  r.set(40, 37, wax[1]);
  r.set(39, 35, 0x2a1a10);
  const fl = tell
    ? { o: 0x3a6aff, y: 0x80b0ff, w: 0xe0f0ff, lean: -1 }
    : { o: 0xff9a30, y: 0xffd060, w: 0xfff2b0, lean: 0 };
  const flame: [number, number, number][] = [
    [39, 34, fl.o], [38, 33, fl.o], [40, 33, fl.o], [39, 33, fl.w],
    [38, 32, fl.o], [39, 32, fl.y], [40, 32, fl.o],
    [39 + fl.lean, 31, fl.y], [39 + fl.lean, 30, fl.o],
  ];
  if (tell) flame.push([37, 29, fl.y], [36, 28, fl.o]);
  else flame.push([39, 29, 0xff7020]);
  const isFlame = (x: number, y: number) => flame.some(([fx, fy]) => fx === x && fy === y) || (x >= 36 && x <= 42 && y >= 35);
  // отсвет пламени: тёплый — в спокойном кадре, холодный — в примете
  glow(r, 39, 32, 18, tell ? 0x6080ff : 0xffb050, tell ? 0.5 : 0.38, isFlame);
  for (const [fx, fy, c] of flame) r.set(fx, fy, c);
  return r;
}


// ------------------------------------------------------------------ Рыбак Ерёма

/**
 * Старый рыбак: зюйдвестка из промасленной парусины с крючком на тулье, обветренное лицо, седая борода-шкипер,
 * глиняная трубка, грубый свитер под брезентовой курткой, сеть с поплавком и вяленой рыбой через плечо.
 * Примета блефа (`npc-fisher-1`): прикусил трубку — она задралась, уголёк вспыхнул, клуб дыма гуще, бровь опустилась.
 */
function fisher(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const hat = ramp(0x9a7426, 0xf0d890, 0x1a0c2c);
  const coat = ramp(0x34444e, 0x9ac0c8, 0x140a2a);
  const wool = P(0x8a7a62);
  const skin = P(0xb47a58);
  const nose = P(0xc06a50);
  const beard = P(0xa8a49a);
  const rope = P(0x8a7a5a);
  const clay = P(0x5a3420);
  const fish = P(0x8a8a7a);
  const smoke = [0x8a8490, 0xaaa4b0, 0xccc8d0] as const;

  // брезентовая куртка
  r.poly([[2, 46], [3.5, 36], [10, 30.5], [36, 30.5], [42.5, 36], [44, 46]], coat, { round: 0.95, noHi: true, bias: -0.06 });
  r.line(9, 38, 8, 46, coat[0]); r.line(37, 38, 38, 46, coat[0]);
  for (const [bx, by] of [[30, 40], [30, 44]] as const) { r.set(bx, by, 0x2a2a2a); r.set(bx - 1, by - 1, 0x6a6a6a); }
  // свитер под горло
  r.poly([[15, 28], [31, 28], [32, 33], [23, 35], [14, 33]], wool, { round: 0.9 });
  for (let x = 15; x <= 31; x += 2) r.paint(x, 31, wool[1]);
  // уши, голова
  r.ellipse(14.6, 21, 1.8, 2.6, skin, { bias: 0.05 });
  r.ellipse(31.4, 21, 1.8, 2.6, skin, { bias: -0.1 });
  r.ellipse(23, 20, 8, 9, skin);
  // морщины на лбу и у глаз
  for (const x of [19, 20, 21, 25, 26, 27]) r.paint(x, 14, skin[1]);
  r.paint(16, 19, skin[1]); r.paint(16, 20, skin[1]); r.paint(30, 19, skin[1]); r.paint(30, 20, skin[1]);
  // седая борода-шкипер (без усов над губой — подбородок и скулы)
  r.poly([[14.5, 20], [17, 24], [20, 26.5], [26, 26.5], [29, 24], [31.5, 20], [32.5, 26], [29, 32.5], [23, 35], [17, 32.5], [13.5, 26]], beard, { round: 0.9, bias: 0.04 });
  for (const [x, y] of [[16, 27], [18, 30], [21, 32], [25, 32], [28, 30], [30, 27], [23, 33]] as const) r.paint(x, y, beard[1]);
  for (const [x, y] of [[17, 25], [20, 29], [26, 29], [29, 25]] as const) r.paint(x, y, beard[3]);
  // нос картошкой с румянцем
  r.ellipse(23.5, 21.6, 1.9, 1.7, nose, { bias: 0.08 });
  r.paint(19, 22, lerpColor(skin[2], 0xd05040, 0.3)); r.paint(28, 22, lerpColor(skin[2], 0xd05040, 0.3));
  // брови кустистые, глаза-щёлки с бледной радужкой
  const browDrop = tell ? 1 : 0;
  for (const [x, y] of [[17, 16], [18, 16], [19, 16], [20, 17], [26, 17], [27, 16], [28, 16], [29, 16]] as const) {
    const dy = tell && x > 23 ? browDrop : 0;
    r.set(x, y + dy, beard[3]); r.set(x, y + 1 + dy, beard[1]);
  }
  for (const x0 of [18, 25]) {
    r.rect(x0, 19, 4, 1, 0x2a1810);
    r.set(x0 + 1, 19, 0x8aa8b8); r.set(x0 + 2, 19, tell && x0 > 20 ? 0x2a1810 : 0x5a7888);
    r.rect(x0, 20, 4, 1, skin[1]);
  }
  // зюйдвестка: тулья и широкие поля, задний клапан
  r.poly([[11, 13], [10, 24], [13, 27], [14.5, 17]], hat, { round: 0.6, bias: -0.15 });
  r.poly([[35, 13], [36, 24], [33, 27], [31.5, 17]], hat, { round: 0.6, bias: -0.2 });
  r.poly([[15, 11], [16.5, 5], [20, 2.5], [26, 2.5], [29.5, 5], [31, 11]], hat, { round: 0.95, bias: 0.05 });
  r.ellipse(23, 12, 14.5, 3, hat, { bias: -0.05 });
  for (let x = 16; x <= 30; x++) r.paint(x, 10, hat[0]);
  for (const [x, y] of [[19, 5], [24, 4], [27, 7], [12, 12], [33, 13]] as const) r.paint(x, y, hat[3]);
  // тень полей на лбу
  for (let y = 13; y <= 15; y++) for (let x = 15; x <= 31; x++) {
    const c = r.get(x, y);
    if (skin.includes(c) || c === skin[1]) r.set(x, y, lerpColor(c, 0x1a0c2c, y === 13 ? 0.45 : 0.25));
  }
  // крючок на тулье
  r.set(27, 6, STEEL[4]); r.set(28, 7, STEEL[2]); r.set(28, 8, STEEL[1]); r.set(27, 9, STEEL[1]); r.set(26, 8, STEEL[3]);

  // рот и трубка
  r.rect(21, 25, 4, 1, 0x5a2a20);
  const lift = tell ? -2 : 0;
  r.line(25, 25, 30, 26 + lift / 2, clay[1]);
  r.line(25, 24, 30, 25 + lift / 2, clay[3]);
  const bx = 31, by = Math.round(23 + lift);
  r.rect(bx, by, 3, 4, clay[2]); r.set(bx, by, clay[4]); r.rect(bx + 2, by, 1, 4, clay[0]);
  r.rect(bx, by - 1, 3, 1, tell ? 0xffe080 : 0xe06020);
  if (tell) r.set(bx + 1, by - 1, 0xffffff);
  // дым трубки
  const puff: [number, number][] = tell
    ? [[32, 19], [33, 18], [34, 17], [33, 16], [34, 15], [35, 14], [36, 13], [35, 12], [34, 11], [36, 11], [37, 12], [33, 14], [35, 16]]
    : [[32, 20], [33, 19], [33, 17], [34, 16], [35, 15], [34, 13], [35, 12]];
  puff.forEach(([x, y], i) => r.set(x, y, smoke[i % 3]));

  // сеть через левое плечо с поплавком и вяленой рыбой
  for (let y = 31; y <= 46; y++) for (let x = 2; x <= 16; x++) {
    if (!r.has(x, y)) continue;
    const u = x + y, v = x - y;
    if (((u % 4) + 4) % 4 === 0 || ((v % 4) + 4) % 4 === 0) {
      if (x + (46 - y) * 0.15 < 15) r.set(x, y, (u + v) % 8 === 0 ? rope[2] : rope[0]);
    }
  }
  r.ellipse(8, 38, 2, 2.6, ramp(0xa02a20), { bias: 0.05 });
  r.rect(7, 35, 3, 1, 0xe8e0d0);
  r.set(8, 34, 0x2a1a10);
  r.poly([[11, 40], [16, 39], [19, 41], [16, 43], [11, 42]], fish, { round: 0.6 });
  r.poly([[9, 39], [11, 41], [9, 43]], fish[1]);
  r.set(17, 40, 0x1a1010); r.set(14, 41, fish[3]); r.set(15, 41, fish[3]);

  // тёплый отсвет таверны справа-сверху и огонёк трубки
  rimRight(r, 3, 44, 0xffb060, 0.35, 10);
  glow(r, bx + 1, by - 1, tell ? 9 : 6, 0xffa040, tell ? 0.55 : 0.35);
  return r;
}

// ------------------------------------------------------------------ рука героя с фонарём

/**
 * Рука героя с фонарём — вид от первого лица, входит из левого нижнего угла.
 * 50×42 (+1px обводка = 52×44), в сцене ×3. Цвета рукава — из hero-back (бирюзовый плащ, пелерина-манжета).
 * Кадры hero-hand-lantern / -1 / -2 — мерцание огня.
 */
function heroHand(f: number): Raster {
  const r = new Raster(50, 42);
  const cloak = ramp(0x2a4e62, 0x8ad0d0, 0x140a2a);
  const mantle = ramp(0x3a6c78, 0xa8e0d0, 0x140a2a);
  const glove = P(0x6a4426);
  const iron = P(0x3a3040);
  const glass = [0xff9a30, 0xffd060, 0xfff2b0, 0xffffff] as const;

  // рукав плаща: от края кадра к кулаку
  r.poly([[0, 15], [10, 11], [21, 6.5], [25, 9], [24, 15], [12, 27], [3, 38], [0, 42]], cloak, { round: 0.9, bias: -0.1 });
  for (const [x0, y0, x1, y1] of [[2, 22, 16, 12], [1, 31, 14, 19], [5, 35, 18, 18]] as const) r.line(x0, y0, x1, y1, cloak[0]);
  r.line(2, 21, 15, 11, cloak[3]);
  // манжета-отворот (цвет пелерины)
  r.poly([[17, 7.5], [22, 5.5], [26, 10], [24.5, 15.5], [20, 15]], mantle, { round: 0.8 });
  r.line(18, 8, 21, 15, mantle[0]);
  // кулак в перчатке, сжимающий кольцо фонаря
  r.ellipse(28.5, 9.5, 4.6, 4, glove, { bias: 0.05 });
  for (let y = 7; y <= 12; y += 2) r.paint(31, y, glove[0]);
  r.line(26, 13, 31, 13, glove[0]);
  r.set(32, 8, glove[3]); r.set(30, 6, glove[4]);
  // тёплый отсвет фонаря на перчатке и рукаве
  glow(r, 30, 27, 22, 0xffb050, 0.5);

  // кольцо и дужка
  r.set(29, 14, GOLD[2]); r.set(29, 15, GOLD[1]); r.set(28, 16, GOLD[1]); r.set(30, 16, GOLD[0]);
  // крышка-пирамидка
  r.poly([[26.5, 17], [31.5, 17], [35, 21], [23, 21]], iron, { round: 0.6 });
  r.rect(22, 21, 15, 1, GOLD[2]); r.set(22, 21, GOLD[3]); r.set(36, 21, GOLD[0]);
  // корпус: стойки и стёкла
  const flick = [0, 1, -1][f];
  for (let y = 22; y <= 33; y++) {
    for (let x = 23; x <= 35; x++) {
      const post = x === 23 || x === 29 || x === 35;
      if (post) { r.set(x, y, x === 35 ? iron[0] : iron[x === 23 ? 3 : 2]); continue; }
      const d = Math.hypot(x - 29, (y - 28.5) * 0.8);
      r.set(x, y, d < 2.5 + flick * 0.4 ? glass[2] : d < 4.5 ? glass[1] : glass[0]);
    }
  }
  r.rect(23, 26, 13, 1, iron[1]);
  // огонёк: кадр мерцания
  const fx = 29 + flick, tip = f === 1 ? 24 : f === 2 ? 26 : 25;
  for (let y = tip; y <= 30; y++) r.set(y < 28 ? fx : 29, y, glass[3]);
  r.set(28, 29, glass[3]); r.set(30, 29, glass[3]); r.set(fx, tip - 1, glass[2]);
  // донце
  r.rect(22, 34, 15, 1, GOLD[2]); r.set(22, 34, GOLD[3]);
  r.rect(24, 35, 11, 1, GOLD[0]);
  r.rect(26, 36, 7, 1, iron[0]);
  return r;
}

/** Портреты соперников покера: npc-wagoner, npc-wagoner-1, npc-seer, npc-seer-1, npc-fisher, npc-fisher-1 (48×48 с обводкой); рука героя hero-hand-lantern(-1/-2) 52×44. */
export function pokerSprites(): SpriteArt[] {
  return [
    { key: 'hero-hand-lantern', raster: heroHand(0).outlined() },
    { key: 'hero-hand-lantern-1', raster: heroHand(1).outlined() },
    { key: 'hero-hand-lantern-2', raster: heroHand(2).outlined() },
    { key: 'npc-wagoner', raster: wagoner(false).outlined() },
    { key: 'npc-wagoner-1', raster: wagoner(true).outlined() },
    { key: 'npc-seer', raster: seer(false).outlined() },
    { key: 'npc-seer-1', raster: seer(true).outlined() },
    { key: 'npc-fisher', raster: fisher(false).outlined() },
    { key: 'npc-fisher-1', raster: fisher(true).outlined() },
  ];
}
