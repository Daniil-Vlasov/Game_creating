/* Свет и Тьма, певица и садовник (0.15.16) на /fights/: node scripts/playtest/glow.cjs [guest|fight] [915|1280]; кадры - docs/playtest/v0.15/raw. */
const { chromium } = require('playwright'); const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await chromium.launch(); await Promise.all([[915,412,1.5],[1280,800,1]].filter(([w])=>!process.argv[3]||process.argv[3]===String(w)).map(async([w,h,d])=>{const p=await(await b.newContext({viewport:{width:w,height:h},hasTouch:true,isMobile:true,deviceScaleFactor:d})).newPage(); p.on('pageerror',e=>console.log(w,'ERR',e.message));p.on('console',m=>{if(m.type()==='error')console.log(w,'CON',m.text())});
const O=__dirname+'/../../docs/playtest/v0.15/raw/'+w+'x'+h+'-g-';
await p.goto('http://localhost:5231/?test=fights&adapt=0'); await p.waitForFunction(()=>window.__game&&window.__game.scene.isActive('Fights')); await sleep(500);
const press=async(t)=>{const q=await p.evaluate((t)=>{const v=window.__vp();let r=null;const walk=(o)=>{if(!o.visible)return;if(o.text===t){const b=o.getBounds();r=[(v.originX+v.zoom*b.centerX)/v.dpr,(v.originY+v.zoom*b.centerY)/v.dpr]}(o.list||[]).forEach(walk)};window.__game.scene.getScenes(true).forEach(s=>s.children.list.forEach(walk));return r},t); if(!q){await p.screenshot({path:O+'miss.png'});return console.log(w,'нет',t)} await p.touchscreen.tap(...q); await sleep(500)};
const at=async(x,y)=>{const q=await p.evaluate(([x,y])=>{const v=window.__vp();return [(v.originX+v.zoom*x)/v.dpr,(v.originY+v.zoom*y)/v.dpr]},[x,y]);await p.touchscreen.tap(...q);await sleep(500)};
const on=(k)=>p.waitForFunction(k=>window.__game.scene.isActive(k),k,{timeout:20000});
const free=()=>p.waitForFunction(()=>{const s=window.__game.scene.getScene('Battle');return s.b&&!s.busy},null,{timeout:30000});
const B=(f)=>p.evaluate(f);
if(!process.argv[2]||process.argv[2]==='guest'){
await press('Асгал'); await sleep(400); await p.screenshot({path:O+'list.png'});
for(const [t,k] of [['Певица','singer'],['Садовник','gardener']]){await press(t); await on('Glade'); await sleep(4500); await p.screenshot({path:O+k+'.png'}); console.log(w,k,'просит',await B(()=>window.__run.guestAsk)); await at(446,250); await p.screenshot({path:O+k+'-win.png'}); await press(k==='singer'?'Взять руну Тьмы':'Взять руну Света'); const pick=await B(()=>window.__run.glows.length===0); if(pick){await p.screenshot({path:O+k+'-pick.png'}); await at(342,95);} await sleep(2200); console.log(w,k,await B(()=>JSON.stringify([window.__run.glows,window.__run.hp,window.__run.wood.trophies]))); await p.screenshot({path:O+k+'-got.png'}); await press('К карте'); await on('Fights'); await sleep(700);}
await press('Певица'); await on('Glade'); await sleep(4500); await press('Уйти'); await on('Fights'); await sleep(500);
await press('Собрать героя'); await press('Руны'); await p.screenshot({path:O+'setup.png'});
}
if(!process.argv[2]||process.argv[2]==='fight'){
await p.reload(); await on('Fights'); await sleep(500); await press('Асгал'); 
await press('Лунный рогач'); await on('Battle'); await free();
await B(()=>{const s=window.__game.scene.getScene('Battle'),b=s.b;b.glowPile=[];b.glowHand=['dark','dark','light'];s.syncHand();s.updatePreview()}); await sleep(600); await p.screenshot({path:O+'f1.png'});
const card=async(k)=>{const q=await B((`(()=>{const s=window.__game.scene.getScene('Battle');const v=${k};return [v.x,v.y]})()`));await at(...q)};
await card("s.glowViews[0]"); await p.screenshot({path:O+'f2-dark.png'}); await press('Сыграть Тьму'); await sleep(500); await p.screenshot({path:O+'f3-fog.png'}); await free(); await sleep(300); console.log(w,await B(()=>{const b=window.__game.scene.getScene('Battle').b;return JSON.stringify([b.phase,b.gloom,b.glowHand])}));
// Защита: Туман (огонь+вода)
await B(()=>{const s=window.__game.scene.getScene('Battle'),b=s.b;b.hand[0].element='fire';b.hand[1].element='water';b.defEnergy=20;s.hand.forEach(v=>v.destroy());s.hand=[];s.syncHand();s.updatePreview()}); await sleep(500);
await card("s.glowViews.find(v=>v.id==='light')"); await sleep(200); await p.screenshot({path:O+'f4-need.png'}); await card("s.hand.find(v=>v.card.uid===s.b.hand[0].uid)"); await card("s.hand.find(v=>v.card.uid===s.b.hand[1].uid)"); await card("s.glowViews.find(v=>v.id==='light')"); await p.screenshot({path:O+'f5-light.png'});
await press('Защититься'); await free(); await sleep(400); await p.screenshot({path:O+'f6-atk.png'}); console.log(w,await B(()=>{const b=window.__game.scene.getScene('Battle').b;return JSON.stringify([b.turn,b.phase,b.gloom,b.glowHand])}));
await card("s.hand[0]"); await card("s.hand[1]"); await p.screenshot({path:O+'f7-hit.png'}); await press('Ударить'); await sleep(1500); await p.screenshot({path:O+'f8-score.png'}); await free(); console.log(w,await B(()=>{const b=window.__game.scene.getScene('Battle').b;return JSON.stringify([b.gloom,b.enemy.intent.type])}));
await press('Пропустить'); await sleep(1500); await free(); await sleep(400); await p.screenshot({path:O+'f9-foe.png'}); console.log(w,await B(()=>{const b=window.__game.scene.getScene('Battle').b;return JSON.stringify([b.turn,b.enemy.intent.type,b.enemy.glowed])}));
await press('Пропустить'); await free(); await press('Пропустить'); for(let i=0;i<4;i++){await sleep(700);await p.screenshot({path:O+'f10-'+i+'.png'})} await free(); await p.screenshot({path:O+'f11.png'}); console.log(w,await B(()=>{const b=window.__game.scene.getScene('Battle').b;return JSON.stringify([b.turn,b.enemy.intent.type,b.enemy.gloom,b.enemy.describeIntent().label])}));
}
})); await b.close()})().catch(e=>{console.log('FAIL',e.message);process.exit(1)});
