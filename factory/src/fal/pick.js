// Gyakorlófal – mire mutat a célkereszt (sugár mm-ben): csatlakozó, gomb, bilincs, kábel, elem vagy a fal
import { PARTS, sizeOf } from './parts.js';
import { toWall, toItem, bodyRect, isAir, cablesAt, portPos } from './model.js';

const CLIP = 21;      // a bilincs megfogható sugara (mm): nagyobb a látottnál, hogy könnyű legyen eltalálni
export function pick(doc, ropes, o, d, opt) {
  opt = opt || {};
  // pont távolsága a sugártól és a sugár menti távolság
  const near = (x, y, z) => { const a = x - o[0], b = y - o[1], c = z - o[2], t = a * d[0] + b * d[1] + c * d[2]; return [t, Math.hypot(a - d[0] * t, b - d[1] * t, c - d[2] * t)]; };
  const at = (z) => { if (Math.abs(d[2]) < 1e-6) return null; const t = (z - o[2]) / d[2]; return t > 0 ? [o[0] + d[0] * t, o[1] + d[1] * t, t] : null; };
  let best = null, score = 1;
  for (const it of doc.items) for (const p of PARTS[it.type].ports(it.p)) {
    if (opt.kind && p.kind !== opt.kind) continue;
    const air = p.kind === 'air', [x, y] = toWall(it, p.x + (air ? p.dir[0] * 8 : 0), p.y + (air ? p.dir[1] * 8 : 0)), n = air ? 0 : cablesAt(doc, [it.id, p.k]).length, q = near(x, y, air ? p.z : p.z + (n ? 6 + n * 12 : 0)), s = q[1] / (air ? 15 : p.kind === 'bus' ? 20 : 12.5);
    if (q[0] > 0 && s < score) { score = s; best = { k: 'port', id: it.id, port: p, ref: [it.id, p.k], t: q[0], x, y }; }
  }
  // a gépelemek csatlakozói a csarnokban (Mester mód): távolról nézve nagyobb a megfogható környezetük
  for (const it of doc.field || []) for (const p of PARTS[it.type].ports(it.p)) {
    if (opt.kind && p.kind !== opt.kind) continue; const e = portPos(doc, [it.id, p.k]); if (!e) continue;
    const q = near(e.x - e.dir[0] * 12, e.y - e.dir[1] * 12, e.z - e.dir[2] * 12), s = q[1] / Math.min(75, 32 + q[0] * 0.008); if (q[0] > 0 && s < score && e.dir[0] * d[0] + e.dir[1] * d[1] + e.dir[2] * d[2] < 0.35) { score = s; best = { k: 'port', id: it.id, port: p, ref: [it.id, p.k], t: q[0], x: e.x, y: e.y, z: e.z, field: true }; }
  }
  const w = at(0), wall = w ? { x: w[0], y: w[1] } : null;
  if (best || opt.kind) return Object.assign(best || { k: 'fal' }, { wall });
  const onPlate = wall && doc.field ? Math.abs(wall.x) < 1750 && wall.y > -200 && wall.y < 1900 : true;
  for (const it of doc.items) for (const op of PARTS[it.type].ops(it.p)) { const h = at(sizeOf(it.type, it.p).d + (op.screen ? 1 : 8)); if (!h) continue; const [x, y] = toItem(it, h[0], h[1]); if (Math.abs(x - op.x) <= op.w / 2 && Math.abs(y - op.y) <= op.h / 2) return { k: 'op', id: it.id, op, t: h[2], wall, uv: op.screen ? [(x - op.x) / op.w + 0.5, 0.5 - (y - op.y) / op.h] : null }; }
  let body = null;
  for (const it of doc.items) {
    const r = bodyRect(it), z = sizeOf(it.type, it.p).d; let t0 = 0, t1 = Infinity;
    [[r[0], r[2]], [r[1], r[3]], [0, z]].forEach(([a, b], i) => { if (Math.abs(d[i]) < 1e-9) { if (o[i] < a || o[i] > b) t1 = -1; return; } const p = (a - o[i]) / d[i], q = (b - o[i]) / d[i]; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); });
    if (t0 <= t1 && t0 > 0 && (!body || t0 < body.t)) body = { k: 'elem', id: it.id, t: t0, wall };
  }
  let cab = null, cs = 1; const lim = body ? body.t + 4 : w && onPlate ? w[2] + 5 : Infinity;
  for (const c of doc.cables) {
    const r = ropes.map.get(c.id); if (!r) continue; const rad = isAir(doc, c) ? 12 : 8;
    for (const [i, q] of c.clips.entries()) { const m = near(q[0], q[1], r.r + 3); if (m[0] > 0 && m[1] < CLIP && m[1] / CLIP * 0.5 < cs && m[0] < lim + 30) { cs = m[1] / CLIP * 0.5; cab = { k: 'bilincs', id: c.id, clip: i, t: m[0], wall }; } }
    for (let i = 0; i + 1 < r.n; i++) for (const f of [0, 0.5]) { const k = i * 3, m = near(...[0, 1, 2].map((j) => r.pos[k + j] * (1 - f) + r.pos[k + 3 + j] * f)); if (m[0] > 0 && m[0] < lim && m[1] / rad < cs) { cs = m[1] / rad; cab = { k: 'kabel', id: c.id, node: i, t: m[0], wall }; } }
  }
  if (doc.routes) for (const r of doc.routes.values()) {
    if (r.own) for (const [i, n] of r.at.entries()) { const k = n * 3, m = near(r.pos[k], r.pos[k + 1], r.pos[k + 2]); if (m[0] > 0 && m[0] < lim && m[1] < 40 && m[1] / 80 < cs) { cs = m[1] / 80; cab = { k: 'bilincs', id: r.of, clip: i, floor: true, t: m[0], wall }; } }
    for (let i = 0; i + 1 < r.n; i++) { const k = i * 3, a = near(r.pos[k], r.pos[k + 1], r.pos[k + 2]); if (a[0] < 0 || a[0] > lim || a[1] > 130) continue; for (const f of [0, 0.25, 0.5, 0.75]) { const m = near(...[0, 1, 2].map((j) => r.pos[k + j] * (1 - f) + r.pos[k + 3 + j] * f)), q = m[1] / Math.min(30, 12 + m[0] * 0.003); if (q < cs) { cs = q; cab = { k: 'kabel', id: r.of, node: i, floor: true, t: m[0], wall }; } } }
  }
  if (doc.field && !cab && !body && !onPlate) return { k: 'fal', wall, t: Infinity };
  return cab || body || { k: 'fal', wall };
}
