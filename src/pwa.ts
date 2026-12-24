/**
 * Установка PWA на главный экран. Chrome присылает `beforeinstallprompt` —
 * сохраняем его, чтобы показать системное окно установки по кнопке в игре.
 */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e as InstallPromptEvent;
  listeners.forEach((f) => f());
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  listeners.forEach((f) => f());
});

/** Игра уже запущена как установленное приложение (с главного экрана). */
export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: fullscreen)').matches
    || window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Браузер готов показать системное окно установки. */
export function canPromptInstall(): boolean {
  return deferred !== null;
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  listeners.forEach((f) => f());
  return outcome === 'accepted';
}

export function onInstallStateChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

// ------------------------------------------------------------------ полный экран (v0.9, RE-1)

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => void };

/** Сенсорное устройство (телефон, планшет). На ПК с мышью полный экран сам не включаем. */
export function isTouchDevice(): boolean {
  return window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
}

/** iPhone / iPad (iPadOS выдаёт себя за Mac, но с тачем). */
export function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

/** Браузер умеет Fullscreen API для страницы (iPhone Safari — нет, iPad Safari — да). */
export function fullscreenAvailable(): boolean {
  const d = document as FsDoc;
  return !!(d.fullscreenEnabled || d.webkitFullscreenEnabled);
}

export function isFullscreen(): boolean {
  const d = document as FsDoc;
  return !!(d.fullscreenElement || d.webkitFullscreenElement);
}

/** Нужна подсказка «Поделиться → На экран Домой»: iOS в браузере, где полного экрана для страницы нет. */
export function needsHomeScreenHint(): boolean {
  return isIOS() && !isStandalone() && !fullscreenAvailable();
}

let requesting = false;
/** Войти в полный экран + альбомная блокировка. Только из обработчика касания (жест пользователя). */
export function enterFullscreen(): void {
  if (requesting || isFullscreen() || !fullscreenAvailable()) return;
  const el = document.documentElement as FsEl;
  requesting = true;
  const lock = () => {
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    o?.lock?.('landscape').catch(() => undefined);
  };
  try {
    if (el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' }).then(lock, () => undefined).finally(() => (requesting = false));
      return;
    }
    el.webkitRequestFullscreen?.();
    lock();
  } catch {
    // браузер отказал — играем в окне
  }
  requesting = false;
}

/**
 * На сенсорных устройствах любое касание (первое на титуле или после сворачивания/выхода из полного экрана)
 * возвращает полный экран. В установленной PWA режим задаёт manifest.json — там не нужно.
 * QA: `?fs=0` — не включать (скриншоты Playwright).
 */
export function installAutoFullscreen(): void {
  if (new URLSearchParams(location.search).get('fs') === '0') return;
  const onTap = (e: Event) => {
    if (e.type === 'pointerup' && (e as PointerEvent).pointerType === 'mouse') return;
    if (!isTouchDevice() || isStandalone() || isFullscreen()) return;
    enterFullscreen();
  };
  window.addEventListener('pointerup', onTap, true);
  window.addEventListener('touchend', onTap, true);
}

/**
 * Жест «назад» от края экрана (v0.13.13): в бою руну ведут от самого края, и Android принимал это за выход из игры.
 * Держим в истории одну запись про запас: «назад» снимает ее, а не закрывает игру. Запись засчитывается
 * браузером только после касания, поэтому ставится по касанию.
 */
export function installBackGuard(): void {
  let armed = false;
  window.addEventListener('popstate', () => { armed = false; });
  window.addEventListener('pointerup', () => {
    if (armed) return;
    armed = true;
    history.pushState({ guard: 1 }, '');
  }, true);
}

// ------------------------------------------------------------------ диагностика экрана (v0.9.1, RE-2)

/**
 * `?diag=1` — проверка «чья полоса сверху» на устройстве владельца (П91-3): по верхнему и нижнему краю окна
 * страницы рисуется пурпурная линия 4 px, фон страницы — пурпурный, в углу — размеры окна/экрана, DPR, режим
 * отображения и safe-area. Если над пурпурной линией остаётся серая полоса — она вне окна страницы (система или
 * браузер), игра закрасить её не может. Без параметра модуль ничего не делает.
 */
function installScreenDiagnostics(): void {
  if (new URLSearchParams(location.search).get('diag') !== '1') return;
  const start = () => {
    document.documentElement.style.background = '#ff00ff';
    document.body.style.background = '#ff00ff';
    const line = (pos: 'top' | 'bottom') => {
      const d = document.createElement('div');
      d.style.cssText = `position:fixed;left:0;right:0;${pos}:0;height:4px;background:#ff00ff;z-index:50;pointer-events:none;`;
      document.body.appendChild(d);
    };
    line('top');
    line('bottom');
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:50%;top:40%;transform:translateX(-50%);z-index:51;pointer-events:none;'
      + 'background:rgba(0,0,0,0.8);color:#fff;font:12px/1.4 monospace;padding:6px 10px;white-space:pre;';
    document.body.appendChild(box);
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;'
      + 'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
    document.body.appendChild(probe);
    const show = () => {
      const mode = ['fullscreen', 'standalone', 'minimal-ui', 'browser'].find((m) => window.matchMedia(`(display-mode: ${m})`).matches) ?? '?';
      const cs = getComputedStyle(probe);
      const vv = window.visualViewport;
      box.textContent = [
        `окно ${window.innerWidth}×${window.innerHeight} css, DPR ${window.devicePixelRatio}`,
        `экран ${screen.width}×${screen.height} css (физ. ${Math.round(screen.width * devicePixelRatio)}×${Math.round(screen.height * devicePixelRatio)})`,
        `visualViewport ${vv ? `${Math.round(vv.width)}×${Math.round(vv.height)} +${Math.round(vv.offsetTop)}` : '-'}`,
        `режим ${mode}, fullscreen API ${isFullscreen() ? 'да' : 'нет'}`,
        `safe-area T${cs.paddingTop} R${cs.paddingRight} B${cs.paddingBottom} L${cs.paddingLeft}`,
      ].join('\n');
    };
    show();
    window.addEventListener('resize', show);
    document.addEventListener('fullscreenchange', show);
  };
  if (document.body) start();
  else window.addEventListener('DOMContentLoaded', start);
}
installScreenDiagnostics();
