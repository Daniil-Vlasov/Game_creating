import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { curioById } from '../core/curios';
import { STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { saveRun } from '../core/save';
import { STONES, bestReroll, canRoll, canSit, fold, foeMove, nextRound, raiseOf, reroll, sitDown, stoneFoe, total, worth, type Side, type StoneFoe, type StoneGame } from '../core/stones';
import { openCurio } from '../ui/curioView';
import { menuButton } from '../ui/menuButton';
import { GLOW } from '../ui/scorched';
import { VIEW_MAX, pin } from '../ui/viewport';
import { FS, W, fadeTo, topBar, txt } from '../ui/widgets';
import { SLAB, STONES_SCALE, registerStonesArt } from '../visual/stonesArt';

const T = STR.stones;
const ADD = Phaser.BlendModes.ADD;
const ROW = [{ y: 303, gap: 66, s: 2 }, { y: 190, gap: 50, s: 1.5 }] as const;
const MID = 243, BTN_Y = 378;
type Die = Phaser.GameObjects.Container & { img: Phaser.GameObjects.Image; price: Phaser.GameObjects.Text; glow: Phaser.GameObjects.Image; ring: Phaser.GameObjects.Rectangle };

/** Каменные кости: гномья игра. Ход у того, у кого меньше очков; переброс поднимает ставку обоим. */
export class StonesScene extends Phaser.Scene {
  private foe!: StoneFoe;
  private dice: [Die[], Die[]] = [[], []];
  private picked = new Set<number>();
  private ui!: Phaser.GameObjects.Container;
  private pot!: Phaser.GameObjects.Container;
  private note!: Phaser.GameObjects.Text;
  private plate!: Phaser.GameObjects.Rectangle;
  private sums!: [Phaser.GameObjects.Text, Phaser.GameObjects.Text];
  private marks!: Phaser.GameObjects.Container;
  private figure!: Phaser.GameObjects.Image;
  private refreshBar!: () => void;
  private busy = false;
  private left = false;

  constructor() {
    super('Stones');
  }

  private get g(): StoneGame | null { return game.stones; }

  create(): void {
    this.busy = this.left = false;
    this.picked.clear();
    this.dice = [[], []];
    this.foe = stoneFoe(game);
    saveRun('Stones');
    registerStonesArt(this);
    this.cameras.main.fadeIn(500);
    Sound.playTheme('deep', game.darkness);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.left = true; });

    this.add.image(VIEW_MAX.left, VIEW_MAX.top, 'stones-room').setOrigin(0).setScale(STONES_SCALE).setDepth(0);
    for (const s of [-1, 1]) {
      const f = this.add.image(W / 2 + s * 292, SLAB.top - 26, 'glow').setBlendMode(ADD).setTint(0xff9a40).setScale(3.4).setAlpha(0.45).setDepth(2);
      this.tweens.add({ targets: f, alpha: 0.36, duration: 2100 + s * 300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    this.figure = this.add.image(W / 2, SLAB.top + 6, `stones-${this.foe.id}`).setOrigin(0.5, 1).setScale(2).setDepth(3);
    if (this.foe.id === 'miner') this.add.image(W / 2, SLAB.top - 106, 'glow').setBlendMode(ADD).setTint(0xffc460).setScale(1.6).setAlpha(0.5).setDepth(4);
    this.tweens.add({ targets: this.figure, y: SLAB.top + 3, duration: 1900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    this.refreshBar = topBar(this, T.title);
    this.plate = this.add.rectangle(W / 2, MID, 10, 10, 0x05070c, 0.78).setDepth(39);
    this.note = txt(this, W / 2, MID, '', FS.body, '#e6eefa').setStroke('#05070c', 3).setWordWrapWidth(350).setDepth(40);
    const sum = (y: number): Phaser.GameObjects.Text => pin(this, txt(this, 0, y, '', FS.big, GLOW.gold).setStroke('#05070c', 4).setDepth(20), 'right', 52);
    this.sums = [sum(ROW[0].y - 4), sum(ROW[1].y - 2)];
    this.marks = this.add.container(0, 0).setDepth(20);
    this.pot = this.add.container(0, 0).setDepth(20);
    this.ui = this.add.container(0, 0).setDepth(45);
    if (this.g) this.resume(); else this.offer();
  }

  private say(s: string): void {
    // ставка на плите - место уже, пустой желоб - шире
    if (this.g) this.note.setWordWrapWidth(this.g.phase === 'play' ? 350 : 450);
    this.note.setText(s).setAlpha(0);
    this.plate.setSize(this.note.width + 22, this.note.height + 8).setVisible(!!s);
    this.tweens.killTweensOf(this.note);
    this.tweens.add({ targets: this.note, alpha: 1, duration: 200 });
  }

  private wait(ms: number): Promise<void> { return new Promise((r) => this.time.delayedCall(ms, r)); }

  // ---------------------------------------------------------------- до игры и после

  /** Правила и ставки. */
  private offer(): void {
    this.say(`${this.foe.hello}\n${T.rules}`);
    this.note.setY(258); this.plate.setY(258);
    this.note.setWordWrapWidth(480); this.plate.setSize(this.note.width + 30, this.note.height + 18);
    this.ui.removeAll(true);
    this.ui.add(txt(this, W / 2, 340, T.ask, FS.body, GLOW.gold).setStroke('#05070c', 3));
    STONES.stakes.forEach((n, i) => {
      const can = canSit(game, n);
      this.ui.add(menuButton(this, 92 + i * 152, BTN_Y - 6, 148, 32, fmt(can ? T.stake : T.stakeLow, { n, m: n * 2 }), () => {
        if (this.busy) return;
        if (!can) { Sound.resistThud(); return; }
        if (!sitDown(game, n)) return;
        this.note.setY(MID).setWordWrapWidth(350); this.plate.setY(MID);
        this.begin();
      }, { hot: can, locked: !can }));
    });
    this.ui.add(menuButton(this, 548, BTN_Y - 6, 148, 32, T.leave, () => this.go()));
  }

  private go(): void {
    if (this.busy) return;
    this.busy = true;
    game.stones = null;
    game.advance();
    fadeTo(this, 'Walk');
  }

  private resume(): void {
    this.lay();
    this.paint();
    void this.next();
  }

  private begin(): void {
    saveRun('Stones');
    this.busy = true;
    this.ui.removeAll(true);
    this.refreshBar();
    this.lay();
    this.paint(false);
    Sound.chips();
    this.say(T.deal);
    void this.throwDice([...this.dice[0], ...this.dice[1]]).then(() => { this.paint(); return this.next(); });
  }

  // ---------------------------------------------------------------- кости

  private lay(): void {
    for (const side of [0, 1] as Side[]) {
      this.dice[side].forEach((d) => d.destroy());
      const R = ROW[side];
      this.dice[side] = this.g!.dice[side].map((v, i) => {
        const x = W / 2 + (i - (STONES.dice - 1) / 2) * R.gap, d = this.add.container(x, R.y).setDepth(10) as Die;
        const sh = this.add.ellipse(0, 15 * R.s, 26 * R.s, 7, 0x000000, 0.4);
        d.glow = this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(0xffd070).setScale(R.s).setVisible(false);
        d.img = this.add.image(0, 0, `stone-${v}`).setScale(R.s);
        d.price = txt(this, 0, 15 * R.s + 9, '', FS.body, '#a8c8e0').setStroke('#05070c', 3);
        d.ring = this.add.rectangle(0, 0, d.img.displayWidth + 7, d.img.displayHeight + 7).setStrokeStyle(3, 0xffd860).setVisible(false);
        d.add([sh, d.glow, d.img, d.ring, d.price]);
        if (side === 0) {
          d.setSize(62, 74).setInteractive({ useHandCursor: true });
          let down = false;
          d.on('pointerdown', () => { down = true; });
          d.on('pointerout', () => { down = false; });
          d.on('pointerup', () => { if (down) this.pick(i); down = false; });
        }
        return d;
      });
    }
  }

  private pick(i: number): void {
    const g = this.g;
    if (this.busy || !g || g.phase !== 'play' || g.turn !== 0 || !canRoll(game, g)) return;
    if (this.picked.has(i)) this.picked.delete(i); else this.picked.add(i);
    Sound.campfireStoneTap();
    this.lift();
    this.buttons();
  }

  private lift(): void {
    this.dice[0].forEach((d, i) => { const on = this.picked.has(i); d.glow.setVisible(on); d.ring.setVisible(on); this.tweens.add({ targets: [d.img, d.ring], y: on ? -9 : 0, duration: 90 }); });
  }

  /** Грани, цена каждой кости, суммы, ставки, взятые партии. */
  private paint(prices = true): void {
    const g = this.g!;
    for (const side of [0, 1] as Side[]) {
      const w = worth(g.dice[side]);
      this.dice[side].forEach((d, i) => { const v = g.dice[side][i]; d.img.setTexture(`stone-${v}${prices && w[i] > v ? '-hot' : ''}`); d.price.setText(prices ? String(w[i]) : '').setColor(w[i] > v ? '#8fd8ff' : '#b8b4bc'); });
      this.sums[side].setText(prices ? String(total(g.dice[side])) : '');
    }
    const lead = total(g.dice[0]) === total(g.dice[1]) ? (g.turn ? 0 : 1) : total(g.dice[0]) > total(g.dice[1]) ? 0 : 1;
    this.sums.forEach((t, i) => t.setColor(i === lead ? GLOW.gold : '#a8a4b0'));
    this.marks.removeAll(true);
    for (const side of [0, 1] as Side[]) for (let i = 0; i < STONES.rounds; i++) {
      const c = this.add.circle(0, ROW[side].y - 8 + i * 18, 6, i < g.wins[side] ? 0xffc040 : 0x14141c).setStrokeStyle(2, i < g.wins[side] ? 0xfff0b0 : 0x6a7484);
      this.marks.add(pin(this, c, 'left', 40));
    }
    for (const side of [0, 1] as Side[]) this.marks.add(pin(this, txt(this, 0, ROW[side].y - 28, side ? this.foe.name : T.you, FS.body, '#e6eefa').setStroke('#05070c', 3), 'left', side ? 58 : 40));
    this.pot.removeAll(true);
    const n = g.phase === 'play' ? g.bet * 2 : 0;
    if (n) {
      const k = Math.min(10, n);
      for (let i = 0; i < k; i++) this.pot.add(this.add.image(98 + (i % 5) * 9, MID + 8 - Math.floor(i / 5) * 8 - (i % 2) * 2, 'icon-coin').setScale(1.5));
      this.pot.add(txt(this, 542, MID, fmt(T.pot, { n }), FS.title, GLOW.gold).setStroke('#05070c', 3));
    }
  }

  /** Кости катятся по плите: грани мелькают, подскоки затухают, каждая встает на свое место. */
  private throwDice(list: Die[]): Promise<void> {
    Sound.dice();
    const g = this.g!;
    return new Promise((done) => {
      let n = list.length;
      list.forEach((d, k) => {
        const side: Side = this.dice[0].includes(d) ? 0 : 1, i = this.dice[side].indexOf(d), x = W / 2 + (i - (STONES.dice - 1) / 2) * ROW[side].gap, y = ROW[side].y, o = { t: 0 }, from = side ? -34 : 70, turn = (Math.random() < 0.5 ? -1 : 1) * 360;
        let last = -1;
        d.price.setText(''); d.glow.setVisible(false); d.ring.setVisible(false).setY(0); d.img.setY(0);
        this.tweens.add({ targets: o, t: 1, delay: k * 45, duration: 620 + Math.random() * 160, ease: 'Cubic.easeOut', onUpdate: () => {
          const f = Math.floor(o.t * 12);
          // последний подскок (с двух третей пути) кость летит уже той гранью, что выпала: на столе число не меняется
          if (f !== last && last < 8) { last = f; const v = g.dice[side][i]; d.img.setTexture(`stone-${f < 8 ? 1 + ((v + Math.floor(Math.random() * 5)) % 6) : v}`); }
          d.setPosition(x + (1 - o.t) * (side ? 60 : -80), y + (1 - o.t) * from);
          d.img.setY(-Math.abs(Math.sin(o.t * Math.PI * 3)) * 26 * (1 - o.t)).setAngle(turn * (1 - o.t));
        }, onComplete: () => { d.setPosition(x, y); d.img.setAngle(0).setY(0).setTexture(`stone-${g.dice[side][i]}`); if (!--n) done(); } });
      });
    });
  }

  // ---------------------------------------------------------------- ход

  private buttons(): void {
    this.ui.removeAll(true);
    const g = this.g!, can = canRoll(game, g), n = this.picked.size;
    if (g.phase !== 'play' || g.turn !== 0) return;
    const poor = game.gold < raiseOf(g);
    this.ui.add(menuButton(this, W / 2 + 96, BTN_Y, 236, 34, poor ? T.poor : n ? fmt(T.roll, { n: raiseOf(g) }) : T.pick, () => { if (!this.busy && can && this.picked.size) void this.myRoll(); }, { hot: can && n > 0, locked: poor }));
    this.ui.add(menuButton(this, W / 2 - 130, BTN_Y, 176, 34, T.fold, () => { if (!this.busy) { fold(game, g); void this.settle(T.youFold); } }));
  }

  private async myRoll(): Promise<void> {
    const g = this.g!, idx = [...this.picked];
    this.busy = true;
    this.picked.clear();
    reroll(game, g, idx);
    await this.show(0, idx);
  }

  /** Бросок уже посчитан и записан: показать его и идти дальше. */
  private async show(side: Side, idx: number[]): Promise<void> {
    saveRun('Stones');
    this.ui.removeAll(true);
    this.refreshBar();
    Sound.chips();
    const g = this.g!, over = g.phase !== 'play';
    await this.throwDice(idx.map((i) => this.dice[side][i]));
    if (this.left) return;
    this.paint();
    await this.wait(over ? 700 : 350);
    if (this.left) return;
    if (over) await this.settle(''); else await this.next();
  }

  /** Чей ход: героя - ждем касания, соперника - он думает и бросает или сдается. */
  private async next(): Promise<void> {
    const g = this.g!;
    if (g.phase !== 'play') return this.settle('');
    if (g.turn === 0) {
      this.busy = false;
      const d = total(g.dice[1]) - total(g.dice[0]);
      this.say(fmt(d ? T.behind : T.even, { n: d, k: g.left[0] }));
      this.buttons();
      return;
    }
    this.busy = true;
    this.ui.removeAll(true);
    this.say(fmt(T.foeTurn, { name: this.foe.name }));
    await this.wait(900);
    if (this.left) return;
    const mv = foeMove(game, g, this.foe);
    if (!mv) { fold(game, g); return this.settle(this.foe.lines.fold); }
    this.say(this.foe.lines.roll);
    mv.forEach((i) => this.tweens.add({ targets: this.dice[1][i].img, y: -7, duration: 120 }));
    await this.wait(650);
    if (this.left) return;
    reroll(game, g, mv);
    await this.show(1, mv);
  }

  /** Партия или вся игра закончена. */
  private async settle(first: string): Promise<void> {
    const g = this.g!, mine = g.taken === 0;
    this.busy = true;
    saveRun('Stones');
    this.ui.removeAll(true);
    this.paint();
    if (mine) { Sound.pokerWin(); this.refreshBar(); } else Sound.pokerLose();
    this.say([first, fmt(mine ? T.roundWin : T.roundLose, { n: g.bet }), first ? '' : mine ? this.foe.lines.lose : this.foe.lines.win].filter(Boolean).join(' '));
    await this.wait(700);
    if (this.left) return;
    this.busy = false;
    if (g.phase === 'round' && game.gold >= g.stake) {
      this.ui.add(menuButton(this, W / 2 + 96, BTN_Y, 236, 34, fmt(T.again, { n: g.stake }), () => { if (!this.busy && nextRound(game, g)) this.begin(); }, { hot: true }));
      this.ui.add(menuButton(this, W / 2 - 130, BTN_Y, 176, 34, T.leave, () => this.go()));
      return;
    }
    await this.wait(first || g.phase === 'end' ? 900 : 300);
    if (this.left) return;
    this.say([g.phase === 'end' ? (mine ? T.won : fmt(T.lost, { name: this.foe.name })) : T.broke, fmt(T.net, { n: `${g.net > 0 ? '+' : ''}${g.net}` }), g.prizeGold ? fmt(T.prizeGold, { n: g.prizeGold }) : ''].filter(Boolean).join(' '));
    this.refreshBar();
    this.ui.add(menuButton(this, W / 2, BTN_Y, 200, 34, STR.continue, () => this.go(), { hot: true }));
    if (g.prize) {
      const c = curioById(g.prize), im = this.add.image(W / 2, SLAB.top - 40, `curio-${c.id}`).setScale(0.5).setDepth(50);
      Sound.packOpen();
      this.tweens.add({ targets: im, y: 280, scale: 3, duration: 520, ease: 'Back.easeOut', onComplete: () => { im.destroy(); if (!this.left) openCurio(this, c, null); } });
    }
  }

  /** QA (dev): подсказка лучшего броска для робота. */
  qaBest(): number[] { const g = this.g!; return bestReroll(g.dice[0], total(g.dice[1])).idx; }
}
