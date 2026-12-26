/* v0.13.6: Гаситель - постер, три фазы, руны в темноте, игра вслепую, свет от Огня, победа, итог.
 * NODE_PATH=$(npm root -g) node scripts/playtest/boss13.cjs --only=915x412|1280x800 [--part=walk,vs,p1,p2,p3,win] [--port=5231] [--dpr=1] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.14/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'walk,vs,p1,p2,p3,win').split(','), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 45000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const run = (f) => page.evaluate(`(() => { const g = window.__run; return ${f}; })()`);
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-${n}.png`) });
  const start = async (key, f, data) => { await page.evaluate(([key, f, data]) => { const g = window.__run; g.reset(); new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key, data); }, [key, f, data]); await sleep(150); await scene(key); };
  const tap = async (p, ms = 400) => { await page.touchscreen.tap(p[0], p[1]); await sleep(ms); };
  const text = (t) => page.evaluate((t) => { let hit = null; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(t)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); if (!hit) return null; const v = window.__vp(); return [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; }, t);
  const press = async (t, ms = 500) => { for (let i = 0; i < 80; i++) { const p = await text(t); if (p) return tap(p, ms); await sleep(200); } ok(false, `нет «${t}»`); };
  const has = (p) => parts.includes(p);
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(900);
  const fight = async (extra = '') => {
    await page.evaluate((extra) => {
      const g = window.__run; g.reset(); while (!g.isLastNode) g.node++; g.place = g.prevPlace = 12; g.gold = 30; g.choice = 0;
      new Function('g', extra)(g); window.__game.scene.getScenes(true)[0].scene.start('Battle');
    }, extra); await sleep(150); await scene('Battle'); await sleep(400); for (let i = 0; i < 90 && !(await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy && s.b.phase === 'atk'; })); i++) await tap([w / 2, h * 0.3], 250); // лампы зала и разговор с боссом (v0.13.19) проверяет talk.cjs
  };
  const ready = () => wait(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy && s.b.phase === 'atk'; });
  const S = (f, a) => page.evaluate(([f, a]) => new Function('s', 'a', `return (async () => { ${f} })()`)(window.__game.scene.getScene('Battle'), a), [f, a]);
  const act = (f) => page.evaluate((f) => { new Function('s', f)(window.__game.scene.getScene('Battle')); }, f);
  const label = (t) => page.evaluate((t) => { let hit = false; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.includes(t)) hit = true; (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true)[0].children.list.forEach(walk); return hit; }, t);
  if (has('walk')) {
    await page.evaluate(() => { const g = window.__run; g.reset(); while (!g.isLastNode) g.node++; g.node--; g.choice = 0; g.place = g.prevPlace = 12; window.__game.scene.getScenes(true)[0].scene.start('Walk'); });
    await sleep(300); await scene('Walk'); await sleep(1500); await shot('boss-walk0');
    await page.evaluate(() => { const g = window.__run; g.advance(); window.__game.scene.getScene('Walk').scene.start('Walk'); }); await sleep(400); await scene('Walk'); await sleep(5200); await shot('boss-walk');
  }
  if (has('vs')) { await fight(); await sleep(1300); await shot('boss-vs'); }
  const setPhase = async (hp) => { await ready(); await act(`const e=s.b.enemy; e.hp=Math.floor(e.maxHp*${hp}); s.b.hero.hp=100; s.b.heroShield=99999;`); await press('Пропустить', 900); await wait(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.b.phase === 'def'; }); await act('s.b.heroShield=99999'); await press('Пропустить', 900); };
  if (has('p1')) {
    await fight(); await ready(); await sleep(700);
    ok(await S('return s.b.dark.length') === 2, 'первая фаза: две руны в темноте'); await shot('boss-p1');
    const at = await S('return s.hand.map((v) => [v.x, v.y, s.darkMarks.has(v), v.card.element])'); ok(at.filter((x) => x[2]).length === 2, 'две карты рубашкой вверх');
    const xy = async (p) => page.evaluate((p) => { const v = window.__vp(); return [(v.originX + v.zoom * p[0]) / v.dpr, (v.originY + v.zoom * p[1]) / v.dpr]; }, p);
    await tap(await xy(at.find((x) => x[2])), 500); ok(await label('Руна в темноте'), 'итог скрыт'); await shot('boss-blind');
    await act("const f=s.hand.find((v)=>!s.darkMarks.has(v)&&!s.selected.has(v.card.uid)); f.card.element='fire';"); 
    const f = await S("const v=s.hand.find((v)=>!s.darkMarks.has(v)&&v.card.element==='fire'); return [v.x,v.y]"); await tap(await xy(f), 400); ok(!(await label('Руна в темноте')) && await S('return s.darkMarks.size') === 0, 'выбранный Огонь осветил руны');
    await press('Ударить', 420); await shot('boss-play1'); await sleep(900); await shot('boss-play2');
    await wait(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.b.phase === 'def'; }); ok(await S('return s.b.dark.length') === 1 && await S('return s.darkMarks.size') === 1, 'в Защите оставшаяся снова спрятана'); await shot('boss-light');
    await act("s.b.hero.hp=100; s.b.heroShield=99999; window.__cw=1;");
  }
  for (const [k, hp, n] of [['p2', 0.6, 2], ['p3', 0.3, 4]]) if (has(k)) {
    await fight(); await setPhase(hp); await sleep(700); await shot(`boss-${k}-banner`); await sleep(1500); await shot(`boss-${k}-banner2`); for (let i = 0; i < 6; i++) await tap([w * 0.42, h * 0.5], 500); // плашку фазы закрывает касание
    await ready(); await sleep(1200); ok(await S('return s.b.enemy.phase') === (k === 'p2' ? 1 : 2), `${k}: фаза`); ok(await S('return s.darkMarks.size') === n, `${k}: спрятано ${n}`); await shot(`boss-${k}`);
    await S("s.openEnemyState()"); await sleep(600); await shot(`boss-${k}-state`);
  }
  if (has('dusk')) {
    // последний огонь: шаг за шагом до смерти, затем то же с горящим фонарем - герой встает, огней три
    for (const lit of [true, false]) {
      await fight(); await ready(); await page.evaluate(async (lit) => { const { profile } = await import('/src/core/save.ts'); profile.lantern = { points: 0, charged: lit }; }, lit);
      await act("s.b.burnt = 8; s.hallLights.set(2); s.b.hero.hp = 100; s.b.heroShield = 99999;"); await sleep(300); await press('Пропустить', 900);
      await wait(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.b.phase === 'def'; }); await press('Пропустить', 900);
      await ready(); if (!lit) { await sleep(500); await shot('boss-dusk1'); } ok(await S('return s.b.lights.left') === 1, 'остался один огонь');
      await act("s.b.hero.hp = 100; s.b.heroShield = 99999;"); await press('Пропустить', 900);
      await wait(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.b.phase === 'def'; }); await press('Пропустить', 600);
      await wait(() => window.__game.scene.getScene('Battle').b.lights.left === 0); await sleep(9000); await shot(`boss-dusk0-${lit ? 'lit' : 'off'}`); await scene('Result');
      ok(await page.evaluate(async () => (await import('/src/core/save.ts')).profile.lantern.charged) === lit, lit ? 'фонарь не поднял, заряд остался' : 'без фонаря забег окончен');
    }
  }
  if (has('win')) {
    await fight(); await ready(); await act("s.b.enemy.hp=1;"); await S("s.b.dark=[]; s.b.enemy.shield=0;");
    const xy = async (p) => page.evaluate((p) => { const v = window.__vp(); return [(v.originX + v.zoom * p[0]) / v.dpr, (v.originY + v.zoom * p[1]) / v.dpr]; }, p);
    await tap(await xy(await S('const v=s.hand.find((v)=>!s.darkMarks.has(v)); return [v.x,v.y]')), 400); await press('Ударить'); for (let i = 0; i < 7; i++) { await sleep(2400); await shot(`boss-die${i}`); } await sleep(1900); await shot('boss-won'); await press('К порталу'); await scene('Portal'); await sleep(2200); await shot('boss-portal'); ok(true, 'после Шимелла - портал');
  }
  await browser.close(); console.log(bad ? `ошибок ${bad}` : 'все проверки прошли'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
