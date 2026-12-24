import { Raster, ramp } from './spriteKit';

/** Враги v0.11 в анфас (ворон, кабан, разбойник, утопленник, жаба-ведьма): та же техника, что в battleSprites.ts. */

const P = (base: number) => ramp(base);
const STEEL = P(0xb8c0cc);
const GOLD = P(0xd8a830);
const DARK = 0x140c16;

/** Ворон-падальщик: сидит на черепе, крылья полураскрыты, красный глаз и клочья чужой ленты в клюве. */
export function raven(): Raster {
  const r = new Raster(40, 33);
  const wing = ramp(0x2c3048, 0x9ab0e0, 0x08040e);
  const body = ramp(0x34384e, 0xa8bce8, 0x08040e);
  const beak = P(0xb08a3a);
  const bone = P(0xd8ccb0);
  // крылья: плечо, затем пальцы-маховые вниз
  for (const s of [-1, 1]) {
    const X = (x: number) => 20 + s * x;
    const b = s < 0 ? 0.04 : -0.08;
    r.poly([[X(5), 9], [X(12), 4], [X(17), 6], [X(18), 12], [X(14), 17], [X(6), 19]], wing, { round: 0.6, bias: b });
    for (const [x0, len] of [[17, 24], [14.5, 26], [12, 26], [9.5, 25], [7, 23]] as const) {
      r.poly([[X(x0), 9], [X(x0 - 2.6), 9], [X(x0 - 1.6), len - 1], [X(x0 - 0.4), len]], wing, { round: 0.9, bias: b });
      r.line(X(x0 - 2.6), 13, X(x0 - 1.6), len - 3, wing[0]);
    }
    r.line(X(12), 4, X(17), 6, wing[4]);
  }
  // череп-насест
  r.ellipse(20, 28.5, 6.5, 4.3, bone);
  for (const x of [17, 22]) r.rect(x, 28, 2, 2, DARK);
  r.set(20, 30, 0x5a4a3a); for (let x = 17; x <= 23; x += 2) r.set(x, 32, bone[1]);
  // хвост и тело
  r.ellipse(20, 17.5, 6.6, 8.2, body);
  for (let y = 14; y < 24; y += 3) for (let x = 15 + (y % 2); x < 26; x += 3) { r.paint(x, y, body[1]); r.paint(x + 1, y + 1, body[0]); }
  // лапы
  for (const x of [17, 22]) { r.line(x, 24, x, 26, beak[1]); r.line(x - 1, 26, x + 1, 26, beak[2]); }
  // голова: взъерошенный воротник и темя
  r.poly([[14, 9], [16, 13], [18, 12], [20, 15], [22, 12], [24, 13], [26, 9]], wing, { bias: 0.05 });
  r.ellipse(20, 7, 5.6, 5.2, body);
  r.set(17, 1, body[2]); r.set(20, 0, body[2]); r.set(23, 1, body[1]); r.set(18, 1, body[1]);
  // клюв вниз, крупный
  r.poly([[17.5, 7], [22.5, 7], [21, 13], [20, 15.5], [19, 13]], beak, { round: 0.9 });
  r.line(20, 8, 20, 13, beak[4]); r.line(18, 8, 19, 12, beak[1]);
  // глаза
  for (const [x, d] of [[16, 1], [23, -1]] as const) {
    r.rect(x, 5, 2, 2, 0xff3a30); r.set(x + (d > 0 ? 0 : 1), 5, 0xffd0a0);
    r.line(x - (d > 0 ? 1 : -2), 3, x + (d > 0 ? 2 : -1), 4, DARK);
  }
  // клок ленты
  r.set(20, 16, 0xb02838); r.set(21, 17, 0xd84050); r.set(20, 18, 0xb02838); r.set(21, 19, 0x7a1626);
  return r;
}

/** Кабан-секач: горбатая щетинистая туша, рыло и два бивня. */
export function boar(): Raster {
  const r = new Raster(40, 31);
  const fur = P(0x6a4632);
  const mane = P(0x3c2822);
  const snout = P(0xb07a6a);
  const tusk = P(0xf0e4c4);
  // щетина на холке
  for (let i = 0; i <= 14; i++) {
    const x = 9 + i * 1.6, top = 4 - Math.sin((i / 14) * Math.PI) * 4;
    r.poly([[x - 1.6, 9], [x + (i < 7 ? -1 : 1), top], [x + 1.6, 9]], mane, { round: 0.5 });
  }
  // туша и ноги
  r.ellipse(20, 15.5, 17, 11.5, fur);
  for (const x of [7, 28]) { r.poly([[x, 22], [x + 6, 22], [x + 5, 29], [x + 1, 29]], fur, { bias: x > 20 ? -0.12 : -0.03 }); r.rect(x + 1, 28, 5, 2, 0x241614); r.set(x + 3, 28, 0x5a4038); }
  for (const [x, y] of [[6, 12], [9, 9], [31, 9], [34, 13], [7, 18], [33, 18], [12, 7], [28, 7]] as const) { r.paint(x, y, mane[2]); r.paint(x + 1, y + 1, mane[1]); }
  // уши
  r.poly([[10, 9], [5, 3], [15, 6]], fur, { bias: 0.05 }); r.poly([[30, 9], [35, 3], [25, 6]], fur, { bias: -0.05 });
  r.poly([[10.5, 7.5], [7, 4.5], [13, 6]], 0x8a5048); r.poly([[29.5, 7.5], [33, 4.5], [27, 6]], 0x6a3a38);
  // голова
  r.ellipse(20, 15, 11, 10, fur, { bias: 0.03 });
  r.poly([[16.5, 5], [23.5, 5], [21.5, 14], [18.5, 14]], mane, { round: 0.7 });
  // рыло
  r.ellipse(20, 20.5, 6.8, 5.2, snout);
  r.ellipse(20, 19.5, 5, 3.4, P(0xc89080));
  r.ellipse(17.9, 19.6, 1.2, 1.5, DARK); r.ellipse(22.3, 19.6, 1.2, 1.5, DARK);
  r.line(15, 24, 25, 24, 0x3a1414);
  // бивни: от пасти вверх и наружу
  for (const s of [-1, 1]) {
    const X = (x: number) => 20 + s * x;
    r.poly([[X(4.5), 24.5], [X(8), 25], [X(11), 21], [X(11.5), 14.5], [X(9), 18.5], [X(6.5), 21.5]], tusk, { round: 0.8 });
    r.line(X(5), 24, X(8), 24, tusk[1]);
  }
  // глаза маленькие, злые
  for (const [x, d] of [[13, 1], [26, -1]] as const) {
    r.rect(x, 12, 2, 2, 0xffa020); r.set(x + (d > 0 ? 1 : 0), 13, 0x3a0a08);
    r.line(d > 0 ? 11 : 28, 9, d > 0 ? 16 : 23, 11, mane[0]); r.line(d > 0 ? 11 : 28, 10, d > 0 ? 15 : 24, 11, mane[0]);
  }
  // шрам и пар из ноздрей
  r.line(24, 7, 28, 14, 0x9a6a5a);
  r.set(12, 27, 0xd8d8e0); r.set(10, 28, 0xb0b0c0); r.set(28, 27, 0xd8d8e0); r.set(30, 28, 0xb0b0c0);
  return r;
}

/** Разбойник: мертвец, поднятый Личом. Капюшон, обрывок петли, повязка на лице, арбалет смотрит прямо на тебя. */
export function robber(): Raster {
  const r = new Raster(36, 34);
  const hood = P(0x4a5a3a);
  const coat = P(0x5a4030);
  const skin = P(0x86907a);
  const mask = P(0x7a2a2a);
  const wood = P(0x8a5a30);
  // ноги
  r.poly([[11, 26], [16.5, 26], [16, 33], [11, 33]], P(0x3a3038)); r.poly([[19, 26], [24.5, 26], [24.5, 33], [20, 33]], P(0x3a3038), { bias: -0.08 });
  r.rect(10, 31, 6, 3, 0x2a1a14); r.rect(20, 31, 6, 3, 0x22140f); r.set(11, 31, 0x5a4030); r.set(21, 31, 0x4a3428);
  // плащ и куртка
  r.poly([[9, 14], [27, 14], [30, 29], [6, 29]], hood, { round: 0.9, bias: -0.06 });
  r.poly([[12, 14], [24, 14], [25, 28], [11, 28]], coat, { round: 0.9 });
  r.rect(11, 24, 14, 2, 0x2a1a12); r.rect(16, 23, 4, 4, GOLD[2]); r.set(16, 23, GOLD[4]); r.rect(17, 24, 2, 2, 0x2a1a12);
  r.line(13, 14, 24, 24, 0x3a2418); r.line(13, 15, 23, 24, 0x7a5a40);
  // капюшон
  r.poly([[18, -0.5], [25, 3], [27.5, 10], [25.5, 16], [10.5, 16], [8.5, 10], [11, 3]], hood, { round: 0.9 });
  r.ellipse(18, 9, 6, 6, DARK);
  r.ellipse(18, 9, 5, 4.6, skin, { bias: -0.08 });
  r.poly([[13, 10], [23, 10], [22, 14.5], [18, 16], [14, 14.5]], mask, { round: 0.8 });
  r.line(13, 10, 23, 10, mask[3]);
  // глаза в тени
  r.line(13, 7, 23, 7, 0x3a2418);
  for (const x of [15, 20]) { r.rect(x, 8, 2, 1, 0x70ffac); r.set(x + (x < 18 ? 1 : 0), 8, 0xe0fff0); }
  // обрывок петли
  r.line(12, 16, 24, 16, 0xb8945a); r.line(13, 17, 23, 17, 0x6a4c28); r.line(23, 17, 24, 22, 0xa07c48);
  // руки к ложу
  r.poly([[8, 16], [12, 15], [15, 22], [12, 24.5]], hood, { bias: 0.03 }); r.poly([[28, 16], [24, 15], [21, 22], [24, 24.5]], hood, { bias: -0.08 });
  // арбалет: дуга поперёк, болт в лицо зрителю
  for (let i = -15; i <= 15; i++) { const y = 19 + Math.round((i * i) / 45); r.set(18 + i, y, STEEL[i < 0 ? 3 : 2]); r.set(18 + i, y + 1, STEEL[1]); }
  r.line(3, 24, 16, 21, 0xd8d0b8); r.line(33, 24, 20, 21, 0xb8b098);
  r.poly([[15.5, 18], [20.5, 18], [21, 27], [15, 27]], wood, { round: 0.9 });
  r.ellipse(18, 21, 2.4, 2.4, 0x241410); r.ellipse(18, 21, 1.5, 1.5, STEEL); r.set(17, 20, 0xffffff);
  r.ellipse(13.6, 23.4, 1.9, 1.7, P(0x6a4a34)); r.ellipse(22.6, 23.4, 1.9, 1.7, P(0x6a4a34), { bias: -0.06 });
  // колчан за плечом
  for (const [x, y] of [[27, 9], [29, 10], [31, 12]] as const) { r.line(x, y + 5, x, y, 0x6a4a2a); r.set(x, y - 1, 0xe8e0d0); r.set(x + 1, y, 0xc83a3a); }
  return r;
}

/** Утопленник: синяя кожа, тина, один глаз горит, в руках сеть. */
export function drowned(): Raster {
  const r = new Raster(40, 35);
  const skin = ramp(0x6a9490, 0xd0f0d8, 0x0a1428);
  const rag = P(0x3e4a4e);
  const weed = P(0x3e6a34);
  const net = 0xb8a878, net2 = 0x7a6c4c;
  // ноги в воде
  r.poly([[14, 25], [19, 25], [18.5, 33], [14, 33]], rag, { bias: -0.08 }); r.poly([[21, 25], [26, 25], [26, 33], [21.5, 33]], rag, { bias: -0.14 });
  r.ellipse(20, 33.5, 14, 1.6, 0x24485a); for (let x = 8; x < 33; x += 5) r.line(x, 33, x + 2, 33, 0x6ab0c0);
  // тело: раздутое, рваная рубаха
  r.poly([[11, 14], [29, 14], [30, 26], [10, 26]], rag, { round: 0.95 });
  r.poly([[17, 14], [23, 14], [22, 21], [20, 23], [18, 21]], skin, { bias: -0.05 });
  for (const y of [17, 19]) r.line(18, y, 22, y, skin[1]);
  for (const [x, h] of [[11, 2], [14, 3], [17, 1], [23, 2], [26, 3], [29, 1]] as const) r.line(x, 26, x, 26 + h, rag[1]);
  // руки вперёд
  r.poly([[12, 15], [8, 14.5], [4, 20], [6.5, 22.5]], skin); r.poly([[28, 15], [32, 14.5], [36, 20], [33.5, 22.5]], skin, { bias: -0.08 });
  // сеть между руками — провисает
  for (let i = 0; i <= 10; i++) {
    const x = 5 + i * 3, sag = Math.round(Math.sin((i / 10) * Math.PI) * 4);
    r.line(x, 21 + sag, Math.min(36, x + 3), 21 + Math.round(Math.sin((Math.min(10, i + 1) / 10) * Math.PI) * 4), net);
    for (let k = 0; k < 3; k++) {
      const y0 = 21 + sag + k * 3;
      if (i < 10) { r.line(x, y0, x + 1.5, y0 + 1.5, k ? net2 : net); r.line(x + 1.5, y0 + 1.5, x + 3, y0, k ? net2 : net); r.set(x + 2, y0 + 2, net); }
    }
    if (i % 2 === 0) r.ellipse(x, 30 + sag * 0.4, 1.1, 1.1, STEEL);
  }
  r.ellipse(5, 21, 2, 1.8, skin); r.ellipse(35, 21, 2, 1.8, skin, { bias: -0.06 });
  // голова
  r.ellipse(20, 8.5, 7.2, 7.4, skin);
  r.ellipse(16.6, 8, 2, 2, 0x0a1a20); r.ellipse(23.4, 8, 2.1, 2.1, 0x0a1a20);
  r.rect(16, 7, 2, 2, 0xb0ff70); r.set(16, 7, 0xf4ffd8); r.set(23, 8, 0x4a6a5a);
  r.line(19, 10, 20, 11, skin[0]);
  r.ellipse(20, 13, 2.7, 1.5, 0x0a1a20); for (const x of [18, 20, 22]) r.set(x, 12, 0xd8d8b8);
  r.line(20, 14, 20, 16, 0x4a90a0); r.set(20, 17, 0x8ad0e0);
  // волосы-тина и шляпка рыбака
  for (const [x, l] of [[13, 13], [14, 16], [15, 10], [25, 10], [26, 17], [27, 13], [12, 9], [28, 9]] as const) r.line(x, 3, x + (x < 20 ? -0.6 : 0.6), l, weed[(x * 3) % 4]);
  r.poly([[14, 3.5], [16, -0.3], [24, -0.3], [26, 3.5]], P(0x5a4a34)); r.ellipse(20, 3.6, 9.6, 1.5, P(0x5a4a34));
  r.line(15, 3, 25, 3, 0x2c2218);
  r.set(9, 17, weed[2]); r.set(10, 18, weed[1]); r.line(31, 16, 32, 20, weed[2]);
  return r;
}

/** Жаба-ведьма: огромная жаба в шляпе, третий глаз на лбу светится, у лап — котелок. */
export function toad(): Raster {
  const r = new Raster(42, 37);
  const skin = P(0x6a7a3a);
  const belly = P(0xc8b878);
  const hat = P(0x3c2850);
  const wart = P(0x8a9a4a);
  // задние лапы и туша
  r.ellipse(8, 29, 7, 5.5, skin, { bias: -0.06 }); r.ellipse(34, 29, 7, 5.5, skin, { bias: -0.14 });
  r.ellipse(21, 24, 16, 11.5, skin);
  r.ellipse(21, 28.5, 10.5, 7, belly);
  for (const y of [26, 29, 32]) r.line(14 + (y - 26) / 3, y, 28 - (y - 26) / 3, y, belly[1]);
  // передние лапы с перепонкой
  for (const [x, b] of [[9, 0], [33, -0.1]] as const) {
    r.poly([[x - 2, 25], [x + 2, 25], [x + 2.5, 34], [x - 2.5, 34]], skin, { bias: b });
    for (const d of [-3, 0, 3]) r.ellipse(x + d, 35, 1.7, 1.3, skin, { bias: b });
  }
  // голова-пасть
  r.ellipse(21, 18.5, 14, 7.5, skin, { bias: 0.04 });
  r.line(8, 20, 34, 20, skin[0]); r.line(9, 21, 33, 21, 0x3a1a1c); r.line(13, 22, 29, 22, 0x7a2a34);
  r.set(8, 19, skin[0]); r.set(34, 19, skin[0]);
  // язык
  r.poly([[22, 21], [26, 21], [26.5, 26], [24.5, 27.5], [22.5, 26]], P(0xd05a70), { round: 0.9 });
  // глаза на буграх
  for (const [x, b] of [[11, 0.05], [31, -0.05]] as const) {
    r.ellipse(x, 13, 4.4, 4.4, skin, { bias: b });
    r.ellipse(x, 13, 3, 2.8, 0xf0c030); r.rect(x - 2, 12, 4, 2, 0x1a1008); r.set(x - 2, 11, 0xfff4b0);
  }
  // бородавки
  for (const [x, y] of [[7, 22], [35, 22], [16, 17], [27, 17], [5, 27], [37, 27], [12, 24], [31, 25]] as const) { r.ellipse(x, y, 1.2, 1.1, wart); r.set(x, y + 1, skin[0]); }
  // шляпа: поля, тулья с заломом, лента с костью
  r.ellipse(21, 9.5, 13, 2.8, hat);
  r.poly([[13.5, 9], [17, 3], [22, -0.5], [28, 1.5], [24.5, 3.5], [28.5, 9]], hat, { round: 0.9 });
  r.line(14, 8, 28, 8, 0x8a3a5a); r.line(15, 7, 27, 7, 0xb05070);
  r.line(18, 8, 21, 6, 0xf0e8d0); r.set(17, 8, 0xf0e8d0); r.set(22, 6, 0xf0e8d0);
  r.set(28, 1, GOLD[3]); r.set(29, 2, GOLD[2]);
  // третий глаз: дурной
  r.ellipse(21, 14, 3.4, 2.5, DARK); r.ellipse(21, 14, 2.5, 1.7, 0xc060ff); r.rect(20, 13, 2, 2, 0x1a0820); r.set(19, 13, 0xf4d8ff);
  r.set(17, 12, 0x8040b0); r.set(25, 12, 0x8040b0); r.set(17, 16, 0x8040b0); r.set(25, 16, 0x8040b0);
  return r;
}
