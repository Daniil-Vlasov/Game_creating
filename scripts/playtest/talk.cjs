/* v0.13.19: разговоры с боссами перед постером, слова в бою, алое, вкладка дневника.
 * NODE_PATH=$(npm root -g) node scripts/playtest/talk.cjs --only=915x412|1280x800 [--boss=lich|snuffer] [--part=talk,fight,diary,resume,last] [--dpr=1] */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.13/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = opt('only', '915x412'), boss = opt('boss', 'lich'), parts = opt('part', 'talk,fight,diary').split(','), [w, h] = id.split('x').map(Number);
let bad = 0; const ok = (c, what) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); };
(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`));
  page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const wait = (f, a) => page.waitForFunction(f, a, { timeout: 25000 }).catch(async (e) => { await shot('stuck'); throw e; });
  const scene = (k) => wait((k) => window.__game && window.__game.scene.isActive(k), k);
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-talk-${boss}-${n}.png`) });
  const tap = async (p, ms = 400) => { await page.touchscreen.tap(p[0], p[1]); await sleep(ms); };
  const text = (t) => page.evaluate((t) => { let hit = null; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(t)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); if (!hit) return null; const v = window.__vp(); return [(v.originX + v.zoom * hit[0]) / v.dpr, (v.originY + v.zoom * hit[1]) / v.dpr]; }, t);
  const press = async (t, ms = 500) => { for (let i = 0; i < 80; i++) { const p = await text(t); if (p) return tap(p, ms); await sleep(200); } ok(false, `нет «${t}»`); };
  const prof = (f) => page.evaluate(`import('/src/core/save.ts').then(({ profile }) => { ${f} })`);
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(900);
  const fight = async () => { await page.evaluate((boss) => { const g = window.__run; g.reset(); g.node = boss === 'lich' ? 11 : 23; g.choice = 0; g.gold = 30; g.place = g.prevPlace = boss === 'lich' ? 6 : 12; window.__game.scene.getScenes(true)[0].scene.start('Battle'); }, boss); await sleep(200); await scene('Battle'); if (boss === 'snuffer') { await sleep(500); await page.touchscreen.tap(w / 2, h * 0.3); await sleep(4200); } }; // у короля сперва загораются лампы
  const ready = () => wait(() => { const s = window.__game.scene.getScene('Battle'); return s.b && !s.busy && s.b.phase === 'atk'; });
  const act = (f) => page.evaluate((f) => { new Function('s', f)(window.__game.scene.getScene('Battle')); }, f);
  if (parts.includes('talk')) {
    await fight(); await sleep(1500); await shot('0'); await sleep(3500); await shot('1');
    for (let i = 0; i < 8; i++) { await tap([w / 2, h * 0.6], 300); await tap([w / 2, h * 0.6], 300); }
    await sleep(900); await shot('vs'); await ready(); ok(true, 'разговор пролистан касаниями, бой начался');
    // все слова босса: ни одна строка не лезет за экран и не длиннее трех рядов
    await prof(`profile.bosses['${boss}'] = { met: ${boss === 'lich' ? 1 : 2}, end: 'lost', run: 0, last: -1 };`);
    await prof('profile.hints = []'); await fight(); await sleep(900); await tap([w / 2, h * 0.6], 350); await shot('memo'); await tap([w / 2, h * 0.6], 350); await tap([w / 2, h * 0.6], 350); await tap([w / 2, h * 0.6], 350); await tap([w / 2, h * 0.6], 700); for (let i = 0; i < 14 && !(await prof('return profile.hints')).length; i++) await tap([w / 2, h * 0.6], 450); await shot('red');
    { const n = await prof('return profile.hints'); ok(n.length >= 1, `зацепка записана: ${n}`); }; await press('Пропустить', 700); await ready(); ok(true, 'пропуск работает');
    const long = await page.evaluate(async (boss) => { const { sayText } = await import('/src/ui/speech.ts'); const d = (await import('/src/data/story.json')).default.talks[boss], s = window.__game.scene.getScenes(true)[0], out = []; for (const l of [...d.lost, ...d.beaten, ...d.killed, ...d.many, ...d.story.flat(), ...d.jabs, ...(d.after ?? []), ...d.phase.flat(), ...d.lantern, ...d.death].map((l) => l.replace(/^\d+\|/, ''))) { const t = sayText(s, 320, 310, 560, l, { size: 16, center: true }); const rows = Math.round((t.bottom - 310) / 24); if (rows > 3) out.push([rows, l]); t.parts.forEach((x) => { s.tweens.killTweensOf(x); x.destroy(); }); } return out; }, boss);
    ok(!long.length, `все строки в три ряда ${JSON.stringify(long)}`);
  }
  if (parts.includes('fight')) {
    await fight(); await sleep(1100); await press('Пропустить', 600); await ready(); await act('const e=s.b.enemy; e.hp=Math.floor(e.maxHp*0.6); s.b.hero.hp=100; s.b.heroShield=99999;'); await sleep(200); await press('Пропустить', 600);
    await wait(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.b.phase === 'def'; }); await act('s.b.heroShield=99999'); await press('Пропустить', 300);
    await wait(() => window.__game.scene.getScene('Battle').children.list.some((o) => o.depth === 170)); await sleep(1500); await shot('phase');
    for (let i = 0; i < 9; i++) await tap([w * 0.42, h * 0.5], 500); await ready(); ok(true, 'фаза прошла');
    await prof('profile.lantern = { points: 0, charged: true }'); await act('s.b.hero.hp=1; s.b.heroShield=0;'); await press('Пропустить', 600); await wait(() => { const s = window.__game.scene.getScene('Battle'); return !s.busy && s.b.phase === 'def'; }); await act('s.b.hero.hp=1; s.b.heroShield=0;'); await press('Пропустить', 300);
    await wait(() => window.__game.scene.getScene('Battle').children.list.some((o) => o.depth === 170)); await sleep(1300); await shot('lantern');
    await ready(); await act('s.b.enemy.hp=1; s.b.enemy.shield=0; s.b.dark=[];'); await sleep(200);
    const at = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'), q = s.hand.find((c) => !c.card.cursed && !s.darkMarks.has(c)), v = window.__vp(); return [(v.originX + v.zoom * q.x) / v.dpr, (v.originY + v.zoom * q.y) / v.dpr]; });
    await tap(at, 400); await press('Ударить', 300); await wait(() => window.__game.scene.getScene('Battle').children.list.some((o) => o.depth === 170)); await sleep(1300); await shot('death'); await sleep(3500); await shot('death2');
    await press(boss === 'snuffer' ? 'К порталу' : 'Дальше', 900); ok(await prof(`return profile.bosses['${boss}'].end`) === 'beaten', 'босс запомнил поражение');
  }
  if (parts.includes('resume')) { // закрыл игру посреди разговора: после «Продолжить» он начинается снова, а после разговора - уже нет
    const talking = () => page.evaluate(() => !!window.__game.scene.getScene('Battle').children.list.find((o) => o.list?.some((x) => x.type === 'Container' && x.list?.some((t) => t.text === 'Пропустить')) && o.depth > 60));
    const again = async () => { await page.reload(); await scene('Title'); await sleep(900); await press('Продолжить', 500); await scene('Battle'); await sleep(1900); };
    await fight(); await sleep(1500); ok(await talking(), 'разговор идет'); await again(); await shot('resume'); ok(await talking(), 'после перезапуска разговор снова'); ok(!(await prof(`return profile.bosses['${boss}']?.met`)), 'встреча еще не засчитана');
    await press('Пропустить', 700); await ready(); ok(await prof(`return profile.bosses['${boss}'].met`) === 1, 'встреча засчитана'); await again(); ok(!(await talking()), 'второй раз не начинается'); await ready(); ok(true, 'бой продолжен');
  }
  if (parts.includes('last')) for (const [foe, node, place] of [['robber', 3, 1], ['wraith', 9, 5], ['ringer', 15, 9]]) { // последние слова обычных врагов
    await page.evaluate(async ([foe, node, place]) => { const { enemyById } = await import('/src/core/data.ts'); const g = window.__run; g.reset(); g.node = node; g.place = g.prevPlace = place; g.gold = 30; Object.defineProperty(g, 'enemy', { value: enemyById(foe), configurable: true }); (await import('/src/core/story.ts')).lastChance.fill(1); window.__game.scene.getScenes(true)[0].scene.start('Battle'); }, [foe, node, place]);
    await sleep(300); await scene('Battle'); await sleep(900); for (let i = 0; i < 5; i++) await tap([w * 0.42, h * 0.5], 350); await ready(); await act('s.b.enemy.hp=1; s.b.enemy.shield=0; s.b.dark=[];'); await sleep(200);
    const at = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'), q = s.hand.find((c) => !c.card.cursed), v = window.__vp(); return [(v.originX + v.zoom * q.x) / v.dpr, (v.originY + v.zoom * q.y) / v.dpr]; });
    await tap(at, 400); await press('Ударить', 300); await wait(() => window.__game.scene.getScene('Battle').children.list.some((o) => o.depth === 170)); await sleep(1500); await shot(`last-${foe}`); await sleep(6000); ok(true, `${foe}: последние слова и победа`); await page.evaluate(() => { delete window.__run.enemy; });
  }
  if (parts.includes('diary')) {
    await prof("profile.hints = ['prince','boy','blood','door'];"); await page.evaluate(() => window.__game.scene.getScenes(true)[0].scene.start('Title')); await scene('Title'); await sleep(900);
    await page.evaluate(async () => { const { openDiary } = await import('/src/ui/diary.ts'); openDiary(window.__game.scene.getScene('Title')); }); await sleep(500); await press('Зацепки', 600); await shot('diary'); await press('Далее', 500); await shot('diary2');
    await prof('profile.hints = []'); await page.evaluate(() => window.__game.scene.getScenes(true)[0].scene.start('Title')); await scene('Title'); await sleep(900); await page.evaluate(async () => { const { openDiary } = await import('/src/ui/diary.ts'); openDiary(window.__game.scene.getScene('Title')); }); await sleep(500); await press('Зацепки', 600); await shot('diary-empty');
  }
  await browser.close(); console.log(bad ? `ошибок ${bad}` : 'все проверки прошли'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
