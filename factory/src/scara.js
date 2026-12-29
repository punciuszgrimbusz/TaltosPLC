// SCARA robot: a betanított pontok adatai és a kar geometriája (fizika a sim.js-ben, rajz a view.js-ben).
// Helyi koordináták: az oszlop közepe a padlón = (0,0,0), +x = az elem iránya. A szög iránya mint a three.js-ben: a → (cos a, −sin a).
import { V } from './voxel.js';

export const MAX_LEVEL = 80;                            // a legmagasabb munkamagasság, voxel

export const POINT_LIMITS = { count: 8, pos: 80 };      // legfeljebb ennyi pont; x, z voxelben, félvoxelenként
const J1 = 2.9, J2 = 2.5;                               // a két csukló határa radiánban (166° és 143°)
// magasságok voxelben a felhúzott szerszám alja fölött: alsó kar, felső kar (a felső fölötte jár, így a kar össze tud csukódni)
export const ARM = { low: 5, lowH: 4, up: 9, upH: 5 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function normalizePoints(list) {
  const src = Array.isArray(list) && list.length ? list.slice(0, POINT_LIMITS.count) : [{ n: 1, name: 'Felvétel', x: 20, z: -20 }, { n: 2, name: 'Lerakás', x: 20, z: 20 }], used = new Set(), M = POINT_LIMITS.pos;
  const num = (v, lo, hi, st) => { v = Math.round(+v / st) * st; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) + 0 : 0; };
  return src.map((o) => {
    o = o && typeof o === 'object' ? o : {};
    let n = Math.round(+o.n); if (!(n >= 1 && n <= POINT_LIMITS.count)) n = 1; while (used.has(n)) n = n % POINT_LIMITS.count + 1; used.add(n);
    // h: saját felületmagasság a padlótól; ha nincs, a robot munkamagassága
    const own = o.h !== null && o.h !== undefined && o.h !== '' && Number.isFinite(+o.h);
    return { n, name: String(o.name || '').trim().slice(0, 24) || n + '. pont', x: num(o.x, -M, M, 0.5), z: num(o.z, -M, M, 0.5), rot: num(o.rot, -180, 180, 1), ...(own ? { h: num(o.h, 0, MAX_LEVEL, 1) } : {}) };
  }).sort((a, b) => a.n - b.n);
}
// a pont felületének magassága; a felhúzott szerszám alja (a legmagasabb pont fölött a Z-löketnyire); a legnagyobb süllyedés
export const level = (p, q) => (q && q.h !== undefined ? q.h : p.h);
export const topOf = (p) => Math.max(p.h, ...(p.points || []).map((q) => level(p, q))) + p.lift;
export const strokeOf = (p) => topOf(p) - Math.min(p.h, ...(p.points || []).map((q) => level(p, q)));
export const link = (p) => p.reach / 2;                 // a két kar egyforma hosszú, cellában
export const minReach = (p) => 2 * link(p) * Math.cos(J2 / 2);
export const home = (p) => { const k = p.hand === 'bal' ? -1 : 1; return [-0.95 * k, 1.9 * k, 0, 0]; };
// csuklószögek egy betanított ponthoz: [alsó kar, felső kar, szerszám állása], vagy null, ha a kar nem éri el
export function solve(p, q) {
  const l = link(p), x = q.x * V, z = q.z * V, c = (x * x + z * z) / (2 * l * l) - 1; if (c > 1 + 1e-9) return null;
  const b = (p.hand === 'bal' ? -1 : 1) * Math.acos(Math.min(1, c)); if (Math.abs(b) > J2) return null;
  const a = wrap(Math.atan2(-z, x) - b / 2); if (Math.abs(a) > J1) return null;
  return [a, b, q.rot * Math.PI / 180];
}
export const elbow = (p, j) => ({ x: link(p) * Math.cos(j[0]), z: -link(p) * Math.sin(j[0]) });
export const tip = (p, j) => { const e = elbow(p, j), l = link(p), a = j[0] + j[1]; return { x: e.x + l * Math.cos(a), z: e.z - l * Math.sin(a) }; };
export const turnTo = (from, to) => from + wrap(to - from);
export const why = (p, q) => (solve(p, q) ? '' : Math.hypot(q.x, q.z) * V > p.reach ? 'túl messze van' : Math.hypot(q.x, q.z) * V < minReach(p) ? 'túl közel van az oszlophoz' : `a kar ${p.hand === 'bal' ? 'balkezes' : 'jobbkezes'} állásban nem éri el`);
