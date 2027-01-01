// A jelenet adatmodellje (.tgyar): elemek, I/O-címek, csatolt PLC-projekt
import T from '../../app/src/core.js';
import { ELEMENTS, defaultParams, normalizeColors, normalizeParts, rayOf, signalsOf } from './elements.js';
import { normalizePoints } from './scara.js';

export const FORMAT = 'taltos-gyar';
let seq = 0;
export const newId = () => 'e' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);

export const createScene = (name) => ({ format: FORMAT, version: 2, name: name || 'Új jelenet', elems: [], cpu: 'auto', plc: null, studio: null, mode: 'kezi', cam: null });

export function uniqueName(scene, prefix) {
  const used = new Set(scene.elems.map((e) => e.name.toLowerCase()));
  for (let i = 1; ; i++) if (!used.has((prefix + '_' + i).toLowerCase())) return prefix + '_' + i;
}
// a külön „felső érzékelő” (0.26-ig) most az optikai vagy az induktív érzékelő karos állványon; a színérzékelőnél a rögzítés neve változott
const renew = (type, p) => (type === 'felso' ? [p && p.kind === 'ind' ? 'induktiv' : 'optikai', Object.assign({}, p, { tarto: 'felul' }, p && p.off !== undefined ? { top: p.off, off: undefined } : {})] : type === 'szin' && p && p.view && !p.tarto ? [type, Object.assign({}, p, { tarto: p.view === 'felul' ? 'felul' : 'allvany' })] : [type, p]);
export function createElem(scene, type, x, z, rot, p) {
  const was = type; [type, p] = renew(type, p); if (type !== was || p && 'view' in p) p = normalizeParams(type, p);
  const e = { id: newId(), type, name: uniqueName(scene, ELEMENTS[type].prefix), x: x || 0, z: z || 0, rot: rot || 0, p: Object.assign(defaultParams(type), p || {}), io: {} };
  if (scene.mester && 'karcsu' in e.p) e.p.karcsu = 'igen';      // a Mester módban a kezelőszervek vékony oszlopon állnak
  return e;
}

const clampNum = (v, d) => { v = +v; if (!Number.isFinite(v)) v = d.def; if (d.key === 'len' && d.step === 0.25) v = Math.round(v * 4) / 4; return Math.min(d.max, Math.max(d.min, v)); };
export function normalizeParams(type, p) {
  const out = {}; if (type === 'szin') p = renew(type, p)[1];
  for (const d of ELEMENTS[type].params) {
    const v = p && p[d.key];
    if (d.kind === 'parts') out[d.key] = normalizeParts(v, p && p.mix);
    else if (d.kind === 'colors') out[d.key] = normalizeColors(v);
    else if (d.kind === 'points') out[d.key] = normalizePoints(v);
    else if (d.kind === 'hmi') out[d.key] = String(v || '').slice(0, 60);
    else if (d.kind === 'num') out[d.key] = clampNum(v === undefined || v === '' ? d.def : v, d);
    else out[d.key] = v !== undefined && Object.hasOwn(d.options, v) ? String(v) : d.def;
  }
  if (ELEMENTS[type].fix) ELEMENTS[type].fix(out);
  return out;
}
export const LIMIT = 19;          // a csarnok fele, cella
// 1-es változat: a felülről néző érzékelő helye a feje volt, most a talpa; a fej ott marad, ahol volt.
const footed = (e) => { const r = ELEMENTS[e.type].ray && rayOf(e); if (!r || !r.down) return; const a = e.rot * Math.PI / 2, d = -r.z / 16; e.x += Math.round(Math.sin(a)) * d; e.z += Math.round(Math.cos(a)) * d; };
export function normalizeScene(s, mester) {
  if (!s || s.format !== FORMAT || !Array.isArray(s.elems)) throw new Error('Ez nem Táltos Gyár jelenetfájl (.tgyar).');
  if (+s.version > 2) throw new Error('Ezt a jelenetet a Táltos Gyár újabb változata mentette – frissítsd a programot.');
  const out = createScene(String(s.name || 'Jelenet'));
  const ids = new Set();
  for (let e of s.elems) {
    if (e && e.type === 'felso') { const [type, p] = renew(e.type, e.p); e = Object.assign({}, e, { type, p }); }
    if (!e || !Object.hasOwn(ELEMENTS, e.type) || (ELEMENTS[e.type].mester && !mester)) continue;
    const id = e.id && !ids.has(e.id) ? String(e.id) : newId();
    ids.add(id);
    const pos = (v) => Math.max(-LIMIT, Math.min(LIMIT, +v || 0));
    const io = {};
    for (const [k, v] of Object.entries(e.io || {})) if (typeof v === 'string' && v) io[k] = v;
    out.elems.push({ id, type: e.type, name: String(e.name || ELEMENTS[e.type].prefix), x: pos(e.x), z: pos(e.z), rot: ((Math.round(+e.rot) || 0) % 4 + 4) % 4, p: normalizeParams(e.type, e.p), io });
    const last = out.elems[out.elems.length - 1]; if (!mester && (last.p.tarto === 'szel' || last.p.tarto === 'konzol')) last.p.tarto = 'allvany';
    if (!(+s.version > 1)) footed(out.elems[out.elems.length - 1]);
  }
  if (s.plc && s.plc.sol) out.plc = { sol: s.plc.sol, plcId: s.plc.plcId || null, file: String(s.plc.file || '') };
  if (CPUS.some(([k]) => k === s.cpu)) out.cpu = s.cpu;
  // mode: 'kezi' | 'studio' (élő kapcsolat, a Studio szimulátora vezérel) | 'plc' (beépített PLC)
  if (s.studio && s.studio.id) out.studio = { id: String(s.studio.id), name: String(s.studio.name || '') };
  out.mode = s.mode === 'plc' && out.plc ? 'plc' : s.mode === 'studio' ? 'studio' : 'kezi';
  out.cam = s.cam && Array.isArray(s.cam.pos) && Array.isArray(s.cam.target) ? s.cam : null;
  return out;
}

// ---- I/O-címek ----
// bitcím ellenőrzése: { text, area, offset, bit } vagy null
export function bitAddr(text, dir) {
  const a = T.parseAddress(String(text || '').trim());
  if (!a || a.db !== undefined || a.width !== 0) return null;
  if (a.area !== (dir === 'I' ? T.AREA.I : T.AREA.Q) || a.offset >= 64) return null;
  return a;
}
export function ioList(scene) {
  const out = [];
  for (const e of scene.elems) for (const s of signalsOf(e)) out.push({ elem: e, sig: s, addr: e.io[s.key] || '', key: e.id + '.' + s.key, tag: e.name + '_' + s.key });
  return out;
}
// hibák: kulcs → szöveg. Kimenetet több elem is olvashat, bemenetre csak egy érzékelő köthető.
export function ioProblems(scene, pins) {
  const out = new Map(), seen = new Map();
  for (const r of ioList(scene)) {
    if (!r.addr) continue;
    const a = bitAddr(r.addr, r.sig.dir);
    if (!a) { out.set(r.key, `Hibás cím: ${r.sig.dir === 'I' ? '%I0.0' : '%Q0.0'} formájú bitcím kell.`); continue; }
    if (r.sig.dir === 'I') {
      if (seen.has(a.text)) { out.set(r.key, `${a.text} már foglalt: ${seen.get(a.text)}`); continue; }
      seen.set(a.text, r.tag);
    }
    if (pins && !pins.has(a.text)) out.set(r.key, `${a.text}: ennek a PLC-nek nincs ilyen ${r.sig.dir === 'I' ? 'bemenete' : 'kimenete'}.`);
  }
  return out;
}
// szabad cím ajánlása: előbb a PLC valódi lábai, utána a folytatás bájtonként
export function freeAddr(scene, dir, pinList) {
  const used = new Set(ioList(scene).filter((r) => r.sig.dir === dir && r.addr).map((r) => { const a = bitAddr(r.addr, dir); return a ? a.text : ''; }));
  for (const p of pinList || []) if (p.startsWith('%' + dir) && !used.has(p)) return p;
  for (let b = 0; b < 64; b++) for (let i = 0; i < 8; i++) { const t = `%${dir}${b}.${i}`; if (!used.has(t) && !(pinList && pinList.includes(t))) return t; }
  return '';
}
export function assignFree(scene, elems, pinList, all) {
  let n = 0;
  for (const e of elems) for (const s of signalsOf(e)) {
    if (e.io[s.key] || (s.opt && !all)) continue;
    const a = freeAddr(scene, s.dir, pinList);
    if (a) { e.io[s.key] = a; n++; }
  }
  return n;
}

// ---- PLC típusa ----
// auto: a legkisebb CPU, amelyen a jelenet minden címe megvan; a szimulált CPU modulsora a címekhez igazodik
export const CPUS = [['auto', 'Automatikus (a címek szerint)'], ['esp32c6-supermini', 'ESP32-C6 SuperMini (9 DI / 6 DO)'], ['taltos-s3', 'Táltos S3 (14 DI / 10 DO)'], [T.SIM_CPU, 'Táltos SIM, szimulált (64 DI / 64 DQ, bővíthető)']];
export const cpuName = (key) => (T.catalogPlc(key) || {}).name || key;
export function pickCpu(addrs) {
  for (const k of ['esp32c6-supermini', 'taltos-s3']) { const has = new Set(T.createPlc(k, 'X').device.pins.map((p) => p.addr)); if (addrs.every((a) => has.has(a))) return k; }
  return T.SIM_CPU;
}
// a használt címek, amelyek a PLC-n nincsenek meg
export const missingPins = (addrs, pins) => (pins ? [...new Set(addrs)].filter((a) => !pins.has(a)) : []);
export const usedAddrs = (scene) => ioList(scene).map((r) => r.addr && bitAddr(r.addr, r.sig.dir)).filter(Boolean).map((a) => a.text);

// ---- Átadás a Studiónak: a jelenet jelei PLC-változóként ----
export function exportProject(scene) {
  const rows = ioList(scene).map((r) => ({ name: r.tag, a: r.addr ? bitAddr(r.addr, r.sig.dir) : null, comment: `${r.elem.name}: ${r.sig.label}` })).filter((x) => x.a);
  return buildProject(scene.name, scene.plc, rows, scene.cpu === 'auto' ? null : scene.cpu);
}
// a csatolt projekt a kívánt CPU-típussal, a program és a változók érintetlenül
export function withCpu(att, cpu, need) {
  const sol = T.normalizeSolution(structuredClone(att.sol)), plc = sol.devices.find((d) => d.type === 'plc' && d.id === att.plcId) || T.plcsOf(sol)[0];
  if (T.catalogOf(plc.device).key !== cpu) T.setCpu(plc, cpu, need); else if (T.isVirtual(plc.device)) T.growRack(plc.device, need);
  return { sol, plc };
}
// a csatolt projekt (vagy egy új) kiegészítve a hiányzó változókkal; rows: { name, a: cím, comment }
// cpu: a kívánt CPU-típus; null = új projektnél a címek szerint, meglévőnél a benne lévő marad
export function buildProject(name, att, rows, cpu) {
  let sol, plc, added = 0;
  if (att) { sol = T.normalizeSolution(structuredClone(att.sol)); plc = sol.devices.find((d) => d.type === 'plc' && d.id === att.plcId) || T.plcsOf(sol)[0]; }
  const need = rows.map((r) => r.a.text);
  if (!plc) { sol = T.createSolution(name); plc = T.createPlc(cpu || pickCpu(need), 'PLC_1'); sol.devices.push(plc); }
  else if (cpu && T.catalogOf(plc.device).key !== cpu) T.setCpu(plc, cpu, need);
  if (T.isVirtual(plc.device)) T.growRack(plc.device, need);
  const names = new Set(plc.tags.map((t) => t.name.toLowerCase())), addrs = new Set(plc.tags.map((t) => { const a = T.parseAddress(t.addr); return a ? a.text : ''; }));
  for (const { name: tag, a, comment } of rows) {
    if (addrs.has(a.text)) continue;
    const base = tag.replace(/[".]/g, '_'); let nm = base, k = 1;
    while (names.has(nm.toLowerCase())) nm = base + '_' + (++k);
    plc.tags.push({ name: nm, type: 'Bool', addr: a.text, comment });
    names.add(nm.toLowerCase()); addrs.add(a.text); added++;
  }
  return { sol, plc, added };
}
// címek átvétele a PLC-változók nevéből (Elem_Jel): csak az üres sorokat tölti
export function assignByName(scene, tags) {
  const by = new Map(tags.map((t) => [t.name.toLowerCase(), t]));
  let n = 0;
  for (const r of ioList(scene)) {
    const t = by.get(r.tag.toLowerCase());
    const a = t && t.type === 'Bool' ? bitAddr(t.addr, r.sig.dir) : null;
    if (a && !r.addr) { r.elem.io[r.sig.key] = a.text; n++; }
  }
  return n;
}
