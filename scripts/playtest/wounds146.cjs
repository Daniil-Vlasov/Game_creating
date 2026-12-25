/* 0.14.6: рана от пробитого Щита - строка прогноза в Защите и удар, правила в глоссарии.
 * NODE_PATH=$(npm root -g) node scripts/playtest/wounds146.cjs --only=915x412|1280x800 [--part=wound|heal|king] [--port=5231]. Рука и враг подставлены. */
const { chromium } = require('playwright'); const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.14/raw'), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const b = await chromium.launch(), page = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, e.stack)); page.on('console', (m) => { if (m.type() === 'error' && !/403/.test(m.text())) ok(false, m.text()); });
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`);
  const scene = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k), shot = (n) => page.screenshot({ path: `${OUT}/${id}-146-${n}.png` });
  const tapText = async (s, sc) => { const p = await page.evaluate(([s, sc]) => { let hit; const walk = (o) => { if (o.type === 'Text' && o.text === s && o.visible) { const b = o.getBounds(); hit = hit || [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScene(sc).children.list.forEach(walk); if (!hit) return null; const v = window.__vp(); return [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; }, [s, sc]); ok(!!p, `кнопка «${s}»`); if (p) await page.touchscreen.tap(...p); };
  await scene('Title'); await sleep(900); const part = opt('part', 'wound');
  const seen = (part) => page.waitForFunction((part) => { let hit = false; const walk = (o) => { if (o.type === 'Text' && o.visible && o.alpha > 0.9 && o.text.replace(/\u00a0/g, ' ').includes(part)) hit = true; (o.list || []).forEach(walk); }; window.__game.scene.getScene('Battle').children.list.forEach(walk); return hit; }, part, { timeout: 25000, polling: 30 }).then(() => true, () => false);
  const confirm = () => page.evaluate(() => { window.__game.scene.getScene('Battle').onConfirm(); });
  const hpNow = () => page.evaluate(() => window.__game.scene.getScene('Battle').b.hero.hp);
  // бой в Защите: своя рука, свой удар врага
  const fight = async (node, runes, intent, set) => {
    await page.evaluate(([node]) => { const g = window.__run; g.reset(); g.node = node; g.place = node === 23 ? 12 : 2; g.choice = 0; window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start('Battle'); }, [node]);
    await sleep(300); await scene('Battle'); if (node === 23) { await page.waitForFunction(() => { let hit = false; const walk = (o) => { if (o.type === 'Text' && o.visible && /слушать/.test(o.text)) hit = true; (o.list || []).forEach(walk); }; window.__game.scene.getScene('Battle').children.list.forEach(walk); return hit; }, null, { timeout: 25000 }).then(async () => { await sleep(600); await page.touchscreen.tap(w * 0.873, h * 0.06); /* кнопка речи, под ней такая же у боя */ }, () => ok(false, 'речь короля не началась')); await sleep(5000); } await page.waitForFunction(() => { const S = window.__game.scene.getScene('Battle'); return S.b && !S.busy && S.b.phase === 'atk'; }, null, { timeout: 25000 }).catch(() => {}); await sleep(3500);
    for (let i = 0; i < 6 && await page.evaluate(() => window.__game.scene.getScene('Battle').b.phase) === 'atk'; i++) { await page.evaluate(() => window.__game.scene.getScene('Battle').onSkip()); await sleep(1600); }
    await page.evaluate(([runes, intent, set]) => { const S = window.__game.scene.getScene('Battle'), b = S.b; new Function('b', set)(b); if (intent) b.enemy.intent = intent; const vs = Object.values(S).find((v) => Array.isArray(v) && v[0] && v[0].card && v[0].x !== undefined); vs.slice(0, runes.length).forEach((v, i) => { v.card.element = runes[i][0]; v.card.power = runes[i][1]; v.card.cost = 1; }); vs.slice(0, runes.length).forEach((v) => S.toggle(v)); }, [runes, intent, set]); await sleep(700);
  };
  if (part === 'wound') {
 await tapText('Глоссарий', 'Title'); await sleep(600); await shot('rules');
  await page.evaluate(() => { const g = window.__run; g.reset(); g.node = 4; g.place = 2; g.choice = 0; window.__game.scene.getScene('Title').scene.start('Battle'); }); await scene('Battle'); await sleep(4200);
  for (let i = 0; i < 8 && await page.evaluate(() => window.__game.scene.getScene('Battle').b.phase) === 'atk'; i++) { await tapText('Пропустить', 'Battle'); await sleep(1500); } await sleep(1500);
  const r = await page.evaluate(() => { const S = window.__game.scene.getScene('Battle'), b = S.b; b.enemy.intent = { type: 'heavy', value: 600 }; b.heroShield = 0; let best = null; for (const c of b.hand) for (const d of b.hand) for (const e of b.hand) { const u = [...new Set([c.uid, d.uid, e.uid])], p = b.preview(u); if (p && !p.dodge && p.willTake > 15 && p.willTake < 80 && (!best || Math.abs(p.willTake - 40) < Math.abs(best.t - 40))) best = { u, t: p.willTake }; } if (!best) return null; const vs = Object.values(S).find((v) => Array.isArray(v) && v[0] && v[0].card && v[0].x !== undefined); for (const v of vs.filter((v) => best.u.includes(v.card.uid))) S.toggle(v); return best; });
  ok(!!r, `прогноз раны: ${r && r.t}`); await sleep(900); await shot('preview');
  await confirm(); ok(await seen('−' + r.t + ' HP'), 'число раны стоит'); await sleep(150); await shot('hit'); await sleep(1500); ok(r && 100 - await hpNow() === r.t, `рана как в прогнозе: ${100 - await hpNow()}`);
  }
  if (part === 'heal') {
  await fight(4, [['earth', 9], ['earth', 6]], { type: 'multi', hits: 3, value: 230 }, 'b.enemy.resist = null;'); await confirm(); ok(await seen(', −'), 'итог серии называет потерю HP'); await sleep(200); await shot('series');
  await fight(4, [['earth', 5], ['water', 5]], { type: 'attack', value: 400 }, ''); ok(await seen('лечить нечего'), 'полные HP: лечить нечего'); await shot('full');
  await fight(4, [['earth', 5], ['water', 5]], { type: 'attack', value: 400 }, 'b.hero.hp = 90;'); ok(await seen('Лечит 10 HP'), '90 HP: лечит 10'); await shot('heal');
  }
  if (part === 'mend') {
    await page.evaluate(() => { const g = window.__run; g.reset(); g.node = 8; g.place = 6; g.choice = 0; window.__game.scene.getScene('Title').scene.start('Battle'); }); await scene('Battle'); await page.waitForFunction(() => { const S = window.__game.scene.getScene('Battle'); return S.b.phase === 'atk' && !S.busy; }, null, { timeout: 45000 }); await sleep(3500);
    await page.evaluate(() => { const S = window.__game.scene.getScene('Battle'), b = S.b; b.hero.hp = 50; b.enemy.hp = 1; b.enemy.shield = 0; const vs = Object.values(S).find((v) => Array.isArray(v) && v[0] && v[0].card && v[0].x !== undefined); S.toggle(vs[0]); }); await sleep(600);
    await confirm(); await page.waitForFunction(() => { let hit = false; const walk = (o) => { if (o.type === 'Text' && o.visible && /После боя/.test(o.text)) hit = true; (o.list || []).forEach(walk); }; window.__game.scene.getScene('Battle').children.list.forEach(walk); return hit; }, null, { timeout: 25000 }).catch(() => ok(false, 'нет строки лечения')); await sleep(1500); await shot('mend');
  }
  if (part === 'king') { await fight(23, [['fire', 5], ['water', 5]], { type: 'attack', value: 700 }, 'b.enemy.resist = "fire"; b.dark = [];'); await shot('king'); }
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await b.close(); process.exit(bad ? 1 : 0);
})();
