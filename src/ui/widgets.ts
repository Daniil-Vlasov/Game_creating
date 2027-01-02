import { trophyTexture } from './woodArt';
import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { RARITIES } from '../core/data';
import { saveSettings, settings } from '../core/save';
import { faceButton } from './dossierView';
import { lanternIcon, openLantern } from './lantern';
import { game } from '../core/GameState';
import type { Rarity } from '../core/types';
import { uiPalette } from '../visual/palette';
import { plankTexture } from './plank';
import { frameTexture } from '../visual/textures';
import { buildLabel } from '../visual/pixelFont';
import { VIEW_MAX, pinCorner, textResolution } from './viewport';
import { painted } from '../visual/prepaint';

export const W = 640;
export const H = 400;
/**
 * Шрифт игры v0.9.1 (гейт А, вариант В2): Kurale везде (книжный с засечками, кириллица + латиница),
 * недостающие в нём → ← ≥ ≤ ★ — из Trail Symbols. Файлы в сборке (src/assets/fonts/), грузятся в main.ts до старта.
 * Метка билда остаётся пиксельной (src/visual/pixelFont.ts).
 */
export const FONT_FAMILY = 'Kurale';
export const SYMBOL_FAMILY = 'Trail Symbols';
export const FONT = `"${FONT_FAMILY}", "${SYMBOL_FAMILY}", serif`;

/**
 * Кегли. Вызовы по-прежнему передают ступени FS (8 — основной текст, 16 — заголовки и крупные числа,
 * 24/32 — «удары» итогов) — раскладка экранов рассчитана на них; fontPx переводит ступень в кегль Kurale
 * по превью В2 (8→12, 16→18, 24→26, 32→34 логических px). Промежуточные размеры — к ближайшей ступени.
 */
export const FS = { body: 8, title: 16, big: 24, huge: 32 } as const;
const KURALE_PX: Record<number, number> = { 8: 12, 16: 18, 24: 26, 32: 34 };
export function fontPx(size: number): number {
  return KURALE_PX[size <= 12 ? 8 : size <= 20 ? 16 : size <= 28 ? 24 : 32];
}
/**
 * Обводка: Phaser рисует контур по центру линии буквы, наружу выходит половина. Вызовы передают «пиксельные» 2–4;
 * для Kurale берём ¾ (2 → 1.5, 3 → 2.25, 4 → 3): снаружи 0.75–1.5 px — буква читается на любом фоне и не «толстеет».
 */
export function textStroke(t: number): number {
  return t <= 0 ? 0 : Math.min(3, Math.max(1.5, t * 0.75));
}

/** Символы, которых нет ни в Kurale, ни в Trail Symbols, — ближайшие имеющиеся (иначе браузер подставит системный). */
const GLYPH_FIX: Record<string, string> = { '⚔': '', '⛨': '', '☠': '', '♪': '', '⬇': '', '⋮': ':', '≡': '=', '≈': '~', '≲': '≤', '✦': '★' };
const GLYPH_RE = new RegExp(`[${Object.keys(GLYPH_FIX).join('')}]`, 'g');
export function glyphSafe(s: string): string {
  return s.replace(GLYPH_RE, (ch) => GLYPH_FIX[ch]).replace(/^ +| +$/gm, '');
}

/** Контур гладкого шрифта — со скруглёнными стыками (острые «усы» miter на засечках Kurale видны при обводке). */
const styleProto = Phaser.GameObjects.TextStyle.prototype as unknown as {
  syncStyle(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D): void;
};
const baseSync = styleProto.syncStyle;
styleProto.syncStyle = function (canvas, ctx) {
  baseSync.call(this, canvas, ctx);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
};

type GlRenderer = Phaser.Renderer.WebGL.WebGLRenderer;
type TextInternals = { renderer: GlRenderer | Phaser.Renderer.Canvas.CanvasRenderer | null };

/**
 * Text игры: подменяет недостающие глифы, переводит кегль/обводку в шкалу Kurale, рисуется в разрешении экрана.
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
    return super.setText(Array.isArray(value) ? value.map(glyphSafe) : glyphSafe(String(value)));
  }

  override setStroke(color: string, thickness: number): this {
    return super.setStroke(color, textStroke(thickness));
  }

  override setFontSize(size: number | string): this {
    return super.setFontSize(typeof size === 'number' ? `${fontPx(size)}px` : size);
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
  if (METRICS.has(px) || !document.fonts?.check(`${px}px "${FONT_FAMILY}"`, 'Аа')) return;
  METRICS.set(px, t.style.getTextMetrics());
}

/**
 * Стиль текста: кегль Kurale, resolution = буферных px на логический (textResolution, viewport.ts) — буквы
 * растеризуются в физических px экрана, без «мыла» растяжения. Межстрочный — 0: у Kurale свой интерлиньяж.
 */
export function pixStyle(size: number, color: string): Phaser.Types.GameObjects.Text.TextStyle {
  const px = fontPx(size);
  const metrics = METRICS.get(px);
  return { fontFamily: FONT, fontSize: `${px}px`, color, resolution: textResolution(), align: 'center', lineSpacing: 0, ...(metrics ? { metrics: { ...metrics } } : {}) };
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
  rememberMetrics(t, fontPx(size));
  scene.add.existing(t);
  return t.setOrigin(origin[0], origin[1]);
}

export interface Button extends Phaser.GameObjects.Container {
  setEnabled(on: boolean): Button;
  setLabel(label: string): Button;
}

const even = (v: number): number => Math.round(v / 2) * 2;

/** Кнопка для тача, та же дощечка, что в меню и на развилке: большая зона нажатия, реакция на pointerdown→pointerup внутри. */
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
  const c = scene.add.container(x, y) as Button;
  const bg = scene.add.image(0, 1, plankTexture(scene, even(w), even(h), true, color)).setScale(2);
  const shadow = scene.add.rectangle(0, 0, 1, 1, 0, 0);
  const t = txt(scene, 0, 0, label, FS.body, '#fff2cc');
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

/** Настройки звука: применить и запомнить на устройстве. */
export function setSoundOn(on: boolean): void {
  settings.sound = on;
  Sound.setMuted(!on);
  saveSettings();
}

export function setMusicOn(on: boolean): void {
  settings.music = on;
  Sound.setMusicOff(!on);
  saveSettings();
}

/**
 * Верхняя полоса: HP, золото, этап, версия билда, звук. Возвращает функцию обновления.
 * v0.9: полоса — на всю ширину экрана; HP/золото прижаты к левому краю видимой области, звук — к правому
 * (с отступом от выреза, src/ui/viewport.ts); на планшете 16:10 — как в v0.8.
 */
export function topBar(scene: Phaser.Scene, title: string): (hp?: number, lamp?: boolean) => void {
  const bar = scene.add.container(0, 0).setScrollFactor(0).setDepth(900);
  const bw = VIEW_MAX.right - VIEW_MAX.left;
  bar.add(scene.add.rectangle(VIEW_MAX.left, VIEW_MAX.top, bw, 24 - VIEW_MAX.top, 0x0a0610, 0.88).setOrigin(0));
  bar.add(scene.add.rectangle(VIEW_MAX.left, 24, bw, 1, 0x5a4030, 0.9).setOrigin(0, 0.5));
  // v0.9.1 (RE-2): сердце и звук — с угловым отступом телефона (скругление 40 CSS-px), HP/золото и зона касания
  // звука сдвигаются вместе с ними; на планшете 16:10 — как в v0.9.0.
  const heart = scene.add.image(39, 12, 'icon-heart').setScale(2);
  const hp = txt(scene, 52, 12, '', FS.body, '#ff9a9a', [0, 0.5]);
  const coin = scene.add.image(148, 12, game.wood ? trophyTexture(scene) : 'icon-coin').setScale(game.wood ? 1.6 : 2);
  const gold = txt(scene, 161, 12, '', FS.body, '#ffd860', [0, 0.5]);
  // фонарь возрождения: горит или тлеет; касание — правило и счёт
  const lamp = scene.add.image(218, 12, lanternIcon()).setScale(2);
  const lampHit = scene.add.rectangle(218, 12, 40, 34, 0x000000, 0.001).setScrollFactor(0).setInteractive({ useHandCursor: true });
  let lampDown = false;
  lampHit.on('pointerdown', () => { lampDown = true; });
  lampHit.on('pointerout', () => { lampDown = false; });
  lampHit.on('pointerup', () => { if (lampDown) { Sound.click(); openLantern(scene, true); } lampDown = false; });
  const half = (o: Phaser.GameObjects.Image) => ({ l: -o.displayWidth / 2, r: o.displayWidth / 2, t: -o.displayHeight / 2, b: o.displayHeight / 2 });
  const face = faceButton(scene);
  pinCorner(scene, face.icon, 'left', 13, 'top', null, half(face.icon), 'x', [{ obj: face.hit, dx: 13 }, { obj: face.dot, dx: 21 }, { obj: heart, dx: 39 }, { obj: hp, dx: 52 }, { obj: coin, dx: 148 }, { obj: gold, dx: 161 }, { obj: lamp, dx: 218 }, { obj: lampHit, dx: 218 }]);
  bar.add([heart, coin, face.icon, face.dot, face.hit]);
  const label = txt(scene, W / 2, 12, title, FS.body, '#f0e4cc');
  // Звук: иконка-нота в квадрате ≥ 24px (тач)
  // scrollFactor 0 и у самой зоны: проверка касания берёт scrollFactor объекта, а не контейнера —
  // на прогулке с прокрученной камерой зона «уезжала» от значка (наблюдение C-1b)
  const muteHit = scene.add.rectangle(W - 14, 12, 44, 34, 0x000000, 0.001).setScrollFactor(0);
  const mute = scene.add.image(W - 14, 12, 'icon-note').setScale(2).setAlpha(Sound.muted ? 0.35 : 1);
  pinCorner(scene, mute, 'right', 14, 'top', null, half(mute), 'x', [{ obj: muteHit, dx: 14 }]);
  muteHit.setInteractive({ useHandCursor: true }).on('pointerup', () => {
    setSoundOn(Sound.muted);
    mute.setAlpha(Sound.muted ? 0.35 : 1);
  });
  bar.add([hp, gold, label, lampHit, lamp, muteHit, mute]);
  pinBuildLabel(scene);
  const refresh = (now = game.hp, live = true) => {
    hp.setText(`${now}/${game.maxHp}`);
    gold.setText(`${game.wood ? game.wood.trophies : game.gold}`);
    if (live) lamp.setTexture(lanternIcon()); // герой еще падает: фонарь гаснет, когда поднял его
  };
  label.setX(Math.max(W / 2, lamp.x + 18 + label.width / 2)); // длинный заголовок на планшете не заходит под фонарь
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
  // тёмные чернила (на пергаменте) — со светлой обводкой, светлые — с чёрной
  const darkInk = relLum(Phaser.Display.Color.HexStringToColor(color).color) < 0.2;
  const t = txt(scene, x, y, text, size, color).setStroke(darkInk ? '#f4e4c1' : '#000000', 2).setDepth(100);
  scene.tweens.add({ targets: t, y: y - rise, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
}

export function fadeTo(scene: Phaser.Scene, key: string, data?: object): void {
  scene.cameras.main.fadeOut(300, 0, 0, 0);
  scene.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => { const wait = painted(key); if (wait) void wait.then(() => { if (scene.scene.isActive()) scene.scene.start(key, data); }); else scene.scene.start(key, data); });
}

/** Относительная яркость цвета (WCAG). */
function relLum(c: number): number {
  const ch = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch((c >> 16) & 255) + 0.7152 * ch((c >> 8) & 255) + 0.0722 * ch(c & 255);
}

/**
 * Плашка редкости (UI-3, П91-6 6.3: жёлтого/светлого текста на пергаменте нет): цветная плашка цвета редкости в тёмной
 * рамке, надпись — тёмная или белая, смотря что контрастнее к плашке (≥ 4.5:1). Проклятое — багрово-чёрная плашка,
 * надпись цветом проклятия. Центр (x, y); возвращает контейнер.
 */
export function rarityChip(scene: Phaser.Scene, x: number, y: number, rarity: Rarity, name: string = RARITIES[rarity].name): Phaser.GameObjects.Container {
  const rar = RARITIES[rarity];
  const cursed = rarity === 'cursed';
  const fill = cursed ? 0x2a0810 : Phaser.Display.Color.HexStringToColor(rar.color).color;
  const L = relLum(fill);
  const dark = (L + 0.05) / (relLum(0x120a0e) + 0.05);
  const light = 1.05 / (L + 0.05);
  const ink = cursed ? '#ff6a7a' : dark >= light ? '#120a0e' : '#ffffff';
  const t = txt(scene, 0, 1, name, FS.body, ink);
  const w = Math.ceil(t.width) + 12;
  const c = scene.add.container(x, y);
  c.add([scene.add.rectangle(0, 0, w + 2, 16, 0x120a0e), scene.add.rectangle(0, 0, w, 14, fill), t]);
  c.setSize(w + 2, 16);
  return c;
}
