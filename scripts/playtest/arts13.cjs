/* v0.13.5: 50 новых артефактов - бета, глоссарий, пак, окно предмета, бой, костер, кузница, лавка, встреча.
 * NODE_PATH=$(npm root -g) node scripts/playtest/arts13.cjs --only=915x412|1280x800 [--part=book,pack,fight,road] [--port=5231] [--dpr=1] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), parts = opt('part', 'book,pack,fight,road').split(','), [w, h] = id.split('x').map(Number);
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

  const NEW = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../src/data/spells.json'), 'utf8')).spells.slice(70), by = (n) => NEW.find((s) => s.id === n);
  const give = (...ids) => `g.spells = ${JSON.stringify(ids.map(by))};`;
  ok(NEW.length === 50 && NEW.filter((s) => s.where === 'deep').length === 15, 'артефактов 50, из них 15 только внизу');
  if (has('book')) {
    await page.evaluate(() => { const p = window.__profile; if (p) p.seen = []; });
    await page.goto(`http://localhost:${opt('port', '5231')}/?test=gates&adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(900);
    await press('Новый забег'); await scene('Beta'); await sleep(500);
    for (let p = 0; p < 4; p++) { await tap(await page.evaluate(() => { const v = window.__vp(); return [(v.originX + v.zoom * 61) / v.dpr, (v.originY + v.zoom * 86) / v.dpr]; }), 250); await shot(`arts-beta${p}`); await page.evaluate(() => 0); if (p < 3) await press('Далее', 300); }
  }
  if (has('pack')) {
    for (const [i, ids] of [['insideOut', 'ladder', 'goldTooth'], ['sieve', 'mustard', 'whiteHeat']].entries()) {
      await start('Shop', `g.node=${i ? 20 : 6}; g.choice=0; g.gold=30; g.wonHere=true; g.offer = { pack: { id:'spell', name:'Пак артефактов', icon:'pack-spell', price:5, show:3, take:1, choose:1, pick:1 }, cards: ${JSON.stringify(ids.map((x) => ({ kind: 'spell', spell: by(x) })))} };`);
      await sleep(2600); await shot(`arts-pack${i}`);
    }
  }
  if (has('fight')) {
    await fight('guard', give('drill', 'lockpick', 'starMap', 'measure', 'whiteHeat') + "g.curios=['slab','bandage'];"); await ready(); await sleep(400); await shot('arts-fight0');
    await act("const e=s.b.enemy; e.shield=600; e.addBurn(200,3); const h=s.hand.slice(0,3); h.forEach((v,i)=>{ v.card.element=i?e.resist||'fire':'air'; v.card.power=5; s.selected.add(v.card.uid); }); s.updatePreview();"); await sleep(400); await shot('arts-fight1');
    const hp0 = await S('return s.b.enemy.hp'); await press('Ударить', 900); await shot('arts-fight2'); await sleep(900); await shot('arts-fight3');
    await wait(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy; }); ok(await S('return s.b.enemy.hp') < hp0, 'Бурав: Щит не помешал');
    await S('s.openItem ? s.openItem(0) : 0');
    await fight('golem', give('stoppedClock', 'bootNail', 'scarHide') + 'g.hp=100;'); await ready();
    await act("s.b.turn = 2; s.b.skip(); s.b.skip(); s.b.hero.maxHp = s.b.hero.hp = 1e6; s.b.finishTurn(); s.updateIntent(false); s.updateHeroUi();"); await sleep(500);
    const c3 = await S("return [s.b.turn, s.b.phase, s.b.enemy.intent.type].join()"); ok(c3 === '3,atk,stagger', `Сломанные часы: третий ход враг пропускает: ${c3}`); await shot('arts-clock');
  }
  if (has('road')) {
    await start('Encounter', "g.node=21; g.place=9; g.choice=0; g.hp=40; Object.defineProperty(g,'current',{configurable:true,get:()=>({type:'campfire'})});" + give('firewood', 'smithApron', 'goldTooth'));
    await sleep(900); ok(await label('+40 HP'), 'костер: 30/2+25'); ok(await label('(+4)') || await label('(+5)') || await label('(+6)'), 'закалка с фартуком'); await shot('arts-camp');
    await start('Forge', 'delete g.current; g.node=19; g.place=9; g.choice=0; g.gold=40;' + give('workMitten', 'dwarfTag', 'heavyAnvil')); await sleep(900); ok(await label('Слить две руны: 7'), 'слияние дешевле'); await shot('arts-forge');
    await start('Shop', 'g.node=6; g.choice=0; g.gold=30; g.wonHere=true; g.offer=null;' + give('oldFriend', 'copybook', 'honestScales')); await sleep(1800); await shot('arts-shop'); ok(await label('(даром)') || await label('бесплатно'), 'обновление даром');
    await start('Encounter', "g.node=6; g.choice=0; g.gold=20; Object.defineProperty(g,'current',{configurable:true,get:()=>({type:'event',id:'ford'})});" + give('roadBook')); await sleep(1500);
    await page.evaluate(() => { const s = window.__game.scene.getScene('Encounter'); s.applyAndShow({ result: { gold: 5 }, template: 'Нашел кошель. {gold}', roll: undefined }); }); await sleep(2500); ok(await label('золота за встречу'), 'строка путевой книги'); await shot('arts-meet');
  }
  await browser.close(); console.log(bad ? `ошибок ${bad}` : 'все проверки прошли'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
