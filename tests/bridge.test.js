// A két asztali alkalmazás (Studio, Táltos Gyár) közti híd: kapcsolódás bármely sorrendben, bináris üzenetek, újrakapcsolódás.
// Futtatás: node tests/bridge.test.js
const assert = require('assert'), os = require('os'), path = require('path');
const { createBridge } = require('../desktop/bridge.js');
const name = process.platform === 'win32' ? '\\\\.\\pipe\\taltos-teszt-' + process.pid : path.join(os.tmpdir(), 'taltos-teszt-' + process.pid + '.sock');
const until = async (f, m) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 5000) throw new Error('Időtúllépés: ' + m); await new Promise((r) => setTimeout(r, 5)); } };
const app = () => { const a = { got: [], peers: false }; a.b = createBridge({ name, onMessage: (m) => a.got.push(m), onPeers: (p) => { a.peers = p; } }); return a; };
(async () => {
  const a = app(), b = app();   // egyszerre indulnak
  await until(() => a.peers && b.peers, 'kapcsolódás');
  const io = { v: 1, t: 'io', in: Uint8Array.of(1, 2, 3), mask: new Uint8Array(64), txt: 'árvíztűrő', n: null };
  a.b.send(io); b.b.send({ t: 'out', big: 'x'.repeat(700000) }); for (let i = 0; i < 500; i++) a.b.send({ i });
  await until(() => b.got.length === 501 && a.got.length === 1, 'üzenetek');
  assert.ok(b.got[0].in instanceof Uint8Array); assert.deepStrictEqual(b.got[0], io); assert.strictEqual(a.got[0].big.length, 700000);
  assert.deepStrictEqual(b.got.slice(1).map((m) => m.i), [...Array(500).keys()], 'sorrend');
  console.log('  ok  egyszerre induló két alkalmazás, bináris és nagy üzenet, sorrend');
  const c = app(); await until(() => c.peers, 'harmadik'); c.b.send({ from: 'c' });
  await until(() => a.got.length === 2 && b.got.length === 502, 'mindenki megkapja'); await new Promise((r) => setTimeout(r, 50));
  assert.deepStrictEqual([a.got.length, b.got.length, c.got.length], [2, 502, 0], 'mindenki egyszer, a küldő nem');
  // bármelyik alkalmazás bezárása után a többi újra egymásra talál
  a.b.close(); await until(() => !b.peers && !c.peers, 'a bontás észlelése'); await until(() => b.peers && c.peers, 'újrakapcsolódás'); b.b.send({ again: 1 }); await until(() => c.got.length === 1, 'üzenet újrakapcsolódás után');
  b.b.close(); c.b.close();
  console.log('  ok  három alkalmazás, bezárás után újrakapcsolódás\n\nAsztali híd: minden rendben.'); process.exit(0);
})().catch((e) => { console.error('HIBA:', e); process.exit(1); });
