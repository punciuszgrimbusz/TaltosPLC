// Mester mód – a szekrényeken kívül futó kábelek nyomvonala. A frissen bedugott kábel lazán hever a padlón; kézzel, kábelenként rendezhető, bilincsekkel
// (c.way: [[x, z, magasság?]] világkoordináták, cella), az Elrendezés pedig derékszögben, kötegben, a kábelcsatornákat keresve vezeti. A kész pálya a nagy szekrény mm-rendszerében van.
import { ELEMENTS } from '../elements.js';
import { THICK } from '../fal/rope.js';
import { boardOf, itemOf, leaves, portOf, portPos, plugNo, sideOf } from '../fal/model.js';
import { toLocal, toWorld } from '../grab.js';
import { hostOf, isPlate } from './mount.js';
import { code, normalOf, onPlate, upright, vertical } from './tray.js';
import { ownerOf } from './merge.js';
import { buildNet, threader, trayAt, trayOf } from './net.js';
import { gridOf } from '../collide.js';
import { Loose } from './loose.js';
import { withLegs } from './legs.js';
import { BASE, cabinetOf, fromPanel, isCabinet, spin, toPanel } from './place.js';

const G = 0.25, N = 161, HALF = 20, FLOOR = -BASE * 1000, LANE = 0.026, FOOT = 470;      // rács (cella), sávköz, a szekrény előtti sáv (mm)
const cell = (v) => Math.max(0, Math.min(N - 1, Math.round((v + HALF) / G))), pos = (i) => i * G - HALF;
const footprint = (e) => { const [w, d] = ELEMENTS[e.type].size(e.p); return e.rot & 1 ? [d, w] : [w, d]; };
const isField = (doc, r) => { const i = itemOf(doc, r[0]); return !!i && !!i.at; };
export const fieldCables = (s) => s.panel.cables.filter((c) => leaves(s.panel, c));

// ---- kábelkivezetés: tömszelence a szekrény alján vagy oldalán. Alapból alul, a kapocshoz legközelebbi szabad helyen; c.ga / c.gb = ['alul' | 'bal' | 'jobb', hely mm] a kézzel választott.
// A kis szerelőlapnak nincs fala, ezért kivezetése sincs: onnan a kábel szabadon indul a csatlakozójáról. ----
export const HOLE = { m23: 120, hc: 135, m12: 100, pwr: 100 };      // könnyen megfogható méret; zsúfolt oldalon arányosan kisebb
const wideOf = (kind) => HOLE[kind] || 90;
function glands(s) {
  const doc = s.panel, out = new Map(), rows = new Map();
  for (const c of fieldCables(s)) for (const e of ['a', 'b']) {
    const b = sideOf(doc, c[e]), p = b && !b.open && portPos(doc, c[e], plugNo(doc, c, e)); if (!p) continue; const g = c['g' + e], side = g && g[0] !== 'felul' ? g[0] : 'alul', key = b.k + side; if (!rows.has(key)) rows.set(key, { b, side, l: [] });
    rows.get(key).l.push({ id: c.id + e, at: g && g[0] === side ? g[1] : p.x - b.x0 + (p.dir[0] || 0) * 25, fix: !!g && g[0] === side, w: wideOf((portOf(doc, c[e]) || {}).kind) });
  }
  for (const { b, side, l } of rows.values()) {
    const flat = side === 'alul', lo = flat ? -b.w / 2 : b.inner + 10, hi = flat ? b.w / 2 : b.h, k = Math.min(1, Math.max(0.3, (hi - lo) * 0.8 / l.reduce((q, x) => q + x.w, 0))), done = [], fits = (x, w) => x - w / 2 >= lo && x + w / 2 <= hi && done.every((q) => Math.abs(q.at - x) >= (q.w + w) / 2);
    l.sort((p, q) => q.fix - p.fix || p.at - q.at || (p.id < q.id ? -1 : 1));
    for (const q of l) { q.w *= k; const x = Math.round(Math.max(lo + q.w / 2, Math.min(hi - q.w / 2, q.at))); let at = x; for (let n = 0; n < 1700 && !fits(at, q.w); n++) at = x + (n & 1 ? -1 : 1) * ((n >> 1) + 1) * 4; done.push({ at, w: q.w }); out.set(q.id, { b, side, at, w: q.w }); }
  }
  return out;
}
// A kis szerelőlapról a mellette lévő gépelemhez (vagy másik laphoz) menő kábel az Elrendezéskor sem megy le a padlóra
const NEAR = 1600, endPos = (doc, c, e) => { const b = sideOf(doc, c[e]), p = portPos(doc, c[e], plugNo(doc, c, e)); return p && (b && b.out ? b.out([p.x, p.y, p.z]) : [p.x, p.y, p.z]); };
export function direct(s, c) {
  const doc = s.panel, A = sideOf(doc, c.a), B = sideOf(doc, c.b); if (!(A && A.open || B && B.open) || A && !A.open || B && !B.open) return false;
  const a = endPos(doc, c, 'a'), b = endPos(doc, c, 'b'); return !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < NEAR;
}
const memo = new WeakMap();      // jelenetenként a legutóbbi kiosztás
export function glandMap(s) {
  const doc = s.panel, key = doc.items.map((i) => [i.id, i.x, i.y, i.rot, JSON.stringify(i.p)].join()).join(';') + doc.cables.map((c) => [c.id, c.a, c.b, c.ga, c.gb].join()).join(';') + (doc.boards || []).map((b) => [b.k, b.w, b.h].join()).join(';') + (doc.field || []).length; let m = memo.get(s); if (!m || m.key !== key) memo.set(s, m = { key, map: glands(s) }); return m.map;
}
// a furat a saját lapja rendszerében; dir: befelé mutat
export function gland(s, c, end) {
  const g = glandMap(s).get(c.id + end); if (!g) return null; const { b, side, at, w } = g, k = side === 'bal' ? -1 : side === 'jobb' ? 1 : 0;
  return { x: b.x0 + (k ? k * (b.w / 2 + 20) : at), y: k ? at : b.inner + 10, z: 110, dir: k ? [-k, 0, 0] : [0, 1, 0], kind: portOf(s.panel, c[end]).kind, side: null, gland: true, wall: side, at, w };
}

// ---- nyomvonal a padló rácsán ----
function grid(s) {
  const cost = new Float32Array(N * N).fill(1), put = (e, w, m) => { const [a, b] = footprint(e), x0 = cell(e.x - a / 2 - m + G / 2 - 0.01), x1 = cell(e.x + a / 2 + m - G / 2 + 0.01), z0 = cell(e.z - b / 2 - m + G / 2 - 0.01), z1 = cell(e.z + b / 2 + m - G / 2 + 0.01); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cost[z * N + x] = w; };
  for (const e of s.elems) if (isPlate(e)) { if (!e.on) put(e, 2, 0); } else if (!ELEMENTS[e.type].tray) put(e, isCabinet(e) ? 12 : 4, isCabinet(e) ? 0 : 0.05);
  // csatorna: a padlón lévő a padló olcsó sávja, a magasabban lévő külön réteg a saját magasságával (egymás fölött több is lehet); a függőleges elem köti össze őket
  const high = new Map(), hs = [0], mark = (x, z, h, e) => { const q = cell(z) * N + cell(x); if (!(h > 0)) { cost[q] = 0.25; return null; } let L = hs.indexOf(h); if (L < 0) L = hs.push(h) - 1; let l = high.get(q); if (!l) high.set(q, l = []); let o = l.find((t) => t.L === L); if (!o) l.push(o = { L, h }); if (upright(e) && (!o.e || !vertical(e))) o.e = e; return o; };
  // a csatorna a teljes hosszán járható; a fél méteres idomok (sarok, elágazás, függőleges) mindkét irányban, hogy a szomszédhoz csatlakozzanak
  for (const e of s.elems) if (ELEMENTS[e.type].tray) {
    const [a, b] = footprint(e), run = (len, ux, uz) => { const m = len / 2 - G / 2; for (let k = -m; k <= m + 1e-6; k += G / 2) { const x = e.x + ux * k, z = e.z + uz * k; const o = mark(x, z, vertical(e) ? e.p.h + e.p.len : upright(e) ? e.p.h + 0.25 : e.p.h, e); if (vertical(e) || upright(e) && e.p.alak !== 'egyenes') o.up = true; } };
    // az álló csatorna csak a saját síkjában járható (az oldalára szerelt negyed méter mély)
    if (vertical(e)) { run(0.5, 1, 0); run(0.5, 0, 1); } else { if (a >= b) run(a, 1, 0); if (b >= a) run(b, 0, 1); }
  }
  return { cost, high, hs };
}
const UP = [0, 1, 0], D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
// A* rétegeken: 0 = padló, a többi a magasan lévő csatornák egy-egy magassága (hs); rétegváltás csak csatornánál, a függőleges elemben olcsón
function search({ cost, high, hs }, s, e) {
  const Z = N * N, S = Z * 4 * hs.length, g = new Float64Array(S).fill(Infinity), from = new Int32Array(S).fill(-1), heap = [], h = (x, z) => 0.2 * (Math.abs(x - e[0]) + Math.abs(z - e[1]));
  const push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = 2 * i + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[i][0] <= heap[m][0]) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return t; };
  for (let d = 0; d < 4; d++) { const k = (s[1] * N + s[0]) * 4 + d; g[k] = 0; push(0, k); }
  const step = (m, c, k, x, z) => { if (c < g[m] - 1e-9) { g[m] = c; from[m] = k; push(c + h(x, z), m); } };
  while (heap.length) {
    const [f, k] = pop(), d = k & 3, q = k >> 2, L = Math.floor(q / Z), w = q - L * Z, x = w % N, z = (w - x) / N; if (f > g[k] + h(x, z) + 1e-9) continue;
    if (!L && x === e[0] && z === e[1]) { const out = []; for (let r = k; r >= 0; r = from[r]) { const c = r >> 2, l = Math.floor(c / Z), v = c - l * Z, X = v % N, p = [X, (v - X) / N, hs[l]], o = out[0]; if (!o || o.some((t, i) => t !== p[i])) out.unshift(p); } return out; }
    const all = high.get(w) || [], t = L ? all.find((o) => o.L === L) : null, change = (a, b) => (a && a.up || b && b.up ? 0.5 : 2 + Math.abs((a ? a.h : 0) - (b ? b.h : 0)) * 6);
    for (const o of L ? [null, ...all] : all) if (o !== t) for (let n = 0; n < 4; n++) step(((o ? o.L * Z : 0) + w) * 4 + n, g[k] + change(t, o), k, x, z);
    for (let n = 0; n < 4; n++) {
      if (((n + 2) & 3) === d && g[k] > 0) continue; const X = x + D[n][0], Y = z + D[n][1]; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const v = Y * N + X, turn = n !== d ? 1.5 : 0;
      if (!L) step(v * 4 + n, g[k] + cost[v] + turn, k, X, Y); else for (const u of high.get(v) || []) step((u.L * Z + v) * 4 + n, g[k] + 0.25 + (u !== t && u.L !== L ? change(t, u) : 0) + turn, k, X, Y);
    }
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
  const out = way.map((w) => w.slice()), at = (w) => { const x = cell(w[0] - off), z = cell(w[1] - off), t = (high.get(z * N + x) || []).find((o) => o.h === w[2]); return t && t.e; };
  way.forEach((w, i) => {
    if (!w[2]) return; const e = at(w); if (!e) return; const c = code(e), n = normalOf(c)[0] ? 0 : 1, x = n ? (e.rot === 2 ? -1 : 1) * (w[0] - e.x) * 16 : (e.rot === 1 ? -1 : 1) * (w[1] - e.z) * 16;
    const q = onPlate(e, x, vertical(e) ? w[2] + 0.06 : e.p.h + 0.25 + off); out[i] = q; for (const j of [i - 1, i + 1]) if (way[j] && !way[j][2] && Math.abs(way[j][n] - w[n]) < 0.02) out[j][n] = q[n];
  });
  return out;
}
// merev szakasz (csatornában futó rész) lekerekített sarkokkal, legfeljebb STEP hosszú darabokkal
const STEP = 90;
function smooth(P, r) {
  const out = [], add = (p) => { const l = out[out.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1], p[2] - l[2]) > 1) out.push(p); }, mix = (a, b, t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), line = (b) => { const a = out[out.length - 1], n = Math.ceil(dist(a, b) / STEP); for (let i = 1; i <= n; i++) add(mix(a, b, i / n)); };
  const Q = P.filter((p, i) => !i || dist(p, P[i - 1]) > 2); add(Q[0]);
  for (let i = 1; i + 1 < Q.length; i++) { const a = Q[i - 1], p = Q[i], b = Q[i + 1], la = dist(a, p), lb = dist(p, b), k = Math.min(r, la / 2, lb / 2), s = mix(p, a, k / la), e = mix(p, b, k / lb); line(s); for (let j = 1; j <= 4; j++) { const t = j / 4; add(mix(mix(s, p, t), mix(p, e, t), t)); } }
  if (Q.length > 1) line(Q[Q.length - 1]); return out;
}
// Egy kábel két vége: { pts: a csatlakozótól / a tömszelencétől a szabadba (mm), foot: az Elrendezés ide teszi le a padlóra (cella), p: a csatlakozó, ha a kábel ott végződik }
const LEAD = 45;
function ends(s, cab, c, n) {
  const doc = s.panel, kind = (portOf(doc, c.a) || {}).kind, r = 1.5 * (kind === 'air' ? 5 : THICK[kind] || 4), lane = n % 12, y = FLOOR + r + 1 + (Math.floor(n / 12) % 3) * 9, side = (lane - 5.5) * LANE * 1000, foot = (q) => { const w = fromPanel(cab, q); return [w[0], w[2]]; };
  // foot: a kábel talppontja a padlón, ahol az Elrendezés leteszi
  const one = (e) => {
    const b = sideOf(doc, c[e]);
    if (b && !b.open) {
      const g = gland(s, c, e); if (!g) return null; const out = b.out || ((q) => q), k = g.wall === 'bal' ? -1 : 1, X = b.x0 + k * (b.w / 2 + b.side + LEAD), pts = (g.wall === 'alul' ? [[g.x, g.y, g.z], [g.x, b.under - LEAD, g.z]] : [[g.x, g.y, g.z], [X, g.y, g.z]]).map(out);
      return { pts, foot: foot(out(g.wall === 'alul' ? [g.x, 0, g.z] : [X + k * 40, 0, g.z])), dir: b.dir ? b.dir(g.dir) : g.dir };
    }
    const p = portPos(doc, c[e], b ? plugNo(doc, c, e) : undefined); if (!p) return null; if (b) { [p.x, p.y, p.z] = b.out([p.x, p.y, p.z]); p.dir = b.dir(p.dir); if (p.side) { const q = b.dir([p.side[0], p.side[1], 0]); p.side = [q[0], q[1]]; } }
    const d = p.dir, f = b ? b.dir([0, 0, 1]) : p.fall ? [p.fall[0], 0, p.fall[1]] : [0, 0, 1], q = [p.x + d[0] * LEAD, p.y + d[1] * LEAD, p.z + d[2] * LEAD], h = Math.abs(d[1]) > 0.5 ? f : d, u = 70 + (b ? 60 : 0);
    // a szerelőlapról a lap alsó szélén lévő bilincsen át, különben egyenesen le
    const edge = b && p.y - b.out([0, 0, 0])[1] > 160 ? (() => { const w = fromPanel(cab, b.out([b.in([p.x, p.y, p.z])[0], 0, 0])), k = b.e.rot, N = normalOf(k + 1); return [w[0] + N[0] * 0.02, w[2] + N[2] * 0.02, w[1] + 0.06, k + 1]; })() : null;
    return { p, dir: d, pts: [[p.x, p.y, p.z], q], foot: foot([q[0] + h[0] * u + (Math.abs(h[2]) > 0.5 ? side : 0), 0, q[2] + h[2] * u + (Math.abs(h[0]) > 0.5 ? side : 0)]), edge };
  };
  const A = one('a'), B = one('b'); return A && B ? { A, B, r, y, lane, kind } : null;
}
// egy kábel két talppontja [[x, z], [x, z]] vagy null (régi fájlok átalakításához, model.js)
export function feet(s, c) { const cab = cabinetOf(s), n = fieldCables(s).indexOf(c), q = cab && n >= 0 && ends(s, cab, c, n); return q ? [q.A.foot, q.B.foot] : null; }
// Elrendezés: a megadott (vagy minden) kábel derékszögű nyomvonala a padlón és a csatornákban, feszesen; a két végén függőlegesen megy föl
export function neatWay(s, ids) {
  const cab = cabinetOf(s), map = grid(s), { cost } = map, bundle = new Set(); let done = 0; if (!cab) return 0;
  fieldCables(s).forEach((c, n) => {
    if (ids && !ids.includes(c.id)) return; const q = ends(s, cab, c, n); if (!q) return; if (direct(s, c)) { delete c.way; c.slack = 6; done++; return; }
    const { A, B } = q, path = search(map, [cell(A.foot[0]), cell(A.foot[1])], [cell(B.foot[0]), cell(B.foot[1])]) || [], way = path.length > 1 ? plates(corners(path, (q.lane - 5.5) * LANE, A.foot, B.foot), map.high, (q.lane - 5.5) * LANE) : [];
    // a csatornába közvetlenül belépő vagy onnan kilépő kábelnek nem kell bilincs a padlón a csatorna tövében
    c.way = [A.foot.slice(), ...way, B.foot.slice()].filter((w, i, l) => w[2] || ![l[i - 1], l[i + 1]].some((o) => o && o[2] && Math.hypot(o[0] - w[0], o[1] - w[1]) < 0.4)).filter((w, i, l) => !i || i === l.length - 1 || w[2] || Math.hypot(w[0] - l[i - 1][0], w[1] - l[i - 1][1]) > 0.05);
    if (A.edge) c.way.unshift(A.edge); if (B.edge) c.way.push(B.edge); c.slack = 0; done++;
    for (const [x, z, h] of path) { const v = z * N + x; if (!h && cost[v] > 0.3 && cost[v] <= 1 && !bundle.has(v)) { bundle.add(v); cost[v] = 0.6; } }
  });
  return done;
}
// ---- a csarnok a szabadon lógó kábel szemszögéből (loose.js): a padlón fekvő csatornák teteje és az álló gépelemek voxelei, a nagy szekrény mm-rendszerében ----
let envMemo = { key: '', cab: null, env: null };
function envOf(s, net, cab) {
  const l = withLegs(s.elems), key = JSON.stringify([cab.x, cab.z, cab.rot, l.map((e) => [e.type, e.x, e.z, e.rot, e.p])]); if (envMemo.key === key) return envMemo.env;
  const mm = (w) => toPanel(cab, w), M = 1.35, tops = net.trays.filter((T) => !T.up && !T.e.p.h).map((T) => { const v = (T.long ? 4 : T.L) + M, a = mm(T.to(-T.L - M, -v, 0)), b = mm(T.to(T.L + M, v, 0)); return [Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2]), FLOOR + (T.wall + (T.lid ? 1 : 0)) * 62.5]; });
  let list = null; const solids = () => list || (list = l.filter((e) => !(ELEMENTS[e.type].tray && !upright(e) && !e.p.h)).map((e) => { const g = gridOf(e), x = Math.round(e.x * 16) + g.x, z = Math.round(e.z * 16) + g.z, a = mm([x / 16, g.y / 16, z / 16]), b = mm([(x + g.w) / 16, (g.y + g.h) / 16, (z + g.d) / 16]); return { x, y: g.y, z, w: g.w, h: g.h, d: g.d, c: g.c, lo: [0, 1, 2].map((k) => Math.min(a[k], b[k])), hi: [0, 1, 2].map((k) => Math.max(a[k], b[k])), key: [e.type, e.x, e.z, e.rot, JSON.stringify(e.p)].join() }; }));
  const env = { key,
    top: (x, z) => { let y = -1e9; for (const t of tops) if (x > t[0] && x < t[2] && z > t[1] && z < t[3] && t[4] > y) y = t[4]; return y; },
    near: (lo, hi) => { const q = solids().filter((g) => [0, 1, 2].every((k) => g.lo[k] < hi[k] && g.hi[k] > lo[k])), t = tops.filter((g) => g[0] < hi[0] && g[2] > lo[0] && g[1] < hi[2] && g[3] > lo[2]);
      return { key: q.map((g) => g.key).join(';') + JSON.stringify(t), solid: (x, y, z) => { let w = null; for (const g of q) { if (x < g.lo[0] || x > g.hi[0] || y < g.lo[1] || y > g.hi[1] || z < g.lo[2] || z > g.hi[2]) continue; if (!w) w = fromPanel(cab, [x, y, z]).map((v) => Math.floor(v * 16)); const i = w[0] - g.x, j = w[1] - g.y, k = w[2] - g.z; if (i >= 0 && j >= 0 && k >= 0 && i < g.w && j < g.h && k < g.d && g.c[i + g.w * (j + g.h * k)] & 1) return true; } return false; } }; },
  };
  envMemo = { key, env }; return env;
}
// A kábel vázlata a két vége közt: ami csatornában van, az merev, és a belsejében fut (net.js); minden más szakasz szabadon lóg a szomszédos rögzített pontok közt.
// → [{ p: mm, free: az előző ponttól ideáig szabad, clip: a töréspont sorszáma }]
function thread(net, cab, A, B, way, r, y, lane) {
  const T = threader(net, (lane - 5.5) * LANE * 16, (y - FLOOR) / 62.5, r / 62.5), mm = (w) => toPanel(cab, w), wd = (p) => fromPanel(cab, p), a = A[A.length - 1], b = B[B.length - 1];
  const nodes = [{ p: a }, ...way.map((w) => { const [x, z, h, k] = w, t = trayAt(net, w); if (t) { const q = T.spot(t, [x, k ? h : h || 0, z]); return { p: mm(q), w: q, t }; } const p = mm([x, k ? h : 0, z]); return { p: k ? p : [p[0], y, p[2]] }; }), { p: b }];
  const seq = A.map((p) => ({ p })), rigid = (l) => l.forEach((p) => seq.push({ p })); let last = nodes[0], used = '';
  for (let i = 1; i < nodes.length; i++) {
    const p = nodes[i], l = last, inner = l.t && p.t && T.between(l.t, l.w, p.t, p.w), clip = i < nodes.length - 1 ? i - 1 : undefined; let out = '';
    if (inner) { rigid(inner.map(mm)); seq.push({ p: p.p, clip }); }
    else {
      const ex = l.t && T.leave(l.t, l.w, wd(p.p), used), from = ex ? mm(ex.pts[ex.pts.length - 1]) : l.p; if (ex) rigid(ex.pts.map(mm));
      if (p.t) { const en = T.leave(p.t, p.w, wd(from), ''), L = en.pts.map(mm).reverse(); out = en.key; seq.push({ p: L[0], free: true }); rigid(L.slice(1)); seq.push({ p: p.p, clip }); } else seq.push({ p: p.p, free: true, clip });
    }
    used = out; last = p;
  }
  rigid(B.slice(0, -1).reverse());
  // a merev részek sarkai lekerekítve; a bilincsek a helyükön maradnak
  const res = []; for (let i = 0; i < seq.length;) { let j = i + 1; while (j < seq.length && !seq[j].free) j++; const run = seq.slice(i, j); if (run.length < 3) res.push(...run); else {
    const P = smooth(run.map((q) => q.p), 45).map((p) => ({ p })); P[0].free = run[0].free; P[0].clip = run[0].clip; let k = 1; for (const q of run.slice(1)) { if (q.clip === undefined) continue; let m = k, bd = 1e9; for (let e = q === run[run.length - 1] ? P.length - 1 : k; e < P.length; e++) { const d = Math.hypot(P[e].p[0] - q.p[0], P[e].p[1] - q.p[1], P[e].p[2] - q.p[2]); if (d < bd - 0.01) { bd = d; m = e; } } P[Math.min(m, P.length - 1)].clip = q.clip; k = m + 1; } res.push(...P); } i = j; }
  return res;
}
// Mozgatás előtt: melyik bilincs melyik elemen van (ids); utána a bilincsek az elemükkel együtt mozognak
export function holdClips(s, ids) {
  const net = netOf(s), out = []; for (const c of fieldCables(s)) (c.way || []).forEach((w, i) => { const t = trayAt(net, w), e = t ? ownerOf(t, [w[0], w[2] || 0, w[1]]) : w[3] ? hostOf(s.elems, w) : null; if (e && ids.includes(e.id)) out.push({ c: c.id, i, w: w.slice(), e: e.id, q: toLocal(e, { x: w[0], z: w[1] }), x: e.x, z: e.z, rot: e.rot, h: t ? e.p.h : 0, tray: !!t }); }); return out;
}
export function moveClips(s, held) {
  for (const o of held) { const c = s.panel.cables.find((x) => x.id === o.c), e = s.elems.find((x) => x.id === o.e); if (!c || !c.way || !c.way[o.i] || !e) continue; const dh = o.tray ? e.p.h - o.h : 0; if (e.x === o.x && e.z === o.z && e.rot === o.rot && !dh) { c.way[o.i] = o.w.slice(); continue; }
    const w = toWorld(e, o.q), k = o.w[3]; c.way[o.i] = k ? [w.x, w.z, o.w[2] + dh, Math.floor(k / 11) * 10 + 1 + ((k - 1) % 10 + e.rot - o.rot + 4) % 4] : e.p.h && o.tray ? [w.x, w.z, e.p.h] : [w.x, w.z]; }
}
// ami alól eltűnt a csatorna vagy az állvány, az a bilincs a padlóra esik
export function dropClips(s) { const net = netOf(s); for (const c of fieldCables(s)) (c.way || []).forEach((w, i) => { if (w[2] && !trayAt(net, w) && !(w[3] && hostOf(s.elems, w))) c.way[i] = [w[0], w[1]]; }); }
let netMemo = { key: '', net: null };
export function netOf(s) { const l = s.elems.filter((e) => ELEMENTS[e.type].tray), key = JSON.stringify(l.map((e) => [e.id, e.x, e.z, e.rot, e.p])); if (netMemo.key !== key) netMemo = { key, net: buildNet(l) }; return netMemo.net; }
// → Map: '<kábel>~' → szabadon lógó kábel (Loose, a rope.js alakjában); way: a töréspontok, at: a sorszámuk a pontok közt (a képhez és a megfogáshoz)
// only: ezek a kábelek számolódnak újra, a többi marad (húzás közben)
export function routes(s, only) {
  const doc = s.panel, cab = cabinetOf(s), out = new Map(), old = doc.routes; if (!cab) return out; const net = netOf(s), env = envOf(s, net, cab);
  fieldCables(s).forEach((c, n) => {
    const id = c.id + '~', was = old && old.get(id); if (only && was && !only.includes(c.id)) { out.set(id, was); return; }
    const q = ends(s, cab, c, n); if (!q) return; const { A, B, r, y, lane, kind } = q, way = c.way || [], fa = !!A.p, fb = !!B.p, o = was || new Loose(id);
    o.shape(thread(net, cab, A.pts, B.pts, way, r, y, lane), { slack: c.slack, air: kind === 'air', r, y, lane, env });
    Object.assign(o, { of: c.id, sides: [fa ? A.p.side || null : null, fb ? B.p.side || null : null], gland: fa ? (fb ? 0 : 2) : fb ? 1 : 3, dirs: [A.dir, B.dir], way, own: way.length > 0, nor: way.map((w) => { if (!w[3]) return null; const m = normalOf(w[3]), [x, z] = spin(-cab.rot, m[0], m[2]); return [x, 0, z]; }) }); out.set(id, o);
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
