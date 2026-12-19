import { PHASES, RULES } from './data';
import type { ElementId, Phase, SpellAction, SpellCond, SpellDef, SpellHook, SpellRule } from './types';

/**
 * Движок правил заклинаний v2 (docs/systems/spells-v2.md): общие для боя, превью и симулятора части —
 * пассивные правила (BattleRules), обход правил крючка слева направо, условия `if`, счётчики `per`.
 * Исполнение действий с побочными эффектами — в core/battle.ts, подсчётные (`onScore`, `onReaction`) — в core/scoring.ts.
 */

/** Пассивные правила, собранные из заклинаний (раздел 4.4). */
export interface BattleRules {
  /** statusBonus: каждое наложение статуса героем — amount += value. */
  statusBonus: Record<string, number>;
  /** statusParam stun.immuneTurns — берётся меньшее (null — как в statuses.json). */
  stunImmuneTurns: number | null;
  /** statusParam burn.decayFactor — берётся большее. */
  burnDecayFactor: number | null;
  /** propParam: prop → param → value. */
  propParam: Record<string, Record<string, number>>;
  /** thornsBurn весь бой (Пепельная кольчуга). */
  thornsBurn: boolean;
  /** Вклад проклятой руны = floor(Сила × value); 0 — как обычно (Сила 0). */
  cursedPowerRatio: number;
  /** Сумма handSize.delta. */
  handSizeDelta: number;
  /** elementAlias: основная стихия → дополнительные (Двуликий камень). */
  elementAlias: Partial<Record<ElementId, ElementId[]>>;
  /** reactionStep: ступени реакции вверх (Призма). */
  reactionStep: number;
  /** Сумма maxRunes.delta (Шестипалая перчатка). */
  maxRunesDelta: number;
  /** affinityAll: все руны с полной Силой в обеих фазах (Плащ странника). */
  affinityAll: boolean;
  /** energyCarry atk → def: остаток энергии Атаки уходит в Защиту (Мельничный жёрнов). */
  energyCarry: boolean;
}

export function buildRules(spells: readonly SpellDef[]): BattleRules {
  const r: BattleRules = {
    statusBonus: {}, stunImmuneTurns: null, burnDecayFactor: null, propParam: {},
    thornsBurn: false, cursedPowerRatio: 0, handSizeDelta: 0,
    elementAlias: {}, reactionStep: 0, maxRunesDelta: 0, affinityAll: false, energyCarry: false,
  };
  for (const ref of rulesFor(spells, 'passive')) {
    for (const a of ref.rule.do) {
      switch (a.type) {
        case 'statusBonus':
          if (a.status) r.statusBonus[a.status] = (r.statusBonus[a.status] ?? 0) + (a.amount ?? a.value ?? 0);
          break;
        case 'statusParam':
          if (a.status === 'stun' && a.param === 'immuneTurns') r.stunImmuneTurns = Math.min(r.stunImmuneTurns ?? Infinity, a.value ?? 0);
          if (a.status === 'burn' && a.param === 'decayFactor') r.burnDecayFactor = Math.max(r.burnDecayFactor ?? 0, a.value ?? 0);
          break;
        case 'propParam':
          if (a.prop && a.param) (r.propParam[a.prop] ??= {})[a.param] = a.value ?? 0;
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
        case 'elementAlias':
          if (a.from && a.also) {
            const list = (r.elementAlias[a.from as ElementId] ??= []);
            if (!list.includes(a.also as ElementId)) list.push(a.also as ElementId);
          }
          break;
        case 'reactionStep':
          r.reactionStep += a.value ?? 0;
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

/** Стихии руны с учётом elementAlias: основная + дополнительные. */
export function elementsOf(el: ElementId, rules: BattleRules): ElementId[] {
  const also = rules.elementAlias[el];
  return also ? [el, ...also.filter((x) => x !== el)] : [el];
}

/** Стихийный контекст фазы (jokers-v0.7.md, разд. 1): счётчики с Двойником (2) и elementAlias, крайние руны. */
export interface ElemCtx {
  elems: Record<string, number>;
  firstElems: string[];
  lastElems: string[];
}

export function elemCtx(runes: readonly { element: ElementId; twin: boolean }[], rules: BattleRules): ElemCtx {
  const elems: Record<string, number> = { fire: 0, air: 0, earth: 0, water: 0 };
  for (const r of runes) for (const el of elementsOf(r.element, rules)) elems[el] += r.twin ? 2 : 1;
  const first = runes[0];
  const last = runes[runes.length - 1];
  return {
    elems,
    firstElems: first ? elementsOf(first.element, rules) : [],
    lastElems: last ? elementsOf(last.element, rules) : [],
  };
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
  reaction?: string | null;
  runes?: number;
  enemy?: Record<string, number>;
  echoPlay?: boolean;
  status?: string;
  blocked?: number;
  win?: boolean;
  heroHpRatio?: number;
  /** Стихийный контекст фазы (elem / elemMin / first / last). */
  elems?: Record<string, number>;
  firstElems?: string[];
  lastElems?: string[];
}

export function condOk(c: SpellCond | undefined, ctx: CondCtx): boolean {
  if (!c) return true;
  if (c.elem !== undefined) {
    const need = Array.isArray(c.elem) ? c.elem : [c.elem];
    const min = c.elemMin ?? 1;
    if (need.some((el) => (ctx.elems?.[el] ?? 0) < min)) return false;
  }
  if (c.first !== undefined && !(ctx.firstElems ?? []).includes(c.first)) return false;
  if (c.last !== undefined && !(ctx.lastElems ?? []).includes(c.last)) return false;
  if (c.reaction && (!ctx.reaction || !c.reaction.includes(ctx.reaction))) return false;
  if (c.runes) {
    const n = ctx.runes ?? 0;
    if (c.runes.min !== undefined && n < c.runes.min) return false;
    if (c.runes.max !== undefined && n > c.runes.max) return false;
  }
  const en = ctx.enemy ?? {};
  if (c.enemyAny && !c.enemyAny.some((s) => (en[s] ?? 0) > 0)) return false;
  if (c.enemyLacks && c.enemyLacks.some((s) => (en[s] ?? 0) > 0)) return false;
  if (c.echoPlay !== undefined && !!ctx.echoPlay !== c.echoPlay) return false;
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
