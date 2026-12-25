import { F, Fine, type Paint, type Stuff } from './fineKit';
import { ramp, type Raster } from './spriteKit';

/**
 * Герой со спины поднимает фонарь (v0.13.4, ворота подземелья): сгибается, берет разгон снизу, разгибает спину
 * и выносит руку вверх. Холст шире и выше обычного hero-back, ноги на том же месте: ставить с origin (0.5, 1).

 * С 0.15 рисует мелкая кисть: пиксель втрое меньше, на экране тот же размер, поэтому масштаб картинки делить на F.
 */
const OX = 14, OY = 22, W = OX * 2 + 36, H = 46 + OY;

/** bend - наклон спины (меньше 0 - прогнулся назад), x и y - кисть в координатах hero-back, swing - качание фонаря, ms - сколько держать кадр. */
interface Pose { bend: number; x: number; y: number; swing: number; ms: number; /** 0..1 - опустился на колени. */ kneel?: number; /** Насколько плечи ушли вбок: больше 0 - вправо. */ lean?: number }

/** Стоит с пустой рукой, фонарь на полу справа. */
const IDLE: Pose = { bend: 0, x: 30, y: 29, swing: 0, ms: 0 };
/** Кадр, в котором рука взялась за кольцо: до него фонарь стоит на полу. */
export const GRAB = 3;
export const LIFT: readonly Pose[] = [
  { bend: 0.15, x: 32, y: 30, swing: 0, ms: 110, lean: 1, kneel: 0.1 },
  { bend: 0.32, x: 34, y: 31, swing: 0, ms: 110, lean: 2, kneel: 0.25 },
  { bend: 0.48, x: 36, y: 33, swing: 0, ms: 120, lean: 3, kneel: 0.4 },
  { bend: 0.56, x: 37, y: 34, swing: 0, ms: 360, lean: 4, kneel: 0.5 },
  { bend: 0.48, x: 37.5, y: 32, swing: -1, ms: 90, lean: 3, kneel: 0.4 },
  { bend: 0.34, x: 37.5, y: 28, swing: -2, ms: 80, lean: 2, kneel: 0.22 },
  { bend: 0.2, x: 39, y: 21, swing: -2, ms: 80, lean: 1, kneel: 0.1 },
  { bend: 0.08, x: 40, y: 12, swing: -1, ms: 80 },
  { bend: -0.04, x: 38, y: 4, swing: 0, ms: 90 },
  { bend: -0.12, x: 35.5, y: -1, swing: 1, ms: 110, lean: -1 },
  { bend: -0.18, x: 34, y: -3.5, swing: 2, ms: 150, lean: -1.5 },
  { bend: -0.14, x: 34, y: -3, swing: 0, ms: 0, lean: -1 },
];

/** Падение: качнуло влево, вправо, фонарь выскользнул, колени подломились, рухнул вперед. Последний кадр - `heroLie`. */
export const FALL: readonly Pose[] = [
  { bend: -0.1, x: 30, y: 25, swing: 1, ms: 200, lean: -4 },
  { bend: 0.1, x: 36, y: 24, swing: -1, ms: 240, lean: 3 },
  { bend: 0.14, x: 37, y: 25, swing: 0, ms: 130, lean: 4, kneel: 0.3 },
  { bend: 0.1, x: 36, y: 28, swing: 0, ms: 110, lean: 1, kneel: 0.7 },
  { bend: 0.06, x: 32, y: 36, swing: 0, ms: 330, lean: -1, kneel: 1 },
  { bend: 0.1, x: 37, y: 33, swing: 0, ms: 230, lean: 4, kneel: 1 },
  { bend: 0, x: 0, y: 0, swing: 0, ms: 0 },
];
/** С этого кадра фонаря в руке нет. */
export const DROP = 2;
/** Кадр, в котором лежит. */
export const LIE = 6;
export const heroFall = (i: number, lit: boolean): Raster => (i >= LIE ? heroLie(lit) : heroPose(FALL[i], lit, i >= DROP));

/** Колдует: пустая ладонь поднята, фонарь на полу. */
export const heroCast = (lit: boolean): Raster => heroPose({ bend: -0.1, x: 37, y: 6, swing: 0, ms: 0 }, lit, true);
/** Ладонь от ног героя, в пикселях спрайта. */
export const CAST_HAND = { x: 21, y: -42 } as const;

/** Центр стекла фонаря от ног героя, в пикселях спрайта. */
export const liftLantern = (i: number): { x: number; y: number } => ({ x: Math.round(LIFT[i].x) + LIFT[i].swing - 18, y: Math.round(LIFT[i].y) + 6 - 46 });

/** Кадр подъема; i = -1 - герой стоит, фонарь на полу. */
export function heroLift(i: number, lit = true): Raster {
  return heroPose(LIFT[i] ?? IDLE, lit, i < GRAB);
}

/** Стоит в бою: фонарь в опущенной руке. */
export const heroStand = (lit: boolean): Raster => heroPose({ bend: 0, x: 31, y: 26.5, swing: -1, ms: 0 }, lit, false);
/** Стекло фонаря в опущенной руке от ног героя, в пикселях спрайта. */
export const STAND_LAMP = { x: 12, y: -12.7 } as const;

const cloth = (r: ReturnType<typeof ramp>, m: Stuff): Paint => ({ r, m });
const CLOAK = cloth(ramp(0x2a4e62, 0x8ad0d0, 0x140a2a), 'skin'), MANTLE = cloth(ramp(0x3a6c78, 0xa8e0d0, 0x140a2a), 'skin'), SCARF = cloth(ramp(0x2a3a92, 0x90a8f0, 0x0c0828), 'skin'), LEATHER = cloth(ramp(0x6a4426), 'skin'), GLOVE = cloth(ramp(0x3a2820), 'skin'), BRASS = cloth(ramp(0xd8a830), 'skin');
type P = [number, number];

function heroPose(p: Pose, lit: boolean, bare: boolean): Raster {
  const kn = p.kneel ?? 0, b = p.bend, lean = p.lean ?? 0, up = Math.max(0, Math.min(1, (22 - p.y) / 24));
  const r = new Fine(W, H), C = CLOAK.r, M = MANTLE.r;
  // колени: туловище опускается целиком, складывается только подол; наклон: плечи и голова ниже, спина короче
  const Y = (y: number): number => OY + y + (y < 32 ? b * 12 * ((32 - y) / 32) : 0) + kn * 10 * Math.min(1, Math.max(0, (46 - y) / 17));
  const X = (x: number, y: number): number => OX + 16 + (x - 16) * (1 + (y < 34 ? Math.max(0, b) * 0.1 : 0)) + lean * Math.min(1, Math.max(0, (46 - y) / 34));
  const pt = (x: number, y: number): P => [X(x, y), Y(y)];
  const line = (pts: readonly (readonly [number, number])[]): P[] => pts.map(([x, y]) => pt(x, y));

  // на коленях: подошвы сапог из-под подола, носками в землю
  if (kn > 0.45) for (const x of [10.5, 21.5]) { r.shape([[OX + x - 2, OY + 40], [OX + x + 2, OY + 40], [OX + x + 1.9, OY + 45], [OX + x, OY + 46.2], [OX + x - 1.9, OY + 45]], GLOVE, { soft: 1.6 }); r.hair([[OX + x - 1.8, OY + 43.6], [OX + x + 1.8, OY + 43.6]], GLOVE.r[0], 1, 0.9); }
  // плащ: подол ровный, с мягкой волной складок
  const lift = kn > 0.45 ? 2.6 : 0, hem = (x: number, y: number): P => [OX + 16 + (x - 16) * (1 - kn * 0.14) + lean * kn * 0.6, OY + y - lift];
  r.shape([pt(6, 15), pt(26, 15), pt(27.8, 27), pt(29.6, 36), hem(31.4, 45.8), hem(27, 46.6), hem(23, 45.9), hem(18.6, 46.7), hem(14, 45.9), hem(9.6, 46.7), hem(5, 46), hem(0.6, 45.8), pt(2.4, 36), pt(4.2, 27)], CLOAK, { soft: 6, turn: 2.6, bias: -0.05 });
  // четыре крупные складки: тень и светлый край рядом
  for (const [x0, y0, x1] of [[8.6, 26, 5.4], [13.6, 24, 12.4], [18.8, 24, 20], [23.6, 25, 26]] as const) {
    const f = (d: number): P[] => [pt(x0 + d, y0), pt((x0 + x1) / 2 + d, 35), [hem(x1 + d, 45)[0], OY + 45 - lift]];
    r.hair(f(0.9), C[0], 4, 0.22, true); r.hair(f(0.4), C[0], 2, 0.6, true); r.hair(f(-0.4), C[x0 < 15 ? 4 : 3], 1, 0.45, true);
  }
  // ремень через спину и сумка на бедре
  r.tube(line([[25, 19.6], [16, 26], [6.6, 32]]), 0.95, 0.95, LEATHER); r.hair(line([[24.6, 20.6], [16, 27], [7, 32.8]]), LEATHER.r[0], 1, 0.6, true);
  const [sx, sy] = pt(6.4, 34.4);
  r.shape([[sx - 3, sy - 2.6], [sx + 3, sy - 2.6], [sx + 3.4, sy + 2.4], [sx + 2.2, sy + 3.2], [sx - 2.2, sy + 3.2], [sx - 3.4, sy + 2.4]], LEATHER, { soft: 1.8 }); r.shape([[sx - 3.2, sy - 2.8], [sx + 3.2, sy - 2.8], [sx + 3, sy - 0.4], [sx, sy + 1], [sx - 3, sy - 0.4]], LEATHER, { soft: 1.2, bias: 0.08 }); r.hair([[sx - 2.8, sy - 0.1], [sx, sy + 1.1], [sx + 2.8, sy - 0.1]], LEATHER.r[0], 1, 0.7); r.dot(sx, sy + 0.7, 0.5, BRASS.r[3]);

  // рука: опущенная почти прямая, поднятая сгибается локтем наружу и вниз
  const [ax, ay] = pt(24.4, 17.4 - up * 2), hx = OX + p.x, hy = OY + p.y, dx = hx - ax, dy = hy - ay, len = Math.hypot(dx, dy) || 1;
  const fold = Math.sqrt(Math.max(0, 9.6 ** 2 - (len / 2) ** 2)) * (dy > 0 ? 0.12 : 0.7), side = dy > 0 ? -1 : 1;
  const ex = (ax + hx) / 2 - (dy / len) * fold * side, ey = (ay + hy) / 2 + (dx / len) * fold * side;
  const fl = Math.hypot(hx - ex, hy - ey) || 1, ux = (hx - ex) / fl, uy = (hy - ey) / fl, nx = -uy, ny = ux; // ось предплечья
  const cx = hx - ux * 2.1, cy = hy - uy * 2.1; // край рукава
  const hand = (): void => {
    r.tube([[cx - ux, cy - uy], [hx - ux * 0.4, hy - uy * 0.4]], 1.15, 1.2, GLOVE);
    r.blob(hx, hy, 1.9, 1.75, GLOVE, { bias: 0.04 }); r.blob(hx - 1.3, hy - 0.1, 0.75, 1.1, GLOVE, { bias: 0.12 });
    r.hair([[hx - 0.3, hy + 0.5], [hx + 0.5, hy + 0.7], [hx + 1.3, hy + 0.3]], GLOVE.r[0], 1, 0.55, true);
  };
  const sleeve = (): void => {
    // рукав: от плеча к локтю, к кисти чуть шире, как раструб
    r.tube([[ax, ay], [(ax + ex) / 2, (ay + ey) / 2], [ex, ey]], 3.3, 2.7, MANTLE, -0.06);
    r.blob(ex, ey, 2.75, 2.75, MANTLE, { bias: -0.05 });
    r.shape([[ex + nx * 2.6, ey + ny * 2.6], [cx + nx * 2.9, cy + ny * 2.9], [cx + ux * 0.6, cy + uy * 0.6], [cx - nx * 2.9, cy - ny * 2.9], [ex - nx * 2.6, ey - ny * 2.6]], MANTLE, { soft: 2.4, sharp: true, bias: -0.04 });
    r.hair([[cx + nx * 2.6, cy + ny * 2.6], [cx + ux * 0.4, cy + uy * 0.4], [cx - nx * 2.6, cy - ny * 2.6]], M[0], 2, 0.75, true);
    r.hair([[cx + nx * 2.5 - ux, cy + ny * 2.5 - uy], [cx - ux * 0.6, cy - uy * 0.6], [cx - nx * 2.5 - ux, cy - ny * 2.5 - uy]], M[4], 1, 0.5, true);
    r.hair([[ex - nx * 1.6, ey - ny * 1.6], [ex + ux * 0.8, ey + uy * 0.8], [ex + nx * 1.2, ey + ny * 1.2]], M[1], 1, 0.55, true);
  };
  const lx = Math.round(hx) + p.swing + 0.5, ly = Math.round(hy) + 2;

  const hood = (): void => {
    const d = Math.max(0, b) * 6, back = Math.max(0, -b) * 4; // голова повисает вперед; при прогибе уходит назад
    const h = (x: number, y: number): P => [X(x, 4) + lean * 0.08 * (14 - y) / 14, Y(y) + d + (y < 6 ? back : 0)];
    r.shape([h(15.6, -1.4), h(19.4, 1), h(22.4, 4.6), h(23.2, 9), h(23.6, 13), h(20, 14.8), h(12, 14.8), h(8.4, 13), h(8.8, 9), h(9.6, 4.6), h(12.2, 1)], CLOAK, { soft: 6.5, turn: 2.6, bias: 0.02 });
    r.hair([h(15.7, -0.6), h(16.7, 5), h(16.4, 14)], C[0], 1, 0.7, true); r.hair([h(15.2, 0.4), h(16.2, 5), h(15.9, 13.6)], C[4], 1, 0.35, true);
    r.hair([h(10.4, 9.4), h(11.6, 12), h(13.4, 13.8)], C[1], 2, 0.4, true); r.hair([h(21.8, 9), h(20.8, 12), h(19, 13.8)], C[0], 2, 0.45, true);
  };
  const wrap = (): void => { r.tube(line([[8.4, 13.6], [12, 14.8], [16, 15.2], [20, 14.8], [23.6, 13.6]]), 1.6, 1.6, SCARF, -0.02); r.hair(line([[8.8, 14.4], [16, 16], [23.2, 14.4]]), SCARF.r[0], 1, 0.5, true); };
  const arm = (): void => { if (!bare) lamp(r, lx - 2.5, ly, lit); hand(); sleeve(); };
  if (up < 0.35) arm();
  if (b > 0.3) { hood(); wrap(); }
  // пелерина на плечах: правый край поднимается вместе с рукой
  const k = up * 3.4, edge = (x: number): number => (x < 11 ? 20.6 + (x - 4) * 0.26 : x < 21 ? 22.6 : 22.4 - (x - 21) * (0.26 + k * 0.12));
  r.shape(line([[9.6, 11.6], [22.4, 11.6 - k * 0.3], [26.6, 14 - k], [28 - k * 0.2, 18 - k], [27, 20.8 - k * 0.7], [21, 22.6], [16, 23.2], [11, 22.6], [5, 20.8], [4, 18], [5.4, 14]]), MANTLE, { soft: 5, turn: 2.4, bias: -0.03 });
  for (const [x, a, c] of [[10.4, -1.4, 1], [21.6, 1.3, 0]] as const) r.hair(line([[x, 15.6], [x + a * 0.6, 18.4], [x + a, 21.4]]), M[c], 2, 0.4, true);
  const rimAt = (d: number): P[] => [5.4, 9, 12, 16, 20, 23, 26.4].map((x) => { const [px, py] = pt(x, edge(x)); return [px, py - d]; });
  r.hair(rimAt(0.2), M[0], 2, 0.8, true); r.hair(rimAt(1.1), M[4], 1, 0.4, true);
  if (b <= 0.3) { wrap(); hood(); }
  if (up >= 0.35) arm();
  // хвост шарфа: при наклоне сползает вбок, при рывке вверх летит
  const sl = Math.max(0, b) * -3 + (p.swing < -1 ? -2 : 0);
  r.shape(line([[9.8, 13.4], [13.6, 13.4], [13.4 + sl * 0.5, 19], [14 + sl, 25.6], [10 + sl, 26.2], [9.6 + sl * 0.5, 19]]), SCARF, { soft: 1.8, bias: 0.04 });
  for (const y of [22.4, 24.2]) { const q = sl * ((y - 13) / 13); r.hair(line([[10.4 + q, y + 0.2], [12 + q, y + 0.4], [13.6 + q, y]]), SCARF.r[4], 1, 0.5, true); }
  for (let i = 0; i < 5; i++) { const x = 10.4 + sl + i * 0.85; r.hair(line([[x, 25.6], [x - 0.1, 27.4 + (i % 2) * 0.4]]), SCARF.r[i % 2 ? 2 : 1], 1); }
  if (lit) { const g = bare ? OY + 40 : ly + 4; r.rim(g - 13, g + 13, 0xffb050, 0.55, OX + 12, 9); r.rim(g - 26, g - 12, 0xffb050, 0.25, OX + 14, 6); }
  return r.outlined();
}

/** Лежит ничком головой к фонарю: ноги врозь, рука тянется к свету. */
function heroLie(lit: boolean): Raster {
  const r = new Fine(W, H), g = OY + 45.4, C = CLOAK.r, M = MANTLE.r, at = (l: readonly (readonly [number, number])[]): P[] => l.map(([x, y]) => [x, g + y]);
  const PANTS = cloth(ramp(0x3a3a4c), 'skin');
  const leg = (x: number, y: number, up: number, bias: number): void => {
    r.tube(at([[24, y - 1.5], [16, y - 0.6], [x + 5, y - up * 0.5]]), 2.9, 1.9, PANTS, bias);
    // сапог: голенище, каблук вверх, носок в пол
    r.tube(at([[x + 8, y - up * 0.4], [x + 3, y - up]]), 2.3, 2.1, GLOVE, bias); r.shape(at([[x + 4.4, y - up - 2.2], [x + 0.6, y - up - 2.4], [x - 1.2, y - up - 0.4], [x - 1.4, y + 2], [x + 1.6, y + 2.2], [x + 4.4, y - up + 2.2]]), GLOVE, { soft: 1.8, bias });
    r.hair(at([[x + 0.4, y - up - 2.2], [x - 0.9, y - up - 0.2], [x - 1.1, y + 1.8]]), GLOVE.r[0], 2, 0.8, true); r.hair(at([[x + 7.4, y - up * 0.4 - 2], [x + 7.2, y - up * 0.4 + 2]]), GLOVE.r[4], 1, 0.6, true);
  };
  leg(7, -6.4, 1.2, -0.14); leg(3, -2.2, 0.8, 0);
  // плащ по спине, край сбился у колен
  r.shape(at([[14, 0], [15.6, -4], [17, -8.6], [24, -10.4], [31, -11], [38, -13.6], [45, -13], [48, -8], [47, 0], [38, 0.6], [30, -0.2], [23, 0.8]]), CLOAK, { soft: 6 });
  for (const l of [[[40, -10.6], [30, -8.2], [17.6, -6.8]], [[40, -7], [29, -5], [16.4, -3.6]], [[40, -3.4], [30, -2], [17, -0.8]]] as const) { r.hair(at(l), C[0], 3, 0.3, true); r.hair(at(l), C[0], 1, 0.7, true); r.hair(at(l.map(([x, y]) => [x, y - 0.7] as const)), C[4], 1, 0.35, true); }
  r.hair(at([[16.9, -8.2], [15.9, -4], [14.6, -0.4]]), C[4], 1, 0.6, true);
  // ремень и сумка на полу
  r.tube(at([[38, -13], [33, -8], [27, -3]]), 0.95, 0.95, LEATHER); r.shape(at([[22, -5], [28.6, -5], [29.2, -0.2], [27.6, 1], [23, 1], [21.4, -0.2]]), LEATHER, { soft: 1.8 }); r.hair(at([[21.8, -3], [25.3, -1.6], [28.9, -3]]), LEATHER.r[0], 1, 0.8, true); r.dot(25.3, g - 1.9, 0.5, BRASS.r[3]);
  // пелерина
  r.shape(at([[36, -14], [42, -15], [48, -12], [50, -6], [48, 0], [41, 0.4], [36.4, -2.4], [34, -8]]), MANTLE, { soft: 4.6 });
  r.hair(at([[36.6, -13.4], [34.6, -8], [36.8, -2.8], [41, -0.2]]), M[0], 2, 0.8, true); r.hair(at([[37.5, -13.2], [35.6, -8], [37.7, -3.2], [41.4, -1]]), M[4], 1, 0.45, true);
  // капюшон: лицом в землю, острый конец сбился назад
  r.shape(at([[45, -12.2], [48.4, -14], [52, -13.4], [55.4, -10.6], [59.6, -8], [60, -6.6], [57.8, -4], [55.6, -0.6], [50, 0.4], [45.6, -2], [44, -7]]), CLOAK, { soft: 5.4, bias: 0.03 });
  r.hair(at([[45, -8.6], [51, -9.2], [59.4, -7]]), C[0], 1, 0.8, true); r.hair(at([[45, -9.2], [51, -9.8], [59, -7.6]]), C[4], 1, 0.45, true); r.hair(at([[46.4, -4], [49, -3.4], [51.6, -1.6]]), C[1], 2, 0.5, true);
  // шарф: вокруг шеи, хвост упал на пол
  r.tube(at([[45.4, -13], [43.8, -9], [44, -5], [45.6, -1.4]]), 1.5, 1.5, SCARF); r.tube(at([[44.2, -5], [40.6, -3.4], [37.4, -0.6], [32.6, 0.2]]), 1.5, 1.7, SCARF, 0.03);
  for (let i = 0; i < 4; i++) r.hair(at([[32.2, -1 + i * 0.75], [30, -0.9 + i * 0.75]]), SCARF.r[i % 2 ? 2 : 1], 1);
  // ближняя рука вытянута к фонарю
  r.tube(at([[46, -3.4], [50.4, -1.6], [55, -1.3]]), 2.8, 2.3, MANTLE, 0.02); r.hair(at([[55.6, -3.6], [56.2, -1.4], [55.6, 0.8]]), M[0], 2, 0.8, true); r.hair(at([[54.6, -3.4], [55.2, -1.4], [54.6, 0.8]]), M[4], 1, 0.6, true); r.hair(at([[49.4, -3], [50.6, -1.6], [50.4, 0]]), M[1], 1, 0.6, true);
  r.blob(57.6, g - 0.9, 1.7, 1.4, GLOVE, { bias: 0.05 }); for (const [y, e] of [[-1.7, 60.6], [-0.9, 61.2], [-0.1, 60.6]] as const) r.tube(at([[58, y], [e, y + 0.3]]), 0.5, 0.42, GLOVE, 0.1);
  if (lit) r.rim(g - 14, g + 1, 0xffb050, 0.6, 40, 9);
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
