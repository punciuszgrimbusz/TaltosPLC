// Gyakorlófal – 3D megjelenítés: tanműhely, profilfal, elemek, csövek, vezetékek. A csarnokkal közös rajzolót (WebGL) használja.
import * as THREE from 'three';
import { canvasTex, speckle } from '../view.js';
import { Vox, meshVox } from '../voxel.js';
import { demoCanvas } from '../hmi.js';
import { PARTS, CATS, modelOf, scaleOf, sizeOf, defaults, txt, VX, M, BUS_AB, BUS_A, BUS_B } from './parts.js';
import { W, H, BUS_COLOR, NET_COLOR, PLUG_COLOR, baseId, boardOf, cableColor, isBus, toWall, turn } from './model.js';

// elempaletta a fal jobb oldalán, a néző felé fordítva (mm; x0: a fal felőli éle)
export const PAL = { x0: 1700, w: 1340, h: 1700, a: 0.5, cols: 8 };
export const BASE = 0.6;                        // a fal alsó éle (m)
const S = 16 * VX;                              // voxelmodell → mm
const BLK = 0x20262b;
const keyOf = (it) => it.type + JSON.stringify(it.p) + it.name + (it.note || '') + (it.tags ? JSON.stringify(it.tags) : ''), cut = (g, e) => g === 3 || g === e + 1;      // cut: a kábelszakasz e. vége kábelkivezetés, nincs rajta dugó
const INK = '#1c2226', PAPER = '#f1efe6', PX = 6, DASH = 44;
const ONE = new THREE.Matrix4(), NOAIR = { p: () => 0 };
const NY = new THREE.Vector3(0, 1, 0), NZ = new THREE.Vector3(0, 0, 1);
const UPZ = [0, 0, 1];
const RING = Object.fromEntries([6, 8].map((n) => [n, Array.from({ length: 2 * n }, (_, i) => (i & 1 ? Math.sin : Math.cos)((i >> 1) / n * Math.PI * 2))]));

// aktív vezeték: a saját színe megmarad, rajta világos csíkok; uLive.x erősség, .y eltolás (mm)
// kijelölt kábel: a fény színe, rétegenként a vastagsága (mm) és az átlátszósága
const HALO = 0x7dff9b, HALOS = [[2.5, 0.42], [6, 0.2], [11, 0.1]];
const BARE = 70, FAN = 26, TWIST = 24;      // RS485: a köpeny nélküli vég hossza, az erek szétágazása, egy csavarás (mm)
const wireMat = () => {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.55 }), u = m.userData.live = { value: new THREE.Vector2() };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLive = u; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float along; varying float vAlong;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlong = along;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uLive; varying float vAlong;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float d = abs(fract((vAlong - uLive.y) / ${DASH}.0) - 0.5) * ${DASH}.0, w = fwidth(vAlong) + 0.5, k = uLive.x * (1.0 - smoothstep(4.5 - w, 4.5 + w, d));
        diffuseColor.rgb *= 1.0 - k; totalEmissiveRadiance = mix(totalEmissiveRadiance, mix(diffuse, vec3(1.0, 0.97, 0.86), 0.85), k); }`);
  };
  return m;
};

// előlap: a kép színe és átlátszósága külön él, így a félig fedett képpontoknak nincs sötét szegélye.
// Képpontonként négy minta egy szinttel finomabb képből: a vékony vonal távolról és ferdén is éles; nagyításkor a vonal széle képpontnyi marad.
const plateMat = (map) => { const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false }); m.onBeforeCompile = unmix; return m; };
const unmix = (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
    vec2 du = dFdx(vMapUv), dv = dFdy(vMapUv), ts = vec2(textureSize(map, 0));
    vec4 tx = 0.25 * (texture2D(map, vMapUv + 0.125 * du + 0.375 * dv, -1.2) + texture2D(map, vMapUv - 0.125 * du - 0.375 * dv, -1.2) + texture2D(map, vMapUv + 0.375 * du - 0.125 * dv, -1.2) + texture2D(map, vMapUv - 0.375 * du + 0.125 * dv, -1.2));
    vec3 tc = tx.rgb / max(tx.a, 0.004); float big = 1.0 / max(max(length(du * ts), length(dv * ts)), 0.02), ta = clamp((tx.a - 0.5) * max(1.35, big) + 0.5, 0.0, 1.0);
    diffuseColor *= vec4(mix(pow(tc * 0.9478672986 + 0.0521327014, vec3(2.4)), tc * 0.0773993808, vec3(lessThanEqual(tc, vec3(0.04045)))), ta);`);
};

// Mester mód: a faltól átvett elemek a csarnok anyagait kapják. Kockás, 3 voxeles foltok, mint a gépeken, tompább és melegebb színek, sötétebb él a szerelőlapnál.
const STAIN = 3, WARM = [1.0, 0.965, 0.9];
const hallLook = (v) => {
  const n = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  for (let z = 0; z < v.d; z++) for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
    const i = v.idx(x, y, z), c = v.c[i]; if (!c) continue; const rgb = [(c >> 16) & 255, (c >> 8) & 255, c & 255], g = (rgb[0] + rgb[1] + rgb[2]) / 3, k = (1 + (n(Math.floor(x / STAIN), Math.floor(y / STAIN), Math.floor(z / STAIN)) - 0.5) * 0.2) * (v.d > 3 && z < 2 ? 0.8 : 1) * 0.93;
    v.c[i] = rgb.reduce((o, q, j) => (o << 8) | Math.max(0, Math.min(255, Math.round((q * 0.9 + g * 0.1) * k * WARM[j]))), 1);
  }
  return v;
};
const shade = () => canvasTex(32, 32, (g) => { g.clearRect(0, 0, 32, 32); for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(12,14,16,.08)'; g.fillRect(i, i, 32 - 2 * i, 32 - 2 * i); } });

// A középvonal egyenes szakaszain nem kell gyűrű: helyben kihagyja őket, a megmaradt sorok számát adja. A nagyobb töréseknél az előtte lévő is marad, hogy a cső ne vékonyodjon el.
function thin(C, rows) {
  let n = 1, lx = C[0], ly = C[1], lz = C[2]; const turn = (ax, ay, az, bx, by, bz, lim) => { const d = ax * bx + ay * by + az * bz; return d <= 0 || d * d < lim * (ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz); };
  for (let r = 1; r < rows; r++) {
    const q = r * 3, x = C[q], y = C[q + 1], z = C[q + 2]; if (r + 1 < rows) { const ux = C[q + 3] - x, uy = C[q + 4] - y, uz = C[q + 5] - z; if (!turn(x - lx, y - ly, z - lz, ux, uy, uz, 0.9992) && !(r + 2 < rows && turn(ux, uy, uz, C[q + 6] - C[q + 3], C[q + 7] - C[q + 4], C[q + 8] - C[q + 5], 0.97))) continue; }
    const k = n++ * 3; C[k] = lx = x; C[k + 1] = ly = y; C[k + 2] = lz = z;
  }
  return n;
}
export class FalView {
  // into: { group, cam } – Mester módban a szerelőlap a csarnok gépszekrényében van: a csarnok kamerája és fényei élnek, itt csak az elemek és a kábelek készülnek
  constructor(renderer, host, into) {
    this.r = renderer; this.host = host; this.into = into || null; this.scene = into ? into.group : new THREE.Scene(); if (!into) this.scene.background = new THREE.Color(0xaab6bd);
    this.cam = into ? into.cam : new THREE.PerspectiveCamera(58, 1, 0.03, 30); if (!into) this.cam.rotation.order = 'YXZ';
    this.mat = new THREE.MeshStandardMaterial(into ? { vertexColors: true, roughness: 0.82, metalness: 0.02 } : { vertexColors: true, roughness: 0.7, metalness: 0.05 });
    this.ghostMat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.6, emissive: 0xf0a30a, emissiveIntensity: 0.18 });
    this.tmpV = new THREE.Vector3(); this.tmpQ = new THREE.Quaternion();
    this.geo = new Map(); this.items = new Map(); this.cables = new Map(); this.plates = new Map();
    this.root = new THREE.Group(); this.root.scale.setScalar(0.001); this.root.position.y = BASE; this.scene.add(this.root);
    this.plugGeo = new THREE.BoxGeometry(9, 9, 14); this.clipGeo = new THREE.BoxGeometry(34, 20, 9); this.clipMat = new THREE.MeshStandardMaterial({ color: 0x20262b, roughness: 0.6 });
    const many = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 0; m.castShadow = !into; m.frustumCulled = false; this.root.add(m); return m; };
    this.plugs = many(this.plugGeo, new THREE.MeshLambertMaterial(), 1024); this.clips = many(this.clipGeo, this.clipMat, 2048);
    this.busMat = [BUS_A, BUS_B].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5 }));
    if (!into) this.room(); this.puffs(); if (!into) { this.sample = true; this.palette(); this.sample = false; }   // a minták bekapcsolt jelzéssel látszanak
    const mk = (c) => { const m = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true })); m.renderOrder = 5; m.visible = false; this.root.add(m); return m; };
    this.selBox = mk(0xffb01f); this.ring = new THREE.Mesh(new THREE.TorusGeometry(13, 1.6, 6, 24), new THREE.MeshBasicMaterial({ color: 0xffb01f, depthTest: false, transparent: true })); this.ring.renderOrder = 6; this.ring.visible = false; this.root.add(this.ring);
    this.free = new THREE.InstancedMesh(new THREE.TorusGeometry(12, 1.1, 5, 18), new THREE.MeshBasicMaterial({ color: 0x5fe08a, depthTest: false, transparent: true, opacity: 0.85 }), 400); this.free.count = 0; this.free.renderOrder = 5; this.free.frustumCulled = false; this.root.add(this.free);
  }
  room() {
    const sc = this.scene, std = (o) => new THREE.MeshLambertMaterial(o), box = (w, h, d, x, y, z, mat, shadow = true) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = shadow; sc.add(m); return m; };
    sc.add(new THREE.HemisphereLight(0xeaf2f8, 0x8b7f70, 1.55));
    const s = new THREE.DirectionalLight(0xfff0d8, 2.5); s.position.set(-1.6, 4.4, 4.2); s.target.position.set(0, 1.4, 0); s.castShadow = true; s.shadow.mapSize.set(4096, 4096); s.shadow.bias = -0.0003; s.shadow.normalBias = 0.003; s.shadow.camera.near = 1; s.shadow.camera.far = 12; s.shadow.autoUpdate = false; sc.add(s, s.target); this.sun = s; this.dirty = true; this.shadowAt = -1e9;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), std({ map: canvasTex(64, 64, (g) => { speckle(g, 64, 64, [126, 131, 130], 0.08); g.fillStyle = 'rgba(40,46,48,.4)'; g.fillRect(0, 0, 64, 1); g.fillRect(0, 0, 1, 64); }, [9, 7]) })); floor.rotation.x = -Math.PI / 2; floor.position.z = 3.2; floor.receiveShadow = true; sc.add(floor);
    const wallTex = canvasTex(64, 64, (g) => { speckle(g, 64, 64, [214, 212, 201], 0.03); for (let y = 44; y < 64; y++) for (let x = 0; x < 64; x++) { const k = 0.95 + ((x * 7 + y * 13) % 9) / 90; g.fillStyle = `rgb(${72 * k | 0},${104 * k | 0},${116 * k | 0})`; g.fillRect(x, y, 1, 1); } g.fillStyle = '#e0ae24'; g.fillRect(0, 43, 64, 1); }), wm = (n) => { const t = wallTex.clone(); t.wrapS = THREE.RepeatWrapping; t.repeat.set(n, 1); return std({ map: t }); };
    for (const [w, x, z, a] of [[9, 0, -0.12, 0], [9, 0, 6.7, Math.PI], [7, -4.5, 3.2, Math.PI / 2], [7, 4.5, 3.2, -Math.PI / 2]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.2), wm(w / 3)); m.position.set(x, 1.6, z); m.rotation.y = a; m.receiveShadow = true; sc.add(m); }
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(9, 7), new THREE.MeshBasicMaterial({ color: 0xc9ccc8 })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3.2, 3.2); sc.add(ceil);
    for (const x of [-1.6, 1.6]) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.04, 0.2), new THREE.MeshBasicMaterial({ color: 0xfffdf4 })); l.position.set(x, 3.17, 2); sc.add(l); }
    // a profilfal: 40 mm-es hornyok, alumíniumkeret, lábak
    const groove = canvasTex(8, 32, (g) => { speckle(g, 8, 32, [178, 186, 190], 0.035); for (let y = 0; y < 32; y += 16) { g.fillStyle = '#9aa4a9'; g.fillRect(0, y + 6, 8, 4); g.fillStyle = '#6d777d'; g.fillRect(0, y + 7, 8, 2); g.fillStyle = '#d2d9dc'; g.fillRect(0, y + 10, 8, 1); } }, [W / 40, H / 80]);
    const board = box(W / 1000, H / 1000, 0.04, 0, BASE + H / 2000, -0.02, [0, 1, 2, 3, 4, 5].map((i) => std(i === 4 ? { map: groove } : { color: 0x9aa4a9 }))); board.castShadow = true;
    const fr = std({ color: 0x3a444b }), w2 = W / 2000 + 0.03, hh = H / 1000;
    box(W / 1000 + 0.12, 0.06, 0.09, 0, BASE + hh + 0.03, -0.015, fr); box(W / 1000 + 0.12, 0.06, 0.09, 0, BASE - 0.03, -0.015, fr);
    for (const k of [-1, 1]) { box(0.06, hh + BASE + 0.06, 0.09, k * w2, (hh + BASE + 0.06) / 2, -0.015, fr); box(0.08, 0.05, 0.6, k * w2, 0.025, 0.14, fr); }
    // munkapad a fal alatt fiókokkal
    box(2.6, 0.04, 0.42, 0, 0.42, 0.22, std({ color: 0xb98a55 })); box(2.5, 0.38, 0.36, 0, 0.21, 0.2, std({ color: 0x4d5c66 }));
    for (let i = 0; i < 4; i++) for (const y of [0.12, 0.3]) { box(0.58, 0.15, 0.01, -0.93 + i * 0.62, y, 0.385, std({ color: 0x5f717c })); box(0.18, 0.015, 0.02, -0.93 + i * 0.62, y + 0.045, 0.395, std({ color: 0xd7dcde })); }
    // kompresszor a sarokban
    const k = new Vox(44, 36, 20); k.cyl('x', 12, 10, 8.5, 2, 40, 0x2f6fc4, 0.05).box(6, 0, 3, 3, 5, 14, 0x20262b).box(35, 0, 3, 3, 5, 14, 0x20262b).box(8, 20, 4, 14, 10, 12, 0x3a444b).box(24, 20, 5, 10, 13, 10, 0x8d979e).box(26, 32, 7, 6, 3, 6, 0x20262b); for (let y = 21; y < 32; y += 2) k.box(23, y, 4, 12, 1, 12, 0xa9b2b8);
    const km = new THREE.Mesh(this.buf('kompresszor', () => k), this.mat); km.scale.setScalar(16 * 0.022); km.position.set(-4.2, 0, 0.75); km.rotation.y = Math.PI / 2; km.castShadow = km.receiveShadow = true; sc.add(km);
    this.climate();
    // ablak
    const win = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.3), new THREE.MeshBasicMaterial({ map: canvasTex(48, 26, (g) => { const a = g.createLinearGradient(0, 0, 0, 26); a.addColorStop(0, '#a9d2ec'); a.addColorStop(1, '#eaf4f5'); g.fillStyle = a; g.fillRect(0, 0, 48, 26); g.fillStyle = '#6f8b79'; for (let x = 0; x < 48; x++) g.fillRect(x, 22 - (x * 5 % 7 > 3 ? 1 : 0), 1, 5); g.fillStyle = '#e8ecec'; for (const x of [0, 15, 31, 46]) g.fillRect(x, 0, 2, 26); g.fillRect(0, 0, 48, 1); g.fillRect(0, 25, 48, 1); }) })); win.position.set(-4.49, 1.9, 2.6); win.rotation.y = Math.PI / 2; sc.add(win);
  }
  // ---- a szoba klímája: olajradiátor, párásító a kis asztalon, szellőztető a falban, szobai hőmérő ----
  climate() {
    const sc = this.scene, W0 = 0xe6e4da, vox = (key, make, k, x, y, z) => { const m = new THREE.Mesh(this.buf(key, make), this.mat); m.scale.setScalar(16 * k); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; sc.add(m); return m; };
    const lamp = (x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, 0.012), new THREE.MeshBasicMaterial({ color: 0x3a1512 })); m.position.set(x, y, z); sc.add(m); return m; };
    vox('olajradiator', () => { const v = new Vox(34, 34, 12); for (let i = 0; i < 9; i++) v.box(2 + i * 3, 4, 1, 2, 27, 10, W0, 0.02).box(2 + i * 3, 3, 3, 2, 29, 6, W0, 0.02); v.box(2, 6, 4, 26, 2, 4, 0xcfcdc3).box(2, 27, 4, 26, 2, 4, 0xcfcdc3).box(28, 4, 1, 5, 27, 10, 0x3a444b, 0.03).box(29, 23, 11, 3, 3, 1, 0xd7dcde); for (const x of [4, 24]) v.box(x, 2, 0, 3, 2, 12, 0x3a444b).box(x, 0, 0, 3, 2, 2, BLK).box(x, 0, 10, 3, 2, 2, BLK); return v; }, 0.02, -3.04, 0, 0.1);
    const std = new THREE.MeshLambertMaterial({ color: 0xb98a55 }), box = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; sc.add(m); };
    box(0.42, 0.03, 0.34, -2.03, 0.5, 0.22); for (const x of [-2.21, -1.85]) for (const z of [0.08, 0.36]) box(0.035, 0.49, 0.035, x, 0.245, z);
    vox('parasito', () => { const v = new Vox(16, 20, 16); v.cyl('y', 8, 8, 7, 0, 6, W0, 0.02).cyl('y', 8, 8, 6.4, 6, 9, 0x8fc4dc, 0.04).cyl('y', 8, 8, 7, 15, 2, W0, 0.02).cyl('y', 8, 8, 2.4, 17, 3, 0x3a444b); return v; }, 0.0155, -2.154, 0.515, 0.096);
    this.led = { heat: lamp(-2.43, 0.38, 0.342), mist: lamp(-2.03, 0.56, 0.329), vent: lamp(-3.35, 1.8, -0.017) };
    // szellőztető ventilátor a falban: keret sötét nyílással, benne a forgó lapátok
    vox('szellozteto', () => { const v = new Vox(26, 26, 5); v.box(0, 0, 0, 26, 26, 3, W0, 0.02).box(0, 0, 3, 26, 2, 2, W0, 0.02).box(0, 24, 3, 26, 2, 2, W0, 0.02).box(0, 2, 3, 2, 22, 2, W0, 0.02).box(24, 2, 3, 2, 22, 2, W0, 0.02).cyl('z', 13, 13, 10.5, 2, 1, 0x161c20); return v; }, 0.02, -3.81, 1.74, -0.12);
    const fan = new THREE.Mesh(this.buf('lapatok', () => { const v = new Vox(20, 20, 2); for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) { const dx = x - 9.5, dy = y - 9.5, r = Math.hypot(dx, dy), a = (Math.atan2(dy, dx) + r * 0.07 + 7) % (Math.PI / 2); if (r < 9.6 && a < 0.85) v.box(x, y, 0, 1, 1, 1, 0x8fa3ad, 0.03); } return v.cyl('z', 10, 10, 2.6, 0, 2, 0x3a444b); }), this.mat), hub = new THREE.Group(); fan.scale.setScalar(16 * 0.02); fan.position.set(-0.2, -0.2, 0); hub.add(fan); hub.position.set(-3.55, 2, -0.055); sc.add(hub); this.fan = { hub, v: 0 }; this.steam = { x: -2030, y: (0.83 - BASE) * 1000, z: 220 };
    const c = document.createElement('canvas'); c.width = 512; c.height = 320; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const side = new THREE.MeshLambertMaterial({ color: 0x2b343a }), m = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.4, 0.03), [0, 1, 2, 3, 4, 5].map((i) => (i === 4 ? new THREE.MeshBasicMaterial({ map: t }) : side))); m.position.set(-2.42, 1.62, -0.1); sc.add(m); this.dial = { c, t, was: '' };
  }
  showRoom(doc, sim) {
    const R = sim.room, f = (v, d) => v.toLocaleString('hu', { minimumFractionDigits: d, maximumFractionDigits: d }), rows = [[f(R.t, 1) + ' °C', '#ffb35c'], [f(R.rh, 0) + ' %', '#7cc8f0']], oil = 'Radiátor: ' + f(R.oil, 0) + ' °C', key = rows.map((r) => r[0]).join() + oil, D = this.dial;
    this.led.heat.material.color.setHex(sim.heat ? 0xff5a30 : 0x3a1512); this.led.mist.material.color.setHex(sim.mist ? 0x50e070 : 0x12301a); this.led.vent.material.color.setHex(sim.vent ? 0x50e070 : 0x12301a);
    if (key !== D.was) { D.was = key; const g = D.c.getContext('2d'); g.fillStyle = '#12181b'; g.fillRect(0, 0, 512, 320); g.textBaseline = 'middle'; g.font = '600 30px Inter, system-ui, sans-serif'; g.fillStyle = '#9fb0b8'; g.textAlign = 'left'; g.fillText('Szoba', 28, 36); g.font = '500 28px Inter, system-ui, sans-serif'; g.fillText(oil, 28, 288); g.font = '700 92px Inter, system-ui, sans-serif'; rows.forEach(([s, k], i) => { g.fillStyle = k; g.fillText(s, 28, 108 + i * 102); }); D.t.needsUpdate = true; }
    // a készülékek hálózati vezetéke: a konnektortól a fal alján, a munkapad fölött balra, le a készülékig
    for (const [type, end] of [['radiator', [-2460, 40 - BASE * 1000, 120]], ['parasito', [-1930, 540 - BASE * 1000, 110]], ['szellozteto', [-3550, 1150, -90]], ['futesvez', [-2460, 40 - BASE * 1000, 110]], ['paravez', [-1930, 540 - BASE * 1000, 100]], ['szellvez', [-3550, 1150, -90]]]) {
      const it = doc.items.find((i) => i.type === type), k = it ? it.x + '|' + it.y + '|' + it.rot : '', o = (this.cords = this.cords || {})[type] || (this.cords[type] = { k: '', m: null }); if (o.k === k) continue; o.k = k; this.dirty = true;
      if (o.m) { this.root.remove(o.m); o.m.geometry.dispose(); o.m = null; } if (!it) continue;
      const [x, y] = toWall(it, 0, 0), d = { radiator: 0, parasito: 14, szellozteto: 28, futesvez: 42, paravez: 56, szellvez: 70 }[type], low = -75 - d, V3 = (...p) => new THREE.Vector3(...p), pts = [V3(x, y, 20), V3(x, Math.max(low + 60, y - 120), 12), V3(x, low + 40, 14), V3(x - 40, low, 40), V3(-1500, low, 40), V3(-1700, low - 10, 50)];
      if (x < -1450) pts.splice(4, 1); if (end[0] === -2460) pts.push(V3(-1780, -540, 50), V3(-2100, -588, 60), V3(end[0] + 60, -588, 100)); if (end[0] === -3550) pts.push(V3(-1790, -560, 0), V3(-2100, -590, -90), V3(-3440, -590, -108), V3(-3550, -500, -110), V3(-3550, 200, -112)); pts.push(V3(...end));
      o.m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 120, 4, 6), this.cordMat = this.cordMat || new THREE.MeshLambertMaterial({ color: 0xd9d7cd })); o.m.castShadow = true; this.root.add(o.m);
    }
  }
  // ---- elempaletta ----
  palette() {
    const g = this.pal = new THREE.Group(), PW = PAL.w, PH = PAL.h, k = 2.6, c = document.createElement('canvas'), q = c.getContext('2d'); g.position.set(PAL.x0, 0, 0); g.rotation.y = -PAL.a; this.root.add(g); this.tiles = [];
    c.width = PW * k; c.height = PH * k; q.scale(k, k); q.fillStyle = '#2b343a'; q.fillRect(0, 0, PW, PH); q.fillStyle = '#e0ae24'; q.fillRect(0, 0, PW, 8); q.textBaseline = 'middle';
    // csoportonként folyamatosan, egy sorban több kis csoport is elfér
    const byCat = (cat) => Object.keys(PARTS).filter((t) => PARTS[t].cat === cat && !PARTS[t].mester), cw = (PW - 40) / PAL.cols, hh = 34; let col = 0, row = 0;
    // a sormagasság a sorok számához igazodik, így új elemekkel sem lóg le semmi a tábla aljáról
    for (const cat of CATS) { const n = byCat(cat).length; if (col && col + n > PAL.cols) { col = 0; row++; } for (let i = 0; i < n; i++) { if (col >= PAL.cols) { col = 0; row++; } col++; } }
    const ch = Math.min(196, Math.floor((PH - 36) / (row + 1)) - hh), oh = Math.min(88, ch - 90); col = row = 0;
    for (const cat of CATS) {
      const list = byCat(cat); if (col && col + list.length > PAL.cols) { col = 0; row++; }
      list.forEach((t, i) => {
        if (col >= PAL.cols) { col = 0; row++; } const x = 20 + col * cw, y = 24 + row * (ch + hh);
        if (!i || !col) { const n = Math.min(list.length - i, PAL.cols - col); q.fillStyle = '#f0b93a'; q.font = '600 19px Inter, system-ui, sans-serif'; q.textAlign = 'left'; if (!i) q.fillText(cat, x + 6, y + 18, n * cw - 10); q.fillStyle = '#55626a'; q.fillRect(x + 6, y + hh - 3, n * cw - 12, 2); }
        q.fillStyle = '#e4e6e0'; q.fillRect(x + 5, y + hh + 4, cw - 10, ch - 14); q.fillStyle = '#1c2226'; q.textAlign = 'center'; q.font = '600 19px Inter, system-ui, sans-serif';
        const words = PARTS[t].name.split(' '), lines = ['']; for (const w of words) { const l = lines.length - 1, z = (lines[l] + ' ' + w).trim(); if (lines[l] && q.measureText(z).width > cw - 20) lines.push(w); else lines[l] = z; } lines.slice(0, 3).forEach((l, j, a) => q.fillText(l, x + cw / 2, y + hh + ch - 24 - (a.length - 1 - j) * 20, cw - 16));
        this.tiles.push({ type: t, x0: x + 5, x1: x + cw - 5, y1: PH - (y + hh + 4), y0: PH - (y + hh + ch - 10) }); col++;
      });
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
    const side = new THREE.MeshStandardMaterial({ color: 0x3a444b, roughness: 0.6 }), m = new THREE.Mesh(new THREE.BoxGeometry(PW, PH, 30), [0, 1, 2, 3, 4, 5].map((i) => (i === 4 ? new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }) : side))); m.position.set(PW / 2, PH / 2, -15); m.castShadow = m.receiveShadow = true; g.add(m);
    for (const x of [60, PW - 60]) { const l = new THREE.Mesh(new THREE.BoxGeometry(50, BASE * 1000 + 100, 40), side); l.position.set(x, -BASE * 500 + 50, -50); l.castShadow = true; g.add(l); const f = new THREE.Mesh(new THREE.BoxGeometry(60, 40, 420), side); f.position.set(x, -BASE * 1000 + 20, 0); f.castShadow = f.receiveShadow = true; g.add(f); }
    for (const t of this.tiles) {
      const d = PARTS[t.type], o = this.make({ type: t.type, name: d.prefix, p: Object.assign(defaults(t.type), d.cyl ? { stroke: 80 } : {}), rot: 0, x: 0, y: 0, sw: {} }), w = o.s.w + (d.cyl ? 60 : 30), s = Math.min(1, (t.x1 - t.x0 - 16) / w, oh / (o.s.h + 24)); o.g.scale.setScalar(s); o.g.position.set((t.x0 + t.x1) / 2 - (d.cyl ? 24 * s : 0), t.y1 - 8 - oh / 2, 0); g.add(o.g);
    }
    this.fuse(g);
    const hi = this.palHi = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: 0xffb01f })); hi.visible = false; g.add(hi);
  }
  // melyik palettaelemre mutat a sugár (mm, a fal koordinátáiban); null: a sugár elkerüli a palettát
  pickPal(o, d) {
    if (!this.pal) return null;
    const c = Math.cos(PAL.a), s = Math.sin(PAL.a), L = (x, y, z) => [x * c + z * s, y, -x * s + z * c], p = L(o[0] - PAL.x0, o[1], o[2]), q = L(...d); if (q[2] >= -1e-6) return null;
    const t = (12 - p[2]) / q[2], x = p[0] + q[0] * t, y = p[1] + q[1] * t; if (t <= 0 || x < 0 || x > PAL.w || y < 0 || y > PAL.h) return null;
    const e = this.tiles.find((v) => x >= v.x0 && x <= v.x1 && y >= v.y0 && y <= v.y1); return { k: 'paletta', type: e ? e.type : null, t };
  }
  hotPal(type) { if (!this.pal) return; const h = this.palHi, t = type && this.tiles.find((x) => x.type === type); h.visible = !!t; if (t) { h.position.set((t.x0 + t.x1) / 2, (t.y0 + t.y1) / 2, 4); h.scale.set(t.x1 - t.x0 + 4, t.y1 - t.y0 + 4, 8); } }
  // a paletta mintadarabjai nem mozognak: egyetlen hálóba olvadnak, az előlapok külön maradnak (saját képük van)
  fuse(g) {
    const pos = [], nor = [], col = [], ix = [], gone = [], inv = new THREE.Matrix4(), v = new THREE.Vector3(), c = new THREE.Color(); this.scene.updateMatrixWorld(true); inv.copy(g.matrixWorld).invert();
    for (const top of g.children) if (top.isGroup) top.traverse((m) => {
      if (!m.isMesh || m.material.map) return; const A = m.geometry.attributes, mx = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(mx), n0 = pos.length / 3, dim = m.material.emissiveIntensity === 0 ? 0.35 : 1; gone.push(m);
      for (let i = 0; i < A.position.count; i++) { v.fromBufferAttribute(A.position, i).applyMatrix4(mx); pos.push(v.x, v.y, v.z); v.fromBufferAttribute(A.normal, i).applyMatrix3(nm).normalize(); nor.push(v.x, v.y, v.z); if (A.color) c.fromBufferAttribute(A.color, i).multiplyScalar(dim); else c.copy(m.material.color); col.push(c.r, c.g, c.b); }
      for (const i of m.geometry.index.array) ix.push(n0 + i);
    });
    for (const m of gone) m.removeFromParent();
    const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); b.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); b.setIndex(ix); const m = new THREE.Mesh(b, this.mat); m.castShadow = m.receiveShadow = true; g.add(m);
  }
  buf(key, make) {
    let g = this.geo.get(key); if (g) return g;
    const d = meshVox(this.into ? hallLook(make()) : make()); g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'color']) g.setAttribute(k, new THREE.BufferAttribute(d[k], 3)); g.setIndex(new THREE.BufferAttribute(d.index, 1)); g.computeBoundingSphere(); this.geo.set(key, g); return g;
  }
  // előlap: név, rajzjel, csatlakozószámok
  plate(it) {
    const key = it.type + JSON.stringify(it.p) + '|' + it.name + (it.tags ? JSON.stringify(it.tags) : ''); let t = this.plates.get(key); if (t) return t;
    // minden kicsinyítési szintet külön rajzolunk: távolról a vonalak vastagabbak, így a jel nem mosódik el
    const s = sizeOf(it.type, it.p), px = Math.min(PX, 4096 / Math.max(s.w, s.h)), W = Math.round(s.w * px), H0 = Math.round(s.h * px), mips = [];
    for (let l = 0, n = Math.floor(Math.log2(Math.max(W, H0))); l <= n; l++) mips.push(this.face(it, s, Math.max(1, W >> l), Math.max(1, H0 >> l), px / 2 ** l));
    t = new THREE.CanvasTexture(mips[0]); t.mipmaps = mips; t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 16; this.plates.set(key, t); return t;
  }
  // px: képpont milliméterenként
  face(it, s, cw, ch, px) {
    const d = PARTS[it.type], c = document.createElement('canvas'), L = d.look; c.width = cw; c.height = ch;
    const g = c.getContext('2d'); g.translate(cw / 2, ch / 2); g.scale(cw / s.w, -ch / s.h); const ink = L.dark ? PAPER : INK, bold = Math.min(1.1, Math.max(0, 1.7 / px - 0.45)); g.fillStyle = g.strokeStyle = ink; g.lineWidth = Math.min(2.4, Math.max(1.3, 3.3 / px)); g.lineCap = g.lineJoin = 'round';
    if (bold) { const fill = g.fillText.bind(g); g.fillText = (q, x, y) => { fill(q, x, y); g.save(); g.lineWidth = bold; g.strokeStyle = g.fillStyle; g.strokeText(q, x, y); g.restore(); }; }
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
    return c;
  }
  make(it, ghost) {
    // nagyobb kivitel (Mester mód): ugyanaz a modell nagyítva
    const k = scaleOf(it.p); if (k !== 1) { const o = this.make(Object.assign({}, it, { p: Object.assign({}, it.p, { nagy: undefined }) }), ghost), g = new THREE.Group(); o.g.scale.setScalar(k); g.add(o.g); return Object.assign(o, { key: keyOf(it), g, s: sizeOf(it.type, it.p) }); }
    const d = PARTS[it.type], s = sizeOf(it.type, it.p), o = { key: keyOf(it), g: new THREE.Group(), own: [], parts: [], s }, vm = ghost ? this.ghostMat : this.mat;
    const m = new THREE.Mesh(this.buf(it.type + JSON.stringify(it.p), () => modelOf(it.type, it.p)), vm); m.scale.setScalar(S); m.position.set(-s.w / 2 - M * VX, -s.h / 2 - M * VX, 0); m.castShadow = m.receiveShadow = !ghost; o.g.add(m);
    const pm = plateMat(this.plate(it)), pg = new THREE.PlaneGeometry(s.w, s.h), pl = new THREE.Mesh(pg, pm); pl.position.z = s.d + 0.4; if (ghost) pm.opacity = 0.7; o.own.push(pm, pg); o.g.add(pl);
    if (this.into) { pm.color.setHex(0xe2dccd); if (!ghost) { this.shade = this.shade || new THREE.MeshBasicMaterial({ map: shade(), transparent: true, depthWrite: false }); const q = new THREE.PlaneGeometry(s.w + 26, s.h + 26), w = new THREE.Mesh(q, this.shade); w.position.set(3, -4, 0.8); w.renderOrder = -1; w.raycast = () => {}; o.own.push(q); o.g.add(w); } }      // árnyék a szerelőlapon pl.renderOrder = 1;
    if (d.screen) {      // HMI-panel kijelzője: élőben a panel vászna (update), a palettán és a kézben minta
      const q = d.screen(it.p), t = this.screenTex(demoCanvas()), mt = new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), geo = new THREE.PlaneGeometry(q.w, q.h), n = new THREE.Mesh(geo, mt); if (ghost) { mt.transparent = true; mt.opacity = 0.7; } n.position.set(q.x, q.y, s.d + 1); n.renderOrder = 2; o.screen = { mt, src: null, ver: -1 }; o.own.push(mt, geo, { dispose: () => mt.map.dispose() }); o.g.add(n);
    }
    for (const p of d.parts(it.p)) {
      let geo, mat = vm; const z = p.z === undefined ? s.d : p.z;
      if (p.needle) { geo = new THREE.BoxGeometry(2, p.needle, 1.5); geo.translate(0, p.needle / 2 - 3, 0); mat = new THREE.MeshStandardMaterial({ color: p.color }); o.own.push(geo, mat); } else {
        const R = Math.ceil((p.r || 0) / VX), up = p.shape === 'torony', n = p.shape === 'cyl' ? [2 * R, 2 * R] : [up ? 2 * R : Math.round(p.w / VX), Math.round(p.h / VX)], l = up ? 2 * R : Math.round(p.len / VX), col = p.color;      // torony: álló henger (jelzőoszlop)
        geo = this.buf(['resz', p.shape, p.r, ...n, l, col].join('|'), () => { const v = new Vox(n[0], n[1], l); if (p.shape === 'cyl') v.cyl('z', R, R, p.r / VX, 0, l, col, 0.03); else if (up) v.cyl('y', R, R, p.r / VX, 0, n[1], col, 0.03); else v.box(0, 0, 0, n[0], n[1], l, col, 0.03); return v; });
        if (!geo.userData.c) { geo.translate(-n[0] / 32, -n[1] / 32, 0); geo.computeBoundingSphere(); geo.userData.c = 1; }
        if (p.glow && !ghost) { mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: p.color, emissiveIntensity: 0 }); o.own.push(mat); }
      }
      const q = new THREE.Mesh(geo, mat); if (!p.needle) q.scale.setScalar(S); q.position.set(p.x, p.y, z); q.castShadow = !ghost && !p.glow; q.receiveShadow = !ghost; o.parts.push([p, q, p.x, p.y, z]); if (p.show) q.visible = this.sample === true; o.g.add(q);
    }
    if (it.note) { const m = this.strip(it.note, 16); m.position.set(0, (it.rot & 1 ? s.w : s.h) / 2 + 10, 1.5); if (it.rot) { const q = new THREE.Group(); q.rotation.z = -it.rot * Math.PI / 2; q.add(m); o.g.add(q); } else o.g.add(m); o.own.push(m.geometry, m.material.map, m.material); }
    if (this.into) o.g.traverse((x) => { x.castShadow = false; });      // a csarnok árnyéktérképén ekkora elem már nem látszana
    return o;
  }
  screenTex(c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
  // szerelőlapok (Mester mód): laponként egy csoport a szekrény helyén; a benne lévő elemek a közös számegyenes koordinátáit kapják
  boards(doc) {
    this.bd = doc.boards ? doc : null; const seen = new Set(); this.grp = this.grp || new Map();
    for (const b of doc.boards || []) { if (!b.out) continue; seen.add(b.k); let q = this.grp.get(b.k); if (!q) { q = { g: new THREE.Group(), m: new THREE.Matrix4() }; q.g.matrixAutoUpdate = false; this.root.add(q.g); this.grp.set(b.k, q); } const v = (a) => new THREE.Vector3(...b.dir(a)); q.m.makeBasis(v([1, 0, 0]), v([0, 1, 0]), v([0, 0, 1])).setPosition(...b.out([b.x0, 0, 0])).multiply(new THREE.Matrix4().makeTranslation(-b.x0, 0, 0)); if (!q.g.matrix.equals(q.m)) { q.g.matrix.copy(q.m); q.g.matrixWorldNeedsUpdate = true; this.dirty = true; } }
    for (const [k, q] of this.grp) if (!seen.has(k)) { this.root.remove(q.g); this.grp.delete(k); }
    // névtábla a kis szekrények tetején
    const names = this.names = this.names || new Map(), on = new Set(); for (const b of doc.boards || []) if (b.out) { const key = b.k + '|' + b.name; on.add(key); let m = names.get(key); if (!m) names.set(key, m = this.strip(b.name, 70)); this.into2(m, b.x0); if (b.open) m.position.set(b.x0, b.h + 30, 14); else m.position.set(b.x0, b.h + 62, 382); }
    for (const [k, m] of names) if (!on.has(k)) { m.removeFromParent(); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); names.delete(k); }
  }
  group(x) { const b = this.bd && boardOf(this.bd, x), q = b && this.grp.get(b.k); return q ? q.g : this.root; }
  into2(o, x) { const g = this.group(x); if (o.parent !== g) g.add(o); }
  mat4(x) { const b = this.bd && boardOf(this.bd, x), q = b && this.grp.get(b.k); return q ? q.m : null; }
  // feliratcsík: fehér lapka, h mm magas
  strip(text, h) {
    const px = 64, c = document.createElement('canvas'), f = `600 ${px * 0.66}px Bahnschrift, "Segoe UI", Roboto, sans-serif`; let g = c.getContext('2d'); g.font = f; const w = Math.ceil(g.measureText(text).width + px * 0.6); c.width = w; c.height = px; g = c.getContext('2d'); g.fillStyle = '#f6f4ea'; g.fillRect(0, 0, w, px); g.fillStyle = '#14181a'; g.font = f; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, px * 0.53);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return new THREE.Mesh(new THREE.PlaneGeometry(w * h / px, h), new THREE.MeshLambertMaterial({ map: t }));
  }
  drop(o) { this.dirty = true; o.g.removeFromParent(); o.own.forEach((x) => x.dispose()); }
  place(o, it) { this.into2(o.g, it.x); if (o !== this.ghost && (o.g.position.x !== it.x || o.g.position.y !== it.y || o.g.rotation.z !== it.rot * Math.PI / 2)) this.dirty = true; o.g.position.set(it.x, it.y, 0); o.g.rotation.z = it.rot * Math.PI / 2; }
  sync(doc) {
    this.boards(doc);
    const seen = new Set();
    for (const it of doc.items) { seen.add(it.id); let o = this.items.get(it.id); if (o && o.key !== keyOf(it)) { this.drop(o); o = null; } if (!o) { o = this.make(it); this.items.set(it.id, o); this.dirty = true; } this.place(o, it); }
    for (const [id, o] of this.items) if (!seen.has(id)) { this.drop(o); this.items.delete(id); }
    if (this.plates.size > 160) { const used = new Set(); this.root.traverse((x) => { if (x.material && x.material.map) used.add(x.material.map); }); for (const [k, t] of this.plates) if (!used.has(t)) { t.dispose(); this.plates.delete(k); } }
  }
  setGhost(it, bad) {
    const key = it && keyOf(it);
    if (this.ghost && (!it || this.ghost.key !== key)) { this.drop(this.ghost); this.ghost = null; }
    if (!it) return; if (!this.ghost) { this.ghost = this.make(it, true); }
    this.place(this.ghost, it); this.ghostMat.emissive.setHex(bad ? 0xff2a1a : 0xf0a30a); this.ghostMat.emissiveIntensity = bad ? 0.8 : 0.18;
  }
  // élő állapotok: gombok, lámpák, mutatók, rudak; off: a gép áll, semmi nem világít, a nyomásmérők nullán
  update(sim, off) {
    for (const [id, o] of this.items) {
      const st = sim.st.get(id); if (!st) continue; const c = o.screen && this.hmi && this.hmi.get(id), q = o.screen; if (c && q.src !== c) { q.mt.map.dispose(); q.mt.map = this.screenTex(c.canvas); q.src = c; q.ver = c.ver; } if (c && q.ver !== c.ver) { q.ver = c.ver; q.mt.map.needsUpdate = true; }
      if (st.burnt || o.soot) this.soot(o, !!st.burnt);
      for (const [p, m, x, y, z] of o.parts) {
        const a = m.position.x, b = m.position.y, c = m.position.z, r = m.rotation.z;
        if (p.glow) { const on = !off && !!p.on(st); m.material.emissiveIntensity = on ? 1.4 : p.dim || 0; m.material.color.setScalar(on ? 1 : p.dim ? 0.45 : 0.3); }
        if (p.show) m.visible = !!p.show(st); if (p.push) m.position.z = z - (p.push(st) ? Math.min(8, p.len * 0.5) : 0); if (p.turn) m.rotation.z = p.turn(st, off && p.needle ? NOAIR : st.io); if (p.slide) m.position.x = x + st.x; if (p.slideY) m.position.y = y + p.slideY(st); if (p.down) m.position.y = y - (p.down(st) ? 5 : 0); if (p.slotTurn !== undefined) m.rotation.z = p.slotTurn / 100 * 3;
        if (m.castShadow && (a !== m.position.x || b !== m.position.y || c !== m.position.z || r !== m.rotation.z)) this.dirty = true;
      }
    }
  }
  // kiégett tápegység: kormos, megolvadt előlap és piros KIÉGETT cédula, amíg ki nem cserélik
  soot(o, on) {
    if (!o.soot) {
      const W = o.s.w + 60, H0 = o.s.h + 60, k = 4, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W * k; c.height = H0 * k; g.scale(k, k); g.translate(W / 2, H0 / 2); let n = 7; const r = () => (n = n * 16807 % 2147483647) / 2147483647;
      for (let i = 0; i < 46; i++) { const f = i / 46, x = (r() - 0.5) * o.s.w * (0.35 + 0.5 * f), y = 14 - f * (o.s.h * 0.5 + 24) + (r() - 0.5) * 24, R = 12 + r() * 22, q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, `rgba(12,9,7,${0.5 - 0.25 * f})`); q.addColorStop(1, 'rgba(12,9,7,0)'); g.fillStyle = q; g.fillRect(x - R, y - R, 2 * R, 2 * R); }
      g.save(); g.translate(-6, 26); g.rotate(-0.09); g.fillStyle = '#c4231a'; g.fillRect(-52, -14, 104, 28); g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.strokeRect(-49.5, -11.5, 99, 23); g.fillStyle = '#fff'; g.font = '700 17px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KIÉGETT', 0, 1); g.restore();
      const t = this.screenTex(c), mt = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }), geo = new THREE.PlaneGeometry(W, H0); o.soot = new THREE.Mesh(geo, mt); o.soot.position.z = o.s.d + 1.5; o.soot.renderOrder = 3; o.own.push(t, mt, geo); o.g.add(o.soot);
    }
    o.soot.visible = on;
  }
  // ---- csövek, vezetékek ----
  tube(o, rope) { const C = this.curve(rope), rows = rope.n * 2 - 1; if (!o.cores) { this.skin(o, C, thin(C, rows), rope.r); return; } this.skin(o, C, rows, rope.r); this.pair(o, rope, C, rows); }
  curve(rope) {
    const n = rope.n, sub = 2, rows = (n - 1) * sub + 1, p = rope.pos, C = this.path && this.path.length >= rows * 3 ? this.path : (this.path = new Float64Array(rows * 3 + 300));
    // középvonal: simított görbe a pontokon át
    for (let r = 0; r < rows; r++) {
      const i = Math.min(n - 2, (r / sub) | 0), t = r / sub - i, i0 = Math.max(0, i - 1) * 3, i1 = i * 3, i2 = i1 + 3, i3 = Math.min(n - 1, i + 2) * 3;
      for (let k = 0; k < 3; k++) { const a = p[i0 + k], b = p[i1 + k], d = p[i2 + k], e = p[i3 + k]; C[r * 3 + k] = 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t); }
    }
    return C;
  }
  // RS485: a két végén a lila köpenyből kibújik a csavart érpár, az A (zöld) és a B (piros) ér a saját aljzatába fut
  pair(o, rope, C, rows) {
    const at = new Float64Array(rows); for (let r = 1; r < rows; r++) at[r] = at[r - 1] + Math.hypot(C[r * 3] - C[r * 3 - 3], C[r * 3 + 1] - C[r * 3 - 2], C[r * 3 + 2] - C[r * 3 - 1]);
    const L = at[rows - 1], bare = Math.min(BARE, L * 0.35), N = 40, pts = this.core || (this.core = new Float64Array((N + 1) * 3)); let r0 = 0, r1 = rows - 1; while (r0 < rows - 2 && at[r0 + 1] < bare) r0++; while (r1 > r0 + 1 && L - at[r1 - 1] < bare) r1--;
    if (cut(rope.gland, 0)) r0 = 0; if (cut(rope.gland, 1)) r1 = rows - 1; o.mesh.geometry.setDrawRange(r0 * o.R * 6, (r1 - r0) * o.R * 6);
    o.cores.forEach((q, i) => {
      const end = i >> 1; if (cut(rope.gland, end)) { if (q.mesh) q.mesh.visible = false; return; }
      const w = i & 1 ? 1 : -1, side = rope.sides[end], s = end && o.swap ? -w : w; let r = 0;
      for (let k = 0; k <= N; k++) {
        const d = k / N * (bare + 8), x = end ? L - d : d; while (r < rows - 2 && at[r + 1] < x) r++; while (r > 0 && at[r] > x) r--; const f = Math.min(1, Math.max(0, (x - at[r]) / (at[r + 1] - at[r] || 1))), g = r * 3, c = [0, 1, 2].map((j) => C[g + j] * (1 - f) + C[g + 3 + j] * f);
        const t = [0, 1, 2].map((j) => C[g + 3 + j] - C[g + j]), tl = Math.hypot(...t) || 1; t.forEach((v, j) => { t[j] = v / tl; });
        // u, v: a kábelre merőleges irányok; a csatlakozónál u az aljzatok felé mutat
        const h = side || [1, 0], e = h[0] * t[0] + h[1] * t[1]; let u = [h[0] - t[0] * e, h[1] - t[1] * e, -t[2] * e]; let ul = Math.hypot(...u); if (ul < 0.05) { u = [-t[1] * t[2], 0, t[0] * t[1]]; u[2] += 0.1; ul = Math.hypot(...u); } u = u.map((v) => v / ul); const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
        const open = side ? Math.max(0, 1 - d / FAN) : 0, a = Math.max(0, d - (side ? FAN * 0.6 : 0)) / TWIST * Math.PI * 2, rad = 1.9 * (1 - open), m = open * open * (3 - 2 * open) * BUS_AB * s;
        for (let j = 0; j < 3; j++) pts[k * 3 + j] = c[j] + w * rad * (u[j] * Math.cos(a) + v[j] * Math.sin(a)) + (j < 2 ? h[j] * m : 0);
      }
      this.skin(q, pts, N + 1, 1.8);
    });
  }
  skin(o, C, rows, rad) {
    const R = o.R || (o.R = o.air ? 8 : 6);
    if (!o.cap || o.cap < rows) {
      if (o.mesh) { o.g.remove(o.mesh); o.mesh.geometry.dispose(); } o.cap = Math.ceil(rows * 1.25) + 12; const g = new THREE.BufferGeometry(), ix = [];
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(o.cap * R * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(o.cap * R * 3), 3).setUsage(THREE.DynamicDrawUsage)); if (!o.air) g.setAttribute('along', new THREE.BufferAttribute(new Float32Array(o.cap * R), 1).setUsage(THREE.DynamicDrawUsage));
      for (let i = 0; i + 1 < o.cap; i++) for (let j = 0; j < R; j++) { const a = i * R + j, b = i * R + (j + 1) % R; ix.push(a, b, a + R, b, b + R, a + R); } g.setIndex(ix); o.mesh = new THREE.Mesh(g, o.mat); o.mesh.castShadow = !this.into; o.mesh.receiveShadow = true; g.boundingSphere = new THREE.Sphere(); o.g.add(o.mesh);
    }
    const g = o.mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array; g.setDrawRange(0, (rows - 1) * R * 6);
    // a gyűrűk iránya pontról pontra fordul tovább, így a cső nem csavarodik
    let tx = 0, ty = 0, tz = 0, ux = 0, uy = 0, uz = 0, len = 0; const A = o.air ? null : g.attributes.along.array;
    for (let r = 0, k = 0; r < rows; r++) {
      const q = r * 3, x = C[q], y = C[q + 1], z = C[q + 2]; if (r + 1 < rows) { tx = C[q + 3] - x; ty = C[q + 4] - y; tz = C[q + 5] - z; const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= l; ty /= l; tz /= l; if (A) { A.fill(len, r * R, r * R + R); len += l; } } else if (A) A.fill(len, r * R, r * R + R);
      if (!r) { ux = Math.abs(tx) < 0.8 ? 1 : 0; uy = 0; uz = 1 - ux; } const h = ux * tx + uy * ty + uz * tz; ux -= tx * h; uy -= ty * h; uz -= tz * h; const l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= l; uy /= l; uz /= l;
      const bx = ty * uz - tz * uy, by = tz * ux - tx * uz, bz = tx * uy - ty * ux, ring = RING[R];
      for (let j = 0; j < R; j++, k += 3) { const c = ring[j * 2], s = ring[j * 2 + 1], nx = ux * c + bx * s, ny = uy * c + by * s, nz = uz * c + bz * s; N[k] = nx; N[k + 1] = ny; N[k + 2] = nz; P[k] = x + nx * rad; P[k + 1] = y + ny * rad; P[k + 2] = z + nz * rad; }
    }
    for (const [n, k] of [['position', 3], ['normal', 3], ['along', 1]]) { const a = g.attributes[n]; if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, rows * R * k); a.needsUpdate = true; } }
    // ami a képen kívül van, azt nem kell kirajzolni
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < rows * 3; i++) { const v = C[i], c = i % 3; if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } g.boundingSphere.center.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2); g.boundingSphere.radius = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + rad + 1;
  }
  // a kijelölt kábel körül világoszöld, kifelé halványuló fény: a kábel eredeti színe alatta látszik
  halo(part, rope, on, bx) {
    const H = this.halos || (this.halos = new Map()); let h = H.get(part); if (!on) { if (h) h.g.visible = false; return; }
    if (!h) { h = { g: new THREE.Group(), ver: -1, rings: HALOS.map(([k, op]) => ({ k, air: true, mat: new THREE.MeshBasicMaterial({ color: HALO, transparent: true, opacity: op, depthWrite: false, toneMapped: false }) })) }; for (const q of h.rings) q.g = h.g; H.set(part, h); } this.into2(h.g, bx);
    h.g.visible = true; if (h.ver === rope.ver) return; h.ver = rope.ver; const C = this.curve(rope), rows = thin(C, rope.n * 2 - 1); for (const q of h.rings) { this.skin(q, C, rows, rope.r + q.k); q.mesh.castShadow = q.mesh.receiveShadow = false; q.mesh.renderOrder = 6; }
  }
  // a kábel színe a két csatlakozójától függ: ezt elég ritkábban megnézni
  colorOf(o, doc, c) { if (!o.col || o.own !== c.color || o.ends !== c.a || (o.age = (o.age || 0) + 1) > 10) { o.col = cableColor(doc, c); o.own = c.color; o.ends = c.a; o.age = Math.random() * 5 | 0; } return o.col; }
  syncCables(doc, ropes, sim, o2) {
    const until = performance.now() + 2, seen = new Set(), list = doc.cables.slice(), C = new THREE.Color(), P = new THREE.Color(0xdfe6e8), M4 = new THREE.Matrix4(), flow = sim.flow(); let np = 0, nc = 0, W = 0; if (ropes.map.has('*') && o2.drag) list.push({ id: '*', clips: [], drag: o2.drag });
    // a gépekhez menő kábel padlón futó szakasza (Mester mód) ugyanannak a kábelnek a színét és jelzéseit kapja
    if (doc.field) for (const c of doc.cables) for (const [k, road] of [['~', true], ['^', false]]) if (ropes.map.has(c.id + k)) list.push(Object.assign(Object.create(c), { key: c.id + k, road }));
    for (const c of list) {
      const part = c.key || c.id, rope = ropes.map.get(part); if (!rope) continue; seen.add(part); let o = this.cables.get(part); const air = rope.air, gland = rope.gland || 0;
      if (!o) { o = { g: new THREE.Group(), air, ver: -1, mat: air ? new THREE.MeshStandardMaterial({ roughness: 0.35 }) : wireMat() }; if (c.drag ? c.drag.kind === 'bus' : isBus(doc, c)) o.cores = [0, 1, 2, 3].map((i) => ({ g: o.g, air: true, mat: this.busMat[i & 1] })); this.cables.set(part, o); } const bx = c.drag || c.road ? 0 : rope.pos[0], bm = this.mat4(bx); this.into2(o.g, bx);
      const swap = !!(c.drag ? c.drag.o && c.drag.o.swap : c.swap); if ((o.ver !== rope.ver || o.swap !== swap) && (c.drag || o.ver < 0 || o2.sel === c.id || performance.now() < until || o.late > 3 || !(o.late = (o.late || 0) + 1))) { o.late = 0; o.ver = rope.ver; o.swap = swap; this.tube(o, rope); this.dirty = true; }
      C.set(c.drag ? c.drag.color || (air ? '#3f86d8' : c.drag.kind === 'net' ? NET_COLOR : c.drag.kind === 'bus' ? BUS_COLOR : '#22272b') : this.colorOf(o, doc, c)); let glow = 0; const ref = c.drag ? c.drag.ref : c.a, key = ref.join('.');
      if (air) { if (o2.show) C.lerp(P, 0.72 * (1 - Math.min(1, Math.max(0, sim.press(key)) / 4))); } else { const dir = o2.amps && flow.get(c.id) || 0, v = dir ? 1 : o2.amps && sim.volt(key) === 1 ? 0.6 : 0; o.mat.userData.live.value.set(v, dir * sim.ms * 0.07 % DASH); if (v) glow = 0.18; }   // áram: vándorló csíkok; csak feszültség: halványabb, álló csíkok
      if (o2.hot === c.id || o2.sel === c.id) glow += 0.3;
      o.mat.color.copy(C); o.mat.emissive.copy(o2.sel === c.id ? C.set(HALO) : C); o.mat.emissiveIntensity = o2.sel === c.id ? 0.38 : glow; this.halo(part, rope, o2.sel === c.id, bx);
      const p = rope.pos;
      if (o.cores) { for (const [e, k] of [[0, 0], [1, (rope.n - 1) * 3]]) if (!cut(gland, e)) for (const w of [-1, 1]) { const d = rope.sides[e] || [0.35, 0], a = w * (e && o.swap ? -1 : 1), M = this.busMat[w < 0 ? 0 : 1]; if (np < 1024) { this.plugs.setMatrixAt(np, M4.identity().setPosition(p[k] + d[0] * BUS_AB * a, p[k + 1] + d[1] * BUS_AB * a, p[k + 2] - 9).premultiply(bm || ONE)); this.plugs.setColorAt(np++, M.color); } } } else if (!air) { const col = o.mat.emissive.clone().multiplyScalar(glow * 0.6).add(o.mat.color); for (const e of c.road ? [] : [0, 1]) if (!cut(gland, e) && np < 1024) { const k = e ? (rope.n - 1) * 3 : 0, d = rope.dirs && rope.dirs[e] || UPZ; this.plugs.setMatrixAt(np, (W = rope.pw && rope.pw[e] || (rope.r > 3 ? 14.4 : 9), M4.makeScale(W / 9, W / 9, W > 9 ? 1.2 : 1)).setPosition(p[k] - d[0] * 9, p[k + 1] - d[1] * 9, p[k + 2] - d[2] * 9).premultiply(bm || ONE)); this.plugs.setColorAt(np++, col); } }
      // a gép felőli vég: a dugó a csatlakozó irányában áll
      if (c.road && !o.cores) for (const e of [0, 1]) if (!cut(gland, e) && np < 1024) { const k = e ? (rope.n - 1) * 3 : 0, d = this.tmpV.fromArray(rope.dirs[e]), z = (rope.pw && rope.pw[e] || 15) / 9; M4.makeRotationFromQuaternion(this.tmpQ.setFromUnitVectors(NZ, d)).scale(new THREE.Vector3(z, z, 1.3)).setPosition(p[k] - d.x * 9, p[k + 1] - d.y * 9, p[k + 2] - d.z * 9); this.plugs.setMatrixAt(np, M4); this.plugs.setColorAt(np++, air ? C.set(0x20262b) : o.mat.color); }
      if (c.road && rope.own) for (const [j, i] of rope.at.entries()) { if (rope.tray && rope.tray[j] && o2.sel !== c.id) continue; const k = i * 3, nor = rope.nor && rope.nor[j]; if (nor && nc < 2048 && i > 0 && i < rope.n - 1) { const Z = this.tmpV.fromArray(nor).clone(), Y = new THREE.Vector3(p[k - 3] - p[k + 3], p[k - 2] - p[k + 4], p[k - 1] - p[k + 5]); Y.addScaledVector(Z, -Y.dot(Z)); if (Y.lengthSq() < 1) Y.set(0, 1, 0); Y.normalize(); this.clips.setMatrixAt(nc++, M4.makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z).scale(new THREE.Vector3(1.5, 1.5, 1.5)).setPosition(p[k] - Z.x * (rope.r - 2), p[k + 1], p[k + 2] - Z.z * (rope.r - 2))); continue; } if (nc < 2048 && i > 0 && i < rope.n - 1) this.clips.setMatrixAt(nc++, M4.makeRotationFromEuler(new THREE.Euler(-Math.PI / 2, 0, -Math.atan2(p[k + 5] - p[k - 1], p[k + 3] - p[k - 3]) + Math.PI / 2)).scale(new THREE.Vector3(1.5, 1.5, 1.5)).setPosition(p[k], p[k + 1] - rope.r + 2, p[k + 2])); }
      if (!c.road && rope.marks) for (const [i, m] of rope.marks) if (m >= 0 && nc < 2048) { const k = i * 3, w = air ? 1 : 0.8; this.clips.setMatrixAt(nc++, M4.makeRotationZ(Math.atan2(p[k + 4] - p[k - 2], p[k + 3] - p[k - 3]) + Math.PI / 2).scale(new THREE.Vector3(w, w, w)).setPosition(p[k], p[k + 1], p[k + 2] - rope.r + 1).premultiply(bm || ONE)); }
    }
    // tömszelencék a szekrények furataiban
    if (doc.boards) { let n = 0; if (!this.holes) { const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10); this.holes = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), 400); this.holes.frustumCulled = false; this.root.add(this.holes); }
      for (const r of ropes.map.values()) if (r.gl && r.board && n < 400) { const G = r.gl, b = r.board, bottom = G.wall === 'alul', deep = b.inner - b.under, w = G.w, k = G.wall === 'bal' ? -1 : 1; if (bottom) M4.makeScale(w, deep + 44, w).setPosition(G.x, (b.inner + b.under) / 2, G.z); else M4.makeRotationZ(Math.PI / 2).scale(new THREE.Vector3(w, 194, w)).setPosition(b.x0 + k * (b.w / 2 + 75), G.y, G.z); const m = this.mat4(G.x); if (m) M4.premultiply(m); this.holes.setMatrixAt(n, M4); this.holes.setColorAt(n++, C.set(o2.sel === r.of || o2.hot === r.of ? HALO : BLK)); }
      this.holes.count = n; this.holes.instanceMatrix.needsUpdate = true; if (this.holes.instanceColor) this.holes.instanceColor.needsUpdate = true; } else if (this.holes) this.holes.count = 0;
    this.plugs.count = np; this.clips.count = nc; this.plugs.instanceMatrix.needsUpdate = this.clips.instanceMatrix.needsUpdate = true; if (this.plugs.instanceColor) this.plugs.instanceColor.needsUpdate = true;
    for (const [id, o] of this.cables) if (!seen.has(id)) { this.dirty = true; o.g.removeFromParent(); for (const q of [o, ...(o.cores || [])]) if (q.mesh) q.mesh.geometry.dispose(); o.mat.dispose(); this.cables.delete(id); const h = this.halos && this.halos.get(id); if (h) { h.g.removeFromParent(); for (const q of h.rings) { if (q.mesh) q.mesh.geometry.dispose(); q.mat.dispose(); } this.halos.delete(id); } }
  }
  puffs() { const m = this.puff = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false }), 320); m.count = 0; m.frustumCulled = false; this.root.add(m); this.cloud = []; }
  // kiáramló levegő: apró kockák a nyitott csatlakozónál
  blow(doc, sim, dt, ropes) {
    if (this.fan) { const f = this.fan; f.v += ((sim.vent ? 4 + sim.vent / 50 : 0) - f.v) * Math.min(1, dt * 1.6); if (f.v > 0.02) f.hub.rotation.z -= f.v * dt; }
    if (this.steam && sim.mist && Math.random() < dt * 22 * (0.4 + Math.min(2, sim.mist / 700))) { const r = () => Math.random() - 0.5, s = this.steam; this.cloud.push({ x: s.x + r() * 20, y: s.y, z: s.z + r() * 20, vx: 18 + r() * 40, vy: 190 + r() * 60, vz: r() * 40, t: 0, s: 14, life: 1.7, k: 0.9, grow: 42 }); }
    // lefüstölt tápegység: néhány másodpercig füstöl
    for (const id of sim.burnt) { const st = sim.st.get(id); if (!st) continue; st.smoke = (st.smoke === undefined ? 7 : st.smoke) - dt; if (!st.burnt) { st.smoke = undefined; continue; } if (Math.random() > dt * (st.smoke < 0 ? 1.6 : 26)) continue; const P = new THREE.Vector3(st.it.x, st.it.y + 40, 60), m = this.mat4(st.it.x), r = () => Math.random() - 0.5; if (m) P.applyMatrix4(m); this.cloud.push({ x: P.x + r() * 70, y: P.y, z: P.z + r() * 20, vx: r() * 60, vy: 170 + r() * 80, vz: 30 + r() * 50, t: 0, s: 12, life: 1.9, k: 0.8, grow: 48 }); }
    const tip = ropes && ropes.map.get('*');
    for (const l of sim.leaks) if (l.loose) this.jet(l, tip, dt); else if (this.cloud.length < 150 && Math.random() < Math.min(1, l.q * 0.5) * dt * 60) { const it = doc.items.find((i) => i.id === l.id); if (!it) continue; const [x, y] = toWall(it, l.port.x + l.port.dir[0] * 14, l.port.y + l.port.dir[1] * 14), [dx, dy] = turn(it.rot, l.port.dir[0], l.port.dir[1]), r = () => Math.random() - 0.5; const m = this.mat4(it.x), P = new THREE.Vector3(x, y, l.port.z), U = new THREE.Vector3(dx * 420 + r() * 160, dy * 420 + r() * 160, 60 + r() * 120); if (m) { P.applyMatrix4(m); U.transformDirection(m).multiplyScalar(430); } this.cloud.push({ x: P.x, y: P.y, z: P.z, vx: U.x, vy: U.y, vz: U.z, t: 0 }); }
    const M4 = new THREE.Matrix4(); this.cloud = this.cloud.filter((c) => (c.t += dt) < (c.life || 0.45)); this.cloud.forEach((c, i) => { const k = Math.exp(-(c.k || 4) * c.t), s = c.grow ? (c.s + c.t * c.grow) * Math.min(1, (c.life - c.t) * 2) : (c.s || 4) + c.t * 26; c.x += c.vx * k * dt; c.y += c.vy * k * dt; c.z += c.vz * k * dt; M4.makeScale(s, s, s).setPosition(c.x, c.y, c.z); this.puff.setMatrixAt(i, M4); }); this.puff.count = this.cloud.length; this.puff.instanceMatrix.needsUpdate = true;
  }
  // a kézben lévő cső szabad végéből kiáramló levegő, a cső pillanatnyi irányában
  jet(l, rope, dt) {
    if (!rope || rope.n < 4) return; const p = rope.pos, k = (rope.n - 1) * 3, d = [0, 1, 2].map((c) => p[k + c] - p[k - 6 + c]), L = Math.hypot(...d) || 1, f = Math.min(1, l.q), r = () => Math.random() - 0.5, v = 350 + 450 * f;
    for (let n = (0.4 + 2.6 * f) * dt * 60; n > 0 && this.cloud.length < 300; n--) if (Math.random() < n) this.cloud.push({ x: p[k], y: p[k + 1], z: p[k + 2], vx: d[0] / L * v + r() * 190, vy: d[1] / L * v + r() * 190, vz: d[2] / L * v + r() * 190, t: Math.random() * 0.05, s: 3 });
  }
  // a henger lökete a kézben lévő végálláskapcsolóhoz: { c, x0, x1, hh, on: [a, b] } a henger saját koordinátáiban
  stroke(h) {
    let o = this.strk; if (!h) { if (o) o.g.visible = false; return; }
    if (!o) {
      const g = new THREE.Group(), flat = (op) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x35d873, transparent: true, opacity: op, depthWrite: false, toneMapped: false })); m.renderOrder = 4; g.add(m); return m; };
      o = this.strk = { g, area: flat(0.38), on: flat(0.6), edge: new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)), new THREE.LineBasicMaterial({ color: 0x1fae55 })) }; o.edge.renderOrder = 5; g.add(o.edge); this.root.add(g);
    }
    this.into2(o.g, h.c.x); o.g.visible = true; o.g.position.set(h.c.x, h.c.y, 48); o.g.rotation.z = h.c.rot * Math.PI / 2; const put = (m, a, b, z) => { m.position.set((a + b) / 2, 0, z); m.scale.set(Math.max(1, b - a), 2 * h.hh, 1); };
    put(o.area, h.x0, h.x1, 0); put(o.edge, h.x0, h.x1, 0.3); o.on.visible = !!h.on; if (h.on) put(o.on, h.on[0], h.on[1], 0.2);
  }
  // kijelölés, célzott csatlakozó, szabad csatlakozók kábelhúzáskor
  marks(it, port, free, bad) {
    const b = this.selBox; b.visible = !!it; if (it) { this.into2(b, it.x); const s = sizeOf(it.type, it.p); b.position.set(it.x, it.y, s.d / 2 + 2); b.rotation.z = it.rot * Math.PI / 2; b.scale.set(s.w + 12, s.h + 12, s.d + 8); b.material.color.setHex(bad ? 0xff3b2a : 0xffb01f); }
    this.ring.visible = !!port; if (port) { this.into2(this.ring, port.big ? 0 : port.x); this.ring.position.set(port.x, port.y, port.z + 3); this.ring.scale.setScalar(port.big ? 2.2 : port.s || 1); }
    const m = new THREE.Matrix4(); free.forEach((p, i) => { if (i < 400) { if (p.dir) m.makeRotationFromQuaternion(this.tmpQ.setFromUnitVectors(NZ, this.tmpV.fromArray(p.dir))).scale(new THREE.Vector3(2.4, 2.4, 2.4)).setPosition(p.x, p.y, p.z); else { m.makeTranslation(p.x, p.y, p.z + 2); if (p.s) m.scale(new THREE.Vector3(p.s, p.s, 1)); const q = this.mat4(p.x); if (q) m.premultiply(q); } this.free.setMatrixAt(i, m); } }); this.free.count = Math.min(400, free.length); this.free.instanceMatrix.needsUpdate = true;
  }
  camera(pl) { this.cam.position.set(pl.x, pl.y, pl.z); this.cam.rotation.set(pl.pitch, pl.yaw, 0); if (this.cam.fov !== pl.fov) { this.cam.fov = pl.fov; this.cam.updateProjectionMatrix(); } this.cam.updateMatrixWorld(); }
  // Az árnyéktérkép a látott falrészt fedi: közelről finomabb. A lefedett rész tartalékkal nagyobb a látottnál, és csak akkor
  // lép tovább, ha a néző kisétál belőle: így mozgás közben sem kell minden képkockához újraszámolni.
  focus(pl) {
    const t = Math.tan(pl.fov * Math.PI / 360), far = pl.z / Math.max(0.15, Math.cos(pl.yaw) * Math.cos(pl.pitch)), need = Math.abs(pl.yaw) % (Math.PI * 2) > 0.9 ? 9 : (far * t * Math.max(1, this.cam.aspect) * 1.25 + 0.25) / 0.82, fit = [0.6, 0.9, 1.35, 2, 3].find((x) => x >= need) || 3, s = this.sun, e = this.sunE >= fit && this.sunE < fit * 1.6 ? this.sunE : fit, full = e === 3;
    const D = this.sunDir || (this.sunDir = new THREE.Vector3(-1.6, 3, 4.2).normalize()), X = this.sunX || (this.sunX = new THREE.Vector3().crossVectors(NY, D).normalize()), Y = this.sunY || (this.sunY = new THREE.Vector3().crossVectors(D, X));
    const x = full ? 0.5 : Math.max(-2, Math.min(3, pl.x - Math.tan(pl.yaw) * pl.z)), y = full ? 1.3 : Math.max(0.2, Math.min(2.6, pl.y + Math.tan(pl.pitch) * pl.z / Math.cos(pl.yaw))), c = this.sunC;
    if (c && this.sunE === e && Math.abs(c.x - x) < e * 0.18 && Math.abs(c.y - y) < e * 0.18) return;
    const n = this.sunC = new THREE.Vector3(x, y, 0), px = e * 2 / 4096 * 64, a = Math.round(n.dot(X) / px) * px, b = Math.round(n.dot(Y) / px) * px; this.dirty = true;
    s.target.position.set(0, 0, 0).addScaledVector(X, a).addScaledVector(Y, b).addScaledVector(D, n.dot(D)); s.position.copy(s.target.position).addScaledVector(D, 6);
    if (this.sunE !== e) { this.sunE = e; Object.assign(s.shadow.camera, { left: -e, right: e, top: e, bottom: -e }); s.shadow.camera.updateProjectionMatrix(); s.shadow.radius = Math.max(1.6, 2.4 / e); }
  }
  // sugár a képernyőpontból (-1..1), mm-ben a fal koordinátáiban
  rayAt(nx, ny) {
    if (this.into) { this.root.updateWorldMatrix(true, false); this.cam.updateMatrixWorld(); const v = new THREE.Vector3(nx, ny, 0.5).unproject(this.cam), o = this.root.worldToLocal(this.cam.position.clone()); return { o: o.toArray(), d: this.root.worldToLocal(v).sub(o).normalize().toArray() }; }
    const v = new THREE.Vector3(nx, ny, 0.5).unproject(this.cam).sub(this.cam.position).normalize(), p = this.cam.position; return { o: [p.x * 1000, (p.y - BASE) * 1000, p.z * 1000], d: v.toArray() };
  }
  screenOf(x, y, z) { const v = new THREE.Vector3(x / 1000, y / 1000 + BASE, z / 1000).project(this.cam); return [(v.x + 1) / 2, (1 - v.y) / 2]; }
  // az árnyék csak akkor készül újra, ha valami elmozdult, és akkor is legfeljebb 30-szor másodpercenként
  render() { const now = performance.now(); if (this.dirty && now - this.shadowAt > (this.slow || 30)) { this.sun.shadow.needsUpdate = true; this.dirty = false; this.shadowAt = now; } this.r.render(this.scene, this.cam); }
  // takarékos árnyék lassú gépen: kisebb árnyéktérkép, ritkább frissítés
  eco(i) { const s = this.sun.shadow, n = [4096, 2048, 1024][i]; this.slow = [30, 60, 120][i]; if (s.mapSize.x === n) return; s.mapSize.set(n, n); if (s.map) { s.map.dispose(); s.map = null; } this.dirty = true; this.shadowAt = -1e9; }
  resize() { if (this.into) return; const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }
  thumbs(list) {
    const pr = this.r.getPixelRatio(), out = {}, bg = this.r.getClearColor(new THREE.Color()); this.r.setPixelRatio(1); this.r.setSize(150, 120); this.r.setClearColor(0, 0);
    for (const it of list) {
      this.sample = true; const s = new THREE.Scene(), o = this.make(it); this.sample = false; s.add(o.g, new THREE.HemisphereLight(0xeaf2f8, 0x8b7f70, 2)); const l = new THREE.DirectionalLight(0xffffff, 2.6); l.position.set(-1, 2, 3); s.add(l);
      const c = new THREE.PerspectiveCamera(20, 1.25, 1, 9000), R = Math.max(o.s.w * 0.8 + 30, o.s.h * 1.05 + 30) * (PARTS[it.type].cyl ? 1.15 : 1), x0 = PARTS[it.type].cyl ? 30 : 0; c.position.set(x0 + R * 0.7, R * 0.75, R * 2.7); c.up.copy(NY); c.lookAt(x0, 0, 10); this.r.render(s, c); out[it.type] = this.r.domElement.toDataURL('image/png'); o.own.forEach((q) => q.dispose());
    }
    this.r.setClearColor(bg, 1); this.r.setPixelRatio(pr); return out;
  }
}
