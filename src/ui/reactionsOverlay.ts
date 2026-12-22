import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { REACTIONS, STR, elementById } from '../core/data';
import { masteryLevel, reactionDesc } from '../core/economy';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { ElementId, Phase, ReactionDef } from '../core/types';
import { uiPalette } from '../visual/palette';
import { fixToScreen } from './itemWindow';
import { GLOW, bold, scorchHead, scorched } from './scorched';
import { menuButton } from './menuButton';
import { fullRect } from './viewport';
import { FS, H, W, button, panel, txt } from './widgets';

/**
 * Цвета фаз на пергаменте/сланце окна: тёмно-красная Атака и тёмно-синяя Защита на светлом, светлые — на тёмном
 * (контраст к фону окна ≥ 4.5:1). Цвет дублируется значком (меч / щит) и словом фазы.
 */
const PHASE_INK = {
  light: { atk: '#8a2414', def: '#1e4a8a' },
  dark: { atk: '#ff8a6a', def: '#8ac0ff' },
} as const;
const PHASE_ICON: Record<Phase, string> = { atk: 'icon-intent-attack', def: 'icon-intent-block' };
/** Стихии рецепта: две у пары, две одинаковые у Чистой, все четыре у Бури. */
export function recipeOf(r: ReactionDef): ElementId[] {
  if (r.kind === 'pair') return [...(r.pair ?? [])];
  if (r.kind === 'pure') return ['water', 'water'];
  return r.kind === 'all' ? ['fire', 'air', 'earth', 'water'] : [];
}
const SHOWN = REACTIONS.filter((r) => r.kind !== 'none');
const PER_PAGE = 4;
/** Поле листа: x от левого края рамки, правый край текста, колонка фаз. */
const LX = 40;
const RX = 600;
const PX = 212;

/** Строка фазы: «Атака · Враг горит 3 хода: 15 % удара за ход» (число — текущего мастерства). */
function phaseLine(r: ReactionDef, phase: Phase): string {
  return `${STR.v2.phaseShort[phase]} · ${reactionDesc(r, phase, masteryLevel(game.mastery, r.id))}`;
}

/** Рецепт реакции: значки стихий (у Чистой и Бури — ещё подпись). Возвращает нижний край. */
function recipeRow(scene: Phaser.Scene, body: Phaser.GameObjects.Container, x: number, y: number, r: ReactionDef, dim: string): number {
  let ix = x;
  recipeOf(r).forEach((el, i) => {
    if (i > 0 && r.kind === 'pair') {
      body.add(txt(scene, ix + 5, y + 8, '+', FS.body, dim));
      ix += 12;
    }
    body.add(scene.add.image(ix + 8, y + 8, `icon-${elementById(el).icon}`).setScale(1.5));
    ix += 19;
  });
  if (r.kind === 'pair') return y + 17;
  const t = txt(scene, x, y + 18, STR.economy.masteryRecipe[r.kind === 'pure' ? 'pure' : 'all'], FS.body, dim, [0, 0]);
  body.add(t);
  return y + 18 + Math.ceil(t.height);
}

/** Модальный фон до краёв экрана (Р-9): закрытие новым касанием (pointerdown → pointerup на фоне). */
function tapBlocker(scene: Phaser.Scene, alpha: number, onTap?: () => void): Phaser.GameObjects.Rectangle {
  const blocker = fullRect(scene, 0x000000, alpha).setInteractive();
  let armed = false;
  blocker.on('pointerdown', () => (armed = true));
  blocker.on('pointerout', () => (armed = false));
  blocker.on('pointerup', () => {
    if (!armed) return;
    armed = false;
    onTap?.();
  });
  return blocker;
}

/** Рамка окна: забирает касания по самому окну (иначе касание по тексту ушло бы на фон и закрыло окно). */
function modalPanel(scene: Phaser.Scene, x: number, y: number, w: number, h: number): Phaser.GameObjects.Image {
  return panel(scene, x, y, w, h).setInteractive();
}

/**
 * Справочник реакций: по 4 на странице (значок и имя → рецепт → что делает в Атаке и в Защите одной строкой);
 * кнопки «Назад / Закрыть / Далее» (цели ≥ 24 px), закрытие и касанием вне окна.
 */
export function openReactionsOverlay(scene: Phaser.Scene, onClose?: () => void, depth = 300): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  const ink = PHASE_INK[ui.style === 'light' ? 'light' : 'dark'];
  const layer = scene.add.container(0, 0).setDepth(depth);
  let closed = false;
  const closeAll = () => {
    if (closed) return;
    closed = true;
    layer.destroy();
    onClose?.();
  };
  layer.add(tapBlocker(scene, 0.65, () => { Sound.click(); closeAll(); }));
  layer.add(modalPanel(scene, W / 2, H / 2 + 8, 604, 360));
  layer.add(txt(scene, W / 2, 44, STR.v2.reactionsTitle, FS.title, ui.text));
  layer.add(txt(scene, W / 2, 66, STR.v2.reactionsHint, FS.body, ui.textDim));
  layer.add(txt(scene, W / 2, 82, STR.v2.reactionsOrderHint, FS.body, ui.textDim));
  const pages = Math.ceil(SHOWN.length / PER_PAGE);
  let page = 0;
  let body = scene.add.container(0, 0);
  layer.add(body);
  const pageLabel = txt(scene, RX, 44, '', FS.body, ui.textDim, [1, 0.5]);
  layer.add(pageLabel);

  const render = (): void => {
    body.destroy();
    body = scene.add.container(0, 0);
    layer.add(body);
    let y = 104;
    SHOWN.slice(page * PER_PAGE, (page + 1) * PER_PAGE).forEach((r, i) => {
      if (i > 0) body.add(scene.add.rectangle(W / 2, y - 6, RX - LX + 8, 1, 0x000000, 0.25).setOrigin(0.5, 0));
      // слева: название, под ним рецепт
      const nm = txt(scene, LX, y, `${r.name} ${fmt(STR.v2.reactionLevel, { n: masteryLevel(game.mastery, r.id) })}`, FS.body, ui.text, [0, 0]);
      body.add(nm);
      const leftB = recipeRow(scene, body, LX, y + Math.ceil(nm.height) + 2, r, ui.textDim);
      // справа: Атака и Защита — значок фазы + строка её цветом
      let ry = y;
      for (const ph of ['atk', 'def'] as Phase[]) {
        body.add(scene.add.image(PX + 7, ry + 8, PHASE_ICON[ph]).setScale(1.5));
        const t = txt(scene, PX + 20, ry, phaseLine(r, ph), FS.body, ink[ph], [0, 0]).setWordWrapWidth(RX - PX - 20).setAlign('left');
        body.add(t);
        ry += Math.max(20, Math.ceil(t.height) + 3);
      }
      y = Math.max(leftB, ry) + 16;
    });
    pageLabel.setText(fmt(STR.v2.reactionsPage, { n: page + 1, m: pages }));
    prev.setEnabled(page > 0);
    next.setEnabled(page < pages - 1);
  };
  const prev = button(scene, 120, 366, 132, 28, STR.v2.reactionsPrev, () => { page--; render(); });
  const next = button(scene, 520, 366, 132, 28, STR.v2.reactionsNext, () => { page++; render(); });
  const close = button(scene, W / 2, 366, 132, 28, STR.v2.reactionsClose, closeAll);
  layer.add([prev, next, close]);
  render();
  fixToScreen(layer); // прогулка: камера прокручена
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 140 });
  return layer;
}

/** Строка окна состояния: имя (с плашкой-тегом для черт, значком стихии), описание ниже. */
export interface StateRow {
  name: string;
  desc?: string;
  /** Имя на плашке (черта): отличает черту от статуса не только цветом. */
  plate?: boolean;
  /** Ключ текстуры значка слева от имени. */
  icon?: string;
  /** Второстепенное описание: в тесном окне скрывается первым. */
  minor?: boolean;
}

export interface StateSection { title: string; rows: StateRow[] }

const STATE_W = 604;
const COL_GAP = 20;
const ROW_GAP = 5;
const SEC_GAP = 7;
/** Колонка портрета в окне состояния. */
export const PORTRAIT_W = 156;

export interface StatePortrait {
  /** Рисует портрет: левый верхний угол (x, y), ширина PORTRAIT_W. */
  draw: (add: (o: Phaser.GameObjects.GameObject) => void, x: number, y: number) => void;
  h: number;
}

/**
 * Окно состояния (v0.11, правки владельца 8 и 13): темный подпаленный свиток, слева портрет с HP, справа разделы
 * (намерение, пассивка, резист, статусы). Держится, пока игрок не коснется «Закрыть» или затемнения. Пустых разделов нет.
 */
export function openStateOverlay(scene: Phaser.Scene, title: string, sections: StateSection[], onClose?: () => void, portrait?: StatePortrait): Phaser.GameObjects.Container {
  const layer = scene.add.container(0, 0).setDepth(300);
  let closed = false;
  const close = (sound = true) => {
    if (closed) return;
    closed = true;
    if (sound) Sound.click();
    layer.destroy();
    onClose?.();
  };
  // Затемнение до краев экрана; закрывает только новое касание (не то, что открыло окно)
  const blocker = fullRect(scene, 0x000000, 0.66).setInteractive();
  let armed = false;
  blocker.on('pointerdown', () => (armed = true));
  blocker.on('pointerup', () => {
    if (armed) close();
  });
  blocker.on('pointerout', () => (armed = false));
  layer.add(blocker);

  const shown = sections.filter((s) => s.rows.length > 0);
  if (shown.length === 0) shown.push({ title: STR.v2.statusesTitle, rows: [{ name: STR.v2.noStatuses }] });
  const body = scene.add.container(0, 0);
  const TOP = 50; // под заголовком окна
  const MAX_BODY = H - 36 - TOP - 50; // место между заголовком и кнопкой «Закрыть»

  /** Раздел в колонку шириной w от (x, y); возвращает высоту. */
  const drawSection = (sec: StateSection, x: number, y: number, w: number, compact: boolean): number => {
    let cy = scorchHead(scene, (o) => body.add(o), x, y, w, sec.title);
    for (const r of sec.rows) {
      let nx = x;
      if (r.icon && scene.textures.exists(r.icon)) {
        body.add(scene.add.image(nx + 11, cy + 13, r.icon).setScale(2));
        nx += 28;
      }
      const name = bold(txt(scene, nx, cy, r.name, FS.body, r.plate ? GLOW.red : GLOW.main, [0, 0]).setWordWrapWidth(x + w - nx).setAlign('left'), r.plate ? GLOW.red : GLOW.main);
      body.add(name);
      const rowTop = cy;
      cy += Math.ceil(name.height);
      if (r.desc && !(compact && r.minor)) {
        const d = txt(scene, nx, cy, r.desc, FS.body, r.plate ? GLOW.main : GLOW.dim, [0, 0]).setWordWrapWidth(x + w - nx).setAlign('left');
        body.add(d);
        cy += Math.ceil(d.height);
      }
      cy = Math.max(cy, rowTop + (nx > x ? 26 : 0)) + ROW_GAP;
    }
    return cy - y;
  };

  const left0 = (W - STATE_W) / 2 + 28;
  const left = left0 + (portrait ? PORTRAIT_W + 22 : 0);
  const width = STATE_W - 56 - (portrait ? PORTRAIT_W + 22 : 0);
  /** Раскладка: одна колонка, а если не влезает - две (разделы по порядку, слева до половины высоты). */
  const layout = (compact: boolean): number => {
    body.removeAll(true);
    const one = shown.reduce((h, s) => h + drawSection(s, 0, 0, width, compact) + SEC_GAP, -SEC_GAP);
    body.removeAll(true);
    if (one <= MAX_BODY || shown.length === 1) {
      let y = TOP;
      for (const s of shown) y += drawSection(s, left, y, width, compact) + SEC_GAP;
      return y - SEC_GAP - TOP;
    }
    const colW = (width - COL_GAP) / 2;
    const heights = shown.map((s) => { const h = drawSection(s, 0, 0, colW, compact); body.removeAll(true); return h; });
    // какие разделы справа: перебор раскладок, берем самую низкую (порядок внутри колонки прежний, первый раздел слева)
    let right = 0, best = Infinity;
    for (let m = 2; m < 1 << shown.length; m += 2) {
      let l = 0, r = 0;
      heights.forEach((h, i) => { if (m & (1 << i)) r += h + SEC_GAP; else l += h + SEC_GAP; });
      if (Math.max(l, r) < best) { best = Math.max(l, r); right = m; }
    }
    let yl = TOP;
    let yr = TOP;
    shown.forEach((s, i) => {
      if (!(right & (1 << i))) yl += drawSection(s, left, yl, colW, compact) + SEC_GAP;
      else yr += drawSection(s, left + colW + COL_GAP, yr, colW, compact) + SEC_GAP;
    });
    return Math.max(yl, yr) - SEC_GAP - TOP;
  };
  let bodyH = layout(false);
  if (bodyH > MAX_BODY) bodyH = layout(true);
  if (portrait) {
    bodyH = Math.max(bodyH, portrait.h);
    portrait.draw((o) => body.add(o), left0, TOP);
  }

  const h = Math.min(H - 32, TOP + bodyH + 50);
  const top = Math.max(27, Math.round((H - h) / 2)); // ниже верхней полосы
  body.y = top; // разделы разложены от верха окна
  layer.add(scorched(scene, W / 2, top + h / 2, STATE_W, h).setInteractive());
  layer.add(bold(txt(scene, W / 2, top + 29, title, FS.title, GLOW.gold), GLOW.gold).setShadow(0, 1, '#000000', 2));
  layer.add(body);
  layer.add(menuButton(scene, W / 2, top + h - 31, 150, 30, STR.v2.reactionsClose, () => close(false), { hot: true })); // щелчок звучит в button()
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 140 });
  return layer;
}
