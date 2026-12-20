# Метки и взрывы v0.8 — спецификация для @coder (C-A1 / C-A2)

Дизайн и числа: `docs/design/cards-v2-spec.md`, раздел 14. Данные: `src/data/marks.json`, `enemies.json → resist / resists`,
`statuses.json → traits` (slimy, feral, fading). Новых статусов и реакций нет.

## 1. Типы (`src/core/types.ts`)
```ts
type Element = 'fire' | 'air' | 'earth' | 'water';
interface MarkDef { id: 'heat'|'draft'|'dust'|'damp'; element: Element; name: string; icon: string; desc: string }
type ExplosionEffect =
  | { type: 'phasePower'; perMark: number }
  | { type: 'status'; status: 'burn' | 'vuln'; perMark: number; round?: 'ceil' | 'floor' }
  | { type: 'stunScaled'; perMark: number; minMult: number }
  | { type: 'frozenShield'; perMark: number }
  | { type: 'heal'; perMark: number };
interface ExplosionDef { id: 'steam'|'magma'|'flare'|'storm'|'sandwall'|'spring'; pair: [Element, Element]; name: string; icon: string; effect: ExplosionEffect; desc: string }
interface EnemyMarks { element: Element | null; count: number }   // в состоянии боя врага, count 0..limit
interface TraitDef { /* + */ marksOnHeal?: number; markLimit?: number; markDecay?: number }
interface EnemyDef { /* + */ resists: Element[] }
```
Поиск взрыва: пара неупорядоченная (`pair` содержит обе стихии). Округление по умолчанию — вниз (`floor`).

## 2. Шаг руны (`scoring.ts`, внутри цикла рун слева направо, после `P += contrib`)
```
if cursed: пропустить метки
el = элемент руны (Исток — выбранный)
mods = собрать модификаторы джокеров (раздел 5)
if marks.count > 0 && marks.element != el:              // взрыв
    N = marks.count
    applyExplosion(def(marks.element, el), N × mods.explosionMult[id|any])
    шаг анимации {kind:'explosion', id, marks:N}
    emit onExplosion(id, N, phase)
    if !mods.keepMarks: marks = {null, 0}
    // руна-взрыватель метку НЕ ставит
else if el == resist текущего хода: ничего (резист: blocksMarks)
else if marks.count >= limit && mods.selfExplode: взрыв эффектом mods.selfExplode.explosion (как выше)
else:
    add = (Двойник ? 2 : 1) × mods.marksPerRune
    before = marks.count; marks = {el, min(limit, before + add)}
    if marks.count > before: шаг {kind:'mark', element, count}; emit onMark(el, marks.count − before, marks.count)
limit = (trait.markLimit ?? marks.json.limit) + mods.markLimit
```
- Резист в Силе: `contrib = floor(contrib × resist.powerMult)` для рун стихии резиста, после родства (до Сплочения/печатей не важно — применить сразу после `floor(base × ratio)`).
- **Вес взрыва (накопление, v0.8.1):** во всех эффектах ниже вместо N стоит `W = boomWeight(N) = marks.json → weight[N]`
  (нет таблицы или N за её краем — N). Сейчас `weight = [0, 0.5, 1.5, 4, 6, 8]`: одна метка — полвзрыва, 3 метки — 4, 5 — 8.
  Цель — копить 3+ метки выгоднее, чем взрывать каждую по одной. `raw = perMark × W × explosionMult`; в шаге/`booms` хранится N (не W).
  Функция `boomWeight` — `src/core/data.ts`, вызов — `scoring.ts → explode` (одна функция для превью и факта).
- `applyExplosion`: `phasePower` → `P += perMark × N` (до `X = round(P × M)`); `status` → `enemy.applyStatus(status, round(perMark × N))`
  с обычными иммунитетом/maxStack; `stunScaled` → `applyStatus('stun', 1, {mult: max(minMult, 1 − perMark × N)})` (Стойкость блокирует как обычно,
  `stun` хранит свой `mult` вместо статусного 0.5); `frozenShield` → `hero.frozenShield += perMark × N`; `heal` → `hero.hp = min(max, hp + perMark × N)`.
- Немота на метки не влияет. Эхо не влияет. Исток: перебор стихий как сейчас, итог фазы уже включает Пар; эффекты, не дающие Силу, в выбор не входят.

## 3. Превью = факт
Подсчёт фазы — чистая функция `(slots, state) → {result, steps, marksAfter, effects[]}`. Превью Атаки берёт `marks` врага;
превью Защиты берёт `marksAfter` Атаки этого хода (если Атака уже подтверждена — фактические). Факт вызывает ту же функцию и
применяет `effects[]` (статусы, Застывший щит, лечение) в порядке шагов. Превью показывает значок взрыва с N и итог (например «Пар +40»).

## 4. Враг (`enemyAI.ts`)
- `resistAt(turn) = resists[floor((turn − 1) / resist.every) % resists.length]`; меняется только в `endTurn()` (новый ход → новый резист).
  UI: значок стихии рядом с намерением + строка `strings.marks.resistNext`.
- `slimy`: при выполнении `heal` — `marks.count = max(0, count + marksOnHeal)`; при 0 — `element = null`.
- `fading`: в шаге «Тики» после Горения — `count −= markDecay` (не ниже 0).
- `feral`: лимит меток 3 (см. формулу limit).
- Смена фазы босса: метки и цикл резиста сохраняются. Смерть врага: метки исчезают.
- `ashen` и `dry` больше ни у кого не стоят; код их проверки можно оставить.

## 5. Точки расширения для джокеров (один механизм модификаторов, без веток под карту)
Заклинание возвращает модификаторы меток; `scoring` их складывает в начале фазы (`mods`), и они действуют до конца фазы.
| Точка | Поле / событие | Сложение | Пример джокера |
|---|---|---|---|
| за взрыв | событие `onExplosion(id, marks, phase)` (+ фильтр `id`) | эффекты заклинания как у `onReaction` | «+2 Множ. за каждый взрыв» |
| за метку | событие `onMark(element, added, total)` | то же | «+3 Силы за каждую метку Огня» |
| сила взрыва | `explosionMult {id \| 'any', value}` | произведение | «Пар ×2» |
| взрыв не снимает метки | `keepMarks: true` | или | «Метки остаются после взрыва» |
| метки по N | `marksPerRune: N` | максимум | «Руны ставят по 2 метки» |
| лимит N | `markLimit: +N` | сумма | «Лимит меток +2» |
| любая руна взрывает | `selfExplode {explosion}` | первый слева | «На 5 Жара руна Огня взрывает их как Магму» |
Числа и карты — @systems-designer (джокеры на взрывы, ≤ 3 ломающих правило, rare+).

## 6. Тесты (минимум)
1. W, W (Защита, ход 1) → Сырость 2; Атака ход 2: F → Пар, P += 35 × 1.5 = 52, метки 0, Жар не ставится.
2. F, F, F, F, F, F → Жар 5 (лимит). Волк: Жар 3.
3. Резист fire: руна Огня даёт ½ Силы, метку не ставит; при Сырости 3 руна Огня взрывает Пар 3.
4. Двойник Воды → Сырость 2. Проклятая руна Воды при Жаре 3 — ничего.
5. Гоблин: ходы 1–2 резист air, ход 3 — earth.
6. Превью Защиты после Атаки, сменившей метки, совпадает с фактом.

## 7. Баланс накопления (v0.8.1, GD)
Числа: Пар 35, Магма 80, Вспышка 1 (вверх), Гроза 0.15 (не ниже 0.4), Песчаная стена 40, Родник 8; вес `[0, 0.5, 1.5, 4, 6, 8]`.
Пример: Пар на 1 метку = +17 Силы, на 3 = +140, на 5 = +280 (до ×М). Магма 1/3/5 = Горение 40/320/640.
Замер (500 забегов, seed 1): greedy 15.4 %, smart 18.8 %, взрывы 20.8 % / 16.7 % урона; превью≠факт 0.
Распределение взрывов в симуляторе: ~80 % на 1 метке, ~14 % на 2, ~6 % на 3+ — бот боя (одинаковый у greedy и smart,
одноходовый) не планирует накопление между фазами; для «smart копит метки» нужен учёт `marksAfter` в оценке хода (scripts/simulate.ts).

### 7.1 Враги после smart-бота (r5, GD)
Smart-бот (копит метки) дал 34.2 % побед при цели 20–25 %. Механику меток не трогали (вес и perMark прежние) —
опаснее сделаны враги (`enemies.json`, поле `_v08`): гоблин/волк HP ×1.05, урон ×1.15; Призрак урон ×1.05;
Лич HP ×0.88 (бой был 8.6 хода), урон ×1.25.
Замер (500 забегов, seed 1): random 0 %, greedy 6.8 %, smart 23.4 %. Smart: ходы гоблин 3.9 / волк 4.1 / Призрак 5.7 / Лич 6.5;
смертность за бой слизень 0.1 % / гоблин 14.3 % / волк 20.2 % / Призрак 23.1 % / Лич 31.2 % — сложность нарастает по пути;
доходят до Лича 34 %, урон по герою у Лича 62. Взрывы у smart 26.4 % урона, по числу меток 1м 56 % / 2м 23 % / 3м 17 % / 4–5м 4 %;
у greedy 21.2 % (1м 77 %).
