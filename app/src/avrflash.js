/*
 * TaltosPLC Studio – Arduino Uno / Nano (ATmega328P) firmware-feltöltő és USB-s beállító a Táltos IO-N modulhoz
 *
 * Feltöltés: az Arduino-bootloaderek (Uno és új Nano: optiboot, 115200 baud; régi Nano: ATmegaBOOT, 57600 baud)
 * STK500 v1 protokollja – ugyanaz, amit az Arduino IDE (avrdude -c arduino) használ: újraindítás a DTR/RTS vonallal,
 * GET_SYNC, aláírás olvasása (1E 95 0F = ATmega328P), lapok (128 bájt) írása és visszaolvasása, kilépés.
 * Beállítás USB-n: a modul firmware-e a hardveres soros porton beszél, ami az USB-n is kint van, ezért a Studio
 * Modbus RTU-val közvetlenül eléri – a 248-as szervizcímen, amire a modul a saját címétől függetlenül válaszol.
 *
 * Szállítóréteg (Node-tesztben is): { write(Uint8Array): Promise, setSignals(obj): Promise } + feed(bájtok) a bejövőkre.
 * Licenc: MIT
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TPLC_AVR = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  class AvrError extends Error {}

  const STK = { OK: 0x10, INSYNC: 0x14, NOSYNC: 0x15, EOP: 0x20, GET_SYNC: 0x30, ENTER_PROG: 0x50, LEAVE_PROG: 0x51, LOAD_ADDRESS: 0x55, PROG_PAGE: 0x64, READ_PAGE: 0x74, READ_SIGN: 0x75 };
  const SIG_328P = [0x1E, 0x95, 0x0F];
  const PAGE = 128;
  // a bootloader előtti szabad hely: optiboot 0x7E00, régi Nano-bootloader (2 kB) 0x7800 – a biztonság kedvéért a kisebb
  const MAX_APP = 0x7800;

  // Lapok: a Studio a manifestben ezek közül adja a .hex-et
  const BOARDS = {
    uno: { name: 'Arduino Uno', bauds: [115200, 57600], file: 'TaltosIO-N_uno.hex' },   // 57600: régi bootloaderes klónok
    nano: { name: 'Arduino Nano', bauds: [115200, 57600], file: 'TaltosIO-N_nano.hex', hint: 'új (optiboot) és régi bootloader is – a Studio mindkettőt kipróbálja' },
  };

  // ---- Intel HEX ---------------------------------------------------------------------------------------------------
  function parseHex(text) {
    const mem = new Uint8Array(0x8000).fill(0xFF);
    let base = 0, top = 0, eof = false;
    const lines = String(text).split(/\r?\n/);
    for (let li = 0; li < lines.length; li++) {
      const l = lines[li].trim();
      if (!l) continue;
      if (l[0] !== ':' || l.length < 11 || (l.length - 1) % 2) throw new AvrError(`Hibás HEX-sor (${li + 1}.)`);
      const b = [];
      for (let i = 1; i < l.length; i += 2) { const v = parseInt(l.substr(i, 2), 16); if (Number.isNaN(v)) throw new AvrError(`Hibás HEX-sor (${li + 1}.)`); b.push(v); }
      const n = b[0], addr = (b[1] << 8) | b[2], type = b[3];
      if (b.length !== n + 5) throw new AvrError(`Hibás HEX-sorhossz (${li + 1}.)`);
      if ((b.reduce((s, x) => s + x, 0) & 0xFF) !== 0) throw new AvrError(`Hibás HEX-ellenőrzőösszeg (${li + 1}.)`);
      if (type === 0) {
        const a = base + addr;
        if (a + n > mem.length) throw new AvrError('A HEX-fájl túl nagy egy ATmega328P-hez.');
        for (let i = 0; i < n; i++) mem[a + i] = b[4 + i];
        top = Math.max(top, a + n);
      } else if (type === 1) { eof = true; break; }
      else if (type === 2) base = ((b[4] << 8) | b[5]) << 4;
      else if (type === 4) base = ((b[4] << 8) | b[5]) << 16;
      // 3, 5: indítási cím – AVR-nél nincs jelentősége
    }
    if (!eof) throw new AvrError('Hiányzik a HEX-fájl vége (sérült vagy csonka fájl).');
    if (!top) throw new AvrError('Üres HEX-fájl.');
    return mem.slice(0, top);
  }

  // ---- Bejövő bájtok puffere időtúllépéssel -----------------------------------------------------------------------------
  class RxBuf {
    constructor() { this.q = []; this.waiter = null; this.total = 0; this.first = []; }
    feed(bytes) { for (const x of bytes) { this.q.push(x); this.total++; if (this.first.length < 16) this.first.push(x); } if (this.waiter) { const w = this.waiter; this.waiter = null; w(); } }
    drain() { this.q.length = 0; }
    async read(n, ms) {
      const end = Date.now() + ms;
      while (this.q.length < n) {
        const left = end - Date.now();
        if (left <= 0) return null;
        await new Promise((r) => { this.waiter = r; setTimeout(r, left); });
      }
      return this.q.splice(0, n);
    }
    async readAll(ms) { await sleep(ms); return this.q.splice(0, this.q.length); }
  }

  // ---- STK500 v1 -------------------------------------------------------------------------------------------------------
  class Stk500 {
    constructor(io, opts) { this.io = io; this.rx = new RxBuf(); this.log = (opts && opts.log) || (() => {}); }
    feed(b) { this.rx.feed(b); }
    async cmd(bytes, nData, ms) {
      await this.io.write(Uint8Array.from(bytes.concat([STK.EOP])));
      const r = await this.rx.read(2 + nData, ms || 500);
      if (!r) throw new AvrError('Nincs válasz a bootloadertől.');
      if (r[0] !== STK.INSYNC || r[r.length - 1] !== STK.OK) throw new AvrError('Váratlan válasz a bootloadertől: ' + r.map((x) => x.toString(16).padStart(2, '0')).join(' '));
      return r.slice(1, 1 + nData);
    }
    // újraindítás: a DTR (és RTS) le, majd fel – az Arduino lapon egy kondenzátor ebből RESET-impulzust csinál
    // A jeleket külön hívásban állítjuk (előbb RTS, aztán DTR): Windows usbser.sys alatt a közös hívás nem mindig jut ki.
    // settleMs: a RESET után ennyit várunk az első szinkron előtt (az optiboot indításkor villogtat, közben a UART-ja
    // csak 3 bájtot tart meg – a túl korai, sűrű kérésektől hibás keretet lát, és a bootloader kilép).
    async reset(settleMs) {
      await this.io.setSignals({ requestToSend: false });
      await this.io.setSignals({ dataTerminalReady: false });
      await sleep(250);
      await this.io.setSignals({ requestToSend: true });
      await this.io.setSignals({ dataTerminalReady: true });
      await sleep(settleMs === undefined ? 50 : settleMs);
      this.rx.drain();
    }
    // Egyszerre csak egy kérés van úton: a következő csak a válasz idejének lejárta után megy ki
    async sync(tries, ms) {
      for (let i = 0; i < (tries || 10); i++) {
        this.rx.drain();
        await this.io.write(Uint8Array.from([STK.GET_SYNC, STK.EOP]));
        const r = await this.rx.read(2, ms || 200);
        if (r && r[0] === STK.INSYNC && r[1] === STK.OK) { await sleep(20); this.rx.drain(); return true; }
      }
      return false;
    }
    async signature() { return this.cmd([STK.READ_SIGN], 3); }
    async loadAddress(byteAddr) { const w = byteAddr >> 1; await this.cmd([STK.LOAD_ADDRESS, w & 0xFF, (w >> 8) & 0xFF], 0); }
    async writePage(addr, data) { await this.loadAddress(addr); await this.cmd([STK.PROG_PAGE, 0, data.length, 0x46].concat(Array.from(data)), 0, 1000); }
    async readPage(addr, n) { await this.loadAddress(addr); return this.cmd([STK.READ_PAGE, 0, n, 0x46], n, 1000); }
    async program(img, progress) {
      const pages = Math.ceil(img.length / PAGE);
      const padded = new Uint8Array(pages * PAGE).fill(0xFF); padded.set(img);
      await this.cmd([STK.ENTER_PROG], 0);
      for (let p = 0; p < pages; p++) { await this.writePage(p * PAGE, padded.subarray(p * PAGE, (p + 1) * PAGE)); progress((p + 1) / pages / 2, 'Írás'); }
      for (let p = 0; p < pages; p++) {
        const got = await this.readPage(p * PAGE, PAGE);
        for (let i = 0; i < PAGE; i++) if (got[i] !== padded[p * PAGE + i]) throw new AvrError(`Ellenőrzési hiba a 0x${(p * PAGE + i).toString(16)} címen – próbáld újra.`);
        progress(0.5 + (p + 1) / pages / 2, 'Ellenőrzés');
      }
      await this.cmd([STK.LEAVE_PROG], 0);
    }
  }

  // ---- Web Serial: port megnyitása, olvasó ciklus ----------------------------------------------------------------------------
  // Megnyitás. Ha ugyanez az oldal hagyta nyitva (pl. egy sikertelen PLC-kapcsolódás), bezárjuk és újranyitjuk;
  // ha más program fogja (NetworkError), érthető hibaüzenet.
  async function openRaw(port, baud) {
    try { await port.open({ baudRate: baud, bufferSize: 4096 }); return; }
    catch (e) {
      if (e && e.name === 'InvalidStateError') {
        try { await port.close(); }
        catch (e2) { throw new AvrError('A portot ez a Studio-oldal tartja nyitva (például PLC-kapcsolat vagy egy félbemaradt művelet). Bontsd a PLC-kapcsolatot, vagy töltsd újra az oldalt (F5), és próbáld újra.'); }
        await port.open({ baudRate: baud, bufferSize: 4096 });
        return;
      }
      if (e && e.name === 'NetworkError') throw new AvrError('A Windows nem engedi megnyitni a portot, mert egy másik program használja. Ilyen lehet az Arduino IDE (főleg a soros monitor vagy a soros plotter), egy másik böngészőlap vagy -ablak a Studióval, a Studio asztali változata, vagy 3D-nyomtató-, Cura-szerű program. Zárd be ezeket, húzd ki és dugd vissza az USB-kábelt, és próbáld újra.');
      throw e;
    }
  }
  async function openPort(port, baud, sink) {
    await openRaw(port, baud);
    const writer = port.writable.getWriter();
    let reader = null, stop = false;
    const stats = { bytes: 0, errors: [], restarts: 0, gaps: 0 };
    // Az olvasó ciklus a nem végzetes hibák (keretezési hiba, megszakítás – a RESET-kor gyakori) után új olvasót kér; ha a
    // port.readable átmenetileg null, vár rá (nem lép ki), így a RESET utáni válasz sem vész el.
    const loop = (async () => {
      while (!stop) {
        const rs = port.readable;
        if (!rs) { stats.gaps++; if (stats.gaps > 200) break; await sleep(25); continue; }
        reader = rs.getReader();
        try { for (;;) { const { value, done } = await reader.read(); if (done) break; if (value && value.length) { stats.bytes += value.length; sink(value); } } }
        catch (e) { if (!stop && stats.errors.length < 8) stats.errors.push((e && e.name) || String(e)); }
        finally { try { reader.releaseLock(); } catch (e) { /* */ } }
        if (!stop) { stats.restarts++; await sleep(10); }
      }
    })();
    return {
      stats,
      write: (b) => writer.write(b),
      setSignals: (s) => port.setSignals(s),
      close: async () => {
        stop = true;
        try { if (reader) await reader.cancel(); } catch (e) { /* */ }
        try { writer.releaseLock(); } catch (e) { /* */ }
        await loop.catch(() => {});
        try { await port.close(); } catch (e) { /* */ }
      },
    };
  }

  // A kiválasztott port leírása a naplóhoz (gyártó / USB-soros illesztő), hogy látszódjon, jó portot nyitottunk-e
  const USB_CHIPS = { 0x2341: 'eredeti Arduino (16U2)', 0x2A03: 'eredeti Arduino (16U2)', 0x1A86: 'CH340 (klón)', 0x0403: 'FTDI', 0x10C4: 'CP210x', 0x303A: 'ESP32 (nem Arduino!)' };
  function portLabel(port) {
    let i = {}; try { i = port.getInfo() || {}; } catch (e) { /* */ }
    if (!i.usbVendorId) return 'nem USB-s port (pl. Bluetooth vagy beépített COM) – valószínűleg nem az Arduino!';
    const hx = (x) => (x || 0).toString(16).padStart(4, '0').toUpperCase();
    return `USB ${hx(i.usbVendorId)}:${hx(i.usbProductId)}` + (USB_CHIPS[i.usbVendorId] ? ` – ${USB_CHIPS[i.usbVendorId]}` : '');
  }
  function browserName(ua) { const m = /(Edg|Chrome|Firefox|Electron)\/(\d+)/.exec(ua); return m ? (m[1] === 'Edg' ? 'Edge' : m[1]) + ' ' + m[2] : 'böngésző'; }

  // Feltöltés egy kiválasztott portra. img: a parseHex eredménye; bauds: a próbálandó sebességek
  async function flashWebSerial(port, img, opts) {
    opts = opts || {};
    const log = opts.log || (() => {}), progress = opts.onProgress || (() => {});
    if (img.length > MAX_APP) throw new AvrError(`A firmware (${img.length} bájt) nem fér el a bootloader mellett.`);
    const bauds = opts.bauds || [115200, 57600];
    log('Port: ' + portLabel(port) + (typeof navigator !== 'undefined' && navigator.userAgent ? ' · ' + browserName(navigator.userAgent) : ''));
    for (let bi = 0; bi < bauds.length; bi++) {
      const baud = bauds[bi], last = bi === bauds.length - 1;
      let stk = null;
      let io = await openPort(port, baud, (b) => stk && stk.feed(b));
      stk = new Stk500(io, { log });
      try {
        progress(0, 'Bootloader indítása…');
        log(`Újraindítás és kapcsolódás a bootloaderhez (${baud} baud)…`);
        let ok = false, sigErr = null;
        // 1) RESET a DTR/RTS-sel, több időzítéssel (optiboot / régi bootloader, eredeti 16U2 / CH340 USB-soros illesztő)
        const SETTLE = [100, 400, 50, 800];
        for (let a = 0; a < SETTLE.length && !ok; a++) {
          try { await stk.reset(SETTLE[a]); } catch (e) { if (!sigErr) { sigErr = e; log('A böngésző nem tudta állítani a DTR/RTS jelet: ' + e.message); } await sleep(SETTLE[a]); }
          ok = await stk.sync(2, 400);
        }
        // 2) RESET a port bezárásával és újranyitásával (a meghajtó nyitáskor maga állítja a DTR-t)
        for (const settle of [150, 450]) {
          if (ok) break;
          await io.close(); await sleep(300);
          io = await openPort(port, baud, (b) => stk && stk.feed(b)); stk.io = io;
          await sleep(settle); stk.rx.drain();
          ok = await stk.sync(2, 400);
        }
        // 3) kézi RESET (az utolsó sebességen): a felhasználó nyomja meg a lap RESET gombját
        if (!ok && last && opts.manualMs !== 0) {
          log('Automatikus újraindítás nem sikerült. Nyomd meg MOST a lap RESET gombját (10 másodpercig várok)…');
          progress(0, 'Nyomd meg a RESET gombot!');
          const until = Date.now() + (opts.manualMs || 10000);
          while (!ok && Date.now() < until) ok = await stk.sync(1, 450);
        }
        if (!ok) {
          const rx = stk.rx;
          const st = io.stats || {};
          if (st.errors && st.errors.length) log(`Olvasási hibák a porton: ${st.errors.join(', ')} (újraindított olvasó: ${st.restarts})`);
          log(rx.total ? `A lap ${rx.total} bájtot küldött, de nem bootloader-választ: ${rx.first.map((x) => x.toString(16).padStart(2, '0')).join(' ')}${rx.total > 16 ? ' …' : ''}`
            : `${baud} baudon egyetlen bájt sem jött a laptól.`);
          if (!last) { log(`${baud} baudon nem válaszol – ${bauds[bi + 1]} baudon próbálom (régi bootloader).`); continue; }
          throw new AvrError('A bootloader nem válaszol. Ellenőrizd: jó portot választottál (lásd fent a „Port:” sort)? A D0-ra semmi sincs kötve? Jó lapot választottál? Ha az Arduino IDE-vel sem megy a feltöltés, a lapon nincs bootloader, vagy az USB-soros illesztő hibás.');
        }
        const sig = await stk.signature();
        log('Aláírás: ' + sig.map((x) => x.toString(16).padStart(2, '0').toUpperCase()).join(' ') + (sig.every((x, i) => x === SIG_328P[i]) ? ' (ATmega328P)' : ''));
        if (!sig.every((x, i) => x === SIG_328P[i])) throw new AvrError('Ez nem ATmega328P (Uno/Nano) – a feltöltést leállítottam.');
        await stk.program(img, progress);
        progress(1, 'Kész');
        log(`Kész: ${img.length} bájt felírva és visszaellenőrizve (${baud} baud${baud === 57600 ? ', régi bootloader' : ''}).`);
        return { baud, bytes: img.length, oldBootloader: baud === 57600 };
      } finally { await io.close(); }
    }
    throw new AvrError('A bootloader nem válaszol.');
  }

  // ---- Modbus RTU kliens (beállítás és I/O-próba USB-n) ------------------------------------------------------------------
  const SERVICE_ADDR = 248;
  function crc16(b) { let c = 0xFFFF; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c & 1) ? (c >> 1) ^ 0xA001 : c >> 1; } return c; }
  function frame(bytes) { const c = crc16(bytes); return Uint8Array.from(bytes.concat([c & 0xFF, c >> 8])); }
  class MbClient {
    constructor(io, addr) { this.io = io; this.addr = addr || SERVICE_ADDR; this.rx = new RxBuf(); }
    feed(b) { this.rx.feed(b); }
    async req(pdu, nResp, ms) {
      this.rx.drain();
      await this.io.write(frame([this.addr].concat(pdu)));
      const head = await this.rx.read(2, ms || 300);
      if (!head) throw new AvrError('A modul nem válaszol.');
      if (head[1] & 0x80) { const t = await this.rx.read(3, 100); throw new AvrError('Modbus-kivétel ' + (t ? t[0] : '?')); }
      const rest = await this.rx.read(nResp - 2, 200);
      if (!rest) throw new AvrError('Csonka válasz.');
      const all = head.concat(rest);
      const c = crc16(all.slice(0, -2));
      if (all[all.length - 2] !== (c & 0xFF) || all[all.length - 1] !== (c >> 8)) throw new AvrError('Hibás CRC a válaszban.');
      return all;
    }
    async readRegs(fc, reg, n) { const r = await this.req([fc, reg >> 8, reg & 0xFF, 0, n], 5 + n * 2); const out = []; for (let i = 0; i < n; i++) out.push((r[3 + i * 2] << 8) | r[4 + i * 2]); return out; }
    async writeReg(reg, v) { await this.req([6, reg >> 8, reg & 0xFF, (v >> 8) & 0xFF, v & 0xFF], 8); }
  }
  const CFG_REGS = { slave: 0x0101, baud100: 0x0102, wdMs: 0x0103, diInv: 0x0104, filterMs: 0x0105, dqInv: 0x0106 };
  // a modul adatai: azonosító, verzió, lap, I/O-szám + beállítás
  async function readInfo(mb) {
    const id = await mb.readRegs(4, 8, 5);
    if (id[0] !== 0x5449) throw new AvrError('Nem Táltos IO-N modul válaszolt.');
    const c = await mb.readRegs(3, 0x0101, 6);
    return { fw: `${id[1] >> 8}.${id[1] & 0xFF}`, board: id[2] === 2 ? 'Uno' : id[2] === 1 ? 'Nano' : '?', nDi: id[3] >> 8, nDq: id[3] & 0xFF, nAi: id[4],
      cfg: { slave: c[0], baud: c[1] * 100, wdMs: c[2], diInv: c[3], filterMs: c[4], dqInv: c[5] } };
  }
  // élő kép: DI (bit k = DIk), AI0/AI1, modulállapot, kimenetek
  async function readIo(mb) { const r = await mb.readRegs(4, 1, 5); const d = await mb.readRegs(4, 0, 1); return { ai: [r[0], r[1]], status: r[2], di: r[3], dq: r[4], diS7: d[0] }; }

  // Kapcsolódás a modulhoz USB-n: a port megnyitása újraindítja a lapot (DTR), a bootloader után ~2 s-mal válaszol.
  // A sebességet a megadott listából keresi (a beállított, utána a gyakoriak).
  async function connectModule(port, opts) {
    opts = opts || {};
    const log = opts.log || (() => {});
    const bauds = Array.from(new Set((opts.bauds || []).concat([9600, 19200, 38400, 57600, 115200])));
    for (const baud of bauds) {
      let mb = null;
      const io = await openPort(port, baud, (b) => mb && mb.feed(b));
      mb = new MbClient(io);
      try {
        log(`Kapcsolódás ${baud} baudon…`);
        await sleep(opts.bootMs === undefined ? 2200 : opts.bootMs);   // a megnyitás újraindítja a lapot
        let info = null;
        for (let a = 0; a < 3 && !info; a++) { try { info = await readInfo(mb); } catch (e) { if (/Nem Táltos/.test(e.message)) throw e; await sleep(100); } }
        if (info) { log(`Táltos IO-N (${info.board}, firmware ${info.fw}), cím ${info.cfg.slave}, ${info.cfg.baud} baud.`); return { mb, io, baud, info }; }
      } catch (e) { await io.close(); throw e; }
      await io.close();
    }
    throw new AvrError('A modul nem válaszol USB-n. Ellenőrizd: fent van a Táltos IO-N firmware (1.1 vagy újabb)? A D0-ra kötött RS485-modul ki van húzva?');
  }

  return { portLabel, parseHex, Stk500, RxBuf, MbClient, flashWebSerial, connectModule, readInfo, readIo, CFG_REGS, BOARDS, SIG_328P, SERVICE_ADDR, MAX_APP, AvrError, crc16, frame };
});
