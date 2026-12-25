import { Raster, type Ramp } from './spriteKit';

/**
 * Павший король Шимелл 3 (v0.13.37, владелец: «это король ГНОМОВ, почему он такой большой?»): ниже героя, но вдвое шире, стоит на
 * ступенях трона. Правая рука каменеет от болезни. look: 1 - король под короной; 2 - за спиной каменные гости, борода почернела;
 * 3 - забрало разошлось пастью, внутри весь проглоченный свет.
 */
const W = 104, H = 64, C = 52;
/** Где светится лицо на спрайте (доли ширины и высоты): туда сцена кладет свет. */
export const CRACK_AT = { x: 0.5, y: 30 / 66 } as const;

const DARK: Ramp = [0x030206, 0x07050c, 0x0c0914, 0x171126, 0x2c2142];
const STONE: Ramp = [0x14131c, 0x23222e, 0x363644, 0x4e4e5e, 0x74748a];
const MAIL: Ramp = [0x120e14, 0x28212a, 0x443a40, 0x6a5c5a, 0xa08c7c];
const GOLD: Ramp = [0x3a2010, 0x6a4418, 0xa87428, 0xdca840, 0xffe89a];
const ROBE: Ramp = [0x14060e, 0x2c0c18, 0x4c1624, 0x702434, 0x96404a];
const BEARD: Ramp = [0x2a2830, 0x56525c, 0x8a8690, 0xb8b4ba, 0xe4e0e2];
const BLACKBEARD: Ramp = [0x050408, 0x0c0a12, 0x18141f, 0x2a2434, 0x443a50];
const FIRE = [0x8a2408, 0xe05a14, 0xffa830, 0xfff4c8] as const;
/** Третья фаза: жар болезни, тусклое серо-красное тление (владелец 2026-12-25). */
const FEVER = [0x2e1c20, 0x5c2e30, 0x8e463e, 0xb87864] as const;
type Pt = [number, number];

/** Лицо окаменевшего гнома в темноте: лоб, закрытые веки, широкий нос, борода лопатой. */
function stoneFace(r: Raster, x: number, y: number, q: number): void {
  // борода лопатой, пряди
  r.poly([[x - q * 0.95, y + q * 0.3], [x + q * 0.95, y + q * 0.3], [x + q * 0.85, y + q * 1.5], [x + q * 0.3, y + q * 2.2], [x - q * 0.3, y + q * 2.2], [x - q * 0.85, y + q * 1.5]] as Pt[], STONE, { bias: -0.02, round: 0.5 });
  for (const d of [-0.5, 0, 0.5]) r.line(x + d * q, y + q, x + d * q * 0.6, y + q * 2, STONE[1]);
  // лицо и шлем с ободом
  r.rect(x - q * 0.8, y - q * 0.4, q * 1.6, q, STONE[2]); r.ellipse(x, y - q * 0.4, q, q, STONE, { bias: -0.04, clip: (_x, b) => b < y - q * 0.3 });
  r.rect(x - q, y - q * 0.45, q * 2, 2, STONE[3]); r.rect(x - q, y - q * 0.45 + 2, q * 2, 1, STONE[0]); r.rect(x - 0.5, y - q * 1.4, 2, q, STONE[3]);
  // закрытые веки, широкий нос, усы
  for (const d of [-1, 1]) { r.rect(x + d * q * 0.5 - 1, y + 1, 3, 1, STONE[1]); r.line(x, y + q * 0.6, x + d * q * 0.8, y + q * 0.9, STONE[4]); }
  r.rect(x - 1, y, 3, Math.max(2, Math.round(q * 0.5)), STONE[3]);
}

/** bare - без трона и ступеней: король, который сошел с места. */
export function lastKing(look = 1, bare = false): Raster {
  const HOT = look === 3 ? FEVER : FIRE;
  const r = new Raster(W, H), both = (f: (X: (d: number) => number, s: number) => void): void => { for (const s of [-1, 1]) f((d) => C + s * d, s); };
  if (!bare) {
  // трон за спиной: приземистый, широкий, пять зубцов
  r.poly([[C - 30, 58], [C - 30, 20], [C - 26, 9], [C - 21, 17], [C - 13, 5], [C - 7, 14], [C, 1], [C + 7, 14], [C + 13, 5], [C + 21, 17], [C + 26, 9], [C + 30, 20], [C + 30, 58]] as Pt[], STONE, { bias: -0.2, round: 0.25 });
  both((X, s) => { for (const [p, q, u, v] of [[30, 20, 26, 10], [26, 10, 21, 18], [21, 18, 13, 6], [13, 6, 7, 15], [7, 15, 0, 2]]) r.line(X(p), q, X(u), v, GOLD[s < 0 ? 2 : 1]); });
  r.line(C + 18, 14, C + 22, 25, STONE[0]); r.line(C + 22, 25, C + 27, 29, STONE[0]);
  // каменные гости смотрят из-за трона
  if (look > 1) for (const [x, y, q] of look === 3 ? [[10, 28, 6], [94, 28, 6], [20, 14, 5], [84, 14, 5]] : [[11, 28, 6], [93, 28, 6]]) stoneFace(r, x, y, q);
  // ступени
  r.rect(6, 53, 92, 5, STONE[2]); r.rect(6, 53, 92, 1, STONE[4]); r.rect(6, 57, 92, 1, STONE[0]); r.rect(0, 58, W, 6, STONE[1]); r.rect(0, 58, W, 1, STONE[3]);
  for (const x of [22, 41, 66, 85]) r.line(x, 54, x + 1, 56, STONE[0]); for (const x of [12, 33, 58, 77]) r.line(x, 59, x, 63, STONE[0]);
  }
  // плащ лежит на ступенях
  r.poly([[C - 27, 30], [C + 27, 30], [C + 35, 50], [C + 39, 57], [C + 24, 58], [C - 26, 58], [C - 40, 57], [C - 35, 50]] as Pt[], ROBE, { bias: -0.06, round: 0.7 });
  for (const [p, q] of [[-26, -33], [-20, -25], [20, 25], [27, 34]]) r.line(C + p, 40, C + q, 56, ROBE[0]);
  both((X, s) => { r.line(X(28), 37, X(39), 57, GOLD[s < 0 ? 2 : 1]); });
  // ноги: короткие столбы, сапоги в бронзе
  both((X, s) => { r.poly([[X(3), 43], [X(17), 43], [X(17), 53], [X(3), 53]] as Pt[], MAIL, { bias: s < 0 ? 0.02 : -0.12, round: 0.9 }); r.ellipse(X(10), 45, 5, 4, GOLD, { bias: s < 0 ? -0.02 : -0.16 }); r.ellipse(X(11), 53.5, 9, 3.6, MAIL, { bias: s < 0 ? 0.08 : -0.06 }); r.rect(Math.min(X(4), X(18)), 50, 15, 1, GOLD[1]); });
  // бочка в латах, пояс с пряжкой
  r.poly([[C - 22, 30], [C + 22, 30], [C + 22, 40], [C + 18, 46], [C - 18, 46], [C - 22, 40]] as Pt[], MAIL, { bias: 0, round: 0.95 });
  r.rect(C - 20, 41, 41, 4, GOLD[1]); r.rect(C - 20, 41, 26, 1, GOLD[3]); r.rect(C - 20, 44, 41, 1, GOLD[0]);
  // левая рука в латной перчатке
  r.poly([[C - 24, 34], [C - 33, 35], [C - 39, 46], [C - 28, 47]] as Pt[], MAIL, { bias: 0.06, round: 0.9 });
  r.rect(C - 40, 42, 13, 3, GOLD[2]); r.rect(C - 40, 42, 9, 1, GOLD[4]); r.ellipse(C - 34, 48.5, 7, 4.6, MAIL, { bias: 0.12 }); for (const d of [-39, -35, -31]) { r.rect(C + d, 48, 3, 4, MAIL[3]); r.rect(C + d, 48, 1, 4, MAIL[4]); r.rect(C + d + 3, 48, 1, 4, MAIL[0]); }
  // правая окаменела до плеча
  r.poly([[C + 24, 34], [C + 33, 35], [C + 40, 46], [C + 28, 47]] as Pt[], STONE, { bias: 0.02, round: 0.8 }); r.ellipse(C + 34, 48.5, 7.4, 5, STONE, { bias: 0.08 }); for (const d of [29, 33, 37]) { r.rect(C + d, 48, 3, 5, STONE[3]); r.rect(C + d, 48, 1, 5, STONE[4]); r.rect(C + d + 3, 48, 1, 5, STONE[0]); }
  r.line(C + 28, 36, C + 32, 40, STONE[0]); r.line(C + 32, 40, C + 30, 45, STONE[0]);
  // оплечья: ярус латный, ярус золотой, рог
  both((X, s) => {
    r.ellipse(X(27), 33, 10, 5.4, MAIL, { bias: s < 0 ? 0.04 : -0.14 }); r.ellipse(X(26), 29.5, 10, 5.6, GOLD, { bias: s < 0 ? 0.02 : -0.16 });
    r.poly([[X(27), 28], [X(37), 17], [X(35), 31]] as Pt[], GOLD, { bias: s < 0 ? 0.1 : -0.16 }); r.poly([[X(19), 28], [X(24), 19], [X(27), 28]] as Pt[], GOLD, { bias: s < 0 ? 0.06 : -0.2 });
    r.rect(X(26) - 1, 29, 3, 3, 0x5a1020); r.set(X(26), 30, look === 1 ? 0xb03040 : HOT[2]);
  });
  // шлем: пустота внутри, забрало
  r.ellipse(C, 29, 13, 10.5, MAIL, { bias: 0.02 }); r.poly([[C - 9, 26], [C + 9, 26], [C + 8, 35], [C, 38], [C - 8, 35]] as Pt[], 0x030206);
  if (look < 3) {
    both((X, s) => { const w = look === 1 ? 4 : 5; for (let i = 0; i < w; i++) { const x = X(2 + i), y = 31 - Math.floor(i * 0.5); r.set(x, y, i === 0 || i === w - 1 ? HOT[1] : i === 2 && look === 2 ? HOT[3] : HOT[2]); if (look === 2) r.set(x, y + 1, HOT[1]); } r.poly([[X(1), 25], [X(10), 23], [X(11), 28], [X(2), 30]] as Pt[], MAIL, { bias: s < 0 ? 0.14 : -0.02 }); });
    r.rect(C - 1, 25, 2, 10, MAIL[3]); r.rect(C - 1, 25, 1, 10, MAIL[4]);
  }
  both((X, s) => { r.poly([[X(13), 24], [X(8), 27], [X(8), 36], [X(12), 38], [X(14), 32]] as Pt[], MAIL, { bias: s < 0 ? 0.08 : -0.12, round: 0.7 }); r.line(X(9), 28, X(9), 36, GOLD[s < 0 ? 3 : 1]); });
  // корона: тяжелая, один зубец сломан
  r.poly([[C - 14, 24], [C + 14, 24], [C + 13, 19], [C - 13, 19]] as Pt[], GOLD, { round: 0.95 });
  for (const [x, h, w] of [[-12, 5, 2.6], [-6, 6, 2.8], [0, 8, 3.2], [6, 6, 2.8], [12, 2, 2.6]]) r.poly([[C + x - w, 20], [C + x, 20 - h], [C + x + w, 20]] as Pt[], GOLD, { bias: x < 0 ? 0.08 : -0.08, round: 0.6 });
  for (const x of [-8, 0, 8]) r.rect(C + x - 1, 21, 2, 2, look === 1 ? 0x7a1428 : HOT[2]);
  // борода лопатой до колен, четыре косы в кольцах
  const bd = look === 1 ? BEARD : BLACKBEARD;
  if (look < 3) {
    r.poly([[C - 11, 34], [C - 4, 36], [C + 4, 36], [C + 11, 34], [C + 14, 42], [C + 12, 49], [C + 6, 52], [C, 53], [C - 6, 52], [C - 12, 49], [C - 14, 42]] as Pt[], bd, { round: 0.9 });
    for (const x of [-7, 0, 7]) r.line(C + x * 0.6, 37, C + x, 51, bd[0]);
    for (let y = 39; y < 49; y += 3) for (const x of [-10, -3, 4, 10]) { r.line(C + x - 2, y, C + x, y + 1, bd[1]); r.line(C + x + 1, y, C + x, y + 1, bd[4]); }
    for (const x of [-10, -4, 3, 9]) { r.rect(C + x - 1, 48, 4, 2, GOLD[x < 0 ? 3 : 2]); r.rect(C + x - 1, 50, 3, 2, bd[1]); }
  } else {
    // пасть от глазниц до пояса: внутри съеденный свет
    const maw = (y: number): number => (y < 34 ? 3 + (y - 25) * 0.8 : 10 - (y - 34) * 0.36) + (y % 4 === 0 ? 1 : 0);
    for (let y = 25; y < 53; y++) { const w = maw(y), m = Math.sin(y * 0.3); for (let x = -w - 2; x <= w + 2; x++) { const d = Math.abs(x) / w; r.set(C + m + x, y, d > 1 ? 0x030206 : d > 0.8 ? HOT[0] : d > 0.56 ? HOT[1] : d > 0.28 ? HOT[2] : HOT[3]); } }
    for (let y = 28; y < 51; y += 4) both((X, s) => { const w = maw(y), m = Math.sin(y * 0.3); r.poly([[X(w + 2) + m, y - 2], [X(w * 0.3) + m, y + 1], [X(w + 2) + m, y + 2]] as Pt[], s < 0 ? BLACKBEARD : DARK, { bias: 0.15 }); });
    both((X) => { for (let i = 0; i < 4; i++) { r.set(X(5 + i), 28 - i, HOT[2]); r.set(X(5 + i), 29 - i, HOT[1]); } });
  }
  // трещины света на латах
  if (look > 1) both((X, s) => { r.line(X(15), 34, X(19), 38, HOT[1]); r.line(X(19), 38, X(17), 41, HOT[0]); if (look === 3) { r.line(X(20), 32, X(24), 36, HOT[2]); r.line(X(24), 36, X(22 - s), 41, HOT[1]); r.line(X(8), 46, X(12), 51, HOT[1]); } });
  return r;
}

/** Корона на полу: лежит на боку. */
export function crownRaster(): Raster {
  const r = new Raster(26, 17);
  r.ellipse(13, 11, 11, 4.6, GOLD, { bias: -0.16 }); r.ellipse(13, 10, 8, 2.6, 0x1a0c08);
  for (const [x, y, dx, h] of [[3, 9, -2, 6], [8, 7, -1, 6], [13, 6, 0, 6], [18, 7, 1, 5], [23, 9, 1, 2]]) r.poly([[x - 2, y + 2], [x + dx, y - h], [x + 2, y + 2]] as Pt[], GOLD, { bias: x < 13 ? 0.12 : -0.06 });
  for (let x = 3; x < 24; x++) r.set(x, 12 + Math.round(Math.sqrt(Math.max(0, 1 - ((x - 13) / 11) ** 2)) * 2), GOLD[4]);
  for (const x of [7, 13, 19]) r.rect(x - 1, 13, 2, 2, 0x8a1a2c);
  return r.outlined();
}

/** Латная рука короля, тянется справа налево: пальцы раскрыты или сжаты на фонаре. */
export function handRaster(fist = false): Raster {
  const r = new Raster(74, 40), M = MAIL;
  r.poly([[74, 4], [40, 9], [36, 26], [74, 34]] as Pt[], ROBE, { bias: -0.05, round: 0.8 }); r.poly([[60, 5], [38, 8], [35, 27], [60, 31]] as Pt[], M, { bias: 0.02, round: 0.9 });
  r.poly([[46, 6], [40, 7], [37, 28], [44, 30]] as Pt[], GOLD, { round: 0.8 });
  r.ellipse(30, 17, 11, 10, M, { bias: 0.04 });
  const fingers: Pt[][] = fist ? [[[26, 8], [14, 7], [9, 13], [15, 17]], [[24, 14], [11, 14], [8, 19], [14, 22]], [[24, 20], [11, 20], [9, 25], [15, 27]], [[26, 26], [15, 27], [13, 31], [18, 32]]] : [[[26, 8], [15, 3], [3, 4]], [[23, 13], [11, 10], [0, 12]], [[23, 19], [11, 19], [1, 22]], [[26, 25], [15, 27], [6, 31]]];
  for (const f of fingers) for (let i = 0; i + 1 < f.length; i++) { const [a, b] = [f[i], f[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let k = 0; k <= n; k++) r.ellipse(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, 3.2 - i * 0.5, 2.9 - i * 0.4, M, { bias: 0.06 }); r.ellipse(b[0], b[1], 2.6, 2.4, GOLD, { bias: -0.1 }); }
  const th: Pt[] = fist ? [[32, 9], [22, 3], [12, 5]] : [[33, 9], [26, 1], [17, -1]];
  for (let i = 0; i < 2; i++) for (let k = 0; k <= 12; k++) r.ellipse(th[i][0] + ((th[i + 1][0] - th[i][0]) * k) / 12, th[i][1] + ((th[i + 1][1] - th[i][1]) * k) / 12, 3, 2.8, M, { bias: 0.08 });
  return r.outlined();
}

/** Каменный гость за столом короля: гном с кружкой, лицо к проходу. */
export function stoneGuest(): Raster {
  const r = new Raster(26, 34), C2 = 13;
  r.poly([[C2 - 9, 15], [C2 + 9, 15], [C2 + 11, 33], [C2 - 11, 33]] as Pt[], STONE, { bias: -0.04, round: 0.8 });
  for (const s of [-1, 1]) r.ellipse(C2 + s * 9, 18, 4, 5, STONE, { bias: s < 0 ? 0.06 : -0.1 });
  stoneFace(r, C2, 11, 7);
  r.rect(C2 + 6, 21, 5, 6, STONE[3]); r.rect(C2 + 6, 21, 5, 1, STONE[4]); r.rect(C2 + 11, 22, 1, 4, STONE[2]);
  return r.outlined();
}
