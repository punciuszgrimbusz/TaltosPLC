// A firmware-feltöltő tesztje egy PC-n futó ál-ROM-bootloaderrel (a protokoll az esptool szerint).
// Futtatás: node tests/flasher.test.js
const assert = require('assert');
const zlib = require('zlib');
const crypto = require('crypto');
const F = require('../app/src/flasher.js');

// Ál-ESP ROM: SLIP-csomagokat fogad, a valódi ROM válaszformátumával felel (4 státuszbájt)
class FakeRom {
  constructor(chip) {
    this.chip = chip; // 'ESP32-C6' | 'ESP32'
    this.flash = new Uint8Array(4 * 1024 * 1024).fill(0xFF);
    this.inBoot = false;
    this.signals = [];
    this.out = null; // (bytes) => void, a gazdának küldött adat
    this.dec = new F.SlipDecoder((p) => this.onPacket(p));
    this.defl = null;
    this.log = [];
  }
  setSignals(s) {
    this.signals.push(s);
    // egyszerűsített: a reset-szekvencia végén letöltési módba lép
    if (s.requestToSend === false && this.signals.some((x) => x.dataTerminalReady === true)) this.inBoot = true;
  }
  write(bytes) { if (this.inBoot) this.dec.push(bytes); }
  reply(op, val, data, status) {
    const body = [...(data || []), ...(status || [0, 0, 0, 0])];
    const pkt = [0x01, op, body.length & 0xFF, body.length >> 8, val & 0xFF, (val >>> 8) & 0xFF, (val >>> 16) & 0xFF, (val >>> 24) & 0xFF, ...body];
    setImmediate(() => this.out(F.slipEncode(pkt)));
  }
  onPacket(p) {
    const op = p[1], len = p[2] | (p[3] << 8), chk = p.readUInt32LE ? p.readUInt32LE(4) : (p[4] | (p[5] << 8) | (p[6] << 16) | (p[7] << 24)) >>> 0;
    const d = Buffer.from(p.subarray(8));
    assert.strictEqual(d.length, len, 'hossz-mező');
    this.log.push(op);
    switch (op) {
      case 0x08: // SYNC: 8 válasz
        assert.deepStrictEqual([...d.subarray(0, 4)], [7, 7, 0x12, 0x20]);
        for (let i = 0; i < 8; i++) this.reply(op, 0x12345678);
        return;
      case 0x14:
        if (this.chip === 'ESP32') return this.reply(op, 0, [], [1, 5, 0, 0]);
        return this.reply(op, 0, [...Buffer.alloc(12), 13, 0, 0, 0, 0, 0, 0, 0]);
      case 0x0A:
        assert.strictEqual(d.readUInt32LE(0), 0x40001000);
        return this.reply(op, this.chip === 'ESP32' ? 0x00F01D83 : 0x2CE0806F);
      case 0x0D: assert.strictEqual(d.length, 8); return this.reply(op, 0);
      case 0x0B: assert.strictEqual(d.length, 24); this.flashSize = d.readUInt32LE(4); return this.reply(op, 0);
      case 0x10: {
        const ext = this.chip !== 'ESP32';
        assert.strictEqual(d.length, ext ? 20 : 16, 'FLASH_DEFL_BEGIN paraméterhossz');
        this.defl = { erase: d.readUInt32LE(0), blocks: d.readUInt32LE(4), bsize: d.readUInt32LE(8), off: d.readUInt32LE(12), seq: 0, chunks: [] };
        assert.strictEqual(this.defl.erase % 0x400, 0);
        this.flash.fill(0xFF, this.defl.off, this.defl.off + this.defl.erase);
        return this.reply(op, 0);
      }
      case 0x11: {
        const size = d.readUInt32LE(0), seq = d.readUInt32LE(4);
        const data = d.subarray(16);
        assert.strictEqual(data.length, size);
        let c = 0xEF; for (const b of data) c ^= b;
        if (c !== chk) return this.reply(op, 0, [], [1, 7, 0, 0]);
        // hibainjektálás: az első 5. blokk egyszer hibás ellenőrzőösszeget "lát"
        if (seq === 4 && !this.injected) { this.injected = true; return this.reply(op, 0, [], [1, 7, 0, 0]); }
        assert.strictEqual(seq, this.defl.seq, 'sorszám');
        this.defl.seq++;
        this.defl.chunks.push(Buffer.from(data));
        if (this.defl.seq === this.defl.blocks) {
          const raw = zlib.inflateSync(Buffer.concat(this.defl.chunks));
          assert.ok(raw.length <= this.defl.erase);
          this.flash.set(raw, this.defl.off);
        }
        return this.reply(op, 0);
      }
      case 0x13: {
        const off = d.readUInt32LE(0), sz = d.readUInt32LE(4);
        const md5 = crypto.createHash('md5').update(this.flash.subarray(off, off + sz)).digest('hex');
        return this.reply(op, 0, [...Buffer.from(md5, 'ascii')]);
      }
      default: return this.reply(op, 0, [], [1, 5, 0, 0]);
    }
  }
}

function makeFlasher(rom) {
  const fl = new F.EspFlasher({ write: async (b) => rom.write(b), setSignals: async (s) => rom.setSignals(s) });
  rom.out = (b) => fl.feed(b);
  return fl;
}

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.log('  HIBA ' + name + '\n       ' + (e.stack || e).split('\n').slice(0, 4).join('\n       ')); process.exitCode = 1; }
}

(async () => {
  await test('MD5 helyes', () => {
    for (const n of [0, 1, 55, 56, 64, 1000, 70000]) {
      const b = crypto.randomBytes(n);
      assert.strictEqual(F.md5Hex(b), crypto.createHash('md5').update(b).digest('hex'));
    }
  });
  await test('SLIP oda-vissza (C0/DB escape)', () => {
    const got = [];
    const d = new F.SlipDecoder((p) => got.push([...p]));
    d.push([0x41, 0x42]); // indítási szöveg a keretek között
    d.push(F.slipEncode([1, 0xC0, 0xDB, 5, 0xC0]));
    d.push(F.slipEncode([1, 2, 3]));
    assert.deepStrictEqual(got, [[1, 0xC0, 0xDB, 5, 0xC0], [1, 2, 3]]);
  });
  for (const chip of ['ESP32-C6', 'ESP32']) {
    await test(`teljes feltöltés ál-ROM-ra (${chip})`, async () => {
      const rom = new FakeRom(chip);
      const fl = makeFlasher(rom);
      await fl.resetToBootloader(chip !== 'ESP32');
      await fl.sync();
      const c = await fl.detectChip();
      assert.strictEqual(c.name, chip);
      await fl.spiAttach();
      await fl.setFlashParams(4 * 1024 * 1024);
      // firmware-szerű kép: tömöríthető részek + véletlen + C0/DB bájtok
      const img = Buffer.concat([Buffer.from([0xE9, 0x03, 0x02, 0x20]), crypto.randomBytes(180000), Buffer.alloc(60000, 0xC0), Buffer.alloc(30000, 0xDB), crypto.randomBytes(3333)]);
      const phases = [];
      const r = await fl.writeFlash(img, 0x10000, (f, ph) => phases.push(ph));
      assert.ok(Buffer.from(rom.flash.subarray(0x10000, 0x10000 + img.length)).equals(img), 'a flash tartalma egyezik');
      assert.strictEqual(r.md5, crypto.createHash('md5').update(img).digest('hex'));
      assert.ok(rom.injected, 'egy blokkhibát újrapróbálással kezelt');
      assert.ok(phases.includes('Ellenőrzés…'));
    });
  }
  await test('rossz lapka esetén is helyesen azonosít (C6 jelző, nem ESP32)', async () => {
    const rom = new FakeRom('ESP32-C6');
    const fl = makeFlasher(rom);
    await fl.resetToBootloader(true); await fl.sync();
    const c = await fl.detectChip();
    assert.notStrictEqual(c.name, 'ESP32');
  });
  await test('ellenőrzési hiba felismerése (sérült flash)', async () => {
    const rom = new FakeRom('ESP32-C6');
    const fl = makeFlasher(rom);
    await fl.resetToBootloader(true); await fl.sync(); await fl.detectChip(); await fl.spiAttach();
    const orig = rom.onPacket.bind(rom);
    rom.onPacket = (p) => { if (p[1] === 0x13) rom.flash[0x2000] ^= 0xFF; orig(p); };
    await assert.rejects(() => fl.writeFlash(crypto.randomBytes(5000), 0x2000), /Ellenőrzési hiba/);
  });
  await test('időtúllépés, ha nincs bootloader', async () => {
    const rom = new FakeRom('ESP32-C6');
    const fl = makeFlasher(rom);
    rom.inBoot = false; rom.setSignals = () => {};
    await assert.rejects(() => fl.sync(2), /Időtúllépés/);
  });
  // ESP32-C3/C6/S3 USB-Serial-JTAG vonalmodell. quirk=true: Windows usbser.sys – az RTS csak DTR-hívással jut ki.
  // Közös {dtr, rts} hívásnál (Chrome sorrend) előbb a DTR megy ki. A port megnyitásakor DTR=RTS=1.
  class UsbJtagLines {
    // RTS=0,DTR=0: letöltési jelző törlése · RTS=0,DTR=1: jelző beállítása · RTS=1,DTR=0: chip reset (belépéskor)
    constructor(quirk) { this.quirk = quirk; this.dtr = true; this.rts = true; this.last = [1, 1]; this.flag = false; this.mode = 'app'; this.boots = 0; this.sent = []; }
    async setSignals(s) {
      if ('dataTerminalReady' in s) { this.dtr = s.dataTerminalReady; this.send(); }
      if ('requestToSend' in s) { this.rts = s.requestToSend; if (!this.quirk) this.send(); }
    }
    send() {
      const d = this.dtr ? 1 : 0, r = this.rts ? 1 : 0;
      this.sent.push([d, r]);
      if (!d && !r) this.flag = false;
      if (d && !r) this.flag = true;
      if (!d && r && !(this.last[0] === 0 && this.last[1] === 1)) { this.mode = this.flag ? 'download' : 'app'; this.boots++; }
      this.last = [d, r];
    }
  }
  const LINK = require('../app/src/link.js');
  for (const quirk of [true, false]) {
    const tag = quirk ? 'Windows usbser' : 'más rendszer';
    await test(`USB-JTAG reset: letöltési mód, majd normál indulás (${tag})`, async () => {
      const L = new UsbJtagLines(quirk);
      const fl = new F.EspFlasher({ write: async () => {}, setSignals: (s) => L.setSignals(s) });
      await fl.resetToBootloader(true);
      assert.strictEqual(L.mode, 'download', 'bootloaderbe lépett');
      await fl.hardReset(true);
      assert.strictEqual(L.mode, 'app', 'a telepítés után a firmware indul, nem marad bootloaderben');
      assert.strictEqual(L.boots, 2, 'pontosan két reset (be a bootloaderbe, ki belőle)');
    });
    await test(`rebootPort: bootloaderben ragadt lap újraindítása (${tag})`, async () => {
      const L = new UsbJtagLines(quirk); L.mode = 'download';
      await F.rebootPort({ getInfo: () => ({ usbVendorId: 0x303A }), setSignals: (s) => L.setSignals(s) });
      assert.strictEqual(L.mode, 'app');
      assert.strictEqual(L.boots, 1);
    });
    await test(`online kapcsolódás nem indítja újra és nem tartja resetben a PLC-t (${tag})`, async () => {
      const L = new UsbJtagLines(quirk);
      await LINK.releaseLines({ setSignals: (s) => L.setSignals(s) });
      assert.strictEqual(L.boots, 0, 'nem volt reset (a futó program nem indul újra)');
      assert.ok(!L.flag, 'letöltési jelző nincs beállva');
      assert.deepStrictEqual(L.sent[L.sent.length - 1], [0, 0], 'a végén DTR=0, RTS=0 van kint');
    });
  }
  await test('OTA: az alkalmazás-kép kivágása az összefésült képből (hossz az ESP-fejlécből)', async () => {
    // 2 szegmens (10 + 7 bájt), SHA-256 hozzáfűzve: 24 + 18 + 7 = 49 + 8 = 57 → +1 → 64-re kerekítve = 64, + 32 = 96
    const app = new Uint8Array(96).fill(0x11);
    app.set([0xE9, 2, 2, 0x20, 0, 0, 0, 0], 0); app[23] = 1;
    app.set([0, 0, 0, 0, 10, 0, 0, 0], 24); app.set([0, 0, 0, 0, 7, 0, 0, 0], 42);
    const merged = new Uint8Array(F.APP_OFFSET + 80).fill(0xFF);   // a vége levágva (0xFF)
    merged[0] = 0xE9; merged[0x8000] = 0xAA; merged[0x8001] = 0x50; merged.set(app.subarray(0, 80), F.APP_OFFSET);
    const out = F.appImage(merged);
    assert.strictEqual(out.length, 96);
    assert.deepStrictEqual(Array.from(out.subarray(0, 80)), Array.from(app.subarray(0, 80)));
    assert.ok(out.subarray(80).every((b) => b === 0xFF), 'a levágott vég 0xFF-fel pótolva');
    assert.strictEqual(F.appImage(app).length, 96, 'önálló alkalmazás-kép is jó');
    assert.throws(() => F.appImage(new Uint8Array(100)), /Nem ESP/);
  });
  console.log(`\n${passed} teszt sikeres` + (process.exitCode ? ', VAN HIBA!' : '.'));
})();
