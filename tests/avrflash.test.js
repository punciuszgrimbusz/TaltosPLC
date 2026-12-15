// Az Arduino Uno/Nano feltöltő (STK500 v1) és az USB-s Modbus-beállító tesztje PC-n futó ál-bootloaderrel és ál-modullal.
// Az ál-port a Web Serial API-t utánozza (open/readable/writable/setSignals), így a böngészős kód változatlanul fut.
// Futtatás: node tests/avrflash.test.js
const assert = require('assert');
const A = require('../app/src/avrflash.js');

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { console.log('  HIBA ' + name + '\n       ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n       ')); process.exitCode = 1; }
}

// Intel HEX készítése (a teszthez)
function toHex(data, base) {
  const lines = [];
  for (let o = 0; o < data.length; o += 16) {
    const n = Math.min(16, data.length - o), a = (base || 0) + o, b = [n, a >> 8, a & 0xFF, 0, ...data.slice(o, o + n)];
    b.push((-b.reduce((s, x) => s + x, 0)) & 0xFF);
    lines.push(':' + b.map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join(''));
  }
  lines.push(':00000001FF');
  return lines.join('\r\n') + '\r\n';
}

const { FakeBoard, FakePort } = require('./avr_fake.js');

(async () => {
  console.log('Arduino Uno/Nano feltöltő (STK500) és USB-s beállító');
  const img = new Uint8Array(7232); for (let i = 0; i < img.length; i++) img[i] = (i * 37 + 11) & 0xFF;

  await test('Intel HEX: beolvasás, ellenőrzőösszeg, vége-jel', async () => {
    const back = A.parseHex(toHex(img));
    assert.deepStrictEqual(Array.from(back), Array.from(img));
    assert.throws(() => A.parseHex(toHex(img).replace(':00000001FF', '')), /vége/);
    const bad = toHex(img).split('\r\n'); bad[3] = bad[3].slice(0, -2) + '00';
    assert.throws(() => A.parseHex(bad.join('\r\n')), /ellenőrzőösszeg/);
    assert.throws(() => A.parseHex('hello'), /HEX/);
  });
  await test('Valódi fordítás .hex-e (ha a tesztgépen van avr-gcc kimenet)', async () => {
    const fs = require('fs');
    if (!fs.existsSync('/tmp/avrb/uno.hex')) return;
    const d = A.parseHex(fs.readFileSync('/tmp/avrb/uno.hex', 'utf8'));
    assert.ok(d.length > 4000 && d.length < A.MAX_APP && d[0] === 0x0C && d[1] === 0x94, 'megszakításvektor-tábla (jmp) az elején');
  });
  await test('Uno (optiboot, 115200): írás + visszaellenőrzés', async () => {
    const b = new FakeBoard({ bootBaud: 115200 }), p = new FakePort(b), log = [], prog = [];
    const r = await A.flashWebSerial(p, img, { bauds: A.BOARDS.uno.bauds, log: (m) => log.push(m), onProgress: (f) => prog.push(f) });
    assert.strictEqual(r.baud, 115200); assert.ok(!r.oldBootloader);
    assert.deepStrictEqual(Array.from(b.flash.slice(0, img.length)), Array.from(img));
    assert.ok(b.flash[img.length] === 0xFF, 'a lap maradéka 0xFF');
    assert.ok(log.some((m) => /ATmega328P/.test(m)) && prog[prog.length - 1] === 1);
    assert.ok(p.signals.some((s) => s.dataTerminalReady === false) && p.signals.some((s) => s.dataTerminalReady === true), 'DTR-impulzussal indít');
    assert.ok(!p.readable, 'a port bezárva');
  });
  await test('Valósághű optiboot (indításkor villog, hibás keretre kilép): szinkron és feltöltés', async () => {
    const b = new FakeBoard({ bootBaud: 115200, ledMs: 375, bootMs: 600, strict: true }), p = new FakePort(b), log = [];
    const r = await A.flashWebSerial(p, img, { bauds: A.BOARDS.uno.bauds, log: (m) => log.push(m) });
    assert.strictEqual(r.baud, 115200);
    assert.deepStrictEqual(Array.from(b.flash.slice(0, img.length)), Array.from(img));
    assert.ok(p.signals.every((s) => Object.keys(s).length === 1), 'DTR és RTS külön hívásban');
  });
  await test('RESET-kor keretezési hiba a porton (az olvasó újraindul, a válasz nem vész el)', async () => {
    const b = new FakeBoard({ bootBaud: 115200, ledMs: 375, bootMs: 600, strict: true }), p = new FakePort(b);
    p.errOnReset = true;
    const r = await A.flashWebSerial(p, img, { bauds: A.BOARDS.uno.bauds });
    assert.strictEqual(r.baud, 115200);
    assert.deepStrictEqual(Array.from(b.flash.slice(0, img.length)), Array.from(img));
  });
  await test('Régi bootloaderes Uno-klón: 57600-on is megpróbálja; néma lapnál diagnosztika a naplóban', async () => {
    const b = new FakeBoard({ bootBaud: 57600 }), p = new FakePort(b), log = [];
    const r = await A.flashWebSerial(p, img, { bauds: A.BOARDS.uno.bauds, log: (m) => log.push(m) });
    assert.strictEqual(r.baud, 57600);
    assert.ok(log.some((m) => /egyetlen bájt sem jött/.test(m)), log.join('\n'));
  });
  await test('Régi Nano-bootloader: 115200-on nem válaszol → 57600-on sikerül', async () => {
    const b = new FakeBoard({ bootBaud: 57600 }), p = new FakePort(b), log = [];
    const r = await A.flashWebSerial(p, img, { bauds: A.BOARDS.nano.bauds, log: (m) => log.push(m) });
    assert.strictEqual(r.baud, 57600); assert.ok(r.oldBootloader);
    assert.ok(log.some((m) => /régi bootloader/.test(m)));
    assert.deepStrictEqual(Array.from(b.flash.slice(0, img.length)), Array.from(img));
  });
  await test('Más lapka (nem ATmega328P): nem ír', async () => {
    const b = new FakeBoard({ sig: [0x1E, 0x98, 0x01] }), p = new FakePort(b);
    await assert.rejects(A.flashWebSerial(p, img, { bauds: [115200] }), /nem ATmega328P/);
    assert.ok(b.flash.every((x) => x === 0xFF));
  });
  await test('Néma lap (pl. a D0-n lógó RS485-modul): érthető hiba', async () => {
    const b = new FakeBoard({ bootBaud: 1 }), p = new FakePort(b);
    await assert.rejects(A.flashWebSerial(p, img, { bauds: [115200], manualMs: 300 }), /D0/);
  });
  await test('Nem működő automatikus RESET: kézi RESET-gombra vár, és sikerül; a napló a portot is mutatja', async () => {
    const b = new FakeBoard({ bootBaud: 115200, ledMs: 375, bootMs: 600, strict: true }), p = new FakePort(b), log = [];
    p.noDtr = true;
    const t0 = Date.now(); let pressed = false;
    const timer = setInterval(() => { if (!pressed && log.some((m) => /RESET gombját/.test(m))) { pressed = true; setTimeout(() => b.reset(), 700); } }, 50);
    try {
      const r = await A.flashWebSerial(p, img, { bauds: [115200], log: (m) => log.push(m) });
      assert.strictEqual(r.baud, 115200); assert.ok(pressed);
      assert.ok(/Port: USB 2341:/.test(log[0]) && /eredeti Arduino/.test(log[0]), log[0]);
    } finally { clearInterval(timer); }
    assert.ok(Date.now() - t0 < 20000);
  });
  await test('Port-leírás: nem USB-s port és ESP32 figyelmeztet', async () => {
    assert.ok(/nem USB-s/.test(A.portLabel({ getInfo: () => ({}) })));
    assert.ok(/ESP32/.test(A.portLabel({ getInfo: () => ({ usbVendorId: 0x303A, usbProductId: 0x1001 }) })));
    assert.ok(/CH340/.test(A.portLabel({ getInfo: () => ({ usbVendorId: 0x1A86, usbProductId: 0x7523 }) })));
  });
  await test('Túl nagy firmware: elutasítva', async () => {
    await assert.rejects(A.flashWebSerial(new FakePort(new FakeBoard()), new Uint8Array(A.MAX_APP + 1), {}), /nem fér el/);
  });
  await test('Beállítás USB-n: sebesség keresése, adatok, írás a szervizcímen', async () => {
    const b = new FakeBoard({ fwBaud: 19200, bootMs: 50 }), p = new FakePort(b), log = [];
    const c = await A.connectModule(p, { bauds: [9600], bootMs: 80, log: (m) => log.push(m) });
    try {
      assert.strictEqual(c.baud, 19200, 'megtalálta a 19200-at');
      assert.deepStrictEqual([c.info.board, c.info.fw, c.info.nDi, c.info.nDq, c.info.nAi, c.info.cfg.slave, c.info.cfg.baud], ['Uno', '1.1', 8, 6, 2, 1, 9600]);
      await c.mb.writeReg(A.CFG_REGS.slave, 5);
      assert.strictEqual(b.regs.slave, 5);
      const again = await A.readInfo(c.mb); assert.strictEqual(again.cfg.slave, 5, 'a szervizcímen az új cím után is eléri');
      const io = await A.readIo(c.mb); assert.deepStrictEqual([io.di, io.ai[0], io.ai[1], io.status], [5, 1234, 27648, 2]);
      await c.mb.writeReg(1, 0x21); assert.strictEqual(b.dq, 0x21, 'DQ-próba (Modbus-bitsorrend)');
      await assert.rejects(c.mb.writeReg(0x0199, 1), /kivétel 2/);
    } finally { await c.io.close(); }
  });
  await test('Foglalt port: az oldal nyitva hagyta → bezárja és feltölt; más program fogja → érthető hiba', async () => {
    const b = new FakeBoard({ bootBaud: 115200 }), p = new FakePort(b);
    await p.open({ baudRate: 115200 });               // pl. egy sikertelen PLC-kapcsolódás nyitva hagyta
    const r = await A.flashWebSerial(p, img, { bauds: [115200] });
    assert.strictEqual(r.baud, 115200); assert.ok(!p.readable);
    const b2 = new FakeBoard({ bootBaud: 115200 }), p2 = new FakePort(b2);
    await p2.open({ baudRate: 115200 }); const rd = p2.readable.getReader();   // az oldalon valami olvassa
    await assert.rejects(A.flashWebSerial(p2, img, { bauds: [115200] }), /Studio-oldal tartja nyitva/);
    rd.releaseLock(); await p2.close();
    const p3 = new FakePort(new FakeBoard({ bootBaud: 115200 })); p3.busyElsewhere = true;
    await assert.rejects(A.flashWebSerial(p3, img, { bauds: [115200] }), /másik program használja/);
    await assert.rejects(A.connectModule(p3, { bauds: [9600], bootMs: 20 }), /másik program használja/);
  });
  await test('PLC-kapcsolat bontása tényleg bezárja a portot (link.js)', async () => {
    const LINK = require('../app/src/link.js');
    const p = new FakePort(new FakeBoard({ bootBaud: 115200 }));
    const link = await LINK.openWebSerial(p, () => {});
    await new Promise((r) => setTimeout(r, 10));
    await link.close();
    assert.ok(!p.readable, 'a port bezárva (az olvasó zára elengedve)');
    const r = await A.flashWebSerial(p, img, { bauds: [115200] });
    assert.strictEqual(r.baud, 115200);
  });
  await test('Beállítás USB-n: nincs firmware → érthető hiba', async () => {
    const b = new FakeBoard({ firmware: false, bootMs: 10 }), p = new FakePort(b);
    await assert.rejects(A.connectModule(p, { bauds: [9600], bootMs: 20 }), /nem válaszol USB-n/);
  });
  console.log(`\n${passed} teszt sikeres.`);
})();
