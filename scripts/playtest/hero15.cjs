/* 0.15: герой со спины мелкой кистью - бой (фонарь горит и пуст), падение, ворота, кузница.
 * NODE_PATH=$(npm root -g) node scripts/playtest/hero15.cjs --only=915x412|1280x800 [--part=fight,fall,gates,forge] [--port=5231] [--dpr=2] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), parts = opt('part', 'fight,fall,gates,forge').split(',');
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 2)), hasTouch: true, isMobile: true })).newPage(); page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-hero-${n}.png`) });
  const go = (key, place, node) => page.evaluate(([key, place, node]) => { const g = window.__run; g.reset(); g.node = node; g.choice = 0; g.gold = 20; g.place = g.prevPlace = place; window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start(key); }, [key, place, node]);
  const size = (key) => page.evaluate((key) => { const i = window.__game.scene.getScene(key).hero; return Math.round(i.displayHeight); }, key);
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await sleep(400);
  const fight = async () => { await sleep(200); await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return window.__game.scene.isActive('Battle') && s.b && !s.busy; }); await sleep(500); };
  if (parts.includes('fight')) { await go('Battle', 1, 2); await fight(); const v = await size('Battle'); ok(v > 210 && v < 226, `бой: высота картинки ${v}`); await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.shieldText.setText('Щит 1234'); }); await shot('fight'); }
  if (parts.includes('fall')) { await go('Battle', 1, 2); await fight(); await page.evaluate(async () => { const s = window.__game.scene.getScene('Battle'), m = await import('/src/ui/fallScene.ts'); s.fallen && s.fallen(); m.playFall(s, { from: { x: 104, y: 260 }, line: 'x' }); }); for (const i of [1, 3, 4, 5]) { await page.waitForFunction((i) => { const g = window.__game; if (!g.scene.getScene('Battle').children.list.some((o) => o.texture && new RegExp(`^hero-fall-.-${i}$`).test(o.texture.key))) return false; g.loop.sleep(); return true; }, i, { polling: 'raf', timeout: 20000 }); await shot(`fall-${i}`); await page.evaluate(() => window.__game.loop.wake()); } await sleep(750); await shot('fall-7'); await sleep(900); await shot('fall-8'); }
  if (parts.includes('gates')) { await go('Gates', 7, 11); await sleep(1500); ok(await page.evaluate(() => window.__game.scene.isActive('Gates')), `ворота: высота ${await size('Gates')}`); await shot('gates'); }
  if (parts.includes('forge')) { await go('Forge', 9, 15); await sleep(1500); ok(await page.evaluate(() => window.__game.scene.isActive('Forge')), `кузница: высота ${await size('Forge')}`); await shot('forge'); }
  await browser.close(); process.exit(bad ? 1 : 0);
})();
