/* v0.9.1 C-1c: пул 20 соперников за забег (Р-6) и трофей «выбил сам — пак твой» (П91-1).
 * 1) Столы всех таверн одного забега — без повторов лиц; второй забег (reset) — другой состав. Скриншоты столов.
 * 2) Итог визита: «а» — герой выбил соперника (строка трофея есть), «в» — сценарий владельца: соперника выбил другой,
 *    герой вылетел в той же раздаче (трофея нет). Раздача идёт через core (createHand → act → endHand), сцена только показывает.
 * Запуск: npm run dev -- --port 5199 &  NODE_PATH=$(npm root -g) node scripts/playtest/v091-poker.cjs [base] */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.argv[2] || 'http://localhost:5199/';
const OUT = path.resolve(__dirname, '../../docs/playtest/v0.9.1/coder');
fs.mkdirSync(OUT, { recursive: true });
const PROFILES = [
  { id: 'phone-800x360', width: 800, height: 360, dpr: 2 },
  { id: 'phone-915x412', width: 915, height: 412, dpr: 2.625 },
  { id: 'tablet-1280x800', width: 1280, height: 800, dpr: 2 },
];

(async () => {
  const b = await chromium.launch();
  const log = [];
  const errs = [];
  for (const P of PROFILES) {
    const ctx = await b.newContext({ viewport: { width: P.width, height: P.height }, deviceScaleFactor: P.dpr, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errs.push(`${P.id}: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && errs.push(`${P.id}: ${m.text()}`));
    await page.addInitScript(fs.readFileSync(path.join(__dirname, 'qa-page.js'), 'utf8'));
    await page.goto(BASE);
    await page.waitForFunction(() => window.__qa && window.__qa.ready());
    await page.waitForTimeout(800);
    const shot = (n) => page.screenshot({ path: path.join(OUT, `poker-${P.id}-${n}.png`) });
    const openTable = async (table) => {
      await page.evaluate(() => { window.__run.gold = 40; window.__game.scene.getScenes(true).forEach((s) => s.scene.stop()); });
      await page.waitForTimeout(300);
      await page.evaluate((t) => window.__game.scene.start('Poker', { table: t, eventId: 'tavern', optionIndex: 1 }), table);
      await page.waitForFunction((t) => { const s = window.__game.scene.getScene('Poker'); return s.sys.isActive() && s.tableId === t && s.seats.length > 0; }, table);
      await page.waitForTimeout(900);
      return page.evaluate(() => window.__game.scene.getScene('Poker').opps.slice());
    };

    // 1) Р-6: два забега, все столы (скриншоты — только на 915×412, чтобы не плодить кадры; проверка составов — везде).
    const runs = [];
    for (let run = 1; run <= 2; run++) {
      if (run > 1) await page.evaluate(() => window.__run.reset());
      const deal = await page.evaluate(() => JSON.parse(JSON.stringify(window.__run.tableOpponents)));
      const seen = {};
      for (const table of Object.keys(deal)) {
        seen[table] = await openTable(table);
        if (P.id === 'phone-915x412') await shot(`run${run}-${table}`);
      }
      const all = Object.values(seen).flat();
      runs.push(all.join(','));
      log.push(`${P.id} забег ${run}: ${JSON.stringify(seen)} — повторов: ${all.length - new Set(all).size}; совпадает с раскладкой: ${JSON.stringify(seen) === JSON.stringify(deal)}`);
    }
    log.push(`${P.id} составы двух забегов различаются: ${runs[0] !== runs[1]}`);

    // 2) П91-1: итог визита на столе «wagoner» (2 соперника).
    for (const sc of ['a', 'v']) {
      await openTable('wagoner');
      const r = await page.evaluate(async (sc) => {
        const H = await import('/src/core/holdem.ts');
        const s = window.__game.scene.getScene('Poker');
        if (!s.sys.isActive() || !s.tableId) return { err: `сцена не готова: ${s.sys.isActive()} ${s.tableId} ${window.__qa.scenes()}` };
        s.time.removeAllEvents(); s.tweens.killAll();
        s.row.forEach((x) => x.destroy && x.destroy()); s.row = [];
        const cfg = sc === 'a'
          ? { stacks: [100, 80, 30], holes: ['AfAa', 'QfQa', 'KfKa'], button: 1, plan: { 0: 'allin', 2: 'allin' } }
          : { stacks: [60, 200, 40], holes: ['QfQa', 'AfAa', 'KfKa'], button: 0, plan: { 0: 'allin', 1: 'allin', 2: 'allin' } };
        const v = H.createVisit('wagoner', cfg.stacks[0], H.mulberry32(5), s.opps);
        v.stacks = cfg.stacks.slice();
        s.v = v; s.buyInGold = 10;
        const h = H.createHand({ stacks: v.stacks.slice(), button: cfg.button, sb: v.table.sb, bb: v.table.bb,
          holes: cfg.holes.map((x) => H.parseCards(x)), board: H.parseCards('2f7a9e4w3a') });
        v.hand = h;
        for (let g = 0; h.street !== 'done' && g < 50; g++) {
          const seat = h.toAct; const k = cfg.plan[seat] || 'fold';
          let err = H.act(h, seat, { kind: k });
          if (err && k === 'fold') err = H.act(h, seat, { kind: 'check' });
          if (err && k === 'allin') err = H.act(h, seat, { kind: 'call' });
          if (err) return { err };
        }
        const ended = H.endHand(v) || 'closed';
        s.dStack = v.stacks.slice();
        const info = { active: s.sys.isActive(), seat1: !!(s.seats[1] && s.seats[1].stack.scene) };
        try { s.drawAll(); } catch (e) { info.drawErr = String(e); }
        s.visitOver(ended);
        return { info, ended, stacks: v.stacks, trophies: v.trophies.slice(), packs: s.trophyPacks(v).map((t) => t.pack.id), panel: s.layer ? s.layer.list.filter((o) => o.type === 'Text').map((o) => o.text).join(' | ') : '' };
      }, sc);
      await page.waitForTimeout(600);
      await shot(`summary-${sc === 'a' ? 'a-trophy' : 'v-owner-no-trophy'}`);
      log.push(`${P.id} сценарий ${sc === 'a' ? 'а' : 'в'}: ${JSON.stringify(r)}`);
    }
    await ctx.close();
  }
  await b.close();
  log.push(`ошибки консоли: ${errs.length ? errs.join(' ; ') : 'нет'}`);
  fs.writeFileSync(path.join(OUT, 'poker-v091.log'), log.join('\n') + '\n');
  console.log(log.join('\n'));
})().catch((e) => { console.error(e); process.exit(1); });
