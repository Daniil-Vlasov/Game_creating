/* Кладбище асгальцев и финал (0.16.0). Кадры - docs/playtest/v0.15/raw. --part=walk,first,later,real
 * NODE_PATH=$(npm root -g) node scripts/playtest/grave.cjs --only=915x412|1280x800 [--part=first] [--dpr=1] */
const { chromium } = require('playwright');
const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), parts = opt('part', 'walk,first,later').split(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.message} ${(e.stack || '').split('\n')[1]}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`);
  await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await sleep(300);
  const shot = (n) => page.screenshot({ path: path.join(__dirname, '../../docs/playtest/v0.15/raw', `${id}-g-${n}.png`) });
  const start = (data) => page.evaluate((data) => { const g = window.__game, s = g.scene.getScenes(true).find((x) => x.scene.key !== 'Plate'); s.scene.start('Grave', data); }, data);
  const stage = (k) => page.waitForFunction((k) => window.__game.scene.isActive('Grave') && (window.__game.scene.getScene('Grave').args.stage || 'walk') === k, k);
  const text = () => page.evaluate(() => { const out = []; const walk = (o) => { if (o.list) o.list.forEach(walk); else if (o.type === 'Text' && o.text.length > 12) out.push(o.text.replace(/\n/g, ' ')); }; window.__game.scene.getScene('Grave').children.list.forEach(walk); return out.join(' '); });
  const speed = (v) => page.evaluate((v) => { const s = window.__game.scene.getScene('Grave'); s.time.timeScale = v; s.tweens.timeScale = v; }, v);
  const tap = () => page.touchscreen.tap(w * 0.3, h * 0.3);
  if (parts.includes('walk')) { await start({ fresh: true }); await stage('walk'); for (const [i, ms] of [1500, 6000, 6500].entries()) { await sleep(ms); await shot(`walk-${i}`); } await stage('tomb'); ok(true, 'дорога дошла до могилы'); }
  for (const kind of ['first', 'later']) if (parts.includes(kind)) {
    await start({ fresh: kind === 'first', stage: 'tomb' }); await stage('tomb'); await sleep(900); await speed(3);
    const seen = new Set(); let n = 0, last = '';
    for (const t0 = Date.now(); Date.now() - t0 < 110000;) {
      if (await page.evaluate(() => window.__game.scene.getScene('Grave').args.stage === 'credits' || !window.__game.scene.isActive('Grave'))) break;
      const now = await text(); if (now && now !== last && now.length > last.length * 0.5) { last = now; if (!seen.has(now)) { seen.add(now); await sleep(250); await shot(`${kind}-${String(n++).padStart(2, '0')}`); } }
      await tap(); await sleep(350);
      if (kind === 'later' || !now) { if (n < 60) await shot(`${kind}-q${n++}`); }
    }
    await stage('credits'); await speed(1); await sleep(4800); await shot(`${kind}-credits`); ok(/Дальше пути/.test(await text()), `${kind}: титры, реплик ${seen.size}`);
    await page.waitForFunction(() => window.__game.scene.isActive('Fights')); ok(true, `${kind}: вышли`);
  }
  if (parts.includes('real')) {
    await page.evaluate(async () => { const T = await import('/src/core/testRun.ts'), S = await import('/src/core/save.ts'), g = window.__run; T.randomSetup(() => 0.3); T.beta.node = 25; T.startBeta(g); if (!g.wood) T.buildWood(g); g.wood.road = true; const record = S.endRun('win', g); window.__game.scene.getScenes(true)[0].scene.start('Glade', { record }); });
    await page.waitForFunction(() => window.__game.scene.isActive('Glade')); for (let i = 0; i < 60 && !(await page.evaluate(() => window.__game.scene.isActive('Grave'))); i++) { await tap(); await sleep(700); }
    await stage('walk'); ok(true, 'с поляны Дора пришли на кладбище');
    for (const k of ['walk', 'tomb', 'credits']) { await stage(k); await sleep(2500); const p = await page.evaluate(() => { const v = window.__vp(), t = window.__game.scene.getScene('Grave').children.list.find((o) => o.text === 'Пропустить'); return [(t.x - v.left) / v.width * innerWidth, (t.y - v.top) / v.height * innerHeight]; }); await page.touchscreen.tap(...p); }
    await page.waitForFunction(() => window.__game.scene.isActive('Result')); await sleep(1500); await shot('result'); ok(true, 'пропуск довел до итогов');
  }
  await browser.close(); console.log(bad ? `FAIL: ${bad}` : 'все хорошо'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
