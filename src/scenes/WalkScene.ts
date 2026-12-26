import Phaser from 'phaser';
import { askVow } from '../ui/vow';
import { placeMini } from '../ui/placeView';
import { Sound } from '../audio/SoundEngine';
import { GATES_AT, ROUTE_CFG, ROUTE_LAYERS, ROUTE_PLACES, STR, eventById, stepArgs, traitById } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { lanternGlow } from '../ui/lantern';
import { saveRun, touchRun } from '../core/save';
import { dialogOpen } from '../ui/dialog';
import type { RouteNode } from '../core/types';
import { backdrop, collectAdded, preloadBattle } from '../ui/views';
import { openPackOverlay } from '../ui/packOverlay';
import { tidyTextures } from '../visual/textureCare';
import { thinksHere, warNow } from '../core/war';
import { openDecree } from '../ui/decree';
import { LIE, STAND, fallenKey, type WarArt } from '../visual/fallen';
import { depthOf, placeDarkness } from '../visual/places';
import { ambientTint } from '../visual/scenery';
import { fullRect, vp } from '../ui/viewport';
import { menuButton } from '../ui/menuButton';
import type { BagHandle } from '../ui/bagOverlay';
import { barButtons } from '../ui/barButtons';
import { HERO_SCALE, gainRow, isElite, livePlace, placeFrame, placeId, riverTail, roadPlace } from '../ui/placeView';
import { CROSSINGS, placeCrossing } from '../ui/crossingView';
import { LoreTaps, type LoreSpot } from '../ui/loreTap';
import { GLOW, bold, scorched } from '../ui/scorched';
import { afterTavern, surpriseNow } from '../core/surprise';
import { guestTexture, openSurprise } from '../ui/surpriseView';
import { playHallVoice } from '../ui/hallVoice';
import { think } from '../ui/thought';
import { thoughts } from '../core/story';
import { FS, W, fadeTo, topBar, txt } from '../ui/widgets';

/** Крупные карточки развилки (правка владельца): ширина по числу путей, почти вся карточка - картинка места. */
const FORK = { w2: 272, w3: 201, h: 310, y: 233, pic: 196, gap: 8 } as const;
/** Масштаб картинки места и фигуры врага на тропе. */
const PLACE_SCALE = 2.6, ENEMY_SCALE = 2, BOSS_SCALE = 0.87;
/** Таверны стоят за обочиной и в рост героя: дверь выше него. */
const INNS = ['place-tavern', 'place-tavern_lantern', 'place-tavern_crypt'], INN_SCALE = 3.4;
/** Сколько пикселей пути уже пройдено по этому месту до точки node: точки одного места идут одна за другой. */
const STEP = 460;
function walkedHere(place: number, node: number): number {
  let k = 0;
  while (node - k > 0 && ROUTE_PLACES.max[node - k - 1] === place) k++;
  return k * STEP;
}
/** Мир справа от места: герой дошёл — место стоит посередине экрана. */
const AFTER_PLACE = 260;
const HERO_SPEED = 0.1; // px/мс
/** Растворение прежнего места при входе в новое (мс). */
const PLACE_FADE = { delay: 350, duration: 1400 };
/** Через сколько мс после появления точки начинать предзагрузку фона боя (первые кадры сцены и так тяжёлые). */
const BATTLE_PRELOAD_DELAY = 600;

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
  /** Открыт выбор места для находки: по тропе не идем. */
  private held = false;
  /** Мысль героя, которая ждет, пока он пройдет первые шаги. */
  private thought: 'tower' | 'road' | null = null;
  private fork = false;
  private mark!: Phaser.GameObjects.Container;
  private hint!: Phaser.GameObjects.Text;
  /** Сдвиг дальних слоев: сколько пройдено по этому месту. */
  private from = 0;
  private stopX = 0;
  private walkTime = 0;
  private arrived = false;
  private forkOpen = false;
  /** Герой просто идет: ничего не выбирают и не читают, можно показать плашку открытия. */
  get quiet(): boolean { return this.walking && !this.arrived && !this.forkOpen && !this.held && !this.guest && !this.overlay?.open && !dialogOpen(); }
  private dStart = 0;
  private dEnd = 0;
  private tStart = 0;
  private tEnd = 0;
  private place = 0;
  private oldLayers: ReturnType<typeof backdrop> | null = null;
  private progressBg!: Phaser.GameObjects.Rectangle;
  private progressFill!: Phaser.GameObjects.Rectangle;
  private lantern!: Phaser.GameObjects.Image;
  /** Предзагрузка фона боя по кадрам (null — точка не бой или ещё не выбрана): finish() догенерирует остаток. */
  private battlePreload: (() => void) | null = null;
  private camMaxX = 0;
  /** Неожиданный гость на этом отрезке и где он врывается. */
  private surprise: ReturnType<typeof surpriseNow> = null;
  private surpriseX = 0;
  private guest: Phaser.GameObjects.Image | null = null;
  private standing: Phaser.GameObjects.Image | null = null;
  private refreshBar!: () => void;
  /** Открытое окно верхней полосы (сумка, колода или реакции). */
  private overlay: BagHandle | null = null;

  constructor() {
    super('Walk');
  }

  create(data?: { saved?: boolean }): void {
    tidyTextures(this);
    this.arrived = false;
    this.forkOpen = false;
    this.battlePreload = null;
    this.overlay = null;
    this.walkTime = 0;
    this.walking = this.held = false;
    this.surprise = surpriseNow(game);
    this.guest = null;
    saveRun('Walk');
    this.cameras.main.fadeIn(300);
    this.dStart = game.darknessAt(game.node - 1);
    this.dEnd = game.darkness;
    this.place = game.place;
    // тинты персонажей — по darkness, зажатому в диапазон места
    this.tStart = placeDarkness(this.place, this.dStart);
    this.tEnd = placeDarkness(this.place, this.dEnd);
    Sound.startMusic(this.dStart, game.isDeep);
    const placeDepth = Math.min(1, this.place / 6); // к погосту (место 6) музыка уже глухая, под землей такая же
    const newPlace = game.node > 0 && game.prevPlace !== this.place;
    if (newPlace) Sound.placeArrive(placeDepth);
    else Sound.setPlaceTone(placeDepth);

    const fork = game.needsChoice;
    if (!fork && game.choice < 0) game.choose(game.options[0]);
    this.fork = fork;
    this.caption = null;
    this.poiX = ROUTE_CFG.segmentLength;
    this.stopX = this.poiX - (fork || game.current.type !== 'enemy' ? 112 : 84);
    // после таверны гость догоняет сразу, на тропе - на полдороге
    this.surpriseX = afterTavern(game) ? 120 : 60 + (this.stopX - 60) * 0.42;
    const worldW = this.poiX + AFTER_PLACE;
    this.standing = this.surprise ? this.standGuest(this.surprise.def.id) : null;

    const groundY = 300;
    this.layers = backdrop(this, this.dStart, groundY, { foreground: true, seed: 11 + game.node * 7, place: this.place, from: (this.from = walkedHere(this.place, game.node)) });
    this.oldLayers = null;
    this.clearSpot(worldW - W);
    if (depthOf(this.place)) {
      // где на рисунке ближнего плана окажутся гость (в миг встречи) и само место (когда герой дошел)
      const at = (x: number, hero: number): number => { const cam = Phaser.Math.Clamp(hero - 240, 0, worldW - W); return (((x - cam + (this.from + cam) * 0.55) % 640) + 640) % 640; };
      this.layers.gaps?.([at(this.poiX, this.stopX), ...(this.standing ? [at(this.standing.x, this.surpriseX)] : [])]);
    }
    // из ворот выходят сразу под землю: улица за спиной осталась по ту сторону
    if (newPlace && !!depthOf(game.prevPlace) === !!depthOf(this.place)) {
      // Плавная смена места: прежнее место поверх нового растворяется в первые секунды пути
      let old!: ReturnType<typeof backdrop>;
      const objs = collectAdded(this, () => (old = backdrop(this, this.dStart, groundY, { foreground: true, seed: 11 + game.node * 7, place: game.prevPlace, from: walkedHere(game.prevPlace, game.node - 1) })));
      old.update(0, this.time.now);
      this.oldLayers = old;
      this.tweens.add({
        targets: objs, alpha: 0, delay: PLACE_FADE.delay, duration: PLACE_FADE.duration, ease: 'Sine.easeInOut',
        onComplete: () => { objs.forEach((g) => g.destroy()); this.oldLayers = null; },
      });
    }
    // Плавное потемнение по ходу сегмента
    this.shade = fullRect(this, 0x0a0614, 0).setScrollFactor(0);
    const den = !fork && placeId(game.current) === 'enemy-snuffer'; // король сидит без света
    if (den) fullRect(this, 0x020208, 0.55).setScrollFactor(0);

    if (fork) {
      // Указатель развилки на обочине
      livePlace(this, this.poiX, 354, depthOf(this.place) ? 'place-signdeep' : 'place-sign', { scale: PLACE_SCALE, tint: ambientTint(this.tEnd * 0.5) });
      const h = this.textures.get(depthOf(this.place) ? 'place-signdeep' : 'place-sign').getSourceImage().height * PLACE_SCALE;
      txt(this, this.poiX, 352 - h - 12, STR.forkTitle, FS.title, '#fff4d0').setStroke('#000000', 3);
      this.placeZone(h + 24);
    } else this.buildPoi(game.current);

    const spots: LoreSpot[] = [];
    if (this.pastFerry()) riverTail(this, 420, ambientTint(this.tEnd * 0.5));
    this.layFallen(spots);
    this.layYard(spots);
    this.layWar(spots);
    this.lore = new LoreTaps(this, depthOf(this.place) ? 'deep' : 'road', [...this.farSpots(), ...spots], () => this.arrived || this.forkOpen || this.held || !!this.guest || !!this.overlay?.open || dialogOpen(), (x) => Math.abs(x - this.poiX + this.cameras.main.scrollX) < 90, () => this.signRect());
    this.lantern = lanternGlow(this, 60, 330, 1.6, 0.35 + this.dStart * 0.4);
    this.hero = this.add.image(60, 352, 'hero-0').setOrigin(0.5, 1).setScale(HERO_SCALE).setTint(ambientTint(this.tStart));
    // Камера за героем — вручную (follow/setBounds Phaser не совместимы с зумом viewport.ts): герой на x≈240 зоны
    this.camMaxX = worldW - W;
    // ворота Кхарадуна - в подножии Пепельной башни (владелец 2026-12-25)
    if (!fork && game.current.type === 'gates') { const end = Math.min(this.camMaxX, this.stopX - 240); this.layers.aim?.(this.poiX - end, end); }
    this.followHero(true);

    const depth = fmt(STR.routeDepth, stepArgs(game.node + 1));
    const refreshBar = topBar(this, `${depth} · ${fork ? STR.forkTitle : this.nodeName(game.current)}`);
    this.refreshBar = refreshBar;
    this.overlay = barButtons(this, refreshBar, () => this.arrived);
    this.hint = txt(this, W / 2, 42, data?.saved ? STR.lanternSaved : STR.walkHint, FS.body, '#fff4d0').setStroke('#000000', 2).setWordWrapWidth(600).setScrollFactor(0);
    if (newPlace) {
      // Подпись нового места
      const cap = txt(this, W / 2, 96, ROUTE_PLACES.names[this.place] ?? '', FS.title, '#fff4d0').setStroke('#000000', 3).setScrollFactor(0).setAlpha(0);
      // под словами темная лента: луна стоит на той же высоте
      const band = this.add.rectangle(W / 2, 96, cap.width + 44, 30, 0x0a0812, 0.62).setScrollFactor(0).setAlpha(0);
      this.children.moveBelow(band as never, cap as never);
      this.tweens.add({ targets: [cap, band], alpha: 1, delay: PLACE_FADE.delay, duration: 500, hold: 1600, yoyo: true, onComplete: () => { cap.destroy(); band.destroy(); } });
    }

    // Прогресс-бар сегмента
    this.progressBg = this.add.rectangle(W / 2, 62, 300, 6, 0x000000, 0.5).setScrollFactor(0);
    // игру закрыли, пока находка ждала места; или в Гнезде в шапке лежит пак
    if (!game.offer) void askVow(this);
    if (game.offer?.found || game.offer?.nest) {
      this.held = true;
      openPackOverlay(this, game.offer, () => { game.offer = null; this.held = false; saveRun('Walk'); refreshBar(); });
    }
    this.progressFill = this.add.rectangle(W / 2 - 149, 62, 1, 4, 0xffd860).setOrigin(0, 0.5).setScrollFactor(0);
    this.thought = !fork && placeId(game.current) === 'enemy-lich' ? 'tower' : this.place < 6 && thinksHere(game) ? 'road' : null;
    // первый зал за воротами: под сводами проносится голос короля
    if (game.node === GATES_AT + 1 && !this.held) { this.held = true; this.time.delayedCall(700, () => void playHallVoice(this).then(() => { this.held = false; })); }
  }

  /** В залах гость встает в просвет: в миг встречи за ним нет ни каменных гномов, ни столов, ни вагонеток. */
  private clearSpot(camMax: number): void {
    const man = this.standing, things = this.layers.spots.filter(([what]) => what !== 'lantern');
    if (!man || !things.length) return;
    const free = (at: number): number => {
      const cam = Phaser.Math.Clamp(at - 240, 0, camMax), mid = at + 84 - cam;
      return Math.min(...things.map(([, x]) => { const d = Math.abs((((x - (this.from + cam) * 0.55 - mid) % 640) + 640) % 640); return Math.min(d, 640 - d); }));
    };
    let best = this.surpriseX, room = Math.min(90, free(best));
    for (let at = 110; at <= this.stopX - 150; at += 8) { const f = Math.min(90, free(at)); if (f > room + 4) { best = at; room = f; } }
    this.surpriseX = best;
    man.setX(best + 84);
  }

  /** Место занял гость дороги: рядом с ним ничего не ставим, событие на событие не лезет никогда (владелец 2026-12-26). */
  private nearGuest(x: number, gap = 100): boolean {
    return !!this.standing && Math.abs(x - this.standing.x) < gap;
  }

  /** Павшие у Пепельной башни: на погосте чем ближе к Личу, тем гуще; за обочиной и у края дороги. */
  private layFallen(spots: LoreSpot[]): void {
    if (this.place !== 6) return;
    const near = Math.max(0, Math.min(3, game.node - 8)), n = [2, 4, 6, 9][near];
    for (let i = 0; i < n; i++) {
      const k = i + near * 3, back = i % 3 !== 2, x = 130 + ((i + 0.2 + ((k * 37) % 10) / 25) * 640) / n;
      // у самого места стоит враг или картинка: там чисто
      if (Math.abs(x - this.poiX) < (this.fork || game.current?.type !== 'enemy' ? 140 : 95) || this.nearGuest(x)) continue;
      // у ближнего края - только лежачие: стоячее закрыло бы героя
      // одна фигура в сцене один раз: сзади те, кто стоит и сидит, спереди - кто лежит
      const id = back ? STAND[(i - Math.floor((i + 1) / 3) + near * 2) % STAND.length] : LIE[(Math.floor(i / 3) + near) % LIE.length];
      const fy = back ? 326 + (k % 2) * 5 : 390, kind = /^guard/.test(id) ? 'guard' : /^knight/.test(id) ? 'knight' : /^seeker/.test(id) ? 'seeker' : 'arms';
      if (spots.filter((s) => s.kind === kind).length < 1) spots.push({ kind, x: () => x - this.cameras.main.scrollX, top: fy - 44, bottom: fy, w: 44 });
      this.add.image(x, fy, fallenKey(this, id)).setOrigin(0.5, 1)
        .setScale(back ? 1.6 : 2.3).setFlipX(k % 5 > 2).setTint(ambientTint(Math.min(1, this.tEnd * (back ? 0.8 : 0.6)))).setDepth(back ? 0 : 20);
    }
  }

  /** У сторожки - людской погост: могилы ухоженные, с именами. Костяное поле у башни начинается дальше и на него не похоже. */
  private layYard(spots: LoreSpot[]): void {
    const n = game.current;
    if (this.forkOpen || n.type !== 'event' || n.id !== 'tavern_crypt') return;
    const crowd = !!this.standing && this.standing.x > 250; // место занял гость: ограда только с одной стороны от него
    for (const [dx, flip] of crowd ? [[-385, true]] as const : [[-330, false], [-215, true]] as const) {
      const x = this.poiX + dx;
      this.add.image(x, 336, fallenKey(this, 'yard')).setOrigin(0.5, 1).setScale(1.6).setFlipX(flip).setTint(ambientTint(this.tEnd * 0.5));
      if (flip) spots.push({ kind: 'yard', x: () => x - this.cameras.main.scrollX, top: 290, bottom: 336, w: 100 });
    }
  }

  /** Война у дороги: застава, повозка, рогатки, солдаты, доска с указами (ее можно прочесть касанием). */
  private layWar(spots: LoreSpot[]): void {
    const war = this.place < 6 ? warNow(game) : null;
    if (!war) return;
    const tint = ambientTint(this.tEnd * 0.6), put = (id: WarArt, x: number, s: number, flip = false): Phaser.GameObjects.Image => this.add.image(x, 334, fallenKey(this, id)).setOrigin(0.5, 1).setScale(s).setFlipX(flip).setTint(tint);
    // гость стоит на полдороге: вещи войны тогда ближе к началу, друг на друга не лезут
    const x = !this.standing ? 300 : this.standing.x > 250 ? 165 : 345;
    if (!war.decree && war.kind !== 'notice') spots.push({ kind: war.kind, x: () => x - this.cameras.main.scrollX, top: 334 - 78, bottom: 334, w: 80 });
    if (war.kind === 'soldier') {
      (['soldier', 'veteran'] as const).forEach((id, i) => {
        const man = put(id, x - 22 + i * 46, 1.5, i > 0);
        this.tweens.add({ targets: man, scaleY: 1.53, duration: 1300 + i * 210, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      });
      return;
    }
    const img = put(war.kind, x, war.kind === 'post' ? 1.9 : 2);
    if (!war.decree) return;
    const decree = war.decree, z = this.add.zone(x, 334 - img.displayHeight / 2, 100, img.displayHeight + 16).setInteractive({ useHandCursor: true });
    const spark = this.add.image(x, 334 - img.displayHeight - 8, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd860).setScale(0.5);
    this.tweens.add({ targets: spark, alpha: 0.35, duration: 800, yoyo: true, repeat: -1 });
    let down = false;
    z.on('pointerdown', () => { down = true; });
    z.on('pointerout', () => { down = false; });
    z.on('pointerup', () => {
      if (!down) return;
      down = false;
      if (this.arrived || this.forkOpen || this.held || this.guest || this.overlay?.open || dialogOpen()) return;
      const go = this.walking;
      this.walking = false;
      this.held = true;
      Sound.click();
      openDecree(this, decree, () => { this.held = false; this.walking = go; });
    });
  }

  /** Прошлая остановка - корчма у реки: вода еще видна у дороги. */
  private pastFerry(): boolean {
    return this.place < 6 && !!ROUTE_LAYERS[game.node - 1]?.some((n) => n.type === 'event' && (n.ids?.includes('tavern_ferry') || n.id === 'tavern_ferry')) && game.visitedEvents.includes('tavern_ferry');
  }

  /** Детали дальних слоев: крупный объект места и ближний план залов. Слои едут с параллаксом 0,4 и 0,55. */
  /** Табличка места на экране (имя и польза). */
  private signRect(): Phaser.Geom.Rectangle | null {
    const p = this.caption?.parts[2] as Phaser.GameObjects.Rectangle | undefined;
    return p ? new Phaser.Geom.Rectangle(p.x - p.width / 2 - this.cameras.main.scrollX, p.y, p.width, p.height) : null;
  }

  private farSpots(): LoreSpot[] {
    const cam = this.cameras.main, deep = depthOf(this.place), out: LoreSpot[] = [];
    out.push({ kind: deep ?? `landmark${this.place}`, x: () => { const x = (320 - (cam.scrollX + this.from) * 0.4) % 640; return x < -160 ? x + 640 : x; }, top: deep ? 150 : 190, bottom: 290, w: 90 });
    const v = vp();
    for (const [what, x, h] of this.layers.spots) for (const k of [-1, 0, 1]) { // за столом сапог не видно, а в трапезной и у трона пыль стирают; у озера гном по пояс в воде
      const kind = what === 'dwarf' && (deep === 'feast' || deep === 'throne' || deep === 'lake') ? 'dwarfSit' : what;
      const at = ((x - this.from * 0.55) % 640 + 640) % 640 + k * 640; if (at > v.left && at < v.right + this.camMaxX * 0.55 + 260) out.push({ kind, x: () => at - cam.scrollX * 0.55, top: 300 - h - 6, bottom: 302 }); }
    return out;
  }

  private poiKind(n: RouteNode): PoiKind {
    return n.type === 'enemy' && game.enemyOf(n).boss ? 'boss' : n.type;
  }

  private nodeName(n: RouteNode): string {
    if (n.type === 'enemy') return game.enemyOf(n).name;
    if (n.type === 'event') return eventById(n.id).title;
    return ROUTE_CFG.poi[n.type].name;
  }

  /** Точка интереса в конце пути: живая картинка места или сам враг, над ней имя и польза. */
  private buildPoi(node: RouteNode): void {
    // Текстуры фона боя и стола — по холсту за кадр, пока герой идёт (вход в бой без рывка); старт — после сборки сцены
    if (node.type === 'enemy') this.time.delayedCall(BATTLE_PRELOAD_DELAY, () => { this.battlePreload ??= preloadBattle(this, this.place, game.darkness); });
    const key = placeId(node), foe = node.type === 'enemy';
    const elite = isElite(node), boss = this.poiKind(node) === 'boss';
    const inn = INNS.includes(key), scale = inn ? INN_SCALE : !foe ? PLACE_SCALE : key === 'enemy-snuffer' ? 1 : boss ? BOSS_SCALE : ENEMY_SCALE;
    const h = this.textures.get(key).getSourceImage().height * scale;
    if (foe) {
      const aura = this.add.image(this.poiX, 352 - h * 0.45, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(elite || boss ? 0xa040ff : 0xff4040).setScale(2.6).setAlpha(0.5);
      this.tweens.add({ targets: aura, alpha: 0.3, scale: 2.9, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.add.ellipse(this.poiX, 352, 84, 12, 0x000000, 0.35);
    }
    const cross = node.type === 'event' ? CROSSINGS[node.id] : undefined;
    if (cross) {
      const c = placeCrossing(this, this.poiX + 100, cross, ambientTint(this.tEnd * 0.5));
      this.touchPlace(this.add.zone((c.left + c.right) / 2, 330, c.right - c.left + 80, 130)); // касаются самого моста, а не надписи над ним
    }
    const base = cross ? 340 : roadPlace(this, this.poiX, 352, key, { scale, tint: key === 'enemy-snuffer' ? 0x34303c : ambientTint(this.tEnd * 0.5) });
    if (key === 'enemy-snuffer') for (const s of [-1, 1]) this.tweens.add({ targets: this.add.rectangle(this.poiX + s * 4, base - 34, 4, 1.5, 0xffa830).setAngle(s * -14), alpha: 0.45, duration: 1300, yoyo: true, repeat: -1 });
    // имя и польза на темной подложке: читается на любом небе
    const gain = gainRow(this, this.poiX, 0, node, 230);
    const top = base - h - 14 - gain.h - 24;
    const name = txt(this, this.poiX, top + 11, elite ? `${STR.foe.elite} · ${this.nodeName(node)}` : this.nodeName(node), FS.title, elite ? '#e0b0ff' : '#fff4d0').setStroke('#000000', 3);
    gain.box.setY(top + 23);
    const b = gain.box.getBounds();
    const plate = this.add.rectangle(this.poiX, top - 2, Math.max(name.width, b.width) + 22, gain.h + 28, 0x120a0e, 0.72).setOrigin(0.5, 0).setStrokeStyle(1, 0x9a7430, 0.8);
    this.children.moveBelow(plate, gain.box);
    this.caption = { w: plate.width / 2 + 10, parts: [name, gain.box, plate] };
    this.placeZone(352 - top + 6);
  }

  /** Касание места: сначала герой идёт к нему, потом — вход. Стрелка над местом зовёт коснуться. */
  private placeZone(h: number): void {
    const y = Math.max(74, 352 - h - 14);
    this.mark = this.add.container(this.poiX, y, [this.add.triangle(0, 0, 0, 0, 16, 0, 8, 10, 0xffd860).setStrokeStyle(2, 0x1a0c10)]);
    this.tweens.add({ targets: this.mark, y: y + 6, duration: 480, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.touchPlace(this.add.zone(this.poiX, 352 - (h + 40) / 2 + 10, 210, h + 80));
  }

  /** Касание самого места (или моста, который лежит на дороге дальше таблички): дойти, потом войти. */
  private touchPlace(z: Phaser.GameObjects.Zone): void {
    z.setInteractive({ useHandCursor: true });
    let down = false;
    z.on('pointerdown', () => { down = true; });
    z.on('pointerout', () => { down = false; });
    z.on('pointerup', () => {
      if (!down) return;
      down = false;
      if (this.arrived || this.forkOpen || this.held || this.guest || this.overlay?.open || dialogOpen()) return;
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
      if (this.thought && this.walkTime > 900 && this.quiet) { void think(this, thoughts(this.thought)[0]); this.thought = null; }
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
    this.lore?.update(this.time.now);
    this.lantern.setPosition(this.hero.x + (this.hero.flipX ? -17 : 17), this.hero.y - 20);
    const frac = this.hero.x / this.stopX;
    this.progressFill.width = Math.max(1, 298 * frac);
    this.shade.fillAlpha = Math.max(0, (this.dEnd - this.dStart) * 0.5 * frac);

    if (this.walking && this.surprise && this.hero.x >= this.surpriseX) this.burstIn();
    if (this.walking && this.hero.x >= this.stopX - 1) {
      this.walking = false;
      this.mark.setVisible(true);
      this.hint.setText(STR.walkAgain).setVisible(true);
    }
  }

  /** Прокрутка камеры за героем (как прежний startFollow: lerp 0.15, смещение 80, границы мира, целые px). */
  /** Подпись места: пока оно у края экрана, стоит целиком внутри, дальше - ровно над местом. */
  private lore: LoreTaps | null = null;
  private caption: { w: number; parts: (Phaser.GameObjects.Text | Phaser.GameObjects.Container | Phaser.GameObjects.Rectangle)[] } | null = null;

  private followHero(snap: boolean): void {
    const cam = this.cameras.main;
    const target = this.hero.x + 80 - W / 2;
    const sx = snap ? target : Phaser.Math.Linear(cam.scrollX, target, 0.15);
    cam.scrollX = Phaser.Math.Clamp(Math.floor(sx), 0, Math.max(0, this.camMaxX));
    if (this.caption) { const x = Math.min(this.poiX, Math.floor(cam.scrollX + vp().right - this.caption.w)); for (const o of this.caption.parts) o.setX(x); }
  }

  /** Развилка: 2–3 крупные карточки-картинки, под картинкой имя и польза; касание карточки сразу ведет туда. */
  private openFork(): void {
    this.forkOpen = true;
    Sound.click();
    this.hero.setTexture('hero-0').setFlipX(false);
    this.hero.y = 352;
    for (const o of [this.hint, this.progressBg, this.progressFill]) o.setVisible(false);
    const opts = game.options;
    const layer = this.add.container(0, 0).setScrollFactor(0).setDepth(500);
    layer.add(fullRect(this, 0x05030a, 0.62).setInteractive());
    layer.add(bold(txt(this, W / 2, 42, STR.forkTitle, FS.title, GLOW.gold), GLOW.gold));
    layer.add(txt(this, W / 2, 62, STR.forkHint, FS.body, GLOW.dim));
    const cw = opts.length > 2 ? FORK.w3 : FORK.w2, total = opts.length * cw + (opts.length - 1) * FORK.gap;
    // у элиты два правила: картинки на всей развилке ниже, чтобы строки поместились
    const PIC = FORK.pic - (opts.some((i) => isElite(game.optionNode(i))) ? 34 : 0);
    opts.forEach((idx, k) => {
      const node = game.optionNode(idx);
      const x = W / 2 - total / 2 + cw / 2 + k * (cw + FORK.gap), y = FORK.y;
      const card = this.add.container(x, y);
      const elite = isElite(node), foe = node.type === 'enemy';
      card.add(scorched(this, 0, 0, cw, FORK.h));
      const picY = -FORK.h / 2 + 18 + PIC / 2;
      card.add(placeFrame(this, 0, picY, cw - 34, PIC - 6, placeId(node), { seed: idx + game.node * 3, elite }));
      if (elite) card.add(bold(txt(this, 0, picY - PIC / 2 + 16, STR.foe.elite, FS.title, '#e8b8ff'), '#e8b8ff').setShadow(0, 1, '#1a0828', 4));
      const ty = picY + PIC / 2 + 11;
      const ink = foe ? GLOW.red : GLOW.gold;
      const name = bold(txt(this, 0, ty, this.nodeName(node), FS.title, ink), ink);
      if (name.width > cw - 38) name.setScale((cw - 38) / name.width);
      card.add(name);
      // Чужой календарь: что ждет за этой точкой
      const far = game.hasArt('farSight') ? game.aheadOf(idx).slice(0, 3) : [];
      if (far.length) {
        const fw = far.length * 42 + 8, fx = -(cw - 34) / 2 + fw / 2 + 4, fy = picY - PIC / 2 + 36;
        card.add([this.add.rectangle(fx, fy, fw, 64, 0x0a0610, 0.86).setStrokeStyle(1, 0xd8b060, 0.8), txt(this, fx, fy - 24, STR.trade.next, FS.body, GLOW.gold)]);
        far.forEach((n, i) => card.add(placeMini(this, fx + (i - (far.length - 1) / 2) * 42, fy, 34, 30, n)));
      }
      const gains = gainRow(this, 0, ty + 13, node, cw - 36);
      card.add(gains.box);
      // чем опасен враг: та же строка, что на постере боя; у элиты их две
      const tr = foe ? (game.enemyOf(node).traits ?? []).flatMap((id) => traitById(id) ?? []) : [];
      if (tr.length) {
        const t = txt(this, 0, ty + 15 + gains.h, tr.map((x) => x.poster ?? '').join('\n'), FS.body, GLOW.dim, [0.5, 0]).setAlign('center').setLineSpacing(-3);
        t.setWordWrapWidth(cw - 38);
        card.add(t);
      }
      card.setSize(cw, FORK.h).setInteractive({ useHandCursor: true });
      let armed = false;
      card.on('pointerdown', () => {
        armed = true;
        card.setScale(0.97);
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
      this.tweens.add({ targets: card, alpha: 1, y: { from: y + 14, to: y }, duration: 240, delay: k * 90, ease: 'Cubic.easeOut' });
    });
    // открыл раньше времени: можно закрыть, рассмотреть дорогу и коснуться указателя снова
    const v = vp();
    layer.add(menuButton(this, Math.min(v.right - 58, W / 2 + 258), 46, 96, 28, STR.bag.close, () => this.closeFork(layer)));
    layer.setScrollFactor(0, 0, true); // и детям — чтобы касания попадали при прокрученной камере
  }

  private closeFork(layer: Phaser.GameObjects.Container): void {
    if (!this.forkOpen) return;
    layer.destroy();
    this.forkOpen = false;
    for (const o of [this.hint, this.progressBg, this.progressFill]) o.setVisible(true);
    this.mark.setVisible(true);
  }

  private pickFork(idx: number, layer: Phaser.GameObjects.Container): void {
    Sound.click();
    game.choose(idx);
    touchRun();
    layer.destroy();
    // у моста над провалом своя локация: с развилки герой сворачивает туда и доходит сам
    if (game.turnAside()) { this.arrived = true; return fadeTo(this, 'Walk'); }
    this.arrive(); // выбор сделан — место загружается сразу
  }

  /** Гость (человек дороги или окаменевший гном): стоит на месте, пока герой не уйдет. */
  private standGuest(id: string): Phaser.GameObjects.Image {
    return this.add.image(this.surpriseX + 84, 353, guestTexture(this, id)).setOrigin(0.5, 1).setScale(0.8).setDepth(24).setTint(ambientTint(this.tEnd * 0.4));
  }

  /** Неожиданное событие: гость стоит у дороги с самого начала, герой доходит до него, открывается окно, потом идет дальше. */
  private burstIn(): void {
    const now = this.surprise!;
    this.surprise = null;
    this.walking = false;
    this.overlay?.close();
    this.guest = this.standing;
    this.time.delayedCall(350, () => openSurprise(this, now, () => this.refreshBar(), () => { this.guest = null; this.walking = true; }));
  }

  private arrive(): void {
    this.arrived = true;
    this.overlay?.close();
    Sound.startMusic(this.dEnd, game.isDeep);
    const node = game.current;
    // Остаток предзагрузки фона боя (если герой дошёл раньше, чем она закончилась по кадрам)
    if (node.type === 'enemy') (this.battlePreload ??= preloadBattle(this, this.place, game.darkness))();
    this.time.delayedCall(250, () => {
      if (node.type === 'enemy') fadeTo(this, 'Battle');
      else if (node.type === 'gates') fadeTo(this, 'Gates');
      else if (node.type === 'stones') fadeTo(this, 'Stones');
      else if (node.type === 'forge') fadeTo(this, 'Forge');
      else fadeTo(this, 'Encounter');
    });
  }
}
