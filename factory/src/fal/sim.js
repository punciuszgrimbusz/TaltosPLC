// Gyakorlófal – működés: villamos hálózat, pneumatikus hálózat, hengerek. 10 ms-os lépés, megjelenítés nélkül (Node-ban is fut).
import T from '../../../app/src/core.js';
import { PARTS, ATM, CYL_H, PLUG_POWER, pinPorts, sizeOf } from './parts.js';
import { boardOf, isBus, itemOf, itemsOf, pinPairs, plugOf, sideOf, toWall, turn, wallIo } from './model.js';
import { bitAddr } from '../scene.js';
import { Room } from './room.js';

export const DT = 0.01, HOLD = 150;
const HOT = 90, COOL = 60;                              // a fűtésvezérlő hővédelme: ekkora olajhőmérsékletnél letilt, illetve újra enged (°C)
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
export const SMOKE = 0.35, STUTTER = 0.08;               // összekötött +24 V-nál ekkora eséllyel füstöl le egy táp bekapcsoláskor; földhuroknál ennyi buszkérés marad válasz nélkül
export class WallSim {
  constructor(doc) { this.rnd = Math.random; this.burnt = new Set(); this.pairs = null; this.doc = doc; this.ms = 0; this.st = new Map(); this.p = new Map(); this.plc = null; this.sounds = []; this.loose = null; this.room = new Room(doc.room); this.bus = new Map(); this.busAt = new Map(); this.okAt = new Map(); this.rebuild(); }
  // a kapcsolás (elemek, kábelek) változása után; az állapotok és a nyomások megmaradnak
  rebuild() {
    const doc = this.doc, old = this.st; this.st = new Map();
    for (const it of itemsOf(doc)) {
      const d = PARTS[it.type]; let s = old.get(it.id);
      if (!s) { s = { pil: {}, press: {}, el: {}, q: {}, i: {}, pos: 0, on: false, t: 0, x: 0, vel: 0 }; if (d.init) d.init(s); if (d.sim) s.dev = T.simDevice(d.tdd, it.p.max); }
      s.it = it; s.sw = it.sw; s.d = d; s.v = (k) => this.volt(it.id + '.' + k); s.io = { p: (k) => this.press(it.id + '.' + k) }; if (d.cyl) s.x = Math.min(s.x, it.p.stroke);
      this.st.set(it.id, s);
    }
    this.io = wallIo(doc).filter((r) => r.wired).map((r) => Object.assign(r, { a: bitAddr(r.addr, r.dir) }));
    // csomópontok: légnemű és villamos külön; a kábelek és az állandó átkötések összevonják a csatlakozókat
    const up = new Map(), find = (k) => { while (up.has(k)) k = up.get(k); return k; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) up.set(a, b); };
    const ports = [], plugged = new Set();
    for (const it of itemsOf(doc)) { const d = PARTS[it.type]; for (const p of d.ports(it.p).flatMap(pinPorts)) if (p.kind === 'bus') for (const w of 'AB') ports.push([it, Object.assign({}, p, { k: p.k + '.' + w })]); else ports.push([it, p]); if (d.joins) for (const g of d.joins(it.p)) g.forEach((k) => join(it.id + '.' + g[0], it.id + '.' + k)); if (d.merge) { const g = d.merge(it.p); g.forEach((k) => join(it.id + '.' + g[0], it.id + '.' + k)); } }
    const plugs = doc.cables.filter((c) => plugOf(doc, c)).flatMap((c) => pinPairs(doc, c).map(([n, m]) => [c.a.join('.') + '.' + n, c.b.join('.') + '.' + m]));
    for (const [a, b] of plugs) join(a, b);
    for (const c of doc.cables) { if (isBus(doc, c)) for (const [x, y] of c.swap ? ['AB', 'BA'] : ['AA', 'BB']) join(c.a.join('.') + '.' + x, c.b.join('.') + '.' + y); else join(c.a.join('.'), c.b.join('.')); plugged.add(c.a.join('.')); plugged.add(c.b.join('.')); }
    // kézben lévő cső: a bedugott vége nyitva tartja a csatlakozót (az önzárót is), és a szabad végén fúj
    const loose = this.loose && this.loose.join('.'); if (loose) plugged.add(loose);
    // régi gépek szigete (központi tápkapocs nélkül): ha a kábelén vagy vezetéken nem jön 24 V, a saját szekrénye tápegységéről kapja
    const fed = this.passive(find, join);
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
    // a henger csatlakozójára szerelt fojtó-visszacsapó mögött a kamra külön csomópont
    for (const s of this.st.values()) if (s.d.cyl && s.d.field) { s.th = s.d.throttles(s.it.p); for (const k in s.th) { const key = s.it.id + '.~' + k, was = this.p.get(key); this.node.set(key, this.air.length); this.air.push({ p: was || 0, n: 0, v: CELL, open: [], g: [], flow: 0 }); } }
    for (const a of this.air) if (a.n) a.p /= a.n;
    // vezetékek kapocsról kapocsra, az áramút követéséhez
    const ix = new Map(); for (const [it, p] of ports) if (p.kind === 'el') ix.set(it.id + '.' + p.k, ix.size);
    this.tx = ix; this.links = doc.cables.filter((c) => ix.has(c.a.join('.')) && ix.has(c.b.join('.'))).map((c) => [ix.get(c.a.join('.')), ix.get(c.b.join('.')), c.id]).concat(plugs.map(([a, b]) => [ix.get(a), ix.get(b), null])); this.cur = null;
    for (const it of itemsOf(doc)) { const d = PARTS[it.type]; if (d.joins) for (const g of d.joins(it.p)) for (const k of g) if (k !== g[0] && ix.has(it.id + '.' + k)) this.links.push([ix.get(it.id + '.' + g[0]), ix.get(it.id + '.' + k), null]); }
    for (const [a, b] of fed) if (ix.has(a) && ix.has(b)) this.links.push([ix.get(a), ix.get(b), null]);
    for (const [it, p] of ports) if (p.kind === 'net') { const s = this.st.get(it.id); (s.up = s.up || {})[p.k] = plugged.has(it.id + '.' + p.k); }
    this.keep(); this.vl = new Int8Array(this.nEl).fill(-1); this.leaks = []; this.short = false; this.electric();      // az Ellenőrzés a módosítás után rögtön a valódi állapotot lássa
  }
  keep() { this.p.clear(); for (const [k, n] of this.node) if (this.air[n] && (k.includes('.~') || this.isAir(k))) this.p.set(k, this.air[n].p); }
  isAir(k) { if (!this.kinds) this.kinds = new Map(); const i = k.indexOf('.'), it = itemOf(this.doc, k.slice(0, i)); const id = it.type + k.slice(i); let v = this.kinds.get(id); if (v === undefined) { const p = PARTS[it.type].ports(it.p).find((x) => x.k === k.slice(i + 1)); v = !!p && p.kind === 'air'; this.kinds.set(id, v); } return v; }
  // A 24 V forrása lapról: a tápegység, ennek híján a tápkábelt fogadó elosztó, különben az a sziget, amelyik a kábelén már kap.
  passive(find, join) {
    const doc = this.doc, out = [], gate = new Set(), taps = doc.items.filter((i) => PARTS[i.type].supply), l = doc.items.filter((i) => PARTS[i.type].feed && (!PARTS[i.type].central || i.p.auto)).sort((a, b) => a.x - b.x); if (!l.length || !taps.length) return out;
    for (const i of doc.items) { const d = PARTS[i.type]; if (d.contacts) for (const q of d.ports(i.p)) if (q.kind === 'el') gate.add(find(i.id + '.' + q.k)); }      // érintkezőn át vezetett 24 V: azt a kapcsoló adja, nem a sín
    const live = (k, n) => taps.some((q) => find(q.id + '.' + 'LM'[n] + '1') === find(k)), feeds = (i) => PARTS[i.type].feed(i.p).map((k) => i.id + '.' + k);
    for (const i of l) {
      const b = boardOf(doc, i.x), on = (q) => boardOf(doc, q.x) === b, t = taps.find(on), r = t ? null : doc.items.find((q) => PARTS[q.type].rail && on(q)), s = t || r ? null : l.find((q) => q !== i && on(q) && feeds(q).every(live)), src = t ? [t.id + '.L1', t.id + '.M1'] : r ? PARTS[r.type].rail.map((k) => r.id + '.' + k) : s ? feeds(s) : null; if (!src) continue;
      feeds(i).forEach((me, n) => { if (gate.has(find(me)) || live(me, n)) return; join(me, src[n]); out.push([src[n], me]); });
    }
    return out;
  }
  press(k) { const n = this.node.get(k); return n === undefined ? 0 : this.air[n].p; }
  // 1 = 24 V, 0 = M, null = lebeg
  same(a, b) { const x = this.node.get(a), y = this.node.get(b); return !this.dom || this.dom[x] === this.dom[y]; }      // közös 0 V-hoz mért feszültségek-e
  volt(k) { const n = this.node.get(k), v = n === undefined ? -1 : this.vl[n]; return v < 0 ? null : v; }

  // ---- érzékelés: a bütyök a görgőnél / az érzékelő előtt, a dugattyú a mágneses érzékelőnél ----
  sense() {
    const cams = [];
    for (const s of this.st.values()) if (s.d.cyl && !s.d.field) cams.push(camAt(s.it, s.x));
    for (const s of this.st.values()) {
      if (s.d.probe) { s.on = cams.some((c) => sees(s.it, c)); } else if (s.d.host) { const h = this.st.get(s.it.host); s.on = !!h && magnet(s.it, h.it, h.x) && s.v('BN') === 1 && s.v('BU') === 0; }
      if (s.d.drivers && s.d.probe) s.on = s.on && s.v('BN') === 1 && s.v('BU') === 0;
    }
  }
  // ---- villamos hálózat: hova jut el a 24 V és az M a zárt érintkezőkön át ----
  electric() {
    const v = this.vl, N = this.nEl, adj = Array.from({ length: N }, () => []), id = (s, k) => this.node.get(s.it.id + '.' + k);
    for (const s of this.st.values()) if (s.d.contacts) for (const [a, b] of s.d.contacts(s.it.p, s)) { const x = id(s, a), y = id(s, b); adj[x].push(y); adj[y].push(x); }
    const flood = (from) => { const seen = new Uint8Array(N), q = [from]; seen[from] = 1; while (q.length) for (const n of adj[q.pop()]) if (!seen[n]) { seen[n] = 1; q.push(n); } return seen; };
    v.fill(-1); this.short = false; const on = []; let dom = null; this.loop = null;
    for (const s of this.st.values()) { s.ovl = null; if (s.d.supply) { s.fault = false; s.burnt = this.burnt.has(s.it.id); const r = !s.burnt && s.d.supply(s.it.p, s); if (r) on.push({ s, l: id(s, r[0]), m: id(s, r[1]) }); } }
    for (const q of on) { q.M = flood(q.m); q.L = flood(q.l); if (q.L[q.m]) this.short = q.s.fault = true; }
    // egy kiégett táp az egész gépet leállítja: cseréig sehol nincs 24 V
    let live = this.dark() ? [] : on.filter((q) => !q.s.fault); if (live.length > 1) live = this.parallel(live); else { this.pairs = ''; this.joined = []; }
    if (live.length) {
        if (live.length > 1) dom = new Int16Array(N).fill(-1);
        for (const q of live) for (let i = 0; i < N; i++) if (q.L[i] || q.M[i]) { v[i] = q.L[i] ? 1 : 0; if (dom) dom[i] = q.dom; }
        // félvezetős kimenetek (érzékelő, PLC): csak a tápoldal felől adnak 24 V-ot, zárlatra lekapcsolnak
        for (let again = true, g = 0; again && g < 20; g++) { again = false; for (const s of this.st.values()) if (s.d.drivers && !s.ovl) for (const [a, b] of s.d.drivers(s.it.p, s)) { const x = id(s, a), y = id(s, b); if (v[x] !== 1) continue; if (v[y] === 0) s.ovl = b; else if (v[y] < 0) { const f = flood(y); for (let i = 0; i < N; i++) if (f[i]) { v[i] = 1; if (dom) dom[i] = dom[x]; } again = true; } } }
    }
    this.dom = dom;
    for (const s of this.st.values()) if (s.d.loads) for (const [k, a, b] of s.d.loads(s.it.p, s)) { const x = v[id(s, a)], y = v[id(s, b)], on = ((x === 1 && y === 0) || (x === 0 && y === 1)) && (!dom || dom[id(s, a)] === dom[id(s, b)]); if (on !== !!s.el[k] && /^[YK]/.test(k)) this.sounds.push(['katt', s.it.id]); s.el[k] = on; }
  }
  // Több működő tápegység. Az összekötött +24 V-on a kicsit magasabb feszültségű a másikba táplál vissza: bekapcsoláskor véletlenszerűen
  // tönkremehet az egyik. A közös 0 V szabályos, de több úton összekötve földhurok, ami néha elrontja a buszkeretet.
  parallel(live) {
    const pairs = []; live.forEach((q, i) => { q.dom = i; }); for (let i = 0; i < live.length; i++) for (let k = 0; k < i; k++) if (live[i].L[live[k].l]) pairs.push([live[k], live[i]]);
    const key = pairs.map((q) => q.map((x) => x.s.it.id).join('+')).join('|'); this.joined = pairs.map((q) => q.map((x) => x.s.it.id));
    if (key !== this.pairs) { const was = (this.pairs === null ? key : this.pairs).split('|'); this.pairs = key; for (const q of pairs) if (!was.includes(q.map((x) => x.s.it.id).join('+')) && !q.some((x) => x.s.burnt) && this.rnd() < SMOKE) { const b = q[this.rnd() < 0.5 ? 0 : 1].s; b.burnt = true; this.burnt.add(b.it.id); this.sounds.push(['fust', b.it.id]); } if (this.dark()) return []; }
    for (let again = true; again;) { again = false; for (const a of live) for (const b of live) if (a.dom > b.dom && (a.L[b.l] || a.M[b.m])) { a.dom = b.dom; again = true; } }
    const doc = this.doc; if (!doc.boards) return live;
    for (const d of new Set(live.map((q) => q.dom))) {
      const g = live.filter((q) => q.dom === d), home = new Set(g.map((q) => boardOf(doc, q.s.it.x))); if (home.size < 2) continue;
      // szekrények mint csomópontok, a 0 V-ot átvivő kábelek mint élek: a kört záró kábel a földhurok
      const up = new Map(), find = (x) => { while (up.has(x)) x = up.get(x); return x; }, zero = (k) => { const n = this.node.get(k); return n !== undefined && g.some((q) => q.M[n]); }, ring = [];
      for (const c of doc.cables) { const A = sideOf(doc, c.a), B = sideOf(doc, c.b), w = plugOf(doc, c); if (!A || !B || A === B || !w || !zero(c.a.join('.') + '.' + PLUG_POWER[w][1])) continue; const x = find(A), y = find(B); if (x === y) ring.push(c.id); else up.set(x, y); }
      if (ring.length && new Set([...home].map(find)).size < home.size) this.loop = ring;
    }
    return live;
  }
  // áramjárta vezetékek: kábel → irány (1: a → b, -1: b → a), az L+-tól a működő fogyasztókig és onnan vissza az M-ig
  flow() {
    if (this.cur) return this.cur; const out = this.cur = new Map(), sup = [...this.st.values()].filter((s) => s.d.supply && !s.fault && !this.dark()).map((s) => [s, s.d.supply(s.it.p, s)]).filter((q) => q[1]); if (!sup.length) return out;
    const N = this.tx.size, adj = Array.from({ length: N }, () => []), id = (s, k) => this.tx.get(s.it.id + '.' + k), both = (a, b, c) => { adj[a].push([b, c, 1]); adj[b].push([a, c, -1]); }, use = [[], []];
    for (const [a, b, c] of this.links) both(a, b, c);
    for (const s of this.st.values()) {
      if (s.d.contacts) for (const [a, b] of s.d.contacts(s.it.p, s)) both(id(s, a), id(s, b), null);
      if (s.d.drivers) { if (!s.ovl) for (const [a, b] of s.d.drivers(s.it.p, s)) if (s.v(a) === 1) adj[id(s, a)].push([id(s, b), null, 1]); const [a, b] = s.it.type === 'plc' ? ['L+', 'M'] : ['BN', 'BU']; if (!s.d.field && !s.d.ios && s.v(a) === 1 && s.v(b) === 0) { use[0].push(id(s, a)); use[1].push(id(s, b)); } }
      if (s.d.loads) for (const [k, a, b] of s.d.loads(s.it.p, s)) if (s.el[k]) { const p = s.v(a) === 1; use[0].push(id(s, p ? a : b)); use[1].push(id(s, p ? b : a)); }
      if (s.it.type === 'plc' || s.d.ios) for (const k in s.i) if (s.i[k] && s.v(k) === 1) use[0].push(id(s, k));
    }
    // a tápegység kapcsától szélességi bejárás, majd a fogyasztóktól visszafelé a legrövidebb utakon
    [0, 1].forEach((m) => {
      const dist = new Int32Array(N).fill(-1), q = sup.map(([s, r]) => id(s, r[m])), back = Array.from({ length: N }, () => []); q.forEach((n) => { dist[n] = 0; });
      for (let i = 0; i < q.length; i++) for (const [n, c, dir] of adj[q[i]]) { if (dist[n] < 0) { dist[n] = dist[q[i]] + 1; q.push(n); } if (dist[n] === dist[q[i]] + 1) back[n].push([q[i], c, m ? -dir : dir]); }
      const seen = new Uint8Array(N), w = use[m].filter((n) => dist[n] >= 0); while (w.length) { const n = w.pop(); if (seen[n]) continue; seen[n] = 1; for (const [p, c, dir] of back[n]) { if (c) out.set(c, dir); w.push(p); } }
    });
    return out;
  }
  control(s) {
    const c = this.plc; s.power = s.v('L+') === 1 && s.v('M') === 0;
    if (c && c.begin) c.begin();
    for (const r of this.io) if (r.dir === 'I') { const v = s.power && s.v(r.k) === 1 && this.same(s.it.id + '.' + r.k, s.it.id + '.M'); s.i[r.k] = v; if (c) c.setIn(r.a, v ? 1 : 0); }
    if (c && c.power) c.power(s.power, this.ms);
    if (c) c.scanUntil(this.ms, this.ms + DT * 1000);
    s.state = c ? c.state : ''; for (const r of this.io) if (r.dir === 'Q') s.q[r.k] = !!(c && s.power && c.out(r.a));
  }
  // Ipari kommunikáció: a letöltött program Modbus-tételeire a falon lévő, jól bekötött eszközök felelnek RS485-ön (TáltosBus) vagy Etherneten
  // (TáltosNet). Az olvasott adat a PLC %I-területére kerül, az írt a %Q-ból jön (csak RUN-ban).
  // Állapotbájt, mint a valódi PLC-n: 0 rendben, 1 időtúllépés, 2 hibás keret (ketten felelnek), 0x80 | kivételkód
  field(plc) {
    const c = this.plc; if (!c) return; const m = c.modbus, devs = [...this.st.values()].filter((s) => s.d.regs || s.d.sim), due = (k, per) => { if (this.ms < (this.busAt.get(k) || 0)) return false; this.busAt.set(k, this.ms + Math.max(20, per || 1000)); return true; };
    // a falról levett eszköz nem felel (időtúllépés); ha soha nem volt rajta, a Studio a maga szimulált eszközét használja, vagy kézzel állítható az értéke
    if (devs.length) this.busUsed = true; if (devs.some((s) => s.d.sim)) this.netUsed = true; const rtu = m && (this.busUsed || c.sol), tcp = m && m.tcp && (this.netUsed || c.sol);
    if (this.busDef !== m || !(rtu || tcp)) { const g = m ? JSON.stringify(m) : ''; if (g !== this.busSig || !(rtu || tcp)) { this.bus = new Map(); this.busAt = new Map(); } this.busDef = m; this.busSig = g; }
    c.bus = this.bus;
    const status = (o, v) => { if (o < 64) this.bus.set(o, v); }, heard = (s, via) => { s.com = 0.15; s.rx = this.ms; s.via = via; };
    // egy kérés egy eszközhöz: null = kimaradt (STOP-ban nem ír), különben az állapotbájt
    const ask = (s, q) => {
      const read = q.fc === 3 || q.fc === 4; if (!read && c.state !== 'RUN') return null; let r = 1;
      if (s.d.regs) r = s.d.regs(q.fc, q.reg, q.qty, s); else { const h = [q.fc, q.reg >> 8, q.reg & 255], w = read ? [] : Array.from({ length: 2 * q.qty }, (_, i) => c.outByte(q.off + i)), a = T.simDevPdu(s.dev, h.concat(read ? [0, q.qty] : q.fc === 6 ? w : [0, q.qty, 2 * q.qty, ...w])); if (!a) return 1; r = a[0] & 0x80 ? a[1] : read ? Array.from({ length: q.qty }, (_, i) => a[2 + 2 * i] << 8 | a[3 + 2 * i]) : []; }
      if (!Array.isArray(r)) return 0x80 | r;
      r.forEach((v, k) => { const o = q.off + 2 * k; if (o < 63) this.bus.set(o, v >> 8).set(o + 1, v & 255); }); return 0;
    };
    // a távoli I/O-állomás a letöltött beállításaival él; kiesésekor a felügyeleti idő után a bemenetei 0-nak olvasódnak
    const list = (m && m.stations) || [], lost = (k, stn, items, r) => { if (!stn) return; if (!r) this.okAt.set(k, this.ms); else if (r !== null && this.ms - (this.okAt.get(k) || 0) >= stn.wd) for (const q of items) if (q.fc === 3 || q.fc === 4) for (let o = q.off; o < Math.min(64, q.off + 2 * q.qty); o++) this.bus.set(o, 0); }, run = c.state === 'RUN';
    if (rtu) m.items.forEach((q, i) => {
      if (!due('r' + i, q.per)) return; const on = plc.power ? devs.filter((s) => s.it.p.slave === q.slave && !this.busWhy(s, plc, m)) : [];
      for (const s of on) heard(s, 'RS485'); const stn = list.find((x) => !x.eth && x.unit === q.slave); if (stn && on.length === 1 && on[0].d.ios) T.stationPrep(on[0].dev, stn, run);
      const r = this.loop && on.length && this.rnd() < STUTTER ? 1 + (this.rnd() < 0.5) : on.length === 1 ? ask(on[0], q) : on.length ? 2 : 1; if (r !== null) status(q.st, r); lost('r' + q.slave, stn, [q], r);
    });
    if (tcp) m.tcp.forEach((l, i) => {
      if (!due('t' + i, l.per)) return; const stn = list.find((x) => x.eth && x.ip === l.ip), on = plc.power ? devs.filter((s) => s.d.sim && (s.d.ios && stn ? this.named(s.it.p, stn) : s.it.p.ip === l.ip) && !this.ethWhy(s, plc)) : []; let r = on.length === 1 ? 0 : 1;
      if (!r) { heard(on[0], 'Ethernet'); if (stn && on[0].d.ios) T.stationPrep(on[0].dev, stn, run); for (const q of l.items) { r = ask(on[0], q) || 0; if (r) break; } } status(l.st, r); lost('t' + i, stn, l.items, r);
    });
  }
  // ezt az állomást keresi-e a PLC: a neve számít; a 0.25 előtti gépek névtelen állomása (regi) az IP-címe szerint felel, amíg nevet nem kap
  named(p, stn) { return p.nev ? p.nev === stn.host : !!p.regi && p.ip === stn.ip; }
  // a PLC-ről elérhető távoli I/O-állomások, a Studio „Eszköznév kiosztása” ablakának
  stations() {
    const plc = [...this.st.values()].find((s) => s.it.type === 'plc'), m = this.plc && this.plc.modbus, out = []; if (!plc || !plc.power) return out;
    for (const s of this.st.values()) if (s.d.ios) { const eth = !this.ethWhy(s, plc), p = s.it.p, d = s.dev; if (eth || !this.busWhy(s, plc, m)) out.push({ id: s.it.id, label: s.it.name, eth, slave: p.slave, mac: T.macOf(s.it.id), name: p.nev, legacy: !!p.regi, type: d.id === 'taltos-sim-io' ? 'SIM-IO' : d.id, ip: d.ip || (p.regi && !p.nev ? p.ip : ''), power: d.power, en: d.en, short: d.short, diag: d.par ? d.par.diag : [false, false] }); }
    return out;
  }
  flash(id) { const s = this.st.get(id); if (s && s.d.ios) s.flash = 5; }
  // miért nem felel az eszköz a buszon ('' = felel): RS485, illetve Ethernet
  busWhy(s, plc, m) { return !s.el.P ? 'nem kap 24 V-ot' : this.rtuWhy(s.it, plc.it) || (m && m.baud && +s.it.p.baud !== m.baud ? `a sebessége ${s.it.p.baud} baud, a PLC buszáé ${m.baud} baud` : ''); }
  ethWhy(s, plc) { return !s.el.P ? 'nem kap 24 V-ot' : !/^sim/.test(plc.it.p.cpu) ? 'ennek a PLC-nek nincs Ethernet-portja a vezérlőkhöz. Válaszd a Táltos SIM típust, vagy kösd be RS485-ön' : this.netWhy(s.it, plc.it); }
  // a szoba levegője: a bekapcsolt készülékek hatása, és amit a távadó ebből (kis késéssel) mér
  climate() {
    const p = this.doc.room, R = this.room, sum = { heat: 0, mist: 0, vent: 0 }; let rated = 0;
    for (const s of this.st.values()) {
      const q = s.it.p; if (s.d.room === 'heat') rated += q.w; if (s.d.sim === 'heat') rated += q.max;
      if (s.d.room && s.el.K) sum[s.d.room] += { heat: q.w, mist: q.g, vent: q.q }[s.d.room];
      if (s.d.sim === 'io') { let di = 0; s.d.ios.I.forEach((k, n) => { const v = s.el.P && s.v(k) === 1 && this.same(s.it.id + '.' + k, s.it.id + '.' + s.d.zero); s.i[k] = v; if (v) di |= 1 << n; }); T.simDevStep(s.dev, DT, { power: s.el.P, en: s.el.E, di, short: s.ovl ? 1 << s.d.ios.Q.indexOf(s.ovl) : 0 }); continue; }
      if (s.d.sim) { s.dev.rated = q.max; const heat = s.d.sim === 'heat'; T.simDevStep(s.dev, DT, { power: s.el.P, en: s.el.E, local: q.vez === 'helyi', hot: heat && R.oil >= HOT, cool: !heat || R.oil < COOL }); sum[s.d.sim] += s.dev.out; }
    }
    Object.assign(this, sum); R.step(DT, p, sum.heat, sum.mist, sum.vent, rated); const k = Math.min(1, DT * p.speed / 20);
    for (const s of this.st.values()) if (s.d.regs) { if (s.mt === undefined) { s.mt = R.t; s.mh = R.rh; s.rx = -1e9; } s.mt += (R.t - s.mt) * k; s.mh += (R.rh - s.mh) * k; }
  }
  // eljut-e a TáltosBus (RS485) a PLC-től az elemig, más eszközökön átfűzve is: '' = igen, különben az ok. A tápfeszültséget nem nézi.
  rtuWhy(it, plc) {
    const n = (i, w) => this.node.get(i.id + '.RS.' + w), a = n(it, 'A'), b = n(it, 'B'), A = n(plc, 'A'), B = n(plc, 'B'); if (a === undefined || A === undefined) return 'Nincs RS485-csatlakozója';
    if (a === b) return 'Az RS485 A és B vezetéke össze van kötve'; if (a === B && b === A) return 'Az RS485 A és B vezetéke fel van cserélve'; return a === A && b === B ? '' : 'Nincs bekötve az RS485 a PLC-hez';
  }
  // vezet-e hálózati kábel a PLC-től az elemig, a feszültség alatt lévő switcheken át: '' = igen
  netWhy(it, plc) {
    const n = (i, k) => this.node.get(i.id + '.' + k), sw = [...this.st.values()].filter((s) => s.it.type === 'halozat'), reach = (off) => { const seen = new Set([n(it, 'NET')]); for (let again = true; again;) { again = false; for (const s of sw) if (s.el.P || off) { const k = s.d.ports(s.it.p).filter((x) => x.kind === 'net').map((x) => n(s.it, x.k)); if (k.some((x) => seen.has(x)) && k.some((x) => !seen.has(x))) { k.forEach((x) => seen.add(x)); again = true; } } } return seen.has(n(plc, 'NET')); };
    return reach(false) ? '' : reach(true) ? 'A switch nem kap 24 V-ot' : 'Nem vezet hálózati kábel a PLC-hez';
  }
  // miért nem éri el a HMI-panel a PLC-t ('' = eléri); conn: 'rtu' = RS485, más = hálózati kábel, üres = bármelyik
  hmiWhy(it, conn) {
    const plc = [...this.st.values()].find((s) => s.it.type === 'plc'), net = () => this.netWhy(it, plc.it); if (!plc) return 'Nincs PLC a falon';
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
      if (s.d.cyl) { const th = s.th || {}; cyls.push([s, id(th.A ? '~A' : 'A'), s.d.dbl ? id(th.B ? '~B' : 'B') : -1]); for (const k in th) if (k === 'A' || s.d.dbl) E.push([id('~' + k), id(k), 0.004 + 0.6 * ((s.d.throttles(s.it.p)[k] || 100) / 100) ** 2, 0, null, 0], [id(k), id('~' + k), 0.6, 1, null, 0]); }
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
  // új tápegység a tönkrement helyére
  renew(id) { this.burnt.delete(id); const s = this.st.get(id); if (s) s.burnt = false; }
  dark() { for (const id of this.burnt) if (this.st.has(id)) return true; return false; }
  // a gép indítása: minden táp egyszerre kapcsol be, az összekötött párok most füstölhetnek le
  powerUp() { this.pairs = ''; }
  reset() { this.st.clear(); this.p.clear(); this.ms = 0; if (this.plc && this.plc.power) this.plc.power(false, 0); this.room.reset(this.doc.room); this.busAt = new Map(); this.rebuild(); }
  // ---- hibakeresés: mi hiányzik vagy rossz a kapcsolásban ----
  problems() {
    const doc = this.doc, off = this.dark(), out = [], add = (id, text, err) => { if (!off || !/nem kap 24 V/i.test(text)) out.push({ id, text, err: !!err }); }, has = (id, k) => doc.cables.some((c) => (c.a[0] === id && c.a[1] === k) || (c.b[0] === id && c.b[1] === k)), nm = (id) => itemOf(doc, id).name;
    const taps = doc.items.filter((i) => i.type === 'tap'), sup = taps.find((i) => i.sw.be) || taps[0], srv = doc.items.filter((i) => i.type === 'tapegyseg');
    for (const t of taps) { const s = this.st.get(t.id); if (s && s.fault) add(t.id, `Zárlat: az L+ és az M közvetlenül össze van kötve, a ${t.name} tápegység lekapcsolt.`, true); if (this.burnt.has(t.id)) add(t.id, `${t.name}: a tápegység kiégett, ezért sehol nincs 24 V. Válaszd szét a két táp +24 V-ját, aztán cseréld ki a kiégettet a Tulajdonságoknál.`, true); }
    if (taps.filter((t) => t.sw.be && !this.burnt.has(t.id)).length > 1) { for (const [a, b] of this.joined || []) add(b, `${nm(a)} és ${nm(b)}: a +24 V-juk össze van kötve. A két táp egymásba táplál, bekapcsoláskor az egyik tönkremehet. A közös M maradhat, az L+ legyen külön.`, true); if (this.loop) add(null, 'Földhurok: a külön tápegységes szekrények M-je több kábelen is össze van kötve. Emiatt az RS485-ös busz néha hibázik. Hagyj meg egyetlen közös M-et.', true); }
    for (const s of this.st.values()) if (s.ovl) add(s.it.id, `${s.it.name}: a(z) ${s.ovl} kimenet zárlatos, az M-re van kötve.`, true);
    for (const l of this.leaks) if (!l.exh && l.q > 0.3) add(l.id, `${nm(l.id)}: a(z) ${l.port.label || 'szabad'} csatlakozó${l.loose ? 'ba dugott cső másik vége szabad' : ' nyitott'}, itt szökik a levegő.`, true);
    const airUse = itemsOf(doc).some((i) => PARTS[i.type].cat === 'Szelepek' || PARTS[i.type].cyl), elUse = itemsOf(doc).some((i) => PARTS[i.type].drivers || (PARTS[i.type].loads && PARTS[i.type].loads(i.p).length));
    if (airUse && !srv.length) add(null, 'Nincs levegő-előkészítő a falon.'); for (const s of srv) if (!s.sw.be) add(s.id, `${s.name}: az elzárócsap zárva van.`);
    if (elUse && !sup) add(null, 'Nincs tápegység a falon.'); for (const t of taps) if (!t.sw.be) add(t.id, `${t.name}: a tápegység ki van kapcsolva.`);
    for (const it of doc.items) {
      const d = PARTS[it.type], s = this.st.get(it.id), miss = [];
      if (it.type === 'plc') { if (!has(it.id, 'L+') || !has(it.id, 'M')) add(it.id, `${it.name}: az L+ vagy az M nincs bekötve.`, true); else if (sup && sup.sw.be && !this.short && !s.power) add(it.id, `${it.name}: nem kap 24 V-ot.`, true); continue; }
      // közös kapcsú elem: a használaton kívüli lámpa nem hiba
      if (d.common) { const n = d.loads(it.p).filter(([, a]) => has(it.id, a)).length, c = has(it.id, d.common); if (n && !c) add(it.id, `${it.name}: a közös M kapocs nincs bekötve, így egyik lámpa sem világít.`); else if (c && !n) add(it.id, `${it.name}: egyik lámpa kapcsa sincs bekötve.`); }
      else if (d.loads) for (const [k, a, b] of d.loads(it.p)) { const n = has(it.id, a) + has(it.id, b); if (k === 'E') continue; if (n === 1) add(it.id, `${it.name}: ${k === 'T' || k === 'P' ? 'a tápfeszültség (L+, M)' : 'a(z) ' + k} csak az egyik kapcsán van bekötve.`); else if (!n && !(k === 'X' || k === 'K') && !(d.coils === 2 && it.type === 'sz53tek')) miss.push(k === 'P' ? 'L+ és M (tápfeszültség)' : k === 'T' ? 'L+ és M (állandó tápfeszültség, a késleltetéshez kell)' : k + ' tekercs'); }
      if (it.type === 'hmi') { const net = has(it.id, 'NET'), rs = has(it.id, 'RS'), w = s.el.P && this.hmiConn && this.hmiWhy(it, this.hmiConn.get(it.id)); if (!net && !rs) miss.push('hálózati kábel (NET) vagy RS485-kábel a PLC-hez'); else if (w) add(it.id, `${it.name}: ${w[0].toLowerCase() + w.slice(1).replace('plc', 'PLC')}.`, true); }
      if (d.regs) {
        const plc = [...this.st.values()].find((x) => x.it.type === 'plc'), m = this.plc && this.plc.modbus, w = plc && s.el.P && this.busWhy(s, plc, m), two = doc.items.find((x) => x !== it && PARTS[x.type].regs && x.p.slave === it.p.slave);
        if (!has(it.id, 'RS')) miss.push('RS485 a PLC-hez'); else if (w) add(it.id, `${it.name}: ${w[0].toLowerCase() + w.slice(1)}.`, true);
        else if (two) add(it.id, `${it.name} és ${two.name}: ugyanaz a slave-címük (${it.p.slave}). Egy buszon minden eszköznek saját cím kell.`, true);
        else if (plc && this.plc && s.el.P && plc.power && !(m && m.items.some((q) => q.slave === it.p.slave))) add(it.id, `${it.name}: a PLC-be töltött program nem kérdezi a(z) ${it.p.slave}. címet. Vedd fel az eszközt a Studióban (Eszközök és hálózatok), és töltsd le újra.`);
      }
      if (d.sim) {
        const plc = [...this.st.values()].find((x) => x.it.type === 'plc'), m = this.plc && this.plc.modbus, rs = has(it.id, 'RS'), nt = has(it.id, 'NET'), p = it.p, low = (w) => w[0].toLowerCase() + w.slice(1);
        if (d.ios) { if (d.ios.Q.some((k) => has(it.id, k.split('.')[0])) && !s.el.E) add(it.id, `${it.name}: a kimeneteknek nincs terhelési tápja (2L+).`, true); } else if (!has(it.id, 'EN')) miss.push('EN (engedélyező jel, 24 V)'); if (s.dev.trip && !d.ios) add(it.id, `${it.name}: túlmelegedett, ezért letiltott. ${COOL} °C alatti olajnál magától újra indulhat.`, true);
        if (p.vez !== 'helyi') {
          const wr = rs && plc && s.el.P ? this.busWhy(s, plc, m) : '', wn = nt && plc && s.el.P ? this.ethWhy(s, plc) : '', okR = rs && !wr, okN = nt && !wn, two = (f) => doc.items.find((x) => x !== it && f(x) && (PARTS[x.type].regs || PARTS[x.type].sim)), a = okR && two((x) => x.p.slave === p.slave && has(x.id, 'RS')), ios = d.ios, b = okN && two((x) => has(x.id, 'NET') && (ios ? p.nev && x.p.nev === p.nev : x.p.ip === p.ip)), byName = okN && ios && !(p.regi && !p.nev);
          if (!rs && !nt) miss.push('RS485- vagy hálózati kábel a PLC-hez'); else if (!okR && !okN) add(it.id, `${it.name}: ${low(wn || wr)}.`, true);
          else if (a) add(it.id, `${it.name} és ${a.name}: ugyanaz a slave-címük (${p.slave}). Egy buszon minden eszköznek saját cím kell.`, true); else if (b) add(it.id, ios ? `${it.name} és ${b.name}: ugyanaz az eszköznevük (${p.nev}). A hálózaton minden állomásnak saját név kell.` : `${it.name} és ${b.name}: ugyanaz az IP-címük (${p.ip}). Minden eszköznek saját cím kell.`, true);
          else if (byName && !okR && !p.nev) add(it.id, `${it.name}: nincs eszközneve, ezért a PLC nem találja. A Studióban az állomás tulajdonságainál: Eszköznév kiosztása (online).`, true);
          else if (plc && this.plc && s.el.P && plc.power && !(m && ((okR && m.items.some((q) => q.slave === p.slave)) || (okN && (byName ? (m.stations || []).some((q) => q.eth && q.host === p.nev) : (m.tcp || []).some((q) => q.ip === p.ip)))))) add(it.id, `${it.name}: a PLC-be töltött program nem kérdezi ${[okN && (byName ? `a(z) „${p.nev}” nevű állomást` : `a(z) ${p.ip} IP-címet`), okR && `a(z) ${p.slave}. slave-címet`].filter(Boolean).join(', sem ')}. Vedd fel az eszközt a Studióban (Eszközök és hálózatok), és töltsd le újra.`);
        }
      }
      if (it.type === 'm12sziget' && !has(it.id, 'X0')) add(it.id, `${it.name}: nincs kábel a gyűjtő aljzatban (X0).`); else if (d.feed) { const [l, m] = d.feed(it.p), bad = s.v(l) !== 1 || s.v(m) !== 0, lo = d.central && !it.p.auto && it.type !== 'm12sziget' ? ['L+', 'M'].filter((k) => !has(it.id, k)) : []; if (lo.length && ((sup && sup.sw.be && !this.short) ? bad : lo.length < 2 || !has(it.id, 'X'))) miss.push(lo.join(' és ') + ' (központi 24 V)'); else if (bad && sup && sup.sw.be && !this.short) add(it.id, `${it.name}: nem kap 24 V-ot${s.v(m) === 0 ? ' (az L+ hiányzik)' : s.v(l) === 1 ? ' (az M hiányzik)' : ''}.`, true); }
      // M12-bontó: a 24 V-ot a kapcsain kapja, hacsak a kábele nem hozza
      if (it.type === 'm12m8' && !has(it.id, 'X') && (has(it.id, 'X1') || has(it.id, 'X2'))) add(it.id, `${it.name}: nincs kábel az M12-es aljzatában (X), innen kapná a 24 V-ot és a jeleket.`);
      if (d.poles && has(it.id, 'X') && sup && sup.sw.be && !this.short && (s.v('X.1') !== 1 || s.v('X.3') !== 0)) { const w = [['1', '+24 V'], ['3', '0 V']].filter(([k]) => d.ports(it.p).some((q) => q.k === k) && !has(it.id, k)); if (w.length) miss.push(w.map(([k, t]) => `${k} (${t})`).join(' és ')); else add(it.id, `${it.name}: nem kap 24 V-ot.`, true); }
      if (d.rail && d.ports(it.p).some((q) => has(it.id, q.k)) && sup && sup.sw.be && !this.short && !s.fault && !(s.v(d.rail[0]) === 1 && s.v(d.rail[1]) === 0)) add(it.id, `${it.name}: nem kap 24 V-ot.`, true);
      if (d.drivers && !d.ios) { const w = ['BN', 'BU', 'BK'].filter((k) => !has(it.id, k)); if (w.length) miss.push(w.join(', ')); }
      if (d.cat === 'Szelepek' && !has(it.id, '1') && !(/^sz32(gomb|kar|gorgo)$/.test(it.type) && has(it.id, '3'))) miss.push('1-es (táplevegő)');
      if (d.cyl) { if (!has(it.id, 'A')) miss.push('A'); if (d.dbl && !has(it.id, 'B')) miss.push('B'); }
      if (miss.length) add(it.id, `${it.name}: nincs bekötve: ${miss.join('; ')}.`);
    }
    for (const t of this.dead()) add(t.id, t.text, true);
    return out;
  }
  // olyan tekercs vagy lámpa, amely mindkét kapcsán be van kötve, de az érintkezők egyetlen állásában sem kaphat feszültséget
  dead() {
    const sup = [...this.st.values()].filter((s) => s.d.supply), out = []; if (!sup.length) return out;
    const N = this.nEl, adj = Array.from({ length: N }, () => []), id = (s, k) => this.node.get(s.it.id + '.' + k), used = new Set(this.doc.cables.flatMap((c) => [c.a.join('.'), c.b.join('.')]));
    for (const s of this.st.values()) {
      if (s.d.contacts) for (const on of [false, true]) for (const [a, b] of s.d.contacts(s.it.p, { on, sw: { be: on }, press: {} })) { const x = id(s, a), y = id(s, b); adj[x].push(y); adj[y].push(x); }
      const out1 = s.it.type === 'plc' ? s.d.ports(s.it.p).filter((p) => p.k[0] === 'Q').map((p) => ['L+', p.k]) : s.d.ios ? s.d.ios.Q.map((q) => ['2L+', q]) : s.d.field ? s.d.allDrivers(s.it.p) : s.d.drivers ? [['BN', 'BK']] : []; for (const [a, b] of out1) adj[id(s, a)].push(id(s, b));
    }
    const flood = (from) => { const seen = new Uint8Array(N), q = [from]; seen[from] = 1; while (q.length) for (const n of adj[q.pop()]) if (!seen[n]) { seen[n] = 1; q.push(n); } return seen; };
    const any = (k) => { const l = sup.map((s) => flood(id(s, k))); return l.length === 1 ? l[0] : l[0].map((_, i) => (l.some((q) => q[i]) ? 1 : 0)); }, L = any('L1'), M = any('M1');
    for (const s of this.st.values()) if (s.d.loads && !s.d.field) for (const [k, a, b] of s.d.loads(s.it.p, s)) {
      if (!used.has(s.it.id + '.' + a) || !used.has(s.it.id + '.' + b)) continue; const x = id(s, a), y = id(s, b); if (x !== y && ((L[x] && M[y]) || (L[y] && M[x]))) continue;
      const lab = (q) => s.d.ports(s.it.p).find((p) => p.k === q).label, why = x === y ? 'a két kapcsa össze van kötve' : !L[x] && !L[y] ? 'egyik kapcsához sem vezet út az L+-tól' : !M[x] && !M[y] ? 'egyik kapcsától sem vezet út az M-hez' : 'az L+ és az M ugyanarra a kapcsára jut';
      out.push({ id: s.it.id, text: `${s.it.name} (${lab(a)}–${lab(b)}) így sosem kaphat feszültséget: ${why}. Nézd meg, jó érintkezőre kötötted-e.` }); void k;
    }
    return out;
  }
}
