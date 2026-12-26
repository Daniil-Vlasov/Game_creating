import type Phaser from 'phaser';
import { noteFall } from './fallLog';

/**
 * Возврат после черного экрана (0.15.8). Телефон может отобрать у игры видеопамять, а ошибка в кадре останавливает движок насовсем:
 * и то и другое игрок видит как черный или застывший экран. Тогда страница сама открывается заново и продолжает забег
 * с того же места. Дважды за минуту не вышло - остаемся на главном экране, чтобы не ходить по кругу.
 */
const KEY = 'lantern-comeback';
interface Back { at: number; tries: number; go: boolean }
const read = (): Back | null => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Back | null; } catch { return null; } };
const write = (b: Back): void => { try { sessionStorage.setItem(KEY, JSON.stringify(b)); } catch { /* память закрыта */ } };

/** Страницу только что открыли заново после сбоя: заставка и главный экран пропускаются. Читается один раз. */
export function takeComeback(): boolean {
  const b = read();
  if (!b?.go) return false;
  write({ ...b, go: false });
  return b.tries <= 2 && Date.now() - b.at < 60000;
}
export const comingBack = (): boolean => { const b = read(); return !!b?.go && b.tries <= 2; };

export function installComeback(g: Phaser.Game): void {
  let gone = false, drawn = 0, seen = -1, still = 0, lost = 0;
  // считаем нарисованные кадры: при ошибке счет самого движка идет дальше, а экран стоит
  g.events.on('postrender', () => { drawn++; });
  const reopen = (why: string): void => {
    if (gone) return;
    const b = read(), near = b && Date.now() - b.at < 60000, tries = near ? b.tries + 1 : 1;
    if (tries > 4) return;
    gone = true;
    noteFall(why);
    write({ at: Date.now(), tries, go: true });
    location.reload();
  };
  setInterval(() => {
    if (document.hidden || !g.loop.running) { still = lost = 0; return; }
    // две секунды без видеопамяти: браузер ее сам не вернул
    lost = (g.renderer as Phaser.Renderer.WebGL.WebGLRenderer).contextLost ? lost + 1 : 0;
    if (lost >= 2) return reopen('видеопамять');
    still = drawn === seen ? still + 1 : 0;
    seen = drawn;
    if (still >= 4) reopen('кадр остановился');
  }, 1000);
}
