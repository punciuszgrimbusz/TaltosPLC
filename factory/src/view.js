// Voxeles 3D megjelenítés (Three.js): csarnok, elemek, darabok, kijelölés, kamera
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { demoCanvas } from './hmi.js';
import { ELEMENTS, rayOf, partModel, partKey } from './elements.js';
import { Vox, meshVox, V } from './voxel.js';
import { home, level, link, minReach, solve, topOf } from './scara.js';

export const canvasTex = (w, h, draw, repeat) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 16;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
};
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export const speckle = (g, w, h, base, amp) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = 1 + (rnd() - 0.5) * amp; g.fillStyle = `rgb(${base.map((c) => Math.round(Math.min(255, c * k))).join(',')})`; g.fillRect(x, y, 1, 1); } };
const DIGITS = [[7, 5, 5, 5, 7], [2, 6, 2, 2, 7], [7, 1, 7, 4, 7], [7, 1, 7, 1, 7], [5, 5, 7, 1, 1], [7, 4, 7, 1, 7], [7, 4, 7, 5, 7], [7, 1, 1, 1, 1], [7, 5, 7, 5, 7], [7, 5, 7, 1, 7]];   // 3 × 5-ös képpontos számjegyek

// a modell kulcsa: a robot betanított pontjai közül csak a magasságuk változtat a formáján
const keyOf = (e) => e.type + JSON.stringify(e.p, (k, v) => (k === 'points' ? v.map((q) => q.h).join() : v)) + (e.fitKey || '');

export class View {
  constructor(host) {
    this.host = host;
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;   // a PCFSoft ebben a three.js-kiadásban simítatlan (kockás) árnyékot ad
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    host.append(r.domElement);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x9fb0ba); this.scene.fog = new THREE.Fog(0x9fb0ba, 30, 85);
    this.cam = new THREE.PerspectiveCamera(38, 1, 0.1, 160);
    this.ray = new THREE.Raycaster(); this.tmpQ = new THREE.Quaternion();
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 });
    this.ghostMat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.55, emissive: 0xf0a30a, emissiveIntensity: 0.15 });
    this.geo = new Map(); this.elems = new Map(); this.parts = new Map(); this.sel = new Map(); this.ghost = null;
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.lights(); this.hall();
    this.beltTex = canvasTex(16, 16, (g) => { speckle(g, 16, 16, [44, 49, 54], 0.12); g.fillStyle = '#4a525a'; g.fillRect(0, 0, 1, 16); g.fillRect(8, 0, 1, 16); });
  }
  // a kamera kezelője külön indul, hogy a felület egérkezelői előbb kapják meg az eseményt
  startControls() {
    const c = this.ctl = new OrbitControls(this.cam, this.r.domElement);
    c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
    c.enableDamping = true; c.dampingFactor = 0.12; c.maxPolarAngle = Math.PI / 2 - 0.03; c.minDistance = 1.5; c.maxDistance = 38; c.screenSpacePanning = false;
    this.home();
  }
  home() { this.setCam({ pos: [6.5, 8, 10.5], target: [0.4, 0.8, -0.2] }); }
  // séta: a kamera a látogató szeme, a kerülő kamera (ctl) közben áll
  walkCam(m) {
    if (m && !this.walking) this.orbit = this.getCam();
    if (!m) { if (this.walking) { this.walking = false; this.cam.fov = 38; this.cam.near = 0.1; this.cam.updateProjectionMatrix(); this.setCam(this.orbit); } return; }
    this.walking = true; this.cam.position.set(m.x, m.y, m.z); this.cam.rotation.set(m.pitch, m.yaw, 0, 'YXZ'); if (this.cam.fov !== m.fov || this.cam.near !== 0.04) { this.cam.fov = m.fov; this.cam.near = 0.04; this.cam.updateProjectionMatrix(); }
  }
  setCam(c) { if (this.walking) { this.orbit = c; return; } this.cam.position.fromArray(c.pos); this.ctl.target.fromArray(c.target); this.ctl.update(); }
  getCam() { if (this.walking) return this.orbit; const f = (v) => v.toArray().map((x) => Math.round(x * 100) / 100); return { pos: f(this.cam.position), target: f(this.ctl.target) }; }
  // szabad kamera: járás a nézés irányában (f: előre, s: jobbra), a magasság és a dőlés marad
  move(f, s, edge = 19.7) {
    const c = this.cam.position, t = this.ctl.target, dx = t.x - c.x, dz = t.z - c.z, l = Math.hypot(dx, dz) || 1, lim = (v, d) => Math.max(-edge, Math.min(edge, v + d)) - v, x = lim(t.x, (dx * f - dz * s) / l), z = lim(t.z, (dz * f + dx * s) / l);
    t.x += x; t.z += z; c.x += x; c.z += z;
  }
  // hangerő a kamerától mért távolság szerint (0..1)
  hears = (x, y, z) => { const c = this.cam.position, d = Math.hypot(c.x - x, c.y - y, c.z - z); return 1 / (1 + (d / 11) ** 2); };
  // az összes elem a képbe
  fit() {
    const b = new THREE.Box3(); for (const o of this.elems.values()) b.expandByObject(o.group);
    if (b.isEmpty()) return this.home();
    const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).length();
    const dir = this.cam.position.clone().sub(this.ctl.target).normalize();
    this.setCam({ pos: c.clone().addScaledVector(dir, Math.min(36, Math.max(5, s * 1.05))).toArray(), target: c.toArray() });
  }
  lights() {
    this.scene.add(new THREE.HemisphereLight(0xdce8f2, 0x7a6c5c, 1.5));
    const s = this.sun = new THREE.DirectionalLight(0xffe9c8, 3.1);
    s.castShadow = true; s.shadow.autoUpdate = false; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.02; s.shadow.radius = 3;
    Object.assign(s.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 });
    this.scene.add(s, s.target);
  }
  hall() {
    const N = 40, H = 9;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(N, N), new THREE.MeshStandardMaterial({ roughness: 0.95, map: canvasTex(64, 64, (g) => {
      speckle(g, 64, 64, [139, 140, 136], 0.09);
      g.fillStyle = 'rgba(60,62,62,.35)'; g.fillRect(0, 0, 64, 1); g.fillRect(0, 0, 1, 64);
      g.fillStyle = 'rgba(70,72,72,.12)'; for (let i = 0; i < 26; i++) g.fillRect(rnd() * 64 | 0, rnd() * 64 | 0, 1 + rnd() * 3 | 0, 1);
    }, [N / 4, N / 4]) }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; this.scene.add(floor);
    // sárga közlekedési sáv a csarnok szélén
    const stripe = new THREE.MeshStandardMaterial({ color: 0xd9ab1c, roughness: 0.9 });
    for (const k of [-1, 1]) for (const ax of [0, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(ax ? 0.19 : 32, 0.012, ax ? 32 : 0.19), stripe); m.position.set(ax ? k * 16 : 0, 0.004, ax ? 0 : k * 16); m.receiveShadow = true; this.scene.add(m); }
    // falak: csak belülről látszanak, így a kamera kívülről is belát
    const wall = canvasTex(64, 72, (g) => {
      speckle(g, 64, 72, [196, 199, 194], 0.04); g.fillStyle = 'rgba(80,90,96,.22)'; for (let x = 0; x < 64; x += 8) g.fillRect(x, 0, 1, 56);
      for (let y = 56; y < 72; y++) for (let x = 0; x < 64; x++) { const k = 0.94 + rnd() * 0.1; g.fillStyle = `rgb(${66 * k | 0},${88 * k | 0},${104 * k | 0})`; g.fillRect(x, y, 1, 1); }
      g.fillStyle = '#e9b91d'; g.fillRect(0, 55, 64, 1);
      g.fillStyle = '#eef6fb'; g.fillRect(8, 12, 48, 18); g.fillStyle = '#76858f'; for (const x of [8, 24, 40, 55]) g.fillRect(x, 12, 1, 18); g.fillRect(8, 20, 48, 1); g.fillRect(7, 30, 50, 2);
    }, [N / 8, 1]);
    const wm = new THREE.MeshStandardMaterial({ map: wall, roughness: 1, emissive: 0xffffff, emissiveMap: wall, emissiveIntensity: 0.18 });
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(N, H), wm); const a = i * Math.PI / 2; m.position.set(-Math.sin(a) * N / 2, H / 2, -Math.cos(a) * N / 2); m.rotation.y = a; this.scene.add(m); }
    this.grid = new THREE.GridHelper(32, 32, 0x2b3a44, 0x55636c); this.grid.position.y = 0.012; this.grid.material.transparent = true; this.grid.material.opacity = 0.35; this.scene.add(this.grid);
  }
  bufGeo(key, make) {
    let g = this.geo.get(key);
    if (!g) {
      const d = meshVox(make()); g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(d.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(d.normal, 3)); g.setAttribute('color', new THREE.BufferAttribute(d.color, 3));
      g.setIndex(new THREE.BufferAttribute(d.index, 1)); g.computeBoundingSphere(); this.geo.set(key, g);
    }
    return g;
  }
  makeElem(e, ghost) {
    const def = ELEMENTS[e.type], key = keyOf(e), o = { key, nodes: {}, group: new THREE.Group(), own: [] };
    if (def.carrier) { o.carrier = new THREE.Group(); o.turns = def.carrier === 'fordul'; o.group.add(o.carrier); }      // az elemmel együtt forduló / emelkedő rész
    // robot: egymásba ágyazott karok, a csuklók sorrendjében
    if (e.type === 'scara') { const l = link(e.p); o.arm = [0, l, l].map((x) => { const q = new THREE.Group(); q.position.x = x; return q; }); o.group.add(o.arm[0]); o.arm[0].add(o.arm[1]); o.arm[1].add(o.arm[2]); this.armTo(o, home(e.p)); }
    // döntött pálya: a pályatest a hossza mentén magasságban eltolva
    let deck = o.group;
    if (def.shear) { const k = def.shear(e.p); deck = new THREE.Group(); deck.matrixAutoUpdate = false; deck.matrix.makeShear(k, 0, 0, 0, 0, 0).setPosition(0, e.p.rise / 2 * V, 0); o.group.add(deck); }
    for (const g of def.build(e.p)) {
      let mat = ghost ? this.ghostMat : this.mat;
      if (g.glow !== undefined && !ghost) { mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: g.glow, emissiveIntensity: 0 }); o.own.push(mat); }
      const m = new THREE.Mesh(this.bufGeo(key + '|' + g.name, () => g.vox), mat);
      m.castShadow = !ghost; m.receiveShadow = !ghost;
      if (g.tilt) { m.position.set(g.tilt.x * V, g.tilt.y * V, g.pos[2] * V); m.rotation.z = g.tilt.angle; } else m.position.set(g.pos[0] * V, g.pos[1] * V, g.pos[2] * V);
      m.userData = { base: m.position.clone(), move: g.move, glow: g.glow !== undefined, dim: g.dim || 0 };
      o.nodes[g.name] = m; if (g.lamp) (o.lamps = o.lamps || []).push(g.name); (g.arm ? o.arm[g.arm - 1] : g.carry ? o.carrier : g.shear ? deck : o.group).add(m); if (g.shear) m.frustumCulled = false;
    }
    const rollers = def.rollers && def.rollers(e.p), b = def.belt && def.belt(e.p);
    if (rollers) this.makeRollers(o, rollers, e.p.h, ghost);
    if (b) {
      const t = this.beltTex.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(b.len, 1);
      const mat = ghost ? this.ghostMat.clone() : new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }), geo = new THREE.PlaneGeometry(b.len, 1);
      if (ghost) mat.vertexColors = false;
      const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.y = b.y * V + 0.003; m.receiveShadow = true;
      o.belt = t; o.own.push(mat, geo, t); deck.add(m);
    }
    if (def.sign && !ghost) {
      const s = def.sign(e.p), c = document.createElement('canvas'); c.width = 20; c.height = 9;
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
      const mat = new THREE.MeshBasicMaterial({ map: t }), sh = Math.min(0.4, s.y * 1.5), geo = new THREE.PlaneGeometry(sh * 20 / 9, sh); o.own.push(mat, geo, t); o.sign = { c, t, n: null };
      for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(geo, mat), a = i * Math.PI / 2; m.position.set(Math.sin(a) * s.x, s.y, Math.cos(a) * s.x); m.rotation.y = a; o.group.add(m); }
      this.drawSign(o, 0);
    }
    if (def.screen) {
      // kijelző: a képe a HMI-elem vászna (update), katalógusképen és a kézben minta
      const s = def.screen(e.p), mat = new THREE.MeshBasicMaterial({ map: this.screenTex(demoCanvas()), toneMapped: false }), geo = new THREE.PlaneGeometry(s.w * V, s.h * V), m = new THREE.Mesh(geo, mat); if (ghost) { mat.transparent = true; mat.opacity = 0.7; }
      m.position.set(s.x * V, s.y * V, 0); m.rotation.y = Math.PI / 2; m.userData.screen = true; o.screen = { m, ver: -1, src: null }; o.own.push(mat, geo, { dispose: () => mat.map.dispose() }); o.group.add(m);
    }
    if (def.ray) {
      const r = rayOf(e), mat = new THREE.MeshBasicMaterial({ color: r.color, transparent: true, opacity: 0.4, depthWrite: false }), geo = new THREE.BoxGeometry(1, 0.025, 0.025); geo.translate(0.5, 0, 0);
      const m = new THREE.Mesh(geo, mat); m.position.set(r.x * V, r.y * V, r.z * V); if (r.down) m.rotation.z = -Math.PI / 2; m.scale.x = o.range = r.len; m.raycast = () => {}; o.beam = m; o.own.push(mat, geo); o.group.add(m);
    }
    if (e.fitKey !== undefined && this.decorate && !ghost) this.decorate(this, o, e);      // Mester mód: felszerelt egységek, csatlakozók
    this.place(o, e);
    return o;
  }
  screenTex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
  // görgősor: hosszanként egy példányosított háló, a forgást a rollTo() állítja
  makeRollers(o, list, h, ghost) {
    const by = new Map(); for (const r of list) { const k = r.len + (r.thin ? 't' : ''); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
    o.rollers = [];
    for (const [k, rs] of by) {
      const len = rs[0].len, geo = this.bufGeo('gorgo|' + k, () => { const m = new Vox(4, 4, len); m.cyl('z', 2, 2, 2.3, 0, len, 0xaab4bc, 0.05); if (rs[0].thin) { m.box(0, 0, 0, 1, 4, len, null).box(3, 0, 0, 1, 4, len, null); m.box(0, 1, 0, 4, 2, len, 0xaab4bc, 0.05); } for (let z = 1; z < len - 1; z++) { m.set(1, 3, z, 0x59646c); m.set(2, 0, z, 0x59646c); } return m; });
      if (!geo.userData.c) { geo.translate(-2 * V, -2 * V, -len * V / 2); geo.computeBoundingSphere(); geo.userData.c = true; }
      const m = new THREE.InstancedMesh(geo, ghost ? this.ghostMat : this.mat, rs.length); m.castShadow = !ghost; m.receiveShadow = !ghost;
      o.rollers.push({ m, rs, y: h * V - 2 * V }); o.own.push(m); (o.carrier || o.group).add(m);
    }
    this.rollTo(o, 0);
  }
  rollTo(o, dist) {
    const a = Math.round(dist / (2 * V) * 8) / 8; if (o.rollA === a) return; o.rollA = a;
    const M = new THREE.Matrix4(), R = new THREE.Matrix4();
    for (const { m, rs, y } of o.rollers) { rs.forEach((r, i) => { M.makeRotationY(r.yaw).multiply(R.makeRotationZ(-a)).setPosition(r.x * V, y + (r.y || 0) * V, r.z * V); m.setMatrixAt(i, M); }); m.instanceMatrix.needsUpdate = true; if (!m.boundingSphere) m.computeBoundingSphere(); }
  }
  armTo(o, j) { const [a, b, c] = o.arm; a.rotation.y = j[0]; b.rotation.y = j[1]; c.rotation.y = j[2] - j[0] - j[1]; c.position.y = -j[3]; }
  // pont húzásakor, álló gépnél a kar a pont fölé áll; j = null: vissza alaphelyzetbe
  poseArm(id, j) { const o = this.elems.get(id); if (o) o.pose = j && [...j, 0]; }
  // a séta közben megnézett robotok: a kijelöltek mellett ezeknek is látszanak a pontjai
  setBots(ids) { if ((this.bots || []).join() === ids.join()) return; this.bots = ids; this.drawMarks(); }
  // a célzott vagy megfogott pont kiemelése: { id, n } vagy null
  setHot(m) { const k = m ? m.id + '|' + m.n : ''; if (this.hot === k) return; this.hot = k; this.heat(); }
  heat() {
    if (this.marks) this.marks.traverse((m) => {
      if (m.isSprite) { const on = m.userData.mark.id + '|' + m.userData.mark.n === this.hot; m.scale.setScalar(on ? 0.46 : 0.34); m.renderOrder = on ? 9 : 7; }
      if (m.userData.fat) m.visible = m.userData.fat === this.hot;
    });
  }
  // a kijelölt robot betanított pontjai és munkaterülete a képen; a pontok megfoghatók (pickMark)
  drawMarks(sel = this.markIds || []) {
    this.markIds = sel; const ids = new Set([...sel, ...(this.bots || [])]);
    if (this.marks) { this.scene.remove(this.marks); this.marks.traverse((m) => { if (m.geometry && !m.isSprite) m.geometry.dispose(); if (m.material) { if (m.material.map) m.material.map.dispose(); m.material.dispose(); } }); this.marks = null; }
    for (const id of ids) {
      const o = this.elems.get(id), e = o && o.e; if (!e || e.type !== 'scara') continue; const p = e.p, y = p.h * V + 0.02; this.marks = this.marks || new THREE.Group();
      const G = new THREE.Group(), line = (pts, col, op = 0.95) => { const m = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts.map((q) => new THREE.Vector3(...q))), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op, depthTest: false })); m.renderOrder = 6; G.add(m); };
      const ring = (d) => { const a = []; for (let i = 0; i < 64; i++) for (const k of [i, i + 1]) a.push([d * Math.cos(k * Math.PI / 32), y, d * Math.sin(k * Math.PI / 32)]); line(a, 0x2f8fe0, 0.6); }; ring(p.reach); ring(minReach(p));
      for (const q of p.points) {
        const y = level(p, q) * V + 0.02, ok = !!solve(p, q), col = ok ? 0xffb01f : 0xff3b2a, x = q.x * V, z = q.z * V, a = q.rot * Math.PI / 180, c = 0.3 * Math.cos(a), s = 0.3 * Math.sin(a), near = p.points.filter((o) => o.n < q.n && Math.hypot(o.x - q.x, o.z - q.z) < 6).length, top = topOf(p) * V + 0.02 + near * 0.36;
        line([[x - c, y, z + s], [x + c, y, z - s], [x - s, y, z - c], [x + s, y, z + c], [x, y, z], [x, top, z]], col);
        const t = canvasTex(32, 32, (g) => { g.fillStyle = ok ? '#ffb01f' : '#ff3b2a'; g.beginPath(); g.arc(16, 16, 15, 0, 7); g.fill(); g.fillStyle = '#14181a'; DIGITS[q.n].forEach((row, k) => { for (let b = 0; b < 3; b++) if (row & (4 >> b)) g.fillRect(10 + b * 4, 6 + k * 4, 4, 4); }); });
        const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false })); m.scale.setScalar(0.34); m.position.set(x, top, z); m.renderOrder = 7; m.userData.mark = { id, n: q.n }; G.add(m);
        // kiemelve vastag szár és talp: a számozott karika magasan van, közelről kilóg a képből
        const fat = new THREE.Group(), part = (geo, my, yaw = 0) => { const b = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92, depthTest: false })); b.renderOrder = 8; b.position.y = my; b.rotation.y = yaw; fat.add(b); };
        part(new THREE.CylinderGeometry(0.045, 0.045, top - y, 12), (y + top) / 2); part(new THREE.TorusGeometry(0.3, 0.04, 8, 32).rotateX(Math.PI / 2), y); for (const k of [0, Math.PI / 2]) part(new THREE.BoxGeometry(0.6, 0.05, 0.07), y, a + k);
        fat.position.set(x, 0, z); fat.visible = false; fat.userData.fat = id + '|' + q.n; G.add(fat);
        // láthatatlan fogantyú: a kereszt és a rúd is megfogható
        for (const [geo, my] of [[new THREE.CylinderGeometry(0.3, 0.3, 0.06, 12), y], [new THREE.CylinderGeometry(0.09, 0.09, top - y, 6), (y + top) / 2]]) { const b = new THREE.Mesh(geo, new THREE.MeshBasicMaterial()); b.visible = false; b.position.set(x, my, z); b.userData.mark = { id, n: q.n }; G.add(b); }
      }
      G.position.set(e.x, 0, e.z); G.rotation.y = e.rot * Math.PI / 2; this.marks.add(G);
    }
    if (this.marks) { this.scene.add(this.marks); this.marks.updateMatrixWorld(true); this.heat(); }
  }
  drawSign(o, n) {
    if (o.sign.n === n) return; o.sign.n = n;
    const g = o.sign.c.getContext('2d'), s = String(Math.max(0, n)); g.fillStyle = '#14181a'; g.fillRect(0, 0, 20, 9); g.fillStyle = '#ffb52b';
    let x = Math.floor((20 - (s.length * 4 - 1)) / 2);
    for (const ch of s) { DIGITS[+ch].forEach((row, y) => { for (let b = 0; b < 3; b++) if (row & (4 >> b)) g.fillRect(x + b, y + 2, 1, 1); }); x += 4; }
    o.sign.t.needsUpdate = true;
  }
  place(o, e) { o.e = e; o.group.position.set(e.x, 0, e.z); o.group.rotation.y = e.rot * Math.PI / 2; }
  drop(o) { this.root.remove(o.group); o.own.forEach((x) => x.dispose()); }
  // a modell és a jelenet összehangolása; csak a megváltozott elem épül újra
  sync(elems) {
    this.rev = (this.rev || 0) + 1;      // a séta ebből tudja, hogy változott a csarnok
    const seen = new Set(), all = this.dressAll && this.dressAll(elems);
    for (const e of elems) {
      seen.add(e.id);
      let o = this.elems.get(e.id); const d = this.dress ? this.dress(e, all) : e;
      if (o && o.key !== keyOf(d)) { this.drop(o); o = null; }
      if (!o) { o = this.makeElem(d); o.group.userData.id = e.id; this.elems.set(e.id, o); this.root.add(o.group); }
      this.place(o, e);
    }
    for (const [id, o] of this.elems) if (!seen.has(id)) { this.drop(o); this.elems.delete(id); }
    if (this.geo.size > 600) this.pruneGeo();
    this.select([...this.sel.keys()].filter((id) => seen.has(id)));
  }
  pruneGeo() { const used = new Set(); this.scene.traverse((x) => x.geometry && used.add(x.geometry)); for (const [k, g] of this.geo) if (!used.has(g)) { g.dispose(); this.geo.delete(k); } }
  // ütközés jelzése: a kijelölés és a lerakandó elem piros
  setBad(bad) {
    if (this.bad === bad) return; this.bad = bad;
    this.ghostMat.emissive.setHex(bad ? 0xff2a1a : 0xf0a30a); this.ghostMat.emissiveIntensity = bad ? 0.7 : 0.15;
    for (const h of this.sel.values()) h.material.color.setHex(bad ? 0xff3b2a : 0xffb01f);
  }
  select(ids) {
    for (const h of this.sel.values()) { this.scene.remove(h); h.geometry.dispose(); }
    this.sel.clear(); this.drawMarks(ids);
    for (const id of ids) {
      const o = this.elems.get(id); if (!o) continue;
      o.group.updateMatrixWorld(true);
      const b = new THREE.Box3(); o.group.traverse((m) => { if (m.isMesh && m !== o.beam) b.expandByObject(m); }); b.expandByScalar(0.04);
      const h = new THREE.Box3Helper(b, this.bad ? 0xff3b2a : 0xffb01f); h.material.depthTest = false; h.material.transparent = true; h.renderOrder = 5; this.sel.set(id, h); this.scene.add(h);
    }
  }
  setGhost(e) {
    if (e && this.dress) e = this.dress(e);
    if (this.ghost && (!e || this.ghost.key !== keyOf(e))) { this.drop(this.ghost); this.ghost = null; }
    if (!e) return;
    if (!this.ghost) { this.ghost = this.makeElem(e, true); this.root.add(this.ghost.group); }
    this.place(this.ghost, e); this.ghost.group.visible = e.visible !== false;
  }
  // futás közbeni állapot; sim = null: alaphelyzet
  update(sim, alpha, plcState) {
    const mix = (a, b) => a + (b - a) * alpha;
    for (const [id, o] of this.elems) {
      const i = sim && sim.byId.get(id), n = o.nodes, mv = i ? mix(i.prevMove, i.move) : 0;
      const glow = (k, on) => { const m = n[k]; if (m) { m.material.emissiveIntensity = on ? 0.95 : m.userData.dim; m.material.color.setScalar(on || m.userData.dim ? 1 : 0.35); } };
      if (o.rollers) this.rollTo(o, mv);
      if (o.carrier) { const q = i ? mix(i.prevPos, i.pos) : 0; if (o.turns) o.carrier.rotation.y = q; else o.carrier.position.y = q; }
      if (o.arm) { this.armTo(o, i ? i.pj.map((v, k) => mix(v, i.j[k])) : o.pose || o.home || (o.home = home(o.e.p))); glow('ledFog', i && i.held); glow('ledHiba', i && i.err); }
      if (o.belt) o.belt.offset.x = -Math.floor((((mv % 1) + 1) % 1) * 16) / 16;
      if (o.beam) { const p = i ? i.hit : null, len = o.range; o.beam.scale.x = p !== null && p !== undefined ? Math.max(0.01, p) : len; o.beam.material.opacity = i && i.on ? 0.95 : 0.4; glow('led', i && i.on); if (i && i.e.type === 'szin') { const c = i.color || '#ffffff'; n.led.material.emissive.set(c); n.led.material.color.set(i.on ? c : '#595959'); o.beam.material.color.set(c); } }
      if (o.sign) this.drawSign(o, i ? i.count : 0);
      if (o.screen && this.hmi) { const c = this.hmi.get(id), s = o.screen, mt = s.m.material; if (c && s.src !== c) { mt.map.dispose(); mt.map = this.screenTex(c.canvas); s.src = c; s.ver = c.ver; } if (c && s.ver !== c.ver) { s.ver = c.ver; mt.map.needsUpdate = true; } }
      if (n.lap) for (const k of ['lap', 'rud']) { const m = n[k]; if (!m) continue; const u = m.userData; if (u.move === 'x') { const a = m.rotation.z; m.position.x = u.base.x + mv * Math.cos(a); m.position.y = u.base.y + mv * Math.sin(a); } else m.position.y = u.base.y - mv; }
      if (n.ledHatul) { glow('ledSzelep', i && i.on); glow('ledHatul', !i || i.move <= 0.02 * i.e.p.stroke); glow('ledElol', i && i.move >= 0.98 * i.e.p.stroke); }
      else if (n.led && !o.beam) glow('led', i && i.on);
      if (n.sapka) { n.sapka.position.x = n.sapka.userData.base.x - (i && i.on ? V : 0); glow('sapka', i && i.on); }
      if (n.kar) n.kar.position.z = n.kar.userData.base.z + (i && i.on ? 4 * V : 0);
      if (o.lamps) for (const k of o.lamps) glow(k, sim && sim.output(id + '.' + k));
      if (n.hiba) { glow('run', sim && plcState === 'RUN'); glow('stop', plcState === 'STOP'); glow('hiba', plcState === 'HIBA'); }
    }
    const live = new Set();
    if (sim) for (const q of sim.parts) {
      live.add(q.id);
      let m = this.parts.get(q.id);
      if (!m) { const d = q.spec, g = this.bufGeo('part|' + partKey(d), () => partModel(d)); if (!g.userData.c) { g.translate(-d.w * V / 2, -d.h * V / 2, -d.d * V / 2); g.userData.c = true; } m = new THREE.Mesh(g, this.mat); m.castShadow = m.receiveShadow = true; m.userData.part = q; this.parts.set(q.id, m); this.root.add(m); }
      m.position.set(mix(q.pPos.x, q.pos.x), mix(q.pPos.y, q.pos.y), mix(q.pPos.z, q.pos.z));
      m.quaternion.copy(q.pRot).slerp(this.tmpQ.copy(q.rot), alpha);
    }
    for (const [id, m] of this.parts) if (!live.has(id)) { this.root.remove(m); this.parts.delete(id); }
  }
  render() {
    let t = this.cam.position;
    if (!this.walking) { this.ctl.update(); t = this.ctl.target; t.x = Math.max(-18, Math.min(18, t.x)); t.z = Math.max(-18, Math.min(18, t.z)); t.y = Math.max(0, Math.min(6, t.y)); }
    this.sun.target.position.set(Math.round(t.x), 0, Math.round(t.z)); this.sun.position.copy(this.sun.target.position).add(new THREE.Vector3(9, 19, 11));
    this.scene.matrixWorldAutoUpdate = false; this.scene.updateMatrixWorld(); this.shade(); this.r.render(this.scene, this.cam);
  }
  // Az árnyéktérkép csak akkor készül újra, ha valami, ami árnyékot vet, elmozdult vagy megváltozott; folyamatos mozgásnál legfeljebb kb. 40-szer másodpercenként
  shade() {
    const t = this.sun.position; let a = t.x * 31 + t.z * 7, b = 0, n = 0;
    this.scene.traverseVisible((m) => { if (!m.castShadow || !m.isMesh) return; const e = m.matrixWorld.elements, g = m.geometry, k = ++n % 97 + 1; a += k * (e[12] + e[13] * 3.1 + e[14] * 7.3) + (e[0] * 1.7 + e[5] * 2.3 + e[2] * 5.9 + e[4] * 0.7) * k; b += k * (g.id + g.attributes.position.version * 13 + (m.isInstancedMesh ? m.instanceMatrix.version * 17 + m.count : 0)); });
    const key = `${n}|${a.toFixed(5)}|${b}`, now = performance.now(); if (key === this.shadeKey || now - (this.shadeAt || 0) < 25) return; this.shadeKey = key; this.shadeAt = now; this.sun.shadow.needsUpdate = true;
  }
  // A vászon képpontjai pontosan a képernyő képpontjaira esnek (törtszámú Windows-nagyításnál is), különben a böngésző átméretezi és elmossa a képet.
  // box: a színpad mérete fizikai képpontban (a ResizeObservertől); scale: ennél finomabb vagy durvább rajzolás (a gyakorlófal állítja)
  resize() {
    const dpr = window.devicePixelRatio || 1, W = Math.max(1, this.host.clientWidth), H = Math.max(1, this.host.clientHeight), b = this.box, ok = b && Math.abs(b[0] / dpr - W) < 1 && Math.abs(b[1] / dpr - H) < 1;
    const w = ok ? b[0] / dpr : W, h = ok ? b[1] / dpr : H, pr = Math.min(2, dpr) * (this.scale || 1);
    if (this.r.getPixelRatio() !== pr) this.r.setPixelRatio(pr); this.r.setSize(w + 1e-4, h + 1e-4); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  // egér: { id } elem, { part } darab, vagy a padló pontja; ev = null: a kép közepe (séta)
  setRay(ev) { if (!ev) { this.cam.updateMatrixWorld(); this.ray.setFromCamera(new THREE.Vector2(0, 0), this.cam); return; } const b = this.r.domElement.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2((ev.clientX - b.left) / b.width * 2 - 1, 1 - (ev.clientY - b.top) / b.height * 2), this.cam); }
  // skip: ennek az elemnek a takarásában lévőt adja (falra szerelt elem húzása)
  pick(ev, skip) {
    this.setRay(ev);
    const g = this.ghost && this.ghost.group, own = skip && this.root.children.find((q) => q.userData.id === skip); if (g) this.root.remove(g); if (own) this.root.remove(own);
    const h = this.ray.intersectObjects(this.root.children, true)[0]; if (g) this.root.add(g); if (own) this.root.add(own);
    if (!h) return null;
    let o = h.object; while (o && !o.userData.id && !o.userData.part) o = o.parent;
    return o ? { id: o.userData.id, part: o.userData.part, fit: h.object.userData.fit, point: h.point, n: h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : null, dist: h.distance, uv: h.object.userData.screen && h.uv ? [h.uv.x, 1 - h.uv.y] : null } : null;
  }
  // a robot betanított pontja az egér vagy a célkereszt alatt: { id, n, point, dist }
  pickMark(ev) { if (!this.marks) return null; this.setRay(ev); const m = this.ray.intersectObject(this.marks, true).find((x) => x.object.userData.mark); return m ? { ...m.object.userData.mark, point: m.point.clone(), dist: m.distance } : null; }
  onPlane(ev, y) { this.setRay(ev); return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3()); }
  onFacing(ev, p) { this.setRay(ev); const n = this.cam.getWorldDirection(new THREE.Vector3()); return this.ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(p.x, p.y, p.z)), new THREE.Vector3()); }
  // képernyőpont az elem fölött (feliratokhoz)
  labelPos(id) {
    const o = this.elems.get(id); if (!o) return null;
    if (!o.top) { const b = new THREE.Box3(); o.group.traverse((m) => { if (m.isMesh && m !== o.beam) b.expandByObject(m); }); o.top = b.max.y + 0.12; }
    const v = new THREE.Vector3(o.group.position.x, o.top, o.group.position.z).project(this.cam);
    return v.z > 1 ? null : { x: (v.x + 1) / 2 * this.host.clientWidth, y: (1 - v.y) / 2 * this.host.clientHeight };
  }
  // katalóguskép egy elemről
  thumb(type, p) {
    const s = new THREE.Scene(), o = this.makeElem({ type, p, x: 0, z: 0, rot: 0 }); s.add(o.group);
    if (o.beam) o.beam.scale.x = 0.4;
    s.add(new THREE.HemisphereLight(0xdce8f2, 0x7a6c5c, 1.7)); const d = new THREE.DirectionalLight(0xffe9c8, 3); d.position.set(4, 7, 5); s.add(d);
    const b = new THREE.Box3().setFromObject(o.group), c = b.getCenter(new THREE.Vector3()), sp = b.getBoundingSphere(new THREE.Sphere()), cam = new THREE.PerspectiveCamera(24, 1.25, 0.1, 100);
    cam.position.copy(c).add(new THREE.Vector3(1, 0.75, 1.25).normalize().multiplyScalar(sp.radius / Math.sin(12 * Math.PI / 180) * 0.95)); cam.lookAt(c);
    this.r.setClearColor(0, 0); this.r.render(s, cam); const url = this.r.domElement.toDataURL('image/png');
    this.drop(o); s.remove(o.group); return url;
  }
  // egy munkadarab képe a tulajdonságlaphoz (gyorsítótárazva)
  partThumb(q) {
    const key = partKey(q); this.partImg = this.partImg || new Map(); if (this.partImg.has(key)) return this.partImg.get(key);
    const d = meshVox(partModel(q)), g = new THREE.BufferGeometry(); for (const [k, a] of [['position', d.position], ['normal', d.normal], ['color', d.color]]) g.setAttribute(k, new THREE.BufferAttribute(a, 3)); g.setIndex(new THREE.BufferAttribute(d.index, 1)); g.translate(-q.w * V / 2, -q.h * V / 2, -q.d * V / 2);
    const s = new THREE.Scene(); s.add(new THREE.Mesh(g, this.mat), new THREE.HemisphereLight(0xdce8f2, 0x7a6c5c, 1.7)); const l = new THREE.DirectionalLight(0xffe9c8, 3); l.position.set(4, 7, 5); s.add(l);
    const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 50); cam.position.set(1, 0.8, 1.35).normalize().multiplyScalar(4); cam.lookAt(0, 0, 0);
    const pr = this.r.getPixelRatio(), bg = this.r.getClearColor(new THREE.Color()); this.r.setPixelRatio(1); this.r.setSize(96, 96); this.r.setClearColor(0, 0); this.r.render(s, cam); const url = this.r.domElement.toDataURL('image/png');
    this.r.setClearColor(bg, 1); this.r.setPixelRatio(pr); this.resize(); g.dispose(); this.r.render(this.scene, this.cam);
    if (this.partImg.size > 200) this.partImg.clear(); this.partImg.set(key, url); return url;
  }
  thumbs(list) {
    const pr = this.r.getPixelRatio(); this.r.setPixelRatio(1); this.r.setSize(150, 120);
    const bg = this.r.getClearColor(new THREE.Color()); const out = {};
    for (const [t, p] of list) out[t] = this.thumb(t, p);
    this.r.setClearColor(bg, 1); this.r.setPixelRatio(pr); this.resize();
    return out;
  }
}
