// Valódi PLC a Táltos Gyárban (Studio 0.30.0, fw 0.18.0): a lapon futó program bemeneteit a Gyár gépe adja, a kimeneteit az olvassa vissza.
// A Studio a híd: a gyarlink.js felé ugyanolyan „szimulátornak” látszik (sim: { vm: { mem }, state }), a memóriája azonban a lap tükre.
// Csak USB-n (C_PROC); a valódi kimenetek közben tiltva vannak, hacsak a felhasználó nem kérte.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.TPLC_GYARREAL = factory(root.TPLC);
})(typeof self !== 'undefined' ? self : this, function (T) {
  'use strict';
  const GAP = 5, HMI_MS = 100, KEEP = 2000, BLK = 32;   // ms: két adatcsere közt legalább; HMI-változók olvasása; meddig olvassuk a már nem kért változót; olvasási egység (bájt)
  // env: { link() → PlcLink | null, drive() → { in, mask } | null, now(), changed() }
  function create(env) {
    const R = { plcId: null, outs: false, sim: null, stats: { n: 0, err: 0, ms: 0 } };
    let busy = false, last = -1e9, mask = new Uint8Array(64), want = new Map(), read = new Set(), writes = [], hmiAt = 0;
    const none = new Uint8Array(64);
    const setState = (s) => { if (R.sim.state !== s) { R.sim.state = s; if (s === 'NINCS KAPCSOLAT') { R.sim.vm.mem[1].fill(0); read.clear(); } env.changed(); } };
    R.on = () => R.plcId !== null;
    R.is = (id) => R.plcId !== null && R.plcId === id;
    R.start = (plcId, outs) => {
      R.plcId = plcId; R.outs = !!outs; mask = new Uint8Array(64); want = new Map(); read = new Set(); writes = []; R.stats = { n: 0, err: 0, ms: 0 };
      R.sim = { real: true, state: 'NINCS KAPCSOLAT', vm: { mem: { 0: new Uint8Array(64), 1: new Uint8Array(64), 2: new Uint8Array(1024), 3: new Uint8Array(2048), 6: new Uint8Array(8192) } } };
    };
    // kilépés: a lap STOP-ba kerül és visszaáll a saját lábaira; a kapcsolat nélküli lap magától szimulált üzemben marad
    R.stop = async () => { const L = env.link(); R.plcId = null; if (!L) return false; await L.procOff(); return true; };   // előbb a kapcsolat: az env.link() a plcId-hez tartozót adja
    // egy adatcsere, ha épp nem fut; a Gyár üzenetei is hajtják, így háttérlapon sem lassul
    R.kick = () => {
      if (!R.on() || busy) return; const t0 = env.now(); if (t0 - last < GAP) return;
      const L = env.link(); if (!L) { setState('NINCS KAPCSOLAT'); return; }
      last = t0; busy = true; const id = R.plcId;
      round(L, id, t0).catch(() => { R.stats.err++; if (R.is(id) && !env.link()) setState('NINCS KAPCSOLAT'); }).finally(() => { busy = false; });
    };
    async function round(L, id, t0) {
      const d = env.drive(); if (d) mask = d.mask;       // ha a Gyár épp nincs kapcsolódva: a bemenetei 0-k, de a lábakra nem állunk vissza
      const r = await L.procIo(d ? d.in : none, mask, R.outs);
      if (!R.is(id)) return;
      R.stats.n++; R.stats.ms += (env.now() - t0 - R.stats.ms) / Math.min(R.stats.n, 50);
      R.sim.vm.mem[1].set(r.q); setState(r.state);
      while (writes.length && R.is(id)) {
        const [t, b] = writes.shift();
        if (t.bit !== null) await L.writeBit(t.area, t.offset, t.bit, b[0]); else await L.write(t.area, t.offset, Array.from(b));
      }
      if (want.size && env.now() - hmiAt >= HMI_MS) { hmiAt = env.now(); await readHmi(L, id); }
    }
    async function readHmi(L, id) {
      const now = env.now(); for (const [k, at] of want) if (now - at > KEEP) { want.delete(k); read.delete(k); }
      const ks = [...want.keys()].sort((a, b) => a - b);
      for (let i = 0; i < ks.length; i += 12) {          // legfeljebb 384 bájt egy kérésben, hogy a gép jelei ne várjanak rá
        const part = ks.slice(i, i + 12), rg = part.map((k) => ({ area: k >> 16, off: (k & 0xFFFF) * BLK, len: BLK }));
        const res = await L.read(rg); if (!R.is(id)) return;
        // közben kiadott, még el nem küldött írás ne ugorjon vissza a kijelzőn
        rg.forEach((x, j) => { R.sim.vm.mem[x.area].set(res[j], x.off); read.add(part[j]); });
        for (const [t, b] of writes) put(t, b);
      }
    }
    function put(t, b) { const m = R.sim.vm.mem[t.area]; if (t.bit !== null) m[t.offset] = b[0] ? m[t.offset] | 1 << t.bit : m[t.offset] & ~(1 << t.bit); else m.set(b, t.offset); }
    const blocks = (t) => { const out = []; for (let b = t.offset / BLK | 0; b <= ((t.offset + Math.max(1, t.size) - 1) / BLK | 0); b++) out.push(t.area << 16 | b); return out; };
    // a Gyárban lévő HMI-elem kérése (mint a T.hmiServe): az értékek a lap tükréből, az írások a lapra; írni csak az írható változót lehet
    R.serve = (hc, m) => {
      const r = T.hmiServe(hc, R.sim.vm, Object.assign({}, m, { w: [] })); if (r.model) return r;
      for (const [i, b] of (Array.isArray(m.w) ? m.w : []).slice(0, 32)) {
        const t = hc.tags[i]; if (!t || !t.w || !b || b.length !== t.size || writes.length > 256) continue;
        writes.push([t, b]); put(t, b);
      }
      r.vals = (Array.isArray(m.idx) ? m.idx : []).slice(0, 512).map((i) => {
        const t = hc.tags[i]; if (!t || !R.sim.vm.mem[t.area]) return null;
        const ks = blocks(t), now = env.now(); for (const k of ks) want.set(k, now);
        return ks.every((k) => read.has(k)) ? T.hmiRead(R.sim.vm, t) : null;
      });
      return r;
    };
    return R;
  }
  return { create };
});
