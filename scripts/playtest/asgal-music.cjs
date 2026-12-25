/* Черновики мелодий, на выбор владельцу: Асгал (0.15) - 1 2 3, Дор (0.15.4) - 4 5 6. NODE_PATH=$(npm root -g) node scripts/playtest/asgal-music.cjs [--n=4,5,6], vite на 5231; дальше ffmpeg из pcm в mp3. */
const { chromium } = require('playwright'); const fs=require('fs'),S=__dirname;
(async()=>{const b=await chromium.launch();const p=await b.newPage();p.on('pageerror',e=>console.log(e.message));
await p.route('**/blank.html',r=>r.fulfill({contentType:'text/html',body:''}));await p.goto('http://localhost:5231/blank.html');
for(const n of (process.argv.find(a=>a.startsWith('--n='))||'--n=1,2,3').slice(4).split(',').map(Number)){const r=await p.evaluate(async n=>{
 const {lute,hum,foot}=await import('/src/audio/bard.ts');const SR=44100;
 const M={ionian:[0,2,4,5,7,9,11],lydian:[0,2,4,6,7,9,11],dorian:[0,2,3,5,7,9,10],aeolian:[0,2,3,5,7,8,10],harm:[0,2,3,5,7,8,11]};
 // ноты: ступени по восьмым, ' выше, запятая ниже, - тянуть, . пауза
 const T={
 1:{bpm:92,step:6,root:77,mode:'lydian',lead:'box',mel:"5 - 3 5 - 1' / 7 - - 4 - - / 6 - 5 3 - 2 / 5 - - - - - / 5 - 3 5 - 1' / 2' - - 7 - - / 6 - 4 5 - 3 / 1 - - - - - / 3 5 1' 2' - 1' / 7 - 5 4 - - / 6 5 3 6 - 5 / 2 - - - - - / 3 5 1' 3' - 2' / 7 - 5 6 - - / 5 - 4 3 - 2 / 1 - - - - -",ch:[1,2,6,5,1,2,2,1,1,5,6,2,1,5,2,1]},
 2:{bpm:66,step:6,root:62,mode:'ionian',lead:'voice',mel:". . . 5, 1 2 / 3 - - - 2 1 / 2 - - 6, - - / 5, - - - - - / . . 5, 1 2 3 / 5 - - - 3 2 / 4 - 3 2 - 1 / 2 - - - - - / 6 - - 5 3 - / 5 - - 2 - - / 4 - 3 1 - 2 / 1 - - - - -",ch:[1,6,4,1,1,6,4,5,4,1,4,1]},
 3:{bpm:104,step:8,root:62,mode:'dorian',lead:'both',mel:"1 - 5 - 4 5 3 - / 1 - 3 4 5 - - - / 6 - 5 - 4 3 4 - / 2 - - - - - 7, - / 1 - 5 - 4 5 7 - / 1' - 7 5 6 - - - / 5 - 4 3 4 - 2 - / 1 - - - - - - - / 1' - - 7 5 - 6 - / 7 - 5 - 4 - - - / 6 - - 5 3 - 4 - / 5 - - - 2 - 3 - / 1' - - 7 5 - 6 - / 1' - 2' - 7 - - - / 5 - 4 3 2 - 7, - / 1 - - - - - - -",ch:[1,3,4,7,1,3,7,1,1,7,4,5,1,7,7,1]},
 4:{bpm:84,step:6,root:60,mode:'aeolian',lead:'voice',war:1,mel:"1 - - 3 - 2 / 1 - - 5, - - / 6, - - 1 - 3 / 2 - - - - - / 3 - - 5 - 4 / 3 - - 1 - - / 2 - 1 7, - 2 / 1 - - - - - / 5 - - 6 - 5 / 1' - - 5 - - / 4 - - 5 - 6 / 5 - - - - - / 6 - - 5 - 3 / 4 - - 3 - 1 / 2 - 3 2 - 7, / 1 - - - - -",ch:[1,1,6,7,3,1,5,1,1,3,4,5,6,4,5,1]},
 5:{bpm:126,step:8,root:62,mode:'dorian',lead:'both',war:1,mel:"5 - - 4 5 - 1' - / 7 - 5 - 4 - - - / 3 - - 4 5 - 3 - / 2 - - - - - . . / 5 - - 4 5 - 1' - / 2' - 1' - 7 - 5 - / 6 - 5 - 4 - 2 - / 1 - - - - - . . / 1' - - 2' 3' - 2' - / 1' - 7 - 5 - - - / 6 - - 7 1' - 6 - / 5 - - - - - 4 5 / 1' - - 2' 3' - 2' - / 1' - 7 - 5 - 4 - / 3 - 5 - 4 - 2 - / 1 - - - - - - -",ch:[1,7,3,5,1,7,4,1,1,7,4,5,1,7,4,1]},
 6:{bpm:100,step:8,root:59,mode:'harm',lead:'box',war:1,mel:"1 - 5 - - - 4 3 / 4 - 3 - 2 - - - / 1 - 3 - 5 - 6 - / 5 - - - - - - - / 1' - 7 - 1' - 5 - / 6 - 5 - 3 - - - / 4 - 3 - 2 - 7, - / 1 - - - - - - - / 5 - 1' - - - 7 1' / 2' - 1' - 7 - - - / 6 - 1' - 6 - 4 - / 5 - - - - - - - / 3' - 2' - 1' - 7 - / 1' - 5 - 3 - - - / 4 - 6 - 5 - 7, - / 1 - - - - - - -",ch:[1,4,1,5,1,6,5,1,1,5,4,5,1,1,4,1]}}[n];
 const eighth=T.step===6?60/T.bpm/3:30/T.bpm*1, bars=T.mel.split('/').map(b=>b.trim().split(/\s+/)),bar=eighth*T.step,L=bars.length*bar+3.5;
 const c=new OfflineAudioContext(2,Math.ceil(L*SR),SR),out=c.createGain(),dry=c.createGain(),wet=c.createGain(),conv=c.createConvolver();
 const ir=c.createBuffer(2,SR*2.8,SR);for(let k=0;k<2;k++){const d=ir.getChannelData(k);let lp=0;for(let i=0;i<d.length;i++){const q=i/d.length;lp+=((Math.random()*2-1)-lp)*(0.6-0.45*q);d[i]=lp*Math.pow(1-q,2.6)*(i<900?i/900:1)}}conv.buffer=ir;
 dry.connect(out);wet.connect(conv).connect(out);out.connect(c.destination);wet.gain.value=0.5;
 const bus=pan=>{const g=c.createGain(),q=c.createStereoPanner();q.pan.value=pan;g.connect(q);q.connect(dry);q.connect(wet);return g};
 const B={lead:bus(0),harp:bus(-.3),pad:bus(.15),bell:bus(.35),low:bus(0)};
 const deg=(d,oct=0)=>{const i=d-1;return T.root+M[T.mode][((i%7)+7)%7]+12*(Math.floor(i/7)+oct)};
 const f=m=>440*2**((m-69)/12);
 const tone=(dest,m,t,d,v,parts,atk=.004)=>{for(const [r,a,k] of parts){const o=c.createOscillator(),g=c.createGain();o.frequency.value=f(m)*r;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*a,t+atk);g.gain.exponentialRampToValueAtTime(.0003,t+d*k);o.connect(g).connect(dest);o.start(t);o.stop(t+d*k+.02)}};
 const box=(dest,m,t,v)=>tone(dest,m,t,1.9,v,[[1,1,1],[2.01,.28,.6],[4.02,.16,.3],[6.8,.05,.12]]);
 const voice=(dest,m,t,d,v)=>{ // дышащий голос: синус с вибрато и шум дыхания
  for(const det of [-5,4]){const o=c.createOscillator(),g=c.createGain(),vb=c.createOscillator(),vg=c.createGain();o.type='triangle';o.detune.value=det;o.frequency.setValueAtTime(f(m)*.985,t);o.frequency.exponentialRampToValueAtTime(f(m),t+.12);vb.frequency.value=5.1;vg.gain.setValueAtTime(0,t);vg.gain.linearRampToValueAtTime(f(m)*.007,t+Math.max(.35,d*.7));vb.connect(vg).connect(o.frequency);
   const lp=c.createBiquadFilter();lp.type='lowpass';lp.frequency.value=f(m)*2.6;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*.5,t+Math.min(.16,d*.4));g.gain.setValueAtTime(v*.5,t+d*.8);g.gain.linearRampToValueAtTime(0,t+d+.18);o.connect(lp).connect(g).connect(dest);o.start(t);vb.start(t);o.stop(t+d+.2);vb.stop(t+d+.2)}
  const nb=c.createBuffer(1,Math.ceil((d+.2)*SR),SR),nd=nb.getChannelData(0);for(let i=0;i<nd.length;i++)nd[i]=Math.random()*2-1;const s=c.createBufferSource();s.buffer=nb;const bp=c.createBiquadFilter();bp.type='bandpass';bp.frequency.value=f(m)*3;bp.Q.value=2.5;const g=c.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v*.09,t+.08);g.gain.linearRampToValueAtTime(0,t+d);s.connect(bp).connect(g).connect(dest);s.start(t)};
 const pad=(m,t,d,v)=>{for(const det of [-7,0,6]){const o=c.createOscillator(),g=c.createGain(),l=c.createBiquadFilter();o.type='sawtooth';o.detune.value=det;o.frequency.value=f(m);l.type='lowpass';l.frequency.value=700;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(v/3,t+d*.35);g.gain.linearRampToValueAtTime(0,t+d*1.25);o.connect(l).connect(g).connect(B.pad);o.start(t);o.stop(t+d*1.3)}};
 bars.forEach((row,i)=>{const t0=.15+i*bar,ch=T.ch[i],full=i>=bars.length/2;
  for(let k=0;k<row.length;k++){const x=row[k];if(x==='-'||x==='.')continue;let len=1;while(k+len<row.length&&row[k+len]==='-')len++;const m=deg(+x[0],x.includes("'")?1:x.includes(',')?-1:0),t=t0+k*eighth,d=len*eighth;
   if(T.lead==='box'){box(B.lead,m,t,.24);if(full)voice(B.lead,m-12,t,d,.1)}
   if(T.lead==='voice'){voice(B.lead,m,t,d,.3);if(full)voice(B.bell,m+(M[T.mode].includes((m-T.root+16)%12)?4:3),t,d,.1)}
   if(T.lead==='both'){lute(c,B.lead,m+12,t,d,.34);if(full)voice(B.lead,m+12,t,d,.17)}}
  const base=n===1?-2:-1,arp=T.step===6?[0,4,7,9,7,4]:[0,4,7,4,9,7,4,7];
  if(n!==3||i>0)arp.forEach((a,k)=>{lute(c,B.harp,deg(ch+a,base),t0+k*eighth,eighth*2,k?.15:.22)});
  for(const a of [0,2,4])pad(deg(ch+a,base),t0,bar,.09+(full?.03:0));
  tone(B.low,deg(ch,base-(n===1?0:1)),t0,bar*1.3,.16,[[1,1,1],[2,.2,.6]],.03);
  if(T.war){const strong=T.step===6?[0,3]:[0,3,4,6];for(const k of strong)foot(c,B.low,false,t0+k*eighth,k?.4:.75);if(full)for(let k=1;k<T.step;k+=2)foot(c,B.low,true,t0+k*eighth,.16);
   for(const a of [0,4])voice(B.pad,deg(ch+a,base-(T.root<60?0:0)),t0,bar*.95,full?.2:.12);}
  if(n===2&&i%2)box(B.bell,deg(ch+4,1),t0+3*eighth,.07);
  if(n===3&&i>1)for(let k=0;k<8;k+=2)foot(c,B.low,k%4===2,t0+k*eighth,k%4===2?.22:.42);
  if((n===3||n===5)&&full)for(const k of [3,7])box(B.bell,deg(ch+4,1),t0+k*eighth,.05);});
 const buf=await c.startRendering(),A=buf.getChannelData(0),D=buf.getChannelData(1);let pk=0,e=0;for(let i=0;i<A.length;i++){pk=Math.max(pk,Math.abs(A[i]),Math.abs(D[i]));e+=A[i]*A[i]}
 const o=new Int16Array(A.length*2),k=.88/pk;for(let i=0;i<A.length;i++){const z=Math.min(1,(A.length-i)/SR/2);o[i*2]=A[i]*k*z*32767;o[i*2+1]=D[i]*k*z*32767}
 let s='';const u=new Uint8Array(o.buffer);for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return{s:btoa(s),pk,rms:Math.sqrt(e/A.length)*k,L}},n);
 fs.writeFileSync(`${require('path').resolve(__dirname,'../../docs/playtest/v0.15/raw')}/m${n}.pcm`,Buffer.from(r.s,'base64'));console.log(n,'пик',r.pk.toFixed(2),'rms',r.rms.toFixed(3),r.L.toFixed(1)+'с');}
await b.close()})()
