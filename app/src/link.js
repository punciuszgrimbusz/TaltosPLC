/*
 * TaltosPLC Studio - kommunikáció a PLC-vel (protokoll-kliens)
 * A szállítóréteg cserélhető: Web Serial (USB), HTTP (WiFi, mérnöki hozzáférés – fw 0.6.0), tesztben folyamat-cső.
 * Licenc: MIT
 */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./core.js') : root.TPLC);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TPLC_LINK = api;
})(typeof self !== 'undefined' ? self : this, function (TPLC) {
  'use strict';
  const { CMD, frame, FrameParser } = TPLC;

  const STATUS_TEXT = { 0: 'OK', 1: 'Hiba', 2: 'Hibás paraméter', 3: 'Nincs program a PLC-ben', 4: 'Hibás programkép (CRC)', 5: 'Flash írási hiba', 6: 'Ismeretlen parancs' };

  class PlcError extends Error {}

  class PlcLink {
    // transport: { write(Uint8Array): Promise, close(): Promise }  -- az adatokat a feed()-del kapjuk
    constructor(transport) {
      this.t = transport;
      this.kind = transport.kind || 'usb';                  // 'usb' | 'net'
      this.chunk = transport.chunk || 0;                    // egy kérés legnagyobb adatrésze (0 = a parancs saját alapja)
      this.minTimeout = transport.minTimeout || 0;          // hálózaton lassabb a válasz
      this.queue = Promise.resolve();
      this.pending = null;
      this.parser = new FrameParser((cmd, payload) => this._onFrame(cmd, payload));
      this.closed = false;
    }
    feed(bytes) { this.parser.push(bytes); }
    _onFrame(cmd, payload) {
      const p = this.pending;
      if (p && cmd === (p.cmd | 0x80)) {
        this.pending = null;
        clearTimeout(p.timer);
        p.resolve(payload);
      }
    }
    // Egy kérés-válasz, sorba állítva
    request(cmd, payload, timeoutMs) {
      const run = () => new Promise((resolve, reject) => {
        if (this.closed) { reject(new PlcError('Nincs kapcsolat')); return; }
        const timer = setTimeout(() => {
          if (this.pending && this.pending.timer === timer) this.pending = null;
          reject(new PlcError('Nem válaszol a PLC (időtúllépés)'));
        }, Math.max(timeoutMs || 1500, this.minTimeout));
        this.pending = { cmd, resolve, reject, timer };
        Promise.resolve(this.t.write(frame(cmd, payload || []))).catch((e) => { clearTimeout(timer); this.pending = null; reject(e); });
      });
      const pr = this.queue.then(run, run);
      this.queue = pr.catch(() => {});
      return pr;
    }
    async simple(cmd, payload, timeoutMs) {
      const r = await this.request(cmd, payload, timeoutMs);
      if (r[0] !== 0) throw new PlcError(STATUS_TEXT[r[0]] || 'Hiba ' + r[0]);
      return r;
    }
    async info(timeoutMs) {
      const r = await this.request(CMD.INFO, [], timeoutMs);
      const u32 = (o) => (r[o] | (r[o + 1] << 8) | (r[o + 2] << 16) | (r[o + 3] << 24)) >>> 0;
      const str = (o, n) => { const s = r.slice(o, o + n); const z = s.indexOf(0); return new TextDecoder().decode(z >= 0 ? s.slice(0, z) : s); };
      return {
        state: ['STOP', 'RUN', 'HIBA'][r[1]] || '?', hasProgram: !!r[2], crc: u32(4),
        cycleUs: u32(8), cycleMaxUs: u32(12), uptimeMs: u32(16), scans: u32(20),
        firmware: str(24, 12), chip: str(36, 16), programName: str(52, 16), fault: str(68, 64),
        clockJumps: r.length >= 136 ? u32(132) : 0,   // fw 0.3.2: a rendszeróra kiszűrt ugrásai
        // fw 0.3.3: a max. ciklusidő ideje (üzemidő ms), WiFi-átkapcsolás közben volt-e; eltűrt túllépések száma
        cycleMaxAtMs: r.length >= 145 ? u32(136) : 0, sysOverruns: r.length >= 145 ? u32(140) : 0, cycleMaxNet: r.length >= 145 ? !!r[144] : false,
        // fw 0.3.6: az utolsó indulás oka (esp_reset_reason) és – watchdog/összeomlás után – az előző futás utolsó szakaszai
        bootReason: r.length >= 164 ? r[148] : null,
        chipRev: r.length >= 164 && r[153] ? r[153] : null,                 // fw 0.3.7 (0 = régebbi firmware)
        clockFixes: r.length >= 164 && r[153] ? r[154] | (r[155] << 8) : null,
        bootCrumbs: r.length >= 164 && r[149] ? { loop: r[150], net: r[151], path: r[152], loopMs: u32(156), netMs: u32(160) } : null,
        // fw 0.3.9: Modbus RTU master – tételek száma, utolsó hibás tétel és állapota, számlálók
        modbus: r.length >= 180 && r[145] ? { items: r[145], lastErrItem: r[146] === 0xFF ? null : r[146], lastErr: r[147], ok: u32(164), timeouts: u32(168), bad: u32(172), exc: u32(176) } : null,
        // fw 0.5.0: eszközök közti kommunikáció – Modbus-szerver (jelzők bit0 TáltosNet, bit1 TáltosBus, bit2 PUT/GET), TCP-kliensek,
        // a szerver felügyeleti állapota, TáltosNet-partnerek állapota, PUT/GET-kérések (saját) sikeres / hibás
        comm: r.length >= 216 ? { server: { flags: r[196], requests: u32(184), exc: u32(188), putget: u32(192), bad: u32(212), clients: r[197], status: r[198] },
          partners: Array.from(r.slice(200, 200 + Math.min(4, r[199]))), pgOk: u32(204), pgErr: u32(208) } : null,
      };
    }
    run() { return this.simple(CMD.RUN); }
    stop() { return this.simple(CMD.STOP); }
    memReset() { return this.simple(CMD.MEMRESET); }
    async download(image, onProgress) {
      const n = image.length;
      await this.simple(CMD.DL_BEGIN, [n & 0xFF, (n >> 8) & 0xFF, (n >> 16) & 0xFF, n >>> 24], 3000);
      const CH = Math.min(this.chunk || 128, 1024);
      for (let off = 0; off < n; off += CH) {
        const part = image.subarray(off, Math.min(n, off + CH));
        await this.simple(CMD.DL_DATA, [off & 0xFF, (off >> 8) & 0xFF, (off >> 16) & 0xFF, off >>> 24, ...part], 2000);
        if (onProgress) onProgress(Math.min(1, (off + part.length) / n));
      }
      await this.simple(CMD.DL_END, [], 5000);
    }
    // ranges: [{area, off, len}] -> [Uint8Array...]
    async read(ranges) {
      const p = [ranges.length];
      for (const r of ranges) p.push(r.area, r.off & 0xFF, r.off >> 8, r.len & 0xFF, r.len >> 8);
      const res = await this.simple(CMD.READ, p, 1500);
      const out = [];
      let at = 1;
      for (const r of ranges) { out.push(res.slice(at, at + r.len)); at += r.len; }
      return out;
    }
    write(area, off, bytes) { return this.simple(CMD.WRITE, [area, off & 0xFF, off >> 8, bytes.length & 0xFF, bytes.length >> 8, ...bytes]); }
    writeBit(area, off, bit, v) { return this.simple(CMD.WRITE_BIT, [area, off & 0xFF, off >> 8, bit, v ? 1 : 0]); }
    force(area, off, bit, mode) { return this.simple(CMD.FORCE, [area, off & 0xFF, off >> 8, bit, mode]); }
    forceClear() { return this.simple(CMD.FORCE_CLEAR); }
    // ---- HMI-fájlok és hálózat (firmware 0.3.0-tól, csak USB-n) ----
    async uploadFile(id, bytes, onProgress) {
      const n = bytes.length;
      await this.simple(CMD.FILE_BEGIN, [id, n & 0xFF, (n >> 8) & 0xFF, (n >> 16) & 0xFF, n >>> 24], 3000);
      const CH = Math.min(this.chunk || 512, 1024);
      for (let off = 0; off < n; off += CH) {
        const part = bytes.subarray(off, Math.min(n, off + CH));
        await this.simple(CMD.FILE_DATA, [off & 0xFF, (off >> 8) & 0xFF, (off >> 16) & 0xFF, off >>> 24, ...part], 3000);
        if (onProgress) onProgress(Math.min(1, (off + part.length) / n));
      }
      const c = TPLC.crc32(bytes, 0);
      await this.simple(CMD.FILE_END, [c & 0xFF, (c >> 8) & 0xFF, (c >> 16) & 0xFF, c >>> 24], 5000);
    }
    // firmware-frissítés (fw 0.6.0): az alkalmazás-kép (nem az összefésült, 0x10000-tól kezdődő rész) a PLC másik partíciójába;
    // siker után a PLC 1,5 s múlva újraindul (STOP-ban)
    async ota(app, onProgress) {
      const n = app.length, c = TPLC.crc32(app, 0);
      await this.simple(CMD.OTA_BEGIN, [n & 0xFF, (n >> 8) & 0xFF, (n >> 16) & 0xFF, n >>> 24, c & 0xFF, (c >> 8) & 0xFF, (c >> 16) & 0xFF, c >>> 24], 8000);
      const CH = Math.min(this.chunk || 1024, 4096);
      for (let off = 0; off < n; off += CH) {
        const part = app.subarray(off, Math.min(n, off + CH));
        await this.simple(CMD.OTA_DATA, [off & 0xFF, (off >> 8) & 0xFF, (off >> 16) & 0xFF, off >>> 24, ...part], 8000);
        if (onProgress) onProgress(Math.min(1, (off + part.length) / n));
      }
      await this.simple(CMD.OTA_END, [], 20000);
    }
    deleteFile(id) { return this.simple(CMD.FILE_DEL, [id], 3000); }
    netSet(cfgBytes) { return this.simple(CMD.NET_SET, Array.from(cfgBytes), 3000); }
    usersSet(bytes) { return this.simple(CMD.USERS_SET, Array.from(bytes), 3000); }
    async netInfo() {
      const r = await this.simple(CMD.NET_INFO, [], 1500);
      const str = (o, n) => { const s = r.slice(o, o + n); const z = s.indexOf(0); return new TextDecoder().decode(z >= 0 ? s.slice(0, z) : s); };
      const ip = (o) => Array.from(r.slice(o, o + 4)).join('.');
      return {
        status: ['ki', 'kapcsolódik', 'kapcsolódva', 'saját hozzáférési pont'][r[1]] || '?', statusCode: r[1],
        ip: ip(2), apIp: ip(6), rssi: (r[10] << 24) >> 24, mac: Array.from(r.slice(11, 17), (x) => x.toString(16).padStart(2, '0')).join(':'),
        users: r[17], hmi: !!r[18], hmiPage: !!r[19], sessions: r[20], failedLogins: r[21] | (r[22] << 8), locked: !!r[23],
        wifi: !!(r[24] & 1), apFallback: !!(r[24] & 2), apAlways: !!(r[24] & 16), eng: !!(r[24] & 32), hasPass: !!r[25], hasApPass: !!r[26], host: str(27, 33), ssid: str(60, 33),
        // 0.3.1-től: a saját hálózat neve, a rá csatlakozott eszközök, a keresés állapota, AP bekapcsolva
        apName: r.length >= 132 ? str(96, 33) : '', apClients: r.length >= 132 ? r[129] : 0, scanState: r.length >= 132 ? r[130] : 0,
        apOn: r.length >= 132 ? !!r[131] : r[1] === 3, extended: r.length >= 132,
      };
    }
    // diagnosztikai napló (fw 0.3.4): a „from” sorszámtól legfeljebb 64 bejegyzés; first > from → a köztes elveszett
    async diagLog(from) {
      const q = new Uint8Array(4); new DataView(q.buffer).setUint32(0, from >>> 0, true);
      const r = await this.simple(CMD.DIAG_LOG, q, 1500);
      const dv = new DataView(r.buffer, r.byteOffset, r.byteLength);
      const seq = dv.getUint32(1, true), first = dv.getUint32(5, true), k = r[9], recs = [];
      for (let i = 0; i < k; i++) {
        const o = 10 + i * 20;
        recs.push({ seq: first + i, ms: dv.getUint32(o, true), tick: dv.getUint32(o + 4, true), type: r[o + 8], a: r[o + 9], b: dv.getUint16(o + 10, true), c: dv.getUint32(o + 12, true), d: dv.getUint32(o + 16, true) });
      }
      return { seq, first, recs };
    }
    // közeli WiFi-hálózatok keresése (fw 0.3.1): start = true indítja, utána lekérdezés; állapot 3 = kész
    async netScan(start) {
      const r = await this.simple(CMD.NET_SCAN, [start ? 1 : 0], 1500);
      const list = [];
      for (let i = 0; i < r[2]; i++) {
        const e = r.slice(3 + i * 36, 3 + (i + 1) * 36), z = e.indexOf(0, 3);
        list.push({ rssi: (e[0] << 24) >> 24, open: e[1] === 0, enc: e[1], ch: e[2], ssid: new TextDecoder().decode(e.slice(3, z >= 0 ? z : 36)) });
      }
      return { state: r[1], list };
    }
    // csak a PC-s firmware-szimulációban: egy HTTP-kérés a hálózati magon át
    async netSim(method, path, token, body) {
      const enc = new TextEncoder();
      const p = enc.encode(path), t = enc.encode(token || ''), b = enc.encode(body || '');
      const r = await this.simple(CMD.NET_SIM, [method.charCodeAt(0), p.length, ...p, t.length, ...t, ...b], 3000);
      return { code: r[1] | (r[2] << 8), body: new TextDecoder().decode(r.slice(3)) };
    }
    async close() { this.closed = true; if (this.pending) { clearTimeout(this.pending.timer); this.pending.reject(new PlcError('Kapcsolat bontva')); this.pending = null; } try { await this.t.close(); } catch (e) { /* */ } }
  }

  // --- Web Serial szállítóréteg (Chrome / Edge / Electron) ---
  async function releaseLines(port) { await port.setSignals({ requestToSend: false }); await port.setSignals({ dataTerminalReady: false }); }
  async function openWebSerial(port, onStatus) {
    await port.open({ baudRate: 115200, bufferSize: 8192 });
    // DTR/RTS elengedése, hogy ne maradjon reset/boot módban (ESP32 automatikus reset áramkör)
    // Sorrend: előbb RTS, utána DTR. Így soha nem áll elő DTR=0/RTS=1 (= reset az ESP32 USB-JTAG-on), és
    // Windows alatt (usbser.sys) a DTR-hívás küldi ki az RTS-t is. Közös hívásnál a Chrome előbb a DTR-t
    // állítja, ami épp resetben tarthatná a lapot.
    try { await releaseLines(port); } catch (e) { /* nem minden port támogatja */ }
    const writer = port.writable.getWriter();
    let reader = null;
    let link = null;
    let stopped = false, loopDone = null;
    const transport = {
      write: (b) => writer.write(b),
      close: async () => {
        stopped = true;
        try { if (reader) await reader.cancel(); } catch (e) { /* */ }
        try { writer.releaseLock(); } catch (e) { /* */ }
        // Az olvasó ciklusnak el kell engednie a zárat, különben a port.close() hibát dob és a port nyitva marad
        // (2026-12-15: utána az Arduino-feltöltés „foglalt” portot látott).
        if (loopDone) await Promise.race([loopDone.catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
        try { await port.close(); } catch (e) {
          await new Promise((r) => setTimeout(r, 100));
          try { await port.close(); } catch (e2) { /* */ }
        }
      },
    };
    link = new PlcLink(transport);
    loopDone = (async () => {
      while (!stopped && port.readable) {
        reader = port.readable.getReader();
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) link.feed(value);
          }
        } catch (e) {
          if (onStatus && !stopped) onStatus('lost', e);
        } finally {
          try { reader.releaseLock(); } catch (e) { /* */ }
        }
        if (!stopped) { stopped = true; link.closed = true; if (onStatus) onStatus('lost'); }
      }
    })();
    return link;
  }

  // --- HTTP szállítóréteg (WiFi, fw 0.6.0): ugyanazok a parancsok POST /api/eng-en, hexában, mérnöki bejelentkezéssel ---
  // opts: { user, pass, fetch (tesztben), loginResponse(nonce, saltHex, pass), local (LNA: https oldalról helyi címre) }
  class NetError extends PlcError {}
  function hexOf(b) { let s = ''; for (let i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; }
  function bytesOf(s) { const o = new Uint8Array(s.length >> 1); for (let i = 0; i < o.length; i++) o[i] = parseInt(s.substr(i * 2, 2), 16); return o; }
  function netBase(addr) {
    let a = String(addr || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(a)) a = 'http://' + a;
    return a;
  }
  async function openHttp(addr, opts) {
    const base = netBase(addr);
    const f = opts.fetch || ((u, o) => fetch(u, o));
    const lr = opts.loginResponse || ((typeof self !== 'undefined' && self.TPLC_HMI) ? self.TPLC_HMI.loginResponse : null);
    if (!lr) throw new PlcError('Hiányzik a bejelentkezés kódja (hmi.js)');
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const fo = (o) => Object.assign({ cache: 'no-store' }, ctl ? { signal: ctl.signal } : {}, opts.local ? { targetAddressSpace: 'local' } : {}, o);
    async function call(path, init) {
      let r;
      try { r = await f(base + path, fo(init)); } catch (e) {
        if (e && e.name === 'AbortError') throw new NetError('Kapcsolat bontva');
        const ne = new NetError('A PLC nem érhető el a hálózaton (' + base + ')'); ne.unreachable = true; throw ne;
      }
      return { status: r.status, text: await r.text() };
    }
    // nyilvános: van-e felhasználó, be van-e kapcsolva a mérnöki hozzáférés (4. sor, fw 0.6.0)
    const hello = await call('/api/hello', { method: 'GET' });
    const hl = hello.text.split('\n');
    if (hello.status !== 200 || hl[0] !== 'TaltosPLC') throw new NetError('Ezen a címen nem TaltosPLC válaszol (' + base + ')');
    const engMax = +(hl[3] || 0);
    if (!engMax) { const e = new NetError('A PLC-n nincs bekapcsolva a mérnöki hozzáférés WiFin (vagy a firmware régebbi a 0.6.0-snál).'); e.engOff = true; throw e; }
    if (hl[1] !== '1') throw new NetError('A PLC-n nincs felhasználó beállítva.');
    let token = '';
    async function login() {
      const n = await call('/api/nonce', { method: 'POST', body: opts.user });
      if (n.status !== 200) throw new NetError(n.text || 'Bejelentkezési hiba');
      const [nonce, salt] = n.text.split('\n');
      const l = await call('/api/login', { method: 'POST', body: opts.user + '\n' + nonce + '\n' + lr(nonce, salt, opts.pass) });
      if (l.status !== 200) { const e = new NetError(l.text || 'Hibás név vagy jelszó'); e.auth = true; throw e; }
      const [tok, role] = l.text.split('\n');
      if (+role < 3) { call('/api/logout', { method: 'POST', headers: { 'X-Taltos-Token': tok } }).catch(() => {}); const e = new NetError('Ehhez mérnök szerepkörű felhasználó kell (ez: ' + (+role === 2 ? 'kezelő' : 'megfigyelő') + ').'); e.auth = true; throw e; }
      token = tok;
    }
    await login();
    let link = null;
    const transport = {
      kind: 'net', chunk: engMax, minTimeout: 5000, base,
      write: async (frameBytes) => {
        // A5 5A len(2) cmd adat crc(2) → cmd + adat
        const len = frameBytes[2] | (frameBytes[3] << 8);
        const body = hexOf(frameBytes.subarray(4, 4 + len));
        let r;
        for (let tries = 0; ; tries++) {
          r = await call('/api/eng', { method: 'POST', headers: { 'X-Taltos-Token': token, 'Content-Type': 'text/plain' }, body });
          if (r.status === 401 && tries === 0) { await login(); continue; }   // lejárt munkamenet (30 perc tétlenség)
          break;
        }
        if (r.status !== 200) { const e = new NetError(r.text || ('HTTP ' + r.status)); e.status = r.status; throw e; }
        const b = bytesOf(r.text.trim());
        if (b.length) link.feed(TPLC.frame(b[0], b.subarray(1)));
      },
      close: async () => {
        try { if (token) await call('/api/logout', { method: 'POST', headers: { 'X-Taltos-Token': token } }); } catch (e) { /* */ }
        if (ctl) ctl.abort();
      },
    };
    link = new PlcLink(transport);
    link.base = base;
    return link;
  }

  // Kapcsolódás után megvárjuk, amíg a PLC válaszol (az ESP újraindulhat a port megnyitásakor)
  async function waitForPlc(link, tries) {
    let lastErr = null;
    for (let i = 0; i < (tries || 12); i++) {
      try { return await link.info(400); } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 250)); }
    }
    throw lastErr || new PlcError('Nem válaszol a PLC');
  }

  return { PlcLink, PlcError, NetError, openWebSerial, openHttp, netBase, releaseLines, waitForPlc, STATUS_TEXT };
});
