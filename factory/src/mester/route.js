// Mester mód – a szekrényeken kívül futó kábelek nyomvonala. A frissen bedugott kábel lazán hever a padlón; kézzel, kábelenként rendezhető, bilincsekkel
// (c.way: [[x, z, magasság?]] világkoordináták, cella), az Elrendezés pedig derékszögben, kötegben, a kábelcsatornákat keresve vezeti. A kész pálya a nagy szekrény mm-rendszerében van.
import { ELEMENTS } from '../elements.js';
import { THICK } from '../fal/rope.js';
import { boardOf, itemOf, leaves, outKey, outSlack, portOf, portPos, plugNo, sideOf } from '../fal/model.js';
import { toLocal, toWorld } from '../grab.js';
import { hostOf, isPlate } from './mount.js';
import { code, normalOf, onPlate, upright, vertical } from './tray.js';
import { ownerOf } from './merge.js';
import { along, buildNet, carryOn, centred, joined, nearTray, slots, trace, trayAt, trayOf } from './net.js';
import { gridOf } from '../collide.js';
import { Loose } from './loose.js';
import { withLegs } from './legs.js';
import { BASE, PLATE, cabinetOf, fromPanel, isCabinet, spin, toPanel } from './place.js';

const G = 0.25, N = 161, HALF = 20, FLOOR = -BASE * 1000, LANE = 0.026, FOOT = 470;      // rács (cella), sávköz, a szekrény előtti sáv (mm)
const cell = (v) => Math.max(0, Math.min(N - 1, Math.round((v + HALF) / G))), pos = (i) => i * G - HALF;
const footprint = (e) => { const [w, d] = ELEMENTS[e.type].size(e.p); return e.rot & 1 ? [d, w] : [w, d]; };
const isField = (doc, r) => { const i = itemOf(doc, r[0]); return !!i && !!i.at; };
export const fieldCables = (s) => s.panel.cables.filter((c) => leaves(s.panel, c));

// ---- kábelkivezetés: tömszelence a szekrény alján vagy oldalán. Alapból alul, a kapocshoz legközelebbi szabad helyen; c.ga / c.gb = ['alul' | 'bal' | 'jobb', hely, mélység (mm)] a kézzel választott. A falon két sor fér el egymás mögött, de bárhová húzható.
// A kis szerelőlapnak nincs fala, ezért kivezetése sincs: onnan a kábel szabadon indul a csatlakozójáról. ----
export const HOLE = { m23: 120, hc: 135, m12: 100, m8: 90, pwr: 100 };      // könnyen megfogható méret; zsúfolt oldalon arányosan kisebb
const wideOf = (kind) => HOLE[kind] || 90;
const DEEP = [12, 345], ROWS = [90, 235];      // a szekrény falának használható mélysége a szerelőlaptól, és a két alapsor
function glands(s) {
  const doc = s.panel, out = new Map(), walls = new Map();
  for (const c of fieldCables(s)) for (const e of ['a', 'b']) {
    const b = sideOf(doc, c[e]), p = b && !b.open && portPos(doc, c[e], plugNo(doc, c, e)); if (!p) continue; const g = c['g' + e], side = g && g[0] !== 'felul' ? g[0] : 'alul', key = b.k + side, fix = !!g && g[0] === side, id = c.id + e; if (!walls.has(key)) walls.set(key, { b, side, l: [] });
    walls.get(key).l.push({ id, at: fix ? g[1] : p.x - b.x0 + (p.dir[0] || 0) * 25, z: fix && g[2] ? g[2] : 0, fix, held: doc.held === id, w: wideOf((portOf(doc, c[e]) || {}).kind) });
  }
  for (const { b, side, l } of walls.values()) {
    const flat = side === 'alul', lo = flat ? -b.w / 2 : b.inner + 10, hi = flat ? b.w / 2 : b.h, k = Math.min(1, Math.max(0.3, (hi - lo) * 1.6 / l.reduce((q, x) => q + x.w, 0))), done = [], fits = (x, z, w) => done.every((q) => Math.hypot(q.at - x, q.z - z) >= (q.w + w) / 2 - 0.01);
    l.sort((p, q) => q.fix - p.fix || p.held - q.held || (q.z > 0) - (p.z > 0) || p.at - q.at || (p.id < q.id ? -1 : 1));
    for (const q of l) {
      q.w *= k; const r = q.w / 2, X = (v) => Math.max(lo + r, Math.min(hi - r, v)), Z = (v) => Math.max(DEEP[0] + r, Math.min(DEEP[1] - r, v)), x = X(q.at); let best = [x, Z(q.z || ROWS[0])];
      // foglalt helyről a legközelebbi szabadra: kézzel letettnél bármerre, különben a két sorban
      if (!fits(...best, q.w)) { let d = Infinity; const near = (u, v) => { const n = Math.hypot(u - x, (v - best0[1]) * (q.z ? 1 : 0.6)); if (n < d && fits(u, v, q.w)) { d = n; best = [u, v]; } }, best0 = best; for (let n = 0; n * 5 < d && n < 700; n++) for (const u of [X(x - n * 5), X(x + n * 5)]) if (q.z) for (let v = Z(0); v <= Z(1e4); v += 5) near(u, v); else for (const v of ROWS) near(u, Z(v)); }
      done.push({ at: best[0], z: best[1], w: q.w }); out.set(q.id, { b, side, at: best[0], z: best[1], w: q.w });
    }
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
let held = null, depth = 0;
// fn közben a jelenet nem változik: a kiosztást elég egyszer összevetni
export function steady(s, fn) { if (!depth++) held = null; try { return fn(); } finally { if (!--depth) held = null; } }
export function glandMap(s) {
  if (held && held.s === s) return held.map; const map = glandsOf(s); if (depth) held = { s, map }; return map;
}
function glandsOf(s) {
  const doc = s.panel, key = doc.items.map((i) => [i.id, i.x, i.y, i.rot, JSON.stringify(i.p)].join()).join(';') + doc.cables.map((c) => [c.id, c.a, c.b, c.ga, c.gb].join()).join(';') + (doc.boards || []).map((b) => [b.k, b.w, b.h].join()).join(';') + (doc.field || []).length + (doc.held || ''); let m = memo.get(s); if (!m || m.key !== key) memo.set(s, m = { key, map: glands(s) }); return m.map;
}
// a furat a saját lapja rendszerében; dir: befelé mutat
export function gland(s, c, end) {
  const g = glandMap(s).get(c.id + end); if (!g) return null; const { b, side, at, z, w } = g, k = side === 'bal' ? -1 : side === 'jobb' ? 1 : 0;
  return { x: b.x0 + (k ? k * (b.w / 2 + 20) : at), y: k ? at : b.inner + 10, z, dir: k ? [-k, 0, 0] : [0, 1, 0], kind: portOf(s.panel, c[end]).kind, side: null, gland: true, wall: side, at, w };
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
// inT: a cella padlón fekvő csatornában van: ott a be- és a kilépés helye is töréspont, és nem tolódik el
function corners(path, off, a, b, inT) {
  const l = path.filter((p, i) => !i || i === path.length - 1 || inT(p) && !(inT(path[i - 1]) && inT(path[i + 1])) || [0, 1, 2].some((k) => path[i + 1][k] - p[k] !== p[k] - path[i - 1][k])).map((p) => (inT(p) ? [pos(p[0]), pos(p[1]), 0, 1] : [pos(p[0]) + off, pos(p[1]) + off, p[2]])), n = path.length, clean = (q) => q.map(([x, z, h]) => (h ? [x, z, h] : [x, z]));
  if (l.length < 2) return [];
  // két pont közti törés, ha a szakaszok nem esnek egy vonalba
  const v0 = Math.abs(path[1][0] - path[0][0]) ? 1 : 0, v1 = Math.abs(path[n - 1][0] - path[n - 2][0]) ? 1 : 0;
  if (l.length === 2) { const w = v0, u = 1 - w; if (Math.abs(a[w] - b[w]) < 0.02) return []; const m = (a[u] + b[u]) / 2 + off, p = [0, 0], q = [0, 0]; p[u] = q[u] = m; p[w] = a[w]; q[w] = b[w]; return [p, q]; }
  const k = l.length; l[0][v0] = a[v0]; if (!l[1][2] && !l[1][3] && !(l[2] && l[2][2])) l[1][v0] = a[v0]; l[k - 1][v1] = b[v1]; if (!l[k - 2][2] && !l[k - 2][3] && !(l[k - 3] && l[k - 3][2])) l[k - 2][v1] = b[v1]; return clean(l.slice(1, -1));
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
// A csatornában lévő töréspontok a csatorna közepére kerülnek (a helyet úgyis a net.js osztja ki), a csatorna tövében a padlón nem marad bilincs, és egy csatornarendszerben
// csak az számít, hol lép be és hol ki a kábel: a közbülsők kimaradnak, ha nélkülük is ugyanarra megy
function laid(net, way) {
  let l = way.map((w) => { const T = trayAt(net, w); return { w: T ? centred(T, w) : w, T }; }); const P = (q) => [q.w[0], q.w[2] || 0, q.w[1]];
  for (let i = 0; i < l.length; i++) { const q = l[i]; if (q.T || q.w[2]) continue; const o = nearTray(net, q.w[0], q.w[1], 0.45); if (o && [l[i - 1], l[i + 1]].some((x) => x && x.T && joined(x.T, o.T))) { l.splice(i, 1); i = Math.max(-1, i - 2); } }
  for (let i = 1; i + 1 < l.length; i++) { const [a, b, c] = [l[i - 1], l[i], l[i + 1]]; if (!a.T || !b.T || !c.T || b.T.up || !joined(a.T, c.T) || !joined(a.T, b.T)) continue; if (along(net, a.T, P(a), b.T, P(b)) + along(net, b.T, P(b), c.T, P(c)) < along(net, a.T, P(a), c.T, P(c)) + 0.6) { l.splice(i, 1); i--; } }
  return l.map((q) => q.w);
}
// Kézi húzás után: a csatorna mellé tett bilincs a csatornába ugrik, és ami miatt a kábel visszafelé kerülne (egy korábbi bilincs ugyanabban a csatornában), az kimarad. → az új töréspontok
export function tidyWay(s, c, i) {
  const net = netOf(s), w = c.way[i], at = (q) => { const T = trayAt(net, q); return T && { T, p: [q[0], q[2] || 0, q[1]] }; }; if (!w) return i; if (!w[2] && !at(w)) { const o = nearTray(net, w[0], w[1], 0.2); if (o) c.way[i] = o.w; }
  if (!at(c.way[i])) return i; const q = ends(s, cabinetOf(s), c, 0), flat = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[2] - b[2]), end = (e) => { const f = q ? q[e].foot : null; return f && [f[0], 0, f[1]]; };
  // a bilinccsel egy menetben lévők: a menet hossza nélkülük, a két szomszédos kinti pont közt
  const len = (way, lo, hi) => { const P = [lo ? [way[lo - 1][0], way[lo - 1][2] || 0, way[lo - 1][1]] : end('A'), hi + 1 < way.length ? [way[hi + 1][0], way[hi + 1][2] || 0, way[hi + 1][1]] : end('B')], l = way.slice(lo, hi + 1).map(at); let d = (P[0] ? flat(P[0], l[0].p) : 0) + (P[1] ? flat(P[1], l[l.length - 1].p) : 0); for (let k = 1; k < l.length; k++) d += along(net, l[k - 1].T, l[k - 1].p, l[k].T, l[k].p); return d; };
  for (let go = true; go;) {
    go = false; let lo = i, hi = i; const T = at(c.way[i]).T, same = (k) => { const o = c.way[k] && at(c.way[k]); return !!o && joined(o.T, T); }; while (same(lo - 1)) lo--; while (same(hi + 1)) hi++;
    for (let k = lo; k <= hi; k++) { if (k === i) continue; const way = c.way.filter((x, n) => n !== k); if (len(c.way, lo, hi) > len(way, lo, hi - 1) + 0.6) { c.way = way; if (k < i) i--; go = true; break; } }
  }
  return i;
}
// Elrendezés: a megadott (vagy minden) kábel derékszögű nyomvonala a padlón és a csatornákban, feszesen; a két végén függőlegesen megy föl
export function neatWay(s, ids) {
  const cab = cabinetOf(s), net = netOf(s), map = grid(s), { cost } = map, inT = (p) => !!p && !p[2] && cost[p[1] * N + p[0]] === 0.25, bundle = new Set(); let done = 0; if (!cab) return 0;
  fieldCables(s).forEach((c, n) => {
    if (ids && !ids.includes(c.id)) return; const q = ends(s, cab, c, n); if (!q) return; if (direct(s, c)) { delete c.way; c.slack = 6; done++; return; }
    const { A, B } = q, path = search(map, [cell(A.foot[0]), cell(A.foot[1])], [cell(B.foot[0]), cell(B.foot[1])]) || [], way = path.length > 1 ? plates(corners(path, (q.lane - 5.5) * LANE, A.foot, B.foot, inT), map.high, (q.lane - 5.5) * LANE) : [];
    // a csatornába közvetlenül belépő vagy onnan kilépő kábelnek nem kell bilincs a padlón a csatorna tövében
    c.way = [A.foot.slice(), ...way, B.foot.slice()].filter((w, i, l) => w[2] || ![l[i - 1], l[i + 1]].some((o) => o && o[2] && Math.hypot(o[0] - w[0], o[1] - w[1]) < 0.4)).filter((w, i, l) => !i || i === l.length - 1 || w[2] || Math.hypot(w[0] - l[i - 1][0], w[1] - l[i - 1][1]) > 0.05);
    c.way = laid(net, c.way); if (A.edge) c.way.unshift(A.edge); if (B.edge) c.way.push(B.edge); c[outKey(s.panel, c)] = 0; done++;
    for (const [x, z, h] of path) { const v = z * N + x; if (!h && cost[v] > 0.3 && cost[v] <= 1 && !bundle.has(v)) { bundle.add(v); cost[v] = 0.6; } }
  });
  return done;
}
// ---- a csarnok a szabadon lógó kábel szemszögéből (loose.js): a padlón fekvő csatornák teteje és az álló gépelemek voxelei, a nagy szekrény mm-rendszerében.
// A kábelek lépésenként több ezerszer kérdezik, ezért az alaprajz CH voxeles négyzetei tudják, mi van bennük (és két voxelen belül körülöttük): a hely nagy része üres ----
const CH = 8, SPAN = 128, ids = new Map(), idOf = (k) => { let n = ids.get(k); if (n === undefined) ids.set(k, n = ids.size); return n; };
const TALL = 96, cellMemo = new Map();
function solidCell(i, gs) {
  const key = i + '|' + gs.map((g) => g.no).join(), was = cellMemo.get(key); if (was) return was; const o = new Uint8Array(CH * CH * TALL), x0 = (i % SPAN - SPAN / 2) * CH, z0 = (Math.floor(i / SPAN) - SPAN / 2) * CH;
  for (const g of gs) for (let z = 0; z < CH; z++) { const k = z0 + z - g.z; if (k < 0 || k >= g.d) continue; for (let x = 0; x < CH; x++) { const u = x0 + x - g.x; if (u < 0 || u >= g.w) continue; for (let y = Math.max(0, g.y); y < Math.min(TALL, g.y + g.h); y++) if (g.c[u + g.w * (y - g.y + g.h * k)] & 1) o[x + CH * (z + CH * y)] = 1; } }
  if (cellMemo.size > 4000) cellMemo.clear(); cellMemo.set(key, o); return o;
}
let envMemo = { key: '', env: null };
function envOf(s, net, cab) {
  const l = withLegs(s.elems), key = JSON.stringify([cab.x, cab.z, cab.rot, l.map((e) => [e.type, e.x, e.z, e.rot, e.p])]); if (envMemo.key === key) return envMemo.env;
  const mm = (w) => toPanel(cab, w), M = 1.35, cells = new Array(SPAN * SPAN).fill(null), [cs, sn] = spin(cab.rot, 1, 0), c0 = (v) => Math.max(0, Math.min(SPAN - 1, Math.floor(v / CH) + SPAN / 2));
  const fill = (x0, z0, x1, z1, k, g) => { for (let z = c0(z0); z <= c0(z1); z++) for (let x = c0(x0); x <= c0(x1); x++) { const i = z * SPAN + x; (cells[i] || (cells[i] = { g: [], t: [] }))[k].push(g); } };
  const box = (a, b) => [0, 1, 2].map((k) => Math.min(a[k], b[k])).concat([0, 1, 2].map((k) => Math.max(a[k], b[k])));
  const tops = net.trays.filter((T) => !T.up && !T.e.p.h).map((T) => { const v = (T.long ? 4 : T.L) + M, p = T.to(-T.L - M, -v, 0), q = T.to(T.L + M, v, 0), b = box(mm(p), mm(q)), t = [b[0], b[2], b[3], b[5], FLOOR + (T.wall + (T.lid ? 1 : 0)) * 62.5]; t.no = idOf(t.join()); const w = box(p, q).map((c) => c * 16); fill(w[0] - 1, w[2] - 1, w[3] + 1, w[5] + 1, 't', t); return t; });
  const list = l.filter((e) => !(ELEMENTS[e.type].tray && !upright(e) && !e.p.h)).map((e) => { const g = gridOf(e), x = Math.round(e.x * 16) + g.x, z = Math.round(e.z * 16) + g.z, b = box(mm([x / 16, g.y / 16, z / 16]), mm([(x + g.w) / 16, (g.y + g.h) / 16, (z + g.d) / 16])), o = { x, y: g.y, z, w: g.w, h: g.h, d: g.d, c: g.c, b, no: idOf([e.type, e.x, e.z, e.rot, JSON.stringify(e.p)].join()) }; fill(x - 2, z - 2, x + g.w + 2, z + g.d + 2, 'g', o); return o; });
  // mm → voxel: a szekrény negyedfordulatai miatt egyszerű csere és előjel
  const X = (x, z) => (cab.x + (x * cs - (z / 1000 + PLATE) * 1000 * sn) / 1000) * 16, Z = (x, z) => (cab.z + (x * sn + (z / 1000 + PLATE) * 1000 * cs) / 1000) * 16;
  const at = (x, z) => { const i = Math.floor(X(x, z) / CH) + SPAN / 2, j = Math.floor(Z(x, z) / CH) + SPAN / 2; return i < 0 || j < 0 || i >= SPAN || j >= SPAN ? null : cells[j * SPAN + i]; };
  // a négyzet tömör voxelei egyben (CH × CH × TALL), csak ahol egy kábel tényleg kérdez; ami nem változott, az a következő változásnál is megmarad
  const grids = new Array(SPAN * SPAN), full = (x, y, z) => {
    x = Math.floor(x) + CH * SPAN / 2; z = Math.floor(z) + CH * SPAN / 2; y = Math.floor(y); if (x < 0 || y < 0 || z < 0 || x >= CH * SPAN || z >= CH * SPAN || y >= TALL) return false; const i = (z >> 3) * SPAN + (x >> 3), c = cells[i]; if (!c || !c.g.length) return false;
    return (grids[i] || (grids[i] = solidCell(i, c.g)))[(x & 7) + 8 * ((z & 7) + 8 * y)] === 1;
  };
  const env = { key, at,
    top: (x, z) => { const c = at(x, z); let y = -1e9; if (c) for (const t of c.t) if (x > t[0] && x < t[2] && z > t[1] && z < t[3] && t[4] > y) y = t[4]; return y; },
    solid: (x, y, z) => full(X(x, z), (y / 1000 + BASE) * 16, Z(x, z)),
    // az a–b szakasz n részre osztva belevág-e valamibe, m-mel jobbra vagy balra eltolva is; skip: melyik fele nem számít (Loose.hits)
    cuts: (a, b, m, n, skip) => {
      const x0 = X(a[0], a[2]), z0 = Z(a[0], a[2]), y0 = (a[1] / 1000 + BASE) * 16, dx = X(b[0], b[2]) - x0, dz = Z(b[0], b[2]) - z0, dy = (b[1] - a[1]) * 0.016, mx = X(m, m) - X(0, 0), mz = Z(m, m) - Z(0, 0);
      for (let i = 0; i <= n; i++) { const t = i / n; if (skip && (t - 0.5) * skip > -0.01) continue; const x = x0 + dx * t, y = y0 + dy * t, z = z0 + dz * t; if (full(x + mx, y, z + mz) || full(x - mx, y, z - mz)) return true; } return false;
    },
    // ami a megadott dobozban van: ha változik, a kábel felébred
    near: (lo, hi) => { let k = ''; for (const { b, no } of list) if (b[0] < hi[0] && b[3] > lo[0] && b[1] < hi[1] && b[4] > lo[1] && b[2] < hi[2] && b[5] > lo[2]) k += no + ';'; for (const t of tops) if (t[0] < hi[0] && t[2] > lo[0] && t[1] < hi[2] && t[3] > lo[2]) k += 't' + t.no + ';'; return k; },
  };
  envMemo = { key, env }; return env;
}
// A kábel vázlata a két vége közt: ami csatornában van, az merev, és a belsejében fut (net.js); minden más szakasz szabadon lóg a szomszédos rögzített pontok közt.
// Két lépésben: plan = merre megy (melyik csatornákon, hol lép be és ki), utána a slots() minden kábelnek helyet ad, és a thread rakja össze a pontokat.
// melyik csatornában van a töréspont (vagy amelyikbe a padlóról beugrik: near)
function spot(net, w) { const t = trayAt(net, w); if (t || w[3] || w[2]) return { t, near: null }; const near = nearTray(net, w[0], w[1], 0.2); return { t: null, near }; }
const spots = (net, way) => way.map((w) => { const { t, near } = spot(net, w); return t || near && near.T || null; });
function plan(net, cab, A, B, way, r, y) {
  const mm = (w) => toPanel(cab, w), wd = (p) => fromPanel(cab, p), nodes = [{ p: A[A.length - 1] }, ...way.map((w) => { const [x, z, h, k] = w, { t, near: o } = spot(net, w); if (o) { const q = [o.w[0], o.w[2] || 0, o.w[1]]; return { t: o.T, w: q, p: mm(q) }; } if (t) return { t, w: [x, h || 0, z], p: mm([x, h || 0, z]) }; const p = mm([x, k ? h : 0, z]); return { p: k ? p : [p[0], y, p[2]] }; }), { p: B[B.length - 1] }];
  const parts = [], runs = []; let used = '';
  for (let i = 0; i < nodes.length;) {
    if (!nodes[i].t) { parts.push({ p: nodes[i].p, clip: i && i < nodes.length - 1 ? i - 1 : undefined }); used = ''; i++; continue; }
    let j = i + 1; while (j < nodes.length && nodes[j].t && joined(nodes[i].t, nodes[j].t)) j++; const q = trace(net, nodes.slice(i, j), wd(nodes[i - 1].p), wd(nodes[j].p), used); q.a.to = wd(nodes[i - 1].p); q.b.to = wd(nodes[j].p); q.r = r / 62.5; used = q.b.key; runs.push(q); parts.push({ run: q, clips: nodes.slice(i, j).map((o, k) => [i + k - 1, o.p]) }); i = j;
  }
  return { parts, runs };
}
// → [{ p: mm, free: az előző ponttól ideáig szabad, clip: a töréspont sorszáma }]
function thread(cab, A, B, parts) {
  const mm = (w) => toPanel(cab, w), res = [], put = (l, free) => { const P = l.length < 3 ? l : smooth(l, 45), k = res.length; P.forEach((p, i) => res.push({ p, free: free && !i || undefined })); return k; };
  parts.forEach((q, i) => {
    if (q.run) { const k = put(q.run.pts.map(mm), true); let m = k; q.clips.forEach(([c, w], n) => { let bd = 1e9; if (q.clips.length > 1 && n === q.clips.length - 1 && (q.run.b.k === 'oldal' || q.run.b.k === 'end')) m = Math.max(m, res.length - 2); else for (let e = m; e < res.length; e++) { const d = Math.hypot(...[0, 1, 2].map((a) => res[e].p[a] - w[a])); if (d < bd - 0.01) { bd = d; m = e; } } while (m < res.length - 1 && res[m].clip !== undefined) m++; res[m].clip = c; }); return; }
    if (!i) { put(A, false); if (q.clip !== undefined) res[res.length - 1].clip = q.clip; } else if (i === parts.length - 1) put(B.slice().reverse(), true); else res.push({ p: q.p, free: true, clip: q.clip });
  });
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
export function netOf(s) { const l = s.elems.filter((e) => ELEMENTS[e.type].tray), key = JSON.stringify(l.map((e) => [e.id, e.x, e.z, e.rot, e.p])); if (netMemo.key !== key) netMemo = { key, net: carryOn(buildNet(l), netMemo.net) }; return netMemo.net; }
// → Map: '<kábel>~' → szabadon lógó kábel (Loose, a rope.js alakjában); way: a töréspontok, at: a sorszámuk a pontok közt (a képhez és a megfogáshoz)
// ami nem változott, az nem számolódik újra; egy új kábel viszont a csatornában a többi helyét is módosíthatja
const plans = new WeakMap();
// draft: 1 = a szabad szakaszokból csak vázlat készül, a végleges alakot képkockánként a polish() adja meg; 2 = (elem húzása közben) a csatornában sem keres jobb elrendezést.
// own: ezeknek a kábeleknek a vázlat mellett is a végleges alakja kell
export const routes = (s, draft = 0, own = null) => steady(s, () => routesOf(s, draft, own));
// a vázlatos kábelek végleges alakja, legfeljebb ms ideig; true, ha van még hátra
export function polish(s, ms) {
  const was = plans.get(s), map = s.panel.routes; if (!was || !map) return false; const t0 = performance.now();
  for (const o of map.values()) if (o.rough) { if (performance.now() - t0 > ms) return true; const w = was.get(o.of); if (w && w.o) o.shape(w.seq, w.o); else o.rough = false; } return false;
}
function routesOf(s, draft, own) {
  const doc = s.panel, cab = cabinetOf(s), out = new Map(), old = doc.routes; if (!cab) return out; const net = netOf(s), env = envOf(s, net, cab);
  let was = plans.get(s); if (!was) plans.set(s, was = new Map()); const list = [], cabKey = [cab.x, cab.z, cab.rot].join();
  fieldCables(s).forEach((c, n) => {
    const q = ends(s, cab, c, n); if (!q) return; const way = c.way || [], key = JSON.stringify([cabKey, q.A.pts, q.B.pts, way, q.r, q.y]), w = was.get(c.id), same = (w, ts) => ts.every((t, i) => t === w.ts[i]); list.push({ c, q, way, key, w: w && w.key === key && (w.net === net || same(w, spots(net, way))) ? w : { key, ts: spots(net, way), plan: plan(net, cab, q.A.pts, q.B.pts, way, q.r, q.y) } });
  });
  plans.set(s, new Map(list.map((l) => [l.c.id, l.w]))); slots(list.flatMap((l) => l.w.plan.runs), draft > 1);
  for (const { c, q, way, w } of list) {
    w.net = net; const id = c.id + '~', { A, B, r, y, lane, kind } = q, fa = !!A.p, fb = !!B.p, o = old && old.get(id) || new Loose(id), pos = w.plan.runs.map((u) => u.ver).join(';'); if (w.pos !== pos) { w.pos = pos; w.seq = thread(cab, A.pts, B.pts, w.plan.parts); }
    w.o = { slack: outSlack(doc, c), air: kind === 'air', r, y, lane, env }; o.shape(w.seq, draft && !(own && own.includes(c.id)) ? Object.assign({ draft: true }, w.o) : w.o);
    Object.assign(o, { of: c.id, sides: [fa ? A.p.side || null : null, fb ? B.p.side || null : null], gland: fa ? (fb ? 0 : 2) : fb ? 1 : 3, dirs: [A.dir, B.dir], pw: [fa ? A.p.w : 0, fb ? B.p.w : 0], way, own: way.length > 0, tray: way.map((w) => !!trayAt(net, w)), nor: way.map((w) => { if (!w[3]) return null; const m = normalOf(w[3]), [x, z] = spin(-cab.rot, m[0], m[2]); return [x, 0, z]; }) }); out.set(id, o);
  }
  return out;
}
// a szekrényen kívüli kábel áthelyezése: a megfogott pontnál új töréspont
export function grabWay(s, c, node) {
  const r = s.panel.routes && s.panel.routes.get(c.id + '~'); if (!r) return -1; c.way = r.way.map((w) => w.slice()); let i = 0; while (i < r.at.length && r.at[i] < node) i++; const w = fromPanel(cabinetOf(s), [r.pos[node * 3], r.pos[node * 3 + 1] - r.r, r.pos[node * 3 + 2]]);
  const T = trayOf(netOf(s), w); if (T) { const q = toLocal(T.e, { x: w[0], z: w[2] }); c.way.splice(i, 0, T.up ? onPlate(T.e, q.x, w[1]) : T.e.p.h ? [w[0], w[2], T.e.p.h] : [w[0], w[2]]); return i; }
  // két álló felületen lévő bilincs között az új is azon a felületen marad
  const a = c.way[i - 1], b = c.way[i], k = a && b && a[3] && b[3] && (a[3] - b[3]) % 10 === 0 ? Math.min(a[3], b[3]) : 0; c.way.splice(i, 0, k ? [w[0], w[2], w[1] + r.r / 1000, k] : [w[0], w[2]]); return i;
}
