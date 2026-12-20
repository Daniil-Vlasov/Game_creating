import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { ROUTE_CFG, STR, eventById } from '../core/data';
import { previewDice, rollOption, type OptionRoll } from '../core/dice';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import type { EventOption, EventOutcome, RouteNode } from '../core/types';
import { openDeckPicker } from '../ui/deckPicker';
import { ensureMinigameTextures } from '../ui/minigameViews';
import { backdrop } from '../ui/views';
import { FS, W, button, fadeTo, panel, topBar, txt } from '../ui/widgets';
import { uiPalette } from '../visual/palette';
import { ambientTint, generateSceneryTextures, type Scenery } from '../visual/scenery';
import { placeDarkness } from '../visual/places';
import { CAMP_SCALE, addCampFire, playMasteryScroll, playRuneInFire, registerCampArt, type CampFire } from '../visual/campArt';
import { lerpColor } from '../visual/palette';
import { cardView } from '../ui/views';
import { MASTERY } from '../core/data';
import { masteryLevel, trackTitle } from '../core/economy';

/** Земля у костра (низ камней) и ряд кнопок. */
const CAMP_GROUND = 352;
const CAMP_BTN_Y = 380;
/** Сколько раз руна закалена у костра за сессию (uid → уровень насечки; только для вида). */
const TEMPERED = new Map<number, number>();

/** Итог визита за стол холдема (PokerScene → Encounter). */
export interface PokerReturn {
  eventId: string;
  optionIndex: number;
  /** Итог визита в золоте: net = выплата − бай-ин (может быть отрицательным). */
  total: number;
}

const isTavern = (n: RouteNode): boolean => n.type === 'event' && eventById(n.id).kind === 'tavern';

/**
 * Точки интереса без боя: события (таверны, события с кубиком 1–6, старые с шансом) и костёр.
 * Событие с кубиком: choose → preview (исходы по диапазонам) → rolling (касание ускоряет) → result.
 */
export class EncounterScene extends Phaser.Scene {
  private layer!: Phaser.GameObjects.Container;
  private rollTimer?: Phaser.Time.TimerEvent;
  private refreshBar!: () => void;
  private scenery!: Scenery;
  private fire?: CampFire;
  private campCard?: Phaser.GameObjects.Container;

  constructor() {
    super('Encounter');
  }

  create(data?: { poker?: PokerReturn }): void {
    this.cameras.main.fadeIn(300);
    ensureMinigameTextures(this);
    // Phaser хранит data сцены до следующего start с данными — итог покера забираем один раз
    const poker = data?.poker;
    if (data) delete data.poker;
    const d = game.darkness;
    this.scenery = backdrop(this, d, 300, { seed: 3 + game.node * 5, place: game.place });
    const node = game.current;
    if (isTavern(node)) Sound.playTheme('tavern', d);
    else Sound.startMusic(d);
    if (node.type === 'campfire') {
      this.refreshBar = topBar(this, STR.campfireTitle);
      this.layer = this.add.container(0, 0).setDepth(40);
      this.showCampfire();
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { Sound.campfireStop(); this.fire?.destroy(); this.fire = undefined; });
      return;
    }
    const sprite = isTavern(node) ? 'poi-tavern' : 'poi-sign';
    const scale = sprite === 'poi-tavern' ? 4 : 3;
    const glow = this.add.image(W / 2 + 205, 320, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setScale(3.2).setAlpha(0.45);
    this.tweens.add({ targets: glow, scale: 3.5, alpha: 0.35, duration: 180, yoyo: true, repeat: -1, repeatDelay: 80 });
    this.add.image(W / 2 + 205, 352, sprite).setOrigin(0.5, 1).setScale(scale).setTint(ambientTint(placeDarkness(game.place, d) * 0.5));
    this.add.image(W / 2 - 230, 352, 'hero-0').setOrigin(0.5, 1).setScale(2).setTint(ambientTint(placeDarkness(game.place, d)));
    this.refreshBar = topBar(this, eventById((node as { id: string }).id).title);
    this.layer = this.add.container(0, 0);

    if (node.type === 'event' && poker && poker.eventId === node.id) this.pokerDone(node.id, poker);
    else if (node.type === 'event') this.showEvent(node.id);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.rollTimer?.remove(); this.rollTimer = undefined; });
  }

  update(time: number): void {
    this.scenery.update(0, time);
  }

  /** Окно события: заголовок 16 px, текст 8 px; возвращает Y для первой кнопки (под текстом). */
  private frame(title: string, text: string): number {
    this.layer.removeAll(true);
    const ui = uiPalette(game.darkness);
    this.layer.add(panel(this, W / 2, 186, 400, 300));
    const t = txt(this, W / 2, 50, title, FS.title, ui.text, [0.5, 0]).setWordWrapWidth(368);
    const body = txt(this, W / 2, t.y + t.height + 12, text, FS.body, ui.text, [0.5, 0]).setWordWrapWidth(360);
    this.layer.add([t, body]);
    return Math.round(body.y + body.height + 28);
  }

  private showEvent(id: string): void {
    const ev = eventById(id);
    let y = this.frame(ev.title, ev.text);
    ev.options.forEach((opt, i) => {
      const b = button(this, W / 2, y, 344, 30, opt.label, () => this.choose(id, i));
      if (opt.cost && game.gold < opt.cost) b.setEnabled(false);
      if (opt.dice) b.add(this.add.image(-344 / 2 + 14, 0, 'icon-die'));
      this.layer.add(b);
      y += 38;
    });
  }

  private choose(eventId: string, index: number): void {
    const opt = eventById(eventId).options[index];
    if (opt.minigame?.type === 'poker') {
      fadeTo(this, 'Poker', { table: opt.minigame.table, eventId, optionIndex: index });
      return;
    }
    if (opt.dice) { this.showPreview(eventId, index); return; }
    if (opt.cost) game.gold -= opt.cost;
    const r = rollOption(opt, Math.random);
    this.applyAndShow(r.outcome, r.result);
  }

  /** Превью исходов кубика: строки по диапазонам, плата, «Бросить кубик» / «Назад». */
  private showPreview(eventId: string, index: number): void {
    const D = STR.minigames.dice;
    const opt = eventById(eventId).options[index];
    this.layer.removeAll(true);
    const ui = uiPalette(game.darkness);
    this.layer.add(panel(this, W / 2, 186, 400, 300));
    const t = txt(this, W / 2, 50, opt.label, opt.label.length <= 22 ? FS.title : FS.body, ui.text, [0.5, 0]).setWordWrapWidth(368);
    this.layer.add(t);
    let y = t.y + t.height + 16;
    const lines = previewDice(opt).map((s) => {
      const l = txt(this, W / 2, y, s, FS.body, ui.text, [0.5, 0]).setWordWrapWidth(360);
      y += l.height + 8;
      return l;
    });
    this.layer.add(lines);
    if (opt.cost) {
      this.layer.add(txt(this, W / 2, y + 4, fmt(D.costNote, { c: opt.cost }), FS.body, ui.textDim, [0.5, 0]));
      y += 16;
    }
    const dieY = Math.max(y + 44, 220);
    const die = this.add.image(W / 2, dieY, 'die-6').setScale(3);
    this.layer.add(die);
    const by = 306;
    const roll = button(this, W / 2 - 66, by, 200, 30, D.roll, () => {
      if (opt.cost) {
        if (game.gold < opt.cost) return;
        game.gold -= opt.cost;
        this.refreshBar();
      }
      roll.destroy();
      back.destroy();
      this.rollDice(opt, lines, die, by);
    });
    const back = button(this, W / 2 + 110, by, 120, 30, D.back, () => this.showEvent(eventId));
    if (opt.cost && game.gold < opt.cost) roll.setEnabled(false);
    this.layer.add([roll, back]);
  }

  /** Бросок: 0.8 с кувырков с отскоком, касание — сразу итог; выпавший диапазон подсвечивается. */
  private rollDice(opt: EventOption, lines: Phaser.GameObjects.Text[], die: Phaser.GameObjects.Image, hintY: number): void {
    const D = STR.minigames.dice;
    const ui = uiPalette(game.darkness);
    const r: OptionRoll = rollOption(opt, Math.random);
    Sound.dice();
    const hint = txt(this, W / 2, hintY, D.tapToSkip, FS.body, ui.textDim);
    this.layer.add(hint);
    const baseY = die.y;
    const bounce = this.tweens.add({ targets: die, y: baseY - 14, duration: 100, yoyo: true, repeat: 3, ease: 'Quad.easeOut' });
    let finished = false;
    const skip = this.add.rectangle(0, 0, W, 400, 0, 0.001).setOrigin(0).setInteractive().setDepth(50);
    const finish = () => {
      if (finished) return;
      finished = true;
      this.rollTimer?.remove();
      this.rollTimer = undefined;
      bounce.stop();
      die.setY(baseY).setAngle(0).setTexture(`die-${r.roll}`);
      hint.setText(fmt(D.rolled, { n: r.roll ?? 0 }));
      const hl = lines[r.diceIndex ?? -1];
      if (hl) {
        hl.setColor(ui.accentText);
        const bg = this.add.rectangle(W / 2, hl.y + hl.height / 2, 372, hl.height + 6, ui.accent, 0.85);
        this.layer.addAt(bg, this.layer.getIndex(hl));
      }
      skip.removeAllListeners();
      this.time.delayedCall(700, () => {
        skip.destroy();
        this.applyAndShow(r.outcome, r.result, r.roll);
      });
    };
    skip.on('pointerup', finish);
    let n = 0;
    const flips = 7;
    this.rollTimer = this.time.addEvent({
      delay: 800 / flips,
      repeat: flips - 1,
      callback: () => {
        n++;
        die.setTexture(`die-${1 + Math.floor(Math.random() * 6)}`).setAngle(n % 2 ? 8 : -8);
        if (n >= flips) finish();
      },
    });
  }

  /** Применить исход, звук и окно итога (для кубика — «Выпало: N» в заголовке). */
  private applyAndShow(text: string, res: EventOutcome, roll?: number): void {
    const log = game.applyOutcome(res);
    if (game.hp <= 0) { /* звук поражения — в done() */ }
    else if (res.spell || res.mastery) Sound.cast(3);
    else if ((res.gold ?? 0) > 0) Sound.coin();
    else if ((res.hp ?? 0) < 0 || (res.upgradeRandom ?? 0) < 0) Sound.hurt();
    if (roll !== undefined) this.done(fmt(STR.minigames.dice.rolled, { n: roll }), [text, '', ...log], roll);
    else this.done(text, log);
  }

  /** Возврат из-за стола: outcome опции и итог визита. */
  private pokerDone(eventId: string, p: PokerReturn): void {
    const P = STR.minigames.poker;
    const opt = eventById(eventId).options[p.optionIndex];
    const sum = p.total > 0 ? fmt(P.summaryWin, { v: p.total }) : p.total < 0 ? fmt(P.summaryLose, { v: -p.total }) : P.summaryEven;
    this.done(P.title, [opt?.outcome ?? '', '', sum]);
  }

  // ------------------------------------------------------------------ костёр (арт v2)

  /** Ночь у костра: место темнеет ступенями, огонь в центре — главный свет; герой сидит у огня слева. */
  private showCampfire(): void {
    registerCampArt(this);
    Sound.campfireStart();
    // крупный объект места (арка, дольмен) стоит ровно за огнём и просвечивал между языками — у костра его прячем
    const lm = generateSceneryTextures(this, { darkness: game.darkness, groundY: 300, seed: 3 + game.node * 5, place: game.place }).keys.landmark;
    if (lm) this.children.list.forEach((o) => { if (o instanceof Phaser.GameObjects.Image && o.texture.key === lm) o.setVisible(false); });
    this.add.image(0, 0, 'camp-dark').setOrigin(0).setScale(CAMP_SCALE).setDepth(5);
    this.fire = addCampFire(this, W / 2, CAMP_GROUND, 10);
    this.add.image(W / 2 - 112, CAMP_GROUND - 4, 'hero-sit').setOrigin(0.5, 1).setScale(CAMP_SCALE).setDepth(8)
      .setTint(lerpColor(0xffffff, 0xffb070, 0.35));
    this.campMenu();
  }

  /** Надпись и выбор: «Отдохнуть» / «Закалить руну» внизу, огонь не перекрыт. */
  private campMenu(): void {
    this.layer.removeAll(true);
    const heal = Math.round((game.maxHp * ROUTE_CFG.campfire.healPercent) / 100);
    const amt = ROUTE_CFG.campfire.upgradeAmount;
    this.layer.add(txt(this, W / 2, 40, STR.campfireText, FS.body, '#f4dcb0').setWordWrapWidth(520).setStroke('#120a08', 2));
    this.layer.add(button(this, W / 2 - 150, CAMP_BTN_Y, 260, 30, `${STR.rest} (+${heal} HP)`, () => this.campRest(heal)));
    this.layer.add(button(this, W / 2 + 150, CAMP_BTN_Y, 260, 30, `${STR.temper} (+${amt})`, () => {
      openDeckPicker(this, `${STR.temper}: +${amt} ${STR.power}`, (c) => this.campTemper(c.uid));
    }));
  }

  private campRest(heal: number): void {
    this.layer.removeAll(true);
    const d = game.heal(heal);
    Sound.campfireUpgrade();
    this.fire?.flare(1);
    this.refreshBar();
    const t = txt(this, W / 2 - 130, CAMP_GROUND - 84, `+${d} HP`, FS.title, '#9ef08a').setStroke('#0a1408', 2);
    this.layer.add(t);
    const y0 = t.y, p = { t: 0 };
    this.tweens.add({ targets: p, t: 1, duration: 900, ease: 'Quad.easeOut', onUpdate: () => t.setY(Math.round((y0 - 24 * p.t) / 2) * 2) });
    this.campResult(STR.rest, '');
  }

  /** Закалка: настоящая карта руны опускается в огонь, раскаляется, выходит с насечкой и новой Силой. */
  private campTemper(uid: number): void {
    const card = game.deck.find((c) => c.uid === uid);
    if (!card || !this.fire) return;
    this.layer.removeAll(true);
    const amt = ROUTE_CFG.campfire.upgradeAmount;
    const before = card.power;
    game.upgradeCard(uid, amt);
    const level = (TEMPERED.get(uid) ?? 0) + 1;
    TEMPERED.set(uid, level);
    const v = cardView(this, W / 2, 440, { ...card, power: before });
    v.setDepth(30);
    this.campCard = v;
    Sound.campfireStoneTap();
    const restX = W / 2 + 150, restY = 196;
    this.time.delayedCall(560, () => Sound.campfireRuneBurn());
    playRuneInFire(this, this.fire, v, {
      level, restX, restY,
      onHot: () => { v.powerText.setText(String(card.power)); Sound.campfireUpgrade(); },
      onDone: () => {
        const info = txt(this, restX, restY + 56, `${STR.power} ${before} > ${card.power}`, FS.body, '#ffd890').setStroke('#120a08', 2);
        this.layer.add(info);
        this.campResult(STR.temper, fmt(STR.runeTempered, { p: card.power }));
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
    const track = Object.keys(game.mastery)[0] ?? MASTERY.tracks.find((t) => t.packable)?.id ?? '';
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

  private done(title: string, log: string[], roll?: number): void {
    this.refreshBar();
    const dead = game.hp <= 0;
    // гибель в событии: заголовок как у поражения в бою, исход события — строкой ниже
    const y = dead ? this.frame(STR.defeat, [title, '', ...log].join('\n')) : this.frame(title, log.join('\n') || '…');
    if (roll !== undefined && !dead) this.layer.add(this.add.image(W / 2 - 160, 58, `die-${roll}`).setScale(2));
    if (dead) {
      Sound.defeat();
      this.layer.add(button(this, W / 2, y, 200, 30, STR.newRun, () => {
        game.reset();
        fadeTo(this, 'Title');
      }));
      return;
    }
    this.layer.add(button(this, W / 2, y, 200, 30, STR.ok, () => {
      game.advance();
      fadeTo(this, 'Walk');
    }));
  }
}


