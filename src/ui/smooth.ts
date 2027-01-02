import Phaser from 'phaser';
import { FOCUS, VH, VW, type CamAt } from '../visual/vistaArt';
import { BLEED } from '../visual/scenery';

/**
 * Плавная картинка для сцен (0.16.3, владелец: «графика рвется, картинка дрожит»). Обычный спрайт встает на целую точку экрана, и при
 * медленном движении или отъезде пиксели рисунка прыгают. Здесь пиксель остается четким, но его край сглажен ровно на одну точку экрана,
 * а уменьшенный рисунок усредняется. Ground кладет нарисованный пол по перспективе для любого места камеры, без полос.
 */
export const HEAD = ['#extension GL_OES_standard_derivatives : enable', '#ifdef GL_FRAGMENT_PRECISION_HIGH', 'precision highp float;', '#else', 'precision mediump float;', '#endif',
  'uniform sampler2D uMainSampler; uniform vec2 uSize; varying vec2 outTexCoord; varying float outTintEffect; varying vec4 outTint;',
  // края пикселей - в одну точку экрана; четыре пробы, когда рисунок меньше экрана
  'vec4 tap(vec2 p, vec2 w) { vec2 q = p - 0.5, f = floor(q), r = clamp((q - f - 0.5) / w + 0.5, 0.0, 1.0); return texture2D(uMainSampler, (f + 0.5 + r) / uSize); }',
  'vec4 look(vec2 p) { vec2 a = dFdx(p), b = dFdy(p), w = clamp(abs(a) + abs(b), 1e-4, 1.0); if (max(length(a), length(b)) < 1.05) return tap(p, w); return (tap(p + a * 0.25 + b * 0.125, w) + tap(p - a * 0.25 - b * 0.125, w) + tap(p + a * 0.125 - b * 0.25, w) + tap(p - a * 0.125 + b * 0.25, w)) * 0.25; }'].join('\n');
export const TAIL = 'vec4 texel = vec4(outTint.bgr * outTint.a, outTint.a); vec4 color = texture * texel; if (outTintEffect == 1.0) color.rgb = mix(texture.rgb, outTint.bgr * outTint.a, texture.a); else if (outTintEffect == 2.0) color = texel; gl_FragColor = color; }';
const SMOOTH = `${HEAD}\nvoid main() { vec4 texture = look(outTexCoord * uSize); ${TAIL}`;
const GROUND = `${HEAD}
uniform vec3 uCam; uniform vec4 uFrom; uniform vec4 uRect;
void main() {
  vec2 at = uRect.xy + outTexCoord * uRect.zw; float s = (at.y - uCam.x) / uCam.y; if (s <= 0.5) discard;
  float d = ${FOCUS.toFixed(1)} / s - uCam.z + uFrom.z; if (d <= 0.05) discard;
  float t = ${FOCUS.toFixed(1)} / d; vec2 p = vec2(320.0 + (at.x - 320.0) / s * t, uFrom.x + uFrom.y * t) - uRect.xy;
  vec2 e = min(p, uRect.zw - p); if (min(e.x, e.y) < 0.0) discard;
  float edge = uFrom.w > 0.0 ? smoothstep(0.0, uFrom.w, min(e.x, uRect.w - p.y)) : 1.0;
  vec4 texture = look(p * uSize / uRect.zw) * edge; ${TAIL}`;
const VERT = ['precision highp float;', 'uniform mat4 uProjectionMatrix; attribute vec2 inPosition; attribute vec2 inTexCoord; attribute float inTexId; attribute float inTintEffect; attribute vec4 inTint;',
  'varying vec2 outTexCoord; varying float outTintEffect; varying vec4 outTint;', 'void main() { gl_Position = uProjectionMatrix * vec4(inPosition, 1.0, 1.0); outTexCoord = inTexCoord; outTint = inTint; outTintEffect = inTintEffect; }'].join('\n');

export interface Ground { cam: CamAt; from: CamAt; soft: number }
export const GROUNDS = new WeakMap<Phaser.GameObjects.GameObject, Ground>();

export class Single extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
  protected last: unknown = null;
  constructor(game: Phaser.Game, name: string, fragShader: string) { super({ game, name, fragShader, vertShader: VERT }); }
  onBind(go?: Phaser.GameObjects.GameObject): this {
    const img = go as Phaser.GameObjects.Image | undefined; if (!img?.frame) return this;
    const src = img.frame.source, g = GROUNDS.get(img), mark = g ? img : src;
    if (g || this.last !== mark) { this.flush(); this.last = mark; this.set2f('uSize', src.width, src.height); }
    if (g) { this.set3f('uCam', g.cam.hy, g.cam.cam, g.cam.c); this.set4f('uFrom', g.from.hy, g.from.cam, g.from.c, g.soft); this.set4f('uRect', BLEED.left, BLEED.top, VW, VH); }
    return this;
  }
  /** Другой конвейер менял числа программы - запомненное больше не верно. */
  bind(shader?: Phaser.Renderer.WebGL.WebGLShader): this { this.last = null; return super.bind(shader) as this; }
}

/** Есть ли на устройстве такой рисовальщик; нет - сцены идут по-старому. */
export function smoothReady(scene: Phaser.Scene): boolean {
  const r = scene.game.renderer; if (!(r instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return false;
  if (r.pipelines.has('Smooth')) return true;
  if (!(r.gl instanceof WebGLRenderingContext) || !r.gl.getExtension('OES_standard_derivatives')) return false;
  try { r.pipelines.add('Smooth', new Single(scene.game, 'Smooth', SMOOTH)); r.pipelines.add('Ground', new Single(scene.game, 'Ground', GROUND)); } catch { return false; }
  return true;
}
/** Картинки, у которых сейчас мягкий отбор точек: вне плавных сцен он размыл бы пиксели, поэтому после сцены возвращаем как было. */
const eased = new Set<Phaser.Textures.Texture>();
const soften = (img: Phaser.GameObjects.Image): void => { const t = img.texture; if (eased.has(t) || t.source[0].scaleMode === Phaser.Textures.FilterMode.LINEAR) return; eased.add(t); t.setFilter(Phaser.Textures.FilterMode.LINEAR); };
/** Картинка движется плавно. */
export function smooth<T extends Phaser.GameObjects.Image>(img: T): T { if (smoothReady(img.scene)) { soften(img); img.setPipeline('Smooth'); } return img; }
/** Пол: лист нарисован для камеры from, показан с камеры, которую дает placeGround. */
export const softFilter = soften;
export function groundSheet(img: Phaser.GameObjects.Image, from: CamAt, soft: number): Phaser.GameObjects.Image { soften(img); GROUNDS.set(img, { from, cam: from, soft }); return img.setOrigin(0).setPosition(BLEED.left, BLEED.top).setPipeline('Ground'); }
export const placeGround = (img: Phaser.GameObjects.Image, cam: CamAt): void => { GROUNDS.get(img)!.cam = cam; };

const SCENES = new WeakSet<Phaser.Scene>();
/** Вся сцена плавная: камера не округляет места, каждая картинка, что появится, получает гладкий край. */
export function smoothScene(scene: Phaser.Scene): () => void {
  if (SCENES.has(scene) || !smoothReady(scene)) return () => undefined;
  SCENES.add(scene);
  const cam = scene.cameras.main, was = cam.roundPixels; cam.setRoundPixels(false);
  const mine = new Set<Phaser.GameObjects.Image>();
  const walk = (o: Phaser.GameObjects.GameObject): void => {
    if (o instanceof Phaser.GameObjects.Container) o.list.forEach(walk);
    else if (o instanceof Phaser.GameObjects.Image && o.visible && o.texture.key !== 'glow') { if (o.pipeline === o.defaultPipeline) { smooth(o); mine.add(o); } else if (mine.has(o)) soften(o); }
  };
  const each = (): void => scene.children.list.forEach(walk);
  scene.events.on(Phaser.Scenes.Events.PRE_RENDER, each);
  let on = true; const off = (): void => { if (!on) return; on = false; SCENES.delete(scene); scene.events.off(Phaser.Scenes.Events.PRE_RENDER, each); if (scene.cameras?.main) scene.cameras.main.setRoundPixels(was); for (const o of mine) if (o.active) o.resetPipeline(); for (const t of eased) if (t.manager) t.setFilter(Phaser.Textures.FilterMode.NEAREST); eased.clear(); };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, off);
  return off;
}
