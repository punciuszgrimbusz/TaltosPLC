// A beépített PLC: a Studio fordítója és virtuális gépe (app/src/core.js), a jelenet I/O-jára kötve
import T from '../../app/src/core.js';

export class SoftPlc {
  constructor() { this.sol = null; this.plc = null; this.vm = null; this.state = 'NINCS'; this.fault = ''; this.errors = []; this.warnings = []; this.tagAt = new Map(); this.scans = 0; this.marks = new Map(); this.bus = new Map(); this.hcs = new Map(); }
  // projekt betöltése és fordítása; hibás programnál vm = null, de a változók és a hibák látszanak
  load(raw, plcId) {
    const sol = T.normalizeSolution(structuredClone(raw)), plcs = T.plcsOf(sol);
    if (!plcs.length) throw new Error('A projektben nincs PLC.');
    const plc = plcs.find((p) => p.id === plcId) || plcs[0];
    T.autoAddrs(sol, plc);
    const c = T.compileProject(plc, T.plcContext(sol, plc));
    this.compiled = c; this.hcs = new Map(); this.hmis = T.hmisOf(sol, plc); this.hmiKey = plc.id + '|' + c.crc;
    this.sol = sol; this.plc = plc; this.vm = null; this.fault = ''; this.state = 'STOP';
    this.errors = c.errors.map((e) => this.where(e)); this.warnings = (c.warnings || []).map((e) => this.where(e));
    this.tagAt = new Map();
    for (const t of plc.tags) { const a = T.parseAddress(t.addr); if (a && !this.tagAt.has(a.text)) this.tagAt.set(a.text, t.name); }
    this.pinList = plc.device.pins.filter((p) => (p.kind === 'DI' || p.kind === 'DO') && p.addr).map((p) => T.parseAddress(p.addr)).filter(Boolean).map((a) => a.text);
    this.pins = new Set(this.pinList);
    if (!this.errors.length && c.image) { this.vm = new T.VM(); this.vm.load(c.image); }
    else if (!this.errors.length) this.errors.push('A fordítás nem adott programot.');
    this.cycle = Math.max(5, plc.device.minCycleMs | 0);
    return this;
  }
  where(e) {
    const msg = String(e.msg || e.message || e), b = typeof e.block === 'string' ? e.block : '';
    return b && !msg.startsWith(b) ? b + ': ' + msg : msg;
  }
  run(now) {
    if (!this.vm) return false;
    this.vm.memReset(); this.vm.mem[0].fill(0); this.vm.setClock(Date.now(), now >>> 0);
    this.fault = ''; this.state = 'RUN'; this.first = true; this.next = now; this.scans = 0;
    return true;
  }
  stop() { if (this.state !== 'NINCS') { this.state = 'STOP'; if (this.vm) this.vm.mem[1].fill(0); } }
  setIn(a, v) { if (this.vm) this.vm.setBit(0, a.offset, a.bit, v); }
  out(a) { return this.vm && this.state === 'RUN' ? this.vm.getBit(1, a.offset, a.bit) : 0; }
  outByte(o) { return this.vm && this.state === 'RUN' ? this.vm.mem[1][o] : 0; }
  // a program Modbus-tételei (RS485, tcp: Ethernet), a falon lévő eszközök ezekre felelnek
  get modbus() { if (this.busVm !== this.vm) { this.busVm = this.vm; this.busDef = T.busOf(this.vm); } return this.busDef; }
  // ---- HMI-elemek: ugyanaz a kérés, mint a Studio felé, de helyben, azonnali válasszal ----
  get ready() { return !!this.vm && this.state !== 'NINCS'; }
  hmi(cid, req, fn) {
    if (!this.vm) { fn({ seq: req.seq, err: 'program' }); return; }
    if (!this.hcs.has(req.id)) this.hcs.set(req.id, T.compileHmiOf(this.sol, this.plc, req.id, this.compiled));
    const hc = this.hcs.get(req.id);
    fn(Object.assign({ seq: req.seq }, !hc ? { err: 'nincs' } : !hc.ok ? { err: 'hiba: ' + hc.errors[0].msg } : T.hmiServe(hc, this.vm, req)));
  }
  // egy szimulációs lépés alatt esedékes PLC-ciklusok (now, until: szimulált ms)
  scanUntil(now, until) {
    if (this.vm) for (const [o, v] of this.bus) this.vm.mem[0][o] = v;      // a terepi eszközöket STOP-ban is olvassa
    if (this.state !== 'RUN') return;
    for (const [o, v] of this.marks) this.vm.mem[0][o] = v;
    while (this.next < until) {
      const t = Math.max(now, this.next);
      const ok = this.vm.scan(t >>> 0, this.first);
      this.first = false; this.scans++; this.next += this.cycle;
      if (!ok) { this.state = 'HIBA'; this.fault = this.vm.fault; this.vm.mem[1].fill(0); return; }
      if (this.vm.stopReq) { this.stop(); return; }
    }
  }
}
export { T };
