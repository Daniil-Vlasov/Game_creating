import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { ASGAL, STR } from '../core/data';
import { idleFrame, motionStep, moves } from '../visual/asgalMotion';
import { fmt } from '../core/format';
import { testMode, pipeTry } from '../core/testRun';
import type { GlowId } from '../core/types';
import { openDeckPicker } from '../ui/deckPicker';
import { dialogOpen, openDialog } from '../ui/dialog';
import { glowTexture } from '../ui/glowCards';
import { game } from '../core/GameState';
import { profile, saveRun, type RunRecord } from '../core/save';
import { bossLine, brokenVoice, roadVoice } from '../core/story';
import { SONGS, pipeSongs, type SongDef } from '../core/songs';
import { mulberry32 } from '../core/holdem';
import { playPipe } from '../ui/pipe';
import { askVow } from '../ui/vow';
import { DOR, artOf, glade, leaveGlade, type GuestId } from '../core/wood';
import { smoothScene } from '../ui/smooth';
import { dorVoice, dorWhisper, rootGate } from '../ui/dorScene';
import { battleSay } from '../ui/speech';
import { tidyTextures } from '../visual/textureCare';
import { lanternGlow } from '../ui/lantern';
import { menuButton } from '../ui/menuButton';
import { HERO_SCALE } from '../ui/placeView';
import { fullRect, vp } from '../ui/viewport';
import { FS, W, fadeTo, topBar, txt } from '../ui/widgets';
import { addCampFire, registerCampArt } from '../visual/campArt';
import { DOR_SCALE, dorKey, gladeBackdrop, gladeTexture, guestImage, sleeper, trophyTexture, woodFoeTexture } from '../ui/woodArt';
import { BATTLE_TABLE_TOP } from '../ui/views';
import { hasPainted } from '../visual/painted';
import { painted, prepaint } from '../visual/prepaint';

const A = STR.asgal, GROUND = 366;
/** Тихая вода спит в озере, за краем берега. */
const WATER_UP = 54;
/** Другое время суток: приходишь второй раз - вечер, третий - лиловые сумерки, потом снова утро. */
const HOURS = [null, { c: 0xffc49a, a: 1 }, { c: 0xb8a4ec, a: 1 }] as const;

/** Поляна вблизи: герой несколько секунд идет по ней, потом встреча, костер или тишина. Она же - дорога к Дору. */
export class GladeScene extends Phaser.Scene {
  private hero!: Phaser.GameObjects.Image;
  private lamp!: Phaser.GameObjects.Image;
  private walking = false;
  private stopX = 0;
  private time0 = 0;
  private onStop: () => void = () => undefined;

  constructor() {
    super('Glade');
  }

  create(data?: { record?: RunRecord }): void {
    tidyTextures(this);
    const w = game.wood;
    if (!w) return void this.scene.start('Title');
    const won = data?.record;
    if (!won) saveRun('Glade');
    smoothScene(this);
    this.cameras.main.fadeIn(300);
    Sound.playTheme('wood', 0);
    const g = glade(w), road = w.road, art = artOf(w);
    const back = gladeBackdrop(this, art, 400, 20);
    const hour = road ? null : HOURS[((w.done[w.at]?.visits ?? 1) - 1) % HOURS.length];
    if (hour) { back.img.setTint(hour.c); fullRect(this, hour.c, 0.08); }
    topBar(this, road ? A.road : A.title);
    this.gone = false;
    this.lulled = false;
    this.said = Promise.resolve();
    this.time0 = 0;
    this.stopX = road ? 214 : 236;
    this.lamp = lanternGlow(this, 0, 0, 1.4, 0.4);
    this.hero = this.add.image(vp().left + 24, GROUND, 'hero-0').setOrigin(0.5, 1).setScale(HERO_SCALE).setDepth(10);
    if (hour) this.hero.setTint(hour.c);
    this.lamp.setDepth(11);
    if (won) return void this.yields(won, back.img);
    if (road) this.dorRoad();
    else if (w.inside && g?.kind === 'fire') this.fireAhead();
    else if (w.inside && g?.who) this.guestAhead(g.who);
    else if (w.inside && g?.foe) this.foeAhead(g.foe, art);
    else void this.silence(g?.foe, hour?.c);
    this.walking = true;
    // поляна, где летят годы: голос из крон
    const years = !road && !!g && g.cost > 1 && w.inside, voice = (road ? null : brokenVoice(game)) ?? (years ? roadVoice(game, 'way') : null);
    if (voice) this.said = new Promise((ok) => { const go = this.onStop; let said = false, came = false; this.onStop = () => { came = true; if (said) go(); }; void dorVoice(this, voice).then(() => { said = true; ok(); if (came) go(); }); });
  }

  private shadow(x: number, wide: number): Phaser.GameObjects.Ellipse { return this.add.ellipse(x, GROUND, wide, 12, 0x0a2030, 0.35).setDepth(8); }
  /** Кто слушает дудочку: на время песни отходит к правому краю. */
  private ear: (Phaser.GameObjects.Image | Phaser.GameObjects.Ellipse)[] = [];

  private foeAhead(id: string, art: Parameters<typeof gladeTexture>[1]): void {
    const x = 448;
    const shade = this.shadow(x, 130);
    const foe = this.add.image(x, GROUND, woodFoeTexture(this, id)).setOrigin(0.5, 1).setDepth(9);
    this.ear = [foe, shade];
    // кадры движения рисуются по одному, пока герой идет; готовы - враг задышал
    if (moves(id)) { let ready = false, wait = true; void (painted('Battle') ?? Promise.resolve()).then(() => { wait = false; }); const step = (): void => { if (this.lulled || wait) return; if (!ready) ready = !motionStep(this, id); else foe.setTexture(`foemove-${id}`, idleFrame(this.time.now)); }; this.time.addEvent({ delay: 40, loop: true, callback: step }); }
    else this.tweens.add({ targets: foe, scaleY: 1.012, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    // фон боя рисуется, пока герой идет
    this.time.delayedCall(500, () => { if (!painted('Battle') && !hasPainted(`wood-${BATTLE_TABLE_TOP + 1}-${art}`)) gladeTexture(this, art, BATTLE_TABLE_TOP + 1); });
    const fight = (): void => { this.time.delayedCall(350, () => fadeTo(this, 'Battle')); }, w = game.wood!;
    if (pipeTry.song) { const song = SONGS.find((s) => s.id === pipeTry.song)!; this.onStop = () => void this.tryOut(song); return; }
    this.onStop = () => {
      if (!game.songsLeft || w.sung?.[w.at] !== undefined) return fight();
      // с дудочкой можно и не драться
      const box = this.add.container(0, 0).setDepth(21), pick = (go: () => void) => (): void => { if (!box.active || dialogOpen()) return; box.destroy(); go(); };
      box.add([menuButton(this, W / 2 - 96, 100, 176, 34, STR.pipe.fight, pick(fight)), menuButton(this, W / 2 + 108, 100, 216, 34, STR.pipe.play, () => {
        if (!box.active || dialogOpen()) return;
        this.pickSong(STR.pipe.foeHint, (song, hard) => { box.destroy(); void this.play(song, hard).then(async (level) => {
          if (level < 0) return this.caption([STR.pipe.foeBad], STR.pipe.fight, fight);
          await this.lull(foe, id);
          this.caption([level ? STR.pipe.foeTrophy : STR.pipe.foeGood], A.back, () => this.toMap());
        }); });
      }, { hot: true })]);
    };
  }

  /** Каталог дудочки на /fights/: сыграть, увидеть счет, повторить или вернуться к списку. */
  private async tryOut(song: SongDef): Promise<void> {
    this.hero.setVisible(false); this.lamp.setVisible(false);
    const r = await playPipe(this, song, pipeTry.hard, this.ear);
    this.hero.setVisible(true); this.lamp.setVisible(true);
    openDialog(this, { title: song.name, lines: [r.hits ? fmt(STR.fights.score, { n: r.hits, total: r.total }) : STR.pipe.foeBad.split('. ')[0]], buttons: [{ label: STR.fights.again, good: true, fn: () => void this.tryOut(song) }, { label: STR.fights.back, fn: () => { if (this.gone) return; this.gone = true; pipeTry.song = null; fadeTo(this, 'Fights', { songs: true }); } }] });
  }

  /** Выбор: простая песня или трудная. */
  private pickSong(hint: string, go: (song: SongDef, hard: boolean) => void): void {
    const w = game.wood!, P = STR.pipe, two = pipeSongs(profile.songs, mulberry32(w.seed ^ (w.at * 7919 + 13)), w.songs), line = (s: SongDef, kind: string): string => fmt(P.line, { kind, name: s.name, mood: P.mood[s.mood] });
    openDialog(this, { title: P.choose, lines: [line(two.easy, P.easy), line(two.hard, P.hard), hint, fmt(P.left, { n: game.songsLeft })], buttons: [{ label: P.easy, good: true, fn: () => go(two.easy, false) }, { label: P.hard, fn: () => go(two.hard, true) }] });
  }

  /** Герой садится и играет. Возвращает, как вышло. */
  private async play(song: SongDef, hard: boolean): Promise<number> {
    this.hero.setVisible(false); this.lamp.setVisible(false);
    const r = await playPipe(this, song, hard, this.ear), level = game.played(r.hits, r.total, r.clean, hard, song.mood === 'sad', song.id);
    this.hero.setVisible(true); this.lamp.setVisible(true);
    saveRun(level >= 0 && !game.wood!.inside ? 'Wood' : 'Glade');
    return level;
  }

  /** Враг засыпает под песню: одна картинка тихо сменяет другую. */
  private async lull(foe: Phaser.GameObjects.Image, id: string): Promise<void> {
    this.lulled = true;
    const s = (await sleeper(this, id, foe.x, GROUND, 9)).setAlpha(0);
    await new Promise<void>((ok) => { this.tweens.add({ targets: s, alpha: 1, duration: 1500, ease: 'Sine.easeInOut' }); this.tweens.add({ targets: foe, alpha: 0, duration: 1500, delay: 300, ease: 'Sine.easeInOut', onComplete: () => ok() }); });
  }
  private lulled = false;
  /** Голос из крон договорил. */
  private said: Promise<void> = Promise.resolve();

  private fireAhead(): void {
    registerCampArt(this);
    // людей в Асгале нет: на поляне холодный круг камней, огонь герой берет из своего фонаря (владелец 2026-12-25)
    const cold = !game.wood!.done[game.wood!.at], x = 452, fire = addCampFire(this, x, GROUND + 2, 4, cold), on = (): void => { this.time.delayedCall(cold ? 900 : 250, () => fadeTo(this, 'Encounter')); };
    if (cold) this.stopX = 340;
    this.onStop = () => {
      if (!cold) return on();
      const from = { x: this.hero.x + 17, y: this.hero.y - 20 }, spark = this.add.image(from.x, from.y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setScale(0.5).setDepth(12), p = { t: 0 };
      this.tweens.add({ targets: p, t: 1, duration: 520, ease: 'Sine.easeIn', onUpdate: () => spark.setPosition(from.x + (x - from.x) * p.t, from.y + (GROUND - 12 - from.y) * p.t - Math.sin(p.t * Math.PI) * 26), onComplete: () => { spark.destroy(); Sound.campfireUpgrade(); fire.ignite(); on(); } });
    };
  }

  /**
   * Житель молча предлагает обмен (анкета владельца 2026-12-26): над одной ладонью то, что просит, над другой то, что дает.
   * Касание - окно с правилом и кнопками.
   */
  private guestAhead(who: GuestId): void {
    const x = 446, G = STR.glow, gives = ASGAL.guests.find((q) => q.id === who)!.gives as GlowId, ask = game.guestAsk;
    saveRun('Glade');
    const shade = this.shadow(x, 90);
    const { img, palm } = guestImage(this, who, x, GROUND), layer: Phaser.GameObjects.GameObject[] = [];
    img.setDepth(9);
    this.ear = [img, shade];
    this.tweens.add({ targets: img, scaleY: img.scaleY * 1.006, duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const over = (s: number, make: (px: number, py: number) => Phaser.GameObjects.Image, tint: number): Phaser.GameObjects.Image => {
      const q = palm(s), p = { x: q.x + s * 11, y: q.y }, halo = this.add.image(p.x, p.y - 26, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(tint).setScale(1).setAlpha(0.7).setDepth(10), it = make(p.x, p.y - 26).setDepth(12);
      this.tweens.add({ targets: [it, halo], y: p.y - 31, duration: 1300 + s * 90, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      layer.push(it, halo);
      return it;
    };
    const askIcon = ask === 'trophy' ? trophyTexture(this) : ask === 'blood' ? 'icon-heart' : '';
    const price = over(-1, (px, py) => ask === 'rune' ? this.add.image(px, py, 'card-back-deck').setScale(0.5) : ask === 'spare' ? this.spareIcon(px, py) : this.add.image(px, py, askIcon).setScale(2), 0x9ff0e4);
    const gift = over(1, (px, py) => this.add.image(px, py, glowTexture(this, gives)).setScale(0.52), gives === 'dark' ? 0x8a6ae0 : 0xffd060);
    if (who === 'gardener') this.blooms(palm(-1), palm(1));
    else this.notes(x, GROUND - img.displayHeight - 32);
    this.onStop = () => {
      if (who === 'singer') Sound.guestSong();
      const hint = this.add.container(0, 0).setDepth(21), t = txt(this, x, GROUND - img.displayHeight - 14, `${G.guest[who]}. ${G.tap}`, FS.title, '#f4fff8').setStroke('#0a2030', 4);
      const quit = menuButton(this, 118, 100, 150, 34, G.leave, () => { if (this.gone || dialogOpen()) return; leaveGlade(game.wood!, false); this.toMap(); });
      hint.add([t, quit]);
      // подпись прячется под окном: ее хвост торчал из-за края
      const veil = (): void => { if (t.active) t.setAlpha(dialogOpen() ? 0 : 1); };
      this.events.on(Phaser.Scenes.Events.UPDATE, veil); hint.once('destroy', () => this.events.off(Phaser.Scenes.Events.UPDATE, veil));
      if (who === 'singer') this.time.delayedCall(6200, () => { if (!this.gone) { game.deed('w:listen'); saveRun('Glade'); } });
      const done = (what: string[]): void => {
        hint.destroy();
        saveRun('Wood');
        Sound.lanternLit();
        const fly = (o: Phaser.GameObjects.Image, tx: number, ty: number): void => { this.tweens.killTweensOf(o); this.tweens.add({ targets: o, x: tx, y: ty, scale: 0.2, alpha: { from: 1, to: 0.2 }, duration: 700, ease: 'Sine.easeInOut', onComplete: () => o.setVisible(false) }); };
        fly(gift, this.hero.x + 4, this.hero.y - 40);
        // отданное уже у жителя: просто гаснет над ладонью
        this.tweens.add({ targets: price, alpha: 0, duration: 500 });
        this.time.delayedCall(800, () => { layer.forEach((o) => o.destroy()); this.caption(what, A.back, () => this.toMap()); });
      };
      const P = STR.pipe, icon = gives === 'dark' ? 'icon-note-dark' : 'icon-flower-gold';
      const talk = (): void => {
        const w = game.wood!, n = game.guestRunes, free = game.guestFree, word = game.guestWord;
        const rune = n > 1 ? fmt(P.two, { v: P.twoOf[gives] }) : G.runeOf[gives], what = n > 0 ? fmt(G.gives, { v: rune }) : P.full;
        const pay = (): void => {
          const got = [n > 1 ? fmt(P.gotTwo, { v: P.twoOf[gives] }) : G.got[gives]];
          if (ask === 'rune' && !free) openDeckPicker(this, G.pickRune, (c) => { if (game.guestTrade(c.uid)) done(got); });
          else if (game.guestTrade()) done(got);
        };
        const buttons = [];
        if (n > 0) buttons.push({ label: n > 1 ? P.takeTwo : P.takeRune[gives], good: true, fn: pay });
        if (word) buttons.push({ label: STR.word.give, fn: () => this.askWord(done, talk) });
        if (game.songsLeft && w.sung?.[w.at] === undefined) buttons.push({ label: P.play, fn: () => this.pickSong(P.guestHint, (song, hard) => {
          layer.forEach((o) => (o as Phaser.GameObjects.Image).setVisible(false)); hint.setVisible(false);
          void this.play(song, hard).then((level) => {
            layer.forEach((o) => (o as Phaser.GameObjects.Image).setVisible(true)); hint.setVisible(true);
            openDialog(this, { title: G.guest[who], icon, lines: [level < 0 ? P.guestBad : level ? P.guestBest : P.guestGood], buttons: [{ label: STR.ok, good: true, fn: talk }] });
          });
        }) });
        buttons.push({ label: STR.itemClose });
        const lines = [free ? P.free : fmt(G.asks, { v: fmt(G.ask[ask], { n: ASGAL.glow.blood, name: game.spare?.name ?? '' }) }), what];
        if (n > 0) lines.push(G.desc[gives]);
        openDialog(this, { title: G.guest[who], icon, lines, buttons, grid: buttons.length > 2 });
      };
      const zone = this.add.zone(x, GROUND - img.displayHeight / 2, img.displayWidth * 0.8, img.displayHeight + 20).setInteractive({ useHandCursor: true });
      let down = false;
      zone.on('pointerdown', () => { down = true; }).on('pointerout', () => { down = false; }).on('pointerup', () => {
        if (!down || this.gone || dialogOpen() || !hint.active) return;
        down = false;
        Sound.click();
        talk();
      });
    };
  }

  /** Житель дает вещь за слово: что она делает, что обещаешь и чем обернется обман. */
  private askWord(done: (what: string[]) => void, back: () => void): void {
    const g = game.guestWord, T = STR.word;
    if (!g) return;
    openDialog(this, { title: g.spell.name, lines: [g.spell.full ?? '', g.spell.brokenText!.replace(STR.vow.broken, T.lose)], buttons: [{ label: T.give, good: true, fn: () => {
      if (!game.giveWord()) return;
      void askVow(this).then(() => done(game.offer ? [T.got, T.wait] : [T.got]));
    } }, { label: STR.itemClose, fn: back }] });
  }

  private gone = false;
  /** К карте; по ссылке разраба - обратно к списку боев. */
  private toMap(): void {
    if (this.gone) return;
    this.gone = true;
    saveRun('Wood');
    if (testMode() === 'fights') fadeTo(this, 'Fights', { wood: true }); else fadeTo(this, 'Wood');
  }

  private spareIcon(x: number, y: number): Phaser.GameObjects.Image { const key = `sicon-${game.spare!.id}`, has = this.textures.exists(key); return this.add.image(x, y, has ? key : 'icon-bag').setScale(2); }

  /** Из ладоней садовника поднимаются светящиеся цветы. */
  private blooms(...at: { x: number; y: number }[]): void {
    at.forEach((p, k) => [[-9, 8], [8, 7], [0, 12]].forEach(([dx, h], i) => {
      const c = this.add.container(p.x + dx, p.y + 1).setDepth(11), g = this.add.graphics();
      g.lineStyle(1, 0x6ad08a, 1).beginPath().moveTo(0, 0).lineTo(dx * 0.16, -h).strokePath();
      c.add([g, this.add.image(dx * 0.16, -h, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd060).setScale(0.35), this.add.image(dx * 0.16, -h, 'icon-flower-gold').setScale(0.8)]);
      c.setScale(0);
      this.tweens.add({ targets: c, scale: 1, duration: 700, delay: 500 + i * 260 + k * 120, ease: 'Back.easeOut', onComplete: () => this.tweens.add({ targets: c, angle: 5, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' }) });
    }));
  }

  /** Певица поет: темные ноты уплывают вверх. */
  private notes(x: number, y: number): void {
    let i = 0;
    this.time.addEvent({ delay: 900, loop: true, startAt: 600, callback: () => {
      const s = i++ % 2 ? 1 : -1, n = this.add.image(x + s * 14, y, 'icon-note-dark').setScale(2).setDepth(11).setAlpha(0);
      this.tweens.add({ targets: n, x: x + s * (44 + (i % 3) * 14), y: n.y - 66, duration: 2600, ease: 'Sine.easeOut' });
      this.tweens.add({ targets: n, alpha: 0.95, duration: 500, yoyo: true, hold: 1400, onComplete: () => n.destroy() });
    } });
  }

  /** Здесь уже были: враг спит, время другое, боя нет. */
  private async silence(id: string | undefined, tint?: number): Promise<void> {
    const w = game.wood!, asleep = !!id && !!w.done[w.at]?.won;
    if (asleep) { if (id !== 'nymph') this.shadow(448, 150); const s = await sleeper(this, id!, 448, GROUND - (id === 'nymph' ? WATER_UP : 0), 9); if (tint) s.setTint(tint); }
    this.onStop = () => void this.said.then(() => this.caption([asleep ? A.sleeps : A.gone], A.back, () => { saveRun('Wood'); fadeTo(this, 'Wood'); }));
  }

  /** Луг под деревом Дора: голос из кроны, потом бой. */
  private dorRoad(): void {
    if (!this.textures.exists('enemy-dor')) prepaint('Battle', { kind: 'dor' });
    if (!this.textures.exists(`wood-${BATTLE_TABLE_TOP + 1}-throne`)) prepaint('Battle', { kind: 'glade', art: 'throne', bottom: BATTLE_TABLE_TOP + 1 });
    const voice = brokenVoice(game) ?? roadVoice(game, 'throne');
    const said = voice ? new Promise<void>((ok) => { this.time.delayedCall(500, () => void dorVoice(this, voice).then(ok)); }) : Promise.resolve();
    this.onStop = () => void (async () => {
      await said;
      await new Promise<void>((ok) => { this.time.delayedCall(300, () => ok()); });
      saveRun('Battle');
      fadeTo(this, 'Battle');
    })();
  }

  /** Победа: Дор проводит ладонью, и фонарь снова горит. Корни расходятся, он идет первым, герой за ним, в свет. Дальше - кладбище асгальцев, GraveScene. */
  private async yields(record: RunRecord, wall: Phaser.GameObjects.Image): Promise<void> {
    prepaint('Grave', { kind: 'grave', part: 'walk' });
    const x = 392, S = DOR_SCALE.glade, gx = 572, gy = 322;
    this.shadow(x, 60);
    const shade = this.children.list[this.children.list.length - 1] as Phaser.GameObjects.Ellipse;
    const dor = this.add.image(x, GROUND, dorKey('2l')).setOrigin(0.5, 1).setScale(S).setDepth(9), gate = rootGate(this, wall, gx, gy, 3);
    this.hero.setX(this.stopX);
    this.lamp.setVisible(false); // Дор погасил его в бою
    const wait = (ms: number): Promise<void> => new Promise((ok) => { this.time.delayedCall(ms, () => ok()); });
    const tw = (c: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> => new Promise((ok) => { this.tweens.add({ ...c, onComplete: () => ok() }); });
    await wait(1100);
    dor.setTexture(dorKey('2h'));
    void dorWhisper(this, dor);
    await wait(700);
    const spark = this.add.image(x - dor.displayWidth * 0.3, GROUND - dor.displayHeight * 0.8, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffb050).setScale(0.6).setDepth(12);
    await tw({ targets: spark, x: this.hero.x + 17, y: this.hero.y - 20, duration: 900, ease: 'Sine.easeInOut' });
    spark.destroy();
    Sound.lanternLit();
    this.lamp.setVisible(true).setPosition(this.hero.x + 17, this.hero.y - 20);
    await wait(700);
    dor.setTexture(dorKey('2l'));
    await wait(400);
    await battleSay(this, A.dor, bossLine(DOR, 'death') ?? '', 'dor', 44);
    dor.setTexture(dorKey('2'));
    await gate.open();
    await wait(400);
    // он уходит первым
    dor.setTexture(dorKey('2b'));
    const go = (o: Phaser.GameObjects.Image, k: number, ms: number): Promise<void> => tw({ targets: o, x: gx, y: gy + 2, scale: k, duration: ms, ease: 'Sine.easeInOut' });
    void tw({ targets: shade, x: gx, y: gy, scale: 0.7, alpha: 0, duration: 2900, ease: 'Sine.easeInOut' });
    const led = go(dor, S * 0.78, 2900).then(() => tw({ targets: dor, alpha: 0, duration: 500 }));
    await wait(1300);
    // герой за ним: сперва по лугу, потом в проход
    const steps = this.time.addEvent({ delay: 170, loop: true, callback: () => { const f = this.hero.texture.key === 'hero-0' ? 1 : 0; this.hero.setTexture(`hero-${f}`); if (!f) Sound.footstep(); } });
    await go(this.hero, HERO_SCALE * 0.8, 3600);
    await led;
    const white = fullRect(this, 0xfffaec, 0).setDepth(40);
    void tw({ targets: [this.hero, this.lamp], alpha: 0, duration: 700 });
    await tw({ targets: white, fillAlpha: 1, duration: 1500, ease: 'Sine.easeIn' });
    steps.remove();
    await wait(400);
    fadeTo(this, 'Grave', { record });
  }

  private caption(lines: string[], label: string, go: () => void): void {
    const h = 30 + lines.length * 24, plate = this.add.rectangle(W / 2, 92, 460, h, 0x141030, 0.82).setStrokeStyle(1, 0x90e0c8, 0.8).setDepth(20).setAlpha(0);
    const t = lines.map((s, i) => { const x = txt(this, W / 2, 92 + (i - (lines.length - 1) / 2) * 24, s, FS.title, i ? '#ffe6a0' : '#f4fff8').setDepth(21).setAlpha(0); if (x.width > 440) x.setScale(440 / x.width); return x; });
    this.tweens.add({ targets: [plate, ...t], alpha: 1, duration: 400 });
    let gone = false;
    // на поляне кнопка под надписью: внизу она ложилась на спящего
    menuButton(this, W / 2, 92 + h / 2 + 26, 180, 34, label, () => { if (gone) return; gone = true; go(); }, { hot: true }).setDepth(21);
  }

  update(_t: number, dt: number): void {
    if (!this.hero?.active) return;
    if (this.walking) {
      this.hero.x = Math.min(this.stopX, this.hero.x + 0.12 * dt);
      this.time0 += dt;
      const f = Math.floor(this.time0 / 160) % 2;
      if (this.hero.texture.key !== `hero-${f}`) { this.hero.setTexture(`hero-${f}`).setY(f ? GROUND : GROUND - 1); if (!f) Sound.footstep(); }
      if (this.hero.x >= this.stopX) { this.walking = false; this.hero.setTexture('hero-0').setY(GROUND); this.onStop(); }
    }
    this.lamp.setPosition(this.hero.x + 17, this.hero.y - 20);
  }
}
