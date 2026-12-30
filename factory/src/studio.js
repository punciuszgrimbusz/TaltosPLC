// Élő kapcsolat a TaltosPLC Studióval: a PLC-t a Studio szimulátora futtatja (app/src/gyarlink.js a másik oldal).
// Ugyanazt a felületet adja a szimulációnak, mint a beépített PLC (setIn, out, scanUntil, state).
import T from '../../app/src/core.js';
const CHANNEL = 'taltos.gyar.v1', N = 64, LOST = 1500, STALL = 300;     // STALL: ennél hosszabb megakadása a Gyárnak nem számít a Studio hallgatásának

// az állapot magyarázata a PLC-lapon (üres, ha minden rendben); a gépet a Studio szimulátora vagy az USB-n kapcsolt valódi PLC hajtja
export function linkHint(link) {
  const real = link.real;
  return { 'NINCS PROGRAM': 'A Studio szimulátorában még nincs program. A Studióban: célrendszer Szimulátor, majd Letöltés (Ctrl+L).', 'NINCS KAPCSOLAT': 'A Studio és a valódi PLC között nincs USB-kapcsolat. A gép bemenetei 0-k, a kapcsolat visszatérésekor folytatódik.',
    FOGLALT: 'Ezt a PLC-t már egy másik Gyár-ablak hajtja. Zárd be azt, vagy válassz másik PLC-t.', STOP: real ? 'A valódi PLC áll. Indítsd el a Studióban (RUN).' : 'A CPU áll. Indítsd el a Studióban (RUN).', HIBA: 'A CPU hibára futott. Az okát a Studio mutatja.' }[link.state] || '';
}
export const driverName = (link) => (link.real ? 'valódi PLC, USB-n' : 'a Studio szimulátora');

export class StudioLink {
  constructor(opts) {
    this.gid = 'g' + Math.random().toString(36).slice(2, 10); this.studios = new Map(); this.on = opts || {};
    this.now = this.on.now || (() => performance.now());
    this.want = null; this.cur = null; this.state = 'KERES'; this.active = false; this.scene = '';
    this.in = new Uint8Array(N); this.mask = new Uint8Array(N); this.q = new Uint8Array(N); this.seq = 0; this.got = 0; this.outAt = -1e9; this.sentAt = -1e9; this.helloAt = -1e9; this.beatAt = null;
    this.tagAt = new Map(); this.pins = null; this.pinList = null; this.errors = [];
    const Ch = this.on.Channel || (typeof BroadcastChannel === 'function' ? BroadcastChannel : null);
    this.hmiFn = new Map(); this.marks = new Map();   // HMI-elemek válaszfogadói; panel-állapotbájtok (%IB eltolása → érték)
    this.bus = new Map();                               // a buszon lévő terepi eszközök válaszai (%IB eltolása → érték)
    this.ch = Ch ? new Ch(CHANNEL) : null;
    if (this.ch) this.ch.onmessage = (e) => this.recv(e.data);
  }
  // a Gyár saját megakadása (lassú gép, alvó lap): közben a Studio válasza feldolgozatlanul várhat, ez nem kapcsolatvesztés
  stall(t) { return this.beatAt === null ? 0 : Math.max(0, t - this.beatAt - STALL); }
  get online() { const t = this.now(); return !!this.cur && t - this.outAt - this.stall(t) < LOST; }
  send(m) { if (this.ch) this.ch.postMessage(Object.assign({ v: 1, from: 'gyar', gid: this.gid }, m)); }
  hello() { this.helloAt = this.now(); this.send({ t: 'hello' }); }
  changed() { if (this.on.changed) this.on.changed(); }
  recv(m) {
    if (!m || m.v !== 1 || m.from !== 'studio' || (m.gid && m.gid !== this.gid)) return;
    if (m.t === 'info') {
      const js = JSON.stringify([m.project, m.plcs]), old = this.studios.get(m.sid);
      this.studios.set(m.sid, { sid: m.sid, project: m.project, plcs: m.plcs, js, at: this.now() });
      if (!old || old.js !== js) { this.pick(); this.changed(); }
    } else if (m.t === 'bye') { this.studios.delete(m.sid); if (this.cur && this.cur.sid === m.sid) this.lose(); this.pick(); this.changed(); }
    else if (m.t === 'ack') { if (this.on.ack) this.on.ack(m.ok, m.msg); }
    else if (this.cur && m.sid === this.cur.sid && m.plc === this.cur.plc.id) {
      if (m.t === 'out' && this.active) { this.q = m.q; this.got = m.seq; this.outAt = this.now(); this.set(m.state); }
      else if (m.t === 'busy') this.set('FOGLALT');
      else if (m.t === 'station') { if (this.on.station) this.on.station(String(m.id), m.op, String(m.name || '')); }
      else if (m.t === 'hmi' && this.hmiFn.has(m.cid)) this.hmiFn.get(m.cid)(m);
    }
  }
  set(s) { if (this.state !== s) { this.state = s; this.changed(); } }
  lose() { this.outAt = -1e9; this.q = new Uint8Array(N); this.set('KERES'); }
  list() { return [...this.studios.values()].flatMap((s) => s.plcs.map((p) => ({ sid: s.sid, project: s.project, plc: p }))); }
  // melyik PLC-hez: a kiválasztott, különben azonos nevű, különben a Studióban aktív
  pick() {
    const all = this.list(), w = this.want, c = this.cur;
    const n = (w && (all.find((x) => x.plc.id === w.id && (!w.sid || x.sid === w.sid)) || all.find((x) => x.plc.id === w.id) || all.find((x) => x.plc.name === w.name))) || (c && all.find((x) => x.sid === c.sid && x.plc.id === c.plc.id)) || all.find((x) => x.plc.active) || all[0] || null;
    if (c && (!n || n.sid !== c.sid || n.plc.id !== c.plc.id)) { this.send({ t: 'bye' }); this.lose(); }
    this.cur = n; this.tagAt = new Map(); this.pinList = n ? n.plc.pins : null; this.pins = n ? new Set(n.plc.pins) : null;
    if (n) for (const t of n.plc.tags) { const a = T.parseAddress(t.addr); if (a && !this.tagAt.has(a.text)) this.tagAt.set(a.text, t.name); }
  }
  choose(sid, id) { const x = this.list().find((y) => y.sid === sid && y.plc.id === id); if (!x) return; this.want = { sid, id, name: x.plc.name }; this.pick(); this.changed(); }
  start(want) { this.active = true; this.bus = new Map(); if (want) this.want = want; this.pick(); this.hello(); }
  end() { if (!this.active) return; this.active = false; this.bus = new Map(); this.send({ t: 'bye' }); this.lose(); }
  // a Studióban lévő PLC bővítése, hogy ezek a címek meglegyenek (Táltos SIM típusra vált, ha kell; a Studio megerősítést kér)
  grow(addrs) { if (this.cur) this.send({ t: 'grow', sid: this.cur.sid, plc: this.cur.plc.id, addrs }); }
  // a letöltött program Modbus RTU-tételei; null: nincs, vagy a Studio régebbi
  get modbus() { return this.cur ? this.cur.plc.bus || null : null; }
  // ---- HMI-elemek ----
  get hmis() { return this.cur ? this.cur.plc.hmis || null : null; }      // null: a Studio régebbi, még nem ad HMI-listát
  get hmiKey() { return this.cur ? this.cur.sid + '|' + this.cur.plc.id : ''; }
  get real() { return !!(this.cur && this.cur.plc.real); }                  // a gépet valódi PLC hajtja (Studio 0.30.0)
  get ready() { return this.online && this.state !== 'FOGLALT'; }
  hmi(cid, req, fn) { if (!this.cur) return; this.hmiFn.set(cid, fn); this.send(Object.assign({ t: 'hmi', sid: this.cur.sid, plc: this.cur.plc.id, cid }, req)); }
  // ---- a szimuláció felé ----
  begin() { this.in.fill(0); this.mask.fill(0); }
  setIn(a, v) { const b = 1 << a.bit; this.mask[a.offset] |= b; if (v) this.in[a.offset] |= b; else this.in[a.offset] &= ~b; }
  out(a) { return this.online ? this.q[a.offset] >> a.bit & 1 : 0; }
  outByte(o) { return this.online ? this.q[o] : 0; }
  scanUntil() { this.flush(); }
  flush() { if (!this.active || !this.cur) return; for (const m of [this.marks, this.bus]) for (const [o, v] of m) { this.in[o] = v; this.mask[o] = 255; } this.sentAt = this.now(); this.send({ t: 'io', sid: this.cur.sid, plc: this.cur.plc.id, seq: ++this.seq, in: this.in, mask: this.mask, scene: this.scene }); }
  // életjel szünetben és álló gépnél, a Studio keresése, megszakadás figyelése. A háttérben is futó óra hívja.
  beat(running) {
    const t = this.now(); this.outAt += this.stall(t); this.beatAt = t;
    if (t - this.helloAt > 1500) this.hello();
    for (const [sid, s] of this.studios) if (t - s.at > 6000) { this.studios.delete(sid); if (this.cur && this.cur.sid === sid) this.lose(); this.pick(); this.changed(); }
    if (!this.active) return;
    if (this.state !== 'KERES' && this.state !== 'FOGLALT' && t - this.outAt > LOST) this.lose();
    if (!running) this.begin();
    // a gép távoli I/O-állomásai: a Studio ebből mutatja az elérhetőket és a hibáikat
    if (this.cur && t - (this.stAt || -1e9) > 400) { this.stAt = t; const list = running && this.on.stations ? this.on.stations() : []; if (list.length || this.stN) this.send({ t: 'stations', sid: this.cur.sid, plc: this.cur.plc.id, list }); this.stN = list.length; }
    if (t - this.sentAt > 200) this.flush();
  }
  close() { this.send({ t: 'bye' }); if (this.ch) this.ch.close(); }
}
