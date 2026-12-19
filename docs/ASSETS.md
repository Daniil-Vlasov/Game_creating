# Спецификация ассетов (для нейрогенераторов)

Сейчас все спрайты — процедурные заглушки (`src/visual/textures.ts`, `src/visual/scenery.ts`).
Финальные PNG кладутся в `public/assets/` и загружаются с **теми же ключами текстур и размерами** —
код сцен менять не нужно.

**Общий стиль:** 16-bit pixel art, side view, «cozy with a shadow» fantasy — тёплые таверны, фонари и луга
с намёками на мрак (руины, вороны, туман, надгробия); к концу — dark fantasy (багровое небо, мёртвый лес),
но тёплые огоньки остаются. Чёткие пиксели, без сглаживания и полупрозрачных краёв, 1px тёмная обводка у
персонажей, свет сверху-слева. Ограниченная палитра (≤ 32 цвета на спрайт).

**Общий негативный промпт:** `blurry, anti-aliasing, gradient smoothing, 3d render, photo, realistic, text, watermark, isometric, top-down`

| Ключ | Размер (px) | Кадры | Промпт (EN) |
|---|---|---|---|
| `hero-0..3` | 18×25 | 4 (ходьба), спрайт-лист 72×25 | `pixel art side view young wanderer, dark teal hooded cloak, red scarf, short sword at side, small glowing lantern on belt, walk cycle facing right, 1px dark outline, transparent background` |
| `poi-tavern` | 24×17 | 1 | `pixel art cozy medieval roadside tavern, red tiled roof, warm lit windows, hanging golden sign, chimney` |
| `poi-fire` | 18×14 | 4 | `pixel art campfire with logs, warm orange flames, animated` |
| `poi-sign` / `poi-skull` | 18×17 | 1 | `pixel art wooden signpost` / `pixel art skull on a pike, red eye glint` |
| `card-fire/air/earth/water` | 52×72 | 1 | `pixel art fantasy rune card frame, parchment center, ornate gold corners, metal border tinted {red-orange / sky blue / ochre / deep blue}, empty round socket in middle, ribbon at bottom` |
| `card-back` | 52×72 | 1 | `pixel art card back, deep plum, gold filigree border, crescent moon emblem` |
| `icon-*` | 9×9 (+1px обводка) | 1 | `pixel art icon {flame / wind / rock / water drop / spark / coin / note / moon / eye / heart / tree / skull / crown}, 9x9` |
| `env-sky` | 640×(groundY+20) | 1 | `pixel art sky gradient, golden hour → blood moon night, dithered bands` |
| `env-mountains` | 640×130 (тайл по X) | 1 | `pixel art distant mountain range silhouette, seamless horizontal tile, ruined tower on peak, atmospheric haze` |
| `env-hills` | 640×90 (тайл) | 1 | `pixel art rolling hills with forest edge, tiny village with lit windows, windmill, seamless tile` |
| `env-near` | 640×150 (тайл) | 1 | `pixel art roadside foreground: oak trees, pines, dead trees, lantern posts, gravestones, rune stone, fence, seamless tile` |
| `env-ground` | 640×100 (тайл) | 1 | `pixel art grass edge, dirt, cobblestone road, flowers and mushrooms, seamless tile` |
| `env-fg` | 640×50 (тайл) | 1 | `pixel art dark grass and fern silhouettes, foreground, seamless tile` |

Темнота этапа (0..1) сейчас меняет палитру процедурно. Для финальных фонов нужны 3 варианта каждого слоя:
`*-light` (0), `*-dusk` (0.5), `*-dark` (1) — сцена будет выбирать ближайший и плавно затемнять наложением.

## Бой: вид «из-за спины героя» (v0.3)

Камера: прогулка — сбоку; **бой и мини-игры — из-за плеча героя**, враги смотрят в камеру.
Вёрстка верхней зоны боя (y 22..232): слева внизу — герой со спины (низ спрятан за краем стола, y ≥ 232),
справа (x≈540, ноги на y≈226) — враг под колонкой намерения/ярости/HP шириной ~200 px; центр
(194..446 × 110..190) закрыт панелью подсчёта — там же точка схода перспективы (горизонт y = 148).
Спрайты показываются в масштабе **×3** (целое число), свет сверху-слева, у героя тёплый отсвет фонаря справа.

**Негативный промпт (бой):** `blurry, anti-aliasing, 3d render, photo, text, watermark, side view, profile, isometric, top-down, cropped, multiple characters, background scenery`
(для фонов убрать `background scenery`, добавить `characters`).

| Ключ | Размер (px, с обводкой) | Кадры | Палитра | Промпт (EN) |
|---|---|---|---|---|
| `hero-back` | 38×48 | 1 (+2 «дыхание», лист 114×48 — опц.) | бирюзовый плащ #2a4e62/#3a6c78, шарф #b83a3a, кожа #6a4426, латунь #d8a830, огонь #ffd060 | `pixel art hero seen from behind, over-the-shoulder view, pointed dark teal hood and cloak with shoulder mantle, red scarf with tail hanging down the back, leather satchel strap across the back, right hand holds a glowing brass lantern at hip, warm rim light on the right side, 1px dark outline, transparent background` |
| `enemy-slime` | 36×27 | 2 (idle сжатие) | зелёный #5abc5a, тень #3a8a48 | `pixel art front view green meadow slime facing the viewer, dome body with glossy highlights and murky core with bubbles, angry black eyes with white glints, toothy grin, leaf sprout on top, 1px dark outline` |
| `enemy-goblin` | 32×34 | 2 | кожа #7aa04a, жилет #7a4a2a, жёлтые глаза #ffd030 | `pixel art front view goblin bandit facing the viewer, huge pointy ears, glowing yellow slit eyes, hooked nose, tusked grin, leather vest with brass buckle, dagger raised blade up, short legs, 1px dark outline` |
| `enemy-wolf` | 38×32 | 2 | шерсть #52526e, светлая #8a8aa6, глаза #ffe040 | `pixel art front view shadow wolf facing the viewer, crouched, snarling muzzle with fangs, glowing yellow eyes, pointed ears, fluffy pale chest ruff, front paws forward, dusky purple-grey fur, 1px dark outline` |
| `enemy-wraith` | 32×34 | 2 (парит) | саван #5a6a8a/#46546e, глаза #60f0ff | `pixel art front view barrow wraith facing the viewer, pointed hood with black void face, cyan glowing eyes, faint skull teeth, tattered robe hem, arms spread with bony claws, floating, 1px dark outline` |
| `enemy-lich` | 34×36 | 2 | мантия #4a1a5a, золото #d8a830, кость #e8e0d0, сфера #b060ff, глаза #ff3050 | `pixel art front view lich king boss facing the viewer, crowned skull with red glowing eyes, high spiked collar, golden pauldrons, open ribcage with green soul glow, purple robe with gold trim, staff with violet orb in left hand, right hand raised casting violet flame, 1px dark outline` |
| `env-battle-sky` | 640×168 | 1 | `envPalette` по darkness | `pixel art sky for a first-person-ish battle view, golden hour sun low on the left → blood moon night, dithered bands, horizon glow` |
| `env-battle-clouds` | 640×70 (тайл по X) | 1 | — | `pixel art drifting clouds strip, seamless horizontal tile` |
| `env-battle-far` | 640×50 | 1 | дымка | `pixel art distant low mountain range and forest edge at the horizon, windmill on the left, ruined castle with one lit window on the right, heavy atmospheric haze` |
| `env-battle-ground` | 640×88 | 1 | трава/тропа | `pixel art meadow in one-point perspective, cobblestone road narrowing to a vanishing point at the center, mown grass stripes getting thinner toward the horizon, flowers (light) / mushrooms, bones, candles (dark)` |
| `env-battle-props` | 640×233 | 1 | — | `pixel art roadside props in one-point perspective, shrinking toward the horizon: oak and pine trees (light) / dead trees (dark), broken stone columns, gravestones, two lantern posts, wooden fence (light) / bone fence with skulls (dark) on the right, large framing trees at both edges, transparent background` |
| `env-battle-fog` | 640×40 (тайл) | 1 | `fog` | `pixel art thin fog bands, dithered, seamless tile` |
| `env-battle-shadow-{w}` | w×7 | 1 | #0a0410 | дизеринговый эллипс тени под врагом (процедурный, генерировать не нужно) |

Для фонов боя — те же 3 варианта по тьме (`*-light`, `*-dusk`, `*-dark`).

## Покер в таверне: соперники (v0.6)

Портреты-бюсты лицом к экрану, по пояс; низ закрыт краем стола. Генерация — `src/visual/pokerSprites.ts` (подключён в `generateStaticTextures`).
В сцене: центр (320, 96), масштаб ×2 → 96×96. Свет: сверху-слева + тёплый источник справа (очаг / свеча). Фон прозрачный.
Кадр `*-1` — «примета блефа» (показывается 0.6 с только при блефе, см. `docs/design/minigames-v0.6.md` §2.3).

**Негативный промпт:** `blurry, anti-aliasing, 3d render, photo, text, watermark, side view, profile, full body, cropped head, multiple characters, background scenery, cards in hands`

| Ключ | Размер (px, с обводкой) | Кадры | Палитра | Промпт (EN) |
|---|---|---|---|---|
| `npc-wagoner` | 48×48 | 1 | кафтан #5e3e28, заплата #5a6a3a, платок #b05a2a, кожа #c8906a, борода #8a7c6c, шляпа #5a4634, латунь #d8a830 | `pixel art bust portrait of a one-eyed old wagoner facing the viewer at a tavern card table, battered wide-brim felt hat with brass buckle and a black crow feather, leather eyepatch over his left eye with a scar, bushy grey beard and moustache, red nose, clay pipe with a wisp of smoke, worn brown coat with an olive shoulder patch and rough stitches, rust neckerchief, wooden ale tankard with foam in the right foreground, warm hearth rim light from the right, 1px dark outline, transparent background` |
| `npc-wagoner-1` | 48×48 | 1 (примета) | как `npc-wagoner` | то же + `eyepatch twitching upward, good eye squinting shut, eyebrow jerked up, bead of sweat on the temple` |
| `npc-seer` | 48×48 | 1 | шаль #5e2c62, подклад #2a1430, платье #2a6a66, кожа #e4bca4, волосы #2e1a2c, бирюза #3ad0b0, серебро #b8c0cc, пламя #ffd060 | `pixel art bust portrait of a fortune-teller woman facing the viewer at a tavern card table, deep purple hooded shawl with gold star embroidery, dark hair, pale face, half-lidded kohl-lined eyes with glowing teal irises, sly half smile, beauty mark, silver coin headband with turquoise gem, gold hoop earrings, bead necklace with silver crescent pendant, a black raven perched on her shoulder, lit candle stub on a brass dish in the right foreground casting warm light on her face, 1px dark outline, transparent background` |
| `npc-seer-1` | 48×48 | 1 (примета) | как `npc-seer`, пламя #3a6aff/#80b0ff | то же + `candle flame flickering, leaning left and turning cold blue, cold blue light on her face` |

## v0.7 — паки, иконки заклинаний, рыбак (процедурные заглушки, финальные PNG — те же ключи и размеры)
Общий стиль: дарк-фэнтези, тёмная приглушённая палитра, 1px тёмный контур, свет сверху-слева, свечение рун — единственный яркий источник.
Негативный промпт для всех: `cartoon, chibi, glossy, vector, smooth gradients, anti-aliasing, blur, 3d render, bright saturated colors, text, watermark`.

| Ключ | Размер | Кадры | Палитра | Промпт (EN) |
|---|---|---|---|---|
| `pack-spell-0..3` | 34×42 | 4 (закрыт, печать треснула, открыт, вспышка) | бычья кожа #5a2a1e, латунь, красный сургуч, янтарь #e8862a | pixel art dark fantasy grimoire bound in cracked oxblood leather, brass corners, strap with red wax seal, faintly smouldering amber sigil, side frames: seal cracks, book opens, amber light bursts |
| `pack-rare-0..3` | 34×42 | 4 | чёрное железо #2c2832, золото #d8a830 | pixel art blackened iron reliquary casket with gold bands, black wax seal with gold sigil, lid opens with golden glow |
| `pack-mastery-0..3` | 34×42 | 4 | пергамент, тёмное дерево, зелёный сургуч, бирюза #3aa08a | pixel art rolled parchment scroll on dark wooden rollers tied with cord and green wax seal, unrolls to reveal glowing teal rune circle |
| `pack-rune-0..3` | 34×42 | 4 | грубая кожа #5e5040, сизый сургуч, лёд #4ab0e0 | pixel art worn hide drawstring pouch with rune-stone tag and slate wax seal, mouth opens with icy blue light and rune stones |
| `icon16-<key>` | 16×16 | 1 | общая палитра I16 (`spellIcons.ts`) | pixel art 16x16 dark fantasy item icon, <предмет>, blackened metal, bone, wax, ember glow |
| `sicon-<spellId>` | 20×20 | 1 | рамка цвета редкости, медальон стихии 7×7 слева снизу | составная: рамка + `icon16` + значок стихии (не генерировать отдельно) |
| `npc-fisher`, `npc-fisher-1` | 48×48 | 2 (кадр 1 — примета блефа: трубка задрана, уголёк вспыхнул) | горчичная зюйдвестка #9a7426, сланцевая куртка, седина | pixel art bust portrait of old weathered fisherman, mustard oilskin sou'wester with fish hook, grey chin beard, briar pipe, net with float over shoulder, warm tavern rim light |
