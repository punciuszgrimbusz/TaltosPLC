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

// Szintváltó: két fekvő csatorna közt, amelyeknek kicsit más a magassága, magától átvezető lesz. Az egyik vége a másik végével néz szembe, vagy a másik oldalához ér.
// → { b: a másik, step: { up: a magasabbik, gp: az átvezető függőleges lapja az A végétől (voxel, kifelé), H: a két fenék távolsága, s: a b vége, ha az csatlakozik } } vagy null
const STEP_H = 8.5, STEP_GAP = 6, STEP_OVER = 4;
function stepTo(trays, A, s) {
  if (A.up || A.vert) return null; const d = sideDir(A, s), o = side(A, s, 0, 0, 0); let best = null;
  for (const B of trays) {
    if (B === A || B.up || B.g === undefined) continue; const [u, v, n] = B.from(o); if (Math.abs(n) < 1.5 || Math.abs(n) > STEP_H) continue; const up = n > 0 ? A : B, offer = (gap, gp, more) => { if (gap < -STEP_OVER || gap > STEP_GAP) return; const c = Math.abs(gap) + Math.abs(n) / 4; if (!best || c < best.c) best = { c, b: B, step: Object.assign({ up, gp, gap, H: Math.abs(n) }, more) }; };
    // végével szemben: az átvezető a magasabbik végénél van
    for (const t of B.open) { const e = sideDir(B, t); if (dot(d, e) !== -1) continue; const q = axis(t) ? u : v, r = axis(t) ? v : u, gap = sign(t) * r - B.L; if (Math.abs(q) > 2.5) continue; offer(gap, up === A ? 0 : gap, { s: t }); }
    // az oldalához: a magasabbikból a másik belső falánál ereszkedik le, az alacsonyabbikból a másik oldala előtt megy fel
    const k = dot(d, B.V); if (B.long && Math.abs(k) === 1 && Math.abs(u) <= B.L - 3) { const gap = -k * v - 4; offer(gap, up === A ? Math.max(0, gap + 1) : gap); }
  }
  return best && { b: best.b, step: best.step };
}

let count = 0;
// Két csatorna találkozása: az egyik nyitott vége előtt (0,5–6 voxelen belül) a másik belseje van. Az egymásba csúsztatottakat előbb a merge.js bontja fel.
export function buildNet(elems) {
  const trays = split(elems.filter(isTray)), joins = [], free = new Map(); trays.forEach((T) => { T.i = T.g = ++count; T.joins = []; T.skirt = [0, 0, 0, 0]; T.O1 = T.to(0, 0, 0)[1] * 16; });
  for (const A of trays) for (const s of A.open) {
    const d = sideDir(A, s); let hit = null;
    for (let k = 1; k <= 12 && !hit; k++) for (const B of trays) {
      if (B === A || hit || !A.up && !B.up && Math.abs(A.O1 - B.O1) > 1.5 || !inside(B, side(A, s, k / 2, 0, 0.4), A.vert ? 5.2 : B.vert ? 2.6 : 0.5)) continue; const g = k / 2, along = dot(d, B.N), end = B.long && Math.abs(dot(d, B.U)) === 1;
      if (g <= 2.6 || along === -1 && B.up || end) hit = B;
    }
    if (!hit) { const q = stepTo(trays, A, s); if (!q) free.set(A.i + ':' + s, true); else if (!joins.some((j) => j.a === q.b && j.b === A)) { const j = Object.assign({ a: A, s, d }, q); j.p = side(A, s, 0, 0, 0.4); joins.push(j); A.joins.push(j); q.b.joins.push(j); const z = q.step, low = z.up === A ? q.b : A, k = low === A ? s : z.s; if (k !== undefined) low.skirt[k] = Math.max(0, Math.ceil((z.H + 1 - low.wall) / 1.5) - z.gap + 0.3); } continue; } const B = hit; if (joins.some((j) => j.a === B && j.b === A && B.open.includes(j.s) && inside(A, side(B, j.s, 0, 0, 0.4), 6))) continue;
    const j = { a: A, b: B, s, d }; j.p = side(A, s, 0, 0, 0.4); joins.push(j); A.joins.push(j); B.joins.push(j);
  }
  for (const j of joins) if (j.step && j.step.s !== undefined) free.delete(j.b.i + ':' + j.step.s);
  // a másik fél vége is foglalt, ha ott ugyanaz a találkozás van, vagy ha a csatlakozó csatorna éppen azt a véget zárja le
  for (const j of joins) { if (j.step) continue; const B = j.b, u = B.from(j.p)[0]; for (const s of B.open) if (dist(side(B, s, 0, 0, 0.4), j.p) < 0.4 || B.long && Math.abs(dot(j.d, B.N)) === 1 && sign(s) * u > B.L - 0.5) free.delete(B.i + ':' + s); }
  // sarok: ahová a másik csatorna éppen a végénél fut be oldalról, az a vég zárt
  for (const j of joins) { const B = j.b, u = B.from(j.p)[0]; j.cap = []; if (j.step) continue; if (B.long && Math.abs(dot(j.d, B.V)) === 1 && dot(j.a.N, B.N) === 1) for (const s of B.open) if (sign(s) * u > B.L - 5.5 && !joins.some((o) => o !== j && (o.a === B && o.s === s || o.b === B && dist(o.p, side(B, s, 0, 0, 0.4)) < 0.6))) { free.delete(B.i + ':' + s); j.cap.push(s); } }
  for (let k = 0; k < trays.length; k++) for (const j of joins) j.a.g = j.b.g = Math.min(j.a.g, j.b.g);
  return { trays, joins, free };
}
// Ami az előző hálózatból változatlan maradt (egy összefüggő csatornarendszer minden darabja ugyanott van), az a régi objektumaival megy tovább: így a benne futó
// kábelek útját nem kell újraszámolni, ha máshol változott valami
export function carryOn(net, old) {
  const by = new Map(); for (const T of net.trays) { if (!by.has(T.g)) by.set(T.g, []); by.get(T.g).push(T); }
  net.parts = new Map(); const seat = (e) => JSON.stringify([e.id, e.x, e.z, e.rot, e.p]); for (const l of by.values()) net.parts.set(l.map((T) => seat(T.e) + T.src.map((e) => e.id)).sort().join(), l);
  if (!old || !old.parts) return net; const out = new Set(), back = [];
  for (const [k, l] of net.parts) { const q = old.parts.get(k); if (!q || !q.every((T) => T.src.every((e) => l.some((o) => o.src.includes(e))))) continue; for (const T of l) out.add(T); back.push(...q); net.parts.set(k, q); }
  if (!back.length) return net; const num = new Set(back.map((T) => String(T.i)));
  net.trays = net.trays.filter((T) => !out.has(T)).concat(back); net.joins = [...new Set(net.trays.flatMap((T) => T.joins))];
  const gone = new Set([...out].map((T) => String(T.i))); for (const k of [...net.free.keys()]) if (gone.has(k.split(':')[0])) net.free.delete(k); for (const [k, v] of old.free) if (num.has(k.split(':')[0])) net.free.set(k, v); return net;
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
  // a szintváltó hézagában
  if (!w[3]) for (const j of net.joins) if (j.step) { const { a, b, s } = j, h = w[2] || 0; if (Math.min(Math.abs(h - a.e.p.h), Math.abs(h - b.e.p.h)) > 0.03) continue; const [u, v] = a.from([w[0], 0, w[1]]), x = (axis(s) ? v : u) * sign(s) - a.L; if (x > 0 && x <= Math.max(0, j.step.gap) + 0.5 && Math.abs(axis(s) ? u : v) <= 4) return a; }
  return null;
}
// a legközelebbi alacsony, fekvő csatorna a padló e pontjához: { T, d: a testétől mért távolság (m), w: a pont a csatornába húzva }, legfeljebb lim-en belül
export function nearTray(net, x, z, lim) {
  let best = null; for (const T of net.trays) { if (T.up || T.y0 > 0.5) continue; const [u, v] = T.from([x, T.y0, z]), W = T.long ? 4 : T.L, d = Math.hypot(Math.max(0, Math.abs(u) - T.L), Math.max(0, Math.abs(v) - W)) / 16; if (d > lim || best && d >= best.d) continue; const p = T.to(clamp(u, -T.L, T.L), T.long ? clamp(v, -2, 2) : 0, 0); best = { T, d, w: T.e.p.h ? [p[0], p[2], T.e.p.h] : [p[0], p[2]] }; }
  return best;
}
// a töréspont a csatornája közepére húzva
export const centred = (T, w) => { if (T.up) return w; const [u] = T.from([w[0], T.y0, w[1]]), p = T.to(T.long ? u : 0, 0, 0); return w[2] ? [p[0], p[2], w[2]] : [p[0], p[2]]; };
// mekkora az út a csatornákban két töréspont közt (m)
export function along(net, A, a, B, b) { if (A === B) return dist(a, b); const q = reach(net, A, a).get(B); return q ? q.c + dist(q.at, b) : Infinity; }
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
// Ahol oldalról egy másik csatorna csatlakozik, ott nem lehet kilépni: a hely a csatlakozás mellé csúszik; null, ha ezen az oldalon nincs szabad hely
function sideAt(T, g, u, r = 0.4) {
  const lim = T.L - 1.5, top = lim - T.skirt[0], low = -lim + T.skirt[2], gaps = T.joins.filter((j) => j.b === T && dot(j.d, T.V) === -g).map((j) => T.from(j.p)[0]), ok = (v) => v <= top && v >= low && gaps.every((q) => Math.abs(v - q) >= 4.2 + r - 1e-6); let best = null;
  for (const v of [clamp(u, low, top), ...gaps.flatMap((q) => [q - 4.2 - r, q + 4.2 + r])]) if (ok(v) && (best === null || Math.abs(v - u) < Math.abs(best - u) - 1e-9)) best = v; return best;
}
const doorOut = (d) => { const { T } = d; if (d.k === 'end') return side(T, d.s, 1.2, 0, 1); if (d.k === 'oldal') return T.to(d.u, d.g * 4.5, T.wall + 0.4); return T.to(d.u, 0, T.wall + 1); };
function door(net, T0, w, t, avoid, pin) {
  const [u0, v0] = uvOf(T0, w);
  if (pin) { for (const s of T0.open) if (net.free.has(T0.i + ':' + s) && (axis(s) ? v0 : u0) * sign(s) > T0.L - 1.05) return { T: T0, k: 'end', s, via: [], key: `${T0.i}:${s}` }; 
    // oldalt ott lép ki, ahová a bilincset tették, de azon az oldalon, amerre a folytatása van
    if (T0.long && !T0.lid && Math.abs(v0) > EDGE) { const o = T0.from(t)[1], g = Math.abs(o) > 4 ? Math.sign(o) : Math.sign(v0), u = sideAt(T0, g, u0); if (u !== null) return { T: T0, k: 'oldal', g, u, via: [], key: `${T0.i}:p${g}` }; }
  }
  let best = null; const offer = (T, q, d, at, extra) => { d.key = `${T.i}:${d.k === 'end' ? d.s : d.k === 'elol' ? 'n' : 'p' + d.g}`; const c = 0.4 * (q.c + dist(q.at, at)) + dist(doorOut(d), t) + extra + (d.key === avoid ? 1.5 : 0); if (!best || c < best.c - 1e-9) best = Object.assign(d, { c, via: q.via }); };
  for (const [T, q] of reach(net, T0, w)) {
    for (const s of T.open) if (net.free.has(T.i + ':' + s)) { const e = side(T, s, 0, 0, 0.4), back = dot(sideDir(T, s), [0, 1, 2].map((k) => t[k] - e[k])) < -0.3; offer(T, q, { T, k: 'end', s }, e, back ? 1.2 : 0); }
    if (!T.long || T.lid) continue; const u = clamp(T.from(t)[0], -T.L + 1, T.L - 1);
    if (T.up) offer(T, q, { T, k: 'elol', u }, T.to(u, 0, 0.4), T.from(t)[2] < 0 ? 2.5 : 0.8); else for (const g of [1, -1]) { const w = sideAt(T, g, u); if (w !== null) offer(T, q, { T, k: 'oldal', g, u: w }, T.to(w, 0, 0.4), 0.8); }
  }
  return best || { T: T0, k: 'fel', u: u0, v: clamp(v0, -INNER + 0.3, INNER - 0.3), via: [], key: '' };
}
// egyetlen töréspont csak az egyik ajtót jelölheti ki (azt, amelyikkel rövidebb az út), különben a kábel ugyanott menne be és ki
function doors(net, A, B, from, to, avoid) {
  const a = door(net, A.t, A.w, from, avoid, true); if (A !== B) return [a, door(net, B.t, B.w, to, a.key, true)]; const b = door(net, B.t, B.w, to, '', true); if (a.key !== b.key || a.k === 'fel') return [a, b];
  const a2 = door(net, A.t, A.w, from, b.key), b2 = door(net, B.t, B.w, to, a.key), c = (x, y) => dist(doorOut(x), from) + dist(doorOut(y), to); return c(a2, b) < c(a, b2) ? [a2, b] : [a, b2];
}
// stops: a menet töréspontjai [{ t: csatorna, w: világ }], from / to: a menet előtti és utáni pont (világ), avoid: az előző menet ajtaja
export function trace(net, stops, from, to, avoid) {
  const A = stops[0], B = stops[stops.length - 1], [a, b] = doors(net, A, B, from, to, avoid || ''); let via = [...a.via].reverse();
  for (let i = 1; i < stops.length; i++) if (stops[i].t !== stops[i - 1].t) { const q = reach(net, stops[i - 1].t, stops[i - 1].w).get(stops[i].t); if (q) via.push(...q.via); } via.push(...b.via);
  // ugyanazon a találkozáson oda-vissza nem megy
  const out = []; for (const j of via) if (out[out.length - 1] === j) out.pop(); else out.push(j); let T = a.T; const path = [T]; for (const j of out) path.push(T = j.a === T ? j.b : j.a); return { T0: a.T, via: out, path, a, b, g: a.T.g };
}
export const joined = (A, B) => A.g === B.g;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], add3 = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub3 = (a, b) => add3(a, b, -1);
const uAt = (T, p) => clamp(T.from(p)[0], -T.L, T.L);
// Az a hely, ahol a kábelek sorrendje számít: egy hosszú csatorna, két idom találkozása vagy egy idom nyitott vége. { key, T, D: a menetirány, C: a sáv tengelye, p }
const laneT = (T) => ({ key: 'T' + T.i, T, D: T.U, C: T.V, p: T.to(0, 0, 0.4) }), laneS = (T, s, key) => ({ key, T, D: sideDir(T, s), C: axis(s) ? T.U : T.V, p: side(T, s, 0, 0, 0.4) });
const doorKey = (D) => 'E' + D.T.i + ':' + D.s;
function spaces(q) {
  const out = []; q.path.forEach((T, i) => { if (T.long) { const u = [i ? uAt(T, q.via[i - 1].p) : D0(q.a), i < q.via.length ? uAt(T, q.via[i].p) : D0(q.b)].sort((a, b) => a - b); out.push(Object.assign(laneT(T), { lo: u[0], hi: u[1] })); } });
  q.via.forEach((j, i) => { if (!j.a.long && !(j.b.long && Math.abs(dot(j.d, j.b.U)) === 1)) out.push(Object.assign(laneS(j.a, j.s, 'J' + j.a.i + ':' + j.s), { lo: 0, hi: 0 })); }); for (const D of [q.a, q.b]) if (D.k === 'end' && !D.T.long) out.push(Object.assign(laneS(D.T, D.s, doorKey(D)), { lo: 0, hi: 0 })); return out;
}
const D0 = (D) => (D.k === 'end' ? sign(D.s) * D.T.L : D.u);
// ---- két kábel sorrendje. A közös útjukon végig ugyanaz marad az egyik bal oldalán a másik; hogy melyik, azt a közös út két vége dönti el: amelyik ott előbb válik ki
// balra, az fut bal oldalt. Ha a két vége mást kíván, a kettő egyszer keresztezi egymást, lehetőleg ott, ahol az egyik oldalról úgyis a többi fölött lép be ----
const outOf = (j, T) => (j.a === T ? j.d : j.d.map((v) => -v)), sgn = (v, e) => (Math.abs(v) <= (e || 0.01) ? 0 : Math.sign(v));
// hol és merre hagyja el a T csatornát: egy találkozásnál (j) vagy egy ajtón; u: hol a hossza mentén, s: merre keresztben, d: világirány
function leave(T, x) { if (x.k === undefined) { const d = outOf(x, T); return { u: T.long ? uAt(T, x.p) + dot(d, T.U) : 0, s: dot(d, T.V), d }; } if (x.k === 'end') { const d = sideDir(T, x.s); return { u: T.long ? sign(x.s) * (T.L + 1) : 0, s: 0, d, to: x.to, key: x.s }; } return { u: x.u0 === undefined ? x.u : x.u0, s: x.g || 0, d: x.g ? T.V.map((v) => v * x.g) : T.N, weak: true, to: x.to }; }
const beyond = (X, Y, left) => (X.to && Y.to ? sgn(dot(sub3(X.to, Y.to), left), 0.06) : 0);
// +1, ha X van balra: a hosszú csatornában g irányba haladva
function alongT(T, g, X, Y) { const left = cross(T.N, T.U.map((v) => v * g)), L = dot(left, T.V), k = g * (X.u - Y.u); if (Math.abs(k) < 0.3) return X.s !== Y.s ? sgn((X.s - Y.s) * L) : X.key !== undefined && X.key === Y.key ? beyond(X, Y, left) : 0; return k < 0 ? X.s * L : -Y.s * L; }
// a közös út vége a T csatornában, amelybe d irányból, a p helyen jöttek; M: az előző csatorna síkja. → [melyik oldal, merre mennek tovább a T hossza mentén]
function split2(T, d, p, M, X, Y) {
  const left = cross(M, d); if (!T.long) { const k = sgn(dot(left, X.d) - dot(left, Y.d)); return [k || (X.key !== undefined && X.key === Y.key ? beyond(X, Y, cross(T.N, X.d)) : 0), 0]; }
  const g = dot(d, T.U); if (Math.abs(g) === 1) return [alongT(T, g, X, Y), g]; const u = uAt(T, p), x = sgn(X.u - u, 0.3), y = sgn(Y.u - u, 0.3); return x === y && x ? [alongT(T, x, X, Y), x] : [sgn(dot(left, T.U) * (x - y)), 0];
}
function shared(x, y) {
  const out = [], P = x.path, Q = y.path, eq = (i, k) => x.via[i] && x.via[i] === y.via[k];
  for (let i = 0; i < P.length; i++) for (let k = 0; k < Q.length; k++) {
    if (P[i] !== Q[k] || i && (eq(i - 1, k - 1) || eq(i - 1, k))) continue; let g = eq(i, k) ? 1 : eq(i, k - 1) ? -1 : 1, n = 0; while (eq(i + n, g > 0 ? k + n : k - n - 1)) n++;
    const T = P[i], E = P[i + n], k1 = k + g * n; let X0 = leave(T, i ? x.via[i - 1] : x.a), X1 = leave(E, x.via[i + n] || x.b);
    let Y0 = leave(T, g > 0 ? (k ? y.via[k - 1] : y.a) : y.via[k] || y.b), Y1 = leave(E, g > 0 ? y.via[k1] || y.b : k1 ? y.via[k1 - 1] : y.a); const trays = P.slice(i, i + n + 1), joins = x.via.slice(i, i + n), dirs = new Map(); let e0 = 0, e1 = 0, g0 = 0, g1 = 0;
    if (n) {
      const j0 = joins[0], j1 = joins[n - 1]; [e1, g1] = split2(E, outOf(j1, P[i + n - 1]), j1.p, P[i + n - 1].N, X1, Y1); [e0, g0] = split2(T, outOf(j0, P[i + 1]), j0.p, P[i + 1].N, X0, Y0); e0 = -e0; if (T.long) dirs.set('T' + T.i, -g0); if (E.long) dirs.set('T' + E.i, g1);
      for (let m = 1; m < n; m++) if (trays[m].long) { const B = trays[m], f = joins[m - 1], h = joins[m], o = dot(outOf(f, trays[m - 1]), B.U); dirs.set('T' + B.i, o || sgn(uAt(B, h.p) - uAt(B, f.p), 0.05)); } joins.forEach((j, m) => dirs.set('J' + j.a.i + ':' + j.s, outOf(j, trays[m])));
    } else if (T.long) { const lo = (A, B) => (A.u <= B.u ? [A, B] : [B, A]), [xl, xh] = lo(X0, X1), [yl, yh] = lo(Y0, Y1); X0 = xl; X1 = xh; Y0 = yl; Y1 = yh; e0 = -alongT(T, -1, xl, yl); e1 = alongT(T, 1, xh, yh); dirs.set('T' + T.i, 1); } else { const two = [X0, X1], c = two.find((A) => A.key !== undefined && (A.key === Y0.key || A.key === Y1.key)); if (!c) continue; const o = (A, B) => (A.key === c.key ? B : A), d = c.d.map((v) => -v), yc = Y0.key === c.key ? Y0 : Y1; e0 = -beyond(c, yc, cross(T.N, c.d)); [e1] = split2(T, d, null, T.N, o(X0, X1), o(Y0, Y1)); dirs.set('E' + T.i + ':' + c.key, d); }
    if (n) { if (!T.long && X0.key !== undefined && X0.key === Y0.key) dirs.set('E' + T.i + ':' + X0.key, X0.d.map((v) => -v)); if (!E.long && X1.key !== undefined && X1.key === Y1.key) dirs.set('E' + E.i + ':' + X1.key, X1.d); }
    const soft = (A, B) => !!(A.weak || B.weak); out.push({ side: !e0 ? e1 : !e1 || e0 === e1 ? e0 : soft(X0, Y0) && !soft(X1, Y1) ? e1 : e0, dirs });
  }
  return out;
}
// a kettő sorrendje az S helyen a sáv tengelye mentén: pozitív, ha x van hátrébb
const pairs = new WeakMap();      // menetpáronként a közös útjuk; a menetek változáskor cserélődnek
function rank(x, y, S) {
  const turn = x.no > y.no; if (turn) [x, y] = [y, x]; let M = pairs.get(x); if (!M) pairs.set(x, M = new WeakMap()); let l = M.get(y); if (!l) M.set(y, l = shared(x, y)); for (const o of l) { const g = o.dirs.get(S.key); if (g === undefined) continue; const d = typeof g === 'number' ? S.T.U.map((v) => v * g) : g; return [o, o.side * sgn(dot(cross(S.T.N, d), S.C)) * (turn ? -1 : 1)]; } return null;
}
// A menetek helye a csatornákban: egymás mellett, a sorrendet a kanyarok és a kilépések adják, így a kábelek nem keresztezik egymást fölöslegesen; ha nem férnek, több rétegben.
// runs: [{ r: sugár (voxel), ... }] → mindegyik kap: at (hely → sáv), n (magasság), pts (a kész vonal)
const GAP = 0.05, WIDE = INNER * 2 - 0.3;
// draft: húzás közben elég az első elrendezés, a legjobbat az elengedés után keresi meg
export function slots(runs, draft) {
  const by = new Map(); for (const q of runs) { if (!by.has(q.g)) by.set(q.g, []); by.get(q.g).push(q); }
  for (const l of by.values()) {
    const sig = l.map((q) => q.no = q.no || ++serial).join(); if ((l[0].sig === sig || draft && l[0].sig === '~' + sig) && l.every((q) => q.pts)) continue;
    // az egymás mellett, ugyanott kilépők helyet adnak egymásnak
    const out = new Map(); for (const q of l) for (const D of [q.a, q.b]) if (D.k === 'oldal' || D.k === 'elol') { const k = D.T.i + D.k + (D.g || ''); if (!out.has(k)) out.set(k, []); if (D.u0 === undefined) D.u0 = D.u; out.get(k).push([D, q.r]); }
    for (const m of out.values()) { m.sort((x, y) => x[0].u0 - y[0].u0); const L = m[0][0].T.L - 0.4; let at = -Infinity; for (const [D, r] of m) { D.u = Math.max(D.u0, at + r + GAP); at = D.u + r; } at = Infinity; for (const [D, r] of m.slice().reverse()) { D.u = Math.min(D.u, Math.min(at, L) - r - GAP); at = D.u - r; } 
      // a csatlakozó csatornánál a többi mellett marad hely a legközelebbinek
      if (m[0][0].k === 'oldal' && m[0][0].T.joins.length) { const used = []; for (const [D, r] of m) { let best = null; for (let k = 0; k < 60 && best === null; k++) for (const d of k ? [k / 4, -k / 4] : [0]) { const u = sideAt(D.T, D.g, D.u + d, r); if (u !== null && used.every(([v, w]) => Math.abs(u - v) >= r + w + GAP / 2)) { best = u; break; } } if (best !== null) D.u = best; used.push([D.u, r]); } } }
    const places = new Map(), flip = new Set(); for (const q of l) { q.at = new Map(); q.lay = -1; for (const S of spaces(q)) { if (!places.has(S.key)) places.set(S.key, []); places.get(S.key).push([q, S]); } }
    const order = [...places.values()].sort((a, b) => b.length - a.length).map((m) => { const meet = ([, a], [, b]) => a.lo < b.hi + 0.7 && b.lo < a.hi + 0.7, n = m.length, run = m.map(() => []), R = m.map((x, i) => m.map((y, k) => { if (i === k || !meet(x, y)) return 0; const r = rank(x[0], y[0], x[1]); if (!r) return 0; run[i][k] = r[0]; return r[1] * (flip.has(r[0]) ? -1 : 1); })), rest = m.map((x, i) => i), q = [];
      // mindig az következik, amelyik elé a még hátralévők közül a legkevesebb kívánkozik; utána mindegyik oda csúszik, ahol a legkevesebbel kerül szembe
      while (rest.length) { let b = 0, bc = n + 1; rest.forEach((a, i) => { const c = rest.reduce((s, k) => s + (R[a][k] > 0 ? 1 : 0), 0); if (c < bc) { bc = c; b = i; } }); q.push(rest.splice(b, 1)[0]); }
      for (let pass = 0, go = true; go && pass < 4; pass++) { go = false; for (let a = 0; a < n; a++) { const at = q.indexOf(a); q.splice(at, 1); let c = q.reduce((s, k) => s + (R[a][k] > 0 ? 1 : 0), 0), best = 0, bc = c, was = at ? 0 : c; q.forEach((k, i) => { c += (R[a][k] < 0 ? 1 : 0) - (R[a][k] > 0 ? 1 : 0); if (i + 1 === at) was = c; if (c < bc) { bc = c; best = i + 1; } }); if (bc < was) go = true; else best = at; q.splice(best, 0, a); } }
      // akiket itt nem sikerült a kívánt sorrendbe tenni, azok a közös útjukon máshol is így maradnak
      for (let i = 0; i < n; i++) for (let k = i + 1; k < n; k++) if (R[q[i]][q[k]] > 0) { const r = run[q[i]][q[k]]; if (flip.has(r)) flip.delete(r); else flip.add(r); } const o = q.map((i) => m[i]);
      return { o, meet }; });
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
    for (const q of l) { q.n = q.lay * pitch + q.r + 0.02; q.top = (Math.max(...l.map((x) => x.lay)) + 1) * pitch; q.pts = calm(lay(q)); } return hop(l, flip, draft); };
    // ha így két kábel mégis összeér, más rétegekkel is megpróbálja, és a legjobb marad
    let best = null; for (const [m, f] of [[0, false], [1, false], [0, true], [1, true], [2, false], [2, true]]) { const bad = plan(m, f); if (!best || bad < best.bad) best = { bad, m, f }; if (!bad || draft) break; if (l.length > 60) break; } if (best.bad && !draft) plan(best.m, best.f); for (const q of l) { q.sig = (draft ? '~' : '') + sig; const was = q.was, same = was && was.pts.length === q.pts.length && was.pts.every((p, i) => p[0] === q.pts[i][0] && p[1] === q.pts[i][1] && p[2] === q.pts[i][2]); q.ver = same ? was.ver : ++serial; q.was = { pts: q.pts, ver: q.ver }; }
  }
  return runs;
}
let serial = 0;
// a csatornában futó kábel nem fordul vissza: ami a szomszédaihoz képest visszafelé ugrik, az a pont kimarad
function calm(pts) {
  for (let i = 1; i + 1 < pts.length;) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1], u = sub3(b, a), v = sub3(c, b), A = Math.hypot(...u), B = Math.hypot(...v); if (b.in && (A < 1e-4 || B < 1e-4 && i + 2 < pts.length)) { pts.splice(i, 1); i = Math.max(1, i - 1); continue; }
    if (a.in && b.in && c.in && dot(u, v) < -0.3 * A * B) { pts.splice(i, 1); i = Math.max(1, i - 1); } else i++;
  }
  return pts;
}
// ahol két kábel mégis keresztezi egymást, ott a második átlép az első fölött
function hop(l, back, quick) {
  if (back) l = l.slice().reverse();
  const seg = (a, b, c, d) => { const u = sub3(b, a), v = sub3(d, c), w = sub3(a, c), A = dot(u, u), B = dot(u, v), C = dot(v, v), D = dot(u, w), E = dot(v, w), k = A * C - B * B; let s = k > 1e-9 * A * C ? clamp((B * E - C * D) / k, 0, 1) : 0, t = C > 1e-12 ? clamp((B * s + E) / C, 0, 1) : 0; s = A > 1e-12 ? clamp((B * t - D) / A, 0, 1) : 0; return [s, t, Math.hypot(...sub3(add3(a, u, s), add3(c, v, t)))]; };
  for (let i = 1; i < l.length; i++) for (let pass = 0; pass < 3; pass++) {
    const q = l[i], hits = []; q.pts.forEach((b, m) => { const a = q.pts[m - 1]; const N = a && (b.in || a.in); if (!N) return; const len = Math.hypot(...sub3(b, a)); if (len < 0.01 || Math.abs(dot(sub3(b, a), N)) > len * 0.6) return;
      for (let j = 0; j < i; j++) { const o = l[j], R = (o.r + q.r) / 16; for (let k = 1; k < o.pts.length; k++) { const c = o.pts[k - 1], d = o.pts[k]; if (Math.min(a[0], b[0]) - R > Math.max(c[0], d[0]) || Math.max(a[0], b[0]) + R < Math.min(c[0], d[0]) || Math.min(a[2], b[2]) - R > Math.max(c[2], d[2]) || Math.max(a[2], b[2]) + R < Math.min(c[2], d[2]) || Math.min(a[1], b[1]) - R > Math.max(c[1], d[1]) || Math.max(a[1], b[1]) + R < Math.min(c[1], d[1])) continue; const [s, , g] = seg(a, b, c, d); if (g >= R * 0.95) continue; const cd = sub3(d, c), rise = Math.abs(dot(cd, N)) > Math.hypot(...cd) * 0.7;
        // felfelé kilépő kábelt oldalról kerül meg, nem a teteje fölött
        if (rise) { const W = cross(N, sub3(b, a).map((v) => v / len)), x = dot(sub3(add3(c, cd, 0.5), a), W); hits.push({ m, at: s * len, len, N, up: 0, by: x > 0 ? x - R * 1.1 : x + R * 1.1 }); } else hits.push({ m, at: s * len, len, N, by: 0, up: Math.min(R * 1.1 + Math.max(0, dot(sub3(c, a), N)), 5 * R) }); } } });
    if (!hits.length) break; const pts = []; q.pts.forEach((b, m) => { const a = q.pts[m - 1], h = hits.filter((x) => x.m === m).sort((x, y) => x.at - y.at); if (h.length) { const len = h[0].len, at = (t, up, by = 0) => { let p = add3(add3(a, sub3(b, a), t / len), h[0].N, up); if (by) p = add3(p, cross(h[0].N, sub3(b, a).map((v) => v / len)), by); p.in = h[0].N; pts.push(p); }, F = 0.03, E = 0.07; let end = 0; for (let i = 0; i < h.length;) { let e = i, up = h[i].up, by = h[i].by; while (e + 1 < h.length && h[e + 1].at - h[e].at < 2 * E) { up = Math.max(up, h[++e].up); if (Math.abs(h[e].by) > Math.abs(by)) by = h[e].by; } const x0 = Math.max(end, h[i].at - E), x3 = Math.min(len, h[e].at + E); if (x0 > 0.001) at(x0, 0); at(Math.max(x0, h[i].at - F), up, by); at(Math.min(x3, h[e].at + F), up, by); if (x3 < len - 0.001) at(x3, 0); end = x3; i = e + 1; } } pts.push(b); }); q.pts = calm(pts);
  }
  if (quick) return 0; // hány összeérő pár maradt a csatornákon belül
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
  // szintváltó: a kábel a függőleges lap előtt megy le vagy fel, a lentebbi csatorna felőli oldalon, a réteg vastagságával távolabb: a rétegek egymásba simulva fordulnak
  function stepGate(j, t, vb) {
    const { a, b, s, step: z } = j, down = z.up === a, cut = (x) => side(a, s, x, t, n); let x = z.gp + (down ? n + 0.5 : -n - 0.5); const at = (w, h) => { const e = b.from(cut(w)); return [e[0], e[1], h]; };
    if (z.s === undefined) { const k = dot(j.d, b.V), q = b.from(cut(0))[1] * k, l = vb * k - q; if (down) x = Math.min(x, Math.max(l, z.gp + r + 0.5)); const e = at(x, n), E = b.from(cut(x)), u = clamp(e[0], -b.L + 0.3, b.L - 0.3); return { ua: axis(s) ? [t, sign(s) * (a.L + x)] : [sign(s) * (a.L + x), t], ub: [u, vb], pts: [IN(b, b.to(E[0], E[1], n)), IN(b, b.to(u, vb, n))] }; }
    const e = at(x, n), ub = b.long ? [e[0], lane(e[1])] : axis(z.s) ? [lane(e[0]), e[1]] : [e[0], lane(e[1])]; return { ua: axis(s) ? [t, sign(s) * (a.L + x)] : [sign(s) * (a.L + x), t], ub, pts: [IN(b, b.to(...ub, n))] };
  }
  // a kapu: az a csatorna vége felől a b felé; t az a sávja, vb a b sávja, ha az hosszú
  function gate(j, t, vb) {
    if (j.step) return stepGate(j, t, vb); const { a, b, s, d: dj } = j, C = axis(s) ? a.U : a.V, flat = Math.abs(dot(C, b.N)) === 1;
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
// a szintváltó lemezei: a felső csatorna fenekének nyúlványa, a függőleges lap, kétoldalt ferde oldallap, és ahol a kábel átlép, ott nyitott fal
function ramp(j, add, get, seen) {
  const { a, b, s, step: z } = j, down = z.up === a, low = down ? b : a, nb = down ? -z.H : z.H, lo = Math.min(0, nb), hi = Math.max(0, nb), P = (x, t, n) => side(a, s, x, t, n), put = (T, x, t, n) => { const p = P(x, t, n), k = p.map((v) => Math.floor(v * 16 + 1e-4)).join(); if (p[1] > 0 && !seen.has(k)) { seen.add(k); add(T, p); } }, q = down ? 1 : -1, end = z.s !== undefined;
  const gut = (T, x0, x1, n0) => { for (let x = x0 + 0.5; x < x1; x++) for (let t = -3.5; t < 4; t++) { put(T, x, t, n0 - 0.5); if (Math.abs(t) > INNER) for (let n = 0.5; n < T.wall; n++) put(T, x, t, n0 + n); } };
  gut(a, 0, z.gp, 0); if (down && end) gut(b, z.gp, sign(z.s) * (axis(z.s) ? b.from(P(0, 0, 0))[1] : b.from(P(0, 0, 0))[0]) - b.L, nb);
  for (let n = lo + 0.5; n < hi; n++) for (let t = -3.5; t < 4; t++) put(low, z.gp - q / 2, t, n);
  if (!down || end) for (let i = 0; ; i++) { const top = hi + 1 - i * 1.5; if (top <= lo + low.wall) break; for (const t of [-3.5, 3.5]) for (let n = lo + 0.5; n < top; n++) put(low, z.gp + q * (i + 0.5), t, n); }
  const cut = (T, x0, x1, n0, n1, lid) => { const c = [P(x0, -INNER, n0), P(x1, INNER, n1)].map((w) => { const l = toLocal(T.e, { x: w[0], z: w[2] }); return [l.x, w[1] * 16, l.z].map(Math.round); }), m = [0, 1, 2].map((k) => Math.min(c[0][k], c[1][k])); (lid ? get(T).luk : get(T).nyit).push([...m, ...[0, 1, 2].map((k) => Math.max(c[0][k], c[1][k]) - m[k])]); };
  if (!down && !end) cut(b, z.gp, z.gp + 1, hi, hi + b.wall); if (low.lid) cut(low, z.gp, z.gp + q * 3, lo + low.wall, lo + low.wall + 1, true);
}
function findOpenings(elems) {
  const { trays, joins } = buildNet(elems), out = new Map(), get = (T) => { if (!out.has(T.e.id)) out.set(T.e.id, { nyit: [], told: [], luk: [] }); return out.get(T.e.id); };
  const bodyN = (T) => (T.wall === 2 && !T.up ? 0 : -1), body = (T, p) => { const [u, v, n] = T.from(p); return Math.abs(u) < T.L && Math.abs(v) < (T.long ? 4 : T.L) && n > bodyN(T) && n < T.wall + (T.lid ? 1 : 0); };
  const seen = new Set(); for (const T of trays) T.ext = [1, 1, 1, 1];
  const add = (T, p, own) => { const q = toLocal(T.e, { x: p[0], z: p[2] }), c = [Math.floor(q.x + 1e-4), Math.floor(p[1] * 16 + 1e-4), Math.floor(q.z + 1e-4)]; if (c[1] < 0 || trays.some((o) => (!own || o !== T) && body(o, p))) return; const g = get(T), k = c.join(); if (!(g.set || (g.set = new Set())).has(k)) { g.set.add(k); g.told.push(c); } };
  const profile = (T, fn) => { for (let v = -3.5; v < 4; v++) { fn(v, -0.5); if (Math.abs(v) > INNER) { fn(v, 0.5); fn(v, 1.5); } } };
  for (const j of joins) {
    if (j.step) { ramp(j, add, get, seen); continue; } const { a, b, s, d } = j, C = axis(s) ? a.U : a.V, byN = Math.abs(dot(d, b.N)) === 1, c = b.from(side(a, s, 0, 0, 0.4));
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
  return dressed(elems.filter(isTray), trays, new Map([...out].map(([k, q]) => [k, { nyit: q.nyit, told: q.told, luk: q.luk }])));
}
