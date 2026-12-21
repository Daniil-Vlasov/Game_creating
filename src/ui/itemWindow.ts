import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { RARITIES, RULES, STR, archetypeById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { uiPalette } from '../visual/palette';
import { SLOT } from '../visual/textures';
import { spellView, type SpellView } from './views';
import { fullRect } from './viewport';
import { FS, H, W, button, panel, txt } from './widgets';

/** shop — лавка, bag — сумка на прогулке (продажа по цене лавки), battle — бой (продажи нет). */
export type ItemMode = 'shop' | 'bag' | 'battle';

const canSell = (m: ItemMode): boolean => m === 'shop' || m === 'bag';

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

/** Описание заклинания делится на эффект и проклятие (в JSON они в одной строке через «Проклятие:»). */
function splitDesc(desc: string): { effect: string; curse: string } {
  const i = desc.indexOf('Проклятие:');
  if (i < 0) return { effect: desc, curse: '' };
  return { effect: desc.slice(0, i).trim().replace(/\.$/, ''), curse: desc.slice(i + 'Проклятие:'.length).trim() };
}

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
  onSell?: () => void;
  onMove?: () => void;
  onClose?: () => void;
}

/**
 * Окно предмета: иконка, имя, редкость, номер слота, полное описание эффекта и проклятия;
 * кнопки «Продать (+N зол.)» (в бою — недоступна), «Переместить», «Закрыть». Закрывается касанием вне окна.
 */
export function openItemWindow(scene: Phaser.Scene, index: number, opts: ItemWindowOpts): Phaser.GameObjects.Container {
  const spell = game.spells[index];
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
  const top = cy - WIN_H / 2;
  const win = panel(scene, cx, cy, WIN_W, WIN_H).setInteractive(); // касание по окну не закрывает его
  layer.add(win);
  if (!spell) {
    layer.add(button(scene, cx, cy, 120, 28, STR.itemClose, close));
    fixToScreen(layer);
    return layer;
  }
  const rar = RARITIES[spell.rarity];
  const rarColor = Phaser.Display.Color.HexStringToColor(rar.color).color;
  const curseInk = light ? '#7a1020' : RARITIES.cursed.ink;

  // Шапка: слот с иконкой → имя (16 px) → плашка редкости → номер слота
  layer.add(spellView(scene, left + SLOT / 2, top + 16 + SLOT / 2, spell, index));
  const tx = left + SLOT + 12;
  layer.add(txt(scene, tx, top + 22, spell.name, FS.title, ui.text, [0, 0.5]));
  const chipW = rar.name.length * 8 + 10;
  layer.add(scene.add.rectangle(tx, top + 42, chipW + 2, 14, 0x120a0e).setOrigin(0, 0.5));
  layer.add(scene.add.rectangle(tx + 1, top + 42, chipW, 12, rarColor).setOrigin(0, 0.5));
  layer.add(txt(scene, tx + 1 + chipW / 2, top + 43, rar.name, FS.body, spell.rarity === 'cursed' ? rar.ink : '#120a0e'));
  layer.add(txt(scene, tx, top + 60, fmt(STR.itemSlot, { n: index + 1, t: RULES.maxSpellSlots }), FS.body, ui.textDim, [0, 0.5]));

  // Описание: эффект, затем проклятие
  layer.add(scene.add.rectangle(cx, top + 76, WIN_W - 28, 1, light ? 0x8a5a2b : 0x7a4a9a, 0.6));
  const { effect, curse } = splitDesc(spell.desc);
  const body = txt(scene, left, top + 86, effect, FS.body, ui.text, [0, 0]).setWordWrapWidth(WIN_W - 32).setAlign('left');
  layer.add(body);
  let y = body.y + body.height + 8;
  if (curse) {
    layer.add(scene.add.image(left + 4, y + 4, 'icon-skull'));
    const ct = txt(scene, left + 14, y, `${STR.itemCurse} ${curse}`, FS.body, curseInk, [0, 0]).setWordWrapWidth(WIN_W - 46).setAlign('left');
    layer.add(ct);
    y = ct.y + ct.height + 8;
  }
  // Архетипы (связки): цветные плашки; затем позиция в ряду и связанные заклинания владельца
  if (spell.archetypes.length > 0) {
    layer.add(txt(scene, left, y + 5, STR.v2.itemArchetypes, FS.body, ui.textDim, [0, 0.5]));
    let ax = left + STR.v2.itemArchetypes.length * 8 + 8;
    for (const id of spell.archetypes) {
      const a = archetypeById(id);
      if (!a) continue;
      const ac = Phaser.Display.Color.HexStringToColor(a.color).color;
      const cw = a.name.length * 8 + 10;
      layer.add(scene.add.rectangle(ax, y + 5, cw + 2, 14, 0x120a0e).setOrigin(0, 0.5));
      layer.add(scene.add.rectangle(ax + 1, y + 5, cw, 12, ac).setOrigin(0, 0.5));
      layer.add(txt(scene, ax + 1 + cw / 2, y + 6, a.name, FS.body, '#120a0e'));
      ax += cw + 8;
    }
    y += 20;
    const mates = game.spells.filter((o, i) => i !== index && o.archetypes.some((id) => spell.archetypes.includes(id))).map((o) => o.name);
    if (mates.length > 0) {
      const mt = txt(scene, left, y, fmt(STR.v2.itemSynergy, { list: mates.join(', ') }), FS.body, light ? '#2a6a3a' : '#8ae0a0', [0, 0]).setWordWrapWidth(WIN_W - 32).setAlign('left');
      layer.add(mt);
      y = mt.y + mt.height + 6;
    }
  }
  if (spell.slotHint) {
    const ht = txt(scene, left, y, `${STR.v2.itemSlotHint} ${spell.slotHint}`, FS.body, ui.textDim, [0, 0]).setWordWrapWidth(WIN_W - 32).setAlign('left');
    layer.add(ht);
    y = ht.y + ht.height + 6;
  }
  layer.add(txt(scene, cx, Math.min(Math.max(y + 6, top + 140), top + WIN_H - 52), STR.itemOrder, FS.body, ui.textDim));

  // Кнопки
  const by = top + WIN_H - 26;
  const sellLabel = canSell(opts.mode) ? fmt(STR.itemSell, { g: game.sellPrice(spell) }) : STR.itemSellShopOnly;
  const sell = button(scene, cx - 112, by, 158, 28, sellLabel, () => {
    close();
    opts.onSell?.();
  });
  if (!canSell(opts.mode) || !opts.onSell) sell.setEnabled(false);
  const move = button(scene, cx + 46, by, 108, 28, STR.itemMove, () => {
    close();
    opts.onMove?.();
  });
  if (game.spells.length < 2 || !opts.onMove) move.setEnabled(false);
  const closeBtn = button(scene, cx + 148, by, 80, 28, STR.itemClose, close);
  layer.add([sell, move, closeBtn]);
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
  /** Можно ли сейчас трогать слоты (в бою — не во время подсчёта). */
  canInteract?: () => boolean;
  /** Порядок или состав заклинаний изменился (перестановка/продажа). */
  onChanged?: () => void;
}

/**
 * Ряд слотов заклинаний с номерами. Касание заклинания → окно предмета; «Переместить» →
 * режим перестановки: подсвечиваются другие слоты, касание слота меняет заклинания местами,
 * касание в стороне — отмена.
 */
export class SpellRow {
  readonly container: Phaser.GameObjects.Container;
  slots: SpellView[] = [];
  private moveLayer?: Phaser.GameObjects.Container;
  private readonly gap: number;
  private readonly depth: number;

  constructor(private readonly scene: Phaser.Scene, private readonly opts: SpellRowOpts) {
    this.gap = opts.gap ?? SLOT + 6;
    this.depth = opts.depth ?? 50;
    this.container = scene.add.container(0, 0).setDepth(this.depth);
    this.render();
  }

  slotX(i: number): number {
    return this.opts.x + (i - (RULES.maxSpellSlots - 1) / 2) * this.gap;
  }

  render(): void {
    this.container.removeAll(true);
    this.slots = [];
    // стрелки порядка между слотами (слева направо)
    for (let i = 0; i < RULES.maxSpellSlots - 1; i++) {
      const ax = Math.round((this.slotX(i) + this.slotX(i + 1)) / 2);
      this.container.add(this.scene.add.triangle(ax, this.opts.y, 0, 0, 0, 6, 3, 3, 0xd8a830).setAlpha(0.8));
    }
    for (let i = 0; i < RULES.maxSpellSlots; i++) {
      const s = game.spells[i] ?? null;
      const v = spellView(this.scene, this.slotX(i), this.opts.y, s, i);
      if (s) {
        v.setInteractive({ useHandCursor: true });
        let armed = false;
        v.on('pointerdown', () => (armed = true));
        v.on('pointerout', () => (armed = false));
        v.on('pointerup', () => {
          if (!armed) return;
          armed = false;
          this.open(i);
        });
      }
      this.slots.push(v);
      this.container.add(v);
    }
    fixToScreen(this.container);
  }

  private allowed(): boolean {
    return !this.moveLayer && (this.opts.canInteract?.() ?? true);
  }

  private open(i: number): void {
    if (!this.allowed()) return;
    Sound.click();
    openItemWindow(this.scene, i, {
      mode: this.opts.mode,
      onSell: canSell(this.opts.mode) ? () => this.sell(i) : undefined,
      onMove: () => this.startMove(i),
    });
  }

  private sell(i: number): void {
    const s = game.spells[i];
    if (!s) return;
    game.gold += game.sellPrice(s);
    game.spells.splice(i, 1);
    Sound.coin();
    this.render();
    this.opts.onChanged?.();
  }

  /** Режим перестановки: ряд поднимается над затемнением, другие слоты пульсируют рамкой. */
  private startMove(from: number): void {
    const scene = this.scene;
    const layer = scene.add.container(0, 0).setDepth(DEPTH - 2);
    this.moveLayer = layer;
    this.container.setDepth(DEPTH - 1);
    const stop = () => {
      layer.destroy();
      this.moveLayer = undefined;
      this.container.setDepth(this.depth);
    };
    modalBlocker(scene, layer, 0.55, () => {
      Sound.click();
      stop();
    });
    const y = this.opts.y;
    const below = y < H / 2;
    const hy = below ? y + SLOT / 2 + 14 : y - SLOT / 2 - 34;
    layer.add(scene.add.rectangle(this.opts.x, hy + 6, 400, 30, 0x0a0610, 0.85).setStrokeStyle(1, 0x5a4030));
    layer.add(txt(scene, this.opts.x, hy, STR.movePick, FS.body, '#fff4d0').setStroke('#000000', 2));
    layer.add(txt(scene, this.opts.x, hy + 12, STR.moveCancel, FS.body, '#c8b8a8').setStroke('#000000', 2));
    const marks = scene.add.container(0, 0).setDepth(DEPTH);
    layer.once(Phaser.GameObjects.Events.DESTROY, () => marks.destroy());
    const maxTarget = Math.min(RULES.maxSpellSlots - 1, game.spells.length); // пустые — только первый свободный
    for (let i = 0; i <= maxTarget; i++) {
      const x = this.slotX(i);
      if (i === from) {
        marks.add(scene.add.rectangle(x, y, SLOT + 6, SLOT + 6).setStrokeStyle(2, 0xfff4d0));
        continue;
      }
      const frame = scene.add.rectangle(x, y, SLOT + 4, SLOT + 4, 0xffe070, 0.12).setStrokeStyle(2, 0xffe070);
      scene.tweens.add({ targets: frame, alpha: 0.4, duration: 380, yoyo: true, repeat: -1 });
      const hit = scene.add.rectangle(x, y, SLOT + 6, SLOT + 6, 0x000000, 0.001).setInteractive({ useHandCursor: true });
      let armed = false;
      hit.on('pointerdown', () => (armed = true));
      hit.on('pointerup', () => {
        if (!armed) return;
        stop();
        if (game.moveSpell(from, i)) {
          Sound.cast(Math.min(i, from));
          this.render();
          this.opts.onChanged?.();
        }
      });
      marks.add([frame, hit]);
    }
    fixToScreen(layer);
    fixToScreen(marks);
  }
}
