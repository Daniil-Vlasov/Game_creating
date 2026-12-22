import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { ROUTE_CFG, ROUTE_PLACES, STR, eventById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { lanternGlow } from '../ui/lantern';
import { saveRun, touchRun } from '../core/save';
import { dialogOpen } from '../ui/dialog';
import type { RouteNode } from '../core/types';
import { backdrop, collectAdded, preloadBattle } from '../ui/views';
import { placeDarkness } from '../visual/places';
import { ambientTint } from '../visual/scenery';
import { uiPalette } from '../visual/palette';
import { openReactionsOverlay } from '../ui/reactionsOverlay';
import { fullRect, pinCorner } from '../ui/viewport';
import { openBag, type BagHandle } from '../ui/bagOverlay';
import { openDeck } from '../ui/deckOverlay';
import { FS, W, fadeTo, panel, topBar, txt } from '../ui/widgets';

/** Мир справа от места: герой дошёл — место стоит посередине экрана. */
const AFTER_PLACE = 260;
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
const REACT_DX = 106;
/** Окна верхней полосы: ниже самой полосы (900). */
const OVERLAY_DEPTH = 800;

type PoiKind = keyof typeof ROUTE_CFG.poi;

/**
 * Прогулка по тропе с параллаксом (владелец, плейтест v0.10, п. 14): место видно сразу, касание — герой идёт
 * к нему, второе касание — вход. У развилки второе касание открывает карточки; выбор карточки сразу загружает место.
 */
export class WalkScene extends Phaser.Scene {
  private hero!: Phaser.GameObjects.Image;
  private layers!: ReturnType<typeof backdrop>;
  private shade!: Phaser.GameObjects.Rectangle;
  private poiX = 0;
  private walking = false;
  private fork = false;
  private mark!: Phaser.GameObjects.Container;
  private hint!: Phaser.GameObjects.Text;
  private stopX = 0;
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
    this.walking = false;
    saveRun('Walk');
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
    this.fork = fork;
    this.poiX = ROUTE_CFG.segmentLength;
    this.stopX = this.poiX - 62;
    const worldW = this.poiX + AFTER_PLACE;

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
      const sign = this.add.image(this.poiX, 352, 'poi-sign').setOrigin(0.5, 1).setScale(3).setTint(ambientTint(this.tEnd));
      txt(this, sign.x, 352 - sign.displayHeight - 12, STR.forkTitle, FS.body, '#fff4d0').setStroke('#000000', 2);
      this.placeZone(sign.displayHeight);
    } else this.buildPoi(game.current);

    this.lantern = lanternGlow(this, 60, 330, 1.6, 0.35 + this.dStart * 0.4);
    this.hero = this.add.image(60, 352, 'hero-0').setOrigin(0.5, 1).setScale(2).setTint(ambientTint(this.tStart));
    // Камера за героем — вручную (follow/setBounds Phaser не совместимы с зумом viewport.ts): герой на x≈240 зоны
    this.camMaxX = worldW - W;
    this.followHero(true);

    const depth = fmt(STR.routeDepth, { n: game.node + 1, t: game.routeLength });
    const refreshBar = topBar(this, `${depth} · ${fork ? STR.forkTitle : this.nodeName(game.current)}`);
    this.barButtons(refreshBar);
    this.hint = txt(this, W / 2, 42, STR.walkHint, FS.body, '#fff4d0').setStroke('#000000', 2).setWordWrapWidth(600).setScrollFactor(0);
    if (newPlace) {
      // Подпись нового места
      const cap = txt(this, W / 2, 96, ROUTE_PLACES.names[this.place] ?? '', FS.title, '#fff4d0').setStroke('#000000', 3).setScrollFactor(0).setAlpha(0);
      this.tweens.add({ targets: cap, alpha: 1, delay: PLACE_FADE.delay, duration: 500, hold: 1600, yoyo: true, onComplete: () => cap.destroy() });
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
    this.placeZone(poiImg.displayHeight);
  }

  /** Касание места: сначала герой идёт к нему, потом — вход. Стрелка над местом зовёт коснуться. */
  private placeZone(h: number): void {
    const y = 352 - h - 34;
    this.mark = this.add.container(this.poiX, y, [this.add.triangle(0, 0, 0, 0, 16, 0, 8, 10, 0xffd860).setStrokeStyle(2, 0x1a0c10)]);
    this.tweens.add({ targets: this.mark, y: y + 6, duration: 480, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const z = this.add.zone(this.poiX, 352 - (h + 40) / 2 + 10, 150, h + 80).setInteractive({ useHandCursor: true });
    let down = false;
    z.on('pointerdown', () => { down = true; });
    z.on('pointerout', () => { down = false; });
    z.on('pointerup', () => {
      if (!down) return;
      down = false;
      if (this.arrived || this.forkOpen || this.overlay?.open || dialogOpen()) return;
      if (this.hero.x < this.stopX - 1) {
        if (this.walking) return;
        this.walking = true;
        this.mark.setVisible(false);
        this.hint.setVisible(false);
        Sound.click();
      } else if (this.fork) this.openFork();
      else { Sound.click(); this.arrive(); }
    });
  }

  update(_t: number, dt: number): void {
    if (this.arrived) return;
    if (this.walking) {
      this.hero.x = Math.min(this.hero.x + HERO_SPEED * dt, this.stopX);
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
    const frac = this.hero.x / this.stopX;
    this.progressFill.width = Math.max(1, 298 * frac);
    this.shade.fillAlpha = Math.max(0, (this.dEnd - this.dStart) * 0.5 * frac);

    if (this.walking && this.hero.x >= this.stopX - 1) {
      this.walking = false;
      this.mark.setVisible(true);
      this.hint.setText(STR.walkAgain).setVisible(true);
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
    const react = make(REACT_DX, 'icon-reactions', () => {
      let open = true;
      const layer = openReactionsOverlay(this, () => { open = false; }, OVERLAY_DEPTH);
      return { close: () => { open = false; layer.destroy(); }, get open() { return open; } };
    });
    // прямоугольник для углового отступа — до правого края значка звука (W − 5): сдвиг тот же, что у звука
    pinCorner(this, bag.icon, 'right', BAG_DX, 'top', null, { l: -9, r: BAG_DX - 5, t: -9, b: 9 }, 'x',
      [{ obj: bag.hit, dx: BAG_DX }, { obj: deck.icon, dx: DECK_DX }, { obj: deck.hit, dx: DECK_DX }, { obj: react.icon, dx: REACT_DX }, { obj: react.hit, dx: REACT_DX }]);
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
    Sound.click();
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
    touchRun();
    layer.destroy();
    this.arrive(); // выбор сделан — место загружается сразу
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
