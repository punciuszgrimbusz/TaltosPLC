// Mester mód – a kábelcsatornák alátámasztása. A lábak helye a jelenettől függ: láb nem mehet át másik csatornán, lábon vagy gépelemen. Ami útban lenne, az
// arrébb kerül; ha nincs hová, akkor két eset van. A másikhoz csatlakozó csatornát az tartja, a másik fölött futót pedig áthidalók kötik az alsóhoz:
// az alsó két peremén álló pár láb, köztük keresztrúd, így az alsó csatorna belseje szabad marad. A dokumentumba ebből semmi nem kerül.
import { gridOf } from '../collide.js';
import { trayLeg, trayLegs } from '../elements.js';
import { toLocal, toWorld } from '../grab.js';
import { run } from './merge.js';
import { buildNet, openings } from './net.js';
import { isTray } from './tray.js';

const SHIFT = 16, CLOSE = 6;      // ennyit mehet arrébb egy láb; ennél közelebb a csatlakozó csatorna lábához nem kell külön (voxel)
const cut = (a, b) => [0, 1, 2].every((k) => a.lo[k] < b.hi[k] && b.lo[k] < a.hi[k]);
const box = (lo, hi) => ({ lo: [0, 1, 2].map((k) => Math.min(lo[k], hi[k])), hi: [0, 1, 2].map((k) => Math.max(lo[k], hi[k])) });
// [x, y, z, w, h, d] az elem saját rendszerében ↔ a csarnok voxelei
const toHall = (e, q) => { const p = (x, y, z) => { const w = toWorld(e, { x, z }); return [Math.round(w.x * 16), y, Math.round(w.z * 16)]; }; return box(p(q[0], q[1], q[2]), p(q[0] + q[3], q[1] + q[4], q[2] + q[5])); };
const toElem = (e, b) => { const p = (a) => { const q = toLocal(e, { x: a[0] / 16, z: a[2] / 16 }); return [Math.round(q.x), a[1], Math.round(q.z)]; }, c = box(p(b.lo), p(b.hi)); return [...c.lo, ...c.hi.map((v, k) => v - c.lo[k])]; };
// van-e a dobozban tömör rész egy gépelemből
function filled(e, b) {
  const g = gridOf(e), o = [Math.round(e.x * 16) + g.x, g.y, Math.round(e.z * 16) + g.z], s = [g.w, g.h, g.d], a = [0, 1, 2].map((k) => Math.max(0, b.lo[k] - o[k])), z = [0, 1, 2].map((k) => Math.min(s[k], b.hi[k] - o[k]));
  for (let k = a[2]; k < z[2]; k++) for (let j = a[1]; j < z[1]; j++) for (let i = a[0]; i < z[0]; i++) if (g.c[i + g.w * (j + g.h * k)]) return true; return false;
}
const topOpen = (R) => (R.T.vert ? true : R.T.open.includes(1));      // álló csatornánál: fölfelé nyitott-e

function place(elems) {
  const trays = elems.filter(isTray), rest = elems.filter((e) => !isTray(e)), out = new Map(), placed = []; if (!trays.some((e) => e.p.h > 0)) return out;
  const runs = trays.map((e) => { const R = run(e); R.top = R.hi[1]; if (R.T.lid) { R.hi[R.n] += R.T.N[R.n] > 0 ? 1 : 0; R.lo[R.n] -= R.T.N[R.n] < 0 ? 1 : 0; R.top = R.hi[1]; } return R; });
  const net = buildNet(trays), kin = new Map(trays.map((e) => [e, new Set()])), tie = (l) => { for (const a of l) for (const b of l) if (a !== b) kin.get(a).add(b); }; for (const T of net.trays) tie(T.src); for (const j of net.joins) tie([...new Set([...j.a.src, ...j.b.src])]);
  const order = runs.map((R, i) => [R, i]).sort((a, b) => a[0].e.p.h - b[0].e.p.h || a[1] - b[1]).map((q) => q[0]);
  for (const R of order) {
    const { e } = R, xs = trayLegs(e.p), wall = e.p.tarto === 'fal', mine = [], put = (l) => { for (const b of l) { mine.push(b); placed.push({ e, b }); } };
    const free = (l) => l.every((b) => !runs.some((Q) => Q !== R && cut(b, Q)) && !placed.some((q) => cut(b, q.b)) && !rest.some((o) => Math.abs(o.x - e.x) < 12 && Math.abs(o.z - e.z) < 12 && filled(o, b)));
    const h = xs.length > 1 ? e.p.len * 8 : 4, own = [], near = (b) => placed.some((q) => kin.get(e).has(q.e) && Math.hypot(b.lo[0] + b.hi[0] - q.b.lo[0] - q.b.hi[0], b.lo[2] + b.hi[2] - q.b.lo[2] - q.b.hi[2]) < CLOSE * 2); let lost = false;
    for (const x of xs) {
      // a konzol talplemeze mögött fal kell; ahol a szomszéd csatorna lába a közelben van, ott nem kell másik
      const at = (d) => trayLeg(e.p, x + d).map((q) => toHall(e, q)), back = (l) => { const f = (e.rot + +e.p.konz) % 4, n = [[0, 1], [1, 0], [0, -1], [-1, 0]][f], m = (v) => [v[0] - n[0], v[1], v[2] - n[1]]; return rest.some((o) => filled(o, { lo: m(l[0].lo), hi: m(l[0].hi) })); };
      if (!wall && near(at(0)[0])) continue; let got = null;
      for (let k = 0; k <= SHIFT * 2 && !got; k++) { const d = (k & 1 ? 1 : -1) * ((k + 1) >> 1), u = x + d; if (d && (u < -h || u > h - 2 || +e.p.konz & 1 && wall || own.some((v) => Math.abs(v - u) < 10) || xs.some((v) => v !== x && Math.abs(v - u) < 10))) continue; const l = at(d); if (free(l) && (!d || !wall || back(l))) { got = l; own.push(u); } }
      if (got) put(got); else lost = true;
    }
    if (lost && !wall) for (const Q of runs) {
      // áthidaló arra a csatornára, amelyik közvetlenül alatta van
      const y = R.lo[1], a = [0, 0, 0], b = [0, 0, 0]; for (const k of [0, 2]) { a[k] = Math.max(R.lo[k], Q.lo[k]); b[k] = Math.min(R.hi[k], Q.hi[k]); }
      if (Q === R || Q.top >= y || a[0] >= b[0] || a[2] >= b[2] || kin.get(e).has(Q.e) || Q.T.up && topOpen(Q)) continue; if (runs.some((o) => o !== Q && o !== R && o.top > Q.top && o.lo[1] < y && o.lo[0] < b[0] && o.hi[0] > a[0] && o.lo[2] < b[2] && o.hi[2] > a[2])) continue;
      const long = Q.T.long, u = long ? Q.ax : R.ax === 1 ? 0 : R.ax, v = 2 - u, w = long ? 2 : 1, len = b[u] - a[u], spots = !long ? [a[u], b[u] - 1] : len < 6 ? [a[u]] : len > 40 ? [a[u] + 1, (a[u] + b[u] >> 1) - 1, b[u] - 3] : [a[u] + 1, b[u] - 3];
      const part = (p, v0, v1, y0, y1) => { const lo = [0, y0, 0], hi = [0, y1, 0]; lo[u] = p; hi[u] = p + w; lo[v] = v0; hi[v] = v1; return { lo, hi }; }, mid = Q.lo[v] + Q.hi[v] >> 1;
      const gate = (p) => [...(y - 1 > Q.top ? Q.T.up ? [part(p, mid - 1, mid + 1, Q.top, y - 1)] : [part(p, Q.lo[v], Q.lo[v] + 1, Q.top, y - 1), part(p, Q.hi[v] - 1, Q.hi[v], Q.top, y - 1)] : []), Q.T.up ? part(p, Math.min(mid - 1, a[v]), Math.max(mid + 1, b[v]), y - 1, y) : part(p, Q.lo[v], Q.hi[v], y - 1, y)];
      for (const p of spots) for (let k = 0; k <= 16; k++) { const s = p + (k & 1 ? 1 : -1) * ((k + 1) >> 1); if (s < a[u] || s + w > b[u] || !long && k) continue; if (mine.some((o) => Math.abs((o.lo[u] + o.hi[u]) / 2 - s - w / 2) < (long ? 8 : 4) && o.lo[v] < b[v] && o.hi[v] > a[v])) break; const l = gate(s); if (free(l)) { put(l); break; } }
    }
    out.set(e.id, mine.map((b) => toElem(e, b)));
  }
  return out;
}
let memo = {};      // húzás közben képkockánként kérik
// → elem-azonosító → a csatorna lábainak dobozai (elements.js: labak)
export function legsOf(elems) { const key = JSON.stringify(elems.map((e) => [e.id, e.type, e.x, e.z, e.rot, e.p])); if (memo.key !== key) memo = { key, out: place(elems) }; return memo.out; }
// a megjelenítéshez: a csatornák nyílásai, átmenetei (net.js) és lábai
export function fittings(elems) { const open = new Map(openings(elems)); for (const [id, labak] of legsOf(elems)) open.set(id, Object.assign({}, open.get(id), { labak })); return open; }
// ugyanazok az elemek a tényleges lábakkal: a séta és a lógó kábelek ezekbe ütköznek
export function withLegs(elems) { const l = legsOf(elems); return l.size ? elems.map((e) => (l.has(e.id) ? Object.assign({}, e, { p: Object.assign({}, e.p, { labak: l.get(e.id) }) }) : e)) : elems; }
