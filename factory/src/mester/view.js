// Mester mód – a gépelemekre szerelt egységek (motor, érzékelő) és csatlakozók modellje, a felszerelési helyek jelzése
import * as THREE from 'three';
import { V, Vox } from '../voxel.js';
import { groove, rig, mounted, sensorSpot, socketsOf, airOf } from './rig.js';
import { worldOf } from './place.js';

const Z = new THREE.Vector3(0, 0, 1), dirQ = (d) => new THREE.Quaternion().setFromUnitVectors(Z, new THREE.Vector3(...d));
const BLUE = 0x2f6fb5, DARK = 0x23292e, STEEL = 0xb4bdc4, BRASS = 0xc79a3a;
// minden modell a +z irányba néz, az alapja a z = 0 síkon van; s = a voxel mérete a csarnokéhoz képest
const MODELS = {
  motor: { s: 0.5, z: 8, make: () => { const m = new Vox(11, 11, 8); m.cyl('z', 5.5, 5.5, 5.3, 0, 5, BLUE, 0.05); for (const z of [1, 3]) m.cyl('z', 5.5, 5.5, 5.3, z, 1, 0x24578f, 0.05); m.box(1, 1, 5, 9, 9, 2, DARK, 0.05).cyl('z', 5.5, 5.5, 2.6, 7, 1, STEEL); return m; } },
  fej: { s: 0.5, z: 6, make: () => new Vox(7, 7, 6).box(1, 1, 0, 5, 5, 5, DARK, 0.05).box(1, 5, 1, 5, 1, 3, 0xe5a01c).cyl('z', 3.5, 3.5, 2.1, 5, 1, STEEL) },
  m8: { s: 0.0923, make: () => new Vox(6, 6, 5).cyl('z', 3, 3, 2.6, 0, 4, STEEL, 0.05).cyl('z', 3, 3, 1.8, 4, 1, 0x15181a) },
  m12: { s: 0.0869, make: () => new Vox(7, 7, 5).cyl('z', 3.5, 3.5, 3.4, 0, 4, STEEL, 0.05).cyl('z', 3.5, 3.5, 2.6, 4, 1, STEEL).cyl('z', 3.5, 3.5, 1.7, 4, 1, 0x15181a) },
  m23: { s: 0.128, make: () => new Vox(7, 7, 4).cyl('z', 3.5, 3.5, 3.4, 0, 3, STEEL, 0.05).cyl('z', 3.5, 3.5, 2.7, 3, 1, 0x15181a).set(3, 3, 3, BRASS) },
  air: { s: 0.0777, make: () => new Vox(7, 7, 5).cyl('z', 3.5, 3.5, 2.9, 0, 3, BRASS, 0.05).cyl('z', 3.5, 3.5, 3.4, 3, 2, 0x2b7fd0).cyl('z', 3.5, 3.5, 1.8, 4, 1, 0x101416) },
  hc: { s: 0.1344, make: () => new Vox(10, 6, 5).box(0, 0, 0, 10, 6, 4, 0x8f989f, 0.05).box(1, 1, 4, 8, 4, 1, 0x15181a) },
  pwr: { s: 0.0869, make: () => new Vox(7, 7, 5).cyl('z', 3.5, 3.5, 3.4, 0, 4, 0xb03128, 0.05).cyl('z', 3.5, 3.5, 2.6, 4, 1, STEEL).cyl('z', 3.5, 3.5, 1.7, 4, 1, 0x15181a) },
  hengererz: { s: 0.4, z: 5, make: () => new Vox(12, 4, 5).box(0, 0, 0, 12, 4, 3, DARK, 0.05).box(1, 0, 3, 4, 4, 2, DARK, 0.05).box(9, 1, 3, 2, 2, 1, 0xf0a020) },
  fojto: { s: 0.4, z: 8, make: () => new Vox(7, 9, 8).cyl('z', 3.5, 3.5, 3, 0, 8, 0x2a2f34, 0.05).cyl('z', 3.5, 3.5, 3.4, 0, 2, BRASS, 0.05).box(2, 6, 3, 3, 3, 3, STEEL) },
  net: { s: 0.076, make: () => new Vox(8, 7, 4).box(0, 0, 0, 8, 7, 4, 0x1f5a37, 0.05).box(1, 1, 3, 6, 4, 1, 0x101416) },
  bus: { s: 0.0853, make: () => new Vox(9, 6, 4).box(0, 0, 0, 9, 6, 4, 0x7a3fa8, 0.05).box(1, 1, 3, 3, 4, 1, 0x35a853).box(5, 1, 3, 3, 4, 1, 0xd0342c) },
};
function part(view, k, at, dir, deep, back) {
  const d = MODELS[k], g = view.bufGeo('mester|' + k, () => d.make()); if (!g.userData.m) { g.computeBoundingBox(); const b = g.boundingBox; g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z); g.computeBoundingSphere(); g.userData.m = true; }
  const m = new THREE.Mesh(g, view.mat), q = dirQ(dir); m.quaternion.copy(q); m.scale.set(d.s, d.s, deep ? deep / d.z : d.s); m.position.set(...at.map((v, i) => (v - dir[i] * (back || 0)) * V)); m.castShadow = m.receiveShadow = true; return m;
}
const DRAWN = /^(optikai|induktiv|szin|scara)$/;      // ezeknél a fej (megfogó) az elem saját modelljének része
const none = [];
export const dress = (e, open) => { const s = rig(e).slots, fej = s.some((q) => (q.k === 'fej' || q.k === 'megfogo') && !mounted(e, q.k)); return Object.assign({}, e, { p: Object.assign({}, e.p, { bare: { fej }, nyit: none, told: none, luk: none }, open && open.get(e.id)), fitKey: JSON.stringify(e.fit || {}) }); };
// az elem csoportjába kerül, így vele mozog, és kattintásra is hozzá tartozik
export function decorate(view, o, e) {
  const r = rig(e);
  for (const s of r.slots) if (mounted(e, s.k) && !DRAWN.test(e.type)) { const k = r.sockets.find((q) => q.slot === s.k), out = k ? s.dir.reduce((a, v, i) => a + v * (k.at[i] - s.at[i]), 0) : 2; const m = part(view, MODELS[s.unit] ? s.unit : 'fej', s.at, s.dir, s.unit === 'hengererz' ? 0 : s.unit === 'fojto' ? 3.6 : out + 2, s.unit === 'hengererz' ? 0.5 : s.unit === 'fojto' ? 0.3 : 2); if (s.unit === 'hengererz' && e.p.szog) m.rotation.set(0, 0, 0), m.quaternion.setFromAxisAngle(Z, e.p.szog * Math.PI / 180).multiply(dirQ([0, 1, 0])); if (s.unit === 'hengererz') m.userData.fit = s.k; o.group.add(m); }
  for (const q of socketsOf(e)) o.group.add(part(view, q.kind, q.at, q.dir, 0, 0.15));
  for (const q of airOf(e)) o.group.add(part(view, 'air', q.at, q.dir, 0, 0.15)); for (const q of r.ports) o.group.add(part(view, q.kind, q.at, q.dir, 0, 0.1));
}
const X = new THREE.Vector3(1, 0, 0), vec = (e, at) => new THREE.Vector3(...worldOf(e, at));
export { vec };
// hol metszi (vagy közelíti meg) a célsugár a henger hornyát: a löket %-ában
export function alongGroove(ray, e) { const [a, b] = groove(e).map((p) => vec(e, p)), q = new THREE.Vector3(); ray.ray.distanceSqToSegment(a, b, null, q); return q.distanceTo(a) / a.distanceTo(b) * 100; }
// a kézben lévő egység lehetséges helyei: zöld kockák, hengerérzékelőnél a horony teljes hossza
export class Slots {
  constructor(scene) { this.scene = scene; this.g = new THREE.Group(); scene.add(this.g); this.key = ''; this.geo = new THREE.BoxGeometry(1, 1, 1); this.mat = new THREE.MeshBasicMaterial({ color: 0x35d07a, transparent: true, opacity: 0.4, depthTest: false }); this.hot = new THREE.MeshBasicMaterial({ color: 0x8dffbe, transparent: true, opacity: 0.75, depthTest: false }); }
  show(elems, unit) {
    const l = unit ? elems.flatMap((e) => rig(e).slots.filter((s) => s.unit === unit && !mounted(e, s.k)).map((s) => ({ e, s }))) : [], key = l.map(({ e, s }) => [e.id, s.k, e.x, e.z, e.rot, unit === 'hengererz' ? JSON.stringify([e.p, e.fit]) : '']).join('|'); this.n = l.length; if (key === this.key) return; this.key = key; this.g.clear(); if (this.ghost) this.ghost.visible = false;
    if (unit === 'hengererz') {
      for (const e of new Set(l.map((q) => q.e))) { const [a, b] = groove(e).map((p) => vec(e, p)), m = new THREE.Mesh(this.geo, this.mat); m.quaternion.setFromUnitVectors(X, b.clone().sub(a).normalize()); m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.set(a.distanceTo(b) + 5 * V, 2.6 * V, 2.6 * V); m.renderOrder = 6; m.userData = { id: e.id, k: 'horony', e, a, b }; this.g.add(m); }
      this.g.updateMatrixWorld(true); return;
    }
    for (const { e, s } of l) { const a = e.rot * Math.PI / 2, m = new THREE.Mesh(this.geo, this.mat), x = s.at[0] * V, z = s.at[2] * V; m.position.set(e.x + x * Math.cos(a) + z * Math.sin(a), s.at[1] * V, e.z - x * Math.sin(a) + z * Math.cos(a)); m.rotation.y = a; m.scale.setScalar((unit === 'motor' ? 5 : 4) * V); m.renderOrder = 6; m.userData = { id: e.id, k: s.k, label: s.label }; this.g.add(m); }
    this.g.updateMatrixWorld(true);
  }
  // a célzott hely: a zöld kocka, vagy a megcélzott elem legközelebbi szabad helye
  pick(ray, hit) {
    if (this.ghost) this.ghost.visible = false; if (this.g.children[0] && this.g.children[0].userData.a) return this.pickGroove(ray, hit);
    let b = null; const h = ray.intersectObject(this.g, true)[0]; if (h && h.distance < 30) b = h.object; else if (hit && hit.id) { let best = 1.2; for (const m of this.g.children) if (m.userData.id === hit.id) { const d = m.position.distanceTo(hit.point); if (d < best) { best = d; b = m; } } }
    for (const m of this.g.children) m.material = m === b ? this.hot : this.mat; return b ? { ...b.userData, dist: h && b === h.object ? h.distance : hit.dist } : null;
  }
  // a horonyban: a célzott henger és az érzékelő helye a löketen; a világos kocka már ott áll, ahová kerülne
  pickGroove(ray, hit) {
    const h = ray.intersectObject(this.g, true)[0], m = h || hit && this.g.children.find((q) => q.userData.id === hit.id); if (!m) return null; const { e, a, b, id } = (h ? h.object : m).userData, q = sensorSpot(e, alongGroove(ray, e)); if (!q) return null;
    if (!this.ghost) { this.ghost = new THREE.Mesh(this.geo, this.hot); this.ghost.renderOrder = 7; this.ghost.raycast = () => {}; this.scene.add(this.ghost); }
    const o = this.ghost; o.visible = true; o.quaternion.copy((h ? h.object : m).quaternion); o.position.copy(a).lerp(b, q.pct / 100); o.scale.set(5 * V, 3 * V, 3 * V); return { id, k: q.k, pct: q.pct, label: `${rig(e).slots.find((s) => s.k === q.k).label}, a löket ${q.pct} %-ánál`, dist: h ? h.distance : hit.dist };
  }
}
