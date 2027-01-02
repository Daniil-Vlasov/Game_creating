import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { fmt } from '../core/format';
import { GRAB, HERO_F, floorLamp, heroFall, liftLantern } from '../visual/heroLift';
import { canvasTexture, Pix } from '../visual/pixelArt';
import { stage } from './bossDeath';
import { noise } from '../visual/asgalScenery';
import { fullRect, vp } from './viewport';
import { posterTex } from './vsPoster';
import { FS, W, txt } from './widgets';
import { dorKey } from './woodArt';

/** Сцены Дора (0.15.4, анкета владельца 2026-12-25): удары лесом, шепот, король из листьев, погасший фонарь, корни расходятся после победы. */
const ADD = Phaser.BlendModes.ADD;
const ROOT = [0x5a4c86, 0x8a7cb4, 0xb8aed4, 0xdcd4ea, 0xf4f0f6];
const LEAVES = [0x268488, 0x4cb8ac, 0x96e2cc, 0xc9a2e8];

/** Корень: растет снизу вверх, загнут, к концу тоньше. */
function rootTexture(scene: Phaser.Scene, k: number): string {
  const key = `dor-root-${k}`;
  if (!scene.textures.exists(key)) canvasTexture(scene, key, 44, 130, (p) => {
    for (let y = 129; y >= 0; y--) {
      const u = 1 - y / 129, r = 9 * (1 - u) ** 0.75 + 0.6, x = 22 + Math.sin(u * 3.4 + k * 1.9) * 9 * u * (k % 2 ? -1 : 1);
      for (let i = -r; i <= r; i++) { const t = 0.5 - i / (r * 2.4) + Math.sin(i * 1.7 + y * 0.09) * 0.14; p.px(Math.round(x + i), y, ROOT[Math.max(0, Math.min(4, Math.floor(t * 5 + Pix.bayer(Math.round(x + i), y) * 0.9 - 0.4)))]); }
      p.px(Math.round(x - r - 1), y, 0x2a1e58); p.px(Math.round(x + r + 1), y, 0x2a1e58);
    }
  });
  return key;
}

/** Корни крест-накрест поверх руны. */
export function heldTexture(scene: Phaser.Scene, w: number, h: number): string {
  const key = 'dor-held';
  if (!scene.textures.exists(key)) canvasTexture(scene, key, w, h, (p) => {
    for (const [x0, y0, x1, y1, b, t] of [[0, h * 0.8, w, h * 0.3, -9, 3.6], [0, h * 0.22, w, h * 0.66, 7, 3], [w * 0.2, h, w * 0.72, 0, 6, 2.6]] as const) for (let q = 0; q <= 130; q++) {
      const u = q / 130, x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u + Math.sin(u * 3.14) * b + Math.sin(u * 11) * 1.4, r = t * (1 - Math.abs(u - 0.4) * 0.7);
      for (let i = -r - 1; i <= r + 1; i++) { const e = i / (r + 0.5); p.px(Math.round(x), Math.round(y + i), Math.abs(e) > 0.95 ? 0x2a1e58 : ROOT[Math.max(0, Math.min(4, Math.floor(3.4 - e * 2 + Math.sin(q * 0.8 + i) * 0.6)))]); }
    }
  });
  return key;
}

/** Корни из земли: бьют под героем и уходят обратно. */
export function dorRoots(scene: Phaser.Scene, x: number, y: number, hero: Phaser.GameObjects.Image): Promise<void> {
  const list = [-52, -22, 6, 34, 60].map((dx, k) => scene.add.image(x + dx, y + 134, rootTexture(scene, k % 4)).setOrigin(0.5, 1).setAngle(dx * 0.16).setDepth(hero.depth));
  list.forEach((r) => scene.children.moveTo(r as Phaser.GameObjects.GameObject, scene.children.getIndex(hero as Phaser.GameObjects.GameObject) + 1)); // стол нарисован позже и закрывает низ: корни растут из травы
  Sound.kingStep(6, false);
  return new Promise((ok) => {
    list.forEach((r, k) => scene.tweens.add({ targets: r, y: y + 22 + (k % 2) * 14, duration: 170, delay: k * 34, ease: 'Back.easeOut' }));
    scene.time.delayedCall(330, () => {
      ok();
      list.forEach((r, k) => scene.tweens.add({ targets: r, y: y + 140, duration: 420, delay: 260 + k * 30, ease: 'Sine.easeIn', onComplete: () => r.destroy() }));
    });
  });
}

function petalTexture(scene: Phaser.Scene): string {
  const key = 'dor-petal';
  if (!scene.textures.exists(key)) canvasTexture(scene, key, 7, 5, (p) => { ['..www..', '.wwwww.', 'wwwwwww', '.wwwww.', '..www..'].forEach((r, y) => [...r].forEach((q, x) => { if (q === 'w') p.px(x, y, x + y > 6 ? 0xd0c4dc : 0xffffff); })); });
  return key;
}

/** Вихрь лепестков: от Дора к герою, по дороге закручивается. */
export function dorPetals(scene: Phaser.Scene, a: { x: number; y: number }, b: { x: number; y: number }, depth: number): Promise<void> {
  Sound.explosion('steam', 1);
  return new Promise((ok) => {
    for (let i = 0; i < 46; i++) {
      const p = scene.add.image(a.x, a.y, petalTexture(scene)).setTint([0xffffff, 0xf0c8e4, 0xc9a2e8, 0xe8dcc0][i % 4]).setDepth(depth).setScale(1 + (i % 3) * 0.4), o = { t: 0 }, w = (i * 2.4) % 6.283, r = 16 + (i * 13) % 42;
      scene.tweens.add({ targets: o, t: 1, duration: 620 + (i * 37) % 260, delay: (i % 12) * 22, ease: 'Sine.easeIn', onComplete: () => p.destroy(),
        onUpdate: () => { const k = o.t, q = w + k * 9, s = r * Math.sin(Math.min(1, k * 1.15) * Math.PI) + 10 * k; p.setPosition(a.x + (b.x - a.x) * k + Math.cos(q) * s, a.y + (b.y - a.y) * k + Math.sin(q) * s * 0.7).setRotation(q); } });
    }
    scene.time.delayedCall(640, ok);
  });
}

/** Шепот лесу: рука поднята, губы шевелятся; по кроне проходит шорох, с нее сыплются листья. */
export function dorWhisper(scene: Phaser.Scene, dor: Phaser.GameObjects.Image): Promise<void> {
  Sound.dorWhisper();
  const h = dor.displayHeight, face = { x: dor.x, y: dor.y - h * 0.9 };
  const g = scene.add.image(face.x, face.y, 'glow').setBlendMode(ADD).setTint(0xffc040).setScale(0.5).setAlpha(0).setDepth(dor.depth);
  scene.tweens.add({ targets: g, alpha: 0.55, duration: 260, yoyo: true, hold: 260, onComplete: () => g.destroy() });
  for (let i = 0; i < 26; i++) {
    const x = dor.x - 90 + (i * 47) % 180, q = scene.add.image(x, 60 + (i * 29) % 70, petalTexture(scene)).setTint(LEAVES[i % 4]).setScale(1 + (i % 3) * 0.3).setDepth(dor.depth).setAlpha(0);
    scene.tweens.add({ targets: q, alpha: { from: 1, to: 0 }, x: x - 60 - (i * 13) % 80, y: q.y + 90 + (i * 11) % 50, angle: 320, duration: 900 + (i * 41) % 400, delay: 200 + (i * 23) % 300, onComplete: () => q.destroy() });
  }
  return new Promise((ok) => { scene.time.delayedCall(760, () => ok()); });
}

/** Король собирается из листьев: глаза гаснут, крона осыпается, листья кружат столбом, и из вихря встает он. Провел рукой - фонарь погас. */
export async function dorDescends(scene: Phaser.Scene, o: { eyes: Phaser.GameObjects.Image; put: () => void; lamp: { x: number; y: number }; out: () => void }): Promise<void> {
  const tw = (c: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> => new Promise((ok) => scene.tweens.add({ ...c, onComplete: () => ok() }));
  const wait = (ms: number): Promise<void> => new Promise((ok) => scene.time.delayedCall(ms, () => ok()));
  const { eyes } = o, x = eyes.x, top = eyes.y - eyes.height / 2, D = eyes.depth + 1;
  eyes.setTexture(dorKey('1s'));
  await wait(420);
  eyes.setTexture(dorKey('1c'));
  Sound.enemyIntent('curse');
  await wait(420);
  await tw({ targets: eyes, alpha: 0, duration: 360 });
  o.put();
  const feet = eyes.y, tall = eyes.displayHeight, wide = tall * 0.3, W0 = eyes.width, H0 = eyes.height, leaves: { im: Phaser.GameObjects.Image; a: number; h: number; t0: number; r: number }[] = [];
  eyes.setAlpha(0);
  Sound.dorLeaves();
  for (let i = 0; i < 150; i++) leaves.push({ im: scene.add.image(x, top, petalTexture(scene)).setTint(LEAVES[i % 4]).setScale(1 + (i % 4) * 0.25).setDepth(D).setAlpha(0), a: (i * 2.4) % 6.283, h: (i * 37 % 100) / 100, t0: (i % 50) * 14, r: wide * (0.5 + (i * 53 % 60) / 100) });
  const p = { t: 0 }, T = 2900;
  await tw({ targets: p, t: T, duration: T, ease: 'Linear', onUpdate: () => {
    // листья слетают с кроны, кружат столбом и к концу разлетаются; фигура проступает снизу вверх
    for (const q of leaves) {
      const t = p.t - q.t0; if (t < 0) continue;
      const fall = Math.min(1, t / 700), out = Math.max(0, (p.t - 2150) / 750), ang = q.a + t * 0.0075, r = q.r * (1.7 - fall * 0.7) * (1 + out * 2.6), y1 = feet - tall * q.h;
      q.im.setPosition(x + Math.cos(ang) * r, top + (y1 - top) * fall + Math.sin(ang) * r * 0.28 - out * 26).setRotation(ang * 1.7).setAlpha((1 - out) * Math.min(1, t / 160)).setDepth(Math.sin(ang) > 0 ? D : eyes.depth - 0.001);
    }
    const k = Phaser.Math.Clamp((p.t - 900) / 1250, 0, 1), cut = Math.round(H0 * (1 - k));
    eyes.setAlpha(k ? Math.min(1, k * 1.6) : 0).setCrop(0, cut, W0, H0 - cut);
  } });
  leaves.forEach((q) => q.im.destroy());
  eyes.setCrop().setAlpha(1);
  await wait(300);
  // рука: по воздуху к фонарю уходит холодная волна
  eyes.setTexture(dorKey('2h'));
  Sound.dorWhisper();
  await wait(420);
  const wave = scene.add.image(x - tall * 0.2, feet - tall * 0.78, 'glow').setBlendMode(ADD).setTint(0xb8d8ff).setScale(1.2, 0.5).setAlpha(0.9).setDepth(D + 60);
  await tw({ targets: wave, x: o.lamp.x, y: o.lamp.y, scaleX: 2.6, duration: 460, ease: 'Sine.easeIn' });
  wave.destroy();
  Sound.snuffOut();
  o.out();
  for (let i = 0; i < 7; i++) {
    const s = scene.add.image(o.lamp.x + (i % 3) * 4 - 4, o.lamp.y - 4, 'glow').setTint(0x9a94a8).setScale(0.35).setAlpha(0.7).setDepth(D + 60);
    scene.tweens.add({ targets: s, y: s.y - 60 - i * 6, x: s.x + Math.sin(i * 2) * 14, scale: 1.1, alpha: 0, delay: i * 130, duration: 1100, onComplete: () => s.destroy() });
  }
  const t = txt(scene, o.lamp.x, o.lamp.y - 60, STR.foe.lampOut, FS.title, '#c8d4f0').setStroke('#0a0a18', 4).setDepth(D + 61).setAlpha(0);
  scene.tweens.add({ targets: t, alpha: 1, y: t.y - 12, duration: 300, hold: 1000, yoyo: true, onComplete: () => t.destroy() });
  await wait(800);
  eyes.setTexture(dorKey('2'));
  await wait(300);
}

/**
 * Дор убил героя: постер «Фонарь погас!», очки испаряются, фонарь вытаскивает героя и отбрасывает назад.
 * points - сколько очков сгорело; 0 - фонарь не был заряжен, строки про очки нет. lit - фонарь еще горел: гаснет на постере, иначе он темный сразу.
 */
export async function lampDies(scene: Phaser.Scene, points: number, lit = false): Promise<void> {
  const s = stage(scene), D = 1410, X = W / 2, v = vp();
  Sound.stopMusic();
  Sound.defeat();
  await s.tw({ targets: s.dark, fillAlpha: 1, duration: 380 });
  // холодные лучи от фонаря по всему постеру
  const g = s.add(scene.add.graphics()).setDepth(D).setAlpha(0).setPosition(X, 178);
  for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283, b = a + 0.17; g.fillStyle(0x3a4c8c, i % 2 ? 0.34 : 0.2).fillTriangle(0, 0, Math.cos(a) * 520, Math.sin(a) * 520, Math.cos(b) * 520, Math.sin(b) * 520); }
  scene.tweens.add({ targets: g, angle: 24, duration: 9000 });
  const glow = s.add(scene.add.image(X, 186, 'glow').setBlendMode(ADD).setTint(0xffb050).setScale(5).setAlpha(0)).setDepth(D + 1);
  const lamp = s.add(scene.add.image(X, 190, posterTex(scene, lit ? 'floor-lamp-1' : 'floor-lamp-0', () => floorLamp(lit))).setScale(4).setAlpha(0)).setDepth(D + 2), at = liftLantern(GRAB);
  lamp.setOrigin((lamp.width / 2 + at.x * HERO_F) / lamp.width, (lamp.height + at.y * HERO_F) / lamp.height); // холст как у героя: вращаем и ставим по самому фонарю
  void s.tw({ targets: lit ? [lamp, glow] : lamp, alpha: 1, duration: 320 });
  void s.tw({ targets: g, alpha: 1, duration: 900 });
  // огонек бьется и гаснет
  if (lit) for (const a of [0.45, 0.9, 0.3, 0.7, 0.16, 0.4]) await s.tw({ targets: glow, alpha: a, scale: 3 + a * 3, duration: 130 });
  if (lit) { await s.tw({ targets: glow, alpha: 1, scale: 8, duration: 170, ease: 'Cubic.easeIn' }); Sound.snuffOut(); } else await s.wait(500);
  glow.setAlpha(0);
  lamp.setTexture(posterTex(scene, 'floor-lamp-0', () => floorLamp(false))).setTint(0x8a94c0);
  // фонарь отбрасывает героя назад: он улетает влево, прочь от дерева
  const hero = s.add(scene.add.image(X - 40, 330, posterTex(scene, 'hero-fall-0-1', () => heroFall(1, false))).setOrigin(0.5).setScale(3 / HERO_F).setDepth(D + 3));
  void s.tw({ targets: hero, x: v.left - 90, y: 250, angle: -210, duration: 1500, ease: 'Sine.easeIn' });
  Sound.heroFall(5);
  const title = s.add(txt(scene, X, 70, STR.foe.lampOut, FS.big, '#dfe8ff')).setStroke('#070a1c', 6).setDepth(D + 5).setScale(4).setAlpha(0);
  await s.tw({ targets: title, scale: 1.75, alpha: 1, duration: 240, ease: 'Cubic.easeIn' });
  Sound.kingStep(5, false);
  await s.wait(420);
  if (points > 0) {
    // очки: буквы стоят миг, потом каждая уходит паром
    const line = fmt(STR.foe.lampSpill, { n: points }), probe = txt(scene, 0, 0, line, FS.big, '#ffd070').setScale(1.6), full = probe.displayWidth, letters: Phaser.GameObjects.Text[] = [];
    let x = X - full / 2;
    for (const ch of line) { const w = ch === ' ' ? 16 : probe.setText(ch).displayWidth * 0.94; if (ch !== ' ') letters.push(s.add(txt(scene, x + w / 2, 300, ch, FS.big, '#ffd070')).setStroke('#1a0c04', 5).setScale(1.6).setDepth(D + 6).setAlpha(0)); x += w; }
    probe.destroy();
    await s.tw({ targets: letters, alpha: 1, duration: 220 });
    await s.wait(620);
    letters.forEach((t, i) => {
      for (let k = 0; k < 6; k++) {
        const m = s.add(scene.add.image(t.x + (k % 3) * 6 - 6, 300 + (k % 2) * 8, 'glow').setTint(k % 2 ? 0xffd9a0 : 0xb8c4e0).setScale(0.3).setAlpha(0).setDepth(D + 7));
        scene.tweens.add({ targets: m, alpha: { from: 0.7, to: 0 }, y: 210 - k * 9, x: m.x + Math.sin(i + k) * 22, scale: 1.3, delay: i * 110 + k * 70, duration: 1150, ease: 'Sine.easeOut' });
      }
      scene.tweens.add({ targets: t, alpha: 0, y: 262, scaleY: 2.3, delay: i * 110 + 130, duration: 760, ease: 'Sine.easeIn' });
    });
    await s.wait(1500 + letters.length * 110);
  } else await s.wait(1500);
  void s.tw({ targets: [title, lamp, g], alpha: 0, duration: 500 });
  await s.wait(520);
  await s.end(0);
}

/** Голос Дора из крон: свет меркнет, слова идут по небу. Экран не темнеет: Асгал светлый. Касание отпускает раньше. */
export async function dorVoice(scene: Phaser.Scene, line: string): Promise<void> {
  const D = 1400, veil = fullRect(scene, 0x123a5c, 0).setDepth(D).setInteractive();
  const word = (a: number): Phaser.GameObjects.Text => txt(scene, W / 2, 170, line, FS.big, '#f4fffa').setStroke('#0c3446', a).setWordWrapWidth(560).setDepth(D + 2).setAlpha(0);
  const echo = [word(0), word(0)], main = word(5).setDepth(D + 3);
  const tw = (c: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> => new Promise((ok) => scene.tweens.add({ ...c, onComplete: () => ok() }));
  Sound.dorCall();
  for (let i = 0; i < 18; i++) {
    const p = scene.add.image(((i * 97) % 760) - 60, -10 - (i * 23) % 60, petalTexture(scene)).setTint(LEAVES[i % 4]).setScale(1.3).setDepth(D + 1);
    scene.tweens.add({ targets: p, x: p.x + 60 - (i * 31) % 120, y: 420, angle: 360, duration: 3600 + (i * 131) % 1600, delay: (i * 90) % 900, onComplete: () => p.destroy() });
  }
  await tw({ targets: veil, fillAlpha: 0.5, duration: 700 });
  echo.forEach((e, i) => scene.tweens.add({ targets: e, alpha: { from: 0.2 - i * 0.08, to: 0 }, scale: 1.16 + i * 0.14, y: 164 - i * 8, delay: 700 + i * 380, duration: 2300, ease: 'Sine.easeOut' }));
  void tw({ targets: main, alpha: 1, duration: 900 });
  const tap = new Promise<void>((ok) => scene.time.delayedCall(900, () => veil.once('pointerup', () => ok())));
  await Promise.race([new Promise<void>((ok) => scene.time.delayedCall(3300, () => ok())), tap]);
  scene.tweens.killTweensOf(echo);
  await tw({ targets: [main, ...echo], alpha: 0, duration: 500 });
  await tw({ targets: veil, fillAlpha: 0, duration: 350 });
  [veil, main, ...echo].forEach((o) => o.destroy());
}

/** Проход в стене корней: что за ней, до победы не видно. open() - корни расходятся к краям, из прохода льется свет. */
export function rootGate(scene: Phaser.Scene, wall: Phaser.GameObjects.Image, x: number, ground: number, depth: number): { open: () => Promise<void> } {
  const w = 104, h = 150, key = 'dor-gate';
  // свет в проеме: арка с рваным верхом, к земле дорожка
  if (!scene.textures.exists(key)) canvasTexture(scene, key, w, h, (p) => {
    const tone = [0xf0c088, 0xffdca4, 0xffeec8, 0xfffaf0];
    for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) {
      const u = (q - w / 2) / (w / 2), top = 14 + u * u * 44 + noise(q * 0.12, 3) * 10; if (y < top || Math.abs(u) > 0.93 + noise(y * 0.1, u > 0 ? 4 : 8) * 0.07) continue;
      const v = 1 - Math.abs(u) * 0.8 - Math.abs(y / h - 0.6) * 0.5; p.px(q, y, tone[Math.max(0, Math.min(3, Math.floor(v * 4 + Pix.bayer(q, y) - 0.4)))]);
    }
  });
  const light = scene.add.image(x, ground, key).setOrigin(0.5, 1).setDepth(depth).setVisible(false);
  const src = wall.texture.getSourceImage() as HTMLCanvasElement, half = (s: number): Phaser.GameObjects.Image => {
    // створка - кусок самой стены: пока закрыто, шва не видно
    const k = `dor-leaf-${s}`; if (scene.textures.exists(k)) scene.textures.remove(k);
    const t = scene.textures.createCanvas(k, w / 2, h)!; t.getContext().drawImage(src, Math.round((s < 0 ? x - w / 2 : x) - wall.x), Math.round(ground - h - wall.y), w / 2, h, 0, 0, w / 2, h); t.refresh();
    return scene.add.image(x + s * w / 2, ground, k).setOrigin(s < 0 ? 0 : 1, 1).setDepth(depth + 0.1).setVisible(false);
  };
  const parts = [half(-1), half(1)];
  return { open: async () => {
    const tw = (c: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> => new Promise((ok) => scene.tweens.add({ ...c, onComplete: () => ok() }));
    [light, ...parts].forEach((o) => o.setVisible(true));
    Sound.kingStep(5, false);
    // дрогнули, потом разошлись
    for (let i = 0; i < 4; i++) await tw({ targets: parts, scaleX: i % 2 ? 1 : 0.95, duration: 90 });
    Sound.dorLeaves();
    const g = scene.add.image(x, ground - h * 0.45, 'glow').setBlendMode(ADD).setTint(0xffe6b0).setScale(1, 2).setAlpha(0).setDepth(depth + 0.2);
    void tw({ targets: g, alpha: 0.4, scaleX: 5, scaleY: 5, duration: 1900 });
    await tw({ targets: parts, scaleX: 0.14, duration: 1700, ease: 'Cubic.easeInOut' });
  } };
}
