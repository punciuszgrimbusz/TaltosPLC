// Folyamatmodell: merevtest-fizika (Rapier) + az elemek működése. Three.js nélkül, Node-ban is fut (tesztek).
// Rögzített lépés: 10 ms. Egy lépés: bemenetek → PLC-ciklusok → kimenetek → mozgás → érzékelés.
import { ELEMENTS, PARTS, MIXES, signalsOf } from './elements.js';
import { bitAddr } from './scene.js';

export const DT = 0.01, STEP_MS = 10;
const V = 1 / 16, GRAV = 16, MAX_PARTS = 150;
// ütközési csoportok: [tagság, szűrő]
const G_FIX = 1, G_PART = 2, G_MOVE = 4;
const groups = (m, f) => ((m << 16) | f) >>> 0;
const FIX = groups(G_FIX, G_PART), PART = groups(G_PART, G_FIX | G_PART | G_MOVE), MOVE = groups(G_MOVE, G_PART);

export class Sim {
  constructor(R, scene, plc, seed) {
    this.R = R; this.scene = scene; this.plc = plc || null;
    this.world = new R.World({ x: 0, y: -GRAV, z: 0 });
    this.world.timestep = DT;
    this.ms = 0; this.parts = []; this.partOf = new Map(); this.nextPart = 1; this.rnd = (seed || 12345) >>> 0;
    this.force = new Map();       // jel → 0/1: kényszerített érték (hibaszimulálás)
    this.manual = new Map();      // kézi vezérlés: kimenet → 0/1
    this.sensed = new Map();      // bemenet → érzékelt érték
    this.grab = null; this.spawned = 0; this.lost = 0;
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
  quat(e, tilt) {
    const a = e.rot * Math.PI / 4, y = { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) };
    if (!tilt) return y;
    const zs = Math.sin(tilt / 2), zc = Math.cos(tilt / 2);   // y ⊗ z
    return { x: y.y * zs, y: y.y * zc, z: y.w * zs, w: y.w * zc };
  }
  // doboz az elem helyi koordinátáiban: közép (x, y, z), félméretek
  fixed(e, x, y, z, hx, hy, hz, friction, tilt) {
    const p = this.toWorld(e, x, y, z), d = this.R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(p.x, p.y, p.z).setRotation(this.quat(e, tilt)).setCollisionGroups(FIX);
    if (friction !== undefined) d.setFriction(friction).setFrictionCombineRule(friction < 0.2 ? this.R.CoefficientCombineRule.Min : this.R.CoefficientCombineRule.Average);
    return this.world.createCollider(d);
  }
  kinematic(e, x, y, z, hx, hy, hz) {
    const p = this.toWorld(e, x, y, z);
    const b = this.world.createRigidBody(this.R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z).setRotation(this.quat(e)));
    this.world.createCollider(this.R.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.3).setCollisionGroups(MOVE), b);
    return b;
  }
  makeInst(e) {
    const p = e.p, h = (p.h || 0) * V, i = { e, def: ELEMENTS[e.type], move: 0, prevMove: 0, on: false };
    const [w, d] = i.def.size(p);
    const out = (k) => this.output(e.id + '.' + k), set = (k, v) => this.sensed.set(e.id + '.' + k, v ? 1 : 0);
    switch (e.type) {
      case 'szalag': {
        const c = this.toWorld(e, 0, h - 0.125, 0), dir = this.toWorld({ x: 0, z: 0, rot: e.rot }, 1, 0, 0);
        const b = this.world.createRigidBody(this.R.RigidBodyDesc.kinematicVelocityBased().setTranslation(c.x, c.y, c.z).setRotation(this.quat(e)));
        this.world.createCollider(this.R.ColliderDesc.cuboid(p.len / 2, 0.125, 0.5).setFriction(1).setFrictionCombineRule(this.R.CoefficientCombineRule.Max).setCollisionGroups(FIX), b);
        if (h > 0.4) this.fixed(e, 0, (h - 0.3) / 2, 0, p.len / 2 - 0.1, (h - 0.3) / 2, 0.45);
        // a szalag teste egy helyben marad, csak a felülete „fut”: a sebesség a súrlódásba számít, a helyét lépésenként visszaállítjuk
        i.pre = () => { const t = out('Fut') ? (out('Vissza') ? -1 : 1) * p.speed : 0; const dv = 6 * DT; i.v = (i.v || 0) + Math.max(-dv, Math.min(dv, t - (i.v || 0))); b.setLinvel({ x: dir.x * i.v, y: 0, z: dir.z * i.v }, true); i.on = Math.abs(i.v) > 0.01; };
        i.post = () => { b.setTranslation(c, false); i.move += i.v * DT; };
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
        i.count = 0; i.kinds = {};
        i.sense = () => {
          for (const q of this.parts) {
            const l = this.toLocal(e, q.pos);
            const inside = Math.abs(l.x) < s && Math.abs(l.z) < s && l.y < p.wall * V + 0.1;
            if (inside && q.bin !== e.id) { q.bin = e.id; q.binMs = this.ms; i.count++; i.kinds[q.kind] = (i.kinds[q.kind] || 0) + 1; }
            else if (!inside && q.bin === e.id) { q.bin = null; i.count--; i.kinds[q.kind]--; }
            else if (inside && p.empty > 0 && this.ms - q.binMs >= p.empty * 1000) q.dead = true;
          }
        };
        break;
      }
      case 'adagolo': {
        for (const x of [-5 * V, 5 * V]) for (const z of [-11 * V, 11 * V]) this.fixed(e, x, (p.h + 15) * V / 2, z, V, (p.h + 15) * V / 2, V);
        let left = 0, prev = false;
        i.pre = () => {
          const en = p.mode === 'auto' || !!out('Adagol');
          if (en && !prev && left < 0) left = 0;
          prev = en; i.on = en; left -= DT;
          if (!en) return;
          if (left <= 1e-9) {
            const c = this.toWorld(e, 0, 0, 0), y = (p.h + 17) * V;
            if (this.parts.some((q) => Math.abs(q.pos.x - c.x) < 0.45 && Math.abs(q.pos.z - c.z) < 0.45 && q.pos.y > p.h * V && q.pos.y < y + 0.7)) return;   // még ott a darab: vár
            const kinds = MIXES[p.mix].kinds, kind = kinds[Math.floor(this.random() * kinds.length)];
            if (this.addPart(kind, c.x, y + PARTS[kind].h * V / 2, c.z)) left = p.ival;
          }
        };
        break;
      }
      case 'henger': {
        const S = p.stroke, L = (S * 16 + 5) * V;
        this.fixed(e, L / 2 - S, (p.h + 4.5) * V, 0, L / 2, 4 * V, 3 * V);
        const y = (p.h + 5) * V, x0 = 6.5 * V, b = this.kinematic(e, x0, y, 0, 1.5 * V, 4 * V, 4 * V);
        i.pre = () => {
          if (p.kind === 'ket') { const k = out('Ki'), v = out('Be'); if (k && !v) i.on = true; else if (v && !k) i.on = false; } else i.on = !!out('Ki');
          const dv = S / p.tout * DT;
          i.move = Math.max(0, Math.min(S, i.move + (i.on ? dv : -dv)));
          if (S - i.move < 1e-6) i.move = S; else if (i.move < 1e-6) i.move = 0;
          b.setNextKinematicTranslation(this.toWorld(e, x0 + i.move, y, 0));
        };
        i.sense = () => { set('Hatul', i.move <= 0.02 * S); set('Elol', i.move >= 0.98 * S); };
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
          const hit = next > i.move && this.parts.some((q) => { const l = this.toLocal(e, q.pos); return Math.abs(l.x) < 0.25 + V && Math.abs(l.z) < 0.7 && l.y > p.h * V && l.y + PARTS[q.kind].h * V / 2 > yb; });
          if (!hit) i.move = top - next < 1e-6 ? top : next;
          b.setNextKinematicTranslation(this.toWorld(e, 0, y0 - i.move, 0));
        };
        i.sense = () => set('Zarva', i.move >= top * 0.98);
        break;
      }
      case 'optikai': case 'induktiv': {
        const y = (p.h + p.off) * V, metal = i.def.ray.metal;
        this.fixed(e, 0, y / 2 + V, 0, 2 * V, y / 2 + V, 2 * V);
        const o = this.toWorld(e, 2 * V, y, 0), f = this.toWorld({ x: 0, z: 0, rot: e.rot }, 1, 0, 0), ray = new this.R.Ray(o, { x: f.x, y: 0, z: f.z });
        i.sense = () => {
          const hit = this.world.castRay(ray, p.range, true, undefined, groups(0xFFFF, G_PART | G_MOVE), undefined, undefined,
            metal ? (c) => { const q = this.partOf.get(c.parent() && c.parent().handle); return !!q && PARTS[q.kind].metal; } : undefined);
          i.hit = hit ? hit.timeOfImpact : null; i.on = !!hit;
          set('Jel', p.contact === 'NC' ? !hit : hit);
        };
        break;
      }
      case 'gomb': case 'kapcsolo': case 'vesz': {
        this.fixed(e, 0, 0.75, 0, 0.2, 0.75, 0.25);
        i.sense = () => { const nc = i.def.nc || p.contact === 'NC'; set(i.def.nc ? 'Ok' : 'Jel', nc ? !i.on : i.on); };
        break;
      }
      case 'oszlop': this.fixed(e, 0, p.hgt * V / 2, 0, 0.12, p.hgt * V / 2, 0.12); break;
      case 'szekreny': this.fixed(e, 0, 1.06, 0, 0.25, 1.06, 0.5); break;
      case 'kerites': this.fixed(e, 0, 0.875, 0, p.len / 2, 0.875, 0.06); break;
    }
    return i;
  }
  press(id, down) {
    const i = this.byId.get(id);
    if (!i || !i.def.press) return;
    if (i.def.press === 'hold') i.on = down; else if (down) i.on = !i.on;
  }

  // ---- darabok ----
  addPart(kind, x, y, z) {
    if (this.parts.length >= MAX_PARTS) return null;
    const d = PARTS[kind], r = 0.02;
    const b = this.world.createRigidBody(this.R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinearDamping(0.05).setAngularDamping(0.4).setCanSleep(false).setCcdEnabled(true));
    this.world.createCollider(this.R.ColliderDesc.roundCuboid(d.w * V / 2 - r, d.h * V / 2 - r, d.d * V / 2 - r, r).setMass(d.mass).setFriction(0.45).setRestitution(0.05).setCollisionGroups(PART), b);
    const pos = { x, y, z }, rot = { x: 0, y: 0, z: 0, w: 1 };
    const q = { id: this.nextPart++, kind, body: b, pos, rot, pPos: pos, pRot: rot, bin: null, dead: false };
    this.parts.push(q); this.partOf.set(b.handle, q); this.spawned++;
    return q;
  }
  removePart(q) { this.partOf.delete(q.body.handle); this.world.removeRigidBody(q.body); if (this.grab && this.grab.q === q) this.grab = null; }

  // ---- egy lépés ----
  sense() { for (const i of this.insts) if (i.sense) i.sense(); }
  step() {
    const now = this.ms, until = now + STEP_MS;
    if (this.plc && this.scene.mode !== 'kezi') {
      if (this.plc.begin) this.plc.begin();
      for (const s of this.sigs) if (s.dir === 'I' && s.a) this.plc.setIn(s.a, this.input(s.key));
      this.plc.scanUntil(now, until);
    }
    for (const i of this.insts) { i.prevMove = i.move; if (i.pre) i.pre(); }
    if (this.grab) {
      const { q, to } = this.grab, k = (a, b) => Math.max(-8, Math.min(8, (a - b) * 14));
      q.body.setLinvel({ x: k(to.x, q.pos.x), y: k(to.y, q.pos.y), z: k(to.z, q.pos.z) }, true); q.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    this.world.step();
    for (const i of this.insts) if (i.post) i.post();
    this.ms = until;
    for (const q of this.parts) { q.pPos = q.pos; q.pRot = q.rot; q.pos = q.body.translation(); q.rot = q.body.rotation(); if (q.pos.y < -3) { q.dead = true; this.lost++; } }
    this.sense();
    if (this.parts.some((q) => q.dead)) this.parts = this.parts.filter((q) => { if (q.dead) this.removePart(q); return !q.dead; });
  }
}
