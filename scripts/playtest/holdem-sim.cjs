/* v0.7: проверка ядра холдема в странице (dev-сервер): сумма фишек, сайд-поты, выбывание, сдвиг баттона, порядок ходов.
 * Все места (включая героя) играет ИИ. Запуск: NODE_PATH=$(npm root -g) node scripts/playtest/holdem-sim.cjs [base] */
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://localhost:5199/';
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.__game);
  const r = await page.evaluate(async () => {
    const H = await import('/src/core/holdem.ts');
    const out = { visits: 0, hands: 0, sidePotHands: 0, sideExample: null, busts: 0, heroBust: 0, ends: {}, btnBad: [], orderBad: [], potBad: [], btnSeq: null };
    const styles = ['rock', 'lag', 'catcher'];
    for (let vi = 0; vi < 400; vi++) {
      const rnd = H.mulberry32(1000 + vi);
      const tid = vi % 3 === 0 ? 'wagoner' : 'seer';
      const t = H.HOLDEM.tables[tid];
      const v = H.createVisit(tid, t.maxBuyIn * t.chipsPerGold, rnd);
      const heroStyle = styles[vi % 3];
      const seq = [];
      let prevBtn = -1, prevActive = null;
      while (!v.ended) {
        const active = v.stacks.map((s, i) => (s > 0 ? i : -1)).filter((i) => i >= 0);
        const h = H.startHand(v, rnd);
        seq.push({ btn: h.button, sb: h.sbSeat, bb: h.bbSeat, active });
        // баттон: при неизменном составе (≥3) сдвигается на следующего активного по часовой
        if (prevBtn >= 0 && active.length >= 3 && prevActive && prevActive.length === active.length) {
          const nxt = active.find((s) => s > prevBtn) ?? active[0];
          if (h.button !== nxt) out.btnBad.push({ vi, prevBtn, btn: h.button, active });
        }
        prevBtn = h.button; prevActive = active;
        // первый ход префлоп: слева от BB (3+ игроков), хедз-ап — баттон/SB
        const firstPre = h.toAct;
        if (active.length >= 3) {
          const exp = active.find((s) => s > h.bbSeat) ?? active[0];
          const live = h.players.filter((p) => p.inHand && !p.allIn).map((p) => p.seat);
          if (live.includes(exp) && firstPre !== exp) out.orderBad.push({ vi, street: 'preflop', bb: h.bbSeat, first: firstPre, exp });
        }
        let street = h.street, guard = 0;
        const total0 = v.stacks.reduce((a, c) => a + c, 0);
        while (h.street !== 'done' && guard++ < 500) {
          if (h.street !== street) {
            street = h.street;
            const can = h.players.filter((p) => p.inHand && !p.folded && !p.allIn).map((p) => p.seat);
            if (can.length >= 2 && h.toAct >= 0) {
              const exp = can.find((s) => s > h.button) ?? can[0];
              if (h.toAct !== exp) out.orderBad.push({ vi, street, btn: h.button, first: h.toAct, exp });
            }
          }
          const s = h.toAct;
          const st = s === 0 ? heroStyle : v.styles[s];
          const d = H.aiDecide(h, s, st, rnd);
          const err = H.act(h, s, d.action);
          if (err) { const L = H.legal(h, s); H.act(h, s, L.check ? { kind: 'check' } : { kind: 'fold' }); }
        }
        const potSum = h.pots.reduce((a, p) => a + p.amount, 0);
        const contributed = h.players.reduce((a, p) => a + p.total, 0);
        if (potSum !== contributed) out.potBad.push({ vi, potSum, contributed });
        if (h.pots.filter((p) => !p.refund).length > 1) {
          out.sidePotHands++;
          if (!out.sideExample) out.sideExample = { table: tid, pots: h.pots.map((p) => ({ a: p.amount, el: p.eligible, w: p.winners, refund: p.refund })), totals: h.players.map((p) => p.total) };
        }
        const before = v.stacks.filter((x) => x > 0).length;
        H.endHand(v); // бросает, если сумма фишек изменилась
        if (v.stacks.reduce((a, c) => a + c, 0) !== total0) out.potBad.push({ vi, sum: 'changed' });
        out.busts += before - v.stacks.filter((x) => x > 0).length;
        out.hands++;
      }
      if (vi === 1) out.btnSeq = seq.slice(0, 4);
      out.ends[v.ended] = (out.ends[v.ended] || 0) + 1;
      if (v.ended === 'busted') out.heroBust++;
      out.visits++;
    }
    out.btnBad = out.btnBad.slice(0, 3); out.orderBad = out.orderBad.slice(0, 5); out.potBad = out.potBad.slice(0, 3);
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  console.log('errors:', errs.length, errs.join(' | '));
  await b.close();
})();
