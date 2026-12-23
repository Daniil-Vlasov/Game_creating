/* v0.13.0: башня, ворота, подземелье. Ворота, привал и лавка проходятся касаниями; фоны трех мест - на тропе, в бою, на развилке.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0130.cjs --only=915x412|1280x800 --part=tower,gates,walk,battle,fork,lich [--port=5231] [--dpr=1] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'tower,gates,walk,battle,fork,lich').split(','), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 45000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const run = (f) => page.evaluate(`(() => { const g = window.__run; return ${f}; })()`);
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-${n}.png`) });
  const start = async (key, f, data) => { await page.evaluate(([key, f, data]) => { const g = window.__run; g.reset(); new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key, data); }, [key, f, data]); await sleep(150); await scene(key); };
  const tap = async (p, ms = 400) => { await page.touchscreen.tap(p[0], p[1]); await sleep(ms); };
  const text = (t) => page.evaluate((t) => { let hit = null; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(t)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); if (!hit) return null; const v = window.__vp(); return [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; }, t);
  const press = async (t, ms = 500) => { for (let i = 0; i < 80; i++) { const p = await text(t); if (p) return tap(p, ms); await sleep(200); } ok(false, `нет «${t}»`); };
  const has = (p) => parts.includes(p);
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(900);
  const at = (n, extra = '') => `g.node=${n};g.place=g.prevPlace=${n === 15 ? 7 : n < 19 ? 8 : n < 23 ? 9 : 10};g.hp=40;g.gold=30;${extra}`;
  if (has('tower')) { await start('Walk', at(15)); await sleep(2200); await shot('tower-1'); await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); s.hero.x = s.stopX - 30; s.walking = true; }); await sleep(2500); await shot('tower-2'); }
  if (has('gates')) {
    await start('Gates', at(15)); await sleep(1500); await shot('gates-1');
    await press('Отдохнуть'); ok((await run('g.hp')) === 90, 'привал: 40 → 90 HP'); await shot('gates-2');
    await press('Лавка'); await scene('Shop'); await sleep(700); await press('В путь'); await scene('Gates'); await sleep(900);
    ok((await run('g.node')) === 15 && (await run('g.eventDone')), 'из лавки назад к воротам, отдых потрачен');
    await press('Поднять фонарь', 2600); await shot('gates-3'); await sleep(2300); await shot('gates-4');
    await scene('Walk'); await sleep(1500); ok((await run('g.node')) === 16, 'за воротами точка 16'); await shot('stairs-walk');
  }
  if (has('walk')) for (const [n, k] of [[18, 'stairs'], [20, 'halls'], [24, 'deep']]) { await start('Walk', at(n, 'g.choice=0;')); await sleep(1900); await shot(`walk-${k}`); await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); s.hero.x = s.stopX * 0.55; s.walking = true; }); await sleep(900); await shot(`walk-${k}-2`); }
  if (has('battle')) for (const [n, k] of [[16, 'stairs'], [20, 'halls'], [24, 'deep'], [15, 'tower']]) { await start('Battle', at(n === 15 ? 16 : n, `g.choice=0;${n === 15 ? 'g.place=g.prevPlace=7;' : ''}`)); await sleep(4500); await shot(`battle-${k}`); }
  if (has('fork')) for (const n of [17, 21]) { await start('Walk', at(n)); await sleep(900); await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); s.openFork(); }); await sleep(700); await shot(`fork-${n}`); }
  if (has('lich')) {
    await start('Battle', 'g.node=14;g.place=g.prevPlace=6;g.hp=60;'); await wait(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy; });
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.hp = 0; s.b.won = true; s.victory(); }); await sleep(6500); await shot('lich-win');
    ok((await run('g.node')) === 15, 'после Лича забег на точке 15'); await press('Дальше'); await scene('Walk'); ok(true, 'из победы - на тропу к башне');
  }
  await browser.close(); console.log(bad ? `ошибок ${bad}` : 'все проверки прошли'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
