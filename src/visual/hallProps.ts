import { type EnvPalette, lerpColor, shade } from './palette';
import { Pix } from './pixelArt';
import { BRONZE, cobweb, hash } from './depthScenery';

/**
 * Обстановка залов павшего королевства (v0.13.17): по ней видно, как гномы жили и как бежали.
 * Все предметы стоят на линии base, s - масштаб. Рисунки на стелах (mural) рассказывают историю по порядку залов.
 */
type Put = (a: number, b: number, w: number, h: number, c: number) => void;
/** Рисовать от точки: a - вправо, b - вверх от пола до верха прямоугольника. */
const from = (p: Pix, x: number, base: number, s: number, flip = false): Put => (a, b, w, h, c) => p.rect(Math.round(x + (flip ? -a - w : a) * s), Math.round(base - b * s), Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)), c);
const WOOD = 0x6a4a32, IRON = 0x5c5e6a, BONE = 0xc8bca4, GOLD = 0xd8a038;
const tone = (c: number, pal: EnvPalette, k = 0.3): number => lerpColor(c, pal.stoneDark, k);

/** Крепь: две стойки, перекладина, раскосы, фонарь под ней. */
export function timber(p: Pix, pal: EnvPalette, x: number, base: number, w: number, h: number, o: { broken?: boolean; lit?: boolean; s?: number; k?: number } = {}): void {
  const s = o.s ?? 1, c = tone(WOOD, pal, o.k ?? 0.25), R = from(p, x, base, s), half = w / 2;
  for (const d of [-1, 1]) {
    const top = o.broken && d > 0 ? h * 0.55 : h;
    R(d * half - 2.5, top, 5, top, c); R(d * half - 2.5, top, 1.4, top, shade(c, 0.28)); R(d * half + 1.4, top, 1.2, top, shade(c, -0.4));
    for (let y = 8; y < top; y += 13) R(d * half - 1, y, 2, 1, shade(c, -0.35));
    if (!(o.broken && d > 0)) for (let i = 0; i < 13; i++) R(d * (half - 2 - i) - 1.5, h - 16 + i, 3, 3, shade(c, d < 0 ? 0.05 : -0.2));
  }
  if (o.broken) for (let i = 0; i < w + 6; i++) R(-half - 3 + i, h + 4 - i * (h * 0.5 / w), 1.6, 5, i % 7 === 0 ? shade(c, -0.3) : c);
  else { R(-half - 6, h + 5, w + 12, 6, c); R(-half - 6, h + 5, w + 12, 1.4, shade(c, 0.32)); R(-half - 6, h, w + 12, 1, shade(c, -0.45)); for (const d of [-1, 1]) R(d * half - 2, h + 4, 4, 4, tone(IRON, pal)); }
  if (o.lit !== undefined) lamp(p, pal, x + 6 * s, base - (h - 4) * s, o.lit, s);
}
/** Рудничный фонарь на крюке; y - верх. */
export function lamp(p: Pix, pal: EnvPalette, x: number, y: number, lit: boolean, s = 1): void {
  const R = (a: number, b: number, w: number, h: number, c: number): void => p.rect(Math.round(x + a * s), Math.round(y + b * s), Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)), c), m = tone(IRON, pal, 0.4);
  R(0, 0, 1, 5, m); R(-3, 5, 7, 2, m); R(-2, 7, 5, 6, lit ? 0x6a4626 : 0x15151c); if (lit) { R(-2, 9, 2, 4, 0xa8743a); R(-1, 10, 1, 2, 0xe0a850); } R(-3, 13, 7, 2, m); cobweb(p, Math.round(x + 3 * s), Math.round(y + 5 * s), Math.max(4, Math.round(7 * s)), -1);
}
/** Брошенная кирка. */
export function pick(p: Pix, pal: EnvPalette, x: number, base: number, s = 1, flip = false): void {
  const R = from(p, x, base, s, flip), w = tone(WOOD, pal, 0.2), m = tone(0x8c90a0, pal, 0.2);
  for (let i = 0; i < 22; i++) R(i, 2 + i * 0.32, 2, 2, i % 6 === 0 ? shade(w, -0.3) : w);
  for (let i = -8; i <= 8; i++) R(22 + Math.abs(i) * -0.28, 8 + i, 3 - Math.abs(i) * 0.2, 1.4, i > 2 ? shade(m, 0.3) : m);
}
/** Кости искателя наживы: сидит у стены, череп свесился набок, каска съехала. lying - лежит ничком, рука вперед. */
export function bones(p: Pix, pal: EnvPalette, x: number, base: number, s = 1, o: { flip?: boolean; lying?: boolean } = {}): void {
  const R = from(p, x, base, s, o.flip), b = tone(BONE, pal, 0.12), d = shade(b, -0.35), m = tone(BRONZE, pal, 0.15), cl = tone(0x5a3a3e, pal, 0.35);
  if (o.lying) {
    R(0, 4, 13, 4, cl); R(0, 4, 13, 1, shade(cl, 0.2)); for (let i = 0; i < 4; i++) R(2 + i * 3, 5, 1, 3, b);
    R(-9, 2, 9, 1.6, b); R(-12, 2, 3, 2, d); R(13, 7, 7, 7, b); R(12, 9, 8, 4, m); R(12, 9, 8, 1, shade(m, 0.35)); R(16, 3, 2, 2, 0x0a0810);
    R(20, 2, 9, 1.5, b); for (const k of [0, 2]) R(29, 2.5 - k * 0.6, 3, 0.8, b);
    return;
  }
  R(-6, 12, 12, 12, cl); R(-6, 12, 2, 12, shade(cl, 0.2)); R(4, 12, 2, 12, shade(cl, -0.35));
  R(-4, 12, 8, 8, 0x140e14); for (let i = 0; i < 4; i++) R(-4, 11.4 - i * 2, 8, 1, i ? d : b); R(-0.5, 12, 1, 8, b);
  // череп: пустые глазницы, провал носа, зубы; наклонен к плечу
  R(1, 20, 8, 5.4, b); R(2, 14.8, 6, 2.6, d); R(1.6, 18.4, 2.8, 2.8, 0x0a0810); R(5.8, 18, 2.8, 2.8, 0x0a0810); R(4.4, 16, 1.2, 1.6, 0x0a0810); for (const k of [2.8, 4.6, 6.4]) R(k, 14.2, 0.7, 1.6, 0x0a0810);
  R(3, 24, 8, 2, m); R(2, 22.4, 10, 2.6, m); R(3, 24, 7, 1, shade(m, 0.4)); R(0, 20.8, 13, 1.4, shade(m, -0.3));
  R(5, 5, 9, 2, b); R(13, 5, 3, 5, d); R(-13, 9, 8, 1.6, b); R(-14, 9, 1.6, 7, b);
}
/** Каменный гном за своим делом: болезнь застала на полуслове. pick - бьет породу, forge - молот над наковальней, feast - с кружкой за столом, door - ключ в двери, court - стоит на колене перед троном, fiddle - поднял смычок, count - казначей с ларцом, healer - лекарь с сумкой. */
export function stoneDwarf(p: Pix, pal: EnvPalette, x: number, base: number, s: number, job: 'pick' | 'forge' | 'feast' | 'door' | 'court' | 'fiddle' | 'count' | 'healer', flip = false): void {
  // сперва собрать фигуру, потом темный контур по краю и сама фигура поверх
  const parts: [number, number, number, number, number][] = [], drop = job === 'court' ? 4 : 0, R: Put = (a, b, w, h, k) => { parts.push([a, b - drop, w, h, k]); };
  const c = lerpColor(job === 'court' || job === 'fiddle' || job === 'count' || job === 'healer' ? 0xb2aeb4 : 0x84828e, pal.stone, 0.25), hi = shade(c, 0.34), lo = shade(c, -0.32), dk = 0x18161e, tool = tone(WOOD, pal, 0.25), bz = tone(BRONZE, pal, 0.25);
  const bow = job === 'court', L = bow ? 1 : 0; // на колене, голова опущена
  // ноги, сапоги
  if (bow) { R(-11, 8, 9, 4, lo); R(-11, 8, 9, 1, c); R(3, 11, 7, 7, c); R(3, 11, 7, 1.4, hi); R(8, 10, 3, 6, lo); }
  else if (job !== 'feast') for (const a of [-6, 1]) { R(a, 8, 5, 8, lo); R(a, 8, 1, 8, c); R(a - 1, 3, 7, 3, a < 0 ? c : lo); R(a - 1, 3, 7, 1, hi); }
  // тело бочонком, пояс, наплечники
  for (let y = 0; y < 13; y++) { const w = 7.4 + Math.sin((y / 13) * Math.PI) * 1.6; R(-w + (y > 6 ? L * 0.5 : 0), 7 + y, w * 2, 1.2, c); R(-w + (y > 6 ? L * 0.5 : 0), 7 + y, 2, 1.2, hi); R(w - 3 + (y > 6 ? L * 0.5 : 0), 7 + y, 3, 1.2, lo); }
  R(-8, 11, 17, 2, dk); R(-1, 12, 3, 3, bz);
  const h = bow ? 30 : 32; // верх шлема
  const X = L * 2;
  R(-5 + X, h - 6, 10, 6, c); R(-5 + X, h - 6, 2, 6, hi); R(3 + X, h - 6, 2, 6, lo);
  R(-4 + X, h - 6.6, 8, 2.4, dk); R(-3 + X, h - 7, 1.6, 1.4, lo); R(2 + X, h - 7, 1.6, 1.4, lo); R(0 + X, h - 8, 2, 3, hi);
  for (let y = 0; y < 5; y++) R(-6 + y * 0.6 + X, h - 5 + y, 12 - y * 1.2, 1.2, y === 1 ? hi : c); R(-7 + X, h - 5, 14, 1.4, lo); R(-0.6 + X, h + 2, 1.6, 6, hi);
  // борода лопатой до пояса
  for (let y = 0; y < 11; y++) { const w = 5.4 - Math.max(0, y - 4) * 0.62; R(-w + X * (1 - y / 11) + 0.5, h - 10 - y, w * 2, 1.2, y % 3 === 2 ? c : shade(c, 0.26)); R(-w * 0.3 + X * (1 - y / 11), h - 10 - y, 1, 1.2, lo); }
  const arm = (x0: number, y0: number, x1: number, y1: number, k: number): void => { for (let i = 0; i <= 8; i++) R(x0 + ((x1 - x0) * i) / 8 - 2, y0 + ((y1 - y0) * i) / 8 + 2, 4.4, 4, k); R(x1 - 2.4, y1 + 2.4, 5, 5, shade(k, 0.12)); };
  if (job === 'pick') { arm(-7, 18, 4, 30, lo); arm(7, 18, 11, 27, c); for (let i = 0; i < 24; i++) R(-3 + i * 0.95, 26 + i * 0.5, 2, 2, tool); for (let i = -8; i <= 8; i++) R(20 - Math.abs(i) * 0.3, 38 + i, 3, 1.6, lerpColor(0x8c90a0, c, 0.4)); }
  else if (job === 'forge') { arm(-8, 18, -2, 14, c); arm(7, 19, 12, 33, c); for (let i = 0; i < 14; i++) R(8 + i, 35 + i * 0.3, 2, 2, tool); R(19, 45, 6, 10, lo); R(19, 45, 6, 1.6, hi); }
  else if (job === 'feast') { arm(-8, 18, -13, 15, c); arm(8, 18, 13, 27, c); R(11, 36, 6, 7, bz); R(11, 36, 6, 1.4, shade(bz, 0.4)); R(17, 34, 2, 4, bz); }
  else if (job === 'door') { arm(-8, 18, -9, 9, lo); arm(7, 18, 16, 21, c); R(17, 23, 7, 2, bz); R(22, 21, 1.4, 3, bz); R(24, 21, 1.4, 2, bz); }
  else if (job === 'fiddle') {
    // скрипка у плеча, смычок поднят и так и остался
    arm(-8, 18, -12, 25, c); for (let i = 0; i < 11; i++) R(-20 + i, 27 + i * 0.25, 1.6, 2.4 + Math.sin((i / 10) * Math.PI) * 4, i % 4 ? tool : shade(tool, 0.25)); R(-27, 28, 8, 1.6, dk);
    arm(8, 18, 14, 32, c); for (let i = 0; i < 24; i++) R(18 - i * 0.9, 35 + i * 0.55, 1.6, 1.4, i % 6 ? tool : hi);
  } else if (job === 'count') {
    arm(-8, 18, -4, 11, c); arm(8, 18, 5, 11, lo); R(-10, 4, 20, 9, tool); R(-10, 11, 20, 2, shade(tool, 0.3)); R(-10, 4, 2, 9, bz); R(8, 4, 2, 9, bz); R(-1, 6, 3, 5, bz); for (const [a, b] of [[-7, 13], [-3, 14], [1, 13], [5, 14]]) R(a, b, 3, 1.6, shade(bz, 0.45));
  } else if (job === 'healer') {
    arm(8, 18, 15, 20, c); R(16, 22, 5, 7, 0x4a6a58); R(17, 29, 3, 2, tool); R(16, 24, 1.4, 4, 0x8ab49a); arm(-8, 18, -11, 9, lo);
    R(-17, 3, 11, 9, tool); R(-17, 10, 11, 2, shade(tool, 0.3)); R(-15, 12, 7, 1.4, dk); R(-12.6, 4, 2, 5, hi); R(-14, 5.6, 5, 1.8, hi);
  }
  else { arm(8, 18, 8, 10, c); arm(-8, 18, -1, 16, c); }
  // трещины и пыль на плечах
  R(-4, 16, 1, 4, dk); R(-3, 13, 1, 3, dk); R(5, 18, 1, 5, dk); R(-7, 20, 5, 1, shade(hi, 0.3)); R(3, 20, 4, 1, shade(hi, 0.3));
  const F = from(p, x, base, s, flip), e = 1 / s;
  for (const [a, b, w, h2] of parts) F(a - e, b + e, w + 2 * e, h2 + e, 0x100e16);
  for (const q of parts) F(...q);
}
/** Бочка; fallen - лежит на боку, из нее вытекло. */
export function barrel(p: Pix, pal: EnvPalette, x: number, base: number, s = 1, fallen = false): void {
  const R = from(p, x, base, s), w = tone(0x74502f, pal, 0.25), m = tone(IRON, pal, 0.3);
  if (fallen) { for (let y = 0; y < 14; y++) { const q = Math.sqrt(Math.max(0, 1 - ((y - 7) / 7) ** 2)); R(-10 - q * 2, y + 1, 20 + q * 2, 1, shade(w, y > 9 ? 0.2 : y < 4 ? -0.35 : 0)); } R(-6, 14, 1.4, 14, m); R(5, 14, 1.4, 14, m); R(9, 13, 4, 12, 0x120c10); R(12, 1, 16, 1, tone(0x4a2030, pal, 0.3)); return; }
  for (let y = 0; y < 20; y++) { const q = 7 + Math.sin((y / 19) * Math.PI) * 2.4; R(-q, y + 1, q * 2, 1, w); R(-q, y + 1, q * 0.5, 1, shade(w, 0.22)); R(q * 0.45, y + 1, q * 0.55, 1, shade(w, -0.3)); }
  for (const y of [4, 10, 17]) R(-9, y, 18, 1.4, m); R(-7, 21, 14, 1.4, shade(w, 0.35));
}
/** Кружка на столе; fall - опрокинута. */
function mug(R: Put, a: number, b: number, c: number, fall: boolean): void {
  if (fall) { R(a, b + 3, 5, 3, c); R(a, b + 3, 5, 1, shade(c, 0.3)); R(a + 5, b + 2, 1, 1, 0x120c10); R(a + 6, b + 0.6, 6, 1, 0x7a4a20); return; }
  R(a, b + 5, 4, 5, c); R(a, b + 5, 1, 5, shade(c, 0.35)); R(a + 4, b + 4, 1.4, 3, shade(c, -0.3)); R(a, b + 6, 4, 1, 0xd8ccb0);
}
/** Накрытый стол: ушли посреди ужина. */
export function table(p: Pix, pal: EnvPalette, x: number, base: number, w: number, s = 1, seed = 1): void {
  const R = from(p, x, base, s), c = tone(0x7a5434, pal, 0.2), T = 17, pew = tone(0x9a9aa6, pal, 0.2);
  for (const a of [-w / 2 + 4, w / 2 - 8]) { R(a, T - 2, 4, T - 2, shade(c, -0.25)); R(a, T - 2, 1, T - 2, shade(c, 0.1)); }
  R(-w / 2 + 6, 7, w - 12, 2, shade(c, -0.45));
  R(-w / 2, T, w, 4, c); R(-w / 2, T + 1, w, 1.4, shade(c, 0.35)); R(-w / 2, T - 3, w, 1, shade(c, -0.45));
  // скатерть-дорожка с узором
  for (let i = 0; i < w - 16; i++) R(-w / 2 + 8 + i, T - 0.5, 1, 3 + (i % 6 < 3 ? 1 : 0), tone(0x7a2c34, pal, 0.2));
  for (let i = 0, a = -w / 2 + 3; a < w / 2 - 9; i++, a += 9 + hash(i, seed) * 5) {
    const k = hash(i * 3, seed);
    if (k < 0.34) mug(R, a, T + 1, pew, hash(i, seed + 4) < 0.4);
    else if (k < 0.6) { R(a, T + 2, 9, 1.4, pew); R(a + 1, T + 3, 6, 1.4, tone(0x56664a, pal, 0.15)); R(a + 2, T + 4, 3, 1, tone(0x8a9a78, pal, 0.1)); } // еды нет, одна плесень (владелец, 2026-12-25)
    else if (k < 0.8) mug(R, a, T + 1, tone(BRONZE, pal, 0.2), true);
    else { R(a, T + 2, 8, 1.4, pew); R(a + 2, T + 3, 5, 1, tone(0x4e5e46, pal, 0.15)); R(a + 4, T + 3.6, 2, 0.8, tone(0x8a9a78, pal, 0.1)); }
  }
}
/** Скамья; fallen - опрокинута, вскочили с места. */
export function bench(p: Pix, pal: EnvPalette, x: number, base: number, w: number, s = 1, fallen = false): void {
  const R = from(p, x, base, s), c = tone(0x6a482e, pal, 0.25);
  if (fallen) { R(-w / 2, 8, 3, 8, c); R(-w / 2, 8, 1, 8, shade(c, 0.3)); for (const y of [7, 3]) { R(-w / 2 + 3, y, 9, 2, shade(c, -0.2)); R(-w / 2 + 3, y, 9, 0.8, shade(c, 0.1)); } return; }
  R(-w / 2, 9, w, 3, c); R(-w / 2, 9, w, 1, shade(c, 0.3)); for (const a of [-w / 2 + 3, w / 2 - 6]) R(a, 6, 3, 6, shade(c, -0.25));
}
/** Малая наковальня на колоде, рядом молот. */
export function anvil(p: Pix, pal: EnvPalette, x: number, base: number, s = 1): void {
  const R = from(p, x, base, s), m = tone(0x6a6c7a, pal, 0.2), w = tone(WOOD, pal, 0.3);
  R(-7, 9, 14, 9, w); R(-7, 9, 14, 1, shade(w, 0.3)); R(-7, 5, 14, 1, tone(IRON, pal));
  R(-5, 12, 10, 3, m); R(-3, 16, 6, 4, shade(m, -0.15)); R(-10, 21, 20, 5, m); R(-16, 20, 6, 3, m); R(-10, 21, 20, 1, shade(m, 0.45)); R(10, 20, 4, 2, m);
  R(0, 23, 9, 2, tone(WOOD, pal, 0.1)); R(-4, 25, 5, 4, shade(m, 0.15));
}
/** Насыпь золота: холм с искрой, кубки и короны сверху. */
export function hoard(p: Pix, pal: EnvPalette, x: number, base: number, w: number, h: number, seed: number, put?: (x: number, y: number, c: number) => void): void {
  const set = put ?? ((a, b, c) => p.px(a, b, c)), g = tone(GOLD, pal, 0.22);
  for (let i = -w / 2; i < w / 2; i++) {
    const t = 1 - (i / (w / 2)) ** 2, top = h * t * (0.86 + 0.14 * Math.sin(i * 0.5 + seed)) + hash(Math.floor(i / 2), seed) * 2;
    for (let y = 0; y < top; y++) {
      const k = hash(Math.round(i) * 3 + seed, y), l = (y / h) * 0.5 - i / w * 0.35;
      set(x + i, base - y, k > 0.965 ? 0xfff0b0 : k > 0.86 ? shade(g, 0.35) : k < 0.28 ? shade(g, -0.45) : shade(g, l * 0.6 - 0.12));
    }
  }
  if (w < 30) return;
  const cup = (a: number, b: number): void => { for (const [dx, dy, l, k] of [[-3, 5, 7, 0.4], [-3, 4, 7, 0], [-2, 3, 5, 0], [-1, 2, 3, -0.2], [0, 1, 1, -0.3], [-2, 0, 5, 0.2]] as const) for (let q = 0; q < l; q++) set(a + dx + q, b - dy, shade(GOLD, k)); };
  cup(x - w * 0.12, base - h * 0.9); if (w > 60) cup(x + w * 0.24, base - h * 0.7);
}
/** Сундук; open - распахнут, золото через край. */
export function chest(p: Pix, pal: EnvPalette, x: number, base: number, s = 1, open = true): void {
  const R = from(p, x, base, s), w = tone(0x6a3f2a, pal, 0.2), m = tone(BRONZE, pal, 0.1);
  R(-11, 11, 22, 11, w); R(-11, 11, 22, 1, shade(w, 0.3)); for (const a of [-11, -1.5, 8]) R(a, 11, 3, 11, m); R(-2, 10, 4, 4, shade(m, 0.3));
  if (open) { R(-12, 21, 24, 7, shade(w, -0.35)); R(-12, 22, 24, 2, m); for (let i = 0; i < 20; i++) R(-10 + i, 12 + hash(i, 3) * 4, 1.4, 4, hash(i, 7) > 0.7 ? 0xfff0b0 : shade(GOLD, hash(i, 1) * 0.5 - 0.3)); }
  else { R(-11, 17, 22, 6, w); R(-10, 18, 20, 1, shade(w, 0.35)); for (const a of [-11, -1.5, 8]) R(a, 17, 3, 6, m); }
}
/** Вагонетка с рудой. */
export function cart(p: Pix, pal: EnvPalette, x: number, base: number, s = 1, load = 0x6a86a8): void {
  const R = from(p, x, base, s), c = pal.stoneDark, w = tone(0x5a4030, pal, 0.35);
  R(-22, 1, 46, 2, shade(c, -0.3));
  for (let y = 0; y < 13; y++) R(-14 - Math.floor(y / 4), 6 + y, 28 + Math.floor(y / 4) * 2, 1, y === 12 ? tone(BRONZE, pal, 0.4) : y % 4 === 0 ? shade(w, -0.3) : w);
  for (const k of [-8, 8]) { p.circle(Math.round(x + k * s), Math.round(base - 4 * s), Math.round(4 * s), shade(c, -0.45)); p.circle(Math.round(x + k * s), Math.round(base - 4 * s), Math.round(2 * s), c); }
  for (let i = 0; i < 7; i++) p.circle(Math.round(x + (-10 + i * 3.4) * s), Math.round(base - (19 + (i % 3)) * s), Math.max(1, Math.round(2 * s)), i % 3 === 0 ? load : shade(c, 0.1));
}
/** Серая жила болезни: ползет от (x, y) вверх по дуге, в изломах искра. */
export function root(p: Pix, x: number, y: number, len: number, lean: number, w: number, seed: number, tile = false): void {
  let a = -Math.PI / 2 + lean, px = x, py = y;
  for (let i = 0; i < len; i++) {
    const k = i / len, r = w * (1 - k) + 0.6;
    for (let d = -r; d <= r; d++) { const X = tile ? ((Math.round(px + d) % p.w) + p.w) % p.w : px + d; p.px(X, py, d < -r * 0.45 ? 0x8d929d : d > r * 0.5 ? 0x2c2e36 : 0x5c606a); }
    if (w > 2 && i % 17 === seed % 17) p.px(tile ? ((Math.round(px) % p.w) + p.w) % p.w : px, py, 0xd4e6f4);
    if (i % 5 === 0) a += (hash(i, seed) - 0.5) * 1.5 - lean * 0.06; px += Math.cos(a); py += Math.sin(a) * 0.95;
    if (w > 2 && i % 23 === 17) root(p, px, py, Math.round(len * 0.32), lean + (hash(seed, i) - 0.5) * 2, w * 0.45, seed + i, tile);
  }
}

/** Стела 50×46 с резьбой: что случилось с королевством. 0 копают, 1 нашли, 2 несут в горн, 3 пьют за находку, 4 король один, 5 король во тьме среди каменных гостей. */
export function mural(p: Pix, pal: EnvPalette, x: number, base: number, n: number, s = 1): void {
  const R = (a: number, b: number, w: number, h: number, c: number): void => p.rect(Math.round(x + a * s), Math.round(base - b * s), Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)), c);
  const st = pal.stone, bg = shade(pal.stoneDark, -0.35), hi = lerpColor(shade(st, 0.45), 0xe8dcc0, 0.35), lo = shade(st, -0.05), bz = tone(BRONZE, pal, 0.1), BLK = 0x030206;
  R(-28, 4, 56, 4, st); R(-28, 4, 56, 1, shade(st, 0.3)); R(-25, 48, 50, 44, st); R(-25, 48, 2, 44, shade(st, 0.25)); R(23, 48, 2, 44, shade(st, -0.4)); R(-27, 51, 54, 4, st); R(-27, 51, 54, 1, shade(st, 0.35));
  R(-22, 46, 44, 38, bz); R(-21, 45, 42, 36, bg);
  /** Гном: шлем, борода, тело. */
  const man = (a: number, b: number, o: { king?: boolean; arms?: 'up' | 'fwd' | 'none'; d?: number; c?: number } = {}): void => {
    const c = o.c ?? hi, d = o.d ?? 1;
    R(a - 3, b + 9, 6, 7, c); R(a - 4, b + 4, 8, 4, c); R(a - 2, b + 13, 4, 3, c); R(a - 3, b + 14, 6, 1, lo); R(a - 1.5, b + 10, 3, 4, lo); R(a - 3, b + 1, 2, 1, lo); R(a + 1, b + 1, 2, 1, lo);
    if (o.king) { R(a - 3, b + 16, 6, 1, 0xe0b050); for (const k of [-3, -0.5, 2]) R(a + k, b + 18, 1, 2, 0xe0b050); }
    if (o.arms === 'up') { R(a + d * 4 - 0.5, b + 14, 1.4, 6, c); R(a - d * 4 - 0.5, b + 14, 1.4, 6, c); }
    if (o.arms === 'fwd') R(d > 0 ? a + 3 : a - 8, b + 8, 5, 1.4, c);
  };
  /** Кусок серой жилы с искрами. */
  const black = (a: number, b: number, r: number): void => { for (let y = -r; y <= r * 1.5; y++) { const w = y > 0 ? r * (1 - y / (r * 1.6)) : Math.sqrt(Math.max(0, r * r - y * y)); R(a - w - 1, b + y + 1, w * 2 + 2, 1, 0x2a2c34); R(a - w, b + y + 1, w * 2, 1, y > r * 0.4 ? 0xb4bac6 : 0x7c818c); } R(a - r * 0.4, b + 2, 1, 1, 0xf0f8ff); R(a + r * 0.3, b + r * 0.7, 1, 1, 0xf0f8ff); };
  R(-21, 11, 42, 1, lo);
  if (n === 0) { man(-10, 11, { arms: 'fwd' }); man(8, 11, { arms: 'fwd', d: -1 }); for (const [a, d] of [[-10, 1], [8, -1]]) { R(a + d * 7, 27, 1, 9, lo); R(a + d * 7 - 3, 28, 7, 1.4, hi); } for (let i = 0; i < 8; i++) R(-6 + i * 0.6, 10 - i * 0.3, 1, 1, lo); R(-3, 20, 5, 9, BLK); for (const [a, b] of [[-16, 40], [0, 38], [14, 41]]) { R(a, b, 1, 3, lo); R(a - 1, b - 2, 3, 3, 0xffc860); } }
  if (n === 1) { black(0, 20, 7); man(-14, 11, { arms: 'up' }); man(14, 11, { arms: 'up' }); for (let i = 0; i < 10; i++) { const q = (i / 10) * 6.28; R(Math.cos(q) * 13, 24 + Math.sin(q) * 12, 1, 1, 0xd8ecff); } }
  if (n === 2) { R(4, 40, 15, 29, st); R(7, 28, 9, 17, BLK); R(8, 18, 7, 6, 0xc04a18); man(-14, 11, { arms: 'fwd' }); man(-5, 11, { arms: 'fwd' }); black(1, 21, 3); R(9, 45, 5, 5, st); }
  if (n === 3) { R(-19, 20, 38, 3, hi); for (const a of [-15, 12]) R(a, 17, 2, 6, lo); for (const a of [-14, 14]) man(a, 20, { arms: 'up' }); man(0, 20, { king: true, arms: 'up' }); black(-6, 40, 2); black(20, 38, 2); black(8, 40, 2); }
  if (n === 4) { for (let y = 0; y < 34; y++) for (let k = 0; k < 42; k++) if ((k < 6 + y * 0.2 || k > 36 - y * 0.2) && Pix.bayer(k, y) < 0.8) R(-21 + k, 45 - y, 1, 1, BLK); R(-7, 30, 14, 19, st); R(-7, 30, 14, 1, hi); man(0, 13, { king: true }); for (const a of [-15, 15]) { R(a, 24, 1, 13, lo); R(a - 1, 27, 3, 3, a < 0 ? 0xffc860 : 0x3a3038); } }
  if (n === 5) { for (let y = 0; y < 24; y++) { const w = 20 - y * 0.35 + Math.sin(y * 0.8) * 2; R(-w, 45 - y, w * 2, 1, BLK); } for (const a of [-14, 14]) man(a, 11, { c: 0x8a8f9a }); man(0, 11, { king: true, arms: 'up', c: lerpColor(hi, 0x201020, 0.35) }); }
}
/** Люстра: обод со стеклянными лампами на цепи, почти все разбиты. */
export function chandelier(p: Pix, pal: EnvPalette, x: number, y: number, r: number, lit: number, wrapX = false): void {
  const m = tone(BRONZE, pal, 0.35), X = (a: number): number => (wrapX ? ((Math.round(x + a) % p.w) + p.w) % p.w : x + a);
  for (let k = 0; k < y; k++) if (k % 4 < 3) p.px(X(0), k, shade(m, -0.3));
  for (let a = -r; a <= r; a++) { p.px(X(a), y + Math.round(Math.sqrt(Math.max(0, 1 - (a / r) ** 2)) * r * 0.28), m); p.px(X(a), y - Math.round(Math.sqrt(Math.max(0, 1 - (a / r) ** 2)) * r * 0.2), shade(m, -0.3)); if (Math.abs(a) < r) p.px(X(a * 0.9), y - Math.round((1 - Math.abs(a) / r) * r * 0.7), shade(m, -0.2)); }
  for (let i = 0; i < 5; i++) { const a = -r + (i * r) / 2, yy = y + Math.round(Math.sqrt(Math.max(0, 1 - (a / r) ** 2)) * r * 0.28); for (const [dx, k, c] of [[0, 1, m], [-1, 2, 0xffc460], [0, 2, 0xfff4c0], [1, 2, 0xffc460], [-1, 3, 0xffc460], [0, 3, 0xfff4c0], [1, 3, 0xffc460], [0, 4, m]] as const) p.px(X(a + dx), yy - k, i < lit || c === m ? c : 0x2a2c34); }
  if (!wrapX) { cobweb(p, x - r, y, Math.round(r * 0.7), 1); cobweb(p, x + r, y, Math.round(r * 0.55), -1); }
}
