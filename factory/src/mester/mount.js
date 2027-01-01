// Mester mód – kis szerelőlap és kábelcsatorna: egy másik elem (szalag lába, henger állványa, fal, szekrény) függőleges síkjára szerelhető, és vele együtt mozog.
// A felszerelt elem.on = { id, x, z, rot }: a hordozó, és a helye a hordozó saját rendszerében (voxel). Nincs on: a saját állványán áll.
import { gridOf, overlaps } from '../collide.js';
import { normalizeParams } from '../scene.js';
import { toLocal, toWorld } from '../grab.js';

import { gridAt, magnet, phase } from './magnet.js';
import { isTray, vertical } from './tray.js';
import { isCabinet } from './place.js';
import { follow, holds, isSensor, perched, unperch } from './sense.js';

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
export const touches = (host, e) => overlaps(Object.assign(at(e, 'fal'), { x: e.x - N[facing(e)][0] * V, z: e.z - N[facing(e)][1] * V }), host, true);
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
// elems: a jelenet elemei, ha a csatorna a közeli csatornákhoz is igazodjon
export function mountSpot(host, p, normal, e, elems) {
  if (!normal || isPlate(host) || isTray(host) || isSensor(host) && host.on || Math.abs(normal.y) > 0.1) return null; const f = N.findIndex((n) => n[0] * normal.x + n[1] * normal.z > 0.98); if (f < 0) return null;
  const n = N[f], S = STEP(e), rot = (f + 4 - (isTray(e) ? +e.p.konz || 0 : 0)) % 4; if (!solid(host, p, n) || isTray(e) && isCabinet(host) && f === host.rot) return null;
  const B = BACK(e) * V, o = n[0] ? { x: snap(p.x, V) + n[0] * B, z: snap(p.z, S.s) } : { x: snap(p.x, S.s), z: snap(p.z, V) + n[1] * B }, hi = top(host, e), h0 = Math.max(S.lo, Math.min(hi, snap(p.y - tall(e) / 2, S.h)));
  if (isTray(e)) Object.assign(o, inLine(elems, at(e, 'fal', { rot, h: h0, x: n[0] ? o.x : p.x, z: n[0] ? p.z : o.z }), n));
  let best = null; for (let k = 0; k <= 40 && !best; k++) { const h = h0 + (k & 1 ? -1 : 1) * ((k + 1) >> 1) * S.h; if (h < S.lo || h > hi) continue; const q = at(e, 'fal', Object.assign({ rot, h }, o)); if (touches(host, q) && !overlaps(q, host)) best = q; }
  return best && { x: best.x, z: best.z, rot, p: best.p, on: onOf(host, best) };
}
// a síkja mentén a rácson, vagy egy közeli csatornával egy vonalban
function inLine(elems, q, n) { const k = n[0] ? 2 : 0; if (elems) { const m = magnet(elems, q, q.x, q.z, [k]); return { x: m.x, z: m.z }; } const [a, b] = phase(q); return k ? { x: q.x, z: gridAt(q.z, b) } : { x: gridAt(q.x, a), z: q.z }; }
// felszerelt elem csúsztatása a saját síkjában (elems: amihez igazodhat, null: pontosan oda); null, ha már nem ér hozzá a hordozójához
export function slideSpot(host, e, x, z, y, elems) {
  const S = STEP(e), q = at(e, 'fal', { x: snap(x, S.s), z: snap(z, S.s), h: Math.max(S.lo, Math.min(top(host, e), snap(y, S.h))) }), n = N[facing(e)]; if (elems === null) Object.assign(q, { x, z }); else if (isTray(e)) Object.assign(q, inLine(elems, Object.assign({}, q, { x, z }), n)); if (n[0]) q.x = e.x; else q.z = e.z; return touches(host, q) && !(isTray(e) && overlaps(q, host)) ? { x: q.x, z: q.z, rot: e.rot, p: q.p, on: onOf(host, q) } : null;
}
export const planeOf = (e) => { const n = N[facing(e)], B = BACK(e) * V; return { n: [n[0], 0, n[1]], at: [e.x - n[0] * B, 0, e.z - n[1] * B] }; };
// ugyanott másképp felszerelve (laposan, függőlegesen, konzolon): p az új beállítás; { x, z, rot, p, on } vagy null
export function reseat(host, e, p) {
  const f = planeOf(e), n = { x: f.n[0], y: 0, z: f.n[2] }, y = e.p.h + tall(e) / 2, q = Object.assign({}, e, { p: normalizeParams(e.type, Object.assign({}, e.p, p)) }), W = e.p.alak === 'egyenes' && !vertical(e) ? e.p.len / 2 : 0.25;
  // a keskeny hordozón a sík pontja nem biztos, hogy éppen a közepe előtt van
  for (let k = 0; k <= W; k += V) for (const s of k ? [1, -1] : [1]) for (const dy of [0, -0.15, 0.15]) { const w = mountSpot(host, { x: f.at[0] + (n.z ? s * k : 0), y: y + dy, z: f.at[2] + (n.x ? s * k : 0) }, n, q); if (w) return w; }
  return null;
}
// ---- csatorna csatornára: a már lerakott csatorna is felület, a következő fölé, alá vagy vele egy szintben keresztbe kerül. A lábakat, áthidalókat a legs.js adja ----
const GAP = 0.375, clearOf = (elems, e) => !elems.some((o) => o.id !== e.id && Math.hypot(o.x - e.x, o.z - e.z) < 18 && overlaps(e, o));
export const levelUp = (o) => o.p.h + (o.p.mod !== 'sik' ? GAP : vertical(o) ? o.p.len : 0.625);
// o: a megcélzott, állványon vagy a padlón álló csatorna, p: a célzott pont, below: alulról nézi → a lehetséges helyek [{ key, name, x, z, rot, p }], csak ami elfér
export function stackSpots(elems, o, p, e, below) {
  const q = toLocal(o, p), side = o.p.mod === 'sik', long = e.p.alak === 'egyenes', a0 = snap(q.x / 16, 0.25), a = o.p.alak !== 'egyenes' || vertical(o) || Math.abs(a0) <= (long && e.p.len === o.p.len ? 0.5 : 0.25) ? 0 : a0, w = toWorld(o, { x: a * 16, z: 0 }), out = [];
  const base = { mod: side ? 'sik' : 'fekvo', irany: vertical(o) ? 'fugg' : 'vizsz', konz: '0', tarto: 'allvany' }, tr = side ? [{ rot: o.rot, p: {} }] : long ? [{ rot: o.rot, p: {} }, { rot: (o.rot + 1) % 4, p: {}, x: true }] : [0, 1, 2, 3].map((k) => ({ rot: (o.rot + k) % 4, p: {}, n: k }));
  if (side && !long) tr.push(...['b', 'c', 'd'].map((allas, k) => ({ rot: o.rot, p: { allas }, n: k + 1 }))); const mk = (key, name, t, h, more) => { const v = Object.assign({}, e, { id: e.id || '#', x: w.x, z: w.z, rot: t.rot, p: normalizeParams(e.type, Object.assign({}, e.p, base, t.p, { h }, more)) }); delete v.on; return Math.abs(v.p.h - h) < 1e-6 && { key: key + (t.x ? 'x' : t.n || ''), name, x: v.x, z: v.z, rot: v.rot, p: v.p, v }; };
  const seek = (key, name, t, h, d, more) => { for (; h >= 0 && h <= 2.5; h += d) { const c = mk(key, name, t, h, more); if (c && clearOf(elems, c.v)) { delete c.v; out.push(c); return; } } };
  const up = () => { for (const t of tr) seek('fel', t.x ? 'fölötte, keresztben' : 'fölötte', t, levelUp(o), 0.125); }, down = () => { const l = !side ? GAP : vertical(o) && long ? Math.min(3, e.p.len) : 0.625; for (const t of tr) seek('le', t.x ? 'alatta, keresztben' : 'alatta', t, o.p.h - l, -0.125); };
  const cross = () => { if (side && long) { const v = !vertical(o), len = Math.min(3, e.p.len), h = Math.max(0, Math.min(2.5, snap(p.y - (v ? len / 2 : 0.25), 0.125))), c = mk('ker', 'keresztben, egy szintben', tr[0], h, { irany: v ? 'fugg' : 'vizsz' }); if (c && clearOf(elems, c.v)) { delete c.v; out.push(c); } } else for (const t of long ? tr.slice(1) : tr) { const c = mk('ker', long ? 'keresztben, egy szintben' : 'egy szintben', t, o.p.h); if (c && clearOf(elems, c.v)) { delete c.v; out.push(c); } } };
  if (below) { down(); up(); cross(); } else { up(); cross(); down(); } return out;
}
// a másik csatornába ütköző elem magasabbra emelve, vagy null: így húzva is a másik fölé kerül
export function liftOver(elems, e, o) { if (!isTray(e) || !isTray(o) || e.on) return null; for (let h = Math.ceil(levelUp(o) * 8) / 8; h <= 2.5; h += 0.125) { const p = normalizeParams(e.type, Object.assign({}, e.p, { h })); if (clearOf(elems, Object.assign({}, e, { p }))) return p; } return null; }
// a falon a már ott lévő csatorna fölé csúsztatva: q a mountSpot eredménye
export function raise(elems, host, e, q) { const v = (o) => Object.assign({}, e, o, { id: e.id || '#' }), bad = (o) => elems.some((t) => t.id !== e.id && isTray(t) && overlaps(v(o), t)); if (!q || !bad(q)) return q; for (let h = q.p.h + 0.125; h <= top(host, v(q)); h += 0.125) { const w = slideSpot(host, v(q), q.x, q.z, h, null); if (w && !bad(w)) return w; } return q; }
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
    if (isSensor(e)) { const host = e.on && perched(e.p) && elems.find((q) => q.id === e.on.id); if (!host) { if (e.on || perched(e.p)) unperch(e); continue; } if (!ids.includes(e.id) || ids.includes(host.id)) follow(host, e); else e.on = Object.assign(onOf(host, e), { h: e.on.h }); if (!holds(host, e)) unperch(e); continue; }
    if (!mountable(e)) continue; const host = e.on && elems.find((q) => q.id === e.on.id); if (!host) { if (e.on || isPlate(e) && e.p.tarto !== 'allvany') release(e); continue; }
    if (!ids.includes(e.id) || ids.includes(host.id)) { const w = toWorld(host, e.on); Object.assign(e, { x: snap(w.x, V), z: snap(w.z, V), rot: (host.rot + e.on.rot) % 4 }); }
    if (!touches(host, e)) release(e); else e.on = onOf(host, e);
  }
}
