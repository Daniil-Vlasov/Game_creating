import type Phaser from 'phaser';
import { drawAsgalMap } from './asgalMap';
import { motionStep } from './asgalMotion';
import { ASGAL_MOBS } from './asgalMobs';
import { X0, X1, drawGlade, type GladeId } from './asgalScenery';
import { DOR_ART } from './dorArt';
import { GRAVE_ART, GRAVE_FIGURES } from './graveArt';
import { canvasTexture } from './pixelArt';
import { gloomTexture, portalTextures } from './portalArt';
import { BLEED } from './scenery';
import { passageTextures } from './tradeRoad';
import { vistaArt } from './vistaArt';
import type { Raster } from './spriteKit';
import type { PaintJob } from './prepaint';

/** Фоновый художник: та же кисть, что и в игре, только вместо сцены - холсты в памяти. Ничего, кроме картинок, не знает. */
const made = new Map<string, OffscreenCanvas>();
const scene = { textures: {
  exists: (k: string) => made.has(k), remove: (k: string) => void made.delete(k),
  get: (k: string) => ({ getSourceImage: () => made.get(k), add: () => null }),
  createCanvas: (k: string, w: number, h: number) => { const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true })!; made.set(k, c); return { getContext: () => g, getSourceImage: () => c, refresh: () => undefined, add: () => null, setFilter: () => undefined, canvas: c }; },
} } as unknown as Phaser.Scene;

function put(key: string, r: Raster): void { r.drawTo((scene.textures.createCanvas(key, r.w, r.h)!).getContext()); }

const paint = (j: PaintJob): void => {
  switch (j.kind) {
    case 'vista': vistaArt(scene, j.view, j.lit); break;
    case 'portal': passageTextures(scene); portalTextures(scene); gloomTexture(scene, 'portal-gloom', 560, 400, 0.94); gloomTexture(scene, 'portal-gloom2', 620, 470, 0.9); break;
    case 'map': canvasTexture(scene, `wood-map:${j.seed}`, BLEED.right - BLEED.left, BLEED.bottom - BLEED.top, (p) => drawAsgalMap(p, BLEED.left, BLEED.top, j.start, j.throne, j.map)); break;
    case 'glade': canvasTexture(scene, `wood-${j.bottom}-${j.art}`, X1 - X0, j.bottom, (p) => drawGlade(p, j.art as GladeId, j.bottom)); break;
    case 'foe': put(`enemy-${j.sprite}`, ASGAL_MOBS[j.sprite]().outlined()); break;
    case 'move': while (motionStep(scene, j.sprite)); break;
    case 'dor': for (const [id, make] of Object.entries(DOR_ART)) put(`enemy-${id}`, make()); break;
    case 'grave': for (const [k, a] of Object.entries(GRAVE_ART)) if (a.at === j.part) canvasTexture(scene, `grave-${k}`, a.w, a.h, a.draw); for (const [k, make] of Object.entries(GRAVE_FIGURES[j.part])) put(k, make()); break;
  }
};

const post = self as unknown as { postMessage: (m: unknown, t?: Transferable[]) => void };
self.onmessage = (e: MessageEvent<{ id: number; job: PaintJob }>): void => {
  const { id, job } = e.data;
  try {
    made.clear(); paint(job);
    // уменьшенные копии игра делает сама, это быстро
    for (const [key, c] of made) if (!key.includes('~')) { const buf = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.buffer; post.postMessage({ id, key: job.kind === 'vista' ? `${job.view}:${key}` : key, w: c.width, h: c.height, buf }, [buf]); }
  } catch (err) { post.postMessage({ id, error: String(err) }); }
  made.clear(); post.postMessage({ id, done: true });
};
