import { PHASES, RULES } from './data';
import type { ElementId, Phase, SpellAction, SpellCond, SpellDef, SpellHook, SpellRule } from './types';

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
  /** Усиления эффектов реакций, слева направо. Шанс Тумана (dodge) они не меняют — решение владельца. */
  pairMods: PairMod[];
}

export function buildRules(spells: readonly SpellDef[]): BattleRules {
  const r: BattleRules = {
    statusBonus: {}, burnTurns: 0, burnForever: false, thornsBurn: false, cursedPowerRatio: 0, handSizeDelta: 0,
    thirdPair: null, maxRunesDelta: 0, affinityAll: false, energyCarry: false, pairMods: [],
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

/** Контекст условий. enemy — статусы врага (снимок или текущие — решает вызывающий). */
export interface CondCtx {
  /** id реакций фазы: главная, затем вторая пара от Призмы. */
  reactions?: readonly string[];
  runes?: number;
  enemy?: Record<string, number>;
  sameReaction?: boolean;
  /** Сколько раз каждая реакция сыграна за бой, включая эту фазу. */
  plays?: ReadonlyMap<string, number>;
  status?: string;
  blocked?: number;
  win?: boolean;
  heroHpRatio?: number;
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
  if (c.status !== undefined && ctx.status !== c.status) return false;
  if (c.blocked && (ctx.blocked ?? 0) < c.blocked.min) return false;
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
  /** Пар стихий, сработавших в фазе. */
  pairs?: number;
  /** Пар стихий за бой, включая эту фазу. */
  battlePairs?: number;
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
  if (per === 'pairs') return ctx.pairs ?? 0;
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
