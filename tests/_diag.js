const { _electron: el } = require('playwright'), path = require('path'), fs = require('fs'), os = require('os');
const desk = path.join(__dirname, '..', 'desktop'), exe = require(path.join(desk, 'node_modules/electron')); fs.mkdirSync(desk + '/app', { recursive: true });
for (const [a, b] of [['TaltosPLC.html', 'index.html'], ['TaltosGyar.html', 'TaltosGyar.html']]) fs.copyFileSync(path.join(__dirname, '..', 'dist', a), path.join(desk, 'app', b));
const t0 = Date.now(), log = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}] ${m}`), lim = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r('TIMEOUT'), ms))]);
(async () => {
  const f = process.argv[2] ? process.argv[2].split(',') : [], B = await el.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', ...f, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'd-')), path.join(desk, 'gyar-main.js')] });
  const gy = await B.firstWindow(); await gy.waitForFunction('window.TaltosGyar'); log('start ' + f);
  const beat = () => lim(gy.evaluate(() => new Promise((r) => { let g = 0, n = 0, l = performance.now(); const s = l, i = setInterval(() => { const t = performance.now(); g = Math.max(g, t - l); l = t; n++; if (t - s > 3000) { clearInterval(i); r(`max ${g.toFixed(0)} ms, ${n} ütem`); } }, 10); })), 20000);
  log('alap: ' + await beat());
  const c = await gy.context().newCDPSession(gy); await c.send('Profiler.enable'); await c.send('Profiler.start');
  log('AudioContext: ' + await lim(gy.evaluate(async () => { const a = performance.now(), x = new AudioContext(), b = performance.now(); const r = await Promise.race([x.resume().then(() => 'ok', String), new Promise((q) => setTimeout(() => q('függ'), 3000))]); const d = performance.now(); return `létrehozás ${(b - a).toFixed(0)} ms, resume ${r} ${(d - b).toFixed(0)} ms, ${x.state} ${x.sampleRate}`; }), 60000));
  log('utána: ' + await beat());
  await gy.evaluate(() => { TaltosGyar.setMode('plc'); setTimeout(() => TaltosGyar.play(), 0); }); log('play');
  log('fut: ' + await beat()); log('fut: ' + await beat());
  const p = (await lim(c.send('Profiler.stop'), 30000)).profile; if (p) { const us = new Map(), by = new Map(p.nodes.map((n) => [n.id, n])); p.samples.forEach((s, i) => { const k = by.get(s).callFrame.functionName; us.set(k, (us.get(k) || 0) + p.timeDeltas[i]); }); log([...us].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${(v / 1000).toFixed(0)}`).join(' | ')); }
  process.exit(0);
})().catch((e) => { log(e.stack); process.exit(1); });
