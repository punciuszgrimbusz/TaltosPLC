// Gyakorlófal – elemkatalógus: méretek, csatlakozók, működés, voxelmodell, rajzjel. Megjelenítés nélkül, Node-ban is fut.
// Minden méret mm-ben, az elem közepétől; x jobbra, y felfelé, z a faltól kifelé. Egy voxel 5 mm.
import { Vox } from '../voxel.js';

export const VX = 5, M = 4;                    // voxelméret (mm), a modell margója voxelben (csatlakozók, gombok)
export const ATM = '*';                        // a szabad levegő mint csomópont
const ALU = 0xc3cacf, GREY = 0x8d979e, DARK = 0x2b3035, BLACK = 0x1d2124, WHITE = 0xe9e7df, BLUE = 0x2f6fc4, ORANGE = 0xe58a1c, YELLOW = 0xe9b91d, GREEN = 0x37a551, RED = 0xd0342c;
export const COLORS = { green: ['Zöld', 0x37b558], red: ['Piros', 0xe0372c], yellow: ['Sárga', 0xf0c020], blue: ['Kék', 0x3f7fe8], white: ['Fehér', 0xf2f0e6], black: ['Fekete', 0x2b3035] };
const colorOpts = (...k) => Object.fromEntries(k.map((x) => [x, COLORS[x][0]]));

// ---- csatlakozók ----
const air = (k, x, y, dir, label, o) => Object.assign({ k, x, y, z: 25, dir, kind: 'air', label }, o);
const el = (k, x, y, label, color, z) => ({ k, x, y, z, dir: null, kind: 'el', label, color: color || 'black' });
const DN = [0, -1], UP = [0, 1], LT = [-1, 0], RT = [1, 0];
// kapcsolható rész: gomb, kézi segédműködtetés, elzárócsap
const gauge = (p) => 2.356 - 4.712 * Math.min(1, Math.max(0, p) / 10);
const is = (st, k) => !!(st.sw[k] || st.press[k]);
const HI = 2, LO = 1.2;                        // pneumatikus vezérlés be- és kikapcsolási nyomása (bar)
const pilot = (st, k, p) => { const v = st.pil[k] ? p > LO : p >= HI; st.pil[k] = v; return v; };

// ---- rajzjelek (ISO 1219 / IEC 60617 elveit követő, saját rajz) ----
export const line = (g, ...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const circ = (g, x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, 7); if (fill) g.fill(); else g.stroke(); };
export const txt = (g, s, x, y, size, align) => { g.save(); g.translate(x, y); g.scale(1, -1); g.font = `600 ${size}px Bahnschrift, "Segoe UI", Roboto, sans-serif`; g.textAlign = align || 'center'; g.textBaseline = 'middle'; g.fillText(s, 0, 0); g.restore(); };
const arrow = (g, x1, y1, x2, y2, s = 4) => { line(g, x1, y1, x2, y2); const a = Math.atan2(y2 - y1, x2 - x1); g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - s * Math.cos(a - 0.4), y2 - s * Math.sin(a - 0.4)); g.lineTo(x2 - s * Math.cos(a + 0.4), y2 - s * Math.sin(a + 0.4)); g.closePath(); g.fill(); };
const spring = (g, x, y, w, h) => { const p = []; for (let i = 0; i <= 6; i++) p.push(x + w * i / 6, y + (i === 0 || i === 6 ? 0 : i % 2 ? h : -h)); line(g, ...p); };
// szelep: boxes = állásonként az utak ([honnan, hova] vagy [zárt]); at = csatlakozó → [x 0..1, felül?]; rest = alapállás; act = pillanatnyi állás
function valveSym(g, cx, cy, s, boxes, at, rest, left, right, act) {
  const n = boxes.length, x0 = cx - n * s / 2, X = (i, k) => x0 + (i + at[k][0]) * s, Y = (k) => cy + (at[k][1] ? s / 2 : -s / 2);
  boxes.forEach((b, i) => {
    if (act === i) { g.save(); g.globalAlpha = 0.28; g.fillRect(x0 + i * s, cy - s / 2, s, s); g.restore(); }
    g.strokeRect(x0 + i * s, cy - s / 2, s, s);
    for (const [a, c] of b) { const y = Y(a), k = at[a][1] ? -1 : 1; if (c) arrow(g, X(i, a), y, X(i, c), Y(c), s * 0.2); else { line(g, X(i, a), y, X(i, a), y + k * s * 0.24); line(g, X(i, a) - s * 0.1, y + k * s * 0.24, X(i, a) + s * 0.1, y + k * s * 0.24); } }
  });
  for (const k in at) line(g, X(rest, k), Y(k), X(rest, k), Y(k) + (at[k][1] ? 1 : -1) * s * 0.22);
  const side = (kind, x, d) => {
    const h = s * 0.42, w = s * 0.5, yy = cy - h / 2;
    if (kind === 'rugo') spring(g, x, cy - s * 0.15, d * w, s * 0.13);
    else if (kind === 'tekercs') { g.strokeRect(d > 0 ? x : x - w, yy, w, h); line(g, x + d * w * 0.3, yy, x + d * w * 0.7, yy + h); }
    else if (kind === 'levego') { line(g, x + d * w * 1.1, cy, x + d * w * 0.5, cy); g.beginPath(); g.moveTo(x, cy); g.lineTo(x + d * w * 0.5, cy + h / 2); g.lineTo(x + d * w * 0.5, cy - h / 2); g.closePath(); g.stroke(); }
    else if (kind === 'gomb') { line(g, x, cy + h * 0.25, x + d * w, cy + h * 0.25); line(g, x, cy - h * 0.25, x + d * w, cy - h * 0.25); line(g, x + d * w, cy - h * 0.6, x + d * w, cy + h * 0.6); }
    else if (kind === 'kar') { line(g, x, cy, x + d * w * 0.7, cy); line(g, x + d * w * 0.7, cy - h * 0.4, x + d * w * 1.1, cy + h * 0.8); }
    else if (kind === 'gorgo') { line(g, x, cy + h * 0.2, x + d * w * 0.5, cy + h * 0.2); line(g, x, cy - h * 0.2, x + d * w * 0.5, cy - h * 0.2); circ(g, x + d * w * 0.8, cy, w * 0.28); }
    else if (kind === 'ido') { g.strokeRect(d > 0 ? x : x - w, yy, w, h); line(g, x + d * w * 1.1, cy, x + d * w, cy); circ(g, x + d * w / 2, cy, h * 0.3); line(g, x + d * w / 2, cy, x + d * w / 2, cy + h * 0.25); }
  };
  side(left, x0, -1); side(right, x0 + n * s, 1);
}
const AT32 = { 2: [0.3, 1], 1: [0.3, 0], 3: [0.7, 0] }, AT52 = { 4: [0.32, 1], 2: [0.68, 1], 5: [0.2, 0], 1: [0.5, 0], 3: [0.8, 0] };
const B32 = [[['1', '2'], ['3']], [['2', '3'], ['1']]], B52 = [[['1', '4'], ['2', '3'], ['5']], [['1', '2'], ['4', '5'], ['3']]];
const REST = { key: 'alap', label: 'Alaphelyzet', kind: 'sel', def: 'zart', options: { zart: 'Zárt (NC)', nyitott: 'Nyitott (NO)' } }, open32 = (p) => p.alap === 'nyitott';
const B53 = [B52[0], [['1'], ['2'], ['3'], ['4'], ['5']], B52[1]];
// érintkező: a mozgó nyelv rajza (nyugalmi állapot, élőben a pillanatnyi)
const contact = (g, x, y, kind, on) => { const nc = kind === 'NC', closed = nc ? !on : on; line(g, x, y - 11, x, y - 5); line(g, x, y + 11, x, y + 5); if (nc) line(g, x, y + 5, x + 5, y + 5); line(g, x, y - 5, x + (closed ? (nc ? 4 : 0) : nc ? 9 : -6), y + 6); };
// váltóérintkező: (x, y) a nyelv csapja (közös), balra fent a nyitó (NC), jobbra fent a záró (NO) érintkező csúcsa
const CO_H = 13, change = (g, x, y, on) => { line(g, x - 6, y + CO_H, x - 1.5, y + CO_H); if (on) line(g, x, y, x + 8, y + CO_H); else line(g, x, y, x - 3.4, y + CO_H + 2.5); };
const dash = (g, ...p) => { g.save(); g.setLineDash([2, 2.2]); g.lineWidth = 0.7; line(g, ...p); g.restore(); };
// előlap: két függőleges érintkező a hüvelyek között (a = bal, b = jobb: [felső, alsó, fajta]), szaggatva a közös működtetés
const pairPlate = (g, a, b) => {
  [[a, -1], [b, 1]].forEach(([[top, bot, kind], d]) => { const x = 7 * d; line(g, 15 * d, -15, x, -15, x, -17); line(g, 15 * d, -40, x, -40, x, -38); contact(g, x, -27.5, kind, false); txt(g, top, 10.5 * d, -10, 6.5); txt(g, bot, 10.5 * d, -45.3, 6.5); });
  dash(g, 0, 3, 0, -27.5); dash(g, -9, -27.5, 8, -27.5);
};
// előlap: váltóérintkező három egymás melletti hüvely (2 – 1 – 4) fölött; y = a hüvelyek közepe
const changePlate = (g, y) => { line(g, 0, y + 10, 0, y + 16); change(g, 0, y + 16, false); for (const [x, t] of [[-25, -6], [25, 8]]) line(g, x, y + 10, x, y + 36, t, y + 36, t, y + 16 + CO_H); txt(g, '2', -20, y + 15, 7); txt(g, '1', 5, y + 13.5, 7); txt(g, '4', 20, y + 15, 7); };
const changeSym = (g, x, y, on, k) => { line(g, x, y - 5, x, y); change(g, x, y, on); line(g, x - 6, y + CO_H, x - 6, y + CO_H + 5); line(g, x + 8, y + CO_H, x + 8, y + CO_H + 5); k.forEach((t, i) => txt(g, t, x + [0, -6, 8][i], y + [-9, CO_H + 9, CO_H + 9][i], 4.8)); };

// ---- voxelmodell-segédek: mm-ben, az elem bal alsó sarkától ----
const q = (v) => Math.round(v / VX);
class Model {
  constructor(w, h, d) { this.w = w; this.h = h; this.v = new Vox(q(w) + 2 * M, q(h) + 2 * M, q(d) + M); }
  box(x, y, z, w, h, d, c, n) { this.v.box(q(x) + M, q(y) + M, q(z), q(w), q(h), q(d), c, n); return this; }
  // lekerekített sarkú tömb
  soft(x, y, z, w, h, d, c, n) { this.box(x, y, z, w, h, d, c, n); for (const i of [x, x + w - VX]) for (const j of [y, y + h - VX]) this.box(i, j, z, VX, VX, d, null); return this; }
  cyl(ax, a, b, r, from, len, c, n) { const k = ax === 'x' ? [q(a) + M, q(b), q(from) + M] : ax === 'y' ? [q(a) + M, q(b), q(from) + M] : [q(a) + M, q(b) + M, q(from)]; this.v.cyl(ax, k[0], k[1], r / VX, k[2], q(len), c, n); return this; }
}
const SOCK = { red: 0xc62f27, blue: 0x2b62c2, black: 0x15181a, brown: 0x7a4a26, yellow: 0xe0b51c };
function sockets(m, ports) {
  for (const p of ports) {
    const x = q(p.x + m.w / 2) + M, y = q(p.y + m.h / 2) + M;
    if (p.kind === 'el') { const z = q(p.z); m.v.box(x - 2, y - 2, z - 1, 4, 4, 1, SOCK[p.color], 0.03).box(x - 1, y - 1, z - 1, 2, 2, 1, 0x060708, 0); continue; }
    const z = q(p.z), [dx, dy] = p.dir;       // dugaszolható csőcsatlakozó: fekete test, kék oldógyűrű
    for (let i = 0; i < 3; i++) { const c = i === 2 ? BLUE : DARK, X = dx ? (dx > 0 ? x + i : x - 1 - i) : x - 2, Y = dy ? (dy > 0 ? y + i : y - 1 - i) : y - 2; m.v.box(X, Y, z - 2, dx ? 1 : 4, dy ? 1 : 4, 4, c, 0.04); if (i) m.v.box(dx ? X : X + 1, dy ? Y : Y + 1, z - 1, dx ? 1 : 2, dy ? 1 : 2, 2, i === 2 ? 0x101214 : DARK, 0); }
  }
}
export function modelOf(type, p) { const d = PARTS[type], s = sizeOf(type, p), m = new Model(s.w, s.h, s.d); d.body(m, p, s); sockets(m, d.ports(p)); return m.v; }
export const sizeOf = (type, p) => { const s = PARTS[type].size; return typeof s === 'function' ? s(p) : { w: s[0], h: s[1], d: s[2] }; };
// szeleptest: alumínium tömb két végén a működtetővel
function valveBody(m, s, left, right, mid) {
  const x0 = (s.w - mid) / 2;
  m.box(x0, 5, 0, mid, s.h - 10, 45, ALU, 0.03).box(x0, 5, 10, mid, 5, 5, GREY).box(x0, s.h - 10, 10, mid, 5, 5, GREY);
  const end = (k, x, w, r) => {
    if (k === 'tekercs') m.soft(x, 10, 0, w, s.h - 20, 45, DARK, 0.04).box(r ? x : x + w - 5, 15, 5, 5, s.h - 30, 35, GREY);
    else if (k === 'gomb' || k === 'kar') m.soft(x, 10, 0, w, s.h - 20, 40, 0x5a646b, 0.04);
    else if (k === 'ido') m.soft(x, 10, 0, w, s.h - 20, 45, 0x4c6a8c, 0.04);
    else m.box(x, 20, 5, w - 5, s.h - 40, 35, GREY, 0.05).box(r ? x + w - 10 : x, 25, 10, 5, s.h - 50, 25, DARK);
  };
  end(left, 0, x0, false); end(right, s.w - x0, x0, true);
}
const cap = (k, x, y, r, color, o) => Object.assign({ k, x, y, r, len: 15, color, shape: 'cyl' }, o);
const led = (x, y, color, on, o) => Object.assign({ k: 'led' + x + '_' + y, x, y, w: 5, h: 5, len: 5, color, glow: true, on }, o);

// ---- közös leírások ----
const C = 0.5;                                 // névleges átbocsátás (l/(s·bar))
const v32 = (pos) => (pos ? [['1', '2', C]] : [['2', '3', C]]);
const v52 = (pos) => (pos ? [['1', '4', C], ['2', '3', C]] : [['1', '2', C], ['4', '5', C]]);
const EXH = { exh: true };
const ports32 = [air('2', 0, 40, UP, '2'), air('1', -25, -40, DN, '1'), air('3', 25, -40, DN, '3', EXH)];
const ports52 = [air('4', -30, 40, UP, '4'), air('2', 30, 40, UP, '2'), air('5', -35, -40, DN, '5', EXH), air('1', 0, -40, DN, '1'), air('3', 35, -40, DN, '3', EXH)];
const Y1 = [el('Y1+', -75, 20, 'A1', 'red', 45), el('Y1-', -75, -20, 'A2', 'blue', 45)], Y2 = [el('Y2+', 75, 20, 'B1', 'red', 45), el('Y2-', 75, -20, 'B2', 'blue', 45)];
const Y1s = Y1.map((p) => Object.assign({}, p, { x: -65 }));
const hand = (k, x, label) => ({ op: { k, x, y: 0, w: 20, h: 20, label: 'Kézi segédműködtetés ' + label }, part: cap(k, x, 0, 5, YELLOW, { z: 45, len: 5, push: (st) => is(st, k) }) });
const PNP = (x0, y, step, z) => [el('BN', x0, y, 'BN', 'brown', z), el('BK', x0 + step, y, 'BK', 'black', z), el('BU', x0 + 2 * step, y, 'BU', 'blue', z)];
const sensorEl = { drivers: (p, st) => (st.on && st.v('BN') === 1 && st.v('BU') === 0 ? [['BN', 'BK']] : []) };
const sensorSym = (g, p, st, mark) => { g.strokeRect(-14, -9, 28, 18); g.beginPath(); g.moveTo(-9, 0); g.lineTo(-4, 5); g.lineTo(1, 0); g.lineTo(-4, -5); g.closePath(); g.stroke(); txt(g, mark, 7, 0, 8); };
// relé: érintkezőkészletenként egy oszlop, fentről lefelé 14 (záró), 12 (nyitó), 11 (közös); c = az oszlop közepe
const relayW = (n) => (n > 2 ? 210 : 140), relayCol = (n) => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * (n > 2 ? 50 : 70));
const relayPorts = (n) => [el('A1', 25 - relayW(n) / 2, 50, 'A1', 'red', 40), el('A2', relayW(n) / 2 - 25, 50, 'A2', 'blue', 40), ...relayCol(n).flatMap((c, i) => [['1', -55], ['2', -25], ['4', 5]].map(([k, y]) => el(i + 1 + k, c - 10, y, i + 1 + k, 'black', 40)))];
// a tekercs rajzjele; időrelénél a késleltetés fajtája és ideje is
const coil = (g, x, y, p, w = 20) => { g.strokeRect(x - w, y - 7, 2 * w, 14); if (!p.mode) return; g.strokeRect(x - 20, y - 7, 9, 14); if (p.mode === 'be') line(g, x - 20, y - 7, x - 11, y + 7), line(g, x - 20, y + 7, x - 11, y - 7); else g.fillRect(x - 20, y - 7, 9, 14); txt(g, p.t.toLocaleString('hu') + ' s', x + 4.5, y, 7.5); };
const relayContacts = (n, on) => { const out = []; for (let i = 1; i <= n; i++) out.push([`${i}1`, on ? `${i}4` : `${i}2`]); return out; };
const DI = (n) => Array.from({ length: n }, (_, i) => `I${i >> 3}.${i & 7}`), DQ = (n) => Array.from({ length: n }, (_, i) => `Q${i >> 3}.${i & 7}`);
export const PLC_IO = { c6: [9, 6], s3: [14, 10] };
const CYL_H = 30;                              // a bütyök fele a rúdra merőlegesen

export const CATS = ['Levegőellátás', 'Munkahengerek', 'Szelepek', 'Áramlás és logika', 'Villamos ellátás és PLC', 'Kapcsolók, relék, lámpák', 'Érzékelők'];
export const PARTS = {
  // ================= Levegőellátás =================
  tapegyseg: {
    name: 'Levegő-előkészítő', cat: CATS[0], prefix: 'Z', size: [120, 160, 50], desc: 'Szűrő, nyomásszabályzó és elzárócsap. Nyitva a beállított nyomást adja, zárva a rendszert kiszellőzteti.',
    params: [{ key: 'p', label: 'Beállított nyomás', kind: 'num', min: 0, max: 8, step: 0.5, def: 6, unit: 'bar' }],
    ports: () => [air('1', 60, -25, RT, 'ki', { close: true })],
    ops: () => [{ k: 'be', x: -30, y: -25, w: 40, h: 40, label: 'Elzárócsap', latch: true }],
    air: (p, st) => (is(st, 'be') ? [] : [['1', ATM, C]]), source: (p, st) => (is(st, 'be') ? { port: '1', p: p.p, c: 2.4 } : null),
    body: (m) => { m.soft(5, 35, 0, 110, 40, 45, 0x566069, 0.04).soft(65, 75, 0, 40, 45, 45, DARK).box(70, 120, 5, 30, 15, 30, BLACK).soft(10, 75, 0, 50, 65, 40, 0xdfe5e6, 0.02).box(20, 85, 40, 30, 5, 5, 0xbfc7ca); m.cyl('z', 85, 20, 14, 5, 35, 0x9cc2d8, 0.05); },
    parts: () => [{ k: 'be', x: -30, y: -25, z: 45, w: 10, h: 40, len: 10, color: RED, turn: (st) => (is(st, 'be') ? Math.PI / 2 : 0) }, { k: 'mut', x: -25, y: 28, z: 41, needle: 18, turn: (st, io) => gauge(io.p('1')), color: RED }],
    sym: (g, p) => { g.strokeRect(-24, -10, 48, 20); arrow(g, -14, -8, 14, 8); line(g, 24, 0, 34, 0); g.beginPath(); g.moveTo(-34, 6); g.lineTo(-34, -6); g.lineTo(-24, 0); g.closePath(); g.fill(); txt(g, p.p.toLocaleString('hu') + ' bar', 0, -18, 9); },
    plate: (g) => { g.strokeStyle = g.fillStyle = '#20262a'; circ(g, -25, 28, 21); for (let i = 0; i <= 10; i++) { const a = -Math.PI * 0.25 - i / 10 * Math.PI * 1.5 + Math.PI * 1.5, r = i % 2 ? 18 : 16; line(g, -25 + 21 * Math.cos(a), 28 + 21 * Math.sin(a), -25 + r * Math.cos(a), 28 + r * Math.sin(a)); } txt(g, 'bar', -25, 17, 6); g.fillStyle = '#eef2f3'; txt(g, 'BE', -53, -31, 5.5); txt(g, 'KI', -40, -48, 5.5); txt(g, 'ki', 48, -25, 9); },
  },
  eloszto: {
    name: 'Légelosztó', cat: CATS[0], prefix: 'E', size: [200, 50, 45], desc: 'Egy bemenet, hat önzáró kimenet: a szabad csatlakozó nem fúj.', params: [],
    ports: () => [air('P', -100, 0, LT, 'P', { close: true }), ...[-75, -45, -15, 15, 45, 75].map((x, i) => air(String(i + 1), x, 25, UP, String(i + 1), { close: true }))],
    air: () => [], merge: () => ['P', '1', '2', '3', '4', '5', '6'],
    body: (m) => { m.box(0, 5, 0, 200, 45, 45, ALU, 0.03).box(0, 5, 0, 5, 45, 45, DARK).box(195, 5, 0, 5, 45, 45, DARK); }, sym: (g) => { line(g, -40, -4, 40, -4); for (const x of [-30, -18, -6, 6, 18, 30]) { line(g, x, -4, x, 10); circ(g, x, -4, 1.6, true); } },
  },
  tidom: { name: 'T-idom', cat: CATS[0], prefix: 'T', size: [50, 40, 45], desc: 'Három csatlakozó, mind összenyitva: egy cső kétfelé ágazik.', params: [], ports: () => [air('1', -25, 0, LT, ''), air('2', 25, 0, RT, ''), air('3', 0, 20, UP, '')], air: () => [], merge: () => ['1', '2', '3'],
    body: (m) => m.soft(0, 0, 0, 50, 40, 45, 0x39424a), sym: (g) => { line(g, -18, 0, 18, 0); line(g, 0, 0, 0, 14); circ(g, 0, 0, 2.4, true); }, light: true },
  mero: { name: 'Nyomásmérő', cat: CATS[0], prefix: 'M', size: [70, 70, 40], desc: 'A rákötött cső nyomását mutatja, 0–10 bar.', params: [], ports: () => [air('1', 0, -35, DN, '', { close: true })], air: () => [],
    body: (m) => { m.cyl('z', 35, 35, 34, 0, 35, DARK).cyl('z', 35, 35, 29, 30, 10, 0xeef0ea, 0.01); }, parts: () => [{ k: 'mut', x: 0, y: 0, z: 41, needle: 24, turn: (st, io) => gauge(io.p('1')), color: RED }],
    sym: (g) => { circ(g, 0, 2, 13); arrow(g, -7, -5, 7, 9); line(g, 0, -11, 0, -18); },
    plate: (g) => { g.strokeStyle = g.fillStyle = '#20262a'; for (let i = 0; i <= 10; i++) { const a = Math.PI * 1.25 - i / 10 * Math.PI * 1.5, r = i % 2 ? 25 : 23; line(g, 27 * Math.cos(a), 27 * Math.sin(a), r * Math.cos(a), r * Math.sin(a)); if (!(i % 2)) txt(g, String(i), 18 * Math.cos(a), 18 * Math.sin(a), 6.5); } txt(g, 'bar', 0, -17, 5.5); } },
  // ================= Munkahengerek =================
  henger1: cylinder(false), henger2: cylinder(true),
  // ================= Szelepek =================
  sz32gomb: valve('3/2 szelep, nyomó\u00ADgombos', 'Nyomva tartva az 1-est a 2-esre nyitja, elengedve rugó zárja, és a 2-es a 3-ason leszellőzik. Alaphelyzetben nyitottra is állítható (Stop gombnak).', '32', 'gomb', 'rugo'),
  sz32kar: valve('3/2 szelep, karos', 'Reteszelt karos szelep: abban az állásban marad, amelyikbe kapcsolod.', '32', 'kar', 'rugo'),
  sz32gorgo: {
    name: '3/2 szelep, görgős', cat: CATS[2], prefix: 'S', size: [80, 80, 45], desc: 'Végállásszelep: a henger rúdján lévő bütyök nyomja be a felső görgőt. Tedd a rúd alá úgy, hogy a görgő a bütyök helyére essen.', params: [REST],
    ports: () => [air('2', -25, -40, DN, '2'), air('1', 0, -40, DN, '1'), air('3', 25, -40, DN, '3', EXH)], probe: () => ({ x: 0, y: 40, r: 14 }), air: (p, st) => v32(open32(p) ? !st.pos : st.pos), tick: (p, st) => { st.pos = st.on ? 1 : 0; },
    body: (m) => m.box(0, 5, 0, 80, 60, 45, ALU, 0.03).box(25, 65, 5, 30, 10, 35, DARK), parts: () => [{ k: 'gorgo', x: 0, y: 43, z: 10, r: 10, len: 25, shape: 'cyl', color: YELLOW, down: (st) => st.on }],
    sym: (g, p, st) => valveSym(g, 0, 0, 24, open32(p) ? [B32[1], B32[0]] : B32, AT32, 1, 'gorgo', 'rugo', st && (st.pos ? 0 : 1)),
  },
  sz32tek: valve('3/2 szelep, tekercses', 'Áram alatt az 1-est a 2-esre nyitja. Az elővezérléshez legalább 2 bar kell az 1-esen.', '32', 'tekercs', 'rugo'),
  sz52kar: valve('5/2 szelep, karos', 'Reteszelt karos szelep: egyik állásban a 4-es, a másikban a 2-es kap levegőt.', '52', 'kar', 'rugo'),
  sz52tek: valve('5/2 szelep, tekercs + rugó', 'Egytekercses szelep: áram alatt a 4-es, áram nélkül a 2-es kap levegőt. Az elővezérléshez legalább 2 bar kell az 1-esen.', '52', 'tekercs', 'rugo'),
  sz52ket: valve('5/2 szelep, két tekercses', 'Impulzusszelep: rövid jelre átvált, és az áram megszűnése után is ott marad. Az elővezérléshez legalább 2 bar kell az 1-esen.', '52', 'tekercs', 'tekercs'),
  sz52lev: valve('5/2 szelep, pneumatikus impulzus', 'Két levegőjellel (14 és 12) vezérelt szelep, megjegyzi az utolsó állását.', '52', 'levego', 'levego'),
  sz52levr: valve('5/2 szelep, pneumatikus + rugó', 'Amíg a 14-es vezérlőcsatlakozón nyomás van, a 4-es kap levegőt, utána rugó állítja vissza.', '52', 'levego', 'rugo'),
  sz53tek: valve('5/3 szelep, zárt középállás', 'Két tekercs, rugós középállás: áram nélkül minden zárt, a henger útközben is megáll.', '53', 'tekercs', 'tekercs'),
  // ================= Áramlás és logika =================
  fojto: {
    name: 'Fojtó-visszacsapó szelep', cat: CATS[3], prefix: 'F', size: [80, 60, 45], desc: 'Az 1 → 2 irány szabad, a 2 → 1 irány fojtott. A 2-est kösd a hengerre: így a távozó levegőt fojtja, és a mozgás egyenletes lesz.', params: [{ key: 'k', label: 'Nyitás', kind: 'num', min: 0, max: 100, step: 5, def: 25, unit: '%' }],
    ports: () => [air('1', -40, 0, LT, '1'), air('2', 40, 0, RT, '2')], air: (p) => [['1', '2', C, 1], ['2', '1', 0.001 + C * (p.k / 100) ** 1.5, 1]],
    body: (m) => { m.box(0, 10, 0, 80, 40, 45, 0x39424a, 0.03); }, parts: (p) => [cap('csavar', 0, 25, 8, YELLOW, { z: 15, len: 20, slotTurn: p.k })],
    sym: (g, p) => { g.strokeRect(-20, -13, 40, 26); line(g, -26, 0, -14, 0); line(g, 14, 0, 26, 0); line(g, -14, -7, 14, -7); line(g, -14, 7, 14, 7); line(g, -14, -7, -14, 7); line(g, 14, -7, 14, 7); g.beginPath(); g.arc(0, 1, 5, 1.1 * Math.PI, 1.9 * Math.PI); g.stroke(); g.beginPath(); g.arc(0, -15, 5, 0.1 * Math.PI, 0.9 * Math.PI); g.stroke(); arrow(g, -7, -13, 7, -1); circ(g, 0, 7, 2.4, true); line(g, -5, 11, 0, 7, -5, 3); }, light: true,
  },
  es: { name: 'ÉS-szelep (kétnyomású)', cat: CATS[3], prefix: 'V', size: [100, 60, 45], desc: 'A 2-esen csak akkor van nyomás, ha mindkét bemenete (X és Y) kap levegőt.', params: [], ports: () => [air('X', -50, 0, LT, 'X'), air('Y', 50, 0, RT, 'Y'), air('2', 0, 30, UP, '2')],
    air: (p, st) => [[st.pos ? 'Y' : 'X', '2', C]], tick: (p, st, io) => { const x = io.p('X'), y = io.p('Y'); if (x < y - 0.05) st.pos = 0; else if (y < x - 0.05) st.pos = 1; },
    body: (m) => m.box(0, 5, 0, 100, 50, 45, ALU, 0.03), sym: (g) => { g.strokeRect(-20, -10, 40, 20); line(g, -28, 0, -14, 0); line(g, 28, 0, 14, 0); line(g, -12, -7, -12, 7); line(g, 12, -7, 12, 7); line(g, -12, 0, 12, 0); line(g, 0, 10, 0, 17); } },
  vagy: { name: 'VAGY-szelep (váltószelep)', cat: CATS[3], prefix: 'V', size: [100, 60, 45], desc: 'A 2-esen akkor van nyomás, ha legalább az egyik bemenete (X vagy Y) levegőt kap.', params: [], ports: () => [air('X', -50, 0, LT, 'X'), air('Y', 50, 0, RT, 'Y'), air('2', 0, 30, UP, '2')],
    air: (p, st) => [[st.pos ? 'Y' : 'X', '2', C]], tick: (p, st, io) => { const x = io.p('X'), y = io.p('Y'); if (x > y + 0.05) st.pos = 0; else if (y > x + 0.05) st.pos = 1; },
    body: (m) => m.box(0, 5, 0, 100, 50, 45, 0x9fb4c4, 0.03), sym: (g) => { g.strokeRect(-20, -10, 40, 20); line(g, -28, 0, -14, 0); line(g, 28, 0, 14, 0); circ(g, 0, 0, 5); line(g, -14, 6, -7, 0, -14, -6); line(g, 14, 6, 7, 0, 14, -6); line(g, 0, 5, 0, 17); } },
  gyors: { name: 'Gyorsleürítő szelep', cat: CATS[3], prefix: 'V', size: [80, 60, 45], desc: 'A hengerből (2) távozó levegő itt, a 3-ason fúj ki, nem kell visszamennie a szelepig: gyorsabb a mozgás.', params: [], ports: () => [air('1', -40, 0, LT, '1'), air('2', 40, 0, RT, '2'), air('3', 0, -30, DN, '3', EXH)],
    air: (p, st) => (st.pos ? [['2', '3', 2.5 * C]] : [['1', '2', C]]), tick: (p, st, io) => { const d = io.p('2') - io.p('1'); if (d > 0.15) st.pos = 1; else if (d < 0.02) st.pos = 0; },
    body: (m) => m.box(0, 5, 0, 80, 50, 45, 0x39424a, 0.03), sym: (g) => { g.strokeRect(-18, -11, 36, 22); line(g, -26, 0, -9, 0); line(g, 9, 0, 26, 0); line(g, 0, -4, 0, -18); circ(g, 0, 0, 4); line(g, -9, 5, -4, 0, -9, -5); }, light: true },
  ido: Object.assign(valve('Időszelep (3/2, késleltetett)', 'A 12-es vezérlőjel megérkezése után a beállított idővel nyit az 1-esről a 2-esre. A jel megszűnésekor azonnal zár.', '32', 'ido', 'rugo'), { cat: CATS[3] }),
  // ================= Villamos ellátás és PLC =================
  tap: {
    name: 'Tápegység 24 V DC', cat: CATS[4], prefix: 'G', size: [140, 120, 50], max: 1, desc: 'Az L+ és M hüvelyek adják a 24 V-ot. Zárlatnál lekapcsol, és a hiba megszüntetéséig pirosan jelez.', params: [],
    ports: () => [-50, -25, 0].map((x, i) => el('L' + (i + 1), x, 5, 'L+', 'red', 50)).concat([-50, -25, 0].map((x, i) => el('M' + (i + 1), x, -30, 'M', 'blue', 50))), joins: () => [['L1', 'L2', 'L3'], ['M1', 'M2', 'M3']],
    supply: (p, st) => (is(st, 'be') ? ['L1', 'M1'] : null), ops: () => [{ k: 'be', x: 42.5, y: -12.5, w: 25, h: 45, label: 'Főkapcsoló', latch: true }],
    body: (m) => { m.soft(0, 0, 0, 140, 120, 50, 0x4a545c, 0.03).box(10, 95, 45, 120, 15, 5, 0x2f3a42); }, parts: () => [{ k: 'be', x: 42.5, y: -12.5, z: 50, w: 15, h: 35, len: 5, color: 0x1a1d1f, slideY: (st) => (is(st, 'be') ? 5 : -5) }, led(42.5, 27.5, 0x40e060, (st) => is(st, 'be') && !st.fault), led(57.5, 27.5, 0xff3020, (st) => st.fault)],
    plate: (g) => { g.fillStyle = '#f3f1e8'; txt(g, '24 V DC', -25, 43, 10); txt(g, 'L+', -62, 24, 7, 'left'); txt(g, 'M', -62, -12, 7, 'left'); txt(g, 'I', 60, 0, 8); txt(g, '0', 60, -24, 8); }, sym: (g) => { g.strokeRect(-20, -13, 40, 26); line(g, -20, -13, 20, 13); txt(g, '~', -10, 5, 12); txt(g, '=', 10, -5, 12); },
  },
  sorkapocs: { name: 'Potenciálelosztó', cat: CATS[4], prefix: 'X', size: [230, 70, 35], desc: 'Két sín, soronként nyolc összekötött hüvellyel. A pirosra az L+, a kékre az M kerüljön: innen ágaztathatod szét.', params: [],
    ports: () => [0, 1].flatMap((r) => Array.from({ length: 8 }, (_, i) => el((r ? 'M' : 'L') + (i + 1), -87.5 + i * 25, r ? -15 : 15, r ? 'M' : 'L+', r ? 'blue' : 'red', 35))), joins: () => [[1, 2, 3, 4, 5, 6, 7, 8].map((i) => 'L' + i), [1, 2, 3, 4, 5, 6, 7, 8].map((i) => 'M' + i)],
    body: (m) => m.soft(0, 0, 0, 230, 70, 35, 0xd5d8d4, 0.03).box(15, 45, 30, 200, 10, 5, 0xc62f27).box(15, 15, 30, 200, 10, 5, 0x2b62c2), plate: (g) => { g.fillStyle = '#23282c'; txt(g, 'L+', -108, 15, 7); txt(g, 'M', -108, -15, 7); }, sym: (g) => { for (const y of [6, -6]) { line(g, -30, y, 30, y); for (const x of [-20, -7, 7, 20]) circ(g, x, y, 1.8, true); } } },
  plc: {
    name: 'PLC', cat: CATS[4], prefix: 'PLC', size: (p) => ({ w: p.cpu === 's3' ? 440 : 300, h: 130, d: 50 }), max: 1, desc: 'A PLC be- és kimenetei. A program a TaltosPLC Studióban vagy a beépített PLC-ben fut. Az L+ és az M bekötése nélkül nem működik, a kimenetek 24 V-ot kapcsolnak az L+-ról.',
    params: [{ key: 'cpu', label: 'Típus', kind: 'sel', def: 'c6', options: { c6: 'Táltos C6 (9 DI / 6 DO)', s3: 'Táltos S3 (14 DI / 10 DO)' } }],
    ports: (p) => { const [i, o] = PLC_IO[p.cpu], x0 = -sizeOf('plc', p).w / 2 + 25; return [el('L+', x0, -40, 'L+', 'red', 50), el('M', x0 + 25, -40, 'M', 'blue', 50), ...DI(i).map((k, n) => el(k, x0 + 25 + n * 25 + (n > 7 ? 10 : 0), 40, k, 'black', 50)), ...DQ(o).map((k, n) => el(k, x0 + 75 + n * 25 + (n > 7 ? 10 : 0), -40, k, 'black', 50))]; },
    drivers: (p, st) => (st.power ? Object.keys(st.q).filter((k) => st.q[k]).map((k) => ['L+', k]) : []),
    body: (m, p, s) => m.soft(0, 0, 0, s.w, s.h, 50, 0xe4e4dd, 0.02).box(0, 45, 45, s.w, 40, 5, 0x3a444b, 0.03).box(10, 45, 45, 5, 40, 5, ORANGE),
    parts: (p) => PARTS.plc.ports(p).filter((x) => /^[IQ]/.test(x.k)).map((x) => led(x.x, x.k[0] === 'I' ? 15 : -15, 0x40e060, (st) => (x.k[0] === 'I' ? st.i[x.k] : st.power && st.q[x.k]))).concat([led(-sizeOf('plc', p).w / 2 + 25, 5, 0x40e060, (st) => st.power && st.state === 'RUN'), led(-sizeOf('plc', p).w / 2 + 25, -10, 0xf0a020, (st) => st.power && st.state !== 'RUN')]),
    plate: (g, p, it) => { const s = sizeOf('plc', p); g.fillStyle = '#f3f1e8'; txt(g, it.name, 20, 0, 12); g.fillStyle = '#23282c'; for (const x of PARTS.plc.ports(p)) txt(g, x.label, x.x, x.y > 0 ? 57 : -57, 7.5); g.fillStyle = '#f3f1e8'; txt(g, 'RUN', -s.w / 2 + 32, 5, 6, 'left'); txt(g, 'STOP', -s.w / 2 + 32, -10, 6, 'left'); }, sym: (g) => { g.strokeRect(-26, -13, 52, 26); txt(g, 'PLC', 0, 0, 13); }, own: true,
  },
  // ================= Kapcsolók, relék, lámpák =================
  gomb: button('Nyomógomb', 'S', false, 'Egy záró (13–14) és egy nyitó (21–22) érintkezővel.'), kapcsolo: button('Kapcsoló, reteszelt', 'S', true, 'Kattintásra vált, és úgy marad. Egy záró (13–14) és egy nyitó (21–22) érintkező.'),
  veszstop: { name: 'Vészstop', cat: CATS[5], prefix: 'S', size: [80, 100, 40], desc: 'Benyomva reteszel, újabb kattintás oldja. Két nyitó érintkező (11–12, 21–22): megnyomva megszakítják az áramkört.', params: [],
    ports: () => [el('11', -25, -15, '11', 'black', 40), el('12', -25, -40, '12', 'black', 40), el('21', 25, -15, '21', 'black', 40), el('22', 25, -40, '22', 'black', 40)], own: true, plate: (g) => pairPlate(g, ['11', '12', 'NC'], ['21', '22', 'NC']), ops: () => [{ k: 'be', x: 0, y: 25, w: 40, h: 40, label: 'Vészstop', latch: true }],
    contacts: (p, st) => (is(st, 'be') ? [] : [['11', '12'], ['21', '22']]), body: (m) => m.soft(0, 0, 0, 80, 100, 40, YELLOW, 0.03), parts: () => [cap('be', 0, 25, 20, RED, { z: 40, len: 20, push: (st) => is(st, 'be') })], sym: (g, p, st) => { contact(g, -10, 0, 'NC', st && is(st, 'be')); contact(g, 14, 0, 'NC', st && is(st, 'be')); line(g, -30, 0, -12, 0); circ(g, -32, 0, 4); } },
  lampa: { name: 'Jelzőlámpa', cat: CATS[5], prefix: 'H', size: [60, 90, 40], desc: 'Világít, ha az egyik kapcsa 24 V-ra, a másik az M-re kerül.', params: [{ key: 'color', label: 'Szín', kind: 'sel', def: 'green', options: colorOpts('green', 'red', 'yellow', 'blue', 'white') }],
    ports: () => [el('X1', -15, -30, 'X1', 'black', 40), el('X2', 15, -30, 'X2', 'black', 40)], loads: () => [['X', 'X1', 'X2']], body: (m) => m.soft(0, 0, 0, 60, 90, 40, 0x4a545c, 0.03).cyl('z', 30, 65, 18, 35, 5, DARK), parts: (p) => [cap('izzo', 0, 20, 14, COLORS[p.color][1], { z: 40, len: 10, glow: true, dim: 0.06, on: (st) => st.el.X })], sym: (g) => { circ(g, 0, 0, 11); line(g, -8, -8, 8, 8); line(g, -8, 8, 8, -8); line(g, 0, 11, 0, 18); line(g, 0, -11, 0, -18); } },
  rele: relay('Relé', 'K', false, 'Négy váltóérintkező: 11 a közös, 11–12 a nyitó (NC), 11–14 a záró (NO); a többi (21, 31, 41) ugyanígy.'), idorele: relay('Időrelé', 'KT', true, 'Két váltóérintkező (11–12 nyitó, 11–14 záró), beállítható késleltetéssel.'),
  // ================= Érzékelők =================
  reed: {
    name: 'Hengerérzékelő (mágneses)', cat: CATS[6], prefix: 'B', size: [80, 30, 30], host: true, desc: 'A hengerre pattintható: a dugattyú mágnesét érzékeli. Vidd egy henger fölé, és húzd a végállás helyére. Barna L+, kék M, fekete a jel.', params: [], ports: () => PNP(-30, 0, 20, 30), drivers: sensorEl.drivers,
    body: (m) => m.box(0, 5, 0, 80, 20, 30, 0x20262b, 0.03).box(0, 0, 5, 80, 5, 15, GREY), parts: () => [led(27.5, 7.5, 0xffb020, (st) => st.on, { z: 30 })], sym: (g, p, st) => sensorSym(g, p, st, 'M'),
  },
  vegallas: { name: 'Végálláskapcsoló, görgős', cat: CATS[6], prefix: 'S', size: [80, 80, 40], desc: 'A rúd bütyke nyomja be. Váltóérintkező: nyugalomban 1–2, benyomva 1–4 zár. Tedd a rúd alá.', params: [], probe: () => ({ x: 0, y: 40, r: 14 }), ports: () => [el('2', -25, -25, '2', 'black', 40), el('1', 0, -25, '1', 'black', 40), el('4', 25, -25, '4', 'black', 40)], own: true, plate: (g) => changePlate(g, -25),
    contacts: (p, st) => [['1', st.on ? '4' : '2']], body: (m) => m.soft(0, 0, 0, 80, 65, 40, 0x3f7a5a, 0.03).box(25, 65, 5, 30, 10, 30, DARK), parts: () => [{ k: 'gorgo', x: 0, y: 43, z: 10, r: 10, len: 20, shape: 'cyl', color: YELLOW, down: (st) => st.on }], sym: (g, p, st) => { changeSym(g, 6, -6, st && st.on, ['1', '2', '4']); circ(g, -16, 0, 3); line(g, -13, 0, 4, 0); } },
  induktiv: prox('Induktív érzékelő', 'Fémet érzékel közvetlen közelről, itt a rúd végén lévő bütyköt. Tedd a rúd alá.', 0xe2742b, 14, 'Fe'), optikai: prox('Optikai érzékelő', 'Tárgyreflexiós fotocella: a bütyköt messzebbről is látja.', 0x2f6fc4, 110, '⟶'),
  nyomaskap: { name: 'Nyomáskapcsoló', cat: CATS[6], prefix: 'B', size: [80, 80, 40], desc: 'Levegőnyomásból villamos jel: a beállított nyomás fölött az 1–4, alatta az 1–2 zár.', params: [{ key: 'p', label: 'Kapcsolási nyomás', kind: 'num', min: 0.5, max: 8, step: 0.5, def: 4, unit: 'bar' }],
    ports: () => [air('P', 0, -40, DN, 'P', { close: true }), el('2', -25, -10, '2', 'black', 40), el('1', 0, -10, '1', 'black', 40), el('4', 25, -10, '4', 'black', 40)], own: true, plate: (g) => { changePlate(g, -10); txt(g, 'P', 0, -30, 8); }, air: () => [], tick: (p, st, io) => { const v = io.p('P'); st.on = st.on ? v > p.p - 0.4 : v >= p.p; }, contacts: (p, st) => [['1', st.on ? '4' : '2']],
    body: (m) => m.soft(0, 5, 0, 80, 75, 40, 0x56707f, 0.03), parts: () => [led(27.5, 32.5, 0xffb020, (st) => st.on, { z: 40 })], sym: (g, p, st) => { changeSym(g, 8, -6, st && st.on, ['1', '2', '4']); g.strokeRect(-22, -6, 14, 12); line(g, -8, 0, 6, 0); txt(g, 'p', -15, 0, 9); } },
};

// ---- elemcsaládok ----
function cylinder(dbl) {
  return {
    name: dbl ? 'Kettős működésű henger' : 'Egyszeres működésű henger', cat: CATS[1], prefix: 'A', size: (p) => ({ w: p.stroke + 80, h: 40, d: 45 }), cyl: true, dbl,
    desc: dbl ? 'Az A kamrába adott levegő kitolja, a B kamráé behúzza a rudat. A sebességet a távozó levegő fojtásával állítsd.' : 'A levegő kitolja, a rugó visszahúzza a rudat, ha az A csatlakozó leszellőzik.',
    params: [{ key: 'stroke', label: 'Löket', kind: 'num', min: 80, max: 300, step: 20, def: 100, unit: 'mm' }, { key: 'side', label: 'Csatlakozók', kind: 'sel', def: 'alul', options: { alul: 'Alul', felul: 'Felül' } }],
    ports: (p) => { const w = p.stroke + 80, y = p.side === 'felul' ? 20 : -20, d = p.side === 'felul' ? UP : DN; return [air('A', -w / 2 + 15, y, d, 'A'), ...(dbl ? [air('B', w / 2 - 15, y, d, 'B')] : [])]; }, air: () => [],
    body: (m, p, s) => { m.box(0, 0, 5, 25, 40, 40, BLACK, 0.04).box(s.w - 25, 0, 5, 25, 40, 40, BLACK, 0.04).box(25, 0, 5, s.w - 50, 40, 40, ALU, 0.025).box(25, 5, 40, s.w - 50, 5, 5, 0x98a2a9).box(25, 30, 40, s.w - 50, 5, 5, 0x98a2a9).box(5, 5, 0, 15, 30, 5, GREY).box(s.w - 20, 5, 0, 15, 30, 5, GREY); },
    parts: (p) => { const w = p.stroke + 80; return [{ k: 'rud', x: w / 2 - p.stroke / 2 + 5, y: 0, z: 20, w: p.stroke + 10, h: 10, len: 10, color: 0xdfe5e8, slide: true }, { k: 'butyok', x: w / 2 + 20, y: 0, z: 10, w: 20, h: 2 * CYL_H, len: 30, color: ORANGE, slide: true }]; },
    sym: (g, p, st) => { const x = st ? st.x / p.stroke : 0; g.strokeRect(-34, -10, 44, 20); const px = -30 + 32 * x; line(g, px, -10, px, 10); line(g, px + 3, -10, px + 3, 10); line(g, px + 3, 2, px + 45, 2); line(g, px + 3, -2, px + 45, -2); line(g, px + 45, -5, px + 45, 5); line(g, -31, -10, -31, -17); if (dbl) line(g, 7, -10, 7, -17); else if (x < 0.85) spring(g, px + 4, 0, 5 - px, 7); },
  };
}
function valve(name, desc, kind, left, right) {
  const n5 = kind !== '32', coils = [left, right].filter((x) => x === 'tekercs').length, w = n5 ? 180 : 160, mid = n5 ? 100 : 80, e = w / 2 - 20, params = [];
  if (left === 'gomb' || (left === 'kar' && !n5)) params.push(REST);
  if (left === 'ido') params.push({ key: 't', label: 'Késleltetés', kind: 'num', min: 0.5, max: 30, step: 0.5, def: 2, unit: 's' });
  const ports = (n5 ? ports52 : ports32).slice();
  if (left === 'levego') ports.push(air('14', -w / 2, 0, LT, '14')); if (left === 'ido') ports.push(air('12', -w / 2, 0, LT, '12')); if (right === 'levego') ports.push(air('12', w / 2, 0, RT, '12'));
  if (left === 'tekercs') ports.push(...(n5 ? Y1 : Y1s)); if (right === 'tekercs') ports.push(...Y2);
  const h1 = left === 'tekercs' && hand('k1', -w / 2 + 15, '14'), h2 = right === 'tekercs' && hand('k2', w / 2 - 15, '12'), ops = [], parts = [];
  if (h1) { ops.push(h1.op); parts.push(h1.part); } if (h2) { ops.push(h2.op); parts.push(h2.part); }
  if (left === 'gomb') { ops.push({ k: 'be', x: -e, y: 0, w: 40, h: 40, label: 'Nyomógomb' }); parts.push(cap('be', -e, 0, 14, GREEN, { z: 40, push: (st) => is(st, 'be') })); }
  if (left === 'kar') { ops.push({ k: 'be', x: -e, y: 0, w: 40, h: 50, label: 'Kar', latch: true }); parts.push({ k: 'be', x: -e, y: 0, z: 40, w: 10, h: 45, len: 10, color: RED, turn: (st) => (is(st, 'be') ? -0.7 : 0.7) }); }
  if (h1) parts.push(led(-w / 2 + 32.5, 0, 0xffb020, (st) => st.el.Y1, { z: 45 })); if (h2) parts.push(led(w / 2 - 32.5, 0, 0xffb020, (st) => st.el.Y2, { z: 45 }));
  return {
    name, desc, cat: CATS[2], prefix: left === 'tekercs' || left === 'levego' ? 'V' : 'S', size: [w, 80, 45], params, ports: () => ports, ops: () => ops, parts: () => parts, coils,
    loads: () => [...(left === 'tekercs' ? [['Y1', 'Y1+', 'Y1-']] : []), ...(right === 'tekercs' ? [['Y2', 'Y2+', 'Y2-']] : [])],
    air: (p, st) => (kind === '32' ? v32(open32(p) ? !st.pos : st.pos) : kind === '52' ? v52(st.pos) : st.pos === 2 ? [] : v52(st.pos)),
    init: (st) => { st.pos = kind === '53' ? 2 : 0; },
    tick: (p, st, io, dt) => {
      const ok = pilot(st, 'p1', io.p('1'));          // elővezérlés: kell hozzá levegő
      let a = left === 'tekercs' ? ok && (st.el.Y1 || is(st, 'k1')) : left === 'levego' ? pilot(st, 'a', io.p('14')) : is(st, 'be'), b = right === 'tekercs' ? ok && (st.el.Y2 || is(st, 'k2')) : right === 'levego' ? pilot(st, 'b', io.p('12')) : false;
      if (left === 'ido') { st.t = pilot(st, 'a', io.p('12')) ? (st.t || 0) + dt : 0; a = st.t >= p.t; }
      if (kind === '53') st.pos = a && !b ? 1 : b && !a ? 0 : 2;
      else if (right === 'rugo') st.pos = a ? 1 : 0;
      else if (a && !b) st.pos = 1; else if (b && !a) st.pos = 0;
    },
    body: (m, p, s) => valveBody(m, s, left, right, mid),
    sym: (g, p, st) => (kind === '32' ? valveSym(g, 0, 0, 24, open32(p) ? [B32[1], B32[0]] : B32, AT32, 1, left, right, st && (st.pos ? 0 : 1)) : kind === '52' ? valveSym(g, 0, 0, 24, B52, AT52, 1, left, right, st && (st.pos ? 0 : 1)) : valveSym(g, 0, 0, 20, B53, AT52, 1, left, right, st && [2, 0, 1][st.pos])),
  };
}
function button(name, prefix, latch, desc) {
  return { name, prefix, desc, cat: CATS[5], size: [80, 100, 40], params: [{ key: 'color', label: 'Szín', kind: 'sel', def: latch ? 'black' : 'green', options: colorOpts('green', 'red', 'yellow', 'blue', 'white', 'black') }],
    ports: () => [el('13', -25, -15, '13', 'black', 40), el('14', -25, -40, '14', 'black', 40), el('21', 25, -15, '21', 'black', 40), el('22', 25, -40, '22', 'black', 40)], own: true, plate: (g) => pairPlate(g, ['13', '14', 'NO'], ['21', '22', 'NC']), ops: () => [{ k: 'be', x: 0, y: 25, w: 40, h: 40, label: name, latch }],
    contacts: (p, st) => (is(st, 'be') ? [['13', '14']] : [['21', '22']]), body: (m) => m.soft(0, 0, 0, 80, 100, 40, 0x4a545c, 0.03).cyl('z', 40, 75, 21, 35, 5, 0xa9b2b8),
    parts: (p) => [latch ? { k: 'be', x: 0, y: 25, z: 40, w: 10, h: 35, len: 15, color: COLORS[p.color][1], turn: (st) => (is(st, 'be') ? -0.7 : 0.7) } : cap('be', 0, 25, 15, COLORS[p.color][1], { z: 40, push: (st) => is(st, 'be') })],
    sym: (g, p, st) => { contact(g, -4, 0, 'NO', st && is(st, 'be')); contact(g, 20, 0, 'NC', st && is(st, 'be')); line(g, -20, 0, -7, 0); line(g, -20, -5, -20, 5); if (latch) line(g, -16, 0, -13, -4, -10, 0); } };
}
function relay(name, prefix, timed, desc) {
  const n = timed ? 2 : 4;
  return { name, prefix, desc, cat: CATS[5], size: [relayW(n), 150, 40], ports: () => relayPorts(n), own: true, loads: () => [['K', 'A1', 'A2']], contacts: (p, st) => relayContacts(n, st.on),
    params: timed ? [{ key: 'mode', label: 'Működés', kind: 'sel', def: 'be', options: { be: 'Meghúzásra késleltetett', ki: 'Elengedésre késleltetett' } }, { key: 't', label: 'Idő', kind: 'num', min: 0.1, max: 60, step: 0.1, def: 2, unit: 's' }] : [],
    tick: (p, st, io, dt) => { const k = st.el.K; if (!timed) { st.on = k; return; } if (p.mode === 'be') { st.t = k ? (st.t || 0) + dt : 0; st.on = st.t >= p.t; } else if (k) { st.t = p.t; st.on = true; } else { st.t = Math.max(0, (st.t || 0) - dt); st.on = st.t > 0; } },
    body: (m) => m.soft(0, 0, 0, relayW(n), 150, 40, timed ? 0x4c6a8c : 0x4a545c, 0.03), parts: () => [led(37.5, 67.5, 0x40e060, (st) => st.el.K), led(52.5, 67.5, 0xffb020, (st) => st.on)].map((x) => Object.assign(x, { z: 40 })),
    plate: (g, p) => {
      const e = relayW(n) / 2 - 35; line(g, -e, 50, -20, 50); line(g, 20, 50, e, 50); coil(g, 0, 50, p); txt(g, 'A1', 5 - e, 55.5, 7); txt(g, 'A2', e - 5, 55.5, 7);
      relayCol(n).forEach((c, i) => { const x = c + 14, y = -49; line(g, c, -55, x, -55, x, y); change(g, x, y, false); line(g, c, -25, x - 6, -25, x - 6, y + CO_H); line(g, c, 5, x + 8, 5, x + 8, y + CO_H); txt(g, `${i + 1}1`, c + 6, -60.5, 7); txt(g, `${i + 1}2`, c + 5, -19.5, 7); txt(g, `${i + 1}4`, c + 6.5, 10.5, 7); });
      dash(g, 0, 43, 0, -42.5); dash(g, relayCol(n)[0] + 13, -42.5, relayCol(n)[n - 1] + 12, -42.5);
    },
    sym: (g, p, st) => { const w = n > 2 ? 12 : 20, x0 = n > 2 ? -45 : -26, x = x0 + w + 11; coil(g, x0, 0, p, w); relayCol(n).forEach((c, i) => changeSym(g, x + i * 22, -6, st && st.on, [1, 2, 4].map((k) => `${i + 1}${k}`))); dash(g, x0 + w, 0, x - 1.5 + (n - 1) * 22, 0); } };
}
function prox(name, desc, color, range, mark) {
  const params = range > 50 ? [{ key: 'r', label: 'Érzékelési távolság', kind: 'num', min: 10, max: 200, step: 10, def: range, unit: 'mm' }] : [];
  return { name, desc, cat: CATS[6], prefix: 'B', size: [80, 80, 40], params, probe: (p) => ({ x: 0, y: 40, r: p.r || range }), ports: () => PNP(-25, -20, 25, 40), drivers: sensorEl.drivers,
    body: (m) => m.soft(0, 0, 0, 80, 60, 40, 0x39424a, 0.03).cyl('y', 40, 20, 11, 60, 15, 0xaab4bc, 0.03).cyl('y', 40, 20, 11, 75, 5, color, 0.02), parts: () => [led(25, 7.5, 0xffb020, (st) => st.on, { z: 40 })], sym: (g, p, st) => sensorSym(g, p, st, mark) };
}
// az érintkező fajtája a csatlakozó mellé (célkereszt, tulajdonságok)
export const contactKind = (type, k) => {
  const d = PARTS[type]; if (!d.contacts) return ''; const n = k.length > 1 ? k.slice(-1) : k;
  if (type === 'gomb' || type === 'kapcsolo') return k[0] === '1' ? 'záró (NO)' : 'nyitó (NC)'; if (type === 'veszstop') return 'nyitó (NC)';
  return /^[A-Z]/.test(k) ? '' : { 1: 'közös', 2: 'nyitó (NC)', 4: 'záró (NO)' }[n] || '';
};
// a névtábla (x, y, betűméret) és a rajzjel (x, y, nagyítás) helye az előlapon; dark: sötét test, világos felirat
const LOOK = {
  tapegyseg: { name: [12, -14, 9], dark: 1 }, eloszto: { name: [-80, -17, 8], sym: [0, -4, 0.8] }, tidom: { name: [0, -12, 7], sym: [0, 1, 0.7], dark: 1 }, mero: { name: [0, 11, 7] }, henger1: { cyl: 1 }, henger2: { cyl: 1 },
  sz32gorgo: { name: [-24, 23, 9], sym: [0, 0, 1] }, fojto: { name: [-23, -19, 8], sym: [0, -4, 0.85], dark: 1 }, es: { name: [-34, 21, 8], sym: [0, 0, 0.9] }, vagy: { name: [-34, 21, 8], sym: [0, 0, 0.9] }, gyors: { name: [-26, 21, 8], sym: [0, 2, 0.85], dark: 1 },
  tap: { name: [44, 43, 10], dark: 1 }, sorkapocs: { name: [107, 0, 7] }, plc: {}, gomb: { name: [-28, 42, 9], dark: 1 }, kapcsolo: { name: [-28, 42, 9], dark: 1 }, veszstop: { name: [-28, 42, 9] }, lampa: { name: [0, -1, 8], dark: 1 }, rele: { name: [0, 66, 11], dark: 1 }, idorele: { name: [0, 66, 11], dark: 1 },
  reed: { name: [27, -5, 7.5], dark: 1, bare: 1 }, vegallas: { name: [-28, 19, 8], dark: 1 }, induktiv: { name: [-22, 8, 9], dark: 1 }, optikai: { name: [-22, 8, 9], dark: 1 }, nyomaskap: { name: [-24, 34, 9], dark: 1 },
};
for (const [k, d] of Object.entries(PARTS)) d.look = LOOK[k] || (/^sz5/.test(k) ? { name: [0, 27, 9], sym: [0, 0, 1] } : { name: [-25, 27, 9], sym: [0, 0, 1] });
for (const d of Object.values(PARTS)) { d.ops = d.ops || (() => []); d.parts = d.parts || (() => []); d.params = d.params || []; }
export const defaults = (type) => Object.fromEntries(PARTS[type].params.map((d) => [d.key, d.def]));
export { CYL_H };
