// Elemek helye a csarnok negyedméteres rácsán, és a kábelcsatornák egy vonalba igazítása (Mester mód).
// A rácson nem az elem közepe, hanem a két vége ül: a 2,25 m hosszú pálya vagy csatorna közepe ezért nyolcad méterre eshet.
import { ELEMENTS } from '../elements.js';
import { run } from './merge.js';
import { isTray } from './tray.js';

const S = 0.25, V = 1 / 16, NEAR = 0.2, AROUND = 0.5, ABOVE = 1.6;      // ennyit húz magához; ennyivel odébb lévő szomszédhoz igazodik: vízszintesen és magasságban (m)
const r5 = (v) => Math.round(v * 1e5) / 1e5;
// a hossza mentén x (0) vagy z (2) irányú-e az elem
const along = (e) => (e.rot & 1 ? 2 : 0);
// az elem közepének eltolása a rácshoz képest [x, z]
export function phase(e) { const l = e.p && e.p.len, f = l && !(l * 4 % 2 === 0) && ELEMENTS[e.type].size(e.p)[0] === l ? S / 2 : 0; return along(e) ? [0, f] : [f, 0]; }
export const gridAt = (v, ph, s = S) => r5(Math.round((v - ph) / s) * s + ph);
export const onGrid = (e, x, z) => { const [a, b] = phase(e); return [gridAt(x, a), gridAt(z, b)]; };
// Hossz változásakor a közép úgy csúszik, hogy a végei a rácson maradjanak; ahol az egyik vég útban van valaminek, a másik felé nő: a kipróbálandó helyek [x, z]
export function resized(e, was) {
  const d = (e.p.len - was.p.len) / 2, k = along(e) ? 1 : 0, c = [e.x, e.z], put = (v) => { const q = c.slice(); q[k] = r5(c[k] + v); return q; }; if (!d || phase(e)[0] === phase(was)[0] && phase(e)[1] === phase(was)[1]) return [put(0), put(d), put(-d)];
  // felváltva az egyik, majd a másik vége mozdul
  const off = Math.abs(gridAt(c[k], 0) - c[k]) > 0.1 ? -1 : 1; return [put(off * S / 2), put(-off * S / 2), put(d), put(-d)];
}
const ends = (P, k) => [P.lo[k] / 16, P.hi[k] / 16];
// A csatorna helye a mutatott (x, z) pont közelében: { x, z, to: akihez igazodott }. axes: melyik irányban mozoghat (0: x, 2: z)
export function magnet(elems, e, x, z, axes = [0, 2], skip) {
  const raw = { 0: x, 2: z }, [a, b] = phase(e), out = { 0: axes.includes(0) ? gridAt(x, a) : x, 2: axes.includes(2) ? gridAt(z, b) : z }, P = run(Object.assign({}, e, { x: Math.round(x * 16) * V, z: Math.round(z * 16) * V })), to = new Set();
  const gap = (Q, k) => Math.max(Q.lo[k] - P.hi[k], P.lo[k] - Q.hi[k]) / 16, l = elems.filter((o) => isTray(o) && o.id !== e.id && !(skip && skip(o)) && Math.hypot(o.x - x, o.z - z) < 14).map(run).filter((Q) => gap(Q, 0) < AROUND && gap(Q, 2) < AROUND && gap(Q, 1) < ABOVE);
  const c0 = { 0: Math.round(x * 16) * V, 2: Math.round(z * 16) * V };
  for (const k of axes) {
    const [lo, hi] = ends(P, k); let best = null;
    for (const Q of l) {
      const [u, v] = ends(Q, k), far = Math.max(0, gap(Q, 1)) * 0.03, mid = (u + v - lo - hi) / 2, mine = P.ax === k, same = Q.ax === k;
      const offer = (d, w) => { const t = c0[k] + d, s = Math.abs(t - raw[k]); if (s <= NEAR && (!best || s + far + w < best.c - 1e-9)) best = { t, c: s + far + w, o: Q.e, grid: Math.abs(t - out[k]) < 1e-4 }; };
      // keresztben a két közép, a hossza mentén a végek kerülnek egy vonalba; a hosszú csatorna végéhez a keresztező is hozzáér
      if (!mine || !same) offer(mid, 0); if (mine) { offer(u - hi, same ? 0 : 0.02); offer(v - lo, same ? 0 : 0.02); if (same) { offer(u - lo, 0.02); offer(v - hi, 0.02); } else { offer(u - lo, 0.03); offer(v - hi, 0.03); } } else if (same) { offer(u - lo, 0.02); offer(v - hi, 0.02); offer(u - hi, 0.02); offer(v - lo, 0.02); }
    }
    if (best) { out[k] = r5(Math.round(best.t * 16) * V); if (P.ax !== k || !best.grid) to.add(best.o); }
  }
  return { x: out[0], z: out[2], to: [...to][0] || null };
}
