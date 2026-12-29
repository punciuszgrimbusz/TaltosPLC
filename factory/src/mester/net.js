// Mester mód – a kábelcsatornák mint tömör testek. A kábel a csatorna belsejében fut; ki és be a nyitott végén, a szomszéd csatornába a közös nyíláson,
// vagy a pereme fölött jut, a fenekén, a hátlapján és az oldalán soha nem megy át.
// Minden csatornának saját rendszere van (voxel): u a hossza mentén, v keresztben (a belseje |v| < 3), n a fenekétől (hátlapjától) kifelé.
import { toLocal, toWorld } from '../grab.js';
import { ELEMENTS } from '../elements.js';
import { code, isTray, upright, vertical } from './tray.js';

const V = 1 / 16, INNER = 3, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
const FLAT = { egyenes: [0, 2], sarok: [0, 1], te: [0, 1, 2], kereszt: [0, 1, 2, 3] }, TURN = [0, 3, 2, 1];
// a nyitott oldalak: 0: +u, 1: +v, 2: -u, 3: -v
function sides(e) {
  const a = e.p.alak; if (ELEMENTS[e.type].tray !== 'side') return a === 'fuggo' ? [0, 2] : FLAT[a];
  const k = 'abcd'.indexOf(e.p.allas); return { egyenes: [0, 2], fuggo: [0, 2], kereszt: [0, 1, 2, 3], sarok: [k, (k + 1) % 4].map((i) => TURN[i]), te: [k, (k + 1) % 4, (k + 2) % 4].map((i) => TURN[i]) }[a];
}
function frame(e) {
  const vert = vertical(e), up = upright(e), long = vert || e.p.alak === 'egyenes', L = long ? e.p.len * 8 : 4, y = Math.round(e.p.h * 16), side = ELEMENTS[e.type].tray === 'side';
  const [U, W, N, O, wall] = vert ? [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, y + L, side ? -1 : -3], 2] : up ? [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, y + 4, -1], 2] : [[1, 0, 0], [0, 0, 1], [0, 1, 0], [0, y + (y ? 1 : 0), 0], y ? 1 : 2];
  const T = { e, vert, up, long, L, wall, open: sides(e), lid: e.p.fedel === 'zart' && !(vert && !side), y0: y / 16 };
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
  // a másik fél vége is foglalt, ha ott ugyanaz a találkozás van
  for (const j of joins) for (const s of j.b.open) if (dist(side(j.b, s, 0, 0, 0.4), j.p) < 0.4) free.delete(j.b.i + ':' + s);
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
  const lim = INNER - r - 0.1, vOf = (T, own) => clamp(own === undefined ? off * T.sv : own, -lim, lim), uOf = (T) => clamp(off * T.su, -lim, lim);
  const cross = (T, s, own) => (axis(s) ? uOf(T) : vOf(T, own));      // a kapun átmenő sáv helye keresztben
  // csatornán belüli mozgás p-ből q-ba (uv), derékszögben
  const move = (T, p, q) => { if (Math.abs(p[0] - q[0]) < 0.05 || Math.abs(p[1] - q[1]) < 0.05) return []; if (T.long) { const m = (p[0] + q[0]) / 2; return [[m, p[1]], [m, q[1]]]; } return Math.abs(p[0]) > Math.abs(p[1]) ? [[q[0], p[1]]] : [[p[0], q[1]]]; };
  // a kapu pontjai az a csatornától a b felé; ua, ub: a két csatornában elfoglalt hely
  function gate(j, va, vb) {
    const { a, b, s, d } = j, t = cross(a, s, va), E = side(a, s, 0, t, n), q = b.from(E), ua = axis(s) ? [t, sign(s) * a.L] : [sign(s) * a.L, t], pts = [], put = (u, v, h) => pts.push(b.to(u, v, h)), L = b.L - 0.3;
    if (Math.abs(dot(d, b.N)) === 1) {      // a feneke vagy az eleje felől
      const u = clamp(q[0], -L, L), v = b.long ? vOf(b, vb) : clamp(q[1], -L, L), over = Math.abs(q[1]) > INNER && b.long || !b.long && Math.max(Math.abs(q[0]), Math.abs(q[1])) > b.L && !b.open.some((k) => (axis(k) ? q[1] : q[0]) * sign(k) > b.L);
      const h = over ? b.wall + r + 0.2 : n; put(q[0], q[1], h); if (Math.abs(q[0] - u) > 0.05 && Math.abs(q[1] - v) > 0.05) put(q[0], v, h); if (over) put(u, v, h); put(u, v, n); return { ua, ub: [u, v], pts };
    }
    if (Math.abs(dot(d, b.U)) === 1 || !b.long) { const u = clamp(q[0], -L, L), v = b.long ? vOf(b, vb) : clamp(q[1], -L, L); if (Math.abs(q[2] - n) > 0.2 && b.long) put(u, q[1], q[2]); put(u, v, n); return { ua, ub: [u, v], pts }; }
    const u = clamp(q[0], -L, L), v = vOf(b, vb); if (Math.abs(q[2] - n) > 0.2) put(u, v, q[2]); put(u, v, n); return { ua, ub: [u, v], pts };
  }
  // végig a kapuk során; from: { T, uv, v } → { pts, T, uv, v }
  function along(T, uv, own, via, last, vEnd) {
    const pts = []; let t = T, at = uv;
    for (const j of via) { const o = j.a === t ? j.b : j.a, vo = o === last ? vEnd : undefined, vt = t === T ? own : undefined, g = j.a === t ? gate(j, vt, vo) : gate(j, vo, vt), [p, q] = j.a === t ? [g.ua, g.ub] : [g.ub, g.ua]; pts.push(...[...move(t, at, p), p].map(([u, v]) => t.to(u, v, n)), ...(j.a === t ? g.pts : g.pts.reverse())); if (j.a !== t) pts.push(j.a.to(q[0], q[1], n)); t = o; at = q; }
    return { pts, T: t, at };
  }
  const place = (T, w) => { const [u, v] = T.from(w); return T.long ? [clamp(u, -T.L, T.L), clamp(v, -lim, lim)] : [clamp(u, -T.L, T.L), clamp(v, -T.L, T.L)]; };
  const spot = (T, w) => { const [u, v] = place(T, w); return T.to(u, v, n); };
  // két pont közti út ugyanabban a csatornarendszerben, vagy null
  function between(A, wa, B, wb) {
    if (A.g !== B.g) return null; const a = place(A, wa), b = place(B, wb); if (A === B) return move(A, a, b).map(([u, v]) => A.to(u, v, n));
    const q = reach(net, A, wa).get(B); if (!q) return null; const l = along(A, a, A.long ? a[1] : undefined, q.via, B, B.long ? b[1] : undefined); return [...l.pts, ...move(B, l.at, b).map(([u, v]) => B.to(u, v, n))];
  }
  // a legolcsóbb kijárat a t pont felé → { pts, key }; avoid: a másik irányban már használt kijárat
  function leave(A, wa, t, avoid) {
    const a = place(A, wa), all = reach(net, A, wa); let best = null;
    const offer = (T, q, key, uv, tail, extra) => { const o = tail[tail.length - 1], c = 0.4 * (q.c + dist(q.at, T.to(uv[0], uv[1], n))) + dist(o, t) + extra + (key === avoid ? 1.5 : 0); if (!best || c < best.c - 1e-9) best = { c, T, q, key, uv, tail }; };
    for (const [T, q] of all) {
      const f = T.from(t), own = T === A && T.long ? a[1] : undefined;
      for (const s of T.open) {
        if (!net.free.has(T.i + ':' + s)) continue; const x = cross(T, s, own), uv = axis(s) ? [x, sign(s) * T.L] : [sign(s) * T.L, x], dn = sideDir(T, s)[1], P = (d, k, h) => (axis(s) ? T.to(k, sign(s) * (T.L + d), h) : T.to(sign(s) * (T.L + d), k, h)), behind = f[2] < -1, wall = T.e.p.tarto === 'fal';
        let tail; if (dn > 0) { const h = 0.6 + r; tail = [P(h, x, n), P(h, x, behind && !wall ? -1.6 - r : T.wall + 0.8 + r)]; if (T.lid && !behind) tail[1] = P(h, x, T.wall + 1.8 + r); }
        else if (dn < 0 && T.y0 < 0.13) { const h = r + 0.1 - T.y0 * 16 < 0 ? T.y0 * 16 - r - 0.1 : -(r + 0.1), F = T.wall + 1 + r; tail = [P(h, x, n), P(h, x, F)]; if (f[2] < F && (behind || Math.abs(f[1]) > 4)) { const k = (f[1] < 0 ? -1 : 1) * (4.6 + r); tail.push(P(h, k, F)); if (behind) tail.push(P(h, k, -5.5)); } }
        else tail = [P(1.2 + r, x, n)];
        offer(T, q, `${T.i}:${s}`, uv, tail, 0);
      }
      if (!T.long || T.lid) continue; const u = clamp(f[0], -T.L + 1, T.L - 1);
      if (T.up) { const v = vOf(T, own); offer(T, q, T.i + ':n', [u, v], [T.to(u, v, T.wall + 0.7 + r)], 0.8); } else for (const g of [1, -1]) { const h = T.wall + r + 0.2; offer(T, q, `${T.i}:p${g}`, [u, vOf(T, own)], [T.to(u, g * (INNER - r), n), T.to(u, g * (INNER - r), h), T.to(u, g * (4.3 + r), h)], 0.8); }
    }
    if (!best) { const u = a[0], v = a[1]; return { key: '', pts: [A.to(u, v, A.wall + 1.8 + r)] }; }
    const { T, q, uv, tail, key } = best, own = A.long ? a[1] : undefined, l = along(A, a, own, q.via, null); return { key, pts: [...l.pts, ...move(T, l.at, uv).map(([u, v]) => T.to(u, v, n)), T.to(uv[0], uv[1], n), ...tail] };
  }
  return { between, leave, spot };
}
// A padlón fekvő szakasz (mm-ben is, bármely rendszerben) a padlóra tett csatornák fölött lép át: [a, b] világpontok → a közbeeső pontok
export function hop(net, a, b, r) {
  const cuts = []; for (const T of net.trays) {
    if (T.up || T.e.p.h) continue; const p = T.from(a), q = T.from(b); let t0 = 0, t1 = 1; const M = [T.L + 1.3 + r, (T.long ? 4 : T.L) + 1.3 + r];      // a lekerekített sarok miatt távolabb kezd emelkedni
    for (const k of [0, 1]) { const d = q[k] - p[k]; if (Math.abs(d) < 1e-6) { if (Math.abs(p[k]) >= M[k]) t1 = -1; continue; } const x = (-M[k] - p[k]) / d, y = (M[k] - p[k]) / d; t0 = Math.max(t0, Math.min(x, y)); t1 = Math.min(t1, Math.max(x, y)); }
    if (t1 - t0 > 1e-4) cuts.push([t0, t1, (T.wall + (T.lid ? 1 : 0) + r + 0.2) * V]);
  }
  if (!cuts.length) return []; cuts.sort((x, y) => x[0] - y[0]); const run = []; for (const c of cuts) { const l = run[run.length - 1]; if (l && c[0] <= l[1] + 0.001) { l[1] = Math.max(l[1], c[1]); l[2] = Math.max(l[2], c[2]); } else run.push(c.slice()); }
  const at = (t, y) => [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t], out = []; for (const [x, y, h] of run) { if (x > 1e-6) out.push(at(x, a[1])); out.push(at(x, h), at(y, h)); if (y < 1 - 1e-6) out.push(at(y, a[1])); } return out;
}
// A találkozásoknál kinyíló oldalak: elem-azonosító → [[x, y, z, w, h, d]] az elem saját rendszerében (voxel), amit a modelljéből ki kell vágni.
// Minden csatorna belseje a nyitott végein egy voxellel túlnyúlik, és a szomszéd falát ott megnyitja.
export function openings(elems) {
  const trays = elems.filter(isTray).map(frame), out = new Map();
  for (const B of trays) {
    const ext = (s) => (B.open.includes(s) ? 1 : -1), boxes = B.long ? [[-B.L - 1, B.L + 1, -INNER, INNER]] : [[-B.L - ext(2), B.L + ext(0), -INNER, INNER], [-INNER, INNER, -B.L - ext(3), B.L + ext(1)]];
    for (const A of trays) {
      if (A === B || Math.hypot(A.e.x - B.e.x, A.e.z - B.e.z) > (A.L + B.L) / 16 + 1) continue;
      for (const [u0, u1, v0, v1] of boxes) {
        const c = [B.to(u0, v0, 0), B.to(u1, v1, 2)].map((w) => { const q = toLocal(A.e, { x: w[0], z: w[2] }); return [q.x, w[1] * 16, q.z].map(Math.round); }), lo = [0, 1, 2].map((k) => Math.min(c[0][k], c[1][k])), hi = [0, 1, 2].map((k) => Math.max(c[0][k], c[1][k]));
        const [w, d] = ELEMENTS[A.e.type].size(A.e.p).map((v) => v * 8), y = A.y0 * 16, H = A.vert ? A.L * 2 : A.up ? 8 : 3; if (lo[0] >= w || hi[0] <= -w || lo[2] >= d || hi[2] <= -d || lo[1] >= y + H || hi[1] <= y) continue;
        if (!out.has(A.e.id)) out.set(A.e.id, []); out.get(A.e.id).push([lo[0], lo[1], lo[2], hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]);
      }
    }
  }
  return out;
}
