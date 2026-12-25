import { F, Fine, type Paint, type Stuff } from './fineKit';
import { ramp, type Raster } from './spriteKit';

/**
 * Герой со спины поднимает фонарь (v0.13.4, ворота подземелья): сгибается, берет разгон снизу, разгибает спину
 * и выносит руку вверх. Холст шире и выше обычного hero-back, ноги на том же месте: ставить с origin (0.5, 1).

 * С 0.15 рисует мелкая кисть: пиксель втрое меньше, на экране тот же размер, поэтому масштаб картинки делить на F.
 */
const OX = 14, OY = 22, W = OX * 2 + 36, H = 46 + OY;

/** bend - наклон спины (1 - согнут, меньше 0 - прогнулся назад), x и y - кисть в координатах hero-back, swing - качание фонаря, ms - сколько держать кадр. */
interface Pose { bend: number; x: number; y: number; swing: number; ms: number; /** 0..1 - опустился на колено. */ kneel?: number }

/** Стоит с пустой рукой, фонарь на полу справа. */
const IDLE: Pose = { bend: 0, x: 30.5, y: 23.5, swing: 0, ms: 0 };
/** Кадр, в котором рука взялась за кольцо: до него фонарь стоит на полу. */
export const GRAB = 3;
export const LIFT: readonly Pose[] = [
  { bend: 0.22, x: 32, y: 26, swing: 0, ms: 110 },
  { bend: 0.5, x: 34, y: 29, swing: 0, ms: 110 },
  { bend: 0.8, x: 36, y: 32, swing: 0, ms: 120 },
  { bend: 1, x: 37, y: 34, swing: 0, ms: 360 },
  { bend: 0.86, x: 37.5, y: 32, swing: -1, ms: 90 },
  { bend: 0.62, x: 37, y: 27, swing: -2, ms: 80 },
  { bend: 0.36, x: 40, y: 20, swing: -2, ms: 80 },
  { bend: 0.14, x: 40.5, y: 11, swing: -1, ms: 80 },
  { bend: -0.04, x: 39, y: 3, swing: 0, ms: 90 },
  { bend: -0.16, x: 36.5, y: -4, swing: 1, ms: 110 },
  { bend: -0.24, x: 35, y: -8, swing: 2, ms: 150 },
  { bend: -0.18, x: 35, y: -7, swing: 0, ms: 0 },
];

/** Падение (v0.13.16): шатнуло, фонарь выскользнул, колено на земле, голова опущена, ладонь в пол. */
export const FALL: readonly Pose[] = [
  { bend: 0.1, x: 31, y: 24, swing: 1, ms: 220 },
  { bend: -0.12, x: 34, y: 21, swing: -1, ms: 260 },
  { bend: 0.24, x: 33, y: 25, swing: 0, ms: 150, kneel: 0.15 },
  { bend: 0.3, x: 34, y: 28, swing: 0, ms: 120, kneel: 0.5 },
  { bend: 0.36, x: 35, y: 34, swing: 0, ms: 140, kneel: 0.85 },
  { bend: 0.44, x: 35, y: 41, swing: 0, ms: 420, kneel: 1 },
  { bend: 0.56, x: 35, y: 43, swing: 0, ms: 0, kneel: 1 },
];
/** С этого кадра фонаря в руке нет. */
export const DROP = 2;
export const heroFall = (i: number, lit: boolean): Raster => heroPose(FALL[i], lit, i >= DROP);

/** Колдует: пустая ладонь поднята, фонарь на полу. */
export const heroCast = (lit: boolean): Raster => heroPose({ bend: -0.1, x: 37, y: 5, swing: 0, ms: 0 }, lit, true);
/** Ладонь от ног героя, в пикселях спрайта. */
export const CAST_HAND = { x: 21, y: -43 } as const;

/** Центр стекла фонаря от ног героя, в пикселях спрайта. */
export const liftLantern = (i: number): { x: number; y: number } => ({ x: Math.round(LIFT[i].x) + LIFT[i].swing - 18, y: Math.round(LIFT[i].y) + 6 - 46 });

/** Кадр подъема; i = -1 - герой стоит, фонарь на полу. */
export function heroLift(i: number, lit = true): Raster {
  return heroPose(LIFT[i] ?? IDLE, lit, i < GRAB);
}

/** Стоит в бою: фонарь в опущенной руке. */
export const heroStand = (lit: boolean): Raster => heroPose({ ...IDLE, swing: -1 }, lit, false);

const cloth = (r: ReturnType<typeof ramp>, m: Stuff): Paint => ({ r, m });
const CLOAK = cloth(ramp(0x2a4e62, 0x8ad0d0, 0x140a2a), 'silk'), MANTLE = cloth(ramp(0x3a6c78, 0xa8e0d0, 0x140a2a), 'silk'), SCARF = cloth(ramp(0x2a3a92, 0x90a8f0, 0x0c0828), 'fur'), LEATHER = cloth(ramp(0x6a4426), 'skin'), BRASS = cloth(ramp(0xd8a830), 'skin');

function heroPose(p: Pose, lit: boolean, bare: boolean): Raster {
  const kn = p.kneel ?? 0, b = p.bend, up = Math.max(0, Math.min(1, (24 - p.y) / 30));
  const r = new Fine(W, H), C = CLOAK.r, M = MANTLE.r;
  // наклон вперед: все выше пояса опускается, плечи становятся шире, голова уходит за них
  const Y = (y: number): number => OY + y + (y < 34 ? b * 13 * ((34 - y) / 34) : 0) + kn * 12 * Math.min(1, Math.max(0, (45 - y) / 24));
  const X = (x: number, y: number): number => OX + 16 + (x - 16) * (1 + (y < 34 ? Math.max(0, b) * 0.13 : 0));
  const pt = (x: number, y: number): [number, number] => [X(x, y), Y(y)];
  const hem = Math.max(0, b) * 2 + kn * 3, L = OX + 1 - hem, R = OX + 31 + hem;

  // подошва из-под плаща: стоит на колене
  if (kn > 0.4) { r.blob(OX + 5 - hem, OY + 43.6, 4.2, 2.3, LEATHER, { bias: -0.08 }); r.hair([[OX + 1.4 - hem, OY + 45], [OX + 8.6 - hem, OY + 45]], LEATHER.r[0], 2); }
  r.shape([pt(6.4, 15), pt(25.6, 15), pt(28, 27), [R - 1, OY + 38], [R, OY + 46.6], [L, OY + 46.6], [L + 1, OY + 38], pt(4, 27)], CLOAK, { soft: 7 });
  // складки плаща: борозда и светлый край слева
  for (const [fx, spread, y0] of [[6.8, -0.17, 25], [10.2, -0.1, 23], [14, -0.03, 24], [18, 0.06, 23], [21.6, 0.13, 24], [25, 0.17, 26]] as const) {
    const f = (y: number, d = 0): [number, number] => [X(fx + (y - 23) * spread + d, y), Y(y)], mid = (y0 + 46) / 2;
    r.hair([f(y0), f(mid, 0.4), f(45.8)], C[0], 2, 0.6, true); r.hair([f(y0 + 2, 0.7), f(mid, 1.1), f(45.8, 0.8)], C[1], 2, 0.45, true); r.hair([f(y0 + 1, -0.8), f(mid, -0.5), f(45.8, -0.9)], C[3], 1, 0.55, true); r.hair([f(y0 + 5, -1.2), f(mid + 2, -0.9), f(45, -1.3)], C[3], 1, 0.28, true);
  }
  r.hair([[L + 0.6, OY + 44.9], [OX + 16, OY + 45.3], [R - 0.6, OY + 44.9]], M[2], 1, 0.6, true); // шов подола
  if (b > 0.3) { r.hair([pt(16, 21), pt(16, 27), pt(16, 33)], C[3], 2, 0.6, true); for (const y of [26, 30]) r.hair([pt(8, y + 1.8), pt(16, y), pt(24, y + 1.8)], C[1], 2, 0.7, true); }
  // ремень и сумка
  r.tube([pt(25.4, 19.6), pt(16, 26.6), pt(6.4, 33)], 1.05, 1.05, LEATHER); r.hair([pt(25, 19.2), pt(16, 25.9), pt(6.6, 32.2)], LEATHER.r[4], 1, 0.4, true); r.hair([pt(25.6, 20.4), pt(16, 27.4), pt(7, 33.6)], LEATHER.r[0], 1, 0.6, true);
  const [bx, by] = pt(13.4, 28.5); r.dot(bx, by, 0.95, BRASS.r[1]); r.dot(bx - 0.1, by - 0.1, 0.72, BRASS.r[3]); r.dot(bx, by, 0.34, LEATHER.r[1]);
  const sx0 = OX + 6.4 - hem, sy0 = OY + 34.8; r.shape([[sx0 - 3.4, sy0 - 2.8], [sx0 + 3.4, sy0 - 2.8], [sx0 + 3.8, sy0 + 2.6], [sx0 + 2.6, sy0 + 3.8], [sx0 - 2.6, sy0 + 3.8], [sx0 - 3.8, sy0 + 2.6]], LEATHER, { soft: 1.8 }); r.shape([[sx0 - 3.6, sy0 - 3], [sx0 + 3.6, sy0 - 3], [sx0 + 3.4, sy0 - 0.4], [sx0, sy0 + 1.3], [sx0 - 3.4, sy0 - 0.4]], LEATHER, { soft: 1.2, bias: 0.09 }); r.hair([[sx0 - 3.2, sy0 - 0.1], [sx0, sy0 + 1.3], [sx0 + 3.2, sy0 - 0.1]], LEATHER.r[0], 1, 0.8); r.dot(sx0, sy0 + 0.9, 0.62, BRASS.r[2]); r.dot(sx0 - 0.2, sy0 + 0.7, 0.28, BRASS.r[4]);

  // рука: плечо, локоть, кисть
  const [sx, sy] = pt(25, 18), hx = OX + p.x, hy = OY + p.y, len = Math.hypot(hx - sx, hy - sy) || 1;
  const out = 2.4 + 2.6 * Math.sin(Math.min(1, up * 1.2) * Math.PI);
  const ex = (sx + hx) / 2 + (-(hy - sy) / len) * out * (hy > sy ? -1 : 1), ey = (sy + hy) / 2 + ((hx - sx) / len) * out * (hy > sy ? -0.4 : 1);
  r.tube([[sx, sy], [ex, ey], [hx, hy]], 3.5, 2.2, MANTLE, -0.05);
  for (const t of [0.25, 0.6]) r.hair([[ex + (hx - ex) * t - 1.4, ey + (hy - ey) * t - 0.6], [ex + (hx - ex) * t, ey + (hy - ey) * t + 0.5], [ex + (hx - ex) * t + 1.6, ey + (hy - ey) * t]], M[1], 1, 0.6, true);

  const hood = (): void => {
    const d = Math.max(0, b) * 5, back = Math.max(0, -b) * 5; // голова клонится вперед; при прогибе назад капюшон шире и ниже
    const h = (x: number, y: number): [number, number] => [OX + 16 + (x - 16) * (1 + back * 0.06), Y(y) + d + (y < 5 ? back : 0)];
    r.shape([h(15.4, -1), h(19.6, 0.8), h(22.8, 4.5), h(23.4, 9), h(21.8, 13.2), h(16, 14.8), h(10.2, 13.2), h(8.6, 9), h(9.2, 4.5), h(12, 0.8)], CLOAK, { soft: 6, bias: 0.05 });
    r.hair([h(15.6, -0.6), h(16.4, 5), h(16.2, 14)], C[0], 1, 0.75, true); r.hair([h(15.1, 0.2), h(15.8, 5), h(15.6, 13.6)], C[3], 1, 0.5, true); for (let y = 2; y < 13; y += 1.7) r.hair([h(15.5, y), h(16.9, y + 0.25)], C[3], 1, 0.6, true);
    for (const [x0, y0, x1, y1, x2, y2] of [[11.2, 4, 10.4, 8, 12, 12.6], [20.6, 3.6, 21.6, 8, 20, 12.8], [13.4, 8.6, 13.2, 11, 14.2, 13.4], [18.8, 8, 19, 10.8, 18, 13.4]] as const) { r.hair([h(x0, y0), h(x1, y1), h(x2, y2)], C[1], 2, 0.5, true); r.hair([h(x0 - 0.7, y0), h(x1 - 0.7, y1), h(x2 - 0.7, y2)], C[3], 1, 0.35, true); }
  };
  const wrap = (): void => { r.tube([pt(8.6, 14), pt(12, 15.1), pt(16, 15.5), pt(20, 15.1), pt(23.4, 14)], 2, 2, SCARF, -0.03); r.hair([pt(8, 13.4), pt(16, 15), pt(24, 13.4)], SCARF.r[1], 1, 0.7, true); r.hair([pt(8.6, 15), pt(16, 16.6), pt(23.4, 15)], SCARF.r[3], 1, 0.3, true); };
  if (b > 0.45) { hood(); wrap(); }
  // пелерина: правый край едет вверх за рукой
  const k = up * 4, edge = (x: number): number => (x < 11 ? 21 + (x - 5) * 0.2 : x < 21 ? 22.8 : 22.4 - (x - 21) * (0.2 + k * 0.11));
  r.shape(([[9.4, 11], [22.6, 11 - k * 0.3], [28 - k * 0.2, 17 - k], [26.6, 21 - k * 0.6], [21, 22.6], [16, 23.4], [11, 22.6], [5.4, 21], [4, 17]] as const).map(([x, y]) => pt(x, y)), MANTLE, { soft: 5.5, bias: 0.02 });
  for (const [x, a] of [[8.4, -1.6], [12, -0.8], [19.6, 0.8], [23.4, 1.5]] as const) { r.hair([pt(x, 14), pt(x + a * 0.6, 17.6), pt(x + a, 21)], M[1], 2, 0.45, true); r.hair([pt(x - 0.8, 14), pt(x + a * 0.6 - 0.8, 17.6), pt(x + a - 0.8, 21)], M[3], 1, 0.4, true); }
  const rimAt = (d: number): [number, number][] => [6, 9, 12, 16, 20, 23, 26].map((x) => { const [px, py] = pt(x, edge(x)); return [px, py - d]; });
  r.hair(rimAt(0.3), M[0], 2, 0.8, true); r.hair(rimAt(1.3), M[3], 1, 0.7, true); r.hair(rimAt(1.9), M[1], 1, 0.6, true);
  if (b <= 0.45) { wrap(); hood(); }
  // хвост шарфа: при наклоне сползает вбок, при рывке вверх летит
  const fly = p.swing < -1 || (p.swing < 0 && up > 0.05) ? -2 : 0, slip = Math.max(0, b) * -3, sl = slip + fly;
  r.shape([pt(10, 13), pt(14, 13), pt(13.7 + slip * 0.5, 19), pt(14.8 + sl, 26), pt(9.9 + sl, 26.6), pt(9.5 + slip * 0.5, 19)], SCARF, { soft: 1.8, bias: 0.05 });
  for (const y of [16, 18.6, 21.2, 23.8]) { const q = sl * ((y - 13) / 13), m = (slip * 0.5) * (y < 19 ? (y - 13) / 6 : 1); void m; r.hair([pt(10 + q, y), pt(12 + q, y + 0.5), pt(14.2 + q, y)], SCARF.r[y > 23 || y < 17 ? 4 : 1], 1, 0.55, true); }
  for (let i = 0; i < 6; i++) { const x = 10.2 + sl + i * 0.86; r.hair([pt(x, 25.8), pt(x - 0.1, 28.2 + (i % 2) * 0.5)], SCARF.r[i % 2 ? 2 : 1], 1); }
  if (lit) {
    const ly = bare ? OY + 40 : hy + 6;
    r.rim(ly - 20, ly + 14, 0xffb050, 0.62, OX + 10, 13); r.rim(ly - 34, ly - 14, 0xffb050, 0.34, OX + 12, 8);
  }

  // кисть и фонарь на кольце
  const lx = Math.round(hx) + p.swing + 0.5, ly = Math.round(hy) + 2;
  if (!bare) lamp(r, lx - 2.5, ly, lit);
  r.blob(hx + 0.3, hy, 2, 1.9, LEATHER, { bias: 0.04 }); for (let i = 0; i < 4; i++) r.tube([[hx - 1.2 + i * 0.86, hy + 0.1], [hx - 1.1 + i * 0.86, hy + 1.6]], 0.52, 0.42, LEATHER, 0.04 - i * 0.03); r.hair([[hx - 1.6, hy - 1.2], [hx + 0.3, hy - 1.6], [hx + 2, hy - 1.1]], LEATHER.r[0], 1, 0.7, true);
  return r.outlined();
}

/** Фонарь на полу: холст и место те же, что у героя, ставить в ту же точку. */
export function floorLamp(lit = true): Raster {
  const r = new Fine(W, H), p = LIFT[GRAB];
  lamp(r, OX + Math.round(p.x) + p.swing - 2, OY + p.y + 2, lit);
  return r.outlined();
}

/** Фонарь: колпак, четыре стойки, стекло с огнем. Место и размер прежние: 5 на 9 единиц от (lx, ly). */
function lamp(r: Fine, lx: number, ly: number, lit: boolean): void {
  const c = lx + 2.5, g = BRASS.r;
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; r.dot(c + Math.cos(a) * 1.1, ly - 0.7 + Math.sin(a) * 1.1, 0.3, g[i > 6 && i < 14 ? 3 : 1]); }
  // стекло
  r.shape([[c - 2, ly + 1.6], [c + 2, ly + 1.6], [c + 2.2, ly + 7.2], [c - 2.2, ly + 7.2]], cloth(ramp(lit ? 0xf09030 : 0x34283a), 'skin'), { sharp: true, soft: 1.4, bias: lit ? 0.12 : -0.05 });
  if (lit) { r.dot(c, ly + 4.7, 1.95, 0xffb040, 0.8); r.dot(c, ly + 4.9, 1.45, 0xffdc78, 0.95); r.shape([[c, ly + 2.3], [c + 1, ly + 4.8], [c + 0.7, ly + 6.4], [c - 0.7, ly + 6.4], [c - 1, ly + 4.8]], cloth([0xffd060, 0xffe890, 0xfff6c8, 0xffffff, 0xffffff], 'skin'), { soft: 0.8 }); }
  else { r.dot(c, ly + 6, 0.8, 0x7a2a1c); r.dot(c, ly + 6.2, 0.45, 0xe05a24); r.hair([[c - 1.2, ly + 2.4], [c - 1.5, ly + 4.6]], 0x8a7a94, 1, 0.8); }
  for (const s of [-1, 1]) r.tube([[c + s * 2.1, ly + 1.4], [c + s * 2.3, ly + 7.4]], 0.42, 0.42, BRASS, s < 0 ? 0.08 : -0.14); r.tube([[c, ly + 1.6], [c, ly + 2.4]], 0.24, 0.2, BRASS); r.hair([[c - 2, ly + 4.4], [c + 2, ly + 4.4]], g[1], 1, 0.75);
  r.shape([[c - 1, ly - 0.3], [c + 1, ly - 0.3], [c + 2.9, ly + 1.9], [c - 2.9, ly + 1.9]], BRASS, { sharp: true, soft: 1.2 }); r.hair([[c - 2.6, ly + 1.7], [c + 2.6, ly + 1.7]], g[0], 1, 0.8); r.shape([[c - 2.8, ly + 7], [c + 2.8, ly + 7], [c + 2.3, ly + 9], [c - 2.3, ly + 9]], BRASS, { sharp: true, soft: 1 }); r.hair([[c - 2.5, ly + 7.3], [c + 1, ly + 7.3]], g[4], 1, 0.8);
}
/** Во сколько раз картинка героя крупнее прежних единиц. */
export const HERO_F = F;
