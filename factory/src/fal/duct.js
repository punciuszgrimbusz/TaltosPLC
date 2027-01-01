// A szekrény réselt vezetékcsatornái: aki belehúz egy vezetéket, annak csak azt kell megmondania, melyik csatornán menjen át és melyik résen bújjon ki.
// A csatornán belüli helyet a program adja: minden kábel külön sávot kap, több rétegben, a kereszteződésnél és a kilépésnél is elkerüli a többit. Egység: mm.
// A dokumentumban a kábel bilincsei (clips) közül a csatornába eső azt jelenti: ezen menjen át; ha a csatorna oldalára vagy végére esik, ott lép ki.
import { PARTS } from './parts.js';
import { boardOf, parts } from './model.js';


const HALF = 30, IN = 25, FLOOR = 5.5, TOP = 53, NEAR = 12, PITCH = 20;
export const ductsOf = (doc) => doc.items.filter((i) => PARTS[i.type].duct).map((i) => { const hor = !(i.rot & 1), a = hor ? i.x : i.y; return { id: i.id, hor, c: hor ? i.y : i.x, lo: a - i.p.len / 2, hi: a + i.p.len / 2, b: boardOf(doc, i.x) }; });
const uv = (D, x, y) => D.hor ? [x, y - D.c] : [y, x - D.c], xy = (D, u, v) => D.hor ? [u, D.c + v] : [D.c + v, u];
const tooth = (D, u) => { const n = Math.round((D.hi - D.lo) / PITCH); return D.lo + PITCH / 2 + PITCH * Math.max(0, Math.min(n - 1, Math.round((u - D.lo - PITCH / 2) / PITCH))); };
const far = (D, x, y) => { const [u, v] = uv(D, x, y); return Math.max(D.lo - u, u - D.hi, Math.abs(v) - HALF); };
// a pont csatornája, m: ennyivel kívülről is; prefer: egymásba érőknél ez az elsőbbséget élvezi
export function ductAt(ducts, x, y, m = 0, prefer = null) { if (prefer && far(prefer, x, y) <= m) return prefer; let best = null, d = m + 0.01; for (const D of ducts) { const q = Math.max(far(D, x, y), m ? -1e9 : 0); if (q < d) { d = q; best = D; } } return best; }
const centre = (D, u) => xy(D, Math.max(D.lo + 20, Math.min(D.hi - 20, u)), 0).map(Math.round);
// kilépés a mutatott hely szerint: a csatorna végén túl a vége, különben az ahhoz közelebbi oldal legközelebbi rése
function pinAt(D, x, y) { const [u, v] = uv(D, x, y); if ((u < D.lo + 4 || u > D.hi - 4) && Math.abs(v) < 24) return xy(D, u < D.lo + 4 ? D.lo : D.hi, 0).map(Math.round); return xy(D, tooth(D, u), v < 0 ? -28 : 28).map(Math.round); }
const doorOf = (D, x, y) => { const [u, v] = uv(D, x, y); return Math.abs(v) > 23 ? { side: Math.sign(v), u: tooth(D, u) } : u <= D.lo + 1 ? { end: -1 } : u >= D.hi - 1 ? { end: 1 } : null; };

// két csatorna találkozása: merőlegesen egymásba vagy egymáshoz ér, vagy egymás folytatása
function joint(A, B) {
  if (A === B || A.b !== B.b) return null;
  if (A.hor !== B.hor) return B.c > A.lo - HALF - NEAR && B.c < A.hi + HALF + NEAR && A.c > B.lo - HALF - NEAR && A.c < B.hi + HALF + NEAR ? { ua: B.c, ub: A.c } : null;
  if (Math.abs(A.c - B.c) > 12) return null; const g = A.lo < B.lo ? B.lo - A.hi : A.lo - B.hi, m = A.lo < B.lo ? (A.hi + B.lo) / 2 : (A.lo + B.hi) / 2; return Math.abs(g) < NEAR ? { ua: m, ub: m, on: true } : null;
}
// a legrövidebb út csatornákon át
function walk(net, A, B, u) {
  if (A === B) return [A]; const best = new Map([[A, { d: 0, u, way: [A] }]]), open = [A];
  while (open.length) { open.sort((p, q) => best.get(p).d - best.get(q).d); const C = open.shift(), k = best.get(C); if (C === B) return k.way; for (const [E, j] of net.get(C)) { const d = k.d + Math.abs(j.ua - k.u) + 1; if (!best.has(E) || d < best.get(E).d - 1e-6) { best.set(E, { d, u: j.ub, way: [...k.way, E] }); if (!open.includes(E)) open.push(E); } } }
  return null;
}
function network(doc) { const ducts = ductsOf(doc), net = new Map(ducts.map((D) => [D, []])); for (const A of ducts) for (const B of ducts) { const j = joint(A, B); if (j) net.get(A).push([B, j]); } return { ducts, net }; }

// a kábel egy szakaszának menetei: [{ way: csatornák, a, b: rögzített ajtó vagy null, i0, i1: a bilincsek a szakaszon belül }], köztük az egyszerű bilincsek
function runsOf(N, clips, A, B) {
  const out = []; let r = null; const close = () => { if (r) { if (r.i0 === r.i1 && r.b && !r.a) { const p = r.pin, d = (q) => Math.hypot(q.x - p[0], q.y - p[1]); if (d(A) < d(B)) { r.a = r.b; r.b = null; } } out.push(r); r = null; } };
  clips.forEach((p, i) => {
    const D = ductAt(N.ducts, p[0], p[1], 0, r && r.way[r.way.length - 1]); if (!D) { close(); out.push({ clip: i, p }); return; }
    const door = doorOf(D, p[0], p[1]);
    if (r) { const w = walk(N.net, r.way[r.way.length - 1], D, uv(D, ...p)[0]); if (!w) close(); else { for (const E of w.slice(1)) { const k = r.way.indexOf(E); if (k >= 0) r.way.length = k + 1; else r.way.push(E); } r.i1 = i; if (door) { r.b = door; r.pin = p; close(); } return; } }
    r = { way: [D], a: null, b: null, i0: i, i1: i }; if (!door) return; r.pin = p; const next = clips[i + 1], E = next && ductAt(N.ducts, next[0], next[1], 0, D); if (E && walk(N.net, D, E, 0)) r.a = door; else { r.b = door; close(); }
  });
  close(); return out;
}

const box = (p, q, r) => [Math.min(p[0], q[0]) - r, Math.min(p[1], q[1]) - r, Math.min(p[2], q[2]) - r, Math.max(p[0], q[0]) + r, Math.max(p[1], q[1]) + r, Math.max(p[2], q[2]) + r];
// max: ennél drágább út már nem érdekes, ott megállhat
const clash = (a, list, max = Infinity) => { let s = 0; const [a0, a1, a2, a3, a4, a5] = a; for (let i = 0; i < list.length; i++) { const b = list[i]; if (a3 - b[0] <= 0.05 || b[3] - a0 <= 0.05 || a4 - b[1] <= 0.05 || b[4] - a1 <= 0.05 || a5 - b[2] <= 0.05 || b[5] - a2 <= 0.05) continue; s += 10 + Math.min(a3 - b[0], b[3] - a0, a4 - b[1], b[4] - a1, a5 - b[2], b[5] - a2); if (s > max) break; } return s; };
const steps = (lo, hi, d) => { const n = Math.max(0, Math.floor((hi - lo) / d + 1e-6)), s = n ? (hi - lo) / n : 0; return Array.from({ length: n + 1 }, (_, i) => lo + i * s); };

// egy menet lefektetése a már foglalt helyek (used: csatornánként dobozok) közé; from, to: a menet előtti és utáni pont
function lay(N, run, from, to, r, used, KEEP = 14) {
  const w = run.way, n = w.length, J = w.slice(1).map((E, i) => N.net.get(w[i]).find((q) => q[0] === E)[1]), R = r + 0.25, near = 8 + r, all = [...new Set(w.flatMap((D) => used.get(D)))];
  const door = (D, fix, p, ends) => { if (fix) return fix; const [u, v] = uv(D, p.x, p.y), e = u < D.lo ? -1 : u > D.hi ? 1 : 0; if (e && Math.abs(v) < HALF + 8 && !ends.includes(e)) return { end: e }; return { side: v < 0 ? -1 : 1, u: tooth(D, u), auto: true }; };
  const taken = (D) => N.net.get(D).flatMap(([E, j]) => j.ua < D.lo + HALF ? [-1] : j.ua > D.hi - HALF ? [1] : []), a = door(w[0], run.a, from, taken(w[0])), b = door(w[n - 1], run.b, to, taken(w[n - 1]));
  const at = (D, d) => d.end ? (d.end < 0 ? D.lo : D.hi) : d.u;
  const vs = steps(-IN + r + 0.3, IN - r - 0.3, 2 * r + 0.8), zs = steps(FLOOR + r, TOP - r, 2 * r + 0.8);
  // csatornánként a legjobb sávok az egyenes szakaszon
  const lanes = w.map((D, i) => {
    const s = i ? J[i - 1].ub : at(D, a), e = i < n - 1 ? J[i].ua : at(D, b), pull = (i ? 0 : (a.side || 0) * 10) + (i < n - 1 ? 0 : (b.side || 0) * 10), l = [];
    for (const v of vs) for (const z of zs) { const p = Math.min(s, e) - (i && !J[i - 1].on ? IN : 0), q = Math.max(s, e) + (i < n - 1 && !J[i].on ? IN : 0); l.push({ v, z, c: clash(box([...xy(D, p, v), z], [...xy(D, q, v), z], R), used.get(D)) + z * 0.03 + Math.abs(v - pull) * 0.01 }); }
    return l.sort((p, q) => p.c - q.c).slice(0, KEEP);
  });
  // az ajtó: a rés, azon belül a hely és a magasság; ha lehet, a sáv magasságában
  const gate = (D, d, l) => {
    if (d.end) { const u = at(D, d) + d.end * near; const o = [...xy(D, u, l.v), l.z]; return { c: clash(box([...xy(D, at(D, d), l.v), l.z], o, R), used.get(D)), pts: [o] }; }
    let best = null; const room = 7 - r - 0.4, off = room > 0.5 ? [0, -Math.min(room, 2 * r + 0.8), Math.min(room, 2 * r + 0.8)] : [0], ks = d.auto ? [0, 1, -1, 2, -2, 3, -3] : [0];
    for (const k of ks) { const u0 = d.u + k * PITCH; if (u0 < D.lo || u0 > D.hi) continue; for (const f of off) for (const z of [l.z, ...zs]) {
      const base = Math.abs(k) * 1.2 + Math.abs(f) * 0.02 + (z === l.z ? 0 : 0.5 + Math.abs(z - l.z) * 0.01); if (best && base >= best.c) continue; const u = u0 + f, o = [...xy(D, u, d.side * (HALF + near)), z], m = [...xy(D, u, l.v), z], c = base + clash(box(o, m, R), used.get(D)) + (z === l.z ? 0 : clash(box(m, [...xy(D, u, l.v), l.z], R), used.get(D))) + (u === d.u ? 0 : clash(box([...xy(D, d.u, l.v), l.z], [...xy(D, u, l.v), l.z], R), used.get(D)));
      if (!best || c < best.c) best = { c, pts: z === l.z ? [o, m] : [o, m, [...xy(D, u, l.v), l.z]] };
    } }
    return best;
  };
  const link = (i, l, m) => { const A = w[i], B = w[i + 1]; if (J[i].on) { const u = J[i].ua; return [[...xy(A, u, l.v), l.z], [...xy(B, u, m.v), l.z], [...xy(B, u, m.v), m.z]]; } const p = A.hor ? [B.c + m.v, A.c + l.v] : [A.c + l.v, B.c + m.v]; return [[...p, l.z], [...p, m.z]]; };
  const cost = (pts, max) => { let c = 0; for (let i = 1; i < pts.length && c < max; i++) if (Math.hypot(...[0, 1, 2].map((k) => pts[i][k] - pts[i - 1][k])) > 0.1) c += 0.2 + clash(box(pts[i - 1], pts[i], R), all, max - c); return c; };
  let row = lanes[0].map((l) => { const g = gate(w[0], a, l); return { l, c: l.c + g.c, pts: g.pts }; });
  for (let i = 1; i < n; i++) { row.sort((p, q) => p.c - q.c); row = lanes[i].map((m) => { let best = null; for (const q of row) { if (best && q.c + m.c >= best.c) break; const k = link(i - 1, q.l, m), c = q.c + m.c + cost(k, best ? best.c - q.c - m.c : Infinity); if (!best || c < best.c) best = { l: m, c, pts: [...q.pts, ...k] }; } return best; }); }
  row.sort((p, q) => p.c - q.c); let best = null; for (const q of row) { if (best && q.c >= best.c) break; const g = gate(w[n - 1], b, q.l), c = q.c + g.c; if (!best || c < best.c) best = { c, pts: [...q.pts, ...g.pts.slice().reverse()] }; }
  if (best.c >= 10 && KEEP < 50 && !draft) return lay(N, run, from, to, r, used, 99);      // zsúfolt csatorna: minden sávot végigpróbál
  const pts = best.pts.filter((p, i, l) => !i || Math.hypot(...[0, 1, 2].map((k) => p[k] - l[i - 1][k])) > 0.1), D0 = w[0], D1 = w[n - 1];
  occupy(N, D0.b, pts, R, (D, x) => used.get(D).push(x));
  return { pts, a: Object.assign({ D: D0 }, a), b: Object.assign({ D: D1 }, b), bad: best.c >= 10 };
}
// a vonal által elfoglalt helyek csatornánként
function occupy(N, b, pts, R, put) {
  for (let i = 1; i < pts.length; i++) { const x = box(pts[i - 1], pts[i], R); for (const D of N.ducts) if (D.b === b) { const [p, q] = [xy(D, D.lo - 50, -HALF - 20), xy(D, D.hi + 50, HALF + 20)]; if (x[3] > p[0] && x[0] < q[0] && x[4] > p[1] && x[1] < q[1]) put(D, x); } }
}
// a derékszögű törések lekerekítve
function round(pts, k) { const out = [pts[0]]; for (let i = 1; i < pts.length - 1; i++) { const p = pts[i], cut = (q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) || 1, m = Math.min(k, L * 0.45) / L; return [0, 1, 2].map((c) => p[c] + (q[c] - p[c]) * m); }; out.push(cut(pts[i - 1]), cut(pts[i + 1])); } out.push(pts[pts.length - 1]); return out; }

// vázlat: húzás közben egy kábelnek csak gyors helykeresés jut, a többi nem mozdul miatta; ha a zsúfolt csatornában így nem fér el, az elengedéskor rendeződik el (todo)
let draft = false; export const drafting = (v) => { draft = v; }; 
// háttérben: szerelés közben egy nagy átrendeződés (pl. új csatorna a meglévő vezetékeknél) előbb vázlatban készül el, a végleges helyeket képkockánként, kis adagokban keresi (settleStep)
let lazy = false, work = null; export const background = (v) => { lazy = v; }; export const unsettled = () => !!(memo.todo && memo.todo.length);
let memo = { key: '', dk: '', radius: null };      // N, a legutóbbi menetek és az általuk elfoglalt helyek: egy kábel húzásakor csak az az egy kerül új helyre, a többi marad
// → Map: kábelszakasz kulcsa → [{ clip, p } | { run, pts, … }] sorrendben; radius(c, q): a kábel sugara
export function ductPlan(doc, radius) {
  const ducts = ductsOf(doc); if (!ducts.length) return null; const dk = JSON.stringify(ducts.map((D) => [D.id, D.hor, D.c, D.lo, D.hi, D.b && D.b.k])), N = memo.dk === dk ? memo.N : network(doc); const jobs = [];
  for (const c of doc.cables) if (c.clips.length) for (const q of parts(doc, c)) if (q.clips.length) jobs.push({ key: q.key, q, clips: q.clips.map((k) => c.clips[k]), r: radius(c, q) });
  const at = (p) => ({ x: p.x + p.dir[0] * 25, y: p.y + p.dir[1] * 25 }), jk = (j) => JSON.stringify([j.clips, j.r, at(j.q.a), at(j.q.b)]); for (const j of jobs) j.jk = jk(j); const key = dk + jobs.map((j) => j.key + j.jk).join(); if (memo.key === key && (draft || lazy || !unsettled())) return memo.map;
  if (memo.dk && memo.dk !== dk && memo.map && memo.map.at) memo = Object.assign({}, memo, { dk, N, map: carry(N, jobs, at) });
  const done = (map, todo) => { memo = { key, dk, N, map, radius, todo, jobs, at }; return map; };
  if (memo.dk === dk) {
    const on = new Set(jobs.map((j) => j.key)), fresh = jobs.filter((j) => { const o = memo.map.at.get(j.key); return !o || o.jk !== j.jk; }), late = new Set((memo.todo || []).concat(fresh.map((j) => j.key)));
    if (draft || lazy || late.size < 3 || late.size < jobs.length / 4) {
      const keep = new Map([...memo.map.at].filter(([k]) => on.has(k) && !fresh.some((j) => j.key === k))), [m, bad] = quick(() => all(pass(N, fresh, at, keep, memo.map)), lazy && late.size > 2);
      if (draft || lazy && late.size > 2) return done(m, [...late].filter((k) => on.has(k) && (bad.some((j) => j.key === k) || !fresh.some((j) => j.key === k))));
      const todo = jobs.filter((j) => bad.includes(j) || (memo.todo || []).includes(j.key) && !fresh.includes(j)); return done(todo.length ? all(makeRoom(N, jobs, at, m, todo)) : m, []);
    }
  }
  if (draft || lazy) { const [m, bad] = quick(() => all(pass(N, jobs, at)), true); return done(m, bad.map((j) => j.key)); }
  return done(all(solve(N, jobs, at)), []);
}
const all = (g) => { for (;;) { const q = g.next(); if (q.done) return q.value; } }, quick = (fn, on) => { const was = draft; draft = was || on; try { return fn(); } finally { draft = was; } };
// akinek nem jutott szabad hely, az a következő körben az elsők közt választ; ha két körön át nem javul, már csak az útban lévők mozdulnak
function* solve(N, jobs, at) {
  let best = null, order = jobs; for (let k = 0, idle = 0; k < 8 && idle < 2; k++) { const [m, bad] = yield* pass(N, order, at); if (!best || bad.length < best.bad.length) { best = Object.assign(m, { bad }); idle = 0; } else idle++; if (!bad.length) break; order = [...bad, ...order.filter((j) => !bad.includes(j))]; }
  return best.bad.length ? yield* makeRoom(N, jobs, at, best, best.bad) : best;
}
// a vázlatból: előbb csak az útban lévők mozdulnak, és ha az kevés, akkor mindenki új helyet kap
function* improve({ N, jobs, at, map, todo }) { const l = jobs.filter((j) => todo.includes(j.key)), m = yield* makeRoom(N, jobs, at, map, l); return m.left ? yield* solve(N, jobs, at) : m; }
// legfeljebb ms ideig dolgozik a végleges helyeken; true, ha elkészült, és a vezetékek új helyet kaptak
export function settleStep(ms) {
  if (!unsettled()) return false; if (!work || work.memo !== memo) work = { memo, gen: improve(memo) }; const t = performance.now(), was = draft; draft = false;
  try { do { const q = work.gen.next(); if (q.done) { memo = Object.assign({}, memo, { map: q.value, todo: [] }); work = null; return true; } } while (performance.now() - t < ms); } finally { draft = was; } return false;
}
// Egy csatorna került fel, mozdult vagy változott a hossza: akit ez nem érint, az a helyén marad, és aki végig a mozgatott csatornában fut, az vele együtt tolódik.
const ends = (j, at) => JSON.stringify([j.r, at(j.q.a), at(j.q.b)]);
function carry(N, jobs, at) {
  const old = memo.map, map = new Map(), by = new Map(N.ducts.map((D) => [D.id, D])), moved = [], used = new Map(N.ducts.map((D) => [D, []])); map.at = new Map(); const mod = (v) => Math.abs(v - Math.round(v / PITCH) * PITCH) < 0.01;
  // mennyivel tolódott a csatorna (mm), vagy null, ha más lett
  const shift = new Map(memo.N.ducts.map((D) => { const E = by.get(D.id); if (!E || E.hor !== D.hor || !E.b || !D.b || E.b.k !== D.b.k) return [D.id, null]; const a = E.lo - D.lo, b = E.hi - D.hi, u = Math.abs(a - b) < 0.01 ? a : 0; return [D.id, { d: D.hor ? [u, E.c - D.c] : [E.c - D.c, u], lo: Math.abs(a - u) < 0.01, hi: Math.abs(b - u) < 0.01, comb: mod(a - u), E, u }]; }));
  const side = (x, d, pin, now, k) => { const q = shift.get(d.D.id); if (d.end ? !(d.end < 0 ? q.lo : q.hi) : !q.comb) return false; return pin ? !!now && (d.end || 0) === (now.end || 0) && (d.side || 0) === (now.side || 0) && (!!d.end || Math.abs(d.u + q.u - now.u) < 0.01) : !now; };
  for (const j of jobs) {
    const o = old.at.get(j.key), was = old.get(j.key); if (!o || o.ends !== ends(j, at)) continue; const l = runsOf(N, j.clips, at(j.q.a), at(j.q.b)); if (!was) { if (!l.some((x) => x.way)) map.at.set(j.key, { jk: j.jk, r: j.r, ends: o.ends, boxes: N.ducts.map(() => []) }); continue; } if (l.length !== was.length) continue;
    let go = false; const out = l.map((x, i) => {
      const w = was[i]; if (!x.way || !w.way) return x.way || w.way ? null : x; if (x.way.length !== w.way.length || x.way.some((D, k) => D.id !== w.way[k].id)) return null; const q = w.way.map((D) => shift.get(D.id)); if (q.some((v) => !v || v.d[0] !== q[0].d[0] || v.d[1] !== q[0].d[1])) return null;
      if (!side(w, w.a, w.pinA, x.a) || !side(w, w.b, w.pinB, x.b)) return null; const [dx, dy] = q[0].d, mv = (p) => [p[0] + dx, p[1] + dy, p[2]], raw = w.raw.map(mv); if (dx || dy) go = true;
      // a rövidebb lett csatornából nem lóghat ki
      if (q.some((v) => !v.lo || !v.hi) && raw.slice(1, -1).some((p) => !x.way.some((D) => far(D, p[0], p[1]) <= 0.01))) return null;
      // ahol kilép, oda most másik csatorna került
      if ([raw[0], raw[raw.length - 1]].some((p) => N.ducts.some((D) => { const v = shift.get(D.id); return (!v || v.d[0] !== dx || v.d[1] !== dy || !v.lo || !v.hi) && !x.way.includes(D) && D.b === x.way[0].b && far(D, p[0], p[1]) <= 0; }))) return null;
      const door = (d) => Object.assign({}, d, { D: by.get(d.D.id) }, d.end ? {} : { u: d.u + shift.get(d.D.id).u }); return { way: x.way, i0: x.i0, i1: x.i1, a: door(w.a), b: door(w.b), raw, pts: w.pts.map(mv), pinA: w.pinA, pinB: w.pinB };
    }); if (out.some((x) => !x)) continue;
    const boxes = N.ducts.map(() => []); for (const x of out) if (x.way) occupy(N, x.way[0].b, x.raw, j.r + 0.25, (D, v) => boxes[N.ducts.indexOf(D)].push(v)); const put = () => { map.set(j.key, out); map.at.set(j.key, { jk: j.jk, r: j.r, ends: o.ends, boxes }); boxes.forEach((v, i) => used.get(N.ducts[i]).push(...v)); }; if (go) moved.push([boxes, put]); else put();
  }
  const still = new Map([...used].map(([D, v]) => [D, v.slice()])); for (const [boxes, put] of moved) if (!boxes.some((l, i) => l.some((a) => clash(a, still.get(N.ducts[i]), 0) > 0))) put();
  return map;
}
// Zsúfolt csatorna: a hely nélkül maradt kábelek (bad) elsőként választanak, és csak azok keresnek új helyet, akiknek az útjába kerültek.
const hits = (p, q) => p.boxes.some((l, i) => l.some((a) => clash(a, q.boxes[i], 0) > 0));
function* makeRoom(N, jobs, at, map, bad) {
  let best = { map, n: bad.length }; const moved = new Set();
  for (let k = 0; k < 14 && bad.length; k++) {
    for (const j of bad) moved.add(j); const mine = bad.map((j) => map.at.get(j.key)), push = jobs.filter((j) => !bad.includes(j) && mine.some((o) => hits(o, map.at.get(j.key)))), out = new Set([...bad, ...push]);
    const keep = new Map([...map.at].filter(([q]) => ![...out].some((j) => j.key === q))), [m, left] = yield* pass(N, [...bad, ...push], at, keep, map); map = m; bad = left; if (left.length < best.n) best = { map: m, n: left.length };
  }
  best.map.left = best.n; return best.map;
}
// keep: a helyükön maradó menetek (kulcs → { jk, boxes }), was: a korábbi eredmény, ahonnan valók
function* pass(N, order, at, keep, was) {
  const used = new Map(N.ducts.map((D) => [D, []])), map = new Map(), bad = []; map.at = keep || new Map(); for (const [k, o] of map.at) { if (was.has(k)) map.set(k, was.get(k)); o.boxes.forEach((l, i) => used.get(N.ducts[i]).push(...l)); }
  for (const j of order) {
    const A = at(j.q.a), B = at(j.q.b), l = runsOf(N, j.clips, A, B), n0 = N.ducts.map((D) => used.get(D).length), save = () => map.at.set(j.key, { jk: j.jk, r: j.r, ends: ends(j, at), boxes: N.ducts.map((D, i) => used.get(D).slice(n0[i])) }); if (!l.some((x) => x.way)) { save(); continue; }
    const mid = (x, e) => { if (x.p) return { x: x.p[0], y: x.p[1] }; const D = x.way[e ? x.way.length - 1 : 0]; const [px, py] = xy(D, (D.lo + D.hi) / 2, 0); return { x: px, y: py }; };
    let last = A; map.set(j.key, l.map((x, i) => { if (!x.way) { last = mid(x); return x; } const s = lay(N, x, last, l[i + 1] ? mid(l[i + 1], 0) : B, j.r, used); if (s.bad && !bad.includes(j)) bad.push(j); const e = s.pts[s.pts.length - 1]; last = { x: e[0], y: e[1] }; return { way: x.way, i0: x.i0, i1: x.i1, a: s.a, b: s.b, raw: s.pts, pts: round(s.pts, 7), pinA: !!x.a, pinB: !!x.b }; })); save(); yield;
  }
  return [map, bad];
}

// Húzás: clips = a szakasz bilincsei a húzás előtt, g = { n: ennyi bilincs van a megfogott hely előtt, clip: a megfogott bilincs vagy undefined, run: a megfogott menet (ductPlan) vagy null, end: 0 | 1 }.
// → az új bilincsek, vagy null, ha itt nincs szó csatornáról
export function dragDuct(doc, clips, plan, g, x, y) {
  const { ducts, net } = network(doc); let run = g.run, end = g.end; const ps = [x, y], pre = run && ducts.filter((D) => run.way.some((E) => E.id === D.id)), D = ductAt(ducts, x, y, 14, null);
  if (!run) {
    if (!D || !D.b) return null;
    // a kilépés tövében fogta meg: a szomszéd menet ajtaját húzza, ha ugyanannál a csatornánál marad
    const C = g.clip; for (const [k, e] of [[(C === undefined ? g.n : C) - 1, 1], [C === undefined ? g.n : C + 1, 0]]) { const q = plan && plan.find((m) => m.way && m[e ? 'i1' : 'i0'] === k); if (q && q.way[e ? q.way.length - 1 : 0].id === D.id) { run = q; end = e; if (C !== undefined) clips = clips.filter((_, i) => i !== C); if (C < q.i0) run = { ...q, i0: q.i0 - 1, i1: q.i1 - 1 }; break; } }
    if (!run) { const l = clips.slice(); l.splice(g.clip === undefined ? g.n : g.clip, g.clip === undefined ? 0 : 1, centre(D, uv(D, x, y)[0])); return l; }
  }
  const way = run.way.map((E) => ducts.find((q) => q.id === E.id)).filter(Boolean), head = clips.slice(0, run.i0), tail = clips.slice(run.i1 + 1); let T = D;
  if (!T) { let d = 45; for (const E of way) { const q = far(E, x, y); if (q < d) { d = q; T = E; } } }
  if (!T) return [...head, ps, ...tail]; if (!end) way.reverse();
  const k = way.indexOf(T); if (k >= 0) way.length = k + 1; else { const w = way.length ? walk(net, way[way.length - 1], T, uv(way[way.length - 1], x, y)[0]) : [T]; if (!w) return [...head, ...clips.slice(run.i0, run.i1 + 1), ...tail]; way.push(...w.slice(1)); }
  const other = end ? run.a : run.b, keep = other && (end ? run.pinA : run.pinB) ? [clips[end ? run.i0 : run.i1]] : [], l = [...keep, ...way.map((E) => centre(E, E === T ? uv(E, x, y)[0] : (E.lo + E.hi) / 2)), pinAt(T, x, y)]; if (!end) l.reverse(); return [...head, ...l, ...tail];
}
// Hurkok kivétele egy kábelből, miután kézzel vagy a T-vel átrendeződött: ami miatt a vezeték visszafordulna, önmagát keresztezné, egy résen ki-be járna vagy
// egymásba érő csatornák közt kijönne és visszabújna, az a régi bilincs kiesik. keep: ezek a pontok maradnak (amit most húztak oda). → true, ha változott
const crossing = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
export function flaws(q, l, net = memo.N.net) {
  const lead = (p) => [p.x + p.dir[0] * 25, p.y + p.dir[1] * 25], P = []; let n = 0, len = 0, last = null;
  for (const p of [[q.a.x, q.a.y], lead(q.a), ...l.flatMap((x) => x.way ? x.raw : [x.p]), lead(q.b), [q.b.x, q.b.y]]) { const e = P[P.length - 1], s = e ? Math.hypot(p[0] - e[0], p[1] - e[1]) : 9; if (s > 3) { P.push(p); len += e ? s : 0; } }
  for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], c = P[i + 1]; if (c) { const x = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]); if (x < -0.9 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1])) n++; } for (let j = i + 2; j < P.length; j++) if (crossing(a, b, P[j - 1], P[j])) n++; }
  for (const x of l) if (x.way) { if (last && walk(net, last, x.way[0], 0)) n++; last = x.way[x.way.length - 1]; }
  return { n, len };
}
export function unloop(doc, c, keep) { const was = draft; draft = true; try { return trim(doc, c, keep || []); } finally { draft = was; } }      // a próbák alatt a többi kábel a helyén marad
function trim(doc, c, keep) {
  let any = false; if (!memo.radius || !c.clips.length) return false; const kept = (p) => keep.some((k) => k[0] === p[0] && k[1] === p[1]);
  const rate = () => { const plan = ductPlan(doc, memo.radius); let n = 0, len = 0, duct = false; for (const q of parts(doc, c)) { const l = plan && plan.get(q.key); if (!l) continue; duct = true; const f = flaws(q, l); n += f.n; len += f.len; } return { n: duct ? n : 0, len }; };
  for (let round = 0; round < 3; round++) {
    const was = c.clips, f = rate(); if (!f.n) break; let best = null;
    for (let i = 0; i < was.length; i++) for (let j = i, pay = 0; j < was.length && j < i + 8 && !kept(was[j]); j++) { pay += ductAt(memo.N.ducts, was[j][0], was[j][1]) ? 300 : 5; c.clips = [...was.slice(0, i), ...was.slice(j + 1)]; const g = rate(), s = g.n * 1000 + g.len + pay; if (g.n < f.n && (!best || s < best.s)) best = { s, clips: c.clips }; }
    c.clips = best ? best.clips : was; if (!best) break; any = true;
  }
  return any;
}
// rendezéskor: a nyomvonal bilincsei, a csatornába esők helyett csatornánként egy
export function throughDucts(doc) { const ducts = ductsOf(doc); return ducts.length ? { at: (x, y) => ductAt(ducts, x, y), mid: (D, x, y) => centre(D, uv(D, x, y)[0]) } : null; }
// a csatorna mozdul: a benne lévő bilincsek vele mennek
export const clipsIn = (doc, id) => { const D = ductsOf(doc).filter((q) => q.id === id); return D.length ? doc.cables.flatMap((c) => c.clips.map((q, i) => ductAt(D, q[0], q[1]) ? { c, i, p: q } : null).filter(Boolean)) : []; };
