/**
 * Журнал вылетов (v0.13.13). Пока игра на экране, раз в 5 секунд ставится метка «жива»; уход на другой экран и закрытие
 * ее снимают. Метка нашлась при запуске - прошлый раз игра оборвалась сама. Лежит только на устройстве,
 * читается на странице «Бета-тест для разраба».
 */
const ALIVE = 'lantern-alive', FALLS = 'lantern-falls', KEEP = 20;

interface Mark { at: number; app: string; where: string; min: number; err?: string; pics?: number }

const get = <T>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') as T | null; } catch { return null; } };
const set = (k: string, v: unknown): void => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* память закрыта или кончилась */ } };

export function falls(): Mark[] { return get<Mark[]>(FALLS) ?? []; }

let now: (() => Mark) | null = null;
/** Игра сама открывается заново после сбоя: записать, что случилось. */
export function noteFall(why: string): void {
  if (now) { const m = now(); set(FALLS, [{ ...m, err: [why, m.err].filter(Boolean).join(': ') }, ...falls()].slice(0, KEEP)); }
}

export function installFallLog(app: string, where: () => string, pics: () => number): void {
  const last = get<Mark>(ALIVE);
  if (last) set(FALLS, [last, ...falls()].slice(0, KEEP));
  const start = Date.now();
  let err: string | undefined;
  now = (): Mark => ({ at: Date.now(), app, where: where(), min: Math.round((Date.now() - start) / 60000), err, pics: pics() });
  const beat = (): void => { if (!document.hidden) set(ALIVE, now!()); };
  const off = (): void => { try { localStorage.removeItem(ALIVE); } catch { /* нечего снимать */ } };
  window.addEventListener('error', (e) => { err = `${e.message} ${String(e.filename).split('/').pop()}:${e.lineno}:${e.colno}`; beat(); });
  window.addEventListener('unhandledrejection', (e) => { err = String((e.reason as Error)?.stack ?? e.reason).slice(0, 300); beat(); });
  window.addEventListener('pagehide', off);
  document.addEventListener('visibilitychange', () => (document.hidden ? off() : beat()));
  setInterval(beat, 5000);
  beat();
}
