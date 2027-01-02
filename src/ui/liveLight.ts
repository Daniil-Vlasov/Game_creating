import Phaser from 'phaser';
import { FOCUS, VH, VW, type Board, type CamAt } from '../visual/vistaArt';
import { BLEED } from '../visual/scenery';
import { GROUNDS, HEAD, Single, TAIL, smoothReady, softFilter } from './smooth';

/**
 * Живой свет (0.16.4, образец: владелец выбрал «крупный пиксель, но живой свет: рисунки прежние, добавить тени, свет, туман»).
 * Рисунок не меняется, свет считается поверх него в тех же крупных пикселях: фонарь героя освещает колонны и пол, колонны и герой
 * бросают тени, внизу ползет туман. В бою - кромка света на герое и враге, их тени на земле, лучи луны, туман, дрожь фонарей.
 */
const OCC = 12, ADD = Phaser.BlendModes.ADD;
const NOISE = `uniform float uTime;
float h2(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.1 + 7.3) * 0.3 + vn(p * 4.3 + 3.1) * 0.15; }`;
const LAMP = `uniform vec4 uLamp; uniform float uPower; uniform vec4 uOcc[${OCC}];
float shade(vec2 P) { float k = 1.0; vec2 a = uLamp.xz, ab = P - a; float q = dot(ab, ab) + 1e-4; for (int i = 0; i < ${OCC}; i++) { vec4 o = uOcc[i]; if (o.z <= 0.0 || length(P - o.xy) < o.z + 0.15) continue; float t = clamp(dot(o.xy - a, ab) / q, 0.0, 1.0), d = length(a + ab * t - o.xy), w = 0.05 + 0.28 * (1.0 - t); k *= smoothstep(o.z - w, o.z + w, d); } return k; }
float fall(float d) { return smoothstep(17.0, 6.0, d) / (1.0 + d * d / 13.0); }
const vec3 WARM = vec3(1.0, 0.55, 0.2);
vec3 warmed(vec3 c) { return mix(c, vec3(dot(c, vec3(0.34, 0.5, 0.16))), 0.7) * WARM * 1.35; }
float soft(float x) { return 2.3 * (1.0 - exp(-x / 2.3)); }`;
const BOARD = `${HEAD}\n${NOISE}\n${LAMP}
uniform vec4 uBoard; uniform vec4 uForm;
void main() {
  vec4 texture = look(outTexCoord * uSize); vec2 c = (floor(outTexCoord * uSize) + 0.5) / uSize;
  float x = (c.x - 0.5) * uBoard.z, y = uForm.x + (1.0 - c.y) * uBoard.w, s = clamp(x / uForm.y, -1.0, 1.0), nz = sqrt(1.0 - s * s);
  vec3 n = uForm.z > 0.5 ? vec3(s, 0.0, -nz) : vec3(s * 0.5, 0.25, -0.83), P = vec3(uBoard.x + x, y, uBoard.y - uForm.y * nz * uForm.z), l = vec3(uLamp.x, uLamp.y, uLamp.z) - P; float d = length(l);
  vec3 amb = mix(vec3(0.3, 0.37, 0.54), vec3(1.0), smoothstep(8.0, 46.0, uBoard.y)); amb *= 0.72 + 0.28 * smoothstep(0.0, 1.1, y);
  float lit = d < 17.0 ? uPower * fall(d) * (0.12 + 0.88 * max(0.0, dot(n, l / d))) * shade(P.xz) * mix(1.0, 0.12, smoothstep(0.5, 3.2, y)) : 0.0; lit = soft(lit);
  texture.rgb = texture.rgb * amb + warmed(texture.rgb) * lit; ${TAIL}`;
const HERO = `${HEAD}\n${NOISE}\n${LAMP}
uniform vec4 uForm;
void main() {
  vec2 p = outTexCoord * uSize; vec4 texture = look(p); vec2 c = floor(p) + 0.5, l = uForm.xy - c / uSize; l.x *= uSize.x / uSize.y; float d = length(l); vec2 to = l / max(d, 1e-3);
  float edge = texture.a * (1.0 - texture2D(uMainSampler, (c + to * 2.5) / uSize).a), near = 1.0 / (1.0 + d * d * 26.0);
  texture.rgb *= vec3(0.5, 0.58, 0.74) + WARM * uPower * near * 0.45; texture.rgb += WARM * texture.a * edge * uPower * near * 0.3; ${TAIL}`;
const FLOOR = `${HEAD}\n${NOISE}\n${LAMP}
uniform vec3 uCam; uniform vec4 uFrom; uniform vec4 uRect;
void main() {
  vec2 at = uRect.xy + outTexCoord * uRect.zw; float s = (at.y - uCam.x) / uCam.y; if (s <= 0.5) discard;
  float d = ${FOCUS.toFixed(1)} / s - uCam.z + uFrom.z; if (d <= 0.05) discard;
  float t = ${FOCUS.toFixed(1)} / d; vec2 p = vec2(320.0 + (at.x - 320.0) / s * t, uFrom.x + uFrom.y * t) - uRect.xy;
  vec2 e = min(p, uRect.zw - p); if (min(e.x, e.y) < 0.0) discard;
  float edge = uFrom.w > 0.0 ? smoothstep(0.0, uFrom.w, min(e.x, uRect.w - p.y)) : 1.0;
  vec4 texture = look(p * uSize / uRect.zw) * edge;
  vec2 c = floor(p) + 0.5 + uRect.xy; float sc = (c.y - uFrom.x) / uFrom.y; vec2 w = vec2((c.x - 320.0) / sc, ${FOCUS.toFixed(1)} / sc - uFrom.z);
  float r = length(vec3(w.x - uLamp.x, uLamp.y, w.y - uLamp.z)), ao = 1.0; for (int i = 0; i < ${OCC}; i++) { vec4 o = uOcc[i]; if (o.z > 0.0) ao *= 0.45 + 0.55 * smoothstep(0.0, 1.1, length(w - o.xy) - o.z * 0.9); }
  vec3 amb = mix(vec3(0.3, 0.37, 0.54), vec3(1.0), smoothstep(8.0, 46.0, w.y)) * ao;
  float lit = r < 17.0 ? uPower * smoothstep(15.0, 5.0, r) / (1.0 + r * r / 2.6) * (0.35 + 0.65 * uLamp.y / r) * 2.4 * shade(w) : 0.0; lit = soft(lit);
  texture.rgb = texture.rgb * amb + warmed(texture.rgb) * lit; ${TAIL}`;
/** Туман лежит в воздухе листами: плывет, внизу гуще, у фонаря теплый. */
const MIST = `${HEAD}\n${NOISE}\n${LAMP}
uniform vec4 uBoard; uniform vec4 uForm;
void main() {
  float x = uBoard.x + (outTexCoord.x - 0.5) * uBoard.z, y = (1.0 - outTexCoord.y) * uBoard.w; vec2 q = floor(vec2(x, y) * 26.0) / 26.0;
  float n = fbm(vec2(q.x * 0.42 + uTime * 0.11 + uBoard.y * 3.7, q.y * 1.1 - uTime * 0.05 + uBoard.y)), up = 1.0 - y / uBoard.w, side = smoothstep(0.0, 0.12, outTexCoord.x) * smoothstep(1.0, 0.88, outTexCoord.x);
  float a = smoothstep(0.34, 0.86, n + up * 0.2) * up * smoothstep(1.0, 0.45, up) * 1.9 * side * outTint.a, d = length(vec3(x, y, uBoard.y) - uLamp.xyz);
  gl_FragColor = vec4((vec3(0.46, 0.58, 0.7) * outTint.bgr * 1.15 + WARM * uPower * fall(d) * 0.3) * a, a); }`;
/** Луч из пролома: пыль в нем движется. */
const RAY = `${HEAD}\n${NOISE}
void main() { vec4 texture = look(outTexCoord * uSize); float k = 0.55 + 0.9 * vn(vec2(outTexCoord.x * 9.0 - outTexCoord.y * 2.0, uTime * 0.16)) * (0.5 + vn(vec2(outTexCoord.x * 26.0, outTexCoord.y * 14.0 - uTime * 0.22))); texture *= k; ${TAIL}`;

interface Form { x: number; z: number; w: number; h: number; y: number; r: number; round: number }
const FORMS = new WeakMap<Phaser.GameObjects.GameObject, Form>();
/** Свет этой сцены: где фонарь (мир в ростах героя), сила, время, кто бросает тень. */
export const sun = { lamp: [0.4, 0.62, -0.05] as [number, number, number], power: 0, time: 0, occ: new Float32Array(OCC * 4) };

class Lit extends Single {
  override onBind(go?: Phaser.GameObjects.GameObject): this {
    const img = go as Phaser.GameObjects.Image | undefined; if (!img?.frame) return this;
    this.flush(); const src = img.frame.source, g = GROUNDS.get(img), f = FORMS.get(img);
    this.set2f('uSize', src.width, src.height); this.set1f('uTime', sun.time); this.set1f('uPower', sun.power); this.set4f('uLamp', sun.lamp[0], sun.lamp[1], sun.lamp[2], 0); this.set4fv('uOcc', sun.occ.slice());
    if (g) { this.set3f('uCam', g.cam.hy, g.cam.cam, g.cam.c); this.set4f('uFrom', g.from.hy, g.from.cam, g.from.c, g.soft); this.set4f('uRect', BLEED.left, BLEED.top, VW, VH); }
    if (f) { this.set4f('uBoard', f.x, f.z, f.w, f.h); this.set4f('uForm', f.y, f.r, f.round, 0); }
    return this;
  }
}
const PIPES: Record<string, string> = { LitBoard: BOARD, LitHero: HERO, LitFloor: FLOOR, LitMist: MIST, LitRay: RAY };
export function lightReady(scene: Phaser.Scene): boolean {
  if (!smoothReady(scene)) return false; const r = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  for (const k of Object.keys(PIPES)) if (!r.pipelines.has(k)) r.pipelines.add(k, new Lit(scene.game, k, PIPES[k]));
  return true;
}
const into = (img: Phaser.GameObjects.Image, pipe: string, f?: Form): void => { softFilter(img); if (f) FORMS.set(img, f); img.setPipeline(pipe); };

/** Кто бросает тень: ближние колонны, обломки и сам герой. */
export function occluders(list: readonly Board[]): void {
  const near = list.filter((b) => /^(col|drum|rub)/.test(b.tex) && b.z > -6 && b.z < 14 && Math.abs(b.x) < 13).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, OCC - 1);
  sun.occ.fill(0); sun.occ.set([0, 0, 0.17, 0]); near.forEach((b, i) => sun.occ.set([b.x, b.z, b.tex.startsWith('col') ? 0.97 : 0.55, 0], (i + 1) * 4));
}
/** Щит мира освещен фонарем; колонна круглая, остальное почти плоское. */
export function litBoard(img: Phaser.GameObjects.Image, b: Board): void {
  const w = b.wide ?? (img.width / img.height) * b.h;
  if (b.tex === 'ray') return into(img, 'LitRay');
  if (b.z < 48) into(img, 'LitBoard', { x: b.x, z: b.z, w, h: b.h, y: b.y ?? 0, r: b.tex.startsWith('col') ? 0.97 : w / 2, round: b.tex.startsWith('col') ? 1 : 0 });
}
export const litHero = (img: Phaser.GameObjects.Image, lampU: number, lampV: number): void => into(img, 'LitHero', { x: 0, z: 0, w: 1, h: 1, y: lampU, r: lampV, round: 0 });
export const litFloor = (img: Phaser.GameObjects.Image): void => { img.setPipeline('LitFloor'); };
/** Листы тумана: щиты без рисунка. */
export const MISTS: readonly Board[] = [[1.6, 1.1, 0.24], [5, 1.3, 0.34], [9, 1.7, 0.45], [13.5, 2.1, 0.6], [21, 2.8, 0.6]].map(([z, h, alpha]) => ({ tex: 'fog', x: 0, z, h, wide: 26 + Math.max(0, z) * 2.4, alpha }));
export const litMist = (img: Phaser.GameObjects.Image, b: Board): void => into(img, 'LitMist', { x: b.x, z: b.z, w: b.wide!, h: b.h, y: 0, r: 1, round: 0 });
export type { CamAt };

// ------------------------------------------------------------------ бой

const LAMPS = 8;
/** Карта света поля: умножает то, что уже нарисовано (0 темнее, 0.5 как было, 1 вдвое светлее). */
const FIELD = `${HEAD}\n${NOISE}
uniform vec4 uRect; uniform vec4 uL[${LAMPS}]; uniform vec3 uBand; uniform vec3 uAmb;
void main() {
  vec2 at = floor(uRect.xy + outTexCoord * uRect.zw) + 0.5; float k = clamp((at.y - uBand.x) / (uBand.y - uBand.x), 0.0, 1.0), land = smoothstep(uBand.x - 6.0, uBand.x + 8.0, at.y);
  vec3 c = mix(vec3(0.5), uAmb * mix(0.46, 0.27, k), land) * (1.0 + land * (fbm(vec2(at.x / 90.0 + uTime * 0.05, at.y / 24.0)) - 0.5) * 0.3);
  for (int i = 0; i < ${LAMPS}; i++) { vec4 l = uL[i]; if (l.w <= 0.0) continue; vec2 g = vec2(at.x - l.x, (at.y - l.y) * 2.7) / l.z; float d = dot(g, g); c += vec3(1.0, 0.6, 0.28) * l.w * land * smoothstep(5.0, 0.5, d) / (1.0 + d * 2.2); }
  gl_FragColor = vec4(min(c, vec3(0.98)), 1.0); }`;
/** Тень на земле: силуэт ложится вдоль света, дальше от ног - мягче. uForm: наклон, темнота. */
const CAST = `${HEAD}
uniform vec4 uForm;
float a(vec2 p) { if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 0.0; return texture2D(uMainSampler, p).a; }
void main() { float far = 1.0 - outTexCoord.y; vec2 p = vec2((outTexCoord.x - 0.5) * 4.0 + 0.5 - uForm.x * far, outTexCoord.y); float w = 0.012 + far * 0.05;
  float s = a(p) * 0.3 + (a(p + vec2(w, 0.0)) + a(p - vec2(w, 0.0))) * 0.2 + (a(p + vec2(0.0, w)) + a(p - vec2(0.0, w))) * 0.15; gl_FragColor = vec4(0.01, 0.01, 0.05, 1.0) * s * uForm.y * (1.0 - far * 0.75) * outTint.a; }`;
/** Кромка: теплая со стороны фонаря, холодная сверху от неба. uForm: фонарь в долях рисунка, толщина кромки в точках, сила. */
const EDGE = `${HEAD}
uniform vec4 uForm; uniform float uPower; uniform vec3 uAmb;
void main() { vec2 p = outTexCoord * uSize, c = floor(p) + 0.5; vec4 texture = texture2D(uMainSampler, outTexCoord); vec2 l = uForm.xy - c / uSize; l.x *= uSize.x / uSize.y; float d = length(l); vec2 to = l / max(d, 1e-3);
  float near = 1.0 / (1.0 + d * d * 5.0), e = texture.a - texture2D(uMainSampler, (c + to * uForm.z) / uSize).a * texture.a, t = texture.a - texture2D(uMainSampler, (c + vec2(0.4, -1.0) * uForm.z) / uSize).a * texture.a;
  vec3 g = mix(texture.rgb, vec3(dot(texture.rgb, vec3(0.34, 0.5, 0.16))), 0.55); texture.rgb = texture.rgb * uAmb + g * vec3(1.0, 0.58, 0.24) * uPower * near * uForm.w + vec3(1.0, 0.58, 0.24) * e * uPower * near * 0.55 * uForm.w + vec3(0.34, 0.46, 0.72) * t * 0.5; ${TAIL}`;
/** Лучи луны сквозь облака. uForm: откуда, в долях. */
const BEAMS = `${HEAD}\n${NOISE}
uniform vec4 uForm;
void main() { vec2 v = outTexCoord - uForm.xy; v.x *= uForm.z; float r = length(v), q = atan(v.x, max(v.y, 1e-3)); float n = vn(vec2(q * 7.0 + uTime * 0.03, uTime * 0.05)) * vn(vec2(q * 17.0 - uTime * 0.05, 4.0)); 
  float a = smoothstep(0.12, 0.6, n) * smoothstep(1.35, 0.15, r) * smoothstep(0.03, 0.16, r) * smoothstep(0.0, 0.1, v.y) * outTint.a; gl_FragColor = vec4(outTint.bgr * a, a * 0.3); }`;

export interface FieldLamp { x: number; y: number; r: number; p: number }
interface Field { rect: [number, number, number, number]; band: [number, number]; amb: [number, number, number]; lamps: FieldLamp[] }
let field: Field | null = null;
class Scenic extends Single {
  override onBind(go?: Phaser.GameObjects.GameObject): this {
    const img = go as Phaser.GameObjects.Image | undefined; if (!img?.frame) return this;
    this.flush(); const src = img.frame.source, f = FORMS.get(img);
    this.set2f('uSize', src.width, src.height); this.set1f('uTime', sun.time); this.set1f('uPower', sun.power);
    if (field) { this.set3f('uAmb', ...field.amb); if (this.name === 'LitField') { this.set4f('uRect', ...field.rect); this.set3f('uBand', field.band[0], field.band[1], 0); const a = new Float32Array(LAMPS * 4); field.lamps.slice(0, LAMPS).forEach((l, i) => a.set([l.x, l.y, l.r, l.p * (0.92 + Math.sin(sun.time * 7 + i * 2.1) * 0.05 + Math.sin(sun.time * 17 + i) * 0.03)], i * 4)); this.set4fv('uL', a); } }
    if (f) this.set4f('uForm', f.x, f.z, f.w, f.h);
    return this;
  }
}
const SCENIC: Record<string, string> = { LitField: FIELD, LitCast: CAST, LitEdge: EDGE, LitBeams: BEAMS };
let twice = -1;
const NEAR = { z: 0, y: 0, r: 1, round: 0 };

/**
 * Живой свет в бою. Зовется сразу после фона; attach - когда герой и враг уже стоят. Ложится на любой фон: рисунки не трогает.
 * moon - откуда светит небо.
 */
export function battleLight(scene: Phaser.Scene, o: { view: { left: number; right: number; top: number }; bottom: number; horizon: number; lamps: { x: number; y: number }[]; moon: { x: number; y: number }; lamp: { x: number; y: number }; amb: [number, number, number]; sky: number; fog: number; night: boolean }): { attach: (hero: Phaser.GameObjects.Image, foe: Phaser.GameObjects.Image, foeY: number) => void } | null {
  if (!lightReady(scene)) return null;
  const r = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer, gl = r.gl;
  for (const k of Object.keys(SCENIC)) if (!r.pipelines.has(k)) r.pipelines.add(k, new Scenic(scene.game, k, SCENIC[k]));
  if (twice < 0) twice = r.addBlendMode([gl.DST_COLOR, gl.SRC_COLOR], gl.FUNC_ADD);
  const L = BLEED.left, T = BLEED.top, BW = BLEED.right - L, H = o.bottom - T, quad = (x: number, y: number, w: number, h: number): Phaser.GameObjects.Image => scene.add.image(x, y, 'px').setOrigin(0).setDisplaySize(w, h);
  field = { rect: [L, T, BW, H], band: [o.horizon, o.bottom], amb: o.amb, lamps: [{ x: o.lamp.x + 14, y: o.lamp.y + 14, r: 130, p: 0.56 }, ...o.lamps.map((l) => ({ x: l.x, y: l.y + 30, r: 66, p: 0.5 }))] };
  quad(L, T, BW, H).setPipeline('LitField').setBlendMode(twice);
  const beams = quad(L, T, BW, H).setTint(o.sky).setAlpha(o.night ? 0.07 : 0.26).setBlendMode(ADD).setPipeline('LitBeams'); FORMS.set(beams, { ...NEAR, x: (o.moon.x - L) / BW, z: (o.moon.y - T) / H, w: BW / H, h: 0 });
  // туман листами над полем: дальний, средний; ближний - перед врагом
  const mist = (y: number, h: number, z: number, alpha: number): Phaser.GameObjects.Image => { const m = quad(L, y - h, BW, h).setTint(o.fog).setAlpha(alpha).setPipeline('LitMist'); FORMS.set(m, { x: (320 + L) / 2 / 40, z, w: BW / 40, h: h / 30, y: 0, r: 1, round: 0 }); return m; };
  mist(o.horizon + 16, 30, 6, 0.42); mist(o.horizon + 46, 34, 3.4, 0.3);
  const cast = (k: number, dark: number): Phaser.GameObjects.Image => { const c = scene.add.image(0, 0, 'px').setOrigin(0.5, 1).setPipeline('LitCast'); FORMS.set(c, { ...NEAR, x: k, z: dark, w: 0, h: 0 }); return c; };
  const foeCast = cast(0.95, 0.6), heroCast = cast(-0.5, 0.9);
  sun.occ.fill(0); sun.lamp = [(o.lamp.x - 320) / 40, 0.6, 1]; sun.time = 0; sun.power = 1.6;
  let hero: Phaser.GameObjects.Image | null = null, foe: Phaser.GameObjects.Image | null = null, footY = 0;
  const follow = (c: Phaser.GameObjects.Image, s: Phaser.GameObjects.Image, y: number, flat: number): void => { const ok = s.active && s.visible && s.texture.frameTotal <= 2; c.setVisible(ok); if (!ok) return; if (c.texture !== s.texture) c.setTexture(s.texture.key); c.setPosition(s.x, y).setScale(Math.abs(s.scaleX) * 4, s.scaleY * flat).setAlpha(s.alpha); };
  const tick = (_t: number, dt: number): void => { sun.time += dt / 1000; sun.power = 1.6 * (1 + Math.sin(sun.time * 11) * 0.03 + Math.sin(sun.time * 4.7) * 0.05); if (foe) follow(foeCast, foe, footY, 0.3); if (hero) follow(heroCast, hero, o.bottom + 4, 0.3); };
  scene.events.on(Phaser.Scenes.Events.UPDATE, tick);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { scene.events.off(Phaser.Scenes.Events.UPDATE, tick); field = null; });
  return { attach: (h, f, y) => {
    hero = h; foe = f; footY = y; mist(o.bottom + 2, 40, 1.6, 0.1);
    const at = (s: Phaser.GameObjects.Image): [number, number] => [0.5 + (o.lamp.x - s.x) / s.displayWidth, 1 + (o.lamp.y - s.y) / s.displayHeight];
    const [hu, hv] = at(h), [fu] = at(f);
    for (const [s, u, v, px, k] of [[h, hu, hv, 2.5, 0.34], [f, Math.max(-0.5, fu), 0.72, 1, 0.9]] as const) { FORMS.set(s, { ...NEAR, x: u, z: v, w: px, h: k }); s.setPipeline('LitEdge'); }
  } };
}
