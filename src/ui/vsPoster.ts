import Phaser from 'phaser';
import { sceneSkip } from './sceneSkip';
import { Sound } from '../audio/SoundEngine';
import { STR, traitById } from '../core/data';
import type { EnemyDef } from '../core/types';
import { VS_FRAMES, posterHero, posterMob, vsFrames } from '../visual/posterArt';
import type { Raster } from '../visual/spriteKit';
import { bold } from './scorched';
import { VIEW_MAX, fullRect, pin, vp } from './viewport';
import { FS, W, txt } from './widgets';
import { takePainted } from '../visual/painted';

const DEPTH = 1500;
const RED = '#ff3c30';
/** Сколько постер стоит после того, как все прилетело (анкета владельца: всего около 2,5 с). */
const HOLD = 1750;

export function posterTex(scene: Phaser.Scene, key: string, make: () => Raster): string {
  if (!scene.textures.exists(key) && !takePainted(scene, key)) {
    const r = make(), tex = scene.textures.createCanvas(key, r.w, r.h)!;
    r.drawTo(tex.getContext());
    tex.refresh();
  }
  return key;
}

/** Строка красными буквами, каждая живет сама: чуть покачивается, вспыхивает. Возвращает y под текстом. */
function liveLetters(scene: Phaser.Scene, root: Phaser.GameObjects.Container, right: number, y: number, width: number, text: string): number {
  const probe = txt(scene, 0, 0, '', FS.title, RED).setVisible(false);
  const w = (s: string): number => probe.setText(s).width;
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && w(`${last} ${word}`) <= width) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word);
  }
  const bar = w('|'); // хвостовой пробел сам по себе не меряется
  let n = 0;
  for (const line of lines) {
    const x0 = right - w(line);
    [...line].forEach((ch, i) => {
      if (ch === ' ') return;
      const x = x0 + w(`${line.slice(0, i)}|`) - bar;
      const t = txt(scene, x, y, ch, FS.title, RED, [0, 0.5]).setStroke('#14040a', 4).setAlpha(0);
      root.add(t);
      scene.tweens.add({ targets: t, alpha: 1, duration: 90, delay: 14 * n });
      scene.tweens.add({ targets: t, y: y - 1.6, angle: n % 2 ? 1.6 : -1.6, duration: 260 + (n * 37) % 190, delay: (n * 53) % 300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      n++;
    });
    y += 21;
  }
  probe.destroy();
  return y;
}

/** Угли, летящие вверх от VS. */
function embers(scene: Phaser.Scene, root: Phaser.GameObjects.Container): void {
  const v = vp();
  for (let i = 0; i < 26; i++) {
    const x = v.left + ((i * 137) % 100) / 100 * (v.right - v.left), s = 1 + (i % 3);
    const e = scene.add.rectangle(x, 410, s, s, [0xff6a2a, 0xffb040, 0xd02a1c][i % 3]).setBlendMode(Phaser.BlendModes.ADD);
    root.add(e);
    scene.tweens.add({ targets: e, y: -20, x: x + 40 - (i * 29) % 80, alpha: { from: 1, to: 0.1 }, duration: 1500 + (i * 83) % 1300, delay: (i * 71) % 900, repeat: -1 });
  }
}

/**
 * Постер «Странник VS моб» перед боем (владелец, плейтест 0.11.1, п. 1): весь экран, за ним видно поле боя.
 * Стоит около 2,5 с, касание пропускает.
 */
export function vsPoster(scene: Phaser.Scene, foe: EnemyDef, traits: readonly string[]): Promise<void> {
  const v = vp(), wide = Math.min(1, (v.right - v.left - W) / 200);
  posterTex(scene, 'poster-hero', () => posterHero());
  posterTex(scene, `poster-${foe.sprite}`, () => posterMob(foe.sprite));
  if (!scene.textures.exists('vs-0')) vsFrames().forEach((r, i) => posterTex(scene, `vs-${i}`, () => r));

  const root = scene.add.container(0, 0).setDepth(DEPTH);
  const dim = fullRect(scene, 0x07030c, 0.62).setInteractive();
  root.add(dim);
  // две стороны: холодная снизу слева, кровавая сверху справа, между ними раскаленная черта
  const L = VIEW_MAX.left, R = VIEW_MAX.right, T = VIEW_MAX.top, B = VIEW_MAX.bottom, g = scene.add.graphics();
  g.fillStyle(0x0a2230, 0.5).fillPoints([{ x: L, y: T }, { x: 90, y: T }, { x: 550, y: B }, { x: L, y: B }].map((p) => new Phaser.Math.Vector2(p.x, p.y)), true);
  g.fillStyle(0x3a0610, 0.55).fillPoints([{ x: 90, y: T }, { x: R, y: T }, { x: R, y: B }, { x: 550, y: B }].map((p) => new Phaser.Math.Vector2(p.x, p.y)), true);
  root.add(g);
  // ниже VS черта догорает: под именем и красными буквами ее нет
  const slashX = (y: number): number => 90 + (460 * (y - T)) / (B - T), g2 = scene.add.graphics();
  for (const [w, c, a] of [[9, 0x8a1410, 0.6], [4, 0xff5a20, 0.9], [1.5, 0xffe0a0, 1]]) {
    g2.lineStyle(w, c, a).lineBetween(90, T, slashX(236), 236);
    for (let k = 0; k < 9; k++) g2.lineStyle(w, c, a * (1 - (k + 1) / 10)).lineBetween(slashX(236 + k * 5), 236 + k * 5, slashX(241 + k * 5), 241 + k * 5);
  }
  root.add(g2);
  embers(scene, root);

  const heroX = 150 - 44 * (1 - wide), mobX = -158 + 30 * (1 - wide);
  const hero = scene.add.image(0, 404, 'poster-hero').setOrigin(0.5, 1).setScale(2), eyes = foe.sprite === 'dor';
  const mob = scene.add.image(0, eyes ? 24 : -6, `poster-${foe.sprite}`).setOrigin(0.5, 0).setScale(eyes ? 1.25 : 2); // глаза в кроне шире постера
  pin(scene, hero, 'left', heroX); pin(scene, mob, 'right', -mobX);
  const vs = scene.add.image(W / 2 + 4 + 12 * (1 - wide), 200, 'vs-0').setScale(4.5).setAlpha(0);
  const glow = scene.add.image(W / 2, 206, 'glow').setTint(0xff3a14).setScale(7.4, 5.6).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
  root.add([mob, hero, glow, vs]);
  const flame = scene.time.addEvent({ delay: 70, loop: true, callback: () => { vs.setTexture(`vs-${Math.floor(scene.time.now / 70) % VS_FRAMES}`); } });

  const label = bold(txt(scene, 0, 382, STR.foe.hero, FS.big, '#e8f4ff', [0, 0.5]).setStroke('#061018', 5), '#e8f4ff').setStroke('#061018', 5).setAlpha(0);
  pin(scene, label, 'left', 18);
  const right = v.right - 18, top = traits.length > 1 ? 268 : 296, name = txt(scene, right, top, foe.elite ? `${STR.foe.elite}\n${foe.name}` : foe.name, FS.big, '#fff0d8', [1, foe.elite ? 0.75 : 0.5]).setAlign('right').setStroke('#1a0408', 5).setAlpha(0);
  root.add([label, name]);

  return new Promise((done) => {
    let over = false;
    const timers: Phaser.Time.TimerEvent[] = [];
    const at = (ms: number, fn: () => void): void => { timers.push(scene.time.delayedCall(ms, fn)); };
    const finish = (): void => {
      if (over) return;
      over = true;
      skip.off();
      timers.forEach((t) => t.remove());
      const kids = [...root.list];
      scene.tweens.add({
        targets: root, alpha: 0, duration: 200, onComplete: () => { flame.remove(); scene.tweens.killTweensOf(kids); root.destroy(); done(); },
      });
    };
    const hx = hero.x, mx = mob.x;
    root.setAlpha(0);
    scene.tweens.add({ targets: root, alpha: 1, duration: 120 });
    hero.x = hx - 330; mob.x = mx + 330;
    scene.tweens.add({ targets: hero, x: hx, duration: 300, ease: 'Cubic.easeOut' });
    scene.tweens.add({ targets: mob, x: mx, duration: 300, delay: 90, ease: 'Cubic.easeOut' });
    at(330, () => {
      Sound.enemyIntent('curse');
      scene.tweens.add({ targets: vs, scale: 1.55, alpha: 1, duration: 170, ease: 'Cubic.easeIn' });
      scene.tweens.add({ targets: glow, alpha: 0.5, duration: 300, delay: 150 });
    });
    at(420, () => {
      scene.tweens.add({ targets: [label, name], alpha: 1, duration: 160 });
      let y = top + 27;
      for (const id of traits) y = liveLetters(scene, root, right, y, Math.min(330, v.right - 330), traitById(id)?.poster ?? '') + 3;
    });
    // медленный наезд, чтобы постер не стоял мертвым
    at(520, () => { scene.tweens.add({ targets: hero, x: hx + 6, duration: HOLD + 400 }); scene.tweens.add({ targets: mob, x: mx - 6, duration: HOLD + 400 }); scene.tweens.add({ targets: glow, alpha: 0.34, duration: 240, yoyo: true, repeat: -1 }); });
    at(600 + HOLD + (traits.length - 1) * 700, finish);
    const skip = sceneSkip(scene, finish);
  });
}
