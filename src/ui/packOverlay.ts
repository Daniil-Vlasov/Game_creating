import Phaser from 'phaser';
import { askVow } from './vow';
import { Sound } from '../audio/SoundEngine';
import { MASTERY, RARITIES, SPELLS, STR, elementById, nativePhase, packById } from '../core/data';
import { masteryCardInfo, trackTitle, type MasteryCardInfo } from '../core/economy';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { growArrow } from './growArrow';
import { noteSeen } from '../core/save';
import type { ElementId, PackCard, PackOffer, Phase, Rarity } from '../core/types';
import { SparkFx } from './sparkFx';
import { addRarityGlow, playPackOpen } from '../visual/packFx';
import { recipeOf } from './reactionsOverlay';
import { cardView, decorateCard, spellView } from './views';
import { FS, H, W, button, floatText, panel, rarityChip, txt } from './widgets';
import { openBag, type BagHandle } from './bagOverlay';
import { fixToScreen } from './itemWindow';
import { openDeck } from './deckOverlay';
import { VIEW_MAX, fullRect, pinCorner } from './viewport';
import { shade, uiPalette } from '../visual/palette';
import { runeCost } from '../core/scoring';
import { ELEMENT_ICON } from '../visual/textures';
import { PACK_KINDS, type PackKind } from '../visual/packArt';
import { playMasteryScroll, registerCampArt } from '../visual/campArt';
import { ruleText, splitRule, termLines } from './spellText';

const DEPTH = 500;
const E = STR.economy;

/** Иконка пака (icon-pack-*), пока её нет — заглушка icon-unknown. */
export function packIconKey(scene: Phaser.Scene, icon: string): string {
  if (scene.textures.exists(`${icon}-0`)) return `${icon}-0`; // арт v0.7: pack-<kind>-0 (закрытый)
  return scene.textures.exists(`icon-${icon}`) ? `icon-${icon}` : 'icon-unknown';
}

/** Вид арта пака по иконке из economy.json (pack-spell → spell). */
export function packKindOf(icon: string): PackKind {
  const k = icon.replace(/^pack-/, '');
  return (PACK_KINDS as string[]).includes(k) ? (k as PackKind) : 'spell';
}

/** Награда спрятана глазом: продавать, удалять, улучшать и менять местами можно, купить другой пак, обновить витрину и уйти - нет. Говорит об этом игроку. */
export function peeking(scene: Phaser.Scene): boolean {
  if (!scene.data.get('peek')) return false;
  const t = txt(scene, 0, 0, E.packLookBusy, FS.body, '#ffe0a0');
  const note = scene.add.container(W / 2, 250, [scene.add.rectangle(0, 0, Math.max(440, t.width + 22), 28, 0x120a0e, 1).setStrokeStyle(2, 0xff7a3a), t]).setDepth(936);
  scene.tweens.add({ targets: note, alpha: 0, delay: 1300, duration: 300, onComplete: () => note.destroy() });
  return true;
}

/** Пока смотрят сквозь пак, в верхней полосе стоят «Мои руны» и «Сумка» (там же, где на тропе). Возвращает уборку. */
function lookButtons(scene: Phaser.Scene): () => void {
  let win: BagHandle | undefined;
  const make = (dx: number, key: string, open: () => BagHandle) => {
    const icon = scene.add.image(W - dx, 12, key).setScale(2).setDepth(902).setScrollFactor(0);
    const hit = tapZone(scene, W - dx, 12, 28, 24, () => { Sound.click(); win?.close(); win = open(); }).setDepth(901).setScrollFactor(0);
    return { icon, hit };
  };
  const changed = (): void => { scene.events.emit('spells-changed'); };
  const bag = make(48, 'icon-bag', () => openBag(scene, { onGold: changed, onClose: changed })), deck = make(77, 'icon-deck', () => openDeck(scene));
  pinCorner(scene, bag.icon, 'right', 48, 'top', null, { l: -9, r: 43, t: -9, b: 9 }, 'x', [{ obj: bag.hit, dx: 48 }, { obj: deck.icon, dx: 77 }, { obj: deck.hit, dx: 77 }]);
  return () => { win?.close(); [bag, deck].forEach((b) => { b.icon.destroy(); b.hit.destroy(); }); };
}

/** Лавка, слоты заняты: просьба продать артефакт, после продажи - «готово». Возвращает уборку. */
function sellHint(scene: Phaser.Scene, name: string): () => void {
  const t = txt(scene, 0, 0, '', FS.body, '#ffe9b8');
  const bg = scene.add.rectangle(0, 0, 10, 28, 0x120a0e, 0.96).setStrokeStyle(2, 0xffc860);
  const c = scene.add.container(W / 2, 250, [bg, t]).setDepth(935);
  const n = game.spells.length;
  const set = (s: string, line: number): void => { t.setText(s).setWordWrapWidth(560); bg.setSize(t.width + 26, t.height + 10).setStrokeStyle(2, line).setOrigin(0.5); };
  set(fmt(E.packSellAsk, { name }), 0xffc860);
  let done = false;
  const watch = scene.time.addEvent({ delay: 120, loop: true, callback: () => { if (!done && game.spells.length < n) { done = true; set(fmt(E.packSellDone, { name }), 0x7ad070); } } });
  scene.data.set('sellAsk', true);
  return () => { watch.remove(); c.destroy(); scene.data?.set('sellAsk', false); };
}

/** Тач-зона: срабатывает на pointerup внутри после pointerdown внутри. */
function tapZone(scene: Phaser.Scene, x: number, y: number, w: number, h: number, onTap: () => void): Phaser.GameObjects.Zone {
  const z = scene.add.zone(x, y, w, h).setInteractive({ useHandCursor: true });
  let pressed = false;
  z.on('pointerdown', () => { pressed = true; });
  z.on('pointerout', () => { pressed = false; });
  z.on('pointerup', () => {
    if (!pressed) return;
    pressed = false;
    onTap();
  });
  return z;
}

/**
 * Открытый бустер-пак (economy-v0.6.md, 4.4): N карт в ряд, касание выделяет, «Взять» / «Не брать ничего»
 * (второе касание — подтверждение). Артефакт при полных слотах: пак прячется, как по глазу, игрок продает лишнее сам.
 * onDone вызывается после закрытия (взято или пропущено).
 */
export function openPackOverlay(scene: Phaser.Scene, offer: PackOffer, onDone: () => void): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  noteSeen(offer.cards.flatMap((c) => (c.kind === 'spell' ? [c.spell.id] : [])));
  const root = scene.add.container(0, 0).setDepth(DEPTH);
  // затемнение до краёв экрана (Р-9): касание за краем 640 не доходит до кнопок сцены под окном
  const blocker = fullRect(scene, 0x000000, 0.7).setInteractive();
  root.add([blocker, panel(scene, W / 2, H / 2 + 6, 620, 360)]);
  root.add(txt(scene, W / 2, 44, offer.found ? E.foundTitle : offer.nest ? SPELLS.find((s) => s.id === 'hatNest')!.name : game.packName(offer.pack), FS.title, ui.text));
  const hint = txt(scene, W / 2, 61, STR.tapToSpeedUp, FS.body, ui.textDim);
  root.add(hint);
  const fx = new SparkFx(scene, DEPTH + 5);

  const n = offer.cards.length;
  const cw = n >= 4 ? 140 : 190;
  const ch = 228;
  const cy = 190;
  let selected = -1;
  let revealed = false;
  const frames: Phaser.GameObjects.Rectangle[] = [];
  const kind = packKindOf(offer.pack.icon);
  const px = W / 2;
  // тёмная «бархатная» подложка: свечение редкости читается и на светлом пергаменте
  root.add(scene.add.rectangle(W / 2, cy, Math.min(608, n * (cw + 8) + 20), ch + 10, 0x120a14, 0.94).setStrokeStyle(2, ui.panelBorder));

  // ---- ускорение: 1-е касание ×2,5, 2-е — до выбора почти мгновенно ----
  let taps = 0;
  const setSpeed = (v: number) => { scene.tweens.timeScale = v; scene.time.timeScale = v; fx.setTimeScale(v); };
  blocker.on('pointerup', () => {
    if (revealed) return;
    taps++;
    setSpeed(taps === 1 ? 2.5 : 12);
  });

  // ---- карты: рубашка со свечением редкости → лицо ----
  const cards = offer.cards.map((c, i) => {
    const x = W / 2 + (i - (n - 1) / 2) * (cw + 8);
    const rar = cardRarity(c);
    const glow = addRarityGlow(scene, x, cy, cw, ch, rar, 2).setVisible(false);
    const back = scene.add.container(px, cy).setAlpha(0).setVisible(false);
    const rc = Phaser.Display.Color.HexStringToColor(RARITIES[rar].color).color;
    back.add([
      scene.add.rectangle(0, 0, cw, ch, 0x140c18).setStrokeStyle(3, rc),
      scene.add.rectangle(0, 0, cw - 14, ch - 14, 0x1e1424).setStrokeStyle(1, 0x5a4060),
      scene.add.image(0, 0, 'card-back').setScale(2),
    ]);
    const face = scene.add.container(x, cy).setVisible(false);
    const frame = scene.add.rectangle(0, 0, cw, ch, ui.panel, 1).setStrokeStyle(2, rc);
    frames.push(frame);
    face.add([frame, ...cardContent(scene, c, 0, 0, cw)]);
    root.add([glow, back, face]);
    return { c, x, rar, rc, glow, back, face };
  });

  const inShop = scene.scene.key === 'Shop';
  /** Слоты заняты вне лавки: игрок показывает, какой артефакт уступит место; тот уходит в запасной слот. */
  const openSwap = (): void => {
    const c = offer.cards[selected];
    if (c.kind !== 'spell') return;
    let taken = false;
    const show = (on: boolean): void => { root.setVisible(on); eye.setVisible(on); eyeZone.setVisible(on); };
    show(false);
    const bag = openBag(scene, {
      swap: { name: c.spell.name, onPick: (i) => {
        if (!game.takeFromPack(offer, selected, i, true)) return;
        taken = true;
        noteSeen([c.spell.id]);
        bag.close();
        announce(scene, c);
        close();
      } },
      onClose: () => { if (!taken) show(true); },
    });
  };
  const takeBtn = button(scene, 170, 331, 160, 30, E.packTake, () => {
    if (selected < 0) return;
    if (game.needsReplace(offer, selected)) return inShop ? setPeek(true) : openSwap();
    const picked = offer.cards[selected];
    if (!game.takeFromPack(offer, selected)) return;
    if (picked.kind === 'mastery') return playScroll(picked);
    announce(scene, picked);
    close();
  }, ui.good).setEnabled(false).setVisible(false);
  let skipArmed = false;
  const skipBtn = button(scene, 430, 331, 264, 30, offer.found ? E.foundSkip : E.packSkip, () => {
    if (!skipArmed) {
      skipArmed = true;
      skipBtn.setLabel(offer.found ? E.foundSkipSure : E.packSkipSure);
      return;
    }
    close();
  }).setVisible(false);
  // глаз: пак целиком исчезает, глаз с подписью остается; сцена живет как обычно - продажа, руны, порядок (peeking)
  const eye = scene.add.container(W / 2 - 46, 331, [
    scene.add.rectangle(0, 0, 40, 30, 0x0a0610, 0.55).setStrokeStyle(1, 0xe8d8b0, 0.7),
    scene.add.image(0, 0, 'icon-eye').setScale(2.5),
  ]).setAlpha(0.65).setVisible(false).setDepth(DEPTH + 6);
  const backText = txt(scene, 27, 0, E.packBack, FS.body, '#ffe9b8', [0, 0.5]);
  const plate = scene.add.rectangle(-22, 0, backText.width + 58, 32, 0x2a1810, 0.96).setStrokeStyle(2, 0xffc860).setOrigin(0, 0.5);
  eye.addAt([plate, backText], 0);
  const glint = scene.tweens.add({ targets: plate, strokeAlpha: { from: 1, to: 0.25 }, duration: 620, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', paused: true });
  let unlook: (() => void) | undefined;
  const setPeek = (hide: boolean): void => {
    root.setVisible(!hide);
    scene.data.set('peek', hide);
    scene.events.emit('spells-changed'); // лавка гасит то, что сейчас нельзя
    unlook?.();
    unlook = undefined;
    if (hide) {
      const c = offer.cards[selected], full = inShop && selected >= 0 && c.kind === 'spell' && game.needsReplace(offer, selected);
      const look = lookButtons(scene);
      const ask = full ? sellHint(scene, c.spell.name) : undefined;
      unlook = () => { look(); ask?.(); };
    }
    [plate, backText].forEach((o) => o.setVisible(hide));
    // спрятанный пак: кнопка уходит вправо, чтобы не закрывать слоты в лавке и карты за столом
    const aside = ({ Shop: 294, Poker: 340 } as Record<string, number>)[scene.scene.key];
    if (hide && aside) eye.setPosition(510, aside); else eye.setPosition(W / 2 - 46, 331);
    eyeZone.setY(eye.y);
    eye.setAlpha(hide ? 1 : 0.65);
    if (hide) glint.resume(); else glint.pause();
    eyeZone.setSize(hide ? plate.width : 46, 34).setX(hide ? eye.x - 22 + plate.width / 2 : eye.x);
    (eyeZone.input!.hitArea as Phaser.Geom.Rectangle).setSize(eyeZone.width, 34);
  };
  const eyeZone = tapZone(scene, W / 2 - 46, 331, 46, 34, () => {
    Sound.click();
    setPeek(root.visible);
  });
  eyeZone.setVisible(false).setDepth(DEPTH + 6);
  [plate, backText].forEach((o) => o.setVisible(false));
  root.add([takeBtn, skipBtn]);
  root.once(Phaser.GameObjects.Events.DESTROY, () => { unlook?.(); eye.destroy(); eyeZone.destroy(); scene.data?.set('peek', false); });

  const zones: Phaser.GameObjects.Zone[] = [];
  /** Прокачка мастерства из пака: карты уходят, над окном разворачивается свиток (как у костра), касание — ×3. */
  const playScroll = (c: Extract<PackCard, { kind: 'mastery' }>) => {
    takeBtn.setVisible(false);
    skipBtn.setVisible(false);
    showTell(-1);
    eye.setVisible(false);
    eyeZone.destroy();
    zones.forEach((z) => z.destroy());
    cards.forEach((k) => { k.face.setVisible(false); k.glow.setVisible(false); k.back.setVisible(false); });
    hint.setText(STR.tapToSpeedUp);
    registerCampArt(scene);
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      close();
      announce(scene, c, true);
    };
    let done = false;
    const tap = scene.add.zone(VIEW_MAX.left, VIEW_MAX.top, VIEW_MAX.right - VIEW_MAX.left, VIEW_MAX.bottom - VIEW_MAX.top).setOrigin(0).setInteractive();
    tap.on('pointerup', () => (done ? end() : setSpeed(3)));
    root.add(tap);
    Sound.masteryScroll();
    const sc = playMasteryScroll(scene, {
      flare: () => fx.burst(W / 2, cy + 40, 0xffb040, 10, 60),
      sparks: (x, y, k = 6, spread = 24) => fx.burst(x, y, 0xffc860, k, spread),
    }, W / 2, cy, {
      title: trackTitle(c.track), from: c.from, to: c.to, max: MASTERY.maxLevel,
      levelText: fmt(E.masteryLevelUp, { a: c.from, b: c.to }),
      makeText: (x, y, str, size, color) => txt(scene, x, y, str, size, color),
      onLevel: (l) => Sound.masteryLevelUp(l),
      onDone: () => { done = true; scene.time.delayedCall(900, end); },
    }, DEPTH + 2);
    root.add(sc);
  };

  const close = () => {
    setSpeed(1);
    fx.emitter.destroy();
    root.destroy();
    void askVow(scene).then(onDone);
  };

  // под кнопками: что значат слова игры на выбранной карте
  const tell = txt(scene, W / 2, 351, '', FS.body, ui.textDim, [0.5, 0]).setAlign('center');
  root.add(tell);
  const showTell = (i: number): void => {
    const c = offer.cards[i];
    tell.setText(c?.kind === 'spell' ? termLines(c.spell).join('\n') : '');
  };
  const finish = () => {
    revealed = true;
    setSpeed(1);
    hint.setText(offer.found ? E.foundHint : fmt(E.packPick, { m: offer.pack.pick, n }));
    takeBtn.setVisible(true);
    skipBtn.setVisible(true);
    eye.setVisible(true);
    eyeZone.setVisible(true);
    cards.forEach((k, i) => {
      const z = tapZone(scene, k.x, cy, cw, ch, () => {
        selected = i;
        frames.forEach((f, j) => f.setStrokeStyle(j === i ? 3 : 2, j === i ? 0xffd860 : cards[j].rc).setFillStyle(j === i ? shade(ui.panel, -0.12) : ui.panel, 1));
        takeBtn.setEnabled(true);
        Sound.click();
        showTell(i);
      });
      zones.push(z);
      root.add(z);
    });
    if (n === 1) ['pointerdown', 'pointerup'].forEach((e) => zones[0].emit(e));
    // событие на тропе: камера уехала, окно стоит на экране
    [root, eye, eyeZone, fx.emitter].forEach(fixToScreen);
  };

  // ---- переворот одной карты ----
  // арт v2: без твинов scale — рубашка вспыхивает белым (2 кадра), лицо появляется на 4 px выше и садится на место
  const flip = (i: number) => {
    const k = cards[i];
    const img = k.back.list[2] as Phaser.GameObjects.Image;
    img.setTintFill(0xffffff);
    scene.time.delayedCall(90, () => {
      {
        k.back.setVisible(false);
        k.face.setVisible(true).setY(cy - 4);
        scene.time.delayedCall(80, () => k.face.setY(cy));
        Sound.cardFlip(i);
        Sound.packRarity(k.rar);
        if (k.rar === 'epic') {
          fx.burst(k.x, cy - 40, 0xb060ff, 18, 70);
          flash(scene, root, k.x, cy, cw, ch, 0xb060ff);
        } else if (k.rar === 'legendary') {
          fx.burst(k.x, cy - 40, 0xffd860, 22, 80);
          fx.burst(k.x, cy + 30, 0xfff0a0, 10, 50);
          flash(scene, root, k.x, cy, cw, ch, 0xffd860);
        } else if (k.rar === 'cursed') {
          fx.smoke(k.x, cy + 60, [0x8a1020, 0x1a0408], 10);
          fx.smoke(k.x, cy - 20, [0x5a0a14, 0x0a0204], 8);
        } else if (k.rar === 'rare') fx.burst(k.x, cy - 40, k.rc, 8, 50);
      }
    });
  };

  // ---- таймлайн: пак дрожит → печать трескается → вспышка → карты выезжают → переворот по одной ----
  if (offer.found) {
    cards.forEach((k, i) => { k.back.setVisible(true).setAlpha(1).setX(k.x); k.glow.setVisible(true); flip(i); });
    scene.time.delayedCall(320, finish);
    fixToScreen(root);
    return root;
  }
  Sound.packOpen();
  playPackOpen(scene, px, cy - 10, kind, 2, () => {
    cards.forEach((k, i) => {
      k.back.setVisible(true);
      scene.tweens.add({
        targets: k.back, x: k.x, alpha: 1, delay: i * 50, duration: 260, ease: 'Cubic.easeOut',
        onComplete: () => k.glow.setVisible(true).setAlpha(0),
      });
    });
    const outEnd = (n - 1) * 50 + 260;
    // свечение рубашек проступает до переворота; редкие+ видно заранее
    scene.time.delayedCall(outEnd, () => cards.forEach((k) => scene.tweens.add({ targets: k.glow, alpha: 1, duration: 160 })));
    const gap = 210;
    cards.forEach((_, i) => scene.time.delayedCall(outEnd + 220 + i * gap, () => flip(i)));
    scene.time.delayedCall(outEnd + 220 + (n - 1) * gap + 320, finish);
  }).setDepth(DEPTH + 4);
  return root;
}

/** Редкость карты пака для свечения рубашки. */
function cardRarity(c: PackCard): Rarity {
  if (c.kind === 'spell') return c.spell.rarity;
  if (c.kind === 'rune') return c.card.rarity ?? 'common';
  return 'uncommon';
}

/** Короткая заливка карты цветом редкости (эпик/легендарка). */
function flash(scene: Phaser.Scene, root: Phaser.GameObjects.Container, x: number, y: number, w: number, h: number, color: number): void {
  const r = scene.add.rectangle(x, y, w, h, color, 0.8).setBlendMode(Phaser.BlendModes.ADD);
  root.add(r);
  scene.tweens.add({ targets: r, alpha: 0, duration: 280, ease: 'Stepped', easeParams: [3], onComplete: () => r.destroy() });
}

/** Содержимое карты пака: заклинание / мастерство / руна. */
function cardContent(scene: Phaser.Scene, c: PackCard, x: number, cy: number, cw: number): Phaser.GameObjects.GameObject[] {
  const ui = uiPalette(game.darkness);
  const top = cy - 114;
  const wrap = cw - 12;
  const out: Phaser.GameObjects.GameObject[] = [];
  if (c.kind === 'spell') {
    const s = c.spell;
    out.push(
      rarityChip(scene, x, top + 12, s.rarity),
      spellView(scene, x, top + 62, s).setScale(2),
      txt(scene, x, top + 115, s.name, FS.body, ui.text).setWordWrapWidth(wrap),
    );
    const { effect, curse } = splitRule(s.full), light = ui.style === 'light';
    const rule = ruleText(scene, x, top + 129, effect, { w: wrap, ink: ui.text, accent: light ? '#8a3c08' : '#ffc860', center: true });
    out.push(...rule.items);
    if (curse) out.push(txt(scene, x, rule.bottom + 4, `${STR.itemCurse} ${curse}`, FS.body, light ? '#7a1020' : RARITIES.cursed.ink, [0.5, 0]).setWordWrapWidth(wrap));
  } else if (c.kind === 'mastery') {
    out.push(...masteryCard(scene, c, x, cy, cw));
  } else {
    const card = c.card;
    const v = cardView(scene, x, top + 62, card);
    decorateCard(v, { cost: runeCost(card), power: card.power, cursed: false });
    out.push(v);
    if (card.rarity) {
      out.push(rarityChip(scene, x, top + 118, card.rarity, RARITIES[card.rarity].nameRune));
      const v = packById('rune').rarityPower?.[card.rarity] ?? 0;
      if (v > 0) out.push(txt(scene, x, top + 136, fmt(E.runeRarityNote, { rarity: RARITIES[card.rarity].nameRune, v }), FS.body, ui.text, [0.5, 0]).setWordWrapWidth(wrap));
    }
  }
  return out;
}

// ---------------------------------------------------------------- карточка мастерства К1 (гейт А, v0.9.1 UI-2)
// Реакция: лента с именем → рецепт значками стихий на каменной плите → эффект обеих фаз «было → стало» → уровни.
// Родство: латунная лента с вырезами → стихия → чужая фаза → крупно «было → стало».

/** Лента реакции — тёмный базальт; родства — латунь (не путается с фазами и стихиями). */
const REACTION_RIBBON = 0x3a2c4a;
const AFFINITY_RIBBON = 0x7a5414;
const elIcon = (el: string) => `icon-${ELEMENT_ICON[el]}`;
/** Чужая фаза стихии (родство поднимает долю Силы в ней). */
const foreignPhase = (el: ElementId): Phase => (nativePhase(el) === 'atk' ? 'def' : 'atk');

/** Каменное гнездо под значок (шаг пикселя s). */
function socket(scene: Phaser.Scene, out: Phaser.GameObjects.GameObject[], x: number, y: number, s: number, rim = 0x8a7a6a): void {
  const n = 14 * s;
  out.push(scene.add.rectangle(x, y, n, n, 0x140c12), scene.add.rectangle(x, y, n - 2 * s, n - 2 * s, rim), scene.add.rectangle(x, y, n - 4 * s, n - 4 * s, 0x241a20));
}

/** Ряд значков в гнёздах: до 3 — с «+» между ними, 4 — плотнее и мельче (влезает в плиту). */
function iconRow(scene: Phaser.Scene, out: Phaser.GameObjects.GameObject[], keys: string[], cx: number, y: number, maxW: number): void {
  let s = 3;
  const width = (s: number) => { const plus = keys.length <= 3; return keys.length * 14 * s + (keys.length - 1) * (plus ? 6 * s : 2 * s); };
  while (s > 1 && width(s) > maxW) s--;
  const n = 14 * s, plus = keys.length <= 3, gap = plus ? 6 * s : 2 * s, w = width(s);
  keys.forEach((k, i) => {
    const x = cx - w / 2 + n / 2 + i * (n + gap);
    socket(scene, out, x, y, s);
    out.push(scene.add.image(x, y, k).setScale(s));
    if (plus && i > 0) out.push(txt(scene, x - n / 2 - gap / 2, y, '+', FS.title, '#f2dfb8'));
  });
}

function masteryCard(scene: Phaser.Scene, c: Extract<PackCard, { kind: 'mastery' }>, x: number, cy: number, cw: number): Phaser.GameObjects.GameObject[] {
  const ui = uiPalette(game.darkness);
  const light = ui.style === 'light';
  const good = light ? '#1f6a1a' : '#9ae07a';
  const info: MasteryCardInfo = masteryCardInfo(c.track, c.from, c.to);
  const out: Phaser.GameObjects.GameObject[] = [];
  const top = cy - 114;
  const inner = cw - 16;
  const art = cw >= 180 ? 3 : 2;
  const levels = fmt(E.masteryLevelUp, { a: c.from, b: c.to });
  const ribbon = (color: number, icon: string, label: string, notched: boolean) => {
    const ry = top + 26;
    out.push(scene.add.rectangle(x, ry, cw - 12, 40, color).setStrokeStyle(2, 0x140c12));
    if (notched) for (const sx of [-1, 1]) out.push(scene.add.triangle(x + sx * (cw / 2 - 6), ry, 0, -20, sx * -10, 0, 0, 20, ui.panel).setOrigin(0, 0));
    out.push(scene.add.image(x - cw / 2 + 12 + 7 * art, ry, icon).setScale(art));
    const t = txt(scene, x + 7 * art, ry, label, FS.title, '#fff6dc').setStroke('#140c12', 2);
    t.setScale(Math.min(1, (cw - 34 - 14 * art) / t.width));
    out.push(t);
  };

  if (info.reaction) {
    const r = info.reaction;
    ribbon(REACTION_RIBBON, `icon-${r.icon}`, r.name, false);
    // ---- плита с рецептом
    const py = top + 78;
    out.push(scene.add.rectangle(x, py, inner, 56, 0x2a2228).setStrokeStyle(2, 0x140c12));
    const note = r.kind === 'pair' ? '' : E.masteryRecipe[r.kind === 'pure' ? 'pure' : 'all'];
    iconRow(scene, out, recipeOf(r).map(elIcon), x, note ? py - 9 : py, inner - 12);
    if (note) out.push(txt(scene, x, py + 18, note, FS.body, '#f2dfb8'));
    // ---- эффект обеих фаз «было → стало» словами
    let y = top + 112;
    for (const ph of ['atk', 'def'] as Phase[]) {
      const icon = scene.add.image(x - inner / 2 + 8, y + 9, ph === 'atk' ? 'icon-intent-attack' : 'icon-intent-block').setScale(1.5);
      const t = txt(scene, x - inner / 2 + 20, y, info[ph] ?? '', FS.body, ui.text, [0, 0]).setWordWrapWidth(inner - 20).setAlign('left').setLineSpacing(-2);
      out.push(icon, t);
      y += Math.max(20, Math.ceil(t.height)) + 5;
    }
    const [wp, wm] = info.was ?? [0, 0];
    const [sp, sm] = info.stat ?? [0, 0];
    out.push(txt(scene, x, top + 205, fmt(E.masteryBase, { a: wp * wm, b: sp * sm }), FS.body, good));
    out.push(txt(scene, x, top + 219, levels, FS.body, ui.textDim));
    return out;
  }

  // ---- родство
  if (!info.element) return out;
  const el = info.element;
  const ph = foreignPhase(el);
  const where = E.affinityWhere[ph];
  ribbon(AFFINITY_RIBBON, elIcon(el), E.masteryRibbonAffinity, true);
  const py = top + 92;
  const d = 14 * art;
  out.push(scene.add.rectangle(x, py, inner, 80, 0x2a2228).setStrokeStyle(2, 0x140c12));
  socket(scene, out, x - d, py - 10, art, 0x9ab8e0);
  out.push(scene.add.image(x - d, py - 10, elIcon(el)).setScale(art));
  out.push(growArrow(scene, x, py - 10));
  socket(scene, out, x + d, py - 10, art, ph === 'atk' ? 0xc06a50 : 0x6a8ad0);
  out.push(scene.add.image(x + d, py - 10, ph === 'atk' ? 'icon-intent-attack' : 'icon-intent-block').setScale(art));
  out.push(txt(scene, x, py + 26, fmt(E.affinityRecipe, { el: elementById(el).name, where }), FS.body, '#f2dfb8').setWordWrapWidth(inner - 8));
  out.push(txt(scene, x, top + 148, fmt(E.affinityNum, { el: (E.elementGen as Record<string, string>)[el] ?? '', where }), FS.body, ui.textDim).setWordWrapWidth(cw - 10));
  // ключевое число: «было → стало»
  const ny = top + 174;
  const fromT = txt(scene, 0, ny, `${Math.round(info.ratioFrom * 100)} %`, FS.title, ui.textDim);
  const arrow = growArrow(scene, 0, ny);
  const toT = txt(scene, 0, ny, `${Math.round(info.ratioTo * 100)} %`, FS.big, good);
  const gap = 6;
  const w = fromT.width + arrow.width + toT.width + gap * 2;
  fromT.setX(x - w / 2 + fromT.width / 2);
  arrow.setX(x - w / 2 + fromT.width + gap + arrow.width / 2);
  toT.setX(x + w / 2 - toT.width / 2);
  out.push(fromT, arrow, toT);
  const nameT = txt(scene, x, top + 199, fmt(E.masteryLevels, { name: trackTitle(c.track), a: c.from, b: c.to }), FS.body, ui.textDim);
  if (nameT.width > cw - 10) nameT.setWordWrapWidth(cw - 10);
  out.push(nameT);
  return out;
}

/**
 * Одной строкой — для события, где мастерство растёт сразу (v0.9.2): у реакции — рецепт и эффект обеих фаз, у родства — доли Силы.
 * Числа — из masteryCardInfo, как на карточке пака. Центр строки — (x, y).
 */
export function masteryStrip(scene: Phaser.Scene, track: string, a: number, b: number, x: number, y: number): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  const info = masteryCardInfo(track, a, b);
  const root = scene.add.container(x, y);
  if (info.reaction) {
    // реакция: рецепт слева, справа две строки «было → стало» словами; у Чистой и Бури процент не растёт — строка основы
    const fixed = info.reaction.atk.value[a - 1] === info.reaction.atk.value[b - 1];
    const base = fmt(E.masteryBase, { a: (info.was ?? [0, 0]).reduce((x, y) => x * y), b: (info.stat ?? [0, 0]).reduce((x, y) => x * y) });
    const icons = recipeOf(info.reaction).map((k) => scene.add.image(0, 0, elIcon(k)).setScale(2));
    // основа у обеих фаз одна: строка тоже одна, с двумя значками
    const lines = ((fixed ? ['atk'] : ['atk', 'def']) as Phase[]).map((ph, i) => [
      scene.add.image(0, i * 18 - 9, ph === 'atk' ? 'icon-intent-attack' : 'icon-intent-block').setScale(1.5),
      txt(scene, 0, i * 18 - 9, fixed ? base : info[ph] ?? '', FS.body, ui.text, [0, 0.5]),
    ] as const);
    const iw = icons.length * 25 + 8;
    let ix = -(iw + 20 + Math.max(...lines.map(([, t]) => t.width))) / 2;
    for (const im of icons) { im.setX(Math.round(ix + 11)); ix += 25; }
    ix += 8;
    if (fixed) { root.add(scene.add.image(Math.round(ix + 8), 9, 'icon-intent-block').setScale(1.5)); }
    for (const [im, t] of lines) { im.setX(Math.round(ix + 8)); t.setX(Math.round(ix + 20)); if (fixed) t.setY(0); }
    root.add([...icons, ...lines.flat()]);
    return root;
  }
  if (!info.element) return root;
  const icons = [foreignPhase(info.element) === 'atk' ? 'icon-intent-attack' : 'icon-intent-block', elIcon(info.element)];
  const pct = (v: number) => `${Math.round(v * 100)} %`;
  const [from, to] = [pct(info.ratioFrom), pct(info.ratioTo)];
  const parts: { o: Phaser.GameObjects.Image | Phaser.GameObjects.Text; gap: number }[] = [
    ...icons.map((k, i) => ({ o: scene.add.image(0, 0, k).setScale(2), gap: i === icons.length - 1 ? 12 : 3 })),
    { o: txt(scene, 0, 0, from, FS.title, ui.textDim), gap: 6 },
    { o: growArrow(scene, 0, 0), gap: 6 },
    { o: txt(scene, 0, 0, to, FS.title, ui.style === 'light' ? '#1f6a1a' : '#9ae07a'), gap: 0 },
  ];
  let cx = -parts.reduce((w, p) => w + p.o.displayWidth + p.gap, 0) / 2;
  for (const p of parts) {
    p.o.setX(Math.round(cx + p.o.displayWidth / 2));
    cx += p.o.displayWidth + p.gap;
    root.add(p.o);
  }
  return root;
}

export function announce(scene: Phaser.Scene, c: PackCard, quiet = false): void {
  let text = '';
  if (c.kind === 'spell') { text = fmt(E.packSpellGot, { name: c.spell.name }); Sound.cast(Math.max(0, game.spells.length - 1)); }
  else if (c.kind === 'mastery') { text = fmt(E.packMasteryGot, { name: trackTitle(c.track), n: c.to }); if (!quiet) Sound.cast(2); }
  else { text = fmt(E.packRuneGot, { name: `${elementById(c.card.element).name} ${c.card.power}` }); Sound.cast(1); }
  // в зазоре между паками (низ y=240) и панелью заклинаний (верх y=263): не наезжает на описание среднего пака
  // П91-6 6.3: на пергаменте — тёмные чернила (жёлтый остаётся только на тёмной палитре)
  floatText(scene, W / 2 + scene.cameras.main.scrollX, 252, text, uiPalette(game.darkness).style === 'light' ? '#2a6a1a' : '#ffd860', 8, 8);
}

