import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { profile } from '../core/save';
import { sceneSkip } from '../ui/sceneSkip';
import { VIEW_MAX, vp } from '../ui/viewport';
import { fadeTo, pinBuildLabel } from '../ui/widgets';
import { addCampFire, registerCampArt } from '../visual/campArt';
import { STAND_LAMP } from '../visual/heroLift';
import { FOCUS, LENS, ROAD_FIRE, ROAD_INN, VH, VW, type Board, type VistaKind, vistaArt } from '../visual/vistaArt';
import { tidyTextures } from '../visual/textureCare';

const ADD = Phaser.BlendModes.ADD;
interface Placed extends Board { img: Phaser.GameObjects.Image; ppu: number; levels: number; base: string }

/**
 * Отъезд камеры от головы героя (0.15.19, владелец 2026-12-26). Три раза за путь: после круга перед дорогой, за воротами
 * Кхарадуна и за порталом в Асгал. Слов нет, пропуск - серые буквы в углу. to - куда дальше.
 */
export class VistaScene extends Phaser.Scene {
  private frame: ((ms: number) => void) | null = null;
  private ms = 0;
  private still = false;

  constructor() { super('Vista'); }

  create(data: { kind: VistaKind; to: string }): void {
    tidyTextures(this);
    const { kind, to } = data, lens = LENS[kind], lit = profile.lantern.charged;
    const boards = vistaArt(this, kind, lit).map((b): Placed => {
      let levels = 0; const base = `vista-${b.tex}`; while (this.textures.exists(`${base}~${levels + 1}`)) levels++;
      const img = this.add.image(0, 0, base).setOrigin(0.5, 1).setFlipX(!!b.flip).setDepth(1000 - b.z);
      if (b.add) img.setBlendMode(ADD); if (b.tint) img.setTint(b.tint); if (b.alpha) img.setAlpha(b.alpha);
      return { ...b, img, base, levels, ppu: img.height / b.h };
    });
    const L = VIEW_MAX.left, T = VIEW_MAX.top;
    this.add.image(L, T, 'vista-sky').setOrigin(0).setDepth(0);
    // дальние планы: чем ближе, тем заметнее отходят
    const plans = ([['far', kind === 'road' ? 260 : 60, 1], ['mid', 62, 2]] as const).filter(([k]) => this.textures.exists(`vista-${k}`)).map(([k, z, d]) => ({ z, img: this.add.image(0, 0, `vista-${k}`).setOrigin((320 - L) / VW, (lens.hy[1] - T) / VH).setDepth(d) }));
    // пол полосками: каждая на своей глубине
    const strips: { img: Phaser.GameObjects.Image; y0: number; y1: number }[] = [], rings: Phaser.GameObjects.Image[] = [];
    const y0 = Math.ceil(lens.hy[1] + (lens.cam[1] * FOCUS) / (lens.deep + 1 + lens.back)), H = VIEW_MAX.bottom;
    for (const k of ['floor', 'ring']) {
      if (!this.textures.exists(`vista-${k}`)) continue;
      const tex = this.textures.get(`vista-${k}`);
      for (let y = y0; y < H;) {
        const h = Math.min(H - y, kind === 'road' || y > y0 + 24 ? 2 : 1); tex.add(`s${y}`, 0, 0, y - T, VW, h);
        const img = this.add.image(320, 0, `vista-${k}`, `s${y}`).setOrigin((320 - L) / VW, 0).setDepth(k === 'ring' ? 21 : 20);
        if (k === 'ring') { img.setBlendMode(ADD); rings.push(img); }
        strips.push({ img, y0: y, y1: y + h }); y += h;
      }
    }
    const man = this.add.image(0, 0, 'vista-hero').setOrigin(0.5, 1).setDepth(1000), shadow = this.add.ellipse(0, 0, 100, 16, 0x000000, 0.4).setDepth(30);
    const lampK = this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(lit ? 0xffb050 : 0xc04018).setDepth(1001).setAlpha(lit ? 0.7 : 0.25), pool = this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(0xff9a40).setDepth(31).setAlpha(lit ? 0.42 : 0.12);
    // костер, окна таверны, дымка между колоннами
    const fire = kind === 'road' ? this.add.container(0, 0).setDepth(1000 - ROAD_FIRE.z) : null;
    if (fire) { registerCampArt(this); const was = this.children.length; addCampFire(this, 0, 0, 0); fire.add(this.children.list.slice(was)); }
    const dome = kind === 'road' ? this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(0xb04a14).setDepth(999).setAlpha(0.3) : null;
    const inn = kind === 'road' ? this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(0xff9a30).setDepth(3).setAlpha(0.4) : null;
    const fogs = kind === 'deep' ? [5.5, 12, 22, 35, 52, 80].map((z, i) => ({ z, img: this.add.image(0, 0, 'vista-fog').setTint(0x6c8aa2).setAlpha([0.1, 0.14, 0.2, 0.28, 0.36, 0.42][i]).setDepth(1000 - z) })) : [];

    const levelOf = (scale: number, n: number): number => { let k = 0; while (k < n && scale < 0.72) { scale *= 2; k++; } return k; };
    const put = (t: number): void => {
      // камера отходит ровно на глаз: каждый миг герой меньше в одно и то же число раз
      const c = (1 + lens.back) ** t, hy = lens.hy[0] + (lens.hy[1] - lens.hy[0]) * t, cam = lens.cam[0] + (lens.cam[1] - lens.cam[0]) * t ** 1.4, end = 1 + lens.back, eye = vp();
      for (const b of boards) {
        const d = b.z + c; b.img.setVisible(d > 0.55); if (d <= 0.55) continue;
        const s = FOCUS / d, sc = s / b.ppu, k = levelOf(sc, b.levels), key = k ? `${b.base}~${k}` : b.base;
        const half = ((b.wide ?? (b.img.width / b.img.height) * b.h) * s) / 2, X = 320 + b.x * s, Y = hy + cam * s - (b.y ?? 0) * s; if (X + half < eye.left || X - half > eye.right || Y < eye.top || Y - b.h * s > eye.bottom) { b.img.setVisible(false); continue; }
        if (b.img.texture.key !== key) b.img.setTexture(key);
        const w = b.wide ? (b.wide * s) / b.img.width : (s * b.h) / b.img.height; b.img.setScale(w, (s * b.h) / b.img.height).setPosition(X, Y);
        if (d < 1.4 && b.z < 0) b.img.setAlpha(Phaser.Math.Clamp((d - 0.55) / 0.85, 0, 1)); else if (!b.alpha) b.img.setAlpha(1);
      }
      for (const p of plans) { const k = (p.z + end) / (p.z + c); p.img.setScale(k).setPosition(320, hy + (cam - lens.cam[1]) * (FOCUS / (p.z + c))); }
      for (const r of strips) {
        const z0 = (lens.cam[1] * FOCUS) / (r.y0 - lens.hy[1]) - end + c, z1 = (lens.cam[1] * FOCUS) / (r.y1 - lens.hy[1]) - end + c, on = z1 > 0.4; r.img.setVisible(on); if (!on) continue;
        const a = hy + (cam * FOCUS) / z0, b = hy + (cam * FOCUS) / z1, zm = (z0 + z1) / 2; r.img.setY(a).setScale((zm + end - c) / zm, (b - a) / (r.y1 - r.y0) + 0.3); if (a > VIEW_MAX.bottom) r.img.setVisible(false);
      }
      const s = FOCUS / c, fx = 320, fy = hy + cam * s, k = levelOf(s / 342, 2), key = k ? `vista-hero~${k}` : 'vista-hero';
      if (man.texture.key !== key) man.setTexture(key);
      const m = (s * (72 / 57)) / man.height, unit = s / 57; man.setScale(m).setPosition(fx, fy + unit * 0.6); shadow.setPosition(fx, fy).setScale((s * 0.62) / 100);
      lampK.setPosition(fx + STAND_LAMP.x * unit, fy + STAND_LAMP.y * unit).setScale(s / 210); pool.setPosition(fx + STAND_LAMP.x * unit, fy).setScale(s / 75, s / 300);
      if (fire && dome) { const q = FOCUS / (ROAD_FIRE.z + c), X = 320 + ROAD_FIRE.x * q, Y = hy + cam * q; fire.setPosition(X, Y).setScale(q / 105); dome.setPosition(X, Y - q * 0.4).setScale(q / 17, q / 21); }
      if (inn) { const p = plans[1], q = p.img.scaleX; inn.setPosition(320 + (ROAD_INN.x - 320) * q, p.img.y + (ROAD_INN.y - 8 - lens.hy[1]) * q).setScale(2.2 * q, 1.2 * q); }
      for (const f of fogs) { const q = FOCUS / (f.z + c); f.img.setPosition(320, hy - q * 1.2).setScale(Math.max(4.6, q / 9), Math.max(3.2, q / 8)); }
    };
    put(0);
    const mote = kind === 'wood' ? { tint: [0xf0c0ff, 0xffffff, 0x9ffff0], n: 90 } : kind === 'deep' ? { tint: [0xc8dcec, 0x9ab0c0], n: 130 } : { tint: [0xffb060], n: 520 };
    this.add.particles(0, 0, 'px', { x: { min: vp().left, max: vp().right }, y: { min: 20, max: 360 }, lifespan: 6000, speedX: { min: -9, max: 5 }, speedY: { min: -4, max: 8 }, scale: { min: 0.5, max: 1.2 }, alpha: { start: 0, end: 0.7, ease: (v: number) => Math.sin(v * Math.PI) }, tint: mote.tint, frequency: mote.n, advance: 5000 }).setDepth(1100);
    for (const r of rings) this.tweens.add({ targets: r, alpha: { from: 0.95, to: 0.5 }, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    pinBuildLabel(this).setDepth(1960);

    let gone = false;
    const leave = (): void => { if (gone) return; gone = true; skip.off(); fadeTo(this, to); };
    const skip = sceneSkip(this, leave);
    // миг у самого затылка, отъезд, миг тишины на открывшемся виде
    const HOLD = 700, STAY = 1500; this.ms = 0; this.still = false;
    this.frame = (dt) => { const ms = (this.ms += dt); const u = Phaser.Math.Clamp((ms - HOLD) / lens.ms, 0, 1); put(u * u * (3 - 2 * u) * 0.35 + (1 - (1 - u) ** 2.2) * 0.65); lampK.alpha = (lit ? 0.62 : 0.2) + Math.sin(ms / 90) * 0.04 + Math.sin(ms / 37) * 0.03; if (dome) dome.alpha = 0.26 + Math.sin(ms / 110) * 0.04; if (ms > HOLD + lens.ms + STAY) leave(); };
    this.cameras.main.fadeIn(600);

    Sound.stopMusic();
    if (kind === 'road') { Sound.forestStart(); Sound.campfireStart(); }
    if (kind === 'wood') Sound.playTheme('wood', 0);
    if (kind === 'deep') this.time.addEvent({ delay: 2300, loop: true, callback: () => { if (Math.random() < 0.7) Sound.caveDrip(); } });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.frame = null;
      if (kind === 'road') { Sound.forestStop(); Sound.campfireStop(); }
      for (const k of this.textures.getTextureKeys()) if (k.startsWith('vista-')) this.textures.remove(k);
    });
  }

  update(_t: number, dt: number): void { if (!this.still) this.frame?.(Math.min(dt, 100)); }

  /** Для проверок: встать на миг ms и идти дальше. */
  qa(ms: number): void { this.ms = ms; this.still = true; this.frame?.(0); }
  play(): void { this.still = false; }
}
