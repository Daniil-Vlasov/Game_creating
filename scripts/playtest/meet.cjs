/* События и гости подземелья (v0.13.3): девять мест, исход с диковинкой, четыре гостя, развилка.
 * NODE_PATH=$(npm root -g) node scripts/playtest/meet.cjs --only=915x412|1280x800 [--base=http://localhost:5231/] [--dpr=1] [--part=places|curio|fork|guests --ids=mole,cook] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 30000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const run = (f) => page.evaluate(`(() => { const g = window.__run; return ${f}; })()`);
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-meet-${n}.png`) });
  const at = (x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]);
  const tapAt = async (x, y, ms = 300) => { const p = await at(x, y); await page.touchscreen.tap(p[0], p[1]); await sleep(ms); };
  const text = (t) => page.evaluate((t) => { let hit = null; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text === t) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); return hit; }, t);
  const press = async (t, ms = 350) => { for (let i = 0; i < 40; i++) { const p = await text(t); if (p) return tapAt(p[0], p[1], ms); await sleep(200); } ok(false, `нет «${t}»`); };
  await page.goto(`${opt('base', `http://localhost:${opt('port', '5231')}/`)}?test=gates&adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(500);
  const part = opt('part', 'places,curio,fork,guests'), only = opt('ids', '').split(',').filter(Boolean), pick = (l) => l.filter((x) => !only.length || only.includes(x));
  const start = (sc) => page.evaluate((sc) => window.__game.scene.getScenes(true)[0].scene.start(sc), sc);
  if (part.includes('places')) {
    for (const id of pick(['lift', 'cart', 'scales', 'lake', 'tomb', 'tablets', 'smelter', 'rubble', 'bridge'])) {
      const okSeed = await page.evaluate((id) => { const g = window.__run; g.reset(); g.place = 8; g.gold = 30; g.hp = 60; for (let s = 1; s < 400; s++) { g.runSeed = s * 7919; for (g.node = 13; g.node < 23; g.node++) for (const o of g.options) if (g.optionNode(o).id === id) { g.choice = o; return true; } } return false; }, id);
      ok(okSeed, 'есть забег с событием ' + id);
      await start('Encounter'); await scene('Encounter'); await sleep(900); await shot(`place-${id}`);
    }
  }
  if (part.includes('curio')) {
    await page.evaluate(() => { const g = window.__run; g.reset(); g.place = 8; g.gold = 30; g.hp = 60; for (let s = 1; s < 400; s++) { g.runSeed = s * 7919; for (g.node = 13; g.node < 23; g.node++) for (const o of g.options) if (g.optionNode(o).id === 'bridge') { g.choice = o; return; } } });
    // у моста на время проверки оставлен один исход - диковинка
    await start('Encounter'); await scene('Encounter'); await sleep(700);
    await page.evaluate(async () => { const { eventById } = await import('/src/core/data.ts'); eventById('bridge').options[1].outcomes.splice(0, 2); });
    await press('Перейти по цепи, мешок не трогать', 3800);
    ok(await run('g.curios.length') === 1, 'событие дало диковинку'); await shot('curio');
  }
  if (part.includes('fork')) {
    await page.evaluate(() => { const g = window.__run; g.reset(); g.place = 8; g.runSeed = 5; g.gold = 30; g.node = 15; g.prevChoice = 1; g.choice = -1; g.surpriseNode = 21; }); await start('Walk'); await scene('Walk'); await sleep(700); await shot('sign'); await tapAt(543, 322, 200); await sleep(5500); await shot('fork'); await page.evaluate(() => { const g = window.__run; g.node = 15; g.prevChoice = 0; g.choice = 0; }); await start('Walk'); await sleep(900); await shot('camp');
  }
  if (part.includes('guests')) {
    for (const id of pick(['thief', 'soldier', 'guard', 'monk', 'collector', 'coffins', 'wake', 'healer', 'surveyor', 'stew', 'convict', 'squire'])) {
      const found = await page.evaluate(async (id) => {
        const { surpriseNow } = await import('/src/core/surprise.ts'), { SPELLS: S } = await import('/src/core/data.ts'), DEEP = ['surveyor', 'stew', 'convict', 'squire']; const g = window.__run; g.reset(); g.place = 8; g.gold = 20; g.hp = 60; g.choice = 0; g.prevChoice = 0;
        for (let s = 1; s < 6000; s++) { g.runSeed = s * 7919; g.node = DEEP.includes(id) ? 14 + (s % 9) : 2 + (s % 9); g.prevChoice = s % 3; g.place = DEEP.includes(id) ? ({ squire: 9, stew: 10, surveyor: 11 })[id] || 8 : 3; g.spells = [S[0]]; const n = surpriseNow(g); if (n && n.def.id === id) return true; } return false;
      }, id);
      ok(found, 'встреча: ' + id); if (opt('met', '')) await page.evaluate(async ([id, k]) => { const { profile } = await import('/src/core/save.ts'); profile.met[id] = k; }, [id, Number(opt('met', '0'))]); await start('Walk'); await scene('Walk');
      await sleep(700); await tapAt(543, 322, 200); // касание отправляет героя в путь
      const open = () => page.evaluate(() => window.__game.scene.getScene('Walk').children.list.some((o) => o.depth === 700));
      if (opt("walk", "")) { for (let k = 0; k < 60 && !(await page.evaluate(() => window.__game.scene.getScene('Walk').guest || (window.__game.scene.getScene('Walk').standing && window.__game.scene.getScene('Walk').hero.x > window.__game.scene.getScene('Walk').surpriseX - 45))); k++) await sleep(60); await sleep(Number(opt('walk', 0))); await shot(`stand-${id}`); } let seen = false; for (let k = 0; k < 40 && !(seen = await open()); k++) await sleep(200); ok(seen, 'окно гостя открылось');
      await sleep(700); await shot(`guest-${id}`);
    }
    if (pick(['squire']).length) { await press('Отстегнуть тесный ремень', 900); await shot('guest-out'); await press('Дальше', 500); }
  }
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
