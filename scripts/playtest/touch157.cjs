/* 0.15.8: касание самого моста на дороге и самого врага (на дороге и в бою), жирные плюс и минус в покере, песня гномов у автомата.
 * NODE_PATH=$(npm root -g) node scripts/playtest/touch157.cjs --only=915x412|1280x800 [--port=5231] */
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let bad = 0;
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw'); fs.mkdirSync(OUT, { recursive: true });
const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
  p.on('pageerror', (e) => ok(false, e.message));
  const tap = async (x, y, ms = 400) => { const q = await p.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await p.touchscreen.tap(...q); await sleep(ms); };
  const shot = (n) => p.screenshot({ path: path.join(OUT, `${id}-${n}.png`) });
  const start = async (key, f, data) => { await p.evaluate(async ([key, f, data]) => { const g = window.__run; g.reset(); await new (Object.getPrototypeOf(async () => {}).constructor)('g', f)(g); window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start(key, data); }, [key, f, data]); await p.waitForFunction((k) => window.__game.scene.isActive(k), key); await sleep(1200); };
  await p.goto(`http://localhost:${opt('port', '5231')}/?adapt=0`); await p.waitForFunction(() => window.__game && window.__run && window.__game.scene.isActive('Title')); await sleep(600);
  await tap(5, 200, 200).catch(() => 0);
  const walking = () => p.evaluate(() => window.__game.scene.getScene('Walk').walking), sx = () => p.evaluate(() => { const s = window.__game.scene.getScene('Walk'); return { poi: s.poiX - s.cameras.main.scrollX, cur: window.__run.current }; });
  // мост: ставим точку «цепной мост» и касаемся настила правее таблички
  for (const ev of ['bridge', 'bard']) {
    await start('Walk', `g.node = ${ev === 'bridge' ? 18 : 2}; g.place = g.prevPlace = ${ev === 'bridge' ? 8 : 2}; g.surpriseNode = g.node; Object.defineProperty(g, 'current', { configurable: true, get: () => ({ type: 'event', id: '${ev}', next: [] }) }); Object.defineProperty(g, 'needsChoice', { configurable: true, get: () => false }); g.choice = 0;`);
    await p.evaluate(() => { window.__game.scene.getScene('Walk').held = false; }); const a = await sx(); await tap(Math.min(a.poi + 120, 610), 345, 250); ok(await walking(), `${ev}: касание настила ведет героя`); await sleep(1500); await shot(`touch-${ev}`);
    await p.evaluate(() => { delete window.__run.current; delete window.__run.needsChoice; });
  }
  await start('Walk', 'g.node = 4; g.place = g.prevPlace = 4; g.choice = 0; g.surpriseNode = 4; Object.defineProperty(g, "needsChoice", { configurable: true, get: () => false });');
  const c = await sx(); if (c.cur.type === 'enemy') { await tap(c.poi, 325, 250); ok(await walking(), 'враг на дороге: касание самого врага ведет героя'); } await p.evaluate(() => { delete window.__run.needsChoice; });
  await start('Battle', 'g.node = 4; g.place = g.prevPlace = 4; g.choice = 0;'); for (let i = 0; i < 60 && await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return !s.b || s.busy; }); i++) await tap(200, 200, 100);
  await sleep(500); const e = await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return [s.enemy.x, s.enemy.y - s.enemy.displayHeight * 0.4]; });
  await tap(...e, 900); ok(await p.evaluate(() => window.__game.scene.getScene('Battle').stateOpen), 'бой: касание врага открывает его карточку'); await shot('touch-foe');
  await start('Shop', 'g.node = 15; g.place = g.prevPlace = 8; g.gold = 20; g.choice = 0;'); ok(await p.evaluate(async () => (await import('/src/audio/SoundEngine.ts')).Sound.wantTheme.id) === 'deep', 'у гномьего автомата - песня гномов');
  await start('Shop', 'g.node = 4; g.place = g.prevPlace = 4; g.gold = 20; g.choice = 0;'); ok(await p.evaluate(async () => (await import('/src/audio/SoundEngine.ts')).Sound.wantTheme.id) === 'tavern', 'в людской лавке - таверна');
  await start('Poker', 'g.node = 3; g.place = g.prevPlace = 2; g.gold = 30; g.choice = 0;', { table: 'wagoner', eventId: 'tavern_start', optionIndex: 0 });
  await p.evaluate(() => window.__game.scene.getScene('Poker').sit()); let got = false; for (let i = 0; i < 60 && !(got = await p.evaluate(() => window.__game.scene.getScene('Poker').row.some((x) => x.list.length > 3))); i++) await sleep(300);
  ok(got, 'покер: плюс и минус на столе'); await shot('poker-row');
  // развилка: открыть, закрыть, открыть снова
  await start('Walk', 'g.node = 1; g.place = g.prevPlace = 1; g.choice = -1; g.surpriseNode = 1; for (let s = 1; s < 99 && !(g.needsChoice); s++) g.node = s;');
  const fk = () => p.evaluate(() => window.__game.scene.getScene('Walk').forkOpen); await p.evaluate(() => { const s = window.__game.scene.getScene('Walk'); s.held = false; s.hero.x = s.stopX; }); await sleep(900);
  await shot('fork-road'); const f = await sx(); await tap(f.poi, 320, 900); ok(await fk(), 'развилка открылась'); await shot('fork-open');
  const at = await p.evaluate(() => { let q; const walk = (o) => { if (o.type === 'Text' && o.text === 'Закрыть') { const m = o.getWorldTransformMatrix(); q = [m.tx, m.ty]; } (o.list || []).forEach(walk); }; window.__game.scene.getScene('Walk').children.list.forEach(walk); return q; });
  await tap(...at, 500); ok(!(await fk()), 'кнопка «Закрыть» закрывает развилку'); await shot('fork-closed'); await tap(f.poi, 320, 700); ok(await fk(), 'указатель открывает ее снова');
  await b.close(); console.log(bad ? `ошибок ${bad}` : 'все хорошо'); process.exit(bad ? 1 : 0);
})();
