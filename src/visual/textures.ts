import Phaser from 'phaser';
import { Pix, canvasTexture, pixelTexture } from './pixelArt';
import { battleSprites } from './battleSprites';
import { pokerSprites } from './pokerSprites';
import { CARD_COLORS, lerpColor, shade } from './palette';
import type { Raster } from './spriteKit';
import { SPELL_ICONS } from './spellIcons';
import { registerArtV07 } from './packFx';
import { registerMarkArt } from './markFx';
import { registerMarkArt2 } from './markArt';

/**
 * Процедурные пиксельные заглушки (обводка + авто-светотень).
 * Финальные спрайты заменят их с теми же ключами и размерами (см. docs/ASSETS.md).
 */

/** Карта руны: 56×84 — рука из 8 карт помещается в 640 по ширине (шаг 62). */
export const CARD_W = 56;
export const CARD_H = 84;
/** Мини-карта (выбор руны из колоды): 40×52. */
export const MINI_W = 40;
export const MINI_H = 52;
/** Слот заклинания 40×40. */
export const SLOT = 40;
/** Раскладка лица карты (координаты от верхнего левого угла текстуры). */
export const CARD_LAYOUT = {
  headerTop: 4, headerH: 18, // плашка Силы
  socketY: 35, socketR: 11, // гнездо иконки стихии
  captionY: 52, // подпись стихии
  propY: 62, // зона «свойства руны» (v0.4)
  ribbonTop: 69, ribbonH: 12, // лента имени
};

const SPRITE = { outline: true, shading: true };

// ---------- Герой: странник с фонарём и красным шарфом (16x23 + обводка) ----------
const HERO_TOP = [
  '......CCCC......',
  '.....CCCCCC.....',
  '....CCCCCCCC....',
  '....CCrrrrrrC...',
  '....CrrsssssC...',
  '....Crrssesss...',
  '....CCrsssss....',
  '.....CSSSSSs....',
  '....CCSSSSSSC...',
  '...CCCttttttCC..',
  '...CCtttttttCC..',
  '..CCCttttttttCC.',
  '..CCCbbbgbbbbsh.',
  '..CCCttttttttCw.',
  '..CC.tttttttt.w.',
  '..C..tttttttt..w',
];
const HERO_LEGS = [
  [
    '.....pppppppL..w',
    '.....ppp.pppLyL.',
    '.....ppp.pppLyL.',
    '.....ppp.ppp.L..',
    '.....ppp.ppp....',
    '.....ooo.ooo....',
    '....oooo.oooo...',
  ],
  [
    '.....pppppppL..w',
    '....ppp..pppLyL.',
    '...ppp....ppLyL.',
    '...pp.....ppp...',
    '..ppp......pp...',
    '..ooo......ooo..',
    '.oooo......oooo.',
  ],
];
/** Герой сидит у костра (вид сбоку, лицом вправо к огню): руки к огню, сидит на камне. 18×20. */
const HERO_SIT = [
  '......CCCC........',
  '.....CCCCCC.......',
  '....CCCCCCCC......',
  '....CCrrrrrrC.....',
  '....CrrsssssC.....',
  '....Crrssesss.....',
  '....CCrsssss......',
  '.....CSSSSSs......',
  '....CCSSSSSSC.....',
  '...CCCttttttCC....',
  '...CCtttttttCsss..',
  '..CCCttttttttsss..',
  '..CCCbbbgbbbb.....',
  '..CCCtttttttt.....',
  '..CCpppppppppppp..',
  '..CCpppppppppppp..',
  '.kkkkkkkk...ppp...',
  'kKKKKKKKKk..ppp...',
  'kKKKKKKKKk..oooo..',
  '.kkkkkkkk..ooooo..',
];
const HERO_COLORS = {
  C: '#2e4a5e', r: '#6a3a1a', s: '#f0c090', e: '#1a1010', S: '#b0383a', t: '#c8b088', b: '#5a3a1a',
  g: '#e0b030', h: '#a07a2a', w: '#d8e0ec', p: '#4a3a4a', o: '#3a2418', L: '#4a3a30', y: '#ffe070',
};

// ---------- Враги (в анфас) и герой со спины — для боя, см. battleSprites.ts ----------

// ---------- Иконки (9x9) стихий и заклинаний ----------
const ICONS: Record<string, { rows: string[]; colors: Record<string, string> }> = {
  flame: { rows: ['....a....', '...aa....', '...aba...', '..abba.a.', '.abbbbaa.', '.abbcbba.', 'abbcccbba', '.abcccba.', '..aaaaa..'], colors: { a: '#c0301a', b: '#f08030', c: '#ffe060' } },
  wind: { rows: ['.........', '..aaaa...', '.....a...', 'aaaaaa.b.', '.........', 'bbbbbbbb.', '........b', '..aaaaab.', '.........'], colors: { a: '#e0f4ff', b: '#7ec4e0' } },
  rock: { rows: ['.........', '...aaa...', '..abbba..', '.abbcbba.', '.abccbba.', 'abbbbbbba', 'abbbbbcba', '.aaaaaaa.', '.........'], colors: { a: '#4a3418', b: '#a07a3a', c: '#c8a868' } },
  drop: { rows: ['....a....', '...aba...', '...aba...', '..abbba..', '.abbbbba.', '.abcbbba.', '.abccbba.', '..abbba..', '...aaa...'], colors: { a: '#1a3a7a', b: '#3a7ad0', c: '#c0e0ff' } },
  spark: { rows: ['....a....', '....a....', '..a.b.a..', '...bbb...', 'aabbcbbaa', '...bbb...', '..a.b.a..', '....a....', '....a....'], colors: { a: '#ffd040', b: '#ffe880', c: '#ffffff' } },
  coin: { rows: ['..aaaaa..', '.abbbbba.', 'abbcccbba', 'abbcbbbba', 'abbcccbba', 'abbbbcbba', 'abbcccbba', '.abbbbba.', '..aaaaa..'], colors: { a: '#8a6a1a', b: '#e0b030', c: '#fff0a0' } },
  note: { rows: ['....aaaaa', '....a...a', '....a...a', '....a...a', '....a...a', '.aaaa.aaa', 'aaaaaaaaa', '.aa..aaa.', '.........'], colors: { a: '#e8d8b0' } },
  moon: { rows: ['...aaa...', '..aab....', '.aab.....', '.aab.....', '.aab.....', '.aab.....', '..aab..c.', '...aaa...', '.........'], colors: { a: '#e8e0b0', b: '#b8b090', c: '#ffffff' } },
  eye: { rows: ['.........', '..aaaaa..', '.a.....a.', 'a..bbb..a', 'a..bcb..a', 'a..bbb..a', '.a.....a.', '..aaaaa..', '.........'], colors: { a: '#e8d8b0', b: '#4a9ad0', c: '#000000' } },
  heart: { rows: ['.........', '.aa...aa.', 'abba.abba', 'abbbabbba', 'abbbbbbba', '.abbbbba.', '..abbba..', '...aba...', '....a....'], colors: { a: '#5a0a1a', b: '#e03040' } },
  tree: { rows: ['..aaaaa..', '.aabaaba.', 'aabaaaaba', 'aaaabaaaa', '.aaaaaaa.', '...ccc...', '....c....', '...ccc...', '..c.c.c..'], colors: { a: '#3a9a4a', b: '#8ae070', c: '#7a4e2b' } },
  skull: { rows: ['..aaaaa..', '.aaaaaaa.', 'aaaaaaaaa', 'ab..a..ba', 'aa..a..aa', '.aaa.aaa.', '..aaaaa..', '..a.a.a..', '.........'], colors: { a: '#e8e0d0', b: '#8a1a2a' } },
  crown: { rows: ['.........', 'a...a...a', 'aa.aaa.aa', 'abaaaaaba', 'aaaaaaaaa', 'acacacaca', 'aaaaaaaaa', '.........', '.........'], colors: { a: '#e0b030', b: '#8a1a2a', c: '#8a6010' } },
};

// ---------- Иконки намерений врага (9x9) → ключи icon-intent-* ----------
const INTENT_ICONS: Record<string, { rows: string[]; colors: Record<string, string> }> = {
  'intent-attack': { rows: ['........a', '.......ab', '......ab.', '.....ab..', 'c...ab...', '.cbab....', '..cb.....', '.c.c.....', 'c........'], colors: { a: '#e8e8f0', b: '#8a8aa0', c: '#a06a2a' } },
  'intent-heavy': { rows: ['.aaaaaaa.', 'abbbbbbba', 'abbcbbbba', 'abbbbbbba', '.aaaaaaa.', '....c....', '....c....', '....c....', '...ccc...'], colors: { a: '#6a0a0a', b: '#e03030', c: '#8a5a2a' } },
  'intent-block': { rows: ['aaaaaaaaa', 'abbbcbbba', 'abbbcbbba', 'abcccccba', 'abbbcbbba', '.abbcbba.', '.abbcbba.', '..abcba..', '...aaa...'], colors: { a: '#2a3a6a', b: '#5a8ad0', c: '#c0e0ff' } },
  'intent-curse': { rows: ['...aaa...', '..a...a..', '.a.bbb.a.', 'a.b...b.a', 'a.b.c.b.a', 'a.b..b..a', '.a.bb..a.', '..a...a..', '...aaa...'], colors: { a: '#5a0f1e', b: '#e0485a', c: '#ffffff' } },
  'intent-buff': { rows: ['....a....', '...aba...', '..abbba..', '.abbbbba.', 'aaabbbaaa', '..abbba..', '..abbba..', '..abbba..', '..aaaaa..'], colors: { a: '#7a4a10', b: '#ffb030' } },
  'intent-heal': { rows: ['...aaa...', '...aba...', '...aba...', 'aaaabaaaa', 'abbbbbbba', 'aaaabaaaa', '...aba...', '...aba...', '...aaa...'], colors: { a: '#1a5a2a', b: '#60e070' } },
  'intent-steal': { rows: ['...a.a...', '....a....', '...aaa...', '..abbba..', '.abbcbba.', 'abbcccbba', 'abbbcbbba', 'abbbbbbba', '.aaaaaaa.'], colors: { a: '#4a2a10', b: '#a07040', c: '#ffd040' } },
  'intent-multi': { rows: ['a..a..a..', 'a..a..a..', '.a..a..a.', '.a..a..a.', '.a..a..a.', '..a..a..a', '..a..a..a', '..b..b..b', '.........'], colors: { a: '#ffe0e0', b: '#e03030' } },
  'intent-silence': { rows: ['.aaaaaaa.', 'a.......a', 'a.b...b.a', 'a..b.b..a', 'a...b...a', 'a..b.b..a', 'a.b...b.a', '.aaaaaaa.', '...a.....'], colors: { a: '#b8b8d0', b: '#ff5050' } },
  'intent-drain': { rows: ['....aaa..', '...aaa...', '..aaa....', '.aaaaaa..', '....aa...', '...aa....', '..aa.....', '..a......', '.........'], colors: { a: '#4ab0ff' } },
};

export const ELEMENT_ICON: Record<string, string> ={ fire: 'flame', air: 'wind', earth: 'rock', water: 'drop' };
export const ELEMENT_COLOR: Record<string, number> = { fire: 0xe0603a, air: 0x7ec4e0, earth: 0xa07a3a, water: 0x3a7ad0 };

// ---------- Точки интереса ----------
const POI_ART: Record<string, { rows: string[]; colors: Record<string, string> }> = {
  'poi-sign': {
    rows: ['................', '..aaaaaaaaaaaa..', '..abbbbbbbbbba..', '..ab.cc.cc.cba..', '..abbbbbbbbbba..', '..ab.ccc.cc.ba..', '..abbbbbbbbbba..', '..aaaaaaaaaaaa..',
      '.......dd.......', '.......dd.......', '.......dd.......', '.......dd.......', '.......dd.......', '......dddd......', '.....eeeeee.....'],
    colors: { a: '#4a2a10', b: '#c09050', c: '#3a2010', d: '#6a4a2a', e: '#3a6a2a' },
  },
  'poi-fire': {
    rows: ['.......a........', '......aa........', '......aba..a....', '.....abba.aa....', '....abbbbaba....', '....abbcbbba....', '...abbcccbba....', '...abcccccba....',
      '....abcccba.....', '..dddaaaaaddd...', '.ddeedddddeedd..', '..ddddeeedddd...'],
    colors: { a: '#c0301a', b: '#f08030', c: '#ffe060', d: '#5a3a1a', e: '#8a5a2a' },
  },
  'poi-skull': {
    rows: ['.....aaaaaa.....', '....aaaaaaaa....', '...aaaaaaaaaa...', '...ab..aa..ba...', '...a...aa...a...', '...aaaaaaaaaa...', '....aaa..aaa....', '.....aaaaaa.....',
      '.....a.a.a.a....', '.......cc.......', '.......cc.......', '.......cc.......', '.......cc.......', '......cccc......'],
    colors: { a: '#e8e0d0', b: '#e03040', c: '#5a4a3a' },
  },
  'poi-tavern': {
    rows: [
      '..........cc..........', '..........cc..........', '......RRRRRRRRRR......', '.....RRRRRRRRRRRR.....', '....RRRRRRRRRRRRRR....',
      '...RRRRRRRRRRRRRRRR...', '..RRRRRRRRRRRRRRRRRR..', '...wwwwwwwwwwwwwwww...', '...wbbwwwwwwwwwbbww...', '...wyywwwwddwwwyyww.s.',
      '...wyywwwwddwwwyywwsS.', '...wwwwwwwddwwwwwww.s.', '...wwwwwwwddwwwwwww...', '...wwwwwwwddwwwwwww...', '..ggggggggggggggggggg.',
    ],
    colors: { R: '#a04a3a', w: '#d8c8a8', b: '#6a4a2a', y: '#ffd860', d: '#6a4a2a', c: '#6a5a5a', s: '#4a3a30', S: '#c9a227', g: '#4a8a3a' },
  },
};

/** Текстура из растра spriteKit (1:1). */
function rasterTexture(scene: Phaser.Scene, key: string, r: Raster): void {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, r.w, r.h)!;
  r.drawTo(tex.getContext());
  tex.refresh();
}

/** Генерирует все статичные текстуры (BootScene). */
export function generateStaticTextures(scene: Phaser.Scene): void {
  HERO_LEGS.forEach((legs, i) => pixelTexture(scene, `hero-${i}`, [...HERO_TOP, ...legs], HERO_COLORS, SPRITE));
  pixelTexture(scene, 'hero-sit', HERO_SIT, { ...HERO_COLORS, k: '#2c2230', K: '#564654' }, SPRITE);
  for (const art of battleSprites()) rasterTexture(scene, art.key, art.raster);
  for (const art of pokerSprites()) rasterTexture(scene, art.key, art.raster);
  registerArtV07(scene);
  registerMarkArt(scene);
  for (const [id, a] of Object.entries(ICONS)) pixelTexture(scene, `icon-${id}`, a.rows, a.colors, { outline: true });
  for (const [id, a] of Object.entries(SPELL_ICONS)) if (!ICONS[id]) pixelTexture(scene, `icon-${id}`, a.rows, a.colors, { outline: true });
  for (const [id, a] of Object.entries(INTENT_ICONS)) pixelTexture(scene, `icon-${id}`, a.rows, a.colors, { outline: true });
  for (const [id, a] of Object.entries(POI_ART)) pixelTexture(scene, id, a.rows, a.colors, SPRITE);
  pixelTexture(scene, 'crow-0', ['a.....a', '.a...a.', '..aaa..', '...a...'], { a: '#1a1018' });
  pixelTexture(scene, 'crow-1', ['..aaa..', '.a.a.a.', 'a.....a'], { a: '#1a1018' });

  for (const el of Object.keys(ELEMENT_COLOR)) {
    cardFace(scene, `card-${el}`, ELEMENT_COLOR[el]);
    miniCardFace(scene, `card-mini-${el}`, ELEMENT_COLOR[el]);
  }
  cardBack(scene);

  canvasTexture(scene, 'card-glow', CARD_W + 8, CARD_H + 8, (p) => {
    for (let y = 0; y < CARD_H + 8; y++) for (let x = 0; x < CARD_W + 8; x++) {
      const dx = Math.min(x, CARD_W + 7 - x), dy = Math.min(y, CARD_H + 7 - y);
      const dd = Math.min(dx, dy);
      if (dd < 4) p.px(x, y, 0xffe070, dd < 1 ? 0.35 : dd < 2 ? 0.6 : dd < 3 ? 0.85 : 1);
    }
  });

  // Слот заклинания: резное каменное гнездо 40×40
  canvasTexture(scene, 'slot', SLOT, SLOT, (p) => {
    const n = SLOT;
    p.rect(1, 0, n - 2, n, 0x140c12); p.rect(0, 1, n, n - 2, 0x140c12);
    p.rect(1, 1, n - 2, n - 2, 0x5a4a44);
    p.rect(1, 1, n - 2, 1, 0x8a7a6a); p.rect(1, 1, 1, n - 2, 0x7a6a5a);
    p.rect(1, n - 2, n - 2, 1, 0x3a2e2a); p.rect(n - 2, 1, 1, n - 2, 0x3a2e2a);
    p.rect(3, 3, n - 6, n - 6, 0x241a20);
    p.ditherV(4, 4, n - 8, n - 8, 0x2e2228, 0x1a1218);
    for (const [x, y] of [[3, 3], [n - 4, 3], [3, n - 4], [n - 4, n - 4]]) p.px(x, y, 0xc9a227);
  });

  registerMarkArt2(scene); // арт v2: медальоны меток, взрывы
  canvasTexture(scene, 'px', 2, 2, (p) => p.rect(0, 0, 2, 2, 0xffffff));

  // Мягкое пиксельное свечение (ступенчатые кольца) — для фонарей, костра, огней
  canvasTexture(scene, 'glow', 48, 48, (p) => {
    for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
      const r = Math.hypot(x - 23.5, y - 23.5) / 24;
      if (r > 1) continue;
      const lv = Math.ceil((1 - r) * 5) / 5;
      p.px(x, y, 0xffffff, lv * lv * 0.55);
    }
  });

  // Виньетка (ступенчатая, с дизерингом)
  canvasTexture(scene, 'vignette', 640, 400, (p) => {
    for (let y = 0; y < 400; y++) for (let x = 0; x < 640; x++) {
      const nx = (x - 320) / 360, ny = (y - 200) / 250;
      const r = Math.sqrt(nx * nx + ny * ny);
      const a = Math.max(0, (r - 0.62) / 0.5);
      if (a <= 0) continue;
      const q = Math.min(1, Math.floor(a * 6 + Pix.bayer(x, y)) / 6);
      if (q > 0) p.px(x, y, 0x06030a, q * 0.85);
    }
  });
}

/** «Огонь и камень» (v0.8): палитра каменной таблички. */
const STONE = { outline: 0x120a0e, rim: 0x6e6458, face: 0xb2a690, faceLight: 0xc8bca4, faceDark: 0x8e8270, groove: 0x3a3028, chip: 0x5a5046, moss: 0x4a5a34 };

/** Силуэт таблички со сколами: true — внутри. Сколы детерминированы (по ключу стихии). */
function tabletMask(W: number, H: number, salt: number): (x: number, y: number) => boolean {
  const chips: [number, number, number][] = [
    [Math.floor(W * 0.3 + (salt % 7)), 0, 2], [W - 1, Math.floor(H * 0.45 + (salt % 5)), 2], [0, Math.floor(H * 0.7 - (salt % 6)), 1], [Math.floor(W * 0.62 - (salt % 4)), H - 1, 2],
  ];
  return (x, y) => {
    // срезанные углы (3 px) — каменный блок, а не карта
    const cx = Math.min(x, W - 1 - x), cy = Math.min(y, H - 1 - y);
    if (cx + cy < 3) return false;
    for (const [qx, qy, r] of chips) if (Math.abs(x - qx) + Math.abs(y - qy) < r) return false;
    return true;
  };
}

/** Каменная табличка: контур со сколами, фаска, фактура, трещины. Возвращает маску. */
function stoneTablet(p: Pix, W: number, H: number, tint: number, salt: number): (x: number, y: number) => boolean {
  const inside = tabletMask(W, H, salt);
  const face = lerpColor(STONE.face, tint, 0.14), faceL = lerpColor(STONE.faceLight, tint, 0.1), faceD = lerpColor(STONE.faceDark, tint, 0.16);
  const rim = lerpColor(STONE.rim, tint, 0.12);
  let h = salt * 2654435761;
  const noise = () => ((h = (h ^ (h << 13)) >>> 0, h = (h ^ (h >>> 17)) >>> 0, h = (h ^ (h << 5)) >>> 0) % 1000) / 1000;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inside(x, y)) continue;
    const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
    if (edge) { p.px(x, y, STONE.outline); continue; }
    const e2 = !inside(x - 2, y) || !inside(x, y - 2) ? 'tl' : !inside(x + 2, y) || !inside(x, y + 2) ? 'br' : '';
    let c: number;
    if (e2 === 'tl') c = shade(rim, 0.35);
    else if (e2 === 'br') c = shade(rim, -0.3);
    else if (x < 4 || y < 4 || x > W - 5 || y > H - 5) c = (x + y) % 5 === 0 ? shade(rim, -0.12) : rim;
    else {
      const n = noise();
      c = n < 0.12 ? faceD : n > 0.9 ? faceL : face;
      if (Pix.bayer(x, y) < (y / H) * 0.35) c = lerpColor(c, faceD, 0.5);
    }
    p.px(x, y, c);
  }
  // внутренняя рамка-желобок (вырезанная кромка лица)
  for (let x = 4; x < W - 4; x++) { p.px(x, 4, STONE.groove); p.px(x, 5, shade(face, -0.2)); p.px(x, H - 5, shade(face, 0.25)); }
  for (let y = 4; y < H - 4; y++) { p.px(4, y, STONE.groove); p.px(5, y, shade(face, -0.15)); p.px(W - 5, y, shade(face, 0.2)); }
  // трещины с подсвеченной кромкой
  const crack = (x: number, y: number, dx: number, len: number) => {
    let cx = x, cy = y;
    for (let i = 0; i < len; i++) {
      if (inside(cx, cy)) { p.px(cx, cy, STONE.groove); p.px(cx + 1, cy, shade(face, 0.2), 0.7); }
      cy++; if (i % 2 === 1) cx += dx;
    }
  };
  crack(W - 9 - (salt % 4), 0, -1, 6 + (salt % 3));
  crack(2 + (salt % 3), H - 10, 1, 7);
  // лишайник в нижних углах — тень с первых шагов
  for (const [x, y] of [[3, H - 6], [4, H - 5], [3, H - 5], [W - 5, H - 4], [W - 4, H - 6]]) if (inside(x, y)) p.px(x, y, STONE.moss);
  return inside;
}

/** Вырезанный в камне прямоугольник (тень сверху-слева, блик снизу-справа). */
function carveRect(p: Pix, x: number, y: number, w: number, h: number): void {
  p.rect(x, y, w, 1, STONE.outline); p.rect(x, y, 1, h, STONE.outline);
  p.rect(x + 1, y + h - 1, w - 1, 1, shade(STONE.faceLight, 0.2)); p.rect(x + w - 1, y + 1, 1, h - 1, shade(STONE.faceLight, 0.15));
}

/** Плашка Силы: вкладыш из «раскалённой» эмали цвета стихии, утопленный в камень. */
function powerPlaque(p: Pix, x: number, y: number, w: number, h: number, elColor: number): void {
  carveRect(p, x - 1, y - 1, w + 2, h + 2);
  const hdr = lerpColor(elColor, 0x1a1010, 0.18);
  p.ditherV(x, y, w, h, shade(hdr, 0.1), shade(hdr, -0.3));
  p.rect(x, y, w, 1, shade(elColor, 0.35));
  p.rect(x, y + 1, w, 1, shade(hdr, 0.2), 0.6);
  // жилки свечения по краю (стихия «просвечивает» сквозь камень)
  for (let i = 0; i < w; i += 3) p.px(x + i, y + h - 1, shade(elColor, 0.15), 0.8);
}

/** Гнездо знака: круглая выемка, внутри — свечение стихии, вокруг — вырезанные лучи. */
function runeSocket(p: Pix, cx: number, cy: number, r: number, elColor: number, outerRays = true): void {
  const glowHot = shade(elColor, 0.45);
  // ореол свечения на камне вокруг гнезда
  for (let y = -r - 6; y <= r + 6; y++) for (let x = -r - 6; x <= r + 6; x++) {
    const d = Math.hypot(x + 0.5, y + 0.5);
    if (d > r + 1 && d < r + 6 && Pix.bayer(cx + x, cy + y) < (1 - (d - r - 1) / 5) * 0.45) p.px(cx + x, cy + y, elColor, 0.35);
  }
  for (let y = -r - 2; y <= r + 2; y++) for (let x = -r - 2; x <= r + 2; x++) {
    const d = Math.hypot(x + 0.5, y + 0.5);
    const px = cx + x, py = cy + y;
    if (d < r) {
      // дно выемки: тёмный камень + свечение от центра
      const k = 1 - d / r;
      let c = lerpColor(0x1c1418, lerpColor(elColor, 0x1c1418, 0.35), Math.min(1, k * 1.6));
      if (Pix.bayer(px, py) < k * 0.6) c = lerpColor(c, glowHot, 0.35);
      if (y < 0 && d > r - 2) c = 0x0c080a; // внутренняя тень у верхней кромки
      p.px(px, py, c);
    } else if (d < r + 1) p.px(px, py, y < 0 ? STONE.outline : shade(STONE.faceLight, 0.25));
    else if (d < r + 2 && y > 0) p.px(px, py, shade(STONE.faceLight, 0.1), 0.6);
  }
  if (!outerRays) return;
  // вырезанные лучи-насечки, светятся цветом стихии
  for (let a = 0; a < 8; a++) {
    const t = (a / 8) * Math.PI * 2 + Math.PI / 8;
    const len = a % 2 === 0 ? 3 : 2;
    for (let k = 0; k < len; k++) {
      const px = Math.round(cx - 0.5 + Math.cos(t) * (r + 3 + k)), py = Math.round(cy - 0.5 + Math.sin(t) * (r + 3 + k));
      p.px(px, py, STONE.groove);
      p.px(px, py, elColor, 0.55);
    }
  }
}

/**
 * Лицевая сторона руны 56×84 — каменная табличка «Огонь и камень» (v0.8). Раскладка CARD_LAYOUT прежняя:
 * эмалевая плашка Силы цвета стихии → гнездо со светящимся знаком → подпись стихии на светлом камне →
 * вырезанная строка свойства → тёмная сланцевая лента имени. Текст рисует ui/views.ts.
 */
function cardFace(scene: Phaser.Scene, key: string, elColor: number): void {
  canvasTexture(scene, key, CARD_W, CARD_H, (p) => {
    const W = CARD_W, H = CARD_H, L = CARD_LAYOUT;
    stoneTablet(p, W, H, elColor, key.length * 7 + elColor % 97);
    powerPlaque(p, 6, L.headerTop + 2, W - 12, L.headerH - 2, elColor);
    runeSocket(p, W / 2, L.socketY, L.socketR, elColor);
    // светлая шлифованная полоса под подписью стихии (контраст тёмных чернил)
    p.rect(8, L.captionY - 5, W - 16, 9, shade(STONE.faceLight, 0.12), 0.55);
    // строка свойства: двойной вырезанный желобок
    p.rect(8, L.propY - 6, W - 16, 1, STONE.groove); p.rect(8, L.propY - 5, W - 16, 1, shade(STONE.faceLight, 0.2));
    p.rect(8, L.propY + 5, W - 16, 1, STONE.groove); p.rect(8, L.propY + 6, W - 16, 1, shade(STONE.faceLight, 0.2));
    // лента имени: утопленная сланцевая вставка
    const rib = lerpColor(lerpColor(elColor, 0x2a1a14, 0.55), 0x14100e, 0.45);
    carveRect(p, 5, L.ribbonTop - 1, W - 10, L.ribbonH + 2);
    p.rect(6, L.ribbonTop, W - 12, L.ribbonH, rib);
    p.rect(6, L.ribbonTop, W - 12, 1, shade(rib, 0.25));
    p.rect(6, L.ribbonTop + L.ribbonH - 1, W - 12, 1, shade(rib, -0.3));
    // угольки-заклёпки по углам ленты
    for (const x of [7, W - 8]) { p.px(x, L.ribbonTop + 5, shade(elColor, 0.3)); p.px(x, L.ribbonTop + 6, elColor); }
  });
}

/** Мини-руна 40×52 для выбора из колоды: та же табличка, плашка Силы + гнездо знака (текст рисует ui/views.ts). */
function miniCardFace(scene: Phaser.Scene, key: string, elColor: number): void {
  canvasTexture(scene, key, MINI_W, MINI_H, (p) => {
    const W = MINI_W;
    stoneTablet(p, W, MINI_H, elColor, key.length * 5 + elColor % 89);
    powerPlaque(p, 6, 6, W - 12, 17, elColor);
    runeSocket(p, W / 2, 37, 9, elColor, false);
  });
}

/** Рамка редкости для слота заклинания (2 px цвета редкости + светлые уголки). Кэш по цвету. */
export function slotFrameTexture(scene: Phaser.Scene, color: number): string {
  const key = `slot-frame-${color.toString(16)}`;
  if (scene.textures.exists(key)) return key;
  canvasTexture(scene, key, SLOT, SLOT, (p) => {
    const n = SLOT;
    p.rect(2, 2, n - 4, 2, color); p.rect(2, n - 4, n - 4, 2, color);
    p.rect(2, 2, 2, n - 4, color); p.rect(n - 4, 2, 2, n - 4, color);
    p.rect(2, 2, n - 4, 1, shade(color, 0.45)); p.rect(2, 2, 1, n - 4, shade(color, 0.3));
    p.rect(4, 4, n - 8, 1, shade(color, -0.45), 0.8);
    for (const [x, y] of [[2, 2], [n - 4, 2], [2, n - 4], [n - 4, n - 4]]) p.rect(x, y, 2, 2, shade(color, 0.6));
  });
  return key;
}

function cardBack(scene: Phaser.Scene): void {
  canvasTexture(scene, 'card-back', CARD_W, CARD_H, (p) => {
    const W = CARD_W, H = CARD_H;
    // тёмная базальтовая табличка с вырезанным гербом тропы (полумесяц и глаз), прожилки тлеющих углей
    stoneTablet(p, W, H, 0x3a2440, 77);
    for (let y = 6; y < H - 6; y++) for (let x = 6; x < W - 6; x++) {
      const c = lerpColor(0x2e2630, 0x4a2a44, Pix.bayer(x, y) < y / H ? 0.6 : 0.2);
      p.px(x, y, c);
    }
    for (let y = 8; y < H - 8; y += 4) for (let x = 8 + ((y / 4) % 2) * 2; x < W - 8; x += 4) p.px(x, y, 0x241c26);
    const cx = W / 2, cy = H / 2;
    p.circle(cx, cy, 11, STONE.outline);
    p.circle(cx, cy, 10, CARD_COLORS.goldDark);
    p.circle(cx, cy, 9, CARD_COLORS.gold);
    p.circle(cx + 3, cy - 2, 9, 0x2e2630);
    p.circle(cx - 4, cy + 2, 2, 0xffe8a0);
    // тлеющие прожилки
    p.line(8, 12, 16, 20, 0xc0502a); p.line(W - 9, H - 14, W - 16, H - 22, 0xc0502a); p.px(16, 20, 0xffa040); p.px(W - 16, H - 22, 0xffa040);
  });
}

/** Рамка панели нужного размера (кэш по ключу). light: пергамент + дерево; dark: сланец + фиолетовое железо. */
export function frameTexture(scene: Phaser.Scene, w: number, h: number, style: 'light' | 'dark'): string {
  const key = `frame-${style}-${w}x${h}`;
  if (scene.textures.exists(key)) return key;
  const light = style === 'light';
  const border = light ? 0x5a3418 : 0x3a2450;
  const borderHi = light ? 0x9a6a3a : 0x7a4a9a;
  const fillTop = light ? 0xf6e8c8 : 0x302438;
  const fillBot = light ? 0xe4cc9c : 0x1e1626;
  const corner = light ? 0xd8a830 : 0xb060ff;
  canvasTexture(scene, key, w, h, (p) => {
    p.rect(2, 0, w - 4, h, 0x120a0e); p.rect(0, 2, w, h - 4, 0x120a0e); p.rect(1, 1, w - 2, h - 2, 0x120a0e);
    p.rect(2, 2, w - 4, h - 4, border);
    p.rect(2, 2, w - 4, 1, borderHi); p.rect(2, 2, 1, h - 4, borderHi);
    p.rect(4, 4, w - 8, h - 8, 0x120a0e);
    p.ditherV(5, 5, w - 10, h - 10, fillTop, fillBot);
    if (light) for (let i = 0; i < (w * h) / 60; i++) p.px(5 + ((i * 37) % (w - 10)), 5 + ((i * 53 + i * i) % (h - 10)), shade(fillBot, -0.06), 0.6);
    for (const [x, y] of [[2, 2], [w - 6, 2], [2, h - 6], [w - 6, h - 6]]) {
      p.rect(x, y, 4, 4, 0x120a0e); p.rect(x + 1, y + 1, 2, 2, corner); p.px(x + 1, y + 1, shade(corner, 0.5));
    }
  });
  return key;
}

/** Текстура кнопки (выпуклая плашка с фаской). */
export function buttonTexture(scene: Phaser.Scene, w: number, h: number, color: number): string {
  const key = `btn-${color.toString(16)}-${w}x${h}`;
  if (scene.textures.exists(key)) return key;
  canvasTexture(scene, key, w, h + 3, (p) => {
    p.rect(2, 3, w - 4, h, 0x000000, 0.45); p.rect(0, 5, w, h - 4, 0x000000, 0.45);
    p.rect(2, 0, w - 4, h, 0x120a0e); p.rect(0, 2, w, h - 4, 0x120a0e); p.rect(1, 1, w - 2, h - 2, 0x120a0e);
    p.ditherV(2, 2, w - 4, h - 4, shade(color, 0.18), shade(color, -0.18));
    p.rect(2, 2, w - 4, 1, shade(color, 0.45));
    p.rect(2, h - 3, w - 4, 1, shade(color, -0.4));
    p.px(3, 3, shade(color, 0.6)); p.px(w - 4, 3, shade(color, 0.3));
  });
  return key;
}
