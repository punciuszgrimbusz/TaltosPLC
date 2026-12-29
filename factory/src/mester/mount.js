// Mester mód – kis szerelőlap: egy másik elem (szalag lába, henger állványa, fal, szekrény) függőleges síkjára szerelhető, és vele együtt mozog.
// A lap elem.on = { id, x, z, rot }: a hordozó, és a lap helye a hordozó saját rendszerében (voxel). Nincs on: a lap a saját állványán áll.
import { gridOf, overlaps } from '../collide.js';
import { normalizeParams } from '../scene.js';
import { toLocal, toWorld } from '../grab.js';

const V = 1 / 16, snap = (v, s) => Math.round(v / s) * s, BACK = 3;      // a hátlap síkja a lap közepétől, voxel
export const isPlate = (e) => e.type === 'szerelolap';
const N = [[0, 1], [1, 0], [0, -1], [-1, 0]];      // a lap előre mutató iránya elforgatásonként [x, z]
const onOf = (host, e) => { const q = toLocal(host, e); return { id: host.id, x: Math.round(q.x * 100) / 100, z: Math.round(q.z * 100) / 100, rot: (e.rot - host.rot + 4) % 4 }; };
const at = (e, tarto, o) => Object.assign({}, e, o, { id: e.id || '#', p: normalizeParams(e.type, Object.assign({}, e.p, { tarto }, o && o.h !== undefined ? { h: o.h } : {})) });
// hozzáér-e a hátlap a hordozó álló részéhez: egy voxellel hátrébb már belelógna
export const touches = (host, e) => overlaps(Object.assign(at(e, 'fal'), { x: e.x - N[e.rot][0] * V, z: e.z - N[e.rot][1] * V }), host);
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
// a lap helye a megcélzott síkon: { x, z, rot, p, on } vagy null; ha a pálya alja vagy más útban van, a legközelebbi szabad magasságra csúszik
export function mountSpot(host, p, normal, e) {
  if (!normal || isPlate(host) || Math.abs(normal.y) > 0.1) return null; const rot = N.findIndex((n) => n[0] * normal.x + n[1] * normal.z > 0.98); if (rot < 0) return null;
  const n = N[rot]; if (!solid(host, p, n)) return null; const back = (v) => snap(v, V), o = n[0] ? { x: back(p.x) + n[0] * BACK * V, z: snap(p.z, V) } : { x: snap(p.x, V), z: back(p.z) + n[1] * BACK * V }, h0 = snap(p.y - e.p.hh / 2, V);
  let best = null; for (let k = 0; k <= 40 && !best; k++) { const h = h0 + (k & 1 ? -1 : 1) * ((k + 1) >> 1) * V; if (h < 0.25 || h > 2.5) continue; const q = at(e, 'fal', Object.assign({ rot, h }, o)); if (touches(host, q) && !overlaps(q, host)) best = q; }
  return best && { x: best.x, z: best.z, rot, p: best.p, on: onOf(host, best) };
}
// felszerelt lap csúsztatása a saját síkjában; null, ha már nem ér hozzá a hordozójához
export function slideSpot(host, e, x, z, y) {
  const q = at(e, 'fal', { x: snap(x, V), z: snap(z, V), h: Math.max(0.25, Math.min(2.5, snap(y, V))) }); if (N[e.rot][0]) q.x = e.x; else q.z = e.z; return touches(host, q) ? { x: q.x, z: q.z, rot: e.rot, p: q.p, on: onOf(host, q) } : null;
}
export const planeOf = (e) => ({ n: [N[e.rot][0], 0, N[e.rot][1]], at: [e.x - N[e.rot][0] * BACK * V, 0, e.z - N[e.rot][1] * BACK * V] });
export const riders = (elems, ids) => elems.filter((e) => e.on && ids.includes(e.on.id) && !ids.includes(e.id)).map((e) => e.id);
export function release(e) { delete e.on; e.p = normalizeParams(e.type, Object.assign({}, e.p, { tarto: 'allvany' })); }
// Változás után: a hordozóval együtt mozog a lapja; ami lekerült a hordozójáról (elhúzták, törölték alóla), az állványra áll. ids: amit a felhasználó mozgatott
export function settle(elems, ids) {
  for (const e of elems) {
    if (!isPlate(e)) continue; const host = e.on && elems.find((q) => q.id === e.on.id); if (!host) { if (e.on || e.p.tarto !== 'allvany') release(e); continue; }
    if (!ids.includes(e.id) || ids.includes(host.id)) { const w = toWorld(host, e.on); Object.assign(e, { x: snap(w.x, V), z: snap(w.z, V), rot: (host.rot + e.on.rot) % 4 }); }
    if (!touches(host, e)) release(e); else e.on = onOf(host, e);
  }
}
