// Gyakorlófal – 3D megjelenítés: tanműhely, profilfal, elemek, csövek, vezetékek. A csarnokkal közös rajzolót (WebGL) használja.
import * as THREE from 'three';
import { canvasTex, speckle } from '../view.js';
import { Vox, meshVox } from '../voxel.js';
import { PARTS, modelOf, sizeOf, txt, VX, M } from './parts.js';
import { W, H, cableColor, toWall, turn } from './model.js';

export const BASE = 0.6;                        // a fal alsó éle (m)
const S = 16 * VX;                              // voxelmodell → mm
const INK = '#1c2226', PAPER = '#f1efe6', PX = 4;
const NY = new THREE.Vector3(0, 1, 0);

export class FalView {
  constructor(renderer, host) {
    this.r = renderer; this.host = host; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0xaab6bd);
    this.cam = new THREE.PerspectiveCamera(58, 1, 0.03, 30); this.cam.rotation.order = 'YXZ';
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 });
    this.ghostMat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.6, emissive: 0xf0a30a, emissiveIntensity: 0.18 });
    this.geo = new Map(); this.items = new Map(); this.cables = new Map(); this.plates = new Map();
    this.root = new THREE.Group(); this.root.scale.setScalar(0.001); this.root.position.y = BASE; this.scene.add(this.root);
    this.plugGeo = new THREE.BoxGeometry(9, 9, 14); this.clipGeo = new THREE.BoxGeometry(20, 10, 6); this.clipMat = new THREE.MeshStandardMaterial({ color: 0x20262b, roughness: 0.6 });
    this.room(); this.puffs();
    const mk = (c) => { const m = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true })); m.renderOrder = 5; m.visible = false; this.root.add(m); return m; };
    this.selBox = mk(0xffb01f); this.ring = new THREE.Mesh(new THREE.TorusGeometry(13, 1.6, 6, 24), new THREE.MeshBasicMaterial({ color: 0xffb01f, depthTest: false, transparent: true })); this.ring.renderOrder = 6; this.ring.visible = false; this.root.add(this.ring);
    this.free = new THREE.InstancedMesh(new THREE.TorusGeometry(12, 1.1, 5, 18), new THREE.MeshBasicMaterial({ color: 0x5fe08a, depthTest: false, transparent: true, opacity: 0.85 }), 400); this.free.count = 0; this.free.renderOrder = 5; this.free.frustumCulled = false; this.root.add(this.free);
  }
  room() {
    const sc = this.scene, std = (o) => new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.92 }, o)), box = (w, h, d, x, y, z, mat, shadow = true) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = shadow; sc.add(m); return m; };
    sc.add(new THREE.HemisphereLight(0xeaf2f8, 0x8b7f70, 1.55));
    const s = new THREE.DirectionalLight(0xfff0d8, 2.5); s.position.set(-1.6, 4.4, 4.2); s.target.position.set(0, 1.4, 0); s.castShadow = true; s.shadow.mapSize.set(4096, 3072); s.shadow.bias = -0.0003; s.shadow.normalBias = 0.004; s.shadow.radius = 2.5; Object.assign(s.shadow.camera, { left: -2.1, right: 2.1, top: 1.5, bottom: -1.6, near: 1, far: 10 }); sc.add(s, s.target);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), std({ map: canvasTex(64, 64, (g) => { speckle(g, 64, 64, [126, 131, 130], 0.08); g.fillStyle = 'rgba(40,46,48,.4)'; g.fillRect(0, 0, 64, 1); g.fillRect(0, 0, 1, 64); }, [9, 7]) })); floor.rotation.x = -Math.PI / 2; floor.position.z = 3.2; floor.receiveShadow = true; sc.add(floor);
    const wallTex = canvasTex(64, 64, (g) => { speckle(g, 64, 64, [214, 212, 201], 0.03); for (let y = 44; y < 64; y++) for (let x = 0; x < 64; x++) { const k = 0.95 + ((x * 7 + y * 13) % 9) / 90; g.fillStyle = `rgb(${72 * k | 0},${104 * k | 0},${116 * k | 0})`; g.fillRect(x, y, 1, 1); } g.fillStyle = '#e0ae24'; g.fillRect(0, 43, 64, 1); }), wm = (n) => { const t = wallTex.clone(); t.wrapS = THREE.RepeatWrapping; t.repeat.set(n, 1); return std({ map: t }); };
    for (const [w, x, z, a] of [[9, 0, -0.12, 0], [9, 0, 6.7, Math.PI], [7, -4.5, 3.2, Math.PI / 2], [7, 4.5, 3.2, -Math.PI / 2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.2), wm(w / 3)); m.position.set(x, 1.6, z); m.rotation.y = a; m.receiveShadow = true; sc.add(m); }
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), new THREE.MeshBasicMaterial({ color: 0xc9ccc8 })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3.2, 3.2); sc.add(ceil);
    for (const x of [-1.6, 1.6]) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 0.2), new THREE.MeshBasicMaterial({ color: 0xfffdf4 })); l.position.set(x, 3.17, 2); sc.add(l); }
    // a profilfal: 40 mm-es hornyok, alumíniumkeret, lábak
    const groove = canvasTex(8, 32, (g) => { speckle(g, 8, 32, [178, 186, 190], 0.035); for (let y = 0; y < 32; y += 16) { g.fillStyle = '#9aa4a9'; g.fillRect(0, y + 6, 8, 4); g.fillStyle = '#6d777d'; g.fillRect(0, y + 7, 8, 2); g.fillStyle = '#d2d9dc'; g.fillRect(0, y + 10, 8, 1); } }, [W / 40, H / 80]);
    const board = box(W / 1000, H / 1000, 0.04, 0, BASE + H / 2000, -0.02, [0, 1, 2, 3, 4, 5].map((i) => std(i === 4 ? { map: groove, roughness: 0.55, metalness: 0.15 } : { color: 0x9aa4a9 }))); board.castShadow = true;
    const fr = std({ color: 0x3a444b, roughness: 0.6 }), w2 = W / 2000 + 0.03, hh = H / 1000;
    box(W / 1000 + 0.12, 0.06, 0.09, 0, BASE + hh + 0.03, -0.015, fr); box(W / 1000 + 0.12, 0.06, 0.09, 0, BASE - 0.03, -0.015, fr);
    for (const k of [-1, 1]) { box(0.06, hh + BASE + 0.06, 0.09, k * w2, (hh + BASE + 0.06) / 2, -0.015, fr); box(0.08, 0.05, 0.6, k * w2, 0.025, 0.14, fr); }
    // munkapad a fal alatt fiókokkal
    box(2.6, 0.04, 0.42, 0, 0.42, 0.22, std({ color: 0xb98a55 })); box(2.5, 0.38, 0.36, 0, 0.21, 0.2, std({ color: 0x4d5c66 }));
    for (let i = 0; i < 4; i++) for (const y of [0.12, 0.3]) { box(0.58, 0.15, 0.01, -0.93 + i * 0.62, y, 0.385, std({ color: 0x5f717c })); box(0.18, 0.015, 0.02, -0.93 + i * 0.62, y + 0.045, 0.395, std({ color: 0xd7dcde })); }
    // kompresszor a sarokban
    const k = new Vox(44, 36, 20); k.cyl('x', 12, 10, 8.5, 2, 40, 0x2f6fc4, 0.05).box(6, 0, 3, 3, 5, 14, 0x20262b).box(35, 0, 3, 3, 5, 14, 0x20262b).box(8, 20, 4, 14, 10, 12, 0x3a444b).box(24, 20, 5, 10, 13, 10, 0x8d979e).box(26, 32, 7, 6, 3, 6, 0x20262b); for (let y = 21; y < 32; y += 2) k.box(23, y, 4, 12, 1, 12, 0xa9b2b8);
    const km = new THREE.Mesh(this.buf('kompresszor', () => k), this.mat); km.scale.setScalar(16 * 0.022); km.position.set(-3.6, 0, 0.35); km.castShadow = km.receiveShadow = true; sc.add(km);
    // ablak
    const win = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.3), new THREE.MeshBasicMaterial({ map: canvasTex(48, 26, (g) => { const a = g.createLinearGradient(0, 0, 0, 26); a.addColorStop(0, '#a9d2ec'); a.addColorStop(1, '#eaf4f5'); g.fillStyle = a; g.fillRect(0, 0, 48, 26); g.fillStyle = '#6f8b79'; for (let x = 0; x < 48; x++) g.fillRect(x, 22 - (x * 5 % 7 > 3 ? 1 : 0), 1, 5); g.fillStyle = '#e8ecec'; for (const x of [0, 15, 31, 46]) g.fillRect(x, 0, 2, 26); g.fillRect(0, 0, 48, 1); g.fillRect(0, 25, 48, 1); }) })); win.position.set(-4.49, 1.9, 2.6); win.rotation.y = Math.PI / 2; sc.add(win);
  }
  buf(key, make) {
    let g = this.geo.get(key); if (g) return g;
    const d = meshVox(make()); g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) g.setAttribute(k, new THREE.BufferAttribute(d[k], 3)); g.setIndex(new THREE.BufferAttribute(d.index, 1)); g.computeBoundingSphere(); this.geo.set(key, g); return g;
  }
  // előlap: név, rajzjel, csatlakozószámok
  plate(it) {
    const key = it.type + JSON.stringify(it.p) + '|' + it.name; let t = this.plates.get(key); if (t) return t;
    const d = PARTS[it.type], s = sizeOf(it.type, it.p), c = document.createElement('canvas'), L = d.look; c.width = s.w * PX; c.height = s.h * PX;
    const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.scale(PX, -PX); const ink = L.dark ? PAPER : INK; g.fillStyle = g.strokeStyle = ink; g.lineWidth = 1.1; g.lineCap = g.lineJoin = 'round';
    const ports = d.ports(it.p);
    if (!d.own && !L.bare) for (const p of ports) {
      g.fillStyle = L.cyl ? PAPER : ink;
      if (p.kind === 'air') { if (p.label && !(it.type === 'tapegyseg')) txt(g, p.label, p.x - p.dir[0] * 9, p.y - p.dir[1] * 9, 8); continue; }
      const end = d.look.sym && Math.abs(p.x) > 50; if (end) continue;        // szeleptekercs: a színe mutatja
      const alone = !ports.some((q) => q !== p && q.kind === 'el' && q.x === p.x); if (/^[LM]\d$/.test(p.k)) continue;
      if (alone) txt(g, p.label, p.x, p.y + 14.5, 6.5); else txt(g, p.label, p.x + (p.x > 0 ? -15.5 : 15.5), p.y, 6.5);
    }
    g.fillStyle = ink; if (L.sym) { g.save(); g.translate(L.sym[0], L.sym[1]); g.scale(L.sym[2], L.sym[2]); d.sym(g, it.p, null); g.restore(); }
    if (d.plate) d.plate(g, it.p, it);
    g.fillStyle = L.cyl ? INK : ink; if (L.cyl) txt(g, it.name, 0, 0, 13); else if (L.name) txt(g, it.name, L.name[0], L.name[1], it.name.length > 4 ? L.name[2] * 4 / it.name.length + 1.5 : L.name[2]);
    t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; this.plates.set(key, t); return t;
  }
  make(it, ghost) {
    const d = PARTS[it.type], s = sizeOf(it.type, it.p), o = { key: it.type + JSON.stringify(it.p) + it.name, g: new THREE.Group(), own: [], parts: [], s }, vm = ghost ? this.ghostMat : this.mat;
    const m = new THREE.Mesh(this.buf(it.type + JSON.stringify(it.p), () => modelOf(it.type, it.p)), vm); m.scale.setScalar(S); m.position.set(-s.w / 2 - M * VX, -s.h / 2 - M * VX, 0); m.castShadow = m.receiveShadow = !ghost; o.g.add(m);
    const pm = new THREE.MeshBasicMaterial({ map: this.plate(it), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false }), pg = new THREE.PlaneGeometry(s.w, s.h), pl = new THREE.Mesh(pg, pm); pl.position.z = s.d + 0.4; if (ghost) pm.opacity = 0.7; o.own.push(pm, pg); o.g.add(pl); pl.renderOrder = 1;
    for (const p of d.parts(it.p)) {
      let geo, mat = vm; const z = p.z === undefined ? s.d : p.z;
      if (p.needle) { geo = new THREE.BoxGeometry(2, p.needle, 1.5); geo.translate(0, p.needle / 2 - 3, 0); mat = new THREE.MeshStandardMaterial({ color: p.color }); o.own.push(geo, mat); } else {
        const R = Math.ceil((p.r || 0) / VX), n = p.shape === 'cyl' ? [2 * R, 2 * R] : [Math.round(p.w / VX), Math.round(p.h / VX)], l = Math.round(p.len / VX), col = p.color;
        geo = this.buf(['resz', p.shape, p.r, ...n, l, col].join('|'), () => { const v = new Vox(n[0], n[1], l); if (p.shape === 'cyl') v.cyl('z', R, R, p.r / VX, 0, l, col, 0.03); else v.box(0, 0, 0, n[0], n[1], l, col, 0.03); return v; });
        if (!geo.userData.c) { geo.translate(-n[0] / 32, -n[1] / 32, 0); geo.computeBoundingSphere(); geo.userData.c = 1; }
        if (p.glow && !ghost) { mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: p.color, emissiveIntensity: 0 }); o.own.push(mat); }
      }
      const q = new THREE.Mesh(geo, mat); if (!p.needle) q.scale.setScalar(S); q.position.set(p.x, p.y, z); q.castShadow = !ghost && !p.glow; q.receiveShadow = !ghost; o.parts.push([p, q, p.x, p.y, z]); o.g.add(q);
    }
    return o;
  }
  drop(o) { this.root.remove(o.g); o.own.forEach((x) => x.dispose()); }
  place(o, it) { o.g.position.set(it.x, it.y, 0); o.g.rotation.z = it.rot * Math.PI / 2; }
  sync(doc) {
    const seen = new Set();
    for (const it of doc.items) { seen.add(it.id); let o = this.items.get(it.id); if (o && o.key !== it.type + JSON.stringify(it.p) + it.name) { this.drop(o); o = null; } if (!o) { o = this.make(it); this.items.set(it.id, o); this.root.add(o.g); } this.place(o, it); }
    for (const [id, o] of this.items) if (!seen.has(id)) { this.drop(o); this.items.delete(id); }
    if (this.plates.size > 300) { const used = new Set(); this.root.traverse((x) => { if (x.material && x.material.map) used.add(x.material.map); }); for (const [k, t] of this.plates) if (!used.has(t)) { t.dispose(); this.plates.delete(k); } }
  }
  setGhost(it, bad) {
    const key = it && it.type + JSON.stringify(it.p) + it.name;
    if (this.ghost && (!it || this.ghost.key !== key)) { this.drop(this.ghost); this.ghost = null; }
    if (!it) return; if (!this.ghost) { this.ghost = this.make(it, true); this.root.add(this.ghost.g); }
    this.place(this.ghost, it); this.ghostMat.emissive.setHex(bad ? 0xff2a1a : 0xf0a30a); this.ghostMat.emissiveIntensity = bad ? 0.8 : 0.18;
  }
  // élő állapotok: gombok, lámpák, mutatók, rudak
  update(sim) {
    for (const [id, o] of this.items) {
      const st = sim.st.get(id); if (!st) continue;
      for (const [p, m, x, y, z] of o.parts) {
        if (p.glow) { const on = !!p.on(st); m.material.emissiveIntensity = on ? 1.4 : p.dim || 0; m.material.color.setScalar(on ? 1 : p.dim ? 0.45 : 0.3); }
        if (p.push) m.position.z = z - (p.push(st) ? Math.min(8, p.len * 0.5) : 0); if (p.turn) m.rotation.z = p.turn(st, st.io); if (p.slide) m.position.x = x + st.x; if (p.slideY) m.position.y = y + p.slideY(st); if (p.down) m.position.y = y - (p.down(st) ? 5 : 0); if (p.slotTurn !== undefined) m.rotation.z = p.slotTurn / 100 * 3;
      }
    }
  }
  // ---- csövek, vezetékek ----
  tube(o, rope) {
    const n = rope.n, sub = 2, rows = (n - 1) * sub + 1, R = o.air ? 8 : 6;
    if (!o.cap || o.cap < rows) {
      if (o.mesh) { o.g.remove(o.mesh); o.mesh.geometry.dispose(); } o.cap = rows + 12; const g = new THREE.BufferGeometry(), ix = [];
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(o.cap * R * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(o.cap * R * 3), 3).setUsage(THREE.DynamicDrawUsage));
      for (let i = 0; i + 1 < o.cap; i++) for (let j = 0; j < R; j++) { const a = i * R + j, b = i * R + (j + 1) % R; ix.push(a, b, a + R, b, b + R, a + R); } g.setIndex(ix); o.mesh = new THREE.Mesh(g, o.mat); o.mesh.castShadow = o.mesh.receiveShadow = true; o.mesh.frustumCulled = false; o.g.add(o.mesh);
    }
    const g = o.mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, p = rope.pos, c = (i, k) => p[Math.max(0, Math.min(n - 1, i)) * 3 + k]; g.setDrawRange(0, (rows - 1) * R * 6);
    const at = (r, k) => { const i = Math.min(n - 2, Math.floor(r / sub)), t = r / sub - i, a = c(i - 1, k), b = c(i, k), d = c(i + 1, k), e = c(i + 2, k); return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t); };
    const T = new THREE.Vector3(), U = new THREE.Vector3(), B = new THREE.Vector3(); let cur = [at(0, 0), at(0, 1), at(0, 2)];
    for (let r = 0; r < rows; r++) {
      const nx = r + 1 < rows ? [at(r + 1, 0), at(r + 1, 1), at(r + 1, 2)] : null; if (nx) T.set(nx[0] - cur[0], nx[1] - cur[1], nx[2] - cur[2]).normalize();
      if (!r) U.set(Math.abs(T.x) < 0.8 ? 1 : 0, 0, Math.abs(T.x) < 0.8 ? 0 : 1); U.addScaledVector(T, -U.dot(T)).normalize(); B.crossVectors(T, U);
      for (let j = 0; j < R; j++) { const a = j / R * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), k = (r * R + j) * 3; for (const [q, i] of [['x', 0], ['y', 1], ['z', 2]]) { const v = U[q] * x + B[q] * y; N[k + i] = v; P[k + i] = cur[i] + v * rope.r; } } if (nx) cur = nx;
    }
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
  }
  syncCables(doc, ropes, sim, o2) {
    const seen = new Set(), list = doc.cables.slice(), C = new THREE.Color(), P = new THREE.Color(0xdfe6e8); if (ropes.map.has('*') && o2.drag) list.push({ id: '*', clips: [], drag: o2.drag });
    for (const c of list) {
      const rope = ropes.map.get(c.id); if (!rope) continue; seen.add(c.id); let o = this.cables.get(c.id); const air = rope.air;
      if (!o) { o = { g: new THREE.Group(), air, ver: -1, clips: [], plugs: [], mat: new THREE.MeshStandardMaterial({ roughness: air ? 0.35 : 0.55 }) }; this.cables.set(c.id, o); this.root.add(o.g); if (!air) for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(this.plugGeo, o.mat); m.castShadow = true; o.plugs.push(m); o.g.add(m); } }
      if (o.ver !== rope.ver) { o.ver = rope.ver; this.tube(o, rope); if (!air) { const n = rope.n - 1; o.plugs[0].position.set(rope.pos[0], rope.pos[1], rope.pos[2] - 9); o.plugs[1].position.set(rope.pos[n * 3], rope.pos[n * 3 + 1], rope.pos[n * 3 + 2] - 9); } }
      C.set(c.drag ? c.drag.color || (air ? '#3f86d8' : '#22272b') : cableColor(doc, c)); let glow = 0; const ref = c.drag ? c.drag.ref : c.a, key = ref.join('.');
      if (o2.show) { if (air) C.lerp(P, 0.72 * (1 - Math.min(1, Math.max(0, sim.press(key)) / 4))); else if (sim.volt(key) === 1) glow = 0.55; }
      if (o2.hot === c.id || o2.sel === c.id) glow = Math.max(glow, 0) + (o2.sel === c.id ? 0.7 : 0.3);
      o.mat.color.copy(C); o.mat.emissive.copy(o2.sel === c.id ? C.set(0xffa51f) : C); o.mat.emissiveIntensity = glow;
      while (o.clips.length > c.clips.length) o.g.remove(o.clips.pop()); while (o.clips.length < c.clips.length) { const m = new THREE.Mesh(this.clipGeo, this.clipMat); m.castShadow = true; o.clips.push(m); o.g.add(m); }
      let q = 0; for (let i = 2; i < rope.n - 2 && q < o.clips.length; i++) if (rope.pin[i]) { const k = i * 3, m = o.clips[q++]; m.scale.setScalar(air ? 1 : 0.62); m.position.set(rope.pos[k], rope.pos[k + 1], rope.pos[k + 2] - rope.r + 1); m.rotation.z = Math.atan2(rope.pos[k + 4] - rope.pos[k - 2], rope.pos[k + 3] - rope.pos[k - 3]) + Math.PI / 2; }
    }
    for (const [id, o] of this.cables) if (!seen.has(id)) { this.root.remove(o.g); if (o.mesh) o.mesh.geometry.dispose(); o.mat.dispose(); this.cables.delete(id); }
  }
  puffs() { const m = this.puff = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false }), 160); m.count = 0; m.frustumCulled = false; this.root.add(m); this.cloud = []; }
  // kiáramló levegő: apró kockák a nyitott csatlakozónál
  blow(doc, sim, dt) {
    for (const l of sim.leaks) if (this.cloud.length < 150 && Math.random() < Math.min(1, l.q * 0.5) * dt * 60) { const it = doc.items.find((i) => i.id === l.id); if (!it) continue; const [x, y] = toWall(it, l.port.x + l.port.dir[0] * 14, l.port.y + l.port.dir[1] * 14), [dx, dy] = turn(it.rot, l.port.dir[0], l.port.dir[1]), r = () => Math.random() - 0.5; this.cloud.push({ x, y, z: l.port.z, vx: dx * 420 + r() * 160, vy: dy * 420 + r() * 160, vz: 60 + r() * 120, t: 0 }); }
    const M4 = new THREE.Matrix4(); this.cloud = this.cloud.filter((c) => (c.t += dt) < 0.45); this.cloud.forEach((c, i) => { const k = Math.exp(-4 * c.t), s = 4 + c.t * 26; c.x += c.vx * k * dt; c.y += c.vy * k * dt; c.z += c.vz * k * dt; M4.makeScale(s, s, s).setPosition(c.x, c.y, c.z); this.puff.setMatrixAt(i, M4); }); this.puff.count = this.cloud.length; this.puff.instanceMatrix.needsUpdate = true;
  }
  // kijelölés, célzott csatlakozó, szabad csatlakozók kábelhúzáskor
  marks(it, port, free, bad) {
    const b = this.selBox; b.visible = !!it; if (it) { const s = sizeOf(it.type, it.p); b.position.set(it.x, it.y, s.d / 2 + 2); b.rotation.z = it.rot * Math.PI / 2; b.scale.set(s.w + 12, s.h + 12, s.d + 8); b.material.color.setHex(bad ? 0xff3b2a : 0xffb01f); }
    this.ring.visible = !!port; if (port) this.ring.position.set(port.x, port.y, port.z + 3);
    const m = new THREE.Matrix4(); free.forEach((p, i) => { if (i < 400) { m.makeTranslation(p.x, p.y, p.z + 2); this.free.setMatrixAt(i, m); } }); this.free.count = Math.min(400, free.length); this.free.instanceMatrix.needsUpdate = true;
  }
  camera(pl) { this.cam.position.set(pl.x, pl.y, pl.z); this.cam.rotation.set(pl.pitch, pl.yaw, 0); if (this.cam.fov !== pl.fov) { this.cam.fov = pl.fov; this.cam.updateProjectionMatrix(); } this.cam.updateMatrixWorld(); }
  // sugár a képernyőpontból (-1..1), mm-ben a fal koordinátáiban
  rayAt(nx, ny) { const v = new THREE.Vector3(nx, ny, 0.5).unproject(this.cam).sub(this.cam.position).normalize(), p = this.cam.position; return { o: [p.x * 1000, (p.y - BASE) * 1000, p.z * 1000], d: v.toArray() }; }
  screenOf(x, y, z) { const v = new THREE.Vector3(x / 1000, y / 1000 + BASE, z / 1000).project(this.cam); return [(v.x + 1) / 2, (1 - v.y) / 2]; }
  render() { this.r.render(this.scene, this.cam); }
  resize() { const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  thumbs(list) {
    const pr = this.r.getPixelRatio(), out = {}, bg = this.r.getClearColor(new THREE.Color()); this.r.setPixelRatio(1); this.r.setSize(150, 120); this.r.setClearColor(0, 0);
    for (const it of list) {
      const s = new THREE.Scene(), o = this.make(it); s.add(o.g, new THREE.HemisphereLight(0xeaf2f8, 0x8b7f70, 2)); const l = new THREE.DirectionalLight(0xffffff, 2.6); l.position.set(-1, 2, 3); s.add(l);
      const c = new THREE.PerspectiveCamera(20, 1.25, 1, 9000), R = Math.max(o.s.w * 0.8 + 30, o.s.h * 1.05 + 30) * (PARTS[it.type].cyl ? 1.15 : 1), x0 = PARTS[it.type].cyl ? 30 : 0; c.position.set(x0 + R * 0.7, R * 0.75, R * 2.7); c.up.copy(NY); c.lookAt(x0, 0, 10); this.r.render(s, c); out[it.type] = this.r.domElement.toDataURL('image/png'); o.own.forEach((q) => q.dispose());
    }
    this.r.setClearColor(bg, 1); this.r.setPixelRatio(pr); return out;
  }
}
