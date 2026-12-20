import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { MASTERY, RARITIES, STR, elementById, propById, runeByRank } from '../core/data';
import { masteryCardInfo, trackTitle } from '../core/economy';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { PackCard, PackOffer, Rarity } from '../core/types';
import { SparkFx } from './sparkFx';
import { addRarityGlow, playPackOpen } from '../visual/packFx';
import { cardView, decorateCard, spellView } from './views';
import { FS, H, W, button, floatText, panel, txt } from './widgets';
import { shade, uiPalette } from '../visual/palette';
import { runeCost } from '../core/scoring';
import { PACK_KINDS, type PackKind } from '../visual/packArt';
import { playMasteryScroll, registerCampArt } from '../visual/campArt';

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
 * (второе касание — подтверждение). Заклинание при полных слотах — окно замены (продать одно из 5).
 * onDone вызывается после закрытия (взято или пропущено).
 */
export function openPackOverlay(scene: Phaser.Scene, offer: PackOffer, onDone: () => void): Phaser.GameObjects.Container {
  const ui = uiPalette(game.darkness);
  const root = scene.add.container(0, 0).setDepth(DEPTH);
  const blocker = scene.add.rectangle(0, 0, W, H, 0x000000, 0.7).setOrigin(0).setInteractive();
  root.add([blocker, panel(scene, W / 2, H / 2 + 6, 620, 360)]);
  root.add(txt(scene, W / 2, 44, offer.pack.name, FS.title, ui.text));
  const hint = txt(scene, W / 2, 64, STR.tapToSpeedUp, FS.body, ui.textDim);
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

  const takeBtn = button(scene, 170, 338, 160, 30, E.packTake, () => {
    if (selected < 0) return;
    if (game.needsReplace(offer, selected)) return openReplace(scene, offer, selected, () => close());
    const picked = offer.cards[selected];
    if (!game.takeFromPack(offer, selected)) return;
    if (picked.kind === 'mastery') return playScroll(picked);
    announce(scene, picked);
    close();
  }, ui.good).setEnabled(false).setVisible(false);
  let skipArmed = false;
  const skipBtn = button(scene, 430, 338, 264, 30, E.packSkip, () => {
    if (!skipArmed) {
      skipArmed = true;
      skipBtn.setLabel(E.packSkipSure);
      return;
    }
    close();
  }).setVisible(false);
  root.add([takeBtn, skipBtn]);

  const zones: Phaser.GameObjects.Zone[] = [];
  /** Прокачка мастерства из пака: карты уходят, над окном разворачивается свиток (как у костра), касание — ×3. */
  const playScroll = (c: Extract<PackCard, { kind: 'mastery' }>) => {
    takeBtn.setVisible(false);
    skipBtn.setVisible(false);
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
    const tap = scene.add.zone(0, 0, W, H).setOrigin(0).setInteractive();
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
    onDone();
  };

  const finish = () => {
    revealed = true;
    setSpeed(1);
    hint.setText(fmt(E.packPick, { m: offer.pack.pick, n }));
    takeBtn.setVisible(true);
    skipBtn.setVisible(true);
    cards.forEach((k, i) => {
      const z = tapZone(scene, k.x, cy, cw, ch, () => {
        selected = i;
        frames.forEach((f, j) => f.setStrokeStyle(j === i ? 3 : 2, j === i ? 0xffd860 : cards[j].rc).setFillStyle(j === i ? shade(ui.panel, -0.12) : ui.panel, 1));
        takeBtn.setEnabled(true);
        Sound.click();
      });
      zones.push(z);
      root.add(z);
    });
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
  const light = ui.style === 'light';
  const out: Phaser.GameObjects.GameObject[] = [];
  if (c.kind === 'spell') {
    const s = c.spell;
    const rar = RARITIES[s.rarity];
    out.push(
      txt(scene, x, top + 12, rar.name, FS.body, rar.ink).setStroke('#120a0e', 2),
      spellView(scene, x, top + 62, s).setScale(2),
      txt(scene, x, top + 112, s.name, FS.body, ui.text).setWordWrapWidth(wrap),
      txt(scene, x, top + 126, s.desc, FS.body, s.penalty ? (ui.style === 'light' ? '#7a1020' : RARITIES.cursed.ink) : ui.text, [0.5, 0]).setWordWrapWidth(wrap),
    );
  } else if (c.kind === 'mastery') {
    const info = masteryCardInfo(c.track, c.from, c.to);
    out.push(
      txt(scene, x, top + 22, trackTitle(c.track), FS.body, light ? '#8a5a00' : '#ffd860').setWordWrapWidth(wrap),
      txt(scene, x, top + 52, fmt(E.masteryLevelUp, { a: c.from, b: c.to }), FS.title, ui.text),
      txt(scene, x, top + 82, info.affinity
        ? fmt(E.affinityGain, { a: Math.round(info.ratioFrom * 100), b: Math.round(info.ratioTo * 100) })
        : fmt(E.masteryGain, { p: info.power, m: info.mult }), FS.body, ui.text, [0.5, 0]).setWordWrapWidth(wrap),
    );
    if (info.seal) out.push(txt(scene, x, top + 140, fmt(E.masterySealNext, { name: info.seal }), FS.body, light ? '#2a6a1a' : '#9ae07a', [0.5, 0]).setWordWrapWidth(wrap));
  } else {
    const card = c.card;
    const v = cardView(scene, x, top + 62, card);
    decorateCard(v, { cost: runeCost(card), power: card.power, cursed: false });
    out.push(v);
    if (card.rarity) {
      const rar = RARITIES[card.rarity];
      out.push(txt(scene, x, top + 118, rar.name, FS.body, rar.ink).setStroke('#120a0e', 2));
    }
    card.props.slice(1).forEach((p, i) => {
      const def = propById(p);
      out.push(txt(scene, x, top + 136 + i * 34, fmt(E.runeRarityNote, { prop: def?.name ?? p }), FS.body, ui.text, [0.5, 0]).setWordWrapWidth(wrap));
    });
  }
  return out;
}

function announce(scene: Phaser.Scene, c: PackCard, quiet = false): void {
  let text = '';
  if (c.kind === 'spell') { text = fmt(E.packSpellGot, { name: c.spell.name }); Sound.cast(Math.max(0, game.spells.length - 1)); }
  else if (c.kind === 'mastery') { text = fmt(E.packMasteryGot, { name: trackTitle(c.track), n: c.to }); if (!quiet) Sound.cast(2); }
  else { text = fmt(E.packRuneGot, { name: `${elementById(c.card.element).name} ${runeByRank(c.card.rank).name} ${c.card.power}` }); Sound.cast(1); }
  // в зазоре между паками (низ y=240) и панелью заклинаний (верх y=263): не наезжает на описание среднего пака
  floatText(scene, W / 2, 252, text, '#ffd860', 8, 8);
}

/** Окно замены: все 5 слотов заняты — продать одно заклинание, новое встаёт на его место. */
function openReplace(scene: Phaser.Scene, offer: PackOffer, idx: number, onTaken: () => void): void {
  const ui = uiPalette(game.darkness);
  const c = offer.cards[idx];
  if (c.kind !== 'spell') return;
  const root = scene.add.container(0, 0).setDepth(DEPTH + 10);
  root.add([scene.add.rectangle(0, 0, W, H, 0x000000, 0.6).setOrigin(0).setInteractive(), panel(scene, W / 2, H / 2, 440, 330)]);
  root.add(txt(scene, W / 2, 54, E.packReplaceTitle, FS.title, ui.text));
  root.add(txt(scene, W / 2, 80, fmt(E.packReplaceHint, { name: c.spell.name }), FS.body, ui.textDim).setWordWrapWidth(400));
  game.spells.forEach((s, i) => {
    root.add(button(scene, W / 2, 112 + i * 36, 400, 30, fmt(E.packReplaceSell, { name: s.name, g: game.sellPrice(s) }), () => {
      if (!game.takeFromPack(offer, idx, i)) return;
      Sound.coin();
      root.destroy();
      announce(scene, c);
      onTaken();
    }));
  });
  root.add(button(scene, W / 2, 334, 160, 30, STR.cancel, () => root.destroy()));
}
