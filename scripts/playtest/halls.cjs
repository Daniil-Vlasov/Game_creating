/* v0.13.17: пять залов под землей - прогулка (два кадра на зал) и бой.
 * NODE_PATH=$(npm root -g) node scripts/playtest/halls.cjs --only=915x412|1280x800 [--halls=mines,forges,feast,treasury,throne] [--part=walk,fight] [--port=5231] [--dpr=1] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'walk,fight').split(','), [w, h] = id.split('x').map(Number);
const HALLS = { mines: [8, 13], forges: [9, 17], feast: [10, 19], treasury: [11, 21], throne: [12, 22] };
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const scene = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k, { timeout: 20000 });
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-${n}.png`) });
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(500);
  for (const hall of opt('halls', Object.keys(HALLS).join()).split(',')) {
    const [place, node] = HALLS[hall], t0 = Date.now();
    for (const [part, key] of [['walk', 'Walk'], ['fight', 'Battle']]) if (parts.includes(part)) {
      await page.evaluate(([key, place, node]) => { const g = window.__run; g.reset(); g.node = node; g.choice = 0; g.gold = 20; g.place = g.prevPlace = place; window.__game.scene.getScenes(true)[0].scene.start(key); }, [key, place, node]);
      await sleep(150); await scene(key); if (part === 'fight') await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy; }, null, { timeout: 20000 });
      await sleep(900); await shot(`hall-${hall}-${part}`);
      if (part === 'walk') { await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); s.cameras.main.stopFollow(); s.cameras.main.scrollX = 300; if ('heroX' in s) s.heroX = 600; }); await sleep(200); await page.touchscreen.tap(w * 0.7, h * 0.6); await sleep(2600); await shot(`hall-${hall}-walk2`); }
    }
    ok(await page.evaluate((p) => window.__run.place === p, place), `${hall}: ${Date.now() - t0} мс`);
  }
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
