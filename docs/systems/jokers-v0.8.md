# Джокеры на метки и взрывы v0.8 — спецификация для @coder (C-A2)

Данные: `src/data/spells.json` (48 заклинаний, состав не вырос: 20 стихийных переписаны, `waystone` → `fuse`,
`compass` → `thunderDrum`). Метки и взрывы: `src/data/marks.json`, `docs/design/marks-v0.8.md` (шаг руны, разд. 5 — точки
расширения), `docs/design/cards-v2-spec.md` разд. 14. Главнее `jokers-v0.7.md`, где расходятся (разд. 5 там устарел).

## 0. Контекст фазы, который ведёт scoring
Во время прогона рун фазы (чистая функция, превью = факт) копить:
- `phaseBooms: {id, marks}[]` — взрывы этой фазы по порядку (`marks` = N до `explosionMult`, разд. 2.5);
- `marksNow: {element, count}` — метки врага после всех рун фазы (то, что видит `onScore` и `onPhaseEnd`);
- `battleBooms` — взрывов за бой **до** этой фазы (хранится в состоянии боя, сброс в начале боя; после факта фазы
  `battleBooms += phaseBooms.length`). Превью берёт `battleBooms + phaseBooms.length`.

`onScore` идёт после всех шагов рун, поэтому видит все взрывы и метки своей фазы. Эффекты взрывов (Оглушение, Уязвимость,
Горение) уже лежат на враге к моменту `onScore`/`onPhaseEnd` этой фазы: условия `enemyAny` читают состояние **после** рун
(в превью — с наложенными `effects[]`).

## 1. Новые условия `if` (`condOk`, поля в `CondCtx`)
| Условие | Тип | Истина, когда |
|---|---|---|
| `exploded` | `"any"` \| id[] | в этой фазе был хотя бы один взрыв (`any`) или взрыв одного из id (`steam`…`spring`) |
| `marks` | `{element?: Element, min: number}` | на враге сейчас ≥ `min` меток; с `element` — только если метки этой стихии |

`CondCtx` + `booms?: string[]` (id взрывов фазы), `marks?: {element: Element|null, count: number}`.
Передавать в `onScore` (scoring.ts) и `onPhaseEnd` (battle.ts). Вне фазы (`onBattleEnd` и т. п.) — условия ложны.

## 2. Новые `per` и действия
### 2.1 Счётчики `per` (`perCount`, поля в `PerCtx`)
| per | Значение |
|---|---|
| `explosions` | число взрывов этой фазы |
| `boomMarks.<id>` | сумма N взрывов id в этой фазе (`boomMarks.any` — всех) |
| `marks.<element>` | метки врага этой стихии сейчас (0, если метки другой стихии) |
| `battleExplosions` | взрывов за бой, включая эту фазу (разд. 0) |

### 2.2 Пассивные модификаторы меток (`trigger: "passive"`, собираются в `mods` в начале фазы, marks-v0.8.md разд. 5)
| Действие | Поля | Семантика | Сложение |
|---|---|---|---|
| `explosionMult` | `id` \| `"any"`, `value` | эффект взрыва id: величина `perMark × N × value` (Пар — Сила, Магма — Горение, Вспышка — `ceil(0.5 × N × value)`, Гроза — `max(minMult, 1 − 0.1 × N × value)`, Стена — щит, Родник — HP); округление как у эффекта (по умолчанию вниз) | произведение одинаковых id; `any` умножает все |
| `selfExplode` | `element`, `explosion` | руна стихии `element`, когда на враге уже лимит меток этой стихии: вместо «лишняя пропадает» — взрыв всех меток эффектом `explosion` (N = лимит), метки → 0, руна метку не ставит; идёт в `phaseBooms` с id `explosion` | первый слева |
| `keepMarks` | `element`, `perTurn` | взрыв меток стихии `element` не снимает их (N остаётся, руна-взрыватель метку по-прежнему не ставит); не больше `perTurn` раз за ход (счётчик на ход, общий для фаз) | или; `perTurn` — максимум |
| `marksPerRune` | `element`, `value` | руна стихии `element` ставит `value` меток вместо 1; Двойник — ×2 сверху (Двойник Воды = 4); лимит прежний | максимум |

Без `element` у `keepMarks`/`marksPerRune` — для всех стихий (в данных v0.8 не используется).
В v0.8 нет `markLimit` в картах (точка остаётся в движке). Триггер `onExplosion`/`onMark` картами v0.8 **не используется**:
все «за взрыв» считаются через `per`/`exploded` в `onScore`/`onPhaseEnd` — одна точка подсчёта, превью = факт.

### 2.3 Порядок
Руны слева направо (взрывы с `explosionMult`, `selfExplode`, `keepMarks`, `marksPerRune`) → реакция и Сила → `onScore`
заклинаний слева направо (`addMult` / `mulMult` / `addPower` с новыми `per` и условиями) → `onPhaseEnd`.
`addPower` от `marks.*` — это Сила до ×М, как у прочих `addPower`.

### 2.4 Попапы
`popup` над иконкой в момент срабатывания: для пассивок меток — на шаге взрыва/метки, который они изменили
(`lastEmber` — на взрыве Магмы, `tidalMirror` — на шаге метки Воды, `runeTwin` — на взрыве Пыли, `forgeHeart` — на
своём взрыве). `thunderDrum` — `×N` с фактическим множителем.

### 2.5 Уточнение по N
`phaseBooms[].marks` и `boomMarks.*` — число меток N (до `explosionMult`). `explosionMult` влияет только на эффект взрыва.

## 3. Таблица «джокер → метка / взрыв / реакция» (критерий покрытия)
| id | Ред. | Стихия | Механика | Метка | Взрыв | Реакция |
|---|---|---|---|---|---|---|
| flintSpark | common | fire | Горение +40 | — | любой | lone |
| bellows | uncommon | fire | +4 Силы за Жар | heat | — | — |
| boilerValve | rare | fire | ×2 | — | steam | — |
| lastEmber | rare | fire | Магма ×2 | — | magma | — |
| forgeHeart | epic | fire | **правило**: selfExplode | heat | magma | — |
| featherCharm | common | air | добор 2 | draft | — | — |
| lightningRod | common | air | +4 Множ. | — | любой | duo |
| galeHorn | common | air | +1 Множ. за метку | — | storm | — |
| lightningJar | rare | air | ×2 | — | flare | — |
| thunderStaff | rare | air | ×2 по Оглушённому | — | любой (storm) | — |
| stoneSkin | common | earth | ×1.5 | dust | — | pure |
| mossyStone | uncommon | earth | Стена ×2 | — | sandwall | — |
| oakShield | uncommon | earth | +3 Силы за Пыль | dust | — | — |
| rootSnare | uncommon | earth | Оглушение | — | любой | triad |
| runeTwin | epic | earth | **правило**: keepMarks | dust | — | — |
| rainBarrel | common | water | Уязвимость +1 | damp | — | — |
| dewLeaf | common | water | Родник ×2 | — | spring | — |
| tideBell | uncommon | water | Пар ×1.5 | — | steam | — |
| deepBell | uncommon | water | ×1.5 | — | любой | circle |
| tidalMirror | epic | water | **правило**: marksPerRune 2 | damp | — | — |
| fuse | common | — | +3 Множ. за взрыв фазы | — | любой | — |
| thunderDrum | rare | — | ×(1 + 0.15 × взрывов за бой), до ×2.5 | — | любой | — |

Покрытие: метки heat/draft/dust/damp — все; взрывы steam/magma/flare/storm/sandwall/spring — все; реакции — все 5;
по 5 стихийных на стихию. Ломают правило меток 3 (fire, earth, water — по одной), все epic, рост только за бой (`thunderDrum`).
Архетип `boom` («Раскаты») добавлен в `spells.json → archetypes`: **добавить `'boom'` в `ArchetypeId`** (`src/core/types.ts`).

## 4. Связки (проверка смысла)
1. Вода, Вода (Защита) → Сырость 2; Атака: Огонь → Пар 2: `tideBell` +24 Силы, `boilerValve` ×2, `fuse` +3 Множ.
2. `tidalMirror` + `rainBarrel`: 2 руны Воды в Защите = Сырость 4 → Уязвимость; Огонь в Атаке → Пар 4.
3. `forgeHeart` + `lastEmber` + `bellows`: Чистый Огонь копит Жар (+4 Силы за метку), 6-я руна Огня — Магма 5 ×2 = Горение 200.
4. `runeTwin` + `mossyStone`: Пыль 4, Воздух → Стена 4 ×2 = щит 120, Пыль осталась → ещё руна Воздуха → Стена снова.
5. Гроза в Атаке (Вода → Воздух) → враг Оглушён → `thunderStaff` ×2 в той же Атаке, `galeHorn` +N Множ.

## 5. Пак заклинаний: гарантия стихийной карты
`spells.json → pack.elementGuarantee: 1`. Только обычный пак (`economy.json → packs`, id `spell`; у `spellRare` гарантии нет).
`openPackCards`: из `show = 3` карт ровно 1 берётся из пула заклинаний с полем `element`, 2 — из пула без `element`;
редкость и вес (`rarities.weight` × `ownedArchetypeWeight`) — как сейчас, внутри своего пула; купленные id не выпадают;
пустой пул → карта из другого пула. Позиция стихийной карты в паке случайная.
Стихийных 20 из 48 (7 common, 6 uncommon, 4 rare, 3 epic), нестихийных джокеров на взрывы 2 (`fuse`, `thunderDrum`);
`boom` есть у всех 22, так что после первой покупки `ownedArchetypeWeight` ×1.5 тянет следующие.

## 6. Иконки (@visual-artist)
Все 22 карты показывают существующий `icon`. Новые ключи (`iconNew`): `fuse` (Запальный фитиль, сейчас `candle`),
`drum` (Грозовой барабан, сейчас `bolt`). Желательно, не блокирует: стихийным иконкам — значок метки (`markHeat` и т. д.)
вместо значка стихии в углу у карт с колонкой «Метка» из разд. 3.

## 7. Удалено
`waystone` (+6 Силы за заклинание правее) и `compass` (×1.5 на Круг) — слабые; иконки в `spellIcons.ts` можно оставить.
Старые стихийные условия (`elem`, `elemMin`, `last`, `heroHpBelow`) в движке оставить — используются в новых картах (`elem`).
