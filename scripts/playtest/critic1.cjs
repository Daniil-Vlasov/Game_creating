/* v0.13.4: правки по ревью критика 0.13.1 - фонарь, костер и таверна здоровому, окно босса, надписи боя.
 * NODE_PATH=$(npm root -g) node scripts/playtest/critic1.cjs --only=915x412|1280x800 [--part=lift,rest,tavern,boss,foe,rise,vs] [--port=5231] [--dpr=1] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'lift,rest,boss,foe,rise,vs').split(','), [w, h] = id.split('x').map(Number);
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
  const S = (f, a) => page.evaluate(([f, a]) => new Function('s', 'a', `return (async () => { ${f} })()`)(window.__game.scene.getScene('Battle'), a), [f, a]);
  const act = (f) => page.evaluate((f) => { new Function('s', f)(window.__game.scene.getScene('Battle')); }, f);
  const label = (t) => page.evaluate((t) => { let hit = false; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.includes(t)) hit = true; (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true)[0].children.list.forEach(walk); return hit; }, t);
  if (has('lift')) {
    await start('Gates', "g.node=12; g.place=8; g.gold=9; g.hp=100;"); await sleep(900); await shot('lift-0');
    // время замедлено, чтобы снимки успевали за движением
    await page.evaluate(() => { const s = window.__game.scene.getScene('Gates'); s.time.timeScale = s.tweens.timeScale = 0.12; }); await press('Поднять фонарь', 0);
    for (let i = 1; i <= 12; i++) { await sleep(350); await shot(`lift-${i}`); }
    await page.evaluate(() => { const s = window.__game.scene.getScene('Gates'); s.time.timeScale = s.tweens.timeScale = 1; }); await sleep(2600); await shot('lift-open'); await scene('Walk'); ok(true, 'герой ушел в ворота');
  }
  if (has('rest')) {
    await start('Encounter', "g.node=15; g.place=9; g.choice=0; g.hp=100; g.typeAt=0; const n=g.optionNode; g.optionNode=()=>({type:'campfire'}); Object.defineProperty(g,'current',{configurable:true,get:()=>({type:'campfire'})});").catch(() => 0);
    await sleep(900); ok(await label('Ты и так здоров'), 'костер закрыт здоровому'); await shot('rest-camp');
  }
  if (has('tavern')) {
    await start('Encounter', "g.node=3; g.choice=0; g.hp=100; g.gold=20; Object.defineProperty(g,'current',{configurable:true,get:()=>({type:'event',id:'tavern'})});");
    await sleep(1800); ok(await label('ты и так здоров'), 'таверна не берет золото со здорового'); await shot('rest-tavern');
  }
  if (has('boss')) {
    await fight('ringer'); await ready();
    await act("const g=window.__run; g.hp=57; Object.defineProperty(g,'isLastNode',{configurable:true,get:()=>true}); s.b.enemy.def={...s.b.enemy.def,name:'Обезумевший король: Шимелл 3',boss:true}; s.b.enemy.hp=0; s.victory();");
    await wait(() => { let hit = false; const s = window.__game.scene.getScene('Battle'); const walk = (o) => { if (o.type === 'Text' && o.text === 'Дальше') hit = true; (o.list || []).forEach(walk); }; s.children.list.forEach(walk); return hit; });
    await sleep(500); await shot('boss-win'); ok(await label('Итого'), 'золото по строкам'); await press('Дальше'); await scene('Result'); ok(true, 'дальше итог забега');
  }
  if (has('foe')) {
    await fight('golem'); await ready(); await sleep(600); await S('s.openEnemyState()'); await sleep(600); ok(await label('25 % HP ('), 'голем: готовое число'); await shot('golem-state');
    await fight('guard'); await ready(); await sleep(500);
    await act("const e=s.b.enemy, c=s.hand.find((v)=>v.card.element===e.resist)||s.hand[0]; if(c.card.element!==e.resist) c.card.element=e.resist; s.toggle ? s.toggle(c) : 0; s.selected.add(c.card.uid); s.updatePreview();"); await sleep(400); ok(await label('½ Силы, враг устойчив'), 'предупреждение об устойчивости'); await shot('resist');
    await act("s.selected.clear(); s.b.enemy.intent={type:'block',value:900}; s.b.phase='def'; s.updateIntent(false); s.updatePreview();"); await sleep(300); ok(await label('Враг не ударит'), 'враг не ударит'); await shot('calm');
    await act("s.b.enemy.intent={type:'attack',value:520}; s.updateIntent(false); s.shownShield=1144; s.updateHeroUi(); s.playHit({index:0,hits:1,damage:520,blocked:520,taken:0,shieldLeft:624});"); await sleep(420); await shot('blocked');
    await act("s.spellRow; s.slots[0].showNumber && s.spellPopup(s.slots[0], '+100', 400);"); await sleep(200); await shot('popup');
  }
  if (has('rise')) {
    await fight('guard'); await ready();
    await act("const b=s.b; b.enemy.damageDirect(b.enemy.hp); s.playRise(b.enemy.hp);"); await sleep(1100); ok(await label('Встает!'), 'Встает! по центру'); await shot('rise2');
    await sleep(1200); await S('s.openEnemyState()'); await sleep(500); ok(await label('Уже вставал'), 'уже вставал'); await shot('risen2');
  }
  if (has('vs')) { await fight('rats'); await sleep(1700); await shot('vs-rats2'); }
  await browser.close(); console.log(bad ? `ошибок ${bad}` : 'все проверки прошли'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
