import type { AsgalMapIn } from './asgalMap';
import { keepPainted } from './painted';

/**
 * Рисовать заранее (0.16.1): тяжелые картины конца пути занимали телефон на несколько секунд прямо при входе в сцену - черный
 * экран. Теперь их рисует фоновый поток, пока герой идет или дерется. Нет фонового потока или он не успел - сцена рисует сама.
 */
export type PaintJob =
  | { kind: 'vista'; view: 'road' | 'deep' | 'wood'; lit: boolean } | { kind: 'portal' } | { kind: 'dor' } | { kind: 'grave'; part: 'walk' | 'tomb' }
  | ({ kind: 'map'; seed: number } & AsgalMapIn) | { kind: 'glade'; art: string; bottom: number } | { kind: 'foe' | 'move'; sprite: string };

let worker: Worker | null | undefined, next = 0;
const busy = new Map<number, () => void>(), waits = new Map<string, Promise<void>>();
let has: (key: string) => boolean = () => false;
/** Какие картинки в игре уже есть: опоздавшие не держим. */
export const paintedInto = (f: (key: string) => boolean): void => { has = f; };

function painter(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return (worker = null);
    worker = new Worker(new URL('./painter.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; key?: string; w: number; h: number; buf: ArrayBuffer; done?: boolean }>) => { const m = e.data; if (m.key) { if (!has(m.key)) keepPainted(m.key, m); } else if (m.done) { busy.get(m.id)?.(); busy.delete(m.id); } };
    worker.onerror = () => { worker = null; busy.forEach((ok) => ok()); busy.clear(); };
  } catch { worker = null; }
  return worker;
}

/** Заказать картинки. to - для какой сцены: переход в нее подождет, если осталось чуть-чуть. */
export function prepaint(to: string, ...jobs: PaintJob[]): void {
  const w = painter(); if (!w) return;
  const all = jobs.map((job) => new Promise<void>((ok) => { const id = ++next; busy.set(id, ok); w.postMessage({ id, job }); }));
  const p = Promise.all([waits.get(to), ...all]).then(() => { if (waits.get(to) === p) waits.delete(to); });
  waits.set(to, p);
}
/** Картинки для сцены готовы, или ждать больше нечего. */
export const painted = (to: string, most = 5000): Promise<void> | null => { const p = waits.get(to); return p ? Promise.race([p, new Promise<void>((ok) => setTimeout(ok, most))]) : null; };
