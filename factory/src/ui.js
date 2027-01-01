// Táltos Gyár – felület: építés, futtatás, I/O-tábla, PLC-kapcsolat
import RAPIER from '@dimforge/rapier3d-compat';
import { ELEMENTS, CATEGORIES, PARTS, PART_LIMITS, COLOR_LIMITS, MAX_LEVEL, colorDiff, colorName, defaultParams, hollow, normalizePart, signalsOf, SHAPES } from './elements.js';
import * as Sc from './scene.js';
import { POINT_LIMITS, level, why } from './scara.js';
import { Sim, DT } from './sim.js';
import { SoftPlc } from './plc.js';
import { StudioLink, linkHint, driverName } from './studio.js';
import { hits, pairs, overlaps } from './collide.js';
import { View } from './view.js';
import { EXAMPLES } from './examples.js';
import { createFal } from './fal/ui.js';
import { HmiSet, NO_PLC, hmiMirror, hmiOptions } from './hmi.js';
import { createWalk } from './walk.js';
import { createGrab, SNAP, toLocal } from './grab.js';
import { onGrid, resized } from './mester/magnet.js';
import { createSound, HallEar } from './sound.js';
import { MESTER_EXAMPLES, createMester, createMesterUi, fileData as mesterFile, normalizeMester } from './mester/ui.js';

const VERSION = '0.29.0', AUTOSAVE_M = 'taltosgyar.mester.v1', WORLD = 'taltosgyar.vilag.v1', AUTOSAVE = 'taltosgyar.autosave.v1';
const $ = (s) => document.querySelector(s);
function h(tag, a, ...ch) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a || {})) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v === true) e.setAttribute(k, ''); else if (v !== false && v !== null && v !== undefined) e.setAttribute(k, v); }
  for (const c of ch.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}
const A = { scene: Sc.createScene(), sim: null, playing: false, speed: 1, plc: null, sel: [], place: null, undo: [], redo: [], clip: null, dirty: false, tab: 'elem', labels: true, ioOpen: true, file: null, plcFile: null, acc: 0, world: 'gyar', mester: null, unit: null };
let F = null;      // a Gyakorlófal
let W = null;      // séta a csarnokban
let G = null;      // megfogott elem vagy robotpont
let M = null;      // Mester mód: a csarnok elemei gépszekrénnyel és valódi bekötéssel (A.mester: épp ez a világ látszik)
const stash = {};  // a Csarnok és a Mester mód jelenete külön él: ide kerül, amelyik épp nem látszik
const snd = createSound(), ear = new HallEar();
let view, thumbs = {};
const link = A.link = new StudioLink({ changed: () => { if (F && F.on) F.linkChanged(); else if (A.mester) render(); else if (view) { if (A.sim) A.sim.rewire(); render(); } }, ack: (ok, msg) => toast(msg, ok ? '' : 'warn', 6000),
  // távoli I/O-állomások (gyakorlófal, Mester mód): lista a Studiónak, onnan jön az eszköznév és a LED villogtatása
  stations: () => { const S = wires(); return S ? S.stations() : []; }, station: (id, op, name) => { const S = wires(); if (!S) return; if (op === 'flash') S.flash(id); else if (op === 'name') (A.mester ? M.F : F).nameStation(id, name); } });
const wires = () => (A.world === 'fal' ? F && F.sim : A.mester && M && M.F ? M.F.sim : null);
// a vezérlő: a Studio (élő kapcsolat) vagy a beépített PLC
const ctl = () => (A.scene.mode === 'studio' ? link : A.plc);
// a jelenet HMI-elemei; amíg a gép áll, a beépített PLC-nek nincs mit mutatnia
const hallHmi = A.hmi = new HmiSet();
function hmiWhy() {
  const m = A.scene.mode; if (m === 'kezi') return 'Kézi vezérlés: nincs PLC'; if (m === 'plc') return !A.plc ? NO_PLC.none : !A.sim || !A.playing ? NO_PLC.stop : '';
  return !link.cur ? NO_PLC.studio : link.state === 'FOGLALT' ? NO_PLC.busy : link.online ? '' : 'Nincs kapcsolat a Studióval';
}
const pumpHmi = (t) => { const why = hmiWhy(); A.hmi.pump(t, A.scene.elems.filter((e) => e.type === 'hmi'), src(), () => ({ power: true, why })); };
// a kijelző nagyban: távolról is kényelmesen kezelhető
function hmiBig(c, name) { const e = hmiMirror(c); e.classList.add('nagy'); const f = () => { if (!e.isConnected) return; e.refresh(); requestAnimationFrame(f); }; modal(name, e, [{ label: 'Bezárás', value: true }]); requestAnimationFrame(f); }
function paneHmi(p, set, id, name, live) { const c = set.get(id); if (!c) return; const e = hmiMirror(c); live.push(e.refresh); p.append(h('h4', {}, 'Kijelző'), e, h('div', { class: 'row' }, h('button', { id: 'hmi-big', onclick: () => hmiBig(c, name) }, 'Megnyitás nagyban'))); }
// ahonnan a lábak és a változónevek jönnek
const src = () => (A.scene.mode === 'studio' ? (link.cur ? link : null) : A.plc);
const pinList = () => { const s = src(); return s ? s.pinList : null; };

function toast(msg, cls, ms) { const t = h('div', { class: cls || '', role: 'status' }, msg); $('#toasts').append(t); setTimeout(() => t.remove(), ms || 3800); }
function modal(title, body, buttons) {
  return new Promise((res) => {
    const prev = document.activeElement;
    const close = (v) => { m.remove(); document.removeEventListener('keydown', key, true); if (prev && prev.focus) prev.focus(); res(v); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
    const m = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onpointerdown: (e) => { if (e.target === m) close(null); } },
      h('div', {}, h('h2', {}, title), body, h('div', { class: 'row' }, buttons.map((b) => h('button', { class: b.cls || '', onclick: () => close(b.value) }, b.label)))));
    document.body.append(m); document.addEventListener('keydown', key, true); m.querySelector('.row button:last-child').focus();
  });
}

// ---------------- Jelenet, visszavonás ----------------
const elem = (id) => A.scene.elems.find((e) => e.id === id);
const snap = () => (A.mester ? M.F.snap() : JSON.stringify({ name: A.scene.name, elems: A.scene.elems }));
const restore = (s) => { if (A.mester) M.F.restore(s); else Object.assign(A.scene, JSON.parse(s)); };
function push(s) { if (snap() === s) return false; A.undo.push(s); if (A.undo.length > 100) A.undo.shift(); A.redo = []; return true; }
function change(fn) { const s = snap(); fn(); if (push(s)) touched(); }
// új vagy megváltozott jelek szabad címe; Mester módban a címet a bekötés adja
const assign = (list) => { if (!A.mester) Sc.assignFree(A.scene, list, pinList()); };
function touched() { A.dirty = true; view.sync(A.scene.elems); if (A.mester) M.refresh(); render(); autosave(); }
// módosítás ütközésvizsgálattal: ha új ütközés jönne létre, visszaáll. A már meglévő átfedés (régi jelenet) nem akadály.
function tryChange(ids, fn, check) {
  const s = snap(), own = ids; if (A.mester) { ids = ids.concat(M.riders(ids)); M.hold(own); } const had = pairs(A.scene.elems, ids); fn(); if (A.mester) M.settle(own);
  const bad = [...pairs(A.scene.elems, ids)].find(([k]) => !had.has(k));
  if (bad) { restore(s); view.sync(A.scene.elems); render(); const [a, b] = bad[1]; toast(`Nem fér el: ${a.name} és ${b.name} egymásba lógna.`, 'warn'); return false; }
  const why = check && check(); if (why) { restore(s); view.sync(A.scene.elems); if (A.mester) M.refresh(); render(); toast(why, 'warn'); return false; }
  if (push(s)) touched();
  return true;
}
function step(from, to) {
  if (A.mester && M.held()) M.F.cancel(); if (!from.length) return; if (A.sim && (!A.mester || M.elemsChanged(from[from.length - 1]))) { if (A.mester) toast('A következő lépés a gép elemeit érinti: ehhez előbb állítsd le a gépet.', 'warn'); return; }
  to.push(snap()); restore(from.pop()); A.sel = A.sel.filter(elem); touched(); view.select(A.sel); }
let saveT = 0;
function autosave() { clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(A.mester ? AUTOSAVE_M : AUTOSAVE, fileText()); } catch (e) { void e; } }, 400); }
function fileData() { return Object.assign({}, A.scene, { cam: view.getCam(), saved: new Date().toISOString() }); }
const fileText = (nice) => { if (!A.mester) return JSON.stringify(fileData(), null, nice ? 1 : 0); A.scene.cam = view.getCam(); const t = mesterFile(A.scene); return nice ? JSON.stringify(JSON.parse(t), null, 1) : t; };
function loadScene(s, file) {
  const n = A.mester ? normalizeMester(s) : Sc.normalizeScene(s); stopSim(); if (A.mester) { M.drop0(); M.F.closePop(true); }
  A.scene = n; A.undo = []; A.redo = []; A.sel = []; A.place = null; view.setGhost(null); A.dirty = false; A.file = file || null; A.plc = null; A.plcFile = null;
  if (A.scene.plc && !A.mester) loadPlc(A.scene.plc.sol, A.scene.plc.plcId, A.scene.plc.file, true);
  view.sync(A.scene.elems); if (A.mester) M.attach(); view.select([]); if (A.world === 'gyar') wireLink();
  if (A.scene.cam) view.setCam(A.scene.cam); else view.home();
  if (A.scene.elems.length && !A.scene.cam) view.fit();
  if (W) W.forget();
  render(); autosave();
}
function wireLink() { if (A.mester) { A.speed = A.scene.mode === 'studio' ? 1 : A.speed; M.F.startLink(); return; } link.end(); link.want = A.scene.studio; link.scene = A.scene.name; if (A.scene.mode === 'studio') { A.speed = 1; link.start(); } }
async function confirmLose() { return !A.dirty || await modal('Nem mentett változások', h('p', {}, 'A jelenet módosításai elvesznek. Folytatod?'), [{ label: 'Eldobom a változásokat', value: true }, { label: 'Mégse', value: false, cls: 'pri' }]); }

// ---------------- Fájlok ----------------
const PICK = typeof window.showOpenFilePicker === 'function';
async function openFile(ext, desc) {
  if (PICK) { try { const [f] = await window.showOpenFilePicker({ types: [{ description: desc, accept: { 'application/json': [ext] } }] }); const file = await f.getFile(); return { name: file.name, text: await file.text(), handle: f, at: file.lastModified }; } catch (e) { if (e.name === 'AbortError') return null; } }
  return new Promise((res) => { const i = h('input', { type: 'file', accept: ext, onchange: async () => { const f = i.files[0]; res(f ? { name: f.name, text: await f.text(), handle: null } : null); }, oncancel: () => res(null) }); i.click(); });
}
async function saveFile(name, text, ext, desc, handle) {
  if (PICK) {
    try { const f = handle || await window.showSaveFilePicker({ suggestedName: name, types: [{ description: desc, accept: { 'application/json': [ext] } }] }); const w = await f.createWritable(); await w.write(text); await w.close(); return f; }
    catch (e) { if (e.name === 'AbortError') return null; }
  }
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return true;
}
const safe = (s) => s.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'jelenet';
const parse = (t) => { try { return JSON.parse(t); } catch (e) { throw new Error('A fájl sérült vagy nem a várt formátumú.'); } };
async function openScene() {
  if (!await confirmLose()) return;
  const f = await (A.mester ? openFile('.tmester', 'Mester mód gép') : openFile('.tgyar', 'Táltos Gyár jelenet')); if (!f) return;
  try { loadScene(parse(f.text), f.handle); toast('Megnyitva: ' + f.name); } catch (e) { toast(e.message, 'err', 6000); }
}
// az asztali alkalmazásban a fájlkezelőből megnyitott jelenet vagy gyakorlófal
async function openDesktopFile({ name, text }) {
  const fal = /\.tfal$/i.test(name); setWorld(fal ? 'fal' : /\.tmester$/i.test(name) ? 'mester' : 'gyar');
  if (!await (fal ? F : { confirmLose }).confirmLose()) return;
  try { if (fal) F.load(parse(text)); else loadScene(parse(text)); toast('Megnyitva: ' + name); } catch (e) { toast(e.message, 'err', 6000); }
}
async function saveScene(as) {
  const ext = A.mester ? '.tmester' : '.tgyar', r = await saveFile(safe(A.scene.name) + ext, fileText(true), ext, A.mester ? 'Mester mód gép' : 'Táltos Gyár jelenet', as ? null : A.file);
  if (r) { if (r !== true) A.file = r; A.dirty = false; renderTop(); toast(A.mester ? 'A gép elmentve.' : 'A jelenet elmentve.'); }
}

// ---------------- PLC ----------------
function loadPlc(sol, plcId, file, quiet) {
  let p;
  try { p = new SoftPlc().load(sol, plcId); } catch (e) { toast('A PLC-projekt nem tölthető be: ' + e.message, 'err', 7000); return false; }
  A.plc = p; A.scene.plc = { sol, plcId: p.plc.id, file: file || '' };
  if (A.sim && A.scene.mode !== 'studio') { A.sim.plc = p; if (A.scene.mode === 'plc') p.run(A.sim.ms); }
  if (p.errors.length) toast(`A PLC-programban ${p.errors.length} hiba van, így nem futtatható. Részletek a PLC lapon.`, 'err', 6000);
  else if (!quiet) toast(`${p.plc.device.name} betöltve` + (file ? ` (${file})` : '') + '.');
  return true;
}
async function openPlc() {
  const f = await openFile('.taltos', 'TaltosPLC-projekt'); if (!f) return;
  let sol; try { sol = parse(f.text); } catch (e) { toast(e.message, 'err', 6000); return; }
  if (!loadPlc(sol, null, f.name)) return;
  A.plcFile = f.handle ? { h: f.handle, at: f.at } : null; A.scene.mode = 'plc'; link.end(); if (A.sim) { A.sim.plc = A.plc; A.plc.run(A.sim.ms); }
  const n = Sc.assignByName(A.scene, A.plc.plc.tags); if (n) toast(`${n} jel a változó neve alapján címet kapott.`);
  if (A.sim) A.sim.rewire();
  A.tab = 'plc'; touched();
}
// a megnyitott .taltos fájl figyelése: a Studióban mentett program magától frissül
let watching = false;
async function watchPlc() {
  const w = A.world === 'gyar' && !A.mester && A.plcFile; if (!w || watching) return; watching = true;
  try {
    const f = await w.h.getFile();
    if (f.lastModified !== w.at) {
      const sol = parse(await f.text()); w.at = f.lastModified;
      if (A.plcFile === w && loadPlc(sol, A.scene.plc.plcId, f.name, true)) { if (!A.plc.errors.length) toast('A PLC-program frissült a mentett fájlból' + (A.sim ? ', és újraindult.' : '.')); touched(); }
    }
  } catch (e) { void e; /* éppen íródik: a következő körben újra */ }
  watching = false;
}
async function exportPlc() {
  const x = Sc.exportProject(A.scene);
  if (!x.plc.tags.length) { toast('Még egyik jelnek sincs címe: előbb ossz ki címeket az I/O-táblában.', 'warn'); return; }
  const r = await saveFile(safe(A.scene.name) + '.taltos', JSON.stringify(x.sol, null, 1), '.taltos', 'TaltosPLC-projekt');
  if (!r) return;
  loadPlc(x.sol, x.plc.id, safe(A.scene.name) + '.taltos', true);
  A.plcFile = r !== true && r.getFile ? { h: r, at: (await r.getFile()).lastModified } : null;
  toast(`PLC-projekt elmentve (${x.added} új változó). Nyisd meg a TaltosPLC Studióban, és írd meg hozzá a programot.`, '', 7000); touched();
}
function setMode(m) {
  if (A.mester) { if (m === 'studio') A.speed = 1; M.setMode(m); return; }
  if (m === 'plc' && !A.plc) { A.tab = 'plc'; render(); toast('Előbb nyiss meg egy PLC-projektet (.taltos), vagy tölts be egy kész példát.', 'warn'); return; }
  A.scene.mode = m;
  if (m === 'studio') { A.tab = 'plc'; A.speed = 1; link.start(); } else link.end();
  if (A.sim) { A.sim.manual.clear(); A.sim.plc = ctl(); if (m === 'plc') A.plc.run(A.sim.ms); else if (A.plc) A.plc.stop(); }
  A.dirty = true; render(); autosave();
}

// ---------------- Csarnok / Gyakorlófal ----------------
const worldOf = () => (A.world === 'fal' ? 'fal' : A.mester ? 'mester' : 'gyar');
function setWorld(w) {
  const was = worldOf(); if (was === w) return; W.set(false); snd.quiet();
  if (was !== 'fal' && w !== 'fal') { swap(was, w); keepWorld(w); return; }
  if (w !== 'fal' && (w === 'mester') !== !!A.mester) { F.leave(); A.world = 'gyar'; view.ctl.enabled = true; $('#stage').className = ''; swap(A.mester ? 'mester' : 'gyar', w); keepWorld(w); return; }
  if (w === 'fal' && A.mester) M.leave(); if (w === 'mester') M.enter();
  if (w === 'fal') { stopSim(); cancelPlace(); A.world = w; view.ctl.enabled = false; $('#labels').replaceChildren(); labelEls.clear(); F.enter(); } else { F.leave(); A.world = w; view.ctl.enabled = true; $('#stage').className = ''; wireLink(); render(); view.resize(); }
  keepWorld(w);
}
const keepWorld = (w) => { try { localStorage.setItem(WORLD, w); } catch (e) { void e; } };
// Csarnok ↔ Mester mód: a két jelenet a saját visszavonásával, fájljával és PLC-jével együtt cserél helyet
function swap(from, to) {
  stopSim(); cancelPlace(); A.teach = null; link.end(); A.scene.cam = view.getCam(); stash[from] = { scene: A.scene, undo: A.undo, redo: A.redo, file: A.file, dirty: A.dirty, plc: A.plc, plcFile: A.plcFile };
  if (from === 'mester' && M.F.on) M.leave(); A.mester = to === 'mester' ? M : null; if (A.mester) M.enter(); A.hmi = view.hmi = A.mester ? M.F.hmi : hallHmi; const s = stash[to];
  if (s) { delete stash[to]; Object.assign(A, s, { sel: [], place: null, clip: null }); view.sync(A.scene.elems); if (A.mester) M.refresh(); view.select([]); if (A.scene.cam) view.setCam(A.scene.cam); W.forget(); wireLink(); render(); }
  else { let j = null; try { j = JSON.parse(localStorage.getItem(A.mester ? AUTOSAVE_M : AUTOSAVE) || 'null'); } catch (e) { void e; } try { loadScene(j || firstMester()); } catch (e) { loadScene(firstMester()); } }
}
const firstMester = () => JSON.parse(mesterFile(MESTER_EXAMPLES[0].make()));
const worlds = (on) => h('span', { class: 'seg', role: 'group', 'aria-label': 'Nézet' }, [['gyar', 'Csarnok', 'Gépek építése a gyárcsarnokban'], ['fal', 'Gyakorlófal', 'Pneumatika és villamos bekötés a tanműhely falán'], ['mester', 'Mester mód', 'Gépek építése teljes összeszereléssel: motorok, érzékelők, csövek és kábelek a gépszekrényig']].map(([k, l, t]) => h('button', { id: 'w-' + k, class: on === k ? 'on' : '', title: t, onclick: () => setWorld(k) }, l)));
const logo = () => { const e = h('span', { class: 'logo' }); e.innerHTML = LOGO; e.append(h('span', { class: 'wide-only' }, 'Táltos Gyár')); return e; };

// ---------------- Futtatás ----------------
function play() {
  snd.unlock();
  if (!A.sim) {
    cancelPlace(); if (A.mester) M.drop0(); const seed = (Math.random() * 1e9) | 0; A.sim = A.mester ? M.play(RAPIER, seed) : new Sim(RAPIER, A.scene, ctl(), seed); A.acc = 0;
    if (A.mester) { const n = M.problems().length; if (n) toast(`Az Ellenőrzés ${n} hiányzó vagy hibás bekötést talált: ami nincs bekötve, az nem fog működni.`, 'warn', 5000); }
    else if (A.scene.mode === 'plc') { if (!A.plc || !A.plc.run(0)) toast('A PLC-program hibás, ezért a gép PLC nélkül indul. Részletek a PLC lapon.', 'err', 6000); }
  }
  A.playing = true; render();
}
// a gép jelei PLC-változóként a Studióban nyitott projektbe
function sendTags() {
  const c = link.cur; if (!c) return;
  const tags = Sc.ioList(A.scene).map((r) => ({ r, a: r.addr && Sc.bitAddr(r.addr, r.sig.dir) })).filter((x) => x.a).map(({ r, a }) => ({ name: r.tag, addr: a.text, comment: `${r.elem.name}: ${r.sig.label}` }));
  link.send({ t: 'tags', sid: c.sid, plc: c.plc.id, tags });
}
function sendProject(sid) {
  const x = Sc.exportProject(A.scene); A.scene.studio = { id: x.plc.id, name: x.plc.device.name }; link.want = A.scene.studio;
  link.send({ t: 'project', sid, sol: x.sol }); toast('A projekt átadva: a Studio ablakában erősítsd meg a megnyitást.', '', 6000);
}
function pause() { A.playing = false; render(); }
function stopSim() { if (A.sim) { A.sim.free(); A.sim = null; if (A.mester) M.stopped(); } if (A.plc) A.plc.stop(); A.playing = false; if (view) { view.update(null, 1); render(); } }
function advance(sec) { if (!A.sim) return; const plc = A.mester ? M.F.plc : A.plc, st = plc && plc.state; for (let i = Math.round(sec / DT); i > 0; i--) A.sim.step(); if (plc && plc.state !== st) { if (plc.state === 'HIBA') toast('A PLC HIBA állapotba lépett: ' + plc.fault, 'err', 7000); render(); } }

// ---------------- Építés ----------------
function startPlace(type, src) {
  if (A.sim) { toast('Építeni álló gépnél lehet: előbb nyomd meg a Leállítás gombot.', 'warn'); return; }
  if (A.mester) { if (ELEMENTS[type || src.type].max) return; M.drop0(); M.F.sel = null; }
  A.place = src ? { type: src.type, ...(src.fit ? { fit: src.fit } : {}), p: structuredClone(src.p), rot: src.rot, io: {}, x: 0, z: 0, visible: false } : { type, p: defaultParams(type), rot: 0, x: 0, z: 0, visible: false };
  // új elem a kijelölt (vagy utoljára lerakott) elem munkamagasságán
  // (járószintnél a legutóbbi járószintén, így a lépcső, a híd és a pódium magától egy szintbe kerül)
  for (const k of ['h', 'top']) if (!src && k in A.place.p && !ELEMENTS[type].tray) { const d = ELEMENTS[type], ref = A.sel.map(elem).concat(A.scene.elems.slice().reverse()).find((e) => e && k in e.p && !ELEMENTS[e.type].tray === !d.tray && !ELEMENTS[e.type].plate === !d.plate && (k === 'h' || ELEMENTS[e.type].cat === d.cat)); if (ref) A.place.p = Sc.normalizeParams(type, Object.assign({}, A.place.p, { [k]: ref.p[k] })); }
  A.sel = []; view.select([]); A.tab = 'elem'; render();
}
// ---- beállítás lerakás előtt: a kézben lévő elem paraméterei a Tulajdonságok lapon, séta közben a T ablakában, a hossz és a magasság görgővel is ----
const placeP = () => A.place.free || A.place.p, EASY = (q) => q.kind === 'num' || q.kind === 'select';
function setPlace(key, v) {
  const g = A.place, p = (q) => Sc.normalizeParams(g.type, Object.assign({}, q, { [key]: v })); if (!g) return; if (g.free) g.free = p(g.free); g.p = p(g.p);
  if (A.mester) M.placeSet(g, key); if (g.visible && !W.on && lastEv) movePlace(lastEv); else { view.setGhost(g); if (g.visible) checkPlace(); }
}
// dir: 1 vagy -1; true, ha volt mit állítani
function tunePlace(key, dir) { const q = A.place && ELEMENTS[A.place.type].params.find((d) => d.key === key && (!d.show || d.show(placeP()))); if (!q) return false; setPlace(key, placeP()[key] + dir * q.step); render(); return true; }
function panePlace(p) {
  const g = A.place, d = ELEMENTS[g.type], v = placeP(), has = (k) => d.params.some((q) => q.key === k && (!q.show || q.show(v)));
  p.append(h('h2', {}, d.name), h('p', { id: 'place-info' }, 'Beállítás lerakás előtt. Ha kész, kattints a helyére.')); const l = d.params.filter((q) => EASY(q) && !(A.mester && q.key === 'tarto') && (!q.show || q.show(v)));
  for (const q of l) p.append(field(q, v[q.key], false, (x) => { setPlace(q.key, x); renderSide(); }));
  const keys = [has('len') && 'Shift + görgő: hossz', has('h') && 'Ctrl + görgő: magasság', 'R: forgatás'].filter(Boolean); p.append(h('p', { class: 'dim' }, keys.join(', ') + '.'), h('div', { class: 'row' }, h('button', { id: 'place-cancel', onclick: cancelPlace }, 'Mégse')));
}
// egy paraméter mezője
const field = (q, val, off, set) => (q.kind === 'num' ? h('label', { class: 'f' }, q.label, h('span', { class: 'u' }, h('input', { type: 'number', 'data-p': q.key, min: q.min, max: q.max, step: q.step, value: val, disabled: off, onchange: (ev) => set(ev.target.value) }), h('span', {}, q.unit)))
  : h('label', { class: 'f wide' }, q.label, h('select', { 'data-p': q.key, disabled: off, onchange: (ev) => set(ev.target.value) }, (q.kind === 'hmi' ? hmiOptions(src(), val) : Object.entries(q.options)).filter(([k]) => A.mester || !(q.mester || []).includes(k)).map(([k, l]) => h('option', { value: k, selected: val === k }, l)))));
function cancelPlace() { if (!A.place) return; A.place = null; view.setBad(false); view.setGhost(null); render(); }
const lim = (v) => Math.max(-Sc.LIMIT, Math.min(Sc.LIMIT, v)), grid = (v, s) => lim(Math.round(v / s) * s);
// egy elem helye a mutatott pontnál: a végei a negyedméteres rácson, a kábelcsatorna egy másikkal egy vonalban is lehet
const spotOf = (e, x, z) => { const m = A.mester && M.spot(e, x, z); return (m ? [m.x, m.z] : onGrid(e, x, z)).map(lim); };
let lastEv = null;       // a mutató legutóbbi helye: beállításkor a kézben lévő elem ugyanoda igazodik újra
function movePlace(ev) {
  if (A.place) lastEv = ev || null;
  if (A.mester && A.place && M.onWall(ev, A.place)) { A.place.visible = true; view.setGhost(A.place); checkPlace(); return; }
  const p = view.onPlane(ev, 0); if (!A.place) return;
  // séta közben csak a látogató közelébe, a padlóra tehető
  if (!ev && (!p || p.distanceTo(view.cam.position) > 14)) { A.place.visible = false; A.place.hit = null; view.setGhost(A.place); return; } if (!p) return;
  const [x, z] = spotOf(A.place, p.x, p.z); Object.assign(A.place, { x, z, visible: true }); view.setGhost(A.place); checkPlace();
}
function checkPlace() { A.place.hit = hits(A.place, A.scene.elems)[0] || null; view.setBad(!!A.place.hit); }
function putPlace(keep) {
  const g = A.place; if (!g || !g.visible) return;
  if (g.hit) { toast(`Itt nem fér el: ütközik ezzel: ${g.hit.name}.`, 'warn'); return; }
  change(() => { const e = Sc.createElem(A.scene, g.type, g.x, g.z, g.rot, g.p); if (A.mester) { e.fit = Object.assign({}, g.fit); if (g.on) e.on = Object.assign({}, g.on); } A.scene.elems.push(e); assign([e]); A.sel = [e.id]; });
  A.tab = 'elem'; if (!keep) { A.place = null; view.setGhost(null); } else checkPlace(); view.select(A.sel); render();
}
function select(ids) { A.teach = null; if (A.mester) M.F.sel = null; A.sel = ids; view.select(ids); if (ids.length) A.tab = 'elem'; render(); }
function rotate() {
  if (A.place) { if (!(A.mester && M.turnMount(A.place))) { A.place.rot = (A.place.rot + 3) % 4; if (A.place.visible) [A.place.x, A.place.z] = onGrid(A.place, A.place.x, A.place.z); } view.setGhost(A.place); if (A.place.visible) checkPlace(); return; }
  if (A.sim || !A.sel.length) return;
  const es = A.sel.map(elem); if (A.mester && es.length === 1 && es[0].on && !ELEMENTS[es[0].type].plate) { tryChange(A.sel, () => M.turnMount(es[0])); renderSide(); return; } const cx = grid(es.reduce((s, e) => s + e.x, 0) / es.length, SNAP), cz = grid(es.reduce((s, e) => s + e.z, 0) / es.length, SNAP);
  tryChange(A.sel, () => es.forEach((e) => { const dx = e.x - cx, dz = e.z - cz; if (es.length > 1) { e.x = lim(cx - dz); e.z = lim(cz + dx); } e.rot = (e.rot + 3) % 4; if (e.p.len) [e.x, e.z] = onGrid(e, e.x, e.z); }));
}
function remove() { if (A.sim || !A.sel.length) return; if (A.mester && A.sel.some(M.isCab)) { toast('A gépszekrény nem törölhető: ebbe fut be a gép összes kábele.', 'warn'); A.sel = A.sel.filter((i) => !M.isCab(i)); if (!A.sel.length) { view.select([]); render(); return; } } change(() => { A.scene.elems = A.scene.elems.filter((e) => !A.sel.includes(e.id)); A.sel = []; if (A.mester) M.settle([]); }); view.select([]); render(); }
function paste(list) {
  if (A.mester && list) list = list.filter((e) => !ELEMENTS[e.type].max);
  if (A.sim || !list || !list.length) return;
  // a másolat az első szabad helyre kerül az eredeti mellett
  let off = null;
  for (let q = 0.5; q <= 12 && !off; q += 0.5) for (const [i, k] of [[0, 1], [1, 0], [1, 1], [0, -1], [-1, 0], [1, -1], [-1, 1], [-1, -1]]) {
    const dx = i * q, dz = k * q;
    if (list.every((s) => Math.abs(s.x + dx) <= Sc.LIMIT && Math.abs(s.z + dz) <= Sc.LIMIT && !hits({ type: s.type, p: s.p, rot: s.rot, x: s.x + dx, z: s.z + dz }, A.scene.elems).length)) { off = [dx, dz]; break; }
  }
  if (!off) { toast('Nincs elég szabad hely a másolatnak.', 'warn'); return; }
  change(() => { A.sel = list.map((s) => { const e = Sc.createElem(A.scene, s.type, s.x + off[0], s.z + off[1], s.rot, structuredClone(s.p)); if (A.mester) e.fit = Object.assign({}, s.fit); A.scene.elems.push(e); assign([e]); return e.id; }); if (A.mester) M.copied(list, A.sel); });
  view.select(A.sel); render();
}
function nudge(dx, dz) { tryChange(A.sel, () => A.sel.map(elem).forEach((e) => { e.x = lim(e.x + dx); e.z = lim(e.z + dz); })); }

// ---------------- Egér ----------------
function bindMouse() {
  const c = view.r.domElement; let act = null, right = null; M.env.dragging = () => !!act && act.k !== 'panel';
  c.addEventListener('pointerdown', (ev) => {
    if (A.world !== 'gyar' || W.on) return; snd.unlock();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (ev.button === 2) right = { x: ev.clientX, y: ev.clientY }; if (ev.button !== 0 || act) return;
    const take = () => { view.ctl.enabled = false; c.setPointerCapture(ev.pointerId); };
    if (A.place) { movePlace(ev); act = { k: 'place', x: ev.clientX, y: ev.clientY }; return; }
    // Mester mód: a gépszekrény, a csatlakozók és a kábelek; kézben lévő kábelnél az üres helyen húzva a kamera fordul
    if (A.mester) {
      M.aim(ev); if (A.unit || M.F.place || M.F.wire && !(M.F.aim && M.F.aim.k === 'port')) { act = { k: 'pclick', x: ev.clientX, y: ev.clientY, shift: ev.shiftKey }; return; }
      if (M.slideStart()) { M.F.unselect(); take(); act = { k: 'panel' }; return; }
      if (M.focus && M.F.aim && M.F.aim.k !== 'fal') { take(); act = { k: 'panel' }; M.down(ev.shiftKey); return; } if (M.focus) { act = { k: 'pclick', x: ev.clientX, y: ev.clientY }; return; }
    }
    // a kijelölt robot pontja futó gépnél is húzható
    const mk = !A.teach && view.pickMark(ev); if (mk) { take(); G.mark(mk.id, mk.n, mk.point); act = { k: 'mark', y0: mk.point.y, x: ev.clientX, y: ev.clientY }; $('#stage').className = 'grab'; return; }
    const hit = view.pick(ev);
    if (A.teach) { teach(hit); return; }
    if (A.sim) {
      if (hit && hit.part) { take(); act = { k: 'grab', q: hit.part }; A.sim.grab = { q: hit.part, to: Object.assign({}, hit.part.pos) }; return; }
      if (hit && hit.uv && A.hmi.get(hit.id).press(...hit.uv)) { take(); act = { k: 'touch', c: A.hmi.get(hit.id), id: hit.id }; return; }
      if (hit && ELEMENTS[elem(hit.id).type].press) { take(); act = { k: 'press', id: hit.id }; A.sim.press(hit.id, true); return; }
      act = { k: 'click', hit, x: ev.clientX, y: ev.clientY }; return;
    }
    if (hit) {
      const multi = ev.ctrlKey || ev.shiftKey;
      if (multi) select(A.sel.includes(hit.id) ? A.sel.filter((i) => i !== hit.id) : A.sel.concat(hit.id)); else if (!A.sel.includes(hit.id)) select([hit.id]);
      take(); if (A.sel.length) G.elems([...A.sel], hit.point.clone()); act = { k: 'drag', y0: hit.point.y, x: ev.clientX, y: ev.clientY, moved: false };
    } else act = { k: 'click', hit: null, x: ev.clientX, y: ev.clientY };
  });
  c.addEventListener('pointermove', (ev) => {
    if (A.world !== 'gyar' || W.on) return; if (A.mester) { M.ptr(ev); if (act && (act.k === 'panel' || act.k === 'pclick') || !act && !A.place && (M.focus || A.unit)) return; }
    if (A.place) { movePlace(ev); return; }
    if (!act && !ev.buttons && view.marks) { const mk = view.pickMark(ev); view.setHot(mk); if (mk) { $('#stage').className = 'hand'; return; } if (!A.sim) $('#stage').className = ''; }
    if (!act) { if (A.sim && !ev.buttons) { const hit = view.pick(ev); $('#stage').className = hit && hit.part ? 'hand' : hit && (hit.uv || ELEMENTS[elem(hit.id).type].press) ? 'press' : ''; } return; }
    if (act.k === 'touch') { const hit = view.pick(ev); if (hit && hit.uv && hit.id === act.id) act.c.move(...hit.uv); return; }
    if (act.k === 'grab' && A.sim) { const p = view.onFacing(ev, act.q.pos); if (p) A.sim.grab = { q: act.q, to: { x: lim(p.x), y: Math.max(0.3, Math.min(6, p.y)), z: lim(p.z) } }; }
    if (act.k === 'drag' || act.k === 'mark') {
      if (!act.moved && Math.hypot(ev.clientX - act.x, ev.clientY - act.y) < 5) return;
      const p = view.onPlane(ev, act.y0); if (!p && !A.mester) return; act.moved = true;
      // ütköző helyen piros; elengedéskor az utolsó szabad helyre ugrik vissza
      G.to(p);
    }
  });
  const end = (ev) => {
    if (right && ev.button === 2) { const q = right; right = null; if (A.mester && !W.on && ev.type === 'pointerup' && Math.hypot(ev.clientX - q.x, ev.clientY - q.y) < 5) { M.ptr(ev); M.drop(); } }
    if (!act) return; const a = act; act = null; view.ctl.enabled = true;
    const still = Math.hypot(ev.clientX - (a.x || 0), ev.clientY - (a.y || 0)) < 5; if (A.mester && ev.type === 'pointerup' && a.k !== 'panel' && a.k !== 'pclick' && (still || a.x === undefined)) M.F.unselect();
    if (a.k === 'place' && still && ev.type === 'pointerup') putPlace(ev.shiftKey);
    if (a.k === 'panel') M.up(true); if (a.k === 'pclick' && still && ev.type === 'pointerup') { M.ptr(ev); M.down(a.shift); }
    if (a.k === 'touch') a.c.release();
    if (a.k === 'grab' && A.sim) A.sim.grab = null;
    if (a.k === 'press' && A.sim) A.sim.press(a.id, false);
    if (a.k === 'click' && still) select(a.hit ? [a.hit.id] : []);
    if (a.k === 'drag' || a.k === 'mark') { $('#stage').className = ''; G.end(); }
  };
  c.addEventListener('wheel', (e) => { if (!A.mester || W.on || A.world !== 'gyar' || !e.deltaY) return; if (M.wheel(Math.sign(e.deltaY))) { e.preventDefault(); e.stopImmediatePropagation(); } }, { passive: false, capture: true });
  c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
  // kézben lévő elemnél Shift + görgő a hossza, Ctrl + görgő a magassága
  c.addEventListener('wheel', (e) => { const d = e.deltaY || e.deltaX; if (A.world !== 'gyar' || W.on || !A.place || !(e.shiftKey || e.ctrlKey || e.metaKey) || !d) return; if (tunePlace(e.shiftKey ? 'len' : 'h', d > 0 ? -1 : 1)) { e.preventDefault(); e.stopImmediatePropagation(); } }, { passive: false, capture: true });
  c.addEventListener('contextmenu', (e) => { e.preventDefault(); if (A.place && !W.on) cancelPlace(); });
}
// elem behúzása a katalógusból: kattintásra a kurzorra kerül, húzásnál az elengedés helyére
function catDown(ev, type) {
  if (ev.button !== 0) return;
  const x = ev.clientX, y = ev.clientY; let drag = false;
  const mv = (e) => { if (!drag && Math.hypot(e.clientX - x, e.clientY - y) > 6) { drag = true; startPlace(type); } if (drag) movePlace(e); };
  const up = (e) => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); if (!drag) return; suppress = true; setTimeout(() => { suppress = false; }, 0); const b = $('#stage').getBoundingClientRect(); if (e.clientX > b.left && e.clientX < b.right && e.clientY > b.top && e.clientY < b.bottom) { movePlace(e); putPlace(); } else cancelPlace(); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
}
let suppress = false;

const fly = new Set();      // szabad kamera: lenyomva tartott járás-billentyűk
function flyStep(dt) {
  if (!fly.size) return; const on = (c) => (fly.has(c) ? 1 : 0), f = on('KeyW') - on('KeyS'), s = on('KeyD') - on('KeyA'); if (!f && !s || W.on || document.querySelector('.modal')) return;
  const d = view.cam.position.distanceTo(view.ctl.target), v = Math.max(3, Math.min(14, d * 0.6)) * (on('ShiftLeft') || on('ShiftRight') ? 2.2 : 1) * dt / Math.hypot(f, s); view.move(f * v, s * v);
}
function bindKeys() {
  window.addEventListener('keyup', (e) => fly.delete(e.code)); window.addEventListener('blur', () => fly.clear());
  window.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName) || $('.modal'), k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
    if (A.world === 'fal') { F.key(e, typing); return; }
    if (W.on && !$('.modal') && W.key(e)) return;
    if (!W.on && !typing && !ctrl && !e.altKey && /^Key[WASD]$|^Shift/.test(e.code)) { fly.add(e.code); if (e.code[0] === 'K') { e.preventDefault(); return; } }
    // húzás közben csak a forgatás és a visszalépés él
    if (G.on) { if (k === 'r' || k === 'escape') { e.preventDefault(); if (k === 'r') G.turn(); else G.end(false); } if (!typing) return; }
    if (ctrl && k === 's') { e.preventDefault(); saveScene(e.shiftKey); return; }
    if (typing) return; if (A.mester && !W.on && M.key(e)) return;
    const go = (fn) => { e.preventDefault(); fn(); };
    if (ctrl) { if (k === 'z') go(() => (e.shiftKey ? step(A.redo, A.undo) : step(A.undo, A.redo))); else if (k === 'y') go(() => step(A.redo, A.undo)); else if (k === 'c') { if (A.sel.length) { A.clip = structuredClone(A.sel.map(elem)); if (A.mester) { M.F.clip = null; A.clip = A.clip.filter((x) => !ELEMENTS[x.type].max); if (!A.clip.length) { A.clip = null; return; } } if (W.on) toast(`${A.clip[0].name} másolva. Ctrl+V: a másolat a kezedbe kerül.`, '', 2200); } } else if (k === 'v') go(() => (A.mester && M.paste() ? null : W.on ? A.clip && startPlace(null, A.clip[0]) : paste(A.clip))); else if (k === 'd') go(() => (W.on ? A.sel.length && startPlace(null, elem(A.sel[0])) : paste(A.sel.map(elem)))); else if (k === 'a' && !A.sim && !W.on) go(() => select(A.scene.elems.map((x) => x.id))); else if (k === 'o') go(openScene); return; }
    if (A.mester && k === 'b' && !ctrl && !e.repeat) { go(wiring); return; }
    if (k === 'tab' && (W.on || document.activeElement === document.body)) { go(() => (W.on ? W.set(false) : W.lock())); return; }
    if (k === 't' && A.place) { go(() => { A.tab = 'elem'; renderSide(); const f = $('#side [data-p]'); if (f) { f.focus(); if (f.select) f.select(); } }); return; }
    if (k === 'escape') { if (A.teach) { A.teach = null; renderSide(); } else if (A.place) cancelPlace(); else if (A.unit) M.drop(); else select([]); } else if (k === 'r') rotate(); else if (k === 'delete' || k === 'backspace') remove(); else if (k === 'f') view.fit();
    else if (k === 'f5' && e.shiftKey) go(stopSim); else if (k === 'f5') go(() => (A.playing ? pause() : play()));
    else if (k.startsWith('arrow') && A.sel.length && !A.sim) go(() => { const s = e.shiftKey ? 1 / 16 : SNAP; nudge(k === 'arrowleft' ? -s : k === 'arrowright' ? s : 0, k === 'arrowup' ? -s : k === 'arrowdown' ? s : 0); });
  });
}

// ---------------- Rajzolás: felső sáv ----------------
const LOGO = '<svg viewBox="0 0 12 12" shape-rendering="crispEdges"><path fill="#f2a81d" d="M1 5h2V4h1V3h1v2h1V4h1V3h1v2h1V1h2v10H1z"/><path fill="#1b1f23" d="M3 7h2v2H3zM7 7h2v2H7z"/></svg>';
function renderTop() {
  const t = $('#top'), run = !!A.sim;
  const MST = A.mester, EX = MST ? MESTER_EXAMPLES.map((x) => ({ id: x.key, name: x.name, desc: x.desc, make: () => JSON.parse(mesterFile(x.make())) })) : EXAMPLES;
  const ex = h('div', { class: 'menu' }, h('button', { id: 'ex-btn', 'aria-haspopup': 'true', onclick: (e) => { e.stopPropagation(); const o = ex.querySelector('div'); if (o) { o.remove(); return; }
    ex.append(h('div', {}, EX.map((x) => h('button', { 'data-ex': x.id, onclick: async () => { ex.querySelector('div').remove(); if (await confirmLose()) loadScene(x.make()); } }, x.name, h('small', {}, x.desc))))); } }, 'Példák ▾'));
  t.replaceChildren(...[logo(), worlds(MST ? 'mester' : 'gyar'),
    h('button', { onclick: async () => { if (await confirmLose()) loadScene(MST ? JSON.parse(mesterFile(createMester())) : Sc.createScene()); } }, 'Új'), h('button', { onclick: openScene }, 'Megnyitás'), h('button', { id: 'save', onclick: () => saveScene(), title: 'Ctrl+S' }, 'Mentés' + (A.dirty ? ' *' : '')), ex,
    h('span', { class: 'sep' }), h('button', { title: 'Visszavonás (Ctrl+Z)', 'aria-label': 'Visszavonás', disabled: run && !MST || !A.undo.length, onclick: () => step(A.undo, A.redo) }, '↶'), h('button', { title: 'Újra (Ctrl+Y)', 'aria-label': 'Újra', disabled: run && !MST || !A.redo.length, onclick: () => step(A.redo, A.undo) }, '↷'),
    h('span', { class: 'sp' }), h('button', { id: 'walk', class: 'go', title: 'Bejárod a csarnokot, mint egy látogató (Tab)', onclick: (e) => { e.target.blur(); snd.unlock(); W.lock(); } }, 'Séta', h('span', { class: 'wide-only' }, '\u00a0(Tab)')),
    !A.playing ? h('button', { id: 'play', class: 'go', title: 'F5', onclick: play }, run ? '▶ Folytatás' : '▶ Indítás') : h('button', { id: 'pause', title: 'F5', onclick: pause }, '❚❚ Szünet'),
    h('button', { id: 'stop', disabled: !run, title: 'Leállítás (Shift+F5)', 'aria-label': 'Leállítás', onclick: stopSim }, '■', h('span', { class: 'wide-only' }, '\u00a0Leállítás')),
    h('select', { class: A.scene.mode === 'studio' ? 'wide-only' : '', disabled: A.scene.mode === 'studio', title: A.scene.mode === 'studio' ? 'Élő kapcsolatnál a gép valós időben fut, mint a PLC' : 'Szimuláció sebessége', 'aria-label': 'Szimuláció sebessége', onchange: (e) => { A.speed = +e.target.value; } }, [0.25, 0.5, 1, 2, 4].map((v) => h('option', { value: v, selected: v === A.speed }, String(v).replace('.', ',') + '×'))),
    h('span', { class: 'sep' }),
    h('span', { class: 'seg', role: 'group', 'aria-label': 'Vezérlés' }, MST ? null : h('button', { id: 'm-kezi', class: A.scene.mode === 'kezi' ? 'on' : '', title: 'A kimeneteket te kapcsolod az I/O-táblában', onclick: () => setMode('kezi') }, 'Kézi'), h('button', { id: 'm-studio', class: A.scene.mode === 'studio' ? 'on' : '', title: 'Élő kapcsolat: a PLC-t a TaltosPLC Studio szimulátora futtatja', onclick: () => setMode('studio') }, 'Studio (élő)'), h('button', { id: 'm-plc', class: A.scene.mode === 'plc' ? 'on' : '', title: 'A jelenetbe mentett programot a Gyár saját szimulált PLC-je futtatja, Studio nélkül', onclick: () => setMode('plc') }, 'Beépített PLC')),
    MST ? h('span', { class: 'st ' + M.F.state(), id: 'plc-st' }, M.F.state()) : A.scene.mode === 'studio' ? h('span', { class: 'st ' + (link.online ? link.state : ''), id: 'plc-st' }, link.online || link.state === 'FOGLALT' ? link.state : 'NINCS KAPCSOLAT') : A.scene.mode === 'plc' && A.plc ? h('span', { class: 'st ' + A.plc.state, id: 'plc-st' }, A.plc.state) : null,
    h('span', { class: 'sp' }),
    h('button', { class: A.labels ? 'on' : '', 'aria-pressed': String(A.labels), onclick: () => { A.labels = !A.labels; renderTop(); } }, 'Feliratok'), h('button', { class: 'wide-only', title: 'F', onclick: () => view.fit() }, 'Teljes nézet'), MST ? h('button', { id: 'bekot', title: 'Minden csatlakozó és kötés listája (B)', onclick: () => wiring() }, 'Bekötések') : null, h('button', { onclick: help }, 'Súgó')].filter(Boolean));
}
// Mester mód: az összes kötés listája; séta közben B, bezárva a séta folytatódik
function wiring() { const w = W.on; if (w) W.set(false); M.F.wiring((shown) => { if (w && !shown) W.lock(); }); }
function help() {
  const r = (a, b) => h('tr', {}, h('td', {}, a), h('td', {}, b));
  modal('Kezelés', h('div', {}, h('table', {}, h('tbody', {},
    r('Elem lerakása', 'Kattints a katalógusban, majd a padlóra (Shift: több egymás után), vagy húzd be.'), r('R', 'Forgatás 90°-kal'), r('Húzás, nyilak', 'Mozgatás negyed cellánként; Shift + nyíl: egy voxel'),
    r('Ctrl/Shift + kattintás', 'Több elem kijelölése'), r('Ctrl+C, V, D, Z, Y, S', 'Másolás, beillesztés, kettőzés, visszavonás, újra, mentés'), r('Delete', 'Törlés'),
    r('Húzás üres helyen', 'Kamera forgatása; jobb gombbal eltolás, görgővel közelítés; F: minden a képbe'), r('W A S D', 'A kamera mozgatása előre, balra, hátra és jobbra; Shift: gyorsabban'), r('F5', 'Indítás és szünet; Shift + F5: leállítás'),
    r('Séta', 'A Séta gombbal vagy a Tab billentyűvel; oda érkezel, ahol a kamera áll, és kilépéskor a kamera is ott marad. W A S D: járás, egér: nézelődés, Shift: futás, Szóköz: ugrás, C: guggolás, újra C: felállás, Q nyomva tartva: ráközelítés, F: vissza a kiindulóhelyre, Tab vagy Esc: kilépés.'),
    r('Építés séta közben', 'E: elempaletta. Egy elemre kattintva a beállításai jelennek meg, nyomva tartva viheted máshová, közben R vagy görgő: forgatás. Ctrl+C és Ctrl+V: másolás, Delete: törlés, Ctrl+Z: visszavonás.'), r('Gép indítása séta közben', 'F5: indítás és szünet, Shift + F5: leállítás. Futó gépnél a gombokat nyomod, a darabokat megfogod.'),
    r('Robot pontjai', 'A kijelölt (séta közben a megnézett) robot számozott pontjait az egérrel húzhatod a helyükre, futó gépnél is. Húzás közben R: forgatás 15 fokkal.'),
    r('Sétapálya', 'A Járószintek csoport lépcsőiből, hídjaiból és pódiumaiból. Az azonos magasságúak pontosan egymáshoz illeszkednek. Egy lépcsőfoknyi szintre magától fellép a látogató, a magasabbra ugrani kell.'),
    A.mester && r('Összeszerelés', 'A motor és a megfogó az elemmel együtt jár, a szalag motorjának helyét a Tulajdonságoknál választod. A hengerre külön kerül fel az érzékelő és a fojtószelep: vedd kézbe a bal oldali „Felszerelhető egységek” közül. Az érzékelő állványon áll, vagy lerakáskor egy szalagra mutatva a szélére, illetve konzolra szerelődik (R: másképp).'),
    A.mester && r('Bekötés', 'Kattints egy csatlakozóra, majd a másikra. Jobb gomb: mégse, illetve kihúzás. Az egyjeles készülékek (érzékelő, nyomógomb) kábele M8-as, a kétjeleseké M12-es, a roboté M23-as. Az M8-as M12-es aljzatba is bedugható, ott a .0 csatornára kerül. Egy aljzatba egy kábel megy: két M8-ashoz átalakító kell. A HMI-nek 24 V-os tápkábel jár.'),
    A.mester && r('Kis szekrények', 'Bárhová letehetők, a méretük állítható, és bármi szerelhető beléjük. A kábel a szekrény alján vagy oldalán, kábelátvezetőn lép ki: azt megfogva szabadon húzhatod máshová, két sorban is. Szekrényből szekrénybe csak többeres kábel vagy cső mehet, szál vezeték nem.'),
    A.mester && r('Feliratok', 'Bármelyik szerelt elem fölé és az I/O szigetek minden aljzata alá írhatsz: kattints az elemre. Külön felirati tábla is van a Szekrény katalógusban.'),
    A.mester && r('Kábelek rendezése', 'Fogd meg a kábelt a szekrényben vagy a padlón, és húzd a helyére. A csatornákban nem kell bilincs, a kábelek ott maguktól rendeződnek: azt állítod húzással, hol lépjenek ki (a szekrényben a fésű melyik résén, kívül oldalt vagy a csatorna végén). „Elrendezés” (séta közben T): magától rendbe teszi. Görgő húzás közben: hossz, a szekrényben és kívül külön.'),
    A.mester && r('Bekötések', 'A felső sáv gombja vagy a B billentyű: minden sorkapocs, I/O sziget, PLC és gépelem összes csatlakozója egy listában, azzal, hogy mi van beledugva, és a jel hová jut. A kék nevekre kattintva a másik végére ugrasz.'),
    A.mester && r('Ellenőrzés', 'Az alsó sávban sorolja fel, mi nincs felszerelve, bekötve vagy hol hiányzik a feszültség.'),
    r('Futás közben', 'A gombokat kattintva kezeled, a darabokat az egérrel megfoghatod és áthelyezheted.'), r('Studio (élő)', 'A PLC-t a másik ablakban nyitott Studio szimulátora futtatja, közben ott megy a megfigyelés.'), r('Kényszer', 'Az I/O-táblában egy jel 0-ra vagy 1-re rögzíthető: így próbálható ki egy beragadt érzékelő.'))),
    h('p', {}, `Táltos Gyár ${VERSION}. Felhasznált nyílt forráskódú könyvtárak: three.js (MIT), Rapier (Apache 2.0).`)), [{ label: 'Bezárás', value: 1, cls: 'pri' }]);
}
// az elemkatalógus kártyái: a bal oldali sávban és séta közben a palettán
const cards = (attr) => CATEGORIES.filter((c) => Object.entries(ELEMENTS).some(([t, d]) => d.cat === c && M.catalog(t, d))).map((c) => h('div', {}, h('h3', {}, c), h('div', { class: 'cards' }, Object.entries(ELEMENTS).filter(([t, d]) => d.cat === c && M.catalog(t, d)).map(([t, d]) =>
    h('button', { class: 'card' + (A.place && A.place.type === t ? ' on' : ''), 'data-type': t, title: d.desc, ...attr(t) }, h('img', { src: thumbs[t] || '', alt: '' }), d.name.replace(/(Szállító|Darab|Munka|Gyűjtő|Nyomó|Vész|Jelző|Védő|Fordító)(?=[a-zé])/, '$1\u00AD'))))));
function renderCat() { const own = () => cards((t) => ({ disabled: !!A.sim, onpointerdown: (e) => catDown(e, t), onclick: () => { if (!suppress) startPlace(t); } })), o = $('#cat'), keep = o.scrollTop; o.replaceChildren(...(A.mester ? M.cat(own) : own())); o.scrollTop = keep; }

// ---------------- Rajzolás: jobb oldal ----------------
let live = [];           // futás közben frissülő mezők: fn()
function renderSide() {
  if (W.on) { live = []; W.fill(); return; }
  const tab = (k, l) => h('button', { class: A.tab === k ? 'on' : '', 'data-tab': k, onclick: () => { A.tab = k; renderSide(); } }, l);
  const keep = $('#side .pane') ? $('#side .pane').scrollTop : 0;
  live = []; if (A.mester) M.F.setLive([]);
  const p = h('div', { class: 'pane' }); (A.tab === 'plc' ? (A.mester ? M.F.panePlc : panePlc) : A.mester && M.F.sel ? M.F.paneSel : paneElem)(p);
  $('#side').replaceChildren(h('div', { class: 'tabs' }, tab('elem', 'Tulajdonságok'), tab('plc', 'PLC')), p); p.scrollTop = keep;
}
// egy paraméter módosítása; a jelzőoszlop lámpái a helyük szerint tartják meg a címüket, ha a színük vagy a számuk változik
function setParam(e, key, v) {
  tryChange([e.id], () => {
    if (A.mester && e.on && ELEMENTS[e.type].tray) { const old = { x: e.x, z: e.z, rot: e.rot, p: e.p, on: e.on, type: e.type, id: e.id }; e.p = Sc.normalizeParams(e.type, Object.assign({}, e.p, { [key]: v })); M.reseat(e, old); return; }
    if (key === 'tarto') { mountSensor(e, v); return; } const old = { x: e.x, z: e.z, rot: e.rot, p: e.p, type: e.type };
    const was = ELEMENTS[e.type].byPlace && signalsOf(e).map((s) => e.io[s.key]); e.p = Sc.normalizeParams(e.type, Object.assign({}, e.p, { [key]: v })); if (key === 'len' && e.p.len !== old.p.len) { const l = resized(e, old).map((q) => q.map(lim)); [e.x, e.z] = l.find(([x, z]) => !hits(Object.assign({}, e, { x, z }), A.scene.elems).length) || l[0]; if (A.mester) { const d = toLocal(e, { x: old.x, z: old.z }); for (const o of A.scene.elems) if (o.on && o.on.id === e.id) o.on = Object.assign({}, o.on, { x: o.on.x + d.x, z: o.on.z + d.z }); } } if (!was) return;
    const now = signalsOf(e); e.io = {}; now.forEach((s, i) => { if (was[i]) e.io[s.key] = was[i]; }); if (now.length > was.length) assign([e]);
  }, A.mester ? () => M.fits() : null);
}
// érzékelő rögzítése: felülről néző karra váltva a kar arra nyúlik, amerre addig a sugár nézett, és vissza
function mountSensor(e, v) {
  const was = e.p.tarto, done = A.mester ? M.seatSensor(e, v) : true; if (!done) { toast('Nincs mellette szalag, amelyre felszerelhető. Húzd közelebb, vagy lerakáskor mutass a szalagra.', 'warn'); return; }
  if (!A.mester) e.p = Sc.normalizeParams(e.type, Object.assign({}, e.p, { tarto: v })); if (e.on) return; if (v === 'felul' && was !== 'felul') e.rot = (e.rot + 3) % 4; else if (v !== 'felul' && was === 'felul') e.rot = (e.rot + 1) % 4;
}
// érzékelő fajtája: a helye, a rögzítése és a közös beállításai megmaradnak
function setSensor(e, type) {
  const old = ELEMENTS[e.type], n = A.mester ? A.scene.panel.cables.length : 0;
  change(() => { if (new RegExp('^' + old.prefix + '_\\d+$').test(e.name)) e.name = Sc.uniqueName(A.scene, ELEMENTS[type].prefix); const io = e.io; e.type = type; e.p = Sc.normalizeParams(type, e.p); e.io = {}; for (const s of signalsOf(e)) if (io[s.key]) e.io[s.key] = io[s.key]; assign([e]); });
  if (A.mester && A.scene.panel.cables.length < n) toast('Ehhez az érzékelőhöz másik kábel kell, a régit kihúztuk.', 'warn'); renderSide();
}
function paneElem(p) {
  if (A.place) { panePlace(p); return; }
  const e = A.sel.length === 1 && elem(A.sel[0]), run = !!A.sim;
  if (A.sel.length > 1) { p.append(h('h2', {}, `${A.sel.length} elem kijelölve`), h('div', { class: 'row' }, h('button', { disabled: run, onclick: rotate }, 'Forgatás'), h('button', { disabled: run, onclick: () => paste(A.sel.map(elem)) }, 'Kettőzés'), h('button', { disabled: run, onclick: remove }, 'Törlés')));
    const lv = A.sel.map(elem).filter((x) => 'h' in x.p && !ELEMENTS[x.type].tray && !ELEMENTS[x.type].plate);
    if (lv.length) p.append(h('label', { class: 'f' }, 'Munkamagasság', h('span', { class: 'u' }, h('input', { type: 'number', id: 'sel-h', min: 6, max: MAX_LEVEL, step: 1, disabled: run, value: lv.every((x) => x.p.h === lv[0].p.h) ? lv[0].p.h : '', placeholder: 'eltérő', onchange: (ev) => { const v = ev.target.value; if (v !== '') tryChange(A.sel, () => lv.forEach((x) => { x.p = Sc.normalizeParams(x.type, Object.assign({}, x.p, { h: v })); })); } }), h('span', {}, 'voxel'))));
    return;
  }
  if (!e) {
    p.append(h('h2', {}, A.mester ? 'Mester-gép' : 'Jelenet'), h('label', { class: 'f wide' }, 'Név', h('input', { id: 'sc-name', value: A.scene.name, disabled: run, onchange: (ev) => change(() => { A.scene.name = link.scene = ev.target.value.trim() || 'Jelenet'; }) })));
    const st = h('div', { class: 'stat' }); p.append(st);
    const f = () => { const s = A.sim, rows = [['Elemek', A.scene.elems.length]]; if (s) rows.push(['Idő', (s.ms / 1000).toFixed(1).replace('.', ',') + ' s'], ['Kiadott darab', s.spawned], ['Darab a pályán', s.parts.length]); st.replaceChildren(...rows.flatMap(([a, b]) => [h('span', {}, a), h('span', {}, String(b))])); };
    f(); live.push(f); p.append(h('label', { class: 'chk' }, h('input', { type: 'checkbox', id: 'sc-sound', checked: snd.on, onchange: (ev) => snd.set(ev.target.checked) }), 'Hang')); if (A.mester) M.scenePane(p);
    if (!A.scene.elems.length) p.append(h('p', {}, 'Válassz elemet a bal oldali katalógusból, és tedd le a csarnokban. Kész gépet a Példák menüben találsz.'));
    return;
  }
  const d = ELEMENTS[e.type];
  p.append(h('h2', {}, d.name), h('p', {}, d.desc),
    h('label', { class: 'f wide' }, 'Név', h('input', { id: 'el-name', value: e.name, disabled: run, onchange: (ev) => { const v = ev.target.value.trim(); if (!v || A.scene.elems.some((x) => x !== e && x.name.toLowerCase() === v.toLowerCase())) { toast(v ? 'Ilyen nevű elem már van.' : 'A név nem lehet üres.', 'err'); ev.target.value = e.name; return; } change(() => { e.name = v; }); } })));
  if (d.ray) p.append(h('label', { class: 'f wide' }, 'Érzékelő fajtája', h('select', { id: 'el-kind', disabled: run, onchange: (ev) => setSensor(e, ev.target.value) }, Object.entries(ELEMENTS).filter(([, x]) => x.ray).map(([k, x]) => h('option', { value: k, selected: k === e.type }, x.name.replace(' érzékelő', '').replace('érzékelő', ''))))));
  for (const q of d.params) {
    if (q.show && !q.show(e.p)) continue;
    if (q.kind === 'parts') { paneParts(p, e, run); continue; }
    if (q.kind === 'points') { panePoints(p, e, run, live); continue; }
    if (q.kind === 'colors') { paneColors(p, e, run); continue; }
    const set = (v) => setParam(e, q.key, v);
    p.append(field(q, e.p[q.key], run, (v) => { set(v); renderSide(); }));
  }
  if (d.screen) paneHmi(p, A.hmi, e.id, e.name, live);
  if (d.info) p.append(h('p', { id: 'el-info' }, d.info(e.p)));
  p.append(h('div', { class: 'row' }, h('button', { disabled: run, onclick: rotate }, 'Forgatás'), h('button', { disabled: run, onclick: () => paste([e]) }, 'Kettőzés'), h('button', { disabled: run, onclick: remove }, 'Törlés')));
  const over = run ? [] : hits(e, A.scene.elems);
  if (over.length) p.append(h('ul', { class: 'errs' }, h('li', { class: 'w' }, 'Egymásba lóg ezzel: ' + over.map((o) => o.name).join(', ') + '. Húzd arrébb.')));
  const sg = signalsOf(e); if (A.mester) M.pane(p, e, run, live);
  if (sg.length && !A.mester) {
    p.append(h('h4', {}, 'Jelek'));
    const st = h('div', { class: 'stat' }); p.append(st);
    for (const s of sg) { const v = h('span', { class: 'val' }); st.append(h('span', {}, s.label), h('span', {}, v, ' ', e.io[s.key] || 'nincs címe')); const f = () => paint(v, e.id + '.' + s.key); f(); live.push(f); }
  }
  if (e.type === 'lada') {
    const st = h('div', { class: 'stat' }); p.append(h('h4', {}, 'Beérkezett darabok'), st);
    const f = () => { const i = A.sim && A.sim.byId.get(e.id); const names = new Set(A.scene.elems.flatMap((x) => (x.type === 'adagolo' ? x.p.items.map((q) => q.name) : []))); if (i) for (const k in i.names) names.add(k);
      if (names.size) st.replaceChildren(...[...names].flatMap((k) => [h('span', {}, k), h('span', {}, String(i ? i.names[k] || 0 : 0))])); else st.replaceChildren(h('span', {}, 'Összesen'), h('span', {}, '0')); }; f(); live.push(f);
  }
}
// a darabadagoló saját darabjai
function paneParts(p, e, run) {
  const L = PART_LIMITS, set = (fn) => { tryChange([e.id], () => { const l = structuredClone(e.p.items); fn(l); e.p = Sc.normalizeParams(e.type, Object.assign({}, e.p, { items: l })); }); renderSide(); };
  const sum = e.p.items.reduce((s, q) => s + q.share, 0);
  p.append(h('h4', {}, 'Darabok'));
  e.p.items.forEach((q, i) => {
    const num = (k, label, min, max) => h('label', {}, label, h('input', { type: 'number', 'data-k': k, min, max, step: 1, value: q[k], disabled: run, onchange: (ev) => set((l) => { l[i][k] = ev.target.value; if (k === 'w' && q.shape === 'henger') l[i].d = l[i].w; }) }));
    const pick = (k, label, opts, val, conv) => h('label', {}, label, h('select', { 'data-k': k, disabled: run, onchange: (ev) => set((l) => { l[i][k] = conv ? conv(ev.target.value) : ev.target.value; }) }, opts.map(([v, t]) => h('option', { value: v, selected: v === val }, t))));
    p.append(h('div', { class: 'part', 'data-part': i }, h('div', { class: 'ph' }, h('img', { src: view.partThumb(q), alt: '' }),
      h('input', { 'data-k': 'name', 'aria-label': 'Darab neve', value: q.name, maxlength: 40, disabled: run, onchange: (ev) => { const v = ev.target.value.trim(); if (!v || e.p.items.some((x, k) => k !== i && x.name.toLowerCase() === v.toLowerCase())) { toast(v ? 'Ilyen nevű darab már van ebben az adagolóban.' : 'A név nem lehet üres.', 'err'); ev.target.value = q.name; return; } set((l) => { l[i].name = v; }); } }),
      h('button', { class: 'del', title: 'Darab törlése', 'aria-label': `${q.name} törlése`, disabled: run || e.p.items.length < 2, onclick: () => set((l) => l.splice(i, 1)) }, '✕')),
      h('div', { class: 'pg' }, pick('shape', 'Alak', Object.entries(SHAPES), q.shape), pick('metal', 'Anyag', [['0', 'Műanyag'], ['1', 'Fém']], q.metal ? '1' : '0', (v) => v === '1'),
        h('label', {}, 'Szín', h('input', { type: 'color', 'data-k': 'color', value: q.color, disabled: run, onchange: (ev) => set((l) => { l[i].color = ev.target.value; }) })),
        num('w', q.shape === 'henger' ? 'Átmérő' : 'Hossz', hollow(q) ? 7 : L.min, L.size), q.shape === 'henger' ? null : num('d', 'Szélesség', hollow(q) ? 7 : L.min, L.size), num('h', 'Magasság', L.min, L.h), num('share', `Arány (${Math.round(q.share / sum * 100)}%)`, 1, L.share))));
  });
  const names = new Set(e.p.items.map((q) => q.name.toLowerCase()));
  const add = (src) => set((l) => { let k = l.length + 1, name = src ? src.name : 'Darab ' + k; while (names.has(name.toLowerCase())) name = (src ? src.name + ' ' : 'Darab ') + (++k); const used = new Set(l.map((x) => x.id)); let n = 1; while (used.has('d' + n)) n++; l.push(normalizePart(Object.assign({}, src || { color: ['#3fae5a', '#c94f9b', '#e3c02b', '#7d5bd0', '#2f74d6', '#e5761c'][l.length % 6] }, { id: 'd' + n, name }), l.length)); });
  const full = run || e.p.items.length >= L.count;
  p.append(h('div', { class: 'row' }, h('button', { id: 'part-add', disabled: full, onclick: () => add() }, '+ Új darab'), h('select', { id: 'part-base', 'aria-label': 'Alapdarab hozzáadása', disabled: full, onchange: (ev) => add(PARTS[ev.target.value]) }, h('option', { value: '' }, '+ Alapdarab…'), Object.entries(PARTS).map(([k, q]) => h('option', { value: k }, q.name)))),
    h('p', {}, `Méretek voxelben (16 voxel = 1 cella). Legfeljebb ${L.count} féle darab, ${L.size} × ${L.size} × ${L.h} voxelig. A nyitott doboz falvastagsága 1 voxel; egyforma hosszú és széles fedéllel zárható le.`));
}
// a színérzékelő kimenetei: betanított szín és tűrés
function paneColors(p, e, run) {
  const L = COLOR_LIMITS, set = (fn, added) => { tryChange([e.id], () => { const l = structuredClone(e.p.colors); fn(l); e.p = Sc.normalizeParams(e.type, Object.assign({}, e.p, { colors: l })); const has = new Set(signalsOf(e).map((s) => s.key)); for (const k of Object.keys(e.io)) if (!has.has(k)) delete e.io[k]; if (added) assign([e]); }); renderSide(); };
  // a névnek a színt kell követnie, amíg a felhasználó nem írta át
  const recolor = (c, v) => { if (c.name === colorName(c.color)) c.name = ''; c.color = v; };
  const known = [...new Map(A.scene.elems.flatMap((x) => (x.type === 'adagolo' ? x.p.items : [])).map((q) => [q.color, q.name]))];
  p.append(h('h4', {}, 'Kimenetek és színek'));
  e.p.colors.forEach((c, i) => {
    const diff = h('span', { class: 'dim', 'data-diff': c.n });
    p.append(h('div', { class: 'part', 'data-color': c.n }, h('div', { class: 'ph' }, h('b', {}, c.n + '.'), h('input', { 'data-k': 'name', 'aria-label': `${c.n}. kimenet neve`, value: c.name, maxlength: 24, disabled: run, onchange: (ev) => set((l) => { l[i].name = ev.target.value; }) }),
      h('button', { class: 'del', title: 'Kimenet törlése', 'aria-label': `${c.name} törlése`, disabled: run || e.p.colors.length < 2, onclick: () => set((l) => l.splice(i, 1)) }, '✕')),
      h('div', { class: 'pg' }, h('label', {}, 'Szín', h('input', { type: 'color', 'data-k': 'color', value: c.color, disabled: run, onchange: (ev) => set((l) => recolor(l[i], ev.target.value)) })),
        h('label', {}, 'Tűrés (%)', h('input', { type: 'number', 'data-k': 'tol', min: 1, max: L.tol, step: 1, value: c.tol, disabled: run, onchange: (ev) => set((l) => { l[i].tol = ev.target.value; }) })),
        known.length ? h('label', {}, 'Darab színe', h('select', { 'data-k': 'from', disabled: run, onchange: (ev) => set((l) => recolor(l[i], ev.target.value)) }, h('option', { value: '' }, 'Átvétel…'), known.map(([v, t]) => h('option', { value: v }, t)))) : null), diff));
    const f = () => { const s = A.sim && A.sim.byId.get(e.id); diff.textContent = s && s.color ? `Most látott szín eltérése: ${Math.round(colorDiff(s.color, c.color))}%` : ''; }; f(); live.push(f);
  });
  const full = run || e.p.colors.length >= L.count;
  p.append(h('div', { class: 'row' }, h('button', { id: 'color-add', disabled: full, onclick: () => set((l) => { const used = new Set(l.map((c) => c.n)); let n = 1; while (used.has(n)) n++; const free = known.find(([v]) => !l.some((c) => c.color === v)); l.push({ n, color: free ? free[0] : ['#35a853', '#d0342c', '#f2c200', '#7d5bd0', '#2f74d6', '#e9e7df'][n - 1], tol: 12 }); }, true) }, '+ Új kimenet')),
    h('p', {}, `Legfeljebb ${L.count} kimenet. Nagyobb tűrésnél a hasonló árnyalat is elég; ha két szín tartománya összeér, egyszerre több kimenet is jelezhet.`));
}
// a robot betanított pontjai. Futó gépnél is átírhatók: a legpontosabb a megállt darabra kattintva betanítani.
function setPoints(e, fn, added) {
  tryChange([e.id], () => { const l = structuredClone(e.p.points); fn(l); e.p = Sc.normalizeParams(e.type, Object.assign({}, e.p, { points: l })); const has = new Set(signalsOf(e).map((s) => s.key)); for (const k of Object.keys(e.io)) if (!has.has(k)) delete e.io[k]; if (added) assign([e]); }); renderSide();
}
function panePoints(p, e, run, live) {
  const L = POINT_LIMITS, set = (fn, added) => setPoints(e, fn, added); p.append(h('h4', {}, 'Betanított pontok'));
  e.p.points.forEach((q, i) => {
    const num = (k, label, lim, step, min = -lim) => h('label', {}, label, h('input', { type: 'number', 'data-k': k, min, max: lim, step, value: k === 'h' ? level(e.p, q) : q[k], onchange: (ev) => set((l) => { const v = ev.target.value; if (k === 'h' && (v === '' || +v === e.p.h)) delete l[i].h; else l[i][k] = v; }) })), on = A.teach && A.teach.id === e.id && A.teach.n === q.n, bad = why(e.p, q), st = h('span', { class: 'dim', 'data-at': q.n });
    p.append(h('div', { class: 'part', 'data-point': q.n }, h('div', { class: 'ph' }, h('b', {}, q.n + '.'), h('input', { 'data-k': 'name', 'aria-label': `${q.n}. pont neve`, value: q.name, maxlength: 24, onchange: (ev) => set((l) => { l[i].name = ev.target.value; }) }),
      h('button', { class: 'del', title: 'Pont törlése', 'aria-label': `${q.name} törlése`, disabled: run || e.p.points.length < 2, onclick: () => set((l) => l.splice(i, 1)) }, '✕')),
      h('div', { class: 'pg two' }, num('x', 'Előre (X)', L.pos, 0.5), num('z', 'Oldalra (Z)', L.pos, 0.5), num('h', 'Magasság', MAX_LEVEL, 1, 0), num('rot', 'Forgatás (°)', 180, 1)),
      W && W.on ? null : h('div', { class: 'row' }, h('button', { 'data-teach': q.n, class: on ? 'pri' : '', title: 'Kattints a képen a darabra vagy a helyre, ahová a robot álljon', onclick: () => { A.teach = on ? null : { id: e.id, n: q.n }; renderSide(); } }, on ? 'Kattints a helyére a képen (Esc: mégse)' : 'Betanítás a képen')), bad ? h('span', { class: 'bad' }, 'Nem érhető el: ' + bad + '.') : null, st));
    const f = () => { st.textContent = A.sim && A.sim.value(e.id + '.Ott' + q.n) ? 'A robot most itt áll.' : ''; }; f(); live.push(f);
  });
  p.append(h('div', { class: 'row' }, h('button', { id: 'point-add', disabled: run || e.p.points.length >= L.count, onclick: () => set((l) => { const used = new Set(l.map((c) => c.n)); let n = 1; while (used.has(n)) n++; l.push({ n, x: e.p.reach * 10, z: 0 }); }, true) }, '+ Új pont')),
    h('p', {}, 'Az X és a Z az oszlop közepétől mért távolság voxelben (16 voxel = 1 cella). A magasság a pont alatti felületé a padlótól mérve, például a szalag munkamagassága: a robot legfeljebb idáig ereszkedik, és a legmagasabb pont fölött is átviszi a darabot. Húzáskor nem változik. A pontok a képen is húzhatók, futó gépnél is: a megállt darab közelében a közepére ugranak. Húzás közben R: forgatás 15 fokkal.'));
  const er = h('p', { class: 'bad', id: 'robot-err' }), f = () => { const s = A.sim && A.sim.byId.get(e.id); er.textContent = s && s.err || ''; }; f(); live.push(f); p.append(er);
}
const dropPoint = (id, n) => { const e = elem(id); if (A.sim || e.p.points.length < 2) toast(A.sim ? 'Pontot törölni álló gépnél lehet.' : 'Az utolsó pont nem törölhető.', 'warn'); else setPoints(e, (l) => l.splice(l.findIndex((q) => q.n === n), 1)); };
// kattintás a képen betanítás közben; darabnál a darab közepe számít
function teach(hit) {
  const t = A.teach, e = t && elem(t.id); A.teach = null; if (!e || !hit) { renderSide(); return; }
  setPoints(e, (l) => { const q = l.find((o) => o.n === t.n); if (q) Object.assign(q, toLocal(e, hit.part ? hit.part.pos : hit.point)); });
}
// a Studio címe: a webes változatnál (gyar/ alatt) és az asztali alkalmazásban ismert, különálló fájlnál nem
const studioUrl = () => (/\/gyar\/(index\.html)?$/.test(location.pathname) ? '../' : /\/gyar\.html$/.test(location.pathname) ? 'index.html' : null);
// PLC típusa: ezzel készül a gép projektje, és a jelenethez csatolt program is erre vált
function setCpu(cpu) {
  let sol = null; A.scene.cpu = cpu;
  if (cpu !== 'auto' && A.scene.plc) { try { sol = Sc.withCpu(A.scene.plc, cpu, Sc.usedAddrs(A.scene)); } catch (e) { toast(e.message, 'err', 6000); } }
  if (sol) { loadPlc(sol.sol, sol.plc.id, A.scene.plc.file, true); A.plcFile = null; if (A.sim) A.sim.rewire(); }
  touched();
}
const cpuField = () => h('label', { class: 'f wide' }, 'A gép PLC-jének típusa', h('select', { id: 'sc-cpu', onchange: (e) => setCpu(e.target.value) }, Sc.CPUS.map(([k, l]) => h('option', { value: k, selected: k === A.scene.cpu }, l))));
// kevés a PLC be- vagy kimenete: egy gombbal szimulált, bővíthető PLC lesz belőle
// a Studio megnyitása: az asztali alkalmazásban a telepített Studio indul, a weben a mellette lévő lap
const DESK = window.taltosGyarDesktop || null;
const studioHint = DESK ? 'Nem találok futó Studiót. Indítsd el a TaltosPLC Studiót ezen a gépen (0.30.0-s vagy újabb asztali változat kell).' : 'Nem találok nyitott Studiót. Nyisd meg ugyanebben a böngészőben, egy másik ablakban.';
const openStudio = DESK ? async () => { if (!await DESK.openStudio()) toast('A TaltosPLC Studio nincs telepítve ezen a gépen, megnyitom a letöltési oldalát.', '', 7000); } : studioUrl() ? () => window.open(studioUrl(), '_blank', 'noopener') : null;
const growHint = (pins, addrs, grow) => { const m = Sc.missingPins(addrs, pins); return m.length ? [h('ul', { class: 'errs' }, h('li', { class: 'w' }, `${m.length} használt cím nincs meg ezen a PLC-n: ${m.slice(0, 4).join(', ')}${m.length > 4 ? ' …' : ''}`)), h('div', { class: 'row' }, h('button', { id: 'plc-grow', class: 'pri', title: 'Fiktív, szimulált PLC legfeljebb 512 bemenettel és 512 kimenettel. A program megmarad.', onclick: () => grow(m) }, 'Bővítés szimulált PLC-re (Táltos SIM)'))] : []; };
function paneStudio(p) {
  const all = link.list(), c = link.cur;
  p.append(h('h2', {}, 'Élő kapcsolat a Studióval'), h('p', {}, 'A PLC-programot a TaltosPLC Studio szimulátora vagy a Studióhoz USB-n kapcsolt valódi PLC futtatja. A Gyár folyamatosan küldi az érzékelők jeleit, és fogadja a kimeneteket, közben a Studióban megy a megfigyelés.'));
  if (!c) {
    const st = [...link.studios.values()];
    p.append(h('ul', { class: 'errs' }, h('li', { class: 'w' }, st.length ? 'A Studio nyitva van, de nincs benne PLC.' : studioHint)),
      h('div', { class: 'row' }, st.length ? h('button', { id: 'st-project', class: 'pri', onclick: () => sendProject(st[0].sid) }, 'A gép projektjének megnyitása a Studióban') : openStudio ? h('button', { id: 'st-open', class: 'pri', onclick: openStudio }, 'Studio megnyitása') : null), cpuField());
    return;
  }
  const key = (x) => x.sid + '|' + x.plc.id;
  p.append(h('div', { class: 'stat' }, h('span', {}, 'Projekt'), h('span', {}, c.project), h('span', {}, 'PLC'),
    all.length > 1 ? h('select', { id: 'st-plc', onchange: (e) => { const [sid, id] = e.target.value.split('|'); link.choose(sid, id); A.scene.studio = { id: link.cur.plc.id, name: link.cur.plc.name }; autosave(); } }, all.map((x) => h('option', { value: key(x), selected: key(x) === key(c) }, `${x.plc.name} (${x.project})`))) : h('span', {}, c.plc.name),
    h('span', {}, 'Típus'), h('span', { id: 'st-cpu' }, Sc.cpuName(c.plc.cpu) || '–'), h('span', {}, 'Állapot'), h('span', { class: 'st ' + (link.online ? link.state : '') }, link.online ? link.state : 'nincs kapcsolat'), h('span', {}, 'Futtatja'), h('span', { id: 'st-driver' }, driverName(link))));
  const w = linkHint(link);
  if (w) p.append(h('ul', { class: 'errs' }, h('li', { class: link.state === 'HIBA' ? '' : 'w' }, w)));
  p.append(...growHint(link.pins, Sc.usedAddrs(A.scene), (m) => link.grow(m)));
  const miss = Sc.ioList(A.scene).filter((r) => { const a = r.addr && Sc.bitAddr(r.addr, r.sig.dir); return a && !link.tagAt.has(a.text); }).length;
  p.append(h('div', { class: 'row' },
    h('button', { id: 'st-tags', class: miss ? 'pri' : '', disabled: !miss, onclick: sendTags }, miss ? `${miss} jel felvétele PLC-változóként` : 'Minden címzett jelnek van PLC-változója'),
    h('button', { id: 'st-names', title: 'Az üres című jelek az azonos nevű (Elem_Jel) PLC-változó címét kapják', onclick: () => { let n = 0; change(() => { n = Sc.assignByName(A.scene, c.plc.tags); }); if (A.sim) A.sim.rewire(); toast(n ? `${n} jel kapott címet a változók nevéből.` : 'Nincs üres című jel, amelyhez azonos nevű változó tartozna.'); } }, 'Címek a változónevekből'),
    h('button', { id: 'st-project', onclick: () => sendProject(c.sid) }, 'A gép projektjének megnyitása a Studióban')));
  p.append(cpuField(), h('p', {}, A.scene.plc ? 'A jelenethez tartozik kész program: a „megnyitása a Studióban” gombbal átadhatod, és ott szerkesztheted tovább.' : 'A „megnyitása a Studióban” új projektet készít, amelyben a gép jelei már PLC-változók.'));
}
function panePlc(p) {
  if (A.scene.mode === 'studio') { paneStudio(p); return; }
  const c = A.plc;
  p.append(h('h2', {}, 'Beépített PLC'), h('p', {}, 'Studio nélkül futtatja a jelenetbe mentett programot. Programíráshoz és megfigyeléshez válaszd fent a „Studio (élő)” módot.'));
  if (c) {
    const plcs = c.sol.devices.filter((x) => x.type === 'plc');
    p.append(h('div', { class: 'stat' }, h('span', {}, 'Projekt'), h('span', {}, A.scene.plc.file || c.sol.name), h('span', {}, 'PLC'), plcs.length > 1 ? h('select', { onchange: (e) => { loadPlc(A.scene.plc.sol, e.target.value, A.scene.plc.file); touched(); } }, plcs.map((x) => h('option', { value: x.id, selected: x.id === c.plc.id }, x.device.name))) : h('span', {}, c.plc.device.name), h('span', {}, 'Típus'), h('span', { id: 'plc-cpu' }, Sc.cpuName(c.plc.device.cpu || c.plc.device.profile)), h('span', {}, 'Állapot'), h('span', { class: 'st ' + c.state }, c.state)));
    if (c.fault) p.append(h('ul', { class: 'errs' }, h('li', {}, c.fault)));
    p.append(...growHint(c.pins, Sc.usedAddrs(A.scene), () => setCpu('taltos-sim')));
    if (c.errors.length) p.append(h('h4', {}, 'Fordítási hibák'), h('ul', { class: 'errs' }, c.errors.slice(0, 30).map((m) => h('li', {}, m))));
    p.append(h('p', {}, A.plcFile ? 'A fájlt figyelem: amikor a Studióban mented, a program itt magától frissül.' : 'A program a jelenettel együtt mentődik.'));
    if (A.sim && A.scene.mode === 'plc') p.append(h('div', { class: 'row' }, c.state === 'RUN' ? h('button', { onclick: () => { c.stop(); render(); } }, 'STOP') : h('button', { class: 'go', disabled: !c.vm, onclick: () => { c.run(A.sim.ms); render(); } }, 'RUN')));
  }
  p.append(h('div', { class: 'row' }, h('button', { id: 'plc-open', class: c ? '' : 'pri', onclick: openPlc }, 'PLC-projekt megnyitása (.taltos)…'), h('button', { id: 'plc-export', onclick: exportPlc }, 'PLC-projekt mentése a Studióhoz…'),
    c ? h('button', { onclick: () => { stopSim(); A.plc = null; A.plcFile = null; A.scene.plc = null; A.scene.mode = 'kezi'; touched(); } }, 'PLC leválasztása') : null));
  p.append(cpuField(), h('p', {}, 'A mentett projektben a gép jelei kész PLC-változóként szerepelnek a kiosztott címekkel. Meglévő program mellé csak a hiányzó változók kerülnek be.'));
}

// ---------------- Rajzolás: I/O-tábla ----------------
let ioRefs = [];
function paint(el, key) { const v = A.sim ? A.sim.value(key) : 0; el.className = 'val' + (v ? ' v1' : '') + (A.sim && A.sim.force.has(key) ? ' force' : ''); if (el.textContent !== String(v)) el.textContent = String(v); }
function renderIo() {
  if (A.mester) { ioRefs = []; M.F.renderIo(); return; }
  const S = src(), list = Sc.ioList(A.scene), bad = Sc.ioProblems(A.scene, S && S.pins), keep = $('#io .tbl') ? $('#io .tbl').scrollTop : 0, run = !!A.sim, kezi = A.scene.mode === 'kezi';
  ioRefs = [];
  const rows = list.map((r) => {
    const a = r.addr && Sc.bitAddr(r.addr, r.sig.dir), tag = a && S && S.tagAt.get(a.text), Qk = r.sig.dir === 'Q' && kezi && run;
    const val = h(Qk ? 'button' : 'span', { class: 'val', 'data-val': r.key, title: Qk ? 'Kattintásra vált' : '', onclick: Qk ? () => { A.sim.manual.set(r.key, A.sim.manual.get(r.key) ? 0 : 1); paint(val, r.key); } : () => {} });
    paint(val, r.key); ioRefs.push([val, r.key]);
    const f = A.sim && A.sim.force.has(r.key) ? String(A.sim.force.get(r.key)) : '';
    return h('tr', { class: A.sel.includes(r.elem.id) ? 'sel' : '', 'data-io': r.tag, onclick: (e) => { if (!/INPUT|SELECT|BUTTON/.test(e.target.tagName)) select([r.elem.id]); } },
      h('td', {}, r.elem.name), h('td', { title: r.sig.hint || '' }, r.sig.label), h('td', {}, r.sig.dir === 'I' ? 'Bemenet' : 'Kimenet'),
      h('td', {}, h('input', { class: 'addr' + (bad.has(r.key) ? ' bad' : ''), 'aria-label': `${r.elem.name} ${r.sig.label} címe`, value: r.addr, list: 'dl-' + r.sig.dir, placeholder: '—', onchange: (e) => { const v = e.target.value.trim(), n = v && Sc.bitAddr(v, r.sig.dir); change(() => { if (v) r.elem.io[r.sig.key] = n ? n.text : v; else delete r.elem.io[r.sig.key]; }); if (A.sim) A.sim.rewire(); } })),
      h('td', {}, tag || (a && S ? '(nincs változója)' : '')), h('td', {}, val),
      h('td', {}, h('select', { 'aria-label': 'Kényszer', disabled: !run, onchange: (e) => { if (e.target.value === '') A.sim.force.delete(r.key); else A.sim.force.set(r.key, +e.target.value); } }, [['', '–'], ['0', '0'], ['1', '1']].map(([v, l]) => h('option', { value: v, selected: v === f }, l)))),
      h('td', { class: 'msg' }, bad.get(r.key) || ''));
  });
  const dl = (dir) => { const o = new Map(); if (S) for (const t of S.pinList) if (t[1] === dir) o.set(t, ''); if (S) for (const [t, n] of S.tagAt) if (new RegExp(`^%${dir}\\d+\\.\\d$`).test(t)) o.set(t, n); return h('datalist', { id: 'dl-' + dir }, [...o].map(([t, n]) => h('option', { value: t }, n))); };
  $('#io').className = A.ioOpen ? '' : 'closed';
  $('#io').replaceChildren(h('div', { class: 'bar' }, h('button', { 'aria-expanded': String(A.ioOpen), onclick: () => { A.ioOpen = !A.ioOpen; renderIo(); view.resize(); } }, A.ioOpen ? '▾' : '▸', ' ', h('b', {}, 'I/O-tábla')), h('span', { class: 'dim' }, `${list.filter((r) => r.sig.dir === 'I' && r.addr).length} bemenet, ${list.filter((r) => r.sig.dir === 'Q' && r.addr).length} kimenet címezve` + (bad.size ? `, ${bad.size} hiba` : '')), h('span', { class: 'sp' }),
    run && kezi ? h('span', { class: 'dim' }, 'Kézi vezérlés: a kimenetek értékére kattintva kapcsolsz.') : null,
    h('button', { id: 'io-free', title: 'A cím nélküli fő jelek az első szabad címet kapják; a meglévők nem változnak', onclick: () => { let n = 0; change(() => { n = Sc.assignFree(A.scene, A.scene.elems, pinList()); }); if (A.sim) A.sim.rewire(); toast(n ? `${n} jel kapott címet.` : 'Minden fő jelnek van címe.'); } }, 'Szabad címek kiosztása')),
    h('div', { class: 'tbl' }, list.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Elem', 'Jel', 'Irány', 'Cím', 'PLC-változó', 'Érték', 'Kényszer', ''].map((x) => h('th', {}, x)))), h('tbody', {}, rows)) : h('p', { style: 'padding:0 12px;color:var(--dim)' }, 'Még nincs jeladó vagy beavatkozó a jelenetben.')), dl('I'), dl('Q'));
  const t = $('#io .tbl'); if (t) t.scrollTop = keep;
}
function render() {
  if (!view || A.world !== 'gyar' || A.mester && !A.scene.panel) return;
  if (W.on) { view.grid.visible = !A.sim; renderSide(); return; }      // séta közben a panelek rejtve vannak, kilépéskor frissülnek
  renderTop(); renderCat(); renderSide(); renderIo();
  view.grid.visible = !A.sim; $('#stage').className = A.place ? 'place' : '';
  $('#hint').textContent = A.place ? ELEMENTS[A.place.type].tip || `${ELEMENTS[A.place.type].name}: kattints a helyére. R: forgatás, Shift + kattintás: több egymás után, Esc: mégse` : '';
  document.title = (A.dirty ? '* ' : '') + A.scene.name + (A.mester ? ' – Mester mód' : '') + ' – Táltos Gyár';
}

// ---------------- Feliratok ----------------
const labelEls = new Map();
function updateLabels() {
  const host = $('#labels'), seen = new Set(), pos = [];
  if (A.labels && !W.on) for (const e of A.scene.elems) {
    const sg = signalsOf(e); if (!sg.length && !A.sel.includes(e.id)) continue;
    const p = view.labelPos(e.id); if (!p) continue; seen.add(e.id);
    let l = labelEls.get(e.id);
    const html = e.name + '|' + sg.map((s) => (e.io[s.key] || '') + ':' + (A.sim ? A.sim.value(e.id + '.' + s.key) : 0)).join('|');
    if (!l) { l = { el: h('div'), html: '' }; labelEls.set(e.id, l); host.append(l.el); }
    if (l.html !== html) { l.html = html; l.el.replaceChildren(e.name, ...sg.filter((s) => e.io[s.key]).map((s) => h('i', { class: A.sim && A.sim.value(e.id + '.' + s.key) ? 'v1' : '' }, e.io[s.key])));
      l.w = l.el.offsetWidth; }
    pos.push({ l, x: p.x, y: p.y });
  }
  // egymást takaró feliratok: a hátrébb lévő feljebb csúszik
  pos.sort((a, b) => b.y - a.y);
  pos.forEach((a, i) => {
    for (let k = 0, again = true; again && k < 12; k++) { again = false; for (let j = 0; j < i; j++) { const b = pos[j]; if (Math.abs(a.x - b.x) < (a.l.w + b.l.w) / 2 + 3 && Math.abs(a.y - b.y) < 22) { a.y = b.y - 22; again = true; } } }
    a.l.el.style.left = a.x.toFixed(1) + 'px'; a.l.el.style.top = a.y.toFixed(1) + 'px';
  });
  for (const [id, l] of labelEls) if (!seen.has(id)) { l.el.remove(); labelEls.delete(id); }
}
let last = 0, liveAt = 0, manualClock = false;
function draw(dt) {
  if (A.world === 'fal') { F.draw(dt); return; }
  if (W.on) W.step(dt || 0); else flyStep(dt || 0);
  view.update(A.sim, A.playing ? Math.min(1, A.acc / DT) : 1, A.scene.mode === 'studio' ? (link.online ? link.state : '') : A.plc && A.scene.mode === 'plc' ? A.plc.state : '');
  if (A.mester && A.scene.panel && M.F.view) M.draw(dt || 0);
  view.render(); updateLabels(); ear.play(snd, A.sim, A.playing && !document.hidden, view.hears);
}
function refreshLive() { if (A.world === 'fal') { F.refresh(); return; } for (const [el, k] of ioRefs) paint(el, k); for (const f of live) f(); if (A.mester) { M.F.refresh(); return; } const s = $('#plc-st'); if (s && A.scene.mode === 'plc' && A.plc && s.textContent !== A.plc.state) render(); }
// a gép valós időben halad: látható lapon a képkocka, élő kapcsolatnál és a háttérben a külön szálon futó óra hajtja
function pump(t) {
  const dt = Math.min(0.1, (t - last) / 1000); last = t;
  if (A.world === 'fal') { F.pump(dt, t); return; }
  if (!A.mester) pumpHmi(t); else { M.idle(); M.F.pumpHmi(t); }
  if (A.sim && A.playing) { A.acc += dt * A.speed; const n = Math.floor(A.acc / DT + 1e-9); if (n > 0) { const t0 = performance.now(); let k = 0; for (; k < n; k++) { advance(DT); if (performance.now() - t0 > 40) break; } A.acc = k < n ? 0 : A.acc - n * DT; } }
}
let lastT = 0;
function frame(t) {
  if (!manualClock) requestAnimationFrame(frame); else return;
  // a mozgás a képernyő óráját követi, nem a rajzolás indulásának pillanatát: így egyenletes
  const ms = t - lastT; lastT = t;
  pump(performance.now());
  if (t - liveAt > 80) { liveAt = t; refreshLive(); }
  if (A.world === 'fal') F.tune(ms); draw(Math.max(0, Math.min(0.05, ms / 1000)));
}

async function main() {
  try { view = new View($('#stage')); } catch (e) { $('#stage').append(h('p', { style: 'padding:24px' }, 'A 3D-megjelenítés (WebGL) nem indult el. Kapcsold be a böngésző hardveres gyorsítását, vagy próbáld Chrome-ban vagy Edge-ben.')); console.error(e); return; }
  await RAPIER.init();
  view.hmi = A.hmi; view.startControls();
  const falEnv = { h, toast, modal, link, $, renderer: view.r, openFile, saveFile, safe, parse, studioHint, openStudio, growHint, paneHmi, logo, worlds, snd };
  const menv = { A, view, h, $, toast, snd, cancelPlace, dragging: () => false, walk: () => W, grab: () => G, fal: falEnv, hall: { touched, push, autosave, render, renderSide, renderCat, select, change, paint, free: (id, fn) => tryChange([id], fn) } };
  M = createMesterUi(menv); M.env = menv; M.problems = () => M.F.problemList();
  // húzás közben a tulajdonságlap számai is követik a pontot
  const moved = (e, q) => { for (const k of ['x', 'z', 'rot']) { const i = $(`#side [data-point="${q.n}"] [data-k=${k}]`); if (i && A.sel.includes(e.id)) i.value = q[k]; } };
  G = A.grab = createGrab({ A, view, wall: (o) => (A.mester ? M.dragWall(o) : null), riders: (ids) => (A.mester ? M.riders(ids) : []), settle: (ids) => { if (A.mester) M.settle(ids); }, hold: (ids) => { if (A.mester) M.hold(ids); }, turn: (e, k) => !!A.mester && M.turnMount(e, k), spot: (e, x, z) => (A.mester ? M.spot(e, x, z) : null), lift: (e, o) => (A.mester ? M.lift(e, o) : null), snap, touched, toast, moved, idle: () => { if (!W.on) renderSide(); } }); bindMouse();
  W = A.walk = createWalk({ A, view, h, $, toast, render: () => render(), pane: paneElem, tune: tunePlace, grab: G, cards, startPlace, stop: stopSim, dropPoint, movePlace, putPlace, cancelPlace, rotate, audio: () => snd.unlock() });
  thumbs = view.thumbs(Object.keys(ELEMENTS).map((t) => [t, Object.assign(defaultParams(t), t === 'szalag' || t === 'gorgos' ? { len: 2 } : t === 'lejto' ? { len: 2, h: 8, rise: 12 } : t === 'emelo' ? { up: 20, h: 8 } : {})]));
  bindKeys();
  F = A.fal = createFal({ ...falEnv, resize: () => { view.resize(); if (F) F.resize(); }, scale: (k) => { view.scale = k; } });
  const seen = new ResizeObserver((e) => { const b = e[0].devicePixelContentBoxSize; view.box = b ? [b[0].inlineSize, b[0].blockSize] : null; view.resize(); F.resize(); draw(); });
  try { seen.observe($('#stage'), { box: 'device-pixel-content-box' }); } catch (e) { seen.observe($('#stage')); }
  let s = null; try { s = JSON.parse(localStorage.getItem(AUTOSAVE) || 'null'); } catch (e) { void e; }
  try { loadScene(s && s.elems && s.elems.length ? s : EXAMPLES[0].make()); } catch (e) { loadScene(EXAMPLES[0].make()); }
  let w = ''; try { w = localStorage.getItem(WORLD); } catch (e) { void e; } if (w === 'fal' && !location.hash || location.hash === '#gyakorlofal') setWorld('fal'); else if (w === 'mester' && !location.hash || location.hash === '#mester') setWorld('mester');
  document.addEventListener('click', () => { const m = $('.menu > div'); if (m) m.remove(); });
  window.addEventListener('beforeunload', (e) => { if (A.dirty || F.dirty || Object.values(stash).some((s) => s.dirty)) e.preventDefault(); });
  // a böngésző a háttérlapok időzítőit lelassítja, a munkaszálét nem
  const tick = () => { if (manualClock) return; const fal = A.world === 'fal'; if (document.hidden || (fal ? F.doc : A.scene).mode === 'studio') pump(performance.now()); link.beat(fal ? F.live() : A.mester ? M.live() : !!A.sim); };
  try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 10)'], { type: 'text/javascript' }))); w.onmessage = tick; } catch (e) { setInterval(tick, 10); }
  window.addEventListener('pagehide', () => link.send({ t: 'bye' }));
  setInterval(watchPlc, 1500);
  window.TaltosGyar = { A, mester: M, walk: W, snd, ear, view, fal: F, setWorld, setMode, overlaps, loadScene, loadPlc, play, pause, stopSim, advance, draw, refreshLive, select, exportProject: () => Sc.exportProject(A.scene), touched, pumpHmi, freeze: (v) => { manualClock = v; if (!v) requestAnimationFrame(frame); } };
  if (DESK) DESK.onOpenFile(openDesktopFile);
  requestAnimationFrame((t) => { last = performance.now(); frame(t); });
}
main();
