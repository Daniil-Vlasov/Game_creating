/* v0.13.1: жители глубины - постер, бой, подготовка удара и ее срыв, стая редеет, Вечный дозор.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0131.cjs --only=915x412|1280x800 [--foe=rats,guard,...] [--part=foes,moves] [--port=5231] [--dpr=1] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'foes,moves').split(','), [w, h] = id.split('x').map(Number);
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
  const NODE = { rats: 16, guard: 17, spider: 18, golem: 18, coals: 20, ringer: 21, furnace: 24, shade: 25, king: 18, brood: 21 };
  // бой с нужным врагом: подменяем врага точки, дальше сцена идет сама
  const fight = async (foe, extra = '') => {
    const n = NODE[foe];
    await page.evaluate(([foe, n, extra]) => {
      const g = window.__run; g.reset(); g.node = n; g.place = g.prevPlace = n < 19 ? 8 : n < 23 ? 9 : 10; g.gold = 30; g.choice = 0;
      g.enemyOf = () => { const G = Object.getPrototypeOf(g); return G.enemyOf.call(g, { type: 'enemy', id: foe, elite: foe === 'king' || foe === 'brood' }); };
      new Function('g', extra)(g); window.__game.scene.getScenes(true)[0].scene.start('Battle');
    }, [foe, n, extra]); await sleep(150); await scene('Battle');
  };
  const ready = () => wait(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy && s.b.phase === 'atk'; });
  const foes = opt('foe', Object.keys(NODE).join(',')).split(',');
  if (has('foes')) for (const f of foes) { await fight(f); await sleep(1700); await shot(`vs-${f}`); await ready(); await sleep(700); await shot(`foe-${f}`); }
  const hurt = (share) => page.evaluate(async (share) => {
    const s = window.__game.scene.getScene('Battle'), b = s.b, ev = []; const d = b.enemy.damageDirect(Math.floor(b.enemy.hp * share)); ev.push({ k: 'enemyDamage', amount: d, hp: b.enemy.hp, source: 'bolt' }); b.hearNews(ev);
    s.busy = true; for (const e of ev) await s.playEvent(e); s.updateIntent(false); s.updateEnemyUi(); s.busy = false; return [b.enemy.intent.type, b.enemy.packLeft, b.enemy.risen];
  }, share);
  if (has('moves')) {
    await fight('golem'); await ready(); await sleep(500); ok((await page.evaluate(() => window.__game.scene.getScene('Battle').b.enemy.intent.type)) === 'charge', 'голем готовит удар'); await shot('charge');
    const p = hurt(0.4); await sleep(500); await shot('snap'); ok((await p)[0] === 'stagger', 'удар сорван'); await sleep(500); await shot('stagger');
    await fight('rats'); await ready(); ok((await hurt(0.5))[1] === 3, 'в стае трое'); await sleep(600); await shot('pack-3');
    await fight('guard'); await ready(); const q = hurt(1); await sleep(1000); await shot('rise'); ok((await q)[2], 'страж встал'); await sleep(500); await shot('risen');
    await fight('ringer', "g.spells=[];"); await ready(); await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.openEnemyState(); }); await sleep(700); await shot('state');
  }
  await browser.close(); console.log(bad ? `ошибок ${bad}` : 'все проверки прошли'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
