// Gyakorlófal – elemkatalógus: méretek, csatlakozók, működés, voxelmodell, rajzjel. Megjelenítés nélkül, Node-ban is fut.
// Minden méret mm-ben, az elem közepétől; x jobbra, y felfelé, z a faltól kifelé. Egy voxel 5 mm.
import T from '../../../app/src/core.js';
import { Vox } from '../voxel.js';
import { lampParams, lampsOf } from '../lamps.js';

export const VX = 5, M = 4;                    // voxelméret (mm), a modell margója voxelben (csatlakozók, gombok)
export const ATM = '*';                        // a szabad levegő mint csomópont
const ALU = 0xc3cacf, GREY = 0x8d979e, DARK = 0x2b3035, BLACK = 0x1d2124, WHITE = 0xe9e7df, BLUE = 0x2f6fc4, ORANGE = 0xe58a1c, YELLOW = 0xe9b91d, GREEN = 0x37a551, RED = 0xd0342c;
export const COLORS = { green: ['Zöld', 0x37b558], red: ['Piros', 0xe0372c], yellow: ['Sárga', 0xf0c020], blue: ['Kék', 0x3f7fe8], white: ['Fehér', 0xf2f0e6], black: ['Fekete', 0x2b3035] };
const colorOpts = (...k) => Object.fromEntries(k.map((x) => [x, COLORS[x][0]]));

// ---- csatlakozók ----
const air = (k, x, y, dir, label, o) => Object.assign({ k, x, y, z: 25, dir, kind: 'air', label }, o);
const el = (k, x, y, label, color, z) => ({ k, x, y, z, dir: null, kind: 'el', label, color: color || 'black' });
// hálózati csatlakozó (TáltosNet): egy aljzatba egy kábel
const net = (k, x, y, label, z) => ({ k, x, y, z, dir: null, kind: 'net', label });
const hu = (v, d) => v.toLocaleString('hu', { minimumFractionDigits: d, maximumFractionDigits: d });
// RS485 (TáltosBus): egy csatlakozó, benne az A (zöld) és a B (piros) ér; két kábel mehet bele, így a busz továbbfűzhető
export const BUS_AB = 15, BUS_A = '#37a551', BUS_B = '#c62f27';      // az erek távolsága a közepétől (mm)
const bus = (k, x, y, z) => ({ k, x, y, z, dir: null, kind: 'bus', label: 'RS485' });
// többpólusú ipari csatlakozók a gépelemek bekötéséhez (Mester mód): egy kábel, benne minden ér
// M12: 1 = L+, 3 = M, 4 és 2 = jelek; M23: 1 = L+, 2 = M, 3..18 = jelek (8 csatorna, csatornánként kettő), 19 szabad; hc: 26 pólusú nehéz ipari csatlakozó, 3..26 = jelek; pwr: tápkábel, 1 = L+, 2 = M
const count = (n) => Array.from({ length: n }, (_, i) => String(i + 1));
export const PINS = { m8: ['1', '3', '4'], m12: count(4), m23: count(19), hc: count(26), pwr: count(2) };
export const PLUG_POWER = { m8: ['1', '3'], m12: ['1', '3'], m23: ['1', '2'], hc: ['1', '2'], pwr: ['1', '2'] }, PLUG_SIG = { m8: ['4'], m12: ['4', '2'], m23: PINS.m23.slice(2, 18), hc: PINS.hc.slice(2), pwr: [] };
// passzív elosztók és I/O szigetek: a kábel melyik erére jut az aljzatok egy-egy jele. 'X0' a gyűjtőkábel, a többi a gépek felé néz.
const ISLES = { m23: ['m23', 'm12', 8], hc12: ['hc', 'm12', 12], hc23: ['hc', 'm23', 2], y: ['m12', 'm12', 2] };
export function islandPins(mod) {
  const [t, s, n] = ISLES[mod], out = [], P = PLUG_POWER, sig = PLUG_SIG[t], per = Math.min(PLUG_SIG[s].length, sig.length / n); for (const j of [0, 1]) out.push(['X0.' + P[t][j], ...count(n).map((i) => `X${i}.${P[s][j]}`)]);
  for (let i = 0; i < n; i++) for (let j = 0; j < per; j++) out.push(['X0.' + sig[i * per + j], `X${i + 1}.${PLUG_SIG[s][j]}`]); return out;
}
// az I/O szigetek csatornái: X1..X8
const chan = (n) => 'X' + n;
// M12-es aljzat két külön csatornával: a .0 a 4-es, a .1 a 2-es ér. Egy aljzatba egy kábel megy: az M12-es mindkét csatornát viszi,
// az M8-as a .0-t (model.js: pinPairs)
const paired = (p, names) => Object.assign(p, { pair: names }), pairText = (g, p, t, size) => { for (const j of [0, 1]) txt(g, t[j], p.x + (j ? 1 : -1) * (t[0].length > 1 ? 11 : 8), p.y + 14, size); };
const POLES8 = [['1', '+24 V', 'red'], ['3', '0 V', 'blue'], ['4', 'jel', 'black']];      // M8-as, háromérintkezős
const POLES = [['1', '+24 V', 'red'], ['2', 'jel 2', 'white'], ['3', '0 V', 'blue'], ['4', 'jel 1', 'black']];      // M12-es (A kódolású) csatlakozó pólusai
const multi = (kind, k, x, y, label, z) => ({ k, x, y, z, dir: null, kind, label });
// a többpólusú csatlakozó érintkezői külön villamos pontok
export const pinPorts = (p) => (PINS[p.kind] ? PINS[p.kind].map((n) => Object.assign({}, p, { k: p.k + '.' + n, kind: 'el', of: p.k })) : [p]);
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
    else if (kind === 'tekercs') { const e = x + d * w * 0.6, W = w * 0.9; g.strokeRect(Math.min(x, e), yy, w * 0.6, h); line(g, e, yy + h * 0.1, x + d * w * 0.1, cy, e, yy + h * 0.9); g.strokeRect(Math.min(e, e + d * W), yy, W, h); line(g, e + d * W * 0.25, yy, e + d * W * 0.75, yy + h); }   // elővezérelt: levegős fokozat, kívül a tekercs
    else if (kind === 'retesz') { const a = (t, v) => [x + d * w * t, yy + h * v]; line(g, ...a(0, 0), ...a(1.1, 0), ...a(1.1, 1), ...a(0.85, 1), ...a(0.7, 0.55), ...a(0.55, 1), ...a(0.4, 0.55), ...a(0.25, 1), ...a(0, 1)); line(g, ...a(0.7, 0.55), ...a(0.7, 1.6)); }
    else if (kind === 'levego') { line(g, x + d * w * 1.1, cy, x + d * w * 0.5, cy); g.beginPath(); g.moveTo(x, cy); g.lineTo(x + d * w * 0.5, cy + h / 2); g.lineTo(x + d * w * 0.5, cy - h / 2); g.closePath(); g.stroke(); }
    else if (kind === 'gomb') { line(g, x, cy + h * 0.25, x + d * w, cy + h * 0.25); line(g, x, cy - h * 0.25, x + d * w, cy - h * 0.25); g.beginPath(); g.arc(x + d * w * 0.9, cy, h * 0.75, d > 0 ? -Math.PI / 2 : Math.PI / 2, d > 0 ? Math.PI / 2 : Math.PI * 1.5); g.closePath(); g.stroke(); }
    else if (kind === 'kar') { line(g, x, cy + h * 0.25, x + d * w, cy + h * 0.25); line(g, x, cy - h * 0.25, x + d * w, cy - h * 0.25); line(g, x + d * w, cy - h * 0.6, x + d * w, cy + h * 0.7); circ(g, x + d * w, cy + h * 1.0, h * 0.3); }
    else if (kind === 'gorgo') { line(g, x, cy + h * 0.2, x + d * w * 0.5, cy + h * 0.2); line(g, x, cy - h * 0.2, x + d * w * 0.5, cy - h * 0.2); circ(g, x + d * w * 0.85, cy, w * 0.35); circ(g, x + d * w * 0.85, cy, w * 0.1, true); }
  };
  side(left, x0, -1); side(right, x0 + n * s, 1);
}
// váltógolyó két ülék között: bal oldali bemenet, középen fel a 2-es
const shuttle = (g) => { line(g, -29, 0, -13, 0); check(g, -8, 0, 1, 3.4); line(g, -4.6, 0, 8, 0); line(g, 8, 6, 14, 0, 8, -6); circ(g, 0, 0, 1.4, true); line(g, 0, 0, 0, 19); };
// golyó és ülék: a nyíl hegye felől (dir = 1: balról jobbra) szabad az út, visszafelé zár
const check = (g, x, y, dir, r = 3.4) => { circ(g, x, y, r); line(g, x + dir * r * 0.9, y + r * 1.7, x - dir * r * 1.45, y, x + dir * r * 0.9, y - r * 1.7); };
// állítható fojtás a vezetéken
const throttle = (g, x, y, r = 5) => { g.beginPath(); g.arc(x, y - r * 1.35, r, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); g.beginPath(); g.arc(x, y + r * 1.35, r, 1.2 * Math.PI, 1.8 * Math.PI); g.stroke(); arrow(g, x - r, y - r * 1.5, x + r, y + r * 1.5, 3); };
const throttleCheck = (g, x, y, w, h, dir) => { line(g, x - w, y + h, x + w, y + h); throttle(g, x, y + h, h * 0.6); const r = h * 0.38; line(g, x - w, y + h, x - w, y - h, x - r * 1.4, y - h); line(g, x + r * 1.4, y - h, x + w, y - h, x + w, y + h); check(g, x, y - h, dir, r); circ(g, x - w, y + h, 1.2, true); circ(g, x + w, y + h, 1.2, true); };
// időzítő kapcsolás: fojtó-visszacsapó, légtartály, 3/2-es szelep; saját: a jel a szelep 1-eséről jön (differenciáló szelep)
function timeSym(g, boxes, free, act, own) {
  valveSym(g, 24, 0, 17, boxes, AT32, 1, 'levego', 'rugo', act); throttleCheck(g, -35, 0, 9, 5, free); line(g, -26, 5, -26, 0, -3.5, 0); line(g, -14, 0, -14, 4);
  g.beginPath(); g.arc(-14, 7, 3, 0, Math.PI); g.lineTo(-17, 4); g.arc(-14, 4, 3, Math.PI, 0); g.closePath(); g.stroke();
  if (own) { g.save(); g.setLineDash([2, 2]); line(g, 27.6 + 0.5, -12, -50, -12, -50, 5, -44, 5); g.restore(); } else line(g, -52, 5, -44, 5);
}
const AT32 = { 2: [0.3, 1], 1: [0.3, 0], 3: [0.7, 0] }, AT52 = { 4: [0.32, 1], 2: [0.68, 1], 5: [0.2, 0], 1: [0.5, 0], 3: [0.8, 0] };
const B32 = [[['1', '2'], ['3']], [['2', '3'], ['1']]], B52 = [[['1', '4'], ['2', '3'], ['5']], [['1', '2'], ['4', '5'], ['3']]];
const REST = { key: 'alap', label: 'Alaphelyzet', kind: 'sel', def: 'zart', options: { zart: 'Zárt (NC)', nyitott: 'Nyitott (NO)' } }, open32 = (p) => p.alap === 'nyitott';
const NC32 = [B32[1], B32[0]], box32 = (nyit) => (nyit ? NC32 : B32);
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
const BUS_FRAME = 0x7b3fa6, NET_GREEN = 0x1d6b40;
function sockets(m, ports) {
  for (const p of ports) {
    const x = q(p.x + m.w / 2) + M, y = q(p.y + m.h / 2) + M;
    if (p.kind === 'el') { const z = q(p.z); m.v.box(x - 2, y - 2, z - 1, 4, 4, 1, SOCK[p.color], 0.03).box(x - 1, y - 1, z - 1, 2, 2, 1, 0x060708, 0); continue; }
    if (p.kind === 'bus') { const z = q(p.z); m.v.box(x - 6, y - 3, z - 1, 12, 6, 1, BUS_FRAME, 0.03); for (const [d, c] of [[-3, 0x37a551], [3, SOCK.red]]) m.v.box(x + d - 2, y - 2, z - 1, 4, 4, 1, c, 0.03).box(x + d - 1, y - 1, z - 1, 2, 2, 1, 0x060708, 0); continue; }
    if (p.kind === 'hc') { const z = q(p.z); m.v.box(x - 7, y - 4, z - 1, 14, 8, 2, 0x9aa4ab, 0.03).box(x - 6, y - 3, z, 12, 6, 1, 0x15181a, 0); for (let i = 0; i < 10; i++) m.v.box(x - 5 + (i % 5) * 2, y - 2 + ((i / 5) | 0) * 2, z, 1, 1, 1, ORANGE, 0); continue; }
    if (PINS[p.kind]) { const z = q(p.z), r = p.kind === 'm23' ? 5 : p.kind === 'm8' ? 2.5 : 3; if (p.kind === 'm8') { m.v.cyl('z', x, y, r, z - 1, 2, 0xb9c2c8, 0.03).box(x - 1, y - 1, z, 2, 2, 1, 0x15181a, 0); continue; } m.v.cyl('z', x, y, r, z - 1, 2, 0xb9c2c8, 0.03).cyl('z', x, y, r - 1, z, 1, 0x15181a, 0); m.v.box(x - 1, y - 1, z, 2, 2, 1, { m12: 0xe0b51c, pwr: RED }[p.kind] || ORANGE, 0); continue; }
    if (p.kind === 'net') { const z = q(p.z); m.v.box(x - 2, y - 2, z - 1, 4, 4, 1, NET_GREEN, 0.02).box(x - 1, y - 1, z - 1, 2, 2, 1, 0x060708, 0); continue; }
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
    else m.box(x, 20, 5, w - 5, s.h - 40, 35, GREY, 0.05).box(r ? x + w - 10 : x, 25, 10, 5, s.h - 50, 25, DARK);
  };
  end(left, 0, x0, false); end(right, s.w - x0, x0, true);
}
const timerBody = (m) => m.box(5, 5, 0, 150, 70, 45, ALU, 0.03).box(0, 15, 5, 5, 50, 35, 0x4c6a8c).box(155, 15, 5, 5, 50, 35, 0x4c6a8c).box(5, 70, 45, 45, 5, 5, 0x4c6a8c).box(110, 70, 45, 45, 5, 5, 0x4c6a8c);
const TOWER = 75;                              // jelzőoszlop: a sorkapocsdoboz és a szár magassága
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
const coil = (g, x, y, p, mode, w = 20) => { g.strokeRect(x - w, y - 7, 2 * w, 14); if (!mode) return; g.strokeRect(x - 20, y - 7, 9, 14); if (mode === 'be') line(g, x - 20, y - 7, x - 11, y + 7), line(g, x - 20, y + 7, x - 11, y - 7); else g.fillRect(x - 20, y - 7, 9, 14); txt(g, p.t.toLocaleString('hu') + ' s', x + 4.5, y, 7.5); };
const relayContacts = (n, on) => { const out = []; for (let i = 1; i <= n; i++) out.push([`${i}1`, on ? `${i}4` : `${i}2`]); return out; };
// a klímakészülékek jele: bordás radiátor, felszálló pára, ventilátorlapátok
const ICON = {
  heat: (g) => { for (let i = 0; i < 5; i++) g.strokeRect(-11 + i * 4.4, -7, 4.4, 14); },
  mist: (g) => { for (const x of [-7, 0, 7]) { g.beginPath(); for (let i = 0; i <= 12; i++) g.lineTo(x + 2.2 * Math.sin(i * 0.9), -7 + i * 1.2); g.stroke(); } },
  vent: (g) => { for (let i = 0; i < 3; i++) { g.save(); g.rotate(i * Math.PI * 2 / 3); g.beginPath(); g.ellipse(0, -5, 2.4, 5, 0, 0, 7); g.stroke(); g.restore(); } },
};
const DI = (n) => Array.from({ length: n }, (_, i) => `I${i >> 3}.${i & 7}`), DQ = (n) => Array.from({ length: n }, (_, i) => `Q${i >> 3}.${i & 7}`);
// a falra tehető PLC-k: [bemenetek, kimenetek, szélesség, magasság] és a hozzájuk tartozó CPU-típus a Studióban
const PLC_IO = { c6: [9, 6, 300, 130], s3: [14, 10, 440, 130], sim32: [32, 32, 930, 130], sim64: [64, 64, 930, 230] };
export const PLC_CPU = { c6: 'taltos-c6', s3: 'taltos-s3', sim32: 'taltos-sim', sim64: 'taltos-sim' };
// soronként 32 kapocs, bájtonként kis hézaggal; a bemenetek felül, a kimenetek alul
const PLC_PORTS = Object.fromEntries(Object.entries(PLC_IO).map(([k, [i, o, w, h]]) => {
  const x0 = 25 - w / 2, y0 = h / 2 - 25, at = (dir, x) => (n) => [x + (n % 32) * 25 + ((n % 32) >> 3) * 10, dir * (y0 - (n >> 5) * 50)], I = at(1, x0 + 25), Q = at(-1, x0 + 75);
  return [k, [el('L+', x0, -y0, 'L+', 'red', 50), el('M', x0 + 25, -y0, 'M', 'blue', 50), ...DI(i).map((t, n) => el(t, ...I(n), t, 'black', 50)), ...DQ(o).map((t, n) => el(t, ...Q(n), t, 'black', 50)),
    // RS485 a szabad sarokban, a hálózati aljzat a középső sávban
    bus('RS', w / 2 - 35, (i > 14 ? 1 : -1) * y0, 50), net('NET', w / 2 - 20, 0, 'NET', 50)]];
}));
const busText = (g, p, dy, h) => { txt(g, 'A', p.x - BUS_AB, p.y + dy, h); txt(g, 'B', p.x + BUS_AB, p.y + dy, h); txt(g, 'RS485', p.x, p.y + dy, h * 0.7); };
const HMI_SIZE = { m7: [160, 97], m10: [220, 132], m15: [320, 192] };      // a kijelző képe (mm)
const SWW = { 5: 190, 8: 270 };                 // a switch szélessége (mm)
const CYL_H = 30;                              // a bütyök fele a rúdra merőlegesen

export const DUCT = 60, COMB = 20;      // a vezetékcsatorna szélessége és mélysége, a fésű osztása (mm)
export const CATS = ['Levegőellátás', 'Munkahengerek', 'Szelepek', 'Áramlás és logika', 'Villamos ellátás és PLC', 'Kapcsolók, relék, lámpák', 'Érzékelők', 'A szoba klímája'];
// a működtetők rajzának szélessége a szelepnégyzet arányában (a rugó rálóghat a világos végre)
const SIDE = { rugo: 0.25, tekercs: 0.75, retesz: 0.55, levego: 0.55, gomb: 0.77, kar: 0.63 };
const RIO_X = (k) => -55 + (k % 8) * 31, RIO_Y = [62, 22, -22, -62], M12_IO = (from) => [0, 1, 2, 3].flatMap((i) => ['4', '2'].map((n) => `X${from + i}.${n}`));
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
    sym: (g, p) => { g.beginPath(); g.moveTo(-42, 6); g.lineTo(-42, -6); g.lineTo(-32, 0); g.closePath(); g.fill(); line(g, -32, 0, -9, 0); g.strokeRect(-9, -9, 18, 18); arrow(g, -9, 0, 9, 0); line(g, 9, 0, 30, 0); g.save(); g.translate(0, 9); g.rotate(Math.PI / 2); spring(g, 0, 0, 13, 4); arrow(g, 1, -7, 12, 7, 3); g.restore(); g.save(); g.setLineDash([2, 2]); line(g, 18, 0, 18, -14, 0, -14, 0, -9); g.restore(); txt(g, p.p.toLocaleString('hu') + ' bar', 30, 12, 8); },   // nyomáscsökkentő szelep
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
  sz32gomb: valve('3/2-es szelep, nyomó\u00ADgombos', 'Nyomva tartva az 1-est a 2-esre nyitja, elengedve rugó zárja, és a 2-es a 3-ason leszellőzik. Alaphelyzetben nyitottra is állítható (Stop gombnak).', '32', 'gomb', 'rugo'),
  sz32kar: valve('3/2-es szelep, kézikaros', 'Reteszelt kézikaros szelep: abban az állásban marad, amelyikbe kapcsolod.', '32', 'kar', 'retesz'),
  sz32gorgo: {
    name: '3/2-es szelep, görgős', cat: CATS[2], prefix: 'S', size: [80, 80, 45], desc: 'Végállásszelep: a henger rúdján lévő bütyök nyomja be a felső görgőt. Tedd a rúd alá úgy, hogy a görgő a bütyök helyére essen.', params: [REST],
    ports: () => [air('2', -25, -40, DN, '2'), air('1', 0, -40, DN, '1'), air('3', 25, -40, DN, '3', EXH)], probe: () => ({ x: 0, y: 40, r: 14 }), air: (p, st) => v32(open32(p) ? !st.pos : st.pos), tick: (p, st) => { st.pos = st.on ? 1 : 0; },
    body: (m) => m.box(0, 5, 0, 80, 60, 45, ALU, 0.03).box(25, 65, 5, 30, 10, 35, DARK), parts: () => [{ k: 'gorgo', x: 0, y: 43, z: 10, r: 10, len: 25, shape: 'cyl', color: YELLOW, down: (st) => st.on }],
    sym: (g, p, st) => valveSym(g, 0, 0, 24, box32(open32(p)), AT32, 1, 'gorgo', 'rugo', st && (st.pos ? 0 : 1)),
  },
  sz32tek: valve('3/2-es szelep, elektromos, monostabil', 'Egy tekercs, rugós visszatérítés: áram alatt az 1-est a 2-esre nyitja. Az elővezérléshez legalább 2 bar kell az 1-esen.', '32', 'tekercs', 'rugo'),
  sz32ket: valve('3/2-es szelep, elektromos, bistabil', 'Két tekercs (impulzusszelep): rövid jelre átvált, és az áram megszűnése után is ott marad. A 12-es oldal nyit, a 10-es zár. Az elővezérléshez legalább 2 bar kell az 1-esen.', '32', 'tekercs', 'tekercs'),
  sz32levr: valve('3/2-es szelep, pneumatikus, monostabil', 'Rugós visszatérítés: amíg a 12-es vezérlőcsatlakozón nyomás van, az 1-es a 2-esre nyit.', '32', 'levego', 'rugo'),
  sz32lev: valve('3/2-es szelep, pneumatikus, bistabil', 'Két levegőjellel vezérelt impulzusszelep: a 12-es nyit, a 10-es zár, és megjegyzi az utolsó állását.', '32', 'levego', 'levego'),
  sz52kar: valve('5/2-es szelep, kézikaros', 'Reteszelt kézikaros szelep: egyik állásban a 4-es, a másikban a 2-es kap levegőt.', '52', 'kar', 'retesz'),
  sz52tek: valve('5/2-es szelep, elektromos, monostabil', 'Egy tekercs, rugós visszatérítés: áram alatt a 4-es, áram nélkül a 2-es kap levegőt. Az elővezérléshez legalább 2 bar kell az 1-esen.', '52', 'tekercs', 'rugo'),
  sz52ket: valve('5/2-es szelep, elektromos, bistabil', 'Két tekercs (impulzusszelep): rövid jelre átvált, és az áram megszűnése után is ott marad. Az elővezérléshez legalább 2 bar kell az 1-esen.', '52', 'tekercs', 'tekercs'),
  sz52lev: valve('5/2-es szelep, pneumatikus, bistabil', 'Két levegőjellel (14 és 12) vezérelt impulzusszelep: rövid jelre átvált, és megjegyzi az utolsó állását.', '52', 'levego', 'levego'),
  sz52levr: valve('5/2-es szelep, pneumatikus, monostabil', 'Rugós visszatérítés: amíg a 14-es vezérlőcsatlakozón nyomás van, a 4-es kap levegőt, utána rugó állítja vissza.', '52', 'levego', 'rugo'),
  sz53tek: valve('5/3-as szelep, elektromos, középen zárt', 'Két tekercs, rugós középállás: áram nélkül minden út zárt, a henger útközben is megáll.', '53', 'tekercs', 'tekercs'),
  // ================= Áramlás és logika =================
  fojto: {
    name: 'Fojtó-visszacsapó szelep', cat: CATS[3], prefix: 'F', size: [80, 60, 45], desc: 'Az 1 → 2 irány szabad, a 2 → 1 irány fojtott. A 2-est kösd a hengerre: így a távozó levegőt fojtja, és a mozgás egyenletes lesz.', params: [{ key: 'k', label: 'Nyitás', kind: 'num', min: 0, max: 100, step: 5, def: 25, unit: '%' }],
    ports: () => [air('1', -40, 0, LT, '1'), air('2', 40, 0, RT, '2')], air: (p) => [['1', '2', C, 1], ['2', '1', 0.001 + C * (p.k / 100) ** 1.5, 1]],
    body: (m) => { m.box(0, 10, 0, 80, 40, 45, 0x39424a, 0.03); }, parts: (p) => [cap('csavar', 0, 25, 8, YELLOW, { z: 15, len: 20, slotTurn: p.k })],
    sym: (g) => { g.strokeRect(-20, -13, 40, 26); line(g, -28, 6, -13, 6); line(g, 13, 6, 28, 6); throttleCheck(g, 0, 0, 13, 6, 1); }, light: true,
  },
  es: { name: '„ÉS” szelep', cat: CATS[3], prefix: 'V', size: [100, 60, 45], desc: 'A 2-esen csak akkor van nyomás, ha mindkét bemenete kap levegőt.', params: [], ports: () => [air('X', -50, 0, LT, '1'), air('Y', 50, 0, RT, '1'), air('2', 0, 30, UP, '2')],
    air: (p, st) => [[st.pos ? 'Y' : 'X', '2', C]], tick: (p, st, io) => { const x = io.p('X'), y = io.p('Y'); if (x < y - 0.05) st.pos = 0; else if (y < x - 0.05) st.pos = 1; },
    body: (m) => m.box(0, 5, 0, 100, 50, 45, ALU, 0.03), sym: (g) => { g.strokeRect(-20, -12, 40, 24); line(g, -29, 0, -20, 0); line(g, 29, 0, 20, 0); line(g, -13, -7, -13, 7); line(g, 13, -7, 13, 7); line(g, -13, 0, 13, 0); for (const x of [-6.5, 6.5]) { line(g, x, 12, x, 7); line(g, x, -12, x, -7); } line(g, 0, 12, 0, 19); } },
  vagy: { name: '„VAGY” szelep', cat: CATS[3], prefix: 'V', size: [100, 60, 45], desc: 'A 2-esen akkor van nyomás, ha legalább az egyik bemenete levegőt kap.', params: [], ports: () => [air('X', -50, 0, LT, '1'), air('Y', 50, 0, RT, '1'), air('2', 0, 30, UP, '2')],
    air: (p, st) => [[st.pos ? 'Y' : 'X', '2', C]], tick: (p, st, io) => { const x = io.p('X'), y = io.p('Y'); if (x > y + 0.05) st.pos = 0; else if (y > x + 0.05) st.pos = 1; },
    body: (m) => m.box(0, 5, 0, 100, 50, 45, 0x9fb4c4, 0.03), sym: (g) => { g.strokeRect(-20, -12, 40, 24); shuttle(g); line(g, 14, 0, 29, 0); } },
  gyors: { name: 'Gyorsleürítő szelep', cat: CATS[3], prefix: 'V', size: [80, 60, 45], desc: 'A hengerből (2) távozó levegő itt, a 3-ason fúj ki, nem kell visszamennie a szelepig: gyorsabb a mozgás.', params: [], ports: () => [air('1', -40, 0, LT, '1'), air('2', 40, 0, RT, '2'), air('3', 0, -30, DN, '3', EXH)],
    air: (p, st) => (st.pos ? [['2', '3', 2.5 * C]] : [['1', '2', C]]), tick: (p, st, io) => { const d = io.p('2') - io.p('1'); if (d > 0.15) st.pos = 1; else if (d < 0.02) st.pos = 0; },
    body: (m) => m.box(0, 5, 0, 80, 50, 45, 0x39424a, 0.03), sym: (g) => { g.save(); g.translate(-6, 0); g.strokeRect(-20, -12, 40, 24); shuttle(g); line(g, 14, 0, 20, 0); g.strokeRect(20, -5, 13, 10); line(g, 24, -5, 24, -1); line(g, 29, -5, 29, -1); line(g, 26.5, 5, 26.5, 1); g.beginPath(); g.moveTo(33, 3.5); g.lineTo(38, 0); g.lineTo(33, -3.5); g.closePath(); g.stroke(); g.setLineDash([2, 2]); line(g, 0, 16, 27, 16, 27, 5); g.restore(); }, light: true },
  vissza: { name: 'Visszacsapó szelep', cat: CATS[3], prefix: 'V', size: [80, 50, 45], desc: 'Az 1 → 2 irányban átengedi a levegőt, visszafelé zár. A rugós változat csak 0,3 bar nyomáskülönbség fölött nyit, így biztosabban zár.', params: [{ key: 'fajta', label: 'Kivitel', kind: 'sel', def: 'sima', options: { sima: 'Egyszerű', rugos: 'Rugós' } }],
    ports: () => [air('1', -40, 0, LT, '1'), air('2', 40, 0, RT, '2')], air: (p) => [['1', '2', C, 1, p.fajta === 'rugos' ? 0.3 : 0]],
    body: (m) => m.box(0, 5, 0, 80, 40, 45, 0x39424a, 0.03), sym: (g, p) => { const k = p.fajta === 'rugos'; line(g, -26, 0, -6, 0); check(g, 0, 0, 1, 4.2); if (k) spring(g, 4.2, 0, 13, 5); line(g, k ? 17.2 : 4.2, 0, 26, 0); }, light: true },
  ido: {
    name: 'Pneumatikus időzítő', cat: CATS[3], prefix: 'KT', size: [160, 80, 45], desc: 'Fojtó-visszacsapó, légtartály és 3/2-es szelep egy házban. A 12-es vezérlőjelet a beállított idővel késlelteti: meghúzáskor vagy elengedéskor.',
    params: [{ key: 't', label: 'Késleltetés', kind: 'num', min: 0.5, max: 30, step: 0.5, def: 2, unit: 's' }, { key: 'mode', label: 'Működés', kind: 'sel', def: 'be', options: { be: 'Meghúzásra késleltetett', ki: 'Elengedésre késleltetett' } }, REST],
    ports: () => [...ports32, air('12', -80, 0, LT, '12')], air: (p, st) => v32(open32(p) ? !st.pos : st.pos),
    tick: (p, st, io, dt) => { const on = pilot(st, 'a', io.p('12')); if (p.mode === 'be') { st.t = on ? (st.t || 0) + dt : 0; st.pos = st.t >= p.t ? 1 : 0; } else { st.t = on ? p.t : Math.max(0, (st.t || 0) - dt); st.pos = st.t > 0 ? 1 : 0; } },
    body: timerBody, sym: (g, p, st) => { timeSym(g, box32(open32(p)), p.mode === 'be' ? -1 : 1, st && (st.pos ? 0 : 1)); txt(g, p.t.toLocaleString('hu') + ' s', -35, -13.5, 6.5); },
  },
  diff: {
    name: 'Differenciáló szelep', cat: CATS[3], prefix: 'V', size: [160, 80, 45], desc: 'Tartós jelből rövid impulzust ad: amikor az 1-esre nyomás érkezik, a 2-es azonnal levegőt kap, majd a beállított idő után lezár és leszellőzik. Új impulzushoz az 1-esnek előbb le kell szellőznie. Jelátfedés ellen a bistabil szelepek elé való.',
    params: [{ key: 't', label: 'Impulzus hossza', kind: 'num', min: 0.1, max: 5, step: 0.1, def: 0.5, unit: 's' }],
    ports: () => ports32, air: (p, st) => v32(!st.pos), tick: (p, st, io, dt) => { st.t = pilot(st, 'a', io.p('1')) ? (st.t || 0) + dt : 0; st.pos = st.t >= p.t ? 1 : 0; },
    body: timerBody, sym: (g, p, st) => { timeSym(g, NC32, -1, st && (st.pos ? 0 : 1), true); txt(g, p.t.toLocaleString('hu') + ' s', -35, 14.5, 6.5); },
  },
  latjelzo: { name: 'Pneumatikus látjelző', cat: CATS[3], prefix: 'H', size: [60, 80, 40], desc: 'Áram nélküli jelzés: színes, amíg a rákötött cső nyomás alatt van, és fekete, ha leszellőzött.', params: [{ key: 'color', label: 'Szín', kind: 'sel', def: 'green', options: colorOpts('green', 'red', 'yellow', 'blue', 'white') }],
    ports: () => [air('1', 0, -40, DN, '1', { close: true })], air: () => [], tick: (p, st, io) => { st.on = pilot(st, 'a', io.p('1')); }, body: (m) => m.soft(0, 0, 0, 60, 80, 40, ALU, 0.03).cyl('z', 30, 50, 18, 35, 5, DARK),
    parts: (p) => [cap('szem', 0, 10, 14, BLACK, { z: 40, len: 5 }), cap('jel', 0, 10, 14, COLORS[p.color][1], { z: 41, len: 10, show: (st) => st.on })], sym: (g, p, st) => { if (st && st.on) { g.save(); g.globalAlpha = 0.35; circ(g, 0, 3, 11, true); g.restore(); } circ(g, 0, 3, 11); line(g, -8, -5, 8, 11); line(g, -8, 11, 8, -5); line(g, 0, -8, 0, -18); g.beginPath(); g.moveTo(-3.5, -14); g.lineTo(3.5, -14); g.lineTo(0, -8); g.closePath(); g.stroke(); } },
  // ================= Villamos ellátás és PLC =================
  tap: {
    name: 'Tápegység 24 V DC', cat: CATS[4], prefix: 'G', size: [140, 120, 50], max: 1, many: true, desc: 'Az L+ és M hüvelyek adják a 24 V-ot. Zárlatnál lekapcsol, és a hiba megszüntetéséig pirosan jelez.', params: [],
    ports: () => [-50, -25, 0].map((x, i) => el('L' + (i + 1), x, 5, 'L+', 'red', 50)).concat([-50, -25, 0].map((x, i) => el('M' + (i + 1), x, -30, 'M', 'blue', 50))), joins: () => [['L1', 'L2', 'L3'], ['M1', 'M2', 'M3']],
    supply: (p, st) => (is(st, 'be') ? ['L1', 'M1'] : null), ops: () => [{ k: 'be', x: 42.5, y: -12.5, w: 25, h: 45, label: 'Főkapcsoló', latch: true }],
    body: (m) => { m.soft(0, 0, 0, 140, 120, 50, 0x4a545c, 0.03).box(10, 95, 45, 120, 15, 5, 0x2f3a42); }, parts: () => [{ k: 'be', x: 42.5, y: -12.5, z: 50, w: 15, h: 35, len: 5, color: 0x1a1d1f, slideY: (st) => (is(st, 'be') ? 5 : -5) }, led(42.5, 27.5, 0x40e060, (st) => is(st, 'be') && !st.fault && !st.burnt), led(57.5, 27.5, 0xff3020, (st) => st.fault || (st.burnt && performance.now() % 700 < 350))],
    plate: (g) => { g.fillStyle = '#f3f1e8'; txt(g, '24 V DC', -25, 43, 10); txt(g, 'L+', -62, 24, 7, 'left'); txt(g, 'M', -62, -12, 7, 'left'); txt(g, 'I', 60, 0, 8); txt(g, '0', 60, -24, 8); }, sym: (g) => { g.strokeRect(-20, -13, 40, 26); line(g, -20, -13, 20, 13); txt(g, '~', -10, 5, 12); txt(g, '=', 10, -5, 12); },
  },
  sorkapocs: { name: 'Potenciál\u00ADelosztó', cat: CATS[4], prefix: 'X', size: [230, 70, 35], desc: 'Két sín, soronként nyolc összekötött hüvellyel. A pirosra az L+, a kékre az M kerüljön: innen ágaztathatod szét.', params: [],
    ports: () => [0, 1].flatMap((r) => Array.from({ length: 8 }, (_, i) => el((r ? 'M' : 'L') + (i + 1), -87.5 + i * 25, r ? -15 : 15, r ? 'M' : 'L+', r ? 'blue' : 'red', 35))), joins: () => [[1, 2, 3, 4, 5, 6, 7, 8].map((i) => 'L' + i), [1, 2, 3, 4, 5, 6, 7, 8].map((i) => 'M' + i)],
    body: (m) => m.soft(0, 0, 0, 230, 70, 35, 0xd5d8d4, 0.03).box(15, 45, 30, 200, 10, 5, 0xc62f27).box(15, 15, 30, 200, 10, 5, 0x2b62c2), plate: (g) => { g.fillStyle = '#23282c'; txt(g, 'L+', -108, 15, 7); txt(g, 'M', -108, -15, 7); }, sym: (g) => { for (const y of [6, -6]) { line(g, -30, y, 30, y); for (const x of [-20, -7, 7, 20]) circ(g, x, y, 1.8, true); } } },
  // ---- átmenet a gép csatlakozói és a szekrény vezetékei között (Mester mód) ----
  m12kapocs: multiTerm('m12'), m23kapocs: multiTerm('m23'), hckapocs: multiTerm('hc'),
  // passzív I/O sziget: a gyűjtőkábel ereit osztja szét gépoldali aljzatokra; saját tápja nincs, a 24 V a gyűjtőkábelen jön
  m12sziget: {
    name: 'I/O sziget aljzatokkal', cat: CATS[4], prefix: 'IS', mester: true, own: true, passive: true, central: true, size: (p) => ({ w: { m23: 280, hc12: 380, hc23: 230, y: 150 }[p.mod], h: p.mod === 'y' ? 90 : 140, d: 45 }),
    desc: 'Nyolc M12-es aljzat (X1–X8), mindegyiken két csatorna: X1.0 és X1.1. Egy aljzatba egy kábel megy: az M12-es kétjeles mindkét csatornát használja, az M8-as egyjeles a .0-t. Két egyjeles készülékhez tegyél elé M12-ből két M8-asra bontó átalakítót. Hogy bemenet vagy kimenet, azt az dönti el, hová kötöd a PLC-n. A jelek egyetlen M23-as kábelen mennek a gépszekrénybe. Saját táp nem kell hozzá: a 24 V a gyűjtőkábelen érkezik, a sorkapcsos sziget központi L+ és M kapcsáról.',
    params: [{ key: 'mod', label: 'Kivitel', kind: 'sel', def: 'm23', old: ['hc12', 'hc23', 'y'], show: (p) => p.mod !== 'm23', options: { m23: 'M23 → 8 × M12', hc12: '26 pólus → 12 × M12', hc23: '26 pólus → 2 × M23', y: 'M12 → 2 × M12 (jelenként egy)' } }],
    feed: (p) => PLUG_POWER[ISLES[p.mod][0]].map((k) => 'X0.' + k),
    ports: (p) => { const [t, s, n] = ISLES[p.mod]; if (p.mod === 'y') return [multi(t, 'X0', -45, 0, 'X0', 45), multi(s, 'X1', 10, 0, 'X1', 45), multi(s, 'X2', 50, 0, 'X2', 45)]; const w = PARTS.m12sziget.size(p).w; return [multi(t, 'X0', -w / 2 + 40, 0, 'X0', 45), ...count(n).map((k, i) => (n === 2 ? multi(s, 'X' + k, 5 + i * 65, 0, 'X' + k, 45) : multi(s, 'X' + k, -w / 2 + 105 + (i % (n / 2)) * 47, i < n / 2 ? 32 : -30, chan(+k), 45)))].map((x) => (x.kind === 'm12' && x.k !== 'X0' ? paired(x, [x.label + '.0', x.label + '.1']) : x)); },
    joins: (p) => islandPins(p.mod), body: (m, p, s) => m.soft(0, 0, 0, s.w, s.h, 45, 0x39424a, 0.02),
    parts: (p) => PARTS.m12sziget.ports(p).map((x) => { const P = PLUG_POWER[x.kind]; return led(x.x + 17.5, x.y + (x.pair ? 22.5 : x.kind === 'm12' ? 17.5 : 27.5), 0x40e060, (st) => st.v(`${x.k}.${P[0]}`) === 1 && st.v(`${x.k}.${P[1]}`) === 0); }),
    plate: (g, p, it) => { for (const x of PARTS.m12sziget.ports(p)) { const big = x.kind !== 'm12'; g.fillStyle = '#f3f1e8'; txt(g, x.label, x.x - (x.pair ? 0 : 6), x.y + (big ? 31 : x.pair ? 26 : 20), 7); if (x.pair) pairText(g, Object.assign({}, x, { y: x.y + 3 }), ['0', '1'], 5.5); } tagsOn(g, it, PARTS.m12sziget.ports(p)); },
    sym: (g) => { g.strokeRect(-30, -12, 60, 24); circ(g, -20, 0, 7); for (let i = 0; i < 3; i++) circ(g, i * 13, 0, 4); },
  },
  // 24 V-os elosztó: tápkábel a többi szekrénybe és a saját tápot kérő készülékekhez (HMI)
  tapeloszto: {
    name: '24 V-os kábel\u00ADelosztó', cat: CATS[4], prefix: 'XG', size: [230, 110, 45], mester: true, own: true, rail: ['L+', 'M'], desc: 'A szekrény 24 V-ját adja tovább tápkábelen másik szekrénynek vagy közvetlenül egy készüléknek, például a HMI-nek. Az L+ és M hüvely és mind a négy aljzat össze van kötve, bármelyiken jöhet a táp.',
    params: [], ports: () => [el('L+', -90, 20, 'L+', 'red', 45), el('M', -90, -25, 'M', 'blue', 45), ...[0, 1, 2, 3].map((i) => multi('pwr', 'P' + (i + 1), -40 + i * 42, -5, 'P' + (i + 1), 45))], joins: () => [['L+', 'P1.1', 'P2.1', 'P3.1', 'P4.1'], ['M', 'P1.2', 'P2.2', 'P3.2', 'P4.2']],
    body: (m) => m.soft(0, 0, 0, 230, 110, 45, 0x39424a, 0.02), parts: () => [led(97.5, 42.5, 0x40e060, (st) => st.v('L+') === 1 && st.v('M') === 0)],
    plate: (g, p, it) => { g.fillStyle = '#f3f1e8'; txt(g, 'L+', -90, 4, 7); txt(g, 'M', -90, -41, 7); for (let i = 0; i < 4; i++) txt(g, 'P' + (i + 1), -40 + i * 42, 20, 8); tagsOn(g, it, PARTS.tapeloszto.ports()); }, sym: (g) => { g.strokeRect(-30, -12, 60, 24); txt(g, '24 V', 0, 0, 11); },
  },
  // a tápkábel két ere külön kapcsokra: innen kap rendes +24 V-ot és 0 V-ot, ami sorkapcsos tápot kér
  tapbonto: {
    name: '24 V-os tápelosztó, kábelről kapcsokra', cat: CATS[4], prefix: 'XT', size: [150, 110, 45], mester: true, own: true, rail: ['L1', 'M1'], desc: 'Másik szekrényből érkező 24 V-os tápkábel fogadója: külön +24 V-os (L+) és 0 V-os (M) kapcsokra osztja szét. Ide kösd a távoli I/O-t, a relét, a szelepet vagy bármit, ami a kis szekrényben 24 V-ot kér. Az X2 aljzatról a tápkábel továbbvihető.',
    params: [], ports: () => [multi('pwr', 'X1', -50, 25, 'X1', 45), multi('pwr', 'X2', -50, -25, 'X2', 45), ...[0, 1, 2, 3].flatMap((i) => [el('L' + (i + 1), -15 + i * 25, 20, 'L+', 'red', 45), el('M' + (i + 1), -15 + i * 25, -25, 'M', 'blue', 45)])], joins: () => [['L1', 'L2', 'L3', 'L4', 'X1.1', 'X2.1'], ['M1', 'M2', 'M3', 'M4', 'X1.2', 'X2.2']],
    body: (m) => m.soft(0, 0, 0, 150, 110, 45, 0x39424a, 0.02).box(50, 85, 40, 95, 5, 5, RED).box(50, 5, 40, 95, 5, 5, BLUE), parts: () => [led(-27.5, 42.5, 0x40e060, (st) => st.v('L1') === 1 && st.v('M1') === 0)],
    plate: (g, p, it) => { g.fillStyle = '#f3f1e8'; txt(g, '+24 V', 22, 2, 8); txt(g, '0 V', 22, -42, 8); txt(g, 'X1', -28, 25, 7); txt(g, 'X2', -28, -25, 7); tagsOn(g, it, PARTS.tapbonto.ports()); }, sym: (g) => { g.strokeRect(-30, -12, 60, 24); circ(g, -20, 0, 5); line(g, -14, 0, -4, 0); line(g, -4, -6, -4, 6); line(g, -4, 6, 14, 6); line(g, -4, -6, 14, -6); txt(g, '+', 21, 6, 10); txt(g, '0', 21, -6, 9); },
  },
  // szabadon elhelyezhető feliratcsík
  felirat: { name: 'Feliratcsík', cat: CATS[4], prefix: 'F', mester: true, own: true, size: (p) => ({ w: Math.max(40, Math.round((String(p.text).length * p.m * 0.62 + 16) / 10) * 10), h: p.m + 10, d: 5 }), desc: 'Szabad szövegű felirat a szerelőlapra: egy sor kapocs, egy szelepcsoport vagy a szekrény jelölésére.',
    params: [{ key: 'text', label: 'Szöveg', kind: 'text', def: 'Felirat', max: 40 }, { key: 'm', label: 'Betűméret', kind: 'num', def: 20, min: 10, max: 60, step: 10, unit: 'mm' }], ports: () => [], body: (m, p, s) => m.box(0, 0, 0, s.w, s.h, 5, 0xf2f0e6), plate: (g, p) => { g.fillStyle = '#14181a'; txt(g, p.text, 0, 0, p.m); }, sym: (g) => { g.strokeRect(-26, -9, 52, 18); txt(g, 'ABC', 0, 0, 12); } },
  // rendezés: a vezetékcsatornában és a fésűben futó kábelnek nem kell bilincs (duct / comb: model.js tidy, snapClip)
  csatorna: {
    name: 'Vezetékcsatorna', cat: CATS[4], prefix: 'CS', size: (p) => ({ w: p.len, h: DUCT, d: DUCT }), mester: true, own: true, duct: true,
    desc: 'Réselt oldalú műanyag csatorna. Húzz bele egy vezetéket: a csatorna magától elrendezi, több rétegben, összeérés nélkül. Ahol kibújik, ott fogd meg, és húzd a csatorna mentén: mindig a legközelebbi résbe ugrik. A fedele levehető: feltéve eltakarja, ami benne fut.',
    params: [{ key: 'len', label: 'Hossz', kind: 'num', unit: 'mm', min: 100, max: 3000, step: 20, def: 1000 }, { key: 'fedel', label: 'Fedél', kind: 'sel', def: 'nyitott', options: { nyitott: 'Levéve', zart: 'Feltéve' } }],
    ports: () => [], body: (m, p, s) => { m.box(0, 0, 0, s.w, s.h, 5, GREY); for (let x = 0; x <= s.w; x += 20) { const a = Math.max(0, x - 3), b = Math.min(s.w, x + 3); m.box(a, 0, 5, b - a, 5, 50, GREY).box(a, s.h - 5, 5, b - a, 5, 50, GREY); } if (p.fedel === 'zart') m.box(0, 0, 55, s.w, s.h, 5, 0xb3babd, 0.02); },
    sym: (g) => { g.strokeRect(-34, -8, 68, 16); for (let x = -28; x < 34; x += 8) { line(g, x, -8, x, -4); line(g, x, 4, x, 8); } },
  },
  fesu: {
    name: 'Kábelfésű', cat: CATS[4], prefix: 'KF', size: (p) => ({ w: p.n * COMB + 20, h: 30, d: 30 }), mester: true, own: true, comb: true,
    desc: 'Fogas léc, amely egyenletes közökkel, egymás mellett tartja a kábeleket. Húzz bele egy kábelt, és a legközelebbi szabad fogba ugrik.',
    params: [{ key: 'n', label: 'Férőhely', kind: 'num', unit: 'kábel', min: 4, max: 24, step: 1, def: 10 }],
    ports: () => [], body: (m, p, s) => { m.box(0, 0, 0, s.w, s.h, 5, DARK); for (let i = 0; i <= p.n; i++) m.box(7.5 + i * COMB, 5, 5, 5, 20, 25, DARK); },
    sym: (g) => { line(g, -30, -6, 30, -6); for (let x = -30; x <= 30; x += 10) line(g, x, -6, x, 8); },
  },
  // egy M12-es aljzat, a négy pólusa egy-egy kapcson; semmit nem ad hozzá, a 24 V-ot is a kapcsain kapja (vagy a kábelén adja tovább)
  m12bonto: {
    name: 'Átalakító, M12-ből sorkapocsba', cat: CATS[4], prefix: 'XD', size: [110, 120, 45], mester: true, own: true, poles: true,
    desc: 'Egy M12-es aljzat négy pólusa négy sorkapcson: 1 = +24 V, 2 = második jel, 3 = 0 V, 4 = első jel. Az 1-es és a 3-as kapocsra kösd a 24 V-ot, a 4-est (kétjeles készüléknél a 2-est is) vidd a PLC-hez.',
    params: [], ports: () => [multi('m12', 'X', 0, 30, 'M12', 45), ...POLES.map(([k, , c], i) => el(k, -37.5 + i * 25, -30, k, c, 45))], joins: () => POLES.map(([k]) => [k, 'X.' + k]),
    body: (m) => m.soft(0, 0, 0, 110, 120, 45, 0x39424a, 0.02), parts: () => [led(37.5, 42.5, 0x40e060, (st) => st.v('X.1') === 1 && st.v('X.3') === 0), led(37.5, 27.5, 0xffb020, (st) => st.v('X.4') === 1)],
    plate: (g, p, it) => { g.fillStyle = '#f3f1e8'; POLES.forEach(([k, t], i) => { txt(g, k, -37.5 + i * 25, -13.5, 9); txt(g, t, -37.5 + i * 25, -49, 7); }); tagsOn(g, it, [{ k: 'X', x: 0, y: 30, kind: 'm12' }]); },
    sym: (g) => { circ(g, 0, 5, 9); for (const x of [-3.5, 3.5]) for (const y of [1.5, 8.5]) circ(g, x, y, 1.5, true); for (const x of [-18, -6, 6, 18]) { line(g, x * 0.4, -4, x, -10); circ(g, x, -12, 2); } },
  },
  // egy M12-es aljzat két jele két M8-as aljzaton: X.4 → X1, X.2 → X2, a táp közös
  m12m8: {
    name: 'Átalakító, M12-ből két M8-asra', cat: CATS[4], prefix: 'XD', size: [110, 120, 45], mester: true, own: true, poles: true,
    desc: 'Egy M12-es aljzat két csatornáját két M8-as aljzatra bontja: X1 = a .0-s, X2 = a .1-es jel. A tápot is továbbadja. Akkor kell, ha egy M12-es aljzatra két egyjeles készüléket (érzékelőt, motort) kötnél.',
    params: [], ports: () => [multi('m12', 'X', 0, 30, 'M12', 45), multi('m8', 'X1', -27.5, -25, 'X1 (.0)', 45), multi('m8', 'X2', 27.5, -25, 'X2 (.1)', 45)], joins: () => [['X.1', 'X1.1', 'X2.1'], ['X.3', 'X1.3', 'X2.3'], ['X.4', 'X1.4'], ['X.2', 'X2.4']],
    body: (m) => m.soft(0, 0, 0, 110, 120, 45, 0x39424a, 0.02), parts: () => [led(37.5, 42.5, 0x40e060, (st) => st.v('X.1') === 1 && st.v('X.3') === 0), led(-27.5, -2.5, 0xffb020, (st) => st.v('X.4') === 1), led(27.5, -2.5, 0xffb020, (st) => st.v('X.2') === 1)],
    plate: (g, p, it) => { g.fillStyle = '#f3f1e8'; for (const [x, t, j] of [[-27.5, 'X1', '.0'], [27.5, 'X2', '.1']]) { txt(g, t, x, -46, 9); txt(g, j, x + (x < 0 ? 17 : -17), -25, 7); } line(g, -8, 14, -20, -2); line(g, 8, 14, 20, -2); tagsOn(g, it, [{ k: 'X', x: 0, y: 30, kind: 'm12' }]); },
    sym: (g) => { circ(g, 0, 9, 8); for (const x of [-14, 14]) { circ(g, x, -10, 5.5); line(g, x * 0.35, 2, x * 0.8, -5); } },
  },
  // egy M8-as aljzat, a három pólusa egy-egy kapcson
  m8bonto: {
    name: 'Átalakító, M8-ból sorkapocsba', cat: CATS[4], prefix: 'XD', size: [90, 120, 45], mester: true, own: true, poles: true,
    desc: 'Egy M8-as aljzat három pólusa három sorkapcson: 1 = +24 V, 3 = 0 V, 4 = jel. Az 1-es és a 3-as kapocsra kösd a 24 V-ot, a 4-est vidd a PLC-hez.',
    params: [], ports: () => [multi('m8', 'X', 0, 30, 'M8', 45), ...POLES8.map(([k, , c], i) => el(k, -25 + i * 25, -30, k, c, 45))], joins: () => POLES8.map(([k]) => [k, 'X.' + k]),
    body: (m) => m.soft(0, 0, 0, 90, 120, 45, 0x39424a, 0.02), parts: () => [led(27.5, 42.5, 0x40e060, (st) => st.v('X.1') === 1 && st.v('X.3') === 0), led(27.5, 27.5, 0xffb020, (st) => st.v('X.4') === 1)],
    plate: (g, p, it) => { g.fillStyle = '#f3f1e8'; POLES8.forEach(([k, t], i) => { txt(g, k, -25 + i * 25, -13.5, 9); txt(g, t, -25 + i * 25, -49, 7); }); tagsOn(g, it, [{ k: 'X', x: 0, y: 30, kind: 'm8' }]); },
    sym: (g) => { circ(g, 0, 5, 7); for (const [x, y] of [[-3, 3], [3, 3], [0, 8]]) circ(g, x, y, 1.4, true); for (const x of [-12, 0, 12]) { line(g, x * 0.4, -2, x, -10); circ(g, x, -12, 2); } },
  },
  m12blokk: {
    name: 'Négyes átalakító, M12-ből sorkapocsba', cat: CATS[4], prefix: 'XD', size: [280, 140, 45], mester: true, old: true, own: true, passive: true, central: true,
    desc: 'Négy M12-es aljzat, alattuk aljzatonként egy kapocspár. Aljzatonként két külön csatornája van (X1.0 és X1.1), a jelük a saját kapcsán jön ki; az M8-as kábel a .0-ra megy. A +24 V-ot és a 0 V-ot egyszer kell bekötni, a központi L+ és M kapocsra: onnan mind a négy aljzat megkapja.',
    feed: () => ['X1.1', 'X1.3'], params: [], ports: () => [...supplyPorts(-95, -15, -45), ...[0, 1, 2, 3].flatMap((i) => [paired(multi('m12', 'X' + (i + 1), -40 + i * 45, 30, 'X' + (i + 1), 45), [`X${i + 1}.0`, `X${i + 1}.1`]), el(`${i + 1}4`, -40 + i * 45, -15, `X${i + 1}.0`, 'black', 45), el(`${i + 1}2`, -40 + i * 45, -45, `X${i + 1}.1`, 'black', 45)])],
    joins: () => [['L+', 'X1.1', 'X2.1', 'X3.1', 'X4.1'], ['M', 'X1.3', 'X2.3', 'X3.3', 'X4.3'], ...[1, 2, 3, 4].flatMap((i) => [[`${i}4`, `X${i}.4`], [`${i}2`, `X${i}.2`]])],
    body: (m) => m.soft(0, 0, 0, 280, 140, 45, 0x39424a, 0.02),
    parts: () => [0, 1, 2, 3].flatMap((i) => [led(-60 + i * 45, 52.5, 0x40e060, (st) => st.v(`X${i + 1}.1`) === 1 && st.v(`X${i + 1}.3`) === 0), led(-20 + i * 45, 52.5, 0xffb020, (st) => st.v(`X${i + 1}.4`) === 1)]),
    plate: (g, p, it) => { g.fillStyle = '#f3f1e8'; supplyText(g, -95, 8, -15, -45); for (let i = 0; i < 4; i++) { txt(g, 'X' + (i + 1), -40 + i * 45, 54, 7.5); pairText(g, { x: -40 + i * 45, y: 33 }, ['0', '1'], 5.5); txt(g, '.0', -25 + i * 45, -15, 6.5); txt(g, '.1', -25 + i * 45, -45, 6.5); g.lineWidth = 0.8; g.strokeStyle = '#8d979e'; line(g, -62.5 + i * 45, 47, -62.5 + i * 45, -58); if (i === 3) line(g, 117.5, 47, 117.5, -58); } tagsOn(g, it, PARTS.m12blokk.ports()); },
    sym: (g) => { g.strokeRect(-30, -12, 60, 24); for (let i = 0; i < 4; i++) circ(g, -21 + i * 14, 0, 4.5); },
  },
  plc: {
    name: 'PLC', cat: CATS[4], prefix: 'PLC', size: (p) => ({ w: PLC_IO[p.cpu][2], h: PLC_IO[p.cpu][3], d: 50 }), max: 1, desc: 'A PLC be- és kimenetei. A program a TaltosPLC Studióban vagy a beépített PLC-ben fut. Az L+ és az M bekötése nélkül nem működik, a kimenetek 24 V-ot kapcsolnak az L+-ról. A HMI-panel a NET aljzatra (TáltosNet) vagy az RS485-csatlakozóra (TáltosBus) köthető.',
    params: [{ key: 'cpu', label: 'Típus', kind: 'sel', def: 'c6', options: { c6: 'Táltos C6 (9 DI / 6 DO)', s3: 'Táltos S3 (14 DI / 10 DO)', sim32: 'Táltos SIM, szimulált (32 DI / 32 DQ)', sim64: 'Táltos SIM, szimulált (64 DI / 64 DQ)' } }],
    ports: (p) => PLC_PORTS[p.cpu],
    drivers: (p, st) => (st.power ? Object.keys(st.q).filter((k) => st.q[k]).map((k) => ['L+', k]) : []),
    body: (m, p, s) => m.soft(0, 0, 0, s.w, s.h, 50, 0xe4e4dd, 0.02).box(0, s.h / 2 - 20, 45, s.w, 40, 5, 0x3a444b, 0.03).box(10, s.h / 2 - 20, 45, 5, 40, 5, ORANGE),
    parts: (p) => PARTS.plc.ports(p).filter((x) => /^[IQ]/.test(x.k)).map((x) => led(x.x, x.y - Math.sign(x.y) * 25, 0x40e060, (st) => (x.k[0] === 'I' ? st.i[x.k] : st.power && st.q[x.k]))).concat([led(-sizeOf('plc', p).w / 2 + 25, 5, 0x40e060, (st) => st.power && st.state === 'RUN'), led(-sizeOf('plc', p).w / 2 + 25, -10, 0xf0a020, (st) => st.power && st.state !== 'RUN')]),
    plate: (g, p, it) => { const s = sizeOf('plc', p); g.fillStyle = '#f3f1e8'; txt(g, it.name, 20, 0, 12); g.fillStyle = '#23282c'; for (const x of PARTS.plc.ports(p)) if (x.kind === 'el') txt(g, x.label, x.x, x.y + Math.sign(x.y) * 17, 7.5); else if (x.kind === 'bus') busText(g, x, Math.sign(x.y) * 20, 7); g.fillStyle = '#f3f1e8'; txt(g, 'NET', s.w / 2 - 34, 0, 7, 'right'); txt(g, 'RUN', -s.w / 2 + 32, 5, 6, 'left'); txt(g, 'STOP', -s.w / 2 + 32, -10, 6, 'left'); }, sym: (g) => { g.strokeRect(-26, -13, 52, 26); txt(g, 'PLC', 0, 0, 13); }, own: true,
  },
  // ================= Kapcsolók, relék, lámpák =================
  gomb: button('Nyomógomb', 'S', false, 'Egy záró (13–14) és egy nyitó (21–22) érintkezővel.'), kapcsolo: button('Kapcsoló, reteszelt', 'S', true, 'Kattintásra vált, és úgy marad. Egy záró (13–14) és egy nyitó (21–22) érintkező.'),
  tavio: remoteIo(false), taviom12: remoteIo(true),
  hmi: {
    name: 'HMI-panel', cat: CATS[4], prefix: 'HMI', size: (p) => { const [w, h] = HMI_SIZE[p.meret]; return { w: w + 20, h: h + 53, d: 40 }; },
    desc: 'Kezelőpanel érintőképernyővel. A Studióban tervezett HMI-képernyőket mutatja. 24 V-ot kér, a PLC-hez pedig hálózati kábel (NET) vagy RS485-kábel köti, aszerint, hogy a Studióban hogyan csatlakozik.',
    params: [{ key: 'hmi', label: 'Melyik HMI', kind: 'hmi', def: '' }, { key: 'meret', label: 'Kijelző', kind: 'sel', def: 'm10', options: { m7: '7 colos', m10: '10 colos', m15: '15 colos' } }],
    ports: (p) => { const s = PARTS.hmi.size(p), x = 25 - s.w / 2, y = 25 - s.h / 2; return [el('L+', x, y, 'L+', 'red', 40), el('M', x + 25, y, 'M', 'blue', 40), bus('RS', x + 70, y, 40), net('NET', s.w / 2 - 25, y, 'NET', 40)]; },
    loads: () => [['P', 'L+', 'M']], screen: (p) => { const [w, h] = HMI_SIZE[p.meret]; return { x: 0, y: 16.5, w, h }; },
    ops: (p) => [Object.assign({ k: 'kijelzo', screen: true, label: 'Kijelző' }, PARTS.hmi.screen(p))], body: (m, p, s) => m.soft(0, 0, 0, s.w, s.h, 40, 0x39424a, 0.02).box(5, 40, 35, s.w - 10, s.h - 45, 5, 0x14181b, 0),
    plate: (g, p, it) => { const s = PARTS.hmi.size(p); g.fillStyle = '#f3f1e8'; for (const x of PARTS.hmi.ports(p)) if (x.kind === 'bus') busText(g, x, -20, 6.5); else txt(g, x.label, x.x, x.y - 16, 6.5); txt(g, it.name, 0, 47 - s.h / 2, 6.5); }, own: true,
    sym: (g) => { g.strokeRect(-26, -15, 52, 32); g.strokeRect(-22, -8, 44, 21); txt(g, 'HMI', 0, 2.5, 11); },
  },
  halozat: {
    name: 'Ipari switch', cat: CATS[4], prefix: 'SW', size: (p) => ({ w: SWW[p.n], h: 80, d: 40 }), desc: 'Ethernet-elosztó: a PLC, a HMI-panelek és a vezérlők hálózati kábelei itt futnak össze, minden eszköz egy portra. 24 V nélkül nem továbbít semmit.',
    params: [{ key: 'n', label: 'Kivitel', kind: 'sel', def: '5', options: { 5: '5 portos', 8: '8 portos' } }],
    ports: (p) => { const x = 15 - SWW[p.n] / 2; return [el('L+', x, -10, 'L+', 'red', 40), el('M', x + 25, -10, 'M', 'blue', 40), ...Array.from({ length: +p.n }, (_, i) => net('P' + (i + 1), x + 60 + i * 25, -10, 'P' + (i + 1), 40))]; }, loads: () => [['P', 'L+', 'M']],
    body: (m, p, s) => m.soft(0, 0, 0, s.w, 80, 40, 0x4a545c, 0.03), parts: (p) => [led(17.5 - SWW[p.n] / 2, 25, 0x40e060, (st) => st.el.P), ...PARTS.halozat.ports(p).filter((x) => x.kind === 'net').map((x) => led(x.x, 8, 0xffb020, (st) => st.el.P && st.up && st.up[x.k]))],
    plate: (g, p) => { g.fillStyle = '#f3f1e8'; for (const x of PARTS.halozat.ports(p)) txt(g, x.label, x.x, x.y - 16, 6.5); }, sym: (g) => { g.strokeRect(-26, -12, 52, 24); for (const [y, d] of [[4, 1], [-4, -1]]) arrow(g, -14 * d, y, 14 * d, y); }, own: true,
  },
  veszstop: { name: 'Vészstop', cat: CATS[5], prefix: 'S', size: [80, 100, 40], desc: 'Benyomva reteszel, újabb kattintás oldja. Két nyitó érintkező (11–12, 21–22): megnyomva megszakítják az áramkört.', params: [],
    ports: () => [el('11', -25, -15, '11', 'black', 40), el('12', -25, -40, '12', 'black', 40), el('21', 25, -15, '21', 'black', 40), el('22', 25, -40, '22', 'black', 40)], own: true, plate: (g) => pairPlate(g, ['11', '12', 'NC'], ['21', '22', 'NC']), ops: () => [{ k: 'be', x: 0, y: 25, w: 40, h: 40, label: 'Vészstop', latch: true }],
    contacts: (p, st) => (is(st, 'be') ? [] : [['11', '12'], ['21', '22']]), body: (m) => m.soft(0, 0, 0, 80, 100, 40, YELLOW, 0.03), parts: () => [cap('be', 0, 25, 20, RED, { z: 40, len: 20, push: (st) => is(st, 'be') })], sym: (g, p, st) => { contact(g, -10, 0, 'NC', st && is(st, 'be')); contact(g, 14, 0, 'NC', st && is(st, 'be')); line(g, -30, 0, -12, 0); circ(g, -32, 0, 4); } },
  lampa: { name: 'Jelzőlámpa', cat: CATS[5], prefix: 'H', size: [60, 90, 40], desc: 'Világít, ha az egyik kapcsa 24 V-ra, a másik az M-re kerül.', params: [{ key: 'color', label: 'Szín', kind: 'sel', def: 'green', options: colorOpts('green', 'red', 'yellow', 'blue', 'white') }],
    ports: () => [el('X1', -15, -30, 'X1', 'black', 40), el('X2', 15, -30, 'X2', 'black', 40)], loads: () => [['X', 'X1', 'X2']], body: (m) => m.soft(0, 0, 0, 60, 90, 40, 0x4a545c, 0.03).cyl('z', 30, 65, 18, 35, 5, DARK), parts: (p) => [cap('izzo', 0, 20, 14, COLORS[p.color][1], { z: 40, len: 10, glow: true, dim: 0.06, on: (st) => st.el.X })], sym: (g) => { circ(g, 0, 0, 11); line(g, -8, -8, 8, 8); line(g, -8, 8, 8, -8); line(g, 0, 11, 0, 18); line(g, 0, -11, 0, -18); } },
  // lámpánként egy kapocs és egy közös; a lámpák száma szerint magasabb
  jelzo: { name: 'Jelzőoszlop', cat: CATS[5], prefix: 'H', size: (p) => ({ w: p.n > 3 ? 160 : 110, h: TOWER + 5 + 40 * p.n, d: 45 }), desc: 'Egytől öt lámpáig, választott színekkel. Minden lámpának saját kapcsa van, a másik végük közös: az M kapcsot kösd a tápegység M-jére, a színes kapcsokat a PLC kimeneteire vagy érintkezőkre.', params: lampParams('sel'),
    ports: (p) => { const L = lampsOf(p), s = sizeOf('jelzo', p), x = (i) => (i - L.length / 2) * 25, y = -s.h / 2 + 22.5; return L.map((l, i) => el('X' + (i + 1), x(i), y, l.label, 'black', 45)).concat(el('X0', x(L.length), y, 'M', 'blue', 45)); },
    loads: (p) => lampsOf(p).map((l, i) => ['X' + (i + 1), 'X' + (i + 1), 'X0']), common: 'X0', tagOf: (p, k) => lampsOf(p)[k.slice(1) - 1]?.key, own: true,
    body: (m, p, s) => { const c = s.w / 2; m.soft(0, 0, 0, s.w, 60, 45, 0x4a545c, 0.03).cyl('y', c, 22.5, 12, 60, 10, ALU, 0.03); for (let i = 0; i <= p.n; i++) m.cyl('y', c, 22.5, 22, TOWER + 40 * i, 5, DARK); },
    parts: (p) => { const s = sizeOf('jelzo', p); return lampsOf(p).map((l, i) => ({ k: 'l' + i, x: 0, y: TOWER + 5 + 40 * i + 17.5 - s.h / 2, z: 2.5, r: 20, h: 35, shape: 'torony', color: COLORS[l.color][1], glow: true, dim: 0.06, on: (st) => st.el['X' + (i + 1)] })); },
    plate: (g, p, it) => { g.fillStyle = '#f3f1e8'; txt(g, it.name, 0, 51 - sizeOf('jelzo', p).h / 2, 9); for (const q of PARTS.jelzo.ports(p)) { const i = +q.k[1] - 1; if (i < 0) { g.fillStyle = '#f3f1e8'; txt(g, 'M', q.x, q.y + 15, 7.5); continue; } g.fillStyle = '#' + COLORS[lampsOf(p)[i].color][1].toString(16).padStart(6, '0'); circ(g, q.x, q.y + 15, 4, true); } },
    sym: (g, p) => { const L = lampsOf(p), w = 15; L.forEach((l, i) => { const x = (i - (L.length - 1) / 2) * w; circ(g, x, 0, 5.5); line(g, x - 3.9, -3.9, x + 3.9, 3.9); line(g, x - 3.9, 3.9, x + 3.9, -3.9); line(g, x, 5.5, x, 11); line(g, x, -5.5, x, -14); txt(g, { green: 'GN', yellow: 'YE', red: 'RD', blue: 'BU', white: 'WH' }[l.color], x, 15, 5); }); line(g, -(L.length - 1) / 2 * w, 11 - 25, (L.length - 1) / 2 * w + 8, -14); txt(g, 'M', (L.length - 1) / 2 * w + 13, -14, 6); } },
  rele: relay('Relé', 'K', '', 'Négy váltóérintkező: 11 a közös, 11–12 a nyitó (NC), 11–14 a záró (NO); a többi (21, 31, 41) ugyanígy.'), idorele: relay('Időrelé, késve bekapcsoló', 'KT', 'be', 'Meghúzásra késleltetett: a tekercs feszültsége után a beállított idővel kapcsol be, kikapcsoláskor azonnal elenged. Két váltóérintkező (11–12 nyitó, 11–14 záró).'), idoreleki: relay('Időrelé, késve kikapcsoló', 'KT', 'ki', 'Elengedésre késleltetett: a tekercs feszültségére azonnal bekapcsol, és a feszültség megszűnése után még a beállított ideig húzva marad. Ehhez a tekercsen kívül állandó tápfeszültség is kell az L+ és M kapcsára. Két váltóérintkező (11–12 nyitó, 11–14 záró).'),
  // ================= Érzékelők =================
  reed: {
    name: 'Mágneses közelítés\u00ADkapcsoló', cat: CATS[6], prefix: 'B', size: [80, 30, 30], host: true, desc: 'A hengerre pattintható: a dugattyú mágnesét érzékeli. Vidd egy henger fölé, és húzd a végállás helyére. Barna L+, kék M, fekete a jel.', params: [], ports: () => PNP(-30, 0, 20, 30), drivers: sensorEl.drivers,
    body: (m) => m.box(0, 5, 0, 80, 20, 30, 0x20262b, 0.03).box(0, 0, 5, 80, 5, 15, GREY), parts: () => [led(27.5, 7.5, 0xffb020, (st) => st.on, { z: 30 })], sym: (g, p, st) => sensorSym(g, p, st, 'M'),
  },
  vegallas: { name: 'Végállás\u00ADkapcsoló, görgős', cat: CATS[6], prefix: 'S', size: [80, 80, 40], desc: 'A rúd bütyke nyomja be. Váltóérintkező: nyugalomban 1–2, benyomva 1–4 zár. Tedd a rúd alá.', params: [], probe: () => ({ x: 0, y: 40, r: 14 }), ports: () => [el('2', -25, -25, '2', 'black', 40), el('1', 0, -25, '1', 'black', 40), el('4', 25, -25, '4', 'black', 40)], own: true, plate: (g) => changePlate(g, -25),
    contacts: (p, st) => [['1', st.on ? '4' : '2']], body: (m) => m.soft(0, 0, 0, 80, 65, 40, 0x3f7a5a, 0.03).box(25, 65, 5, 30, 10, 30, DARK), parts: () => [{ k: 'gorgo', x: 0, y: 43, z: 10, r: 10, len: 20, shape: 'cyl', color: YELLOW, down: (st) => st.on }], sym: (g, p, st) => { changeSym(g, 6, -6, st && st.on, ['1', '2', '4']); circ(g, -16, 0, 3); line(g, -13, 0, 4, 0); } },
  induktiv: prox('Induktív közelítés\u00ADkapcsoló', 'Fémet érzékel közvetlen közelről, itt a rúd végén lévő bütyköt. Tedd a rúd alá.', 0xe2742b, 14, 'Fe'), optikai: prox('Optikai közelítés\u00ADkapcsoló', 'Tárgyreflexiós fotocella: a bütyköt messzebbről is látja.', 0x2f6fc4, 110, '⟶'),
  nyomaskap: { name: 'Nyomás\u00ADkapcsoló', cat: CATS[6], prefix: 'B', size: [80, 80, 40], desc: 'Levegőnyomásból villamos jel: a beállított nyomás fölött az 1–4, alatta az 1–2 zár.', params: [{ key: 'p', label: 'Kapcsolási nyomás', kind: 'num', min: 0.5, max: 8, step: 0.5, def: 4, unit: 'bar' }],
    ports: () => [air('P', 0, -40, DN, 'P', { close: true }), el('2', -25, -10, '2', 'black', 40), el('1', 0, -10, '1', 'black', 40), el('4', 25, -10, '4', 'black', 40)], own: true, plate: (g) => { changePlate(g, -10); txt(g, 'P', 0, -30, 8); }, air: () => [], tick: (p, st, io) => { const v = io.p('P'); st.on = st.on ? v > p.p - 0.4 : v >= p.p; }, contacts: (p, st) => [['1', st.on ? '4' : '2']],
    body: (m) => m.soft(0, 5, 0, 80, 75, 40, 0x56707f, 0.03), parts: () => [led(27.5, 32.5, 0xffb020, (st) => st.on, { z: 40 })], sym: (g, p, st) => { changeSym(g, 8, -6, st && st.on, ['1', '2', '4']); g.strokeRect(-22, -6, 14, 12); line(g, -8, 0, 6, 0); txt(g, 'p', -15, 0, 9); } },
  // ================= A szoba klímája =================
  // RS485-ös távadó: a PLC a buszon kérdezi (regs: Modbus-regiszterek; hibánál a kivétel kódja)
  xymd02: {
    name: 'XY-MD02 hő- és páramérő', cat: CATS[7], prefix: 'B', size: [100, 110, 40], tdd: 'xy-md02',
    desc: 'A szoba levegőjét méri, és az RS485-buszon (TáltosBus, Modbus RTU) válaszol a PLC-nek. 24 V-ot kér. A Studióban az „Eszközök és hálózatok” nézetben vedd fel, ugyanezzel a címmel. A mért értékek tizedes egészek: 235 = 23,5 °C.',
    params: [{ key: 'slave', label: 'Slave-cím', kind: 'num', min: 1, max: 247, step: 1, def: 1, unit: '' }, { key: 'baud', label: 'Sebesség', kind: 'sel', def: '9600', options: { 9600: '9600 baud', 19200: '19200 baud' } }],
    ports: () => [el('+', -30, 15, '+', 'red', 40), el('-', 30, 15, '−', 'blue', 40), bus('RS', 0, -30, 40)], loads: () => [['P', '+', '-']],
    regs: (fc, reg, qty, st) => {
      if (fc !== 3 && fc !== 4) return 1; const map = fc === 4 ? { 1: Math.round(Math.max(-40, Math.min(60, st.mt)) * 10), 2: Math.round(Math.max(0, Math.min(100, st.mh)) * 10) } : { 257: st.it.p.slave, 258: +st.it.p.baud, 259: 0, 260: 0 }, out = [];
      for (let i = 0; i < qty; i++) { const v = map[reg + i]; if (v === undefined) return 2; out.push(v & 0xFFFF); } return out;
    },
    tick: (p, st, io, dt) => { st.com = Math.max(0, (st.com || 0) - dt); },
    info: (st, r) => [['Hőmérséklet', st.el.P ? hu(st.mt, 1) + ' °C' : '–'], ['Páratartalom', st.el.P ? hu(st.mh, 1) + ' %' : '–'], ['A buszon', !st.el.P ? 'nincs táp' : r.ms - st.rx < 5000 ? 'válaszol a PLC-nek' : 'nem kérdezik']],
    body: (m) => { m.soft(0, 0, 0, 100, 110, 40, 0xe9ebe6, 0.02).box(35, 85, 40, 30, 15, 5, 0xc4c9c6); for (const x of [40, 50, 60]) m.box(x, 85, 40, 5, 15, 5, 0x3a444b); },
    parts: () => [led(-37.5, 42.5, 0x40e060, (st) => st.el.P), led(37.5, 42.5, 0xffb020, (st) => st.com > 0)],
    sym: (g) => { g.strokeRect(-26, -15, 52, 30); line(g, -26, -15, 26, 15); txt(g, '°C  %', -9, 8, 8); txt(g, 'RS485', 10, -9, 7); },
  },
  radiator: mains('Olajradiátor konnektora', 'RAD', 'A szobában, a faltól balra álló olajradiátor konnektora. A 24 V-os vezérlés (A1, A2) kapcsolja be a fűtést. A forró olaj kikapcsolás után is melegít egy ideig, ezért a hőmérséklet kicsit túllendül.', { key: 'w', label: 'Fűtőteljesítmény', kind: 'num', min: 500, max: 3000, step: 250, def: 2500, unit: 'W' }, 'heat', (st, r) => [['Olaj', hu(r.room.oil, 0) + ' °C'], ['Szoba', hu(r.room.t, 1) + ' °C']]),
  parasito: mains('Párásító konnektora', 'PAR', 'A szobában, a faltól balra a kis asztalon álló párásító konnektora. A 24 V-os vezérlés (A1, A2) kapcsolja be, ilyenkor gőzölög, és nő a páratartalom.', { key: 'g', label: 'Párásítás', kind: 'num', min: 100, max: 1500, step: 100, def: 1000, unit: 'g/h' }, 'mist', (st, r) => [['Szoba', hu(r.room.rh, 0) + ' %']]),
  szellozteto: mains('Szellőztető konnektora', 'SZ', 'A szoba falába épített szellőztető ventilátor konnektora. A 24 V-os vezérlés (A1, A2) kapcsolja be: a meleg, párás levegőt kiviszi, helyette hideg és száraz jön be, így a hőmérséklet és a páratartalom is gyorsan csökken.', { key: 'q', label: 'Légáram', kind: 'num', min: 100, max: 600, step: 50, def: 300, unit: 'm³/h' }, 'vent', (st, r) => [['Szoba', hu(r.room.t, 1) + ' °C, ' + hu(r.room.rh, 0) + ' %']]),
  futesvez: controller('taltos-sim-futes', 'KF', 'Az olajradiátort táplálja, 0-tól a névleges teljesítményig fokozatmentesen. 90 °C-os olajnál hibával letilt, és csak lehűlés után indul újra.'),
  paravez: controller('taltos-sim-para', 'KP', 'A kis asztalon álló párásítót táplálja, a pára mennyisége fokozatmentesen állítható.'),
  szellvez: controller('taltos-sim-szell', 'KV', 'A falba épített ventilátor fordulatszámát állítja, a légáram az alapjellel arányos.'),
};

// ---- elemcsaládok ----
// Távoli I/O-állomás: saját tápot kér, a jeleit a PLC RS485-ön vagy Etherneten éri el. A működése a Studio SIM-IO eszközéé (core.js: simDevice).
// ios: a csatornák csatlakozói sorban, a k. elem a DI<k> / DQ<k>
function remoteIo(m12) {
  const id = 'taltos-sim-io', k = T.SIM_DEVS[id], ios = m12 ? { I: M12_IO(1), Q: M12_IO(5) } : { I: count(16).map((n) => 'DI' + (n - 1)), Q: count(16).map((n) => 'DQ' + (n - 1)) }, sup = '2L+', on = (st, b, n) => !!(st.dev && st.dev.power && st.dev[b] >> n & 1), blink = (st, v) => (st.flash > 0 ? !!(Math.floor(st.flash * 4) & 1) : v);   // a Studióból kért villogtatás
  const socks = () => count(8).map((n) => paired(multi('m12', 'X' + n, -50 + ((n - 1) % 4) * 58, n <= 4 ? 36 : -34, 'X' + n, 50), [0, 1].map((j) => `X${n}.${j} (${n <= 4 ? 'DI' : 'DQ'}${((n - 1) % 4) * 2 + j})`)));
  return {
    name: m12 ? 'Távoli I/O aljzatokkal' : 'Távoli I/O sorkapoccsal', cat: CATS[4], prefix: 'RIO', size: m12 ? [380, 170, 50] : [440, 190, 50], tdd: id, sim: k.kind, ios, own: true, mester: m12 || undefined,
    desc: (m12 ? 'Nyolc M12-es aljzat a gép kábeleinek: X1–X4 bemenet (DI0…DI7), X5–X8 kimenet (DQ0…DQ7). Egy aljzaton két csatorna van, például a DI0 és a DI1: az M12-es kétjeles kábel mindkettőt használja, az M8-as egyjeles az elsőt. Két egyjeles készülékhez M12-ből két M8-asra bontó átalakító kell.' : '16 bemenet és 16 kimenet kapcsokkal.') + ' Az L+ és az M az elektronika' + (m12 ? ' és az érzékelők' : '') + ' tápja, a 2L+ a kimeneteké: ezt vészleállítón át is kötheted. Másik szekrényből a 24 V tápkábelen jön, és tápelosztóval bontható kapcsokra.' + ' A PLC hálózati kábelen (NET, csak Táltos SIM PLC-ről) vagy RS485-ön éri el, a Studióban ez a „' + k.model + '” szimulációs eszköz. Etherneten az eszközneve alapján találja meg a PLC: a nevet a Studióból osztod ki neki, az IP-címét a PLC adja. Ha a PLC STOP-ba megy, vagy megszakad a kapcsolat, a kimenetek a Studióban beállított állapotba kerülnek (alapból 0).',
    params: [{ key: 'slave', label: 'Slave-cím (RS485)', kind: 'num', min: 1, max: 247, step: 1, def: k.slave, unit: '' }, { key: 'baud', label: 'Sebesség (RS485)', kind: 'sel', def: '9600', options: { 9600: '9600 baud', 19200: '19200 baud', 38400: '38400 baud' } }, { key: 'nev', label: 'Eszköznév (Ethernet)', kind: 'text', def: '', max: 32, host: true }, { key: 'ip', label: 'IP-cím (Ethernet)', kind: 'ip', def: k.ip, show: (p) => p.regi && !p.nev }],
    ports: () => (m12 ? [el('L+', -168, 50, 'L+', 'red', 50), el('M', -143, 50, 'M', 'blue', 50), el('2L+', -118, 50, '2L+', 'red', 50), el('2M', -93, 50, '2M', 'blue', 50), bus('RS', -150, -40, 50), net('NET', -105, -40, 'NET', 50), ...socks()]
      : [el('L+', -200, 62, 'L+', 'red', 50), el('M', -170, 62, 'M', 'blue', 50), el('2L+', -200, 22, '2L+', 'red', 50), el('2M', -170, 22, '2M', 'blue', 50), bus('RS', -185, -30, 50), net('NET', -110, -30, 'NET', 50), ...ios.I.map((n, i) => el(n, RIO_X(i), RIO_Y[i >> 3], n, 'black', 50)), ...ios.Q.map((n, i) => el(n, RIO_X(i), RIO_Y[2 + (i >> 3)], n, 'black', 50))]),
    // az M12-es aljzatok 1-es ere a bemeneteknél L+, a kimeneteknél 2L+, a 3-as M
    joins: m12 ? () => [['L+', ...count(4).map((n) => `X${n}.1`)], ['2L+', ...count(4).map((n) => `X${+n + 4}.1`)], ['M', ...count(8).map((n) => `X${n}.3`)]] : undefined, merge: () => ['M', '2M'],
    loads: () => [['P', 'L+', 'M'], ['E', '2L+', 'M']], zero: 'M',
    drivers: (p, st) => (st.dev && st.dev.power ? ios.Q.filter((_, n) => st.dev.out >> n & 1).map((q) => [sup, q]) : []),
    tick: (p, st, io, dt) => { st.com = Math.max(0, (st.com || 0) - dt); st.flash = Math.max(0, (st.flash || 0) - dt); },
    info: (st, r) => { const d = st.dev, q = st.it.p, l = (w, v) => ios[w].map((_, n) => n).filter((n) => v >> n & 1).map((n) => 'D' + w + n).join(', ') || 'egy sem'; return [['Állapot', !d.power ? 'nincs táp' : d.trip ? 'HIBA: zárlatos kimenet' : !d.en ? 'nincs terhelési táp (2L+)' : d.late ? 'nem kap adatot a PLC-től' : d.stop ? 'a PLC STOP-ban van' : 'üzemel'], ['Eszköznév', q.nev || 'nincs'], ['IP-cím', d.ip || (q.regi && !q.nev ? q.ip : 'még nem kapott')], ['MAC-cím', T.macOf(st.it.id)], ['Bemenet 1', d.power ? l('I', d.di) : '–'], ['Kimenet 1', d.power ? l('Q', d.out) : '–'], ['A buszon', !d.power ? '–' : r.ms - (st.rx === undefined ? -1e9 : st.rx) < 5000 ? 'válaszol, ' + st.via : 'nem kérdezik']]; },
    body: (m, p, s) => m.soft(0, 0, 0, s.w, s.h, 50, 0x39424a, 0.02).box(0, s.h - 10, 45, s.w, 10, 5, 0x2b7a5a, 0.02),
    parts: () => { const x0 = m12 ? -182.5 : -212.5, y0 = m12 ? 7.5 : -67.5; return [led(x0, y0, 0x40e060, (st) => blink(st, st.dev && st.dev.power && !st.dev.trip)), led(x0 + 45, y0, 0xff3020, (st) => blink(st, st.dev && (st.dev.trip || st.dev.late))), led(x0 + 90, y0, 0xffb020, (st) => blink(st, st.com > 0)),
      ...(m12 ? socks().flatMap((s, i) => [0, 1].map((j) => led(s.x + (j ? 17.5 : -17.5), s.y + 22.5, 0x40e060, (st) => on(st, i < 4 ? 'di' : 'out', (i % 4) * 2 + j)))) : ['I', 'Q'].flatMap((w) => ios[w].map((_, n) => led(RIO_X(n) + 12.5, RIO_Y[(w === 'Q' ? 2 : 0) + (n >> 3)] + 12.5, 0x40e060, (st) => on(st, w === 'I' ? 'di' : 'out', n)))))]; },
    plate: (g, p, it) => {
      g.fillStyle = '#f3f1e8'; const P = PARTS[it.type].ports(p); for (const x of P) if (x.kind === 'bus') busText(g, x, -19, 6.5); else if (x.kind === 'el') txt(g, x.label, m12 ? x.x : x.x - 3, x.y + (m12 ? -16 : 14), 6.5); else if (x.kind === 'net') txt(g, x.label, x.x, x.y - 19, 7);
      const x0 = m12 ? -174 : -204, y0 = m12 ? 7.5 : -67.5; [['TÁP'], ['HIBA'], ['BUSZ']].forEach(([t], i) => txt(g, t, x0 + i * 45, y0, 6, 'left'));
      if (m12) { for (const x of P) if (x.kind === 'm12') { const n = +x.k.slice(1) - 1; txt(g, x.k, x.x, x.y + 27, 7.5); pairText(g, Object.assign({}, x, { y: x.y + 4 }), [0, 1].map((j) => (n < 4 ? 'DI' : 'DQ') + ((n % 4) * 2 + j)), 6); } }
      tagsOn(g, it, P);
    },
    sym: (g) => { g.strokeRect(-28, -14, 56, 28); txt(g, 'I/O', -8, 0, 11); line(g, 12, -14, 12, 14); arrow(g, 17, 5, 25, 5, 3); arrow(g, 25, -5, 17, -5, 3); },
  };
}
// Teljesítményvezérlő a szoba egyik készülékéhez: saját tápot (L+, M) és engedélyező jelet (EN) kér, a teljesítményt a PLC írja a buszon.
// A működése a Studio szimulációs eszközéé (core.js: simDevice), így a falon és a Studióban ugyanaz.
function controller(tdd, prefix, what) {
  const k = T.SIM_DEVS[tdd], lit = (n) => (st) => st.dev && st.dev.power && st.dev.out > st.dev.rated * n / 5 + 0.5, busz = (p) => p.vez === 'busz';
  return {
    name: k.label, prefix, cat: CATS[7], size: [180, 130, 50], max: 1, tdd, sim: k.kind, own: true,
    desc: what + ' Saját 24 V-os tápot (L+, M) és külön engedélyező jelet (EN) kér. A teljesítményt a PLC írja RS485-ön vagy Etherneten, a Studióban ez a „' + k.model + '” szimulációs eszköz. Ha 3 másodpercig nem jön új érték, lekapcsol.',
    params: [{ key: 'max', label: 'Névleges teljesítmény', kind: 'num', min: k.min, max: k.max, step: k.step, def: k.rated, unit: k.unit },
      { key: 'vez', label: 'Alapjel', kind: 'sel', def: 'busz', options: { busz: 'Ipari kommunikáció', helyi: 'Helyi: mindig a névleges' } },
      { key: 'slave', label: 'Slave-cím (RS485)', kind: 'num', min: 1, max: 247, step: 1, def: k.slave, unit: '', show: busz }, { key: 'baud', label: 'Sebesség (RS485)', kind: 'sel', def: '9600', options: { 9600: '9600 baud', 19200: '19200 baud', 38400: '38400 baud' }, show: busz },
      { key: 'ip', label: 'IP-cím (Ethernet)', kind: 'ip', def: k.ip, show: busz }],
    ports: () => [el('L+', -70, -35, 'L+', 'red', 50), el('M', -45, -35, 'M', 'blue', 50), el('EN', -15, -35, 'EN', 'black', 50), bus('RS', 30, -35, 50), net('NET', 70, -35, 'NET', 50)], loads: () => [['P', 'L+', 'M'], ['E', 'EN', 'M']],
    tagOf: (p, t) => (t === 'EN' ? 'EN' : ''),
    tick: (p, st, io, dt) => { st.com = Math.max(0, (st.com || 0) - dt); },
    info: (st, r) => { const d = st.dev; return [['Állapot', !d.power ? 'nincs táp' : d.trip ? 'HIBA: túlmelegedett' : !d.en ? 'nincs engedélyező jel' : d.late ? 'nem kap alapjelet' : d.out >= 0.5 ? 'üzemel' : 'készen áll'], ['Alapjel', !d.power ? '–' : `${st.it.p.vez === 'helyi' ? d.rated : d.set} ${k.unit}`], ['Teljesítmény', `${Math.round(d.out)} ${k.unit}`], ...(k.kind === 'heat' ? [['Olaj', hu(r.room.oil, 0) + ' °C']] : []), ['A buszon', !d.power ? '–' : r.ms - (st.rx === undefined ? -1e9 : st.rx) < 5000 ? 'válaszol, ' + st.via : 'nem kérdezik']]; },
    body: (m) => { m.soft(0, 0, 0, 180, 130, 50, 0x4a545c, 0.02).box(0, 100, 45, 180, 30, 5, 0x2f3a42, 0.02).box(0, 100, 45, 5, 30, 5, { heat: ORANGE, mist: BLUE, vent: GREEN }[k.kind]); },
    parts: () => [led(-72.5, 25, 0x40e060, (st) => st.dev && st.dev.power && !st.dev.trip), led(-72.5, 10, 0xf0a020, (st) => st.dev && st.dev.en), led(-72.5, -5, 0xff3020, (st) => st.dev && (st.dev.trip || st.dev.late)), led(77.5, -5, 0xffb020, (st) => st.com > 0), ...[0, 1, 2, 3, 4].map((n) => led(47.5 + n * 7.5, 20, { heat: 0xff7a2a, mist: 0x4fb0ff, vent: 0x50e070 }[k.kind], lit(n), { w: 5, h: 15 }))],
    plate: (g, p, it) => { g.fillStyle = '#f3f1e8'; for (const x of PARTS[it.type].ports(p)) if (x.kind === 'bus') busText(g, x, -20, 6.5); else txt(g, x.label, x.x, x.y - 17, 7); for (const [y, t] of [[25, 'TÁP'], [10, 'EN'], [-5, 'HIBA']]) txt(g, t, -65, y, 6, 'left'); txt(g, k.unit, 62.5, 37, 6.5); txt(g, '0', 47.5, 6, 6); txt(g, '100 %', 74, 6, 6); },
    sym: (g) => { g.strokeRect(-26, -13, 24, 26); txt(g, 'P', -20, 7, 7); line(g, -23, -8, -5, 8); arrow(g, -23, -8, -5, 8, 3.5); g.save(); g.setLineDash([2, 2]); line(g, -2, 0, 7, 0); g.restore(); g.save(); g.translate(18, 0); ICON[k.kind](g); g.restore(); },
  };
}
// a szobában álló készülék kapcsolt konnektora: 24 V-os vezérlés, a készülék vezetéke a falról a padlóig megy
// sorkapocs többpólusú aljzattal: a kábel minden ere saját hüvelyen
// az aljzatok saját felirata (elem.tags: { X1: 'Szalag motor' }): fehér mező az aljzat alatt
function tagsOn(g, it, ports) {
  if (it && it.tags) for (const x of ports) { const t = it.tags[x.k]; if (!t) continue; const m12 = x.kind === 'm12' || x.kind === 'm8' || x.kind === 'pwr', y = x.y - (m12 ? 20 : 33), w = m12 ? 43 : 62; g.fillStyle = '#f6f4ea'; g.fillRect(x.x - w / 2, y - 5, w, 10); g.fillStyle = '#14181a'; const f = Math.min(7.5, w * 1.6 / t.length); txt(g, t, x.x, y, f); }
}
// központi tápkapcsok: a +24 V és a 0 V egyszer bekötve minden aljzatra kijut
const supplyPorts = (x, y1, y2) => [el('L+', x, y1, 'L+', 'red', 45), el('M', x, y2, 'M', 'blue', 45)];
const supplyText = (g, x, y0, y1, y2) => { txt(g, '24 V', x, y0, 7.5); txt(g, 'L+', x + 15, y1, 6.5); txt(g, 'M', x + 15, y2, 6.5); };
function multiTerm(kind) {
  const m12 = kind === 'm12', hc = kind === 'hc', m23 = !m12 && !hc, w = m12 ? 130 : hc ? 320 : 370, x0 = m12 ? 0 : hc ? -120 : -150, sg = PLUG_SIG[kind], [lp, m0] = PLUG_POWER[kind];
  const at = m12 ? (i) => [-12.5 + i * 25, -30] : hc ? (i) => [-60 + (i % 8) * 25, 35 - ((i / 8) | 0) * 45] : (i) => [-52 + (i >> 1) * 30, i & 1 ? -40 : 0];      // M23: csatornánként egy oszlop, felül a 4-es, alul a 2-es ér
  return {
    name: m12 ? 'M12-es sorkapocs' : hc ? 'I/O sziget, 26 pólusú' : 'I/O sziget sorkapoccsal', cat: CATS[4], prefix: 'X', size: m12 ? [w, 110, 45] : hc ? [w, 180, 45] : [w, 150, 45], mester: true, own: true, passive: true, central: m23, old: !m23,
    desc: (m12 ? 'Egy M12-es kábel fogadója: 4 = első jel, 2 = második jel.' : hc ? 'Egy 26 pólusú csatlakozóvezeték fogadója kapcsokkal, 3–26 = jelek. Két szekrény közé, sok jelhez.' : 'Egy M23-as kábel fogadója: aljzatonként egy kapocspár (X1.0 és X1.1), ugyanúgy, ahogy az aljzatos szigeten. A +24 V-ot és a 0 V-ot egyszer kell bekötni, a központi L+ és M kapocsra: a kábelen minden aljzatra kijut. Ha a kábel másik végén kap 24 V-ot, itt le is veheted róla. A robot és a sok jeles érzékelők is ilyen kábelt kapnak.') + ' Innen vezetékkel mész tovább a PLC-hez.' + (m23 ? '' : ' Tápkapcsa nincs: a 24 V-ot a szekrénye közös tápjáról vagy a kábelén kapja.'),
    feed: () => ['X.' + lp, 'X.' + m0], params: [], ports: () => [...(m23 ? supplyPorts(-98, 0, -40) : []), multi(kind, 'X', x0, m12 ? 25 : hc ? -20 : -15, m12 ? 'M12' : hc ? '26 pólus' : 'M23', 45), ...sg.map((k, i) => el(k, ...at(i), m12 || hc ? k : `${chan((i >> 1) + 1)}.${i & 1}`, 'black', 45))], joins: () => [...(m23 ? [['L+', 'X.' + lp], ['M', 'X.' + m0]] : []), ...sg.map((k) => [k, 'X.' + k])],
    body: (m, p, s) => m.soft(0, 0, 0, s.w, s.h, 45, 0x39424a, 0.02), parts: () => [led(m12 ? 32.5 : x0 - 2.5, 27.5, 0x40e060, (st) => st.v('X.' + lp) === 1 && st.v('X.' + m0) === 0)],
    plate: (g, p, it) => { g.fillStyle = '#f3f1e8'; if (m12 || hc) sg.forEach((k, i) => { const [x, y] = at(i); txt(g, k, x, y + 15.5, 7); }); else supplyText(g, -98, 25, 0, -40); if (m23) for (let i = 0; i < 8; i++) { const [x] = at(i * 2); txt(g, chan(i + 1), x, 25, 9); txt(g, '.0', x, 13.5, 6.5); txt(g, '.1', x, -26.5, 6.5); g.lineWidth = 0.8; g.strokeStyle = '#8d979e'; line(g, x - 15, 32, x - 15, -55); if (i === 7) line(g, x + 15, 32, x + 15, -55); } tagsOn(g, it, [{ k: 'X', x: x0, y: m12 ? 25 : -20, kind }]); },
    sym: (g) => { circ(g, 0, 0, 12); for (let i = 0; i < (m12 ? 4 : 7); i++) circ(g, 7 * Math.cos(i * 6.283 / (m12 ? 4 : 7)), 7 * Math.sin(i * 6.283 / (m12 ? 4 : 7)), 1.5, true); },
  };
}
function mains(name, prefix, desc, param, room, info) {
  return { name, prefix, desc, cat: CATS[7], size: [100, 110, 45], max: 1, params: [param], room, info, ports: () => [el('A1', -30, -35, 'A1', 'red', 45), el('A2', 30, -35, 'A2', 'blue', 45)], loads: () => [['K', 'A1', 'A2']],
    body: (m) => m.soft(0, 0, 0, 100, 110, 45, 0xe9ebe6, 0.02).cyl('z', 50, 65, 25, 40, 5, 0xd3d7d3).cyl('z', 50, 65, 17, 40, 20, DARK, 0.03), parts: () => [led(37.5, 42.5, 0x40e060, (st) => st.el.K)],
    sym: (g) => { g.strokeRect(-26, -13, 20, 26); line(g, -26, -4, -6, 4); g.save(); g.setLineDash([2, 2]); line(g, -6, 0, 6, 0); g.restore(); g.save(); g.translate(18, 0); ICON[room](g); g.restore(); } };
}
function cylinder(dbl) {
  return {
    name: dbl ? 'Kettős működésű munka\u00ADhenger' : 'Egyszeres működésű munka\u00ADhenger', cat: CATS[1], prefix: 'A', size: (p) => ({ w: p.stroke + 80, h: 40, d: 45 }), cyl: true, dbl,
    desc: dbl ? 'Az A kamrába adott levegő kitolja, a B kamráé behúzza a rudat. A sebességet a távozó levegő fojtásával állítsd.' : 'A levegő kitolja, a rugó visszahúzza a rudat, ha az A csatlakozó leszellőzik.',
    params: [{ key: 'stroke', label: 'Löket', kind: 'num', min: 80, max: 300, step: 20, def: 100, unit: 'mm' }, { key: 'side', label: 'Csatlakozók', kind: 'sel', def: 'alul', options: { alul: 'Alul', felul: 'Felül' } }],
    ports: (p) => { const w = p.stroke + 80, y = p.side === 'felul' ? 20 : -20, d = p.side === 'felul' ? UP : DN; return [air('A', -w / 2 + 15, y, d, 'A'), ...(dbl ? [air('B', w / 2 - 15, y, d, 'B')] : [])]; }, air: () => [],
    body: (m, p, s) => { m.box(0, 0, 5, 25, 40, 40, BLACK, 0.04).box(s.w - 25, 0, 5, 25, 40, 40, BLACK, 0.04).box(25, 0, 5, s.w - 50, 40, 40, ALU, 0.025).box(25, 5, 40, s.w - 50, 5, 5, 0x98a2a9).box(25, 30, 40, s.w - 50, 5, 5, 0x98a2a9).box(5, 5, 0, 15, 30, 5, GREY).box(s.w - 20, 5, 0, 15, 30, 5, GREY); },
    parts: (p) => { const w = p.stroke + 80; return [{ k: 'rud', x: w / 2 - p.stroke / 2 + 5, y: 0, z: 20, w: p.stroke + 10, h: 10, len: 10, color: 0xdfe5e8, slide: true }, { k: 'butyok', x: w / 2 + 20, y: 0, z: 10, w: 20, h: 2 * CYL_H, len: 30, color: ORANGE, slide: true }]; },
    sym: (g, p, st) => { const x = st ? st.x / p.stroke : 0; g.strokeRect(-34, -10, 44, 20); const px = -30 + 32 * x; line(g, px, -10, px, 10); line(g, px + 3, -10, px + 3, 10); line(g, px + 3, 2, px + 45, 2); line(g, px + 3, -2, px + 45, -2); line(g, px + 45, -5, px + 45, 5); line(g, -31, -10, -31, -17); if (dbl) line(g, 7, -10, 7, -17); else if (x < 0.85) spring(g, px + 4, 0, 5 - px, 7); },
  };
}
function valve(name, desc, kind, left, right) {
  const n5 = kind !== '32', two = right === 'tekercs' || right === 'levego', big = n5 || two, [pa, pb] = n5 ? ['14', '12'] : ['12', '10'], coils = [left, right].filter((x) => x === 'tekercs').length, w = big ? 180 : 160, mid = big ? 100 : 80, e = w / 2 - 20, params = [];
  if (left === 'gomb' || (left === 'kar' && !n5)) params.push(REST);
  const ports = (n5 ? ports52 : ports32).slice();
  if (left === 'levego') ports.push(air(pa, -w / 2, 0, LT, pa)); if (right === 'levego') ports.push(air(pb, w / 2, 0, RT, pb));
  if (left === 'tekercs') ports.push(...(big ? Y1 : Y1s)); if (right === 'tekercs') ports.push(...Y2);
  const h1 = left === 'tekercs' && hand('k1', -w / 2 + 15, pa), h2 = right === 'tekercs' && hand('k2', w / 2 - 15, pb), ops = [], parts = [];
  if (h1) { ops.push(h1.op); parts.push(h1.part); } if (h2) { ops.push(h2.op); parts.push(h2.part); }
  if (left === 'gomb') { ops.push({ k: 'be', x: -e, y: 0, w: 40, h: 40, label: 'Nyomógomb' }); parts.push(cap('be', -e, 0, 14, GREEN, { z: 40, push: (st) => is(st, 'be') })); }
  if (left === 'kar') { ops.push({ k: 'be', x: -e, y: 0, w: 40, h: 50, label: 'Kar', latch: true }); parts.push({ k: 'be', x: -e, y: 0, z: 40, w: 10, h: 45, len: 10, color: RED, turn: (st) => (is(st, 'be') ? -0.7 : 0.7) }); }
  if (h1) parts.push(led(-w / 2 + 32.5, 0, 0xffb020, (st) => st.el.Y1, { z: 45 })); if (h2) parts.push(led(w / 2 - 32.5, 0, 0xffb020, (st) => st.el.Y2, { z: 45 }));
  // a rajzjel kitölti a világos előlapot, de a sötét végekre nem lóg rá
  const sq = kind === '53' ? 20 : 24, fit = Math.min(1.3, (mid - 3) / (sq * (kind === '53' ? 3 : 2) + sq * (SIDE[left] + SIDE[right])));
  return {
    fit: [sq * (SIDE[left] - SIDE[right]) / 2 * fit, 0, fit], name, desc, cat: CATS[2], prefix: left === 'tekercs' || left === 'levego' ? 'V' : 'S', size: [w, 80, 45], params, ports: () => ports, ops: () => ops, parts: () => parts, coils, pilots: [pa, pb],
    loads: () => [...(left === 'tekercs' ? [['Y1', 'Y1+', 'Y1-']] : []), ...(right === 'tekercs' ? [['Y2', 'Y2+', 'Y2-']] : [])],
    air: (p, st) => (kind === '32' ? v32(open32(p) ? !st.pos : st.pos) : kind === '52' ? v52(st.pos) : st.pos === 2 ? [] : v52(st.pos)),
    init: (st) => { st.pos = kind === '53' ? 2 : 0; },
    tick: (p, st, io, dt) => {
      const ok = pilot(st, 'p1', io.p('1'));          // elővezérlés: kell hozzá levegő
      let a = left === 'tekercs' ? ok && (st.el.Y1 || is(st, 'k1')) : left === 'levego' ? pilot(st, 'a', io.p(pa)) : is(st, 'be'), b = right === 'tekercs' ? ok && (st.el.Y2 || is(st, 'k2')) : right === 'levego' ? pilot(st, 'b', io.p(pb)) : false;
      if (kind === '53') st.pos = a && !b ? 1 : b && !a ? 0 : 2;
      else if (!two) st.pos = a ? 1 : 0;
      else if (a && !b) st.pos = 1; else if (b && !a) st.pos = 0;
    },
    body: (m, p, s) => valveBody(m, s, left, right, mid),
    sym: (g, p, st) => (kind === '32' ? valveSym(g, 0, 0, 24, box32(open32(p)), AT32, 1, left, right, st && (st.pos ? 0 : 1)) : kind === '52' ? valveSym(g, 0, 0, 24, B52, AT52, 1, left, right, st && (st.pos ? 0 : 1)) : valveSym(g, 0, 0, 20, B53, AT52, 1, left, right, st && [2, 0, 1][st.pos])),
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
  const n = timed ? 2 : 4, ki = timed === 'ki', w0 = ki ? 210 : relayW(n), ends = (k, l, x, y, c) => el(k, x, y, l, c, 40);   // ki: külön tápfeszültség, két szélső hüvellyel
  const ports = ki ? [ends('A1', 'A1', -80, 50, 'red'), ends('A2', 'A2', 80, 50, 'blue'), ends('UB', 'L+', -80, -25, 'red'), ends('U0', 'M', 80, -25, 'blue'), ...relayPorts(n).slice(2)] : relayPorts(n);
  return { name, prefix, desc, cat: CATS[5], size: [w0, 150, 40], ports: () => ports, own: true, loads: () => [['K', 'A1', 'A2'], ...(ki ? [['T', 'UB', 'U0']] : [])], contacts: (p, st) => relayContacts(n, st.on),
    params: timed ? [{ key: 't', label: 'Idő', kind: 'num', min: 0.1, max: 60, step: 0.1, def: 2, unit: 's' }] : [],
    tick: (p, st, io, dt) => { const k = st.el.K; if (!timed) { st.on = k; return; } if (ki && !st.el.T) { st.t = 0; st.on = false; return; } if (timed === 'be') { st.t = k ? (st.t || 0) + dt : 0; st.on = st.t >= p.t; } else if (k) { st.t = p.t; st.on = true; } else { st.t = Math.max(0, (st.t || 0) - dt); st.on = st.t > 0; } },
    body: (m) => m.soft(0, 0, 0, w0, 150, 40, timed ? 0x4c6a8c : 0x4a545c, 0.03), parts: () => [...(ki ? [led(67.5, 67.5, 0x58b0ff, (st) => st.el.T)] : []), led(37.5, 67.5, 0x40e060, (st) => st.el.K), led(52.5, 67.5, 0xffb020, (st) => st.on)].map((x) => Object.assign(x, { z: 40 })),
    plate: (g, p) => {
      const e = w0 / 2 - 35; if (ki) for (const [d, t] of [[-1, 'L+'], [1, 'M']]) { line(g, 80 * d, -14, 80 * d, 30, 13 * d, 30, 13 * d, 43); txt(g, t, 91 * d, -8, 7); } line(g, -e, 50, -20, 50); line(g, 20, 50, e, 50); coil(g, 0, 50, p, timed); txt(g, 'A1', 5 - e, 55.5, 7); txt(g, 'A2', e - 5, 55.5, 7);
      relayCol(n).forEach((c, i) => { const x = c + 14, y = -49; line(g, c, -55, x, -55, x, y); change(g, x, y, false); line(g, c, -25, x - 6, -25, x - 6, y + CO_H); line(g, c, 5, x + 8, 5, x + 8, y + CO_H); txt(g, `${i + 1}1`, c + 6, -60.5, 7); txt(g, `${i + 1}2`, c + 5, -19.5, 7); txt(g, `${i + 1}4`, c + 6.5, 10.5, 7); });
      dash(g, 0, 43, 0, -42.5); dash(g, relayCol(n)[0] + 13, -42.5, relayCol(n)[n - 1] + 12, -42.5);
    },
    sym: (g, p, st) => { const w = n > 2 ? 12 : 20, x0 = n > 2 ? -45 : -26, x = x0 + w + 11; coil(g, x0, 0, p, timed, w); if (ki) for (const [d, t] of [[-10, 'L+'], [10, 'M']]) { line(g, x0 + d, -7, x0 + d, -13); txt(g, t, x0 + d, -17, 4.8); } relayCol(n).forEach((c, i) => changeSym(g, x + i * 22, -6, st && st.on, [1, 2, 4].map((k) => `${i + 1}${k}`))); dash(g, x0 + w, 0, x - 1.5 + (n - 1) * 22, 0); } };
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
  sz32gorgo: { name: [-30, 19, 8], sym: [0, 0, 1] }, fojto: { name: [-24, 15, 8], sym: [0, -3, 0.95], dark: 1 }, es: { name: [-34, 20, 8], sym: [0, -4, 1.15] }, vagy: { name: [-34, 20, 8], sym: [0, -4, 1.15] }, gyors: { name: [-27, 20, 8], sym: [-1, -2, 0.92], dark: 1 },
  vissza: { name: [-20, 13, 8], sym: [0, -3, 1.1], dark: 1 }, ido: { name: [-56, 25, 9], sym: [0, 0, 1.25] }, diff: { name: [54, 24, 9], sym: [0, -1, 1.25] }, latjelzo: { name: [-18, 31, 8] },
  csatorna: { bare: 1 }, fesu: { bare: 1, dark: 1 }, m12kapocs: { name: [-60, 45, 8], dark: 1 }, m23kapocs: { name: [-177, 60, 9], dark: 1 }, m12blokk: { name: [-125, 61, 8], dark: 1 }, m12bonto: { name: [-36, 48, 9], dark: 1 }, hckapocs: { name: [-150, 78, 10], dark: 1 }, m12sziget: { name: [0, 0, 9], dark: 1 }, tapeloszto: { name: [-90, 46, 9], dark: 1 }, tapbonto: { name: [30, 47, 8], dark: 1 }, felirat: { bare: 1 },
  tavio: { name: [-150, 83, 9], dark: 1 }, taviom12: { name: [-110, 72, 9], dark: 1 }, tap: { name: [44, 43, 10], dark: 1 }, sorkapocs: { name: [107, 0, 7] }, plc: {}, hmi: {}, halozat: { name: [0, 26, 10], dark: 1 }, gomb: { name: [-28, 42, 9], dark: 1 }, kapcsolo: { name: [-28, 42, 9], dark: 1 }, veszstop: { name: [-28, 42, 9] }, lampa: { name: [0, -1, 8], dark: 1 }, jelzo: { dark: 1 }, rele: { name: [0, 66, 11], dark: 1 }, idorele: { name: [0, 66, 11], dark: 1 }, idoreleki: { name: [0, 66, 11], dark: 1 },
  xymd02: { name: [0, 0, 8] }, radiator: { name: [-20, 42, 8] }, parasito: { name: [-20, 42, 8] }, szellozteto: { name: [-20, 42, 8] }, ...Object.fromEntries(['futesvez', 'paravez', 'szellvez'].map((k) => [k, { name: [-8, 50, 10], sym: [-2, 13, 0.85], dark: 1 }])),
  reed: { name: [27, -5, 7.5], dark: 1, bare: 1 }, vegallas: { name: [-28, 19, 8], dark: 1 }, induktiv: { name: [-22, 8, 9], dark: 1 }, optikai: { name: [-22, 8, 9], dark: 1 }, nyomaskap: { name: [-24, 34, 9], dark: 1 },
};
for (const [k, d] of Object.entries(PARTS)) d.look = LOOK[k] || { name: [/^sz5/.test(k) ? 0 : -25, 28, 9], sym: d.fit };
for (const d of Object.values(PARTS)) { d.ops = d.ops || (() => []); d.parts = d.parts || (() => []); d.params = d.params || []; }
// Mester mód: a csarnok gépeihez képest a szelepek kicsik lennének, ezért ott nagyobbak (p.nagy). A leírás marad, csak a mérete nő; a nézet is ezt nagyítja.
export const BIG = 2, scaleOf = (p) => (p && p.nagy ? BIG : 1);
for (const d of Object.values(PARTS)) if (d.cat === CATS[2] || d.cat === CATS[3]) {
  const s0 = d.size, p0 = d.ports, o0 = d.ops, seen = new WeakMap(), up = (l, keys) => { let r = seen.get(l); if (!r) seen.set(l, r = l.map((q) => Object.assign({}, q, Object.fromEntries(keys.filter((k) => q[k] !== undefined).map((k) => [k, q[k] * BIG]))))); return r; };
  d.big = true; d.size = (p) => { const s = typeof s0 === 'function' ? s0(p) : { w: s0[0], h: s0[1], d: s0[2] }, k = scaleOf(p); return { w: s.w * k, h: s.h * k, d: s.d * k }; };
  d.ports = (p) => (p && p.nagy ? up(p0(p), ['x', 'y', 'z']) : p0(p)); d.ops = (p) => (p && p.nagy ? up(o0(p), ['x', 'y', 'w', 'h']) : o0(p));
}
export const defaults = (type) => Object.fromEntries(PARTS[type].params.map((d) => [d.key, d.def]));
export { CYL_H };
