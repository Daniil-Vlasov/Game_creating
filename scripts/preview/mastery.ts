/**
 * Превью карточек пака мастерства v0.9 (UI-1, гейт А): К1 — рецепт значками + фаза + «было → стало»;
 * К2 — пример руки (мини-руны) + фраза. Одна и та же тройка: Слияние · Атака 2→3, Триада · Защита 1→2, Родство: Вода 1→2.
 * Открыть: npm run dev → /scripts/preview/mastery.html?k=k1 (k1 | k2), &node=11 — тёмная палитра, &font=v1 (по умолчанию).
 *
 * Расширяемость (П10): вид карточки собирается из TRACK_CARDS[kind] — шапка (значок + подпись + цвет ленты) и «картинка»
 * (функция рисования в коробке 174×72) + строка «было → стало». Новый тип трека (диковинки, зелья локаций B–E) —
 * одна запись в TRACK_CARDS, макет карточки не меняется.
 */
import '@fontsource/press-start-2p/400.css';
import Phaser from 'phaser';
import { generateStaticTextures, ELEMENT_ICON } from '../../src/visual/textures';
import { game } from '../../src/core/GameState';
import { REACTIONS, MASTERY } from '../../src/core/data';
import { uiPalette } from '../../src/visual/palette';
import { FS, H, W, button, panel, txt } from '../../src/ui/widgets';
import { miniCardView } from '../../src/ui/views';
import type { Card, ElementId } from '../../src/core/types';
import { VARIANTS, applyVariant, loadVariantFonts, type VariantId } from './fontPatch';

const q = new URLSearchParams(location.search);
const K = (q.get('k') ?? 'k1') as 'k1' | 'k2';
const NODE = Number(q.get('node') ?? 0);
const v = VARIANTS[(q.get('font') as VariantId) || 'v1'] ?? VARIANTS.v1;
const dpr = window.devicePixelRatio || 1;
const bw = Math.round(window.innerWidth * dpr);
const bh = Math.round(window.innerHeight * dpr);
const zoom = Math.min(bh / H, bw / W);
document.getElementById('tag')!.innerHTML = `<b>${K === 'k1' ? 'К1' : 'К2'}</b>${K === 'k1' ? 'рецепт значками + фаза + было → стало' : 'пример руки + фраза'}<small>шрифт ${v.label}; рендер: device-res ${bw}×${bh} (CSS ${window.innerWidth}×${window.innerHeight} × DPR ${dpr}), зум ${zoom.toFixed(2)}</small>`;
/** Без боковых полос (16:10) — подпись одной строкой в свободном месте верхней полосы, не на HP. */
if (window.innerWidth / window.innerHeight < 1.75) {
  const el = document.getElementById('tag')!;
  el.innerHTML = el.innerHTML.replace(/<b>(.*?)<\/b>.*?<small>/, '<b style="display:inline;font-size:14px">$1</b> · <small style="display:inline">');
  Object.assign(el.style, { left: '23.5%', top: '3px', maxWidth: 'none', padding: '1px 5px' });
}

// ---------------------------------------------------------------- данные тройки (числа — из reactions.json / mastery.json)
type Phase = 'atk' | 'def';
interface ReactionTrack { kind: 'reaction'; reaction: string; phase: Phase; from: number; to: number }
interface AffinityTrack { kind: 'affinity'; element: ElementId; from: number; to: number }
type Track = ReactionTrack | AffinityTrack;
const TRIPLE: Track[] = [
  { kind: 'reaction', reaction: 'duo', phase: 'atk', from: 2, to: 3 },
  { kind: 'reaction', reaction: 'triad', phase: 'def', from: 1, to: 2 },
  { kind: 'affinity', element: 'water', from: 1, to: 2 },
];

/** Тексты карточек (в UI-2 → strings.json / mastery.json, ключи economy.mastery*). */
const T = {
  atk: 'Атака', def: 'Защита', affinity: 'Родство',
  hit: 'удар', shield: 'щит', power: 'Сила',
  recipe: { lone: '1 руна', pure: 'все руны одной стихии', duo: '2 разные стихии', triad: '3 разные стихии', circle: 'все 4 стихии' } as Record<string, string>,
  phrase: {
    lone: 'Одна руна', pure: 'Руны одной стихии', duo: 'Две разные стихии', triad: 'Три разные стихии', circle: 'Все четыре стихии',
  } as Record<string, string>,
  phraseTail: { atk: 'удар сильнее', def: 'щит крепче' },
  levels: 'ур.{a} → {b}',
  seal: '★ Печать «{name}»',
  affWhere: { atk: 'в Атаке', def: 'в Защите' },
  elGen: { fire: 'Огня', air: 'Воздуха', earth: 'Земли', water: 'Воды' } as Record<string, string>,
  elName: { fire: 'Огонь', air: 'Воздух', earth: 'Земля', water: 'Вода' } as Record<string, string>,
};
const fmt = (s: string, o: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(o[k] ?? ''));

/** Пример стихий для рецепта (иллюстрация: «любые разные»). */
const RECIPE_ELS: Record<string, ElementId[]> = {
  lone: ['fire'], pure: ['water', 'water', 'water'], duo: ['fire', 'water'], triad: ['fire', 'air', 'earth'], circle: ['fire', 'air', 'earth', 'water'],
};
const PHASE_COLOR: Record<Phase, number> = { atk: 0x8a2a1c, def: 0x1e4a8a };
/** Лента родства — латунь с вырезами (не путается с красной Атакой и синей Защитой при любой стихии). */
const AFFINITY_RIBBON = 0x7a5414;

function reactionNums(t: ReactionTrack): { a: [number, number]; b: [number, number] } {
  const re = REACTIONS.find((r) => r.id === t.reaction)!;
  return { a: re.levels[t.phase][t.from - 1] as [number, number], b: re.levels[t.phase][t.to - 1] as [number, number] };
}
function sealName(t: ReactionTrack): string | undefined {
  return MASTERY.tracks.find((x) => x.id === `${t.reaction}.${t.phase}`)?.seals.find((s) => s.level === t.to)?.name;
}
function affinityPct(t: AffinityTrack): [number, number] {
  const r = MASTERY.affinity.ratios;
  return [Math.round(r[t.from - 1] * 100), Math.round(r[t.to - 1] * 100)];
}
/** Чужая фаза стихии: Огонь/Воздух — Защита, Земля/Вода — Атака. */
const foreignPhase = (el: ElementId): Phase => (el === 'fire' || el === 'air' ? 'def' : 'atk');

// ---------------------------------------------------------------- макет карточки
const CW = 190, CH = 228;
/** Единый размер пикселя арта на карточке К1 (значки 11 px × 3 = 33 логических px). */
const ART = 3;
type C = Phaser.GameObjects.Container;
interface CardSpec {
  ribbon: { color: number; icon: string; label: string; notched?: boolean };
  /** Картинка в коробке 174×72 (центр 0,0), ART_SCALE — единый размер пикселя арта на карточке. */
  art(scene: Phaser.Scene, box: C): void;
  /** Подпись под картинкой (рецепт / что усиливается). */
  /** Подпись рецепта внутри плиты (К1). */
  recipe?: string;
  /** Фраза под плитой (К2). */
  caption: string;
  numLabel: string;
  from: string;
  to: string;
  name: string;
  seal?: string;
}

/** Каменное гнездо под значок (пиксель-арт прямоугольниками, шаг = s). */
function socket(scene: Phaser.Scene, box: C, x: number, y: number, s: number, rim = 0x8a7a6a): void {
  const n = 12 * s + 2 * s;
  box.add(scene.add.rectangle(x, y, n, n, 0x140c12));
  box.add(scene.add.rectangle(x, y, n - 2 * s, n - 2 * s, rim));
  box.add(scene.add.rectangle(x, y, n - 4 * s, n - 4 * s, 0x241a20));
}
const elIcon = (el: string) => `icon-${ELEMENT_ICON[el]}`;
const mini = (el: ElementId, power: number): Card => ({ uid: 0, element: el, power, rank: 1, props: [], rarity: 'common' });

/** Рецепт: значки стихий ×s в гнёздах, между ними «+» (до 3 значков; у 4 — плотный ряд). */
function iconRow(scene: Phaser.Scene, box: C, keys: string[], s: number, y: number): void {
  const n = 14 * s, plus = keys.length <= 3, gap = plus ? 18 : 2 * s, w = keys.length * n + (keys.length - 1) * gap;
  keys.forEach((k, i) => {
    const x = -w / 2 + n / 2 + i * (n + gap);
    socket(scene, box, x, y, s);
    box.add(scene.add.image(x, y, k).setScale(s));
    if (plus && i > 0) box.add(txt(scene, x - n / 2 - gap / 2, y, '+', FS.title, '#f2dfb8'));
  });
}

function miniRow(scene: Phaser.Scene, box: C, els: ElementId[], y: number): void {
  const gap = 4, w = els.length * 40 + (els.length - 1) * gap;
  els.forEach((el, i) => box.add(miniCardView(scene, -w / 2 + 20 + i * (40 + gap), y, mini(el, [5, 4, 6, 3][i] ?? 4))));
}

const TRACK_CARDS: Record<Track['kind'], (t: never, k: 'k1' | 'k2') => CardSpec> = {
  reaction: (t: ReactionTrack, k) => {
    const { a, b } = reactionNums(t);
    const re = REACTIONS.find((r) => r.id === t.reaction)!;
    const els = RECIPE_ELS[t.reaction];
    return {
      ribbon: { color: PHASE_COLOR[t.phase], icon: t.phase === 'atk' ? 'icon-intent-attack' : 'icon-intent-block', label: t.phase === 'atk' ? T.atk : T.def },
      art: (scene, box) => (k === 'k1' ? iconRow(scene, box, els.map(elIcon), ART, -10) : miniRow(scene, box, els, 0)),
      recipe: k === 'k1' ? T.recipe[t.reaction] : undefined,
      caption: k === 'k1' ? '' : `${T.phrase[t.reaction]} — ${t.phase === 'atk' ? T.phraseTail.atk : T.phraseTail.def}`,
      numLabel: k === 'k1' ? `${t.phase === 'atk' ? T.hit : T.shield}: Сила × Множ.` : '',
      from: `${a[0]}×${a[1]}`,
      to: `${b[0]}×${b[1]}`,
      name: `${re.name} · ${fmt(T.levels, { a: t.from, b: t.to })}`,
      seal: sealName(t),
    };
  },
  affinity: (t: AffinityTrack, k) => {
    const ph = foreignPhase(t.element);
    const [pa, pb] = affinityPct(t);
    return {
      ribbon: { color: AFFINITY_RIBBON, icon: elIcon(t.element), label: T.affinity, notched: true },
      art: (scene, box) => {
        if (k === 'k1') {
          socket(scene, box, -44, -10, ART, 0x9ab8e0);
          box.add(scene.add.image(-44, -10, elIcon(t.element)).setScale(ART));
          box.add(txt(scene, 0, -10, '→', FS.title, '#f2dfb8'));
          socket(scene, box, 44, -10, ART, ph === 'atk' ? 0xc06a50 : 0x6a8ad0);
          box.add(scene.add.image(44, -10, ph === 'atk' ? 'icon-intent-attack' : 'icon-intent-block').setScale(ART));
        } else {
          box.add(miniCardView(scene, -36, 0, mini(t.element, 6)));
          box.add(txt(scene, 22, 0, T.affWhere[ph], FS.title, '#f2dfb8'));
        }
      },
      recipe: k === 'k1' ? `${T.elName[t.element]} ${T.affWhere[ph]}` : undefined,
      caption: k === 'k1' ? '' : `Руны ${T.elGen[t.element]} ${T.affWhere[ph]} — сильнее`,
      numLabel: k === 'k1' ? `${T.power} ${T.elGen[t.element]} ${T.affWhere[ph]}` : '',
      from: `${pa} %`,
      to: `${pb} %`,
      name: `${T.affinity}: ${T.elName[t.element]} · ${fmt(T.levels, { a: t.from, b: t.to })}`,
    };
  },
};

function drawCard(scene: Phaser.Scene, x: number, cy: number, spec: CardSpec, selected: boolean): C {
  const ui = uiPalette(game.darkness);
  const light = ui.style === 'light';
  const c = scene.add.container(x, cy);
  const top = -CH / 2;
  c.add(scene.add.rectangle(0, 0, CW, CH, ui.panel).setStrokeStyle(selected ? 3 : 2, selected ? 0xffd860 : 0x3f9a4a));
  // лента-шапка: фаза (меч/щит) у реакций, стихия с вырезами у родства — тип трека виден до чтения
  const r = spec.ribbon;
  const rib = scene.add.container(0, top + 26);
  rib.add(scene.add.rectangle(0, 0, CW - 12, 40, r.color).setStrokeStyle(2, 0x140c12));
  if (r.notched) for (const sx of [-1, 1]) rib.add(scene.add.triangle(sx * (CW / 2 - 6), 0, 0, -20, sx * -10, 0, 0, 20, ui.panel).setOrigin(0, 0));
  rib.add(scene.add.image(-CW / 2 + 32, 0, r.icon).setScale(ART));
  rib.add(txt(scene, 10, 0, r.label, FS.title, '#fff6dc').setStroke('#140c12', 2));
  c.add(rib);
  // картинка: тёмная каменная плита (общий фон для значков и мини-рун)
  const plate = scene.add.container(0, top + 92);
  plate.add(scene.add.rectangle(0, 0, CW - 16, 80, 0x2a2228).setStrokeStyle(2, 0x140c12));
  spec.art(scene, plate);
  if (spec.recipe) plate.add(txt(scene, 0, 26, spec.recipe, FS.body, '#f2dfb8'));
  c.add(plate);
  let y = top + 148;
  if (spec.caption) {
    const cap = txt(scene, 0, y - 6, spec.caption, FS.body, ui.text, [0.5, 0]).setWordWrapWidth(CW - 14).setAlign('center').setLineSpacing(0);
    c.add(cap);
    y += cap.height + 6;
  }
  if (spec.numLabel) { c.add(txt(scene, 0, y, spec.numLabel, FS.body, ui.textDim)); y += 24; } else y += 10;
  // ключевое число: «было → стало»
  const num = scene.add.container(0, y);
  const fromT = txt(scene, 0, 0, spec.from, FS.title, ui.textDim);
  const arrow = txt(scene, 0, 0, '→', FS.title, ui.textDim);
  const toT = txt(scene, 0, 0, spec.to, FS.big, light ? '#1f6a1a' : '#9ae07a');
  const gap = 6, w = fromT.width + arrow.width + toT.width + gap * 2;
  fromT.setX(-w / 2 + fromT.width / 2);
  arrow.setX(-w / 2 + fromT.width + gap + arrow.width / 2);
  toT.setX(w / 2 - toT.width / 2);
  num.add([fromT, arrow, toT]);
  c.add(num);
  c.add(txt(scene, 0, y + 27, spec.name, FS.body, ui.textDim));
  if (spec.seal) c.add(txt(scene, 0, y + 44, fmt(T.seal, { name: spec.seal }), FS.body, light ? '#2a6a1a' : '#9ae07a'));
  return c;
}

class MasteryPreview extends Phaser.Scene {
  constructor() { super('MasteryPreview'); }
  create(): void {
    generateStaticTextures(this);
    const cam = this.cameras.main;
    cam.setViewport(Math.round((bw - W * zoom) / 2), Math.round((bh - H * zoom) / 2), Math.round(W * zoom), Math.round(H * zoom));
    cam.setOrigin(0, 0).setZoom(zoom);
    const ui = uiPalette(game.darkness);
    this.add.rectangle(0, 0, W, H, NODE >= 8 ? 0x140c1c : 0x3a5a3a).setOrigin(0);
    this.add.rectangle(0, 0, W, H, 0x000000, 0.7).setOrigin(0);
    this.add.existing(panel(this, W / 2, H / 2 + 6, 620, 360));
    txt(this, W / 2, 44, 'Пак мастерства', FS.title, ui.text);
    txt(this, W / 2, 64, 'Выбери 1 из 3: уровень +1', FS.body, ui.textDim);
    const cy = 190;
    this.add.rectangle(W / 2, cy, 3 * (CW + 8) + 20, CH + 10, 0x120a14, 0.94).setStrokeStyle(2, ui.panelBorder);
    TRIPLE.forEach((t, i) => {
      const spec = (TRACK_CARDS[t.kind] as (t: Track, k: 'k1' | 'k2') => CardSpec)(t, K);
      drawCard(this, W / 2 + (i - 1) * (CW + 8), cy, spec, i === 0 && q.get('sel') === '1');
    });
    button(this, 170, 338, 160, 30, 'Взять', () => undefined, ui.good);
    button(this, 430, 338, 264, 30, 'Не брать ничего', () => undefined);
    Object.assign(window, { __ready: true });
  }
}

if (NODE > 0) game.qaStartAt(NODE);
applyVariant(v, zoom);
void loadVariantFonts(v).then(() => {
  new Phaser.Game({
    type: Phaser.AUTO, parent: 'game', width: bw, height: bh, backgroundColor: '#120c18', pixelArt: true, roundPixels: true,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH }, scene: [MasteryPreview],
  });
});
