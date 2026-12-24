/* v0.13.9: залы таверн - событие и покерный стол в каждой.
 * NODE_PATH=$(npm root -g) node scripts/playtest/taverns.cjs --only=915x412|1280x800 [--ids=tavern,tavern_ferry,tavern_lantern,tavern_crypt] [--view=hall,table] [--dpr=1] */
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const browser = await chromium.launch(); const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const scene = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k, { timeout: 30000 });
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-tav-${n}.png`) });
  const start = async (key, f) => { await page.evaluate(([key, f]) => { const g = window.__run; g.reset(); new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key); }, [key, f]); await sleep(200); await scene(key); await sleep(900); };
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(900);
  const ids = opt('ids', 'tavern,tavern_ferry,tavern_lantern,tavern_crypt').split(','), views = opt('view', 'hall,table').split(',');
  const tapText = async (t) => { const p = await page.evaluate((t) => { let hit; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(t)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true)[0].children.list.forEach(walk); const v = window.__vp(); return hit && [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; }, t); if (p) { await page.touchscreen.tap(...p); return true; } return false; };
  console.log('рисование зала, мс:', await page.evaluate(async () => { const a = await import('/src/visual/tavernArt.ts'), s = window.__game.scene.getScene('Title'), out = []; for (const id of ['griffin', 'oar', 'lantern', 'crypt']) { const t = performance.now(); a.addTavern(s, id, 'hall').destroy(); out.push(Math.round(performance.now() - t)); } return out.join(' '); }));
  for (const t of ids) {
    const at = await page.evaluate(async (t) => { const { ROUTE_LAYERS, ROUTE_PLACES } = await import('/src/core/data.ts'); const n = ROUTE_LAYERS.findIndex((l) => l.some((x) => x.id === t || (x.ids || []).includes(t))); return [n, ROUTE_LAYERS[n].findIndex((x) => x.id === t || (x.ids || []).includes(t)), ROUTE_PLACES.min[n]]; }, t);
    await start('Encounter', `g.node=${at[0]}; g.choice=${at[1]}; g.gold=40; g.place=${at[2]}; for (let s = 1; s < 200 && g.current.id !== '${t}'; s++) g.runSeed = s * 7717; g.options=[0,1,2];`).catch(() => start('Encounter', `g.node=${at[0]}; g.choice=${at[1]}; g.gold=40; g.place=${at[2]}; for (let s = 1; s < 200 && g.current.id !== '${t}'; s++) g.runSeed = s * 7717;`));
    ok(await page.evaluate((t) => window.__run.current.id === t, t), `${t}: событие таверны`); await sleep(1200);
    if (views.includes('hall')) await shot(`${t}-hall`);
    if (!views.includes('table')) continue;
    const label = await page.evaluate(async (t) => { const { eventById } = await import('/src/core/data.ts'); return eventById(t).options.find((o) => o.minigame).label; }, t);
    ok(await tapText(label), `${t}: кнопка «${label}»`); await scene('Poker'); await sleep(1300);
    ok(await tapText('Сесть'), `${t}: сел за стол`);
    for (let i = 0; i < 40 && !(await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); return s.h && s.h.toAct === 0 && s.row.some((o) => o.list && o.alpha > 0.9); })); i++) await sleep(250);
    await sleep(400); await shot(`${t}-table`);
    // встать из-за стола: снова тот же зал
    for (let i = 0; i < 90 && !(await page.evaluate(() => window.__game.scene.isActive('Encounter'))); i++) { for (const b of ['Дальше', 'Встать', 'Фолд']) if (await tapText(b)) break; await sleep(200); }
    await sleep(900); if (!(await page.evaluate(() => window.__game.scene.isActive('Encounter')))) await shot(`${t}-stuck`); ok(await page.evaluate(() => window.__game.scene.isActive('Encounter') && window.__game.textures.getTextureKeys().filter((k) => /^tavern-.*-hall$/.test(k)).length === 1), `${t}: вернулся в зал`); await shot(`${t}-back`);
  }
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
