/* Сквозной забег касаниями от заставки до итогов, кусками до ~55 с: каждый кусок перезагружает страницу и жмет «Продолжить».
 * NODE_PATH=$(npm root -g) node scripts/playtest/full-run.cjs --only=915x412|1280x800 [--mode=run|lose|rescue|lich] [--fresh] [--budget=40] [--dpr=1] [--honest]
 * Сохранение между кусками - /tmp-файл (--state=путь). Повторять, пока не напечатает «ЗАБЕГ ОКОНЧЕН».
 * Подставлено: HP врага со 2-го хода (в первом бою - с 5-го), HP героя ниже 40 -> 100, Щит 5000 против Лича и смертельных ударов, золото перед покупками и покером.
 * --honest: ничего не подставлять, забег до первой смерти. Без него забег кончается у ворот Кхарадуна (дальше - deep-run.cjs).
 * По пути: журнал плашек «Открыт артефакт» (где вышла, что было на экране), открытое до и после перезагрузки.
 * Телефон берет у круга оба дара, планшет пропускает; неожиданный гость: первый доступный ответ.
 * Кадры - docs/playtest/v0.14/raw/run-<экран>-<NN>-<имя>.png */
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const argv = process.argv.slice(2);
const opt = (k, d) => (argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.14/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), mode = opt('mode', 'run'), [w, h] = id.split('x').map(Number);
const HONEST = argv.includes('--honest'), TAG = HONEST ? 'honest' : mode;
const STATE = opt('state', path.join(os.tmpdir(), `fullrun-${TAG}-${id}.json`)), BUDGET = Number(opt('budget', 40)) * 1000;
const T0 = Date.now(), late = (ms = 0) => Date.now() - T0 + ms > BUDGET;
let st = { ls: {}, nn: 0, chunk: 0, seen: [], done: {}, mid: null, plates: [], open: null };
if (!argv.includes('--fresh') && fs.existsSync(STATE)) st = JSON.parse(fs.readFileSync(STATE, 'utf8'));
const PLAN = w < 1000
  ? { 1: 'slime', 2: 'raven', 4: 'wolf', 5: 'campfire', 6: 'toad', 8: 'wraith', 9: 'campfire', 10: 'wolf' }
  : { 1: 'bard', 2: 'goblin!', 4: 'robber', 5: 'robber!', 6: 'toad', 8: 'drowned', 9: 'idol', 10: 'wraith' };
let bad = 0;
const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
class Stop extends Error {}
function auditFn() {
  const out = [], texts = [], hits = []; let top = -1; const v = window.__vp(); const sc = window.__game.scene.getScenes(true);
  for (const s of sc) { const cam = s.cameras.main;
    const walk = (o, a, root, fixed) => { const al = a * (o.alpha ?? 1); if (!o.visible || al < 0.15) return; const fx = fixed || o.scrollFactorX === 0, dx = fx ? 0 : cam.scrollX;
      if (o.type === 'Rectangle' && o.width > 640 && o.fillAlpha > 0.25 && o.input) top = Math.max(top, root.depth);
      if (o.input && o.input.enabled && o.getBounds) { const c = o.type === 'Container', b = o.getBounds(), W = c ? o.width * o.scaleX : b.width, H = c ? o.height * o.scaleY : b.height; if (Math.min(W, H) < 23.5) hits.push({ d: root.depth, t: `ЦЕЛЬ МАЛА ${o.type} ${Math.round(W)}x${Math.round(H)} @${Math.round(b.centerX - dx)},${Math.round(b.centerY)}` }); }
      if (o.list) { o.list.forEach((c) => walk(c, al, root, fx)); return; }
      if (o.type === 'Text' && o.text.trim()) { const r = o.getBounds(); texts.push({ t: o.text.replace(/\n/g, ' / ').slice(0, 60), x: r.x - dx, y: r.y, r: r.right - dx, b: r.bottom, d: root.depth, full: o.text }); } };
    s.children.list.forEach((o) => walk(o, 1, o, false)); }
  const vis = texts.filter((t) => t.d >= top); hits.filter((x) => x.d >= top).forEach((x) => out.push(x.t));
  for (const t of texts) if (/[ёЁ—–]|заклин|джокер|\{\w+\}|undefined|NaN/i.test(t.full)) out.push(`СЛОВО: «${t.t}»`);
  for (const t of vis) if (t.x < v.left - 1 || t.r > v.left + v.width + 1 || t.y < v.top - 3 || t.b > v.top + v.height + 3) out.push(`ЗА ЭКРАНОМ: «${t.t}» ${[t.x, t.y, t.r, t.b].map(Math.round)}`);
  vis.forEach((a, i) => vis.slice(i + 1).forEach((b) => { const W = Math.min(a.r, b.r) - Math.max(a.x, b.x), H = Math.min(a.b, b.b) - Math.max(a.y, b.y); if (W > 3 && H > 5) out.push(`НАЛОЖЕНИЕ ${Math.round(W)}x${Math.round(H)}: «${a.t}» / «${b.t}»`); }));
  return out;
}
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true });
  const page = await ctx.newPage(); page.setDefaultTimeout(30000);
  await page.addInitScript((ls) => { if (!localStorage.length) for (const k in ls) localStorage.setItem(k, ls[k]); }, st.ls);
  // журнал плашек: что на экране, пока она видна
  await page.addInitScript(() => { window.__plates = []; let cur = null; setInterval(() => { const G = window.__game; if (!G || !G.scene) return; const P = G.scene.getScene('Plate'), box = P && P.children && P.children.list[0]; if (!box) { cur = null; return; }
    const W = G.scene.getScene('Walk'), on = G.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate').map((s) => s.scene.key).join('+'), where = on === 'Walk' ? (W.forkOpen ? 'Walk:развилка' : W.guest ? 'Walk:гость' : W.held ? 'Walk:указ' : W.arrived ? 'Walk:вход' : W.walking ? 'Walk:идет' : 'Walk:стоит') : on;
    if (!cur || cur.box !== box) { cur = { box }; window.__plates.push(cur.r = { t: box.list.filter((o) => o.type === 'Text').map((o) => o.text).join(' '), node: window.__run.node + 1, where: [], ms: 0, at: performance.now() }); }
    cur.r.ms = Math.round(performance.now() - cur.r.at); if (box.alpha > 0.3 && !cur.r.where.includes(where)) cur.r.where.push(where); }, 40); });
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const save = async () => { const pl = await page.evaluate(() => { const p = window.__plates.map((x) => ({ ...x })); window.__plates.length = 0; return p; }); for (const p of pl) { st.plates.push(p); console.log(`  плашка [точка ${p.node}, ${p.ms} мс] ${p.t} :: ${p.where.join(', ')}`); } st.open = await page.evaluate(() => ({ prof: [...window.__save.profile.open], run: [...window.__run.opened], wait: window.__save.newArts ? [...window.__save.newArts] : null })); st.ls = await page.evaluate(() => ({ ...localStorage })); fs.writeFileSync(STATE, JSON.stringify(st)); };
  const tap = async (x, y, ms = 300) => { const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await page.touchscreen.tap(c[0], c[1]); await sleep(ms); };
  const wait = (f, a = null, t = 25000) => page.waitForFunction(f, a, { timeout: t });
  const key = () => page.evaluate(() => { const s = window.__game && window.__game.scene.getScenes(true)[0]; return s ? s.sys.settings.key : ''; });
  const leave = (k) => wait((k) => { const s = window.__game.scene.getScenes(true)[0]; return s && s.sys.settings.key !== k; }, k);
  const shot = async (n) => { const f = await page.evaluate(auditFn); const name = `run-${TAG === 'run' ? '' : TAG + '-'}${id}-${String(++st.nn).padStart(3, '0')}-${n}`; await page.screenshot({ path: path.join(OUT, `${name}.png`), timeout: 30000 }); for (const x of f) if (!st.seen.includes(x)) { st.seen.push(x); console.log(`  ? [${name}] ${x}`); } };
  const find = (text) => page.evaluate((text) => { let hit = null; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.replace(/\u00a0/g, ' ').startsWith(text)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; for (const s of window.__game.scene.getScenes(true)) [...s.children.list].sort((a, b) => a.depth - b.depth).forEach(walk); return hit; }, text);
  const press = async (text, ms = 400, t = 15000) => { const t0 = Date.now(); let at; while (!(at = await find(text)) && Date.now() - t0 < t) await sleep(200); if (!at) { ok(false, `нет надписи «${text}» (${await key()})`); await shot('NET-NADPISI'); throw new Stop('нет надписи'); } await tap(at[0], at[1], ms); };
  const run = () => page.evaluate(() => { const g = window.__run; return { node: g.node, hp: g.hp, gold: g.gold, spells: g.spells.map((s) => s.id), deck: g.deck.length, cur: g.choice >= 0 ? g.current : null, offer: g.offer && g.offer.pack.id }; });
  const B = (fn, a) => page.evaluate(([f, a]) => (0, eval)(`(${f})`)(window.__game.scene.getScene('Battle'), a), [fn.toString(), a]);
  const snapB = () => B((s) => ({ turn: s.b.turn, phase: s.b.phase, hp: s.b.hero.hp, foe: s.b.enemy.hp, ep: s.b.enemy.phase, traits: s.b.enemy.traits, energy: s.b.energy, hand: s.b.hand.map((c) => c.uid).sort().join() }));
  const pause = async (why) => { if (await key() === 'Battle' && await B((s) => !s.busy && !s.outcome)) { st.mid = await snapB(); await shot('pered-perezagruzkoi'); } else st.mid = null; await save(); throw new Stop(why); };
  const idle = async (t = 40000) => { const t0 = Date.now(); for (;;) { const q = await B((s) => ({ o: s.outcome, r: !!(s.b && !s.busy && s.hand && s.hand.length && s.hand.every((v, i) => Math.abs(v.x - s.handX(i)) < 1)), fast: s.playing && s.speed === 1 })).catch(() => ({})); if (q.o || q.r) return; if (q.fast) await tap(320, 12, 60); else if (await find('Коснись, чтобы слушать дальше')) { await shot('rech-bossa'); await tap(320, 200, 500); } else if (await page.evaluate(() => window.__run.atBoss)) await tap(320, 200, 150); /* разговор и постер босса листает касание */ if (Date.now() - t0 > t) { ok(false, `ЗАВИСАНИЕ боя > ${t / 1000} с`); await shot('ZAVISANIE'); throw new Stop('зависание'); } await sleep(150); } };

  const walk = async () => {
    await sleep(700); const r = await run(); await shot(`put-${r.node + 1}`);
    if (!st.done.bar) { st.done.bar = 1; for (const k of ['icon-reactions', 'icon-deck', 'icon-bag']) { const at = await page.evaluate((k) => { const o = window.__game.scene.getScene('Walk').children.list.find((c) => c.texture && c.texture.key === k); return [o.x, o.y]; }, k); await tap(...at, 600); await shot(`polosa-${k}`); await tap(...at, 400); if (await page.evaluate(() => !!window.__game.scene.getScene('Walk').overlay?.open)) { await press('Закрыть'); } } }
    const W = (f) => page.evaluate(`(() => { const s = window.__game.scene.getScene('Walk'); return ${f}; })()`);
    await tap(await W('s.poiX - s.cameras.main.scrollX'), 300); ok(await W('s.walking || s.hero.x > 60'), `тропа ${r.node + 1}: герой пошел по касанию`);
    for (;;) {
      await wait(() => { const s = window.__game.scene.getScene('Walk'); return (s.hero.x >= s.stopX - 1 && !s.walking) || s.children.list.some((o) => o.depth === 700); });
      if (!(await W('s.children.list.some((o) => o.depth === 700)'))) break;
      const n0 = await run(), e = await page.evaluate(() => window.__game.scene.getScene('Walk').guest.texture.key.slice(6)); await sleep(500); await shot(`gost-${e}`);
      const o = D.surprises.find((x) => x.id === e).options.find((x) => (x.cost || 0) <= n0.gold); await press(o.label, 700); await shot(`gost-${e}-itog`); const n1 = await run();
      ok(await page.evaluate((e) => window.__run.surprised.includes(e), e), `гость ${e}: «${o.label}», HP ${n0.hp} -> ${n1.hp}, золото ${n0.gold} -> ${n1.gold}, артефактов ${n0.spells.length} -> ${n1.spells.length}`);
      await press('Дальше', 200); await wait(() => !window.__game.scene.getScene('Walk').children.list.some((o) => o.depth === 700));
    }
    await sleep(500);
    if (r.node < 3 || r.node === 14) await shot(`doshel-${r.node + 1}`);
    await tap(await W('s.poiX - s.cameras.main.scrollX'), 300, 100);
    if (await W('s.fork')) {
      await sleep(900); await shot(`razvilka-${r.node + 1}`);
      const p = await page.evaluate((want) => { const g = window.__run, el = want && want.endsWith('!'), nm = (want || '').replace('!', ''); const o = g.options.map((i) => g.optionNode(i)); const k = Math.max(0, o.findIndex((n) => (n.id === nm || n.type === nm) && !!n.elite === !!el)); return { k, n: o.length, names: o.map((x) => (x.id || x.type) + (x.elite ? '!' : '')) }; }, PLAN[r.node]);
      const cw = p.n > 2 ? 201 : 272; console.log(`развилка ${r.node}: ${p.names} -> ${p.names[p.k]}`);
      await tap(320 - (p.n * cw + (p.n - 1) * 8) / 2 + cw / 2 + p.k * (cw + 8), 200, 50);
    }
    await leave('Walk');
  };
  const rune = () => page.evaluate(() => { const l = window.__game.scene.getScenes(true)[0].children.list.filter((o) => o.type === 'Container' && (o.depth === 500 || o.depth === 940)).pop(); const c = l && l.list.filter((o) => o.type === 'Container' && o.input && o.y < 340)[3]; return c && [c.x, c.y]; });
  const D = {};
  const encounter = async () => {
    await sleep(900); const r = await run(); let u = `${r.node}-${r.cur.id || r.cur.type}`;
    if (r.cur.type === 'campfire') {
      await wait(() => !window.__game.scene.getScene('Encounter').blocker); await shot(`kostyor-${u}`);
      if (!(await page.evaluate(() => window.__run.eventDone))) { if (!st.done.temper) { st.done.temper = 1; if (!HONEST) await page.evaluate(() => { window.__run.gold = Math.max(window.__run.gold, 8); }); await press('Закалить', 600); await shot('zakalka-oplata'); await press('Заплатить', 700); await shot('zakalka-vybor'); const p0 = await page.evaluate(() => window.__run.deck.reduce((a, c) => a + c.power, 0)); await tap(...await rune(), 3600); ok(await page.evaluate(() => window.__run.deck.reduce((a, c) => a + c.power, 0)) > p0, 'костер: руна закалена'); await shot('zakalka-itog'); }
        if (await find('Отдохнуть') && (await run()).hp < 100) await press('Отдохнуть', 1500); }
      await press('В путь', 500, 25000);
    } else {
      const ev = D.events.find((e) => e.id === r.cur.id), pk = ev.options.find((o) => o.minigame);
      if (pk && !st.done.poker && r.node === 4 && Date.now() - T0 > 12000) await pause('покер - с нового куска');
      const t0 = Date.now(); const lb = ev.options.map((o) => o.label); let on = null; while (!on && Date.now() - t0 < 15000) { on = await find(lb[0]); await sleep(250); } await wait(() => !window.__game.scene.getScene('Encounter').blocker).catch(() => 0); await sleep(700); await shot(`sobytie-${u}`);
      if (await page.evaluate(() => window.__run.eventDone)) { await press(D.ok); return leave('Encounter'); }
      if (pk && !st.done.poker && r.node === 4) { if (!HONEST) await page.evaluate(() => { window.__run.gold = Math.max(window.__run.gold, 40); }); await press(pk.label); await wait(() => window.__game.scene.isActive('Poker')); return poker(); }
      const o = ev.options.find((x) => !x.minigame && x.dice && (x.cost || 0) <= r.gold) || ev.options.find((x) => !x.minigame && (x.cost || 0) <= r.gold && x.cost === undefined);
      console.log(`событие ${r.cur.id}: «${o.label}»`); await press(o.label, 600); if (o.dice) await shot(`kubik-${u}`);
      const at = await rune(); if (at) { await shot(`vybor-${u}`); await tap(...at, 500); }
      const t1 = Date.now(); while (!(await find(D.ok)) && Date.now() - t1 < 20000) { await tap(320, 12, 500); } await sleep(500); await shot(`iskhod-${u}`); await press(D.ok);
    }
    await leave('Encounter');
  };
  const poker = async () => {
    await sleep(1200); await shot('poker-vhod'); await press('Сесть', 700); let last = '', n = 0;
    while (await key() === 'Poker') {
      if (Date.now() - T0 > BUDGET + 8000) { console.log('  покер не доигран в этом куске'); await save(); throw new Stop('покер'); }
      const q = await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); return { b: s.row.filter((o) => o.list && o.alpha > 0.9).map((o) => ({ t: o.list.filter((c) => c.type === 'Text').map((c) => c.text.replace(/\u00a0/g, ' ')).join(), x: o.x, y: o.y })), street: s.h && s.h.street }; });
      const hit = ['Встать', 'Чек', 'Колл', 'Олл-ин', D.ok].map((l) => q.b.find((b) => b.t.startsWith(l))).find(Boolean);
      if (!hit) { await tap(320, 12, 200); continue; }
      if (q.street !== last) { last = q.street; n++; await shot(`poker-${q.street}`); }
      await tap(hit.x, hit.y, 400);
    }
    st.done.poker = 1; ok(n > 1, `покер: улиц ${n}`); let n2 = 0; for (; n2 < 8 && await key() === 'Encounter'; n2++) { await sleep(700); const at = await find(D.ok); if (at) await tap(...at, 900); } ok(await key() !== 'Encounter', `выход из покера: касаний «Дальше» ${n2}`); await leave('Encounter');
  };
  const battle = async () => {
    const r = await run(), foe = r.cur.id, tag = `${foe}${r.cur.elite ? '-elita' : ''}`; const fresh = !st.mid;
    if (fresh) { await wait(() => { let h = 0; window.__game.scene.getScene('Battle').children.list.forEach((o) => { if (o.type === 'Text' && o.depth === 151 && o.alpha > 0.9) h++; }); return h >= 3; }, null, 8000).then(async () => { await sleep(150); await shot(`vstuplenie-${tag}`); }).catch(() => console.log(`  вступление ${tag} не поймано`)); }
    await idle();
    if (st.mid) { const now = await snapB(), a = JSON.stringify(st.mid), b = JSON.stringify(now); ok(a === b, `«Продолжить» посреди боя ${tag}: ход ${now.turn} ${now.phase}${a === b ? ', все совпало' : ` было ${a} стало ${b}`}`); await shot(`prodolzhit-${tag}`); st.mid = null; }
    let ph = await B((s) => s.b.enemy.phase);
    for (let k = 0; k < 40; k++) {
      const q = await B((s) => { if (s.outcome) return { over: s.outcome }; const b = s.b, H = b.hand; let best = null;
        for (let m = 1; m < 1 << H.length; m++) { const u = H.filter((_, i) => m >> i & 1); if (u.length > 4) continue; const p = b.preview(u.map((c) => c.uid)); if (!p || !p.affordable) continue; const v = b.phase === 'atk' ? p.score.total : -p.willTake * 100 * (1 - p.dodge / 100) + p.heal * 60 + p.score.total / 1000; if (!best || v > best.v) best = { v, u: u.map((c) => c.uid) }; }
        return { ph: b.phase, turn: b.turn, hp: b.hero.hp, ehp: b.enemy.hp, max: b.enemy.maxHp, ep: b.enemy.phase, tr: b.enemy.traits.join(), best: best && best.u, die: b.phase === 'def' && !!best && b.preview(best.u).willTake >= b.hero.hp }; });
      if (q.over) break;
      if (foe === 'lich' && q.ep !== ph) { ph = q.ep; console.log(`  Лич: фаза ${ph + 1}, пассивки ${q.tr}`); await shot(`lich-faza-${ph + 1}`); }
      if (late()) await pause('время');
      if (!HONEST && q.ph === 'atk' && q.turn >= (st.done.honest ? 2 : 5)) await B((s, f) => { const e = s.b.enemy, n = f === 'lich' && e.def.phases[e.phase + 1]; e.hp = Math.min(e.hp, n ? Math.round(e.maxHp * n.from) + 100 : 1); s.refreshUi(); }, foe);
      if (!HONEST && q.hp < 40) { console.log(`  HP ${q.hp} -> 100 (подставлено)`); await B((s) => { s.b.hero.hp = 100; s.refreshUi(); }); }
      if (!HONEST && q.die && foe !== 'lich') console.log(`  СМЕРТЕЛЬНО: лучшая Защита не спасает (HP ${q.hp}), Щит 5000 подставлен`);
      if (!HONEST && (q.die || foe === 'lich') && q.ph === 'def') await B((s) => { s.b.heroShield = 5000; s.refreshUi(); });
      if (!q.best) { console.log('  нет розыгрыша, «Пропустить»'); await press('Пропустить'); await idle(); continue; }
      for (const u of q.best) await tap(...await B((s, u) => { const v = s.hand.find((v) => v.card.uid === u); return [v.x, v.y]; }, u), 120);
      const sel = await B((s, u) => u.every((x) => s.selected.has(x)) && s.selected.size === u.length, q.best); ok(sel, `${tag} ход ${q.turn} ${q.ph}: рун ${q.best.length}, HP ${q.hp}, враг ${q.ehp}/${q.max} [${q.tr}]`);
      if (q.turn === 1) await shot(`boy-${tag}-${q.ph}`);
      await tap(470, 372, 300); 
      if (foe === 'lich' && q.ph === 'atk') { const got = await wait(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy || s.outcome || s.children.list.filter((o) => o.type === 'Text' && o.depth === 151 && o.alpha > 0.9).length >= 3; }).then(() => B((s) => !!s.busy && !s.outcome)); if (got) await shot(`lich-polosa-${q.turn}`); }
      await idle();
    }
    const o = await B((s) => s.outcome); if (HONEST) console.log(`  бой ${tag}: ${o}`); else ok(o === 'win', `бой ${tag}: ${o}`); st.done.honest = 1; if (o !== 'win') { await leave('Battle'); return; }
    { if (foe === 'lich') await shot('lich-pobeda'); for (let i = 0; i < (foe === 'lich' ? 160 : 40) && !(await find('В лавку')) && !(await find(D.ok)); i++) await tap(320, 12, 250); await sleep(300); await shot(`pobeda-${tag}`); await press((await find('В лавку')) ? 'В лавку' : D.ok); }
    await leave('Battle');
  };
  const pack = async (n) => { // открытый пак: выбрать среднюю карту и взять
    for (let i = 0; i < 40 && !(await find('Взять')); i++) await tap(320, 12, 250);
    await sleep(500); await shot(`pak-${n}`); const shut = await page.evaluate(() => window.__run.offer.cards.filter((c) => c.kind === 'spell' && !window.__save.profile.open.includes(c.spell.id)).map((c) => c.spell.id)); ok(!shut.length, `пак ${n}: закрытых артефактов нет ${shut}`);
    if (!st.done.eye) { st.done.eye = 1; await tap(274, 331, 700); await shot('pak-glaz'); ok(await find('К награде'), 'глаз: пак спрятан, есть «К награде»'); await press('К награде', 600); }
    await tap((await page.evaluate(() => window.__run.offer.cards.length)) === 4 ? 246 : 320, 170, 350); await shot(`pak-${n}-vybran`); const full = await page.evaluate(() => { const g = window.__run, c = g.offer.cards[Math.floor((g.offer.cards.length - 1) / 2)]; return c.kind === 'spell' && g.spells.length >= 5; });
    if (full) { for (let i = 0; i < 2; i++) await press(i ? 'Пак пропадет' : 'Не брать ничего', 500); } else await press('Взять');
    for (let i = 0; i < 20 && await page.evaluate(() => !!window.__run.offer); i++) { await sleep(400); await tap(320, 56, 200); }
    ok(!(await page.evaluate(() => !!window.__run.offer)), `пак ${n} разобран, артефактов ${(await run()).spells.length}`);
  };
  const shop = async () => {
    await sleep(900); let r = await run(); const u = `s${r.node}`;
    if (r.offer) { ok(r.offer === 'spellRare', `лавка ${r.node}: открыт пак элиты «${r.offer}», золото ${r.gold}`); await pack(`elita-${r.node}`); ok((await run()).gold >= r.gold, 'пак элиты бесплатный (замена артефакта продает старый)'); }
    await sleep(400); await shot(`lavka-${r.node}`);
    if (late(8000)) await pause('время');
    if (!st.done[u]) { st.done[u] = 1; let slot = r.node % 3; if (HONEST) slot = await page.evaluate(() => { const g = window.__run, p = g.packs.map((x, i) => (x && g.packOnSale(i) && g.gold >= g.packPrice(x) ? (/^spell/.test(x.id) ? 2 : 1) : 0)), m = Math.max(...p); return m ? p.indexOf(m) : -1; }); else await page.evaluate(() => { window.__run.gold = Math.max(window.__run.gold, 30); window.__game.scene.getScene('Shop').renderAll(); }); const g0 = (await run()).gold; if (slot >= 0) await tap(112 + slot * 208, 214, 300); else console.log(`  золота ${g0}, паки не по карману`);
      if (slot < 0) { /* мимо */ } else if ((await run()).gold < g0) await pack(`kuplen-${r.node}`); else ok(false, `лавка ${r.node}: касание пака ${slot + 1} не купило`); }
    const act = !st.done.reroll ? 'reroll' : !st.done.remove ? 'remove' : ''; // закалки в лавке нет с 0.13.30
    if (act && !HONEST) { st.done[act] = 1; await page.evaluate(() => { window.__run.gold = 40; window.__game.scene.getScene('Shop').renderAll(); }); const a = await run(); await tap({ reroll: 113, remove: 320 }[act], 370, 600); await shot(`lavka-${act}`); if (act !== 'reroll') await tap(...await rune(), 500); const b = await run(); ok(b.gold < a.gold && (act !== 'remove' || b.deck === a.deck - 1), `лавка: ${act}, золото ${a.gold} -> ${b.gold}, колода ${a.deck} -> ${b.deck}`); }
    await tap(527, 370, 300); await leave('Shop');
  };
  const prepare = async () => { // круг перед дорогой
    await wait(() => !window.__game.scene.getScene('Prepare').busy); await sleep(700); await shot('krug');
    if ((await run()).spells.length >= 2) await press('В дорогу'); // страницу открыли заново, дары уже взяты
    else if (w < 1000 && mode === 'run') {
      await press('За 1 рекламу', 300); await wait(() => window.__run.offer); await sleep(500); await pack('krug'); await sleep(900);
      for (let i = 1; i < 3; i++) { await press(i === 1 ? 'За 2 рекламы' : 'Еще 1 реклама', 300); await wait((i) => window.__run.gifts.views === i, i); await sleep(500); }
      await shot('krug-vybor'); await press('Взять', 1100); ok((await run()).spells.length === 2, 'оба дара взяты'); await shot('krug-posle'); await press('В дорогу');
    } else await press('Пропустить');
    await leave('Prepare');
  };
  const lichBars = async () => { // полосы новых фаз: HP Лича опускается до порога, «Ударить» касанием
    await idle();
    for (let i = 0; i < 2; i++) {
      await B((s) => { const b = s.b, e = b.enemy, n = e.def.phases[e.phase + 1]; b.hero.hp = 100; b.heroShield = 5000; e.hp = Math.round(e.maxHp * n.from) + 50; e.shield = 0; s.refreshUi(); });
      const p0 = await B((s) => s.b.enemy.phase); let got = false;
      for (let k = 0; k < 4 && !got; k++) {
        if (await B((s) => s.b.phase) === 'atk') { const c = await B((s) => { const v = s.hand.find((v) => s.b.preview([v.card.uid]).affordable && v.card.power >= 1 && !v.card.cursed); return [v.x, v.y]; }); await tap(...c, 150); await tap(470, 372, 100); }
        else { await B((s) => { s.b.heroShield = 5000; }); await press('Пропустить', 100); }
        const t = Date.now(); while (Date.now() - t < 25000) { const q = await B((s) => ({ n: s.children.list.filter((o) => o.type === 'Text' && o.depth === 151 && o.alpha > 0.9).map((o) => o.text), idle: !s.busy })); if (q.n.length >= 3 || (q.n.length && Date.now() - t > 9000)) { got = true; await sleep(200); await shot(`faza-${p0 + 2}-polosa`); console.log('  полоса:', q.n.join(' | ')); break; } if (q.idle) break; await sleep(60); }
      }
      ok(got, `полоса фазы ${p0 + 2}`); await idle(); console.log('  пассивки', await B((s) => s.b.enemy.traits.join()));
    }
    await B((s) => s.openEnemyState()); await sleep(500); await shot('okno'); throw new Stop('конец');
  };
  const special = async () => { // поражение и спасение фонарем: HP героя 1, обе фазы пропущены касанием
    await idle(); await B((s, c) => { s.b.hero.hp = 1; if (c) window.__save.profile.lantern.charged = true; s.refreshUi(); }, mode === 'rescue');
    for (let i = 0; i < 6 && !(await B((s) => s.outcome).catch(() => 'x')); i++) { await press('Пропустить'); await idle(); }
    await sleep(1500); await shot('smert'); await leave('Battle'); await sleep(1500); const k = await key(); await shot(`posle-${k}`);
    ok(k === (mode === 'lose' ? 'Result' : 'Walk'), `после смерти: ${k}, HP ${(await run()).hp}, сохранение забега ${await page.evaluate(() => window.__save.hasRun())}`);
    if (k === 'Result') { await press('К костру'); await leave('Result'); await sleep(1500); await shot('glavnyi'); ok(!(await find('Продолжить')), 'после поражения «Продолжить» нет'); }
    throw new Stop('конец');
  };
  try {
    await page.goto(`http://localhost:${opt('port', '5231')}/?insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}${mode === 'run' ? '' : mode === 'lich' ? '&node=11' : '&node=2'}`); await wait(() => window.__game && window.__game.scene.isActive('Splash')); await sleep(1100); if (!st.chunk) { await sleep(700); await shot('zastavka'); }
    await tap(320, 200, 300); await wait(() => window.__game.scene.isActive('Title')); await sleep(900);
    Object.assign(D, await page.evaluate(async () => { const d = await import('/src/core/data.ts'), u = await import('/src/core/surprise.ts'); return { surprises: u.SURPRISES, ok: d.STR.ok, events: d.EVENTS }; }));
    if (!st.chunk++) { await shot('glavnyi'); await press('Новый забег'); } else { if (st.chunk === 2) await shot('glavnyi-prodolzhit'); await press('Продолжить'); }
    await leave('Title');
    if (st.open) { await sleep(400); const now = await page.evaluate(() => ({ prof: [...window.__save.profile.open], run: [...window.__run.opened] })); const gone = st.open.prof.filter((x) => !now.prof.includes(x)), twice = now.run.filter((x, i) => now.run.indexOf(x) !== i); ok(!gone.length && !twice.length, `после перезагрузки: открыто ${now.prof.length} (было ${st.open.prof.length}), за забег ${now.run.length}${gone.length ? `, пропало ${gone}` : ''}${twice.length ? `, дважды ${twice}` : ''}`); }
    for (;;) {
      const k = await key(), r = await run(); console.log(`${Math.round((Date.now() - T0) / 1000)}s ${k} точка ${r.node + 1} HP ${r.hp} золото ${r.gold} артефакты ${r.spells}`);
      if (mode !== 'run' && k === 'Battle') await (mode === 'lich' ? lichBars : special)();
      if (k === 'Gates') { await sleep(1500); await shot('vorota'); await save(); console.log(`плашек за забег ${st.plates.length}, открыто ${st.open.run.length}`); console.log('ЗАБЕГ ОКОНЧЕН: ворота'); break; }
      if (k === 'Result') { await sleep(1500); await shot('itogi'); const rec = await page.evaluate(() => ({ r: window.__save.profile.runHistory[0], has: window.__save.hasRun() })); ok(rec.r && rec.r.end === (HONEST ? 'lose' : 'win') && !rec.has, `запись: ${JSON.stringify(rec)}`); await press('К костру'); await leave('Result'); await sleep(1200); await shot('glavnyi-posle'); await press('Статистика', 600); await shot('dnevnik'); await save(); console.log('ЗАБЕГ ОКОНЧЕН'); break; }
      if (late(k === 'Battle' ? 5000 : 10000)) await pause('время');
      await ({ Prepare: prepare, Vista: () => leave('Vista'), Walk: walk, Encounter: encounter, Battle: battle, Shop: shop, Poker: poker })[k](); await sleep(250);
    }
  } catch (e) { if (!(e instanceof Stop)) { ok(false, `СБОЙ ${e.message.split('\n')[0]} (${await key().catch(() => '')})`); await shot('SBOY').catch(() => 0); await save().catch(() => 0); } else console.log(`стоп: ${e.message}`); }
  await browser.close(); console.log(`кусок ${st.chunk}, ${Math.round((Date.now() - T0) / 1000)} с, проблем ${bad}`); process.exit(bad ? 1 : 0);
})();
