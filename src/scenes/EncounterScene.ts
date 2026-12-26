import { betaImmortal } from '../core/testRun';
import { type SceneSkip, sceneSkip } from '../ui/sceneSkip';
import { glade } from '../core/wood';
import { gladeBackdrop } from '../ui/woodArt';
import Phaser from 'phaser';
import { guardVow } from '../ui/vow';
import { Sound } from '../audio/SoundEngine';
import { curioById, curioText } from '../core/curios';
import { EVENT_UI, ROUTE_CFG, STR, eventById } from '../core/data';
import { describeOutcome, fillOutcome, rollOption, type OptionRoll } from '../core/dice';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { endRun, hearSong, noteRoll, noteSeen, noteTalk, saveRun } from '../core/save';
import { depthOf } from '../visual/places';
import type { Card, EventOption, EventOutcome, RouteNode, SpellDef } from '../core/types';
import { showRewardedAd } from '../ui/ads';
import { openDeckPicker } from '../ui/deckPicker';
import { askTemper, canPayTemper, payTemperAsk, temperFull, temperLabel } from '../ui/temperPay';
import { ensureMinigameTextures } from '../ui/minigameViews';
import { backdrop } from '../ui/views';
import { HERO_SCALE, roadPlace, placeId } from '../ui/placeView';
import { CROSSINGS, placeCrossing, walkAcross, type Crossing } from '../ui/crossingView';
import { FS, W, button, fadeTo, topBar, txt, type PixText } from '../ui/widgets';
import { VIEW_MAX, fullRect, vp } from '../ui/viewport';
import { EventPanel, flyIcon, lineHeight, popIn, screenFlash, tintFlash, wrapLines } from '../ui/eventFx';
import { SparkFx } from '../ui/sparkFx';
import type { CardView } from '../ui/views';
import { openPackOverlay } from '../ui/packOverlay';
import { tidyTextures } from '../visual/textureCare';
import { uiPalette } from '../visual/palette';
import { ambientTint, generateSceneryTextures, type Scenery } from '../visual/scenery';
import { HALL_VOICE, addTavern, tavernOf, tavernPlan } from '../visual/tavernArt';
import { hallTalk } from '../core/tavern';
import { sayPlaque } from '../ui/speech';
import { placeDarkness } from '../visual/places';
import { CAMP_SCALE, PAPER_H, addCampFire, playMasteryScroll, playRuneInFire, registerCampArt, type CampFire } from '../visual/campArt';
import { lerpColor } from '../visual/palette';
import { ruleText, splitRule } from '../ui/spellText';
import { cardView, spellView } from '../ui/views';
import { masteryStrip } from '../ui/packOverlay';
import { MASTERY, RARITIES } from '../core/data';
import { masteryLevel, trackTitle } from '../core/economy';

/** Земля у костра (низ камней) и ряд кнопок. */
const CAMP_GROUND = 352;
const CAMP_POT = W / 2 + 104;
/** Низ кнопок ≤ 388: ниже — строка метки версии (y 391–398), на телефоне она сдвинута влево из-под скругления. */
const CAMP_BTN_Y = 372;

/** Окно события: верх рамки (под верхней полосой) и ширина; высота — по содержимому (≤ 300). */
const PANEL_TOP = 36;
const PANEL_W = 400;
const even = (v: number): number => Math.round(v / 2) * 2;

type Pos = Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform & { alpha: number; setAlpha(a: number): unknown };
/** Шаг появления: объекты, пауза до следующего шага, эффект; hold — шаг сам решает, когда идти дальше. */
interface Reveal { objs: Pos[]; gap?: number; at?: () => void; hold?: (next: () => void) => void }
type RowKind = 'hp' | 'gold' | 'rune' | 'spell' | 'mastery' | 'curio';
/** Что именно дал исход (разница до/после applyOutcome) — для анимаций наград. */
interface Gains {
  rune?: { card: Card; before: number };
  spell?: SpellDef;
  spellGold: boolean;
  mastery?: { track: string; from: number; to: number };
  curio?: string;
}

/** Итог визита за стол холдема (PokerScene → Encounter). */
export interface PokerReturn {
  eventId: string;
  optionIndex: number;
  /** Итог визита в золоте: net = выплата − бай-ин (может быть отрицательным). */
  total: number;
}

const isTavern = (n: RouteNode): boolean => n.type === 'event' && eventById(n.id).kind === 'tavern';

/**
 * Точки интереса без боя: события «Туман» (таверны, события с кубиком) и костёр.
 * До выбора видны только подписи и цена золотом; исход тайный. Опция с кубиком: choose → rolling (грань случайная,
 * пропуск в углу) → result; без кубика: choose → result.
 */
/** Мелькающая грань: любая, кроме той, что выпадет. */
const otherFace = (n: number): number => 1 + ((n + Math.floor(Math.random() * 5)) % 6);

export class EncounterScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private refreshBar!: () => void;
  private scenery?: Scenery;
  private fire?: CampFire;
  private campCard?: Phaser.GameObjects.Container;
  private box!: EventPanel;
  private fx?: SparkFx;
  private blocker?: Phaser.GameObjects.Zone;
  private opened = false;
  /** Строка «звучит песня» в окне исхода у барда. */
  private songLine = '';
  /** Мост на дороге: после события герой переходит по нему. */
  private cross: Crossing | null = null;
  private hero!: Phaser.GameObjects.Image;

  constructor() {
    super('Encounter');
  }

  create(data?: { poker?: PokerReturn }): void {
    tidyTextures(this);
    this.cameras.main.fadeIn(300);
    ensureMinigameTextures(this);
    // Phaser хранит data сцены до следующего start с данными — итог покера забираем один раз
    const poker = data?.poker;
    if (data) delete data.poker;
    const d = game.darkness;
    const node = game.current, tavern = isTavern(node);
    if (tavern) addTavern(this, tavernOf((node as { id: string }).id), 'hall', { place: game.place, dark: d });
    this.scenery = tavern ? undefined : game.wood ? gladeBackdrop(this, glade(game.wood)!.art, 400) : backdrop(this, d, 300, { seed: 3 + game.node * 5, place: game.place });
    if (!poker) saveRun('Encounter');
    if (tavern) Sound.playTheme('tavern', d);
    else if (game.wood) Sound.playTheme('wood', 0);
    else Sound.startMusic(d, game.isDeep);
    if (node.type === 'campfire') {
      this.refreshBar = topBar(this, STR.campfireTitle);
      this.layer = this.add.container(0, 0).setDepth(40);
      this.showCampfire();
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { Sound.campfireStop(); this.fire?.destroy(); this.fire = undefined; });
      return;
    }
    const cross = node.type === 'event' ? CROSSINGS[node.id] : undefined;
    this.cross = cross ? placeCrossing(this, Math.max(W / 2 + 60, vp().right - 210), cross, ambientTint(placeDarkness(game.place, d) * 0.4)) : null;
    if (!tavern && !cross) roadPlace(this, vp().right - 112, 354, placeId(node), { scale: 2.9, tint: ambientTint(placeDarkness(game.place, d) * 0.4) });
    this.hero = this.add.image(tavern ? tavernPlan(tavernOf((node as { id: string }).id), 'hall').hero : W / 2 - 230, tavern ? 362 : 352, 'hero-0').setOrigin(0.5, 1).setScale(HERO_SCALE).setTint(ambientTint(tavern ? 0.2 : placeDarkness(game.place, d)));
    this.refreshBar = topBar(this, eventById((node as { id: string }).id).title);
    this.layer = this.add.container(0, 0).setDepth(21);
    this.box = new EventPanel(this, W / 2, PANEL_TOP, PANEL_W, 20);
    this.fx = new SparkFx(this, 30);
    this.opened = false;
    this.songLine = '';

    if (node.type === 'event' && poker && poker.eventId === node.id) this.pokerDone(node.id, poker);
    else if (node.type === 'event') this.showEvent(node.id);
    if (tavern && !poker) void this.overhear((node as { id: string }).id);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.blocker = undefined; this.setSpeed(1); this.fx?.emitter.destroy(); this.fx = undefined; });
  }

  /** Чужие разговоры: одна-две реплики над столом гостей. */
  private async overhear(id: string): Promise<void> {
    const t = tavernOf(id), at = HALL_VOICE[t];
    await new Promise<void>((ok) => this.time.delayedCall(1500, () => ok()));
    for (const line of hallTalk(t)) {
      await sayPlaque(this, at.x, at.y, line, 'man', { side: at.side, width: at.width, tail: at.tail, depth: 18 }).done;
      await new Promise<void>((ok) => this.time.delayedCall(700, () => ok()));
    }
  }

  update(time: number): void {
    this.scenery?.update(0, time);
  }

  /** Исход получен: в сохранении событие уже пройдено. */
  private settled(): void {
    game.eventDone = true;
    saveRun('Encounter');
  }

  // ------------------------------------------------------------------ окно события (анимации v0.8)

  /** Ход времени: часы, твины и искры сцены. */
  private setSpeed(s: number): void {
    this.time.timeScale = s;
    this.tweens.timeScale = s;
    this.fx?.setTimeScale(s);
  }

  private skip: SceneSkip | null = null;
  /** Пока идёт анимация — экран под «заслонкой»: пропуск серыми буквами в углу; onTap - касание листает дальше. */
  private busy(on: boolean, onTap?: () => void, onSkip?: () => void): void {
    this.blocker?.destroy();
    this.blocker = undefined;
    this.skip?.off();
    this.skip = null;
    if (!on) { this.setSpeed(1); return; }
    const z = this.add.zone(VIEW_MAX.left, VIEW_MAX.top, VIEW_MAX.right - VIEW_MAX.left, VIEW_MAX.bottom - VIEW_MAX.top).setOrigin(0).setDepth(50).setInteractive();
    if (onTap) z.on('pointerup', onTap);
    else this.skip = sceneSkip(this, onSkip, { depth: 60, delay: 700 });
    this.blocker = z;
  }

  /**
   * Показ шага окна: рамка раскрывается/подстраивается под высоту h, затем объекты появляются по очереди
   * (осадка 4 px, два шага прозрачности). hold — шаг ждёт своей анимации (свиток) и сам зовёт next.
   */
  private present(h: number, steps: Reveal[], done?: () => void): void {
    this.busy(true);
    const target = new Map<Pos, number>();
    steps.forEach((s) => s.objs.forEach((o) => { target.set(o, o.alpha); o.setAlpha(0); }));
    const first = !this.opened;
    this.opened = true;
    if (first) Sound.cardDeal(0);
    const run = (i: number): void => {
      if (i >= steps.length) { this.busy(false); done?.(); return; }
      const s = steps[i];
      s.objs.forEach((o) => { if (o.active) popIn(this, o, 4, target.get(o) ?? 1); });
      if (s.hold) { s.hold(() => run(i + 1)); return; }
      s.at?.();
      this.time.delayedCall(s.gap ?? 0, () => run(i + 1));
    };
    this.box.resize(h, first ? 320 : 200, () => run(0));
  }

  /** Текст построчно (каждая строка — отдельный объект для появления по очереди). */
  private textBlock(text: string, size: number, y: number, color: string, width = 360): { lines: PixText[]; y: number } {
    const lh = lineHeight(this, size);
    const lines = wrapLines(this, text, size, width).map((s, i) => txt(this, W / 2, y + i * lh, s, size, color, [0.5, 0]));
    this.layer.add(lines);
    return { lines, y: y + lines.length * lh - 4 };
  }

  private showEvent(id: string): void {
    const ev = eventById(id);
    const ui = uiPalette(game.darkness);
    this.layer.removeAll(true);
    const title = txt(this, W / 2, PANEL_TOP + 14, ev.title, FS.title, ui.text, [0.5, 0]).setWordWrapWidth(368);
    this.layer.add(title);
    const body = this.textBlock(ev.text, FS.body, title.y + title.height + 12, ui.text);
    let y = body.y + 30;
    const btns = ev.options.map((opt, i) => {
      const cost = opt.temper ? game.temperCost : opt.cost;
      const label = opt.temper ? temperLabel(STR.temperFor, STR.temperFree, STR.temperAd) : cost ? fmt(STR.minigames.dice.optionCost, { label: opt.label, c: cost }) : opt.label;
      const b = button(this, W / 2, y, 344, 30, label, () => this.choose(id, i));
      if (opt.temper ? !canPayTemper() : cost && game.gold < cost) b.setEnabled(false);
      // платить за еду и ночлег здоровому незачем
      const heals = !!opt.cost && !!opt.outcomes?.length && opt.outcomes.every((o) => Object.keys(o).every((k) => ['weight', 'outcome', 'hp'].includes(k)) && (o.hp?.[0] ?? 0) > 0);
      if (heals && game.hp >= game.maxHp) b.setLabel(`${opt.label} · ${STR.healthy.toLowerCase()}`).setEnabled(false);
      if (opt.dice && EVENT_UI.dieIconBeforeChoice) b.add(this.add.image(-344 / 2 + 14, 0, 'icon-die'));
      this.layer.add(b);
      y += 38;
      return b;
    });
    const h = y - 38 + 15 + 16 - PANEL_TOP;
    this.present(h, [
      { objs: [title], gap: 140 },
      ...body.lines.map((l) => ({ objs: [l], gap: 70 })),
      ...btns.map((b) => ({ objs: [b], gap: 90 })),
    ]);
  }

  private choose(eventId: string, index: number): void {
    const opt = eventById(eventId).options[index];
    if (opt.temper) return this.eventTemper(eventId);
    if (opt.minigame?.type === 'poker') {
      fadeTo(this, 'Poker', { table: opt.minigame.table, eventId, optionIndex: index });
      return;
    }
    if (opt.cost) {
      if (game.gold < opt.cost) return;
      game.gold -= opt.cost;
      this.refreshBar();
    }
    if (eventId === 'bard') {
      // послушать - дорожная или грустная, заказать свою - застольная или дорожная; звучит по кругу до «Далее»
      const { song, fresh } = hearSong(index === 0 ? ['sad', 'road'] : ['merry', 'road']);
      this.songLine = fmt(fresh ? STR.songs.fresh : STR.songs.plays, { name: song.name });
      Sound.playSong(song.id);
    }
    if (opt.met) noteTalk(opt.met);
    if (opt.dice) this.throwDie(eventId, index, false);
    else this.applyAndShow(rollOption(opt, Math.random));
  }

  /** Бросок кубика; исход виден до того, как применен, и один раз за событие его можно перебросить. */
  private throwDie(eventId: string, index: number, again: boolean): void {
    const opt = eventById(eventId).options[index], r = rollOption(opt, game.diceRnd(eventId, index, again));
    if (r.roll === undefined) return this.applyAndShow(r);
    noteRoll(r.roll);
    this.showRoll(opt, r, again ? undefined : () => showRewardedAd(this, () => this.throwDie(eventId, index, true)));
  }

  /** Закалить руну в печи события: правила костра, событие после этого продолжается. */
  private eventTemper(eventId: string): void {
    askTemper(this, (ad) => openDeckPicker(this, fmt(STR.temperPick, { n: game.temperPower(ROUTE_CFG.campfire.upgradeAmount) }), (c) => payTemperAsk(this, ad, c, () => {
      if (!game.campTemper(c.uid, ad)) return;
      saveRun('Encounter');
      Sound.coin();
      Sound.campfireUpgrade();
      this.refreshBar();
      this.showEvent(eventId);
      // закаленная руна остается висеть над печью, пока игрок не выберет дальше
      const x = vp().right - 112, v = cardView(this, x, 128, c);
      const t = txt(this, x, 182, fmt(STR.runeTempered, { p: c.power }), FS.body, '#ffd890').setStroke('#120a08', 3);
      this.layer.add([v, t]);
      popIn(this, v);
    }), { skipCapped: true }));
  }

  /** Цепной мост: сперва герой доходит до мешка, потом видно, чем кончилось. */
  private toSack(opt: EventOption, done: () => void): void {
    const c = this.cross;
    if (c?.id !== 'bridge' || opt !== eventById('bridge').options[0]) return done();
    this.layer.removeAll(true);
    this.box.hide();
    this.tweens.add({ targets: this.hero, alpha: 1, duration: 160, onComplete: () => walkAcross(this, this.hero, c, (c.left + c.right) / 2 - 14, () => { this.hero.setTexture('hero-0'); c.dropSack(); this.time.delayedCall(260, done); }) });
  }

  /** Окно броска: подпись выбранного варианта и кубик на «столе»; после появления — бросок (исход уже выбран ядром). */
  private showRoll(opt: EventOption, r: OptionRoll, again?: () => void): void {
    this.layer.removeAll(true);
    const ui = uiPalette(game.darkness);
    const t = txt(this, W / 2, PANEL_TOP + 14, opt.label, opt.label.length <= 22 ? FS.title : FS.body, ui.text, [0.5, 0]).setWordWrapWidth(368);
    this.layer.add(t);
    const dieY = even(t.y + t.height + 56);
    const shadow = this.add.rectangle(W / 2, dieY + 26, 40, 4, 0x000000, 0.2);
    const die = this.add.image(W / 2, dieY, 'die-6').setScale(3);
    this.layer.add([shadow, die]);
    const by = dieY + 62;
    die.setVisible(false);
    shadow.setVisible(false);
    this.present(by + 15 + 16 - PANEL_TOP, [{ objs: [t], gap: 160 }], () => {
      die.setVisible(true);
      shadow.setVisible(true);
      this.rollDice(r, die, shadow, by, again, opt);
    });
  }

  /**
   * Бросок: кубик летит с места кнопки дугой, кувыркается гранями (повороты по 90°), бьётся о стол с пылью
   * и тремя затухающими отскоками в такт звуку. Грань r.roll: чем больше, тем лучше исход.
   * Касание во время полёта — сразу итог броска; после — сразу окно исхода.
   */
  private rollDice(r: OptionRoll, die: Phaser.GameObjects.Image, shadow: Phaser.GameObjects.Rectangle, hintY: number, again: (() => void) | undefined, opt: EventOption): void {
    const D = STR.minigames.dice;
    const ui = uiPalette(game.darkness);
    const hint = txt(this, W / 2, hintY, D.tapToSkip, FS.body, ui.textDim);
    this.layer.add(hint);
    const rx = die.x, ry = die.y;
    const sx = W / 2 - 66, sy = hintY;
    const AIR = 420, B = [150, 94, 58], HB = [12, 5, 2];
    const total = AIR + B[0] + B[1] + B[2];
    let landed = false, finished = false, lastFlip = -1;
    const contact = () => {
      landed = true;
      Sound.dice();
      this.fx?.smoke(rx, ry + 24, ui.style === 'light' ? [0xb89870, 0xd8c098] : [0x6a5a78, 0x3a3048], 8);
    };
    die.setPosition(sx, sy);
    const counter = this.tweens.addCounter({
      from: 0, to: total, duration: total,
      onUpdate: (tw) => {
        const t = tw.getValue() ?? 0;
        let x = rx, y = ry, ang = 0;
        if (t < AIR) {
          const u = t / AIR;
          x = sx + (rx - sx) * u;
          y = sy + (ry - sy) * u - 4 * 64 * u * (1 - u);
          ang = 90 * (Math.floor(t / 70) % 4);
        } else {
          if (!landed) contact();
          let t2 = t - AIR;
          for (let k = 0; k < B.length; k++) {
            if (t2 < B[k]) { const u = t2 / B[k]; y = ry - 4 * HB[k] * u * (1 - u); break; }
            t2 -= B[k];
          }
        }
        const flip = Math.floor(t / 70);
        // за 140 мс до стола грань уже та, что выпала: на столе число не меняется
        if (flip !== lastFlip) { lastFlip = flip; die.setTexture(`die-${t < AIR - 140 ? otherFace(r.roll ?? 6) : r.roll}`); }
        die.setPosition(even(x), even(y)).setAngle(ang);
        shadow.setX(even(x)).setAlpha(0.2 * Phaser.Math.Clamp(1 - (ry - y) / 90, 0.2, 1));
      },
      onComplete: () => finish(),
    });
    let gone = false;
    const go = () => {
      if (gone) return;
      gone = true;
      this.busy(false);
      this.toSack(opt, () => this.applyAndShow(r));
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      counter.stop();
      if (!landed) contact();
      die.setPosition(rx, ry).setAngle(0).setTexture(`die-${r.roll}`);
      shadow.setPosition(rx, ry + 26).setAlpha(0.2);
      this.fx?.burst(rx, ry, ui.accent, 14, 40);
      hint.destroy();
      const rolled = txt(this, W / 2, hintY, fmt(D.rolled, { n: r.roll ?? 0 }), FS.title, ui.text);
      this.layer.add(rolled);
      popIn(this, rolled);
      if (again) {
        // исход известен, но еще не случился: принять или бросить снова
        this.busy(false);
        const what = txt(this, W / 2, hintY + 22, describeOutcome(r.result), FS.body, ui.text).setWordWrapWidth(360);
        const y = hintY + 56, pick = (fn: () => void) => () => { if (gone) return; fn(); };
        this.box.resize(y + 15 + 16 - PANEL_TOP, 160, () => {
          this.layer.add([what, button(this, W / 2 - 92, y, 172, 30, D.accept, pick(go)), button(this, W / 2 + 92, y, 172, 30, D.again, pick(() => { gone = true; again(); }))]);
        });
        return;
      }
      this.busy(true, go);
      this.time.delayedCall(950, go);
    };
    this.busy(true, undefined, finish);
  }

  /**
   * Применить исход, звук и окно итога (для кубика — «Выпало: N» в заголовке). Если предел (HP ≥ 1, золото ≥ 0, Сила ≥ 1)
   * срезал потерю, текст исхода получает фактическое число, а не выпавшее.
   */
  private applyAndShow(r: OptionRoll): void {
    const res = r.result;
    const roll = r.roll;
    const before = {
      hp: game.hp,
      gold: game.gold,
      power: new Map(game.deck.map((c) => [c.uid, c.power] as const)),
      spells: game.spells.length,
      curios: game.curios.length,
      mastery: { ...game.mastery },
    };
    const meet = game.meetGold; // прибавка артефакта за встречу - отдельной строкой, в текст исхода не входит
    const had = new Set(game.spells);
    const log = game.applyOutcome(res);
    game.tally.events++;
    this.settled();
    if (game.hp <= 0) { /* звук поражения — в done() */ }
    else if (res.spell || res.mastery || res.curio) Sound.cast(3);
    else if ((res.gold ?? 0) > 0) Sound.coin();
    else if ((res.hp ?? 0) < 0 || (res.upgradeRandom ?? 0) < 0) Sound.hurt();
    const rune = game.deck.find((c) => before.power.has(c.uid) && before.power.get(c.uid) !== c.power);
    const spell = game.spells.length > before.spells ? game.spells.find((s) => !had.has(s)) : game.offer?.found && game.offer.cards[0].kind === 'spell' ? game.offer.cards[0].spell : undefined;
    if (spell) noteSeen([spell.id]);
    const track = Object.keys(game.mastery).find((t) => masteryLevel(game.mastery, t) > masteryLevel(before.mastery, t));
    const actual: EventOutcome = { ...res };
    if (res.hp) actual.hp = game.hp - before.hp; // и лечение: у полного здоровья «+14 HP» было бы неправдой
    if ((res.gold ?? 0) < 0) actual.gold = game.gold - before.gold - meet;
    if (res.upgradeRandom) actual.upgradeRandom = rune ? rune.power - (before.power.get(rune.uid) ?? rune.power) : 0;
    // полное здоровье: вместо «+0 HP» - что лечить нечего
    const full = (res.hp ?? 0) > 0 && !actual.hp;
    if (full) log[0] = STR.healthy;
    const text = fillOutcome(full ? r.template.replace(/: \+\{hp\} HP\.?/, '.') : r.template, actual);
    const g: Gains = {
      rune: rune ? { card: rune, before: before.power.get(rune.uid) ?? rune.power } : undefined,
      spell,
      spellGold: !!res.spell && !spell && game.gold - before.gold - meet !== (res.gold ?? 0),
      mastery: track ? { track, from: masteryLevel(before.mastery, track), to: masteryLevel(game.mastery, track) } : undefined,
      curio: game.curios.length > before.curios ? game.curios[game.curios.length - 1] : undefined,
    };
    if (roll !== undefined) this.done(fmt(STR.minigames.dice.rolled, { n: roll }), text, log, roll, res, g);
    else this.done(text, '', log, undefined, res, g);
  }

  /** Какая строка журнала applyOutcome к какой награде относится (порядок как в GameState.applyOutcome). */
  private rowKinds(res: EventOutcome | undefined, log: string[], g?: Gains): (RowKind | undefined)[] {
    const k: (RowKind | undefined)[] = log.map(() => undefined);
    if (!res || !g) return k;
    let i = 0;
    if (res.hp && i < log.length) k[i++] = 'hp';
    if (res.gold && i < log.length) k[i++] = 'gold';
    if (res.upgradeRandom && i < log.length) k[i++] = res.upgradeRandom > 0 && !g.rune ? 'gold' : 'rune';
    let end = log.length;
    if (end > i && log[end - 1] === fmt(STR.economy.meetGold, { n: game.meetGold })) k[--end] = 'gold';
    if (res.curio && end > i) k[--end] = g.curio ? 'curio' : 'gold';
    if (res.spell && end > i && (g.spell || g.spellGold)) k[--end] = g.spell ? 'spell' : 'gold';
    for (; i < end; i++) k[i] = 'mastery';
    return k;
  }

  /** Строка награды: иконка + текст; цвет — прибыль/убыток (знак числа дублирует цвет). */
  private rewardRow(line: string, kind: RowKind | undefined, y: number, g?: Gains): Phaser.GameObjects.Container {
    const ui = uiPalette(game.darkness);
    const light = ui.style === 'light';
    const n = Number(line.match(/[-+]?\d+/)?.[0] ?? 0);
    const bad = (kind === 'hp' || kind === 'gold') ? n < 0 : kind === 'rune' && !!g?.rune && g.rune.card.power < g.rune.before;
    const good = (kind === 'hp' || kind === 'gold') ? n > 0 : kind === 'rune' ? !bad : kind === 'spell' || kind === 'curio';
    const color = bad ? (light ? '#a4241a' : '#ff8a7a') : good ? (light ? '#2c6a1c' : '#8ee07a') : ui.text;
    const c = this.add.container(W / 2, y);
    const t = txt(this, 0, 0, line, FS.body, color);
    const key = kind === 'hp' ? 'icon-heart' : kind === 'gold' ? 'icon-coin' : kind === 'rune' ? 'icon-flame'
      : kind === 'curio' && g?.curio ? `curio-${g.curio}` : kind === 'spell' && g?.spell ? (this.textures.exists(`sicon-${g.spell.id}`) ? `sicon-${g.spell.id}` : 'icon-unknown') : '';
    if (key) {
      const icon = this.add.image(0, 0, key).setScale(key.startsWith('sicon-') || key.startsWith('curio-') ? 1 : 2);
      const total = icon.displayWidth + 6 + t.width;
      icon.setX(even(-total / 2 + icon.displayWidth / 2));
      t.setX(Math.round(-total / 2 + icon.displayWidth + 6 + t.width / 2));
      c.add(icon);
      c.setData('icon', icon);
    }
    c.add(t);
    c.setData('n', n);
    return c;
  }

  /** Эффект строки награды: монеты/сердца летят в верхнюю полосу, урон — красная вспышка и тряска. */
  private rowFx(kind: RowKind | undefined, row: Phaser.GameObjects.Container): void {
    const n = row.getData('n') as number;
    const icon = row.getData('icon') as Phaser.GameObjects.Image | undefined;
    const ix = row.x + (icon?.x ?? 0), iy = row.y;
    if (kind === 'gold' && n > 0) {
      const k = Math.min(6, n);
      for (let i = 0; i < k; i++) {
        flyIcon(this, 'icon-coin', ix, iy, 148, 12, {
          delay: i * 60, ms: 480,
          onArrive: () => { if (i === 0 || i === k - 1) Sound.coin(); if (i === k - 1) this.refreshBar(); },
        });
      }
    } else if (kind === 'hp' && n > 0) {
      const k = Math.min(4, Math.max(2, Math.ceil(n / 5)));
      for (let i = 0; i < k; i++) {
        flyIcon(this, 'icon-heart', ix, iy, 39, 12, { delay: i * 70, ms: 520, onArrive: () => { if (i === k - 1) this.refreshBar(); } });
      }
    } else if (kind === 'hp' && n < 0) {
      screenFlash(this, 0xc01818, 0.28);
      this.refreshBar();
    } else this.refreshBar();
  }

  /** Возврат из-за стола: outcome опции и итог визита. */
  private pokerDone(eventId: string, p: PokerReturn): void {
    const P = STR.minigames.poker;
    const opt = eventById(eventId).options[p.optionIndex];
    game.tally.events++;
    const sum = p.total > 0 ? fmt(P.summaryWin, { v: p.total }) : p.total < 0 ? fmt(P.summaryLose, { v: -p.total }) : P.summaryEven;
    const extra = game.tableBonus(p.total);
    this.settled();
    this.done(P.title, opt?.outcome ?? '', extra ? [sum, fmt(STR.economy.tableGold, { n: extra })] : [sum]);
  }

  // ------------------------------------------------------------------ костёр (арт v2)

  /** Ночь у костра: место темнеет ступенями, огонь в центре — главный свет; герой сидит у огня слева. */
  private showCampfire(): void {
    registerCampArt(this);
    Sound.campfireStart();
    // крупный объект места (арка, дольмен) стоит ровно за огнём и просвечивал между языками — у костра его прячем
    const lm = game.wood ? null : generateSceneryTextures(this, { darkness: game.darkness, groundY: 300, seed: 3 + game.node * 5, place: game.place }).keys.landmark;
    if (lm) this.children.list.forEach((o) => { if (o instanceof Phaser.GameObjects.Image && o.texture.key === lm) o.setVisible(false); });
    // ночь вокруг огня — ровная заливка ('camp-dark' 0x07040c × 0.55) на весь экран
    if (game.wood) fullRect(this, 0x1a1440, 0.3).setDepth(5); // в Асгале светло до конца: только вечер
    else fullRect(this, 0x07040c, 0.55).setDepth(5);
    // стоянка та же, что на дороге: палатка наверху, ящик и обломок колонны внизу; котелок снят с огня и стоит рядом
    const under = !game.wood && !!depthOf(game.place);
    // в Асгале людей нет: ни палатки, ни котелка, только огонь на траве
    if (!game.wood) {
      this.add.image(CAMP_POT, CAMP_GROUND + 4, 'camp-pot').setOrigin(0.5, 1).setScale(2).setDepth(17);
      this.add.particles(CAMP_POT, CAMP_GROUND - 30, 'px', { lifespan: 1700, speedY: { min: -16, max: -9 }, speedX: { min: -4, max: 5 }, x: { min: -8, max: 8 }, scale: { start: 1, end: 2.4 }, alpha: { start: 0.28, end: 0 }, tint: 0xc8c4cc, frequency: 260 }).setDepth(17);
      this.add.image(W / 2 + (under ? 3 : -8), CAMP_GROUND + 2, under ? 'place-campdeep' : 'place-campfire').setOrigin(0.5, 1).setScale(3.4).setTint(0xb08a78).setDepth(6);
    }
    this.fire = addCampFire(this, W / 2, CAMP_GROUND, 10);
    this.add.image(W / 2 - (game.wood ? 118 : 150), CAMP_GROUND - 4, 'hero-sit').setOrigin(0.5, 1).setScale(CAMP_SCALE).setDepth(8)
      .setTint(lerpColor(0xffffff, 0xffb070, 0.35));
    this.campMenu();
  }

  /** Отдых один раз, закалка за золото сколько угодно раз, «В путь» когда захочет. Огонь не перекрыт. */
  private campMenu(note = game.wood ? STR.asgal.campText : STR.campfireText): void {
    this.layer.removeAll(true);
    const heal = game.restHp(ROUTE_CFG.campfire.healPercent);
    const amt = game.temperPower(ROUTE_CFG.campfire.upgradeAmount), healthy = game.hp >= game.maxHp && !game.restGrows;
    this.layer.add(txt(this, W / 2, 58, game.canTemper ? note : temperFull(), FS.body, game.wood ? '#fff8e0' : '#f4dcb0').setWordWrapWidth(560).setStroke(game.wood ? '#0a2030' : '#120a08', game.wood ? 4 : 2));
    const rest = button(this, W / 2 - 200, CAMP_BTN_Y, 190, 30, game.eventDone ? STR.campRested : healthy ? STR.healthy : `${STR.rest} (+${Math.min(heal, game.maxHp - game.hp)} HP)`, () => guardVow(this, 'rest', () => this.campRest(heal)));
    if (healthy || game.eventDone) rest.setEnabled(false).setAlpha(0.7);
    const temper = button(this, W / 2, CAMP_BTN_Y, 190, 30, temperLabel(STR.temperFor, STR.temperFree, STR.temperAd), () => {
      askTemper(this, (ad) => openDeckPicker(this, fmt(STR.temperPick, { n: amt }), (c) => payTemperAsk(this, ad, c, () => this.campTemper(c.uid, ad)), { skipCapped: true }));
    });
    if (!canPayTemper()) temper.setEnabled(false);
    this.layer.add([rest, temper, button(this, W / 2 + 200, CAMP_BTN_Y, 190, 30, STR.continue, () => { game.advance(); if (game.wood) saveRun('Wood'); fadeTo(this, game.wood ? 'Wood' : 'Walk'); })]);
  }

  private campRest(heal: number): void {
    const d = game.heal(heal);
    game.rested();
    game.tally.camp.rest++;
    this.settled();
    Sound.campfireUpgrade();
    this.fire?.flare(1);
    this.refreshBar();
    this.campMenu();
    const t = txt(this, W / 2 - 130, CAMP_GROUND - 84, `+${d} HP`, FS.title, '#9ef08a').setStroke('#0a1408', 2);
    this.layer.add(t);
    const y0 = t.y, p = { t: 0 };
    this.tweens.add({ targets: p, t: 1, duration: 900, ease: 'Quad.easeOut', onUpdate: () => t.setY(Math.round((y0 - 24 * p.t) / 2) * 2) });
  }

  /** Закалка: настоящая карта руны опускается в огонь, раскаляется, выходит с насечкой и новой Силой. Потом можно еще. */
  private campTemper(uid: number, ad = false): void {
    const card = game.deck.find((c) => c.uid === uid);
    if (!card || !this.fire) return;
    const before = card.power, level = game.campTemper(uid, ad);
    if (!level) return;
    this.layer.removeAll(true);
    this.campCard?.destroy();
    saveRun('Encounter');
    Sound.coin();
    this.refreshBar();
    const v = cardView(this, W / 2, 440, { ...card, power: before, tempered: level - 1 });
    v.setDepth(30);
    this.campCard = v;
    this.busy(true);
    Sound.campfireStoneTap();
    const restX = W / 2 + 150, restY = 196;
    this.time.delayedCall(560, () => Sound.campfireRuneBurn());
    playRuneInFire(this, this.fire, v, {
      level, restX, restY,
      onHot: () => { v.powerText.setText(String(card.power)); Sound.campfireUpgrade(); },
      onDone: () => {
        this.busy(false);
        this.campMenu();
        this.layer.add(txt(this, restX, restY + 56, fmt(STR.runeTempered, { p: card.power }), FS.body, '#ffd890').setStroke('#120a08', 2));
      },
    });
  }

  /** QA (dev): закалить руну без выбора из колоды. */
  qaTemper(uid: number): void { this.campTemper(uid); }

  /** QA (dev): показать свиток мастерства над огнём (уровень трека не меняется). */
  qaMastery(): void {
    if (!this.fire) return;
    this.layer.removeAll(true);
    this.campCard?.destroy();
    const track = Object.keys(game.mastery)[0] ?? MASTERY.tracks[0].id;
    const from = Math.min(MASTERY.maxLevel - 1, masteryLevel(game.mastery, track));
    this.campScroll(trackTitle(track), from, from + 1, MASTERY.maxLevel);
  }

  /** Свиток мастерства над огнём (для паков мастерства и исходов событий). */
  private campScroll(title: string, from: number, to: number, max: number): void {
    if (!this.fire) return;
    Sound.masteryScroll();
    playMasteryScroll(this, this.fire, W / 2, 136, {
      title, from, to, max,
      levelText: fmt(STR.economy.masteryLevelUp, { a: from, b: to }),
      makeText: (x, y, s, size, color) => txt(this, x, y, s, size, color),
      onLevel: (l) => Sound.masteryLevelUp(l),
      onDone: () => this.campResult('', ''),
    }, 30);
  }

  /** Итог у костра: строка и «Дальше» на месте кнопок (сцена с огнём остаётся видна). */
  private campResult(_title: string, line: string): void {
    if (line) this.layer.add(txt(this, W / 2, 40, line, FS.body, '#f4dcb0').setStroke('#120a08', 2));
    this.layer.add(button(this, W / 2, CAMP_BTN_Y, 200, 30, STR.ok, () => {
      game.advance();
      fadeTo(this, 'Walk');
    }));
  }

  /**
   * Окно итога: заголовок (и кубик), текст исхода построчно, строки наград с эффектами,
   * сцена награды (руна под молотом, заклинание со вспышкой редкости, свиток мастерства), «Дальше».
   */
  /** Дальше по тропе; найденному артефакту не хватило слота - сначала выбор, что уступит место. */
  private leave(): void {
    if (!game.offer?.found) {
      const go = (): void => { game.advance(); fadeTo(this, 'Walk'); };
      if (!this.cross) return go();
      this.layer.removeAll(true);
      this.box.hide();
      this.tweens.add({ targets: this.hero, alpha: 1, duration: 200, onComplete: () => walkAcross(this, this.hero, this.cross!, vp().right + 40, go) });
      return;
    }
    openPackOverlay(this, game.offer, () => { game.offer = null; saveRun('Encounter'); this.leave(); });
  }

  private done(title: string, text: string, log: string[], roll?: number, res?: EventOutcome, g?: Gains): void {
    const ui = uiPalette(game.darkness);
    if (betaImmortal() && game.hp <= 0) game.hp = 1;
    const dead = game.hp <= 0;
    this.layer.removeAll(true);
    const steps: Reveal[] = [];
    // гибель в событии: заголовок как у поражения в бою, исход события — строкой ниже
    if (dead) {
      text = roll !== undefined ? text : [title, text].filter(Boolean).join('\n');
      title = STR.defeat;
    }
    const t = txt(this, W / 2, PANEL_TOP + 14, title, FS.title, ui.text, [0.5, 0]).setWordWrapWidth(roll !== undefined ? 300 : 368);
    this.layer.add(t);
    const head: Pos[] = [t];
    if (roll !== undefined && !dead) {
      const d = this.add.image(W / 2 - 160, PANEL_TOP + 22, `die-${roll}`).setScale(2);
      this.layer.add(d);
      head.push(d);
    }
    steps.push({ objs: head, gap: 140, at: dead ? () => { Sound.defeat(); screenFlash(this, 0x800010, 0.35); } : undefined });
    let y = t.y + t.height + 12;
    if (text) {
      const b = this.textBlock(text, FS.body, y, ui.text);
      b.lines.forEach((l) => steps.push({ objs: [l], gap: 70 }));
      y = b.y + 14;
    }
    if (this.songLine && !dead) {
      const b = this.textBlock(this.songLine, FS.body, y - 4, ui.textDim);
      b.lines.forEach((l) => steps.push({ objs: [l], gap: 120 }));
      y = b.y + 12;
    }
    const kinds = this.rowKinds(res, log, g);
    log.forEach((line, i) => {
      const k = kinds[i];
      if (k === 'mastery' && g?.mastery) return; // уровень покажет свиток
      if (!line) { y += 8; return; }
      const row = this.rewardRow(line, k, y + 6, g);
      this.layer.add(row);
      y += 20;
      if (k === 'curio' && g?.curio) {
        const d = txt(this, W / 2, y + 8, curioText(curioById(g.curio)), FS.body, ui.textDim, [0.5, 0]).setWordWrapWidth(360);
        this.layer.add(d);
        steps.push({ objs: [d], gap: 0 });
        y += d.height + 8;
      }
      steps.push({ objs: [row], gap: k === 'gold' || k === 'hp' ? 420 : 90, at: () => this.rowFx(k, row) });
    });
    if (!dead && g?.mastery) {
      const m = g.mastery;
      const cy = even(y + 6 + PAPER_H / 2);
      steps.push({
        objs: [],
        hold: (next) => {
          registerCampArt(this);
          Sound.masteryScroll();
          const fx = this.fx;
          const sc = playMasteryScroll(this, {
            flare: () => fx?.burst(W / 2, cy + 40, 0xffb040, 10, 60),
            sparks: (x, yy, k = 6, spread = 24) => fx?.burst(x, yy, 0xffc860, k, spread),
          }, W / 2, cy, {
            title: trackTitle(m.track), from: m.from, to: m.to, max: MASTERY.maxLevel,
            levelText: fmt(STR.economy.masteryLevelUp, { a: m.from, b: m.to }),
            makeText: (x, yy, s, size, color) => txt(this, x, yy, s, size, color),
            onLevel: (l) => Sound.masteryLevelUp(l),
            onDone: () => this.time.delayedCall(250, next),
          }, 22);
          this.layer.add(sc);
        },
      });
      // К1: что именно выросло — рецепт значками и «было → стало»
      const strip = masteryStrip(this, m.track, m.from, m.to, W / 2, even(cy + PAPER_H / 2 + 24));
      this.layer.add(strip);
      steps.push({ objs: [strip], gap: 200 });
      y = strip.y + 18;
    } else if (!dead && (g?.rune || g?.spell)) {
      const both = !!(g.rune && g.spell); let below = 0;
      const cy = even(y + 8 + 42);
      if (g.rune) {
        const { card, before } = g.rune;
        const v = cardView(this, both ? W / 2 - 60 : W / 2, cy, { ...card, power: before });
        this.layer.add(v);
        steps.push({ objs: [v], gap: 900, at: () => this.time.delayedCall(320, () => this.strikeRune(v, card.power, before)) });
      }
      if (g.spell) {
        const s = g.spell;
        const v = spellView(this, both ? W / 2 + 60 : W / 2, cy, s).setScale(2);
        this.layer.add(v);
        // что дали, видно сразу: правило под картинкой, у проклятой вещи с ценой
        const { effect, curse } = splitRule(s.full), RW = 330;
        const good = ruleText(this, W / 2, cy + 48, effect, { w: RW, ink: ui.text, accent: '#ffc860', center: true });
        const bad = curse ? ruleText(this, W / 2, good.bottom + 2, curse[0].toUpperCase() + curse.slice(1), { w: RW, ink: '#ff8a8a', accent: '#ff8a8a', center: true }) : null;
        const words = [...good.items, ...(bad?.items ?? [])] as Phaser.GameObjects.Text[];
        this.layer.add(words); below = (bad ?? good).bottom;
        const color = Phaser.Display.Color.HexStringToColor(RARITIES[s.rarity].color).color;
        steps.push({
          objs: [v, ...words], gap: 600,
          at: () => {
            Sound.packRarity(s.rarity);
            if (s.rarity === 'cursed') { this.fx?.smoke(v.x, v.y + 30, [0x8a1020, 0x1a0408], 10); this.fx?.smoke(v.x, v.y - 10, [0x5a0a14, 0x0a0204], 8); }
            else this.fx?.burst(v.x, v.y, color, s.rarity === 'legendary' || s.rarity === 'epic' ? 22 : 14, 56);
          },
        });
      }
      y = Math.max(cy + 42 + 4, below);
    }
    const by = y + 26;
    const b = dead
      ? button(this, W / 2, by, 200, 30, STR.ok, () => fadeTo(this, 'Result', { record: endRun('lose') }))
      : button(this, W / 2, by, 200, 30, game.offer?.found ? STR.economy.foundPick : STR.ok, () => { b.setEnabled(false); this.leave(); });
    this.layer.add(b);
    steps.push({ objs: [b], gap: 0 });
    if (dead || !log.length) this.refreshBar();
    this.present(Math.min(300, by + 15 + 16 - PANEL_TOP), steps, () => this.refreshBar());
  }

  /** Удар молота по руне: вспышка (белая — усиление, красная — трещина), искры, новая Сила и «+N»/«−N» рядом. */
  private strikeRune(v: CardView, after: number, before: number): void {
    if (!v.active) return;
    const up = after > before;
    Sound.campfireStoneTap();
    if (up) Sound.campfireUpgrade();
    tintFlash(this, v, up ? 0xfff4d0 : 0xff3020, 90);
    this.time.delayedCall(140, () => v.active && tintFlash(this, v, up ? 0xffd060 : 0x601010, 60));
    this.fx?.burst(v.x, v.y - 24, up ? 0xffc860 : 0x9a2020, up ? 18 : 10, 46);
    if (!up) this.fx?.smoke(v.x, v.y - 10, [0x3a2a2a, 0x120a0a], 8);
    v.powerText.setText(String(after));
    const ui = uiPalette(game.darkness);
    const light = ui.style === 'light';
    const d = after - before;
    const lbl = txt(this, v.x + 48, v.y - 26, `${d > 0 ? '+' : ''}${d}`, FS.title, up ? (light ? '#2c6a1c' : '#8ee07a') : (light ? '#a4241a' : '#ff8a7a'));
    this.layer.add(lbl);
    popIn(this, lbl);
    if (!up) [0, 40, 80, 120].forEach((ms, k) => this.time.delayedCall(ms, () => v.active && v.setX(v.x + (k % 2 ? -4 : 4))));
  }
}
