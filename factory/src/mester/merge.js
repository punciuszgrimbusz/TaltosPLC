// Mester mód – egymásba csúsztatott kábelcsatornák. A hálózat (net.js) egymást nem átfedő csatornákkal számol, ezért ami átfed, azt itt bontjuk fel:
// az egy vonalban egymásba tolt egyenesekből egy hosszú lesz; a keresztező vagy a másikba beleérő egyenes ott, ahol a másik van, megszakad, és a két
// oldalán csatlakozik hozzá. Sarokban a megmaradó csatorna a másik teljes szélességéig meghosszabbodik. A jelenet elemei nem változnak.
import { toLocal, toWorld } from '../grab.js';
import { ELEMENTS } from '../elements.js';
import { isSide, vertical } from './tray.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], KEEP = 4;      // ennél rövidebb csonk (voxel) nem marad meg
const FLAT = { egyenes: [0, 2], sarok: [0, 1], te: [0, 1, 2], kereszt: [0, 1, 2, 3] }, TURN = [0, 3, 2, 1];
// a nyitott oldalak: 0: +u, 1: +v, 2: -u, 3: -v
function sides(e) {
  const a = e.p.alak; if (!isSide(e)) return FLAT[a];
  const k = 'abcd'.indexOf(e.p.allas); return { egyenes: [0, 2], kereszt: [0, 1, 2, 3], sarok: [k, (k + 1) % 4].map((i) => TURN[i]), te: [k, (k + 1) % 4, (k + 2) % 4].map((i) => TURN[i]) }[a];
}
// a csatorna saját rendszere (voxel): u a hossza mentén, v keresztben (a belseje |v| < 3), n a fenekétől (hátlapjától) kifelé
export function frame(e) {
  const vert = vertical(e), up = isSide(e), long = e.p.alak === 'egyenes', L = long ? e.p.len * 8 : 4, y = Math.round(e.p.h * 16);
  const [U, W, N, O, wall] = vert ? [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, y + L, -1], 2] : up ? [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, y + 4, -1], 2] : [[1, 0, 0], [0, 0, 1], [0, 1, 0], [0, y + (y ? 1 : 0), 0], y ? 1 : 2];
  const T = { e, src: [e], vert, up, long, L, wall, open: sides(e), lid: e.p.fedel === 'zart', y0: y / 16 };
  T.to = (u, v, n) => { const l = [0, 1, 2].map((k) => O[k] + U[k] * u + W[k] * v + N[k] * n), w = toWorld(e, { x: l[0], z: l[2] }); return [w.x, l[1] / 16, w.z]; };
  T.from = (p) => { const q = toLocal(e, { x: p[0], z: p[2] }), l = [q.x - O[0], p[1] * 16 - O[1], q.z - O[2]]; return [dot(l, U), dot(l, W), dot(l, N)]; };
  const o = T.to(0, 0, 0), dir = (u, v, n) => T.to(u, v, n).map((q, k) => Math.round((q - o[k]) * 16)); T.U = dir(1, 0, 0); T.V = dir(0, 1, 0); T.N = dir(0, 0, 1);
  // a köteg sávja a világ irányaihoz igazodik, így két egymás utáni csatornában ugyanott marad
  const sg = (d) => (d[0] + d[1] + d[2] < 0 ? -1 : 1); T.su = sg(T.U); T.sv = sg(T.V); return T;
}
// a jelenet melyik eleméhez tartozik a csatorna e pontja (világ)
export const ownerOf = (T, p) => T.src.map((e) => { const F = frame(e), [u] = F.from(p); return { e, d: Math.abs(u) - F.L }; }).sort((a, b) => a.d - b.d)[0].e;

const axisOf = (d) => d.findIndex((v) => v), bottom = (T) => (T.wall === 2 && !T.up ? 0 : -1);
// a csatorna befoglaló doboza a csarnok voxeleiben (lo, hi), láb és fedél nélkül
export function run(e) {
  const T = frame(e), c = [T.to(-T.L, -4, bottom(T)), T.to(T.L, 4, T.wall)], at = (f) => [0, 1, 2].map((k) => Math.round(f(c[0][k], c[1][k]) * 16)), lo = at(Math.min), hi = at(Math.max), ax = axisOf(T.U), n = axisOf(T.N);
  return { e, T, lo, hi, ax, n, plane: [T.up, T.N, lo[n]].join(), src: [e], cuts: [], ext: [Infinity, -Infinity] };
}
const meets = (P, Q) => [0, 1, 2].every((k) => P.lo[k] < Q.hi[k] && Q.lo[k] < P.hi[k]);
// megszakadhat-e P a Q-nál: P középvonala Q testén megy át, és nem mellette
function crosses(P, Q) {
  if (!P.T.long) return false; const c = [0, 1, 2].map((k) => (k === P.ax ? (Q.lo[k] + Q.hi[k]) / 2 : (P.lo[k] + P.hi[k]) / 2)), mid = (k) => c[k] - (Q.lo[k] + Q.hi[k]) / 2, L = (Q.hi[Q.ax] - Q.lo[Q.ax]) / 2, v = axisOf(Q.T.V);
  if (P.plane === Q.plane) return Q.T.long ? P.ax !== Q.ax && Math.abs(mid(Q.ax)) <= L : Math.abs(mid(P.ax === Q.ax ? v : Q.ax)) < 0.5;
  if (P.ax === Q.n) return Math.abs(mid(Q.ax)) <= L && Math.abs(mid(v)) <= (Q.T.long ? 3 : 4);
  return P.ax !== Q.ax && Math.abs(mid(Q.ax)) <= (Q.T.long ? L : 0);
}
const through = (P, Q) => P.lo[P.ax] <= Q.lo[P.ax] - KEEP && P.hi[P.ax] >= Q.hi[P.ax] + KEEP, size = (P) => P.hi[P.ax] - P.lo[P.ax];
// csatornák → keretek (frame); az át nem fedőké az eredeti elem, a többié egy helyettesítő (e.part), T.src a jelenet elemei
export function split(trays) {
  let runs = trays.map(run);
  for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++) {
    const P = runs[i], Q = runs[j]; if (!P.T.long || !Q.T.long || P.plane !== Q.plane || P.ax !== Q.ax || !meets(P, Q) || [0, 1, 2].some((k) => k !== P.ax && P.lo[k] !== Q.lo[k])) continue;
    P.lo[P.ax] = Math.min(P.lo[P.ax], Q.lo[P.ax]); P.hi[P.ax] = Math.max(P.hi[P.ax], Q.hi[P.ax]); P.src = P.src.concat(Q.src); runs.splice(j, 1); j = i;
  }
  for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++) {
    let P = runs[i], Q = runs[j]; if (!meets(P, Q)) continue; const p = crosses(P, Q), q = crosses(Q, P); if (!p && !q) continue;
    // ha bármelyik megszakadhatna: amelyiknek a vége van a másikban, különben a rövidebb
    const tp = through(P, Q), tq = through(Q, P); if (!p || q && (tp !== tq ? tp : P.plane !== Q.plane && (P.ax === Q.n) !== (Q.ax === P.n) ? Q.ax === P.n : size(P) > size(Q))) [P, Q] = [Q, P];
    P.cuts.push([Q.lo[P.ax], Q.hi[P.ax]]); if (P.plane === Q.plane && Q.T.long) { Q.ext[0] = Math.min(Q.ext[0], P.lo[Q.ax]); Q.ext[1] = Math.max(Q.ext[1], P.hi[Q.ax]); }
  }
  // sarok átfedés nélkül: az egyik vége a másik végének az oldalához ér (vagy csak a sarkuk) – a másik a teljes szélességig meghosszabbodik
  for (const P of runs) for (const Q of runs) {
    if (P === Q || P.plane !== Q.plane || P.ax === Q.ax || !P.T.long || !Q.T.long || meets(P, Q)) continue; const p = P.ax, q = Q.ax, gap = Math.max(Q.lo[p] - P.hi[p], P.lo[p] - Q.hi[p]); if (gap < 0 || gap > 4 || P.lo[q] > Q.hi[q] || P.hi[q] < Q.lo[q]) continue;
    if (P.lo[q] < Q.lo[q]) Q.ext[0] = Math.min(Q.ext[0], P.lo[q]); if (P.hi[q] > Q.hi[q]) Q.ext[1] = Math.max(Q.ext[1], P.hi[q]);
  }
  const out = [];
  for (const R of runs) {
    const k = R.ax, near = (d) => runs.filter((o) => o !== R && o.T.long && o.plane === R.plane && o.ax === k && [0, 1, 2].every((a) => a === k || o.lo[a] === R.lo[a])).map((o) => (d ? o.lo[k] : o.hi[k]));
    const a = Math.min(R.lo[k], Math.max(R.ext[0], ...near(0).filter((v) => v <= R.lo[k]))), b = Math.max(R.hi[k], Math.min(R.ext[1], ...near(1).filter((v) => v >= R.hi[k])));
    if (R.src.length === 1 && !R.cuts.length && a === R.lo[k] && b === R.hi[k]) { out.push(R.T); continue; }
    let l = [[a, b]]; for (const [x, y] of R.cuts) l = l.flatMap(([p, q]) => (y <= p || x >= q ? [[p, q]] : [[p, x], [y, q]])); const e = R.e, mid = Math.round(e.p.alak === 'egyenes' && k !== 1 ? (k ? e.z : e.x) * 16 : 0);
    l.forEach(([p, q], i) => {
      if (q - p & 1) { if (q !== b) q--; else p++; } if (q - p < KEEP) return; const P = Object.assign({}, e.p, { len: (q - p) / 16, fedel: R.src.some((s) => s.p.fedel === 'zart') ? 'zart' : 'nyitott' }), v = { id: `${e.id}/${i}`, type: e.type, name: e.name, rot: e.rot, x: e.x, z: e.z, p: P, part: true };
      if (k === 1) P.h = p / 16; else v[k ? 'z' : 'x'] = e[k ? 'z' : 'x'] + ((p + q) / 2 - mid) / 16; const T = frame(v); T.src = R.src; out.push(T);
    });
  }
  return out;
}
// ---- a megjelenített modell: a felbontott csatornák együttes alakja szétosztva a jelenet elemei közt ----
// az elem fém része voxelenként: fn(világ-kulcs, helyi [x, y, z]); a láb és a konzol nélkül
function voxels(e, p, fn) {
  const y0 = Math.round(e.p.h * 16), c = Math.round(Math.cos(e.rot * Math.PI / 2)), s = Math.round(Math.sin(e.rot * Math.PI / 2)), X = Math.round(e.x * 16), Z = Math.round(e.z * 16);
  for (const g of ELEMENTS[e.type].build(p)) {
    if (g.name !== 'fix' && g.name !== 'atmenet') continue; const m = g.vox;
    for (let z = 0; z < m.d; z++) for (let y = g.name === 'fix' ? y0 : 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.solid(x, y, z)) { const l = [x + g.pos[0], y + g.pos[1], z + g.pos[2]], a = l[0] + 0.5, b = l[2] + 0.5; fn(`${Math.floor(X + a * c + b * s)},${l[1]},${Math.floor(Z - a * s + b * c)}`, l); }
  }
}
// trays: a felbontott csatornák, open: az átmeneteik (net.js: openings) → az open kiegészül a jelenet elemeinek { nyit, told } adataival
export function dressed(elems, trays, open) {
  const kept = new Set(trays.map((T) => T.e.id)), lost = elems.filter((e) => !kept.has(e.id)); if (!lost.length) return open;
  const luk = new Map(lost.map((e) => [e.id, trays.filter((T) => T.e.part && T.src.includes(e)).flatMap((T) => { const q = toLocal(e, T.e); return ((open.get(T.e.id) || {}).luk || []).map(([x, y, z, ...r]) => [x + q.x, y, z + q.z, ...r]); })]));
  const want = new Map(), done = new Set(), lids = new Set();      // want: a kívánt fém voxelei → melyik elemé legyen, ha senki sem fedi
  for (const T of trays) if (T.e.part) { voxels(T.e, Object.assign({}, T.e.p, open.get(T.e.id), { fedel: 'nyitott' }), (k) => want.set(k, T)); open.delete(T.e.id); }
  for (const e of lost) {
    const nyit = [], base = new Set(), off = (k, l) => { const t = nyit[nyit.length - 1]; if (t && t[1] === l[1] && t[2] === l[2] && t[0] + t[3] === l[0]) t[3]++; else nyit.push([l[0], l[1], l[2], 1, 1, 1]); };
    voxels(e, Object.assign({}, e.p, { fedel: 'nyitott' }), (k, l) => { base.add(k); if (!want.has(k) || done.has(k)) off(k, l); else done.add(k); });
    if (e.p.fedel === 'zart') voxels(e, e.p, (k, l) => { if (base.has(k)) return; if (lids.has(k)) off(k, l); else lids.add(k); }); open.set(e.id, { nyit, told: [], luk: luk.get(e.id) });
  }
  for (const [k, T] of want) if (!done.has(k)) { const [x, y, z] = k.split(',').map((v) => +v + 0.5), p = [x / 16, y / 16, z / 16], e = ownerOf(T, p), q = toLocal(e, { x: p[0], z: p[2] }); open.get(e.id).told.push([Math.floor(q.x + 1e-4), Math.floor(y), Math.floor(q.z + 1e-4)]); }
  return open;
}
