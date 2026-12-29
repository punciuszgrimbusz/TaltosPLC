// Ütközésvizsgálat építés közben: a látható voxelmodellek alapján, így pontosan az számít ütközésnek, ami egymásba lóg.
// 1 = álló test, 2 = a mozgó rész (tolólap, kapulap, emelőkocsi) teljes útja. Álló test semmivel nem fedhet át; két mozgó rész útja
// keresztezheti egymást (azt a program reteszeli).
import { ELEMENTS } from './elements.js';
import { VPC } from './voxel.js';
import { joinable } from './mester/net.js';

const SOLID = 1, SWEEP = 2, cache = new Map();
// a mozgó csoport útja voxelben, az elem saját tengelyén
const travel = (e, g) => (g.name === 'kocsi' ? [0, e.p.up] : g.name !== 'lap' && g.name !== 'rud' ? [0, 0] : g.move === 'x' ? [Math.round(e.p.stroke * VPC), 0] : g.move === 'y' ? [0, -15] : [0, 0]);

// → { x, y, z: a rács sarka az elem közepéhez képest, w, h, d, c }
// bare: a kábelcsatorna a lába nélkül (a lábak egymáshoz igazodnak: mester/legs.js)
export function gridOf(e, bare) {
  const key = (bare ? 'b|' : '') + e.type + '|' + e.rot + JSON.stringify(e.p);
  let r = cache.get(key); if (r) return r;
  const co = Math.round(Math.cos(e.rot * Math.PI / 2)), si = Math.round(Math.sin(e.rot * Math.PI / 2)), pts = [];
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  const put = (x, y, z, v) => {
    const p = [Math.floor(x * co + z * si), Math.floor(y), Math.floor(-x * si + z * co), v];
    for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k]; }
    pts.push(p);
  };
  const def = ELEMENTS[e.type], k = def.shear ? def.shear(e.p) : 0;
  for (const g of def.build(e.p)) {
    if (bare && g.name === 'labak') continue;
    if (g.arm) continue;      // a robot karja más elemek fölött jár: az ütközését futás közben a sim.js figyeli
    const m = g.vox, [tx, ty] = travel(e, g), n = Math.max(Math.abs(tx), Math.abs(ty));
    for (let z = 0; z < m.d; z++) for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      if (!m.solid(x, y, z)) continue;
      const u = x + 0.5, v = y + 0.5 + (g.shear ? k * (x + 0.5) : 0), wz = g.pos[2] + z + 0.5;
      if (g.tilt) { const c = Math.cos(g.tilt.angle), s = Math.sin(g.tilt.angle); for (let t = 0; t <= n; t++) { const r = u + Math.sign(tx) * t; put(g.tilt.x + r * c - v * s, g.tilt.y + r * s + v * c, wz, n ? SWEEP : SOLID); } continue; }
      for (let t = 0; t <= n; t++) put(g.pos[0] + u + Math.sign(tx) * t, g.pos[1] + v + Math.sign(ty) * t, wz, n ? SWEEP : SOLID);
    }
  }
  r = { x: lo[0], y: lo[1], z: lo[2], w: hi[0] - lo[0] + 1, h: hi[1] - lo[1] + 1, d: hi[2] - lo[2] + 1 };
  r.c = new Uint8Array(r.w * r.h * r.d);
  for (const [x, y, z, v] of pts) r.c[(x - r.x) + r.w * ((y - r.y) + r.h * (z - r.z))] |= v;
  if (cache.size > 300) cache.clear();
  cache.set(key, r);
  return r;
}
// a kábelcsatorna lába, konzolja nem foglal helyet: ami alá kerül, az elől eltűnik (full: azzal együtt)
export function overlaps(a, b, full) {
  const ta = !!ELEMENTS[a.type].tray, tb = !!ELEMENTS[b.type].tray, both = ta && tb, A = gridOf(a, ta && !full), B = gridOf(b, tb && !full), V = VPC;
  const ax = Math.round(a.x * V) + A.x, az = Math.round(a.z * V) + A.z, bx = Math.round(b.x * V) + B.x, bz = Math.round(b.z * V) + B.z;
  const x0 = Math.max(ax, bx), x1 = Math.min(ax + A.w, bx + B.w), y0 = Math.max(A.y, B.y), y1 = Math.min(A.y + A.h, B.y + B.h), z0 = Math.max(az, bz), z1 = Math.min(az + A.d, bz + B.d);
  if (x0 >= x1 || y0 >= y1 || z0 >= z1) return false;
  for (let z = z0; z < z1; z++) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const p = A.c[(x - ax) + A.w * ((y - A.y) + A.h * (z - az))]; if (!p) continue;
    const q = B.c[(x - bx) + B.w * ((y - B.y) + B.h * (z - bz))];
    if (q && ((p | q) & SOLID)) return !(both && joinable(a, b));      // a kábelcsatornák egymásba csúsztathatók
  }
  return false;
}
// azok az elemek, amelyekkel `e` ütközik
export const hits = (e, elems) => elems.filter((o) => o !== e && o.id !== e.id && overlaps(e, o));
// ütköző párok azok közül, amelyekben a megadott azonosítók valamelyike részt vesz: Map kulcs → [a, b]
export function pairs(elems, ids) {
  const out = new Map(), set = new Set(ids);
  for (const a of elems) if (set.has(a.id)) for (const b of elems) {
    if (a === b || (set.has(b.id) && b.id < a.id)) continue;
    if (overlaps(a, b)) out.set([a.id, b.id].sort().join('|'), [a, b]);
  }
  return out;
}

// ---- séta a csarnokban: a látható voxelek a járófelület és az akadály ----
// az álló testek rácsai a csarnok voxelkoordinátáiban
export const solidsOf = (elems) => elems.map((e) => { const g = gridOf(e); return { e, x: Math.round(e.x * VPC) + g.x, y: g.y, z: Math.round(e.z * VPC) + g.z, w: g.w, h: g.h, d: g.d, c: g.c }; });
// a dobozba érő legmagasabb voxel teteje: { top, e }, vagy null, ha a doboz üres. c nélküli test: tömör doboz (mozgó emelőkocsi)
export function boxTop(solids, x0, y0, z0, x1, y1, z1) {
  const lo = (v) => Math.floor(v * VPC + 1e-6), hi = (v) => Math.ceil(v * VPC - 1e-6), ax = lo(x0), bx = hi(x1), ay = lo(y0), by = hi(y1), az = lo(z0), bz = hi(z1); let best = null;
  for (const s of solids) {
    const i0 = Math.max(ax, s.x), i1 = Math.min(bx, s.x + s.w), k0 = Math.max(az, s.z), k1 = Math.min(bz, s.z + s.d), j1 = Math.min(by, s.y + s.h); let j0 = Math.max(ay, s.y);
    if (i0 >= i1 || k0 >= k1 || j0 >= j1) continue;
    if (!s.c) { if (!best || j1 / VPC > best.top) best = { top: j1 / VPC, e: s.e }; continue; }
    if (best) j0 = Math.max(j0, Math.round(best.top * VPC));
    find: for (let j = j1 - 1; j >= j0; j--) for (let k = k0; k < k1; k++) for (let i = i0; i < i1; i++) if (s.c[(i - s.x) + s.w * ((j - s.y) + s.h * (k - s.z))] & SOLID) { best = { top: (j + 1) / VPC, e: s.e }; break find; }
  }
  return best;
}
