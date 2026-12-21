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
