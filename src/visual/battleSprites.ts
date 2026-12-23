import { boar, drowned, raven, robber, toad } from './mobSprites';
import { deepSprites } from './deepMobs';
import { coalGiant } from './coalGiant';
import { lerpColor } from './palette';
import { Raster, ramp } from './spriteKit';

/**
 * Спрайты боя «из-за спины героя»: герой со спины (hero-back) и враги в анфас (enemy-*).
 * Рисуются процедурно на Raster (свет сверху-слева, рамп из 5 тонов, 1px обводка);
 * финальные PNG подменят их с теми же ключами и размерами (docs/ASSETS.md).
 */

export interface SpriteArt {
  key: string;
  raster: Raster;
}

const P = (base: number) => ramp(base);
const GOLD = P(0xd8a830);
const STEEL = P(0xb8c0cc);

/** Тёплый отсвет справа (фонарь героя / огонь) на крайних пикселях каждой строки. */
export function rimRight(r: Raster, y0: number, y1: number, warm: number, k: number, minX = 0): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = r.w - 1; x >= minX; x--) {
      if (!r.has(x, y)) continue;
      r.set(x, y, lerpColor(r.get(x, y), warm, k));
      if (r.has(x - 1, y)) r.set(x - 1, y, lerpColor(r.get(x - 1, y), warm, k * 0.45));
      break;
    }
  }
}

// ------------------------------------------------------------------ герой со спины

/** lit = false — фонарь пуст: тёмное стекло, красный уголёк, тёплого отсвета на плаще нет.
 * Герой со спины: капюшон, наплечная пелерина, плащ, тёмно-синий шарф, фонарь в правой руке. 36×46 (+обводка). */
export function heroBack(lit = true): SpriteArt {
  const r = new Raster(36, 46);
  // плащ и пелерина — бирюзовые, блики холодные (иначе тёплый свет «сереет» ткань)
  const cloak = ramp(0x2a4e62, 0x8ad0d0, 0x140a2a);
  const mantle = ramp(0x3a6c78, 0xa8e0d0, 0x140a2a);
  const scarf = ramp(0x2a3a92, 0x90a8f0, 0x0c0828); // тёмно-синий: красный издалека читался бородой
  const leather = P(0x6a4426);
  const glass = lit ? [0xff9a30, 0xffd060, 0xfff2b0, 0xffffff] as const : [0xc84a20, 0x2a2230, 0x3a2c38, 0x4a3440] as const;

  // плащ (низ скрыт краем стола)
  r.poly([[6, 15], [26, 15], [28, 28], [31, 45], [1, 45], [4, 28]], cloak, { round: 0.95 });
  // складки плаща: тёмная борозда + светлый край слева
  for (const [fx, spread] of [[9, -0.18], [15, 0.02], [21, 0.2]] as const) {
    for (let y = 23; y < 46; y++) {
      const x = Math.round(fx + (y - 23) * spread);
      r.paint(x, y, cloak[0]);
      r.paint(x - 1, y, cloak[y % 5 === 0 ? 2 : 3]);
    }
  }
  // ремень сумки по диагонали и сумка на левом бедре
  for (let t = 0; t <= 1; t += 0.02) {
    const x = Math.round(25 - t * 19), y = Math.round(20 + t * 13);
    r.paint(x, y, leather[2]);
    r.paint(x, y + 1, leather[1]);
    r.paint(x, y - 1, leather[3]);
  }
  r.ellipse(6.5, 34.5, 3.2, 3, leather);
  r.rect(4, 32, 6, 1, leather[1]);
  r.set(6, 33, GOLD[3]);
  // правый рукав (вниз-вбок, к фонарю)
  r.poly([[23, 17], [28, 16], [32, 22], [30, 24], [26, 22]], mantle, { round: 0.7, bias: -0.06 });
  // пелерина на плечах
  r.poly([[9, 11], [23, 11], [28, 17], [26.5, 21], [21, 22], [16, 23], [11, 22], [5.5, 21], [4, 17]], mantle, { round: 0.95 });
  // кромка пелерины: тёмный подгиб с фестонами
  for (let x = 4; x <= 28; x++) {
    let y = 23;
    while (y > 10 && !r.has(x, y)) y--;
    if (y > 15) { r.paint(x, y, mantle[0]); if (x % 3 === 0) r.paint(x, y - 1, mantle[1]); }
  }
  // шарф вокруг шеи
  r.poly([[8.5, 11.5], [23.5, 11.5], [24.5, 15.5], [7.5, 15.5]], scarf, { round: 0.9 });
  for (let x = 9; x <= 23; x += 3) r.paint(x, 13, scarf[1]);
  // капюшон: «капля» с острым концом
  r.poly([[15.5, -0.4], [19.5, 1.2], [22.5, 4.5], [23.2, 9], [21.8, 13], [16, 14.2], [10.2, 13], [8.8, 9], [9.5, 4.5], [12, 1.2]], cloak, { round: 1, bias: 0.06 });
  // шов капюшона и складка у шеи
  for (let y = 1; y <= 13; y++) r.paint(16, y, y < 4 ? cloak[2] : cloak[1]);
  for (let y = 4; y <= 12; y++) r.paint(15, y, cloak[3]);
  for (let x = 11; x <= 21; x++) r.paint(x, 13, cloak[0]);
  // хвост шарфа — по спине слева, развевается
  r.poly([[10, 13], [14, 13], [13.5, 19], [14.5, 25], [12.5, 27], [11, 25], [9.5, 19]], scarf, { round: 0.8, bias: 0.05 });
  r.set(11, 28, scarf[1]); r.set(13, 28, scarf[1]);
  for (let y = 15; y <= 25; y += 3) r.paint(12, y, scarf[1]);
  // кисть и фонарь
  r.ellipse(30.5, 23.5, 1.8, 1.8, leather);
  const lx = 28, ly = 26;
  r.set(30, ly - 1, GOLD[1]); r.set(31, ly - 1, GOLD[2]);
  r.rect(lx + 1, ly, 3, 1, GOLD[3]);
  r.rect(lx, ly + 1, 5, 1, GOLD[2]); r.set(lx, ly + 1, GOLD[3]);
  for (let y = ly + 2; y <= ly + 6; y++) {
    r.set(lx, y, GOLD[1]); r.set(lx + 4, y, GOLD[0]);
    for (let x = lx + 1; x <= lx + 3; x++) {
      const edge = y === ly + 2 || y === ly + 6;
      r.set(x, y, edge ? glass[1] : x === lx + 2 ? (y === ly + 4 ? glass[3] : glass[2]) : glass[1]);
    }
  }
  r.set(lx + 2, ly + 6, glass[0]);
  if (!lit) r.set(lx + 2, ly + 5, 0x7a2a1c);
  r.rect(lx, ly + 7, 5, 1, GOLD[2]); r.set(lx, ly + 7, GOLD[3]);
  r.rect(lx + 1, ly + 8, 3, 1, GOLD[0]);
  // тёплый отсвет фонаря на правом боку плаща и капюшона
  if (lit) {
    rimRight(r, 4, 13, 0xffb050, 0.35, 12);
    rimRight(r, 16, 40, 0xffb050, 0.5, 14);
  }
  return { key: lit ? 'hero-back' : 'hero-back-off', raster: r.outlined() };
}

// ------------------------------------------------------------------ враги в анфас

function slime(): Raster {
  const r = new Raster(34, 25);
  const g = P(0x5abc5a);
  const leaf = P(0x8ad050);
  // лужица-основание и тело-купол
  r.ellipse(17, 21.5, 16.5, 3.2, P(0x3a8a48), { noHi: true });
  r.ellipse(17, 14.5, 16, 12.5, g, { clip: (_x, y) => y <= 21 });
  // мутное ядро и пузырьки
  r.ellipse(17.5, 17.5, 9, 4.5, lerpColor(g[1], g[2], 0.5), { clip: (x, y) => r.has(x, y) });
  for (const [bx, by] of [[9, 19], [26, 18], [22, 15], [12, 16]] as const) { r.paint(bx, by, g[3]); r.paint(bx + 1, by + 1, g[1]); }
  // блики (влажный глянец)
  r.ellipse(9.5, 7.5, 3.2, 2, g[4]);
  r.set(14, 5, g[4]); r.set(15, 5, g[4]); r.set(6, 11, g[4]); r.set(5, 13, g[3]);
  // глаза: чёрные, с бликами и злыми бровями
  for (const ex of [11, 23]) {
    r.ellipse(ex, 13, 2.6, 3.2, 0x141c14);
    r.set(ex - 1, 11, 0xffffff); r.set(ex - 2, 11, 0xffffff); r.set(ex - 1, 12, 0xffffff);
    r.set(ex + 1, 15, 0x6a8a6a);
  }
  r.line(7, 8, 13, 10, g[0]); r.line(7, 9, 12, 10, g[0]);
  r.line(27, 8, 21, 10, g[0]); r.line(27, 9, 22, 10, g[0]);
  // пасть с клыками
  r.line(12, 18, 22, 18, 0x1a2a1a);
  r.set(11, 17, 0x1a2a1a); r.set(23, 17, 0x1a2a1a);
  r.rect(14, 19, 7, 1, 0x5a1a24);
  r.set(13, 19, 0x1a2a1a); r.set(21, 19, 0x1a2a1a);
  for (const fx of [14, 20]) r.set(fx, 19, 0xf0f4e0);
  r.set(17, 19, 0xf0f4e0);
  // росток на макушке
  r.line(17, 3, 17, 1, leaf[0]);
  r.ellipse(14.8, 1.2, 2.2, 1.2, leaf);
  r.ellipse(19.5, 0.9, 2.4, 1.1, leaf);
  // капли по бокам
  r.ellipse(2, 21, 1.4, 1.6, g); r.ellipse(32.2, 20.5, 1.2, 1.4, g);
  return r;
}

function goblin(): Raster {
  const r = new Raster(30, 32);
  const skin = P(0x7aa04a);
  const vest = P(0x7a4a2a);
  const pants = P(0x4a3a30);
  // ноги и ступни
  r.poly([[10, 25], [14, 25], [13.5, 30], [10, 30]], pants);
  r.poly([[16, 25], [20, 25], [20, 30], [16.5, 30]], pants, { bias: -0.08 });
  r.ellipse(11.5, 30.6, 2.8, 1.3, skin, { noHi: true });
  r.ellipse(18.5, 30.6, 2.8, 1.3, skin, { noHi: true, bias: -0.08 });
  // левая рука (висит), правая — с кинжалом
  r.poly([[8, 16], [10, 17], [7.5, 24], [5, 23.5]], skin);
  r.ellipse(6, 24.5, 1.8, 1.6, skin);
  r.poly([[20, 17], [22, 16], [26, 21], [24, 23]], skin, { bias: -0.05 });
  r.ellipse(25.2, 22.5, 1.8, 1.6, skin);
  // кинжал клинком вверх
  r.rect(23, 21, 5, 1, GOLD[2]); r.set(23, 21, GOLD[3]);
  for (let y = 13; y <= 20; y++) { r.set(25, y, STEEL[y < 15 ? 4 : 3]); r.set(26, y, STEEL[1]); }
  r.set(25, 12, STEEL[4]);
  // торс: кожаная жилетка с ремнём и пряжкой
  r.poly([[9, 15], [21, 15], [23, 25], [7, 25]], vest, { round: 0.9 });
  r.poly([[13, 15], [17, 15], [15, 20]], skin, { bias: -0.15 });
  for (let y = 17; y <= 22; y += 2) { r.paint(11, y, vest[0]); r.paint(19, y, vest[0]); }
  r.rect(8, 23, 15, 1, 0x3a2414);
  r.rect(14, 22, 3, 3, GOLD[2]); r.set(14, 22, GOLD[4]); r.set(15, 23, 0x3a2414);
  for (let x = 8; x <= 22; x += 3) { r.set(x, 25, vest[1]); r.set(x + 1, 26, vest[0]); }
  // уши-лопухи
  r.poly([[9.5, 6.5], [0, 3.5], [2, 7], [9.5, 11]], skin, { round: 0.5 });
  r.poly([[20.5, 6.5], [30, 3.5], [28, 7], [20.5, 11]], skin, { round: 0.5, bias: -0.06 });
  r.line(3, 6, 8, 8, skin[0]); r.line(27, 6, 22, 8, skin[0]);
  r.set(4, 6, 0xb06a6a); r.set(26, 6, 0xb06a6a);
  // голова
  r.ellipse(15, 9, 7, 6.6, skin);
  // хохолок
  for (const [hx, hh] of [[12, 2], [14, 3], [16, 3], [18, 2]] as const) for (let k = 0; k < hh; k++) r.set(hx + (k === hh - 1 ? 1 : 0), 3 - k, 0x2a2a1a);
  // брови, глаза-фонари с вертикальным зрачком
  r.line(9, 7, 13, 8, skin[0]); r.line(21, 7, 17, 8, skin[0]);
  for (const ex of [11.5, 18.5]) {
    r.ellipse(ex, 9.3, 1.9, 1.4, 0xffd030);
    r.set(Math.floor(ex), 9, 0x1a1008); r.set(Math.floor(ex), 10, 0x1a1008);
    r.set(Math.floor(ex) - 1, 8, 0xfff8c0);
  }
  // нос крючком
  r.ellipse(15, 11.3, 1.3, 1.9, skin, { bias: 0.08 });
  r.set(14, 13, skin[0]); r.set(16, 13, skin[0]);
  // ухмылка с клыками
  r.rect(11, 14, 9, 1, 0x3a1010);
  r.set(10, 13, 0x3a1010); r.set(20, 13, 0x3a1010);
  for (let x = 12; x <= 18; x += 2) r.set(x, 14, 0xf0f0e0);
  r.set(11, 13, 0xf0f0e0); r.set(19, 13, 0xf0f0e0);
  // бородавка
  r.set(19, 6, skin[1]);
  return r;
}

function wolf(): Raster {
  const r = new Raster(36, 30);
  const fur = P(0x52526e);
  const pale = P(0x8a8aa6);
  // задние лапы-бёдра по бокам (пригнулся перед прыжком)
  r.ellipse(8, 25.5, 4, 3.2, fur, { bias: -0.3, noHi: true });
  r.ellipse(28, 25.5, 4, 3.2, fur, { bias: -0.3, noHi: true });
  // плечи
  r.ellipse(18, 20.5, 12, 6.5, fur, { bias: -0.05 });
  // передние лапы
  for (const [x0, b] of [[11, 0], [21, -0.06]] as const) {
    r.poly([[x0, 21], [x0 + 4, 21], [x0 + 4, 28], [x0, 28]], fur, { bias: b });
    r.ellipse(x0 + 2, 28.6, 2.9, 1.4, pale, { noHi: true });
    r.set(x0 + 1, 28, pale[0]); r.set(x0 + 3, 28, pale[0]);
  }
  // грудной воротник
  r.poly([[10.5, 16.5], [25.5, 16.5], [26, 22], [23, 21], [21, 25], [18, 22], [15, 25], [13, 21], [10, 22]], pale, { round: 0.9 });
  // уши
  r.poly([[9, 9], [9.5, 0], [15.5, 4]], fur);
  r.poly([[27, 9], [26.5, 0], [20.5, 4]], fur, { bias: -0.06 });
  r.poly([[10.5, 7], [10.8, 2.5], [13.8, 4.8]], 0x8a5a6a);
  r.poly([[25.5, 7], [25.2, 2.5], [22.2, 4.8]], 0x6a4a5a);
  // голова и щёки-вихры
  r.ellipse(18, 10, 9, 7.8, fur);
  r.poly([[10.5, 8], [4.5, 13], [8, 13.5], [6, 17], [12, 16]], fur, { round: 0.4, bias: 0.04 });
  r.poly([[25.5, 8], [31.5, 13], [28, 13.5], [30, 17], [24, 16]], fur, { round: 0.4, bias: -0.1 });
  // светлая морда
  r.ellipse(18, 15, 4.6, 4, pale);
  r.poly([[16.5, 6], [19.5, 6], [20, 12], [16, 12]], pale, { bias: 0.05 });
  // нос с бликом
  r.ellipse(18, 12.4, 1.8, 1.1, 0x14141e);
  r.set(17, 12, 0x6a6a80);
  // оскал: пасть и клыки
  r.ellipse(18, 17.2, 3.3, 1.7, 0x5a0a14);
  r.rect(16, 16, 5, 1, 0xa02030);
  r.set(15, 16, 0xf4f0e8); r.set(15, 17, 0xf4f0e8); r.set(21, 16, 0xf4f0e8); r.set(21, 17, 0xf4f0e8);
  r.set(16, 18, 0xf4f0e8); r.set(20, 18, 0xf4f0e8); r.set(18, 16, 0xd8d0c8);
  // морщины оскала
  r.set(16, 14, pale[0]); r.set(20, 14, pale[0]); r.set(15, 13, pale[1]); r.set(21, 13, pale[1]);
  // глаза: жёлтые, с хищным наклоном
  for (const [ex, dir] of [[13.5, 1], [22.5, -1]] as const) {
    r.ellipse(ex, 9.5, 1.9, 1.1, 0xffe040);
    r.set(Math.round(ex - 0.5), 9, 0x1a1010);
    r.set(Math.round(ex - 0.5) - dir, 8, 0xfff8c0);
    r.line(ex - 2 * dir, 7, ex + 1 * dir, 8, fur[0]);
  }
  return r;
}

function wraith(): Raster {
  const r = new Raster(30, 32);
  const shroud = P(0x5a6a8a);
  const robe = P(0x46546e);
  const bone = P(0xc8d0dc);
  const eye = 0x60f0ff;
  // рукава, распахнутые в стороны, с костлявыми когтями
  r.poly([[8, 16], [1.5, 19.5], [0, 23], [3, 23.5], [9.5, 21]], robe, { round: 0.5 });
  r.poly([[22, 16], [28.5, 19.5], [30, 23], [27, 23.5], [20.5, 21]], robe, { round: 0.5, bias: -0.08 });
  for (const [hx, s] of [[1, 1], [28, -1]] as const) {
    r.set(hx, 24, bone[3]); r.set(hx, 25, bone[2]); r.set(hx + s, 25, bone[2]); r.set(hx + s, 26, bone[1]);
    r.set(hx + 2 * s, 24, bone[2]); r.set(hx + 2 * s, 25, bone[1]); r.set(hx - s, 24, bone[2]);
  }
  // балахон с рваным подолом
  r.poly([[7, 15], [23, 15], [26, 25], [24.5, 31], [21.5, 27.5], [19, 31.5], [16, 27], [13, 31.5], [10, 27.5], [6, 31], [4, 25]], robe, { round: 0.9 });
  for (const fx of [11, 15, 19]) for (let y = 19; y < 28; y++) r.paint(fx + (y > 24 ? 1 : 0), y, robe[1]);
  // капюшон
  r.poly([[15, 0], [22.5, 5.5], [25, 13], [22.5, 20], [7.5, 20], [5, 13], [7.5, 5.5]], shroud, { round: 0.85 });
  // пустота лица и намёк на череп
  r.ellipse(15, 11.5, 5.2, 6.2, 0x0a0c16);
  for (let y = 7; y <= 17; y++) {
    // светлая кромка капюшона
    for (let x = 0; x < 30; x++) if (r.get(x, y) === 0x0a0c16 && !(r.get(x - 1, y) === 0x0a0c16)) { r.set(x - 1, y, shroud[3]); break; }
  }
  r.rect(12, 13, 1, 1, 0x3a4458); r.rect(18, 13, 1, 1, 0x3a4458);
  for (let x = 13; x <= 17; x += 2) r.set(x, 15, 0x8a96a8);
  // глаза-огни
  for (const ex of [12, 17]) {
    r.rect(ex, 10, 2, 2, eye);
    r.set(ex, 10, 0xe0ffff);
    r.set(ex + (ex < 15 ? -1 : 2), 11, 0x2a8aa0);
  }
  // голубые искры-души у подола
  r.set(9, 29, eye); r.set(22, 29, eye); r.set(16, 30, 0x2a8aa0);
  return r;
}

function lich(): Raster {
  const r = new Raster(32, 34);
  const robe = P(0x4a1a5a);
  const dark = P(0x2e1038);
  const bone = P(0xe8e0d0);
  const orb = P(0xb060ff);
  const red = 0xff3050;
  // посох (слева) с фиолетовой сферой в когтях
  for (let y = 6; y <= 33; y++) { r.set(3, y, 0x6a4a2a); r.set(4, y, 0x3a2414); }
  r.set(3, 18, GOLD[3]); r.set(4, 18, GOLD[1]);
  r.ellipse(3.6, 3.6, 3.2, 3.2, orb);
  r.set(2, 2, 0xffffff);
  r.set(0, 5, GOLD[2]); r.set(7, 5, GOLD[1]); r.set(1, 7, GOLD[2]); r.set(6, 7, GOLD[1]);
  // мантия с золотой оторочкой
  r.poly([[7, 15], [25, 15], [28.5, 33.5], [3.5, 33.5]], robe, { round: 0.9 });
  for (let y = 21; y <= 33; y++) { r.paint(15, y, GOLD[3]); r.paint(16, y, GOLD[2]); r.paint(14, y, robe[0]); r.paint(17, y, robe[1]); }
  for (let x = 4; x <= 28; x++) { r.paint(x, 33, GOLD[1]); r.paint(x, 32, x % 3 === 0 ? GOLD[3] : GOLD[2]); }
  for (const fx of [9, 22]) for (let y = 22; y < 32; y++) r.paint(fx + (y > 27 ? (fx < 16 ? -1 : 1) : 0), y, robe[0]);
  // открытая грудь: рёбра и тлеющая душа
  r.ellipse(16, 18.5, 3.8, 3, 0x1a0a20);
  for (const y of [17, 19]) for (let x = 13; x <= 19; x++) if (x !== 16) r.paint(x, y, bone[y === 17 ? 3 : 2]);
  for (let y = 16; y <= 20; y++) r.paint(16, y, bone[2]);
  r.set(15, 18, 0x60ff90); r.set(17, 18, 0x30c060);
  // руки: левая на посохе, правая поднята и творит чары
  r.poly([[7, 16], [9.5, 17.5], [6, 23], [4, 22]], robe, { bias: 0.04 });
  r.ellipse(4.6, 21.8, 1.5, 1.4, bone);
  r.poly([[22.5, 16], [26, 16], [28.5, 11.5], [26, 10.5], [23.5, 13]], robe, { bias: -0.04 });
  r.ellipse(27.4, 10, 1.5, 1.3, bone);
  r.set(26, 8, bone[2]); r.set(27, 7, bone[3]); r.set(28, 8, bone[2]); r.set(29, 9, bone[1]);
  // огонёк чар над ладонью
  r.ellipse(28, 4.4, 2, 2.2, orb);
  r.set(27, 4, 0xffffff); r.set(28, 1, orb[3]); r.set(30, 3, orb[2]); r.set(26, 2, orb[2]);
  // наплечники
  r.ellipse(8, 15.5, 3.8, 2.6, GOLD);
  r.ellipse(24, 15.5, 3.8, 2.6, GOLD, { bias: -0.06 });
  r.set(6, 13, GOLD[3]); r.set(26, 13, GOLD[1]);
  // высокий воротник
  r.poly([[6, 7], [10, 14], [22, 14], [26, 7], [22, 11], [16, 9.5], [10, 11]], dark, { round: 0.6 });
  r.line(6, 7, 10, 13, GOLD[2]); r.line(26, 7, 22, 13, GOLD[1]);
  // череп
  r.ellipse(16, 8.5, 5.2, 5.6, bone);
  r.rect(13, 12, 7, 2, bone[1]);
  for (let x = 13; x <= 19; x += 2) r.set(x, 13, bone[3]);
  r.rect(12, 14, 9, 1, 0x1a0a20);
  // глазницы с красным огнём
  for (const ex of [14, 18]) {
    r.ellipse(ex + 0.5, 8.6, 1.6, 1.4, 0x1a0a14);
    r.set(ex, 8, red); r.set(ex + 1, 8, 0xffa0b0); r.set(ex, 9, 0xa01830);
  }
  r.set(16, 10, 0x1a0a14); r.set(16, 11, 0x3a2a2a); r.set(15, 11, 0x3a2a2a);
  r.set(12, 10, bone[1]); r.set(20, 10, bone[0]);
  // корона с зубцами и самоцветами
  r.rect(11, 3, 11, 2, GOLD[2]);
  r.rect(11, 3, 11, 1, GOLD[3]);
  for (const [cx, h] of [[11, 2], [13, 1], [16, 3], [19, 1], [21, 2]] as const) for (let k = 1; k <= h; k++) r.set(cx, 3 - k, k === h ? GOLD[4] : GOLD[2]);
  r.set(16, 4, red); r.set(13, 4, 0xff70a0); r.set(19, 4, 0xff70a0);
  return r;
}

const ENEMIES: Record<string, () => Raster> = { slime, raven, goblin, boar, robber, wolf, drowned, toad, wraith, lich };

/** Все спрайты боя: hero-back, hero-back-off (фонарь пуст) и enemy-* (в анфас). */
export function battleSprites(): SpriteArt[] {
  return [heroBack(), heroBack(false), ...Object.entries(ENEMIES).map(([id, fn]) => ({ key: `enemy-${id}`, raster: fn().outlined() })),
    ...[1, 2, 3].flatMap((n) => { const raster = coalGiant(n).outlined(); return [...(n === 1 ? [{ key: 'enemy-snuffer', raster }] : []), { key: `enemy-snuffer-${n}`, raster }]; }),
    ...deepSprites().map(([id, r]) => ({ key: `enemy-${id}`, raster: r.outlined() }))];
}
