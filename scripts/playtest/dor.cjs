/* Дор (0.15.4): дорога к дереву, искушение, обе фазы, постер «Фонарь погас», победа; вход в Асгал после Шимелла. Кадры - docs/playtest/v0.15/raw.
 * NODE_PATH=$(npm root -g) node scripts/playtest/dor.cjs --only=915x412|1280x800 [--parts=road,tempt,one,two,win,lose,beta,shimell,voice] [--port=5231] [--dpr=1] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), parts = opt('parts', 'road,tempt,one,two,win,lose').split(',');
let bad = 0, dump = null; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.setDefaultTimeout(22000);
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.message} ${(e.stack || '').split('\n')[1]}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  if (!fs.existsSync(OUT)) fs.mkdirSync(OUT);
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`);
  await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await sleep(300);
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-d-${n}.png`) });
  const on = (k) => page.waitForFunction((k) => window.__game.scene.isActive(k), k);
  const tap = async (x, y) => { const p = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(x - v.left) / v.width * innerWidth, (y - v.top) / v.height * innerHeight]; }, [x, y]); await page.touchscreen.tap(p[0], p[1]); };
  const press = async (t) => { const p = await page.evaluate((t) => { const v = window.__vp(); let r = null; const walk = (o) => { if (o.visible === false) return; if (o.text === t) { const m = o.getWorldTransformMatrix(), b = o.getBounds(); r = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true).forEach((s) => s.children.list.forEach(walk)); return r; }, t); if (!p) return ok(false, `нет «${t}»`); await tap(p[0], p[1]); };
  /** Собранный герой у дерева; met - сколько раз уже встречал Дора. */
  const fresh = (met = 0, lit = true) => page.evaluate(async ([met, lit]) => {
    const T = await import('/src/core/testRun.ts'), S = await import('/src/core/save.ts'), g = window.__run;
    T.randomSetup(() => 0.3); T.beta.power = 4; T.beta.node = 25; T.startBeta(g);
    S.profile.lantern = { points: lit ? 10 : 0, charged: lit }; if (met) S.profile.bosses.dor = { met, end: 'lost', run: 0, last: 0, told: Math.min(4, met) }; else delete S.profile.bosses.dor;
  }, [met, lit]);
  const go = async (k) => { await page.evaluate((k) => { const s = window.__game.scene.getScenes(true).find((x) => x.scene.key !== 'Plate'); s.scene.start(k); }, k); await on(k); };
  dump = () => page.evaluate(() => { const g = window.__game, s = g.scene.getScene('Battle'), b = s.b; return JSON.stringify({ on: g.scene.getScenes(true).map((x) => x.scene.key), busy: s.busy, out: s.outcome, phase: b?.phase, turn: b?.turn, hp: b?.hero.hp, foe: b?.enemy.hp, id: b?.enemy.def.id, intent: b?.enemy.intent.type }); });
  const quiet = () => page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy; });
  const fight = async (met) => { await fresh(met); await go('Battle'); await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.intro = async () => undefined; }); await quiet(); await sleep(400); };
  const play = (fn) => page.evaluate(fn);
  const pick = () => { const s = window.__game.scene.getScene('Battle'), b = s.b; s.selected.clear(); for (const c of b.hand) { const sel = [...s.selected].map((u) => b.hand.find((x) => x.uid === u)); if (b.canAdd(sel, c) === 'ok') s.selected.add(c.uid); } s.layoutHand(); s.updatePreview(); };
  const confirm = () => void window.__game.scene.getScene('Battle').onConfirm();
  if (parts.includes('voice')) { await page.evaluate(async () => { const T = await import('/src/core/testRun.ts'); T.beta.node = 24; T.startBeta(window.__run); }); await go('Wood'); await sleep(3000); await shot('voice'); }
  if (parts.includes('road') || parts.includes('tempt')) {
    await fresh(); await go('Glade'); await sleep(2600); await shot('road-voice'); await sleep(5200); await shot('road-ask'); await sleep(2600); await shot('road-choice');
    if (parts.includes('tempt')) { await page.evaluate(() => { window.__run.hp = 50; }); await tap(220, 112); await sleep(1500); await shot('smirk'); for (const [i, ms] of [[0, 2200], [1, 1600], [2, 900], [3, 900]]) { await sleep(ms); await shot(`lamp${i}`); } await on('Result'); await sleep(1500); await shot('result-lose'); ok(await page.evaluate(async () => { const S = await import('/src/core/save.ts'); return S.profile.lantern.points === 0 && S.profile.runHistory[0].end === 'lose' && S.profile.runHistory[0].killer === 'dor'; }), 'искушение: поражение, фонарь пуст'); await go('Title'); await sleep(700); await page.evaluate(async () => { const D = await import('/src/ui/diary.ts'); D.openDiary(window.__game.scene.getScene('Title')); }); await sleep(500); await press('Зацепки'); await sleep(300); await press('Далее'); await sleep(400); await shot('diary'); }
    else { await tap(420, 112); await on('Battle'); await sleep(2500); await shot('talk'); await tap(320, 200); await sleep(300); for (let i = 0; i < 12 && !(await page.evaluate(() => window.__game.textures.exists('vs-0'))); i++) { await tap(320, 200); await sleep(500); } await sleep(1200); await shot('poster'); }
  }
  if (parts.includes('one')) {
    await fight(2); await shot('one'); ok(await play(() => window.__game.scene.getScene('Battle').b.held.length === 2), 'корни держат две');
    await play(() => window.__game.scene.getScene('Battle').openEnemyState()); await sleep(700); await shot('one-window'); await fight(2);
    await play(pick); await sleep(300); await shot('one-preview'); await play(confirm); await quiet(); await play(() => void window.__game.scene.getScene('Battle').onSkip());
    for (let i = 0; i < 9; i++) { await sleep(260); if (i > 2) await shot(`one-hit${i}`); }
    await quiet(); await sleep(300); await shot('one-turn2'); await play(() => void window.__game.scene.getScene('Battle').onSkip()); await quiet(); await play(() => void window.__game.scene.getScene('Battle').onSkip()); await sleep(1500); await shot('words'); await quiet(); await shot('words-after');
  }
  if (parts.includes('two') || parts.includes('win') || parts.includes('lose')) {
    await fight(4); await play(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.hp = 1; }); await play(pick); await play(confirm);
    if (parts.includes('two')) for (let i = 0; i < 16; i++) { await sleep(600); await shot(`down${String(i).padStart(2, '0')}`); } else await sleep(9000);
    for (let i = 0; i < 20 && (await play(() => window.__game.scene.getScene('Battle').busy)); i++) { await tap(320, 200); await sleep(700); }
    await quiet(); await sleep(400);
    if (parts.includes('two')) {
      await shot('two'); await play(() => { const s = window.__game.scene.getScene('Battle'); s.b.bestHit = 10; s.b.hero.hp = 1e5; if (s.b.phase === 'def') void s.onSkip(); }); await quiet(); await play(pick); await sleep(300); await shot('record');
 ok(await play(() => window.__game.scene.getScene('Battle').b.enemy.maxHp === 30000), 'вторая полоса 30 000');
      await play(() => { const s = window.__game.scene.getScene('Battle'); s.b.hero.hp = 1e5; void s.onSkip(); }); for (let i = 0; i < 5; i++) { await sleep(330); await shot(`two-roots${i}`); } await quiet(); await sleep(300); await shot('two-turn2');
      for (let k = 0; k < 4; k++) { const at = await play(() => window.__game.scene.getScene('Battle').b.enemy.intent.type); await play(() => { const s = window.__game.scene.getScene('Battle'); s.b.hero.hp = 1e5; if (s.b.phase === 'atk') void s.onSkip(); }); await quiet(); await play(() => { const s = window.__game.scene.getScene('Battle'); if (s.b.phase === 'def') void s.onSkip(); }); if (at === 'petals') for (let i = 0; i < 6; i++) { await sleep(260); await shot(`petals${i}`); } await quiet(); }
      ok(await play(() => window.__game.scene.getScene('Battle').b.enemy.intent !== undefined), 'бой идет');
    }
    if (parts.includes('win')) {
      if (await play(() => { const s = window.__game.scene.getScene('Battle'); s.b.hero.hp = 1e5; return s.b.phase === 'def'; })) { await play(() => void window.__game.scene.getScene('Battle').onSkip()); await quiet(); }
      await play(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.hp = 3001; s.b.enemy.shield = 0; }); await play(pick); await play(confirm); await on('Glade'); for (let i = 0; i < 8; i++) { await sleep(1300); await shot(`win${i}`); } await on('Result'); await sleep(1500); await shot('result-win');
    } else if (parts.includes('lose')) {
      await play(() => { const s = window.__game.scene.getScene('Battle'); s.b.hero.hp = 1; void s.onSkip(); }); await sleep(2600); for (let i = 0; i < 12; i++) { await sleep(700); await shot(`lose${String(i).padStart(2, '0')}`); } await on('Result'); ok(true, 'итоги после поражения');
    }
  }
  if (parts.includes('resume')) {
    await fight(4); await play(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.hp = 1; s.b.hero.hp = 90; }); await play(pick); await play(confirm); await sleep(7000);
    for (let i = 0; i < 20 && (await play(() => window.__game.scene.getScene('Battle').busy)); i++) { await tap(320, 200); await sleep(600); }
    await quiet(); ok(await page.evaluate(() => window.__save.profile.lantern.charged), 'заряд в профиле цел'); await page.reload(); await on('Title'); await sleep(900); await press('Продолжить'); await on('Battle'); await sleep(2500); await shot('resume');
    ok(await play(() => { const s = window.__game.scene.getScene('Battle'); return s.b.enemy.phase === 1 && s.hero.texture.key === 'hero-back-off' && !s.lantern.visible; }), 'вернулся в бой: фонарь темный');
  }
  if (parts.includes('beta')) { await page.goto(`http://localhost:${opt('port', '5231')}/?test=gates&adapt=0`); await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await sleep(600); await go('Beta'); await sleep(1500); await shot('beta0'); }
  if (parts.includes('shimell')) {
    await page.evaluate(() => { const g = window.__run; g.reset(); while (!g.isLastNode) g.node++; g.place = g.prevPlace = 12; g.gold = 30; g.choice = 0; });
    await go('Battle'); await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.intro = async () => undefined; }); await quiet();
    await play(() => { const s = window.__game.scene.getScene('Battle'); s.b.hero.hp = 1e5; s.b.oneHit = true; s.selected.clear(); s.selected.add(s.b.hand[0].uid); s.updatePreview(); void s.onConfirm(); });
    for (let i = 0; i < 60 && !(await page.evaluate(() => !!window.__run.wood)); i++) { await sleep(500); await tap(320, 200); if (await play(() => { const s = window.__game.scene.getScene('Battle'); if (!s.busy && !s.b.over) { s.selected.clear(); s.selected.add(s.b.hand[0].uid); s.updatePreview(); void s.onConfirm(); } return false; })) break; }
    await sleep(14000); await shot('shimell-won'); for (let i = 0; i < 14 && !(await page.evaluate(() => window.__game.scene.isActive('Wood'))); i++) { await tap(320, 345); await sleep(900); } await on('Wood'); await sleep(3000); await shot('after-shimell'); ok(await page.evaluate(() => window.__run.gold === 0), 'золото стало листьями');
  }
  console.log(bad ? `ошибок ${bad}` : 'без ошибок'); await browser.close(); process.exit(bad ? 1 : 0);
})().catch(async (e) => { console.log('FAIL', e.message.split('\n')[0]); if (dump) console.log(await dump()); process.exit(1); });
