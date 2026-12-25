import { Raster, ramp, type Ramp } from './spriteKit';

/** Жители глубины (v0.13.1) в анфас. Стаи (крысы, угли) рисуются по числу живых: n. */

const P = (base: number): Ramp => ramp(base, 0xffe8c0, 0x0a0a20);
const DARK = 0x0c0a14;
const COLD = 0x9fd8ff;
const BONE = P(0xc8c0ac), IRON = P(0x6c7686), GOLD = P(0xb8903c), STONE = P(0x7a7c88);

/** Крыса на задних лапах: (x, y) - низ, s - размер. */
function rat(r: Raster, x: number, y: number, s: number, fur: Ramp, flip = 1): void {
  const X = (d: number): number => x + d * s * flip, Y = (d: number): number => y - d * s;
  r.line(X(4), Y(1), X(8), Y(0), 0xa0606a); r.line(X(8), Y(0), X(10), Y(2.5), 0xa0606a);
  r.ellipse(x, Y(4.6), 4.6 * s, 4.8 * s, fur);
  r.ellipse(x, Y(4), 2.4 * s, 3.2 * s, P(0x9a8a80), { bias: -0.05 });
  for (const d of [-3, 3]) { r.ellipse(X(d), Y(0.8), 1.7 * s, 0.9 * s, P(0xb07a78)); r.ellipse(X(d * 1.05), Y(12), 1.9 * s, 1.9 * s, fur); r.ellipse(X(d * 1.05), Y(11.8), 1.05 * s, 1.1 * s, 0xb87078); }
  r.ellipse(x, Y(9.4), 3.6 * s, 3.1 * s, fur, { bias: 0.04 });
  r.poly([[X(-1.9), Y(9.4)], [X(1.9), Y(9.4)], [X(0.7), Y(6)], [X(-0.7), Y(6)]], P(0x8a7468), { round: 0.8 });
  r.rect(Math.round(x - 0.5), Math.round(Y(6.6)), 1, 1, 0xe08a90);
  r.set(x - 0.6, Y(5.4), 0xf4ecd0); r.set(x + 0.6, Y(5.4), 0xd8ccb0);
  for (const d of [-1.7, 1.7]) { r.set(X(d), Y(10), 0xff4a30); r.set(X(d) + (d * flip > 0 ? -1 : 1) * 0.6, Y(10), 0xffb080); }
  for (const d of [-1.6, 1.6]) { r.line(X(d * 2), Y(5.6), X(d), Y(4.4), fur[1]); r.set(X(d * 0.8), Y(4), 0xd09a98); }
}

/** Крысиная стая: n живых. Вожак в центре впереди остается последним. */
export function rats(n = 5): Raster {
  const r = new Raster(46, 34);
  const furs = [P(0x5a5058), P(0x6a5a4c), P(0x4a4a5c), P(0x74624e), P(0x504450)];
  const at: [number, number, number, number][] = [[23, 33.4, 1.55, 1], [9, 32, 1.12, 1], [37, 32, 1.12, -1], [15.5, 24.5, 0.95, 1], [31, 24.5, 0.95, -1]];
  for (let i = Math.min(5, n) - 1; i >= 0; i--) rat(r, at[i][0], at[i][1], at[i][2], furs[i], at[i][3]);
  return r;
}

/** Гномья броня и борода: общий низ стража и звонаря. */
function dwarfBody(r: Raster, cx: number, mail: Ramp, plate: Ramp, beard: Ramp): void {
  for (const s of [-1, 1]) { r.poly([[cx + s * 2, 25], [cx + s * 8.5, 25], [cx + s * 8, 33], [cx + s * 2, 33]], mail, { bias: s < 0 ? 0 : -0.1 }); r.ellipse(cx + s * 5.6, 32.2, 4, 2, plate, { bias: s < 0 ? 0 : -0.08 }); }
  r.poly([[cx - 9.5, 14], [cx + 9.5, 14], [cx + 10.5, 28], [cx - 10.5, 28]], mail, { round: 0.9 });
  for (let y = 17; y < 28; y += 2) for (let x = Math.round(cx - 9) + (y % 4 ? 0 : 1); x < cx + 10; x += 2) r.paint(x, y, mail[1]);
  r.rect(Math.round(cx - 10), 24, 20, 2, 0x2a1c18);
  r.poly([[cx - 5.5, 12], [cx + 5.5, 12], [cx + 5, 20], [cx, 27.5], [cx - 5, 20]], beard, { round: 0.8 });
  for (const d of [-3, 0, 3]) r.line(cx + d, 15, cx + d * 0.6, 23, beard[1]);
  for (const s of [-1, 1]) { r.ellipse(cx + s * 10, 15.5, 4.6, 4, plate, { bias: s < 0 ? 0.04 : -0.08 }); r.set(cx + s * 10, 14, plate[4]); }
}

/** Мертвый страж: череп в шлеме, седая борода, башенный щит со знаком и секира. */
export function guard(): Raster {
  const r = new Raster(42, 36), cx = 22;
  dwarfBody(r, cx, P(0x4a5260), IRON, P(0xb4b0ac));
  // голова каменная: глазницы и холодный огонь
  const FACE = P(0x8a8894); r.ellipse(cx, 9.4, 5.4, 5, FACE);
  r.poly([[cx - 7, 8], [cx - 6, 2], [cx, -1], [cx + 6, 2], [cx + 7, 8]], IRON, { round: 0.9 });
  r.rect(cx - 7, 6, 14, 2, IRON[1]); r.rect(cx - 7, 6, 14, 1, IRON[3]); r.rect(cx - 1, 6, 2, 6, IRON[2]); r.rect(cx - 1, 6, 1, 6, IRON[4]);
  for (const s of [-1, 1]) { r.rect(cx + (s < 0 ? -5 : 2), 9, 3, 2, DARK); r.set(cx + (s < 0 ? -4 : 3), 9, COLD); r.set(cx + (s < 0 ? -4 : 3), 10, 0x3a88c0); r.poly([[cx + s * 6, 5], [cx + s * 10, 1], [cx + s * 11, -1], [cx + s * 11, 4], [cx + s * 7, 7]], BONE, { bias: s < 0 ? 0.05 : -0.08 }); }
  r.rect(cx - 1, 11, 2, 2, FACE[4]); r.rect(cx - 3, 13, 6, 1, FACE[1]);
  // секира справа
  r.line(37, 6, 36, 34, 0x5a4030); r.line(38, 6, 37, 34, 0x3a2820);
  r.poly([[38, 5], [42, 2], [42, 16], [38, 12]], IRON, { bias: 0.08 }); r.poly([[36, 6], [32, 4], [32, 13], [36, 11]], IRON, { bias: -0.02 }); r.line(41, 3, 41, 15, IRON[4]);
  r.ellipse(36, 20, 2.4, 2.2, IRON);
  // щит слева
  r.poly([[0, 14], [15, 13], [15, 29], [7.5, 35], [0, 29]], IRON, { round: 0.7 });
  r.poly([[2, 16], [13, 15], [13, 28], [7.5, 32.5], [2, 28]], P(0x3c4660), { round: 0.7 });
  for (const [a, b, c, d] of [[7, 18, 7, 29], [7, 21, 11, 18], [7, 21, 3, 18], [7, 26, 10, 23], [7, 26, 4, 23]]) r.line(a, b, c, d, 0x9ab4c8);
  r.line(3, 26, 6, 30, DARK); r.line(12, 17, 10, 21, DARK);
  return r;
}

/** Слепая паучиха: бледная, без глаз, пасть и коготь-лапы дугами. */
export function spider(): Raster {
  const r = new Raster(50, 34), shell = P(0xb8b0b4), leg = P(0x8c8490), cx = 25;
  // дальние лапы
  for (const s of [-1, 1]) for (const [kx, ky, fx, fy] of [[14, 3, 22, 20], [17, 8, 24.5, 29], [15, 14, 20, 33], [10, 18, 12, 33]] as const) {
    const a = [cx + s * 6, 17], b = [cx + s * kx, ky], c = [cx + s * fx, fy];
    r.poly([[a[0], a[1] - 2], [b[0], b[1] - 1.4], [b[0] + s, b[1] + 1.4], [a[0], a[1] + 2]], leg, { bias: s < 0 ? 0.05 : -0.08 });
    r.poly([[b[0] - 1.3, b[1]], [b[0] + 1.3, b[1]], [c[0], c[1]]], leg, { bias: s < 0 ? 0.02 : -0.1 });
    r.ellipse(b[0], b[1], 1.8, 1.8, shell); r.set(c[0], c[1], 0x2a2030);
  }
  r.ellipse(cx, 11, 11.5, 10.8, shell);
  // узор брюха: старая трещина-руна
  for (const [x0, y0, x1, y1] of [[25, 2, 25, 10], [25, 5, 20, 2], [25, 5, 30, 2], [25, 9, 19, 7], [25, 9, 31, 7]]) r.line(x0, y0, x1, y1, 0x7a5a78);
  for (const [x, y] of [[17, 8], [32, 9], [20, 14], [30, 14], [16, 12], [34, 13]]) r.paint(x, y, shell[1]);
  r.ellipse(cx, 21, 7.6, 6.6, shell, { bias: 0.05 });
  // на месте глаз заросшие впадины
  for (const [x, y] of [[20, 18], [29, 18], [22, 16], [27, 16]]) { r.ellipse(x + 0.5, y + 0.5, 1.4, 1.1, shell[1]); r.set(x, y, shell[0]); }
  // пасть
  r.ellipse(cx, 24, 4.4, 3.2, 0x2a0c18); for (const x of [22, 24, 26, 28]) r.set(x, 22, 0xf0e4d8);
  for (const s of [-1, 1]) { r.poly([[cx + s * 5, 21], [cx + s * 7, 25], [cx + s * 3, 32], [cx + s * 3.4, 26]], P(0x5a3a48), { bias: 0.04 }); r.set(cx + s * 3, 32, 0xb8f070); r.set(cx + s * 3, 33, 0x78b040); }
  return r;
}

/** Каменный голем: глыбы, в груди светится эльфийский знак. */
export function golem(): Raster {
  const r = new Raster(48, 38), cx = 24, cap = P(0x5a5c6a);
  for (const s of [-1, 1]) { r.poly([[cx + s * 2, 26], [cx + s * 10, 26], [cx + s * 11, 37], [cx + s * 2, 37]], STONE, { bias: s < 0 ? -0.02 : -0.12 }); r.line(cx + s * 3, 32, cx + s * 10, 31, STONE[0]); }
  r.poly([[8, 10], [15, 5], [33, 5], [40, 10], [37, 28], [11, 28]], STONE, { round: 0.6 });
  for (const s of [-1, 1]) {
    r.poly([[cx + s * 12, 5], [cx + s * 21, 7], [cx + s * 23, 15], [cx + s * 14, 17]], cap, { bias: s < 0 ? 0.1 : -0.05 });
    r.poly([[cx + s * 15, 15], [cx + s * 22, 14], [cx + s * 23, 24], [cx + s * 16, 24]], STONE, { bias: s < 0 ? 0 : -0.12 });
    r.poly([[cx + s * 14, 23], [cx + s * 23.5, 23], [cx + s * 23, 33], [cx + s * 15, 34]], cap, { bias: s < 0 ? 0.12 : 0 });
    for (const y of [27, 30]) r.line(cx + s * 15, y, cx + s * 19, y, STONE[0]);
  }
  // швы и мох
  r.line(12, 20, 18, 17, STONE[0]); r.line(18, 17, 17, 9, STONE[0]); r.line(36, 13, 31, 17, STONE[0]); r.line(31, 17, 33, 27, STONE[0]);
  for (const [x, y] of [[11, 9], [12, 9], [13, 8], [30, 6], [31, 6], [39, 10], [6, 8], [5, 9]]) { r.paint(x, y, 0x5a7a58); r.paint(x, y + 1, 0x42604a); }
  // голова ушла в плечи
  r.poly([[18, 2], [30, 2], [31, 11], [17, 11]], cap, { round: 0.7, bias: 0.1 }); r.rect(18, 6, 12, 3, DARK);
  for (const x of [20, 27]) { r.rect(x, 7, 2, 1, 0xd8f4ff); r.set(x - 1, 7, 0x5aa8d8); r.set(x + 2, 7, 0x5aa8d8); }
  // знак
  for (const [a, b, c, d] of [[24, 14, 24, 25], [24, 16, 28, 19], [28, 19, 24, 22], [24, 22, 20, 19], [20, 19, 24, 16]]) { r.line(a + 1, b, c + 1, d, 0x2a5a80); r.line(a, b, c, d, 0xb8e8ff); }
  return r;
}

/** Живые угли: n катышей с трещинами света и язычками огня. */
export function coals(n = 4): Raster {
  const r = new Raster(46, 34), crust = ramp(0x3a2c30, 0xffb070, 0x080410);
  const at: [number, number, number][] = [[23, 24.5, 8.6], [8.5, 25.5, 6.6], [37.5, 25.5, 6.6], [24.5, 9.5, 5.6]];
  for (let i = Math.min(4, n) - 1; i >= 0; i--) {
    const [x, y, s] = at[i];
    // огонь на темени
    for (const [d, h] of [[-0.55, 0.55], [-0.2, 0.95], [0.2, 0.7], [0.55, 0.45]]) r.poly([[x + d * s - s * 0.24, y - s * 0.7], [x + d * s + (i % 2 ? 1 : -1) * 0.6, y - s * (0.85 + h)], [x + d * s + s * 0.24, y - s * 0.7]], h > 0.6 ? 0xff9a30 : 0xe0501c);
    r.poly([[x - s * 0.25, y - s * 0.75], [x, y - s * 1.45], [x + s * 0.25, y - s * 0.75]], 0xffd870);
    r.ellipse(x, y, s, s * 0.95, crust, { noHi: true });
    // трещины света
    const c = 0xff7a28, h = 0xffd070;
    r.line(x - s * 0.8, y + s * 0.3, x - s * 0.35, y + s * 0.62, c); r.line(x + s * 0.8, y + s * 0.25, x + s * 0.4, y + s * 0.66, c); r.line(x - s * 0.1, y - s * 0.8, x + s * 0.12, y - s * 0.42, c);
    r.set(x - s * 0.35, y + s * 0.62, h); r.set(x + s * 0.4, y + s * 0.66, h);
    // глаза и рот - щели, за которыми жар
    for (const d of [-1, 1]) { r.poly([[x + d * s * 0.62, y - s * 0.38], [x + d * s * 0.16, y - s * 0.04], [x + d * s * 0.6, y + s * 0.06]], 0xffc850); r.set(x + d * s * 0.42, y - s * 0.08, 0xffffff); }
    for (let k = -2; k <= 2; k++) r.set(x + k * s * 0.17, y + s * (0.42 + (k % 2 ? 0.1 : 0)), h);
    // лапки
    for (const d of [-1, 1]) r.rect(Math.round(x + d * s * 0.45 - 1), Math.round(y + s * 0.92), 2, 1, crust[1]);
  }
  return r;
}

/** Мертвый звонарь: согнут под колоколом, лица под капюшоном не видно. */
export function ringer(): Raster {
  const r = new Raster(46, 38), cx = 20, robe = P(0x4a4456), bell = ramp(0x8a7a48, 0xf0e8b0, 0x0a1420);
  r.poly([[cx - 8, 15], [cx + 7, 14], [cx + 12, 37], [cx - 13, 37]], robe, { round: 0.9 });
  for (const [a, b] of [[-5, -9], [0, -1], [5, 7]]) r.line(cx + a, 22, cx + b, 36, robe[0]);
  for (let x = cx - 12; x < cx + 12; x += 3) r.clear(x, 37);
  r.poly([[cx - 4, 16], [cx + 4, 16], [cx + 3, 24], [cx, 30], [cx - 3, 24]], P(0xa8a4a4), { round: 0.8 }); r.line(cx - 1, 18, cx - 1, 27, 0x6a6670); r.line(cx + 2, 18, cx + 1, 25, 0x6a6670);
  // капюшон, в нем два огонька
  r.poly([[cx - 1, 3], [cx + 7, 7], [cx + 8, 15], [cx + 5, 19], [cx - 6, 19], [cx - 9, 15], [cx - 7, 7]], robe, { round: 0.85, bias: 0.05 });
  r.ellipse(cx, 13, 5, 4.8, DARK); for (const x of [cx - 3, cx + 2]) { r.rect(x, 12, 2, 1, COLD); r.set(x, 13, 0x3a88c0); }
  // перекладина через плечи, на ней колокол и цепь
  r.line(4, 9, 42, 5, 0x6a4a34); r.line(4, 10, 42, 6, 0x4a3226); r.line(4, 11, 42, 7, 0x2e2020);
  for (let y = 8; y < 12; y++) r.set(36, y, y % 2 ? IRON[3] : IRON[1]);
  r.poly([[33, 12], [39, 12], [41, 20], [44.5, 27], [27.5, 27], [31, 20]], bell, { round: 0.95 });
  r.rect(27, 26, 18, 2, bell[2]); r.rect(27, 26, 18, 1, bell[4]); r.rect(28, 28, 16, 1, bell[0]); r.ellipse(36, 30, 2.2, 2.2, IRON);
  r.line(38, 13, 36, 18, DARK); r.line(36, 18, 38, 22, DARK); for (const [x, y] of [[32, 22], [33, 23], [34, 22]]) r.paint(x, y, bell[0]);
  // руки
  r.ellipse(8, 10, 2.2, 2, BONE); r.poly([[cx - 8, 16], [cx - 5, 19], [9, 13], [7, 11]], robe, { bias: 0.05 });
  r.poly([[cx + 6, 15], [cx + 5, 19], [28, 12], [27, 8]], robe, { bias: -0.05 }); r.ellipse(28, 8.5, 2.1, 2, BONE);
  for (let y = 12; y < 30; y += 2) { r.set(6, y, IRON[2]); r.set(7, y + 1, IRON[1]); }
  r.ellipse(6.5, 31.5, 3.2, 3.2, IRON);
  return r;
}

/** Голем-печь: железный котел на лапах, в топке огонь, над плечами трубы. */
export function furnace(): Raster {
  const r = new Raster(50, 40), cx = 25, iron = ramp(0x585460, 0xffc890, 0x0a0818), rust = P(0x7a4a34);
  for (const x of [15, 33]) { r.rect(x, 0, 4, 11, iron[2]); r.rect(x, 0, 1, 11, iron[4]); r.rect(x + 3, 0, 1, 11, iron[0]); r.rect(x - 1, 0, 6, 2, iron[3]); r.rect(x, 0, 4, 1, 0xff8a30); }
  for (const s of [-1, 1]) { r.poly([[cx + s * 4, 31], [cx + s * 11, 31], [cx + s * 12, 39.5], [cx + s * 3, 39.5]], iron, { bias: s < 0 ? -0.04 : -0.12 }); r.rect(cx + (s < 0 ? -12 : 3), 37, 9, 2, rust[1]); }
  r.ellipse(cx, 21, 15, 14, iron);
  r.rect(11, 15, 28, 2, rust[2]); r.rect(11, 15, 28, 1, rust[3]); for (let x = 13; x < 39; x += 4) r.set(x, 15, iron[4]);
  // топка: решетка-зубы, за ней огонь
  r.ellipse(cx, 25, 9.4, 7.4, iron[0]);
  for (let y = 19; y < 32; y++) for (let x = 16; x < 35; x++) { const d = ((x + 0.5 - cx) / 8.2) ** 2 + ((y + 0.5 - 25) / 6.2) ** 2; if (d < 1) r.set(x, y, y > 28 - ((x * 7) % 3) ? 0xffe890 : y > 25 - ((x * 5) % 4) ? 0xffa838 : d < 0.55 ? 0xe8601c : 0xa82c14); }
  for (const x of [19, 22, 25, 28, 31]) { for (let y = 19; y < 32; y++) if (((x + 0.5 - cx) / 8.8) ** 2 + ((y + 0.5 - 25) / 6.8) ** 2 < 1) r.set(x, y, iron[0]); }
  // глаза - две заслонки
  for (const x of [18, 28]) { r.rect(x, 10, 5, 3, iron[0]); r.rect(x + 1, 11, 3, 1, 0xffb848); r.set(x + 2, 11, 0xfff0b0); }
  // руки с клешнями
  for (const s of [-1, 1]) {
    r.ellipse(cx + s * 16, 17, 4.6, 4.6, iron, { bias: s < 0 ? 0.08 : -0.06 }); r.poly([[cx + s * 15, 20], [cx + s * 20, 19], [cx + s * 22, 28], [cx + s * 17, 28]], rust, { bias: s < 0 ? 0 : -0.1 });
    r.ellipse(cx + s * 20, 30, 4.4, 4.2, iron, { bias: s < 0 ? 0.08 : -0.02 }); r.poly([[cx + s * 17, 31], [cx + s * 19, 32], [cx + s * 17.5, 37], [cx + s * 15.5, 35]], iron); r.poly([[cx + s * 22, 31], [cx + s * 24.5, 32], [cx + s * 23, 37.5], [cx + s * 20.5, 36]], iron, { bias: -0.05 });
  }
  return r;
}

/** Пожиратель света: сгусток тьмы, внутри пасти гаснут чужие фонари. */
export function shade(): Raster {
  const r = new Raster(46, 38), dark: Ramp = [0x08060f, 0x120e20, 0x1e1834, 0x30284e, 0x483e70];
  // щупальца-дым
  for (const [x0, y0, x1, y1, w] of [[12, 22, 1, 34, 3.4], [34, 22, 45, 33, 3.4], [16, 28, 9, 38, 3], [30, 28, 37, 38, 3], [13, 12, 3, 5, 3], [33, 12, 43, 4, 3], [20, 30, 19, 38, 2.6], [26, 30, 28, 38, 2.6]]) r.poly([[x0 - w / 2, y0 - w / 2], [x0 + w, y0 + w / 2], [(x0 + x1) / 2 + w / 2, (y0 + y1) / 2 + w / 2], [x1, y1], [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - w / 2]], dark, { bias: -0.05 });
  r.poly([[23, 1], [32, 5], [37, 14], [35, 26], [29, 33], [17, 33], [11, 26], [9, 14], [14, 5]], dark, { round: 0.95 });
  // пасть во всю грудь, внутри три украденных огня
  r.poly([[13, 18], [23, 15], [33, 18], [31, 27], [23, 31], [15, 27]], 0x020206);
  for (let i = 0; i < 6; i++) { const x = 14.5 + i * 3.3; r.poly([[x - 1.2, 16.8 - Math.abs(2.5 - i) * -0.5], [x + 1.2, 16.8 + Math.abs(2.5 - i) * 0.5], [x, 21.5]], 0xb8b0e0); }
  for (let i = 0; i < 5; i++) { const x = 16.5 + i * 3.2; r.poly([[x - 1.1, 29.6 - Math.abs(2 - i)], [x + 1.1, 29.6 - Math.abs(2 - i)], [x, 25.4]], 0x8078b8); }
  for (const [x, y, k] of [[19, 24, 0], [23, 22.6, 1], [27, 24.4, 0]]) { r.set(x, y, k ? 0xfff0b0 : 0xffb848); r.set(x, y + 1, 0xff8a2a); r.set(x - 1, y, 0x5a2a14); r.set(x + 1, y, 0x5a2a14); r.set(x, y - 1, 0x7a3a18); }
  // глаза - погасшие, белые
  for (const [x, y] of [[17, 9], [28, 9], [21, 6], [25, 6], [15, 13], [31, 13]]) { r.set(x, y, 0xe8e4ff); r.set(x + (x < 23 ? 1 : -1), y, 0x7a70b0); }
  return r;
}

/** Воевода без головы. Плащ, пустой шлем в руке, на месте головы синий огонь. */
export function king(): Raster {
  const r = new Raster(50, 40), cx = 25, stone = P(0x8a8a94), cape = P(0x4a2434);
  r.poly([[cx - 12, 11], [cx + 12, 11], [cx + 19, 39.5], [cx - 19, 39.5]], cape, { round: 0.9, bias: -0.05 });
  for (const s of [-1, 1]) { r.poly([[cx + s * 2, 28], [cx + s * 9, 28], [cx + s * 9, 39], [cx + s * 2, 39]], stone, { bias: s < 0 ? -0.02 : -0.14 }); r.rect(cx + (s < 0 ? -10 : 2), 37, 8, 2, stone[1]); }
  r.poly([[cx - 11, 12], [cx + 11, 12], [cx + 10, 30], [cx - 10, 30]], stone, { round: 0.85 });
  r.rect(cx - 10, 26, 20, 3, GOLD[1]); r.rect(cx - 10, 26, 20, 1, GOLD[3]); r.rect(cx - 2, 25, 4, 5, GOLD[2]); r.set(cx - 1, 26, GOLD[4]);
  r.line(cx - 7, 15, cx - 2, 21, stone[0]); r.line(cx - 2, 21, cx - 4, 25, stone[0]); r.line(cx + 8, 17, cx + 4, 20, stone[0]);
  r.line(cx - 7, 13, cx, 19, GOLD[2]); r.line(cx + 7, 13, cx, 19, GOLD[1]); r.ellipse(cx, 19.5, 2, 2, ramp(0x4a90d0));
  for (const s of [-1, 1]) { r.ellipse(cx + s * 12, 13.5, 5.2, 4.4, stone, { bias: s < 0 ? 0.08 : -0.06 }); r.line(cx + s * 9, 11, cx + s * 15, 12, GOLD[s < 0 ? 3 : 1]); }
  // обломанная шея и огонь над ней
  r.poly([[cx - 4, 13], [cx - 4, 9], [cx - 2, 10.5], [cx, 8.5], [cx + 2, 10], [cx + 4, 8], [cx + 4, 13]], stone, { bias: 0.1 });
  r.poly([[cx - 4.5, 9], [cx - 4, 4], [cx - 1.6, 5.4], [cx - 0.5, -0.5], [cx + 2, 4.6], [cx + 3.6, 2.4], [cx + 4.5, 9]], 0x3a78c8); r.poly([[cx - 3, 9], [cx - 2, 5.6], [cx, 3], [cx + 1.6, 6], [cx + 3, 5.4], [cx + 3, 9]], 0x90d0ff); r.poly([[cx - 1.4, 9], [cx, 6], [cx + 1.4, 9]], 0xf0fbff);
  // в левой руке пустой шлем, в правой каменный молот
  r.poly([[cx - 15, 16], [cx - 10, 17], [cx - 13, 27], [cx - 18, 25]], stone, { bias: 0.03 });
  r.ellipse(cx - 17, 25, 5.4, 6, stone, { bias: 0.08, clip: (_x, y) => y < 29 }); r.rect(cx - 22, 24, 11, 2, GOLD[2]); r.rect(cx - 22, 24, 6, 1, GOLD[4]); r.rect(cx - 21, 26, 9, 2, DARK); r.rect(cx - 17, 23, 1, 7, GOLD[3]); r.rect(cx - 17, 18, 1, 3, GOLD[2]); r.rect(cx - 21, 29, 3, 2, stone[1]); r.rect(cx - 15, 29, 3, 2, stone[0]); r.ellipse(cx - 12.5, 27, 2, 2, stone);
  r.line(cx + 17, 9, cx + 17, 38, 0x5a4030); r.line(cx + 18, 9, cx + 18, 38, 0x3a2820); r.poly([[cx + 12, 3], [cx + 23.5, 3], [cx + 23.5, 12], [cx + 12, 12]], stone, { round: 0.6, bias: 0.05 }); r.rect(cx + 12, 7, 12, 1, GOLD[2]);
  r.poly([[cx + 10, 17], [cx + 15, 16], [cx + 18, 23], [cx + 14, 25]], stone, { bias: -0.08 }); r.ellipse(cx + 17, 24, 2.6, 2.4, stone);
  return r;
}

/** Крысиная матка: туша с выводком, корона из костей. n - сколько крысят рядом (вместе с ней пятеро). */
export function brood(n = 5): Raster {
  const r = new Raster(52, 40), fur = P(0x5c4c54), cx = 26;
  const kids: [number, number, number][] = [[7, 39, 1], [45, 39, -1], [13, 30, 1], [39, 30, -1]];
  for (let i = Math.min(5, n) - 2; i >= 2; i--) rat(r, kids[i][0], kids[i][1], 0.9, P(0x4a4450), kids[i][2]);
  r.line(38, 36, 48, 33, 0x9a5a66); r.line(48, 33, 51, 27, 0x9a5a66);
  r.ellipse(cx, 26.5, 15, 13, fur); r.ellipse(cx, 29.5, 10, 9.4, P(0xa88a86), { bias: -0.04 });
  for (const [x, y] of [[20, 27], [24, 30], [30, 28], [33, 32], [21, 34], [28, 35]]) { r.paint(x, y, 0x8a6a68); r.paint(x + 1, y + 1, 0x7a5a5c); }
  for (const s of [-1, 1]) { r.ellipse(cx + s * 9, 38, 4.4, 1.8, P(0xb07a78)); r.poly([[cx + s * 13, 19], [cx + s * 10, 17], [cx + s * 5, 24], [cx + s * 8, 26]], fur, { bias: s < 0 ? 0.05 : -0.1 }); for (const d of [0, 1.6, 3.2]) r.line(cx + s * (5 + d), 25, cx + s * (4 + d), 28, 0xe8d8c8); r.ellipse(cx + s * 9.5, 6.5, 4.4, 4.6, fur, { bias: s < 0 ? 0.05 : -0.08 }); r.ellipse(cx + s * 9.5, 7, 2.6, 2.8, 0xa86068); }
  r.ellipse(cx, 12, 9, 7.8, fur, { bias: 0.05 });
  r.poly([[cx - 4.5, 11], [cx + 4.5, 11], [cx + 2, 20], [cx - 2, 20]], P(0x927a70), { round: 0.9 }); r.ellipse(cx, 18.8, 1.7, 1.2, 0xd8808a);
  r.rect(cx - 1, 20, 1, 4, 0xf4ecd0); r.rect(cx, 20, 1, 4, 0xd0c4a4); for (const s of [-1, 1]) for (const y of [16, 18]) r.line(cx + s * 3, y, cx + s * 9, y + (y - 17), 0x8a7a80);
  for (const s of [-1, 1]) { r.ellipse(cx + s * 4.8, 10.5, 1.9, 1.5, DARK); r.set(cx + s * 4.6, 10, 0xff4a30); r.set(cx + s * 4.6 - 1, 10, 0xff9070); r.line(cx + s * 2.5, 8, cx + s * 7, 7, fur[0]); }
  // корона из костей
  r.rect(cx - 6, 4, 12, 2, BONE[2]); r.rect(cx - 6, 4, 12, 1, BONE[4]); for (const [x, h] of [[-6, 3], [-3, 2], [0, 4], [3, 2], [5, 3]]) for (let k = 1; k <= h; k++) r.set(cx + x, 4 - k, BONE[k === h ? 4 : 2]);
  for (let i = Math.min(2, n - 1) - 1; i >= 0; i--) rat(r, kids[i][0], kids[i][1], 1.02, P(0x6a5a50), kids[i][2]);
  return r;
}

/** Все спрайты глубины: у стай - отдельная картинка на каждое число живых (enemy-rats-3). */
export function deepSprites(): [string, Raster][] {
  const solo: Record<string, () => Raster> = { guard, spider, golem, ringer, furnace, shade, king }, packs: [string, (n: number) => Raster, number][] = [['rats', rats, 5], ['coals', coals, 4], ['brood', brood, 5]];
  return [...Object.entries(solo).map(([k, f]): [string, Raster] => [k, f()]), ...packs.flatMap(([k, f, m]) => [[k, f(m)] as [string, Raster], ...Array.from({ length: m }, (_, i): [string, Raster] => [`${k}-${i + 1}`, f(i + 1)])])];
}
