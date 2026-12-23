/* Каменные кости (v0.13.3): ставка, касания, полная игра, продолжение, приз.
 * NODE_PATH=$(npm root -g) node scripts/playtest/stones.cjs --only=915x412|1280x800 [--base=http://localhost:5231/] [--dpr=1] [--foe=0|1|2] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 30000 });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const run = (f) => page.evaluate(`(() => { const g = window.__run; return ${f}; })()`);
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-stones-${n}.png`) });
  const at = (x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]);
  const tapAt = async (x, y, ms = 300) => { const p = await at(x, y); await page.touchscreen.tap(p[0], p[1]); await sleep(ms); };
  const text = (t) => page.evaluate((t) => { let hit = null; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text === t) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); return hit; }, t);
  const press = async (t, ms = 350) => { for (let i = 0; i < 40; i++) { const p = await text(t); if (p) return tapAt(p[0], p[1], ms); await sleep(200); } ok(false, `нет «${t}»`); };
  await page.goto(`${opt('base', 'http://localhost:5231/')}?test=gates&adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(500);
  const foe = Number(opt('foe', 0));
  await page.evaluate((foe) => { const g = window.__run; g.node = 23; g.choice = 0; g.gold = 60; g.curios = []; g.runSeed = 0; while ((g.runSeed >>> 3) % 3 !== foe) g.runSeed += 8; window.__game.scene.getScenes(true)[0].scene.start('Stones'); }, foe);
  await scene('Stones'); await sleep(900); await shot(`${foe}-offer`);
  await press('Ставка: 4', 500); await shot(`${foe}-throw`);
  const st = () => page.evaluate(() => { const s = window.__game.scene.getScene('Stones'), g = window.__run.stones; return { busy: s.busy, active: window.__game.scene.isActive('Stones'), phase: g && g.phase, turn: g && g.turn, wins: g && g.wins, gold: window.__run.gold, best: g && g.phase === 'play' && g.turn === 0 ? s.qaBest() : [], left: g && g.left[0], prize: g && g.prize }; });
  let shots = 0, resumed = false, last;
  for (let k = 0; k < 200; k++) {
    const s = last = await st();
    if (s.busy) { await sleep(150); continue; }
    if (s.phase === 'end') break;
    if (s.phase === 'round') { await sleep(300); await shot(`${foe}-round`); if (await text('Продолжить') || await text('В путь')) break; await press('Еще партия, ставка 4', 500); continue; }
    if (s.turn === 0) {
      if (!resumed && shots) { // выход и возврат: та же партия
        const a = await run('JSON.stringify([g.stones, g.gold])'); await page.reload(); await scene('Title'); await sleep(600); await press('Продолжить'); await scene('Stones'); await sleep(900);
        ok(a === await run('JSON.stringify([g.stones, g.gold])'), 'после выхода та же партия'); resumed = true; continue;
      }
      if (!s.left || s.gold < 2) { await press('Сдаться', 300); continue; }
      for (const i of s.best) await tapAt(320 + (i - 2) * 66, 300, 120);
      if (shots++ < 2) await shot(`${foe}-pick`);
      await press('Бросить, ставка +2', 380); if (shots < 3) await shot(`${foe}-roll`);
    }
  }
  await sleep(1900); await shot(`${foe}-end`);
  console.log(JSON.stringify(last)); ok(last.phase === 'end' || last.phase === 'round', 'игра доиграна');
  if (last.prize) { ok(await run('g.curios.length') === 1, 'диковинка в слоте'); await press('Закрыть'); }
  await press('В путь', 900); await scene('Walk'); ok(await run('g.node === 24 && g.stones === null'), 'дальше по тропе');
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
