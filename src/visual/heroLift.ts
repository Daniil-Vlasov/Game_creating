import { F, Fine, type Paint, type Stuff } from './fineKit';
import { ramp, type Raster } from './spriteKit';

/**
 * Герой мелкой кистью (0.14.14): рост 57 единиц, голова - шестая часть, плечи, руки до бедра, сапоги из-под плаща.
 * Все позы одного роста: стоит, поднимает фонарь у ворот (v0.13.4), колдует, падает. Ставить с origin (0.5, 1), масштаб делить на HERO_F.
 * Координаты поз: x - от середины фигуры, y - от пола вверх со знаком минус.
 */
const W = 64, H = 72, CX = W / 2, G = H - 0.6;

/** bend - наклон вперед (меньше 0 - прогнулся назад), x и y - кисть, swing - качание фонаря, ms - сколько держать кадр, squat 0..1 - присел, lean - насколько плечи ушли вбок. */
interface Pose { bend: number; x: number; y: number; swing: number; ms: number; squat?: number; lean?: number }

/** Стоит с пустой рукой, фонарь на полу справа. */
const IDLE: Pose = { bend: 0, x: 11.5, y: -23.5, swing: 0, ms: 0 };
/** Кадр, в котором рука взялась за кольцо: до него фонарь стоит на полу. */
export const GRAB = 3;
export const LIFT: readonly Pose[] = [
  { bend: 0.12, x: 13, y: -22, swing: 0, ms: 110, lean: 1, squat: 0.15 },
  { bend: 0.28, x: 15, y: -18, swing: 0, ms: 110, lean: 2.5, squat: 0.4 },
  { bend: 0.42, x: 17, y: -14, swing: 0, ms: 120, lean: 4, squat: 0.65 },
  { bend: 0.5, x: 18, y: -12, swing: 0, ms: 360, lean: 5, squat: 0.8 },
  { bend: 0.42, x: 18, y: -14, swing: -1, ms: 90, lean: 4, squat: 0.6 },
  { bend: 0.28, x: 18.5, y: -20, swing: -2, ms: 80, lean: 2.5, squat: 0.35 },
  { bend: 0.14, x: 21, y: -30, swing: -2, ms: 80, lean: 1, squat: 0.15 },
  { bend: 0.04, x: 23, y: -42, swing: -1, ms: 80 },
  { bend: -0.04, x: 20.5, y: -51, swing: 0, ms: 90 },
  { bend: -0.1, x: 17, y: -57, swing: 1, ms: 110, lean: -0.6 },
  { bend: -0.14, x: 15, y: -59, swing: 2, ms: 150, lean: -1 },
  { bend: -0.1, x: 15.5, y: -58.6, swing: 0, ms: 0, lean: -0.6 },
];

/** Падение: качнуло влево, вправо, фонарь выскользнул, ноги подломились, опустился на колено боком к фонарю. */
export const FALL: readonly Pose[] = [
  { bend: -0.08, x: 8, y: -24, swing: 1, ms: 200, lean: -3.5 },
  { bend: 0.1, x: 17, y: -27, swing: -1, ms: 240, lean: 3 },
  { bend: 0.14, x: 18.5, y: -28, swing: 0, ms: 130, lean: 3.5, squat: 0.2 },
  { bend: 0.2, x: 16, y: -22, swing: 0, ms: 120, lean: 2.5, squat: 0.5 },
  { bend: 0, x: 0, y: 0, swing: 0, ms: 620 },
  { bend: 0, x: 0, y: 0, swing: 0, ms: 0 },
];
/** С этого кадра фонаря в руке нет. */
export const DROP = 2;
/** Кадр, в котором колено на земле: держится, потом (KNEEL + 1) голова падает на грудь. */
export const KNEEL = 4;
export const heroFall = (i: number, lit: boolean): Raster => (i >= KNEEL ? heroKnee(i > KNEEL ? 1 : 0, lit) : heroPose(FALL[i], lit, i >= DROP));

/** Колдует: пустая ладонь поднята, фонарь на полу. */
export const heroCast = (lit: boolean): Raster => heroPose({ bend: -0.06, x: 20, y: -50, swing: 0, ms: 0 }, lit, true);
/** Ладонь от ног героя, в пикселях спрайта. */
export const CAST_HAND = { x: 20, y: -52 } as const;
/** Стоит в бою: фонарь в опущенной руке. */
export const heroStand = (lit: boolean): Raster => heroPose(STAND, lit, false);
const STAND: Pose = { bend: 0, x: 12.5, y: -24, swing: 0, ms: 0 };

/** Центр стекла фонаря от ног героя, в пикселях спрайта. */
const glass = (p: Pose): { x: number; y: number } => ({ x: p.x + p.swing, y: p.y + 6.5 });
export const liftLantern = (i: number): { x: number; y: number } => glass(LIFT[i]);
export const STAND_LAMP = glass(STAND);

/** Кадр подъема; i = -1 - герой стоит, фонарь на полу. */
export function heroLift(i: number, lit = true): Raster {
  return heroPose(LIFT[i] ?? IDLE, lit, i < GRAB);
}

const cloth = (r: ReturnType<typeof ramp>, m: Stuff): Paint => ({ r, m });
const CLOAK = cloth(ramp(0x2a4e62, 0x8ad0d0, 0x140a2a), 'skin'), MANTLE = cloth(ramp(0x3a6c78, 0xa8e0d0, 0x140a2a), 'skin'), SCARF = cloth(ramp(0x2a3a92, 0x90a8f0, 0x0c0828), 'skin'), LEATHER = cloth(ramp(0x6a4426), 'skin'), GLOVE = cloth(ramp(0x3a2820), 'skin'), BRASS = cloth(ramp(0xd8a830), 'skin'), PANTS = cloth(ramp(0x33344a), 'skin');
type P = [number, number];
type Pts = readonly (readonly [number, number])[];
const at = (l: Pts): P[] => l.map(([x, y]) => [CX + x, G + y]);

/** Складка: тень и светлый край рядом. */
function crease(r: Fine, l: Pts, c: readonly number[], light = 3): void {
  r.hair(at(l.map(([x, y]) => [x + 0.5, y] as const)), c[0], 3, 0.2, true); r.hair(at(l), c[0], 1, 0.7, true); r.hair(at(l.map(([x, y]) => [x - 0.6, y] as const)), c[light], 1, 0.4, true);
}
function bag(r: Fine, x: number, y: number): void {
  r.shape(at([[x - 2.6, y - 2.2], [x + 2.6, y - 2.2], [x + 2.9, y + 2], [x + 2, y + 2.8], [x - 2, y + 2.8], [x - 2.9, y + 2]]), LEATHER, { soft: 1.6 }); r.hair(at([[x - 2.6, y - 0.2], [x, y + 0.9], [x + 2.6, y - 0.2]]), LEATHER.r[0], 1, 0.8, true); r.dot(CX + x, G + y + 0.6, 0.45, BRASS.r[3]);
}
/** Рукав из двух частей и кисть в перчатке; возвращает локоть. */
function arm(r: Fine, s: readonly [number, number], h: readonly [number, number], bias = 0, flip = 1): void {
  const dx = h[0] - s[0], dy = h[1] - s[1], len = Math.hypot(dx, dy) || 1, low = dy > 0;
  const fold = Math.sqrt(Math.max(0, 9.4 ** 2 - (len / 2) ** 2)) * (low ? 0.22 : 0.75) * flip, k = low ? -1 : 1;
  const e: [number, number] = [(s[0] + h[0]) / 2 - (dy / len) * fold * k, (s[1] + h[1]) / 2 + (dx / len) * fold * k];
  const fl = Math.hypot(h[0] - e[0], h[1] - e[1]) || 1, ux = (h[0] - e[0]) / fl, uy = (h[1] - e[1]) / fl, nx = -uy, ny = ux, c: [number, number] = [h[0] - ux * 1.9, h[1] - uy * 1.9];
  r.tube(at([[c[0] - ux, c[1] - uy], [h[0], h[1]]]), 0.95, 1, GLOVE, bias);
  r.shape(at([[h[0] - nx * 1.3 - ux * 0.8, h[1] - ny * 1.3 - uy * 0.8], [h[0] + nx * 1.3 - ux * 0.8, h[1] + ny * 1.3 - uy * 0.8], [h[0] + nx * 1.4 + ux, h[1] + ny * 1.4 + uy], [h[0] + ux * 1.9, h[1] + uy * 1.9], [h[0] - nx * 1.3 + ux, h[1] - ny * 1.3 + uy]]), GLOVE, { soft: 1, bias: bias + 0.06 });
  r.tube(at([s, [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2], e]), 2.7, 2.15, MANTLE, bias); r.tube(at([e, c]), 2.15, 1.95, MANTLE, bias);
  r.hair(at([[c[0] + nx * 1.9, c[1] + ny * 1.9], [c[0] + ux * 0.4, c[1] + uy * 0.4], [c[0] - nx * 1.9, c[1] - ny * 1.9]]), MANTLE.r[0], 2, 0.75, true); r.hair(at([[c[0] + nx * 1.8 - ux, c[1] + ny * 1.8 - uy], [c[0] - ux * 0.6, c[1] - uy * 0.6], [c[0] - nx * 1.8 - ux, c[1] - ny * 1.8 - uy]]), MANTLE.r[4], 1, 0.45, true);
  r.hair(at([[e[0] - nx * 1.2, e[1] - ny * 1.2], [e[0] + ux * 0.7, e[1] + uy * 0.7], [e[0] + nx, e[1] + ny]]), MANTLE.r[1], 1, 0.55, true);
}
const fringe = (r: Fine, x: number, y: number): void => { for (let i = 0; i < 4; i++) r.hair(at([[x + i * 0.8, y], [x + i * 0.8 - 0.1, y + 1.7 + (i % 2) * 0.4]]), SCARF.r[i % 2 ? 2 : 1], 1); };

function heroPose(p: Pose, lit: boolean, bare: boolean): Raster {
  const q = p.squat ?? 0, b = p.bend, lean = p.lean ?? 0, up = Math.max(0, Math.min(1, (-34 - p.y) / 22)), r = new Fine(W, H), C = CLOAK.r, M = MANTLE.r;
  const hip = -26 + q * 13, sho = hip - 17 * (1 - Math.max(0, b) * 0.35), hem = Math.min(-1.2, -6.5 + q * 7), X = (x: number, y: number): number => x + lean * Math.min(1, y / sho);

  // ноги: голени и сапоги, пятками к нам
  for (const [x, o] of [[-3.9, -0.02], [3.9, -0.1]] as const) {
    r.tube(at([[X(x * 0.9, hip), hip], [x * (1 + q * 0.6), -12 + q * 3], [x, -5]]), 2.9, 2.1, PANTS, o);
    r.shape(at([[x - 2.1, -9], [x + 2.1, -9], [x + 2, -3], [x + 2.5, -0.6], [x + 1.8, 0], [x - 1.8, 0], [x - 2.5, -0.6], [x - 2, -3]]), LEATHER, { soft: 1.8, bias: o - 0.08 }); r.hair(at([[x - 2.3, -1.1], [x + 2.3, -1.1]]), LEATHER.r[0], 1, 0.9, true); r.hair(at([[x, -8], [x, -2]]), LEATHER.r[0], 1, 0.5, true);
  }
  // свободная рука вдоль тела
  arm(r, [X(-7.4, sho), sho + 2.6], [X(-10.4, hip) - q * 1.5, hip + 2.6 + q * 2], -0.02, -1);
  // плащ: плечи, пояс уже, подол шире
  const hw = 9.4 + q * 2.6;
  r.shape(at([[X(-7.6, sho), sho + 1], [X(7.6, sho), sho + 1], [X(7.8, hip), (sho + hip) / 2 + 2], [X(8.4, hip), hip + 4], [hw, hem - 0.4], [hw * 0.55, hem + 0.5], [hw * 0.15, hem - 0.4], [-hw * 0.4, hem + 0.5], [-hw * 0.75, hem - 0.3], [-hw, hem + 0.3], [X(-8.4, hip), hip + 4], [X(-7.8, hip), (sho + hip) / 2 + 2]]), CLOAK, { soft: 5, turn: 2.5, bias: -0.04 });
  for (const [x0, x1] of [[-4.6, -6.4], [-1.2, -1.8], [2.4, 3], [5.4, 7]] as const) crease(r, [[X(x0, sho), sho + 11], [X((x0 + x1) / 2, hip), hip + 4], [x1 * (1 + q * 0.25), hem - 0.6]], C, x0 < 0 ? 4 : 3);
  // ремень и сумка на бедре
  r.tube(at([[X(6.4, sho), sho + 5], [X(0.5, hip), (sho + hip) / 2 + 2], [X(-6, hip), hip + 2]]), 0.8, 0.8, LEATHER); r.hair(at([[X(6, sho), sho + 6], [X(0.5, hip), (sho + hip) / 2 + 2.9], [X(-5.6, hip), hip + 2.7]]), LEATHER.r[0], 1, 0.6, true); bag(r, X(-6.6, hip), hip + 4);

  const hand: [number, number] = [p.x, p.y], sh: [number, number] = [X(7.4, sho), sho + 2.6 - up * 1.4], right = (): void => { if (!bare) lamp(r, CX + p.x + p.swing - 2.5, G + p.y + 2, lit); arm(r, sh, hand, -0.05); };
  const drop = Math.max(0, b) * 11, back = Math.max(0, -b) * 6, hx = (x: number): number => x + lean * 1.12, hy = (y: number): number => sho + y + drop + (y < -6 ? back : 0); // голова: при наклоне уходит за плечи
  const hood = (): void => {
    r.shape(at([[hx(-0.4), hy(-14.4)], [hx(2.6), hy(-12.6)], [hx(4.6), hy(-9.4)], [hx(4.9), hy(-5.4)], [hx(5.4), hy(-1.6)], [hx(3), hy(0.4)], [hx(-3), hy(0.4)], [hx(-5.4), hy(-1.6)], [hx(-4.9), hy(-5.4)], [hx(-4.6), hy(-9.4)], [hx(-3), hy(-12.6)]]), CLOAK, { soft: 4.6, turn: 2.4, bias: 0.03 });
    r.hair(at([[hx(-0.3), hy(-13.8)], [hx(0.5), hy(-8)], [hx(0.3), hy(0)]]), C[0], 1, 0.7, true); r.hair(at([[hx(-0.9), hy(-13)], [hx(-0.1), hy(-8)], [hx(-0.3), hy(-0.4)]]), C[4], 1, 0.35, true);
    r.hair(at([[hx(-3.8), hy(-4.6)], [hx(-3), hy(-2.4)], [hx(-1.6), hy(-0.8)]]), C[1], 1, 0.6, true); r.hair(at([[hx(3.9), hy(-4.6)], [hx(3), hy(-2.4)], [hx(1.8), hy(-0.8)]]), C[0], 1, 0.6, true);
  };
  const wrap = (): void => { r.tube(at([[X(-4.8, sho), sho - 0.9], [X(0, sho), sho + 0.8], [X(4.8, sho), sho - 0.9]]), 1.35, 1.35, SCARF, -0.02); };
  if (up < 0.3) right();
  if (b > 0.3) { hood(); wrap(); }
  // короткая пелерина на плечах, правый край идет вверх за рукой
  const k = up * 3.2;
  r.shape(at([[X(-4, sho), sho - 0.8], [X(4, sho), sho - 0.8], [X(8.4, sho), sho + 1 - k * 0.7], [X(9.9, sho), sho + 5.4 - k], [X(8.6, sho), sho + 8.2 - k * 0.6], [X(3, sho), sho + 9.8], [X(-3, sho), sho + 9.8], [X(-8.6, sho), sho + 8.2], [X(-9.9, sho), sho + 5.4], [X(-8.4, sho), sho + 1]]), MANTLE, { soft: 4.2, turn: 2.2, bias: -0.02 });
  const rim = (d: number): P[] => at([[X(-9.2, sho), sho + 7.6 - d], [X(-5, sho), sho + 9.2 - d], [X(0, sho), sho + 9.8 - d], [X(5, sho), sho + 9.2 - d - k * 0.2], [X(9.2, sho), sho + 7.6 - d - k * 0.7]]);
  r.hair(rim(0.1), M[0], 2, 0.75, true); r.hair(rim(0.9), M[4], 1, 0.4, true); for (const x of [-5.6, 5.8]) crease(r, [[X(x * 0.8, sho), sho + 2.6], [X(x, sho), sho + 7.4]], M);
  if (b <= 0.3) { wrap(); hood(); }
  if (up >= 0.3) right();
  // хвост шарфа по спине слева
  const sl = Math.max(0, b) * -2 + (p.swing < -1 ? -2 : 0), tx = X(-3.4, sho);
  r.shape(at([[tx - 1.4, sho - 0.6], [tx + 1.5, sho - 0.4], [tx + 1.5 + sl * 0.5, sho + 7], [tx + 1.8 + sl, sho + 14], [tx - 1.4 + sl, sho + 14.4], [tx - 1.6 + sl * 0.5, sho + 7]]), SCARF, { soft: 1.4, bias: 0.04 }); r.hair(at([[tx - 1.3 + sl, sho + 12.2], [tx + 1.6 + sl, sho + 12]]), SCARF.r[4], 1, 0.5, true); fringe(r, tx - 1.1 + sl, sho + 14);
  if (lit) { const g = bare ? G - 6 : G + p.y + 6; r.rim(g - 12, g + 12, 0xffb050, 0.5, CX + 2, 7); }
  return r.outlined();
}

/** На одном колене, боком к фонарю: рука лежит на колене. nod - голова упала на грудь. */
function heroKnee(nod: number, lit: boolean): Raster {
  const r = new Fine(W, H), C = CLOAK.r, M = MANTLE.r, d = nod * 1.6;
  // задняя нога на колене, носок в землю
  r.tube(at([[-4, -14], [-2.4, -7], [-1.6, -2.4]]), 3.2, 2.4, PANTS, -0.1); r.tube(at([[-1.6, -2.2], [-9, -2.2]]), 2.2, 1.8, PANTS, -0.1); r.shape(at([[-9, -4.4], [-13.4, -4.8], [-15.6, -3], [-15.4, 0], [-13, 0.2], [-11.6, -1.2], [-9, -0.6]]), LEATHER, { soft: 1.6, bias: -0.08 });
  // передняя нога согнута, ступня на земле
  r.tube(at([[-3, -14.4], [4, -15.6], [9.6, -14.6]]), 3.3, 2.7, PANTS, 0.02); r.tube(at([[9.6, -14.6], [9.8, -9], [9, -3]]), 2.6, 2, PANTS, 0.02);
  r.shape(at([[6.8, -8.6], [11.2, -8.6], [11.2, -3.6], [15, -2], [15.6, 0], [6.6, 0]]), LEATHER, { soft: 1.8, bias: -0.14 }); r.hair(at([[6.8, -0.8], [15.4, -0.8]]), LEATHER.r[0], 1, 0.9, true);
  // плащ спадает со спины на землю
  r.shape(at([[-3.6, -31 + d], [3.6, -31.4 + d], [5.4, -24 + d], [3.8, -17], [1.6, -13], [-0.4, -6], [-1, 0.1], [-7, 0.3], [-12, -0.2], [-17.4, 0.2], [-14, -7], [-10.4, -16], [-7.4, -25 + d]]), CLOAK, { soft: 5, turn: 1.9, bias: -0.02 });
  for (const l of [[[-5, -23], [-8.6, -12], [-13.6, -0.8]], [[-2.4, -21], [-4.8, -10], [-8.4, -0.4]], [[1, -20], [-1.4, -10], [-3.6, -0.4]]] as const) crease(r, l, C, 4);
  r.tube(at([[3.4, -26 + d], [-2, -21], [-6.4, -16.6]]), 0.8, 0.8, LEATHER); bag(r, -7, -14.4);
  // пелерина
  r.shape(at([[-2.6, -33.4 + d], [4.6, -33.6 + d], [8, -30 + d], [8.2, -25 + d], [4.6, -21.4 + d], [-2, -21.2 + d], [-7.8, -22.6 + d], [-7, -28.6 + d]]), MANTLE, { soft: 4, turn: 1.8 }); r.hair(at([[-7.4, -22.8 + d], [-2, -21.7 + d], [4.4, -21.9 + d], [7.8, -25 + d]]), M[0], 2, 0.75, true); r.hair(at([[-7.2, -23.7 + d], [-2, -22.6 + d], [4, -22.8 + d], [7.4, -25.6 + d]]), M[4], 1, 0.4, true);
  // ближняя рука: локоть у бока, предплечье на колене, кисть повисла
  r.tube(at([[2.6, -27 + d], [2.4, -22.4 + d], [4, -18.4]]), 2.8, 2.2, MANTLE, 0.02); r.tube(at([[4, -18.4], [8.4, -18.2], [12, -17.4]]), 2.15, 1.9, MANTLE, 0.05); r.hair(at([[11.8, -19.2], [12.6, -17.4], [11.8, -15.6]]), M[0], 2, 0.75, true); r.shape(at([[12.6, -18.6], [14.4, -18.4], [15.6, -16.8], [15.8, -14], [14.6, -13.4], [13.6, -15], [12.6, -16]]), GLOVE, { soft: 1.1, bias: 0.06 });
  // капюшон: голова склонена, в проеме темно
  const n = nod * 3, h = (l: Pts): P[] => at(l.map(([x, y]) => [x + n * 0.35 + (y + 34) * -0.06 * n, y + d + n * 0.35 + (x - 4) * 0.09 * n] as const));
  r.tube(at([[-1.4, -31.6 + d], [-3.4, -28 + d], [-4.2, -22.6 + d], [-4.6, -18.6 + d]]), 1.15, 1.35, SCARF, 0.03); fringe(r, -5.7, -17.8 + d);
  r.tube(at([[-2.2, -31.6 + d], [2.4, -29.8 + d], [8, -30.4 + d]]), 1.2, 1.1, SCARF);
  r.shape(h([[-3, -31], [-3.2, -35], [-1.4, -39.4], [2.4, -42.4], [6.6, -42.6], [10.4, -40], [12.4, -36.4], [12, -33], [9.4, -30.8], [4, -30.2], [0, -30.4]]), CLOAK, { soft: 4.4, turn: 2, bias: 0.01 });
  r.shape(h([[11, -39.2], [12.4, -36.2], [11.9, -33.2], [9.6, -31.4], [8.4, -32.6], [9.6, -36]]), cloth([0x0a0812, 0x0e0a18, 0x120e20, 0x181228, 0x1e1830], 'skin'), { soft: 1.2 }); r.hair(h([[10.7, -39.8], [9.2, -36], [8, -32], [8.6, -31]]), C[4], 1, 0.5, true); r.hair(h([[-2.6, -36], [2, -40], [9.8, -39.6]]), C[0], 1, 0.55, true);
  crease(r, [[0, -36], [1.4, -33.4], [4.4, -31.6]].map(([x, y]) => [x + n * 0.3, y + d + n * 0.3] as const), C);
  if (lit) r.rim(G - 34, G, 0xffb050, 0.5, CX - 2, 7);
  return r.outlined();
}

/** Идет боком направо, фонарь в руке впереди. step 0..7 - шаг, lit: горит, false - пуст, null - руки пустые. Верх тот же, что у героя на колене. */
export function heroWalk(step: number, lit: boolean | null): Raster {
  const r = new Fine(W, H), C = CLOAK.r, M = MANTLE.r, a = step / 8 * Math.PI * 2, d = -13.6 + Math.abs(Math.cos(a)) * 0.8, sw = Math.sin(a);
  // ноги: дальняя, потом ближняя; в переносе колено согнуто
  const leg = (f: number, bias: number): void => {
    const x = Math.sin(f) * 7.2, up = Math.max(0, Math.cos(f)) * 2.6, kx = x * 0.5 + 1.2 + up * 0.9;
    r.tube(at([[-0.6, -27], [kx, -14.4 - up * 0.3], [x, -4 - up]]), 3.1, 2.1, PANTS, bias);
    r.shape(at([[x - 2.3, -9 - up], [x + 2.1, -9 - up], [x + 2.2, -3.8 - up], [x + 6, -2 - up * 0.6], [x + 6.4, -up * 0.6], [x - 2.5, -up]]), LEATHER, { soft: 1.8, bias: bias - 0.06 }); r.hair(at([[x - 2.4, -0.7 - up], [x + 6.2, -0.7 - up * 0.6]]), LEATHER.r[0], 1, 0.9, true);
  };
  leg(a + Math.PI, -0.16); leg(a, 0.02);
  // дальняя рука впереди несет фонарь
  const hx = 11.6 + sw * 0.7, hy = -24.4 + d + 13.6;
  if (lit !== null) { r.tube(at([[4, -26 + d], [8, -22.4 + d], [hx, hy]]), 2.1, 1.7, MANTLE, -0.14); lamp(r, CX + hx - 2.4, G + hy + 1.4, lit); r.shape(at([[hx - 1.6, hy - 1.2], [hx + 1.4, hy - 1.2], [hx + 1.6, hy + 1.2], [hx - 1.4, hy + 1.4]]), GLOVE, { soft: 1 }); }
  // плащ: со спины до голени, полы отстают от шага
  const w = sw * 1.3, z = Math.cos(a) * 0.9;
  r.shape(at([[-3.6, -31 + d], [3.6, -31.4 + d], [5.6, -24 + d], [5.4, -18 + d], [5.2 + w * 0.5, -20], [4.6 + w, -9.6], [-1, -8.8], [-8.6 - z, -8], [-13.6 - z * 1.6, -9.4], [-10.6 - z, -20], [-8.6, -18 + d], [-7.4, -25 + d]]), CLOAK, { soft: 5, turn: 1.9, bias: -0.02 });
  for (const l of [[[-5, -23 + d], [-7.4 - z * 0.5, -22], [-10.6 - z * 1.4, -9.4]], [[-2, -22 + d], [-3, -22], [-5 - z, -8.8]], [[1.4, -21 + d], [1.6, -22], [0.6 + w * 0.5, -9]]] as const) crease(r, l, C, 4);
  r.tube(at([[3.4, -26 + d], [-2, -21 + d], [-6.4, -16.6 + d]]), 0.8, 0.8, LEATHER); bag(r, -7 + w * 0.3, -14.4 + d);
  // пелерина и ближняя рука, в такт шагу
  r.shape(at([[-2.6, -33.4 + d], [4.6, -33.6 + d], [8, -30 + d], [8.2, -25 + d], [4.6, -21.4 + d], [-2, -21.2 + d], [-7.8, -22.6 + d], [-7, -28.6 + d]]), MANTLE, { soft: 4, turn: 1.8 }); r.hair(at([[-7.4, -22.8 + d], [-2, -21.7 + d], [4.4, -21.9 + d], [7.8, -25 + d]]), M[0], 2, 0.75, true);
  const q = -sw * 3.4, ex = 0.6 + q * 0.5, hand = [1.4 + q * 1.3, -11.6 + d] as const;
  r.tube(at([[1, -27 + d], [ex, -19.6 + d], hand]), 2.7, 2, MANTLE, 0.04); r.hair(at([[hand[0] - 1.9, hand[1] - 0.6], [hand[0] + 1.9, hand[1] - 0.6]]), M[0], 2, 0.75, true); r.shape(at([[hand[0] - 1.5, hand[1] - 0.2], [hand[0] + 1.6, hand[1] - 0.2], [hand[0] + 1.7, hand[1] + 2.4], [hand[0], hand[1] + 3.4], [hand[0] - 1.4, hand[1] + 2.2]]), GLOVE, { soft: 1.2 });
  // шарф по спине и капюшон: лицо в тени
  r.tube(at([[-1.4, -31.6 + d], [-4 - z * 0.3, -28 + d], [-5.6 - z * 0.7, -22.6 + d], [-6.6 - z, -18.2 + d]]), 1.15, 1.35, SCARF, 0.03); fringe(r, -7.7 - z, -17.4 + d);
  r.tube(at([[-2.2, -31.6 + d], [2.4, -29.8 + d], [8, -30.4 + d]]), 1.2, 1.1, SCARF);
  const e = d;
  r.shape(at([[-3, -31 + e], [-3.2, -35 + e], [-1.4, -39.4 + e], [2.4, -42.4 + e], [6.6, -42.6 + e], [10.4, -40 + e], [12.4, -36.4 + e], [12, -33 + e], [9.4, -30.8 + e], [4, -30.2 + e], [0, -30.4 + e]]), CLOAK, { soft: 4.4, turn: 2, bias: 0.01 });
  r.shape(at([[11, -39.2 + e], [12.4, -36.2 + e], [11.9, -33.2 + e], [9.6, -31.4 + e], [8.4, -32.6 + e], [9.6, -36 + e]]), cloth([0x0a0812, 0x0e0a18, 0x120e20, 0x181228, 0x1e1830], 'skin'), { soft: 1.2 }); r.hair(at([[10.7, -39.8 + e], [9.2, -36 + e], [8, -32 + e], [8.6, -31 + e]]), C[4], 1, 0.5, true);
  crease(r, [[0, -36 + e], [1.4, -33.4 + e], [4.4, -31.6 + e]], C);
  if (lit) r.rim(G + hy - 6, G + hy + 14, 0xffb050, 0.5, CX + 2, 7);
  return r.outlined();
}

/** Сидит на траве боком и играет на тростниковой дудочке. sway -1..1 - чуть качается в такт. */
export function heroPipe(sway: number): Raster {
  const r = new Fine(W, H), C = CLOAK.r, M = MANTLE.r, d = 10.8, k = sway * 0.5, u = (l: Pts): P[] => at(l.map(([x, y]) => [x - 5 + k * ((-y) / 30), y + d] as const));
  // дальняя нога вытянута, ближняя согнута в колене
  r.tube(at([[-4, -4], [5, -5.4], [13, -3]]), 3, 2.3, PANTS, -0.14); r.shape(at([[12.4, -5], [17, -7.4], [19.4, -6.8], [19, -2.6], [17.6, 0], [12.4, 0]]), LEATHER, { soft: 1.7, bias: -0.18 });
  r.tube(at([[-5, -4.6], [2, -10], [6.8, -13.4]]), 3.4, 2.8, PANTS, 0.02); r.tube(at([[6.8, -13.4], [8.2, -8], [8.6, -3]]), 2.7, 2.1, PANTS, 0.02);
  r.shape(at([[6.2, -7.4], [10.8, -7.4], [10.9, -3.6], [14.6, -2], [15.2, 0], [6.2, 0]]), LEATHER, { soft: 1.8, bias: -0.1 }); r.hair(at([[6.4, -0.8], [15, -0.8]]), LEATHER.r[0], 1, 0.9, true);
  // плащ: спина и пола на траве
  r.shape(at([[-10 + k * 0.6, -21.6], [-2 + k * 0.6, -22], [0.4, -13], [-0.6, -6], [2.6, -2.6], [1.4, 0.2], [-6, 0.4], [-13, 0], [-20.4, 0.3], [-17, -4.4], [-13.4, -11]]), CLOAK, { soft: 5, turn: 1.9, bias: -0.02 });
  for (const l of [[[-9.4, -10], [-12.4, -5], [-16.6, -0.8]], [[-6.4, -9], [-8.4, -4], [-10.6, -0.4]], [[-2.6, -8], [-3.6, -4], [-4, -0.4]]] as const) crease(r, l, C, 4);
  bag(r, -10.6, -7);
  // дальняя рука на дудочке
  r.tube(at([[1.4 + k, -18], [7.4 + k, -14.6], [11.4 + k, -19]]), 1.9, 1.6, MANTLE, -0.16);
  // дудочка от губ вниз и вперед
  const A: readonly [number, number] = [5.4 + k, -24.4], B: readonly [number, number] = [18.4 + k, -15.6], on = (t: number, o = 0): [number, number] => [A[0] + (B[0] - A[0]) * t + o * 0.56, A[1] + (B[1] - A[1]) * t - o * 0.83];
  r.tube(at([A, on(0.5), B]), 0.85, 1.05, cloth(ramp(0xcaa458, 0xfff0b0, 0x4a2c18), 'bark'), 0.08); for (const t of [0.46, 0.56, 0.66, 0.76, 0.86]) { const [x, y] = on(t, 0.5); r.dot(CX + x, G + y, 0.34, 0x4a2c18); } for (const t of [0.12, 0.94]) r.hair(at([on(t, 1), on(t, -1)]), 0x6a4426, 2, 0.9);
  const fist = (t: number, b: number): void => { const [x, y] = on(t, -0.4); r.shape(at([[x - 1.6, y - 0.8], [x + 1, y - 1.7], [x + 2, y + 0.2], [x + 0.8, y + 1.7], [x - 1.2, y + 1.6]]), GLOVE, { soft: 1, bias: b }); for (const o of [-0.7, 0.4]) { const [fx, fy] = on(t + o * 0.055, 1.05); r.dot(CX + fx, G + fy, 0.55, GLOVE.r[3]); } };
  fist(0.72, -0.04);
  // пелерина
  r.shape(u([[-2.6, -33.4], [4.6, -33.6], [8, -30], [8.2, -25], [4.6, -21.4], [-2, -21.2], [-7.8, -22.6], [-7, -28.6]]), MANTLE, { soft: 4, turn: 1.8 }); r.hair(u([[-7.4, -22.8], [-2, -21.7], [4.4, -21.9], [7.8, -25]]), M[0], 2, 0.75, true); r.hair(u([[-7.2, -23.7], [-2, -22.6], [4, -22.8], [7.4, -25.6]]), M[4], 1, 0.4, true);
  // ближняя рука
  const h = on(0.42, -0.6), e: [number, number] = [2.2 + k, -10.8];
  r.tube(at([[-3 + k, -16.4], [-1.2 + k, -12.6], e]), 2.7, 2.1, MANTLE, 0.03); r.tube(at([e, [5.4 + k, -14], [h[0] - 0.8, h[1] + 1.6]]), 2.1, 1.7, MANTLE, 0.07); r.hair(at([[h[0] - 2, h[1] + 0.8], [h[0] + 0.4, h[1] + 2.6]]), M[0], 2, 0.7, true); fist(0.42, 0.06);
  // капюшон, шарф; в проеме темно
  r.tube(u([[-1.4, -31.6], [-3.4, -28], [-4.2, -22.6], [-4.6, -18.6]]), 1.15, 1.35, SCARF, 0.03); fringe(r, -10.7 + k * 0.3, -17.8 + d);
  r.tube(u([[-2.2, -31.6], [2.4, -29.8], [8, -30.4]]), 1.2, 1.1, SCARF);
  r.shape(u([[-3, -31], [-3.2, -35], [-1.4, -39.4], [2.4, -42.4], [6.6, -42.6], [10.4, -40], [12.4, -36.4], [12, -33], [9.4, -30.8], [4, -30.2], [0, -30.4]]), CLOAK, { soft: 4.4, turn: 2, bias: 0.01 });
  r.shape(u([[11, -39.2], [12.4, -36.2], [11.9, -33.2], [9.6, -31.4], [8.4, -32.6], [9.6, -36]]), cloth([0x0a0812, 0x0e0a18, 0x120e20, 0x181228, 0x1e1830], 'skin'), { soft: 1.2 }); r.hair(u([[10.7, -39.8], [9.2, -36], [8, -32], [8.6, -31]]), C[4], 1, 0.5, true); r.hair(u([[-2.6, -36], [2, -40], [9.8, -39.6]]), C[0], 1, 0.55, true); crease(r, u([[0, -36], [1.4, -33.4], [4.4, -31.6]]).map(([x, y]) => [x - CX, y - G] as const), C);
  return r.outlined();
}
/** Конец дудочки: оттуда вылетают огоньки. */
export const PIPE_END = { x: 18.4, y: -15.6 } as const;

/** Стоит спиной с пустыми руками: фонарь оставлен. */
export const heroBare = (): Raster => heroPose(STAND, false, true);
/** Фонарь на полу: холст и место те же, что у героя, ставить в ту же точку. */
export function floorLamp(lit = true): Raster {
  const r = new Fine(W, H), p = LIFT[GRAB];
  lamp(r, CX + p.x + p.swing - 2.5, G + p.y + 2, lit);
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
