// Mester mód – a kábelcsatornák mint tömör testek. A kábel a csatorna belsejében fut; ki és be a nyitott végén, a szomszéd csatornába a közös nyíláson,
// vagy a pereme fölött jut, a fenekén, a hátlapján és az oldalán soha nem megy át.
// Minden csatornának saját rendszere van (voxel): u a hossza mentén, v keresztben (a belseje |v| < 3), n a fenekétől (hátlapjától) kifelé.
import { toLocal, toWorld } from '../grab.js';
import { ELEMENTS } from '../elements.js';
import { code, isSide, isTray, vertical } from './tray.js';

const V = 1 / 16, INNER = 3, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const FLAT = { egyenes: [0, 2], sarok: [0, 1], te: [0, 1, 2], kereszt: [0, 1, 2, 3] }, TURN = [0, 3, 2, 1];
// a nyitott oldalak: 0: +u, 1: +v, 2: -u, 3: -v
function sides(e) {
  const a = e.p.alak; if (!isSide(e)) return FLAT[a];
  const k = 'abcd'.indexOf(e.p.allas); return { egyenes: [0, 2], kereszt: [0, 1, 2, 3], sarok: [k, (k + 1) % 4].map((i) => TURN[i]), te: [k, (k + 1) % 4, (k + 2) % 4].map((i) => TURN[i]) }[a];
}
function frame(e) {
  const vert = vertical(e), up = isSide(e), long = e.p.alak === 'egyenes', L = long ? e.p.len * 8 : 4, y = Math.round(e.p.h * 16);
  const [U, W, N, O, wall] = vert ? [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, y + L, -1], 2] : up ? [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, y + 4, -1], 2] : [[1, 0, 0], [0, 0, 1], [0, 1, 0], [0, y + (y ? 1 : 0), 0], y ? 1 : 2];
  const T = { e, vert, up, long, L, wall, open: sides(e), lid: e.p.fedel === 'zart', y0: y / 16 };
  T.to = (u, v, n) => { const l = [0, 1, 2].map((k) => O[k] + U[k] * u + W[k] * v + N[k] * n), w = toWorld(e, { x: l[0], z: l[2] }); return [w.x, l[1] / 16, w.z]; };
  T.from = (p) => { const q = toLocal(e, { x: p[0], z: p[2] }), l = [q.x - O[0], p[1] * 16 - O[1], q.z - O[2]]; return [dot(l, U), dot(l, W), dot(l, N)]; };
  const o = T.to(0, 0, 0), dir = (u, v, n) => T.to(u, v, n).map((q, k) => Math.round((q - o[k]) * 16)); T.U = dir(1, 0, 0); T.V = dir(0, 1, 0); T.N = dir(0, 0, 1);
  // a köteg sávja a világ irányaihoz igazodik, így két egymás utáni csatornában ugyanott marad
  const sg = (d) => (d[0] + d[1] + d[2] < 0 ? -1 : 1); T.su = sg(T.U); T.sv = sg(T.V); return T;
}
const axis = (s) => s & 1, sign = (s) => (s < 2 ? 1 : -1);
// az s. oldal pontja: d-vel a végén túl, t a sáv keresztben
const side = (T, s, d, t, n) => (axis(s) ? T.to(t, sign(s) * (T.L + d), n) : T.to(sign(s) * (T.L + d), t, n));
const sideDir = (T, s) => (axis(s) ? T.V : T.U).map((q) => q * sign(s));
function inside(T, p, slack) { const [u, v, n] = T.from(p); return Math.abs(u) <= T.L + slack && Math.abs(v) <= (T.long ? 4 : T.L) + (slack > 1 ? slack - 1 : 0) && n >= -1.6 && n <= T.wall + (T.vert ? 2.6 : 0.6); }

// Két csatorna találkozása: az egyik nyitott vége előtt (0,5–6 voxelen belül) a másik belseje van
export function buildNet(elems) {
  const trays = elems.filter(isTray).map(frame), joins = [], free = new Map(); trays.forEach((T, i) => { T.i = i; T.g = i; T.joins = []; });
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
  for (let k = 0; k < trays.length; k++) for (const j of joins) j.a.g = j.b.g = Math.min(j.a.g, j.b.g);
  return { trays, joins, free };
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
// egy kábel vezetése: off = a sávja (voxel), n = a magassága a csatorna fenekétől, r = a sugara (voxel)
export function threader(net, off, n, r) {
  // lam: a kábel sávja a világ irányaihoz mérve. A találkozásokon át megmarad a helye, így egyenesen fut tovább; csak a végén, egy hosszú szakaszon tér át máshová
  const lim = INNER - r - 0.1, lane = (v) => clamp(v, -lim, lim), sg = (T, s) => (axis(s) ? T.su : T.sv);
  // csatornán belüli mozgás p-ből q-ba (uv): hosszú csatornában ferdén, enyhén áttér, az idomokban derékszögben fordul
  const move = (T, p, q) => { const du = q[0] - p[0], dv = q[1] - p[1]; if (Math.abs(du) < 0.05 || Math.abs(dv) < 0.05) return []; if (T.long) { const m = (p[0] + q[0]) / 2, k = Math.min(Math.abs(du) / 2, Math.abs(dv) * 2.5) * Math.sign(du); return [[m - k, p[1]], [m + k, q[1]]]; } return Math.abs(p[0]) > Math.abs(p[1]) ? [[q[0], p[1]]] : [[p[0], q[1]]]; };
  // a kapu pontjai az a csatornától a b felé; ua, ub: a két csatornában elfoglalt hely; fwd: a kábel a-ból jön, különben b-ből; lam → a túloldali sáv
  function gate(j, lam, fwd) {
    const { a, b, s, d } = j, C = axis(s) ? a.U : a.V, line = Math.abs(dot(C, b.V)) === 1, turn = Math.abs(dot(C, b.U)) === 1; let t = lane(lam * sg(a, s)), vb = lane(lam * b.sv);
    if (!fwd && (line || turn && !b.long)) { const q = a.from(line ? b.to(0, vb, n) : b.to(lane(lam * b.su), 0, n)); t = lane(axis(s) ? q[0] : q[1]); }
    if (!line && !turn && b.up) { const w = b.from(side(a, s, 0, t, n)), q = a.from(b.to(w[0], w[1], clamp(w[2], n, b.wall - r))); t = lane(axis(s) ? q[0] : q[1]); }      // a sekélyebb csatornába annak mélységében lép be
    const E = side(a, s, 0, t, n), q = b.from(E), ua = axis(s) ? [t, sign(s) * a.L] : [sign(s) * a.L, t], pts = [], put = (u, v, h) => pts.push(b.to(u, v, h)), L = b.L - 0.3;
    if (fwd && b.long && line) vb = lane(q[1]); const to = fwd ? (b.long ? vb * b.sv : line ? lane(q[1]) * b.sv : turn ? lane(q[0]) * b.su : lam) : t * sg(a, s);
    if (Math.abs(dot(d, b.N)) === 1) {      // a feneke vagy az eleje felől
      const u = clamp(q[0], -L, L), v = b.long ? vb : clamp(q[1], -L, L), over = Math.abs(q[1]) > 4.2 && b.long || !b.long && Math.max(Math.abs(q[0]), Math.abs(q[1])) > b.L && !b.open.some((k) => (axis(k) ? q[1] : q[0]) * sign(k) > b.L);
      const h = over ? b.wall + r + 0.2 : n; put(q[0], q[1], h); if (Math.abs(q[0] - u) > 0.05 && Math.abs(q[1] - v) > 0.05) { if (b.long && !over && Math.abs(q[0]) > b.L) put(u, q[1], h); else put(q[0], v, h); } if (over) put(u, v, h); put(u, v, n); return { ua, ub: [u, v], pts, lam: to };
    }
    if (Math.abs(dot(d, b.U)) === 1 || !b.long) { const u = clamp(q[0], -L, L), v = b.long ? vb : clamp(q[1], -L, L); if (Math.abs(q[2] - n) > 0.2 && b.long) put(u, q[1], q[2]); put(u, v, n); return { ua, ub: [u, v], pts, lam: to }; }
    const u = clamp(q[0], -L, L), v = vb; if (Math.abs(q[2] - n) > 0.2) put(u, v, q[2]); put(u, v, n); return { ua, ub: [u, v], pts, lam: to };
  }
  // végig a kapuk során → { pts, T, at, lam }
  function along(T, uv, lam, via) {
    const pts = []; let t = T, at = uv;
    for (const j of via) { const f = j.a === t, g = gate(j, lam, f), [p, q] = f ? [g.ua, g.ub] : [g.ub, g.ua]; pts.push(...[...move(t, at, p), p].map(([u, v]) => t.to(u, v, n)), ...(f ? g.pts : g.pts.reverse())); if (!f) pts.push(j.a.to(q[0], q[1], n)); t = f ? j.b : j.a; at = q; lam = g.lam; }
    return { pts, T: t, at, lam };
  }
  const own = (T, uv) => (T.long ? uv[1] * T.sv : off);
  const place = (T, w) => { const [u, v] = T.from(w); return T.long ? [clamp(u, -T.L, T.L), clamp(v, -lim, lim)] : [clamp(u, -T.L, T.L), clamp(v, -T.L, T.L)]; };
  const spot = (T, w) => { const [u, v] = place(T, w); return T.to(u, v, n); };
  // két pont közti út ugyanabban a csatornarendszerben, vagy null
  function between(A, wa, B, wb) {
    if (A.g !== B.g) return null; const a = place(A, wa), b = place(B, wb); if (A === B) return move(A, a, b).map(([u, v]) => A.to(u, v, n));
    const q = reach(net, A, wa).get(B); if (!q) return null; const l = along(A, a, own(A, a), q.via); return [...l.pts, ...move(B, l.at, b).map(([u, v]) => B.to(u, v, n))];
  }
  // a legolcsóbb kijárat a t pont felé → { pts, key }; avoid: a másik irányban már használt kijárat
  function leave(A, wa, t, avoid) {
    const a = place(A, wa), all = reach(net, A, wa); let best = null;
    const offer = (T, q, key, uv, tail, extra, l) => { const o = tail[tail.length - 1], c = 0.4 * (q.c + dist(q.at, T.to(uv[0], uv[1], n))) + dist(o, t) + extra + (key === avoid ? 1.5 : 0); if (!best || c < best.c - 1e-9) best = { c, T, key, uv, tail, l }; };
    for (const [T, q] of all) {
      const f = T.from(t), l = along(A, a, own(A, a), q.via), vt = lane(l.lam * T.sv);
      for (const s of T.open) {
        if (!net.free.has(T.i + ':' + s)) continue; const x = lane(l.lam * sg(T, s)), uv = axis(s) ? [x, sign(s) * T.L] : [sign(s) * T.L, x], dn = sideDir(T, s)[1], P = (d, k, h) => (axis(s) ? T.to(k, sign(s) * (T.L + d), h) : T.to(sign(s) * (T.L + d), k, h)), behind = f[2] < -1, wall = T.e.p.tarto === 'fal';
        let tail; if (dn > 0) { const h = 0.6 + r; tail = [P(h, x, n), P(h, x, behind && !wall ? -1.6 - r : T.wall + 0.8 + r)]; if (T.lid && !behind) tail[1] = P(h, x, T.wall + 1.8 + r); }
        else if (dn < 0 && T.y0 < 0.13) { const h = r + 0.1 - T.y0 * 16 < 0 ? T.y0 * 16 - r - 0.1 : -(r + 0.1), F = T.wall + 1 + r; tail = [P(h, x, n), P(h, x, F)]; if (f[2] < F && (behind || Math.abs(f[1]) > 4)) { const k = (f[1] < 0 ? -1 : 1) * (4.6 + r); tail.push(P(h, k, F)); if (behind) tail.push(P(h, k, -5.5)); } }
        else tail = [P(1.2 + r, x, n)];
        offer(T, q, `${T.i}:${s}`, uv, tail, 0, l);
      }
      if (!T.long || T.lid) continue; const u = clamp(f[0], -T.L + 1, T.L - 1);
      if (T.up) { const v = vt; offer(T, q, T.i + ':n', [u, v], [T.to(u, v, T.wall + 0.7 + r)], 0.8, l); } else for (const g of [1, -1]) { const h = T.wall + r + 0.2; offer(T, q, `${T.i}:p${g}`, [u, vt], [T.to(u, g * (INNER - r), n), T.to(u, g * (INNER - r), h), T.to(u, g * (4.3 + r), h)], 0.8, l); }
    }
    if (!best) { const u = a[0], v = a[1]; return { key: '', pts: [A.to(u, v, A.wall + 1.8 + r)] }; }
    const { T, uv, tail, key, l } = best; return { key, pts: [...l.pts, ...move(T, l.at, uv).map(([u, v]) => T.to(u, v, n)), T.to(uv[0], uv[1], n), ...tail] };
  }
  return { between, leave, spot };
}
// Az átmenetek a modellben: elem-azonosító → { nyit: [[x, y, z, w, h, d]] kivágandó, told: [[x, y, z]] hozzáadandó voxelek }, az elem saját rendszerében.
// Minden csatorna belseje a nyitott végén a szomszéd belsejéig ér, és a szomszéd falát ott megnyitja; a köztük maradó rést a csatorna meghosszabbított
// vályúja tölti ki, a belső sarokba ferde lemez kerül.
export function openings(elems) {
  const { trays, joins } = buildNet(elems), out = new Map(), get = (T) => { if (!out.has(T.e.id)) out.set(T.e.id, { nyit: [], told: [] }); return out.get(T.e.id); };
  const bodyN = (T) => (T.wall === 2 && !T.up ? 0 : -1), body = (T, p) => { const [u, v, n] = T.from(p); return Math.abs(u) < T.L && Math.abs(v) < (T.long ? 4 : T.L) && n > bodyN(T) && n < T.wall + (T.lid ? 1 : 0); };
  for (const T of trays) T.ext = [1, 1, 1, 1];
  const add = (T, p) => { const q = toLocal(T.e, { x: p[0], z: p[2] }), c = [Math.floor(q.x + 1e-4), Math.floor(p[1] * 16 + 1e-4), Math.floor(q.z + 1e-4)]; if (c[1] < 0 || trays.some((o) => body(o, p))) return; const g = get(T), k = c.join(); if (!(g.set || (g.set = new Set())).has(k)) { g.set.add(k); g.told.push(c); } };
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
    // ferde lemez a belső sarokban
    if (rise) continue;
    if (byN && Math.abs(dot(C, b.V)) === 1) { const nb = b.from(side(a, s, 1, 0, 0))[2] < b.from(side(a, s, 0, 0, 0))[2] ? 1 : -1; if (nb > 0) for (const v of [-3.5, 3.5]) for (let i = 0; i < 3; i++) for (let m = 0; m + i < 3; m++) { const w = b.from(a.to(axis(s) ? v : 0, axis(s) ? 0 : v, a.wall + 0.5 + m)); add(b, b.to(w[0], w[1], b.wall + 0.5 + i)); } }
    else for (const g of [-1, 1]) for (let i = 0; i < 3; i++) for (let m = 0; m + i < 3; m++) for (const n of [-0.5, 0.5, 1.5]) { let p = null; for (let e = 0; e < 9; e++) { const q = side(a, s, e + 0.5, g * 3.5, n); if (body(b, q)) { p = side(a, s, e - 0.5 - m, g * (4.5 + i), n); break; } } if (p && p[1] > 0) add(a, p); }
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
  return new Map([...out].map(([k, q]) => [k, { nyit: q.nyit, told: q.told }]));
}
