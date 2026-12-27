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
  // SHA-256 a hmi.js-ből (böngészőben window.TPLC_HMI, Node-ban require) – a megbízható gép aláírásához
  let HMI = null;
  const sha256 = (b) => { if (!HMI) HMI = typeof module === 'object' && module.exports ? require('./hmi.js') : self.TPLC_HMI; return HMI.sha256(b); };
  const utf8 = (s) => new TextEncoder().encode(s);
  function hmac32(key, msg) {
    const k = new Uint8Array(64); k.set(key);
    const ip = new Uint8Array(64 + msg.length), op = new Uint8Array(96);
    for (let i = 0; i < 64; i++) { ip[i] = k[i] ^ 0x36; op[i] = k[i] ^ 0x5c; }
    ip.set(msg, 64); op.set(sha256(ip), 64);
    return sha256(op);
  }
  // Megbízható gép aláírt mérnöki kérése (fw 0.7.0): „S:<azonosító>:<sorszám>:<titkosítva>:<HMAC>:<adat hex>”.
  // HMAC-SHA256(kulcs, token ":" azonosító ":" sorszám ":" titkosítva ":" adat-hex); titkosítva az adat a kulcsból, a tokenből és a
  // sorszámból képzett SHA-256 kulcsfolyammal XOR-olva (a WiFi-jelszó ne menjen nyíltan a hálózaton). trust: { id: hex8, key: hex64 }
  function signEng(trust, token, seq, data, encrypt) {
    const key = bytesOf(trust.key);
    let d = data;
    if (encrypt) {
      d = new Uint8Array(data);
      for (let o = 0, blk = 0; o < d.length; o += 32, blk++) {
        const pre = utf8('E:' + token + ':' + seq + ':' + blk), m = new Uint8Array(32 + pre.length);
        m.set(key); m.set(pre, 32);
        const ks = sha256(m);
        for (let j = 0; j < 32 && o + j < d.length; j++) d[o + j] ^= ks[j];
      }
    }
    const dh = hexOf(d), e = encrypt ? '1' : '0';
    const mac = hexOf(hmac32(key, utf8(token + ':' + trust.id + ':' + seq + ':' + e + ':' + dh)));
    return 'S:' + trust.id + ':' + seq + ':' + e + ':' + mac + ':' + dh;
  }
  // a hálózaton csak megbízható gépről elérhető parancsok (a firmware engCmdOk 2-es szintje); titkosítva megy a WiFi- és a
  // felhasználó-beállítás
  const TRUST_CMDS = new Set([CMD.NET_SET, CMD.USERS_SET, CMD.NET_SCAN, CMD.OTA_BEGIN, CMD.OTA_DATA, CMD.OTA_END, CMD.TRUST_LIST, CMD.TRUST_DEL, CMD.IP_SET]);
  const SECRET_CMDS = new Set([CMD.NET_SET, CMD.USERS_SET]);

  const STATUS_TEXT = { 0: 'OK', 1: 'Hiba', 2: 'Hibás paraméter', 3: 'Nincs program a PLC-ben', 4: 'Hibás programkép (CRC)', 5: 'Flash írási hiba', 6: 'Ismeretlen parancs',
    7: 'A betöltött program a projektből adja – csak új letöltéssel változtatható' };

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
        // egyszerre egy kérés fut: ami még a pufferben van, egy korábbi, csonkán érkezett válasz – különben elnyelné a következőket is
        this.parser.reset();
        this.pending = { cmd, resolve, reject, timer };
        // a szállítóréteg is megkapja az időkorlátot (HTTP: a kérés ennyi után megszakad, így nem foglal le kapcsolatot)
        Promise.resolve(this.t.write(frame(cmd, payload || []), Math.max(timeoutMs || 1500, this.minTimeout))).catch((e) => { clearTimeout(timer); this.pending = null; reject(e); });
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
        // fw 0.18.0: szimulált folyamat – 0 ki, 1 él, 2 a gép elhallgatott (a kimenetek tiltva)
        proc: r.length >= 220 ? r[216] : 0, procOut: r.length >= 220 && !!r[217],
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
    // Szimulált folyamat (fw 0.18.0, csak USB-n): a maszkolt %I-biteket a Táltos Gyár gépe adja, a válasz a %Q-kép (STOP-ban 0).
    // outs: a lap valódi kimenetei is kapcsoljanak. → { proc, state, scans, q }
    async procIo(inp, mask, outs) {
      let k = 64; while (k > 1 && !mask[k - 1]) k--;
      return this._proc([1, outs ? 1 : 0, k, ...inp.subarray(0, k), ...mask.subarray(0, k)]);
    }
    procOff() { return this._proc([0]); }        // kilépés: a CPU STOP-ba kerül, a bemenetek újra a lábakról jönnek
    async _proc(p) {
      const r = await this.simple(CMD.PROC, p, 1000);
      return { proc: r[1], state: ['STOP', 'RUN', 'HIBA'][r[2]] || '?', scans: (r[3] | (r[4] << 8) | (r[5] << 16) | (r[6] << 24)) >>> 0, q: r.slice(7, 71) };
    }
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
    // LED villogtatása 5 s-ig (fw 0.6.1) – az eszköz azonosítása, USB-n és (mérnöki kapcsolaton) WiFin is
    identify() { return this.simple(CMD.IDENT, [], 1500); }
    // a PLC órája (fw 0.12.0): { utc, local (ms), src 0 nincs beállítva / 1 Studio / 2 NTP / 3 program / 4 megmaradt, ntp 0 ki / 1 vár / 2 szinkron, off (perc), dst, ntpAgeS }
    async timeGet() {
      const r = await this.simple(CMD.TIME, [], 1500);
      const u64 = (o) => { let v = 0; for (let i = 7; i >= 0; i--) v = v * 256 + r[o + i]; return v; };
      const age = r[22] | (r[23] << 8);
      return { utc: u64(1), local: u64(9), src: r[17], ntp: r[18], off: ((r[19] | (r[20] << 8)) << 16) >> 16, dst: !!r[21], ntpAgeS: age === 0xFFFF ? null : age };
    }
    timeSet(utcMs) {
      const p = []; let v = Math.floor(utcMs);
      for (let i = 0; i < 8; i++) { p.push(v % 256); v = Math.floor(v / 256); }
      return this.simple(CMD.TIME, p, 1500);
    }
    deleteFile(id) { return this.simple(CMD.FILE_DEL, [id], 3000); }
    // fájl visszaolvasása (fw 0.8.0, csak a /proj.sig): a teljes tartalom, vagy null, ha nincs ilyen fájl
    async readFile(id) {
      const out = []; let total = 0;
      for (let off = 0; ; ) {
        const r = await this.request(CMD.FILE_READ, [id, off & 0xFF, (off >> 8) & 0xFF, (off >> 16) & 0xFF, off >>> 24, 0x00, 0x04], 3000);
        if (r[0] === 3) return null;
        if (r[0] !== 0) throw new PlcError(STATUS_TEXT[r[0]] || 'Hiba ' + r[0]);
        total = (r[1] | (r[2] << 8) | (r[3] << 16) | (r[4] << 24)) >>> 0;
        const part = r.slice(5);
        out.push(part); off += part.length;
        if (!part.length || off >= total) break;
      }
      const all = new Uint8Array(out.reduce((a, x) => a + x.length, 0)); let o = 0;
      for (const x of out) { all.set(x, o); o += x.length; }
      return all;
    }
    // IP-cím és/vagy eszköznév kiosztása online (fw 0.8.0, TIA: „IP-cím / eszköznév hozzárendelése”):
    // { ip: { dhcp, ip, mask, gw } } és/vagy { name }
    ipSet(o) {
      const p = new Uint8Array(46), q = (s) => String(s || '0.0.0.0').split('.').map((x) => +x & 255);
      if (o.ip) { p[0] |= 1; p[1] = o.ip.dhcp ? 0 : 1; if (!o.ip.dhcp) { p.set(q(o.ip.ip), 2); p.set(q(o.ip.mask), 6); if (o.ip.gw) p.set(q(o.ip.gw), 10); } }
      if (o.name !== undefined) { p[0] |= 2; p.set(utf8(o.name).slice(0, 32), 14); }
      return this.simple(CMD.IP_SET, p, 3000);
    }
    netSet(cfgBytes) { return this.simple(CMD.NET_SET, Array.from(cfgBytes), 3000); }
    // ---- megbízható gépek (fw 0.7.0): felvenni csak USB-n; listázni és visszavonni USB-n és megbízható gépről WiFin is ----
    // id: 4 bájt, key: 32 bájt (Uint8Array), name: legfeljebb 24 bájt
    trustAdd(id, name, key) {
      let nm = String(name || ''); while (utf8(nm).length > 24) nm = nm.slice(0, -1);   // legfeljebb 24 bájt, karakterhatáron
      const p = new Uint8Array(60); p.set(id.subarray(0, 4)); p.set(utf8(nm), 4); p.set(key.subarray(0, 32), 28);
      return this.simple(CMD.TRUST_ADD, p, 3000);
    }
    async trustList() {
      const r = await this.simple(CMD.TRUST_LIST, [], 2000);
      const out = [];
      for (let i = 0; i < r[1]; i++) {
        const e = r.slice(2 + i * 28, 2 + (i + 1) * 28), z = e.indexOf(0, 4);
        out.push({ id: hexOf(e.slice(0, 4)), name: new TextDecoder().decode(e.slice(4, z >= 0 ? z : 28)) });
      }
      return out;
    }
    trustDel(idHex) { return this.simple(CMD.TRUST_DEL, idHex === 'all' ? [255, 255, 255, 255] : Array.from(bytesOf(idHex)), 3000); }
    // WiFin: a megbízható gép kulcsa ({ id: hex8, key: hex64, name } vagy null) – ezzel írja alá a kéréseket
    setTrust(t) { this.t.trust = t || null; }
    get trusted() { return !!(this.t && this.t.trust); }
    usersSet(bytes) { return this.simple(CMD.USERS_SET, Array.from(bytes), 3000); }
    async netInfo() {
      const r = await this.simple(CMD.NET_INFO, [], 1500);
      const str = (o, n) => { const s = r.slice(o, o + n); const z = s.indexOf(0); return new TextDecoder().decode(z >= 0 ? s.slice(0, z) : s); };
      const ip = (o) => Array.from(r.slice(o, o + 4)).join('.');
      return {
        status: ['ki', 'kapcsolódik', 'kapcsolódva', 'saját hozzáférési pont'][r[1]] || '?', statusCode: r[1],
        ip: ip(2), apIp: ip(6), rssi: (r[10] << 24) >> 24, mac: Array.from(r.slice(11, 17), (x) => x.toString(16).padStart(2, '0')).join(':'),
        users: r[17], hmi: !!r[18], hmiPage: !!r[19], sessions: r[20], failedLogins: r[21] | (r[22] << 8), locked: !!r[23],
        wifi: !!(r[24] & 1), apFallback: !!(r[24] & 2), apAlways: !!(r[24] & 16), eng: !!(r[24] & 32), open: !!(r[24] & 64), hasPass: !!r[25], hasApPass: !!r[26], host: str(27, 33), ssid: str(60, 33),
        // 0.3.1-től: a saját hálózat neve, a rá csatlakozott eszközök, a keresés állapota, AP bekapcsolva
        apName: r.length >= 132 ? str(96, 33) : '', apClients: r.length >= 132 ? r[129] : 0, scanState: r.length >= 132 ? r[130] : 0,
        apOn: r.length >= 132 ? !!r[131] : r[1] === 3, extended: r.length >= 132,
        // 0.8.0-tól: a beállított IP (DHCP / fix, a projektből zárolva) – TIA: „IP-cím beállítása a projektben / közvetlenül az eszközön”
        ipCfg: r.length >= 146 ? { fixed: r[132] === 1, ip: ip(134), mask: ip(138), gw: r[142] ? ip(142) : '', ipLocked: !!(r[133] & 1), nameLocked: !!(r[133] & 2) } : null,
        // 0.16.0-tól: vezetékes Ethernet (W5500) – állapot: 0 nincs beállítva, 1 indul, 2 a modul nem válaszol, 3 nincs kábel, 4 cím nélkül, 5 kapcsolódva; 255 a lap firmware-e nem kezeli
        eth: r.length >= 162 ? { code: r[148], status: ethStatusText(r[148]), primary: !!r[149], ip: ip(150), mac: Array.from(r.slice(154, 160), (x) => x.toString(16).padStart(2, '0')).join(':'), speed: r[160], duplex: !!r[161] } : null,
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
  // A soros port egyetlen hívása sem várhat örökké: ha az USB-eszköz beragadt vagy épp újraindul, a böngésző open / setSignals / cancel /
  // close hívása sosem tér vissza. 2026-12-27: emiatt a visszakapcsolódás megállt, a port pedig nyitva maradt („The port is already open”),
  // és csak a Studio újraindítása segített.
  const LATE = {};
  function limit(pr, ms) {
    let t;
    return Promise.race([pr, new Promise((r) => { t = setTimeout(() => r(LATE), ms); })]).finally(() => clearTimeout(t));
  }
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  // port → a rajta élő kapcsolat; egy új megnyitás ebből engedi el azt, amelyik még fogja a portot
  const holders = new WeakMap();
  // A port felszabadítása: a rajta lévő (akár félbemaradt) kapcsolat bontása
  async function freePort(port) { const l = holders.get(port); if (l) await l.close(); }
  async function closePort(port) {
    for (let i = 0; i < 5; i++) {
      try { return (await limit(port.close(), 3000)) !== LATE; } catch (e) {
        if (!port.readable && !port.writable) return true;   // már zárva volt
        await pause(100);                                    // még zárolt folyam: az olvasó ciklus mindjárt elengedi
      }
    }
    return false;
  }
  async function openPort(port, options) {
    await freePort(port);
    const tryOpen = async () => {
      const op = port.open(options);
      if ((await limit(op, 8000)) === LATE) {
        op.then(() => closePort(port)).catch(() => {});      // ha később mégis megnyílik, ne maradjon gazdátlanul nyitva
        throw new PlcError('A port megnyitása nem fejeződött be. Húzd ki és dugd vissza az USB-kábelt, majd próbáld újra.');
      }
    };
    try { await tryOpen(); } catch (e) {
      if (!e || e.name !== 'InvalidStateError') throw e;
      // ez az oldal hagyta nyitva: bezárjuk és újranyitjuk
      if (await closePort(port)) { try { await tryOpen(); return; } catch (e2) { if (!e2 || e2.name !== 'InvalidStateError') throw e2; } }
      const se = new PlcError('Az USB-port beragadt. Húzd ki az USB-kábelt, várj pár másodpercet, dugd vissza, majd kapcsolódj újra.'); se.stuck = true; throw se;
    }
  }
  async function openWebSerial(port, onStatus) {
    await openPort(port, { baudRate: 115200, bufferSize: 8192 });
    // DTR/RTS elengedése, hogy ne maradjon reset/boot módban (ESP32 automatikus reset áramkör)
    // Sorrend: előbb RTS, utána DTR. Így soha nem áll elő DTR=0/RTS=1 (= reset az ESP32 USB-JTAG-on), és
    // Windows alatt (usbser.sys) a DTR-hívás küldi ki az RTS-t is. Közös hívásnál a Chrome előbb a DTR-t
    // állítja, ami épp resetben tarthatná a lapot.
    try { await limit(releaseLines(port), 2000); } catch (e) { /* nem minden port támogatja */ }
    let writer;
    try { writer = port.writable.getWriter(); } catch (e) { await closePort(port); throw new PlcError('A port megnyitás közben megszakadt'); }
    let reader = null;
    let link = null;
    let stopped = false, loopDone = null, writing = 0, closing = null;
    const doClose = async () => {
      stopped = true;
      // Függő írásnál (a lap nem veszi át az adatot) az írást meg kell szakítani, különben a port.close() arra várna
      if (writing) writer.abort().catch(() => {});
      try { writer.releaseLock(); } catch (e) { /* */ }
      try { if (reader) await limit(reader.cancel(), 1500); } catch (e) { /* */ }
      // Az olvasó ciklusnak el kell engednie a zárat, különben a port.close() hibát dob és a port nyitva marad
      // (2026-12-15: utána az Arduino-feltöltés „foglalt” portot látott).
      if (loopDone) await limit(loopDone.catch(() => {}), 1000);
      try { if (reader) reader.releaseLock(); } catch (e) { /* */ }
      if (await closePort(port) && holders.get(port) === link) holders.delete(port);
    };
    const transport = {
      write: async (b) => { writing++; try { await writer.write(b); } finally { writing--; } },
      close: () => {
        if (closing) return closing;
        // sikertelen bezárás után (a port még a miénk) a következő hívás újra megpróbálja
        closing = doClose().finally(() => { if (holders.get(port) === link) closing = null; });
        return closing;
      },
    };
    link = new PlcLink(transport);
    holders.set(port, link);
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
  // Egy HTTP-kérés időkorláttal. A korlát nélküli fetch volt a WiFis „beragadás” oka (2026-12-16): ha a PLC egy kérésre nem
  // válaszolt (WiFi-átkapcsolás, elveszett csomag), a böngésző a kapcsolatot percekig nyitva tartotta; címenként legfeljebb 6
  // kapcsolat lehet, így néhány ilyen után minden további kérés – a visszakapcsolódásé is – a sorban várt, és csak az oldal
  // újratöltése segített. Most minden kérés a korlát után megszakad, és a kapcsolat felszabadul.
  // o.parent: közös AbortController (bontáskor minden futó kérés megszakad)
  async function fetchT(f, url, init, tmo, parent) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;
    const timer = ctl ? setTimeout(() => { timedOut = true; ctl.abort(); }, tmo || 6000) : null;
    const onParent = () => { if (ctl) ctl.abort(); };
    if (parent && parent.signal) { if (parent.signal.aborted) onParent(); else parent.signal.addEventListener('abort', onParent); }
    try {
      // a megszakítás akkor is érvényes, ha a fetch-megvalósítás nem figyeli a jelet (tesztben, régi böngészőben)
      const stop = ctl ? new Promise((_, rej) => ctl.signal.addEventListener('abort', () => { const e = new Error('Megszakítva'); e.name = 'AbortError'; rej(e); })) : null;
      const go = async () => { const r = await f(url, Object.assign({}, init, ctl ? { signal: ctl.signal } : {})); return { status: r.status, text: await r.text() }; };
      return await (stop ? Promise.race([go(), stop]) : go());
    } catch (e) {
      if (timedOut) { const te = new NetError('A PLC nem válaszolt időben (' + url.replace(/\/api\/.*$/, '') + ')'); te.timeout = true; te.unreachable = true; throw te; }
      if (e && e.name === 'AbortError') throw new NetError('Kapcsolat bontva');
      const ne = new NetError('A PLC nem érhető el a hálózaton (' + url.replace(/\/api\/.*$/, '') + ')'); ne.unreachable = true; throw ne;
    } finally {
      if (timer) clearTimeout(timer);
      if (parent && parent.signal) parent.signal.removeEventListener('abort', onParent);
    }
  }
  function fetchOf(opts) { return (opts && opts.fetch) || ((u, o) => fetch(u, o)); }
  function initOf(opts, o) { return Object.assign({ cache: 'no-store' }, opts && opts.local ? { targetAddressSpace: 'local' } : {}, o); }
  // /api/hello: 1 TaltosPLC, 2 van-e felhasználó, 3 van-e HMI, 4 mérnöki hozzáférés (0 = ki, különben egy kérés legnagyobb
  // adatrésze), fw 0.6.1-től 5 gépnév, 6 lapka, 7 firmware
  function parseHello(text) {
    const l = String(text || '').split('\n');
    if (l[0] !== 'TaltosPLC') return null;
    return { users: l[1] === '1', hmi: l[2] === '1', engMax: +(l[3] || 0), host: l[4] || '', chip: l[5] || '', firmware: l[6] || '', open: l[7] === '1' };   // 8. sor (fw 0.7.0): védelem nélkül
  }
  // Elérhető eszköz keresése egy címen (mint a TIA „Accessible devices”): nyilvános /api/hello, bejelentkezés nélkül.
  // Eredmény: { addr, base, ms, users, hmi, engMax, host, chip, firmware } vagy null (nem TaltosPLC / nem válaszol).
  async function probe(addr, opts) {
    opts = opts || {};
    const base = netBase(addr), t0 = Date.now();
    try {
      const r = await fetchT(fetchOf(opts), base + '/api/hello', initOf(opts, { method: 'GET' }), opts.timeoutMs || 2500, opts.parent);
      const h = r.status === 200 ? parseHello(r.text) : null;
      return h ? Object.assign({ addr: String(addr).trim(), base, ms: Date.now() - t0 }, h) : null;
    } catch (e) { return null; }
  }
  // LED villogtatása (fw 0.6.1, nyilvános POST /api/ident): az állapotjelző LED 5 s-ig gyorsan villog – így látszik, melyik PLC az
  async function identify(addr, opts) {
    opts = opts || {};
    const r = await fetchT(fetchOf(opts), netBase(addr) + '/api/ident', initOf(opts, { method: 'POST' }), opts.timeoutMs || 3000);
    if (r.status === 404 || r.status === 405) throw new NetError('Ez a PLC még nem tud LED-et villogtatni (firmware 0.6.1-től).');
    if (r.status !== 200 && r.status !== 429) throw new NetError(r.text || ('HTTP ' + r.status));
    return true;
  }
  async function openHttp(addr, opts) {
    const base = netBase(addr);
    const f = fetchOf(opts);
    const lr = opts.loginResponse || ((typeof self !== 'undefined' && self.TPLC_HMI) ? self.TPLC_HMI.loginResponse : null);
    if (!lr) throw new PlcError('Hiányzik a bejelentkezés kódja (hmi.js)');
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const call = (path, init, tmo) => fetchT(f, base + path, initOf(opts, init), tmo || opts.timeoutMs || 6000, ctl);
    // nyilvános: van-e felhasználó, be van-e kapcsolva a mérnöki hozzáférés (4. sor, fw 0.6.0)
    const hello = await call('/api/hello', { method: 'GET' });
    const hi = hello.status === 200 ? parseHello(hello.text) : null;
    if (!hi) throw new NetError('Ezen a címen nem TaltosPLC válaszol (' + base + ')');
    const engMax = hi.engMax;
    if (!engMax) { const e = new NetError('A PLC-n nincs bekapcsolva a mérnöki hozzáférés hálózaton (vagy a firmware régebbi a 0.6.0-snál).'); e.engOff = true; throw e; }
    if (!hi.users) throw new NetError('A PLC-n nincs felhasználó beállítva.');
    let token = '', seq = 0;
    async function login() {
      const user = opts.user || (hi.open ? 'oktatas' : '');   // védelem nélkül (oktatási mód) bármilyen név belép
      const n = await call('/api/nonce', { method: 'POST', body: user });
      if (n.status !== 200) throw new NetError(n.text || 'Bejelentkezési hiba');
      const [nonce, salt] = n.text.split('\n');
      const l = await call('/api/login', { method: 'POST', body: user + '\n' + nonce + '\n' + lr(nonce, salt, opts.pass || '') });
      if (l.status !== 200) { const e = new NetError(l.text || 'Hibás név vagy jelszó'); e.auth = true; throw e; }
      const [tok, role] = l.text.split('\n');
      if (+role < 3) { call('/api/logout', { method: 'POST', headers: { 'X-Taltos-Token': tok } }, 1500).catch(() => {}); const e = new NetError('Ehhez mérnök szerepkörű felhasználó kell (ez: ' + (+role === 2 ? 'kezelő' : 'megfigyelő') + ').'); e.auth = true; throw e; }
      token = tok;
    }
    await login();
    let link = null;
    const stats = { retries: 0, timeouts: 0, relogins: 0 };
    const transport = {
      kind: 'net', chunk: engMax, minTimeout: 5000, base, stats, trust: null,
      write: async (frameBytes, tmo) => {
        // A5 5A len(2) cmd adat crc(2) → cmd + adat
        const len = frameBytes[2] | (frameBytes[3] << 8);
        const data = frameBytes.subarray(4, 4 + len), cmd = data[0];
        // megbízható gépnél (fw 0.7.0) minden kérés aláírva, új sorszámmal (az újrapróbálás is), a titkos adat titkosítva
        const bodyOf = () => transport.trust ? signEng(transport.trust, token, ++seq, data, SECRET_CMDS.has(cmd)) : hexOf(data);
        // a HTTP-kérés a PlcLink időkorlátja előtt megszakad (különben a válaszra váró kérés tovább foglalná a kapcsolatot)
        const t = Math.max(1500, (tmo || 5000) - 300);
        let r;
        for (let tries = 0; ; tries++) {
          try {
            r = await call('/api/eng', { method: 'POST', headers: { 'X-Taltos-Token': token, 'Content-Type': 'text/plain' }, body: bodyOf() }, t);
          } catch (e) {
            if (e.timeout) stats.timeouts++;
            // egyszeri hálózati hiba (pl. a böngésző egy elavult kapcsolatot használt): egyszer azonnal újra – az összes
            // parancs ismételhető (a letöltés/OTA darabjai eltolással mennek, az írás ugyanazt az értéket írja)
            if (e.unreachable && !e.timeout && tries === 0 && !(ctl && ctl.signal.aborted)) { stats.retries++; await new Promise((res) => setTimeout(res, 200)); continue; }
            throw e;
          }
          if (r.status === 401 && tries === 0) { stats.relogins++; await login(); continue; }   // lejárt munkamenet (30 perc tétlenség)
          // a PLC-n visszavonták ezt a gépet (vagy MRES-szerűen törölték a listát): a kulcs nem él tovább, a nem védett parancs
          // aláírás nélkül megy – a védett 403-at kap („csak megbízható gépről”)
          if (r.status === 403 && transport.trust && /nem megbízható/.test(r.text || '') && tries < 2) {
            transport.trust = null; stats.trustLost = true;
            if (link && link.onTrustLost) try { link.onTrustLost(); } catch (e) { /* */ }
            continue;
          }
          break;
        }
        if (r.status !== 200) { const e = new NetError(r.text || ('HTTP ' + r.status)); e.status = r.status; throw e; }
        const b = bytesOf(r.text.trim());
        if (b.length) link.feed(TPLC.frame(b[0], b.subarray(1)));
      },
      close: async () => {
        // előbb minden futó kérés megszakad (a beragadt kérések ne tartsák a kapcsolatot), a kijelentkezés külön, rövid korláttal,
        // és a bontás nem vár rá – egy nem válaszoló PLC miatt a bontás (és a visszakapcsolódás) sem akadhat el
        const tok = token; token = '';
        if (ctl) ctl.abort();
        if (tok) fetchT(f, base + '/api/logout', initOf(opts, { method: 'POST', headers: { 'X-Taltos-Token': tok } }), 1500).catch(() => {});
      },
    };
    link = new PlcLink(transport);
    link.base = base;
    link.hello = hi;
    link.stats = stats;
    return link;
  }

  // vezetékes Ethernet állapota (fw 0.16.0, C_NET_INFO @148)
  const ethStatusText = (c) => ({ 0: 'nincs beállítva', 1: 'indul', 2: 'a W5500-modul nem válaszol (táp, SPI-vezetékek, CS)', 3: 'nincs kábel', 4: 'kábel rendben, még nincs IP-cím', 5: 'kapcsolódva', 255: 'ennek a lapnak a firmware-e nem kezeli' }[c] || 'állapot ' + c);

  // Megbízható gépek kulcsai ezen a gépen (fw 0.7.0): a böngésző (vagy az asztali alkalmazás) saját tárolójában, PLC-nként
  // (a PLC MAC-címe szerint): { id: hex8, key: hex64, name, at }. A kulcsot a Studio véletlenszerűen állítja elő, és USB-n adja
  // át a PLC-nek – hálózaton soha nem utazik. Másik böngésző / az asztali alkalmazás külön gépnek számít.
  const TRUST_KEY = 'taltosplc.trust.v1';
  const trustStore = {
    all() { try { return JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem(TRUST_KEY)) || '{}'); } catch (e) { return {}; } },
    get(mac) { const t = mac && this.all()[String(mac).toLowerCase()]; return t && /^[0-9a-f]{8}$/.test(t.id) && /^[0-9a-f]{64}$/.test(t.key) ? t : null; },
    set(mac, t) { const a = this.all(); a[String(mac).toLowerCase()] = t; try { localStorage.setItem(TRUST_KEY, JSON.stringify(a)); } catch (e) { /* */ } },
    del(mac) { const a = this.all(); delete a[String(mac).toLowerCase()]; try { localStorage.setItem(TRUST_KEY, JSON.stringify(a)); } catch (e) { /* */ } },
    // új kulcs ehhez a géphez (crypto.getRandomValues)
    make(name) {
      const r = new Uint8Array(36); (typeof crypto !== 'undefined' ? crypto : require('crypto').webcrypto).getRandomValues(r);
      return { id: hexOf(r.subarray(0, 4)), key: hexOf(r.subarray(4, 36)), name: String(name || '').slice(0, 24), at: Date.now() };
    },
  };

  // Kapcsolódás után megvárjuk, amíg a PLC válaszol (az ESP újraindulhat a port megnyitásakor)
  async function waitForPlc(link, tries) {
    let lastErr = null;
    for (let i = 0; i < (tries || 12) && !link.cancelled; i++) {   // cancelled: közben új kapcsolódás indult
      try { return await link.info(400); } catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 250)); }
    }
    throw lastErr || new PlcError('Nem válaszol a PLC');
  }

  return { PlcLink, PlcError, NetError, openWebSerial, freePort, openHttp, probe, identify, parseHello, netBase, releaseLines, waitForPlc, signEng, TRUST_CMDS, trustStore, STATUS_TEXT, ethStatusText };
});
