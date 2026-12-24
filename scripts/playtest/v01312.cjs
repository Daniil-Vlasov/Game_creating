/* v0.13.12: развилки 5 и 8 с особенностью врага, гость с ценой, золото за Ярость.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v01312.cjs --only=915x412|1280x800 */
const { chromium } = require('playwright'); const path = require('path');
const id = (process.argv.find((a) => a.startsWith('--only=')) || '--only=915x412').slice(7), [w, h] = id.split('x').map(Number);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const b = await chromium.launch(), page = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const scene = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k, { timeout: 30000 }), shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-01312-${n}.png`) });
  const texts = () => page.evaluate(() => { const out = []; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text') out.push(o.text.replace(/\u00a0/g, ' ')); (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true)[0].children.list.forEach(walk); return out; });
  const start = async (key, f) => { await page.evaluate(([key, f]) => { const g = window.__run; g.reset(); new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key); }, [key, f]); await sleep(300); await scene(key); await sleep(900); };
  await page.goto(`http://localhost:5231/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(700);
  for (const [node, prev, n, place] of [[4, 0, 3, 3], [7, 0, 2, 6], [8, 0, 3, 6], [12, 0, 2, 8]]) {
    await start('Walk', `g.node=${node}; g.prevChoice=${prev}; g.place=${place}; g.runSeed=7717; g.surprised=['a','b','c']; g.surpriseNode=${node};`);
    ok(await page.evaluate(() => window.__run.options.length) === n, `слой ${node}: путей ${n}`);
    await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); (s.openFork || s.showFork || s.fork).call(s); }); await sleep(800); await shot(`fork${node}`);
  }
  await start('Walk', 'g.node=7; g.prevChoice=0; g.gold=20; g.place=6;');
  await page.evaluate(async () => { const m = await import('/src/core/data.ts'), v = await import('/src/ui/surpriseView.ts'); const def = (await import('/src/data/surprises.json')).events.find((x) => x.id === 'toll'); window.__sv = Object.keys(v); const f = v.openSurprise || v.showSurprise || Object.values(v).find((x) => typeof x === 'function'); f(window.__game.scene.getScene('Walk'), { def, grab: -1 }, () => {}, () => {}); });
  await sleep(1200); await shot('toll'); const t = await texts(); ok(t.includes('Заплатить (2-6 зол.)'), 'цена пошлины'); ok(t.some((x) => x.includes('штраф 7-12')), 'цена отказа');
  await start('Battle', 'g.node=4; g.choice=0; g.gold=20; g.place=3;'); await sleep(2600);
  await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.rage = 16; s.b.enemy.hp = 0; s.goldPanel = s.goldPanel.bind(s); (s.onVictory || s.victory || s.win).call(s); }); await sleep(4200); await shot('gold');
  const g = await texts(); ok(g.includes('Ярость врага +16'), 'строка Ярости'); ok(g.includes('+4'), 'четыре монеты');
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await b.close(); process.exit(bad ? 1 : 0);
})();
