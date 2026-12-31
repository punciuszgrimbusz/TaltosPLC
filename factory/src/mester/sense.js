// Mester mód – érzékelő rögzítése: a szalag szélére vagy konzolon bármely elem álló, függőleges síkjára. A felszerelt érzékelő a hordozójával mozog.
// Az elem.on = { id, x, z, rot, h }: a hordozó, a helye a hordozó saját rendszerében (voxel) és a hordozó munkamagassága a felszereléskor.
import { ELEMENTS } from '../elements.js';
import { overlaps } from '../collide.js';
import { normalizeParams } from '../scene.js';
import { toLocal, toWorld } from '../grab.js';
import { isCabinet } from './place.js';
import { solid } from './mount.js';

const V = 1 / 16, SIDE = [[1, 0], [0, 1], [-1, 0], [0, -1]], N = [[0, 1], [1, 0], [0, -1], [-1, 0]], OUT = { szel: 2, konzol: 6 };      // a fej közepének távolsága a síktól (voxel)
export const isSensor = (e) => !!ELEMENTS[e.type].ray, perched = (p) => p.tarto === 'szel' || p.tarto === 'konzol';
const LINE = /^(szalag|gorgos|lejto)$/; export const isLine = (e) => LINE.test(e.type);
const spin = (r, [x, z]) => { const a = [[1, 0], [0, 1], [-1, 0], [0, -1]][r % 4]; return [x * a[0] + z * a[1] + 0, z * a[0] - x * a[1] + 0]; };
// a hordozó pályájának magassága az adott ponton (voxel), vagy null, ha nincs munkamagassága
const level = (o, w) => (isCabinet(o) || ELEMENTS[o.type].tray || !('h' in o.p) || o.p.h < 6 ? null : o.type === 'lejto' ? Math.round(o.p.h + o.p.rise * Math.max(0, Math.min(1, toLocal(o, w).x / (o.p.len * 16) + 0.5))) : o.p.h);
// az érzékelő a hordozó síkjának p pontján: normal = a sík kifelé mutató iránya, q: { mod, turn } – turn: hány negyedfordulattal néz el a hordozótól
export function perch(host, p, normal, e, q) {
  if (!host || !normal || isSensor(host) || ELEMENTS[host.type].tray) return null; let n = [normal.x, normal.z], at = p;
  // a pálya tetejére mutatva a közelebbi szélére kerül
  if (Math.abs(normal.y) > 0.9 && LINE.test(host.type)) { const l = toLocal(host, p), k = l.z < 0 ? -1 : 1, w = toWorld(host, { x: l.x, z: 8 * k }); n = spin(host.rot, [0, k]); at = { x: w.x, y: 0, z: w.z }; } else if (Math.abs(normal.y) > 0.1) return null;
  const f = N.findIndex((u) => u[0] * n[0] + u[1] * n[1] > 0.98); if (f < 0) return null; n = N[f]; const line = LINE.test(host.type), h = level(host, at);
  // szállítópályán a bilincs a pálya oldalkeretére kerül, máshol oda, ahová mutatsz
  if (line) { const l = toLocal(host, at), k = l.z < 0 ? -1 : 1, d = spin(host.rot, [0, k]); if (d[0] * n[0] + d[1] * n[1] < 0.9) return null; const L = host.p.len * 8 - 2, w = toWorld(host, { x: Math.max(-L, Math.min(L, l.x)), z: 8 * k }); at = { x: w.x, y: at.y, z: w.z }; }
  const D = OUT[q.mod] * V, face = n[0] ? { x: at.x, z: Math.round(at.z * 16) * V } : { x: Math.round(at.x * 16) * V, z: at.z }, base = line ? h - 3 : Math.round(at.y * 16);
  const rot = [0, 1, 2, 3].find((r) => { const u = spin(r, [1, 0]); return u[0] === -n[0] && u[1] === -n[1]; }), turn = q.mod === 'szel' ? 0 : q.turn % 4, r = (rot + turn) % 4, fd = [0, 1, 2, 3].find((k) => { const u = spin(r, SIDE[k]); return u[0] === -n[0] && u[1] === -n[1]; });
  for (const dy of [0, -1, -2, 1, 2, -3]) {
    const fy = base + dy; if (fy < 2 || !solid(host, { x: face.x, y: (fy + 0.5) * V, z: face.z }, n)) continue;
    const v = Object.assign({}, e, { id: e.id || '#', x: face.x + n[0] * D, z: face.z + n[1] * D, rot: r, p: normalizeParams(e.type, Object.assign({}, e.p, { tarto: q.mod, fy, fd: String(fd) }, h === null ? { h: Math.max(6, fy - e.p.off + 2) } : { h })) }); if (overlaps(v, host)) continue;
    const l = toLocal(host, v), R = (x) => Math.round(x * 100) / 100; return { x: v.x, z: v.z, rot: r, p: v.p, on: { id: host.id, x: R(l.x), z: R(l.z), rot: (r - host.rot + 4) % 4, h: h === null ? 0 : h } };
  }
  return null;
}
// a felszerelt érzékelő síkja: a hordozó felé eső pont és a kifelé mutató irány
export function faceOf(e) { const u = spin(e.rot, SIDE[+e.p.fd]), D = OUT[e.p.tarto] * V; return { x: e.x + u[0] * D, y: (e.p.fy + 0.5) * V, z: e.z + u[1] * D, n: [-u[0] + 0, -u[1] + 0] }; }
export const holds = (host, e) => { const f = faceOf(e); return solid(host, f, f.n); };
export const turnOf = (e) => +e.p.fd;
// a hordozó mozgott, fordult vagy a pályája máshová került: az érzékelő követi
export function follow(host, e) {
  const w = toWorld(host, e.on), h = level(host, w), d = h !== null && e.on.h ? h - e.on.h : 0; Object.assign(e, { x: Math.round(w.x * 16) * V, z: Math.round(w.z * 16) * V, rot: (host.rot + e.on.rot) % 4 }); if (d) { e.p = normalizeParams(e.type, Object.assign({}, e.p, { h: e.p.h + d, fy: e.p.fy + d })); e.on = Object.assign({}, e.on, { h }); }
}
// a mellette álló pálya, amelynek a szélére kerülhet: állványról a Tulajdonságok lapon átszerelve
export function nearest(elems, e, q) {
  let best = null, d = 1.3; for (const o of elems) if (LINE.test(o.type)) { const l = toLocal(o, e), over = Math.max(0, Math.abs(l.x) / 16 - o.p.len / 2), m = Math.hypot(Math.max(0, Math.abs(l.z) - 8) / 16, over); if (m >= d) continue; const k = l.z < 0 ? -1 : 1, w = toWorld(o, { x: l.x, z: 8 * k }), n = spin(o.rot, [0, k]), s = perch(o, { x: w.x, y: 0, z: w.z }, { x: n[0], y: 0, z: n[1] }, e, q); if (s) { d = m; best = s; } } return best;
}
export function unperch(e) { delete e.on; if (perched(e.p)) e.p = normalizeParams(e.type, Object.assign({}, e.p, { tarto: 'allvany' })); }
