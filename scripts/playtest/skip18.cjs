/* v0.15.18: пропуск сцен серыми буквами в углу. NODE_PATH=$(npm root -g) node scripts/playtest/skip18.cjs 915x412 [title,gates,portal,portal2,vs,lich,win,pack] */
// слова «Пропустить»: есть, стоят в углу, касание экрана ничего не ускоряет, пропуск доводит сцену до конца
const { chromium } = require('playwright'); const id=process.argv[2]||'915x412',[w,h]=id.split('x').map(Number);
const S='window.__game.scene.getScenes(true)';
const cases={
 title:{go:null,after:async t=>{await t.p.evaluate(()=>window.__game.scene.getScene('Title').depart());},end:'Prepare'},
 gates:{go:`g.qaStartAt(12);G.scene.start('Gates')`,after:async t=>{await t.p.evaluate(()=>window.__game.scene.getScene('Gates').open());},end:'Walk'},
 portal:{go:`G.scene.start('Portal',{demo:true})`,end:null},
 portal2:{go:`G.scene.start('Portal',{demo:true})`,after:async t=>{await t.skip();await t.s(3600);await t.p.evaluate(()=>{const s=window.__game.scene.getScene('Portal');const b=s.children.list.find(o=>o.type==='Container'&&o.depth===40);if(!b)throw Error('no button '+s.children.list.map(o=>o.type+o.depth));b.emit('pointerdown');b.emit('pointerup');});},end:'Fights'},
 vs:{go:`g.qaStartAt(2);const o=g.options;g.choice=o.find(i=>g.optionNode(i).type==='enemy')??o[0];G.scene.start('Battle')`,wait:900,end:null},
 lich:{go:`g.qaStartAt(11);g.choice=0;G.scene.start('Battle')`,wait:1500,end:null},
 win:{go:`g.qaStartAt(2);const o=g.options;g.choice=o.find(i=>g.optionNode(i).type==='enemy')??o[0];G.scene.start('Battle')`,after:async t=>{await t.s(4800);await t.p.evaluate(()=>{const s=window.__game.scene.getScene('Battle');s.b.enemy.hp=0;s.victory();});},wait:700,end:null},
 pack:{go:`g.qaStartAt(4);g.gold=30;G.scene.start('Shop')`,after:async t=>{await t.tapText('Купить');await t.s(700);},wait:300,end:null},
};
(async()=>{const b=await chromium.launch();let bad=0;async function run([k,c]){const p=await(await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,hasTouch:true,isMobile:true})).newPage();
p.on('pageerror',e=>{bad++;console.log('ERR',k,e.message)});
const t={p,s:ms=>p.waitForTimeout(ms),find:re=>p.evaluate(re=>{const r=new RegExp(re);let q=null;for(const s of window.__game.scene.getScenes(true)){const walk=o=>{if(o.type==='Text'&&r.test(o.text)&&o.visible&&o.alpha>.2){const b=o.getBounds(),v=window.__vp();q=[(v.originX+v.zoom*b.centerX)/v.dpr,(v.originY+v.zoom*b.centerY)/v.dpr]}(o.list||[]).forEach(walk)};s.children.list.forEach(walk)}return q},re),
 tapText:async re=>{const q=await t.find(re);if(!q)return false;await p.touchscreen.tap(...q);return true},skip:async()=>{for(let i=0;i<40;i++){if(await t.tapText('^Пропустить$'))return true;await t.s(100)}return false},
 st:()=>p.evaluate(()=>window.__game.scene.getScenes(true).map(s=>[s.scene.key,s.time.timeScale,s.tweens.timeScale]))};
await p.goto('http://localhost:5231/?adapt=0');await p.waitForFunction(()=>window.__game&&window.__game.scene.isActive('Title'));await t.s(600);
if(c.go)await p.evaluate(go=>{const g=window.__run,G=window.__game;g.reset();G.scene.getScenes(true).forEach(s=>s.scene.stop());new Function('g','G',go)(g,G)},c.go);if(c.go)await p.waitForFunction(k=>window.__game.scene.isActive(k),c.go.match(/start\('(\w+)'/)[1]);await t.s(900);if(c.after)await c.after(t);await t.s(c.wait||900);
if(k!=='win'){await p.touchscreen.tap(w*.3,h*.5);await t.s(120);}const s1=await t.st();await p.screenshot({path:`docs/playtest/v0.15/raw/${id}-skip-${k}.png`});
const got=await t.skip();await t.s(2600);const s2=await t.st();await p.screenshot({path:`docs/playtest/v0.15/raw/${id}-skip-${k}-after.png`});
const ok=got&&s1.every(x=>x[1]===1&&x[2]===1)&&(!c.end||s2.some(x=>x[0]===c.end));if(!ok)bad++;console.log(ok?'ok  ':'FAIL',k,'слова:',got,JSON.stringify(s1),'→',JSON.stringify(s2));await p.context().close()};await Promise.all([0,1,2].map(async n=>{for(const e of Object.entries(cases).filter((_,i)=>i%3===n&&(!process.argv[3]||process.argv[3].includes(_[0]))))await run(e)}));await b.close();console.log(bad?'ошибок '+bad:'все хорошо')})()
