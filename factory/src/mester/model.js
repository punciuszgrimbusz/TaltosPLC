// Mester mód – adatmodell (.tmester): a csarnok elemei a felszerelt egységekkel, és a kapcsolószekrény teljes bekötése
import { ELEMENTS } from '../elements.js';
import { FORMAT as HALL, createElem, createScene, normalizeScene } from '../scene.js';
import { FORMAT as WALL, connect, createDoc, createItem, tidy, exportWall, normalizeDoc, pruneCables, wallIo, plcItem } from '../fal/model.js';
import { fieldItem } from './field.js';
import { CABINET, cabinetOf, spin, toPanel, worldDir, worldOf } from './place.js';
import { gland } from './route.js';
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
export const cleanFit = (e, fit) => { const out = {}; for (const q of rig(e).slots) if (fit && fit[q.k]) out[q.k] = true; return out; };
export function normalizeMester(j) {
  if (!j || j.format !== FORMAT || !Array.isArray(j.elems)) throw new Error('Ez nem Mester mód-fájl (.tmester).');
  const s = Object.assign(normalizeScene(Object.assign({}, j, { format: HALL }), true), { format: FORMAT, mester: true }), fits = new Map(j.elems.filter((e) => e && e.id).map((e) => [String(e.id), e.fit]));
  let cab = false; s.elems = s.elems.filter((e) => e.type !== CABINET || (cab ? false : (cab = true)));
  if (!cab) s.elems.unshift(createElem(s, CABINET, 0, -5, 0));
  for (const e of s.elems) { e.fit = cleanFit(e, fits.get(e.id)); e.io = {}; }
  s.panel = createDoc('Kapcsolószekrény'); syncField(s);
  s.panel = normalizeDoc(Object.assign({}, j.panel, { format: WALL, version: 1, name: 'Kapcsolószekrény', items: Array.isArray(j.panel && j.panel.items) ? j.panel.items : [] }), s.panel.field);
  s.mode = j.mode === 'plc' && s.plc ? 'plc' : 'studio'; shareDoc(s); return s;
}
// a PLC-kapcsolat egy helyen él: a jelenetben; a szekrény dokumentuma ugyanazt látja
export function shareDoc(s) { for (const k of ['plc', 'studio', 'mode', 'name']) Object.defineProperty(s.panel, k, { configurable: true, enumerable: false, get: () => s[k], set: (v) => { s[k] = v; } }); }
export const panelData = (s) => ({ items: s.panel.items, cables: s.panel.cables });
export function fileData(s) { return JSON.stringify({ format: FORMAT, version: 1, name: s.name, elems: s.elems.map(({ id, type, name, x, z, rot, p, fit }) => ({ id, type, name, x, z, rot, p, fit })), panel: panelData(s), plc: s.plc, studio: s.studio, mode: s.mode, cam: s.cam }); }

const allPorts = (e) => [...socketsOf(e), ...airOf(e).map((a) => Object.assign({ kind: 'air' }, a)), ...rig(e).ports];
export function portAt(s, e, k) {
  const q = allPorts(e).find((x) => x.k === k), c = cabinetOf(s); if (!q || !c) return null;
  const [x, y, z] = toPanel(c, worldOf(e, q.at)), d = worldDir(e, q.dir), [dx, dz] = spin(-c.rot, d[0], d[2]);
  const out = q.kind === 'air' ? 24 : 18, f = q.fall ? worldDir(e, q.fall) : null, fs = f && spin(-c.rot, f[0], f[2]); return { fall: fs ? [fs[0] + 0, fs[1] + 0] : null, x: x + dx * out, y: y + d[1] * out, z: z + dz * out, dir: [dx + 0, d[1], dz + 0], kind: q.kind, side: q.kind === 'bus' ? [0, 1] : null };
}
// a bekötendő gépelemek frissítése építés, felszerelés vagy átnevezés után
export function syncField(s, prune) {
  s.panel.field = s.elems.filter((e) => hasRig(e.type)).map((e) => fieldItem(e, (p) => portAt(s, e, p.k)));
  for (const k of ['gland', 'routes']) if (!Object.getOwnPropertyDescriptor(s.panel, k)) Object.defineProperty(s.panel, k, { enumerable: false, writable: true, configurable: true, value: undefined });
  Object.defineProperty(s.panel, 'field', { enumerable: false, writable: true, configurable: true, value: s.panel.field });
  if (prune) pruneCables(s.panel); shareDoc(s); s.panel.gland = (c) => gland(s, c);
}
export { exportWall as exportMester, wallIo, plcItem };
export const mesterElems = () => Object.entries(ELEMENTS).filter(([, d]) => !d.hall);
