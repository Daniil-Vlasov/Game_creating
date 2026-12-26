/* 0.15.6: видно, сколько дал каждый артефакт - число летит к счету, удар растет на глазах; пять рун с перчаткой, соседи.
 * NODE_PATH=$(npm root -g) node scripts/playtest/score156.cjs --only=915x412|1280x800 [--port=5231] */
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw'); fs.mkdirSync(OUT, { recursive: true });
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0`); await page.waitForFunction(() => window.__game && window.__run && window.__game.scene.isActive('Title')); await sleep(500);
  const S = (f, a) => page.evaluate(([f, a]) => new Function('s', 'b', 'a', f)(window.__game.scene.getScene('Battle'), window.__game.scene.getScene('Battle').b, a), [f, a]);
  const tap = async (x, y, ms = 170) => { const p = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await page.touchscreen.tap(...p); await sleep(ms); };
  const idle = async () => { for (let i = 0; i < 200; i++) { if (await S('return b && !s.busy && s.hand && b.phase==="atk" && s.hand.length===b.hand.length').catch(() => false)) return sleep(150); await tap(200, 200, 90); } ok(false, 'бой завис'); };
  await page.evaluate(async () => { const d = await import('/src/core/data.ts'), g = window.__run; g.reset(); while (g.node < 4) g.node++; g.place = g.prevPlace = 4; g.choice = 0; g.spells = ['whetstone', 'chainLinks', 'counterweight', 'sixFinger', 'galeHorn'].map((a) => d.SPELLS.find((s) => s.id === a)); window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start('Battle'); });
  await sleep(400); await page.waitForFunction(() => window.__game.scene.isActive('Battle')); await idle();
  await S('b.enemy.maxHp = b.enemy.hp = 200000; b.enemy.traits = []; b.hand.forEach((c, i) => { c.element = ["fire", "air", "fire", "earth", "air", "water"][i % 6]; c.rank = 1; c.power = 6; }); s.refreshUi();');
  for (const u of await S('return b.hand.slice(0, 5).map((c) => c.uid)')) await tap(...await S('const v = s.hand.find((v) => v.card.uid === a); return [v.x, v.y];', u));
  ok(await S('return s.selected.length ?? s.selected.size') === 5, 'с перчаткой выбраны 5 рун');
  const want = await S('return b.preview([...s.selected]).score.total'); await page.screenshot({ path: path.join(OUT, `${id}-score-0.png`) });
  await S('window.__tot = []; window.__tm = setInterval(() => { const t = s.atkRow.total.text; if (t && s.busy && window.__tot.at(-1) !== t) window.__tot.push(t); }, 15);');
  await tap(470, 372, 0); let n = 1; for (let i = 0; i < 9; i++) { await sleep(130); await page.screenshot({ path: path.join(OUT, `${id}-score-${n++}.png`) }); }
  await sleep(2500); const seen = (await S('clearInterval(window.__tm); return window.__tot')).map(Number); console.log(seen.join(' > '), '| ждали', want);
  ok(seen.length >= 6 && seen.slice(1).every((v, i) => !i || v >= seen[i]) && seen.at(-1) === want, 'удар растет шаг за шагом до итога');
  await browser.close(); console.log(bad ? `ошибок ${bad}` : 'все хорошо'); process.exit(bad ? 1 : 0);
})();
