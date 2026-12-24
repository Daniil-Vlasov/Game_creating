/* v0.13.20: война на тракте - у дороги все пять видов, доска указов читается касанием, ни один указ не лезет за лист; погост.
 * NODE_PATH=$(npm root -g) node scripts/playtest/war.cjs --only=915x412|1280x800 [--port=5231] */
const { chromium } = require('playwright'); const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const b = await chromium.launch(), page = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, m.text()); });
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title'), null, { timeout: 30000 }); await sleep(500);
  const seen = new Set();
  for (let seed = 1; seed < 40 && seen.size < 5; seed++) for (let node = 1; node <= 8; node++) {
    const kind = await page.evaluate(async ([seed, node]) => { const { warNow } = await import('/src/core/war.ts'); const g = window.__run; g.reset(); g.runSeed = seed; g.node = node; return warNow(g)?.kind ?? null; }, [seed, node]);
    if (!kind || seen.has(kind)) continue; seen.add(kind);
    await page.evaluate(([node]) => { const g = window.__run; g.choice = 0; g.gold = 20; g.place = g.prevPlace = Math.min(5, node - 1); window.__game.scene.getScenes(true)[0].scene.start('Walk'); }, [node]); await sleep(1300);
    await page.screenshot({ path: path.join(OUT, `${id}-war-${kind}.png`) });
    if (kind === 'notice') {
      const at = await page.evaluate(() => { const v = window.__vp(), c = window.__game.scene.getScene('Walk').cameras.main; return [(v.originX + v.zoom * (300 - c.scrollX)) / v.dpr, (v.originY + v.zoom * 290) / v.dpr]; });
      await page.touchscreen.tap(...at); await sleep(500); await page.screenshot({ path: path.join(OUT, `${id}-war-decree.png`) });
      ok(await page.evaluate(() => window.__game.scene.getScene('Walk').held), 'указ открыт, герой ждет'); await page.touchscreen.tap(w * 0.05, h * 0.6); await sleep(300); ok(await page.evaluate(() => !window.__game.scene.getScene('Walk').held), 'лист закрыт');
    }
  }
  ok(seen.size === 5, `виды у дороги: ${[...seen].join(', ')}`);
  const long = await page.evaluate(async () => { const { DECREES } = await import('/src/core/war.ts'), { openDecree } = await import('/src/ui/decree.ts'); const s = window.__game.scene.getScenes(true)[0], out = []; for (const d of DECREES) { openDecree(s, d, () => {}); const l = s.children.list[s.children.list.length - 1]; if (l.list[3].height > 118) out.push([l.list[3].height, d.text]); l.destroy(); } return out; });
  ok(!long.length, `указы на листе ${JSON.stringify(long)}`);
  await b.close(); console.log(bad ? `ошибок ${bad}` : 'все проверки прошли'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
