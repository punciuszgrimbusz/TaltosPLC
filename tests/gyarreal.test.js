// Valódi PLC a Táltos Gyárban, a Studio oldala (gyarreal.js): adatcsere, HMI-elem olvasása és írása a lapon, kapcsolatvesztés. A lap itt egy memóriakép;
// a C_PROC parancsot a firmware_protocol.test.js, a teljes utat a ui_gyarreal.py ellenőrzi. Futtatás: node tests/gyarreal.test.js
const assert = require('assert'), T = require('../app/src/core.js'), { create } = require('../app/src/gyarreal.js');
const A = T.AREA, ok = (m) => console.log('  ok  ' + m);
(async () => {
  // a lap: folyamatosan számoló M-szó, írható bit és szó
  const mem = { 1: new Uint8Array(64), 2: new Uint8Array(1024), 6: new Uint8Array(8192) }, log = []; let down = false, off = 0, t = 0;
  const guard = () => { if (down) throw new Error('időtúllépés'); };
  const board = {
    async procIo(inp, mask, outs) { guard(); log.push(['io', inp[0], mask[0], outs]); return { q: mem[1].slice(), state: 'RUN' }; }, async procOff() { off++; },
    async read(rg) { guard(); assert.ok(rg.reduce((a, r) => a + r.len, 0) <= 384, 'kis kérések'); return rg.map((r) => mem[r.area].slice(r.off, r.off + r.len)); },
    async write(a, o, b) { guard(); log.push(['w', a, o, b]); mem[a].set(b, o); }, async writeBit(a, o, i, v) { guard(); log.push(['b', a, o, i, v]); mem[a][o] = v ? mem[a][o] | 1 << i : mem[a][o] & ~(1 << i); },
  };
  let link = board, drive = { in: Uint8Array.of(5, ...new Uint8Array(63)), mask: Uint8Array.of(7, ...new Uint8Array(63)) };
  // mint a UI-ban: kapcsolat csak addig van, amíg a gépet ez a PLC hajtja (a kilépés 0.30.0-ban emiatt nem jutott el a lapra)
  const R = create({ link: () => (R.plcId === 'P' ? link : null), drive: () => drive, now: () => t, changed() {} }), turn = async (n = 1) => { for (let i = 0; i < n; i++) { t += 20; R.kick(); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); } };
  R.start('P', false); assert.ok(R.is('P') && R.sim.state === 'NINCS KAPCSOLAT'); mem[1][0] = 9; await turn();
  assert.deepStrictEqual(log[0], ['io', 5, 7, false]); assert.ok(R.sim.state === 'RUN' && R.sim.vm.mem[1][0] === 9);
  drive = null; await turn(); assert.deepStrictEqual(log[1], ['io', 0, 7, false]); ok('adatcsere; kapcsolat nélküli Gyárnál 0-s bemenetek, a maszk megmarad');
  // HMI: M4.1 (írható bit), MW30 (csak olvasható, két olvasási egység határán: 30..33 DInt), DB-szó (írható)
  const hc = { sig: 77, tags: [{ area: A.M, offset: 4, bit: 1, size: 1, w: true }, { area: A.M, offset: 30, bit: null, size: 4, w: false }, { area: A.D, offset: 100, bit: null, size: 2, w: true }] }, ask = (w) => R.serve(hc, { id: 'h', sig: 77, idx: [0, 1, 2], w });
  mem[2].set([1, 2, 3, 4], 30); mem[6].set([0, 50], 100);
  assert.deepStrictEqual(ask().vals, [null, null, null], 'még nem olvasott érték: nincs adat, nem 0'); await turn(8);
  assert.deepStrictEqual(ask().vals.map((v) => [...v]), [[0], [1, 2, 3, 4], [0, 50]]); ok('HMI-értékek a lapról, az első olvasásig „nincs adat”');
  log.length = 0; const r = ask([[0, Uint8Array.of(1)], [1, Uint8Array.of(9, 9, 9, 9)], [2, Uint8Array.of(1, 44)], [9, Uint8Array.of(1)], [2, Uint8Array.of(1)]]);
  assert.deepStrictEqual([...r.vals[2]], [1, 44], 'az írt érték azonnal látszik'); await turn(8);
  assert.deepStrictEqual(log.filter((x) => x[0] !== 'io'), [['b', A.M, 4, 1, 1], ['w', A.D, 100, [1, 44]]]); assert.deepStrictEqual([mem[2][4], ...mem[2].slice(30, 34)], [2, 1, 2, 3, 4]);
  assert.deepStrictEqual(ask().vals.map((v) => [...v]), [[1], [1, 2, 3, 4], [1, 44]]); ok('írás a lapra, csak írható változóra, jó mérettel');
  assert.ok(R.serve(hc, { id: 'h', sig: 1, idx: [] }).sig === 77, 'más aláírásra a kép jön');
  // USB-hiba: a gép kimenetei 0-k; a lap visszatérése után folytatódik
  down = true; link = null; await turn(2); assert.ok(R.sim.state === 'NINCS KAPCSOLAT' && R.sim.vm.mem[1][0] === 0 && ask().vals.every((v) => v === null)); down = false; link = board; await turn(8); assert.ok(R.sim.state === 'RUN' && R.sim.vm.mem[1][0] === 9 && ask().vals[1]); ok('USB-hiba és visszatérés');
  assert.strictEqual(await R.stop(), true); assert.ok(off === 1 && !R.on()); log.length = 0; await turn(3); assert.strictEqual(log.length, 0); ok('kilépés');
  console.log('\nValódi PLC a Gyárban (Studio oldal): minden rendben.');
})().catch((e) => { console.error('HIBA:', e); process.exit(1); });
