// Gyakorlófal – mire mutat a célkereszt (sugár mm-ben): csatlakozó, gomb, bilincs, kábel, elem vagy a fal
import { PARTS, scaleOf, sizeOf } from './parts.js';
import { WALL_BOARD, boardOf, toWall, toItem, bodyRect, isAir, cablesAt, portPos, mates, PLUG } from './model.js';

const CLIP = 21;      // a bilincs megfogható sugara (mm): nagyobb a látottnál, hogy könnyű legyen eltalálni
// Több szerelőlapnál (Mester mód) mindegyiket a saját rendszerében nézzük, a gépelemeket és a padlón futó kábeleket a főszekrényében; a merev
// átszámítás miatt a sugár menti távolságok összevethetők. Amit egy közelebbi szerelőlap takar, nem célozható.
export function pick(doc, ropes, o, d, opt) {
  opt = opt || {}; if (!doc.boards) return pickOn(doc, ropes, o, d, opt, WALL_BOARD);
  const res = doc.boards.map((b) => { const r = b.in ? pickOn(doc, ropes, b.in(o), b.und(d), opt, b) : pickOn(doc, ropes, o, d, opt, b); r.board = b; return r; }), hit = res.filter((r) => r.plate).sort((a, b) => a.plate - b.plate)[0], lim = hit ? hit.plate + 60 : Infinity;
  res.push(pickOn(doc, ropes, o, d, opt, null)); const wall = (hit || res[0]).wall, near = res.filter((r) => r.k !== 'fal' && r.t < lim), rank = (r) => (r.k === 'port' ? r.s - 1e6 : r.t);
  return Object.assign(near.sort((a, b) => rank(a) - rank(b))[0] || { k: 'fal', t: hit ? hit.plate : Infinity }, { wall, over: hit ? hit.board : null });
}
function pickOn(doc, ropes, o, d, opt, bd) {
  const items = !bd ? [] : doc.boards ? doc.items.filter((i) => boardOf(doc, i.x) === bd) : doc.items;
  // pont távolsága a sugártól és a sugár menti távolság
  const near = (x, y, z) => { const a = x - o[0], b = y - o[1], c = z - o[2], t = a * d[0] + b * d[1] + c * d[2]; return [t, Math.hypot(a - d[0] * t, b - d[1] * t, c - d[2] * t)]; };
  // ugyanez foglalás nélkül, a kábelek sok pontjához: R[0] a sugár menti, R[1] a merőleges távolság
  const R = [0, 0], fast = (p, k, f) => { const g = 1 - f, a = p[k] * g + p[k + 3 * (f > 0)] * f - o[0], b = p[k + 1] * g + p[k + 1 + 3 * (f > 0)] * f - o[1], c = p[k + 2] * g + p[k + 2 + 3 * (f > 0)] * f - o[2], t = a * d[0] + b * d[1] + c * d[2], x = a - d[0] * t, y = b - d[1] * t, z = c - d[2] * t; R[0] = t; R[1] = Math.sqrt(x * x + y * y + z * z); return R; };
  const at = (z) => { if (Math.abs(d[2]) < 1e-6) return null; const t = (z - o[2]) / d[2]; return t > 0 ? [o[0] + d[0] * t, o[1] + d[1] * t, t] : null; };
  let best = null, score = 1;
  for (const it of items) for (const p of PARTS[it.type].ports(it.p)) {
    if (opt.kind && !mates(p.kind, opt.kind)) continue;
    // kétcsatornás aljzat: az egész egy célpont a benne ülő dugóval együtt
    if (p.pair) { const [x, y] = toWall(it, p.x, p.y), n = cablesAt(doc, [it.id, p.k]).length; for (let k = 0; k <= n; k++) { const q = near(x, y, p.z + k * PLUG), s = q[1] / 24; if (q[0] > 0 && s < score) { score = s; best = { k: 'port', s, id: it.id, port: p, ref: [it.id, p.k], ch: 0, t: q[0], x, y }; } } continue; }
    const air = p.kind === 'air', [x, y] = toWall(it, p.x + (air ? p.dir[0] * 8 * scaleOf(it.p) : 0), p.y + (air ? p.dir[1] * 8 * scaleOf(it.p) : 0)), n = air ? 0 : cablesAt(doc, [it.id, p.k]).length, q = near(x, y, air ? p.z : p.z + (n ? 6 + n * 12 : 0)), s = q[1] / scaleOf(it.p) / (air ? 15 : p.kind === 'bus' ? 20 : 12.5);
    if (q[0] > 0 && s < score) { score = s; best = { k: 'port', s, id: it.id, port: p, ref: [it.id, p.k], t: q[0], x, y }; }
  }
  // a gépelemek csatlakozói a csarnokban (Mester mód): távolról nézve nagyobb a megfogható környezetük
  for (const it of bd ? [] : doc.field || []) for (const p of PARTS[it.type].ports(it.p)) {
    if (opt.kind && !mates(p.kind, opt.kind)) continue; const e = portPos(doc, [it.id, p.k]); if (!e) continue;
    const q = near(e.x - e.dir[0] * 12, e.y - e.dir[1] * 12, e.z - e.dir[2] * 12), s = q[1] / Math.min(75, 32 + q[0] * 0.008); if (q[0] > 0 && s < score && e.dir[0] * d[0] + e.dir[1] * d[1] + e.dir[2] * d[2] < 0.35) { score = s; best = { k: 'port', s, id: it.id, port: p, ref: [it.id, p.k], t: q[0], x: e.x, y: e.y, z: e.z, field: true }; }
  }
  const w = bd && at(0), wall = w ? { x: w[0], y: w[1] } : null, onPlate = wall && doc.boards ? Math.abs(wall.x - bd.x0) < bd.w / 2 + 150 && wall.y > -200 && wall.y < bd.h + 200 : !!bd, plate = onPlate && w && d[2] < 0 ? w[2] : 0;
  if (best || opt.kind) return Object.assign(best || { k: 'fal' }, { wall, plate });
  for (const it of items) for (const op of PARTS[it.type].ops(it.p)) { const h = at(sizeOf(it.type, it.p).d + (op.screen ? 1 : 8)); if (!h) continue; const [x, y] = toItem(it, h[0], h[1]); if (Math.abs(x - op.x) <= op.w / 2 && Math.abs(y - op.y) <= op.h / 2) return { k: 'op', id: it.id, op, t: h[2], wall, plate, uv: op.screen ? [(x - op.x) / op.w + 0.5, 0.5 - (y - op.y) / op.h] : null }; }
  let body = null;
  for (const it of items) {
    const r = bodyRect(it), z = PARTS[it.type].duct && it.p.fedel !== 'zart' ? 5 : sizeOf(it.type, it.p).d; let t0 = 0, t1 = Infinity;
    [[r[0], r[2]], [r[1], r[3]], [0, z]].forEach(([a, b], i) => { if (Math.abs(d[i]) < 1e-9) { if (o[i] < a || o[i] > b) t1 = -1; return; } const p = (a - o[i]) / d[i], q = (b - o[i]) / d[i]; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); });
    if (t0 <= t1 && t0 > 0 && (!body || t0 < body.t)) body = { k: 'elem', id: it.id, t: t0, wall, plate };
  }
  let cab = null, cs = 1; const lim = body ? body.t + 4 : w && onPlate ? w[2] + 5 : Infinity;
  if (bd) for (const c of doc.cables) for (const key of [c.id, c.id + '^']) {
    const r = ropes.map.get(key); if (!r || r.board !== bd) continue; const rad = isAir(doc, c) ? 12 : 8;
    if (r.gl) { const m = near(r.gl.x, r.gl.y, r.gl.z); if (m[0] > 0 && m[1] < Math.max(26, r.gl.w * 0.7) && m[1] / 200 < cs) { cs = m[1] / 200; cab = { k: 'furat', id: c.id, end: r.gland === 2 ? 'a' : 'b', t: m[0], wall, plate }; } }
    for (const [node, k] of r.marks) { if (k < 0) continue; const i = r.ci[k], m = near(...r.pos.subarray(node * 3, node * 3 + 3)); if (m[0] > 0 && m[1] < CLIP && m[1] / CLIP * 0.5 < cs && m[0] < lim + 30) { cs = m[1] / CLIP * 0.5; cab = { k: 'bilincs', id: c.id, clip: i, t: m[0], wall, plate }; } }
    for (let i = 0; i + 1 < r.n; i++) for (let f = 0; f < 1; f += 0.5) { const m = fast(r.pos, i * 3, f); if (m[0] > 0 && m[0] < lim && m[1] / rad < cs) { cs = m[1] / rad; cab = { k: 'kabel', id: c.id, part: key, node: i, t: m[0], wall, plate }; } }
  }
  if (!bd && doc.routes) for (const r of doc.routes.values()) {
    if (r.own) for (const [i, n] of r.at.entries()) { const k = n * 3, m = near(r.pos[k], r.pos[k + 1], r.pos[k + 2]); if (m[0] > 0 && m[0] < lim && m[1] < 40 && m[1] / 80 < cs) { cs = m[1] / 80; cab = { k: 'bilincs', id: r.of, clip: i, floor: true, t: m[0], wall }; } }
    for (let i = 0; i + 1 < r.n; i++) { const k = i * 3, a = fast(r.pos, k, 0); if (a[0] < 0 || a[0] > lim || a[1] > 130) continue; for (let f = 0; f < 1; f += 0.25) { const m = fast(r.pos, k, f), q = m[1] / Math.min(30, 12 + m[0] * 0.003); if (q < cs) { cs = q; cab = { k: 'kabel', id: r.of, node: i, floor: true, t: m[0], wall }; } } }
  }
  return cab || body || { k: 'fal', wall, plate, t: plate || Infinity };
}
