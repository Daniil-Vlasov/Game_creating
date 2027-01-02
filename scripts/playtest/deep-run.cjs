/* Сквозной проход касаниями по ссылке беты (с v0.13.11 и тракт, --from=0), враги гибнут с одного удара: от точки --from до --to (или до итога забега).
 * NODE_PATH=$(npm root -g) node scripts/playtest/deep-run.cjs --only=915x412|1280x800 [--from=0|12|13|16|18|20|21|23] [--to=13] [--onehit=0] [--fork=0|1|2] [--port=5231]
 * Подставлено: со второго хода HP врага опускается до следующей фазы или до 1; бессмертие беты. Половины пути идут параллельно. */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.14/raw'); fs.mkdirSync(OUT, { recursive: true });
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
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-deep-${n}.png`) });
  const at = (x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]);
  const tapAt = async (x, y, ms = 300) => { const p = await at(x, y); await page.touchscreen.tap(p[0], p[1]); await sleep(ms); };
  const text = (t) => page.evaluate((t) => { let hit = null; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text === t) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); return hit; }, t);
  const press = async (t, ms = 350) => { for (let i = 0; i < 40; i++) { const p = await text(t); if (p) return tapAt(p[0], p[1], ms); await sleep(200); } ok(false, `нет «${t}»`); };
  const from = Number(opt('from', 12)), to = Number(opt('to', 99)), fork = Number(opt('fork', 0)), T0 = Date.now(), LIMIT = Number(opt('budget', 420)) * 1000;
  const key = () => page.evaluate(() => window.__game.scene.getScenes(true)[0]?.scene.key);
  const labels = () => page.evaluate(() => { const out = []; const s = window.__game.scene.getScenes(true)[0]; const walk = (o) => { if (!o.visible || o.alpha < 0.3) return; if (o.type === 'Text' && o.text) { const b = o.getBounds(); out.push([o.text.replace(/\u00a0/g, ' '), b.centerX, b.centerY]); } (o.list || []).forEach(walk); }; s.children.list.forEach(walk); return out; });
  const tapText = async (re, ms = 350) => { const l = (await labels()).filter((x) => re.test(x[0])).pop(); if (!l) return false; await tapAt(l[1], l[2], ms); return true; };
  await page.goto(`http://localhost:${opt('port', '5231')}/?test=gates&adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(800);
  const kit = require('../../src/data/testRuns.json').gates[0], runes = { fire: 0, air: 0, earth: 0, water: 0 }; for (const c of kit.deck) runes[c[0]]++;
  await page.evaluate((d) => localStorage.setItem('rune-trail.test.setup', JSON.stringify(d)), { route: require('../../src/data/route.json').layers.length, node: from || 12, spells: kit.spells, mastery: kit.mastery, runes, power: 1, curios: ['oil'], immortal: true, oneHit: opt('onehit', '1') === '1' });
  await page.reload(); await scene('Title'); await sleep(800);
  await press('Новый забег'); await scene('Beta'); await sleep(400); await press('В путь');
  if (!from) { await scene('Walk'); await page.evaluate(() => { const g = window.__run, keep = [g.deck, g.spells, g.mastery]; g.reset(); [g.deck, g.spells, g.mastery] = keep; window.__game.scene.getScene('Walk').scene.restart(); }); await sleep(600); }
  let last = '', stuck = 0, step = 0, crash = 0; const seen = [], fired = new Set();
  while (Date.now() - T0 < LIMIT) {
    try {
    const k = await key(); if (!k || k === 'Beta') { await sleep(200); continue; }
    const node = await run('g.node'), cur = `${k}:${node}`;
    if (cur !== last) { last = cur; stuck = 0; const what = await run('g.current.id || g.current.type'); seen.push(k); console.log(`${Math.round((Date.now() - T0) / 1000)} с  ${k} ${node + 1} ${k === 'Walk' ? '' : what}`); await sleep(700); await shot(`${String(++step).padStart(2, '0')}-${node}-${k}`); }
    if (node >= to || k === 'Result' || k === 'Portal') break;
    if (++stuck > 90) { ok(false, `застрял: ${cur}: ${(await labels()).map((x) => x[0]).join(' | ').slice(0, 400)}`); await shot('stuck'); break; }
    if (k === 'Walk') {
      const s = await page.evaluate(() => { const s = window.__game.scene.getScene('Walk'); return { x: s.poiX - s.cameras.main.scrollX, guest: s.children.list.some((o) => o.depth === 700), fork: s.forkOpen, n: window.__run.options.length }; });
      if (s.guest) { if (!(await tapText(/^(Дальше|К находке)$/))) { const d = await page.evaluate(async () => { const u = await import('/src/core/surprise.ts'); return u.SURPRISES.flatMap((x) => x.options.map((o) => o.label)); }); await tapText(new RegExp(`^(${d.join('|')})`), 700); } }
      else if (s.fork) { const cw = s.n > 2 ? 201 : 272, i = Math.min(fork, s.n - 1); await sleep(500); await shot(`fork-${node}`); await tapAt(320 - (s.n * cw + (s.n - 1) * 8) / 2 + cw / 2 + i * (cw + 8), 200, 500); }
      else await tapAt(s.x, 260, 500);
    } else if (k === 'Gates') { if (!(await tapText(/^Поднять фонарь$/))) await sleep(400);
    } else if (k === 'Battle') {
      const s = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'), b = s.b; if (!b || !s.hand) return { busy: true }; if (!s.busy && b.phase === 'atk' && b.turn > 1) { const e = b.enemy, n = e.def.phases && e.def.phases[e.phase + 1]; e.hp = Math.min(e.hp, n ? Math.round(e.maxHp * n.from) + 60 : 1); e.shield = 0; s.refreshUi(); }
        if (!s.busy && s.selected && s.selected.size) return { go: true }; const v = !s.busy && s.hand.find((v) => { const p = b.preview([v.card.uid]); return p && p.affordable && !b.dark.includes(v.card.uid); }); return { busy: s.busy, over: !!s.outcome, v: v && [v.x, v.y], ph: b.phase, ep: b.enemy.phase, turn: b.turn }; });
      if (s.over || s.busy) { if (!(await tapText(/^(Дальше|В лавку)$/))) await tapAt(320, 330, 250); }
      else if (s.go) await tapText(/^(Ударить|Защититься)$/, 300);
      else if (s.v) { if (s.ep && !seen.includes(`ph${s.ep}`)) { seen.push(`ph${s.ep}`); console.log(`     фаза ${s.ep + 1}`); } await tapAt(s.v[0], s.v[1], 150); } else await tapText(/^Пропустить$/);
    } else if (k === 'Forge' || k === 'Shop') { if (await page.evaluate(() => !!window.__run.offer)) { if (!(await tapText(/^(Не брать ничего|Пак пропадет|Оставить|Точно оставить)/))) await tapAt(320, 12, 300); } else await tapText(/^В путь$|^Дальше$/, 500);
    } else if (k === 'Stones') { if (!seen.includes('кости') && await tapText(/^Ставка/)) { seen.push('кости'); continue; } if (!(await tapText(/^(Сдаться|Встать|Уйти|Дальше)/))) await tapAt(320, 200, 300);
    } else if (k === 'Encounter') {
      if (await page.evaluate(() => !!window.__run.offer?.found && window.__game.scene.getScene('Encounter').children.list.some((o) => o.depth === 500))) { await tapText(/^(Оставить|Точно оставить)/, 500); continue; } // находка при полных местах
      if (await tapText(/^(Дальше|К находке)$/)) continue;
      // открыт выбор руны
      const at = await page.evaluate(() => { const l = window.__game.scene.getScenes(true)[0].children.list.filter((o) => o.type === 'Container' && (o.depth === 500 || o.depth === 940)).pop(); const c = l && l.list.filter((o) => o.type === 'Container' && o.input && o.y < 340)[3]; return c && [c.x, c.y]; }); if (at) { await tapAt(at[0], at[1], 600); fired.add(node); continue; }
      // закалка не закрывает костер: одна руна - и дальше
      if (fired.has(node) && await tapText(/^(В путь|Идти дальше)$/, 600)) continue;
      const o = await page.evaluate(async () => { const g = window.__run; if (window.__game.scene.getScene('Encounter').blocker) return null; if (g.current.type === 'campfire') return g.hp >= g.maxHp ? 'Закалить' : 'Отдохнуть'; const d = await import('/src/core/data.ts'); const e = d.EVENTS.find((x) => x.id === g.current.id); return ((e.kind === 'tavern' ? [...e.options].reverse() : e.options).find((x) => !x.minigame && !(x.cost > g.gold)) || {}).label; });
      if (await tapText(/^(Принять|Заплатить)/, 600)) continue;
      if (o && /^(Закалить|Отдохнуть)$/.test(o) && await tapText(new RegExp('^' + o), 700)) continue; const p = o && await text(o); if (p) await tapAt(p[0], p[1], 600); else { await tapAt(320, 12, 400); }
      if (stuck > 12 && await tapText(/^(Идти дальше|В путь|Уйти)/)) continue;
    } else await sleep(300);
    await sleep(80);
    } catch (e) { if (++crash > 40) throw e; await sleep(250); } // сцена как раз менялась
  }
  const node = await run('g.node'), k = await key();
  if (node < to && k !== 'Result' && k !== 'Portal') { console.log((await labels()).map((x) => x[0]).join(' | ').slice(-420)); await shot('late'); }
  ok(node >= to || k === 'Result' || k === 'Portal', `дошел: ${k}, точка ${node + 1}`);
  if (k === 'Result') { await sleep(2000); await shot('result'); if (opt('onehit', '1') !== '1') ok(seen.includes('ph1') && seen.includes('ph2'), 'босс прошел все три фазы'); }
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
