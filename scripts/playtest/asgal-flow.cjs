/* Асгал целиком через ссылку разраба: старт, продолжение забега, смерть с фонарем и без, 6 полян подряд настоящими сценами.
 * NODE_PATH=$(npm root -g) node scripts/playtest/asgal-flow.cjs [--part=start|run] [--only=915x412] */
const { chromium } = require('playwright');
const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.15/raw'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), [w, h] = id.split('x').map(Number), part = opt('part', 'start');
let shotLast = async () => {}, bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage();
  page.setDefaultTimeout(25000);
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const on = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k);
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-f-${n}.png`) });
  shotLast = () => shot('last-' + part);
  const text = (t, first = false) => page.evaluate(([t, first]) => { let hit = null; const v = window.__vp(); for (const s of window.__game.scene.getScenes(true)) { const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text === t && !(first && hit)) { const b = o.getBounds(); hit = [(v.originX + v.zoom * b.centerX) / v.dpr, (v.originY + v.zoom * b.centerY) / v.dpr]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); } return hit; }, [t, first]);
  const press = async (t, tries = 60) => { for (let i = 0; i < tries; i++) { const p = await text(t); if (p) { await page.touchscreen.tap(p[0], p[1]); await sleep(300); return true; } await sleep(200); } ok(false, `нет «${t}»`); await shot('miss'); return false; };
  const tapAt = async (x, y) => { const p = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await page.touchscreen.tap(p[0], p[1]); await sleep(300); };
  const url = `http://localhost:${(process.argv.find((a) => a.startsWith('--port=')) || '--port=5231').slice(7)}/?test=gates&adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`;
  await page.goto(url); await on('Title'); await sleep(700);
  await press('Новый забег'); await on('Beta'); await sleep(400); await press('Старт'); await press('Готовый набор'); await press('Асгал'); if (part === 'run') await press('Выключено'); if (part === 'start') { const p = await text('Включено', true); await page.touchscreen.tap(p[0], p[1]); await sleep(300); } await shot('beta'); await press('В путь'); await on('Wood'); await sleep(500);
  ok(await page.evaluate(() => !!window.__run.wood && window.__run.spells.length === 5), 'старт у портала Асгала');
  if (part === 'start') {
    await page.reload(); await on('Title'); await sleep(900); await shot('title'); await press('Продолжить'); await on('Wood'); ok(true, 'продолжение забега на карте');
    const die = async (lamp) => {
      await page.evaluate(async (lamp) => { const M = await import('/src/core/wood.ts'), S = window.__save, T = await import('/src/core/testRun.ts'), g = window.__run; T.beta.immortal = false; S.profile.lantern.charged = lamp; const i = M.pathsFrom(g.wood).find((i) => M.canGo(g.wood, i) && !M.quiet(g.wood, i) && M.woodMap(g.wood.seed)[i].kind === 'foe'); M.enterGlade(g.wood, i); window.__game.scene.getScenes(true).find((s) => s.scene.key !== 'Plate').scene.start('Battle'); }, lamp);
      await on('Battle'); await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy; });
      await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.def.actions; s.b.hero.hp = 1; s.b.enemy.intent = { type: 'attack', value: 9000 }; void s.onSkip(); });
      await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy; }); await page.evaluate(() => void window.__game.scene.getScene('Battle').onSkip());
    };
    await die(true).catch(async (e) => console.log(e.message, await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return JSON.stringify({ on: window.__game.scene.getScenes(true).map((x) => x.scene.key), busy: s.busy, out: s.outcome, phase: s.b.phase, turn: s.b.turn, hp: s.b.hero.hp, foe: s.b.enemy.hp, act: s.b.enemy.intent }); }))); await on('Wood').then(() => ok(true, 'фонарь вернул на карту')); await sleep(600); await shot('lamp');
    ok(await page.evaluate(() => { const g = window.__run, w = g.wood; return g.hp > 0 && !w.inside && w.done[w.at] && !w.done[w.at].won && w.trophies === 0; }), 'поляна закрыта, трофея нет');
    await die(false); await on('Result'); await sleep(900); await shot('lost'); ok(true, 'смерть без фонаря - итоги');
  } else {
    // 6 встреч подряд: касания по карте и кнопкам, врага добивает «один удар»
    for (let n = 0; n < Number(opt('n', 4)); n++) {
      const g = await page.evaluate(async () => { const M = await import('/src/core/wood.ts'), w = window.__run.wood, map = M.woodMap(w.seed), way = M.pathsFrom(w).filter((i) => M.canGo(w, i)); if (!way.length) return null; const i = way.find((i) => !M.quiet(w, i)) ?? way[0]; return { ...map[i], quiet: M.quiet(w, i) }; });
      if (!g) break;
      await tapAt(g.x, g.y); await press('Идти'); await on('Glade');
      if (g.quiet && g.kind === 'foe') { await press('К карте'); await on('Wood'); await sleep(500); continue; }
      if (g.kind === 'fire') { await on('Encounter'); await sleep(500); await press('В путь'); await on('Wood'); await sleep(500); continue; }
      await on('Battle'); await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy; });
      for (let k = 0; k < 4; k++) {
        const st = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); if (s.outcome || s.b.over) return 'over'; s.selected.clear(); s.selected.add(s.b.hand[0].uid); s.updatePreview(); s.b.phase === 'atk' ? void s.onConfirm() : void s.onSkip(); return s.b.phase; });
        if (st === 'over') break; await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy || s.outcome; });
      }
      await press('Дальше'); await on('Wood'); await sleep(500);
      if (n === 0) await shot('pack');
      ok(await page.evaluate(() => !!window.__run.offer), `${g.foe}: пак на карте`);
      // пак закрываем без выбора через логику сцены
      await sleep(3500); const skip = await text('Не брать ничего'); if (skip) { await page.touchscreen.tap(skip[0], skip[1]); await sleep(900); } else { ok(false, 'нет «Пропустить» у пака'); await shot('miss'); }
      if (await page.evaluate(() => !!window.__run.offer)) { const y = await text('Пак пропадет. Коснись еще раз'); if (y) { await page.touchscreen.tap(y[0], y[1]); await sleep(900); } }
      ok(await page.evaluate(() => !window.__run.offer), 'пак закрыт');
      await shot('packshut');
    }
    await shot('after'); console.log(await page.evaluate(() => JSON.stringify(window.__run.wood)));
  }
  await browser.close(); console.log(bad ? `ошибок ${bad}` : 'все проверки прошли'); process.exit(bad ? 1 : 0);
})().catch(async (e) => { console.log(e.message); await shotLast(); process.exit(1); });
