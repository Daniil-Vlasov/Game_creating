/* Асгал (0.15.0): карта, прогулка, бой, сон врага, костер, дорога к Дору. Кадры - docs/playtest/v0.15/raw.
 * NODE_PATH=$(npm root -g) node scripts/playtest/asgal.cjs --only=915x412|1280x800 [--parts=map,fights,quiet,fire,road,save] [--foes=warden,...] [--port=5231] [--dpr=1] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), parts = opt('parts', 'map,fights,quiet,fire,road,save').split(','), foes = opt('foes', 'warden,stag,lynx,nymph,dancer').split(',');
let bad = 0, dump = null; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`);
  await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await sleep(300);
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-a-${n}.png`) });
  const on = (k) => page.waitForFunction((k) => window.__game.scene.isActive(k), k);
  const tap = async (x, y) => { const p = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(x - v.left) / v.width * innerWidth, (y - v.top) / v.height * innerHeight]; }, [x, y]); await page.touchscreen.tap(p[0], p[1]); };
  /** Собранный герой у портала. */
  const fresh = (seed) => page.evaluate(async (seed) => {
    const T = await import('/src/core/testRun.ts'), D = (await import('/src/data/testRuns.json')).default, g = window.__run;
    T.randomSetup(() => 0.3); T.beta.power = 4; T.beta.immortal = true; T.beta.node = 24; T.startBeta(g); g.enterWood(seed); void D;
  }, seed);
  const state = () => page.evaluate(() => { const g = window.__game, s = g.scene.getScene('Battle'), b = s.b; return JSON.stringify({ on: g.scene.getScenes(true).map((x) => x.scene.key), busy: s.busy, out: s.outcome, fps: Math.round(g.loop.actualFps), phase: b && b.phase, turn: b && b.turn, hp: b && b.hero.hp, foe: b && b.enemy.hp, sh: b && b.shield }); });
  dump = state;
  const go = async (k) => { await page.evaluate((k) => { const s = window.__game.scene.getScenes(true).find((x) => x.scene.key !== 'Plate'); s.scene.start(k); }, k); await on(k); };
  if (parts.includes('map')) {
    await fresh(5); await go('Wood'); await sleep(6500); await shot('map');
    const st = await page.evaluate(async () => { const M = await import('/src/core/wood.ts'); return M.woodMap(window.__run.wood.seed).map((g) => ({ x: g.x, y: g.y, kind: g.kind, cost: g.cost, foe: g.foe, rule: g.rule })); });
    ok(st.filter((g) => g.kind === 'fire').length === 2, `костров 2, полян ${st.length}`);
    await tap(st[1].x, st[1].y); await sleep(400); await shot('pick');
    const p = await page.evaluate(() => { const s = window.__game.scene.getScene('Wood'); return s.panel && [s.panel.x + 154, s.panel.y]; }); ok(!!p, 'панель поляны открыта');
    await tap(p[0], p[1]); await on('Glade'); await sleep(900); await shot('walk'); for (let i = 0; i < 20 && !(await page.evaluate(() => window.__game.scene.isActive('Battle'))); i++) { await tap(224, 100); await sleep(600); } await on('Battle'); ok(true, 'с карты в бой');
  }
  if (parts.includes('fights')) for (const foe of foes) {
    await fresh(5);
    await page.evaluate(async (foe) => { const M = await import('/src/core/wood.ts'), g = window.__run; for (let s = 1; s < 400; s++) { g.enterWood(s); const m = M.woodMap(s), i = m.findIndex((x) => x.foe === foe); if (i >= 0) { g.wood.spent = 4; M.enterGlade(g.wood, i); break; } } }, foe);
    await go('Battle'); await sleep(2300); if (foe === foes[0]) await shot(`${foe}-poster`);
    await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy; }, null, { timeout: 25000 }); await sleep(300); await shot(`${foe}-turn`);
    const n = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'), b = s.b; let pick = null, top = -1; const H = b.hand; const try1 = (cs) => { const p = b.preview(cs.map((c) => c.uid)); if (p && p.affordable && !p.lethal && p.knocks.length > top) { top = p.knocks.length; pick = cs; } }; for (const a of H) { try1([a]); for (const c of H) if (c !== a) { try1([a, c]); for (const d of H) if (d !== a && d !== c) try1([a, c, d]); } } if (!pick) return -1; s.selected.clear(); pick.forEach((c) => s.selected.add(c.uid)); s.layoutHand(); s.updatePreview(); return top; });
    ok(n >= 0, `${foe}: выбьет рун ${n}`); await sleep(300); await shot(`${foe}-preview`);
    await page.evaluate(() => void window.__game.scene.getScene('Battle').onConfirm());
    await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy || s.outcome; }, null, { timeout: 25000 }); await sleep(300); await shot(`${foe}-after`);
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.hp = 1; s.b.enemy.shield = 0; s.b.oneHit = true; s.b.enemy.hand.forEach((r) => { r.out = true; }); if (s.b.phase === 'def') void s.onSkip(); });
    await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.outcome === 'win' || (!s.busy && s.b.phase === 'atk'); }, null, { timeout: 25000 }); // враг с 1 HP мог уснуть уже от горения или шипов
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); if (s.outcome === 'win') return; s.b.enemy.hp = 1; s.b.enemy.shield = 0; Object.defineProperty(s.b.enemy, 'rules', { value: {} }); s.selected.clear(); s.selected.add(s.b.hand[0].uid); s.updatePreview(); void s.onConfirm(); });
    await page.waitForFunction(() => window.__game.textures.exists('wood-sleep'), null, { timeout: 25000 }); await sleep(3300); await shot(`${foe}-sleep`);
    await sleep(3200); await shot(`${foe}-won`);
    ok(await page.evaluate(() => window.__run.wood.trophies === 1 && !!window.__run.offer && !window.__run.wood.inside), `${foe}: трофей и пак`);
  }
  // то, что нашел критик: уход рогача, шаги наоборот, унесенная руна, Эхо, окно врага. --shots=away,back,snatch,window
  if (parts.includes('critic')) for (const what of opt('shots', 'away,back,snatch,window').split(',')) {
    const [foe, rule] = { away: ['stag', 'echoFirst'], back: ['dancer', 'backward'], snatch: ['lynx', 'echoFirst'], window: ['warden', 'still'] }[what];
    await fresh(5);
    await page.evaluate(async ([foe, rule, turn]) => { const M = await import('/src/core/wood.ts'), g = window.__run; for (let s = 1; s < 3000; s++) { const m = M.woodMap(s), i = m.findIndex((x) => x.foe === foe && x.rule === rule); if (i >= 0) { g.enterWood(s); g.wood.spent = 7; M.enterGlade(g.wood, i); return; } } throw new Error('нет поляны'); }, [foe, rule]);
    await go('Battle'); await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy; }); await sleep(300);
    if (what === 'away') { await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.turn = 3; s.updateIntent(false); s.layoutEnemyColumn(); }); await sleep(200); }
    if (what === 'window') { await shot('window0'); await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.openEnemyState(); }); await sleep(900); }
    if (what === 'snatch') { await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); const c = s.b.hand.find((x) => s.b.preview([x.uid])?.knocks.length) ?? s.b.hand[0]; s.selected.add(c.uid); s.updatePreview(); void s.onConfirm(); }); for (let i = 0; i < 8; i++) { await sleep(330); await shot(`snatch${i}`); } }
    await shot(what); ok(true, what);
  }
  if (parts.includes('quiet')) {
    await fresh(5); await page.evaluate(async (foe) => { const M = await import('/src/core/wood.ts'), w = window.__run.wood, m = M.woodMap(w.seed), i = m.findIndex((x) => x.foe === foe); M.enterGlade(w, i); M.leaveGlade(w, true); M.enterGlade(w, i); }, foes[0]);
    await go('Glade'); await sleep(5200); await shot('quiet');
    await page.evaluate(() => { window.__run.offer = null; }); await go('Wood'); await sleep(700); await shot('map2');
  }
  if (parts.includes('fire')) {
    await fresh(5); await page.evaluate(async () => { const M = await import('/src/core/wood.ts'), g = window.__run, m = M.woodMap(g.wood.seed); g.hp = 40; g.wood.trophies = 2; M.enterGlade(g.wood, m.findIndex((x) => x.kind === 'fire')); });
    await go('Glade'); await on('Encounter'); await sleep(900); await shot('fire');
    const t = await page.evaluate(() => { const s = window.__game.scene.getScene('Encounter'), g = window.__run; s.qaTemper(g.deck.find((c) => c.power < 9).uid); return g.wood.trophies; }); ok(t === 1, `закалка за трофей, осталось ${t}`);
    await sleep(3800); await shot('fire2');
  }
  if (parts.includes('road')) {
    await fresh(5); await page.evaluate(() => { const w = window.__run.wood; w.spent = 9; w.at = 9; for (const i of [1, 4, 7, 9]) w.done[i] = { won: true, visits: 1, when: i }; });
    await go('Wood'); await sleep(900); await shot('road-map'); await page.evaluate(() => { window.__run.wood.road = true; }); await go('Glade'); await sleep(5200); await shot('road'); // дальше - scripts/playtest/dor.cjs
  }
  if (parts.includes('save')) {
    await fresh(5); await go('Wood'); await sleep(400);
    const r = await page.evaluate(() => { const at = window.__save.loadRun(), w = window.__run.wood; return [at, w && w.seed, w && w.at]; }); ok(r[0] === 'Wood' && r[1] === 5 && r[2] === -1, `сохранение: ${r}`);
  }
  await browser.close(); console.log(bad ? `ошибок ${bad}` : 'все проверки прошли'); process.exit(bad ? 1 : 0);
})().catch(async (e) => { console.log(e.message, dump ? await dump().catch(() => '') : ''); process.exit(1); });
