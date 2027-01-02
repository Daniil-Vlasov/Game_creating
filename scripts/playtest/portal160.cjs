/* За троном: король засыпает, пещерный переход, портал. Кадры и куда ведет сцена.
 * NODE_PATH=$(npm root -g) node scripts/playtest/portal160.cjs --only=915x412|1280x800 [--part=king|portal|wood] [--port=5231] */
const { chromium } = require('playwright'); const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0;
const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); }, OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw');
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: w > 1000 ? 1 : 2 })).newPage(); p.setDefaultTimeout(30000); p.on('pageerror', (e) => ok(false, e.stack));
  const tap = async (x, y) => { const q = await p.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await p.touchscreen.tap(...q); };
  const shot = (n) => p.screenshot({ path: path.join(OUT, `${id}-160-${n}.png`) }), scene = (k) => p.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k);
  await p.goto(`http://localhost:${opt('port', '5231')}/?test=fights&adapt=0`); await scene('Fights'); await sleep(500);
  if (opt('part', 'king,portal').includes('king')) {
    await p.evaluate(() => { const s = window.__game.scene.getScene('Fights'); s.scene.start('Portal', { demo: true }); }); await scene('Portal');
    await p.evaluate(async () => { const s = window.__game.scene.getScene('Portal'); s.stop = null; const m = await import('/src/ui/bossDeath.ts'), img = s.add.image(420, 180, 'enemy-snuffer-1').setOrigin(0.5, 1); window.__done = false; m.kingLeaves(s, img, 1, true).then(() => { window.__done = true; }); });
    for (let i = 0; i < 9; i++) { await sleep(1500); if (i > 2) await shot(`king-${i}`); if (await p.evaluate(() => window.__done)) break; } await p.waitForFunction(() => window.__done); ok(true, 'король заснул');
    await p.evaluate(() => window.__game.scene.getScene('Portal').scene.start('Fights')); await scene('Fights'); await sleep(400);
  }
  if (opt('part', 'king,portal').includes('portal')) {
    const ms = await p.evaluate(() => new Promise((r) => { const g = window.__game, t = performance.now(); g.scene.getScene('Fights').scene.start('Portal', { demo: true }); const f = () => (g.scene.isActive('Portal') ? r(Math.round(performance.now() - t)) : requestAnimationFrame(f)); f(); })); console.log('     вход в сцену, мс', ms);
    await sleep(1500); await shot('walk-0'); await sleep(3500); await shot('walk-1'); await tap(320, 200);
    if (opt('part', '').includes('keeper')) { await p.waitForFunction(() => window.__game.scene.getScene('Portal').children.list.some((o) => o.texture && o.texture.key === 'portal-keeper')); const until = Date.now() + 42000; let k = 0; while (Date.now() < until && !(await p.evaluate(() => window.__game.scene.getScene('Portal').children.list.some((o) => o.type === 'Container' && o.y === 24 && o.alpha > 0)))) { await sleep(1300); await shot(`keeper-${String(k++).padStart(2, '0')}`); } ok(k > 8, `страж говорил, кадров ${k}`); ok(await p.evaluate(() => window.__game.scene.getScene('Portal').children.list.filter((o) => o.texture && o.texture.key === 'portal-leaf').length) >= 20, 'куча листьев'); } else { await sleep(7000); const q = await p.evaluate(() => { const t = window.__game.scene.getScene('Portal').children.list.find((o) => o.text === 'Пропустить'); return t ? [t.x, t.y] : null; }); if (q) await tap(...q); }
    await p.waitForFunction(() => window.__game.scene.getScene('Portal').children.list.some((o) => o.type === 'Container' && o.y === 24 && o.alpha === 1)); await shot('portal-0'); await tap(320, 24);
    for (let i = 1; i < 9; i++) { await sleep(1250); await shot(`portal-${i}`); } await scene('Fights'); ok(true, 'после портала - список боев');
    ok(await p.evaluate(() => !window.__game.textures.getTextureKeys().some((k) => /^(passage|portal)-/.test(k))), 'картинки портала убраны из памяти');
  }
  if (opt('part', '').includes('wood')) { // обычный забег: за порталом Асгал; /world/: итоги
    for (const [link, to] of [['', 'Wood'], ['world', 'Result']]) {
      await p.goto(`http://localhost:${opt('port', '5231')}/?adapt=0${link && '&test=' + link}`); await scene('Title'); await sleep(500);
      await p.evaluate(async (world) => { const g = window.__run, sv = await import('/src/core/save.ts'); g.reset(); g.qaStartAt(23); g.choice = 0; const record = world ? sv.endRun('win', g) : undefined; if (!world) g.enterWood(); window.__game.scene.getScene('Title').scene.start('Portal', { record }); }, link === 'world');
      await scene('Portal'); const s = setInterval(async () => { const q = await p.evaluate(() => { const t = window.__game.scene.getScene('Portal').children.list.find((o) => o.text === 'Пропустить' && o.alpha > 0.3); return t ? [t.x, t.y] : null; }).catch(() => null); if (q) await tap(...q).catch(() => 0); }, 700); await p.waitForFunction(() => window.__game.scene.getScene('Portal').children.list.some((o) => o.type === 'Container' && o.y === 24 && o.alpha === 1)); await tap(320, 24); await scene(to); clearInterval(s); ok(true, `${link || 'обычный забег'}: за порталом ${to}`);
    }
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
