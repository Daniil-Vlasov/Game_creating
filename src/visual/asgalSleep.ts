import { rng } from './pixelArt';

/**
 * Враги Асгала не гибнут, а засыпают (владелец, 2026-12-25), каждый по-своему: Долгий оседает и обрастает цветами,
 * рогач ложится, рысь сворачивается, дух озера уходит в воду, у Плясуньи закрываются лепестки.
 * Картинка перекладывается строками: для любого k (0 - бодр, 1 - спит) кадр один и тот же. Без Phaser.
 */
export const SLEEP_PAD = { x: 34, top: 6, bottom: 10 } as const;

interface Sleep {
  /** Сколько высоты остается у строки u (0 - макушка, 1 - ноги) и во сколько раз она шире, когда спит. */
  tall(u: number): number;
  wide(u: number): number;
  /** Глаза: середины и половины сторон; цвет века и ресниц. */
  eyes: readonly (readonly [number, number, number, number])[];
  lid: string;
  lash: string;
  /** Уходит в воду: доля роста под водой. */
  sink?: number;
  /** Все, что дальше от середины, - поднятые руки: опускаются отдельно. */
  arms?: number;
  extra?(g: CanvasRenderingContext2D, k: number, at: (x: number, y: number) => [number, number], w: number, ground: number, time: number): void;
}
const io = (k: number): number => k * k * (3 - 2 * k);
const seg = (k: number, a: number, b: number): number => Math.max(0, Math.min(1, (k - a) / (b - a)));

/** Цветок в пять пикселей. */
const bloom = (g: CanvasRenderingContext2D, x: number, y: number, c: string, s = 1): void => { g.fillStyle = c; g.fillRect(x - 2 * s, y - s, 4 * s, 2 * s); g.fillRect(x - s, y - 2 * s, 2 * s, 4 * s); g.fillStyle = '#fff2b8'; g.fillRect(x - s / 2, y - s / 2, s, s); };
const LILAC = ['#dcc6f6', '#f4d2ee', '#b698e0', '#f8eeff'], LEAF = ['#24868a', '#46b4a8', '#349a7c'];

const S: Record<string, Sleep> = {
  warden: {
    tall: (u) => (u > 0.45 ? 0.5 : 1), wide: (u) => 1 + Math.max(0, u - 0.45) * 0.34,
    eyes: [[65, 47, 5, 3], [76, 47, 5, 3]], lid: '#d8cce8', lash: '#3c2c56',
    extra(g, k, at) {
      // цветы и листья ползут по плащу снизу вверх
      const r = rng(5);
      for (let i = 0; i < 30; i++) { const x = 16 + r() * 104, y = 172 - r() * 84, on = seg(k, 0.35 + (172 - y) / 220, 0.6 + (172 - y) / 220); if (on <= 0) { r(); continue; } const [X, Y] = at(x, y), kind = r(); if (kind < 0.45) { g.fillStyle = LEAF[i % 3]; g.fillRect(X - 2, Y, 4, 2); } else bloom(g, X, Y, LILAC[i % 4], on > 0.6 ? 1 : 0.5); }
    },
  },
  stag: {
    tall: (u) => (u > 0.72 ? 0.18 : u > 0.5 ? 0.72 : 1), wide: (u) => (u > 0.45 ? 1 + Math.sin(((u - 0.45) / 0.55) * Math.PI * 0.5) * 0.5 : 1),
    eyes: [[85, 72, 5, 5], [103, 72, 5, 5]], lid: '#efe8f2', lash: '#4a3a62',
    extra(g, k, at, _w, ground, time) {
      // светлячки садятся на рога
      for (let i = 0; i < 9; i++) { const on = seg(k, 0.4 + i * 0.05, 0.7 + i * 0.03); if (on <= 0) continue; const [X, Y] = at(24 + i * 17, 22 + (i * 37) % 28), f = 0.55 + 0.45 * Math.sin(time * 0.002 + i * 1.7); g.globalAlpha = on * f; g.fillStyle = '#fff0b0'; g.fillRect(X, Y - (1 - on) * 26, 2, 2); g.globalAlpha = on * f * 0.3; g.fillRect(X - 1, Y - 1 - (1 - on) * 26, 4, 4); g.globalAlpha = 1; }
      tufts(g, k, 30, 158, ground, 9);
    },
  },
  lynx: {
    tall: (u) => (u > 0.62 ? 0.34 : u < 0.2 ? 0.62 : 0.86), wide: (u) => (u > 0.35 ? 1.14 : 1),
    eyes: [[68, 73, 8, 6], [98, 73, 8, 6]], lid: '#b59cd6', lash: '#3c2c66',
    extra(g, k, _at, _w, ground) { tufts(g, k, 34, 170, ground, 13); },
  },
  nymph: {
    tall: () => 1, wide: (u) => 1 + u * 0.1, sink: 0.52, arms: 47,
    eyes: [[83, 45, 5, 3], [95, 45, 5, 3]], lid: '#c4dcf2', lash: '#3a4a78',
    extra(g, k, _at, w, ground, time) {
      // круги по воде и кувшинки
      const a = seg(k, 0.1, 0.4), cx = SLEEP_PAD.x + w / 2;
      for (let q = 0; q < 3; q++) { const R = 46 + q * 20 + ((time * 0.006 + q * 7) % 20); g.globalAlpha = a * (0.55 - q * 0.14); g.fillStyle = '#dcfae6'; for (let d = 0; d < 6.283; d += 1.4 / R) if (Math.sin(d) > -0.35) g.fillRect(Math.round(cx + Math.cos(d) * R), Math.round(ground - 5 + Math.sin(d) * R * 0.13), 1, 1); }
      g.globalAlpha = 1;
      for (const [x, y, s] of [[-66, 1, 1], [-44, 5, 0], [58, 4, 1], [76, 0, 0]] as const) { const on = seg(k, 0.55, 0.85) * 8; if (on < 1) continue; g.fillStyle = '#349a7c'; g.fillRect(cx + x - on, ground - 4 + y, on * 2, 2); g.fillStyle = '#62c494'; g.fillRect(cx + x - on + 1, ground - 5 + y, on * 2 - 3, 1); if (s && on > 6) bloom(g, cx + x, ground - 7 + y, '#f8eeff', 1); }
    },
  },
  dancer: {
    tall: (u) => (u < 0.45 ? 0.9 : u < 0.58 ? 0.35 : 0.72), wide: (u) => (u < 0.42 ? 0.66 : u < 0.58 ? 0.5 : 0.9),
    eyes: [], lid: '', lash: '',
    extra(g, k, at, w, ground, time) {
      // цветок-голова закрывается в бутон: лепестки сходятся к середине с двух сторон
      const shut = seg(k, 0.1, 0.75), [hx, hy] = at(91, 42);
      if (shut > 0) for (let j = -25; j <= 19; j++) {
        const half = 17 * Math.sqrt(Math.max(0, 1 - ((j + 1) / 25) ** 2)) * (j < -8 ? 1 - (-8 - j) / 30 : 1), open = half * (1 - shut);
        for (let i = -Math.round(half); i <= half; i++) {
          if (Math.abs(i) < open) continue;
          const q = i / Math.max(1, half), fold = Math.abs(Math.sin(q * 5.2 + j * 0.05)), edge = Math.abs(q) > 0.88;
          g.fillStyle = edge ? '#3c2c66' : fold > 0.93 ? '#5e4894' : q < -0.35 ? '#dcc6f6' : q < 0.25 ? '#b698e0' : '#8a6cc0';
          g.fillRect(hx + i, hy + j, 1, 1);
        }
      }
      // лепестки опадают и ложатся кругом
      const cx = SLEEP_PAD.x + w / 2, r = rng(11);
      for (let i = 0; i < 22; i++) { const x = (r() - 0.5) * 150, h = 60 + r() * 90, on = seg(k, 0.15 + r() * 0.4, 0.55 + r() * 0.4); if (on <= 0) continue; g.fillStyle = LILAC[i % 4]; g.fillRect(cx + x * (0.5 + on * 0.5) + Math.sin(on * 7 + i) * 6 * (1 - on), ground - 2 - h * (1 - on) + (i % 4), 4, 2); }
      tufts(g, k, 54, 134, ground, 17);
      g.globalAlpha = seg(k, 0.8, 1) * (0.5 + 0.3 * Math.sin(time * 0.002)); g.fillStyle = '#ffe6a0'; g.fillRect(cx - 1, ground - 92, 2, 2); g.globalAlpha = 1;
    },
  },
};
/** Трава и цветы поднимаются вокруг спящего. */
function tufts(g: CanvasRenderingContext2D, k: number, x0: number, x1: number, ground: number, seed: number): void {
  const r = rng(seed), on = seg(k, 0.5, 1);
  for (let i = 0; i < 34; i++) { const x = SLEEP_PAD.x + x0 + r() * (x1 - x0), h = (5 + r() * 10) * on, dy = r() * 7, f = r(); if (h < 1) continue; g.fillStyle = LEAF[i % 3]; g.fillRect(Math.round(x), Math.round(ground + dy - h), 1, Math.round(h)); if (f > 0.7) bloom(g, Math.round(x), Math.round(ground + dy - h), LILAC[i % 4], 1); }
}
export const SLEEPERS = Object.keys(S);

/** Кадр: k - насколько уснул, time - часы для дыхания. Холст w + 2·SLEEP_PAD.x на h + top + bottom. */
export function drawSleep(g: CanvasRenderingContext2D, id: string, img: CanvasImageSource, w: number, h: number, k: number, time: number): void {
  const s = S[id] ?? S.lynx, e = io(k), ground = SLEEP_PAD.top + h, cx = SLEEP_PAD.x + w / 2, breath = 1 + Math.sin(time * 0.0017) * 0.014 * k;
  g.clearRect(0, 0, w + SLEEP_PAD.x * 2, h + SLEEP_PAD.top + SLEEP_PAD.bottom);
  g.imageSmoothingEnabled = false;
  const dy = (s.sink ?? 0) * h * e, tops: number[] = [], wides: number[] = [];
  let y = ground + dy;
  for (let sy = h - 1; sy >= 0; sy--) { const u = sy / h; y -= (1 + (s.tall(u) - 1) * e) * breath; tops[sy] = y; }
  // ширина строк сглажена: без ступеней между частями тела
  for (let sy = 0; sy < h; sy++) { let a = 0; for (let j = -9; j <= 9; j++) a += s.wide(Math.max(0, Math.min(1, (sy + j) / h))); wides[sy] = 1 + (a / 19 - 1) * e; }
  const at = (x: number, sy: number): [number, number] => [Math.round(cx + (x - w / 2) * wides[Math.round(sy)]), Math.round(tops[Math.round(sy)])];
  let last = Infinity;
  for (let sy = h - 1; sy >= 0; sy--) {
    const Y = Math.floor(tops[sy]);
    if (Y >= ground || Y === last) continue;
    const H = Math.min(ground, last === Infinity ? Y + 1 : last) - Y, dw = Math.round((w * wides[sy]) / 2) * 2;
    const x0 = Math.round(cx - dw / 2), RH = Math.max(1, H);
    if (!s.arms) g.drawImage(img, 0, sy, w, 1, x0, Y, dw, RH);
    else {
      const a = Math.round(w / 2 - s.arms), low = Math.round(e * h * 0.42), z = dw / w, m = Math.round(a * z);
      g.drawImage(img, a, sy, w - a * 2, 1, x0 + m, Y, dw - m * 2, RH);
      if (Y + low < ground) for (const q of [0, 1]) g.drawImage(img, q ? w - a : 0, sy, a, 1, q ? x0 + dw - m : x0, Y + low, m, RH);
    }
    last = Y;
  }
  // веки
  const shut = seg(k, 0.12, 0.4);
  if (shut > 0) for (const [x, ey, a, b] of s.eyes) {
    const [X, Y0] = at(x, ey - b), Y1 = at(x, ey + b)[1], hh = Math.max(1, Math.round((Y1 - Y0) * shut));
    g.fillStyle = s.lid;
    for (let j = 0; j < hh; j++) { const q = (j / Math.max(1, Y1 - Y0)) * 2 - 1, half = Math.round(a * Math.sqrt(Math.max(0, 1 - q * q * 0.8))); g.fillRect(X - half, Y0 + j, half * 2, 1); }
    g.fillStyle = s.lash;
    for (let i = -a; i <= a; i++) g.fillRect(X + i, Y0 + hh - 1 - Math.round((Math.abs(i) / a) ** 2 * 1.6), 1, 1);
  }
  s.extra?.(g, k, at, w, ground, time);
}
