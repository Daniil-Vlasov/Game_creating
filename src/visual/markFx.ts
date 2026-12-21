import Phaser from 'phaser';
import { Raster, ramp, type Ramp } from './spriteKit';
import { lerpColor } from './palette';

/**
 * v0.8 «Метки и взрывы» (docs/design/marks-v0.8.md, src/data/marks.json). Вызовы ставит @ui-designer.
 * Всё нарисовано в экранном размере 640×400 и показывается в scale 1 (никаких апскейлов и твинов scale/angle).
 * Текстуры (registerMarkArt из generateStaticTextures):
 *   icon-markHeat|markDraft|markDust|markDamp      11×11 — значок метки, ключи = marks.json → icon;
 *   icon-boomSteam|boomMagma|boomFlare|boomStorm|boomSand|boomSpring 11×11 — значок взрыва;
 *   mark-<heat|draft|dust|damp>-<1..5>              16×22 — медальон над врагом: диск с кольцом стихии и знаком
 *                                                   своего силуэта (пламя / вихрь / камни / капля) + плашка стака;
 *                                                   на 5 — золотое кольцо и золотые сегменты («лимит»);
 *   boom-flash-0..3 40×40 (белые, красятся tint), boom-bolt 9×28, fx-spark 3×3, fx-puff 5×5, fx-drop 3×5, fx-chunk 3×3.
 */

export type MarkId = 'heat' | 'draft' | 'dust' | 'damp';
export type BoomId = 'steam' | 'magma' | 'flare' | 'storm' | 'sandwall' | 'spring';

export const MARK_COLOR: Record<MarkId, [number, number]> = {
  heat: [0xe0603a, 0xffd870], draft: [0x6ab4d8, 0xe0f4ff], dust: [0xb08a4a, 0xecd09a], damp: [0x3a7ad0, 0xa8d8f0],
};
const MARK_ICON: Record<MarkId, string> = { heat: 'markHeat', draft: 'markDraft', dust: 'markDust', damp: 'markDamp' };
const BOOM_ICON: Record<BoomId, string> = { steam: 'boomSteam', magma: 'boomMagma', flare: 'boomFlare', storm: 'boomStorm', sandwall: 'boomSand', spring: 'boomSpring' };
/** Цвета частиц взрыва: [основной, светлый, тёмный]. */
export const BOOM_COLOR: Record<BoomId, [number, number, number]> = {
  steam: [0xc8d8e6, 0xffffff, 0x7890a8], magma: [0xe8602a, 0xffd060, 0x8a2414], flare: [0xffb040, 0xfff4c0, 0xe0603a],
  storm: [0x8ac4ff, 0xf0faff, 0x4a5aa8], sandwall: [0xc8a060, 0xf0dca0, 0x7a5a2c], spring: [0x5ab0e8, 0xd8f4ff, 0x5ab070],
};
const OUT = 0x0e070a;

type Glyph = { rows: string[]; colors: Record<string, number> };
const draw = (r: Raster, g: Glyph, ox: number, oy: number) =>
  g.rows.forEach((row, y) => [...row].forEach((ch, x) => { const c = g.colors[ch]; if (c !== undefined) r.set(ox + x, oy + y, c); }));

/** Знаки меток 10×10 (внутри диска медальона): у каждой стихии свой силуэт. */
const MARK_GLYPH: Record<MarkId, Glyph> = {
  heat: {
    rows: ['....r.....', '....rr....', '...rOr..r.', '...rOOr.r.', '..rOOOrrO.', '..rOyOOOr.', '.rOyyyOOr.', '.rOywyyOr.', '..rOyyOr..', '...rrrr...'],
    colors: { r: 0xb8321c, O: 0xf08a2a, y: 0xffd25a, w: 0xfff4c8 },
  },
  draft: {
    rows: ['.aaaaaaaa.', 'b........b', '.bbbbbbbb.', '..aaaaaa..', '..b....b..', '...bbbb...', '....aaa...', '.....bb...', '....b.....', '...b......'],
    colors: { a: 0xe0f4ff, b: 0x6ab4d8 },
  },
  dust: {
    rows: ['..........', '...hll....', '..hllld...', '..llddd...', '.....hlld.', 'hll.hllldd', 'llld.llddd', 'lddd..ddd.', '.dd.......', '..........'],
    colors: { h: 0xf0d8a0, l: 0xc0965a, d: 0x7a5630 },
  },
  damp: {
    rows: ['....b.....', '....b.....', '...bbb....', '...bmb....', '..bmmmb...', '..bwmmmb..', '.bwwmmmb..', '.bwmmmdb..', '..bmmddb..', '...bbbb...'],
    colors: { b: 0x1e4a90, m: 0x3a7ad0, d: 0x2a5aa8, w: 0xa8d8f0 },
  },
};

/** Значки 9×9 (+ контур sel-out → 11×11). */
const ICONS9: Record<string, Glyph> = {
  markHeat: { rows: ['....r....', '...rOr...', '...rOOr..', '..rOOyOr.', '.rOyyyOr.', '.rOywyOr.', '.rOyyyOr.', '..rOOOr..', '...rrr...'], colors: { r: 0xb8321c, O: 0xf08a2a, y: 0xffd25a, w: 0xfff4c8 } },
  markDraft: { rows: ['aaaaaaaaa', '.bbbbbbb.', '..aaaaa..', '..bbbbb..', '...aaa...', '...bbb...', '....aa...', '....b....', '...b.....'], colors: { a: 0xe0f4ff, b: 0x6ab4d8 } },
  markDust: { rows: ['.........', '..hll....', '.hllld...', '.llddd...', '....hll..', 'hll.lllld', 'llldllddd', 'ddd..ddd.', '.........'], colors: { h: 0xf0d8a0, l: 0xc0965a, d: 0x7a5630 } },
  markDamp: { rows: ['....b....', '...bmb...', '...bmb...', '..bmmmb..', '.bwmmmmb.', '.bwmmmmb.', '.bmmmddb.', '..bmddb..', '...bbb...'], colors: { b: 0x1e4a90, m: 0x3a7ad0, d: 0x2a5aa8, w: 0xa8d8f0 } },
  boomSteam: { rows: ['..w...w..', '.w...w...', '..w...w..', '...w...w.', '..ww.ww..', '.wllwllw.', 'wlllllllw', '.ddddddd.', '..bbbbb..'], colors: { w: 0xf0f6fa, l: 0xb8c8d8, d: 0x7890a8, b: 0x2a5aa8 } },
  boomMagma: { rows: ['...y.....', '..yOy.y..', '...O..O..', '..kOOOk..', '.kkOyOkk.', 'kkOyyyOkk', 'kOOyyOOOk', 'kkkOOOkkk', '.kkkkkkk.'], colors: { y: 0xffd060, O: 0xe8602a, k: 0x3a2018 } },
  boomFlare: { rows: ['....y....', '.y..y..y.', '..yOOOy..', '..OwwwO..', 'yyOwwwOyy', '..OwwwO..', '..yOOOy..', '.y..y..y.', '....y....'], colors: { y: 0xe0603a, O: 0xffb040, w: 0xfff4c0 } },
  boomStorm: { rows: ['..llll...', '.lhhhhl..', 'lhhhhhhll', 'dddddddd.', '....yy...', '...yy....', '..yyyy...', '....yy...', '...y.....'], colors: { l: 0x5a6a8a, h: 0x9aa8c0, d: 0x3a4460, y: 0xfff060 } },
  boomSand: { rows: ['.h..h..h.', 'h.h.h.h.h', '.........', 'lllmlllml', 'ddmdddmdd', 'lmlllmlll', 'ddddmdddd', 'lllmlllml', 'kkkkkkkkk'], colors: { h: 0xf0d8a0, l: 0xd0a868, m: 0x6a4a24, d: 0xa88048, k: 0x4a3418 } },
  boomSpring: { rows: ['....w....', '..w.b.w..', '.w..b..w.', '...bwb...', '....b....', 'g...b...g', 'gg.bwb.gg', 'sssssssss', '.sssssss.'], colors: { w: 0xd8f4ff, b: 0x5ab0e8, g: 0x5ab070, s: 0x5a4a3a } },
};

function icon11(g: Glyph): Raster {
  const r = new Raster(9, 9);
  draw(r, g, 0, 0);
  return r.outlined(); // sel-out: тёмный оттенок соседа
}

/** Медальон метки 16×22: диск 16×16 (кольцо с фаской + тёмное гнездо + знак) и плашка стака 16×6. */
export function markBadgeRaster(id: MarkId, n: number): Raster {
  const r = new Raster(16, 22);
  const full = n >= 5;
  const [col, hi] = MARK_COLOR[id];
  const ring: Ramp = full ? ramp(0xc9a227) : ramp(col);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const dx = x - 7.5, dy = y - 7.5, d = Math.hypot(dx, dy);
    if (d > 7.75) continue;
    if (d > 7.0) { r.set(x, y, OUT); continue; }
    if (d > 5.3) { // кольцо: свет сверху-слева
      const l = -(dx + dy) / d; // 1 — верх-лево
      r.set(x, y, ring[l > 0.55 ? 4 : l > 0 ? 3 : l > -0.6 ? 2 : 1]);
      continue;
    }
    if (d > 4.6) { r.set(x, y, ring[0]); continue; } // внутренняя кромка кольца
    r.set(x, y, d < 3.2 ? lerpColor(0x241820, col, 0.16) : lerpColor(0x181014, col, 0.08));
  }
  draw(r, MARK_GLYPH[id], 3, 3);
  // плашка стака
  for (let x = 1; x < 15; x++) { r.set(x, 16, OUT); r.set(x, 21, OUT); }
  for (let y = 17; y < 21; y++) { r.set(0, y, OUT); r.set(15, y, OUT); }
  r.rect(1, 17, 14, 4, 0x221820);
  for (let i = 0; i < 5; i++) {
    const x = 1 + i * 3;
    if (i < n) {
      const c = full ? 0xe8c040 : col;
      r.rect(x, 18, 2, 2, c);
      r.set(x, 18, full ? 0xfff0b0 : hi);
    } else {
      r.set(x, 19, 0x3e3038); r.set(x + 1, 19, 0x3e3038);
    }
  }
  r.set(7, 16, ring[1]); r.set(8, 16, ring[1]); // ножка-стык
  return r;
}

/** Вспышка: 4 кадра 40×40 в градациях серого (tint красит). 0 — ядро и лучи, 1 — шире, 2 — кольцо, 3 — рассеянное кольцо. */
function flashFrame(f: number): Raster {
  const r = new Raster(40, 40);
  const c = 19.5;
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
    const dx = x - c, dy = y - c, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    if (f <= 1) {
      const R = f === 0 ? 9 : 15;
      const star = R * (0.42 + 0.58 * Math.pow(Math.abs(Math.cos(2 * a)), 10)) + R * 0.25 * Math.pow(Math.abs(Math.sin(2 * a)), 12);
      if (d > star) continue;
      const t = d / star;
      r.set(x, y, t < (f === 0 ? 0.55 : 0.35) ? 0xffffff : t < 0.75 ? 0xd0d0d0 : 0x909090);
    } else {
      const R = f === 2 ? 15 : 18, w = f === 2 ? 2.2 : 1.4;
      if (Math.abs(d - R) > w) continue;
      if (f === 3 && Math.floor((a + Math.PI) / (Math.PI / 8)) % 2) continue; // кольцо распадается на дуги
      r.set(x, y, Math.abs(d - R) < w * 0.45 ? 0xffffff : 0xa0a0a0);
    }
  }
  return r;
}

function boltRaster(): Raster {
  const r = new Raster(7, 26);
  const pts: [number, number][] = [[4, 0], [2, 7], [5, 9], [1, 16], [4, 18], [2, 25]];
  for (let i = 0; i < pts.length - 1; i++) {
    r.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 0xffffff);
  }
  for (let i = 0; i < r.c.length; i++) if (r.c[i] < 0) { const x = i % 7, y = (i / 7) | 0; if (r.get(x - 1, y) === 0xffffff) r.c[i] = 0xb8d8ff; }
  return r.outlined(0x3a4a8a);
}

const tiny = (rows: string[], col: Record<string, number>): Raster => { const r = new Raster(rows[0].length, rows.length); draw(r, { rows, colors: col }, 0, 0); return r; };

/** Все растры меток/взрывов (ключ → растр). */
export function markRasters(): { key: string; raster: Raster }[] {
  const out: { key: string; raster: Raster }[] = [];
  for (const [k, g] of Object.entries(ICONS9)) out.push({ key: `icon-${k}`, raster: icon11(g) });
  for (const id of Object.keys(MARK_COLOR) as MarkId[]) for (let n = 1; n <= 5; n++) out.push({ key: `mark-${id}-${n}`, raster: markBadgeRaster(id, n) });
  for (let f = 0; f < 4; f++) out.push({ key: `boom-flash-${f}`, raster: flashFrame(f) });
  out.push({ key: 'boom-bolt', raster: boltRaster() });
  const W = 0xffffff, L = 0xc8c8c8, D = 0x8a8a8a;
  out.push({ key: 'fx-spark', raster: tiny(['.l.', 'lwl', '.l.'], { w: W, l: L }) });
  out.push({ key: 'fx-puff', raster: tiny(['.lll.', 'lwwll', 'lwlld', 'llldd', '.ddd.'], { w: W, l: L, d: D }) });
  out.push({ key: 'fx-drop', raster: tiny(['.l.', '.l.', 'lwl', 'lll', '.d.'], { w: W, l: L, d: D }) });
  out.push({ key: 'fx-chunk', raster: tiny(['wl.', 'lld', '.dd'], { w: W, l: L, d: D }) });
  return out;
}

/** Ключ медальона метки (стак ограничен 1..5). */
export function markTex(id: MarkId, stack: number): string {
  return `mark-${id}-${Math.max(1, Math.min(5, Math.round(stack)))}`;
}
/** Ключи значков 11×11 (иконка метки / взрыва). */
export const markIconTex = (id: MarkId): string => `icon-${MARK_ICON[id]}`;
export const boomIconTex = (id: BoomId): string => `icon-${BOOM_ICON[id]}`;

/**
 * Медальон метки в (x, y) — центр диска. Ряд над HP врага с шагом 18 px. scale — только целый (по умолчанию 1,
 * как вся сцена 640×400); соседние медальоны — одинаковый scale. Обновление стака — setMarkStack.
 */
export function addMarkBadge(scene: Phaser.Scene, x: number, y: number, id: MarkId, stack: number, scale = 1): Phaser.GameObjects.Image {
  return scene.add.image(Math.round(x), Math.round(y), markTex(id, stack)).setOrigin(0.5, 8 / 22).setScale(Math.max(1, Math.round(scale)));
}

/** Обновить стак медальона: подскок на 3 px (рост), на 5 — дрожь по 1 px. 0 — медальон всплывает и гаснет. */
export function setMarkStack(scene: Phaser.Scene, img: Phaser.GameObjects.Image, id: MarkId, stack: number): void {
  const y0 = img.y;
  if (stack <= 0) {
    scene.tweens.add({ targets: img, alpha: 0, y: y0 - 6, duration: 200, ease: 'Quad.easeOut', onComplete: () => img.destroy() });
    return;
  }
  img.setTexture(markTex(id, stack));
  scene.tweens.add({ targets: img, y: y0 - 3, duration: 90, yoyo: true, ease: 'Quad.easeOut', onComplete: () => { img.y = y0; } });
  if (stack >= 5) { const x0 = img.x; scene.tweens.add({ targets: img, x: x0 + 1, duration: 40, yoyo: true, repeat: 3, ease: 'Stepped', onComplete: () => { img.x = x0; } }); }
}

/**
 * Эффект взрыва меток в (x, y) — центр врага, ~600 мс. ≤ 12 частиц + вспышка (+ молния у Грозы).
 * Арт в scale 1; spread — множитель разлёта (прежний параметр scale, можно оставить 2). marks — N меток.
 */
export function playBoom(scene: Phaser.Scene, x: number, y: number, id: BoomId, marks = 1, spread = 2, onDone?: () => void): void {
  x = Math.round(x); y = Math.round(y);
  const [c0, c1, c2] = BOOM_COLOR[id];
  const n = Math.min(12, 5 + Math.max(1, marks) + (marks >= 4 ? 2 : 0));
  const depth = 50;
  const flash = scene.add.image(x, y, 'boom-flash-0').setTint(c1).setBlendMode(Phaser.BlendModes.ADD).setDepth(depth);
  [1, 2, 3].forEach((f, i) => scene.time.delayedCall(60 + i * 70, () => flash.active && flash.setTexture(`boom-flash-${f}`).setTint(f === 1 ? c1 : c0)));
  scene.tweens.add({ targets: flash, alpha: 0, delay: 200, duration: 140, onComplete: () => flash.destroy() });
  if (id === 'storm') {
    const bolt = scene.add.image(x, y + 4, 'boom-bolt').setOrigin(0.5, 1).setDepth(depth + 1);
    // v0.9.1 П91-4: экран в бою стоит — без тряски камеры; молния гаснет один раз (без мигания)
    scene.tweens.add({ targets: bolt, alpha: { from: 1, to: 0 }, delay: 90, duration: 160, ease: 'Stepped', easeParams: [2], onComplete: () => bolt.destroy() });
  }
  const tex: Record<BoomId, string> = { steam: 'fx-puff', magma: 'fx-chunk', flare: 'fx-spark', storm: 'fx-spark', sandwall: 'fx-chunk', spring: 'fx-drop' };
  const S = Math.max(1, spread);
  let left = n;
  const done = () => { if (--left === 0) onDone?.(); };
  for (let i = 0; i < n; i++) {
    const t = i / n, a = t * Math.PI * 2 + (i % 2) * 0.25;
    const col = i % 3 === 0 ? c1 : i % 3 === 1 ? c0 : c2;
    const p = scene.add.image(x, y, tex[id]).setTint(col).setDepth(depth + 1);
    if (id !== 'sandwall' && id !== 'magma') p.setBlendMode(Phaser.BlendModes.ADD);
    const R = (14 + marks * 3) * S;
    let tx = x + Math.cos(a) * R, ty = y + Math.sin(a) * R;
    let ease = 'Cubic.easeOut', dur = 420 + (i % 4) * 60;
    switch (id) {
      case 'steam': tx = x + (t - 0.5) * R; ty = y - (16 + (i % 3) * 8) * S; ease = 'Sine.easeOut'; dur += 220; break;
      case 'magma': tx = x + Math.cos(a) * R * 0.8; ty = y + (8 + (i % 3) * 4) * S; ease = 'Quad.easeIn'; break; // капли падают
      case 'storm': tx = x + (t - 0.5) * R * 1.4; ty = y + ((i % 3) - 1) * R * 0.3; ease = 'Stepped'; dur = 300; break;
      case 'sandwall': tx = x + (t - 0.5) * R * 1.6; ty = y + 6 * S - (i % 4) * 4 * S; ease = 'Back.easeOut'; break;
      case 'spring': tx = x + (t - 0.5) * R; ty = y - (16 + (i % 3) * 5) * S; ease = 'Quad.easeOut'; break;
      default: break;
    }
    scene.tweens.add({
      targets: p, x: Math.round(tx), y: Math.round(ty), alpha: 0, duration: dur, ease,
      onComplete: () => {
        if (id === 'spring' && i % 2 === 0) { // капли родника падают обратно
          p.setAlpha(1).setTint(i % 4 ? c0 : c2);
          scene.tweens.add({ targets: p, y: Math.round(ty + 20 * S), alpha: 0, duration: 260, ease: 'Quad.easeIn', onComplete: () => { p.destroy(); done(); } });
        } else { p.destroy(); done(); }
      },
    });
  }
}

/** Регистрация текстур меток/взрывов (вызывается из generateStaticTextures). */
export function registerMarkArt(scene: Phaser.Scene): void {
  for (const a of markRasters()) {
    if (scene.textures.exists(a.key)) scene.textures.remove(a.key);
    const tex = scene.textures.createCanvas(a.key, a.raster.w, a.raster.h)!;
    a.raster.drawTo(tex.getContext());
    tex.refresh();
  }
}
