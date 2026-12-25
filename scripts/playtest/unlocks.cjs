/* v0.14: открытие артефактов - плашка, итоги забега, глоссарий с условием.
 * NODE_PATH=$(npm root -g) node scripts/playtest/unlocks.cjs --only=915x412|1280x800 [--dpr=2] [--port=5231] */
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.14/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const browser = await chromium.launch(); const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const scene = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k, { timeout: 30000 });
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-unlock-${n}.png`) });
  const main = () => page.evaluate(() => window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.key);
  const start = async (key, f, data) => { await page.evaluate(([key, f, data]) => { const g = window.__run; new Function('g', 'save', f)(g, window.__save); window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start(key, data); }, [key, f, data]); await sleep(200); await scene(key); await sleep(700); };
  const at = (x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]);
  const tapText = async (s, sc) => { const p = await page.evaluate(([s, sc]) => { let hit; const walk = (o) => { if (o.type === 'Text' && o.text === s && o.visible) { const b = o.getBounds(); hit = hit || [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScene(sc).children.list.forEach(walk); return hit; }, [s, sc]); ok(!!p, `есть «${s}»`); if (p) await page.touchscreen.tap(...await at(...p)); await sleep(900); };
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(900);
  ok(await page.evaluate(() => window.__save.profile.open.length) === 40, 'на старте открыто 40');
  await start('Walk', 'g.reset(); g.node=2; g.place=1; g.gold=26; save.saveRun("Walk");'); await page.evaluate(() => { const w = window.__game.scene.getScene('Walk'); w.walking = true; }); await sleep(700); ok(await page.evaluate(() => window.__game.scene.getScene('Plate').children.list.length) > 0, 'плашка на дороге'); await shot('one');
  ok(await page.evaluate(() => window.__save.profile.open.includes('hiredBlade')), '25 золота открывают Жадный клинок');
  await sleep(3200);
  await start('Battle', 'g.reset(); g.node=8; g.place=4; g.choice=0; for (const k of ["miss","sell","swap"]) for (let i = 0; i < 60; i++) g.deed(k); save.saveRun("Battle");'); await sleep(1500); ok(await page.evaluate(() => window.__game.scene.getScene('Plate').children.list.length) === 0, 'в бою плашки нет'); await shot('battle');
  // развилка: у незнакомого врага знак вопроса, у знакомого черепа
  for (const known of [false, true]) {
    await start('Walk', `g.reset(); g.runSeed = 5; g.node=7; g.place=4; g.choice=0; save.profile.seen = save.profile.seen.filter((x) => !x.startsWith('foe:')); if (${known}) for (const f of ['toad','wraith','drowned','robber','wolf','boar','raven','goblin']) save.profile.seen.push('foe:' + f);`);
    const n = await page.evaluate(() => { const g = window.__run; for (let q = 1; q < 300; q++) for (let i = 4; i < 11; i++) { g.runSeed = q * 77; g.node = i; if (g.options.length > 2 && g.options.some((o) => { const x = g.optionNode(o); return x.elite && ['toad', 'wraith', 'robber'].includes(g.enemyOf(x).id); })) return i; } return -1; });
    await start('Walk', `g.node=${n}; g.choice=-1;`); await page.evaluate(() => window.__game.scene.getScene('Walk').openFork()); await sleep(500); await shot(known ? 'fork-known' : 'fork-new'); ok(n > 0, `развилка с элитой: точка ${n}`);
  }
  const rec = await page.evaluate(() => { const g = window.__run; g.node = 11; for (const k of ['kill:raven', 'kill:toad', 'kill:robber', 'kill:drowned', 'kill:wraith', 'cleanRow']) for (let i = 0; i < 60; i++) g.deed(k); return window.__save.endRun('lose', g); });
  await start('Result', '', { record: rec }); await sleep(900); await shot('result'); ok(rec.opened.length >= 6, `в итогах открыто: ${rec.opened.length}`);
  rec.opened = await page.evaluate(async () => (await import('/src/data/unlocks.json')).default.list.slice(30, 56).map((u) => u.id)); await start('Result', '', { record: rec }); await sleep(900); await shot('result26');
  await page.touchscreen.tap(...await at(320, 289)); await sleep(700); await shot('result-list');
  await page.evaluate(() => window.__game.scene.getScene('Result').scene.start('Title')); await scene('Title'); await sleep(900);
  await start('Gates', 'g.reset(); g.node=12; g.place=8; g.gold=22; g.hp=60;'); await shot('gates'); await page.evaluate(() => window.__game.scene.getScene('Gates').scene.start('Title')); await scene('Title'); await sleep(900);
  await tapText('Глоссарий', 'Title'); await sleep(600); await shot('rules'); await tapText('Далее', 'Title'); await shot('growth'); await sleep(1200); await tapText('Артефакты', 'Title'); await shot('glossary');
  const cell = await page.evaluate(() => { let hit; const walk = (o) => { if (o.type === 'Container' && o.input && o.list.some((x) => x.type === 'Container' && x.list.some((y) => y.texture && y.texture.key === 'shade-crust'))) { const m = o.getWorldTransformMatrix(); hit = [m.tx, m.ty]; } (o.list || []).forEach(walk); }; window.__game.scene.getScene('Title').children.list.forEach(walk); return hit; });
  ok(!!cell, 'закрытый артефакт - тень'); if (cell) { await page.touchscreen.tap(...await at(...cell)); await sleep(400); await shot('locked'); }
  const cellOf = (key) => page.evaluate((key) => { let hit; const walk = (o) => { if (o.type === 'Container' && o.input) { const seek = (q) => (q.texture && q.texture.key === key) || (q.list || []).some(seek); if (seek(o)) { const m = o.getWorldTransformMatrix(); hit = hit || [m.tx, m.ty]; } } (o.list || []).forEach(walk); }; window.__game.scene.getScene('Title').children.list.forEach(walk); return hit; }, key);
  for (const [n, k] of [['open', 'sicon-flintSpark'], ['deep', 'shade-boilerValve'], ['count', 'shade-oldFriend']]) for (let i = 0; i < 4; i++) { const c = await cellOf(k); if (c) { await page.touchscreen.tap(...await at(...c)); await sleep(400); await shot(n); ok(true, `глоссарий: ${n}`); break; } if (i === 3) { ok(false, `не нашел ${k}`); break; } await tapText('Далее', 'Title'); }
  ok(await main() === 'Title', 'на главном экране');
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
