/* v0.11.1: покер из сохранения, драка за столом, обновление лавки, счетчик артефакта, двойной удар.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0111.cjs --only=915x412|1280x800 --part=save|brawl|shop|hits [--port=5231] [--die=1..6] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.11/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'save').split(','), port = opt('port', '5231');
const [w, h] = id.split('x').map(Number);
let bad = 0;
const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 2)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 40000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const load = async () => { await page.goto(`http://localhost:${port}/?adapt=0`); await scene('Title'); await sleep(900); };
  const find = (text) => page.evaluate((text) => { let hit = null; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(text)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; for (const s of window.__game.scene.getScenes(true)) [...s.children.list].sort((a, b) => a.depth - b.depth).forEach(walk); if (!hit) return null; const v = window.__vp(); return [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; }, text);
  const press = async (text, ms = 500, tries = 40) => { for (let i = 0; i < tries; i++) { const at = await find(text); if (at) { await page.touchscreen.tap(at[0], at[1]); await sleep(ms); return true; } await sleep(300); } ok(false, `нет «${text}»`); return false; };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-${n}.png`) });
  const start = async (key, f, data) => { await page.evaluate(([key, f, data]) => { const g = window.__run; g.reset(); new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key, data); }, [key, f, data]); await scene(key); };
  const P = (f) => page.evaluate(`(() => { const s = window.__game.scene.getScene('Poker'), g = window.__run; return ${f}; })()`);
  const has = (p) => parts.includes(p);
  const table = { table: 'wagoner', eventId: 'tavern', optionIndex: 1 };
  const heroTurn = async () => { for (let i = 0; i < 80; i++) { if (await P('!!(s.h && s.h.toAct === 0 && !s.skip.visible)')) return; if (await find('Еще раздача')) await press('Еще раздача', 300); await sleep(250); } ok(false, 'не дождались хода героя'); };
  await load();
  if (has('save')) {
    await start('Poker', 'g.gold=12;', table); await sleep(700); await press('Сесть'); await heroTurn();
    const st = () => P('JSON.stringify({ gold: g.gold, stacks: s.v.stacks, hole: s.h.players[0].hole, board: s.h.board, street: s.h.street, bet: s.h.currentBet, ev: s.h.events.length })');
    const a = await st(); await shot('70-poker-do'); await load(); await press('Продолжить'); await scene('Poker'); await heroTurn(); await sleep(400); const b = await st(); await shot('71-poker-posle');
    ok(a === b, `та же раздача после выхода\n   ${a}\n   ${b}`);
    ok(await P('JSON.stringify(s.dStack) === JSON.stringify(s.h.players.map((p) => p.stack)) && s.dBet.every((x, i) => x === s.h.players[i].street)'), 'фишки и ставки на экране верны');
    await press('Фолд'); await wait(() => { const s = window.__game.scene.getScene('Poker'); return !s.v.hand; }); await heroTurn(); ok((await P('s.v.handsPlayed')) >= 1, 'игра идет дальше');
    // выход между раздачами и вставание
    await press('Фолд'); await wait(() => { const s = window.__game.scene.getScene('Poker'); return !s.v.hand; }); await sleep(900); await load(); await press('Продолжить'); await scene('Poker'); await sleep(900); await shot('72-poker-mezhdu');
    await press('Встать'); await sleep(600); await load(); ok((await page.evaluate(() => JSON.parse(localStorage.getItem('rune-trail.run')).screen)) === 'Poker', 'итог визита в сохранении');
    await press('Продолжить'); await scene('Encounter'); await sleep(1200); const gold = await page.evaluate(() => window.__run.gold); ok(gold >= 0 && gold <= 12 + 40, `вышел из-за стола с золотом ${gold}`);
    await shot('73-posle-stola');
  }
  if (has('allin')) {
    // олл-ин всех при разных стопках: несколько банков, строки не должны ложиться друг на друга
    await start('Poker', 'g.gold=12;', table); await sleep(700); await press('Сесть'); await heroTurn();
    await page.evaluate(async () => { const { act } = await import('/src/core/holdem.ts'); const s = window.__game.scene.getScene('Poker'); s.aiTurn = (i) => s.wait(100, () => { if (act(s.h, i, { kind: 'allin' })) act(s.h, i, { kind: 'call' }); s.keep(); s.step(); }); s.heroAct({ kind: 'allin' }); });
    let pots = 0, won = 0, over = 0;
    for (let i = 0; i < 260 && won < 2; i++) {
      const t = await P("({ pot: s.potText.text, stat: s.status.text, o: s.potText.text && s.status.text ? s.potText.getBounds().bottom - s.status.getBounds().top : -99, low: s.potText.text ? s.potText.getBounds().bottom : 0 })");
      if (t.o > 2 || t.low > 274) { over++; console.log('наложение', JSON.stringify(t)); }
      if (t.pot.includes(' · ') && !pots++) { console.log(JSON.stringify(t)); await shot('82-allin-banki'); }
      if (t.stat.includes('+') && !t.pot && !won++) { console.log(JSON.stringify(t)); await shot('83-allin-pobeditel'); }
      await sleep(60);
    }
    ok(pots > 0, 'несколько банков показаны'); ok(won > 0, 'строка победителя видна'); ok(!over, 'золотое не лежит на белом');
  }
  if (has('brawl')) {
    const die = Number(opt('die', 2));
    await start('Poker', 'g.gold=12;g.hp=80;', table); await sleep(700); await press('Сесть'); await heroTurn();
    // подстановка: герой выбил второго, у первого осталось 30 фишек, драка сейчас
    await page.evaluate((die) => { const s = window.__game.scene.getScene('Poker'), g = window.__run, v = s.v; v.stacks = [190, 30, 0]; v.trophies = [v.opps[1]]; v.hand = null; s.h = null; v.rage = 2; s.tweens.killAll(); s.time.removeAllEvents(); g.poker.brawl = 1; s.keep(); }, die);
    await load(); await press('Продолжить'); await scene('Poker'); await sleep(1400); await shot('74-draka');
    const hp = await P('g.hp'); await page.evaluate((die) => { window.__m = Math.random; Math.random = () => (die - 0.5) / 6; }, die);
    await press('Бросить кубик', 500); await page.evaluate(() => { Math.random = window.__m; }); await shot('75-draka-kubik'); await wait(() => { const w = (o) => (o.type === 'Text' && o.text.startsWith('Дальше')) || (o.list || []).some(w); return window.__game.scene.getScene('Poker').children.list.some(w); }).catch(() => ok(false, 'нет итога драки')); await sleep(300); await shot(`76-draka-itog-${die}`);
    console.log('   ', await P('JSON.stringify({ hp: g.hp, gold: g.gold, paid: g.poker.paid, buyIn: s.buyInGold })'), 'HP до', hp);
    await press('Дальше', 400); await sleep(2500); await shot('77-draka-pak');
  }
  if (has('shop')) {
    await start('Shop', 'g.node=2;g.gold=60;'); await sleep(900); await page.evaluate(async () => { window.__run.packs = [null, null, null]; window.__game.scene.getScene('Shop').renderAll(); }); await sleep(300); await shot('78-lavka-skuplena');
    await press('Обновить', 700); ok(await page.evaluate(() => window.__run.packs.every((p) => p)), 'после обновления три пака'); await shot('79-lavka-obnovlena');
  }
  if (has('hits')) {
    await start('Battle', 'g.node=5;g.choice=0;g.prevChoice=0;'); await wait(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy; });
    await page.evaluate(async () => { const d = await import('/src/core/data.ts'); const s = window.__game.scene.getScene('Battle'); window.__run.spells = d.SPELLS.filter((x) => ['thunderStaff', 'lightningRod', 'slowStep', 'windrose'].includes(x.id)); s.scene.restart(); }); await sleep(600); await wait(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy; });
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.slots.forEach((x) => x.setCounter('+12')); }); await sleep(200); await shot('80-schetchik');
    for (const [sh, n] of [[400, 'shchit'], [0, 'bez']]) { await page.evaluate((sh) => { const s = window.__game.scene.getScene('Battle'); s.tweens.timeScale = 0.15; void (async () => { for (let i = 0; i < 2; i++) await s.playHit({ index: i, hits: 2, damage: 18, blocked: sh ? 18 : 0, taken: sh ? 0 : 18, shieldLeft: 0 }); })(); }, sh); await wait((n) => window.__game.scene.getScene('Battle').children.list.some((o) => o.type === 'Text' && o.visible && o.text === 'Удар 2')); await sleep(200); await shot(`81-dva-udara-${n}`); await sleep(1500); }
  }
  await browser.close(); console.log(bad ? `ПРОБЛЕМ: ${bad}` : 'ЧИСТО');
})();
