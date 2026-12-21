import Phaser from 'phaser';
import { STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { HAND_NAMES, type HCard } from '../core/holdem';
import pokerHelp from '../data/pokerHelp.json';
import { uiPalette } from '../visual/palette';
import { PCARD_H, PCARD_W, playingCard } from './minigameViews';
import { fullRect } from './viewport';
import { FS, H, W, button, panel, txt, type Button } from './widgets';

/**
 * Окно «Комбинации» за покерным столом (v0.9.1, П91-9, решение владельца В4 «Две страницы»).
 * Стр. 1 — 10 комбинаций от старшей к младшей (роял + 9 из HAND_NAMES) в две колонки: номер, имя, строка «что это»
 * и пример из 5 карт (те же playingCard, что на столе): карты комбинации в рамке, остальные притушены.
 * Стр. 2 — коротко ход раздачи и ходы игрока (pokerHelp.json → rules), с заголовками разделов.
 * Окно стоит до касания «Закрыть» или фона; затемнение на весь экран (fullRect); всё на pointerup.
 */

interface HelpEntry { line: string; example: { rank: number; suit: string }[]; used: number[] }
interface HelpHand extends HelpEntry { id: string }
interface HelpData { hands: HelpHand[]; royal: HelpEntry; legend: string; pageTitles: string[]; rules: string[] }
const HELP = pokerHelp as unknown as HelpData;
const UI = (STR.minigames.poker as unknown as { help: { uiClose: string; uiPage: string; uiSections: string[] } }).help;

/** Разделы стр. 2: с какой строки rules начинается каждый (ход раздачи / твои ходы / кому банк). */
const SECTION_STARTS = [0, 3, 8];

const PANEL = { x: W / 2, y: H / 2, w: 624, h: 388 };
const LEFT = PANEL.x - PANEL.w / 2;
const TOP = PANEL.y - PANEL.h / 2;
const COL_W = 296;
const COL_X = [LEFT + 14, LEFT + 14 + COL_W + 4];
const ROW = { top: TOP + 40, h: 58, name: 5, cards: 15 }; // UI-3: имя не касается рамок карт (Kurale)
const CARD = { scale: 0.55, step: 31 };
const NAV_Y = TOP + PANEL.h - 22;

function nameById(id: string): string {
  const list = HAND_NAMES.list as unknown as { id: string; name: string }[];
  return list.find((h) => h.id === id)?.name ?? id;
}

/** Ужать текст по ширине, если новый шрифт окажется шире расчётного (страховка; обычно не срабатывает). */
function fitWidth(t: Phaser.GameObjects.Text, max: number): Phaser.GameObjects.Text {
  if (t.width > max) t.setScale(max / t.width);
  return t;
}

/** Кнопка-стрелка: треугольник поверх кнопки (без глифов «‹ ›», которых может не быть в шрифте). */
function arrowButton(scene: Phaser.Scene, x: number, y: number, dir: -1 | 1, onTap: () => void, ink: number): Button {
  const b = button(scene, x, y, 48, 28, '', onTap);
  const g = scene.add.graphics();
  g.fillStyle(ink, 1);
  g.fillTriangle(dir * 6, 0, -dir * 5, -7, -dir * 5, 7);
  g.y = 1;
  b.add(g);
  return b;
}

export function openPokerHelpOverlay(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  const ink = Phaser.Display.Color.HexStringToColor(ui.accentText).color;
  const layer = scene.add.container(0, 0).setDepth(950).setName('poker-help');
  const close = () => layer.destroy();

  // Над верхней полосой (topBar depth 900): окно модальное. Затемнение на весь экран (и за краями 640 на телефонах): касание по нему закрывает окно, кнопки стола под ним не жмутся.
  const shade = fullRect(scene, 0x000000, 0.62).setInteractive();
  let armed = false;
  shade.on('pointerdown', () => (armed = true));
  shade.on('pointerup', () => { if (armed) close(); armed = false; });
  layer.add(shade);

  // Сама панель глотает касания: тап по тексту не закрывает окно.
  const frame = panel(scene, PANEL.x, PANEL.y, PANEL.w, PANEL.h).setInteractive();
  layer.add(frame);

  const pages = [scene.add.container(0, 0), scene.add.container(0, 0)];
  layer.add(pages);
  buildCombos(scene, pages[0], ui);
  buildRules(scene, pages[1], ui);

  let page = 0;
  const pageLabel = txt(scene, PANEL.x, NAV_Y, '', FS.body, ui.text);
  const show = (p: number) => {
    page = (p + pages.length) % pages.length;
    pages.forEach((c, i) => c.setVisible(i === page));
    pageLabel.setText(fmt(UI.uiPage, { n: page + 1, m: pages.length }));
  };
  layer.add([
    arrowButton(scene, PANEL.x - 60, NAV_Y, -1, () => show(page - 1), ink),
    pageLabel,
    arrowButton(scene, PANEL.x + 60, NAV_Y, 1, () => show(page + 1), ink),
    button(scene, LEFT + PANEL.w - 74, NAV_Y, 120, 28, UI.uiClose, close),
  ]);
  show(0);
  return layer;
}

/** Стр. 1: две колонки по 5 комбинаций, номер места 1..10 (1 — старшая). */
function buildCombos(scene: Phaser.Scene, c: Phaser.GameObjects.Container, ui: ReturnType<typeof uiPalette>): void {
  c.add(fitWidth(txt(scene, PANEL.x, TOP + 20, HELP.pageTitles[0] ?? '', FS.title, ui.text), PANEL.w - 24));
  const entries: { name: string; e: HelpEntry }[] = [];
  if (HAND_NAMES.royalName) entries.push({ name: HAND_NAMES.royalName, e: HELP.royal });
  for (const h of HELP.hands) entries.push({ name: nameById(h.id), e: h });

  const cw = PCARD_W * CARD.scale;
  const ch = PCARD_H * CARD.scale;
  const cardsW = CARD.step * 4 + cw;
  entries.forEach(({ name, e }, i) => {
    const col = i < 5 ? 0 : 1;
    const x0 = COL_X[col];
    const top = ROW.top + (i % 5) * ROW.h;
    // номер места + имя (иерархия: имя → пример → описание)
    const num = txt(scene, x0, top + ROW.name, `${i + 1}.`, FS.body, ui.textDim, [0, 0.5]);
    const nm = txt(scene, x0 + num.width + 6, top + ROW.name, name, FS.body, ui.text, [0, 0.5]);
    fitWidth(nm, COL_W - num.width - 10);
    c.add([num, nm]);
    // пример из 5 карт: комбинация — подъём + рамка, лишние — притушены
    const cy = top + ROW.cards + ch / 2;
    e.example.forEach((card, k) => {
      const used = e.used.includes(k);
      const x = x0 + cw / 2 + k * CARD.step;
      const v = playingCard(scene, x, cy, card as HCard, CARD.scale);
      c.add(v);
      // карта комбинации — в зелёной рамке, лишняя — притушена (смысл дублируется не только цветом)
      if (used) c.add(scene.add.rectangle(x, cy, cw + 3, ch + 3).setStrokeStyle(2, ui.good));
      else v.setAlpha(0.4);
    });
    // строка «что это» справа от карт, с переносом
    const lx = x0 + cardsW + 7;
    const line = txt(scene, lx, top + ROW.cards, e.line, FS.body, ui.text, [0, 0]).setAlign('left');
    line.setWordWrapWidth(x0 + COL_W - lx - 2, true);
    c.add(line);
  });
  c.add(fitWidth(txt(scene, PANEL.x, ROW.top + 5 * ROW.h + 8, HELP.legend, FS.body, ui.textDim), PANEL.w - 24));
}

/** Стр. 2: правила раздачи списком с разделами. */
function buildRules(scene: Phaser.Scene, c: Phaser.GameObjects.Container, ui: ReturnType<typeof uiPalette>): void {
  c.add(fitWidth(txt(scene, PANEL.x, TOP + 20, HELP.pageTitles[1] ?? '', FS.title, ui.text), PANEL.w - 24));
  const x0 = LEFT + 28;
  const maxW = PANEL.w - 56;
  const bottom = NAV_Y - 20;
  const rows: { text: string; head: boolean }[] = [];
  HELP.rules.forEach((r, i) => {
    const s = SECTION_STARTS.indexOf(i);
    if (s >= 0 && UI.uiSections[s]) rows.push({ text: UI.uiSections[s], head: true });
    rows.push({ text: r, head: false });
  });
  const startY = TOP + 42;
  const step = Math.min(22, (bottom - startY) / rows.length);
  rows.forEach((r, i) => {
    const y = startY + i * step + step / 2;
    if (r.head) {
      const t = txt(scene, x0 - 12, y, r.text, FS.body, ui.textDim, [0, 0.5]);
      const ul = scene.add.rectangle(x0 - 12, y + t.height / 2 + 1, t.width, 1, Phaser.Display.Color.HexStringToColor(ui.textDim).color).setOrigin(0, 0.5);
      c.add([t, ul]);
    } else {
      c.add(scene.add.rectangle(x0 - 4, y, 4, 4, ui.panelBorder));
      c.add(fitWidth(txt(scene, x0 + 4, y, r.text, FS.body, ui.text, [0, 0.5]), maxW));
    }
  });
}
