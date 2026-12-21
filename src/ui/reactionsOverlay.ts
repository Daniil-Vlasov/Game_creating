import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { MARKS, REACTIONS, STR, elementById, statusById, traitById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { Phase, ReactionDef } from '../core/types';
import { uiPalette } from '../visual/palette';
import { fullRect } from './viewport';
import { FS, H, W, button, panel, txt } from './widgets';

const ATK_COLOR = '#ff7a5a';
const DEF_COLOR = '#7ab8ff';
const PER_PAGE = 5;
const ROW_H = 50;

/** Строка фазы: «Атака 10×2 · Поджог: Враг горит…» — одна строка, без переносов (≤ 64 символов). */
function phaseLine(r: ReactionDef, phase: Phase): string {
  const lvl = Math.max(1, game.mastery[`${r.id}.${phase}`] ?? 1);
  const [p, m] = r.levels[phase][Math.min(lvl, r.levels[phase].length) - 1];
  const head = phase === 'atk' ? STR.v2.phaseShort.atk : STR.v2.phaseShort.def;
  return `${head} ${p}x${m}  ${r[phase].name}: ${r[phase].desc}`;
}

/** Рецепт реакции (v0.7): «Одна руна» или «N стихии» по числу разных стихий. Возвращает ширину в px. */
function recipeIcons(scene: Phaser.Scene, body: Phaser.GameObjects.Container, x: number, y: number, r: ReactionDef, dim: string): number {
  const q = r.requirement;
  const label = q.type === 'distinct' ? (STR.v2.reqDistinct as string[])[q.count ?? 0] ?? '' : STR.v2.reqSingle;
  const t = txt(scene, x, y + 6, label, FS.body, dim, [0, 0.5]);
  body.add(t);
  return Math.max(60, Math.ceil(t.width) + 4);
}

/** Модальный фон: закрытие касанием (pointerdown → pointerup на фоне). */
function tapBlocker(scene: Phaser.Scene, alpha: number, onTap?: () => void): Phaser.GameObjects.Rectangle {
  const blocker = scene.add.rectangle(0, 0, W, H, 0x000000, alpha).setOrigin(0).setInteractive();
  let armed = false;
  blocker.on('pointerdown', () => (armed = true));
  blocker.on('pointerup', () => {
    if (!armed) return;
    armed = false;
    onTap?.();
  });
  return blocker;
}

/**
 * Справочник реакций (v0.4): стихии рун одной фазы дают реакцию; по 4 реакции на странице,
 * кнопки «Назад / Закрыть / Далее» (цели ≥ 24 px).
 */
export function openReactionsOverlay(scene: Phaser.Scene, onClose?: () => void): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  const layer = scene.add.container(0, 0).setDepth(300);
  layer.add(tapBlocker(scene, 0.65));
  layer.add(panel(scene, W / 2, H / 2 + 8, 604, 360));
  layer.add(txt(scene, W / 2, 44, STR.v2.reactionsTitle, FS.title, ui.text));
  layer.add(txt(scene, W / 2, 64, STR.v2.reactionsHint, FS.body, ui.textDim));
  const rPages = Math.ceil(REACTIONS.length / PER_PAGE);
  const pages = rPages + 1; // последняя страница — метки и взрывы v0.8
  let page = 0;
  let body = scene.add.container(0, 0);
  layer.add(body);
  const pageLabel = txt(scene, W / 2, 346, '', FS.body, ui.textDim);
  layer.add(pageLabel);

  const render = (): void => {
    body.destroy();
    body = scene.add.container(0, 0);
    layer.add(body);
    if (page >= rPages) renderMarks(scene, body, ui);
    else REACTIONS.slice(page * PER_PAGE, (page + 1) * PER_PAGE).forEach((r, i) => {
      const y = 86 + i * ROW_H;
      if (i > 0) body.add(scene.add.rectangle(W / 2, y - 6, 560, 1, 0x000000, 0.25).setOrigin(0.5, 0));
      const w = recipeIcons(scene, body, 44, y - 1, r, ui.textDim);
      body.add(txt(scene, 44 + w + 14, y + 5, r.name, FS.body, ui.text, [0, 0.5]));
      body.add(txt(scene, 44, y + 18, phaseLine(r, 'atk'), FS.body, ATK_COLOR, [0, 0]));
      body.add(txt(scene, 44, y + 33, phaseLine(r, 'def'), FS.body, DEF_COLOR, [0, 0]));
    });
    pageLabel.setText(fmt(STR.v2.reactionsPage, { n: page + 1, m: pages }));
    prev.setEnabled(page > 0);
    next.setEnabled(page < pages - 1);
  };
  const prev = button(scene, 120, 366, 132, 28, STR.v2.reactionsPrev, () => { page--; render(); });
  const next = button(scene, 520, 366, 132, 28, STR.v2.reactionsNext, () => { page++; render(); });
  const close = button(scene, W / 2, 366, 132, 28, STR.v2.reactionsClose, () => {
    layer.destroy();
    onClose?.();
  });
  layer.add([prev, next, close]);
  render();
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 140 });
  return layer;
}

/** Страница справочника: правило меток, резиста (≤ 2 строк) и 6 взрывов из marks.json. */
function renderMarks(scene: Phaser.Scene, body: Phaser.GameObjects.Container, ui: ReturnType<typeof uiPalette>): void {
  body.add(txt(scene, W / 2, 86, STR.marks.helpTitle, FS.body, ui.text));
  body.add(txt(scene, 44, 102, MARKS.rule, FS.body, ATK_COLOR, [0, 0]));
  body.add(txt(scene, 44, 116, STR.marks.helpResist, FS.body, DEF_COLOR, [0, 0]));
  MARKS.explosions.forEach((x, i) => {
    const y = 140 + i * 32;
    body.add(scene.add.rectangle(W / 2, y - 4, 560, 1, 0x000000, 0.25).setOrigin(0.5, 0));
    const [a, b] = x.pair.map((el) => elementById(el));
    for (const [k, el] of [a, b].entries()) {
      const key = `icon-${el.icon}`;
      if (scene.textures.exists(key)) body.add(scene.add.image(52 + k * 22, y + 10, key).setScale(1.5));
    }
    body.add(txt(scene, 100, y + 10, x.name, FS.body, ui.text, [0, 0.5]));
    body.add(txt(scene, 230, y + 10, x.desc, FS.body, ui.textDim, [0, 0.5]));
  });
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
const SEC_GAP = 8;
/** Текст на плашке: светлый на тёмной рамке палитры (контраст ≥ 4.5:1 в светлой и тёмной палитре). */
const PLATE_INK = '#ffffff';

/**
 * Окно состояния (v0.9.1, П91-7): разделы «Намерение / Черта / Статусы / Метки / Резист» (или «Щит / Статусы» героя).
 * Держится, пока игрок не коснётся «Закрыть» или затемнения (новым касанием: pointerdown → pointerup на фоне).
 * Затемнение — на весь экран (fullRect, Р-9), касания мимо окна не доходят до кнопок боя. Пустые разделы не показываются.
 * Текст — тёмный текст палитры окна, без жёлтого (П91-6).
 */
export function openStateOverlay(scene: Phaser.Scene, title: string, sections: StateSection[], onClose?: () => void): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  const layer = scene.add.container(0, 0).setDepth(300);
  let closed = false;
  const close = (sound = true) => {
    if (closed) return;
    closed = true;
    if (sound) Sound.click();
    layer.destroy();
    onClose?.();
  };
  // Затемнение до краёв экрана; закрывает только новое касание (не то, что открыло окно)
  const blocker = fullRect(scene, 0x000000, 0.6).setInteractive();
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
  const TOP = 46; // под заголовком окна
  const MAX_BODY = H - 12 - TOP - 52; // место между заголовком и кнопкой «Закрыть»

  /** Раздел в колонку шириной w от (x, y); возвращает высоту. */
  const drawSection = (sec: StateSection, x: number, y: number, w: number, compact: boolean): number => {
    let cy = y;
    body.add(txt(scene, x, cy, sec.title, FS.body, ui.text, [0, 0]));
    cy += 12;
    body.add(scene.add.rectangle(x, cy, w, 1, 0x000000, 0.3).setOrigin(0, 0));
    cy += 5;
    for (const r of sec.rows) {
      let nx = x;
      if (r.icon && scene.textures.exists(r.icon)) {
        body.add(scene.add.image(nx + 6, cy + 4, r.icon).setScale(1.5));
        nx += 16;
      }
      let name: Phaser.GameObjects.Text;
      if (r.plate) {
        // черта — светлое имя на плашке цвета рамки (отличие от статуса не только цветом, П91-6)
        name = txt(scene, nx + 4, cy, r.name, FS.body, PLATE_INK, [0, 0]);
        body.add([scene.add.rectangle(nx, cy - 2, Math.ceil(name.width) + 8, Math.ceil(name.height) + 4, ui.panelBorder).setOrigin(0, 0), name]);
      } else {
        name = txt(scene, nx, cy, r.name, FS.body, ui.text, [0, 0]).setWordWrapWidth(x + w - nx).setAlign('left');
        body.add(name);
      }
      cy += Math.ceil(name.height) + 2;
      if (r.desc && !(compact && r.minor)) {
        const d = txt(scene, x + 8, cy, r.desc, FS.body, ui.textDim, [0, 0]).setWordWrapWidth(w - 8).setAlign('left');
        body.add(d);
        cy += Math.ceil(d.height);
      }
      cy += ROW_GAP;
    }
    return cy - y;
  };

  /** Раскладка: одна колонка, а если не влезает — две (разделы по порядку, слева до половины высоты). */
  const layout = (compact: boolean): number => {
    body.removeAll(true);
    const one = shown.reduce((h, s) => h + drawSection(s, 0, 0, STATE_W - 48, compact) + SEC_GAP, -SEC_GAP);
    body.removeAll(true);
    const left = (W - STATE_W) / 2 + 24;
    if (one <= MAX_BODY || shown.length === 1) {
      let y = TOP;
      for (const s of shown) y += drawSection(s, left, y, STATE_W - 48, compact) + SEC_GAP;
      return y - SEC_GAP - TOP;
    }
    const colW = (STATE_W - 48 - COL_GAP) / 2;
    const heights = shown.map((s) => { const h = drawSection(s, 0, 0, colW, compact); body.removeAll(true); return h; });
    const total = heights.reduce((a, b) => a + b + SEC_GAP, 0);
    let split = 1;
    for (let acc = heights[0] + SEC_GAP; split < shown.length - 1 && acc < total / 2; split++) acc += heights[split] + SEC_GAP;
    let yl = TOP;
    let yr = TOP;
    shown.forEach((s, i) => {
      if (i < split) yl += drawSection(s, left, yl, colW, compact) + SEC_GAP;
      else yr += drawSection(s, left + colW + COL_GAP, yr, colW, compact) + SEC_GAP;
    });
    return Math.max(yl, yr) - SEC_GAP - TOP;
  };
  let bodyH = layout(false);
  if (bodyH > MAX_BODY) bodyH = layout(true);

  const h = Math.min(H - 12, TOP + bodyH + 52);
  const top = Math.max(6, Math.round((H - h) / 2));
  body.y = top; // разделы разложены от верха окна
  layer.add(panel(scene, W / 2, top + h / 2, STATE_W, h));
  layer.add(txt(scene, W / 2, top + 24, title, FS.title, ui.text));
  layer.add(body);
  layer.add(button(scene, W / 2, top + h - 22, 132, 28, STR.v2.reactionsClose, () => close(false))); // щелчок звучит в button()
  return layer;
}

/** Окно описаний статусов и черт (обёртка над окном состояния: «Черта» — на плашке, без жёлтого). */
export function openStatusOverlay(scene: Phaser.Scene, statusIds: string[], traitIds: string[] = [], onClose?: () => void): Phaser.GameObjects.Container {
  const traits: StateRow[] = [];
  for (const id of traitIds) { const t = traitById(id); if (t) traits.push({ plate: true, name: t.name, desc: t.desc }); }
  const statuses: StateRow[] = [];
  for (const id of statusIds) { const s = statusById(id); if (s) statuses.push({ name: s.name, desc: s.desc }); }
  return openStateOverlay(scene, STR.v2.statusesTitle, [
    { title: STR.v2.traitLabel, rows: traits },
    { title: STR.v2.statusesTitle, rows: statuses },
  ], onClose);
}
