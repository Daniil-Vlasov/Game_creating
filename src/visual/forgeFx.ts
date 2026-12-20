import Phaser from 'phaser';
import { Raster } from './spriteKit';
import { lerpColor } from './palette';
import { rng } from './pixelArt';

/**
 * v0.8 «Огонь и камень»: костёр, закалка руны, свиток мастерства. Вызовы ставит @ui-designer.
 * Текстуры (registerForgeArt из generateStaticTextures):
 *   fire-0..3 20×26 — кадры пламени (анимация 'campfire-burn', 8 к/с); fire-base 34×12 — камни, поленья, угли;
 *   fire-light 80×16 — свет на земле (ADD); coals 48×10 — ложе углей под свитком;
 *   rune-hot 56×84, rune-hot-mini 40×52 — накал таблички (ADD поверх карты);
 *   rune-forged-<1..3> 56×84, rune-forged-mini-<1..3> 40×52 — насечки закалки (поверх лица карты, ADD);
 *   scroll-paper 120×44, scroll-rod 6×52, mastery-seal 14×14, mastery-pip-on / mastery-pip-off 5×5.
 * Правило вида прокачанной руны: уровень 1 — по насечке-накалу в нижних углах обеих кромок; 2 — две насечки и
 * раскалённая трещина в верхнем левом углу; 3+ — три насечки и тлеющая кромка по периметру. Цифры и текст карты
 * не перекрываются (только кромка 1–3 px и угол). Пульс — addForgedGlow.
 */

const CW = 56, CH = 84, MW = 40, MH = 52;
const EMBER = [0x6a1a10, 0xc0301a, 0xf08030, 0xffd040, 0xfff0b0] as const;

function flameFrame(f: number): Raster {
  const W = 20, H = 26, r = new Raster(W, H), rand = rng(31 + f * 7);
  const cx = 9.5;
  for (let y = 0; y < H; y++) {
    const up = (H - 1 - y) / (H - 1); // 0 у основания, 1 наверху
    const hw = 8.6 * Math.pow(1 - up, 0.8) + 0.6;
    const wob = Math.sin(y * 0.55 + f * 1.7) * 1.4 * up + Math.sin(y * 0.21 - f) * 0.6;
    for (let x = 0; x < W; x++) {
      const t = 1 - Math.abs(x - cx - wob) / hw;
      if (t <= 0) continue;
      const v = t * (1.05 - up * 0.55) + (rand() - 0.5) * 0.12;
      const c = v > 0.78 ? EMBER[4] : v > 0.55 ? EMBER[3] : v > 0.3 ? EMBER[2] : v > 0.08 ? EMBER[1] : -1;
      if (c >= 0) r.set(x, y, c);
    }
  }
  // отрывающиеся язычки
  for (let i = 0; i < 3; i++) {
    const x = 5 + Math.floor(rand() * 10), y = 1 + Math.floor(rand() * 6);
    r.set(x, y, EMBER[2]); r.set(x, y + 1, EMBER[1]);
  }
  return r;
}

function fireBase(): Raster {
  const r = new Raster(34, 12);
  // угли под пламенем
  for (let x = 6; x < 28; x++) for (let y = 4; y < 9; y++) {
    const d = Math.abs(x - 16.5) / 11 + Math.abs(y - 6.5) / 4;
    if (d < 1) r.set(x, y, d < 0.35 ? EMBER[3] : (x * 7 + y * 3) % 5 === 0 ? EMBER[2] : d < 0.7 ? EMBER[1] : 0x2a1410);
  }
  // поленья крест-накрест
  r.line(4, 9, 24, 3, 0x4a2a14); r.line(4, 10, 24, 4, 0x6e4628); r.line(5, 10, 25, 4, 0x3a2010);
  r.line(10, 3, 30, 9, 0x4a2a14); r.line(10, 4, 30, 10, 0x6e4628); r.line(9, 4, 29, 10, 0x3a2010);
  for (const [x, y] of [[24, 3], [10, 3], [16, 6], [18, 5]]) r.set(x, y, EMBER[2]); // тлеющие торцы
  // кольцо камней
  const stones: [number, number, number][] = [[1, 9, 3], [6, 10, 3], [12, 10, 4], [19, 10, 4], [25, 10, 3], [30, 9, 3]];
  for (const [sx, sy, w] of stones) {
    for (let x = sx - 1; x < sx + w; x++) for (let y = sy - 1; y < sy + 2; y++) if (x >= 0 && x < 34) r.set(x, y, 0x5a5660);
    for (let x = sx - 1; x < sx + w; x++) if (x >= 0) { r.set(x, sy - 1, 0x8a8690); r.set(x, sy + 1, 0x34303a); }
    r.set(sx, sy - 1, 0xd08040); // отсвет огня на камне
  }
  return r;
}

function groundLight(): Raster {
  const r = new Raster(80, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 80; x++) {
    const d = Math.hypot((x - 39.5) / 40, (y - 7.5) / 8);
    if (d > 1) continue;
    const lv = Math.ceil((1 - d) * 4) / 4;
    if (((x + y) & 1) && lv < 0.3) continue;
    r.set(x, y, lerpColor(0x000000, 0xc06020, lv));
  }
  return r;
}

function coalBed(): Raster {
  const r = new Raster(48, 10), rand = rng(77);
  for (let x = 0; x < 48; x++) for (let y = 0; y < 10; y++) {
    const d = Math.abs(x - 23.5) / 24 + Math.abs(y - 6) / 5;
    if (d > 1) continue;
    const n = rand();
    r.set(x, y, d < 0.4 && n > 0.4 ? EMBER[3] : n > 0.75 ? EMBER[2] : n > 0.45 ? EMBER[1] : 0x241010);
  }
  return r;
}

/** Силуэт таблички (углы срезаны на 3 px), как в textures.ts. */
const tabIn = (W: number, H: number, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < W && y < H && Math.min(x, W - 1 - x) + Math.min(y, H - 1 - y) >= 3;

function hotTablet(W: number, H: number): Raster {
  const r = new Raster(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!tabIn(W, H, x, y)) continue;
    const e = Math.min(x, y, W - 1 - x, H - 1 - y) / (Math.min(W, H) / 2); // 0 у кромки, 1 в центре
    const lv = 1 - e * 0.75 + (y / H) * 0.3;
    if (lv < 0.45 && Pix2(x, y) > lv) continue;
    r.set(x, y, lv > 0.85 ? 0xc87830 : lv > 0.6 ? 0xa03810 : 0x701808);
  }
  return r;
}
const Pix2 = (x: number, y: number): number => ([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y & 3) * 4 + (x & 3)] + 0.5) / 16;

function forgedMarks(W: number, H: number, level: number): Raster {
  const r = new Raster(W, H);
  const n = Math.min(3, Math.max(1, level));
  const notch = (x0: number, y: number, dir: 1 | -1) => {
    for (let i = 0; i < 4; i++) { r.set(x0 + i * dir, y, i === 1 ? EMBER[4] : EMBER[3]); r.set(x0 + i * dir, y + 1, EMBER[2]); }
    r.set(x0 + 4 * dir, y, EMBER[1]); r.set(x0 + 4 * dir, y + 1, EMBER[1]);
  };
  for (let i = 0; i < n; i++) { const y = H - 11 - i * 5; notch(1, y, 1); notch(W - 2, y, -1); }
  if (n >= 2) { // раскалённая трещина в верхнем левом углу
    const pts: [number, number][] = [[3, 1], [4, 2], [4, 3], [5, 4], [6, 5], [6, 6], [7, 7]];
    pts.forEach(([x, y], i) => r.set(x, y, i < 3 ? EMBER[3] : EMBER[2]));
  }
  if (n >= 3) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!tabIn(W, H, x, y) || r.has(x, y)) continue;
    const edge = !tabIn(W, H, x - 1, y) || !tabIn(W, H, x + 1, y) || !tabIn(W, H, x, y - 1) || !tabIn(W, H, x, y + 1);
    if (edge && (x + y) % 2 === 0) r.set(x, y, (x + y) % 6 === 0 ? EMBER[3] : EMBER[1]);
  }
  return r;
}

function scrollPaper(): Raster {
  const W = 120, H = 44, r = new Raster(W, H), rand = rng(5);
  const top: number[] = [], bot: number[] = [];
  for (let x = 0; x < W; x++) { top.push(Math.floor(rand() * 2.2)); bot.push(H - 1 - Math.floor(rand() * 2.2)); }
  for (let x = 0; x < W; x++) for (let y = top[x]; y <= bot[x]; y++) {
    const dEdge = Math.min(y - top[x], bot[x] - y);
    let c = dEdge === 0 ? 0x3e2618 : dEdge === 1 ? (rand() < 0.15 ? 0xe8862a : 0x6e4628) : dEdge === 2 ? 0xb8a47a : 0xddd0a8;
    if (dEdge > 2 && rand() < 0.06) c = 0xc8bc94;
    if (dEdge > 2 && Pix2(x, y) < 0.12 * (1 - Math.abs(x - 60) / 60) + 0.04) c = 0xcabf98;
    r.set(x, y, c);
  }
  for (let x = 10; x < W - 10; x++) { if (x % 3) r.set(x, 22, 0xb8a47a); } // разделитель под строкой комбинации
  for (const x of [6, 7, W - 8, W - 7]) for (let y = 4; y < H - 4; y++) if (r.has(x, y)) r.set(x, y, 0xc8b88c); // загибы у валиков
  return r;
}

function scrollRod(): Raster {
  const r = new Raster(6, 52);
  for (let y = 3; y < 49; y++) { r.set(1, y, 0x3e2618); r.set(2, y, 0x9a6a3e); r.set(3, y, 0x6e4628); r.set(4, y, 0x3e2618); }
  for (const y0 of [0, 48]) { r.rect(0, y0, 6, 4, 0x7a5a1a); r.rect(1, y0, 3, 1, 0xe8c860); r.set(5, y0 + 3, 0x4a3410); }
  return r;
}

function seal(): Raster {
  const r = new Raster(14, 14);
  for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) {
    const d = Math.hypot(x - 6.5, y - 6.5) + (((x * 13 + y * 7) % 5) === 0 ? 0.6 : 0);
    if (d > 6.8) continue;
    r.set(x, y, d > 5.8 ? 0x4a0c18 : d > 4.6 ? 0x8a2228 : 0xa82a2a);
  }
  // знак мастерства: вписанная руна-ромб с чертой
  for (const [x, y] of [[6, 3], [7, 3], [5, 4], [8, 4], [4, 5], [9, 5], [4, 6], [9, 6], [5, 7], [8, 7], [6, 8], [7, 8], [6, 5], [7, 5], [6, 6], [7, 6], [6, 9], [7, 10]]) r.set(x, y, 0xe06050);
  r.set(5, 2, 0xffa080);
  return r;
}

function pip(on: boolean): Raster {
  const r = new Raster(5, 5);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    if ((x === 0 || x === 4) && (y === 0 || y === 4)) continue;
    const edge = x === 0 || y === 0 || x === 4 || y === 4;
    r.set(x, y, edge ? 0x2a1a10 : on ? (x === 1 && y === 1 ? 0xfff0b0 : y === 3 ? 0xc06018 : 0xf0a030) : 0x5a4a38);
  }
  return r;
}

/** Все растры костра/свитка/закалки. */
export function forgeRasters(): { key: string; raster: Raster }[] {
  const out: { key: string; raster: Raster }[] = [];
  for (let f = 0; f < 4; f++) out.push({ key: `fire-${f}`, raster: flameFrame(f) });
  out.push({ key: 'fire-base', raster: fireBase() }, { key: 'fire-light', raster: groundLight() }, { key: 'coals', raster: coalBed() });
  out.push({ key: 'rune-hot', raster: hotTablet(CW, CH) }, { key: 'rune-hot-mini', raster: hotTablet(MW, MH) });
  for (let l = 1; l <= 3; l++) {
    out.push({ key: `rune-forged-${l}`, raster: forgedMarks(CW, CH, l) }, { key: `rune-forged-mini-${l}`, raster: forgedMarks(MW, MH, l) });
  }
  out.push({ key: 'scroll-paper', raster: scrollPaper() }, { key: 'scroll-rod', raster: scrollRod() }, { key: 'mastery-seal', raster: seal() });
  out.push({ key: 'mastery-pip-on', raster: pip(true) }, { key: 'mastery-pip-off', raster: pip(false) });
  return out;
}

/** Регистрация текстур и анимации пламени (вызывается из generateStaticTextures). */
export function registerForgeArt(scene: Phaser.Scene): void {
  for (const a of forgeRasters()) {
    if (scene.textures.exists(a.key)) scene.textures.remove(a.key);
    const tex = scene.textures.createCanvas(a.key, a.raster.w, a.raster.h)!;
    a.raster.drawTo(tex.getContext());
    tex.refresh();
  }
  if (!scene.anims.exists('campfire-burn')) {
    scene.anims.create({ key: 'campfire-burn', frames: [0, 1, 2, 3].map((f) => ({ key: `fire-${f}` })), frameRate: 8, repeat: -1 });
  }
}

// ======================================== Костёр ========================================

export interface Campfire {
  root: Phaser.GameObjects.Container;
  /** Мировые координаты «сердца» огня (куда класть руну). */
  heartX: number; heartY: number;
  /** Вспышка: пламя выше, свет ярче, всплеск искр (≤ 12). */
  flare(power?: number): void;
  /** Выброс искр в мировой точке (≤ 12). */
  sparks(x: number, y: number, n?: number, spread?: number): void;
  destroy(): void;
}

/**
 * Живой костёр: x, y — земля под центром огня. scale — целый масштаб (2 в лагере 640×400).
 * Пламя 4 кадра, свет на земле мерцает, искры летят вверх (≤ 8 одновременно), дымок.
 */
export function addCampfire(scene: Phaser.Scene, x: number, y: number, scale = 2): Campfire {
  const S = scale;
  const root = scene.add.container(x, y);
  const light = scene.add.image(0, -2 * S, 'fire-light').setScale(S).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.8);
  const halo = scene.add.image(0, -16 * S, 'glow').setScale(S * 1.6).setTint(0xff9030).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.45);
  const base = scene.add.image(0, 0, 'fire-base').setOrigin(0.5, 1).setScale(S);
  const flame = scene.add.sprite(0, -5 * S, 'fire-0').setOrigin(0.5, 1).setScale(S).setBlendMode(Phaser.BlendModes.ADD);
  const flameCore = scene.add.sprite(0, -5 * S, 'fire-2').setOrigin(0.5, 1).setScale(S);
  flame.play('campfire-burn');
  flameCore.play({ key: 'campfire-burn', startFrame: 2 });
  root.add([light, halo, base, flameCore, flame]);
  let live = 0;
  const spark = (sx: number, sy: number, spread: number, big: boolean) => {
    if (live >= 12) return;
    live++;
    const p = scene.add.rectangle(sx, sy, S, S, Math.random() < 0.5 ? EMBER[3] : EMBER[2]).setBlendMode(Phaser.BlendModes.ADD).setDepth(root.depth + 1);
    const dx = (Math.random() - 0.5) * spread * S, dy = -(big ? 30 + Math.random() * 30 : 16 + Math.random() * 22) * S;
    scene.tweens.add({ targets: p, x: sx + dx, y: sy + dy, alpha: 0, duration: 700 + Math.random() * 600, ease: 'Sine.easeOut', onComplete: () => { p.destroy(); live--; } });
  };
  const sparks = (sx: number, sy: number, n = 10, spread = 24) => { for (let i = 0; i < Math.min(12, n); i++) spark(sx, sy, spread, true); };
  const ev = scene.time.addEvent({
    delay: 160, loop: true, callback: () => {
      if (Math.random() < 0.6) spark(root.x + (Math.random() - 0.5) * 8 * S, root.y - 16 * S, 10, false);
      light.setAlpha(0.65 + Math.random() * 0.3);
      halo.setAlpha(0.35 + Math.random() * 0.2);
      if (Math.random() < 0.18) {
        const sm = scene.add.rectangle(root.x + (Math.random() - 0.5) * 4 * S, root.y - 26 * S, 2 * S, 2 * S, 0x6a6070, 0.5).setDepth(root.depth);
        scene.tweens.add({ targets: sm, y: sm.y - 24 * S, x: sm.x + 6 * S, alpha: 0, scale: 2, duration: 1600, onComplete: () => sm.destroy() });
      }
    },
  });
  const fire: Campfire = {
    root, heartX: x, heartY: y - 10 * S,
    flare(power = 1) {
      scene.tweens.add({ targets: [flame, flameCore], scaleY: S * (1 + 0.45 * power), scaleX: S * (1 + 0.15 * power), duration: 160, yoyo: true, hold: 220, ease: 'Quad.easeOut' });
      scene.tweens.add({ targets: halo, alpha: 0.9, scale: S * 2.2, duration: 160, yoyo: true, hold: 220 });
      sparks(root.x, root.y - 16 * S, Math.round(6 + 4 * power), 30);
    },
    sparks,
    destroy() { ev.remove(); root.destroy(); },
  };
  root.once(Phaser.GameObjects.Events.DESTROY, () => ev.remove());
  return fire;
}

// ======================================== Закалка руны ========================================

type Movable = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform & { depth: number; setDepth(d: number): unknown };

/**
 * «Руна ложится в огонь → накаляется → выходит улучшенной» (~1.7 с). card — карта с центром в (x, y)
 * (Container с детьми вокруг 0,0 или Image с origin 0.5). backX/backY — куда вернуть (по умолчанию — откуда взяли).
 * onHot — пик накала: подмените лицо карты на улучшенное / добавьте addForgedGlow; onDone — карта на месте.
 */
export function playRuneForge(
  scene: Phaser.Scene, fire: Campfire, card: Movable,
  opts: { mini?: boolean; backX?: number; backY?: number; onHot?: () => void; onDone?: () => void } = {},
): void {
  const sx = card.x, sy = card.y, s0 = card.scaleX;
  const bx = opts.backX ?? sx, by = opts.backY ?? sy;
  const hot = scene.add.image(sx, sy, opts.mini ? 'rune-hot-mini' : 'rune-hot').setScale(s0).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
  hot.setDepth(card.depth + 1);
  const sync = () => { hot.setPosition(card.x, card.y).setScale(card.scaleX, card.scaleY).setAngle(card.angle); };
  const H = (opts.mini ? MH : CH) * s0;
  // 1. руна ложится в огонь
  scene.tweens.add({
    targets: card, x: fire.heartX, y: fire.heartY - H * 0.15, angle: -10, scaleX: s0 * 0.85, scaleY: s0 * 0.85, duration: 380, ease: 'Quad.easeInOut', onUpdate: sync,
    onComplete: () => {
      fire.flare(0.6);
      // 2. накал: табличка разгорается, дрожит
      scene.tweens.add({ targets: hot, alpha: 0.85, duration: 520, ease: 'Sine.easeIn' });
      scene.tweens.add({ targets: card, y: card.y + 2, angle: -6, duration: 70, yoyo: true, repeat: 3, onUpdate: sync });
      scene.time.delayedCall(600, () => {
        // 3. пик: искры, подмена лица
        fire.flare(1);
        fire.sparks(card.x, card.y, 12, 40);
        opts.onHot?.();
        // 4. выходит улучшенной
        scene.tweens.add({
          targets: card, x: bx, y: by, angle: 0, scaleX: s0, scaleY: s0, duration: 520, ease: 'Back.easeOut', onUpdate: sync,
          onComplete: () => {
            scene.tweens.add({ targets: hot, alpha: 0, duration: 500, onComplete: () => { hot.destroy(); opts.onDone?.(); } });
          },
        });
      });
    },
  });
}

/**
 * Насечки закалки поверх лица карты с центром (x, y): уровень 1..3 (больше — как 3), мягкий пульс накала.
 * Добавьте в контейнер карты над лицом (под текстом не нужно — насечки только на кромке). Image.destroy() снимает твин.
 */
export function addForgedGlow(scene: Phaser.Scene, x: number, y: number, level: number, mini = false, scale = 1): Phaser.GameObjects.Image {
  const l = Math.max(1, Math.min(3, Math.floor(level)));
  const img = scene.add.image(x, y, mini ? `rune-forged-mini-${l}` : `rune-forged-${l}`).setScale(scale).setBlendMode(Phaser.BlendModes.ADD);
  const tw = scene.tweens.add({ targets: img, alpha: { from: 1, to: 0.6 }, duration: 900 + l * 100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  img.once(Phaser.GameObjects.Events.DESTROY, () => tw.remove());
  return img;
}

// ======================================== Свиток мастерства ========================================

/** Раскладка свитка в пикселях текстуры (×scale в мире, от центра свитка). */
export const SCROLL_LAYOUT = { w: 120, h: 44, lineY: 14, pipsY: 31, sealX: 50, sealY: 14 } as const;

export interface MasteryScrollOpts {
  scale?: number;
  fromLevel: number;
  toLevel: number;
  /** Свиток развернулся: добавьте текст в контейнер (координаты от центра; строка комбинации — на lineY). */
  onOpen?: (c: Phaser.GameObjects.Container, layout: { w: number; h: number; lineY: number; pipsY: number }) => void;
  /** Сколько держать развёрнутым после роста уровня, мс (по умолчанию 900). 0 — не сворачивать (уберите сами). */
  hold?: number;
  onDone?: () => void;
}

/**
 * Пак мастерства: над углями (под свитком) поднимается свиток, разворачивается, строка комбинации вспыхивает,
 * гнёзда уровня загораются от fromLevel до toLevel (≤ 10 гнёзд, искры ≤ 8 на гнездо), печать падает; затем
 * свиток сворачивается и гаснет. x, y — центр свитка. Возвращает контейнер (destroy() — прервать).
 */
export function playMasteryScroll(scene: Phaser.Scene, x: number, y: number, opts: MasteryScrollOpts): Phaser.GameObjects.Container {
  const S = opts.scale ?? 2, L = SCROLL_LAYOUT;
  const c = scene.add.container(x, y);
  const coals = scene.add.image(0, (L.h / 2 + 18) * S, 'coals').setScale(S);
  const coalGlow = scene.add.image(0, (L.h / 2 + 16) * S, 'glow').setScale(S * 1.4, S * 0.6).setTint(0xff7020).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.6);
  const paper = scene.add.image(0, 0, 'scroll-paper').setScale(S);
  const rodL = scene.add.image(0, 0, 'scroll-rod').setScale(S);
  const rodR = scene.add.image(0, 0, 'scroll-rod').setScale(S).setFlipX(true);
  const text = scene.add.container(0, 0).setAlpha(0);
  c.add([coalGlow, coals, paper, text, rodL, rodR]);
  paper.setCrop(L.w / 2, 0, 0, L.h);
  c.setAlpha(0);
  const cy0 = y;
  c.y = y + 16 * S;
  const coalTw = scene.tweens.add({ targets: coalGlow, alpha: { from: 0.4, to: 0.75 }, duration: 260, yoyo: true, repeat: -1 });
  const ember = (ex: number, ey: number, n: number, col: number = EMBER[3]) => {
    for (let i = 0; i < Math.min(8, n); i++) {
      const p = scene.add.rectangle(ex, ey, S, S, i % 2 ? col : EMBER[2]).setBlendMode(Phaser.BlendModes.ADD);
      c.add(p);
      const a = Math.random() * Math.PI * 2, d = (6 + Math.random() * 10) * S;
      scene.tweens.add({ targets: p, x: ex + Math.cos(a) * d, y: ey + Math.sin(a) * d - 6 * S, alpha: 0, duration: 450 + Math.random() * 250, onComplete: () => p.destroy() });
    }
  };
  // угли дымят искрами вверх, к свитку
  const rise = scene.time.addEvent({
    delay: 140, loop: true, callback: () => {
      const p = scene.add.rectangle((Math.random() - 0.5) * 40 * S, (L.h / 2 + 14) * S, S, S, EMBER[Math.random() < 0.5 ? 2 : 3]).setBlendMode(Phaser.BlendModes.ADD);
      c.addAt(p, 2);
      scene.tweens.add({ targets: p, y: p.y - (14 + Math.random() * 12) * S, alpha: 0, duration: 800, onComplete: () => p.destroy() });
    },
  });
  c.once(Phaser.GameObjects.Events.DESTROY, () => { rise.remove(); coalTw.remove(); });
  const setOpen = (w: number) => {
    paper.setCrop((L.w - w) / 2, 0, w, L.h);
    rodL.x = -(w / 2 + 2) * S; rodR.x = (w / 2 + 2) * S;
  };
  setOpen(0);
  const prog = { w: 0 };
  scene.tweens.add({ targets: c, alpha: 1, y: cy0, duration: 320, ease: 'Quad.easeOut' });
  scene.tweens.add({
    targets: prog, w: L.w, delay: 320, duration: 480, ease: 'Cubic.easeOut', onUpdate: () => setOpen(prog.w),
    onComplete: () => {
      if (!c.active) return;
      opts.onOpen?.(text, { w: L.w * S, h: L.h * S, lineY: (L.lineY - L.h / 2) * S, pipsY: (L.pipsY - L.h / 2) * S });
      scene.tweens.add({ targets: text, alpha: 1, duration: 160 });
      // вспышка строки комбинации
      const band = scene.add.rectangle(0, (L.lineY - L.h / 2) * S, (L.w - 16) * S, 9 * S, 0xffb040).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
      c.add(band);
      scene.tweens.add({ targets: band, alpha: 0.7, duration: 120, yoyo: true, repeat: 1, onComplete: () => band.destroy() });
      ember(-(L.w / 2 - 12) * S, (L.lineY - L.h / 2) * S, 4);
      ember((L.w / 2 - 12) * S, (L.lineY - L.h / 2) * S, 4);
      // гнёзда уровня
      const total = Math.max(1, Math.min(10, opts.toLevel));
      const from = Math.max(0, Math.min(total, opts.fromLevel));
      const step = 7;
      const py = (L.pipsY - L.h / 2) * S;
      const pips: Phaser.GameObjects.Image[] = [];
      for (let i = 0; i < total; i++) {
        const px = (i - (total - 1) / 2) * step * S;
        pips.push(scene.add.image(px, py, i < from ? 'mastery-pip-on' : 'mastery-pip-off').setScale(S));
      }
      c.add(pips);
      for (let i = from; i < total; i++) {
        scene.time.delayedCall(360 + (i - from) * 220, () => {
          if (!c.active) return;
          pips[i].setTexture('mastery-pip-on');
          scene.tweens.add({ targets: pips[i], scale: { from: S * 2, to: S }, duration: 220, ease: 'Back.easeOut' });
          ember(pips[i].x, py, 8);
        });
      }
      const tSeal = 360 + (total - from) * 220 + 80;
      scene.time.delayedCall(tSeal, () => {
        if (!c.active) return;
        const sl = scene.add.image(L.sealX * S, (L.sealY - L.h / 2) * S, 'mastery-seal').setScale(S * 3).setAlpha(0);
        c.add(sl);
        scene.tweens.add({
          targets: sl, scale: S, alpha: 1, duration: 200, ease: 'Quad.easeIn',
          onComplete: () => { scene.cameras.main.shake(80, 0.003); ember(sl.x, sl.y, 6, 0xe06050); },
        });
      });
      const hold = opts.hold ?? 900;
      if (hold > 0) scene.time.delayedCall(tSeal + 200 + hold, () => {
        if (!c.active) return;
        scene.tweens.add({ targets: text, alpha: 0, duration: 120 });
        c.each((o: Phaser.GameObjects.GameObject) => { if (o !== paper && o !== rodL && o !== rodR && o !== coals && o !== coalGlow && o !== text) scene.tweens.add({ targets: o, alpha: 0, duration: 150 }); });
        scene.tweens.add({
          targets: prog, w: 0, duration: 360, ease: 'Cubic.easeIn', onUpdate: () => setOpen(prog.w),
          onComplete: () => scene.tweens.add({ targets: c, alpha: 0, y: cy0 - 10 * S, duration: 260, onComplete: () => { c.destroy(); opts.onDone?.(); } }),
        });
      });
    },
  });
  return c;
}

