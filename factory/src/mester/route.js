// Mester mód – a gép és a gépszekrény közti kábelek nyomvonala a padlón. Magától derékszögben, közös kötegben fut, és a padlócsatornát keresi;
// a felhasználó bilincseivel (c.way: [[x, z]] világkoordináták, cella) tetszőlegesen átrendezhető. A kész pálya a szekrény mm-rendszerében van.
import { ELEMENTS } from '../elements.js';
import { THICK } from '../fal/rope.js';
import { itemOf, portOf, portPos, plugNo } from '../fal/model.js';
import { BASE, cabinetOf, fromPanel, toPanel } from './place.js';

const G = 0.25, N = 161, HALF = 20, FLOOR = -BASE * 1000, LANE = 0.026, FOOT = 470, EDGE = 1500;      // rács (cella), sávköz, a szekrény lábazata előtti sáv (mm)
const cell = (v) => Math.max(0, Math.min(N - 1, Math.round((v + HALF) / G))), pos = (i) => i * G - HALF;
const footprint = (e) => { const [w, d] = ELEMENTS[e.type].size(e.p); return e.rot & 1 ? [d, w] : [w, d]; };
const isField = (doc, r) => { const i = itemOf(doc, r[0]); return !!i && !!i.at; };
export const fieldCables = (s) => s.panel.cables.filter((c) => isField(s.panel, c.a) || isField(s.panel, c.b));

// ---- bevezetés a szekrény alján: a kapocshoz legközelebbi szabad hely ----
function glands(s) {
  const doc = s.panel, l = []; for (const c of fieldCables(s)) { const f = isField(doc, c.a) ? 'a' : 'b', o = f === 'a' ? 'b' : 'a'; if (isField(doc, c[o])) continue; const p = portPos(doc, c[o], plugNo(doc, c, o)); if (p) l.push({ c, x: p.x + (p.dir[0] || 0) * 25, w: portOf(doc, c[f]).kind === 'm23' ? 34 : 24 }); }
  l.sort((a, b) => a.x - b.x || (a.c.id < b.c.id ? -1 : 1)); let at = -Infinity; for (const g of l) { g.x = Math.max(g.x, at + g.w / 2, -EDGE); at = g.x + g.w / 2; }
  at = EDGE; for (const g of l.slice().reverse()) { if (g.x > at - g.w / 2) g.x = at - g.w / 2; at = Math.min(at, g.x - g.w / 2); } return new Map(l.map((g) => [g.c.id, Math.round(g.x)]));
}
const memo = new WeakMap();      // jelenetenként a legutóbbi kiosztás
function glandMap(s) {
  const doc = s.panel, key = doc.items.map((i) => [i.id, i.x, i.y, i.rot, JSON.stringify(i.p)].join()).join(';') + doc.cables.map((c) => c.id + c.a + c.b).join(';') + (doc.field || []).length; let m = memo.get(s); if (!m || m.key !== key) memo.set(s, m = { key, map: glands(s) }); return m.map;
}
export function gland(s, c) { const x = glandMap(s).get(c.id); if (x === undefined) return null; const f = isField(s.panel, c.a) ? c.a : c.b; return { x, y: -20, z: 75, dir: [0, 1, 0], kind: portOf(s.panel, f).kind, side: null, gland: true }; }

// ---- nyomvonal a padló rácsán ----
function grid(s) {
  const cost = new Float32Array(N * N).fill(1), put = (e, w, m) => { const [a, b] = footprint(e), x0 = cell(e.x - a / 2 - m + G / 2 - 0.01), x1 = cell(e.x + a / 2 + m - G / 2 + 0.01), z0 = cell(e.z - b / 2 - m + G / 2 - 0.01), z1 = cell(e.z + b / 2 + m - G / 2 + 0.01); for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cost[z * N + x] = w; };
  for (const e of s.elems) if (!ELEMENTS[e.type].tray) put(e, e.type === 'kapcsoloszekreny' ? 60 : 4, e.type === 'kapcsoloszekreny' ? 0 : 0.05);
  // csatorna: a középvonala olcsó, a fala mentén keresztben sem tilos átlépni
  for (const e of s.elems) if (ELEMENTS[e.type].tray) { const [a, b] = footprint(e), n = Math.round((Math.max(a, b) - 0.5) / G / 2 * 2) / 2; for (let k = -n; k <= n; k += 0.5) { const x = e.x + (a >= b ? k * G : 0), z = e.z + (b > a ? k * G : 0); cost[cell(z) * N + cell(x)] = 0.25; } }
  return cost;
}
const UP = [0, 1, 0], D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
function search(cost, s, e) {
  const g = new Float64Array(N * N * 4).fill(Infinity), from = new Int32Array(N * N * 4).fill(-1), heap = [], h = (x, z) => 0.2 * (Math.abs(x - e[0]) + Math.abs(z - e[1]));
  const push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = 2 * i + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[i][0] <= heap[m][0]) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return t; };
  for (let d = 0; d < 4; d++) { const k = (s[1] * N + s[0]) * 4 + d; g[k] = 0; push(0, k); }
  while (heap.length) {
    const [f, k] = pop(), d = k & 3, w = k >> 2, x = w % N, z = (w - x) / N; if (f > g[k] + h(x, z) + 1e-9) continue;
    if (x === e[0] && z === e[1]) { const out = []; for (let q = k; q >= 0; q = from[q]) { const c = q >> 2, X = c % N, p = [X, (c - X) / N], l = out[0]; if (!l || l[0] !== p[0] || l[1] !== p[1]) out.unshift(p); } return out; }
    for (let n = 0; n < 4; n++) { if (((n + 2) & 3) === d && g[k] > 0) continue; const X = x + D[n][0], Z = z + D[n][1]; if (X < 0 || Z < 0 || X >= N || Z >= N) continue; const c = g[k] + cost[Z * N + X] + (n !== d ? 1.5 : 0), m = (Z * N + X) * 4 + n; if (c < g[m] - 1e-9) { g[m] = c; from[m] = k; push(c + h(X, Z), m); } }
  }
  return null;
}
// sarkok a rácsról, a köteg saját sávjába tolva; az első és az utolsó szakasz a végpontok vonalába áll
function corners(path, off, a, b) {
  const l = path.filter((p, i) => !i || i === path.length - 1 || path[i + 1][0] - p[0] !== p[0] - path[i - 1][0] || path[i + 1][1] - p[1] !== p[1] - path[i - 1][1]).map(([x, z]) => [pos(x) + off, pos(z) + off]);
  if (l.length < 2) return [];
  // két pont közti törés, ha a szakaszok nem esnek egy vonalba
  const v0 = Math.abs(path[1][0] - path[0][0]) ? 1 : 0, n = path.length, v1 = Math.abs(path[n - 1][0] - path[n - 2][0]) ? 1 : 0;
  if (l.length === 2) { const w = v0, u = 1 - w; if (Math.abs(a[w] - b[w]) < 0.02) return []; const m = (a[u] + b[u]) / 2 + off, p = [0, 0], q = [0, 0]; p[u] = q[u] = m; p[w] = a[w]; q[w] = b[w]; return [p, q]; }
  l[0][v0] = a[v0]; l[1][v0] = a[v0]; const k = l.length; l[k - 1][v1] = b[v1]; if (k > 2) l[k - 2][v1] = b[v1]; return l.slice(1, -1);
}
// törött vonal lekerekített sarkokkal, legfeljebb STEP hosszú szakaszokkal
const STEP = 90;
function smooth(P, r) {
  const out = [], add = (p) => { const l = out[out.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1], p[2] - l[2]) > 1) out.push(p); }, mix = (a, b, t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), line = (b) => { const a = out[out.length - 1], n = Math.ceil(dist(a, b) / STEP); for (let i = 1; i <= n; i++) add(mix(a, b, i / n)); };
  const Q = P.filter((p, i) => !i || dist(p, P[i - 1]) > 2); add(Q[0]);
  for (let i = 1; i + 1 < Q.length; i++) { const a = Q[i - 1], p = Q[i], b = Q[i + 1], la = dist(a, p), lb = dist(p, b), k = Math.min(r, la / 2, lb / 2), s = mix(p, a, k / la), e = mix(p, b, k / lb); line(s); for (let j = 1; j <= 4; j++) { const t = j / 4; add(mix(mix(s, p, t), mix(p, e, t), t)); } }
  line(Q[Q.length - 1]); return out;
}
// → Map: '<kábel>~' → álló kábelszakasz (a rope.js alakjában); way: a padlón lévő töréspontok sorszámai (a képhez és a megfogáshoz)
// only: ezek a kábelek számolódnak újra, a többi marad (húzás közben)
export function routes(s, only) {
  const doc = s.panel, cab = cabinetOf(s), out = new Map(), old = doc.routes, cost = grid(s), bundle = new Map(); if (!cab) return out;
  fieldCables(s).forEach((c, n) => {
    if (only && old && !only.includes(c.id)) { const w = old.get(c.id + '~'); if (w) { out.set(w.id, w); return; } }
    const fa = isField(doc, c.a), fb = isField(doc, c.b), kind = (portOf(doc, fa ? c.a : c.b) || {}).kind, r = 1.5 * (kind === 'air' ? 5 : THICK[kind] || 4), lane = n % 12, off = (lane - 5.5) * LANE, y = FLOOR + r + 1 + (Math.floor(n / 12) % 3) * 9, g = fa && fb ? null : gland(s, c); if (!(fa && fb) && !g) return;
    // a csatlakozótól le a padlóra: { pts: a csatlakozótól lefelé, foot: a padlópont a világban }
    const down = (ref) => { const p = portPos(doc, ref), d = p.dir, f = d[1] ? p.fall || [0, 1] : [d[0], d[2]], k = (d[1] ? 230 : 60) + lane * 7, x = p.x + f[0] * k, z = p.z + f[1] * k, up = p.y + d[1] * 45; const w = fromPanel(cab, [x, y, z]); return { p, pts: [[p.x, p.y, p.z], ...(d[1] ? [[p.x, up, p.z]] : []), [x, d[1] ? up : p.y, z], [x, y, z]], foot: [w[0], w[2]] }; };
    const rise = () => { const z = FOOT + lane * 9, w = fromPanel(cab, [g.x, y, z]); return { pts: [[g.x, g.y, g.z], [g.x, -318, g.z], [g.x, -318, 400 + r], [g.x, y, 400 + r], [g.x, y, z]], foot: [w[0], w[2]] }; };
    const A = fa ? down(c.a) : rise(), B = fb ? down(c.b) : rise(); let way = c.way;
    if (!way || !way.length) {
      const key = [cell(A.foot[0]), cell(A.foot[1]), cell(B.foot[0]), cell(B.foot[1])], path = search(cost, key.slice(0, 2), key.slice(2)) || []; way = path.length > 1 ? corners(path, off, A.foot, B.foot) : [];
      for (const [x, z] of path) { const q = z * N + x; if (cost[q] > 0.3 && cost[q] <= 1 && !bundle.has(q)) { bundle.set(q, 1); cost[q] = 0.6; } }
    }
    const W = way.map(([x, z]) => { const p = toPanel(cab, [x, 0, z]); return [p[0], y, p[2]]; }), P = smooth([...A.pts, ...W, ...B.pts.slice().reverse()], 45), key = JSON.stringify([P.map((p) => p.map(Math.round)), r]), was = old && old.get(c.id + '~'); if (was && was.key === key) { was.way = way; was.own = !!(c.way && c.way.length); out.set(was.id, was); return; }
    const q = new Float64Array(P.length * 3), rest = new Float64Array(P.length - 1), pin = new Uint8Array(P.length), at = W.map((w) => { let b = 0, bd = 1e9; P.forEach((p, i) => { const d = Math.hypot(p[0] - w[0], p[1] - w[1], p[2] - w[2]); if (d < bd) { bd = d; b = i; } }); return b; });
    P.forEach((p, i) => { q.set(p, i * 3); if (i) rest[i - 1] = Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1], p[2] - P[i - 1][2]); });
    const sides = [fa ? A.p.side || null : null, fb ? B.p.side || null : null];
    out.set(c.id + '~', { id: c.id + '~', of: c.id, key, n: P.length, pos: q, pin, rest, r, air: kind === 'air', ver: (was ? was.ver : 0) + 1, sides, gland: fa && fb ? 0 : fa ? 2 : 1, dirs: [A.p ? A.p.dir : UP, B.p ? B.p.dir : UP], way, at, own: !!(c.way && c.way.length), still: 99, step: () => false, wake() {} });
  });
  return out;
}
// padlón lévő kábel áthelyezése: a megfogott pontnál új töréspont (az automatikus nyomvonal sarkai is a felhasználóéi lesznek)
export function grabWay(s, c, node) { const r = s.panel.routes && s.panel.routes.get(c.id + '~'); if (!r) return -1; c.way = r.way.map((w) => w.slice()); let i = 0; while (i < r.at.length && r.at[i] < node) i++; const cab = cabinetOf(s), w = fromPanel(cab, [r.pos[node * 3], r.pos[node * 3 + 1], r.pos[node * 3 + 2]]); c.way.splice(i, 0, [w[0], w[2]]); return i; }
