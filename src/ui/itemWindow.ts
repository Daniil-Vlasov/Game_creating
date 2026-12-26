import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { RARITIES, RULES, STR, elementById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { SpellDef } from '../core/types';
import { touchRun } from '../core/save';
import { uiPalette } from '../visual/palette';
import { SLOT } from '../visual/textures';
import { ruleText, splitRule, termLines } from './spellText';
import { spellView, type SpellView } from './views';
import { fullRect } from './viewport';
import { guardVow } from './vow';
import { FS, H, W, button, panel, rarityChip, txt } from './widgets';

/** shop — лавка, bag — сумка на прогулке (продажи нет, есть запас), battle — бой (продажи нет), swap — кто уступит место новому. */
export type ItemMode = 'shop' | 'bag' | 'battle' | 'look' | 'swap';

const canSell = (m: ItemMode): boolean => m === 'shop';

/**
 * Закрепить объект (и всех потомков) на экране: scrollFactor 0. Нужно в сценах с прокруткой камеры (прогулка):
 * ввод проверяет scrollFactor каждого объекта, а не контейнера. В сценах без прокрутки ничего не меняет.
 */
export function fixToScreen(o: Phaser.GameObjects.GameObject): void {
  (o as Phaser.GameObjects.GameObject & Partial<Phaser.GameObjects.Components.ScrollFactor>).setScrollFactor?.(0);
  if (o instanceof Phaser.GameObjects.Container) o.list.forEach(fixToScreen);
}

const DEPTH = 950;
const WIN_W = 392;
const WIN_H = 276;

/** Модальный фон на весь экран (fullRect, Р-9): затемнение, закрытие касанием вне окна (pointerdown → pointerup на фоне). */
function modalBlocker(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, alpha: number, onTap: () => void): void {
  const blocker = fullRect(scene, 0x000000, alpha).setInteractive();
  let armed = false;
  blocker.on('pointerdown', () => (armed = true));
  blocker.on('pointerup', () => {
    if (!armed) return;
    armed = false;
    onTap();
  });
  layer.add(blocker);
}

export interface ItemWindowOpts {
  mode: ItemMode;
  /** Артефакт из запаса: места в ряду у него нет. */
  item?: SpellDef;
  onSell?: () => void;
  /** Подпись кнопки в режиме swap. */
  swapLabel?: string;
  onClose?: () => void;
}

/**
 * Окно предмета: иконка, имя, редкость, номер слота, полное описание эффекта и проклятия;
 * кнопки «Продать (+N зол.)» (в бою — недоступна), «Закрыть». Закрывается касанием вне окна.
 */
export function openItemWindow(scene: Phaser.Scene, index: number, opts: ItemWindowOpts): Phaser.GameObjects.Container {
  const spell = opts.item ?? game.spells[index], seat = opts.item ? -1 : game.seat().indexOf(spell);
  const ui = uiPalette(game.darkness);
  const light = ui.style === 'light';
  const layer = scene.add.container(0, 0).setDepth(DEPTH);
  const close = () => {
    if (!layer.active) return;
    layer.destroy();
    opts.onClose?.();
  };
  modalBlocker(scene, layer, 0.6, () => {
    Sound.click();
    close();
  });
  const cx = W / 2;
  const cy = H / 2 - 6;
  const left = cx - WIN_W / 2 + 16;
  if (!spell) {
    layer.add(panel(scene, cx, cy, WIN_W, 80).setInteractive());
    layer.add(button(scene, cx, cy, 120, 28, STR.itemClose, close));
    fixToScreen(layer);
    return layer;
  }
  // содержимое раскладывается от верха 0; высота окна — по содержимому (без пустого поля над кнопками), окно по центру
  const top = 0;
  const box = scene.add.container(0, 0);
  const curseInk = light ? '#7a1020' : RARITIES.cursed.ink;

  // Шапка: слот с иконкой → имя (16 px) → плашка редкости → номер слота
  box.add(spellView(scene, left + SLOT / 2, top + 16 + SLOT / 2, spell, seat < 0 ? undefined : seat));
  const tx = left + SLOT + 12;
  box.add(txt(scene, tx, top + 22, spell.name, FS.title, ui.text, [0, 0.5]));
  const chip = rarityChip(scene, 0, top + 42, spell.rarity);
  chip.x = tx + chip.width / 2;
  box.add(chip);
  box.add(txt(scene, tx, top + 60, opts.item ? STR.bag.spareInfo : fmt(STR.itemSlot, { n: seat + 1, t: RULES.maxSpellSlots }), FS.body, ui.textDim, [0, 0.5]));

  // Описание: эффект, затем проклятие
  box.add(scene.add.rectangle(cx, top + 76, WIN_W - 28, 1, light ? 0x8a5a2b : 0x7a4a9a, 0.6));
  const { effect, curse } = splitRule(spell.full);
  const chosen = spell.vow === 'element' && !spell.spoiled && !opts.item && game.vowEl ? fmt(STR.vow.chosen, { name: elementById(game.vowEl).name }) : '';
  const rule = ruleText(scene, left, top + 86, effect, { w: WIN_W - 32, ink: ui.text, accent: light ? '#8a3c08' : '#ffc860' });
  box.add(rule.items);
  let y = rule.bottom + 8;
  if (curse) {
    box.add(scene.add.image(left + 4, y + 4, 'icon-skull'));
    const ct = txt(scene, left + 14, y, `${STR.itemCurse} ${curse}`, FS.body, curseInk, [0, 0]).setWordWrapWidth(WIN_W - 46).setAlign('left');
    box.add(ct);
    y = ct.y + ct.height + 8;
  }
  for (const [line, ink] of [...(chosen ? [chosen] : []), ...termLines(spell)].map((l) => [l, ui.textDim] as const)) {
    const t = txt(scene, left, y, line, FS.body, ink, [0, 0]).setWordWrapWidth(WIN_W - 32).setAlign('left');
    box.add(t);
    y = t.y + t.height + 4;
  }
  if (spell.slotHint) {
    const ht = txt(scene, left, y, `${STR.v2.itemSlotHint} ${spell.slotHint}`, FS.body, ui.textDim, [0, 0]).setWordWrapWidth(WIN_W - 32).setAlign('left');
    box.add(ht);
    y = ht.y + ht.height + 6;
  }
  const swap = opts.mode === 'swap';
  const orderY = Math.min(Math.max(y + 8, top + 110), top + WIN_H - 52);
  if (!swap) box.add(txt(scene, cx, orderY, opts.item ? STR.bag.spareTake : STR.itemOrder, FS.body, ui.textDim));

  // Кнопки
  const by = orderY + 28;
  const winH = by + 26;
  const sellLabel = swap ? opts.swapLabel ?? STR.itemSwap : canSell(opts.mode) ? fmt(STR.itemSell, { g: game.sellPrice(spell) }) : STR.itemSellShopOnly;
  const sell = button(scene, cx - 101, by, 158, 28, sellLabel, () => {
    close();
    opts.onSell?.();
  });
  if (!(swap || canSell(opts.mode)) || !opts.onSell || spell.spoiled) sell.setEnabled(false);
  if (spell.spoiled) sell.setLabel(STR.vow.cannotSell);
  if (opts.mode === 'look') sell.setVisible(false);
  const closeBtn = button(scene, opts.mode === 'look' ? cx : cx + 101, by, 158, 28, STR.itemClose, close);
  box.add([sell, closeBtn]);
  box.addAt(panel(scene, cx, winH / 2, WIN_W, winH).setInteractive(), 0); // касание по окну не закрывает его
  box.setY(Math.round(cy - winH / 2));
  layer.add(box);
  fixToScreen(layer);

  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 120 });
  return layer;
}

export interface SpellRowOpts {
  /** Центр ряда по X и Y. */
  x: number;
  y: number;
  gap?: number;
  mode: ItemMode;
  depth?: number;
  /** Центр запасного слота по X (сумка): артефакты тянут туда и обратно. */
  spareX?: number;
  /** Можно ли сейчас трогать слоты (в бою — не во время подсчёта). */
  canInteract?: () => boolean;
  /** Режим swap: игрок решил, какой артефакт уступит место. */
  onSwap?: (i: number) => void;
  swapLabel?: string;
  /** Порядок или состав заклинаний изменился (перестановка/продажа). */
  onChanged?: () => void;
}

/** Сдвиг пальца, с которого касание слота становится перетаскиванием. */
const DRAG_START = 8;

/**
 * Ряд слотов заклинаний с номерами. Касание → окно предмета; зажал и повел → артефакт едет за пальцем, соседи
 * расступаются (как руны в руке). В режиме look порядок не меняется.
 */
export class SpellRow {
  readonly container: Phaser.GameObjects.Container;
  /** Виды в порядке game.spells (бой обращается к ним по номеру артефакта). */
  slots: SpellView[] = [];
  /** Те же виды и пустые места - по слотам слева направо. */
  private cells: SpellView[] = [];
  private press: { i: number; view: SpellView; pointer: number; x0: number; y0: number; drag: boolean; moved: boolean; seats: (string | null)[]; spare: boolean } | null = null;
  private spareView: SpellView | null = null;
  private readonly gap: number;
  private readonly depth: number;

  constructor(private readonly scene: Phaser.Scene, private readonly opts: SpellRowOpts) {
    this.gap = opts.gap ?? SLOT + 6;
    this.depth = opts.depth ?? 50;
    this.container = scene.add.container(0, 0).setDepth(this.depth);
    this.render();
    const move = (p: Phaser.Input.Pointer): void => this.onMove(p);
    const up = (p: Phaser.Input.Pointer): void => { if (this.press?.pointer === p.id) this.drop(); };
    scene.input.on('pointermove', move).on('pointerup', up).on('pointerupoutside', up);
    this.container.once(Phaser.GameObjects.Events.DESTROY, () => scene.input.off('pointermove', move).off('pointerup', up).off('pointerupoutside', up));
  }

  slotX(i: number): number {
    return this.opts.x + (i - (RULES.maxSpellSlots - 1) / 2) * this.gap;
  }

  render(): void {
    this.press = null;
    this.container.removeAll(true);
    this.slots = [];
    this.cells = [];
    const row = game.seat();
    // стрелки порядка между слотами (слева направо)
    for (let i = 0; i < RULES.maxSpellSlots - 1; i++) {
      const ax = Math.round((this.slotX(i) + this.slotX(i + 1)) / 2);
      this.container.add(this.scene.add.triangle(ax, this.opts.y, 0, 0, 0, 6, 3, 3, 0xd8a830).setAlpha(0.8));
    }
    for (let i = 0; i < RULES.maxSpellSlots; i++) {
      const s = row[i];
      const v = spellView(this.scene, this.slotX(i), this.opts.y, s, i);
      if (s) {
        v.setInteractive({ useHandCursor: true });
        v.on('pointerdown', (p: Phaser.Input.Pointer) => {
          if (!this.press && this.allowed()) this.press = { i, view: v, pointer: p.id, x0: p.worldX, y0: p.worldY, drag: false, moved: false, seats: [...game.seats], spare: false };
        });
        v.on('pointerup', () => {
          const d = this.press;
          if (!d || d.view !== v || d.drag) return;
          this.press = null;
          this.open(this.slots.indexOf(v));
        });
      }
      if (s) this.slots.push(v);
      this.cells.push(v);
      this.container.add(v);
    }
    this.renderSpare();
    fixToScreen(this.container);
  }

  private renderSpare(): void {
    this.spareView = null;
    const x = this.opts.spareX, s = game.spare;
    if (x === undefined) return;
    const v = this.spareView = spellView(this.scene, x, this.opts.y, s).setAlpha(s ? 1 : 0.55);
    this.container.add(v);
    if (!s) return;
    v.setInteractive({ useHandCursor: true });
    v.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (!this.press && this.allowed()) this.press = { i: -1, view: v, pointer: p.id, x0: p.worldX, y0: p.worldY, drag: false, moved: false, seats: [], spare: false };
    });
    v.on('pointerup', () => {
      const d = this.press;
      if (!d || d.view !== v || d.drag) return;
      this.press = null;
      if (!this.allowed()) return;
      Sound.click();
      openItemWindow(this.scene, -1, { mode: this.opts.mode, item: s });
    });
  }

  private allowed(): boolean {
    return this.opts.canInteract?.() ?? true;
  }

  private open(i: number): void {
    if (!this.allowed()) return;
    Sound.click();
    const mode = this.opts.mode;
    openItemWindow(this.scene, i, {
      mode, swapLabel: this.opts.swapLabel,
      onSell: mode === 'swap' ? () => this.opts.onSwap?.(i) : canSell(mode) ? () => this.sell(i) : undefined,
    });
  }

  private sell(i: number): void {
    const s = game.spells[i];
    if (!s) return;
    const go = (): void => {
      const broken = game.sellArt(game.spells.indexOf(s));
      if (!broken) return;
      Sound.coin();
      if (broken.length) Sound.curseRune();
      this.changed();
    };
    // продать саму вещь с обещанием можно: слово кончается вместе с ней
    if (s.vow === 'sell') go(); else guardVow(this.scene, 'sell', go);
  }

  private changed(): void {
    this.render();
    this.opts.onChanged?.();
    touchRun();
  }

  // ---------------- перестановка: зажал → повел → отпустил ----------------

  private onMove(p: Phaser.Input.Pointer): void {
    const d = this.press;
    if (!d || d.pointer !== p.id) return;
    if (!this.allowed() || !d.view.active) { this.drop(); return; }
    if (!d.drag) {
      if (Math.hypot(p.worldX - d.x0, p.worldY - d.y0) < DRAG_START) return;
      if (this.opts.mode === 'look' || this.opts.mode === 'swap') { this.press = null; return; }
      d.drag = true;
      this.container.setDepth(this.depth + 1).bringToTop(d.view);
      d.view.setScale(1.15);
      Sound.cardSelect(true);
    }
    const last = RULES.maxSpellSlots - 1, sx = this.opts.spareX;
    if (d.i < 0) { // из запаса: едет за пальцем, место под ним выделено
      const x = Phaser.Math.Clamp(p.worldX - d.x0 + sx!, this.slotX(0) - 12, sx! + 12), to = this.spareAt(x);
      d.view.setPosition(x, this.opts.y - 5);
      this.cells.forEach((v, i) => v.setScale(i === to ? 1.1 : 1));
      return;
    }
    if (sx !== undefined) { // в запас: правее последнего слота
      const x = p.worldX - d.x0 + this.slotX(d.i), over = x > (this.slotX(last) + sx) / 2;
      if (over !== d.spare) { d.spare = over; this.spareView?.setScale(over ? 1.1 : 1); if (over) Sound.cardDeal(last); }
      if (over) { d.view.setPosition(Math.min(x, sx + 12), this.opts.y - 5); return; }
    }
    const x = Phaser.Math.Clamp(p.worldX - d.x0 + this.slotX(d.i), this.slotX(0) - 12, this.slotX(last) + 12);
    d.view.setPosition(x, this.opts.y - 5);
    const from = this.cells.indexOf(d.view);
    const to = Phaser.Math.Clamp(Math.round((x - this.slotX(0)) / this.gap), 0, last);
    const before = game.seat();
    if (!game.moveSpell(from, to)) return;
    d.moved = true;
    // виды едут за своими артефактами, пустые места занимают оставшиеся слоты
    const was = new Map(before.map((s, i) => [s, this.cells[i]] as const)), empty = this.cells.filter((_, i) => !before[i]);
    const now = game.seat();
    this.cells = now.map((s) => (s ? was.get(s)! : empty.shift()!));
    this.slots = this.cells.filter((_, i) => now[i]);
    this.cells.forEach((v, i) => { if (v !== d.view) this.scene.tweens.add({ targets: v, x: this.slotX(i), duration: 140, ease: 'Quad.easeOut' }); });
    Sound.cardDeal(to);
  }

  /** Над каким слотом артефакт из запаса; -1 - остался у себя. */
  private spareAt(x: number): number {
    const last = RULES.maxSpellSlots - 1;
    return x > (this.slotX(last) + this.opts.spareX!) / 2 ? -1 : Phaser.Math.Clamp(Math.round((x - this.slotX(0)) / this.gap), 0, last);
  }

  /** Палец отпущен: ряд встает по местам, новый порядок уходит в игру. */
  private drop(): void {
    const d = this.press;
    if (!d) return;
    this.press = null;
    if (!d.drag) return;
    this.container.setDepth(this.depth);
    if (d.i < 0 || d.spare) {
      // ряд мог подвинуться по дороге к запасу: порядок возвращается, меняются только двое
      if (d.spare) { game.seats = d.seats; game.seat(); }
      if (game.swapSpare(d.spare ? d.i : this.spareAt(d.view.x))) { Sound.cardDeal(0); this.changed(); return; }
      this.render();
      return;
    }
    if (d.moved) this.changed();
    else this.render();
  }
}
