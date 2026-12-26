/* Кубики: последняя грань встает еще в полете, на столе число не меняется (кости Кхарадуна, событие, потасовка в таверне).
 * NODE_PATH=$(npm root -g) node scripts/playtest/dice158.cjs [--port=5231] */
const { chromium } = require('playwright'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), port = (process.argv.find((a) => a.startsWith('--port=')) || '--port=5231').slice(7); let bad = 0;
const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const b = await chromium.launch(), one = async (name, key, f, go) => {
    const p = await (await b.newContext({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true })).newPage(); p.on('pageerror', (e) => ok(false, e.message));
    await p.goto(`http://localhost:${port}/?test=gates&adapt=0`); await p.waitForFunction(() => window.__game && window.__run && window.__game.scene.isActive('Title')); await sleep(500);
    await p.evaluate(([key, f]) => { const g = window.__run; g.reset(); new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key, key === 'Poker' ? { table: 'wagoner', eventId: 'tavern_start', optionIndex: 0 } : undefined); }, [key, f]);
    await p.waitForFunction((k) => window.__game.scene.isActive(k), key); await sleep(1200);
    await p.evaluate(() => { // каждую смену грани пишем вместе со временем
      window.__log = []; const P = Object.getPrototypeOf(window.__game.scene.getScenes(true)[0].add.image(-99, -99, 'die-6').setVisible(false)), walk = (P2) => (Object.prototype.hasOwnProperty.call(P2, 'setTexture') ? P2 : walk(Object.getPrototypeOf(P2))), H = walk(P), old = H.setTexture;
      H.setTexture = function (k, fr) { if (/^(die|stone)-/.test(k)) { this.__n = this.__n || window.__log.push([]) ; const l = window.__log[this.__n - 1], v = String(k).replace(/-hot$/, ''); if (!l.length || l[l.length - 1][1] !== v) l.push([performance.now(), v]); } return old.call(this, k, fr); }; });
    const t0 = await p.evaluate((go) => { new Function('s', go)(window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0]); return performance.now(); }, go); await sleep(2600);
    const r = await p.evaluate(() => window.__log.filter((l) => l.length > 2).map((l) => [l.length, Math.round(l[l.length - 1][0])])); ok(r.length > 0 && r.every((x) => x[1] - t0 < (name === 'событие' ? 1000 : name === 'кости' ? 405 + 420 : 620)), `${name}: последняя смена грани через ${r.map((x) => Math.round(x[1] - t0)).join(', ')} мс`); await p.close();
  };
  await Promise.all([one('кости', 'Stones', 'g.node = 17; g.choice = 0; g.gold = 60;', "s.g = null; [...s.children.list]; window.__run.stones = null; s.constructor; import('/src/core/stones.ts').then((m) => { m.sitDown(window.__run, 4) ; s.g = window.__run.stones; s.begin(); })"),
    one('событие', 'Encounter', 'g.node = 0; g.choice = 0; g.gold = 20;', "import('/src/core/data.ts').then((d) => { const e = d.EVENTS.find((x) => x.options.some((o) => o.dice)); s.throwDie(e.id, e.options.findIndex((o) => o.dice), false); })"),
    one('потасовка', 'Poker', 'g.node = 3; g.place = g.prevPlace = 2; g.gold = 30; g.choice = 0;', 's.settle = () => () => 0; s.throwDie();')]);
  await b.close(); console.log(bad ? `ошибок ${bad}` : 'все хорошо'); process.exit(bad ? 1 : 0);
})();
