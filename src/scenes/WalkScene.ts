import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { ROUTE_CFG, ROUTE_PLACES, STR, eventById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { RouteNode } from '../core/types';
import { backdrop, collectAdded, preloadBattle } from '../ui/views';
import { placeDarkness } from '../visual/places';
import { ambientTint } from '../visual/scenery';
import { uiPalette } from '../visual/palette';
import { fullRect, pinCorner, screenCenterX } from '../ui/viewport';
import { draftChips, openBag, type BagHandle } from '../ui/bagOverlay';
import { fixToScreen } from '../ui/itemWindow';
import { openDeck } from '../ui/deckOverlay';
import { FS, W, fadeTo, panel, topBar, txt } from '../ui/widgets';

/**
 * Сколько мира после развилки до выбранной точки (≈ 2 с ходьбы). Путь сегмента:
 * старт x=60 → развилка (segmentLength − 70) → точка (+AFTER_FORK) = segmentLength − 130 + AFTER_FORK ≈ 700 px ≈ 7 с.
 */
const AFTER_FORK = 200;
const HERO_SPEED = 0.1; // px/мс
/** Растворение прежнего места при входе в новое (мс). */
const PLACE_FADE = { delay: 350, duration: 1400 };
const FORK_CARD_W = 172;
/** Через сколько мс после появления точки начинать предзагрузку фона боя (первые кадры сцены и так тяжёлые). */
const BATTLE_PRELOAD_DELAY = 600;
const FORK_CARD_H = 132;
/**
 * Кнопка «Сумка» у правого края верхней полосы, левее значка звука (он на 14 px от края, цель 26 px; между целями 6 px).
 * На телефоне сдвигается вместе со звуком (тот же угловой отступ RE-2, `pinCorner`) — не наезжает на ноту на 800×360.
 */
const BAG_DX = 48;
const DECK_DX = 77;
/** Касание выше этой линии (верхняя полоса) не двигает героя. */
const BAR_BOTTOM = 26;

type PoiKind = keyof typeof ROUTE_CFG.poi;

/**
 * Прогулка по тропе с параллаксом. Удержание пальца в правой половине экрана — идти вперёд,
 * в левой — назад. Если впереди развилка — в конце сегмента выбор из 2–3 точек (касанием),
 * затем короткий отрезок к выбранной точке.
 */
export class WalkScene extends Phaser.Scene {
  private hero!: Phaser.GameObjects.Image;
  private layers!: ReturnType<typeof backdrop>;
  private shade!: Phaser.GameObjects.Rectangle;
  private poiX = 0;
  private stopX = 0;
  private forkX = -1;
  private walkTime = 0;
  private arrived = false;
  private forkOpen = false;
  private dStart = 0;
  private dEnd = 0;
  private tStart = 0;
  private tEnd = 0;
  private place = 0;
  private oldLayers: ReturnType<typeof backdrop> | null = null;
  private progressFill!: Phaser.GameObjects.Rectangle;
  private lantern!: Phaser.GameObjects.Image;
  /** Предзагрузка фона боя по кадрам (null — точка не бой или ещё не выбрана): finish() догенерирует остаток. */
  private battlePreload: (() => void) | null = null;
  private camMaxX = 0;
  /** Открытое окно верхней полосы (сумка или колода) и значок, который его открыл. */
  private overlay: BagHandle | null = null;
  private overlayKey = '';

  constructor() {
    super('Walk');
  }

  create(): void {
    this.arrived = false;
    this.forkOpen = false;
    this.battlePreload = null;
    this.overlay = null;
    this.walkTime = 0;
    this.cameras.main.fadeIn(300);
    this.dStart = game.darknessAt(game.node - 1);
    this.dEnd = game.darkness;
    this.place = game.place;
    // тинты персонажей — по darkness, зажатому в диапазон места
    this.tStart = placeDarkness(this.place, this.dStart);
    this.tEnd = placeDarkness(this.place, this.dEnd);
    Sound.startMusic(this.dStart);
    const placeDepth = this.place / Math.max(1, ROUTE_PLACES.names.length - 1);
    const newPlace = game.node > 0 && game.prevPlace !== this.place;
    if (newPlace) Sound.placeArrive(placeDepth);
    else Sound.setPlaceTone(placeDepth);

    const fork = game.needsChoice;
    if (!fork && game.choice < 0) game.choose(game.options[0]);
    const len = ROUTE_CFG.segmentLength;
    this.forkX = fork ? len - 70 : -1;
    // без развилки путь той же длины (≈ 7 с), просто без остановки на выбор
    this.poiX = len - 70 + AFTER_FORK;
    this.stopX = fork ? this.forkX : this.poiX;
    const worldW = this.poiX + 70;

    const groundY = 300;
    this.layers = backdrop(this, this.dStart, groundY, { foreground: true, seed: 11 + game.node * 7, place: this.place });
    this.oldLayers = null;
    if (newPlace) {
      // Плавная смена места: прежнее место поверх нового растворяется в первые секунды пути
      let old!: ReturnType<typeof backdrop>;
      const objs = collectAdded(this, () => (old = backdrop(this, this.dStart, groundY, { foreground: true, seed: 11 + game.node * 7, place: game.prevPlace })));
      this.oldLayers = old;
      this.tweens.add({
        targets: objs, alpha: 0, delay: PLACE_FADE.delay, duration: PLACE_FADE.duration, ease: 'Sine.easeInOut',
        onComplete: () => { objs.forEach((g) => g.destroy()); this.oldLayers = null; },
      });
    }
    // Плавное потемнение по ходу сегмента
    this.shade = fullRect(this, 0x0a0614, 0).setScrollFactor(0);

    if (fork) {
      // Указатель развилки на обочине
      const sign = this.add.image(this.forkX + 44, 352, 'poi-sign').setOrigin(0.5, 1).setScale(2).setTint(ambientTint(this.tEnd));
      txt(this, sign.x, 352 - sign.displayHeight - 12, STR.forkTitle, FS.body, '#fff4d0').setStroke('#000000', 2);
    } else this.buildPoi(game.current);

    this.lantern = this.add.image(60, 330, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffc060).setScale(1.6).setAlpha(0.35 + this.dStart * 0.4);
    this.tweens.add({ targets: this.lantern, scale: 1.75, duration: 160, yoyo: true, repeat: -1, repeatDelay: 90 });
    this.hero = this.add.image(60, 352, 'hero-0').setOrigin(0.5, 1).setScale(2).setTint(ambientTint(this.tStart));
    // Камера за героем — вручную (follow/setBounds Phaser не совместимы с зумом viewport.ts): герой на x≈240 зоны
    this.camMaxX = worldW - W;
    this.followHero(true);

    const depth = fmt(STR.routeDepth, { n: game.node + 1, t: game.routeLength });
    const refreshBar = topBar(this, `${depth} · ${fork ? STR.forkTitle : this.nodeName(game.current)}`);
    this.barButtons(refreshBar);
    const hint = txt(this, W / 2, 42, STR.walkHint, FS.body, '#fff4d0').setStroke('#000000', 2).setWordWrapWidth(600).setScrollFactor(0);
    this.tweens.add({ targets: hint, alpha: 0, delay: 3500, duration: 800 });
    if (newPlace) {
      // Подпись нового места
      const cap = txt(this, W / 2, 96, ROUTE_PLACES.names[this.place] ?? '', FS.title, '#fff4d0').setStroke('#000000', 3).setScrollFactor(0).setAlpha(0);
      this.tweens.add({ targets: cap, alpha: 1, delay: PLACE_FADE.delay, duration: 500, hold: 1600, yoyo: true, onComplete: () => cap.destroy() });
    }

    if (game.node === 0) {
      // Старт забега: какие сборки джокеров в нём встретятся (потом — в Сумке)
      const box = this.add.container(0, 0).setDepth(400).setAlpha(0);
      box.add([this.add.rectangle(W / 2, 110, 560, 74, 0x120a0e, 0.72), txt(this, W / 2, 88, STR.draft.title, FS.title, '#ffe8a0')]);
      draftChips(this, box, W / 2, 113, 540);
      box.add(txt(this, W / 2, 135, STR.draft.hint, FS.body, '#e8dcc0'));
      fixToScreen(box);
      this.tweens.add({ targets: box, alpha: 1, delay: 400, duration: 400, hold: 5200, yoyo: true, onComplete: () => box.destroy() });
    }

    // Прогресс-бар сегмента
    this.add.rectangle(W / 2, 62, 300, 6, 0x000000, 0.5).setScrollFactor(0);
    this.progressFill = this.add.rectangle(W / 2 - 149, 62, 1, 4, 0xffd860).setOrigin(0, 0.5).setScrollFactor(0);
  }

  private poiKind(n: RouteNode): PoiKind {
    return n.type === 'enemy' && game.enemyOf(n).boss ? 'boss' : n.type;
  }

  private nodeName(n: RouteNode): string {
    if (n.type === 'enemy') return game.enemyOf(n).name;
    if (n.type === 'event') return eventById(n.id).title;
    return ROUTE_CFG.poi.campfire.name;
  }

  private poiSprite(n: RouteNode): string {
    return n.type === 'event' && eventById(n.id).kind === 'tavern' ? 'poi-tavern' : ROUTE_CFG.poi[this.poiKind(n)].sprite;
  }

  /** Точка интереса в конце пути. */
  private buildPoi(node: RouteNode): void {
    // Текстуры фона боя и стола — по холсту за кадр, пока герой идёт (вход в бой без рывка); старт — после сборки сцены
    if (node.type === 'enemy') this.time.delayedCall(BATTLE_PRELOAD_DELAY, () => { this.battlePreload ??= preloadBattle(this, this.place, game.darkness); });
    const sprite = this.poiSprite(node);
    const poiImg = this.add.image(this.poiX, 352, sprite).setOrigin(0.5, 1).setScale(sprite === 'poi-tavern' ? 3 : 2);
    poiImg.setTint(ambientTint(this.tEnd));
    const poiGlow = this.add.image(this.poiX, 330, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(node.type === 'enemy' ? 0xff4040 : 0xffc060).setScale(2.4).setAlpha(0.5);
    this.tweens.add({ targets: poiGlow, alpha: 0.3, scale: 2.7, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const name = node.type === 'event' ? ROUTE_CFG.poi.event.name : this.nodeName(node);
    txt(this, this.poiX, 352 - poiImg.displayHeight - 12, name, FS.body, '#fff4d0').setStroke('#000000', 2);
  }

  update(_t: number, dt: number): void {
    if (this.arrived) return;
    const p = this.input.activePointer;
    let dir = 0;
    if (p.isDown && !this.forkOpen && !this.overlay?.open && this.cameras.main.getWorldPoint(p.x, p.y).y > BAR_BOTTOM) {
      dir = p.x > screenCenterX() ? 1 : -1;
    }
    if (dir !== 0) {
      this.hero.x = Phaser.Math.Clamp(this.hero.x + dir * HERO_SPEED * dt, 30, this.stopX);
      this.hero.setFlipX(dir < 0);
      this.walkTime += dt;
      const frame = Math.floor(this.walkTime / 160) % 2;
      if (this.hero.texture.key !== `hero-${frame}`) {
        this.hero.setTexture(`hero-${frame}`);
        this.hero.y = frame === 0 ? 351 : 352;
        if (frame === 0) Sound.footstep();
      }
    } else if (this.hero.texture.key !== 'hero-0') {
      this.hero.setTexture('hero-0');
      this.hero.y = 352;
    }

    this.followHero(false);
    this.layers.update(this.cameras.main.scrollX, this.time.now);
    this.oldLayers?.update(this.cameras.main.scrollX, this.time.now);
    this.lantern.setPosition(this.hero.x + (this.hero.flipX ? -14 : 14), this.hero.y - 16);
    const frac = this.hero.x / this.poiX;
    this.progressFill.width = Math.max(1, 298 * frac);
    this.shade.fillAlpha = Math.max(0, (this.dEnd - this.dStart) * 0.5 * frac);

    if (this.hero.x >= this.stopX - 1) {
      if (this.stopX === this.forkX && !this.forkOpen) this.openFork();
      else if (this.stopX === this.poiX) this.arrive();
    }
  }

  /**
   * Кнопки «Сумка» (Р-5) и «Моя колода» (v0.10.1) в верхней полосе: на прогулке и развилке; касание открывает окно,
   * повторное — закрывает, чужое окно закрывается само. Цели 28×24 px встык.
   */
  private barButtons(refreshBar: () => void): void {
    const make = (dx: number, key: string, open: () => BagHandle) => {
      const hit = this.add.rectangle(W - dx, 12, 28, 24, 0x000000, 0.001).setScrollFactor(0).setDepth(901);
      const icon = this.add.image(W - dx, 12, key).setScale(2).setScrollFactor(0).setDepth(902);
      hit.setInteractive({ useHandCursor: true });
      let armed = false;
      hit.on('pointerdown', () => {
        armed = true;
        icon.setScale(1.8);
      });
      hit.on('pointerout', () => {
        armed = false;
        icon.setScale(2);
      });
      hit.on('pointerup', () => {
        icon.setScale(2);
        if (!armed || this.arrived) return;
        armed = false;
        Sound.click();
        const was = this.overlay?.open ? this.overlayKey : '';
        this.overlay?.close();
        if (was === key) return;
        this.overlay = open();
        this.overlayKey = key;
      });
      return { hit, icon };
    };
    const bag = make(BAG_DX, 'icon-bag', () => openBag(this, { onGold: refreshBar }));
    const deck = make(DECK_DX, 'icon-deck', () => openDeck(this));
    // прямоугольник для углового отступа — до правого края значка звука (W − 5): сдвиг тот же, что у звука
    pinCorner(this, bag.icon, 'right', BAG_DX, 'top', null, { l: -9, r: BAG_DX - 5, t: -9, b: 9 }, 'x',
      [{ obj: bag.hit, dx: BAG_DX }, { obj: deck.icon, dx: DECK_DX }, { obj: deck.hit, dx: DECK_DX }]);
  }

  /** Прокрутка камеры за героем (как прежний startFollow: lerp 0.15, смещение 80, границы мира, целые px). */
  private followHero(snap: boolean): void {
    const cam = this.cameras.main;
    const target = this.hero.x + 80 - W / 2;
    const sx = snap ? target : Phaser.Math.Linear(cam.scrollX, target, 0.15);
    cam.scrollX = Phaser.Math.Clamp(Math.floor(sx), 0, Math.max(0, this.camMaxX));
  }

  /** Развилка: 2–3 таблички следующих точек, выбор касанием (pointerdown → pointerup на той же). */
  private openFork(): void {
    this.forkOpen = true;
    this.hero.setTexture('hero-0').setFlipX(false);
    this.hero.y = 352;
    const opts = game.options;
    const layer = this.add.container(0, 0).setScrollFactor(0).setDepth(500);
    layer.add(fullRect(this, 0x000000, 0.35).setInteractive());
    layer.add(txt(this, W / 2, 84, STR.forkTitle, FS.title, '#fff4d0').setStroke('#000000', 2));
    layer.add(txt(this, W / 2, 106, STR.forkHint, FS.body, '#e8dcc8').setStroke('#000000', 2));
    const gap = 14;
    const total = opts.length * FORK_CARD_W + (opts.length - 1) * gap;
    opts.forEach((idx, k) => {
      const node = game.optionNode(idx);
      const x = W / 2 - total / 2 + FORK_CARD_W / 2 + k * (FORK_CARD_W + gap);
      const y = 190;
      const card = this.add.container(x, y);
      card.add(panel(this, 0, 0, FORK_CARD_W, FORK_CARD_H, 0.95));
      const kind = this.poiKind(node);
      const glowTint = node.type === 'enemy' ? 0xff4040 : node.type === 'campfire' ? 0xffb050 : 0xffe0a0;
      card.add(this.add.image(0, -14, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(glowTint).setScale(1.4).setAlpha(0.35));
      const sprite = node.type === 'enemy' ? `enemy-${game.enemyOf(node).sprite}` : this.poiSprite(node);
      const img = this.add.image(0, 8, sprite).setOrigin(0.5, 1);
      img.setScale(Math.min(2.5, 54 / img.width, 50 / img.height));
      card.add(img);
      const light = uiPalette(game.darkness).style === 'light';
      const kindInk = node.type === 'enemy' ? (light ? '#a0281a' : '#ff9a8a') : light ? '#7a4a10' : '#ffe0a0';
      card.add(txt(this, 0, -FORK_CARD_H / 2 + 14, ROUTE_CFG.poi[kind].name, FS.body, kindInk));
      card.add(txt(this, 0, 36, this.nodeName(node), FS.body, uiPalette(game.darkness).text).setWordWrapWidth(FORK_CARD_W - 14));
      card.setSize(FORK_CARD_W, FORK_CARD_H).setInteractive({ useHandCursor: true });
      let armed = false;
      card.on('pointerdown', () => {
        armed = true;
        card.setScale(0.96);
      });
      card.on('pointerout', () => {
        armed = false;
        card.setScale(1);
      });
      card.on('pointerup', () => {
        if (!armed || !this.forkOpen) return;
        armed = false;
        this.pickFork(idx, layer);
      });
      layer.add(card);
      card.setAlpha(0);
      this.tweens.add({ targets: card, alpha: 1, y: { from: y + 12, to: y }, duration: 220, delay: k * 80 });
    });
    layer.setScrollFactor(0, 0, true); // и детям — чтобы касания попадали при прокрученной камере
  }

  private pickFork(idx: number, layer: Phaser.GameObjects.Container): void {
    Sound.click();
    game.choose(idx);
    layer.destroy();
    this.buildPoi(game.current);
    this.stopX = this.poiX;
    this.forkOpen = false; // дальше — короткий отрезок пути к выбранной точке
  }

  private arrive(): void {
    this.arrived = true;
    this.overlay?.close();
    Sound.startMusic(this.dEnd);
    const node = game.current;
    // Остаток предзагрузки фона боя (если герой дошёл раньше, чем она закончилась по кадрам)
    if (node.type === 'enemy') (this.battlePreload ??= preloadBattle(this, this.place, game.darkness))();
    this.time.delayedCall(250, () => {
      if (node.type === 'enemy') fadeTo(this, 'Battle');
      else fadeTo(this, 'Encounter');
    });
  }
}
