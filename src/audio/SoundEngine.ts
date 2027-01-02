/**
 * Процедурный синтезатор «Тропы Рун» на чистом Web Audio API.
 * Внешних аудиофайлов нет: все SFX и музыка генерируются в реальном времени.
 *
 * Устойчивость к долгой игре (v0.2.1):
 *  - каждый голос (SFX и музыка) учитывается; по `onended` все его узлы отключаются (disconnect);
 *  - лимит полифонии на пул (SFX / музыка) с «кражей» самого старого голоса низкого приоритета;
 *  - планировщик с lookahead 25 мс считает время от якоря (без накопления дрейфа) и
 *    ПРОПУСКАЕТ просроченные шаги (после фризов вкладки/джанка — никакого «догоняния» пачкой нот);
 *  - при скрытии вкладки AudioContext приостанавливается, при возврате — ресинхронизация;
 *  - приглушение (duck) сливается: на шине максимум 3 события автоматизации;
 *  - бесконечных осцилляторов нет: дроны — длинные голоса с атакой/спадом, тоже с stop().
 *
 * Музыка — генеративные темы (trail, tavern, battle, boss, dark; под землей deep, deepBattle, deepBoss) с кроссфейдом.
 * В каждой теме два слоя: основной (лютня/свирель/бас/перкуссия) и «теневой»
 * (расстроенный дрон с LFO, колокола), баланс слоёв задаёт `darkness`.
 */

import { woodStep } from './wood';
import { songById } from '../core/songs';
import { compileSong, playEvent, type Song } from './bard';

const NOTE = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const rnd = Math.random;
const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
const mod = (n: number, m: number) => ((n % m) + m) % m;

// Лады (ступени в полутонах)
const MODES = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
} as const;
type Scale = readonly number[];

/** Громкость мелодий Асгала: вровень с песнями барда, инструменты те же. */
const WOOD_LEVEL = 0.45;
export type ThemeId = 'trail' | 'tavern' | 'battle' | 'boss' | 'dark' | 'deep' | 'deepBattle' | 'deepBoss' | 'hush' | 'wood' | 'woodBattle' | 'dor' | 'grave';

type Pool = 'sfx' | 'music';
interface Voice {
  srcs: AudioScheduledSourceNode[];
  nodes: AudioNode[];
  env: GainNode;
  end: number;
  pool: Pool;
  prio: number;
  ended: number;
  released: boolean;
  stolen: boolean;
}

interface MotifNote { idx: number; len: number }
type Motif = (MotifNote | null)[];

interface ThemeDef {
  spb: number;       // шагов в такте
  stepSec: number;   // длительность шага, с
  swing: number;     // доля свинга для пар шагов
  reverb: number;    // посыл в «реверберацию»
  level: number;     // общий уровень темы
  main: (d: number) => number;
  shadow: (d: number) => number;
  scale: (d: number) => Scale;
  root: (d: number) => number;
  progs: (d: number) => number[][];
  motifDensity: number;
}

interface Player {
  id: ThemeId;
  def: ThemeDef;
  out: GainNode;
  main: GainNode;
  shadow: GainNode;
  send: GainNode;
  dark: number;
  anchorTime: number;
  anchorStep: number;
  step: number;
  fadeEnd: number | null;
  lastBar: number;
  // гармония/мелодия
  scale: Scale;
  root: number;
  prog: number[];
  progB: number[];
  arp: number[];
  motifA: Motif;
  motifB: Motif;
  variant: number;
}

const ARPS = [
  [0, 1, 2, 1, 3, 2, 1, 2],
  [0, 2, 1, 2, 3, 1, 2, 1],
  [0, 1, 2, 3, 2, 1, 2, 1],
  [0, -1, 1, 2, -1, 2, 1, -1],
  [0, 2, 3, 2, 1, 2, 3, 1],
];

const THEMES: Record<ThemeId, ThemeDef> = {
  // Лютня на тракте: ионийский → дорийский → эолийский → фригийский по тьме
  trail: {
    spb: 8, stepSec: 60 / 92 / 2, swing: 0.08, reverb: 0.35, level: 1,
    main: (d) => Math.max(0.35, 1 - d * 0.6),
    shadow: (d) => Math.min(1, d * 1.1),
    scale: (d) => (d < 0.25 ? MODES.ionian : d < 0.5 ? MODES.dorian : d < 0.8 ? MODES.aeolian : MODES.phrygian),
    root: (d) => 62 - Math.round(d * 5),
    progs: (d) => (d < 0.5
      ? [[0, 4, 5, 3], [0, 3, 4, 4], [5, 3, 0, 4], [0, 5, 3, 4], [0, 3, 0, 4]]
      : [[0, 5, 3, 4], [0, 6, 5, 4], [0, 3, 6, 5], [0, 5, 6, 0]]),
    motifDensity: 0.45,
  },
  // Таверна: тёплая джига 6/8 в миксолидийском
  tavern: {
    spb: 6, stepSec: 60 / 104 / 3, swing: 0, reverb: 0.25, level: 0.9,
    main: (d) => Math.max(0.6, 1 - d * 0.3),
    shadow: (d) => d * 0.35,
    scale: (d) => (d < 0.6 ? MODES.mixolydian : MODES.dorian),
    root: (d) => 67 - Math.round(d * 3),
    progs: () => [[0, 0, 3, 4], [0, 3, 0, 4], [0, 6, 3, 4], [5, 3, 4, 0], [0, 6, 0, 4]],
    motifDensity: 0.8,
  },
  // Бой: ритмичный эолийский, к тьме — фригийский
  battle: {
    spb: 8, stepSec: 60 / 128 / 2, swing: 0, reverb: 0.2, level: 0.95,
    main: () => 1,
    shadow: (d) => 0.25 + d * 0.5,
    scale: (d) => (d < 0.4 ? MODES.dorian : d < 0.75 ? MODES.aeolian : MODES.phrygian),
    root: (d) => 57 - Math.round(d * 3),
    progs: () => [[0, 5, 6, 0], [0, 3, 6, 4], [0, 5, 3, 4], [0, 0, 5, 6], [0, 6, 5, 6]],
    motifDensity: 0.55,
  },
  // Босс: тяжёлый фригийский, военные барабаны
  boss: {
    spb: 8, stepSec: 60 / 80 / 2, swing: 0, reverb: 0.45, level: 1,
    main: () => 1,
    shadow: (d) => 0.5 + d * 0.5,
    scale: () => MODES.phrygian,
    root: (d) => 50 - Math.round(d * 2),
    progs: () => [[0, 1, 0, 6], [0, 5, 1, 0], [0, 3, 1, 0], [0, 0, 1, 5]],
    motifDensity: 0.3,
  },
  // Тьма: эмбиент, дрон и колокола, редкие тёплые огоньки
  dark: {
    spb: 8, stepSec: 60 / 56 / 2, swing: 0, reverb: 0.55, level: 1,
    main: (d) => Math.max(0.5, 1 - d * 0.4),
    shadow: () => 1,
    scale: (d) => (d < 0.85 ? MODES.aeolian : MODES.phrygian),
    root: (d) => 50 - Math.round(d * 2),
    progs: () => [[0, 5, 3, 4], [0, 3, 5, 6], [0, 0, 5, 5], [0, 6, 5, 4]],
    motifDensity: 0.25,
  },
  // Подземелье (v0.13.6, анкета 0.13): низкий хор и далекий молот
  deep: {
    spb: 8, stepSec: 60 / 60 / 2, swing: 0, reverb: 0.7, level: 1,
    main: () => 1, shadow: () => 1,
    scale: () => MODES.aeolian, root: () => 45,
    progs: () => [[0, 0, 5, 4], [0, 3, 0, 6], [0, 5, 3, 0], [0, 6, 5, 0]],
    motifDensity: 0.2,
  },
  // Бой под землей: хор ниже, молот держит счет
  deepBattle: {
    spb: 8, stepSec: 60 / 116 / 2, swing: 0, reverb: 0.4, level: 0.95,
    main: () => 1, shadow: () => 0.9,
    scale: () => MODES.aeolian, root: () => 45,
    progs: () => [[0, 0, 5, 6], [0, 3, 6, 0], [0, 5, 3, 6], [0, 0, 3, 4]],
    motifDensity: 0.45,
  },
  // Гаситель: медленная поступь, хор на малой секунде, молот гулко бьет рядом
  deepBoss: {
    spb: 8, stepSec: 60 / 72 / 2, swing: 0, reverb: 0.6, level: 1,
    main: () => 1, shadow: () => 1,
    scale: () => MODES.phrygian, root: () => 40,
    progs: () => [[0, 1, 0, 6], [0, 0, 1, 1], [0, 5, 1, 0], [0, 3, 1, 0]],
    motifDensity: 0.25,
  },
  // Асгал (0.15.0): тихий напев в пути и ритм с голосом в бою, ноты - audio/wood.ts
  wood: {
    spb: 6, stepSec: 60 / 66 / 3, swing: 0, reverb: 0.5, level: WOOD_LEVEL,
    main: () => 1, shadow: () => 1, scale: () => MODES.aeolian, root: () => 62, progs: () => [[0]], motifDensity: 0,
  },
  // Кладбище асгальцев (0.16.0): тот же напев, но медленнее и тише
  grave: {
    spb: 6, stepSec: 60 / 46 / 3, swing: 0, reverb: 0.7, level: WOOD_LEVEL * 0.8,
    main: () => 1, shadow: () => 1, scale: () => MODES.aeolian, root: () => 62, progs: () => [[0]], motifDensity: 0,
  },
  woodBattle: {
    spb: 8, stepSec: 30 / 104, swing: 0, reverb: 0.4, level: WOOD_LEVEL,
    main: () => 1, shadow: () => 1, scale: () => MODES.dorian, root: () => 62, progs: () => [[0]], motifDensity: 0,
  },
  dor: {
    spb: 8, stepSec: 30 / 126, swing: 0, reverb: 0.4, level: WOOD_LEVEL,
    main: () => 1, shadow: () => 1, scale: () => MODES.dorian, root: () => 62, progs: () => [[0]], motifDensity: 0,
  },
  // Разговор с боссом: музыка стихла, остался один гул
  hush: {
    spb: 8, stepSec: 60 / 56 / 2, swing: 0, reverb: 0.6, level: 0.9,
    main: () => 1, shadow: () => 1,
    scale: () => MODES.phrygian, root: () => 38,
    progs: () => [[0]],
    motifDensity: 0,
  },
};

/**
 * Песня гномов о потерянном доме (v0.13.17, владелец: «гулкая, низкая, низкий бас, грустная и показывающая былое величие»).
 * Такт - восемь восьмых: [полутоны от тоники, длина]. Третье четверостишие - о славе: выше и в полный голос.
 */
const DIRGE: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 4], [3, 2], [2, 2]], [[0, 3], [-2, 1], [-5, 4]], [[-4, 3], [0, 3], [-2, 2]], [[-5, 8]],
  [[0, 4], [3, 2], [5, 2]], [[7, 4], [5, 2], [3, 2]], [[2, 3], [3, 1], [-2, 4]], [[0, 8]],
  [[7, 3], [8, 1], [7, 4]], [[5, 3], [7, 1], [3, 4]], [[3, 3], [2, 1], [0, 4]], [[-2, 4], [2, 4]],
  [[0, 4], [3, 2], [2, 2]], [[0, 3], [-2, 1], [-5, 4]], [[-4, 4], [-2, 4]], [[0, 8]],
];

const LOOKAHEAD = 0.12;   // с, окно планирования
const TICK_MS = 25;       // мс, период планировщика
const MAX_VOICES: Record<Pool, number> = { sfx: 28, music: 36 };
const SFX_LEVEL = 0.4;
const MUSIC_LEVEL = 0.34;
const MASTER_LEVEL = 0.8;
const SONG_LEVEL = 0.45;

class SoundEngineImpl {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private duckGain!: GainNode;
  private reverbIn!: GainNode;
  private musicIn!: AudioNode;
  private noiseBuf!: AudioBuffer;

  private voices: Record<Pool, Voice[]> = { sfx: [], music: [] };
  private players: Player[] = [];
  private timer: number | null = null;
  private paused = false;            // вкладка скрыта
  private duckEnd = 0;
  private duckLevel = 1;
  private lastSweep = 0;
  private gates = new Map<string, number>();
  private wantTheme: { id: ThemeId; d: number } | null = null;
  /** Песня барда: играет вместо темы, круг за кругом. */
  private song: { id: string; def: Song; out: GainNode; send: GainNode; start: number; next: number } | null = null;

  private stats = {
    voicesCreated: 0, voicesReleased: 0, voicesStolen: 0, forcedReleases: 0,
    peakSfx: 0, peakMusic: 0, liveNodes: 0, peakNodes: 0,
    stepsPlayed: 0, stepsSkipped: 0, lateTicks: 0, resyncs: 0, sfxGated: 0, ducks: 0,
  };

  muted = false;
  musicOff = false;

  // ---------------- инициализация ----------------

  /** Звук уже разбужен касанием. */
  get ready(): boolean {
    return this.ctx !== null;
  }

  /** Вызывать из обработчика жеста пользователя (требование автоплея браузеров). */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.build();
      if (this.wantTheme) this.playTheme(this.wantTheme.id, this.wantTheme.d);
    }
    this.resumeIfNeeded();
  }

  private resumeIfNeeded(): void {
    const ctx = this.ctx;
    if (!ctx || this.paused || document.hidden) return;
    if (ctx.state === 'suspended') {
      ctx.resume().then(() => this.resync(), () => undefined);
    }
  }

  private build(): void {
    const ctx = this.ctx!;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_LEVEL;
    // Общий компрессор-«лимитер» на мастере
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    this.master.connect(comp).connect(ctx.destination);

    // SFX: мягкая полка срезает резкие верха
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = SFX_LEVEL;
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = 3500;
    shelf.gain.value = -7;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7000;
    lp.Q.value = 0.5;
    this.sfxBus.connect(shelf).connect(lp).connect(this.master);

    // Музыка: шина → duck → мастер (приглушение не трогает уровень музыки)
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = this.musicOff ? 0 : MUSIC_LEVEL;
    this.duckGain = ctx.createGain();
    this.musicBus.connect(this.duckGain).connect(this.master);
    const mlp = ctx.createBiquadFilter();
    mlp.type = 'lowpass';
    mlp.frequency.value = 6000;
    mlp.Q.value = 0.4;
    // всё музыкальное приходит в mlp
    this.musicIn = mlp;
    mlp.connect(this.musicBus);

    // «Реверберация»: две задержки с затуханием (фильтр в петле, обратная связь < 0.4 — стабильна)
    this.reverbIn = ctx.createGain();
    this.reverbIn.gain.value = 0.5;
    const wet = ctx.createGain();
    wet.gain.value = 0.45;
    wet.connect(mlp);
    for (const [time, fbv] of [[0.29, 0.33], [0.43, 0.27]] as const) {
      const dl = ctx.createDelay(1);
      dl.delayTime.value = time;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 2200;
      const fb = ctx.createGain();
      fb.gain.value = fbv;
      this.reverbIn.connect(dl);
      dl.connect(damp).connect(fb).connect(dl);
      damp.connect(wet);
    }

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;

    document.addEventListener('visibilitychange', () => this.onVisibility());
    window.addEventListener('pagehide', () => this.onVisibility());
    window.addEventListener('pageshow', () => this.onVisibility());
    // Мобильный браузер может сам «усыпить» контекст — будим по любому касанию
    window.addEventListener('pointerdown', () => this.resumeIfNeeded(), { passive: true });
  }

  private onVisibility(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (document.hidden) {
      if (this.paused) return;
      this.paused = true;
      this.stopTimer();
      void ctx.suspend().catch(() => undefined);
    } else if (this.paused) {
      this.paused = false;
      ctx.resume().then(() => { this.resync(); this.ensureTimer(); }, () => undefined);
      this.ensureTimer();
    }
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.glide(this.master.gain, m ? 0 : MASTER_LEVEL, 0.05);
  }

  /** Настройка «Музыка»: шина музыки замолкает, звуки остаются. */
  setMusicOff(off: boolean): void {
    this.musicOff = off;
    if (this.ctx) this.glide(this.musicBus.gain, off ? 0 : MUSIC_LEVEL, 0.1);
  }

  /** Отладка: счётчики голосов/узлов/шагов (для QA и тестов на утечки). */
  debugStats() {
    return {
      state: this.ctx?.state ?? 'none',
      time: this.ctx ? +this.ctx.currentTime.toFixed(2) : 0,
      activeSfx: this.voices.sfx.length,
      activeMusic: this.voices.music.length,
      themes: this.players.map((p) => `${p.id}${p.fadeEnd !== null ? '(out)' : ''}`),
      paused: this.paused,
      ...this.stats,
    };
  }

  // ---------------- учёт голосов ----------------

  /** Плавно ведёт параметр к значению, не накапливая событий автоматизации. */
  private glide(p: AudioParam, value: number, tc: number, at?: number): void {
    const ctx = this.ctx!;
    const t = at ?? ctx.currentTime;
    this.hold(p, t);
    p.setTargetAtTime(value, t, tc);
  }

  private hold(p: AudioParam, t: number): void {
    const anyP = p as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
    if (typeof anyP.cancelAndHoldAtTime === 'function') {
      anyP.cancelAndHoldAtTime(t);
    } else {
      const v = p.value;
      p.cancelScheduledValues(t);
      p.setValueAtTime(v, t);
    }
  }

  /** Освобождает место в пуле до создания нового голоса. */
  private reserve(pool: Pool, prio: number): boolean {
    const list = this.voices[pool];
    while (list.length >= MAX_VOICES[pool]) {
      // самый старый с наименьшим приоритетом
      let victim = -1;
      let best = Infinity;
      for (let i = 0; i < list.length; i++) {
        if (list[i].prio < best) { best = list[i].prio; victim = i; }
      }
      if (victim < 0 || best > prio) return false; // не крадём у более важных
      this.steal(list[victim]);
    }
    return true;
  }

  private steal(v: Voice): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    this.removeFromList(v);
    v.stolen = true;
    this.stats.voicesStolen++;
    this.hold(v.env.gain, t);
    v.env.gain.setTargetAtTime(0, t, 0.008);
    for (const s of v.srcs) {
      try { s.stop(t + 0.05); } catch { /* уже остановлен */ }
    }
    v.end = Math.min(v.end, t + 0.05);
  }

  private removeFromList(v: Voice): void {
    const list = this.voices[v.pool];
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1);
  }

  private track(pool: Pool, prio: number, env: GainNode, srcs: AudioScheduledSourceNode[], nodes: AudioNode[], end: number): void {
    const v: Voice = { srcs, nodes, env, end, pool, prio, ended: 0, released: false, stolen: false };
    for (const s of srcs) {
      s.onended = () => {
        v.ended++;
        if (v.ended >= v.srcs.length) this.release(v);
      };
    }
    this.voices[pool].push(v);
    const st = this.stats;
    st.voicesCreated++;
    st.liveNodes += nodes.length;
    st.peakNodes = Math.max(st.peakNodes, st.liveNodes);
    if (pool === 'sfx') st.peakSfx = Math.max(st.peakSfx, this.voices.sfx.length);
    else st.peakMusic = Math.max(st.peakMusic, this.voices.music.length);
  }

  private release(v: Voice): void {
    if (v.released) return;
    v.released = true;
    for (const s of v.srcs) s.onended = null;
    for (const n of v.nodes) {
      try { n.disconnect(); } catch { /* уже отключён */ }
    }
    this.removeFromList(v);
    this.stats.voicesReleased++;
    this.stats.liveNodes -= v.nodes.length;
  }

  /** Страховка: голоса, у которых не сработал onended, освобождаются принудительно. */
  private sweepVoices(now: number): void {
    for (const pool of ['sfx', 'music'] as const) {
      for (const v of [...this.voices[pool]]) {
        if (v.end < now - 1.5) { this.stats.forcedReleases++; this.release(v); }
      }
    }
  }

  private gate(key: string, gap: number): boolean {
    const ctx = this.ctx;
    if (!ctx || this.paused) return false;
    const now = ctx.currentTime;
    const last = this.gates.get(key);
    if (last !== undefined && now - last < gap && now >= last) { this.stats.sfxGated++; return false; }
    this.gates.set(key, now);
    return true;
  }

  // ---------------- голоса SFX ----------------

  /**
   * Универсальный голос SFX: осциллятор → фильтр → огибающая.
   * Квадрат/пила всегда идут через lowpass (без резких верхов). Осциллятор всегда останавливается.
   */
  private voice(
    freq: number, dur: number, type: OscillatorType, vol: number,
    opts: { when?: number; slideTo?: number; attack?: number; filter?: number; filterType?: BiquadFilterType; detune?: number } = {},
  ): void {
    const ctx = this.ctx;
    if (!ctx || this.paused) return;
    if (!this.reserve('sfx', 0)) return;
    const t = ctx.currentTime + (opts.when ?? 0);
    const atk = Math.min(opts.attack ?? 0.008, dur * 0.5);
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t + dur);
    if (opts.detune) o.detune.value = opts.detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const nodes: AudioNode[] = [o, g];
    let cutoff = opts.filter;
    if (cutoff === undefined && (type === 'square' || type === 'sawtooth')) cutoff = Math.min(4000, Math.max(1200, freq * 3));
    if (cutoff !== undefined) {
      const f = ctx.createBiquadFilter();
      f.type = opts.filterType ?? 'lowpass';
      f.frequency.value = Math.min(cutoff, 6000);
      f.Q.value = 0.7;
      o.connect(f).connect(g);
      nodes.push(f);
    } else {
      o.connect(g);
    }
    g.connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.03);
    this.track('sfx', 0, g, [o], nodes, t + dur + 0.03);
  }

  /** Шум через фильтр (удары, шорохи, свуши с движущимся фильтром). */
  private noise(dur: number, vol: number, fromHz: number, when = 0, type: BiquadFilterType = 'bandpass',
    toHz?: number, attack = 0.004, q = 1): void {
    const ctx = this.ctx;
    if (!ctx || this.paused) return;
    if (!this.reserve('sfx', 0)) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(Math.min(fromHz, 6000), t);
    if (toHz) f.frequency.exponentialRampToValueAtTime(Math.min(toHz, 6000), t + dur);
    const g = ctx.createGain();
    const atk = Math.min(attack, dur * 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start(t, rnd() * 0.5);
    src.stop(t + dur + 0.03);
    this.track('sfx', 0, g, [src], [src, f, g], t + dur + 0.03);
  }

  /** Кратковременно приглушает музыку под мощный SFX. Повторные вызовы сливаются. */
  private duck(amount: number, hold: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const target = 1 - Math.min(0.8, amount);
    const active = t < this.duckEnd;
    const level = active ? Math.min(target, this.duckLevel) : target;
    const end = Math.max(this.duckEnd, t + hold);
    if (active && level >= this.duckLevel && end - this.duckEnd < 0.05) return;
    this.duckLevel = level;
    this.duckEnd = end;
    this.stats.ducks++;
    const p = this.duckGain.gain;
    this.hold(p, t);
    p.setTargetAtTime(level, t, 0.025);
    p.setTargetAtTime(1, end, 0.35);
  }

  // ---------------- SFX ----------------

  click(): void {
    if (!this.gate('click', 0.03)) return;
    this.voice(700, 0.05, 'triangle', 0.1, { attack: 0.004 });
    this.noise(0.03, 0.04, 1800, 0, 'bandpass');
  }

  cardSelect(up: boolean): void {
    if (!this.gate('select', 0.03)) return;
    this.noise(0.05, 0.1, up ? 2000 : 1500, 0, 'bandpass', undefined, 0.004, 1.2);
    this.voice(up ? 587 : 440, 0.07, 'triangle', 0.09);
  }

  /** Раздача карты: бумажный свуш + мягкий шлепок по сукну. i — номер карты в серии (задержка/питч), можно без аргумента. */
  cardDeal(i = 0): void {
    if (!this.gate(`deal${i}`, 0.02)) return;
    const w = i * 0.04;
    this.noise(0.05, 0.09, 1700 + i * 60, w, 'bandpass', 900 + i * 40, 0.006, 0.9);
    this.noise(0.03, 0.05, 700, w + 0.045, 'lowpass', undefined, 0.002, 0.7);
  }

  coin(): void {
    if (!this.gate('coin', 0.04)) return;
    this.voice(1318, 0.08, 'triangle', 0.08);
    this.voice(1760, 0.24, 'triangle', 0.07, { when: 0.06 });
    this.voice(880, 0.2, 'sine', 0.04, { when: 0.06 });
  }

  footstep(): void {
    if (!this.gate('step', 0.08)) return;
    this.noise(0.05, 0.06, 380, 0, 'lowpass', undefined, 0.006);
  }

  /** Тик подсчёта: питч растёт по пентатонике с номером шага (нарастающее комбо). */
  comboTick(i: number): void {
    if (!this.gate('combo', 0.025)) return;
    const semis = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const f = NOTE(72 + semis[Math.min(Math.max(0, i), semis.length - 1)]);
    this.voice(f, 0.1, 'triangle', 0.09);
    this.voice(f, 0.07, 'square', 0.025, { filter: 2200, when: 0.01 });
  }

  /** Каст заклинания: свип вверх + мерцание. Питч растёт с номером слота. */
  cast(slot: number): void {
    if (!this.gate('cast', 0.04)) return;
    const base = 294 * Math.pow(2, Math.min(slot, 6) / 6);
    this.voice(base, 0.28, 'triangle', 0.08, { slideTo: base * 3, attack: 0.02 });
    this.voice(base, 0.28, 'sawtooth', 0.025, { slideTo: base * 3, filter: 1500, attack: 0.03 });
    for (let k = 0; k < 3; k++) {
      this.voice(Math.min(2400, base * 3 * (1 + k * 0.25)), 0.1, 'triangle', 0.035, { when: 0.12 + k * 0.05 });
    }
  }

  hit(strength = 1): void {
    if (!this.gate('hit', 0.04)) return;
    const s = Math.min(1.5, Math.max(0.3, strength));
    this.noise(0.16, 0.25, 900, 0, 'lowpass', 300, 0.004, 0.7);
    this.voice(150, 0.2, 'sine', 0.22 * s, { slideTo: 50, attack: 0.004 });
    this.voice(150, 0.12, 'square', 0.04 * s, { slideTo: 70, filter: 700 });
  }

  block(): void {
    if (!this.gate('block', 0.04)) return;
    this.voice(520, 0.12, 'triangle', 0.09);
    this.voice(780, 0.3, 'triangle', 0.06, { when: 0.02 });
    this.noise(0.08, 0.08, 2400, 0, 'bandpass', undefined, 0.004, 1.5);
  }

  hurt(): void {
    if (!this.gate('hurt', 0.06)) return;
    this.voice(220, 0.25, 'sawtooth', 0.07, { slideTo: 90, filter: 900, attack: 0.01 });
    this.voice(110, 0.25, 'sine', 0.12, { slideTo: 60 });
    this.noise(0.18, 0.15, 600, 0, 'lowpass');
  }

  victory(): void {
    [72, 76, 79, 84].forEach((m, i) => {
      this.voice(NOTE(m), 0.32, 'triangle', 0.09, { when: i * 0.12 });
      this.voice(NOTE(m), 0.25, 'square', 0.025, { when: i * 0.12, filter: 2000 });
    });
    this.voice(NOTE(84), 0.9, 'triangle', 0.08, { when: 0.5, attack: 0.02 });
    this.voice(NOTE(72), 0.9, 'sine', 0.06, { when: 0.5, attack: 0.02 });
    this.duck(0.4, 0.9);
  }

  defeat(): void {
    [60, 58, 55, 51].forEach((m, i) => this.voice(NOTE(m), 0.5, 'triangle', 0.1, { when: i * 0.25, attack: 0.02 }));
    this.voice(NOTE(39), 1.4, 'sine', 0.1, { when: 0.75, attack: 0.1 });
    this.duck(0.5, 1.2);
  }

  // ---------------- Подсчёт: райзер и финальный удар ----------------

  /**
   * Тик нарастания во время подсчёта. step — номер шага (0..total-1), total — число шагов.
   * Питч идёт вверх по пентатонике, громкость и «яркость» растут с прогрессом.
   */
  scoreRiser(step: number, total: number): void {
    if (!this.ctx || !this.gate('riser', 0.025)) return;
    const n = Math.max(1, total - 1);
    const p = Math.min(1, Math.max(0, step / n));
    const semis = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28];
    const idx = Math.min(Math.max(0, Math.floor(step)), semis.length - 1);
    const f = NOTE(67 + semis[idx]);
    const vol = 0.05 + 0.05 * p;
    this.voice(f, 0.09 + 0.04 * p, 'triangle', vol);
    this.voice(f, 0.07, 'square', vol * 0.35, { filter: 1500 + 2000 * p, when: 0.01 });
    if (p > 0.3) this.voice(f / 2, 0.12, 'triangle', 0.04 * p);
    this.noise(0.14, 0.015 + 0.03 * p, 700 + 1200 * p, 0, 'bandpass', 1600 + 2600 * p, 0.1, 1.5);
  }

  /**
   * Финальный удар после подсчёта. Вес растёт с итогом:
   * ≈50 — лёгкий хлопок, 300+ — мощный бас, 1000+ — эпичный раскат с колоколами.
   */
  scoreImpact(total: number): void {
    if (!this.ctx || !this.gate('impact', 0.08)) return;
    const tot = Math.max(1, total);
    const w = Math.min(1, Math.max(0, (Math.log10(tot) - 1) / 2)); // 10→0, 50→0.35, 300→0.74, 1000→1
    const epic = tot >= 1000;

    this.voice(110 + 40 * w, 0.22 + 0.5 * w, 'sine', 0.22 + 0.25 * w, { slideTo: 38, attack: 0.005 });
    this.voice(220 + 60 * w, 0.15 + 0.25 * w, 'square', 0.04 + 0.05 * w, { slideTo: 80, filter: 500 + 500 * w, attack: 0.005 });
    this.noise(0.12 + 0.4 * w, 0.12 + 0.12 * w, 900 + 1800 * w, 0, 'lowpass', 300, 0.004, 0.7);
    const root = NOTE(48 + Math.round(w * 5));
    this.voice(root, 0.25 + 0.4 * w, 'sawtooth', 0.04 + 0.03 * w, { filter: 600 + 1400 * w, attack: 0.008 });
    this.voice(root * 1.5, 0.25 + 0.4 * w, 'triangle', 0.05 + 0.03 * w, { attack: 0.008 });
    if (w > 0.5) this.voice(root * 2, 0.5 + 0.4 * w, 'triangle', 0.05, { attack: 0.015 });
    if (w > 0.6) this.noise(0.6 + 0.6 * w, 0.06 * w, 600, 0.03, 'lowpass', 120, 0.02);
    if (epic) {
      [0, 4, 7, 12, 16].forEach((s, i) =>
        this.voice(NOTE(72 + s), 0.35, 'triangle', 0.05, { when: 0.08 + i * 0.05 }));
      this.voice(NOTE(84), 1.2, 'sine', 0.05, { when: 0.35, attack: 0.03 });
      this.noise(0.9, 0.025, 2000, 0.1, 'bandpass', 4500, 0.08, 1.2);
    }
    this.duck(0.3 + 0.4 * w, 0.15 + 0.5 * w);
  }

  // ---------------- Враги ----------------

  /** Короткий звук намерения врага (при объявлении или исполнении). */
  enemyIntent(kind: 'attack' | 'heavy' | 'block' | 'curse' | 'buff' | 'heal' | 'steal' | 'multi'): void {
    if (!this.ctx || !this.gate(`intent-${kind}`, 0.06)) return;
    switch (kind) {
      case 'attack':
        this.voice(320, 0.16, 'sawtooth', 0.06, { slideTo: 150, filter: 1100 });
        this.noise(0.14, 0.07, 2200, 0, 'bandpass', 700);
        break;
      case 'heavy':
        this.voice(NOTE(40), 0.5, 'square', 0.06, { filter: 450, attack: 0.12 });
        this.voice(NOTE(41), 0.5, 'square', 0.045, { filter: 450, attack: 0.12, detune: -8 });
        this.voice(90, 0.3, 'sine', 0.2, { when: 0.32, slideTo: 40 });
        this.noise(0.2, 0.1, 400, 0.32, 'lowpass');
        break;
      case 'block':
        this.voice(300, 0.12, 'triangle', 0.08);
        this.voice(452, 0.25, 'triangle', 0.06, { when: 0.02 });
        this.voice(1130, 0.18, 'sine', 0.02, { when: 0.02 });
        this.noise(0.08, 0.07, 2200, 0, 'bandpass', undefined, 0.004, 1.5);
        break;
      case 'curse':
        this.voice(NOTE(62), 0.55, 'sine', 0.06, { slideTo: NOTE(60), attack: 0.15, detune: 12 });
        this.voice(NOTE(68), 0.55, 'sine', 0.05, { slideTo: NOTE(66), attack: 0.15, detune: -12 });
        this.noise(0.5, 0.03, 1300, 0, 'bandpass', 500, 0.2, 2);
        break;
      case 'buff':
        this.voice(NOTE(55), 0.12, 'triangle', 0.08);
        this.voice(NOTE(60), 0.22, 'triangle', 0.08, { when: 0.09 });
        this.voice(NOTE(60), 0.3, 'sawtooth', 0.03, { when: 0.09, slideTo: NOTE(67), filter: 1200 });
        break;
      case 'heal':
        [0, 4, 7, 12].forEach((s, i) => this.voice(NOTE(69 + s), 0.25, 'triangle', 0.06, { when: i * 0.05, attack: 0.012 }));
        break;
      case 'steal':
        [79, 76, 74, 71].forEach((m, i) => this.voice(NOTE(m), 0.07, 'triangle', 0.06, { when: i * 0.04 }));
        this.noise(0.12, 0.05, 3000, 0.05, 'bandpass', 1500);
        break;
      case 'multi':
        for (let k = 0; k < 3; k++) {
          this.noise(0.09, 0.06, 2600 - k * 300, k * 0.08, 'bandpass', 900);
          this.voice(300 - k * 30, 0.08, 'sawtooth', 0.045, { when: k * 0.08, slideTo: 140, filter: 1100 });
        }
        break;
    }
  }

  /** Пробитие Щита врага: стеклянно-металлический раскол + глухой удар. */
  shieldBreak(): void {
    if (!this.ctx || !this.gate('shield', 0.06)) return;
    this.voice(140, 0.25, 'sine', 0.2, { slideTo: 45, attack: 0.004 });
    this.noise(0.28, 0.1, 3000, 0, 'bandpass', 1500, 0.004, 1);
    this.voice(620, 0.1, 'triangle', 0.07, { slideTo: 300 });
    const shards = [1568, 1318, 1760, 1175, 1480];
    shards.forEach((f, i) =>
      this.voice(f * (0.98 + rnd() * 0.04), 0.08 + rnd() * 0.05, 'triangle', 0.03,
        { when: 0.02 + i * 0.03 + rnd() * 0.015, slideTo: f * 0.8 }));
    this.duck(0.25, 0.15);
  }

  /** Проклятие руны: «обратный» вдох и расстроенный нисходящий диссонанс. */
  curseRune(): void {
    if (!this.ctx || !this.gate('curseRune', 0.1)) return;
    this.noise(0.35, 0.05, 400, 0, 'bandpass', 1800, 0.3, 1.5);
    this.voice(NOTE(57), 0.7, 'sawtooth', 0.04, { when: 0.3, slideTo: NOTE(50), filter: 800, attack: 0.03, detune: 15 });
    this.voice(NOTE(58), 0.7, 'sawtooth', 0.04, { when: 0.3, slideTo: NOTE(51), filter: 800, attack: 0.03, detune: -15 });
    this.voice(NOTE(76), 0.5, 'sine', 0.03, { when: 0.3, slideTo: NOTE(70), attack: 0.02 });
  }

  /** Темнота: огонь задуло, низкий выдох. */
  snuffOut(): void {
    if (!this.ctx || !this.gate('snuffOut', 0.2)) return;
    this.noise(0.5, 0.09, 1400, 0, 'lowpass', 160, 0.05, 1);
    this.voice(NOTE(43), 0.9, 'sine', 0.12, { when: 0.05, slideTo: NOTE(31), attack: 0.03 });
    this.voice(NOTE(50), 0.6, 'sawtooth', 0.025, { when: 0.05, slideTo: NOTE(38), filter: 420, attack: 0.05 });
  }

  /** Свет вернулся: чирк огня и два теплых тона. */
  lightUp(): void {
    if (!this.ctx || !this.gate('lightUp', 0.2)) return;
    this.noise(0.22, 0.06, 900, 0, 'bandpass', 3800, 0.02, 1.2);
    this.voice(NOTE(64), 0.5, 'triangle', 0.06, { when: 0.08, attack: 0.02 });
    this.voice(NOTE(71), 0.7, 'triangle', 0.05, { when: 0.17, attack: 0.02 });
  }

  /** Кража золота: монеты «утекают» вниз + свуш ухода. */
  stealGold(): void {
    if (!this.ctx || !this.gate('stealGold', 0.1)) return;
    [1318, 1047, 880, 659].forEach((f, i) => this.voice(f, 0.1, 'triangle', 0.07, { when: i * 0.06 }));
    this.noise(0.25, 0.05, 3000, 0.15, 'bandpass', 900);
  }

  // ---------------- Мини-игры таверны (v0.6) ----------------

  /** Бросок кубика: деревянный стук по столу, 2–3 затухающих отскока и короткий докат. */
  dice(): void {
    if (!this.ctx || !this.gate('dice', 0.12)) return;
    const bounces = rnd() < 0.5 ? 2 : 3;
    let t = 0;
    let gap = 0.15 + rnd() * 0.03;
    for (let k = 0; k <= bounces; k++) {
      const a = Math.pow(0.55, k);                         // каждый отскок тише
      const pitch = (720 + rnd() * 120) * (1 + k * 0.06);  // и чуть выше (короче контакт)
      // корпус «тока» по дереву: короткий тон с быстрым спадом + щелчок грани
      this.voice(pitch, 0.05, 'triangle', 0.09 * a, { when: t, attack: 0.002, slideTo: pitch * 0.85 });
      this.voice(pitch * 0.5, 0.06, 'sine', 0.07 * a, { when: t, attack: 0.002 });
      this.noise(0.03, 0.08 * a, 2600 + rnd() * 600, t, 'bandpass', undefined, 0.002, 1.4);
      t += gap;
      gap *= 0.62;
    }
    // докат по столешнице: тихий шорох с парой мелких щелчков
    this.noise(0.12, 0.025, 1400, t, 'bandpass', 700, 0.01, 1.2);
    this.noise(0.02, 0.02, 3000, t + 0.04, 'bandpass', undefined, 0.002, 2);
  }

  /** Ставка: глиняные фишки/монеты ложатся стопкой на стол — 3–4 сухих «клака» и звон. */
  chips(): void {
    if (!this.ctx || !this.gate('chips', 0.06)) return;
    const n = 3 + (rnd() < 0.5 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const t = k * (0.045 + rnd() * 0.02);
      const a = 1 - k * 0.15;
      this.noise(0.025, 0.07 * a, 3200 + rnd() * 900, t, 'bandpass', undefined, 0.002, 2.2);
      this.voice(2100 + rnd() * 500, 0.04, 'triangle', 0.035 * a, { when: t, attack: 0.002 });
    }
    // лёгкий металлический отзвук монеты сверху
    this.voice(1568, 0.18, 'triangle', 0.035, { when: n * 0.05 });
    this.voice(2349, 0.12, 'sine', 0.018, { when: n * 0.05 + 0.01 });
  }

  /** Выигрыш раздачи: тёплое мажорное арпеджио лютней + звон монет. Короче и тише victory(). */
  pokerWin(): void {
    if (!this.ctx || !this.gate('pokerWin', 0.3)) return;
    [67, 71, 74, 79].forEach((m, i) => {
      this.voice(NOTE(m), 0.26, 'triangle', 0.075, { when: i * 0.08, attack: 0.004 });
      this.voice(NOTE(m), 0.12, 'square', 0.018, { when: i * 0.08, filter: 1800 });
    });
    this.voice(NOTE(83), 0.6, 'triangle', 0.06, { when: 0.34, attack: 0.01 });
    this.voice(NOTE(55), 0.6, 'sine', 0.05, { when: 0.34, attack: 0.01 });
    [1760, 2093, 1976].forEach((f, i) => this.voice(f, 0.12, 'triangle', 0.03, { when: 0.4 + i * 0.05 }));
    this.duck(0.25, 0.6);
  }

  /** Проигрыш раздачи: мягкое нисходящее «эх» (минор) и глухой стук по столу — без драмы defeat(). */
  pokerLose(): void {
    if (!this.ctx || !this.gate('pokerLose', 0.3)) return;
    this.voice(NOTE(64), 0.22, 'triangle', 0.07, { attack: 0.01 });
    this.voice(NOTE(63), 0.22, 'triangle', 0.065, { when: 0.16, attack: 0.01 });
    this.voice(NOTE(60), 0.5, 'triangle', 0.06, { when: 0.32, attack: 0.015, slideTo: NOTE(59) });
    this.voice(NOTE(48), 0.5, 'sine', 0.05, { when: 0.32, attack: 0.02 });
    this.voice(140, 0.1, 'sine', 0.08, { when: 0.32, slideTo: 70, attack: 0.003 });
    this.noise(0.06, 0.04, 500, 0.32, 'lowpass', undefined, 0.003);
    this.duck(0.2, 0.6);
  }

  // ---------------- v0.7: подсчёт заклинаний ----------------

  /**
   * Срабатывание заклинания в фазе. kind: 'add' — +Сила (сухой щелчок), 'mult' — ×Множ. (звонкий удар, тяжелее).
   * step — номер срабатывания в текущей фазе (0, 1, 2…): питч растёт по пентатонике, как в Balatro.
   * Полифония ограничена гейтом: при ускорении ×3 звуки не сливаются в кашу.
   */
  spellTrigger(kind: 'add' | 'mult', step: number): void {
    if (!this.ctx) return;
    const semis = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const s = semis[Math.min(Math.max(0, Math.floor(step)), semis.length - 1)];
    if (kind === 'add') {
      if (!this.gate('spellAdd', 0.035)) return;
      const f = NOTE(69 + s);                                // A4 → A6 максимум (≈1760 Гц)
      this.voice(f, 0.07, 'triangle', 0.08, { attack: 0.002 });
      this.voice(f * 2, 0.035, 'square', 0.014, { filter: 2400, attack: 0.002 });
      this.noise(0.025, 0.045, 2200, 0, 'bandpass', undefined, 0.002, 1.6);
    } else {
      if (!this.gate('spellMult', 0.06)) return;
      const f = NOTE(57 + s);                                // на октаву ниже +Силы: «вес»
      // удар: низ + металлический корпус + квинта-звон
      this.voice(f / 2, 0.22, 'sine', 0.13, { slideTo: f / 3, attack: 0.003 });
      this.voice(f, 0.3, 'triangle', 0.09, { attack: 0.003 });
      this.voice(f * 1.5, 0.38, 'triangle', 0.05, { when: 0.01, attack: 0.004 });
      this.voice(f * 2.01, 0.45, 'sine', 0.03, { when: 0.015, attack: 0.006 });
      this.voice(f, 0.12, 'square', 0.025, { filter: 1300, attack: 0.002 });
      this.noise(0.06, 0.07, 1400, 0, 'bandpass', 500, 0.002, 1);
      this.duck(0.12, 0.12);
    }
  }

  /** Джокеры усилили друг друга: k-й в цепочке, каждый следующий выше. */
  jokerChain(k: number): void {
    if (!this.ctx) return;
    const semis = [0, 4, 7, 12, 16];
    const f = NOTE(72 + semis[Math.min(k, semis.length - 1)]);
    this.voice(f, 0.32, 'triangle', 0.09, { attack: 0.003 });
    this.voice(f * 2, 0.4, 'sine', 0.04, { when: 0.01, attack: 0.004 });
  }

  /** Стихийная пассивка (артефакт сработал от стихии): короткий окрашенный акцент. */
  elementPassive(el: 'fire' | 'water' | 'earth' | 'air'): void {
    if (!this.ctx || !this.gate(`passive-${el}`, 0.08)) return;
    switch (el) {
      case 'fire': // треск углей + тёплый подъём
        for (let k = 0; k < 3; k++) this.noise(0.02, 0.05, 1800 + rnd() * 900, k * 0.035 + rnd() * 0.01, 'bandpass', undefined, 0.002, 2);
        this.voice(NOTE(62), 0.22, 'sawtooth', 0.04, { slideTo: NOTE(69), filter: 1100, attack: 0.02 });
        this.noise(0.25, 0.04, 500, 0, 'lowpass', 1400, 0.05, 0.8);
        break;
      case 'water': // капля: синус с быстрым скольжением вверх + рябь
        this.voice(NOTE(74), 0.12, 'sine', 0.08, { slideTo: NOTE(81), attack: 0.003 });
        this.voice(NOTE(79), 0.1, 'sine', 0.045, { when: 0.09, slideTo: NOTE(86), attack: 0.003 });
        this.noise(0.3, 0.02, 900, 0.03, 'bandpass', 1600, 0.08, 3);
        break;
      case 'earth': // глухой каменный стук и гул
        this.voice(NOTE(38), 0.3, 'sine', 0.14, { slideTo: NOTE(33), attack: 0.004 });
        this.voice(NOTE(45), 0.18, 'triangle', 0.06, { attack: 0.004 });
        this.noise(0.12, 0.08, 450, 0, 'lowpass', 180, 0.003, 0.7);
        break;
      case 'air': // свист ветра: фильтрованный шум с движущейся полосой + флажолет
        this.noise(0.32, 0.05, 700, 0, 'bandpass', 2200, 0.08, 4);
        this.voice(NOTE(76), 0.25, 'triangle', 0.035, { when: 0.06, slideTo: NOTE(83), attack: 0.06 });
        break;
    }
  }

  // ---------------- v0.7: бустер-паки ----------------

  /** Вскрытие пака: треск печати → шорох обёртки → мягкая вспышка. ~0.5 с. */
  packOpen(): void {
    if (!this.ctx || !this.gate('packOpen', 0.3)) return;
    // треск сургучной печати
    for (let k = 0; k < 4; k++) {
      const t = k * 0.03 + rnd() * 0.012;
      this.noise(0.022, 0.08 * (1 - k * 0.15), 1500 + rnd() * 1200, t, 'bandpass', undefined, 0.002, 1.8);
    }
    this.voice(180, 0.06, 'triangle', 0.06, { slideTo: 120, attack: 0.002 });
    // шорох/разрыв бумаги
    this.noise(0.22, 0.07, 1200, 0.12, 'bandpass', 2600, 0.02, 0.9);
    this.noise(0.12, 0.04, 2000, 0.2, 'highpass', undefined, 0.01, 0.7);
    // вспышка: мягкий восходящий шум + мажорная квинта
    this.noise(0.3, 0.03, 600, 0.3, 'bandpass', 2400, 0.12, 1.2);
    this.voice(NOTE(67), 0.4, 'triangle', 0.05, { when: 0.36, attack: 0.03 });
    this.voice(NOTE(74), 0.4, 'triangle', 0.04, { when: 0.38, attack: 0.03 });
  }

  /** Переворот карты из пака: короткий бумажный «флип». i — номер карты в серии (задержка). */
  cardFlip(i = 0): void {
    if (!this.ctx || !this.gate(`flip${i}`, 0.03)) return;
    const w = i * 0.06;
    this.noise(0.06, 0.07, 900, w, 'bandpass', 2000, 0.01, 1.1);
    this.noise(0.02, 0.04, 2400, w + 0.055, 'bandpass', undefined, 0.002, 1.5);
  }

  /**
   * Звук редкости при раскрытии карты.
   * common/uncommon/rare — короткий звон по ступени; epic (фиолет) — мерцающий аккорд;
   * legendary — колокол с длинным хвостом; cursed — низкий диссонантный гул.
   */
  packRarity(r: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'cursed'): void {
    if (!this.ctx || !this.gate('rarity', 0.12)) return;
    switch (r) {
      case 'common':
        this.voice(NOTE(72), 0.16, 'triangle', 0.05);
        break;
      case 'uncommon':
        this.voice(NOTE(72), 0.14, 'triangle', 0.05);
        this.voice(NOTE(76), 0.2, 'triangle', 0.05, { when: 0.07 });
        break;
      case 'rare':
        [72, 76, 79].forEach((m, i) => this.voice(NOTE(m), 0.25, 'triangle', 0.055, { when: i * 0.06 }));
        this.voice(NOTE(84), 0.4, 'sine', 0.035, { when: 0.18, attack: 0.01 });
        break;
      case 'epic': { // мерцающий лидийский аккорд с тремоло (быстрые повторы), фиолетовый «блеск»
        const chord = [62, 66, 69, 73, 76];                  // Dmaj7 + #11-окрас
        chord.forEach((m, i) => {
          this.voice(NOTE(m), 0.9, 'triangle', 0.04, { when: i * 0.04, attack: 0.03, detune: (i % 2 ? 6 : -6) });
        });
        for (let k = 0; k < 6; k++) {
          this.voice(NOTE(k % 2 ? 81 : 78), 0.08, 'sine', 0.025, { when: 0.2 + k * 0.07, attack: 0.005 });
        }
        this.noise(0.7, 0.015, 1500, 0.1, 'bandpass', 2400, 0.2, 2);
        this.duck(0.2, 0.6);
        break;
      }
      case 'legendary': { // колокол: неровные обертоны, длинный хвост, глубокий низ
        this.mBell(this.sfxBus, NOTE(60), this.ctx.currentTime + 0.02, 0.12, 3.2); // голос в музыкальном пуле, сам останавливается
        this.voice(NOTE(48), 1.6, 'sine', 0.1, { attack: 0.01 });
        this.voice(NOTE(72), 1.4, 'sine', 0.05, { when: 0.02, attack: 0.005 });
        this.voice(NOTE(72) * 2.76, 0.9, 'sine', 0.015, { when: 0.02, attack: 0.005 });
        [67, 72, 76, 79].forEach((m, i) => this.voice(NOTE(m), 0.6, 'triangle', 0.035, { when: 0.35 + i * 0.09, attack: 0.02 }));
        this.duck(0.4, 1.2);
        break;
      }
      case 'cursed': // мрачный аккорд: малая секунда + тритон в низу, медленная атака, «вдох»
        this.noise(0.4, 0.04, 300, 0, 'bandpass', 900, 0.3, 1.5);
        this.voice(NOTE(38), 1.4, 'sawtooth', 0.05, { filter: 420, attack: 0.2 });
        this.voice(NOTE(39), 1.4, 'sawtooth', 0.04, { filter: 420, attack: 0.25, detune: -10 });
        this.voice(NOTE(44), 1.2, 'triangle', 0.05, { when: 0.1, attack: 0.2 });
        this.voice(NOTE(62), 1.0, 'sine', 0.025, { when: 0.3, slideTo: NOTE(61), attack: 0.2 });
        this.duck(0.35, 1.1);
        break;
    }
  }

  // ---------------- v0.7: холдем ----------------

  /** Окончания активных «фишечных» звуков: одновременно не больше 2 (3–4 игрока за столом). */
  private chipEnds: number[] = [];
  private chipSlot(dur: number): boolean {
    const ctx = this.ctx;
    if (!ctx || this.paused) return false;
    const now = ctx.currentTime;
    this.chipEnds = this.chipEnds.filter((e) => e > now);
    if (this.chipEnds.length >= 2) { this.stats.sfxGated++; return false; }
    this.chipEnds.push(now + dur);
    return true;
  }

  /** Ставка/колл (raise=false) или рейз (raise=true, больше фишек + сдвиг стопки). Лимит полифонии фишек — 2. */
  holdemBet(raise = false): void {
    if (!this.ctx || !this.chipSlot(raise ? 0.35 : 0.25)) return;
    const n = raise ? 5 : 3;
    for (let k = 0; k < n; k++) {
      const t = k * (0.04 + rnd() * 0.015);
      const a = 1 - k * 0.12;
      this.noise(0.022, 0.06 * a, 2600 + rnd() * 700, t, 'bandpass', undefined, 0.002, 2);
      this.voice(1700 + rnd() * 400, 0.035, 'triangle', 0.028 * a, { when: t, attack: 0.002 });
    }
    if (raise) this.noise(0.1, 0.035, 900, n * 0.045, 'bandpass', 600, 0.01, 0.9); // стопку двигают по сукну
  }

  /** Олл-ин: стопка фишек с грохотом в банк + низкий акцент. */
  holdemAllIn(): void {
    if (!this.ctx || !this.gate('allIn', 0.4)) return;
    this.noise(0.18, 0.06, 800, 0, 'bandpass', 500, 0.02, 0.8);   // толкают обеими руками
    for (let k = 0; k < 8; k++) {
      const t = 0.08 + k * 0.025 + rnd() * 0.012;
      this.noise(0.02, 0.05 * (1 - k * 0.08), 2400 + rnd() * 900, t, 'bandpass', undefined, 0.002, 2);
    }
    this.voice(NOTE(40), 0.45, 'sine', 0.16, { when: 0.06, slideTo: NOTE(33), attack: 0.004 });
    this.voice(NOTE(52), 0.4, 'sawtooth', 0.04, { when: 0.06, filter: 600, attack: 0.01 });
    this.voice(NOTE(59), 0.5, 'triangle', 0.04, { when: 0.12, attack: 0.02 });
    this.duck(0.3, 0.5);
  }

  /** Фолд: карты сбрасывают в сторону — два свуша и шлепок. */
  holdemFold(): void {
    if (!this.ctx || !this.gate('fold', 0.15)) return;
    this.noise(0.08, 0.06, 1600, 0, 'bandpass', 700, 0.01, 0.9);
    this.noise(0.08, 0.05, 1400, 0.03, 'bandpass', 600, 0.01, 0.9);
    this.noise(0.04, 0.04, 500, 0.1, 'lowpass', undefined, 0.002, 0.7);
  }

  /** Чек: два стука костяшками по столу. */
  holdemCheck(): void {
    if (!this.ctx || !this.gate('check', 0.15)) return;
    for (let k = 0; k < 2; k++) {
      this.voice(190, 0.06, 'sine', 0.11, { when: k * 0.11, slideTo: 120, attack: 0.002 });
      this.noise(0.03, 0.05, 900, k * 0.11, 'bandpass', undefined, 0.002, 1.2);
    }
  }

  /** Раздача борда по улице: flop — 3 карты веером, turn/river — 1 карта с акцентом (river ниже и весомее). */
  holdemStreet(street: 'flop' | 'turn' | 'river'): void {
    if (!this.ctx || !this.gate('street', 0.2)) return;
    if (street === 'flop') {
      for (let i = 0; i < 3; i++) this.cardDeal(i);
      this.voice(NOTE(64), 0.25, 'triangle', 0.035, { when: 0.2, attack: 0.01 });
    } else {
      this.cardDeal(0);
      const m = street === 'turn' ? 67 : 62;
      this.voice(NOTE(m), 0.3, 'triangle', 0.04, { when: 0.07, attack: 0.01 });
      this.voice(NOTE(m - 12), 0.35, 'sine', street === 'river' ? 0.07 : 0.04, { when: 0.07, attack: 0.01 });
    }
  }

  // ---------------- v0.7: пятая руна ----------------

  /** Пятая руна, ломка правил: «сдвиг реальности» — расходящаяся пара тонов, обратный вдох, глухой щелчок. */
  fifthRune(): void {
    if (!this.ctx || !this.gate('fifthRune', 0.5)) return;
    this.noise(0.3, 0.04, 300, 0, 'bandpass', 1600, 0.28, 2);        // обратный вдох
    this.voice(NOTE(62), 0.5, 'triangle', 0.06, { slideTo: NOTE(69), attack: 0.06 });
    this.voice(NOTE(62), 0.5, 'triangle', 0.05, { slideTo: NOTE(55), attack: 0.06, detune: 7 });
    this.voice(NOTE(50), 0.5, 'sawtooth', 0.03, { slideTo: NOTE(57), filter: 700, attack: 0.08 });
    this.voice(150, 0.12, 'sine', 0.14, { when: 0.32, slideTo: 60, attack: 0.003 });  // «щелчок» встающего на место
    [74, 78, 81].forEach((m, i) => this.voice(NOTE(m), 0.3, 'sine', 0.03, { when: 0.36 + i * 0.05, attack: 0.01 }));
    this.duck(0.25, 0.5);
  }

  // ---------------- реакции пар стихий ----------------

  /** Реакция пары. id — из reactions.json, n — размах 1..5: громкость и длина растут с ним, на 5 — короткий вдох перед ударом. */
  explosion(id: 'steam' | 'magma' | 'flare' | 'storm' | 'sandwall' | 'spring', n = 1): void {
    if (!this.ctx || !this.gate('explosion', 0.12)) return;
    const k = Math.min(5, Math.max(1, Math.round(n)));
    const p = 0.55 + k * 0.09;                // 0.64..1.0
    const len = 0.7 + k * 0.12;               // длина хвоста
    const big = k >= 5;
    const w = big ? 0.09 : 0;                 // хит-стоп: вдох, затем удар
    if (big) this.noise(0.09, 0.05, 400, 0, 'bandpass', 2400, 0.08, 2);
    switch (id) {
      case 'steam': // шипение пара: широкий высокий шум с длинным спадом + свист чайника
        this.noise(0.35 * len, 0.13 * p, 5000, w, 'highpass', 2500, 0.01, 0.6);
        this.noise(0.5 * len, 0.07 * p, 2600, w + 0.03, 'bandpass', 1400, 0.05, 1.5);
        this.voice(NOTE(88), 0.3 * len, 'sine', 0.02 * p, { when: w + 0.05, slideTo: NOTE(84), attack: 0.06 });
        this.voice(110, 0.15, 'sine', 0.12 * p, { when: w, slideTo: 60, attack: 0.003 });
        break;
      case 'magma': // гул магмы: низкий рокот, бульканье, треск
        this.voice(55, 0.8 * len, 'sawtooth', 0.09 * p, { when: w, slideTo: 38, filter: 260, attack: 0.02 });
        this.voice(82, 0.6 * len, 'sine', 0.14 * p, { when: w, slideTo: 45, attack: 0.005 });
        this.noise(0.6 * len, 0.1 * p, 300, w, 'lowpass', 120, 0.01, 0.8);
        for (let i = 0; i < 2 + k; i++) this.voice(160 + rnd() * 120, 0.07, 'sine', 0.05 * p,
          { when: w + 0.1 + i * 0.09 + rnd() * 0.03, slideTo: 320 + rnd() * 200, attack: 0.004 });
        break;
      case 'flare': // вспышка: яркий щелчок, восходящая искра, звон
        this.noise(0.05, 0.12 * p, 3500, w, 'bandpass', undefined, 0.001, 1);
        this.voice(NOTE(76), 0.2, 'square', 0.05 * p, { when: w, slideTo: NOTE(96), filter: 3500, attack: 0.002 });
        for (let i = 0; i < 2 + k; i++) this.noise(0.02, 0.05 * p, 2500 + rnd() * 2500, w + 0.05 + i * 0.04 + rnd() * 0.02, 'bandpass', undefined, 0.001, 2.5);
        [84, 88, 91].forEach((m, i) => this.voice(NOTE(m), 0.35 * len, 'triangle', 0.03 * p, { when: w + 0.06 + i * 0.03, attack: 0.005 }));
        break;
      case 'storm': // гроза: треск разряда и раскат
        this.noise(0.08, 0.14 * p, 4500, w, 'highpass', undefined, 0.001, 0.7);
        this.voice(NOTE(84), 0.08, 'square', 0.04 * p, { when: w, slideTo: NOTE(60), filter: 3000, attack: 0.001 });
        this.noise(0.9 * len, 0.12 * p, 700, w + 0.06, 'lowpass', 90, 0.04, 0.9);
        this.voice(70, 0.7 * len, 'sine', 0.12 * p, { when: w + 0.06, slideTo: 40, attack: 0.03 });
        break;
      case 'sandwall': // песчаная стена: тяжёлый каменный удар + шуршащий осып
        this.voice(95, 0.3, 'sine', 0.2 * p, { when: w, slideTo: 42, attack: 0.002 });
        this.voice(190, 0.12, 'triangle', 0.08 * p, { when: w, slideTo: 90, attack: 0.002 });
        this.noise(0.08, 0.12 * p, 900, w, 'lowpass', 200, 0.001, 0.8);
        this.noise(0.6 * len, 0.06 * p, 1800, w + 0.06, 'bandpass', 3200, 0.1, 0.8);
        break;
      case 'spring': // родник: бульк-всплеск, рябь капель, светлый аккорд
        this.voice(NOTE(60), 0.15, 'sine', 0.12 * p, { when: w, slideTo: NOTE(72), attack: 0.003 });
        this.noise(0.25, 0.05 * p, 1200, w, 'bandpass', 2400, 0.02, 2);
        for (let i = 0; i < 2 + k; i++) {
          const f = NOTE(pick([79, 81, 84, 86, 88]));
          this.voice(f, 0.08, 'sine', 0.04 * p, { when: w + 0.08 + i * 0.07, slideTo: f * 1.4, attack: 0.002 });
        }
        [67, 72, 76].forEach((m) => this.voice(NOTE(m), 0.6 * len, 'triangle', 0.025 * p, { when: w + 0.1, attack: 0.05 }));
        break;
    }
    this.duck(big ? 0.5 : 0.15 + k * 0.05, big ? 0.35 : 0.2);
  }

  // ---------------- v0.8: резисты ----------------

  /** Руна сыграна в резист врага: глухой «тук» без звона. */
  resistThud(): void {
    if (!this.ctx || !this.gate('resistThud', 0.06)) return;
    this.voice(120, 0.12, 'sine', 0.1, { slideTo: 80, attack: 0.002 });
    this.noise(0.05, 0.05, 400, 0, 'lowpass', 200, 0.002, 0.7);
  }

  /** Враг сменил резист: тихий двухтоновый сигнал с переливом. */
  resistShift(): void {
    if (!this.ctx || !this.gate('resistShift', 0.3)) return;
    this.noise(0.2, 0.025, 800, 0, 'bandpass', 2000, 0.08, 3);
    this.voice(NOTE(69), 0.14, 'triangle', 0.045, { attack: 0.01 });
    this.voice(NOTE(68), 0.22, 'triangle', 0.045, { when: 0.12, attack: 0.01, detune: 12 });
  }

  // ---------------- v0.8: костёр ----------------

  private fireBed: { src: AudioBufferSourceNode; g: GainNode; f: BiquadFilterNode } | null = null;
  private fireTimer: number | null = null;
  private fireStarted = 0;

  /** Треск-эмбиент костра (тихий гул углей + случайные щелчки). Вызывать при входе в сцену костра. */
  campfireStart(): void {
    const ctx = this.ctx;
    if (!ctx || this.fireBed) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 320;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start();
    g.gain.setTargetAtTime(0.035, ctx.currentTime, 0.6);
    this.fireBed = { src, g, f };
    this.fireStarted = ctx.currentTime;
    this.fireTimer = window.setInterval(() => {
      const c = this.ctx;
      if (!c || this.paused) return;
      if (c.currentTime - this.fireStarted > 900) { this.campfireStop(); return; } // страховка: 15 мин
      if (rnd() < 0.35) this.noise(0.012 + rnd() * 0.02, 0.025 + rnd() * 0.035, 1500 + rnd() * 2500, rnd() * 0.1, 'bandpass', undefined, 0.001, 2);
      if (rnd() < 0.04) this.noise(0.05, 0.03, 700, 0, 'bandpass', 300, 0.002, 1.2); // хруст полена
    }, 110);
  }

  /** Гасит треск костра (плавно). Вызывать при выходе из сцены. Повторный вызов безопасен. */
  campfireStop(): void {
    if (this.fireTimer !== null) { clearInterval(this.fireTimer); this.fireTimer = null; }
    const bed = this.fireBed;
    this.fireBed = null;
    const ctx = this.ctx;
    if (!bed || !ctx) return;
    const t = ctx.currentTime;
    bed.g.gain.cancelScheduledValues(t);
    bed.g.gain.setTargetAtTime(0.0001, t, 0.15);
    bed.src.stop(t + 0.8);
    bed.src.onended = () => { bed.src.disconnect(); bed.f.disconnect(); bed.g.disconnect(); };
  }

  private forestBed: { src: AudioBufferSourceNode; g: GainNode; f: BiquadFilterNode; lfo: OscillatorNode; lg: GainNode } | null = null;
  private forestTimer: number | null = null;

  /** Ночной лес главного экрана: ветер в кронах, сверчки, изредка сова и далёкий вой. Поверх — campfireStart(). */
  forestStart(): void {
    const ctx = this.ctx;
    if (!ctx || this.forestBed) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 420;
    f.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    // ветер дышит: медленная волна частоты
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain();
    lg.gain.value = 170;
    lfo.connect(lg).connect(f.frequency);
    src.connect(f).connect(g).connect(this.sfxBus);
    src.start();
    lfo.start();
    g.gain.setTargetAtTime(0.05, ctx.currentTime, 1.5);
    this.forestBed = { src, g, f, lfo, lg };
    let tick = 0, owl = 24, howl = 90;
    this.forestTimer = window.setInterval(() => {
      if (!this.ctx || this.paused) return;
      tick++;
      // два сверчка: короткие трели на разной высоте, вразнобой, с паузами
      if (tick % 5 === 0 && tick % 60 < 42) for (let i = 0; i < 3; i++) this.voice(4300, 0.03, 'sine', 0.012, { when: i * 0.055, attack: 0.006 });
      if (tick % 7 === 3 && (tick + 25) % 80 < 50) for (let i = 0; i < 4; i++) this.voice(3750, 0.026, 'sine', 0.008, { when: i * 0.048, attack: 0.006 });
      if (--owl <= 0) {
        owl = 70 + Math.floor(rnd() * 90);
        [[0, 0.16], [0.42, 0.12], [0.62, 0.42]].forEach(([w, d]) => this.voice(392, d + 0.12, 'sine', 0.05, { when: w, slideTo: 360, attack: 0.04 }));
      }
      if (--howl <= 0) {
        howl = 220 + Math.floor(rnd() * 200);
        this.voice(300, 1.5, 'sine', 0.022, { slideTo: 470, attack: 0.5 });
        this.voice(470, 1.8, 'sine', 0.02, { when: 1.3, slideTo: 330, attack: 0.1 });
      }
    }, 200);
  }

  forestStop(): void {
    if (this.forestTimer !== null) { clearInterval(this.forestTimer); this.forestTimer = null; }
    const b = this.forestBed;
    this.forestBed = null;
    const ctx = this.ctx;
    if (!b || !ctx) return;
    const t = ctx.currentTime;
    b.g.gain.cancelScheduledValues(t);
    b.g.gain.setTargetAtTime(0.0001, t, 0.25);
    b.src.stop(t + 1.2);
    b.lfo.stop(t + 1.2);
    b.src.onended = () => { [b.src, b.f, b.g, b.lfo, b.lg].forEach((n) => n.disconnect()); };
  }

  /** Каменный стук таблички руны (взял/положил). */
  campfireStoneTap(): void {
    if (!this.ctx || !this.gate('stoneTap', 0.05)) return;
    this.voice(NOTE(57), 0.06, 'triangle', 0.07, { slideTo: NOTE(52), attack: 0.001 });
    this.noise(0.03, 0.06, 1600, 0, 'bandpass', 900, 0.001, 1.5);
  }

  /** Табличка ложится в огонь: шипение, взлёт искр, звон. */
  campfireRuneBurn(): void {
    if (!this.ctx || !this.gate('runeBurn', 0.4)) return;
    this.campfireStoneTap();
    this.noise(0.6, 0.07, 3500, 0.04, 'highpass', 1800, 0.04, 0.6);
    this.noise(0.4, 0.06, 400, 0.04, 'lowpass', 1200, 0.08, 0.8);
    for (let i = 0; i < 6; i++) this.noise(0.015, 0.04, 2500 + rnd() * 2500, 0.12 + i * 0.05 + rnd() * 0.03, 'bandpass', undefined, 0.001, 2.5);
    [79, 84, 88].forEach((m, i) => this.voice(NOTE(m), 0.5, 'triangle', 0.03, { when: 0.3 + i * 0.07, attack: 0.005 }));
    this.duck(0.15, 0.4);
  }

  /** Улучшение у костра (руна/ТП): тёплый восходящий звон над углями. */
  campfireUpgrade(): void {
    if (!this.ctx || !this.gate('fireUp', 0.4)) return;
    this.noise(0.4, 0.04, 500, 0, 'bandpass', 2200, 0.15, 1.2);
    [62, 66, 69, 74].forEach((m, i) => this.voice(NOTE(m), 0.45, 'triangle', 0.045, { when: 0.1 + i * 0.07, attack: 0.01 }));
    this.voice(NOTE(50), 0.8, 'sawtooth', 0.03, { when: 0.1, filter: 700, attack: 0.05 });
    this.duck(0.2, 0.5);
  }

  /** Пак мастерства: свиток разворачивается над углями (шорох с подъёмом полосы). */
  masteryScroll(): void {
    if (!this.ctx || !this.gate('scroll', 0.3)) return;
    this.noise(0.05, 0.05, 900, 0, 'bandpass', undefined, 0.002, 1.2);            // снят шнурок
    this.noise(0.45, 0.06, 700, 0.06, 'bandpass', 2600, 0.04, 1.4);              // разворот
    for (let i = 0; i < 4; i++) this.noise(0.03, 0.03, 1800 + i * 300, 0.1 + i * 0.09, 'bandpass', undefined, 0.003, 1.5);
  }

  /** Перелистнули страницу дневника. */
  pageTurn(): void {
    if (!this.ctx || !this.gate('page', 0.12)) return;
    this.noise(0.16, 0.05, 1200, 0, 'bandpass', 3000, 0.05, 1.1);
    this.noise(0.05, 0.04, 2600, 0.14, 'bandpass', 1400, 0.004, 1.4);
  }

  /** Знак на воротах загорелся: стеклянная нота, чем дальше, тем выше. k 0..1. */
  /** Стихии сплетаются: гул набирает высоту, поверх огонь, вода и ветер по очереди. 1,2 с. */
  fusion(): void {
    if (!this.ctx || !this.gate('fusion', 0.5)) return;
    this.voice(NOTE(33), 1.5, 'sawtooth', 0.09, { slideTo: NOTE(52), attack: 0.3, filter: 700 });
    this.voice(NOTE(45), 1.5, 'sine', 0.13, { slideTo: NOTE(64), attack: 0.3 });
    this.noise(1.4, 0.09, 380, 0, 'bandpass', 3000, 0.9, 1.4);
    [0, 0.2, 0.38, 0.54, 0.68, 0.8, 0.9, 0.98, 1.05].forEach((w, i) => this.voice(NOTE([57, 62, 64, 69][i % 4] + (i >> 2) * 5), 0.4, 'triangle', 0.045, { when: w, attack: 0.02 }));
  }

  /** Голос под печатающийся текст: слог за слогом. lich - шепот с эхом, king - камень и глухая медь, man - бормотание. */
  mutter(who: 'lich' | 'king' | 'man' | 'dwarf' | 'dor'): void {
    if (!this.ctx || !this.gate('mutter', who === 'man' || who === 'dwarf' ? 0.085 : who === 'lich' ? 0.15 : 0.11)) return;
    const k = rnd();
    if (who === 'lich') {
      // шепот с эхом (владелец 2026-12-26): две полосы шума, как гласная без голоса, и тот же слог дважды отдается под башней
      const v = pick([[620, 1500], [480, 1900], [760, 1250], [420, 2300], [560, 1050]]), d = 0.13 + k * 0.06, hiss = k > 0.68;
      this.noise(d, 0.64, v[0], 0, 'bandpass', v[0] * 0.86, 0.03, 4); this.noise(d, 0.5, v[1], 0, 'bandpass', v[1] * 1.1, 0.03, 5);
      if (hiss) this.noise(0.1, 0.12, 4600, 0.02, 'bandpass', 3400, 0.03, 1.6);
      this.voice(NOTE(38 + pick([0, 1, 3])), d + 0.1, 'triangle', 0.09, { attack: 0.05, filter: 420 });
      this.noise(d + 0.06, 0.26, v[1] * 0.92, 0.24, 'bandpass', v[1] * 0.8, 0.05, 6); this.noise(d + 0.12, 0.13, v[1] * 0.8, 0.5, 'bandpass', v[1] * 0.66, 0.07, 7);
    }
    else if (who === 'dor') { const n = NOTE(45 + pick([0, 3, 7])); this.voice(n, 0.2, 'triangle', 0.08, { attack: 0.03, filter: 900 }); this.voice(n * 2.01, 0.24, 'sine', 0.022, { attack: 0.05 }); this.noise(0.13, 0.018, 2600, 0, 'bandpass', 1500, 0.04, 2.4); }
// нижние ноты динамик телефона почти не играет: тот же голос звучит и октавой-двумя выше (владелец 2026-12-26: «погромче»)
    else if (who === 'king') { const up = pick([0, 2, 5]); this.voice(NOTE(29 + pick([0, 2, 5])), 0.24, 'triangle', 0.24, { attack: 0.02, filter: 500 }); this.voice(NOTE(41 + pick([0, 2, 5])), 0.2, 'sawtooth', 0.12, { attack: 0.03, filter: 360 }); this.noise(0.1, 0.03, 260, 0, 'lowpass', 120, 0.01, 0.8); this.voice(NOTE(53 + up), 0.2, 'sawtooth', 0.075, { attack: 0.02, filter: 900 }); }
    else this.voice((who === 'dwarf' ? 88 : 125) * (0.9 + k * 0.35), 0.075, 'sawtooth', 0.035, { attack: 0.012, filter: 520 + rnd() * 500 });
  }

  /** Алое слово показалось впервые: уголь вздохнул. */
  scarlet(): void {
    if (!this.ctx || !this.gate('scarlet', 0.4)) return;
    this.noise(0.9, 0.05, 500, 0, 'bandpass', 2200, 0.35, 0.9);
    [57, 58, 65].forEach((m, i) => this.voice(NOTE(m), 1.6, 'sine', 0.05, { when: i * 0.09, attack: 0.15 }));
  }

  /** Падение героя: 0 - шатнуло, 1 - фонарь о пол, 2 - колено, 3 - фонарь разгорается, 4 - круг, 5 - второй круг уносит. */
  heroFall(k: number): void {
    if (!this.ctx || !this.gate(`fall${k}`, 0.2)) return;
    if (k === 0) { this.noise(0.5, 0.07, 700, 0, 'bandpass', 240, 0.06, 0.8); this.voice(NOTE(38), 1.1, 'sine', 0.14, { slideTo: NOTE(33), attack: 0.02 }); }
    if (k === 1) { [[1, 0.06, 0.5], [2.3, 0.03, 0.3], [3.9, 0.015, 0.2]].forEach(([r, v, d]) => this.voice(620 * r, d, 'triangle', v, { attack: 0.002 })); this.noise(0.09, 0.12, 2400, 0, 'highpass', 4200, 0.001, 0.8); this.voice(560, 0.25, 'triangle', 0.03, { when: 0.19, attack: 0.002 }); }
    if (k === 2) { this.voice(92, 0.4, 'sine', 0.3, { slideTo: 44, attack: 0.003 }); this.noise(0.24, 0.12, 420, 0, 'lowpass', 160, 0.004, 0.7); }
    if (k === 3) { this.noise(1.2, 0.07, 300, 0, 'bandpass', 1900, 0.8, 0.8); this.voice(NOTE(38), 2.2, 'sine', 0.13, { slideTo: NOTE(50), attack: 0.6 }); }
    if (k === 4) [50, 57, 62, 65].forEach((m, i) => this.voice(NOTE(m), 3, 'triangle', 0.045, { when: i * 0.14, attack: 0.25, filter: 1500 }));
    if (k === 5) { this.noise(1.5, 0.07, 500, 0, 'bandpass', 3800, 1.1, 0.9); [62, 65, 69, 74, 77].forEach((m, i) => this.voice(NOTE(m), 1.9, 'sine', 0.034, { when: i * 0.17, attack: 0.05 })); this.voice(NOTE(26), 2, 'sine', 0.16, { when: 0.1, attack: 0.5, slideTo: NOTE(38) }); }
  }

  /** Смерть врага: у каждого свой звук под свою картинку (id спрайта). */
  mobDeath(id: string): void {
    if (!this.ctx || !this.gate('death', 0.5)) return;
    const thud = (when: number, v = 0.26, hz = 90): void => { this.voice(hz, 0.4, 'sine', v, { when, slideTo: hz * 0.45, attack: 0.003 }); this.noise(0.22, v * 0.4, 420, when, 'lowpass', 150, 0.004, 0.7); };
    const rocks = (from: number, n: number, gap: number, hz = 700): void => { for (let i = 0; i < n; i++) { const w = from + i * gap * (0.6 + rnd() * 0.8); this.noise(0.12, 0.1 + rnd() * 0.06, hz * (0.5 + rnd()), w, 'bandpass', 180, 0.002, 1.4); if (i % 2 === 0) thud(w, 0.12, 70 + rnd() * 40); } };
    const metal = (when: number, hz: number, v: number, d: number): void => { [1, 1.51, 2.76].forEach((r, i) => this.voice(hz * r, d / (i + 1), 'sine', v / (i + 1), { when, attack: 0.002 })); };
    switch (id) {
      case 'slime': this.voice(210, 0.9, 'sine', 0.16, { when: 0.4, slideTo: 60, attack: 0.05 }); this.noise(1.1, 0.09, 900, 0.5, 'lowpass', 180, 0.1, 5); break;
      case 'raven': this.voice(520, 0.4, 'sawtooth', 0.07, { slideTo: 260, attack: 0.02, filter: 1500 }); for (let i = 0; i < 7; i++) this.noise(0.16, 0.05, 1500, 0.3 + i * 0.17, 'bandpass', 500, 0.05, 0.8); break;
      case 'goblin': this.voice(430, 0.5, 'sawtooth', 0.07, { slideTo: 150, attack: 0.03, filter: 1200 }); thud(1.0); for (let i = 0; i < 6; i++) metal(0.95 + i * 0.09, 2400 + rnd() * 900, 0.03, 0.25); break;
      case 'boar': this.voice(170, 0.9, 'sawtooth', 0.12, { slideTo: 60, attack: 0.05, filter: 520 }); thud(0.7, 0.2); thud(1.5, 0.34, 76); this.noise(0.7, 0.06, 300, 1.75, 'lowpass', 120, 0.25, 0.8); break;
      case 'robber': thud(0.75, 0.2); this.noise(0.6, 0.05, 600, 0.95, 'bandpass', 260, 0.25, 0.9); thud(1.75, 0.3); break;
      case 'wolf': this.voice(330, 1.5, 'triangle', 0.09, { slideTo: 120, attack: 0.2, filter: 900 }); this.noise(1.9, 0.07, 1200, 0.3, 'bandpass', 220, 0.7, 0.8); break;
      case 'drowned': this.noise(2.1, 0.08, 500, 0.1, 'lowpass', 160, 0.5, 3); for (let i = 0; i < 9; i++) this.voice(180 + rnd() * 160, 0.12, 'sine', 0.07, { when: 0.9 + i * 0.16, slideTo: 420, attack: 0.02 }); break;
      case 'toad': this.voice(70, 1, 'sawtooth', 0.12, { slideTo: 190, attack: 0.3, filter: 480 }); this.voice(140, 0.3, 'sine', 0.34, { when: 1, slideTo: 40, attack: 0.002 }); this.noise(0.7, 0.18, 1600, 1, 'lowpass', 220, 0.003, 1.2); break;
      case 'wraith': this.noise(2.2, 0.1, 400, 0, 'bandpass', 1700, 0.9, 2.4); this.voice(NOTE(69), 2, 'sine', 0.05, { slideTo: NOTE(57), attack: 0.4 }); break;
      case 'lich': this.voice(NOTE(33), 2.4, 'sawtooth', 0.1, { slideTo: NOTE(21), attack: 0.1, filter: 420 }); [58, 61, 64].forEach((m, i) => this.voice(NOTE(m), 1.4, 'triangle', 0.04, { when: i * 0.12, attack: 0.3 })); rocks(1.0, 9, 0.1, 1700); this.noise(1.2, 0.07, 2200, 2, 'bandpass', 500, 0.4, 0.8); break;
      case 'rats': for (let i = 0; i < 12; i++) this.voice(1300 + rnd() * 900, 0.09, 'triangle', 0.035, { when: 0.1 + i * 0.1, slideTo: 2100, attack: 0.01 }); this.noise(1.2, 0.05, 1800, 0.3, 'bandpass', 900, 0.3, 1); break;
      case 'guard': for (let i = 0; i < 8; i++) metal(0.35 + i * 0.16 * (0.7 + rnd() * 0.6), 420 + rnd() * 700, 0.07, 0.45); this.voice(NOTE(62), 1.7, 'sine', 0.035, { when: 0.8, slideTo: NOTE(69), attack: 0.5 }); break;
      case 'spider': this.noise(0.6, 0.09, 3200, 0, 'bandpass', 900, 0.05, 3); thud(1.05, 0.24); for (let i = 0; i < 8; i++) this.noise(0.04, 0.06, 2600, 1.2 + i * 0.12, 'bandpass', 1500, 0.002, 4); break;
      case 'golem': rocks(0.2, 4, 0.12, 1100); rocks(0.95, 11, 0.11, 600); thud(1.5, 0.36, 60); break;
      case 'coals': this.noise(1.8, 0.1, 5200, 0, 'highpass', 2200, 0.2, 0.7); for (let i = 0; i < 8; i++) this.noise(0.04, 0.09, 2400, 0.3 + rnd() * 1.6, 'bandpass', 900, 0.002, 2); break;
      case 'ringer': metal(0.05, 196, 0.16, 2.6); metal(0.55, 185, 0.12, 2.2); metal(1.05, 164, 0.1, 1.8); this.noise(0.8, 0.06, 2600, 1.4, 'bandpass', 700, 0.2, 0.8); break;
      case 'furnace': this.voice(60, 1.2, 'sawtooth', 0.12, { slideTo: 170, attack: 0.6, filter: 700 }); this.noise(1.1, 0.08, 600, 0, 'bandpass', 3400, 0.9, 1); this.voice(120, 0.7, 'sine', 0.42, { when: 1.2, slideTo: 30, attack: 0.002 }); this.noise(0.9, 0.26, 1800, 1.2, 'lowpass', 140, 0.003, 0.7); for (let i = 0; i < 6; i++) metal(1.9 + i * 0.12, 380 + rnd() * 500, 0.05, 0.3); break;
      case 'shade': this.noise(1.4, 0.12, 2600, 0, 'bandpass', 160, 1.1, 1.2); [57, 62, 66, 69, 74].forEach((m, i) => this.voice(NOTE(m), 1.6, 'triangle', 0.045, { when: 1.5 + i * 0.05, attack: 0.02 })); break;
      case 'king': this.noise(2.5, 0.09, 1500, 0.1, 'bandpass', 420, 0.6, 0.7); this.voice(NOTE(38), 2.4, 'triangle', 0.07, { slideTo: NOTE(26), attack: 0.4 }); metal(2.1, 520, 0.05, 0.6); break;
      case 'brood': this.voice(300, 1.4, 'sawtooth', 0.09, { slideTo: 90, attack: 0.05, filter: 800 }); this.noise(1.5, 0.07, 700, 0.3, 'lowpass', 200, 0.3, 1.5); for (let i = 0; i < 12; i++) this.voice(1500 + rnd() * 900, 0.08, 'triangle', 0.028, { when: 0.5 + i * 0.12, slideTo: 2300, attack: 0.01 }); break;
      default: this.voice(NOTE(26), 3.2, 'sawtooth', 0.12, { slideTo: NOTE(14), attack: 0.3, filter: 300 }); [50, 57, 62, 69].forEach((m, i) => this.voice(NOTE(m), 1.8, 'triangle', 0.05, { when: 0.4 + i * 0.1, attack: 0.3 })); rocks(1.4, 12, 0.12, 500); this.noise(1.4, 0.09, 1800, 2, 'bandpass', 260, 0.5, 0.7);
    }
  }

  /** Сцены боссов: застыл, душа вырвалась (i - которая), прежний облик, пепел, вдох перед свечой, корона о камень. */
  bossDeath(k: 'freeze' | 'soul' | 'once' | 'ash' | 'breath' | 'crown', i = 0): void {
    if (!this.ctx || !this.gate(`boss-${k}`, 0.08)) return;
    if (k === 'freeze') { this.voice(NOTE(26), 4.2, 'sawtooth', 0.12, { slideTo: NOTE(21), attack: 0.4, filter: 260 }); this.voice(NOTE(27), 4, 'sine', 0.12, { slideTo: NOTE(21), attack: 0.6 }); this.noise(0.5, 0.12, 300, 0, 'lowpass', 90, 0.01, 0.8); }
    else if (k === 'soul') {
      const n = [57, 60, 58, 64, 62, 65, 63, 69, 67, 70, 76][i % 11];
      this.noise(1.3, 0.08, 500, 0, 'bandpass', 2600, 0.12, 1.4); this.voice(NOTE(n), 1.7, 'sine', 0.06, { attack: 0.12, slideTo: NOTE(n + 5) }); this.voice(NOTE(n) * 1.008, 1.5, 'triangle', 0.028, { attack: 0.2, slideTo: NOTE(n + 5) });
      this.voice(NOTE(33 + (i % 3)), 0.6, 'sawtooth', 0.07, { filter: 380, attack: 0.02, slideTo: NOTE(29) });
      if (i === 10) for (let q = 0; q < 6; q++) this.noise(0.08, 0.09, 900, 0.9 + q * 0.17, 'bandpass', 600, 0.002, 2); // барабан
    } else if (k === 'once') [50, 57, 62, 66, 69, 74].forEach((m, q) => this.voice(NOTE(m), 3.4, 'triangle', 0.05, { when: q * 0.2, attack: 0.03 }));
    else if (k === 'ash') { this.noise(2.6, 0.08, 2400, 0, 'bandpass', 500, 0.7, 0.8); [74, 69, 65, 62].forEach((m, q) => this.voice(NOTE(m), 2, 'sine', 0.035, { when: 0.2 + q * 0.42, attack: 0.1 })); }
    else if (k === 'breath') { this.noise(1.3, 0.09, 260, 0, 'bandpass', 900, 0.9, 1.4); this.noise(0.55, 0.16, 1500, 1.5, 'bandpass', 420, 0.03, 0.9); }
    else { const ring = (when: number, v: number): void => { [1, 1.51, 2.76, 4.1].forEach((r, q) => this.voice(740 * r, 1.2 / (q + 1), 'sine', v / (q + 1), { when, attack: 0.002 })); this.noise(0.05, v, 3000, when, 'highpass', 4200, 0.001, 0.8); }; let w = 0; for (const [d, v] of [[0, 0.13], [0.42, 0.09], [0.26, 0.07], [0.17, 0.055], [0.12, 0.045], [0.09, 0.035], [0.07, 0.028], [0.06, 0.022], [0.05, 0.016]]) ring(w += d, v); }
  }

  /** Лич заносит руку: протяжный скрип и вдох. */
  windup(): void {
    if (!this.ctx || !this.gate('windup', 0.2)) return;
    this.voice(NOTE(29), 0.7, 'sawtooth', 0.06, { filter: 420, attack: 0.3, slideTo: NOTE(36) }); this.noise(0.65, 0.05, 300, 0, 'bandpass', 1100, 0.45, 1.6);
  }

  /** Тяжелый шаг короля в темноте: k 0..7 - насколько близко, away - уходит. */
  kingStep(k: number, away: boolean): void {
    if (!this.ctx || !this.gate('kingStep', 0.2)) return;
    const v = away ? 0.06 + k * 0.045 : 0.1 + k * 0.045;
    this.voice(64 + (away ? 0 : k * 1.5), 0.55, 'sine', Math.min(0.42, v * 1.5), { slideTo: 28, attack: 0.004 });
    this.noise(0.3, v * 0.7, 320 + k * 40, 0, 'lowpass', 90, 0.004, 0.8);
    this.noise(0.5, v * 0.16, 1700, 0.12, 'bandpass', 700, 0.06, 1.6); // кольчуга
    this.voice(64, 0.5, 'sine', v * 0.35, { when: 0.42, slideTo: 30, attack: 0.02 }); // эхо под сводом
  }

  /** Нагнетание: k 0..1 - гул густеет и ползет вверх, > 1 - рука у фонаря, < 0 - обрыв в тишину. */
  kingDread(k: number): void {
    if (!this.ctx || !this.gate('kingDread', 0.2)) return;
    if (k < 0) { this.voice(48, 1.6, 'sine', 0.4, { slideTo: 24, attack: 0.003 }); return; }
    const b = 26 + Math.round(k * 5), v = 0.05 + Math.min(1, k) * 0.07, d = k > 1 ? 3 : 1.5;
    this.voice(NOTE(b), d, 'sawtooth', v, { filter: 180 + k * 420, attack: 0.25 }); this.voice(NOTE(b + 1), d, 'sawtooth', v * 0.7, { filter: 160 + k * 380, attack: 0.35 });
    if (k > 0.25) this.voice(NOTE(b + 24), d, 'triangle', v * 0.5, { attack: 0.4 });
    if (k > 0.55) { this.voice(NOTE(b + 25), d, 'triangle', v * 0.45, { attack: 0.4 }); this.voice(NOTE(b + 30), d, 'sine', v * 0.4, { attack: 0.5 }); }
    if (k > 1) { this.voice(NOTE(b + 36), d, 'sawtooth', 0.03, { attack: 1.6, filter: 1400, slideTo: NOTE(b + 41) }); this.noise(2.6, 0.06, 300, 0, 'bandpass', 2600, 2, 1.2); for (let q = 0; q < 6; q++) this.voice(56, 0.2, 'sine', 0.26, { when: q * 0.38, slideTo: 34, attack: 0.003 }); }
  }

  /** Гномья лампа занялась сама: чирк и нота, от лампы к лампе выше. */
  lampOn(i: number): void {
    if (!this.ctx || !this.gate('lampOn', 0.05)) return;
    this.noise(0.18, 0.06, 1100, 0, 'bandpass', 3600, 0.01, 1.2);
    const m = [50, 53, 57, 58, 62, 65, 64, 69, 68, 74][i % 10];
    this.voice(NOTE(m), 1.6, 'triangle', 0.055, { when: 0.04, attack: 0.02 }); this.voice(NOTE(m - 12), 1.2, 'sine', 0.05, { when: 0.04, attack: 0.05 });
  }

  /** Голос под сводами: музыка глохнет, низкий гул с эхом на все время фразы. */
  hallVoice(sec: number): void {
    if (!this.ctx || !this.gate('hallVoice', 3)) return;
    this.duck(0.78, sec);
    this.voice(NOTE(24), sec, 'sawtooth', 0.09, { filter: 150, attack: 1.4 }); this.voice(NOTE(31), sec, 'sine', 0.05, { attack: 1.8 });
    this.noise(sec, 0.035, 240, 0, 'bandpass', 420, 1.6, 1.4);
    for (const [w, m, v] of [[0.4, 41, 0.09], [1.5, 38, 0.06], [2.6, 36, 0.035], [3.6, 36, 0.02]]) this.voice(NOTE(m), 1.6, 'triangle', v, { when: w, attack: 0.3, slideTo: NOTE(m - 3), filter: 420 });
  }

  /** Голос Дора из крон: листва шумит, поверх - холодный низкий тон. */
  dorCall(): void {
    if (!this.ctx || !this.gate('dorCall', 3)) return;
    this.duck(0.6, 4);
    this.noise(4, 0.05, 1500, 0, 'bandpass', 3400, 1.2, 0.7);
    [45, 52, 57, 64].forEach((m, i) => this.voice(NOTE(m), 3.4, i ? 'sine' : 'triangle', 0.07 - i * 0.013, { when: 0.35 + i * 0.12, attack: 0.9, filter: 900 }));
  }

  /** Дор шепчет лесу: три тихих слога без голоса, потом шорох кроны в ответ. */
  dorWhisper(): void {
    if (!this.ctx || !this.gate('dorWhisper', 0.5)) return;
    [[0, 900, 2300], [0.17, 640, 1900], [0.33, 1100, 2700]].forEach(([w, a, b]) => { this.noise(0.13, 0.3, a, w, 'bandpass', a * 0.85, 0.03, 4); this.noise(0.12, 0.2, b, w, 'bandpass', b * 1.1, 0.03, 5); });
    this.noise(1.1, 0.07, 1700, 0.45, 'bandpass', 3600, 0.3, 0.8);
  }

  /** Нота тростниковой дудочки: мягкий тон, дыхание в начале, легкая дрожь. */
  pipe(midi: number, sec: number): void {
    if (!this.ctx) return;
    const f = 440 * 2 ** ((midi - 69) / 12), d = Math.min(1.5, Math.max(0.32, sec * 1.15));
    this.voice(f, d, 'triangle', 0.17, { attack: 0.035, filter: f * 3.2 });
    this.voice(f * 2, d * 0.8, 'sine', 0.035, { attack: 0.05 });
    this.voice(f * 1.005, d, 'sine', 0.05, { attack: 0.09 });
    this.noise(0.1, 0.05, f * 2, 0, 'bandpass', f * 2.4, 0.012, 1.6);
    if (d > 0.5) this.noise(d * 0.8, 0.012, f * 2, 0.06, 'bandpass', f * 2, 0.1, 2);
  }
  /** Длинная нота: звучит ровно, пока держат палец. Возвращает, чем ее оборвать. */
  pipeHold(midi: number, sec: number): () => void {
    const ctx = this.ctx;
    if (!ctx || this.paused) return () => undefined;
    const f = 440 * 2 ** ((midi - 69) / 12), t = ctx.currentTime, g = ctx.createGain(), lp = ctx.createBiquadFilter(), shake = ctx.createOscillator(), deep = ctx.createGain();
    lp.type = 'lowpass'; lp.frequency.value = f * 3.2;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.17, t + 0.05); g.gain.setValueAtTime(0.17, t + Math.max(0.06, sec - 0.08)); g.gain.exponentialRampToValueAtTime(0.0001, t + sec + 0.12);
    shake.frequency.value = 5; deep.gain.setValueAtTime(0, t); deep.gain.linearRampToValueAtTime(f * 0.006, t + 0.45); shake.connect(deep);
    const all: OscillatorNode[] = [shake];
    for (const [k, type] of [[1, 'triangle'], [2, 'sine']] as const) { const o = ctx.createOscillator(), v = ctx.createGain(); o.type = type; o.frequency.value = f * k; v.gain.value = k === 1 ? 1 : 0.2; deep.connect(o.frequency); o.connect(v).connect(lp); all.push(o); }
    lp.connect(g).connect(this.sfxBus);
    all.forEach((o) => { o.start(t); o.stop(t + sec + 0.15); });
    all[0].onended = () => { [lp, g, deep, ...all].forEach((n) => n.disconnect()); };
    return () => { const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0.0001, n, 0.03); };
  }
  /** Серия без ошибок: к дудочке подходит лютня, потом тихий голос леса. */
  pipeBand(midi: number, level: number, beat: number): void {
    if (!this.ctx || level < 1) return;
    const f = 440 * 2 ** ((midi + 12 - 69) / 12);
    [1, 1.5, 2, 1.5].forEach((k, i) => this.voice(f * k, 0.9, 'triangle', 0.05, { when: i * beat * 0.5, attack: 0.005, filter: 2200 }));
    if (level > 1) [1, 1.5, 2].forEach((k, i) => this.voice(f * k, beat * 3.2, 'sine', 0.032 - i * 0.006, { attack: beat * 0.7 }));
  }
  /** Счет перед песней. */
  pipeCount(last: boolean): void {
    if (!this.ctx) return;
    this.voice(last ? 660 : 440, 0.22, 'triangle', 0.13, { attack: 0.004, filter: 1800 });
  }
  /** Мимо ноты: один выдох без тона. */
  pipeMiss(): void {
    if (!this.ctx || !this.gate('pipeMiss', 0.08)) return;
    this.noise(0.14, 0.07, 900, 0, 'bandpass', 500, 0.01, 1.2);
  }
  /** Низ песни: одна тихая струна в начале такта, чтобы слышать счет. */
  pipeBass(midi: number): void {
    if (!this.ctx) return;
    const f = 440 * 2 ** ((midi - 69) / 12);
    this.voice(f, 1.5, 'triangle', 0.1, { attack: 0.006, filter: 700 });
    this.voice(f * 1.5, 1.1, 'sine', 0.03, { attack: 0.01, when: 0.02 });
  }
  /** Пока герой играет, музыка поляны молчит. */
  pipeStage(on: boolean): void {
    if (on) { this.stageTheme = this.wantTheme; this.stopMusic(); }
    else if (this.stageTheme) { this.playTheme(this.stageTheme.id, this.stageTheme.d); this.stageTheme = null; }
  }
  private stageTheme: { id: ThemeId; d: number } | null = null;

  /** Певица Асгала тянет несколько тихих нот без слов. */
  guestSong(): void {
    if (!this.ctx || !this.gate('guestSong', 4)) return;
    ([[0, 440, 1.1], [1, 523.25, 0.9], [1.8, 493.88, 0.8], [2.5, 440, 0.8], [3.2, 392, 1], [4.1, 440, 1.7]] as const).forEach(([when, f, d]) => {
      this.voice(f, d, 'triangle', 0.05, { attack: 0.16, when, filter: 1500 });
      this.voice(f * 2, d * 0.9, 'sine', 0.014, { attack: 0.22, when });
      this.voice(f * 1.004, d, 'sine', 0.03, { attack: 0.2, when });
    });
  }

  /** Вихрь листьев: шорох поднимается и стихает. */
  dorLeaves(): void {
    if (!this.ctx || !this.gate('dorLeaves', 1)) return;
    this.noise(2.6, 0.1, 900, 0, 'bandpass', 3800, 1.1, 0.7);
    for (let i = 0; i < 9; i++) this.noise(0.09, 0.05, 3000 + rnd() * 2200, 0.2 + i * 0.24, 'bandpass', 2400, 0.01, 1.4);
  }

  /** Камень портала трескается светом: сухой щелчок, искра. k 0..1. */
  portalCrack(k: number): void {
    if (!this.ctx || !this.gate('portalCrack', 0.03)) return;
    this.noise(0.05, 0.13 + k * 0.05, 2600 + k * 1800, 0, 'highpass', 5200, 0.001, 1);
    this.noise(0.16, 0.12, 700, 0.01, 'bandpass', 240, 0.002, 1.4);
    this.voice(170 - k * 40, 0.12, 'square', 0.05, { slideTo: 60, filter: 900, attack: 0.001 });
    this.voice(1500 + k * 900, 0.09, 'sawtooth', 0.018, { slideTo: 380, attack: 0.001, when: 0.02 });
  }

  /** Проем наливается: гул поднимается снизу, вязкие всплески, в конце чистый аккорд. */
  portalFill(sec: number): void {
    if (!this.ctx || !this.gate('portalFill', 2)) return;
    this.voice(NOTE(26), sec + 2, 'sawtooth', 0.09, { filter: 220, attack: sec * 0.7, slideTo: NOTE(33) });
    this.noise(sec + 1, 0.09, 180, 0, 'bandpass', 900, sec * 0.6, 1.2);
    for (let i = 0; i < 9; i++) this.voice(130 + (i % 4) * 34, 0.26, 'sine', 0.07, { when: 0.15 + (i * sec) / 9, slideTo: 260 + i * 26, attack: 0.03 });
    [50, 57, 62, 66, 69].forEach((m, i) => this.voice(NOTE(m), 4.2, i > 2 ? 'sine' : 'triangle', 0.05 - i * 0.005, { when: sec * 0.75 + i * 0.12, attack: 0.9 }));
  }

  /** Герой вошел: вязкая волна и тишина. */
  portalEnter(): void {
    if (!this.ctx || !this.gate('portalEnter', 1)) return;
    this.noise(1.1, 0.14, 300, 0, 'bandpass', 2400, 0.5, 0.9);
    this.voice(110, 1.2, 'sine', 0.2, { slideTo: 440, attack: 0.3 }); [62, 69, 74].forEach((m, i) => this.voice(NOTE(m), 2, 'sine', 0.045, { when: 0.35 + i * 0.07, attack: 0.3 }));
  }

  /** Капля в пещере, с эхом. */
  caveDrip(): void {
    if (!this.ctx || !this.gate('caveDrip', 0.3)) return;
    const f = 900 + Math.random() * 500; [0, 0.22, 0.44].forEach((w, i) => this.voice(f, 0.12, 'sine', 0.05 / (1 + i * 1.6), { when: w, slideTo: f * 1.5, attack: 0.002 }));
  }

  glyph(k: number): void {
    if (!this.ctx || !this.gate('glyph', 0.05)) return;
    // без удара и звона: низкий голос всплывает из тишины и гаснет, рядом проходит шепот; вместе знаки складываются в хор
    const m = [38, 45, 50, 52, 53, 57, 58, 64][Math.min(7, Math.floor(k * 8))];
    this.voice(NOTE(m), 2.8, 'sine', 0.075, { attack: 0.9, slideTo: NOTE(m) * 1.012 });
    this.voice(NOTE(m) * 0.994, 2.4, 'sawtooth', 0.03, { attack: 1.1, filter: 420 + k * 260 });
    this.noise(1.1, 0.03, 480 + k * 500, 0.1, 'bandpass', 260, 0.5, 6);
  }

  /** Удар молота по наковальне: лязг с долгим звоном, k 0..2 - чем дальше, тем звонче. */
  anvil(k: number): void {
    if (!this.ctx || !this.gate('anvil', 0.08)) return;
    const f = 1180 + k * 130;
    this.noise(0.05, 0.16, 3200, 0, 'highpass', 5200, 0.001, 0.8);
    this.voice(150, 0.22, 'sine', 0.2, { slideTo: 62, attack: 0.002 });
    [[1, 0.05, 1.3], [1.51, 0.035, 0.9], [2.76, 0.022, 0.6], [4.07, 0.012, 0.35]].forEach(([r, v, d]) => this.voice(f * r, d + k * 0.25, 'sine', v, { attack: 0.001 }));
  }

  /** Створки ворот уходят внутрь: рывок, долгий низкий гул, скрип петель и глухой удар в конце. */
  gateOpen(): void {
    if (!this.ctx || !this.gate('gateOpen', 2)) return;
    this.voice(70, 0.5, 'sine', 0.2, { slideTo: 38, attack: 0.004 });
    this.noise(0.5, 0.12, 420, 0, 'lowpass', 160, 0.01, 0.8);
    this.noise(4.9, 0.22, 110, 0.7, 'lowpass', 210, 0.9, 0.8);
    this.noise(4.6, 0.045, 520, 0.8, 'bandpass', 360, 0.8, 2);
    this.voice(NOTE(24), 5, 'sawtooth', 0.075, { filter: 150, attack: 1, when: 0.6 });
    this.voice(NOTE(24) * 1.012, 5, 'sawtooth', 0.05, { filter: 130, attack: 1.2, when: 0.6 });
    // скрип петель: рваные пилы, каждая чуть ползет по высоте
    [[0.05, 0.36, 118, 164], [0.95, 0.7, 92, 128], [1.75, 0.5, 134, 108], [2.4, 0.9, 98, 146], [3.45, 0.6, 150, 118], [4.2, 0.8, 104, 86]].forEach(([when, d, f, to], i) => {
      this.voice(f, d, 'sawtooth', 0.035, { when, slideTo: to, filter: 1500, filterType: 'bandpass', attack: d * 0.3 });
      this.voice(f * 1.49, d * 0.9, 'square', 0.012, { when: when + 0.02, slideTo: to * 1.52, filter: 2300 + i * 90, filterType: 'bandpass', attack: d * 0.35 });
    });
    this.voice(58, 0.9, 'sine', 0.24, { when: 5.45, slideTo: 30, attack: 0.004 });
    this.noise(0.6, 0.1, 300, 5.45, 'lowpass', 120, 0.005, 0.8);
    [50, 57, 62].forEach((m, i) => this.voice(NOTE(m), 3.6, 'sine', 0.045, { when: 2.4 + i * 0.5, attack: 1 }));
    this.duck(0.35, 5.4);
  }

  /** Фонарь накопил заряд: огонёк занялся. */
  lanternLit(): void {
    if (!this.ctx || !this.gate('lanternLit', 0.6)) return;
    this.noise(0.35, 0.05, 700, 0, 'bandpass', 2400, 0.05, 1);
    [69, 74, 78, 81].forEach((m, i) => this.voice(NOTE(m), 1.1, 'triangle', 0.045, { when: 0.08 + i * 0.09, attack: 0.01 }));
  }

  /** +1 уровень мастерства: тёплый мажорный аккорд; level поднимает тонику. */
  masteryLevelUp(level = 1): void {
    if (!this.ctx || !this.gate('masteryUp', 0.3)) return;
    const r = 60 + [0, 2, 4, 7, 9][Math.min(4, Math.max(0, level - 1))];
    [0, 4, 7, 12].forEach((s, i) => this.voice(NOTE(r + s), 0.9, 'triangle', 0.04, { when: i * 0.04, attack: 0.03 }));
    this.voice(NOTE(r - 12), 1.0, 'sine', 0.06, { attack: 0.04 });
    this.voice(NOTE(r + 19), 0.6, 'sine', 0.02, { when: 0.2, attack: 0.02 });
    this.duck(0.2, 0.6);
  }

  // ---------------- v0.8: трофей покера ----------------

  /** Соперник выбит из-за стола: короткий фанфарный мотив + звон монет. */
  pokerTrophy(): void {
    if (!this.ctx || !this.gate('trophy', 0.6)) return;
    [[67, 0], [72, 0.1], [76, 0.2], [79, 0.3]].forEach(([m, t]) =>
      this.voice(NOTE(m), m === 79 ? 0.5 : 0.12, 'square', 0.04, { when: t, filter: 2200, attack: 0.004 }));
    this.voice(NOTE(84), 0.6, 'triangle', 0.035, { when: 0.3, attack: 0.01 });
    this.voice(NOTE(48), 0.5, 'triangle', 0.06, { when: 0.3, attack: 0.01 });
    [1318, 1760, 1568].forEach((f, i) => this.voice(f, 0.12, 'triangle', 0.035, { when: 0.42 + i * 0.05 }));
    this.duck(0.3, 0.7);
  }

  // ---------------- v0.8: места роуд-муви ----------------

  /**
   * Новое место (подпись места). depth 0..1: 0 — тракт, 1 — погост.
   * Короткая фраза (лад темнеет с глубиной) + плавное затемнение тембра всей музыки.
   */
  placeArrive(depth: number): void {
    const d = Math.min(1, Math.max(0, depth));
    this.setPlaceTone(d);
    if (!this.ctx || !this.gate('place', 1)) return;
    const mode = d < 0.25 ? MODES.ionian : d < 0.5 ? MODES.dorian : d < 0.75 ? MODES.aeolian : MODES.phrygian;
    const root = 62 - Math.round(d * 5);
    [0, 2, 4, 1].forEach((deg, i) => {
      const m = root + mode[deg % 7];
      this.voice(NOTE(m + 12), 0.5, 'triangle', 0.035 * (1 - d * 0.3), { when: i * 0.16, attack: 0.008 });
    });
    if (d >= 0.5) this.voice(NOTE(root - 12), 1.4, 'sawtooth', 0.025, { filter: 500, attack: 0.2, detune: 9 });
    else this.voice(NOTE(root), 0.9, 'sine', 0.03, { when: 0.48, attack: 0.02 });
  }

  /** Только тембр: срез музыки 6 кГц (тракт) → 2.6 кГц (погост), плавно. */
  setPlaceTone(depth: number): void {
    if (!this.ctx) return;
    const d = Math.min(1, Math.max(0, depth));
    this.glide((this.musicIn as BiquadFilterNode).frequency, 6000 - d * 3400, 2.5);
  }

  // ---------------- Музыка: инструменты ----------------

  /** Щипок лютни: треугольник + тихая пила через закрывающийся lowpass. */
  private mPluck(dest: AudioNode, freq: number, t: number, vol: number, dur = 0.9, bright = 1): void {
    const ctx = this.ctx!;
    if (!this.reserve('music', 0)) return;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(Math.min(4500, freq * 6 * bright), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(200, freq * 1.3), t + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const o1 = ctx.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = freq * 1.003;
    const og = ctx.createGain();
    og.gain.value = 0.22;
    o1.connect(f);
    o2.connect(og).connect(f);
    f.connect(g).connect(dest);
    o1.start(t); o2.start(t);
    o1.stop(t + dur + 0.03); o2.stop(t + dur + 0.03);
    this.track('music', 0, g, [o1, o2], [o1, o2, og, f, g], t + dur + 0.03);
  }

  /** Свирель: синус с отложенным вибрато, мягкая атака. */
  private mFlute(dest: AudioNode, freq: number, t: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    if (!this.reserve('music', 0)) return;
    const atk = Math.min(0.06, dur * 0.3);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 4.8 + rnd() * 0.8;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(freq * 0.006, t + Math.min(0.35, dur * 0.6));
    lfo.connect(depth).connect(o.frequency);
    const o2 = ctx.createOscillator(); // лёгкий «дыхательный» обертон
    o2.type = 'triangle';
    o2.frequency.value = freq * 2;
    const g2 = ctx.createGain();
    g2.gain.value = 0.08;
    o2.connect(g2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.setValueAtTime(vol, t + Math.max(atk, dur * 0.6));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g2.connect(g);
    g.connect(dest);
    for (const s of [o, lfo, o2]) { s.start(t); s.stop(t + dur + 0.03); }
    this.track('music', 0, g, [o, lfo, o2], [o, lfo, depth, o2, g2, g], t + dur + 0.03);
  }

  /** Мягкий бас: треугольник через lowpass. */
  private mBass(dest: AudioNode, freq: number, t: number, dur: number, vol: number): void {
    const ctx = this.ctx!;
    if (!this.reserve('music', 1)) return;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 520;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(vol * 0.5, t + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.03);
    this.track('music', 1, g, [o], [o, f, g], t + dur + 0.03);
  }

  /** Перкуссия: kick/frame (бойран)/tom — синус со спадом; snare/tap — шум. */
  private mDrum(dest: AudioNode, kind: 'kick' | 'frame' | 'tom' | 'snare' | 'tap', t: number, vol: number): void {
    const ctx = this.ctx!;
    if (!this.reserve('music', 1)) return;
    const g = ctx.createGain();
    g.connect(dest);
    if (kind === 'kick' || kind === 'frame' || kind === 'tom') {
      const [f0, f1, dur] = kind === 'kick' ? [110, 42, 0.28] : kind === 'frame' ? [95, 62, 0.2] : [150, 85, 0.4];
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f1, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      o.start(t);
      o.stop(t + dur + 0.03);
      this.track('music', 1, g, [o], [o, g], t + dur + 0.03);
    } else {
      const dur = kind === 'snare' ? 0.14 : 0.045;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = kind === 'snare' ? 1400 : 2800;
      f.Q.value = kind === 'snare' ? 0.8 : 1.4;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g);
      src.start(t, rnd() * 0.5);
      src.stop(t + dur + 0.03);
      this.track('music', 1, g, [src], [src, f, g], t + dur + 0.03);
    }
  }

  /** Колокол: два синуса (основной + неровный обертон). */
  private mBell(dest: AudioNode, freq: number, t: number, vol: number, dur = 2.4): void {
    const ctx = this.ctx!;
    if (!this.reserve('music', 0)) return;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const o1 = ctx.createOscillator();
    o1.type = 'sine';
    o1.frequency.value = freq;
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2.76;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.3, t);
    g2.gain.exponentialRampToValueAtTime(0.01, t + dur * 0.4);
    o1.connect(g);
    o2.connect(g2).connect(g);
    g.connect(dest);
    o1.start(t); o2.start(t);
    o1.stop(t + dur + 0.03); o2.stop(t + dur + 0.03);
    this.track('music', 0, g, [o1, o2], [o1, o2, g2, g], t + dur + 0.03);
  }

  /** Дрон: две расстроенные пилы через lowpass, частота среза «дышит» от LFO. */
  private mDrone(dest: AudioNode, freq: number, t: number, dur: number, vol: number, cutoff = 380): void {
    const ctx = this.ctx!;
    if (!this.reserve('music', 2)) return;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    f.Q.value = 2;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.08 + rnd() * 0.06;
    const lfoG = ctx.createGain();
    lfoG.gain.value = cutoff * 0.45;
    lfo.connect(lfoG).connect(f.frequency);
    const o1 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o1.frequency.value = freq;
    o1.detune.value = -9;
    const o2 = ctx.createOscillator();
    o2.type = 'sawtooth';
    o2.frequency.value = freq;
    o2.detune.value = 8;
    const g = ctx.createGain();
    const atk = Math.min(1.5, dur * 0.3);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.setValueAtTime(vol, t + dur - Math.min(1.5, dur * 0.35));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o1.connect(f); o2.connect(f);
    f.connect(g).connect(dest);
    for (const s of [o1, o2, lfo]) { s.start(t); s.stop(t + dur + 0.05); }
    this.track('music', 2, g, [o1, o2, lfo], [o1, o2, lfo, lfoG, f, g], t + dur + 0.05);
  }

  /** Мужской хор на «о-у»: расстроенные пилы через две форманты, медленный вдох. */
  private mChoir(dest: AudioNode, freq: number, t: number, dur: number, vol: number, open = 0): void {
    const ctx = this.ctx!;
    if (!this.reserve('music', 2)) return;
    const g = ctx.createGain(), atk = Math.min(0.9, dur * 0.35);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + atk);
    g.gain.setValueAtTime(vol, t + dur * 0.62);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const mix = ctx.createGain(), nodes: AudioNode[] = [mix, g], srcs: OscillatorNode[] = [];
    for (const det of [-13, 2, 12]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = det + rnd() * 4;
      o.connect(mix); srcs.push(o); nodes.push(o);
    }
    // форманты: «у» 330/700, к «о» 480/860; третий пик - воздух голоса
    for (const [f, q, v] of [[330 + 150 * open, 5, 1], [700 + 160 * open, 7, 0.45], [2350, 9, 0.05]]) {
      const b = ctx.createBiquadFilter(), k = ctx.createGain();
      b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; k.gain.value = v;
      mix.connect(b).connect(k).connect(g); nodes.push(b, k);
    }
    g.connect(dest);
    for (const s of srcs) { s.start(t); s.stop(t + dur + 0.05); }
    this.track('music', 2, g, srcs, nodes, t + dur + 0.05);
  }

  /** Молот по наковальне: негармоничный звон; far - эхо уходит в глубину. */
  private mHammer(dest: AudioNode, t: number, vol: number, far = true): void {
    const ctx = this.ctx!;
    for (const [dt, k] of far ? [[0, 1], [0.42, 0.34], [0.86, 0.14]] : [[0, 1], [0.24, 0.2]]) {
      if (!this.reserve('music', 1)) return;
      const at = t + dt, dur = 1.1, g = ctx.createGain(), lp = ctx.createBiquadFilter(), srcs: OscillatorNode[] = [], nodes: AudioNode[] = [g, lp];
      lp.type = 'lowpass'; lp.frequency.value = (far ? 1900 : 3600) * (dt ? 0.6 : 1);
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * k), at + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      for (const [r, v] of [[1, 1], [1.51, 0.6], [2.37, 0.42], [3.86, 0.22]]) {
        const o = ctx.createOscillator(), a = ctx.createGain();
        o.type = 'sine'; o.frequency.value = 392 * r; a.gain.value = v;
        o.connect(a).connect(lp); srcs.push(o); nodes.push(o, a);
      }
      lp.connect(g).connect(dest);
      for (const s of srcs) { s.start(at); s.stop(at + dur + 0.03); }
      this.track('music', 1, g, srcs, nodes, at + dur + 0.03);
    }
  }

  // ---------------- Музыка: темы и планировщик ----------------

  /** Совместимость: выбирает trail (тьма < 0.7) или dark; та же тема — только плавная смена тьмы. */
  startMusic(darkness: number, deep = false): void {
    this.playTheme(deep ? 'deep' : darkness >= 0.7 ? 'dark' : 'trail', darkness);
  }

  /** Запускает тему с кроссфейдом; если она уже играет — плавно меняет только тьму. */
  playTheme(id: ThemeId, darkness?: number): void {
    const def = THEMES[id];
    if (!def) return;
    const prev = this.current();
    const d = Math.min(1, Math.max(0, darkness ?? prev?.dark ?? this.wantTheme?.d ?? 0));
    this.wantTheme = { id, d };
    this.stopSong();
    const ctx = this.ctx;
    if (!ctx) return;
    if (prev && prev.id === id) { this.setDarkness(d); return; }
    const now = ctx.currentTime;
    if (prev) this.fadeOut(prev, 2.4);
    // не больше одной затухающей темы одновременно
    const fading = this.players.filter((p) => p.fadeEnd !== null);
    while (fading.length > 1) this.killPlayer(fading.shift()!);

    const out = ctx.createGain();
    out.gain.value = 0.0001;
    const main = ctx.createGain();
    main.gain.value = def.main(d);
    const shadow = ctx.createGain();
    shadow.gain.value = def.shadow(d);
    const send = ctx.createGain();
    send.gain.value = def.reverb;
    main.connect(out);
    shadow.connect(out);
    out.connect(this.musicIn);
    out.connect(send).connect(this.reverbIn);
    out.gain.setTargetAtTime(def.level, now + 0.05, prev ? 0.9 : 0.35);
    const p: Player = {
      id, def, out, main, shadow, send, dark: d,
      anchorTime: now + 0.1, anchorStep: 0, step: 0, fadeEnd: null, lastBar: -1,
      scale: def.scale(d), root: def.root(d), prog: [0], progB: [0], arp: ARPS[0],
      motifA: [], motifB: [], variant: 0,
    };
    p.motifA = this.genMotif(def.spb, def.motifDensity);
    p.motifB = this.genMotif(def.spb, def.motifDensity);
    this.players.push(p);
    this.ensureTimer();
  }

  /** Песня барда по кругу, пока ее не сменит тема, другая песня или stopSong(). */
  playSong(id: string): void {
    this.stopMusic();
    const ctx = this.ctx;
    if (!ctx) return;
    const out = ctx.createGain(), send = ctx.createGain();
    out.gain.value = SONG_LEVEL;
    send.gain.value = 0.3;
    out.connect(this.musicIn);
    out.connect(send).connect(this.reverbIn);
    this.song = { id, def: compileSong(songById(id)), out, send, start: ctx.currentTime + 0.7, next: 0 };
    this.ensureTimer();
  }

  /** Какая песня звучит сейчас. */
  get songId(): string | null {
    return this.song?.id ?? null;
  }

  stopSong(): void {
    const s = this.song;
    if (!s || !this.ctx) return;
    this.song = null;
    this.glide(s.out.gain, 0, 0.25);
    // взятые ноты дозвучат в затихающий узел
    window.setTimeout(() => { s.out.disconnect(); s.send.disconnect(); }, 2500);
  }

  private advanceSong(now: number): void {
    const s = this.song;
    if (!s) return;
    for (let guard = 0; guard < 200; guard++) {
      if (s.next >= s.def.events.length) { s.next = 0; s.start += s.def.length; }
      const e = s.def.events[s.next], t = s.start + e.at;
      if (t > now + LOOKAHEAD) return;
      s.next++;
      if (t < now - 0.03 || !this.reserve('music', 1)) continue; // просроченное после фриза пропускаем
      const v = playEvent(this.ctx!, s.out, e, Math.max(now, t));
      this.track('music', 1, v.env, v.srcs, v.nodes, v.end);
    }
  }

  stopMusic(): void {
    this.wantTheme = null;
    this.stopSong();
    for (const p of this.players) if (p.fadeEnd === null) this.fadeOut(p, 1.2);
  }

  /** Плавно меняет тьму текущей темы. */
  setDarkness(darkness: number): void {
    const p = this.current();
    const d = Math.min(1, Math.max(0, darkness));
    if (this.wantTheme) this.wantTheme.d = d;
    if (!p || !this.ctx) return;
    p.dark = d;
    this.glide(p.main.gain, p.def.main(d), 1.5);
    this.glide(p.shadow.gain, p.def.shadow(d), 2);
  }

  private current(): Player | undefined {
    for (let i = this.players.length - 1; i >= 0; i--) if (this.players[i].fadeEnd === null) return this.players[i];
    return undefined;
  }

  private fadeOut(p: Player, sec: number): void {
    const ctx = this.ctx!;
    p.fadeEnd = ctx.currentTime + sec;
    this.glide(p.out.gain, 0, sec / 5);
  }

  private killPlayer(p: Player): void {
    const i = this.players.indexOf(p);
    if (i >= 0) this.players.splice(i, 1);
    // голоса этой темы досыпают в отключённые узлы и освобождаются по onended
    for (const n of [p.out, p.main, p.shadow, p.send]) {
      try { n.disconnect(); } catch { /* ok */ }
    }
  }

  private ensureTimer(): void {
    if (this.timer !== null || this.paused || !this.ctx) return;
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  private stopTimer(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }

  /** Время шага от якоря (без накопления ошибки); свинг — по парам шагов. */
  private stepTime(p: Player, step: number): number {
    const k = step - p.anchorStep;
    const pair = Math.floor(k / 2);
    const base = p.def.stepSec;
    return p.anchorTime + pair * 2 * base + (k % 2 ? base * (1 + p.def.swing) : 0);
  }

  /** После паузы контекста/фриза: переставить якорь на ближайшее будущее, с начала такта. */
  private resync(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const p of this.players) {
      if (this.stepTime(p, p.step) < now) {
        const spb = p.def.spb;
        p.step = Math.ceil((p.step + 1) / spb) * spb;
        p.anchorStep = p.step;
        p.anchorTime = now + 0.08;
        this.stats.resyncs++;
      }
    }
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || this.paused || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    for (const p of [...this.players]) {
      if (p.fadeEnd !== null && now > p.fadeEnd) { this.killPlayer(p); continue; }
      this.advance(p, now);
    }
    this.advanceSong(now);
    if (now - this.lastSweep > 1 || now < this.lastSweep) { this.lastSweep = now; this.sweepVoices(now); }
    if (!this.players.length && !this.song) this.stopTimer();
  }

  private advance(p: Player, now: number): void {
    // Защита от «догоняния»: просроченные шаги пропускаем (чётным числом — сохраняем свинг)
    let t = this.stepTime(p, p.step);
    if (t < now + 0.005) {
      const lag = now + 0.02 - t;
      if (lag > 4) {
        // долгий фриз — начать заново с ближайшего такта
        this.resync();
      } else {
        let n = Math.ceil(lag / p.def.stepSec);
        if (n % 2) n++;
        p.step += n;
        this.stats.stepsSkipped += n;
      }
      this.stats.lateTicks++;
      t = this.stepTime(p, p.step);
    }
    let guard = 0;
    while (t < now + LOOKAHEAD && guard++ < 8) {
      this.playStep(p, t);
      this.stats.stepsPlayed++;
      p.step++;
      t = this.stepTime(p, p.step);
    }
  }

  // --- гармония ---

  private note(p: Player, idx: number): number {
    return p.root + p.scale[mod(idx, 7)] + 12 * Math.floor(idx / 7);
  }

  private genMotif(spb: number, density: number): Motif {
    const len = spb * 2;
    const beat = spb === 6 ? 3 : 2;
    const m: Motif = new Array(len).fill(null);
    let idx = pick([0, 2, 4]);
    let s = 0;
    while (s < len - 1) {
      const strong = s % beat === 0;
      if (rnd() < (strong ? 0.85 : density)) {
        const l = Math.min(len - 1 - s, strong ? pick([1, 2, 2, 3]) : pick([1, 1, 2]));
        idx += pick([-2, -1, -1, 0, 1, 1, 2]);
        if (strong && mod(idx, 2) === 1) idx += rnd() < 0.5 ? 1 : -1; // сильная доля — тон аккорда
        idx = Math.max(-2, Math.min(9, idx));
        m[s] = { idx, len: Math.max(1, l) };
        s += Math.max(1, l);
      } else s++;
    }
    // каденция: последняя нота — тон аккорда, протяжная
    m[len - 1] = null;
    for (let i = len - 2; i >= 0; i--) if (m[i]) { m[i] = { idx: pick([0, 2, 4]), len: Math.max(2, len - i) }; break; }
    return m;
  }

  private mutate(m: Motif): Motif {
    const r = m.map((n) => (n ? { ...n } : null));
    const notes = r.filter((n): n is MotifNote => !!n);
    for (let k = 0; k < 2 && notes.length; k++) pick(notes).idx += pick([-1, 1, 2, -2]);
    return r;
  }

  private barSetup(p: Player, bar: number): void {
    const def = p.def;
    // лад и тоника меняются только на границе такта — без диссонансов посреди фразы
    p.scale = def.scale(p.dark);
    p.root = def.root(p.dark);
    if (bar % 4 === 0) {
      const phrase = Math.floor(bar / 4);
      const progs = def.progs(p.dark);
      if (phrase % 4 === 0) {
        p.prog = pick(progs);
        p.progB = pick(progs);
        p.arp = pick(ARPS);
        if (phrase > 0 && rnd() < 0.6) p.motifA = this.genMotif(def.spb, def.motifDensity);
        p.motifB = this.genMotif(def.spb, def.motifDensity);
        p.variant = Math.floor(rnd() * 3);
      } else if (phrase % 4 === 3) {
        p.motifA = this.mutate(p.motifA);
      }
    }
  }

  private playStep(p: Player, t: number): void {
    const spb = p.def.spb;
    const bar = Math.floor(p.step / spb);
    if (bar !== p.lastBar) { this.barSetup(p, bar); p.lastBar = bar; }
    const inBar = p.step % spb;
    const phrase = Math.floor(bar / 4);
    const pp = phrase % 4;              // форма A A' B A
    const prog = pp === 2 ? p.progB : p.prog;
    const degree = prog[bar % prog.length];
    const chord = (k: number) => this.note(p, degree + k * 2);
    const motif = pp === 2 ? p.motifB : p.motifA;
    const mn = motif[p.step % (spb * 2)];
    const s: StepCtx = { t, bar, inBar, phrase, pp, degree, chord, mn };
    switch (p.id) {
      case 'trail': this.themeTrail(p, s); break;
      case 'tavern': this.themeTavern(p, s); break;
      case 'battle': this.themeBattle(p, s); break;
      case 'boss': this.themeBoss(p, s); break;
      case 'dark': this.themeDark(p, s); break;
      case 'deep': this.themeDeep(p, s); break;
      case 'deepBattle': this.themeDeepBattle(p, s); break;
      case 'deepBoss': this.themeDeepBoss(p, s); break;
      case 'wood': case 'woodBattle': case 'dor': case 'grave':
        if (!this.reserve('music', 6)) break;
        for (const v of woodStep(this.ctx!, p.main, p.id === 'wood' || p.id === 'grave' ? 'walk' : p.id === 'dor' ? 'dor' : 'battle', p.step, t, p.def.stepSec)) this.track('music', 1, v.env, v.srcs, v.nodes, v.end);
        break;
      case 'hush':
        if (s.inBar === 0 && s.bar % 2 === 0) { this.mDrone(p.shadow, NOTE(p.root), t, p.def.stepSec * 16 + 2.5, 0.09, 260); this.mDrone(p.shadow, NOTE(p.root + 7), t, p.def.stepSec * 16 + 2.5, 0.03, 300); }
        if (s.inBar === 0 && s.bar % 4 === 2) this.mDrum(p.main, 'frame', t, 0.06);
        break;
    }
  }

  private melodyFreq(p: Player, s: StepCtx, octave: number): number {
    return NOTE(this.note(p, s.degree + (s.mn?.idx ?? 0)) + 12 * octave);
  }

  private themeTrail(p: Player, s: StepCtx): void {
    const d = p.dark;
    const st = p.def.stepSec;
    const { t, inBar, bar, pp } = s;
    // Лютня: арпеджио; к тьме реже
    const k = p.arp[inBar];
    if (k >= 0 && (inBar === 0 || rnd() < 1 - d * 0.5)) this.mPluck(p.main, NOTE(s.chord(k)), t, 0.13, 0.9, 1 - d * 0.3);
    // Бас-щипок на 1 и 5 восьмую
    if (inBar === 0 || inBar === 4) this.mPluck(p.main, NOTE(s.chord(inBar === 4 && p.variant === 1 ? 2 : 0) - 24), t, 0.17, 1.4, 0.6);
    // Свирель ведёт мотив во 2-й и 4-й фразах формы
    if ((pp === 1 || pp === 3) && s.mn) this.mFlute(p.main, this.melodyFreq(p, s, 1), t, s.mn.len * st * 0.95 + 0.05, 0.055 * (1 - d * 0.4));
    // В B-части лютня подхватывает мотив октавой выше
    if (pp === 2 && s.mn && d < 0.6) this.mPluck(p.main, this.melodyFreq(p, s, 1), t, 0.08, 0.6, 1.2);
    // Шейкер на слабых долях (светлые этапы)
    if (d < 0.5 && inBar % 2 === 1 && pp !== 0) this.mDrum(p.main, 'tap', t, 0.018);
    // Тень: дрон и колокола
    if (inBar === 0 && bar % 2 === 0 && d > 0.15) {
      this.mDrone(p.shadow, NOTE(s.chord(0) - 24), t, st * 16 + 1.2, 0.07, 300 + 200 * (1 - d));
    }
    if (d > 0.35 && inBar === 0 && bar % 2 === 1) this.mBell(p.shadow, NOTE(s.chord(pick([0, 1, 2])) + 12), t, 0.045 * d);
  }

  private themeTavern(p: Player, s: StepCtx): void {
    const st = p.def.stepSec;
    const { t, inBar, pp } = s;
    // «Ум-па-па» в 6/8: бас на 1 и 4, аккордовые щипки между
    if (inBar === 0) this.mBass(p.main, NOTE(s.chord(0) - 24), t, st * 2.5, 0.17);
    if (inBar === 3) this.mBass(p.main, NOTE(s.chord(2) - 24), t, st * 2.5, 0.13);
    if (inBar === 1 || inBar === 4) this.mPluck(p.main, NOTE(s.chord(1)), t, 0.075, 0.35, 0.8);
    if (inBar === 2 || inBar === 5) this.mPluck(p.main, NOTE(s.chord(2)), t, 0.065, 0.3, 0.8);
    // Мелодия джиги: свирель; в 4-й фразе — лютня соло
    if (s.mn) {
      if (pp === 3) this.mPluck(p.main, this.melodyFreq(p, s, 0), t, 0.11, 0.5, 1.1);
      else this.mFlute(p.main, this.melodyFreq(p, s, 1), t, s.mn.len * st * 0.9 + 0.04, 0.05);
    }
    // Бойран
    if (inBar === 0) this.mDrum(p.main, 'frame', t, 0.2);
    else if (inBar === 3) this.mDrum(p.main, 'frame', t, 0.12);
    else if ((inBar === 2 || inBar === 5) && pp !== 0) this.mDrum(p.main, 'tap', t, 0.02);
    // тень — редкий колокол
    if (p.dark > 0.3 && inBar === 0 && s.bar % 4 === 3) this.mBell(p.shadow, NOTE(s.chord(0) + 12), t, 0.035);
  }

  private themeBattle(p: Player, s: StepCtx): void {
    const st = p.def.stepSec;
    const { t, inBar, bar, pp } = s;
    // Остинато баса восьмыми
    const pat = p.variant === 0 ? [0, 0, 12, 0, 0, 0, 12, 7] : p.variant === 1 ? [0, 12, 0, 7, 0, 12, 10, 7] : [0, 0, 7, 0, 12, 0, 7, 10];
    this.mBass(p.main, NOTE(s.chord(0) - 24 + pat[inBar]), t, st * 0.9, 0.15);
    // Барабаны
    if (inBar === 0 || inBar === 4 || (inBar === 7 && bar % 2 === 1) || (inBar === 3 && p.variant === 2)) this.mDrum(p.main, 'kick', t, 0.24);
    if (inBar === 2 || inBar === 6) this.mDrum(p.main, 'snare', t, 0.09);
    if (inBar % 2 === 1) this.mDrum(p.main, 'tap', t, 0.02);
    // Рифф: короткие щипки по мотиву
    if (s.mn && pp !== 2) this.mPluck(p.main, this.melodyFreq(p, s, 0), t, 0.1, 0.28, 1.2);
    // В B-части — протяжная свирель по полутактам
    if (pp === 2 && inBar % 4 === 0) this.mFlute(p.main, NOTE(s.chord(inBar === 0 ? 2 : 1) + 12), t, st * 3.8, 0.05);
    // Тень: дрон на квинте
    if (inBar === 0 && bar % 2 === 0) this.mDrone(p.shadow, NOTE(s.chord(0) - 12), t, st * 16 + 0.6, 0.05, 420);
  }

  private themeBoss(p: Player, s: StepCtx): void {
    const st = p.def.stepSec;
    const { t, inBar, bar, pp } = s;
    // Военные барабаны 3+3+2
    if (inBar === 0) this.mDrum(p.main, 'kick', t, 0.3);
    if (inBar === 3) this.mDrum(p.main, 'tom', t, 0.22);
    if (inBar === 6) this.mDrum(p.main, 'tom', t, 0.18);
    if (inBar === 4 && bar % 2 === 1) this.mDrum(p.main, 'snare', t, 0.08);
    if (inBar === 7 && p.variant !== 0) this.mDrum(p.main, 'tom', t, 0.12);
    // Тяжёлый бас в такт барабанам
    if (inBar === 0 || inBar === 3 || inBar === 6) this.mBass(p.main, NOTE(s.chord(0) - 24), t, st * 2.6, 0.18);
    // Мрачный аккорд — дрон (тоника + квинта) на каждый такт
    if (inBar === 0) {
      this.mDrone(p.shadow, NOTE(s.chord(0) - 12), t, st * 8 + 0.8, 0.055, 480);
      this.mDrone(p.shadow, NOTE(s.chord(0) - 5), t, st * 8 + 0.8, 0.035, 420);
    }
    // Низкая свирель — медленный фригийский мотив
    if ((pp === 1 || pp === 3) && s.mn) this.mFlute(p.main, this.melodyFreq(p, s, 0), t, s.mn.len * st * 0.95 + 0.1, 0.06);
    if (pp === 2 && s.mn && inBar % 2 === 0) this.mPluck(p.main, this.melodyFreq(p, s, 0), t, 0.1, 0.8, 0.7);
    // Тритоновый колокол
    if (inBar === 0 && bar % 4 === 3) this.mBell(p.shadow, NOTE(p.root + 6 + 12), t, 0.04, 3);
  }

  /**
   * Песня гномов: низкие голоса ведут ее в унисон, подголосок держит квинту, октавой выше - тень, чтобы напев был слышен и в телефоне.
   * scale - во сколько раз растянута запись (бой быстрее, песня в нем вдвое длиннее). Возвращает true, пока поют.
   */
  private dirge(p: Player, s: StepCtx, stretch: number, rest: number, vol: number, flat = false): boolean {
    const total = 8 * stretch, bars = DIRGE.length + rest, step = p.step % (bars * total), at = Math.floor(step / total) - rest;
    if (at < 0) return false;
    let from = 0; const pos = step % total, st = p.def.stepSec, open = at >= 8 && at < 12 ? 1 : 0.45;
    for (const [n, len] of DIRGE[at]) {
      if (pos === from * stretch) {
        const semi = flat && n === 2 ? 1 : n, dur = len * stretch * st + (from + len === 8 ? 0.7 : 0.3), low = p.root + semi;
        this.mChoir(p.main, NOTE(low), s.t, dur, vol, open);
        this.mChoir(p.main, NOTE(low + 12), s.t + 0.04, dur, vol * (open === 1 ? 0.5 : 0.24), open);
        if (len >= 4 || open === 1) this.mChoir(p.main, NOTE(low + 7), s.t + 0.03, dur, vol * 0.42, open);
      }
      from += len;
    }
    return true;
  }

  private themeDeep(p: Player, s: StepCtx): void {
    const st = p.def.stepSec, { t, inBar, bar } = s;
    const sing = this.dirge(p, s, 1, 6, 0.15);
    // гул камня под песней не смолкает
    if (inBar === 0 && bar % 2 === 0) { this.mDrone(p.shadow, NOTE(p.root - 12), t, st * 16 + 2, 0.07, 240); this.mDrone(p.shadow, NOTE(p.root - 5), t + 0.4, st * 15 + 2, 0.03, 300); }
    // большие барабаны: редкая поступь, перед песней чаще
    if (inBar === 0) this.mDrum(p.main, 'kick', t, sing ? 0.26 : 0.2);
    if (inBar === 1 && bar % 2 === 1) this.mDrum(p.main, 'kick', t, 0.12);
    if (inBar === 6 && bar % 4 === 3) this.mDrum(p.main, 'tom', t, 0.1);
    // далекий молот: не ровно, будто кто-то еще работает
    if (!sing && ((inBar === 2 && bar % 2 === 1) || (inBar === 5 && bar % 3 === 0))) this.mHammer(p.shadow, t, 0.05);
    if (!sing && inBar === 0 && bar % 3 === 0) this.mChoir(p.main, NOTE(p.root), t, st * 8 + 1, 0.08, 0.1);
  }

  private themeDeepBattle(p: Player, s: StepCtx): void {
    const st = p.def.stepSec, { t, inBar, bar, pp } = s;
    const pat = p.variant === 0 ? [0, 0, 0, 7, 0, 0, 10, 7] : p.variant === 1 ? [0, 0, 12, 0, 0, 7, 0, 10] : [0, 0, 7, 0, 0, 0, 12, 10];
    const sing = this.dirge(p, s, 2, 2, 0.13);
    // под песней бас стоит на тонике, иначе он спорит с напевом
    this.mBass(p.main, NOTE((sing ? p.root : s.chord(0)) - 12 + (sing ? [0, 0, 0, 0, 0, 0, 0, 7][inBar] : pat[inBar])), t, st * 0.9, 0.15);
    if (inBar === 0 || inBar === 3 || (inBar === 6 && bar % 2 === 1)) this.mDrum(p.main, 'kick', t, 0.27);
    if (inBar === 4) this.mDrum(p.main, 'tom', t, 0.16);
    if (inBar % 2 === 1) this.mDrum(p.main, 'tap', t, 0.018);
    // молот держит слабую долю
    if (inBar === 4 && (bar % 2 === 1 || pp === 2)) this.mHammer(p.main, t, 0.045, false);
    if (!sing && s.mn) this.mPluck(p.main, this.melodyFreq(p, s, 1), t, 0.085, 0.28, 1.1);
  }

  private themeDeepBoss(p: Player, s: StepCtx): void {
    const st = p.def.stepSec, { t, inBar, bar } = s;
    // та же песня, спетая у трона: ниже, вторая ступень понижена, под ней тяжелая поступь
    const sing = this.dirge(p, s, 1, 2, 0.17, true);
    if (inBar === 0) { this.mDrum(p.main, 'kick', t, 0.36); this.mBass(p.main, NOTE(p.root - 12), t, st * 3.6, 0.2); }
    if (inBar === 3) this.mDrum(p.main, 'tom', t, 0.2);
    if (inBar === 4) { this.mDrum(p.main, 'kick', t, 0.26); this.mBass(p.main, NOTE(p.root - 12), t, st * 2.6, 0.15); }
    if (inBar === 6 && bar % 2 === 1) this.mDrum(p.main, 'tom', t, 0.17);
    if (inBar === 7 && bar % 4 === 3) this.mDrum(p.main, 'tom', t, 0.2);
    if (inBar === 2 && bar % 2 === 0) this.mHammer(p.shadow, t, 0.075);
    if (inBar === 0) {
      this.mDrone(p.shadow, NOTE(p.root), t, st * 8 + 0.8, 0.05, 300);
      // малая секунда поверх: тьма подпевает
      if (bar % 4 === 3) this.mChoir(p.shadow, NOTE(p.root + 13), t, st * 8 + 0.5, sing ? 0.045 : 0.09, 1);
    }
  }

  private themeDark(p: Player, s: StepCtx): void {
    const st = p.def.stepSec;
    const { t, inBar, bar, pp } = s;
    // Дрон: тоника и квинта, длинные перекрывающиеся голоса
    if (inBar === 0 && bar % 2 === 0) {
      this.mDrone(p.shadow, NOTE(s.chord(0) - 24), t, st * 16 + 2.5, 0.08, 320);
      this.mDrone(p.shadow, NOTE(s.chord(2) - 12), t + st * 2, st * 14 + 2.5, 0.04, 360);
    }
    // Колокола: редкие, из тонов аккорда
    if (rnd() < 0.16 && inBar % 2 === 0) this.mBell(p.shadow, NOTE(s.chord(pick([0, 1, 2])) + pick([12, 12, 24])), t, 0.035 + rnd() * 0.02);
    // Лютня: обрывки арпеджио во 2-й фразе
    if (pp === 1 && inBar < 4) this.mPluck(p.main, NOTE(s.chord(inBar % 3)), t, 0.08, 1.4, 0.6);
    // Далёкая свирель
    if (pp === 2 && s.mn && rnd() < 0.7) this.mFlute(p.main, this.melodyFreq(p, s, 1), t, s.mn.len * st * 0.9 + 0.2, 0.04);
    // Тёплый огонёк надежды: мажорный колокол (относительный мажор) в конце формы
    if (pp === 3 && inBar === 0 && bar % 4 === 0) {
      const r = p.root + 3 + 12;
      [0, 4, 7].forEach((iv, i) => this.mBell(p.main, NOTE(r + iv), t + i * st * 0.5, 0.035, 3));
    }
    // Сердцебиение вдали
    if (p.dark > 0.6 && inBar === 0 && pp !== 3) this.mDrum(p.main, 'frame', t, 0.08);
  }
}

interface StepCtx {
  t: number;
  bar: number;
  inBar: number;
  phrase: number;
  pp: number;
  degree: number;
  chord: (k: number) => number;
  mn: MotifNote | null;
}

export const Sound = new SoundEngineImpl();
