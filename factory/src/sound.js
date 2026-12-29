// Hangok: a csarnok és a gyakorlófal közös hangkeltője. Minden hang számolt, hangfájl nincs.
// Folyamatos hangok (level): hiss = levegő, motor = szalagok hajtása, emel = emelő és fordítóasztal. Egyszeriek (hit): lásd ONCE.
const KEY = 'taltosgyar.hang.v1';
// f: kezdő magasság (Hz), v: hangerő, t: hossz (s), w: hullámforma; noise: zaj, szűrő határfrekvenciája
const ONCE = {
  fust: { f: 70, v: 0.3, t: 0.5, w: 'sawtooth' }, katt: { f: 900, v: 0.03, t: 0.05, w: 'square' }, valt: { f: 210, v: 0.12, t: 0.05, w: 'triangle' }, koppan: { f: 95, v: 0.12, t: 0.12, w: 'triangle' },
  dobban: { f: 130, v: 0.16, t: 0.09, w: 'sine', noise: 700, nv: 0.1 }, lada: { f: 170, v: 0.14, t: 0.14, w: 'triangle', noise: 1400, nv: 0.12 }, ad: { f: 320, v: 0.05, t: 0.06, w: 'triangle' }, pukk: { noise: 2600, nv: 0.11, t: 0.16, high: true },
};
export function createSound() {
  let ac = null, buf = null, on = true, loops = {}; const at = {};
  try { on = localStorage.getItem(KEY) !== '0'; } catch (e) { void e; }
  const src = () => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; return s; }, filt = (type, f, q) => { const x = ac.createBiquadFilter(); x.type = type; x.frequency.value = f; if (q) x.Q.value = q; return x; };
  const S = {
    get on() { return on; },
    set(v) { on = v; try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) { void e; } if (v) S.unlock(); else S.quiet(); },
    get ready() { return !!ac; },
    // a böngésző csak felhasználói műveletre enged hangot
    unlock() {
      if (!on) return; if (ac) { if (ac.state === 'suspended' && !document.hidden) ac.resume(); return; }
      try {
        ac = new AudioContext(); buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const loop = (nodes, start) => { const g = ac.createGain(); g.gain.value = 0; for (const n of nodes) n.connect(g); g.connect(ac.destination); start.forEach((x) => x.start()); return { g, v: 0 }; };
        const h = src(), hf = filt('highpass', 3200); h.connect(hf); loops.hiss = loop([hf], [h]);
        // villanymotor és görgők: mély búgás és tompa surrogás; a magassága a sebességet követi
        const m = src(), mf = filt('bandpass', 260, 0.8), o = ac.createOscillator(), of = filt('lowpass', 240), og = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = 52; og.gain.value = 0.35; m.connect(mf); o.connect(of); of.connect(og); loops.motor = Object.assign(loop([mf, og], [m, o]), { o, f0: 52 });
        const e = ac.createOscillator(), ef = filt('lowpass', 500); e.type = 'sawtooth'; e.frequency.value = 96; e.connect(ef); loops.emel = Object.assign(loop([ef], [e]), { o: e, f0: 96 });
        document.addEventListener('visibilitychange', () => { if (ac) document.hidden ? ac.suspend() : ac.resume(); });
      } catch (e) { ac = null; }
    },
    level(k, v, pitch) { const l = loops[k]; if (!l) return; if (!on) v = 0; if (v !== l.v) { l.v = v; l.g.gain.setTargetAtTime(v, ac.currentTime, k === 'hiss' ? 0.03 : 0.08); } if (l.o && pitch) l.o.frequency.setTargetAtTime(l.f0 * pitch, ac.currentTime, 0.08); },
    quiet() { for (const k in loops) S.level(k, 0); },
    hit(k, vol = 1) {
      if (!ac || !on || document.hidden) return; const d = ONCE[k], t = ac.currentTime; if (t - (at[k] || -1) < 0.04) return; at[k] = t;
      const env = (v) => { const g = ac.createGain(); g.gain.setValueAtTime(Math.max(0.0006, Math.min(0.25, v * vol)), t); g.gain.exponentialRampToValueAtTime(0.0005, t + d.t); g.connect(ac.destination); return g; };
      if (d.f) { const o = ac.createOscillator(); o.type = d.w; o.frequency.setValueAtTime(d.f, t); o.frequency.exponentialRampToValueAtTime(d.f * 0.5, t + 0.05); o.connect(env(d.v)); o.start(t); o.stop(t + d.t + 0.03); }
      if (d.noise) { const s = src(), f = filt(d.high ? 'highpass' : 'lowpass', d.noise); s.connect(f); f.connect(env(d.nv)); s.start(t, Math.random()); s.stop(t + d.t + 0.03); }
    },
  };
  return S;
}

// A csarnok hangjai: a szimuláció két képkocka közti változásaiból. cam(x, y, z) → 0..1 hangerő a távolság szerint.
export class HallEar {
  constructor() { this.sim = null; this.i = new Map(); this.q = new Map(); }
  // visszaadja a megszólaló hangokat és a folyamatos hangok szintjét; a hangkeltéstől független, így Node-ban is ellenőrizhető
  listen(sim, cam) {
    const hits = [], lv = { motor: 0, emel: 0, speed: 0 }, first = this.sim !== sim; if (first) { this.sim = sim; this.i.clear(); this.q.clear(); }
    for (const i of sim.insts) {
      const e = i.e, t = e.type, was = this.i.get(e.id), now = { on: i.on, move: i.move, pos: i.pos, top: Math.max(i.count || 0, was ? was.top : 0) }, vol = cam(e.x, 1, e.z), hit = (k, v = 1) => hits.push([k, v * vol]); this.i.set(e.id, now);
      { const v = Math.abs(i.v || 0); if (v > 0.01) { lv.motor += vol * Math.min(1, 0.4 + v / 4); lv.speed = Math.max(lv.speed, v); } }
      if (!was) continue;
      if (t === 'henger' || t === 'kapu') { const S = t === 'henger' ? e.p.stroke : 15 / 16; if (was.on !== now.on) { hit('valt', 0.7); hit('pukk'); } if (was.move !== now.move && (now.move === 0 || now.move === S)) hit('koppan', 1.3); }
      else if (t === 'gomb' || t === 'kapcsolo' || t === 'vesz') { if (was.on !== now.on) hit('katt', t === 'vesz' ? 2 : 1.4); }
      else if (t === 'emelo' || t === 'fordito') { if (Math.abs(now.pos - was.pos) > 1e-5) lv.emel += vol; }
      else if (t === 'scara') { if (i.w > 0.01) lv.emel += vol * 0.7; now.held = !!i.held; if (was.held !== now.held) hit(now.held ? 'pukk' : 'valt', 0.8); }
      else if (t === 'lada' && now.top > was.top) hit('lada');      // a peremen visszapattanó darab csak egyszer szól
    }
    if (sim.joined > (this.joined || 0) && !first) hits.push(['koppan', 1.2]); this.joined = sim.joined;      // bepattant egy fedél
    const seen = new Set();
    for (const q of sim.parts) {
      seen.add(q.id); const vy = q.body.linvel().y, was = this.q.get(q.id); this.q.set(q.id, vy); if (was === undefined) { if (!first) hits.push(['ad', cam(q.pos.x, q.pos.y, q.pos.z)]); continue; }
      if (was < -1.6 && vy > was * 0.4) hits.push(['dobban', Math.min(1.4, -was / 4) * cam(q.pos.x, q.pos.y, q.pos.z)]);      // leérkezett
    }
    for (const k of this.q.keys()) if (!seen.has(k)) this.q.delete(k);
    return { hits, lv };
  }
  play(snd, sim, playing, cam) {
    if (!sim || !playing) { if (!sim) this.sim = null; snd.level('motor', 0); snd.level('emel', 0); return; }
    const { hits, lv } = this.listen(sim, cam); for (const [k, v] of hits) snd.hit(k, v);
    snd.level('motor', lv.motor ? 0.05 * Math.min(1, 0.45 + lv.motor * 0.14) * Math.min(1, lv.motor) : 0, 0.8 + 0.25 * Math.min(3, lv.speed)); snd.level('emel', 0.03 * Math.min(1, lv.emel));
  }
}
