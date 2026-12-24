import { rimRight } from './battleSprites';
import { Raster, ramp } from './spriteKit';

/**
 * Герой со спины поднимает фонарь (v0.13.4, ворота подземелья): сгибается, берет разгон снизу, разгибает спину
 * и выносит руку вверх. Холст шире и выше обычного hero-back, ноги на том же месте: ставить с origin (0.5, 1).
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

function heroPose(p: Pose, lit: boolean, bare: boolean): Raster {
  const kn = p.kneel ?? 0, b = p.bend, up = Math.max(0, Math.min(1, (24 - p.y) / 30));
  const r = new Raster(W, H);
  const cloak = ramp(0x2a4e62, 0x8ad0d0, 0x140a2a), mantle = ramp(0x3a6c78, 0xa8e0d0, 0x140a2a);
  const scarf = ramp(0x2a3a92, 0x90a8f0, 0x0c0828), leather = ramp(0x6a4426), gold = ramp(0xd8a830);
  // наклон вперед: все выше пояса опускается, плечи становятся шире, голова уходит за них
  const Y = (y: number): number => OY + y + (y < 34 ? b * 13 * ((34 - y) / 34) : 0) + kn * 12 * Math.min(1, Math.max(0, (45 - y) / 24));
  const X = (x: number, y: number): number => OX + 16 + (x - 16) * (1 + (y < 34 ? Math.max(0, b) * 0.13 : 0));
  const pt = (x: number, y: number): [number, number] => [X(x, y), Y(y)];
  const hem = Math.max(0, b) * 2 + kn * 3;

  // подошва из-под плаща: стоит на колене
  if (kn > 0.4) { r.ellipse(OX + 5 - hem, OY + 43.5, 4, 2.4, leather); r.rect(OX + 1 - hem, OY + 45, 8, 1, leather[0]); }
  r.poly([pt(6, 15), pt(26, 15), pt(28, 28), [OX + 31 + hem, OY + 45], [OX + 1 - hem, OY + 45], pt(4, 28)], cloak, { round: 0.95 });
  for (const [fx, spread] of [[9, -0.18], [15, 0.02], [21, 0.2]]) for (let y = 23; y < 46; y++) {
    const x = Math.round(X(fx + (y - 23) * spread, y)), yy = Math.round(Y(y));
    r.paint(x, yy, cloak[0]); r.paint(x - 1, yy, cloak[y % 5 === 0 ? 2 : 3]);
  }
  for (let t = 0; t <= 1; t += 0.02) {
    const [x, y] = pt(25 - t * 19, 20 + t * 13).map(Math.round);
    r.paint(x, y, leather[2]); r.paint(x, y + 1, leather[1]); r.paint(x, y - 1, leather[3]);
  }
  r.ellipse(OX + 6.5 - hem, OY + 34.5, 3.2, 3, leather); r.rect(OX + 4 - hem, OY + 32, 6, 1, leather[1]); r.set(OX + 6 - hem, OY + 33, gold[3]);
  if (b > 0.3) { // согнутая спина: складка по хребту и поперечные заломы
    for (let y = 22; y < 33; y++) r.paint(OX + 16, Math.round(Y(y)), cloak[3]);
    for (const y of [26, 30]) for (let x = 8; x <= 24; x++) r.paint(X(x, y), Y(y) + Math.abs(x - 16) * 0.22, cloak[1]);
  }

  // рука: плечо - локоть - кисть
  const [sx, sy] = pt(25, 18), hx = OX + p.x, hy = OY + p.y, len = Math.hypot(hx - sx, hy - sy) || 1;
  const out = 2.4 + 2.6 * Math.sin(Math.min(1, up * 1.2) * Math.PI);
  const ex = (sx + hx) / 2 + (-(hy - sy) / len) * out * (hy > sy ? -1 : 1), ey = (sy + hy) / 2 + ((hx - sx) / len) * out * (hy > sy ? -0.4 : 1);
  const limb = (x0: number, y0: number, w0: number, x1: number, y1: number, w1: number): void => {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l, ny = (x1 - x0) / l;
    r.poly([[x0 + nx * w0, y0 + ny * w0], [x1 + nx * w1, y1 + ny * w1], [x1 - nx * w1, y1 - ny * w1], [x0 - nx * w0, y0 - ny * w0]], mantle, { round: 0.75, bias: -0.04 });
  };
  limb(sx, sy, 3.6, ex, ey, 3.1); r.ellipse(ex, ey, 3, 3, mantle); limb(ex, ey, 3.1, hx, hy, 2.3);

  const hood = (): void => {
    const d = Math.max(0, b) * 5, back = Math.max(0, -b) * 5; // голова клонится вперед; при прогибе - назад, капюшон шире и ниже
    const h = (x: number, y: number): [number, number] => [OX + 16 + (x - 16) * (1 + back * 0.06), Y(y) + d + (y < 5 ? back : 0)];
    r.poly([h(15.5, -0.4), h(19.5, 1.2), h(22.5, 4.5), h(23.2, 9), h(21.8, 13), h(16, 14.2), h(10.2, 13), h(8.8, 9), h(9.5, 4.5), h(12, 1.2)], cloak, { round: 1, bias: 0.06 });
    for (let y = 1; y <= 13; y++) { const [x, yy] = h(16, y); r.paint(x, yy, y < 4 ? cloak[2] : cloak[1]); if (y > 3 && y < 13) r.paint(x - 1, yy, cloak[3]); }
    for (let x = 11; x <= 21; x++) r.paint(...h(x, 13), cloak[0]);
  };
  const wrap = (): void => {
    r.poly([pt(8.5, 11.5), pt(23.5, 11.5), pt(24.5, 15.5), pt(7.5, 15.5)], scarf, { round: 0.9 });
    for (let x = 9; x <= 23; x += 3) r.paint(...pt(x, 13), scarf[1]);
  };
  if (b > 0.45) { hood(); wrap(); }
  // правый край пелерины едет вверх за рукой
  const k = up * 4;
  const cape: [number, number][] = [[9, 11], [23, 11 - k * 0.3], [28 - k * 0.2, 17 - k], [26.5, 21 - k * 0.6], [21, 22], [16, 23], [11, 22], [5.5, 21], [4, 17]];
  r.poly(cape.map(([x, y]) => pt(x, y)), mantle, { round: 0.95 });
  for (let x = 4; x <= 26; x++) {
    const e = x < 11 ? 21 + (x - 5) * 0.17 : x < 21 ? 22.6 : 22 - (x - 21) * (0.2 + k * 0.11);
    const [px, py] = pt(x, e).map(Math.round);
    r.paint(px, py - 1, mantle[0]); if (x % 3 === 0) r.paint(px, py - 2, mantle[1]);
  }
  if (b <= 0.45) { wrap(); hood(); }
  // хвост шарфа: при наклоне сползает вбок, при рывке вверх летит
  const fly = p.swing < 0 ? -2 : 0, slip = Math.max(0, b) * -3;
  r.poly([pt(10, 13), pt(14, 13), pt(13.5 + slip * 0.5, 19), pt(14.5 + slip + fly, 25), pt(12.5 + slip + fly, 27), pt(11 + slip + fly, 25), pt(9.5 + slip * 0.5, 19)], scarf, { round: 0.8, bias: 0.05 });
  for (let y = 15; y <= 24; y += 3) r.paint(...pt(12 + (slip + fly) * ((y - 13) / 12), y), scarf[1]);
  if (lit) {
    const ly = Math.round(bare ? OY + 40 : hy + 6);
    rimRight(r, Math.max(0, ly - 9), Math.min(H - 1, ly + 12), 0xffb050, 0.5, OX + 10);
    rimRight(r, Math.min(H - 1, ly + 13), Math.min(H - 1, ly + 34), 0xffb050, 0.26, OX + 12);
  }

  // кисть и фонарь на кольце
  r.ellipse(hx + 0.3, hy, 2, 2, leather);
  if (!bare) lamp(r, Math.round(hx) + p.swing - 2, Math.round(hy) + 2, lit);
  return r.outlined();
}

/** Фонарь на полу: холст и место те же, что у героя, ставить в ту же точку. */
export function floorLamp(lit = true): Raster {
  const r = new Raster(W, H), p = LIFT[GRAB];
  lamp(r, OX + Math.round(p.x) + p.swing - 2, OY + p.y + 2, lit);
  return r.outlined();
}

function lamp(r: Raster, lx: number, ly: number, lit: boolean): void {
  const gold = ramp(0xd8a830), glass = lit ? [0xff9a30, 0xffd060, 0xfff2b0, 0xffffff] : [0xc84a20, 0x2a2230, 0x3a2c38, 0x4a3440];
  r.set(lx + 2, ly - 1, gold[1]); r.set(lx + 3, ly - 1, gold[2]);
  r.rect(lx + 1, ly, 3, 1, gold[3]); r.rect(lx, ly + 1, 5, 1, gold[2]); r.set(lx, ly + 1, gold[3]);
  for (let y = ly + 2; y <= ly + 6; y++) {
    r.set(lx, y, gold[1]); r.set(lx + 4, y, gold[0]);
    for (let x = lx + 1; x <= lx + 3; x++) r.set(x, y, y === ly + 2 || y === ly + 6 || x !== lx + 2 ? glass[1] : glass[y === ly + 4 ? 3 : 2]);
  }
  r.set(lx + 2, ly + 6, glass[0]); r.rect(lx, ly + 7, 5, 1, gold[2]); r.set(lx, ly + 7, gold[3]); r.rect(lx + 1, ly + 8, 3, 1, gold[0]);
}
