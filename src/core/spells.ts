import { ASGAL, PHASES, RULES } from './data';
import type { ElementId, Phase, SpellAction, SpellCond, SpellDef, SpellHook, SpellRule, Word } from './types';

/**
 * Движок правил заклинаний v2 (docs/systems/spells-v2.md): общие для боя, превью и симулятора части —
 * пассивные правила (BattleRules), обход правил крючка слева направо, условия `if`, счётчики `per`.
 * Исполнение действий с побочными эффектами — в core/battle.ts, подсчётные (`onScore`, `onReaction`) — в core/scoring.ts.
 */

/** Источник усиления пары — для попапа над иконкой заклинания. */
export interface ModSrc { slot: number; spell: SpellDef }

/** Правило заклинания для эффекта реакции: pairMult — умножает число, pairMin — поднимает его до value. */
export interface PairMod { id: string; phase?: Phase; kind: 'mult' | 'min'; value: number; src: ModSrc }

/** Пассивные правила, собранные из заклинаний (раздел 4.4). */
export interface BattleRules {
  /** statusBonus: каждое наложение статуса героем — amount += value. */
  statusBonus: Record<string, number>;
  /** burnTurns: каждое Горение держится на N ходов дольше. */
  burnTurns: number;
  /** burnForever: Горение не гаснет (Факел безумца). */
  burnForever: boolean;
  /** thornsBurn весь бой (Пепельная кольчуга). */
  thornsBurn: boolean;
  /** Вклад проклятой руны = floor(Сила × value); 0 — как обычно (Сила 0). */
  cursedPowerRatio: number;
  /** Сумма handSize.delta. */
  handSizeDelta: number;
  /** thirdPair: третья стихия даёт реакцию со второй (Призма). */
  thirdPair: ModSrc | null;
  /** Сумма maxRunes.delta (Шестипалая перчатка). */
  maxRunesDelta: number;
  /** affinityAll: все руны с полной Силой в обеих фазах (Плащ странника). */
  affinityAll: boolean;
  /** energyCarry atk → def: остаток энергии Атаки уходит в Защиту (Мельничный жёрнов). */
  energyCarry: boolean;
  /** burnGrow: Горение каждый ход ×N (Факел безумца). */
  burnGrow: number;
  /** overheal: Щита за каждый HP лечения сверх полного (Полная чаша). */
  overheal: { ratio: number; src: ModSrc } | null;
  /** healStrike: урона врагу за каждый вылеченный HP (Живая вода). */
  healStrike: { ratio: number; src: ModSrc } | null;
  /** healBonus: прибавка к каждому лечению (Роса на листе). */
  healBonus: { value: number; src: ModSrc } | null;
  /** echoReaction: эффект реакции прошлой фазы — ещё раз, вместе с новой (Око бури). */
  echo: ModSrc | null;
  /** resistFlip: руны, которым враг сопротивляется, считаются дважды вместо половины (Отмычка). */
  resistFlip: ModSrc | null;
  /** pierce: Щит врага не мешает Атаке (Бурав). */
  pierce: ModSrc | null;
  /** directBoost: Горение, Шипы и отраженные удары сильнее во столько раз (Белый жар). */
  direct: { mult: number; src: ModSrc } | null;
  /** rageLater: Ярость врага приходит на N ходов позже. */
  rageLater: number;
  /** overMax: лечение поднимает HP выше полного, до +N. */
  overMax: number;
  /** seed: столько неистраченной энергии Защиты переходит в Атаку. */
  seed: number;
  /** waterAtk: руны Воды дают в Атаке Силу ×N. */
  waterAtk: number;
  /** healTimes: любое лечение в бою ×N. */
  healTimes: number;
  /** hold: состояния на враге не проходят. */
  hold: boolean;
  /** laterPain: урон сквозь Щит приходит на ход позже. */
  laterPain: ModSrc | null;
  /** sideStep: в Защите реакция с Водой дает еще и Туман. */
  sideStep: ModSrc | null;
  /** Усиления эффектов реакций, слева направо. Шанс Тумана (dodge) они не меняют — решение владельца. */
  pairMods: PairMod[];
}

export function buildRules(spells: readonly SpellDef[]): BattleRules {
  const r: BattleRules = {
    statusBonus: {}, burnTurns: 0, burnForever: false, thornsBurn: false, cursedPowerRatio: 0, handSizeDelta: 0,
    thirdPair: null, maxRunesDelta: 0, affinityAll: false, energyCarry: false, burnGrow: 1, overheal: null, healStrike: null, healBonus: null, echo: null, resistFlip: null, pierce: null, direct: null, pairMods: [],
    rageLater: 0, overMax: 0, seed: 0, waterAtk: 0, healTimes: 1, hold: false, laterPain: null, sideStep: null,
  };
  for (const ref of rulesFor(spells, 'passive')) {
    const src: ModSrc = { slot: ref.slot, spell: ref.spell };
    for (const a of ref.rule.do) {
      switch (a.type) {
        case 'pairMult':
        case 'pairMin':
          if (a.id) r.pairMods.push({ id: a.id, phase: a.phase, kind: a.type === 'pairMult' ? 'mult' : 'min', value: a.value ?? 1, src });
          break;
        case 'thirdPair':
          r.thirdPair ??= src;
          break;
        case 'statusBonus':
          if (a.status) r.statusBonus[a.status] = (r.statusBonus[a.status] ?? 0) + (a.amount ?? a.value ?? 0);
          break;
        case 'burnTurns':
          r.burnTurns += a.value ?? 0;
          break;
        case 'burnForever':
          r.burnForever = true;
          break;
        case 'burnGrow':
          r.burnGrow = Math.max(r.burnGrow, a.value ?? 1);
          break;
        case 'overheal':
          r.overheal = { ratio: a.ratio ?? 0, src };
          break;
        case 'healStrike':
          r.healStrike = { ratio: a.ratio ?? 0, src };
          break;
        case 'healBonus':
          r.healBonus = { value: a.value ?? 0, src };
          break;
        case 'echoReaction':
          r.echo = src;
          break;
        case 'resistFlip':
          r.resistFlip ??= src;
          break;
        case 'pierce':
          r.pierce ??= src;
          break;
        case 'directBoost':
          r.direct = { mult: a.value ?? 1, src };
          break;
        case 'rageLater': r.rageLater += a.value ?? 0; break;
        case 'overMax': r.overMax += a.value ?? 0; break;
        case 'seed': r.seed = Math.max(r.seed, a.value ?? 0); break;
        case 'waterAtk': r.waterAtk = Math.max(r.waterAtk, a.value ?? 1); break;
        case 'healTimes': r.healTimes *= a.value ?? 1; break;
        case 'statusHold': r.hold = true; break;
        case 'laterPain': r.laterPain ??= src; break;
        case 'sideStep': r.sideStep ??= src; break;
        case 'thornsBurn':
          r.thornsBurn = true;
          break;
        case 'cursedPowerRatio':
          r.cursedPowerRatio = Math.max(r.cursedPowerRatio, a.value ?? 0);
          break;
        case 'handSize':
          r.handSizeDelta += a.delta ?? 0;
          break;
        case 'maxRunes':
          r.maxRunesDelta += a.delta ?? 0;
          break;
        case 'affinityAll':
          r.affinityAll = true;
          break;
        case 'energyCarry':
          if ((a.from ?? 'atk') === 'atk' && (a.to ?? 'def') === 'def') r.energyCarry = true;
          break;
      }
    }
  }
  return r;
}

/** Слово нарушено: от вещи остается только вред, снять ее нельзя. */
export const spoil = (s: SpellDef): SpellDef => ({ ...s, effect: s.broken ?? [], penalty: [], full: s.brokenText ?? s.full, spoiled: true });

/** Вещь за слово: сама та же, но нарушенное обещание ее портит. */
export const vowed = (s: SpellDef, v: Word): SpellDef => { const w = ASGAL.words[v]; return { ...s, vow: v, word: true, full: `${s.full ?? ''}. ${w.text}`, broken: w.effect, brokenText: w.broken }; };

/** Артефакты, что растут от дел на дороге (growOn): отдых у костра, закалка. */
export function growArts(spells: readonly SpellDef[], memory: Record<string, number>, on: 'rest' | 'temper'): void {
  for (const r of rulesFor(spells, 'passive')) for (const a of r.rule.do) if (a.type === 'growOn' && a.from === on) memory[r.spell.id] = (memory[r.spell.id] ?? 0) + (a.count ?? 1);
}

/** Сумма пассивных чисел вида type - для правил тропы: лавка, костер, кузница, встречи (GameState). */
export function roadSum(spells: readonly SpellDef[], type: string): number {
  return rulesFor(spells, 'passive').reduce((n, r) => n + r.rule.do.reduce((m, a) => m + (a.type === type ? a.value ?? 1 : 0), 0), 0);
}

/** Размер руки с учётом правил handSize (не меньше 3). */
export function handSizeOf(spells: readonly SpellDef[]): number {
  return Math.max(3, PHASES.handSize + buildRules(spells).handSizeDelta);
}

/** Предел рун в фазе с правилами maxRunes (не меньше minRunes). */
export function maxRunesOf(rules: BattleRules): number {
  return Math.max(PHASES.minRunes, PHASES.maxRunes + rules.maxRunesDelta);
}

/** Стихийный контекст фазы (условия elem / elemMin / first / last, per: "elem.<id>"). */
export interface ElemCtx {
  elems: Record<string, number>;
  firstElem?: ElementId;
  lastElem?: ElementId;
}

export function elemCtx(els: readonly ElementId[]): ElemCtx {
  const elems: Record<string, number> = { fire: 0, air: 0, earth: 0, water: 0 };
  for (const el of els) elems[el]++;
  return { elems, firstElem: els[0], lastElem: els[els.length - 1] };
}

/** Правило конкретного заклинания в ряду. key — для лимитов и защиты от рекурсии. */
export interface RuleRef {
  spell: SpellDef;
  slot: number;
  rule: SpellRule;
  key: string;
  penalty: boolean;
}

const phaseOk = (rule: SpellRule, phase?: Phase): boolean =>
  phase === undefined || rule.phase === undefined || rule.phase === 'both' || rule.phase === phase;

/** Правила крючка hook в порядке срабатывания: слоты слева направо, внутри заклинания — effect, затем penalty. */
export function rulesFor(spells: readonly SpellDef[], hook: SpellHook, phase?: Phase): RuleRef[] {
  const out: RuleRef[] = [];
  spells.forEach((spell, slot) => {
    const lists: [SpellRule[] | undefined, boolean][] = [[spell.effect, false], [spell.penalty, true]];
    for (const [list, penalty] of lists) {
      if (!Array.isArray(list)) continue;
      list.forEach((rule, ri) => {
        if (rule.trigger !== hook || !phaseOk(rule, phase)) return;
        out.push({ spell, slot, rule, key: `${spell.id}:${penalty ? 'p' : 'e'}:${ri}`, penalty });
      });
    }
  });
  return out;
}

/** Что было в бою до этой фазы: счет рун, лечение, порядок стихий (артефакты Асгала). */
export interface Past {
  healNow: boolean; healPrev: boolean;
  /** Рун в прошлой фазе (0 - пропущена) и сколько фаз подряд их число не менялось. */
  runes: number; row: number;
  /** Стихия последней руны прошлой фазы; стихии прошлой Атаки по порядку. */
  last: string | null; atk: readonly string[];
  /** Прошлый ход без реакций. */
  quiet: boolean;
  /** Сила последней руны прошлой фазы; вылечено после прошлой Атаки. */
  carry: number; since: number;
  /** Рун за этот ход и за прошлый; прошлая Защита попала в счет. */
  turnRunes: number; turnPrev: number; danced: boolean;
}
export const newPast = (): Past => ({ healNow: false, healPrev: false, runes: 0, row: 0, last: null, atk: [], quiet: false, carry: 0, since: 0, turnRunes: 0, turnPrev: 0, danced: false });
/** Сколько фаз подряд число рун повторилось, считая эту. */
export const rowOf = (p: Past, runes: number): number => (runes > 0 && runes === p.runes ? p.row + 1 : 0);
/** Хоровод: эта Защита сравнивает рун за ход с прошлым ходом, следующая Атака помнит ответ. */
export const roundOf = (p: Past, runes: number, phase?: Phase): boolean => (phase === 'atk' ? p.danced : runes > 0 && p.turnPrev > 0 && p.turnRunes + runes === p.turnPrev);

/** Контекст условий. enemy — статусы врага (снимок или текущие — решает вызывающий). */
export interface CondCtx {
  past?: Past;
  phase?: Phase;
  /** Стихии рун фазы по порядку. */
  row0?: readonly string[];
  through?: boolean;
  /** id реакций фазы: главная, затем вторая пара от Призмы. */
  reactions?: readonly string[];
  runes?: number;
  enemy?: Record<string, number>;
  sameReaction?: boolean;
  /** Главная реакция прошлой фазы (null — не было). */
  prevReaction?: string | null;
  prevElems?: readonly string[];
  streak?: number;
  cursedPlayed?: number;
  cursedHand?: number;
  hurt?: boolean;
  heroFull?: boolean;
  foeCalm?: boolean;
  foeStrong?: boolean;
  /** Силы рун фазы слева направо. */
  powers?: readonly number[];
  energyLeft?: number;
  turn?: number;
  foeShield?: boolean;
  gold?: number;
  enemyHpRatio?: number;
  /** Номер Атаки боя, считая эту. */
  attackNo?: number;
  /** Атака сильнее прошлой. */
  stronger?: boolean;
  action?: string;
  /** Сколько раз каждая реакция сыграна за бой, включая эту фазу. */
  plays?: ReadonlyMap<string, number>;
  status?: string;
  blocked?: number;
  win?: boolean;
  heroHpRatio?: number;
  /** Артефакты в ряду и место этого: условия о соседях. */
  row?: readonly SpellDef[];
  slot?: number;
  /** Стихийный контекст фазы (elem / elemMin / first / last). */
  elems?: Record<string, number>;
  firstElem?: string;
  lastElem?: string;
}

export function condOk(c: SpellCond | undefined, ctx: CondCtx): boolean {
  if (!c) return true;
  if (c.elem !== undefined) {
    const need = Array.isArray(c.elem) ? c.elem : [c.elem];
    const min = c.elemMin ?? 1;
    if (need.some((el) => (ctx.elems?.[el] ?? 0) < min)) return false;
  }
  if (c.first !== undefined && ctx.firstElem !== c.first) return false;
  if (c.last !== undefined && ctx.lastElem !== c.last) return false;
  if (c.reaction && !(ctx.reactions ?? []).some((id) => c.reaction!.includes(id))) return false;
  if (c.everyPlay) {
    const n = ctx.plays?.get(c.everyPlay.id) ?? 0;
    if (n === 0 || n % c.everyPlay.n !== 0) return false;
  }
  if (c.runes) {
    const n = ctx.runes ?? 0;
    if (c.runes.min !== undefined && n < c.runes.min) return false;
    if (c.runes.max !== undefined && n > c.runes.max) return false;
  }
  const en = ctx.enemy ?? {};
  if (c.enemyAny && !c.enemyAny.some((s) => (en[s] ?? 0) > 0)) return false;
  if (c.enemyLacks && c.enemyLacks.some((s) => (en[s] ?? 0) > 0)) return false;
  if (c.sameReaction !== undefined && !!ctx.sameReaction !== c.sameReaction) return false;
  if (c.otherReaction) {
    const id = ctx.reactions?.[0];
    if (!id || id === 'lone' || id === ctx.prevReaction) return false;
  }
  if (c.prev && !(ctx.prevReaction && c.prev.includes(ctx.prevReaction))) return false;
  if (c.prevElem !== undefined && !ctx.prevElems?.includes(c.prevElem)) return false;
  if (c.streak !== undefined && !(ctx.streak && ctx.streak % c.streak === 0)) return false;
  if (c.cursedMin !== undefined && (ctx.cursedPlayed ?? 0) < c.cursedMin) return false;
  if (c.cursedHand !== undefined && (ctx.cursedHand ?? 0) < c.cursedHand) return false;
  if (c.hurt !== undefined && !!ctx.hurt !== c.hurt) return false;
  if (c.heroFull !== undefined && !!ctx.heroFull !== c.heroFull) return false;
  if (c.foeCalm !== undefined && !!ctx.foeCalm !== c.foeCalm) return false;
  if (c.foeShield !== undefined && !!ctx.foeShield !== c.foeShield) return false;
  if (c.foeStrong !== undefined && !!ctx.foeStrong !== c.foeStrong) return false;
  if (c.elemUnique) {
    const n = Object.values(ctx.elems ?? {});
    if (n.some((x) => x > 1) || n.filter((x) => x === 1).length < 2) return false;
  }
  if (c.rising !== undefined) {
    const p = ctx.powers ?? [];
    if (p.length < c.rising || p.some((v, i) => i > 0 && v <= p[i - 1])) return false;
  }
  if (c.energyAll && (ctx.energyLeft ?? 1) > 0) return false;
  const p = ctx.past, n0 = ctx.runes ?? 0;
  if (c.healedNow && !p?.healNow) return false;
  if (c.healedPrev && !p?.healPrev) return false;
  if (c.sameCount && !(p && rowOf(p, n0) > 0)) return false;
  if (c.countStep !== undefined && !(p && p.runes > 0 && n0 === p.runes + c.countStep)) return false;
  if (c.prevRunes !== undefined && p?.runes !== c.prevRunes) return false;
  if (c.follows && !(p?.last && ctx.firstElem === p.last)) return false;
  if (c.quiet && !p?.quiet) return false;
  if (c.chant && !(p && p.atk.length > 0 && ctx.row0?.join() === p.atk.join())) return false;
  if (c.round && !(p && roundOf(p, n0, ctx.phase))) return false;
  if (c.through && !ctx.through) return false;
  if (c.turn) {
    const t = ctx.turn ?? 1;
    if (c.turn.min !== undefined && t < c.turn.min) return false;
    if (c.turn.max !== undefined && t > c.turn.max) return false;
    if (c.turn.every !== undefined && t % c.turn.every !== 0) return false;
    if (c.turn.odd !== undefined && (t % 2 === 1) !== c.turn.odd) return false;
  }
  if (c.elemLacks !== undefined && (ctx.elems?.[c.elemLacks] ?? 0) > 0) return false;
  if (c.goldMin !== undefined && (ctx.gold ?? 0) < c.goldMin) return false;
  if (c.goldBelow !== undefined && (ctx.gold ?? 0) >= c.goldBelow) return false;
  if (c.everyAttack !== undefined && !(ctx.attackNo && ctx.attackNo % c.everyAttack === 0)) return false;
  if (c.stronger !== undefined && !!ctx.stronger !== c.stronger) return false;
  if (c.enemyHpBelow !== undefined && (ctx.enemyHpRatio ?? 1) >= c.enemyHpBelow) return false;
  if (c.action !== undefined && ctx.action !== c.action) return false;
  if (c.status !== undefined && ctx.status !== c.status) return false;
  if (c.blocked && (ctx.blocked ?? 0) < c.blocked.min) return false;
  if (c.flanked || c.alike || c.balanced) {
    const row = ctx.row ?? [], at = ctx.slot ?? 0, left = row[at - 1], right = row[at + 1];
    if (!left || !right) return false;
    if (c.alike && left.rarity !== right.rarity) return false;
    if (c.balanced && at !== row.length - 1 - at) return false;
  }
  if (c.win !== undefined && ctx.win !== c.win) return false;
  if (c.heroHpBelow !== undefined && (ctx.heroHpRatio ?? 1) >= c.heroHpBelow) return false;
  return true;
}

/** Счётчики per (раздел 4.2). */
export interface PerCtx {
  runesPlayed?: number;
  energyLeft?: number;
  spellsRight?: number;
  enemy?: Record<string, number>;
  cursedInHand?: number;
  stored?: number;
  /** Счётчики рун стихий фазы (per: "elem.<id>"). */
  elems?: Record<string, number>;
  /** Число заклинаний в ряду (per: "emptySlots" = maxSpellSlots − spells). */
  spellCount?: number;
  /** Стек этого заклинания за бой (per: "stacks"). */
  stacks?: number;
  /** Рун осталось в руке после фазы. */
  handLeft?: number;
  /** Сколько раз реакция сыграна за бой до этой фазы (per: "plays.<id>"). */
  plays?: ReadonlyMap<string, number>;
  /** Разных реакций за бой, включая эту фазу. */
  seen?: number;
  /** Ход боя (с 1). */
  turn?: number;
  /** Сколько HP не хватает до полного. */
  missingHp?: number;
  /** Вылечено HP за бой. */
  healed?: number;
  /** Атак за бой (для «каждой n-й»). */
  attacks?: number;
  /** Копится весь забег (addMemory). */
  memory?: number;
  /** Пар стихий, сработавших в фазе. */
  pairs?: number;
  /** Пар стихий за бой, включая эту фазу. */
  battlePairs?: number;
  /** Диковинок в запасе. */
  curios?: number;
  /** Рун фазы, закаленных у костра. */
  tempered?: number;
  /** Артефактов рядом (0-2) и сумма их цен. */
  neighbors?: number;
  neighborPrice?: number;
  /** Асгал: повторов числа рун подряд, Сила последней руны прошлой фазы, вылечено после прошлой Атаки. */
  sameRow?: number;
  carry?: number;
  since?: number;
}

/** Сырой счётчик per (без div/value/max). */
export function perCount(per: string, ctx: PerCtx): number {
  if (per === 'runesPlayed') return ctx.runesPlayed ?? 0;
  if (per === 'energyLeft') return ctx.energyLeft ?? 0;
  if (per === 'spellsRight') return ctx.spellsRight ?? 0;
  if (per === 'cursedInHand') return ctx.cursedInHand ?? 0;
  if (per === 'stored') return ctx.stored ?? 0;
  if (per === 'stacks') return ctx.stacks ?? 0;
  if (per === 'emptySlots') return Math.max(0, RULES.maxSpellSlots - (ctx.spellCount ?? 0));
  if (per.startsWith('enemy.')) return ctx.enemy?.[per.slice(6)] ?? 0;
  if (per.startsWith('elem.')) return ctx.elems?.[per.slice(5)] ?? 0;
  if (per === 'handLeft') return ctx.handLeft ?? 0;
  if (per === 'turn') return ctx.turn ?? 0;
  if (per === 'seen') return ctx.seen ?? 0;
  if (per === 'missingHp') return ctx.missingHp ?? 0;
  if (per === 'healed') return ctx.healed ?? 0;
  if (per === 'memory') return ctx.memory ?? 0;
  if (per.startsWith('plays.')) return ctx.plays?.get(per.slice(6)) ?? 0;
  if (per === 'sameRow') return ctx.sameRow ?? 0;
  if (per === 'carry') return ctx.carry ?? 0;
  if (per === 'since') return ctx.since ?? 0;
  if (per === 'pairs') return ctx.pairs ?? 0;
  if (per === 'neighbors') return ctx.neighbors ?? 0;
  if (per === 'neighborPrice') return ctx.neighborPrice ?? 0;
  if (per === 'tempered') return ctx.tempered ?? 0;
  if (per === 'curios') return ctx.curios ?? 0;
  if (per === 'battlePairs') return ctx.battlePairs ?? 0;
  return 0;
}

/** Множитель mulMult: k = min(max, value + step × count(per)); без per — value. */
export function mulFactor(a: SpellAction, ctx: PerCtx): number {
  const base = a.value ?? 1;
  if (!a.per) return base;
  const k = base + (a.step ?? 0) * perCount(a.per, ctx);
  return a.max !== undefined ? Math.min(a.max, k) : k;
}

/** Подпись срабатывания: поле popup, «N» → фактический множитель (×N → ×2.5). */
export function spellPopup(spell: SpellDef, n?: number): string {
  const p = spell.popup ?? '';
  if (n === undefined || !p.includes('N')) return p;
  return p.replace('N', String(Math.round(n * 100) / 100));
}

/** Итог = floor(count / div) × value, затем min(max). Без per — просто value (или amount). */
export function perValue(a: SpellAction, ctx: PerCtx): number {
  const base = a.value ?? a.amount ?? 0;
  if (!a.per) return base;
  const count = perCount(a.per, ctx);
  let v = Math.floor(count / (a.div ?? 1)) * base;
  if (a.max !== undefined) v = Math.min(a.max, v);
  return v;
}

/** Счётчики, которые копятся: их показываем числом на иконке. */
const GROWING = ['stacks', 'battlePairs', 'seen', 'memory', 'stored', 'turn', 'missingHp', 'healed', 'sameRow', 'since'];

/** Накопленное джокером для подписи на иконке: «+6», «×1.6»; пусто — копить нечего или ещё ничего нет. */
export function counterText(spell: SpellDef, ctx: PerCtx): string {
  // «каждая третья Атака»: сколько уже набралось
  const every = spell.effect.find((r) => r.if?.everyAttack)?.if?.everyAttack;
  if (every) return `${(ctx.attacks ?? 0) % every}/${every}`;
  for (const rule of spell.effect) for (const a of rule.do) {
    if (rule.trigger !== 'onScore' || !a.per || !(GROWING.includes(a.per) || a.per.startsWith('plays.'))) continue;
    if (a.type === 'mulMult') {
      const k = Math.round(mulFactor(a, ctx) * 100) / 100;
      return k !== 1 ? `×${k}` : '';
    }
    const v = perValue(a, ctx);
    return v > 0 ? `+${v}` : '';
  }
  return '';
}

/** Золото за бой от правил onBattleEnd (Кошель пилигрима, Долговая расписка). */
export function battleEndGold(spells: readonly SpellDef[], win: boolean, turns: number): number {
  let gold = 0;
  for (const ref of rulesFor(spells, 'onBattleEnd')) {
    if (!condOk(ref.rule.if, { win })) continue;
    for (const a of ref.rule.do) {
      if (a.type !== 'gold') continue;
      let g = (a.value ?? 0) - (a.minusPer === 'turns' ? turns : 0);
      if (a.min !== undefined) g = Math.max(a.min, g);
      gold += g;
    }
  }
  return gold;
}
