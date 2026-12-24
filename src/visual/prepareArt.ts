import Phaser from 'phaser';
import { MENU_SCALE, TH, TW, ax, ay, paintSky, pine } from './menuArt';
import { lerpColor } from './palette';
import { Pix, canvasTexture, rng } from './pixelArt';

/**
 * Круг перед дорогой (v0.12): край холма ночью, на траве алхимический круг, сбоку костер, за краем - звезды,
 * тракт с фонарями и таверна. Масштаб арта как у главного экрана (×2), полотно BLEED.
 */
export const CIRCLE = { x: 330, y: 312, rx: 138, ry: 34 } as const;
export const HILL_FIRE = { x: 566, ground: 334 } as const;
export const INN = { x: 330, y: 222 } as const;
const HORIZON = 200, EDGE = 270;

/** Край холма: линия травы (в пикселях арта). */
const edgeY = (x: number): number => ay(EDGE) + Math.round(3 * Math.sin(x * 0.035 + 1) + 1.6 * Math.sin(x * 0.11) + Math.abs(x - ax(CIRCLE.x)) * 0.02);

/** Середина тракта и его полуширина на высоте y арта: от края холма вьется к таверне и дальше к перевалу. */
function road(y: number): [number, number] {
  const t = (y - ay(HORIZON)) / (ay(EDGE + 14) - ay(HORIZON)); // 0 - горизонт, 1 - у холма
  return [ax(INN.x) + 30 * Math.sin(t * 5.6 + 2.6) * t ** 0.7 + 16 * (1 - t) ** 2 - 6, 1.5 + 8.5 * t ** 1.6];
}

function paintValley(p: Pix): void {
  const r = rng(515), top = ay(HORIZON), bot = ay(EDGE) + 12;
  // горы двумя грядами
  for (const [base, amp, a, b, c, lit] of [[top + 4, 30, 0.019, 0.047, 0x2a305e, 0x5a68a4], [top + 6, 15, 0.034, 0.09, 0x1e2550, 0x3c4880]] as const) {
    let prev = 0;
    for (let x = 0; x < TW; x++) {
      const dip = 1 - 0.75 * Math.exp(-(((x - ax(INN.x) - 14) / 46) ** 2)); // седловина над трактом
      const h = (amp * 0.55 + amp * 0.35 * Math.sin(x * a + 0.6) + amp * 0.2 * Math.sin(x * b + 2) + amp * 0.08 * Math.sin(x * 0.31)) * dip;
      const y0 = Math.round(base - Math.max(1, h));
      for (let y = y0; y < base + 2; y++) p.px(x, y, h > prev && y - y0 < 2 ? lit : lerpColor(c, 0x4a4a78, Math.min(0.8, ((y - y0) / 26) + (Pix.bayer(x, y) - 0.5) * 0.25)));
      prev = h;
    }
  }
  // долина: темные поля полосами, туман у горизонта
  for (let y = top; y < bot; y++) for (let x = 0; x < TW; x++) {
    const t = (y - top) / (bot - top), n = Math.sin(x * 0.045 + y * 0.6) + Math.sin(x * 0.013 - y * 0.35);
    const c = lerpColor(0x3a4070, 0x131b36, Math.min(1, t * 1.3 + (Pix.bayer(x, y) - 0.5) * 0.24));
    p.px(x, y, n > 0.9 ? lerpColor(c, 0x3c5068, 0.35) : c);
  }
  // тракт
  for (let y = top + 1; y < bot; y++) {
    const [cx, w] = road(y);
    for (let x = Math.floor(cx - w); x <= cx + w; x++) p.px(x, y, lerpColor(0xa8a4c4, 0xd0bc9c, Math.min(1, (y - top) / 26)), Math.abs(x - cx) > w - 1 && w > 2 ? 0.7 : 0.95);
  }
  // перелески по сторонам дороги
  for (let i = 0; i < 150; i++) {
    const y = top + 3 + r() ** 0.8 * (bot - top - 2), x = r() * TW, [cx, w] = road(y), t = (y - top) / (bot - top);
    if (Math.abs(x - cx) < w + 6 + 22 * (1 - Math.abs(t - 0.35)) || Math.abs(x - ax(INN.x)) < 17 && t < 0.62) continue;
    const h = 5 + t * 17 + r() * 4;
    // ель не заслоняет тракт: ни стволом, ни верхушкой
    let hides = false;
    for (let k = 0; k <= h && y - k > top; k += 2) { const [c, half] = road(y - k); if (Math.abs(x - c) < half + 3 + (h - k) * 0.34) hides = true; }
    if (hides) continue;
    pine(p, Math.round(x), Math.round(y), h, lerpColor(0x232b56, 0x0e142c, t), 0x34406e, r);
  }
  // таверна у дороги: два сруба, крутая крыша, четыре теплых окна
  const x0 = ax(INN.x), y0 = ay(INN.y);
  p.rect(x0 - 11, y0 - 7, 22, 8, 0x3a2830); p.rect(x0 - 11, y0 - 7, 22, 1, 0x5a4040);
  for (let k = 0; k < 7; k++) p.rect(x0 - 13 + k, y0 - 8 - k, 26 - k * 2, 1, k % 2 ? 0x2a2038 : 0x342844);
  p.rect(x0 + 10, y0 - 4, 9, 5, 0x34242c); for (let k = 0; k < 4; k++) p.rect(x0 + 10 + k, y0 - 5 - k, 11 - k * 2, 1, 0x282036);
  p.rect(x0 + 5, y0 - 17, 3, 6, 0x4a3c48);
  for (const [x, y, w] of [[-8, -5, 3], [-2, -5, 3], [13, -3, 3]] as const) { p.rect(x0 + x, y0 + y, w, 3, 0xffb848); p.px(x0 + x + 1, y0 + y + 1, 0xfff0b0); }
  p.rect(x0 + 4, y0 - 5, 3, 6, 0x8a4a20); p.px(x0 + 4, y0 - 2, 0xffd070); p.px(x0 - 1, y0 - 10, 0xffc860); p.px(x0, y0 - 10, 0xffc860);
  for (let k = 0; k < 7; k++) for (let x = -14 - k; x < 20 + k; x++) if (Pix.bayer(x + 40, k) > k / 8) p.px(x0 + x, y0 + 1 + k, 0xe09040, 0.32 - k * 0.035);
  // фонари вдоль тракта
  for (const t of [0.08, 0.2, 0.42, 0.54, 0.66, 0.78, 0.9]) {
    const y = Math.round(top + (bot - top) * t), [cx, w] = road(y), side = Math.round(t * 100) % 4 < 2 ? 1 : -1, x = Math.round(cx + side * (w + 2)), h = Math.round(2 + t * 7);
    p.rect(x, y - h, 1, h, 0x14182c); p.px(x, y - h - 1, 0xffe090); if (t > 0.5) { p.px(x + 1, y - h - 1, 0xffb040); p.px(x, y - h, 0xffb040); }
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (Math.hypot(dx, dy) < 3.3 && (dx || dy)) p.px(x + dx, y - h - 1 + dy, 0xffa040, 0.13 + t * 0.1);
  }
}

/** Вершина холма: трава, теплый свет костра справа, вытоптанная земля внутри круга. */
function paintHill(p: Pix): void {
  const r = rng(90), fx = ax(HILL_FIRE.x), fy = ay(HILL_FIRE.ground) - 5, cx = ax(CIRCLE.x), cy = ay(CIRCLE.y);
  const warm = [0x0c1322, 0x141d22, 0x272a1e, 0x443820, 0x6a4a24, 0x8c5e28];
  const light = (x: number, y: number): number => Math.max(0, 1 - Math.hypot((x - fx) / 128, (y - fy) / 46));
  const inC = (x: number, y: number): number => Math.hypot((x - cx) / (CIRCLE.rx / 2), (y - cy) / (CIRCLE.ry / 2));
  for (let x = 0; x < TW; x++) for (let y = edgeY(x); y < TH; y++) {
    const lv = light(x, y) ** 1.2 * (warm.length - 0.8);
    let c = warm[Math.max(0, Math.min(warm.length - 1, Math.floor(lv + Pix.bayer(x, y))))];
    const d = inC(x, y);
    if (d < 1.1) c = lerpColor(c, 0x2a2436, (d < 1.02 ? 0.62 : 0.3) - (Pix.bayer(x, y) > 0.6 ? 0.12 : 0));
    if (y === edgeY(x)) c = lerpColor(c, 0x7a86c0, 0.35);
    if (y > ay(350)) c = lerpColor(c, 0x05070e, Math.min(0.75, (y - ay(350)) / 34));
    p.px(x, y, c);
  }
  for (let i = 0; i < 1300; i++) {
    const x = Math.floor(r() * TW), e = edgeY(x), y = e + Math.floor(r() ** 1.2 * (TH - e));
    if (inC(x, y) < 1.12 || Math.hypot((x - fx) / 26, (y - fy) / 8) < 1) continue;
    const l = light(x, y), c = lerpColor(lerpColor(0x18233a, 0x2a3420, Math.min(1, l * 3)), 0xc08a3a, l * 0.65), h = 2 + Math.floor(r() * (y < e + 6 ? 6 : 4));
    for (let k = 0; k < h; k++) p.px(x + (k > 2 ? (i % 2 ? 1 : -1) : 0), y - k, c);
  }
  // межевые камни вокруг круга
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.26, x = Math.round(cx + Math.cos(a) * CIRCLE.rx * 0.58), y = Math.round(cy + Math.sin(a) * CIRCLE.ry * 0.62), w = 3 + (i * 5) % 3, h = 3 + (i * 7) % 4;
    for (let yy = -h; yy <= 1; yy++) for (let xx = -w; xx <= w; xx++) if ((xx / (w + 0.4)) ** 2 + (Math.min(0, yy) / (h + 0.4)) ** 2 <= 1) p.px(x + xx, y + yy, yy === 1 ? 0x080a14 : lerpColor(xx + yy * 0.4 > w * 0.2 ? 0x8a7058 : 0x4a4c66, 0x1a1c30, xx < -w * 0.3 ? 0.55 : 0.2));
  }
}

export const ELEMENT_GLYPHS: [number, number][][][] = [
  [[[-1, 1], [0, -1], [1, 1], [-1, 1]]], // огонь
  [[[-1, 1], [0, -1], [1, 1], [-1, 1]], [[-1.2, 0.1], [1.2, 0.1]]], // воздух
  [[[-1, -1], [0, 1], [1, -1], [-1, -1]]], // вода
  [[[-1, -1], [0, 1], [1, -1], [-1, -1]], [[-1.2, -0.1], [1.2, -0.1]]], // земля
];
/** Точка плоского чертежа (радиус 1) → пиксель эллипса на траве. */
export const onCircle = (u: number, v: number): [number, number] => [CIRCLE.x + u * CIRCLE.rx, CIRCLE.y + v * CIRCLE.ry];

/** Линии чертежа: светятся поверх травы. part: 0 - кольца и звезда, 1 - знаки стихий и руны по ободу. */
function paintCircle(p: Pix, part: 0 | 1): void {
  const W = p.w / 2, H = p.h / 2, sx = CIRCLE.rx / 2, sy = CIRCLE.ry / 2;
  const at = (u: number, v: number): [number, number] => [W + u * sx, H + v * sy];
  const ring = (k: number, cu = 0, cv = 0, gap = 0): void => { for (let i = 0; i < 900; i++) { const a = (i / 900) * Math.PI * 2; if (gap && Math.floor(i / gap) % 3 === 2) continue; const [x, y] = at(cu + Math.cos(a) * k, cv + Math.sin(a) * k); p.px(x, y, 0xffffff); } };
  const seg = (a: [number, number], b: [number, number]): void => { const [x0, y0] = at(...a), [x1, y1] = at(...b); p.line(x0, y0, x1, y1, 0xffffff); };
  if (part === 0) {
    ring(1); ring(0.97); ring(0.8); ring(0.3);
    const v = (i: number, n: number, k: number, o: number): [number, number] => [Math.cos((i / n) * Math.PI * 2 + o) * k, Math.sin((i / n) * Math.PI * 2 + o) * k];
    for (const o of [Math.PI / 4, 0]) for (let i = 0; i < 4; i++) seg(v(i, 4, 0.8, o), v(i + 1, 4, 0.8, o));
    return;
  }
  ELEMENT_GLYPHS.forEach((g, i) => { const a = (i / 4) * Math.PI * 2 + Math.PI / 4, cu = Math.cos(a) * 0.56, cv = Math.sin(a) * 0.52; for (const l of g) for (let k = 0; k + 1 < l.length; k++) seg([cu + l[k][0] * 0.075, cv + l[k][1] * 0.15], [cu + l[k + 1][0] * 0.075, cv + l[k + 1][1] * 0.15]); });
  const r = rng(12);
  for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, cu = Math.cos(a) * 0.885, cv = Math.sin(a) * 0.885, [x, y] = at(cu, cv); p.rect(x, y - 1, 1, 3, 0xffffff); if (r() < 0.7) p.px(x + 1, y - 1 + Math.floor(r() * 3), 0xffffff); if (r() < 0.7) p.px(x - 1, y - 1 + Math.floor(r() * 3), 0xffffff); }
}

export function registerPrepareArt(scene: Phaser.Scene): void {
  if (scene.textures.exists('prep-sky')) return;
  canvasTexture(scene, 'prep-sky', TW, TH, (p) => paintSky(p, false, HORIZON + 8));
  canvasTexture(scene, 'prep-valley', TW, TH, paintValley);
  canvasTexture(scene, 'prep-hill', TW, TH, paintHill);
  for (const k of [0, 1] as const) canvasTexture(scene, `prep-circle-${k}`, CIRCLE.rx + 8, CIRCLE.ry + 8, (p) => paintCircle(p, k));
  // столб света от круга к дару: гаснет кверху и к краям
  canvasTexture(scene, 'prep-beam', 44, 70, (p) => { for (let y = 0; y < 70; y++) for (let x = 0; x < 44; x++) { const half = 12 + (y / 70) * 10, d = Math.abs(x - 21.5) / half; if (d < 1) p.px(x, y, 0xffffff, (1 - d) * (y / 70) ** 0.8 * (Pix.bayer(x, y) > 0.35 ? 0.55 : 0.4)); } });
}
export const PREP_SCALE = MENU_SCALE;
