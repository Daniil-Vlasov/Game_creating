import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { ELEMENTS, MASTERY, REACTIONS, STR, stepArgs } from '../core/data';
import { DOSSIER } from '../core/dossier';
import { masteryLevel } from '../core/economy';
import { clock, fmt } from '../core/format';
import { game } from '../core/GameState';
import { dossierNews, openRecords, profile, saveProfile } from '../core/save';
import { posterHero } from '../visual/posterArt';
import { Raster } from '../visual/spriteKit';
import { ELEMENT_COLOR } from '../visual/textures';
import { fixToScreen } from './itemWindow';
import { menuButton } from './menuButton';
import { GLOW, bold, scorchHead, scorched } from './scorched';
import { edgeLeft, fullRect, vp } from './viewport';
import { FS, H, W, txt } from './widgets';

const D = STR.dossier;
const DEPTH = 985;

function raster(scene: Phaser.Scene, key: string, make: () => Raster): string {
  if (!scene.textures.exists(key)) {
    const r = make(), tex = scene.textures.createCanvas(key, r.w, r.h)!;
    r.drawTo(tex.getContext());
    tex.refresh();
  }
  return key;
}

/** Лицо Странника для верхней полосы: капюшон, глаза, синий шарф. 11x11. */
const faceIcon = (scene: Phaser.Scene): string => raster(scene, 'icon-face', () => {
  const rows = ['...tttt...', '..tTTTTt..', '.tThhhhTt.', '.tTdhhdTt.', '.TdsssddT.', '.TdesesdT.', '.TdssssdT.', '.tTdssdTt.', '.bBBBBBBb.', 'bBbbbbBBbb'];
  const pal: Record<string, number> = { t: 0x2c5464, T: 0x5a98a4, h: 0x4a3038, d: 0x140e18, s: 0xd8a884, e: 0xffb030, b: 0x2c3e9c, B: 0x5a70d8 };
  const r = new Raster(10, 10);
  rows.forEach((row, y) => [...row].forEach((c, x) => { if (pal[c] !== undefined) r.set(x, y, pal[c]); }));
  return r.outlined(0x0a0610);
});

/** Фото: портрет с постера крупно, на ночном фоне. */
const PHOTO = { w: 86, h: 88, x: 30, y: 8 } as const;
const photo = (scene: Phaser.Scene): string => raster(scene, 'hero-photo', () => {
  const src = posterHero(true), r = new Raster(PHOTO.w, PHOTO.h);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
    const c = src.get(x + PHOTO.x, y + PHOTO.y), glow = Math.hypot(x - r.w, y - r.h * 0.6) + ((x + y) % 2) * 4;
    r.set(x, y, c >= 0 ? c : glow < 30 ? 0x6a4a34 : glow < 52 ? 0x43344a : 0x262338);
  }
  return r;
});

/** Кнопка-лицо в верхней полосе, левее HP: открывает досье; точка - есть непрочитанная запись. Тут же строка о новой записи. */
export function faceButton(scene: Phaser.Scene): { icon: Phaser.GameObjects.Image; hit: Phaser.GameObjects.Rectangle; dot: Phaser.GameObjects.Arc } {
  const icon = scene.add.image(13, 12, faceIcon(scene)).setScale(1.9);
  const dot = scene.add.circle(21, 5, 3, 0xff4a34).setStrokeStyle(1, 0x2a0608);
  const hit = scene.add.rectangle(13, 12, 28, 34, 0x000000, 0.001).setScrollFactor(0).setInteractive({ useHandCursor: true });
  const fresh = openRecords(game);
  dot.setVisible(dossierNews());
  let down = false;
  hit.on('pointerdown', () => { down = true; });
  hit.on('pointerout', () => { down = false; });
  hit.on('pointerup', () => {
    if (!down) return;
    down = false;
    Sound.click();
    openDossier(scene, () => dot.setVisible(dossierNews()));
  });
  if (fresh) {
    // плашка с фоном: рядом с кнопкой «?» в бою, поверх подписей в других сценах
    // у ворот вверху слова, плашка уходит под них
    const y = scene.scene.key === 'Gates' ? 78 : 36, x = scene.scene.key === 'Battle' ? edgeLeft(58) : Math.max(vp().left + 16, edgeLeft(4)), tx = txt(scene, 8, 0, D.news, FS.body, GLOW.gold, [0, 0.5]);
    const t = scene.add.container(x, y + 2, [scene.add.rectangle(0, 0, tx.width + 16, 20, 0x1a0c10, 0.94).setStrokeStyle(1, 0xc89a50).setOrigin(0, 0.5), tx]).setScrollFactor(0).setDepth(905).setAlpha(0);
    scene.tweens.add({ targets: t, alpha: 1, y, duration: 300, delay: 700, hold: 3200, yoyo: true, onComplete: () => t.destroy() });
  }
  return { icon, hit, dot };
}

/** Досье: слева фото и записи о герое, справа сводка забега и мастерство всех реакций. */
export function openDossier(scene: Phaser.Scene, onSeen?: () => void): void {
  openRecords(game);
  const open = profile.dossier.open;
  let at = Math.max(0, DOSSIER.findIndex((r) => r.id === open[Math.min(profile.dossier.seen, open.length - 1)]));
  profile.dossier.seen = open.length;
  saveProfile();
  onSeen?.();

  const layer = scene.add.container(0, 0).setDepth(DEPTH);
  const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { layer.add(o); return o; };
  const PW = 628, PH = 384, top = H / 2 - PH / 2, L = 38, R = 602, MID = 340;
  const close = (): void => { timer.remove(); layer.destroy(); };
  const dim = add(fullRect(scene, 0x000000, 0.72).setInteractive());
  let armed = false;
  dim.on('pointerdown', () => { armed = true; });
  dim.on('pointerup', () => { if (armed) close(); });
  add(scorched(scene, W / 2, H / 2, PW, PH).setInteractive());
  add(bold(txt(scene, W / 2, top + 28, D.title, FS.title, GLOW.gold), GLOW.gold));

  // фото на булавке, чуть косо
  const px = L + 66, py = top + 114, ph = scene.add.container(px, py, [
    scene.add.rectangle(3, 4, 138, 146, 0x000000, 0.45), scene.add.rectangle(0, 0, 138, 146, 0xd8c8a4), scene.add.rectangle(0, 0, 138, 146).setStrokeStyle(1, 0x6a5238),
    scene.add.image(0, -2, photo(scene)).setScale(1.48, 1.52), scene.add.circle(0, -71, 4, 0xa81c22).setStrokeStyle(1, 0x3a0608), scene.add.circle(-1, -72, 1.4, 0xffb0a0),
  ]).setAngle(-2);
  add(ph);
  const ix = L + 148;
  add(bold(txt(scene, ix, top + 58, STR.foe.hero, FS.big, GLOW.main, [0, 0.5]), GLOW.main));
  add(txt(scene, ix, top + 80, fmt(D.count, { n: open.length, t: DOSSIER.length }), FS.body, GLOW.dim, [0, 0.5]));

  // восемь записей: касание открывает
  const body = scene.add.container(0, 0);
  const marks: Phaser.GameObjects.Rectangle[] = [];
  const show = (i: number): void => {
    at = i;
    body.removeAll(true);
    marks.forEach((m, k) => m.setStrokeStyle(k === i ? 2 : 1, k === i ? 0xffd060 : 0x8a6a3a));
    const rec = DOSSIER[i], known = open.includes(rec.id), y = top + 200;
    body.add(bold(txt(scene, L, y, known ? rec.title : D.closed, FS.title, known ? GLOW.gold : GLOW.dim, [0, 0]), known ? GLOW.gold : GLOW.dim));
    body.add(txt(scene, L, y + 26, known ? rec.text : rec.hint, FS.body, known ? GLOW.main : GLOW.dim, [0, 0]).setWordWrapWidth(MID - 32 - L).setAlign('left').setLineSpacing(2));
  };
  DOSSIER.forEach((rec, i) => {
    const known = open.includes(rec.id), x = ix + 15 + (i % 4) * 35, y = top + 112 + Math.floor(i / 4) * 35;
    const m = scene.add.rectangle(x, y, 30, 30, known ? 0x5a3418 : 0x1c1214).setInteractive({ useHandCursor: true });
    m.on('pointerup', () => { Sound.click(); show(i); });
    marks.push(add(m));
    add(txt(scene, x, y, known ? String(i + 1) : '?', FS.title, known ? GLOW.gold : '#7a6450'));
  });
  add(body);
  show(at);

  // справа: сводка и мастерство
  const X = MID, w = R - MID;
  let y = scorchHead(scene, add, X, top + 46, w, D.summary) + 2;
  const row = (label: string, value: string): Phaser.GameObjects.Text => {
    add(txt(scene, X, y, label, FS.body, GLOW.main, [0, 0]));
    const v = add(bold(txt(scene, R, y, value, FS.body, GLOW.gold, [1, 0]), GLOW.gold));
    y += 18;
    return v;
  };
  const kills = Object.values(game.tally.kills).reduce((a, b) => a + b, 0);
  const time = row(D.time, clock(game.tally.ms));
  const timer = scene.time.addEvent({ delay: 500, loop: true, callback: () => time.setText(clock(game.tally.ms)) });
  layer.once(Phaser.GameObjects.Events.DESTROY, () => timer.remove());
  row(D.gold, String(game.tally.gold));
  row(D.step, fmt(STR.diary.farVal, stepArgs(game.node + 1)));
  row(D.kills, String(kills));
  y = scorchHead(scene, add, X, y + 6, w, D.mastery) + 4;
  for (const tr of MASTERY.tracks) {
    const r = REACTIONS.find((v) => v.id === tr.id)!, lvl = masteryLevel(game.mastery, tr.id), hot = lvl > 1;
    const els = r.kind === 'pair' ? r.pair! : r.kind === 'all' ? ELEMENTS.map((e) => e.id) : [];
    if (els.length === 2) els.forEach((e, k) => add(scene.add.image(X + 7 + k * 15, y + 8, `icon-${ELEMENTS.find((v) => v.id === e)!.icon}`).setScale(1.4)));
    else if (els.length) els.forEach((e, k) => add(scene.add.rectangle(X + 9 + (k % 2) * 8, y + 5 + Math.floor(k / 2) * 8, 6, 6, ELEMENT_COLOR[e])));
    else add(scene.add.image(X + 14, y + 8, 'icon-spark').setScale(1.4));
    add(txt(scene, X + 34, y, r.name, FS.body, hot ? GLOW.main : GLOW.dim, [0, 0]));
    for (let k = 0; k < MASTERY.maxLevel; k++) add(scene.add.rectangle(R - 100 + k * 11, y + 9, 8, 8, k < lvl ? 0xf0a838 : 0x3a2a24).setStrokeStyle(1, k < lvl ? 0xffe0a0 : 0x6a5238));
    add(txt(scene, R, y, fmt(D.level, { n: lvl }), FS.body, hot ? GLOW.gold : GLOW.dim, [1, 0]));
    y += 18;
  }
  y += 4;
  add(txt(scene, X, y, D.affinity, FS.body, GLOW.main, [0, 0]));
  MASTERY.affinity.tracks.forEach((t, k) => {
    const x = R - 118 + k * 34;
    add(scene.add.image(x, y + 9, `icon-${ELEMENTS.find((v) => v.id === t.element)!.icon}`).setScale(1.4));
    add(txt(scene, x + 11, y, String(masteryLevel(game.mastery, t.id)), FS.body, GLOW.gold, [0, 0]));
  });
  add(menuButton(scene, L + 75, top + PH - 38, 150, 30, STR.itemClose, close));
  fixToScreen(layer);
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 150 });
}
