/* v0.9.1 UI-3 (Р-11, Р-9, П91-6 6.3): обход экранов на телефонах и планшете.
 * Экраны: титул, прогулка, развилка, сумка, бой, превью розыгрыша, окно заклинания, «Состояние врага», «Реакции рун»,
 * событие, костёр, выбор руны (закалка), лавка, паки ×3, покер (стол, «Комбинации» стр. 1–2), смерть, победа.
 * На каждом кадре (result.json):
 *   audit — qa.audit (тексты за 640×400, наложения текстов, подписи шире кнопок, тач-цели < 24);
 *   yellow — жёлтый текст (оттенок 40–65°, S > 0.5, L > 0.45) на светлом фоне: средняя яркость кольца в 1 px вокруг
 *            текста > 0.55; тексты под модальной подложкой не проверяются;
 *   dim — для окон: углы экрана за 640 затемнены (яркость угла кадра ≤ 0.45 от яркости без окна не меряем — проверяем,
 *         что модальная подложка покрывает весь экран: её прямоугольник ⊇ видимой области).
 * Запуск: npx vite --port 5333 → NODE_PATH=$(npm root -g) node scripts/playtest/v091-ui3-walk.cjs [base] [--only=892x412] [--screens=a,b]
 * Кадры: docs/playtest/v0.9.1/ui3/<профиль>-<экран>.png */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5333/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9.1/ui3');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEED = 7;
const DEVICES = [
  { id: '800x360', w: 800, h: 360, dpr: 2 },
  { id: '892x412', w: 892, h: 412, dpr: 2.625 },
  { id: '915x412', w: 915, h: 412, dpr: 2.625 },
  { id: '1280x800', w: 1280, h: 800, dpr: 2 },
];
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const screenFilter = (args.find((a) => a.startsWith('--screens=')) || '').slice(10).split(',').filter(Boolean);
const result = { errors: [], fails: [], devices: {} };

async function open(browser, dev, query = '') {
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
  page.on('pageerror', (e) => result.errors.push(`[${dev.id}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') result.errors.push(`[${dev.id}] console.error: ${m.text()}`); });
  await page.goto(`${BASE}?adapt=0&fs=0${query ? '&' + query : ''}`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 120000 });
  await sleep(1200);
  return { ctx, page };
}

/** Перейти в сцену (как v091-corners). */
const goto = (page, kind) => page.evaluate(async (kind) => {
  const data = await import('/src/core/data.ts');
  const r = window.__run;
  r.reset();
  r.gold = 400;
  r.spells = data.SPELLS.filter((s) => s.rarity === 'legendary' || s.rarity === 'cursed' || s.rarity === 'epic').slice(0, 4);
  const L = data.ROUTE_LAYERS;
  const at = (pred) => { const n = L.findIndex((l) => l.some(pred)); r.qaStartAt(n); r.choose(L[n].findIndex(pred)); };
  const pick = {
    title: () => 'Title',
    walk: () => { const n = L.findIndex((l, i) => i > 0 && l.length > 1); r.qaStartAt(n); r.choice = -1; return 'Walk'; },
    battle: () => { at((x) => x.type === 'enemy'); return 'Battle'; },
    event: () => { at((x) => x.type === 'event' && data.eventById(x.id).kind !== 'tavern'); return 'Encounter'; },
    campfire: () => { at((x) => x.type === 'campfire'); return 'Encounter'; },
    shop: () => 'Shop',
    poker: () => 'Poker',
  };
  const key = pick[kind]();
  window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
  window.__game.scene.start(key, kind === 'poker' ? { table: 'wagoner', eventId: 'tavern', optionIndex: 1 } : undefined);
  return key;
}, kind);

const waitScene = async (page, key) => {
  await page.waitForFunction((k) => {
    const s = window.__game.scene.getScene(k);
    return s && s.sys.isActive() && !s.cameras.main.fadeEffect.isRunning && (k !== 'Battle' || (s.b && !s.busy));
  }, key, { timeout: 60000 });
  await sleep(1200);
};

/** Касание логической точки (экранные координаты 640×400). */
async function tapL(page, x, y) {
  const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return { x: (v.originX + v.zoom * x) / v.dpr, y: (v.originY + v.zoom * y) / v.dpr }; }, [x, y]);
  await page.touchscreen.tap(c.x, c.y);
  await sleep(350);
}
/** Касание кнопки по подписи (qa.find). */
async function tapBtn(page, re, key) {
  const t = await page.evaluate(([re, key]) => window.__qa.find(re, key), [re, key]);
  if (!t) throw new Error(`нет кнопки ${re}`);
  await tapL(page, t.cx, t.cy);
}

/** Экраны: kind — сцена, then — действия после входа. */
const SCREENS = {
  title: { kind: 'title', key: 'Title' },
  walk: { kind: 'walk', key: 'Walk' },
  fork: { kind: 'walk', key: 'Walk', then: async (p) => { await p.evaluate(() => { const s = window.__game.scene.getScene('Walk'); if (s.forkX) s.hero.x = s.forkX - 2; }); await sleep(1500); } },
  bag: { kind: 'walk', key: 'Walk', modal: true, then: async (p) => {
    const at = await p.evaluate(() => { const s = window.__game.scene.getScene('Walk'); const i = s.children.list.find((o) => o.texture && o.texture.key === 'icon-bag'); return i ? [i.x, i.y] : null; });
    if (!at) throw new Error('нет значка сумки');
    await tapL(p, at[0], at[1]); await sleep(400);
  } },
  'bag-item': { kind: 'walk', key: 'Walk', modal: true, then: async (p) => {
    const at = await p.evaluate(() => { const s = window.__game.scene.getScene('Walk'); const i = s.children.list.find((o) => o.texture && o.texture.key === 'icon-bag'); return [i.x, i.y]; });
    await tapL(p, at[0], at[1]); await sleep(400);
    await tapL(p, 320 - 2 * 46, 176); await sleep(500);
  } },
  battle: { kind: 'battle', key: 'Battle' },
  preview: { kind: 'battle', key: 'Battle', then: async (p) => { await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.toggle(s.hand[0]); s.toggle(s.hand[1]); s.toggle(s.hand[2]); }); await sleep(500); } },
  spell: { kind: 'battle', key: 'Battle', modal: true, then: async (p) => { const sl = await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return [s.slots[0].x, s.slots[0].y]; }); await tapL(p, sl[0], sl[1]); await sleep(500); } },
  state: { kind: 'battle', key: 'Battle', modal: true, then: async (p) => {
    await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.setSt('burn', 6); s.b.enemy.marks = { element: 'fire', count: 3 }; s.refreshUi(); s.openEnemyState(); });
    await sleep(600);
  } },
  reactions: { kind: 'battle', key: 'Battle', modal: true, then: async (p) => { await tapBtn(p, '^\\?$', 'Battle'); await sleep(600); } },
  event: { kind: 'event', key: 'Encounter' },
  campfire: { kind: 'campfire', key: 'Encounter' },
  deckpick: { kind: 'campfire', key: 'Encounter', modal: true, then: async (p) => { await tapBtn(p, 'Закалить', 'Encounter'); await sleep(600); } },
  shop: { kind: 'shop', key: 'Shop' },
  'pack-1': { kind: 'shop', key: 'Shop', modal: true, then: (p) => buyPack(p, 0) },
  'pack-2': { kind: 'shop', key: 'Shop', modal: true, then: (p) => buyPack(p, 1) },
  'pack-3': { kind: 'shop', key: 'Shop', modal: true, then: (p) => buyPack(p, 2) },
  poker: { kind: 'poker', key: 'Poker', then: async () => sleep(1500) },
  'combos-1': { kind: 'poker', key: 'Poker', modal: true, then: async (p) => { await sleep(1500); await tapBtn(p, 'Комбинации', 'Poker'); await sleep(600); } },
  'combos-2': { kind: 'poker', key: 'Poker', modal: true, then: async (p) => { await sleep(1500); await tapBtn(p, 'Комбинации', 'Poker'); await sleep(600); await tapL(p, 380, 372); await sleep(600); } },
  defeat: { kind: 'battle', key: 'Battle', then: async (p) => { await p.evaluate(() => window.__game.scene.getScene('Battle').defeat()); await sleep(2500); } },
  victory: { kind: 'battle', key: 'Battle', then: async (p) => { await p.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.hp = 0; s.victory(); }); await sleep(2500); } },
};

async function buyPack(p, i) {
  await p.evaluate((i) => { const s = window.__game.scene.getScene('Shop'); s.buyPack(i); }, i);
  for (let k = 0; k < 60; k++) { await sleep(150); if (await p.evaluate(() => !!window.__qa.find('^Взять|^Пропустить|^Готово', 'Shop'))) break; }
  await sleep(600);
}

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
  h = (h * 60 + 360) % 360;
  return h >= 40 && h <= 65 && sat > 0.5 && l > 0.45 && l < 0.85; // кремово-белые (#fff4d0 L 0.91, #f0e4cc L 0.87) — не жёлтые
}

/** Жёлтые тексты (кроме верхней полосы) с прямоугольником в буферных px. */
const yellowTexts = (page, key) => page.evaluate((key) => {
  const s = window.__game.scene.getScene(key);
  const v = window.__vp();
  const cam = s.cameras.main;
  const out = [];
  const vis = (o) => { let a = 1; for (let p = o; p; p = p.parentContainer) { if (p.visible === false) return 0; a *= p.alpha ?? 1; } return a; };
  // порядок отрисовки; тексты под модальной подложкой (затемнены) не проверяем
  s.sys.displayList.depthSort();
  const order = [];
  const walk = (list) => list.forEach((o) => { order.push(o); if (o.list && o.type === 'Container') walk(o.list); });
  walk(s.sys.displayList.list);
  let blk = -1;
  order.forEach((o, i) => { if (o.type === 'Rectangle' && o.input && o.input.enabled && vis(o) > 0 && o.fillAlpha >= 0.3 && o.width >= 600) blk = i; });
  const above = new Set(order.slice(blk + 1));
  const rec = (list) => list.forEach((o) => {
    if (o.type === 'Text' && o.text && o.text.trim() && vis(o) > 0.5 && above.has(o)) {
      const b = o.getBounds();
      let sf = o.scrollFactorX ?? 1; for (let p = o.parentContainer; p; p = p.parentContainer) sf = p.scrollFactorX;
      const x = b.x - cam.scrollX * sf;
      if (b.y + b.height > 26) out.push({ t: o.text.slice(0, 40), c: o.style.color, x0: v.originX + v.zoom * x, y0: v.originY + v.zoom * b.y, x1: v.originX + v.zoom * (x + b.width), y1: v.originY + v.zoom * (b.y + b.height) });
    }
    if (o.list) rec(o.list);
  });
  rec(s.children.list);
  return out;
}, key);

/** Средняя яркость кольца 1 px вокруг прямоугольника на снимке (буферные px = пиксели снимка). */
async function ringLum(page, file, rects) {
  return page.evaluate(async ([b64, rects]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const lum = (x, y) => { x = Math.max(0, Math.min(c.width - 1, Math.round(x))); y = Math.max(0, Math.min(c.height - 1, Math.round(y))); const i = (y * c.width + x) * 4; return (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; };
    return rects.map((r) => {
      let s = 0, n = 0;
      for (let x = r.x0; x <= r.x1; x += 2) { s += lum(x, r.y0 - 1) + lum(x, r.y1 + 1); n += 2; }
      for (let y = r.y0; y <= r.y1; y += 2) { s += lum(r.x0 - 1, y) + lum(r.x1 + 1, y); n += 2; }
      return n ? s / n : 0;
    });
  }, [fs.readFileSync(file).toString('base64'), rects]);
}

/** Модальная подложка покрывает всю видимую область. */
const dimCovers = (page, key) => page.evaluate((key) => {
  const s = window.__game.scene.getScene(key);
  const v = window.__vp();
  const all = [];
  const rec = (list) => list.forEach((o) => { all.push(o); if (o.list) rec(o.list); });
  rec(s.children.list);
  const left = -v.originX / v.zoom, right = (v.bufW - v.originX) / v.zoom, top = -v.originY / v.zoom, bottom = (v.bufH - v.originY) / v.zoom;
  const dims = all.filter((o) => o.type === 'Rectangle' && o.input && o.input.enabled && o.fillAlpha >= 0.3 && o.visible && o.width >= 600);
  if (!dims.length) return 'нет подложки';
  const ok = dims.some((o) => { const b = o.getBounds(); return b.x <= left + 0.5 && b.right >= right - 0.5 && b.y <= top + 0.5 && b.bottom >= bottom - 0.5; });
  return ok ? 'ok' : `подложка не до краёв (${dims.map((o) => { const b = o.getBounds(); return [b.x, b.y, b.right, b.bottom].map(Math.round).join(','); }).join(' | ')}; экран ${[left, top, right, bottom].map(Math.round).join(',')})`;
}, key);

(async () => {
  const browser = await chromium.launch();
  for (const dev of DEVICES) {
    if (only && dev.id !== only) continue;
    const res = (result.devices[dev.id] = {});
    for (const [name, sc] of Object.entries(SCREENS)) {
      if (screenFilter.length && !screenFilter.includes(name)) continue;
      const { ctx, page } = await open(browser, dev);
      try {
        if (sc.kind !== 'title') { await goto(page, sc.kind); }
        await waitScene(page, sc.key);
        if (sc.then) await sc.then(page);
        const file = path.join(OUT, `${dev.id}-${name}.png`);
        await page.screenshot({ path: file });
        const audit = await page.evaluate((k) => window.__qa.audit(k), sc.key);
        const yt = (await yellowTexts(page, sc.key)).filter((t) => isYellow(t.c));
        const lums = yt.length ? await ringLum(page, file, yt) : [];
        const yellow = yt.map((t, i) => ({ ...t, bg: +lums[i].toFixed(2) })).filter((t) => t.bg > 0.55).map((t) => `«${t.t}» ${t.c} на фоне ${t.bg}`);
        const dim = sc.modal ? await dimCovers(page, sc.key) : '—';
        res[name] = { issues: audit.issues, yellow, dim };
        const bad = [...yellow.map((y) => `жёлтый на светлом ${y}`), ...(sc.modal && dim !== 'ok' ? [dim] : [])];
        const iss = audit.issues.map((i) => i.kind === 'overlap' ? `наложение «${i.a}» × «${i.b}» ${i.ix}×${i.iy}` : i.kind === 'small' ? `цель < 24: ${i.label} ${i.w}×${i.h}` : `${i.kind}: ${i.text || i.label || ''}`);
        if (bad.length) result.fails.push(`${dev.id} ${name}: ${bad.join('; ')}`);
        console.log(`${dev.id} ${name}: ${bad.length ? 'FAIL ' + bad.join('; ') : 'ok'}${iss.length ? ' | аудит: ' + iss.join('; ') : ''}`);
      } catch (e) {
        result.errors.push(`${dev.id} ${name}: ${e.message.split('\n')[0]}`);
        console.log(`${dev.id} ${name}: ERROR ${e.message.split('\n')[0]}`);
      }
      await ctx.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, `walk-result${only ? '-' + only : ''}.json`), JSON.stringify(result, null, 2));
  console.log(`fails: ${result.fails.length}, errors: ${result.errors.length}`);
})();
