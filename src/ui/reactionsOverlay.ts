import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { MARKS, REACTIONS, STR, elementById, statusById, traitById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { Phase, ReactionDef } from '../core/types';
import { uiPalette } from '../visual/palette';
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

/** Окно описаний статусов и черт: показывает только переданные id, закрывается касанием. */
export function openStatusOverlay(scene: Phaser.Scene, statusIds: string[], traitIds: string[] = []): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  const layer = scene.add.container(0, 0).setDepth(300);
  const close = () => {
    Sound.click();
    layer.destroy();
  };
  layer.add(tapBlocker(scene, 0.6, close));
  const rows: { name: string; desc: string; kind: 'status' | 'trait' }[] = [];
  for (const id of traitIds) { const t = traitById(id); if (t) rows.push({ name: `${STR.v2.traitLabel}: ${t.name}`, desc: t.desc, kind: 'trait' }); }
  for (const id of statusIds) { const s = statusById(id); if (s) rows.push({ name: s.name, desc: s.desc, kind: 'status' }); }
  const rowH = 40;
  const h = 56 + Math.max(1, rows.length) * rowH + 22;
  const top = Math.max(30, Math.round((H - h) / 2));
  layer.add(panel(scene, W / 2, top + h / 2, 540, h));
  layer.add(txt(scene, W / 2, top + 20, STR.v2.statusesTitle, FS.title, ui.text));
  if (rows.length === 0) layer.add(txt(scene, W / 2, top + 56, STR.v2.noStatuses, FS.body, ui.textDim));
  rows.forEach((r, i) => {
    const y = top + 42 + i * rowH;
    layer.add(txt(scene, 64, y, r.name, FS.body, r.kind === 'trait' ? '#ffd860' : ui.text, [0, 0]));
    layer.add(txt(scene, 64, y + 13, r.desc, FS.body, ui.textDim, [0, 0]).setWordWrapWidth(512).setAlign('left'));
  });
  layer.add(txt(scene, W / 2, top + h - 12, STR.combosClose, FS.body, ui.textDim));
  return layer;
}
