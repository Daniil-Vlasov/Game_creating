/* v0.9.1 C-1a (Р-7): рука рун не «проваливается». Только касания (touchscreen.tap): руны, «Ударить/Защититься», «Пропустить»,
 * «Переплавка», ускорение касанием по столу (через ход). Бой A — без проклятий; бой B — «Пустая корона» (рука −1) + «Долговая расписка»
 * (меняют размер руки); бой C — половина колоды «Зерно», его не играют: Рост идёт последним событием хода, пока рука спрятана.
 * Враг и герой с большим HP (бой не кончается); HP героя восстанавливается каждую фазу (это состояние, не позиции карт).
 * После каждой фазы (когда ввод снова открыт): все руны руки на одной высоте HAND_Y, видимы, без наклона, ряд по X без наложений.
 * Ряд проверяется после окончания твинов карт (≤ 2 с). Сбой — скриншот docs/playtest/v0.9.1/coder/hand-<dev>-fail-*.png;
 * «чисто» — скриншот ровного ряда в начале 10-го хода. HOOK=<file.js> — доп. init-скрипт (отладка).
 * Запуск: npx vite --port 5231 → NODE_PATH=$(npm root -g) node scripts/playtest/v091-hand.cjs [base] [--only=915] [--turns=16]
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5231/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9.1/coder');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEED = 23;
const TURNS = Number((args.find((a) => a.startsWith('--turns=')) || '--turns=16').slice(8)); // на бой; 2 боя
const DEVICES = [
  { id: '800x360', w: 800, h: 360, dpr: 2 },
  { id: '915x412', w: 915, h: 412, dpr: 2.625 },
  { id: '1280x800', w: 1280, h: 800, dpr: 2 },
];
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const HAND_Y = 300;
const errors = [];
const fails = [];
const log = (s) => console.log(s);

async function open(browser, dev) {
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  if (process.env.HOOK) await page.addInitScript(fs.readFileSync(process.env.HOOK, 'utf8'));
  page.on('pageerror', (e) => errors.push(`[${dev.id}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${dev.id}] console.error: ${m.text()}`); });
  await page.goto(`${BASE}?adapt=0`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 30000 });
  await sleep(1200);
  const P = { ctx, page, dev };
  P.tap = async (x, y) => {
    const c = await page.evaluate(([x, y]) => { const v = window.__vp(); return { x: (v.originX + v.zoom * x) / v.dpr, y: (v.originY + v.zoom * y) / v.dpr }; }, [x, y]);
    await page.touchscreen.tap(c.x, c.y);
  };
  return P;
}

async function toBattle(P, cursed, grain = false) {
  await P.page.evaluate(async ([cursed, grain]) => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    r.reset();
    const L = data.ROUTE_LAYERS;
    const n = L.findIndex((l) => l.some((x) => x.type === 'enemy'));
    r.qaStartAt(n);
    r.choose(L[n].findIndex((x) => x.type === 'enemy'));
    if (cursed) r.spells = ['hollowCrown', 'debtNote'].map((id) => data.SPELLS.find((s) => s.id === id)).filter(Boolean);
    // «Зерно» (Рост) в руке каждый ход: половина колоды — руны ранга 1
    if (grain) r.deck.forEach((c, i) => { if (i % 2 === 0) { c.rank = 1; c.power = 1; c.props = ['growth']; } });
    window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
    window.__game.scene.start('Battle');
  }, [cursed, grain]);
  await P.page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s && s.sys.isActive() && s.b && !s.busy; }, null, { timeout: 30000 });
  // бой не кончается: у врага много HP, герой лечится (состояние, не позиции карт)
  await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.enemy.maxHp = 99999; s.b.enemy.hp = 99999; s.b.hero.maxHp = 99999; s.b.hero.hp = 99999; s.refreshUi(); });
}

const state = (P) => P.page.evaluate(() => {
  const s = window.__game.scene.getScene('Battle');
  return {
    busy: s.busy, phase: s.b.phase, turn: s.b.turn, over: s.b.over, energy: s.b.energy, handSize: s.b.handSize,
    hand: s.hand.map((v) => ({ uid: v.card.uid, x: Math.round(v.x * 10) / 10, y: Math.round(v.y * 10) / 10, a: Math.round(v.alpha * 100) / 100, ang: v.angle, sel: s.selected.has(v.card.uid), cost: 0 })),
    cards: s.b.hand.length,
  };
});

/** Ряд руки ровный: невыбранные на HAND_Y, видимы, без наклона, X по возрастанию, ряд совпадает с рукой ядра. */
function checkRow(st) {
  const bad = [];
  const free = st.hand.filter((h) => !h.sel);
  for (const h of free) {
    if (Math.abs(h.y - HAND_Y) > 0.5) bad.push(`uid ${h.uid} y=${h.y}`);
    if (h.a < 0.99) bad.push(`uid ${h.uid} alpha=${h.a}`);
    if (Math.abs(h.ang) > 0.5) bad.push(`uid ${h.uid} angle=${h.ang}`);
  }
  for (let i = 1; i < st.hand.length; i++) if (st.hand[i].x - st.hand[i - 1].x < 20) bad.push(`наложение x ${st.hand[i - 1].x}/${st.hand[i].x}`);
  if (st.hand.length !== st.cards) bad.push(`видов ${st.hand.length} ≠ рун ${st.cards}`);
  return bad;
}

async function waitInput(P) {
  await P.page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return !s.sys.isActive() || s.b.over || (!s.busy && (s.b.phase === 'atk' || s.b.phase === 'def')); }, null, { timeout: 30000 });
}

async function runBattle(P, label, cursed, mode = 'mix', turns = TURNS) {
  await toBattle(P, cursed, mode === 'grain');
  let phases = 0;
  let k = 0;
  for (let turn = 0; turn < turns; turn++) {
    for (const ph of ['atk', 'def']) {
      await waitInput(P);
      // ждём, пока твины карт руки закончатся (раскладка 180 мс, подпрыгивания), не дольше 2 с
      await P.page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.hand.every((v) => s.tweens.getTweensOf(v).length === 0); }, null, { timeout: 2000 }).catch(() => {});
      await sleep(100);
      let st = await state(P);
      if (st.over) { fails.push(`[${P.dev.id}] ${label}: бой закончился на ходу ${st.turn}`); return phases; }
      const bad = checkRow(st);
      phases++;
      if (bad.length) {
        const f = path.join(OUT, `hand-${P.dev.id}-fail-${label}-t${st.turn}-${st.phase}.png`);
        await P.page.screenshot({ path: f });
        fails.push(`[${P.dev.id}] ${label} ход ${st.turn} ${st.phase}: ${bad.join('; ')} → ${path.basename(f)}`);
      }
      // «чисто»: снимок ровного ряда (после проверки) в начале каждого 10-го хода
      if (!bad.length && ph === 'atk' && turn > 0 && turn % 10 === 0) await P.page.screenshot({ path: path.join(OUT, `hand-${P.dev.id}-${label}-turn${st.turn}.png`) });
      // ход героя: иногда пропуск, иначе 1–3 руны по энергии
      await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); s.b.hero.hp = s.b.hero.maxHp; });
      k++;
      // Переплавка (касания: кнопка → 2 руны → подтвердить) — каждый 4-й ход до Атаки, затем снова проверка ряда
      if (ph === 'atk' && turn % 4 === 2 && await P.page.evaluate(() => window.__game.scene.getScene('Battle').b.canReforge)) {
        const rb = await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { x: s.reforgeBtn.x, y: s.reforgeBtn.y }; });
        await P.tap(rb.x, rb.y); await sleep(250);
        for (let j = 0; j < 2; j++) {
          const pos = await P.page.evaluate((j) => { const v = window.__game.scene.getScene('Battle').hand[j]; return v && { x: v.x, y: v.y + 10 }; }, j);
          if (pos) { await P.tap(pos.x, pos.y); await sleep(230); }
        }
        const cb = await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { x: s.confirmBtn.x, y: s.confirmBtn.y }; });
        await P.tap(cb.x, cb.y);
        await waitInput(P);
        await P.page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s.hand.every((v) => s.tweens.getTweensOf(v).length === 0); }, null, { timeout: 2000 }).catch(() => {});
        await sleep(100);
        const st2 = await state(P);
        const bad2 = checkRow(st2);
        phases++;
        if (bad2.length) {
          const f = path.join(OUT, `hand-${P.dev.id}-fail-${label}-t${st2.turn}-reforge.png`);
          await P.page.screenshot({ path: f });
          fails.push(`[${P.dev.id}] ${label} ход ${st2.turn} после Переплавки: ${bad2.join('; ')} → ${path.basename(f)}`);
        }
      }
      // mix: иногда пропуск. grain: «Зерно» не играем — оно растёт в руке, а Рост идёт последним событием
      // хода (после розыгрыша Защиты рука спрятана внизу) — сценарий «одна руна ниже ряда»
      const skip = mode === 'mix' && k % 7 === 3;
      if (!skip) {
        const want = 1 + (k % 3);
        const picks = await P.page.evaluate(([want, grain]) => {
          const s = window.__game.scene.getScene('Battle');
          const sel = [];
          for (const v of s.hand) {
            if (sel.length >= want) break;
            if (grain && v.card.props.includes('growth')) continue;
            if (s.b.canAdd(sel.map((x) => x.card), v.card) === 'ok') sel.push(v);
          }
          return sel.map((v) => ({ uid: v.card.uid }));
        }, [want, mode === 'grain']);
        for (const p of picks) {
          // координаты карты берём в момент касания (ряд сдвигается после выбора)
          const pos = await P.page.evaluate((uid) => { const v = window.__game.scene.getScene('Battle').hand.find((x) => x.card.uid === uid); return v && { x: v.x, y: v.y + 10 }; }, p.uid);
          if (pos) { await P.tap(pos.x, pos.y); await sleep(230); }
        }
      }
      st = await state(P);
      const btn = await P.page.evaluate((skip) => {
        const s = window.__game.scene.getScene('Battle');
        const b = skip || s.selected.size === 0 ? s.skipBtn : s.confirmBtn;
        s.armedSelf = true; // без второго касания «потеряешь HP»
        return { x: b.x, y: b.y };
      }, skip);
      await P.tap(btn.x, btn.y);
      // ускорение касанием по столу — через ход
      if (turn % 2 === 1) { await sleep(300); await P.tap(320, 236); await sleep(120); await P.tap(320, 236); }
    }
  }
  return phases;
}

(async () => {
  const browser = await chromium.launch();
  for (const dev of DEVICES) {
    if (only && !dev.id.startsWith(only)) continue;
    const P = await open(browser, dev);
    const before = fails.length;
    const a = await runBattle(P, 'plain', false);
    const b = await runBattle(P, 'hollowCrown', true);
    const c = await runBattle(P, 'grain', false, 'grain', 8);
    if (process.env.HOOK) log(JSON.stringify(await P.page.evaluate(() => window.__growLog)));
    log(`[${dev.id}] фаз проверено: ${a + b + c} (${(a + b + c) / 2} ходов), сбоев: ${fails.length - before}`);
    await P.ctx.close();
  }
  await browser.close();
  log(`\nСбои: ${fails.length}`);
  fails.forEach((f) => log('  ' + f));
  log(`Ошибки консоли: ${errors.length}`);
  errors.forEach((e) => log('  ' + e));
  process.exit(fails.length || errors.length ? 1 : 0);
})();
