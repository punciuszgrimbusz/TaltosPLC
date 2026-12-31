// Folyamatmodell: merevtest-fizika (Rapier) + az elemek működése. Three.js nélkül, Node-ban is fut (tesztek).
// Rögzített lépés: 10 ms. Egy lépés: bemenetek → PLC-ciklusok → kimenetek → mozgás → érzékelés.
import { ELEMENTS, PARTS, STEP, partMass, rails, legXs, curve, rayOf, colorDiff, signalsOf, stairLen, partSolids, canClose, closedBox } from './elements.js';
import { bitAddr } from './scene.js';
import { boxTop, solidsOf } from './collide.js';
import { ARM, elbow, home, level, solve, tip, topOf, turnTo } from './scara.js';

export const DT = 0.01, STEP_MS = 10;
const V = 1 / 16, GRAV = 16, MAX_PARTS = 150, PART_MU = 0.45;
// ütközési csoportok: [tagság, szűrő]
const G_FIX = 1, G_PART = 2, G_MOVE = 4;
const groups = (m, f) => ((m << 16) | f) >>> 0;
const FIX = groups(G_FIX, G_PART), PART = groups(G_PART, G_FIX | G_PART | G_MOVE), MOVE = groups(G_MOVE, G_PART);

// kvaterniók: elfordulás a függőleges tengely körül, szorzás, vektor elforgatása
const turn = (a) => ({ x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) });
const mul = (a, b) => ({ x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z });
const spin = (q, v) => { const r = mul(mul(q, { x: v.x, y: v.y, z: v.z, w: 0 }), { x: -q.x, y: -q.y, z: -q.z, w: q.w }); return { x: r.x, y: r.y, z: r.z }; };

export class Sim {
  constructor(R, scene, plc, seed) {
    this.R = R; this.scene = scene; this.plc = plc || null;
    this.world = new R.World({ x: 0, y: -GRAV, z: 0 });
    this.world.timestep = DT;
    this.ms = 0; this.parts = []; this.partOf = new Map(); this.nextPart = 1; this.rnd = (seed || 12345) >>> 0;
    this.force = new Map();       // jel → 0/1: kényszerített érték (hibaszimulálás)
    this.manual = new Map();      // kézi vezérlés: kimenet → 0/1
    this.sensed = new Map();      // bemenet → érzékelt érték
    this.grab = null; this.joined = 0; this.spawned = 0; this.lost = 0;
    const floor = this.world.createCollider(R.ColliderDesc.cuboid(20, 0.5, 20).setTranslation(0, -0.5, 0).setFriction(0.8).setCollisionGroups(FIX));
    void floor;
    this.insts = scene.elems.map((e) => this.makeInst(e));
    this.byId = new Map(this.insts.map((i) => [i.e.id, i]));
    this.rewire();
    this.sense();
  }
  // a jelek címeinek (újra)beolvasása – futás közben is átcímezhető
  rewire() {
    this.sigs = [];
    for (const i of this.insts) for (const s of signalsOf(i.e)) this.sigs.push({ key: i.e.id + '.' + s.key, dir: s.dir, a: i.e.io[s.key] ? bitAddr(i.e.io[s.key], s.dir) : null });
    this.sigMap = new Map(this.sigs.map((s) => [s.key, s]));
  }
  free() { this.world.free(); }
  random() { this.rnd = (Math.imul(this.rnd, 1664525) + 1013904223) >>> 0; return this.rnd / 4294967296; }

  // ---- jelek ----
  // bemenet a PLC felé: érzékelt érték, kényszerrel felülírva
  input(key) { return this.force.has(key) ? this.force.get(key) : this.sensed.get(key) || 0; }
  // kimenet a gép felé
  output(key) {
    if (this.force.has(key)) return this.force.get(key);
    if (this.scene.mode === 'kezi') return this.manual.get(key) || 0;
    const s = this.sigMap.get(key);
    return s && s.a && this.plc ? this.plc.out(s.a) : 0;
  }
  value(key) { const s = this.sigMap.get(key); return !s ? 0 : s.dir === 'I' ? this.input(key) : this.output(key); }

  // ---- felépítés ----
  toWorld(e, x, y, z) { const a = e.rot * Math.PI / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)); return { x: e.x + x * c + z * s, y, z: e.z - x * s + z * c }; }
  toLocal(e, p) { const a = e.rot * Math.PI / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a)), dx = p.x - e.x, dz = p.z - e.z; return { x: dx * c - dz * s, y: p.y, z: dx * s + dz * c }; }
  quat(e, tilt, yaw) {
    const a = e.rot * Math.PI / 4 + (yaw || 0) / 2, y = { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) };
    if (!tilt) return y;
    const zs = Math.sin(tilt / 2), zc = Math.cos(tilt / 2);   // y ⊗ z
    return { x: y.y * zs, y: y.y * zc, z: y.w * zs, w: y.w * zc };
  }
  // doboz az elem helyi koordinátáiban: közép (x, y, z), félméretek
  fixed(e, x, y, z, hx, hy, hz, friction, tilt, yaw) {
    const p = this.toWorld(e, x, y, z), d = this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(p.x, p.y, p.z).setRotation(this.quat(e, tilt, yaw)).setCollisionGroups(FIX);
    if (friction !== undefined) d.setFriction(friction).setFrictionCombineRule(friction < 0.2 ? this.R.CoefficientCombineRule.Min : this.R.CoefficientCombineRule.Average);
    return this.world.createCollider(d);
  }
  kinematic(e, x, y, z, hx, hy, hz, tilt) {
    const p = this.toWorld(e, x, y, z);
    const b = this.world.createRigidBody(this.R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z).setRotation(this.quat(e, tilt)));
    this.world.createCollider(this.R.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.3).setCollisionGroups(MOVE), b);
    return b;
  }
  // Hajtott felület: a test egy helyben marad, csak a felülete „fut” – a sebesség a súrlódásba számít, a helyét a gazdája lépésenként visszaállítja
  drive(at, rot) { return this.world.createRigidBody(this.R.RigidBodyDesc.kinematicVelocityBased().setTranslation(at.x, at.y, at.z).setRotation(rot)); }
  surface(desc, body) { return this.world.createCollider(desc.setFriction(1).setFrictionCombineRule(this.R.CoefficientCombineRule.Max).setDensity(0).setCollisionGroups(FIX), body); }
  // a hajtás sebessége felfutással; Fut + Vissza jelek
  ramp(i, e, acc = 6) { const o = (k) => this.output(e.id + '.' + k), t = o('Fut') ? (o('Vissza') ? -1 : 1) * e.p.speed : 0, dv = acc * DT; i.v += Math.max(-dv, Math.min(dv, t - i.v)); if (Math.abs(i.v) < 1e-9) i.v = 0; i.on = Math.abs(i.v) > 0.01; return i.v; }
  // van-e darab az adott világbeli pontban
  covers(w) {
    return this.parts.some((q) => {
      const x = w.x - q.pos.x, y = w.y - q.pos.y, z = w.z - q.pos.z, r = q.rot;      // a pont a darab saját tengelyein: q* ⊗ v ⊗ q
      const tx = -2 * (r.y * z - r.z * y), ty = -2 * (r.z * x - r.x * z), tz = -2 * (r.x * y - r.y * x);
      const a = x + r.w * tx - (r.y * tz - r.z * ty), b = y + r.w * ty - (r.z * tx - r.x * tz), c = z + r.w * tz - (r.x * ty - r.y * tx), s = q.spec;
      return Math.abs(b) <= s.h * V / 2 && (s.shape === 'henger' ? Math.hypot(a, c) <= s.w * V / 2 : Math.abs(a) <= s.w * V / 2 && Math.abs(c) <= s.d * V / 2);
    });
  }
  // egyenes pálya terelősínje és alátámasztása
  straight(e) {
    const p = e.p, h = p.h * V;
    rails(p).forEach((on, k) => { if (on) this.fixed(e, 0, h + 1.5 * V, (k ? 7.5 : -7.5) * V, p.len / 2, 1.5 * V, V / 2, 0.03); });
    if (p.legs === 'lab') { if (h > 0.4) this.fixed(e, 0, (h - 0.3) / 2, 0, p.len / 2 - 0.1, (h - 0.3) / 2, 0.45); }
    else if (p.legs === 'bak') for (const x of legXs(p.len)) for (const z of [-10, 10]) this.fixed(e, x * V + V - p.len / 2, h / 2 - 2 * V, z * V, V, h / 2 - 2 * V, V);
  }
  // ferde hasáb: x0..x1 között az alja a0 → a1, a teteje b0 → b1 (helyi koordináták az o ponthoz képest)
  wedge(x0, x1, a0, a1, b0, b1, z0, z1) { return this.R.ColliderDesc.convexHull(new Float32Array([z0, z1].flatMap((z) => [x0, a0, z, x0, b0, z, x1, a1, z, x1, b1, z]))); }
  makeInst(e) {
    const p = e.p, h = (p.h || 0) * V, i = { e, def: ELEMENTS[e.type], move: 0, prevMove: 0, pos: 0, prevPos: 0, v: 0, on: false };
    const [w, d] = i.def.size(p);
    const out = (k) => this.output(e.id + '.' + k), set = (k, v) => this.sensed.set(e.id + '.' + k, v ? 1 : 0);
    switch (e.type) {
      case 'szalag': case 'gorgos': {
        const c = this.toWorld(e, 0, h - 0.125, 0), dir = this.toWorld({ x: 0, z: 0, rot: e.rot }, 1, 0, 0), b = this.drive(c, this.quat(e));
        this.surface(this.R.ColliderDesc.cuboid(p.len / 2, 0.125, 0.5), b); this.straight(e);
        i.pre = () => { const v = this.ramp(i, e); b.setLinvel({ x: dir.x * v, y: 0, z: dir.z * v }, true); };
        i.post = () => { b.setTranslation(c, false); i.move += i.v * DT; };
        break;
      }
      case 'lejto': {
        // a felület a lejtő mentén fut; a darabot a súrlódás tartja, ezért álló pályán sem csúszik vissza
        const L = p.len / 2, rise = p.rise * V, k = rise / p.len, cs = 1 / Math.hypot(1, k), c = this.toWorld(e, 0, h, 0), dir = this.toWorld({ x: 0, z: 0, rot: e.rot }, 1, 0, 0), b = this.drive(c, this.quat(e));
        this.surface(this.wedge(-L, L, -0.25, rise - 0.25, 0, rise, -0.5, 0.5), b);
        const still = (d, mu) => { const w = this.toWorld(e, 0, 0, 0); d.setTranslation(w.x, w.y, w.z).setRotation(this.quat(e)).setCollisionGroups(FIX); if (mu) d.setFriction(mu).setFrictionCombineRule(this.R.CoefficientCombineRule.Min); this.world.createCollider(d); };
        rails(p).forEach((on, j) => { if (on) still(this.wedge(-L, L, h, h + rise, h + 3 * V, h + rise + 3 * V, (j ? 7 : -8) * V, (j ? 8 : -7) * V), 0.03); });
        if (p.legs === 'lab') { const t = (y) => Math.max(0.02, y - 0.3); still(this.wedge(0.1 - L, L - 0.1, 0, 0, t(h), t(h + rise), -0.45, 0.45)); }
        else if (p.legs === 'bak') for (const x of legXs(p.len)) { const y = h + k * (x * V + V) - 4 * V; if (y > 0) for (const z of [-10, 10]) this.fixed(e, x * V + V - L, y / 2, z * V, V, y / 2, V); }
        i.pre = () => { const v = this.ramp(i, e, 2.5) * cs;      // lágy indítás és megállás: a lejtőn a magas darab különben felborulna
          b.setLinvel({ x: dir.x * v, y: k * v, z: dir.z * v }, true); };
        i.post = () => { b.setTranslation(c, false); i.move += i.v * DT; };
        break;
      }
      case 'iv': {
        // a test a kanyar középpontja körül „forog”: a felület sebessége a sugárral nő, mint a kúpos görgőknél
        const k = curve(p), c = this.toWorld(e, k.cx, h - 0.125, k.cz), q0 = this.quat(e), b = this.drive(c, q0), n = 12, st = Math.PI / 2 / n, [bal, jobb] = rails(p);
        for (let j = 0; j < n; j++) {
          const pt = []; for (const fi of [j * st, (j + 1) * st]) for (const r of [k.R - 0.5, k.R + 0.5]) for (const y of [-0.125, 0.125]) { const q = k.at(r, fi); pt.push(q.x - k.cx, y, q.z - k.cz); }
          this.surface(this.R.ColliderDesc.convexHull(new Float32Array(pt)), b);
          for (const [on, r] of [[k.k > 0 ? bal : jobb, k.R + 0.5 - V / 2], [k.k > 0 ? jobb : bal, k.R - 0.5 + V / 2]]) if (on) { const q = k.at(r, (j + 0.5) * st); this.fixed(e, q.x, h + 1.5 * V, q.z, r * Math.tan(st / 2), 1.5 * V, V / 2, 0.03, 0, q.yaw); }
        }
        i.pre = () => b.setAngvel({ x: 0, y: -k.k * this.ramp(i, e) / k.R, z: 0 }, true);
        i.post = () => { b.setTranslation(c, false); b.setRotation(q0, false); i.move += i.v * DT; };
        break;
      }
      case 'fordito': {
        const c = this.toWorld(e, 0, h - 0.125, 0), b = this.drive(c, this.quat(e)), end = (p.turn === 'bal' ? 1 : -1) * Math.PI / 2, dir = () => { const a = e.rot * Math.PI / 2 + i.pos; return { x: Math.cos(a), z: -Math.sin(a) }; };
        this.surface(this.R.ColliderDesc.cylinder(0.125, 0.75), b);
        if (h > 0.6) this.fixed(e, 0, (h - 0.4) / 2, 0, 0.7, (h - 0.4) / 2, 0.7);
        i.pre = () => {
          const v = this.ramp(i, e), t = out('Fordul') ? end : 0, da = Math.PI / 2 / p.tout * DT, d = dir(), a0 = i.pos;
          i.pos = Math.abs(t - i.pos) <= da ? t : i.pos + Math.sign(t - i.pos) * da;
          b.setLinvel({ x: d.x * v, y: 0, z: d.z * v }, true); b.setAngvel({ x: 0, y: (i.pos - a0) / DT, z: 0 }, true);
        };
        i.post = () => { b.setTranslation(c, false); b.setRotation(this.quat(e, 0, i.pos), false); i.move += i.v * DT; };
        i.sense = () => { const d = dir(); set('Alap', Math.abs(i.pos) < 0.01); set('Elfordulva', Math.abs(i.pos - end) < 0.01); set('Darab', this.covers({ x: c.x + d.x * 3 * V, y: h + 2 * V, z: c.z + d.z * 3 * V })); };
        break;
      }
      case 'emelo': {
        const c = this.toWorld(e, 0, h - 0.125, 0), dir = this.toWorld({ x: 0, z: 0, rot: e.rot }, 1, 0, 0), b = this.drive(c, this.quat(e)), top = p.up * V, mid = p.levels === '3' ? p.mid * V : null, sw = 1.5 * V;
        this.surface(this.R.ColliderDesc.cuboid(p.len / 2, 0.125, 0.5), b);
        for (const z of [-7.5, 7.5]) this.world.createCollider(this.R.ColliderDesc.cuboid(p.len / 2, 1.5 * V, V / 2).setTranslation(0, 0.125 + 1.5 * V, z * V).setFriction(0.03).setFrictionCombineRule(this.R.CoefficientCombineRule.Min).setDensity(0).setCollisionGroups(FIX), b);
        const H = (p.h + p.up + 14) * V; for (const z of [-10.5, 10.5]) this.fixed(e, 0, H / 2, z * V, 3 * V, H / 2, 1.5 * V);
        i.vy = 0;
        i.pre = () => {
          const v = this.ramp(i, e), t = (out('Fel') ? 1 : 0) - (out('Le') ? 1 : 0), a = 8 * DT, y0 = i.pos;
          i.vy += Math.max(-a, Math.min(a, t * p.lift - i.vy));
          // darab van a kocsi alatt: nem megy rá, megáll fölötte
          if (i.vy < 0 && this.parts.some((q) => { const l = this.toLocal(e, q.pos), u = h + i.pos - 6 * V; return Math.abs(l.x) < p.len / 2 + 0.1 && Math.abs(l.z) < 0.6 && l.y < u && l.y + q.spec.h * V / 2 > u - 0.03; })) i.vy = 0;
          let y = i.pos + i.vy * DT;
          // megállás után a középső szintnél pontosan beáll
          if (!t && mid !== null && Math.abs(i.vy) < 1e-6 && Math.abs(y - mid) < 4 * V) y += Math.max(-0.3 * DT, Math.min(0.3 * DT, mid - y));
          if (y <= 0) { y = 0; i.vy = Math.max(0, i.vy); } else if (y >= top) { y = top; i.vy = Math.min(0, i.vy); }
          i.pos = y; b.setLinvel({ x: dir.x * v, y: (y - y0) / DT, z: dir.z * v }, true);
        };
        i.post = () => { b.setTranslation({ x: c.x, y: c.y + i.pos, z: c.z }, false); i.move += i.v * DT; };
        i.sense = () => { set('Lent', i.pos < V / 2); set('Fent', i.pos > top - V / 2); if (mid !== null) set('Kozep', Math.abs(i.pos - mid) < sw); set('Darab', this.covers({ x: c.x + dir.x * 3 * V, y: h + i.pos + 2 * V, z: c.z + dir.z * 3 * V })); };
        break;
      }
      case 'csuszda': {
        const { L, a, S } = ELEMENTS.csuszda.slope(p), cx = -L * V / 2, cy = (p.h - 2) * V;
        // a tálca saját tengelyén vett pont → helyi koordináta
        const at = (u, v) => [cx + (u * Math.cos(a) + v * Math.sin(a)) * V, cy + (-u * Math.sin(a) + v * Math.cos(a)) * V];
        const box = (u, v, z, hu, hv, hz) => { const [x, y] = at(u, v); this.fixed(e, x, y, z, hu * V, hv * V, hz * V, 0.03, -a); };
        box(S / 2, 0, 0, S / 2, 1, 8); box(S / 2, 3, -7.5, S / 2, 2.5, 0.5); box(S / 2, 3, 7.5, S / 2, 2.5, 0.5);
        break;
      }
      case 'asztal': this.fixed(e, 0, h / 2, 0, w / 2, h / 2, d / 2, 0.5); break;
      case 'lada': {
        const s = p.size / 2, hw = p.wall * V / 2, t = V / 2;
        for (const k of [-1, 1]) { this.fixed(e, k * (s - t), hw, 0, t, hw, s); this.fixed(e, 0, hw, k * (s - t), s, hw, t); }
        i.count = 0; i.kinds = {}; i.names = {};       // darabszám fajta és megnevezés szerint
        i.sense = () => {
          for (const q of this.parts) {
            const l = this.toLocal(e, q.pos);
            const inside = Math.abs(l.x) < s && Math.abs(l.z) < s && l.y < p.wall * V + 0.1;
            if (inside && q.bin !== e.id) { q.bin = e.id; q.binMs = this.ms; i.count++; i.kinds[q.kind] = (i.kinds[q.kind] || 0) + 1; i.names[q.spec.name] = (i.names[q.spec.name] || 0) + 1; }
            else if (!inside && q.bin === e.id) { q.bin = null; i.count--; i.kinds[q.kind]--; i.names[q.spec.name]--; }
            else if (inside && p.empty > 0 && this.ms - q.binMs >= p.empty * 1000) q.dead = true;
          }
        };
        break;
      }
      case 'adagolo': {
        const bin = i.def.bin(p), X = (bin.w / 2) * V, Y = (p.h + bin.y) * V, bag = p.items.flatMap((q) => Array(q.share).fill(q)); let nth = 0;
        for (const x of [-X, X]) for (const z of [-11 * V, 11 * V]) this.fixed(e, x, Y / 2, z, V, Y / 2, V);
        let left = 0, prev = false;
        i.pre = () => {
          const en = (p.mode === 'auto' && (!this.live || this.live(i))) || !!out('Adagol');
          if (en && !prev && left < 0) left = 0;
          prev = en; i.on = en; left -= DT;
          if (!en) return;
          if (left <= 1e-9) {
            const c = this.toWorld(e, 0, 0, 0), y = Y + 2 * V, r = Math.max(bin.w, bin.d) * V / 2 - 0.05;
            if (this.parts.some((q) => { const k = r + Math.max(q.spec.w, q.spec.d) * V / 2; return Math.abs(q.pos.x - c.x) < k && Math.abs(q.pos.z - c.z) < k && q.pos.y > p.h * V && q.pos.y < y + 0.7; })) return;   // még ott a darab: vár
            const q = bag[p.order === 'sor' ? nth % bag.length : Math.floor(this.random() * bag.length)];
            if (this.addPart(q, c.x, y + q.h * V / 2, c.z, e.rot)) { left = p.ival; nth++; }
          }
        };
        break;
      }
      case 'henger': {
        const S = p.stroke, L = (S * 16 + 5) * V;
        const ang = p.szog * Math.PI / 180, at = (x, y) => ELEMENTS.henger.turn(p, [x / V, y / V, 0]).map((q) => q * V), mid = at(L / 2 - S, (p.h + 4.5) * V), end = (k, d) => (i.e.fit && typeof i.e.fit[k] === 'number' ? i.e.fit[k] / 100 : d);
        this.fixed(e, mid[0], mid[1], 0, L / 2, 4 * V, 3 * V, undefined, ang); if (ang) this.fixed(e, mid[0], mid[1] / 2, -12.5 * V, 1.5 * V, mid[1] / 2, 1.5 * V);
        const y = (p.h + 5) * V, x0 = 6.5 * V, p0 = at(x0, y), b = this.kinematic(e, p0[0], p0[1], 0, 1.5 * V, 4 * V, 4 * V, ang);
        i.pre = () => {
          if (p.kind === 'ket') { const k = out('Ki'), v = out('Be'); if (k && !v) i.on = true; else if (v && !k) i.on = false; } else i.on = !!out('Ki');
          const dv = S / p.tout * DT;
          i.move = Math.max(0, Math.min(S, i.move + (i.on ? dv : -dv))); if (this.moveOf) i.move = this.moveOf(i, S);
          if (S - i.move < 1e-6) i.move = S; else if (i.move < 1e-6) i.move = 0;
          const q = at(x0 + i.move, y); b.setNextKinematicTranslation(this.toWorld(e, q[0], q[1], 0));
        };
        // az érzékelő a dugattyú mágnesét látja; a helye a hengeren (a löket %-ában) csak a Mester módban állítható
        const near = (k, d) => { const q = end(k, d) * S; return q <= 0.02 * S ? i.move <= 0.02 * S : q >= 0.98 * S ? i.move >= 0.98 * S : Math.abs(i.move - q) <= Math.max(0.04 * S, 0.03); };
        i.sense = () => { set('Hatul', near('hatul', 0)); set('Elol', near('elol', 1)); };
        break;
      }
      case 'kapu': {
        const top = 15 * V, y0 = (p.h + 22) * V, b = this.kinematic(e, 0, y0, 0, V, 6 * V, 8 * V);
        for (const z of [-11, 11]) this.fixed(e, 0, (p.h + 30) * V / 2, z * V, V, (p.h + 30) * V / 2, V);
        i.pre = () => {
          i.on = !!out('Zar');
          const dv = top / p.tout * DT, next = Math.max(0, Math.min(top, i.move + (i.on ? dv : -dv)));
          // ha darab van a lap alatt, a lap megáll fölötte (nem préseli a szalagba)
          const yb = (p.h + 16) * V - next;
          const hit = next > i.move && this.parts.some((q) => { const l = this.toLocal(e, q.pos); return Math.abs(l.x) < Math.max(q.spec.w, q.spec.d) * V / 2 + V && Math.abs(l.z) < 0.7 && l.y > p.h * V && l.y + q.spec.h * V / 2 > yb; });
          if (!hit) i.move = top - next < 1e-6 ? top : next;
          b.setNextKinematicTranslation(this.toWorld(e, 0, y0 - i.move, 0));
        };
        i.sense = () => set('Zarva', i.move >= top * 0.98);
        break;
      }
      case 'scara': this.scara(i, set, out); break;
      case 'utkozo': this.fixed(e, V, (p.h + p.hgt) * V / 2, 0, V, (p.h + p.hgt) * V / 2, 0.5, 0.1); break;
      case 'optikai': case 'induktiv': case 'szin': {
        const r = rayOf(e), y = r.y * V, metal = r.metal; i.range = r.len;
        if (r.down) { this.fixed(e, 0, y / 2 + 2 * V, 0, V, y / 2 + 2 * V, V); this.fixed(e, 0, y + 2 * V, r.z * V, 2 * V, 2 * V, 2 * V); } else if (p.tarto !== 'allvany') this.fixed(e, 0, y, 0, 2 * V, 2 * V, 2 * V); else this.fixed(e, 0, y / 2 + V, 0, 2 * V, y / 2 + V, 2 * V);
        const o = this.toWorld(e, r.x * V, y, r.z * V), f = this.toWorld({ x: 0, z: 0, rot: e.rot }, 1, 0, 0), ray = new this.R.Ray(o, r.down ? { x: 0, y: -1, z: 0 } : { x: f.x, y: 0, z: f.z });
        i.sense = () => {
          const hit = this.world.castRay(ray, r.len, true, undefined, groups(0xFFFF, G_PART | G_MOVE), undefined, undefined,
            metal ? (c) => { const q = this.partOf.get(c.parent() && c.parent().handle); return !!q && q.spec.metal; } : undefined);
          i.hit = hit ? hit.timeOfImpact : null; i.on = !!hit;
          if (e.type === 'szin') {
            const q = hit && this.partOf.get(hit.collider.parent() && hit.collider.parent().handle); i.color = q ? q.spec.color : null;      // csak a munkadarabnak van színe (a tolólap ismeretlen szín)
            for (const c of p.colors) set('Szin' + c.n, i.color && colorDiff(i.color, c.color) <= c.tol);
            set('Targy', hit);
          } else set('Jel', p.contact === 'NC' ? !hit : hit);
        };
        break;
      }
      case 'gomb': case 'kapcsolo': case 'vesz': {
        this.fixed(e, 0, 0.75, 0, 0.2, 0.75, 0.25);
        i.sense = () => { const nc = i.def.nc || p.contact === 'NC'; set(i.def.nc ? 'Ok' : 'Jel', nc ? !i.on : i.on); };
        break;
      }
      case 'oszlop': this.fixed(e, 0, p.hgt * V / 2, 0, 0.12, p.hgt * V / 2, 0.12); break;
      // a járószintről is lepattannak a darabok; a korlát és a lábak között átférnek
      case 'lepcso': { const L = stairLen(p) * V, n = p.top / STEP.h, d = STEP.d * V; for (let j = 0; j < n; j++) { const x0 = j * d - L / 2, x1 = j === n - 1 ? L / 2 : x0 + d; this.fixed(e, (x0 + x1) / 2, (j + 1) * STEP.h * V - V / 2, 0, (x1 - x0) / 2, V / 2, p.wid / 2); } break; }
      case 'hid': case 'podium': this.fixed(e, 0, p.top * V - 1.5 * V, 0, p.len / 2, 1.5 * V, p.wid / 2); break;
      case 'szekreny': this.fixed(e, 0, 1.06, 0, 0.25, 1.06, 0.5); break;
      case 'hmi': { const s = i.def.screen(p), t = (s.y + s.h / 2 + 2) * V; this.fixed(e, 0, t / 2, 0, 0.13, t / 2, (s.w / 2 + 2) * V); break; }
      case 'kerites': this.fixed(e, 0, 0.875, 0, p.len / 2, 0.875, 0.06); break;
    }
    return i;
  }
  press(id, down) {
    const i = this.byId.get(id);
    if (!i || !i.def.press) return;
    if (i.def.press === 'hold') i.on = down; else if (down) i.on = !i.on;
  }

  // ---- SCARA robot ----
  // i.j = [alsó kar, felső kar, szerszám állása, leeresztés]; i.held = a megfogott darab. A pontok menet közben is átírhatók (betanítás).
  scara(i, set, out) {
    const e = i.e, col = (topOf(e.p) + ARM.low) * V; this.fixed(e, 0, col / 2, 0, 0.35, col / 2, 0.35);
    i.j = i.pj = home(e.p); i.w = 0; i.touch = false; i.held = null; i.err = ''; i.top = topOf(e.p); i.low = e.p.h;      // low: a legutóbbi célpont magassága, eddig süllyed
    const same = (a, b) => [0, 1, 2].every((k) => Math.abs((k < 2 ? b[k] : turnTo(a[k], b[k])) - a[k]) < 1e-6);
    i.pre = () => {
      const p = e.p, on = p.points.filter((q) => out('P' + q.n)), goal = on.length === 1 ? solve(p, on[0]) : null, le = !!out('Le'), top = topOf(p), j = i.j.slice(); let there = !on.length;
      if (top !== i.top) { j[3] = Math.max(0, j[3] + (top - i.top) * V); i.top = top; }      // menet közben átírt magasság: a szerszám a helyén marad
      if (goal) i.low = level(p, on[0]); const lift = (top - i.low) * V;
      i.err = on.length > 1 ? 'Egyszerre több célpont kap jelet.' : on.length && !goal ? `A(z) ${on[0].n}. pontot nem éri el.` : '';
      if (goal) {
        there = same(j, goal);
        if (!there && j[3] > 0) { i.w = 0; if (le) i.err = 'Vízszintesen csak felhúzott Z-tengellyel indul: előbb a Le jelet kell elvenni.'; }
        else if (!there) {
          const d = [goal[0] - j[0], goal[1] - j[1], turnTo(j[2], goal[2]) - j[2]], D = Math.max(...d.map(Math.abs)), max = p.speed * Math.PI / 180, acc = max * 4;
          i.w = Math.min(i.w + acc * DT, max, Math.sqrt(2 * acc * D) + 0.02); const s = Math.min(D, i.w * DT) / D; for (let k = 0; k < 3; k++) j[k] += d[k] * s;
          const hit = this.armHit(i, j); if (hit && !this.armHit(i, i.j)) { i.err = 'Ütközne ezzel: ' + hit.name + '.'; i.w = 0; j.splice(0, 3, ...i.j.slice(0, 3)); } else if (same(j, goal)) { j.splice(0, 3, ...goal); i.w = 0; there = true; }
        }
      } else i.w = 0;
      const dz = p.zspeed * DT, down = le && there && !(on.length && !goal);
      if (!down) { j[3] = Math.max(0, j[3] - dz); i.touch = false; }
      else if (j[3] > lift + 1e-6) { j[3] = Math.max(lift, j[3] - dz); i.touch = false; }
      else { const want = Math.min(dz, lift - j[3]), free = want > 1e-9 ? this.room(i, want) : 0; i.touch = free < want - 1e-9; j[3] += free; if (lift - j[3] < 1e-6) j[3] = lift; }
      i.j = j; i.on = !!out('Fog');
      if (i.held && !i.on) this.release(i); if (i.on && !i.held) this.take(i);
      if (i.held) { const t = this.tool(i), r = i.rel, s = Math.sin(t.yaw), c = Math.cos(t.yaw); i.held.body.setNextKinematicTranslation({ x: t.x + r.x * c + r.z * s, y: t.y + r.y, z: t.z - r.x * s + r.z * c }); i.held.body.setNextKinematicRotation(mul(turn(t.yaw), r.q)); }
    };
    i.sense = () => {
      const p = e.p; for (const q of p.points) { const g = solve(p, q); set('Ott' + q.n, g && !i.w && same(i.j, g)); }
      set('Fent', i.j[3] <= 0); set('Lent', i.j[3] > 0 && (i.touch || i.j[3] >= (i.top - i.low) * V - 1e-6)); set('Fogva', !!i.held); set('Hiba', !!i.err);
    };
  }
  // a szerszám alja a világban
  tool(i) { const e = i.e, t = tip(e.p, i.j), y = topOf(e.p) * V - i.j[3]; return Object.assign(this.toWorld(e, t.x, y, t.z), { yaw: e.rot * Math.PI / 2 + i.j[2] }); }
  // melyik elembe érne a kar ebben a helyzetben (a látható voxelek szerint); a darabokat nem nézi
  armHit(i, j) {
    const e = i.e, p = e.p, y0 = topOf(p) * V, a = elbow(p, j), t = tip(p, j); i.solids = i.solids || solidsOf(this.scene.elems.filter((x) => x !== e));
    const at = (x, z, lo, hi, r) => { const w = this.toWorld(e, x, 0, z), b = boxTop(i.solids, w.x - r, lo, w.z - r, w.x + r, hi, w.z + r); return b && b.e; }, n = Math.ceil(p.reach * 2);
    for (let k = 1; k <= n; k++) { const s = k / n, h = at(a.x * s, a.z * s, y0 + ARM.low * V, y0 + (ARM.low + ARM.lowH) * V, 0.16) || at(a.x + (t.x - a.x) * s, a.z + (t.z - a.z) * s, y0 + ARM.up * V, y0 + (ARM.up + ARM.upH) * V, 0.16); if (h) return h; }
    const s = i.held && i.held.spec; return at(t.x, t.z, y0 + 0.01, y0 + ARM.up * V, V) || (s ? at(t.x, t.z, y0 - s.h * V + 0.01, y0 - 0.01, Math.min(s.w, s.d) * V / 2 - 0.03) : null);
  }
  // mennyit süllyedhet a szerszám (vagy a megfogott darab), amíg felfekszik valamire
  room(i, want) {
    const R = this.R, t = this.tool(i), q = i.held, GAP = 0.004, m = 0.012, F = groups(0xFFFF, G_FIX | G_PART | G_MOVE); let free = want;
    const cast = (pos, rot, shape) => { const h = this.world.castShape(pos, rot, { x: 0, y: -1, z: 0 }, shape, GAP, want + GAP, true, undefined, F, undefined, q ? q.body : undefined); if (h) free = Math.min(free, Math.max(0, h.time_of_impact)); };
    if (!q) cast({ x: t.x, y: t.y + V, z: t.z }, turn(t.yaw), new R.Cylinder(V, 1.5 * V));
    // oldalt egy hajszállal kisebb testtel tapogat, különben a mellette álló darabot is felfekvésnek venné
    else for (const b of partSolids(q.spec)) { const o = spin(q.rot, { x: b.x * V, y: b.y * V, z: b.z * V }); cast({ x: q.pos.x + o.x, y: q.pos.y + o.y, z: q.pos.z + o.z }, q.rot, b.round ? new R.Cylinder(b.h * V / 2, b.w * V / 2 - m) : new R.Cuboid(b.w * V / 2 - m, b.h * V / 2, b.d * V / 2 - m)); }
    return free;
  }
  take(i) {
    const t = this.tool(i), h = this.world.castRay(new this.R.Ray({ x: t.x, y: t.y + 0.02, z: t.z }, { x: 0, y: -1, z: 0 }), 0.05, true, undefined, groups(0xFFFF, G_PART)), q = h && this.partOf.get(h.collider.parent().handle);
    if (q && !this.insts.some((x) => x.held === q)) this.hold(i, q);
  }
  hold(i, q) {
    const t = this.tool(i), dx = q.pos.x - t.x, dz = q.pos.z - t.z, s = Math.sin(t.yaw), c = Math.cos(t.yaw);
    i.held = q; i.rel = { x: dx * c - dz * s, y: q.pos.y - t.y, z: dx * s + dz * c, q: mul(turn(-t.yaw), q.rot) }; q.body.setBodyType(this.R.RigidBodyType.KinematicPositionBased, true); this.slick(q, true);
  }
  // a megfogott darab súrlódás nélkül emelkedik, különben magával rántaná a mellé torlódott következőt
  slick(q, on) { const C = this.R.CoefficientCombineRule; for (let k = q.body.numColliders(); k--;) { const c = q.body.collider(k); c.setFriction(on ? 0 : PART_MU); c.setFrictionCombineRule(on ? C.Min : C.Average); } }
  release(i) { const b = i.held.body; this.slick(i.held, false); i.held = null; b.setBodyType(this.R.RigidBodyType.Dynamic, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); }
  // a helyére tett fedél bepattan: a két félből és a tartalmából egyetlen kész doboz lesz
  joinBoxes() {
    for (const lid of this.parts) if (lid.spec.shape === 'fedel' && !lid.dead) for (const a of this.parts) {
      if (a.dead || !canClose(a.spec, lid.spec)) continue;
      const inv = { x: -a.rot.x, y: -a.rot.y, z: -a.rot.z, w: a.rot.w }, at = (q) => spin(inv, { x: q.pos.x - a.pos.x, y: q.pos.y - a.pos.y, z: q.pos.z - a.pos.z }), d = at(lid), r = mul(inv, lid.rot), H = (a.spec.h + lid.spec.h) * V / 2;
      if (Math.hypot(d.x, d.z) > 1.6 * V || Math.abs(d.y - H) > 0.4 * V || 1 - 2 * (r.x * r.x + r.z * r.z) < 0.98) continue;
      const yaw = 2 * Math.atan2(r.y, r.w), odd = a.spec.w !== lid.spec.w ? Math.PI / 2 : 0, per = a.spec.w === a.spec.d ? Math.PI / 2 : Math.PI, off = yaw - odd - Math.round((yaw - odd) / per) * per; if (Math.abs(off) > 0.18) continue;
      const inside = this.parts.filter((q) => { if (q === a || q === lid || q.dead || this.insts.some((x) => x.held === q)) return false; const l = at(q); return Math.abs(l.x) < a.spec.w * V / 2 && Math.abs(l.z) < a.spec.d * V / 2 && l.y > -a.spec.h * V / 2 && l.y < H; });
      const up = spin(a.rot, { x: 0, y: lid.spec.h * V / 2, z: 0 }), n = this.addPart(closedBox(a.spec, lid.spec, inside.map((q) => q.spec)), a.pos.x + up.x, a.pos.y + up.y, a.pos.z + up.z, 0, true);
      n.body.setRotation(a.rot, true); n.body.setLinvel(a.body.linvel(), true); n.rot = n.pRot = a.rot; n.bin = a.bin; n.binMs = a.binMs; this.spawned--; this.joined++;
      for (const q of [a, lid, ...inside]) q.dead = true;
      const by = this.insts.filter((x) => x.held === a || x.held === lid); for (const x of by) x.held = null; if (by.length) this.hold(by[0], n);
      return;
    }
  }

  // ---- darabok ----
  // spec: darableírás (elements.js normalizePart) vagy egy alapdarab neve; rot: az adagoló állása (0..3)
  addPart(spec, x, y, z, rot, force) {
    if (this.parts.length >= MAX_PARTS && !force) return null;
    if (typeof spec === 'string') spec = PARTS[spec];
    const r = 0.02, a = (rot || 0) * Math.PI / 4, q0 = { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }, D = this.R.ColliderDesc;
    const b = this.world.createRigidBody(this.R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q0).setLinearDamping(0.05).setAngularDamping(0.4).setCanSleep(false).setCcdEnabled(true));
    const solids = partSolids(spec), vol = solids.reduce((s, o) => s + o.w * o.h * o.d, 0);
    for (const o of solids) {
      const col = o.round ? D.roundCylinder(o.h * V / 2 - r, o.w * V / 2 - r, r) : D.roundCuboid(o.w * V / 2 - r, o.h * V / 2 - r, o.d * V / 2 - r, r);
      this.world.createCollider(col.setTranslation(o.x * V, o.y * V, o.z * V).setMass(partMass(spec) * o.w * o.h * o.d / vol).setFriction(PART_MU).setRestitution(0.05).setCollisionGroups(PART), b);
    }
    const pos = { x, y, z };
    const q = { id: this.nextPart++, kind: spec.id, spec, body: b, pos, rot: q0, pPos: pos, pRot: q0, bin: null, dead: false };
    this.parts.push(q); this.partOf.set(b.handle, q); this.spawned++;
    return q;
  }
  removePart(q) { this.partOf.delete(q.body.handle); this.world.removeRigidBody(q.body); if (this.grab && this.grab.q === q) this.grab = null; for (const i of this.insts) if (i.held === q) i.held = null; }

  // ---- egy lépés ----
  sense() { for (const i of this.insts) if (i.sense) i.sense(); }
  step() {
    const now = this.ms, until = now + STEP_MS;
    if (this.plc && this.scene.mode !== 'kezi') {
      if (this.plc.begin) this.plc.begin();
      for (const s of this.sigs) if (s.dir === 'I' && s.a) this.plc.setIn(s.a, this.input(s.key));
      this.plc.scanUntil(now, until);
    }
    for (const i of this.insts) { i.prevMove = i.move; i.prevPos = i.pos; if (i.j) i.pj = i.j; if (i.pre) i.pre(); }
    if (this.grab && !this.insts.some((i) => i.held === this.grab.q)) {      // amit a robot tart, azt nem lehet kihúzni belőle
      const { q, to } = this.grab, k = (a, b) => Math.max(-8, Math.min(8, (a - b) * 14));
      q.body.setLinvel({ x: k(to.x, q.pos.x), y: k(to.y, q.pos.y), z: k(to.z, q.pos.z) }, true); q.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    this.world.step();
    for (const i of this.insts) if (i.post) i.post();
    this.ms = until;
    for (const q of this.parts) { q.pPos = q.pos; q.pRot = q.rot; q.pos = q.body.translation(); q.rot = q.body.rotation(); if (q.pos.y < -3) { q.dead = true; this.lost++; } }
    this.joinBoxes(); this.sense();
    if (this.parts.some((q) => q.dead)) this.parts = this.parts.filter((q) => { if (q.dead) this.removePart(q); return !q.dead; });
  }
}
