/* Проверка 0.13.13: находка при полных слотах, запасной слот, места артефактов, раскладка рун, полоса фазы Лича, вылеты.
 * NODE_PATH=$(npm root -g) node scripts/playtest/v01313.cjs [--only=915x412] [--dpr=1] [--part=slots|battle|guard] */
const { chromium } = require('playwright'); const fs = require('fs');
const opt = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [w, h] = opt('only', '915x412').split('x').map(Number), part = opt('part', ''), OUT = 'docs/playtest/v0.13/raw'; fs.mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch(); const page = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)), hasTouch: true, isMobile: true })).newPage();
  let bad = 0; page.on('pageerror', (e) => { bad++; console.log('pageerror', e.stack); });
  const ok = (c, t) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', t); };
  await page.goto('http://localhost:5231/?adapt=0'); await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); await sleep(600);
  const S = (k, f) => page.evaluate(([k, f]) => new Function('s', 'g', `return (${f})`)(window.__game.scene.getScene(k), window.__run), [k, f]);
  const run = (f) => page.evaluate(async (f) => { const D = await import('/src/core/data.ts'); return new Function('g', 'D', `const sp=(...a)=>a.map(i=>D.SPELLS.find(x=>x.id===i)); ${f}`)(window.__run, D); }, f);
  const go = async (k, f) => { await run(`g.reset(); g.runSeed=11; g.surprised=['a','b','c']; ${f}`); await page.evaluate((k) => window.__game.scene.getScenes(true)[0].scene.start(k), k); await page.waitForFunction((k) => window.__game.scene.isActive(k), k); await sleep(1500); };
  const tapAt = async (k, x, y) => { const p = await page.evaluate(([k, x, y]) => { const g = window.__game, c = g.scene.getScene(k).cameras.main, r = g.canvas.getBoundingClientRect(), m = c.worldView, z = c.zoom; const X = (x - c.width / 2 / z - 320 + 320) , vw = c.width / z; void X; void m; return [r.left + ((x - 320) * z + c.width / 2 + c.x) * r.width / g.scale.width, r.top + ((y - 200) * z + c.height / 2 + c.y) * r.height / g.scale.height, vw]; }, [k, x, y]); await page.touchscreen.tap(p[0], p[1]); await sleep(450); return p; };
  const press = async (k, label) => { const p = await page.evaluate(([k, label]) => { const s = window.__game.scene.getScene(k); let r = null; const n = (t) => t.replace(/\u00a0/g, ' '); const go = (o, v) => { v = v && o.visible; if (!v) return; if (o.type === 'Text' && n(o.text).startsWith(label)) { const m = o.getWorldTransformMatrix(); r = [m.tx - (o.originX - 0.5) * o.width, m.ty]; } if (o.list) o.list.forEach((c) => go(c, v)); }; s.children.list.forEach((o) => go(o, true)); return r; }, [k, label]); if (!p) { ok(false, `нет кнопки «${label}»`); return; } await tapAt(k, p[0], p[1]); };
  const shot = (n) => page.screenshot({ path: `${OUT}/v01313-${n}-${w}.png` });
  const ids = () => run('return g.seats.join()'), FIVE = "sp('warmHearth','dewLeaf','wolfFang','whetstone','livingWater')";
  if (!part || part === 'slots') {
    await go('Encounter', `g.node=0; g.choice=0; g.spells=${FIVE};`);
    await page.evaluate(() => { const s = window.__game.scene.getScene('Encounter'); s.applyAndShow({ template: 'Идол трескается, внутри лежит вещь.', result: { spell: 'cursed' } }); }); await sleep(3200); await shot('1-najdeno');
    const found = await run('return g.offer && g.offer.cards[0].spell.id'); ok(!!found, 'при полных слотах находка ждет выбора'); await press('Encounter', 'К находке'); await sleep(900); await shot('2-okno');
    await press('Encounter', 'Взять'); await sleep(400); await shot('3-kto-ustupit'); await tapAt('Encounter', 320 - 28, 194 - 118 + 194 - 194 + 0 + 0 + 204 - 118 - 76 + 78); await shot('4-artefakt'); await press('Encounter', 'Уступит место'); await sleep(900);
    ok((await ids()) === `warmHearth,dewLeaf,${found},whetstone,livingWater`, `новый встал на место старого: ${await ids()}`); ok((await run('return g.spare && g.spare.id')) === 'wolfFang', 'старый в запасе');
    const gold = await run('return g.gold'); await sleep(900); ok(await page.evaluate(() => window.__game.scene.isActive('Walk')), 'дальше - тропа'); await page.evaluate(async () => { const m = await import('/src/ui/bagOverlay.ts'); m.openBag(window.__game.scene.getScene('Walk')); }); await sleep(400); await shot('5-sumka');
    await run('g.node=1'); await page.evaluate(() => window.__game.scene.getScene('Walk').scene.start('Shop')); await sleep(1500); await shot('6-lavka'); ok((await run('return g.gold')) > gold && !(await run('return g.spare')), 'запас продан в лавке');
    await S('Shop', 's.spellRow.sell(1)'); ok((await ids()) === `warmHearth,,${found},whetstone,livingWater`, `проданный оставил пустое место: ${await ids()}`); await sleep(300); await shot('7-prodan');
    await run("return g.takeFromPack({pack:{},cards:[{kind:'spell',spell:sp('fullCup')[0]}]},0)"); await S('Shop', 's.renderAll()'); ok((await ids()) === `warmHearth,fullCup,${found},whetstone,livingWater`, 'купленный встал на пустое место');
    await S('Shop', 's.spellRow.sell(4)'); await S('Shop', 's.spellRow.sell(0)'); ok((await run('return [g.moveSpell(1,4), g.seats.join()].join("|")')) === `true|,,${found},whetstone,fullCup`, 'в пустой слот встает, соседи стоят');
    await page.evaluate(async () => { const m = await import('/src/core/save.ts'); m.saveRun('Shop'); m.loadRun(); }); ok((await ids()) === `,,${found},whetstone,fullCup`, 'места пережили перезапуск');
    await go('Walk', `g.node=2; g.spells=${FIVE}; g.applyOutcome({spell:'rare'});`); await shot('8-tropa-nahodka'); await press('Walk', 'Оставить'); await press('Walk', 'Точно'); await sleep(300); ok(!(await run('return g.offer')), 'от находки можно отказаться');
  }
  if (!part || part === 'battle') {
    await go('Battle', `g.node=19; g.choice=0; g.place=19; g.prevPlace=19; g.spells=sp('warmHearth','dewLeaf','wolfFang'); g.seats=['warmHearth',null,'dewLeaf',null,'wolfFang'];`);
    await page.waitForFunction(() => !window.__game.scene.getScene('Battle').busy, null, { timeout: 25000 }); await sleep(500); await S('Battle', '(s.b.dark.clear&&0, 0)'); await shot('9-boj');
    const hand = () => S('Battle', "s.b.hand.map(c=>c.element[0]+c.power).join()"), x = await S('Battle', '(()=>{const o=s.children.list.filter(o=>o.list&&o.list.filter(q=>q.type==="Rectangle").length>=5&&Math.abs(o.y-283)<2)[0];return o&&[o.x,o.y]})()');
    ok(!!x, 'кнопки раскладки на месте'); if (x) { await tapAt('Battle', x[0], 283); const p = (await hand()).split(',').map((c) => Number(c.slice(1))); ok(p.every((v, i) => !i || p[i - 1] >= v), `по Силе: ${await hand()}`); await shot('10-sila'); await tapAt('Battle', x[0], 317); const e = (await hand()).replace(/\d|,/g, ''); ok(/^f*a*e*w*$/.test(e), `по стихиям: ${await hand()}`); await sleep(500); await shot('11-stihii'); }
    await go('Battle', 'g.node=9; g.choice=0;'); await page.waitForFunction(() => !window.__game.scene.getScene('Battle').busy, null, { timeout: 25000 });
    await page.evaluate(() => { const s = window.__game.scene.getScene('Battle'); window.__p = 0; s.phaseBanner({ title: 'Фаза 2', traits: [], events: [] }).then(() => (window.__p = 1)); }); await sleep(5000); await shot('12-faza'); ok((await page.evaluate(() => window.__p)) === 0, 'полоса фазы стоит 5 секунд'); await tapAt('Battle', 320, 200); await sleep(600); ok((await page.evaluate(() => window.__p)) === 1, 'и уходит по касанию');
  }
  if (!part || part === 'guard') {
    await go('Walk', 'g.node=3;'); await page.touchscreen.tap(400, 300); await sleep(200); const u = page.url(); await page.goBack().catch(() => 0); await sleep(500); ok(page.url() === u && (await page.evaluate(() => window.__game.scene.isActive('Walk'))), 'жест «назад» не закрывает игру');
    const r = await page.evaluate(async () => { const g = window.__game.renderer.gl.getExtension('WEBGL_lose_context'); g.loseContext(); await new Promise((r) => setTimeout(r, 500)); g.restoreContext(); await new Promise((r) => setTimeout(r, 1200)); return window.__game.renderer.contextLost; }); ok(r === false, 'видеопамять отняли и вернули - игра идет'); await shot('13-posle-poteri');
    await page.evaluate(() => { localStorage.setItem('lantern-alive', JSON.stringify({ at: 1, app: '0.13.13', where: 'Battle 20', min: 14, pics: 48 })); Storage.prototype.removeItem = () => 0; Storage.prototype.setItem = () => 0; }); await page.goto('http://localhost:5231/?adapt=0'); await page.waitForFunction(() => window.__game && window.__game.scene.isActive('Title')); ok((await page.evaluate(() => JSON.parse(localStorage.getItem('lantern-falls') || '[]').length)) === 1, 'вылет записан');
  }
  console.log(`ошибок ${bad}`); await b.close();
})();
