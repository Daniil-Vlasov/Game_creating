/* v0.13.8: энергия в колоде, рост героя на тропе и в событии, вкладка «Забеги».
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0138.cjs --only=915x412|1280x800 [--dpr=1] [--port=5231] */
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const browser = await chromium.launch(); const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const scene = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k, { timeout: 30000 });
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-0138-${n}.png`) });
  const start = async (key, f) => { await page.evaluate(([key, f]) => { const g = window.__run; g.reset(); new Function('g', f)(g); window.__game.scene.getScenes(true)[0].scene.start(key); }, [key, f]); await sleep(200); await scene(key); await sleep(900); };
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(900);
  await page.evaluate(async () => { const { openDiary } = await import('/src/ui/diary.ts'); const s = window.__game.scene.getScene('Title'), P = window.__save.profile, at = Date.now();
    const R = (end, killer, node, artifacts, lantern, ms) => ({ end, killer, node, artifacts, lantern, ms, at });
    const A = ['livingWater', 'fullCup', 'dewLeaf', 'makerMark', 'golemHeart'];
    P.runHistory = [R('lose', 'lich', 14, A, true, 3024000), R('lose', 'snuffer', 26, A, true, 5400000), R('win', null, 26, A, false, 6400000), R('quit', null, 1, A.slice(0, 2), false, 155000), R('lose', 'robber', 13, A, false, 900000)];
    openDiary(s); });
  await sleep(700); const tab = await page.evaluate(() => { let hit; const walk = (o) => { if (o.type === 'Text' && o.text === 'Забеги') { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScene('Title').children.list.forEach(walk); const v = window.__vp(); return hit && [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; });
  ok(!!tab, 'вкладка «Забеги»'); if (tab) { await page.touchscreen.tap(...tab); await sleep(600); } await shot('runs');
  await start('Walk', "g.node=13; g.place=6; g.choice=Math.max(0,[0,1,2].findIndex((i)=>{try{return g.optionNode(i).type==='enemy'}catch{return false}})); g.enemyOf=()=>Object.getPrototypeOf(g).enemyOf.call(g,{type:'enemy',id:'robber'});"); 
  await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); s.hero.x = s.stopX - 1; }); await sleep(900); await shot('walk');
  await page.evaluate(async () => { const { openDeck } = await import('/src/ui/deckOverlay.ts'); const g = window.__run; for (let i = 0; i < 5; i++) g.deck.push({ ...g.deck[i], uid: 9000 + i, power: 20 - (i >> 1), rarity: 'epic' }); openDeck(window.__game.scene.getScene('Walk')); }); await sleep(500); await shot('deck');
  await page.evaluate(async () => { const { openDeckPicker } = await import('/src/ui/deckPicker.ts'); const s = window.__game.scene.getScene('Walk'); openDeckPicker(s, 'Выбери руну', () => 0); }); await sleep(500); await shot('picker');
  await start('Encounter', 'g.node=17; g.place=8; g.choice=2;'); await shot('event');
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
