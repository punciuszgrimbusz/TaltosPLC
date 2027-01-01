// Gyakorlófal – adatmodell (.tfal): elemek a falon, csövek és vezetékek, elrendezés, PLC-jelek
import { throughDucts } from './duct.js';
import T from '../../../app/src/core.js';
import { COMB, PARTS, PINS, PLC_CPU, defaults, pinPorts, scaleOf, sizeOf, CYL_H, VX } from './parts.js';
import { bitAddr, buildProject } from '../scene.js';
import { roomParams } from './room.js';

export const FORMAT = 'taltos-fal', W = 3200, H = 1700, SNAP = 10, MAX_WIRES = 4, MAX_BUS = 2, TIP = 3 * VX;
// Szerelőlapok: a Gyakorlófalon egyetlen fal van; a Mester módban minden szekrénynek saját lapja (doc.boards, mester/model.js). Az elemek x koordinátája
// közös számegyenesen él, laponként STRIDE eltolással: így egy elem lapja a helyéből következik, a szabályok pedig mindenhol ugyanazok.
export const STRIDE = 10000, WALL_BOARD = { k: 0, x0: 0, w: W, h: H };
export const boardsOf = (doc) => doc.boards || [WALL_BOARD];
export const boardOf = (doc, x) => { const k = Math.round(x / STRIDE); return boardsOf(doc).find((b) => b.k === k) || null; };
let seq = 0;
const newId = (c) => c + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);
export const createDoc = (name) => ({ format: FORMAT, version: 1, name: name || 'Új gyakorlófal', items: [], cables: [], plc: null, studio: null, mode: 'studio', cam: null, room: roomParams() });
// doc.field: a csarnok gépelemei mint bekötendő eszközök (Mester mód); nem a falon vannak, és nem kerülnek a fájlba
export const itemsOf = (doc) => (doc.field ? doc.items.concat(doc.field) : doc.items);
export const itemOf = (doc, id) => doc.items.find((i) => i.id === id) || (doc.field && doc.field.find((i) => i.id === id)) || undefined;
export function uniqueName(doc, prefix) { const used = new Set(doc.items.map((i) => i.name.toLowerCase())); if (prefix === 'PLC' && !used.has('plc')) return 'PLC'; for (let i = 1; ; i++) if (!used.has((prefix + i).toLowerCase())) return prefix + i; }
export function createItem(doc, type, x, y, rot, p) { return { id: newId('i'), type, name: uniqueName(doc, PARTS[type].prefix), x: x || 0, y: y || 0, rot: rot || 0, p: normParams(type, doc.field ? Object.assign({}, p, { nagy: true }) : p), sw: {} }; }
export function normParams(type, p) {
  const out = defaults(type);
  for (const d of PARTS[type].params) {
    const v = p && p[d.key]; if (v === undefined || v === '' || v === null) continue;
    if (d.kind === 'hmi') out[d.key] = String(v).slice(0, 60); else if (d.kind === 'ip') { if (T.IPV4_RE.test(String(v).trim())) out[d.key] = String(v).trim(); } else if (d.kind === 'num') { const n = +v; if (Number.isFinite(n)) out[d.key] = Math.min(d.max, Math.max(d.min, Math.round(Math.round((n - d.min) / d.step) * d.step * 1000 + d.min * 1000) / 1000)); } else if (d.host) { const t = String(v).trim().toLowerCase(); if (T.HOST_RE.test(t)) out[d.key] = t; } else if (d.kind === 'text') out[d.key] = String(v).replace(/\s+/g, ' ').trim().slice(0, d.max) || d.def; else if (Object.hasOwn(d.options, v)) out[d.key] = String(v);
  }
  if (p && p.nagy && PARTS[type].big) out.nagy = true;
  if (p && p.regi && PARTS[type].ios) out.regi = true;                       // a 0.25 előtti gépek állomása: név nélkül az IP-címe szerint érhető el
  if (p && p.auto && PARTS[type].central) out.auto = true; return out;      // a 0.22 előtti gépekben a szigetek bekötés nélkül is megkapták a szekrény 24 V-ját: ott ez megmarad
}
// saját feliratok: note = az elem fölötti címke, tags = az aljzatok felirata
export function cleanLabels(i) { const t = (v, n) => String(v === undefined || v === null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n), o = {}; if (t(i.note, 40)) o.note = t(i.note, 40); const l = i.tags && typeof i.tags === 'object' ? Object.entries(i.tags).map(([k, v]) => [String(k), t(v, 18)]).filter(([k, v]) => v && /^[XP]\d*$/.test(k)) : []; if (l.length) o.tags = Object.fromEntries(l); return o; }
const num = (v, d) => (Number.isFinite(+v) ? +v : d), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// 0.9.0-ban az RS485 két külön vezeték volt (A és B kapocs): egy érpárrá áll össze, a felcserélt bekötés felcserélve marad
function pairWires(doc, list) {
  const old = (r) => Array.isArray(r) && /^[AB]$/.test(r[1]) && ['plc', 'hmi'].includes((itemOf(doc, r[0]) || {}).type), rest = [], half = [];
  for (const c of list) {
    if (!c || !(old(c.a) && old(c.b))) { rest.push(c); continue; }
    const m = half.findIndex((h) => [[c.a, c.b], [c.b, c.a]].some(([p, q]) => h.a[0] === p[0] && h.b[0] === q[0] && h.a[1] !== p[1] && h.b[1] !== q[1]));
    if (m < 0) half.push(c); else { const h = half.splice(m, 1)[0]; rest.push(Object.assign({}, h, { a: [h.a[0], 'RS'], b: [h.b[0], 'RS'], color: '', swap: h.a[1] !== h.b[1] })); }
  }
  return rest;
}
export function normalizeDoc(s, field, boards) {
  if (!s || s.format !== FORMAT || !Array.isArray(s.items)) throw new Error('Ez nem gyakorlófal-fájl (.tfal).');
  if (+s.version > 1) throw new Error('Ezt a gyakorlófalat a Táltos Gyár újabb változata mentette. Frissítsd a programot.');
  const out = createDoc(String(s.name || 'Gyakorlófal')), ids = new Set(); if (field) out.field = field; if (boards) out.boards = boards;
  for (const j of s.items) {
    if (j && PARTS[j.type] && PARTS[j.type].ios && j.p && j.p.nev === undefined) j.p = Object.assign({}, j.p, { regi: true });
    const i = j && j.type === 'idorele' && j.p && j.p.mode === 'ki' ? Object.assign({}, j, { type: 'idoreleki' }) : j;   // 0.6.0-ig egy elem volt, választható működéssel
    if (!i || !Object.keys(PARTS).includes(i.type) || (PARTS[i.type].mester && !field) || (PARTS[i.type].max && !(field && PARTS[i.type].many) && out.items.filter((x) => x.type === i.type).length >= PARTS[i.type].max)) continue;
    if (!boardOf(out, num(i.x, 0))) continue; const id = i.id && !ids.has(String(i.id)) ? String(i.id) : newId('i'); ids.add(id);
    const it = { id, type: i.type, name: String(i.name || uniqueName(out, PARTS[i.type].prefix)).slice(0, 24), x: num(i.x, 0), y: num(i.y, H / 2), rot: ((Math.round(num(i.rot, 0)) % 4) + 4) % 4, p: normParams(i.type, field ? Object.assign({}, i.p, { nagy: true }) : i.p), sw: {} };
    for (const o of PARTS[i.type].ops(it.p)) if (o.latch && i.sw && i.sw[o.k]) it.sw[o.k] = true;
    if (PARTS[i.type].host) { it.host = String(i.host || ''); it.u = num(i.u, 0); }
    Object.assign(it, cleanLabels(i)); out.items.push(it);
  }
  out.items = out.items.filter((i) => !PARTS[i.type].host || out.items.some((h) => h.id === i.host && PARTS[h.type].cyl));
  settle(out);
  // a négyérintkezős relé és a késve kikapcsoló időrelé szélesebb a réginél: ha emiatt a szomszédjába lógna, a legközelebbi szabad helyre kerül
  for (const i of out.items) if (/^(rele|idoreleki)$/.test(i.type) && clash(out, i)) { const { x, y } = i; let ok = false; for (let r = 1; r <= 30 && !ok; r++) for (const [a, b] of [[r, 0], [-r, 0], [0, r], [0, -r]]) { i.x = x + a * SNAP; i.y = y + b * SNAP; if (!clash(out, i)) { ok = true; break; } } if (!ok) { i.x = x; i.y = y; } }
  // a 0.21 előtti Mester-gépben a szelepek, a 0.22 előttiben az I/O szigetek is kisebbek voltak: ha a nagyobb nem fér el, a legközelebbi szabad helyre kerül, vagy marad a régi méreténél
  for (const i of out.items) if ((i.p.nagy || field && PARTS[i.type].passive) && clash(out, i)) { const { x, y } = i; let at = null; for (let r = 1; r <= 30 && !at; r++) for (let k = -r; k <= r && !at; k++) for (const [a, b] of [[r, k], [-r, k], [k, r], [k, -r]]) { i.x = x + a * SNAP; i.y = y + b * SNAP; if (!clash(out, i)) { at = [i.x, i.y]; break; } } if (!at) { delete i.p.nagy; [i.x, i.y] = [x, y]; } }
  for (const c of pairWires(out, Array.isArray(s.cables) ? s.cables : [])) {
    if (!c || !Array.isArray(c.a) || !Array.isArray(c.b)) continue;
    const e = canPlug(out, c.a, c.b, null, true); if (e) continue;
    out.cables.push({ id: newId('c'), a: [String(c.a[0]), String(c.a[1])], b: [String(c.b[0]), String(c.b[1])], slack: clamp(num(c.slack, 20), 0, 100), color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : '', clips: (Array.isArray(c.clips) ? c.clips : []).filter((q) => Array.isArray(q)).slice(0, 60).map((q) => onBoard(out, num(q[0], 0), num(q[1], 0))).filter(Boolean) });
    const last = out.cables[out.cables.length - 1]; if (c.swap && isBus(out, last)) last.swap = true; if (c.ch && plugOf(out, last) === 'm8') last.ch = 1;
    if (field && Array.isArray(c.way)) { const w = c.way.filter((q) => Array.isArray(q) && q.length >= 2 && q.length <= 4 && q.every(Number.isFinite)).slice(0, 60); if (w.length) last.way = w; }
    if (field) for (const k of ['ga', 'gb']) if (Array.isArray(c[k]) && ['alul', 'bal', 'jobb', 'felul'].includes(c[k][0]) && Number.isFinite(c[k][1])) last[k] = [c[k][0], Math.round(c[k][1]), ...(Number.isFinite(c[k][2]) ? [Math.round(c[k][2])] : [])];
    if (field && Number.isFinite(c.kint)) last.kint = clamp(c.kint, 0, 100);
  }
  if (s.plc && s.plc.sol) out.plc = { sol: s.plc.sol, plcId: s.plc.plcId || null, file: String(s.plc.file || '') };
  if (s.studio && s.studio.id) out.studio = { id: String(s.studio.id), name: String(s.studio.name || '') };
  out.mode = s.mode === 'plc' && out.plc ? 'plc' : 'studio';
  out.room = roomParams(s.room);
  if (s.cam && Array.isArray(s.cam) && s.cam.length === 5 && s.cam.every(Number.isFinite)) out.cam = s.cam;
  return out;
}

// ---- geometria ----
// a pont a lap szélein belülre húzva; null, ha nincs ott lap
export function onBoard(doc, x, y) { const b = boardOf(doc, x); return b && [clamp(Math.round(x), b.x0 - b.w / 2, b.x0 + b.w / 2), clamp(Math.round(y), 0, b.h)]; }
const CS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const turn = (rot, x, y) => { const [c, s] = CS[rot]; return [x * c - y * s, x * s + y * c]; };
export const toWall = (it, x, y) => { const [a, b] = turn(it.rot, x, y); return [it.x + a, it.y + b]; };
export const toItem = (it, x, y) => turn((4 - it.rot) % 4, x - it.x, y - it.y);
// a hengerre pattintott érzékelő helye a hengertől függ
export function settle(doc) {
  for (const i of doc.items) if (PARTS[i.type].host) { const h = itemOf(doc, i.host); if (!h) continue; const w = sizeOf(h.type, h.p).w / 2 - 40; i.u = clamp(Math.round(i.u / 5) * 5, -w, w); const up = h.p.side === 'felul' ? -1 : 1; [i.x, i.y] = toWall(h, i.u, up * 35); i.rot = up > 0 ? h.rot : (h.rot + 2) % 4; }
}
const rectOf = (it, x0, y0, x1, y1) => { const [a, b] = toWall(it, x0, y0), [c, d] = toWall(it, x1, y1); return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]; };
export const bodyRect = (it) => { const s = sizeOf(it.type, it.p); return rectOf(it, -s.w / 2, -s.h / 2, s.w / 2, s.h / 2); };
// a henger bütykének útja is foglalt terület
export function rects(it) { const out = [bodyRect(it)]; if (PARTS[it.type].cyl) { const s = sizeOf(it.type, it.p); out.push(rectOf(it, s.w / 2, -CYL_H, s.w / 2 + 30 + it.p.stroke, CYL_H)); } return out; }
const over = (a, b) => a[0] < b[2] - 0.1 && b[0] < a[2] - 0.1 && a[1] < b[3] - 0.1 && b[1] < a[3] - 0.1;
export function clash(doc, it) {
  const mine = rects(it), b = boardOf(doc, it.x);
  if (!b || mine.some((r) => r[0] < b.x0 - b.w / 2 || r[2] > b.x0 + b.w / 2 || r[1] < 0 || r[3] > b.h)) return doc.boards ? 'a szerelőlap széle' : 'a fal széle';
  for (const o of doc.items) if (o.id !== it.id && !(o.host && o.host === it.id) && o.id !== it.host && rects(o).some((r) => mine.some((m) => over(m, r)))) return o.name;
  return null;
}
// A vezetékcsatorna hosszabbítása: két irányba egyformán nő; amelyik vége akadályba ütközik, ott megáll, és a maradék a másik végén folytatódik.
// Visszatér: a kért hosszból ennyi mm nem fért el.
export function stretch(doc, it, p) {
  const len = it.p.len, add = p.len - len, v = it.rot % 2 ? 'y' : 'x', x0 = it.x, y0 = it.y, E = 10;
  const at = (lo, hi) => { it.x = x0; it.y = y0; it[v] += (hi - lo) / 2; it.p = Object.assign({}, p, { len: len + lo + hi }); return !clash(doc, it); };
  const free = (q, max) => { let k = 0; while (k + E <= max && at(q ? 0 : k + E, q ? k + E : 0)) k += E; return k; };
  if (add <= 0 || at(add / 2, add / 2)) { it.p = p; return 0; }
  const lo = free(0, add), hi = free(1, add), a = Math.min(lo, Math.max(add / 2, add - hi)), b = Math.min(hi, add - a), cut = (a + b) % 20;
  if (b >= cut) at(a, b - cut); else at(a - cut, b); return add - (it.p.len - len);
}
// Lerakáskor a vezetékcsatorna legfeljebb want hosszú: ha a mutatott helyen (x, y) ennyi nem fér el, a szabad oldal felé csúszik, és akkora lesz, amekkora ott elfér.
// Visszatér: a tényleges hossz, vagy 0, ha a legrövidebb sem fér oda.
export function fitDuct(doc, it, x, y, want) {
  const full = Object.assign({}, it.p, { len: want }), v = it.rot % 2 ? 'y' : 'x', c = v === 'x' ? 'y' : 'x', at = { x, y }; Object.assign(it, { x, y, p: full }); if (!clash(doc, it)) return want;
  it.p = Object.assign({}, it.p, { len: 100 });
  for (const q of [0, 10, -10, 20, -20, 30, -30]) for (let k = 0; k <= 12; k++) { it[c] = at[c] + q; it[v] = at[v] + (k & 1 ? 10 : -10) * ((k + 1) >> 1); if (!clash(doc, it)) { stretch(doc, it, full); return it.p.len; } }
  Object.assign(it, { x, y, p: full }); return 0;
}
// elem + a rajta lévő érzékelők együttes vizsgálata
export const clashAll = (doc, ids) => { for (const i of doc.items) if (ids.includes(i.id) || ids.includes(i.host)) { const c = clash(doc, i); if (c) return [i.name, c]; } return null; };

// ---- csatlakozók, kábelek ----
export const portOf = (doc, ref) => { const it = itemOf(doc, ref[0]); return it ? PARTS[it.type].ports(it.p).find((p) => p.k === ref[1]) || null : null; };
export const sameRef = (a, b) => a[0] === b[0] && a[1] === b[1];
export const cablesAt = (doc, ref) => doc.cables.filter((c) => sameRef(c.a, ref) || sameRef(c.b, ref));
// a cső / vezeték végpontja a falon (mm) és a kilépés iránya; n = hányadik dugó ugyanabban a hüvelyben
export const PLUG = 18;      // a dugó hossza (mm)
// a dugó szélessége (mm). A Mester módban egy méretrend van: a szekrényben és a gépen is ugyanakkora egy-egy fajta (a gépen kicsivel nagyobb, mert a kábel is vastagabb)
const PLUG_W = { m8: 13, m12: 17, m23: 26, hc: 30, pwr: 17, net: 14, el: 13, air: 17 };
export const plugW = (kind, k) => (PLUG_W[kind] || 13) * (k || 1);
export function portPos(doc, ref, n) {
  const it = itemOf(doc, ref[0]), p = it && portOf(doc, ref); if (!p) return null;
  if (it.at) return it.at(p);
  if (p.kind === 'air') { const [x, y] = toWall(it, p.x + p.dir[0] * TIP, p.y + p.dir[1] * TIP), d = turn(it.rot, p.dir[0], p.dir[1]); return { x, y, z: p.z, dir: [d[0], d[1], 0], kind: 'air' }; }
  const [x, y] = toWall(it, p.x, p.y);
  return { x, y, z: p.z + PLUG + (n || 0) * (p.pair ? PLUG : 12), dir: [0, 0, 1], kind: p.kind, w: doc.field ? plugW(p.kind, scaleOf(it.p)) : 0, side: p.kind === 'bus' ? turn(it.rot, 1, 0) : null };
}
const onField = (doc, ref) => { const i = doc.field && itemOf(doc, ref[0]); return !!(i && i.at); };
export const sideOf = (doc, ref) => { const i = itemOf(doc, ref[0]); return !i || i.at ? null : boardOf(doc, i.x); };      // melyik lapon van a csatlakozó; gépelemnél null
// Egy kábel szerelőlapokon futó szakaszai. Egy lapon belül egy szakasz; ha a másik vége gépen vagy másik szekrényben van, a szakasz a szekrény
// kábelkivezetésénél ér véget (doc.gland: mester/route.js), onnan a szabadon lógó kábel ('<id>~') viszi tovább. A nyitott kis szerelőlapról a kábel végig szabadon megy.
export function parts(doc, c) {
  const A = sideOf(doc, c.a), B = sideOf(doc, c.b), clips = (b) => c.clips.map((q, i) => i).filter((i) => boardOf(doc, c.clips[i][0]) === b), port = (e) => portPos(doc, c[e], plugNo(doc, c, e)), out = [];
  if (A && A === B) out.push({ key: c.id, board: A, gland: 0, a: port('a'), b: port('b'), clips: clips(A), refs: [c.a, c.b] });
  else { if (A && !A.open) out.push({ key: c.id, board: A, gland: 2, a: port('a'), b: doc.gland ? doc.gland(c, 'a') : null, clips: clips(A), refs: [c.a, null] }); if (B && !B.open) out.push({ key: A && !A.open ? c.id + '^' : c.id, board: B, gland: 1, a: doc.gland ? doc.gland(c, 'b') : null, b: port('b'), clips: clips(B), refs: [null, c.b] }); }
  return out.filter((q) => q.a && q.b);
}
// szekrényből szekrénybe áttett elem: szál vezeték nem maradhat a régi helyén; settleClips: a kábel által elhagyott lap bilincsei lekerülnek
export const torn = (doc, id) => (doc.boards ? doc.cables.find((c) => (c.a[0] === id || c.b[0] === id) && (portOf(doc, c.a) || {}).kind === 'el' && sideOf(doc, c.a) !== sideOf(doc, c.b)) || null : null);
// Lazaság: a szekrényből kilépő kábelnek a szekrényen belül (slack) és kívül (kint) külön állítható
export const outKey = (doc, c) => [c.a, c.b].some((r) => { const b = sideOf(doc, r); return b && !b.open; }) && leaves(doc, c) ? 'kint' : 'slack', outSlack = (doc, c) => { const v = c[outKey(doc, c)]; return v === undefined ? c.slack : v; };
export function settleClips(doc) { for (const c of doc.cables) if (c.clips.length) { const A = sideOf(doc, c.a), B = sideOf(doc, c.b), l = c.clips.filter((q) => { const b = boardOf(doc, q[0]); return b && (b === A || b === B) && (A === B || !b.open); }); if (l.length !== c.clips.length) c.clips = l; } }
export const baseId = (key) => key.replace(/[~^]$/, '');
export const leaves = (doc, c) => sideOf(doc, c.a) !== sideOf(doc, c.b) || (!!doc.field && onField(doc, c.a));      // a szekrényen kívül is fut
// a megfogott bilincs a vezetékcsatornában középvonalba, a fésűben a legközelebbi szabad fogba ugrik
export function snapClip(doc, x, y, c, n) {
  for (const i of doc.items) {
    const d = PARTS[i.type]; if (!d.comb) continue; const s = sizeOf(i.type, i.p), [u, v] = toItem(i, x, y); if (Math.abs(u) > s.w / 2 || Math.abs(v) > s.h / 2 + 12) continue;
const used = new Set(); for (const o of doc.cables) o.clips.forEach((q, k) => { if (o === c && k === n) return; const [a, b] = toItem(i, q[0], q[1]); if (Math.abs(b) < 3) used.add(Math.round((a + s.w / 2 - 20) / COMB)); });
    const at = (u + s.w / 2 - 20) / COMB, free = Array.from({ length: i.p.n }, (_, k) => k).filter((k) => !used.has(k)).sort((a, b) => Math.abs(a - at) - Math.abs(b - at)); if (free.length) return toWall(i, 20 + free[0] * COMB - s.w / 2, 0).map(Math.round);
  }
  return [x, y];
}
// ---- M8 és M12 ----
// Az egyjeles készülék kábele M8-as (3 ér), a kétjelesé M12-es (4 ér). Az M8-as dugó M12-es aljzatba is illik, és ott mindig a 4-es érre (.0) kerül; fordítva nem.
const isPair = (doc, ref) => { const p = portOf(doc, ref); return !!(p && p.pair); }, M812 = (a, b) => (a === 'm8' && b === 'm12') || (a === 'm12' && b === 'm8');
export const mates = (a, b) => a === b || M812(a, b);      // összedugható csatlakozófajták (a készülékek M12-es kábele kivétel: canPlug)
// a kétcsatornás aljzat (parts.js: pair) mely csatornáit használja a kábel e vége: 0, 1, 2 = mindkettőt; null: nem ilyen aljzat.
// c.ch: csak a 0.27 előtti gépekben, ha az átalakítónak nem jutott hely (mester/model.js: splitPairs)
export const chanOf = (doc, c, e) => (!isPair(doc, c[e]) ? null : plugOf(doc, c) !== 'm8' ? 2 : c.ch ? 1 : 0);
// a csatlakozóban lévő kábel; kétcsatornásnál a kért csatornáé
export const cableOn = (doc, ref, ch) => { const l = cablesAt(doc, ref); return isPair(doc, ref) && ch !== undefined ? l.find((c) => { const k = chanOf(doc, c, sameRef(c.a, ref) ? 'a' : 'b'); return k === 2 || k === ch; }) : l[l.length - 1]; };
// többpólusú kábel: melyik ere melyik érintkezőt köti össze
export function pinPairs(doc, c) { const k = plugOf(doc, c), l = PINS[k].map((n) => [n, n]); if (k === 'm8' && c.ch) l[2] = chanOf(doc, c, 'a') !== null ? ['2', '4'] : ['4', '2']; return l; }
export const plugNo = (doc, c, end) => cablesAt(doc, c[end]).indexOf(c);
// a kézben lévő kábel helye az aljzatban, mielőtt bedugnád
export const nextPlug = (doc, ref) => ((portOf(doc, ref) || {}).pair ? 0 : cablesAt(doc, ref).length);
// old: betöltéskor a 0.27 előtti, két kábeles aljzat is átjön (utána átalakítót kap)
export function canPlug(doc, a, b, skip, old) {
  const p = portOf(doc, a), q = portOf(doc, b);
  if (!p || !q) return 'Nincs ilyen csatlakozó.';
  if (sameRef(a, b)) return 'A két vége nem mehet ugyanabba a csatlakozóba.';
  const dev = (r, k) => k.kind === 'm12' && onField(doc, r); if (M812(p.kind, q.kind) && (dev(a, p) || dev(b, q))) return 'Ennek a készüléknek két jele van, ezért M12-es kábelt kap, az pedig nem fér M8-as aljzatba. I/O sziget, távoli I/O vagy M12-es átalakító kell hozzá.';
  if (!mates(p.kind, q.kind) && (PINS[p.kind] || PINS[q.kind])) { const k = ['hc', 'm23', 'm12', 'm8', 'pwr'].find((n) => p.kind === n || q.kind === n); return `${PLUG_NAME[k]} csak ${k === 'm8' ? 'M8-as vagy M12-es' : 'ugyanolyan'} aljzatba dugható. A szekrényben ehhez ${PLUG_NEED[k]} kell.`; }
  if (!mates(p.kind, q.kind)) return p.kind === 'bus' || q.kind === 'bus' ? 'Az RS485-kábel csak RS485-csatlakozóba (lila keret) dugható.' : p.kind === 'net' || q.kind === 'net' ? 'Hálózati kábel csak hálózati aljzatba (NET) dugható.' : 'Cső csak légcsatlakozóba, vezeték csak villamos hüvelybe dugható.';
  if (p.kind === 'el' && sideOf(doc, a) !== sideOf(doc, b)) return 'Szál vezeték nem mehet át egyik szekrényből a másikba. Használj I/O szigetet többpólusú kábellel, a tápnak pedig tápkábelt: 24 V-os kábelelosztótól a másik szekrény tápelosztójáig.';
  for (const r of [a, b]) { const n = cablesAt(doc, r).filter((c) => c !== skip).length; if (n >= (old && isPair(doc, r) ? 2 : p.kind === 'el' ? MAX_WIRES : p.kind === 'bus' ? MAX_BUS : 1)) return p.kind === 'bus' ? 'Ebben az RS485-csatlakozóban már két kábel van. A buszt eszközről eszközre fűzd tovább.' : PINS[p.kind] ? isPair(doc, r) ? 'Ebben az aljzatban már van kábel. Két egyjeles készülékhez M12-ből két M8-asra bontó átalakító kell.' : 'Ebben az aljzatban már van kábel.' : p.kind === 'net' ? 'Ebben az aljzatban már van hálózati kábel. Elágazáshoz hálózati kapcsoló kell.' : p.kind === 'air' ? 'Ebben a csatlakozóban már van cső. Elágazáshoz T-idom vagy légelosztó kell.' : `Egy hüvelybe legfeljebb ${MAX_WIRES} dugó fér. Használj potenciálelosztót.`; }
  if (doc.cables.some((c) => c !== skip && ((sameRef(c.a, a) && sameRef(c.b, b)) || (sameRef(c.a, b) && sameRef(c.b, a))))) return 'Ez a két pont már össze van kötve.';
  return null;
}
export function connect(doc, a, b, o) { const e = canPlug(doc, a, b); if (e) throw new Error(e); const c = Object.assign({ id: newId('c'), a, b, slack: portOf(doc, a).kind === 'air' ? 14 : 22, color: '', clips: [] }, o); delete c.ch; doc.cables.push(c); return c; }
export function removeItems(doc, ids) { const all = new Set(ids); for (const i of doc.items) if (all.has(i.host)) all.add(i.id); doc.items = doc.items.filter((i) => !all.has(i.id)); doc.cables = doc.cables.filter((c) => !all.has(c.a[0]) && !all.has(c.b[0])); }
// megváltozott paraméterek után a megszűnt csatlakozók kábelei kiesnek
export const pruneCables = (doc) => { doc.cables = doc.cables.filter((c) => { const p = portOf(doc, c.a), q = portOf(doc, c.b); return p && q && mates(p.kind, q.kind) && !(M812(p.kind, q.kind) && [[p, c.a], [q, c.b]].some(([k, r]) => k.kind === 'm12' && onField(doc, r))); }); };
export const isAir = (doc, c) => { const p = portOf(doc, c.a); return !!p && p.kind === 'air'; };
export const isNet = (doc, c) => { const p = portOf(doc, c.a); return !!p && p.kind === 'net'; };
export const isBus = (doc, c) => { const p = portOf(doc, c.a); return !!p && p.kind === 'bus'; };
export const plugOf = (doc, c) => { const p = portOf(doc, c.a), q = portOf(doc, c.b); return !p || !PINS[p.kind] ? '' : p.kind === 'm12' && q && q.kind === 'm8' ? 'm8' : p.kind; };      // többpólusú kábel fajtája
export const isField = (doc, c) => !!doc.field && [c.a, c.b].some((r) => onField(doc, r));
export const PLUG_COLOR = { m12: '#d9a21f', m23: '#d8681c', hc: '#5b6a75', pwr: '#3a4147', m8: '#e6c653' };
export const PLUG_NAME = { m8: 'M8-as kábel', m12: 'M12-es kábel', m23: 'M23-as kábel', hc: '26 pólusú kábel', pwr: '24 V-os tápkábel' };
const PLUG_NEED = { m8: 'I/O sziget, távoli I/O vagy M8-as átalakító', m12: 'I/O sziget, távoli I/O vagy M12-es átalakító', m23: 'M23-as I/O sziget', hc: 'ugyanilyen (régi) sziget', pwr: '24 V-os kábelelosztó vagy tápelosztó' };
export const BUS_COLOR = '#7b3fa6', NET_COLOR = '#1d6b40';      // az RS485-kábel lila köpenye, a hálózati kábel sötétzöldje
export function cableColor(doc, c) {
  if (isBus(doc, c)) return BUS_COLOR;
  if (c.color) return c.color;
  if (plugOf(doc, c)) return PLUG_COLOR[plugOf(doc, c)];
  if (isAir(doc, c)) return '#3f86d8'; if (isNet(doc, c)) return NET_COLOR;
  const k = [portOf(doc, c.a), portOf(doc, c.b)].map((p) => p && p.color);
  return k.includes('red') ? '#d23a30' : k.includes('blue') ? '#2f62c8' : '#22272b';
}

// ---- rendezés: derékszögű nyomvonal az elemek között, bilincsekkel ----
const G = 20;
export function tidy(doc, ids) {
  let done = 0; const list = doc.cables.filter((c) => !ids || ids.includes(c.id)), was = new Map(list.map((c) => [c.id, new Map()]));
  for (const b of boardsOf(doc)) { const l = list.flatMap((c) => parts(doc, c).filter((q) => q.board === b).map((q) => Object.assign(q, { c }))); if (l.length) done += tidyBoard(doc, b, l, was); }
  for (const c of list) { const w = was.get(c.id); if (w.size) { c.clips = parts(doc, c).flatMap((q) => w.get(q.key) || q.clips.map((i) => c.clips[i])); c.slack = 0; } }
  return done;
}
function tidyBoard(doc, b, list, res) {
  const W = b.w, H = b.h, NX = Math.floor(W / G) + 1, NY = Math.floor(H / G) + 1, X0 = b.x0 - W / 2, items = doc.items.filter((i) => boardOf(doc, i.x) === b);
  const block = new Uint8Array(NX * NY), duct = new Uint8Array(NX * NY), used = new Float32Array(NX * NY * 2);
  const at = (x, y) => [clamp(Math.round((x - X0) / G), 0, NX - 1), clamp(Math.round(y / G), 0, NY - 1)];
  let low = 1;      // a legolcsóbb lépés: a csatornában haladó
  for (const i of items) if (PARTS[i.type].duct) { low = 0.4; const r = bodyRect(i), [x0, y0] = at(r[0] + 20, r[1] + 20), [x1, y1] = at(r[2] - 20, r[3] - 20); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) duct[y * NX + x] = 1; }
  for (const i of items) if (!PARTS[i.type].duct && !PARTS[i.type].comb) for (const r of rects(i)) for (let y = Math.ceil((r[1] - 6) / G); y <= (r[3] + 6) / G; y++) for (let x = Math.ceil((r[0] - X0 - 6) / G); x <= (r[2] - X0 + 6) / G; x++) if (x >= 0 && y >= 0 && x < NX && y < NY) block[y * NX + x] = 1;
  // a már rendezett kábelek sávjai foglaltak
  const mark = (pts) => { for (let i = 1; i < pts.length; i++) { let [x, y] = at(...pts[i - 1]); const [X, Y] = at(...pts[i]), hor = Math.abs(X - x) >= Math.abs(Y - y) ? 0 : 1; for (let k = 0; k < 400 && (x !== X || y !== Y); k++) { used[(y * NX + x) * 2 + hor]++; x += Math.sign(X - x); y += Math.sign(Y - y); } used[(y * NX + x) * 2 + hor]++; } };
  for (const c of doc.cables) if (!list.some((q) => q.c === c)) for (const q of parts(doc, c)) if (q.board === b && q.clips.length > 1) mark(q.clips.map((i) => c.clips[i]));
  const through = throughDucts(doc), D = [[1, 0], [0, 1], [-1, 0], [0, -1]], len = ({ a, b }) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  let done = 0;
  for (const q of list.slice().sort((a, b) => len(a) - len(b))) {
    const { a, b } = q;
    // kilépés: a cső a csatlakozó irányába, a vezeték az elem legközelebbi széléig
    const out = (p, ref) => {
      if (p.gland) return at(p.x, p.y);
      if (p.kind === 'air') { let [x, y] = at(p.x + p.dir[0] * 25, p.y + p.dir[1] * 25); for (let k = 0; k < 4 && block[y * NX + x]; k++) { x = clamp(x + p.dir[0], 0, NX - 1); y = clamp(y + p.dir[1], 0, NY - 1); } return [x, y]; }
      const r = bodyRect(itemOf(doc, ref[0])), o = [[r[1] - 24, 0, -1], [r[3] + 24, 0, 1]].map(([y, , d]) => ({ y, d, c: Math.abs(p.y - y) })).sort((u, v) => u.c - v.c);
      for (const q of o) { let [x, y] = at(p.x, q.y); for (let k = 0; k < 3 && block[y * NX + x]; k++) y = clamp(y + q.d, 0, NY - 1); if (!block[y * NX + x]) return [x, y]; }
      return at(p.x, o[0].y);
    };
    const s = out(a, q.refs[0]), e = out(b, q.refs[1]), path = route(s, e);
    if (!path) continue;
    // vezetéknél a sarkon egy bilincs, csőnél a kanyar két oldalán egy-egy, a hosszú egyenesen közbülsők
    const pt = ([x, y]) => [x * G + X0, y * G], clips = [];
    const cor = path.filter((p, i) => i === 0 || i === path.length - 1 || (path[i + 1][0] - p[0] !== p[0] - path[i - 1][0]) || (path[i + 1][1] - p[1] !== p[1] - path[i - 1][1])).map(pt);
    // az első és az utolsó szakasz a csatlakozó vonalába áll, így nincs törés a dugónál
    const line = (p, i, n) => { const v = p.dir[0] ? 1 : 0, o = v ? p.y : p.x; if (cor[n] && cor[n][v] === cor[i][v] && cor.length > 2) cor[n][v] = o; cor[i][v] = o; };
    line(a, 0, 1); line(b, cor.length - 1, cor.length - 2);
    const thin = a.kind !== 'air';
    let last = null; const add = (p) => { if (!through || !through.at(...p)) clips.push(p); }, pass = (p) => { const D = through && through.at(...p); if (D && D !== last) clips.push(through.mid(D, ...p)); last = D; };
    cor.forEach((p, i) => {
      const n = cor[i + 1], prev = cor[i - 1], cut = (t) => { const L = Math.hypot(t[0] - p[0], t[1] - p[1]) || 1, k = Math.min(18, L * 0.4); return [p[0] + (t[0] - p[0]) / L * k, p[1] + (t[1] - p[1]) / L * k]; };
      if (prev && n && !thin) { add(cut(prev)); add(cut(n)); } else add(p);
      if (!n) return; const L = Math.hypot(n[0] - p[0], n[1] - p[1]), m = Math.floor(L / (thin ? 340 : 260)), on = (d) => [p[0] + (n[0] - p[0]) * d / (L || 1), p[1] + (n[1] - p[1]) * d / (L || 1)]; let k = 1;
      for (let d = 0; d <= L; d += 10) { pass(on(d)); if (k <= m && d >= L * k / (m + 1)) { add(on(d)); k++; } }
    });
    // egyenesen a csatornába futó vezetéknek nem kell bilincs a csatlakozó tövében
    if (through && thin) { const bare = (p, n, e) => p && n && !through.at(...p) && through.at(...n) && Math.min(Math.abs(p[0] - e.x), Math.abs(p[1] - e.y)) < 3; if (bare(clips[0], clips[1], a)) clips.shift(); if (bare(clips[clips.length - 1], clips[clips.length - 2], b)) clips.pop(); }
    res.get(q.c.id).set(q.key, clips.map(([x, y]) => [clamp(Math.round(x), X0, X0 + W), clamp(Math.round(y), 0, H)])); mark(cor); done++;
  }
  return done;
  function route(s, e) {
    const cost = new Float64Array(NX * NY * 4).fill(Infinity), from = new Int32Array(NX * NY * 4).fill(-1), heap = [];
    const push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = 2 * i + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[i][0] <= heap[m][0]) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return t; };
    for (let d = 0; d < 4; d++) { const k = (s[1] * NX + s[0]) * 4 + d; cost[k] = 0; push(0, k); }
    while (heap.length) {
      const [, k] = pop(), d = k & 3, cell = k >> 2, x = cell % NX, y = (cell - x) / NX, g = cost[k];
      if (x === e[0] && y === e[1]) { const out = []; for (let q = k; q >= 0; q = from[q]) { const w = q >> 2, X = w % NX, p = [X, (w - X) / NX], l = out[0]; if (!l || l[0] !== p[0] || l[1] !== p[1]) out.unshift(p); } return out; }
      for (let n = 0; n < 4; n++) {
        if (((n + 2) & 3) === d && g > 0) continue;
        const X = x + D[n][0], Y = y + D[n][1]; if (X < 0 || Y < 0 || X >= NX || Y >= NY) continue;
        const w = Y * NX + X, end = X === e[0] && Y === e[1], hor = n & 1, in1 = duct[w], c = g + (in1 ? low : 1) + (n !== d ? 3 : 0) + (block[w] && !end ? 40 : 0) + used[w * 2 + hor] * (in1 ? 0.05 : 6) + used[w * 2 + (hor ^ 1)] * (in1 ? 0 : 0.7);
        const m = w * 4 + n; if (c < cost[m] - 1e-9) { cost[m] = c; from[m] = k; push(c + low * (Math.abs(X - e[0]) + Math.abs(Y - e[1])), m); }
      }
    }
    return null;
  }
}

// ---- PLC-jelek: melyik lábra mi van kötve ----
export const plcItem = (doc) => doc.items.find((i) => i.type === 'plc') || null;
// villamos hálózatok a vezetékek és a sínek mentén: find = egy érintkező hálózata, nets = hálózat → a végpontjai [elem, érintkező] (a sorkapcsok, szigetek csak továbbadják)
export function netsOf(doc) {
  const up = new Map(), key = (r) => r[0] + '.' + r[1], find = (k) => { while (up.has(k)) k = up.get(k); return k; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) up.set(a, b); };
  for (const c of doc.cables) if (plugOf(doc, c)) for (const [n, m] of pinPairs(doc, c)) join(key(c.a) + '.' + n, key(c.b) + '.' + m); else if (!isAir(doc, c)) join(key(c.a), key(c.b));
  for (const i of itemsOf(doc)) if (PARTS[i.type].joins) for (const g of PARTS[i.type].joins(i.p)) for (const k of g) join(i.id + '.' + g[0], i.id + '.' + k);
  const nets = new Map(); for (const i of itemsOf(doc)) if (!PARTS[i.type].joins) for (const t of PARTS[i.type].ports(i.p).flatMap(PARTS[i.type].pins || pinPorts)) if (t.kind === 'el') { const n = find(i.id + '.' + t.k); if (nets.has(n)) nets.get(n).push([i, t]); else nets.set(n, [[i, t]]); }
  return { find, nets };
}
// of: a PLC helyett egy távoli I/O-állomás csatornái (ilyenkor addr: DI0, DQ3…)
export function wallIo(doc, of) {
  const plc = of || plcItem(doc); if (!plc) return []; const { find, nets } = netsOf(doc), out = [], used = new Set();
  const chans = of ? ['I', 'Q'].flatMap((d) => PARTS[of.type].ios[d].map((k, n) => ({ k, dir: d, addr: 'D' + d + n }))) : PARTS.plc.ports(plc.p).filter((p) => /^[IQ]\d/.test(p.k)).map((p) => ({ k: p.k, dir: p.k[0], addr: '%' + p.k }));
  for (const p of chans) {
    const ends = (nets.get(find(plc.id + '.' + p.k)) || []).filter(([i]) => i !== plc);
    const wired = cablesAt(doc, [plc.id, of ? p.k.split('.')[0] : p.k]).length > 0 && (!of || !p.k.includes('.') || ends.length > 0), e = ends[0];
    let name = '', comment = '';
    if (e) {
      const [i, t] = e, d = PARTS[i.type], multi = d.coils === 2 || (i.type === 'gomb' && ends.length > 1);
      name = i.name + (d.coils === 2 ? '_' + d.pilots[t.k.startsWith('Y1') ? 0 : 1] : d.tagOf && d.tagOf(i.p, t.k) ? '_' + d.tagOf(i.p, t.k) : ''); if (i.host) { const h = itemOf(doc, i.host); comment = `${d.name} a(z) ${h.name} hengeren, ${i.u < 0 ? 'behúzva' : 'kitolva'}`; } else comment = d.name + (multi || d.contacts || d.tagOf ? ' ' + t.label : '');
      const base = name; for (let n = 2; used.has(name.toLowerCase()); n++) name = base + '_' + n; used.add(name.toLowerCase());
    }
    out.push({ k: p.k, dir: p.dir, addr: p.addr, wired, ends: ends.map(([i, t]) => ({ id: i.id, name: i.name, term: t.label })), name, comment });
  }
  return out;
}
// a fal egyik eszköze terepi eszközként a PLC-hez kötve (conn: 'rtu' | 'eth'); Ethernethez a PLC alhálózatba kerül
export function bindField(sol, plc, item, conn) {
  const nm = item.name.replace(/[^A-Za-z0-9_]/g, '_'), used = sol.devices.some((q) => String(q.type === 'plc' ? q.device.name : q.name).toLowerCase() === nm.toLowerCase());
  const d = T.createFieldDevice(sol, T.findTdd(sol, PARTS[item.type].tdd), used ? T.uniqueDeviceName(sol, nm) : nm); d.master = plc.id; d.slave = item.p.slave; d.conn = conn;
  if (conn === 'eth') { const n = plc.device.netIf = T.netIfOf(plc.device); n.medium = 'eth'; if (!T.subnetById(sol, n.subnet)) n.subnet = T.addSubnet(sol).id; let ip = item.p.ip; if (d.station) { while (sol.devices.some((q) => q.ip === ip || (q.type === 'plc' && T.netIfOf(q.device).ip === ip))) ip = ip.replace(/\d+$/, (x) => (+x % 254) + 1); d.host = item.p.nev || d.host; d.hostAuto = d.host === T.stationNameFor(d.name); d.phys.name = d.host; } d.ip = ip; } else plc.device.modbus = Object.assign(T.modbusDefaults(plc.device.profile), plc.device.modbus, { enabled: true });
  sol.devices.push(d); T.assignFieldAddrs(sol, plc, d); return d;
}
// a falon lévő switchek a projektbe, a PLC alhálózatába
export function bindSwitches(doc, sol, plc) {
  const sn = T.netIfOf(plc.device).subnet; if (!sn || T.switchesOf(sol, sn).length) return;
  for (const i of doc.items) if (i.type === 'halozat' && PARTS.halozat.ports(i.p).some((p) => p.kind === 'net' && cablesAt(doc, [i.id, p.k]).length)) { const w = T.createSwitch(sol, 'sw' + i.p.n); w.subnet = sn; sol.devices.push(w); }
}
export function exportWall(doc) {
  const rows = wallIo(doc).filter((r) => r.wired && r.name).map((r) => ({ name: r.name, a: bitAddr(r.addr, r.dir), comment: r.comment })), plc = plcItem(doc);
  // a falon lévő PLC típusa dönt; a csatolt projekt valódi CPU-ja (pl. C6C) csak akkor változik, ha a falon szimulált PLC van
  // a hálózati vagy RS485-kábellel bekötött eszközök terepi eszközként mennek át; új projektben az RS485-höz a PLC „C” változata kell
  const on = (i, k) => cablesAt(doc, [i.id, k]).length > 0, base = PLC_CPU[plc ? plc.p.cpu : 'c6'], eth = base === PLC_CPU.sim32;
  const devs = doc.items.filter((i) => PARTS[i.type].tdd).map((i) => [i, eth && PARTS[i.type].sim && on(i, 'NET') ? 'eth' : on(i, 'RS') ? 'rtu' : '']).filter((d) => d[1]);
  const cpu = !doc.plc && devs.some((d) => d[1] === 'rtu') && T.COMM_PAIR[base] || base, x = buildProject(doc.name, doc.plc, rows, doc.plc && cpu !== PLC_CPU.sim32 ? null : cpu);
  for (const [i, conn] of devs) {
    if (conn === 'rtu' ? !T.hasRs485(x.plc.device) : !(T.catalogOf(x.plc.device) || {}).eth) continue;
    if (T.fieldDevicesOf(x.sol, x.plc.id).some((d) => (conn === 'eth' ? d.conn === 'eth' && (PARTS[i.type].ios && !(i.p.regi && !i.p.nev) ? d.host === i.p.nev || (!i.p.nev && d.name === i.name) : d.ip === i.p.ip) : d.conn !== 'eth' && +d.slave === i.p.slave))) continue;
    const d = bindField(x.sol, x.plc, i, conn), have = new Set(x.plc.tags.map((t) => t.name.toLowerCase())); const own = T.fieldDeviceTags(x.sol, d);
    // távoli I/O: csak a bekötött csatornák kapnak változót, a rájuk kötött elem nevével; más eszköznél minden adatpont
    if (PARTS[i.type].ios) for (const r of wallIo(doc, i).filter((q) => q.wired && q.name)) { const t = own.find((q) => q.name === d.name + '_' + r.addr); if (!t) continue; if (!have.has(r.name.toLowerCase())) t.name = r.name; have.add(t.name.toLowerCase()); t.comment = `${i.name} ${r.addr}: ${r.comment}`; x.plc.tags.push(t); x.added++; }
    else for (const t of own) if (!have.has(t.name.toLowerCase())) { x.plc.tags.push(t); x.added++; }
  }
  if (devs.some((d) => d[1] === 'eth')) bindSwitches(doc, x.sol, x.plc);
  return x;
}

