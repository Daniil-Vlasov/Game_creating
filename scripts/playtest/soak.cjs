/* Долгая игра: один и тот же бой и прогулка много раз, растет ли память, объекты, слушатели и звук. NODE_PATH=$(npm root -g) node scripts/playtest/soak.cjs [--n=24] */
const { chromium } = require('playwright'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const n = Number((process.argv.find((a) => a.startsWith('--n=')) || '--n=24').slice(4));
(async () => {
  const b = await chromium.launch({ args: ['--enable-precise-memory-info', '--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true })).newPage(); let bad = 0; page.on('pageerror', (e) => { bad++; console.log('pageerror', e.stack); });
  await page.addInitScript(() => { const c = window.__snd = { made: 0, live: 0 }; for (const k of ['OscillatorNode', 'AudioBufferSourceNode']) { const P = window[k].prototype, s = P.start; P.start = function (...a) { c.made++; c.live++; this.addEventListener('ended', () => c.live--); return s.apply(this, a); }; } });
  await page.goto(`http://localhost:${(process.argv.find((a) => a.startsWith('--port=')) || '--port=5231').slice(7)}/?adapt=0`); await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await sleep(600); await page.touchscreen.tap(450, 60); await sleep(300);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable');
  const stat = async (t) => { await page.evaluate(() => window.gc && window.gc()); const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])); const s = await page.evaluate(() => { const g = window.__game, e = (o) => o.eventNames().reduce((a, k) => a + o.listenerCount(k), 0); return { tex: Object.keys(g.textures.list).length, gl: g.renderer.glTextureWrappers.length, ev: [e(g.events), e(g.scale), e(g.textures), e(g.input.events || g.events)], scEv: g.scene.scenes.map((x) => e(x.events)).join('/'), snd: window.__snd }; }); console.log(`${t.padEnd(8)} куча ${(m.JSHeapUsedSize / 1e6).toFixed(1)} МБ, DOM ${m.Nodes}, слушателей ${m.JSEventListeners}, картинок ${s.tex}, gl ${s.gl}, события ${s.ev}, сцены ${s.scEv}, звук жив ${s.snd.live} из ${s.snd.made}`); };
  const go = async (k) => { await page.evaluate((k) => window.__game.scene.getScenes(true)[0].scene.start(k), k); await page.waitForFunction((k) => window.__game.scene.isActive(k), k); await sleep(700); };
  await page.evaluate(() => { const g = window.__run; g.reset(); g.node = 4; g.choice = 0; g.place = 3; g.surprised = ['a', 'b', 'c']; });
  for (let i = 1; i <= n; i++) { await go('Battle'); await go('Walk'); if (i % Math.ceil(n / 6) === 0) await stat(`круг ${i}`); }
  console.log(`ошибок ${bad}`); await b.close();
})();
