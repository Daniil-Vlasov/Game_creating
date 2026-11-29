import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { REACTIONS, STR, elementById, statusById, traitById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { Phase, ReactionDef } from '../core/types';
import { uiPalette } from '../visual/palette';
import { FS, H, W, button, panel, txt } from './widgets';

const ATK_COLOR = '#ff7a5a';
const DEF_COLOR = '#7ab8ff';
const PER_PAGE = 4;
const ROW_H = 62;

function requirementText(r: ReactionDef): string {
  const q = r.requirement;
  const el = (id?: string) => (id ? elementById(id as never).name : '');
  switch (q.type) {
    case 'pure': return fmt(STR.v2.reqPure, { a: el(q.element) });
    case 'pair': return fmt(STR.v2.reqPair, { a: el(q.a), b: el(q.b) });
    case 'circle': return STR.v2.reqCircle;
    default: return STR.v2.reqSingle;
  }
}

/** Строка фазы реакции: «Атака: Пар (12x3) — описание» с текущим уровнем мастерства. */
function phaseLine(r: ReactionDef, phase: Phase): string {
  const lvl = Math.max(1, game.mastery[`${r.id}.${phase}`] ?? 1);
  const [p, m] = r.levels[phase][Math.min(lvl, r.levels[phase].length) - 1];
  const head = phase === 'atk' ? STR.v2.phaseShort.atk : STR.v2.phaseShort.def;
  return `${head}: ${r[phase].name} ${fmt(STR.v2.reactionLevel, { n: lvl })} (${p}x${m}) - ${r[phase].desc}`;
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
  layer.add(txt(scene, W / 2, 62, STR.v2.reactionsHint, FS.body, ui.textDim).setWordWrapWidth(560));
  const pages = Math.ceil(REACTIONS.length / PER_PAGE);
  let page = 0;
  let body = scene.add.container(0, 0);
  layer.add(body);
  const pageLabel = txt(scene, W / 2, 346, '', FS.body, ui.textDim);
  layer.add(pageLabel);

  const render = (): void => {
    body.destroy();
    body = scene.add.container(0, 0);
    layer.add(body);
    REACTIONS.slice(page * PER_PAGE, (page + 1) * PER_PAGE).forEach((r, i) => {
      const y = 82 + i * ROW_H;
      if (i > 0) body.add(scene.add.rectangle(W / 2, y - 4, 560, 1, 0x000000, 0.25).setOrigin(0.5, 0));
      body.add(txt(scene, 44, y, r.name, FS.body, ui.text, [0, 0]));
      body.add(txt(scene, 220, y, requirementText(r), FS.body, ui.textDim, [0, 0]));
      body.add(txt(scene, 44, y + 13, phaseLine(r, 'atk'), FS.body, ATK_COLOR, [0, 0]).setWordWrapWidth(552).setAlign('left'));
      body.add(txt(scene, 44, y + 37, phaseLine(r, 'def'), FS.body, DEF_COLOR, [0, 0]).setWordWrapWidth(552).setAlign('left'));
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
