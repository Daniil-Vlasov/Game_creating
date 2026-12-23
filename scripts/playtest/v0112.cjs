/* v0.11.2: серия ударов в Щит, Туман в Защите, глаз пака, перетаскивание артефактов, драка с жилкой, места у воды.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0112.cjs --only=915x412|1280x800 --part=series,fog,eye,drag,brawl,river [--port=5231] [--dpr=2] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.11/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'series,fog,eye,drag,brawl,river').split(','), port = opt('port', '5231');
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
  const cdp = await page.context().newCDPSession(page);
  const drag = async (a, b) => { const t = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] }); await t('touchStart', a); await sleep(80); for (let i = 1; i <= 10; i++) { await t('touchMove', [a[0] + (b[0] - a[0]) * i / 10, a[1] + (b[1] - a[1]) * i / 10]); await sleep(40); } await shot('drag-v-puti'); await t('touchEnd'); await sleep(500); };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-0112-${n}.png`) });
  const start = async (key, f, data) => { await page.evaluate(([key, f, data]) => { const g = window.__run; g.reset(); new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key, data); }, [key, f, data]); await scene(key); };
  const turn = () => wait(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy && s.sys.isActive(); });
  const has = (p) => parts.includes(p);
  await page.goto(`http://localhost:${port}/?adapt=0`); await scene('Title'); await sleep(900);
  const spells = (ids) => page.evaluate(async (ids) => { const { SPELLS } = await import('/src/core/data.ts'); window.__run.spells = ids.map((i) => SPELLS.find((s) => s.id === i)); }, ids);
  const SKIP = '[s.skipBtn.x, s.skipBtn.y]';
  if (has('series')) {
    await start('Battle', "g.node=5;g.choice=0;g.prevChoice=0;");
    await turn();
    for (const [sh, hits, v, speed] of [[700, 3, 194, 0], [300, 3, 194, 1], [230, 2, 225, 0], [0, 3, 60, 0]]) {
      await page.evaluate(([sh, hits, v]) => {
        const s = window.__game.scene.getScene('Battle'), b = s.b; window.__log = []; b.fog = 0;
        if (!s.__w) { s.__w = 1; const c = s.seriesCaption.bind(s); s.seriesCaption = (t, k) => { if (t) window.__log.push(t); c(t, k); }; const f = s.texts.float.bind(s.texts); s.texts.float = (x, y, t, ...r) => { window.__log.push(String(t)); return f(x, y, t, ...r); }; }
        b.hero.maxHp = 1000; b.hero.hp = 1000; b.heroShield = sh; s.shownShield = sh; b.rnd = () => 0.99;
        const a = { type: 'multi', value: v, hits }; Object.defineProperty(b.enemy, 'intent', { configurable: true, get: () => a, set() {} }); b.enemy.buff = 0; b.enemy.rage = 0; b.phase = 'def'; s.refreshUi();
      }, [sh, hits, v]);
      const p = await at('Battle', SKIP);
      await page.touchscreen.tap(p[0], p[1]);
      if (speed) { await sleep(250); await tap(p, 0); }
      let n = 0;
      for (let i = 0; i < 90; i++) { const l = await page.evaluate(() => window.__log.filter((t) => t.startsWith('Удар ')).length); if (l > n) { n = l; await sleep(230); if (sh === 700) await shot(`serija-${n}`); } if (await page.evaluate(() => window.__log.some((t) => /^(В Щит|Все )/.test(t)))) { await sleep(250); await shot(`serija-itog-${sh}`); break; } await sleep(30); }
      await turn();
      const r = await S('Battle', '({ log: window.__log, hp: s.b.hero.hp })');
      const dmg = Number((r.log.find((t) => /прош/.test(t)) || '').match(/(\d+)$/)?.[1] || 0);
      ok(r.log.filter((t) => t.startsWith('Удар ')).length === hits, `Щит ${sh}, ${hits}×${v}${speed ? ', ускорение' : ''}: показаны все ${hits} удара`);
      ok(1000 - r.hp === dmg, `HP снято ${1000 - r.hp}, в итоге серии ${dmg}`); console.log('    ', r.log.join(' | '));
    }
  }
  if (has('fog')) {
    await start('Battle', "g.node=2;g.choice=0;g.prevChoice=0;g.deck.forEach((c, i) => { c.element = i % 2 ? 'fire' : 'water'; });"); await turn();
    await page.evaluate((multi) => { const s = window.__game.scene.getScene('Battle'), b = s.b; b.phase = 'def'; b.rnd = () => 0; const a = multi ? { type: 'multi', value: 90, hits: 3 } : { type: 'attack', value: 90 }; Object.defineProperty(b.enemy, 'intent', { configurable: true, get: () => a, set() {} }); s.refreshUi(); }, opt('multi', '') === '1');
    const cards = await S('Battle', "['fire', 'water'].map((e) => s.b.hand.filter((c) => c.element === e).sort((a, b) => a.power - b.power)[0].uid)");
    for (const u of cards) await tap(await at('Battle', `(() => { const v = s.hand.find((q) => q.card.uid === ${u}); return [v.x, v.y]; })()`));
    await tap(await at('Battle', '[s.confirmBtn.x, s.confirmBtn.y]'), 0);
    for (let i = 0; i < 120 && !(await S('Battle', 's.mist.length > 0')); i++) await sleep(60);
    await sleep(650); ok(await S('Battle', 's.mist.length > 0'), 'туман стоит вокруг героя'); await shot('tuman-1'); await sleep(500); await shot('tuman-2');
    await turn(); ok(await S('Battle', 's.mist.length === 0'), 'после хода врага туман рассеялся');
  }
  if (has('eye')) {
    await spells([]); await start('Shop', 'g.node=3;g.gold=90;'); await spells(['fullCup', 'livingWater', 'dewLeaf']); await S('Shop', 's.renderAll()'); await sleep(600);
    await tap(await at('Shop', '[112, 214]'), 300);
    const face = () => page.evaluate(() => { const s = window.__game.scene.getScene('Shop'); return s.children.list.filter((o) => o.depth === 506 && o.visible).length; });
    for (let i = 0; i < 40 && !(await face()); i++) { await tap(await at('Shop', '[320, 60]'), 250); }
    await sleep(500); await shot('glaz-1-pak');
    const eye = await at('Shop', '[274, 338]'); await tap(eye); await shot('glaz-2-skryt'); await tap(await page.evaluate(() => { const v = window.__vp(), i = window.__game.scene.getScene('Shop').children.list.find((o) => o.texture?.key === 'icon-deck'); return [(v.originX + v.zoom * i.x) / v.dpr, (v.originY + v.zoom * i.y) / v.dpr]; })); await shot('glaz-6-runy'); await tap(await at('Shop', '[8, 200]'), 300); ok(await S('Shop', "s.data.get('peek') === true"), 'пак скрыт целиком');
    const gold = await S('Shop', 'g.gold'); await tap(await at('Shop', '[563, 370]'), 300); await tap(await at('Shop', '[320, 214]'), 200); await shot('glaz-3-nelzja');
    ok((await S('Shop', 'g.gold')) === gold && (await page.evaluate(() => window.__game.scene.isActive('Shop'))), 'сквозь пак нельзя купить и уйти');
    await sleep(900); await tap(await at('Shop', '[s.spellRow.slotX(0), 303]'), 400); await shot('glaz-4-artefakt'); await tap(await at('Shop', '[20, 200]'), 300);
    await tap(eye); ok(await S('Shop', "s.data.get('peek') === false"), 'пак вернулся'); await shot('glaz-5-snova');
  }
  if (has('drag')) {
    const order = () => S(k, 'g.spells.map((x) => x.id).join()');
    let k = 'Shop'; await start('Shop', 'g.node=3;g.gold=20;'); await spells(['fullCup', 'livingWater', 'dewLeaf']); await S('Shop', 's.renderAll()'); await sleep(500);
    await drag(await at(k, '[s.spellRow.slotX(0), 303]'), await at(k, '[s.spellRow.slotX(2) + 4, 300]')); eq(await order(), 'livingWater,dewLeaf,fullCup', 'лавка');
    k = 'Battle'; await start('Battle', "g.node=2;g.choice=0;g.prevChoice=0;"); await spells(['fullCup', 'livingWater', 'dewLeaf']); await S(k, 's.scene.restart()'); await sleep(500); await turn();
    await drag(await at(k, '[s.spellRow.slotX(2), 52]'), await at(k, '[s.spellRow.slotX(0), 52]')); eq(await order(), 'dewLeaf,fullCup,livingWater', 'бой');
    await tap(await at(k, '[s.spellRow.slotX(1), 52]')); await shot('drag-okno'); 
    k = 'Walk'; await start('Walk', 'g.node=3;g.prevChoice=0;'); await spells(['fullCup', 'livingWater', 'dewLeaf']); await sleep(2500);
    await page.evaluate(async () => { const { openBag } = await import('/src/ui/bagOverlay.ts'); openBag(window.__game.scene.getScene('Walk')); }); await sleep(400);
    const y = 204 - 88 + 50 + 20 + 8; await drag(await at(k, `[320 - 2 * 46, ${y}]`), await at(k, `[320 - 46, ${y}]`)); console.log('сумка:', await order()); await shot('drag-sumka');
  }
  function eq(a, b, what) { ok(a === b, `${what}: ${a}`); }
  if (has('brawl')) {
    await start('Poker', 'g.gold=12;g.hp=80;', { table: 'wagoner', eventId: 'tavern', optionIndex: 1 }); await sleep(900);
    const find = (text) => page.evaluate((text) => { let hit = null; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(text)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScene('Poker').children.list.forEach(walk); if (!hit) return null; const v = window.__vp(); return [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; }, text);
    const press = async (t) => { for (let i = 0; i < 60; i++) { const p = await find(t); if (p) return tap(p, 400); await sleep(250); } ok(false, `нет «${t}»`); };
    await press('Сесть'); for (let i = 0; i < 80 && !(await S('Poker', '!!(s.h && s.h.toAct === 0 && !s.skip.visible)')); i++) await sleep(250);
    await press('Фолд'); await wait(() => { const s = window.__game.scene.getScene('Poker'); return !s.v.hand; }); await sleep(500);
    await S('Poker', '(() => { const v = s.v; v.stacks[1] += v.stacks[2]; v.stacks[2] = 0; v.trophies = [v.opps[1]]; v.rage = 5; v.ended = null; s.dStack = v.stacks.slice(); s.drawAll(); })()');
    await press('Еще раздача'); await sleep(2200); await shot('draka-zhilka');
    await S('Poker', '(() => { s.time.removeAllEvents(); s.clearRow(); })()');
    await S('Poker', 's.startBrawl(2)'); await sleep(900); await shot('draka-nachalo');
    ok(!!(await find('Бросить кубик')), 'драка: бросок кубика');
  }
  if (has('river')) {
    for (const ev of ['tavern_ferry', 'bard', 'ford']) {
      await page.evaluate(async (ev) => { const { ROUTE_LAYERS } = await import('/src/core/data.ts'); ROUTE_LAYERS[4].forEach((n) => { n.type = 'event'; n.id = ev; delete n.elite; }); }, ev);
      await start('Walk', 'g.node=4;g.prevChoice=0;g.choice=0;g.place=0;'); await sleep(700);
      await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); s.hero.x = s.stopX; s.followHero(true); }); await sleep(900); await shot(`reka-${ev}`);
    }
  }
  console.log(bad ? `ошибок: ${bad}` : 'всё хорошо');
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
