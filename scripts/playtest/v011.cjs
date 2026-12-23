/* v0.11: картинки мест, развилка, заставка, пассивки в бою, окно врага, победа.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v011.cjs --only=915x412|1280x800 --part=splash|walk|fork|event|foe|elite|lich|win|book [--dpr=1] [--ids=a,b] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.11/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'splash').split(','), ids = opt('ids', '').split(',').filter(Boolean);
const [w, h] = id.split('x').map(Number);
let bad = 0;
const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 0)) || (w < 1000 ? 2.625 : 2), hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 90000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const load = async (q = '?adapt=0', s = 'Title') => { await page.goto(`http://localhost:5231/${q}`); await scene(s); await sleep(900); };
  const tap = async (x, y, ms = 400) => { const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await page.touchscreen.tap(c[0], c[1]); await sleep(ms); };
  const shot = async (n) => { await page.screenshot({ path: path.join(OUT, `${id}-${n}.png`), timeout: 60000 }); };
  /** Начать сцену с заданным состоянием забега: код f(g) правит забег. */
  const start = async (key, f) => { await page.evaluate(async ([key, f]) => { const g = window.__run; g.reset(); new Function('g', f)(g); const { placeForLayer } = await import('/src/visual/places.ts'); g.place = g.prevPlace = placeForLayer(g.node); const t = window.__game.scene.getScenes(true)[0]; t.scene.start(key); }, [key, f]); await scene(key); };
  /** Наложения текста и выход за экран в открытом верхнем слое (глубина ≥ d). */
  const clean = async (n, d) => {
    const out = await page.evaluate((d) => { const s = window.__game.scene.getScenes(true)[0], v = window.__vp(), t = [], out = []; const walk = (o, dep) => { if (!o.visible || o.alpha < 0.1) return; if (o.type === 'Text' && o.text.trim() && dep >= d) { const b = o.getBounds(); t.push({ s: o.text.slice(0, 26), l: b.left, r: b.right, t: b.top + 2.5, b: b.bottom - 2.5 }); } (o.list || []).forEach((c) => walk(c, dep)); }; s.children.list.forEach((o) => walk(o, o.depth)); const sx = 0; t.forEach((a, i) => { if (a.r > v.right + 1 || a.l < v.left - 1 || a.b > 400 || a.t < 0) out.push(`за экраном «${a.s}» ${Math.round(a.l)}..${Math.round(a.r)} низ ${Math.round(a.b)}`); for (const b of t.slice(i + 1)) if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b && b.t < a.b) out.push(`«${a.s}» на «${b.s}»`); }); return out; }, d);
    ok(!out.length, `${n}: ${out.slice(0, 6).join(' | ') || 'чисто'}`);
  };
  const has = (p) => parts.includes(p);
  if (has('splash')) { await load('', 'Splash'); await sleep(1500); await shot('01-zastavka'); await tap(320, 200, 450); await shot('02-zazheg'); await scene('Title'); await sleep(1500); await shot('03-glavnyi'); }
  else await load();
  if (has('walk')) for (const n of ids.length ? ids : ['1:0', '1:1', '4:0', '14:0']) { const [l, c] = n.split(':').map(Number); await start('Walk', `g.node=${l};g.choice=${c};g.prevChoice=0;`); await sleep(1800); await shot(`10-tropa-${l}-${c}`); }
  if (has('fork')) for (const n of ids.length ? ids : ['1:0', '3:2', '10:2']) {
    const [l, p] = n.split(':').map(Number); await start('Walk', `g.node=${l};g.prevChoice=${p};`); await sleep(1300); if (n === '1:0' || ids.length === 1) await shot(`20-razvilka-tropa-${l}`);
    await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); s.hero.x = s.stopX; }); await sleep(900); await page.evaluate(() => window.__game.scene.getScene('Walk').openFork()); await sleep(1500); await shot(`21-razvilka-${l}-${p}`); await clean(`развилка ${n}`, 500);
  }
  if (has('event')) for (const e of ids.length ? ids : ['bard', 'smith']) { await start('Encounter', `g.node=8;g.choice=0;Object.defineProperty(g,'current',{configurable:true,get:()=>({type:'${e === 'campfire' ? 'campfire' : 'event'}',id:'${e}',next:[0]})});`); await sleep(2600); await shot(`30-sobytie-${e}`); await page.evaluate(() => { delete window.__run.current; }); }
  const battle = async (l, c, extra = '') => { await start('Battle', `g.node=${l};g.choice=${c};g.prevChoice=0;${extra}`); };
  const ready = () => wait(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy; });
  const B = (f) => page.evaluate(`(() => { const s = window.__game.scene.getScene('Battle'); return ${f}; })()`);
  if (has('foe')) { await battle(1, 0); await sleep(1700); await shot('40-vstuplenie'); await clean('вступление', 150); await ready(); await sleep(500); await shot('41-boy'); await B('s.openEnemyState()'); await sleep(500); await shot('42-okno-vraga'); await clean('окно врага', 300); }
  if (has('elite')) {
    await battle(10, 3); await sleep(2300); await shot('43-elita-vstuplenie'); await clean('вступление элиты', 150); await ready(); await sleep(400); await shot('44-elita-boy');
    await page.evaluate(() => { const e = window.__game.scene.getScene('Battle').b.enemy; e.shield = 900; e.setSt('burn', 240); e.setSt('weak', 25); e.setSt('vuln', 1); }).catch((e) => console.log(String(e)));
    await B('(s.updateEnemyUi(), s.openEnemyState())'); await sleep(500); await shot('45-elita-okno'); await clean('окно элиты', 300);
  }
  if (has('lich')) {
    await battle(14, 0); await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); const b = s.b; b.enemy.rolled = ['seal', 'mirror', 'tribute']; }); await ready(); await sleep(300);
    await page.evaluate(async () => { const d = await import('/src/core/data.ts'); const g = window.__run; g.spells = d.SPELLS.slice(2, 6); g.gold = 40; window.__game.scene.getScene('Battle').scene.restart(); }); await sleep(800); await sleep(1800); await shot('46-lich-vstuplenie'); await ready(); await sleep(400);
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.rolled = ['seal', 'mirror', 'tribute']; s.b.enemy.phase = 2; s.b.shiftMute?.([]); s.updateMute(); s.updateEnemyUi(); }); await sleep(500); await shot('47-lich-molchit'); await B('s.openEnemyState()'); await sleep(500); await shot('48-lich-okno'); await clean('окно Лича', 300);
  }
  if (has('blood')) {
    await battle(0, 0); await ready(); await sleep(300); const at = await B('[s.hand[0].x, s.hand[0].y, s.confirmBtn.x, s.confirmBtn.y]'); await tap(at[0], at[1], 400); await tap(at[2], at[3], 0);
    const seen = await wait(() => { const s = window.__game.scene.getScene('Battle'); const t = s.children.list.find((o) => o.type === 'Text' && o.depth === 200 && o.alpha > 0.9); if (t) { s.time.paused = true; s.tweens.pauseAll(); } return t && t.text; }).then((h) => h.jsonValue()).catch(() => null); await shot('49-krov-lipkiy'); await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.time.paused = false; s.tweens.resumeAll(); }); ok(seen === 'Липкий', `кровавое имя пассивки: ${seen}`);
    await ready(); ok(true, 'фаза доиграна');
  }
  if (has('win')) for (const [l, c, n] of [[2, 1, 'pobeda'], [10, 3, 'pobeda-elita']]) {
    await battle(l, c, 'g.gold=60;'); await ready(); await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.hp = 0; s.b.turn = 3; s.b.overkill = 900; ['steam', 'magma', 'storm'].forEach((r) => s.b.reactionsPlayed.add(r)); s.b.enemy.hp = 0; s.victory(); });
    await sleep(1100); await shot(`50-${n}-1`); await wait(() => window.__game.scene.getScene('Battle').children.list.some((o) => o.depth > 200 && o.list && o.list.some((t) => t.text === 'В лавку'))).catch(() => ok(false, 'нет кнопки «В лавку»')); await sleep(400); await shot(`51-${n}`); await clean(n, 201);
  }
  if (has('book')) {
    const press = async (text, ms = 500) => { const at = await page.evaluate((text) => { let hit = null; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(text)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; for (const s of window.__game.scene.getScenes(true)) [...s.children.list].sort((a, b) => a.depth - b.depth).forEach(walk); return hit; }, text); if (!at) { ok(false, `нет «${text}»`); return; } await tap(at[0], at[1], ms); };
    await page.evaluate(() => { const p = window.__save.profile; p.seen.push('trait:seal', 'trait:mirror'); p.seen.push('goblin'); });
    await press('Глоссарий'); await press('Состояния'); await press('Далее'); await press('Далее'); await shot('60-passivki'); await clean('пассивки 1', 900); await press('Далее'); await shot('61-passivki-2'); await clean('пассивки 2', 900); await press('Закрыть');
    await press('Статистика'); await sleep(300); await press('Враги'); await press('Далее'); await shot('62-dnevnik');
  }
  await browser.close(); console.log(bad ? `ПРОБЛЕМ: ${bad}` : 'ЧИСТО'); process.exit(bad ? 1 : 0);
})();
