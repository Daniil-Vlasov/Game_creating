/* v0.10.4: главный экран у костра, глоссарий, дневник, итоги, фонарь, сохранения. Только касания.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0104.cjs --only=915x412|1280x800 [--dpr=1] [--part=all|menu|save|win|event]
 * Кадры — docs/playtest/v0.10.4/raw/. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const BASE = 'http://localhost:5231/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.10.4/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412');
const dev = { '915x412': { w: 915, h: 412, dpr: 2.625 }, '1280x800': { w: 1280, h: 800, dpr: 2 } }[id];
const part = opt('part', 'all');
const fails = [];
const ok = (c, what) => { if (!c) { fails.push(what); console.log(`FAIL ${what}`); } else console.log(`ok   ${what}`); };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: Number(opt('dpr', 0)) || dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const scene = (k, ms = 60000) => page.waitForFunction((k) => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === k), k, { timeout: ms });
  const load = async (q = '') => { await page.goto(`${BASE}?adapt=0${q}`); await scene('Title'); await sleep(1500); };
  const tap = async (x, y) => {
    const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]);
    await page.touchscreen.tap(c[0], c[1]); await sleep(400);
  };
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-${n}.png`), timeout: 60000 });
  /** Коснуться надписи (видимой, верхней по глубине) по её началу. */
  const press = async (text) => {
    // окно события ещё раскрывается: касание в это время лишь ускоряет анимацию (на медленном рендере — дольше фиксированной паузы)
    await page.waitForFunction(() => { const s = window.__game.scene.getScene('Encounter'); return !s.sys.isActive() || !s.blocker; }, null, { timeout: 60000 });
    const at = await page.evaluate((text) => {
      let hit = null;
      const walk = (o) => { if (o.visible === false) return; if (o.type === 'Text' && o.text.replace(/\u00a0/g, ' ').startsWith(text)) { const b = o.getBounds(); const s = o.scene.cameras.main; hit = [b.centerX - (o.scrollFactorX === 0 ? 0 : s.scrollX), b.centerY]; } (o.list || []).forEach(walk); };
      for (const s of window.__game.scene.getScenes(true)) [...s.children.list].sort((a, b) => a.depth - b.depth).forEach(walk);
      return hit;
    }, text);
    if (!at) { ok(false, `нет надписи «${text}»`); return false; }
    await tap(at[0], at[1]); return true;
  };
  /** Тексты, вылезшие за экран 640×400 (с полями телефона) или друг на друга в открытой книге. */
  const outside = (what) => page.evaluate((what) => {
    const v = window.__vp(); const out = [];
    const walk = (o) => { if (o.visible === false || o.alpha === 0) return; if (o.type === 'Text' && o.text) { const b = o.getBounds(); if (b.left < v.left || b.right > v.right || b.top < -1 || b.bottom > 401) out.push(`${o.text.slice(0, 24)} ${Math.round(b.left)}..${Math.round(b.right)} × ${Math.round(b.top)}..${Math.round(b.bottom)}`); } (o.list || []).forEach(walk); };
    window.__game.scene.getScenes(true).forEach((s) => s.children.list.forEach(walk));
    return out;
  }, what);
  const book = async (n) => {
    await sleep(250); await shot(n);
    const bad = await page.evaluate(() => {
      const s = window.__game.scene.getScenes(true)[0]; const layer = s.children.list.filter((o) => o.type === 'Container' && o.depth === 920).pop(); const out = [];
      const t = []; const walk = (o) => { if (o.visible === false) return; if (o.type === 'Text' && o.text.trim()) { const b = o.getBounds(); t.push({ s: o.text.slice(0, 22), l: b.left, r: b.right, t: b.top + 2, b: b.bottom - 2 }); } (o.list || []).forEach(walk); };
      const body = layer.list[layer.list.length - 1]; walk(body);
      t.forEach((a, i) => { if (a.b > 374 || a.l < 30 || a.r > 610) out.push(`за листом «${a.s}» ${Math.round(a.l)}..${Math.round(a.r)}, низ ${Math.round(a.b)}`); if (a.l < 312 && a.r > 328) out.push(`через корешок «${a.s}»`); for (const b of t.slice(i + 1)) if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b && b.t < a.b) out.push(`«${a.s}» на «${b.s}»`); });
      return out;
    });
    ok(!bad.length, `${n}: ${bad.slice(0, 6).join(' | ') || 'чисто'}`);
  };
  /** Наполненный профиль, как у игрока через два десятка забегов. */
  const seed = (lit) => page.evaluate(async (lit) => {
    const data = await import('/src/core/data.ts'); const p = window.__save.profile; const S = p.stats;
    const ids = data.SPELLS.map((s) => s.id);
    p.lantern = { points: lit ? 0 : 6, charged: lit };
    p.seen = ids.filter((_, i) => i % 3 !== 1);
    Object.assign(S, { runs: 24, wins: 2, quits: 3, far: 14, best: 4860, bestReaction: 'magma', gold: 1874, damageTaken: 2410, healed: 905, turns: 733, events: 41, lantern: 4 });
    S.camp = { rest: 19, temper: 22 };
    S.kills = { slime: 38, goblin: 31, wolf: 22, wraith: 12, lich: 2 }; S.deaths = { goblin: 3, wolf: 7, wraith: 6, lich: 3 };
    S.elements = { fire: 940, air: 610, earth: 702, water: 655 };
    data.REACTIONS.filter((r) => r.kind !== 'none').forEach((r, i) => { S.reactions[r.id] = 210 - i * 23; });
    S.poker = { visits: 9, hands: 61, won: 17, net: -24, best: 46, trophies: 3 }; S.dice = { rolls: 33, sum: 118, six: 7, one: 4 };
    ids.slice(0, 12).forEach((x, i) => { S.artifactRuns[x] = 14 - i; if (i < 4) S.artifactWins[x] = 2 - (i > 1 ? 1 : 0); });
    const ens = data.ENEMIES.map((e) => e.id);
    p.runHistory = Array.from({ length: 20 }, (_, i) => ({ at: Date.now() - i * 7.3e7, end: i === 4 ? 'win' : i === 7 ? 'quit' : 'lose', node: i === 4 ? 16 : 3 + (i * 5) % 12, place: i % 4, killer: i === 4 || i === 7 ? null : ens[(i * 3) % 5], best: 100 + i * 37, artifacts: ids.slice(i, i + (i % 6)), lantern: i % 5 === 0 }));
    window.__save.saveProfile();
  }, lit);

  if (part === 'all' || part === 'menu') {
    await load(); await shot('01-pervyi-zapusk');
    let bad = await outside(); ok(!bad.length, `главный экран: ${bad.join(' | ') || 'чисто'}`);
    await press('Изнанка'); await sleep(300); await shot('02-iznanka');
    await press('Настройки'); await shot('03-nastroiki'); await press('Музыка'); await press('Закрыть');
    await seed(true); await load(); await shot('04-fonar-gorit');
    await press('Глоссарий');
    await book('05-glossarii-pravila'); await press('Реакции'); await book('05-glossarii-reakcii');
    await press('Состояния'); await book('05-glossarii-sostoyaniya'); await press('Далее'); await book('05-glossarii-cherty');
    await press('Артефакты'); await tap(62, 86); await book('05-glossarii-artefakty'); await tap(106, 86); await book('05-glossarii-siluet'); await press('Далее'); await book('05-glossarii-artefakty-2');
    await press('Закрыть');
    await press('Статистика');
    for (const t of ['Итоги', 'Враги', 'Руны', 'Артефакты', 'Игры', 'Забеги']) { await press(t); await book(`06-dnevnik-${t}`); }
    await press('Закрыть');
    await page.evaluate(() => { const r = window.__run; window.__game.scene.getScene('Title').scene.start('Result', { record: { ...window.__save.profile.runHistory[5], best: 4860 } }); void r; });
    await scene('Result'); await sleep(1800); await shot('07-itogi');
    bad = await outside(); ok(!bad.length, `итоги: ${bad.join(' | ') || 'чисто'}`);
  }

  if (part !== 'menu' && part !== 'event') {
    if (part === 'win') await load();
    // забег: бой, закрыли игру посреди боя → «Продолжить» → тот же ход
    const battle = async (node) => {
      await page.evaluate(async (node) => {
        const data = await import('/src/core/data.ts'); const r = window.__run; r.reset();
        const n = data.ROUTE_LAYERS.findIndex((l) => l.some((x) => x.id === node)); r.qaStartAt(n); r.choose(data.ROUTE_LAYERS[n].findIndex((x) => x.id === node));
        r.spells = ['flintSpark', 'livingWater'].map((i) => data.SPELLS.find((s) => s.id === i));
        for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start('Battle');
      }, node);
      await idle();
    };
    const idle = () => page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.sys.isActive() && s.b && s.hand.length > 0 && !s.busy && s.hand[0].x > 100; }, null, { timeout: 60000 });
    const state = () => page.evaluate(() => { const b = window.__game.scene.getScene('Battle').b; return JSON.stringify([b.turn, b.phase, b.energy, b.hand.map((c) => [c.uid, c.element, c.power]), b.enemy.hp, b.enemy.status, b.enemy.intent, b.heroShield, window.__run.hp, window.__run.gold, window.__run.spells.map((s) => s.id)]); });
    const hand = async (n) => { for (let i = 0; i < n; i++) { const p = await page.evaluate((i) => { const v = window.__game.scene.getScene('Battle').hand[i]; return [v.x, v.y]; }, i); await tap(...p); } };
    if (part !== 'win') {
    await load('&node=1'); await page.evaluate(() => window.__save.resetProgress()); await load('&node=1');
    await press('Новый забег'); await scene('Walk'); await sleep(1200); await shot('08-progulka');
    await battle('wolf');
    await hand(2); await press('Ударить'); await sleep(500); await idle();
    await shot('09-boi-do'); const was = await state();
    await load(); await shot('10-prodolzhit'); await press('Продолжить'); await scene('Battle'); await idle(); await sleep(500);
    ok(await state() === was, 'после «Продолжить» — тот же ход: рука, враг, энергия, HP'); await shot('11-boi-posle');
    await tap(...await page.evaluate(() => { const w = (o) => (o.texture && /^icon-lantern/.test(o.texture.key) ? [o.x, o.y] : (o.list || []).map(w).find((x) => x)); return window.__game.scene.getScene('Battle').children.list.map(w).find((x) => x); })); await shot('12-okno-fonarya'); await press('Закрыть');
    // спасение: фонарь горит, HP 1, пропускаем обе фазы, пока волк не ударит
    await page.evaluate(() => { window.__save.profile.lantern = { points: 0, charged: true }; window.__run.hp = 1; });
    const node = await page.evaluate(() => window.__run.node);
    for (let i = 0; i < 12; i++) {
      const over = await page.evaluate(() => window.__game.scene.getScene('Battle').b.over); if (over) break;
      await page.evaluate(() => { const b = window.__game.scene.getScene('Battle').b; b.enemy.hp = b.enemy.maxHp; });
      await press('Пропустить');
      await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return !s.sys.isActive() || s.b.over || !s.busy; }, null, { timeout: 60000 });
    }
    await page.waitForFunction(() => window.__game.scene.getScenes(true)[0].children.list.some((o) => o.depth === 603 && o.alpha > 0.9), null, { timeout: 60000 });
    await shot('13-spasenie'); await tap(320, 200); await scene('Walk'); await sleep(1200);
    const r = await page.evaluate(() => [window.__run.hp, window.__run.node, window.__run.rescued, window.__save.profile.lantern.charged]);
    ok(r[0] === 1 && r[1] === node + 1 && r[2] && !r[3], `спасение: HP ${r[0]}, точка ${node}→${r[1]}, фонарь погас`); await shot('14-posle-spaseniya');
    // без фонаря — конец забега и страница итогов
    await battle('wolf'); await page.evaluate(() => { window.__run.hp = 1; });
    for (let i = 0; i < 12; i++) {
      if (await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return !s.sys.isActive() || s.b.over; })) break;
      await press('Пропустить');
      await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return !s.sys.isActive() || s.b.over || !s.busy; }, null, { timeout: 60000 });
    }
    await scene('Result'); await sleep(1600); await shot('15-itogi-porazhenie');
    ok(await page.evaluate(() => !window.__save.hasRun() && window.__save.profile.runHistory.length === 1), 'забег записан в дневник, сохранение убрано');
    await press('К костру'); await scene('Title'); await sleep(900);
    }
    if (part !== 'save') {
    // победа: очки фонаря в окне награды, потом лавка; «Продолжить» возвращает в лавку
    await page.evaluate(() => { window.__save.profile.lantern = { points: 9, charged: false }; });
    await battle('goblin'); await page.evaluate(() => { window.__game.scene.getScene('Battle').b.enemy.hp = 1; });
    await hand(1); await press('Ударить'); await sleep(2500); await shot('16-udar'); await page.waitForFunction(() => { const w = (o) => (o.type === 'Text' && o.text === 'В лавку') || (o.list || []).some(w); return window.__game.scene.getScene('Battle').children.list.some(w); }, null, { timeout: 60000 }); await sleep(300); await shot('16-pobeda-fonar');
    ok(await page.evaluate(() => window.__save.profile.lantern.charged), 'десятое очко зажгло фонарь');
    await press('В лавку'); await scene('Shop'); await sleep(900); await shot('17-lavka');
    const shop = () => page.evaluate(() => JSON.stringify([window.__run.gold, window.__run.packs.map((p) => p && p.id)]));
    const g = await shop(); await load(); await press('Продолжить'); await scene('Shop'); await sleep(600);
    ok(await shop() === g, 'лавка после «Продолжить» та же');
    await load(); await press('Новый забег'); await shot('18-novyi-zabeg-vopros'); await press('Начать новый'); await scene('Walk');
    ok(await page.evaluate(() => window.__run.node === 0 && window.__save.profile.runHistory[0].end === 'quit'), 'новый забег начат, старый записан');
    }
  }
  if (part === 'all' || part === 'event') {
    // событие: до выбора — то же событие; после исхода и из-за покерного стола — дальше по тропе, золото с фишками
    if (part === 'event') await load();
    const enter = async (node) => {
      await page.evaluate(async (node) => {
        const data = await import('/src/core/data.ts'); const r = window.__run; r.reset();
        const n = data.ROUTE_LAYERS.findIndex((l) => l.some((x) => x.id === node)); r.qaStartAt(n); r.gold = 40; r.choose(data.ROUTE_LAYERS[n].findIndex((x) => x.id === node));
        for (const s of window.__game.scene.getScenes(true)) s.scene.stop(); window.__game.scene.start('Encounter');
      }, node);
      await scene('Encounter'); await sleep(1500);
    };
    const now = () => page.evaluate(() => [window.__run.node, window.__run.gold, window.__run.current.id]);
    await enter('tavern'); const a = await now(); await load(); await press('Продолжить'); await scene('Encounter'); await sleep(1200);
    ok(JSON.stringify(await now()) === JSON.stringify(a), 'событие до выбора — то же'); await shot('19-sobytie');
    await press('Подсесть к игрокам'); await scene('Poker'); await sleep(1500); await page.evaluate(() => window.__game.scene.getScene('Poker').sit()); await sleep(2500); await shot('20-poker');
    await load(); await press('Продолжить'); await scene('Walk'); await sleep(900); const c = await now();
    ok(c[0] === a[0] + 1 && c[1] > 0 && c[1] <= a[1], `из-за стола — дальше по тропе, золото ${a[1]}→${c[1]}`);
    await enter('tavern'); await page.evaluate(() => { window.__run.hp = 50; });
    const labels = await page.evaluate(async () => (await import('/src/core/data.ts')).eventById('tavern').options.map((o) => o.label));
    await press(labels[0]); await sleep(1500); const e = await page.evaluate(() => [window.__run.gold, window.__run.hp]);
    await load(); await press('Продолжить'); await scene('Walk'); await sleep(900);
    const f = await page.evaluate(() => [window.__run.gold, window.__run.hp]);
    ok(JSON.stringify(e) === JSON.stringify(f) && (await now())[0] === a[0] + 1, `«${labels[0]}»: исход сохранён (золото и HP ${f}), тропа дальше`);
  }
  console.log(fails.length ? `ОШИБОК ${fails.length}` : 'чисто');
  await browser.close();
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
