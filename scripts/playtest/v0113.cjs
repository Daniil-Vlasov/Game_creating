/* v0.11.3: постер VS, досье, время забегов.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0113.cjs --only=915x412|1280x800 --part=poster|dossier|stats [--dpr=1] [--ids=a,b] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.11/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'poster').split(','), ids = opt('ids', '').split(',').filter(Boolean);
const [w, h] = id.split('x').map(Number);
let bad = 0;
const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 0)) || (w < 1000 ? 2.625 : 2), hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 25000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const tap = async (x, y, ms = 300) => { const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await page.touchscreen.tap(c[0], c[1]); await sleep(ms); };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-0113-${n}.png`), timeout: 60000 });
  const start = async (key, f) => { await page.evaluate(async ([key, f]) => { const g = window.__run; g.reset(); new Function('g', f)(g); const { placeForLayer } = await import('/src/visual/places.ts'); g.place = g.prevPlace = placeForLayer(g.node); window.__game.scene.getScenes(true)[0].scene.start(key); }, [key, f]); await scene(key); };
  const has = (p) => parts.includes(p);
  await page.goto('http://localhost:5231/?adapt=0'); await scene('Title'); await sleep(700);
  if (has('poster')) for (const e of ids.length ? ids : ['slime', 'raven', 'goblin', 'boar', 'wolf', 'toad', 'drowned', 'robber', 'wraith', 'elite', 'lich']) {
    const node = { elite: 10, lich: 14, slime: 1, raven: 1, goblin: 1, boar: 2 }[e] ?? 7;
    await start('Battle', `g.node=${node};g.choice=${e === 'elite' ? 3 : 0};g.prevChoice=0;${e === 'elite' || e === 'lich' ? '' : `Object.defineProperty(g,'current',{configurable:true,get:()=>({type:'enemy',id:'${e}',next:[0]})});`}`);
    await wait(() => window.__game.scene.getScene('Battle').children.list.some((o) => o.depth === 1500 && o.list)); const t0 = Date.now();
    await sleep(1500); await shot(`poster-${e}`);
    await wait(() => !window.__game.scene.getScene('Battle').children.list.some((o) => o.depth === 1500)); console.log(`     ${e}: постер ушел через ${Date.now() - t0} мс`);
    await page.evaluate(() => { delete window.__run.current; });
  }
  if (has('skip')) {
    await start('Battle', 'g.node=1;g.choice=0;g.prevChoice=0;'); await wait(() => window.__game.scene.getScene('Battle').children.list.some((o) => o.depth === 1500 && o.list));
    await sleep(500); await tap(320, 200, 0); const t0 = Date.now(); await wait(() => !window.__game.scene.getScene('Battle').children.list.some((o) => o.depth === 1500)); ok(Date.now() - t0 < 900, `касание убирает постер (${Date.now() - t0} мс)`);
    await wait(() => !window.__game.scene.getScene('Battle').busy); ok(true, 'бой пошел');
  }
  if (has('dossier')) {
    await page.evaluate(() => { const p = window.__save.profile; Object.assign(p.stats, { runs: 16, wins: 1, lantern: 1, places: { bard: 3 } }); });
    await start('Walk', "g.node=6;g.choice=1;g.prevChoice=0;g.gold=31;g.tally.gold=74;g.tally.ms=903000;g.tally.kills={slime:2,wolf:1};g.mastery={steam:3,pure:2,'affinity.water':2};");
    await sleep(1500); await shot('dosje-0-knopka');
    const face = () => page.evaluate(() => { const s = window.__game.scene.getScenes(true)[0]; let r; const walk = (o) => { if (o.texture?.key === 'icon-face') r = o; (o.list || []).forEach(walk); }; s.children.list.forEach(walk); return [r.x, r.y]; });
    await tap(...(await face()), 600); await shot('dosje-1');
    ok(await page.evaluate(() => window.__save.profile.dossier.open.length === 5 && !window.__save.dossierNews()), 'открыто 5 из 8, все прочитаны');
    await tap(186 + 15 + 2 * 35, 8 + 112, 400); await shot('dosje-2-zakryto');
    await tap(113, 354, 400); ok(await page.evaluate(() => !window.__game.scene.getScenes(true)[0].children.list.some((o) => o.depth === 985)), 'досье закрылось');
    const a = await page.evaluate(() => window.__run.tally.ms); await sleep(2000); const b = await page.evaluate(() => window.__run.tally.ms); ok(b - a > 1200 && b - a < 6000, `время идет: +${Math.round(b - a)} мс за 2 с`);
    for (const k of ['Battle', 'Shop']) { await start(k, 'g.node=6;g.choice=1;g.prevChoice=0;g.gold=31;'); if (k === 'Battle') { await sleep(500); await wait(() => !window.__game.scene.getScene('Battle').busy); } else await sleep(900); await tap(...(await face()), 500); ok(await page.evaluate(() => window.__game.scene.getScenes(true)[0].children.list.some((o) => o.depth === 985)), `досье открывается: ${k}`); await shot(`dosje-3-${k}`); }
  }
  if (has('stats')) {
    await page.evaluate(() => { const S = window.__save, g = window.__run; g.reset(); for (const [n, ms, end] of [[4, 410000, 'lose'], [9, 1100000, 'lose'], [14, 1900000, 'win']]) { g.reset(); g.node = n; g.choice = 0; g.tally.ms = ms; S.endRun(end); } window.__game.scene.getScenes(true)[0].scene.start('Title'); });
    await scene('Title'); await sleep(1200);
    const press = async (text) => { const at = await page.evaluate((text) => { let hit; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text === text) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true)[0].children.list.forEach(walk); return hit; }, text); await tap(at[0], at[1], 600); };
    await press('Статистика'); await shot('stat-1'); await press('Забеги'); await shot('stat-2-zabegi');
  }
  await browser.close(); console.log(bad ? `ПРОБЛЕМ: ${bad}` : 'всё хорошо'); process.exit(bad ? 1 : 0);
})();
