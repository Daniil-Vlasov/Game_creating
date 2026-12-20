import Phaser from 'phaser';
import { Raster } from './spriteKit';
import { lerpColor, shade } from './palette';

/**
 * v0.8 «Метки и взрывы» (docs/design/marks-v0.8.md, src/data/marks.json). Вызовы ставит @ui-designer.
 * Текстуры (регистрирует registerMarkArt из generateStaticTextures):
 *   icon-markHeat|markDraft|markDust|markDamp      11×11 — значок метки (контур включён), ключи = marks.json → icon;
 *   icon-boomSteam|boomMagma|boomFlare|boomStorm|boomSand|boomSpring 11×11 — значок взрыва;
 *   mark-<heat|draft|dust|damp>-<1..5>              16×22 — медальон метки над врагом: тёмный диск + кольцо стихии
 *                                                   + плашка из 5 гнёзд стака (заполнено n); на 5 — золотая кайма «лимит»;
 *   boom-flash 24×24, boom-bolt 9×28 — вспышка и молния для эффектов взрыва.
 * Медальон читается на любом из 7 фонов: тёмная подложка и чёрный контур не зависят от неба.
 */

export type MarkId = 'heat' | 'draft' | 'dust' | 'damp';
export type BoomId = 'steam' | 'magma' | 'flare' | 'storm' | 'sandwall' | 'spring';

export const MARK_COLOR: Record<MarkId, [number, number]> = {
  heat: [0xe0603a, 0xffd870], draft: [0x7ec4e0, 0xe0f4ff], dust: [0xa07a3a, 0xe8c890], damp: [0x3a7ad0, 0xa8d8f0],
};
const MARK_ICON: Record<MarkId, string> = { heat: 'markHeat', draft: 'markDraft', dust: 'markDust', damp: 'markDamp' };
const BOOM_ICON: Record<BoomId, string> = { steam: 'boomSteam', magma: 'boomMagma', flare: 'boomFlare', storm: 'boomStorm', sandwall: 'boomSand', spring: 'boomSpring' };
/** Цвета частиц взрыва: [основной, светлый, тёмный]. */
export const BOOM_COLOR: Record<BoomId, [number, number, number]> = {
  steam: [0xd8e4ee, 0xffffff, 0x8aa0b4], magma: [0xe8602a, 0xffd060, 0x6a1a10], flare: [0xffc040, 0xfff4c0, 0xe0603a],
  storm: [0x9ad0ff, 0xf0faff, 0x3a4a8a], sandwall: [0xc8a060, 0xf0dca0, 0x6a4a24], spring: [0x5ab0e8, 0xd0f0ff, 0x4aa060],
};

type Glyph = { rows: string[]; colors: Record<string, number> };
/** Рисунки 9×9 (контур добавляется). */
const GLYPHS: Record<string, Glyph> = {
  markHeat: { rows: ['....a....', '...ab....', '...abb.a.', '..abbbab.', '.abbcbbb.', '.abccccb.', '.abcddcb.', '..abddba.', '...aaaa..'], colors: { a: 0xa02a18, b: 0xe0603a, c: 0xffa040, d: 0xffe890 } },
  markDraft: { rows: ['.........', '.aaaaab..', 'a.....ab.', '..bbbb.a.', '.b....b..', 'aaaaa.b..', '.....ab..', 'bbbbba...', '.........'], colors: { a: 0xe0f4ff, b: 0x5aa0c8 } },
  markDust: { rows: ['..a...a..', '.a.a.a.a.', '..a...a..', '....a....', '.a..b..a.', '...bcb...', '..bcccb..', '.bcccccb.', 'bbbbbbbbb'], colors: { a: 0xe8c890, b: 0x6a4a24, c: 0xa07a3a } },
  markDamp: { rows: ['..a......', '.aba..a..', '.aba.aba.', 'abcba.a..', 'abbba....', '.aaa..a..', '.....aba.', '....abcba', '.....aaa.'], colors: { a: 0x1e4a90, b: 0x3a7ad0, c: 0xa8d8f0 } },
  boomSteam: { rows: ['..a...a..', '.a.a.a.a.', '..a.a.a..', '.a.a.a...', '..a...a..', 'bbbbbbbbb', 'bcccdcccb', '.bcccccb.', '..bbbbb..'], colors: { a: 0xe0e8f0, b: 0x1e4a90, c: 0x3a7ad0, d: 0xff8030 } },
  boomMagma: { rows: ['...c.c...', '..c.d.c..', '...ddd...', '..aadaa..', '.abddba..', 'abbdbbba.', 'abdddbbba', 'aabbbbbaa', '.aaaaaaa.'], colors: { a: 0x3a2418, b: 0x7a4a2a, c: 0xffd060, d: 0xff6020 } },
  boomFlare: { rows: ['a...a...a', '.a..a..a.', '..abbba..', '..bcccb..', 'aabcdcbaa', '..bcccb..', '..abbba..', '.a..a..a.', 'a...a...a'], colors: { a: 0xe0603a, b: 0xffa040, c: 0xffe070, d: 0xffffff } },
  boomStorm: { rows: ['..aaaa...', '.abbbba..', 'abbbbbbaa', 'aaaaaaaaa', '....cc...', '...cc....', '..cccc...', '....cc...', '...c.....'], colors: { a: 0x3a4a6a, b: 0x7a8aa8, c: 0xfff060 } },
  boomSand: { rows: ['.a..a..a.', 'a.a...a.a', '.........', 'bcbbcbbcb', 'bbbbbbbbb', 'bbcbbbcbb', 'bbbbbbbbb', 'bcbbcbbcb', 'ddddddddd'], colors: { a: 0xe8d090, b: 0xb88a48, c: 0x6a4a24, d: 0x4a3418 } },
  boomSpring: { rows: ['....a....', '..a.b.a..', '.a.aba.a.', '...aba...', '....b....', 'c...b...c', 'cc.aba.cc', 'ddddddddd', '.ddddddd.'], colors: { a: 0xd0f0ff, b: 0x5ab0e8, c: 0x4aa060, d: 0x5a4a3a } },
};
const OUT = 0x0e070a;

function glyphRaster(g: Glyph): Raster {
  const r = new Raster(9, 9);
  g.rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.' && g.colors[ch] !== undefined) r.set(x, y, g.colors[ch]); }));
  return r.outlined(OUT);
}

/** Медальон метки над врагом: 16×22, стак n (1..5). */
export function markBadgeRaster(id: MarkId, n: number): Raster {
  const r = new Raster(16, 22);
  const [col, hi] = MARK_COLOR[id];
  const full = n >= 5;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.hypot(x - 7.5, y - 7.5);
    if (d > 7.9) continue;
    r.set(x, y, d > 7 ? OUT : d > 5.9 ? (full ? (y < 8 ? 0xffe070 : 0xc9a227) : y < 7 ? shade(col, 0.2) : shade(col, -0.35)) : lerpColor(0x140a10, col, Math.max(0, 0.22 - d * 0.03)));
  }
  const g = GLYPHS[MARK_ICON[id]];
  g.rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.' && g.colors[ch] !== undefined) r.set(x + 3, y + 3, g.colors[ch]); }));
  // плашка стака
  r.rect(0, 16, 16, 6, OUT);
  r.rect(1, 17, 14, 4, 0x241a20);
  for (let i = 0; i < 5; i++) {
    const x = 1 + i * 3;
    if (i < n) { r.rect(x, 17, 2, 4, full ? 0xffd040 : col); r.set(x, 17, full ? 0xfff4c0 : hi); r.set(x + 1, 20, shade(full ? 0xc9a227 : col, -0.35)); }
    else { r.rect(x, 18, 2, 2, 0x3a2e34); }
  }
  // стык диска и плашки
  r.set(7, 16, full ? 0xffe070 : col); r.set(8, 16, full ? 0xffe070 : col);
  return r;
}

function flashRaster(): Raster {
  const r = new Raster(24, 24);
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    const d = Math.hypot(x - 11.5, y - 11.5) / 12;
    if (d > 1) continue;
    const ray = Math.abs(x - 11.5) < 1 || Math.abs(y - 11.5) < 1 || Math.abs(Math.abs(x - 11.5) - Math.abs(y - 11.5)) < 1;
    const lv = d < 0.3 ? 0xffffff : d < 0.55 ? 0xd8d8d8 : (ray || ((x + y) & 1)) && d < 0.85 ? 0x9a9a9a : ray ? 0x6a6a6a : -1;
    if (lv >= 0) r.set(x, y, lv);
  }
  return r;
}

function boltRaster(): Raster {
  const r = new Raster(7, 26);
  const pts: [number, number][] = [[4, 0], [2, 6], [5, 9], [1, 15], [4, 18], [2, 25]];
  for (let i = 0; i < pts.length - 1; i++) {
    r.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], 0xffffff);
    r.line(pts[i][0] + 1, pts[i][1], pts[i + 1][0] + 1, pts[i + 1][1], 0xb8d8ff);
  }
  return r.outlined(0x3a4a8a);
}

/** Все растры меток/взрывов (ключ → растр). */
export function markRasters(): { key: string; raster: Raster }[] {
  const out: { key: string; raster: Raster }[] = [];
  for (const [k, g] of Object.entries(GLYPHS)) out.push({ key: `icon-${k}`, raster: glyphRaster(g) });
  for (const id of Object.keys(MARK_COLOR) as MarkId[]) for (let n = 1; n <= 5; n++) out.push({ key: `mark-${id}-${n}`, raster: markBadgeRaster(id, n) });
  out.push({ key: 'boom-flash', raster: flashRaster() }, { key: 'boom-bolt', raster: boltRaster() });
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
 * Медальон метки в (x, y) — центр диска. Ставьте над HP врага в ряд с шагом 18 × scale.
 * Рекомендуемый scale = 1 (16×22) в сцене боя. Возвращает Image; обновление стака — setMarkStack.
 */
export function addMarkBadge(scene: Phaser.Scene, x: number, y: number, id: MarkId, stack: number, scale = 1): Phaser.GameObjects.Image {
  return scene.add.image(x, y, markTex(id, stack)).setOrigin(0.5, 8 / 22).setScale(scale);
}

/** Обновить стак медальона с «пинком» (рост — вспышка, n=5 — дрожь). 0 — медальон гаснет и удаляется. */
export function setMarkStack(scene: Phaser.Scene, img: Phaser.GameObjects.Image, id: MarkId, stack: number): void {
  if (stack <= 0) {
    scene.tweens.add({ targets: img, alpha: 0, scale: img.scale * 1.4, duration: 180, onComplete: () => img.destroy() });
    return;
  }
  const s = img.scale;
  img.setTexture(markTex(id, stack));
  scene.tweens.add({ targets: img, scale: { from: s * 1.35, to: s }, duration: 200, ease: 'Back.easeOut' });
  if (stack >= 5) scene.tweens.add({ targets: img, x: img.x + s, duration: 40, yoyo: true, repeat: 3 });
}

/**
 * Эффект взрыва меток в (x, y) — центр врага. ≤ 12 частиц + 1 вспышка (+ 1 молния у Грозы). ~600 мс.
 * marks — N сдетонировавших меток (больше меток — больше частиц и шире разлёт). onDone — конец эффекта.
 */
export function playBoom(scene: Phaser.Scene, x: number, y: number, id: BoomId, marks = 1, scale = 2, onDone?: () => void): void {
  const [c0, c1, c2] = BOOM_COLOR[id];
  const n = Math.min(12, 5 + Math.max(1, marks) + (marks >= 4 ? 2 : 0));
  const S = scale;
  const depth = 50;
  const flash = scene.add.image(x, y, 'boom-flash').setScale(S * 0.5).setTint(c1).setBlendMode(Phaser.BlendModes.ADD).setDepth(depth);
  scene.tweens.add({ targets: flash, scale: S * (1.2 + marks * 0.1), alpha: 0, duration: id === 'flare' ? 420 : 280, ease: 'Cubic.easeOut', onComplete: () => flash.destroy() });
  if (id === 'storm') {
    const bolt = scene.add.image(x, y - 6 * S, 'boom-bolt').setScale(S).setOrigin(0.5, 1).setDepth(depth + 1).setAlpha(0);
    bolt.y = y + 4 * S;
    scene.tweens.add({ targets: bolt, alpha: { from: 1, to: 0 }, duration: 90, yoyo: true, repeat: 1, onComplete: () => bolt.destroy() });
    scene.cameras.main.shake(120, 0.004);
  }
  if (id === 'magma') scene.cameras.main.shake(90, 0.003);
  let left = n;
  const done = () => { if (--left === 0) onDone?.(); };
  for (let i = 0; i < n; i++) {
    const t = i / n, a = t * Math.PI * 2 + Math.random() * 0.4;
    const col = i % 3 === 0 ? c1 : i % 3 === 1 ? c0 : c2;
    const sz = (id === 'steam' || id === 'sandwall' ? 2 : 1) * S;
    const p = scene.add.rectangle(x, y, sz, sz, col).setDepth(depth + 1);
    if (id !== 'sandwall' && id !== 'magma') p.setBlendMode(Phaser.BlendModes.ADD);
    const spread = (14 + marks * 3) * S;
    let tx = x + Math.cos(a) * spread, ty = y + Math.sin(a) * spread;
    let ease = 'Cubic.easeOut', dur = 420 + Math.random() * 220;
    switch (id) {
      case 'steam': tx = x + (Math.random() - 0.5) * spread; ty = y - (16 + Math.random() * 20) * S; ease = 'Sine.easeOut'; dur += 200; break;
      case 'magma': tx = x + Math.cos(a) * spread * 0.8; ty = y + (10 + Math.random() * 10) * S; ease = 'Quad.easeIn'; break; // капли падают
      case 'storm': tx = x + (Math.random() - 0.5) * spread * 1.4; ty = y + (Math.random() - 0.3) * spread * 0.6; ease = 'Stepped'; dur = 300; break;
      case 'sandwall': tx = x + (t - 0.5) * spread * 1.6; ty = y + 6 * S - Math.random() * 14 * S; ease = 'Back.easeOut'; break;
      case 'spring': tx = x + (t - 0.5) * spread; ty = y - (18 + Math.random() * 10) * S; ease = 'Quad.easeOut'; break;
      default: break;
    }
    scene.tweens.add({
      targets: p, x: tx, y: ty, alpha: 0, duration: dur, ease,
      onComplete: () => {
        if (id === 'spring' && i % 2 === 0) { // капли родника падают обратно
          p.setAlpha(1).setFillStyle(i % 4 ? c0 : c2);
          scene.tweens.add({ targets: p, y: ty + 22 * S, alpha: 0, duration: 260, ease: 'Quad.easeIn', onComplete: () => { p.destroy(); done(); } });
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
