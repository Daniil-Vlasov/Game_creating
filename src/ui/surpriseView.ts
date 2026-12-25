import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { curioById, curioText } from '../core/curios';
import { RARITIES, STR } from '../core/data';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { noteSeen, profile, rememberMeeting, saveRun } from '../core/save';
import { greeting, resolveSurprise, type SurpriseResult, type surpriseNow } from '../core/surprise';
import { guestRaster } from '../visual/surpriseArt';
import { screenFlash } from './eventFx';
import { menuButton } from './menuButton';
import { openPackOverlay } from './packOverlay';
import { placeFrame } from './placeView';
import { GLOW, bold, scorched } from './scorched';
import { spellView } from './views';
import { fullRect } from './viewport';
import { FS, W, txt } from './widgets';

type Now = NonNullable<ReturnType<typeof surpriseNow>>;
const S = STR.surprise;
/** Ниже верхней полосы (900): HP и золото видно, пока гость на экране. */
const DEPTH = 700;
const FX = 152, PW = 604, PH = 318, CY = 218;

export function guestTexture(scene: Phaser.Scene, id: string): string {
  const key = `guest-${id}`;
  if (!scene.textures.exists(key)) {
    const r = guestRaster(id), tex = scene.textures.createCanvas(key, r.w, r.h)!;
    r.drawTo(tex.getContext());
    tex.refresh();
  }
  return key;
}

/** Окно неожиданного события: слева человек крупно, справа что он творит и ответы; потом исход и «Дальше». */
export function openSurprise(scene: Phaser.Scene, now: Now, onChange: () => void, onDone: () => void): void {
  const { def, grab } = now;
  const layer = scene.add.container(0, 0).setDepth(DEPTH);
  const top = CY - PH / 2, X = 270, R = W / 2 + PW / 2 - 28, TW = R - X;
  layer.add(fullRect(scene, 0x05030a, 0.6).setInteractive());
  layer.add(scorched(scene, W / 2, CY, PW, PH));
  const pic = placeFrame(scene, FX, CY, 194, PH - 62, guestTexture(scene, def.id), { seed: game.node * 3 + 1, moonX: ['wake', 'collector'].includes(def.id) ? 0.88 : 0.12 });
  layer.add(pic);
  const title = bold(txt(scene, X, top + 34, def.title, FS.title, GLOW.gold, [0, 0.5]), GLOW.gold);
  layer.add(title);
  const body = scene.add.container(0, 0);
  layer.add(body);
  const para = (s: string, y: number, color: string): number => {
    const t = txt(scene, X, y, s, FS.body, color, [0, 0]).setWordWrapWidth(TW).setAlign('left').setLineSpacing(3);
    body.add(t);
    return y + Math.ceil(t.height);
  };
  const button = (y: number, label: string, fn: () => void, hot = false): Phaser.GameObjects.Container => {
    const b = menuButton(scene, X + TW / 2, y, TW, 32, label, fn, { hot });
    body.add(b);
    return b;
  };
  const bottom = top + PH - 42;

  const item = game.spells[grab]?.name ?? '';
  para(fmt(greeting(def, profile.met), { item }), top + 54, GLOW.main);
  const n = def.options.length;
  let done = false;
  def.options.forEach((o, i) => {
    const can = !o.cost || game.gold >= o.cost;
    const D = STR.minigames.dice, bill = (o.outcomes ?? []).flatMap((x) => (x.gold ?? []).filter((g) => g < 0).map((g) => -g));
    const label = o.cost ? fmt(D.optionCost, { label: o.label, c: o.cost }) : o.tell ? fmt(o.tell === 'pay' ? D.optionPay : D.optionFine, { label: o.label, lo: Math.min(...bill), hi: Math.max(...bill) }) : o.label;
    const b = button(bottom - (n - 1 - i) * 38, label, () => { if (!done && can) { done = true; rememberMeeting(def.id, i); finish(resolveSurprise(game, now, i)); } });
    if (!can) b.setAlpha(0.45);
  });

  const finish = (r: SurpriseResult): void => {
    const hurt = r.log.some((l) => /^-/.test(l)) || !!r.lost || !!r.worse;
    if (r.gained) { noteSeen([r.gained.id]); Sound.packRarity(r.gained.rarity); } else if (hurt) { Sound.hurt(); screenFlash(scene, 0xb02020, 0.26); } else Sound.coin();
    onChange();
    saveRun('Walk');
    body.removeAll(true);
    let y = para(r.text, top + 54, GLOW.main) + 12;
    if (r.lost) y = para(fmt(S.lost, { name: r.lost.name }), y, GLOW.red) + 4;
    for (const l of r.log) if (!r.gained || !l.includes(r.gained.name)) y = para(l.replace(/^-/, '−'), y, l === S.full || l === S.empty ? GLOW.dim : /^-/.test(l) || (r.worse && l.includes('→')) ? GLOW.red : GLOW.green) + 4;
    if (r.curio) y = para(curioText(curioById(r.curio)), y, GLOW.dim) + 4;
    if (r.gained) {
      const v = spellView(scene, X + 22, y + 26, r.gained);
      body.add(v);
      const c = RARITIES[r.gained.rarity].color;
      body.add(txt(scene, X + 52, y + 14, r.gained.name, FS.body, c, [0, 0.5]).setStroke('#120a0e', 3));
      body.add(txt(scene, X + 52, y + 24, r.gained.full, FS.body, GLOW.main, [0, 0]).setWordWrapWidth(TW - 52).setAlign('left'));
      v.setScale(0);
      scene.tweens.add({ targets: v, scale: 1, duration: 260, ease: 'Back.easeOut' });
    }
    scene.tweens.add({ targets: pic, angle: { from: hurt ? -2.5 : 2, to: 0 }, duration: 420, ease: 'Elastic.easeOut' });
    const wait = game.offer?.found ? game.offer : null;
    button(bottom, wait ? STR.economy.foundPick : S.next, () => { layer.destroy(); if (wait) openPackOverlay(scene, wait, () => { game.offer = null; saveRun('Walk'); onChange(); onDone(); }); else onDone(); }, true);
  };

  layer.setScrollFactor(0, 0, true);
  // детям, добавленным позже, тоже не ехать за камерой
  const keep = body.add.bind(body);
  body.add = ((c: Phaser.GameObjects.GameObject | Phaser.GameObjects.GameObject[]) => {
    for (const o of Array.isArray(c) ? c : [c]) fix(o);
    return keep(c);
  }) as typeof body.add;
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 160 });
}

function fix(o: Phaser.GameObjects.GameObject): void {
  (o as unknown as { setScrollFactor?: (v: number) => void }).setScrollFactor?.(0);
  if (o instanceof Phaser.GameObjects.Container) o.each(fix);
}
