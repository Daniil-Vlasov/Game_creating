import Phaser from 'phaser';
import { type SceneSkip, sceneSkip } from '../ui/sceneSkip';
import { askVow, guardVow } from '../ui/vow';
import { FoeHand } from '../ui/foeHand';
import { artOf } from '../core/wood';
import { DOR_SCALE, DOR_SPRITE, dorKey, gladeBackdrop, gladeTexture, isWoodFoe, sleeper, trophyTexture, woodFoeTexture } from '../ui/woodArt';
import { HERO_F, STAND_LAMP } from '../visual/heroLift';
import { betaOneHit, testMode, woodStart , liveLight } from '../core/testRun';
import { Sound } from '../audio/SoundEngine';
import { Battle, BattleRng, type BEvent } from '../core/battle';
import { ASGAL, GATES_AT, gladeRule, reactionById, PROGRESS, RARITIES, REFORGE, RULES, STR, elementById, statusById, traitById } from '../core/data';
import type { EnemyEvent, EnemyState, PhaseEvent } from '../core/enemyAI';
import { fmt, pluralRu } from '../core/format';
import { game } from '../core/GameState';
import { loseBattle, reviveInBattle, spilled, notePlay, noteSeen, profile, saveRun, foeSeen, traitSeen, winBattle, type RunRecord, type WonBattle } from '../core/save';
import { playDeath } from '../ui/deathFx';
import { lanternLine, playFall } from '../ui/fallScene';
import { lanternGlow, lanternIcon } from '../ui/lantern';
import { isDamaging } from '../core/enemyAI';
import { type PhaseFx, type PhaseScore, type Track, fxText, runeCost } from '../core/scoring';
import { trackTitle } from '../core/economy';
import type { Card, ElementId, EnemyActionType, GlowId, GoldLine, ReactionDef, TraitDef } from '../core/types';
import { PORTRAIT_W, type StatePortrait, type StateRow, type StateSection, openReactionsOverlay, openStateOverlay } from '../ui/reactionsOverlay';
import { GLOW, bold, scorched, waxSeal } from '../ui/scorched';
import { FALLEN, fallenKey } from '../visual/fallen';
import { kingAwakes, kingComes, kingLeaves, lichDies } from '../ui/bossDeath';
import { battleSay, bossTalk, voiceOf } from '../ui/speech';
import { dorDescends, dorPetals, dorRoots, heldTexture, lampDies, dorWhisper } from '../ui/dorScene';
import { vsPoster } from '../ui/vsPoster';
import { LAST, bossEnd, bossLine, bossMet, hasTalk, lastWords, meetBoss, brokenVoice } from '../core/story';
import { CURIO_SLOTS, curioById } from '../core/curios';
import { curioSlot, curiosOpen, openCurio } from '../ui/curioView';
import { HIT, idleFrame, motionSheet, moves, strikeFrame } from '../visual/asgalMotion';
import { sortPlate } from '../ui/sideFrame';
import { menuButton } from '../ui/menuButton';
import { placeFrame } from '../ui/placeView';
import { type Plaque, ScoreRow, scoreTier } from '../ui/scoreBoard';
import { SpellRow } from '../ui/itemWindow';
import { tidyTextures } from '../visual/textureCare';
import { CRACK_AT } from '../visual/lastKing';
import { HallLights } from '../ui/hallLights';
import { BATTLE_TABLE_TOP, backdrop, cardTable, cardView, decorateCard, setPairBadge, type CardView, type SpellView } from '../ui/views';
import { type GlowView, glowAura, glowView } from '../ui/glowCards';
import { SparkFx } from '../ui/sparkFx';
import { TextPool } from '../ui/textPool';
import { type Button, type PixText, FS, H, W, button, fadeTo, panel, topBar, txt } from '../ui/widgets';
import { VIEW_MAX, edgeLeft, edgeRight, fullRect, onViewportChange, pin, vp } from '../ui/viewport';
import { uiPalette } from '../visual/palette';
import { BATTLE_HORIZON, shadowTexture } from '../visual/battleScenery';
import { battleLight } from '../ui/liveLight';
import { depthOf, placeDarkness } from '../visual/places';
import { addVignette, ambientTint, type Scenery } from '../visual/scenery';
import { CARD_H, CARD_W, SLOT } from '../visual/textures';
import { type BoomId, playCaption, playExplosion } from '../visual/markArt';
import { frameTexture } from '../visual/textures';
import { prepaint } from '../visual/prepaint';

const TABLE_TOP = BATTLE_TABLE_TOP;
const HAND_Y = 300;
/** Ряд кнопок боя: низ ≤ 388 — не заходит на строку метки версии (y 391–398; RE-2: планшет 1280×800, «Ударить»). */
const BTN_Y = 372;
const ATK_COLOR = '#ff7a5a';
const DEF_COLOR = '#7ab8ff';
const CURSE_COLOR = '#e0485a';
const ENERGY_COLOR = '#6ac0ff';
const GOOD_COLOR = '#8ae0a0';
const BAR_W = 100;
/**
 * Вид «из-за спины героя»: герой со спины в левом нижнем углу сцены (низ спрятан за краем стола —
 * камера за плечом), враг в анфас справа под колонкой намерения/ярости/HP (~200 px).
 */
const HERO_X = 104;
const HERO_Y = TABLE_TOP + 28;
const HERO_SCALE = 3;
/** Фонарь в руке героя относительно точки опоры спрайта (px при масштабе 3). */
const LANTERN_DX = STAND_LAMP.x * HERO_SCALE;
const LANTERN_DY = STAND_LAMP.y * HERO_SCALE;
const ENEMY_X = 540;
const ENEMY_Y = TABLE_TOP - 6;
const ENEMY_SCALE = 3;
/** Кто шире обычного кадра: король с троном занял бы весь экран и спрятал лицо за строкой HP; Лич - рослый человек, в 1,3 раза выше героя. */
const BIG: Record<string, number> = { snuffer: 2, lich: 1.3 };
/** Колонка врага (П91-5): центр и ширина строк, верх подсказки удара, ряд намерения и резист справа от него. */
const COL_X = ENEMY_X + 2;
const COL_W = 188;
/** Ширина подписи под HP, когда у врага три пассивки. */
const COL_WIDE = 200;
const INTENT_Y = 36;
const COL_HINT_TOP = 50;
const COL_GAP = 1;
const RESIST_X = ENEMY_X + 78;
/** Правый край пары «иконка + число» намерения — левее рамки резиста (RESIST_X − 13) с зазором. */
const INTENT_RIGHT = RESIST_X - 17;
const COL_LEFT = COL_X - COL_W / 2;
/** Высота полос HP и Щита врага (текст 12 px Kurale внутри). */
const HP_H = 12;
const SH_H = 10;
/** Перетаскивание руны: сдвиг пальца, с которого касание становится перестановкой (px логического экрана), и подъём карты. */
const DRAG_START = 7;
const DRAG_LIFT = 24;
/** Парящие враги висят над своей тенью. */
const FLOATING = new Set(['wraith']);
/** Где макушка у врагов Асгала. */
const WOOD_TOP = 112;
const EYES_TOP = 119;
/** Удар, о котором все сказано в самой строке: второй раз теми же словами не повторяем. */
const PLAIN_HIT = new Set(['attack', 'multi']);
/** Темнота боя с Гасителем по фазам. */
const GLOOM = [0.3, 0.48, 0.76];
interface Pose { x: number; y: number; s: number }
/** Во сколько раз касание ускоряет анимацию текущего розыгрыша (подсчёт, удар, ход врага). */
const FAST_SPEED = 3;
/** Пропуск сцены: доиграть мигом. */
const SKIP_SPEED = 60;
/** Бюджет шагов подсчёта фазы, мс (финальный удар — сверх него; вся фаза ≤ 2,5 с без ускорения). */
const SCORE_STEPS_MS = 1050;
/** Размах объявления реакции: чем труднее собрать, тем крупнее. */
const REACTION_RANK: Record<ReactionDef['kind'], number> = { none: 0, pure: 1, pair: 2, all: 3 };
/** Масштаб времени твинов во время хит-стопа. */
const HIT_STOP_SCALE = 0.02;
/**
 * v0.9.1 П91-4 «экран стоит»: камера в бою не трясётся и не вспыхивает. Удар показывают фигуры — одно движение
 * туда-обратно на событие (без колебаний), вспышка на фигуре одна на событие, не чаще FIG.flashGapMs (≤ 3 раз/с).
 */
const FIG = {
  /** Отшатывание врага от удара героя: ≤ 12 px суммарно, туда+обратно ≤ 220 мс. */
  recoilMin: 3, recoilMax: 10, recoilMs: 100,
  /** Выпад врага к герою: сдвиг ≤ 24 px. */
  lungeX: -18, lungeY: 14, lungeScale: 1.15,
  /** Отшатывание героя от удара врага: ≤ 10 px. */
  heroRecoilX: -8, heroRecoilY: 5, heroRecoilMs: 90,
  /** Вспышка на фигуре: длительность ≥ 80 мс; пауза между вспышками одной фигуры (реальное время). */
  flashMs: 110, flashGapMs: 340,
  /** Отшатывание врага от реакции пары. */
  boomRecoil: 5,
} as const;
const ELEMENT_FLASH: Record<string, number> = { fire: 0xff7a3a, water: 0x4aa0ff, earth: 0xc0a050, air: 0xa8f0ff };
const INTENT_COLOR: Record<EnemyActionType, string> = {
  attack: '#ffb0a0', heavy: '#ff4a3a', multi: '#ffb0a0', steal: '#ffd860', silence: CURSE_COLOR, drain: ENERGY_COLOR,
  block: DEF_COLOR, curse: CURSE_COLOR, buff: '#ffb030', heal: '#70e080', charge: '#ff9a40', crush: '#ff3a2a', stagger: '#a8d0ff', words: ENERGY_COLOR, petals: '#f0c0ff', gloom: '#c4b0ff', aura: '#ffe6a0',
};
/** Звук намерения: у новых действий нет своего звука — берём ближайший по смыслу. */
const INTENT_SOUND: Record<EnemyActionType, 'attack' | 'heavy' | 'block' | 'curse' | 'buff' | 'heal' | 'steal' | 'multi'> = {
  attack: 'attack', heavy: 'heavy', multi: 'multi', steal: 'steal', block: 'block', curse: 'curse', buff: 'buff', heal: 'heal',
  silence: 'curse', drain: 'steal', charge: 'buff', crush: 'heavy', stagger: 'steal', words: 'curse', petals: 'multi', gloom: 'curse', aura: 'heal',
};
const STATUS_COLOR: Record<string, string> = {
  burn: '#ff9a4a', weak: '#a8d0ff', vuln: '#ff7a7a',
  thorns: '#a0e090', poison: '#b0d870', frozenShield: '#b0c0d8', silence: CURSE_COLOR, drained: ENERGY_COLOR,
};
const ENEMY_STATUS_ORDER = ['burn', 'weak', 'vuln', 'poison'];
const FOG_COLOR = '#e4eef4';
/** У стаи на экране столько голов, сколько живых. */
const packTexture = (f: EnemyState, hp: number): string => {
  const p = f.rules.pack?.v, key = `enemy-${f.def.sprite}`;
  if (f.def.sprite === DOR_SPRITE) return dorKey(f.phase ? '2' : f.intent.type === 'heavy' ? '1s' : '1'); // перед тяжелым ударом глаза щурятся
  if (f.def.looks) return `${key}-${f.phase + 1}`;
  return p && hp > 0 ? `${key}-${Math.ceil((hp / f.maxHp) * p.n - 1e-9)}` : key;
};
const statusName = (id: string): string => statusById(id)?.name ?? id;

/**
 * Бой v2: ход = энергия + фаза Атаки + фаза Защиты (в каждой 1–4 руны или «Пропустить»), затем ход врага и Тики.
 * Вся логика — core/battle.ts; сцена показывает превью, проигрывает шаги подсчёта и события BEvent[].
 */
export class BattleScene extends Phaser.Scene {
  private b!: Battle;
  private hand: CardView[] = [];
  private slots: SpellView[] = [];
  /** Подпись «Заклинания»: на время подсчёта гаснет, её место занимают точные прибавки слотов. */
  private spellsLabel!: PixText;
  private spellRow!: SpellRow;
  /** uid выбранных рун. */
  private selected = new Set<number>();
  /** 'reforge' — режим Переплавки: выбор 1–3 рун для замены. */
  private mode: 'play' | 'reforge' = 'play';
  /** Второе касание «Ударить» при смертельной потере HP от Крови. */
  private armedSelf = false;
  private outcome: 'win' | 'lose' | null = null;
  /** Бой продолжен со снимка: раздачи и вступления нет. */
  private resumed = false;
  /** Итог проигранного боя: запись забега или null — героя унёс фонарь (undefined — бой идёт). */
  private record: RunRecord | null | undefined;
  /** Фонарь поднимет героя в этом же бою: что случится сразу после вспышки. */
  private revival: BEvent[] | null = null;
  private curseMarks = new Map<CardView, Phaser.GameObjects.GameObject[]>();
  private busy = false;
  /** Открыто окно состояния (врага/героя): зоны значков не реагируют. */
  private stateOpen = false;
  /** Зона значка, на которой начато касание (pointerdown), и id пальца: срабатывает только down → up на ней же. */
  private zoneDown: { zone: Phaser.GameObjects.Rectangle; pointer: number } | null = null;
  /** Касание руны: короткое — выбор, со сдвигом — перестановка (drag). dx — где палец взял карту. */
  private press: { view: CardView; pointer: number; x0: number; y0: number; dx: number; drag: boolean } | null = null;
  /** Удача Вспышки: следующий удар героя показать двойным. */
  private doubleHit = false;
  /** Кровавые имена идут по одному: очередь и то, что уже показано в этой фазе. */
  private blood: Promise<void> = Promise.resolve();
  private bled = new Set<string>();
  /** Идёт анимация розыгрыша (касание экрана ускоряет её). */
  private playing = false;
  /** Текущая скорость анимаций сцены: 1 или FAST_SPEED. */
  private speed = 1;
  private hitStop = false;
  private speedHint!: Phaser.GameObjects.Text;
  private texts!: TextPool;
  private fx!: SparkFx;
  private slotFx: { frame: Phaser.GameObjects.Rectangle; glow: Phaser.GameObjects.Image }[] = [];
  private totalGlow!: Phaser.GameObjects.Image;
  /** Щит героя, показанный на экране (события hit уменьшают его по ходу анимации). */
  private shownShield = 0;
  /** Итог идущей серии ударов врага. */
  private series = { blocked: 0, taken: 0, missed: 0 };
  private seriesBox?: Phaser.GameObjects.Container;
  /** Туман вокруг героя: стоит от реакции до промаха или конца хода врага. */
  private mist: Phaser.GameObjects.Image[] = [];
  private floatSlot = 0;

  private hero!: Phaser.GameObjects.Image;
  private enemy!: Phaser.GameObjects.Image;
  private enemyBar!: Phaser.GameObjects.Rectangle;
  private enemyHpText!: Phaser.GameObjects.Text;
  private intentBox!: Phaser.GameObjects.Container;
  private intentIcon!: Phaser.GameObjects.Image;
  private intentText!: Phaser.GameObjects.Text;
  private intentHint!: Phaser.GameObjects.Text;
  private rageText!: Phaser.GameObjects.Text;
  private muteMark?: Phaser.GameObjects.Container;
  private phaseText!: Phaser.GameObjects.Text;
  private enemyStatusText!: Phaser.GameObjects.Text;
  /** Низ колонки врага (HP, щит, фаза, статусы) — число урона ставится ниже (В-1 v0.9.1). */
  private enemyColBottom = 0;
  /** Асгал: рука рун врага под полосой HP. */
  private foeHand?: FoeHand;
  /** Туман: шанс промаха слева от намерения. */
  private fogBox!: Phaser.GameObjects.Container;
  private fogText!: Phaser.GameObjects.Text;
  /** Резист рядом с намерением. */
  private resistBox!: Phaser.GameObjects.Container;
  private resistIcon!: Phaser.GameObjects.Image;
  private heroStatusText!: Phaser.GameObjects.Text;
  /** Тёмные подложки под строками статусов: строки ложатся на фигуры героя и врага, без подложки их не прочесть. */
  private heroPlate!: Phaser.GameObjects.Rectangle;
  private enemyPlate!: Phaser.GameObjects.Rectangle;
  private turnText!: Phaser.GameObjects.Text;
  private enemyShieldBg!: Phaser.GameObjects.Rectangle;
  private enemyHpBg!: Phaser.GameObjects.Rectangle;
  private intentZone!: Phaser.GameObjects.Rectangle;
  private enemyStatusZone!: Phaser.GameObjects.Rectangle;
  private enemyShieldBar!: Phaser.GameObjects.Rectangle;
  private enemyShieldText!: Phaser.GameObjects.Text;
  private shieldText!: Phaser.GameObjects.Text;
  private energyText!: Phaser.GameObjects.Text;
  private curioBox!: Phaser.GameObjects.Container;
  private curioWin: { close(): void } | null = null;
  private phaseLabel!: Phaser.GameObjects.Text;
  private reactionText!: Phaser.GameObjects.Text;
  private costLine!: Phaser.GameObjects.Text;
  private outcomeLine!: Phaser.GameObjects.Text;
  private atkRow!: ScoreRow;
  private defRow!: ScoreRow;
  private scoreHeads: Phaser.GameObjects.Text[] = [];
  private hintText!: Phaser.GameObjects.Text;
  /** Строка новичку в пустой панели, пока руны не выбраны. */
  private teach!: Phaser.GameObjects.Text;
  /** Какая фаза Дора сейчас на экране: логика уходит вперед на время удара. */
  private formShown = 0;
  private warnText!: Phaser.GameObjects.Text;
  private deckText!: Phaser.GameObjects.Text;
  private confirmBtn!: Button;
  private skipBtn!: Button;
  private reforgeBtn!: Button;
  private refreshBar!: () => void;
  /** HP на полосе, пока идет показ: ядро уже знает итог, а удары еще впереди. */
  private barHp?: number;
  /** Итог уже посчитан, но герой еще не упал: полоса показывает 0 HP и горящий фонарь. */
  private barHeld = false;
  private scenery!: Scenery;
  private lantern!: Phaser.GameObjects.Image;
  private enemyShadow!: Phaser.GameObjects.Image;
  private enemyAura!: Phaser.GameObjects.Image;
  private windLight!: Phaser.GameObjects.Image;
  /** Бой в темноте: завеса над фоном, свет трещины, огонек свечи на столе. */
  private gloom: Phaser.GameObjects.Rectangle | null = null;
  private crack: Phaser.GameObjects.Image | null = null;
  private candle: Phaser.GameObjects.Image[] = [];
  private gloomPhase = -1;
  /** Огни зала у Гасителя: свечи на краю стола, гаснут по одной. */
  private hallLights?: HallLights;
  /** Спрятанные руны, которые игрок уже видит спрятанными. */
  private darkShown = new Set<number>();
  /** Планшет в Кхарадуне: слева столбик диковинок, колода и рука сдвинуты. */
  private tight = false;
  private deckX = 36;
  private curioSize = 46;
  /** Середина руки и наибольший размах центров рун. */
  private handSpan: [number, number] = [W / 2 + 20, 500];
  private readonly darkMarks = new Map<CardView, Phaser.GameObjects.GameObject[]>();
  /** Руны, которые держат корни Дора. */
  /** Руны Света и Тьмы справа от руки, какая выбрана, и дымка или свет за рунами. */
  private glowViews: GlowView[] = [];
  private glowSel: GlowId | null = null;
  private auras = new Map<CardView, { id: GlowId; im: Phaser.GameObjects.Image }>();
  private underText!: Phaser.GameObjects.Text;
  private foeGlow!: Phaser.GameObjects.Container;
  private readonly heldMarks = new Map<CardView, Phaser.GameObjects.GameObject[]>();
  /** Каким действием враг сейчас бьет. */
  private acting = '';
  /** Позы героя и врага: твины двигают их, update() переносит на спрайты (+ дыхание целыми px). */
  private heroPose: Pose = { x: HERO_X, y: HERO_Y, s: HERO_SCALE };
  private enemyPose: Pose = { x: ENEMY_X, y: ENEMY_Y, s: ENEMY_SCALE };
  /** После победы/поражения позы не применяются — работают финальные твины. */
  private posesLocked = false;
  /** Лист движений врага Асгала, идет ли он сейчас и ход его удара 0..1. */
  private alive: string | null = null;
  private moving = false;
  private blow: { k: number } | null = null;
  private enemyLift = 0;
  private foeScale = ENEMY_SCALE;
  private lichSunk = 0;
  /** П91-4: время последней вспышки фигуры (game.loop.time, реальные мс) — не чаще FIG.flashGapMs. */
  private lastFlash = { hero: -1e9, enemy: -1e9 };
  /** Номер сборки сцены: отложенные кадры create() прежнего запуска не трогают новый. */
  private buildGen = 0;

  constructor() {
    super('Battle');
  }

  create(): void {
    tidyTextures(this);
    this.blood = Promise.resolve();
    this.bled.clear();
    this.buildGen++;
    this.cameras.main.fadeIn(300);
    const e = game.enemy;
    const d = game.darkness;
    woodFoeTexture(this, e.sprite);
    if (e.id === 'snuffer') prepaint('Portal', { kind: 'portal' });
    this.foeHand = undefined;
    if (hasTalk(e.id) && !game.resume) Sound.playTheme('hush', d); else this.battleMusic();
    this.hand = [];
    this.glowViews = [];
    this.glowSel = null;
    this.auras.clear();
    this.slots = [];
    this.busy = true; // до конца вступительных событий
    this.stateOpen = false;
    this.zoneDown = null;
    this.press = null;
    this.doubleHit = false;
    this.selected.clear();
    this.mode = 'play';
    this.armedSelf = false;
    this.outcome = null;
    this.curseMarks = new Map();
    this.shownShield = 0;
    this.mist = [];
    this.seriesBox = undefined;
    this.muteMark = undefined;
    this.floatSlot = 0;
    // на случай рестарта сцены посреди хит-стопа или ускоренного розыгрыша
    this.playing = false;
    this.hitStop = false;
    this.speed = 1;
    this.tweens.timeScale = 1;
    this.time.timeScale = 1;
    this.sorts = [];
    this.skip = null;
    // «Продолжить» посреди боя: тот же ход со снимка
    const snap = game.resume;
    game.resume = null;
    this.resumed = false;
    this.record = undefined;
    this.revival = null;
    this.curioWin = null;
    this.b = new Battle(game, e, new BattleRng());
    if (woodStart.half) { woodStart.half = false; this.b.enemy.hp = 1; }
    if (snap) {
      try {
        this.b = Battle.restore(game, e, snap);
        this.resumed = true;
      } catch { /* снимок не читается — бой с начала */ }
    }
    this.b.oneHit = betaOneHit();
    if (testMode() === 'fights') { const back = button(this, 0, 46, 72, 26, STR.fights.back, () => fadeTo(this, 'Fights')).setDepth(60); pin(this, back, 'left', 84); }

    // v0.8: фон боя — текущее место прогулки (тот же кэш текстур, что и при предзагрузке в WalkScene)
    this.scenery = game.wood ? gladeBackdrop(this, artOf(game.wood), TABLE_TOP + 1) : backdrop(this, d, 0, { bottom: TABLE_TOP, seed: 5 + game.node * 13, place: game.place, mode: 'battle', vignette: false });
    if (!game.wood && depthOf(game.place) === 'throne' && !this.b.lights) this.scenery.lamps.forEach((g) => g.setVisible(false)); // лампы тронного зала загорятся только при короле
    const pd = game.wood ? 0 : placeDarkness(game.place, d);
    // образец живого света (0.16.4): только из списка боев, только на тракте
    const live = liveLight() && !game.wood && !depthOf(game.place) ? battleLight(this, { view: vp(), bottom: TABLE_TOP, horizon: BATTLE_HORIZON, lamps: this.scenery.lamps.filter((g) => g.scale > 0.8).map((g) => ({ x: g.x, y: g.y })), moon: { x: 150, y: Math.round(86 - d * 40) }, lamp: { x: HERO_X + LANTERN_DX, y: HERO_Y + LANTERN_DY }, amb: [0.8, 0.84, 1], night: pd > 0.5, sky: pd > 0.5 ? 0xa8b8f0 : 0xffb878, fog: pd > 0.5 ? 0xa8a4c8 : 0xd8b0c8 }) : null;
    // У Пепельной башни поле боя усеяно павшими (v0.13.20): только там, где их не закрывают герой, враг и окно фазы
    if (game.place === 6 && !game.wood) {
      for (const [k, x, y, s, flip] of [[3, -72, 206, 1.7, 0], [4, 470, 196, 1.3, 1], [1, 22, 226, 1.4, 0], [6, 614, 200, 1.2, 1], [7, 704, 226, 1.9, 1]] as const) {
        this.add.image(x, y, fallenKey(this, FALLEN[k])).setOrigin(0.5, 1).setScale(s).setFlipX(!!flip).setTint(ambientTint(Math.min(1, pd * (y < 190 ? 1 : 0.8))));
      }
    }
    // Герой и враг рисуются до стола: низ героя уходит за край стола (камера за плечом)
    this.heroPose = { x: HERO_X, y: HERO_Y, s: HERO_SCALE };
    this.foeScale = e.sprite === DOR_SPRITE && this.b.enemy.phase ? DOR_SCALE.battle : isWoodFoe(e.sprite) ? 1 : BIG[this.b.enemy.def.sprite] ?? ENEMY_SCALE;
    this.enemyPose = { x: ENEMY_X, y: ENEMY_Y, s: this.foeScale };
    this.alive = moves(e.sprite) ? motionSheet(this, e.sprite) : null;
    this.moving = false;
    this.blow = null;
    this.posesLocked = false;
    this.lastFlash = { hero: -1e9, enemy: -1e9 };
    const enemyKey = e.sprite === DOR_SPRITE ? packTexture(this.b.enemy, 1) : `enemy-${e.sprite}`;
    // рослые стоят ближе к столу, ноги за его краем: иначе подписи закрывают голову
    // враги Асгала: макушка на WOOD_TOP, ноги за столом - лицо остается под рукой рун и подписями
    this.enemyLift = isWoodFoe(e.sprite) ? this.woodLift(enemyKey) : FLOATING.has(e.sprite) ? 8 : -Phaser.Math.Clamp((this.textures.get(enemyKey).getSourceImage().height - 35) * 3, 0, 16);
    this.lichSunk = 0;
    this.gloom = this.crack = null;
    this.gloomPhase = -1;
    this.darkMarks.clear();
    this.darkShown = new Set(this.b.dark);
    this.heldMarks.clear();
    if (e.looks) this.gloom = fullRect(this, 0x05030a, 1).setAlpha(0);
    this.enemyShadow = this.add.image(ENEMY_X, ENEMY_Y, shadowTexture(this, this.textures.get(enemyKey).getSourceImage().width)).setScale(this.foeScale);
    this.enemyAura = this.add.image(ENEMY_X, ENEMY_Y - 48, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(game.wood ? 0x9ffff0 : e.looks ? 0xff6a20 : e.boss ? 0xb040ff : 0xff5050).setScale(2.8).setAlpha(game.wood ? 0.12 : 0.16 + d * 0.3);
    this.tweens.add({ targets: this.enemyAura, alpha: this.enemyAura.alpha * 0.6, duration: 1200, yoyo: true, repeat: -1 });
    this.windLight = this.add.image(ENEMY_X, ENEMY_Y - 58, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xff8a20).setVisible(false);
    this.enemy = this.add.image(ENEMY_X, ENEMY_Y, enemyKey).setOrigin(0.5, 1).setScale(this.foeScale).setTint(ambientTint(pd * 0.6));
    if (e.looks) this.crack = this.add.image(ENEMY_X, ENEMY_Y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xb0584a).setAlpha(0.5);
    this.hero = this.add.image(HERO_X, HERO_Y, profile.lantern.charged && !this.b.lampOut ? 'hero-back' : 'hero-back-off').setOrigin(0.5, 1).setScale(HERO_SCALE / HERO_F).setTint(ambientTint(pd * 0.85));
    this.lantern = lanternGlow(this, HERO_X + LANTERN_DX, HERO_Y + LANTERN_DY, 1.5, 0.45 + d * 0.4).setVisible(!this.b.lampOut);
    live?.attach(this.hero, this.enemy, ENEMY_Y);
    this.formShown = this.b.enemy.phase;
    // виньетка неба — по краям видимой области (на телефоне шире 640), низ — у края стола
    const vig = addVignette(this, pd, 5);
    const fitVig = () => { const v = vp(); vig.setPosition(v.left, v.top).setDisplaySize(v.width, TABLE_TOP + 6 - v.top); };
    fitVig();
    onViewportChange(this, fitVig);
    this.candle = cardTable(this, d, TABLE_TOP, 400, !game.wood && game.node > GATES_AT);
    const rule = e.glade ? gladeRule(e.glade) : undefined;
    const bar = topBar(this, rule ? `${e.name} · ${rule.name}` : e.name);
    this.refreshBar = () => bar(this.barHp, !this.barHeld);

    // Сборка делится на кадры под fadeIn (экран ещё тёмный): ни один кадр входа в бой не несёт всю цену create().
    // Кадр 0 — фон, герой, враг, стол; 1 — заклинания и колонка врага; 2 — панель подсчёта и кнопки; 3 — рука; 4 — старт боя.
    this.nextFrame(() => {
      this.buildTopUi();
      this.nextFrame(() => {
        this.buildTableUi();
        this.nextFrame(() => this.begin());
      });
    });
  }

  /**
   * Выполнить fn в начале следующего кадра (после отрисовки текущего). Слушатель снимается на shutdown;
   * если сцену успели остановить или перезапустить — fn не выполняется.
   */
  private nextFrame(fn: () => void): void {
    const gen = this.buildGen;
    const run = () => {
      this.events.off(Phaser.Scenes.Events.SHUTDOWN, drop);
      if (gen === this.buildGen && this.sys.isActive()) fn();
    };
    const drop = () => this.game.events.off(Phaser.Core.Events.PRE_STEP, run);
    this.game.events.once(Phaser.Core.Events.PRE_STEP, run);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, drop);
  }

  /** Кадр 1 сборки: слоты заклинаний, статусы героя, энергия, колонка врага (намерение, HP, резист). */
  private buildTopUi(): void {
    // Слоты заклинаний: касание → окно предмета (описание, перестановка); во время подсчёта недоступны
    this.spellsLabel = txt(this, W / 2, 84, STR.spells, FS.body, '#fff4d0').setStroke('#000000', 2);
    this.spellRow = new SpellRow(this, {
      x: W / 2, y: 52, mode: 'battle',
      canInteract: () => !this.busy,
      onChanged: () => {
        this.slots = this.spellRow.slots;
        this.b.refreshRules();
        this.updatePreview();
        this.settle();
      },
    });
    this.slots = this.spellRow.slots;
    // Вспышки слотов переиспользуются (по паре рамка + свечение на слот)
    this.slotFx = Array.from({ length: RULES.maxSpellSlots }, () => ({
      frame: this.add.rectangle(0, 0, SLOT, SLOT).setDepth(55).setVisible(false),
      glow: this.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(54).setVisible(false),
    }));

    // Герой: Щит над капюшоном, под ним — статусы (Шипы, Застывший щит…)
    this.shieldText = txt(this, HERO_X, 78, '', FS.body, DEF_COLOR).setStroke('#000000', 2);
    this.heroPlate = this.statusPlate();
    this.heroStatusText = txt(this, HERO_X, 118, '', FS.body, '#fff4d0', [0.5, 0]).setStroke('#000000', 2).setWordWrapWidth(150);
    // зона героя: Щит (y≈104) и статусы под ним
    this.addTapZone(HERO_X, 124, 150, 60, () => this.openHeroState());
    // Энергия — слева под кнопкой справочника
    txt(this, 34, 70, STR.v2.energy, FS.body, '#fff4d0').setStroke('#000000', 2);
    this.add.circle(18, 91, 7, 0x1a3a5a).setStrokeStyle(2, 0x6ac0ff);
    this.energyText = txt(this, 32, 91, '', FS.title, ENERGY_COLOR, [0, 0.5]).setStroke('#000000', 2);
    // Над врагом (колонка ~200 px): намерение (иконка + число + подсказка), ярость, HP, Щит врага, фаза, статусы.
    // Колонка поджата на 4–9 px вверх, чтобы крупный спрайт врага (до 108 px) не налезал на текст.
    this.intentBox = this.add.container(ENEMY_X, INTENT_Y);
    this.intentIcon = this.add.image(-4, 0, 'icon-intent-attack').setScale(2).setOrigin(1, 0.5);
    this.intentText = txt(this, 0, 1, '', FS.title, INTENT_COLOR.attack, [0, 0.5]).setStroke('#000000', 2);
    this.intentBox.add([this.intentIcon, this.intentText]);
    // v0.9.1 П91-5: колонка врага раскладывается стопкой сверху вниз (layoutEnemyColumn) по фактической высоте строк Kurale —
    // подсказка удара (1–2 строки), ярость, HP, Щит, фаза босса и статусы не касаются друг друга при любых длинах.
    this.intentHint = txt(this, COL_X, COL_HINT_TOP, '', FS.body, '#ffe8d0', [0.5, 0]).setStroke('#000000', 2)
      .setWordWrapWidth(COL_W).setLineSpacing(-2).setAlign('center');
    this.rageText = txt(this, COL_X, 0, '', FS.body, '#ff6a4a', [0.5, 0]).setStroke('#000000', 2);
    this.enemyHpBg = this.add.rectangle(ENEMY_X, 0, BAR_W + 4, HP_H + 4, 0x120a0e, 0.85).setStrokeStyle(1, 0x5a3a3a);
    this.enemyBar = this.add.rectangle(ENEMY_X - BAR_W / 2, 0, BAR_W, HP_H, 0xd03a4a).setOrigin(0, 0.5);
    this.enemyHpText = txt(this, ENEMY_X, 0, '', FS.body, '#ffffff').setStroke('#000000', 2);
    this.enemyShieldBg = this.add.rectangle(ENEMY_X, 0, BAR_W + 4, SH_H + 4, 0x0a0e1a, 0.85).setStrokeStyle(1, 0x2a4a7a);
    this.enemyShieldBar = this.add.rectangle(ENEMY_X - BAR_W / 2, 0, BAR_W, SH_H, 0x5a9ae0).setOrigin(0, 0.5);
    this.enemyShieldText = txt(this, ENEMY_X, 0, '', FS.body, '#d8ecff').setStroke('#000000', 2);
    if (this.b.enemy.def.runes) this.foeHand = new FoeHand(this, ENEMY_X);
    this.enemyPlate = this.statusPlate();
    this.children.moveBelow(this.enemyPlate as Phaser.GameObjects.GameObject, this.intentBox as Phaser.GameObjects.GameObject);
    this.phaseText = txt(this, COL_X, 0, '', FS.body, CURSE_COLOR, [0.5, 0]).setStroke('#000000', 2);
    this.enemyStatusText = txt(this, COL_X, 0, '', FS.body, '#fff4d0', [0.5, 0]).setStroke('#000000', 2)
      .setLineSpacing(-2).setAlign('center');
    this.enemyStatusZone = this.addTapZone(COL_X, 130, COL_W, 40, () => this.openEnemyState());
    // намерение (иконка + число + подсказка): левее зоны резиста (ENEMY_X+65…+91), не перекрывает её
    this.intentZone = this.addTapZone(ENEMY_X - 16, 50, 140, 30, () => this.openEnemyState());
    // Туман: значок и «35 %» слева от намерения; резист — справа
    this.fogBox = this.add.container(COL_LEFT, INTENT_Y).setDepth(30).setVisible(false);
    this.fogText = txt(this, 0, 1, '', FS.title, FOG_COLOR, [1, 0.5]).setStroke('#000000', 2);
    this.fogBox.add([this.add.image(0, 0, 'icon-boomSteam').setScale(1.5).setOrigin(1, 0.5), this.fogText]);
    // у сильных врагов Асгала тут их руна Света или Тьмы: видна заранее
    this.foeGlow = this.add.container(RESIST_X, INTENT_Y).setDepth(30).setVisible(false);
    this.foeGlow.add([this.add.rectangle(0, 0, 26, 26, 0x0a0e1a, 0.8).setStrokeStyle(1, 0x8a7a5a), this.add.image(0, 0, 'icon-intent-aura').setScale(2)]);
    this.resistBox = this.add.container(RESIST_X, INTENT_Y).setDepth(30).setVisible(false);
    this.resistBox.add(this.add.rectangle(0, 0, 26, 26, 0x0a0e1a, 0.8).setStrokeStyle(1, 0x8a7a5a));
    this.resistIcon = this.add.image(0, 0, 'icon-flame').setScale(2);
    this.resistBox.add([this.resistIcon, this.add.rectangle(0, 0, 22, 2, 0xe0e0e0, 0.9).setAngle(-45)]);
    this.addTapZone(RESIST_X, INTENT_Y, 28, 28, () => this.openEnemyState());
    // карточка врага открывается касанием самого врага (владелец 2026-12-26); мелкие зоны над ним лежат выше
    const body = Phaser.Math.Clamp(this.enemy.displayHeight, 80, 150);
    this.addTapZone(ENEMY_X, ENEMY_Y - body / 2, Phaser.Math.Clamp(this.enemy.displayWidth, 90, 150), body, () => this.openEnemyState()).setDepth(39);
  }

  /**
   * П91-5: колонка врага стопкой — каждая строка ставится под нижний край предыдущей (высота Text уже учитывает
   * перенос и обводку), пустые строки и скрытый Щит места не занимают. Зоны касания следуют за строками.
   */
  private layoutEnemyColumn(): void {
    let y = COL_HINT_TOP;
    this.intentHint.setY(y);
    if (this.intentHint.text) y += this.intentHint.height + COL_GAP;
    this.intentZone.setPosition(this.intentZone.x, Math.round((INTENT_Y - 12 + y) / 2)).setSize(140, Math.max(30, y - INTENT_Y + 12));
    this.intentZone.input?.hitArea.setSize(this.intentZone.width, this.intentZone.height);
    // у врагов Асгала нет устойчивости: Ярость встает на ее место, справа от удара, и ряд рун не съезжает на лицо
    const aside = !!this.foeHand && this.b.enemy.projectedRage > 0;
    this.rageText.setPosition(aside ? Math.min(RESIST_X + 4, vp().right - this.rageText.width / 2 - 4) : COL_X, aside ? INTENT_Y - 14 : y);
    if (this.rageText.text && !aside) y += this.rageText.height + COL_GAP;
    // полоса HP: текст 12 px внутри полосы высотой HP_H + 4
    const hpC = y + (HP_H + 4) / 2;
    this.enemyHpBg.setY(hpC);
    this.enemyBar.setY(hpC);
    this.enemyHpText.setY(hpC + 1);
    y += HP_H + 4 + COL_GAP + 1;
    if (this.enemyShieldBg.visible) {
      const shC = y + (SH_H + 4) / 2;
      this.enemyShieldBg.setY(shC);
      this.enemyShieldBar.setY(shC);
      this.enemyShieldText.setY(shC + 1);
      y += SH_H + 4 + COL_GAP + 1;
    }
    if (this.foeHand) y += this.foeHand.place(y) + COL_GAP;
    this.phaseText.setY(y);
    if (this.phaseText.text) y += this.phaseText.height + COL_GAP;
    this.enemyStatusText.setY(y);
    const top = hpC - (HP_H + 4) / 2;
    const bottom = this.enemyStatusText.text ? y + this.enemyStatusText.height : y;
    this.enemyColBottom = bottom;
    // Лич ростом с человека: подписей прибавилось - он опускается глубже за стол, лицо остается на виду (назад не встает, чтобы не прыгал)
    if (this.b.enemy.def.sprite === 'lich') {
      const deep = Phaser.Math.Clamp(bottom + 5 - (ENEMY_Y - this.enemy.height * this.foeScale), 16, 60);
      if (deep > this.lichSunk + 2) {
        this.lichSunk = deep;
        this.tweens.add({ targets: this, enemyLift: -deep, duration: 420, ease: 'Sine.easeInOut' });
      }
    }
    const figureTop = ENEMY_Y - this.enemy.height * this.foeScale;
    const over = [this.phaseText, this.enemyStatusText].filter((t) => t.text && t.y + t.height > figureTop + 4);
    this.fitPlate(this.enemyPlate, over);
    // крона Дора пестрая: под всей колонкой одна темная плашка
    if (this.b.enemy.def.sprite === DOR_SPRITE) {
      const wide = Math.max(this.intentHint.width, this.enemyStatusText.width, this.enemyShieldText.width, this.intentBox.getBounds().width + 8, BAR_W + 8) + 12, y0 = INTENT_Y - 13;
      this.enemyPlate.setVisible(true).setPosition(COL_X, y0).setSize(Math.ceil(wide), Math.ceil(bottom - y0) + 3);
    }
    this.enemyStatusZone.setPosition(COL_X, Math.round((top + bottom) / 2)).setSize(COL_W, Math.max(28, bottom - top));
    this.enemyStatusZone.input?.hitArea.setSize(this.enemyStatusZone.width, this.enemyStatusZone.height);
  }

  /** Кадр 2 сборки: панель подсчёта, колода, кнопки, пул чисел и ускорение касанием. */
  private buildTableUi(): void {
    const d = game.darkness;
    // Панель подсчёта: фаза, реакция, «Сила × Множ. = ИТОГ», цена и исход
    // П91-5/UI-2: строки панели в Kurale не касаются друг друга — панель выше (96…200), шаг строк по высоте Kurale
    panel(this, W / 2, 148, 252, 104, 0.9);
    const ui = uiPalette(d);
    this.underText = txt(this, W / 2, 87, '', FS.title, '#ffffff').setStroke('#000000', 4).setDepth(70).setVisible(false);
    this.phaseLabel = txt(this, W / 2, 106, '', FS.body, ATK_COLOR).setStroke('#000000', 2);
    this.reactionText = txt(this, W / 2, 124, fmt(STR.v2.selectHintV2, { n: this.b.maxRunes }), FS.title, ui.text);
    this.scoreHeads = [
      txt(this, W / 2 - 56, 141, STR.power, FS.body, ui.textDim),
      txt(this, W / 2 + 4, 141, STR.mult, FS.body, ui.textDim),
    ];
    this.atkRow = new ScoreRow(this, W / 2, 157, 'icon-intent-attack', ATK_COLOR);
    this.defRow = new ScoreRow(this, W / 2, 157, 'icon-intent-block', DEF_COLOR);
    this.costLine = txt(this, W / 2, 173, '', FS.body, ENERGY_COLOR).setStroke('#000000', 2).setWordWrapWidth(246);
    this.outcomeLine = txt(this, W / 2, 188, '', FS.body, GOOD_COLOR).setStroke('#000000', 2).setWordWrapWidth(246);
    this.teach = txt(this, W / 2, 166, '', FS.body, '#5a3420').setWordWrapWidth(210).setAlign('center');
    this.hintText = txt(this, W / 2, 202, '', FS.body, '#fff4d0', [0.5, 0]).setStroke('#000000', 2).setWordWrapWidth(380);
    this.warnText = txt(this, W / 2, 222, '', FS.body, '#ffb0a0', [0.5, 0]).setStroke('#12060a', 4).setWordWrapWidth(380);

    // Колода и кнопки: Переплавка (до Атаки), Пропустить фазу, Ударить / Защититься
    this.sideColumns();
    this.add.image(this.deckX, HAND_Y, 'card-back-deck'); // 44×66, масштаб 1
    this.deckText = txt(this, this.deckX, HAND_Y + 40, '', FS.body, '#fff4d0').setStroke('#000000', 2);
    this.reforgeBtn = button(this, this.tight ? 118 : 96, BTN_Y, this.tight ? 132 : 140, 28, STR.v2.reforge, () => this.onReforgeButton());
    this.skipBtn = button(this, this.tight ? 262 : 252, BTN_Y, this.tight ? 132 : 140, 28, STR.v2.skipPhase, () => void this.onSkip());
    this.confirmBtn = button(this, 470, BTN_Y, 176, 28, STR.v2.confirmAttack, () => void this.onConfirm());
    this.turnText = txt(this, this.deckX, 250, '', FS.body, '#fff4d0').setStroke('#000000', 2);
    const hall = this.b.lights;
    this.hallLights = hall ? new HallLights(this, W / 2, 241, hall.of, hall.left) : undefined;
    if (hall) { this.hintText.setY(197); this.warnText.setY(210); } // под подсказками стоят лампы
    // Справочник реакций (≥ 28px, левый верхний угол — там пусто)
    pin(this, button(this, 26, 46, 30, 30, STR.combosButton, () => {
      if (!this.busy) openReactionsOverlay(this); // оверлей не перекрывает анимацию подсчёта
    }), 'left', 26);
    // Подсказка ускорения: в просвете между сыгранными рунами (y≈250) и уехавшей вниз рукой
    this.speedHint = txt(this, W / 2, 299, STR.tapToSpeedUp, FS.body, '#fff4d0').setStroke('#000000', 2).setDepth(130).setVisible(false);

    // Переиспользуемые объекты «сока»: пул чисел, один эмиттер искр, свечение итога
    this.totalGlow = this.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(79).setVisible(false);
    this.texts = new TextPool(this);
    this.fx = new SparkFx(this);
    this.input.on('pointerdown', this.onTapSpeedUp, this);
    // отпускание пальца где угодно сбрасывает начатое на зоне касание (зоны получают pointerup раньше сцены)
    this.input.on('pointerup', this.onAnyPointerUp, this);
    this.input.on('pointerupoutside', this.onAnyPointerUp, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('pointerdown', this.onTapSpeedUp, this);
      this.input.off('pointerup', this.onAnyPointerUp, this);
      this.input.off('pointerupoutside', this.onAnyPointerUp, this);
      this.input.off('pointermove', this.onPointerMove, this);
    });
  }

  /** Кадр 3 сборки: раздача руки; кадр 4 — числа на панелях и начало боя (вступительные события). */
  private begin(): void {
    const start = this.resumed ? [] : this.b.start();
    this.settle();
    this.shownShield = this.b.heroShield;
    this.syncHand();
    this.nextFrame(() => {
      this.refreshUi();
      this.updatePreview();
      // снимок сделан после Защиты — остаётся ход врага
      void askVow(this).then(() => this.intro()).then(() => this.runEvents(start)).then(() => (this.resumed ? this.afterPhase() : this.afterEvents()));
    });
  }

  update(time: number): void {
    this.scenery.update(0, time);
    // предупреждение — сразу под подсказкой (подсказка бывает в 1–2 строки)
    if (this.warnText && this.hintText && this.warnText.x === W / 2) this.warnText.y = this.hintText.text ? Math.round(this.hintText.y + this.hintText.displayHeight) : this.hintText.y;
    if (this.posesLocked) { if (this.moving) { this.moving = false; this.enemy.setTexture(`enemy-${this.b.enemy.def.sprite}`); } return; }
    if (this.alive) { this.moving = true; this.enemy.setTexture(this.alive, this.blow ? strikeFrame(this.blow.k) : idleFrame(time)); }
    // Дыхание героя: плечи поднимаются на 1–2 px (целые пиксели — без «мыла»)
    const h = this.heroPose;
    const breath = Math.round((Math.sin(time * 0.0028) + 1) * 0.9);
    this.hero.setPosition(Math.round(h.x), Math.round(h.y - breath)).setScale(h.s / HERO_F);
    const k = h.s / HERO_SCALE;
    this.lantern.setPosition(Math.round(h.x + LANTERN_DX * k), Math.round(h.y - breath + LANTERN_DY * k));
    // Враг: лёгкое покачивание (парящие — сильнее), тень остаётся на земле
    const e = this.enemyPose;
    const bob = this.enemyLift > 0 ? Math.round(Math.sin(time * 0.0024) * 3) : Math.round((Math.sin(time * 0.0035) + 1) * 0.8);
    this.enemy.setPosition(Math.round(e.x), Math.round(e.y - this.enemyLift - bob)).setScale(e.s);
    const sk = e.s / this.foeScale;
    this.enemyShadow.setPosition(Math.round(e.x), Math.round(e.y + (sk - 1) * 20)).setScale(e.s * (this.enemyLift > 0 ? 0.8 - bob * 0.02 : 1));
    this.enemyAura.setPosition(Math.round(e.x), Math.round(e.y - this.enemyLift - 48 * sk));
    this.crack?.setPosition(this.enemy.x + (CRACK_AT.x - 0.5) * this.enemy.displayWidth, this.enemy.y - (1 - CRACK_AT.y) * this.enemy.displayHeight);
  }

  private reforgePrice(): string { return this.b.reforgeCost > 0 ? fmt(STR.v2.reforgeCost, { n: this.b.reforgeCost }) : STR.v2.reforgeFree; }

  /** Мрак зала: от фазы и от того, сколько огней уже погасло. */
  private shade(ms = 700): void {
    if (!this.gloom) return;
    const l = this.b.lights, k = l ? 1 - l.left / l.of : 0;
    this.tweens.add({ targets: this.gloom, alpha: Math.min(0.9, (GLOOM[Math.max(0, this.gloomPhase)] ?? 0.6) + k * 0.34), duration: ms });
  }

  /** Гаситель: с каждой фазой темнее, на третьей гаснет и свеча на столе, а трещина светит сильнее. */
  private darken(): void {
    const ph = this.b.enemy.phase;
    if (!this.gloom || !this.crack || ph === this.gloomPhase) return;
    const first = this.gloomPhase < 0;
    this.gloomPhase = ph;
    this.shade(first ? 1 : 900);
    this.tweens.killTweensOf(this.crack);
    this.crack.setAlpha(0.35 + ph * 0.12).setScale(0.9 + ph * 0.45);
    this.tweens.add({ targets: this.crack, alpha: 0.6 + ph * 0.15, scale: 1.1 + ph * 0.55, duration: 900 - ph * 180, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    if (ph < 2) return;
    this.tweens.killTweensOf(this.candle);
    this.tweens.add({ targets: this.candle, alpha: 0, scale: 0.2, duration: 380 });
    if (!first) Sound.snuffOut();
  }

  /**
   * Невидимая зона касания (≥ 24 px по высоте) — открывает окно состояния.
   * Срабатывает, только если pointerdown и pointerup одного пальца пришлись на неё; не во время подсчёта
   * и не при открытом окне (П91-7 / Р-8: окно не закрывается тем же касанием, что открыло).
   */
  private addTapZone(x: number, y: number, w: number, h: number, onTap: () => void): Phaser.GameObjects.Rectangle {
    const z = this.add.rectangle(x, y, w, h, 0x000000, 0.001).setDepth(40).setInteractive();
    const idle = () => !this.busy && !this.stateOpen && !this.b.over;
    z.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.zoneDown = idle() ? { zone: z, pointer: p.id } : null;
    });
    z.on('pointerup', (p: Phaser.Input.Pointer) => {
      const d = this.zoneDown;
      this.zoneDown = null;
      if (d && d.zone === z && d.pointer === p.id && idle()) onTap();
    });
    return z;
  }

  private onAnyPointerUp(p: Phaser.Input.Pointer): void {
    if (this.zoneDown?.pointer === p.id) this.zoneDown = null;
    // касание самой руны обработано раньше (pointerup объекта приходит до pointerup сцены)
    if (this.press?.pointer === p.id) this.endPress();
  }

  private elIcon(el: ElementId): string {
    return `icon-${elementById(el).icon}`;
  }

  /** «35 %» у намерения: шанс, что враг промахнётся в Тумане (0 — убрать). */
  private updateFog(chance: number): void {
    this.fogBox.setVisible(chance > 0);
    this.fogText.setText(`${chance}\u00a0%`);
    this.placeIntent();
    if (chance <= 0) return;
    const icon = this.fogBox.list[0] as Phaser.GameObjects.Image;
    icon.x = -this.fogText.width - 3;
    // правым краем — к значку намерения
    this.fogBox.x = Math.round(this.intentBox.x + this.intentIcon.x - this.intentIcon.displayWidth) - 7;
  }

  /** Туман в Защите виден на сцене: клубы ползут вокруг героя и между ним и врагом, пока шанс промаха действует. */
  private setMist(on: boolean): void {
    if (on === this.mist.length > 0) return;
    if (!on) {
      const old = this.mist;
      this.mist = [];
      this.tweens.killTweensOf(old);
      this.tweens.add({ targets: old, alpha: 0, scale: '*=1.3', duration: 520, onComplete: () => old.forEach((m) => m.destroy()) });
      return;
    }
    for (let i = 0; i < 15; i++) {
      const row = i % 3, x = HERO_X - 66 + (i / 14) * 150, y = HERO_Y - 18 - row * 36 + (i % 2) * 8;
      const soft = i % 2 === 0;
      const m = this.add.image(x, y, soft ? 'glow' : 'bx-puff').setTint(soft ? 0xc4d6e4 : 0xffffff).setDepth(this.hero.depth + 1).setAlpha(0);
      const k = soft ? 1.7 + (i % 4) * 0.25 : 3 + (i % 3);
      m.setScale(k * 0.6);
      this.tweens.add({ targets: m, alpha: soft ? 0.85 : 0.72, scale: k, duration: 460, delay: i * 26, ease: 'Sine.easeOut' });
      this.tweens.add({ targets: m, x: x + (row === 1 ? -20 : 20), y: y - 5, duration: 2300 + (i * 170) % 900, delay: i * 26, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.mist.push(m);
    }
  }

  private updateResist(): void {
    const r = this.b.enemy.resist;
    this.resistBox.setVisible(r !== null);
    if (r) this.resistIcon.setTexture(this.elIcon(r));
    const en = this.b.enemy, g = en.def.glow;
    this.foeGlow.setVisible(!!g && !en.glowed && !en.isDead);
    if (g) (this.foeGlow.list[1] as Phaser.GameObjects.Image).setTexture(g === 'dark' ? 'icon-intent-gloom' : 'icon-intent-aura');
  }

  /** Окно «Состояние врага»: намерение (и Туман), черта, статусы, резист. Держится до закрытия. */
  private openEnemyState(): void {
    const en = this.b.enemy;
    const it = en.describeIntent();
    const intent: StateRow[] = en.isDead ? [] : [{ icon: `icon-intent-${it.type}`, name: `${it.name}: ${it.label}`, desc: PLAIN_HIT.has(it.type) ? '' : it.hint.replace(/\n/g, ' ') }];
    const fog = this.fogChance();
    if (fog > 0) intent.push({ icon: 'icon-boomSteam', name: fmt(STR.v2.fogStatus, { v: fog }), desc: fmt(STR.v2.fogDesc, { v: fog }) });
    const traits: StateRow[] = [];
    const last = this.b.lastAtk?.element;
    for (const id of en.traits) {
      const t = traitById(id);
      if (!t) continue;
      const mem = t.rule?.echoElement && last ? `. ${fmt(STR.foe.remembers, { el: elementById(last).name })}` : '';
      traits.push({ plate: true, name: t.name, desc: traitDesc(t, en) + mem });
    }
    const statuses: StateRow[] = ENEMY_STATUS_ORDER.filter((id) => en.st(id) > 0)
      .map((id) => ({ name: this.enemyStatusLabel(id), desc: statusDesc(id, en.st(id)) }));
    for (const id of guardOf(en)) statuses.push({ icon: `icon-${reactionById(id).icon}`, name: reactionById(id).name, desc: id === 'steam' ? STR.asgal.def.steam.replace('30', String(en.guard.veil)) : STR.asgal.def[id] });
    if (en.gloom > 1) statuses.push({ icon: 'icon-intent-gloom', name: STR.glow.foeUnder, desc: STR.glow.foeUnderDesc });
    const glow: StateRow[] = en.def.glow && !en.glowed && !en.isDead ? [{ icon: en.def.glow === 'dark' ? 'icon-intent-gloom' : 'icon-intent-aura', name: STR.glow.rune[en.def.glow], desc: fmt(STR.glow.foeWhen, { n: ASGAL.glow.foeTurn }) + (en.def.glow === 'dark' ? STR.glow.foeDark : STR.glow.foeLight) }] : [];
    const hand: StateRow[] = [], rule = en.def.glade ? gladeRule(en.def.glade) : undefined, now = en.handReaction;
    if (en.hand.length && !en.isDead) hand.push({ name: en.hand.map((x) => elementById(x.el).name + (x.out ? ` (${STR.asgal.knocked.toLowerCase()})` : '')).join(', '), desc: STR.asgal.handDesc });
    if (now && now.kind !== 'none') hand.push({ icon: `icon-${now.icon}`, name: now.name, desc: STR.asgal[en.handPhase][now.id as GuardId] });
    const r = en.resist;
    const resist: StateRow[] = r && !en.isDead
      ? [{ icon: this.elIcon(r), name: elementById(r).name, desc: en.rules.gaze ? `${STR.resist.desc}. ${STR.foe.gazeNext}` : `${STR.resist.desc}. ${fmt(STR.resist.next, { n: en.resistLeft, w: pluralRu(en.resistLeft, STR.resist.turnForms) })}` }]
      : [];
    const sections: StateSection[] = [
      { title: STR.v2.stateIntent, rows: intent },
      { title: STR.asgal.hand, rows: hand },
      { title: STR.glow.foeTitle, rows: glow },
      { title: traits.length > 1 ? STR.foe.traits : STR.v2.traitLabel, rows: traits },
      { title: STR.asgal.ruleTitle, rows: rule ? [{ plate: true, name: rule.name, desc: rule.desc }] : [] },
      { title: STR.resist.label, rows: resist },
      { title: STR.v2.statusesTitle, rows: statuses },
    ];
    this.openState(STR.v2.enemyStateTitle, sections, this.enemyPortrait());
  }

  /** Портрет врага для окна состояния: вид места, имя, HP и Щит, ход боя. */
  private enemyPortrait(): StatePortrait {
    const f = this.b.enemy, e = f.def;
    return { h: e.about ? 264 : 212, draw: (add, x, y) => {
      const w = PORTRAIT_W, cx = x + w / 2;
      add(placeFrame(this, cx, y + 62, w - 8, 118, e.sprite === DOR_SPRITE ? (this.b.enemy.phase ? dorKey('2') : 'poster-dor') : e.looks ? packTexture(this.b.enemy, 1) : `enemy-${e.sprite}`, { elite: e.elite, seed: 2, back: game.wood ? gladeTexture(this, artOf(game.wood), TABLE_TOP + 1) : undefined }));
      // «Титул: Имя» - титул мелкой строкой, имя крупно
      const [title, own] = e.name.includes(': ') ? e.name.split(': ') : ['', e.name], dy = title ? 14 : 0;
      if (title) add2(txt(this, cx, y + 134, title, FS.body, GLOW.dim));
      const name = add2(bold(txt(this, cx, y + 138 + dy, own, FS.title, GLOW.main), GLOW.main));
      if (name.width > w) name.setScale(w / name.width);
      if (e.elite) add2(txt(this, cx, y + 13, STR.foe.elite, FS.body, '#e0b0ff').setStroke('#1a0820', 3));
      const bar = (by: number, frac: number, col: number, text: string): void => {
        add2(this.add.rectangle(cx, by, w - 4, 15, 0x0c0608).setStrokeStyle(1, 0x9a7430));
        add2(this.add.rectangle(x + 4, by, Math.max(1, (w - 8) * Math.min(1, frac)), 11, col).setOrigin(0, 0.5));
        add2(txt(this, cx, by + 1, text, FS.body, '#ffffff').setStroke('#000000', 2));
      };
      let by = y + 160 + dy;
      bar(by, f.hp / f.maxHp, 0xb82a34, `${Math.max(0, f.hp)}/${f.maxHp}`);
      if (f.shield > 0) bar((by += 19), f.shield / f.maxHp, 0x3a6ab0, `${STR.shield} ${f.shield}`);
      const sub = [`${STR.turn} ${this.b.turn}`, f.phaseTitle ?? ''].filter(Boolean).join(' · ');
      add2(txt(this, cx, by + 20, sub, FS.body, GLOW.dim).setWordWrapWidth(w));
      if (e.about) add2(txt(this, cx, by + 32, e.about, FS.body, GLOW.main).setOrigin(0.5, 0).setWordWrapWidth(w + 8));
      function add2<T extends Phaser.GameObjects.GameObject>(o: T): T { add(o); return o; }
    } };
  }

  /** Окно «Состояние героя»: Щит, заряды реакций и статусы. */
  private openHeroState(): void {
    const shield: StateRow[] = this.shownShield > 0 ? [{ name: `${STR.shield} ${this.shownShield}`, desc: STR.v2.heroShieldDesc }] : [];
    const statuses: StateRow[] = this.heroStatuses();
    for (const id of new Set(this.b.glowHand)) statuses.push({ icon: id === 'dark' ? 'icon-intent-gloom' : 'icon-intent-aura', name: STR.glow.rune[id], desc: STR.glow.desc[id] });
    this.openState(STR.v2.heroStateTitle, [
      { title: STR.shield, rows: shield },
      { title: STR.v2.statusesTitle, rows: statuses },
    ]);
  }

  private openState(title: string, sections: StateSection[], portrait?: StatePortrait): void {
    if (this.stateOpen) return;
    this.stateOpen = true;
    Sound.click();
    openStateOverlay(this, title, sections, () => {
      this.stateOpen = false;
    }, portrait);
  }

  // ---------------- рука ----------------

  /** Согласовать виды карт с рукой ядра: убрать ушедшие, раздать новые, обновить Силу/цену/проклятия. */
  private syncHand(): void {
    const b = this.b;
    const inHand = new Set(b.hand.map((c) => c.uid));
    const gone = this.hand.filter((v) => !inHand.has(v.card.uid));
    if (gone.length) this.dropViews(gone);
    const have = new Set(this.hand.map((v) => v.card.uid));
    let dealt = 0;
    for (const c of b.hand) {
      if (have.has(c.uid)) continue;
      const v = cardView(this, this.deckX, HAND_Y, c);
      v.setInteractive();
      v.on('pointerdown', (p: Phaser.Input.Pointer) => this.pressCard(v, p));
      v.on('pointerup', (p: Phaser.Input.Pointer) => {
        if (this.press?.view === v && this.press.pointer === p.id && !this.press.drag) { this.press = null; this.toggle(v); }
      });
      this.hand.push(v);
      Sound.cardDeal(dealt++);
    }
    this.sortHand();
    for (const uid of [...this.selected]) if (!inHand.has(uid)) this.selected.delete(uid);
    for (const v of this.hand) {
      const cursed = b.isCursed(v.card.uid);
      decorateCard(v, { cost: runeCost(v.card), power: v.card.power, cursed });
      v.glow.setVisible(this.selected.has(v.card.uid));
      if (cursed && !this.curseMarks.has(v)) this.markCursed(v);
      else if (!cursed && this.curseMarks.has(v)) this.unmarkCursed(v);
    }
    this.syncDark();
    this.syncHeld();
    this.syncGlow();
    this.layoutHand();
  }

  // ---------------- руны Света и Тьмы ----------------

  /** Руны стоят справа от руки стопками: Тьма, потом Свет. */
  private syncGlow(): void {
    const have = this.b.glowHand;
    for (const id of ['dark', 'light'] as const) {
      const n = have.filter((g) => g === id).length, v = this.glowViews.find((g) => g.id === id);
      if (v && !n) {
        this.glowViews = this.glowViews.filter((g) => g !== v);
        this.tweens.add({ targets: v, y: v.y - 60, alpha: 0, scale: 1.4, duration: 300, onComplete: () => v.destroy() });
      } else if (v) v.many.setText(n > 1 ? String(n) : '');
      else if (n) {
        const c = glowView(this, this.deckX, HAND_Y, id, n).setDepth(30);
        c.setInteractive();
        let down = false;
        c.on('pointerdown', () => { down = true; }).on('pointerout', () => { down = false; }).on('pointerup', () => { if (down) this.toggleGlow(c); down = false; });
        this.glowViews = [...this.glowViews, c].sort((a, b) => a.id.localeCompare(b.id));
        Sound.cardDeal(4);
      }
    }
    if (this.glowSel && !have.includes(this.glowSel)) this.glowSel = null;
  }

  /** Почему руну сейчас не сыграть; null - можно. */
  private glowWhy(id: GlowId): string | null {
    const b = this.b, G = STR.glow;
    if (id === 'dark') return b.phase !== 'atk' ? G.onlyAtk : b.gloom > 0 ? G.busy : null;
    return b.phase !== 'def' ? G.onlyDef : b.canLight(this.selectedViews().map((v) => v.card.uid)) ? null : G.needs;
  }

  private toggleGlow(v: GlowView): void {
    if (this.busy || this.b.over || this.mode === 'reforge') return;
    const why = this.glowWhy(v.id);
    if (why) {
      this.texts.float(Math.min(v.x, W - 120), v.y - 50, why, '#ff8a8a', 8);
      this.tweens.add({ targets: v, angle: { from: -3, to: 3 }, duration: 50, yoyo: true, repeat: 1, onComplete: () => v.setAngle(0) });
      return;
    }
    this.glowSel = this.glowSel === v.id ? null : v.id;
    // Тьма играется вместо удара: обычные руны возвращаются в ряд
    if (this.glowSel === 'dark') { this.selected.clear(); this.hand.forEach((h) => h.glow.setVisible(false)); }
    this.armedSelf = false;
    Sound.cardSelect(!!this.glowSel);
    this.layoutHand();
    this.updatePreview();
  }

  /** Черный туман или теплый свет вокруг выбранных рун, надпись над панелью, погасшие руны. */
  private syncUnder(): void {
    const b = this.b, G = STR.glow, atk = b.phase === 'atk', dark = atk && b.gloom > 0, on: GlowId | null = dark ? 'dark' : this.glowSel === 'light' ? 'light' : null;
    for (const v of this.hand) {
      const want = on && this.selected.has(v.card.uid) ? on : null, has = this.auras.get(v);
      if (has && has.id !== want) { has.im.destroy(); this.auras.delete(v); v.setDepth(10 + this.hand.indexOf(v)); }
      if (want && !this.auras.has(v)) { const im = glowAura(this, want); v.add(im); v.setDepth(45); this.auras.set(v, { id: want, im }); }
    }
    for (const v of [...this.auras.keys()]) if (!v.active) this.auras.delete(v);
    for (const v of this.glowViews) { v.glow.setVisible(this.glowSel === v.id); v.list.slice(1).forEach((o) => { if (o instanceof Phaser.GameObjects.Image) { if (this.glowWhy(v.id)) o.setTint(0x6a6478); else o.clearTint(); } }); }
    const [first, last] = [ASGAL.glow.dark[0], b.darkMult], text = dark ? fmt(G.underDark, { v: last }) : this.glowSel === 'dark' ? fmt(G.underDark, { v: first }) : this.glowSel === 'light' ? G.underLight : '';
    this.underText.setText(text).setColor(this.glowSel === 'light' ? '#ffe89a' : '#cdb8ff').setVisible(!!text);
    this.spellsLabel.setVisible(!text);
  }

  private async onDark(sure = false): Promise<void> {
    if (!sure && game.keeps('skip')) return guardVow(this, 'skip', () => void this.onDark(true));
    this.busy = true;
    this.glowSel = null;
    this.selected.clear();
    this.startPlay(true);
    const ev = this.b.skip(true);
    this.syncGlow();
    this.updatePreview();
    this.settle();
    await this.runEvents(ev);
    await this.afterPhase();
  }

  /** Корни на рунах: держат один ход, потом отпускают сами. */
  private syncHeld(): void {
    for (const [v, marks] of this.heldMarks) if (!v.active || !this.b.held.includes(v.card.uid)) {
      this.heldMarks.delete(v);
      if (v.active) this.tweens.add({ targets: marks, alpha: 0, duration: 220, onComplete: () => marks.forEach((m) => m.destroy()) });
    }
    for (const v of this.hand) if (this.b.held.includes(v.card.uid) && !this.heldMarks.has(v)) {
      const veil = this.add.rectangle(0, 0, CARD_W, CARD_H, 0x181034, 0.5), roots = this.add.image(0, 0, heldTexture(this, CARD_W + 10, CARD_H + 8));
      v.add([veil, roots]);
      this.heldMarks.set(v, [veil, roots]);
      roots.setScale(1.3, 0.2);
      this.tweens.add({ targets: roots, scaleX: 1, scaleY: 1, duration: 300, ease: 'Back.easeOut' });
      this.selected.delete(v.card.uid);
    }
  }

  /** Спрятанные руны: открываются, когда сыграны сами или когда удар с Огнем осветил руку. */
  private syncDark(): void {
    if (!this.darkShown.size && !this.darkMarks.size) return;
    for (const v of this.hand) {
      const dark = this.darkShown.has(v.card.uid);
      if (dark !== this.darkMarks.has(v)) this.markDark(v, dark);
    }
  }

  /** Порядок видов = порядок руки ядра (он же порядок розыгрыша). */
  private sortHand(): void {
    const order = new Map(this.b.hand.map((c, i) => [c.uid, i]));
    this.hand.sort((x, y) => (order.get(x.card.uid) ?? 0) - (order.get(y.card.uid) ?? 0));
  }

  /** Кнопка раскладки руки: столбики по убыванию (Сила) или четыре цвета стихий. */
  private sortButton(w: number, h: number, by: 'power' | 'element'): Phaser.GameObjects.Container {
    const plate = sortPlate(this, w, h, by, () => {
      if (this.busy || this.b.over || this.press) return;
      this.b.sortHand(by);
      this.sortHand();
      this.layoutHand();
      this.armedSelf = false;
      this.updatePreview();
      this.settle();
      this.hand.forEach((_, i) => { if (i < 4) Sound.cardDeal(i); });
      this.texts.float(W / 2 + 20, HAND_Y - 62, STR.v2.sorted[by], '#fff4d0', 8);
    });
    this.sorts.push(plate);
    return plate;
  }

  /**
   * Бока стола: слева диковинки, справа раскладка руки, в одной рамке. На телефоне они стоят на коричневых
   * полях, на планшете полей нет - рука и колода теснятся.
   */
  private sideColumns(): void {
    const room = (): number => Math.min(-edgeLeft(), edgeRight() - W) - 4; // ширина коричневого поля
    const wide = room() >= 50, curios = curiosOpen();
    this.tight = !wide && curios;
    this.deckX = this.tight ? 74 : 36;
    this.handSpan = wide ? [W / 2 + 20, 500] : this.tight ? [330, 404] : [314, 436];
    const bw = wide ? Math.min(82, room() - 2) : 66, bh = wide ? 58 : 52;
    const sorts = (['power', 'element'] as const).map((by) => this.sortButton(bw, bh, by));
    this.curioBox = this.add.container(0, 0).setDepth(30).setVisible(curios);
    const place = (): void => {
      const x = wide ? (edgeRight() + W + 4) / 2 : W - 5 - bw / 2;
      sorts.forEach((b, i) => b.setPosition(Math.round(x), (wide ? 286 : 301) + i * (bh + 6)));
      this.curioBox.setPosition(Math.round(wide ? (edgeLeft() - 4) / 2 : 26), 270);
    };
    this.curioSize = wide ? Math.min(46, room()) : 40;
    place();
    onViewportChange(this, place);
    this.updateCurios();
  }

  /** Высота карты руки по состоянию (единая точка истины: раскладка и «подпрыгивания» считают от неё). */
  private handY(v: CardView): number {
    // во время подсчёта рука уходит вниз и гаснет: не наезжает на кнопки и сыгранные руны
    return this.busy ? HAND_Y + 40 : HAND_Y - (this.selected.has(v.card.uid) ? 14 : 0);
  }

  /**
   * Р-7: перед новой раскладкой останавливаем незавершённые твины положения карты (x/y/alpha).
   * Иначе «подпрыгивание» (yoyo от y в момент старта) или старая раскладка, закончившись позже новой,
   * оставляли руну ниже/выше ряда («провал» руки после фазы).
   */
  private stopMoveTweens(v: CardView): void {
    for (const t of this.tweens.getTweensOf(v)) {
      if (t.data.some((d) => ['x', 'y', 'alpha'].includes((d as Phaser.Tweens.TweenData).key))) t.stop();
    }
  }

  /** Место руны i в ряду. */
  private handSpacing(): number {
    return Math.min(CARD_W + 6, this.handSpan[1] / Math.max(1, this.hand.length + this.glowViews.length - (this.handSpan[1] < 500 ? 1 : 0)));
  }

  private handX(i: number): number {
    return this.handSpan[0] + (i - (this.hand.length + this.glowViews.length - 1) / 2) * this.handSpacing();
  }

  private layoutHand(): void {
    const held = this.press?.drag ? this.press.view : null;
    this.hand.forEach((v, i) => {
      if (v === held) return; // руна под пальцем
      v.setDepth(this.auras.has(v) ? 45 : 10 + i);
      this.stopMoveTweens(v);
      this.tweens.add({ targets: v, x: this.handX(i), y: this.handY(v), alpha: this.busy ? 0 : 1, duration: 180, ease: 'Back.easeOut' });
    });
    this.glowViews.forEach((v, i) => {
      this.tweens.killTweensOf(v);
      v.setAngle(0);
      this.tweens.add({ targets: v, x: this.handX(this.hand.length + i), y: this.busy ? HAND_Y + 40 : HAND_Y - (this.glowSel === v.id ? 14 : 0), alpha: this.busy ? 0 : 1, duration: 180, ease: 'Back.easeOut' });
    });
    this.deckText.setText(String(this.b.deck.remaining));
  }

  // ---------------- перестановка рун: зажал → повёл → отпустил ----------------

  private pressCard(v: CardView, p: Phaser.Input.Pointer): void {
    if (this.busy || this.b.over || this.press) return;
    this.press = { view: v, pointer: p.id, x0: p.worldX, y0: p.worldY, dx: v.x - p.worldX, drag: false };
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    const d = this.press;
    if (!d || d.pointer !== p.id) return;
    if (this.busy || this.b.over || !d.view.active) { this.endPress(); return; }
    if (!d.drag) {
      if (Math.hypot(p.worldX - d.x0, p.worldY - d.y0) < DRAG_START) return;
      d.drag = true;
      this.stopMoveTweens(d.view);
      d.view.setDepth(40).setScale(1.1).setAlpha(1);
      Sound.cardSelect(true);
    }
    const n = this.hand.length;
    d.view.setPosition(Phaser.Math.Clamp(p.worldX + d.dx, this.handX(0) - 20, this.handX(n - 1) + 20), HAND_Y - DRAG_LIFT);
    // соседи расступаются, как только середина руны перешла на чужое место; реакция пересчитывается сразу
    const to = Phaser.Math.Clamp(Math.round((d.view.x - this.handX(0)) / this.handSpacing()), 0, n - 1);
    if (!this.b.moveCard(d.view.card.uid, to)) return;
    this.sortHand();
    this.layoutHand();
    this.armedSelf = false;
    this.updatePreview();
    Sound.cardDeal(to);
  }

  /** Палец отпущен (или начался розыгрыш): руна встаёт на своё место в ряду. */
  private endPress(): void {
    const d = this.press;
    this.press = null;
    if (!d?.drag || !d.view.active) return;
    d.view.setScale(1);
    if (this.hand.includes(d.view)) this.layoutHand();
    if (!this.busy) this.settle();
  }

  private dropViews(views: CardView[]): void {
    for (const v of views) {
      this.selected.delete(v.card.uid);
      this.curseMarks.delete(v);
      this.tweens.add({ targets: v, y: H + 60, alpha: 0, duration: 220, onComplete: () => v.destroy() });
    }
    this.hand = this.hand.filter((v) => !views.includes(v));
  }

  private selectedViews(): CardView[] {
    return this.hand.filter((v) => this.selected.has(v.card.uid));
  }

  private selectedCards(): Card[] {
    return this.selectedViews().map((v) => v.card);
  }

  private toggle(v: CardView): void {
    if (this.busy || this.b.over) return;
    const uid = v.card.uid;
    if (this.selected.has(uid)) this.selected.delete(uid);
    else if (this.b.held.includes(uid)) {
      this.texts.float(v.x, v.y - 50, STR.foe.heldRune, '#d8c8ff', 8);
      this.tweens.add({ targets: v, angle: { from: -3, to: 3 }, duration: 50, yoyo: true, repeat: 1, onComplete: () => v.setAngle(0) });
      return;
    } else {
      const reforge = this.mode === 'reforge';
      if (this.selected.size >= (reforge ? REFORGE.maxRunes : this.b.maxRunes)) {
        const n = reforge ? REFORGE.maxRunes : this.b.maxRunes, why = reforge ? {} : this.b.runeCapWhy;
        this.texts.float(W / 2, HAND_Y - 70, fmt(why.mute ? STR.v2.maxRunesMute : why.foe ? STR.v2.maxRunesFoe : STR.v2.maxRunes, { n, why: why.mute ?? why.foe ?? '' }), '#ff8a8a', 8);
        return;
      }
      if (!reforge && this.b.canAdd(this.selectedCards(), v.card) === 'energy') {
        this.texts.float(v.x, v.y - 50, STR.v2.noEnergy, '#ff8a8a', 8);
        this.tweens.add({ targets: v, angle: { from: -4, to: 4 }, duration: 50, yoyo: true, repeat: 1, onComplete: () => v.setAngle(0) });
        return;
      }
      this.selected.add(uid);
    }
    if (this.glowSel === 'dark') this.glowSel = null;
    this.armedSelf = false;
    const up = this.selected.has(uid);
    v.glow.setVisible(up);
    Sound.cardSelect(up);
    if (up && this.mode !== 'reforge' && this.selected.size === 5) Sound.fifthRune();
    this.layoutHand();
    this.updatePreview();
  }

  // ---------------- панели: энергия, превью, кнопки ----------------

  private refreshUi(): void {
    this.updateEnergy();
    this.updateEnemyUi();
    this.updateHeroUi();
    this.updateIntent(false);
    this.updateFog(isDamaging(this.b.enemy.intent) ? this.b.fog : 0);
    this.setMist(this.b.fog > 0);
    this.updateResist();
  }

  /** Название реакции в одну строку: если шире панели — сжимается, чтобы не налезать на соседние подписи. */
  private setReaction(text: string): Phaser.GameObjects.Text {
    this.reactionText.setText(text).setScale(1);
    const w = this.reactionText.width;
    if (w > 236) this.reactionText.setScale(236 / w);
    return this.reactionText;
  }

  private updateEnergy(cost = 0): void {
    this.energyText.setText(`${Math.max(0, this.b.energy - cost)}/${this.b.actEnergy}`);
    this.energyText.setColor(cost > 0 ? '#ffffff' : ENERGY_COLOR);
  }

  private updateCurios(): void {
    this.curioBox.removeAll(true);
    const s = this.curioSize;
    for (let i = 0; i < CURIO_SLOTS; i++) this.curioBox.add(curioSlot(this, 0, i * (s + 4), game.curios[i] ?? null, s, () => this.openCurioWindow(i), s, true));
  }

  /** Окно диковинки в бою: ход и энергия не тратятся, бой ждет. */
  private openCurioWindow(slot: number): void {
    if (this.b.over || this.curioWin) return;
    this.endPress();
    const c = curioById(game.curios[slot]), C = STR.curio, turn = !this.busy && this.mode === 'play';
    const why = c.where === 'road' ? C.onlyRoad : !turn ? C.yourTurn : !this.b.curioOk(c) ? C.notNow : undefined;
    this.curioWin = openCurio(this, c, { label: C.use, why, fn: () => void this.applyCurio(slot) }, () => { this.curioWin = null; });
  }

  private async applyCurio(slot: number): Promise<void> {
    if (this.busy || this.b.over || this.mode !== 'play') return;
    const ev = this.b.useCurio(slot);
    if (!ev.length) return;
    this.busy = true;
    this.updatePreview();
    this.settle();
    this.updateCurios();
    await this.runEvents(ev);
    this.afterEvents();
  }

  private setRowsVisible(on: boolean, phase: 'atk' | 'def' = 'atk'): void {
    this.atkRow.setVisible(on && phase === 'atk');
    this.defRow.setVisible(on && phase === 'def');
    this.scoreHeads.forEach((t) => t.setVisible(on));
  }

  /** Превью выбранных рун, подсказки и состояние кнопок. Во время анимаций — только блокировка кнопок. */
  private updatePreview(): void {
    this.updateCounters();
    this.syncDark();
    const b = this.b;
    const live = !this.busy && !b.over && (b.phase === 'atk' || b.phase === 'def');
    const phase: 'atk' | 'def' = b.phase === 'def' ? 'def' : 'atk';
    const color = phase === 'atk' ? ATK_COLOR : DEF_COLOR;
    // во время розыгрыша подпись фазы не меняем: ядро уже перешло к Защите, а на экране ещё подсчёт Атаки
    const relabel = !this.busy || this.phaseLabel.text === '';
    if (relabel) {
      this.phaseLabel.setText(fmt(STR.v2.phaseTurn, { phase: phase === 'atk' ? STR.v2.phaseAttack : STR.v2.phaseDefense, n: b.turn })).setColor(color);
      if (this.foeHand?.attack(phase === 'atk')) this.layoutEnemyColumn();
    }
    if (relabel) this.confirmBtn.setLabel(this.mode === 'reforge' ? STR.v2.reforgeDo : phase === 'atk' ? STR.v2.confirmAttack : STR.v2.confirmDefense);
    this.skipBtn.setLabel(this.mode === 'reforge' ? STR.cancel : STR.v2.skipPhase);
    this.reforgeBtn.setLabel(fmt(STR.v2.reforgeBtn, { c: this.reforgePrice() }));
    this.reforgeBtn.setEnabled(live && this.mode === 'play' && b.canReforge);
    this.skipBtn.setEnabled(live);
    if (!live) {
      this.confirmBtn.setEnabled(false);
      this.hintText.setText('');
      this.warnText.setText('').setX(W / 2).setScale(1);
      this.hintText.setX(W / 2);
      this.markPair(null);
      if (this.busy) {
        this.costLine.setText('');
        this.outcomeLine.setText('');
      }
      return;
    }
    const cards = this.selectedCards();
    if (this.glowSel === 'light' && this.glowWhy('light')) { this.glowSel = null; this.layoutHand(); }
    this.syncUnder();
    this.hintText.setText('').setScale(1).setX(W / 2).setWordWrapWidth(380);
    this.teach.setText('');
    this.warnText.setText('').setX(W / 2).setScale(1).setWordWrapWidth(380);
    this.outcomeLine.setText('');
    const p = this.mode !== 'reforge' && cards.length > 0 ? b.preview(cards.map((c) => c.uid), this.glowSel === 'light') : null;
    this.markPair(p && !p.blind ? p.score : null);
    this.foeHand?.preview(p?.knocks ?? []);
    this.updateFog(p && !p.blind ? p.dodge : isDamaging(b.enemy.intent) ? b.fog : 0);
    if (this.mode === 'reforge') {
      this.setRowsVisible(false);
      this.setReaction(STR.v2.reforge);
      this.costLine.setText(fmt(STR.v2.reforgeCostLine, { c: b.reforgeCost }));
      this.hintText.setText(fmt(STR.v2.reforgeHint, { c: this.reforgePrice() }));
      this.confirmBtn.setEnabled(cards.length >= 1 && cards.length <= REFORGE.maxRunes);
      this.updateEnergy();
      return;
    }
    if (this.glowSel === 'dark') {
      this.setRowsVisible(false);
      this.setReaction(STR.glow.rune.dark);
      this.costLine.setText(STR.glow.noHit);
      this.outcomeLine.setText(fmt(STR.glow.next, { v: ASGAL.glow.dark[0] })).setColor('#cdb8ff');
      this.confirmBtn.setLabel(STR.glow.play);
      this.confirmBtn.setEnabled(true);
      this.updateEnergy();
      return;
    }
    if (!p) {
      this.setRowsVisible(false);
      this.setReaction(b.hand.length > 0 ? fmt(STR.v2.selectHintV2, { n: this.b.maxRunes }) : STR.v2.noRunesLeft);
      this.costLine.setText(b.carry > 0 ? fmt(STR.v2.carryNote, { v: b.carry }) : '');
      if (phase === 'def' && this.calm) this.outcomeLine.setText(STR.v2.noHit).setColor('#c8b8a8');
      this.teach.setText(this.lesson(phase));
      if (phase === 'atk' && b.gloom > 0) this.outcomeLine.setText(b.gloom < ASGAL.glow.dark.length ? fmt(STR.glow.waits, { v: b.darkMult, n: ASGAL.glow.dark[b.gloom] }) : fmt(STR.glow.waitsMax, { v: b.darkMult })).setColor('#cdb8ff');
      this.confirmBtn.setEnabled(false);
      this.updateEnergy();
      return;
    }
    if (p.blind) {
      this.setRowsVisible(false);
      this.setReaction(STR.foe.blind);
      this.updateEnergy(p.cost);
      this.costLine.setText(p.affordable ? fmt(STR.v2.energyLeft, { v: p.energyLeft }) : STR.v2.noEnergy);
      this.hintText.setText(STR.foe.blindHint);
      if (p.hpLoss > 0) this.warnText.setText(fmt(p.selfLethal ? STR.v2.selfLethal : STR.v2.hpLoss, { v: p.hpLoss })).setY(222);
      this.confirmBtn.setEnabled(p.affordable);
      return;
    }
    const sc = p.score;
    this.setRowsVisible(true, phase);
    (phase === 'atk' ? this.atkRow : this.defRow).set(sc.track, sc.total);
    this.setReaction(this.reactionTitle(sc));
    this.updateEnergy(p.cost);
    this.costLine.setText(p.affordable ? fmt(STR.v2.energyLeft, { v: p.energyLeft }) : STR.v2.noEnergy);
    if (phase === 'atk') {
      if (p.lethal) this.outcomeLine.setText(STR.v2.lethal).setColor(GOOD_COLOR);
      else if (p.foeAfter !== null) {
        const all = p.knocks.length > 0 && p.knocks.length === b.enemy.hand.filter((r) => !r.out).length, now = b.foeNow;
        const hit = isDamaging(b.enemy.intent);
        this.outcomeLine.setText(all ? STR.asgal.foeIdle : fmt(hit ? STR.asgal.foeAfter : STR.asgal.foeShieldAfter, { v: p.foeAfter })).setColor(all || p.foeAfter < now ? GOOD_COLOR : p.foeAfter > now ? '#ff8a8a' : '#ffd0a0');
      }
    } else {
      const parts = [p.standing ? STR.v2.standing : this.calm ? STR.v2.noHit : p.dodge > 0 && p.willTake > 0 ? fmt(p.willTake >= b.hero.hp ? STR.v2.dodgeDie : STR.v2.dodgeLine, { v: p.dodge, t: p.willTake }) : fmt(p.willTake >= b.hero.hp ? STR.v2.willDie : p.willTake > 0 ? STR.v2.willTake : STR.v2.willHold, { v: p.willTake })];
      if (p.heal > 0 && !sc.fx.some((f) => f.type === 'heal')) parts.push(fmt(STR.v2.fxHeal, { v: p.heal }));
      this.outcomeLine.setText(parts.join(' · ')).setColor(this.calm ? '#c8b8a8' : p.willTake >= b.hero.hp ? '#ff8a8a' : p.willTake > 0 ? '#ffd0a0' : GOOD_COLOR);
    }
    const good = p.notes.filter((n) => !n.bad).map((n) => n.text);
    const bad = p.notes.filter((n) => n.bad).map((n) => n.text);
    if (p.hpLoss > 0) bad.push(fmt(STR.v2.hpLoss, { v: p.hpLoss }));
    if (sc.steps.some((s) => s.kind === 'card' && s.resisted)) {
      const why = fmt(b.lights ? STR.resist.short2 : STR.resist.preview, { el: elementById(b.enemy.resist!).name });
      // в панели под числами есть свободная строка: на кромке стола объяснение не прочесть
      if (phase === 'atk' && !this.outcomeLine.text) this.outcomeLine.setText(why).setColor('#ffb0a0'); else bad.push(why);
    }
    // рекорд для Дора - главное в фазе: в панель, а не на кромку стола
    if (phase === 'atk' && b.enemy.rules.pride && bad.length && !this.outcomeLine.text) this.outcomeLine.setText(bad.shift()!).setColor('#ff8a8a');
    if (sc.silenced) bad.push(STR.v2.silencedNote);
    if (p.selfLethal) bad.push(fmt(STR.v2.selfLethal, { v: p.hpLoss }));
    // одна строка эффекта на реакцию (у одной руны — почему эффекта нет)
    // под панелью место на две строки: третья легла бы на значки над рунами, поэтому короткие строки — через точку
    while (good.length > 2) {
      good.sort((x, y) => x.length - y.length);
      good.push(good.splice(0, 2).join(' · '));
    }
    this.hintText.setText(good.length ? good.join('\n') : sc.reaction.kind === 'none' && !sc.silenced ? sc.reaction[phase].live : '');
    // в зале короля под подсказкой сразу лампы: место есть на одну строку
    if (b.lights && good.length + bad.length > 1) {
      this.hintText.setWordWrapWidth(900).setText((bad.length ? p.notes.filter((n) => !n.bad && !n.told).map((n) => n.text) : good.map((g) => g.replace(/\n/g, ' · '))).join(' · ')).setScale(1);
      this.warnText.setWordWrapWidth(900).setText(bad.join(' · ')).setScale(1);
      const a = this.hintText.width, z = this.warnText.width, k = Math.min(1, 330 / (a + z + 12)), left = W / 2 - ((a + z + 12) * k) / 2;
      this.hintText.setScale(k).setX(left + (a * k) / 2);
      this.warnText.setScale(k).setPosition(left + (a + 12 + z / 2) * k, this.hintText.y);
      this.confirmBtn.setEnabled(p.affordable);
      return;
    }
    // просвет между героем и врагом ~330 px: длинная подсказка сжимается, а не ложится на фигуры
    this.hintText.setScale(Math.min(1, 330 / Math.max(1, this.hintText.width)));
    // сразу под подсказкой: на прежнем месте строка ложилась на край стола
    this.warnText.setText(bad.join(' · ')).setY(this.hintText.text ? Math.min(222, this.hintText.y + this.hintText.displayHeight) : this.hintText.y);
    this.confirmBtn.setEnabled(p.affordable);
  }

  /** Строка новичку, пока руны не выбраны: только до двух первых побед за все забеги (0.16.1, владелец). */
  private lesson(phase: 'atk' | 'def'): string {
    if (testMode() === 'gates' || testMode() === 'fights') return '';
    const sum = (k: Record<string, number>): number => Object.values(k).reduce((a, v) => a + v, 0), fight = sum(profile.stats.kills) + sum(game.tally.kills);
    return STR.teach.find((l) => l.fight === fight && l.turn === this.b.turn && l.phase === phase)?.text ?? '';
  }

  /** В этот ход враг не бьет: щит можно не ставить. */
  private get calm(): boolean {
    return !isDamaging(this.b.enemy.intent);
  }

  /** «Туман ур.2»; у одной руны уровня нет. */
  private reactionTitle(sc: PhaseScore): string {
    if (sc.reaction.kind === 'none') return sc.name;
    // Чистая и Буря: процент рядом с названием, иначе «41 × 15 = 922» выглядит ошибкой счёта
    const pct = sc.fx.find((f) => f.type === 'total')?.value;
    return `${sc.name} ${fmt(STR.v2.reactionLevel, { n: sc.level })}${pct ? ` · +${pct}\u00a0%` : ''}`;
  }

  /** Пометить две руны, которые дают пару (значок реакции над картой). */
  private markPair(sc: PhaseScore | null): void {
    const icon = new Map<number, ReactionDef>();
    for (const f of sc?.fx ?? []) for (const uid of f.uids) if (!icon.has(uid)) icon.set(uid, f.reaction);
    for (const v of this.hand) setPairBadge(v, icon.get(v.card.uid) ?? null);
  }

  /** Шанс промаха, который сейчас видит игрок: Туман этого хода или выбранных рун. */
  private fogChance(): number {
    return this.fogBox.visible ? parseInt(this.fogText.text, 10) || 0 : this.b.fog;
  }

  // ---------------- кнопки ----------------

  private onReforgeButton(): void {
    this.glowSel = null;
    if (this.busy || !this.b.canReforge) return;
    this.mode = 'reforge';
    this.selected.clear();
    this.hand.forEach((v) => v.glow.setVisible(false));
    this.armedSelf = false;
    this.layoutHand();
    this.updatePreview();
  }

  private async onSkip(sure = false): Promise<void> {
    if (this.busy || this.b.over) return;
    if (!sure && this.mode !== 'reforge' && game.keeps('skip')) return guardVow(this, 'skip', () => void this.onSkip(true));
    if (this.mode === 'reforge') {
      this.mode = 'play';
      this.selected.clear();
      this.hand.forEach((v) => v.glow.setVisible(false));
      this.layoutHand();
      this.updatePreview();
      return;
    }
    this.busy = true;
    this.glowSel = null;
    this.selected.clear();
    this.hand.forEach((v) => v.glow.setVisible(false));
    this.startPlay(true);
    this.updatePreview();
    const ev = this.b.skip();
    this.settle();
    await this.runEvents(ev);
    await this.afterPhase();
  }

  private async onConfirm(): Promise<void> {
    if (!this.busy && !this.b.over && this.glowSel === 'dark' && this.b.canDark) return this.onDark();
    if (this.busy || this.b.over || this.selected.size === 0) return;
    if (this.mode === 'reforge') {
      const uids = this.selectedViews().map((v) => v.card.uid);
      this.busy = true;
      this.selected.clear();
      this.mode = 'play';
      this.updatePreview();
      const ev = this.b.reforge(uids);
      this.settle();
      await this.runEvents(ev);
      this.afterEvents();
      return;
    }
    const views = this.selectedViews();
    const uids = views.map((v) => v.card.uid);
    const p = this.b.preview(uids, this.glowSel === 'light');
    if (!p || !p.affordable) return;
    if (p.selfLethal && !this.armedSelf) {
      this.armedSelf = true;
      this.warnText.setText(fmt(STR.v2.selfLethal, { v: p.hpLoss }));
      return;
    }
    await this.playSelected(views, uids);
  }

  // ---------------- розыгрыш фазы ----------------

  private async playSelected(views: CardView[], uids: number[]): Promise<void> {
    this.busy = true;
    this.endPress();
    this.armedSelf = false;
    this.startPlay();
    const { score, events } = this.b.commit(uids, this.glowSel === 'light');
    if (!score) {
      this.busy = false;
      this.endPlay();
      this.updatePreview();
      return;
    }
    this.glowSel = null;
    this.syncGlow();
    notePlay(views.map((v) => v.card), score, events);
    this.settle();
    this.selected.clear();
    this.updatePreview();
    // руна из темноты открывается, как только сыграна
    for (const v of views) { this.darkShown.delete(v.card.uid); if (this.darkMarks.has(v)) this.markDark(v, false); }
    // Сыгранные руны выезжают в центр стола
    views.forEach((v, i) => {
      this.stopMoveTweens(v);
      v.glow.setVisible(false);
      this.tweens.add({ targets: v, x: W / 2 - (views.length - 1) * 30 + i * 60, y: 250, duration: 220, ease: 'Cubic.easeOut' });
      v.setDepth(60 + i);
    });
    this.hand = this.hand.filter((v) => !views.includes(v));
    this.layoutHand();
    await this.wait(220);
    await this.animateScore(score, views);
    this.resolveViews(views);
    await this.runEvents(events);
    await this.afterPhase();
  }

  /** После подсчёта: вернувшиеся в руку руны (Петля времени) встают на место, остальные уходят в сброс. */
  private resolveViews(views: CardView[]): void {
    const inHand = new Set(this.b.hand.map((c) => c.uid));
    const back = views.filter((v) => inHand.has(v.card.uid));
    const gone = views.filter((v) => !inHand.has(v.card.uid));
    this.hand.push(...back);
    this.dropViews(gone);
  }

  /**
   * Ход посчитан — сразу на устройство, до анимации: закрытая игра продолжится с этого же места.
   * Поражение тоже решается здесь (фонарь или конец забега), победа — в victory().
   */
  private settle(): void {
    if (!this.b.over) saveRun('Battle', this.b);
    else if (this.b.lost && this.record === undefined) {
      this.barHeld = true;
      this.duskFell = this.b.swallowed;
      const ev = reviveInBattle(this.b);
      if (ev) { this.revival = ev; this.settle(); } else { this.record = loseBattle(this.b); bossEnd(this.b.enemy.def.id, 'lost'); }
    }
  }

  /** Итог фазы: победа/поражение, ход врага, начало следующего хода или переход к Защите. */
  private async afterPhase(): Promise<void> {
    if (!this.outcome && this.b.phase === 'enemy') {
      await this.wait(200);
      const ev = this.b.finishTurn();
      this.settle();
      await this.runEvents(ev);
    }
    this.seriesCaption(''); // серию могла оборвать гибель героя
    this.afterEvents();
  }

  /** Разблокировать ввод или показать итог боя. */
  private afterEvents(): void {
    this.syncHand();
    this.refreshUi();
    if (this.outcome === 'win') return this.victory();
    if (this.outcome === 'lose') { if (this.revival) void this.standUp(this.revival); else this.defeat(); return; }
    this.endPlay();
    this.busy = false;
    this.mode = 'play';
    this.layoutHand();
    this.updatePreview();
  }

  /**
   * «Сок» подсчёта: плашки Сила/Множ. тикают и подпрыгивают, искры летят от рун и слотов к счётчикам,
   * финал «Сила × Множ. = ИТОГ» бьёт крупным числом. Общая длительность ≲ 3 с при любом числе шагов.
   */
  private async animateScore(s: PhaseScore, views: CardView[]): Promise<void> {
    const steps = s.steps;
    const total = steps.length;
    const weight = (k: string) => (k === 'spell' ? 2 : k === 'reaction' ? 1.2 : k === 'pair' ? 2.4 : 1);
    const sumW = steps.reduce((acc, st) => acc + weight(st.kind), 0);
    const unit = Phaser.Math.Clamp(SCORE_STEPS_MS / Math.max(1, sumW), 60, 150);
    const zero: Track = { power: 0, mult: 0 };
    const row = s.phase === 'atk' ? this.atkRow : this.defRow;
    const rowColor = s.phase === 'atk' ? 0xff7a5a : 0x7ab8ff;

    this.setRowsVisible(true, s.phase);
    this.tweens.killTweensOf(this.spellsLabel);
    this.spellsLabel.setAlpha(0);
    this.setReaction(this.reactionTitle(s));
    row.set(zero);
    let shown = 0;
    /** Удар растет на глазах: итог пересчитан после каждой руны и каждого артефакта. */
    const grow = (track: Track): void => {
      const v = Math.round(track.power * track.mult);
      if (v === shown) return;
      shown = v;
      row.total.setText(String(v));
      row.total.setScale(Math.min(1, row.fitScale(row.total.width)));
    };
    row.total.setText('');
    let prev: Track = zero;
    let spellStep = 0;
    this.bled.clear();
    const { reverse, healMult } = this.b.enemy.rules;
    if (reverse && s.runes.length > 1) this.bleed(reverse.name);
    if (healMult && s.fx.some((f) => (f.type === 'heal' || f.type === 'leech') && f.n > 0)) this.bleed(healMult.name);

    for (let i = 0; i < total; i++) {
      const step = steps[i];
      const dt = unit * weight(step.kind);
      const travel = Math.round(dt * 0.45);
      Sound.scoreRiser(i, total);
      const changed: { plaque: Plaque; value: number }[] = [];
      if (step.kind !== 'mult') {
        if (step.track.power !== prev.power) changed.push({ plaque: row.power, value: step.track.power });
        if (step.track.mult !== prev.mult) changed.push({ plaque: row.mult, value: step.track.mult });
        prev = step.track;
      }
      if (step.kind === 'reaction') {
        const fit = this.reactionText.scaleX;
        this.reactionText.setScale(fit * 1.25);
        this.tweens.add({ targets: this.reactionText, scale: fit, duration: 200, ease: 'Back.easeOut' });
        this.reactionFx(REACTION_RANK[step.reaction.kind] + step.level - 1, rowColor);
        // у пары попапы заклинаний — на её шаге; у Чистой и Бури — сразу
        if (step.reaction.kind !== 'pair') for (const f of s.fx) {
          this.stepPopups(f.popups, dt);
          playCaption(this, this.captionOpts(f, s.phase), '#e8d8ff');
        }
        changed.forEach((c) => c.plaque.tickTo(c.value, dt * 0.6));
      } else if (step.kind === 'card') {
        const v = views.find((x) => x.card === step.card);
        if (v) this.tweens.add({ targets: v, y: v.y - 10, duration: 90, yoyo: true });
        if (step.cursed && step.contrib <= 0) {
          if (v) this.extinguish(v, step.card.power);
          row.power.bump(0xc0283c, false);
        } else if (v) {
          this.texts.float(v.x, v.y - 44, `+${step.contrib}`, s.phase === 'atk' ? ATK_COLOR : DEF_COLOR, 13);
          if (step.foe) { const kind = this.kindRule(step.foe); if (!kind) { this.bleed(step.foe); Sound.resistThud(); } this.texts.float(v.x, v.y - (step.resisted ? 74 : 58), step.foe, kind ? '#ffe070' : GLOW.red, FS.body); }
          if (step.resisted) { this.texts.float(v.x, v.y - 58, STR.resist.short, '#c8b8a8', FS.body); Sound.resistThud(); }
          this.sparks({ x: v.x, y: v.y - 30 }, row.power.anchor, rowColor, 5, travel);
          this.time.delayedCall(travel, () => changed.forEach((c) => c.plaque.tickTo(c.value, dt * 0.5)));
        } else changed.forEach((c) => c.plaque.tickTo(c.value, dt * 0.5));
      } else if (step.kind === 'spell') {
        const slot = this.slots[step.slot];
        const rc = Phaser.Display.Color.HexStringToColor(RARITIES[step.spell.rarity].color).color;
        if (slot) {
          this.slotFlash(slot, rc);
          // одна подпись: точная прибавка на самом артефакте, она же летит в счет
          const gain = step.text.replace(`${STR.v2.spellRepeat} `, '');
          this.spellPopup(slot, changed.length ? gain : step.popup, dt);
          const isMul = /^[x×]/.test(step.popup) || /^[x×]/.test(step.text);
          Sound.spellTrigger(isMul ? 'mult' : 'add', spellStep++);
          if (step.spell.element) this.elementFlash(slot, step.spell.element);
          if (changed.length === 0) this.burst(slot.x, slot.y, rc, 8);
          for (const c of changed) this.sparks({ x: slot.x, y: slot.y }, c.plaque.anchor, rc, 8, travel);
          if (changed.length) this.flyNumber(slot, gain.split(' ')[0], changed[0].plaque.anchor, travel);
        }
        const { track } = step;
        this.time.delayedCall(travel, () => { changed.forEach((c) => c.plaque.tickTo(c.value, dt * 0.5, rc)); grow(track); });
      } else if (step.kind === 'pair') {
        for (const v of views) if (step.fx.uids.includes(v.card.uid)) this.tweens.add({ targets: v, y: v.y - 14, duration: 110, yoyo: true });
        this.pairFx(step.fx, s.phase, views, travel, s.fx.indexOf(step.fx));
        this.stepPopups(step.fx.popups, dt);
        this.time.delayedCall(travel, () => changed.forEach((c) => c.plaque.tickTo(c.value, dt * 0.5)));
      } else {
        // множитель фазы (Чистая, Буря, Уязвимость, заряд, двойной удар): итог пересчитан
        if (step.foe) this.bleed(step.foe);
        this.texts.float(W / 2, row.total.y + 26, step.text, '#ffe070', FS.body); // под рядом чисел, внутри панели
        row.total.setText(String(step.total));
        row.power.bump(rowColor, false);
      }
      if (step.kind !== 'mult' && step.kind !== 'spell') grow(step.track);
      await this.wait(dt);
    }

    // Финал: «Сила × Множ. = ИТОГ»
    this.tweens.add({ targets: this.spellsLabel, alpha: 1, delay: 500, duration: 200 });
    const tier = scoreTier(s.total);
    Sound.scoreImpact(s.total);
    row.total.setText(''); // «...» не просвечивает под крупным числом
    if (s.total > 0) await this.bigTotal(s.total, row, tier);
    row.slam(s.track, tier, 0, s.total);
    await this.wait(140 + tier * 60);
  }

  /** Сработала пара: две руны посылают искры в точку реакции, там — её мотив и плашка «имя + эффект». */
  private pairFx(f: PhaseFx, phase: 'atk' | 'def', views: CardView[], travel: number, row = 0): void {
    const enemy = { x: this.enemy.x, y: this.enemy.y - 54 };
    const hero = { x: HERO_X + 16, y: 176 };
    // Вспышка и Магма в Защите заряжают героя, а не бьют врага
    const onHero = phase === 'def' && (f.type === 'nextAtk' || f.type === 'burnGuard' || f.reaction.id === 'steam');
    const at = onHero ? hero : enemy;
    for (const v of views) {
      if (f.uids.includes(v.card.uid)) this.sparks({ x: v.x, y: v.y - 30 }, at, ELEMENT_FLASH[v.card.element] ?? 0xffe070, 6, travel);
    }
    const n = Math.min(5, f.level + 1);
    Sound.explosion(f.reaction.id as BoomId, n);
    if (phase === 'def' && f.reaction.id === 'steam') this.time.delayedCall(260, () => this.setMist(true));
    this.time.delayedCall(120, () => {
      // подпись — на столе под сыгранными рунами: не перекрывает панель подсчёта и «+Сила» над рунами
      playExplosion(this, {
        id: f.reaction.id as BoomId, marks: n, enemy: at, hero, ground: TABLE_TOP,
        ...this.captionOpts(f, phase, row),
      });
      if (phase === 'atk') {
        this.figureFlash('enemy', ELEMENT_FLASH[f.reaction.pair?.[0] ?? 'fire'] ?? 0xffe070, 1.2);
        this.enemyRecoil(FIG.boomRecoil);
      }
    });
  }

  /** Плашка реакции; row 1 — вторая пара (Призма), под первой. */
  private captionOpts(f: PhaseFx, phase: 'atk' | 'def', row = 0) {
    return {
      title: f.reaction.name, effect: fxText(f, phase, this.b.rules.burnTurns),
      caption: { x: W / 2, y: 326 + row * 40 },
      makeText: (x: number, y: number, t: string, size: number, color: string) => txt(this, x, y, t, size, color).setStroke('#120a0e', size >= 16 ? 4 : 2),
      plateKey: (w: number, h: number) => frameTexture(this, w, h, 'dark'),
    };
  }

  /** Попапы заклинаний, усиливших реакцию: подпись над иконкой и под слотом. */
  private stepPopups(popups: { slot: number; text: string }[], dt: number): void {
    for (const p of popups) {
      const slot = this.slots[p.slot];
      if (!slot) continue;
      this.slotFlash(slot, 0xffe070);
      this.spellPopup(slot, p.text, dt);
      this.slotNote(slot, p.text, dt);
    }
  }

  /** Крупное число итога на месте «= ИТОГ»: удар, выдержка (длиннее на больших итогах), оседание в ряд. */
  private async bigTotal(v: number, row: ScoreRow, tier: 0 | 1 | 2): Promise<void> {
    const cx = row.total.x;
    const cy = row.total.y;
    const col = Phaser.Display.Color.HexStringToColor(row.color).color;
    const glow = this.totalGlow;
    this.tweens.killTweensOf(glow);
    glow.setPosition(cx, cy).setTint(col).setScale(0.5).setAlpha(0.9).setVisible(true);
    this.tweens.add({ targets: glow, scale: 2 + tier * 1.2, alpha: 0, duration: 380 + tier * 120, onComplete: () => glow.setVisible(false) });
    const size = [22, 30, 38][tier];
    const t = this.texts.get(cx, cy, String(v), size, tier === 2 ? '#fff4d0' : row.color, 4, 80);
    if (tier === 2) t.setTint(0xffe070, 0xffe070, 0xff7a5a, 0xff7a5a);
    // не выходить за «=» и правую рамку панели даже на отскоке Back.easeOut (≈ +10 %)
    const peak = Math.min(1, row.fitScale(t.width, cx) / 1.1);
    t.setScale(0.3 * peak);
    // П91-4: сила итога — в размере свечения и числа частиц; без тряски/вспышки экрана и дрожи числа
    this.burst(cx, cy, col, 8 + tier * 10, 40 + tier * 30);
    await this.tweenP({ targets: t, scale: peak, duration: 140, ease: 'Back.easeOut' });
    await this.wait(100 + tier * 130);
    await this.tweenP({ targets: t, x: row.total.x, y: row.total.y, scale: 0.4 * peak, alpha: 0.2, duration: 120, ease: 'Cubic.easeIn' });
    this.texts.release(t);
  }

  /** Проклятая руна: её Сила вспыхивает багровым и «гаснет» в 0, вверх уходит дымок. */
  private extinguish(v: CardView, power: number): void {
    const x = v.x;
    const y = v.y - 44;
    const t = this.texts.get(x, y, `+${power}`, 13, CURSE_COLOR);
    this.tweens.add({
      targets: t, alpha: 0.2, duration: 45, yoyo: true, repeat: 2,
      onComplete: () => {
        this.tweens.add({ targets: t, scaleX: 1.6, scaleY: 0.1, alpha: 0, duration: 120, onComplete: () => this.texts.release(t) });
        const z = this.texts.get(x, y, '0', 15, CURSE_COLOR).setScale(1.8);
        this.tweens.add({ targets: z, scale: 1, duration: 140, ease: 'Back.easeOut' });
        this.tweens.add({ targets: z, y: y - 18, alpha: 0, delay: 360, duration: 400, onComplete: () => this.texts.release(z) });
      },
    });
    this.fx.smoke(x, v.y - 10, [0xc0283c, 0x5a0f1e]);
  }

  /** Подпись срабатывания (popup) над иконкой: выпрыгивает, чуть поднимается и гаснет, не выходя за верх кадра. */
  /**
   * Точная прибавка под слотом («+10 Множ.», «x2.5 Множ.»): число и слово двумя строками шрифтом 8 px
   * в ширину своего слота (шаг 46 px), на месте погашенной подписи «Заклинания».
   */
  private slotNote(slot: SpellView, text: string, ms: number): void {
    if (!text) return;
    const sp = text.lastIndexOf(' ');
    const lines = sp > 0 && text.length > 6 ? [text.slice(0, sp), text.slice(sp + 1)] : [text];
    const mul = /^[x×]/.test(text);
    lines.forEach((ln, k) => {
      const t = this.texts.get(slot.x, slot.y + 28 + k * 10, ln, FS.body, mul ? '#ffb060' : '#ffe070', 2, 90);
      if (t.width > SLOT + 4) t.setScale((SLOT + 4) / t.width);
      this.tweens.add({
        targets: t, alpha: 0, delay: Math.max(380, ms * 1.6), duration: 240,
        onComplete: () => this.texts.release(t),
      });
    });
  }

  /** Прибавка артефакта летит от него к Силе или Множ.: видно, кто сколько дал. */
  private flyNumber(slot: SpellView, text: string, to: { x: number; y: number }, ms: number): void {
    const t = this.texts.get(slot.x, slot.y + 24, text, FS.body, /^[x×]/.test(text) ? '#ffb060' : '#ffe070', 2, 90);
    this.tweens.add({ targets: t, x: to.x, y: to.y, duration: Math.max(170, ms * 2), ease: 'Cubic.easeIn', onComplete: () => this.texts.release(t) });
  }

  private spellPopup(slot: SpellView, text: string, ms: number): void {
    if (!text) return;
    // две строки в пределах своего слота: число крупно сверху («×2» — оранжевое и крупнее «+40»), слово мелко снизу
    const sp = text.indexOf(' ');
    const head = sp > 0 ? text.slice(0, sp) : text;
    const tail = sp > 0 ? text.slice(sp + 1) : '';
    const mul = /^[x×]/.test(head);
    const parts: PixText[] = [];
    slot.showNumber(false);
    const hy = tail ? slot.y - 8 : slot.y - 4;
    parts.push(this.texts.get(slot.x, hy, head, mul ? 15 : 11, mul ? '#ff9a3a' : '#ffe070', 3, 90));
    if (tail) parts.push(this.texts.get(slot.x, slot.y + 10, tail, FS.body, mul ? '#ffc070' : '#ffe070', 2, 90));
    for (const t of parts) {
      const fit = Math.min(1, (SLOT + 4) / Math.max(1, t.width));
      t.setScale(fit * 1.5);
      this.tweens.add({ targets: t, scale: fit, duration: 140, ease: 'Back.easeOut' });
      this.tweens.add({
        targets: t, y: t.y - 6, alpha: 0, delay: Math.max(120, ms * 0.8) + 120, duration: 220,
        onComplete: () => { this.texts.release(t); slot.showNumber(true); },
      });
    }
  }

  /** Стихийный артефакт: вспышка иконки цветом стихии + звук стихии. */
  private elementFlash(slot: SpellView, el: string): void {
    const col = ELEMENT_FLASH[el] ?? 0xffe070;
    const fx = this.slotFx[this.slots.indexOf(slot)];
    if (fx) {
      this.tweens.killTweensOf(fx.glow);
      fx.glow.setPosition(slot.x, slot.y);
      fx.glow.setTint(col).setScale(0.9).setAlpha(1).setVisible(true);
      this.tweens.add({ targets: fx.glow, scale: 1.8, alpha: 0, duration: 420, onComplete: () => fx.glow.setVisible(false) });
    }
    const icon = slot.list.find((o) => o instanceof Phaser.GameObjects.Image && o.texture.key.startsWith('sicon-')) as Phaser.GameObjects.Image | undefined;
    if (icon) {
      icon.setTintFill(col);
      this.time.delayedCall(90, () => icon.active && icon.clearTint());
    }
    if (el === 'fire' || el === 'water' || el === 'earth' || el === 'air') Sound.elementPassive(el);
  }

  /** Вспышка рамки слота цветом редкости. */
  private slotFlash(slot: SpellView, color: number): void {
    this.tweens.killTweensOf(slot);
    slot.setScale(1.3).setAngle(6);
    this.tweens.add({ targets: slot, scale: 1, angle: 0, duration: 200, ease: 'Back.easeOut' });
    const { frame, glow } = this.slotFx[this.slots.indexOf(slot)];
    this.tweens.killTweensOf([frame, glow]);
    [frame, glow].forEach((o) => o.setPosition(slot.x, slot.y));
    frame.setStrokeStyle(2, color).setScale(1).setAlpha(1).setVisible(true);
    glow.setTint(color).setScale(0.6).setAlpha(1).setVisible(true);
    this.tweens.add({ targets: frame, scale: 1.6, alpha: 0, duration: 280, ease: 'Cubic.easeOut', onComplete: () => frame.setVisible(false) });
    this.tweens.add({ targets: glow, scale: 1.5, alpha: 0, duration: 320, onComplete: () => glow.setVisible(false) });
  }

  /** Искры по дуге (квадратичная Безье) из точки к счётчику — через общий эмиттер сцены. */
  private sparks(from: { x: number; y: number }, to: { x: number; y: number }, color: number, n: number, ms: number): void {
    this.fx.arc(from, to, color, n, ms);
  }

  /** Радиальный разлёт искр. */
  private burst(x: number, y: number, color: number, n: number, radius = 30): void {
    this.fx.burst(x, y, color, n, radius);
  }

  // ---------------- события боя ----------------

  /** Проиграть события ядра по очереди (состояние ядра уже финальное — анимация догоняет его). */
  private async runEvents(events: BEvent[]): Promise<void> {
    this.floatSlot = 0;
    const first = events.find((e) => (e.k === 'hit' || e.k === 'heroHp') && e.hp !== undefined);
    if (first?.k === 'hit') this.barHp = Math.min(this.b.hpCap, first.hp! + first.taken); else if (first?.k === 'heroHp') this.barHp = first.hp! - first.delta;
    for (const ev of events) {
      if ((ev.k === 'hit' || ev.k === 'heroHp') && ev.hp !== undefined) this.barHp = ev.hp;
      await this.playEvent(ev);
      this.floatSlot++;
    }
    if (!this.barHeld) this.barHp = undefined;
    this.refreshBar();
  }

  private enemyFloat(text: string, color: string, size = 8): void {
    const dy = (this.floatSlot % 3) * 14;
    this.texts.float(this.enemy.x, this.enemy.y - 84 - dy, text, color, size); // на враге, под колонкой намерения
  }

  private heroFloat(text: string, color: string, size = 8): void {
    const dy = (this.floatSlot % 3) * 12;
    this.texts.float(this.hero.x, this.hero.y - 74 - dy, text, color, size);
  }

  /** Пассивка врага задела героя: ее имя кровью, раз за фазу; подсчет не ждет, имена не ложатся друг на друга. */
  private bleed(name: string): void {
    if (this.bled.has(name)) return;
    this.bled.add(name);
    if (this.kindRule(name)) return this.heroFloat(name, '#ffe070');
    this.blood = this.blood.then(() => this.bloodName(name));
  }

  /** Правило поляны, которое герою не вредит (Эхо, порядок): без крови, золотом. */
  private kindRule(name: string): boolean {
    const r = gladeRule(this.b.enemy.def.glade ?? '');
    return !!r && r.name === name && !r.rule.sleep;
  }

  /** Враг наложил на героя состояние: имя кровью над головой дрожит, с букв срываются капли, герой темнеет красным. */
  private async bloodName(text: string): Promise<void> {
    const x = this.hero.x, y = this.hero.y - (this.shownShield > 0 ? 126 : 178); // над головой, но не на числе Щита
    const t = txt(this, x, y, text, FS.title, '#d01424').setStroke('#1a0004', 4).setDepth(200).setAlpha(0);
    const tint = this.hero.tintTopLeft;
    this.hero.setTint(0xff6070);
    this.tweens.add({ targets: t, alpha: 1, duration: 90 });
    const shake = this.time.addEvent({ delay: 34, loop: true, callback: () => t.setPosition(x + Phaser.Math.Between(-2, 2), y + Phaser.Math.Between(-1, 1)) });
    for (let i = 0; i < 9; i++) {
      const dx = Phaser.Math.Between(-t.width / 2 + 4, t.width / 2 - 4), h = Phaser.Math.Between(3, 7);
      const drop = this.add.rectangle(x + dx, y + 8, 2, h, i % 3 ? 0xb0101c : 0x7a0812).setDepth(199);
      this.tweens.add({ targets: drop, y: y + 8 + Phaser.Math.Between(26, 52), alpha: { from: 1, to: 0 }, delay: 120 + i * 60, duration: 520, ease: 'Quad.easeIn', onComplete: () => drop.destroy() });
    }
    await this.wait(620);
    this.hero.setTint(tint);
    shake.remove();
    t.setPosition(x, y);
    this.tweens.add({ targets: t, alpha: 0, delay: 260, duration: 380, onComplete: () => t.destroy() });
  }

  private async playEvent(ev: BEvent): Promise<void> {
    const b = this.b;
    switch (ev.k) {
      case 'turnStart':
        this.syncHand();
        this.shownShield = b.heroShield;
        this.turnText.setText(`${STR.turn} ${ev.turn}`);
        this.updateEnergy();
        this.updateHeroUi();
        this.updateIntent(ev.turn > 1);
        break;
      case 'glow':
        this.syncGlow();
        this.layoutHand();
        break;
      case 'gloom': {
        if (!ev.n) { this.burst(this.enemy.x, this.enemy.y - 60, 0x8a6ae0, 18, 56); this.underText.setVisible(false); this.spellsLabel.setVisible(true); break; }
        // туман поднимается вокруг героя и ждет удара
        Sound.enemyIntent('curse');
        const fog = this.add.image(this.hero.x, this.hero.y - 40, 'glow').setTint(0x05030c).setScale(0.6).setAlpha(0).setDepth(6);
        this.tweens.add({ targets: fog, scale: 3.4, alpha: 0.9, duration: 420, yoyo: true, hold: 260, ease: 'Sine.easeInOut', onComplete: () => fog.destroy() });
        this.underText.setText(fmt(STR.glow.underDark, { v: b.darkMult })).setColor('#cdb8ff').setVisible(true);
        this.spellsLabel.setVisible(false);
        this.tweens.add({ targets: this.underText, scale: { from: 1.5, to: 1 }, duration: 260, ease: 'Back.easeOut' });
        await this.wait(900);
        break;
      }
      case 'aura': {
        Sound.enemyIntent('heal');
        const light = this.add.image(this.hero.x, this.hero.y - 40, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffc850).setScale(0.6).setAlpha(0).setDepth(6);
        this.tweens.add({ targets: light, scale: 3, alpha: 0.8, duration: 380, yoyo: true, hold: 260, ease: 'Sine.easeInOut', onComplete: () => light.destroy() });
        await this.wait(500);
        this.underText.setVisible(false);
        this.spellsLabel.setVisible(true);
        break;
      }
      case 'energySpent':
        this.updateEnergy();
        break;
      case 'energy':
        this.updateEnergy();
        this.texts.float(60, 100, fmt(ev.next ? STR.v2.fxEnergyNext : STR.v2.fxEnergy, { v: ev.amount }), ENERGY_COLOR, 8);
        await this.wait(120);
        break;
      case 'heroHp':
        this.refreshBar();
        this.heroFloat(`${ev.delta > 0 ? '+' : '-'}${Math.abs(ev.delta)}`, ev.delta > 0 ? GOOD_COLOR : CURSE_COLOR, 16);
        if (ev.delta < 0) Sound.hurt();
        await this.wait(160);
        break;
      case 'strike':
        await this.heroStrike(ev);
        if (ev.damage > 0 && b.enemy.rules.mirror) this.bleed(b.enemy.rules.mirror.name);
        break;
      case 'curio': {
        const c = curioById(ev.id), hero = c.do === 'charge' || c.do === 'shield' || c.do === 'heal', to = hero ? this.hero : this.enemy;
        const from = { x: this.curioBox.x, y: this.curioBox.y }, dest = { x: to.x, y: to.y - 60 }, p = { t: 0 };
        const im = this.add.image(from.x, from.y, `curio-${ev.id}`).setScale(2).setDepth(120);
        Sound.packOpen();
        await this.tweenP({ targets: p, t: 1, duration: 360, ease: 'Sine.easeIn', onUpdate: () => im.setPosition(from.x + (dest.x - from.x) * p.t, from.y + (dest.y - from.y) * p.t - Math.sin(p.t * Math.PI) * 50).setAngle(p.t * 220) });
        im.destroy();
        this.burst(dest.x, dest.y, 0xffc060, 12, 36);
        this.texts.float(dest.x, dest.y + 6, c.name, '#ffd890', 14);
        this.updateEnemyUi();
        this.updateIntent(false);
        await this.wait(260);
        break;
      }
      case 'enemyDamage':
        if (ev.amount > 0) {
          Sound.hit(0.7);
          this.enemy.setTintFill(ev.source === 'burn' ? 0xff9a4a : 0xffffff);
          this.time.delayedCall(90, () => this.enemy.clearTint());
          const col = ev.source === 'burn' ? STATUS_COLOR.burn : ev.source === 'bolt' ? '#a8d0ff' : ev.source === 'blast' ? '#ffb050' : STATUS_COLOR.thorns;
          this.texts.float(this.enemy.x + (this.floatSlot % 2) * 16 - 8, this.enemy.y - 70, `-${ev.amount}`, col, 16);
          if (ev.source === 'blast') { Sound.shieldBreak(); this.burst(this.enemy.x, this.enemy.y - 46, 0xffa040, 22, 74); }
          this.burst(this.enemy.x, this.enemy.y - 40, ev.source === 'burn' ? 0xff9a4a : 0xffffff, 6, 26);
        }
        this.updateEnemyUi(ev.hp);
        await this.wait(260);
        break;
      case 'status':
        if (ev.target === 'enemy') {
          this.enemyFloat(ev.amount > 0 ? fmt(STR.v2.fxStatus, { name: statusName(ev.id), v: ev.amount }) : `${statusName(ev.id)} ${ev.total}`, STATUS_COLOR[ev.id] ?? '#ffffff');
          this.updateEnemyUi();
        } else {
          this.heroFloat(fmt(STR.v2.fxStatus, { name: statusName(ev.id), v: ev.amount }), STATUS_COLOR[ev.id] ?? '#ffffff');
          this.updateHeroUi();
        }
        await this.wait(140);
        break;
      case 'statusFail':
        this.enemyFloat(STR.v2.immune, '#c8b8a8');
        await this.wait(200);
        break;
      case 'statusRemoved':
        this.enemyFloat(`-${statusName(ev.id)}`, '#c8b8a8');
        this.updateEnemyUi();
        await this.wait(120);
        break;
      case 'heroShield':
        this.shownShield = ev.total;
        this.updateHeroUi();
        if (ev.amount > 0) Sound.block();
        await this.wait(100);
        break;
      case 'frozen':
        this.heroFloat(fmt(STR.v2.fxFrozen, { v: ev.amount }), STATUS_COLOR.frozenShield);
        this.updateHeroUi();
        await this.wait(120);
        break;
      case 'draw':
        this.syncHand();
        this.texts.float(W / 2, HAND_Y - 70, fmt(STR.v2.fxDraw, { v: ev.count }), '#fff4d0', 8);
        await this.wait(160);
        break;
      case 'chain': {
        // Отклик: джокеры, усилившие друг друга, вспыхивают слева направо, каждый следующий звучит выше
        ev.slots.forEach((i, k) => this.time.delayedCall(k * 110, () => {
          const slot = this.slots[i];
          const next = this.slots[ev.slots[k + 1]];
          if (!slot) return;
          this.slotFlash(slot, 0xffe070);
          this.burst(slot.x, slot.y, 0xffe070, 10);
          if (next) this.sparks({ x: slot.x, y: slot.y }, { x: next.x, y: next.y }, 0xffe070, 8, 110);
          Sound.jokerChain(k);
        }));
        await this.wait(ev.slots.length * 110 + 120);
        break;
      }
      case 'spell': {
        const slot = this.slots[ev.slot];
        if (slot) {
          const sp = b.spells[ev.slot];
          const rc = sp ? Phaser.Display.Color.HexStringToColor(RARITIES[sp.rarity].color).color : 0xffe070;
          this.slotFlash(slot, rc);
          this.spellPopup(slot, ev.popup, 260);
          Sound.cast(ev.slot);
          if (sp?.element) this.elementFlash(slot, sp.element);
        }
        this.updateEnemyUi();
        this.updateHeroUi();
        await this.wait(260);
        break;
      }
      case 'rune': {
        const v = this.hand.find((x) => x.card.uid === ev.uid);
        if (v) this.texts.float(v.x, v.y - 50, ev.text, '#ffe070', FS.body);
        break;
      }
      case 'curse':
        this.syncHand();
        Sound.curseRune();
        this.texts.float(W / 2, HAND_Y - 60, STR.cursedRune, CURSE_COLOR, 16);
        await this.bloodName(STR.curse);
        break;
      case 'dusk': {
        this.hallLights?.set(ev.left);
        if (ev.back) Sound.lightUp(); else Sound.snuffOut();
        this.shade();
        this.texts.float(W / 2, HAND_Y - 60, ev.left > 0 ? fmt(ev.back ? STR.foe.duskBack : STR.foe.dusk, { n: ev.left }) : STR.foe.duskEnd, ev.left > 3 ? '#ffc060' : '#ff6a4a', 16);
        await this.wait(ev.left > 0 ? 620 : 1100);
        if (!ev.back && ev.left > 0 && ev.left < 4) await this.say(STR.foe.duskLast[3 - ev.left]);
        break;
      }
      case 'dark': {
        this.darkShown = new Set(ev.uids);
        this.syncHand();
        if (!ev.uids.length) {
          Sound.lightUp();
          this.texts.float(W / 2, HAND_Y - 60, STR.foe.lit, '#ffc060', 16);
        } else {
          Sound.snuffOut();
          this.texts.float(W / 2, HAND_Y - 60, fmt(STR.foe.dark, { name: ev.by, n: ev.uids.length }), '#b8b0d0', 16);
        }
        await this.wait(420);
        break;
      }
      case 'enemy':
        await this.playEnemyEvent(ev.ev);
        break;
      case 'action':
        this.acting = ev.type;
        Sound.enemyIntent(INTENT_SOUND[ev.type]);
        this.bled.clear();
        ev.by.forEach((n) => this.bleed(n));
        if (ev.type === 'gloom' || ev.type === 'aura') {
          const dark = ev.type === 'gloom', im = this.add.image(this.enemy.x, this.enemy.y - 60, 'glow').setTint(dark ? 0x05030c : 0xffc850).setBlendMode(dark ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD).setScale(0.6).setAlpha(0).setDepth(this.enemy.depth + 1);
          this.updateResist();
          this.tweens.add({ targets: im, scale: 3.6, alpha: 0.85, duration: 460, yoyo: true, hold: 300, ease: 'Sine.easeInOut', onComplete: () => im.destroy() });
          this.seriesCaption(STR.glow.rune[dark ? 'dark' : 'light'], INTENT_COLOR[ev.type]);
          await this.wait(1200);
          this.seriesCaption('');
        }
        break;
      case 'rise':
        await this.playRise(ev.hp);
        break;
      case 'snap':
        Sound.shieldBreak();
        this.texts.float(this.enemy.x, this.enemy.y - 58, STR.foe.snap, INTENT_COLOR.stagger, 16);
        this.burst(this.enemy.x, this.enemy.y - 60, 0xffc060, 16, 46);
        this.windGlow();
        this.updateIntent(true);
        await this.wait(520);
        break;
      case 'roots':
        Sound.curseRune();
        this.syncHeld();
        await this.wait(420);
        break;
      case 'words': {
        const line = bossLine(b.enemy.def.id, 'words');
        if (line) await this.say(line);
        this.heroFloat(fmt(STR.v2.drainedNote, { v: ev.energy }), ENERGY_COLOR, 8);
        this.updateHeroUi();
        await this.wait(420);
        break;
      }
      case 'foe':
        this.enemyFloat(ev.text ? `${ev.name} ${ev.text}` : ev.name, '#ff9a60', 14);
        if (b.enemy.stoke > 0) this.updateIntent(false);
        await this.wait(260);
        break;
      case 'hit':
        await this.playHit(ev);
        break;
      case 'miss':
        await this.playHit({ ...ev, damage: 0, blocked: 0, taken: 0, shieldLeft: this.shownShield, miss: true });
        break;
      case 'double':
        this.doubleHit = true;
        break;
      case 'hand':
        this.foeHand?.deal(b.enemy);
        this.layoutEnemyColumn();
        await this.wait(260);
        break;
      case 'steps':
        this.foeHand?.steps(ev.els, !!b.enemy.rules.reverse);
        this.layoutEnemyColumn();
        break;
      case 'danced':
        this.enemyFloat(ev.right ? STR.asgal.right : STR.asgal.wrong, ev.right ? GOOD_COLOR : '#ff8a6a', 16);
        if (ev.right) Sound.cast(2); else Sound.resistThud();
        this.updateIntent(true);
        await this.wait(420);
        break;
      case 'knock':
        for (const k of ev.pairs) {
          Sound.shieldBreak();
          const at = this.foeHand?.knock(k.foe);
          if (at) { this.burst(at.x, at.y, ELEMENT_FLASH[b.enemy.hand[k.foe].el] ?? 0xffffff, 12, 34); this.texts.float(at.x, at.y + 22, STR.asgal.knocked, '#fff4c8', 8); }
          await this.wait(230);
        }
        this.foeHand?.sync(b.enemy);
        this.updateIntent(true);
        this.layoutEnemyColumn();
        if (ev.taken) await this.runesTaken(ev.pairs.map((p) => p.uid));
        // Долгий удивился: один раз за забег
        if (b.enemy.def.id === 'warden' && game.wood && !game.wood.said) { game.wood.said = true; await this.say(STR.asgal.warden); }
        break;
      case 'disarmed':
        this.seriesCaption(STR.asgal.disarmed, GOOD_COLOR, FS.title);
        await this.wait(900);
        this.seriesCaption('');
        break;
      case 'scald':
        if (ev.turns > 0) this.heroFloat(fmt(STR.asgal.scald, { v: ev.hp, t: ev.turns }), '#ff9a4a');
        this.updateHeroUi();
        await this.wait(200);
        break;
      case 'nextAtk':
        this.heroFloat(fmt(STR.v2.fxNextAtk, { v: ev.value }), '#ffe070');
        this.updateHeroUi();
        await this.wait(120);
        break;
      case 'steal':
        if (ev.gold > 0) {
          Sound.stealGold();
          this.heroFloat(fmt(STR.goldStolen, { g: ev.gold }), '#ffd860', 8);
          this.refreshBar();
          if (ev.by) await this.bloodName(ev.by);
          else await this.wait(300);
        }
        break;
      case 'stealFailed':
        this.heroFloat(STR.stealFailed, '#ffd860', 8);
        await this.wait(300);
        break;
      case 'vow': {
        this.spellRow.render();
        this.slots = this.spellRow.slots;
        const s = this.slots[ev.slot];
        Sound.curseRune();
        if (s) { this.texts.float(s.x, s.y + 34, STR.vow.broken, '#ff7a6a', 16); this.burst(s.x, s.y, 0x9a2030, 18, 40); }
        await this.wait(620);
        if (b.enemy.def.id === 'dor') { const line = brokenVoice(game); if (line) await battleSay(this, b.enemy.def.name, line, voiceOf('dor')); }
        break;
      }
      case 'mute':
        this.updateMute();
        if (ev.slot >= 0) { Sound.curseRune(); await (b.turn > 1 && b.enemy.rules.mute ? this.bloodName(b.enemy.rules.mute.name) : this.wait(260)); }
        break;
      case 'silence':
        await this.bloodName(statusName('silence'));
        break;
      case 'drain':
        this.heroFloat(fmt(STR.v2.drainedNote, { v: ev.energy }), ENERGY_COLOR, 8);
        this.updateHeroUi();
        await this.bloodName(statusName('drained'));
        break;
      case 'phaseChange':
        await this.phaseBanner(ev.ev);
        break;
      case 'gold':
        Sound.coin();
        this.heroFloat(fmt(STR.v2.fxGold, { v: ev.amount }), '#ffd860', 8);
        this.refreshBar();
        break;
      case 'resist':
        this.updateResist();
        Sound.resistShift();
        this.tweens.add({ targets: this.resistBox, scale: 1.4, duration: 140, yoyo: true });
        break;
      case 'victory':
        this.outcome = 'win';
        break;
      case 'defeat':
        this.outcome = 'lose';
        break;
    }
  }

  /** Удар героя (П91-4 «экран стоит»): выпад героя, вспышка на враге, хит-стоп, отшатывание врага и число урона. */
  private async heroStrike(r: { attack: number; absorbed: number; damage: number; broke: boolean; hp: number }): Promise<void> {
    const attack = r.attack;
    const tier = scoreTier(attack);
    const w = Phaser.Math.Clamp((Math.log10(Math.max(1, attack)) - 1) / 2, 0, 1); // 10→0, 50→0.35, 300→0.74, 1000→1
    // Выпад «вглубь»: герой уходит к врагу — выше к горизонту и мельче
    // (UI-3: выпад короче — герой не уходит за панель подсчёта)
    await this.tweenP({ targets: this.heroPose, x: HERO_X + 50, y: HERO_Y - 16, s: HERO_SCALE * 0.86, duration: 150, ease: 'Cubic.easeIn' });
    if (this.doubleHit) {
      this.doubleHit = false;
      this.texts.float(this.enemy.x, this.enemy.y - 104, STR.v2.multDouble, '#ffe070', 16);
      this.burst(this.enemy.x, this.enemy.y - 40, 0xffe070, 10, 34);
      await this.wait(130);
    }
    if (r.absorbed > 0 && !r.broke) this.texts.float(this.enemy.x + 40, this.enemy.y - 88, `${STR.shield} -${r.absorbed}`, DEF_COLOR, 16);
    if (r.broke) {
      Sound.shieldBreak();
      this.texts.float(this.enemy.x, this.enemy.y - 104, STR.shieldBroken, '#d8ecff', 16);
    }
    if (r.damage > 0) {
      Sound.hit(Math.min(2, 1 + r.damage / 300));
      // вспышка на враге (белая, на больших ударах — тёплая и с бо́льшим свечением) вместо вспышки экрана
      this.figureFlash('enemy', attack >= 300 ? 0xfff0dc : 0xffffff, 1 + w, FIG.flashMs + tier * 30);
      const dmg = this.damageNumber(r.damage, tier);
      this.burst(this.enemy.x, this.enemy.y - 40, 0xff7a5a, 6 + tier * 8, 30 + tier * 20);
      // Хит-стоп: все твины почти замирают (камера стоит)
      this.setHitStop(true);
      await this.wait(Math.round(60 + 60 * w));
      this.setHitStop(false); // возврат к текущей скорости (1 или ускоренной), а не к 1
      dmg();
      // отдача: враг один раз отшатывается назад-вверх (амплитуда растёт с ударом, ≤ 12 px) и возвращается
      this.enemyRecoil(Math.round(FIG.recoilMin + (FIG.recoilMax - FIG.recoilMin) * w), true);
    } else Sound.block();
    this.updateEnemyUi(r.hp);
    if (this.b.enemy.grudge) this.updateIntent(true); // Костяное зеркало: часть урона вернется ударом
    await this.tweenP({ targets: this.heroPose, x: HERO_X, y: HERO_Y, s: HERO_SCALE, duration: 220, ease: 'Cubic.easeOut' });
  }

  /**
   * П91-4: вспышка на фигуре вместо вспышки экрана — заливка цветом ≥ 80 мс реального времени + свечение вокруг.
   * Одна на событие и не чаще FIG.flashGapMs на фигуру (≤ 3 раз/с, в т.ч. при ускорении касанием).
   */
  private figureFlash(who: 'hero' | 'enemy', color: number, glowScale: number, ms: number = FIG.flashMs): void {
    const now = this.game.loop.time;
    if (now - this.lastFlash[who] < FIG.flashGapMs) return;
    this.lastFlash[who] = now;
    const spr = who === 'enemy' ? this.enemy : this.hero;
    spr.setTintFill(color);
    this.time.delayedCall(ms * this.speed, () => { if (spr.active) spr.clearTint(); });
    const k = (spr.displayHeight / 48) * 0.8 * glowScale;
    const g = this.add.image(spr.x, spr.y - spr.displayHeight * 0.5, 'glow').setBlendMode(Phaser.BlendModes.ADD)
      .setTint(color).setDepth(spr.depth + 1).setScale(k).setAlpha(0.6);
    this.tweens.add({ targets: g, alpha: 0, scale: k * 1.15, duration: ms + 160, ease: 'Cubic.easeOut', onComplete: () => g.destroy() });
  }

  /** П91-4: враг один раз отшатывается назад (вверх и чуть вправо, мельче) и возвращается; amp ≤ FIG.recoilMax. */
  private enemyRecoil(amp: number, force = false): void {
    if (this.posesLocked || amp <= 0) return;
    if (this.tweens.isTweening(this.enemyPose)) {
      if (!force) return;
      this.tweens.killTweensOf(this.enemyPose);
    }
    const a = Math.min(FIG.recoilMax, amp);
    this.tweens.add({
      targets: this.enemyPose, x: ENEMY_X + Math.round(a / 2), y: ENEMY_Y - a, s: this.foeScale * (1 - a * 0.004),
      duration: FIG.recoilMs, yoyo: true, ease: 'Cubic.easeOut',
      onComplete: () => { this.enemyPose.x = ENEMY_X; this.enemyPose.y = ENEMY_Y; this.enemyPose.s = this.foeScale; },
    });
  }

  /** П91-4: герой отшатывается от удара (≤ 10 px) один раз и возвращается. */
  private heroRecoil(): void {
    if (this.posesLocked) return;
    this.tweens.killTweensOf(this.heroPose);
    this.heroPose.x = HERO_X; this.heroPose.y = HERO_Y; this.heroPose.s = HERO_SCALE;
    this.tweens.add({ targets: this.heroPose, x: HERO_X + FIG.heroRecoilX, y: HERO_Y + FIG.heroRecoilY, duration: FIG.heroRecoilMs, yoyo: true, ease: 'Cubic.easeOut' });
  }

  /** П91-4: объявление реакции — свечение и искры над панелью подсчёта, размер растёт с рангом (без тряски). */
  private reactionFx(rank: number, color: number): void {
    const r = Phaser.Math.Clamp(rank, 0, 6);
    const x = this.reactionText.x, y = this.reactionText.y;
    const g = this.add.image(x, y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(color)
      .setDepth(this.reactionText.depth).setScale(1 + r * 0.45).setAlpha(0.35 + r * 0.06);
    this.children.moveBelow(g, this.reactionText); // над панелью, под надписью реакции
    this.tweens.add({ targets: g, alpha: 0, scaleX: (1 + r * 0.45) * 1.6, duration: 320 + r * 60, ease: 'Cubic.easeOut', onComplete: () => g.destroy() });
    if (r > 0) this.burst(x, y, color, 3 + r * 3, 22 + r * 8);
  }

  /** Число урона над врагом: появляется крупным во время хит-стопа, после — оседает и уплывает. */
  private damageNumber(dmg: number, tier: 0 | 1 | 2): () => void {
    const size = [20, 28, 36][tier];
    // В-1 (v0.9.1): на теле врага и всегда ниже колонки статусов (с учётом увеличения ×1.6), уплывает вниз — не на текст
    const y = Math.max(this.enemy.y - 64, this.enemyColBottom + size * 0.8 + 4);
    const t = this.texts.get(this.enemy.x, y, `−${dmg}`, size, tier === 2 ? '#ffe070' : ATK_COLOR, 4, 100).setScale(1.6);
    return () => {
      this.tweens.add({ targets: t, scale: 1, duration: 160, ease: 'Back.easeOut' });
      this.tweens.add({ targets: t, y: y + 18, alpha: 0, delay: 450 + tier * 200, duration: 500, ease: 'Cubic.easeIn', onComplete: () => this.texts.release(t) });
    };
  }

  /**
   * Удар врага по герою (одно попадание серии). В серии каждый удар - свой: замах с другой стороны, счетчик «Удар 2 из 3»,
   * Щит на глазах тает до нового числа, между ударами пауза, в конце строка итога. Ускорение на серии сбрасывается.
   */
  /** Дор не подходит: бьет лес. Корни из земли, вихрь лепестков; из кроны он только щурится. */
  private async dorHit(): Promise<void> {
    const eyes = !this.b.enemy.phase;
    // король: жест рукой, глаза загораются, губы шепчут лесу - и лес отвечает
    this.enemy.setTexture(dorKey(eyes ? '1s' : '2h'));
    if (eyes) await this.tweenP({ targets: this.enemyPose, y: ENEMY_Y - 3, duration: 240, ease: 'Sine.easeOut' });
    else await dorWhisper(this, this.enemy);
    if (this.acting === 'petals') await dorPetals(this, { x: ENEMY_X - 40, y: 190 }, { x: this.hero.x, y: this.hero.y - 70 }, this.hero.depth + 2);
    else await dorRoots(this, HERO_X, TABLE_TOP, this.hero);
    void this.tweenP({ targets: this.enemyPose, y: ENEMY_Y, duration: 260, ease: 'Sine.easeInOut' }).then(() => { if (this.posesLocked || this.b.over) return; if (!eyes || !this.b.enemy.phase) this.updateEnemyUi(); });
  }

  private async playHit(ev: { index: number; hits: number; damage: number; blocked: number; taken: number; shieldLeft: number; miss?: boolean }): Promise<void> {
    const multi = ev.hits > 1;
    if (ev.index === 0) await this.blood; // имя пассивки не ложится на число Щита
    if (multi && ev.index === 0) {
      this.series = { blocked: 0, taken: 0, missed: 0 };
      if (this.speed !== 1) this.startPlay(this.speedHint.y > 299);
    }
    const side = ev.index % 2 ? -1 : 1;
    const back = { targets: this.enemyPose, x: ENEMY_X, y: ENEMY_Y, s: this.foeScale };
    // Лич бьет медленно и тяжело: долго поднимается, падает всем весом, долго отходит
    const slow = this.b.enemy.def.sprite === 'lich' ? 1.9 : 1;
    const far = this.b.enemy.def.sprite === DOR_SPRITE;
    if (far) await this.dorHit();
    // свой удар врага Асгала: замах, выпад вместе с шагом на камеру, возврат
    const blow = this.alive ? { k: 0 } : null;
    if (blow) { this.tweens.killTweensOf(this.blow ?? {}); this.blow = blow; await this.tweenP({ targets: blow, k: HIT[0], duration: multi ? 230 : 360, ease: 'Sine.easeOut' }); void this.tweenP({ targets: blow, k: HIT[1], duration: multi ? 120 : 160, ease: 'Quad.easeIn' }).then(() => { if (this.blow === blow) this.tweens.add({ targets: blow, k: 1, delay: 60, duration: multi ? 220 : 380, ease: 'Sine.easeInOut', onComplete: () => { if (this.blow === blow) this.blow = null; } }); }); }
    if (slow > 1) { Sound.windup(); await this.tweenP({ ...back, y: ENEMY_Y - 16, x: ENEMY_X + 12 * side, s: this.foeScale * 1.05, duration: multi ? 380 : 560, ease: 'Sine.easeInOut' }); await this.wait(120); }
    if (multi) {
      this.seriesCaption(fmt(STR.v2.hitNo, { n: ev.index + 1, m: ev.hits }), '#ffe0a0');
      if (slow === 1) await this.tweenP({ ...back, x: ENEMY_X + 14 * side, y: ENEMY_Y - 8, duration: 130, ease: 'Quad.easeOut' }); // замах
    }
    // П91-4: выпад врага «на камеру» (≤ 24 px, чуть крупнее) — экран стоит; цикл серии ≥ 340 мс (вспышки ≤ 3 раз/с)
    if (!far) await this.tweenP({
      targets: this.enemyPose, x: ENEMY_X + FIG.lungeX * side, y: ENEMY_Y + FIG.lungeY, s: this.foeScale * (slow > 1 ? 1.24 : FIG.lungeScale),
      duration: multi ? 120 : 160, ease: 'Cubic.easeIn',
    });
    if (slow > 1) Sound.kingStep(6, false);
    // удар целиком в Щит - одна надпись «Заблокировано», без числа поверх нее
    if (ev.blocked > 0 && (multi || ev.taken > 0)) {
      this.texts.float(this.hero.x + 34, this.hero.y - 92, `${STR.shield} −${ev.blocked}`, DEF_COLOR, 16); // выше и правее «−N»
    }
    const was = this.shownShield;
    if (ev.miss) this.missPuff(ev.index === ev.hits - 1);
    else if (ev.taken > 0) {
      Sound.hurt();
      this.figureFlash('hero', 0xff4040, 1);
      this.heroRecoil();
      this.texts.float(this.hero.x - 66, this.hero.y - 62, fmt(STR.v2.wound, { v: ev.taken }), '#ff6a5a', 20, 650); // левее плаща, на светлом
    } else {
      Sound.block();
      // удар целиком в щит: щит вспыхивает на герое, «Заблокировано»
      this.figureFlash('hero', 0x9ad0ff, 1.1);
      this.burst(this.hero.x + 24, this.hero.y - 60, 0x7ab8ff, 8, 30);
      if (!multi) this.texts.float(this.hero.x - 4, this.hero.y - 60, STR.v2.blocked, DEF_COLOR, 16);
    }
    this.refreshBar();
    // Щит тает числом, а не меняется молча
    const n = { v: was };
    if (!ev.miss) this.tweens.add({ targets: this.shieldText, scale: { from: 1.5, to: 1 }, duration: 260, ease: 'Quad.easeOut' });
    const tick = this.tweenP({ targets: n, v: ev.shieldLeft, duration: multi ? 260 : 200, onUpdate: () => { this.shownShield = Math.round(n.v); this.updateHeroUi(); } });
    await Promise.all([tick, (slow > 1 ? this.wait(240) : Promise.resolve()).then(() => this.tweenP({ ...back, duration: (multi ? 210 : 220) * slow, ease: slow > 1 ? 'Sine.easeInOut' : 'Cubic.easeOut' }))]);
    this.shownShield = ev.shieldLeft;
    this.updateHeroUi();
    if (!multi) { if (ev.miss) await this.wait(260); return; }
    if (ev.miss) this.series.missed++;
    this.series.blocked += ev.blocked;
    this.series.taken += ev.taken;
    if (ev.index < ev.hits - 1) { await this.wait(300); return; }
    const { blocked: b, taken: t, missed: x } = this.series;
    const sum = x === ev.hits ? fmt(STR.v2.missAll, { m: x }) : x ? fmt(STR.v2.seriesMiss, { m: ev.hits, x, b, t }) : fmt(!t ? STR.v2.seriesAll : b ? STR.v2.seriesPart : STR.v2.seriesNone, { m: ev.hits, b, t });
    await this.wait(260);
    this.seriesCaption(sum, t ? '#ffb0a0' : x === ev.hits ? FOG_COLOR : DEF_COLOR);
    await this.wait(1000);
    this.seriesCaption('');
  }

  /** Подпись серии на темной плашке над числами Щита: держится всю серию, меняется с каждым ударом. */
  private seriesCaption(text: string, color = '#ffffff', size: number = FS.title): void {
    this.seriesBox?.destroy();
    this.seriesBox = undefined;
    // имя реакции и строка фазы уступают плашке место
    for (const o of [this.reactionText, this.phaseLabel]) o.setAlpha(text ? 0 : 1);
    if (!text) return;
    const t = txt(this, 0, 0, text, size, color).setStroke('#000000', 2);
    const plate = this.add.rectangle(0, 0, t.width + 26, size > FS.title ? 38 : 28, 0x120a0e, 0.92).setStrokeStyle(1, 0xb8642a);
    this.seriesBox = this.add.container(W / 2, 118, [plate, t]).setDepth(120).setScale(1.15);
    this.tweens.add({ targets: this.seriesBox, scale: 1, duration: 140, ease: 'Quad.easeOut' });
  }

  /** Туман: враг бьёт мимо — выпад уходит в сторону, над героем «Промах!». */
  /** Удар прошел сквозь Туман: пар и «Промах!». Последний удар серии уводит туман со стола. */
  private missPuff(last: boolean): void {
    Sound.explosion('steam', 1);
    const puff = this.add.image(this.hero.x + 60, this.hero.y - 60, 'glow').setTint(0xdce8f0).setDepth(45).setScale(1.2).setAlpha(0.8);
    this.tweens.add({ targets: puff, scale: 2.6, alpha: 0, duration: 700, onComplete: () => puff.destroy() });
    this.texts.float(this.hero.x + 30, this.hero.y - 88, STR.v2.miss, FOG_COLOR, 20);
    if (last) { this.setMist(false); this.updateFog(0); }
  }

  /** События самого врага (Щит сгорает, Ярость, Щит/усиление/лечение). */
  private async playEnemyEvent(ev: EnemyEvent): Promise<void> {
    const ex = this.enemy.x;
    const ey = this.enemy.y;
    switch (ev.kind) {
      case 'shieldExpired':
        this.updateEnemyUi();
        break;
      case 'rage':
        this.texts.float(ex, ey - 130, `${STR.rage} +${ev.added}`, '#ff6a4a', 11);
        this.updateRage();
        await this.wait(160);
        break;
      case 'block':
        this.texts.float(ex, ey - 110, `${STR.shield} ${ev.shield}`, DEF_COLOR, 16);
        this.tweens.add({ targets: this.enemyPose, s: this.foeScale * 1.06, duration: 120, yoyo: true });
        this.updateEnemyUi();
        await this.wait(380);
        break;
      case 'buff':
        this.texts.float(ex, ey - 110, `+${ev.value}`, INTENT_COLOR.buff, 14);
        this.enemy.setTintFill(0xffb030);
        this.time.delayedCall(140, () => this.enemy.clearTint());
        await this.wait(380);
        break;
      case 'heal':
        this.texts.float(ex, ey - 110, fmt(STR.enemyHealed, { v: ev.amount }), INTENT_COLOR.heal, 14);
        this.enemy.setTintFill(0x70e080);
        this.time.delayedCall(140, () => this.enemy.clearTint());
        this.updateEnemyUi(ev.hp);
        await this.wait(380);
        break;
      case 'cleared':
        this.enemyFloat(`-${statusName(ev.status)}`, '#c8b8a8');
        this.updateEnemyUi();
        await this.wait(160);
        break;
    }
  }

  // ---------------- проклятие рун ----------------

  private markCursed(v: CardView): void {
    const veil = this.add.rectangle(0, 0, CARD_W, CARD_H, 0x1a0628, 0.55);
    const skull = this.add.image(CARD_W / 2 - 11, -CARD_H / 2 + 13, 'icon-skull').setScale(2);
    const zero = txt(this, 0, -CARD_H / 2 + 35, '0', FS.title, CURSE_COLOR).setStroke('#000000', 2);
    v.add([veil, skull, zero]);
    v.powerText.setColor(CURSE_COLOR);
    this.curseMarks.set(v, [veil, skull, zero]);
    veil.setAlpha(0);
    this.tweens.add({ targets: veil, alpha: 1, duration: 300 });
    this.tweens.add({ targets: v, angle: { from: -4, to: 0 }, duration: 260, ease: 'Back.easeOut' });
  }

  /** Руна в темноте: рубашка и дым, видна только цена. Открывается переворотом. */
  private markDark(v: CardView, on: boolean): void {
    const flip = (fn: () => void): void => {
      this.tweens.add({ targets: v, scaleX: 0, duration: 110, ease: 'Sine.easeIn', onComplete: () => { if (!v.active) return; fn(); this.tweens.add({ targets: v, scaleX: 1, duration: 130, ease: 'Sine.easeOut' }); } });
    };
    if (!on) {
      const marks = this.darkMarks.get(v);
      this.darkMarks.delete(v);
      return flip(() => marks?.forEach((m) => m.destroy()));
    }
    const back = this.add.image(0, 0, 'card-back').setTint(0x9088a8).setVisible(false);
    const smoke = [-10, 12].map((x, i) => this.add.image(x, 8 - i * 20, 'glow').setTint(0x05030a).setScale(0.8).setAlpha(0.7).setVisible(false));
    const all = [back, ...smoke];
    this.darkMarks.set(v, all);
    flip(() => { all.forEach((o) => o.setVisible(true)); v.add(all); v.bringToTop(v.costGem); });
    this.tweens.add({ targets: smoke, y: '-=8', alpha: 0.35, duration: 1500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  private unmarkCursed(v: CardView): void {
    this.curseMarks.get(v)?.forEach((m) => m.destroy());
    this.curseMarks.delete(v);
    if (v.active) v.powerText.setColor('#fff6dc');
  }

  // ---------------- UI врага и героя ----------------

  /** Асгал: короткая строка намерения - под ней еще руны врага. */
  private woodHint(type: string): string | null {
    const en = this.b.enemy, ev = en.rules.evade?.v, A = STR.asgal;
    if (en.disarmed) return A.disarmed;
    if (ev && this.b.phase === 'atk' && this.b.turn % ev === 0) return A.away;
    if (ev && (this.b.turn + 1) % ev === 0) return A.awayNext;
    return type === 'block' ? A.closes : null;
  }

  private updateIntent(announce: boolean): void {
    const it = this.b.enemy.describeIntent();
    if (!this.busy) this.foeHand?.sync(this.b.enemy);
    this.intentIcon.setTexture(`icon-intent-${it.type}`);
    this.intentText.setText(it.label).setColor(INTENT_COLOR[it.type]);
    this.intentHint.setText(this.foeHand ? this.woodHint(it.type) ?? it.brief ?? it.hint : it.brief ?? it.hint);
    // Лунный рогач на ходу ухода прозрачен: сейчас его не достать
    const ev = this.b.enemy.rules.evade, gone = !!ev && this.b.phase === 'atk' && this.b.turn % ev.v === 0;
    if (ev && !this.b.enemy.isDead) this.enemy.setAlpha(gone ? 0.5 : 1);
    this.updateFog(this.fogBox.visible ? this.fogChance() : 0);
    this.intentBox.setScale(1);
    if (announce) this.tweens.add({ targets: this.intentBox, scale: 1.25, duration: 120, yoyo: true });
    if (it.type === 'heavy') {
      // Телеграф тяжёлого удара: значок один раз наклоняется и возвращается; враг замахивается (П91-4: экран стоит)
      this.tweens.killTweensOf(this.intentBox);
      this.intentBox.setScale(1).setAngle(0);
      this.tweens.add({ targets: this.intentBox, angle: 8, scale: announce ? 1.25 : 1, duration: 140, yoyo: true, ease: 'Sine.easeOut', onComplete: () => this.intentBox.setAngle(0) });
      if (announce && !this.posesLocked) {
        this.tweens.add({ targets: this.enemyPose, y: ENEMY_Y - 6, s: this.foeScale * 1.04, duration: 160, yoyo: true, ease: 'Sine.easeOut' });
      }
    }
    this.windGlow();
    this.updateRage();
  }

  /** Враг копит страшный удар: над ним разгорается зарево, тем сильнее, чем ближе удар. */
  private windGlow(): void {
    const en = this.b.enemy, on = !en.isDead && en.winding && en.windNeed > 0;
    this.tweens.killTweensOf(this.windLight);
    this.windLight.setVisible(on);
    if (!on) return;
    const k = en.intent.type === 'crush' ? 1 : 0.6 / (en.intent.turns ?? 1) + 0.15;
    this.windLight.setAlpha(k * 0.55).setScale(2.2 + k * 1.3);
    this.tweens.add({ targets: this.windLight, alpha: k * 0.9, scale: 2.5 + k * 1.6, duration: 620 - k * 260, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  /** Вечный дозор: упал, свет в глазах погас, и встал снова. */
  private async playRise(hp: number): Promise<void> {
    this.updateEnemyUi(0);
    this.enemy.setTintFill(0x101018);
    await this.wait(420);
    Sound.enemyIntent('curse');
    this.enemy.setTintFill(0xa8e0ff);
    this.burst(this.enemy.x, this.enemy.y - 40, 0xa8e0ff, 18, 50);
    this.seriesCaption(STR.foe.rise, '#a8e0ff', FS.big); // по центру: над врагом его закрывала колонка
    this.time.delayedCall(160, () => this.enemy.clearTint());
    this.updateEnemyUi(hp);
    await this.wait(1100);
    this.seriesCaption('');
  }

  /** Пара «иконка + число» по центру колонки, правым краем не ближе 4 px к резисту; с Туманом — правее, чтобы «30 %» не лез под слоты. */
  private placeIntent(): void {
    this.intentIcon.x = -4;
    this.intentText.x = -2;
    const iw = this.intentIcon.displayWidth + 2 + this.intentText.width;
    const min = this.fogBox.visible ? COL_LEFT + this.fogText.width + 24 : COL_LEFT;
    this.intentBox.x = Math.min(Math.max(Math.round(ENEMY_X - iw / 2), min), INTENT_RIGHT - iw) + this.intentIcon.displayWidth + 4;
  }

  private updateRage(): void {
    const f = this.b.enemy;
    const r = f.projectedRage;
    this.turnText.setText(`${STR.turn} ${f.turn + 1}`);
    // до Ярости больше хода - строки нет: угол над врагом самый тесный на телефоне
    if (r > 0) this.rageText.setText(`${STR.rage}${this.foeHand ? '\n' : ' '}+${r}`).setColor('#ff6a4a');
    else this.rageText.setText(f.turn + 2 === f.rageFrom ? fmt(STR.rageHint, { v: f.rageStep }) : '').setColor('#c8b8a8');
    this.layoutEnemyColumn();
  }

  private updateEnemyUi(hpOverride?: number): void {
    const f = this.b.enemy;
    const hp = Math.max(0, hpOverride ?? f.hp);
    // Дор еще не спустился: добивающий удар доигрывает по глазам, полоса пуста
    if (f.def.sprite === DOR_SPRITE && f.phase > this.formShown) { this.enemy.setTexture(dorKey('1s')); this.enemyBar.width = 0; this.enemyHpText.setText(`0/${f.def.phases![this.formShown].hp ?? f.def.hp}`); return; }
    this.enemy.setTexture(packTexture(f, hp));
    this.darken();
    this.enemyBar.width = Math.max(0, BAR_W * (hp / f.maxHp));
    this.enemyHpText.setText(`${hp}/${f.maxHp}`);
    const sh = f.shield;
    this.enemyShieldBg.setVisible(sh > 0);
    this.enemyShieldBar.setVisible(sh > 0).width = Math.max(4, BAR_W * Math.min(1, sh / f.maxHp));
    this.enemyShieldText.setText(sh > 0 ? `${STR.shield} ${sh}` : '');
    this.phaseText.setText(f.traits.length > 1 || BIG[f.def.sprite] ? '' : f.phaseTitle ?? ''); // имена пассивок важнее, боссу строка закрывала бы голову; фаза есть в окне врага
    // в Асгале под HP стоят руны врага: имя повадки закрыло бы лицо, оно есть на постере и в окне врага
    const parts: string[] = (this.foeHand ? [] : f.traits).map((t) => (f.risen && traitById(t)?.rule?.undying ? STR.foe.risen : traitById(t)?.name ?? t));
    for (const id of ENEMY_STATUS_ORDER) {
      const n = f.st(id);
      if (n <= 0) continue;
      parts.push(this.enemyStatusLabel(id));
    }
    for (const id of guardOf(f)) parts.push(reactionById(id).name);
    if (f.gloom > 1) parts.push(STR.glow.foeUnder);
    // строки собираем сами: разделитель «·» не остаётся висеть в конце строки
    const lines: string[] = [];
    for (const p of parts) {
      const joined = lines.length ? `${lines[lines.length - 1]} · ${p}` : p;
      if (lines.length && this.enemyStatusText.setText(joined).width >= COL_W - 4) lines.push(p);
      else lines[Math.max(0, lines.length - 1)] = joined;
    }
    // у Лича три имени: в узкой колонке они закрывали бы череп, поэтому строки шире и имена ложатся парами
    if (f.traits.length > 2) {
      lines.length = 0;
      for (const p of parts) {
        const at = lines.findIndex((l) => this.enemyStatusText.setText(`${l} · ${p}`).width <= (this.b.lights ? COL_W - 14 : COL_WIDE)); // у короля широкая строка заходила под панель
        if (at < 0) lines.push(p); else lines[at] += ` · ${p}`;
      }
    }
    this.enemyStatusText.setText(lines.join('\n'));
    this.layoutEnemyColumn();
  }

  /** «Горение 120 (3 хода)», «Слабость 25 %», «Уязвимость 1». */
  private enemyStatusLabel(id: string): string {
    const en = this.b.enemy;
    const n = en.st(id);
    if (id === 'burn' && !this.b.rules.burnForever) {
      const t = en.burnLeft;
      return fmt(STR.v2.burnLeft, { name: statusName(id), n, t, w: pluralRu(t, STR.v2.turnForms) });
    }
    return `${statusName(id)} ${n}${id === 'weak' || id === 'poison' ? ' %' : ''}`;
  }

  /** Заряды и статусы героя: строка под Щитом и описание для окна состояния. */
  private heroStatuses(): StateRow[] {
    const b = this.b;
    const out: StateRow[] = [];
    if (b.gloom > 0) out.push({ icon: 'icon-intent-gloom', name: fmt(STR.glow.underDark, { v: b.darkMult }), desc: fmt(STR.glow.next, { v: b.darkMult }) });
    if (b.nextAtk > 0) out.push({ name: fmt(STR.v2.nextAtkStatus, { v: b.nextAtk }), desc: fmt(STR.v2.nextAtkDesc, { v: b.nextAtk }) });
    if (b.burnGuard > 0) out.push({ name: fmt(STR.v2.guardStatus, { v: b.burnGuard }), desc: fmt(STR.v2.guardDesc, { v: b.burnGuard }) });
    if (b.scald.left > 0) out.push({ name: fmt(STR.asgal.scald, { v: b.scald.hp, t: b.scald.left }), desc: fmt(STR.asgal.scaldDesc, { v: b.scald.hp, t: b.scald.left }) });
    const val: [string, number, boolean][] = [
      ['thorns', b.thorns, b.thorns > 0], ['frozenShield', b.frozen, b.frozen > 0], ['silence', 0, b.silenced], ['drained', b.drained, b.drained > 0],
    ];
    for (const [id, n, on] of val) if (on) out.push({ name: n > 0 ? `${statusName(id)} ${n}` : statusName(id), desc: statusDesc(id, n) });
    return out;
  }

  private statusPlate(): Phaser.GameObjects.Rectangle {
    return this.add.rectangle(0, 0, 10, 10, 0x0a0610, 0.6).setOrigin(0.5, 0).setVisible(false);
  }

  /** Подложка точно под строками (все по центру одной колонки). */
  private fitPlate(plate: Phaser.GameObjects.Rectangle, texts: Phaser.GameObjects.Text[]): void {
    plate.setVisible(texts.length > 0);
    if (!texts.length) return;
    const top = Math.min(...texts.map((t) => t.y));
    const bottom = Math.max(...texts.map((t) => t.y + t.height));
    plate.setPosition(texts[0].x, top - 1).setSize(Math.ceil(Math.max(...texts.map((t) => t.width))) + 10, Math.ceil(bottom - top) + 2);
  }

  /** Накопленное джокерами — на их слотах. */
  private updateCounters(): void {
    this.updateMute();
    this.slots.forEach((s, i) => s.setCounter(this.b.spells[i] ? this.b.counter(this.b.spells[i]) : ''));
  }

  /** Артефакт, которому враг велел молчать: темный слот, цепь крестом и подпись под ним. */
  private updateMute(): void {
    const i = this.b.mutedSlot, slot = i >= 0 ? this.slots[i] : undefined;
    this.spellsLabel.setVisible(!this.underText?.visible && (!slot || Math.abs(i - 2) > 1)); // подпись стоит под средним слотом, «Молчит» встает на ее место
    if (!slot) { this.muteMark?.destroy(); this.muteMark = undefined; return; }
    if (this.muteMark?.active && this.muteMark.x === slot.x) return;
    this.muteMark?.destroy();
    const chain = (a: number): Phaser.GameObjects.GameObject[] => [-3, -2, -1, 0, 1, 2, 3].map((k) => this.add.rectangle(k * 6 * Math.cos(a), k * 6 * Math.sin(a), 6, 3, k % 2 ? 0x8a8494 : 0xc8c0cc).setRotation(a).setStrokeStyle(1, 0x1a141e));
    this.muteMark = this.add.container(slot.x, slot.y, [
      this.add.rectangle(0, 0, SLOT, SLOT, 0x0a0410, 0.62), ...chain(Math.PI / 4), ...chain(-Math.PI / 4),
      txt(this, 0, SLOT / 2 + 8, STR.foe.muted, FS.body, GLOW.red).setStroke('#000000', 3),
    ]).setDepth(53).setScale(1.5).setAlpha(0);
    this.tweens.add({ targets: this.muteMark, alpha: 1, scale: 1, duration: 200, ease: 'Back.easeOut' });
  }

  private updateHeroUi(): void {
    this.updateCounters();
    this.shieldText.setText(this.shownShield > 0 ? `${STR.shield} ${this.shownShield}` : '');
    // о Тьме уже сказано над листом: вторая такая же строка ложилась на капюшон
    const dark = fmt(STR.glow.underDark, { v: this.b.darkMult }), lines = this.heroStatuses().map((r) => r.name).filter((n) => n !== dark || !this.underText?.visible);
    // больше трёх строк закрыли бы героя целиком: остальное — «ещё N», полный список по касанию
    if (lines.length > 3) lines.splice(2, lines.length, fmt(STR.v2.moreStatuses, { n: lines.length - 2 }));
    this.heroStatusText.setText(lines.join('\n'));
    this.fitPlate(this.heroPlate, lines.length ? [this.heroStatusText] : []);
  }

  private battleMusic(): void {
    const boss = game.enemy.boss;
    if (game.wood) return Sound.playTheme(boss ? 'dor' : 'woodBattle', 0);
    Sound.playTheme(game.isDeep ? (boss ? 'deepBoss' : 'deepBattle') : boss ? 'boss' : 'battle', game.darkness);
  }

  /** Босс говорит посреди боя (смена фазы, фонарь поднял героя, перед смертью); обычный враг - изредка перед смертью. */
  private async bossSays(at: 'phase' | 'lantern' | 'death', phase?: number): Promise<void> {
    const e = this.b.enemy.def, line = at === 'death' && LAST[e.id] ? lastWords(game, e.id) : bossLine(e.id, at, phase);
    if (line) await this.say(line);
  }

  private async say(line: string): Promise<void> {
    const e = this.b.enemy.def, hint = this.speedHint.visible;
    this.speedHint.setVisible(false);
    this.hand.forEach((v) => v.setVisible(false)); // слова не ложатся на руны
    await battleSay(this, e.name, line, voiceOf(e.id));
    this.speedHint.setVisible(hint);
    this.hand.forEach((v) => v.setVisible(true));
  }

  /** Вступление боя: постер «Странник VS моб» и правило его пассивки; касание пропускает. */
  private async intro(): Promise<void> {
    if (this.resumed && (!hasTalk(this.b.enemy.def.id) || game.metNode === game.node)) return;
    const ids = this.b.enemy.traits;
    noteSeen([foeSeen(this.b.enemy.def.id), ...ids.map(traitSeen)]);
    const talk = meetBoss(this.b.enemy.def.id);
    // король сидел в темноте: лампы занялись от фонаря героя
    if (this.b.lights) {
      Sound.stopMusic();
      const dawn = await kingAwakes(this, profile.lantern.charged, !profile.bosses[this.b.enemy.def.id]?.met);
      if (talk.length) this.time.delayedCall(440, () => void dawn()); else await dawn();
    }
    if (talk.length) {
      bossMet(await bossTalk(this, this.b.enemy.def, talk));
      game.metNode = game.node;
      saveRun('Battle', this.b);
      this.battleMusic();
    }
    await vsPoster(this, this.b.enemy.def, ids);
    const rule = this.b.enemy.def.glade ? gladeRule(this.b.enemy.def.glade) : undefined;
    if (rule) await this.traitBanner([], STR.asgal.ruleTitle, undefined, false, rule);
    // эти действуют на героя сразу, а не с его первого хода рунами
    for (const t of ids.map((id) => traitById(id))) if (t?.rule?.maxRunes || t?.rule?.mute) this.bleed(t.name);
  }

  /** Полоса обугленного свитка во весь экран: над именем - кто, ниже - сами пассивки. */
  private async traitBanner(ids: readonly string[], head: string, atShow?: () => Promise<void>, hold = false, rule?: { name: string; desc: string }): Promise<void> {
    const found = ids.map((id) => traitById(id)).filter((t) => t !== undefined);
    noteSeen(found.map((t) => traitSeen(t.id)));
    // пассивки у Лича кончились (выпало две на три фазы) - полоса без новой: крупно сама фаза
    const list: { name: string; desc: string; rule?: TraitDef['rule'] }[] = rule ? [rule] : found.length ? found : [{ name: head, desc: STR.foe.noNewTrait }];
    const D = 150, left = VIEW_MAX.left, full = VIEW_MAX.right - VIEW_MAX.left;
    const h = 44 + Math.max(1, list.length) * 48 + (hold ? 20 : 0), cy = 196, top = cy - h / 2;
    this.startScene();
    const dim = fullRect(this, 0x05020a, 0.55).setDepth(D).setAlpha(0);
    const strip = this.add.rectangle(left, cy, full, h, 0x1c0f10, 0.94).setOrigin(0, 0.5).setDepth(D).setScale(1, 0);
    const edges = [top, top + h].map((y) => this.add.rectangle(W / 2, y, full, 2, 0xb8642a).setDepth(D).setScale(0, 1));
    const cap = txt(this, W / 2, top + 17, found.length || rule ? head : this.b.enemy.def.name, FS.body, GLOW.dim).setDepth(D + 1).setAlpha(0);
    const all: Phaser.GameObjects.GameObject[] = [dim, strip, ...edges, cap];
    this.tweens.add({ targets: dim, alpha: 0.55, duration: 180 });
    this.tweens.add({ targets: edges, scaleX: 1, duration: 260, ease: 'Cubic.easeOut' });
    await this.tweenP({ targets: strip, scaleY: 1, duration: 200, ease: 'Cubic.easeOut' });
    this.tweens.add({ targets: cap, alpha: 1, duration: 160 });
    Sound.enemyIntent('curse');
    this.updateEnemyUi();
    let y = top + 42;
    for (const t of list) {
      const name = bold(txt(this, W / 2, y, t.name, FS.big, '#ff5a48'), '#ff5a48').setShadow(0, 2, '#000000', 4).setDepth(D + 1).setAlpha(0).setScale(1.5);
      const desc = txt(this, W / 2, y + 23, traitDesc(t, this.b.enemy), FS.body, GLOW.main).setDepth(D + 1).setAlpha(0);
      if (desc.width > 600) desc.setScale(600 / desc.width);
      all.push(name, desc);
      await this.tweenP({ targets: name, alpha: 1, scale: 1, duration: 200, ease: 'Cubic.easeIn' });
      this.tweens.add({ targets: desc, alpha: 1, duration: 200 });
      await this.wait(220);
      y += 48;
    }
    await atShow?.();
    if (hold) all.push(await this.waitTap(top + h - 15)); else await this.wait(1100 + list.length * 500);
    await this.tweenP({ targets: all, alpha: 0, duration: 220 });
    all.forEach((o) => o.destroy());
    this.endPlay();
    // эти действуют на героя сразу, а не с его первого хода рунами
    for (const t of found) if (t.rule?.maxRunes || t.rule?.mute) this.bleed(t.name);
  }

  /** Ждать касания игрока; внизу полосы - подсказка. */
  private async waitTap(y: number): Promise<Phaser.GameObjects.Text> {
    this.endPlay();
    await this.wait(250);
    const t = txt(this, W / 2, y, STR.v2.tapNext, FS.body, '#fff4d0').setStroke('#000000', 2).setDepth(152);
    this.tweens.add({ targets: t, alpha: 0.45, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    await new Promise<void>((ok) => this.input.once('pointerup', () => ok()));
    Sound.click();
    this.tweens.killTweensOf(t);
    return t;
  }

  /** Новая фаза босса: Лич открывает еще одну пассивку из своих. */
  private async phaseBanner(ev: PhaseEvent): Promise<void> {
    if (this.b.enemy.def.sprite === DOR_SPRITE) await this.dorSteps();
    await this.bossSays('phase', ev.index);
    await this.traitBanner(ev.traits, fmt(STR.foe.newPhase, { name: ev.title }), async () => { for (const e of ev.events) await this.playEnemyEvent(e); }, true);
    this.updateMute();
  }

  /** Дор спустился из кроны: облик и полоса HP новые, фонарь героя погас, снято все, что держало руны. */
  private async dorSteps(): Promise<void> {
    this.syncHand();
    this.updateResist();
    this.setMist(false);
    this.posesLocked = true;
    this.fitPlate(this.enemyPlate, []);
    const column = [this.enemyHpBg, this.enemyBar, this.enemyHpText, this.enemyShieldBg, this.enemyShieldBar, this.enemyShieldText, this.enemyStatusText, this.phaseText, this.intentBox, this.intentHint, this.rageText];
    column.forEach((o) => o.setAlpha(0));
    await dorDescends(this, {
      eyes: this.enemy, lamp: { x: this.lantern.x, y: this.lantern.y },
      put: () => { this.foeScale = this.enemyPose.s = DOR_SCALE.battle; this.enemyLift = 0; this.enemy.setTexture(dorKey('2')).setScale(this.foeScale).setPosition(ENEMY_X, ENEMY_Y); this.enemyShadow.setTexture(shadowTexture(this, this.enemy.width)).setScale(this.foeScale).setPosition(ENEMY_X, ENEMY_Y); },
      out: () => { this.hero.setTexture('hero-back-off'); this.tweens.killTweensOf(this.lantern); this.lantern.setVisible(false); },
    });
    this.posesLocked = false;
    column.forEach((o) => o.setAlpha(1));
    this.formShown = this.b.enemy.phase;
    this.updateEnemyUi();
    this.updateIntent(true);
    this.updateHeroUi();
  }

  /** На сколько поднять врага Асгала, чтобы макушка была на своем месте. Крона Дора висит выше. */
  private woodLift(key: string): number { if (key.startsWith('enemy-dor-2')) return 0; return ENEMY_Y - ((key.startsWith('enemy-dor-1') ? EYES_TOP : WOOD_TOP) + this.textures.get(key).getSourceImage().height); }

  // ---------------- итоги ----------------

  private victory(): void {
    this.endPlay();
    this.posesLocked = true;
    const sprite = this.b.enemy.def.sprite;
    bossEnd(this.b.enemy.def.id, 'beaten');
    const reward = winBattle(this.b);
    this.refreshBar();
    this.busy = true;
    this.startScene();
    // Дор не падает: опускает руки, дальше - луг, где он отходит с дороги
    if (sprite === DOR_SPRITE) {
      this.enemy.setTexture(dorKey('2l'));
      this.foeHand?.hide();
      void this.wait(1300).then(() => { this.endPlay(); fadeTo(this, 'Glade', { record: reward.record }); });
      return;
    }
    // сперва последние слова, потом смерть
    const dying = this.bossSays('death').then(() => {
      this.crack?.setVisible(false);
      const sunk = Math.max(0, -this.enemyLift) / this.foeScale;
      if (sprite === 'lich') return lichDies(this, this.enemy, sunk);
      if (sprite === 'snuffer') return kingLeaves(this, this.enemy, this.b.enemy.phase + 1, profile.lantern.charged);
      if (game.wood || isWoodFoe(sprite)) {
        Sound.lanternLit();
        this.enemy.setVisible(false);
        this.foeHand?.hide();
        for (const o of [this.enemyPlate, this.enemyStatusText, this.phaseText, this.intentBox, this.intentHint, this.rageText]) o.setVisible(false);
        this.tweens.add({ targets: this.enemyAura, alpha: 0, duration: 1400 });
        // засыпая, он опускается на траву у края стола и виден целиком
        return sleeper(this, sprite, this.enemy.x, this.enemy.y, this.enemy.depth, 0, 3400, Math.max(0, this.enemy.y - (TABLE_TOP - 4)), this.enemy).then(() => undefined);
      }
      Sound.mobDeath(sprite);
      this.tweens.add({ targets: [this.enemyShadow, this.enemyAura], alpha: 0, duration: 1400 });
      return playDeath(this, this.enemy, sprite, sunk, !!this.b.enemy.def.elite);
    });
    const show = (): void => { this.endPlay(); Sound.victory(); if (testMode() === 'fights') { this.time.delayedCall(700, () => fadeTo(this, 'Fights')); return; } void this.goldPanel(reward); };
    if (reward.record) return void dying.then(show);
    // после Лича лавки нет: путь идет в подвал башни, привал у ворот впереди
    if (game.wood) { game.advance(); saveRun('Wood'); }
    else if (this.b.enemy.def.boss && game.isLastNode) { this.barHeld = true; game.enterWood(); saveRun('Wood'); } // за троном Шимелла - Асгал
    else if (this.b.enemy.def.boss) { game.advance(); saveRun('Walk'); } else saveRun('Shop');
    void dying.then(show);
  }

  /**
   * Окно победы (правка 8, анкета 0.11): темный подпаленный свиток, строки награды по одной, крупный итог, сургуч.
   */
  private async goldPanel(r: WonBattle): Promise<void> {
    this.busy = true;
    const E = STR.economy;
    const D = 201, PW = 480, PH = 342, top = H / 2 + 8 - PH / 2;
    const L = W / 2 - 192, R = W / 2 + 192;
    const e = this.b.enemy.def;
    fullRect(this, 0x000000, 0.62).setDepth(200).setInteractive();
    const paper = scorched(this, W / 2, H / 2 + 8, PW, PH).setDepth(D).setAlpha(0);
    this.startScene(D + 5);
    await this.tweenP({ targets: paper, alpha: 1, scaleY: { from: 1.5, to: 2 }, duration: 200, ease: 'Cubic.easeOut' });
    const show = <T extends Phaser.GameObjects.Text>(t: T, dy = 6): T => {
      t.setDepth(D + 1).setAlpha(0);
      this.tweens.add({ targets: t, alpha: 1, y: { from: t.y + dy, to: t.y }, duration: 160, ease: 'Cubic.easeOut' });
      return t;
    };
    show(bold(txt(this, W / 2, top + 36, STR.victory, FS.big, GLOW.gold), GLOW.gold).setShadow(0, 2, '#000000', 4));
    const wood = isWoodFoe(e.sprite), last = !wood && !!game.wood;
    show(txt(this, W / 2, top + 60, wood ? fmt(STR.asgal.asleep, { name: e.name }) : r.record ? STR.runWon : e.elite ? `${STR.foe.elite} · ${e.name}` : e.name, FS.body, GLOW.dim));
    const label = (l: GoldLine): string => {
      switch (l.key) {
        case 'reward': return E.goldReward;
        case 'tempo': return fmt(E.goldTempo, { n: l.n ?? 0 });
        case 'unhurt': return l.n ? fmt(E.goldUnhurt, { n: l.n }) : E.goldUnhurtClean;
        case 'overkill': return fmt(E.goldOverkill, { n: l.n ?? 0 });
        case 'variety': return fmt(E.goldVariety, { n: l.n ?? 0, w: pluralRu(l.n ?? 0, E.goldVarietyWords) });
        case 'spells': return E.goldSpells;
        case 'curio': return STR.curio.goldLine;
        case 'interest': return fmt(E.goldInterest, { n: l.n ?? 0 });
      }
    };
    // строк под итогом бывает до четырех: итог поднимается, чтобы они не легли на кнопку
    const up = 16 * Math.max(0, (r.practice ? 1 : 0) + (r.curio ? 1 : 0) + (e.elite ? 1 : 0) - 1);
    const step = Math.min(19, Math.floor((128 - up) / Math.max(1, r.lines.length)));
    let y = top + 82;
    for (const l of r.lines) {
      await this.wait(200);
      const col = l.gold >= 0 ? GLOW.gold : GLOW.red;
      const a = show(txt(this, L, y, label(l), FS.body, GLOW.main, [0, 0.5]));
      const v = show(bold(txt(this, R - 18, y, l.gold >= 0 ? fmt(E.goldLine, { g: l.gold }) : fmt(E.goldLineMinus, { g: -l.gold }), FS.title, col, [1, 0.5]), col));
      this.add.image(R - 6, y, 'icon-coin').setScale(1.5).setDepth(D + 1);
      for (let x = L + a.width + 8; x < R - 18 - v.width - 6; x += 7) this.add.rectangle(Math.round(x), y + 4, 2, 2, 0x9a7430, 0.6).setDepth(D + 1);
      Sound.coin();
      y += step;
    }
    if (wood) return this.woodSpoils(r, show, { L, R, D, top, PH, PW });
    await this.wait(260);
    // итог: число набегает
    const ty = top + 228 - up;
    this.add.rectangle(W / 2, ty - 17, R - L, 1, 0xd8a848, 0.8).setDepth(D + 1);
    show(bold(txt(this, L, ty, E.goldSum, FS.title, GLOW.main, [0, 0.5]), GLOW.main));
    const total = show(bold(txt(this, R - 22, ty, '+0', FS.big, GLOW.gold, [1, 0.5]), GLOW.gold));
    this.add.image(R - 7, ty, 'icon-coin').setScale(2).setDepth(D + 1);
    const run = { g: 0 };
    await this.tweenP({ targets: run, g: r.gold, duration: 420, ease: 'Cubic.easeOut', onUpdate: () => total.setText(`+${Math.round(run.g)}`) });
    total.setText(`+${r.gold}`);
    Sound.coin();
    // сургуч ложится на свиток
    const seal = waxSeal(this, W / 2 + PW / 2 - 62, top + PH - 52).setDepth(D + 2).setScale(4).setAlpha(0);
    await this.tweenP({ targets: seal, scale: 2, alpha: 1, duration: 170, ease: 'Cubic.easeIn' });
    Sound.block();
    let ny = ty + 24;
    const note = async (text: string, color: string): Promise<Phaser.GameObjects.Text> => { await this.wait(160); const t = show(txt(this, W / 2, ny, text, FS.body, color)); ny += 16; return t; };
    if (r.practice) { await note(fmt(E.practiceUp, { name: trackTitle(r.practice.track), n: r.practice.level }), GLOW.green); Sound.cast(2); }
    if (r.curio) {
      const t = await note(fmt(STR.curio.found, { name: curioById(r.curio).name }), GLOW.gold);
      this.add.image(Math.round(t.x - t.width / 2 - 13), ny - 16, `curio-${r.curio}`).setDepth(D + 1);
    }
    if (e.elite) await note(STR.foe.elitePack, '#e0b0ff');
    // фонарь: сколько накоплено после этой победы
    const lampText = r.lit ? STR.lantern.gainLit : profile.lantern.charged ? STR.lantern.shortLit : fmt(STR.lantern.gain, { n: profile.lantern.points, m: PROGRESS.lantern.need });
    const lamp = await note(lampText, r.lit ? GLOW.gold : GLOW.dim);
    this.add.image(Math.round(lamp.x - lamp.width / 2 - 12), ny - 16, lanternIcon()).setScale(1.5).setDepth(D + 1);
    if (r.lit) Sound.lanternLit();
    this.endPlay();
    const king = last || this.b.enemy.def.id === 'snuffer'; // за троном - торговая дорога гномов и портал
    const go = king ? () => fadeTo(this, 'Portal', { record: r.record }) : r.record ? () => fadeTo(this, 'Result', { record: r.record }) : () => fadeTo(this, e.boss ? 'Walk' : 'Shop');
    menuButton(this, W / 2, top + PH - 34, 176, 34, king ? STR.asgal.toPortal : r.record ? STR.ok : e.boss ? STR.toGates : STR.toShop, go, { hot: true }).setDepth(D + 1);
  }

  /** Кисточка уносит руны героя: они улетают к ней, под ней написано какие. */
  private async runesTaken(uids: number[]): Promise<void> {
    const cards = game.deck.filter((c) => uids.includes(c.uid));
    this.seriesCaption(fmt(STR.asgal.takenRunes, { name: this.b.enemy.def.name, list: cards.map((c) => `${elementById(c.element).name} ${c.power}`).join(', ') }), '#ffb0a0', FS.title);
    await Promise.all(cards.map((c, i) => {
      const v = cardView(this, W / 2 + (i - (cards.length - 1) / 2) * 60, 250, c).setDepth(210);
      return this.tweenP({ targets: v, x: this.enemy.x, y: this.enemy.y - this.enemy.displayHeight * 0.5, scale: 0.25, alpha: 0.2, angle: 20, duration: 620, delay: 200 + i * 110, ease: 'Cubic.easeIn' }).then(() => v.destroy());
    }));
    await this.wait(500);
    this.seriesCaption('');
  }

  /** Асгал: золота нет, вместо него трофей уснувшего и пак. */
  private async woodSpoils(r: WonBattle, show: <T extends Phaser.GameObjects.Text>(t: T, dy?: number) => T, o: { L: number; R: number; D: number; top: number; PH: number; PW: number }): Promise<void> {
    const A = STR.asgal, E = STR.economy, cx = W / 2;
    const big = this.add.image(cx, o.top + 120, trophyTexture(this)).setScale(9).setAlpha(0).setDepth(o.D + 1);
    await this.tweenP({ targets: big, alpha: 1, scale: 5, duration: 320, ease: 'Back.easeOut' });
    Sound.coin();
    show(bold(txt(this, cx, o.top + 164, A.trophy, FS.title, GLOW.gold), GLOW.gold));
    show(txt(this, cx, o.top + 184, A.trophyFor, FS.body, GLOW.dim));
    await this.wait(260);
    this.add.rectangle(cx, o.top + 202, o.R - o.L, 1, 0xd8a848, 0.8).setDepth(o.D + 1);
    let y = o.top + 220;
    const row = async (text: string, color: string): Promise<Phaser.GameObjects.Text> => { await this.wait(160); const t = show(txt(this, cx, y, text, FS.body, color)); y += 18; return t; };
    if (game.offer) await row(game.offer.pack.id === 'spellRare' ? A.yearsGain : A.packGain, '#e0b0ff');
    if (r.practice) { await row(fmt(E.practiceUp, { name: trackTitle(r.practice.track), n: r.practice.level }), GLOW.green); Sound.cast(2); }
    const lamp = await row(r.lit ? STR.lantern.gainLit : profile.lantern.charged ? STR.lantern.shortLit : fmt(STR.lantern.gain, { n: profile.lantern.points, m: PROGRESS.lantern.need }), r.lit ? GLOW.gold : GLOW.dim);
    this.add.image(Math.round(lamp.x - lamp.width / 2 - 12), y - 18, lanternIcon()).setScale(1.5).setDepth(o.D + 1);
    const seal = waxSeal(this, cx + o.PW / 2 - 62, o.top + o.PH - 52).setDepth(o.D + 2).setScale(4).setAlpha(0);
    await this.tweenP({ targets: seal, scale: 2, alpha: 1, duration: 170, ease: 'Cubic.easeIn' });
    this.endPlay();
    menuButton(this, cx, o.top + o.PH - 34, 176, 34, STR.toGates, () => fadeTo(this, 'Wood'), { hot: true }).setDepth(o.D + 1);
  }

  /** Смертельный удар у Лича при горящем фонаре: герой оседает, вспышка, он встает, и бой идет дальше с того же места. */
  private async standUp(next: BEvent[]): Promise<void> {
    this.revival = null;
    this.outcome = null;
    if (this.duskFell) this.freeBar();
    if (this.duskFell) { this.duskFell = false; this.endPlay(); await kingComes(this, profile.lantern.charged, 700); this.battleMusic(); this.startPlay(); await this.runEvents(next); this.afterEvents(); return; }
    const { x, y } = this.hero, glow = { y: this.lantern.y, alpha: this.lantern.alpha };
    this.fallen();
    await playFall(this, { from: { x: HERO_X, y: HERO_Y }, rise: true, line: lanternLine(true) });
    this.tweens.killTweensOf([this.hero, this.lantern]);
    this.hero.setTexture('hero-back-off').setPosition(x, y).setAlpha(1);
    this.lantern.destroy();
    this.lantern = lanternGlow(this, HERO_X + LANTERN_DX, glow.y, 1.5, glow.alpha * 0.5).setDepth(this.hero.depth);
    this.freeBar();
    this.refreshBar();
    this.posesLocked = false;
    await this.bossSays('lantern');
    this.startPlay();
    await this.runEvents(next);
    this.afterEvents();
  }

  private freeBar(): void { this.barHeld = false; this.barHp = undefined; }

  /** Героя забрала темнота зала: погасла последняя лампа. */
  private duskFell = false;

  private defeat(): void {
    Sound.stopMusic();
    // последняя лампа погасла: короткого падения нет, король приходит за героем сам
    if (this.b.swallowed) { this.endPlay(); this.posesLocked = this.busy = true; void kingComes(this, profile.lantern.charged).then(() => fadeTo(this, 'Result', { record: this.record })); return; }
    // фонарь погасил Дор: постер, очки испарились, героя отбросило назад
    if (this.b.lampOut) { this.endPlay(); this.posesLocked = this.busy = true; void lampDies(this, spilled).then(() => fadeTo(this, 'Result', { record: this.record })); return; }
    this.fallen();
    void playFall(this, { from: { x: HERO_X, y: HERO_Y }, line: this.record ? undefined : lanternLine(false) }).then(() => {
      if (this.record) fadeTo(this, 'Result', { record: this.record });
      else fadeTo(this, game.wood ? 'Wood' : 'Walk', { saved: true });
    });
  }

  /** Удар сбил героя: дальше его играет сцена падения поверх боя. */
  private fallen(): void {
    this.endPlay();
    Sound.defeat();
    this.posesLocked = true;
    this.busy = true;
    this.time.delayedCall(60, () => { this.hero.setAlpha(0); this.lantern.setAlpha(0); });
  }

  // ---------------- скорость анимации ----------------

  /** Начало розыгрыша: скорость 1 и подсказка «Коснись — быстрее». */
  private startPlay(below = false): void {
    this.playing = true;
    // руны остались на столе (фаза пропущена) - подсказка под ними, а не поверх
    this.speedHint.y = below ? 350 : 299;
    this.setSpeed(1);
    this.tweens.killTweensOf(this.speedHint);
    this.speedHint.setText(STR.tapToSpeedUp).setVisible(true).setAlpha(0.9).setScale(1);
    this.tweens.add({ targets: this.speedHint, alpha: 0.45, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  private skip: SceneSkip | null = null;
  private sorts: Phaser.GameObjects.Container[] = [];
  /** Не счет колоды, а сцена (гибель врага, свиток победы): касание не ускоряет, пропуск в углу. */
  private startScene(depth?: number): void {
    this.endPlay();
    if (this.b.over) this.sorts.forEach((o) => o.setVisible(false)); // слова встают на их место
    this.skip = sceneSkip(this, () => { this.skip = null; this.setSpeed(SKIP_SPEED); }, { depth, delay: 500 });
  }

  private endPlay(): void {
    this.playing = false;
    this.skip?.off();
    this.skip = null;
    this.setSpeed(1);
    this.tweens.killTweensOf(this.speedHint);
    this.speedHint.setVisible(false);
  }

  /** Касание экрана во время розыгрыша — всё ×FAST_SPEED до конца этого розыгрыша. */
  private onTapSpeedUp(): void {
    if (!this.playing || this.speed !== 1) return;
    this.setSpeed(FAST_SPEED);
    this.tweens.killTweensOf(this.speedHint);
    this.speedHint.setText(STR.speedUp).setAlpha(1).setScale(1.4);
    this.tweens.add({ targets: this.speedHint, scale: 1, duration: 160, ease: 'Back.easeOut' });
  }

  /** Скорость твинов, таймеров (wait, delayedCall) и частиц сцены. Во время хит-стопа твины остаются замершими. */
  private setSpeed(s: number): void {
    this.speed = s;
    this.time.timeScale = s;
    if (!this.hitStop) this.applyTweenScale(s);
  }

  private setHitStop(on: boolean): void {
    this.hitStop = on;
    this.applyTweenScale(on ? HIT_STOP_SCALE : this.speed);
  }

  private applyTweenScale(s: number): void {
    this.tweens.timeScale = s;
    this.fx.setTimeScale(s);
  }

  // ---------------- утилиты ----------------

  private wait(ms: number): Promise<void> {
    return new Promise((res) => this.time.delayedCall(ms, () => res()));
  }

  private tweenP(cfg: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    return new Promise((res) => this.tweens.add({ ...cfg, onComplete: () => res() }));
  }
}

/** В-7 приёмки v0.9.1: «N» в описании статуса → текущее число стаков (в окне состояния — живые числа, не заглушка). */
/** Описание пассивки с готовым числом: «не больше 25 % HP (4875)»; у вставшего врага подъем уже позади. */
function traitDesc(t: { desc: string; rule?: TraitDef['rule'] }, en: EnemyState): string {
  if (t.rule?.undying && en.risen) return STR.foe.risen;
  const pct = t.rule?.capHit ?? t.rule?.undying;
  return pct ? t.desc.replace(/% HP/, `% HP (${Math.round((en.maxHp * pct) / 100)})`) : t.desc;
}

function statusDesc(id: string, n: number): string | undefined {
  const d = statusById(id)?.desc;
  return d && n > 0 ? d.replace(/(^|[^A-Za-zА-Яа-я])N(?![A-Za-zА-Яа-я])/g, `$1${n}`) : d;
}

type GuardId = keyof typeof STR.asgal.def;
/** Какие реакции его Защиты еще держатся. */
const guardOf = (en: EnemyState): GuardId[] => (en.isDead ? [] : ([['steam', en.guard.veil], ['magma', en.guard.sear], ['storm', en.guard.damp], ['sandwall', en.guard.keep]] as [GuardId, number][]).filter(([, n]) => n > 0).map(([id]) => id));
