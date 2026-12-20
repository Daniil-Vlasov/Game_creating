/* Карты пикселей руны (арт v2). Карта 56×84 на экране = 28×42 пикселей арта в ×2 — тот же размер пикселя,
 * что у медальонов меток, костра и свитка. '.' — прозрачный пиксель. Правьте пиксели прямо здесь. */
import { COIN, MARK_GLYPH, MARK_PAL, markCoin, type MarkId } from './markMaps';
import { lerpColor } from './palette';

/**
 * Лицо руны 28×42: оправа цвета редкости (B свет / b база / k тень, o — контур), эмалевая плашка Силы цвета стихии
 * (q свет / p / r тень), каменная табличка (S / s / t), гнездо M 16×16 под медальон стихии (как метка на враге),
 * светлая полоса L под свойство руны (стихию называет медальон), сланцевая лента имени (N / n / m) с заклёпками e/E.
 * Раскладка в пикселях экрана — CARD_LAYOUT в textures.ts.
 */
export const CARD_FACE: string[] = [
  '.oooooooooooooooooooooooooo.',
  'ooBBBBBBBBBBBBBBBBBBBBBBBBoo',
  'oBbqqqqqqqqqqqqqqqqqqqqqqbko',
  'oBbqpppppppppppppppppppprbko',
  'oBbqpppppppppppppppppppprbko',
  'oBbqpppppppppppppppppppprbko',
  'oBbqpppppppppppppppppppprbko',
  'oBbqpppppppppppppppppppprbko',
  'oBbqpppppppppppppppppppprbko',
  'oBbrrrrrrrrrrrrrrrrrrrrrrbko',
  'oBbsssMMMMMMMMMMMMMMMMsssbko',
  'oBbSSsMMMMMMMMMMMMMMMMSSsbko',
  'oBbstsMMMMMMMMMMMMMMMMsssbko',
  'oBbsstMMMMMMMMMMMMMMMMsssbko',
  'oBbsssMMMMMMMMMMMMMMMMstsbko',
  'oBbsssMMMMMMMMMMMMMMMMsssbko',
  'oBbsssMMMMMMMMMMMMMMMMsssbko',
  'oBbtssMMMMMMMMMMMMMMMMsssbko',
  'oBbsssMMMMMMMMMMMMMMMMsssbko',
  'oBbsssMMMMMMMMMMMMMMMMsstbko',
  'oBbsssMMMMMMMMMMMMMMMMsssbko',
  'oBbstsMMMMMMMMMMMMMMMMsssbko',
  'oBbsssMMMMMMMMMMMMMMMMsssbko',
  'oBbsssMMMMMMMMMMMMMMMMstsbko',
  'oBbsssMMMMMMMMMMMMMMMMtssbko',
  'oBbsssMMMMMMMMMMMMMMMMsssbko',
  'oBbsSSSSSSSSSSSSSSSSSSSSsbko',
  'oBbsLLLLLLLLLLLLLLLLLLLLsbko',
  'oBbsLLLLLLLLLLLLLLLLLLLLsbko',
  'oBbsLLLLLLLLLLLLLLLLLLLLsbko',
  'oBbsLLLLLLLLLLLLLLLLLLLLsbko',
  'oBbsLLLLLLLLLLLLLLLLLLLLsbko',
  'oBbssssssssssssssssssssssbko',
  'oBbttttttttttttttttttttttbko',
  'oBbNNNNNNNNNNNNNNNNNNNNNNbko',
  'oBbnnnnnnnnnnnnnnnnnnnnnnbko',
  'oBbnennnnnnnnnnnnnnnnnnenbko',
  'oBbnEnnnnnnnnnnnnnnnnnnEnbko',
  'oBbnnnnnnnnnnnnnnnnnnnnnnbko',
  'oBbmmmmmmmmmmmmmmmmmmmmmmbko',
  'ookkkkkkkkkkkkkkkkkkkkkkkkoo',
  '.oooooooooooooooooooooooooo.',
];

/** Меч (руна Атаки: Огонь, Воздух) и щит (руна Защиты: Земля, Вода) — бирка у медальона. */
export const AFF_SWORD: string[] = [
  '..oo..',
  '.owvo.',
  '.owvo.',
  '.owvo.',
  '.owvo.',
  'oohhoo',
  'ohhhho',
  '.oxxo.',
  '.ohho.',
  '..oo..',
];
export const AFF_SHIELD: string[] = [
  'oooooo',
  'owwwvo',
  'owhwvo',
  'ohhhvo',
  'owhvvo',
  '.owvo.',
  '.ovvo.',
  '..oo..',
];

/** Мини-руна 20×26 (выбор из колоды, 40×52 на экране): оправа, плашка Силы, знак стихии без оправы. */
export const MINI_FACE: string[] = [
  '.oooooooooooooooooo.',
  'ooBBBBBBBBBBBBBBBBoo',
  'oBqqqqqqqqqqqqqqqqko',
  'oBqppppppppppppppqko',
  'oBqppppppppppppppqko',
  'oBqppppppppppppppqko',
  'oBqppppppppppppppqko',
  'oBqppppppppppppppqko',
  'oBqppppppppppppppqko',
  'oBrrrrrrrrrrrrrrrrko',
  'oBsSSSSSSSSSSSSSSsko',
  'oBssGGGGGGGGGGGGssko',
  'oBssGGGGGGGGGGGGssko',
  'oBtsGGGGGGGGGGGGssko',
  'oBssGGGGGGGGGGGGssko',
  'oBssGGGGGGGGGGGGstko',
  'oBssGGGGGGGGGGGGssko',
  'oBssGGGGGGGGGGGGssko',
  'oBssGGGGGGGGGGGGssko',
  'oBssGGGGGGGGGGGGssko',
  'oBssGGGGGGGGGGGGtsko',
  'oBssGGGGGGGGGGGGssko',
  'oBssGGGGGGGGGGGGssko',
  'oBttttttttttttttttko',
  'ookkkkkkkkkkkkkkkkoo',
  '.oooooooooooooooooo.',
];

const MARK_OF: Record<string, MarkId> = { fire: 'heat', air: 'draft', earth: 'dust', water: 'damp' };

/** Эмаль плашки Силы по стихиям: [свет, база, тень]. */
export const PLAQUE: Record<string, [number, number, number]> = {
  fire: [0xe07050, 0xb83a24, 0x7a2014],
  air: [0x8ac4dc, 0x3e84ac, 0x24527a],
  earth: [0xc09456, 0x86602e, 0x54391a],
  water: [0x6a9ae8, 0x2a5ab0, 0x163a78],
};
const STONE = { S: 0xe4d6bc, s: 0xc4b094, t: 0x8e7a62, L: 0xf0e6d0, N: 0x5a463e, n: 0x3a2a26, m: 0x1e1612, e: 0x6a5048, E: 0x2a1e1a, o: 0x140c0a };
const AFF = { w: 0xe8eef4, v: 0x8a98a8, h: 0xd8a830, x: 0x5a3a1a };

/** Оправа редкости из цвета редкости: свет / база / тень. */
export function rarityFrame(color: number): { B: number; b: number; k: number } {
  return { B: lerpColor(color, 0xffffff, 0.22), b: color, k: lerpColor(color, 0x0a0608, 0.45) };
}

/** Лицо руны стихии el в оправе цвета rarityColor: { rows, pal }. */
export function cardFaceMap(el: string, rarityColor: number): { rows: string[]; pal: Record<string, number> } {
  const id = MARK_OF[el] ?? 'heat';
  const coin = markCoin(id);
  const atk = el === 'fire' || el === 'air';
  const aff = atk ? AFF_SWORD : AFF_SHIELD;
  const ax = 20, ay = atk ? 17 : 19;
  const rows = CARD_FACE.map((row, y) => [...row].map((ch, x) => {
    const fy = y - ay, fx = x - ax;
    if (fy >= 0 && fy < aff.length && fx >= 0 && fx < aff[0].length && aff[fy][fx] !== '.') return 'A' + aff[fy][fx];
    if (ch === 'M') { const c = coin[y - 10][x - 6]; return c === '.' ? 's' : 'C' + c; }
    return ch;
  }));
  // двухсимвольные коды (A* — бирка, C* — медальон) → односимвольные палитровые ключи
  const pal: Record<string, number> = { ...STONE, ...rarityFrame(rarityColor) };
  const [q, p, r] = PLAQUE[el] ?? PLAQUE.fire;
  Object.assign(pal, { q, p, r });
  const keyMap: Record<string, string> = {};
  const free = 'ABCDFGHIJKOPQRTUVWXYZacdfgijluvwxyz0123456789';
  let fi = 0;
  const out = rows.map((r2) => r2.map((ch) => {
    if (ch.length === 1) return ch;
    if (!keyMap[ch]) {
      const k = free[fi++];
      keyMap[ch] = k;
      pal[k] = ch[0] === 'A' ? (AFF as Record<string, number>)[ch[1]] ?? STONE.o : (MARK_PAL[id] as Record<string, number>)[ch[1]];
    }
    return keyMap[ch];
  }).join(''));
  return { rows: out, pal };
}

/** Мини-руна: плашка + знак стихии 12×12 на камне. */
export function miniFaceMap(el: string, rarityColor: number): { rows: string[]; pal: Record<string, number> } {
  const id = MARK_OF[el] ?? 'heat';
  const g = MARK_GLYPH[id];
  const pal: Record<string, number> = { ...STONE, ...rarityFrame(rarityColor) };
  const [q, p, r] = PLAQUE[el] ?? PLAQUE.fire;
  Object.assign(pal, { q, p, r });
  const gp = MARK_PAL[id];
  Object.assign(pal, { 1: gp[1], 2: gp[2], 3: gp[3], 4: gp[4] });
  const rows = MINI_FACE.map((row, y) => [...row].map((ch, x) => {
    if (ch !== 'G') return ch;
    const c = g[y - 11]?.[x - 4] ?? '.';
    return c === '.' ? 's' : c;
  }).join(''));
  return { rows, pal };
}


/** Камень цены в энергии 8×8 (цифру рисует ui/views.ts). */
export const CARD_GEM: string[] = [
  '..oooo..',
  '.ohhbbo.',
  'ohbbbbdo',
  'obbbbbdo',
  'obbbbbdo',
  'obbbbddo',
  '.oddddo.',
  '..oooo..',
];
export const CARD_GEM_PAL: Record<string, number> = { o: 0x0e0a14, h: 0x9ad4f8, b: 0x3a86c8, d: 0x1e4a80 };

/** Знак рубашки 12×12: полумесяц тропы. */
const MOON: string[] = [
  '....3333....',
  '..3344......',
  '.344........',
  '.34.........',
  '344.........',
  '34..........',
  '34..........',
  '344.........',
  '.34.........',
  '.344........',
  '..3344......',
  '....3333....',
];

/** Рубашка руны 28×42: тёмно-лиловая оправа, сланец с врезанной рамкой, медальон с полумесяцем. */
export const CARD_BACK: { rows: string[]; pal: Record<string, number> } = (() => {
  const rows = CARD_FACE.map((row, y) => [...row].map((ch, x) => {
    if ('oBbk'.includes(ch)) return ch;
    const iy = y - 13, ix = x - 6;
    if (iy >= 0 && iy < 16 && ix >= 0 && ix < 16) {
      const c = COIN[iy][ix];
      if (c !== '.') {
        const g = iy >= 2 && iy < 14 && ix >= 2 && ix < 14 ? MOON[iy - 2][ix - 2] : '.';
        return g !== '.' && (c === 'e' || c === 'd') ? g : c === 'o' ? 'o' : c;
      }
    }
    const inner = x === 5 || x === 22 || y === 5 || y === 36;
    const inBox = x >= 5 && x <= 22 && y >= 5 && y <= 36;
    return inner && inBox ? 'N' : 'n';
  }).join(''));
  return {
    rows,
    pal: {
      o: 0x120a14, B: 0x8a6aa0, b: 0x5a3a70, k: 0x2a1a38, n: 0x2a2030, N: 0x4a3a56,
      h: 0x9a7ab0, r: 0x6a4a80, R: 0x3a2450, d: 0x140e18, e: 0x1e1626, 3: 0xffe08a, 4: 0xc89a3a,
    },
  };
})();
