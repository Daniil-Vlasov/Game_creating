/* v0.14.1: усиленные артефакты в живом бою (касания) против их описаний; фонарь у босса.
 * NODE_PATH=$(npm root -g) node scripts/playtest/arts14.cjs --only=915x412|1280x800 --part=pyre,clock,hammer,staff,valve,breath,mill,six,shackles,ambush,lantern [--port=5231]
 * Подставлено: артефакт, руны в руке, HP врага (много) и героя. Розыгрыш, пропуск и ход врага - касаниями; числа - из событий боя. */
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.14/raw'); fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), id = opt('only', '915x412'), [w, h] = id.split('x').map(Number);
const parts = opt('part', 'pyre,clock,hammer,staff,valve,breath,mill,six,shackles,ambush,lantern').split(',');
let bad = 0; const ok = (c, t) => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
(async () => {
  const browser = await chromium.launch(); const page = await (await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => ok(false, `pageerror: ${e.stack}`)); page.on('console', (m) => { if (m.type() === 'error') ok(false, `console: ${m.text()}`); });
  const scene = (k) => page.waitForFunction((k) => window.__game && window.__game.scene.isActive(k), k);
  const shot = (n) => page.screenshot({ path: path.join(OUT, `${id}-art-${n}.png`) });
  const tap = async (x, y, ms = 150) => { const p = await page.evaluate(([x, y]) => { const v = window.__vp(); return [(v.originX + v.zoom * x) / v.dpr, (v.originY + v.zoom * y) / v.dpr]; }, [x, y]); await page.touchscreen.tap(...p); await sleep(ms); };
  const S = (f, a) => page.evaluate(([f, a]) => new Function('s', 'b', 'g', 'a', f)(window.__game.scene.getScene('Battle'), window.__game.scene.getScene('Battle').b, window.__run, a), [f, a]);
  const text = (t) => page.evaluate((t) => { let hit = null; const walk = (o) => { if (!o.visible) return; if (o.type === 'Text' && o.text.startsWith(t)) { const b = o.getBounds(); hit = [b.centerX, b.centerY]; } (o.list || []).forEach(walk); }; window.__game.scene.getScenes(true)[0].children.list.forEach(walk); return hit; }, t);
  const idle = async () => { for (let i = 0; i < 260; i++) { const q = await S('return b && !s.busy && s.hand && (b.phase==="atk"||b.phase==="def") && s.hand.length===b.hand.length || !!s.outcome').catch(() => false); if (q) return sleep(120); await tap(320, 60, 90); } ok(false, 'бой завис'); await shot('zavis'); };
  /** Бой с крепким врагом: arts - артефакты, node - точка, extra - правка забега. */
  const fight = async (arts, node = 1, extra = '') => {
    await page.evaluate(async ([arts, node, extra]) => { const d = await import('/src/core/data.ts'); const g = window.__run; g.reset(); while (g.node < node) g.node++; g.place = g.prevPlace = Math.min(6, node); g.choice = 0; g.spells = arts.map((a) => d.SPELLS.find((s) => s.id === a)); new Function('g', 'save', extra)(g, window.__save); window.__game.scene.getScenes(true).filter((s) => s.scene.key !== 'Plate')[0].scene.start('Battle'); }, [arts, node, extra]);
    await sleep(300); await scene('Battle'); await idle();
    await S(`b.enemy.maxHp = b.enemy.hp = 200000; b.enemy.def.phases = undefined; b.enemy.traits = []; b.enemy.shield = 0; window.__ev = [];
      const P = Object.getPrototypeOf(b); if (!window.__wrap) { window.__wrap = 1; for (const k of ['commit','skip','finishTurn']) { const f = P[k]; P[k] = function (...a) { const r = f.apply(this, a); window.__ev.push(...(r.events || r)); if (r.score) window.__sc = r.score; return r; }; } } b.enemy.resist = null; s.refreshUi();`);
  };
  /** Руки: [[стихия, цена-ранг, Сила]...] - первые руны слева. */
  const deal = (cards) => S(`a.forEach(([el, rank, p], i) => { const c = b.hand[i]; if (!c) return; c.element = el; c.rank = rank; c.power = p; }); b.enemy.resist = null; b.enemy.shield = 0;`, cards);
  const play = async (n, name) => { // касаниями выбрать первые n рун и сыграть
    await S('window.__ev = []; window.__hp = b.enemy.hp;');
    const uids = await S('return b.hand.slice(0, a).map((c) => c.uid)', n);
    for (const u of uids) await tap(...await S('const v = s.hand.find((v) => v.card.uid === a); return [v.x, v.y];', u), 170);
    const sel = await S('return [...s.selected]'); if (sel.length !== n) { ok(false, `${name || ''}: выбрано ${sel.length} из ${n}`); }
    const pv = await S('const p = b.preview([...s.selected]); return p && { total: p.score.total, will: p.willTake }');
    if (name) await shot(name); const ph = await S('return b.phase');
    await tap(470, 372, 200); await idle(); return { ...(await S('return { ev: window.__ev, hp0: window.__hp, hp: b.enemy.hp, sc: window.__sc && { total: window.__sc.total, track: window.__sc.track, base: window.__sc.base, steps: window.__sc.steps.filter((x) => x.kind === "spell" || x.kind === "mult").map((x) => x.popup || x.text) } }')), pv, ph };
  };
  const skip = async () => { await S('window.__ev = []'); const p = await text('Пропустить'); if (!p) { ok(false, 'нет «Пропустить»'); return []; } await tap(...p, 200); await idle(); return S('return window.__ev'); };
  const safe = () => S('b.heroShield = 99999; b.hero.hp = 100;');
  const dmg = (ev, src) => ev.filter((e) => e.k === 'enemyDamage' && (!src || e.source === src)).map((e) => e.amount);
  const F = ['fire', 6, 60], A = ['air', 6, 50], E = ['earth', 6, 60], WA = ['water', 6, 50];
  const F1 = ['fire', 1, 60], cheap = (el, p) => [el, 1, p];
  await page.goto(`http://localhost:${opt('port', '5231')}/?adapt=0&insets=${w < 1000 ? '44,0,44,0' : '0,0,0,0'}`); await scene('Title'); await sleep(700);
  const P = {
    async pyre() {
      await fight(['pyreCrown']); await deal([cheap('fire', 60), cheap('fire', 40), cheap('fire', 20), cheap('earth', 60), cheap('earth', 40)]);
      const a = await play(2, 'pyre'); const st = a.ev.find((e) => e.k === 'status' && e.id === 'burn');
      ok(st && st.amount === Math.floor(a.sc.total * 0.2), `Венец: удар ${a.sc.total}, Горение ${st && st.amount} (20 % = ${Math.floor(a.sc.total * 0.2)})`);
      ok(dmg(a.ev, 'burn').length === 1 && dmg(a.ev, 'burn')[0] === st.total, `после Атаки жжет ${dmg(a.ev, 'burn')}; HP врага -${a.hp0 - a.hp}`);
      await deal([cheap('earth', 60), cheap('earth', 40)]); await safe(); const d = await play(2); console.log('     после Защиты и в конце хода:', dmg(d.ev, 'burn'), 'спад Горения:', await S('return b.enemy.st("burn")'));
      ok(dmg(d.ev, 'burn').length === 2, 'после Защиты жжет, и еще обычный раз в конце хода');
      await S('b.enemy.status = { burn: 100 }; b.enemy.burns = [{ n: 100, t: 3 }];'); await safe(); const k = await skip(); console.log('     пропуск Атаки, Горение 100:', dmg(k, 'burn'));
    },
    async clock() {
      await fight(['stoppedClock']);
      for (let t = 1; t <= 6; t++) {
        const turn = await S('return b.turn'), it = await S('return b.enemy.intent.type'); await deal([cheap('fire', 60), cheap('fire', 40), cheap('earth', 60), cheap('earth', 60)]);
        const a = await play(2, t === 3 ? 'clock-3' : ''); const base = Math.floor(a.sc.track.power * 0); const m = a.sc.steps.includes('Стоп') || a.sc.steps.some((x) => /2/.test(x));
        await S('b.hero.maxHp = b.hero.hp = 99999; b.heroShield = 0;'); const ev = await skip(); const act = ev.find((e) => e.k === 'action'), hits = ev.filter((e) => e.k === 'hit').length;
        console.log(`     ход ${turn}: намерение ${it}, удар ${a.sc.total} ×${a.sc.track.mult} [${a.sc.steps}], враг сделал ${act && act.type}, попаданий ${hits}`);
        if (turn % 3 === 0) ok(it === 'stagger' && hits === 0 && a.sc.steps.length > 0, `Часы: ход ${turn} враг стоит, Атака ×2`); else ok(!a.sc.steps.some((x) => x === 'Стоп'), `Часы: ход ${turn} без усиления`);
        await S('s.refreshUi()');
      }
    },
    async hammer() { await fight(['runeHammer']); await deal([cheap('fire', 60), cheap('air', 40), cheap('fire', 20)]); const a = await play(3, 'hammer'); const sum = 60 + 40 + 20 + 180, bs = a.sc.base; console.log('     ', JSON.stringify(a.sc)); ok(Math.round((bs[0] + sum) * bs[1]) <= a.sc.total + 1 && a.sc.track.power === bs[0] + sum, `Молот: Сила ${a.sc.track.power} = база ${bs[0]} + 60×3 + 40 + 20; удар ${a.sc.total}, HP врага -${a.hp0 - a.hp}`);
      await deal([cheap('water', 60), cheap('fire', 40)]); await S('b.phase = "atk"; b.energy = 9; s.refreshUi && s.refreshUi()'); },
    async staff() {
      await fight(['thunderStaff']); for (let t = 1; t <= 4; t++) { await deal([cheap('fire', 60), cheap('earth', 60)]); if (t === 2) await S('b.enemy.shield = 100;'); const a = await play(1, t === 2 ? 'staff-2' : ''); const x = dmg(a.ev, 'reflect'); ok(t % 2 ? !x.length : x.length === 1 && x[0] === a.sc.total, `Посох: Атака ${t}: удар ${a.sc.total}, второй удар ${x[0] ?? 'нет'}, HP врага -${a.hp0 - a.hp}${t === 2 ? ' (у врага Щит 100)' : ''}`); await safe(); await skip(); await S('b.hero.hp = 100'); }
      // пропущенная Атака в счет не идет
      await skip(); await safe(); await skip(); await deal([cheap('fire', 60)]); const a = await play(1); console.log('     после пропуска пятая Атака, второй удар:', dmg(a.ev, 'reflect')[0] ?? 'нет'); },
    async valve() {
      await fight(['boilerValve']); await skip(); await deal([cheap('fire', 40), cheap('water', 40)]); await safe(); const d = await play(2); console.log('     Защита:', d.sc.steps, JSON.stringify(d.pv));
      await deal([cheap('water', 40), cheap('fire', 60)]); const plain = await S('const k = g.spells; g.spells = []; const t = b.preview(b.hand.slice(0,2).map((c) => c.uid)).score.total; g.spells = k; return t'); const a = await play(2, 'valve'); ok(Math.abs(a.sc.total - plain * 4) <= 4, `Клапан: без него ${plain}, с ним ${a.sc.total} (×${(a.sc.total / plain).toFixed(2)}), HP врага -${a.hp0 - a.hp}, шаги ${a.sc.steps}`);
      await safe(); await skip(); await deal([cheap('water', 40), cheap('fire', 60)]); const b2 = await play(2); ok(!b2.sc.steps.some((x) => /×4/.test(x)), `после пропуска Защиты усиления нет: ${b2.sc.total}`); },
    async breath() {
      await fight(['lastBreath']); for (const hp of [34, 33]) { await S('b.hero.hp = a; s.refreshUi()', hp); await deal([cheap('fire', 60)]); const plain = await S('const k = g.spells; g.spells = []; const t = b.preview([b.hand[0].uid]).score.total; g.spells = k; return t'); const a = await play(1, hp === 33 ? 'breath' : ''); ok(Math.abs(a.sc.total - plain * (hp === 33 ? 3 : 1)) <= 3, `Вздох: HP ${hp} из 100: ${plain} -> ${a.sc.total}`); await safe(); await skip(); }
    },
    async mill() {
      await fight(['millstone']); await deal([['fire', 6, 60], cheap('earth', 60), cheap('earth', 60)]); const e0 = await S('return b.energy'); await play(1); const c = await S('return b.energy'), left = e0 - await S('return window.__ev.find((e) => e.k === "energySpent").amount'); ok(c === 9 + left, `Жернов: после Атаки осталось ${left}, в Защите энергии ${c}`);
      await deal([cheap('earth', 60), cheap('earth', 60)]); const plain = await S('const k = g.spells; g.spells = []; const t = b.preview(b.hand.slice(0,2).map((c) => c.uid)).score.total; g.spells = k; return t'); const d = await play(2, 'mill'); ok(Math.abs(d.sc.total - plain * 1.7) <= 4, `Щит ${plain} -> ${d.sc.total} (×${(d.sc.total / plain).toFixed(2)})`); },
    async six() {
      await fight(['sixFinger']); const pl = (n) => S('const k = g.spells; g.spells = []; const t = b.preview(b.hand.slice(0, a).map((c) => c.uid)).score.total; g.spells = k; return t', n);
      for (const n of [4, 5]) { await deal([0, 1, 2, 3, 4].map((i) => cheap('fire', 20 + i))); const p = await pl(n), a = await play(n, `six-${n}`); ok(Math.abs(a.sc.total - p * (n === 5 ? 3 : 1)) <= 3, `Перчатка в Атаке: рун ${n}, ${p} -> ${a.sc.total}`); await safe(); await skip(); await S('b.hero.hp = 100'); }
      await skip(); await deal([0, 1, 2, 3, 4].map((i) => cheap('earth', 20 + i))); const p = await pl(5), d = await play(5, 'six-def'); ok(Math.abs(d.sc.total - p * 3) <= 3, `Перчатка в Защите: 5 рун, ${p} -> ${d.sc.total}`); },
    async shackles() {
      await fight(['shackles']); const pl = (n) => S('const k = g.spells; g.spells = []; const t = b.preview(b.hand.slice(0, a).map((c) => c.uid)).score.total; g.spells = k; return t', n);
      await deal([cheap('fire', 60), cheap('fire', 60)]); let p = await pl(2); const a = await play(2, 'shackles-atk'); ok(Math.abs(a.sc.total / p - 0.65) < 0.01, `Кандалы: Атака ${p} -> ${a.sc.total}`); await deal([cheap('earth', 60), cheap('earth', 60)]); p = await pl(2); const d = await play(2, 'shackles-def'); ok(Math.abs(d.sc.total / p - 2.5) < 0.01, `Кандалы: Щит ${p} -> ${d.sc.total}`); },
    async ambush() {
      await fight(['ambush']); const ev = await skip(); ok(ev.some((e) => e.k === 'nextAtk' && e.value === 400), 'пропуск Атаки зарядил'); await safe(); await skip(); await S('b.hero.hp = 100'); await deal([cheap('fire', 60)]); const p = await S('const n = b.nextAtk; b.nextAtk = 0; const t = b.preview([b.hand[0].uid]).score.total; b.nextAtk = n; return t'); const a = await play(1, 'ambush'); ok(Math.abs(a.sc.total - p * 5) <= 5, `Затаенный удар: ${p} -> ${a.sc.total}`); await safe(); await skip(); await deal([cheap('fire', 60)]); const c = await play(1); ok(!c.sc.steps.some((x) => /Заряд/.test(x)), `следующая Атака снова обычная: ${c.sc.total}`); },
    async lantern() { // Лич: удар смертельный, фонарь горит
      await fight(['lastBreath'], 11, 'save.profile.lantern = { points: 0, charged: true };'); ok(await S('return b.enemy.def.id') === 'lich', 'бой с Личом');
      await S('b.hero.hp = 1; b.enemy.maxHp = b.enemy.hp = 200000; b.enemy.intent = { type: "attack", dmg: 500, value: 500, ...b.enemy.intent, type: "attack" }; s.refreshUi()'); await skip(); for (let i = 0; i < 6 && await S('return b.hero.hp') <= 1; i++) await skip();
      await idle(); await sleep(600); await shot('lantern-lich'); const q = await S('return { hp: b.hero.hp, lost: b.lost, out: s.outcome || null, turn: b.turn, resc: g.rescued }'); const ch = await page.evaluate(() => window.__save.profile.lantern); ok(q.hp === 50 && !q.lost && !q.out && !ch.charged, `фонарь у Лича: ${JSON.stringify(q)}, заряд ${JSON.stringify(ch)}`);
      await S('g.heal(-30); s.refreshUi();'); await deal([cheap('fire', 60)]); if (await S('return b.phase') !== 'atk') await skip(); const a = await play(1, 'breath-after-lantern'); ok(a.sc.steps.some((x) => /3/.test(x)), `Вздох после фонаря: было 50 HP, стало 20 - шаги [${a.sc.steps}], удар ${a.sc.total}`);
      // второй раз фонарь пуст - забег окончен
      await S('b.hero.hp = 1; s.refreshUi()'); for (let i = 0; i < 6 && !(await page.evaluate(() => window.__game.scene.isActive('Result'))); i++) { if (await S('return !!s.outcome').catch(() => true)) { await sleep(2500); await tap(320, 200, 500); } else await skip(); } await sleep(1500); ok(await page.evaluate(() => window.__game.scene.isActive('Result')), 'без заряда - итоги'); await shot('lich-lost'); },
  };
  for (const p of parts) { console.log(`-- ${p}`); try { await P[p](); } catch (e) { ok(false, `${p}: СБОЙ ${e.message.split('\n')[0]}`); await shot(`sboy-${p}`); } }
  console.log(bad ? `ОШИБОК: ${bad}` : 'все проверки прошли'); await browser.close(); process.exit(bad ? 1 : 0);
})();
