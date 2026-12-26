/* Артефакты Асгала (0.15.17) на экране: обмен в лавке, календарь на развилке, гнездо, выбор стихии, нарушенное слово, глоссарий.
 * NODE_PATH=$(npm root -g) node scripts/playtest/arts17.cjs --only=915x412|1280x800 [--port=5231] */
const { chromium } = require('playwright'); const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); }, OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw');
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: w > 1000 ? 1 : 2 })).newPage();
  p.setDefaultTimeout(20000); p.on('pageerror', (e) => ok(false, e.stack));
  const tap = async (x, y, ms = 250) => { const q = await p.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await p.touchscreen.tap(...q); await sleep(ms); };
  const texts = () => p.evaluate(() => { const out = []; const walk = (o, cam) => { if (!o.visible) return; if (o.type === 'Text' && o.text) { const b = o.getBounds(); out.push([o.text, b.centerX - (o.scrollFactorX ? cam.scrollX : 0), b.centerY]); } (o.list || []).forEach((c) => walk(c, cam)); }; window.__game.scene.getScenes(true).forEach((s) => s.children.list.forEach((o) => walk(o, s.cameras.main))); return out; });
  const find = async (t) => (await texts()).filter((x) => x[0].startsWith(t)).pop(), press = async (t) => { for (let i = 0; i < 40; i++) { const q = await find(t); if (q) return tap(q[1], q[2], 400); await sleep(150); } ok(false, `нет кнопки «${t}»`); };
  const shot = async (n) => { await sleep(150); await p.screenshot({ path: path.join(OUT, `${id}-arts17-${n}.png`) }); };
  const go = async (k, f) => { await p.evaluate(async ([k, f]) => { const g = window.__run; new Function('g', 'A', f)(g, (l) => l.split(' ').map((id) => window.__S.find((s) => s.id === id))); window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start(k); }, [k, f]); await p.waitForFunction((k) => window.__game.scene.isActive(k), k); await sleep(1100); };
  await p.goto(`http://localhost:${opt('port', '5231')}/?test=gates&adapt=0`); await p.waitForFunction(() => window.__game && window.__run && window.__game.scene.isActive('Title')); await sleep(500);
  await p.evaluate(async () => { window.__S = (await import('/src/core/data.ts')).SPELLS; });
  const run = (f) => p.evaluate((f) => new Function('g', `return ${f}`)(window.__run), f);

  // обмен в лавке: на тракте и у автомата
  for (const [n, node, pl] of [['shop', 5, 4], ['shop-deep', 14, 8]]) {
    await go('Shop', `g.reset(); g.node = ${node}; g.place = g.prevPlace = ${pl}; g.gold = 40; g.spells = A('mutePact keeperWord flintSpark'); g.packsNode = -1;`); await shot(n);
    if (node === 14) continue;
    await press('Обмен без слов'); await shot('swap'); const row = await p.evaluate(async () => (await import('/src/visual/textures.ts')).SLOT + 6); await tap(320 + (2 - 2) * row, 0 + (await find('Коснись артефакта'))[2] + 45); await shot('swap-item'); await press('Обменять'); await sleep(500); await shot('swapped');
    ok(await run(`g.spells[2].rarity === 'common' && g.spells[2].id !== 'flintSpark' && !g.canTrade`), 'артефакт обменян на другой обычный'); ok(!(await find('Обмен без слов')), 'второго обмена нет');
    // продажа нарушает слово
    await tap(320, 303); await press('Продать'); await shot('sell-ask'); ok(await run('!g.spoiled.length'), 'сначала спросили'); await press('Нарушить'); await sleep(400); await shot('sold'); ok(await run(`g.spoiled[0] === 'keeperWord' && g.spells.length === 2`), 'слово нарушено, вещь почернела');
    await tap(320 - row, 303); await shot('spoiled-item'); await tap(20, 380);
  }
  // календарь на развилке
  for (const [n, node] of [['fork', 4], ['fork2', 8]]) { await go('Walk', `g.reset(); g.node = ${node}; g.fought = true; g.choice = -1; g.surpriseNode = -1; g.spells = A('strangeCalendar');`); await p.evaluate(() => window.__game.scene.getScene('Walk').openFork()); await sleep(700); await shot(n); ok(!!(await find('Дальше')), 'видно, что дальше'); }
  // гнездо
  await go('Walk', `g.reset(); g.node = 5; g.spells = A('hatNest'); g.memory.hatNest = 4; g.choice = 0; g.advance();`); await sleep(4200); await shot('nest'); ok(await run('!!g.offer && !!g.offer.nest'), 'в гнезде пак');
  // выбор стихии и бой: играть ее - нарушить слово
  await go('Battle', `g.reset(); g.node = 4; g.choice = 1; g.hp = 60; g.spells = A('elementHush windPact laterPain yesterRain');`); await shot('element'); ok(!!(await find('От какой стихии')), 'спросили стихию'); await tap(30, 200); ok(!!(await find('От какой стихии')), 'мимо окна не закрыть'); await press('Вода');
  for (let i = 0; i < 80; i++) { if (await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy && s.hand.length === s.b.hand.length; })) break; await tap(320, 200, 150); }
  ok(await run(`g.vowEl === 'water'`), 'стихия выбрана'); await tap(...(await p.evaluate(() => { const s = window.__game.scene.getScene('Battle').slots[0]; return [s.x, s.y]; }))); await shot('element-item'); await press('Закрыть');
  await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'), b = s.b; b.enemy.hp = b.enemy.maxHp = 9e6; b.hand.forEach((c, i) => { c.element = ['fire', 'water', 'earth', 'air'][i % 4]; }); s.scene.start; });
  await p.evaluate(() => void window.__game.scene.getScene('Battle').onSkip()); await sleep(400); await shot('skip-ask'); await press('Сдержать'); ok(await run('!g.spoiled.length'), 'пропуск отменен');
  const uids = await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'), w = s.b.hand.find((c) => c.element === 'water'); s.selected.add(w.uid); s.updatePreview(); return 1; }); void uids; await sleep(300); await shot('element-warn'); ok(!!(await find('Нарушит слово')), 'прогноз предупреждает');
  await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.selected.clear(); void s.onSkip(true); }); await sleep(900); await shot('broken'); ok(await run(`g.spoiled.includes('windPact') && !g.spoiled.includes('elementHush')`), 'пропуск нарушил слово');
  // глоссарий: условие Асгала скрыто, пока там не был
  for (const [n, f, want] of [['gloss-hidden', '', 'Откроется дальше'], ['gloss-open', 'window.__was = 1;', 'Как открыть']]) {
    await go('Title', `g.reset(); ${f}`); const pg = await p.evaluate(async () => { const { openGlossary } = await import('/src/ui/glossary.ts'); const sv = await import('/src/core/save.ts'); if (sv.profile.open.length > 60) sv.profile.open.length = 50; if (window.__was) sv.profile.deeds['w:art:meadow'] = 1; openGlossary(window.__game.scene.getScene('Title'), () => {}); return 1; }); void pg; await sleep(500); const tab = (await texts()).find((x) => x[0] === 'Артефакты'); await tap(tab[1], tab[2], 400); await press('Далее'); await press('Далее');
    const pos = await p.evaluate(async () => { const d = await import('/src/core/data.ts'), P = (await import('/src/ui/spread.ts')).PAGE; const O = Object.keys(d.RARITIES), l = [...d.SPELLS].sort((a, b) => O.indexOf(a.rarity) - O.indexOf(b.rarity)); return { i: l.findIndex((s) => s.id === 'heldSnow'), lx: P.lx, y: P.y }; }); console.log('     ', JSON.stringify(pos)); await tap(pos.lx + 21 + (pos.i % 6) * 43, pos.y + 20 + Math.floor((pos.i % 36) / 6) * 43, 300); await shot(n); ok(!!(await find(want)), `глоссарий: ${want}`);
  }
  await b.close(); console.log(bad ? `ошибок ${bad}` : 'все хорошо'); process.exit(bad ? 1 : 0);
})();
