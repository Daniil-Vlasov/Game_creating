/* Память за весь забег: по всем точкам Прогулка -> Бой/Событие, сколько весят картинки (холст + видеопамять), движок и сколько чего осталось.
 * NODE_PATH=$(npm root -g) node scripts/playtest/memory.cjs [--only=915x412] [--dpr=2.6] [--from=0] [--to=23] */
const { chromium } = require('playwright');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), [w, h] = opt('only', '915x412').split('x').map(Number);
(async () => {
  const b = await chromium.launch({ args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  const page = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  let bad = 0; page.on('pageerror', (e) => { bad++; console.log('pageerror', e.stack); });
  await page.goto(`http://localhost:${(process.argv.find((a) => a.startsWith('--port=')) || '--port=5231').slice(7)}/?adapt=0`); await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await sleep(800);
  const stat = () => page.evaluate(() => { if (window.gc) window.gc(); const g = window.__game, by = {}; let mb = 0, n = 0; for (const [k, t] of Object.entries(g.textures.list)) for (const s of t.source) { const v = (s.width * s.height * 4) / 1e6; mb += v; n++; const p = k.replace(/[-_.:]?\d.*$/, '').slice(0, 22); by[p] = (by[p] || 0) + v; }
    return { mb: Math.round(mb), n, heap: Math.round(performance.memory.usedJSHeapSize / 1e6), gl: g.renderer.glTextureWrappers ? g.renderer.glTextureWrappers.length : 0, top: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ') }; });
  let peak = 0; const log = async (t) => { const s = await stat(); peak = Math.max(peak, s.mb); console.log(`${t.padEnd(16)} картинки ${s.mb} МБ (${s.n} шт, gl ${s.gl}), куча ${s.heap} МБ | ${s.top}`); };
  await log('главный экран');
  const go = async (key, f) => { await page.evaluate(([key, f]) => { const g = window.__run; new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key); }, [key, f]); await page.waitForFunction((k) => window.__game.scene.isActive(k), key, { timeout: 30000 }); await sleep(500); };
  await page.evaluate(() => window.__run.reset());
  for (let i = Number(opt('from', 0)); i <= Number(opt("to", 23)); i++) {
    const t = await page.evaluate(async (i) => { const r = await import('/src/core/data.ts'); const l = r.ROUTE_LAYERS[i], k = Math.max(0, l.findIndex((n) => n.type === 'enemy')); return [l[k].type, k, r.ROUTE_PLACES.min[i]]; }, i);
    const set = `g.node=${i};g.choice=${t[1]};g.place=${t[2]};g.prevPlace=${t[2]};g.eventDone=false;g.surprised=['a','b','c'];`;
    await go('Walk', set); if (t[0] === 'enemy') { await go('Battle', set); await go('Shop', set); } else if (t[0] === 'event') await go('Encounter', set);
    await log(`точка ${i + 1} ${t[0]}`);
  }
  console.log(`пик ${peak} МБ, ошибок ${bad}`); await b.close();
})();
