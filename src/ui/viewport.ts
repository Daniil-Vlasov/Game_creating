import Phaser from 'phaser';
import { BLEED } from '../visual/scenery';

/**
 * «Сцена до краёв» (v0.9, RE-1): видимая область, safe-area и рендер в разрешении экрана.
 *
 * РЕНДЕР. Канвас-буфер = CSS-размер окна × DPR (физические пиксели), потолок — MAX_BUFFER_SIDE по меньшей стороне
 * (2560×1600 на планшете 1280×800@2 проходит целиком: зум 4, как в v0.8; телефон 915×412@2.625 → 2402×1082, зум ≈ 2.7).
 * Если буфер упёрся в потолок, браузер дотягивает канвас до экрана сам (`image-rendering: pixelated`).
 * Логика сцен остаётся в 640×400: каждая главная камера получает зум `zoom` (буферных px на логический px),
 * а безопасная зона 0..640 × 0..400 стоит по центру свободной от вырезов части экрана и видна всегда целиком.
 * Пиксель-арт — ближайшим соседом (pixelArt: true). При дробном зуме (2.7) пиксель арта = 2 или 3 физических px
 * (разница ≤ 1 px, без мыла); `roundPixels` Phaser включает только при целом зуме. Объекты с дробными координатами
 * теперь двигаются с шагом физического пикселя, а не логического (плавнее, но «полупиксельный» сдвиг возможен).
 * ТЕКСТ: Phaser.Text растеризуется с `resolution` (по умолчанию 1 → текст 640×400 растягивается ближайшим соседом,
 * как в v0.8). Обычному шрифту (UI-2) нужен `resolution: textResolution()` — тогда буквы рисуются в физических px.
 * Ограничения: текст, созданный до смены размера окна, свою resolution не меняет (лишь масштабируется);
 * `?dpr=1` — запасной режим для слабых устройств (буфер = CSS-px, как раньше по чёткости).
 * АДАПТАЦИЯ: если 4 с подряд медиана кадра > 28 мс (< ~36 к/с), DPR буфера снижается ступенью (×0.75, до 1) —
 * страховка для слабых GPU (заливка 2.6 Мп × слои фона). Обратно в течение сессии не повышается.
 * QA: `?dpr=N` — свой DPR (адаптация выключена); `?adapt=0` — без адаптации; `?insets=L,T,R,B` — эмуляция выреза
 * (CSS-px); `?cap=N` — свой потолок буфера.
 *
 * КАМЕРА. Phaser зумит камеру вокруг её origin. Origin подобран так (origin·(1−zoom) = смещение зоны), что и обычные
 * объекты, и объекты с setScrollFactor(0) встают одинаково: экран = смещение + zoom·(x − scrollFactor·scrollX).
 * Поэтому встроенные follow/setBounds/centerOn камеры НЕ использовать (они считают origin = центр) —
 * прокрутку задавать прямо `cam.scrollX` (см. WalkScene). `getWorldPoint`, ввод, shake/fade/flash работают.
 *
 * API:
 *   vp()                      — текущее состояние (буфер, зум, видимый прямоугольник и safe-area в логических px);
 *   VIEW_MAX                  — сколько максимум может быть видно (фоны рисовать до этих границ — без пересчёта при ресайзе);
 *   edgeLeft(m) / edgeRight(m) / edgeTop(m) / edgeBottom(m) — край видимой области за вычетом выреза ± отступ m;
 *   pin(scene, obj, ax, dx, ay?, dy?) — привязать объект к краю: x = edge(ax)+dx (ax: 'left'|'right'|'center'|null),
 *                               y — аналогично ('top'|'bottom'|'center'|null); пересчитывается при смене размера;
 *   pinCorner(scene, obj, ax, dx, ay, dy, box, slide?, followers?) — pin с угловым отступом телефона (v0.9.1):
 *                               объект не заходит под скругление угла радиусом CORNER_RADIUS_CSS (40 CSS-px);
 *                               включается только там, где вызван (на 16:10 = pin); cornerShift() — сам сдвиг;
 *   onViewportChange(scene, cb) — колбэк при смене размера (снимается на shutdown сцены);
 *   fitView(scene, obj)       — растянуть объект (виньетка, затемнение) ровно на видимую область, с пересчётом;
 *   fullRect(scene, color, a) — прямоугольник на всю VIEW_MAX (модальные подложки, затемнения; origin 0);
 *   textResolution()          — resolution для Phaser.Text под текущий буфер;
 *   screenCenterX()           — середина экрана в координатах указателя (pointer.x), для «лево/право» касаний.
 */

export const SAFE_W = 640;
export const SAFE_H = 400;
/** Потолок буфера по меньшей стороне (физ. px). 1600 = 400 × 4: планшет 1280×800@2 рисуется с целым зумом 4. */
export const MAX_BUFFER_SIDE = 1600;
/**
 * Максимально видимая область в логических px (соотношение до 3:1 по ширине и до 4:3 по высоте).
 * Фоны рисуются до этих границ один раз — смена размера/полноэкранный режим их не ломает.
 */
export const VIEW_MAX = BLEED;

export interface Insets { left: number; top: number; right: number; bottom: number }

export interface Viewport {
  /** CSS-размер окна. */
  cssW: number;
  cssH: number;
  /** Действующий DPR (после потолка буфера и ?dpr=). */
  dpr: number;
  /** Буфер канваса, физ. px. */
  bufW: number;
  bufH: number;
  /** Буферных px на логический px. */
  zoom: number;
  /** Положение логической точки (0,0) в буфере, px. */
  originX: number;
  originY: number;
  /** Видимая область в логических px (left может быть < 0, right > 640). */
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  /** Safe-area (вырезы, скругления, полоска «домой») — в логических px от края видимой области. */
  inset: Insets;
}

const params = new URLSearchParams(location.search);
const qaDpr = Number(params.get('dpr'));
const qaCap = Number(params.get('cap'));
const qaInsets = (params.get('insets') ?? '').split(',').map(Number);
const adaptive = !(qaDpr > 0) && params.get('adapt') !== '0';
/** Потолок DPR от адаптации по частоте кадров. */
let dprLimit = Infinity;

let probe: HTMLDivElement | null = null;
/** env(safe-area-inset-*) в CSS-px (через невидимый div с padding). */
function cssInsets(): Insets {
  if (qaInsets.length === 4 && qaInsets.every((n) => Number.isFinite(n))) {
    const [left, top, right, bottom] = qaInsets;
    return { left, top, right, bottom };
  }
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;'
      + 'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
    document.body.appendChild(probe);
  }
  const cs = getComputedStyle(probe);
  const n = (v: string) => parseFloat(v) || 0;
  return { left: n(cs.paddingLeft), top: n(cs.paddingTop), right: n(cs.paddingRight), bottom: n(cs.paddingBottom) };
}

function measure(): Viewport {
  const cssW = Math.max(1, window.innerWidth);
  const cssH = Math.max(1, window.innerHeight);
  const cap = qaCap > 0 ? qaCap : MAX_BUFFER_SIDE;
  const rawDpr = qaDpr > 0 ? qaDpr : window.devicePixelRatio || 1;
  const dpr = Math.max(Math.min(1, rawDpr), Math.min(rawDpr, cap / Math.min(cssW, cssH), dprLimit));
  const bufW = Math.round(cssW * dpr);
  const bufH = Math.round(cssH * dpr);
  const ci = cssInsets();
  const bi = { left: ci.left * dpr, top: ci.top * dpr, right: ci.right * dpr, bottom: ci.bottom * dpr };
  const availW = Math.max(1, bufW - bi.left - bi.right);
  const availH = Math.max(1, bufH - bi.top - bi.bottom);
  let zoom = Math.min(availW / SAFE_W, availH / SAFE_H);
  // Ровно 1 — вырожденный случай для origin камеры (см. applyCamera): сдвигаем на неразличимую долю
  if (Math.abs(zoom - 1) < 1e-4) zoom = 1.0001;
  const originX = Math.round(bi.left + (availW - SAFE_W * zoom) / 2);
  const originY = Math.round(bi.top + (availH - SAFE_H * zoom) / 2);
  const left = -originX / zoom;
  const top = -originY / zoom;
  const right = (bufW - originX) / zoom;
  const bottom = (bufH - originY) / zoom;
  return {
    cssW, cssH, dpr, bufW, bufH, zoom, originX, originY,
    left, top, right, bottom, width: right - left, height: bottom - top,
    inset: { left: bi.left / zoom, top: bi.top / zoom, right: bi.right / zoom, bottom: bi.bottom / zoom },
  };
}

let state: Viewport = measure();
let generation = 1;

export function vp(): Readonly<Viewport> {
  return state;
}

/** Размер буфера для конфигурации Phaser.Game (до создания игры). */
export function initialBufferSize(): { width: number; height: number } {
  state = measure();
  return { width: state.bufW, height: state.bufH };
}

export const edgeLeft = (m = 0): number => state.left + state.inset.left + m;
export const edgeRight = (m = 0): number => state.right - state.inset.right - m;
export const edgeTop = (m = 0): number => state.top + state.inset.top + m;
export const edgeBottom = (m = 0): number => state.bottom - state.inset.bottom - m;

/** resolution для Phaser.Text: буферных px на логический (дробный допустим; ≥ 1). */
export function textResolution(): number {
  return Math.max(1, state.zoom);
}

/** Середина экрана в координатах pointer.x / pointer.y (буферные px). */
export function screenCenterX(): number {
  return state.bufW / 2;
}

/**
 * Камера сцены: размер = буфер, зум, origin так, что логическая (0,0) попадает в (originX, originY) буфера
 * при scrollX = scrollY = 0 — для любых scrollFactor. Прокрутка (scrollX) — в логических px.
 */
const applied = new WeakMap<Phaser.Cameras.Scene2D.Camera, number>();
export function applyCamera(cam: Phaser.Cameras.Scene2D.Camera): void {
  const s = state;
  cam.setSize(s.bufW, s.bufH);
  cam.setZoom(s.zoom);
  cam.setOrigin(s.originX / (1 - s.zoom) / s.bufW, s.originY / (1 - s.zoom) / s.bufH);
  applied.set(cam, generation);
}

type Anchor = 'left' | 'right' | 'center' | 'top' | 'bottom' | null;
interface Pin { obj: { x: number; y: number; scene?: Phaser.Scene; active?: boolean }; ax: Anchor; dx: number; ay: Anchor; dy: number }
const listeners = new Map<Phaser.Scene, Set<() => void>>();

function anchorX(a: Anchor, d: number): number {
  return a === 'left' ? edgeLeft(d) : a === 'right' ? edgeRight(d) : SAFE_W / 2 + d;
}
function anchorY(a: Anchor, d: number): number {
  return a === 'top' ? edgeTop(d) : a === 'bottom' ? edgeBottom(d) : SAFE_H / 2 + d;
}

/** Колбэк при смене размера экрана; снимается сам на shutdown сцены. Возвращает функцию отписки. */
export function onViewportChange(scene: Phaser.Scene, cb: () => void): () => void {
  let set = listeners.get(scene);
  if (!set) {
    const s = new Set<() => void>();
    listeners.set(scene, s);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => listeners.delete(scene));
    set = s;
  }
  set.add(cb);
  return () => set.delete(cb);
}

/**
 * Привязка объекта к краю видимой области (с учётом выреза). dx/dy — отступ внутрь экрана
 * (для 'right'/'bottom' положительный dx сдвигает влево/вверх). ax/ay = null — координата не меняется.
 */
export function pin<T extends { x: number; y: number; active?: boolean }>(scene: Phaser.Scene, obj: T, ax: Anchor, dx = 0, ay: Anchor = null, dy = 0): T {
  const p: Pin = { obj, ax, dx, ay, dy };
  const place = () => {
    if (p.obj.active === false) return;
    if (p.ax) p.obj.x = anchorX(p.ax, p.dx);
    if (p.ay) p.obj.y = anchorY(p.ay, p.dy);
  };
  place();
  onViewportChange(scene, place);
  return obj;
}

// ------------------------------------------------------------------ углы телефона (v0.9.1, RE-2)

/** Радиус скругления углов экрана телефона, CSS-px. Safe-area скругление не сообщает — задаём явно. */
export const CORNER_RADIUS_CSS = 40;
/** Экран не уже этого соотношения сторон считается телефонным (19.5:9 ≈ 2.17); планшет 16:10 = 1.6 — без углового отступа. */
export const PHONE_ASPECT = 1.9;
/** Запас от дуги скругления, логических px. */
const CORNER_MARGIN = 3;

/** Телефонная форма экрана (по CSS-размеру окна). */
export function isPhoneShape(): boolean {
  const s = state;
  return Math.max(s.cssW, s.cssH) / Math.min(s.cssW, s.cssH) >= PHONE_ASPECT;
}

/** Радиус скругления угла в логических px (0 — не телефон: угловой отступ не нужен). */
export function cornerRadius(): number {
  if (!isPhoneShape()) return 0;
  return CORNER_RADIUS_CSS * (state.bufW / state.cssW) / state.zoom;
}

/**
 * Минимальный зазор по одной оси, при котором прямоугольник не заходит под четверть круга скругления.
 * gap — зазор от физического края экрана по этой оси, other — по другой оси (логические px).
 */
function clearGap(gap: number, other: number, r: number): number {
  if (r <= 0 || other >= r || gap >= r) return gap;
  const o = Math.max(0, other);
  const need = r - Math.sqrt(r * r - (r - o) * (r - o)) + CORNER_MARGIN;
  return Math.max(gap, Math.min(r, need));
}

/** Прямоугольник объекта относительно его (x, y), логические px: x+l … x+r, y+t … y+b. */
export interface Box { l: number; r: number; t: number; b: number }

/**
 * Сдвиг внутрь экрана (≥ 0, логические px) по оси `slide`, чтобы прямоугольник у угла (sx, sy) целиком
 * вышел из-под маски скругления. Зазоры считаются от физического края экрана (вырез safe-area уже даёт зазор).
 * На планшете (не телефонная форма) — всегда 0.
 */
export function cornerShift(sx: 'left' | 'right', sy: 'top' | 'bottom', x0: number, x1: number, y0: number, y1: number, slide: 'x' | 'y' = 'x'): number {
  const r = cornerRadius();
  if (r <= 0) return 0;
  const s = state;
  const gx = sx === 'right' ? s.right - x1 : x0 - s.left;
  const gy = sy === 'top' ? y0 - s.top : s.bottom - y1;
  return slide === 'x' ? clearGap(gx, gy, r) - gx : clearGap(gy, gx, r) - gy;
}

/**
 * Как `pin`, но с угловым отступом (явный, только где вызван — `topBar`, метка билда): объект встаёт как
 * pin(ax, dx, ay, dy), а на телефоне сдвигается вдоль `slide` так, чтобы прямоугольник `box` не заходил
 * под скругление угла (ax, ay) радиусом CORNER_RADIUS_CSS. dy = null — y не меняется (угол всё равно ay).
 * followers — объекты той же группы (pin по своей dx), получают тот же сдвиг.
 * На 16:10 результат совпадает с pin(...) побайтно.
 */
export function pinCorner<T extends { x: number; y: number; active?: boolean }>(
  scene: Phaser.Scene, obj: T, ax: 'left' | 'right', dx: number, ay: 'top' | 'bottom', dy: number | null, box: Box,
  slide: 'x' | 'y' = 'x', followers: { obj: { x: number; y: number; active?: boolean }; dx: number }[] = [],
): T {
  const y0 = obj.y;
  const fy0 = followers.map((f) => f.obj.y);
  const place = () => {
    if (obj.active === false) return;
    const x = anchorX(ax, dx);
    const y = dy === null ? y0 : anchorY(ay, dy);
    const shift = cornerShift(ax, ay, x + box.l, x + box.r, y + box.t, y + box.b, slide);
    const sxSign = ax === 'right' ? -1 : 1;
    const sySign = ay === 'bottom' ? -1 : 1;
    obj.x = slide === 'x' ? x + sxSign * shift : x;
    obj.y = slide === 'y' ? y + sySign * shift : y;
    followers.forEach((f, i) => {
      if (f.obj.active === false) return;
      f.obj.x = anchorX(ax, f.dx) + (slide === 'x' ? sxSign * shift : 0);
      if (slide === 'y') f.obj.y = fy0[i] + sySign * shift;
    });
  };
  place();
  onViewportChange(scene, place);
  return obj;
}

/** Растянуть объект ровно на видимую область (виньетка — тёмные края у краёв экрана, а не у краёв 640×400). */
export function fitView<T extends Phaser.GameObjects.Components.Transform & Phaser.GameObjects.Components.Size & Phaser.GameObjects.Components.Origin>(scene: Phaser.Scene, obj: T): T {
  const place = () => {
    obj.setOrigin(0).setPosition(state.left, state.top);
    obj.setDisplaySize(state.width, state.height);
  };
  place();
  onViewportChange(scene, place);
  return obj;
}

/** Прямоугольник на всю максимально видимую область (затемнения, модальные подложки). Origin (0, 0). */
export function fullRect(scene: Phaser.Scene, color: number, alpha = 1): Phaser.GameObjects.Rectangle {
  return scene.add.rectangle(VIEW_MAX.left, VIEW_MAX.top, VIEW_MAX.right - VIEW_MAX.left, VIEW_MAX.bottom - VIEW_MAX.top, color, alpha).setOrigin(0);
}

let pending = 0;
function update(game: Phaser.Game): void {
  pending = 0;
  const next = measure();
  const same = next.bufW === state.bufW && next.bufH === state.bufH && next.zoom === state.zoom
    && next.originX === state.originX && next.originY === state.originY;
  if (same) return;
  state = next;
  generation++;
  game.scale.resize(state.bufW, state.bufH);
  game.scale.refresh();
  for (const set of listeners.values()) for (const cb of [...set]) cb();
}

/** Снижение DPR буфера, если кадр стабильно дольше 28 мс (см. шапку). */
function watchFrameRate(game: Phaser.Game): void {
  const WINDOW = 4000;
  const SLOW = 28;
  let samples: number[] = [];
  let last = 0;
  let windowStart = performance.now() + 3000; // первые секунды — загрузка и генерация текстур
  game.events.on(Phaser.Core.Events.POST_RENDER, () => {
    const now = performance.now();
    const dt = now - last;
    last = now;
    if (now < windowStart || document.hidden || dt > 500) return;
    samples.push(dt);
    if (now - windowStart < WINDOW) return;
    const sorted = samples.sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
    samples = [];
    windowStart = now;
    if (sorted.length < 20 || median <= SLOW || state.dpr <= 1.01) return;
    dprLimit = Math.max(1, state.dpr * 0.75);
    console.info(`[viewport] медиана кадра ${median.toFixed(1)} мс → DPR буфера ${dprLimit.toFixed(2)}`);
    windowStart = now + 2000;
    update(game);
  });
}

/** Подключить к игре: ресайз буфера по окну, камеры всех активных сцен — под текущий viewport. */
export function installViewport(game: Phaser.Game): void {
  const schedule = () => {
    if (pending) return;
    pending = requestAnimationFrame(() => update(game));
    // Android/iOS иногда сообщают размер до окончания поворота/входа в полный экран — перепроверяем
    window.setTimeout(() => update(game), 350);
  };
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  document.addEventListener('fullscreenchange', schedule);
  document.addEventListener('webkitfullscreenchange', schedule);
  window.visualViewport?.addEventListener('resize', schedule);
  if (adaptive) watchFrameRate(game);
  game.events.on(Phaser.Core.Events.PRE_RENDER, () => {
    for (const scene of game.scene.getScenes(true)) {
      const cam = scene.cameras?.main;
      if (cam && applied.get(cam) !== generation) applyCamera(cam);
    }
  });
  update(game);
}
