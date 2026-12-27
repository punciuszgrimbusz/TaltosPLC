/*
 * TaltosPLC Studio - ESP32 firmware-feltöltő (az ESP gyári ROM-bootloaderének protokollja)
 *
 * A protokoll az Espressif esptool leírását követi: SLIP keretezés, SYNC, SPI_ATTACH,
 * SPI_SET_PARAMS, FLASH_DEFL_BEGIN/DATA (zlib-tömörített írás), SPI_FLASH_MD5 ellenőrzés.
 * Csak a ROM-bootloadert használja (nincs letöltött "stub"), így egyszerű és robusztus.
 *
 * Szállítóréteg: { write(Uint8Array): Promise, setSignals({dataTerminalReady, requestToSend}): Promise }
 * és a beérkező bájtokat a feed() kapja.
 * Licenc: MIT
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TPLC_FLASH = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CMD = {
    FLASH_BEGIN: 0x02, FLASH_DATA: 0x03, FLASH_END: 0x04, SYNC: 0x08, READ_REG: 0x0A,
    SPI_SET_PARAMS: 0x0B, SPI_ATTACH: 0x0D, CHANGE_BAUDRATE: 0x0F,
    FLASH_DEFL_BEGIN: 0x10, FLASH_DEFL_DATA: 0x11, FLASH_DEFL_END: 0x12, SPI_FLASH_MD5: 0x13, GET_SECURITY_INFO: 0x14,
  };
  const FLASH_WRITE_SIZE = 0x400;
  const CHIP_DETECT_MAGIC_REG = 0x40001000;
  // GET_SECURITY_INFO chip_id -> lapka
  const CHIP_IDS = { 2: 'ESP32-S2', 5: 'ESP32-C3', 9: 'ESP32-S3', 12: 'ESP32-C2', 13: 'ESP32-C6', 16: 'ESP32-H2', 18: 'ESP32-P4', 23: 'ESP32-C5' };
  const ESP32_MAGIC = 0x00F01D83;
  const ERASE_TIMEOUT_PER_MB = 40000, MD5_TIMEOUT_PER_MB = 8000, DEFAULT_TIMEOUT = 3000;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const u32 = (v) => [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF];
  const rd32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

  class FlashError extends Error {}

  function slipEncode(bytes) {
    const out = [0xC0];
    for (const b of bytes) {
      if (b === 0xC0) out.push(0xDB, 0xDC);
      else if (b === 0xDB) out.push(0xDB, 0xDD);
      else out.push(b);
    }
    out.push(0xC0);
    return Uint8Array.from(out);
  }
  class SlipDecoder {
    constructor(onPacket) { this.buf = null; this.esc = false; this.onPacket = onPacket; this.text = ''; }
    push(bytes) {
      for (const b of bytes) {
        if (this.buf === null) {
          if (b === 0xC0) { this.buf = []; this.esc = false; }
          else if (this.text.length < 4000) this.text += String.fromCharCode(b); // rendszerindítási napló
          continue;
        }
        if (this.esc) {
          this.esc = false;
          if (b === 0xDC) this.buf.push(0xC0);
          else if (b === 0xDD) this.buf.push(0xDB);
          else { this.buf = null; continue; } // hibás escape: eldobjuk
        } else if (b === 0xDB) this.esc = true;
        else if (b === 0xC0) {
          if (this.buf.length) this.onPacket(Uint8Array.from(this.buf));
          this.buf = this.buf.length ? null : []; // két egymás utáni C0: új keret kezdete
        } else this.buf.push(b);
      }
    }
  }

  function checksum(data) { let s = 0xEF; for (const b of data) s ^= b; return s; }

  // zlib (RFC 1950) tömörítés – a ROM ezt várja (mint a Python zlib.compress)
  async function zlibCompress(data) {
    if (typeof CompressionStream !== 'undefined') {
      const cs = new CompressionStream('deflate');
      const out = new Response(new Blob([data]).stream().pipeThrough(cs));
      return new Uint8Array(await out.arrayBuffer());
    }
    if (typeof require === 'function') return new Uint8Array(require('zlib').deflateSync(data, { level: 9 }));
    throw new FlashError('A böngésző nem támogatja a tömörítést (CompressionStream).');
  }

  // MD5 (az írás ellenőrzéséhez; a ROM hexa szövegként adja vissza)
  function md5Hex(data) {
    const K = new Uint32Array(64), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0;
    const len = data.length, nBlk = ((len + 8) >> 6) + 1;
    const W = new Uint32Array(nBlk * 16);
    for (let i = 0; i < len; i++) W[i >> 2] |= data[i] << ((i % 4) * 8);
    W[len >> 2] |= 0x80 << ((len % 4) * 8);
    W[nBlk * 16 - 2] = (len * 8) >>> 0;
    W[nBlk * 16 - 1] = Math.floor(len / 0x20000000) >>> 0;
    let a0 = 0x67452301, b0 = 0xEFCDAB89, c0 = 0x98BADCFE, d0 = 0x10325476;
    for (let blk = 0; blk < nBlk; blk++) {
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; }
        else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        const s = S[(i >> 4) * 4 + (i % 4)];
        const tmp = D; D = C; C = B;
        const x = (A + F + K[i] + W[blk * 16 + g]) >>> 0;
        B = (B + ((x << s) | (x >>> (32 - s)))) >>> 0;
        A = tmp;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    return [a0, b0, c0, d0].map((v) => u32(v).map((x) => x.toString(16).padStart(2, '0')).join('')).join('');
  }

  class EspFlasher {
    constructor(transport, opts) {
      this.t = transport;
      this.opts = opts || {};
      this.log = this.opts.log || (() => {});
      this.queue = [];
      this.waiter = null;
      this.slip = new SlipDecoder((p) => this._onPacket(p));
      this.chip = null;
      this.dtr = false;
    }
    feed(bytes) { this.slip.push(bytes); }
    _onPacket(p) {
      if (p.length < 8 || p[0] !== 0x01) return;
      this.queue.push(p);
      if (this.waiter) { const w = this.waiter; this.waiter = null; w(); }
    }
    async _next(timeout) {
      const end = Date.now() + timeout;
      while (!this.queue.length) {
        const left = end - Date.now();
        if (left <= 0) throw new FlashError('Időtúllépés: nem válaszol az ESP bootloadere.');
        await new Promise((res) => { this.waiter = res; setTimeout(() => { if (this.waiter === res) { this.waiter = null; res(); } }, left); });
      }
      return this.queue.shift();
    }
    flushInput() { this.queue = []; }

    // Parancs küldése, válasz { val, data } – az eltérő műveletkódú válaszokat átugorja
    async command(op, data, chk, timeout) {
      data = data || [];
      const pkt = [0x00, op, data.length & 0xFF, (data.length >> 8) & 0xFF, ...u32(chk || 0), ...data];
      await this.t.write(slipEncode(pkt));
      const end = Date.now() + (timeout || DEFAULT_TIMEOUT);
      for (;;) {
        const p = await this._next(Math.max(1, end - Date.now()));
        if (p[1] !== op) {
          if (p.length >= 10 && p[8] !== 0 && p[9] === 0x05) throw new FlashError(`A bootloader nem ismeri a parancsot (0x${op.toString(16)}).`);
          continue;
        }
        return { val: rd32(p, 4), data: p.subarray(8) };
      }
    }
    async check(desc, op, data, chk, respLen, timeout) {
      const r = await this.command(op, data, chk, timeout);
      respLen = respLen || 0;
      const st = r.data.length >= respLen + 2 ? r.data.subarray(respLen, respLen + 2) : r.data.subarray(0, 2);
      if (st.length < 2 || st[0] !== 0) throw new FlashError(`${desc} sikertelen (hibakód: 0x${(st[1] || 0).toString(16)}).`);
      return respLen ? r.data.subarray(0, respLen) : r.val;
    }

    // --- újraindítás bootloader (letöltési) módba ---
    // Windows usbser.sys: az RTS változását csak egy DTR-hívás küldi ki a lapnak, ezért RTS után
    // a DTR-t (változatlan értékkel) újra beállítjuk – ugyanígy csinálja az esptool és az esptool-js.
    async setRTS(v) { await this.t.setSignals({ requestToSend: v }); await this.setDTR(this.dtr); }
    async setDTR(v) { this.dtr = v; await this.t.setSignals({ dataTerminalReady: v }); }
    async resetToBootloader(usbJtag) {
      if (usbJtag) {
        // ESP32-C3/C6/S3 beépített USB-Serial-JTAG (esptool USBJTAGSerialReset)
        await this.setRTS(false); await this.setDTR(false); await sleep(100);
        await this.setDTR(true); await this.setRTS(false); await sleep(100);
        await this.setRTS(true); await this.setDTR(false); await this.setRTS(true); await sleep(100);
        await this.setDTR(false); await this.setRTS(false);
      } else {
        // klasszikus USB-UART híd (CP210x, CH340) két tranzisztoros automatikus reset áramkörrel
        await this.setDTR(false); await this.setRTS(true); await sleep(100);
        await this.setDTR(true); await this.setRTS(false); await sleep(50);
        await this.setDTR(false);
      }
      await sleep(80);
    }
    async hardReset(usbJtag) {
      // DTR=0 előbb: így nem megy át DTR=1/RTS=0 (BOOT-láb) állapoton, ami a következő resetnél letöltési módot adna
      await this.setDTR(false);
      await this.setRTS(true); await sleep(usbJtag ? 200 : 100);
      await this.setRTS(false);
      await sleep(usbJtag ? 200 : 50);
    }

    async sync(attempts) {
      const payload = [0x07, 0x07, 0x12, 0x20].concat(new Array(32).fill(0x55));
      let last = null;
      for (let i = 0; i < (attempts || 7); i++) {
        this.flushInput();
        try {
          await this.command(CMD.SYNC, payload, 0, 120);
          await sleep(60); // a ROM több SYNC választ is küld – ezeket eldobjuk
          this.flushInput();
          return true;
        } catch (e) { last = e; await sleep(50); }
      }
      throw last || new FlashError('Nem sikerült szinkronizálni a bootloaderrel.');
    }

    async detectChip() {
      try {
        const d = await this.check('Lapka azonosítása', CMD.GET_SECURITY_INFO, [], 0, 20);
        const id = rd32(d, 12);
        this.chip = { name: CHIP_IDS[id] || `ismeretlen (${id})`, id, extParams: true };
        return this.chip;
      } catch (e) {
        if (!/nem ismeri|sikertelen/.test(e.message)) throw e;
        this.flushInput();
        await sleep(200);
        this.flushInput();
      }
      const magic = await this.command(CMD.READ_REG, u32(CHIP_DETECT_MAGIC_REG), 0, DEFAULT_TIMEOUT);
      if (magic.val === ESP32_MAGIC) { this.chip = { name: 'ESP32', id: 0, extParams: false }; return this.chip; }
      this.chip = { name: `ismeretlen (0x${magic.val.toString(16)})`, id: -1, extParams: true };
      return this.chip;
    }

    async spiAttach() { await this.check('SPI flash csatolása', CMD.SPI_ATTACH, [...u32(0), 0, 0, 0, 0]); }
    async setFlashParams(size) {
      await this.check('Flash paraméterek', CMD.SPI_SET_PARAMS, [...u32(0), ...u32(size), ...u32(64 * 1024), ...u32(4096), ...u32(256), ...u32(0xFFFF)]);
    }

    // Tömörített írás + MD5 ellenőrzés
    async writeFlash(image, offset, onProgress) {
      const comp = await zlibCompress(image);
      const numBlocks = Math.ceil(comp.length / FLASH_WRITE_SIZE);
      const eraseSize = Math.ceil(image.length / FLASH_WRITE_SIZE) * FLASH_WRITE_SIZE;
      const params = [...u32(eraseSize), ...u32(numBlocks), ...u32(FLASH_WRITE_SIZE), ...u32(offset)];
      if (!this.chip || this.chip.extParams) params.push(...u32(0));
      this.log(`Törlés és írás: ${image.length} bájt (${comp.length} bájt tömörítve)…`);
      if (onProgress) onProgress(0, 'Törlés…');
      await this.check('Írás indítása (törlés)', CMD.FLASH_DEFL_BEGIN, params, 0, 0, Math.max(DEFAULT_TIMEOUT, eraseSize / 1048576 * ERASE_TIMEOUT_PER_MB));
      for (let seq = 0; seq < numBlocks; seq++) {
        const block = comp.subarray(seq * FLASH_WRITE_SIZE, Math.min(comp.length, (seq + 1) * FLASH_WRITE_SIZE));
        let ok = false, err = null;
        for (let attempt = 0; attempt < 3 && !ok; attempt++) {
          try {
            await this.check(`Írás (${seq + 1}/${numBlocks}. blokk)`, CMD.FLASH_DEFL_DATA, [...u32(block.length), ...u32(seq), ...u32(0), ...u32(0), ...block], checksum(block), 0, 10000);
            ok = true;
          } catch (e) { err = e; this.flushInput(); }
        }
        if (!ok) throw err;
        if (onProgress) onProgress((seq + 1) / numBlocks, 'Írás…');
      }
      if (onProgress) onProgress(1, 'Ellenőrzés…');
      const expect = md5Hex(image);
      const r = await this.check('Ellenőrzés (MD5)', CMD.SPI_FLASH_MD5, [...u32(offset), ...u32(image.length), ...u32(0), ...u32(0)], 0, 32, Math.max(DEFAULT_TIMEOUT, image.length / 1048576 * MD5_TIMEOUT_PER_MB));
      const got = String.fromCharCode(...r).toLowerCase();
      if (got !== expect) throw new FlashError(`Ellenőrzési hiba: a felírt adat eltér (MD5 ${got} ≠ ${expect}).`);
      this.log('Ellenőrzés rendben (MD5 ' + expect + ').');
      return { md5: expect, compressed: comp.length };
    }
  }

  // Teljes folyamat Web Serial porton: bootloader -> azonosítás -> írás -> ellenőrzés -> újraindítás
  async function flashWebSerial(port, image, opts) {
    opts = opts || {};
    const log = opts.log || (() => {});
    const progress = opts.onProgress || (() => {});
    const info = port.getInfo ? port.getInfo() : {};
    const usbJtag = info.usbVendorId === 0x303A;
    await port.open({ baudRate: 115200, bufferSize: 16384 });
    const writer = port.writable.getWriter();
    let reader = null, stop = false;
    const fl = new EspFlasher({ write: (b) => writer.write(b), setSignals: (s) => port.setSignals(s) }, { log });
    const readLoop = (async () => {
      let gaps = 0;
      while (!stop) {
        // keretezési hiba (RESET-kor) után a port.readable átmenetileg null lehet: várunk rá, nem lépünk ki
        const rs = port.readable;
        if (!rs) { if (++gaps > 200) break; await sleep(25); continue; }
        reader = rs.getReader();
        try { for (;;) { const { value, done } = await reader.read(); if (done) break; if (value) fl.feed(value); } }
        catch (e) { /* port bezárva */ }
        finally { try { reader.releaseLock(); } catch (e) { /* */ } }
        if (!stop) await sleep(50);
      }
    })();
    const cleanup = async () => {
      stop = true;
      try { if (reader) await reader.cancel(); } catch (e) { /* */ }
      try { writer.releaseLock(); } catch (e) { /* */ }
      await readLoop.catch(() => {});
      try { await port.close(); } catch (e) { /* */ }
    };
    let synced = false, writing = false;
    try {
      progress(0, 'Bootloader indítása…');
      log(usbJtag ? 'Beépített USB (USB-Serial-JTAG) – automatikus újraindítás letöltési módba.' : 'USB-UART híd – automatikus újraindítás letöltési módba.');
      for (let attempt = 0; attempt < 3 && !synced; attempt++) {
        if (!opts.manualBoot) await fl.resetToBootloader(usbJtag);
        try { await fl.sync(6); synced = true; } catch (e) { log('Nincs válasz, újrapróbálom…'); }
      }
      if (!synced) throw new FlashError('Nem sikerült a lapot letöltési módba léptetni. Tartsd nyomva a BOOT gombot, nyomd meg a RESET-et, engedd el a BOOT-ot, majd próbáld újra a „kézi letöltési mód” bejelölésével.');
      const chip = await fl.detectChip();
      log('Csatlakoztatott lapka: ' + chip.name);
      if (opts.expectChip && chip.name !== opts.expectChip) throw new FlashError(`A csatlakoztatott lapka ${chip.name}, de a kiválasztott firmware ${opts.expectChip}-hez készült.`);
      await fl.spiAttach();
      await fl.setFlashParams(opts.flashSize || 4 * 1024 * 1024);
      writing = true;
      const r = await fl.writeFlash(image, opts.offset || 0, (f, phase) => progress(f, phase));
      progress(1, 'Újraindítás…');
      await fl.hardReset(usbJtag);
      log('Kész – az ESP újraindult.');
      return Object.assign({ chip: chip.name }, r);
    } catch (e) {
      // az írás előtt álltunk le (pl. másik lapka): a lapon a régi firmware ép, ne maradjon letöltő módban. Kézi módnál, ha a lap nem
      // válaszolt, nem nyúlunk hozzá; megkezdett írás után a lap maradjon letöltő módban, hogy a feltöltés megismételhető legyen.
      if (!writing && (synced || !opts.manualBoot)) {
        try { await fl.hardReset(usbJtag); if (synced) log('A lapra nem írtam semmit, újraindítottam: a rajta lévő firmware fut tovább.'); } catch (e2) { /* a port már nem él */ }
      }
      throw e;
    } finally {
      await cleanup();
    }
  }

  // Normál újraindítás (nem letöltési mód) egy már megnyitott porton – pl. ha a lap bootloaderben ragadt
  async function rebootPort(port) {
    const fl = new EspFlasher({ write: async () => {}, setSignals: (s) => port.setSignals(s) });
    const info = port.getInfo ? port.getInfo() : {};
    await fl.hardReset(info.usbVendorId === 0x303A);
  }

  // Firmware-frissítés hálózaton (OTA, fw 0.6.0): az összefésült (0x0-tól kezdődő) képből az alkalmazás-rész kivágása.
  // Az alkalmazás a 0x10000-es címen kezdődik (Default partíciós séma); a hossza az ESP-képformátumból: 24 bájtos fejléc
  // (1. bájt = szegmensek száma, 23. = SHA-256 hozzáfűzve), szegmensenként 8 bájt + adat, utána az ellenőrzőösszeg 16 bájtra
  // kerekítve, végül (ha jelzi) a 32 bájtos SHA-256. A levágott (0xFF) végű képnél a hiányzó rész 0xFF-fel pótolva.
  const APP_OFFSET = 0x10000;
  function appImage(merged, offset) {
    const off = offset === undefined ? APP_OFFSET : offset;
    // összefésült kép: a 0x8000-es címen a partíciós tábla (AA 50), a 0x10000-esen az alkalmazás
    if (merged.length > off && merged[off] === 0xE9 && merged[0x8000] === 0xAA && merged[0x8001] === 0x50) merged = merged.subarray(off);
    else if (merged[0] !== 0xE9) throw new FlashError('Nem ESP-alkalmazáskép');
    const segs = merged[1];
    if (!segs || segs > 16) throw new FlashError('Hibás ESP-képfejléc');
    let pos = 24;
    for (let i = 0; i < segs; i++) {
      if (pos + 8 > merged.length) throw new FlashError('Csonka ESP-kép');
      const len = merged[pos + 4] | (merged[pos + 5] << 8) | (merged[pos + 6] << 16) | (merged[pos + 7] << 24);
      if (len < 0 || len > 0x400000) throw new FlashError('Hibás szegmens az ESP-képben');
      pos += 8 + len;
    }
    pos = (pos + 16) & ~15;              // ellenőrzőösszeg: a vége 16 bájtra igazítva
    if (merged[23] === 1) pos += 32;     // SHA-256
    if (pos > 0x400000) throw new FlashError('Túl nagy ESP-kép');
    const out = new Uint8Array(pos).fill(0xFF);
    out.set(merged.subarray(0, Math.min(pos, merged.length)));
    return out;
  }

  return { rebootPort, EspFlasher, FlashError, flashWebSerial, slipEncode, SlipDecoder, md5Hex, zlibCompress, checksum, appImage, APP_OFFSET, CMD, CHIP_IDS };
});
