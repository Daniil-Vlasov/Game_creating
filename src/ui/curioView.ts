import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { GATES_AT, STR } from '../core/data';
import { CURIO_SLOTS, curioById, curioText, picksRune, type CurioDef } from '../core/curios';
import { fmt } from '../core/format';
import { game } from '../core/GameState';
import { oilLantern, profile } from '../core/save';
import type { Card } from '../core/types';
import { openDeckPicker } from './deckPicker';
import { fixToScreen } from './itemWindow';
import { menuButton } from './menuButton';
import { GLOW, bold, scorched } from './scorched';
import { sideFrame } from './sideFrame';
import { fullRect } from './viewport';
import { FS, H, W, txt } from './widgets';

const C = STR.curio;
const WIN_W = 380;

/** Слоты диковинок видны только с ворот Кхарадуна (или если диковинка уже есть): на тракте о них никто не знает. */
export const curiosOpen = (): boolean => !game.wood && (game.node >= GATES_AT || game.curios.length > 0);

/** Гнездо диковинки: медная рамка (в бою blue - темно-синяя), значок. Пустое - тусклое. s - сторона в раскладке. */
export function curioSlot(scene: Phaser.Scene, x: number, y: number, id: string | null, s: number, onTap?: () => void, tap = s, blue = false): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  if (blue) c.add(sideFrame(scene, s, s, !!id));
  else c.add(scene.add.rectangle(0, 0, s, s, 0x140d10, id ? 0.88 : 0.5).setStrokeStyle(1, id ? 0xc0803a : 0x6a4a34, id ? 1 : 0.7));
  if (id) c.add(scene.add.image(0, 0, `curio-${id}`).setScale(s >= 42 ? 2 : s >= 30 ? 1.5 : 1.25));
  if (onTap && id) {
    c.setSize(tap, tap).setInteractive({ useHandCursor: true });
    let down = false;
    c.on('pointerdown', () => { down = true; });
    c.on('pointerout', () => { down = false; });
    c.on('pointerup', () => { if (!down) return; down = false; Sound.click(); onTap(); });
  }
  return c;
}

export interface CurioAction { label: string; fn: () => void; /** Почему нельзя: кнопка закрыта, причина под текстом. */ why?: string }

/** Окно диковинки: значок, имя, правило, где работает, кнопка действия. */
export function openCurio(scene: Phaser.Scene, c: CurioDef, act: CurioAction | null, onClose?: () => void): { close(): void } {
  const layer = scene.add.container(0, 0).setDepth(960);
  let open = true;
  const close = (): void => { if (!open) return; open = false; layer.destroy(); onClose?.(); };
  const dim = fullRect(scene, 0x000000, 0.6).setInteractive();
  let armed = false;
  dim.on('pointerdown', () => (armed = true));
  dim.on('pointerup', () => { if (armed) { Sound.click(); close(); } });
  const body = scene.add.container(0, 0), L = W / 2 - WIN_W / 2;
  body.add(scene.add.image(L + 58, 58, `curio-${c.id}`).setScale(3));
  body.add(bold(txt(scene, L + 100, 28, c.name, FS.title, GLOW.gold, [0, 0]), GLOW.gold));
  body.add(txt(scene, L + 100, 48, C.where[c.where], FS.body, GLOW.dim, [0, 0]));
  const t = txt(scene, L + 100, 68, curioText(c), FS.title, GLOW.main, [0, 0]).setWordWrapWidth(WIN_W - 130).setAlign('left');
  body.add(t);
  let y = 74 + Math.ceil(t.height);
  if (act?.why) { const w = txt(scene, L + 100, y, act.why, FS.body, GLOW.red, [0, 0]).setWordWrapWidth(WIN_W - 130).setAlign('left'); body.add(w); y += Math.ceil(w.height) + 4; }
  y = Math.max(y, 92) + 24;
  if (act) {
    body.add(menuButton(scene, W / 2 - 82, y, 150, 32, act.label, () => { if (act.why) return; close(); act.fn(); }, { hot: !act.why, locked: !!act.why }));
    body.add(menuButton(scene, W / 2 + 82, y, 150, 32, STR.itemClose, close));
  } else body.add(menuButton(scene, W / 2, y, 150, 32, STR.itemClose, close));
  const h = y + 36;
  const paper = scorched(scene, W / 2, h / 2, WIN_W, h);
  body.addAt(paper, 0);
  body.addAt(scene.add.rectangle(W / 2, h / 2, WIN_W, h, 0, 0.001).setInteractive(), 1);
  body.setY(Math.round((H - h) / 2));
  layer.add([dim, body]);
  fixToScreen(layer);
  layer.setAlpha(0);
  scene.tweens.add({ targets: layer, alpha: 1, duration: 140 });
  return { close };
}

/** Почему диковинку сейчас нельзя применить на тропе; '' - можно. */
function roadWhy(slot: number): string {
  const c = curioById(game.curios[slot]);
  if (c.where === 'fight') return C.onlyFight;
  return game.curioOnRoad(slot, profile.lantern.charged) ? '' : C.useless[c.do as keyof typeof C.useless] ?? '';
}

/** Окно своей диковинки на тропе и в кузнице: применить, при нужде выбрать руну. done - что получилось. */
export function openMyCurio(scene: Phaser.Scene, slot: number, done: (text: string) => void): void {
  const c = curioById(game.curios[slot]);
  const use = (card?: Card): void => {
    const hp = game.hp;
    const made = game.useCurio(slot, card?.uid);
    if (picksRune(c) && !made) return;
    if (c.do === 'oil') { if (oilLantern(c.value)) Sound.lanternLit(); else Sound.campfireStoneTap(); } else Sound.campfireUpgrade();
    done(c.do === 'heal' ? `HP +${game.hp - hp}` : C.done[c.do as keyof typeof C.done] ?? '');
  };
  openCurio(scene, c, {
    label: C.use, why: roadWhy(slot) || undefined,
    fn: () => { if (picksRune(c)) openDeckPicker(scene, C.pick[c.do as keyof typeof C.pick], use); else use(); },
  });
}

/** Три гнезда в ряд с центром в (x, y); refresh перерисовывает. */
export function curioRow(scene: Phaser.Scene, x: number, y: number, o: { size: number; gap: number; depth: number; onTap: (slot: number) => void; can?: () => boolean }): { box: Phaser.GameObjects.Container; refresh(): void } {
  const box = scene.add.container(x, y).setDepth(o.depth);
  const refresh = (): void => {
    box.removeAll(true);
    for (let i = 0; i < CURIO_SLOTS; i++) box.add(curioSlot(scene, (i - (CURIO_SLOTS - 1) / 2) * (o.size + o.gap), 0, game.curios[i] ?? null, o.size, () => { if (!o.can || o.can()) o.onTap(i); }));
  };
  refresh();
  return { box, refresh };
}
export const coinPrice = (n: number): string => fmt(C.price, { n });
