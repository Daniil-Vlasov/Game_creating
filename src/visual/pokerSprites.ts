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

// ================================================================== завсегдатаи таверн (v0.9)
// Общий набор приёмов: бюст (плечи), голова с ушами, глаза 3×2, тень от головного убора, отсвет очага справа.
// Различие — силуэтом: головной убор/причёска и предмет у плеча или груди. Кадр 1 — одно крупное изменение.

type Pt = [number, number];
const INK = 0x2a1810;

/** Плечи-бюст: верх на y=top, полуширина у шеи hw, наклон плеча до y=36 к краям ex..46-ex. */
function bust(r: Raster, col: ReturnType<typeof ramp>, top = 30.5, hw = 13, ex = 2.5, bias = -0.06): void {
  r.poly([[ex - 0.5, 46], [ex + 1, 36], [23 - hw, top], [23 + hw, top], [45 - ex, 36], [46.5 - ex, 46]], col, { round: 0.95, noHi: true, bias });
}

/** Голова с ушами: овал (cx, cy, rx, ry); уши на уровне ey (не рисуются, если ear = 0). */
function head(r: Raster, skin: ReturnType<typeof ramp>, cx = 23, cy = 20, rx = 8, ry = 9, ear = 2, ey = cy + 1): void {
  if (ear > 0) {
    r.ellipse(cx - rx + 0.4, ey, ear, ear * 1.4, skin, { bias: 0.05 });
    r.ellipse(cx + rx - 0.4, ey, ear, ear * 1.4, skin, { bias: -0.1 });
    r.set(cx - rx, ey + 1, skin[0]); r.set(cx + rx, ey + 1, skin[0]);
  }
  r.ellipse(cx, cy, rx, ry, skin);
}

/** Глаз 3×2: ресницы-верх тёмные, ниже — белок и радужка; look −1/0/1 — куда смотрит. */
function eye(r: Raster, x0: number, y: number, iris: number, look = 0, white = 0xece2d0): void {
  r.rect(x0, y, 3, 1, INK);
  r.rect(x0, y + 1, 3, 1, white);
  const ix = x0 + 1 + look;
  r.set(ix, y + 1, iris);
  r.set(ix, y, lerpColor(iris, INK, 0.5));
}

/** Бровь из 3–4 пикселей: dy — наклон внутреннего края (−1 вверх, 1 вниз). */
function brow(r: Raster, x0: number, y: number, len: number, col: number, inner: 'l' | 'r', dy = 0): void {
  for (let i = 0; i < len; i++) {
    const t = inner === 'l' ? (len - 1 - i) / (len - 1) : i / (len - 1);
    r.set(x0 + i, y + Math.round(dy * (1 - t)), col);
  }
}

/** Затенить кожу под козырьком/полями: строки y0..y1, сильнее у края. */
function brimShadow(r: Raster, skin: ReturnType<typeof ramp>, y0: number, y1: number, x0 = 12, x1 = 34): void {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const c = r.get(x, y);
    if (skin.includes(c)) r.set(x, y, skin[Math.max(0, skin.indexOf(c) - (y === y0 ? 2 : 1))]);
  }
}

/** Румянец: смешать кожу с красным в пятне. */
function blush(r: Raster, cx: number, cy: number, w: number, k: number, col = 0xd05050): void {
  for (let x = cx; x < cx + w; x++) r.paint(x, cy, lerpColor(r.get(x, cy), col, k));
}

/** Тёплый отсвет очага таверны справа (как у трёх принятых портретов). */
function hearth(r: Raster, y0 = 3, y1 = 44): void {
  rimRight(r, y0, y1, 0xffb050, 0.35, 10);
}

// ------------------------------------------------------------------ Мельничиха Груня

/** Платок с «ушками» узла на макушке, мука на щеках и руках, засученные рукава, васильковый передник.
 *  Примета: щёки пятнами краснеют сквозь муку, с платка сыплется облачко муки. */
function miller(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const cloth = ramp(0xe4ddd0, 0xffffff, 0x2a1c3c);
  const skin = P(0xe0a080);
  const dress = P(0xb07a5a);
  const apron = P(0x4a6ad0);
  const flour = 0xf6f0e4;

  // дородные плечи, платье
  r.poly([[0, 46], [1, 37], [8, 30], [38, 30], [45, 37], [46, 46]], dress, { round: 0.95, noHi: true, bias: -0.04 });
  // передник с нагрудником и лямками
  r.poly([[15, 33], [31, 33], [33, 46], [13, 46]], apron, { round: 0.7, bias: 0.02 });
  r.line(15, 33, 12, 29, apron[1]); r.line(31, 33, 34, 29, apron[1]);
  r.line(16, 33, 13, 29, apron[3]); r.line(30, 33, 33, 29, apron[2]);
  for (let x = 16; x <= 30; x += 2) r.set(x, 34, apron[4]);
  // руки, сложенные на столе: засученные рукава у краёв, предплечья в муке тянутся к середине
  r.poly([[3, 40.5], [22, 40.5], [24, 43], [22, 46], [3, 46]], skin, { round: 0.5, bias: 0.06 });
  r.poly([[43, 41.5], [25, 41.5], [23, 44], [25, 46.5], [43, 46.5]], skin, { round: 0.5, bias: -0.04 });
  for (const x of [20, 26]) for (let y = 42; y <= 45; y++) r.paint(x, y, skin[1]);
  for (const s of [-1, 1] as const) {
    r.poly([[23 + s * 13, 39.5], [23 + s * 18, 39.5], [23 + s * 19, 46], [23 + s * 12, 46]], cloth, { round: 0.6, bias: s < 0 ? 0.06 : -0.08 });
    for (let y = 40; y <= 45; y += 2) r.paint(23 + s * 12.5, y, cloth[1]);
  }
  const dust = (x: number, y: number) => r.paint(x, y, lerpColor(r.get(x, y), flour, 0.55));
  for (const [x, y] of [[14, 42], [15, 42], [15, 43], [16, 43], [29, 43], [30, 43], [30, 44], [31, 44]] as const) dust(x, y);
  // платок: обхватывает голову и щёки
  r.ellipse(23, 18, 11.2, 11.6, cloth, { bias: 0.02 });
  r.poly([[13, 22], [33, 22], [31, 30], [15, 30]], cloth, { round: 0.9, noHi: true, bias: -0.1 });
  // лицо — круглое
  r.ellipse(23, 21.5, 7.8, 8, skin);
  // кромка платка по лбу
  for (let x = 15; x <= 31; x++) { const y = Math.round(14.5 + Math.abs(x - 23) * 0.12); r.set(x, y, cloth[3]); r.set(x, y + 1, cloth[1]); }
  // узел-«ушки» на макушке
  r.poly([[21.5, 8.5], [14, 3], [15, 0.5], [19, 1], [23.5, 6.5]], cloth, { round: 0.7, bias: 0.05 });
  r.poly([[24.5, 8.5], [32, 3], [31, 0.5], [27, 1], [22.5, 6.5]], cloth, { round: 0.7, bias: -0.08 });
  r.ellipse(23, 8, 2.8, 2.4, cloth, { bias: -0.05 });
  r.line(16, 2, 20, 5, cloth[1]); r.line(30, 2, 26, 5, cloth[1]);
  // брови, глаза
  brow(r, 17, 17, 4, 0x8a5a3a, 'r'); brow(r, 25, 17, 4, 0x8a5a3a, 'l');
  eye(r, 18, 19, 0x4a6ad0); eye(r, 25, 19, 0x4a6ad0);
  // нос пуговкой, улыбка
  r.set(23, 22, skin[1]); r.set(22, 23, skin[1]); r.set(24, 23, skin[0]);
  r.rect(21, 25, 5, 1, 0x8a3a3a); r.set(20, 24, 0x8a3a3a); r.set(26, 24, 0x8a3a3a);
  r.rect(22, 26, 3, 1, 0xc0605a);
  // подбородок второй
  for (let x = 19; x <= 27; x++) r.paint(x, 28, skin[1]);
  // румянец и мука на щеках
  if (tell) {
    // пятна красноты сквозь муку
    for (const cx of [16, 26]) { blush(r, cx, 22, 5, 0.6, 0xe03838); blush(r, cx, 23, 5, 0.65, 0xe03838); blush(r, cx + 1, 24, 3, 0.5, 0xe03838); }
    for (const [x, y] of [[16, 21], [17, 21], [29, 21], [30, 22]] as const) dust(x, y);
  } else {
    for (const cx of [17, 26]) blush(r, cx, 23, 3, 0.2);
    for (const [x, y] of [[16, 22], [17, 22], [17, 23], [28, 22], [29, 22], [29, 23]] as const) dust(x, y);
  }
  if (tell) {
    // облачко муки, слетающее с платка
    const puff = ramp(0xf0ece4, 0xffffff, 0x8a8098);
    r.ellipse(34.5, 5, 3.8, 3, puff, { noHi: true });
    r.ellipse(39.5, 8, 3, 2.6, puff, { noHi: true });
    r.ellipse(38.5, 3, 2.6, 2.2, puff, { noHi: true });
    r.ellipse(10, 4, 2.6, 2.2, puff, { noHi: true });
  }
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Кузнец Тихон

/** Бритая голова, очки-заслонки на лбу, плечи шире кадра, прожжённый кожаный фартук, рыжий отсвет горна.
 *  Примета: очки опущены на глаза — стёкла вспыхивают красным. */
function smith(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const skin = ramp(0xb87a54, 0xffc080, 0x2a1020);
  const leather = P(0x5e3a22);
  const strap = P(0x3a2418);
  const brass = P(0xb08838);
  const beard = P(0x3a2a22);

  // могучие плечи за край кадра
  r.poly([[-1, 46], [-1, 33], [6, 28.5], [40, 28.5], [47, 33], [47, 46]], skin, { round: 0.95, noHi: true, bias: -0.1 });
  // ключицы и грудные мышцы
  r.line(10, 31, 19, 33, skin[1]); r.line(36, 31, 27, 33, skin[1]);
  r.line(6, 36, 9, 40, skin[1]); r.line(40, 36, 37, 40, skin[1]);
  // фартук с нагрудником и лямками
  r.poly([[12, 33], [34, 33], [37, 46], [9, 46]], leather, { round: 0.7, bias: 0.02 });
  for (let x = 12; x <= 34; x++) r.paint(x, 33, leather[3]);
  r.poly([[11, 28], [15, 28], [16, 34], [12, 34]], strap, { round: 0.4 });
  r.poly([[31, 28], [35, 28], [34, 34], [30, 34]], strap, { round: 0.4 });
  for (const [x, y] of [[13, 35], [33, 35]] as const) { r.set(x, y, brass[3]); r.set(x + 1, y, brass[1]); }
  // прожжённые дыры с оплавленным краем
  for (const [x, y] of [[19, 39], [28, 42], [24, 37]] as const) { r.set(x, y, 0x1a0c0c); r.set(x + 1, y, 0x1a0c0c); r.set(x, y - 1, leather[3]); r.set(x + 1, y + 1, leather[0]); }
  r.line(17, 44, 21, 44, leather[3]); r.line(26, 38, 30, 38, leather[1]);
  // толстая шея
  r.poly([[17, 24], [29, 24], [31, 30], [15, 30]], skin, { round: 0.8, bias: -0.15 });
  // голова — крупная, бритая
  head(r, skin, 23, 17, 9.2, 10.2, 2.2, 19);
  // блик на макушке и щетина
  r.set(19, 10, skin[4]); r.set(20, 9, skin[4]); r.set(21, 9, skin[4]);
  for (let x = 16; x <= 30; x++) for (let y = 21; y <= 27; y++) {
    const c = r.get(x, y);
    if (!skin.includes(c)) continue;
    const dx = Math.abs(x - 23);
    if ((y >= 24 && dx <= 7) || (dx >= 6 && y >= 21)) r.set(x, y, lerpColor(c, beard[2], 0.45));
  }
  // тяжёлые брови, глаза
  const ey = 17;
  if (!tell) {
    r.rect(17, ey - 2, 5, 1, beard[1]); r.rect(25, ey - 2, 5, 1, beard[1]); r.set(21, ey - 1, beard[1]); r.set(25, ey - 1, beard[1]);
    eye(r, 18, ey, 0x4a3020); eye(r, 25, ey, 0x4a3020);
  }
  // нос с горбинкой, рот твёрдой чертой
  r.set(23, 19, skin[3]); r.set(24, 20, skin[1]); r.set(22, 21, skin[1]); r.rect(23, 21, 2, 1, skin[0]);
  r.rect(20, 23, 7, 1, 0x4a2018); r.set(21, 24, skin[1]); r.set(25, 24, skin[1]);
  // очки-заслонки: ремень и два стекла в латунных оправах
  const gy = tell ? ey + 1 : 10;
  for (let x = 14; x <= 32; x++) { r.paint(x, gy - 1, strap[1]); r.paint(x, gy, strap[2]); r.paint(x, gy + 1, strap[0]); }
  for (const gx of [19, 27]) {
    r.ellipse(gx, gy, 3.6, 3.4, brass, { bias: 0.05 });
    const glass = tell ? ramp(0xd02010, 0xffe0a0, 0x3a0810) : ramp(0x3a4a50, 0xc0e0e0, 0x140a20);
    r.ellipse(gx, gy, 2.4, 2.2, glass, { bias: tell ? 0.25 : 0.1 });
    r.set(Math.floor(gx) - 1, gy - 1, tell ? 0xffffff : 0xd0f0f0);
  }
  r.rect(22, gy, 2, 1, brass[2]);
  if (tell) {
    // красные стёкла отбрасывают свет на скулы и лоб
    glow(r, 19.5, ey + 1.5, 7, 0xff3020, 0.4, (x, y) => Math.abs(y - (ey + 1)) <= 2 && x > 15 && x < 31);
    glow(r, 26.5, ey + 1.5, 7, 0xff3020, 0.4, (x, y) => Math.abs(y - (ey + 1)) <= 2 && x > 15 && x < 31);
    r.rect(17, 13, 5, 1, beard[1]); r.rect(25, 13, 5, 1, beard[1]);
  }
  // рыжий отсвет горна снизу-слева и тёплый справа
  glow(r, 0, 46, 26, 0xff7020, 0.2);
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Гусляр Ясь

/** Русые кудри, вишнёвый колпак набок с бубенцом на кончике, гусли-крылья у груди, нахальная улыбка.
 *  Примета: улыбка шире, зубы прикусили губу, бубенец замер (в кадре 0 — звенит). */
function gusler(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const shirt = P(0xe0d4b8);
  const trim = P(0xb02838);
  const skin = P(0xe8b490);
  const hair = P(0xb08850);
  const cap = ramp(0xa01e3c, 0xffc0a0, 0x1a0c2c);
  const wood = ramp(0xb07838, 0xffe0a0, 0x2a1020);

  // рубаха-косоворотка с вышитой каймой
  bust(r, shirt, 31, 11, 4, -0.02);
  r.poly([[20, 30], [26, 30], [25, 38], [21, 38]], trim, { round: 0.5 });
  for (let y = 31; y <= 37; y += 2) r.set(23, y, GOLD[3]);
  // кудри: копна за лицом
  for (const [cx, cy, rr] of [[14.5, 17, 3.4], [31.5, 17, 3.4], [14, 22.5, 3], [32, 22.5, 3], [15.5, 27, 2.6], [30.5, 27, 2.6]] as const) r.ellipse(cx, cy, rr, rr, hair);
  head(r, skin, 23, 20, 7.5, 8.6, 0);
  // чёлка-завитки
  for (const [cx, cy] of [[17, 13], [20.5, 12], [24.5, 12], [28.5, 13]] as const) r.ellipse(cx, cy, 2.6, 2.2, hair);
  for (const [x, y] of [[17, 14], [21, 13], [25, 13], [29, 14], [14, 19], [32, 19], [14, 24], [31, 24]] as const) r.paint(x, y, hair[1]);
  // колпак набок: основание на макушке, мягкий конус свисает вправо к плечу
  r.ellipse(22, 10.5, 9.4, 3, cap, { bias: 0.08 });
  r.poly([[13.5, 10], [16, 4], [22, 1], [29, 1.5], [35, 4], [40, 9], [41.5, 15], [39.5, 15.5], [36, 10], [31, 8], [30, 11]], cap, { round: 0.85, bias: 0.04 });
  for (let x = 13; x <= 31; x++) { r.paint(x, 11, cap[0]); r.paint(x, 12, x % 2 ? trim[1] : GOLD[1]); }
  r.line(23, 2, 35, 6, cap[3]);
  // бубенец на кончике
  r.ellipse(40.5, 17.5, 2.2, 2.2, GOLD);
  r.set(40, 19, 0x3a2010); r.set(41, 19, 0x3a2010);
  if (!tell) {
    // звенит: короткие золотые штрихи
    r.line(43, 15, 44, 14, GOLD[3]); r.line(43, 19, 44, 20, GOLD[3]); r.line(36, 19, 37, 20, GOLD[3]);
  }
  // брови вскинуты, глаза с хитринкой
  brow(r, 17, 16, 4, hair[0], 'r', -1); brow(r, 26, 16, 4, hair[0], 'l', -1);
  eye(r, 18, 18, 0x3a7ab0, 1); eye(r, 25, 18, 0x3a7ab0, 1);
  r.set(23, 21, skin[1]); r.set(22, 22, skin[1]); r.set(23, 22, skin[0]);
  blush(r, 17, 22, 2, 0.25); blush(r, 28, 22, 2, 0.25);
  if (tell) {
    // широкий оскал: верхние зубы прикусили нижнюю губу
    r.rect(19, 24, 9, 1, 0x5a1a1a); r.set(18, 23, 0x5a1a1a); r.set(28, 23, 0x5a1a1a);
    r.rect(20, 25, 7, 1, 0xf4ecdc); r.set(23, 25, 0xc8bca8);
    r.rect(21, 26, 5, 1, 0xc0505a);
  } else {
    // нахальная кривая улыбка
    r.rect(20, 25, 5, 1, 0x6a2a2a); r.set(25, 24, 0x6a2a2a); r.set(26, 23, 0x6a2a2a);
    r.rect(21, 26, 3, 1, skin[1]);
  }
  // гусли-крылья, прижатые к груди
  r.poly([[9, 46], [10, 38], [15, 33.5], [24, 32.5], [33, 36], [36, 41], [36, 46]], wood, { round: 0.7, bias: 0.06 });
  r.poly([[13, 46], [14, 40], [18, 37], [25, 36.5], [31, 39.5], [32, 46]], ramp(0x6a3a1a), { round: 0.4, bias: -0.1 });
  for (const x of [16, 19, 22, 25, 28]) r.line(x, 46, x + 2, 36 + Math.abs(x - 22) * 0.3, 0xe8dcc0);
  r.line(10, 38, 15, 34, wood[4]); r.ellipse(24, 34.5, 1.4, 1, GOLD);
  // пальцы на струнах
  r.ellipse(11, 43, 2.2, 2, skin); r.ellipse(34, 42, 2.2, 2, skin);
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Вдова Агафья

/** Худая, чёрная вуаль на высоком гребне — силуэт пиком; бледные губы; траурная брошь с прядью волос.
 *  Примета: вуаль колышется, под ней блестят глаза; пальцы ложатся на брошь. */
function widow(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const veil = ramp(0x2e2638, 0x9a8ab0, 0x0a0410);
  const dress = ramp(0x221c28, 0x8a7a98, 0x08040c);
  const skin = ramp(0xdcc0b4, 0xfff0e0, 0x3a2a4a);
  const comb = P(0x1a1420);
  const hair = P(0x3a2e34);

  // узкие плечи в чёрном платье
  bust(r, dress, 32, 8, 5, -0.04);
  // вуаль: от гребня-пика до плеч
  const flap = tell ? 1.5 : 0;
  r.poly([[23, -0.5], [27, 4], [31, 10], [33, 18], [35 + flap, 27], [40 + flap, 34], [43 + flap * 1.5, 41], [37, 39], [33, 33],
    [13, 33], [9, 39], [3 - flap * 1.5, 41], [6 - flap, 34], [11 - flap, 27], [13, 18], [15, 10], [19, 4]], veil, { round: 0.95, noHi: true, bias: -0.05 });
  // зубцы гребня проступают под вуалью
  for (const [x, y] of [[20, 3], [23, 1], [26, 3]] as const) { r.set(x, y, comb[3]); r.set(x, y + 1, comb[2]); }
  // гладкие волосы с пробором
  r.ellipse(23, 15, 7.4, 6, hair, { noHi: true, bias: -0.1 });
  // узкое бледное лицо
  r.ellipse(23, 20, 6, 8.2, skin);
  r.poly([[18, 13], [23, 11], [28, 13], [27, 14.5], [23, 13], [19, 14.5]], hair, { round: 0.7, noHi: true });
  // впалые щёки
  for (const x of [18, 28]) { r.paint(x, 22, skin[1]); r.paint(x, 23, skin[1]); }
  // тонкие брови домиком, глаза
  brow(r, 18, 16, 3, hair[0], 'r', -1); brow(r, 25, 16, 3, hair[0], 'l', -1);
  if (tell) {
    eye(r, 18, 18, 0x6a8ab0); eye(r, 25, 18, 0x6a8ab0);
    r.set(19, 19, 0xffffff); r.set(26, 19, 0xffffff);
    r.set(18, 20, 0xa0c8f0); r.set(27, 20, 0xa0c8f0);
  } else {
    // опущенные веки
    for (const x0 of [18, 25]) { r.rect(x0, 18, 3, 1, skin[1]); r.rect(x0, 19, 3, 1, INK); }
  }
  r.set(23, 21, skin[1]); r.set(23, 22, skin[1]); r.set(22, 23, skin[0]);
  // бледные поджатые губы
  r.rect(21, 25, 5, 1, 0xa88890); r.set(22, 26, 0xc8a8b0); r.set(23, 26, 0xc8a8b0);
  // кружевная кромка вуали по лицу
  for (let y = 9; y <= 31; y++) for (let x = 12; x <= 34; x++) {
    if (!veil.includes(r.get(x, y))) continue;
    if (!veil.includes(r.get(x + 1, y)) && x < 23 && r.has(x + 1, y)) r.set(x, y, y % 2 ? veil[3] : veil[2]);
    if (!veil.includes(r.get(x - 1, y)) && x > 23 && r.has(x - 1, y)) r.set(x, y, y % 2 ? veil[2] : veil[1]);
  }
  // высокий ворот
  r.poly([[18, 28], [28, 28], [29, 33], [17, 33]], dress, { round: 0.7, bias: 0.05 });
  for (let x = 18; x <= 28; x += 2) r.set(x, 28, dress[4]);
  // траурная брошь: серебряный овал с прядью волос
  r.ellipse(23, 36, 3.2, 3.6, STEEL, { bias: 0.05 });
  r.ellipse(23, 36, 1.8, 2.2, P(0x6a4a30));
  r.set(22, 35, 0xa07848); r.set(23, 37, 0x3a2418);
  if (tell) {
    // худые пальцы ложатся на брошь
    r.poly([[27, 34], [33, 35], [34, 40], [28, 39.5], [25, 37.5]], skin, { round: 0.7, bias: -0.05 });
    for (const y of [35, 37]) r.line(26, y, 31, y + 1, skin[1]);
  }
  hearth(r, 3, 44);
  return r;
}

// ------------------------------------------------------------------ Могильщик Сыч

/** Сутулый старик: голова ушла в плечи, ушанка с опущенными ушами, шарф до носа, совиные глаза, лопата лезвием над плечом.
 *  Примета: глаза распахиваются шире, с лезвия осыпается комок земли. */
function digger(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const coat = ramp(0x4a4238, 0xb0a080, 0x140a20);
  const fur = P(0x8a7258);
  const hat = P(0x4a3a30);
  const scarf = ramp(0x8a3a30, 0xffc0a0, 0x1a0c2c);
  const skin = P(0xb89a80);
  const clay = P(0x8a6440);
  const iron = P(0x7a8088);
  const shaft = P(0x7a5230);

  // черенок лопаты из-за левого плеча, лезвие над плечом
  r.poly([[9, 27], [11, 27], [15, 46], [12, 46]], shaft, { round: 0.5 });
  r.poly([[3, 10], [11, 9], [12, 21], [8, 26], [4, 22]], iron, { round: 0.7, bias: 0.05 });
  r.rect(8, 25, 3, 3, shaft[1]);
  // налипшая глина на лезвии
  const clump = tell ? [[5, 18], [6, 19], [7, 19], [6, 20]] : [[5, 18], [6, 19], [7, 19], [6, 20], [4, 20], [5, 21], [6, 22], [7, 21]];
  for (const [x, y] of clump) r.set(x, y, (x + y) % 3 ? clay[2] : clay[1]);
  r.line(4, 10, 10, 10, iron[4]);
  if (tell) {
    // падающий комок
    r.ellipse(6, 30.5, 1.8, 1.6, clay);
    r.set(4, 27, clay[1]); r.set(8, 27, clay[1]);
  }
  // сутулые плечи — высоко, голова «утонула»
  r.poly([[0, 46], [1, 34], [7, 27], [16, 24.5], [30, 24.5], [39, 27], [45, 34], [46, 46]], coat, { round: 0.95, noHi: true, bias: -0.04 });
  r.line(23, 34, 23, 46, coat[0]); for (const y of [37, 42]) r.set(24, y, 0x2a2a2a);
  // голова
  head(r, skin, 23, 21, 7.4, 7.6, 0);
  // ушанка: меховая опушка, уши опущены до шарфа
  r.poly([[13, 16], [14.5, 30], [18, 30], [17.5, 18]], fur, { round: 0.6, bias: 0.02 });
  r.poly([[33, 16], [31.5, 30], [28, 30], [28.5, 18]], fur, { round: 0.6, bias: -0.1 });
  r.ellipse(23, 10.5, 10.6, 7.6, hat, { bias: 0.02 });
  r.poly([[12.5, 12.5], [33.5, 12.5], [32.5, 17.5], [13.5, 17.5]], fur, { round: 0.9, bias: 0.05 });
  for (let x = 14; x <= 32; x += 2) r.set(x, 17, fur[1]);
  r.set(15, 30, fur[0]); r.set(30, 30, fur[0]);
  r.line(17, 6, 27, 5, hat[3]);
  brimShadow(r, skin, 18, 18);
  // круглые совиные глаза
  const er = tell ? 2.6 : 2;
  for (const cx of [19.5, 26.5]) {
    r.ellipse(cx, 21, er + 0.8, er + 0.8, skin[0]);
    r.ellipse(cx, 21, er, er, 0xe8dca0);
    r.rect(Math.floor(cx), 20, 1, 2, INK); if (!tell) r.set(Math.floor(cx) - 1, 20, INK);
    r.set(Math.floor(cx) - 1, 19, 0xffffff);
  }
  r.set(23, 22, skin[1]);
  // шарф до носа
  r.poly([[13.5, 23], [32.5, 23], [33.5, 30], [23, 32], [12.5, 30]], scarf, { round: 0.85, bias: 0.04 });
  for (let x = 13; x <= 33; x++) { r.paint(x, 26, scarf[1]); r.paint(x, 27, 0xc8b070); r.paint(x, 28, scarf[1]); }
  r.poly([[27, 30], [32, 30], [33, 40], [28, 40]], scarf, { round: 0.6, bias: -0.06 });
  r.line(28, 34, 32, 34, 0xc8b070); r.line(28, 39, 33, 39, scarf[0]);
  // нос торчит над шарфом
  r.ellipse(23, 23.5, 1.6, 1.4, skin, { bias: 0.1 });
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Травница Купава

/** Девушка: венок из сухоцветов и полыни, две косы бубликами у ушей, веснушки, пучок трав за поясом.
 *  Примета: венок съезжает набок, падает лепесток, она дует на чёлку. */
function herbwife(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const dress = P(0x5a8a48);
  const shirt = P(0xe8dcc0);
  const skin = P(0xeab894);
  const hair = P(0xb06a32);
  const leaf = P(0x7a9a5a);
  const sage = P(0x9aa890);

  // рубаха и сарафан
  bust(r, shirt, 30, 11, 3.5, -0.02);
  r.poly([[13, 35], [17, 33], [29, 33], [33, 35], [35, 46], [11, 46]], dress, { round: 0.8, bias: 0.02 });
  r.line(17, 33, 16, 46, dress[0]); r.line(29, 33, 30, 46, dress[0]);
  // пучок трав за поясом
  r.rect(11, 42, 24, 2, P(0x8a5a30)[1]);
  for (const [x, y, c] of [[30, 41, leaf[2]], [31, 40, leaf[3]], [32, 39, sage[3]], [33, 38, sage[2]], [31, 39, leaf[1]], [34, 40, 0xc070c0], [33, 41, leaf[2]], [32, 42, leaf[1]]] as const) r.set(x, y, c);
  r.line(29, 44, 35, 37, leaf[1]);
  // косы-бублики у ушей
  for (const cx of [14.5, 31.5]) {
    r.ellipse(cx, 22.5, 3.6, 3.6, hair, { bias: cx < 23 ? 0.06 : -0.06 });
    r.ellipse(cx, 22.5, 1.2, 1.2, hair[0]);
    r.set(cx - 2, 21, hair[3]);
  }
  r.poly([[20, 26], [26, 26], [27, 32], [19, 32]], skin, { round: 0.6, bias: -0.2 });
  head(r, skin, 23, 20, 7.8, 9, 0);
  // волосы с пробором и чёлкой
  r.poly([[15.5, 18], [16, 13], [19.5, 10.5], [23, 10], [26.5, 10.5], [30, 13], [30.5, 18], [28.5, 14.5], [23, 13], [17.5, 14.5]], hair, { round: 0.8, bias: 0.04 });
  if (tell) {
    // прядь чёлки взлетела от выдоха
    r.line(20, 13, 20, 10, hair[3]); r.line(21, 13, 22, 10, hair[2]); r.set(22, 9, hair[2]);
  } else {
    r.line(19, 14, 21, 16, hair[1]); r.line(20, 14, 22, 16, hair[2]);
  }
  // венок: листья полыни и сухоцветы по дуге
  const tilt = tell ? 1 : 0;
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * (1.05 - i * 0.11);
    const x = 23 - tilt * 2 + Math.cos(a) * 10.5, y = 11 + tilt * (i < 5 ? 1.5 : -0.5) + i * tilt * 0.25 - Math.sin(a) * 4.6;
    r.ellipse(x, y, 2.1, 1.7, i % 2 ? sage : leaf, { bias: 0.04 });
  }
  const flowers: [number, number][] = [[-8, 0xe8c040], [-4, 0xc070c0], [0, 0xf0f0e0], [4, 0xe8c040], [8, 0xd06060]];
  for (const [dx, col] of flowers) {
    const x = 23 - tilt * 2 + dx, y = Math.round(11 - Math.sqrt(Math.max(0, 1 - (dx / 10.5) ** 2)) * 4.6 + tilt * (dx < 0 ? 1.5 - (dx + 8) * 0.06 : 0.2));
    r.set(x, y - 1, col); r.set(x - 1, y, col); r.set(x + 1, y, lerpColor(col, 0x3a1a30, 0.35)); r.set(x, y + 1, lerpColor(col, 0x3a1a30, 0.35)); r.set(x, y, 0xffe890);
  }
  // брови, глаза
  brow(r, 18, 16, 3, hair[0], 'r', 0); brow(r, 25, 16, 3, hair[0], 'l', 0);
  eye(r, 18, 18, 0x4a8a50, tell ? 0 : -1); eye(r, 25, 18, 0x4a8a50, tell ? 0 : -1);
  // веснушки
  for (const [x, y] of [[18, 22], [20, 22], [19, 23], [26, 22], [28, 22], [27, 23]] as const) r.paint(x, y, lerpColor(skin[2], 0x8a4a2a, 0.45));
  r.set(23, 21, skin[1]); r.set(23, 22, skin[0]);
  if (tell) {
    // дует на чёлку: губы трубочкой, щека надута
    r.ellipse(23.5, 25, 1.6, 1.4, 0xb05058); r.set(23, 25, 0x5a1a20);
    r.paint(28, 24, skin[3]); r.paint(27, 25, skin[3]);
    // падающий лепесток
    r.rect(36, 26, 2, 1, 0xc070c0); r.set(37, 27, 0x8a4a8a);
  } else {
    r.rect(21, 25, 5, 1, 0xa04848); r.set(20, 24, 0xa04848); r.set(26, 24, 0xa04848); r.rect(22, 26, 3, 1, 0xd08080);
  }
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Торгаш Шнырь

/** Гоблин-торговец: огромные уши в стороны, монокль, крючковатый нос, связка мешочков и ключиков на шее.
 *  Примета: уши прижимаются к голове, монокль выпадает и повисает на цепочке. */
function goblin(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const skin = ramp(0x6a9a48, 0xe8f0a0, 0x1a0c2c);
  const vest = P(0x8a5a2a);
  const shirt = P(0x6a4a7a);
  const sack = P(0xa07a48);

  // узкие покатые плечи: рубаха и жилет
  bust(r, shirt, 31, 9, 6, -0.02);
  r.poly([[8, 46], [9, 37], [14, 32], [19, 32], [21, 46]], vest, { round: 0.7, bias: 0.06 });
  r.poly([[38, 46], [37, 37], [32, 32], [27, 32], [25, 46]], vest, { round: 0.7, bias: -0.08 });
  for (const y of [37, 41]) r.set(20, y, GOLD[3]);
  // уши: в кадре 0 — паруса в стороны, в примете — прижаты вниз-назад
  const ears: [Pt[], Pt[]] = tell
    ? [[[16.5, 15], [9, 21], [5, 29], [9, 28], [17, 22]], [[29.5, 15], [37, 21], [41, 29], [37, 28], [29, 22]]]
    : [[[16.5, 16], [7, 11], [0, 7.5], [4, 14], [10, 19], [16.5, 22]], [[29.5, 16], [39, 11], [46, 7.5], [42, 14], [36, 19], [29.5, 22]]];
  r.poly(ears[0], skin, { round: 0.6, bias: 0.05 });
  r.poly(ears[1], skin, { round: 0.6, bias: -0.1 });
  if (tell) { r.line(15, 18, 8, 26, skin[1]); r.line(31, 18, 38, 26, skin[0]); }
  else { r.line(15, 18, 5, 12, skin[1]); r.line(31, 18, 41, 12, skin[0]); r.line(14, 19, 6, 14, 0xd07a70); r.line(32, 19, 40, 14, 0xa05a58); }
  r.poly([[20.5, 26], [25.5, 26], [26, 32], [20, 32]], skin, { round: 0.6, bias: -0.25 });
  // голова: шире кверху, острый подбородок
  r.poly([[15, 15], [17, 10.5], [23, 9], [29, 10.5], [31, 15], [30.5, 22], [27, 27.5], [23, 29.5], [19, 27.5], [15.5, 22]], skin, { round: 0.95, bias: 0.02 });
  for (const [x, y] of [[20, 12], [26, 12]] as const) r.paint(x, y, skin[1]);
  r.paint(21, 11, skin[3]);
  // глаза: жёлтые с узким зрачком
  brow(r, 17, 15, 4, skin[0], 'r', 1); brow(r, 26, 15, 4, skin[0], 'l', 1);
  eye(r, 18, 17, 0xc82020, 0, 0xf0d040); eye(r, 26, 17, 0xc82020, tell ? 0 : -1, 0xf0d040);
  // крючковатый нос
  r.poly([[22.5, 18], [24.5, 18], [26.5, 23], [25.5, 25.5], [23.5, 24], [22.5, 22]], skin, { round: 0.7, bias: 0.12 });
  r.set(25, 25, skin[0]); r.set(24, 24, skin[1]);
  // ухмылка с клыками
  r.line(19, 26, 27, 26, 0x2a1418); r.set(18, 25, 0x2a1418); r.set(28, 25, 0x2a1418);
  r.set(20, 27, 0xf0e8c8); r.set(26, 27, 0xf0e8c8);
  // монокль на правом (от зрителя) глазу или висит на цепочке
  const ring = (cx: number, cy: number, rr: number) => {
    for (let a = 0; a < 24; a++) {
      const x = Math.round(cx + Math.cos((a / 24) * Math.PI * 2) * rr), y = Math.round(cy + Math.sin((a / 24) * Math.PI * 2) * rr);
      r.set(x, y, y < cy ? GOLD[3] : GOLD[1]);
    }
  };
  if (tell) {
    r.line(30, 19, 33, 28, GOLD[1]); r.line(33, 28, 32, 32, GOLD[1]);
    ring(32, 34.5, 2.4); r.set(31, 34, 0xd0f0ff); r.set(32, 35, 0x8ab0c0);
  } else {
    ring(27.5, 18, 2.8);
    r.set(26, 17, 0xffffff);
    r.line(30, 20, 33, 28, GOLD[1]); r.line(33, 28, 31, 33, GOLD[1]);
  }
  // связка мешочков и ключиков на шнурке
  for (let x = 14; x <= 32; x++) r.set(x, Math.round(31 + ((x - 23) * (x - 23)) / 30), 0x4a3020);
  for (const [cx, cy] of [[16, 34], [23, 36], [29, 34.5]] as const) {
    r.ellipse(cx, cy, 2.2, 2.4, sack, { bias: 0.05 }); r.set(cx, cy - 2, 0x4a3020);
  }
  for (const [kx, ky] of [[19.5, 34], [26.5, 35]] as const) {
    r.rect(kx, ky, 1, 4, STEEL[2]); r.set(kx - 1, ky, STEEL[3]); r.set(kx + 1, ky, STEEL[1]); r.set(kx + 1, ky + 3, STEEL[1]);
  }
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Рудокоп Кремень

/** Гном: низкий и широкий, рудокопская каска с кристаллом-светляком, борода в две косы до стола.
 *  Примета: кристалл мигает и меркнет, тени ложатся на лицо. */
function miner(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const coat = ramp(0x5a4a3a, 0xd8b080, 0x140a20);
  const helm = ramp(0x9a7a3a, 0xffe0a0, 0x1a0c2c);
  const skin = P(0xe0a888);
  const beard = ramp(0xc85a20, 0xffd890, 0x2a1020);
  const crystal = tell ? ramp(0x3a5a6a, 0x7a9aa8, 0x0a0a20) : ramp(0x40c8f0, 0xffffff, 0x1a2a6a);

  // широченные плечи
  r.poly([[-1, 46], [0, 34], [7, 28], [39, 28], [46, 34], [47, 46]], coat, { round: 0.95, noHi: true, bias: -0.04 });
  for (const x of [6, 40]) r.line(x, 34, x, 46, coat[0]);
  // голова — широкая, низко посаженная
  head(r, skin, 23, 21, 9, 7.6, 2, 21);
  // каска: купол, гребень, поля
  r.ellipse(23, 13, 11.5, 8, helm, { bias: 0.04, clip: (_x, y) => y <= 14 });
  r.ellipse(23, 14.5, 13.2, 2, helm, { noHi: true, bias: -0.1 });
  for (let y = 6; y <= 13; y++) r.paint(23, y, helm[3]);
  for (let x = 12; x <= 34; x += 3) r.paint(x, 12, helm[1]);
  // кристалл-светляк в оправе
  r.rect(20, 6, 6, 5, helm[1]);
  r.poly([[23, 1.5], [25.5, 5], [25, 9.5], [21, 9.5], [20.5, 5]], crystal, { round: 0.7, bias: 0.1 });
  r.line(22, 3, 22, 8, crystal[4]);
  // кустистые брови, глаза-бусины
  r.rect(15, 17, 7, 2, beard[3]); r.rect(25, 17, 7, 2, beard[3]); r.set(15, 19, beard[2]); r.set(31, 19, beard[2]);
  eye(r, 17, 19, 0x3a2a1a); eye(r, 26, 19, 0x3a2a1a);
  // нос картошкой
  r.ellipse(23, 22, 2.6, 2.2, P(0xd07a60), { bias: 0.08 });
  // борода: от скул к столу, две косы с кольцами
  r.poly([[13.5, 20], [16, 24], [19, 25], [27, 25], [30, 24], [32.5, 20], [34, 27], [31, 34], [23, 36], [15, 34], [12, 27]], beard, { round: 0.9, bias: 0.04 });
  // усы над ртом
  r.poly([[17, 24.5], [23, 23.5], [29, 24.5], [30.5, 27.5], [23, 26.5], [15.5, 27.5]], beard, { round: 0.8, bias: 0.14 });
  r.rect(21, 27, 4, 1, 0x3a1810);
  for (const bx of [17.5, 28.5]) {
    for (let y = 34; y <= 46; y++) {
      const k = (y - 34) % 3;
      r.rect(Math.round(bx - 2), y, 4, 1, beard[k === 0 ? 1 : 2]);
      r.set(Math.round(bx - 2) + (k === 1 ? 0 : 1), y, beard[3]);
      r.set(Math.round(bx + 1), y, beard[0]);
    }
    r.rect(Math.round(bx - 2), 38, 4, 2, GOLD[2]); r.set(Math.round(bx - 2), 38, GOLD[4]); r.rect(Math.round(bx - 2), 43, 4, 1, STEEL[2]);
  }
  for (const [x0, y0, x1, y1] of [[17, 29, 19, 33], [22, 29, 22, 34], [27, 29, 26, 33]] as const) r.line(x0, y0, x1, y1, beard[1]);
    if (tell) {
    // свет погас: лицо уходит в тень
    for (let y = 15; y <= 26; y++) for (let x = 12; x <= 34; x++) if (r.has(x, y) && !helm.includes(r.get(x, y))) r.set(x, y, lerpColor(r.get(x, y), 0x1a1030, 0.35));
  } else {
    // голубой свет кристалла на лице и каске
    glow(r, 23, 7, 17, 0x60d8ff, 0.3, (x, y) => crystal.includes(r.get(x, y)));
  }
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Наёмница Яра

/** Молодая женщина: выбритые виски, высокий ржаво-красный хвост, шрам через губу, огромный шипастый наплечник.
 *  Примета: шрам белеет, она проводит по нему большим пальцем. */
function sellsword(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const leather = ramp(0x5a3a2a, 0xd0a070, 0x140a20);
  const skin = P(0xd8a07c);
  const hair = ramp(0xb0482a, 0xffc080, 0x2a0c1c);
  const steel = ramp(0x6a7480, 0xe0e8f0, 0x140a20);

  // куртка
  bust(r, leather, 31, 10, 3, -0.04);
  r.line(23, 33, 23, 46, leather[0]);
  for (let y = 35; y <= 45; y += 3) { r.set(22, y, leather[3]); r.set(24, y, leather[1]); }
  // хвост: от макушки вверх и вниз за правое плечо
  r.poly([[21, 8], [24, 1], [29, 0], [34, 3], [37, 9], [38, 17], [37, 26], [34, 30], [33, 22], [32, 13], [29, 7], [25, 8]], hair, { round: 0.8, bias: 0.04 });
  for (const [x0, y0, x1, y1] of [[29, 2, 35, 10], [33, 12, 35, 24]] as const) r.line(x0, y0, x1, y1, hair[1]);
  r.line(27, 1, 33, 6, hair[3]);
  // шея и голова
  r.poly([[20, 26], [26, 26], [27, 32], [19, 32]], skin, { round: 0.6, bias: -0.2 });
  head(r, skin, 23, 19, 7.4, 8.8, 1.8, 20);
  // выбритые виски — короткая щетина, гребень волос сверху
  for (let y = 11; y <= 20; y++) for (let x = 15; x <= 31; x++) {
    const c = r.get(x, y);
    if (skin.includes(c) && (x <= 17 || x >= 29) && y <= 15) r.set(x, y, lerpColor(c, hair[0], 0.4));
  }
  r.poly([[18, 13], [19, 10], [23, 9], [27, 10], [28, 13], [23, 12]], hair, { round: 0.7, bias: 0.06 });
  r.ellipse(24, 8.5, 2.2, 1.6, 0x3a2a2a);
  // брови, острый взгляд
  brow(r, 17, 15, 4, hair[0], 'r', 1); brow(r, 26, 15, 4, hair[0], 'l', 1);
  eye(r, 18, 17, 0x5a8a4a); eye(r, 26, 17, 0x5a8a4a);
  r.set(23, 20, skin[1]); r.set(23, 21, skin[1]); r.set(22, 22, skin[0]);
  // рот и шрам через губу
  r.rect(20, 24, 6, 1, 0x7a3030); r.rect(21, 25, 4, 1, 0xb06060);
  const scar = tell ? 0xfff4ec : lerpColor(skin[2], 0xe0b0a0, 0.6);
  for (const [x, y] of [[25, 21], [25, 22], [24, 23], [24, 24], [24, 25], [23, 26], [23, 27]] as const) r.set(x, y, scar);
  if (tell) r.set(26, 22, skin[0]);
  // огромный шипастый наплечник на левом (от зрителя) плече
  r.ellipse(8, 33, 9, 7, steel, { bias: 0.06 });
  r.ellipse(8, 37.5, 9.5, 2, steel, { noHi: true, bias: -0.2 });
  for (const [x, y] of [[3, 25], [8, 22.5], [13, 25]] as const) r.poly([[x - 1.6, y + 5], [x, y], [x + 1.6, y + 5]], steel, { round: 0.6 });
  for (const [x, y] of [[4, 34], [12, 34], [8, 31]] as const) { r.set(x, y, steel[4]); r.set(x + 1, y + 1, steel[0]); }
  r.line(1, 38, 16, 38, 0x6a3a2a);
  if (tell) {
    // рука поднята ко рту: предплечье снизу-справа, большой палец на шраме
    r.poly([[38, 46], [33, 35], [29, 29], [26, 28], [25, 30], [28, 34], [32, 46]], leather, { round: 0.6, bias: -0.04 });
    r.ellipse(27.5, 28.5, 2.6, 2.2, skin, { bias: 0.05 });
    r.line(26, 27, 25, 25, skin[3]); r.set(26, 26, skin[2]); r.set(25, 24, skin[3]);
  }
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Странник Фома

/** Старик-паломник: тонзура, капюшон рясы спущен на плечи, на шее крупные чётки из рунных камешков.
 *  Примета: глаза открываются, губы перестают шептать, палец стынет на бусине — руна на ней вспыхивает. */
function pilgrim(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const robe = ramp(0x7a7466, 0xe0d8c0, 0x140a20);
  const skin = P(0xd4a080);
  const hair = P(0xc8c4bc);
  const bead = ramp(0xb08840, 0xffe0a0, 0x2a1020);

  bust(r, robe, 32, 11, 3, -0.04);
  r.line(23, 38, 23, 46, robe[0]);
  // голова: вытянутая, лысая макушка, венчик седых волос
  head(r, skin, 23, 18, 7.6, 9.4, 2, 20);
  // венчик тонзуры: пышные седые пряди над ушами, лысая макушка блестит
  r.ellipse(15.5, 16.5, 2.8, 4.4, hair, { bias: 0.05 });
  r.ellipse(30.5, 16.5, 2.8, 4.4, hair, { bias: -0.1 });
  r.set(14, 14, hair[4]); r.set(30, 19, hair[1]); r.set(16, 19, hair[1]);
  r.set(20, 11, skin[4]); r.set(21, 10, skin[4]); r.set(22, 10, skin[3]);
  // морщины, брови
  for (const x of [20, 21, 22, 24, 25, 26]) r.paint(x, 14, skin[1]);
  brow(r, 18, 16, 3, hair[2], 'r', 1); brow(r, 25, 16, 3, hair[2], 'l', 1);
  if (tell) {
    eye(r, 18, 18, 0x4a5a6a); eye(r, 25, 18, 0x4a5a6a);
    r.rect(21, 25, 5, 1, 0x6a3a30);
  } else {
    for (const x0 of [18, 25]) { r.rect(x0, 19, 3, 1, INK); r.set(x0 + 1, 20, skin[1]); }
    r.ellipse(23.5, 25.5, 1.4, 1, 0x4a1a18); r.set(23, 24, 0x8a4a40);
  }
  r.set(23, 20, skin[1]); r.set(24, 21, skin[1]); r.set(24, 22, skin[0]); r.set(22, 22, skin[1]);
  r.paint(17, 22, skin[1]); r.paint(29, 22, skin[1]); r.paint(18, 26, skin[1]); r.paint(28, 26, skin[1]);
  // спущенный капюшон: толстый валик складок вокруг шеи
  r.poly([[9, 33], [13, 27.5], [33, 27.5], [37, 33], [34, 37], [23, 38.5], [12, 37]], robe, { round: 0.9, bias: 0.06 });
  r.poly([[15, 29.5], [31, 29.5], [29, 33], [17, 33]], robe[0]);
  for (const [x0, y0, x1, y1] of [[11, 34, 16, 36], [35, 34, 30, 36], [19, 36, 27, 36]] as const) r.line(x0, y0, x1, y1, robe[1]);
  // чётки из рунных камешков
  const beads: Pt[] = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; beads.push([13 + t * 20, 36.5 + Math.sin(t * Math.PI) * 6]); }
  for (const [bx, by] of beads) { r.ellipse(bx, by, 1.6, 1.6, bead, { bias: 0.05 }); r.set(Math.round(bx), Math.round(by), bead[0]); }
  // кисть с бусиной у груди
  const held: Pt = [23, 44];
  r.ellipse(held[0], held[1], 2.6, 2.6, bead, { bias: 0.1 });
  r.line(22, 43, 24, 45, tell ? 0xfff0a0 : bead[0]); r.set(24, 43, tell ? 0xfff0a0 : bead[0]);
  r.poly([[26, 46], [26, 42], [28, 40.5], [31, 41], [33, 46]], skin, { round: 0.6, bias: -0.04 });
  r.line(25, 42, 26, 44, skin[3]);
  if (tell) glow(r, 23, 44, 6, 0xffd060, 0.45);
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Картёжница Зоря

/** Молодая женщина: высокий потёртый цилиндр с лентой, кружевной воротник, веер карт у подбородка, лиловый бархат.
 *  Примета: веер резко закрывается, из рукава выглядывает уголок лишней карты. */
function sharper(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const velvet = ramp(0x4a2a5e, 0xc8a0e0, 0x0a0418);
  const hat = ramp(0x2e2634, 0x9a90a8, 0x0a0410);
  const skin = P(0xe8c0a4);
  const hair = P(0x2a1a28);
  const lace = ramp(0xe8e0d4, 0xffffff, 0x4a3a5a);
  const card = 0xf4ecd8;

  bust(r, velvet, 31, 10, 3, -0.04);
  for (const y of [36, 40, 44]) r.set(22, y, GOLD[3]);
  // каре
  r.poly([[14, 14], [32, 14], [33, 27], [29, 28], [17, 28], [13, 27]], hair, { round: 0.9, noHi: true, bias: -0.05 });
  head(r, skin, 23, 19, 7, 8.4, 0);
  r.poly([[15.5, 14], [30.5, 14], [30, 18], [26, 15.5], [21, 16.5], [16, 18]], hair, { round: 0.8, noHi: true });
  // цилиндр: высокая тулья, лента, поля
  r.poly([[16, 13], [16.5, 0], [29.5, 0], [30, 13]], hat, { round: 0.9, bias: 0.06 });
  r.rect(16, 9, 15, 3, P(0x7a3a8a)[1]); r.rect(16, 9, 15, 1, P(0x7a3a8a)[2]);
  r.ellipse(23, 13.5, 11, 1.8, hat, { noHi: true, bias: -0.1 });
  r.line(25, 2, 27, 5, hat[1]); r.line(26, 2, 28, 5, hat[3]);
  r.rect(18, 2, 2, 6, hat[3]);
  // перо-карта за лентой
  r.rect(28, 5, 3, 5, card); r.set(29, 6, 0xc02030); r.set(30, 9, 0xb0a890);
  // глаза: хитрый прищур
  brow(r, 17, 16, 4, hair[2], 'r', tell ? -1 : 0); brow(r, 26, 16, 4, hair[2], 'l', 1);
  eye(r, 18, 18, 0x8a4ab0, 1); eye(r, 26, 18, 0x8a4ab0, 1);
  r.rect(26, 18, 3, 1, skin[1]);
  r.set(23, 21, skin[1]); r.set(23, 22, skin[0]);
  r.rect(21, 24, 4, 1, 0xa02848); r.set(25, 23, 0xa02848); r.set(22, 25, 0xd06080);
  r.set(27, 23, 0x5a3030);
  // кружевной воротник фестонами
  r.poly([[13, 30], [33, 30], [35, 33.5], [23, 36], [11, 33.5]], lace, { round: 0.8, bias: 0.06 });
  for (let x = 12; x <= 34; x += 2) r.set(x, Math.round(33.6 + (1 - Math.abs(x - 23) / 12) * 2.2), lace[1]);
  for (let x = 14; x <= 32; x += 3) r.set(x, 31, lace[1]);
  // рука и карты у подбородка
  if (tell) {
    r.poly([[27, 26], [31, 25], [32.5, 34], [28.5, 35]], card, {});
    r.line(27, 26, 28, 35, 0xb0a890); r.line(31, 25, 32, 34, 0xd0c8b0);
    r.set(28, 27, 0xc02030); r.set(29, 28, 0x1a1a2a);
    // лишняя карта выглядывает из рукава
    r.poly([[3, 40], [7, 37.5], [9, 41], [5, 43]], card, {}); r.set(5, 39, 0xc02030); r.line(5, 43, 9, 41, 0xb0a890);
  } else {
    const piv: Pt = [30, 36];
    for (const [ang, mark] of [[-1.2, 0x1a1a2a], [-0.8, 0xc02030], [-0.4, 0x1a1a2a], [0, 0xc02030], [0.4, 0x1a1a2a]] as const) {
      const dx = Math.sin(ang), dy = -Math.cos(ang);
      const tx = piv[0] + dx * 12, ty = piv[1] + dy * 12, px = -dy * 2.2, py = dx * 2.2;
      r.poly([[piv[0] - px * 0.4, piv[1] - py * 0.4], [piv[0] + px * 0.4, piv[1] + py * 0.4], [tx + px, ty + py], [tx - px, ty - py]], card, {});
      r.line(piv[0] + px * 0.4, piv[1] + py * 0.4, tx + px, ty + py, 0xa89c88);
      r.set(tx - dx * 2.5, ty - dy * 2.5, mark);
    }
  }
  r.ellipse(30, 35.5, 2.6, 2.2, skin, { bias: 0.04 });
  r.poly([[30, 37], [33, 37], [36, 46], [29, 46]], velvet, { round: 0.6 });
  r.line(29, 37, 33, 37, lace[3]);
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Охотник Мирон

/** Волчья шкура с головой зверя вместо капюшона: уши и морда над лбом, янтарные стеклянные глаза; щетина.
 *  Примета: сдвигает морду на глаза — виден только оскал шкуры и его подбородок. */
function hunter(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const fur = ramp(0x7a7a80, 0xe8e0d0, 0x140a20);
  const skin = P(0xc8906c);
  const jerkin = P(0x5a4a32);
  const stub = 0x6a4a3a;
  const dy = tell ? 6 : 0;

  bust(r, jerkin, 31, 12, 2.5, -0.04);
  r.line(17, 33, 20, 46, jerkin[0]); r.line(29, 33, 26, 46, jerkin[0]);
  // лицо
  head(r, skin, 23, 21, 7.6, 8.6, 0);
  for (let y = 23; y <= 29; y++) for (let x = 15; x <= 31; x++) {
    const c = r.get(x, y);
    if (skin.includes(c) && (y >= 25 || Math.abs(x - 23) >= 6)) r.set(x, y, lerpColor(c, stub, 0.4));
  }
  brow(r, 17, 17, 4, 0x3a2418, 'r', 1); brow(r, 26, 17, 4, 0x3a2418, 'l', 1);
  eye(r, 18, 19, 0x5a4020); eye(r, 26, 19, 0x5a4020);
  r.set(23, 22, skin[1]); r.set(23, 23, skin[0]); r.set(22, 23, skin[1]);
  r.rect(20, 26, 7, 1, 0x4a2018);
  // шкура: свисает по плечам, лапы на груди
  r.poly([[4, 46], [5, 34], [11, 26], [14, 14 + dy], [32, 14 + dy], [35, 26], [41, 34], [42, 46], [36, 46], [32, 32], [31, 24 + dy * 0.5], [15, 24 + dy * 0.5], [14, 32], [10, 46]], fur, { round: 0.9, noHi: true, bias: -0.02 });
  for (const [x0, y0, x1, y1] of [[8, 38, 9, 46], [38, 38, 37, 46]] as const) r.line(x0, y0, x1, y1, fur[1]);
  // передние лапы шкуры завязаны узлом на груди
  r.poly([[14, 31], [22, 36], [22, 39], [13, 35]], fur, { round: 0.6, bias: 0.05 });
  r.poly([[32, 31], [24, 36], [24, 39], [33, 35]], fur, { round: 0.6, bias: -0.08 });
  r.ellipse(23, 37.5, 2.4, 2, fur, { bias: 0.1 });
  // голова волка: уши торчком, лоб, морда над лбом
  r.poly([[13.5, 12 + dy], [14, 1 + dy], [19, 6 + dy]], fur, { round: 0.6, bias: 0.06 });
  r.poly([[32.5, 12 + dy], [32, 1 + dy], [27, 6 + dy]], fur, { round: 0.6, bias: -0.1 });
  r.set(15, 4 + dy, 0x4a3a3a); r.set(15, 5 + dy, 0x4a3a3a); r.set(31, 4 + dy, 0x4a3a3a); r.set(31, 5 + dy, 0x4a3a3a);
  r.ellipse(23, 10 + dy, 10, 6, fur, { bias: 0.04 });
  r.poly([[18, 10 + dy], [28, 10 + dy], [27, 16 + dy], [23, 17 + dy], [19, 16 + dy]], ramp(0x9a9a9c, 0xf0e8e0, 0x140a20), { round: 0.8, bias: 0.06 });
  r.ellipse(23, 15.5 + dy, 1.8, 1.2, 0x1a1418); r.set(22, 15 + dy, 0x5a5060);
  // янтарные глаза шкуры
  for (const ex of [17, 28]) { r.rect(ex, 9 + dy, 2, 1, 0xe8a020); r.set(ex + (ex < 23 ? 1 : 0), 9 + dy, 0xffe070); r.rect(ex, 10 + dy, 2, 1, 0x3a2010); }
  // клыки верхней челюсти
  for (let x = 19; x <= 27; x++) r.set(x, 17 + dy, 0x3a1a1a);
  for (const x of [19, 27]) { r.set(x, 18 + dy, 0xf0e8d0); r.set(x, 19 + dy, 0xc8c0a8); }
  for (const x of [21, 23, 25]) r.set(x, 18 + dy, 0xe0d8c0);
  for (let x = 14; x <= 32; x += 2) r.paint(x, 13 + dy, fur[1]);
  if (!tell) brimShadow(r, skin, 18, 18);
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Подмастерье Гриша

/** Паренёк лет 15: рыжий вихор торчком, оттопыренные уши, веснушки, огрызок карандаша за ухом.
 *  Примета: уши заливаются красным, вихор встаёт дыбом. */
function prentice(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const shirt = P(0x8a9aa0);
  const apron = P(0x7a6248);
  const skin = P(0xf0c0a0);
  const hair = ramp(0xd8642a, 0xffd890, 0x2a0c1c);
  const earC = tell ? ramp(0xe05048, 0xffc0a0, 0x3a0c1c) : skin;

  bust(r, shirt, 32, 9, 6, -0.02);
  r.poly([[15, 35], [31, 35], [32, 46], [14, 46]], apron, { round: 0.7, bias: 0.02 });
  r.line(15, 35, 17, 31, apron[1]); r.line(31, 35, 29, 31, apron[1]);
  r.poly([[20, 26], [26, 26], [27, 33], [19, 33]], skin, { round: 0.6, bias: -0.2 });
  // уши-лопухи
  r.ellipse(13.5, 20.5, 3.2, 4, earC, { bias: 0.05 });
  r.ellipse(32.5, 20.5, 3.2, 4, earC, { bias: -0.1 });
  r.set(13, 21, earC[0]); r.set(14, 22, earC[1]); r.set(33, 21, earC[0]); r.set(32, 22, earC[1]);
  head(r, skin, 23, 20, 7.6, 8.8, 0);
  // карандаш за правым (от зрителя) ухом
  r.line(31, 13, 37, 19, 0xe8b830); r.line(31, 14, 36, 19, 0xb08820);
  r.set(37, 20, 0xe8c8a0); r.set(38, 20, 0x3a3a3a);
  // рыжие вихры: чёлка и хохол торчком
  r.poly([[15.5, 18], [15.5, 13], [19, 10.5], [23, 10], [27, 10.5], [30.5, 13], [30.5, 18], [28, 14], [25, 15.5], [22, 14], [18, 15.5]], hair, { round: 0.85, bias: 0.04 });
  const tuft: Pt[] = tell
    ? [[19.5, 11.5], [19, 3], [21.5, 7], [24, -1], [25, 6], [29.5, 1], [27, 11.5]]
    : [[20, 11.5], [21, 4], [24, 1], [24.5, 6], [28, 4], [26.5, 11.5]];
  r.poly(tuft, hair, { round: 0.6, bias: 0.06 });
  r.line(23, 3, 23, 9, hair[3]);
  // большие глаза, веснушки
  brow(r, 17, 16, 4, hair[1], 'r', -1); brow(r, 26, 16, 4, hair[1], 'l', -1);
  eye(r, 18, 18, 0x4a7ac0); eye(r, 25, 18, 0x4a7ac0);
  r.rect(18, 20, 3, 1, 0xece2d0); r.rect(25, 20, 3, 1, 0xece2d0); r.set(19, 20, 0x4a7ac0); r.set(26, 20, 0x4a7ac0);
  for (const [x, y] of [[17, 22], [19, 23], [18, 24], [27, 22], [29, 23], [28, 24], [22, 22], [24, 22]] as const) r.paint(x, y, lerpColor(skin[2], 0xa04a20, 0.45));
  r.set(23, 22, skin[1]); r.set(23, 23, skin[0]);
  r.rect(21, 25, 4, 1, 0x8a3a30); r.set(25, 24, 0x8a3a30);
  if (tell) { blush(r, 16, 23, 2, 0.4, 0xe04040); blush(r, 29, 23, 2, 0.4, 0xe04040); }
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Бабка Стеша

/** Сгорбленная старуха: седой пучок-шишка проткнут спицами, очки-половинки на кончике носа, клубок алой шерсти у плеча.
 *  Примета: глядит поверх очков, спицы в пучке дрожат, клубок скатывается. */
function crone(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const shawl = ramp(0x5a4a52, 0xc8b8c0, 0x140a20);
  const skin = P(0xd8b098);
  const hair = ramp(0xc8c4c8, 0xffffff, 0x3a2a4a);
  const wool = ramp(0xc02a30, 0xffb090, 0x2a0818);

  // горб и покатые плечи под шалью
  r.poly([[1, 46], [2, 35], [8, 27], [16, 25.5], [30, 25.5], [38, 27], [44, 35], [45, 46]], shawl, { round: 0.95, noHi: true, bias: -0.04 });
  r.poly([[13, 29], [23, 41], [33, 29], [30, 28], [23, 37], [16, 28]], shawl[1]);
  // спицы, проткнувшие пучок
  const wob = tell ? 1 : 0;
  r.line(14 - wob, 2, 30, 13, STEEL[3]); r.line(15 - wob, 2, 31, 13, STEEL[1]);
  r.line(33 + wob, 1, 17, 13, STEEL[3]); r.line(32 + wob, 1, 16, 13, STEEL[1]);
  r.ellipse(14 - wob, 1.5, 1.4, 1.4, wool); r.ellipse(33 + wob, 1.2, 1.4, 1.4, wool);
  // пучок-шишка и гладкие седые волосы
  r.ellipse(23, 9.5, 5.2, 4.6, hair, { bias: 0.04 });
  for (const [x0, y0, x1, y1] of [[20, 7, 24, 12], [23, 6, 26, 11]] as const) r.line(x0, y0, x1, y1, hair[1]);
  r.ellipse(23, 19, 8.2, 7, hair, { noHi: true });
  // лицо: низко, ушло в плечи
  head(r, skin, 23, 22, 7.2, 7.4, 0);
  r.poly([[15.5, 19], [17, 15], [23, 14], [29, 15], [30.5, 19], [27, 16.5], [23, 17.5], [19, 16.5]], hair, { round: 0.8, noHi: true });
  for (const [x, y] of [[17, 22], [29, 22], [18, 26], [28, 26], [20, 19], [26, 19]] as const) r.paint(x, y, skin[1]);
  // глаза: смотрит в очки или поверх них
  const ey = tell ? 19 : 21;
  brow(r, 17, ey - 2, 4, hair[1], 'r', tell ? -1 : 0); brow(r, 26, ey - 2, 4, hair[1], 'l', tell ? -1 : 0);
  eye(r, 18, ey, 0x4a5a3a); eye(r, 25, ey, 0x4a5a3a);
  if (!tell) { r.rect(18, ey, 3, 1, skin[1]); r.rect(25, ey, 3, 1, skin[1]); r.set(19, ey, INK); r.set(26, ey, INK); }
  // длинный нос и очки-половинки на кончике
  r.line(23, 21, 23, 24, skin[3]); r.line(24, 22, 24, 25, skin[1]); r.set(23, 25, skin[0]);
  for (const gx of [18, 25]) {
    r.rect(gx - 1, 24, 5, 1, GOLD[2]); r.rect(gx - 1, 25, 5, 1, 0xa8c8d0); r.set(gx, 25, 0xe8ffff); r.rect(gx - 1, 26, 5, 1, GOLD[1]);
  }
  r.rect(22, 24, 2, 1, GOLD[2]);
  // поджатые губы
  r.rect(21, 27, 4, 1, 0x7a4040); r.set(20, 28, skin[1]); r.set(25, 28, skin[1]);
  // клубок алой шерсти у плеча (в примете — скатывается)
  const by = tell ? 38.5 : 29.5, bx = tell ? 39 : 37;
  r.ellipse(bx, by, 4.6, 4.4, wool, { bias: 0.05 });
  for (const [dx0, dy0, dx1, dy1] of [[-3, -2, 2, 2], [-2, 1, 3, -2], [-1, -3, 1, 3]] as const) r.line(bx + dx0, by + dy0, bx + dx1, by + dy1, wool[1]);
  r.line(bx - 3, by - 3, bx - 1, by - 4, wool[4]);
  if (tell) r.line(bx - 2, by - 4, 33, 28, wool[2]);
  else r.line(bx - 4, by + 1, 30, 38, wool[2]);
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Погорелец Савва

/** Голова обмотана грязными бинтами, открыта лишь щель для глаз; плащ в пепле, в складках тлеет оранжевое.
 *  Примета: глаза в щели вспыхивают углями, с плеч сыплется пепел. */
function burnt(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const cloak = ramp(0x3a3436, 0xa09890, 0x0a0410);
  const linen = ramp(0xb8a888, 0xf0e8d0, 0x2a1c2c);
  const ember = [0x8a2a10, 0xe0601a, 0xffa040] as const;

  // плащ с высоким воротом
  r.poly([[1, 46], [2, 35], [8, 28], [16, 25], [30, 25], [38, 28], [44, 35], [45, 46]], cloak, { round: 0.95, noHi: true, bias: -0.02 });
  r.poly([[13, 24], [17, 30], [23, 33], [29, 30], [33, 24], [34, 31], [23, 37], [12, 31]], cloak, { round: 0.8, bias: 0.05 });
  // тлеющие складки
  for (const [x0, y0, x1, y1] of [[8, 34, 6, 46], [38, 34, 40, 46], [16, 38, 15, 46], [30, 38, 31, 46]] as const) {
    r.line(x0, y0, x1, y1, cloak[0]);
    r.line(x0 + 1, y0 + 3, x1 + 1, y1, ember[tell ? 2 : 1]);
  }
  for (const [x, y] of [[9, 40], [37, 42], [17, 43], [29, 41]] as const) r.set(x, y, ember[0]);
  // голова в бинтах
  r.ellipse(23, 17, 8.4, 10, linen, { bias: 0.02 });
  for (let y = 8; y <= 27; y += 3) for (let x = 14; x <= 32; x++) {
    const yy = y + Math.round((x - 23) * 0.18);
    if (linen.includes(r.get(x, yy))) r.set(x, yy, linen[Math.max(0, linen.indexOf(r.get(x, yy)) - 1)]);
  }
  for (const [x, y] of [[18, 11], [27, 13], [20, 24], [28, 22], [16, 15]] as const) r.paint(x, y, lerpColor(linen[1], 0x6a4a30, 0.4));
  // свисающий конец бинта
  r.poly([[29, 22], [32, 21], [35, 30], [33, 33], [31, 27]], linen, { round: 0.6, bias: -0.05 });
  r.line(32, 25, 34, 31, linen[1]);
  // щель для глаз
  r.rect(16, 16, 14, 3, 0x1a0c10); r.rect(15, 17, 1, 1, 0x1a0c10); r.rect(30, 17, 1, 1, 0x1a0c10);
  for (const ex of [18, 26]) {
    if (tell) { r.rect(ex, 17, 3, 1, ember[2]); r.set(ex + 1, 17, 0xfff0a0); r.rect(ex, 16, 3, 1, ember[0]); }
    else { r.rect(ex, 17, 3, 1, 0x5a4a40); r.set(ex + 1, 17, 0x2a1810); }
  }
  if (tell) {
    glow(r, 23, 17, 10, 0xff6020, 0.35, (_x, y) => y >= 16 && y <= 18);
    // пепел сыплется с плеч хлопьями
    for (const [x, y] of [[6, 24], [10, 21], [38, 22], [41, 26], [36, 18]] as const) { r.set(x, y, 0x8a8480); r.set(x + 1, y, 0x5a5450); }
  }
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Латник Борислав

/** Ржавый шлем с поднятым забралом и облезлым синим гребнем, усы подковой, помятый горжет.
 *  Примета: забрало с лязгом падает до половины — в прорези видны только глаза. */
function knight(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const iron = ramp(0x7a7270, 0xe0d8d0, 0x140a20);
  const rust = P(0x9a5a30);
  const skin = P(0xd09878);
  const crest = ramp(0x4a6a9a, 0xb0c8e0, 0x140a2a);
  const tash = P(0xb8b0a8);

  // наплечники и горжет
  r.poly([[0, 46], [1, 35], [7, 29], [39, 29], [45, 35], [46, 46]], P(0x4a3a4a), { round: 0.95, noHi: true });
  r.ellipse(7, 35, 7.5, 6, iron, { bias: 0.05, clip: (_x, y) => y <= 38 });
  r.ellipse(39, 35, 7.5, 6, iron, { bias: -0.05, clip: (_x, y) => y <= 38 });
  r.poly([[13, 27], [33, 27], [35, 34], [23, 36], [11, 34]], iron, { round: 0.85, bias: 0.04 });
  for (let x = 12; x <= 34; x++) r.paint(x, 30, iron[1]);
  r.ellipse(28, 32, 1.6, 1.2, iron[0]); r.set(27, 31, iron[3]);
  // гребень: облезлый, щетиной вверх
  for (let x = 16; x <= 31; x++) {
    const top = Math.round(1 + Math.abs(x - 23) * 0.25 + (x % 3 === 0 ? 1 : 0) + (x === 20 || x === 27 ? 2 : 0));
    for (let y = top; y <= 6; y++) r.set(x, y, crest[y === top ? 3 : x < 23 ? 2 : 1]);
  }
  // шлем-купол
  r.ellipse(23, 13.5, 10.4, 10, iron, { bias: 0.04, clip: (_x, y) => y <= 28 });
  r.poly([[13, 16], [33, 16], [32.5, 27], [13.5, 27]], iron, { round: 0.9, bias: 0.02 });
  for (let y = 5; y <= 27; y++) r.paint(23, y, y < 12 ? iron[3] : iron[2]);
  // ржавчина пятнами
  for (const [x, y] of [[16, 10], [17, 11], [29, 21], [30, 22], [30, 23], [15, 24], [26, 7]] as const) r.paint(x, y, rust[(x + y) % 2 ? 1 : 2]);
  // лицевой вырез
  r.poly([[16.5, 14], [29.5, 14], [29.5, 26], [26, 28], [20, 28], [16.5, 26]], skin, { round: 0.8, bias: 0.04 });
  for (let x = 17; x <= 29; x++) r.paint(x, 14, skin[0]);
  brow(r, 18, 16, 4, tash[1], 'r', 1); brow(r, 25, 16, 4, tash[1], 'l', 1);
  eye(r, 18, 18, 0x5a6a8a); eye(r, 25, 18, 0x5a6a8a);
  r.ellipse(23, 22, 1.8, 1.6, P(0xd07a64), { bias: 0.1 });
  // усы подковой
  r.poly([[18.5, 24], [23, 23], [27.5, 24], [28, 29], [26.5, 29], [26, 26], [20, 26], [19.5, 29], [18, 29]], tash, { round: 0.7, bias: 0.06 });
  r.rect(21, 26, 4, 1, 0x4a2020);
  // забрало: поднято над лбом или упало до половины лица
  const vy = tell ? 13 : 3;
  r.poly([[13.5, vy], [32.5, vy], [33, vy + 6], [23, vy + 8], [13, vy + 6]], iron, { round: 0.9, bias: 0.1 });
  r.line(14, vy + 1, 32, vy + 1, iron[4]);
  for (let x = 15; x <= 31; x++) r.paint(x, vy + 5, iron[0]);
  r.rect(15, 14, 1, 2, iron[0]); r.rect(31, 14, 1, 2, iron[0]);
  r.ellipse(13.5, vy + 3, 1.4, 1.4, rust); r.ellipse(32.5, vy + 3, 1.4, 1.4, rust);
  if (tell) {
    // смотровая прорезь: глаза в темноте
    r.rect(16, 18, 15, 2, 0x140a10);
    r.set(19, 18, 0xe0e8f0); r.set(26, 18, 0xe0e8f0); r.set(20, 19, 0x5a6a8a); r.set(27, 19, 0x5a6a8a);
    for (const [x, y] of [[18, 16], [28, 17]] as const) r.paint(x, y, rust[1]);
  } else {
    for (const x of [17, 20, 26, 29]) r.paint(x, vy + 3, iron[0]);
  }
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ Купец Пантелей

/** Тучный купец: высокая меховая шапка, борода лопатой, золотая цепь на малиновом кафтане, счёты под рукой.
 *  Примета: щёки надуваются, пальцы сами щёлкают костяшками счётов. */
function merchant(tell: boolean): Raster {
  const r = new Raster(46, 46);
  const caftan = ramp(0xa81e4a, 0xffb0a0, 0x1a0c2c);
  const fur = ramp(0x6a4a30, 0xd8b080, 0x1a0c20);
  const skin = P(0xe8b090);
  const beard = P(0x5a3a28);
  const wood = P(0x8a5a30);

  // необъятные плечи и живот
  r.poly([[-1, 46], [0, 34], [6, 28], [40, 28], [46, 34], [47, 46]], caftan, { round: 0.95, noHi: true, bias: -0.02 });
  r.line(23, 34, 23, 46, GOLD[1]); r.line(22, 34, 22, 46, GOLD[3]);
  // меховой воротник
  r.poly([[8, 30], [14, 27], [32, 27], [38, 30], [34, 33], [12, 33]], fur, { round: 0.9, bias: 0.04 });
  for (let x = 9; x <= 37; x += 2) r.paint(x, 32, fur[1]);
  // голова — круглая, щёки
  const cheek = tell ? 2.2 : 0;
  head(r, skin, 23, 19.5, 8.6 + cheek, 8.4, 2, 19);
  if (tell) {
    // надутые щёки шарами выпирают за овал лица
    r.ellipse(15.5, 21.5, 3.4, 3.2, skin, { bias: 0.08 });
    r.ellipse(30.5, 21.5, 3.4, 3.2, skin, { bias: 0.02 });
  }
  // высокая меховая шапка с бархатным верхом
  r.poly([[13.5, 13], [14.5, 2], [17, 0], [29, 0], [31.5, 2], [32.5, 13]], caftan, { round: 0.9, bias: 0.06 });
  r.poly([[12.5, 14], [12, 6.5], [14, 5], [32, 5], [34, 6.5], [33.5, 14]], fur, { round: 0.95, bias: 0.03 });
  for (let y = 7; y <= 13; y += 2) for (let x = 13 + (y % 4 === 1 ? 1 : 0); x <= 33; x += 2) r.paint(x, y, fur[1]);
  for (let x = 13; x <= 33; x++) r.paint(x, 5, fur[3]);
  r.line(16, 1, 18, 4, caftan[3]);
  brimShadow(r, skin, 14, 14);
  // глаза-щёлочки, густые брови
  r.rect(16, 15, 6, 1, beard[2]); r.rect(25, 15, 6, 1, beard[2]);
  eye(r, 18, 17, 0x3a2a20); eye(r, 25, 17, 0x3a2a20);
  r.ellipse(23.5, 21, 2, 1.8, P(0xe08870), { bias: 0.1 });
  blush(r, 16, 22, 3, tell ? 0.5 : 0.3); blush(r, 28, 22, 3, tell ? 0.5 : 0.3);
  // борода лопатой — широкая, с прямым низом
  r.poly([[14.5, 20], [17, 23.5], [29, 23.5], [31.5, 20], [33, 27], [32, 36], [14, 36], [13, 27]], beard, { round: 0.9, bias: 0.04 });
  for (const x of [17, 20, 23, 26, 29]) r.line(x, 27, x + (x < 23 ? -1 : x > 23 ? 1 : 0), 35, beard[1]);
  for (const x of [18, 24, 28]) r.paint(x, 29, beard[3]);
  r.poly([[18, 23.5], [23, 22.5], [28, 23.5], [29, 26], [23, 25], [17, 26]], beard, { round: 0.7, bias: 0.12 });
  if (tell) { r.ellipse(23, 26.5, 2, 1, 0xc05060); }
  else r.rect(21, 26, 5, 1, 0x5a2020);
  // золотая цепь петлёй
  for (let i = 0; i <= 18; i++) {
    const t = i / 18, x = 10 + t * 26, y = 33 + Math.sin(t * Math.PI) * 9;
    r.set(x, y, i % 2 ? GOLD[3] : GOLD[1]);
  }
  r.ellipse(23, 42.5, 2.4, 2.4, GOLD, { bias: 0.08 });
  // счёты под рукой (справа)
  r.rect(30, 38, 15, 8, wood[1]);
  r.rect(31, 39, 13, 6, 0x3a2418);
  for (const [row, shift] of [[40, tell ? 3 : 0], [42, tell ? 0 : 2], [44, tell ? 2 : 1]] as const) {
    r.rect(31, row, 13, 1, STEEL[1]);
    for (let k = 0; k < 4; k++) r.set(32 + k + (k >= 2 ? 6 - shift : shift), row, k % 2 ? 0xf0e8d0 : 0xc85030);
  }
  r.rect(30, 38, 15, 1, wood[3]);
  // пальцы на костяшках
  r.ellipse(tell ? 37 : 34, 38.5, 2.8, 2, skin, { bias: 0.05 });
  r.line(tell ? 36 : 33, 39, tell ? 38 : 35, 40, skin[1]);
  hearth(r);
  return r;
}

// ------------------------------------------------------------------ рука героя с фонарём

/** Столбец растра руки, который встает на край безопасной зоны: все, что левее, уходит под вырез и за край экрана. */
export const HAND_EDGE = 46;
/** Размер растра руки с обводкой. */
export const HAND_W = 106, HAND_H = 88;
/** Середина стекла фонаря в растре руки (с обводкой): сюда сцены ставят свечение. */
export const HAND_LAMP = { x: HAND_EDGE + 38, y: 42 };

/**
 * Рука героя с фонарем - вид от первого лица, входит из левого нижнего угла (0.12.1: крупнее, рукав с плечом
 * начинается далеко за краем экрана, поэтому на телефоне с вырезом рука не «парит»). 106x88 с обводкой, в сцене x3.
 * Кадры hero-hand-lantern / -1 / -2 - мерцание огня; hero-hand-lantern-off - фонарь пуст, тлеет уголек.
 */
function heroHand(f: number, lit = true): Raster {
  const r = new Raster(104, 86), E = HAND_EDGE - 1, X = HAND_LAMP.x - 1;
  const cloak = ramp(0x2a4e62, 0x8ad0d0, 0x140a2a), mantle = ramp(0x3a6c78, 0xa8e0d0, 0x140a2a);
  const hand = [0x6e3e34, 0xb87e64, 0xe0b08c, 0xf0c8a0, 0xf6d8b4] as const, iron = P(0x3a3040), glass = [0xff9a30, 0xffd060, 0xfff2b0, 0xffffff] as const;
  // плечо и рукав: от угла экрана к кулаку
  r.poly([[0, 34], [E - 10, 28], [E + 6, 20], [E + 20, 9], [E + 27, 7], [E + 30, 14], [E + 28, 23], [E + 22, 38], [E + 16, 54], [E + 12, 70], [E + 12, 86], [0, 86]], cloak, { round: 0.85, bias: -0.08 });
  for (const [x0, y0, x1, y1] of [[E - 8, 46, E + 21, 17], [E - 4, 74, E + 24, 27], [E + 8, 68, E + 22, 38], [E - 24, 52, E - 2, 40]] as const) { r.line(x0, y0, x1, y1, cloak[0]); r.line(x0 + 1, y0 + 1, x1 + 1, y1 + 1, cloak[1]); }
  for (const [x0, y0, x1, y1] of [[E - 6, 28, E + 18, 12], [E + 2, 50, E + 20, 26]] as const) r.line(x0, y0, x1, y1, cloak[3]);
  // отворот рукава
  r.poly([[E + 19, 8], [E + 25, 4], [E + 32, 8], [E + 33, 16], [E + 29, 25], [E + 23, 21]], mantle, { round: 0.8 });
  r.line(E + 20, 9, E + 24, 21, mantle[0]); r.line(E + 22, 8, E + 27, 23, mantle[3]);
  // дужка фонаря: от ушек крышки вверх, в кулак
  for (const k of [-1, 1]) { r.line(X + k * 8, 25, X + k * 8, 20, GOLD[k < 0 ? 2 : 1]); r.line(X + k * 8, 20, X + k * 5, 14, GOLD[k < 0 ? 3 : 1]); r.set(X + k * 8, 26, GOLD[0]); }
  if (lit) glow(r, X, 40, 26, 0xffb050, 0.4);
  // крышка в два яруса
  r.poly([[X - 3, 22], [X + 3, 22], [X + 5, 26], [X - 5, 26]], iron, { round: 0.6 });
  r.poly([[X - 6, 26], [X + 6, 26], [X + 10, 31], [X - 10, 31]], iron, { round: 0.6 });
  r.rect(X - 10, 31, 21, 1, GOLD[2]); r.rect(X - 10, 32, 21, 1, GOLD[1]); r.set(X - 10, 31, GOLD[3]); r.set(X + 10, 31, GOLD[0]);
  // кулак без перчатки, как на постере: запястье, большой палец сверху, четыре пальца сжаты на дужке
  r.poly([[E + 25, 7], [E + 33, 4], [E + 40, 2], [E + 45, 4], [E + 47, 9], [E + 46, 16], [E + 41, 19], [E + 34, 19], [E + 28, 18]], hand, { round: 0.7, bias: 0.1 });
  [3, 7, 11, 15].forEach((y, i) => {
    const x0 = E + 35 - (i === 3 ? 0 : 1), x1 = E + 48 - (i === 0 ? 2 : i === 3 ? 3 : 0);
    r.rect(x0, y, x1 - x0, 3, hand[2]); r.rect(x0 + 1, y, x1 - x0 - 2, 1, hand[3]); r.rect(x1 - 2, y + 1, 2, 2, hand[1]);
    r.rect(x0 - 1, y + 3, x1 - x0, 1, hand[0]); r.set(x0 - 1, y + 1, hand[1]);
  });
  r.poly([[E + 27, 3], [E + 33, 0], [E + 39, 1], [E + 40, 4], [E + 34, 5], [E + 29, 7]], hand, { round: 0.8, bias: 0.2 });
  r.line(E + 30, 8, E + 35, 6, hand[0]);
  // стекла и стойки
  const flick = [0, 1, -1][f];
  for (let y = 33; y <= 50; y++) for (let x = -9; x <= 9; x++) {
    if (Math.abs(x) === 9 || x === 0) { r.set(X + x, y, iron[x === -9 ? 3 : x === 9 ? 0 : 2]); continue; }
    const d = Math.hypot(x, (y - 43) * 0.75);
    r.set(X + x, y, lit ? (d < 3.6 + flick * 0.5 ? glass[2] : d < 6.6 ? glass[1] : glass[0]) : (x === -7 || x === 3) && y < 45 ? 0x4a4058 : 0x241c2c);
  }
  if (lit) {
    const tip = f === 1 ? 35 : f === 2 ? 38 : 36;
    for (let y = tip; y <= 47; y++) { const w = y < tip + 3 ? 0 : y < 42 ? 1 : 2; for (let x = -w; x <= w; x++) r.set(X + x + (y < 41 ? flick : 0), y, glass[3]); }
  } else { r.rect(X - 4, 50, 9, 1, 0x7a2a1c); r.rect(X - 2, 49, 5, 1, 0xc84a20); r.set(X, 48, 0xf08a40); }
  // донце
  r.rect(X - 10, 51, 21, 1, GOLD[2]); r.set(X - 10, 51, GOLD[3]); r.rect(X - 10, 52, 21, 1, GOLD[0]);
  r.rect(X - 8, 53, 17, 2, iron[1]); r.rect(X - 6, 55, 13, 1, iron[0]);
  return r;
}

/** 17 завсегдатаев v0.9: id из poker.json → holdem.opponents, ключи npc-<id> / npc-<id>-1. */
const REGULARS: [string, (tell: boolean) => Raster][] = [
  ['miller', miller], ['smith', smith], ['gusler', gusler], ['widow', widow], ['digger', digger], ['herbwife', herbwife],
  ['goblin', goblin], ['miner', miner], ['sellsword', sellsword], ['pilgrim', pilgrim], ['sharper', sharper], ['hunter', hunter],
  ['prentice', prentice], ['crone', crone], ['burnt', burnt], ['knight', knight], ['merchant', merchant],
];

/** Портреты соперников покера: npc-wagoner, npc-wagoner-1, npc-seer, npc-seer-1, npc-fisher, npc-fisher-1 (48×48 с обводкой); рука героя hero-hand-lantern(-1/-2) 106×88. */
export function pokerSprites(): SpriteArt[] {
  return [
    { key: 'hero-hand-lantern', raster: heroHand(0).outlined() },
    { key: 'hero-hand-lantern-off', raster: heroHand(0, false).outlined() },
    { key: 'hero-hand-lantern-1', raster: heroHand(1).outlined() },
    { key: 'hero-hand-lantern-2', raster: heroHand(2).outlined() },
    { key: 'npc-wagoner', raster: wagoner(false).outlined() },
    { key: 'npc-wagoner-1', raster: wagoner(true).outlined() },
    { key: 'npc-seer', raster: seer(false).outlined() },
    { key: 'npc-seer-1', raster: seer(true).outlined() },
    { key: 'npc-fisher', raster: fisher(false).outlined() },
    { key: 'npc-fisher-1', raster: fisher(true).outlined() },
    ...REGULARS.flatMap(([id, fn]) => [
      { key: `npc-${id}`, raster: fn(false).outlined() },
      { key: `npc-${id}-1`, raster: fn(true).outlined() },
    ]),
  ];
}
