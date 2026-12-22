/* v0.9.2: приёмка П92-1…П92-6 + обычный бой и раздача покера касаниями.
 * Запуск: npx vite --port 5199 → NODE_PATH=$(npm root -g) node scripts/playtest/v092.cjs --out=DIR [--only=844x390] [--parts=source,camp,events,pack,items,poker,fold,combos,sound,play,hand]
 * Кадры PNG и log-<профиль>.json — в DIR (по умолчанию /tmp). Перевод в webp: --webp=SRC:DST (через canvas Chromium). */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5199/';
const OUT = path.resolve(opt('out', '/tmp/v092'));
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DEVICES = [
  { id: '844x390', w: 844, h: 390, dpr: 3 },
  { id: '800x360', w: 800, h: 360, dpr: 2 },
  { id: '1280x800', w: 1280, h: 800, dpr: 2 },
];
const only = opt('only', '');
const parts = opt('parts', 'source,camp,events,pack,items,poker,fold,combos,sound').split(',');

async function run(browser, dev) {
  const log = { dev: dev.id, errors: [], notes: [], audit: {} };
  const note = (k, v) => { log.notes.push([k, v]); console.log(dev.id, k, JSON.stringify(v)); };
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => log.errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(`console.error: ${m.text()}`); });
  await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
  await page.goto(`${BASE}?adapt=0&fs=0`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 120000 });
  await sleep(1000);

  const tapL = async (x, y, w = 350) => {
    const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return { x: (v.originX + v.zoom * x) / v.dpr, y: (v.originY + v.zoom * y) / v.dpr }; }, [x, y]);
    await page.touchscreen.tap(c.x, c.y); await sleep(w);
  };
  const tapBtn = async (re, key, w) => {
    const t = await page.evaluate(([re, key]) => window.__qa.find(re, key), [re, key]);
    if (!t) throw new Error(`нет кнопки ${re}`);
    await tapL(t.cx, t.cy, w);
  };
  const shot = async (name, key) => {
    await page.screenshot({ path: path.join(OUT, `${name}-${dev.id}.png`) });
    if (key) {
      const iss = (await page.evaluate((k) => window.__qa.audit(k), key)).issues
        .map((i) => i.kind === 'overlap' ? `наложение «${i.a}» × «${i.b}» ${i.ix}×${i.iy}` : i.kind === 'small' ? `цель<24 ${i.label} ${i.w}×${i.h}` : `${i.kind} ${i.text || i.label}`);
      if (iss.length) { log.audit[name] = iss; console.log(dev.id, 'АУДИТ', name, iss.join('; ')); }
    }
  };
  /** Начать сцену. o: {key, type, near, spells, data, gold, event} */
  const start = async (o) => {
    await page.evaluate(async (o) => {
      const data = await import('/src/core/data.ts');
      const r = window.__run; r.reset(); r.gold = o.gold ?? 60;
      if (Object.getOwnPropertyDescriptor(r, 'current')) delete r.current;
      if (o.type) {
        const L = data.ROUTE_LAYERS;
        const ns = L.map((l, i) => i).filter((i) => L[i].some((x) => x.type === o.type)).sort((a, b) => Math.abs(a - o.near) - Math.abs(b - o.near));
        r.qaStartAt(ns[0]); r.choose(L[ns[0]].findIndex((x) => x.type === o.type));
      } else r.qaStartAt(o.near ?? 1);
      if (o.event) Object.defineProperty(r, 'current', { configurable: true, get: () => ({ type: 'event', id: o.event }) });
      if (o.spells) r.spells = o.spells.map((id) => data.SPELLS.find((s) => s.id === id));
      if (o.caps === 'some') r.deck.forEach((c, i) => { if (i % 3 === 0) c.power = 20; });
      if (o.caps === 'all') r.deck.forEach((c) => { c.power = 20; });
      if (o.track) { const E = await import('/src/core/data.ts'); E.MASTERY.tracks.forEach((t) => { if (t.packable && t.id !== o.track) r.mastery[t.id] = E.MASTERY.maxLevel; }); }
      window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
      window.__game.scene.start(o.key, o.data);
    }, o);
    await sleep(300);
    await page.waitForFunction((k) => { const s = window.__game.scene.getScene(k); return s && s.sys.isActive() && !s.cameras.main.fadeEffect.isRunning && (k !== 'Battle' || (s.b && !s.busy)); }, o.key, { timeout: 60000 });
    await sleep(900);
  };
  const P = ['growth', 'sprout', 'wanderer', 'smolder', 'stone', 'vow', 'rally', 'crown', 'echo', 'source'];
  let base = 9000; // uid новые на каждую руку: syncHand переиспользует виды карт по uid
  const setHand = async (cards) => {
    base += 100;
    await page.evaluate(([cards, P, base]) => {
      const s = window.__game.scene.getScene('Battle');
      s.selected.clear();
      s.b.hand = cards.map(([element, rank], i) => ({ uid: base + i, element, power: rank, rank, props: [P[rank - 1]] }));
      s.syncHand(); s.updatePreview();
    }, [cards, P, base]);
    await sleep(700);
  };
  const tapCard = async (i) => { const p = await page.evaluate((u) => { const v = window.__game.scene.getScene('Battle').hand.find((x) => x.card.uid === u); return [v.x, v.y]; }, base + i); await tapL(p[0], p[1], 450); };
  const battleState = () => page.evaluate(() => {
    const s = window.__game.scene.getScene('Battle');
    const R = (o) => { const b = o.getBounds(); return [b.x, b.y, b.right, b.bottom].map(Math.round); };
    const tx = (c) => c.list.flatMap((o) => o.type === 'Text' && o.visible ? [{ t: o.text, r: R(o) }] : o.list ? tx(o) : []);
    return { reaction: s.reactionText.text, hint: s.hintText.text, hintR: R(s.hintText), warn: s.warnText.text, warnR: R(s.warnText), energy: s.b.energy, sel: [...s.selected].length,
      cards: s.hand.map((v) => ({ el: v.card.element, p: v.card.power, r: R(v), texts: tx(v).map((t) => t.t + '@' + t.r.join(',')) })) };
  });

  const PART = {
    async source() {
      for (const [pal, near] of [['свет', 1], ['тьма', 11]]) {
        await start({ key: 'Battle', type: 'enemy', near });
        await setHand([['water', 2], ['fire', 4], ['water', 10], ['earth', 3], ['air', 5]]);
        await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.energy = 30; if (s.b.energyMax) s.b.energyMax = 30; s.updatePreview(); });
        await shot(`src-${pal}-0`, 'Battle');
        for (const i of [0, 1, 2]) await tapCard(i);
        note(`исток-${pal}-триада`, await battleState());
        await shot(`src-${pal}-1-triad`, 'Battle');
        await tapCard(2);
        note(`исток-${pal}-снят`, (await battleState()).cards[2]);
        await shot(`src-${pal}-2-unselected`, 'Battle');
        // Исток Земля, засчитан чем-то другим: Вода 2 + Огонь 4 + Воздух + Исток
        await setHand([['water', 2], ['air', 3], ['earth', 10], ['earth', 1], ['fire', 4]]);
        await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.energy = 30; s.updatePreview(); });
        for (const i of [0, 1, 3, 2]) await tapCard(i);
        note(`исток-${pal}-круг`, await battleState());
        await shot(`src-${pal}-3-circle`, 'Battle');
        await setHand([['water', 2], ['water', 10], ['fire', 4], ['earth', 3]]);
        await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.energy = 30; s.b.hero.hp = 90; s.b.enemy.hp = s.b.enemy.maxHp = 99999; s.updatePreview(); });
        for (const i of [0, 1, 2]) await tapCard(i);
        note(`перед ударом-${pal}`, await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return [s.reactionText.text, s.hintText.text]; }));
        const cb = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return [s.confirmBtn.x, s.confirmBtn.y]; });
        await tapL(cb[0], cb[1], 700);
        note(`подсчёт-${pal}`, await page.evaluate(() => window.__game.scene.getScene('Battle').reactionText.text));
        await shot(`src-${pal}-4-scoring-a`);
        await sleep(700);
        await shot(`src-${pal}-4-scoring-b`);
      }
      for (const [pal, near] of [['свет', 1], ['тьма', 11]]) {
        await start({ key: 'Battle', type: 'enemy', near, spells: ['glassPrism'] });
        await setHand([['water', 2], ['water', 3], ['fire', 4], ['earth', 3], ['water', 10]]);
        for (const i of [0, 1, 2]) await tapCard(i);
        note(`призма-${pal}`, await battleState());
        await shot(`prism-${pal}-1`, 'Battle');
        // худший случай по длине: Призма + Исток
        await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.energy = 30; s.updatePreview(); });
        await tapCard(1); await tapCard(4);
        note(`призма+исток-${pal}`, await battleState());
        await shot(`prism-${pal}-2-source`, 'Battle');
      }
    },
    async camp() {
      await start({ key: 'Encounter', type: 'campfire', near: 5, caps: 'some' });
      await tapBtn('Закалить', 'Encounter', 700);
      await shot('camp-1-picker', 'Encounter');
      const q = () => page.evaluate(() => ({ powers: window.__run.deck.map((c) => c.power).join(), tempered: window.__run.deck.reduce((a, c) => a + (c.tempered || 0), 0), node: window.__run.node, picker: !!window.__qa.find('^Отмена', 'Encounter') }));
      const cards = await page.evaluate(() => {
        const s = window.__game.scene.getScene('Encounter'); const out = [];
        const lay = s.children.list.filter((o) => o.type === 'Container' && o.depth === 500).pop();
        lay.list.forEach((o) => { if (o.type === 'Container' && o.width !== 150) out.push({ x: o.x, y: o.y, cap: !o.input, r: (() => { const b = o.getBounds(); return [b.width, b.height].map(Math.round); })() }); });
        return out;
      });
      const a = await q();
      const cap = cards.find((c) => c.cap && c.y < 330), ok = cards.find((c) => !c.cap && c.y < 330);
      await tapL(cap.x, cap.y, 600);
      const b = await q();
      note('касание по предельной', { nCap: cards.filter((c) => c.cap).length, size: ok.r, before: a, after: b, same: JSON.stringify(a) === JSON.stringify(b) });
      await tapL(ok.x, ok.y, 4500);
      const c = await q();
      note('касание по обычной', { tempered: c.tempered, changed: c.powers !== b.powers });
      await shot('camp-2-tempered', 'Encounter');
      await start({ key: 'Encounter', type: 'campfire', near: 5, caps: 'all' });
      const t = await page.evaluate(() => window.__qa.targets('Encounter').filter((x) => /Закал/.test(x.label)));
      await shot('camp-3-all-capped', 'Encounter');
      const bt = await page.evaluate(() => { const s = window.__game.scene.getScene('Encounter'); const b = s.layer.list.find((o) => o.list && o.list.some((c) => c.text && /Закал/.test(c.text))); return [b.x, b.y]; });
      await tapL(bt[0], bt[1], 600);
      note('все 20: кнопка активна?', { active: t.length, pickerOpened: (await q()).picker });
      // лавка: улучшение
      await start({ key: 'Shop', near: 6, caps: 'some' });
      await page.evaluate(() => window.__game.scene.getScene('Shop').upgrade()); await sleep(600);
      await shot('camp-4-shop-picker', 'Shop');
    },
    async events() {
      const tracks = await page.evaluate(async () => (await import('/src/core/data.ts')).MASTERY.tracks.filter((t) => t.packable).map((t) => t.id));
      note('треки', tracks);
      const pickT = (re) => tracks.find((t) => re.test(t)) || tracks[0];
      const cases = [['свет', 2, 'crows', 'Похоронить', pickT(/circle.*atk|atk.*circle/)], ['тьма', 11, 'mushrooms', 'Отведать', pickT(/triad.*def|def.*triad/)]];
      for (const [pal, near, ev, opt, track] of cases) {
        await start({ key: 'Encounter', near, event: ev, track });
        await page.waitForFunction((l) => !!window.__qa.find(l, 'Encounter'), opt, { timeout: 15000 });
        const by = await page.evaluate((l) => { const b = window.__qa.find(l, 'Encounter'); return [b.cx, b.cy]; }, opt);
        await page.evaluate(() => { window.__or = Math.random; Math.random = () => (/core\/(dice|GameState|economy)/.test(new Error().stack) ? 0.97 : window.__or()); }); // весь поток подменять нельзя: Phaser берёт из него UUID текстур
        await tapL(by[0], by[1], 1500);
        const rb = await page.evaluate(() => { const s = window.__game.scene.getScene('Encounter'); const b = s.layer.list.filter((x) => x.type === 'Container' && x.input)[0]; return b ? [b.x, b.y] : null; });
        if (rb) await tapL(rb[0], rb[1], 300);
        await sleep(6500);
        await page.evaluate(() => { Math.random = window.__or; });
        note(`событие-${pal}`, await page.evaluate(() => window.__game.scene.getScene('Encounter').layer.list.filter((o) => o.type === 'Text').map((o) => o.text)));
        await shot(`event-${pal}-mastery`, 'Encounter');
      }
      // родство: в событиях не выпадает (packable=false), строку показываем напрямую через done()
      await start({ key: 'Encounter', near: 2, event: 'crows' });
      const af = await page.evaluate(async () => {
        const d = await import('/src/core/data.ts'); const id = d.MASTERY.affinity.tracks[0].id ?? d.MASTERY.affinity.tracks[0];
        window.__game.scene.getScene('Encounter').done('Выпало: 6', 'В ладони мертвеца — записка с приёмом.', [''], 6, { mastery: 1 }, { mastery: { track: id, from: 1, to: 2 } }); return id;
      });
      note('родство (прямой вызов done)', af); await sleep(5000);
      await shot('event-affinity', 'Encounter');
    },
    async pack() {
      for (const [pal, near] of [['свет', 1], ['тьма', 11]]) {
        for (const id of ['mastery', 'spell']) {
          await start({ key: 'Shop', near });
          await page.evaluate(async (id) => {
            const [o, e, d] = await Promise.all([import('/src/ui/packOverlay.ts'), import('/src/core/economy.ts'), import('/src/core/data.ts')]);
            const pack = d.ECONOMY.packs.find((p) => p.id === id);
            o.openPackOverlay(window.__game.scene.getScene('Shop'), { pack: { ...pack, price: 0 }, cards: e.openPackCards(window.__run, pack, Math.random) }, () => {});
          }, id);
          await sleep(4500);
          await shot(`pack-${id}-${pal}`, 'Shop');
        }
      }
    },
    async items() {
      const ids = await page.evaluate(async () => { const d = await import('/src/core/data.ts'); const S = [...d.SPELLS]; const len = (s) => s.desc.length + (s.slotHint || '').length; S.sort((a, b) => len(b) - len(a)); return { long: S[0].id, short: S.filter((s) => !s.archetypes.length).pop()?.id ?? S[S.length - 1].id }; });
      note('предметы', ids);
      for (const [pal, near] of [['свет', 1], ['тьма', 11]]) {
        await start({ key: 'Battle', type: 'enemy', near, spells: [ids.long, ids.short, 'witchCandle', 'madTorch', 'bloodPact'] });
        for (const [i, n] of [[0, 'long'], [1, 'short'], [2, 'cursed']]) {
          const p = await page.evaluate((i) => { const s = window.__game.scene.getScene('Battle'); return [s.slots[i].x, s.slots[i].y]; }, i);
          await tapL(p[0], p[1], 500);
          await shot(`item-${pal}-${n}`, 'Battle');
          await tapBtn('^Закрыть', 'Battle', 300);
        }
        await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.setSt('burn', 6); s.b.enemy.marks = { element: 'fire', count: 3 }; if (!s.b.enemy.resist) s.b.enemy.resist = 'water'; s.b.enemy.resistLeft = 2; s.refreshUi(); s.openEnemyState(); });
        await sleep(600); await shot(`state-${pal}`, 'Battle');
      }
      // худший случай: все заклинания в окне сумки — высота окна и аудит на каждом
      await start({ key: 'Walk', near: 1 });
      const all = await page.evaluate(async () => {
        const [d, w] = await Promise.all([import('/src/core/data.ts'), import('/src/ui/itemWindow.ts')]);
        const s = window.__game.scene.getScene('Walk'); const out = [];
        for (const sp of d.SPELLS) {
          const mates = d.SPELLS.filter((o) => o.id !== sp.id && o.archetypes.some((a) => sp.archetypes.includes(a))).sort((a, b) => b.name.length - a.name.length).slice(0, 4);
          window.__run.spells = [sp, ...mates];
          const l = w.openItemWindow(s, 0, { mode: 'bag', onSell() {}, onMove() {} });
          l.setAlpha(1);
          const box = l.list[l.list.length - 1]; const b = box.list[0].getBounds();
          const bad = box.list.filter((o) => o.getBounds).map((o) => o.getBounds()).filter((r) => r.x < b.x - 1 || r.right > b.right + 1 || r.y < b.y - 1 || r.bottom > b.bottom + 1).length;
          out.push([sp.id, Math.round(b.y), Math.round(b.bottom), Math.round(b.height), bad]); l.destroy();
        }
        return out.sort((a, b) => b[3] - a[3]);
      });
      note('окна всех заклинаний: самые высокие', all.slice(0, 4)); note('окна: вылезают', all.filter((x) => x[1] < 0 || x[2] > 400 || x[4] > 0));
      await page.evaluate(async (id) => {
        const [d, w] = await Promise.all([import('/src/core/data.ts'), import('/src/ui/itemWindow.ts')]);
        const sp = d.SPELLS.find((x) => x.id === id);
        window.__run.spells = [sp, ...d.SPELLS.filter((o) => o.id !== id && o.archetypes.some((a) => sp.archetypes.includes(a))).sort((a, b) => b.name.length - a.name.length).slice(0, 4)];
        w.openItemWindow(window.__game.scene.getScene('Walk'), 0, { mode: 'bag', onSell() {}, onMove() {} });
      }, all[0][0]);
      await sleep(500); await shot('item-tallest', 'Walk');
    },
    async poker() {
      for (const [pal, near] of [['свет', 1], ['тьма', 11]]) {
        await start({ key: 'Poker', near, data: { table: pal === 'свет' ? 'wagoner' : await page.evaluate(() => Object.keys(window.__run.tableOpponents).pop()), eventId: 'tavern', optionIndex: 1 }, gold: 80 });
        await shot(`poker-${pal}-0-intro`, 'Poker');
        await tapBtn('^Сесть', 'Poker', 3500);
        await page.waitForFunction(() => !!window.__qa.find('^Фолд|^Сброс|^Пас', 'Poker'), null, { timeout: 150000 }).catch(() => {});
        await shot(`poker-${pal}-1-hand`, 'Poker');
        // ставка героя → ставки на столе
        const btn = await page.evaluate(() => window.__qa.targets('Poker').filter((t) => !t.covered).map((t) => t.label));
        note(`кнопки-${pal}`, btn);
        const x = btn.find((l) => /Рейз|Бет/i.test(l)) || btn.find((l) => /Колл|Чек/i.test(l));
        if (x) await tapBtn('^' + x.replace(/[^а-яё ]/gi, '.'), 'Poker', 1200);
        await shot(`poker-${pal}-2-bets`, 'Poker');
        // дальше до конца раздачи касаниями: чек/колл; снять момент выдачи банка
        let award = false;
        for (let k = 0; k < 160; k++) {
          const st = await page.evaluate(() => ({ next: !!window.__qa.find('^Ещё раздача|^Дальше', 'Poker'), call: window.__qa.find('^Чек|^Колл', 'Poker')?.label, chip: window.__game.scene.getScene('Poker').children.list.some((o) => o.texture && o.texture.key === 'icon-chip' && o.scaleX === 3), pot: window.__game.scene.getScene('Poker').potText.text }));
          if (st.chip && !award) { award = true; await shot(`poker-${pal}-3-award`); }
          if (st.next) break;
          if (st.call) await tapBtn('^Чек|^Колл', 'Poker', 100);
          await sleep(120);
        }
        note(`раздача-${pal}`, { award, coinsOnTable: await page.evaluate(() => { const s = window.__game.scene.getScene('Poker'); const out = []; const rec = (l) => l.forEach((o) => { if (o.texture && /coin/.test(o.texture.key) && o.visible) out.push([o.x, o.y]); if (o.list) rec(o.list); }); rec(s.children.list); return out; }) });
        await shot(`poker-${pal}-4-end`, 'Poker');
      }
    },
    async fold() {
      // номинал после фолда у 4 стихий: подкладываем герою карты и жмём Фолд касанием
      for (const [pal, near, hole] of [['свет', 1, '3a7f'], ['свет', 1, '9wKe'], ['тьма', 11, '3a7f'], ['тьма', 11, '9wKe']]) {
        await start({ key: 'Poker', near, data: { table: 'wagoner', eventId: 'tavern', optionIndex: 1 }, gold: 80 });
        await tapBtn('^Сесть', 'Poker', 500);
        await page.waitForFunction(() => !!window.__qa.find('^Фолд|^Сброс|^Пас', 'Poker'), null, { timeout: 150000 });
        const e = await page.evaluate(async (hole) => {
          const H = await import('/src/core/holdem.ts'); const s = window.__game.scene.getScene('Poker');
          const c = H.parseCards(hole); s.h.players[0].hole = c; s.seats[0].cards.forEach((v, i) => v.setFace(c[i])); return c;
        }, hole);
        await sleep(200);
        await tapBtn('^Фолд|^Сброс|^Пас', 'Poker', 500);
        note(`фолд ${pal} ${hole}`, { cards: e, folded: await page.evaluate(() => window.__game.scene.getScene('Poker').h.players[0].folded) });
        await shot(`fold-${pal}-${hole}`, 'Poker');
      }
    },
    async combos() {
      await start({ key: 'Poker', near: 1, data: { table: 'wagoner', eventId: 'tavern', optionIndex: 1 } });
      await tapBtn('Комбинации', 'Poker', 700); await shot('combos-1', 'Poker');
      await tapL(380, 372, 700); await shot('combos-2', 'Poker');
    },
    async sound() {
      await start({ key: 'Battle', type: 'enemy', near: 1 });
      note('зона звука', await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); const v = window.__vp(); const out = []; const rec = (l) => l.forEach((o) => { if (o.input && o.input.enabled && o.type !== 'Rectangle' || (o.input && o.width < 60 && o.y < 26)) { const b = o.getBounds(); if (b.y < 30 && b.x > 540) out.push({ k: o.texture && o.texture.key, t: o.type, r: [b.x, b.y, b.width, b.height].map(Math.round), hit: o.input.hitArea && [o.input.hitArea.width, o.input.hitArea.height], css: [b.width, b.height].map((q) => Math.round(q * v.zoom / v.dpr)) }); } if (o.list) rec(o.list); }); rec(s.children.list); return out; }));
    },
    async play() {
      // обычный бой от начала до конца, только касания
      await start({ key: 'Battle', type: 'enemy', near: 1 });
      const t0 = Date.now(); let turns = 0, res = 'время вышло';
      while (Date.now() - t0 < 240000) {
        await page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return !s.sys.isActive() || s.b.over || !s.busy; }, null, { timeout: 150000 });
        const st = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { on: s.sys.isActive(), over: s.b.over, hp: s.b.hero.hp, ehp: s.b.enemy.hp }; });
        if (st.over || !st.on) { res = st; break; }
        for (let k = 0; k < 3; k++) {
          const p = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); const sel = s.hand.filter((v) => s.selected.has(v.card.uid)).map((v) => v.card); const c = s.hand.filter((v) => !s.selected.has(v.card.uid) && s.b.canAdd(sel, v.card) === 'ok').sort((a, b) => b.card.power - a.card.power)[0]; return c && [c.x, c.y]; });
          if (!p) break; await tapL(p[0], p[1], 220);
        }
        const b = await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); const x = s.selected.size ? s.confirmBtn : s.skipBtn; return [x.x, x.y]; });
        await tapL(b[0], b[1], 400); await tapL(320, 236, 200); turns++;
      }
      await sleep(3000);
      note('бой', { фаз: turns, итог: res, сек: Math.round((Date.now() - t0) / 1000) });
      await shot('play-end', await page.evaluate(() => window.__qa.scenes()[0]));
    },
  };
  for (const p of parts) {
    try { await PART[p](); } catch (e) { note(`СБОЙ ${p}`, e.message.split('\n')[0]); await page.screenshot({ path: path.join(OUT, `FAIL-${p}-${dev.id}.png`) }).catch(() => {}); }
  }
  console.log(dev.id, 'ошибки консоли:', log.errors.length, log.errors.join(' | '));
  fs.writeFileSync(path.join(OUT, `log-${parts.join('_')}-${dev.id}.json`), JSON.stringify(log, null, 1));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  const wp = opt('webp', '');
  if (wp) {
    // JSON-карта {"имя.webp": "исходный.png"}: --webp=map.json --dst=DIR
    const map = JSON.parse(fs.readFileSync(wp, 'utf8')); const dst = path.resolve(opt('dst', OUT)); fs.mkdirSync(dst, { recursive: true });
    const page = await browser.newPage();
    for (const [name, src] of Object.entries(map)) {
      const b = await page.evaluate(async ([b64, q]) => { const i = new Image(); i.src = 'data:image/png;base64,' + b64; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); return c.toDataURL('image/webp', q).split(',')[1]; }, [fs.readFileSync(src).toString('base64'), Number(opt('q', '0.85'))]);
      fs.writeFileSync(path.join(dst, name), Buffer.from(b, 'base64'));
    }
  } else for (const dev of DEVICES) if (!only || dev.id === only) await run(browser, dev);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
