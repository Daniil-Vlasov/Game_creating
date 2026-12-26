import Phaser from 'phaser';
import { STR, eventById } from '../core/data';
import { fmt } from '../core/format';
import { bold } from './scorched';
import { foeMet } from '../core/save';
import { dangerOf, placeGains, type Gain } from '../core/gains';
import { game } from '../core/GameState';
import type { RouteNode } from '../core/types';
import { LONG_RIVER, RIVERSIDE, placeArts, riverRaster, type PlaceFx } from '../visual/placeArt';
import { registerCurioIcons } from '../visual/curioIcons';
import { depthVista } from '../visual/hallScenery';
import { depthOf, placeDarkness, placePalette } from '../visual/places';
import { lerpColor } from '../visual/palette';
import { canvasTexture, rng } from '../visual/pixelArt';
import { ambientTint, discColor } from '../visual/scenery';
import { GLOW } from './scorched';
import { FS, txt } from './widgets';

const GAIN_ICON: Record<Gain, string> = { heal: 'icon-heart', gold: 'icon-coin', rune: 'icon-flame', spell: 'icon-bag', mastery: 'icon-reactions', cards: 'icon-deck', curio: 'curio-barrel' };

/** Живые детали картинок по id места (заполняется при регистрации текстур). */
const FX = new Map<string, PlaceFx[]>();

/** Герой рядом с врагами и местами: чуть ниже врага, а не вдвое. */
export const HERO_SCALE = 2.5;

/** Текстуры картинок мест: place-<id>. Вызывается один раз при загрузке. */
export function registerPlaces(scene: Phaser.Scene): void {
  registerCurioIcons(scene);
  for (const a of placeArts()) {
    FX.set(a.id, a.fx);
    const key = `place-${a.id}`;
    if (scene.textures.exists(key)) continue;
    const tex = scene.textures.createCanvas(key, a.raster.w, a.raster.h)!;
    a.raster.drawTo(tex.getContext());
    tex.refresh();
  }
  for (const [id, color] of Object.entries(RIVERSIDE)) {
    if (scene.textures.exists(`river-${id}`)) continue;
    const r = riverRaster(color, id === LONG_RIVER ? 560 : undefined), tex = scene.textures.createCanvas(`river-${id}`, r.w, r.h)!;
    r.drawTo(tex.getContext());
    tex.refresh();
  }
  if (!scene.textures.exists('puff')) canvasTexture(scene, 'puff', 7, 7, (p) => { p.circle(3, 3, 3, 0xffffff); p.px(1, 1, 0xffffff); });
  if (!scene.textures.exists('crow-0')) {
    canvasTexture(scene, 'crow-0', 9, 5, (p) => { for (const [x, y] of [[0, 0], [1, 1], [2, 2], [3, 2], [4, 3], [5, 2], [6, 2], [7, 1], [8, 0], [4, 2]]) p.px(x, y, 0x14101e); });
    canvasTexture(scene, 'crow-1', 9, 5, (p) => { for (const [x, y] of [[0, 4], [1, 3], [2, 2], [3, 2], [4, 2], [5, 2], [6, 2], [7, 3], [8, 4], [4, 3]]) p.px(x, y, 0x14101e); });
  }
}

export const isElite = (n: RouteNode): boolean => n.type === 'enemy' && !!n.elite;

/** Ключ картинки точки: враг стоит сам, у события и таверны - своя сцена. */
export function placeId(n: RouteNode): string {
  if (n.type === 'enemy') return `enemy-${game.enemyOf(n).sprite}`;
  const id = n.type === 'event' ? n.id : n.type === 'gates' ? 'cellar' : n.type === 'forge' ? 'forge' : n.type === 'stones' ? 'stones' : depthOf(game.place) ? 'campdeep' : 'campfire';
  return FX.has(id) ? `place-${id}` : eventById(id)?.kind === 'tavern' ? 'place-tavern' : 'place-sign';
}

export interface LiveOpts { scale: number; tint?: number; scrollFactor?: number }

/**
 * Живая картинка места: растр и то, что в нем движется (дым, огонь, искры, вороны, туман, рябь).
 * (x, ground) - середина нижнего края. Все в одном контейнере; анимации гаснут вместе с ним.
 */
export function livePlace(scene: Phaser.Scene, x: number, ground: number, key: string, o: LiveOpts): Phaser.GameObjects.Container {
  const s = o.scale, box = scene.add.container(x, ground);
  const img = scene.add.image(0, 0, key).setOrigin(0.5, 1).setScale(s);
  if (o.tint !== undefined) img.setTint(o.tint);
  box.add(img);
  const tweens: Phaser.Tweens.Tween[] = [];
  const at = (px: number, py: number): [number, number] => [(px - img.width / 2 + 0.5) * s, (py - img.height + 0.5) * s];
  const tw = (c: Phaser.Types.Tweens.TweenBuilderConfig): void => { tweens.push(scene.tweens.add(c)); };
  if (key.startsWith('enemy-') || key.startsWith('guest-')) {
    // живой: дышит
    tw({ targets: img, scaleY: s * 1.025, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
  for (const f of FX.get(key.replace('place-', '')) ?? []) {
    if (f.k === 'glow') {
      const [gx, gy] = at(f.x, f.y);
      const g = scene.add.image(gx, gy, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(f.c).setScale(f.r * s * 0.34).setAlpha(0.5);
      box.add(g);
      tw({ targets: g, alpha: 0.32, scale: g.scale * 1.12, duration: 150 + ((f.x * 37) % 170), yoyo: true, repeat: -1, repeatDelay: 60 + ((f.y * 53) % 120), ease: 'Sine.easeInOut' });
    } else if (f.k === 'smoke') {
      const [sx, sy] = at(f.x, f.y);
      for (let i = 0; i < 4; i++) {
        const p = scene.add.image(sx, sy, 'puff').setTint(0xd8d0dc).setAlpha(0);
        box.addAt(p, 0);
        tw({ targets: p, x: { from: sx, to: sx + 9 * s }, y: { from: sy, to: sy - 13 * s }, scale: { from: s * 0.35, to: s * 1.05 }, alpha: { from: 0.55, to: 0 }, duration: 3200, delay: i * 800, repeat: -1, ease: 'Sine.easeOut' });
      }
    } else if (f.k === 'sparks') {
      const [sx, sy] = at(f.x, f.y);
      for (let i = 0; i < 5; i++) {
        const p = scene.add.rectangle(sx, sy, s, s, f.c).setAlpha(0);
        box.add(p);
        const dx = (((i * 73) % 13) - 6) * s;
        tw({ targets: p, x: { from: sx + dx * 0.3, to: sx + dx }, y: { from: sy, to: sy - (8 + (i * 5) % 9) * s }, alpha: { from: 1, to: 0 }, duration: 1100 + i * 170, delay: i * 330, repeat: -1, repeatDelay: 260 + i * 90, ease: 'Quad.easeOut' });
      }
    } else if (f.k === 'crows') {
      const [cx, cy] = at(f.x, f.y);
      const birds = [0, 1, 2].map((i) => ({ i, b: scene.add.image(cx, cy, 'crow-0').setScale(s * 0.8) }));
      birds.forEach((q) => box.add(q.b));
      const st = { a: 0 };
      tw({ targets: st, a: Math.PI * 2, duration: 7000, repeat: -1, onUpdate: () => birds.forEach(({ i, b }) => {
        const a = st.a + (i * Math.PI * 2) / 3;
        b.setPosition(cx + Math.cos(a) * f.r * s, cy + Math.sin(a) * f.r * 0.3 * s + Math.sin(a * 3) * s).setFlipX(Math.sin(a) > 0);
        b.setTexture(Math.floor(st.a * 9 + i) % 2 ? 'crow-1' : 'crow-0');
      }) });
    } else if (f.k === 'mist') {
      const y = at(0, f.y)[1];
      [-1, 1].forEach((d) => {
        const m = scene.add.image(d * 14 * s, y, 'glow').setTint(0xc8d0e0).setAlpha(0.16);
        m.setDisplaySize(56 * s, 13 * s);
        box.add(m);
        tw({ targets: m, x: -d * 10 * s, alpha: 0.28, duration: 4200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      });
    } else {
      const [cx, cy] = at(f.x, f.y);
      for (let i = 0; i < 4; i++) {
        const l = scene.add.rectangle(cx + ((i * 0.29) % 1 - 0.45) * f.w * s, cy + ((i % 3) - 1) * 1.6 * s, 7 * s, s * 0.7, 0xd8f0ff).setAlpha(0);
        box.add(l);
        tw({ targets: l, x: l.x + 7 * s, alpha: { from: 0, to: 0.6 }, duration: 1300, delay: i * 420, yoyo: true, repeat: -1, repeatDelay: 500, ease: 'Sine.easeInOut' });
      }
    }
  }
  if (o.scrollFactor !== undefined) box.setScrollFactor(o.scrollFactor, o.scrollFactor, true);
  box.once(Phaser.GameObjects.Events.DESTROY, () => { tweens.forEach((t) => t.remove()); });
  return box;
}

/** Нижний край коричневой обочины за дорогой. */
const VERGE_Y = 329;

/**
 * Место на тропе (прогулка, событие). Обычное стоит на дороге, на линии ground; место у воды - на обочине за дорогой,
 * и река тянется вдоль обочины. Возвращает линию земли места.
 */
export function roadPlace(scene: Phaser.Scene, x: number, ground: number, key: string, o: LiveOpts): number {
  const id = key.replace('place-', '');
  if (id === 'tavern' || id === 'tavern_lantern' || id === 'tavern_crypt') { livePlace(scene, x, VERGE_Y + 2, key, o); return VERGE_Y; }
  if (id === 'lake') { livePlace(scene, x, VERGE_Y + 2, key, o); return VERGE_Y; } // вода озера уже есть вокруг
  if (!(id in RIVERSIDE)) { livePlace(scene, x, ground + 2, key, o); return ground; }
  const water = (): Phaser.GameObjects.Image => scene.add.image(x, VERGE_Y + 2, `river-${id}`).setOrigin(0.5, 1).setScale(o.scale).setTint(o.tint ?? 0xffffff);
  water();
  livePlace(scene, x, VERGE_Y + 2, key, o);
  // нижняя кромка и концы реки поверх картинки: вода места переходит в реку без шва
  const front = water();
  front.setCrop(0, front.height - 4, front.width, 4);
  const half = scene.textures.get(key).getSourceImage().width / 2 - 1, r = water(), l = water();
  r.setCrop(r.width / 2 + half, 0, r.width, r.height);
  l.setCrop(0, 0, l.width / 2 - half, l.height);
  return VERGE_Y;
}

/** Река от корчмы тянется и дальше: начало следующего отрезка дороги. */
export function riverTail(scene: Phaser.Scene, x: number, tint: number): void {
  scene.add.image(x, VERGE_Y + 2, `river-${LONG_RIVER}`).setOrigin(1, 1).setScale(2.6).setTint(tint);
}

/** Вид места за картинкой: небо, горы, лес и земля в палитре тропы. w×h - в px раскладки, линия земли - на groundFrac высоты. */
export function vistaTexture(scene: Phaser.Scene, w: number, h: number, seed = 1, groundFrac = 0.8, moonX?: number): string {
  const aw = Math.round(w / 2), ah = Math.round(h / 2), d = placeDarkness(game.place, game.darkness);
  const key = `vista-${aw}x${ah}-${game.place}-${Math.round(d * 100)}-${seed % 5}-${Math.round(groundFrac * 100)}-${moonX ?? ''}`;
  if (scene.textures.exists(key)) return key;
  const pal = placePalette(game.place, d);
  const deep = depthOf(game.place);
  canvasTexture(scene, key, aw, ah, (p) => {
    if (deep) return depthVista(p, pal, deep, Math.round(ah * groundFrac), seed);
    const r = rng(seed * 97 + aw), g = Math.round(ah * groundFrac);
    p.ditherV(0, 0, aw, Math.round(g * 0.6), pal.skyTop, pal.skyMid);
    p.ditherV(0, Math.round(g * 0.6), aw, g - Math.round(g * 0.6), pal.skyMid, pal.skyBottom);
    if (d > 0.3) for (let i = 0; i < aw / 4; i++) p.px(r() * aw, r() * g * 0.6, pal.star, 0.25 + r() * 0.5);
    const mr = 0.2 + r() * 0.6, mx = aw * (moonX ?? mr); p.circle(mx, g * 0.28, 6, discColor(pal, d));
    const ridge = (base: number, amp: number, step: number, c: number, c2: number): void => {
      const a = r() * 9, b = r() * 9;
      for (let x = 0; x < aw; x++) { const y = base - Math.abs(Math.sin(x / step + a)) * amp - Math.sin(x / (step * 0.37) + b) * amp * 0.25; for (let yy = Math.round(y); yy < g; yy++) p.px(x, yy, yy - y < 2 ? c2 : c); }
    };
    ridge(g * 0.82, g * 0.34, 13, pal.mountainShadow, pal.mountainLit);
    ridge(g * 0.95, g * 0.16, 9, pal.hill, lerpColor(pal.hill, pal.haze, 0.3));
    // лес зубцами
    for (let x = 0; x < aw; x += 3) { const t = 4 + r() * 9; for (let k = 0; k < t; k++) { const half = Math.max(0, Math.floor((k / t) * 2.6)); for (let q = -half; q <= half; q++) p.px(x + q, g - t + k, k < 2 ? pal.forestMid : pal.forestDark); } }
    for (let y = g; y < ah; y++) for (let x = 0; x < aw; x++) { const t = (y - g) / Math.max(1, ah - g); p.px(x, y, r() < 0.08 ? pal.grassLight : r() < 0.35 ? pal.grassMid : lerpColor(pal.grassMid, pal.grassDark, 0.4 + t * 0.6)); }
    for (let x = 0; x < aw; x++) if (r() < 0.5) p.px(x, g - 1, pal.grassLight);
  });
  return key;
}

/** Картинка на фоне вида: рамка w×h с центром (x, y), место стоит на земле. */
export function placeFrame(scene: Phaser.Scene, x: number, y: number, w: number, h: number, key: string, o: { scale?: number; seed?: number; elite?: boolean; back?: string; moonX?: number } = {}): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  const d = placeDarkness(game.place, game.darkness);
  c.add(scene.add.rectangle(0, 0, w + 6, h + 6, 0x120a0a));
  c.add(scene.add.rectangle(0, 0, w + 3, h + 3, o.elite ? 0xb060e0 : 0xb08038));
  if (o.back) {
    // Асгал: за врагом его поляна, вырезка по середине
    const src = scene.textures.get(o.back).getSourceImage(), s = h / src.height, cw = w / s;
    c.add(scene.add.image(0, 0, o.back).setCrop((src.width - cw) / 2, 0, cw, src.height).setScale(s));
  } else c.add(scene.add.image(0, 0, vistaTexture(scene, w, h, o.seed ?? 1, 0.8, o.moonX ?? (key.startsWith('enemy-') ? 0.12 : undefined))).setDisplaySize(w, h));
  const src = scene.textures.get(key).getSourceImage();
  const enemy = key.startsWith('enemy-') || key === 'poster-dor';
  const scale = o.scale ?? Math.min(enemy ? 2.4 : 3, (w - 6) / src.width, (h - (enemy ? 14 : 8)) / src.height);
  if (enemy && !o.back) c.add(scene.add.image(0, h / 2 - 24 - (src.height * scale) / 3, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(o.elite ? 0xa040ff : 0xff5040).setScale(2.2).setAlpha(0.45));
  c.add(livePlace(scene, 0, h / 2 - (enemy ? 8 : 6), key, { scale, tint: ambientTint(d * 0.35) }));
  return c;
}

/** Маленькая картинка места с пользой под ней: что впереди, в лавке. Без живых деталей. */
export function placeMini(scene: Phaser.Scene, x: number, y: number, w: number, h: number, n: RouteNode): Phaser.GameObjects.Container {
  const key = placeId(n), src = scene.textures.get(key).getSourceImage(), g = placeGains(n, game);
  const c = scene.add.container(x, y);
  c.add([
    scene.add.rectangle(0, 0, w + 3, h + 3, isElite(n) ? 0xb060e0 : 0xb08038),
    scene.add.image(0, 0, vistaTexture(scene, w, h, 1, 0.8, 0.12)).setDisplaySize(w, h),
    scene.add.image(0, h / 2 - 2, key).setOrigin(0.5, 1).setScale(Math.min(1, (w - 2) / src.width, (h - 4) / src.height)),
  ]);
  const icons = [...g.good.map((k) => GAIN_ICON[k]), ...(g.risk ? [n.type === 'enemy' && !foeMet(game.enemyOf(n).id) ? '?' : 'icon-skull'] : [])].slice(0, 3);
  icons.forEach((k, i) => {
    const ix = (i - (icons.length - 1) / 2) * 13;
    if (k === '?') { c.add(bold(txt(scene, ix, h / 2 + 10, k, FS.body, '#ffffff'), '#ffffff')); return; }
    const img = scene.add.image(ix, h / 2 + 10, k);
    c.add(img.setScale(Math.min(1.2, 11 / img.width)));
  });
  return c;
}

/** Польза и риск места значками со словом, строками по ширине w. Возвращает контейнер с верхом в (x, y) и его высоту. */
export function gainRow(scene: Phaser.Scene, x: number, y: number, n: RouteNode, w: number): { box: Phaser.GameObjects.Container; h: number } {
  const g = placeGains(n, game), T = STR.gains;
  const items: [string, string, string, number?][] = g.good.map((k): [string, string, string] => [GAIN_ICON[k], k === 'gold' && g.gold ? fmt(T.reward, { n: g.gold }) : k === 'spell' && g.elite ? T.pack : T[k], GLOW.main]);
  // сила врага видна, только если герой с ним уже дрался
  const foe = n.type === 'enemy' ? game.enemyOf(n) : null, met = !!foe && foeMet(foe.id);
  if (g.risk) items.push([foe && !met ? '?' : 'icon-skull', foe ? T.fight : T.risk, GLOW.red, met && foe ? dangerOf(foe) : 1]);
  if (g.loss) items.push(['icon-coin', T.loss, GLOW.red]);
  const box = scene.add.container(x, y);
  const LH = 17;
  let line: { obj: (Phaser.GameObjects.Image | Phaser.GameObjects.Text)[]; w: number }[] = [], used = 0, row = 0;
  const flush = (): void => {
    let cx = -used / 2;
    for (const it of line) {
      it.obj.forEach((o, i) => o.setPosition(i === it.obj.length - 1 ? cx + 3 + 12 * i : cx + 6 + 12 * i, row * LH + 8));
      cx += it.w + 10;
    }
    row++; line = []; used = 0;
  };
  for (const [icon, text, color, times = 1] of items) {
    const img = icon === '?' ? bold(txt(scene, 0, 0, '?', FS.title, '#ffffff'), '#ffffff') : scene.add.image(0, 0, icon), t = txt(scene, 0, 0, text, FS.body, color, [0, 0.5]);
    if (icon !== '?') img.setScale(Math.min(1.4, 13 / img.width));
    const more = Array.from({ length: times - 1 }, () => scene.add.image(0, 0, icon).setScale(img.scale)), iw = 3 + 12 * times + Math.ceil(t.width);
    if (line.length && used + 10 + iw > w) flush();
    used += (line.length ? 10 : 0) + iw;
    line.push({ obj: [img, ...more, t], w: iw });
    box.add([img, ...more, t]);
  }
  flush();
  return { box, h: row * LH };
}
