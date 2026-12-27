// A telepített Studio és a külön telepített Táltos Gyár (két Electron-alkalmazás) élő kapcsolata, fájl megnyitása a Gyárral.
// Futtatás (előtte: node tools/build.js, factory build, cd desktop && npm install):
//   NODE_PATH=$(npm root -g) xvfb-run -a node tests/ui_desktop.js [kimeneti_mappa]
const { _electron: el } = require('playwright'), path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
const root = path.join(__dirname, '..'), desk = path.join(root, 'desktop'), out = process.argv[2] || '/tmp/shots', exe = require(path.join(desk, 'node_modules/electron'));
fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(desk + '/app', { recursive: true });
for (const [a, b] of [['TaltosPLC.html', 'index.html'], ['TaltosGyar.html', 'gyar.html'], ['TaltosGyar.html', 'TaltosGyar.html']]) fs.copyFileSync(path.join(root, 'dist', a), path.join(desk, 'app', b));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'taltos-el-'));
const run = (main, x = []) => el.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--user-data-dir=' + tmp(), path.join(desk, main), ...x] });
const t0 = Date.now(), at = () => `[${((Date.now() - t0) / 1000).toFixed(0)} s]`, ok = (m) => console.log(`  ok  ${at()} ${m}`);
// mennyire bírja a gép: képkockaszám, a leghosszabb megakadás, a 3D-rajzolást végző eszköz (GPU nélküli CI-gépen a processzor)
const load = (p, n) => p.evaluate(() => new Promise((res) => {
  let f = 0, gap = 0, last = performance.now(); const s = last, raf = () => { f++; if (performance.now() - s < 2000) requestAnimationFrame(raf); }; requestAnimationFrame(raf);
  const i = setInterval(() => { const t = performance.now(); gap = Math.max(gap, t - last); last = t; if (t - s < 2000) return; clearInterval(i); const c = document.createElement('canvas').getContext('webgl'), x = c && c.getExtension('WEBGL_debug_renderer_info'); res(`${(f / (t - s) * 1000).toFixed(1)} kép/s, leghosszabb megakadás ${Math.round(gap)} ms, ${innerWidth}×${innerHeight}, ${document.visibilityState}, ${x ? c.getParameter(x.UNMASKED_RENDERER_WEBGL) : '?'}`); }, 10);
})).then((m) => console.log(`      ${at()} ${n}: ${m}`));
(async () => {
  const errors = [], watch = (p) => p.on('pageerror', (e) => errors.push(String(e)));
  const file = path.join(tmp(), 'Próba jelenet.tgyar');
  const A = await run('main.js'), st = await A.firstWindow(); watch(st); await st.waitForFunction('window.TaltosStudio');
  await st.evaluate(() => { window.TaltosStudio.loadProject(window.TPLC.createProject(), ''); });
  const B = await run('gyar-main.js'), gy = await B.firstWindow(); watch(gy); await gy.waitForFunction('window.TaltosGyar', null, { timeout: 60000 });
  await gy.click('#m-studio'); await gy.waitForFunction("TaltosGyar.A.link.cur", null, { timeout: 10000 }); ok('a külön telepített Gyár megtalálja a telepített Studiót: ' + await gy.evaluate('TaltosGyar.A.link.cur.plc.name'));
  await load(st, 'Studio'); await load(gy, 'Gyár');
  // GPU nélküli gépen a 3D-rajzolást a processzor végzi, és Windowson minden mást kiéheztet (mérve: a főfolyamat is 5 s-ra megállt, rajzolás nélkül
  // 100 üzenet/s). A próba a két alkalmazás kapcsolatáról szól, ezért itt másodpercenként csak egy kép készül.
  await gy.evaluate(() => { const r = window.TaltosGyar.view.r, f = r.render.bind(r); let t = 0; r.render = (...a) => { const n = performance.now(); if (n - t > 1000) { t = n; f(...a); } }; });
  // egy szimulált program a Studióban, a gép a másik alkalmazásban
  await gy.click('#st-project'); await st.click('.modal button:has-text("Megnyitás")'); await gy.waitForFunction("TaltosGyar.A.link.state === 'NINCS PROGRAM' && TaltosGyar.A.link.cur.plc.tags.length === 13");
  await st.keyboard.press('Control+l'); await st.click('button:has-text("Betöltés")'); await gy.waitForFunction("TaltosGyar.A.link.state === 'RUN'"); await gy.click('#play');
  await st.waitForFunction('TaltosStudio.S.sim.vm.getBit(0, 0, 1) === 1');
  const press = (d) => gy.evaluate((v) => { const G = window.TaltosGyar.A; G.sim.press(G.scene.elems.find((e) => e.name === 'Start').id, v); }, d);
  await press(true); await st.waitForFunction('TaltosStudio.S.sim.vm.getBit(1, 0, 3) === 1'); await press(false); await gy.waitForFunction('TaltosGyar.A.sim.spawned > 0', null, { timeout: 30000 });
  ok('projekt átadása, letöltés, a Studio programja a másik alkalmazás gépét mozgatja');
  const f = () => gy.evaluate(() => [window.TaltosGyar.A.link.got, performance.now()]), a = await f(); await gy.waitForTimeout(3000); const b = await f();
  ok(`${Math.round((b[0] - a[0]) / (b[1] - a[1]) * 1000)} válasz/s a két alkalmazás között`);
  await gy.screenshot({ path: out + '/desktop_gyar.png' });
  await A.evaluate(({ app }) => { app.exit(0); }).catch(() => {}); await gy.waitForFunction("TaltosGyar.A.link.state === 'KERES'", null, { timeout: 8000 }); ok('a Studio bezárása: a gép megáll, a Gyár keresi a Studiót');
  const A2 = await run('main.js'), s2 = await A2.firstWindow(); await s2.waitForFunction('window.TaltosStudio'); await s2.evaluate(() => { window.TaltosStudio.loadProject(window.TPLC.createProject(), ''); });
  await gy.waitForFunction('TaltosGyar.A.link.cur', null, { timeout: 15000 }); ok('újraindított Studio: a Gyár magától visszakapcsolódik');
  await A2.evaluate(({ app }) => { app.exit(0); }).catch(() => {});
  const scene = await gy.evaluate(() => JSON.stringify(Object.assign({}, window.TaltosGyar.A.scene, { name: 'Dupla kattintás' }))); await B.evaluate(({ app }) => { app.exit(0); }).catch(() => {});
  fs.writeFileSync(file, scene); const C = await run('gyar-main.js', [file]), g2 = await C.firstWindow(); await g2.waitForFunction("window.TaltosGyar && TaltosGyar.A.scene.name === 'Dupla kattintás'", null, { timeout: 60000 }); ok('jelenet megnyitása a fájlkezelőből');
  await C.evaluate(({ app }) => { app.exit(0); }).catch(() => {});
  assert.deepStrictEqual(errors, []); console.log('\nAsztali alkalmazások: minden rendben.'); process.exit(0);
})().catch((e) => { console.error('HIBA:', e); process.exit(1); });
