// Mester mód – kis szerelőlap és kábelcsatorna: egy másik elem (szalag lába, henger állványa, fal, szekrény) függőleges síkjára szerelhető, és vele együtt mozog.
// A felszerelt elem.on = { id, x, z, rot }: a hordozó, és a helye a hordozó saját rendszerében (voxel). Nincs on: a saját állványán áll.
import { gridOf, overlaps } from '../collide.js';
import { normalizeParams } from '../scene.js';
import { toLocal, toWorld } from '../grab.js';

import { isTray, vertical } from './tray.js';
import { isCabinet } from './place.js';

const V = 1 / 16, snap = (v, s) => Math.round(v / s) * s;
export const isPlate = (e) => e.type === 'szerelolap', mountable = (e) => isPlate(e) || isTray(e);
const BACK = (e) => (isPlate(e) ? 3 : e.p.mod === 'sik' ? 2 : 4);      // a hátlap (konzol) síkja az elem közepétől, voxel
const facing = (e) => (e.rot + (isTray(e) ? +e.p.konz || 0 : 0)) % 4;      // merre néz a felszerelt elem: a sík kifelé mutató iránya
const tall = (e) => (isPlate(e) ? e.p.hh : e.p.mod !== 'sik' ? 0.18 : vertical(e) ? e.p.len : 0.5), STEP = (e) => (isPlate(e) ? { s: V, h: V, lo: 0.25 } : { s: 0.25, h: 0.125, lo: 0 });
const top = (host, e) => (host.type === 'falszakasz' ? Math.min(2.5, host.p.hgt - tall(e)) : 2.5);
const N = [[0, 1], [1, 0], [0, -1], [-1, 0]];      // a lap előre mutató iránya elforgatásonként [x, z]
const onOf = (host, e) => { const q = toLocal(host, e); return { id: host.id, x: Math.round(q.x * 100) / 100, z: Math.round(q.z * 100) / 100, rot: (e.rot - host.rot + 4) % 4 }; };
const at = (e, tarto, o) => Object.assign({}, e, o, { id: e.id || '#', p: normalizeParams(e.type, Object.assign({}, e.p, { tarto }, o && o.h !== undefined ? { h: o.h } : {})) });
// hozzáér-e a hátlap a hordozó álló részéhez: egy voxellel hátrébb már belelógna
export const touches = (host, e) => overlaps(Object.assign(at(e, 'fal'), { x: e.x - N[facing(e)][0] * V, z: e.z - N[facing(e)][1] * V }), host);
// álló rész van-e a megcélzott pont mögött (a mozgó kocsi, tolólap, robotkar nem hordozhat lapot)
export function solid(host, p, n) {
  const g = gridOf(host), i = Math.floor((p.x - n[0] * V / 2) * 16 + 1e-6) - Math.round(host.x * 16) - g.x, j = Math.floor(p.y * 16) - g.y, k = Math.floor((p.z - n[1] * V / 2) * 16 + 1e-6) - Math.round(host.z * 16) - g.z;
  return i >= 0 && j >= 0 && k >= 0 && i < g.w && j < g.h && k < g.d && g.c[i + g.w * (j + g.h * k)] === 1;
}
// Kábelbilincs egy elem állványán, keretén, burkolatán: a célzott függőleges felület pontja [x, z, y, kód] (mint a tray.js-ben), vagy null
const OFF = 0.02;
export function clipOn(host, p, normal) {
  if (!normal || Math.abs(normal.y) > 0.1) return null; const i = N.findIndex((n) => n[0] * normal.x + n[1] * normal.z > 0.98); if (i < 0 || p.y < 0.1 || !solid(host, p, N[i])) return null;
  const n = N[i], r = (v) => Math.round(v * 1000) / 1000; return [r(n[0] ? p.x + n[0] * OFF : p.x), r(n[1] ? p.z + n[1] * OFF : p.z), r(p.y), i + 1];
}
// melyik elemen van egy ilyen bilincs
export const hostOf = (elems, w) => elems.find((e) => { const n = N[(w[3] - 1) % 10]; return Math.hypot(e.x - w[0], e.z - w[1]) < 9 && solid(e, { x: w[0] - n[0] * OFF, y: w[2], z: w[1] - n[1] * OFF }, n); }) || null;
// az elem helye a megcélzott síkon: { x, z, rot, p, on } vagy null; ha a pálya alja vagy más útban van, a legközelebbi szabad magasságra csúszik
export function mountSpot(host, p, normal, e) {
  if (!normal || isPlate(host) || isTray(host) || Math.abs(normal.y) > 0.1) return null; const f = N.findIndex((n) => n[0] * normal.x + n[1] * normal.z > 0.98); if (f < 0) return null;
  const n = N[f], S = STEP(e), rot = (f + 4 - (isTray(e) ? +e.p.konz || 0 : 0)) % 4; if (!solid(host, p, n) || isTray(e) && isCabinet(host) && f === host.rot) return null;
  const B = BACK(e) * V, o = n[0] ? { x: snap(p.x, V) + n[0] * B, z: snap(p.z, S.s) } : { x: snap(p.x, S.s), z: snap(p.z, V) + n[1] * B }, hi = top(host, e), h0 = Math.max(S.lo, Math.min(hi, snap(p.y - tall(e) / 2, S.h)));
  let best = null; for (let k = 0; k <= 40 && !best; k++) { const h = h0 + (k & 1 ? -1 : 1) * ((k + 1) >> 1) * S.h; if (h < S.lo || h > hi) continue; const q = at(e, 'fal', Object.assign({ rot, h }, o)); if (touches(host, q) && !overlaps(q, host)) best = q; }
  return best && { x: best.x, z: best.z, rot, p: best.p, on: onOf(host, best) };
}
// felszerelt elem csúsztatása a saját síkjában; null, ha már nem ér hozzá a hordozójához
export function slideSpot(host, e, x, z, y) {
  const S = STEP(e), q = at(e, 'fal', { x: snap(x, S.s), z: snap(z, S.s), h: Math.max(S.lo, Math.min(top(host, e), snap(y, S.h))) }); if (N[facing(e)][0]) q.x = e.x; else q.z = e.z; return touches(host, q) && !(isTray(e) && overlaps(q, host)) ? { x: q.x, z: q.z, rot: e.rot, p: q.p, on: onOf(host, q) } : null;
}
export const planeOf = (e) => { const n = N[facing(e)], B = BACK(e) * V; return { n: [n[0], 0, n[1]], at: [e.x - n[0] * B, 0, e.z - n[1] * B] }; };
// ugyanott másképp felszerelve (laposan, függőlegesen, konzolon): p az új beállítás; { x, z, rot, p, on } vagy null
export function reseat(host, e, p) {
  const f = planeOf(e), n = { x: f.n[0], y: 0, z: f.n[2] }, y = e.p.h + tall(e) / 2, q = Object.assign({}, e, { p: normalizeParams(e.type, Object.assign({}, e.p, p)) }), W = e.p.alak === 'egyenes' && !vertical(e) ? e.p.len / 2 : 0.25;
  // a keskeny hordozón a sík pontja nem biztos, hogy éppen a közepe előtt van
  for (let k = 0; k <= W; k += V) for (const s of k ? [1, -1] : [1]) for (const dy of [0, -0.15, 0.15]) { const w = mountSpot(host, { x: f.at[0] + (n.z ? s * k : 0), y: y + dy, z: f.at[2] + (n.x ? s * k : 0) }, n, q); if (w) return w; }
  return null;
}
// a már falon lévő csatorna hordozója (régi fájl), vagy undefined
export const hostFor = (elems, e) => elems.find((o) => o !== e && !mountable(o) && Math.hypot(o.x - e.x, o.z - e.z) < 12 && touches(o, e) && !overlaps(e, o));
export const attach = (e, host) => { e.on = onOf(host, e); };
export const riders = (elems, ids) => elems.filter((e) => e.on && ids.includes(e.on.id) && !ids.includes(e.id)).map((e) => e.id);
export function release(e) { delete e.on; e.p = normalizeParams(e.type, Object.assign({}, e.p, { tarto: 'allvany', konz: '0' })); }
// leszerelés kézzel: a saját állványának talpa a sík elé kell, hogy férjen
export function takeOff(e) { const n = N[facing(e)], d = (isPlate(e) ? 3 : e.p.mod === 'sik' ? 2 : 0) * V; release(e); e.x += n[0] * d; e.z += n[1] * d; }
// Változás után: a hordozóval együtt mozog, ami rajta van; ami lekerült róla (elhúzták, törölték alóla), az állványra áll. ids: amit a felhasználó mozgatott
export function settle(elems, ids) {
  for (const e of elems) {
    if (!mountable(e)) continue; const host = e.on && elems.find((q) => q.id === e.on.id); if (!host) { if (e.on || isPlate(e) && e.p.tarto !== 'allvany') release(e); continue; }
    if (!ids.includes(e.id) || ids.includes(host.id)) { const w = toWorld(host, e.on); Object.assign(e, { x: snap(w.x, V), z: snap(w.z, V), rot: (host.rot + e.on.rot) % 4 }); }
    if (!touches(host, e)) release(e); else e.on = onOf(host, e);
  }
}
