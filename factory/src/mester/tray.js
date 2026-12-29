// Mester mód – kábelcsatornák és falak mint a kábelbilincsek felülete, és a falra szerelt csatornák helye.
// A nyomvonal töréspontja (c.way) fekvő csatornában [x, z, magasság], álló felületen [x, z, y, kód]: ott az y pontos hely, a kód a felület
// iránya (1 + az elforgatás negyedei), függőleges csatornában 10-zel több. Minden cellában, világkoordinátában.
import { ELEMENTS } from '../elements.js';
import { toLocal, toWorld } from '../grab.js';

const OFF = 0.02, V16 = 1 / 16, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), snap = (v, s) => Math.round(v / s) * s;
export const isTray = (e) => !!ELEMENTS[e.type].tray;
export const vertical = (e) => e.p.alak === 'fuggo';
// a hátlapjával egy függőleges síkon álló csatorna (oldalára szerelt vagy függőleges)
export const upright = (e) => ELEMENTS[e.type].tray === 'side' || isTray(e) && vertical(e);
const plate = (e) => (ELEMENTS[e.type].tray === 'side' ? -1 : -3);      // a hátlap elülső síkja, voxel
export const code = (e) => 1 + (((e.rot % 4) + 4) % 4) + (vertical(e) ? 10 : 0);
const face = (e, x, y, z, c) => { const w = toWorld(e, { x, z: z + Math.sign(z || 1) * 0 }); return [w.x, w.z, y, c]; };
// az álló csatorna síkjára vetített pont; y a világban
export const onPlate = (e, x, y) => face(e, x, y, plate(e) + OFF * 16, code(e));
// → a kábelbilincs helye ott, ahová a célkereszt az elemen mutat, vagy null, ha oda nem tehető
export function clipAt(e, p) {
  const q = toLocal(e, p), [w, d] = ELEMENTS[e.type].size(e.p).map((v) => v * 8), L = snap(q.x, 1);
  if (e.type === 'falszakasz') { if (Math.abs(Math.abs(q.z) - 2) > 0.3 || p.y < 0.15 || p.y > e.p.hgt - 0.05) return null; const s = q.z > 0 ? 1 : -1; return face(e, clamp(L, -w + 1, w - 1), snap(p.y, V16), s * (2 + OFF * 16), 1 + (e.rot + (s > 0 ? 0 : 2)) % 4); }
  if (!isTray(e)) return null;
  if (upright(e)) { const y0 = e.p.h, v = vertical(e); return onPlate(e, v ? clamp(q.x, -2.2, 2.2) : clamp(L, -w, w), v ? clamp(snap(p.y, V16), y0 + 0.03, y0 + e.p.len) : clamp(snap(p.y, V16 / 2), y0 + 0.11, y0 + 0.39)); }
  const r = e.p.alak === 'egyenes' ? toWorld(e, { x: clamp(L, -w, w), z: clamp(q.z, -2.6, 2.6) }) : toWorld(e, { x: clamp(q.x, -w, w), z: clamp(q.z, -d, d) }); return e.p.h > 0 ? [r.x, r.z, e.p.h] : [r.x, r.z];
}
// a kód felületének kifelé mutató iránya a világban
export const normalOf = (c) => [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]][(c - 1) % 10];
// Falra szerelés: a fal (vagy egy már ott lévő csatorna) megcélzott pontjához illesztett hely → { x, z, rot, h } vagy null
export function wallSpot(host, p, e) {
  const q = toLocal(host, p), side = ELEMENTS[e.type].size(e.p)[1] * 8; let back, turn = 0, top = 3;
  if (host.type === 'falszakasz') { if (Math.abs(Math.abs(q.z) - 2) > 0.3) return null; turn = q.z > 0 ? 0 : 2; back = 2; top = host.p.hgt; } else if (upright(host) && host.p.tarto === 'fal') back = ELEMENTS[host.type].size(host.p)[1] * -8; else return null;
  const s = turn ? -1 : 1, w = toWorld(host, { x: q.x, z: s * (back + side) }), rot = (host.rot + turn) % 4, tall = vertical(e) ? e.p.len : 0.5; if (rot & 1) w.z = snap(w.z, 0.25); else w.x = snap(w.x, 0.25);
  return { x: w.x, z: w.z, rot, h: clamp(snap(p.y - tall / 2, 0.125), 0, Math.max(0, Math.min(2.5, top - tall))) };
}
