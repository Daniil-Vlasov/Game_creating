/* v0.8 C-C: роуд-муви — прогулка и бой на трёх местах (?node=N), плавная смена места, рывок входа в бой. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.8');
const CASES = [{ n: 2, i: 1 }, { n: 6, i: 1 }, { n: 10, i: 1 }];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__qa && window.__qa.ready());
  await page.waitForTimeout(800);
  const res = [];
  for (const c of CASES) {
    const place = await page.evaluate(({ n, i }) => {
      const r = window.__run;
      r.reset(); r.qaStartAt(n); r.choice = i;
      r.prevPlace = Math.max(0, r.place - 1); // показать смену места
      window.__game.scene.getScenes(true).forEach((s) => s.scene.stop());
      window.__game.scene.start('Walk');
      return r.place;
    }, c);
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(OUT, `places-${place}-walk-fade.png`) });
    await page.waitForTimeout(2200);
    await page.screenshot({ path: path.join(OUT, `places-${place}-walk.png`) });
    // предзагрузка фона боя, как в WalkScene.arrive(), затем замер кадров при входе в бой
    const maxDt = await page.evaluate(async () => {
      const views = await import('/src/ui/views.ts');
      const w = window.__game.scene.getScene('Walk');
      views.preloadBattlePlace(w, window.__run.place, window.__run.darkness, views.BATTLE_TABLE_TOP);
      await new Promise((r) => setTimeout(r, 100));
      const g = window.__game;
      g.scene.getScenes(true).forEach((s) => s.scene.stop());
      g.scene.start('Battle');
      const t0 = performance.now(); let last = t0, mx = 0;
      await new Promise((res) => { const f = () => { const t = performance.now(); mx = Math.max(mx, t - last); last = t; if (t - t0 < 700) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
      return Math.round(mx);
    });
    await page.waitForTimeout(2200);
    await page.screenshot({ path: path.join(OUT, `places-${place}-battle.png`) });
    res.push(`place ${place}: maxFrame ${maxDt}ms`);
  }
  console.log(res.join(' | '), 'errors:', errs.length, errs.join(' | '));
  await b.close();
})();
