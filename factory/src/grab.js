// Mozgatás megfogva: elemek és a robot betanított pontjai. Az egér (felülnézet) és a célkereszt (séta) is ezt használja, a hívó csak azt mondja meg, hová mutat.
// env = { A (scene, sim, undo, redo), view, snap() a visszavonáshoz, touched() változás után, toast }; mértékek cellában.
import { pairs } from './collide.js';
import { LIMIT, normalizeParams } from './scene.js';
import { solve, why } from './scara.js';
import { onGrid } from './mester/magnet.js';

export const SNAP = 0.25, TURN = 15;      // elem lépése cellában, robotpont forgatása fokban
const NEAR = 0.3;                         // ennyin belül a pont egy álló darab közepére ugrik
const lim = (v) => Math.max(-LIMIT, Math.min(LIMIT, v)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const axes = (e) => { const a = e.rot * Math.PI / 2; return [Math.round(Math.cos(a)), Math.round(Math.sin(a))]; };
// a csarnok pontja az elem saját koordinátáiban, voxelben (és vissza)
export function toLocal(e, w) { const [c, s] = axes(e), dx = w.x - e.x, dz = w.z - e.z; return { x: (dx * c - dz * s) * 16, z: (dx * s + dz * c) * 16 }; }
export function toWorld(e, q) { const [c, s] = axes(e); return { x: e.x + (q.x * c + q.z * s) / 16, z: e.z + (q.z * c - q.x * s) / 16 }; }

// Célkereszttel fogott dolog helye a padlón: lefelé nézve közelebb jön, fölfelé távolodik. Laposan nézve egy képzeletbeli
// meredekebb síkon mozog, különben a látóhatár közelében egy apró egérmozdulattól messzire ugrana.
export function carry(from, cam, pitch) {
  const d = Math.hypot(from.x - cam.x, from.z - cam.z), a0 = Math.max(0.34, Math.atan2(cam.y - from.y, d)), H = d * Math.tan(a0);
  return (c, yaw, p) => { const r = clamp(H / Math.tan(clamp(a0 + pitch - p, 0.09, 1.5)), 0.4, 12); return { x: c.x - Math.sin(yaw) * r, z: c.z - Math.cos(yaw) * r }; };
}

export function createGrab(env) {
  const { A, view } = env, G = { on: null };
  const elem = (id) => A.scene.elems.find((e) => e.id === id);
  const all = (ids) => (env.riders ? ids.concat(env.riders(ids)) : ids), settle = (ids) => env.settle && env.settle(ids);      // a rászerelt lapok vele mozognak
  G.elems = (ids, from) => { if (env.hold) env.hold(ids); G.on = { k: 'elem', ids, from, org: ids.map((id) => { const e = elem(id); return { e, x: e.x, z: e.z, rot: e.rot, p: e.p, on: e.on }; }), before: env.snap(), had: pairs(A.scene.elems, all(ids)), ok: null, bad: null, dx: 0, dz: 0 }; };
  G.mark = (id, n, from) => { const e = elem(id), q = e.p.points.find((o) => o.n === n); G.on = { k: 'mark', id, n, from, e, p0: e.p, at: toWorld(e, q), before: env.snap() }; view.setHot(G.on); aim(q); };
  G.point = () => { const g = G.on; return g && g.k === 'mark' ? g.e.p.points.find((o) => o.n === g.n) : null; };
  G.why = () => { const q = G.point(); return q ? why(G.on.e.p, q) : ''; };
  // álló gépnél a kar is odafordul
  const aim = (q) => { const g = G.on; if (!A.sim) view.poseArm(g.id, q && solve(g.e.p, q)); };
  function setPoint(o) {
    const g = G.on, q = G.point(), l = structuredClone(g.e.p.points); Object.assign(l.find((a) => a.n === g.n), o);
    const p = normalizeParams(g.e.type, Object.assign({}, g.e.p, { points: l })), r = p.points.find((a) => a.n === g.n); if (r.x === q.x && r.z === q.z && r.rot === q.rot) return;
    g.e.p = p; aim(r); view.drawMarks(); if (env.moved) env.moved(g.e, r);
  }
  function check() {
    const g = G.on, find = () => { settle(g.ids); return [...pairs(A.scene.elems, all(g.ids))].find(([k]) => !g.had.has(k)); }; let bad = find();
    // csatornát csatornára húzva fölé kerül
    if (bad && g.org.length === 1 && env.lift) { const e = g.org[0].e, p = env.lift(e, bad[1][0] === e ? bad[1][1] : bad[1][0]); if (p) { const was = e.p; e.p = p; const b = find(); if (b) { e.p = was; settle(g.ids); } else { bad = null; g.lifted = true; } } }
    g.bad = bad ? bad[1] : null;
    if (!bad) g.ok = g.org.map((o) => [o.e.x, o.e.z, o.e.rot, o.e.p, o.e.on]); view.setBad(!!bad); view.sync(A.scene.elems);
  }
  // p: ahová a fogás pontja került
  // env.spot: a szabadon álló elem helye a mutatott ponthoz ({ x, z }: a rácson, vagy egy másik csatornával egy vonalban), vagy null
  // env.wall: a falra szerelhető elem helye, ha épp falra mutatsz ({ x, z, rot, p })
  G.to = (p) => {
    const g = G.on; if (!g) return; const o1 = g.k === 'elem' && g.org.length === 1 && g.org[0], w1 = o1 && env.wall && env.wall(o1);
    if (w1) { if (!g.wall) g.wall = { rot: o1.e.rot }; if (o1.e.x !== w1.x || o1.e.z !== w1.z || o1.e.rot !== w1.rot || JSON.stringify([o1.e.p, o1.e.on]) !== JSON.stringify([w1.p, w1.on])) { Object.assign(o1.e, w1); g.dx = null; check(); } return; }
    if (!p) return;
    // a falról elnézve az állványról vagy a padlóról hozott elem újra olyan, mint előtte volt
    if (g.wall) { if (!o1.on) { delete o1.e.on; o1.e.p = o1.p; o1.e.rot = g.wall.rot; } g.wall = null; }
    const dx = p.x - g.from.x, dz = p.z - g.from.z;
    if (g.k === 'elem') { let x = Math.round(dx / SNAP) * SNAP, z = Math.round(dz / SNAP) * SNAP; const q = o1 && env.spot && Math.hypot(dx, dz) > 0.08 && env.spot(o1.e, o1.x + dx, o1.z + dz); if (q) { x = q.x - o1.x; z = q.z - o1.z; } if (x === g.dx && z === g.dz) return; g.dx = x; g.dz = z; if (g.lifted) { g.org[0].e.p = g.org[0].p; g.lifted = false; } for (const o of g.org) { o.e.x = lim(o.x + x); o.e.z = lim(o.z + z); } check(); return; }
    let w = { x: g.at.x + dx, z: g.at.z + dz };
    if (A.sim) { let d = NEAR; for (const q of A.sim.parts) { const r = Math.hypot(q.pos.x - w.x, q.pos.z - w.z); if (r < d && Math.hypot(q.pos.x - q.pPos.x, q.pos.z - q.pPos.z) < 5e-4) { d = r; g.part = q; } } w = d < NEAR ? g.part.pos : w; }
    setPoint(toLocal(g.e, w));
  };
  G.turn = (k = 1) => {
    const g = G.on; if (!g) return;
    if (g.k === 'mark') { let r = G.point().rot + k * TURN; if (r > 180) r -= 360; else if (r <= -180) r += 360; setPoint({ rot: r }); } else if (g.org.length === 1) { const e = g.org[0].e; if (env.turn && env.turn(e, k)) { g.org[0].d = null; check(); return; } e.rot = (e.rot + 4 - k) % 4; if (e.p.len) [e.x, e.z] = onGrid(e, e.x, e.z); check(); }
  };
  // keep = false: minden vissza az eredeti helyére
  G.end = (keep = true) => {
    const g = G.on; if (!g) return; G.on = null;
    if (g.k === 'mark') { view.poseArm(g.id, null); view.setHot(null); if (!keep) { g.e.p = g.p0; view.drawMarks(); } }
    else {
      view.setBad(false); const back = () => g.org.map((o) => [o.x, o.z, o.rot, o.p, o.on]), put = !keep ? back() : g.bad ? g.ok || back() : null;
      if (put) { g.org.forEach((o, i) => { [o.e.x, o.e.z, o.e.rot, o.e.p, o.e.on] = put[i]; }); settle(g.ids); view.sync(A.scene.elems); }
      if (keep && g.bad) env.toast(`Ide nem fér el: ${g.bad[0].name} és ${g.bad[1].name} egymásba lógna.`, 'warn');
    }
    if (env.snap() !== g.before) { A.undo.push(g.before); if (A.undo.length > 100) A.undo.shift(); A.redo = []; env.touched(); } else if (env.idle) env.idle();
    if (keep && g.k === 'mark') { const s = why(g.e.p, g.e.p.points.find((o) => o.n === g.n)); if (s) env.toast(`A ${g.n}. pont itt nem érhető el: ${s}.`, 'warn'); }
  };
  return G;
}
