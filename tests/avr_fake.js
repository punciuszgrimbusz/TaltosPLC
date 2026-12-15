// Ál-Arduino (Uno/Nano) a feltöltő és a beállító tesztjéhez: STK500 bootloader + Táltos IO-N Modbus-válaszok,
// Web Serial-szerű porttal. Node-ban (tests/avrflash.test.js) és böngészőben (tests/ui_io_flash.py) is fut.
(function (root) {
const A = typeof module === 'object' && module.exports ? require('../app/src/avrflash.js') : root.TPLC_AVR;
// Ál-eszköz: a lap a port megnyitásakor (és DTR-impulzusra) újraindul; a bootloader `bootBaud`-on, a firmware a
// beállított sebességen válaszol. A bootloader ~1 s-ig vár, aztán a firmware fut.
class FakeBoard {
  constructor(o) {
    // ledMs: optiboot-szerű indulás – ennyi ideig villog a LED, közben a UART csak 3 bájtot tart meg (2 FIFO + léptetőregiszter),
    // a többi elvész; strict: hibás keret (nem 0x20 a vége) → a bootloader kilép (watchdog), a firmware indul
    Object.assign(this, { bootBaud: 115200, sig: [0x1E, 0x95, 0x0F], fwBaud: 9600, bootMs: 300, firmware: true, ledMs: 0, strict: false }, o || {});
    this.flash = new Uint8Array(0x8000).fill(0xFF);
    this.addr = 0; this.inProg = false; this.rx = []; this.resetAt = 0;
    this.regs = { slave: 1, baud100: 96, wdMs: 1000, diInv: 0xFF, filterMs: 5, dqInv: 0 };
    this.ir = { 0: 0x0500, 1: 1234, 2: 27648, 3: 2, 4: 5, 5: 0, 8: 0x5449, 9: 0x0101, 10: 2, 11: 0x0806, 12: 2 };
    this.dq = 0; this.writes = [];
  }
  reset() { this.resetAt = Date.now(); this.rx = []; this.inProg = false; this.held = []; clearTimeout(this.ledT); }
  get inBoot() { return Date.now() - this.resetAt < this.bootMs + this.ledMs; }
  // bájtok a gazdától
  input(bytes, baud, out) {
    // a bootloader minden érvényes kérésre újraindítja a saját időzítőjét (optiboot: watchdog), így írás közben nem lép ki
    if (this.inBoot) {
      if (baud !== this.bootBaud) return;
      const since = Date.now() - this.resetAt;
      if (since < this.ledMs) {   // még villog: legfeljebb 3 bájt marad meg
        for (const x of bytes) if (this.held.length < 3) this.held.push(x);
        if (!this.ledT) this.ledT = setTimeout(() => { this.ledT = null; const h = this.held; this.held = []; this.resetAt = Date.now() - this.ledMs; this.rx.push(...h); this.stk(out); }, this.ledMs - since);
        return;
      }
      this.resetAt = Date.now() - this.ledMs; this.rx.push(...bytes); this.stk(out); return;
    }
    if (!this.firmware || baud !== this.fwBaud) return;
    this.rx.push(...bytes);
    setTimeout(() => this.modbus(out), 5);
  }
  stk(out) {
    const r = this.rx;
    const take = (n) => (r.length >= n ? r.splice(0, n) : null);
    for (;;) {
      if (!r.length) return;
      const c = r[0];
      const need = { 0x30: 2, 0x50: 2, 0x51: 2, 0x75: 2, 0x55: 4 }[c] || (c === 0x64 || c === 0x74 ? (r.length >= 4 ? (c === 0x64 ? 5 + r[2] : 5) : 9999) : (this.strict ? 2 : 1));
      const m = take(need); if (!m) return;
      if (m[m.length - 1] !== 0x20) { if (this.strict) { this.resetAt = -1e12; this.rx = []; return; } out([0x15]); continue; }
      if (c === 0x30 || c === 0x50 || c === 0x51) out([0x14, 0x10]);
      else if (c === 0x75) out([0x14, ...this.sig, 0x10]);
      else if (c === 0x55) { this.addr = (m[1] | (m[2] << 8)) * 2; out([0x14, 0x10]); }
      else if (c === 0x64) { const n = m[2]; for (let i = 0; i < n; i++) this.flash[this.addr + i] = m[4 + i]; out([0x14, 0x10]); }
      else if (c === 0x74) { const n = m[2]; out([0x14, ...this.flash.slice(this.addr, this.addr + n), 0x10]); }
      else out([0x15]);
    }
  }
  modbus(out) {
    const q = this.rx.splice(0, this.rx.length);
    if (q.length < 8) return;
    const c = A.crc16(q.slice(0, -2));
    if (q[q.length - 2] !== (c & 0xFF) || q[q.length - 1] !== (c >> 8)) return;
    if (q[0] !== 248 && q[0] !== this.regs.slave) return;
    const fc = q[1], reg = (q[2] << 8) | q[3], v = (q[4] << 8) | q[5];
    const H = { 0x0101: 'slave', 0x0102: 'baud100', 0x0103: 'wdMs', 0x0104: 'diInv', 0x0105: 'filterMs', 0x0106: 'dqInv' };
    const reply = (b) => out(Array.from(A.frame([q[0]].concat(b))));
    if (fc === 3 || fc === 4) {
      const vals = [];
      for (let i = 0; i < v; i++) {
        const a = reg + i;
        const x = fc === 4 ? this.ir[a] : a === 1 ? this.dq : H[a] ? this.regs[H[a]] : undefined;
        if (x === undefined) return reply([fc | 0x80, 2]);
        vals.push(x >> 8, x & 0xFF);
      }
      return reply([fc, v * 2, ...vals]);
    }
    if (fc === 6) {
      this.writes.push([reg, v]);
      if (reg === 1) this.dq = v; else if (H[reg]) this.regs[H[reg]] = v; else return reply([0x86, 2]);
      return reply([6, q[2], q[3], q[4], q[5]]);
    }
    reply([fc | 0x80, 1]);
  }
}

// Web Serial-szerű ál-port egy ál-laphoz. errOnReset: a RESET-kor (DTR) az olvasható folyam keretezési hibával megszakad,
// a port.readable rövid ideig null, majd új folyam jön – a közben érkező bájtokat (mint a böngésző) pufferben tartja.
class FakePort {
  constructor(board) { this.board = board; this.opened = 0; this.signals = []; this._open = false; this._rs = null; this._ctl = null; this._pend = []; this._gapUntil = 0; this.writable = null; }
  getInfo() { return { usbVendorId: 0x2341 }; }
  get readable() {
    if (!this._open || Date.now() < this._gapUntil) return null;
    if (!this._rs) {
      this._rs = new ReadableStream({ start: (c) => { this._ctl = c; } });
      const p = this._pend; this._pend = []; if (p.length) this._ctl.enqueue(Uint8Array.from(p));
    }
    return this._rs;
  }
  push(b) { if (this._ctl && this._rs) { try { this._ctl.enqueue(Uint8Array.from(b)); return; } catch (e) { /* */ } } this._pend.push(...b); }
  async open({ baudRate }) {
    const err = (name, m) => { const e = new Error("Failed to execute 'open' on 'SerialPort': " + m); e.name = name; return e; };
    if (this._open) throw err('InvalidStateError', 'The port is already open.');
    if (this.busyElsewhere) throw err('NetworkError', 'Failed to open serial port.');   // más program tartja nyitva
    this.baud = baudRate; this.opened++; this._open = true; this._rs = null; this._ctl = null; this._pend = [];
    if (!this.noDtr) this.board.reset();   // a megnyitás a DTR miatt újraindítja a lapot (noDtr: nincs automatikus RESET)
    this.writable = new WritableStream({ write: (chunk) => { this.board.input(Array.from(chunk), this.baud, (b) => setTimeout(() => this.push(b), 1)); } });
  }
  breakStream() {
    if (!this._rs) return;
    const e = new Error('Framing error'); e.name = 'FramingError';
    try { this._ctl.error(e); } catch (x) { /* */ }
    this._rs = null; this._ctl = null; this._gapUntil = Date.now() + 40;
  }
  async setSignals(s) {
    this.signals.push(s);
    if (s.dataTerminalReady === true && !this.noDtr) { this.board.reset(); if (this.errOnReset) this.breakStream(); }
  }
  async close() {
    if ((this._rs && this._rs.locked) || (this.writable && this.writable.locked)) { const e = new Error("Failed to execute 'close' on 'SerialPort': Cannot cancel a locked stream"); e.name = 'InvalidStateError'; throw e; }
    try { if (this._ctl) this._ctl.close(); } catch (e) { /* */ }
    this._open = false; this._rs = null; this._ctl = null; this.writable = null;
  }
}

if (typeof module === 'object' && module.exports) module.exports = { FakeBoard, FakePort };
else { root.FakeBoard = FakeBoard; root.FakePort = FakePort; }
})(typeof self !== 'undefined' ? self : this);
