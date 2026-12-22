/* v0.10.0: дополнение к v0100.cjs — полный бой касаниями, статусы, Призма, паки, событие, окна.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v0100-full.cjs --only=915x412 --part=fight|status|prism|packs|event|windows [--dpr=1]
 * Кадры — docs/playtest/v0.10.0/raw/<устройство>-F-*.png. На каждом кадре — проверка текстов: запрещённые слова, выход за экран, наложения.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5231/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.10.0/raw');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEVICES = { '915x412': { w: 915, h: 412, dpr: 2.625 }, '1280x800': { w: 1280, h: 800, dpr: 2 } };
const id = opt('only', '915x412');
const dev = DEVICES[id];
const errors = [];
const fails = [];
const ok = (c, what) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${what}`); if (!c) fails.push(what); };

/** Видимые тексты: запрещённые слова, выход за экран, пересечения (при открытом окне — только тексты окна). */
function auditFn() {
  const out = [];
  const texts = [];
  let topDepth = 0;
  const v = window.__vp();
  for (const s of window.__game.scene.getScenes(true)) {
    const walk = (o, a, root) => {
      if (!o.visible || (o.alpha ?? 1) * a < 0.15) return;
      if (o.list) { o.list.forEach((c) => walk(c, a * (o.alpha ?? 1), root)); return; }
      if (o.type === 'Rectangle' && o.width > 640 && o.fillAlpha > 0.3 && o.input) topDepth = Math.max(topDepth, root.depth);
      if (o.type === 'Text' && o.text.trim()) {
        const r = o.getBounds();
        texts.push({ t: o.text.replace(/\n/g, ' / '), x: r.x, y: r.y, r: r.right, b: r.bottom, d: root.depth });
      }
    };
    s.children.list.forEach((o) => walk(o, 1, o));
  }
  const vis = texts.filter((t) => t.d >= topDepth);
  for (const t of vis) {
    if (/заклин|джокер|метк|меток|взрыв|исток|тлеет|сплоч/i.test(t.t)) out.push(`СЛОВО: «${t.t}»`);
    if (/\{\w+\}|undefined|NaN/.test(t.t)) out.push(`ШАБЛОН: «${t.t}»`);
    if (t.x < v.left - 1 || t.r > v.left + v.width + 1 || t.y < v.top - 3 || t.b > v.top + v.height + 3) out.push(`ЗА ЭКРАНОМ: «${t.t}» ${[t.x, t.y, t.r, t.b].map(Math.round)}`);
  }
  for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
    const a = vis[i], b = vis[j];
    const w = Math.min(a.r, b.r) - Math.max(a.x, b.x), h = Math.min(a.b, b.b) - Math.max(a.y, b.y);
    if (w > 3 && h > 5) out.push(`НАЛОЖЕНИЕ ${Math.round(w)}×${Math.round(h)}: «${a.t}» [${[a.x, a.y, a.r, a.b].map(Math.round)}] / «${b.t}» [${[b.x, b.y, b.r, b.b].map(Math.round)}]`);
  }
  return out;
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: Number(opt('dpr', 0)) || dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = ${Number(opt('seed', 23))}; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });
  await page.goto(`${BASE}?adapt=0`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 60000 });
  await sleep(1000);
  const cdp = await ctx.newCDPSession(page);
  const css = (x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return { x: (v.originX + v.zoom * x) / v.dpr, y: (v.originY + v.zoom * y) / v.dpr }; }, [x, y]);
  const tap = async (x, y) => { const c = await css(x, y); await page.touchscreen.tap(c.x, c.y); await sleep(300); };
  const touch = async (type, x, y) => { const c = await css(x, y); await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: c.x, y: c.y }] }); };
  const seen = new Set();
  const shot = async (n) => {
    const found = await page.evaluate(auditFn);
    await page.screenshot({ path: path.join(OUT, `${id}-F-${n}.png`), timeout: 60000 });
    for (const f of found) if (!seen.has(f)) { seen.add(f); console.log(`  ? [${n}] ${f}`); }
  };
  const B = (fn, a) => page.evaluate(([f, a]) => (0, eval)(`(${f})`)(window.__game.scene.getScene('Battle'), a), [fn.toString(), a]);
  const idle = () => page.waitForFunction(() => {
    const s = window.__game.scene.getScene('Battle');
    if (s.playing && s.speed === 1) s.onTapSpeedUp();
    return s.outcome || (s.hand && s.hand.length && !s.busy);
  }, null, { timeout: 90000 });
  /** Бой с врагом enemy (слой — первый, где он есть), заклинания spells. */
  const battle = async (enemy, spells = []) => {
    await page.evaluate(async ([enemy, spells]) => {
      const data = await import('/src/core/data.ts');
      const r = window.__run; r.reset();
      const L = data.ROUTE_LAYERS;
      const n = L.findIndex((l) => l.some((x) => x.type === 'enemy' && x.id === enemy));
      r.qaStartAt(n); r.choose(L[n].findIndex((x) => x.type === 'enemy' && x.id === enemy));
      r.spells = spells.map((i) => data.SPELLS.find((s) => s.id === i));
      for (const s of window.__game.scene.getScenes(true)) if (s.sys.settings.key !== 'Battle') s.scene.stop();
      window.__game.scene.start('Battle');
    }, [enemy, spells]);
    await sleep(500); await idle(); await sleep(300);
  };
  const deal = (els) => B((s, els) => {
    s.b.hand.forEach((c, i) => { c.element = els[i % els.length]; c.rank = 2; c.power = 6; });
    s.hand.forEach((v) => v.destroy()); s.hand = []; s.selected.clear(); s.syncHand(); s.updatePreview();
  }, els);
  const views = () => B((s) => s.hand.map((v) => ({ uid: v.card.uid, el: v.card.element, x: v.x, y: v.y, sel: s.selected.has(v.card.uid) })));
  const rect = (name) => B((s, name) => { const r = s[name].getBounds(); return { x: r.x, y: r.y, r: r.right, b: r.bottom }; }, name);

  const parts = {
    async fight() {
      await battle(opt('enemy', 'slime'));
      await shot('fight-00-start');
      // читаем итог с экрана: последнее число в строке подсчёта за розыгрыш
      await B((s) => { const rd = () => { for (const [k, r] of [['atk', s.atkRow], ['def', s.defRow]]) { const t = r.total; if (s.busy && t.visible && /^\d+$/.test(t.text)) (window.__seen ??= {})[k] = t.text; } if (s.sys.isActive()) requestAnimationFrame(rd); }; rd(); });
      const dragged = { atk: 0, def: 0 };
      for (let k = 0; k < 40; k++) {
        const st = await B((s) => {
          if (s.outcome) return { over: s.outcome };
          const b = s.b, h = b.hand, ph = b.phase;
          let best = null;
          for (let m = 1; m < 1 << h.length; m++) {
            const u = h.filter((_, i) => m >> i & 1); if (u.length > 4 || (u.length < 2 && h.length > 2)) continue;
            const p = b.preview(u.map((c) => c.uid)); if (!p || !p.affordable) continue;
            const v = ph === 'atk' ? p.score.total * (p.lethal ? 10 : 1) : -p.willTake * 100 * (1 - p.dodge / 100) + p.heal * 60 + (p.willTake ? 0 : -p.cost) + p.score.total / 1000;
            const v2 = v + (u.length > 1 ? 0.5 : 0);
            if (!best || v2 > best.v) best = { v: v2, u: u.map((c) => c.uid) };
          }
          return { ph, turn: b.turn, hp: b.hero.hp, ehp: b.enemy.hp, best: best && best.u, n: h.length };
        });
        if (st.over) { console.log('ИТОГ БОЯ', st.over); break; }
        if (!st.best) { console.log('нет ходов — пропуск'); await tap(252, 372); await idle(); continue; }
        for (const u of st.best) { const c = (await views()).find((v) => v.uid === u); await tap(c.x, c.y); }
        await sleep(250);
        let vs = await views();
        if (!dragged[st.ph] && vs.filter((v) => v.sel).length >= 2) {
          const sel = vs.filter((v) => v.sel); const from = sel[sel.length - 1]; const to = sel[0].x - 14;
          const before = await B((s) => s.b.hand.map((c) => c.uid).join());
          await touch('touchStart', from.x, from.y);
          for (let i = 1; i <= 8; i++) { await touch('touchMove', from.x + ((to - from.x) * i) / 8, from.y - 4); await sleep(30); }
          if (st.turn === 1) await shot(`fight-drag-${st.ph}`);
          await touch('touchEnd', to, from.y - 4); await sleep(450);
          const after = await B((s) => s.b.hand.map((c) => c.uid).join());
          ok(before !== after, `ход ${st.turn} ${st.ph}: перестановка сменила порядок`); dragged[st.ph]++;
        }
        vs = await views();
        const flat = (sel) => new Set(vs.filter((v) => v.sel === sel).map((v) => Math.round(v.y))).size <= 1;
        ok(flat(true) && flat(false) && vs.every((v) => v.y > 270 && v.y < 310), `ход ${st.turn} ${st.ph}: рука ровная (${vs.length} рун) HP ${st.hp}, враг ${st.ehp}`);
        const pv = await B((s) => { const p = s.b.preview([...s.hand.filter((v) => s.selected.has(v.card.uid)).map((v) => v.card.uid)]); window.__seen = {}; return { core: String(p.score.total), scr: s[s.b.phase === 'atk' ? 'atkRow' : 'defRow'].total.text, r: s.reactionText.text, hint: s.hintText.text, out: s.outcomeLine.text, id: p.score.reaction.id }; });
        await shot(`fight-${String(st.turn).padStart(2, '0')}-${st.ph}`);
        const sh0 = await B((s) => ({ shield: s.b.heroShield, eh: s.b.enemy.hp + s.b.enemy.shield, last: s.b.lastAttack }));
        await tap(470, 372);
        await sleep(200);
        ok(await B((s) => s.busy || !!s.outcome), `ход ${st.turn} ${st.ph}: кнопка сработала`);
        await idle(); await sleep(400);
        const seenT = await page.evaluate(() => window.__seen);
        const got = (seenT[st.ph] || '').replace(/\D/g, '');
        const want = pv.scr.replace(/\D/g, '');
        const dbl = pv.id === 'flare' && Number(got) === 2 * Number(want);
        ok(want === pv.core && (got === want || dbl), `ход ${st.turn} ${st.ph}: ${pv.r} «${pv.hint}» ${pv.out} | превью ${pv.scr}, на экране после ${got}${dbl ? ' (двойной удар)' : ''}`);
        void sh0;
      }
      await sleep(6000); await shot('fight-99-result');
      const res = await B((s) => ({ o: s.outcome, busy: s.busy, playing: s.playing }));
      ok(!!res.o && !res.playing, `окно итога: ${res.o}`);
      ok(dragged.atk > 0 && dragged.def > 0, `перестановки: атака ${dragged.atk}, защита ${dragged.def}`);
      if (res.o === 'win') await tap(320, 284); else await tap(320, 238);
      await sleep(2500); await shot('fight-99b-next');
      console.log('сцена после кнопки:', await page.evaluate(() => window.__game.scene.getScenes(true).map((s) => s.sys.settings.key).join()));
    },
    async status() {
      for (const [en, tag] of [['wolf', 'wolf'], ['lich', 'lich']]) {
        await battle(en, ['glassPrism', 'mountainEcho', 'thunderDrum', 'fuse', 'witchCandle']);
        await deal(['fire', 'water', 'earth', 'air']);
        await B((s, en) => {
          const e = s.b.enemy;
          if (en === 'lich') { e.phase = 2; e.hp = Math.round(e.maxHp * 0.3); e.intent = { type: 'multi', hits: 3, value: 220 }; e.buff = 16; } else { e.intent = { type: 'multi', hits: 3, value: 173 }; e.buff = 6; }
          e.rage = 45; e.turn = 9; e.shield = 1822;
          e.addBurn(488, 3); e.setSt('weak', 35); e.setSt('vuln', 2);
          s.b.phase = 'def'; s.b.energy = 9; s.b.nextAtk = 45; s.b.burnGuard = 288; s.b.frozen = 640; s.b.thorns = 60; s.b.heroShield = 1240; s.shownShield = 1240;
          s.refreshUi(); s.updatePreview();
        }, en);
        await sleep(400); await shot(`status-${tag}-0`);
        let vs = await views(); await tap(vs[0].x, vs[0].y); vs = await views(); await tap(vs[1].x, vs[1].y);
        await sleep(300); await shot(`status-${tag}-1-fog`);
        const fog = await rect('fogBox'), res = await rect('resistBox'), it = await rect('intentBox');
        const slots = await B((s) => Math.max(...s.slots.map((x) => x.x + 20)));
        console.log(`  ${tag}: туман x ${fog.x.toFixed(0)}–${fog.r.toFixed(0)} y ${fog.y.toFixed(0)}–${fog.b.toFixed(0)}, намерение ${it.x.toFixed(0)}–${it.r.toFixed(0)}, резист ${res.x.toFixed(0)}, слоты до ${slots}`);
        ok(fog.x >= slots && fog.r <= it.x + 1 && it.r <= res.x, `${tag}: «30 %» между слотами и намерением`);
        // все настоящие намерения врага при Ярости +45: где стоит «30 %»
        const all = await B((s) => {
          const e = s.b.enemy, keep = [e.intent, { ...e.status }], out = [];
          const list = e.def.phases ? e.def.phases.flatMap((p) => p.actions.list) : e.def.actions.list;
          for (const a of list) if (a.value && !['block', 'buff', 'heal'].includes(a.type)) for (const w of [0, 35]) {
            e.intent = a; e.setSt('weak', w); s.updateIntent(false); s.updateFog(30);
            out.push(`${s.intentText.text}: туман с x ${Math.round(s.fogBox.getBounds().x)}`);
          }
          e.intent = keep[0]; e.status = keep[1]; s.refreshUi(); s.updatePreview(); return out;
        });
        console.log(`  ${tag} слоты до ${slots}: ${all.join('; ')}`);
        await tap(542, 100); await sleep(400); await shot(`status-${tag}-2-enemy-window`);
        await tap(320, 397); await sleep(200); await tap(20, 200); await sleep(400);
        ok(await B((s) => !s.stateOpen), `${tag}: окно врага закрывается касанием`);
        await tap(104, 124); await sleep(400); await shot(`status-${tag}-3-hero-window`);
        await tap(320, 397); await tap(20, 200); await sleep(400);
        ok(await B((s) => !s.stateOpen), `${tag}: окно героя закрывается касанием`);
      }
    },
    async prism() {
      await battle('goblin', ['glassPrism', 'mountainEcho', 'fuse', 'chimeBell', 'boilerValve']);
      for (const [n, els] of [['steam-magma', ['fire', 'water', 'earth']], ['magma-flare', ['fire', 'earth', 'air']]]) {
        for (const ph of ['atk', 'def']) {
          await B((s) => { s.b.hero.hp = 60; s.b.enemy.hp = s.b.enemy.maxHp; });
          await deal([...els, els[0]]); await sleep(1200);
          for (let i = 0; i < 3; i++) { const v = (await views())[i]; await tap(v.x, v.y); }
          await sleep(300);
          const p = await B((s) => ({ ph: s.b.phase, r: s.reactionText.text, h: s.hintText.text, b: s.hintText.getBounds().bottom, t: s.atkRow.total.text + '|' + s.defRow.total.text }));
          ok(p.ph === ph && p.h.split('\n').length === 2, `Призма ${n} ${ph}: ${p.r} «${p.h.replace(/\n/g, ' // ')}» низ ${Math.round(p.b)}`);
          await shot(`prism-${n}-${ph}`);
          await tap(470, 372);
          for (let i = 0; i < 4; i++) { await sleep(350); await shot(`prism-${n}-${ph}-play${i}`); }
          await idle(); await sleep(300);
        }
      }
    },
    async packs() {
      await page.evaluate(async () => {
        const data = await import('/src/core/data.ts');
        const r = window.__run; r.reset(); r.qaStartAt(1); r.choose(0); r.gold = 90;
        for (const s of window.__game.scene.getScenes(true)) s.scene.stop();
        window.__game.scene.start('Shop'); void data;
      });
      await sleep(1800); await shot('shop');
      const open = async (pack, cards, name, take = true) => {
        await page.evaluate(async ([pack, cards]) => {
          const data = await import('/src/core/data.ts'); const { openPackOverlay } = await import('/src/ui/packOverlay.ts');
          const s = window.__game.scene.getScene('Shop'); window.__done = false;
          openPackOverlay(s, { pack: data.packById(pack), cards }, () => { window.__done = true; });
        }, [pack, cards]);
        await sleep(300);
        await tap(320, 20); await tap(320, 20);
        await page.waitForFunction(() => { const s = window.__game.scene.getScene('Shop'); return s.children.list.some((o) => o.depth === 500 && o.list && o.list.some((c) => c.type === 'Container' && c.visible && c.x === 170 && c.y === 338)); }, null, { timeout: 60000 });
        await sleep(700); await shot(`${name}`);
        await tap(cards.length === 4 ? 246 : 320, 190); await sleep(200); await shot(`${name}-sel`);
        if (!take) { await tap(430, 338); await tap(430, 338); } else { await tap(170, 338); await sleep(1500); await shot(`${name}-take`); for (let i = 0; i < 8 && !(await page.evaluate(() => window.__done)); i++) { await tap(320, 56); await sleep(700); } }
        await sleep(300); ok(await page.evaluate(() => window.__done), `${name}: пак закрылся`);
      };
      const m = (track, from) => ({ kind: 'mastery', track, from, to: from + 1 });
      await open('mastery', [m('magma', 1), m('spring', 4), m('steam', 2)], 'pack-mastery-1');
      await open('mastery', [m('pure', 1), m('circle', 4), m('affinity.fire', 1)], 'pack-mastery-2');
      await open('mastery', [m('flare', 4), m('storm', 1), m('sandwall', 4)], 'pack-mastery-3');
      const rune = (element, power, rank, rarity, i) => ({ kind: 'rune', card: { uid: 9000 + i, element, power, rank, rarity } });
      await open('rune', [rune('fire', 6, 2, 'common', 1), rune('water', 9, 3, 'uncommon', 2), rune('earth', 14, 4, 'rare', 3), rune('air', 20, 5, 'legendary', 4)], 'pack-rune');
      // настоящая покупка касанием: первый пак витрины
      const g0 = await page.evaluate(() => window.__run.gold);
      await tap(112, 214); await sleep(400);
      const g1 = await page.evaluate(() => window.__run.gold);
      ok(g1 < g0, `покупка пака касанием: золото ${g0} → ${g1}`);
      await tap(320, 20); await tap(320, 20); await sleep(6000); await shot('pack-bought');
    },
    async event() {
      for (const [ev, oi, focus] of [['idol', 1, 'magma'], ['mushrooms', 0, 'spring']]) {
        await page.evaluate(async ([ev, oi, focus]) => {
          const data = await import('/src/core/data.ts');
          const r = window.__run; r.reset(); r.qaStartAt(3); r.gold = 9;
          const L = data.ROUTE_LAYERS[3]; const i = L.findIndex((x) => x.type === 'event'); L[i].id = ev; r.choose(i);
          for (const t of data.MASTERY.tracks) r.mastery[t.id] = 5;
          for (const t of data.MASTERY.affinity.tracks) r.mastery[t.id] = 3;
          r.mastery[focus] = 1;
          const e = data.EVENTS.find((x) => x.id === ev); e.options[oi].outcomes = e.options[oi].outcomes.filter((o) => o.mastery);
          for (const s of window.__game.scene.getScenes(true)) if (s.sys.settings.key !== 'Encounter') s.scene.stop();
          window.__game.scene.start('Encounter');
        }, [ev, oi, focus]);
        await sleep(1500); await tap(320, 397); await sleep(2500); await shot(`event-${ev}-0`);
        const y = await page.evaluate((oi) => { const s = window.__game.scene.getScene('Encounter'); return s.layer.list.filter((o) => o.type === 'Container' && o.x === 320)[oi].y; }, oi);
        await tap(320, y); await sleep(1500);
        for (let i = 0; i < 3; i++) { await tap(320, 60); await sleep(1500); }
        await page.waitForFunction(() => !window.__game.scene.getScene('Encounter').blocker, null, { timeout: 60000 });
        await sleep(400); await shot(`event-${ev}-${focus}`);
        ok(await page.evaluate((f) => window.__run.mastery[f] === 2, focus), `событие ${ev}: ${focus} 1 → 2`);
      }
    },
    /** Кадр ровно в момент, когда на экране появился текст re: игра замирает, снимок, игра идёт дальше. */
    async moments() {
      const freeze = async (re, name, late = 120) => {
        await page.evaluate(([re, late]) => { window.__fz = 0; const t0 = performance.now(); const f = () => {
          const s = window.__game.scene.getScene('Battle'); const hit = []; const w = (o) => { if (!o.visible || o.alpha < 0.5) return; if (o.list) o.list.forEach(w); else if (o.type === 'Text' && new RegExp(re).test(o.text)) hit.push(o); }; s.children.list.forEach(w);
          if (hit.length) { window.__fz ||= performance.now(); if (performance.now() - window.__fz > late) { window.__game.loop.sleep(); window.__fz = -1; return; } }
          if (performance.now() - t0 < 60000) requestAnimationFrame(f); }; f(); }, [re, late]);
        return async () => {
          const hit = await page.waitForFunction(() => window.__fz === -1, null, { timeout: 60000 }).then(() => true, () => false);
          ok(hit, `${name}: на экране «${re}»`); if (hit) { await shot(name); await page.evaluate(() => window.__game.loop.wake()); }
        };
      };
      await battle('slime');
      const play = async (els, n, re, name, rnd) => {
        await deal(els); await sleep(1200);
        for (let i = 0; i < n; i++) { const v = (await views())[i]; await tap(v.x, v.y); }
        if (rnd !== undefined) await B((s, r) => { s.b.rnd = () => r; }, rnd);
        const wait = await freeze(re, name); await tap(470, 372); await wait(); await idle(); await sleep(300);
      };
      await play(['fire', 'air', 'earth', 'water'], 4, '^Буря стихий [+]', 'mom-circle-atk');
      await B((s) => { s.b.enemy.hp = s.b.enemy.maxHp; });
      await play(['fire', 'water'], 2, '^Промах!$', 'mom-miss', 0.01);
      await B((s) => { s.b.enemy.hp = s.b.enemy.maxHp; });
      await play(['fire', 'air'], 2, '^Двойной удар', 'mom-double', 0.01);
      // Призма: сколько видна плашка первой реакции до второй
      await battle('goblin', ['glassPrism']); await deal(['fire', 'earth', 'air']); await sleep(1200);
      for (let i = 0; i < 3; i++) { const v = (await views())[i]; await tap(v.x, v.y); }
      await page.evaluate(() => { window.__pl = {}; const s = window.__game.scene.getScene('Battle'); const t0 = performance.now(); const f = () => { const w = (o) => { if (!o.visible) return; if (o.list) o.list.forEach(w); else if (o.type === 'Text' && /^(Магма|Пыль)$/.test(o.text)) window.__pl[o.text] ??= Math.round(s.time.now); }; s.children.list.forEach(w); if (performance.now() - t0 < 30000) requestAnimationFrame(f); }; f(); });
      await tap(470, 372); await sleep(9000);
      const pl = await page.evaluate(() => window.__pl); console.log('  Призма: плашки появились (игровые мс)', JSON.stringify(pl), 'разница', pl['Пыль'] - pl['Магма']);
    },
    async windows() {
      const list = ['witchCandle', 'mountainEcho', 'madTorch', 'forgeHeart', 'thunderDrum'];
      await battle('goblin', list);
      for (let i = 0; i < list.length; i++) {
        const p = await B((s, i) => ({ x: s.slots[i].x, y: s.slots[i].y }), i);
        await tap(p.x, p.y); await sleep(350); await shot(`item-${list[i]}`); await tap(20, 390); await sleep(300);
        await B((s) => s.children.list.filter((o) => o.depth === 950).forEach((o) => { console.log('left'); o.destroy(); }));
      }
      // все заклинания: окно не выше экрана и без запрещённых слов
      const all = await page.evaluate(async () => {
        const data = await import('/src/core/data.ts'); const { openItemWindow } = await import('/src/ui/itemWindow.ts');
        const s = window.__game.scene.getScene('Battle'); const bad = []; let max = ['', 0]; const keep = window.__run.spells;
        for (const sp of data.SPELLS) {
          window.__run.spells = [sp, ...keep.slice(1)];
          const l = openItemWindow(s, 0, { mode: 'battle' }); const p = []; const w = (o) => { if (o.list) o.list.forEach(w); else if (o.type === 'Text') p.push(o); }; w(l);
          const b = Math.max(...p.map((t) => t.getBounds().bottom)), t0 = Math.min(...p.map((t) => t.getBounds().y)), r = Math.max(...p.map((t) => t.getBounds().right));
          if (b - t0 > max[1]) max = [sp.id, Math.round(b - t0)];
          if (t0 < 4 || b > 396 || r > 520) bad.push(`${sp.id} ${Math.round(t0)}–${Math.round(b)} r${Math.round(r)}`);
          for (const t of p) if (t.text !== 'Чёрная метка' && /метк|меток|взрыв|исток|тлеет|сплоч|\{\w+\}|undefined/i.test(t.text)) bad.push(`${sp.id}: «${t.text}»`);
          l.destroy();
        }
        window.__run.spells = keep; return { n: data.SPELLS.length, max, bad };
      });
      ok(all.bad.length === 0, `окна ${all.n} заклинаний, самое высокое ${all.max}: ${all.bad.join('; ')}`);
      const q = await B((s) => { const t = s.children.list.find((o) => o.type === 'Container' && o.list.some((c) => c.type === 'Text' && c.text === '?')); return { x: t.x, y: t.y }; });
      await tap(q.x, q.y); await sleep(400); await shot('help-1'); await tap(520, 366); await sleep(300); await shot('help-2');
    },
  };
  for (const p of opt('part', 'fight').split(',')) {
    console.log(new Date().toISOString().slice(11, 19), `--- ${id} ${p}`);
    try { await parts[p](); } catch (e) { fails.push(`${p}: ${e.message}`); await page.screenshot({ path: path.join(OUT, `${id}-F-CRASH-${p}.png`) }).catch(() => {}); }
  }
  await browser.close();
  console.log(`ошибок страницы: ${errors.length}`); errors.slice(0, 10).forEach((e) => console.log(e));
  console.log(fails.length ? `СБОИ:\n${fails.join('\n')}` : 'ВСЁ ЧИСТО');
  process.exit(fails.length || errors.length ? 1 : 0);
})();
