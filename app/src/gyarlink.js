// Élő kapcsolat a Táltos Gyárral (0.17.0): a PLC-t a Studio szimulátora futtatja, a Gyár a gépet.
// Azonos eredetű lapok közti BroadcastChannel (böngésző, asztali alkalmazás) – hálózat, szerver nem kell hozzá.
// Üzenetek a Gyártól:  hello | io { plc, seq, in, mask, scene } | bye | tags { plc, tags } | project { sol } | grow { plc, addrs }
//                       stations { plc, list } – a gép távoli I/O-állomásai: név, MAC, IP, táp, hibák (0.32.0)
//                       hmi { plc, cid, id, sig, seq, idx, w } – egy HMI-elem a Gyárban: képek, változók olvasása, írása (0.19.0)
//         a Studiótól: info { project, plcs } | out { plc, seq, state, q } | busy { plc } | ack { ok, msg } | hmi { plc, cid, seq, sig, model | vals | err }
//                       station { plc, id, op: 'name' | 'flash', name } – eszköznév kiosztása, LED villogtatása | bye
// `info` plcs[].bus (0.20.0): a letöltött program Modbus RTU-tételei; a Gyár érzékelői ezekre az `io` bemeneti bájtjaiban felelnek.
// `in`/`mask`: 64–64 bájt; a maszk a Gyár által hajtott %I-biteket jelöli, a többi bemenet a Studióban kapcsolható.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TPLC_GYARLINK = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const CHANNEL = 'taltos.gyar.v1', N = 64, TIMEOUT = 3000;
  const isBytes = (b) => b instanceof Uint8Array && b.length === N;
  // env: { project(), hmi(plcId, id) → { hc } | { err }, plcs(): [{ plc, sim, pins, tags, hmis, bus }], tick(), changed(), addTags(plcId, tags), growCpu(plcId, címek), openProject(sol), now() }
  function create(env, Channel) {
    const Ch = Channel || (typeof BroadcastChannel === 'function' ? BroadcastChannel : null);
    const links = new Map();      // PLC-azonosító → { gid, in, mask, at, scene }
    const sid = 's' + Math.random().toString(36).slice(2, 10);
    if (!Ch) return { sid, links, linkOf: () => null, driven: () => false, station() {}, poll() {}, close() {} };
    const ch = new Ch(CHANNEL);
    const send = (m) => ch.postMessage(Object.assign({ v: 1, from: 'studio', sid }, m));
    const find = (id) => env.plcs().find((x) => x.plc.id === id) || null;
    const info = () => send({ t: 'info', project: env.project(), plcs: env.plcs().map((x) => ({ id: x.plc.id, name: x.plc.device.name, active: !!x.active, state: stateOf(x.sim), real: !!x.real, cpu: x.cpu, pins: x.pins, tags: x.tags, hmis: x.hmis || [], bus: x.bus || null })) });
    const stateOf = (sim) => (sim && sim.vm ? sim.state : 'NINCS PROGRAM');
    // a hajtott bemenetek beírása; a felszabaduló bitek 0-ra esnek (mint a kihúzott vezeték)
    function apply(l, x, inp, mask) {
      const m = x && x.sim && x.sim.vm ? x.sim.vm.mem[0] : null;
      for (let i = 0; i < N; i++) { if (m) m[i] = (m[i] & ~(mask[i] | l.mask[i])) | (inp[i] & mask[i]); }
      l.in = inp; l.mask = mask;
    }
    function release(id) {
      const l = links.get(id); if (!l) return;
      apply(l, find(id), new Uint8Array(N), new Uint8Array(N)); links.delete(id); env.changed(l, false);
    }
    ch.onmessage = (ev) => {
      const m = ev.data;
      if (!m || m.v !== 1 || m.from !== 'gyar' || typeof m.gid !== 'string') return;
      if (m.t === 'hello') { info(); return; }
      if (m.t === 'bye') { for (const [id, l] of links) if (l.gid === m.gid) release(id); return; }
      if (m.sid !== sid) return;
      if (m.t === 'io') {
        const x = find(m.plc); if (!x || !isBytes(m.in) || !isBytes(m.mask)) return;
        let l = links.get(m.plc);
        if (l && l.gid !== m.gid) { send({ t: 'busy', gid: m.gid, plc: m.plc }); return; }
        const fresh = !l;
        if (!l) { for (const [id, o] of links) if (o.gid === m.gid) release(id); l = { gid: m.gid, in: null, mask: new Uint8Array(N) }; links.set(m.plc, l); }
        l.at = env.now(); l.scene = String(m.scene || '').slice(0, 80);
        apply(l, x, m.in, m.mask);
        // a Gyár üzenete hajtja a ciklust is: így háttérbe került Studio-lapon sem lassul le a PLC
        env.tick();
        const vm = x.sim && x.sim.vm;
        send({ t: 'out', gid: m.gid, plc: m.plc, seq: m.seq, state: stateOf(x.sim), q: vm ? vm.mem[1].slice(0, N) : new Uint8Array(N) });
        if (fresh) env.changed(l, true);
      } else if (m.t === 'hmi') {
        // csak annak a Gyárnak, amelyik ezt a PLC-t hajtja; írni csak a HMI írható változóit lehet, a szimulátorban
        const l = links.get(m.plc), x = find(m.plc); if (!l || l.gid !== m.gid || !x || !env.hmi) return;
        const vm = x.sim && x.sim.vm, r = env.hmi(m.plc, String(m.id));
        send(Object.assign({ t: 'hmi', gid: m.gid, plc: m.plc, cid: m.cid, seq: m.seq }, !vm ? { err: 'program' } : r.hc ? env.serve(r.hc, vm, m) : { err: r.err }));
      } else if (m.t === 'stations') { const l = links.get(m.plc); if (l && l.gid === m.gid && Array.isArray(m.list)) l.stations = m.list.slice(0, 64); }
      else if (m.t === 'tags') Promise.resolve(env.addTags(m.plc, m.tags)).then((r) => { send({ t: 'ack', gid: m.gid, ok: r.ok, msg: r.msg }); info(); });
      else if (m.t === 'grow') Promise.resolve(env.growCpu(m.plc, m.addrs)).then((r) => { send({ t: 'ack', gid: m.gid, ok: r.ok, msg: r.msg }); info(); });
      else if (m.t === 'project') Promise.resolve(env.openProject(m.sol)).then((r) => { send({ t: 'ack', gid: m.gid, ok: r.ok, msg: r.msg }); info(); });
    };
    info();
    return {
      sid, links, info, drop: release,
      linkOf: (id) => links.get(id) || null,
      station: (id, st, op, name) => { const l = links.get(id); if (l) send({ t: 'station', gid: l.gid, plc: id, id: st, op, name: name || '' }); },
      driven: (id, offset, bit) => { const l = links.get(id); return !!l && !!(l.mask[offset] >> bit & 1); },
      poll() { for (const [id, l] of links) if (env.now() - l.at > TIMEOUT || !find(id)) release(id); },
      close() { send({ t: 'bye' }); ch.close(); },
    };
  }
  return { CHANNEL, create };
});
