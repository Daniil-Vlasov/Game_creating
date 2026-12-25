/* v0.13.21: голоса таверн - обрывки в каждом зале, подозрения, разговоры за столом, память о прошлой игре, ни одна строка не лезет за плашку.
 * NODE_PATH=$(npm root -g) node scripts/playtest/voices.cjs --only=915x412|1280x800 [--port=5231] [--part=hall,table] */
const { chromium } = require('playwright'); const path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3), parts = opt('part', 'hall,table').split(',');
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const b = await chromium.launch(), page = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, m.text()); });
  const scene = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k, { timeout: 30000 }), shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-voice-${n}.png`) });
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(500);
  const TAV = { tavern: 'griffin', tavern_ferry: 'oar', tavern_lantern: 'lantern', tavern_crypt: 'crypt' };
  let i = 0;
  if (parts.includes('hall')) for (const t of Object.keys(TAV)) {
    await page.evaluate(async ([t, i]) => { const { ROUTE_LAYERS, ROUTE_PLACES } = await import('/src/core/data.ts'), { profile } = await import('/src/core/save.ts'); profile.stats.kills = [{}, { slime: 30 }, { lich: 1 }, { snuffer: 1 }][i]; profile.stats.runs = 3; profile.heard = { griffin: 3, oar: 1, lantern: 3, crypt: 5 };
      const g = window.__run; g.reset(); g.node = ROUTE_LAYERS.findIndex((l) => l.some((x) => x.id === t || (x.ids || []).includes(t))); g.choice = 0; g.place = ROUTE_PLACES.min[g.node]; for (let s = 1; s < 200 && g.current.id !== t; s++) g.runSeed = s * 7717; g.gold = 30; window.__game.scene.getScenes(true)[0].scene.start('Encounter'); }, [t, i++]);
    await scene('Encounter'); await sleep(5200); await shot(`${TAV[t]}-1`); await page.waitForFunction(async () => { const { profile } = await import('/src/core/save.ts'); return window.__game.scene.getScene('Encounter').children.list.filter((o) => o.depth === 18 && o.list).length === 0; }); await sleep(3200); await shot(`${TAV[t]}-2`);
  }
  // каждая строка на своем месте: внутри экрана и не выше четырех рядов
  const long = await page.evaluate(async () => { const { sayPlaque } = await import('/src/ui/speech.ts'), T = await import('/src/core/tavern.ts'), { HALL_VOICE } = await import('/src/visual/tavernArt.ts'), s = window.__game.scene.getScenes(true)[0], v = window.__vp(), out = [];
    const right = v.right ?? (v.w - v.originX) / v.zoom; const tryIt = (line, x, y, o, max) => { const p = sayPlaque(s, x, y, line, 'man', { ...o, hold: 1 }); const texts = p.root.list.filter((k) => k.type === 'Text'), top = Math.min(...texts.map((k) => k.y)), bot = Math.max(...texts.map((k) => k.y + 14)); if (bot > max || texts.some((k) => k.x + k.width > Math.max(640, right))) out.push([Math.round(bot), line]); s.tweens.killTweensOf([p.root, ...p.root.list]); p.root.destroy(); void top; };
    for (const [t, at] of Object.entries(HALL_VOICE)) for (const line of [...T.HALL[t], ...T.SUSPICION.flat()]) tryIt(line, at.x, at.y, { side: at.side, width: at.width }, at.side === 'left' ? 388 : 312);
    for (const r of Object.values(T.RIVALS)) r.chat.forEach((l) => tryIt(l, 118, 182, { width: 220, name: 'Имя' }, 262)); for (const l of [...Object.values(T.TALES).flat(2), ...T.DUO.flat(), ...Object.values(T.PAIRS).flat(2)]) tryIt(l.replace(/\{\w\}/g, 'Одноглазый возница'), 118, 182, { width: 220, name: 'Имя' }, 262); return out; });
  ok(!long.length, `все строки помещаются ${JSON.stringify(long).slice(0, 900)}`);
  if (parts.includes('table')) {
    await page.evaluate(async () => { const { profile } = await import('/src/core/save.ts'); profile.rivals = { miner: { met: 2, end: 'won', tale: 1 } }; const g = window.__run; g.reset(); g.gold = 40; g.node = 7; g.choice = 0; g.tableOpponents.seer = ['miner', 'prentice', 'knight']; window.__game.scene.getScenes(true)[0].scene.start('Poker', { table: 'seer', eventId: 'tavern_lantern', optionIndex: 1 }); });
    await scene('Poker'); await sleep(1300); await shot('greet');
    const tap = async (t) => { const p = await page.evaluate((t) => { let hit; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(t)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true)[0].children.list.forEach(walk); const v = window.__vp(); return hit && [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; }, t); if (p) await page.touchscreen.tap(...p); return !!p; };
    ok(await tap('Сесть'), 'сел за стол'); let got = 0;
    for (let k = 0; k < 260 && got < 3; k++) { const say = await page.evaluate(() => { const p = window.__game.scene.getScene('Poker').plaque; return !!(p && p.root.active); }); if (say) { await sleep(1700); await shot(`table-${++got}`); await page.waitForFunction(() => { const p = window.__game.scene.getScene('Poker')?.plaque; return !p || !p.root.active; }, null, { timeout: 20000 }).catch(() => ok(false, 'плашка зависла')); } else { (await tap('Дальше')) || (await tap('Еще раздача')) || (await tap('Чек')) || (await tap('Фолд')); await sleep(220); } }
    if (got < 2) { await shot('stuck'); console.log(await page.evaluate(() => { const p = window.__game.scene.getScene('Poker'); return JSON.stringify({ hands: p.v?.handsPlayed, ended: p.v?.ended, opps: p.opps, stacks: p.v?.stacks, gen: p.chatGen, active: window.__game.scene.getScenes(true).map((x) => x.sys.settings.key) }); })); }
    ok(got >= 2, `разговоров за столом: ${got}`); ok(await page.evaluate(async () => (await import('/src/core/save.ts')).profile.rivals.prentice?.tale === 1 || (await import('/src/core/save.ts')).profile.rivals.knight?.tale === 1), 'глава истории рассказана');
  }
  await b.close(); console.log(bad ? `ошибок ${bad}` : 'все проверки прошли'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
