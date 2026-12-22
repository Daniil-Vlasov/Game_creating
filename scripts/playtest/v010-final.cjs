/* v0.10-final: сквозной забег касаниями с главного экрана до итогов победы.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v010-final.cjs --only=915x412|1280x800 [--dpr=1] [--seed=7] [--from=N]
 * Подготовлено, а не сыграно: HP врага убавляется после первого хода (кроме первого боя), HP и Щит героя (Лич) и золото пополняются.
 * --from=N — начать с N-й точки (для повтора хвоста). Кадры — docs/playtest/v0.10-final/raw/<экран>-<NN>-<имя>.png.
 * На каждом кадре: тексты за экраном и друг на друге, «заклинан»/«джокер», цели меньше 24 px. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.10-final/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412');
const dev = { '915x412': { w: 915, h: 412, dpr: 2.625 }, '1280x800': { w: 1280, h: 800, dpr: 2 } }[id];
const FROM = Number(opt('from', 0));
const fails = [];
const ok = (c, what) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); if (!c) fails.push(what); };
/** Что выбирать на развилках (тип или id точки) по слоям маршрута. */
const PLAN = { 1: 'slime', 2: 'campfire', 3: 'goblin', 5: 'wolf', 6: 'campfire', 7: 'wolf', 9: 'wraith', 10: 'idol', 12: 'wraith', 13: 'chapel' };

function auditFn() {
  const out = [], texts = [], hits = []; let top = -1; const v = window.__vp();
  for (const s of window.__game.scene.getScenes(true)) {
    const cam = s.cameras.main;
    const walk = (o, a, root, fixed) => {
      const al = a * (o.alpha ?? 1); if (!o.visible || al < 0.15) return;
      const fx = fixed || o.scrollFactorX === 0; const dx = fx ? 0 : cam.scrollX;
      if (o.type === 'Rectangle' && o.width > 640 && o.fillAlpha > 0.25 && o.input) top = Math.max(top, root.depth);
      if (o.input && o.input.enabled && o.getBounds) { const b = o.getBounds(); const w = o.type === 'Container' ? o.width * o.scaleX : b.width, h = o.type === 'Container' ? o.height * o.scaleY : b.height; if (Math.min(w, h) < 23.5) hits.push({ d: root.depth, t: `ЦЕЛЬ МАЛА ${o.type} ${Math.round(w)}×${Math.round(h)} @${Math.round(b.centerX - dx)},${Math.round(b.centerY)}` }); }
      if (o.list) { o.list.forEach((c) => walk(c, al, root, fx)); return; }
      if (o.type === 'Text' && o.text.trim()) { const r = o.getBounds(); texts.push({ t: o.text.replace(/\n/g, ' / ').slice(0, 60), full: o.text, x: r.x - dx, y: r.y, r: r.right - dx, b: r.bottom, d: root.depth, fx }); }
    };
    s.children.list.forEach((o) => walk(o, 1, o, false));
  }
  const vis = texts.filter((t) => t.d >= top);
  hits.filter((h) => h.d >= top).forEach((h) => out.push(h.t));
  for (const t of vis) {
    if (/заклин|джокер|\{\w+\}|undefined|NaN/i.test(t.full)) out.push(`СЛОВО: «${t.full}»`);
    if (t.fx || window.__game.scene.getScenes(true)[0].sys.settings.key !== 'Walk') if (t.x < v.left - 1 || t.r > v.left + v.width + 1 || t.y < v.top - 3 || t.b > v.top + v.height + 3) out.push(`ЗА ЭКРАНОМ: «${t.t}» ${[t.x, t.y, t.r, t.b].map(Math.round)}`);
  }
  for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
    const a = vis[i], b = vis[j]; const w = Math.min(a.r, b.r) - Math.max(a.x, b.x), h = Math.min(a.b, b.b) - Math.max(a.y, b.y);
    if (w > 3 && h > 5) out.push(`НАЛОЖЕНИЕ ${Math.round(w)}×${Math.round(h)}: «${a.t}» / «${b.t}»`);
  }
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: Number(opt('dpr', 0)) || dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = ${Number(opt('seed', 7))}; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const cdp = await ctx.newCDPSession(page);
  const css = (x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]);
  const tap = async (x, y, ms = 350) => { const c = await css(x, y); await page.touchscreen.tap(c[0], c[1]); await sleep(ms); };
  const touch = async (type, x, y) => { const c = await css(x, y); await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: c[0], y: c[1] }] }); };
  const key = () => page.evaluate(() => { const s = window.__game.scene.getScenes(true)[0]; return s ? s.sys.settings.key : ''; });
  const waitFn = (f, a = null, t = 90000) => page.waitForFunction(f, a, { timeout: t });
  const leave = (k) => waitFn((k) => { const s = window.__game.scene.getScenes(true)[0]; return s && s.sys.settings.key !== k; }, k);
  const seen = new Set(); let nn = Number(opt("nn", FROM * 10));
  const shot = async (n) => {
    const found = await page.evaluate(auditFn); const name = `${id}-${String(++nn).padStart(2, '0')}-${n}`;
    await page.screenshot({ path: path.join(OUT, `${name}.png`), timeout: 60000 });
    for (const f of found) if (!seen.has(f)) { seen.add(f); console.log(`  ? [${name}] ${f}`); }
  };
  const find = (text) => page.evaluate((text) => {
    let hit = null;
    const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.replace(/\u00a0/g, ' ').startsWith(text)) { const b = o.getBounds(); hit = [b.centerX - (o.scrollFactorX === 0 ? 0 : o.scene.cameras.main.scrollX), b.centerY]; } (o.list || []).forEach(walk); };
    for (const s of window.__game.scene.getScenes(true)) [...s.children.list].sort((a, b) => a.depth - b.depth).forEach(walk);
    return hit;
  }, text);
  const press = async (text, wait = 30000) => {
    const t0 = Date.now(); let at;
    while (!(at = await find(text)) && Date.now() - t0 < wait) await sleep(250);
    if (!at) { ok(false, `нет надписи «${text}» (${await key()})`); await shot('NET-NADPISI'); return false; }
    await tap(at[0], at[1]); return true;
  };
  await page.goto(`http://localhost:5231/?adapt=0${FROM ? `&node=${FROM}` : ''}`);
  await waitFn(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title')); await sleep(1500);
  const D = await page.evaluate(async () => { const d = await import('/src/core/data.ts'); return { ok: d.STR.ok, won: d.STR.runWon, events: d.EVENTS, n: d.ROUTE_LAYERS.length }; });
  const run = () => page.evaluate(() => ({ node: window.__run.node, hp: window.__run.hp, gold: window.__run.gold, cur: window.__run.choice >= 0 ? window.__run.current : null, spells: window.__run.spells.length, deck: window.__run.deck.length }));

  const walk = async () => {
    await sleep(900); const r = await run(); await shot(`put-${r.node + 1}`);
    if (r.node === 1 || (FROM && r.node === FROM)) { // окна верхней полосы
      for (const [k, n] of [['icon-bag', 'sumka'], ['icon-deck', 'koloda']]) {
        const at = await page.evaluate((k) => { const o = window.__game.scene.getScene('Walk').children.list.find((c) => c.texture && c.texture.key === k); return [o.x, o.y]; }, k);
        await tap(...at, 700); await shot(n); await tap(...at, 500);
      }
    }
    for (let leg = 0; leg < 2; leg++) {
      await touch('touchStart', 560, 220);
      const how = await waitFn(() => { const s = window.__game.scene.getScene('Walk'); return !s.sys.isActive() || s.arrived ? 'arrived' : s.forkOpen ? 'fork' : false; }).then((h) => h.jsonValue());
      await touch('touchEnd', 560, 220);
      if (how === 'arrived') break;
      await sleep(900); await shot(`razvilka-${r.node + 1}`);
      const pick = await page.evaluate((want) => { const g = window.__run; const o = g.options.map((i) => g.optionNode(i)); const k = Math.max(0, o.findIndex((n) => n.type === want || n.id === want)); return { k, n: o.length, names: o.map((x) => x.id || x.type) }; }, PLAN[r.node]);
      console.log(`развилка ${r.node}: ${pick.names} → ${pick.names[pick.k]}`);
      await tap(320 - (pick.n * 172 + (pick.n - 1) * 14) / 2 + 86 + pick.k * 186, 190, 500);
      ok(await page.evaluate(() => !window.__game.scene.getScene('Walk').forkOpen), `развилка ${r.node}: выбор касанием`);
    }
    await leave('Walk');
  };

  /** Четвёртая доступная руна окна выбора (deckPicker, глубина 500). */
  const firstRune = () => page.evaluate(() => { const l = window.__game.scene.getScenes(true)[0].children.list.filter((o) => o.type === 'Container' && o.depth === 500).pop(); const c = l.list.filter((o) => o.type === 'Container' && o.input && o.y < 340)[3]; return [c.x, c.y]; });
  const free = () => waitFn(() => { const s = window.__game.scene.getScene('Encounter'); return s.sys.isActive() && !s.blocker; });
  const encounter = async () => {
    await sleep(700); const r = await run();
    if (r.cur.type === 'campfire') {
      await shot(`kostyor-${r.node}`);
      if (r.node < 5) { await press('Закалить', 5000); await sleep(600); await shot('vybor-runy'); await tap(...await firstRune(), 800); await shot('zakalka'); } else await press('Отдохнуть', 5000);
      await press(D.ok, 60000); await shot(`kostyor-itog-${r.node}`);
    } else {
      await free(); await sleep(300); await shot(`sobytie-${r.cur.id}`);
      const ev = D.events.find((e) => e.id === r.cur.id);
      const poker = ev.options.find((o) => o.minigame);
      if (poker && r.node === 4) {
        await page.evaluate(() => { window.__run.gold = Math.max(window.__run.gold, 40); }); await press(poker.label); await waitFn(() => window.__game.scene.getScene('Poker').sys.isActive()); await pokerHand(); return;
      }
      const o = ev.options.find((x) => !x.minigame && (x.dice || x.cost === undefined) && (x.cost || 0) <= r.gold);
      console.log(`событие ${r.cur.id}: «${o.label}»`);
      await press(o.label); await sleep(500); if (o.dice) { await shot(`brosok-${r.cur.id}`); await tap(320, 60, 600); await tap(320, 60, 600); }
      await free().catch(() => {}); await sleep(300); await shot(`iskhod-${r.cur.id}`); await press(D.ok);
    }
    await leave('Encounter');
  };
  const pokerHand = async () => {
    await sleep(1200); await shot('poker-vhod'); await press('Сесть'); await sleep(800);
    const streets = new Set();
    for (let i = 0; i < 200 && (await key()) === 'Poker'; i++) {
      const st = await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); const b = s.row.filter((o) => o.list && o.alpha > 0.9).map((o) => ({ t: o.list.filter((c) => c.type === 'Text').map((c) => c.text).join(), x: o.x, y: o.y })); return { b, street: s.h && s.h.street }; });
      const hit = [streets.size > 1 || i > 60 ? 'Встать' : 'Ещё раздача', 'Чек', 'Колл', 'Олл-ин', D.ok].map((l) => st.b.find((b) => b.t.replace(/\u00a0/g, ' ').startsWith(l))).find(Boolean);
      if (!hit) { await sleep(400); if (i % 4 === 3) await tap(320, 200, 100); continue; }
      if (!streets.has(st.street) && !(st.street === 'done' && !streets.size)) { streets.add(st.street); await shot(`poker-${st.street}`); if (streets.size === 1) { await press('Комбинации'); await sleep(500); await shot('poker-kombinacii'); await press('Закрыть'); } }
      await tap(hit.x, hit.y, 600);
    }
    ok(streets.size > 1, `покер: раздача сыграна (${[...streets].join(', ')})`); await waitFn(() => window.__game.scene.getScene('Encounter').sys.isActive()); await free(); await sleep(400); await shot('poker-itog'); await press(D.ok); await leave('Encounter');
  };

  const B = (fn, a) => page.evaluate(([f, a]) => (0, eval)(`(${f})`)(window.__game.scene.getScene('Battle'), a), [fn.toString(), a]);
  const idle = () => waitFn(() => { const s = window.__game.scene.getScene('Battle'); if (s.playing && s.speed === 1) s.onTapSpeedUp(); return s.outcome || (s.hand && s.hand.length && !s.busy && s.hand.every((v, i) => Math.abs(v.x - s.handX(i)) < 1)); });
  const battle = async () => {
    await sleep(500); await idle(); const r = await run(); const foe = r.cur.id; await sleep(300); await shot(`boy-${foe}-${r.node}`);
    let phases = 0, lichPhase = 0;
    for (let k = 0; k < 40; k++) {
      const st = await B((s) => {
        if (s.outcome) return { over: s.outcome };
        const b = s.b, h = b.hand; let best = null;
        for (let m = 1; m < 1 << h.length; m++) { const u = h.filter((_, i) => m >> i & 1); if (u.length > 4) continue; const p = b.preview(u.map((c) => c.uid)); if (!p || !p.affordable) continue; const v = b.phase === 'atk' ? p.score.total : -p.willTake * 100 * (1 - p.dodge / 100) + p.heal * 60 + p.score.total / 1000; if (!best || v > best.v) best = { v, u: u.map((c) => c.uid) }; }
        return { ph: b.phase, turn: b.turn, hp: b.hero.hp, ehp: b.enemy.hp, max: b.enemy.maxHp, bp: b.enemy.phase, best: best && best.u };
      });
      if (foe === 'lich' && st.bp !== undefined && st.bp !== lichPhase) { lichPhase = st.bp; console.log(`  Лич: фаза ${st.bp + 1}`); await shot(`lich-faza-${st.bp + 1}`); }
      if (st.over) break;
      const honest = r.node <= 1;
      if (!honest && st.ph === 'atk' && st.turn >= 2) await B((s, f) => { const e = s.b.enemy; const next = f === 'lich' && e.def.phases[e.phase + 1]; e.hp = next ? Math.round(e.maxHp * (next.from)) + 100 : 1; s.refreshUi(); }, foe);
      if (!honest && st.hp < 60) await B((s) => { s.b.hero.hp = 100; s.refreshUi(); });
      if (foe === 'lich' && st.ph === 'def') await B((s) => { s.b.heroShield = 5000; s.refreshUi(); }); // без артефактов Лич убивает за удар — нужны все его фазы
      if (!st.best) { await press('Пропустить'); await idle(); continue; }
      for (const u of st.best) { const c = await B((s, u) => { const v = s.hand.find((v) => v.card.uid === u); return [v.x, v.y]; }, u); await tap(...c, 180); }
      ok(await B((s, u) => u.every((x) => s.selected.has(x)) && s.selected.size === u.length, st.best), `${foe} ход ${st.turn} ${st.ph}: выбрано ${st.best.length} (HP ${st.hp}, враг ${st.ehp}/${st.max})`);
      if (st.turn === 1 || foe === 'lich') await shot(`boy-${foe}-${st.turn}-${st.ph}`);
      await tap(470, 372, 700); phases++;
      if (st.turn === 1) await shot(`boy-${foe}-${st.turn}-${st.ph}-udar`);
      await idle(); await sleep(300);
    }
    const o = await B((s) => s.outcome); ok(o === 'win', `бой ${foe}: ${o}, фаз сыграно ${phases}`);
    if (o !== 'win') return;
    if (foe === 'lich') { await waitFn(() => { let h = false; const w = (o) => { if (o.type === 'Text' && o.depth === 202) h = true; }; window.__game.scene.getScene('Battle').children.list.forEach(w); return h; }); await sleep(700); await shot('lich-pobeda'); await press(D.ok); } else { await sleep(300); await press('В лавку', 60000).catch(() => {}); }
    await leave('Battle');
  };

  const shopDone = { reroll: false, upgrade: false, remove: false };
  const shop = async () => {
    await sleep(1200); const r = await run(); await shot(`lavka-${r.node}`);
    if (r.gold < 30) { console.log(`  золото ${r.gold} → 40 (подставлено)`); await page.evaluate(() => { window.__run.gold = 40; }); await B2('renderAll'); }
    const slot = r.node % 3; const g0 = (await run()).gold;
    await tap(112 + slot * 208, 214, 500); ok((await run()).gold < g0, `лавка ${r.node}: пак ${slot + 1} куплен (${g0} → ${(await run()).gold})`);
    await tap(320, 20, 200); await tap(320, 20, 200);
    await waitFn(() => { let h = null; const w = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text === 'Взять') h = o; (o.list || []).forEach(w); }; window.__game.scene.getScene('Shop').children.list.forEach(w); return !!h; });
    await sleep(800); await shot(`pak-${r.node}`); await tap((await page.evaluate(() => window.__run.offer.cards.length)) === 4 ? 246 : 320, 170, 400); await shot(`pak-${r.node}-vybran`); await press('Взять');
    for (let i = 0; i < 12 && await page.evaluate(() => !!window.__run.offer); i++) { await sleep(700); const sell = await find('Продать «'); if (sell) { await shot('sloty-polny'); await tap(...sell); } else await tap(320, 56, 300); }
    ok(!(await page.evaluate(() => !!window.__run.offer)), `лавка ${r.node}: пак вскрыт`); await sleep(600); await shot(`lavka-${r.node}-posle`);
    const act = !shopDone.reroll ? 'reroll' : !shopDone.upgrade ? 'upgrade' : !shopDone.remove ? 'remove' : ''; shopDone[act] = true;
    if (act) {
      await page.evaluate(() => { window.__run.gold = 40; }); await B2('renderAll'); const a = await run();
      await tap({ reroll: 82, upgrade: 239, remove: 405 }[act], 370, 700); await shot(`lavka-${act}`);
      if (act !== 'reroll') await tap(...await firstRune(), 700);
      const b = await run(); ok(b.gold < a.gold && (act !== 'remove' || b.deck === a.deck - 1), `лавка: ${act}, золото ${a.gold} → ${b.gold}, колода ${a.deck} → ${b.deck}`);
    }
    if (r.spells && !shopDone.win) { shopDone.win = true; const at = await page.evaluate(() => { const s = window.__game.scene.getScene('Shop'); const b = s.spellRow.slots[0].getBounds(); return b && [b.centerX, b.centerY]; }); if (at) { await tap(...at, 600); await shot('okno-artefakta'); await tap(20, 390, 400); } }
    await tap(563, 370, 400); await leave('Shop');
  };
  const B2 = (m) => page.evaluate((m) => window.__game.scene.getScene('Shop')[m](), m);

  await shot('glavnyi'); await press('Новый забег'); await leave('Title');
  const t0 = Date.now(); const trail = [];
  for (let i = 0; i < 80; i++) {
    const k = await key(); trail.push(k); console.log(`${Math.round((Date.now() - t0) / 1000)}s ${k} ${JSON.stringify(await run())}`);
    if (k === 'Result') break;
    await ({ Walk: walk, Encounter: encounter, Battle: battle, Shop: shop })[k](); await sleep(300);
  }
  await sleep(2000); await shot('itogi-pobeda'); ok(!!(await find('К костру')), 'страница итогов');
  const rec = await page.evaluate(() => ({ r: window.__save.profile.runHistory[0], wins: window.__save.profile.stats.wins, has: window.__save.hasRun() }));
  ok(rec.r && rec.r.end === 'win' && rec.wins === 1 && !rec.has, `запись забега: ${JSON.stringify(rec)}`);
  await press('К костру'); await leave('Result'); await sleep(1500); await shot('glavnyi-posle'); await press('Статистика'); await sleep(500); await shot('dnevnik-posle');
  console.log(fails.length ? `СБОИ ${fails.length}:\n${fails.join('\n')}` : 'ВСЁ ЧИСТО');
  await browser.close(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('СБОЙ', e.message); console.log(fails.join('\n')); process.exit(2); });
