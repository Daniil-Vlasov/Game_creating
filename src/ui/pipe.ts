import Phaser from 'phaser';
import { pipeSong } from '../audio/pipe';
import { Sound } from '../audio/SoundEngine';
import { ASGAL, STR } from '../core/data';
import { profile, saveProfile } from '../core/save';
import type { SongDef } from '../core/songs';
import { HERO_F, heroPipe } from '../visual/heroLift';
import { menuButton } from './menuButton';
import { fullRect, vp } from './viewport';
import { FS, H, W, txt } from './widgets';

/**
 * Дудочка (0.15.24, большая анкета владельца 2027-01-02): огоньки падают прямо сверху вниз с одной скоростью, яркие, с белой
 * серединой; 3 дорожки в простой песне и 4 в трудной, там же длинные ноты. Поляна темнеет, герой слева, слушатель справа.
 * Касание считается сразу, как палец лег: это ритм. Время - от сцены, свернул игру - песня ждет.
 */
const TOP = 62, LINE = 336, R = 23, D = 60, HERO = { x: 98, y: 366, s: 1.7 }, SIDE = 548;
const TINT = [0x3ff0c8, 0xffc23a, 0xff7ac8, 0x8a9cff], TEXT = ['#7ffbe0', '#ffd878', '#ffa6dc', '#b4c0ff'];
/** Сколько попаданий подряд будит лютню и голос леса. */
const BAND = [6, 14];
type Side = Phaser.GameObjects.Image | Phaser.GameObjects.Ellipse;
export interface Played { hits: number; total: number; clean: boolean }

export function playPipe(scene: Phaser.Scene, song: SongDef, hard: boolean, listener: Side[] = []): Promise<Played> {
  const rule = ASGAL.flute[hard ? 'hard' : 'easy'], n = rule.lanes, s = pipeSong(song, rule.min, ASGAL.flute.from, n, rule.hold), wide = hard ? 62 : 74;
  const x0 = W / 2 - wide * n / 2, lanes = Array.from({ length: n }, (_, i) => x0 + wide * (i + 0.5)), tint = hard ? TINT : [TINT[0], TINT[1], TINT[2]], ink = hard ? TEXT : TEXT.slice(0, 3);
  const LEAD = Math.max(rule.fly + 0.3, s.beat * 3 + 0.5), pace = (LINE - TOP) / rule.fly;
  const c = scene.add.container(0, 0).setDepth(D), veil = fullRect(scene, 0x06101f, 0.66).setInteractive();
  c.add(veil);
  // темная подложка дорожек: на ней огоньки видно на любой поляне
  const board = scene.add.graphics();
  board.fillStyle(0x040a16, 0.9).fillRect(x0 - 6, TOP - 8, wide * n + 12, H - TOP + 60).lineStyle(2, 0x2c4a6a, 1).strokeRect(x0 - 6, TOP - 8, wide * n + 12, H - TOP + 60);
  lanes.forEach((x, i) => { board.fillStyle(tint[i], 0.07).fillRect(x - wide / 2 + 2, TOP - 6, wide - 4, H - TOP + 56); if (i) board.fillStyle(0x2c4a6a, 0.8).fillRect(x - wide / 2, TOP - 6, 1, H - TOP + 56); });
  c.add(board);
  const bars = scene.add.graphics(), trails = scene.add.graphics();
  c.add(bars);
  const press0 = lanes.map((x, i) => { const g = scene.add.rectangle(x, (TOP + H) / 2, wide - 4, H - TOP + 60, tint[i], 0); c.add(g); return g; });
  // черта попадания и круги на ней
  c.add(scene.add.rectangle(W / 2, LINE, wide * n + 12, 7, 0x9fe8ff, 0.25));
  c.add(scene.add.rectangle(W / 2, LINE, wide * n + 12, 2, 0xffffff, 0.95));
  const rings = lanes.map((x, i) => {
    const halo = scene.add.image(x, LINE, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(tint[i]).setScale(1.4).setAlpha(0.25), g = scene.add.circle(x, LINE, R, 0x0a1830, 1).setStrokeStyle(3, tint[i], 1);
    c.add([halo, g]);
    return { halo, g };
  });
  c.add(trails);
  const words = lanes.map((x, i) => { const t = txt(scene, x, LINE + 38, '', FS.body, ink[i]).setStroke('#040a16', 4).setAlpha(0); c.add(t); return t; });
  // герой играет сбоку, слушатель с другой стороны: оба над темнотой
  const frames = [-1, 0, 1].map((k) => { const key = `hero-pipe-${k}`; if (!scene.textures.exists(key)) { const r = heroPipe(k), t = scene.textures.createCanvas(key, r.w, r.h)!; r.drawTo(t.getContext()); t.refresh(); } return key; });
  c.add(scene.add.ellipse(HERO.x, HERO.y, 74, 12, 0x02060c, 0.5));
  const hero = scene.add.image(HERO.x, HERO.y, frames[1]).setOrigin(0.5, 1).setScale(HERO.s / HERO_F);
  c.add(hero);
  const was = listener.map((o) => ({ o, x: o.x, depth: o.depth })), shift = listener.length ? SIDE - listener[0].x : 0;
  was.forEach(({ o, depth }) => { o.setDepth(D + 1 + depth / 100); scene.tweens.add({ targets: o, x: o.x + shift, duration: 500, ease: 'Sine.easeInOut' }); });
  c.add(txt(scene, W / 2, 34, song.name, FS.title, '#f4fff8').setStroke('#0a2030', 4));
  c.add(scene.add.rectangle(W / 2, 48, 180, 3, 0x1c3048, 1));
  const line = scene.add.rectangle(W / 2 - 90, 48, 0, 3, 0x9ff0e4).setOrigin(0, 0.5), count = txt(scene, W / 2, 170, '', FS.title, '#ffffff').setStroke('#040a16', 8).setScale(3).setAlpha(0), hint = txt(scene, W / 2, 232, '', FS.body, '#ffffff').setStroke('#040a16', 5).setWordWrapWidth(wide * n - 10).setAlign('center');
  c.add(line);

  /** Огонек: темная обводка, цветной шар, светлая середина. */
  const orb = (i: number): Phaser.GameObjects.Container => {
    const o = scene.add.container(lanes[i], TOP, [scene.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(tint[i]).setScale(1.15).setAlpha(0.9), scene.add.circle(0, 0, 16, 0x040a16), scene.add.circle(0, 0, 14, tint[i]), scene.add.circle(0, 0, 8.5, 0xffffff, 0.55), scene.add.circle(0, 0, 6, 0xffffff)]);
    c.addAt(o, c.getIndex(trails) + 1);
    return o;
  };
  const tail = (i: number, y: number, len: number, a: number): void => { for (let k = 0; k < 6; k++) trails.fillStyle(tint[i], a * (0.42 - k * 0.07)).fillRect(lanes[i] - 8 + k, y - len * (k + 1) / 6, 16 - k * 2, len / 6); };
  const say = (i: number, text: string): void => { const t = words[i]; scene.tweens.killTweensOf(t); t.setText(text).setAlpha(1).setY(LINE + 38); scene.tweens.add({ targets: t, alpha: 0, delay: 260, duration: 260 }); };
  const flare = (i: number, good: 0 | 1 | 2): void => {
    const { halo, g } = rings[i];
    scene.tweens.killTweensOf([halo, g, press0[i]]);
    halo.setScale(good ? 1.8 + good * 0.6 : 1.4).setAlpha(good ? 1 : 0.15); g.setScale(good ? 1.16 : 0.92); g.setFillStyle(good > 1 ? 0xffffff : good ? tint[i] : 0x0a1830);
    press0[i].setFillStyle(tint[i], good ? 0.28 : 0.1);
    scene.tweens.add({ targets: halo, scale: 1.4, alpha: 0.25, duration: 340 });
    scene.tweens.add({ targets: g, scale: 1, duration: 200, ease: 'Sine.easeOut', onComplete: () => g.setFillStyle(0x0a1830) });
    scene.tweens.add({ targets: press0[i], fillAlpha: 0, duration: 260 });
    for (let k = 0; k < good * 4; k++) { const p = scene.add.circle(lanes[i], LINE, 2.4, k % 2 ? 0xffffff : tint[i]); c.add(p); const a = -Math.PI * (0.1 + 0.8 * k / (good * 4 - 1)); scene.tweens.add({ targets: p, x: p.x + Math.cos(a) * 42, y: p.y + Math.sin(a) * 46, alpha: 0, duration: 430, ease: 'Cubic.easeOut', onComplete: () => p.destroy() }); }
  };

  const state = s.notes.map((q) => ({ ...q, done: 0 as 0 | 1 | -1, img: null as Phaser.GameObjects.Container | null }));
  type Note = (typeof state)[number];
  const held = new Map<number, { n: Note; stop: () => void }>();
  let t = -LEAD, hits = 0, stray = 0, row = 0, beat = 0, over = false, said = 4, seen = performance.now();
  // первая игра в жизни: три пробных огонька ждут пальца на черте
  let learn = profile.heard.pipe ? -1 : 0, drop: Phaser.GameObjects.Container | null = null;
  const learnNext = (): void => { drop?.destroy(); drop = learn < 3 ? orb(learn) : null; hint.setText(learn < 3 ? STR.pipe.learn[learn] : '').setAlpha(1); if (learn >= 3) { learn = -1; profile.heard.pipe = 1; saveProfile(); intro(); } };
  const intro = (): void => { hint.setText(hard ? STR.pipe.hold : STR.pipe.how).setAlpha(1); scene.tweens.add({ targets: hint, alpha: 0, delay: LEAD * 1000 - 500, duration: 400 }); };
  const lose = (i: number, word: string): void => { row = 0; say(i, word); };
  const press = (i: number): void => {
    if (over) return;
    if (learn >= 0) {
      if (!drop || lanes[i] !== drop.x) return;
      if (LINE - drop.y > pace * rule.hit) { flare(i, 0); say(i, STR.pipe.grade.early); return; }
      flare(i, 2); say(i, STR.pipe.grade.exact); Sound.pipe(69 + learn * 3, 0.6); learn++; learnNext();
      return;
    }
    if (t < -rule.hit) return;
    // точный миг касания, а не последнего кадра
    const now = t + Math.min(0.05, (performance.now() - seen) / 1000);
    let best: Note | null = null;
    for (const q of state) if (!q.done && q.lane === i && Math.abs(q.at - now) <= rule.hit && (!best || Math.abs(q.at - now) < Math.abs(best.at - now))) best = q;
    if (!best) { stray++; flare(i, 0); lose(i, STR.pipe.grade.miss); Sound.pipeMiss(); return; }
    const exact = Math.abs(best.at - now) <= rule.near;
    best.done = 1; hits++; row++; best.img?.destroy(); best.img = null;
    flare(i, exact ? 2 : 1);
    say(i, exact ? STR.pipe.grade.exact : STR.pipe.grade.near);
    if (best.hold) { held.get(i)?.stop(); held.set(i, { n: best, stop: Sound.pipeHold(best.midi, best.at + best.hold - now) }); }
    else Sound.pipe(best.midi, best.dur);
  };
  const release = (i: number): void => {
    const h = held.get(i);
    if (!h) return;
    held.delete(i); h.stop();
    if (h.n.at + h.n.hold - t > 0.22) { stray++; lose(i, STR.pipe.grade.early); }
  };
  // палец кладут куда угодно на свою дорожку, крайние тянутся до края экрана
  const fingers = new Map<number, number>();
  const zones = lanes.map((x, i) => { const a = i ? x - wide / 2 : vp().left - 40, b = i < n - 1 ? x + wide / 2 : vp().right + 40, z = scene.add.zone(a, 120, b - a, H - 60).setOrigin(0).setInteractive(); z.on('pointerdown', (p: Phaser.Input.Pointer) => { fingers.set(p.id, i); press(i); }); return z; });
  c.add(zones);
  c.add([count, hint]);
  const up = (p: Phaser.Input.Pointer): void => { const i = fingers.get(p.id); fingers.delete(p.id); if (i !== undefined) release(i); };
  scene.input.on('pointerup', up);
  return new Promise((ok) => {
    const end = (quit: boolean): void => {
      if (over) return;
      over = true;
      scene.events.off('update', tick); scene.input.off('pointerup', up);
      held.forEach((h) => h.stop()); held.clear();
      Sound.pipeStage(false);
      const missed = state.filter((q) => q.done !== 1).length;
      was.forEach(({ o, x }) => scene.tweens.add({ targets: o, x, duration: 450, ease: 'Sine.easeInOut' }));
      scene.tweens.add({ targets: c, alpha: 0, duration: 450, onComplete: () => { was.forEach(({ o, depth }) => o.setDepth(depth)); c.destroy(); frames.forEach((k) => scene.textures.remove(k)); ok({ hits: quit ? 0 : hits, total: state.length, clean: !quit && !missed && !stray }); } });
    };
    const tick = (_n: number, dt: number): void => {
      const d = Math.min(dt, 100) / 1000;
      seen = performance.now();
      trails.clear();
      if (learn >= 0) { if (drop) { drop.y = Math.min(LINE, drop.y + pace * 0.8 * d); tail(lanes.indexOf(drop.x), drop.y, 26, 1); if (drop.y >= LINE) drop.setScale(1 + Math.sin(seen / 140) * 0.1); } return; }
      const prev = t; t += d;
      line.setSize(180 * Phaser.Math.Clamp(t / s.length, 0, 1), 3);
      const left = Math.ceil(-t / s.beat);
      if (left !== said && left >= 0 && left <= 3) { said = left; if (left) { count.setText(String(left)).setAlpha(1).setScale(3.4); scene.tweens.killTweensOf(count); scene.tweens.add({ targets: count, scale: 2.6, alpha: 0, duration: s.beat * 950, ease: 'Sine.easeIn' }); Sound.pipeCount(left === 1); } }
      // такты едут вместе с огоньками: по ним видно счет
      bars.clear();
      for (const b of s.bass) { const y = LINE - (b.at - t) * pace; if (y > TOP && y < H + 20) bars.fillStyle(0x6a90b8, 0.35).fillRect(x0 - 4, y, wide * n + 8, 1); if (b.at > prev && b.at <= t) { Sound.pipeBass(b.midi); Sound.pipeBand(b.midi, BAND.filter((k) => row >= k).length, s.beat); beat++; hero.setTexture(frames[[1, 2, 1, 0][beat % 4]]); } }
      held.forEach((h, i) => { const rest = h.n.at + h.n.hold - t; if (rest <= 0) { held.delete(i); flare(i, 1); return; } trails.fillStyle(tint[i], 0.9).fillRect(lanes[i] - 8, LINE - rest * pace, 16, rest * pace).fillStyle(0xffffff, 0.8).fillRect(lanes[i] - 3, LINE - rest * pace, 6, rest * pace); rings[i].halo.setScale(1.9 + Math.sin(seen / 60) * 0.15).setAlpha(0.9); });
      for (const q of state) {
        if (q.done) continue;
        const y = LINE - (q.at - t) * pace;
        if (y < TOP) break;
        if (t - q.at > rule.hit) { q.done = -1; lose(q.lane, STR.pipe.grade.miss); const im = q.img; q.img = null; if (im) scene.tweens.add({ targets: im, alpha: 0, y: im.y + 34, duration: 240, onComplete: () => im.destroy() }); continue; }
        q.img ??= orb(q.lane);
        q.img.setY(y);
        if (q.hold) { const top = Math.max(TOP, y - q.hold * pace); trails.fillStyle(tint[q.lane], 0.75).fillRect(lanes[q.lane] - 8, top, 16, y - top).fillStyle(0xffffff, 0.45).fillRect(lanes[q.lane] - 3, top, 6, y - top); }
        else tail(q.lane, y, Math.min(26, y - TOP), 1);
      }
      if (t > s.length + 0.4) end(false);
    };
    const quit = menuButton(scene, vp().left + 92, 46, 130, 30, STR.pipe.stop, () => end(true));
    c.add(quit);
    c.setAlpha(0);
    scene.tweens.add({ targets: c, alpha: 1, duration: 350 });
    Sound.pipeStage(true);
    if (learn >= 0) learnNext(); else intro();
    scene.events.on('update', tick);
    scene.events.once('shutdown', () => { scene.events.off('update', tick); scene.input.off('pointerup', up); if (!over) { held.forEach((h) => h.stop()); Sound.pipeStage(false); } });
    // для проверки: скрипт играет за героя
    (scene as unknown as { pipe?: unknown }).pipe = { state, press, release, now: () => t, skip: (to: number) => { t = to; }, learning: () => learn };
  });
}
