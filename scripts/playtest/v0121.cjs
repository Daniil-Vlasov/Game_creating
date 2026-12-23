/* v0.12.1: круг с рамками, рука с фонарем, печать победы, глаз пака со сделками.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0121.cjs --only=915x412|1280x800 --part=circle,poker,seal,eye,texts,revive [--port=5231] [--dpr=1] [--insets=44,0,44,0] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.12.1/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'circle,poker,seal,eye').split(','), port = opt('port', '5231');
const [w, h] = id.split('x').map(Number);
let bad = 0;
const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 40000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const S = (k, f) => page.evaluate(`(() => { const s = window.__game.scene.getScene('${k}'), g = window.__run; return ${f}; })()`);
  const at = (k, f) => page.evaluate(`(() => { const s = window.__game.scene.getScene('${k}'), g = window.__run, v = window.__vp(), [x, y] = ${f}; return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; })()`);
  const tap = async (p, ms = 400) => { await page.touchscreen.tap(p[0], p[1]); await sleep(ms); };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-${n}.png`) });
  const start = async (key, f, data) => { await page.evaluate(([key, f, data]) => { const g = window.__run; g.reset(); new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key, data); }, [key, f, data]); await scene(key); };
  const turn = () => wait(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy && s.sys.isActive(); });
  const has = (p) => parts.includes(p);
  await page.goto(`http://localhost:${port}/?adapt=0&insets=${opt('insets', w < 1000 ? '44,0,44,0' : '0,0,0,0')}`); await scene('Title'); await sleep(900);
  const spells = (ids) => page.evaluate(async (ids) => { const { SPELLS } = await import('/src/core/data.ts'); window.__run.spells = ids.map((i) => SPELLS.find((s) => s.id === i)); }, ids);
  const SKIP = '[s.skipBtn.x, s.skipBtn.y]';
  const SHOP = "g.node=3;g.gold=90;";
  const depth = (d) => page.evaluate((d) => window.__game.scene.getScenes(true)[0].children.list.filter((o) => o.depth === d && o.visible).length, d);
  const text = (t) => page.evaluate((t) => { let hit = null; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(t)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); if (!hit) return null; const v = window.__vp(); return [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; }, t);
  const press = async (t, ms = 500) => { for (let i = 0; i < 60; i++) { const p = await text(t); if (p) return tap(p, ms); await sleep(200); } ok(false, `нет «${t}»`); };
  if (has('circle')) {
    for (const lit of [0, 1]) { await page.evaluate((lit) => { window.__save.profile.lantern.charged = !!lit; }, lit); await start('Prepare', ''); await sleep(1300); await shot(`krug-${lit ? 'gorit' : 'pust'}`); }
    await page.evaluate(() => { const g = window.__run; g.gifts.pack = true; g.gifts.views = 1; window.__game.scene.getScene('Prepare').renderUi(); }); await sleep(900); await shot('krug-pak-vzyat');
  }
  if (has('poker')) {
    await start('Poker', 'g.gold=12;g.hp=80;', { table: 'wagoner', eventId: 'tavern', optionIndex: 1 }); await sleep(900); await press('Сесть');
    for (let i = 0; i < 80 && !(await S('Poker', '!!(s.h && s.h.toAct === 0 && !s.skip.visible)')); i++) await sleep(250);
    await shot('poker-ruka');
  }
  if (has('seal')) {
    await start('Battle', 'g.node=2;g.choice=0;g.prevChoice=0;'); await turn();
    await S('Battle', '(s.b.enemy.hp = 0, s.victory())'); await sleep(6500); await shot('pechat');
  }
  if (has('eye')) {
    await start('Shop', SHOP); await spells(['fullCup', 'livingWater', 'dewLeaf']);
    await page.evaluate(async () => { const { SPELLS } = await import('/src/core/data.ts'); const g = window.__run; for (const s of SPELLS) if (g.spells.length < 5 && !g.spells.includes(s)) g.spells.push(s); const p = { name: 'Пак артефактов', icon: 'pack-spell', pick: 1, id: 'spell', price: 0 }; const q = g.packs.find((x) => x) ?? p; g.offer = { pack: { ...q, name: 'Пак артефактов', icon: 'pack-spell', pick: 1 }, cards: SPELLS.filter((s) => !g.spells.includes(s)).slice(20, 23).map((spell) => ({ kind: 'spell', spell })) }; window.__game.scene.getScene('Shop').renderAll(); window.__game.scene.getScene('Shop').openOffer(g.offer); });
    for (let i = 0; i < 40 && !(await depth(506)); i++) await tap(await at('Shop', '[320, 60]'), 250);
    await sleep(400); await shot('glaz-1-pak');
    await tap(await at('Shop', '[320, 190]')); await tap(await at('Shop', '[170, 338]'), 600);
    ok(await S('Shop', "s.data.get('peek') === true && g.spells.length === 5"), 'слоты полны: «Взять» прячет пак'); await shot('glaz-2-prodaj');
    const gold = await S('Shop', 'g.gold');
    await tap(await at('Shop', '[563, 370]'), 300); await tap(await at('Shop', '[82, 370]'), 300); await tap(await at('Shop', '[320, 214]'), 300); await shot('glaz-3-nelzja');
    ok((await S('Shop', 'g.gold')) === gold && (await page.evaluate(() => window.__game.scene.isActive('Shop'))), 'купить, обновить витрину и уйти нельзя');
    const n = await S('Shop', 'g.deck.length'), pow = await S('Shop', 'g.deck.reduce((a, c) => a + c.power, 0)');
    const card = "(() => { const l = s.children.list.find((o) => o.depth === 940), c = l.list.filter((o) => o.input && o.type === 'Container')[0]; return [c.x, c.y]; })()";
    await tap(await at('Shop', '[239, 370]'), 500); await shot('glaz-4-uluchshit'); await tap(await at('Shop', card), 500); ok((await S('Shop', 'g.deck.reduce((a, c) => a + c.power, 0)')) > pow, 'руна улучшена при спрятанном паке');
    await tap(await at('Shop', '[405, 370]'), 500); await tap(await at('Shop', card), 500); ok((await S('Shop', 'g.deck.length')) === n - 1, 'руна удалена при спрятанном паке');
    await tap(await at('Shop', '[s.spellRow.slotX(1), 303]'), 500); await shot('glaz-5-okno'); await press('Продать'); ok(await S('Shop', 'g.spells.length === 4'), 'артефакт продан'); await sleep(300); await shot('glaz-6-prodano');
    await press('К награде', 600); ok(await S('Shop', "s.data.get('peek') === false"), 'награда вернулась'); await shot('glaz-7-snova');
    await tap(await at('Shop', '[170, 338]'), 900); ok(await S('Shop', 'g.spells.length === 5 && !g.offer'), 'артефакт взят'); await shot('glaz-8-vzyat');
  }
  if (has('texts')) {
    // все 70 описаний: правило до 2 строк на карте пака, окна не переполнены; кадры самых длинных
    await start('Shop', SHOP); await sleep(500);
    const long = await page.evaluate(async () => {
      const { SPELLS } = await import('/src/core/data.ts'), M = await import('/src/ui/spellText.ts'), s = window.__game.scene.getScene('Shop'), { txt } = await import('/src/ui/widgets.ts');
      return SPELLS.map((q) => { const { effect, curse } = M.splitRule(q.full), r = M.ruleText(s, 0, 0, effect, { w: 178, ink: '#fff', accent: '#fff', center: true }); r.items.forEach((o) => o.destroy());
        const m = (t, w) => { const o = txt(s, 0, 0, t, 8, '#fff').setWordWrapWidth(w); const h = [o.width, o.height, o.getWrappedText(t).length]; o.destroy(); return h; };
        const c = curse ? m('Проклятие: ' + curse, 178) : [0, 0, 0], g = M.ruleText(s, 0, 0, effect, { w: 192, ink: '#fff', accent: '#fff' }); g.items.forEach((o) => o.destroy());
        const c2 = curse ? m('Проклятие: ' + curse, 192)[1] + 4 : 0, t = M.termLines(q, 1)[0], t2 = t ? m(t, 192)[1] + 5 : 0;
        return { id: q.id, lines: r.lines, card: 129 + r.bottom + (curse ? c[1] + 4 : 0), gift: 132 + g.bottom + 5 + c2, term: t ? m(t, 2000)[0] : 0 }; });
    });
    for (const [k, max, what] of [['lines', 3, 'правило до 3 строк'], ['card', 226, 'карта пака вмещает'], ['term', 610, 'слово игры в одну строку'], ['gift', 316, 'окно выбора вмещает правило и проклятие']]) { const over = long.filter((q) => q[k] > max); ok(!over.length, `${what} ${over.map((q) => `${q.id}:${Math.round(q[k])}`).join(' ')}`); }
    for (const [n, ids] of [['a', ['witchCandle', 'wanderCloak', 'poisonFog']], ['b', ['hollowCrown', 'mentor', 'mountainEcho']]]) {
      await start('Shop', SHOP); await page.evaluate(async (ids) => { const { SPELLS } = await import('/src/core/data.ts'); const g = window.__run, q = g.packs.find((x) => x); g.offer = { pack: { ...q, name: 'Пак артефактов', icon: 'pack-spell', pick: 1 }, cards: ids.map((i) => ({ kind: 'spell', spell: SPELLS.find((s) => s.id === i) })) }; window.__game.scene.getScene('Shop').openOffer(g.offer); }, ids);
      for (let i = 0; i < 40 && !(await depth(506)); i++) await tap(await at('Shop', '[320, 60]'), 250);
      await sleep(400); if (n === 'a') await shot('text-pak-0'); await tap(await at('Shop', `[${n === 'a' ? 320 : 520}, 190]`)); await shot(`text-pak-${n}`);
    }
    await start('Shop', SHOP); await spells(['witchCandle', 'wanderCloak']); await S('Shop', 's.renderAll()'); await sleep(500); await tap(await at('Shop', '[s.spellRow.slotX(0), 303]'), 500); await shot('text-okno');
    await start('Prepare', ''); await sleep(800); await page.evaluate(async () => { const { SPELLS } = await import('/src/core/data.ts'); const { openGiftPicker } = await import('/src/ui/giftPicker.ts'); openGiftPicker(window.__game.scene.getScene('Prepare'), SPELLS.filter((s) => s.id === 'witchCandle' || s.id === 'wanderCloak'), () => {}); }); await sleep(600); await shot('text-vybor');
    await start('Title', ''); await sleep(700); await page.evaluate(async () => { const { SPELLS } = await import('/src/core/data.ts'); window.__save.profile.seen = SPELLS.map((s) => s.id); const { openGlossary } = await import('/src/ui/glossary.ts'); openGlossary(window.__game.scene.getScene('Title')); }); await sleep(700); await page.evaluate(() => { const f = (o) => o.type === 'Text' && o.text === 'Артефакты' ? o : (o.list ?? []).map(f).find(Boolean); const s = window.__game.scene.getScene('Title'); const o = s.children.list.map(f).find(Boolean); const m = o.getWorldTransformMatrix(); window.__tab = [m.tx, m.ty]; }); await tap(await at('Title', 'window.__tab'), 500); await shot('text-glossarij');
  }
  if (has('revive')) {
    // смертельный удар у Лича при горящем фонаре: тот же бой, без постера
    await start('Battle', 'window.__save.profile.lantern.charged = true; g.node = g.routeLength - 1; g.gold = 20;');
    for (let i = 0; i < 30 && !(await S('Battle', '!s.busy')); i++) await tap(await at('Battle', '[320, 200]'), 200);
    await S('Battle', '(s.b.enemy.hp = 900, g.hp = 1, s.refreshUi(), s.onSkip())');
    for (let i = 0; i < 40 && !(await S('Battle', '!s.busy && s.b.phase === "def"')); i++) await sleep(200);
    const t = await S('Battle', 's.b.turn'); await S('Battle', '(s.onSkip(), 1)');
    for (let i = 0; i < 60 && !(await S('Battle', '!!s.children.list.find((o) => o.depth === 603)')); i++) await sleep(150);
    await sleep(1700); await shot('fonar-1-duh');
    for (let i = 0; i < 80 && !(await S('Battle', '!s.busy')); i++) await sleep(200);
    await sleep(600); ok(await S('Battle', `s.b.turn === ${t} + 1 && !s.b.over && s.b.phase === 'atk' && g.hp >= 1 && s.b.enemy.hp <= 900 + 400 && s.b.enemy.hp < s.b.enemy.maxHp && s.outcome === null`), 'после фонаря тот же бой, следующий ход');
    ok(await S('Battle', '!s.children.list.some((o) => o.depth >= 600 && o.depth <= 603 && o.visible && o.alpha > 0)'), 'темнота убрана, постера нет'); await shot('fonar-2-boj');
    await S('Battle', '(s.toggle ? 1 : 1)'); await S('Battle', '(s.onSkip(), 1)'); await sleep(2500); ok(await S('Battle', "s.b.phase === 'def' || s.b.over"), 'бой играется дальше');
  }
  if (has('bard')) {
    const lvl = (sec) => page.evaluate(async (ms) => {
      const { Sound: S } = await import('/src/audio/SoundEngine.ts'); const a = S.ctx.createAnalyser(); a.fftSize = 32768; S.musicBus.connect(a);
      const b = new Float32Array(32768); let q = 0, n = 0; for (let t = 0; t < ms; t += 500) { await new Promise((r) => setTimeout(r, 500)); a.getFloatTimeDomainData(b); for (const v of b) { q += v * v; n++; } } S.musicBus.disconnect(a); return Math.sqrt(q / n); }, sec * 1000);
    const song = () => page.evaluate(async () => (await import('/src/audio/SoundEngine.ts')).Sound.songId);
    await start('Encounter', `g.node = ${await page.evaluate(async () => (await import('/src/core/data.ts')).ROUTE_LAYERS.findIndex((l) => l.some((n) => n.id === 'bard')))}; g.choice = ${await page.evaluate(async () => (await import('/src/core/data.ts')).ROUTE_LAYERS.find((l) => l.some((n) => n.id === 'bard')).findIndex((n) => n.id === 'bard'))}; g.gold = 20;`); await sleep(2500);
    await page.evaluate(async () => (await import('/src/audio/SoundEngine.ts')).Sound.unlock()); await sleep(1500); const theme = await lvl(4); await shot('bard-1-vybor');
    await S('Encounter', "(s.choose('bard', 1), 1)"); await sleep(3500); await shot('bard-2-pesnya');
    ok(!!(await song()), 'у барда звучит песня'); const sl = await lvl(6); console.log('     уровень: тема', theme.toFixed(4), 'песня', sl.toFixed(4)); ok(sl > theme * 0.5 && sl < theme * 2.2, 'громкость песни рядом с музыкой игры');
    await press('Дальше', 1500); await scene('Walk'); ok((await song()) === null, 'после «Дальше» песня уходит');
    await start('Title', "window.__save.profile.songs = ['koza','sapogi','kum','versty','parom','kolybel','bashnya'];"); await sleep(1500);
    await page.evaluate(async () => { const m = await import('/src/ui/diary.ts'); m.openDiary(window.__game.scene.getScene('Title')); }); await sleep(700);
    await press('Песни', 500); await press('Кум без шапки', 700); ok((await song()) === 'kum', 'касание включает песню'); await shot('bard-3-pesni');
    await press('Далее', 500); await press('Пепельная башня', 500); ok((await song()) === 'bashnya', 'другая песня сменяет первую'); await shot('bard-4-grustnye');
    await press('Закрыть', 500); ok((await song()) === null, 'дневник закрыт - песня смолкла');
  }
  console.log(bad ? `ошибок: ${bad}` : 'всё хорошо');
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
