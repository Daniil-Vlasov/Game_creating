/* Песни барда: офлайн-рендер первых секунд каждой песни в wav и замер уровней.
 * NODE_PATH=$(npm root -g) node scripts/playtest/songs.cjs <папка> [--sec=20] [--id=a,b] [--skip=1 без вступления]  (нужен vite на 5231) */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const out = process.argv[2], arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || `=${d}`).split('=')[1];
(async () => {
  const b = await chromium.launch(), p = await b.newPage(); await p.goto('http://localhost:5231/?adapt=0');
  const ids = arg('id', '') ? arg('id', '').split(',') : JSON.parse(fs.readFileSync('src/data/songs.json')).songs.map((s) => s.id);
  let bad = 0; fs.mkdirSync(out, { recursive: true });
  for (const id of ids) {
    const r = await p.evaluate(async ([sid, sec, skip]) => {
      const B = await import('/src/audio/bard.ts'), C = await import('/src/core/songs.ts');
      const s = B.compileSong(C.songById(sid)), dur = sec || s.length, R = 32000, from = skip ? s.events.find((e) => e.at > 0 && s.length * 2 / 34 - 0.01 <= e.at).at : 0;
      const ctx = new OfflineAudioContext(1, Math.ceil(dur * R), R), g = ctx.createGain(); g.gain.value = 0.6 * 0.34 * 0.8 * 2.2; g.connect(ctx.destination);
      for (const e of s.events) if (e.at >= from && e.at < from + dur - 0.1) B.playEvent(ctx, g, e, e.at - from + 0.05);
      const d = (await ctx.startRendering()).getChannelData(0); let pk = 0, sq = 0; const i16 = new Int16Array(d.length);
      for (let i = 0; i < d.length; i++) { pk = Math.max(pk, Math.abs(d[i])); sq += d[i] * d[i]; i16[i] = Math.max(-1, Math.min(1, d[i])) * 32767; }
      const u = new Uint8Array(i16.buffer); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768));
      return { pk, rms: Math.sqrt(sq / d.length), pcm: btoa(t) };
    }, [id, Number(arg('sec', 20)), arg('skip', '')]);
    const pcm = Buffer.from(r.pcm, 'base64'), h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(32000, 24); h.writeUInt32LE(64000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
    fs.writeFileSync(path.join(out, id + '.wav'), Buffer.concat([h, pcm]));
    const okk = r.pk < 0.98 && r.rms > 0.02; if (!okk) bad++;
    console.log(okk ? 'ok  ' : 'FAIL', id.padEnd(9), 'пик', r.pk.toFixed(2), 'rms', r.rms.toFixed(3));
  }
  await b.close(); console.log(bad ? `ошибок: ${bad}` : 'всё хорошо'); process.exit(bad ? 1 : 0);
})();
