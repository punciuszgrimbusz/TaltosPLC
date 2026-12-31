// Mester mód – kábelcsatornák és falak mint a kábelbilincsek felülete, és a csatorna falra szerelésének módjai.
// A nyomvonal töréspontja (c.way) fekvő csatornában [x, z, magasság], álló felületen [x, z, y, kód]: ott az y pontos hely, a kód a felület
// iránya (1 + az elforgatás negyedei), függőleges csatornában 10-zel több. Minden cellában, világkoordinátában.
import { ELEMENTS } from '../elements.js';
import { toLocal, toWorld } from '../grab.js';

const OFF = 0.02, V16 = 1 / 16, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), snap = (v, s) => Math.round(v / s) * s;
export const isTray = (e) => !!ELEMENTS[e.type].tray;
// laposan, a hátlapjával egy függőleges síkon álló csatorna; vertical: ezen belül a függőleges
export const isSide = (e) => isTray(e) && e.p.mod === 'sik';
export const upright = isSide;
export const vertical = (e) => isSide(e) && e.p.irany === 'fugg';
const PLATE = -1;      // a hátlap elülső síkja, voxel
export const code = (e) => 1 + (((e.rot % 4) + 4) % 4) + (vertical(e) ? 10 : 0);
const face = (e, x, y, z, c) => { const w = toWorld(e, { x, z: z + Math.sign(z || 1) * 0 }); return [w.x, w.z, y, c]; };
// az álló csatorna síkjára vetített pont; y a világban
export const onPlate = (e, x, y) => face(e, x, y, PLATE + OFF * 16, code(e));
// → a kábelbilincs helye ott, ahová a célkereszt az elemen mutat, vagy null, ha oda nem tehető
export function clipAt(e, p) {
  const q = toLocal(e, p), [w, d] = ELEMENTS[e.type].size(e.p).map((v) => v * 8), L = snap(q.x, 1);
  if (e.type === 'falszakasz') { if (Math.abs(Math.abs(q.z) - 2) > 0.3 || p.y < 0.15 || p.y > e.p.hgt - 0.05) return null; const s = q.z > 0 ? 1 : -1; return face(e, clamp(L, -w + 1, w - 1), snap(p.y, V16), s * (2 + OFF * 16), 1 + (e.rot + (s > 0 ? 0 : 2)) % 4); }
  if (!isTray(e)) return null;
  if (upright(e)) { const y0 = e.p.h, v = vertical(e); return onPlate(e, v ? clamp(q.x, -2.2, 2.2) : clamp(L, -w, w), v ? clamp(snap(p.y, V16), y0 + 0.03, y0 + e.p.len) : clamp(snap(p.y, V16 / 2), y0 + 0.11, y0 + 0.39)); }
  const r = e.p.alak === 'egyenes' ? toWorld(e, { x: clamp(L, -w, w), z: Math.abs(q.z) > 2.2 ? Math.sign(q.z) * 3 : 0 }) : toWorld(e, { x: clamp(q.x, -w, w), z: clamp(q.z, -d, d) }); return e.p.h > 0 ? [r.x, r.z, e.p.h] : [r.x, r.z];
}
// (fekvő csatornában a közepe csak irányt ad, a pereme azt jelenti: itt lép ki oldalt)
// a kód felületének kifelé mutató iránya a világban
export const normalOf = (c) => [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]][(c - 1) % 10];
// Falra célozva így kerülhet fel: laposan vízszintesen, laposan függőlegesen (idomnál a négy állása), végül konzolon
export function wallModes(alak) {
  const lap = (o) => Object.assign({ mod: 'sik', irany: 'vizsz', konz: '0' }, o), konz = (k) => ({ mod: 'fekvo', irany: 'vizsz', konz: String(k) });
  return alak === 'egyenes' ? [lap(), lap({ irany: 'fugg' }), konz(0)] : alak === 'kereszt' ? [lap(), konz(0)] : [...['a', 'b', 'c', 'd'].map((allas) => lap({ allas })), ...[0, 1, 2, 3].map(konz)];
}
export const modeOf = (p) => Math.max(0, wallModes(p.alak).findIndex((m) => Object.keys(m).every((k) => m[k] === p[k])));
export const MODE_NAME = (p) => (p.mod === 'sik' ? (p.alak === 'egyenes' ? (p.irany === 'fugg' ? 'laposan, függőlegesen' : 'laposan, vízszintesen') : 'laposan') : 'konzolon, vízszintesen');
