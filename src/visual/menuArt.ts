import type Phaser from 'phaser';
import { rimRight } from './battleSprites';
import { lerpColor } from './palette';
import { Pix, canvasTexture, rng } from './pixelArt';
import { BLEED } from './scenery';
import { Raster, ramp } from './spriteKit';

/**
 * Арт главного экрана (v0.10.4): герой сидит полуспиной к нам у костра и смотрит на звёздное небо.
 * Всё в одном масштабе MENU_SCALE (×2): 1 пиксель арта = 2 пикселя 640×400. Координаты слоёв — от левого верхнего угла
 * полотна BLEED (сцена до краёв телефона).
 */
export const MENU_SCALE = 2;
const S = MENU_SCALE;
export const TW = Math.ceil((BLEED.right - BLEED.left) / S);
export const TH = Math.ceil((BLEED.bottom - BLEED.top) / S);
/** Экранные координаты → пиксели арта. */
export const ax = (x: number): number => Math.round((x - BLEED.left) / S);
export const ay = (y: number): number => Math.round((y - BLEED.top) / S);

/** Точки сцены (640×400): костёр, герой, луна, линия поляны. */
export const MENU = { fireX: 492, ground: 356, heroX: 372, heroY: 360, moonX: 528, moonY: 78, horizon: 286, lampX: 302, lampY: 362 } as const;

const NIGHT = [0x070a20, 0x0c1233, 0x141b46, 0x1f2757, 0x2f3566, 0x44426f, 0x5c4f74];

/** Небо: ступени ночи с дизерингом, Млечный Путь наискось, неподвижные звёзды, луна. */
export function paintSky(p: Pix, moon = true, horizon: number = MENU.horizon): void {
  const r = rng(moon ? 4107 : 77);
  const bottom = ay(horizon) + 6;
  const mx = ax(MENU.moonX) - (moon ? 0 : 9999), my = ay(MENU.moonY);
  // мягкий шум для Млечного Пути
  const N = 40;
  const grid = Array.from({ length: N * N }, () => r());
  const noise = (x: number, y: number): number => {
    const X = ((x % N) + N) % N, Y = ((y % N) + N) % N;
    const x0 = Math.floor(X), y0 = Math.floor(Y), fx = X - x0, fy = Y - y0;
    const g = (a: number, b: number) => grid[(b % N) * N + (a % N)];
    const s = (t: number) => t * t * (3 - 2 * t);
    const top = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * s(fx);
    const bot = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * s(fx);
    return top + (bot - top) * s(fy);
  };
  for (let y = 0; y < bottom; y++) for (let x = 0; x < TW; x++) {
    const thr = Pix.bayer(x, y);
    // ступени неба: к горизонту светлее; вокруг луны — ещё на ступень
    const md = Math.hypot(x - mx, y - my);
    let lv = (y / bottom) ** 1.35 * (NIGHT.length - 1) + Math.max(0, 1 - md / 95) * 1.5;
    // Млечный Путь: полоса из левого верха к правому низу
    const band = moon ? (y - 18) - (x - ax(60)) * 0.42 : ((x - ax(330)) - (bottom - y) * 0.75) * 0.8;
    const w = Math.exp(-((band / 30) ** 2)) * (moon ? 1 - y / bottom : 1.15 - (y / bottom) * 0.5);
    const n = noise(x / 13, y / 9) * 0.65 + noise(x / 5 + 7, y / 4) * 0.35;
    const milk = w * Math.max(0, n - 0.28) * 3.4;
    lv = Math.min(NIGHT.length - 1.01, lv);
    const k = Math.floor(lv);
    let c = lv - k > thr ? NIGHT[k + 1] : NIGHT[k];
    const m = Math.floor(milk + thr * 0.9);
    if (m > 0) c = lerpColor(c, n > 0.62 ? 0xa8a0e0 : 0x6a78c8, Math.min(0.42, m * 0.17));
    p.px(x, y, c);
  }
  // звёзды: мелкие по всему небу, гуще в полосе; у горизонта реже
  for (let i = 0; i < (moon ? 1500 : 2600); i++) {
    const x = Math.floor(r() * TW), y = Math.floor(r() ** 1.3 * (bottom - 16));
    const band = Math.abs(moon ? (y - 18) - (x - ax(60)) * 0.42 : ((x - ax(330)) - (bottom - y) * 0.75) * 0.8);
    if (r() > (band < 30 ? 1 : 0.42) || Math.hypot(x - mx, y - my) < 24) continue;
    const b = r();
    p.px(x, y, b > 0.9 ? 0xffffff : b > 0.8 ? 0xffe6c0 : b > 0.6 ? 0xc8d4ff : 0x7c88c0, b > 0.6 ? 1 : 0.75);
    if (b > 0.985) { p.px(x - 1, y, 0x8c98d8); p.px(x + 1, y, 0x8c98d8); p.px(x, y - 1, 0x8c98d8); p.px(x, y + 1, 0x8c98d8); }
  }
  if (!moon) return;
  // луна: диск с тенью слева снизу, моря и кратеры
  const R = 15;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
    const d = Math.hypot(x + 0.5, y + 0.5);
    if (d > R) continue;
    const sh = (x * 0.55 - y * 0.5) / R + Pix.bayer(x + 40, y + 40) * 0.22;
    p.px(mx + x, my + y, sh > 0.42 ? 0xfffbe6 : sh > -0.05 ? 0xf6ecc4 : sh > -0.45 ? 0xe0d2a6 : 0xb8a88c);
  }
  for (const [cx, cy, cr] of [[-5, -4, 4], [3, 3, 3], [-2, 7, 2], [7, -6, 2], [-9, 3, 2], [1, -9, 1]] as const) {
    for (let y = -cr; y <= cr; y++) for (let x = -cr; x <= cr; x++) if (Math.hypot(x, y) <= cr) p.px(mx + cx + x, my + cy + y, 0xa8987c, 0.34);
    p.px(mx + cx + cr, my + cy + cr, 0xfffbe6, 0.6);
  }
}

/** Ель-силуэт с рваными лапами: x — ствол, base — низ, h — высота. rim — кромка лунного света справа. */
export function pine(p: Pix, x: number, base: number, h: number, body: number, rim: number, r: () => number): void {
  const half = h * 0.24;
  for (let y = 0; y < h; y++) {
    const t = y / h;
    const step = (t * 7) % 1; // ярусы лап
    const w = Math.max(0, half * (t * 0.8 + 0.06) * (0.55 + 0.6 * step) + (r() - 0.5) * 1.6);
    for (let i = -Math.round(w); i <= Math.round(w); i++) p.px(x + i, base - h + y, body);
    if (step > 0.45 && w > 1) p.px(x + Math.round(w), base - h + y, rim, 0.7);
  }
  p.rect(x, base - h - 2, 1, 3, body);
}

/** Дальние горы, башня с одним огоньком и два ряда леса. */
function paintFar(p: Pix): void {
  const r = rng(911);
  const G = ay(MENU.horizon) + 8;
  const ridge = (x: number): number => 34 + 13 * Math.sin(x * 0.021 + 1.2) + 8 * Math.sin(x * 0.053) + 4 * Math.sin(x * 0.131 + 2) + 2 * Math.sin(x * 0.37);
  for (let x = 0; x < TW; x++) {
    const h = ridge(x), top = Math.round(G - h - 12);
    const lit = ridge(x - 2) < h; // склон к луне
    for (let y = top; y < G; y++) {
      const d = y - top;
      const snow = h > 44 && d < (h - 42) * 0.55 + (Pix.bayer(x, y) * 3);
      let c = lerpColor(0x232a52, 0x4a4a74, Math.min(1, d / 46 + (Pix.bayer(x, y) - 0.5) * 0.2));
      if (snow) c = lit ? 0xb4bfe6 : 0x7480b4;
      else if (lit && d < 3) c = 0x4c5688;
      p.px(x, y, c);
    }
  }
  // башня на перевале: чёрный силуэт и живое окно
  const tx = ax(250), tb = Math.round(G - ridge(tx) - 9);
  p.rect(tx - 4, tb - 15, 8, 18, 0x151a38);
  p.rect(tx + 3, tb - 15, 1, 18, 0x39427a);
  p.rect(tx - 5, tb - 17, 10, 2, 0x151a38);
  for (const k of [-5, -2, 1, 4]) p.rect(tx + k, tb - 19, 1, 2, 0x151a38);
  p.rect(tx - 9, tb - 6, 5, 9, 0x151a38);
  p.px(tx, tb - 9, 0xffc860); p.px(tx, tb - 8, 0xf08a30);
  // туман в долине
  for (let y = G - 26; y < G; y++) for (let x = 0; x < TW; x++) {
    const a = ((y - (G - 26)) / 26) * 0.55 + 0.12 * Math.sin(x * 0.05 + y * 0.3);
    if (a > Pix.bayer(x, y)) p.px(x, y, 0x5a5c8a, 0.45);
  }
  for (let x = -4; x < TW; x += 4 + r() * 5) pine(p, Math.round(x), G + 4, 20 + r() * 16, 0x1a2145, 0x3a4678, r);
}

function paintNear(p: Pix): void {
  const r = rng(57);
  const G = ay(MENU.horizon) + 22;
  const open = ax(MENU.fireX) - 38; // просвет поляны над героем и костром
  for (let i = 0; i < 74; i++) {
    const x = Math.round(r() * TW);
    const gap = Math.min(1, Math.abs(x - open) / 95);
    pine(p, x, G + 2 + r() * 5, 26 + gap * 48 * (0.55 + r() * 0.6), r() < 0.5 ? 0x0c1128 : 0x10162f, 0x26305a, r);
  }
  p.rect(0, G, TW, 12, 0x0a0e20);
}

/** Поляна: тёмная трава, тёплый круг света у костра, камни, цветы, корни. */
function paintGround(p: Pix): void {
  const r = rng(2214);
  const y0 = ay(MENU.horizon) + 20;
  const fx = ax(MENU.fireX), fy = ay(MENU.ground) - 5;
  const edge = (x: number): number => y0 + Math.round(2.5 * Math.sin(x * 0.04) + 1.5 * Math.sin(x * 0.13));
  const warm = [0x0d1420, 0x172019, 0x2a2a1a, 0x46371d, 0x6a4a22, 0x8c5e28];
  const light = (x: number, y: number): number => Math.max(0, 1 - Math.hypot((x - fx) / 118, (y - fy) / 44));
  for (let x = 0; x < TW; x++) for (let y = edge(x); y < TH; y++) {
    const lv = light(x, y) ** 1.25 * (warm.length - 0.6);
    const k = Math.min(warm.length - 1, Math.floor(lv + (Pix.bayer(x, y) - 0.5) * 0.9 + 0.5));
    let c = warm[Math.max(0, k)];
    if (y > ay(372)) c = lerpColor(c, 0x05070e, Math.min(0.7, (y - ay(372)) / 40));
    p.px(x, y, c);
  }
  // пучки травы: к огню — с тёплой кромкой
  for (let i = 0; i < 900; i++) {
    const x = Math.floor(r() * TW), y = edge(x) + Math.floor(r() ** 0.8 * (TH - edge(x)));
    const l = light(x, y);
    if (Math.hypot((x - fx) / 26, (y - fy) / 8) < 1) continue;
    const c = lerpColor(lerpColor(0x131b2c, 0x24301c, Math.min(1, l * 3)), 0xc08a3a, l * 0.7);
    const h = 2 + Math.floor(r() * 3);
    for (let k = 0; k < h; k++) p.px(x + (k > 1 ? (r() < 0.5 ? 1 : 0) : 0), y - k, c);
    p.px(x + 2, y, c); p.px(x + 2, y - 1, c);
  }
  // камни
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(r() * TW), y = edge(x) + 8 + Math.floor(r() * 44), w = 3 + Math.floor(r() * 5);
    if (Math.abs(x - fx) < 34 || Math.abs(x - ax(MENU.heroX)) < 34) continue;
    const l = light(x, y);
    const side = x < fx ? 1 : -1;
    for (let yy = 0; yy < Math.ceil(w * 0.6); yy++) for (let xx = -w; xx <= w; xx++) {
      if ((xx / w) ** 2 + (yy / (w * 0.6)) ** 2 > 1) continue;
      p.px(x + xx, y - yy, lerpColor(0x1c2238, 0xd08a48, xx * side > w * 0.2 ? l * 0.75 : l * 0.25));
    }
  }
}

/** Передний план: стволы и ветви по краям рамкой, папоротник у нижней кромки. */
function paintFront(p: Pix): void {
  const r = rng(31);
  const C = 0x04060e, R = 0x1a1a2a;
  const trunk = (x: number, w: number, lean: number): void => {
    for (let y = 0; y < TH; y++) {
      const t = y / TH;
      const c = x + lean * (1 - t), ww = w * (0.75 + 0.5 * t ** 3);
      for (let i = -Math.round(ww); i <= Math.round(ww); i++) p.px(c + i, y, i > ww - 2 && r() < 0.5 ? R : C);
    }
  };
  const branch = (x: number, y: number, dir: number, len: number): void => {
    let bx = x, by = y;
    for (let i = 0; i < len; i++) {
      bx += dir; by += 0.18 + Math.sin(i * 0.2) * 0.35;
      const th = Math.max(1, Math.round(3 * (1 - i / len)));
      p.rect(Math.round(bx), Math.round(by), 1, th, C);
      if (i > 5 && r() < 0.75) { // хвоя свисает
        const h = 3 + Math.floor(r() * 7 * (1 - (i / len) * 0.4));
        for (let k = 0; k < h; k++) p.px(bx - dir * Math.floor(k / 3), by + th + k, C);
      }
    }
  };
  trunk(ax(686), 11, 8);
  branch(ax(690), ay(24), -1, 44); branch(ax(690), ay(70), -1, 26); branch(ax(692), ay(6), -1, 62);
  trunk(ax(-34), 12, -6);
  trunk(ax(-190), 16, 8); trunk(ax(850), 15, -9);
  branch(ax(-26), ay(8), 1, 40); branch(ax(-180), ay(36), 1, 50); branch(ax(835), ay(20), -1, 48); branch(ax(700), ay(30), 1, 40);
  // папоротник
  for (let i = 0; i < 60; i++) {
    const x = Math.floor(r() * TW), len = 8 + r() * 12, dir = r() < 0.5 ? -1 : 1, y = ay(408) + r() * 5;
    for (let k = 0; k < len; k++) {
      const cx = x + dir * k * 0.75, cy = y - Math.sin((k / len) * 2.2) * len * 0.62;
      p.px(cx, cy, C);
      if (k % 2 === 0) for (let j = 1; j < 4 * (1 - k / len) + 1; j++) { p.px(cx - dir * j * 0.3, cy + j, C); p.px(cx + dir * j * 0.5, cy - j, C); }
    }
  }
  p.rect(0, ay(410), TW, TH, C);
}

/**
 * Герой вполоборота со спины, сидит на бревне лицом к огню (вправо): ближняя нога согнута, рука на колене, капюшон запрокинут
 * к небу. 64×70. breath 0/1 — вдох: плечи и капюшон на пиксель выше.
 */
function heroCamp(breath: number): Raster {
  const r = new Raster(66, 72);
  const cloak = ramp(0x2a4e62, 0x8ad0d0, 0x140a2a);
  const mantle = ramp(0x3a6c78, 0xa8e0d0, 0x140a2a);
  const scarf = ramp(0x2c3e9c, 0x90a8f0, 0x0c0828);
  const leather = ramp(0x6a4426);
  const cloth = ramp(0x54445c, 0xffc890, 0x140a2a);
  const skin = ramp(0xe0a878);
  const wood = ramp(0x5e4028, 0xffb060, 0x140a18);
  const up = -breath;

  // бревно
  r.poly([[3, 56], [48, 56], [48, 68], [3, 68]], wood, { round: 0.2 });
  for (let x = 3; x < 48; x++) { if ((x * 7) % 11 < 6) r.paint(x, 60, wood[0]); if ((x * 5) % 13 < 7) r.paint(x + 1, 64, wood[0]); }
  r.ellipse(48, 62, 3.4, 6, ramp(0xa87a48)); r.ellipse(48, 62, 1.9, 3.6, wood[1]); r.set(48, 62, 0xd8a868);
  // дальняя нога вытянута к огню
  r.poly([[34, 53], [46, 57], [57, 64], [55, 68], [42, 63], [32, 58]], cloth, { round: 0.7, bias: -0.12 });
  r.poly([[54, 62], [59, 58], [63, 60], [62, 68], [53, 69]], leather, { round: 0.7 });
  // ближняя нога согнута: бедро вверх к колену, голень вниз
  r.poly([[25, 52], [42, 42], [47, 45], [45, 50], [30, 60], [23, 59]], cloth, { round: 0.8 });
  r.poly([[42, 43], [48, 45], [48, 58], [47, 66], [40, 66], [41, 54]], cloth, { round: 0.75, bias: -0.04 });
  r.poly([[39, 60], [48, 60], [49, 66], [54, 68], [54, 70], [38, 70]], leather, { round: 0.7 });
  for (let x = 40; x < 48; x++) r.paint(x, 60, leather[4]);
  // плащ: от плеч через бревно до земли
  r.poly([[13, 27 + up], [32, 27 + up], [34, 40], [32, 56], [27, 62], [26, 70], [3, 70], [5, 56], [9, 40]], cloak, { round: 0.95 });
  for (const [fx, sp] of [[13, -0.16], [18, -0.04], [24, 0.03]] as const) {
    for (let y = 36; y < 70; y++) { const x = Math.round(fx + (y - 36) * sp); r.paint(x, y, cloak[0]); r.paint(x - 1, y, cloak[y % 5 === 0 ? 2 : 3]); }
  }
  for (let x = 4; x < 27; x++) r.paint(x, 69, x % 3 === 0 ? 0xd8a830 : cloak[0]);
  // рука на согнутом колене
  r.poly([[27, 29 + up], [33, 31 + up], [40, 40], [45, 42], [43, 47], [35, 45], [27, 38]], mantle, { round: 0.75, bias: 0.02 });
  r.ellipse(46, 43.5, 2.6, 2.4, skin); r.set(48, 45, skin[1]); r.set(47, 45, skin[2]);
  r.rect(41, 41, 2, 5, leather[1]);
  // ремень сумки
  for (let t = 0; t <= 1; t += 0.03) { const x = Math.round(29 - t * 19), y = Math.round(33 + t * 19); r.paint(x, y, leather[2]); r.paint(x, y + 1, leather[0]); r.paint(x, y - 1, leather[3]); }
  // пелерина
  r.poly([[13, 21 + up], [30, 20 + up], [36, 28 + up], [36, 33 + up], [28, 36 + up], [18, 36 + up], [8, 33 + up], [8, 28 + up]], mantle, { round: 0.95 });
  for (let x = 8; x <= 36; x++) {
    let y = 38;
    while (y > 20 && r.get(x, y) !== mantle[0] && r.get(x, y) !== mantle[1] && r.get(x, y) !== mantle[2] && r.get(x, y) !== mantle[3]) y--;
    if (y > 27) { r.paint(x, y, mantle[0]); if (x % 3 === 0) r.paint(x, y - 1, mantle[1]); }
  }
  // лицо в капюшоне: щека, нос и подбородок вполоборота, взгляд вверх-вправо
  r.poly([[24, 6 + up], [32, 6 + up], [34, 9 + up], [34.5, 12 + up], [32, 17 + up], [24, 18 + up]], skin, { round: 0.6, bias: 0.05 });
  r.set(35, 10 + up, skin[2]); r.set(35, 11 + up, skin[1]);
  r.set(31, 9 + up, 0x1a1010); r.set(32, 8 + up, 0x4a2a18); r.set(31, 8 + up, 0x4a2a18); r.set(32, 14 + up, 0x8a4a38); r.set(33, 14 + up, 0x8a4a38);
  r.poly([[25, 4 + up], [32, 5 + up], [30, 8 + up], [27, 13 + up], [25, 13 + up]], ramp(0x6a3a1a), { round: 0.6 });
  // шарф
  r.poly([[12, 18 + up], [31, 17 + up], [33, 21 + up], [30, 24 + up], [12, 24 + up]], scarf, { round: 0.9 });
  for (let x = 13; x <= 31; x += 3) r.paint(x, 21 + up, scarf[1]);
  // капюшон: запрокинут назад, острый конец — влево-вниз
  r.poly([[27, 1 + up], [30, 4 + up], [27.5, 8 + up], [27, 13 + up], [28, 18 + up], [20, 20.5 + up], [12, 19 + up], [9, 15 + up], [4.5, 14 + up], [8.5, 9 + up], [13, 3.5 + up], [20, 0.5 + up]], cloak, { round: 1, bias: 0.07 });
  for (let k = 0; k <= 12; k++) r.paint(Math.round(7 + k * 1.5), Math.round(13 + up - Math.sin(k / 5) * 5), cloak[1]);
  for (let y = 3; y <= 17; y++) r.paint(27 + (y < 6 ? 1 : 0), y + up, cloak[0]);
  // хвост шарфа по спине
  r.poly([[13, 21 + up], [17, 21 + up], [16, 29 + up], [17, 38 + up], [14, 41 + up], [12.5, 38 + up], [12, 29 + up]], scarf, { round: 0.8, bias: 0.05 });
  for (let y = 25; y <= 37; y += 4) r.paint(14, y + up, scarf[1]);
  r.set(13, 42 + up, scarf[1]); r.set(15, 42 + up, scarf[1]);
  // ночь: холодная тень на всём, что не видит огня (слева и на спине)
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    if (!r.has(x, y)) continue;
    const c = r.get(x, y), k = 0.3 + 0.24 * Math.max(0, 1 - x / 34);
    r.set(x, y, lerpColor(c, 0x141a3c, k));
  }
  // тёплый свет костра справа
  rimRight(r, 0, 26, 0xffb060, 0.62, 10);
  rimRight(r, 27, 70, 0xff9a40, 0.6, 14);
  return r.outlined();
}

/** Фонарь возрождения рядом с героем: 13×20, горит или тлеет. */
function lampRaster(lit: boolean): Raster {
  const r = new Raster(13, 20);
  const gold = ramp(lit ? 0xd8a830 : 0x8a7040);
  const glass = lit ? [0xe87a20, 0xffb840, 0xffe890, 0xffffff] : [0x1a1424, 0x2a2030, 0x6a2a18, 0xe0602a];
  for (const [x, y] of [[4, 2], [5, 1], [6, 0], [7, 1], [8, 2], [4, 3], [8, 3]]) r.set(x, y, gold[1]);
  r.poly([[4, 4], [9, 4], [11, 7], [2, 7]], gold, { round: 0.8 });
  r.rect(1, 7, 11, 1, gold[3]);
  for (let y = 8; y < 16; y++) for (let x = 2; x < 11; x++) {
    const d = Math.hypot((x - 6) / 3.6, (y - 12.5) / 4);
    r.set(x, y, lit ? (d < 0.35 ? glass[3] : d < 0.7 ? glass[2] : d < 1.05 ? glass[1] : glass[0]) : (y > 13 && Math.abs(x - 6) < 2 ? (y > 14 ? glass[3] : glass[2]) : glass[x < 5 ? 1 : 0]));
  }
  for (let y = 8; y < 16; y++) { r.set(2, y, gold[2]); r.set(6, y, r.get(6, y)); r.set(10, y, gold[0]); }
  r.rect(1, 16, 11, 1, gold[3]); r.rect(1, 17, 11, 1, gold[1]); r.rect(2, 18, 9, 1, gold[0]);
  return r.outlined();
}

export function rasterTexture(scene: Phaser.Scene, key: string, r: Raster): void {
  const tex = scene.textures.createCanvas(key, r.w, r.h)!;
  r.drawTo(tex.getContext());
  tex.refresh();
}

export function registerMenuArt(scene: Phaser.Scene): void {
  if (scene.textures.exists('menu-sky')) return;
  canvasTexture(scene, 'menu-sky', TW, TH, paintSky);
  canvasTexture(scene, 'menu-far', TW, TH, paintFar);
  canvasTexture(scene, 'menu-near', TW, TH, paintNear);
  canvasTexture(scene, 'menu-ground', TW, TH, paintGround);
  canvasTexture(scene, 'menu-front', TW, TH, paintFront);
  rasterTexture(scene, 'menu-hero-0', heroCamp(0));
  rasterTexture(scene, 'menu-hero-1', heroCamp(1));
  rasterTexture(scene, 'menu-lamp', lampRaster(true));
  rasterTexture(scene, 'menu-lamp-off', lampRaster(false));
  canvasTexture(scene, 'menu-star', 5, 5, (p) => {
    p.rect(2, 0, 1, 5, 0x9aa8f0, 0.55); p.rect(0, 2, 5, 1, 0x9aa8f0, 0.55); p.rect(1, 2, 3, 1, 0xdfe6ff); p.rect(2, 1, 1, 3, 0xdfe6ff); p.px(2, 2, 0xffffff);
  });
  // падающая звезда: голова справа снизу, хвост тает
  canvasTexture(scene, 'menu-meteor', 26, 13, (p) => {
    for (let i = 0; i < 25; i++) p.px(i, Math.round(i * 0.46), i > 22 ? 0xffffff : 0xbcc8ff, (i / 25) ** 1.6);
  });
  // узкое облако, подсвеченное луной
  canvasTexture(scene, 'menu-cloud', 150, 18, (p) => {
    const r = rng(8);
    for (let i = 0; i < 26; i++) {
      const x = 12 + r() * 126, w = 8 + r() * 26, y = 6 + r() * 8;
      for (let k = -w; k <= w; k++) { const h = Math.sqrt(1 - (k / w) ** 2) * 2.6; for (let yy = -h; yy <= h; yy++) p.px(x + k, y + yy, yy < -h * 0.4 ? 0x5a649c : 0x2c3566); }
    }
  });
  // глаза в чаще
  canvasTexture(scene, 'menu-eyes', 9, 3, (p) => { for (const x of [0, 6]) { p.rect(x, 0, 3, 2, 0xc8621c); p.px(x + 1, 0, 0xffe070); p.px(x + 1, 1, 0xffb030); } });
}

/** Полотно слоя на сцене (левый верх — угол BLEED). */
export function menuLayer(scene: Phaser.Scene, key: string, depth: number): Phaser.GameObjects.Image {
  return scene.add.image(BLEED.left, BLEED.top, key).setOrigin(0).setScale(S).setDepth(depth);
}

/** Рваный край коры для перехода к кругу (правая сторона ствола). */
export function registerTrunk(scene: Phaser.Scene): void {
  if (scene.textures.exists('menu-bark')) return;
  canvasTexture(scene, 'menu-bark', 16, TH, (p) => {
    const r = rng(6);
    for (let y = 0; y < TH; y++) {
      const w = 8 + Math.sin(y * 0.06) * 3 + Math.sin(y * 0.4) * 1.4 + r() * 1.6;
      for (let x = 0; x < w; x++) p.px(x, y, x > w - 2 && r() < 0.6 ? 0x1e2036 : 0x04060e);
    }
  });
}
