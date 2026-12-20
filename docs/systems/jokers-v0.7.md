# Джокеры v0.7 — спецификация для @coder

Данные: `src/data/spells.json` (48 заклинаний, состав не растёт). Новые поля заклинания (данные, не логика):
- `element` — стихийная пассивка: значок стихии в углу иконки (visual-artist / ui-designer).
- `kind` — `mult` (×Множ.) или `rule` (ломка правил): для подсказки в окне предмета.
- `popup` — подпись срабатывания ≤ 6 символов над иконкой. Если `popup` содержит `N` (`×N`) — подставить фактический множитель.
- `iconNew` — ключ новой иконки 16×16 для @visual-artist; до неё показывается `icon` (ближайшая существующая).

**Временная заглушка (уже в коде):** `condOk` в `src/core/spells.ts` возвращает `false`, если в `if` есть `elem`,
`elemMin`, `first` или `last`. Убрать после реализации п. 1. Новые действия сейчас игнорируются движком (без падений);
`mulMult` с `per` до реализации даёт ×`value` = ×1.

## Порядок подсчёта (запись в cards-v2-spec.md 3.2)
Заклинания `onScore` идут слева направо; `addMult` прибавляет к текущему Множ., `mulMult` умножает **накопленный на
своём шаге** Множ.: `M := M × k`. Поэтому «+Множ.» левее «×Множ.» выгоднее. Превью обязано показывать это.

## 1. Новые условия `if` (condOk + контекст в scoring.ts и battle.ts → fire)
Контекст: руны розыгрыша фазы **после** подбора Истока, с учётом Двойника (2) и `elementAlias` (п. 2.4). Проклятые руны стихию сохраняют.

| Условие | Тип | Истина, когда | Пример |
|---|---|---|---|
| `elem` | string \| string[] | в фазе есть руна каждой из перечисленных стихий | `{"elem": ["fire","water"]}` — Котельный клапан |
| `elemMin` | number | рун стихии `elem` (строка) ≥ N | `{"elem":"air","elemMin":3}` — Банка молний |
| `first` / `last` | string | стихия самой левой / самой правой руны фазы | `{"last":"water"}` — Глубинный колокол |
| `heroHpBelow` | number | уже есть в condOk; **передать `heroHpRatio`** в condCtx `onScore` (scoring.ts) | Последний уголь |

Нужно передавать в `onPhaseEnd` (battle.ts:474) и `onScore` (scoring.ts:302) поля `elems: Record<ElementId, number>`,
`firstElem`, `lastElem`, `heroHpRatio`. В `onPhaseEnd` также `reaction` (если ещё нет).

## 2. Новые действия `do`

### 2.1 `mulMult` с ростом — `{type:"mulMult", value, step, per, max}`
Множитель `k = min(max, value + step × count(per))`. Без `per` — как сейчас (`k = value`). Шаг превью: «×k».
- `per: "emptySlots"` — `RULES.maxSpellSlots − число заклинаний`. Пустой венец: 2 заклинания из 5 → ×(1+0.5×3)=×2.5, max 3.
- `per: "stacks"` — счётчик этого заклинания за бой (п. 2.2). Сердце горна: 3-я Атака с Огнём → ×1.5.

### 2.2 `addStack` — `{type:"addStack", count}`
`stacks[spell.id] += count`, живёт до конца боя (сброс в начале боя). Срабатывает там, где стоит (`onPhaseEnd`).
Порядок: `onScore` фазы читает стек **до** прибавки этой фазы (первая Атака с Огнём — ×1). Нужен `per: "stacks"` в `perValue`.

### 2.3 `per: "elem.<id>"` — счётчик рун стихии в фазе (`addMult`, `addPower`, `applyStatus`)
Ветряной рог: 3 руны Воздуха → +6 Множ.

### 2.4 `elementAlias` (passive) — `{type:"elementAlias", from:"earth", also:"water"}`
Каждая руна `from` считается **ещё и** стихией `also`: для определения реакции (число разных стихий), условий `elem`/`last`
и Чистой стихии. Чистая: руна-двойная не ломает Чистую своей стихии. Пример: 2 руны Земли → Земля+Вода = Слияние.
Родство руны — по основной стихии. Двуликий камень.

### 2.5 `reactionStep` (passive) — `{type:"reactionStep", value:1}`
При определении реакции число разных стихий +value: Чистая (≥2 руны) → Слияние, Слияние → Триада, Триада → Круг (максимум Круг).
Одиночная (1 руна) не меняется. Немота отменяет. Призма.

### 2.6 `maxRunes` (passive) — `{type:"maxRunes", delta:1}`
Предел рун в фазе `4 + Σdelta` (обе фазы). UI: 5-й слот выкладки появляется только с этим правилом. Шестипалая перчатка.

### 2.7 `affinityAll` (passive) — `{type:"affinityAll"}`
`ratio = 1` для всех рун в обеих фазах (как Странник). Плащ странника.

### 2.8 `energyCarry` (passive) — `{type:"energyCarry", from:"atk", to:"def"}`
Остаток энергии Атаки после её завершения (или пропуска) прибавляется к энергии Защиты этого хода. Мельничный жёрнов.

### 2.9 `repeatSlot` (onScore) — `{type:"repeatSlot", slot:0, count:1}`
Руна в позиции `slot` (0 — самая левая) засчитывается ещё `count` раз: её `contrib` прибавляется к Силе (как `repeatTop`),
шаг `card` с пометкой «Эхо». Проклятая (Сила 0) — ничего. Гулкий свод.
Порядок: выполнить в `onScore` на своём шаге (слева направо со всеми заклинаниями).

### 2.10 `damageEnemy` с `from:"result"` — `{type:"damageEnemy", from:"result", ratio:0.5}`
В `onPhaseEnd` фазы Защиты: прямой урон врагу `floor(ratio × итог Щита фазы)`. Сейчас `damageEnemy` читает только
`o.blocked`; добавить ветку `from === "result"` → `o.result`. Приливное зеркало: Щит 40 → 20 урона сразу.

## 3. Ломка правил — что игрок теперь кладёт иначе
| Заклинание | Правило | Что меняется в выкладке |
|---|---|---|
| Пожиратель порчи `blightEater` | проклятые руны дают полную Силу | проклятые руны больше не сбрасываются, их кладут |
| Горное эхо `mountainEcho` | Отзвук повторяет заклинания левее | кладут Звезду/повтор, сильное ставят левее |
| Петля времени `timeLoop` | сильнейшая руна Атаки возвращается | в Атаку — самую сильную, она же идёт в Защиту |
| Плащ странника `wanderCloak` | без родства | Землю/Воду кладут в Атаку, Огонь/Воздух в Защиту |
| Призма `glassPrism` | реакция на ступень выше | Круг из 3 стихий: кладут 3 разные стихии вместо 4 |
| Шестипалая перчатка `sixFinger` | 5 рун в фазе | длинные розыгрыши, Круг + лишняя сильная руна |
| Приливное зеркало `tidalMirror` | Защита с Водой бьёт | в Защиту — Воду и много рун, даже без угрозы |
| Двуликий камень `runeTwin` | Земля = ещё и Вода | Земля одна даёт Слияние; Круг из трёх стихий |
| Гулкий свод `echoChamber` | первая руна дважды | сильнейшую руну — строго в первый слот |
| Мельничный жёрнов `millstone` | энергия Атаки → в Защиту | лёгкая Атака 1 руной, тяжёлая Защита 4 рунами |

## 4. ×Множ. (13)
stoneSkin ×1.5, tideBell ×1.5, oakShield ×2, twinDaggers ×2, deepBell ×1.5, boilerValve ×2, lightningJar ×2,
thunderStaff ×2, lastEmber ×2, compass ×1.5, emptyCrown ×(1…3), forgeHeart ×(1…3, растёт за бой), bloodPact ×3.

## 5. Стихийные пассивки — УСТАРЕЛО, v0.8: метки и взрывы, таблица в `docs/systems/jokers-v0.8.md` разд. 3 (формат «Если [стихия/реакция] + [условие]: [эффект]»)
| Стихия | Заклинания |
|---|---|
| Огонь | flintSpark (lone), bellows, boilerValve, lastEmber, forgeHeart |
| Воздух | featherCharm, lightningRod (duo), galeHorn, lightningJar, thunderStaff |
| Земля | stoneSkin (pure), mossyStone, oakShield, rootSnare (triad), runeTwin |
| Вода | rainBarrel, dewLeaf (pure), tideBell, deepBell, tidalMirror (+ boilerValve) |
| Круг | compass (circle) |

## 6. Связки с ×-эффектом (без / с)
1. galeHorn + lightningJar: Атака 3 Воздуха, Сила 30, Множ. 2 → 60; с ними (2+6)×2=16 → 480 (×8).
2. lightningRod (+4) левее twinDaggers (×2): Слияние 2 рунами, М 2 → (2+4)×2 = 12 против (2×2)+4 = 8 при обратном порядке.
3. rootSnare + thunderStaff: Триада с Землёй оглушает → следующая Атака с Воздухом ×2.
4. rainBarrel + tideBell: Защита с Водой даёт Уязвимость → Атака с Водой ×1.5 и ещё ×1.25 от статуса.
5. runeTwin + deepBell + tidalMirror: Земля-как-Вода в конце Защиты → Щит ×1.5, половина бьёт врага.
6. emptyCrown + bloodPact: 2 заклинания — ×2.5 × ×3 = ×7.5 Множ. Атаки ценой HP и пустых слотов.
7. forgeHeart + flintSpark + bellows: Горение растёт, Сила от Горения, к 5-й Атаке ×2.

## 7. Иконки (для @visual-artist, 16×16, значок стихии в углу у `element`)
Новые ключи: `horn` (galeHorn), `root` (rootSnare), `ember` (lastEmber), `compass`, `cloak` (wanderCloak), `void-crown`
(emptyCrown), `glove6` (sixFinger), `tide` (tidalMirror), `forge` (forgeHeart), `twinstone` (runeTwin), `vault` (echoChamber),
`millstone`. Иконки `skull`/`crown`/`intent-curse` в `textures.ts` уже перекрашены в багровый (`#8a1a2a`, `#e0485a`).

## 8. Редкость `epic`
`spells.json → rarities.epic` (фиолет `#9a4ae0`, вес 5, цена 10), у всех редкостей поле `ink` (цвет текста), у `cursed` —
`color #5a0f1e`, `ink #e0485a`, `outline #140608`. Редкий пак: `rarities` + `guarantee: ["epic","legendary"]`
(реализовано в `economy.ts → openPackCards`). Руна `epic` в паке рун: два вторых свойства без Двойника (`makePackRune`).
