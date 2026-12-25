/* v0.13.30: костер - отдых один раз, закалка за золото сколько угодно; то же у ворот; в лавке закалки нет.
 * NODE_PATH=$(npm root -g) node scripts/playtest/camp.cjs --only=915x412|1280x800 [--port=5233] [--dpr=1] */
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const browser = await chromium.launch(); const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const scene = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k, { timeout: 30000 });
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-camp-${n}.png`) });
  const start = async (key, f) => { await page.evaluate(([key, f]) => { const g = window.__run; g.reset(); delete g.current; new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key); }, [key, f]); await scene(key); await sleep(1300); };
  const run = (f) => page.evaluate((f) => new Function('g', `return ${f}`)(window.__run), f);
  const find = (re) => page.evaluate((re) => { const r = new RegExp(re); let p = null; const walk = (o) => { if (o.type === 'Text' && r.test(o.text) && o.visible) { const b = o.getBounds(), v = window.__vp(); p = [(v.originX + v.zoom * b.centerX) / v.dpr, (v.originY + v.zoom * b.centerY) / v.dpr]; } (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true)[0].children.list.forEach(walk); return p; }, re);
  const tap = async (re, ms = 500) => { const p = await find(re); if (!p) return false; await page.touchscreen.tap(...p); await sleep(ms); return true; };
  // первая доступная руна в окне выбора
  const pick = async () => { const p = await page.evaluate(() => { const l = window.__game.scene.getScenes(true)[0].children.list.filter((o) => o.type === 'Container' && o.depth === 940).pop(), c = l && l.list.find((o) => o.type === 'Container' && o.input && o.y < 340), v = window.__vp(); return c && [(v.originX + v.zoom * c.x) / v.dpr, (v.originY + v.zoom * c.y) / v.dpr]; }); if (!p) return false; await page.touchscreen.tap(...p); await sleep(3600); return true; };
  await page.goto(`http://localhost:${opt('port', '5233')}/?test=gates&adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(900);
  const total = 'g.deck.reduce((a, c) => a + c.power, 0)';
  await start('Encounter', "g.node=5; g.place=3; g.hp=40; g.gold=13; Object.defineProperty(g,'current',{configurable:true,get:()=>({type:'campfire'})});"); await shot('0');
  const p0 = await run(total); ok(await tap('^Отдохнуть'), 'отдых'); ok(await run('g.hp') === 70, 'отдых +30'); await sleep(600); await shot('rest'); ok(await find('^Отдых был'), 'второй раз отдохнуть нельзя');
  for (let i = 1; i <= 3; i++) { await tap('^Закалить'); if (i === 1) await shot('pay'); ok(await tap('^Заплатить'), 'выбор: монеты или реклама'); if (i === 1) await shot('pick'); ok(await pick(), `закалка ${i}`); await shot(`temper-${i}`); }
  ok(await run('g.gold') === 1 && await run(total) === p0 + 9, `три закалки: золото ${await run('g.gold')}, Сила +${await run(total) - p0}`);
  for (const left of [1, 0]) { await tap('^Закалить'); ok(!(await find('^Заплатить')), 'золота нет - только реклама'); ok(await tap('^Реклама'), 'закалка за рекламу'); await pick(); ok(await find('станет'), 'перед рекламой видно, что станет с руной'); if (left === 1) { await tap('^Отмена'); ok(await run('g.temperAds') === 2, 'отмена не тратит просмотр'); await tap('^Закалить'); await tap('^Реклама'); await pick(); } ok(await tap('^Смотреть'), 'смотреть рекламу'); await sleep(6500); ok(await run('g.temperAds') === left, `рекламы осталось ${left}`); }
  await tap('^Закалить'); ok(!(await find('^Отмена')) && !(await find('^Реклама')), 'без золота и рекламы выбор не открывается'); ok(await find('^В путь'), 'есть «В путь»');
  await start('Gates', 'g.node=12; g.place=8; g.hp=60; g.gold=20;'); await shot('gate-0'); await tap('^Закалить'); await tap('^Заплатить'); ok(await pick(), 'закалка у ворот'); await sleep(600); await shot('gate-1'); ok(await run('g.gold') === 16, 'у ворот тоже 4 золота');
  await start('Shop', 'g.node=4; g.choice=0; g.gold=30;'); await sleep(900); await shot('shop'); ok(!(await find('Улучшить')), 'в лавке руны не улучшают');
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
