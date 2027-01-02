/* Конец забега (0.16.1): портал, отъезды, Асгал, Дор, финал - память картинок и работа процессора на кадр в каждой сцене.
 * NODE_PATH=$(npm root -g) node scripts/playtest/late-load.cjs [--only=915x412] [--set=late|early|end] */
const { chromium } = require('playwright');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), [w, h] = opt('only', '915x412').split('x').map(Number);
(async () => {
  const b = await chromium.launch({ args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] }), page = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage();
  let bad = 0, peak = 0; page.on('pageerror', (e) => { bad++; console.log('pageerror', e.stack); });
  await page.goto('http://localhost:5231/?adapt=0'); await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await sleep(800);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable');
  const met = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  // время логики и отрисовки самой игры, без ожидания видеокарты
  await page.evaluate(() => { const g = window.__game, c = window.__cost = { n: 0, ms: 0, max: 0, long: 0 }, s = g.step.bind(g); g.loop.callback = (...a) => { const t = performance.now(); s(...a); const d = performance.now() - t; c.n++; c.ms += d; c.max = Math.max(c.max, d); if (d > 50) c.long++; }; });
  const at = async (name, key, pre, data, ms = 2600) => {
    await page.evaluate(async ([key, pre, data]) => { if (pre) await new Function('T', 'S', 'g', pre)(await import('/src/core/testRun.ts'), await import('/src/core/save.ts'), window.__run); const c = window.__cost; c.n = c.ms = c.max = c.long = 0; window.__game.scene.getScenes(true).find((s) => s.scene.key !== 'Plate').scene.start(key, data); }, [key, pre, data]);
    await page.waitForFunction((k) => window.__game.scene.isActive(k), key); const first = await page.evaluate(() => Math.round(window.__cost.max)); await sleep(700); await page.evaluate(() => { const c = window.__cost; c.n = c.ms = c.max = c.long = 0; }); await sleep(ms);
    const s = await page.evaluate(() => { if (window.gc) window.gc(); const g = window.__game, c = window.__cost, by = {}; let mb = 0; for (const [k, t] of Object.entries(g.textures.list)) for (const s of t.source) { const v = s.width * s.height * 4 / 1e6, q = k.replace(/[~\d-]+$/, '').split('-').slice(0, 2).join('-'); mb += v; by[q] = (by[q] || 0) + v; } const sc = g.scene.getScenes(true)[0]; return { mb, n: c.n, ms: c.ms / c.n, max: c.max, long: c.long, objs: sc.children.length, tw: sc.tweens.getTweens().length, heap: performance.memory.usedJSHeapSize / 1e6, top: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ') }; });
    peak = Math.max(peak, s.mb); console.log(`${name.padEnd(18)} ${s.mb.toFixed(0)} МБ, вход ${first} мс, куча ${s.heap.toFixed(0)} | кадр ${s.ms.toFixed(1)} мс, худший ${s.max.toFixed(0)}, долгих ${s.long}, кадров ${s.n}, вещей ${s.objs} | ${s.top}`);   };
  const wood = 'T.buildWood(g); g.wood.road=true;', rec = "window.__rec=window.__rec||S.endRun('win',g);";
  if (opt('set', 'late') === 'early') {
    await at('тракт', 'Walk', 'g.reset(); g.node=5; g.surprised=["a","b","c"];'); await at('бой', 'Battle', 'g.node=4; g.choice=0;'); await at('отъезд: дорога', 'Vista', '', { kind: 'road', to: 'Title' }); await at('ворота', 'Gates', 'g.node=12;'); await at('отъезд: Кхарадун', 'Vista', '', { kind: 'deep', to: 'Title' }); await at('Кхарадун', 'Walk', 'g.node=15;'); await at('бой внизу', 'Battle', 'g.node=15; g.choice=0;'); await at('кузница', 'Forge', 'g.node=16;'); await at('главный', 'Title');
  } else if (opt('set', 'late') === 'end') {
    await at('бой с Дором', 'Battle', "T.startFight(g, 'dor', false);", undefined, 4000); await at('финал: дорога', 'Grave', '', { fresh: true }); await at('финал: могила', 'Grave', '', { fresh: true, stage: 'tomb' }, 5000); await at('главный', 'Title');
  } else {
    await at('портал', 'Portal', wood, { demo: true }); await at('отъезд: Асгал', 'Vista', '', { kind: 'wood', to: 'Title' }); await at('карта Асгала', 'Wood', 'T.buildWood(g);');
    for (const who of ['warden', 'nymph', 'stag']) { await at(`поляна ${who}`, 'Glade', `T.startPipe(g, true);`); await at(`бой ${who}`, 'Battle', `T.startFight(g, ${JSON.stringify(who)}, false);`); }
await at('главный', 'Title');
  }
  console.log(`пик ${peak.toFixed(0)} МБ, ошибок ${bad}`); void met; await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
