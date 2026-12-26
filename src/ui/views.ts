import Phaser from 'phaser';
import { lampTextures } from './hallLights';
import { RARITIES, STR, elementById, isAttackElement } from '../core/data';
import { runeCost } from '../core/scoring';
import type { Card, ElementId, Rarity, ReactionDef, SpellDef } from '../core/types';
import { canvasTexture, Pix } from '../visual/pixelArt';
import { touchTexture } from '../visual/textureCare';
import { envPalette, shade } from '../visual/palette';
import { placeDarkness } from '../visual/places';
import { addVignette, buildScenery, placeSteps, type Scenery } from '../visual/scenery';
import { tableWings } from '../visual/battleScenery';
import { fitView, textResolution } from './viewport';
import { CARD_H, CARD_LAYOUT, CARD_W, MINI_H, MINI_W, SLOT, slotFrameTexture, temperTexture } from '../visual/textures';
import { FS, type PixText, W, txt } from './widgets';

export interface CardView extends Phaser.GameObjects.Container {
  card: Card;
  glow: Phaser.GameObjects.Image;
  bg: Phaser.GameObjects.Image;
  powerText: PixText;
  /** Значок реакции над картой, если руна — одна из двух, давших пару. */
  pairBadge?: Phaser.GameObjects.Container;
  /** Камень стоимости энергии (механика v0.4) — пока скрыт. */
  costGem: Phaser.GameObjects.Container;
}

/** Кегль цифры цены в камне (Р-1а): 13 px Kurale — на ступень крупнее основного текста, помещается в сердцевину камня. */
const COST_DIGIT_PX = 13;

/** Чернила подписи стихии — светлые, на тёмном базальте (v0.8.1). */
const ELEMENT_INK: Record<string, string> = { fire: '#f49058', air: '#9cd8f0', earth: '#dcb070', water: '#80b0f4' };

/**
 * Неизменная подпись карты (стихия, имя руны), по центру, — картинкой из кэша текстур:
 * Text = свой canvas и GPU-текстура на каждую карту (рука из 8 карт — 16 лишних Text при входе в бой),
 * а пикселей у подписи столько же, сколько у Text с тем же стилем. Текстура рисуется один раз на строку/кегль/цвет/разрешение.
 * v0.9.1 (UI-2): Text растеризуется с resolution = буферных px на логический, canvas копируется 1:1 — картинку
 * уменьшаем на 1/resolution (иначе подписи на картах раздуются). Центр — по ширине строки: подгонка «по чернилам»
 * была под клетку 8 px Press Start 2P, у Kurale пропорциональные глифы.
 */
function bakedText(scene: Phaser.Scene, cx: number, y: number, s: string, size: number, color: string): Phaser.GameObjects.Image {
  return scene.add.image(cx, y, bakedKey(scene, s, size, color)).setScale(1 / textResolution());
}

function bakedKey(scene: Phaser.Scene, s: string, size: number, color: string): string {
  const res = textResolution();
  const key = `ptxt-${size}-${color}-${res}-${s}`;
  if (!scene.textures.exists(key)) {
    const t = txt(scene, 0, 0, s, size, color);
    const tex = scene.textures.createCanvas(key, t.canvas.width, t.canvas.height);
    tex?.getContext().drawImage(t.canvas, 0, 0);
    tex?.refresh();
    t.destroy();
  }
  return key;
}

const affKey = (el: ElementId): string => (isAttackElement(el) ? 'icon-intent-attack' : 'icon-intent-block');

/**
 * Руна-карта 56×84 — только Сила, цена и стихия (v0.10.0: без имён и свойств):
 * крупная Сила (16 px) на плашке цвета стихии, гнездо с иконкой стихии и знаком Атака/Щит,
 * подпись стихии цветом стихии.
 */
export function cardView(scene: Phaser.Scene, x: number, y: number, card: Card): CardView {
  const L = CARD_LAYOUT;
  const top = -CARD_H / 2;
  const c = scene.add.container(x, y) as CardView;
  const glow = scene.add.image(0, 0, 'card-glow').setVisible(false);
  const bg = scene.add.image(0, 0, `card-${card.element}`);
  const el = elementById(card.element);
  // знак стихии нарисован в текстуре гнезда (1:1); редкость — безель гнезда с камнями (оверлей), оправа — металл стихии
  const trimKey = `card-trim-${card.rarity ?? 'common'}`;
  const trim = scene.textures.exists(trimKey) ? [scene.add.image(0, 0, trimKey)] : [];
  const aff = scene.add.image(16, top + L.socketY - 4, affKey(card.element));
  // Сила прижата к x=7 от края карты (Kurale — пропорциональный, подгонка «по чернилам» под клетку 8 px больше не нужна)
  const powerText = txt(scene, -CARD_W / 2 + 7, top + L.headerTop + L.headerH / 2 + 1, String(card.power), FS.title, '#fff6dc', [0, 0.5]).setStroke('#1a0e0a', 2);
  const caption = bakedText(scene, 0, top + L.captionY, el.name.toUpperCase(), FS.body, ELEMENT_INK[card.element] ?? '#2a1a10');
  // Камень энергии (v0.4): посажен на правую оправу (центр в 47 px от левого края) — не теснит двузначную Силу
  const costGem = scene.add.container(CARD_W / 2 - 9, top + L.headerTop + L.headerH / 2).setVisible(false);
  // Р-1а «3»≈«8»: под цифрой — тёмно-синяя сердцевина камня (светлый блик камня «закрывал» открытые петли 3/6/9),
  // цифра на ступень крупнее основного текста (13 px Kurale), обводка тоньше — просветы цифры остаются тёмными
  const costDigit = txt(scene, 0.5, 0.5, '', FS.body, '#ffffff').setStroke('#06102a', 2);
  costDigit.setFontSize(`${COST_DIGIT_PX}px`);
  costGem.add([scene.add.image(0, 0, 'card-cost-gem'), scene.add.circle(0, 0, 5.2, 0x153a80, 1), costDigit]);
  // насечки закалки (v0.8): паз слева от гнезда, раскалённые шевроны по уровню закалки
  const temper = (card.tempered ?? 0) > 0 ? [scene.add.image(0, 0, temperTexture(scene, card.tempered ?? 0))] : [];
  c.add([glow, bg, ...trim, ...temper, aff, powerText, caption, costGem]);
  c.card = card;
  c.glow = glow;
  c.bg = bg;
  c.powerText = powerText;
  c.costGem = costGem;
  c.setSize(CARD_W, CARD_H);
  return c;
}

/** Боевая информация на карте: цена в энергии (камень) и текущая Сила. */
export function decorateCard(v: CardView, o: { cost: number; power: number; cursed: boolean }): void {
  v.powerText.setText(String(o.power));
  v.costGem.setVisible(o.cost > 0);
  const label = v.costGem.list[v.costGem.list.length - 1] as PixText | undefined;
  label?.setText(String(o.cost));
}

/** Пометить руну, которая даёт пару: значок реакции в медальоне на верхней кромке карты. null — снять. */
export function setPairBadge(v: CardView, r: ReactionDef | null): void {
  if (v.pairBadge?.name === (r?.id ?? '')) return;
  v.pairBadge?.destroy();
  v.pairBadge = undefined;
  if (!r) return;
  const b = v.scene.add.container(0, -CARD_H / 2 - 1).setName(r.id);
  b.add([v.scene.add.circle(0, 0, 10, 0x1a1014).setStrokeStyle(2, 0xffe070), v.scene.add.image(0, 0, `icon-${r.icon}`).setScale(1.5)]);
  v.add(b);
  v.pairBadge = b;
}

/** Мини-руна 40×52 (выбор руны из колоды): Сила 16 px + иконка стихии. */
export function miniCardView(scene: Phaser.Scene, x: number, y: number, card: Card): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  c.add(scene.add.image(0, 0, `card-mini-${card.element}`));
  const trimKey = `card-mini-trim-${card.rarity ?? 'common'}`;
  if (scene.textures.exists(trimKey)) c.add(scene.add.image(0, 0, trimKey));
  if ((card.tempered ?? 0) > 0) c.add(scene.add.image(0, 0, temperTexture(scene, card.tempered ?? 0, true)));
  c.add(txt(scene, 0, -MINI_H / 2 + 14, String(card.power), FS.title, '#fff6dc').setStroke('#1a0e0a', 2));
  // цена в энергии: левый нижний угол - виден и у рун, лежащих внахлест
  const cost = txt(scene, -MINI_W / 2 + 8.5, MINI_H / 2 - 7.5, String(runeCost(card)), FS.body, '#ffffff').setStroke('#06102a', 2);
  cost.setFontSize(`${COST_DIGIT_PX}px`);
  c.add([scene.add.image(-MINI_W / 2 + 8, MINI_H / 2 - 8, 'card-cost-gem'), scene.add.circle(-MINI_W / 2 + 8, MINI_H / 2 - 8, 5.2, 0x153a80, 1), cost]);
  c.setSize(MINI_W, MINI_H);
  return c;
}

export interface SpellView extends Phaser.GameObjects.Container {
  spell: SpellDef | null;
  index: number;
  /** Накопленное джокером («+6», «×1.6») в правом верхнем углу; пусто — скрыть. */
  setCounter(text: string): void;
  /** Номер слота на время вспышки числа убрать: «1» и «+100» читались как «1+100». */
  showNumber(on: boolean): void;
}

/** Метка редкости (буква) — из strings.json. */
export function rarityMark(r: Rarity): string {
  return (STR.rarityMark as Record<Rarity, string>)[r] ?? '';
}

/**
 * Слот заклинания 40×40: каменное гнездо, рамка цвета редкости, иконка ×3,
 * номер слота (порядок срабатывания слева направо) слева сверху, буква редкости справа снизу,
 * череп у проклятых — справа сверху.
 */
export function spellView(scene: Phaser.Scene, x: number, y: number, spell: SpellDef | null, index = -1): SpellView {
  const c = scene.add.container(x, y) as SpellView;
  const h = SLOT / 2;
  c.add(scene.add.image(0, 0, 'slot'));
  if (spell) {
    const color = Phaser.Display.Color.HexStringToColor(RARITIES[spell.rarity].color).color;
    if (scene.textures.exists(`sicon-${spell.id}`)) {
      // арт v0.7: иконка 20×20 в рамке редкости с медальоном стихии (левый нижний угол не занимаем)
      c.add(scene.add.image(0, 0, `sicon-${spell.id}`).setScale(2));
    } else {
      c.add(scene.add.image(0, 0, 'glow').setTint(color).setBlendMode(Phaser.BlendModes.ADD).setScale(0.55).setAlpha(0.55));
      c.add(scene.add.image(0, 0, slotFrameTexture(scene, color)));
      c.add(scene.add.image(0, 0, scene.textures.exists(`icon-${spell.icon}`) ? `icon-${spell.icon}` : 'icon-unknown').setScale(3));
    }
    // буква редкости на камешке цвета редкости
    c.add(scene.add.rectangle(h - 6, h - 6, 12, 12, 0x120a0e));
    c.add(scene.add.rectangle(h - 6, h - 6, 10, 10, color));
    c.add(txt(scene, h - 5, h - 5, rarityMark(spell.rarity), FS.body, spell.rarity === 'cursed' ? RARITIES.cursed.ink : '#120a0e'));
    if (spell.spoiled) c.add([scene.add.rectangle(0, 0, 36, 36, 0x08040c, 0.72), scene.add.line(0, 0, -14, -12, 12, 14, 0x9a2030).setOrigin(0, 0).setLineWidth(1.5), scene.add.line(0, 0, 4, -14, -6, 12, 0x9a2030).setOrigin(0, 0).setLineWidth(1)]);
    if (spell.penalty || spell.spoiled) c.add(scene.add.image(h - 6, -h + 6, 'icon-skull'));
  }
  const num: (Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text)[] = [];
  let shown = true;
  c.showNumber = (on) => { shown = on; num.forEach((o) => o.setVisible(on && !count.text)); };
  if (index >= 0) {
    num.push(scene.add.rectangle(-h + 6, -h + 6, 12, 12, 0x120a0e, spell ? 1 : 0.7));
    num.push(txt(scene, -h + 7, -h + 7, String(index + 1), FS.body, spell ? '#ffe8a0' : '#8a7a6a'));
    c.add(num);
  }
  // без подложки: картинка артефакта видна целиком, число держит темная обводка
  const count = txt(scene, h - 1, -h + 6, '', FS.body, '#ffe070', [1, 0.5]).setStroke('#120a0e', 4);
  c.add(count);
  c.setCounter = (text) => {
    if (count.text === text) return;
    count.setText(text);
    c.showNumber(shown); // вместе в углу тесно: место и так видно по порядку
  };
  c.spell = spell;
  c.index = index;
  c.setSize(SLOT, SLOT);
  return c;
}

/** Верх карточного стола в бою (низ фона боя). */
export const BATTLE_TABLE_TOP = 232;

/** Фон сцены «уют с тенью» (вид сбоку): параллакс-слои + виньетка. */
export function backdrop(
  scene: Phaser.Scene,
  darkness: number,
  groundY: number,
  opts: { bottom?: number; foreground?: boolean; seed?: number; vignette?: boolean; place?: number; from?: number; mode?: 'walk' | 'battle' } = {},
): Scenery {
  const s = buildScenery(scene, { darkness, groundY, bottom: opts.bottom, foreground: opts.foreground, seed: opts.seed, place: opts.place, from: opts.from, mode: opts.mode });
  // v0.9: виньетка — по краям видимой области (экран телефона шире 640×400), а не по краям центральной зоны
  if (opts.vignette !== false) fitView(scene, addVignette(scene, opts.place !== undefined ? placeDarkness(opts.place, darkness) : darkness));
  return s;
}

/** Объекты, добавленные в сцену вызовом fn (для плавной смены места: прозрачность всех слоёв фона разом). */
export function collectAdded(scene: Phaser.Scene, fn: () => void): Phaser.GameObjects.GameObject[] {
  const before = new Set(scene.children.list);
  fn();
  return scene.children.list.filter((g) => !before.has(g));
}

/**
 * Предзагрузка входа в бой (фон боя места + стол) по кадру на шаг, пока герой идёт к точке: без рывка ни на прогулке,
 * ни при входе в бой. Возвращает finish() — догенерировать оставшееся сразу (если герой дошёл раньше).
 * Обход шагов снимается на shutdown сцены.
 */
export function preloadBattle(scene: Phaser.Scene, place: number, darkness: number, bottom = BATTLE_TABLE_TOP): () => void {
  const steps = [...placeSteps(scene, [{ place, darkness }], { mode: 'battle', bottom }), () => tableTexture(scene, darkness, bottom)];
  return runPerFrame(scene, steps);
}

/** Выполнять шаги по одному за кадр (событие update сцены). Возвращает finish(): выполнить остаток сразу. */
export function runPerFrame(scene: Phaser.Scene, steps: (() => void)[]): () => void {
  let i = 0;
  const stop = () => {
    scene.events.off(Phaser.Scenes.Events.UPDATE, tick);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, stop);
  };
  const tick = () => {
    if (i < steps.length) steps[i++]();
    if (i >= steps.length) stop();
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, tick);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, stop);
  return () => {
    while (i < steps.length) steps[i++]();
    stop();
  };
}

/** Текстура стола (доски, сукно, гвозди) для darkness; генерируется один раз на ступень темноты. Возвращает ключ. */
export function tableTexture(scene: Phaser.Scene, darkness: number, top: number, bottom = 400): string {
  const key = `table-${Math.round(darkness * 20)}-${top}-${bottom}`;
  touchTexture(key);
  if (scene.textures.exists(key)) return key;
  const p = envPalette(darkness);
  const h = bottom - top;
  canvasTexture(scene, key, W, h, (px) => {
    // доски
    for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
      const plank = Math.floor(x / 80);
      const grain = Math.sin(x * 0.05 + y * 0.9 + plank * 3) + Math.sin(y * 0.31 + plank);
      let c = grain > 1.2 ? p.woodLight : grain < -1.1 ? p.woodDark : p.wood;
      if (x % 80 === 0) c = shade(p.woodDark, -0.3);
      px.px(x, y, c);
    }
    px.rect(0, 0, W, 2, shade(p.woodLight, 0.15));
    px.rect(0, 2, W, 1, p.woodDark);
    // сукно
    const fx = 8, fy = 10, fw = W - 16, fh = h - 16;
    px.rect(fx - 2, fy - 2, fw + 4, fh + 4, shade(p.woodDark, -0.4));
    for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
      const nx = (x - fw / 2) / (fw / 2), ny = (y - fh / 2) / (fh / 2);
      const r = Math.min(1, Math.sqrt(nx * nx * 0.6 + ny * ny));
      let c = Pix.bayer(x, y) < r * 0.8 ? p.feltDark : p.felt;
      if ((x + y * 3) % 7 === 0) c = shade(c, -0.06);
      px.px(fx + x, fy + y, c);
    }
    // латунные гвозди
    for (let x = 20; x < W; x += 80) for (const y of [5, h - 4]) { px.px(x, y, 0xe0b040); px.px(x + 1, y, 0x8a6418); }
  });
  return key;
}

/** Карточный стол: доски с текстурой дерева, латунные гвозди, сукно с затенением, свеча. */
/** Стол со свечой; возвращает огонек: его может задуть враг. */
export function cardTable(scene: Phaser.Scene, darkness: number, top: number, bottom = 400, lamp = false): Phaser.GameObjects.Image[] {
  const key = tableTexture(scene, darkness, top, bottom);
  scene.add.image(0, top, key).setOrigin(0);
  tableWings(scene, darkness, top, bottom); // v0.9: доски стола до краёв экрана
  // Свеча — тёплый огонёк на столе; в Кхарадуне вместо нее гномья лампа, горит ровно
  const cx = W - 22, cy = top + 30;
  if (lamp) {
    lampTextures(scene);
    scene.add.image(cx, cy + 18, 'hall-candle').setOrigin(0.5, 1).setScale(2);
    const glass = scene.add.image(cx, cy + 12, 'hall-flame').setOrigin(0.5, 1).setScale(2);
    const halo = scene.add.image(cx, cy + 4, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffc070).setScale(2.4).setAlpha(0.5);
    scene.tweens.add({ targets: halo, alpha: 0.38, duration: 2100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    return [glass, halo];
  }
  scene.add.rectangle(cx, cy + 8, 6, 14, 0xe8dcc0).setStrokeStyle(1, 0x2a1a14);
  scene.add.rectangle(cx, cy + 16, 12, 3, 0x8a6418);
  const flame = scene.add.image(cx, cy - 1, 'icon-flame').setScale(0.8);
  const glow = scene.add.image(cx, cy, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setScale(2.2).setAlpha(0.5);
  scene.tweens.add({ targets: [glow], scale: 2.5, alpha: 0.38, duration: 140, yoyo: true, repeat: -1, repeatDelay: 60, ease: 'Sine.easeInOut' });
  scene.tweens.add({ targets: flame, scaleY: 0.95, scaleX: 0.75, duration: 110, yoyo: true, repeat: -1 });
  return [flame, glow];
}
