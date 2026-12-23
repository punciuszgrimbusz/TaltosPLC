// Voxelmodell és hálókészítő (Three.js nélkül, Node-ban is fut)
// Egy cella (1 világegység) = 16 voxel. A modellek kódból épülnek, minden lapot külön négyszög ad, sarkonkénti
// környezeti árnyékolással (AO) és enyhe színszórással – ettől lesz „kockákból összerakott” a látvány.
export const VPC = 16;            // voxel / cella
export const V = 1 / VPC;

const hash = (x, y, z) => {
  let n = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

export class Vox {
  constructor(w, h, d) {
    this.w = Math.max(1, Math.round(w)); this.h = Math.max(1, Math.round(h)); this.d = Math.max(1, Math.round(d));
    this.c = new Uint32Array(this.w * this.h * this.d);     // 0 = üres, különben 0x1RRGGBB
  }
  idx(x, y, z) { return x + this.w * (y + this.h * z); }
  solid(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d && this.c[this.idx(x, y, z)] !== 0; }
  set(x, y, z, col, noise = 0.07) {
    if (x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.h || z >= this.d) return this;
    if (col === null) { this.c[this.idx(x, y, z)] = 0; return this; }
    const k = 1 + (hash(x, y, z) - 0.5) * 2 * noise;
    const f = (s) => Math.max(0, Math.min(255, Math.round(((col >> s) & 255) * k)));
    this.c[this.idx(x, y, z)] = 0x1000000 | (f(16) << 16) | (f(8) << 8) | f(0);
    return this;
  }
  box(x, y, z, w, h, d, col, noise) {
    for (let k = 0; k < d; k++) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, z + k, col, noise);
    return this;
  }
  // henger: axis 'x' | 'y' | 'z', a, b = a keresztmetszet közepe (a két másik tengelyen), r sugár, from + len a tengely mentén
  cyl(axis, a, b, r, from, len, col, noise) {
    const lo = (c) => Math.floor(c - r) - 1, hi = (c) => Math.ceil(c + r) + 1;
    for (let t = from; t < from + len; t++) for (let i = lo(a); i <= hi(a); i++) for (let j = lo(b); j <= hi(b); j++) {
      const dx = i + 0.5 - a, dy = j + 0.5 - b;
      if (dx * dx + dy * dy > r * r) continue;
      if (axis === 'x') this.set(t, i, j, col, noise); else if (axis === 'y') this.set(i, t, j, col, noise); else this.set(i, j, t, col, noise);
    }
    return this;
  }
}

const lin = (() => { const t = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; t[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); } return t; })();
const AO = [0.5, 0.7, 0.86, 1];
// [tengely, irány, u, v] – az u × v a kifelé mutató normális
const FACES = [[0, 1, 1, 2], [0, -1, 2, 1], [1, 1, 2, 0], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 1, 0]];

// → { position, normal, color (lineáris), index } – világegységben, a modell (0,0,0) sarkától
export function meshVox(m) {
  const pos = [], nor = [], col = [], ind = [];
  const p = [0, 0, 0], q = [0, 0, 0];
  for (let z = 0; z < m.d; z++) for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    const c = m.c[m.idx(x, y, z)];
    if (!c) continue;
    const r = lin[(c >> 16) & 255], g = lin[(c >> 8) & 255], b = lin[c & 255];
    for (const [ax, dir, u, v] of FACES) {
      p[0] = x; p[1] = y; p[2] = z; p[ax] += dir;
      if (m.solid(p[0], p[1], p[2])) continue;
      const base = pos.length / 3, ao = [0, 0, 0, 0];
      for (let k = 0; k < 4; k++) {
        const du = k === 1 || k === 2 ? 1 : -1, dv = k >= 2 ? 1 : -1;
        q[0] = p[0]; q[1] = p[1]; q[2] = p[2]; q[u] += du; const s1 = m.solid(q[0], q[1], q[2]) ? 1 : 0;
        q[v] += dv; const s3 = m.solid(q[0], q[1], q[2]) ? 1 : 0;
        q[u] -= du; const s2 = m.solid(q[0], q[1], q[2]) ? 1 : 0;
        ao[k] = s1 && s2 ? 0 : 3 - s1 - s2 - s3;
        const o = [x, y, z]; o[ax] += dir > 0 ? 1 : 0; o[u] += du > 0 ? 1 : 0; o[v] += dv > 0 ? 1 : 0;
        pos.push(o[0] * V, o[1] * V, o[2] * V);
        nor.push(ax === 0 ? dir : 0, ax === 1 ? dir : 0, ax === 2 ? dir : 0);
        const f = AO[ao[k]]; col.push(r * f, g * f, b * f);
      }
      if (ao[0] + ao[2] >= ao[1] + ao[3]) ind.push(base, base + 1, base + 2, base, base + 2, base + 3);
      else ind.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
    }
  }
  return { position: new Float32Array(pos), normal: new Float32Array(nor), color: new Float32Array(col), index: new Uint32Array(ind) };
}
