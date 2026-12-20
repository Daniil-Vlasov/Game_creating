/* v0.8 ui: анимации событий. node events-v08.cjs [base] [prefix]
   ENV CASES="crows:1:6,smith:0:5" — событие:опция:грань; SHOTS="ms:name,..." кадры после броска. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
const PREFIX = process.argv[3] || 'ui-ev';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.8');
const CASES = (process.env.CASES || 'crows:1:6').split(',').map((s) => s.split(':'));
const NODE = Number(process.env.NODE_N || 3);
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
  if (process.env.HP) await page.addInitScript((hp) => { window.__HP0 = hp; }, Number(process.env.HP));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__qa && window.__qa.ready());
  await page.waitForTimeout(800);
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${PREFIX}-${name}.png`) });
  const tap = async (x, y) => { await page.touchscreen.tap(x * 2, y * 2); };
  for (const [id, opt, face] of CASES) {
    await page.evaluate(({ id, n, face }) => {
      const r = window.__run;
      r.qaStartAt(n);
      r.gold = 30;
      if (window.__HP0) r.hp = window.__HP0;
      Object.defineProperty(r, 'current', { configurable: true, get: () => ({ type: 'event', id }) });
      // кубик: rollOption → 1 + floor(rnd*6)
      window.__face = Number(face);
      window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
    }, { id, n: NODE, face });
    await page.waitForTimeout(150);
    await page.evaluate(() => window.__game.scene.start('Encounter'));
    await page.waitForTimeout(450);
    await shot(`${id}-0-open`);
    await page.waitForTimeout(1300);
    await shot(`${id}-1-event`);
    // кнопка опции
    const by = await page.evaluate((opt) => {
      const sc = window.__game.scene.getScene('Encounter');
      const btns = sc.layer.list.filter((o) => o.type === 'Container' && o.input);
      const b = btns[Number(opt)];
      return b ? [b.x, b.y] : null;
    }, opt);
    if (!by) { console.log('no button', id, opt, await page.evaluate(() => { const sc = window.__game.scene.getScene('Encounter'); return [window.__qa.scenes(), sc.layer && sc.layer.list.map((o) => o.type)]; })); continue; }
    await tap(by[0], by[1]);
    await page.waitForTimeout(1400);
    await shot(`${id}-2-preview`);
    await page.evaluate((face) => {
      const orig = Math.random; window.__origRandom = orig;
      Math.random = () => (face - 0.5) / 6;
    }, Number(face));
    const rb = await page.evaluate(() => {
      const sc = window.__game.scene.getScene('Encounter');
      const b = sc.layer.list.filter((o) => o.type === 'Container' && o.input)[0];
      return [b.x, b.y];
    });
    await tap(rb[0], rb[1]);
    await page.evaluate(() => { setTimeout(() => { Math.random = window.__origRandom; }, 30); });
    let t = 0;
    for (const [ms, name] of (process.env.SHOTS || '200:3-air,480:3b-land,1000:4-landed,1500:5-result-a,2300:5-result-b,4500:6-result').split(',').map((s) => s.split(':'))) {
      await page.waitForTimeout(Number(ms) - t); t = Number(ms);
      await shot(`${id}-${name}`);
    }
  }
  console.log('errors:', errs.length, errs.join(' | '));
  await b.close();
})();
