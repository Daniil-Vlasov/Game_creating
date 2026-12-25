/* 0.14.6: рана от пробитого Щита - строка прогноза в Защите и удар, правила в глоссарии.
 * NODE_PATH=$(npm root -g) node scripts/playtest/wounds146.cjs --only=915x412|1280x800 [--port=5231]. Рука и враг подставлены. */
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
  await scene('Title'); await sleep(900); await tapText('Глоссарий', 'Title'); await sleep(600); await shot('rules');
  await page.evaluate(() => { const g = window.__run; g.reset(); g.node = 4; g.place = 2; g.choice = 0; window.__game.scene.getScene('Title').scene.start('Battle'); }); await scene('Battle'); await sleep(4200);
  for (let i = 0; i < 8 && await page.evaluate(() => window.__game.scene.getScene('Battle').b.phase) === 'atk'; i++) { await tapText('Пропустить', 'Battle'); await sleep(1500); } await sleep(1500);
  const r = await page.evaluate(() => { const S = window.__game.scene.getScene('Battle'), b = S.b; b.enemy.intent = { type: 'heavy', value: 600 }; b.heroShield = 0; let best = null; for (const c of b.hand) for (const d of b.hand) for (const e of b.hand) { const u = [...new Set([c.uid, d.uid, e.uid])], p = b.preview(u); if (p && !p.dodge && p.willTake > 15 && p.willTake < 80 && (!best || Math.abs(p.willTake - 40) < Math.abs(best.t - 40))) best = { u, t: p.willTake }; } if (!best) return null; const vs = Object.values(S).find((v) => Array.isArray(v) && v[0] && v[0].card && v[0].x !== undefined); for (const v of vs.filter((v) => best.u.includes(v.card.uid))) S.toggle(v); return best; });
  ok(!!r, `прогноз раны: ${r && r.t}`); await sleep(900); await shot('preview');
  await page.evaluate(() => window.__game.scene.getScene("Battle").onConfirm()); 
  await page.waitForFunction(() => window.__game.scene.getScene('Battle').b.hero.hp < 100, null, { timeout: 25000 }); const hp = await page.evaluate(() => window.__game.scene.getScene('Battle').b.hero.hp);
  ok(r && 100 - hp === r.t, `рана как в прогнозе: ${100 - hp}`);
  await page.waitForFunction((hp) => window.__game.scene.getScene('Battle').barHp === hp, hp, { timeout: 15000 }).catch(() => {}); await sleep(250); await shot('hit');
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await b.close(); process.exit(bad ? 1 : 0);
})();
