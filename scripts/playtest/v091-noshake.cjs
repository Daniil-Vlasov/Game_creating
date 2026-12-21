/* v0.9.1 C-2 (П91-4, решение владельца В1 «Экран стоит»): за весь бой камера не трясётся и не вспыхивает.
 *
 * Полный бой на 915×412 и 1280×800 (только сцена Battle, руки заданы вручную): реакции всех 5 видов
 * (lone, pure, duo, triad, circle) в Атаке и Защите, взрывы меток, удар героя, удар врага, защита, телеграф тяжёлого
 * удара, смена фазы врага (баннер) и добивание. Каждый кадр пишется лог камеры: scrollX/scrollY, shakeEffect.isRunning,
 * смещение тряски (_offsetX/_offsetY), flashEffect.isRunning; вызовы Shake.start / Flash.start считаются на прототипе.
 * Критерий: 0 запусков тряски, 0 вспышек экрана, смещение 0 за весь бой.
 *
 * Дополнительно: пределы директора (Д5) по позам — отшатывание врага ≤ 12 px, выпад врага ≤ 24 px, отшатывание героя ≤ 10 px;
 * блок намерения в момент удара не двигается (intent 4.4); вспышки фигуры не чаще 3 раз/с.
 * Второй проход того же боя снимает листы кадров (10 кадров за 0,7 с игрового времени, ручной шаг игрового цикла):
 * удар героя (circle), удар врага (первый и второй), взрыв меток →
 * docs/playtest/v0.9.1/coder/noshake/<dev>-{strike,hit,hit-first,boom}-sheet.png (+ отдельные кадры) и лог <dev>-camera.log.
 *
 * Запуск: npx vite --port 5262 → NODE_PATH=$(npm root -g) node scripts/playtest/v091-noshake.cjs [base] [--out=DIR] [--only=915]
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
const BASE = args.find((a) => a.startsWith('http')) || 'http://localhost:5262/';
const OUT = path.resolve((args.find((a) => a.startsWith('--out=')) || '').slice(6) || path.join(__dirname, '../../docs/playtest/v0.9.1/coder/noshake'));
fs.mkdirSync(OUT, { recursive: true });
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SEED = 7;
const DEVICES = [
  { id: '915x412', w: 915, h: 412, dpr: 2.625 },
  { id: '1280x800', w: 1280, h: 800, dpr: 2 },
];
const LIMITS = { enemyRecoil: 12, enemyLunge: 24, heroRecoil: 10, flashGapMs: 330 };
const errors = [];
const fails = [];
const log = (s) => console.log(s);

/** Руки по фазам: [фаза, руны (стихия, ранг)]. Реакции: lone, pure, duo, triad, circle + взрывы меток. */
const PLAN = [
  ['atk', [['fire', 5]]],                                         // lone, метка Огня
  ['def', [['earth', 5], ['earth', 3]]],                          // pure, Земля взрывает Огонь (magma)
  ['atk', [['fire', 5], ['water', 3]]],                           // duo
  ['def', [['earth', 5], ['water', 3], ['fire', 2]]],             // triad
  ['atk', [['fire', 5], ['earth', 3], ['water', 2], ['air', 5]]], // circle
  ['def', [['water', 5], ['earth', 3], ['fire', 2], ['air', 3]]], // circle (Защита)
  ['atk', [['air', 5], ['air', 3]]],                              // pure
  ['def', [['earth', 2]]],                                        // lone: маленький щит — удар врага проходит
  ['kill', [['fire', 5], ['water', 3], ['earth', 2]]],            // добивание
];

async function open(browser, dev) {
  const ctx = await browser.newContext({ viewport: { width: dev.w, height: dev.h }, deviceScaleFactor: dev.dpr, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript(`(() => { let a = ${SEED} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`);
  page.on('pageerror', (e) => errors.push(`[${dev.id}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${dev.id}] console.error: ${m.text()}`); });
  await page.goto(`${BASE}?adapt=0`);
  await page.waitForFunction(() => window.__game && window.__game.scene.getScenes(true).some((s) => s.sys.settings.key === 'Title'), null, { timeout: 30000 });
  await sleep(1000);
  return { ctx, page, dev };
}

async function toBattle(P) {
  await P.page.evaluate(async () => {
    const data = await import('/src/core/data.ts');
    const r = window.__run;
    r.reset();
    const L = data.ROUTE_LAYERS;
    const n = L.findIndex((l) => l.some((x) => x.type === 'enemy'));
    r.qaStartAt(n);
    const i = L[n].findIndex((x) => x.type === 'enemy' || x.type === 'boss');
    r.choose(i >= 0 ? i : 0);
    window.__game.scene.getScenes(true).forEach((s) => window.__game.scene.stop(s.sys.settings.key));
    window.__game.scene.start('Battle');
  });
  await P.page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return s && s.sys.isActive() && s.b && !s.busy; }, null, { timeout: 30000 });
  await sleep(500);
}

/** Счётчики на прототипах эффектов камеры + покадровый лог камеры, поз и блока намерения. */
async function instrument(P) {
  await P.page.evaluate(() => {
    const s = window.__game.scene.getScene('Battle');
    const cam = s.cameras.main;
    const M = (window.__ns = { shakeStarts: 0, flashStarts: 0, frames: [], events: [], flashes: [] });
    const wrap = (proto, key) => {
      const orig = proto.start;
      if (orig.__ns) return;
      proto.start = function (...a) { M[key]++; M.events.push({ k: key, t: Date.now(), args: a.slice(0, 2) }); return orig.apply(this, a); };
      proto.start.__ns = true;
    };
    wrap(Object.getPrototypeOf(cam.shakeEffect), 'shakeStarts');
    wrap(Object.getPrototypeOf(cam.flashEffect), 'flashStarts');
    const mark = (k) => { M.events.push({ k, t: Date.now() }); if (window.__capWant) window.__capWant(k); };
    // отметки событий для листов кадров и окон проверки поз
    for (const name of ['heroStrike', 'playHit']) {
      const orig = s[name].bind(s);
      s[name] = async (...a) => { mark(name); const r = await orig(...a); mark(name + 'End'); return r; };
    }
    const consume = s.marksRow.consume.bind(s.marksRow);
    s.marksRow.consume = (...a) => { mark('explosion'); return consume(...a); };
    const ff = s.figureFlash.bind(s);
    s.figureFlash = (who, ...a) => { const before = s.lastFlash[who]; ff(who, ...a); if (s.lastFlash[who] !== before) M.flashes.push({ who, t: Date.now() }); };
    const onFrame = () => {
      if (!s.sys.isActive()) return;
      const sh = cam.shakeEffect, fl = cam.flashEffect;
      const ib = s.intentBox;
      M.frames.push({
        t: Date.now(), sx: cam.scrollX, sy: cam.scrollY, shake: sh.isRunning, ox: sh._offsetX || 0, oy: sh._offsetY || 0, flash: fl.isRunning,
        ex: s.enemyPose.x, ey: s.enemyPose.y, hx: s.heroPose.x, hy: s.heroPose.y,
        ib: ib ? [ib.x, ib.y, ib.angle, ib.scale] : null, busy: s.busy,
      });
    };
    s.events.on('postupdate', onFrame);
    s.events.once('shutdown', () => s.events.off('postupdate', onFrame));
  });
}

/** Начать фазу: рука из PLAN, выбор всех рун, подтверждение (без ожидания). */
function startPhase(P, kind, runes, idx) {
  return P.page.evaluate(([kind, runes, idx]) => {
    const s = window.__game.scene.getScene('Battle');
    const b = s.b;
    const PROPS = ['growth', 'sprout', 'wanderer', 'smolder', 'stone', 'vow', 'rally', 'crown', 'echo', 'source'];
    b.hero.hp = b.hero.maxHp;
    if (kind === 'kill') b.enemy.hp = 1;
    if (kind !== 'def' && idx !== 2) { b.enemy.shield = 0; s.updateEnemyUi(); } // удар доходит до врага (3-я фаза — как выпало, со щитом врага)
    b.energy = 99;
    b.hand = runes.map(([el, r], i) => ({ uid: 90000 + idx * 10 + i, element: el, power: r, rank: r, props: [PROPS[r - 1]] }));
    s.syncHand();
    s.layoutHand();
    s.selected.clear();
    s.hand.forEach((v) => s.selected.add(v.card.uid));
    s.armedSelf = true;
    const p = b.preview(s.hand.map((v) => v.card.uid));
    void s.onConfirm();
    return { phase: b.phase, reaction: p && p.score ? `${p.score.reaction.id} ур.${p.score.level}` : '?', total: p && p.score ? p.score.total : 0, booms: p && p.score ? p.score.steps.filter((x) => x.kind === 'explosion').length : 0 };
  }, [kind, runes, idx]);
}

/** Одна фаза целиком: старт и ожидание конца розыгрыша. */
async function playPhase(P, kind, runes, idx) {
  const info = await startPhase(P, kind, runes, idx);
  await P.page.waitForFunction(() => { const s = window.__game.scene.getScene('Battle'); return !s || !s.sys.isActive() || !s.busy || s.b.over; }, null, { timeout: 30000 })
    .catch(() => fails.push(`[${P.dev.id}] фаза ${idx + 1} не закончилась`));
  await sleep(250);
  return info;
}

/** Телеграф тяжёлого удара (раньше — тряска камеры) и баннер смены фазы врага (раньше — вспышка экрана). */
async function extras(P) {
  await P.page.evaluate(async () => {
    const s = window.__game.scene.getScene('Battle');
    const e = s.b.enemy;
    const keep = e.intent;
    e.intent = { ...keep, type: 'heavy', value: keep.value || 10 };
    s.updateIntent(true);
    await new Promise((r) => setTimeout(r, 500));
    e.intent = keep;
    s.updateIntent(false);
    s.busy = true;
    await s.phaseBanner({ title: 'QA', events: [] });
    s.busy = false;
  });
}

/**
 * Захват серии кадров на ручном шаге игрового цикла: в момент события цикл усыплён (game.loop.sleep), дальше
 * game.loop.step() по ~16 мс (Date.now() подменён виртуальными часами — по ним идут твины) — 10 кадров через ~78 мс
 * игрового времени (0…700 мс). Кадры не зависят от скорости
 * headless-рендера: это ровно то, что игра рисует в эти моменты.
 */
async function captureSeries(browser, P, name, n = 10, ms = 700) {
  const SUB = 5;
  const shots = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      await P.page.evaluate(([dt, sub]) => {
        const L = window.__game.loop;
        window.__allowStep = true;
        for (let k = 0; k < sub; k++) { window.__vnow += dt; L.step(L.lastTime + dt); }
        window.__allowStep = false;
      }, [ms / (n - 1) / SUB, SUB]);
      await sleep(30);
    }
    const buf = await P.page.screenshot({ scale: 'css' });
    const file = `${P.dev.id}-${name}-${String(i + 1).padStart(2, '0')}.png`;
    fs.writeFileSync(path.join(OUT, file), buf);
    shots.push({ t: Math.round((ms * i) / (n - 1)), data: buf.toString('base64') });
  }
  const page = await browser.newPage();
  const png = await page.evaluate(async ([imgs, title]) => {
    const load = (src) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = src; });
    const els = await Promise.all(imgs.map((x) => load('data:image/png;base64,' + x.data)));
    const cw = 460, ch = Math.round((els[0].height / els[0].width) * cw), cols = 5, rows = Math.ceil(els.length / cols);
    const c = document.createElement('canvas');
    c.width = cols * cw; c.height = rows * (ch + 18) + 24;
    const g = c.getContext('2d');
    g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#fff'; g.font = '16px sans-serif'; g.fillText(title, 8, 17);
    els.forEach((im, i) => {
      const x = (i % cols) * cw, y = 24 + Math.floor(i / cols) * (ch + 18);
      g.drawImage(im, x, y + 18, cw, ch);
      g.fillStyle = '#ffe070'; g.fillText(`+${imgs[i].t} мс`, x + 6, y + 14);
    });
    return c.toDataURL('image/png').split(',')[1];
  }, [shots, `${P.dev.id} · ${name} · ${shots.length} кадров за ${ms} мс игрового времени`]);
  await page.close();
  fs.writeFileSync(path.join(OUT, `${P.dev.id}-${name}-sheet.png`), Buffer.from(png, 'base64'));
  await P.page.evaluate(() => {
    const L = window.__game.loop;
    if (L.__cb) { L.callback = L.__cb; L.__cb = null; }
    L.smoothStep = true;
    window.__capPending = null; Date.now = window.__realNow; L.wake();
  });
}

/** Проход съёмки: тот же бой; на выбранных событиях — серия кадров. */
async function captureDevice(browser, dev) {
  const P = await open(browser, dev);
  await toBattle(P);
  await P.page.evaluate(() => { const b = window.__game.scene.getScene('Battle').b; b.enemy.maxHp = 99999; b.enemy.hp = 99999; window.__game.scene.getScene('Battle').updateEnemyUi(); });
  await instrument(P);
  // что снимать: событие → номер вхождения → имя листа
  await P.page.evaluate(() => {
    const want = { explosion: { 1: 'boom' }, heroStrike: { 1: 'strike-first', 3: 'strike' }, playHit: { 1: 'hit-first', 2: 'hit' } };
    const cnt = {};
    window.__capWant = (k) => {
      cnt[k] = (cnt[k] || 0) + 1;
      const name = want[k] && want[k][cnt[k]];
      if (!name) return;
      const L = window.__game.loop;
      L.sleep();
      // уже запрошенный кадр RAF после sleep() ещё придёт — до конца съёмки цикл крутится только ручными шагами
      if (!L.__cb) { L.__cb = L.callback; L.callback = (t, d) => { if (window.__allowStep) L.__cb(t, d); }; }
      L.smoothStep = false; // шаг = ровно dt (иначе сглаживание тянет длинные кадры headless-рендера)
      // твины Phaser 3.60+ считают время по Date.now(): на время съёмки — виртуальные часы, идут вместе с шагами цикла
      window.__realNow = window.__realNow || Date.now;
      window.__vnow = window.__realNow();
      Date.now = () => window.__vnow;
      window.__capPending = name;
    };
  });
  const taken = [];
  for (let i = 0; i < PLAN.length; i++) {
    const [kind, runes] = PLAN[i];
    const over = await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return !s.sys.isActive() || s.b.over; });
    if (over) break;
    await startPhase(P, kind, runes, i);
    const t0 = Date.now();
    for (;;) {
      const st = await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return { cap: window.__capPending, done: !s.sys.isActive() || !s.busy || s.b.over }; });
      if (st.cap) { await captureSeries(browser, P, st.cap); taken.push(st.cap); continue; }
      if (st.done) break;
      if (Date.now() - t0 > 60000) { fails.push(`[${dev.id}] съёмка: фаза ${i + 1} не закончилась`); break; }
      await sleep(40);
    }
    await sleep(250);
  }
  log(`[${dev.id}] листы кадров: ${taken.join(', ') || '-'}`);
  for (const nm of ['boom', 'strike', 'hit-first', 'hit']) if (!taken.includes(nm)) fails.push(`[${dev.id}] лист «${nm}» не снят`);
  await P.ctx.close();
}

async function runDevice(browser, dev) {
  const P = await open(browser, dev);
  await toBattle(P);
  await P.page.evaluate(() => { const b = window.__game.scene.getScene('Battle').b; b.enemy.maxHp = 99999; b.enemy.hp = 99999; window.__game.scene.getScene('Battle').updateEnemyUi(); });
  await instrument(P);
  const phases = [];
  await extras(P);
  for (let i = 0; i < PLAN.length; i++) {
    const [kind, runes] = PLAN[i];
    const over = await P.page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); return !s.sys.isActive() || s.b.over; });
    if (over) break;
    const info = await playPhase(P, kind, runes, i);
    phases.push(`${i + 1}. ${kind}: ${info.reaction}, итог ${info.total}, взрывов ${info.booms}`);
  }
  await sleep(800);
  const M = await P.page.evaluate(() => {
    const m = window.__ns;
    const s = window.__game.scene.getScene('Battle');
    return { ...m, won: s.b.won, outcome: s.outcome };
  });

  // --- камера ---
  const shakeFrames = M.frames.filter((f) => f.shake).length;
  const flashFrames = M.frames.filter((f) => f.flash).length;
  const maxOff = Math.max(0, ...M.frames.map((f) => Math.max(Math.abs(f.ox), Math.abs(f.oy))));
  const maxScroll = Math.max(0, ...M.frames.map((f) => Math.max(Math.abs(f.sx), Math.abs(f.sy))));
  const lines = [
    `# v091-noshake ${dev.id} ${new Date().toISOString()}`,
    `кадров: ${M.frames.length}, Shake.start: ${M.shakeStarts}, Flash.start: ${M.flashStarts}, кадров с тряской: ${shakeFrames}, кадров со вспышкой: ${flashFrames}, макс. смещение тряски: ${maxOff}, макс. |scroll|: ${maxScroll}`,
    `победа: ${M.won} (${M.outcome})`,
    ...phases,
  ];
  if (M.shakeStarts || M.flashStarts || shakeFrames || flashFrames || maxOff || maxScroll) fails.push(`[${dev.id}] камера: тряска/вспышка/смещение не 0`);
  if (!M.won) fails.push(`[${dev.id}] бой не дошёл до добивания`);

  // --- позы (Д5) и блок намерения (4.4) ---
  const ev = M.events;
  const windows = (k) => { const out = []; ev.forEach((e, i) => { if (e.k === k) { const end = ev.slice(i + 1).find((x) => x.k === k + 'End'); out.push([e.t, end ? end.t : e.t + 900]); } }); return out; };
  const restE = M.frames[0] ? { x: M.frames[0].ex, y: M.frames[0].ey } : { x: 540, y: 0 };
  const restH = M.frames[0] ? { x: M.frames[0].hx, y: M.frames[0].hy } : { x: 104, y: 0 };
  const inWin = (ws) => M.frames.filter((f) => ws.some(([a, b]) => f.t >= a && f.t <= b));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const strikeF = inWin(windows('heroStrike'));
  const hitF = inWin(windows('playHit'));
  const recoil = Math.max(0, ...strikeF.map((f) => dist({ x: f.ex, y: f.ey }, restE)));
  const lunge = Math.max(0, ...hitF.map((f) => dist({ x: f.ex, y: f.ey }, restE)));
  const heroRec = Math.max(0, ...hitF.map((f) => dist({ x: f.hx, y: f.hy }, restH)));
  const boomF = inWin(ev.filter((e) => e.k === 'explosion').map((e) => [e.t, e.t + 700]));
  const boomRec = Math.max(0, ...boomF.map((f) => dist({ x: f.ex, y: f.ey }, restE)));
  // блок намерения: внутри каждого окна удара (герой/враг) положение, угол и масштаб постоянны
  let ibMoves = 0;
  for (const w of [...windows('heroStrike'), ...windows('playHit')]) {
    const fr = inWin([w]).filter((f) => f.ib);
    if (fr.length) ibMoves += fr.filter((f) => f.ib.some((v, i) => Math.abs(v - fr[0].ib[i]) > 0.01)).length;
  }
  const gaps = { hero: [], enemy: [] };
  const last = {};
  for (const f of M.flashes) { if (last[f.who] != null) gaps[f.who].push(f.t - last[f.who]); last[f.who] = f.t; }
  const minGap = Math.min(...gaps.hero, ...gaps.enemy, Infinity);
  lines.push(
    `удар героя: ${windows('heroStrike').length}, удар врага: ${windows('playHit').length}, взрывов: ${ev.filter((e) => e.k === 'explosion').length}, вспышек фигур: ${M.flashes.length}`,
    `отшатывание врага от удара: ${recoil.toFixed(1)} px (≤ ${LIMITS.enemyRecoil}); от взрыва: ${boomRec.toFixed(1)} px; выпад врага: ${lunge.toFixed(1)} px (≤ ${LIMITS.enemyLunge}); отшатывание героя: ${heroRec.toFixed(1)} px (≤ ${LIMITS.heroRecoil})`,
    `блок намерения сдвигался во время удара: ${ibMoves} кадров (ожидается 0); мин. интервал вспышек одной фигуры: ${minGap === Infinity ? '-' : minGap + ' мс'} (≥ ${LIMITS.flashGapMs})`,
  );
  if (recoil > LIMITS.enemyRecoil + 0.5) fails.push(`[${dev.id}] отшатывание врага ${recoil.toFixed(1)} > ${LIMITS.enemyRecoil}`);
  if (boomRec > LIMITS.enemyRecoil + 0.5) fails.push(`[${dev.id}] отшатывание врага от взрыва ${boomRec.toFixed(1)} > ${LIMITS.enemyRecoil}`);
  if (lunge > LIMITS.enemyLunge + 0.5) fails.push(`[${dev.id}] выпад врага ${lunge.toFixed(1)} > ${LIMITS.enemyLunge}`);
  if (heroRec > LIMITS.heroRecoil + 0.5) fails.push(`[${dev.id}] отшатывание героя ${heroRec.toFixed(1)} > ${LIMITS.heroRecoil}`);
  if (ibMoves) fails.push(`[${dev.id}] блок намерения двигался во время удара`);
  if (minGap < LIMITS.flashGapMs) fails.push(`[${dev.id}] вспышки фигуры чаще 3 раз/с (${minGap} мс)`);
  if (!windows('heroStrike').length || !windows('playHit').length || !ev.some((e) => e.k === 'explosion')) fails.push(`[${dev.id}] не все события боя прошли`);

  lines.push('', '# t, scrollX, scrollY, shake, offX, offY, flash, enemyPose, heroPose');
  for (const f of M.frames) lines.push(`${f.t} ${f.sx} ${f.sy} ${f.shake ? 1 : 0} ${f.ox} ${f.oy} ${f.flash ? 1 : 0} ${f.ex.toFixed(1)},${f.ey.toFixed(1)} ${f.hx.toFixed(1)},${f.hy.toFixed(1)}`);
  fs.writeFileSync(path.join(OUT, `${dev.id}-camera.log`), lines.join('\n') + '\n');
  lines.slice(0, 6 + phases.length).forEach((l) => log(l));
  await P.ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const dev of DEVICES) {
      if (only && !dev.id.startsWith(only)) continue;
      await runDevice(browser, dev);
      if (!args.includes('--no-frames')) await captureDevice(browser, dev);
    }
  } finally {
    await browser.close();
  }
  if (errors.length) { log('\nОшибки консоли:'); errors.forEach((e) => log('  ' + e)); }
  if (fails.length) { log('\nСБОИ:'); fails.forEach((f) => log('  ' + f)); }
  log(`\nИтог: ${fails.length || errors.length ? 'FAIL' : 'OK'}`);
  process.exit(fails.length || errors.length ? 1 : 0);
})();
