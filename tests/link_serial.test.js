// A Web Serial szállítóréteg (link.js) viselkedése beragadó USB-portnál. Az ál-port a Chromium szabályait követi: nyitott portra az
// open() InvalidStateError, zárolt folyamnál a close() hibát ad és a port NYITVA marad, a függő hívások maguktól nem érnek véget.
// Futtatás: node tests/link_serial.test.js
const LINK = require('../app/src/link.js');
const TPLC = require('../app/src/core.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  HIBA ') + m); if (!c) fails++; };
const never = () => new Promise(() => {});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const within = (p, ms) => Promise.race([p.then((v) => ({ v }), (e) => ({ e })), sleep(ms).then(() => ({ late: true }))]);

class FakePort {
  constructor() { this.isOpen = false; this.readable = null; this.writable = null; this.hang = {}; this.answer = true; this.opens = 0; this.closes = 0; }
  getInfo() { return { usbVendorId: 0x303A }; }
  async open() {
    if (this.isOpen) { const e = new Error("Failed to execute 'open' on 'SerialPort': The port is already open."); e.name = 'InvalidStateError'; throw e; }
    if (this.hang.open) await new Promise((r) => { this.finishOpen = r; });
    this.isOpen = true; this.opens++;
    const parser = new TPLC.FrameParser((cmd) => { if (this.answer && this.ctl) this.ctl.enqueue(TPLC.frame(cmd | 0x80, new Uint8Array(216))); });
    this.readable = new ReadableStream({ start: (c) => { this.ctl = c; }, cancel: () => (this.hang.cancel ? never() : undefined) });
    this.writable = new WritableStream({ write: (b, c) => {
      if (this.hang.write) return new Promise((_, rej) => c.signal.addEventListener('abort', () => rej(new Error('abort'))));
      parser.push(b);
    } });
  }
  async setSignals() { if (this.hang.signals) await never(); }
  async close() {
    if (!this.isOpen) { const e = new Error('The port is already closed.'); e.name = 'InvalidStateError'; throw e; }
    if (this.readable.locked || this.writable.locked) throw new TypeError('Cannot cancel a locked stream');
    this.isOpen = false; this.closes++; this.readable = this.writable = this.ctl = null;
  }
}

(async () => {
  { // alap: nyitás, kérés, bontás, újranyitás
    const p = new FakePort(), l = await LINK.openWebSerial(p);
    ok((await l.info()).state === 'STOP', 'rendes kapcsolat: a PLC válaszol');
    await l.close(); ok(!p.isOpen, 'bontás után a port zárva');
  }
  for (const [k, name] of [['cancel', 'az olvasás leállítása'], ['write', 'egy írás'], ['signals', 'a DTR/RTS-vezérlés'], ['all', 'mindhárom']]) {
    const p = new FakePort();
    if (k === 'signals' || k === 'all') p.hang.signals = true;
    const o = await within(LINK.openWebSerial(p), 6000);
    ok(!!o.v, `beragad ${name}: a megnyitás véges időn belül lezajlik`);
    if (!o.v) continue;
    if (k !== 'signals') { p.hang.cancel = k !== 'write'; p.hang.write = k !== 'cancel'; }
    await o.v.info(100).catch(() => {});
    const c = await within(o.v.close(), 8000);
    ok(!c.late && !p.isOpen, `beragad ${name}: a bontás véges, a port bezárult`);
    p.hang = {};
    const again = await within(LINK.openWebSerial(p), 6000);
    ok(!!again.v && (await again.v.info()).state === 'STOP', `beragad ${name}: utána újra lehet kapcsolódni` + (again.e ? ' – ' + again.e.message : ''));
    if (again.v) await again.v.close();
  }
  { // egy félbemaradt próbálkozás még fogja a portot, közben új kapcsolódás indul
    const p = new FakePort(); p.answer = false;
    const old = await LINK.openWebSerial(p);
    let lost = 0; old.info(3000).catch(() => { lost++; });
    p.answer = true;
    const n = await within(LINK.openWebSerial(p), 6000);
    ok(!!n.v && (await n.v.info()).state === 'STOP', 'nyitva maradt port: az új kapcsolódás elengedi a régit és átveszi' + (n.e ? ' – ' + n.e.message : ''));
    ok(lost === 1 && old.closed, 'a régi kapcsolat kérése lezárult');
    await old.close();
    ok(p.isOpen && !!n.v && (await n.v.info()).state === 'STOP', 'a régi kapcsolat ismételt bontása nem zárja be az újat');
    if (n.v) await n.v.close();
  }
  { // más kód hagyta nyitva (nincs róla kapcsolat-objektum)
    const p = new FakePort(); await p.open();
    const n = await within(LINK.openWebSerial(p), 6000);
    ok(!!n.v, 'más által nyitva hagyott port: bezárja és újranyitja' + (n.e ? ' – ' + n.e.message : ''));
    if (n.v) await n.v.close();
    await p.open(); const w = p.writable.getWriter();
    const e = await within(LINK.openWebSerial(p), 6000);
    ok(!!e.e && e.e.stuck && /húzd ki/i.test(e.e.message), 'nem felszabadítható port: érthető hibaüzenet');
    w.releaseLock(); await p.close();
  }
  { // a megnyitás az időkorlát után mégis befejeződik: nem maradhat gazdátlanul nyitva
    const p = new FakePort(); p.hang.open = true;
    const o = await within(LINK.openWebSerial(p), 12000);
    ok(!!o.e, 'beragadt megnyitás: időkorlát után hiba');
    p.finishOpen(); await sleep(50);
    ok(!p.isOpen, 'a későn befejeződő megnyitás után a port bezárul');
  }
  { // 2026-12-27, S3: az USB-s soros port egy hosszú válasznak csak az elejét adta át – a következő kérések válasza nem veszhet bele
    const p = new FakePort(), l = await LINK.openWebSerial(p);
    p.answer = false;
    const half = l.info(300).catch((e) => e); await sleep(50); p.ctl.enqueue(TPLC.frame(0x81, new Uint8Array(216)).slice(0, 100)); await half;
    p.answer = true;
    const n = await within(l.info(300), 1000);
    ok(!!n.v && n.v.state === 'STOP', 'félbemaradt válasz után a következő kérés már sikerül' + (n.e ? ' – ' + n.e.message : ''));
    await l.close();
  }
  console.log('\n' + (fails ? fails + ' HIBA' : 'MINDEN RENDBEN'));
  process.exit(fails ? 1 : 0);
})();
