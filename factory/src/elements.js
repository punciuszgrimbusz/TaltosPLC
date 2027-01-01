// Elemkatalógus: paraméterek, jelek (I/O), voxelmodellek. A fizika a sim.js-ben, a rajz a view.js-ben van.
// Helyi koordináták: az elem alapterületének közepe a padlón = (0,0,0), +x = az elem iránya (szállítás, kitolás, sugár).
// A `h` (munkamagasság, voxel) a szalag síkja; minden, ami a szalaggal dolgozik, ugyanehhez a szinthez igazodik.
import { Vox } from './voxel.js';
import { lampParams, lampsOf } from './lamps.js';
import { ARM, normalizePoints, minReach, why, MAX_LEVEL, strokeOf, topOf } from './scara.js';

const C = {
  frame: 0x5b6670, dark: 0x2f353a, leg: 0x474f56, belt: 0x23272b, steel: 0xaab4bc, light: 0xd3d9dc, amber: 0xf0a30a, yellow: 0xf2c200,
  red: 0xd0342c, green: 0x35a853, blue: 0x2f6fd0, white: 0xe9e7df, wood: 0xb98a52, wood2: 0x8f6536, orange: 0xe2711d, black: 0x17191b,
};
export const COLORS = C;

// Munkadarabok: méret voxelben. A darabadagolóban szabadon szerkeszthetők, ezek a kiinduló darabok.
export const PARTS = {
  kicsi: { id: 'kicsi', name: 'Alacsony (kék műanyag)', shape: 'doboz', w: 8, h: 7, d: 8, color: '#2f74d6', metal: false, share: 1 },
  magas: { id: 'magas', name: 'Magas (narancs műanyag)', shape: 'doboz', w: 8, h: 13, d: 8, color: '#e5761c', metal: false, share: 1 },
  fem: { id: 'fem', name: 'Fém (alacsony)', shape: 'doboz', w: 8, h: 7, d: 8, color: '#b4bec6', metal: true, share: 1 },
  alj: { id: 'alj', name: 'Doboz alja', shape: 'alj', w: 12, h: 8, d: 12, color: '#c08a4a', metal: false, share: 1 },
  fedel: { id: 'fedel', name: 'Doboz fedele', shape: 'fedel', w: 12, h: 4, d: 12, color: '#d9a866', metal: false, share: 1 },
};
export const SHAPES = { doboz: 'Doboz', henger: 'Henger', alj: 'Doboz alja (nyitott)', fedel: 'Doboz fedele' };
export const hollow = (q) => q.shape === 'alj' || q.shape === 'fedel';
const HALF_MIN = 7;      // a doboz felei: 1 voxeles fal, belül is legyen hely
export const partsOf = (...ids) => ids.map((k) => Object.assign({}, PARTS[k]));
// a 0.2-es jelenetek előre megadott keverékei
export const MIXES = { vegyes: ['kicsi', 'magas', 'fem'], magassag: ['kicsi', 'magas'], anyag: ['kicsi', 'fem'], kicsi: ['kicsi'], magas: ['magas'], fem: ['fem'] };
export const PART_LIMITS = { count: 6, min: 3, size: 12, h: 15, share: 20 };
const whole = (v, lo, hi, def) => { v = Math.round(+v); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; };
export function normalizePart(q, n) {
  const L = PART_LIMITS, o = q && typeof q === 'object' ? q : {}, shape = Object.hasOwn(SHAPES, o.shape || '') ? o.shape : 'doboz', lo = hollow({ shape }) ? HALF_MIN : L.min, w = whole(o.w, lo, L.size, 8);
  return { id: String(o.id || 'd' + (n + 1)), name: String(o.name || '').trim().slice(0, 40) || 'Darab ' + (n + 1), shape, w, h: whole(o.h, L.min, L.h, 8), d: shape === 'henger' ? w : whole(o.d, lo, L.size, 8),
    color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toLowerCase() : '#2f74d6', metal: !!o.metal, share: whole(o.share, 1, L.share, 1) };
}
export function normalizeParts(list, mix) {
  let l = Array.isArray(list) ? list : Object.hasOwn(MIXES, mix || '') ? partsOf(...MIXES[mix]) : partsOf(...MIXES.vegyes);
  l = l.slice(0, PART_LIMITS.count); if (!l.length) l = partsOf('kicsi');
  const ids = new Set();
  return l.map((q, i) => { const r = normalizePart(q, i); for (let k = i + 1; ids.has(r.id); k++) r.id = 'd' + k; ids.add(r.id); return r; });
}
const volume = (q) => q.w * q.h * q.d * (q.shape === 'henger' ? 0.785 : 1) - (hollow(q) ? (q.w - 2) * (q.h - 1) * (q.d - 2) : q.shape === 'zart' ? (q.w - 2) * (q.h - 2) * (q.d - 2) : 0);
export const partMass = (q) => volume(q) / 448 * (q.metal ? 3 : 1) + (q.content || []).reduce((s, c) => s + partMass(c), 0);
// a darab alakja testekből, voxelben, a közepéhez képest: a fizika és a robot tapogatása is ezt használja
export function partSolids(q) {
  if (!hollow(q)) return [{ x: 0, y: 0, z: 0, w: q.w, h: q.h, d: q.d, round: q.shape === 'henger' }];
  const k = q.shape === 'alj' ? -1 : 1, W = { y: -k / 2, h: q.h - 1 };
  return [{ x: 0, y: k * (q.h - 1) / 2, z: 0, w: q.w, h: 1, d: q.d }, ...[-1, 1].flatMap((s) => [{ x: s * (q.w - 1) / 2, z: 0, w: 1, d: q.d, ...W }, { x: 0, z: s * (q.d - 1) / 2, w: q.w - 2, d: 1, ...W }])];
}
// két összeillő félből kész doboz; content: amit belezártak
export const canClose = (a, b) => a.shape === 'alj' && b.shape === 'fedel' && (a.w === b.w && a.d === b.d || a.w === b.d && a.d === b.w);
export const closedBox = (a, b, content) => ({ id: 'kesz', name: 'Kész doboz' + (content.length ? ` (${content.length} tárggyal)` : ''), shape: 'zart', w: a.w, h: a.h + b.h, d: a.d, hb: a.h, color: a.color, color2: b.color, metal: a.metal || b.metal, share: 1, content });
// Színérzékelő: kimenetenként egy betanított szín és tűrés. n = a kimenet sorszáma, így egy másik szín törlésekor sem csúszik el a címe.
export const COLOR_LIMITS = { count: 6, tol: 60 };
export const colorName = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
  if (mx < 50) return 'Fekete';
  if (c < 0.17 * mx) return mx > 215 ? 'Fehér' : 'Szürke';
  const hue = ((mx === r ? (g - b) / c : mx === g ? 2 + (b - r) / c : 4 + (r - g) / c) * 60 + 360) % 360;
  if (hue >= 15 && hue < 42 && mx < 170) return 'Barna';
  return [[15, 'Piros'], [42, 'Narancs'], [68, 'Sárga'], [165, 'Zöld'], [195, 'Türkiz'], [250, 'Kék'], [290, 'Lila'], [340, 'Rózsaszín'], [361, 'Piros']].find(([m]) => hue < m)[1];
};
// két szín eltérése százalékban (0 = azonos, 100 = fekete–fehér)
export const colorDiff = (a, b) => Math.sqrt([1, 3, 5].reduce((s, i) => s + (parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) ** 2, 0) / 3) / 2.55;
export function normalizeColors(list) {
  const src = Array.isArray(list) && list.length ? list.slice(0, COLOR_LIMITS.count) : partsOf('kicsi', 'magas', 'fem').map((q) => ({ color: q.color })), used = new Set();
  return src.map((o) => {
    o = o && typeof o === 'object' ? o : {};
    let n = whole(o.n, 1, COLOR_LIMITS.count, 1); while (used.has(n)) n = n % COLOR_LIMITS.count + 1; used.add(n);
    const color = /^#[0-9a-f]{6}$/i.test(o.color) ? o.color.toLowerCase() : '#2f74d6';
    return { n, name: String(o.name || '').trim().slice(0, 24) || colorName(color), color, tol: whole(o.tol, 1, COLOR_LIMITS.tol, 12) };
  }).sort((a, b) => a.n - b.n);
}
const shade = (c, k) => [16, 8, 0].reduce((r, s) => r | (Math.min(255, Math.round(((c >> s) & 255) * k)) << s), 0);
export const partKey = (q) => [q.shape, q.w, q.h, q.d, q.color, q.metal, q.hb, q.color2].join('|');
export function partModel(q) {
  const m = new Vox(q.w, q.h, q.d), col = parseInt(q.color.slice(1), 16), edge = shade(col, col === 0 ? 1 : 0.74), T = q.h - 1;
  if (hollow(q) || q.shape === 'zart') {
    const half = (y, h, c, open) => { const e = shade(c, c === 0 ? 1 : 0.74); m.box(0, y, 0, q.w, h, q.d, c, 0.05); if (open !== undefined) m.box(1, y + (open < 0 ? 0 : 1), 1, q.w - 2, h - 1, q.d - 2, null); return e; };
    const rim = (y, e) => { for (let i = 0; i < q.w; i++) { m.set(i, y, 0, e); m.set(i, y, q.d - 1, e); } for (let k = 0; k < q.d; k++) { m.set(0, y, k, e); m.set(q.w - 1, y, k, e); } };
    // ragasztószalag-szerű csík a fedél tetején
    const tape = (c) => m.box(0, T, (q.d >> 1) - 1, q.w, 1, 2, shade(c, 1.22), 0.03);
    if (q.shape === 'alj') { const e = half(0, q.h, col, 1); rim(0, e); rim(T, e); } else if (q.shape === 'fedel') { const e = half(0, q.h, col, -1); rim(0, e); rim(T, e); tape(col); }
    else { const c2 = parseInt(q.color2.slice(1), 16), e = half(0, q.hb, col), e2 = half(q.hb, q.h - q.hb, c2); rim(0, e); rim(q.hb - 1, e); rim(q.hb, e2); rim(T, e2); tape(c2); }
    return m;
  }
  if (q.shape === 'henger') {
    const r = q.w / 2; m.cyl('y', r, r, r, 0, q.h, col, 0.05); m.cyl('y', r, r, r, 0, 1, edge).cyl('y', r, r, r, T, 1, edge);
    if (q.w >= 6) m.cyl('y', r, r, r - 1.2, T, 1, col, 0.05);
    if (q.h >= 7) m.cyl('y', r, r, r, T >> 1, 1, edge);
  } else {
    m.box(0, 0, 0, q.w, q.h, q.d, col, 0.05);
    for (const y of [0, T]) { for (let i = 0; i < q.w; i++) { m.set(i, y, 0, edge); m.set(i, y, q.d - 1, edge); } for (let k = 0; k < q.d; k++) { m.set(0, y, k, edge); m.set(q.w - 1, y, k, edge); } }
  }
  // a fémet kis csavarfej, a műanyagot nagyobb mező jelöli a tetején
  const k = q.metal ? 2 : 4, x = (q.w - k) >> 1, z = (q.d - k) >> 1;
  if (x >= 1 && z >= 1 && (q.shape === 'doboz' || q.metal)) m.box(x, T, z, k, 1, k, q.metal ? shade(col, 0.5) : edge);
  return m;
}

const num = (key, label, def, min, max, step, unit, show) => ({ key, label, kind: 'num', def, min, max, step, unit: unit || '', show });
const sel = (key, label, def, options) => ({ key, label, kind: 'select', def, options });
export { MAX_LEVEL };
export const SLOPE_MAX = { szalag: 0.35, gorgos: 0.2 };      // emelkedés / hossz: kb. 19° és 11°
const LEVEL = num('h', 'Munkamagasság', 16, 6, MAX_LEVEL, 1, 'voxel');
const RAIL = (def) => sel('rail', 'Terelősín', def, { nincs: 'Nincs', bal: 'Bal oldalon', jobb: 'Jobb oldalon', ket: 'Mindkét oldalon' });
const LEGS = sel('legs', 'Alátámasztás', 'lab', { lab: 'Lábakon', bak: 'Bakokon (alatta elfér egy másik pálya)', nincs: 'Láb nélkül' });
// melyik oldalon van terelősín: [bal (−z), jobb (+z)] a haladási irányba nézve
export const rails = (p) => [p.rail === 'bal' || p.rail === 'ket', p.rail === 'jobb' || p.rail === 'ket'];
const QI = (dir) => (key, label, x) => Object.assign({ key, label, dir }, x || {});
const Q = QI('Q'), I = QI('I');

// lábak a padlóig (a modell alja = padló)
const leg = (m, x, z, h) => { m.box(x, 0, z, 2, h, 2, C.leg); m.box(x - 1, 0, z - 1, 4, 1, 4, C.dark); };
const g = (name, vox, x, y, z, more) => Object.assign({ name, vox, pos: [x, y, z] }, more || {});
// egyenes pálya lábai külön csoportban: a bakok a pályánál szélesebbek. A lábhelyek x-koordinátái a pálya elejétől.
export const legXs = (len) => { const L = len * 16, n = Math.max(2, Math.round(len / 2) + 1); return Array.from({ length: n }, (_, i) => Math.round(5 + i * (L - 12) / (n - 1))); };
const beam = (m, x, z, y) => { m.box(x, 0, z, 2, y, 2, C.leg).box(x - 1, 0, z, 4, 1, 2, C.dark); };
// y: a lábak magassága; döntött pályánál az x helyen yAt(x), és y a legmagasabb
function straightLegs(p, y, yAt = () => y) {
  const L = p.len * 16;
  if (p.legs === 'nincs') return [];
  if (p.legs === 'bak') { const m = new Vox(L, y + 2, 22); for (const x of legXs(p.len)) { const t = yAt(x); beam(m, x, 0, t + 2); beam(m, x, 20, t + 2); m.box(x, t, 0, 2, 1, 22, C.leg); } return [g('labak', m, -L / 2, 0, -11)]; }
  const m = new Vox(L, y, 16);
  for (const x of legXs(p.len)) { const t = yAt(x); leg(m, x, 1, t); leg(m, x, 13, t); if (t > 4) m.box(x, 3, 3, 2, 1, 10, C.leg); }
  return [g('labak', m, -L / 2, 0, -8)];
}
function straightRails(m, p) { const [b, j] = rails(p), L = p.len * 16; for (const [on, z] of [[b, 0], [j, 15]]) if (on) { m.box(0, p.h + 1, z, L, 2, 1, C.yellow, 0.03); for (let x = 2; x < L; x += 6) m.box(x, p.h - 1, z, 1, 2, 1, C.steel); } }
// Görgősor: a görgők külön forognak (view.js). [{ x, z: a görgő közepe, len: hossz voxelben, yaw }]
const ROLL = (len) => Array.from({ length: len * 4 }, (_, i) => ({ x: -len * 8 + 2 + i * 4, z: 0, len: 14, yaw: 0 }));
// Íves pálya: a fordulás középpontja és a pálya pontjai. fi = 0 a bemenet, π/2 a kimenet; r cella
export const curve = (p) => {
  const R = +p.r, s = (R + 0.5) / 2, k = p.turn === 'bal' ? -1 : 1;     // k = +1: jobbra (+z felé)
  return { R, s, k, cx: -s, cz: k * s, at: (r, fi) => ({ x: -s + r * Math.sin(fi), z: k * (s - r * Math.cos(fi)), yaw: -k * fi }) };
};
const cube = (w, h, d, col, noise) => new Vox(w, h, d).box(0, 0, 0, w, h, d, col, noise);

// Járószintek: fokmagasság és -mélység voxelben (kb. 34°, mint egy ipari lépcsőnél), korlátmagasság
export const STEP = { h: 4, d: 6 }, RAIL_H = 16;
const DECK = (def, min) => num('top', 'Járószint magassága', def, min, 96, STEP.h, 'voxel'), WIDE = (def) => num('wid', 'Szélesség', def, 1, 4, 0.5, 'cella');
const HAND = (def) => sel('hand', 'Korlát', def, { nincs: 'Nincs', bal: 'Bal oldalon', jobb: 'Jobb oldalon', ket: 'Mindkét oldalon' });
const fixDeck = (p) => { p.top = Math.round(p.top / STEP.h) * STEP.h; p.wid = Math.round(p.wid * 2) / 2; };
export const stairLen = (p) => Math.ceil(p.top / STEP.h * STEP.d / 8) * 8;      // 8 voxelre kerekítve: a teteje a rácson végződik
// járórács: világos keret, sötét közök
const tread = (m, x, y, z, w, d) => { m.box(x, y, z, w, 1, d, C.steel, 0.05); for (let i = x + 1; i < x + w - 1; i += 2) for (let k = z + 1; k < z + d - 1; k++) if (k % 4) m.set(i, y, k, C.frame); };
// sík járólap szegéllyel; r: korlát a [−z, +z, −x, +x] oldalon
function deck(L, W, top, r) {
  const m = new Vox(L, top + (r.some(Boolean) ? RAIL_H : 0), W), y0 = Math.max(0, top - 3); tread(m, 0, top - 1, 0, L, W);
  m.box(0, y0, 0, L, 2, 1, C.frame).box(0, y0, W - 1, L, 2, 1, C.frame).box(0, y0, 0, 1, 2, W, C.frame).box(L - 1, y0, 0, 1, 2, W, C.frame);
  const rail = (n, bar) => { for (const [y, h] of [[RAIL_H - 2, 1], [7, 1], [0, 2]]) bar(0, top + y, n, h); for (let i = 0; i < n; i += 8) bar(i, top, 1, RAIL_H - 1); bar(n - 1, top, 1, RAIL_H - 1); };
  for (const [on, z] of [[r[0], 0], [r[1], W - 1]]) if (on) rail(L, (i, y, n, h) => m.box(i, y, z, n, h, 1, C.yellow, 0.03));
  for (const [on, x] of [[r[2], 0], [r[3], L - 1]]) if (on) rail(W, (i, y, n, h) => m.box(x, y, i, 1, h, n, C.yellow, 0.03));
  return m;
}

// szekrényváz (Mester mód): lábak, fenéklemez, hátlap, oldalak, tető; L: láb, top: a tető alja (voxel)
// a lábak vékony lemezek a két szélén: köztük egy kábelcsatorna teljes szélességében be lehet vezetni a kábeleket
const cabinet = (w, L, top) => {
  const m = new Vox(w, top + 2, 8); for (const x of [0, w - 3]) for (const z of [0, 7]) m.box(x, 0, z, 3, L, 1, C.dark);
  m.box(0, L, 0, w, top + 2 - L, 2, C.light, 0.02).box(0, L, 2, w, 2, 6, C.light, 0.02).box(0, top, 2, w, 2, 6, C.light, 0.02); for (const x of [0, w - 2]) m.box(x, L, 2, 2, top - L, 6, C.light, 0.02); return m;
};
// kábelcsatorna: ahol egy másik csatorna csatlakozik hozzá, ott a fala nyitott. nyit: [x, y, z, w, h, d] az elem saját voxelrendszerében (mester/net.js, dress)
// luk: nyílás a fedélen, ahol fölülről jön be a kábel
const carve = (m, p, ox, oz, lid) => { for (const [x, y, z, w, h, d] of (lid ? p.luk : p.nyit) || []) m.box(x + ox, y, z + oz, w, h, d, null); };
// a csatlakozásnál hozzátett átmenet (told: [x, y, z] voxelek az elem saját rendszerében): meghosszabbított vályú és ferde sarok
const joinPart = (p) => { const l = p.told || []; if (!l.length) return []; const lo = [0, 1, 2].map((k) => Math.min(...l.map((q) => q[k]))), hi = [0, 1, 2].map((k) => Math.max(...l.map((q) => q[k]))), m = new Vox(...lo.map((v, k) => hi[k] - v + 1)); for (const q of l) m.box(q[0] - lo[0], q[1] - lo[1], q[2] - lo[2], 1, 1, 1, C.steel); return [g('atmenet', m, ...lo)]; };
// a kábelcsatorna alátámasztása: dobozok [x, y, z, w, h, d] az elem saját rendszerében. trayLegs: a szokásos helyek (a láb bal széle), trayLeg: egy láb vagy konzol ott.
// A Mester módban a mester/legs.js dönt: p.labak a tényleges dobozok, hogy a lábak ne lógjanak másik csatornába
export const trayLegs = (p) => { const y = Math.round(p.h * 16), up = p.mod === 'sik', L = p.alak === 'egyenes' && !(up && p.irany === 'fugg') ? p.len * 16 : 8; if (y < (up ? 1 : 2) || up && p.tarto === 'fal') return []; return (L > 40 ? [3, (L >> 1) - (up ? 1 : 0), L - 5] : L > 8 ? [2, L - 4] : [3]).map((x) => x - L / 2); };
export function trayLeg(p, x) {
  const y = Math.round(p.h * 16), k = +p.konz; if (p.mod === 'sik') return [[x, 0, -4, 2, 1, 8], ...(y > 1 ? [[x, 1, -2, 2, y - 1, 2]] : [])]; if (p.tarto !== 'fal') return [[x, 1, -1, 2, y - 1, 2], [x, 0, -3, 2, 1, 6]];
  // konzol: a tartó oldalán talplemez, a csatorna alatt kar, köztük merevítő
  const b = Math.max(0, y - 4), put = (a, yy, n, h) => (k & 1 ? [k === 1 ? a - 4 : 4 - a - n, yy, -1, n, h, 2] : [x, yy, k === 0 ? a - 4 : 4 - a - n, 2, h, n]); return [put(0, b, 1, y - b), put(0, y - 1, 7, 1), ...(y > 3 ? [put(1, y - 2, 2, 1)] : [])];
}
const legPart = (p) => { const l = p.labak || trayLegs(p).flatMap((x) => trayLeg(p, x)); if (!l.length) return []; const lo = [0, 1, 2].map((k) => Math.min(...l.map((q) => q[k]))), hi = [0, 1, 2].map((k) => Math.max(...l.map((q) => q[k] + q[k + 3]))), m = new Vox(...lo.map((v, k) => hi[k] - v)); for (const q of l) m.box(q[0] - lo[0], q[1] - lo[1], q[2] - lo[2], q[3], q[4], q[5], C.dark); return [g('labak', m, ...lo)]; };
// a munkahenger forgáspontja (a henger eleje) és a ferde henger vízszintes kiterjedése voxelben, a kitolt lappal együtt
export const CYL_X = 5;
const cylBox = (p) => { const S = p.stroke * 16, l = [[-S, 0], [-S, 10], [5, 0], [5, 10], [S + 8, 1], [S + 8, 9]].map(([x, y]) => ELEMENTS.henger.turn(p, [x, p.h + y, 0])[0]); return [Math.min(...l, l[0]), Math.max(...l)]; };
// a felülről néző érzékelők karja: a talp a helyén marad, a hossz a fejet viszi
// a szállítópálya motorja: melyik végén és melyik oldalon; motorAt: a helye a pálya közepétől (voxel), a lábak mellett
const MOTOR = (def) => [sel('mhol', 'Motor helye', def, { vege: 'A pálya végén', kozep: 'Középen', eleje: 'A pálya elején' }), sel('mold', 'Motor oldala', 'jobb', { jobb: 'Jobb oldalt', bal: 'Bal oldalt' })];
export const motorAt = (p) => { const L = p.len * 16; if (p.mhol !== 'kozep' || L < 32) return p.mhol === 'eleje' || p.mhol === 'kozep' && L < 24 ? 9 - L / 2 : L / 2 - 9; for (let d = 0; d < 12; d++) for (const x of [d, -d]) if (legXs(p.len).every((q) => Math.abs(q + 1 - L / 2 - x) >= 5)) return x; return 0; };
// érzékelő rögzítése; a pálya szélére és a konzolra szerelés a Mester módé (mester/sense.js), fy: a bilincs magassága, fd: merre van a hordozó
const HOLD = [Object.assign(sel('tarto', 'Rögzítés', 'allvany', { allvany: 'Állványon', felul: 'Karos állványon, felülről néz', szel: 'A pálya szélén', konzol: 'Konzolon' }), { mester: ['szel', 'konzol'] }), num('fy', '', 12, 0, 80, 1, '', () => false), Object.assign(sel('fd', '', '0', { 0: '', 1: '', 2: '', 3: '' }), { show: () => false })];
const isTop = (p) => p.tarto === 'felul', notTop = (p) => p.tarto !== 'felul';
const TOPS = [num('top', 'Fej a munkamagasság fölött', 20, 8, 40, 1, 'voxel', isTop)];
const MIN = num('min', 'Legkisebb érzékelt magasság', 2, 1, 30, 1, 'voxel', isTop), lowest = (p) => { p.min = Math.min(p.min, p.top - 2); };
const ARM_LEN = (show) => num('arm', 'Kinyúlás a talptól', 11, 10, 64, 1, 'voxel', show);
// a kezelőszervek vékony oszlopos kivitele a Mester módban (createElem, normalizeMester állítja); a Csarnokban a vaskosabb marad
const SLIM = Object.assign(sel('karcsu', 'Kivitel', 'nem', { nem: 'Vaskos', igen: 'Karcsú' }), { show: () => false });
const desk = (col) => [g('fix', new Vox(4, 19, 6).box(0, 0, 0, 4, 1, 6, C.dark).box(1, 1, 2, 2, 12, 2, C.steel, 0.02).box(1, 13, 1, 3, 6, 4, col || C.light, 0.02).box(3, 13, 1, 1, 6, 4, C.frame).box(3, 14, 2, 1, 4, 2, col || C.light, 0.02), -2, 0, -3)];
export const ELEMENTS = {
  szalag: {
    name: 'Szállítószalag', cat: 'Anyagmozgatás', prefix: 'Szalag', desc: 'Motoros szalag. A Fut jelre a nyíl irányába viszi a darabokat.',
    params: [num('len', 'Hossz', 4, 1, 12, 0.25, 'cella'), num('speed', 'Sebesség', 1, 0.2, 3, 0.1, 'cella/s'), LEVEL, ...MOTOR('vege'), RAIL('nincs'), LEGS],
    signals: () => [Q('Fut', 'Szalag fut'), Q('Vissza', 'Forgásirány vissza', { opt: true, hint: 'A Fut jellel együtt a szalag visszafelé megy.' })],
    size: (p) => [p.len, 1],
    build: (p) => {
      const L = p.len * 16, h = p.h, m = new Vox(L, h + 3, 16);   // pontosan egy cella széles: két szalag hézag nélkül egymás mellé tehető
      m.box(2, h - 5, 0, L - 4, 4, 1, C.frame).box(2, h - 5, 15, L - 4, 4, 1, C.frame);
      m.box(1, h - 4, 1, L - 2, 3, 14, C.belt, 0.04);
      m.cyl('z', 2.5, h - 2.5, 2.5, 1, 14, C.belt, 0.04).cyl('z', L - 2.5, h - 2.5, 2.5, 1, 14, C.belt, 0.04);
      for (const x of [2, L - 3]) for (const z of [0, 15]) m.set(x, h - 3, z, C.steel);
      // iránynyilak a kereten
      for (let x = 9; x < L - 8; x += 16) for (const z of [0, 15]) { m.set(x, h - 2, z, C.amber); m.set(x + 1, h - 3, z, C.amber); m.set(x, h - 4, z, C.amber); }
      if (!p.bare) m.box(Math.round(motorAt(p) + L / 2) - 3, h - 7, p.mold === 'bal' ? 0 : 13, 7, 5, 3, C.blue); straightRails(m, p);
      return [g('fix', m, -L / 2, 0, -8)].concat(straightLegs(p, h - 5));
    },
    belt: (p) => ({ len: p.len, y: p.h }),
  },
  gorgos: {
    name: 'Görgős pálya', cat: 'Anyagmozgatás', prefix: 'Gorgos', desc: 'Hajtott görgősor: a Fut jelre a nyíl irányába viszi a darabokat.',
    params: [num('len', 'Hossz', 4, 1, 12, 0.25, 'cella'), num('speed', 'Sebesség', 1, 0.2, 3, 0.1, 'cella/s'), LEVEL, ...MOTOR('vege'), RAIL('nincs'), LEGS],
    signals: () => [Q('Fut', 'Görgők futnak'), Q('Vissza', 'Forgásirány vissza', { opt: true, hint: 'A Fut jellel együtt a pálya visszafelé visz.' })],
    size: (p) => [p.len, 1],
    build: (p) => {
      const L = p.len * 16, h = p.h, m = new Vox(L, h + 3, 16);
      m.box(0, h - 6, 1, L, 1, 14, C.dark);
      for (const z of [0, 15]) { m.box(0, h - 5, z, L, 4, 1, C.frame); for (let x = 1; x < L; x += 4) m.box(x, h - 3, z, 2, 1, 1, C.steel); }
      for (let x = 9; x < L - 4; x += 16) for (const z of [0, 15]) { m.set(x, h - 2, z, C.amber); m.set(x + 1, h - 3, z, C.amber); m.set(x, h - 4, z, C.amber); }
      if (!p.bare) m.box(Math.round(motorAt(p) + L / 2) - 1, h - 6, 4, 6, 1, 8, C.blue); straightRails(m, p);
      return [g('fix', m, -L / 2, 0, -8)].concat(straightLegs(p, h - 6));
    },
    rollers: (p) => ROLL(p.len),
  },
  lejto: {
    name: 'Döntött pálya', cat: 'Anyagmozgatás', prefix: 'Dontott', desc: 'Emelkedő vagy lejtő hajtott pálya két különböző magasság között. A Fut jelre a nyíl irányába viszi a darabokat.',
    params: [sel('kind', 'Kivitel', 'szalag', { szalag: 'Szállítószalag', gorgos: 'Görgős pálya' }), num('len', 'Vízszintes hossz', 4, 1, 12, 0.25, 'cella'), Object.assign({}, LEVEL, { label: 'Magasság a pálya elején' }),
      num('rise', 'Emelkedés a végéig (negatív: lejt)', 16, -74, 74, 1, 'voxel'), num('speed', 'Sebesség', 1, 0.2, 3, 0.1, 'cella/s'), ...MOTOR('eleje'), RAIL('nincs'), LEGS],
    // a túl meredek pályán a darab felborulna vagy megcsúszna: a görgősor laposabb lehet csak, mint a szalag
    fix: (p) => { const m = Math.floor(p.len * 16 * SLOPE_MAX[p.kind]); p.rise = Math.max(-m, 6 - p.h, Math.min(m, MAX_LEVEL - p.h, p.rise)); },
    info: (p) => `Dőlésszög: ${Math.round(Math.atan(Math.abs(p.rise) / (p.len * 16)) * 180 / Math.PI)}°. A végéhez csatlakozó pálya munkamagassága: ${p.h + p.rise} voxel. Ezen a hosszon legfeljebb ${Math.floor(p.len * 16 * SLOPE_MAX[p.kind])} voxel szintkülönbség lehet. A magas, keskeny darab meredek vagy gyors pályán felborulhat.`,
    signals: () => [Q('Fut', 'Pálya fut'), Q('Vissza', 'Haladási irány vissza', { opt: true, hint: 'A Fut jellel együtt a pálya visszafelé visz.' })],
    size: (p) => [p.len, 1],
    // a pályatest vízszintesen épül, és a hossza mentén magasságban eltolva kerül a helyére, így a két vége függőleges marad és hézag nélkül csatlakozik
    shear: (p) => p.rise / (p.len * 16),
    build: (p) => {
      const under = p.h - (p.kind === 'szalag' ? 5 : 6), k = ELEMENTS.lejto.shear(p), yAt = (x) => Math.max(1, Math.ceil(under + k * (x + 1)));
      return ELEMENTS[p.kind].build(Object.assign({}, p, { legs: 'nincs' })).map((q) => Object.assign(q, { shear: true })).concat(straightLegs(p, Math.max(1, under, under + p.rise), yAt));
    },
    belt: (p) => (p.kind === 'szalag' ? { len: p.len, y: p.h } : null),
    rollers: (p) => (p.kind === 'gorgos' ? ROLL(p.len).map((r) => Object.assign(r, { y: p.rise / 2 + ELEMENTS.lejto.shear(p) * r.x })) : null),
  },
  iv: {
    name: 'Görgős ív', cat: 'Anyagmozgatás', prefix: 'Iv', desc: 'Hajtott, 90°-os íves görgőspálya. A darab a kanyarban a pályával együtt fordul.',
    params: [sel('turn', 'Kanyar iránya', 'jobb', { jobb: 'Jobbra', bal: 'Balra' }), sel('r', 'Sugár a pálya közepén', '1', { 1: '1 cella', 1.5: '1,5 cella', 2: '2 cella' }), num('speed', 'Sebesség a pálya közepén', 1, 0.2, 2.5, 0.1, 'cella/s'), LEVEL, RAIL('ket'), LEGS],
    signals: () => [Q('Fut', 'Görgők futnak'), Q('Vissza', 'Forgásirány vissza', { opt: true, hint: 'A Fut jellel együtt a pálya visszafelé visz.' })],
    size: (p) => [+p.r + 0.5, +p.r + 0.5],
    build: (p) => {
      const c = curve(p), S = Math.round(c.s * 32), h = p.h, ro = S, ri = S - 16, m = new Vox(S, h + 3, S), [b, j] = rails(p), out = c.k > 0 ? b : j, inn = c.k > 0 ? j : b;
      for (let k = 0; k < S; k++) for (let i = 0; i < S; i++) {
        const z = c.k > 0 ? S - 1 - k : k, r = Math.hypot(i + 0.5, z + 0.5), fi = Math.atan2(i + 0.5, z + 0.5) * (r - 0.5);
        if (r > ro || r < ri) continue;
        const eO = r > ro - 1.2, eI = r < ri + 1.2;
        if (!eO && !eI) { m.set(i, h - 6, k, C.dark); continue; }
        m.box(i, h - 5, k, 1, 4, 1, C.frame);
        if ((eO && out) || (eI && inn)) { m.box(i, h + 1, k, 1, 2, 1, C.yellow, 0.03); if (Math.floor(fi) % 6 === 2) m.box(i, h - 1, k, 1, 2, 1, C.steel); }
      }
      // iránynyíl a pálya belépő végén
      const zo = c.k > 0 ? 0 : S - 1; m.set(3, h - 2, zo, C.amber); m.set(4, h - 3, zo, C.amber); m.set(3, h - 4, zo, C.amber);
      const gs = [g('fix', m, -S / 2, 0, -S / 2)];
      if (p.legs !== 'nincs') {
        const bak = p.legs === 'bak', y = bak ? h - 4 : h - 6, l = new Vox(S + 6, y, S + 6);
        for (const fi of [0.16, Math.PI / 4, Math.PI / 2 - 0.16]) for (const r of bak ? [c.R + 0.62, c.R - 0.62] : [c.R + 0.36, c.R - 0.36]) {
          if (bak && r < 0.45 && Math.abs(fi - Math.PI / 4) > 0.1) continue;      // a szűk ív belső oldalán egy láb is elég
          const q = c.at(r, fi), x = Math.round((q.x + c.s) * 16) + 2, z = Math.round((q.z + c.s) * 16) + 2; l.box(x, 0, z, 2, y, 2, C.leg).box(x - 1, 0, z - 1, 4, 1, 4, C.dark);
        }
        gs.push(g('labak', l, -S / 2 - 3, 0, -S / 2 - 3));
      }
      return gs;
    },
    rollers: (p) => { const c = curve(p), n = Math.round(c.R * Math.PI / 2 * 4); return Array.from({ length: n }, (_, i) => { const q = c.at(c.R, (i + 0.5) / n * Math.PI / 2); return { x: q.x * 16, z: q.z * 16, len: 14, yaw: q.yaw, thin: c.R < 1.2 }; }); },
  },
  fordito: {
    name: 'Fordítóasztal', cat: 'Anyagmozgatás', prefix: 'Fordito', desc: 'Forgatható görgősor: a darabot 90°-kal elfordítja, így egyenesen vagy oldalra adható tovább. A Fordul jel alatt elfordul, elvételekor visszaáll.',
    params: [sel('turn', 'Fordulás iránya', 'jobb', { jobb: 'Jobbra 90°', bal: 'Balra 90°' }), num('tout', 'Fordulási idő', 1.5, 0.3, 10, 0.1, 's'), num('speed', 'Görgők sebessége', 1, 0.2, 3, 0.1, 'cella/s'), LEVEL],
    signals: () => [Q('Fut', 'Görgők futnak'), Q('Vissza', 'Görgők vissza', { opt: true, hint: 'A Fut jellel együtt a görgők visszafelé visznek.' }), Q('Fordul', 'Asztal elfordítása'),
      I('Alap', 'Alaphelyzetben', { opt: true }), I('Elfordulva', '90°-ra elfordulva', { opt: true }), I('Darab', 'Darab az asztalon', { opt: true, hint: 'Az asztallal együtt forduló érzékelő: akkor jelez, amikor a darab középre ér.' })],
    size: () => [1.5, 1.5], carrier: 'fordul',
    build: (p) => {
      const h = p.h, m = new Vox(24, h, 24), r = new Vox(24, h, 24);
      for (const x of [1, 21]) for (const z of [1, 21]) leg(m, x, z, h - 3);
      if (h > 9) { m.cyl('y', 12, 12, 5, 0, h - 7, C.frame).cyl('y', 12, 12, 7, 0, 1, C.dark); if (!p.bare) m.box(17, 1, 9, 4, Math.min(5, h - 8), 6, C.blue); }
      if (p.bare) { const y = Math.max(3, h - 9), t = h > 9 ? h - 6 : h - 2; m.box(1, y - 3, 21, 22, t - y + 3, 2, C.frame); }      // a két első lábat összekötő tartó: ezen ülnek a motorok és a csatlakozók
      for (let x = 0; x < 24; x++) for (let z = 0; z < 24; z++) if (Math.hypot(x + 0.5 - 12, z + 0.5 - 12) > 12.4) m.box(x, h - 3, z, 1, 1, 1, C.yellow);
      r.cyl('y', 12, 12, 12, h - 6, 1, C.dark);
      for (const z of [4, 19]) r.box(3, h - 5, z, 18, 4, 1, C.frame);
      for (const z of [4, 19]) { r.set(12, h - 2, z, C.amber); r.set(13, h - 3, z, C.amber); r.set(12, h - 4, z, C.amber); }
      return [g('fix', m, -12, 0, -12), g('asztal', r, -12, 0, -12, { carry: true })];
    },
    rollers: () => [-10, -6, -2, 2, 6, 10].map((x) => ({ x, z: 0, len: Math.abs(x) === 10 ? 8 : 14, yaw: 0 })),
  },
  emelo: {
    name: 'Emelő', cat: 'Anyagmozgatás', prefix: 'Emelo', desc: 'Görgős kocsi két vagy három szint között. A Fel és a Le jel alatt mozog, nélkülük megáll; a szinteket érzékelő jelzi. Bármelyik végén és bármelyik szinten csatlakozhat hozzá pálya.',
    params: [num('len', 'Kocsi hossza', 1, 1, 3, 1, 'cella'), Object.assign({}, LEVEL, { label: 'Alsó szint magassága' }), num('up', 'Felső szint az alsó fölött', 24, 12, 64, 1, 'voxel'),
      sel('levels', 'Szintek', '3', { 2: 'Kettő: alsó és felső', 3: 'Három: alsó, középső, felső' }), num('mid', 'Középső szint az alsó fölött', 12, 4, 60, 1, 'voxel', (p) => p.levels === '3'),
      num('lift', 'Emelési sebesség', 1, 0.2, 1.5, 0.1, 'cella/s'), num('speed', 'Görgők sebessége', 1, 0.2, 3, 0.1, 'cella/s')],
    signals: (p) => [Q('Fel', 'Emelés'), Q('Le', 'Süllyesztés'), Q('Fut', 'Görgők futnak'), Q('Vissza', 'Görgők vissza', { opt: true, hint: 'A Fut jellel együtt a görgők visszafelé visznek.' }), I('Lent', 'Alsó szinten')]
      .concat(p.levels === '3' ? [I('Kozep', 'Középső szinten')] : [], [I('Fent', 'Felső szinten'), I('Darab', 'Darab a kocsin', { opt: true, hint: 'A kocsival együtt mozgó érzékelő: akkor jelez, amikor a darab középre ér.' })]),
    size: (p) => [p.len, 1.5], carrier: 'emel',
    fix: (p) => { p.mid = Math.min(p.mid, p.up - 4); },
    info: (p) => 'A csatlakozó pályák munkamagassága: ' + [p.h].concat(p.levels === '3' ? [p.h + p.mid] : [], [p.h + p.up]).join(', ') + ' voxel.',
    build: (p) => {
      const L = p.len * 16, h = p.h, H = h + p.up + 14, m = new Vox(8, H + 4, 24), k = new Vox(L, 9, 16);
      for (const z of [0, 21]) { m.box(1, 0, z, 6, H, 1, C.frame).box(1, 0, z + 2, 6, H, 1, C.frame).box(2, 0, z + 1, 4, H, 1, C.dark).box(0, 0, z, 8, 1, 3, C.dark); for (let y = 6; y < H; y += 8) m.box(1, y, z ? 23 : 0, 6, 1, 1, C.amber); }
      m.box(1, H, 0, 6, 2, 24, C.frame); if (!p.bare) m.box(1, H, 8, 6, 4, 8, C.blue);
      // szintjelölők az oszlopon
      for (const y of [h].concat(p.levels === '3' ? [h + p.mid] : [], [h + p.up])) for (const z of [0, 23]) m.box(1, y - 1, z, 6, 2, 1, C.yellow, 0);
      k.box(0, 0, 1, L, 1, 14, C.dark);
      for (const z of [0, 15]) { k.box(0, 0, z, L, 5, 1, C.orange).box(0, 7, z, L, 2, 1, C.orange); for (const x of [0, L - 1]) k.box(x, 5, z, 1, 2, 1, C.orange); }
      return [g('fix', m, -4, 0, -12), g('kocsi', k, -L / 2, h - 6, -8, { carry: true })];
    },
    rollers: (p) => ROLL(p.len),
  },
  csuszda: {
    name: 'Csúszda', cat: 'Anyagmozgatás', prefix: 'Csuszda', desc: 'Lejtős pálya, hajtás nélkül. A munkamagasság a felső vége.', passive: true,
    params: [num('len', 'Hossz', 2, 1, 4, 0.5, 'cella'), num('drop', 'Lejtés', 9, 3, 30, 1, 'voxel'), LEVEL],
    signals: () => [], size: (p) => [p.len, 1],
    slope: (p) => { const L = p.len * 16, dr = Math.min(p.drop, p.h - 3); return { L, dr, a: Math.atan2(dr, L), S: Math.hypot(L, dr) }; },
    build: (p) => {
      const { L, dr, a, S } = ELEMENTS.csuszda.slope(p), n = Math.round(S), t = new Vox(n, 5, 16);
      t.box(0, 0, 0, n, 1, 16, C.steel, 0.05).box(0, 1, 0, n, 4, 1, C.yellow).box(0, 1, 15, n, 4, 1, C.yellow);
      const legs = new Vox(L, p.h, 16);
      for (const x of [4, L - 6]) { const y = Math.max(1, Math.floor(p.h - 3 - dr * (x + 2) / L)); leg(legs, x, 1, y); leg(legs, x, 13, y); }
      return [g('fix', legs, -L / 2, 0, -8), g('talca', t, 0, 0, -8, { tilt: { angle: -a, x: -L / 2, y: p.h - 2 } })];
    },
  },
  asztal: {
    name: 'Asztal', cat: 'Anyagmozgatás', prefix: 'Asztal', desc: 'Álló munkafelület a szalag magasságában.', passive: true,
    params: [num('len', 'Hossz', 1, 1, 6, 1, 'cella'), num('wid', 'Szélesség', 1, 1, 4, 1, 'cella'), LEVEL],
    signals: () => [], size: (p) => [p.len, p.wid],
    build: (p) => {
      const L = p.len * 16, W = p.wid * 16, m = new Vox(L, p.h, W);
      m.box(0, p.h - 2, 0, L, 2, W, C.wood);
      for (let z = 3; z < W; z += 4) m.box(0, p.h - 1, z, L, 1, 1, C.wood2);
      for (const x of [2, L - 4]) for (const z of [2, W - 4]) leg(m, x, z, p.h - 2);
      return [g('fix', m, -L / 2, 0, -W / 2)];
    },
  },
  utkozo: {
    name: 'Ütköző', cat: 'Anyagmozgatás', prefix: 'Utkozo', desc: 'Álló lap a pálya végén: a darab nekifut és mindig ugyanott áll meg. A robot így pontosan tudja felvenni.', passive: true,
    params: [num('hgt', 'Lap magassága', 5, 2, 16, 1, 'voxel'), LEVEL], signals: () => [], size: () => [0.125, 1],
    // a homloklapja az elem közepén van, így a pálya végéhez illeszthető
    build: (p) => { const H = p.h + p.hgt, m = new Vox(2, H, 16); for (const z of [1, 13]) m.box(0, 0, z, 2, p.h, 2, C.leg); m.box(0, p.h - 2, 0, 2, 2, 16, C.frame); for (let z = 0; z < 16; z++) for (let y = p.h; y < H; y++) m.box(0, y, z, 2, 1, 1, ((z + y) >> 2) & 1 ? C.yellow : C.black); return [g('fix', m, 0, 0, -8)]; },
  },
  adagolo: {
    name: 'Darabadagoló', cat: 'Darabok', prefix: 'Adagolo', desc: 'A szalag fölé állítható tár: az Adagol jel alatt a megadott időközönként ejt egy darabot. A darabokat te állítod össze.',
    params: [{ key: 'items', label: 'Darabok', kind: 'parts', def: partsOf('kicsi', 'magas', 'fem') }, sel('order', 'Sorrend', 'veletlen', { veletlen: 'Véletlenszerű, az arányok szerint', sor: 'Sorban, az arányok szerint' }), num('ival', 'Időköz', 3, 0.5, 20, 0.5, 's'),
      sel('mode', 'Vezérlés', 'plc', { plc: 'Jelre adagol', auto: 'Folyamatosan (jel nélkül)' }), LEVEL],
    signals: (p) => (p.mode === 'auto' ? [] : [Q('Adagol', 'Adagolás')]),
    // a tár a legnagyobb darabhoz igazodik: nyílás (w × d) és szabad magasság a szalag fölött
    bin: (p) => { const e = (v) => Math.max(10, 2 * Math.ceil(v / 2) + 2), mx = (k) => Math.max(...p.items.map((q) => q[k])); return { w: e(mx('w')), d: e(mx('d')), y: Math.max(15, mx('h') + 2) }; },
    size: (p) => [(ELEMENTS.adagolo.bin(p).w + 4) / 16, 1.5],
    build: (p) => {
      const b = ELEMENTS.adagolo.bin(p), X = b.w + 4, D = b.d + 4, z0 = 12 - D / 2, y = p.h + b.y, m = new Vox(X, y + 15, 24);
      for (const x of [1, X - 3]) for (const z of [0, 22]) m.box(x, 0, z, 2, y, 2, C.leg).box(x - 1, 0, z, 4, 1, 2, C.dark);
      m.box(0, y, 0, X, 2, 24, C.frame).box(2, y, z0 + 2, b.w, 2, b.d, null);
      m.box(0, y + 2, z0, X, 11, D, C.orange).box(2, y + 2, z0 + 2, b.w, 11, b.d, null);
      m.box(0, y + 11, z0, X, 2, D, C.dark).box(2, y + 11, z0 + 2, b.w, 2, b.d, null);
      return [g('fix', m, -X / 2, 0, -12), g('led', cube(3, 2, 1, C.green, 0), -1, y + 6, D / 2, { glow: C.green })];
    },
  },
  lada: {
    name: 'Gyűjtőláda', cat: 'Darabok', prefix: 'Lada', desc: 'Összegyűjti és megszámolja a beleeső darabokat.', passive: true,
    params: [num('size', 'Méret', 1.5, 1, 3, 0.5, 'cella'), num('wall', 'Falmagasság', 8, 3, 20, 1, 'voxel'), num('empty', 'Ürítés ennyi idő után (0 = soha)', 4, 0, 60, 1, 's')],
    signals: () => [], size: (p) => [p.size, p.size],
    build: (p) => {
      const S = p.size * 16, H = p.wall, m = new Vox(S, H, S);
      m.box(0, 0, 0, S, H, S, C.wood).box(1, 1, 1, S - 2, H - 1, S - 2, null);
      for (let y = 2; y < H; y += 3) for (let i = 0; i < S; i++) { m.set(i, y, 0, C.wood2); m.set(i, y, S - 1, C.wood2); m.set(0, y, i, C.wood2); m.set(S - 1, y, i, C.wood2); }
      for (const x of [0, S - 2]) for (const z of [0, S - 1]) m.box(x, 0, z, 2, H, 1, C.leg);
      return [g('fix', m, -S / 2, 0, -S / 2)];
    },
    sign: (p) => ({ x: p.size / 2 + 0.01, y: p.wall / 32, z: 0 }),
  },
  henger: {
    name: 'Munkahenger', cat: 'Beavatkozók', prefix: 'Henger', desc: 'Pneumatikus henger tolólappal, vízszintesen, ferdén vagy függőlegesen. Egyoldali működésűnél rugó húzza vissza, kétoldalinál (5/2-es bistabil szelep) külön jel kell a visszahúzáshoz.',
    params: [sel('kind', 'Működés', 'egy', { egy: 'Egyoldali (rugós visszatérítés)', ket: 'Kétoldali (5/2 bistabil szelep)' }), num('stroke', 'Löket', 1, 0.25, 2, 0.25, 'cella'), num('szog', 'Állás (90 = fel, -90 = le)', 0, -90, 90, 15, 'fok'), num('tout', 'Löketidő', 0.5, 0.1, 5, 0.1, 's'), LEVEL],
    // álló hengernél a munkamagasság a henger elejéé: legalább akkora, hogy se a hátulja, se a kitolt lap ne érjen a padlóba
    fix: (p) => { const a = p.szog * Math.PI / 180, s = Math.sin(a), low = Math.min((-p.stroke * 16 - 5) * s, (p.stroke * 16 + 3) * s) - 4 * Math.cos(a); if (p.szog) p.h = Math.min(MAX_LEVEL, Math.max(p.h, Math.ceil(-low - 4) + 1)); },
    signals: (p) => [Q('Ki', 'Kitolás')].concat(p.kind === 'ket' ? [Q('Be', 'Visszahúzás')] : [])
      .concat([I('Hatul', 'Hátsó véghelyzet', { opt: true }), I('Elol', 'Első véghelyzet')]),
    size: (p) => (p.szog ? [(cylBox(p)[1] - cylBox(p)[0]) / 16, 1.75] : [p.stroke + 0.5, 0.5]),
    // a behúzott tolólap homloklapja +8 voxelnél van; a henger hátrafelé nyúlik a löket szerint
    offset: (p) => (p.szog ? (cylBox(p)[0] + cylBox(p)[1]) / 32 : (8 - (p.stroke * 16 + 8) / 2) / 16),
    // a henger egy pontja (vízszintes állásban megadva) és egy iránya a beállított állásban; a forgáspont a henger eleje
    turn: (p, [x, y, z]) => { const a = p.szog * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), v = y - p.h - 4.5; return [CYL_X + (x - CYL_X) * c - v * s, p.h + 4.5 + (x - CYL_X) * s + v * c, z]; },
    build: (p) => {
      const S = p.stroke * 16, h = p.h, L = S + 5, m = new Vox(L, 10, 8), leg = [];
      m.cyl('x', 4.5, 4, 2.6, 0, L, C.light, 0.04);
      m.box(0, 1, 1, 2, 7, 6, C.dark).box(L - 2, 1, 1, 2, 7, 6, C.dark);
      m.box(0, 0, 1, L, 1, 6, C.frame);
      if (!p.bare) m.box(Math.floor(L / 2) - 2, 7, 2, 5, 3, 4, C.blue);
      const rod = new Vox(S + 3, 2, 2).box(0, 0, 0, S + 3, 2, 2, 0xc9d2d8, 0.03);
      const plate = new Vox(3, 8, 8).box(0, 0, 0, 1, 8, 8, C.dark).box(1, 0, 0, 2, 8, 8, C.amber);
      if (!p.szog) { const v = new Vox(L, h, 8); for (const x of [1, L - 3]) v.box(x, 0, 3, 2, h, 2, C.leg).box(x - 1, 0, 1, 4, 1, 6, C.dark); leg.push(g('lab', v, -S, 0, -4)); }
      else {
        // oldalsó oszlop konzollal: a henger alatt és fölött szabad marad az út
        const [cx, cy] = ELEMENTS.henger.turn(p, [CYL_X - L / 2, h + 4.5, 0]), x = Math.round(cx), y = Math.round(cy), v = new Vox(6, y + 2, 12); v.box(0, 0, 0, 6, 1, 4, C.dark).box(1, 1, 0, 3, y + 1, 3, C.leg).box(1, y - 2, 3, 3, 3, 9, C.frame); leg.push(g('lab', v, x - 3, 0, -14));
      }
      const at = (name, vox, x, y, z, o) => { if (!p.szog) return g(name, vox, x, y, z, o); const q = ELEMENTS.henger.turn(p, [x, y, z]); return g(name, vox, q[0], q[1], z, Object.assign({ tilt: { angle: p.szog * Math.PI / 180, x: q[0], y: q[1] } }, o)); };
      return [...leg, at('fix', m, -S, h, -4), at('rud', rod, 5 - S - 3, h + 4, -1, { move: 'x' }), at('lap', plate, 5, h + 1, -4, { move: 'x' }),
        at('ledHatul', cube(1, 1, 1, C.yellow, 0), 1 - S, h + 8, 3, { glow: C.yellow }), at('ledElol', cube(1, 1, 1, C.yellow, 0), 3, h + 8, 3, { glow: C.yellow }),
        at('ledSzelep', cube(1, 1, 1, C.green, 0), Math.floor(L / 2) - S, h + 10, 0, { glow: C.green })].filter((q) => !p.bare || !/^led/.test(q.name));
    },
  },
  kapu: {
    name: 'Megállító kapu', cat: 'Beavatkozók', prefix: 'Kapu', desc: 'A szalag fölötti lap a Zar jelre leereszkedik és feltartja a darabokat.',
    params: [num('tout', 'Mozgásidő', 0.3, 0.1, 3, 0.1, 's'), LEVEL],
    signals: () => [Q('Zar', 'Kapu zár'), I('Zarva', 'Kapu zárva', { opt: true })], size: () => [0.375, 1.5],
    build: (p) => {
      const h = p.h, m = new Vox(6, h + 32, 24);
      for (const z of [0, 22]) m.box(2, 0, z, 2, h + 30, 2, C.leg).box(1, 0, z, 4, 1, 2, C.dark);
      m.box(1, h + 28, 0, 4, 3, 24, C.frame); if (!p.bare) m.box(1, h + 28, 9, 4, 4, 6, C.blue);
      const b = new Vox(2, 12, 16);
      for (let z = 0; z < 16; z++) for (let y = 0; y < 12; y++) for (let x = 0; x < 2; x++) b.set(x, y, z, ((z + y) >> 2) & 1 ? C.yellow : C.black);
      return [g('fix', m, -3, 0, -12), g('lap', b, -1, h + 16, -8, { move: 'y' }), g('led', cube(1, 1, 3, C.yellow, 0), 2, h + 29, -1, { glow: C.yellow })];
    },
  },
  scara: {
    name: 'SCARA robot', cat: 'Beavatkozók', prefix: 'Robot', desc: 'Kétkarú felvevő és lerakó robot vákuumos megfogóval, akár különböző magasságú szalagok között is. A betanított pontok fölé a saját jelükre áll, a Le jelre leereszkedik, a Fog jelre felveszi a darabot. Két fél dobozt össze is rak: a fedél a helyén bepattan.',
    params: [{ key: 'points', label: 'Pontok', kind: 'points', def: normalizePoints() }, num('reach', 'Kinyúlás', 2.5, 1.5, 4, 0.25, 'cella'), num('lift', 'Z-löket a legmagasabb pont fölött', 20, 10, 40, 1, 'voxel'), sel('hand', 'Kar állása', 'jobb', { jobb: 'Jobbkezes', bal: 'Balkezes' }),
      num('speed', 'Csuklósebesség', 180, 30, 360, 10, '°/s'), num('zspeed', 'Emelési sebesség', 2, 0.5, 5, 0.1, 'cella/s'), LEVEL],
    signals: (p) => p.points.map((q) => Q('P' + q.n, `Menj ide: ${q.n}. ${q.name}`)).concat([Q('Le', 'Süllyesztés'), Q('Fog', 'Megfogó (vákuum)')], p.points.map((q) => I('Ott' + q.n, `Ott áll: ${q.n}. ${q.name}`)),
      [I('Fent', 'Z-tengely fent'), I('Lent', 'Z-tengely lent', { hint: 'Akkor is 1, ha a szerszám vagy a megfogott darab felfeküdt valamire.' }), I('Fogva', 'Darab megfogva'), I('Hiba', 'Robothiba', { opt: true, hint: 'Ütközne, nem éri el a pontot, vagy egyszerre több célpont kap jelet.' })]),
    size: () => [1, 1],
    info: (p) => { const bad = p.points.map((q) => [q, why(p, q)]).filter(([, w]) => w), f = (v) => v.toFixed(2).replace('.', ',').replace(/,?0+$/, ''); return (bad.length ? 'Nem elérhető: ' + bad.map(([q, w]) => `${q.n}. ${q.name} (${w})`).join(', ') + '. ' : '') + `Az oszloptól ${f(minReach(p))} és ${f(p.reach)} cella között dolgozik. A felhúzott szerszám alja ${topOf(p)} voxel magasan jár, a karok ${topOf(p) + ARM.low} voxel fölött: ennél magasabb elem fölött nem visz át. Vízszintesen csak felhúzott Z-tengellyel indul. Süllyedéskor magától megáll, ha felfekszik valamire, legkésőbb a pont magasságában.`; },
    build: (p) => {
      const L = p.reach * 8, y0 = topOf(p), S = strokeOf(p), top = y0 + ARM.low, m = new Vox(16, top, 16), a = new Vox(L + 8, ARM.lowH, 8), b = new Vox(L + 8, 11, 8), t = new Vox(4, S + 20, 4);
      m.box(1, 0, 1, 14, 2, 14, C.dark).box(3, 2, 3, 10, Math.max(1, top - 8), 10, C.light, 0.03).cyl('y', 8, 8, 4.2, top - 6, 6, C.dark).box(3, Math.min(10, top - 10), 3, 10, 2, 10, C.orange);
      for (const x of [1, 14]) for (const z of [1, 14]) m.set(x, 2, z, C.steel);
      a.cyl('y', 4, 4, 4, 0, ARM.lowH, C.orange, 0.04).cyl('y', L + 4, 4, 4, 0, ARM.lowH, C.orange, 0.04).box(4, 0, 1, L, ARM.lowH, 6, C.orange, 0.04).box(8, ARM.lowH - 1, 3, L - 8, 1, 2, C.dark);
      b.cyl('y', 4, 4, 4, 0, ARM.upH, C.light, 0.03).cyl('y', L + 4, 4, 4, 0, ARM.upH, C.light, 0.03).box(4, 0, 1, L, ARM.upH, 6, C.light, 0.03).box(2, ARM.upH, 1, Math.max(4, L - 4), 5, 6, C.light, 0.03).box(2, ARM.upH + 5, 2, Math.max(4, L - 4), 1, 4, C.orange, 0.03);
      t.box(1, 3, 1, 2, S + 17, 2, C.steel, 0.04).box(1, S + 19, 1, 2, 1, 2, C.dark); if (!(p.bare && p.bare.fej)) t.box(0, 2, 0, 4, 1, 4, C.blue).box(1, 1, 1, 2, 1, 2, C.dark).box(0, 0, 0, 4, 1, 4, C.black);
      // arm: 1 = az oszlopon forduló alsó kar, 2 = a végén a felső, 3 = az orsó a megfogóval
      return [g('fix', m, -8, 0, -8), g('kar1', a, -4, top, -4, { arm: 1 }), g('kar2', b, -4, y0 + ARM.up, -4, { arm: 2 }), g('orso', t, -2, y0, -2, { arm: 3 }),
        g('ledFog', cube(2, 2, 1, C.green, 0), L - 1, y0 + ARM.up + 1, 4, { arm: 2, glow: C.green }), g('ledHiba', cube(1, 2, 4, C.red, 0), 5, Math.max(4, top - 12), -2, { glow: C.red })];
    },
  },
  optikai: {
    name: 'Optikai érzékelő', cat: 'Érzékelők', prefix: 'Optikai', desc: 'Fénysugaras érzékelő: jelez, ha tárgy van a hatótávon belül. Magasabbra állítva csak a magas darabot látja. Állhat állványon, vagy karon fölülről is nézheti a pályát.',
    params: [...HOLD, num('off', 'Sugár a munkamagasság fölött', 4, 1, 30, 1, 'voxel', notTop), num('range', 'Hatótáv', 1, 0.25, 6, 0.25, 'cella', notTop), ...TOPS, MIN, ARM_LEN(isTop), sel('contact', 'Kimenet', 'NO', { NO: 'Záró (NO): tárgynál 1', NC: 'Nyitó (NC): tárgynál 0' }), LEVEL],
    fix: lowest, signals: () => [I('Jel', 'Tárgy érzékelve')], size: () => [0.25, 0.25], ray: { metal: false, color: 0xff3a2a },
    build: (p) => sensor(p, C.dark, C.red),
  },
  induktiv: {
    name: 'Induktív érzékelő', cat: 'Érzékelők', prefix: 'Induktiv', desc: 'Csak a fém darabot érzékeli, közelről. Állhat állványon, vagy karon fölülről is nézheti a pályát.',
    params: [...HOLD, num('off', 'Érzékelés a munkamagasság fölött', 4, 1, 30, 1, 'voxel', notTop), num('range', 'Hatótáv', 0.5, 0.25, 1, 0.25, 'cella', notTop), ...TOPS, MIN, ARM_LEN(isTop), sel('contact', 'Kimenet', 'NO', { NO: 'Záró (NO): fémnél 1', NC: 'Nyitó (NC): fémnél 0' }), LEVEL],
    fix: lowest, signals: () => [I('Jel', 'Fém érzékelve')], size: () => [0.25, 0.25], ray: { metal: true, color: 0x39a0ff },
    build: (p) => sensor(p, C.steel, C.blue),
  },
  szin: {
    name: 'Színérzékelő', cat: 'Érzékelők', prefix: 'Szin', desc: 'Több digitális kimenetű színérzékelő: minden kimenethez egy színt tanítasz be. A kimenet akkor 1, ha a sugárban lévő darab színe a tűrésen belül van.',
    params: [{ key: 'colors', label: 'Színek', kind: 'colors', def: normalizeColors() }, ...HOLD,
      num('off', 'Sugár a munkamagasság fölött', 4, 1, 30, 1, 'voxel', notTop), num('range', 'Hatótáv', 1, 0.25, 2, 0.25, 'cella', notTop),
      ...TOPS, ARM_LEN(isTop), LEVEL],
    signals: (p) => p.colors.map((c) => I('Szin' + c.n, `${c.n}. kimenet: ${c.name}`)).concat([I('Targy', 'Tárgy a sugárban', { opt: true, hint: 'Bármilyen színű tárgynál 1. Ezzel az ismeretlen szín is észrevehető.' })]),
    size: () => [0.25, 0.25], ray: { color: 0xf4f6f0 },
    build: (p) => sensor(p, C.light, C.black).map((q) => (q.name === 'led' ? Object.assign(q, { vox: cube(2, 1, 2, C.white, 0) }) : q)),
  },
  gomb: {
    name: 'Nyomógomb', cat: 'Kezelés és jelzés', prefix: 'Gomb', desc: 'Addig jelez, amíg nyomva tartod. A leállító gomb az iparban nyitó (NC) érintkezős.',
    params: [sel('color', 'Szín', 'green', { green: 'Zöld', red: 'Piros', blue: 'Kék', yellow: 'Sárga', white: 'Fehér' }), sel('contact', 'Érintkező', 'NO', { NO: 'Záró (NO)', NC: 'Nyitó (NC)' }), SLIM],
    signals: () => [I('Jel', 'Gomb')], size: () => [0.5, 0.5], press: 'hold',
    build: (p) => (p.karcsu === 'igen' ? [...desk(), g('sapka', new Vox(1, 2, 2).box(0, 0, 0, 1, 2, 2, C[p.color], 0.02), 2, 15, -1, { glow: C[p.color], move: 'x', dim: 0.12 })] : [g('fix', post(C.frame), -4, 0, -4), g('sapka', new Vox(2, 4, 4).cyl('x', 2, 2, 2, 0, 2, C[p.color], 0), 3, 17, -2, { glow: C[p.color], move: 'x', dim: 0.12 })]),
  },
  kapcsolo: {
    name: 'Kapcsoló', cat: 'Kezelés és jelzés', prefix: 'Kapcsolo', desc: 'Kétállású választókapcsoló, a helyzetét megtartja.',
    params: [sel('contact', 'Érintkező', 'NO', { NO: 'Záró (NO)', NC: 'Nyitó (NC)' }), SLIM],
    signals: () => [I('Jel', 'Kapcsoló')], size: () => [0.5, 0.5], press: 'toggle',
    build: (p) => (p.karcsu === 'igen' ? [...desk(), g('kar', new Vox(1, 1, 2).box(0, 0, 0, 1, 1, 2, C.black), 2, 15, -2, { move: 'z' })] : [g('fix', post(C.frame), -4, 0, -4), g('kar', new Vox(2, 2, 4).box(0, 0, 0, 2, 2, 4, C.black), 3, 18, -4, { move: 'z' })]),
  },
  vesz: {
    name: 'Vészleállító', cat: 'Kezelés és jelzés', prefix: 'Vesz', desc: 'Reteszelődő gombafejű gomb, nyitó (NC) érintkezővel: megnyomva 0. Újabb kattintás oldja ki.',
    params: [SLIM], signals: () => [I('Ok', 'Vészkör zárt')], size: () => [0.5, 0.5], press: 'toggle', nc: true,
    build: (p) => (p.karcsu === 'igen' ? [...desk(C.yellow), g('sapka', new Vox(2, 4, 4).box(0, 1, 1, 1, 2, 2, C.dark).box(1, 0, 0, 1, 4, 4, C.red, 0.03).box(1, 0, 0, 1, 1, 1, null).box(1, 3, 0, 1, 1, 1, null).box(1, 0, 3, 1, 1, 1, null).box(1, 3, 3, 1, 1, 1, null), 2, 14, -2, { glow: C.red, move: 'x', dim: 0.1 })] : [g('fix', post(C.yellow), -4, 0, -4), g('sapka', new Vox(3, 6, 6).cyl('x', 3, 3, 1.6, 0, 1, C.dark, 0).cyl('x', 3, 3, 3, 1, 2, C.red, 0.03), 3, 16, -3, { glow: C.red, move: 'x', dim: 0.1 })]),
  },
  oszlop: {
    name: 'Jelzőoszlop', cat: 'Kezelés és jelzés', prefix: 'Jelzo', desc: 'Jelzőlámpa egytől öt lámpáig, szabadon választott színekkel. Minden lámpának saját jele van.',
    params: [num('hgt', 'Magasság', 24, 8, 64, 2, 'voxel'), ...lampParams('select')],
    // szín- vagy darabszámváltáskor a lámpák a helyük szerint tartják meg a címüket (ui.js, setParam)
    signals: (p) => lampsOf(p).map((l) => Q(l.key, l.label.replace(/^\S+/, '$& lámpa'))), size: () => [0.375, 0.375], byPlace: true,
    build: (p) => {
      const H = p.hgt, L = lampsOf(p), m = new Vox(6, H + 5 * L.length + 1, 6);
      m.box(0, 0, 0, 6, 1, 6, C.dark).box(2, 1, 2, 2, H - 1, 2, C.steel);
      for (let i = 0; i <= L.length; i++) m.cyl('y', 3, 3, 3, H + 5 * i, 1, C.dark);
      return [g('fix', m, -3, 0, -3)].concat(L.map((l, i) => g(l.key, new Vox(6, 4, 6).cyl('y', 3, 3, 2.9, 0, 4, C[l.color], 0.02), -3, H + 1 + 5 * i, -3, { glow: C[l.color], lamp: true })));
    },
  },
  // a Mester mód szekrényei: a szerelőlapjuk olyan, mint a Gyakorlófal (src/mester). A nagy gépszekrényből jelenetenként egy van, a kicsikből bármennyi.
  kapcsoloszekreny: {
    name: 'Kapcsoló\u00ADszekrény', cat: 'Szekrények és kábelek', prefix: 'Szekreny', desc: 'A gép nagy közös szekrénye. A szerelőlapjára tápegység, PLC, relék és szelepek kerülnek; a kábelek az alján vagy az oldalán lévő furatokon lépnek ki.', mester: true, max: 1,
    params: [], signals: () => [], size: () => [3.5, 0.5],
    build: () => [g('fix', cabinet(56, 4, 37), -28, 0, -4)],
  },
  kisszekreny: {
    name: 'Kis gép\u00ADszekrény', cat: 'Szekrények és kábelek', prefix: 'KSZ', desc: 'Állítható méretű szekrény, bárhová letehető. A szerelőlapjára ugyanazok az alkatrészek kerülhetnek, mint a nagyéra: I/O sziget, szelep, relé, elosztó. A lábai közt és az oldalán lévő átvezetőkön jönnek ki a kábelek.', mester: true,
    params: [num('w', 'Szélesség', 1.25, 0.75, 3, 0.25, 'm'), num('hh', 'Szerelőlap magassága', 0.75, 0.5, 1.75, 0.25, 'm'), num('lab', 'Láb magassága', 0.5, 0.25, 1.5, 0.125, 'm')], signals: () => [], size: (p) => [p.w, 0.5],
    build: (p) => [g('fix', cabinet(p.w * 16, p.lab * 16, Math.round((p.lab + 0.35 + p.hh) * 16)), -p.w * 8, 0, -4)],
  },
  // nyitott szerelőlap; felszerelve a hátlapja egy másik elem síkjára fekszik (mester/mount.js)
  szerelolap: {
    name: 'Kis szerelő\u00ADlap', cat: 'Szekrények és kábelek', prefix: 'SZL', desc: 'Kis nyitott szerelőfal-darab szelepnek, I/O szigetnek, elosztónak, kábelcsatornának. Célozz lerakáskor egy szalag lábára, egy henger állványára vagy egy falra: a lap odasimul, és utána vele együtt mozog. Ha nem célzol semmire, a saját állványán áll. Nincs átvezetője: a kábelek szabadon lógnak a lapjáról.', mester: true, plate: true, tip: 'Célozz egy szalag lábára, henger állványára vagy falra: a lap felszerelődik rá. Máshol állványon áll. Jobb gomb: mégse',
    params: [num('w', 'Szélesség', 0.75, 0.5, 2, 0.125, 'm'), num('hh', 'Magasság', 0.5, 0.375, 1.5, 0.125, 'm'), num('h', 'Alsó éle a padlótól', 0.5, 0.25, 2.5, 0.0625, 'm'), Object.assign(sel('tarto', 'Rögzítés', 'allvany', { allvany: 'Állványon', fal: 'Felszerelve' }), { show: () => false })],
    signals: () => [], size: (p) => [p.w, 0.5],
    build: (p) => {
      const L = Math.round(p.w * 16), H = Math.round(p.hh * 16), y = Math.round(p.h * 16), m = new Vox(L, y + H, 3);
      m.box(0, y, 0, L, H, 1, C.light, 0.02);
      const out = [g('fix', m, -L / 2, 0, -3)]; if (p.tarto === 'allvany') for (const x of [1, L - 3]) { const f = new Vox(2, y + H - 1, 8); f.box(0, 0, 0, 2, 1, 8, C.dark).box(0, 1, 2, 2, y + H - 2, 1, C.dark); out.push(g('lab' + x, f, x - L / 2, 0, -6)); }
      return out;
    },
  },
  // Kábelcsatorna a gép kábeleinek (Mester mód): a kábelek rendezett nyomvonala ezt keresi (mester/route.js). Egyetlen elem, kétféleképp áll:
  // fekvo: vízszintesen, felülről nyitott – a padlón, állványon vagy a falból kiálló konzolon (konz: a tartó oldala, 0: hátul, 1: balra, 2: elöl, 3: jobbra);
  // sik: a hátlapjával egy fal vagy állvány síkjában, elölről nyitott, vízszintes vagy függőleges
  kabelcsatorna: {
    name: 'Kábel\u00ADcsatorna', cat: 'Szekrények és kábelek', prefix: 'KCS', desc: 'Fém csatorna a gép kábeleinek. A padlóra fektetheted, állványra emelheted, vagy falra, keretre célozva odateheted: laposan rátapad vízszintesen vagy függőlegesen, vagy konzolon áll ki belőle. Az R billentyű váltja, hogyan. Az összeérő csatornák egymásba nyílnak, és egymásba is csúsztathatod őket: keresztbe, végével a másik oldalába vagy hosszában. Több szintben is mehetnek egymás fölött: a felsőt áthidalók kötik az alsóhoz. Az Elrendezés ezekbe vezeti a kábeleket.', mester: true, tray: true,
    tip: 'Falra vagy keretre célozva rákerül, R: laposan vízszintesen, függőlegesen vagy konzolon. Másik csatornára célozva fölé, keresztbe vagy alá kerül. Máshol a padlón fekszik. Jobb gomb: mégse',
    params: [sel('alak', 'Alak', 'egyenes', { egyenes: 'Egyenes', sarok: 'Sarok', te: 'T-elágazás', kereszt: 'Kereszteződés' }), sel('mod', 'Elhelyezés', 'fekvo', { fekvo: 'Fekve', sik: 'Laposan, falon' }),
      Object.assign(sel('irany', 'Iránya', 'vizsz', { vizsz: 'Vízszintes', fugg: 'Függőleges' }), { show: (p) => p.mod === 'sik' && p.alak === 'egyenes' }), Object.assign(sel('allas', 'Állása', 'a', { a: '0°', b: '90°', c: '180°', d: '270°' }), { show: (p) => p.mod === 'sik' && (p.alak === 'sarok' || p.alak === 'te') }),
      Object.assign(num('len', 'Hossz', 2, 0.5, 12, 0.25, 'm'), { show: (p) => p.alak === 'egyenes' }), num('h', 'Alsó éle a padlótól', 0, 0, 2.5, 0.125, 'm'),
      Object.assign(sel('tarto', 'Rögzítés', 'allvany', { allvany: 'Állványon', fal: 'Falra szerelve' }), { show: () => false }), Object.assign(sel('konz', 'Konzol oldala', '0', { 0: 'Hátul', 1: 'Balra', 2: 'Elöl', 3: 'Jobbra' }), { show: () => false }), sel('fedel', 'Fedél', 'nyitott', { nyitott: 'Levéve', zart: 'Feltéve' })],
    signals: () => [], size: (p) => [p.alak === 'egyenes' && p.irany !== 'fugg' ? p.len : 0.5, p.mod === 'sik' ? 0.25 : 0.5],
    fix: (p) => { if (p.mod !== 'sik' || p.alak !== 'egyenes') p.irany = 'vizsz'; if (p.irany === 'fugg') p.len = Math.min(p.len, 3); if (p.mod === 'sik' || p.alak === 'egyenes' && +p.konz & 1) p.konz = '0'; return p; },
    build: (p) => {
      const y = Math.round(p.h * 16);
      if (p.mod === 'sik') {
        const v = p.irany === 'fugg', L = p.alak === 'egyenes' && !v ? p.len * 16 : 8, H = v ? p.len * 16 : 8, m = new Vox(L, y + H, 4), k = 'abcd'.indexOf(p.allas);
        m.box(0, y, 0, L, H, 1, C.steel);
        // nyitott oldalak: 0 jobbra, 1 lefelé, 2 balra, 3 felfelé
        const open = v ? [1, 3] : { egyenes: [0, 2], kereszt: [0, 1, 2, 3], sarok: [k, (k + 1) % 4], te: [k, (k + 1) % 4, (k + 2) % 4] }[p.alak];
        if (!open.includes(0)) m.box(L - 1, y, 1, 1, H, 2, C.steel); if (!open.includes(2)) m.box(0, y, 1, 1, H, 2, C.steel); if (!open.includes(1)) m.box(0, y, 1, L, 1, 2, C.steel); if (!open.includes(3)) m.box(0, y + H - 1, 1, L, 1, 2, C.steel);
        if (L === 8 && H === 8) for (const a of [0, 7]) for (const b of [0, 7]) m.box(a, y + b, 1, 1, 1, 2, C.steel);
        carve(m, p, L / 2, 2);
        if (p.fedel === 'zart') { m.box(0, y, 3, L, H, 1, C.frame, 0.03); carve(m, p, L / 2, 2, true); }
        return [g('fix', m, -L / 2, 0, -2), ...joinPart(p), ...legPart(p)];
      }
      const L = p.alak === 'egyenes' ? p.len * 16 : 8, m = new Vox(L, y + 3, 8);
      if (y) m.box(0, y, 0, L, 1, 8, C.steel);
      if (p.alak === 'egyenes' || p.alak === 'te') m.box(0, y, 0, L, 2, 1, C.steel); if (p.alak === 'egyenes') m.box(0, y, 7, L, 2, 1, C.steel);
      if (p.alak === 'sarok') m.box(0, y, 0, L, 2, 1, C.steel).box(0, y, 0, 1, 2, 8, C.steel); if (p.alak !== 'egyenes') for (const x of [0, 7]) for (const z of [0, 7]) m.box(x, y, z, 1, 2, 1, C.steel);
      carve(m, p, L / 2, 4);
      if (p.fedel === 'zart') { m.box(0, y + 2, 0, L, 1, 8, C.frame, 0.03); carve(m, p, L / 2, 4, true); }
      return [g('fix', m, -L / 2, 0, -4), ...joinPart(p), ...legPart(p)];
    },
  },
  falszakasz: {
    name: 'Falszakasz', cat: 'Szekrények és kábelek', prefix: 'Fal', desc: 'Szabadon álló falrész, amelyre kábelcsatorna, kis szerelőlap és kábelbilincs is kerülhet.', mester: true,
    params: [num('len', 'Hossz', 3, 1, 10, 0.5, 'm'), num('hgt', 'Magasság', 2.5, 1, 3, 0.25, 'm')], signals: () => [], size: (p) => [p.len, 0.25],
    build: (p) => [g('fix', new Vox(p.len * 16, p.hgt * 16, 4).box(0, 0, 0, p.len * 16, p.hgt * 16, 4, C.light, 0.03).box(0, 0, 0, p.len * 16, 3, 4, C.frame), -p.len * 8, 0, -2)],
  },
  szekreny: {
    hall: true, name: 'PLC-szekrény', cat: 'Kezelés és jelzés', prefix: 'Szekreny', desc: 'Kapcsolószekrény: a lámpái a PLC állapotát mutatják (zöld: RUN, sárga: STOP, piros: hiba).', passive: true,
    params: [], signals: () => [], size: () => [0.5, 1],
    build: () => {
      const m = new Vox(8, 34, 16);
      m.box(0, 0, 0, 8, 3, 16, C.dark).box(0, 3, 0, 7, 30, 16, C.light, 0.03).box(7, 4, 1, 1, 28, 14, 0xc3c9cc, 0.03).box(0, 33, 0, 8, 1, 16, C.frame);
      m.box(7, 14, 13, 1, 5, 1, C.black).box(7, 23, 3, 1, 6, 10, C.dark);
      const l = (c) => cube(1, 2, 2, c, 0);
      return [g('fix', m, -4, 0, -8), g('run', l(C.green), 4, 25, 2, { glow: C.green }), g('stop', l(C.yellow), 4, 25, -1, { glow: C.yellow }), g('hiba', l(C.red), 4, 25, -4, { glow: C.red })];
    },
  },
  hmi: {
    name: 'HMI-panel', cat: 'Kezelés és jelzés', prefix: 'HMI', desc: 'Kezelőpanel állványon. A Studióban tervezett HMI-képernyőket mutatja élő értékekkel, és futás közben kattintással kezelhető.', passive: true,
    params: [{ key: 'hmi', label: 'Melyik HMI', kind: 'hmi', def: '' }, sel('meret', 'Kijelző', 'kozepes', { kozepes: 'Közepes', nagy: 'Nagy' }), num('hgt', 'Alsó él magassága', 18, 10, 48, 1, 'voxel')],
    signals: () => [], size: () => [0.5, 1.5], screen: (p) => { const [w, h] = HMI_SIZE[p.meret]; return { x: 1.5, y: p.hgt + 2 + h / 2, w, h }; },
    build: (p) => {
      const [w, h] = HMI_SIZE[p.meret], W = w + 4, H = p.hgt + h + 4, m = new Vox(8, H, W);
      m.box(0, 0, W / 2 - 5, 8, 1, 10, C.dark).box(3, 1, W / 2 - 1, 2, p.hgt + 2, 2, C.leg).box(2, p.hgt, 0, 3, h + 4, W, C.frame, 0.03).box(4, p.hgt + 1, 1, 1, h + 2, W - 2, C.black, 0);
      return [g('fix', m, -4, 0, -W / 2)];
    },
  },
  // ---- Járószintek: séta közben ezekre fel lehet menni; a magasságuk 4 voxelenként állítható, így a lépcső teteje és a híd egy szintbe kerül ----
  lepcso: {
    name: 'Lépcső', cat: 'Járószintek', prefix: 'Lepcso', desc: 'Ipari járórácsos lépcső: a nyíl irányában visz fel a megadott szintre. A teteje egy ugyanolyan magas hídhoz vagy pódiumhoz illeszkedik.', passive: true,
    params: [DECK(40, 4), WIDE(1.5), HAND('ket')], signals: () => [], size: (p) => [stairLen(p) / 16, p.wid], fix: fixDeck,
    info: (p) => `${p.top / STEP.h} lépcsőfok, vízszintes hossza ${String(stairLen(p) / 16).replace('.', ',')} cella.`,
    build: (p) => {
      const L = stairLen(p), W = p.wid * 16, n = p.top / STEP.h, [b, j] = rails({ rail: p.hand }), m = new Vox(L, p.top + (b || j ? RAIL_H : 0), W);
      for (let i = 0; i < n; i++) {
        const x = i * STEP.d, w = i === n - 1 ? L - x : STEP.d, y = (i + 1) * STEP.h; tread(m, x, y - 1, 1, w, W - 2);
        for (const z of [0, W - 1]) m.box(x, Math.max(0, y - 6), z, w, Math.min(6, y), 1, C.frame);      // tartógerenda a két oldalon
        for (const [on, z] of [[b, 0], [j, W - 1]]) if (on) { m.box(x, y + RAIL_H - 2, z, w, 1, 1, C.yellow, 0.03).box(x, y + RAIL_H - 6, z, 1, 5, 1, C.yellow, 0.03); if (i % 2 === 0) m.box(x + 2, y, z, 1, RAIL_H - 2, 1, C.yellow, 0.03); }
      }
      if (p.top > 8) for (const z of [0, W - 1]) m.box(L - 3, 0, z, 2, p.top - 2, 1, C.leg);
      return [g('fix', m, -L / 2, 0, -W / 2)];
    },
  },
  hid: {
    name: 'Híd', cat: 'Járószintek', prefix: 'Hid', desc: 'Átjáró a pályák fölött: csak a két végén van lába, alatta szabad az út. Lépcső vagy pódium csatlakozhat hozzá.', passive: true,
    params: [num('len', 'Hossz', 3, 1, 10, 1, 'cella'), DECK(40, 8), WIDE(1.5), HAND('ket'), sel('ends', 'Lábak', 'ket', { ket: 'Mindkét végén', eleje: 'Csak az elején', vege: 'Csak a végén', nincs: 'Láb nélkül' })],
    signals: () => [], size: (p) => [p.len, p.wid], fix: fixDeck, info: (p) => `Alatta ${p.top - 3} voxel a szabad magasság.`,
    build: (p) => {
      const L = p.len * 16, W = p.wid * 16, [b, j] = rails({ rail: p.hand }), m = deck(L, W, p.top, [b, j, false, false]);
      for (const [on, x] of [[p.ends === 'ket' || p.ends === 'eleje', 1], [p.ends === 'ket' || p.ends === 'vege', L - 3]]) if (on) for (const z of [0, W - 2]) m.box(x, 0, z, 2, p.top - 3, 2, C.leg);
      return [g('fix', m, -L / 2, 0, -W / 2)];
    },
  },
  podium: {
    name: 'Pódium', cat: 'Járószintek', prefix: 'Podium', desc: 'Járószint négy sarokláb fölött: pihenő a lépcsőfordulóhoz, kezelőállás vagy ugrálható tömb. A korlátot oldalanként választod ki, a többi oldalon át lehet lépni.', passive: true,
    params: [num('len', 'Hossz', 2, 1, 8, 1, 'cella'), num('wid', 'Szélesség', 2, 1, 8, 0.5, 'cella'), DECK(40, 4), sel('side', 'Korlát', 'nincs', { nincs: 'Nincs', egy: 'Egy oldalon', sarok: 'Két szomszédos oldalon', ket: 'Két szemközti oldalon', harom: 'Három oldalon', mind: 'Körben' })],
    signals: () => [], size: (p) => [p.len, p.wid], fix: fixDeck,
    build: (p) => {
      const L = p.len * 16, W = p.wid * 16, k = p.side, m = deck(L, W, p.top, [k !== 'nincs', /ket|harom|mind/.test(k), k === 'mind', /sarok|harom|mind/.test(k)]);
      if (p.top > 4) for (const x of [1, L - 3]) for (const z of [1, W - 3]) m.box(x, 0, z, 2, p.top - 3, 2, C.leg).box(x - 1, 0, z - 1, 4, 1, 4, C.dark);
      return [g('fix', m, -L / 2, 0, -W / 2)];
    },
  },
  kerites: {
    name: 'Védőkerítés', cat: 'Környezet', prefix: 'Kerites', desc: 'Elválasztja a gépet a kezelőtől. A darabok nem mennek át rajta.', passive: true,
    params: [num('len', 'Hossz', 2, 1, 10, 1, 'cella')], signals: () => [], size: (p) => [p.len, 0.125],
    build: (p) => {
      const L = p.len * 16, H = 28, m = new Vox(L, H, 2);
      for (let x = 0; x < L; x += 2) m.box(x, 3, 0, 1, H - 4, 1, C.black);
      for (let y = 5; y < H; y += 6) m.box(0, y, 0, L, 1, 1, C.black);
      m.box(0, H - 1, 0, L, 1, 2, C.yellow);
      for (let x = 0; x <= L; x += 32) m.box(Math.min(x, L - 2), 0, 0, 2, H, 2, C.yellow);
      m.box(L - 2, 0, 0, 2, H, 2, C.yellow);
      return [g('fix', m, -L / 2, 0, -1)];
    },
  },
};

// az érzékelő sugara: kiindulópont, hossz, irány, szín; metal = csak a fémet látja
export function rayOf(e) {
  const r = ELEMENTS[e.type].ray, p = e.p;
  if (isTop(p)) return { x: 0, z: -(p.arm + 1), y: p.h + p.top, len: (p.top - (p.min || 1)) / 16, down: true, metal: r.metal, color: r.color };
  return { x: 2, z: 0, y: p.h + p.off, len: p.range, down: false, metal: r.metal, color: r.color };
}
function sensor(p, body, accent) {
  if (isTop(p)) {
    const y = p.h + p.top, m = new Vox(4, y + 6, p.arm + 5), z = -(p.arm + 1);      // az elem helye az oszlop talpa; a fej a kar végén, a -z irányban
    m.box(1, 0, p.arm + 2, 2, y + 4, 2, C.leg).box(0, 0, p.arm + 1, 4, 1, 4, C.dark).box(1, y + 3, 1, 2, 2, p.arm + 3, C.frame).box(0, y, 0, 4, 4, 4, body).box(1, y, 1, 2, 1, 2, accent);
    return [g('fix', m, -2, 0, z - 2), g('led', cube(2, 1, 2, C.yellow, 0), -1, y + 5, z - 1, { glow: C.yellow })];
  }
  const y = p.h + p.off, led = g('led', cube(2, 1, 2, C.yellow, 0), -1, y + 2, -1, { glow: C.yellow }), stand = p.tarto === 'allvany' || !p.tarto;
  if (stand) { const m = new Vox(4, y + 3, 4); m.box(1, 0, 1, 2, y - 1, 2, C.leg).box(0, 0, 0, 4, 1, 4, C.dark).box(0, y - 2, 0, 4, 4, 4, body).box(3, y - 1, 1, 1, 2, 2, accent); return [g('fix', m, -2, 0, -2), led]; }
  // felszerelve: a talplemez a hordozó síkján (fd felé, k voxelre), onnan kar és függőleges szár a fejig
  const k = p.tarto === 'szel' ? 2 : 6, o = 6, m = new Vox(12, Math.max(y + 3, p.fy + 4), 12), put = (a, y0, b, w, h, d, c) => { const [x, z, u, v] = p.fd === '0' ? [a, b, w, d] : p.fd === '2' ? [-a - w, b, w, d] : p.fd === '1' ? [b, a, d, w] : [b, -a - w, d, w]; m.box(o + x, y0, o + z, u, h, v, c); }, fy = p.fy, lo = Math.min(fy, y - 3), hi = Math.max(fy + 1, y - 2);
  put(k - 1, Math.max(0, fy - 1), -2, 1, 3, 4, C.frame); if (k > 2) { put(-1, fy, -1, k, 1, 2, C.leg); put(-1, lo, -1, 2, hi - lo, 2, C.leg); } else put(k - 1, lo, -1, 1, hi - lo, 2, C.leg);
  m.box(o - 2, y - 2, o - 2, 4, 4, 4, body).box(o + 1, y - 1, o - 1, 1, 2, 2, accent); return [g('fix', m, -o, 0, -o), led];
}
function post(col) {
  const m = new Vox(8, 24, 8);
  m.box(1, 0, 1, 6, 1, 6, C.dark).box(3, 1, 3, 2, 12, 2, C.leg).box(1, 13, 0, 6, 11, 8, col).box(1, 23, 0, 6, 1, 8, C.dark);
  return m;
}

const HMI_SIZE = { kozepes: [20, 12], nagy: [30, 18] };      // a kijelző voxelben (5:3)
export const CATEGORIES = ['Anyagmozgatás', 'Darabok', 'Beavatkozók', 'Érzékelők', 'Kezelés és jelzés', 'Járószintek', 'Szekrények és kábelek', 'Környezet'];
export const defOf = (type) => ELEMENTS[type];
export function defaultParams(type) { const o = {}; for (const p of ELEMENTS[type].params) o[p.key] = structuredClone(p.def); return o; }
export const signalsOf = (e) => ELEMENTS[e.type].signals(e.p);
