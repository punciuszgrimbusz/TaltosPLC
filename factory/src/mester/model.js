// Mester mód – adatmodell (.tmester): a csarnok elemei a felszerelt egységekkel, és a kapcsolószekrény teljes bekötése
import { PARTS } from '../fal/parts.js';
import { ELEMENTS, rayOf } from '../elements.js';
import { FORMAT as HALL, createElem, createScene, normalizeScene } from '../scene.js';
import { FORMAT as WALL, STRIDE, boardOf, cablesAt, canPlug, chanOf, clash, connect, createDoc, createItem, leaves, removeItems, settleClips, tidy, exportWall, normalizeDoc, pruneCables, wallIo, plcItem, plugW, sameRef } from '../fal/model.js';
import { fieldItem } from './field.js';
import { CABINET, SMALL, boardFor, cabinetOf, isCabinet, spin, toPanel, worldDir, worldOf } from './place.js';
import { feet, gland, neatWay, steady } from './route.js';
import { attach, hostFor, isPlate, mountable, settle } from './mount.js';
import { perched } from './sense.js';
import { isTray, normalOf } from './tray.js';
import { airOf, hasRig, rig, socketsOf } from './rig.js';

export * from './place.js';
export const FORMAT = 'taltos-mester';
// egy új gép szekrényében már bent van a közös ellátás: 24 V-os betáplálás a sorkapcsával és a levegő-előkészítő. Innen vételez minden.
export function supply(doc) {
  const put = (type, name, x, y) => { const i = createItem(doc, type, x, y, 0); i.name = name; doc.items.push(i); return i; };
  const g = put('tap', 'G1', -1440, 1450), x = put('sorkapocs', 'X1', -1200, 1460); put('tapegyseg', 'Z1', -1440, 420);
  connect(doc, [g.id, 'L1'], [x.id, 'L1']); connect(doc, [g.id, 'M1'], [x.id, 'M1']); tidy(doc); return doc;
}
export function createMester(name) {
  const s = Object.assign(createScene(name || 'Új Mester-gép'), { format: FORMAT, mester: true, mode: 'studio' });
  s.elems.push(Object.assign(createElem(s, CABINET, 0, -5, 0), { fit: {} })); s.panel = supply(createDoc('Kapcsolószekrény')); syncField(s); return s;
}
// A szekrények szerelőlapjai: a nagyé a 0., a kicsiké a mentett sorszámuk (elem.slot) szerint; új vagy másolt szekrény új, üres lapot kap
export function syncBoards(s) {
  const cab = cabinetOf(s), used = new Set([0]), late = []; for (const e of s.elems) if (isCabinet(e)) { if (e === cab) e.slot = 0; else if (Number.isInteger(e.slot) && e.slot > 0 && e.slot < 1000 && !used.has(e.slot)) used.add(e.slot); else late.push(e); }
  for (const e of late) { e.slot = Math.max(...used) + 1; used.add(e.slot); }
  const l = cab ? [boardFor(cab, cab, STRIDE), ...s.elems.filter((e) => isCabinet(e) && e.type !== CABINET).map((e) => boardFor(cab, e, STRIDE))] : []; Object.defineProperty(s.panel, 'boards', { enumerable: false, writable: true, configurable: true, value: l }); return l;
}
// a felszerelt egységek: igen / nem, állítható egységnél (érzékelő helye, fojtás nyitása) szám
export const cleanFit = (e, fit) => { const out = {}; for (const q of rig(e).slots) { const v = fit && fit[q.k]; if (v === undefined || v === null || v === false) continue; if (!q.num) out[q.k] = true; else out[q.k] = Number.isFinite(v) && v !== true ? Math.max(q.num[0], Math.min(q.num[1], v)) : q.num[2]; } return out; };
// 1-es változat: a kötőszekrény különálló elem volt; most egy kis gépszekrény, benne ugyanolyan nevű I/O szigettel
function upgrade(j) {
  if (+j.version > 1) return j; const old = j.elems.filter((e) => e && e.type === 'kotodoboz' && e.id); if (!old.length) return j;
  const ids = new Map(old.map((e, i) => [String(e.id), { id: 'kd' + i + String(e.id), slot: i + 1, name: String(e.name || 'KD' + (i + 1)) }])), ref = (r) => (Array.isArray(r) && ids.has(String(r[0])) ? [ids.get(String(r[0])).id, r[1]] : r), pn = j.panel || {};
  return Object.assign({}, j, {
    elems: j.elems.map((e) => (old.includes(e) ? Object.assign({}, e, { type: SMALL, slot: ids.get(String(e.id)).slot, p: { w: 1, hh: 0.5, lab: 0.375 } }) : e)),
    panel: Object.assign({}, pn, { items: (Array.isArray(pn.items) ? pn.items : []).concat([...ids.values()].map((q) => ({ id: q.id, type: 'm12sziget', name: q.name, x: q.slot * STRIDE, y: 250, rot: 0, p: { mod: 'm23' } }))), cables: (Array.isArray(pn.cables) ? pn.cables : []).map((c) => (c && c.a && c.b ? Object.assign({}, c, { a: ref(c.a), b: ref(c.b) }) : c)) }),
  });
}
// a 0.18-as M12-es távoli I/O a tápkábelt közvetlenül kapta (X0): most tápelosztó kerül mellé, onnan megy külön a +24 V és a 0 V
// a 0.22 előtti gépekben a szigeteknek nem volt központi tápkapcsa: bekötés nélkül kapták a szekrény 24 V-ját, és ez náluk így marad
const autoFeed = (p) => (p && Array.isArray(p.items) ? Object.assign({}, p, { items: p.items.map((i) => (i && Object.hasOwn(PARTS, i.type) && PARTS[i.type].central ? Object.assign({}, i, { p: Object.assign({}, i.p, { auto: true }) }) : i)) }) : p);
function splitPower(doc, was) {
  for (const c of Array.isArray(was && was.cables) ? was.cables : []) for (const [e, f] of [['a', 'b'], ['b', 'a']]) {
    const i = c && Array.isArray(c[e]) && Array.isArray(c[f]) && c[e][1] === 'X0' && doc.items.find((q) => q.id === String(c[e][0]) && q.type === 'taviom12'), b = i && boardOf(doc, i.x); if (!b) continue;
    const t = createItem(doc, 'tapbonto', 0, 0, 0); let best = 1e9, at = null; for (let y = 60; y < b.h; y += 20) for (let x = b.x0 - b.w / 2 + 80; x < b.x0 + b.w / 2; x += 20) { Object.assign(t, { x, y }); const d = Math.hypot(x - i.x, y - i.y); if (d < best && !clash(doc, t)) { best = d; at = [x, y]; } }
    if (!at) continue; [t.x, t.y] = at; doc.items.push(t); const far = c[f].map(String); if (!canPlug(doc, far, [t.id, 'X1'])) connect(doc, far, [t.id, 'X1']); for (const [k, q] of [['L1', 'L+'], ['M1', 'M'], ['L2', '2L+'], ['M2', '2M']]) connect(doc, [t.id, k], [i.id, q]);
  }
}
// 3-as változatig kétféle kábelcsatorna volt: az oldalára szerelt külön elem, a függőleges pedig a fekvő egyik alakja (fél méter mély, a hátlapja negyed méterrel hátrébb)
function oneTray(e) {
  if (!e || (e.type !== 'falcsatorna' && e.type !== 'kabelcsatorna')) return e; const p = Object.assign({}, e.p), fugg = p.alak === 'fuggo'; if (e.type === 'kabelcsatorna' && !fugg) return e; const o = Object.assign({}, e, { type: 'kabelcsatorna', p: Object.assign(p, { mod: 'sik' }, fugg ? { alak: 'egyenes', irany: 'fugg' } : {}) });
  if (e.type === 'kabelcsatorna') { p.fedel = 'nyitott'; const [x, z] = spin(Math.round(+e.rot) || 0, 0, -0.125); o.x = +e.x + x; o.z = +e.z + z; } return o;
}
// 3-as változatig a szekrényen kívüli kábel mereven ment a padlóig, és a kis szerelőlapról átvezetőn lépett ki: a talppontjai most rendes töréspontok, a lap szabad szélén lévő bilincsek a lap síkjára kerülnek
function loosen(s, was) {
  const doc = s.panel; for (const c of doc.cables) {
    if (!leaves(doc, c)) continue; const old = (Array.isArray(was && was.cables) ? was.cables : []).find((o) => o && o.a && o.b && String(o.a[0]) === c.a[0] && String(o.a[1]) === c.a[1] && String(o.b[0]) === c.b[0] && String(o.b[1]) === c.b[1]);
    if (c.way && c.way.length) { const f = feet(s, c); if (f) { const l = c.way; c.way = [...(l[0][2] ? [] : [f[0]]), ...l, ...(l[l.length - 1][2] ? [] : [f[1]])]; } }
    if (!old || !Array.isArray(old.clips)) continue; const at = old.clips.map((q) => { const b = Array.isArray(q) && q.every(Number.isFinite) && boardOf(doc, q[0]); if (!b || !b.open) return null; const k = b.e.rot + 1, n = normalOf(k), w = fromPanel(cabinetOf(s), b.out([q[0], q[1], 0])); return { b, w: [w[0] + n[0] * 0.02, w[2] + n[2] * 0.02, w[1], k] }; }).filter(Boolean); if (!at.length) continue;
    const A = boardOf(doc, (doc.items.find((i) => i.id === c.a[0]) || {}).x), first = at.filter((q) => q.b === A).map((q) => q.w), rest = at.filter((q) => q.b !== A).map((q) => q.w); c.way = [...first, ...(c.way || []), ...rest];
  }
}
// 0.27 előtt egy M12-es aljzatba két egyjeles kábel is mehetett: elé M12-ből két M8-asra bontó átalakító kerül, így a jelek a régi csatornájukon maradnak.
// Ha az aljzat szerelőlapján sehol nincs neki hely, a két kábel ott marad, ahol volt (c.ch).
function splitPairs(doc) {
  const seen = new Set(), room = doc.cables.filter((c) => c.ch);
  for (const c of room) for (const e of ['a', 'b']) {
    const ref = c[e], i = doc.items.find((q) => q.id === ref[0]), key = ref.join('.'), b = i && boardOf(doc, i.x); if (!b || seen.has(key) || chanOf(doc, c, e) !== 1) continue; seen.add(key);
    const t = createItem(doc, 'm12m8', 0, 0, 0), gap = 24; let best = 1e9, at = null;
    for (let y = 60; y < b.h; y += 20) for (let x = b.x0 - b.w / 2 + 60; x < b.x0 + b.w / 2; x += 20) { Object.assign(t, { x, y }); const d = Math.hypot(x - i.x, (y - i.y) * 1.4); if (d < best && d > gap && !clash(doc, t)) { best = d; at = [x, y]; } }
    if (!at) continue; [t.x, t.y] = at; doc.items.push(t);
    for (const q of cablesAt(doc, ref)) { const end = sameRef(q.a, ref) ? 'a' : 'b'; q[end] = [t.id, q.ch ? 'X2' : 'X1']; delete q.ch; q.clips = q.clips.filter((p) => boardOf(doc, p[0]) !== b); }
    connect(doc, [t.id, 'X'], ref);
  }
}
export function normalizeMester(j) {
  if (!j || j.format !== FORMAT || !Array.isArray(j.elems)) throw new Error('Ez nem Mester mód-fájl (.tmester).');
  if (+j.version > 5) throw new Error('Ezt a gépet a Táltos Gyár újabb változata mentette. Frissítsd a programot.');
  const v1 = !(+j.version > 1), v3 = !(+j.version > 3); j = upgrade(j); if (v3) j = Object.assign({}, j, { elems: j.elems.map(oneTray), panel: autoFeed(j.panel) }); const s = Object.assign(normalizeScene(Object.assign({}, j, { format: HALL, version: +j.version > 2 ? 2 : 1 }), true), { format: FORMAT, mester: true }), from = new Map(j.elems.filter((e) => e && e.id).map((e) => [String(e.id), e]));
  let cab = false; s.elems = s.elems.filter((e) => e.type !== CABINET || (cab ? false : (cab = true)));
  if (!cab) s.elems.unshift(createElem(s, CABINET, 0, -5, 0));
  for (const e of s.elems) { const o = from.get(e.id) || {}; e.fit = cleanFit(e, o.fit); e.io = {}; if (isCabinet(e) && e.type !== CABINET) e.slot = o.slot; if ('karcsu' in e.p) e.p.karcsu = 'igen'; if ((mountable(e) || perched(e.p)) && o.on && ['x', 'z', 'rot'].every((k) => Number.isFinite(o.on[k]))) e.on = Object.assign({ id: String(o.on.id), x: o.on.x, z: o.on.z, rot: ((Math.round(o.on.rot) % 4) + 4) % 4 }, perched(e.p) ? { h: +o.on.h || 0 } : {}); }
  if (!(+j.version > 2)) for (const e of s.elems) { const o = e.on && s.elems.find((q) => q.id === e.on.id), r = o && ELEMENTS[o.type].ray && rayOf(o); if (r && r.down) e.on.z += r.z; }      // az érzékelő oszlopán lévő lap: a hordozó helye a fejéről a talpára került
  if (v3) for (const e of s.elems) if (isTray(e) && e.p.tarto === 'fal' && !e.on) { const h = hostFor(s.elems, e); if (h) attach(e, h); }
  settle(s.elems, []);
  s.panel = createDoc('Kapcsolószekrény'); syncField(s);
  s.panel = normalizeDoc(Object.assign({}, j.panel, { format: WALL, version: 1, name: 'Kapcsolószekrény', items: Array.isArray(j.panel && j.panel.items) ? j.panel.items : [] }), s.panel.field, s.panel.boards);
  splitPower(s.panel, j.panel); if (v3 && !v1) loosen(s, j.panel); splitPairs(s.panel);
  s.mode = j.mode === 'plc' && s.plc ? 'plc' : 'studio'; shareDoc(s); syncField(s);
  if (v1) neatWay(s, s.panel.cables.filter((c) => !c.way && leaves(s.panel, c)).map((c) => c.id));      // a régi fájlban a padlón futó kábelek maguktól rendeződtek
  return s;
}
// a PLC-kapcsolat egy helyen él: a jelenetben; a szekrény dokumentuma ugyanazt látja
export function shareDoc(s) { for (const k of ['plc', 'studio', 'mode', 'name']) Object.defineProperty(s.panel, k, { configurable: true, enumerable: false, get: () => s[k], set: (v) => { s[k] = v; } }); }
export const panelData = (s) => ({ items: s.panel.items, cables: s.panel.cables });
export function fileData(s) { return JSON.stringify({ format: FORMAT, version: 5, name: s.name, elems: s.elems.map(({ id, type, name, x, z, rot, p, fit, slot, on }) => ({ id, type, name, x, z, rot, p, fit, slot: slot || undefined, on })), panel: panelData(s), plc: s.plc, studio: s.studio, mode: s.mode, cam: s.cam }); }

const allPorts = (e) => [...socketsOf(e), ...airOf(e).map((a) => Object.assign({ kind: 'air' }, a)), ...rig(e).ports];
export function portAt(s, e, k) {
  const q = allPorts(e).find((x) => x.k === k), c = cabinetOf(s); if (!q || !c) return null;
  const [x, y, z] = toPanel(c, worldOf(e, q.at)), d = worldDir(e, q.dir), [dx, dz] = spin(-c.rot, d[0], d[2]);
  const out = q.kind === 'air' ? 24 : 18, f = q.fall ? worldDir(e, q.fall) : null, fs = f && spin(-c.rot, f[0], f[2]); return { fall: fs ? [fs[0] + 0, fs[1] + 0] : null, x: x + dx * out, y: y + d[1] * out, z: z + dz * out, dir: [dx + 0, d[1], dz + 0], kind: q.kind, w: plugW(q.kind, 1.3), side: q.kind === 'bus' ? [0, 1] : null };
}
// a bekötendő gépelemek frissítése építés, felszerelés vagy átnevezés után
export function syncField(s, prune) {
  syncBoards(s); if (prune) { const lost = s.panel.items.filter((i) => !boardOf(s.panel, i.x)); if (lost.length) removeItems(s.panel, lost.map((i) => i.id)); }
  s.panel.field = s.elems.filter((e) => hasRig(e.type)).map((e) => fieldItem(e, (p) => portAt(s, e, p.k)));
  for (const k of ['gland', 'routes']) if (!Object.getOwnPropertyDescriptor(s.panel, k)) Object.defineProperty(s.panel, k, { enumerable: false, writable: true, configurable: true, value: undefined });
  Object.defineProperty(s.panel, 'field', { enumerable: false, writable: true, configurable: true, value: s.panel.field });
  if (prune) { pruneCables(s.panel); settleClips(s.panel); } shareDoc(s); s.panel.gland = (c, end) => gland(s, c, end); s.panel.steady = (fn) => steady(s, fn);
}
export { exportWall as exportMester, wallIo, plcItem };
export const mesterElems = () => Object.entries(ELEMENTS).filter(([, d]) => !d.hall);
