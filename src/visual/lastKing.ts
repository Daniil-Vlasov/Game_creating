import { rng } from './pixelArt';
import { Raster, type Ramp } from './spriteKit';

/**
 * Гаситель (v0.13.17, владелец): последний король гномов. Так и сидит на троне, вокруг каменные гости, а болезнь дошла до его руки.
 * look: 1 - король под короной, тьма у него за спиной; 2 - из темноты смотрят его каменные гости, борода почернела;
 * 3 - забрало разошлось пастью, внутри весь проглоченный свет, каменных гостей вокруг больше.
 */
const W = 110, H = 92, C = 55;
/** Где светится лицо на спрайте (доли ширины и высоты): туда сцена кладет свет. */
export const CRACK_AT = { x: 0.5, y: 36 / 94 } as const;

const DARK: Ramp = [0x030206, 0x07050c, 0x0c0914, 0x171126, 0x2c2142];
const STONE: Ramp = [0x14131c, 0x23222e, 0x363644, 0x4e4e5e, 0x74748a];
const MAIL: Ramp = [0x120e14, 0x28212a, 0x443a40, 0x6a5c5a, 0xa08c7c];
const GOLD: Ramp = [0x3a2010, 0x6a4418, 0xa87428, 0xdca840, 0xffe89a];
const ROBE: Ramp = [0x14060e, 0x2c0c18, 0x4c1624, 0x702434, 0x96404a];
const BEARD: Ramp = [0x2a2830, 0x56525c, 0x8a8690, 0xb8b4ba, 0xe4e0e2];
const BLACKBEARD: Ramp = [0x050408, 0x0c0a12, 0x18141f, 0x2a2434, 0x443a50];
const HOT = [0x8a2408, 0xe05a14, 0xffa830, 0xfff4c8] as const;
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

export function lastKing(look = 1): Raster {
  const r = new Raster(W, H), g = rng(19);
  const both = (f: (X: (d: number) => number, s: number) => void): void => { for (const s of [-1, 1]) f((d) => C + s * d, s); };
  /** Щупальце или язык тьмы: дуга из кругов, сужается. */
  const wisp = (pts: Pt[], w: number, ramp: Ramp | number = DARK): void => {
    for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let k = 0; k <= n; k++) { const t = (i + k / n) / (pts.length - 1), q = Math.max(0.6, w * (1 - t * 0.9)); r.ellipse(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, q, q, ramp, { noHi: true }); } }
  };
  // тьма за троном: рваное облако с языками
  const grow = look === 1 ? 0 : look === 2 ? 4 : 7;
  for (let i = 0; i < 13; i++) { const a = Math.PI + (i / 12) * Math.PI, R = 34 + grow + g() * 7, x = C + Math.cos(a) * (R + 6), y = 44 + Math.sin(a) * R; wisp([[C + Math.cos(a) * 20, 46 + Math.sin(a) * 18], [x, y], [x + Math.cos(a + 0.8) * 9, Math.max(1, y + Math.sin(a + 0.8) * 9 - 3)]], 8 + g() * 3); }
  r.ellipse(C, 48, 38 + grow, 34 + grow * 0.6, DARK, { noHi: true });
  both((X) => { for (const [a, y, b] of [[38, 70, 52], [42, 82, 53], [34, 58, 50]] as const) wisp([[X(28), y - 8], [X(a), y], [X(b - 2 + grow * 0.2), y + 4 - g() * 12]], 6); });
  // трон: спинка с пятью зубцами, бронзовая кромка, трещины
  r.poly([[C - 21, H], [C - 23, 28], [C - 19, 12], [C - 14, 22], [C - 10, 5], [C - 5, 16], [C, 0], [C + 5, 16], [C + 10, 5], [C + 14, 22], [C + 19, 12], [C + 23, 28], [C + 21, H]] as Pt[], STONE, { bias: -0.12, round: 0.25 });
  both((X, s) => { for (const [a, b, c, d] of [[21, 29, 18, 16], [18, 16, 14, 24], [14, 24, 10, 9], [10, 9, 5, 18], [5, 18, 0, 4]]) r.line(X(a), b, X(c), d, GOLD[s < 0 ? 3 : 1]); });
  r.line(C + 14, 26, C + 18, 36, STONE[0]); r.line(C + 18, 36, C + 15, 46, STONE[0]); r.line(C - 17, 24, C - 14, 33, STONE[0]);
  // каменные гости: лица смотрят из темноты
  if (look > 1) {
    const guests: [number, number, number][] = [[13, 24, 8], [97, 24, 8]];
    if (look === 3) guests.push([9, 54, 8], [101, 54, 8]);
    for (const [x, y, q] of guests) stoneFace(r, x, y, q);
  }
  // подлокотники: львиные морды из камня
  both((X, s) => {
    r.poly([[X(19), 60], [X(36), 60], [X(37), H], [X(19), H]] as Pt[], STONE, { bias: s < 0 ? 0.02 : -0.14, round: 0.5 });
    r.rect(Math.min(X(18), X(38)), 58, 21, 3, STONE[s < 0 ? 4 : 2]); r.rect(Math.min(X(18), X(38)), 61, 21, 1, GOLD[s < 0 ? 2 : 1]);
r.poly([[X(28), 66], [X(33), 74], [X(28), 82], [X(23), 74]] as Pt[], GOLD, { bias: s < 0 ? -0.1 : -0.25, round: 0.4 }); r.rect(X(28) - 1, 73, 2, 3, 0x5a1020);
  });
  // мантия и ноги: колени к зрителю, сапоги в бронзе
  r.poly([[C - 19, 62], [C + 19, 62], [C + 23, H], [C - 23, H]] as Pt[], ROBE, { bias: -0.05, round: 0.8 });
  for (const [a, b] of [[-15, -18], [-4, -5], [5, 6], [15, 19]]) r.line(C + a, 66, C + b, H - 1, ROBE[0]);
  both((X, s) => {
    r.ellipse(X(11), 68, 9, 8, MAIL, { bias: s < 0 ? 0.08 : -0.06 }); r.poly([[X(5), 70], [X(18), 70], [X(18), 86], [X(5), 86]] as Pt[], MAIL, { bias: s < 0 ? 0.02 : -0.1, round: 0.9 });
    r.ellipse(X(11), 67, 4.5, 4.5, GOLD, { bias: s < 0 ? 0 : -0.15 }); for (const y of [77, 82]) r.rect(Math.min(X(5), X(18)), y, 13, 1, MAIL[0]); r.ellipse(X(12), 88, 9, 4, MAIL, { bias: 0.05 }); r.rect(Math.min(X(4), X(20)), 86, 16, 1, GOLD[1]);
  });
  // корпус в латах
  r.poly([[C - 22, 38], [C + 22, 38], [C + 19, 62], [C + 15, 68], [C - 15, 68], [C - 19, 62]] as Pt[], MAIL, { bias: 0, round: 0.95 });
  r.rect(C - 18, 60, 36, 4, GOLD[1]); r.rect(C - 18, 60, 22, 1, GOLD[3]); r.ellipse(C, 62, 5, 4, GOLD);
  // живая рука короля на подлокотнике: латная перчатка
  r.poly([[C - 27, 42], [C - 18, 44], [C - 21, 58], [C - 31, 60]] as Pt[], MAIL, { bias: 0.05, round: 0.9 });
  r.ellipse(C - 28, 58, 7, 5, MAIL, { bias: 0.12 }); for (const d of [-33, -29, -25, -21]) { r.rect(C + d, 58, 3, 6, MAIL[3]); r.rect(C + d, 58, 1, 6, MAIL[4]); r.rect(C + d + 3, 59, 1, 5, MAIL[0]); }
  // вторая рука окаменела
  const claw = (sx: number, sy: number, ex: number, ey: number, s: number, k: number): void => {
    wisp([[sx, sy], [(sx + ex) / 2 + s * 7 * k, (sy + ey) / 2 - 5 * k], [ex, ey]], 6.5 * k, STONE); r.ellipse(ex, ey, 6 * k, 5 * k, STONE);
    // пальцы короткие и толстые, гномьи
    for (const [dx, dy] of [[-6, 7], [-2, 9], [2, 9], [6, 7]]) { const a = ex + dx * k; r.poly([[a - 2, ey], [a + 2, ey], [a + 2, ey + dy * k], [a - 2, ey + dy * k]] as Pt[], STONE, { bias: 0.05, round: 0.6 }); r.line(a + 2, ey + 1, a + 2, ey + dy * k - 1, STONE[0]); r.rect(a - 1, ey + dy * k - 2, 2, 1, STONE[4]); }
  };
  claw(C + 24, 44, C + 32, 66, 1, 1.15);
  // оплечья ярусами
  both((X, s) => {
    for (const [d, y, a, b, m] of [[23, 46, 9, 6, MAIL], [23, 41, 11, 7, MAIL], [21, 37, 10, 6, GOLD]] as const) r.ellipse(X(d), y, a, b, m, { bias: s < 0 ? 0.04 : -0.14 });
    r.poly([[X(24), 35], [X(30), 25], [X(29), 37]] as Pt[], GOLD, { bias: s < 0 ? 0.1 : -0.15 }); r.poly([[X(30), 38], [X(37), 31], [X(34), 42]] as Pt[], GOLD, { bias: s < 0 ? 0.05 : -0.2 });
  });
  // шлем: пустота внутри, забрало с прорезью
  r.ellipse(C, 31, 13, 14, MAIL, { bias: 0.02 });
  r.poly([[C - 9, 28], [C + 9, 28], [C + 8, 40], [C, 45], [C - 8, 40]] as Pt[], 0x030206);
  if (look < 3) {
    // глаза - узкие угли под надбровьем
    both((X, s) => { const w = look === 1 ? 4 : 5; for (let i = 0; i < w; i++) { const x = X(2 + i), y = 33 - Math.floor(i * 0.5); r.set(x, y, i === 0 || i === w - 1 ? HOT[1] : HOT[2]); if (look === 2) { r.set(x, y + 1, HOT[1]); if (i === 2) r.set(x, y, HOT[3]); } if (look === 1 && i === 1) r.set(x, y, HOT[3]); } r.poly([[X(1), 27], [X(10), 25], [X(11), 30], [X(2), 32]] as Pt[], MAIL, { bias: s < 0 ? 0.14 : -0.02 }); });
    r.rect(C - 1, 27, 2, 11, MAIL[3]); r.rect(C - 1, 27, 1, 11, MAIL[4]);
  }
  both((X, s) => { r.poly([[X(13), 26], [X(8), 29], [X(7), 41], [X(12), 44], [X(14), 36]] as Pt[], MAIL, { bias: s < 0 ? 0.08 : -0.12, round: 0.7 }); r.line(X(9), 30, X(8), 41, GOLD[s < 0 ? 3 : 1]); });
  // корона: железные шипы в золоте, один сломан
  r.poly([[C - 14, 24], [C + 14, 24], [C + 13, 19], [C - 13, 19]] as Pt[], GOLD, { round: 0.95 });
  for (const [x, h, w] of [[-12, 8, 2.4], [-6, 12, 2.6], [0, 17, 3], [6, 12, 2.6], [12, 3, 2.4]]) r.poly([[C + x - w, 20], [C + x, 20 - h], [C + x + w, 20]] as Pt[], GOLD, { bias: x < 0 ? 0.08 : -0.08, round: 0.6 });
  for (const x of [-7, 0, 7]) { r.rect(C + x - 1, 21, 2, 2, look === 1 ? 0x5a1020 : HOT[2]); }
  // борода: косы до пояса; чем дальше, тем чернее
  const bd = look === 1 ? BEARD : BLACKBEARD;
  if (look < 3) {
    r.poly([[C - 10, 38], [C - 4, 42], [C + 4, 42], [C + 10, 38], [C + 12, 50], [C + 7, 60], [C + 2, 67], [C, 70], [C - 2, 67], [C - 7, 60], [C - 12, 50]] as Pt[], bd, { round: 0.9 });
    for (const x of [-4, 4]) r.line(C + x, 43, C + x * 0.5, 64, bd[0]);
    for (let y = 45; y < 62; y += 4) for (const x of [-7, 0, 7]) { if (Math.abs(x) && y > 56) continue; r.line(C + x - 2, y, C + x, y + 2, bd[1]); r.line(C + x + 2, y, C + x, y + 2, bd[1]); }
    r.rect(C - 2, 64, 5, 2, GOLD[3]); for (const x of [-7, 6]) r.rect(C + x - 1, 57, 3, 2, GOLD[2]);
    if (look === 1) for (const [x, y] of [[-5, 62], [5, 60], [0, 69], [-9, 54]]) r.line(C + x, y, C + x, y + 4, BLACKBEARD[1]);
    else both((X) => { wisp([[X(8), 52], [X(13), 60], [X(10), 70]], 2.4, BLACKBEARD); });
  } else {
    // пасть от глазниц до пояса: внутри съеденный свет
    const maw = (y: number): number => (y < 40 ? 3 + (y - 28) * 0.45 : 9.4 - (y - 40) * 0.24) + (y % 5 === 0 ? 1 : 0);
    for (let y = 28; y < 69; y++) { const w = maw(y), m = Math.sin(y * 0.3); for (let x = -w - 2; x <= w + 2; x++) { const d = Math.abs(x) / w; r.set(C + m + x, y, d > 1 ? 0x030206 : d > 0.8 ? HOT[0] : d > 0.56 ? HOT[1] : d > 0.28 ? HOT[2] : HOT[3]); } }
    for (let y = 31; y < 66; y += 5) both((X, s) => { const w = maw(y), m = Math.sin(y * 0.3); r.poly([[X(w + 2) + m, y - 2], [X(w * 0.3) + m, y + 1], [X(w + 2) + m, y + 2]] as Pt[], s < 0 ? BLACKBEARD : DARK, { bias: 0.15 }); });
    both((X) => { for (let i = 0; i < 5; i++) { r.set(X(5 + i), 31 - i, HOT[2]); r.set(X(5 + i), 32 - i, HOT[1]); } r.rect(X(8) - 1, 28, 2, 1, HOT[3]); wisp([[X(12), 46], [X(16), 58], [X(12), 72]], 3, BLACKBEARD); });
  }
  // трещины света на латах
  if (look > 1) both((X, s) => { r.line(X(10), 50, X(15), 55, HOT[1]); r.line(X(15), 55, X(13), 60, HOT[0]); if (look === 3) { r.line(X(17), 44, X(22), 50, HOT[2]); r.line(X(22), 50, X(20 - s), 56, HOT[1]); r.line(X(9), 72, X(13), 80, HOT[1]); } });
  return r;
}
