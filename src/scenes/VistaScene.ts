import Phaser from 'phaser';
import { Sound } from '../audio/SoundEngine';
import { profile } from '../core/save';
import { sceneSkip } from '../ui/sceneSkip';
import { VIEW_MAX, vp } from '../ui/viewport';
import { fadeTo, pinBuildLabel } from '../ui/widgets';
import { addCampFire, registerCampArt } from '../visual/campArt';
import { STAND_LAMP } from '../visual/heroLift';
import { MISTS, lightReady, litBoard, litFloor, litHero, litMist, occluders, sun } from '../ui/liveLight';
import { liveLight } from '../core/testRun';
import { groundSheet, placeGround, smoothReady, smoothScene } from '../ui/smooth';
import { FLOORS, FOCUS, LENS, ROAD_FIRE, ROAD_INN, VH, VW, type Board, type VistaKind, camAt, vistaArt } from '../visual/vistaArt';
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
    const { kind, to } = data, lens = LENS[kind], lit = profile.lantern.charged || liveLight();
    // образец живого света - пока только зал Кхарадуна и только из списка боев
    const live = kind === 'deep' && liveLight() && lightReady(this), art = vistaArt(this, kind, lit); if (live) { occluders(art); sun.time = 0; }
    const boards = [...art, ...(live ? MISTS : [])].map((b): Placed => {
      let levels = 0; const base = `vista-${b.tex}`; while (this.textures.exists(`${base}~${levels + 1}`)) levels++;
      const img = this.add.image(0, 0, base).setOrigin(0.5, 1).setFlipX(!!b.flip).setDepth(1000 - b.z);
      if (b.add) img.setBlendMode(ADD); if (b.tint) img.setTint(b.tint); if (b.alpha) img.setAlpha(b.alpha); if (live) { if (MISTS.includes(b)) litMist(img, b); else litBoard(img, b); }
      return { ...b, img, base, levels, ppu: img.height / b.h };
    });
    const L = VIEW_MAX.left, T = VIEW_MAX.top;
    this.add.image(L, T, 'vista-sky').setOrigin(0).setDepth(0);
    // дальние планы: чем ближе, тем заметнее отходят
    const plans = ([['far', kind === 'road' ? 260 : 60, 1], ['mid', 62, 2]] as const).filter(([k]) => this.textures.exists(`vista-${k}`)).map(([k, z, d]) => ({ z, img: this.add.image(0, 0, `vista-${k}`).setOrigin((320 - L) / VW, (lens.hy[1] - T) / VH).setDepth(d) }));
    // пол: листы для четырех мест камеры, ближний поверх дальнего и тает, когда камера уходит
    const fine = smoothReady(this), sheets: { img: Phaser.GameObjects.Image; i: number; k: number }[] = [];
    for (const [name, k] of [['floor', 1], ['ring', 0.95]] as const) for (let i = FLOORS.length - 1; i >= 0; i--) {
      if (!this.textures.exists(`vista-${name}${i}`) || (!fine && i < FLOORS.length - 1)) continue;
      const img = this.add.image(L, T, `vista-${name}${i}`).setOrigin(0).setDepth((name === 'ring' ? 21 : 20) - i * 0.1); if (name === 'ring') img.setBlendMode(ADD);
      if (fine) groundSheet(img, camAt(kind, FLOORS[i]), i === FLOORS.length - 1 ? 0 : 60); if (live) litFloor(img);
      sheets.push({ img, i, k });
    }
    const man = this.add.image(0, 0, 'vista-hero').setOrigin(0.5, 1).setDepth(1000), shadow = this.add.ellipse(0, 0, 100, 16, 0x000000, 0.4).setDepth(30);
    const lampK = this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(lit ? 0xffb050 : 0xc04018).setDepth(1001).setAlpha(lit ? 0.7 : 0.25), pool = this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(0xff9a40).setDepth(31).setAlpha(lit ? 0.42 : 0.12);
    // костер, окна таверны, дымка между колоннами
    const fire = kind === 'road' ? this.add.container(0, 0).setDepth(1000 - ROAD_FIRE.z) : null;
    if (fire) { registerCampArt(this); const was = this.children.length; addCampFire(this, 0, 0, 0); fire.add(this.children.list.slice(was)); }
    const dome = kind === 'road' ? this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(0xb04a14).setDepth(999).setAlpha(0.3) : null;
    const inn = kind === 'road' ? this.add.image(0, 0, 'glow').setBlendMode(ADD).setTint(0xff9a30).setDepth(3).setAlpha(0.4) : null;
    const fogs = kind === 'deep' ? [5.5, 12, 22, 35, 52, 80].map((z, i) => ({ z, img: this.add.image(0, 0, 'vista-fog').setTint(0x6c8aa2).setAlpha((live ? [0, 0.03, 0.08, 0.18, 0.32, 0.42] : [0.1, 0.14, 0.2, 0.28, 0.36, 0.42])[i]).setDepth(1000 - z) })) : [];

    const levelOf = (scale: number, n: number): number => { let k = 0; while (k < n && scale < (fine ? 0.42 : 0.72)) { scale *= 2; k++; } return k; };
    let glow = 0.95;
    const put = (t: number): void => {
      // камера отходит ровно на глаз: каждый миг герой меньше в одно и то же число раз
      const { c, hy, cam } = camAt(kind, t), end = 1 + lens.back, eye = vp();
      for (const b of boards) {
        const d = b.z + c; b.img.setVisible(d > 0.55); if (d <= 0.55) continue;
        const s = FOCUS / d, sc = s / b.ppu, k = levelOf(sc, b.levels), key = k ? `${b.base}~${k}` : b.base;
        const half = ((b.wide ?? (b.img.width / b.img.height) * b.h) * s) / 2, X = 320 + b.x * s, Y = hy + cam * s - (b.y ?? 0) * s; if (X + half < eye.left || X - half > eye.right || Y < eye.top || Y - b.h * s > eye.bottom) { b.img.setVisible(false); continue; }
        if (b.img.texture.key !== key) b.img.setTexture(key);
        const w = b.wide ? (b.wide * s) / b.img.width : (s * b.h) / b.img.height; b.img.setScale(w, (s * b.h) / b.img.height).setPosition(X, Y);
        if (d < 1.4 && b.z < 0) b.img.setAlpha(Phaser.Math.Clamp((d - 0.55) / 0.85, 0, 1)); else if (!b.alpha) b.img.setAlpha(1);
      }
      for (const p of plans) { const k = (p.z + end) / (p.z + c); p.img.setScale(k).setPosition(320, hy + (cam - lens.cam[1]) * (FOCUS / (p.z + c))); }
      const now = { hy, cam, c };
      for (const q of sheets) { const a = FLOORS[q.i - 1] ?? 0, z = FLOORS[q.i + 1], up = z === undefined ? 1 : 1 - Phaser.Math.Clamp(((t - FLOORS[q.i]) / (z - FLOORS[q.i]) - 0.4) / 0.2, 0, 1), on = fine ? t >= a - 0.001 && up > 0 : true; q.img.setVisible(on); if (!on) continue; if (fine) placeGround(q.img, now); q.img.setAlpha(up * (q.k === 1 ? 1 : glow)); }
      const s = FOCUS / c, fx = 320, fy = hy + cam * s, k = levelOf(s / 342, 2), key = k ? `vista-hero~${k}` : 'vista-hero';
      if (man.texture.key !== key) man.setTexture(key);
      const m = (s * (72 / 57)) / man.height, unit = s / 57; man.setScale(m).setPosition(fx, fy + unit * 0.6); shadow.setPosition(fx, fy).setScale((s * 0.62) / 100);
      lampK.setPosition(fx + STAND_LAMP.x * unit, fy + STAND_LAMP.y * unit).setScale(s / 210); pool.setPosition(fx + STAND_LAMP.x * unit, fy).setScale(s / 75, s / 300);
      if (fire && dome) { const q = FOCUS / (ROAD_FIRE.z + c), X = 320 + ROAD_FIRE.x * q, Y = hy + cam * q; fire.setPosition(X, Y).setScale(q / 105); dome.setPosition(X, Y - q * 0.4).setScale(q / 17, q / 21); }
      if (inn) { const p = plans[1], q = p.img.scaleX; inn.setPosition(320 + (ROAD_INN.x - 320) * q, p.img.y + (ROAD_INN.y - 8 - lens.hy[1]) * q).setScale(2.2 * q, 1.2 * q); }
      for (const f of fogs) { const q = FOCUS / (f.z + c); f.img.setPosition(320, hy - q * 1.2).setScale(Math.max(4.6, q / 9), Math.max(3.2, q / 8)); }
    };
    if (live) { litHero(man, 0.5 + STAND_LAMP.x / 72 * (man.height / man.width), 1 + STAND_LAMP.y / 72); shadow.setVisible(false); pool.setVisible(false); }
    smoothScene(this);
    put(0);
    const mote = kind === 'wood' ? { tint: [0xf0c0ff, 0xffffff, 0x9ffff0], n: 90 } : kind === 'deep' ? { tint: [0xc8dcec, 0x9ab0c0], n: 130 } : { tint: [0xffb060], n: 520 };
    this.add.particles(0, 0, 'px', { x: { min: vp().left, max: vp().right }, y: { min: 20, max: 360 }, lifespan: 6000, speedX: { min: -9, max: 5 }, speedY: { min: -4, max: 8 }, scale: { min: 0.5, max: 1.2 }, alpha: { start: 0, end: 0.7, ease: (v: number) => Math.sin(v * Math.PI) }, tint: mote.tint, frequency: mote.n, advance: 5000 }).setDepth(1100);
    pinBuildLabel(this).setDepth(1960);

    let gone = false;
    const leave = (): void => { if (gone) return; gone = true; skip.off(); fadeTo(this, to); };
    const skip = sceneSkip(this, leave);
    // миг у самого затылка, отъезд, миг тишины на открывшемся виде
    const HOLD = 700, STAY = 1500; this.ms = 0; this.still = false;
    this.frame = (dt) => { const ms = (this.ms += dt); glow = 0.72 + Math.cos(ms / 480) * 0.22; if (live) { sun.time = ms / 1000; sun.power = (lit ? 4.4 : 1) * (1 + Math.sin(ms / 90) * 0.035 + Math.sin(ms / 211) * 0.05 + Math.sin(ms / 37) * 0.02); } const u = Phaser.Math.Clamp((ms - HOLD) / lens.ms, 0, 1); put(u * u * (3 - 2 * u) * 0.35 + (1 - (1 - u) ** 2.2) * 0.65); lampK.alpha = (lit ? 0.62 : 0.2) + Math.sin(ms / 90) * 0.04 + Math.sin(ms / 37) * 0.03; if (dome) dome.alpha = 0.26 + Math.sin(ms / 110) * 0.04; if (ms > HOLD + lens.ms + STAY) leave(); };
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
