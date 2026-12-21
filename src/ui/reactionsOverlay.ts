import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { MARKS, REACTIONS, STR, elementById, statusById, traitById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { ElementId, Phase, ReactionDef } from '../core/types';
import { uiPalette } from '../visual/palette';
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
/** Стихии-пример рецепта: k разных (Чистая — две одинаковые, Одиночная — одна). */
const RECIPE_ELS: Record<string, ElementId[]> = {
  lone: ['fire'], pure: ['water', 'water'], duo: ['fire', 'water'], triad: ['fire', 'air', 'earth'], circle: ['fire', 'air', 'earth', 'water'],
};
const PER_PAGE = 5;
/** Поле листа: x от левого края рамки, правый край текста, колонка фаз. */
const LX = 40;
const RX = 600;
const PX = 212;

/** Строка фазы: «Атака 10×2 · Сносит Щит врага до удара» (уровень — текущее мастерство). */
function phaseLine(r: ReactionDef, phase: Phase): string {
  const lvl = Math.max(1, game.mastery[`${r.id}.${phase}`] ?? 1);
  const [p, m] = r.levels[phase][Math.min(lvl, r.levels[phase].length) - 1];
  const head = phase === 'atk' ? STR.v2.phaseShort.atk : STR.v2.phaseShort.def;
  const v = r[phase];
  const desc = v.name && v.name !== r.name ? `${v.name}: ${v.desc}` : v.desc;
  return `${head} ${p}×${m} · ${desc}`;
}

/** Рецепт реакции: значки стихий + подпись «N стихии» / «Одна руна». Возвращает нижний край. */
function recipeRow(scene: Phaser.Scene, body: Phaser.GameObjects.Container, x: number, y: number, r: ReactionDef, dim: string): number {
  const q = r.requirement;
  const label = q.type === 'distinct' ? (STR.v2.reqDistinct as string[])[q.count ?? 0] ?? '' : STR.v2.reqSingle;
  let ix = x;
  for (const el of RECIPE_ELS[r.id] ?? []) {
    const key = `icon-${elementById(el).icon}`;
    if (scene.textures.exists(key)) body.add(scene.add.image(ix + 8, y + 8, key).setScale(1.5));
    ix += 18;
  }
  const t = txt(scene, ix + 4, y + 8, label, FS.body, dim, [0, 0.5]);
  body.add(t);
  return y + Math.max(16, Math.ceil(t.height));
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
 * Справочник реакций: по 5 реакций на странице (название → рецепт значками → Атака → Защита) и страница меток/взрывов;
 * кнопки «Назад / Закрыть / Далее» (цели ≥ 24 px), закрытие и касанием вне окна.
 */
export function openReactionsOverlay(scene: Phaser.Scene, onClose?: () => void): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  const ink = PHASE_INK[ui.style === 'light' ? 'light' : 'dark'];
  const layer = scene.add.container(0, 0).setDepth(300);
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
  const rPages = Math.ceil(REACTIONS.length / PER_PAGE);
  const pages = rPages + 1; // последняя страница — метки и взрывы v0.8
  let page = 0;
  let body = scene.add.container(0, 0);
  layer.add(body);
  const pageLabel = txt(scene, RX, 44, '', FS.body, ui.textDim, [1, 0.5]);
  layer.add(pageLabel);

  const render = (): void => {
    body.destroy();
    body = scene.add.container(0, 0);
    layer.add(body);
    if (page >= rPages) renderMarks(scene, body, ui);
    else {
      let y = 82;
      REACTIONS.slice(page * PER_PAGE, (page + 1) * PER_PAGE).forEach((r, i) => {
        if (i > 0) body.add(scene.add.rectangle(W / 2, y - 3, RX - LX + 8, 1, 0x000000, 0.25).setOrigin(0.5, 0));
        // слева: название, под ним рецепт
        const nm = txt(scene, LX, y, r.name, FS.body, ui.text, [0, 0]);
        body.add(nm);
        const leftB = recipeRow(scene, body, LX, y + Math.ceil(nm.height) + 1, r, ui.textDim);
        // справа: Атака и Защита — значок фазы + строка её цветом
        let ry = y;
        for (const ph of ['atk', 'def'] as Phase[]) {
          if (scene.textures.exists(PHASE_ICON[ph])) body.add(scene.add.image(PX + 7, ry + 8, PHASE_ICON[ph]).setScale(1.5));
          const t = txt(scene, PX + 20, ry, phaseLine(r, ph), FS.body, ink[ph], [0, 0]).setWordWrapWidth(RX - PX - 20).setAlign('left');
          body.add(t);
          ry += Math.max(17, Math.ceil(t.height) + 2);
        }
        y = Math.max(leftB, ry) + 13;
      });
    }
    pageLabel.setText(fmt(STR.v2.reactionsPage, { n: page + 1, m: pages }));
    prev.setEnabled(page > 0);
    next.setEnabled(page < pages - 1);
  };
  const prev = button(scene, 120, 366, 132, 28, STR.v2.reactionsPrev, () => { page--; render(); });
  const next = button(scene, 520, 366, 132, 28, STR.v2.reactionsNext, () => { page++; render(); });
  const close = button(scene, W / 2, 366, 132, 28, STR.v2.reactionsClose, closeAll);
  layer.add([prev, next, close]);
  render();
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 140 });
  return layer;
}

/** Страница справочника: правило меток, резиста (с переносом) и 6 взрывов из marks.json — раскладка по высоте строк. */
function renderMarks(scene: Phaser.Scene, body: Phaser.GameObjects.Container, ui: ReturnType<typeof uiPalette>): void {
  let y = 80;
  const head = txt(scene, LX, y, STR.marks.helpTitle, FS.body, ui.text, [0, 0]);
  body.add(head);
  y += Math.ceil(head.height) + 2;
  for (const line of [MARKS.rule, STR.marks.helpResist]) {
    const t = txt(scene, LX, y, `• ${line}`, FS.body, ui.textDim, [0, 0]).setWordWrapWidth(RX - LX).setAlign('left');
    body.add(t);
    y += Math.ceil(t.height) + 1;
  }
  y += 6;
  const DX = 200;
  MARKS.explosions.forEach((x) => {
    body.add(scene.add.rectangle(W / 2, y - 3, RX - LX + 8, 1, 0x000000, 0.25).setOrigin(0.5, 0));
    const [a, b] = x.pair.map((el) => elementById(el));
    for (const [k, el] of [a, b].entries()) {
      const key = `icon-${el.icon}`;
      if (scene.textures.exists(key)) body.add(scene.add.image(LX + 8 + k * 20, y + 8, key).setScale(1.5));
    }
    body.add(txt(scene, LX + 46, y, x.name, FS.body, ui.text, [0, 0]));
    const d = txt(scene, DX, y, x.desc, FS.body, ui.textDim, [0, 0]).setWordWrapWidth(RX - DX).setAlign('left');
    body.add(d);
    y += Math.max(18, Math.ceil(d.height)) + 5;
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
const ROW_GAP = 4;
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
    const head = txt(scene, x, cy, sec.title, FS.body, ui.text, [0, 0]);
    body.add(head);
    cy += Math.ceil(head.height) + 1; // черта раздела — под строкой заголовка, не по буквам
    body.add(scene.add.rectangle(x, cy, w, 1, 0x000000, 0.3).setOrigin(0, 0));
    cy += 4;
    for (const r of sec.rows) {
      let nx = x;
      if (r.icon && scene.textures.exists(r.icon)) {
        body.add(scene.add.image(nx + 8, cy + 8, r.icon).setScale(1.5));
        nx += 20;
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
  layer.add(modalPanel(scene, W / 2, top + h / 2, STATE_W, h));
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
