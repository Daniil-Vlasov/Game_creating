import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { STR } from '../core/data';
import { DWARVES, noteHint, pieces } from '../core/story';
import type { EnemyDef } from '../core/types';
import { posterMob } from '../visual/posterArt';
import { menuButton } from './menuButton';
import { GLOW } from './scorched';
import { VIEW_MAX, fullRect, pinCorner, vp } from './viewport';
import { posterTex } from './vsPoster';
import { FS, W, txt } from './widgets';

/** Алое: light - на темном, ink - на бумаге дневника. */
export const SCARLET = { light: '#ea5c48', ink: '#c81408' } as const;
export type Voice = Parameters<typeof Sound.mutter>[0];
export const voiceOf = (id: string): Voice => (id === 'lich' ? 'lich' : id === 'dor' ? 'dor' : id === 'snuffer' ? 'king' : DWARVES.includes(id) ? 'dwarf' : 'man');

interface Chunk { t: Phaser.GameObjects.Text; full: string; hint?: string }
export interface SayText { parts: Phaser.GameObjects.Text[]; bottom: number; length: number; reveal: (n: number) => void }

/**
 * Реплика с алыми словами: перенос по словам, каждый кусок - свой текст. Алое тлеет.
 * reveal(n) - показать первые n букв (печать); без вызова виден весь текст. center - строки по центру x.
 */
export function sayText(scene: Phaser.Scene, x: number, y: number, width: number, line: string,
  o: { color?: string; scarlet?: string; size?: number; center?: boolean; stroke?: number; leading?: number } = {}): SayText {
  const size = o.size ?? FS.body, color = o.color ?? GLOW.main, red = o.scarlet ?? SCARLET.light;
  const probe = txt(scene, 0, 0, '', size, color).setVisible(false);
  const bar = probe.setText('||').width, w = (s: string): number => probe.setText(`|${s}|`).width - bar; // края строки текст обрезает
  // строки из кусков; слово не рвется, даже если его часть алая
  type Bit = { text: string; hint?: string };
  const words: Bit[][] = [[]];
  for (const p of pieces(line)) p.text.split(/( )/).forEach((s) => { if (s === ' ') words.push([{ text: ' ', hint: p.hint }], []); else if (s) words[words.length - 1].push({ text: s, hint: p.hint }); });
  const layout = (max: number): Bit[][] => {
    const rows: Bit[][] = [[]];
    let used = 0;
    for (const word of words) {
      const len = word.reduce((a, b) => a + w(b.text), 0), space = word.length === 1 && word[0].text === ' ';
      if (!space && used + len > max && used > 0) { rows.push([]); used = 0; }
      if (space && used === 0) continue;
      const row = rows[rows.length - 1];
      for (const b of word) { const last = row[row.length - 1]; if (last && last.hint === b.hint) last.text += b.text; else row.push({ ...b }); }
      used += len;
    }
    return rows;
  };
  let rows = layout(width);
  // по центру строки ровняются: последнее слово не висит одно
  if (o.center) for (let m = width - 20; rows.length > 1 && m > width * 0.5; m -= 20) { const t = layout(m); if (t.length > rows.length) break; rows = t; }
  const chunks: Chunk[] = [], step = o.leading ?? (size >= FS.title ? 24 : 16);
  for (const row of rows) {
    const total = row.reduce((a, b) => a + w(b.text), 0);
    let cx = o.center ? x - total / 2 : x;
    for (const b of row) {
      const lead = b.text.length - b.text.trimStart().length;
      if (lead) { cx += w(b.text.slice(0, lead)); b.text = b.text.slice(lead); }
      const t = txt(scene, cx, y, b.text, size, b.hint ? red : color, [0, 0]);
      if (o.stroke) t.setStroke('#0a0406', o.stroke);
      if (b.hint) {
        if (!o.color) t.setShadow(0, 0, '#ff1a08', 4, true, true);
        scene.tweens.add({ targets: t, alpha: { from: 1, to: o.color ? 0.78 : 0.62 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
      chunks.push({ t, full: b.text, hint: b.hint });
      cx += w(b.text);
    }
    y += step;
  }
  probe.destroy();
  const shown = new Set<string>();
  return {
    parts: chunks.map((c) => c.t), bottom: y, length: chunks.reduce((a, c) => a + c.full.length, 0),
    reveal: (n) => {
      for (const c of chunks) {
        const k = Math.max(0, Math.min(c.full.length, n));
        if (c.t.text.length !== k || k === 0) c.t.setText(c.full.slice(0, k));
        c.t.setVisible(k > 0);
        n -= c.full.length;
        if (c.hint && k === c.full.length && !shown.has(c.hint)) { shown.add(c.hint); if (noteHint(c.hint)) Sound.scarlet(); }
      }
    },
  };
}

const CPS = 34; // букв в секунду
/** Печать реплики. Возвращает finish - дописать сразу, и обещание конца печати. */
export function typeOut(scene: Phaser.Scene, s: SayText, voice: Voice | null, cps = CPS): { finish: () => void; done: Promise<void> } {
  let n = 0, over = false, end!: () => void;
  const done = new Promise<void>((ok) => { end = ok; });
  s.reveal(0);
  const stop = (): void => { if (over) return; over = true; ev.remove(); if (s.parts[0]?.active) s.reveal(s.length); end(); };
  const ev = scene.time.addEvent({ delay: 1000 / cps, loop: true, callback: () => { if (!s.parts[0]?.active) { over = true; ev.remove(); end(); return; } n++; s.reveal(n); if (voice && n % 2) Sound.mutter(voice); if (n >= s.length) stop(); } });
  return { finish: stop, done };
}

const D = 1490;
/**
 * Разговор с боссом перед постером (v0.13.19): экран темнеет, босс крупно, слова внизу печатаются.
 * Касание дописывает фразу, следующее - листает; «Пропустить» закрывает все. Возвращает, дошел ли до последней фразы.
 */
export function bossTalk(scene: Phaser.Scene, foe: EnemyDef, lines: readonly string[]): Promise<boolean> {
  const L = VIEW_MAX.left, FW = VIEW_MAX.right - L, B = VIEW_MAX.bottom, root = scene.add.container(0, 0).setDepth(D);
  const dim = fullRect(scene, 0x050208, 1).setInteractive();
  const aura = scene.add.image(W / 2, 150, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(foe.id === 'lich' ? 0x3aa060 : foe.id === 'dor' ? 0x3a8ab0 : 0xb06a24).setScale(15, 9).setAlpha(0.8);
  const face = scene.add.image(W / 2, 6, posterTex(scene, `poster-${foe.sprite}`, () => posterMob(foe.sprite))).setOrigin(0.5, 0).setScale(2);
  // низ картинки уходит во тьму, на ней слова
  const fade = scene.add.graphics();
  for (let i = 0; i < 26; i++) fade.fillStyle(0x050208, Math.min(1, (i + 1) / 20)).fillRect(L, 212 + i * 3, FW, 3);
  fade.fillStyle(0x050208, 1).fillRect(L, 290, FW, B - 290);
  const name = txt(scene, W / 2, 288, foe.name, FS.body, GLOW.gold);
  const rule = scene.add.rectangle(W / 2, 299, 200, 1, 0x9a7430, 0.8);
  const more = txt(scene, W / 2, 386, STR.story.next, FS.body, GLOW.dim).setAlpha(0);
  root.add([dim, aura, face, fade, name, rule, more]);
  // угли у ног
  for (let i = 0; i < 14; i++) {
    const e = scene.add.rectangle(L + ((i * 131) % 100) / 100 * FW, 300, 2 + (i % 2), 2 + (i % 2), foe.id === 'lich' ? 0x8affb0 : foe.id === 'dor' ? 0xb8f0ff : 0xffa040).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0);
    root.add(e);
    scene.tweens.add({ targets: e, y: 40 + (i * 47) % 120, x: e.x + 30 - (i * 23) % 60, alpha: { from: 0.8, to: 0 }, duration: 3200 + (i * 211) % 2400, delay: (i * 317) % 2600, repeat: -1 });
  }
  root.setAlpha(0);
  scene.tweens.add({ targets: root, alpha: 1, duration: 420 });
  scene.tweens.add({ targets: face, scale: 2.16, duration: 16000, ease: 'Sine.easeOut' });
  scene.tweens.add({ targets: aura, alpha: 0.5, duration: 1700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  return new Promise((ok) => {
    let k = -1, cur: SayText | null = null, typing: ReturnType<typeof typeOut> | null = null, over = false;
    const close = (): void => {
      if (over) return;
      over = true;
      typing?.finish();
      const kids = [...root.list];
      scene.tweens.add({ targets: root, alpha: 0, duration: 260, onComplete: () => { scene.tweens.killTweensOf(kids); root.destroy(); ok(k >= lines.length - 1); } });
    };
    const next = (): void => {
      if (over) return;
      cur?.parts.forEach((t) => { scene.tweens.killTweensOf(t); t.destroy(); });
      scene.tweens.killTweensOf(more);
      more.setAlpha(0);
      if (++k >= lines.length) return close();
      cur = sayText(scene, W / 2, 310, 560, lines[k], { size: FS.title, center: true, color: lines[k].startsWith('*') ? '#c4d2ee' : undefined });
      root.add(cur.parts);
      name.setVisible(!lines[k].startsWith('*')); // мысль героя, а не слова босса
      const mine = typing = typeOut(scene, cur, lines[k].startsWith('*') ? null : voiceOf(foe.id));
      void mine.done.then(() => { if (over || typing !== mine) return; typing = null; scene.tweens.add({ targets: more, alpha: 0.85, duration: 500, delay: 250 }); });
    };
    dim.on('pointerup', () => { if (typing) typing.finish(); else next(); });
    const skip = menuButton(scene, 0, 0, 116, 28, STR.story.skip, close);
    root.add(skip);
    pinCorner(scene, skip, 'right', 70, 'top', 24, { l: -58, r: 58, t: -14, b: 14 });
    scene.time.delayedCall(380, next);
  });
}

/** Слова врага посреди боя: темная полоса внизу, печать; касание ускоряет, дальше бой идет сам. */
export async function battleSay(scene: Phaser.Scene, who: string, line: string, voice: Voice, y = 268): Promise<void> {
  const L = VIEW_MAX.left, FW = VIEW_MAX.right - L, root = scene.add.container(0, 0).setDepth(170);
  const s = sayText(scene, W / 2, y + 22, Math.min(540, vp().right - vp().left - 60), line, { size: FS.title, center: true, stroke: 3 });
  const h = s.bottom - y + 10, g = scene.add.graphics();
  for (let i = 0; i < 8; i++) g.fillStyle(0x050208, 0.11).fillRect(L, y - 12 + i * 2, FW, h + 24 - i * 4);
  g.fillStyle(0x050208, 0.5).fillRect(L, y, FW, h);
  const name = txt(scene, W / 2, y + 10, who, FS.body, GLOW.gold).setStroke('#0a0406', 3);
  const zone = fullRect(scene, 0, 0.001).setInteractive();
  root.add([zone, g, name, ...s.parts]).setAlpha(0);
  scene.tweens.add({ targets: root, alpha: 1, duration: 180 });
  const typing = typeOut(scene, s, voice, 40);
  zone.on('pointerup', typing.finish);
  await typing.done;
  // держим по настоящим часам: ускоренный бой слова не торопит, касание принимаем не раньше чем через секунду
  await new Promise<void>((ok) => {
    let t = 0, tap = false;
    const need = Math.max(2000, 900 + line.length * 30), tick = (_now: number, dt: number): void => { t += dt; if (t >= need || (tap && t >= 1000)) { scene.events.off('update', tick); ok(); } };
    zone.on('pointerup', () => { tap = true; });
    scene.events.on('update', tick);
    scene.events.once('shutdown', () => scene.events.off('update', tick));
  });
  await new Promise<void>((ok) => scene.tweens.add({ targets: root, alpha: 0, duration: 200, onComplete: () => ok() }));
  s.parts.forEach((t) => scene.tweens.killTweensOf(t));
  root.destroy();
}

/** cut - оборвали раньше, чем фраза договорена. */
export interface Plaque { root: Phaser.GameObjects.Container; done: Promise<void>; close: () => void; cut: boolean }
/**
 * Плашка с чужой репликой: темная подложка, хвостик к говорящему, печать. Гаснет сама, касаний не ловит.
 * x - середина плашки, y - ее верх (или низ, если up), tail - куда указывает хвостик по горизонтали.
 */
export function sayPlaque(scene: Phaser.Scene, x: number, y: number, line: string, voice: Voice,
  o: { width?: number; tail?: number; side?: 'top' | 'bottom' | 'left'; depth?: number; up?: boolean; hold?: number; name?: string } = {}): Plaque {
  const root = scene.add.container(0, 0).setDepth(o.depth ?? 19), width = o.width ?? 220, top = o.name ? 16 : 4;
  const s = sayText(scene, x, y + top, width - 18, line, { center: true, color: '#fbeed0', scarlet: SCARLET.light, leading: 15 });
  const h = s.bottom - y + 5, dy = o.up ? -h : 0;
  s.parts.forEach((t) => t.setY(t.y + dy));
  const l = Math.min(...s.parts.map((t) => t.x)), r = Math.max(...s.parts.map((t) => t.x + t.width)), name = o.name ? txt(scene, x, y + 10 + dy, o.name, FS.body, GLOW.gold) : null;
  const half = Math.max((r - l) / 2, (name?.width ?? 0) / 2) + 10, g = scene.add.graphics(), tail = Math.max(x - half + 12, Math.min(x + half - 12, o.tail ?? x)), Y = y + dy;
  g.fillStyle(0x120b0e, 0.9).fillRoundedRect(x - half, Y, half * 2, h, 4).lineStyle(1, 0x9a7430, 0.75).strokeRoundedRect(x - half, Y, half * 2, h, 4);
  g.fillStyle(0x120b0e, 0.95);
  if (o.side === 'top') g.fillTriangle(tail - 5, Y + 1, tail + 5, Y + 1, tail, Y - 6);
  else if (o.side === 'left') g.fillTriangle(x - half + 1, Y + h / 2 - 5, x - half + 1, Y + h / 2 + 5, x - half - 7, Y + h / 2);
  else g.fillTriangle(tail - 5, Y + h - 1, tail + 5, Y + h - 1, tail, Y + h + 6);
  root.add(name ? [g, name, ...s.parts] : [g, ...s.parts]).setAlpha(0);
  scene.tweens.add({ targets: root, alpha: 1, duration: 180 });
  const typing = typeOut(scene, s, voice, 38);
  let end!: () => void, over = false, said = false;
  const done = new Promise<void>((ok) => { end = ok; });
  const close = (): void => {
    if (over) return;
    over = true;
    plaque.cut = !said;
    typing.finish();
    if (!root.active) return end();
    scene.tweens.add({ targets: root, alpha: 0, duration: 220, onComplete: () => { scene.tweens.killTweensOf(s.parts); root.destroy(); end(); } });
  };
  const plaque: Plaque = { root, done, close, cut: false };
  void typing.done.then(() => { if (!over) said = true; if (!over && root.active) scene.time.delayedCall(o.hold ?? 1800 + line.length * 35, close); });
  return plaque;
}
