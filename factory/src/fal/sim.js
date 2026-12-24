// Gyakorlófal – működés: villamos hálózat, pneumatikus hálózat, hengerek. 10 ms-os lépés, megjelenítés nélkül (Node-ban is fut).
import { PARTS, ATM, CYL_H, sizeOf } from './parts.js';
import { isBus, itemOf, toWall, turn, wallIo } from './model.js';
import { bitAddr } from '../scene.js';
import { Room } from './room.js';

export const DT = 0.01, HOLD = 150;
const SUB = 5, P0 = 1.013;                              // részlépések, légköri nyomás (bar)
const AREA = 8.04e-4, ROD = 1.13e-4, MASS = 1.2;        // Ø32-es henger, Ø12-es rúd
const DEAD = 0.012, CELL = 0.01;                        // holttér és csomópont-térfogat (liter)
// átáramlás egy fojtáson: hangsebességű, majd ellipszis szerinti szakasz; visszaadja a (linearizált) vezetőképességet
export function conductance(pa, pb, c) {
  const hi = Math.max(pa, pb) + P0, lo = Math.min(pa, pb) + P0, r = lo / hi, f = (x) => (x <= 0.3 ? 1 : Math.sqrt(1 - ((x - 0.3) / 0.7) ** 2));
  return r > 0.98 ? c * f(0.98) / 0.02 : c * hi * f(r) / (hi - lo);
}
// a henger bütykének helye x löketnél: [közép x, y, félszélesség, félmagasság] a falon
export function camAt(cyl, x) { const w = sizeOf(cyl.type, cyl.p).w, [cx, cy] = toWall(cyl, w / 2 + 20 + x, 0), hor = cyl.rot % 2 === 0; return [cx, cy, hor ? 10 : CYL_H, hor ? CYL_H : 10]; }
// eléri-e a görgő / érzékelő (def.probe) a bütyköt
export function sees(it, [cx, cy, a, b]) { const q = PARTS[it.type].probe(it.p), [x, y] = toWall(it, q.x, q.y), [dx, dy] = turn(it.rot, 0, 1), X = x + dx * q.r, Y = y + dy * q.r, m = 5; return Math.min(x, X) - (dy ? m : 0) < cx + a && Math.max(x, X) + (dy ? m : 0) > cx - a && Math.min(y, Y) - (dx ? m : 0) < cy + b && Math.max(y, Y) + (dx ? m : 0) > cy - b; }
const magnet = (it, cyl, x) => Math.abs(it.u - (x - cyl.p.stroke / 2)) <= 6;
// a löket mely szakaszán kapcsolna az érzékelő: [tól, ig] mm vagy null
export function strokeRange(it, cyl) { let a = null, b = null; for (let x = 0; x <= cyl.p.stroke; x += 2) if (PARTS[it.type].host ? magnet(it, cyl, x) : sees(it, camAt(cyl, x))) { if (a === null) a = x; b = x; } return a === null ? null : [a, b]; }
export class WallSim {
  constructor(doc) { this.doc = doc; this.ms = 0; this.st = new Map(); this.p = new Map(); this.plc = null; this.sounds = []; this.loose = null; this.room = new Room(doc.room); this.bus = new Map(); this.busAt = []; this.rebuild(); }
  // a kapcsolás (elemek, kábelek) változása után; az állapotok és a nyomások megmaradnak
  rebuild() {
    const doc = this.doc, old = this.st; this.st = new Map();
    for (const it of doc.items) {
      const d = PARTS[it.type]; let s = old.get(it.id);
      if (!s) { s = { pil: {}, press: {}, el: {}, q: {}, i: {}, pos: 0, on: false, t: 0, x: 0, vel: 0 }; if (d.init) d.init(s); }
      s.it = it; s.sw = it.sw; s.d = d; s.v = (k) => this.volt(it.id + '.' + k); s.io = { p: (k) => this.press(it.id + '.' + k) }; if (d.cyl) s.x = Math.min(s.x, it.p.stroke);
      this.st.set(it.id, s);
    }
    this.io = wallIo(doc).filter((r) => r.wired).map((r) => Object.assign(r, { a: bitAddr(r.addr, r.dir) }));
    // csomópontok: légnemű és villamos külön; a kábelek és az állandó átkötések összevonják a csatlakozókat
    const up = new Map(), find = (k) => { while (up.has(k)) k = up.get(k); return k; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) up.set(a, b); };
    const ports = [], plugged = new Set();
    for (const it of doc.items) { const d = PARTS[it.type]; for (const p of d.ports(it.p)) if (p.kind === 'bus') for (const w of 'AB') ports.push([it, Object.assign({}, p, { k: p.k + '.' + w })]); else ports.push([it, p]); if (d.joins) for (const g of d.joins(it.p)) g.forEach((k) => join(it.id + '.' + g[0], it.id + '.' + k)); if (d.merge) { const g = d.merge(it.p); g.forEach((k) => join(it.id + '.' + g[0], it.id + '.' + k)); } }
    for (const c of doc.cables) { if (isBus(doc, c)) for (const [x, y] of c.swap ? ['AB', 'BA'] : ['AA', 'BB']) join(c.a.join('.') + '.' + x, c.b.join('.') + '.' + y); else join(c.a.join('.'), c.b.join('.')); plugged.add(c.a.join('.')); plugged.add(c.b.join('.')); }
    // kézben lévő cső: a bedugott vége nyitva tartja a csatlakozót (az önzárót is), és a szabad végén fúj
    const loose = this.loose && this.loose.join('.'); if (loose) plugged.add(loose);
    this.node = new Map(); this.air = []; this.nEl = 0; const elIx = new Map(), airIx = new Map();
    for (const [it, p] of ports) {
      const k = it.id + '.' + p.k, r = find(k);
      if (p.kind !== 'air') { if (!elIx.has(r)) elIx.set(r, this.nEl++); this.node.set(k, elIx.get(r)); continue; }
      if (!airIx.has(r)) { airIx.set(r, this.air.length); this.air.push({ p: 0, n: 0, v: CELL, open: [], g: [], flow: 0 }); }
      const n = airIx.get(r), a = this.air[n]; this.node.set(k, n);
      const was = this.p.get(k); if (was !== undefined) { a.p += was; a.n++; }
      if (k === loose) a.open.push({ k, exh: false, id: it.id, port: p, loose: true });
      if (!plugged.has(k) && !p.close) a.open.push({ k, exh: !!p.exh, id: it.id, port: p });
    }
    for (const a of this.air) if (a.n) a.p /= a.n;
    // vezetékek kapocsról kapocsra, az áramút követéséhez
    const ix = new Map(); for (const [it, p] of ports) if (p.kind === 'el') ix.set(it.id + '.' + p.k, ix.size);
    this.tx = ix; this.links = doc.cables.filter((c) => ix.has(c.a.join('.')) && ix.has(c.b.join('.'))).map((c) => [ix.get(c.a.join('.')), ix.get(c.b.join('.')), c.id]); this.cur = null;
    for (const it of doc.items) { const d = PARTS[it.type]; if (d.joins) for (const g of d.joins(it.p)) for (const k of g) if (k !== g[0] && ix.has(it.id + '.' + k)) this.links.push([ix.get(it.id + '.' + g[0]), ix.get(it.id + '.' + k), null]); }
    for (const [it, p] of ports) if (p.kind === 'net') { const s = this.st.get(it.id); (s.up = s.up || {})[p.k] = plugged.has(it.id + '.' + p.k); }
    this.keep(); this.vl = new Int8Array(this.nEl).fill(-1); this.leaks = []; this.short = false;
  }
  keep() { this.p.clear(); for (const [k, n] of this.node) if (this.air[n] && this.isAir(k)) this.p.set(k, this.air[n].p); }
  isAir(k) { if (!this.kinds) this.kinds = new Map(); const i = k.indexOf('.'), it = itemOf(this.doc, k.slice(0, i)); const id = it.type + k.slice(i); let v = this.kinds.get(id); if (v === undefined) { const p = PARTS[it.type].ports(it.p).find((x) => x.k === k.slice(i + 1)); v = !!p && p.kind === 'air'; this.kinds.set(id, v); } return v; }
  press(k) { const n = this.node.get(k); return n === undefined ? 0 : this.air[n].p; }
  // 1 = 24 V, 0 = M, null = lebeg
  volt(k) { const n = this.node.get(k), v = n === undefined ? -1 : this.vl[n]; return v < 0 ? null : v; }

  // ---- érzékelés: a bütyök a görgőnél / az érzékelő előtt, a dugattyú a mágneses érzékelőnél ----
  sense() {
    const cams = [];
    for (const s of this.st.values()) if (s.d.cyl) cams.push(camAt(s.it, s.x));
    for (const s of this.st.values()) {
      if (s.d.probe) { s.on = cams.some((c) => sees(s.it, c)); } else if (s.d.host) { const h = this.st.get(s.it.host); s.on = !!h && magnet(s.it, h.it, h.x) && s.v('BN') === 1 && s.v('BU') === 0; }
      if (s.d.drivers && s.d.probe) s.on = s.on && s.v('BN') === 1 && s.v('BU') === 0;
    }
  }
  // ---- villamos hálózat: hova jut el a 24 V és az M a zárt érintkezőkön át ----
  electric() {
    const v = this.vl, N = this.nEl, adj = Array.from({ length: N }, () => []), id = (s, k) => this.node.get(s.it.id + '.' + k);
    for (const s of this.st.values()) if (s.d.contacts) for (const [a, b] of s.d.contacts(s.it.p, s)) { const x = id(s, a), y = id(s, b); adj[x].push(y); adj[y].push(x); }
    const sup = [...this.st.values()].find((s) => s.d.supply), src = sup && sup.d.supply(sup.it.p, sup);
    const flood = (from) => { const seen = new Uint8Array(N), q = [from]; seen[from] = 1; while (q.length) for (const n of adj[q.pop()]) if (!seen[n]) { seen[n] = 1; q.push(n); } return seen; };
    v.fill(-1); this.short = false; if (sup) sup.fault = false;
    for (const s of this.st.values()) s.ovl = null;
    if (src) {
      const M = flood(id(sup, src[1])), L = flood(id(sup, src[0]));
      if (L[id(sup, src[1])]) { this.short = true; sup.fault = true; } else {
        for (let i = 0; i < N; i++) v[i] = L[i] ? 1 : M[i] ? 0 : -1;
        // félvezetős kimenetek (érzékelő, PLC): csak a tápoldal felől adnak 24 V-ot, zárlatra lekapcsolnak
        for (let again = true, g = 0; again && g < 20; g++) { again = false; for (const s of this.st.values()) if (s.d.drivers && !s.ovl) for (const [a, b] of s.d.drivers(s.it.p, s)) { const x = id(s, a), y = id(s, b); if (v[x] !== 1) continue; if (v[y] === 0) s.ovl = b; else if (v[y] < 0) { const f = flood(y); for (let i = 0; i < N; i++) if (f[i]) v[i] = 1; again = true; } } }
      }
    }
    for (const s of this.st.values()) if (s.d.loads) for (const [k, a, b] of s.d.loads(s.it.p, s)) { const x = v[id(s, a)], y = v[id(s, b)], on = (x === 1 && y === 0) || (x === 0 && y === 1); if (on !== !!s.el[k] && /^[YK]/.test(k)) this.sounds.push(['katt', s.it.id]); s.el[k] = on; }
  }
  // áramjárta vezetékek: kábel → irány (1: a → b, -1: b → a), az L+-tól a működő fogyasztókig és onnan vissza az M-ig
  flow() {
    if (this.cur) return this.cur; const out = this.cur = new Map(), sup = [...this.st.values()].find((s) => s.d.supply), src = sup && sup.d.supply(sup.it.p, sup); if (!src || this.short) return out;
    const N = this.tx.size, adj = Array.from({ length: N }, () => []), id = (s, k) => this.tx.get(s.it.id + '.' + k), both = (a, b, c) => { adj[a].push([b, c, 1]); adj[b].push([a, c, -1]); }, use = [[], []];
    for (const [a, b, c] of this.links) both(a, b, c);
    for (const s of this.st.values()) {
      if (s.d.contacts) for (const [a, b] of s.d.contacts(s.it.p, s)) both(id(s, a), id(s, b), null);
      if (s.d.drivers) { if (!s.ovl) for (const [a, b] of s.d.drivers(s.it.p, s)) if (s.v(a) === 1) adj[id(s, a)].push([id(s, b), null, 1]); const [a, b] = s.it.type === 'plc' ? ['L+', 'M'] : ['BN', 'BU']; if (s.v(a) === 1 && s.v(b) === 0) { use[0].push(id(s, a)); use[1].push(id(s, b)); } }
      if (s.d.loads) for (const [k, a, b] of s.d.loads(s.it.p, s)) if (s.el[k]) { const p = s.v(a) === 1; use[0].push(id(s, p ? a : b)); use[1].push(id(s, p ? b : a)); }
      if (s.it.type === 'plc') for (const k in s.i) if (s.i[k] && s.v(k) === 1) use[0].push(id(s, k));
    }
    // a tápegység kapcsától szélességi bejárás, majd a fogyasztóktól visszafelé a legrövidebb utakon
    [id(sup, src[0]), id(sup, src[1])].forEach((from, m) => {
      const dist = new Int32Array(N).fill(-1), q = [from], back = Array.from({ length: N }, () => []); dist[from] = 0;
      for (let i = 0; i < q.length; i++) for (const [n, c, dir] of adj[q[i]]) { if (dist[n] < 0) { dist[n] = dist[q[i]] + 1; q.push(n); } if (dist[n] === dist[q[i]] + 1) back[n].push([q[i], c, m ? -dir : dir]); }
      const seen = new Uint8Array(N), w = use[m].filter((n) => dist[n] >= 0); while (w.length) { const n = w.pop(); if (seen[n]) continue; seen[n] = 1; for (const [p, c, dir] of back[n]) { if (c) out.set(c, dir); w.push(p); } }
    });
    return out;
  }
  control(s) {
    const c = this.plc; s.power = s.v('L+') === 1 && s.v('M') === 0;
    if (c && c.begin) c.begin();
    for (const r of this.io) if (r.dir === 'I') { const v = s.power && s.v(r.k) === 1; s.i[r.k] = v; if (c) c.setIn(r.a, v ? 1 : 0); }
    if (c && c.power) c.power(s.power, this.ms);
    if (c) c.scanUntil(this.ms, this.ms + DT * 1000);
    s.state = c ? c.state : ''; for (const r of this.io) if (r.dir === 'Q') s.q[r.k] = !!(c && s.power && c.out(r.a));
  }
  // RS485-busz: a letöltött program Modbus-tételeire a falon lévő, jól bekötött eszközök felelnek, a válasz a PLC %I-területére kerül.
  // Állapotbájt, mint a valódi PLC-n: 0 rendben, 1 időtúllépés, 2 hibás keret (ketten felelnek), 0x80 | kivételkód
  field(plc) {
    const c = this.plc; if (!c) return; const m = c.modbus, devs = [...this.st.values()].filter((s) => s.d.regs);
    // a falról levett eszköz nem felel (időtúllépés); ha soha nem volt rajta, a Studióban kézzel állítható az értéke
    if (devs.length) this.busUsed = true; const live = m && (this.busUsed || c.sol);
    if (this.busDef !== m || !live) { const g = m ? JSON.stringify(m) : ''; if (g !== this.busSig || !live) { this.bus = new Map(); this.busAt = []; } this.busDef = m; this.busSig = g; }
    c.bus = this.bus;
    if (live) m.items.forEach((q, i) => {
      if (this.ms < (this.busAt[i] || 0)) return; this.busAt[i] = this.ms + Math.max(20, q.per || 1000);
      const on = plc.power ? devs.filter((s) => s.it.p.slave === q.slave && !this.busWhy(s, plc, m)) : [], r = on.length === 1 ? on[0].d.regs(q.fc, q.reg, q.qty, on[0]) : null;
      for (const s of on) { s.com = 0.15; s.rx = this.ms; }
      if (q.st < 64) this.bus.set(q.st, r === null ? (on.length ? 2 : 1) : Array.isArray(r) ? 0 : 0x80 | r);
      if (Array.isArray(r)) r.forEach((v, k) => { const o = q.off + 2 * k; if (o < 63) this.bus.set(o, v >> 8).set(o + 1, v & 255); });
    });
  }
  // miért nem felel az eszköz a buszon ('' = felel)
  busWhy(s, plc, m) { return !s.el.P ? 'nem kap 24 V-ot' : this.rtuWhy(s.it, plc.it) || (m && +s.it.p.baud !== m.baud ? `a sebessége ${s.it.p.baud} baud, a PLC buszáé ${m.baud} baud` : ''); }
  // a szoba levegője: a bekapcsolt készülékek hatása, és amit a távadó ebből (kis késéssel) mér
  climate() {
    const p = this.doc.room, R = this.room; let heat = 0, mist = 0, vent = 0; for (const s of this.st.values()) if (s.d.room && s.el.K) { if (s.d.room === 'heat') heat += s.it.p.w; else if (s.d.room === 'vent') vent += s.it.p.q; else mist += s.it.p.g; }
    this.heat = heat; this.mist = mist; this.vent = vent; R.step(DT, p, heat, mist, vent); const k = Math.min(1, DT * p.speed / 20);
    for (const s of this.st.values()) if (s.d.regs) { if (s.mt === undefined) { s.mt = R.t; s.mh = R.rh; s.rx = -1e9; } s.mt += (R.t - s.mt) * k; s.mh += (R.rh - s.mh) * k; }
  }
  // eljut-e a TáltosBus (RS485) a PLC-től az elemig, más eszközökön átfűzve is: '' = igen, különben az ok. A tápfeszültséget nem nézi.
  rtuWhy(it, plc) {
    const n = (i, w) => this.node.get(i.id + '.RS.' + w), a = n(it, 'A'), b = n(it, 'B'), A = n(plc, 'A'), B = n(plc, 'B'); if (a === undefined || A === undefined) return 'Nincs RS485-csatlakozója';
    if (a === b) return 'Az RS485 A és B vezetéke össze van kötve'; if (a === B && b === A) return 'Az RS485 A és B vezetéke fel van cserélve'; return a === A && b === B ? '' : 'Nincs bekötve az RS485 a PLC-hez';
  }
  // miért nem éri el a HMI-panel a PLC-t ('' = eléri); conn: 'rtu' = RS485, más = hálózati kábel, üres = bármelyik
  hmiWhy(it, conn) {
    const plc = [...this.st.values()].find((s) => s.it.type === 'plc'), n = (id, k) => this.node.get(id + '.' + k); if (!plc) return 'Nincs PLC a falon'; const P = plc.it.id;
    const net = () => {      // kábelek mentén, a feszültség alatt lévő hálózati kapcsolókon át
      const seen = new Set([n(it.id, 'NET')]); for (let again = true; again;) { again = false; for (const s of this.st.values()) if (s.it.type === 'halozat' && s.el.P) { const k = [1, 2, 3, 4].map((i) => n(s.it.id, 'P' + i)); if (k.some((x) => seen.has(x)) && k.some((x) => !seen.has(x))) { k.forEach((x) => seen.add(x)); again = true; } } }
      return seen.has(n(P, 'NET')) ? '' : 'Nem vezet hálózati kábel a PLC-hez';
    };
    const w = conn === 'rtu' ? this.rtuWhy(it, plc.it) : conn ? net() : this.rtuWhy(it, plc.it) && net() ? 'Nincs bekötve a PLC-hez' : ''; return w || (plc.power ? '' : 'A PLC nem kap 24 V-ot');
  }
  // gomb felengedése: a leggyorsabb koppintás is legalább HOLD ideig nyomja a gombot, így a relé és az elővezérelt szelep is meghúz
  release(s) { const t = (s.down || 0) + HOLD; if (this.ms >= t) s.press = {}; else s.rel = t; }
  pressOp(s, k) { s.press[k] = true; s.down = this.ms; s.rel = 0; }
  // ---- levegő: csomópontonként nyomás, az elemek belső útjai fojtások ----
  pneumatic() {
    const air = this.air, N = air.length, dt = DT / SUB, E = [], src = [], cyls = [];
    for (const s of this.st.values()) {
      const id = (k) => (k === ATM ? -1 : this.node.get(s.it.id + '.' + k));
      if (s.d.air) for (const [a, b, c, one, crack] of s.d.air(s.it.p, s)) E.push([id(a), id(b), c, one, null, crack || 0]);
      if (s.d.source) { const q = s.d.source(s.it.p, s); if (q) src.push([id(q.port), q.p, q.c]); }
      if (s.d.cyl) cyls.push([s, id('A'), s.d.dbl ? id('B') : -1]);
    }
    air.forEach((a, i) => { for (const o of a.open) E.push([i, -1, o.exh ? 1.2 : 0.9, 0, o]); a.out = 0; });
    for (let k = 0; k < SUB; k++) {
      for (const a of air) a.v = CELL;
      for (const [s, a, b] of cyls) { s.va = DEAD + AREA * s.x; s.vb = DEAD + (AREA - ROD) * (s.it.p.stroke - s.x); air[a].v += s.va; if (b >= 0) air[b].v += s.vb; }
      // implicit lépés: a kis térfogatú csomópontok sem lengenek be
      const gs = E.map(([a, b, c, one, , crack]) => { const x = air[a].p, y = b < 0 ? 0 : air[b].p; return one && x <= y + (crack || 0) ? 0 : conductance(x, y, c) * (crack ? 1 - crack / (x - y) : 1); }), gq = src.map(([n, p, c]) => (p > air[n].p ? conductance(p, air[n].p, c) : 0)), old = air.map((a) => a.p);
      const adj = Array.from({ length: N }, () => []); E.forEach(([a, b], i) => { if (!gs[i]) return; adj[a].push([b, gs[i]]); if (b >= 0) adj[b].push([a, gs[i]]); }); src.forEach(([n, p], i) => { if (gq[i]) adj[n].push([-2 - i, gq[i]]); });
      for (let it = 0; it < 14; it++) { let d = 0; for (let i = 0; i < N; i++) { if (!adj[i].length) continue; let q = air[i].v / dt * old[i], g = air[i].v / dt; for (const [j, c] of adj[i]) { g += c; if (j >= 0) q += c * air[j].p; else if (j <= -2) q += c * src[-2 - j][1]; } const n = q / g; d = Math.max(d, Math.abs(n - air[i].p)); air[i].p = n; } if (d < 1e-4) break; }
      E.forEach(([a, b, , , o], i) => { if (o) { o.q = gs[i] * air[a].p; } else if (b < 0) air[a].out = gs[i] * air[a].p; });
      for (const [s, a, b] of cyls) {
        const L = s.it.p.stroke, pa = air[a].p, pb = b < 0 ? 0 : air[b].p, x0 = s.x;
        let F = 100 * (pa * AREA * 1000 - pb * (AREA - ROD) * 1000) - (s.d.dbl ? 0 : 55 + 45 * s.x / L); // N (1 bar = 1e5 Pa)
        const fr = 22, vis = 90; if (Math.abs(s.vel) < 1e-3 && Math.abs(F) < fr) { s.vel = 0; continue; }
        F -= fr * Math.sign(s.vel || F); s.vel = (s.vel + F / MASS * dt) / (1 + vis / MASS * dt);
        s.x = Math.max(0, Math.min(L, s.x + s.vel * dt * 1000)); if ((s.x === 0 && s.vel < 0) || (s.x === L && s.vel > 0)) { if (s.free && Math.abs(s.vel) > 0.03) this.sounds.push(['koppan', s.it.id, Math.abs(s.vel)]); s.free = false; s.vel = 0; } else if (s.x > 2 && s.x < L - 2) s.free = true;   // csak a megérkezés koppan, a nekifeszülés nem
        // a kamrák térfogatváltozása a bezárt levegőt összenyomja / tágítja
        const dx = s.x - x0; if (dx) { const f = (n, dv) => { const q = air[n]; q.p = Math.max(-0.9, (q.p + P0) * q.v / (q.v + dv) - P0); q.v += dv; }; f(a, AREA * dx); if (b >= 0) f(b, -(AREA - ROD) * dx); }
      }
    }
    this.leaks = []; air.forEach((a, i) => { for (const o of a.open) if (o.q > 0.12) this.leaks.push({ id: o.id, port: o.port, q: o.q, exh: o.exh, loose: !!o.loose, p: a.p, node: i }); });
  }
  step() {
    for (const s of this.st.values()) if (s.rel && this.ms >= s.rel) { s.press = {}; s.rel = 0; }
    this.cur = null; this.sense(); this.electric();
    const plc = [...this.st.values()].find((s) => s.it.type === 'plc');
    this.climate(); if (plc) { this.field(plc); this.control(plc); this.electric(); }
    for (const s of this.st.values()) if (s.d.tick) { const was = s.pos; s.d.tick(s.it.p, s, s.io, DT); if (was !== s.pos) this.sounds.push(['valt', s.it.id]); }
    this.pneumatic(); this.keep(); if (this.sounds.length > 40) this.sounds.splice(0, this.sounds.length - 40);
    this.ms += DT * 1000;
  }
  // alaphelyzet: minden nyomás elszáll, a hengerek és a szelepek a kiinduló állásba kerülnek
  reset() { this.st.clear(); this.p.clear(); this.ms = 0; if (this.plc && this.plc.power) this.plc.power(false, 0); this.room.reset(this.doc.room); this.busAt = []; this.rebuild(); }
  // ---- hibakeresés: mi hiányzik vagy rossz a kapcsolásban ----
  problems() {
    const doc = this.doc, out = [], add = (id, text, err) => out.push({ id, text, err: !!err }), has = (id, k) => doc.cables.some((c) => (c.a[0] === id && c.a[1] === k) || (c.b[0] === id && c.b[1] === k)), nm = (id) => itemOf(doc, id).name;
    const sup = doc.items.find((i) => i.type === 'tap'), srv = doc.items.filter((i) => i.type === 'tapegyseg');
    if (this.short) add(sup.id, `Zárlat: az L+ és az M közvetlenül össze van kötve, a ${sup.name} tápegység lekapcsolt.`, true);
    for (const s of this.st.values()) if (s.ovl) add(s.it.id, `${s.it.name}: a(z) ${s.ovl} kimenet zárlatos, az M-re van kötve.`, true);
    for (const l of this.leaks) if (!l.exh && l.q > 0.3) add(l.id, `${nm(l.id)}: a(z) ${l.port.label || 'szabad'} csatlakozó${l.loose ? 'ba dugott cső másik vége szabad' : ' nyitott'}, itt szökik a levegő.`, true);
    const airUse = doc.items.some((i) => PARTS[i.type].cat === 'Szelepek' || PARTS[i.type].cyl), elUse = doc.items.some((i) => PARTS[i.type].drivers || (PARTS[i.type].loads && PARTS[i.type].loads(i.p).length));
    if (airUse && !srv.length) add(null, 'Nincs levegő-előkészítő a falon.'); for (const s of srv) if (!s.sw.be) add(s.id, `${s.name}: az elzárócsap zárva van.`);
    if (elUse && !sup) add(null, 'Nincs tápegység a falon.'); if (sup && !sup.sw.be) add(sup.id, `${sup.name}: a tápegység ki van kapcsolva.`);
    for (const it of doc.items) {
      const d = PARTS[it.type], s = this.st.get(it.id), miss = [];
      if (it.type === 'plc') { if (!has(it.id, 'L+') || !has(it.id, 'M')) add(it.id, `${it.name}: az L+ vagy az M nincs bekötve.`, true); else if (sup && sup.sw.be && !this.short && !s.power) add(it.id, `${it.name}: nem kap 24 V-ot.`, true); continue; }
      // közös kapcsú elem: a használaton kívüli lámpa nem hiba
      if (d.common) { const n = d.loads(it.p).filter(([, a]) => has(it.id, a)).length, c = has(it.id, d.common); if (n && !c) add(it.id, `${it.name}: a közös M kapocs nincs bekötve, így egyik lámpa sem világít.`); else if (c && !n) add(it.id, `${it.name}: egyik lámpa kapcsa sincs bekötve.`); }
      else if (d.loads) for (const [k, a, b] of d.loads(it.p)) { const n = has(it.id, a) + has(it.id, b); if (n === 1) add(it.id, `${it.name}: ${k === 'T' || k === 'P' ? 'a tápfeszültség (L+, M)' : 'a(z) ' + k} csak az egyik kapcsán van bekötve.`); else if (!n && !(k === 'X' || k === 'K') && !(d.coils === 2 && it.type === 'sz53tek')) miss.push(k === 'P' ? 'L+ és M (tápfeszültség)' : k === 'T' ? 'L+ és M (állandó tápfeszültség, a késleltetéshez kell)' : k + ' tekercs'); }
      if (it.type === 'hmi') { const net = has(it.id, 'NET'), rs = has(it.id, 'RS'), w = s.el.P && this.hmiConn && this.hmiWhy(it, this.hmiConn.get(it.id)); if (!net && !rs) miss.push('hálózati kábel (NET) vagy RS485-kábel a PLC-hez'); else if (w) add(it.id, `${it.name}: ${w[0].toLowerCase() + w.slice(1).replace('plc', 'PLC')}.`, true); }
      if (d.regs) {
        const plc = [...this.st.values()].find((x) => x.it.type === 'plc'), m = this.plc && this.plc.modbus, w = plc && s.el.P && this.busWhy(s, plc, m), two = doc.items.find((x) => x !== it && PARTS[x.type].regs && x.p.slave === it.p.slave);
        if (!has(it.id, 'RS')) miss.push('RS485 a PLC-hez'); else if (w) add(it.id, `${it.name}: ${w[0].toLowerCase() + w.slice(1)}.`, true);
        else if (two) add(it.id, `${it.name} és ${two.name}: ugyanaz a slave-címük (${it.p.slave}). Egy buszon minden eszköznek saját cím kell.`, true);
        else if (plc && this.plc && s.el.P && plc.power && !(m && m.items.some((q) => q.slave === it.p.slave))) add(it.id, `${it.name}: a PLC-be töltött program nem kérdezi a(z) ${it.p.slave}. címet. Vedd fel az eszközt a Studióban (Eszközök és hálózatok), és töltsd le újra.`);
      }
      if (d.drivers) { const w = ['BN', 'BU', 'BK'].filter((k) => !has(it.id, k)); if (w.length) miss.push(w.join(', ')); }
      if (d.cat === 'Szelepek' && !has(it.id, '1') && !(/^sz32(gomb|kar|gorgo)$/.test(it.type) && has(it.id, '3'))) miss.push('1-es (táplevegő)');
      if (d.cyl) { if (!has(it.id, 'A')) miss.push('A'); if (d.dbl && !has(it.id, 'B')) miss.push('B'); }
      if (miss.length) add(it.id, `${it.name}: nincs bekötve: ${miss.join('; ')}.`);
    }
    for (const t of this.dead()) add(t.id, t.text, true);
    return out;
  }
  // olyan tekercs vagy lámpa, amely mindkét kapcsán be van kötve, de az érintkezők egyetlen állásában sem kaphat feszültséget
  dead() {
    const sup = [...this.st.values()].find((s) => s.d.supply), out = []; if (!sup) return out;
    const N = this.nEl, adj = Array.from({ length: N }, () => []), id = (s, k) => this.node.get(s.it.id + '.' + k), used = new Set(this.doc.cables.flatMap((c) => [c.a.join('.'), c.b.join('.')]));
    for (const s of this.st.values()) {
      if (s.d.contacts) for (const on of [false, true]) for (const [a, b] of s.d.contacts(s.it.p, { on, sw: { be: on }, press: {} })) { const x = id(s, a), y = id(s, b); adj[x].push(y); adj[y].push(x); }
      const out1 = s.it.type === 'plc' ? s.d.ports(s.it.p).filter((p) => p.k[0] === 'Q').map((p) => ['L+', p.k]) : s.d.drivers ? [['BN', 'BK']] : []; for (const [a, b] of out1) adj[id(s, a)].push(id(s, b));
    }
    const flood = (from) => { const seen = new Uint8Array(N), q = [from]; seen[from] = 1; while (q.length) for (const n of adj[q.pop()]) if (!seen[n]) { seen[n] = 1; q.push(n); } return seen; };
    const L = flood(id(sup, 'L1')), M = flood(id(sup, 'M1'));
    for (const s of this.st.values()) if (s.d.loads) for (const [k, a, b] of s.d.loads(s.it.p, s)) {
      if (!used.has(s.it.id + '.' + a) || !used.has(s.it.id + '.' + b)) continue; const x = id(s, a), y = id(s, b); if (x !== y && ((L[x] && M[y]) || (L[y] && M[x]))) continue;
      const lab = (q) => s.d.ports(s.it.p).find((p) => p.k === q).label, why = x === y ? 'a két kapcsa össze van kötve' : !L[x] && !L[y] ? 'egyik kapcsához sem vezet út az L+-tól' : !M[x] && !M[y] ? 'egyik kapcsától sem vezet út az M-hez' : 'az L+ és az M ugyanarra a kapcsára jut';
      out.push({ id: s.it.id, text: `${s.it.name} (${lab(a)}–${lab(b)}) így sosem kaphat feszültséget: ${why}. Nézd meg, jó érintkezőre kötötted-e.` }); void k;
    }
    return out;
  }
}
