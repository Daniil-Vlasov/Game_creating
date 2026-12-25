/* 0.14.9: костер перед Личом. Развилка 11-й точки после боя на 10-й (два врага и костер) и после костра (только бой).
 * NODE_PATH=$(npm root -g) node scripts/playtest/fork11.cjs --only=915x412|1280x800 [--port=5231] */
const { chromium } = require('playwright'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const b = await chromium.launch(), page = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w > 1000 ? 1 : 2, hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, e.stack));
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0`); await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title'), null, { timeout: 40000 }); await sleep(900);
  for (const [name, choice, camps] of [['fight', 2, 1], ['camp', 0, 0]]) {
    const kinds = await page.evaluate((choice) => { const g = window.__run; g.reset(); g.node = 9; g.place = 7; g.choice = choice; g.hp = 45; g.advance(); window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start('Walk'); return g.options.map((i) => g.optionNode(i).type); }, choice);
    ok(kinds.filter((k) => k === 'campfire').length === camps, `${name}: ${kinds.join(', ')}`);
    await page.waitForFunction(() => window.__game.scene.isActive('Walk'), null, { timeout: 40000 }); await sleep(2500);
    await page.evaluate(() => window.__game.scene.getScene('Walk').openFork()); await sleep(2500);
    await page.screenshot({ path: path.resolve(__dirname, `../../docs/playtest/v0.14/raw/${id}-fork11-${name}.png`) });
  }
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await b.close(); process.exit(bad ? 1 : 0);
})();
