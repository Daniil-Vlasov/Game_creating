import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { game } from '../core/GameState';
import { uiPalette } from '../visual/palette';
import { buttonTexture, frameTexture } from '../visual/textures';
import { buildLabel } from '../visual/pixelFont';
import { VIEW_MAX, pinCorner } from './viewport';

export const W = 640;
export const H = 400;
/** Пиксельный шрифт с кириллицей (npm @fontsource/press-start-2p, грузится в main.ts до старта). */
export const FONT_FAMILY = 'Press Start 2P';
export const FONT = `"${FONT_FAMILY}", monospace`;

/**
 * Кегли шрифта. Press Start 2P нарисован на сетке 8×8: чётким он получается только на кратных 8 px
 * (8 — основной текст, 16 — заголовки и крупные числа, 24/32 — «удары» итогов).
 * Любой запрошенный размер приводится к ближайшему чёткому (≤12→8, ≤20→16, ≤28→24, иначе 32).
 */
export const FS = { body: 8, title: 16, big: 24, huge: 32 } as const;
export function crispSize(size: number): number {
  return size <= 12 ? 8 : size <= 20 ? 16 : size <= 28 ? 24 : 32;
}
/** Обводка тоже должна быть чётной (контур по 1/2 px на сторону), иначе края мылятся. */
export function crispStroke(t: number): number {
  return t <= 0 ? 0 : Math.max(2, Math.floor(t / 2) * 2);
}

/** Символы, которых нет в шрифте, — заменяем на ближайшие имеющиеся (иначе браузер подставит мыльный системный). */
const GLYPH_FIX: Record<string, string> = {
  '−': '-', '→': '>', '←': '<', '⚔': '', '⛨': '', '☠': '', '♪': '', '⬇': '', '⋮': ':', '≡': '=',
  '≈': '~', '≥': '>=', '≤': '<=', '★': '*', '✦': '*', '×': 'x', '…': '...',
};
const GLYPH_RE = new RegExp(`[${Object.keys(GLYPH_FIX).join('')}]`, 'g');
export function pixSafe(s: string): string {
  return s.replace(GLYPH_RE, (ch) => GLYPH_FIX[ch]).replace(/^ +| +$/gm, '');
}

/** Контур пиксельного текста — с прямыми углами (Phaser по умолчанию скругляет и мылит углы букв). */
const styleProto = Phaser.GameObjects.TextStyle.prototype as unknown as {
  syncStyle(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void;
};
const baseSync = styleProto.syncStyle;
styleProto.syncStyle = function (canvas, ctx) {
  baseSync.call(this, canvas, ctx);
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'square';
  ctx.miterLimit = 2;
};

type GlRenderer = Phaser.Renderer.WebGL.WebGLRenderer;
type TextInternals = { renderer: GlRenderer | Phaser.Renderer.Canvas.CanvasRenderer | null };

/**
 * Text с пиксельным шрифтом: подменяет недостающие глифы и держит обводку чётной.
 * Загрузка в GPU отложена до отрисовки: txt().setStroke().setWordWrapWidth() и setText() в create()
 * перерисовывают canvas 3–4 раза, а texImage2D — один раз и только для видимого текста (рывок входа в бой).
 * Размеры (width/height/origin) по-прежнему считаются сразу.
 */
export class PixText extends Phaser.GameObjects.Text {
  /** canvas перерисован, GPU-текстура устарела. Без инициализатора поля: updateText зовётся из конструктора Text. */
  declare private glStale?: boolean;

  override updateText(): this {
    const self = this as unknown as TextInternals;
    const r = self.renderer;
    if (!r || !(r as GlRenderer).gl) return super.updateText();
    self.renderer = null; // Text.updateText грузит текстуру только при наличии renderer.gl
    try { super.updateText(); } finally { self.renderer = r; }
    this.glStale = true;
    return this;
  }

  /** Перед отрисовкой: одна загрузка canvas в GPU за все изменения с прошлого кадра. */
  syncGl(): void {
    if (!this.glStale) return;
    this.glStale = false;
    const r = (this as unknown as TextInternals).renderer as GlRenderer | null;
    if (!r?.gl) return;
    const src = this.frame.source;
    src.glTexture = r.canvasToTexture(this.canvas, src.glTexture ?? undefined, true);
  }

  override setText(value: string | string[]): this {
    return super.setText(Array.isArray(value) ? value.map(pixSafe) : pixSafe(String(value)));
  }

  override setStroke(color: string, thickness: number): this {
    return super.setStroke(color, crispStroke(thickness));
  }

  override setFontSize(size: number | string): this {
    return super.setFontSize(typeof size === 'number' ? `${crispSize(size)}px` : size);
  }
}

{
  // renderWebGL у Text — из миксина (в d.ts не объявлен как метод класса): оборачиваем на прототипе PixText
  const proto = PixText.prototype as unknown as { renderWebGL: (this: PixText, ...a: unknown[]) => void };
  const baseRender = proto.renderWebGL;
  proto.renderWebGL = function (this: PixText, ...a: unknown[]) {
    this.syncGl();
    baseRender.apply(this, a);
  };
}

/**
 * Метрики шрифта по кеглю: TextStyle без metrics меряет шрифт заново (canvas + getImageData) на каждый текст —
 * половина цены создания Text. Меряем один раз на кегль (после загрузки шрифта в main.ts) и отдаём готовые.
 */
const METRICS = new Map<number, Phaser.Types.GameObjects.Text.TextMetrics>();
function rememberMetrics(t: Phaser.GameObjects.Text, px: number): void {
  if (METRICS.has(px) || !document.fonts?.check(`${px}px ${FONT}`)) return;
  METRICS.set(px, t.style.getTextMetrics());
}

export function pixStyle(size: number, color: string): Phaser.Types.GameObjects.Text.TextStyle {
  const px = crispSize(size);
  const metrics = METRICS.get(px);
  return { fontFamily: FONT, fontSize: `${px}px`, color, resolution: 1, align: 'center', lineSpacing: 4, ...(metrics ? { metrics: { ...metrics } } : {}) };
}

export function txt(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  size = 8,
  color = '#ffffff',
  origin: [number, number] = [0.5, 0.5],
): PixText {
  const t = new PixText(scene, x, y, text, pixStyle(size, color));
  rememberMetrics(t, crispSize(size));
  scene.add.existing(t);
  return t.setOrigin(origin[0], origin[1]);
}

export interface Button extends Phaser.GameObjects.Container {
  setEnabled(on: boolean): Button;
  setLabel(label: string): Button;
}

/** Кнопка для тача: большая зона нажатия, реакция на pointerdown→pointerup внутри. */
export function button(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  onClick: () => void,
  color?: number,
): Button {
  const ui = uiPalette(game.darkness);
  const fill = color ?? ui.accent;
  const c = scene.add.container(x, y) as Button;
  const bg = scene.add.image(0, 1, buttonTexture(scene, Math.round(w), Math.round(h), fill));
  const shadow = scene.add.rectangle(0, 0, 1, 1, 0, 0);
  const t = txt(scene, 0, 0, label, FS.body, ui.accentText);
  c.add([shadow, bg, t]);
  c.setSize(w, h);
  c.setInteractive({ useHandCursor: true });
  let enabled = true;
  let pressed = false;
  c.on('pointerdown', () => {
    if (!enabled) return;
    pressed = true;
    bg.y = 3;
    t.y = 2;
  });
  const release = (fire: boolean) => {
    if (!pressed) return;
    pressed = false;
    bg.y = 1;
    t.y = 0;
    if (fire && enabled) {
      Sound.click();
      onClick();
    }
  };
  c.on('pointerup', () => release(true));
  c.on('pointerout', () => release(false));
  c.setEnabled = (on: boolean) => {
    enabled = on;
    c.setAlpha(on ? 1 : 0.45);
    return c;
  };
  c.setLabel = (l: string) => {
    t.setText(l);
    return c;
  };
  return c;
}

export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, alpha = 0.97): Phaser.GameObjects.Image {
  const ui = uiPalette(game.darkness);
  return scene.add.image(x, y, frameTexture(scene, Math.round(w), Math.round(h), ui.style)).setAlpha(alpha);
}

/**
 * Верхняя полоса: HP, золото, этап, версия билда, звук. Возвращает функцию обновления.
 * v0.9: полоса — на всю ширину экрана; HP/золото прижаты к левому краю видимой области, звук — к правому
 * (с отступом от выреза, src/ui/viewport.ts); на планшете 16:10 — как в v0.8.
 */
export function topBar(scene: Phaser.Scene, title: string): () => void {
  const bar = scene.add.container(0, 0).setScrollFactor(0).setDepth(900);
  const bw = VIEW_MAX.right - VIEW_MAX.left;
  bar.add(scene.add.rectangle(VIEW_MAX.left, VIEW_MAX.top, bw, 24 - VIEW_MAX.top, 0x0a0610, 0.88).setOrigin(0));
  bar.add(scene.add.rectangle(VIEW_MAX.left, 24, bw, 1, 0x5a4030, 0.9).setOrigin(0, 0.5));
  // v0.9.1 (RE-2): сердце и звук — с угловым отступом телефона (скругление 40 CSS-px), HP/золото и зона касания
  // звука сдвигаются вместе с ними; на планшете 16:10 — как в v0.9.0.
  const heart = scene.add.image(13, 12, 'icon-heart').setScale(2);
  const hp = txt(scene, 26, 12, '', FS.body, '#ff9a9a', [0, 0.5]);
  const coin = scene.add.image(122, 12, 'icon-coin').setScale(2);
  const gold = txt(scene, 135, 12, '', FS.body, '#ffd860', [0, 0.5]);
  const half = (o: Phaser.GameObjects.Image) => ({ l: -o.displayWidth / 2, r: o.displayWidth / 2, t: -o.displayHeight / 2, b: o.displayHeight / 2 });
  pinCorner(scene, heart, 'left', 13, 'top', null, half(heart), 'x', [{ obj: hp, dx: 26 }, { obj: coin, dx: 122 }, { obj: gold, dx: 135 }]);
  bar.add([heart, coin]);
  const label = txt(scene, W / 2, 12, title, FS.body, '#f0e4cc');
  // Звук: иконка-нота в квадрате ≥ 24px (тач)
  const muteHit = scene.add.rectangle(W - 14, 12, 26, 24, 0x000000, 0.001);
  const mute = scene.add.image(W - 14, 12, 'icon-note').setScale(2).setAlpha(Sound.muted ? 0.35 : 1);
  pinCorner(scene, mute, 'right', 14, 'top', null, half(mute), 'x', [{ obj: muteHit, dx: 14 }]);
  muteHit.setInteractive({ useHandCursor: true }).on('pointerup', () => {
    Sound.setMuted(!Sound.muted);
    mute.setAlpha(Sound.muted ? 0.35 : 1);
  });
  bar.add([hp, gold, label, muteHit, mute]);
  pinBuildLabel(scene);
  const refresh = () => {
    hp.setText(`${game.hp}/${game.maxHp}`);
    gold.setText(`${game.gold}`);
  };
  refresh();
  return refresh;
}

/**
 * Метка билда — правый нижний угол видимой области (с отступом от выреза), пиксельный шрифт ×1.
 * v0.9.1 (RE-2): на телефоне сдвигается влево из-под скругления угла (40 CSS-px), остаётся в нижней строке
 * (выше — кнопки сцен: лавка «В путь» до y 388); на 16:10 — как в v0.9.0.
 */
export function pinBuildLabel(scene: Phaser.Scene): Phaser.GameObjects.Image {
  const img = buildLabel(scene, W, H);
  return pinCorner(scene, img, 'right', 2, 'bottom', 2, { l: -img.displayWidth, r: 0, t: -img.displayHeight, b: 0 });
}

/** Плавающий текст (урон, +золото и т.п.). */
export function floatText(scene: Phaser.Scene, x: number, y: number, text: string, color: string, size = 16, rise = 30): void {
  const t = txt(scene, x, y, text, size, color).setStroke('#000000', 2).setDepth(100);
  scene.tweens.add({ targets: t, y: y - rise, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
}

export function fadeTo(scene: Phaser.Scene, key: string, data?: object): void {
  scene.cameras.main.fadeOut(300, 0, 0, 0);
  scene.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => scene.scene.start(key, data));
}
