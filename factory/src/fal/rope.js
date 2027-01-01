// Csövek és vezetékek lógása: pontsor távolság- és hajlításkényszerrel (Verlet), a fal és az elemek előtt. Egység: mm.
import { PARTS, sizeOf } from './parts.js';
import { ductPlan } from './duct.js';
import { bodyRect, nextPlug, parts, portPos, sideOf, isAir } from './model.js';

export const THICK = { m8: 3, m12: 4, m23: 7, hc: 9, pwr: 4.5 };      // többeres kábel sugara
const STEP = 1 / 90, GRAV = 9000, BUDGET = 5;
export const radiusOf = (kind, air) => air ? 5 : kind === 'net' ? 3.4 : kind === 'bus' ? 4 : THICK[kind] || 2.2;
export class Rope {
  constructor(id) { this.id = id; this.key = ''; this.n = 0; this.pos = null; this.old = null; this.still = 0; this.ver = 0; this.age = 0; this.snap = null; this.whip = 0; this.want = 0; this.time = 0; this.base = null; }
  // ends: [{x,y,z,dir}] kezdő- és végpont; clips: [[x,y]]; zAt(x,y): az ott lévő elem magassága
  // plan: a vezetékcsatornán átmenő kábelnél a duct.js szakaszai (bilincs vagy menet); a menet pontjai rögzítettek
  shape(a, b, clips, slack, air, lane, zAt, plan) {
    const lead = air ? 14 : 8, seg = air ? 16 : 14, r = radiusOf(a.kind, air), add = (p, k) => ({ x: p.x + p.dir[0] * k, y: p.y + p.dir[1] * k, z: p.z + p.dir[2] * k });
    const clip = ([x, y], n) => ({ x, y, z: zAt(x, y) + r + 3 + (lane % 4) * r, clip: n }), mid = plan ? plan.flatMap((q, k) => q.way ? q.pts.map(([x, y, z], i) => ({ x, y, z, run: k, hard: i > 0 })) : clip(q.p, q.clip)) : clips.map(clip), fix = [a, add(a, lead), ...mid, ...(b.free ? [b] : [add(b, lead), b])], key = JSON.stringify([fix, slack, air]); this.plan = plan; this.sides = [a.side, b.side || null]; this.dirs = [a.dir, b.dir]; this.pw = [a.w, b.w];
    if (key === this.key) return;
    // szakaszonként annyi pont, amennyi a (lazasággal növelt) hosszhoz kell; a régi alak átmintavételezve marad
    const spans = []; let n = 1;
    for (let i = 1; i < fix.length; i++) { const d = Math.hypot(fix[i].x - fix[i - 1].x, fix[i].y - fix[i - 1].y, fix[i].z - fix[i - 1].z), hard = fix[i].hard || i === 1 || (i === fix.length - 1 && !b.free), L = hard ? d : d * (1 + slack / 100) + slack * 0.6, m = hard ? Math.max(1, Math.ceil(d / 45)) : Math.max(2, Math.min(70, Math.round(L / seg))); spans.push([m, L / m, hard]); n += m; }
    const old = this.pos, was = this.free, free = []; this.marks = [];
    this.key = key; this.grav = GRAV * Math.min(1, 0.04 + slack / 12); this.air = air; this.r = r; this.lane = lane; 
    const pos = new Float64Array(n * 3), pin = new Uint8Array(n), rest = new Float64Array(n - 1);
    let k = 0; const put = (i, p) => { pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; };
    put(0, fix[0]); pin[0] = 1; this.ends = [1, n - 2];
    spans.forEach(([m, l, hard], s) => {
      const p = fix[s], q = fix[s + 1], d = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z), extra = 0.45 * Math.sqrt(Math.max(0, m * l * m * l - d * d)), t1 = s === 1 ? a.dir : null, t2 = s === spans.length - 2 && !b.free ? b.dir : null, h = Math.min(130, m * l * 0.45);
      // a kezdő alak a csatlakozók irányából induló ív: így nem gyűrődik hurok a cső végébe
      const P = [p, t1 ? { x: p.x + t1[0] * h, y: p.y + t1[1] * h, z: p.z + t1[2] * h * 0.4 } : { x: p.x + (q.x - p.x) / 3, y: p.y + (q.y - p.y) / 3 - extra, z: p.z }, t2 ? { x: q.x + t2[0] * h, y: q.y + t2[1] * h, z: q.z + t2[2] * h * 0.4 } : { x: q.x - (q.x - p.x) / 3, y: q.y - (q.y - p.y) / 3 - extra, z: q.z }, q];
      if (hard) for (let j = 1; j <= m; j++) { const t = j / m; rest[k + j - 1] = l; put(k + j, { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t }); pin[k + j] = 1; }
      else for (let j = 1; j <= m; j++) { const t = j / m, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t], c = (k) => w[0] * P[0][k] + w[1] * P[1][k] + w[2] * P[2][k] + w[3] * P[3][k]; rest[k + j - 1] = l; put(k + j, { x: c('x'), y: c('y'), z: c('z') }); }
      if (!hard) free.push([k, k + m]); k += m; pin[k] = 1; if (q.clip !== undefined) this.marks.push([k, q.clip]); if (q.run !== undefined && !q.hard) this.marks.push([k, -1, q.run, 0]); if (p.run !== undefined && q.run !== p.run) this.marks.push([k - m, -1, p.run, 1]);
    });
    // a szabad szakaszok a régi alakjukból indulnak
    if (old && was && was.length === free.length) free.forEach(([p, q], s) => { const [u, v] = was[s]; if (v - u < 2) return; for (let i = p + 1; i < q; i++) { const t = u + (i - p) / (q - p) * (v - u), j = Math.min(v - 1, Math.floor(t)), f = t - j; for (let c = 0; c < 3; c++) pos[i * 3 + c] = old[j * 3 + c] * (1 - f) + old[j * 3 + 3 + c] * f; } }); this.free = free; this.marks.sort((p, q) => p[0] - q[0]);
    this.base = b.free ? [b.x, b.y, b.z] : null; this.n = n; this.pos = pos; this.old = pos.slice(); this.pin = pin; this.rest = rest; this.wake(); this.ver++;
  }
  wake() { this.still = 0; this.age = 0; this.snap = null; }
  // kifúvó cső: a szabad vég a kéz körül csapkod (want: 0..1), rendszertelen ívben, a cső többi része követi
  flail() {
    this.time += STEP; this.whip += (this.want - this.whip) * (this.want > this.whip ? 0.05 : 0.2); if (this.whip < 0.004 && !this.want) { if (this.whip) { this.whip = 0; this.put(0, 0, 0); this.wake(); } return; }
    const t = this.time, a = 34 * this.whip * (0.75 + 0.25 * Math.sin(t * 5.3)), s = Math.sin; this.put(a * (0.7 * s(t * 31) + 0.45 * s(t * 47.3 + 1) + 0.25 * s(t * 13.7)), a * (0.6 * s(t * 37.1 + 2) + 0.45 * s(t * 23.9) + 0.25 * s(t * 11.3 + 4)), a * 0.6 * s(t * 29.3 + 3)); this.wake();
  }
  put(x, y, z) { const k = (this.n - 1) * 3, v = [this.base[0] + x, this.base[1] + y, Math.max(this.r + 6, this.base[2] + z)]; for (let c = 0; c < 3; c++) this.pos[k + c] = this.old[k + c] = v[c]; }
  step(boxes) {
    if (this.base) this.flail();
    if (this.still > 40) return false;
    const { n, pos: p, old: o, pin, rest } = this, floor = this.r + 1 + (this.lane % 4) * this.r, damp = this.age < 270 ? 0.94 : this.age < 540 ? 0.8 : 0.4; let mv = 0; this.age++;
    for (let i = 0; i < n; i++) { if (pin[i]) continue; for (let c = 0; c < 3; c++) { const k = i * 3 + c, v = Math.max(-30, Math.min(30, (p[k] - o[k]) * damp)); o[k] = p[k]; p[k] += v; } p[i * 3 + 1] -= this.grav * STEP * STEP; }
    const pull = (i, j, L, w) => {
      const a = i * 3, b = j * 3, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6, wi = pin[i] ? 0 : 1, wj = pin[j] ? 0 : 1; if (!(wi + wj)) return;
      const f = (d - L) / d * w / (wi + wj); if (wi) { p[a] += dx * f; p[a + 1] += dy * f; p[a + 2] += dz * f; } if (wj) { p[b] -= dx * f; p[b + 1] -= dy * f; p[b + 2] -= dz * f; }
    };
    const stiff = this.air ? 0.5 : 0.2;
    for (let q = 0; q < 14; q++) {
      for (let i = 0; i + 2 < n; i++) { const L = (rest[i] + rest[i + 1]) * 0.985, a = i * 3, d = Math.hypot(p[a + 6] - p[a], p[a + 7] - p[a + 1], p[a + 8] - p[a + 2]); if (d < L) pull(i, i + 2, L, stiff); }
      if (this.air) for (let i = 0; i + 5 < n; i++) { const L = rest[i] * 4.1, a = i * 3, d = Math.hypot(p[a + 15] - p[a], p[a + 16] - p[a + 1], p[a + 17] - p[a + 2]); if (d < L) pull(i, i + 5, L, 0.25); }
      if (q & 1) for (let i = n - 2; i >= 0; i--) pull(i, i + 1, rest[i], 1); else for (let i = 0; i < n - 1; i++) pull(i, i + 1, rest[i], 1);
    }
    for (let i = 0; i < n; i++) {
      if (pin[i]) continue; const k = i * 3; let z = floor; const x = p[k], y = p[k + 1];
      for (const b of boxes) if (x > b[0] - this.r && x < b[2] + this.r && y > b[1] - this.r && y < b[3] + this.r) z = Math.max(z, b[4] + this.r + 1);
      if (p[k + 2] < z) { p[k + 2] = Math.max(this.r + 1, Math.min(z, p[k + 2] + 3)); o[k + 2] = p[k + 2]; o[k] += (x - o[k]) * 0.3; o[k + 1] += (y - o[k + 1]) * 0.3; }
      mv = Math.max(mv, Math.abs(p[k] - o[k]) + Math.abs(p[k + 2] - o[k + 2]) + Math.abs(p[k + 1] - o[k + 1]));
    }
    this.still = mv < 0.12 ? this.still + 1 : 0; this.ver++;
    // helyben remegő vagy alig kúszó kábel is megáll: 45 lépésenként az akkori alakhoz mérve
    if (this.age % 45 === 0) { let far = 0; if (this.snap) for (let i = 0; i < p.length; i++) far = Math.max(far, Math.abs(p[i] - this.snap[i])); if (this.snap && far < (this.age > 540 ? 3 : 0.5)) this.still = 41; this.snap = p.slice(); }
    return true;
  }
}
// kézben lévő kábel a csarnokban (Mester mód): a kéz és a csatlakozó közti belógó ív, fizika nélkül; low: a padló magassága
export class Sag {
  constructor() { this.id = '*'; this.n = 25; this.pos = new Float64Array(75); this.pin = new Uint8Array(25); this.rest = new Float64Array(24); this.ver = 0; this.key = ''; this.sides = [null, null]; this.want = 0; }
  set(a, b, air, r, low) {
    const key = [a.x, a.y, a.z, b.x, b.y, b.z].map(Math.round).join(); if (key === this.key) return; this.key = key; this.air = air; this.r = r; const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), P = [a, { x: a.x + a.dir[0] * 45, y: a.y + a.dir[1] * 45, z: a.z + a.dir[2] * 45 }, b], sag = Math.min(500, 40 + d * 0.22), q = this.pos; this.sides = [a.side || null, null];
    for (let i = 0; i < 25; i++) { const t = i / 24, u = 1 - t, w = [u * u, 2 * u * t, t * t], c = (k) => w[0] * P[0][k] + w[1] * P[1][k] + w[2] * P[2][k]; q[i * 3] = c('x'); q[i * 3 + 1] = Math.max(low, c('y') - sag * 4 * t * u * t); q[i * 3 + 2] = c('z'); if (i) this.rest[i - 1] = Math.hypot(q[i * 3] - q[i * 3 - 3], q[i * 3 + 1] - q[i * 3 - 2], q[i * 3 + 2] - q[i * 3 - 1]); }
    this.ver++;
  }
  step() { return false; }
  wake() {}
}
const hash = (r) => { let a = 5381, b = 52711; for (let i = 0; i < r.key.length; i++) { const c = r.key.charCodeAt(i); a = a * 33 ^ c; b = b * 31 + c | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
export class Ropes {
  constructor() { this.map = new Map(); this.acc = 0; this.boxes = []; }
  // drag: húzott kábel { ref, to:[x,y,z], air } – a szabad vége követi a célkeresztet
  sync(doc, drag) { return doc.steady ? doc.steady(() => this.syncAll(doc, drag)) : this.syncAll(doc, drag); }
  // csak a szekrényeken kívüli kábelek változtak
  outside(doc) { for (const [k, r] of doc.routes || []) this.map.set(k, r); for (const k of this.map.keys()) if (k.endsWith('~') && !doc.routes.has(k)) this.map.delete(k); }
  syncAll(doc, drag) {
    this.boxes = doc.items.map((i) => { const r = bodyRect(i); return [r[0], r[1], r[2], r[3], PARTS[i.type].comb ? 6 : sizeOf(i.type, i.p).d]; });
    // csak az a kábel ébred fel, amelynek a közelében elem mozdult, került fel vagy tűnt el
    const now = new Map(this.boxes.map((b) => [b.join(), b])), was = this.bk || new Map(), diff = [...now].filter(([k]) => !was.has(k)).concat([...was].filter(([k]) => !now.has(k))).map((x) => x[1]); this.bk = now;
    if (diff.length) for (const r of this.map.values()) { const p = r.pos; let hit = false; for (let i = 0; i < p.length && !hit; i += 3) for (const b of diff) if (p[i] > b[0] - 25 && p[i] < b[2] + 25 && p[i + 1] > b[1] - 25 && p[i + 1] < b[3] + 25) { hit = true; break; } if (hit) r.wake(); }
    const zAt = (x, y) => { let z = 0; for (const b of this.boxes) if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) z = Math.max(z, b[4]); return z; }, seen = new Set(), plan = ductPlan(doc, (c, q) => radiusOf(q.a.kind, isAir(doc, c)));
    doc.cables.forEach((c, i) => { for (const q of parts(doc, c)) { seen.add(q.key); let r = this.map.get(q.key); if (!r) this.map.set(q.key, r = new Rope(q.key)); r.of = c.id; r.board = q.board; r.ci = q.clips; r.gland = q.gland; r.gl = q.gland === 1 ? q.a : q.gland ? q.b : null; r.shape(q.a, q.b, q.clips.map((k) => c.clips[k]), c.slack, isAir(doc, c), i, zAt, plan && plan.get(q.key)); } });
    if (doc.routes) for (const [k, r] of doc.routes) { this.map.set(k, r); seen.add(k); }      // a padlón futó szakaszok (mester/route.js)
    if (drag && this.drag(doc, drag)) seen.add('*');
    for (const k of this.map.keys()) if (!seen.has(k)) this.map.delete(k);
  }
  drag(doc, d) { const a = portPos(doc, d.ref, nextPlug(doc, d.ref)); if (!a) return false; let r = this.map.get('*'); if (doc.field) { if (!r) this.map.set('*', r = new Sag()); const b = sideOf(doc, d.ref); if (b && b.out) { [a.x, a.y, a.z] = b.out([a.x, a.y, a.z]); a.dir = b.dir(a.dir); a.side = null; } r.set(a, { x: d.to[0], y: d.to[1], z: d.to[2] }, d.air, d.air ? 5 : a.kind === 'el' ? 2.2 : THICK[a.kind] || 4, -585); return true; } if (!r) this.map.set('*', r = new Rope('*')); r.shape(a, { x: d.to[0], y: d.to[1], z: d.to[2], free: true, dir: [0, 0, 1] }, [], 12, d.air, 0, () => 0); return true; }
  // Képkockánként legfeljebb BUDGET ms jut a kábelekre: sok egyszerre mozgó kábel lassabban nyugszik meg, de nem akasztja meg a képet. Soronként kapnak időt.
  run(sec) {
    this.acc = Math.min(0.05, this.acc + sec); const t0 = performance.now(), l = [], out = []; for (const r of this.map.values()) if (r.base || !(r.still > 40)) (r.env ? out : l).push(r); const n = l.length + out.length;
    while (this.acc >= STEP) { this.acc -= STEP; for (const q of [l, out]) for (let i = 0; i < q.length; i++) { if (performance.now() - t0 > BUDGET) { this.acc = 0; return; } this.turn = ((this.turn || 0) + 1) % (n * 64); q[this.turn % q.length].step(this.boxes); } }
  }
  // A nyugalmi alakok eltehetők: ugyanazt a gépet újra betöltve a kábelek nem másodpercekig rendeződnek, hanem rögtön a helyükön vannak. A kulcs a kábel rögzített pontjaiból és lazaságából jön.
  get calm() { for (const r of this.map.values()) if (r.base || !(r.still > 40)) return false; return true; }
  rest() { const o = {}; for (const [k, r] of this.map) if (k !== '*' && r.n < 2000 && r.still > 40) o[hash(r)] = Array.from(r.pos, (v) => Math.round(v * 10)); return o; }
  recall(o) { let n = 0; for (const [k, r] of this.map) { const l = k !== '*' && o && o[hash(r)]; if (!Array.isArray(l) || l.length !== r.n * 3 || !l.every(Number.isFinite)) continue; for (let i = 0; i < l.length; i++) if (!r.pin[i / 3 | 0]) r.pos[i] = r.old[i] = l[i] / 10; r.still = 99; r.ver++; n++; } return n; }
  // betöltéskor a kezdő ívek már a helyük közelében vannak: a kilengés kimarad, csak a megnyugvás jön
  hush() { for (const r of this.map.values()) if (!r.age && !(r.still > 40)) r.age = r.env ? 300 : 400; }
  // ms: legfeljebb ennyi ideig; ami addig nem nyugszik meg, az a képen rendeződik tovább
  settle(n, ms = Infinity) { const t = performance.now(); for (let i = 0; i < n && (i < 60 || performance.now() - t < ms); i++) { let on = false; for (const r of this.map.values()) on = r.step(this.boxes) || on; if (!on) return; } }
}
