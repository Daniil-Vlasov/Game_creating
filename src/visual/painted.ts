import type Phaser from 'phaser';

/** Картинки, нарисованные заранее в фоновом потоке (0.16.1): лежат здесь, пока сцена их не заберет. Ключ - ключ картинки в игре. */
export interface Painted { w: number; h: number; buf: ArrayBuffer }
const ready = new Map<string, Painted>();
/** Больше не держим: самые старые выбрасываем, сцена нарисует их сама. */
const KEEP = 48e6;

export function keepPainted(key: string, p: Painted): void {
  ready.delete(key); ready.set(key, p);
  let sum = 0; for (const v of ready.values()) sum += v.buf.byteLength;
  for (const [k, v] of ready) { if (sum <= KEEP) break; sum -= v.buf.byteLength; ready.delete(k); }
}
export const hasPainted = (key: string): boolean => ready.has(key);

/** Забрать готовую картинку в игру. null - ее нет, рисуем на месте. */
export function takePainted(scene: Phaser.Scene, key: string, as = key): Phaser.Textures.CanvasTexture | null {
  const p = ready.get(as); if (!p) return null;
  ready.delete(as); if (scene.textures.exists(key)) scene.textures.remove(key);
  const t = scene.textures.createCanvas(key, p.w, p.h)!; t.getContext().putImageData(new ImageData(new Uint8ClampedArray(p.buf), p.w, p.h), 0, 0); t.refresh(); return t;
}
