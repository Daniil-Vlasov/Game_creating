/* v0.9.1 UI-2: Kurale во всей игре (Р-1), карточки мастерства К1 (Р-2), лист «Реакции рун» (Р-3), окно «Статусы» (П91-6),
 * затемнение окон до краёв (Р-9), касание звука на прокрученной прогулке.
 * Запуск: npx vite --port 5291 → NODE_PATH=$(npm root -g) node scripts/playtest/v091-ui2-shots.cjs [base] [--only=892x412]
 *   [--before=http://localhost:5292/] (сборка до UI-2 — кадры боя «до») [--out=docs/playtest/v0.9.1/ui2]
 * Кадры: титул, прогулка, бой (рука), лист реакций (все страницы, ?node=1 и ?node=11, максимум мастерства),
 * окно состояния врага (черта + 3 раздела), пак мастерства К1 (3 карточки), лавка, событие; фрагмент ×3 на 915×412.
 * Проверки (result.json): жёлтого текста на светлом окне нет; ни один текст окна не выходит за рамку; касание за 640
 * при открытом окне не нажимает кнопки сцены; «было → стало» карточки = база реакции в бою после выбора (Battle.preview);
 * текст рисуется Kurale (document.fonts.check) и с resolution = зум. */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5291/';
const BEFORE = (args.find((a) => a.startsWith('--before=')) || '').slice(9);
const OUT = path.resolve(__dirname, '../..', (args.find((a) => a.startsWith('--out=')) || '--out=docs/playtest/v0.9.1/ui2').slice(6));
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEED = 7;
const DEVICES = [
  { id: '892x412', w: 892, h: 412, dpr: 2.625 },
  { id: '800x360', w: 800, h: 360, dpr: 2 },
  { id: '915x412', w: 915, h: 412, dpr: 2.625 },
  { id: '1280x800', w: 1280, h: 800, dpr: 2 },
];
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const errors = [];
const fails = [];
const result = { devices: {} };
const log = (s) => console.log(s);

async function open(browser, dev, base, query = '') {
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  const tag = `${dev.id}${query}`;
  page.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${tag}] console.error: ${m.text()}`); });
  await page.goto(`${base}?adapt=0&fs=0${query ? '&' + query : ''}`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 120000 });
  await sleep(1500);
  const P = { ctx, page, dev };
  P.shot = (name, clip) => page.screenshot({ path: path.join(OUT, `${dev.id}-${name}.png`), ...(clip ? { clip } : {}) });
  P.css = (x, y) => page.evaluate(([x, y]) => { const v = window.__vp(); return { x: (v.originX + v.zoom * x) / v.dpr, y: (v.originY + v.zoom * y) / v.dpr }; }, [x, y]);
  P.tap = async (x, y) => { const c = await P.css(x, y); await page.touchscreen.tap(c.x, c.y); await sleep(200); };
  P.start = (key, node, choose) => page.evaluate(async ([key, node, choose]) => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    r.reset();
    const L = data.ROUTE_LAYERS;
    if (node != null) r.qaStartAt(node);
    if (choose) {
      const n = node ?? 0;
      const i = L[n].findIndex((x) => choose.includes(x.type));
      if (i >= 0) r.choose(i);
    }
    window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
    window.__game.scene.start(key);
  }, [key, node, choose]);
  P.wait = async (key) => {
    await page.waitForFunction((k) => { const s = window.__game.scene.getScene(k); return s && s.sys.isActive() && !s.cameras.main.fadeEffect.isRunning; }, key, { timeout: 60000 });
    await sleep(1200);
  };
  return P;
}

/** Первая точка маршрута с типом из списка (не раньше from). */
const nodeOf = (P, types, from = 0) => P.page.evaluate(async ([types, from]) => {
  const data = await import('/src/core/data.ts');
  return data.ROUTE_LAYERS.findIndex((l, i) => i >= from && l.some((x) => types.includes(x.type)));
}, [types, from]);

/** Тексты верхнего оверлея (depth ≥ 300) сцены: цвет, рамки в логических px, рамка окна. */
const overlayProbe = (P, key) => P.page.evaluate((key) => {
  const s = window.__game.scene.getScene(key);
  const layers = s.children.list.filter((o) => o.type === 'Container' && o.depth >= 300 && o.depth < 900 && o.active && o.visible);
  const layer = layers[layers.length - 1];
  if (!layer) return null;
  const texts = [];
  let frame = null;
  const rec = (list) => list.forEach((o) => {
    if (!o.visible) return;
    if (o.type === 'Text') { const b = o.getBounds(); texts.push({ t: o.text, c: o.style.color, x0: b.x, y0: b.y, x1: b.right, y1: b.bottom, font: o.style.fontFamily, res: o.style.resolution }); }
    if (o.type === 'Image' && /^frame|panel/.test(o.texture.key) && !frame) { const b = o.getBounds(); frame = { x0: b.x, y0: b.y, x1: b.right, y1: b.bottom }; }
    if (o.list) rec(o.list);
  });
  rec(layer.list);
  return { texts, frame, style: window.__run.darkness < 0.5 ? 'light' : 'dark' };
}, key);

/** Жёлтый: оттенок 40–65°, насыщенность > 0.5, светлота > 0.45. */
function isYellow(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return false;
  const d = mx - mn;
  const sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return h >= 40 && h <= 65 && sat > 0.5 && l > 0.45 && l < 0.8; // сливочный (l ≥ 0.8) — не жёлтый
}

/** Проверка окна: жёлтое на светлом, вылет текста за рамку, наложение текстов друг на друга. */
function checkOverlay(dev, name, info) {
  if (!info) { fails.push(`[${dev}] ${name}: окно не найдено`); return; }
  const bad = [];
  for (const t of info.texts) {
    if (info.style === 'light' && isYellow(t.c)) bad.push(`жёлтый на светлом: «${t.t}» ${t.c}`);
    if (info.frame && (t.x0 < info.frame.x0 + 2 || t.x1 > info.frame.x1 - 2 || t.y0 < info.frame.y0 + 2 || t.y1 > info.frame.y1 - 2)) bad.push(`за рамкой: «${t.t.slice(0, 40)}» [${t.x0.toFixed(0)},${t.y0.toFixed(0)}–${t.x1.toFixed(0)},${t.y1.toFixed(0)}]`);
    if (!/Kurale/.test(t.font)) bad.push(`не Kurale: «${t.t}» ${t.font}`);
  }
  // наложение строк: пересечение рамок двух непустых текстов больше 2 px по обеим осям
  const T = info.texts.filter((t) => t.t.trim());
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
    const a = T[i], b = T[j];
    const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (ox > 2 && oy > 3) bad.push(`наложение: «${a.t.slice(0, 24)}» × «${b.t.slice(0, 24)}»`);
  }
  if (bad.length) fails.push(...bad.map((b) => `[${dev}] ${name}: ${b}`));
  return bad.length;
}

/** Касание за краем 640 (если видно) при открытом окне: кнопки сцены под окном не нажимаются, окно закрывается или стоит. */
async function tapOutside(P) {
  const vis = await P.page.evaluate(() => { const v = window.__vp(); return { left: -v.originX / v.zoom, right: (v.bufW - v.originX) / v.zoom }; });
  if (vis.right < 646) return null;
  return { x: (640 + vis.right) / 2, y: 370 };
}

async function battleScenes(P, dev, node, tag) {
  await P.start('Battle', node, ['enemy', 'elite', 'boss']);
  await P.page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s && s.sys.isActive() && s.b && !s.busy; }, null, { timeout: 60000 });
  await sleep(1500);
  await P.shot(`battle-${tag}`);
  if (dev.id === '915x412' && tag === 'n1') {
    // фрагмент ×3: рука (камень цены, Сила, подписи) и верхняя полоса
    const v = await P.page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    await P.shot('battle-n1-hand-crop', { x: Math.round(v.w * 0.24), y: Math.round(v.h * 0.6), width: 240, height: 120 });
  }
  // максимум мастерства — самые длинные числа в листе
  await P.page.evaluate(() => {
    const r = window.__run;
    for (const id of ['lone', 'pure', 'duo', 'triad', 'circle']) for (const ph of ['atk', 'def']) r.mastery[`${id}.${ph}`] = 5;
  });
  const m = await P.page.evaluate(async () => { const m = await import('/src/ui/reactionsOverlay.ts'); window.__rx = m; return true; });
  for (let pg = 0; pg < 2; pg++) {
    await P.page.evaluate((pg) => {
      const s = window.__game.scene.getScene('Battle');
      window.__rxLayer = window.__rx.openReactionsOverlay(s);
      // перелистнуть на страницу pg (кнопка «Далее» — третья с конца)
      for (let i = 0; i < pg; i++) { const next = window.__rxLayer.list.filter((o) => o.type === 'Container' && o.input).slice(-2)[0]; next.emit('pointerdown'); next.emit('pointerup'); }
    }, pg);
    await sleep(400);
    const info = await overlayProbe(P, 'Battle');
    const n = checkOverlay(dev.id, `reactions-${tag}-p${pg + 1}`, info);
    await P.shot(`reactions-${tag}-p${pg + 1}`);
    if (pg === 0) {
      // касание за 640: окно закрывается, бой не реагирует (фаза и выбор те же)
      const out = await tapOutside(P);
      if (out) {
        const before = await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { ph: s.b.phase, sel: s.selected.size, turn: s.b.turn }; });
        await P.tap(out.x, out.y);
        await sleep(300);
        const after = await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { ph: s.b.phase, sel: s.selected.size, turn: s.b.turn, open: !!window.__rxLayer.scene }; });
        if (before.ph !== after.ph || before.sel !== after.sel || before.turn !== after.turn) fails.push(`[${dev.id}] reactions: касание за 640 нажало бой ${JSON.stringify([before, after])}`);
        result.devices[dev.id][`reactionsOutsideTap-${tag}`] = { closed: !after.open };
        if (after.open) await P.page.evaluate(() => window.__rxLayer.destroy());
      } else await P.page.evaluate(() => window.__rxLayer.destroy());
    } else await P.page.evaluate(() => window.__rxLayer.destroy());
    result.devices[dev.id][`reactions-${tag}-p${pg + 1}`] = { problems: n };
  }
  // окно состояния врага через настоящую зону касания (черта/статусы), с 3+ разделами
  await P.page.evaluate(() => {
    const s = window.__game.scene.getScene('Battle');
    s.b.enemy.setSt('burn', 6);
    s.b.enemy.setSt('vuln', 2);
    s.b.enemy.marks = { element: 'fire', count: 3 };
    s.refreshUi();
  });
  await sleep(300);
  await P.tap(540, 130);
  await sleep(500);
  const st = await overlayProbe(P, 'Battle');
  const n = checkOverlay(dev.id, `state-${tag}`, st);
  result.devices[dev.id][`state-${tag}`] = { problems: n, texts: st && st.texts.length };
  await P.shot(`state-${tag}`);
  // статусы героя
  await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.children.list.filter((o) => o.type === 'Container' && o.depth === 300).forEach((o) => o.destroy()); s.stateOpen = false; });
}

/** Пак мастерства: 3 карточки К1 (реакция Атака, реакция Защита, родство), выбор → бой: база реакции = «стало». */
async function masteryPack(P, dev) {
  await P.start('Shop', 3);
  await P.wait('Shop');
  const cards = await P.page.evaluate(async () => {
    const data = await import('/src/core/data.ts');
    const econ = await import('/src/core/economy.ts');
    const po = await import('/src/ui/packOverlay.ts');
    const r = window.__run;
    r.mastery['duo.atk'] = 2; r.mastery['triad.def'] = 1; r.mastery['affinity.water'] = 1;
    const pack = data.ECONOMY.packs.find((p) => /master/.test(p.id)) || data.ECONOMY.packs[0];
    const cards = [
      { kind: 'mastery', track: 'duo.atk', from: 2, to: 3 },
      { kind: 'mastery', track: 'triad.def', from: 1, to: 2 },
      { kind: 'mastery', track: 'affinity.water', from: 1, to: 2 },
    ];
    window.__offer = { pack, cards };
    const s = window.__game.scene.getScene('Shop');
    po.openPackOverlay(s, window.__offer, () => { window.__packDone = true; });
    return cards.map((c) => ({ ...c, info: econ.masteryCardInfo(c.track, c.from, c.to) }));
  });
  await sleep(4500);
  await P.shot('pack-mastery-K1');
  const info = await overlayProbe(P, 'Shop');
  const n = checkOverlay(dev.id, 'pack-mastery', info && { ...info, frame: null });
  result.devices[dev.id].packMastery = { problems: n, cards: cards.map((c) => ({ track: c.track, was: c.info.was, stat: c.info.stat, ratio: [c.info.ratioFrom, c.info.ratioTo] })) };
  // выбор первой карточки и «Взять»; затем бой: база той же реакции в Battle.preview
  const check = [];
  for (const c of cards) {
    const real = await P.page.evaluate(async (c) => {
      const { Battle } = await import('/src/core/battle.ts');
      const data = await import('/src/core/data.ts');
      const r = window.__run;
      const mastery = { ...r.mastery, [c.track]: c.to };
      if (c.track.startsWith('affinity.')) {
        const el = c.track.split('.')[1];
        const sc = await import('/src/core/scoring.ts');
        return { ratio: sc.affinityRatio(mastery, el) };
      }
      const [rid, phase] = c.track.split('.');
      const req = data.REACTIONS.find((x) => x.id === rid).requirement;
      const k = req.type === 'distinct' ? req.count : 0;
      const els = k === 0 ? ['fire'] : k === 1 ? ['fire', 'fire'] : ['fire', 'air', 'earth', 'water'].slice(0, k);
      const deck = els.map((element, i) => ({ uid: 9000 + i, element, power: 5, rank: 1, props: [], rarity: 'common' }));
      const hero = { ...r, deck, spells: [], mastery, hp: 100, maxHp: 100 };
      const enemy = data.ENEMIES[0];
      const b = new Battle(hero, enemy, () => 0.5);
      b.start();
      b.hand = deck.slice();
      b.phase = phase;
      b.energy = 9;
      const pv = b.preview(deck.map((d) => d.uid));
      return { base: pv && pv.score.base, reaction: pv && pv.score.reaction.id, level: pv && pv.score.level };
    }, c);
    const card = c.info;
    const line = c.track.startsWith('affinity.')
      ? `${c.track}: карточка ${Math.round(card.ratioFrom * 100)} % → ${Math.round(card.ratioTo * 100)} % / бой после выбора: ${Math.round(real.ratio * 100)} %`
      : `${c.track}: карточка ${card.was.join('×')} → ${card.stat.join('×')} / бой после выбора: ${real.base && real.base.join('×')} (реакция ${real.reaction}, ур.${real.level})`;
    const ok = c.track.startsWith('affinity.') ? Math.abs(real.ratio - card.ratioTo) < 1e-9 : real.base && real.base[0] === card.stat[0] && real.base[1] === card.stat[1];
    if (!ok) fails.push(`[${dev.id}] К1 расходится с боем: ${line}`);
    check.push({ ok, line });
  }
  result.devices[dev.id].masteryVsBattle = check;
  // настоящий выбор: касание карточки 1 и «Взять» → уровень трека в забеге
  await P.tap(320 - 198, 190);
  await sleep(300);
  await P.shot('pack-mastery-K1-selected');
  await P.tap(170, 338);
  await sleep(600);
  const lvl = await P.page.evaluate(() => window.__run.mastery['duo.atk']);
  result.devices[dev.id].takenLevel = lvl;
  if (lvl !== 3) fails.push(`[${dev.id}] после «Взять» duo.atk = ${lvl}, ждали 3`);
  await sleep(4000);
  await P.page.evaluate(() => { window.__game.scene.getScene('Shop').tweens.timeScale = 1; });
}

/** Пак мастерства на тёмном этапе (только 1280×800 и 892×412). */
async function masteryPackDark(P) {
  await P.start('Shop', 11);
  await P.wait('Shop');
  await P.page.evaluate(async () => {
    const data = await import('/src/core/data.ts');
    const po = await import('/src/ui/packOverlay.ts');
    const pack = data.ECONOMY.packs.find((p) => p.id === 'mastery');
    const cards = [
      { kind: 'mastery', track: 'circle.atk', from: 2, to: 3 },
      { kind: 'mastery', track: 'pure.def', from: 4, to: 5 },
      { kind: 'mastery', track: 'affinity.fire', from: 2, to: 3 },
    ];
    po.openPackOverlay(window.__game.scene.getScene('Shop'), { pack, cards }, () => undefined);
  });
  await sleep(4500);
  await P.shot('pack-mastery-K1-n11');
}

/** Звук на прогулке при прокрученной камере: касание по значку переключает звук. */
async function walkMute(P, dev) {
  const n = await nodeOf(P, ['enemy', 'event', 'shop', 'campfire'], 1);
  await P.start('Walk', n);
  await P.wait('Walk');
  await sleep(2500);
  const pos = await P.page.evaluate(() => {
    const s = window.__game.scene.getScene('Walk');
    if (s.cameras.main.scrollX < 50) s.cameras.main.scrollX = 240; // прокрученная камера (как в середине прогулки)
    const note = s.children.list.flatMap((o) => (o.list ? o.list : [o])).find((o) => o.texture && o.texture.key === 'icon-note');
    const v = window.__vp();
    const m = note.getWorldTransformMatrix();
    return { x: (v.originX + v.zoom * m.tx) / v.dpr, y: (v.originY + v.zoom * m.ty) / v.dpr, scroll: s.cameras.main.scrollX };
  });
  const before = await P.page.evaluate(async () => (await import('/src/audio/SoundEngine.ts')).Sound.muted);
  await P.page.touchscreen.tap(pos.x, pos.y);
  await sleep(300);
  const after = await P.page.evaluate(async () => (await import('/src/audio/SoundEngine.ts')).Sound.muted);
  result.devices[dev.id].walkMute = { scrollX: pos.scroll, toggled: before !== after };
  if (before === after) fails.push(`[${dev.id}] звук на прогулке (scrollX ${pos.scroll.toFixed(0)}) не переключился`);
  if (before !== after) { await P.page.touchscreen.tap(pos.x, pos.y); await sleep(200); }
  await P.shot('walk');
}

async function runDevice(browser, dev) {
  result.devices[dev.id] = {};
  const P = await open(browser, dev, BASE);
  const font = await P.page.evaluate(() => ({ kurale: document.fonts.check('12px "Kurale"', 'Жж'), sym: document.fonts.check('12px "Trail Symbols"', '→'), zoom: window.__vp().zoom }));
  result.devices[dev.id].font = font;
  if (!font.kurale) fails.push(`[${dev.id}] Kurale не загружен`);
  await P.shot('title');
  const n1 = await nodeOf(P, ['enemy']);
  await battleScenes(P, dev, n1, 'n1');
  const n11 = await nodeOf(P, ['enemy', 'elite', 'boss'], 11);
  await battleScenes(P, dev, n11, 'n11');
  const res = await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); const t = s.children.list.find((o) => o.type === 'Text'); return t ? t.style.resolution : null; });
  result.devices[dev.id].textResolution = res;
  if (Math.abs((res || 0) - font.zoom) > 0.01) fails.push(`[${dev.id}] resolution текста ${res} ≠ зум ${font.zoom}`);
  await masteryPack(P, dev);
  if (dev.id === '1280x800' || dev.id === '892x412' || dev.id === '915x412') await masteryPackDark(P);
  await walkMute(P, dev);
  await P.start('Shop', 3);
  await P.wait('Shop');
  await P.shot('shop');
  const ev = await nodeOf(P, ['event']);
  await P.start('Encounter', ev, ['event']);
  await P.wait('Encounter');
  await P.shot('event');
  await P.ctx.close();
  if (BEFORE && (dev.id === '915x412' || dev.id === '892x412')) {
    const B = await open(browser, dev, BEFORE);
    await B.start('Battle', n1, ['enemy']);
    await B.page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s && s.sys.isActive() && s.b && !s.busy; }, null, { timeout: 60000 });
    await sleep(1500);
    await B.shot('battle-n1-BEFORE');
    if (dev.id === '915x412') {
      const v = await B.page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
      await B.shot('battle-n1-hand-crop-BEFORE', { x: Math.round(v.w * 0.24), y: Math.round(v.h * 0.6), width: 240, height: 120 });
    }
    await B.ctx.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  for (const dev of DEVICES) {
    if (only && !only.split(',').includes(dev.id)) continue;
    log(`== ${dev.id}`);
    try { await runDevice(browser, dev); } catch (e) { fails.push(`[${dev.id}] сбой прогона: ${e.message.split('\n')[0]}`); }
  }
  await browser.close();
  result.fails = fails;
  result.errors = errors;
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(result, null, 2));
  log(JSON.stringify(result, null, 1).slice(0, 6000));
  log(`fails: ${fails.length}, errors: ${errors.length}`);
})();
