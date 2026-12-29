// Mester mód – a szekrényeken kívül futó kábelek nyomvonala. A frissen bedugott kábel lazán hever a padlón; kézzel, kábelenként rendezhető, bilincsekkel
// (c.way: [[x, z, magasság?]] világkoordináták, cella), az Elrendezés pedig derékszögben, kötegben, a kábelcsatornákat keresve vezeti. A kész pálya a nagy szekrény mm-rendszerében van.
import { ELEMENTS } from '../elements.js';
import { THICK } from '../fal/rope.js';
import { boardOf, itemOf, leaves, portOf, portPos, plugNo, sideOf } from '../fal/model.js';
import { toLocal, toWorld } from '../grab.js';
import { hostOf, isPlate } from './mount.js';
import { code, normalOf, onPlate, upright, vertical } from './tray.js';
import { buildNet, hop, threader, trayAt, trayOf } from './net.js';
import { BASE, cabinetOf, fromPanel, isCabinet, spin, toPanel } from './place.js';

const G = 0.25, N = 161, HALF = 20, FLOOR = -BASE * 1000, LANE = 0.026, FOOT = 470;      // rács (cella), sávköz, a szekrény előtti sáv (mm)
const cell = (v) => Math.max(0, Math.min(N - 1, Math.round((v + HALF) / G))), pos = (i) => i * G - HALF;
const footprint = (e) => { const [w, d] = ELEMENTS[e.type].size(e.p); return e.rot & 1 ? [d, w] : [w, d]; };
const isField = (doc, r) => { const i = itemOf(doc, r[0]); return !!i && !!i.at; };
export const fieldCables = (s) => s.panel.cables.filter((c) => leaves(s.panel, c));

// ---- kábelkivezetés: furat a szekrény alján vagy oldalán. Alapból alul, a kapocshoz legközelebbi szabad helyen; c.ga / c.gb = ['alul' | 'bal' | 'jobb', hely mm] a kézzel választott ----
export const HOLE = { m23: 40, hc: 48, m12: 26, pwr: 26 };
const wideOf = (kind) => HOLE[kind] || 24;
function glands(s) {
  const doc = s.panel, out = new Map(), rows = new Map();
  for (const c of fieldCables(s)) for (const e of ['a', 'b']) {
    const b = sideOf(doc, c[e]), p = b && portPos(doc, c[e], plugNo(doc, c, e)); if (!p) continue; const g = c['g' + e], side = g && (g[0] !== 'felul' || b.open) ? g[0] : b.open && upward(s, c, e) ? 'felul' : 'alul', key = b.k + side; if (!rows.has(key)) rows.set(key, { b, side, l: [] });
    rows.get(key).l.push({ id: c.id + e, at: g && g[0] === side ? g[1] : p.x - b.x0 + (p.dir[0] || 0) * 25, fix: !!g && g[0] === side, w: wideOf((portOf(doc, c[e]) || {}).kind) });
  }
  for (const { b, side, l } of rows.values()) {
    const flat = side === 'alul' || side === 'felul', lo = flat ? -b.w / 2 + 20 : b.inner + (b.open ? 10 : 40), hi = flat ? b.w / 2 - 20 : b.h - 20, done = [], fits = (x, w) => x - w / 2 >= lo && x + w / 2 <= hi && done.every((q) => Math.abs(q.at - x) >= (q.w + w) / 2);
    l.sort((p, q) => q.fix - p.fix || p.at - q.at || (p.id < q.id ? -1 : 1));
    for (const q of l) { const x = Math.round(Math.max(lo + q.w / 2, Math.min(hi - q.w / 2, q.at))); let at = x; for (let k = 0; k < 800 && !fits(at, q.w); k++) at = x + (k & 1 ? -1 : 1) * ((k >> 1) + 1) * 4; done.push({ at, w: q.w }); out.set(q.id, { b, side, at, w: q.w }); }
  }
  return out;
}
// Kis szerelőlap és a mellette lévő gépelem (vagy másik lap) közt a kábel nem megy le a padlóra: közvetlenül lóg át
const NEAR = 1600, endPos = (doc, c, e) => { const b = sideOf(doc, c[e]), p = portPos(doc, c[e], plugNo(doc, c, e)); return p && (b && b.out ? b.out([p.x, p.y, p.z]) : [p.x, p.y, p.z]); };
export function direct(s, c) {
  const doc = s.panel, A = sideOf(doc, c.a), B = sideOf(doc, c.b); if (!(A && A.open || B && B.open) || A && !A.open || B && !B.open) return false;
  const a = endPos(doc, c, 'a'), b = endPos(doc, c, 'b'); return !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < NEAR;
}
const upward = (s, c, e) => { if (!direct(s, c)) return false; const b = sideOf(s.panel, c[e]), q = endPos(s.panel, c, e === 'a' ? 'b' : 'a'); return q[1] / 1000 + BASE > b.base + b.h / 1000 - 0.05; };
const memo = new WeakMap();      // jelenetenként a legutóbbi kiosztás
export function glandMap(s) {
  const doc = s.panel, key = doc.items.map((i) => [i.id, i.x, i.y, i.rot, JSON.stringify(i.p)].join()).join(';') + doc.cables.map((c) => [c.id, c.a, c.b, c.ga, c.gb].join()).join(';') + (doc.boards || []).map((b) => [b.k, b.w, b.h, ...(b.open ? [b.base, b.e.x, b.e.z, b.e.rot] : [])].join()).join(';') + (doc.field || []).length + ((doc.boards || []).some((b) => b.open) ? s.elems.map((e) => [e.x, e.z, e.rot, e.p.h, e.p.stroke, e.p.len].join()).join(';') : ''); let m = memo.get(s); if (!m || m.key !== key) memo.set(s, m = { key, map: glands(s) }); return m.map;
}
// a furat a saját lapja rendszerében; dir: befelé mutat
export function gland(s, c, end) {
  const g = glandMap(s).get(c.id + end); if (!g) return null; const { b, side, at } = g, k = side === 'bal' ? -1 : side === 'jobb' ? 1 : 0, up = side === 'felul';
  return { x: b.x0 + (k ? k * (b.w / 2 + 20) : at), y: k ? at : up ? b.h - 10 : b.inner + 10, z: b.open ? 28 : 75, dir: k ? [-k, 0, 0] : [0, up ? -1 : 1, 0], kind: portOf(s.panel, c[end]).kind, side: null, gland: true, wall: side, at };
}

// ---- nyomvonal a padló rácsán ----
function grid(s) {
  const cost = new Float32Array(N * N).fill(1), put = (e, w, m) => { const [a, b] = footprint(e), x0 = cell(e.x - a / 2 - m + G / 2 - 0.01), x1 = cell(e.x + a / 2 + m - G / 2 + 0.01), z0 = cell(e.z - b / 2 - m + G / 2 - 0.01), z1 = cell(e.z + b / 2 + m - G / 2 + 0.01); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cost[z * N + x] = w; };
  for (const e of s.elems) if (isPlate(e)) { if (!e.on) put(e, 2, 0); } else if (!ELEMENTS[e.type].tray) put(e, isCabinet(e) ? 12 : 4, isCabinet(e) ? 0 : 0.05);
  // csatorna: a padlón lévő a padló olcsó sávja, a magasabban lévő külön réteg a saját magasságával; a függőleges elem köti össze őket
  const high = new Map(), mark = (x, z, h, e) => { const q = cell(z) * N + cell(x); if (h > 0) { const o = high.get(q) || { h: 0 }; o.h = Math.max(h, o.h); if (upright(e) && (!o.e || !vertical(e))) o.e = e; high.set(q, o); } else cost[q] = 0.25; };
  // a csatorna a teljes hosszán járható; a fél méteres idomok (sarok, elágazás, függőleges) mindkét irányban, hogy a szomszédhoz csatlakozzanak
  for (const e of s.elems) if (ELEMENTS[e.type].tray) {
    const [a, b] = footprint(e), run = (len, ux, uz) => { const m = len / 2 - G / 2; for (let k = -m; k <= m + 1e-6; k += G / 2) { const x = e.x + ux * k, z = e.z + uz * k; mark(x, z, vertical(e) ? e.p.h + e.p.len : upright(e) ? e.p.h + 0.25 : e.p.h, e); if (vertical(e) || upright(e) && e.p.alak !== 'egyenes') high.get(cell(z) * N + cell(x)).up = true; } };
    // az álló csatorna csak a saját síkjában járható (az oldalára szerelt negyed méter mély)
    if (a >= b) run(a, 1, 0); if (b >= a) run(b, 0, 1);
  }
  return { cost, high };
}
const UP = [0, 1, 0], D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
// A* két rétegen: 0 = padló, 1 = magas csatorna; rétegváltás csak csatornánál, a függőleges elemben olcsón
function search({ cost, high }, s, e) {
  const Z = N * N, g = new Float64Array(Z * 8).fill(Infinity), from = new Int32Array(Z * 8).fill(-1), heap = [], h = (x, z) => 0.2 * (Math.abs(x - e[0]) + Math.abs(z - e[1]));
  const push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = 2 * i + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[i][0] <= heap[m][0]) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return t; };
  for (let d = 0; d < 4; d++) { const k = (s[1] * N + s[0]) * 4 + d; g[k] = 0; push(0, k); }
  const step = (m, c, k, x, z) => { if (c < g[m] - 1e-9) { g[m] = c; from[m] = k; push(c + h(x, z), m); } };
  while (heap.length) {
    const [f, k] = pop(), d = k & 3, q = k >> 2, L = q >= Z ? 1 : 0, w = q - L * Z, x = w % N, z = (w - x) / N; if (f > g[k] + h(x, z) + 1e-9) continue;
    if (!L && x === e[0] && z === e[1]) { const out = []; for (let r = k; r >= 0; r = from[r]) { const c = r >> 2, l = c >= Z ? 1 : 0, v = c - l * Z, X = v % N, p = [X, (v - X) / N, l ? high.get(v).h : 0], o = out[0]; if (!o || o.some((t, i) => t !== p[i])) out.unshift(p); } return out; }
    const t = high.get(w); if (t) for (let n = 0; n < 4; n++) step(((L ? 0 : Z) + w) * 4 + n, g[k] + (t.up ? 0.5 : 2 + t.h * 6), k, x, z);
    for (let n = 0; n < 4; n++) { if (((n + 2) & 3) === d && g[k] > 0) continue; const X = x + D[n][0], Y = z + D[n][1]; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const v = Y * N + X, u = L && high.get(v); if (L && !u) continue; step((L * Z + v) * 4 + n, g[k] + (L ? 0.25 + (u.h !== t.h ? (u.up || t.up ? 0.5 : 2 + Math.abs(u.h - t.h) * 6) : 0) : cost[v]) + (n !== d ? 1.5 : 0), k, X, Y); }
  }
  return null;
}
// sarkok a rácsról, a köteg saját sávjába tolva; az első és az utolsó szakasz a végpontok vonalába áll. → [[x, z, magasság?]]
function corners(path, off, a, b) {
  const l = path.filter((p, i) => !i || i === path.length - 1 || [0, 1, 2].some((k) => path[i + 1][k] - p[k] !== p[k] - path[i - 1][k])).map(([x, z, h]) => [pos(x) + off, pos(z) + off, h]), n = path.length, clean = (q) => q.map(([x, z, h]) => (h ? [x, z, h] : [x, z]));
  if (l.length < 2) return [];
  // két pont közti törés, ha a szakaszok nem esnek egy vonalba
  const v0 = Math.abs(path[1][0] - path[0][0]) ? 1 : 0, v1 = Math.abs(path[n - 1][0] - path[n - 2][0]) ? 1 : 0;
  if (l.length === 2) { const w = v0, u = 1 - w; if (Math.abs(a[w] - b[w]) < 0.02) return []; const m = (a[u] + b[u]) / 2 + off, p = [0, 0], q = [0, 0]; p[u] = q[u] = m; p[w] = a[w]; q[w] = b[w]; return [p, q]; }
  const k = l.length; l[0][v0] = a[v0]; if (!l[1][2] && !(l[2] && l[2][2])) l[1][v0] = a[v0]; l[k - 1][v1] = b[v1]; if (!l[k - 2][2] && !(l[k - 3] && l[k - 3][2])) l[k - 2][v1] = b[v1]; return clean(l.slice(1, -1));
}
// az álló csatornákba eső pontok a hátlapjuk síkjára kerülnek, a sávjuk ott magassági eltolás; a szomszédos padlópont utánuk igazodik, hogy a vonal derékszögű maradjon
function plates(way, high, off) {
  const out = way.map((w) => w.slice()), at = (w) => { const x = cell(w[0] - off), z = cell(w[1] - off), t = high.get(z * N + x); return t && t.e; };
  way.forEach((w, i) => {
    if (!w[2]) return; const e = at(w); if (!e) return; const c = code(e), n = normalOf(c)[0] ? 0 : 1, x = n ? (e.rot === 2 ? -1 : 1) * (w[0] - e.x) * 16 : (e.rot === 1 ? -1 : 1) * (w[1] - e.z) * 16;
    const q = onPlate(e, x, vertical(e) ? w[2] + 0.06 : e.p.h + 0.25 + off); out[i] = q; for (const j of [i - 1, i + 1]) if (way[j] && !way[j][2] && Math.abs(way[j][n] - w[n]) < 0.02) out[j][n] = q[n];
  });
  return out;
}
// törött vonal lekerekített sarkokkal, legfeljebb STEP hosszú szakaszokkal
const STEP = 90;
function smooth(P, r) {
  const out = [], add = (p) => { const l = out[out.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1], p[2] - l[2]) > 1) out.push(p); }, mix = (a, b, t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), line = (b) => { const a = out[out.length - 1], n = Math.ceil(dist(a, b) / STEP); for (let i = 1; i <= n; i++) add(mix(a, b, i / n)); };
  const Q = P.filter((p, i) => !i || dist(p, P[i - 1]) > 2); add(Q[0]);
  for (let i = 1; i + 1 < Q.length; i++) { const a = Q[i - 1], p = Q[i], b = Q[i + 1], la = dist(a, p), lb = dist(p, b), k = Math.min(r, la / 2, lb / 2), s = mix(p, a, k / la), e = mix(p, b, k / lb); line(s); for (let j = 1; j <= 4; j++) { const t = j / 4; add(mix(mix(s, p, t), mix(p, e, t), t)); } }
  line(Q[Q.length - 1]); return out;
}
// egy kábel két vége a szekrényeken kívül: { pts: a csatlakozótól / furattól a padlóig (mm), foot: a padlópont a világban, p }
function ends(s, cab, c, n) {
  const near = direct(s, c), doc = s.panel, kind = (portOf(doc, c.a) || {}).kind, r = 1.5 * (kind === 'air' ? 5 : THICK[kind] || 4), lane = n % 12, y = FLOOR + r + 1 + (Math.floor(n / 12) % 3) * 9, foot = (q) => { const w = fromPanel(cab, q); return [w[0], w[2]]; };
  const one = (e) => {
    const b = sideOf(doc, c[e]);
    if (b) {
      const g = gland(s, c, e), z = (b && b.open ? 130 : FOOT) + lane * 9; if (!g) return null; const out = b.out || ((q) => q), low = FLOOR - (b.base - BASE) * 1000 + (y - FLOOR), k = g.wall === 'bal' ? -1 : 1, X = g.x + k * ((b.open ? 90 : 215) + lane * 7);
      if (near) { const o = [g.x - g.dir[0] * 85, g.y - g.dir[1] * 85, g.z]; return { pts: [[g.x, g.y, g.z], o].map(out), foot: null, dir: b.dir ? b.dir(g.dir) : g.dir }; }
      const pts = (g.wall === 'alul' ? [[g.x, g.y, g.z], [g.x, b.under - 40, g.z], [g.x, low, g.z + 30], [g.x, low, z]] : g.wall === 'felul' ? [[g.x, g.y, g.z], [g.x, b.h + 100 + lane * 6, g.z], [g.x, b.h + 100 + lane * 6, z], [g.x, low, z]] : [[g.x, g.y, g.z], [X, g.y, g.z], [X, low, g.z]]).map(out); return { pts, foot: foot(pts[pts.length - 1]), dir: b.dir ? b.dir(g.dir) : g.dir };
    }
    const p = portPos(doc, c[e]); if (!p) return null; const d = p.dir; if (near) return { p, dir: d, pts: [[p.x, p.y, p.z], [p.x + d[0] * 50, p.y + d[1] * 50, p.z + d[2] * 50]], foot: null };
    const f = d[1] ? p.fall || [0, 1] : [d[0], d[2]], k = (d[1] ? 230 : 60) + lane * 7, x = p.x + f[0] * k, z = p.z + f[1] * k, up = p.y + d[1] * 45; return { p, dir: d, pts: [[p.x, p.y, p.z], ...(d[1] ? [[p.x, up, p.z]] : []), [x, d[1] ? up : p.y, z], [x, y, z]], foot: foot([x, y, z]) };
  };
  const A = one('a'), B = one('b'); return A && B ? { A, B, r, y, lane, kind, near } : null;
}
// Elrendezés: a megadott (vagy minden) kábel derékszögű nyomvonala a padlón és a csatornákban
export function neatWay(s, ids) {
  const cab = cabinetOf(s), map = grid(s), { cost } = map, bundle = new Set(); let done = 0; if (!cab) return 0;
  fieldCables(s).forEach((c, n) => {
    if (ids && !ids.includes(c.id)) return; const q = ends(s, cab, c, n); if (!q) return; if (q.near) { c.way = []; done++; return; } const { A, B } = q, path = search(map, [cell(A.foot[0]), cell(A.foot[1])], [cell(B.foot[0]), cell(B.foot[1])]) || [];
    c.way = path.length > 1 ? plates(corners(path, (q.lane - 5.5) * LANE, A.foot, B.foot), map.high, (q.lane - 5.5) * LANE).filter((w, i, l) => w[2] || ![l[i - 1], l[i + 1]].some((o) => o && o[2] && Math.hypot(o[0] - w[0], o[1] - w[1]) < 0.4)) : []; if (!c.way.length) c.way = [[(A.foot[0] + B.foot[0]) / 2, (A.foot[1] + B.foot[1]) / 2]]; done++;
    for (const [x, z, h] of path) { const v = z * N + x; if (!h && cost[v] > 0.3 && cost[v] <= 1 && !bundle.has(v)) { bundle.add(v); cost[v] = 0.6; } }
  });
  return done;
}
// két közeli csatlakozó közt lógó kábel: a kilépő irányokba induló ív, belógással
function hang(P, Q, slack, floor) {
  const a = P[1], b = Q[1], u = [0, 1, 2].map((k) => P[1][k] - P[0][k]), v = [0, 1, 2].map((k) => Q[1][k] - Q[0][k]), L = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), d = L * 0.4 + 40, n = (w) => { const l = Math.hypot(...w) || 1; return w.map((q) => q / l * d); }, U = n(u), W = n(v), m = Math.max(6, Math.min(24, Math.round(L / 50)));
  return Array.from({ length: m }, (_, i) => { const t = (i + 1) / (m + 1), s = 1 - t, q = [0, 1, 2].map((k) => s * s * s * a[k] + 3 * s * s * t * (a[k] + U[k]) + 3 * s * t * t * (b[k] + W[k]) + t * t * t * b[k]); q[1] = Math.max(floor, q[1] - 4 * s * t * (20 + slack * 2)); return q; });
}
// Az a végponttól a töréspontokon át a b-ig (mm): ami csatornában van, az a belsejében fut (net.js), máshol derékszögben, a padlóra tett csatornák fölött átlépve.
// → { pts, at: a töréspontok indexe a pontok közt, W: a helyük }
function thread(net, cab, a, b, way, r, y, lane) {
  const T = threader(net, (lane - 5.5) * LANE * 16, (y - FLOOR) / 62.5, r / 62.5), mm = (w) => toPanel(cab, w), wd = (p) => fromPanel(cab, p), pts = [], at = [];
  const nodes = [{ p: a }, ...way.map((w) => { const [x, z, h, k] = w, t = trayAt(net, w); if (t) { const q = T.spot(t, [x, k ? h : h || 0, z]); return { p: mm(q), w: q, t }; } const p = mm([x, k ? h : 0, z]); return { p: k ? p : [p[0], y, p[2]], run: k > 10 }; }), { p: b }];
  // szabadban: előbb le vagy vízszintesen, aztán fel; a padlón a csatornák fölött át
  const step = (l, p) => { const q = [l]; if (Math.abs(p.p[1] - l.p[1]) > 20 && Math.hypot(p.p[0] - l.p[0], p.p[2] - l.p[2]) > 2) q.push({ p: l.run ? [l.p[0], p.p[1], l.p[2]] : p.run || p.p[1] > l.p[1] ? [p.p[0], l.p[1], p.p[2]] : [l.p[0], p.p[1], l.p[2]] }); q.push(p); for (let i = 1; i < q.length; i++) { const u = q[i - 1].p, v = q[i].p; if (Math.abs(u[1] - y) < 30 && Math.abs(v[1] - y) < 30) pts.push(...hop(net, wd(u), wd(v), r / 62.5).map(mm)); if (i < q.length - 1) pts.push(v); } };
  let last = nodes[0], used = ''; pts.push(a);
  for (let i = 1; i < nodes.length; i++) {
    const p = nodes[i], l = last, inner = l.t && p.t && T.between(l.t, l.w, p.t, p.w); let out = '';
    if (inner) pts.push(...inner.map(mm));
    else {
      const ex = l.t && T.leave(l.t, l.w, wd(p.p), used), from = ex ? { p: mm(ex.pts[ex.pts.length - 1]) } : l; if (ex) pts.push(...ex.pts.map(mm));
      if (p.t) { const en = T.leave(p.t, p.w, wd(from.p), ''), L = en.pts.map(mm).reverse(); out = en.key; step(from, { p: L[0] }); pts.push(...L); } else step(from, p);
    }
    used = out; pts.push(p.p); if (i < nodes.length - 1) at.push(pts.length - 1); last = p;
  }
  return { pts, at, W: nodes.slice(1, -1).map((q) => q.p) };
}
// Mozgatás előtt: melyik bilincs melyik elemen van (ids); utána a bilincsek az elemükkel együtt mozognak
export function holdClips(s, ids) {
  const net = netOf(s), out = []; for (const c of fieldCables(s)) (c.way || []).forEach((w, i) => { const t = trayAt(net, w), e = t ? t.e : w[3] ? hostOf(s.elems, w) : null; if (e && ids.includes(e.id)) out.push({ c: c.id, i, w: w.slice(), e: e.id, q: toLocal(e, { x: w[0], z: w[1] }), x: e.x, z: e.z, rot: e.rot, h: t ? e.p.h : 0, tray: !!t }); }); return out;
}
export function moveClips(s, held) {
  for (const o of held) { const c = s.panel.cables.find((x) => x.id === o.c), e = s.elems.find((x) => x.id === o.e); if (!c || !c.way || !c.way[o.i] || !e) continue; const dh = o.tray ? e.p.h - o.h : 0; if (e.x === o.x && e.z === o.z && e.rot === o.rot && !dh) { c.way[o.i] = o.w.slice(); continue; }
    const w = toWorld(e, o.q), k = o.w[3]; c.way[o.i] = k ? [w.x, w.z, o.w[2] + dh, Math.floor(k / 11) * 10 + 1 + ((k - 1) % 10 + e.rot - o.rot + 4) % 4] : e.p.h && o.tray ? [w.x, w.z, e.p.h] : [w.x, w.z]; }
}
// ami alól eltűnt a csatorna vagy az állvány, az a bilincs a padlóra esik
export function dropClips(s) { const net = netOf(s); for (const c of fieldCables(s)) (c.way || []).forEach((w, i) => { if (w[2] && !trayAt(net, w) && !(w[3] && hostOf(s.elems, w))) c.way[i] = [w[0], w[1]]; }); }
let netMemo = { key: '', net: null };
export function netOf(s) { const l = s.elems.filter((e) => ELEMENTS[e.type].tray), key = JSON.stringify(l.map((e) => [e.id, e.x, e.z, e.rot, e.p])); if (netMemo.key !== key) netMemo = { key, net: buildNet(l) }; return netMemo.net; }
// → Map: '<kábel>~' → álló kábelszakasz (a rope.js alakjában); way: a töréspontok, at: a sorszámuk a pontok közt (a képhez és a megfogáshoz)
// only: ezek a kábelek számolódnak újra, a többi marad (húzás közben)
export function routes(s, only) {
  const doc = s.panel, cab = cabinetOf(s), out = new Map(), old = doc.routes; if (!cab) return out; const net = netOf(s);
  fieldCables(s).forEach((c, n) => {
    if (only && old && !only.includes(c.id)) { const w = old.get(c.id + '~'); if (w) { out.set(w.id, w); return; } }
    const q = ends(s, cab, c, n); if (!q) return; const { A, B, r, y, lane, kind, near } = q, way = c.way || [], a = A.pts[A.pts.length - 1], b = B.pts[B.pts.length - 1]; let W = [], mid;
    if (way.length) { const t = thread(net, cab, a, b, way, r, y, lane); W = t.W; mid = t.pts.slice(1, -1); }
    else if (near) mid = hang(A.pts, B.pts, c.slack, y);
    else { const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, k = Math.max(3, Math.min(24, Math.round(L / 300))), amp = Math.min(L * 0.25, (60 + c.slack * 9) * (lane & 1 ? -1 : 1) * (1 + (lane % 5) * 0.18)); mid = Array.from({ length: k }, (_, i) => { const t = (i + 1) / (k + 1), w = amp * Math.sin(t * Math.PI) * Math.sin(t * Math.PI * (1 + Math.min(3, L / 2500)) + lane); return [a[0] + dx * t - dz / L * w, y, a[2] + dz * t + dx / L * w]; }); mid = [a, ...mid, b].flatMap((p, i, l) => (i ? [...hop(net, fromPanel(cab, l[i - 1]), fromPanel(cab, p), r / 62.5).map((w) => toPanel(cab, w)), p] : [])).slice(0, -1); }
    const P = smooth([...A.pts, ...mid, ...B.pts.slice().reverse()], way.length ? 45 : near ? 30 : 200), nor = way.map((w) => { if (!w[3]) return null; const n = normalOf(w[3]), [x, z] = spin(-cab.rot, n[0], n[2]); return [x, 0, z]; }), key = JSON.stringify([P.map((p) => p.map(Math.round)), r]), was = old && old.get(c.id + '~'); if (was && was.key === key) { was.way = way; was.nor = nor; was.own = way.length > 0; out.set(was.id, was); return; }
    const pos = new Float64Array(P.length * 3), rest = new Float64Array(P.length - 1), pin = new Uint8Array(P.length), at = []; let done = 0; W.forEach((w) => { let m = done, bd = 1e9; P.forEach((p, i) => { if (i < done) return; const d = Math.hypot(p[0] - w[0], p[1] - w[1], p[2] - w[2]); if (d < bd - 0.01) { bd = d; m = i; } }); at.push(m); done = m; });
    P.forEach((p, i) => { pos.set(p, i * 3); if (i) rest[i - 1] = Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1], p[2] - P[i - 1][2]); });
    const fa = !!A.p, fb = !!B.p;
    out.set(c.id + '~', { id: c.id + '~', of: c.id, key, n: P.length, pos, pin, rest, r, air: kind === 'air', ver: (was ? was.ver : 0) + 1, sides: [fa ? A.p.side || null : null, fb ? B.p.side || null : null], hidden: [!fa, !fb], gland: fa ? (fb ? 0 : 2) : fb ? 1 : 3, dirs: [A.dir, B.dir], way, nor, at, own: way.length > 0, still: 99, step: () => false, wake() {} });
  });
  return out;
}
// a szekrényen kívüli kábel áthelyezése: a megfogott pontnál új töréspont
export function grabWay(s, c, node) {
  const r = s.panel.routes && s.panel.routes.get(c.id + '~'); if (!r) return -1; c.way = r.way.map((w) => w.slice()); let i = 0; while (i < r.at.length && r.at[i] < node) i++; const w = fromPanel(cabinetOf(s), [r.pos[node * 3], r.pos[node * 3 + 1] - r.r, r.pos[node * 3 + 2]]);
  const T = trayOf(netOf(s), w); if (T) { const q = toLocal(T.e, { x: w[0], z: w[2] }); c.way.splice(i, 0, T.up ? onPlate(T.e, q.x, w[1]) : T.e.p.h ? [w[0], w[2], T.e.p.h] : [w[0], w[2]]); return i; }
  // két álló felületen lévő bilincs között az új is azon a felületen marad
  const a = c.way[i - 1], b = c.way[i], k = a && b && a[3] && b[3] && (a[3] - b[3]) % 10 === 0 ? Math.min(a[3], b[3]) : 0; c.way.splice(i, 0, k ? [w[0], w[2], w[1] + r.r / 1000, k] : [w[0], w[2]]); return i;
}
