import { Fine, type Paint, type Stuff } from './fineKit';
import { leaves } from './asgalScenery';
import { lerpColor } from './palette';
import { Pix } from './pixelArt';
import { Raster, ramp } from './spriteKit';

/**
 * Дор (0.15.4, анкета владельца 2026-12-25). Первая фаза - два огромных глаза в листве белого дерева: следят за героем, щурятся перед ударом.
 * Вторая - человек без возраста: лицо молодое, глаза очень старые; белое траурное платье, в волосах увядшие цветы, короны нет.
 */
const P = (b: number, m: Stuff): Paint => ({ r: ramp(b, 0xfff4e6, 0x2a1e58), m });
const SKIN = P(0xe0d6e4, 'skin'), ROBE = P(0xe8e6f2, 'silk'), VEIL = P(0xc8c4e0, 'silk'), HAIR = P(0xb2aecb, 'silk'), ASH = P(0x9c94b8, 'silk'), DRY = P(0x9a7a8c, 'leaf'), DRY2 = P(0x86705e, 'leaf');
const both = (f: (s: number) => void): void => { f(-1); f(1); };
const rnd = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** Листва тех же тонов, что крона на фоне: глаза сидят в ней, а не поверх. */
const BOUGH = [0x123c50, 0x1a5c6c, 0x268488, 0x4cb8ac, 0x96e2cc, 0xe0fbe8];

/** Глаза в кроне. lid - насколько прикрыты веки: 0 открыты, 0.5 щурятся, 1 закрыты. */
function crown(lid: number): Raster {
  const r = new Raster(330, 128), cx = 165, cy = 60, put = (x: number, y: number, c: number): void => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < r.w && y < r.h) r.c[y * r.w + x] = c; };
  const pix = { px: put } as unknown as Pix, q = rnd(11), mix = (x: number, y: number, c: number, k: number): void => { x = Math.round(x); y = Math.round(y); const o = x >= 0 && y >= 0 && x < r.w && y < r.h ? r.c[y * r.w + x] : -1; if (o >= 0) put(x, y, lerpColor(o, c, Math.min(1, k))); };
  for (const [x, y, rx, ry, k] of [[-120, -30, 40, 24, 1], [120, -30, 40, 24, 2], [-88, -4, 52, 34, 3], [88, -4, 52, 34, 4], [0, -28, 80, 30, 5], [0, 6, 60, 34, 6], [-60, 30, 44, 24, 7], [60, 30, 44, 24, 8]] as const) leaves(pix, cx + x, cy + y, rx, ry, BOUGH, k * 17, 1.15);
  for (const s of [-1, 1]) {
    const x0 = cx + s * 54, y0 = cy + 6, W = 38, H = 19.5 * (1 - lid * 0.72), tilt = 0.2;
    // дупло тени в листве
    for (let j = -44; j <= 44; j++) for (let i = -W * 1.35; i <= W * 1.35; i++) { const e = (i / (W * 1.3)) ** 2 + ((j - i * s * tilt) / 36) ** 2; if (e < 1) mix(x0 + i, y0 + j, 0x0b2134, (1 - e) * 1.5 + (Pix.bayer(Math.round(i + 99), Math.round(j + 99)) - 0.5) * 0.12); }
    if (lid < 0.95) for (let j = -H - 14; j <= H + 14; j++) for (let i = -W; i <= W; i++) {
      const u = i / W, v = (j - i * s * tilt) / H, e = u * u + Math.abs(v) ** 1.5; if (e > 1) continue;
      const upper = v < 0, lid2 = -0.3 - 0.25 * (1 - u * u); // тяжелое веко срезает радужку сверху
      if (upper && v < lid2 - 0.12) { put(x0 + i, y0 + j, lerpColor(0x16495a, 0x0d2a3c, Math.min(1, -v))); continue; }
      const dx = i + 9, dy = j - 2, d = Math.hypot(dx, dy) / 17, a = Math.atan2(dy, dx);
      let c = lerpColor(0xd8d2e8, 0x8c86b8, Math.min(1, e * 0.95));
      if (d < 1) { const ray = 0.5 + 0.5 * Math.sin(a * 23 + Math.sin(a * 7) * 2.4); c = d > 0.9 ? 0x4a3420 : lerpColor(lerpColor(0xfff2bc, 0xe0a848, Math.min(1, d * 1.15)), 0x8a5a2c, ray * 0.55 * d); if (d < 0.3) c = 0x07060e; else if (d < 0.36) c = 0x5a3c1c; }
      if (v < lid2 + 0.28) c = lerpColor(c, 0x0d2438, 0.55 * (1 - Math.max(0, v - lid2) / 0.28));
      if (e > 0.86) c = lerpColor(c, 0x0b2134, 0.8);
      if (lid < 0.3 && Math.hypot(dx + 5, dy + 5) < 2.4) c = 0xffffff;
      put(x0 + i, y0 + j, c);
    }
    // край века светится, под глазом складки - он очень стар
    for (let i = -W; i <= W; i++) { const u = i / W, t = Math.sqrt(Math.max(0, 1 - u * u)), sl = i * s * tilt, up = y0 + sl - H * (0.42 + 0.25 * t) * (lid > 0.95 ? 0 : 1) * Math.min(1, t * 2); put(x0 + i, up, 0x8edcc8); put(x0 + i, up - 1, 0x2f8c8c); put(x0 + i, up - 2, 0x1c5c68);
      for (const f of [8, 14]) if (Math.abs(u) < 0.8 - f * 0.012) mix(x0 + i, y0 + sl + H * t ** 0.6 + f * (0.5 + t * 0.5), 0x3f9c98, 0.6); }
    // листья бахромой по краю века
    for (let k = 0; k <= 15; k++) { const u = k / 15 * 2 - 1, t = Math.sqrt(Math.max(0, 1 - u * u)); leaves(pix, x0 + u * W * 1.14, y0 + u * W * s * tilt - 22 - t * 9 + (lid > 0.4 ? 5 + lid * 6 * t : 0), 9, 6, BOUGH, 200 + k + (s > 0 ? 40 : 0), 2.2); }
  }
  // ветка между глазами и осыпавшиеся просветы по краю
  for (let k = 0; k < 5; k++) leaves(pix, cx + (q() - 0.5) * 12, 14 + k * 15, 11, 9, BOUGH, 300 + k, 2);
  return r;
}

/** Дор в человеческом облике. low - опустил руки. */
function king(low: boolean): Raster {
  const r = new Fine(46, 66, 3), c = 23, q = rnd(5);
  // волосы за спиной, до пояса
  both((s) => { for (let i = 0; i < 10; i++) r.tube([[c + s * 1.2, 4], [c + s * (4.4 + i * 0.28), 12], [c + s * (3.6 + i * 0.62), 24 + i * 0.8], [c + s * (3 + i * 0.7), 35 + i * 0.9]], 1, 0.28, HAIR, -0.16 - i * 0.012); });
  // верхнее платье: длинное, книзу расходится складками
  r.shape([[c - 6.4, 19.5], [c + 6.4, 19.5], [c + 7.4, 32], [c + 11, 50], [c + 16, 72], [c - 16, 72], [c - 11, 50], [c - 7.4, 32]], VEIL, { soft: 5, bias: -0.05 });
  for (let i = 0; i < 11; i++) { const u = i / 10 * 2 - 1; r.hair([[c + u * 5, 34], [c + u * 8.6, 50], [c + u * 14, 66]], VEIL.r[i % 2 ? 1 : 3], 1, 0.45, true); }
  // нижнее: светлая полоса посередине
  r.shape([[c - 3.4, 18], [c + 3.4, 18], [c + 3, 32], [c + 5, 50], [c + 7.4, 72], [c - 7.4, 72], [c - 5, 50], [c - 3, 32]], ROBE, { soft: 3.2, bias: 0.07 });
  for (let i = 0; i < 5; i++) { const u = i / 4 * 2 - 1; r.hair([[c + u * 2.2, 33], [c + u * 3.4, 50], [c + u * 5.4, 66]], ROBE.r[1], 1, 0.4, true); }
  // запах платья: правая пола поверх левой, пояс-лента
  r.shape([[c - 7.4, 20.4], [c - 1, 18.4], [c + 7.4, 20.4], [c + 6.8, 32], [c - 6.8, 32]], ROBE, { soft: 3, bias: 0 });
  r.shape([[c - 7, 20], [c - 3, 18.4], [c + 5.6, 32], [c - 6.6, 32]], ROBE, { soft: 1.6, bias: 0.07 }); r.hair([[c - 2.8, 18.8], [c + 1.4, 25], [c + 5.4, 31.6]], ASH.r[1], 1, 0.8);
  r.tube([[c - 6, 31.4], [c, 33], [c + 6, 31.4]], 0.7, 0.7, ASH); r.tube([[c + 1.4, 33], [c + 2.4, 42], [c + 1.8, 54]], 0.5, 0.35, ASH, -0.05); r.tube([[c + 0.4, 33], [c + 0.4, 41], [c - 0.6, 49]], 0.45, 0.3, ASH, 0.04);
  // рукава до колен: руки разведены ладонями вперед - или опущены
  both((s) => {
    const e = low ? [c + s * 9, 29] as const : [c + s * 11.6, 27.4] as const, h = low ? [c + s * 9.4, 40] as const : [c + s * 16.4, 34.6] as const;
    r.shape(low ? [[c + s * 4.6, 18.4], [c + s * 9.8, 20.4], [c + s * 11.6, 31], [c + s * 12.6, 47], [c + s * 7.4, 49], [c + s * 7, 38], [c + s * 6, 28]]
      : [[c + s * 4.6, 18.4], [c + s * 9.8, 20.2], [c + s * 14.4, 27.4], [c + s * 18.6, 34], [c + s * 17.6, 47], [c + s * 13.4, 50], [c + s * 11, 38], [c + s * 6.4, 28]], VEIL, { soft: 2.6, bias: s < 0 ? 0.08 : -0.04 });
    r.hair(low ? [[c + s * 9.8, 30], [c + s * 10.4, 38], [c + s * 10, 47]] : [[c + s * 12.6, 30], [c + s * 15, 38], [c + s * 15.4, 48]], VEIL.r[1], 1, 0.5, true);
    void e;
    const a = low ? 1.57 - s * 0.06 : 1.57 - s * 0.75, n = 5.2;
    for (let i = 0; i < 4; i++) { const b = a + (i - 1.5) * 0.17; r.tube([[h[0], h[1]], [h[0] + Math.cos(b) * n * 0.55, h[1] + Math.sin(b) * n * 0.55], [h[0] + Math.cos(b + 0.1) * n, h[1] + Math.sin(b + 0.1) * n]], 0.6, 0.24, SKIN); }
    r.tube([[h[0], h[1]], [h[0] - s * 1.6, h[1] + 2.4]], 0.55, 0.28, SKIN); r.blob(h[0], h[1], 1.2, 1.35, SKIN);
  });
  // шея и лицо: узкое, молодое, без морщин
  r.tube([[c, 20.4], [c, 13.4]], 1.9, 1.7, SKIN, -0.14); r.shape([[c - 2.4, 18.2], [c + 2.4, 18.2], [c + 0.2, 22.6]], SKIN, { bias: -0.06, soft: 1 }); r.hair([[c + 2.6, 18.2], [c + 1.6, 20.6], [c + 0.2, 23]], ASH.r[1], 1, 0.8);
  const x = c, y = 8.8, w = 8.4, h = 14.8;
  r.shape([[x - w * 0.6, y - h * 0.4], [x, y - h * 0.54], [x + w * 0.6, y - h * 0.4], [x + w * 0.55, y + h * 0.06], [x + w * 0.33, y + h * 0.36], [x, y + h * 0.53], [x - w * 0.33, y + h * 0.36], [x - w * 0.55, y + h * 0.06]], SKIN, { bias: 0.13, soft: w * 0.4 });
  both((s) => r.hair([[x + s * w * 0.44, y + h * 0.13], [x + s * w * 0.27, y + h * 0.27]], SKIN.r[1], 2, 0.3));
  r.hair([[x + 0.3, y - 1], [x + 0.7, y + 1.9], [x - 0.3, y + 2.6]], SKIN.r[1], 1, 0.7);
  r.hair([[x - 1.5, y + 4.4], [x, y + 4.3], [x + 1.5, y + 4.4]], 0x8a5a78, 1, 0.9); r.hair([[x - 0.8, y + 5], [x + 0.8, y + 5]], 0xd8a8bc, 1, 0.6);
  // глаза: светлые, выцветшие, под тяжелыми веками; тени под ними - вся старость здесь
  both((s) => {
    r.blob(x + s * 2.1, y + 0.55, 1.75, 1.15, P(0xb8a6c6, 'skin'), { bias: 0.02 });
    r.shape([[x + s * 0.7, y + 0.15], [x + s * 1.9, y - 0.5], [x + s * 3.5, y + 0.05], [x + s * 2.2, y + 0.75]], P(0xe6e0ee, 'skin'), { soft: 0.3 }); r.dot(x + s * 2.05, y + 0.1, 0.62, 0x6ab0ac); r.dot(x + s * 2.05, y + 0.12, 0.3, 0x141028);
    r.hair([[x + s * 0.6, y + 0.05], [x + s * 1.9, y - 0.65], [x + s * 3.7, y + 0.1]], 0x3a2a58, 2, 0.95); r.hair([[x + s * 0.9, y - 1.2], [x + s * 2.2, y - 1.6], [x + s * 3.6, y - 0.8]], SKIN.r[1], 1, 0.7);
    r.hair([[x + s * 0.9, y + 1.5], [x + s * 2.1, y + 1.95], [x + s * 3.3, y + 1.2]], 0x7a6298, 1, 0.7);
    r.hair([[x + s * 0.8, y - 2.5], [x + s * 2.2, y - 3.1], [x + s * 3.7, y - 2.2]], 0x9a92b0, 1.6, 0.9);
  });
  // уши чуть острее людских, пряди по бокам лица
  both((s) => { r.petal(x + s * 4, y + 0.6, s < 0 ? -2.45 : -0.7, 4.2, 1.9, SKIN, 0.04);
    for (let i = 0; i < 8; i++) r.tube([[c, 1.1 + i * 0.1], [c + s * (1.7 + i * 0.3), 1.4 + i * 0.32], [c + s * (3.5 + i * 0.13), 4.4 + i * 0.5], [c + s * (4.5 + i * 0.16), 12 + i * 1.2], [c + s * (4.2 + i * 0.4), 22 + i * 1.4]], 0.74, 0.24, HAIR, (s < 0 ? 0.08 : -0.05) - i * 0.025); });
  // увядшие цветы в волосах: повисшие, часть лепестков осыпалась
  for (const [fx, fy, z, a] of [[-4.6, 4.4, 2.6, 0.4], [-2.4, 1.8, 2.1, 1], [3.6, 3, 2.4, 0.1], [5, 6.8, 2, 0.8], [-5.4, 9, 1.8, 0.2]] as const) {
    for (let i = 0; i < 5; i++) { if (q() < 0.2) continue; const b = a + i * 1.25; r.petal(c + fx, fy, b + 0.4, z, z * 0.62, i % 2 ? DRY : DRY2, -0.05, 0.35); } r.dot(c + fx, fy, 0.45, 0x5a4438);
  }
  for (const [px, py] of [[-7.4, 24], [6.6, 27], [-3.6, 41]] as const) r.petal(c + px, py, q() * 6, 1.8, 1.1, DRY);
  return r;
}

export const DOR_ART: Record<string, () => Raster> = { 'dor-1': () => crown(0), 'dor-1s': () => crown(0.5), 'dor-1c': () => crown(1), 'dor-2': () => king(false), 'dor-2l': () => king(true) };
