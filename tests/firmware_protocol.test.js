// A valódi firmware-kódot PC-n futtatja (tests/fw_sim/fw_sim), és a Studio protokoll-kliensével
// végigpróbálja: info, letöltés, RUN, olvasás, írás, kényszerítés, újraindítás utáni automatikus RUN.
// Futtatás: node tests/firmware_protocol.test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const T = require('../app/src/core.js');
const { PlcLink } = require('../app/src/link.js');

const fsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-'));
function startFw(extraEnv) {
  const p = spawn(path.join(__dirname, 'fw_sim', 'fw_sim'), [], { env: Object.assign({}, process.env, { TPLC_FS: fsDir }, extraEnv || {}) });
  const link = new PlcLink({ write: (b) => new Promise((res) => p.stdin.write(Buffer.from(b), res)), close: async () => { p.stdin.end(); p.kill(); } });
  p.stdout.on('data', (d) => link.feed(d));
  return { p, link };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let fw = startFw();
  let L = fw.link;
  let info = await L.info();
  assert.strictEqual(info.hasProgram, false);
  assert.strictEqual(info.firmware, '0.18.1');
  assert.strictEqual(info.chipRev, 2, 'C_INFO @153: lapka-revízió'); assert.strictEqual(info.clockFixes, 0, 'C_INFO @154: óravédő javítások');
  console.log('  ok  INFO üres PLC:', info.chip, info.state);
  { // félbemaradt kérés (elveszett bájtok az USB-n): 300 ms csend után a következő kérés már rendben, és nyoma van a naplóban
    fw.p.stdin.write(Buffer.from(T.frame(0x20, new Uint8Array(40)).slice(0, 20)));
    await sleep(500);
    assert.strictEqual((await L.info(1000)).firmware, '0.18.1');
    const u = (await L.diagLog(0)).recs.find((e) => e.type === 17);
    assert.ok(u && u.a === 2 && u.c === 20 && u.d === 47, 'félbemaradt kérés a naplóban: ' + JSON.stringify(u));
    console.log('  ok  félbemaradt USB-kérés nem akasztja meg a kapcsolatot');
  }

  // Program: %M0.0 öntartás, TON a %Q0.0-ra, számláló
  const p = T.createProject();
  p.device.pins = [];
  p.tags = [];
  p.blocks[0].networks = [
    T.newNetwork([{ t: 'C', k: 'NO', op: '%I0.0' }, { t: 'B', k: 'TON', dt: '', dt2: '', inst: 'T1', pins: { PT: 'T#300ms', ET: '%MD10' } }, { t: 'O', k: '=', op: '%Q0.0' }]),
    T.newNetwork([{ t: 'C', k: 'NO', op: '%I0.1' }, { t: 'B', k: 'CTU', dt: 'Int', dt2: '', inst: 'C1', pins: { R: '', PV: '3', CV: '%MW20' } }, { t: 'O', k: '=', op: '%Q0.1' }]),
  ];
  const r = T.compileProject(p);
  assert.ok(r.ok, JSON.stringify(r.errors));
  let prog = 0;
  await L.download(r.image, (f) => { prog = f; });
  assert.strictEqual(prog, 1);
  info = await L.info();
  assert.strictEqual(info.hasProgram, true);
  assert.strictEqual(info.crc, r.crc);
  assert.strictEqual(info.state, 'STOP');
  console.log('  ok  letöltés (' + r.image.length + ' bájt), CRC egyezik');

  await L.run();
  await L.write(0, 0, [0x01]); // %I0.0 = 1 (nincs bekötött láb, így megmarad)
  await sleep(150);
  let [q] = await L.read([{ area: 1, off: 0, len: 1 }]);
  assert.strictEqual(q[0] & 1, 0);
  await sleep(300);
  [q] = await L.read([{ area: 1, off: 0, len: 1 }]);
  assert.strictEqual(q[0] & 1, 1);
  const [md] = await L.read([{ area: 2, off: 10, len: 4 }]);
  assert.strictEqual((md[0] << 24 | md[1] << 16 | md[2] << 8 | md[3]) >>> 0, 300);
  console.log('  ok  RUN + TON időzítés valós időben');

  // PLC-óra (fw 0.12.0): beállítatlanul 2012-01-01, a Studio beállítja, az idő halad; helyi idő UTC+1 (alap időzóna)
  let tg = await L.timeGet();
  assert.strictEqual(tg.src, 0); assert.ok(tg.utc >= 1325376000000 && tg.utc < 1325376000000 + 600000, 'beállítatlan óra: 2012-01-01');
  const setAt = Date.UTC(2026, 11, 19, 10, 0, 0);
  await L.timeSet(setAt);
  await sleep(200);
  tg = await L.timeGet();
  assert.strictEqual(tg.src, 1); assert.ok(tg.utc >= setAt + 150 && tg.utc < setAt + 2000, 'az óra halad: ' + (tg.utc - setAt));
  assert.strictEqual(tg.local - tg.utc, 3600000); assert.strictEqual(tg.off, 60); assert.strictEqual(tg.dst, false);
  console.log('  ok  PLC-óra: olvasás, beállítás (C_TIME)');

  for (let i = 0; i < 3; i++) { await L.writeBit(0, 0, 1, 1); await sleep(30); await L.writeBit(0, 0, 1, 0); await sleep(30); }
  const [mw, tr] = await L.read([{ area: 2, off: 20, len: 2 }, { area: 5, off: 0, len: 1 }]);
  assert.strictEqual((mw[0] << 8) | mw[1], 3);
  [q] = await L.read([{ area: 1, off: 0, len: 1 }]);
  assert.strictEqual((q[0] >> 1) & 1, 1);
  assert.ok(tr.length === 1);
  console.log('  ok  számláló + írás + trace olvasás');

  await L.force(1, 0, 0, 1); // %Q0.0 kényszerítése 0-ra
  await sleep(60);
  [q] = await L.read([{ area: 1, off: 0, len: 1 }]);
  assert.strictEqual(q[0] & 1, 0);
  await L.forceClear();
  await sleep(60);
  [q] = await L.read([{ area: 1, off: 0, len: 1 }]);
  assert.strictEqual(q[0] & 1, 1);
  console.log('  ok  kényszerítés (force) be/ki');

  info = await L.info();
  assert.strictEqual(info.state, 'RUN');
  assert.ok(info.scans > 10);
  await L.close();
  await sleep(100);

  // Újraindítás: a program a "flash"-ből töltődik és RUN-ban indul
  fw = startFw(); L = fw.link;
  await sleep(100);
  info = await L.info();
  assert.strictEqual(info.hasProgram, true);
  assert.strictEqual(info.state, 'RUN');
  assert.strictEqual(info.crc, r.crc);
  console.log('  ok  újraindítás után a program megmarad és fut');

  // Hibás kép elutasítása
  const bad = Uint8Array.from(r.image); bad[bad.length - 1] ^= 0xFF;
  await assert.rejects(() => L.download(bad), /CRC/);
  info = await L.info();
  assert.strictEqual(info.hasProgram, true);
  console.log('  ok  sérült programkép elutasítva, a régi megmarad');

  // 0.2: OB100 + globális DB + FB példány-DB a valódi firmware-en
  const p2 = T.createProject();
  p2.device.pins = []; p2.tags = [];
  p2.blocks.push({ name: 'Startup', type: 'OB', number: 100, lang: 'LAD', networks: [T.newNetwork([{ t: 'B', k: 'MOVE', dt: 'Int', dt2: '', inst: '', pins: { IN: '77', OUT1: '%MW50' } }])] });
  p2.blocks.push({ name: 'Adat', type: 'DB', number: 1, vars: [{ name: 'Alap', type: 'Int', start: '40' }, { name: 'Ki', type: 'Int' }] });
  p2.blocks.push({ name: 'Szoroz', type: 'FB', number: 1, lang: 'LAD', iface: { Input: [{ name: 'Be', type: 'Int' }], Output: [{ name: 'Ki', type: 'Int' }], Static: [{ name: 'Hivas', type: 'Int' }] },
    networks: [T.newNetwork([{ t: 'B', k: 'MUL', dt: 'Int', dt2: '', inst: '', pins: { IN1: '#Be', IN2: '3', OUT: '#Ki' } }]), T.newNetwork([{ t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': '#Hivas' } }])] });
  p2.blocks.push({ name: 'Szoroz_DB', type: 'DB', number: 2, instanceOf: 'Szoroz' });
  p2.blocks[0].networks = [T.newNetwork([{ t: 'B', k: 'CALL', block: 'Szoroz', inst: 'Szoroz_DB', pins: { Be: '"Adat".Alap', Ki: '"Adat".Ki' } }])];
  const r2 = T.compileProject(p2);
  assert.ok(r2.ok, JSON.stringify(r2.errors));
  await L.download(r2.image);
  await L.run();
  await sleep(150);
  const [mw50, dArea] = await L.read([{ area: 2, off: 50, len: 2 }, { area: 6, off: 0, len: r2.dSize }]);
  assert.strictEqual((mw50[0] << 8) | mw50[1], 77, 'OB100 lefutott');
  const ki = r2.dbs.get('adat').vars.get('ki').abs;
  assert.strictEqual((dArea[ki] << 8) | dArea[ki + 1], 120, 'FB: 40 * 3');
  const hv = r2.dbs.get('szoroz_db').vars.get('hivas').abs;
  assert.ok(((dArea[hv] << 8) | dArea[hv + 1]) > 3, 'az FB statikus számlálója nő');
  console.log('  ok  OB100, globális DB és FB példány-DB a firmware-en');

  // 0.2.5: rendszer- és órajel-memória a valódi firmware-en (MB1 / MB0)
  const p4 = T.createProject(); p4.device.pins = []; p4.tags = [];
  p4.device.sysMem = { enabled: true, byte: 1 }; p4.device.clockMem = { enabled: true, byte: 0 };
  p4.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '%M1.0' }, { t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': '%MW20' } }]),
    T.newNetwork([{ t: 'C', k: 'NO', op: '%M0.0' }, { t: 'O', k: 'P', op: '%M3.0', mem: '%M3.1' }]),
    T.newNetwork([{ t: 'C', k: 'NO', op: '%M3.0' }, { t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': '%MW22' } }])];
  const r4 = T.compileProject(p4); assert.ok(r4.ok, JSON.stringify(r4.errors));
  assert.strictEqual(r4.minFirmware, '0.2.5');
  await L.write(2, 20, [0, 0, 0, 0]);
  await L.download(r4.image); await L.run();
  await sleep(1050);
  const [mb, mw4] = await L.read([{ area: 2, off: 0, len: 2 }, { area: 2, off: 20, len: 4 }]);
  assert.strictEqual(mb[1] & 0x0F, 0x04, 'MB1: FirstScan=0, AlwaysTRUE=1, AlwaysFALSE=0 (első ciklus után)');
  assert.strictEqual((mw4[0] << 8) | mw4[1], 1, 'FirstScan pontosan egy ciklusig volt 1');
  const n10 = (mw4[2] << 8) | mw4[3];
  assert.ok(n10 >= 9 && n10 <= 12, '10 Hz-es órajel ~1 s alatt ~10 felfutó él (most: ' + n10 + ')');
  console.log('  ok  rendszer- és órajel-memória a firmware-en (FirstScan egyszer, 10 Hz: ' + n10 + ' él/s)');

  // fw 0.16.4: DB-változó módosítása (megfigyelőtábla) – DInt és Bool; a területen túl, ill. az L-területre továbbra sem írható
  {
    const pd = T.createProject(); pd.device.pins = []; pd.tags = [];
    pd.blocks.push({ id: 'dbx', type: 'DB', number: 4, name: 'Terh', comment: '', vars: [{ name: 'N', type: 'DInt', start: '7' }, { name: 'B', type: 'Bool', start: '' }] });
    pd.blocks[0].networks = [T.newNetwork([{ t: 'B', k: 'MOVE', dt: 'DInt', dt2: '', inst: '', pins: { IN: '"Terh".N', OUT1: '%MD400' } }]), T.newNetwork([{ t: 'C', k: 'NO', op: '"Terh".B' }, { t: 'O', k: '=', op: '%M404.0' }])];
    const rd = T.compileProject(pd); assert.ok(rd.ok, JSON.stringify(rd.errors));
    const on = T.parseOperand('"Terh".N', Object.assign({ locals: new Map() }, rd.symCtx)), ob = T.parseOperand('"Terh".B', Object.assign({ locals: new Map() }, rd.symCtx));
    await L.download(rd.image); await L.run(); await sleep(60);
    await L.write(on.area, on.offset, T.encodeValue(on.type, -123456)); await L.writeBit(ob.area, ob.offset, ob.bit, true); await sleep(60);
    const [md] = await L.read([{ area: 2, off: 400, len: 5 }]);
    assert.strictEqual(Buffer.from(md).readInt32BE(0), -123456, 'DB-be írt DInt a programban'); assert.strictEqual(md[4] & 1, 1, 'DB-be írt Bool');
    await assert.rejects(L.write(T.AREA.D, 0xFFFE, [1, 2, 3, 4])); await assert.rejects(L.write(T.AREA.L, 0, [1]));
    console.log('  ok  DB-változó módosítása (DInt, Bool), határon túl és L-területre elutasítva');
  }

  // 0.2.4: szabadon futó ciklus (Min. ciklusidő = 0) – sok ciklus rövid idő alatt
  assert.strictEqual(r2.image[5], 0, 'az új projekt alapból szabadon futó');
  assert.strictEqual(r2.image[46] | (r2.image[47] << 8), 150, 'max. ciklusidő 150 ms');
  info = await L.info();
  const s0 = info.scans, u0 = info.uptimeMs;
  await sleep(300);
  info = await L.info();
  const rate = (info.scans - s0) / ((info.uptimeMs - u0) / 1000);
  assert.ok(rate > 1000, 'szabadon futva több mint 1000 ciklus/s (most: ' + Math.round(rate) + ')');
  console.log('  ok  szabadon futó ciklus: ~' + Math.round(rate) + ' ciklus/s a PC-s firmware-en');
  // rögzített ciklusidő (10 ms) továbbra is működik
  const p3 = JSON.parse(JSON.stringify(p2)); p3.device.minCycleMs = 10;
  const r3 = T.compileProject(p3); assert.ok(r3.ok);
  await L.download(r3.image); await L.run();
  info = await L.info(); const s1 = info.scans, u1 = info.uptimeMs;
  await sleep(400);
  info = await L.info();
  const rate10 = (info.scans - s1) / ((info.uptimeMs - u1) / 1000);
  assert.ok(rate10 > 60 && rate10 < 120, '10 ms-os ciklus ≈ 100 ciklus/s (most: ' + Math.round(rate10) + ')');
  console.log('  ok  rögzített 10 ms-os ciklus: ~' + Math.round(rate10) + ' ciklus/s');

  await L.stop();
  info = await L.info();
  assert.strictEqual(info.state, 'STOP');
  await L.close();
  await sleep(100);

  // Ciklusidő-felügyelet: minden ciklus "200 ms-ig tart" → HIBA, kimenetek ki
  await (async () => {
    const fw2 = startFw({ TPLC_SCAN_EXTRA_US: '200000' });
    const L2 = fw2.link;
    await sleep(100);
    await L2.download(r.image);
    await L2.write(0, 0, [0x01]);
    await L2.run();
    await sleep(150);
    const i2 = await L2.info();
    assert.strictEqual(i2.state, 'HIBA');
    assert.ok(/Ciklusido-tullepes/.test(i2.fault), i2.fault);
    const [q2] = await L2.read([{ area: 1, off: 0, len: 1 }]);
    console.log('  ok  ciklusidő-túllépés → HIBA: "' + i2.fault + '"');
    await L2.close(); await sleep(100);
  })();

  // Kommunikációs terhelés (fw 0.16.5, egymagos lapka): a ciklusok közti szünet a futásidő p / (100 − p)-szerese; kikapcsolt hálózatnál legfeljebb 1 ms
  {
    // egy kör hossza (futás + szünet) és a program futásideje, ms
    const period = async (load, net, core1 = true) => {
      const pc = T.createProject(); pc.device.minCycleMs = 0; if (load) pc.device.commLoad = load;
      const rc = T.compileProject(pc); assert.ok(rc.ok, JSON.stringify(rc.errors));
      const f = startFw(Object.assign({ TPLC_SIM_SCAN_MS: '40', TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-com-')) }, core1 ? { TPLC_SIM_UNICORE: '1' } : {})), L = f.link;
      await sleep(100);
      if (net) await L.netSet(T.encodeNetCfg({ wifi: true, apAlways: true, host: 'plc1', apPass: 'apjelszo1' }));
      await L.download(rc.image); await L.run(); await sleep(200);
      const x = await L.info(); await sleep(1500); const y = await L.info(); assert.strictEqual(y.state, 'RUN', y.fault);
      f.p.kill('SIGKILL'); await sleep(30);
      return (y.uptimeMs - x.uptimeMs) / (y.scans - x.scans);
    };
    const off = await period(0, false), two = await period(0, true, false), p20 = await period(0, true), p50 = await period(50, true);
    const txt = [off, two, p20, p50].map((v) => v.toFixed(1)).join(' / ');
    assert.ok(two <= off + 0.5 && off - two < 4, 'kikapcsolt hálózatnál legfeljebb kb. 1 ms, két magnál semmi: ' + txt);
    assert.ok(p20 / two > 1.15 && p20 / two < 1.45, '20 % → kb. 1,25-szörös kör: ' + txt);
    assert.ok(p50 / two > 1.75 && p50 / two < 2.4, '50 % → kb. 2-szeres kör: ' + txt);
    console.log('  ok  kommunikációs terhelés, egy kör ms-ban (hálózat ki / két mag / 20 % / 50 %): ' + txt);
  }

  // WiFi-rádió indítása közbeni túllépés (0.3.3): 1 s-ig eltűrve és számolva, e fölött HIBA; a max. ideje és oka a diagnosztikában
  for (const [extra, expect] of [['200000', 'RUN'], ['1200000', 'HIBA']]) {
    const fw4 = startFw({ TPLC_SCAN_EXTRA_US: extra, TPLC_SIM_NETBUSY: '1' });
    const L4 = fw4.link;
    await sleep(100);
    await L4.download(r.image); await L4.run();
    await sleep(extra === '200000' ? 600 : 2600);
    const i4 = await L4.info();
    assert.strictEqual(i4.state, expect, `WiFi-indítás közben ${extra / 1000} ms-os ciklus → ${expect} (${i4.fault})`);
    if (expect === 'RUN') assert.ok(i4.sysOverruns >= 1 && i4.cycleMaxNet && i4.cycleMaxAtMs > 0, JSON.stringify([i4.sysOverruns, i4.cycleMaxNet, i4.cycleMaxAtMs]));
    const lc = (await L4.diagLog(0)).recs.filter((e) => e.type === 4);
    assert.ok(lc.length >= 1 && lc.length <= 5 && lc[0].a === 1 && lc[0].c >= 150000, 'hosszú ciklus a naplóban (WiFi-jelzővel, korlátozva): ' + JSON.stringify(lc.slice(0, 2)));
    await L4.close(); await sleep(100);
  }
  console.log('  ok  WiFi-indítás közbeni túllépés: 200 ms eltűrve és számolva, 1,2 s → HIBA');

  // Rendszeróra-ugrás (valódi ESP32-C6-on WiFi mellett megfigyelve: kb. 239 s vissza → hamis „Ciklusidő-túllépés: 4055892 ms”):
  // a CPU RUN-ban marad, a TON nem fut le idő előtt, az ugrás a diagnosztikában látszik
  const pj = T.createProject(); pj.tags = [];
  pj.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NC', op: '%M50.0' }, { t: 'B', k: 'TON', dt: '', dt2: '', inst: 'IEC_Timer_0_DB', pins: { PT: 'T#3s', ET: '' } }, { t: 'O', k: '=', op: '%Q0.1' }])];
  const rj = T.compileProject(pj); assert.ok(rj.ok, JSON.stringify(rj.errors));
  for (const [jump, what] of [[-239000000, 'vissza 239 s'], [60000000, 'előre 60 s']]) {
    const fw3 = startFw({ TPLC_CLOCK_JUMP: '800,' + jump });
    const L3 = fw3.link;
    await sleep(100);
    await L3.download(rj.image);
    await L3.run();
    const t0 = Date.now();
    await sleep(1500);
    const i3 = await L3.info();
    assert.strictEqual(i3.state, 'RUN', what + ': a CPU fut (' + i3.fault + ')');
    assert.ok(i3.clockJumps >= 1, what + ': az ugrás megszámolva (' + i3.clockJumps + ')');
    assert.ok(i3.cycleMaxUs < 100000, what + ': a max. ciklusidő valós (' + i3.cycleMaxUs + ' µs)');
    let [q] = await L3.read([{ area: 1, off: 0, len: 1 }]);
    assert.strictEqual(q[0] & 2, 0, what + ': a 3 s-os TON még nem futott le');
    await sleep(Math.max(0, 3700 - (Date.now() - t0)));
    [q] = await L3.read([{ area: 1, off: 0, len: 1 }]);
    assert.strictEqual(q[0] & 2, 2, what + ': a TON a valós 3 s után lefut');
    // diagnosztikai napló: indulás, RUN, az ugrás nyers értékekkel
    const lg = await L3.diagLog(0);
    const types = lg.recs.map((e) => e.type);
    assert.strictEqual(types[0], 1, 'első bejegyzés: indulás');
    assert.ok(lg.recs.some((e) => e.type === 2 && e.a === 1), 'állapotváltás RUN-ba a naplóban');
    const cj = lg.recs.find((e) => e.type === 3);
    assert.ok(cj, what + ': óraugrás a naplóban');
    assert.ok(Math.abs(((cj.d - cj.c) | 0) - jump) < 50000, what + ': az ugrás nagysága a naplóban: ' + ((cj.d - cj.c) | 0));
    const lg2 = await L3.diagLog(lg.seq); assert.strictEqual(lg2.recs.length, 0, 'folytatás a sorszámtól: nincs új');
    await L3.close(); await sleep(100);
  }
  console.log('  ok  rendszeróra-ugrás (vissza 239 s / előre 60 s): CPU RUN, TON pontos, ugrásszámláló');

  // Watchdog-újraindítás után nem indul magától RUN-ba (a kimenetek kikapcsolva maradnak)
  await (async () => {
    const fw3 = startFw({ TPLC_RESET: 'wdt' });
    const L3 = fw3.link;
    await sleep(100);
    let i3 = await L3.info();
    assert.strictEqual(i3.state, 'HIBA');
    assert.ok(/watchdog/.test(i3.fault), i3.fault);
    assert.ok(i3.bootReason >= 4 && i3.bootReason <= 7, 'C_INFO: az indulás oka watchdog (' + i3.bootReason + ')');
    await L3.run();
    i3 = await L3.info();
    assert.strictEqual(i3.state, 'RUN', 'RUN paranccsal újraindítható');
    console.log('  ok  watchdog-újraindítás után HIBA állapotban vár, RUN-nal indítható');
    await L3.close(); await sleep(100);
  })();
  // 0.2.6: remanens adatok – tápkimaradás (folyamat leállítása) után megmaradnak, a többi törlődik
  const fsR = fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-'));
  const startR = (env) => startFw(Object.assign({ TPLC_FS: fsR }, env || {}));
  const mkRetain = (extraVar) => {
    const pr = T.createProject(); pr.device.pins = []; pr.tags = [];
    pr.device.retainM = 4; pr.device.retainSaveS = 1;
    pr.blocks.push({ name: 'Tart', type: 'DB', number: 1, retain: true, vars: [{ name: 'Db', type: 'Int' }].concat(extraVar ? [{ name: 'Uj', type: 'Int' }] : []) });
    pr.blocks.push({ name: 'Fel', type: 'DB', number: 2, vars: [{ name: 'Db', type: 'Int' }] });
    // %I0.0 felfutó éle: MW2 (remanens), MW10 (nem remanens), "Tart".Db, "Fel".Db növelése
    pr.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'P', op: '%I0.0', mem: '' }, { t: 'P', branches: [
      { t: 'S', items: [{ t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': '%MW2' } }] },
      { t: 'S', items: [{ t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': '%MW10' } }] },
      { t: 'S', items: [{ t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': '"Tart".Db' } }] },
      { t: 'S', items: [{ t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': '"Fel".Db' } }] }] }])];
    const rr = T.compileProject(pr); assert.ok(rr.ok, JSON.stringify(rr.errors));
    return rr;
  };
  const rR = mkRetain(false);
  assert.strictEqual(rR.minFirmware, '0.2.6');
  assert.strictEqual(rR.retain.ranges.length, 2);
  const w16 = (b, o) => (b[o] << 8) | b[o + 1];
  const readAll = async (Lx, rr) => {
    const tb = rr.dbs.get('tart').vars.get('db').abs, fb = rr.dbs.get('fel').vars.get('db').abs;
    const [m, d] = await Lx.read([{ area: 2, off: 0, len: 12 }, { area: 6, off: 0, len: rr.dSize }]);
    return { mw2: w16(m, 2), mw10: w16(m, 10), tart: w16(d, tb), fel: w16(d, fb) };
  };
  let fr = startR(); let LR = fr.link; await sleep(100);
  await LR.download(rR.image); await LR.run();
  for (let i = 0; i < 5; i++) { await LR.writeBit(0, 0, 0, 1); await sleep(15); await LR.writeBit(0, 0, 0, 0); await sleep(15); }
  let v = await readAll(LR, rR);
  assert.deepStrictEqual(v, { mw2: 5, mw10: 5, tart: 5, fel: 5 });
  await sleep(1300);                          // a mentési időköz (1 s) letelik → flash-be ír
  fr.p.kill('SIGKILL'); await sleep(100);     // „tápkimaradás”: nincs STOP, nincs rendes leállás
  fr = startR(); LR = fr.link; await sleep(150);
  v = await readAll(LR, rR);
  assert.deepStrictEqual(v, { mw2: 5, mw10: 0, tart: 5, fel: 0 }, 'csak a remanens adatok maradtak meg');
  console.log('  ok  remanens adatok tápkimaradás után megmaradnak (MW2, "Tart"), a többi törlődik');
  // STOP azonnal ment (időköz nélkül)
  await LR.writeBit(0, 0, 0, 1); await sleep(15); await LR.writeBit(0, 0, 0, 0); await sleep(15);
  await LR.stop(); fr.p.kill('SIGKILL'); await sleep(100);
  fr = startR(); LR = fr.link; await sleep(150);
  v = await readAll(LR, rR);
  assert.strictEqual(v.mw2, 6); assert.strictEqual(v.tart, 6);
  console.log('  ok  STOP-kor azonnali mentés');
  // azonos elrendezésű újraletöltés: megmarad; megváltozott DB-elrendezés: a DB-t nem tölti vissza (M sem, más aláírás)
  await LR.download(rR.image);
  v = await readAll(LR, rR);
  assert.strictEqual(v.mw2, 6); assert.strictEqual(v.tart, 6);
  const rR2 = mkRetain(true);
  assert.notStrictEqual(rR2.retain.sig, rR.retain.sig);
  await LR.download(rR2.image);
  v = await readAll(LR, rR2);
  assert.strictEqual(v.tart, 0, 'megváltozott elrendezés: kezdőérték');
  console.log('  ok  letöltés: azonos elrendezésnél megmarad, megváltozottnál kezdőértékre áll');
  // MRES törli a remanens adatokat is
  await LR.download(rR.image); await LR.run();
  await LR.writeBit(0, 0, 0, 1); await sleep(15); await LR.writeBit(0, 0, 0, 0); await sleep(15);
  await LR.stop(); await LR.memReset();
  fr.p.kill('SIGKILL'); await sleep(100);
  fr = startR(); LR = fr.link; await sleep(150);
  v = await readAll(LR, rR);
  assert.deepStrictEqual(v, { mw2: 0, mw10: 0, tart: 0, fel: 0 });
  console.log('  ok  MRES a remanens adatokat is törli');
  await LR.close(); await sleep(100);
  // 0.16.2: az időközönkénti mentés a háttérben fut (itt 700 ms-ig tart), a ciklus közben megy; a STOP megvárja, majd a legfrissebb adatot menti
  fr = startR({ TPLC_RETAIN_MS: '700' }); LR = fr.link; await sleep(150);
  await LR.download(rR.image); await LR.run();
  const pulse = async () => { await LR.writeBit(0, 0, 0, 1); await sleep(15); await LR.writeBit(0, 0, 0, 0); await sleep(15); };
  const savedMw2 = () => { try { const b = fs.readFileSync(path.join(fsR, 'retain.bin')); return w16(b, 16 + 2); } catch (e) { return null; } };
  const bg = async () => (await LR.diagLog(0)).recs.filter((e) => e.type === 7 && e.b === 2);
  await sleep(1100); await pulse(); await sleep(50);
  const t0 = Date.now(); while (!(await bg()).length && Date.now() - t0 < 5000) await sleep(20);
  assert.ok((await bg()).length, 'a háttérmentés a naplóban (b = 2)');
  await pulse(); await sleep(600);            // a következő háttérmentés folyamatban
  v = await readAll(LR, rR); const before = v.mw2;
  await pulse(); v = await readAll(LR, rR);
  assert.strictEqual(v.mw2, before + 1, 'mentés közben is fut a ciklus');
  for (let i = 0; i < 4; i++) { await sleep(1000); await pulse(); }
  assert.ok((await bg()).length <= 3, 'a rendszeres háttérmentés nem tölti meg a naplót');   // első + esetleg új leghosszabb
  v = await readAll(LR, rR); const last = v.mw2;
  await LR.stop();
  assert.strictEqual(savedMw2(), last, 'a STOP utáni fájlban a legfrissebb érték van');
  fr.p.kill('SIGKILL'); await sleep(100);
  fr = startR(); LR = fr.link; await sleep(150);
  v = await readAll(LR, rR);
  assert.strictEqual(v.mw2, last); assert.strictEqual(v.tart, last);
  console.log('  ok  remanens mentés a háttérben: a ciklus fut, a STOP a legfrissebb adatot menti');
  await LR.close(); await sleep(100);

  // 0.2.6: bemeneti szűrés – rövid (2 ms-os) zavarimpulzusok 6,4 ms-os szűrővel nem jutnak át, szűrő nélkül igen
  const pulseTest = async (filter, highUs) => {
    const pf = T.createProject(); pf.tags = [];
    pf.device.pins = [{ addr: '%I0.0', kind: 'DI', gpio: 5, invert: false, pullup: false, filter, comment: '' }];
    pf.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'P', op: '%I0.0', mem: '' }, { t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': '%MW30' } }])];
    const rf = T.compileProject(pf); assert.ok(rf.ok, JSON.stringify(rf.errors));
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_GPIO_PULSE: '5,40000,' + highUs });
    await sleep(100);
    await f.link.download(rf.image); await f.link.run();
    await sleep(1000);   // 40 ms-os periódus → kb. 25 impulzus; terhelt gépen (CI) is bőven 8 fölött
    const [m] = await f.link.read([{ area: 2, off: 30, len: 2 }]);
    await f.link.close(); await sleep(50);
    return w16(m, 0);
  };
  const nNo = await pulseTest(0, 2000), nF = await pulseTest(6.4, 2000), nLong = await pulseTest(6.4, 20000);
  assert.ok(nNo >= 8, 'szűrő nélkül a 2 ms-os impulzusok átjutnak (' + nNo + ')');
  assert.strictEqual(nF, 0, '6,4 ms-os szűrővel a 2 ms-os impulzusok elnyelődnek');
  assert.ok(nLong >= 8, 'a 20 ms-os valódi jel átjut a szűrőn (' + nLong + ')');
  console.log(`  ok  bemeneti szűrés: 2 ms-os zavar szűrő nélkül ${nNo}×, 6,4 ms-os szűrővel 0×; 20 ms-os jel: ${nLong}×`);

  // 0.13.0: megszakítás-OB-k – ciklikus (OB30, 10 ms), hardveres (OB40, a láb felfutó élére, a ciklusok közti várakozásban is),
  // időhiba (OB80: a ciklusidő első túllépésénél a CPU RUN-ban marad)
  await (async () => {
    const pi = T.createProject(); pi.tags = [];
    pi.device.minCycleMs = 50;
    pi.device.pins = [{ addr: '%I0.0', kind: 'DI', gpio: 5, invert: false, pullup: false, filter: 0, hwRise: 40, comment: '' }];
    const ob = (name, number, nets, x) => Object.assign({ id: T.newId(), name, type: 'OB', number, lang: 'LAD', iface: {}, networks: nets.map((n) => T.newNetwork(n)) }, x || {});
    const inc = (a) => [{ t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': a } }];
    pi.blocks.push(ob('Cyc', 30, [inc('%MW60')], { cyclic: { cycleMs: 10, phaseMs: 0 } }), ob('Hw', 40, [inc('%MW62')]), ob('Terr', 80, [inc('%MW64')]));
    pi.blocks[0].networks = [T.newNetwork(inc('%MW66'))];
    const ri = T.compileProject(pi); assert.ok(ri.ok, JSON.stringify(ri.errors)); assert.strictEqual(ri.minFirmware, '0.13.0');
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_GPIO_PULSE: '5,40000,20000' });
    await sleep(100);
    await f.link.download(ri.image); await f.link.run();
    await sleep(1000);
    const [m] = await f.link.read([{ area: 2, off: 60, len: 8 }]);
    const cyc = w16(m, 0), hw = w16(m, 2), main = w16(m, 6);
    assert.ok(cyc >= 50 && cyc > main * 2, `OB30 10 ms-onként (a 50 ms-os főciklusnál sűrűbben): ${cyc} / OB1 ${main}`);
    assert.ok(hw >= 8 && hw <= 30, 'OB40 a 40 ms-os impulzusok felfutó élére: ' + hw);
    assert.strictEqual(w16(m, 4), 0, 'nincs időhiba');
    await f.link.close(); await sleep(50);
    { // szabadon futó ciklus, 64 lépésnél rövidebb program: a hardveres OB akkor is fut (0.18.0)
      pi.device.minCycleMs = 0; const rs = T.compileProject(pi); pi.device.minCycleMs = 50; assert.ok(rs.ok);
      const g = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_GPIO_PULSE: '5,40000,20000' });
      await sleep(100); await g.link.download(rs.image); await g.link.run(); await sleep(1000);
      const h0 = w16((await g.link.read([{ area: 2, off: 62, len: 2 }]))[0], 0);
      assert.ok(h0 >= 8 && h0 <= 30, 'OB40 szabadon futó, rövid programnál: ' + h0);
      await g.link.close(); await sleep(50);
    }
    const f2 = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_SCAN_EXTRA_US: '200000' });
    await sleep(100);
    await f2.link.download(ri.image); await f2.link.run();
    await sleep(700);
    const i2 = await f2.link.info();
    const [m2] = await f2.link.read([{ area: 2, off: 64, len: 2 }]);
    assert.strictEqual(i2.state, 'RUN', 'OB80 mellett a 200 ms-os ciklus nem állítja le a CPU-t: ' + i2.fault);
    assert.ok(w16(m2, 0) >= 1, 'OB80 lefutott: ' + w16(m2, 0));
    assert.ok((await f2.link.diagLog(0)).recs.some((e) => e.type === 4 && e.a === 2), 'az időhiba a naplóban');
    await f2.link.close(); await sleep(50);
    console.log(`  ok  megszakítás-OB-k: OB30 ${cyc}×, OB40 ${hw}× (1 s), OB80 időhibánál RUN marad`);
  })();

  // 0.2.7: ADS1115 külső analóg bemenet (I2C), 0–10 V → 0..27648; nem válaszoló modul → 32767
  await (async () => {
    const pa = T.createProject(); pa.tags = []; pa.blocks[0].networks = [];
    pa.device.pins = [
      { addr: '%IW10', kind: 'AIX', ads: 0x48, ch: 0 }, { addr: '%IW12', kind: 'AIX', ads: 0x48, ch: 1 },
      { addr: '%IW14', kind: 'AIX', ads: 0x48, ch: 2 }, { addr: '%IW16', kind: 'AIX', ads: 0x48, ch: 3, gain: 102, offsetMv: 50 },
      { addr: '%IW18', kind: 'AIX', ads: 0x49, ch: 0 }];
    pa.device.retainM = 0;
    const ra = T.compileProject(pa); assert.ok(ra.ok, JSON.stringify(ra.errors));
    assert.strictEqual(ra.minFirmware, '0.2.7');
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_ADS_V: '10,5,0,5' });
    await sleep(100);
    await f.link.download(ra.image); await f.link.run();
    await sleep(150);                         // 5 csatorna × kb. 6 ms
    const [iw] = await f.link.read([{ area: 0, off: 10, len: 10 }]);
    const s16 = (o) => ((iw[o] << 8) | iw[o + 1]) << 16 >> 16;
    const v = [s16(0), s16(2), s16(4), s16(6), s16(8)];
    assert.ok(Math.abs(v[0] - 27648) <= 3, '10 V → 27648 (' + v[0] + ')');
    assert.ok(Math.abs(v[1] - 13824) <= 3, '5 V → 13824 (' + v[1] + ')');
    assert.strictEqual(v[2], 0, '0 V → 0');
    const exp = Math.round((5 * 1.02 + 0.05) / 10 * 27648);
    assert.ok(Math.abs(v[3] - exp) <= 3, 'kalibráció: 5 V × 102 % + 50 mV → ' + exp + ' (' + v[3] + ')');
    assert.strictEqual(v[4], 32767, 'nem válaszoló modul (0x49) → 32767');
    // STOP-ban is frissül (megfigyeléshez)
    await f.link.stop(); await sleep(60);
    const [iw2] = await f.link.read([{ area: 0, off: 10, len: 2 }]);
    assert.ok(Math.abs(((iw2[0] << 8) | iw2[1]) - 27648) <= 3);
    console.log('  ok  ADS1115 0–10 V: ' + v.join(', ') + ' (10 V, 5 V, 0 V, kalibrált 5 V, hiányzó modul)');
    await f.link.close(); await sleep(50);
  })();

  // 0.3.9: Modbus RTU master – XY-MD02-szerű érzékelők a szimulált RS485-buszon (tests/fw_sim/HardwareSerial1.h)
  for (const echo of ['0', '1']) await (async () => {
    const pm = T.createProject();
    pm.device.pins = pm.device.pins.filter((p) => +p.gpio !== 6 && +p.gpio !== 7);
    pm.device.modbus = Object.assign(T.modbusDefaults(pm.device.profile), { enabled: true, items: [
      { slave: 1, fc: 4, reg: 1, qty: 2, addr: '%IW20', status: '%IB40', periodMs: 100 },
      { slave: 2, fc: 4, reg: 1, qty: 2, addr: '%IW24', status: '%IB41', periodMs: 100 },
      { slave: 9, fc: 4, reg: 1, qty: 2, addr: '%IW28', status: '%IB42', periodMs: 100 },        // nincs ilyen eszköz
      { slave: 1, fc: 4, reg: 7, qty: 1, addr: '%IW32', status: '%IB43', periodMs: 100 },        // nincs ilyen regiszter
      { slave: 2, fc: 6, reg: 0x0102, addr: '%QW10', status: '%IB44', periodMs: 1000 },          // írás (baud-regiszter)
      { slave: 2, fc: 3, reg: 0x0102, qty: 1, addr: '%IW34', status: '%IB45', periodMs: 100 },   // visszaolvasás
    ] });
    pm.tags = [{ name: 'Baud', type: 'Int', addr: '%QW10' }];
    pm.blocks[0].networks = [T.newNetwork([{ t: 'B', k: 'MOVE', dt: 'Int', pins: { IN: '4800', OUT1: '"Baud"' } }])];
    const rm = T.compileProject(pm); assert.ok(rm.ok, JSON.stringify(rm.errors));
    assert.strictEqual(rm.minFirmware, '0.3.9');
    const hdr = T.readImageHeader(rm.image);
    assert.strictEqual(hdr.modbus.items.length, 6); assert.strictEqual(hdr.modbus.de, 0xFF); assert.strictEqual(hdr.modbus.baud, 9600);
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_MB_SIM: '1:23.5,45.2;2:-20.5,80', TPLC_MB_ECHO: echo });
    await sleep(100);
    await f.link.download(rm.image);
    await sleep(400);
    // STOP-ban olvas, de nem ír
    let [ib] = await f.link.read([{ area: 0, off: 20, len: 26 }]);
    const s16 = (b, o) => ((b[o] << 8) | b[o + 1]) << 16 >> 16;
    assert.deepStrictEqual([s16(ib, 0), s16(ib, 2), s16(ib, 4), s16(ib, 6)], [235, 452, -205, 800], 'hőmérséklet/pára ×10 (előjeles)');
    assert.strictEqual(ib[20], 0); assert.strictEqual(ib[21], 0);
    assert.strictEqual(ib[22], 1, 'nem létező slave → időtúllépés');
    assert.strictEqual(ib[23], 0x82, 'nem létező regiszter → 02-es kivétel');
    assert.strictEqual(ib[24], 0xFF, 'STOP-ban nincs írás');
    assert.strictEqual(s16(ib, 14), 9600);
    await f.link.run();
    await sleep(500);
    [ib] = await f.link.read([{ area: 0, off: 20, len: 26 }]);
    assert.strictEqual(ib[24], 0, 'írás (06) rendben'); assert.strictEqual(s16(ib, 14), 4800, 'a kiírt érték visszaolvasva');
    const info = await f.link.info();
    assert.ok(info.modbus && info.modbus.items === 6 && info.modbus.ok > 8, JSON.stringify(info.modbus));
    assert.ok(info.modbus.timeouts >= 1 && info.modbus.exc >= 1 && info.modbus.bad === 0, JSON.stringify(info.modbus));
    // a program futása közben is: ciklusidő nem nő meg (a lekérdezés nem blokkol)
    // a néma eszköz (slave 9) 3 időtúllépés után ritkábban kerül sorra → a többi tétel gyorsan frissül
    const ok1 = info.modbus.ok; await sleep(600); const info2 = await f.link.info();
    assert.ok(info2.modbus.ok - ok1 >= 12, 'a néma eszköz nem fogja vissza a többit: ' + (info2.modbus.ok - ok1) + ' sikeres kérés 600 ms alatt');
    assert.ok(info2.modbus.timeouts <= 4, 'időtúllépések: ' + info2.modbus.timeouts);
    assert.ok(info.cycleMaxUs < 50000, 'max. ciklusidő ' + info.cycleMaxUs + ' µs');
    console.log(`  ok  Modbus RTU (visszhang: ${echo === '1' ? 'van' : 'nincs'}): 23,5 °C / 45,2 %, -20,5 °C / 80 %, időtúllépés, kivétel, írás + visszaolvasás; ${info.modbus.ok} sikeres kérés`);
    await f.link.close(); await sleep(50);
  })();
  await (async () => {   // hibás CRC → 2-es állapot, az utolsó jó érték nem íródik felül hibás adattal
    const pm = T.createProject();
    pm.device.pins = pm.device.pins.filter((p) => +p.gpio !== 6 && +p.gpio !== 7);
    pm.device.modbus = Object.assign(T.modbusDefaults(pm.device.profile), { enabled: true, items: [{ slave: 1, fc: 4, reg: 1, qty: 2, addr: '%IW20', status: '%IB40', periodMs: 100 }] });
    const rm = T.compileProject(pm); assert.ok(rm.ok, JSON.stringify(rm.errors));
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_MB_SIM: '1:23.5,45.2', TPLC_MB_BADCRC: '1' });
    await sleep(100); await f.link.download(rm.image); await sleep(300);
    const [ib] = await f.link.read([{ area: 0, off: 20, len: 21 }]);
    assert.strictEqual(ib[20], 2, 'hibás CRC → 2'); assert.strictEqual(ib[0] | ib[1], 0, 'hibás keretből nincs adat');
    console.log('  ok  Modbus RTU: hibás CRC → állapot 2, az adat nem frissül');
    await f.link.close(); await sleep(50);
  })();

  // fw 0.4.0: új utasítások a valódi (C++) VM-en – CALCULATE, 10 bemenetű MUX (13 operandus), SIN, RE_TRIGR, STP → STOP
  await (async () => {
    const p2 = T.createProject(); p2.device.pins = []; p2.tags = [];
    const B = (k, pins, x) => Object.assign({ t: 'B', k, dt: T.BOX[k].dt || '', dt2: T.BOX[k].dt2 || '', inst: '', pins }, x || {});
    const mux = { K: '7', OUT: '%MW4' }; for (let i = 0; i < 10; i++) mux['IN' + i] = String(100 + i);
    p2.blocks[0].networks = [
      T.newNetwork([B('CALCULATE', { IN1: '6', IN2: '7', OUT: '%MW0' }, { n: 2, expr: '(IN1 + IN2) * 3 - IN2 MOD 4' })]),
      T.newNetwork([B('MUX', mux, { n: 10 })]),
      T.newNetwork([B('SIN', { IN: '0.5', OUT: '%MD8' })]),
      T.newNetwork([B('RE_TRIGR', {})]),
      T.newNetwork([{ t: 'C', k: 'NO', op: '%I0.2' }, B('STP', {})]),
    ];
    const r2 = T.compileProject(p2); assert.ok(r2.ok, JSON.stringify(r2.errors)); assert.strictEqual(r2.minFirmware, '0.4.0');
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')) });
    await sleep(100); await f.link.download(r2.image); await f.link.run(); await sleep(150);
    const [m] = await f.link.read([{ area: T.AREA.M, off: 0, len: 12 }]);
    assert.strictEqual((m[0] << 8) | m[1], 36, 'CALCULATE (6+7)*3 - 7 MOD 4');
    assert.strictEqual((m[4] << 8) | m[5], 107, 'MUX K=7');
    assert.ok(Math.abs(Buffer.from(m.slice(8, 12)).readFloatBE(0) - Math.sin(0.5)) < 1e-6, 'SIN');
    assert.strictEqual((await f.link.info()).state, 'RUN');
    await f.link.writeBit(0, 0, 2, 1); await sleep(100);
    assert.strictEqual((await f.link.info()).state, 'STOP', 'STP utasítás → STOP');
    console.log('  ok  fw 0.4.0: CALCULATE, 13 operandusú MUX, SIN, RE_TRIGR; STP → STOP');
    await f.link.close(); await sleep(50);
  })();

  // fw 0.4.2: HMI-panel RS485-ön – a PLC a master (mint az IO controller), a panel slave; ciklikus adatcsere a HMI-változókkal
  for (const mode of ['ok', 'mismatch']) await (async () => {
    const sol = T.createSolution('Panel'); const plc = T.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
    plc.tags.push({ name: 'Start', type: 'Bool', addr: '%M0.0' }, { name: 'Ertek', type: 'Int', addr: '%MW2' }, { name: 'Masolat', type: 'Int', addr: '%MW4' });
    plc.blocks[0].networks = [T.newNetwork([{ t: 'B', k: 'MOVE', dt: 'Int', pins: { IN: '1234', OUT1: '"Ertek"' } }])];
    // a PLC webes HMI-je mást mutat – a panelnek saját HMI-je van (Studio 0.5.13, fw 0.4.3), a változótábláját a programkép viszi
    plc.tags.push({ name: 'Mas', type: 'Int', addr: '%MW8' });
    T.normalizeHmi(plc);
    plc.hmi.screens[0].objects.push({ id: 'w', type: 'input', x: 0, y: 0, w: 100, h: 50, tag: '"Mas"' });
    const pn = T.createPanel(sol); pn.master = plc.id; pn.slave = 10; pn.periodMs = 100; sol.devices.push(pn);
    pn.hmi.screens[0].objects.push({ id: 'a', type: 'button', x: 0, y: 0, w: 100, h: 50, tag: '"Start"', mode: 'push' },
      { id: 'b', type: 'value', x: 0, y: 60, w: 100, h: 50, tag: '"Ertek"' }, { id: 'c', type: 'input', x: 0, y: 120, w: 100, h: 50, tag: '"Masolat"' });
    T.normalizeSolution(sol); T.autoAddrs(sol, plc);
    const rc = T.compileProject(plc, T.plcContext(sol, plc)); assert.ok(rc.ok, JSON.stringify(rc.errors));
    assert.strictEqual(rc.minFirmware, '0.8.0');
    assert.strictEqual(T.readImageHeader(rc.image).panelTabs.length, 1);
    const pc = T.compilePanel(sol, pn, rc); assert.ok(pc.ok, JSON.stringify(pc.errors));
    assert.deepStrictEqual(pc.project.tags.map((t) => [t.reg, t.n, t.w]), [[0, 1, true], [1, 1, false], [2, 1, true]]);
    const sig = mode === 'ok' ? pc.project.sig : (pc.project.sig ^ 1) >>> 0;
    // a panel indításkor „megnyomja” a Start gombot (0. változó := 1), és a kapott Ertek-et (1. regiszter) visszaírja a Masolat-ba (2.)
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_PANEL_SIM: `10:3:${pc.project.regs}:${sig.toString(16)}`, TPLC_PANEL_CMD: '0:1:0001', TPLC_PANEL_LOOP: '1:1:2' });
    await sleep(100);
    await f.link.download(rc.image);
    // a webes HMI változótáblája (más változók) nem zavarja a panelt
    await f.link.uploadFile(T.HMI_FILE.TAGS, T.compileHmi(plc, rc).tagsBin);
    await f.link.run();
    await sleep(900);
    const [ib, mb] = await f.link.read([{ area: 0, off: 40, len: 1 }, { area: 2, off: 0, len: 6 }]);
    const s16 = (b, o) => ((b[o] << 8) | b[o + 1]) << 16 >> 16;
    if (mode === 'ok') {
      assert.strictEqual(ib[0], 0, 'panel állapota: rendben');
      assert.strictEqual(mb[0] & 1, 1, 'a panel írása (Start) a PLC-ben');
      assert.strictEqual(s16(mb, 2), 1234);
      assert.strictEqual(s16(mb, 4), 1234, 'PLC → panel → PLC: a panel a kapott értéket írta vissza');
      const info = await f.link.info();
      assert.ok(info.modbus && info.modbus.items === 1 && info.modbus.ok >= 6, JSON.stringify(info.modbus));
      console.log(`  ok  HMI-panel RS485-ön: ciklikus adatcsere, kezelői írás a ciklushatáron, ${info.modbus.ok} sikeres keret`);
    } else {
      assert.strictEqual(ib[0], 3, 'eltérő HMI-terv: állapot 3');
      assert.strictEqual(mb[0] & 1, 0, 'eltérő tervnél a panel nem írhat');
      assert.strictEqual(s16(mb, 4), 0);
      console.log('  ok  HMI-panel eltérő HMI-tervvel: állapot 3, nincs írás');
    }
    await f.link.close(); await sleep(50);
  })();
  // fw 0.4.1: tömbök változó indexszel (OP_IDX) a valódi (C++) VM-en; MOVE_BLK tömbhatár; tartományon kívüli index → HIBA
  await (async () => {
    const p3 = T.createProject(); p3.device.pins = []; p3.tags = [{ name: 'Ix', type: 'Int', addr: '%MW20' }];
    p3.blocks.push({ name: 'Adat', type: 'DB', number: 1, vars: [{ name: 'A', type: 'Array[1..5] of Int', start: '10; 20; 30; 40; 50' }, { name: 'B', type: 'Array[0..7] of Int' }] });
    const B = (k, pins, x) => Object.assign({ t: 'B', k, dt: 'Int', dt2: '', inst: '', pins }, x || {});
    p3.blocks[0].networks = [
      T.newNetwork([B('MOVE', { IN: '"Adat".A["Ix"]', OUT1: '%MW0' })]),
      T.newNetwork([B('MOVE_BLK', { IN: '"Adat".A["Ix"]', COUNT: '3', OUT: '"Adat".B[1]' }), { t: 'O', k: '=', op: '%M4.0' }]),
    ];
    const r3 = T.compileProject(p3); assert.ok(r3.ok, JSON.stringify(r3.errors)); assert.strictEqual(r3.minFirmware, '0.4.1');
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')) });
    await sleep(100); await f.link.write(T.AREA.M, 20, [0, 2]); await f.link.download(r3.image); await f.link.write(T.AREA.M, 20, [0, 2]); await f.link.run(); await sleep(100);
    let [m] = await f.link.read([{ area: T.AREA.M, off: 0, len: 6 }]);
    assert.strictEqual((m[0] << 8) | m[1], 20, 'A[2] = 20');
    assert.strictEqual(m[4] & 1, 1, 'MOVE_BLK A[2..4] → B[1..3]: ENO 1');
    let [d] = await f.link.read([{ area: T.AREA.D, off: 10, len: 8 }]);
    assert.deepStrictEqual(Array.from(d), [0, 0, 0, 20, 0, 30, 0, 40], 'B[0..3]');
    await f.link.write(T.AREA.M, 20, [0, 4]); await sleep(80);
    [m] = await f.link.read([{ area: T.AREA.M, off: 0, len: 6 }]);
    assert.strictEqual((m[0] << 8) | m[1], 40, 'A[4] = 40');
    assert.strictEqual(m[4] & 1, 0, 'MOVE_BLK A[4..6] kilógna → ENO 0');
    await f.link.write(T.AREA.M, 20, [0, 6]); await sleep(80);
    const inf = await f.link.info();
    assert.strictEqual(inf.state, 'RUN', 'A[6]: a CPU RUN-ban marad');
    [m] = await f.link.read([{ area: T.AREA.M, off: 0, len: 6 }]);
    assert.strictEqual((m[0] << 8) | m[1], 40, 'A[6]: a MOVE nem hajtódott végre');
    const log = await f.link.diagLog(0);
    assert.ok(log.recs.some((e) => e.type === 14 && (e.c | 0) === 6 && ((e.b << 16) >> 16) === 1 && (e.d >> 16) === 5), 'napló: tömbindex-hiba (6, 1..5)');
    console.log('  ok  fw 0.4.1: tömbelem változó indexszel, MOVE_BLK tömbhatár; tartományon kívüli index: RUN marad, napló');
    await f.link.close(); await sleep(50);
  })();

  // Studio 0.5.4: hálózati eszköz skálázott adatpontjai – a valódi (C++) VM az OB1 elején számolja a valós értéket
  await (async () => {
    const sol = T.createSolution('S'); const plc = T.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
    const d1 = T.createFieldDevice(sol, T.BUILTIN_TDD[0]); d1.master = plc.id; sol.devices.push(d1); T.assignFieldAddrs(sol, plc, d1);
    const d2 = T.createFieldDevice(sol, T.BUILTIN_TDD[0]); d2.master = plc.id; d2.slave = 2; sol.devices.push(d2); T.assignFieldAddrs(sol, plc, d2);
    d2.scaling = { Homerseklet: { on: true, mul: 0.1, off: 1.5 }, Paratartalom: { on: false } }; T.assignFieldAddrs(sol, plc, d2);
    assert.deepStrictEqual([d1.scaleAddr, d2.scaleAddr], ['%MD0', '%MD8']);
    const rs = T.compileProject(plc, T.plcContext(sol, plc)); assert.ok(rs.ok, JSON.stringify(rs.errors));
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_MB_SIM: '1:23.5,45.2;2:-20.5,80' });
    await sleep(100); await f.link.download(rs.image); await f.link.run(); await sleep(500);
    const [mb] = await f.link.read([{ area: T.AREA.M, off: 0, len: 16 }]);
    const fl = (o) => Buffer.from(mb.slice(o, o + 4)).readFloatBE(0);
    const near = (a, b) => Math.abs(a - b) < 1e-4;
    assert.ok(near(fl(0), 23.5) && near(fl(4), 45.2), `XY-MD02 #1: ${fl(0)} °C, ${fl(4)} %`);
    assert.ok(near(fl(8), -19), `XY-MD02 #2: −20,5 + 1,5 = ${fl(8)}`);
    assert.strictEqual(fl(12), 0, 'kikapcsolt skálázás → nincs érték');
    console.log('  ok  Modbus: skálázott valós értékek a %MD-ben (firmware-VM)');
    await f.link.close(); await sleep(50);
  })();

  // fw 0.5.0: TáltosBus – a PLC mint master egy másik PLC-hez (a buszon a szimulált társ-PLC, tmb::Server), PUT/GET RS485-ön
  await (async () => {
    const sol = T.createSolution('S');
    const a = T.createPlc('taltos-c6c', 'PLC_1'), b = T.createPlc('taltos-c6c', 'PLC_2');
    sol.devices.push(a, b);
    b.device.mbServer = { tcp: false, rtu: true, unit: 5, putget: true, wdMs: 0, statusAddr: '', areas: [{ name: 'Ki', dir: 'out', words: 4, addr: '%MW0' }, { name: 'Be', dir: 'in', words: 4, addr: '%MW8' }] };
    b.device.mbLink = { master: a.id, conn: 'rtu', periodMs: 50 };
    T.normalizeSolution(sol); T.assignLinkAddrs(sol, a, b);
    const L = b.device.mbLink;
    a.device.conns = [{ id: 1, name: 'K1', conn: 'rtu', partner: b.id }];
    a.blocks[0].networks = [
      T.newNetwork([{ t: 'C', k: 'NO', op: '%M0.0' }, { t: 'B', k: 'PUT', inst: 'P1', pins: { ID: '1', ADDR_1: 'P#M20.0 BYTE 4', SD_1: 'P#M60.0 BYTE 4', STATUS: '%MW2' } }, { t: 'O', k: 'S', op: '%M1.0' }]),
      T.newNetwork([{ t: 'C', k: 'NO', op: '%M0.1' }, { t: 'B', k: 'GET', inst: 'G1', pins: { ID: '1', ADDR_1: 'P#M8.0 BYTE 16', RD_1: 'P#M40.0 BYTE 16', STATUS: '%MW4' } }, { t: 'O', k: '=', op: '%M1.1' }]),
      T.newNetwork([{ t: 'C', k: 'NO', op: '%M0.2' }, { t: 'B', k: 'GET', inst: 'G2', pins: { ID: '1', ADDR_1: 'P#DB9.DBX0.0 BYTE 2', RD_1: 'P#M70.0 BYTE 2', STATUS: '%MW6', ERROR: '%M1.2' } }]),
      // a STATUS (TIA szerint) csak egy ciklusig érvényes: ERROR = 1-nél eltesszük
      T.newNetwork([{ t: 'C', k: 'NO', op: '%M1.2' }, { t: 'B', k: 'MOVE', pins: { IN: '%MW6', OUT1: '%MW76' } }]),
    ];
    const ra = T.compileProject(a, T.plcContext(sol, a)); assert.ok(ra.ok, JSON.stringify(ra.errors));
    assert.strictEqual(ra.minFirmware, '0.9.0');
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_MBS_PEER: '5' });
    await sleep(100); await f.link.download(ra.image); await sleep(400);
    const ia = +/\d+/.exec(L.iAddr)[0], qa = +/\d+/.exec(L.qAddr)[0], sa = +/\d+/.exec(L.statusAddr)[0];
    let [ib] = await f.link.read([{ area: 0, off: ia, len: 8 }]);
    assert.deepStrictEqual(Array.from(ib), [1, 2, 3, 4, 5, 6, 7, 8], 'a slave kiadott területe a master %IW-jében (STOP-ban is)');
    let [st] = await f.link.read([{ area: 0, off: sa, len: 1 }]); assert.strictEqual(st[0], 0, 'kapcsolat állapota rendben');
    await f.link.run();
    await f.link.write(1, qa, [0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88]);
    await f.link.write(2, 60, [0xDE, 0xAD, 0xBE, 0xEF]);
    await f.link.writeBit(2, 0, 0, 1); await sleep(300);
    await f.link.writeBit(2, 0, 1, 1); await f.link.writeBit(2, 0, 2, 1); await sleep(400);
    const [m] = await f.link.read([{ area: 2, off: 0, len: 80 }]);
    assert.strictEqual((m[2] << 8) | m[3], 0, 'PUT STATUS 0'); assert.strictEqual(m[1] & 1, 1, 'PUT DONE (S tekercs tartja)');
    assert.strictEqual((m[4] << 8) | m[5], 0, 'GET STATUS 0');
    assert.deepStrictEqual(Array.from(m.slice(40, 48)), [0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88], 'a master Q-képe a slave fogadott területén (M8..15)');
    assert.deepStrictEqual(Array.from(m.slice(52, 56)), [0xDE, 0xAD, 0xBE, 0xEF], 'PUT → a slave M20..23, GET-tel visszaolvasva');
    assert.strictEqual((m[76] << 8) | m[77], 8, 'nem létező DB → STATUS 8 (hozzáférési hiba a partnernél, TIA V20)');
    const inf = await f.link.info();
    assert.ok(inf.comm && inf.comm.pgOk >= 2 && inf.comm.pgErr >= 1, JSON.stringify(inf.comm));
    console.log(`  ok  TáltosBus: PLC–PLC ciklikus adatcsere (8 bájt ki/be), PUT/GET RS485-ön, hibás cím → 8; ${inf.comm.pgOk} sikeres PUT/GET`);
    await f.link.close(); await sleep(50);
  })();

  // fw 0.5.0: TáltosBus-eszköz – a PLC a slave (Modbus RTU szerver az átadási területekkel, PUT/GET engedéllyel)
  await (async () => {
    const p = T.createPlc('taltos-c6c', 'PLC_2');
    p.device.mbServer = { tcp: false, rtu: true, unit: 5, putget: true, wdMs: 500, statusAddr: '%IB44', areas: [{ name: 'Ki', dir: 'out', words: 2, addr: '%MW100' }, { name: 'Be', dir: 'in', words: 2, addr: '%MW200' }] };
    const r = T.compileProject(p); assert.ok(r.ok, JSON.stringify(r.errors));
    const hb = T.readImageHeader(r.image); assert.ok(hb.mbServer && hb.mbServer.unit === 5 && hb.mbServer.wins.length === 2, JSON.stringify(hb.mbServer));
    const reqs = ['0510000200020412345678', '050300000004', '0541020000006402', '0542020000009602aabb', '050300090001', '070300000001', '050600000001', '05410200000000de', '05410200000000df', '05419200000064' + '01', '05429200000096' + '0100'];   // 0x92 = bit 1, M; GET M100.1, PUT M150.1 := 0   // fw 0.9.1: 222 bájtos GET, 223 → 03
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_MBS_REQ: reqs.join(';') });
    let err = ''; f.p.stderr.on('data', (d) => { err += d; });
    await sleep(100); await f.link.download(r.image);
    await f.link.write(2, 100, [0xAB, 0xCD, 0x00, 0x01]);
    await sleep(1200);
    const tx = err.split('\n').filter((l) => l.startsWith('MBSTX ')).map((l) => l.slice(6, -4));   // CRC nélkül
    assert.deepStrictEqual(tx, ['051000020002', '050308abcd00011234' + '5678', '054102abcd', '0542020000009602', '058302', '058602', '0541de' + '00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000abcd000100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000aabb00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000012345678000000000000000000000000000000000000', '05c103', '05410101', '05429200000096' + '01'], tx.join(' '));
    const [m] = await f.link.read([{ area: 2, off: 150, len: 2 }, { area: 2, off: 200, len: 4 }].slice(0, 1));
    assert.deepStrictEqual(Array.from(m), [0xA8, 0xBB], 'PUT a %MW150-be, majd a bites PUT a M150.1-et 0-ra');
    const [ib] = await f.link.read([{ area: 0, off: 44, len: 1 }]); assert.strictEqual(ib[0], 0, 'a master a felügyeleti időn belül kérdezett');
    await sleep(700);
    const [ib2] = await f.link.read([{ area: 0, off: 44, len: 1 }]); assert.strictEqual(ib2[0], 1, 'felügyeleti idő lejárt → 1');
    const inf = await f.link.info();
    assert.ok(inf.comm.server.flags === 7 && inf.comm.server.requests === 10 && inf.comm.server.exc === 3 && inf.comm.server.putget === 5, JSON.stringify(inf.comm));
    console.log('  ok  TáltosBus-eszköz: 03/16 az átadási területeken, GET/PUT (222 bájtos GET is), kivételek (02, 06 írásvédett, 03 túl hosszú), más cím néma, felügyeleti idő');
    await f.link.close(); await sleep(50);
  })();

  // 0.3.0: hálózati HMI – a biztonsági logika a firmware magján (tplc_net.h), szimulált HTTP-kérésekkel
  await (async () => {
    const H = require('../app/src/hmi.js');
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')) });
    const L2 = f.link;
    await sleep(100);
    const http = (m, pth, tok, body) => L2.netSim(m, pth, tok, body);
    let ni = await L2.netInfo();
    assert.strictEqual(ni.users, 0); assert.strictEqual(ni.hmi, false); assert.strictEqual(ni.wifi, false);
    assert.ok((await http('G', '/api/hello')).body.startsWith('TaltosPLC\n0\n0\n0\ntaltosplc\nSIM-C6\n'), 'hello: azonosító sorok (fw 0.6.1)');
    assert.strictEqual((await http('P', '/api/nonce', '', 'admin')).code, 403, 'felhasználó nélkül tiltott');
    assert.strictEqual((await http('G', '/')).body.indexOf('Nincs HMI') >= 0, true);
    // program: HmiStart (M10.0) → Motor (Q0.0); Alapjel (MW20)
    const pr = T.createProject(); pr.device.pins = [];
    pr.tags = [{ name: 'HmiStart', type: 'Bool', addr: '%M10.0' }, { name: 'Motor', type: 'Bool', addr: '%Q0.0' }, { name: 'Alapjel', type: 'Int', addr: '%MW20' }];
    pr.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '"HmiStart"' }, { t: 'O', k: '=', op: '"Motor"' }])];
    pr.hmi = { name: 'HMI_1' }; T.normalizeHmi(pr);
    pr.hmi.screens[0].objects = [
      { id: 'o1', type: 'button', x: 10, y: 10, w: 120, h: 50, tag: '"HmiStart"', mode: 'toggle', text: 'Start' },
      { id: 'o2', type: 'lamp', x: 150, y: 10, w: 50, h: 50, tag: '"Motor"' },
      { id: 'o3', type: 'input', x: 10, y: 80, w: 160, h: 48, tag: '"Alapjel"' },
    ];
    const rc = T.compileProject(pr); assert.ok(rc.ok, JSON.stringify(rc.errors));
    const hm = T.compileHmi(pr, rc); assert.ok(hm.ok, JSON.stringify(hm.errors));
    assert.deepStrictEqual(hm.tags.map((t) => [t.name, t.w]), [['"HmiStart"', true], ['"Motor"', false], ['"Alapjel"', true]]);
    await L2.download(rc.image); await L2.run();
    await L2.uploadFile(T.HMI_FILE.TAGS, hm.tagsBin);
    await L2.uploadFile(T.HMI_FILE.JSON, new TextEncoder().encode(hm.json));
    await L2.uploadFile(T.HMI_FILE.PAGE, new Uint8Array(3000).fill(65));
    // sérült feltöltés: rossz CRC → elutasítva, a régi fájl marad
    await assert.rejects(async () => {
      await L2.simple(T.CMD.FILE_BEGIN, [2, 6, 0, 0, 0]);
      await L2.simple(T.CMD.FILE_DATA, [0, 0, 0, 0, 0x48, 0x54, 0x47, 0x31, 0, 0]);
      await L2.simple(T.CMD.FILE_END, [1, 2, 3, 4]);
    });
    await assert.rejects(() => L2.simple(T.CMD.FILE_BEGIN, [3, 0, 0, 0x10, 0]), 'túl nagy fájl');
    // felhasználók: a PLC csak sót + hash-t kap
    const mk = (name, pw, role) => { const salt = H.hex(Uint8Array.from({ length: 16 }, (_, i) => (i * 37 + name.length) & 255)); return { name, saltHex: salt, hashHex: H.passHash(salt, pw), role }; };
    { // azonos nevek: a JS-kódoló sem engedi, de a PLC maga is elutasítja (kézzel összerakott bájtok)
      const one = T.encodeUsers([mk('a', 'x', 1)]), dup = new Uint8Array(5 + 2 * 65);
      dup.set(one); dup[4] = 2; dup.set(one.subarray(5), 70);
      await assert.rejects(() => L2.usersSet(dup), 'azonos nevek');
    }
    await L2.usersSet(T.encodeUsers([mk('mernok', 'Titok123', 3), mk('nezo', 'csaknez', 1)]));
    ni = await L2.netInfo();
    assert.strictEqual(ni.users, 2); assert.strictEqual(ni.hmi, true); assert.strictEqual(ni.hmiPage, true);
    const login = async (name, pw) => {
      const n = (await http('P', '/api/nonce', '', name)).body.split('\n');
      return http('P', '/api/login', '', `${name}\n${n[0]}\n${H.loginResponse(n[0], n[1], pw)}`);
    };
    // jogosultság nélkül semmi nem érhető el
    assert.strictEqual((await http('P', '/api/read', '', '0')).code, 401);
    assert.strictEqual((await http('G', '/hmi.json', 'x'.repeat(32))).code, 401);
    let lg = await login('mernok', 'rossz'); assert.strictEqual(lg.code, 401);
    lg = await login('nincsilyen', 'Titok123'); assert.strictEqual(lg.code, 401);
    // a nonce egyszer használható
    const n1 = (await http('P', '/api/nonce', '', 'mernok')).body.split('\n');
    const resp1 = H.loginResponse(n1[0], n1[1], 'Titok123');
    lg = await http('P', '/api/login', '', `mernok\n${n1[0]}\n${resp1}`); assert.strictEqual(lg.code, 200);
    assert.strictEqual((await http('P', '/api/login', '', `mernok\n${n1[0]}\n${resp1}`)).code, 401, 'visszajátszás');
    const [tok, role] = lg.body.split('\n'); assert.strictEqual(role, '3'); assert.strictEqual(tok.length, 32);
    assert.strictEqual((await http('G', '/hmi.json', tok)).body, 'FILE:/hmi.json');
    assert.strictEqual((await http('G', '/')).body, 'FILE:/hmi.html.gz');
    assert.ok(/^RUN\n/.test((await http('G', '/api/state', tok)).body));
    // írás → a program reagál → olvasás
    assert.strictEqual((await http('P', '/api/read', tok, '0,1,2')).body, '00,00,0000');
    assert.strictEqual((await http('P', '/api/write', tok, '0=01')).code, 200);
    assert.strictEqual((await http('P', '/api/write', tok, '2=04d2')).code, 200);
    await sleep(30);
    assert.strictEqual((await http('P', '/api/read', tok, '0,1,2')).body, '01,01,04d2', 'M10.0=1 → Motor=1, Alapjel=1234');
    // tiltott írások
    assert.strictEqual((await http('P', '/api/write', tok, '1=00')).code, 403, 'kimenet a HMI-ből nem írható');
    assert.strictEqual((await http('P', '/api/write', tok, '7=00')).code, 400);
    assert.strictEqual((await http('P', '/api/write', tok, '2=12')).code, 400, 'rossz hosszúságú érték');
    assert.strictEqual((await http('P', '/api/read', tok, '0,99')).code, 400);
    // írási gyakoriság-korlát (fw 0.3.5; 0.3.6-tól 8 egymás után): aztán 5/s; a fölösleg 429 (eldobva, nem gyűlik fel)
    await sleep(1700);
    { const codes = []; for (let i = 0; i < 12; i++) codes.push((await http('P', '/api/write', tok, '0=0' + (i & 1))).code);
      const ok = codes.filter((c) => c === 200).length, lim = codes.filter((c) => c === 429).length;
      assert.ok(ok >= 8 && ok <= 10 && lim >= 2 && ok + lim === 12, 'csépelés: ' + codes.join(','));
      assert.strictEqual(codes.slice(0, 8).join(), '200,200,200,200,200,200,200,200');
      await sleep(1100);
      assert.strictEqual((await http('P', '/api/write', tok, '0=01')).code, 200, 'szünet után újra írható');
      assert.strictEqual((await http('P', '/api/read', tok, '0')).code, 200, 'olvasást nem korlátoz'); }
    // megfigyelő: olvashat, nem írhat
    lg = await login('nezo', 'csaknez'); assert.strictEqual(lg.code, 200);
    const vtok = lg.body.split('\n')[0];
    assert.strictEqual((await http('P', '/api/read', vtok, '1')).body, '01');
    assert.strictEqual((await http('P', '/api/write', vtok, '0=00')).code, 403);
    // kijelentkezés után a token érvénytelen
    assert.strictEqual((await http('P', '/api/logout', vtok)).code, 200);
    assert.strictEqual((await http('P', '/api/read', vtok, '1')).code, 401);
    // hamisított változótábla (kimenet írhatónak jelölve) → a firmware nem fogadja el
    const bad = Uint8Array.from([0x48, 0x54, 0x47, 0x31, 1, 0, 1, 0, 0, 0, 0, 1]);
    await L2.uploadFile(T.HMI_FILE.TAGS, bad);
    assert.strictEqual((await L2.netInfo()).hmi, false);
    await L2.uploadFile(T.HMI_FILE.TAGS, hm.tagsBin);
    assert.strictEqual((await L2.netInfo()).hmi, true);
    // hálózati beállítás: ellenőrzés, a jelszó nem olvasható vissza, „marad” jelzővel megtartható
    await assert.rejects(() => L2.netSet(T.encodeNetCfg({ wifi: true, host: 'plc1' })), 'WiFi SSID és AP nélkül');
    await assert.rejects(() => L2.netSet(T.encodeNetCfg({ wifi: true, ssid: 'Tanya', pass: 'x', host: 'Rossz Név' })), 'érvénytelen gépnév');
    await assert.rejects(() => L2.netSet(T.encodeNetCfg({ wifi: true, apFallback: true, ssid: 'Tanya', host: 'plc1', apPass: 'rovid' })), 'rövid AP-jelszó');
    await L2.netSet(T.encodeNetCfg({ wifi: true, apFallback: true, ssid: 'Tanya', pass: 'wifijelszo', host: 'ol-plc', apPass: 'apjelszo1' }));
    ni = await L2.netInfo();
    assert.deepStrictEqual([ni.wifi, ni.apFallback, ni.ssid, ni.host, ni.hasPass, ni.hasApPass], [true, true, 'Tanya', 'ol-plc', true, true]);
    await L2.netSet(T.encodeNetCfg({ wifi: true, apFallback: true, ssid: 'Tanya', keepPass: true, keepApPass: true, host: 'ol-plc2' }));
    ni = await L2.netInfo(); assert.deepStrictEqual([ni.host, ni.hasPass, ni.hasApPass], ['ol-plc2', true, true]);
    // 0.3.1: saját hálózat mindig (bit4), neve a gépnévből; csak saját hálózat (SSID nélkül); keresés
    await L2.netSet(T.encodeNetCfg(T.netCfgFromMode('ap', { host: 'ol-plc2', apPass: 'apjelszo1' })));
    ni = await L2.netInfo();
    assert.deepStrictEqual([ni.wifi, ni.apAlways, ni.ssid, ni.statusCode, ni.apOn, ni.apName, ni.apIp], [true, true, '', 3, true, 'ol-plc2', '192.168.4.1']);
    assert.strictEqual(T.wifiModeOf(ni), 'ap');
    await L2.netSet(T.encodeNetCfg(T.netCfgFromMode('both', { ssid: 'Tanya', pass: 'wifijelszo', host: 'taltosplc', keepApPass: true })));
    ni = await L2.netInfo();
    assert.deepStrictEqual([T.wifiModeOf(ni), ni.ssid, ni.hasApPass, ni.apName], ['both', 'Tanya', true, 'TaltosPLC-A3F2'], 'alapértelmezett gépnévnél MAC-alapú név');
    await assert.rejects(() => L2.netSet(T.encodeNetCfg(T.netCfgFromMode('ap', { host: 'x1', apPass: '' }))), 'saját hálózat jelszó nélkül');
    let sc = await L2.netScan(true);
    assert.strictEqual(sc.state, 3);
    assert.deepStrictEqual(sc.list.map((x) => [x.ssid, x.rssi, x.open]), [['Tanya-WiFi', -48, false], ['Szomszed_5G', -79, false], ['Vendeg', -86, true]]);
    sc = await L2.netScan(false); assert.strictEqual(sc.list.length, 3, 'lekérdezés újraindítás nélkül');
    await L2.netSet(T.encodeNetCfg(T.netCfgFromMode('sta', { ssid: 'Tanya', keepPass: true, keepApPass: true, host: 'ol-plc2' })));
    ni = await L2.netInfo(); assert.deepStrictEqual([T.wifiModeOf(ni), ni.apFallback, ni.apAlways, ni.hasPass], ['sta', false, false, true]);
    // zárolás 5 egymást követő sikertelen bejelentkezés után – utána a helyes jelszó is elutasítva
    for (let i = 0; i < 5; i++) assert.strictEqual((await login('mernok', 'rossz' + i)).code, 401);
    assert.strictEqual((await login('mernok', 'Titok123')).code, 429);
    ni = await L2.netInfo(); assert.strictEqual(ni.locked, true); assert.ok(ni.failedLogins >= 5);
    // újraindítás után: felhasználók, HMI és beállítás megmarad, a munkamenetek nem
    f.p.kill('SIGKILL'); await sleep(100);
    console.log('  ok  hálózati HMI: felhasználók, kihívás–válasz bejelentkezés, jogosultságok, írási fehérlista, zárolás, beállítás');
  })();

  // 0.6.0: mérnöki hozzáférés hálózaton – programletöltés, RUN/STOP, megfigyelés és firmware-frissítés WiFin (POST /api/eng)
  await (async () => {
    const H = require('../app/src/hmi.js');
    const LINK = require('../app/src/link.js');
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')) });
    let err = ''; f.p.stderr.on('data', (d) => { err += d; });
    const L2 = f.link;
    await sleep(100);
    // a böngésző fetch-e helyett: a kérés a firmware hálózati magjához megy (C_NET_SIM)
    const calls = [];
    const fakeFetch = async (url, o) => {
      const u = new URL(url); calls.push(u.pathname);
      assert.strictEqual(o.targetAddressSpace, 'local', 'https oldalról a helyi hálózat jelölése (LNA)');
      const r = await L2.netSim(o.method === 'POST' ? 'P' : 'G', u.pathname, (o.headers || {})['X-Taltos-Token'] || '', o.body || '');
      return { status: r.code, text: async () => r.body };
    };
    const mk = (name, pw, role) => { const salt = H.hex(Uint8Array.from({ length: 16 }, (_, i) => (i * 29 + role) & 255)); return { name, saltHex: salt, hashHex: H.passHash(salt, pw), role }; };
    await L2.usersSet(T.encodeUsers([mk('mernok', 'Titok123', 3), mk('kezelo', 'kezel123', 2)]));
    const http2 = (m, pth, tok, body) => L2.netSim(m, pth, tok, body);
    const open = (user, pass) => LINK.openHttp('192.168.4.1', { user, pass, fetch: fakeFetch, loginResponse: H.loginResponse, local: true });
    await assert.rejects(() => open('mernok', 'Titok123'), (e) => e.engOff === true, 'alapból KI');
    await L2.netSet(T.encodeNetCfg(Object.assign(T.netCfgFromMode('ap', { host: 'taltos-plc-1', apPass: 'apjelszo1' }), { eng: true })));
    assert.strictEqual((await L2.netInfo()).eng, true);
    const hl = (await L2.netSim('G', '/api/hello', '', '')).body;
    assert.ok(hl.startsWith('TaltosPLC\n1\n0\n1000\ntaltos-plc-1\nSIM-C6\n'), hl);
    assert.deepStrictEqual(LINK.parseHello(hl), { users: true, hmi: false, engMax: 1000, host: 'taltos-plc-1', chip: 'SIM-C6', firmware: hl.split('\n')[6], open: false });
    // elérhető eszköz keresése és LED villogtatása (fw 0.6.1) – bejelentkezés nélkül
    const pr0 = await LINK.probe('192.168.4.1', { fetch: fakeFetch, local: true });
    assert.ok(pr0 && pr0.host === 'taltos-plc-1' && pr0.engMax === 1000 && pr0.base === 'http://192.168.4.1', JSON.stringify(pr0));
    assert.strictEqual(await LINK.probe('192.168.4.9', { local: true, timeoutMs: 300, fetch: () => new Promise(() => {}) }), null, 'nem válaszoló cím: időkorlát után null');
    assert.strictEqual(await LINK.identify('192.168.4.1', { fetch: fakeFetch, local: true }), true);
    assert.strictEqual((await L2.netSim('P', '/api/ident', '', '')).code, 429, 'LED villogtatás: legfeljebb 1/s');
    await sleep(60);
    assert.ok(/IDENT/.test(err), 'LED villogtatás a hálózatról');
    err = err.replace(/IDENT/g, '');
    await L2.identify();
    assert.ok(/IDENT/.test(err), 'LED villogtatás USB-n (C_IDENT)');
    await assert.rejects(() => open('kezelo', 'kezel123'), /mérnök szerepkörű/);
    await assert.rejects(() => open('mernok', 'rossz'), (e) => e.auth === true);
    const NL = await open('mernok', 'Titok123');
    assert.strictEqual(NL.kind, 'net'); assert.strictEqual(NL.chunk, 1000);
    // ugyanaz, mint USB-n: info, letöltés (1000 bájtos részekben), RUN, írás, olvasás
    const pr = T.createProject(); pr.device.pins = [];
    pr.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '%M10.0' }, { t: 'O', k: '=', op: '%Q0.0' }])];
    for (let i = 0; i < 60; i++) pr.blocks[0].networks.push(T.newNetwork([{ t: 'C', k: 'NO', op: `%M20.${i & 7}` }, { t: 'B', k: 'ADD', dt: 'Int', dt2: '', pins: { IN1: `%MW${100 + i * 2}`, IN2: '1', OUT: `%MW${100 + i * 2}` } }]));
    const rc = T.compileProject(pr); assert.ok(rc.ok, JSON.stringify(rc.errors)); assert.ok(rc.image.length > 2000, 'több részben megy');
    let inf = await NL.info(); assert.strictEqual(inf.firmware, '0.18.1');
    await NL.download(rc.image); await NL.run();
    await NL.writeBit(2, 10, 0, 1);
    await sleep(30);
    const [q] = await NL.read([{ area: 1, off: 0, len: 1 }]); assert.strictEqual(q[0] & 1, 1, '%M10.0 → %Q0.0 WiFin át');
    inf = await NL.info(); assert.strictEqual(inf.crc, rc.crc); assert.strictEqual(inf.state, 'RUN');
    const big = await NL.read([{ area: 2, off: 0, len: 900 }]); assert.strictEqual(big[0].length, 900);
    assert.strictEqual((await NL.netInfo()).eng, true, 'a hálózati állapot olvasható');
    // 0.7.0: WiFi, felhasználók, hálózatkeresés, OTA, megbízható gépek listája – WiFin csak megbízható (USB-n párosított) gépről
    await assert.rejects(() => NL.netSet(T.encodeNetCfg({ wifi: false, host: 'x' })), /megbízható gépről/);
    await assert.rejects(() => NL.usersSet(T.encodeUsers([mk('tamado', 'x12345', 3)])), /megbízható gépről/);
    await assert.rejects(() => NL.netScan(true), /megbízható gépről/);
    await assert.rejects(() => NL.trustList(), /megbízható gépről/);
    await assert.rejects(() => NL.ota(Uint8Array.from([0xE9, 1, 2, 3])), /megbízható gépről/, 'OTA csak megbízható gépről');
    const tId = Uint8Array.from([0xA1, 0xB2, 0xC3, 0xD4]), tKey = Uint8Array.from({ length: 32 }, (_, i) => (i * 13 + 7) & 255);
    const trust = { id: H.hex(tId), key: H.hex(tKey), name: 'Laptop' };
    await assert.rejects(() => NL.trustAdd(tId, 'Tamado', tKey), /csak USB-n/, 'új megbízható gép hálózatról soha');
    // párosítás USB-n (fizikai hozzáférés); a lista a kulcsot nem adja ki
    await L2.trustAdd(tId, 'Laptop', tKey);
    await L2.trustAdd(Uint8Array.from([1, 2, 3, 4]), 'Tanári gép', Uint8Array.from({ length: 32 }, () => 9));
    assert.deepStrictEqual(await L2.trustList(), [{ id: 'a1b2c3d4', name: 'Laptop' }, { id: '01020304', name: 'Tanári gép' }]);
    await L2.trustAdd(tId, 'Laptop (új)', tKey);   // azonos azonosító: csere
    assert.strictEqual((await L2.trustList()).length, 2);
    // nyers aláírt kérések: rossz kulcs, visszajátszás, elavult sorszám, módosított adat, ismeretlen azonosító
    { const n0 = (await http2('P', '/api/nonce', '', 'mernok')).body.split('\n');
      const tk = (await http2('P', '/api/login', '', `mernok\n${n0[0]}\n${H.loginResponse(n0[0], n0[1], 'Titok123')}`)).body.split('\n')[0];
      const b1 = LINK.signEng(trust, tk, 5, Uint8Array.from([T.CMD.TRUST_LIST]), false);
      let r = await http2('P', '/api/eng', tk, b1); assert.strictEqual(r.code, 200, r.body); assert.ok(r.body.startsWith('d300'), r.body);
      assert.strictEqual((await http2('P', '/api/eng', tk, b1)).code, 403, 'visszajátszás');
      assert.match((await http2('P', '/api/eng', tk, LINK.signEng(trust, tk, 4, Uint8Array.from([T.CMD.TRUST_LIST]), false))).body, /Elavult/);
      assert.match((await http2('P', '/api/eng', tk, LINK.signEng(Object.assign({}, trust, { key: H.hex(new Uint8Array(32)) }), tk, 9, Uint8Array.from([T.CMD.TRUST_LIST]), false))).body, /Hibás aláírás/);
      const tamper = LINK.signEng(trust, tk, 10, Uint8Array.from([T.CMD.NET_SCAN, 1]), false).replace(/01$/, '00');
      assert.match((await http2('P', '/api/eng', tk, tamper)).body, /Hibás aláírás/, 'módosított adat');
      assert.match((await http2('P', '/api/eng', tk, LINK.signEng(Object.assign({}, trust, { id: 'deadbeef' }), tk, 11, Uint8Array.from([T.CMD.TRUST_LIST]), false))).body, /nem megbízható/);
      assert.match((await http2('P', '/api/eng', 'x'.repeat(32), b1)).body, /Bejelentkezés/, 'más munkamenet tokenjével');
      // titkosított kérés: a WiFi-jelszó nem látszik a hálózaton
      const cfgB = T.encodeNetCfg(Object.assign(T.netCfgFromMode('ap', { host: 'taltos-plc-1', keepApPass: true }), { eng: true }));
      const enc = LINK.signEng(trust, tk, 12, Uint8Array.from([T.CMD.NET_SET, ...cfgB]), true);
      assert.ok(!enc.endsWith(H.hex(Uint8Array.from([T.CMD.NET_SET, ...cfgB]))), 'titkosítva');
      r = await http2('P', '/api/eng', tk, enc); assert.strictEqual(r.code, 200, r.body); assert.strictEqual(r.body, 'c000'); }
    // a Studio kapcsolata a kulccsal: minden kérés aláírva
    NL.setTrust(trust);
    assert.strictEqual(NL.trusted, true);
    assert.deepStrictEqual((await NL.trustList()).map((x) => x.id), ['a1b2c3d4', '01020304']);
    const scW = await NL.netScan(true); assert.strictEqual(scW.state, 3, 'hálózatkeresés WiFin');
    await NL.netSet(T.encodeNetCfg(Object.assign(T.netCfgFromMode('both', { ssid: 'Tanya', pass: 'titkos-wifi', host: 'taltos-plc-1', keepApPass: true }), { eng: true })));
    let niW = await L2.netInfo(); assert.deepStrictEqual([niW.ssid, niW.hasPass, niW.eng], ['Tanya', true, true], 'WiFi-beállítás WiFin, megbízható gépről');
    await NL.usersSet(T.encodeUsers([mk('mernok', 'Titok123', 3), mk('kezelo', 'kezel123', 2), mk('uj', 'ujjelszo', 1)]));
    assert.strictEqual((await L2.netInfo()).users, 3);
    assert.strictEqual((await NL.info()).firmware, '0.18.1', 'a felhasználók mentése után újra bejelentkezik (új munkamenet, új sorszám)');
    await NL.trustDel('01020304');
    assert.deepStrictEqual((await L2.trustList()).map((x) => x.id), ['a1b2c3d4'], 'visszavonás megbízható gépről');
    await NL.stop(); assert.strictEqual((await NL.info()).state, 'STOP');
    // firmware-frissítés: hibás CRC → elutasítva; nem ESP-kép → elutasítva; jó kép → kész, újraindulás 1,5 s múlva
    const app = Uint8Array.from({ length: 2600 }, (_, i) => (i * 7) & 255); app[0] = 0xE9;
    const c = T.crc32(app, 0) ^ 1;
    await NL.simple(T.CMD.OTA_BEGIN, [app.length & 255, app.length >> 8, 0, 0, c & 255, (c >> 8) & 255, (c >> 16) & 255, c >>> 24]);
    for (let o = 0; o < app.length; o += 1000) await NL.simple(T.CMD.OTA_DATA, [o & 255, o >> 8, 0, 0, ...app.subarray(o, o + 1000)]);
    await assert.rejects(() => NL.simple(T.CMD.OTA_END, []), /CRC/);
    const notEsp = app.slice(); notEsp[0] = 0;
    await assert.rejects(() => NL.ota(notEsp), /Hibás paraméter/);
    assert.ok(!/OTA_RESTART/.test(err));
    let prog = 0;
    await NL.ota(app, (x) => { prog = x; });
    assert.strictEqual(prog, 1);
    await sleep(1700);
    assert.ok(/OTA_RESTART/.test(err), 'sikeres frissítés után újraindul');
    const dg = await L2.diagLog(0);
    assert.ok(dg.recs.some((r) => r.type === 15 && r.a === 1) && dg.recs.some((r) => r.type === 15 && r.a === 3 && r.c === app.length) && dg.recs.some((r) => r.type === 15 && r.a === 4), 'napló: letöltés, OTA kész, OTA-hiba');
    // visszavonás USB-n: a gép kulcsa nem él tovább – a nem védett parancs még megy (aláírás nélkül), a védett nem
    let lost = 0; NL.onTrustLost = () => { lost++; };
    await L2.trustDel('all');
    assert.deepStrictEqual(await L2.trustList(), []);
    assert.ok((await NL.info()).firmware, 'info visszavont kulccsal is (aláírás nélkül)');
    assert.strictEqual(NL.trusted, false); assert.strictEqual(lost, 1);
    await assert.rejects(() => NL.netScan(true), /megbízható gépről/);
    // védelem nélküli (oktatási) mód (0.7.0): név/jelszó nélkül mérnökként be, beállítás megbízható gép nélkül is; visszakapcsolva vége
    await L2.netSet(T.encodeNetCfg(Object.assign(T.netCfgFromMode('ap', { host: 'taltos-plc-1', keepApPass: true }), { open: true })));
    assert.strictEqual((await L2.netInfo()).open, true);
    assert.strictEqual(LINK.parseHello((await L2.netSim('G', '/api/hello', '', '')).body).open, true);
    const OL = await open('', '');
    assert.strictEqual(OL.hello.open, true); assert.strictEqual(OL.chunk, 1000, 'mérnöki hozzáférés a nyitott móddal jár');
    assert.strictEqual((await OL.netScan(true)).state, 3, 'beállítás megbízható gép nélkül');
    await L2.netSet(T.encodeNetCfg(Object.assign(T.netCfgFromMode('ap', { host: 'taltos-plc-1', keepApPass: true }), { eng: true })));
    await assert.rejects(() => OL.info(), /Bejelentkezés|Hibás név/, 'a védelem visszakapcsolásakor a nyitott munkamenet megszűnik');
    await OL.close();
    await assert.rejects(() => open('', ''), (e) => e.auth === true, 'teljes védelemnél név/jelszó nélkül nem');
    // a mérnöki hozzáférés USB-n kikapcsolva: a munkamenet megszűnik, a következő kérés elutasítva
    await L2.netSet(T.encodeNetCfg(T.netCfgFromMode('ap', { host: 'taltos-plc-1', keepApPass: true })));
    await assert.rejects(() => NL.info(), /ki van kapcsolva/);
    await NL.close();
    assert.ok(calls.includes('/api/logout'));
    f.p.kill('SIGKILL'); await sleep(50);
    console.log('  ok  mérnöki hozzáférés WiFin: bekapcsolás USB-n, csak mérnök, letöltés/RUN/olvasás, USB-s parancsok tiltva, OTA (CRC, ESP-kép, újraindulás); megbízható gépek (párosítás USB-n, aláírás, visszajátszás, titkosítás, visszavonás)');
  })();

  // ---- Vezetékes Ethernet (fw 0.16.0): 'ETH1' a programképből, /eth.cfg, C_NET_INFO @148 ----
  await (async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-eth-')), env = { TPLC_FS: dir, TPLC_SIM_ETH: '1' };
    let f = startFw(env), L = f.link;
    let ni = await L.netInfo(); assert.deepStrictEqual([ni.eth.code, ni.eth.primary], [0, false], 'alapból nincs beállítva');
    const s = T.createSolution('E'), p = T.createPlc('esp32s3-devkit', 'PLC_1'); s.devices.push(p); T.normalizeSolution(s);
    T.addExt(s, p, 'eth'); p.device.pins = []; Object.assign(p.device.netIf, { medium: 'eth', ip: '192.168.7.20' });
    const comp = () => { const r = T.compileProject(p, T.plcContext(s, p)); assert.ok(r.ok, JSON.stringify(r.errors)); return r; };
    await L.download(comp().image);
    ni = await L.netInfo(); assert.deepStrictEqual([ni.eth.code, ni.eth.primary, ni.eth.ip, ni.eth.speed, ni.eth.duplex, ni.wifi], [5, true, '192.168.7.20', 100, true, false], 'WiFi nélkül is él: ' + JSON.stringify(ni.eth));
    assert.ok(fs.existsSync(path.join(dir, 'eth.cfg')));
    // újraindulás és MRES után is megmarad (a PLC a kábelen elérhető marad)
    f.p.kill('SIGKILL'); await sleep(50); f = startFw(env); L = f.link;
    assert.strictEqual((await L.netInfo()).eth.ip, '192.168.7.20');
    await L.memReset(); assert.deepStrictEqual([(await L.netInfo()).eth.code, (await L.netInfo()).eth.primary], [5, true], 'MRES után');
    // a WiFi-porton élő interfésznél az Ethernet DHCP-t használ
    p.device.netIf.medium = 'wifi'; await L.download(comp().image);
    ni = await L.netInfo(); assert.deepStrictEqual([ni.eth.primary, ni.eth.ip, ni.ipCfg.ip], [false, '192.168.0.50', '192.168.7.20']);
    // a modul nélküli program kikapcsolja
    T.removeExt(p, 'eth'); await L.download(comp().image); assert.strictEqual((await L.netInfo()).eth.code, 0);
    f.p.kill('SIGKILL'); await sleep(50);
    f = startFw({ TPLC_FS: dir }); T.addExt(s, p, 'eth'); await f.link.download(comp().image);
    ni = await f.link.netInfo(); assert.strictEqual(ni.eth.code, 2); assert.ok(/nem válaszol/.test(ni.eth.status), 'a modul nincs a buszon');
    f.p.kill('SIGKILL'); await sleep(50);
    console.log('  ok  vezetékes Ethernet: a programképből, WiFi nélkül is, újraindulás és MRES után megmarad, DHCP / projektcím, hiányzó modul');
  })();

  // ---- TáltosNet-interfész (fw 0.8.0): IP-cím és eszköznév a projektből, online kiosztás, /proj.sig ----
  await (async () => {
    const f = startFw(); const L3 = f.link;
    await L3.netSet(T.encodeNetCfg(Object.assign(T.netCfgFromMode('ap', { host: 'taltosplc', apPass: 'jelszo123' }))));
    let ni = await L3.netInfo();
    assert.ok(ni.ipCfg && ni.ipCfg.fixed === false && !ni.ipCfg.ipLocked, 'alapból DHCP, nincs zár: ' + JSON.stringify(ni.ipCfg));
    // online kiosztás (nincs projektből adott cím): fix IP és eszköznév
    await L3.ipSet({ ip: { ip: '10.0.0.5', mask: '255.255.255.0', gw: '10.0.0.1' }, name: 'sajat-nev' });
    ni = await L3.netInfo();
    assert.deepStrictEqual([ni.ipCfg.fixed, ni.ipCfg.ip, ni.ipCfg.mask, ni.ipCfg.gw, ni.host, ni.apIp], [true, '10.0.0.5', '255.255.255.0', '10.0.0.1', 'sajat-nev', '10.0.0.5']);
    await assert.rejects(() => L3.ipSet({ ip: { ip: '10.0.0.0', mask: '255.255.255.0' } }), /Hibás paraméter/, 'hálózatcím nem lehet');
    await assert.rejects(() => L3.ipSet({ ip: { ip: '10.0.0.5', mask: '255.0.255.0' } }), /Hibás paraméter/, 'nem folytonos maszk');
    await assert.rejects(() => L3.ipSet({ ip: { ip: '10.0.0.5', mask: '255.255.255.0', gw: '10.0.1.1' } }), /Hibás paraméter/, 'router más hálózatban');
    await assert.rejects(() => L3.ipSet({ name: 'Rossz Nev' }), /Hibás paraméter/);
    // projekt IP-vel: letöltéskor alkalmazza, és online már nem írható át
    const sol = T.createSolution('IP'); const plc = T.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc); T.normalizeSolution(sol);
    plc.device.pins = []; plc.device.host = 'taltos-plc-9'; Object.assign(plc.device.netIf, { ip: '192.168.10.20', mask: '255.255.255.0', gwOn: true, gw: '192.168.10.1' });
    const rc = T.compileProject(plc, T.plcContext(sol, plc)); assert.ok(rc.ok, JSON.stringify(rc.errors)); assert.strictEqual(rc.minFirmware, '0.8.0');
    assert.deepStrictEqual(T.readImageHeader(rc.image).netIf, { ipProject: true, nameProject: true, ip: '192.168.10.20', mask: '255.255.255.0', gw: '192.168.10.1', name: 'taltos-plc-9' });
    await L3.download(rc.image);
    ni = await L3.netInfo();
    assert.deepStrictEqual([ni.ipCfg.fixed, ni.ipCfg.ip, ni.ipCfg.gw, ni.ipCfg.ipLocked, ni.ipCfg.nameLocked, ni.host], [true, '192.168.10.20', '192.168.10.1', true, true, 'taltos-plc-9']);
    await assert.rejects(() => L3.ipSet({ ip: { dhcp: true } }), /projektből adja/, 'a projektből adott IP online nem írható át');
    await assert.rejects(() => L3.ipSet({ name: 'masik' }), /projektből adja/);
    await L3.netSet(T.encodeNetCfg(T.netCfgFromMode('ap', { host: 'mas-nev', keepApPass: true })));
    assert.strictEqual((await L3.netInfo()).host, 'taltos-plc-9', 'a WiFi-beállítás sem írja felül a projektből adott eszköznevet');
    // újraindulás után is (a /ip.cfg-ből és a programból)
    f.p.kill('SIGKILL'); await sleep(50);
    const g = startFw(); const L4 = g.link;
    ni = await L4.netInfo();
    assert.deepStrictEqual([ni.ipCfg.ip, ni.ipCfg.ipLocked, ni.host], ['192.168.10.20', true, 'taltos-plc-9']);
    // „IP közvetlenül az eszközön” projekt: a cím megmarad (mint az S7-nél), de már online is kiosztható
    plc.device.netIf.ipMode = 'device'; plc.device.netIf.nameMode = 'device';
    const rd = T.compileProject(plc, T.plcContext(sol, plc)); assert.ok(rd.ok); assert.ok(!T.readImageHeader(rd.image).netIf);
    await L4.download(rd.image);
    ni = await L4.netInfo();
    assert.deepStrictEqual([ni.ipCfg.ip, ni.ipCfg.ipLocked, ni.ipCfg.nameLocked], ['192.168.10.20', false, false]);
    await L4.ipSet({ ip: { dhcp: true } });
    assert.strictEqual((await L4.netInfo()).ipCfg.fixed, false, 'DHCP-re vissza');
    // a projekt aláírásai (/proj.sig): írás és visszaolvasás
    assert.strictEqual(await L4.readFile(T.HMI_FILE.SIG), null, 'még nincs');
    const sigTxt = JSON.stringify({ v: 1, pad: 'x'.repeat(3000) });
    await L4.uploadFile(T.HMI_FILE.SIG, new TextEncoder().encode(sigTxt));
    assert.strictEqual(new TextDecoder().decode(await L4.readFile(T.HMI_FILE.SIG)), sigTxt);
    g.p.kill('SIGKILL'); await sleep(50);
    console.log('  ok  TáltosNet-interfész: IP-cím és eszköznév a projektből (zár), online kiosztás (DHCP / fix, név), /proj.sig visszaolvasás');
  })();

  // 0.18.0: szimulált folyamat – a bemeneteket a Táltos Gyár adja, a valódi kimenetek tiltva; a gép elhallgatása, kilépés
  await (async () => {
    const pp = T.createProject(); pp.tags = [];
    const pin = (addr, kind, gpio, x) => Object.assign({ addr, kind, gpio, invert: false, pullup: false, filter: 0, comment: '' }, x || {});
    pp.device.pins = [pin('%I0.0', 'DI', 18, { hwRise: 40 }), pin('%I0.7', 'DI', 5), pin('%Q0.0', 'DO', 4)];
    pp.blocks.push({ id: T.newId(), name: 'Hw', type: 'OB', number: 40, lang: 'LAD', iface: {}, networks: [T.newNetwork([{ t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': '%MW62' } }])] });
    pp.blocks[0].networks = [['%I0.0', '%Q0.0'], ['%I0.7', '%Q0.7'], ['%I20.3', '%Q3.1']].map(([i, q]) => T.newNetwork([{ t: 'C', k: 'NO', op: i }, { t: 'O', k: '=', op: q }]));
    const rp = T.compileProject(pp); assert.ok(rp.ok, JSON.stringify(rp.errors));
    const f = startFw({ TPLC_FS: fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-fs-')), TPLC_GPIO_WIRE: '5,4' }), P = f.link;
    await sleep(100);
    await P.download(rp.image); await P.run();
    assert.strictEqual((await P.info()).proc, 0);
    const inp = new Uint8Array(64), mask = new Uint8Array(64); mask[0] = 1; mask[20] = 8;
    const io = async (outs) => { await P.procIo(inp, mask, outs); await sleep(30); return P.procIo(inp, mask, outs); };
    let r = await io(); assert.deepStrictEqual([r.proc, r.state, r.q[0], r.q[3]], [1, 'RUN', 0, 0]);
    inp[0] = 1; inp[20] = 8; r = await io();
    assert.deepStrictEqual([r.q[0], r.q[3]], [1, 2], 'a szimulált bemenetekre a program kimenetei; a valódi láb (Q0.0 → I0.7) közben 0');
    r = await io(true); assert.strictEqual(r.q[0], 0x81, 'kérésre a valódi kimenet is kapcsol (visszaolvasva a lábról)');
    assert.strictEqual(w16((await P.read([{ area: 2, off: 62, len: 2 }]))[0], 0), 1, 'a hardveres megszakítás a szimulált élre fut');
    assert.deepStrictEqual([(await P.info()).proc, (await P.info()).procOut], [1, true]);
    await sleep(1800);   // a gép elhallgatott: bemenetei 0, a valódi kimenetek tiltva, a CPU fut, és nem áll vissza a lábakra
    let i = await P.info(); assert.deepStrictEqual([i.proc, i.procOut, i.state], [2, false, 'RUN']);
    assert.strictEqual((await P.read([{ area: 1, off: 0, len: 1 }]))[0][0], 0);
    r = await io(); assert.deepStrictEqual([r.proc, r.q[0]], [1, 1], 'újra jelentkezik');
    await P.stop(); r = await io(); assert.deepStrictEqual([r.state, r.q[0]], ['STOP', 0], 'STOP-ban a kimenetek 0-k');
    await P.run(); r = await io(); assert.strictEqual(r.q[0], 1);
    r = await P.procOff(); assert.deepStrictEqual([r.proc, r.state], [0, 'STOP'], 'kilépéskor a CPU leáll');
    await P.run(); await sleep(50); assert.strictEqual((await P.read([{ area: 1, off: 0, len: 1 }]))[0][0], 0, 'újra a valódi lábak élnek');
    await assert.rejects(() => P.simple(T.CMD.PROC, [1, 0, 3, 1]), /paraméter/);
    assert.deepStrictEqual((await P.diagLog(0)).recs.filter((e) => e.type === 18).map((e) => e.a), [1, 3, 4, 2]);
    f.p.kill('SIGKILL'); await sleep(50);
    console.log('  ok  szimulált folyamat: bemenetek a Gyártól, valódi kimenetek tiltva, elhallgatás, kilépés STOP-pal');
  })();
  console.log('\nFirmware-protokoll teszt: minden rendben.');
  process.exit(0);
})().catch((e) => { console.error('HIBA:', e); process.exit(1); });
