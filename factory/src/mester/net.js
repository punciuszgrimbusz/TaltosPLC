// Mester mód – a kábelcsatornák mint tömör testek. A kábel a csatorna belsejében fut; ki és be a nyitott végén, a szomszéd csatornába a közös nyíláson,
// vagy a pereme fölött jut, a fenekén, a hátlapján és az oldalán soha nem megy át.
// Minden csatornának saját rendszere van (merge.js: frame), voxelben: u a hossza mentén, v keresztben (a belseje |v| < 3), n a fenekétől (hátlapjától) kifelé.
import { toLocal } from '../grab.js';
import { ELEMENTS } from '../elements.js';
import { dressed, split } from './merge.js';
import { code, isTray } from './tray.js';

const V = 1 / 16, INNER = 3, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const axis = (s) => s & 1, sign = (s) => (s < 2 ? 1 : -1);
// az s. oldal pontja: d-vel a végén túl, t a sáv keresztben
const side = (T, s, d, t, n) => (axis(s) ? T.to(t, sign(s) * (T.L + d), n) : T.to(sign(s) * (T.L + d), t, n));
const sideDir = (T, s) => (axis(s) ? T.V : T.U).map((q) => q * sign(s));
function inside(T, p, slack) { const [u, v, n] = T.from(p); return Math.abs(u) <= T.L + slack && Math.abs(v) <= (T.long ? 4 : T.L) + (slack > 1 ? slack - 1 : 0) && n >= -1.6 && n <= T.wall + (T.vert ? 2.6 : 0.6); }

// Két csatorna találkozása: az egyik nyitott vége előtt (0,5–6 voxelen belül) a másik belseje van. Az egymásba csúsztatottakat előbb a merge.js bontja fel.
export function buildNet(elems) {
  const trays = split(elems.filter(isTray)), joins = [], free = new Map(); trays.forEach((T, i) => { T.i = i; T.g = i; T.joins = []; });
  for (const A of trays) for (const s of A.open) {
    const d = sideDir(A, s); let hit = null;
    for (let k = 1; k <= 12 && !hit; k++) for (const B of trays) {
      if (B === A || hit || !inside(B, side(A, s, k / 2, 0, 0.4), A.vert ? 5.2 : B.vert ? 2.6 : 0.5)) continue; const g = k / 2, along = dot(d, B.N), end = B.long && Math.abs(dot(d, B.U)) === 1;
      if (g <= 2.6 || along === -1 && B.up || end) hit = B;
    }
    if (!hit) { free.set(A.i + ':' + s, true); continue; } const B = hit; if (joins.some((j) => j.a === B && j.b === A && B.open.includes(j.s) && inside(A, side(B, j.s, 0, 0, 0.4), 6))) continue;
    const j = { a: A, b: B, s, d }; j.p = side(A, s, 0, 0, 0.4); joins.push(j); A.joins.push(j); B.joins.push(j);
  }
  // a másik fél vége is foglalt, ha ott ugyanaz a találkozás van, vagy ha a csatlakozó csatorna éppen azt a véget zárja le
  for (const j of joins) { const B = j.b, u = B.from(j.p)[0]; for (const s of B.open) if (dist(side(B, s, 0, 0, 0.4), j.p) < 0.4 || B.long && Math.abs(dot(j.d, B.N)) === 1 && sign(s) * u > B.L - 0.5) free.delete(B.i + ':' + s); }
  // sarok: ahová a másik csatorna éppen a végénél fut be oldalról, az a vég zárt
  for (const j of joins) { const B = j.b, u = B.from(j.p)[0]; j.cap = []; if (B.long && Math.abs(dot(j.d, B.V)) === 1 && dot(j.a.N, B.N) === 1) for (const s of B.open) if (sign(s) * u > B.L - 5.5 && !joins.some((o) => o !== j && (o.a === B && o.s === s || o.b === B && dist(o.p, side(B, s, 0, 0, 0.4)) < 0.6))) { free.delete(B.i + ':' + s); j.cap.push(s); } }
  for (let k = 0; k < trays.length; k++) for (const j of joins) j.a.g = j.b.g = Math.min(j.a.g, j.b.g);
  return { trays, joins, free };
}
// Egymásba csúszhat-e két átfedő csatorna: ha felbontva mindkettőből marad, és minden darabjuk egy hálózatba kerül
export function joinable(a, b) {
  const { trays } = buildNet([a, b]), len = (e) => (e.p.alak === 'egyenes' ? e.p.len : 0.5); if (trays.every((T) => !T.e.part) || trays.some((T) => T.g !== trays[0].g)) return false;
  const both = trays.find((T) => T.src.length > 1); return both ? both.e.p.len > Math.max(len(a), len(b)) + 0.01 : [a, b].every((e) => trays.some((T) => T.src.includes(e)));
}
// a csatorna, amelybe egy töréspont esik (tray.js alakjában), vagy null
export function trayAt(net, w) {
  for (const T of net.trays) {
    if (w[3]) { if (!T.up || (w[3] - code(T.e)) % 10) continue; const [u, v, n] = T.from([w[0], w[2], w[1]]); if (Math.abs(n) < 0.8 && Math.abs(u) <= T.L + 1.2 && Math.abs(v) <= 4) return T; } else if (!T.up && Math.abs((w[2] || 0) - T.e.p.h) < 0.03) { const [u, v] = T.from([w[0], 0, w[1]]); if (Math.abs(u) <= T.L + 0.1 && Math.abs(v) <= (T.long ? 3.95 : T.L)) return T; }
  }
  return null;
}
// melyik csatorna belsejében van ez a pont (világ)
export const trayOf = (net, p) => net.trays.find((T) => { const [u, v, n] = T.from(p); return Math.abs(u) <= T.L && Math.abs(v) <= (T.long ? INNER : T.L) && n > -0.2 && n < T.wall + 0.1; }) || null;

// Dijkstra a találkozásokon át: from = { T, w }; → a csatornánkénti legrövidebb út (a kapuk sora)
function reach(net, T, w) {
  const best = new Map([[T, { c: 0, at: w, via: [] }]]), todo = [T], done = new Set();
  while (todo.length) { todo.sort((a, b) => best.get(a).c - best.get(b).c); const t = todo.shift(); if (done.has(t)) continue; done.add(t); const q = best.get(t); for (const j of t.joins) { const o = j.a === t ? j.b : j.a, c = q.c + dist(q.at, j.p) + 0.05, was = best.get(o); if (!was || c < was.c - 1e-9) { best.set(o, { c, at: j.p, via: [...q.via, j] }); todo.push(o); } } }
  return best;
}
// ---- a kábelek útja ----
// Egy menet (run) = amíg a kábel egy csatornarendszerben fut: { T0, via: a találkozások sora, a, b: a két ajtó }. Az ajtó: ahol be- vagy kilép
// { T, k: 'end' | 'oldal' | 'elol' | 'fel', s | g, u }. A töréspontok csak azt mondják meg, merre menjen és hol lépjen ki; a csatornán belüli helyet a slots() osztja ki.
const EDGE = 2.9;      // ennél kijjebb tett töréspont: itt lép ki, ezen az oldalon
const uvOf = (T, w) => { const [u, v] = T.from(w); return [clamp(u, -T.L, T.L), v]; };
const doorOut = (d) => { const { T } = d; if (d.k === 'end') return side(T, d.s, 1.2, 0, 1); if (d.k === 'oldal') return T.to(d.u, d.g * 4.5, T.wall + 0.4); return T.to(d.u, 0, T.wall + 1); };
function door(net, T0, w, t, avoid, pin) {
  const [u0, v0] = uvOf(T0, w);
  if (pin) { for (const s of T0.open) if (net.free.has(T0.i + ':' + s) && (axis(s) ? v0 : u0) * sign(s) > T0.L - 1.05) return { T: T0, k: 'end', s, via: [], key: `${T0.i}:${s}` }; if (T0.long && !T0.lid && Math.abs(v0) > EDGE) { const g = Math.sign(v0); return { T: T0, k: 'oldal', g, u: clamp(u0, -T0.L + 0.6, T0.L - 0.6), via: [], key: `${T0.i}:p${g}` }; } }
  let best = null; const offer = (T, q, d, at, extra) => { d.key = `${T.i}:${d.k === 'end' ? d.s : d.k === 'elol' ? 'n' : 'p' + d.g}`; const c = 0.4 * (q.c + dist(q.at, at)) + dist(doorOut(d), t) + extra + (d.key === avoid ? 1.5 : 0); if (!best || c < best.c - 1e-9) best = Object.assign(d, { c, via: q.via }); };
  for (const [T, q] of reach(net, T0, w)) {
    for (const s of T.open) if (net.free.has(T.i + ':' + s)) { const e = side(T, s, 0, 0, 0.4), back = dot(sideDir(T, s), [0, 1, 2].map((k) => t[k] - e[k])) < -0.3; offer(T, q, { T, k: 'end', s }, e, back ? 1.2 : 0); }
    if (!T.long || T.lid) continue; const u = clamp(T.from(t)[0], -T.L + 1, T.L - 1);
    if (T.up) offer(T, q, { T, k: 'elol', u }, T.to(u, 0, 0.4), T.from(t)[2] < 0 ? 2.5 : 0.8); else for (const g of [1, -1]) offer(T, q, { T, k: 'oldal', g, u }, T.to(u, 0, 0.4), 0.8);
  }
  return best || { T: T0, k: 'fel', u: u0, v: clamp(v0, -INNER + 0.3, INNER - 0.3), via: [], key: '' };
}
// stops: a menet töréspontjai [{ t: csatorna, w: világ }], from / to: a menet előtti és utáni pont (világ), avoid: az előző menet ajtaja
export function trace(net, stops, from, to, avoid) {
  const A = stops[0], B = stops[stops.length - 1], a = door(net, A.t, A.w, from, avoid || '', true), b = door(net, B.t, B.w, to, a.key, true); let via = [...a.via].reverse();
  for (let i = 1; i < stops.length; i++) if (stops[i].t !== stops[i - 1].t) { const q = reach(net, stops[i - 1].t, stops[i - 1].w).get(stops[i].t); if (q) via.push(...q.via); } via.push(...b.via);
  // ugyanazon a találkozáson oda-vissza nem megy
  const out = []; for (const j of via) if (out[out.length - 1] === j) out.pop(); else out.push(j); let T = a.T; const path = [T]; for (const j of out) path.push(T = j.a === T ? j.b : j.a); return { T0: a.T, via: out, path, a, b, g: a.T.g };
}
export const joined = (A, B) => A.g === B.g;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], add3 = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub3 = (a, b) => add3(a, b, -1);
const uAt = (T, p) => clamp(T.from(p)[0], -T.L, T.L);
// a menet középvonala: [csatorna, pont] sora az egyik ajtótól a másikig
function spine(r) {
  const pts = [], mid = (T, p) => (T.long ? T.to(uAt(T, p), 0, 0.4) : T.to(0, 0, 0.4)), sq = (d, j) => (j && d.k === 'oldal' && d.T.long && Math.abs(dot(j.d, d.T.U)) < 0.5 && Math.abs(uAt(d.T, j.p) - d.u) < 8 ? Object.assign({}, d, { u: uAt(d.T, j.p) }) : d), e = (d) => (d.k === 'end' ? [side(d.T, d.s, 0, 0, 0.4), side(d.T, d.s, 9, 0, 0.4)] : d.k === 'oldal' ? [d.T.to(d.u, 0, 0.4), d.T.to(d.u, d.g * 9, 0.4)] : [d.T.to(d.u, 0, 0.4), d.T.to(d.u, 0, 9)]);
  let T = r.T0; pts.push(...e(sq(r.a, r.via[0])).reverse().map((p) => [T, p])); if (!T.long) pts.push([T, T.to(0, 0, 0.4)]); for (const j of r.via) { pts.push([T, mid(T, j.p)]); T = j.a === T ? j.b : j.a; pts.push([T, mid(T, j.p)]); } if (!T.long && r.via.length) pts.push([T, T.to(0, 0, 0.4)]); pts.push(...e(sq(r.b, r.via[r.via.length - 1])).map((p) => [T, p]));
  return pts.filter((q, i) => !i || dist(q[1], pts[i - 1][1]) > 0.02);
}
// merre válik szét két útvonal, ha egy közös ponttól ugyanarra indulnak: { s: +1, ha az első megy balra, at: hol } vagy null
function part(A, B, N) {
  let p = A[0][1], i = 1, k = 1, dir = null;
  for (;;) {
    const a = A[i], b = B[k]; if (!a || !b) return null; const da = sub3(a[1], p), db = sub3(b[1], p), la = Math.hypot(...da), lb = Math.hypot(...db); if (la < 0.02) { i++; continue; } if (lb < 0.02) { k++; continue; }
    const ua = da.map((v) => v / la), ub = db.map((v) => v / lb), left = (d, u) => dot(d, cross(N, u));
    if (dot(ua, ub) > 0.98) { dir = ua; if (Math.abs(la - lb) < 0.03) { p = a[1]; N = a[0].N; i++; k++; continue; } const [near, l, m, g] = la < lb ? [A, a, i, 1] : [B, b, k, -1], nx = near.slice(m + 1).find((q) => dist(q[1], l[1]) > 0.02); if (!nx) return null; const s = left(sub3(nx[1], l[1]), ua); if (Math.abs(s) > 0.01) return { s: Math.sign(s) * g, at: l[1] }; if (la < lb) i++; else k++; if (la < lb ? dot(sub3(nx[1], l[1]), ua) < 0 : dot(sub3(nx[1], l[1]), ua) < 0) return null; continue; }
    if (!dir) return null; const s = left(ua, dir) - left(ub, dir); return Math.abs(s) > 0.01 ? { s: Math.sign(s), at: p } : null;
  }
}
// Az a hely, ahol a kábelek sorrendje számít: egy hosszú csatorna, két idom találkozása vagy egy idom nyitott vége. { key, T, D: a menetirány, C: a sáv tengelye, p }
const laneT = (T) => ({ key: 'T' + T.i, T, D: T.U, C: T.V, p: T.to(0, 0, 0.4) }), laneS = (T, s, key) => ({ key, T, D: sideDir(T, s), C: axis(s) ? T.U : T.V, p: side(T, s, 0, 0, 0.4) });
const doorKey = (D) => 'E' + D.T.i + ':' + D.s;
function spaces(q) {
  const out = []; q.path.forEach((T, i) => { if (T.long) { const u = [i ? uAt(T, q.via[i - 1].p) : D0(q.a), i < q.via.length ? uAt(T, q.via[i].p) : D0(q.b)].sort((a, b) => a - b); out.push(Object.assign(laneT(T), { lo: u[0], hi: u[1] })); } });
  q.via.forEach((j, i) => { if (!j.a.long && !(j.b.long && Math.abs(dot(j.d, j.b.U)) === 1)) out.push(Object.assign(laneS(j.a, j.s, 'J' + j.a.i + ':' + j.s), { lo: 0, hi: 0 })); }); for (const D of [q.a, q.b]) if (D.k === 'end' && !D.T.long) out.push(Object.assign(laneS(D.T, D.s, doorKey(D)), { lo: 0, hi: 0 })); return out;
}
const D0 = (D) => (D.k === 'end' ? sign(D.s) * D.T.L : D.u);
// a középvonal része a hely egy pontjától a D irányba (g = 1) vagy ellene (g = -1)
function half(sp, S, p, g) {
  for (let i = 0; i + 1 < sp.length; i++) { const a = sp[i][1], b = sp[i + 1][1], d = sub3(b, a), l = Math.hypot(...d), t = dot(sub3(p, a), d) / l; if (Math.abs(dot(d, S.D)) / l < 0.98 || t < -0.05 || t > l + 0.05 || dist(add3(a, d, clamp(t / l, 0, 1)), p) > 0.3) continue; const fwd = dot(d, S.D) * g > 0; return [[S.T, p], ...(fwd ? sp.slice(i + 1) : sp.slice(0, i + 1).reverse())]; } return null;
}
// a kettő sorrendje a helyen a C tengely mentén: negatív, ha x van előrébb. Ha a két végükön más-más sorrend kellene, a közös út mindkét végén ugyanaz a vég dönt, így csak egyszer keresztezik egymást
function rank(x, y, S, X, Y) {
  const lo = Math.max(X.lo, Y.lo), hi = Math.min(X.hi, Y.hi), p = add3(S.p, S.D, (S.T.long && S.key[0] === 'T' ? (lo + hi) / 2 : 0) / 16), one = (g) => { const a = half(x, S, p, g), b = half(y, S, p, g), r = a && b && part(a, b, S.T.N); return r && { at: r.at, s: r.s * Math.sign(dot(cross(S.T.N, S.D.map((v) => v * g)), S.C)) }; };
  const f = one(1), b = one(-1); if (!f && !b) return 0; if (!f || !b) return (f || b).s; const c = f.at.findIndex((v, i) => Math.abs(v - b.at[i]) > 0.01); return (c < 0 || f.at[c] < b.at[c] ? f : b).s;
}
// A menetek helye a csatornákban: egymás mellett, a sorrendet a kanyarok és a kilépések adják, így a kábelek nem keresztezik egymást fölöslegesen; ha nem férnek, több rétegben.
// runs: [{ r: sugár (voxel), ... }] → mindegyik kap: at (hely → sáv), n (magasság), pts (a kész vonal)
const GAP = 0.05, WIDE = INNER * 2 - 0.3;
export function slots(runs) {
  const by = new Map(); for (const q of runs) { if (!by.has(q.g)) by.set(q.g, []); by.get(q.g).push(q); }
  for (const l of by.values()) {
    const sig = l.map((q) => q.no = q.no || ++serial).join(); if (l[0].sig === sig && l.every((q) => q.pts)) continue;
    // az egymás mellett, ugyanott kilépők helyet adnak egymásnak
    const out = new Map(); for (const q of l) for (const D of [q.a, q.b]) if (D.k === 'oldal' || D.k === 'elol') { const k = D.T.i + D.k + (D.g || ''); if (!out.has(k)) out.set(k, []); if (D.u0 === undefined) D.u0 = D.u; out.get(k).push([D, q.r]); }
    for (const m of out.values()) { m.sort((x, y) => x[0].u0 - y[0].u0); const L = m[0][0].T.L - 0.4; let at = -Infinity; for (const [D, r] of m) { D.u = Math.max(D.u0, at + r + GAP); at = D.u + r; } at = Infinity; for (const [D, r] of m.slice().reverse()) { D.u = Math.min(D.u, Math.min(at, L) - r - GAP); at = D.u - r; } }
    const places = new Map(), sp = new Map(l.map((q) => [q, spine(q)])); for (const q of l) { q.at = new Map(); q.lay = -1; for (const S of spaces(q)) { if (!places.has(S.key)) places.set(S.key, []); places.get(S.key).push([q, S]); } }
    const order = [...places.values()].sort((a, b) => b.length - a.length).map((m) => { const o = [], meet = ([, a], [, b]) => a.lo < b.hi + 0.7 && b.lo < a.hi + 0.7; for (const x of m) { let i = o.length, to = i; while (i > 0) { const y = o[i - 1], c = meet(x, y) ? rank(sp.get(x[0]), sp.get(y[0]), x[1], x[1], y[1]) : 0; if (c > 0) break; i--; if (c < 0) to = i; } o.splice(to, 0, x); } return { o, meet }; });
    const big = Math.max(...l.map((q) => q.r)), pitch = big * 2 + GAP;
    const plan = (more, flip) => { for (let k = 1 + more; k < 9; k++) {
      let wide = 0; for (const q of l) q.lay = -1;
      for (const { o, meet } of order) {
        const load = new Float64Array(k); for (const [q] of o) if (q.lay >= 0) load[q.lay] += q.r; for (const [q] of o) if (q.lay < 0) { q.lay = load.indexOf(Math.min(...load)); load[q.lay] += q.r; }
        const x = []; let w = 0; o.forEach((q, i) => { let v = q[0].r; for (let j = 0; j < i; j++) if (o[j][0].lay === q[0].lay && meet(q, o[j])) v = Math.max(v, x[j] + o[j][0].r + q[0].r + GAP); x.push(v); w = Math.max(w, v + q[0].r); });
        const f = Math.min(1, WIDE / w); wide = Math.max(wide, w); o.forEach(([q, S], i) => q.at.set(S.key, (x[i] - w / 2) * f));
      }
      if (wide <= WIDE) break;
    }
    if (flip) { const t = Math.max(...l.map((x) => x.lay)); for (const q of l) q.lay = t - q.lay; }
    for (const q of l) { q.n = q.lay * pitch + q.r + 0.02; q.top = (Math.max(...l.map((x) => x.lay)) + 1) * pitch; q.pts = lay(q); q.ver = ++serial; } return hop(l, flip); };
    // ha így két kábel mégis összeér, más rétegekkel is megpróbálja, és a legjobb marad
    let best = null; for (const [m, f] of [[0, false], [1, false], [0, true], [1, true], [2, false], [2, true]]) { const bad = plan(m, f); if (!best || bad < best.bad) best = { bad, m, f }; if (!bad) break; if (l.length > 60) break; } if (best.bad) plan(best.m, best.f); for (const q of l) q.sig = sig;
  }
  return runs;
}
let serial = 0;
// ahol két kábel mégis keresztezi egymást, ott a második átlép az első fölött
function hop(l, back) {
  if (back) l = l.slice().reverse();
  const seg = (a, b, c, d) => { const u = sub3(b, a), v = sub3(d, c), w = sub3(a, c), A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w), k = A * C - B * B; let s = k > 1e-9 * A * C ? clamp((B * E - C * D) / k, 0, 1) : 0, t = C > 1e-12 ? clamp((B * s + E) / C, 0, 1) : 0; s = A > 1e-12 ? clamp((B * t - D) / A, 0, 1) : 0; return [s, t, Math.hypot(...sub3(add3(a, u, s), add3(c, v, t)))]; };
  for (let i = 1; i < l.length; i++) for (let pass = 0; pass < 3; pass++) {
    const q = l[i], hits = []; q.pts.forEach((b, m) => { const a = q.pts[m - 1]; const N = a && (b.in || a.in); if (!N) return; const len = Math.hypot(...sub3(b, a)); if (len < 0.01 || Math.abs(dot(sub3(b, a), N)) > len * 0.6) return;
      for (let j = 0; j < i; j++) { const o = l[j], R = (o.r + q.r) / 16; for (let k = 1; k < o.pts.length; k++) { const c = o.pts[k - 1], d = o.pts[k]; if (Math.min(a[0], b[0]) - R > Math.max(c[0], d[0]) || Math.max(a[0], b[0]) + R < Math.min(c[0], d[0]) || Math.min(a[2], b[2]) - R > Math.max(c[2], d[2]) || Math.max(a[2], b[2]) + R < Math.min(c[2], d[2]) || Math.min(a[1], b[1]) - R > Math.max(c[1], d[1]) || Math.max(a[1], b[1]) + R < Math.min(c[1], d[1])) continue; const [s, , g] = seg(a, b, c, d); if (g >= R * 0.95) continue; const cd = sub3(d, c), rise = Math.abs(dot(cd, N)) > Math.hypot(...cd) * 0.7;
        // felfelé kilépő kábelt oldalról kerül meg, nem a teteje fölött
        if (rise) { const W = cross(N, sub3(b, a).map((v) => v / len)), x = dot(sub3(add3(c, cd, 0.5), a), W); hits.push({ m, at: s * len, len, N, up: 0, by: x > 0 ? x - R * 1.1 : x + R * 1.1 }); } else hits.push({ m, at: s * len, len, N, by: 0, up: Math.min(R * 1.1 + Math.max(0, dot(sub3(c, a), N)), 5 * R) }); } } });
    if (!hits.length) break; const pts = []; q.pts.forEach((b, m) => { const a = q.pts[m - 1], h = hits.filter((x) => x.m === m).sort((x, y) => x.at - y.at); if (h.length) { const len = h[0].len, at = (t, up, by = 0) => { let p = add3(add3(a, sub3(b, a), t / len), h[0].N, up); if (by) p = add3(p, cross(h[0].N, sub3(b, a).map((v) => v / len)), by); p.in = h[0].N; pts.push(p); }, F = 0.03, E = 0.07; let end = 0; for (let i = 0; i < h.length;) { let e = i, up = h[i].up, by = h[i].by; while (e + 1 < h.length && h[e + 1].at - h[e].at < 2 * E) { up = Math.max(up, h[++e].up); if (Math.abs(h[e].by) > Math.abs(by)) by = h[e].by; } const x0 = Math.max(end, h[i].at - E), x3 = Math.min(len, h[e].at + E); if (x0 > 0.001) at(x0, 0); at(Math.max(x0, h[i].at - F), up, by); at(Math.min(x3, h[e].at + F), up, by); if (x3 < len - 0.001) at(x3, 0); end = x3; i = e + 1; } } pts.push(b); }); q.pts = pts;
  }
  // hány összeérő pár maradt a csatornákon belül
  let bad = 0; const box = l.map((q) => [0, 1, 2].map((c) => [Math.min(...q.pts.map((p) => p[c])), Math.max(...q.pts.map((p) => p[c]))]));
  for (let i = 1; i < l.length; i++) for (let j = 0; j < i; j++) { const A = l[i], B = l[j], R = (A.r + B.r) / 16 * 0.9; if (box[i].some((x, c) => x[0] - R > box[j][c][1] || x[1] + R < box[j][c][0])) continue; let hit = false; for (let m = 1; m < A.pts.length && !hit; m++) for (let k = 1; k < B.pts.length && !hit; k++) { const a = A.pts[m - 1], b = A.pts[m], c = B.pts[k - 1], d = B.pts[k]; if (!(a.in || b.in) || !(c.in || d.in) || [0, 1, 2].some((x) => Math.min(a[x], b[x]) - R > Math.max(c[x], d[x]) || Math.max(a[x], b[x]) + R < Math.min(c[x], d[x]))) continue; hit = seg(a, b, c, d)[2] < R; } if (hit) bad++; }
  return bad;
}
// a menet tényleges pontjai (világ) az első ajtótól a másodikig, a kinti pontokkal együtt; a csatornában lévők in mezője a fenekétől kifelé mutató irány
function lay(q) {
  const { r, n, at: lanes } = q, lim = INNER - r - 0.1, lane = (v) => clamp(v, -lim, lim), out = []; let T = q.T0;
  const IN = (B, p) => { p.in = B.N; return p; }, uv = (p) => IN(T, T.to(p[0], p[1], n)), S = 2.4;
  // idomon belül: derékszögű kanyar, vagy ha szemközt megy tovább, ferdén tér át
  const move = (p, t) => { const du = t[0] - p[0], dv = t[1] - p[1]; if (Math.abs(du) < 0.05 || Math.abs(dv) < 0.05) return; if (T.long) return; const flat = (x) => Math.abs(Math.abs(x[0]) - T.L) < Math.abs(Math.abs(x[1]) - T.L); if (flat(p) !== flat(t)) { out.push(uv(flat(p) ? [t[0], p[1]] : [p[0], t[1]])); return; } const k = flat(p) ? 0 : 1, m = (p[k] + t[k]) / 2, g = Math.sign(t[k] - p[k]) * Math.min(1.2, Math.abs(t[k] - p[k]) / 3); out.push(uv(k ? [p[0], m - g] : [m - g, p[1]]), uv(k ? [t[0], m + g] : [m + g, t[1]])); };
  // a kapu: az a csatorna vége felől a b felé; t az a sávja, vb a b sávja, ha az hosszú
  function gate(j, t, vb) {
    const { a, b, s, d: dj } = j, C = axis(s) ? a.U : a.V, flat = Math.abs(dot(C, b.N)) === 1;
    if (flat) { const w0 = b.from(side(a, s, 0, -lim, n))[2], w1 = b.from(side(a, s, 0, lim, n))[2], w = b.from(side(a, s, 0, t, n)), z = b.up ? n + (b.wall - r - n) * clamp((w[2] - Math.min(w0, w1)) / Math.abs(w1 - w0 || 1), 0, 1) : w[2], e = a.from(b.to(w[0], w[1], z)); t = lane(axis(s) ? e[0] : e[1]); }
    const E = side(a, s, 0, t, n), e = b.from(E), ua = axis(s) ? [t, sign(s) * a.L] : [sign(s) * a.L, t], pts = [], put = (u, v, h) => pts.push(IN(b, b.to(u, v, h))), L = b.L - 0.3, u = clamp(e[0], -L, L), v = b.long ? vb : clamp(e[1], -L, L);
    if (Math.abs(dot(dj, b.N)) === 1) {      // a feneke vagy az eleje felől
      const ov = Math.abs(e[1]) > 4.2 && b.long || !b.long && Math.max(Math.abs(e[0]), Math.abs(e[1])) > b.L && !b.open.some((k) => (axis(k) ? e[1] : e[0]) * sign(k) > b.L);
      const h = ov ? b.wall + r + 0.2 : n; put(e[0], e[1], h); if (Math.abs(e[0] - u) > 0.05 && Math.abs(e[1] - v) > 0.05) { if (b.long && !ov && Math.abs(e[0]) > b.L) put(u, e[1], h); else put(e[0], v, h); } if (ov) put(u, v, h); put(u, v, n); return { ua, ub: [u, v], pts };
    }
    if (Math.abs(dot(dj, b.U)) === 1 || !b.long) { const w = b.long ? lane(e[1]) : v; if (Math.abs(e[2] - n) > 0.2 && b.long) put(u, e[1], e[2]); put(u, w, n); return { ua, ub: [u, w], pts }; }
    if (Math.abs(e[2] - n) > 0.2) put(u, v, e[2]); put(u, v, n); return { ua, ub: [u, v], pts };
  }
  const own = (B) => lane(lanes.get('T' + B.i) || 0), ref = (i, end) => { const B = q.path[i], j = end ? q.via[i] : q.via[i - 1]; return j ? uAt(B, j.p) : D0(end ? q.b : q.a); };
  const doorAt = (D) => { if (D.k === 'fel') return [D.u, D.v]; if (D.k !== 'end') return [D.u, own(D.T)]; const x = D.T.long ? own(D.T) : lane(lanes.get(doorKey(D)) || 0); return axis(D.s) ? [x, sign(D.s) * D.T.L] : [sign(D.s) * D.T.L, x]; };
  // az ajtó kinti pontjai, belülről kifelé; back: merre van a csatornában a kábel többi része
  const tail = (D, [u, v], back) => {
    const T = D.T, P = (e, k, h) => side(T, D.s, e, k, h); if (D.k === 'fel') return [T.to(u, v, T.wall + 1.8 + r)]; if (D.k === 'elol') return [T.to(u, v, T.wall + 0.7 + r)];
    if (D.k === 'oldal') { const h = T.wall + r + 0.25; return [T.to(u, v, h), T.to(u, D.g * (4.3 + r), h)]; }
    const x = axis(D.s) ? u : v, dn = sideDir(T, D.s)[1], f = D.to ? T.from(D.to) : [0, 0, 9], behind = f[2] < -1, wall = T.e.p.tarto === 'fal';
    if (dn > 0) { const h = 0.6 + r; return [P(h, x, n), P(h, x, behind && !wall ? -1.6 - r : T.wall + (T.lid && !behind ? 1.8 : 0.8) + r)]; }
    if (dn < 0 && T.y0 < 0.13) { const h = r + 0.1 - T.y0 * 16 < 0 ? T.y0 * 16 - r - 0.1 : -(r + 0.1), Q = T.wall + 1 + r, l = [P(h, x, n), P(h, x, Q)]; if (f[2] < Q && (behind || Math.abs(f[1]) > 4)) { const k = (f[1] < 0 ? -1 : 1) * (4.6 + r); l.push(P(h, k, Q)); if (behind) l.push(P(h, k, -5.5)); } return l; }
    return [P(1.2 + r, x, n)];
  };
  // oldalra kilépő kábel: a csatornában kicsivel előbb kezd emelkedni
  const foot = (D, p, back) => (D.k === 'oldal' ? [p[0] + Math.sign(back - p[0]) * Math.min(1.6, Math.abs(back - p[0]) * 0.8), p[1]] : p), last = q.path.length - 1;
  let p0 = doorAt(q.a), at = foot(q.a, p0, ref(0, true)); out.push(...tail(q.a, p0, ref(0, true)).reverse(), uv(at));
  q.via.forEach((j, i) => {
    const f = j.a === T, A = j.a, B = j.b, vb = B.long ? own(B) : 0, line = B.long && Math.abs(dot(j.d, B.U)) === 1; let t;
    if (A.long) t = own(A); else if (line) { const w = A.from(B.to(sign(armOf(B, j.p)) * B.L, vb, n)); t = lane(axis(j.s) ? w[0] : w[1]); } else t = lane(lanes.get('J' + A.i + ':' + j.s) || 0);
    const g = gate(j, t, vb), [p, e] = f ? [g.ua, g.ub] : [g.ub, g.ua];
    // hosszú csatornában a kapu előtt és után tér át a saját sávjára
    if (T.long && Math.abs(p[1] - at[1]) > 0.05) { const d = p[0] - at[0], k = Math.sign(d) * Math.min(S, Math.abs(d)); out.push(uv([p[0] - k, at[1]])); } else move(at, p);
    out.push(uv(p), ...(f ? g.pts : g.pts.reverse())); T = f ? B : A; if (!f) out.push(uv(e)); at = e;
    if (T.long && Math.abs(at[1] - own(T)) > 0.05) { const d = ref(i + 1, true) - at[0], k = Math.sign(d) * Math.min(S, Math.abs(d) * 0.8); at = [at[0] + k, own(T)]; out.push(uv(at)); }
  });
  p0 = doorAt(q.b); const e = foot(q.b, p0, ref(last, false)); move(at, e); out.push(uv(e), ...tail(q.b, p0, ref(last, false))); return out;
}
const armOf = (T, p) => { const [u, v] = T.from(p); return Math.abs(u) > Math.abs(v) ? (u > 0 ? 0 : 2) : v > 0 ? 1 : 3; };
// Az átmenetek a modellben: elem-azonosító → { nyit: [[x, y, z, w, h, d]] kivágandó, told: [[x, y, z]] hozzáadandó voxelek }, az elem saját rendszerében.
// Minden csatorna belseje a nyitott végén a szomszéd belsejéig ér, és a szomszéd falát ott megnyitja; a köztük maradó rést a csatorna meghosszabbított
// vályúja tölti ki, a sarok külső oldala zárt.
let openMemo = {};      // húzás közben képkockánként kérik: ugyanarra a csatornasorra nem számol újra
export function openings(elems) { const key = JSON.stringify(elems.filter(isTray).map((e) => [e.id, e.x, e.z, e.rot, e.p])); if (openMemo.key !== key) openMemo = { key, out: findOpenings(elems) }; return openMemo.out; }
function findOpenings(elems) {
  const { trays, joins } = buildNet(elems), out = new Map(), get = (T) => { if (!out.has(T.e.id)) out.set(T.e.id, { nyit: [], told: [] }); return out.get(T.e.id); };
  const bodyN = (T) => (T.wall === 2 && !T.up ? 0 : -1), body = (T, p) => { const [u, v, n] = T.from(p); return Math.abs(u) < T.L && Math.abs(v) < (T.long ? 4 : T.L) && n > bodyN(T) && n < T.wall + (T.lid ? 1 : 0); };
  for (const T of trays) T.ext = [1, 1, 1, 1];
  const add = (T, p, own) => { const q = toLocal(T.e, { x: p[0], z: p[2] }), c = [Math.floor(q.x + 1e-4), Math.floor(p[1] * 16 + 1e-4), Math.floor(q.z + 1e-4)]; if (c[1] < 0 || trays.some((o) => (!own || o !== T) && body(o, p))) return; const g = get(T), k = c.join(); if (!(g.set || (g.set = new Set())).has(k)) { g.set.add(k); g.told.push(c); } };
  const profile = (T, fn) => { for (let v = -3.5; v < 4; v++) { fn(v, -0.5); if (Math.abs(v) > INNER) { fn(v, 0.5); fn(v, 1.5); } } };
  for (const j of joins) {
    const { a, b, s, d } = j, C = axis(s) ? a.U : a.V, byN = Math.abs(dot(d, b.N)) === 1, c = b.from(side(a, s, 0, 0, 0.4));
    // a belseje: meddig kell kinyúlnia, hogy a szomszéd belsejébe érjen
    let k = 0; for (; k < 9; k++) { const q = b.from(side(a, s, k + 0.5, 0, 1)); if (byN ? q[2] < b.wall && q[2] > 0 : q[2] < b.wall + 1 && Math.abs(q[0]) < b.L && Math.abs(q[1]) < (b.long ? INNER : b.L)) break; } a.ext[s] = Math.max(a.ext[s], Math.min(8, k + 1));
    // a vályú folytatása a szomszéd testéig
    if (byN && b.long && Math.abs(c[0]) > b.L) { const o = c[0] > 0 ? 0 : 2; b.ext[o] = Math.max(b.ext[o], Math.min(8, Math.ceil(Math.abs(c[0]) - b.L) + 1)); }
    const rise = byN && b.long && Math.abs(c[0]) > b.L && dot(a.N, b.U) * Math.sign(c[0]) > 0;      // alulról jövő csatorna fölött a fenék nyitva marad: ott bújik ki a kábel
    profile(a, (v, n) => { const l = []; for (let m = 0; m < 9; m++) { const p = side(a, s, m + 0.5, v, n), q = b.from(p); if (body(b, p) || byN && (dot(d, b.N) < 0 ? q[2] < 0 : q[2] > 0)) break; if (!byN && Math.abs(q[0]) < b.L && Math.abs(q[1]) < (b.long ? 4 : b.L)) break; l.push(p); } if (l.length < 8) for (const p of l) { const q = b.from(p); if (p[1] > 0 && !(rise && Math.abs(q[1]) < INNER && q[2] > -1 && q[2] < 2)) add(a, p); } });
    if (!byN) { if (Math.abs(dot(d, b.U)) === 1 || !b.long) continue; }
    // a szomszéd vége, ha a csatlakozó csatorna azon túl lóg: a feneke is odáig ér
    if (byN && b.long && Math.abs(c[0]) > b.L - 4 && Math.abs(dot(C, b.V)) === 1) { const g = Math.sign(c[0]), to = g * c[0] + 1; profile(b, (v, n) => { for (let m = b.L + 0.5; m < to; m++) { const p = b.to(g * m, v, n), q = a.from(p); if (p[1] > 0 && !(dot(d, b.N) > 0 && Math.abs(axis(s) ? q[0] : q[1]) < INNER && q[2] > -1 && q[2] < 2)) add(b, p); } }); }
    // zárt sarok: a külső oldal végigfut
    for (const c0 of j.cap) for (let v = -2.5; v < 3; v++) for (let n = 0.5; n < b.wall + (b.lid ? 1 : 0); n++) add(b, side(b, c0, -0.5, v, n), true);
  }
  for (const B of trays) {
    const ext = (s) => (B.open.includes(s) ? B.ext[s] : -1), boxes = B.long ? [[-B.L - ext(2), B.L + ext(0), -INNER, INNER]] : [[-B.L - ext(2), B.L + ext(0), -INNER, INNER], [-INNER, INNER, -B.L - ext(3), B.L + ext(1)]];
    for (const A of trays) {
      if (A === B || Math.hypot(A.e.x - B.e.x, A.e.z - B.e.z) > (A.L + B.L) / 16 + 1) continue;
      for (const [u0, u1, v0, v1] of boxes) {
        const c = [B.to(u0, v0, 0), B.to(u1, v1, 2)].map((w) => { const q = toLocal(A.e, { x: w[0], z: w[2] }); return [q.x, w[1] * 16, q.z].map(Math.round); }), lo = [0, 1, 2].map((k) => Math.min(c[0][k], c[1][k])), hi = [0, 1, 2].map((k) => Math.max(c[0][k], c[1][k]));
        const [w, d] = ELEMENTS[A.e.type].size(A.e.p).map((v) => v * 8), y = A.y0 * 16, H = A.vert ? A.L * 2 : A.up ? 8 : 3; if (lo[0] >= w || hi[0] <= -w || lo[2] >= d || hi[2] <= -d || lo[1] >= y + H || hi[1] <= y) continue;
        get(A).nyit.push([lo[0], lo[1], lo[2], hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]);
      }
    }
  }
  return dressed(elems.filter(isTray), trays, new Map([...out].map(([k, q]) => [k, { nyit: q.nyit, told: q.told }])));
}
