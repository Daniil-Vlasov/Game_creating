import Phaser from 'phaser';
import { pipeSong } from '../audio/pipe';
import { Sound } from '../audio/SoundEngine';
import { ASGAL, STR } from '../core/data';
import type { SongDef } from '../core/songs';
import { HERO_F, PIPE_END, heroPipe } from '../visual/heroLift';
import { menuButton } from './menuButton';
import { fullRect, vp } from './viewport';
import { FS, W, txt } from './widgets';

/**
 * Дудочка (0.15.21, анкета владельца 2026-12-26: «Герой сидит с флейтой, огоньки плывут по дугам к четырем кругам внизу, касаешься в такт»).
 * Касание считается сразу, как палец лег: это ритм. Время - от сцены, свернул игру - песня ждет.
 */
const LANES = [140, 253, 387, 500], CY = 356, R = 25, TINT = [0x7af0d8, 0xffd070, 0xf0a0d8, 0xa8b4ff], HERO = { x: 236, y: 304, s: 1.7 }, D = 60;
/** На время песни поляна поднимается: герой сидит там же, где стоял, а низ экрана свободен для кругов. */
const UP = 62;
export interface Played { hits: number; total: number; clean: boolean }

export function playPipe(scene: Phaser.Scene, song: SongDef, hard: boolean): Promise<Played> {
  const rule = ASGAL.flute[hard ? 'hard' : 'easy'], s = pipeSong(song, rule.min, ASGAL.flute.from), LEAD = rule.fly + 0.5;
  const cam = scene.cameras.main, home = cam.scrollY, c = scene.add.container(0, UP).setDepth(D), veil = fullRect(scene, 0x0c1a30, 0.3).setInteractive();
  c.add(veil);
  const foot = scene.add.graphics();
  const fx = vp().left - 40, fw = vp().right - vp().left + 80;
  foot.fillGradientStyle(0x0a1a28, 0x0a1a28, 0x0a1a28, 0x0a1a28, 0, 0, 1, 1).fillRect(fx, 296, fw, 36).fillStyle(0x0a1a28, 1).fillRect(fx, 332, fw, 140);
  c.add(foot);
  const frames = [-1, 0, 1].map((k) => { const key = `hero-pipe-${k}`; if (!scene.textures.exists(key)) { const r = heroPipe(k), t = scene.textures.createCanvas(key, r.w, r.h)!; r.drawTo(t.getContext()); t.refresh(); } return key; });
  c.add(scene.add.ellipse(HERO.x, HERO.y, 74, 12, 0x0a2030, 0.4));
  const hero = scene.add.image(HERO.x, HERO.y, frames[1]).setOrigin(0.5, 1).setScale(HERO.s / HERO_F);
  c.add(hero);
  const mouth = { x: HERO.x + PIPE_END.x * HERO.s, y: HERO.y + PIPE_END.y * HERO.s };
  const rings = LANES.map((x, i) => {
    const halo = scene.add.image(x, CY, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(TINT[i]).setScale(1.5).setAlpha(0.22), g = scene.add.circle(x, CY, R, 0x142c48, 1).setStrokeStyle(3, TINT[i], 0.95);
    c.add([halo, g]);
    return { halo, g };
  });
  c.add(txt(scene, W / 2, 40, song.name, FS.title, '#f4fff8').setStroke('#0a2030', 4));
  const lineBack = scene.add.rectangle(W / 2, 58, 200, 4, 0x0a2030, 0.8), line = scene.add.rectangle(W / 2 - 100, 58, 0, 4, 0x9ff0e4).setOrigin(0, 0.5);
  c.add([lineBack, line]);
  const hint = txt(scene, W / 2, 312, STR.pipe.how, FS.body, '#e8f4f0').setStroke('#0a2030', 4);
  c.add(hint);
  const state = s.notes.map((n) => ({ ...n, done: 0 as 0 | 1 | -1, img: null as Phaser.GameObjects.Image | null }));
  let t = -LEAD, hits = 0, stray = 0, beat = 0, over = false;
  const flare = (i: number, good: boolean): void => {
    const { halo, g } = rings[i];
    scene.tweens.killTweensOf([halo, g]);
    halo.setScale(good ? 2.8 : 1.5).setAlpha(good ? 0.95 : 0.1); g.setScale(good ? 1.18 : 0.92);
    scene.tweens.add({ targets: halo, scale: 1.5, alpha: 0.22, duration: 320 });
    scene.tweens.add({ targets: g, scale: 1, duration: 220, ease: 'Sine.easeOut' });
    if (!good) return;
    for (let k = 0; k < 5; k++) { const p = scene.add.image(LANES[i], CY, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(TINT[i]).setScale(0.35); c.add(p); const a = -Math.PI * (0.15 + 0.175 * k); scene.tweens.add({ targets: p, x: p.x + Math.cos(a) * 44, y: p.y + Math.sin(a) * 40, alpha: 0, duration: 420, ease: 'Cubic.easeOut', onComplete: () => p.destroy() }); }
  };
  const press = (i: number): void => {
    if (over || t < -LEAD + 0.3) return;
    let best: (typeof state)[number] | null = null;
    for (const n of state) if (!n.done && n.lane === i && Math.abs(n.at - t) <= rule.hit && (!best || Math.abs(n.at - t) < Math.abs(best.at - t))) best = n;
    if (!best) { if (t > -0.3) stray++; flare(i, false); Sound.pipeMiss(); return; }
    best.done = 1; hits++; best.img?.destroy(); best.img = null;
    flare(i, true);
    Sound.pipe(best.midi, best.dur);
  };
  // касание по всей полосе над кругом: пальцу не нужно целиться
  LANES.forEach((x, i) => { const a = i ? (LANES[i - 1] + x) / 2 : vp().left - 40, b = i < 3 ? (LANES[i + 1] + x) / 2 : vp().right + 40; c.add(scene.add.zone(a, 296, b - a, 130).setOrigin(0).setInteractive().on('pointerdown', () => press(i))); });
  return new Promise((ok) => {
    const end = (quit: boolean): void => {
      if (over) return;
      over = true;
      scene.events.off('update', tick);
      Sound.pipeStage(false);
      const missed = state.filter((n) => n.done !== 1).length;
      scene.tweens.add({ targets: cam, scrollY: home, duration: 450, ease: 'Sine.easeInOut' });
      scene.tweens.add({ targets: c, alpha: 0, duration: 450, onComplete: () => { c.destroy(); frames.forEach((k) => scene.textures.remove(k)); ok({ hits: quit ? 0 : hits, total: state.length, clean: !quit && !missed && !stray }); } });
    };
    const tick = (_n: number, dt: number): void => {
      const was = t; t += Math.min(dt, 100) / 1000;
      hint.setAlpha(Phaser.Math.Clamp(-t / 0.5 + 1.5, 0, 1));
      line.setSize(200 * Phaser.Math.Clamp(t / s.length, 0, 1), 4);
      for (const b of s.bass) if (b.at > was && b.at <= t) { Sound.pipeBass(b.midi); beat++; hero.setTexture(frames[[1, 2, 1, 0][beat % 4]]); }
      for (const n of state) {
        if (n.done) continue;
        const k = 1 - (n.at - t) / rule.fly;
        if (k < 0) break;
        if (t - n.at > rule.hit) { n.done = -1; const im = n.img; n.img = null; if (im) scene.tweens.add({ targets: im, alpha: 0, y: im.y + 16, duration: 220, onComplete: () => im.destroy() }); continue; }
        n.img ??= (() => { const im = scene.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(TINT[n.lane]); c.add(im); return im; })();
        // дуга: сперва вверх от дудочки, потом вниз в свой круг
        const x = LANES[n.lane], up = 74 + Math.abs(x - mouth.x) * 0.16, q = Math.min(k, 1.12);
        n.img.setPosition(mouth.x + (x - mouth.x) * q, mouth.y + (CY - mouth.y) * q * q - Math.sin(Math.min(1, q) * Math.PI) * up).setScale(0.5 + 0.55 * Math.min(1, k)).setAlpha(Math.min(1, k * 5));
      }
      if (t > s.length + 0.4) end(false);
    };
    const quit = menuButton(scene, vp().left + 92, 46, 130, 30, STR.pipe.stop, () => end(true));
    c.add(quit);
    c.setAlpha(0);
    scene.tweens.add({ targets: c, alpha: 1, duration: 350 });
    scene.tweens.add({ targets: cam, scrollY: home + UP, duration: 450, ease: 'Sine.easeInOut' });
    Sound.pipeStage(true);
    scene.events.on('update', tick);
    scene.events.once('shutdown', () => { scene.events.off('update', tick); if (!over) Sound.pipeStage(false); });
    // для проверки: скрипт играет за героя
    (scene as unknown as { pipe?: unknown }).pipe = { state, press, now: () => t, skip: (to: number) => { t = to; } };
  });
}
