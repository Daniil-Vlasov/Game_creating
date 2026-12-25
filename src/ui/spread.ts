import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { fmt } from '../core/format';
import { Pix, canvasTexture, rng } from '../visual/pixelArt';
import { lerpColor } from '../visual/palette';
import { fullRect } from './viewport';
import { FS, W, button, txt } from './widgets';

/** Чернила дневника: основной текст, бледный, киноварь, охра. */
export const INK = { main: '#3a2414', dim: '#7a5a3a', red: '#8a2414', blue: '#1e4a8a', gold: '#8a5a00', green: '#2a6a1a' } as const;
const INK_N = 0x3a2414;
export const SPREAD = { w: 616, h: 332, top: 44, left: 12 } as const;
/** Поля страниц: левая и правая (x, ширина), верх и низ текста. */
export const PAGE = { lx: 40, rx: 340, w: 262, y: 66, bottom: 336 } as const;

/** Разворот старой книги: два листа с неровным краем, пятнами и тенью у корешка. single — одна страница. */
export function paperTexture(scene: Phaser.Scene, w: number, h: number, single = false): string {
  const key = `paper-${w}x${h}-${single ? 1 : 2}`;
  if (scene.textures.exists(key)) return key;
  const aw = w / 2, ah = h / 2;
  canvasTexture(scene, key, aw, ah, (p) => {
    const r = rng(aw * 7 + ah);
    // кожаный переплёт
    p.rect(1, 0, aw - 2, ah, 0x1a0e0a); p.rect(0, 1, aw, ah - 2, 0x1a0e0a);
    p.rect(1, 1, aw - 2, ah - 2, 0x5a3018); p.rect(1, 1, aw - 2, 1, 0x8a5228); p.rect(1, ah - 2, aw - 2, 1, 0x38190c);
    for (const [x, y] of [[2, 2], [aw - 7, 2], [2, ah - 7], [aw - 7, ah - 7]]) { p.rect(x, y, 5, 5, 0xc9962a); p.rect(x + 1, y + 1, 3, 3, 0x8a6418); p.px(x + 2, y + 2, 0xffe08a); }
    const edgeT = Array.from({ length: aw }, () => (r() < 0.12 ? 1 : 0)), edgeB = Array.from({ length: aw }, () => (r() < 0.14 ? 1 : 0));
    const mid = aw / 2;
    const blots = Array.from({ length: 11 }, () => [r() * aw, r() * ah, 6 + r() * 16] as const);
    for (let y = 5; y < ah - 5; y++) for (let x = 5; x < aw - 5; x++) {
      if (y < 5 + edgeT[x] || y >= ah - 5 - edgeB[x]) { p.px(x, y, 0x9a7a4a); continue; }
      const e = Math.min(x - 5, y - 5, aw - 6 - x, ah - 6 - y);
      let c = 0xf3e4bf;
      c = lerpColor(c, 0xd8bc84, Math.max(0, 1 - e / 7) * 0.75 * (0.6 + Pix.bayer(x, y) * 0.7));
      for (const [bx, by, br] of blots) { const d = Math.hypot(x - bx, y - by) / br; if (d < 1) c = lerpColor(c, 0xd9bf8c, (1 - d) * 0.3 + (d > 0.86 ? 0.16 : 0)); }
      if (!single) {
        const s = Math.abs(x + 0.5 - mid);
        if (s < 13) c = lerpColor(c, 0x7a5228, (1 - s / 13) ** 2 * 0.75);
      }
      if (r() < 0.02) c = lerpColor(c, 0xb89a62, 0.35);
      p.px(x, y, c);
    }
    if (!single) p.rect(Math.floor(mid), 5, 1, ah - 10, 0x5a3818);
  });
  return key;
}

/** Полоска, начерченная пером: дрожащий контур, штриховка заливки. frac 0..1. */
export function inkBar(scene: Phaser.Scene, x: number, y: number, w: number, frac: number, color: number, h = 10): Phaser.GameObjects.Image {
  const aw = Math.round(w / 2), ah = Math.round(h / 2);
  const fill = Math.max(frac > 0 ? 2 : 0, Math.round((aw - 2) * Math.min(1, frac)));
  const key = `inkbar-${aw}-${ah}-${fill}-${color.toString(16)}`;
  if (!scene.textures.exists(key)) {
    canvasTexture(scene, key, aw, ah + 2, (p) => {
      const r = rng(aw + fill * 13 + color);
      for (let i = 1; i <= fill; i++) for (let j = 1; j < ah; j++) {
        const hatch = (i + j * 2) % 5 === 0;
        if (i === fill && r() < 0.5) continue; // мазок обрывается неровно
        p.px(i, j + (r() < 0.04 ? 1 : 0), hatch ? lerpColor(color, INK_N, 0.4) : j === 1 ? lerpColor(color, 0xffffff, 0.3) : color);
      }
      for (let i = 0; i < aw; i++) { p.px(i, r() < 0.07 ? 1 : 0, INK_N, 0.75); p.px(i, ah + (r() < 0.07 ? -1 : 0), INK_N, 0.75); }
      for (let j = 0; j <= ah; j++) { p.px(0, j, INK_N, 0.75); p.px(aw - 1, j, INK_N, 0.75); }
    });
  }
  return scene.add.image(x, y, key).setOrigin(0, 0.5).setScale(2);
}

export interface SpreadTab { label: string; pages: () => number; render: (page: number, add: <T extends Phaser.GameObjects.GameObject>(o: T) => T, refresh: () => void) => void; /** Есть непрочитанное: огонек на закладке. */ news?: () => boolean }

/** Книга на весь экран: закладки сверху, разворот, внизу листание и «Закрыть». */
export function openSpread(scene: Phaser.Scene, title: string, tabs: SpreadTab[], onClose?: () => void, closeLabel: string = STR.itemClose, first = 0): void {
  const layer = scene.add.container(0, 0).setDepth(920);
  const close = (): void => { layer.destroy(); onClose?.(); };
  layer.add(fullRect(scene, 0x05030a, 0.84).setInteractive());
  layer.add(scene.add.image(W / 2, SPREAD.top + SPREAD.h / 2, paperTexture(scene, SPREAD.w, SPREAD.h)).setScale(2).setInteractive());
  layer.add(txt(scene, W / 2, 12, title, FS.title, '#ffe9b8').setStroke('#1a0c10', 3));
  let tab = first, page = 0;
  const tw = Math.min(110, Math.floor((SPREAD.w - 24) / tabs.length));
  // закладок много - ширина по слову, иначе поровну
  const labels = tabs.map((t) => txt(scene, 0, 36, t.label, FS.body, INK.main)), need = labels.map((l) => Math.ceil(l.width) + 10);
  const spare = (SPREAD.w - 24 - need.reduce((a, b) => a + b, 0)) / tabs.length, even = Math.max(...need) <= tw;
  let from = W / 2 - (even ? tw * tabs.length : SPREAD.w - 24) / 2;
  const marks = tabs.map((t, i) => {
    const w = even ? tw : need[i] + spare, x = Math.round(from + w / 2);
    from += w;
    const bg = scene.add.rectangle(x, 36, Math.round(w) - 6, 24, 0x8a5a2b).setStrokeStyle(2, 0x1a0e0a).setInteractive({ useHandCursor: true });
    const l = labels[i].setX(x), dot = scene.add.circle(x + w / 2 - 6, 26, 4, 0xff4a34).setStrokeStyle(1, 0x2a0608).setVisible(!!t.news?.());
    let down = false;
    bg.on('pointerdown', () => { down = true; });
    bg.on('pointerout', () => { down = false; });
    bg.on('pointerup', () => { if (!down) return; down = false; if (tab === i) return; tab = i; page = 0; Sound.pageTurn(); render(); });
    layer.add([bg, l, dot]);
    return { bg, l, dot, news: t.news };
  });
  let body = scene.add.container(0, 0);
  layer.add(body);
  const prev = button(scene, 92, 386, 120, 26, STR.diary.prev, () => { page--; Sound.pageTurn(); render(); });
  const next = button(scene, W - 92, 386, 120, 26, STR.diary.next, () => { page++; Sound.pageTurn(); render(); });
  const num = txt(scene, 186, 386, '', FS.body, '#e8d8b8');
  layer.add([prev, next, num, button(scene, W / 2, 386, 140, 26, closeLabel, close)]);
  function render(): void {
    body.destroy();
    body = scene.add.container(0, 0);
    layer.add(body);
    marks.forEach((m, i) => { m.bg.setFillStyle(i === tab ? 0xf3e4bf : 0xa87a44); m.l.setColor(i === tab ? INK.red : '#2a1608'); });
    const n = tabs[tab].pages();
    page = Phaser.Math.Clamp(page, 0, n - 1);
    prev.setVisible(page > 0);
    next.setVisible(page < n - 1);
    num.setText(n > 1 ? fmt(STR.diary.page, { n: page + 1, m: n }) : '');
    tabs[tab].render(page, (o) => { body.add(o); return o; }, render);
    marks.forEach((m) => m.dot.setVisible(!!m.news?.()));
  }
  render();
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 160 });
  Sound.pageTurn();
}

/** Заголовок страницы с росчерком. Возвращает y под ним. */
export function pageHead(scene: Phaser.Scene, add: (o: Phaser.GameObjects.GameObject) => unknown, x: number, y: number, text: string, w: number = PAGE.w): number {
  const t = txt(scene, x + w / 2, y + 10, text, FS.title, INK.red);
  add(t);
  add(scene.add.rectangle(x, y + 24, w, 1, INK_N, 0.55).setOrigin(0, 0));
  add(scene.add.rectangle(x + w / 2, y + 24, 6, 6, 0x8a2414).setAngle(45));
  return y + 34;
}

