// Gyakorlófal – felület: séta és célkereszt, szerelés, kezelés, tulajdonságok, ellenőrzés, PLC
import CORE from '../../../app/src/core.js';
import { PARTS, CATS, scaleOf, sizeOf, defaults, contactKind } from './parts.js';
import * as Mo from './model.js';
import { WallSim, DT, strokeRange } from './sim.js';
import { WallPlc } from './plc.js';
import { ROOM, roomParams } from './room.js';
import { Ropes } from './rope.js';
import { pick } from './pick.js';
import { background, clipsIn, dragDuct, drafting, settleStep, unloop, unsettled } from './duct.js';
import { FalView, BASE, PAL } from './view.js';
import { EXAMPLES } from './examples.js';
import { openWiring } from './wiring.js';
import { HmiSet, NO_PLC, hmiOptions } from '../hmi.js';
import { bitAddr, cpuName } from '../scene.js';
import { linkHint, driverName } from '../studio.js';

const AUTOSAVE = 'taltosgyar.fal.v1', AMPS = 'taltosgyar.fal.aram.v1', COLORS = ['#3f86d8', '#22272b', '#d23a30', '#2f62c8', '#37a551', '#e58a1c', '#e0b51c', '#8a5fc7', '#7a4a26', '#e8e6de'];
const fmt = (v, n = 1) => v.toFixed(n).replace('.', ','), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// env.host: Mester módban ugyanez a kezelés a csarnok gépszekrényén és a gépek csatlakozóin él; a kamera, a járás, a visszavonás és a panelek a csarnokéi (mester/ui.js)
export function createFal(env) {
  const H = env.host || null, PROJ = (env.host ? 'A gép' : 'A fal') + ' projektjének megnyitása a Studióban', TITLE = H ? 'Mester mód' : 'Gyakorlófal';
  const { h, toast, modal, link, $, snd } = env, audio = () => snd.unlock(), noise = (k, v) => snd.hit(k, v), canvas = env.renderer.domElement;
  const F = { on: false, doc: Mo.createDoc(), sim: null, ropes: new Ropes(), plc: null, sel: null, place: null, wire: null, held: null, aim: null, walk: false, mouse: false, zoom: false, duck: false, ptr: { x: 0, y: 0, in: false }, keys: new Set(), undo: [], redo: [], dirty: false, file: null, tab: 'elem', ioTab: 'hiba', hmi: new HmiSet(), ioOpen: true, show: true, amps: true, pop: null, fps: false,
    me: { x: 0, y: 1.62, z: 2.6, yaw: 0, pitch: -0.05, vy: 0, fov: 58 } };
  let V = null, thumbs = {}, live = [], acc = 0, saveT = 0, probAt = 0, probKey = '', fails = 0, outAt = -1e9, wheelAt = null;
  const item = (id) => Mo.itemOf(F.doc, id), mine = (id) => F.doc.items.find((i) => i.id === id), cable = (id) => F.doc.cables.find((c) => c.id === id);

  // ---------------- dokumentum, visszavonás ----------------
  const snap = () => H ? H.snap() : JSON.stringify({ name: F.doc.name, room: F.doc.room, items: F.doc.items.map((i) => Object.assign({}, i, { sw: undefined })), cables: F.doc.cables });
  function restore(s) { if (H) { H.restore(s); return; } const o = JSON.parse(s), sw = new Map(F.doc.items.map((i) => [i.id, i.sw])); F.doc.name = o.name; F.doc.room = o.room; F.doc.items = o.items.map((i) => Object.assign(i, { sw: sw.get(i.id) || {} })); F.doc.cables = o.cables; }
  function touched() { if (H) { H.touched(); return; } F.dirty = true; dropSel(); F.sim.rebuild(); V.sync(F.doc); syncRopes(); link.scene = TITLE + ': ' + F.doc.name; render(); autosave(); }
  // ami eltűnt a dokumentumból, arra semmi sem mutathat tovább: a célkereszt, a kézben lévő kábel és a kijelölés is elengedi
  function dropSel() {
    const lost = (a) => a && (a.k === 'port' ? !Mo.itemOf(F.doc, a.ref[0]) : a.id && !Mo.itemOf(F.doc, a.id) && !cable(a.id));
    if (lost(F.sel)) F.sel = null; if (lost(F.aim)) F.aim = null; if (lost(F.held)) F.held = null; if (F.wire && !Mo.itemOf(F.doc, F.wire.ref[0])) F.wire = null;
  }
  function push(before) { if (H) return H.push(before); if (before === snap()) return false; F.undo.push(before); if (F.undo.length > 100) F.undo.shift(); F.redo = []; return true; }
  function change(fn) { const s = snap(); fn(); if (push(s)) touched(); }
  // módosítás, amely nem hozhat létre átfedést
  function tryChange(ids, fn) { const s = snap(), had = Mo.clashAll(F.doc, ids); fn(); Mo.settle(F.doc); const c = Mo.clashAll(F.doc, ids); if (c && !had) { restore(s); toast(`Nem fér el: ${c[0]} és ${c[1]} egymásba lógna.`, 'warn'); render(); return false; } if (push(s)) touched(); return true; }
  function setParams(it, p) {
    let miss = 0; const was = it.p.len, ok = tryChange([it.id], () => { if (PARTS[it.type].duct && p.len > it.p.len && !Mo.clash(F.doc, it)) miss = Mo.stretch(F.doc, it, p); else it.p = p; Mo.pruneCables(F.doc); });
    if (ok && miss) toast(it.p.len === was ? 'Egyik irányba sem nőhet tovább: mindkét vége akadályba ér.' : `Eddig fér el: ${it.p.len} mm, utána mindkét vége akadályba ér.`, 'warn', 3500);
  }
  function stepUndo(from, to) { cancel(); if (!from.length) return; to.push(snap()); restore(from.pop()); touched(); }
  const data = () => Object.assign({}, F.doc, { cam: [F.me.x, F.me.y, F.me.z, F.me.yaw, F.me.pitch].map((v) => Math.round(v * 1000) / 1000), saved: new Date().toISOString() });
  function autosave() { if (H) { H.saved(); return; } clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(AUTOSAVE, JSON.stringify(data())); } catch (e) { void e; } }, 400); }
  // a kézben lévő cső a szimulációban is ott lóg a csatlakozóján
  function hang() { const l = F.wire && F.wire.air ? F.wire.ref : null; if (String(F.sim.loose) !== String(l)) { F.sim.loose = l; F.sim.rebuild(); } }
  const syncRopes = (now) => { hang(); background(now !== true); drafting(!!F.held && !!F.held.moved); F.ropes.sync(F.doc, F.wire && { ref: F.wire.ref, to: F.wire.to, air: F.wire.air }); };
  // a nagy átrendezés (új csatorna sok vezetéknél) képkockánként, kis adagokban készül el, így nem áll meg a kép
  const arrange = () => { if (!F.held && unsettled() && settleStep(5)) syncRopes(); };
  function load(raw, file) {
    const d = Mo.normalizeDoc(raw); F.doc = d; F.undo = []; F.redo = []; F.sel = null; F.place = null; F.wire = null; F.held = null; F.file = file || null; F.plc = null; F.ropes = new Ropes(); F.sim = new WallSim(d);
    if (d.plc) loadPlc(d.plc.sol, d.plc.plcId, d.plc.file, true); F.sim.plc = ctl(); if (d.cam) [F.me.x, F.me.y, F.me.z, F.me.yaw, F.me.pitch] = d.cam; else home();
    V.setGhost(null); V.sync(d); syncRopes(true); F.ropes.recall(rested()); F.ropes.settle(150); keptAt = 0; F.dirty = false; if (F.on) wire(); render(); autosave();
  }
  // Mester mód: a gépszekrény dokumentuma a jelenettel együtt cserélődik; sync: a gép vagy a bekötés változása után
  // a megnyugodott kábelek alakja a böngészőben marad, a következő betöltéshez; ha mind megnyugodott, addig pedig 4 másodpercenként azoké, amelyek már igen; képkockák közti szünetben
  const RESTED = 'taltosgyar.kabelek.v1.' + (H ? 'mester' : 'fal'), rested = () => { try { return JSON.parse(localStorage.getItem(RESTED) || 'null'); } catch (e) { return null; } }; let keptAt = 0, kept = '';
  function keepRest(now) {
    const calm = F.ropes.calm; if (F.held || F.wire || (!calm && keptAt === -1)) { keptAt = now; return; } if (keptAt === -1) return; if (!keptAt) keptAt = now; if (now - keptAt < (calm ? 500 : 4000)) return; keptAt = calm ? -1 : now;
    const idle = window.requestIdleCallback || ((f) => setTimeout(f, 0)), R = F.ropes; idle(() => { if (F.held || R !== F.ropes) { keptAt = 0; return; } try { const t = JSON.stringify(R.rest()); if (t !== kept && t.length < 1e6) localStorage.setItem(RESTED, t); kept = t; } catch (e) { void e; } }, { timeout: 1500 });
  }
  function attach(d) { F.doc = d; F.sel = F.place = F.wire = F.held = F.aim = null; F.plc = null; F.ropes = new Ropes(); F.sim = new WallSim(d); if (d.plc) loadPlc(d.plc.sol, d.plc.plcId, d.plc.file, true); F.sim.plc = ctl(); V.setGhost(null); V.sync(d); syncRopes(true); F.ropes.recall(rested()); F.ropes.hush(); F.ropes.settle(400, 800); keptAt = 0; }
  function sync(keepSim) { dropSel(); if (!keepSim) F.sim.rebuild(); V.sync(F.doc); syncRopes(); if (F.pop) { if (mine(F.pop.id)) F.pop.sync(); else closePop(); } }
  const home = () => { const b = F.doc.items.length ? F.doc.items.map(Mo.bodyRect).reduce((a, r) => [Math.min(a[0], r[0]), Math.min(a[1], r[1]), Math.max(a[2], r[2]), Math.max(a[3], r[3])]) : [-900, 400, 900, 1300], a = V.cam.aspect || 1.6, t = Math.tan(29 * Math.PI / 180), z = clamp(Math.max((b[2] - b[0] + 300) / 2 / a, (b[3] - b[1] + 260) / 2) / 1000 / t, 0.9, 4.2), cy = (b[1] + b[3]) / 2000 + BASE; Object.assign(F.me, { x: (b[0] + b[2]) / 2000, y: 1.62, z, yaw: 0, pitch: Math.atan2(cy - 1.62, z), fov: 58, vy: 0 }); };
  async function confirmLose() { return !F.dirty || await modal('Nem mentett változások', h('p', {}, 'A gyakorlófal módosításai elvesznek. Folytatod?'), [{ label: 'Eldobom a változásokat', value: true }, { label: 'Mégse', value: false, cls: 'pri' }]); }
  async function open() { if (!await confirmLose()) return; const f = await env.openFile('.tfal', 'Gyakorlófal'); if (!f) return; try { load(env.parse(f.text), f.handle); toast('Megnyitva: ' + f.name); } catch (e) { toast(e.message, 'err', 6000); } }
  async function save(as) { const r = await env.saveFile(env.safe(F.doc.name) + '.tfal', JSON.stringify(data(), null, 1), '.tfal', 'Gyakorlófal', as ? null : F.file); if (r) { if (r !== true) F.file = r; F.dirty = false; renderTop(); toast('A gyakorlófal elmentve.'); } }

  // ---------------- vezérlő ----------------
  const ctl = () => (F.doc.mode === 'studio' ? link : F.plc);
  const tagAt = () => { const c = F.doc.mode === 'studio' ? (link.cur ? link : null) : F.plc; return c ? c.tagAt : null; };
  function loadPlc(sol, id, file, quiet) {
    let p; try { p = new WallPlc().load(sol, id); } catch (e) { toast('A PLC-projekt nem tölthető be: ' + e.message, 'err', 7000); return false; }
    F.plc = p; F.doc.plc = { sol, plcId: p.plc.id, file: file || '' }; if (p.errors.length) toast(`A PLC-programban ${p.errors.length} hiba van, így nem futtatható.`, 'err', 6000); else if (!quiet) toast(`${p.plc.device.name} betöltve.`); return true;
  }
  function wire() { link.end(); link.want = F.doc.studio; link.scene = TITLE + ': ' + F.doc.name; if (F.doc.mode === 'studio') link.start(); F.sim.plc = ctl(); }
  function setMode(m) { if (m === 'plc' && !F.plc) { F.tab = 'plc'; render(); toast('Előbb nyiss meg egy PLC-projektet (.taltos), vagy tölts be egy kész példát.', 'warn'); return; } F.doc.mode = m; if (m === 'studio') F.tab = 'plc'; if (F.plc) F.plc.power(false, F.sim.ms); wire(); F.dirty = true; render(); autosave(); }
  function sendProject(sid) { const x = Mo.exportWall(F.doc); F.doc.studio = { id: x.plc.id, name: x.plc.device.name }; link.want = F.doc.studio; link.send({ t: 'project', sid, sol: x.sol }); toast('A projekt átadva: a Studio ablakában erősítsd meg a megnyitást.', '', 6000); }
  const missing = () => { const t = tagAt(); return Mo.wallIo(F.doc).filter((r) => r.wired && r.name && !(t && t.has(r.addr))); };
  function sendTags() { const c = link.cur; if (c) link.send({ t: 'tags', sid: c.sid, plc: c.plc.id, tags: missing().map((r) => ({ name: r.name, addr: r.addr, comment: r.comment })) }); }

  // ---------------- HMI-panelek ----------------
  const hmiPlc = () => (F.doc.mode === 'studio' ? (!link.cur ? NO_PLC.studio : link.state === 'FOGLALT' ? NO_PLC.busy : link.online ? '' : 'Nincs kapcsolat a Studióval') : F.plc ? '' : NO_PLC.none);
  function pumpHmi(t) {
    const conn = new Map(), l = F.doc.items.filter((i) => i.type === 'hmi').concat(H ? H.hmis() : []); F.sim.hmiConn = conn;
    F.hmi.pump(t, l, ctl(), (it, x) => { const s = F.sim.st.get(it.id), c = x ? x.conn : ''; conn.set(it.id, c); return { power: !!(s && (s.el.P || s.el['P:X1'])), why: F.sim.hmiWhy(it, c) || hmiPlc() }; });
  }
  // ---------------- szerelés ----------------
  const only = (d) => d.max && !(H && d.many);      // több tápegység csak a Mester módban lehet
  function startPlace(type, src, drag) {
    const d = PARTS[type]; if (only(d) && F.doc.items.some((i) => i.type === type)) { toast(`${d.name}: ${H ? 'egy szekrényben' : 'egy falon'} csak egy lehet.`, 'warn'); return; }
    cancel(); const it = Mo.createItem(F.doc, type, 0, 0, src ? src.rot : 0, src ? src.p : defaults(type)); it.ok = false; if (src) Object.assign(it, Mo.cleanLabels(src)); F.place = it; F.sel = null; if (!drag && !F.mouse && !F.walk) lock(); render();
  }
  function cancel() {
    if (F.wire) { const w = F.wire; F.wire = null; if (w.before) { restore(w.before); touched(); } else syncRopes(); }
    if (F.held && F.held.k === 'touch') F.held.c.release(); if (F.held && F.held.k === 'op') F.held.st.press = {}; if (F.held && F.held.before) { restore(F.held.before); touched(); } F.held = null; if (F.place) { F.place = null; V.setGhost(null); render(); }
  }
  function putPlace(keep) {
    const g = F.place; if (!g || !g.vis) return; if (!g.ok) { toast(g.why, 'warn'); return; }
    const n = Object.assign({}, g); for (const k of ['ok', 'vis', 'why', 'note', 'want']) delete n[k];
    change(() => { F.doc.items.push(n); Mo.settle(F.doc); F.sel = { k: 'elem', id: n.id }; }); if (keep && !only(PARTS[g.type])) startPlace(g.type, g.want ? Object.assign({}, g, { p: Object.assign({}, g.p, { len: g.want }) }) : g); else { F.place = null; V.setGhost(null); render(); }
  }
  // a kétcsatornás aljzat adott csatornáján lévő kábel másik vége
  const farEnd = (a, ch) => { const c = Mo.cableOn(F.doc, a.ref, ch); if (!c) return ''; const o = Mo.sameRef(c.a, a.ref) ? c.b : c.a; return `${item(o[0]).name} ${o[1]}`; };
  function takePort(a) {      // csatlakozóra kattintás
    const air = a.port.kind === 'air', at = Mo.cablesAt(F.doc, a.ref);
    if (at.length >= ({ el: Infinity, bus: Mo.MAX_BUS }[a.port.kind] || 1)) return unplug(a, at[at.length - 1]);
    F.wire = { ref: a.ref, air, kind: a.port.kind, to: [a.x, a.y, a.z || 60], before: null, o: {} }; F.sel = null; syncRopes(); render();
  }
  function unplug(a, c) { const before = snap(), other = Mo.sameRef(c.a, a.ref) ? c.b : c.a; F.doc.cables = F.doc.cables.filter((x) => x !== c); F.wire = { ref: other, air: a.port.kind === 'air', kind: a.port.kind, to: [a.x, a.y, a.z || 60], before, o: { slack: c.slack, ...(c.kint === undefined ? {} : { kint: c.kint }), color: c.color, clips: other === c.b ? c.clips.slice().reverse() : c.clips, ...(c.swap ? { swap: true } : {}), ...Object.fromEntries([['way', c.way && (other === c.b ? c.way.slice().reverse() : c.way)], ['ga', other === c.b ? c.gb : c.ga]].filter((q) => q[1])) } }; touched(); }
  function plug(a) {
    const w = F.wire, e = Mo.canPlug(F.doc, w.ref, a.ref); if (Mo.sameRef(w.ref, a.ref)) { cancel(); return; } if (e) { toast(e, 'warn', 5000); return; }
    const before = w.before || snap(), c = Mo.connect(F.doc, w.ref, a.ref, w.o); F.wire = null; F.sel = { k: 'kabel', id: c.id }; const r = F.ropes.map.get('*'); if (r) { F.ropes.map.delete('*'); if (!H) { F.ropes.map.set(c.id, r); r.key = ''; } } push(before); touched(); noise('katt');
  }
  function del(t) {
    if (!t || !t.id) return; if (t.k === 'furat') return change(() => { delete cable(t.id)['g' + t.end]; }); if (t.k === 'bilincs') return change(() => { const c = cable(t.id); if (t.floor) c.way.splice(t.clip, 1); else c.clips.splice(t.clip, 1); }); if (t.k === 'kabel') return change(() => { F.doc.cables = F.doc.cables.filter((c) => c.id !== t.id); });
    if (t.k === 'port') { const c = Mo.cableOn(F.doc, t.ref); if (c) change(() => { F.doc.cables = F.doc.cables.filter((x) => x !== c); }); return; } if (mine(t.id)) change(() => Mo.removeItems(F.doc, [t.id]));
  }
  function rotate() { if (F.place) { F.place.rot = (F.place.rot + 3) % 4; return; } const t = target(); const it = t && mine(t.id); if (!it || PARTS[it.type].host) return; tryChange([it.id], () => { it.rot = (it.rot + 3) % 4; }); }
  const target = () => (F.walk && F.aim && F.aim.id ? F.aim : F.sel);
  // derékszögű nyomvonal, utána a csatornák körüli fölösleges hurkok is kikerülnek
  const comb = (ids) => { const n = Mo.tidy(F.doc, ids); for (const c of F.doc.cables) if (!ids || ids.includes(c.id)) unloop(F.doc, c); return n + (H ? H.neat(ids) : 0); };
  function neat(t) { if (!t || !cable(t.id)) { toast('Mutass egy csőre vagy vezetékre, vagy jelöld ki.', 'warn'); return; } const c = cable(t.id); if (c.way || c.clips.length) loosen([c.id]); else change(() => { if (!comb([c.id])) toast('Nem találtam szabad nyomvonalat.', 'warn'); }); }
  const tidyAll = () => change(() => comb());
  const loosen = (ids) => change(() => { for (const c of F.doc.cables) if (!ids || ids.includes(c.id)) { c.clips = []; delete c.way; delete c.kint; c.slack = Mo.isAir(F.doc, c) ? 14 : 22; } });
  const slackOf = (c, v, key = 'slack') => { c[key] = clamp(Math.round(v), 0, 100); F.dirty = true; if (H) H.routes([c.id]); syncRopes(); autosave(); };

  // ---------------- célzás és egér ----------------
  const ray = () => (F.walk ? V.rayAt(0, 0) : V.rayAt(F.ptr.x, F.ptr.y));
  // a kézben lévő kábel vége: a célzott csatlakozóban vagy a kézben
  function aimWire(a, w, o, d) { if (!F.wire) return; const p = a && a.k === 'port' && Mo.portPos(F.doc, a.ref, Mo.nextPlug(F.doc, a.ref)); if (p) { const b = Mo.sideOf(F.doc, a.ref), q = [p.x, p.y, p.z + (p.kind === 'air' || a.field ? 0 : 8)]; F.wire.to = b && b.out ? b.out(q) : q; } else if (H) F.wire.to = H.hand(o, d, a); else if (w) F.wire.to = [clamp(w.x, -Mo.W, Mo.W), clamp(w.y, -500, Mo.H + 500), 60]; F.ropes.drag(F.doc, F.wire); const r = F.ropes.map.get('*'), l = F.sim.leaks.find((x) => x.loose); if (r) r.want = l ? Math.min(1, l.p / 1.2) * (p ? 0.12 : 1) : 0; }
  function track() {
    const { o, d } = ray(); if (F.held && F.held.floor && F.held.moved) { dragFloor(F.held, H.floor(o, d)); return; }      // húzás közben nem kell tudni, mi van még a célkereszt alatt
    const inside = F.walk || (F.ptr.in && (F.mouse || F.place)) || F.held || F.wire, pal = inside && !F.wire && !F.held ? V.pickPal(o, d) : null, seen = pal || (inside ? pick(F.doc, F.ropes, o, d, F.wire ? { kind: F.wire.kind } : null) : null), a = F.aim = H ? H.reach(seen, F.place || F.held) : seen, w = a && a.wall; V.hotPal(pal ? pal.type : null);
    if (F.place) { const g = F.place; const b = w && (Mo.boardOf(F.doc, w.x) || null); g.vis = !!b && inside && (!H || !!a.over || !!a.board) && Math.abs(w.x - b.x0) < b.w / 2 + 300 && w.y > -300 && w.y < b.h + 300; if (g.vis) aimPlace(g, w); V.setGhost(g.vis ? g : null, !g.ok); }
    if (F.wire) aimWire(a, w, o, d);
    const g = F.held; if (g && g.k === 'touch' && a && a.uv && a.id === g.id) g.c.move(...a.uv);
    if (g && g.k === 'furat') { dragHole(g, o, d); return; }
    if (g && g.floor) dragFloor(g, H.floor(o, d)); else if (g && w && (g.k === 'elem' || g.k === 'kabel')) {
      if (!g.moved && Math.hypot(w.x - g.x0, w.y - g.y0) > (g.k === 'elem' ? 12 : 10)) { g.moved = true; g.before = snap(); if (g.k === 'kabel') hold(g); }
      if (g.moved && g.k === 'elem') moveItem(g, w); if (g.moved && g.k === 'kabel') { const c = cable(g.id), q = Mo.onBoard(F.doc, Math.round(w.x / 10) * 10, Math.round(w.y / 10) * 10); if (!q || (g.board && Mo.boardOf(F.doc, w.x) !== g.board)) return; const t = performance.now(); if (t < (g.next || 0)) { g.skip = q; return; } g.skip = null; pullTo(g, ...q); const ms = performance.now() - t; g.next = t + (ms > 5 ? ms * 3 : 0); }
    }
  }
  // kábelátvezető áthelyezése: a szekrény alján vagy valamelyik oldalán oda kerül, ahová a célkereszt mutat, szélében és mélységében is
  function dragHole(g, o, d) {
    const c = cable(g.id), b = c && Mo.sideOf(F.doc, c[g.end]); if (!b) return; const P = b.in ? b.in(o) : o, D = b.und ? b.und(d) : d, W = b.w / 2 + 20; let best = null;
    for (const [side, k, v] of [['alul', 1, b.inner], ['bal', 0, b.x0 - W], ['jobb', 0, b.x0 + W]]) {
      if (Math.abs(D[k]) < 1e-4) continue; const t = (v - P[k]) / D[k]; if (t <= 0) continue; const h = [0, 1, 2].map((i) => P[i] + D[i] * t), at = k ? h[0] - b.x0 : h[1], lo = k ? -b.w / 2 : b.inner, hi = k ? b.w / 2 : b.h, miss = Math.max(0, lo - at, at - hi) + Math.max(0, -h[2], h[2] - 360);
      if (!best || miss < best.miss - 1 || miss < best.miss + 1 && t < best.t) best = { side, at, z: h[2], miss, t };
    }
    if (!best || best.miss > 900) return; const f = (v) => Math.round(v / 5) * 5, q = [best.side, f(best.at), clamp(f(best.z), 12, 345)], key = String(q);
    if (!g.moved) { if (g.at0 === undefined) g.at0 = key; if (g.at0 === key) return; g.moved = true; g.before = snap(); F.sel = { k: 'kabel', id: g.id }; } if (g.last === key) return; g.last = key;
    F.doc.held = g.id + g.end; c['g' + g.end] = q; if (H) H.routes([g.id]); syncRopes();
  }
  // letéve a ténylegesen elfoglalt hely marad meg (foglalt helyről a legközelebbi szabadra ugrik)
  function dropHole(g) { const c = cable(g.id), h = c && F.doc.gland(c, g.end); if (h) c['g' + g.end] = [h.wall, Math.round(h.at), Math.round(h.z)]; delete F.doc.held; if (H) H.routes([g.id]); syncRopes(); }
  // a padlón futó kábel: a megfogott pontnál bilincs kerül rá, és oda megy, ahová húzod (cella)
  function dragFloor(g, p) {
    if (!p) return; if (!g.at) g.at = p; if (!g.moved && Math.hypot(p[0] - g.at[0], p[1] - g.at[1], (p[2] || 0) - (g.at[2] || 0)) > 0.06) { g.moved = true; g.before = snap(); if (g.clip === undefined) g.clip = H.bend(cable(g.id), g.node); F.sel = { k: 'kabel', id: g.id }; }
    if (g.moved) { const c = cable(g.id), q = p[3] ? p : [...p.slice(0, 2).map((v) => clamp(Math.round(v * 16) / 16, -19, 19)), ...(p[2] ? [p[2]] : [])], l = c.way[g.clip]; if (String(l) !== String(q)) { c.way[g.clip] = q; g.late = true; }
      // nagy gépnél a nyomvonalak számítása több képkockánként egyszer fut, hogy a kép közben sima maradjon
      const t = performance.now(); if (g.late && t > (g.next || 0)) { g.late = false; H.routes([g.id]); F.ropes.outside(F.doc); const ms = performance.now() - t; g.next = t + (ms > 4 ? ms * 4 : 0); } }
  }
  // Végálláskapcsoló, görgős szelep vagy érzékelő a kézben: a közeli henger lökete zöld mezővel, világosabban az a szakasz, ahol kapcsolna
  const NEAR = 260;
  function strokeHint() {
    const g = F.held && F.held.k === 'elem' && F.held.moved ? item(F.held.id) : F.place && F.place.vis ? F.place : null, d = g && PARTS[g.type]; if (!d || !(d.probe || d.host)) return null;
    let best = null;
    for (const c of F.doc.items) if (PARTS[c.type].cyl && (!d.host || c.id === g.host)) {
      const w = sizeOf(c.type, c.p).w / 2, [x, y] = Mo.toItem(c, g.x, g.y), a = d.host ? -w : w + 10, b = d.host ? w : w + 30 + c.p.stroke, e = Math.hypot(Math.max(0, a - x, x - b), Math.max(0, Math.abs(y) - 30)); if (e < NEAR && (!best || e < best.e)) best = { c, e, w };
    }
    if (!best) return null; const { c, w } = best, L = c.p.stroke, on = strokeRange(g, c), m = d.host ? [-L / 2 - 6, 6, 20] : [w + 10, 20, 30];      // a löket kezdete a hengeren, a bütyök / mágnes szélessége, fél magasság
    const mm = (v) => Math.round(v / 5) * 5, where = !on ? 'itt nem érzékeli' : on[0] === 0 && on[1] >= L ? 'a teljes löketen kapcsol' : on[0] === 0 ? 'behúzott végállásban kapcsol' : on[1] >= L - 1 ? 'kitolt végállásban kapcsol' : `útközben kapcsol, ${mm((on[0] + on[1]) / 2)} mm-nél`;
    return { c, x0: m[0], x1: m[0] + L + (d.host ? 12 : m[1]), hh: m[2], on: on && [m[0] + on[0], m[0] + on[1] + (d.host ? 12 : m[1])], text: `${c.name} lökete ${L} mm, ${where}` };
  }
  function aimPlace(g, w) {
    if (PARTS[g.type].host) {
      let best = null; for (const c of F.doc.items) if (PARTS[c.type].cyl) { const [x, y] = Mo.toItem(c, w.x, w.y), s = sizeOf(c.type, c.p), e = Math.max(0, Math.abs(x) - s.w / 2) + Math.abs(y); if (e < 110 && (!best || e < best.e)) best = { c, e, x }; }
      if (!best) { g.host = ''; g.x = w.x; g.y = w.y; g.rot = 0; g.ok = false; g.why = 'Ez az érzékelő munkahengerre pattintható: vidd egy henger fölé.'; return; }
      g.host = best.c.id; g.u = best.x; const l = F.doc.items; F.doc.items = l.concat(g); Mo.settle(F.doc); const e = Mo.clash(F.doc, g); F.doc.items = l; g.ok = !e; g.why = e ? `Itt nem fér el: ütközik ezzel: ${e}.` : ''; return;
    }
    const x = Math.round(w.x / Mo.SNAP) * Mo.SNAP, y = Math.round(w.y / Mo.SNAP) * Mo.SNAP; g.note = '';
    if (PARTS[g.type].duct) { g.want = g.want || g.p.len; const len = Mo.fitDuct(F.doc, g, x, y, g.want); g.ok = !!len; g.why = len ? '' : `Itt nem fér el: ütközik ezzel: ${Mo.clash(F.doc, g)}.`; if (len) g.note = `Hossz: ${len} mm${len < g.want ? ', ennyi fér ide' : ''}. `; return; }
    g.x = x; g.y = y; const e = Mo.clash(F.doc, g); g.ok = !e; g.why = e ? `Itt nem fér el: ütközik ezzel: ${e}.` : '';
  }
  // a vezetékcsatorna viszi magával a benne futó kábelek helyeit
  const ride = (g) => { const it = item(g.id); for (const q of g.ride) { const c = q.c.clips[q.i]; if (c) { c[0] = q.p[0] + it.x - g.ox; c[1] = q.p[1] + it.y - g.oy; } } };
  function moveItem(g, w) {
    if (!g.ride) g.ride = H ? clipsIn(F.doc, g.id).map((q) => ({ ...q, p: q.p.slice() })) : [];
    const it = item(g.id), old = [it.x, it.y, it.u]; if (PARTS[it.type].host) { const c = item(it.host); it.u = Mo.toItem(c, w.x, w.y)[0]; } else { it.x = Math.round((g.ox + w.x - g.x0) / Mo.SNAP) * Mo.SNAP; it.y = Math.round((g.oy + w.y - g.y0) / Mo.SNAP) * Mo.SNAP; }
    Mo.settle(F.doc); if (old[0] === it.x && old[1] === it.y) return; const t = Mo.torn(F.doc, it.id), c = Mo.clashAll(F.doc, [it.id]) || (t ? [it.name, '', 'Előbb húzd ki a szál vezetékeit: azok nem mehetnek át másik szekrénybe.'] : null); g.bad = c; if (!c) g.last = [it.x, it.y, it.u]; ride(g); V.sync(F.doc); syncRopes();
  }
  // új bilincs a megfogott ponton: a kábel pontjai közti sorrendben
  // a megfogott hely: hány bilincs van előtte, és melyik csatornamenetben, annak melyik vége felé
  function hold(g) {
    const c = cable(g.id), r = F.ropes.map.get(g.part || g.id); let n = 0, run = null, end = 0; g.board = r.board; g.was = c.clips.map((q) => q.slice()); g.ci = r.ci.slice(); g.plan = r.plan || null;
    for (const [node, k, m, e] of r.marks) { if (g.clip === undefined ? node > g.node : k >= 0 && r.ci[k] === g.clip) break; if (k >= 0) n = k + 1; else n = r.plan[m][e ? 'i1' : 'i0'] + 1; }
    const own = r.marks.filter((q) => q[1] < 0), a = own.filter((q) => !q[3]).map((q) => [q[0], own.find((z) => z[2] === q[2] && z[3])[0], q[2]]).find((q) => g.clip === undefined && g.node >= q[0] - 1 && g.node <= q[1]); if (a) { run = r.plan[a[2]]; end = g.node - a[0] > a[1] - g.node ? 1 : 0; }
    g.grab = { n, run, end, clip: g.clip === undefined ? undefined : g.ci.indexOf(g.clip) }; if (c.slack > 10 && !c.clips.length) c.slack = Math.round(c.slack * 0.6); F.sel = { k: 'kabel', id: c.id };
  }
  function pullTo(g, x, y) {
    const c = cable(g.id), ci = g.ci, was = ci.map((i) => g.was[i]), d = H ? dragDuct(F.doc, was, g.plan, g.grab, x, y) : null, rest = g.was.filter((_, i) => !ci.includes(i)), first = ci.length ? ci[0] : /\^$/.test(g.part || '') ? rest.length : 0; let l = d; if (!l) { l = was.slice(); const k = g.grab.clip === undefined ? g.grab.n : g.grab.clip; l.splice(k, g.grab.clip === undefined ? 0 : 1, H ? Mo.snapClip(F.doc, x, y, c, first + k) : [x, y]); }
    c.clips = [...rest.slice(0, first), ...l, ...rest.slice(first)]; syncRopes();
  }
  // a kijelölt kábel bármilyen kattintásra elereszt: máshová, üres helyre vagy még egyszer rá kattintva is (húzni attól még lehet)
  const ONWIRE = /^(kabel|bilincs|furat)$/, unselect = () => { if (!F.sel || F.sel.k !== 'kabel') return; F.sel = null; render(); };
  function down(shift) {
    track(); const a = F.aim, again = F.sel && F.sel.k === 'kabel' ? F.sel.id : null; if (!a || !ONWIRE.test(a.k)) unselect(); if (a && a.k === 'paletta') { const was = F.place && F.place.type; noise('katt'); if (a.type && a.type !== was) startPlace(a.type); else cancel(); return; } if (F.place) { putPlace(shift); return; } if (!a) return;
    if (F.wire) { if (a.k === 'port') plug(a); else toast('Csatlakozóra kattints. Jobb gomb vagy Esc: mégse.', '', 2200); return; }
    if (a.k === 'port') return takePort(a);
    // a kijelző érintése; ha nincs rajta mit kezelni, a panel ugyanúgy megfogható, mint a kerete
    if (a.uv) { const c = F.hmi.get(a.id); if (c && c.online && c.model) { if (c.press(...a.uv)) { noise('katt'); F.held = { k: 'touch', c, id: a.id }; } return; } }
    else if (a.k === 'op') { const it = item(a.id), st = F.sim.st.get(a.id); if (rest() && !(a.op.latch && [CATS[0], CATS[4]].includes(PARTS[it.type].cat))) { toast('A gép áll. Indítsd el, és utána működtetheted.', '', 2500); return; } noise('katt'); if (a.op.latch) { it.sw[a.op.k] = !it.sw[a.op.k]; F.dirty = true; if (H) H.stale(); autosave(); } else { F.sim.pressOp(st, a.op.k); F.held = { k: 'op', st }; } return; }
    if (a.k === 'fal') { if (F.sel) { F.sel = null; render(); } return; }
    const w = a.wall || { x: 0, y: 0 }; const el = a.k === 'elem' || !!a.uv; F.sel = { k: el ? 'elem' : 'kabel', id: a.id };
    if (el) { const it = item(a.id); F.held = { k: 'elem', id: a.id, x0: w.x, y0: w.y, ox: it.x, oy: it.y, last: [it.x, it.y, it.u] }; } else if (a.k === 'furat') F.held = { k: 'furat', id: a.id, end: a.end }; else F.held = { k: 'kabel', id: a.id, part: a.part, board: a.k === 'bilincs' && !a.floor ? a.board : undefined, node: a.node, clip: a.clip, floor: a.floor, x0: w.x, y0: w.y }; if (!el) F.held.again = again === a.id; if (H) H.picked(); F.tab = 'elem'; render();
  }
  function up(click) {
    const g = F.held; F.held = null; if (!g) return; if (g.k === 'touch') { g.c.release(); return; } if (g.k === 'op') { F.sim.release(g.st); return; } if (!g.moved) { if (click && g.again) unselect(); if (click === true && F.walk && g.k === 'elem' && (H || PARTS[item(g.id).type].params.length)) openPop(g.id); return; }
    if (g.floor && g.clip !== undefined) { const c = cable(g.id); if (c && c.way) { H.laid(c, g.clip); H.routes([g.id]); } } if (g.k === 'furat') dropHole(g); if (g.skip) pullTo(g, ...g.skip); if (g.ci && g.was && !g.floor) { const c = cable(g.id), old = new Set(g.was.map((q) => q.join())); if (c && unloop(F.doc, c, c.clips.filter((q) => !old.has(q.join()))) || unsettled()) syncRopes(); } else if (unsettled()) syncRopes();
    if (g.bad && g.k === 'elem') { const it = item(g.id); [it.x, it.y, it.u] = g.last; Mo.settle(F.doc); ride(g); toast(g.bad[2] || `Ide nem fér el: ${g.bad[0]} és ${g.bad[1]} egymásba lógna.`, 'warn'); } push(g.before); touched();
  }
  // Séta: az egér a nézetet forgatja, mint egy belső nézetes játékban. Az egérmutatós szerelés tartalék (érintőképernyő, tiltott egérbefogás).
  function lock() {
    if (H) { H.lock(); return; }
    const bad = () => { if (document.pointerLockElement === canvas) return; if (F.walk) setWalk(false); if (++fails < 3 || performance.now() - outAt < 2500) { toast('Kattints még egyszer a képre.', '', 1800); return; } F.mouse = true; toast('Ez a böngésző nem engedi befogni az egeret, ezért egérmutatóval szerelhetsz: jobb gombbal húzva nézel körül.', 'warn', 8000); render(); };
    if (!canvas.requestPointerLock) { fails = 9; outAt = -1e9; bad(); return; }
    try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(bad); } catch (e) { bad(); }
  }
  function setWalk(v) { if (!v) shutPop(); F.walk = v; F.zoom = F.duck = false; if (v) fails = 0; else outAt = performance.now(); $('#app').classList.toggle('walk', v && F.on); env.resize(); if (!v) up(); if (F.on) render(); }
  const look = (dx, dy, k) => { const s = 0.0021 * F.me.fov / 58 * k; F.me.yaw = Math.atan2(Math.sin(F.me.yaw - dx * s), Math.cos(F.me.yaw - dx * s)); F.me.pitch = clamp(F.me.pitch - dy * s, -1.5, 1.5); };
  const pull = (a) => { const c = a && a.k === 'port' && Mo.cableOn(F.doc, a.ref); if (c) unplug(a, c); };
  let lookDrag = null;
  function bind() {
    const setPtr = (e) => { const b = canvas.getBoundingClientRect(); F.ptr.x = (e.clientX - b.left) / b.width * 2 - 1; F.ptr.y = 1 - (e.clientY - b.top) / b.height * 2; F.ptr.in = e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; };
    // séta közben: bal gomb = kéz, jobb gomb = mégse / kihúzás
    canvas.addEventListener('mousedown', (e) => {
      if (!F.on || F.mouse) return; audio(); if (F.pop) { e.preventDefault(); closePop(); return; } if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
      if (!F.walk) { if (e.button === 0) { setPtr(e); if (F.place) down(e.shiftKey); lock(); } return; }
      if (e.button === 0) down(e.shiftKey); else if (e.button === 2) { if (F.wire || F.place) cancel(); else { track(); pull(F.aim); } } else e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => { if (!F.on || F.mouse) return; if (e.button === 0) up(true); });
    canvas.addEventListener('mousemove', (e) => { if (!F.on || F.mouse) return; if (F.pop) return; if (F.walk) look(clamp(e.movementX, -250, 250), clamp(e.movementY, -250, 250), 1); else setPtr(e); });
    // egérmutatós mód
    canvas.addEventListener('pointerdown', (e) => {
      if (!F.on) return; if (e.pointerType === 'touch') F.mouse = true; if (!F.mouse) return; audio(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); setPtr(e);
      if (e.button === 0) { canvas.setPointerCapture(e.pointerId); down(e.shiftKey); } else if (e.button === 2) { if (F.wire || F.place) { cancel(); return; } track(); lookDrag = { x: e.clientX, y: e.clientY, a: F.aim, m: false }; canvas.setPointerCapture(e.pointerId); } else if (e.button === 1) { e.preventDefault(); lookDrag = { x: e.clientX, y: e.clientY, m: true }; }
    });
    canvas.addEventListener('pointermove', (e) => { if (!F.on || !F.mouse) return; setPtr(e); if (lookDrag) { const dx = e.clientX - lookDrag.x, dy = e.clientY - lookDrag.y; if (!lookDrag.m && Math.hypot(dx, dy) < 4) return; lookDrag.m = true; look(-dx, -dy, 1); lookDrag.x = e.clientX; lookDrag.y = e.clientY; } });
    const rel = (e) => { if (!F.on || !F.mouse) return; if (e.button === 0 || e.type === 'pointercancel') up(e.type === 'pointerup' && 'eger'); if (lookDrag) { const l = lookDrag; lookDrag = null; if (!l.m) pull(l.a); } };
    canvas.addEventListener('pointerup', rel); canvas.addEventListener('pointercancel', rel); canvas.addEventListener('pointerleave', () => { F.ptr.in = false; });
    canvas.addEventListener('contextmenu', (e) => { if (F.on) e.preventDefault(); });
    // görgő: a kézben lévő elem forgatása vagy a célzott kábel hossza (a kábel elmozdul a célkereszt alól, ezért rövid ideig a legutóbbit fogja)
    canvas.addEventListener('wheel', (e) => {
      if (!F.on) return; e.preventDefault(); const k = Math.sign(e.deltaY); if (!F.pop && k) wheel(k);
    }, { passive: false });
    document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === canvas; if (!l && F.pop) return; if (l !== F.walk && (F.on || !l)) setWalk(l); });
    window.addEventListener('keyup', (e) => { F.keys.delete(e.code); if (e.code === 'KeyQ') F.zoom = false; }); window.addEventListener('blur', () => { F.keys.clear(); F.zoom = false; up(); });
  }
  function setAmps(v) { F.amps = v; try { localStorage.setItem(AMPS, v ? '1' : '0'); } catch (e) { void e; } }
  function key(e, typing) {
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, go = (fn) => { e.preventDefault(); fn(); };
    if (ctrl && k === 's') return go(() => save(e.shiftKey)); if (F.pop) { if (k === 'escape') go(() => closePop(true)); else if (k === 'enter' && document.activeElement.tagName !== 'BUTTON') go(() => closePop()); return; } if (typing) return;
    if (ctrl) { if (k === 'z') go(() => (e.shiftKey ? stepUndo(F.redo, F.undo) : stepUndo(F.undo, F.redo))); else if (k === 'y') go(() => stepUndo(F.redo, F.undo)); else if (k === 'd') go(dup); else if (k === 'c') { if (!String(getSelection())) go(copy); } else if (k === 'v') go(paste); else if (k === 'o') go(open); return; }
    if (k === 'tab') return go(() => { if (F.walk) document.exitPointerLock(); else if (!F.mouse) lock(); });
    if (e.code === 'KeyC') { if (!e.repeat) F.duck = !F.duck; return; }      // guggolás: egy nyomás le, a következő fel
    if (/^Key[WASD]$|^Shift|^Space$|^Arrow/.test(e.code)) { if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); F.keys.add(e.code); if (e.code === 'Space') { if (ground) F.me.vy = JUMP; } return; }
    if (e.repeat) return; if (e.code === 'KeyQ') { F.zoom = true; return; }
    if (k === 'escape') { if (F.wire || F.place || F.held) cancel(); else if (F.sel) { F.sel = null; render(); } } else if (k === 'r') rotate(); else if (k === 'delete' || k === 'backspace') { e.preventDefault(); del(target()); } else if (k === 'x') del(F.aim && F.aim.id ? F.aim : F.sel); else if (k === 't') neat(F.aim && cable(F.aim.id) ? F.aim : F.sel); else if (k === 'v') { setAmps(!F.amps); toast(F.amps ? 'Áramjelzés bekapcsolva' : 'Áramjelzés kikapcsolva'); render(); } else if (k === 'f') home(); else if (k === 'b') go(wiringWalk); else if (k === 'e') { down(false); addEventListener('keyup', function q(v) { if (v.key.toLowerCase() === 'e') { removeEventListener('keyup', q); up(true); } }); }
  }
  // Mester mód: a gépszekrény billentyűi; true, ha ide tartozott
  function panelKey(e) {
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, busy = F.place || F.wire || F.held, a = F.aim && F.aim.k !== 'fal' ? F.aim : null, t = F.walk ? a : a || F.sel, done = (fn) => { e.preventDefault(); fn(); return true; };
    if (F.pop) { if (k === 'escape') return done(() => closePop(true)); if (k === 'enter' && document.activeElement.tagName !== 'BUTTON') return done(() => closePop()); return true; }
    if (ctrl) { if (!busy && t && mine(t.id) && k === 'c') { if (String(getSelection())) return false; return done(() => { copy(); H.copied(); }); } if (!busy && t && mine(t.id) && k === 'd') return done(dup); return false; }
    if (busy && k === 'escape') return done(cancel); if (F.place && k === 'r') return done(rotate); if (k === 'v') return done(() => { setAmps(!F.amps); toast(F.amps ? 'Áramjelzés bekapcsolva' : 'Áramjelzés kikapcsolva'); render(); });
    if (busy || !t) return false; if (k === 'escape' && F.sel) return done(() => { F.sel = null; render(); });
    if (k === 'r' && mine(t.id)) return done(rotate); if (k === 'delete' || k === 'backspace' || k === 'x') return done(() => del(t)); if (k === 't' && cable(t.id)) return done(() => neat(t)); return false;
  }
  function wheel(k) {
    const a = F.aim, now = performance.now(); if (F.place) { F.place.rot = (F.place.rot + (k > 0 ? 3 : 1)) % 4; return true; }
    const id = wheelAt && now - wheelAt.t < 900 && cable(wheelAt.id) ? wheelAt.id : a && (a.k === 'kabel' || a.k === 'bilincs') ? a.id : null; if (!id) return false; const c = cable(id), key = (wheelAt && wheelAt.id === id && now - wheelAt.t < 900 ? wheelAt.key : a.floor && Mo.outKey(F.doc, c)) || 'slack'; wheelAt = { id, t: now, key }; slackOf(c, (key === 'kint' ? Mo.outSlack(F.doc, c) : c.slack) - k * 3, key); refresh(); return true;
  }
  // másolás: a célkereszt alatti vagy a kijelölt elem a beállításaival; beillesztéskor a másolat a kézbe kerül
  const copy = () => { const t = target(), it = t && mine(t.id); if (!it) { toast('Mutass egy elemre, vagy jelöld ki, amit másolni szeretnél.', '', 2200); return; } F.clip = { type: it.type, rot: it.rot, p: Object.assign({}, it.p) }; toast(`${it.name} (${PARTS[it.type].name}) másolva. Ctrl+V: beillesztés.`, '', 2200); };
  const paste = () => { if (!F.clip) { toast('Még nem másoltál semmit. Ctrl+C: a megcélzott elem másolása.', '', 2200); return; } if (F.wire) cancel(); startPlace(F.clip.type, F.clip); };
  const dup = () => { const t = target(), it = t && mine(t.id); if (it) startPlace(it.type, it); };
  // ---------------- mozgás ----------------
  async function full() { if (document.fullscreenElement) { document.exitFullscreen(); return; } try { await document.documentElement.requestFullscreen(); if (navigator.keyboard && navigator.keyboard.lock) await navigator.keyboard.lock(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyN', 'KeyT', 'ControlLeft', 'ControlRight']); } catch (e) { toast('Ez a böngésző nem engedi a teljes képernyőt.', 'warn'); } }
  const STAND = 1.62, JUMP = 3.3, stand = () => (F.duck ? 0.95 : STAND);
  // a fal alatti munkaasztal (m): fel lehet ugrani rá
  const T = { x: 1.3, z: 0.43, h: 0.44 }; let feet = 0, eye = STAND, lastY = 0, ground = true;
  function walk(dt) {
    const m = F.me, on = (...k) => k.some((x) => F.keys.has(x)), f = (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0), s = (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0), l = Math.hypot(f, s) || 1, v = (on('ShiftLeft', 'ShiftRight') ? 3.6 : 1.7) * dt / l;
    if (m.y !== lastY) { feet = Math.max(0, m.y - STAND); eye = m.y - feet; } const z0 = m.z;
    m.x += (s * Math.cos(m.yaw) - f * Math.sin(m.yaw)) * v; m.z += (-f * Math.cos(m.yaw) - s * Math.sin(m.yaw)) * v; m.x = clamp(m.x, -4.1, 4.1); 
    // az asztal magasságában a fal elé is be lehet lépni; onnan lelépve kisodródik, nem ugrik a kép
    const up = feet > T.h - 0.12, near = up && Math.abs(m.x) < T.x + 0.05 ? 0.24 : m.x > 1.6 ? 0.55 + (m.x - 1.6) * Math.tan(PAL.a) : m.x > -1.75 ? 0.55 : m.x < -3.6 ? 1.5 : m.x < -1.8 ? 0.9 : 0.4;
    m.z = clamp(m.z, Math.abs(m.x) < 1.6 ? Math.min(near, z0) : near, 6.2); if (m.z < near) m.z = Math.min(near, m.z + 2.5 * dt);
    const fov = F.zoom ? 20 : 58; m.fov += (fov - m.fov) * Math.min(1, dt * 14); if (Math.abs(m.fov - fov) < 0.05) m.fov = fov;
    const floor = up && Math.abs(m.x) < T.x + 0.1 && m.z < T.z + 0.1 ? T.h : 0; if (m.vy > 0 || feet > floor + 1e-4) { m.vy -= 9.8 * dt; feet += m.vy * dt; ground = false; } if (m.vy <= 0 && feet <= floor + 1e-4) { feet = floor; m.vy = 0; ground = true; }
    eye += (stand() - eye) * Math.min(1, dt * 12); m.y = lastY = feet + eye;
  }
  // ---------------- hang ----------------
  const rest = () => !!H && H.rest();      // Mester mód, álló gép: a szekrényben sem működik semmi
  function sounds() { if (rest()) { F.sim.sounds.length = 0; if (snd.ready) snd.level('hiss', 0); return; } const s = F.sim.sounds.splice(0), seen = new Set(); for (const [k, id, v] of s) if (!seen.has(k)) { seen.add(k); if (k === 'fust') { toast(`${(item(id) || {}).name || 'Az egyik'} tápegység lefüstölt: a +24 V-ja össze volt kötve egy másik tápegységével.`, 'err'); render(); } noise(k, k === 'koppan' ? Math.min(2, 0.8 + (v || 0) * 1.25) : 1); } if (snd.ready) snd.level('motor', F.on && F.sim.vent ? 0.012 : 0, 1.3); if (snd.ready) snd.level('hiss', F.on ? Math.min(0.09, F.sim.leaks.reduce((a, l) => a + l.q, 0) * 0.022) : 0); }

  // ---------------- időzítés, rajzolás ----------------
  function pump(dt, t) { if (!F.sim) return; acc = Math.min(0.1, acc + dt); while (acc >= DT) { acc -= DT; F.sim.step(); } if (t !== undefined) pumpHmi(t); }
  let lastDraw = 0;
  // a gépszekrény képe és a célzás a csarnok képkockájában (Mester mód)
  function drawPanel(dt, busy) { if (F.pop && F.popLive) F.popLive(); if (!F.pop && !busy) track(); else if (busy) F.aim = null; arrange(); F.ropes.run(dt); keepRest(performance.now()); sounds(); show(dt); }
  function draw(dt) {
    const now = performance.now(); if (dt === undefined) dt = clamp((now - lastDraw) / 1000, 0, 0.05); lastDraw = now;
    walk(dt); V.camera(F.me); V.focus(F.me); if (!F.pop) track(); else if (F.popLive) F.popLive(); arrange(); F.ropes.run(dt); keepRest(performance.now()); sounds();
    show(dt); V.showRoom(F.doc, F.sim); V.render(); hud();
  }
  function show(dt) {
    const a = F.aim, sel = F.sel && F.sel.k === 'elem' ? item(F.sel.id) : null, free = [];
    if (F.wire) for (const it of F.doc.items) for (const p of PARTS[it.type].ports(it.p)) if (Mo.mates(p.kind, F.wire.kind) && !Mo.canPlug(F.doc, F.wire.ref, [it.id, p.k])) { const [x, y] = Mo.toWall(it, p.x + (p.dir ? p.dir[0] * 8 : 0), p.y + (p.dir ? p.dir[1] * 8 : 0)); free.push({ x, y, z: p.kind === 'air' ? p.z + 11 * scaleOf(it.p) : p.z, s: scaleOf(it.p) }); }
    if (F.wire) for (const it of F.doc.field || []) for (const p of PARTS[it.type].ports(it.p)) if (Mo.mates(p.kind, F.wire.kind) && !Mo.canPlug(F.doc, F.wire.ref, [it.id, p.k])) { const e = Mo.portPos(F.doc, [it.id, p.k]); if (e) free.push({ x: e.x, y: e.y, z: e.z, dir: e.dir }); }
    V.stroke(F.hint = strokeHint());
    V.marks(sel, a && a.k === 'port' ? { x: a.x, y: a.y, z: a.field ? a.z : a.port.z + (a.port.kind === 'air' ? 12 * scaleOf(item(a.id).p) : 2), big: a.field, s: a.field ? 1 : scaleOf(item(a.id).p) } : null, free, F.held && F.held.bad);
    const off = rest(); V.update(F.sim, off); V.syncCables(F.doc, F.ropes, F.sim, { show: F.show && !off, amps: F.amps && !off, hot: a && !F.wire && (a.k === 'kabel' || a.k === 'bilincs') ? a.id : null, sel: F.sel && F.sel.k === 'kabel' ? F.sel.id : null, drag: F.wire && { ref: F.wire.ref, o: F.wire.o, color: F.wire.o.color } }); V.blow(F.doc, off ? { leaks: [], burnt: F.sim.burnt, st: F.sim.st } : F.sim, dt, F.ropes);
  }
  // A kép mindig a képernyő felbontásával készül, mint a csarnokban: kisebb felbontásnál minden él és felirat elmosódna. Más finomságot csak a felhasználó
  // választhat (Képélesség). Ha a képkockák tartósan késnek, az árnyék lesz takarékosabb; ha az nem segít, visszaáll.
  const FINE = 'taltosgyar.fal.kep.v1', FINES = { kepernyo: [1, 'A képernyő felbontása'], finom: [2, 'Extra finom (erős videokártyához)'], gyors: [0.7, 'Gyorsabb, de lágyabb'] }, ECO = 2, Q = { fine: 'kepernyo', i: 0, sum: 0, n: 0, all: 0, was: 0, lock: false };
  try { const v = localStorage.getItem(FINE); if (FINES[v]) Q.fine = v; } catch (e) { void e; }
  function setFine(v) { Q.fine = v; try { localStorage.setItem(FINE, v); } catch (e) { void e; } Q.lock = false; Q.was = 0; eco(0); if (F.on) { env.scale(FINES[v][0]); env.resize(); } }
  function eco(i) { Q.i = i; Q.sum = Q.n = Q.all = 0; if (V) V.eco(i); }
  function tune(ms) {
    if (!F.on || document.hidden || ms > 250) { Q.sum = Q.n = Q.all = 0; return; }
    if (!++Q.all) Q.sum = Q.n = 0; if (ms < 100) { Q.sum += ms; Q.n++; } if (Q.all < 60 || !Q.n) return;
    const avg = Q.sum / Q.n; Q.sum = Q.n = Q.all = 0; const e = $('#fps'), c = env.renderer.domElement; if (F.fps && e) e.textContent = `${Math.round(1000 / avg)} kép/mp, ${c.width} × ${c.height} képpont${Q.i ? ', takarékos árnyék' : ''}`;
    if (Q.was) { const w = Q.was; Q.was = 0; if (avg > w * 0.94) { Q.lock = true; eco(Q.i - 1); return; } }
    if (!Q.lock && avg > 19 && Q.i < ECO) { Q.was = avg; eco(Q.i + 1); }
  }

  const voltText = (v) => (v === 1 ? '24 V' : v === 0 ? '0 V (M)' : 'nincs feszültség');
  function hudText() {
    const a = F.aim; let t = '', s = '';
    if (F.pop) { /* a beállítóablak beszél */ } else if (!F.walk && !F.mouse && !F.place) { t = 'Kattints a képre: séta és nézelődés'; s = 'W A S D: járás, egér: nézelődés, Tab: vissza a menükhöz'; } else if (a && a.k === 'paletta') { const p = a.type && PARTS[a.type], same = F.place && F.place.type === a.type; t = p ? p.name : 'Elempaletta'; s = F.place && (!p || same) ? 'Kattintás: visszateszed' : p ? 'Kattintás: a kezedbe veszed' : 'Mutass egy elemre'; } else if (F.wire) { t = a && a.k === 'port' ? portText(a) : F.wire.air ? 'Cső a kezedben' : F.wire.kind === 'net' ? 'Hálózati kábel a kezedben' : F.wire.kind === 'bus' ? 'RS485-kábel a kezedben' : (NAMES[F.wire.kind] || 'Vezeték') + ' a kezedben'; s = 'Kattints a másik csatlakozóra. Jobb gomb: mégse'; } else if (F.hint && (F.held || F.place.ok)) { t = F.hint.text; s = F.held ? 'Engedd el a helyén' : 'Kattints a helyére. R vagy görgő: forgatás, jobb gomb: mégse'; } else if (F.place) { t = PARTS[F.place.type].name; s = F.place.vis && !F.place.ok ? F.place.why : (F.place.vis && F.place.note || '') + 'Kattints a helyére. R vagy görgő: forgatás, Shift + kattintás: több, jobb gomb: mégse'; } else if (a && a.k === 'port') { t = portText(a); const n = Mo.cablesAt(F.doc, a.ref).length; s = NAMES[a.port.kind] ? (n ? 'Kattintás: kábel kihúzása' : 'Kattintás: kábel indítása') : a.port.kind === 'air' ? (n ? 'Kattintás: cső kihúzása' : 'Kattintás: cső indítása') : a.port.kind === 'net' ? (n ? 'Kattintás: hálózati kábel kihúzása' : 'Kattintás: hálózati kábel indítása') : 'Kattintás: vezeték indítása' + (n ? ', jobb gomb: kihúzás' : ''); } else if (a && a.k === 'op') { t = `${item(a.id).name}: ${a.op.label}`; const c = a.uv && F.hmi.get(a.id); s = a.uv ? (c && c.online && c.model ? 'Kattintás: a képernyő kezelése. A beállításokhoz a keretre kattints.' : 'Kattintás: beállítások, húzás: áthelyezés') : a.op.latch ? 'Kattintás: átváltás' : 'Tartsd nyomva'; } else if (a && a.k === 'elem') { t = `${item(a.id).name}: ${PARTS[item(a.id).type].name}`; s = (F.walk && PARTS[item(a.id).type].params.length ? 'Kattintás: beállítások, húzás: áthelyezés' : 'Húzás: áthelyezés') + ', R: forgatás, X: törlés'; } else if (a && a.k === 'kabel') { const c = cable(a.id), v = Mo.isAir(F.doc, c) ? fmt(Math.max(0, F.sim.press(c.a.join('.')))) + ' bar' : Mo.isNet(F.doc, c) ? 'hálózati kábel' : voltText(F.sim.volt(c.a.join('.'))); t = `${ends(c)}: ${v}`; s = 'Húzás: bilincs, görgő: hossz, T: rendezés, X: kihúzás'; } else if (a && a.k === 'furat') { t = `Kábelkivezetés: ${ends(cable(a.id))}`; s = 'Húzás: másik helyre, a szekrény aljára vagy oldalára, X: automatikus hely'; } else if (a && a.k === 'bilincs') { t = 'Bilincs'; s = 'Húzás: áthelyezés, X: levétel'; }
    return [t, s];
  }
  // a célzott aljzat két csatornája a célkeresztnél: melyikre mi jut, M8-as kábellel a kézben a .0 kiemelve
  function chips(el, show = true) {
    const a = F.aim, on = show && !F.pop && !F.place && a && a.k === 'port' && a.port.pair, one = on && F.wire && F.wire.kind === 'm8', key = on ? JSON.stringify([a.ref, one, farEnd(a, 0), farEnd(a, 1)]) : ''; let c = el.querySelector('.ch'); if (!c) el.insertBefore(c = h('div', { class: 'ch' }), el.querySelector('.t').nextSibling); if (c.dataset.k === key) return; c.dataset.k = key;
    c.replaceChildren(...(on ? a.port.pair.map((n, i) => { const f = farEnd(a, i); return h('span', { class: (f || one && !i ? 'on' : '') + (f ? ' full' : ''), 'data-ch': i }, h('em', {}, n), f || 'szabad'); }) : []));
  }
  function hud() {
    const e = $('#hud'), a = F.aim, [t, s] = hudText(), cls = 'hud' + (F.walk ? ' walk' : '') + (a && a.k !== 'fal' ? ' hit' : ''); if (e.className !== cls) e.className = cls; const q = t + '\n' + s; if (e.dataset.t !== q) { e.dataset.t = q; e.querySelector('.t').textContent = t; e.querySelector('.s').textContent = s; } chips(e);
    const st = $('#stage'), c = F.walk ? 'walk' : F.held && F.held.moved ? 'grab' : a && a.k !== 'fal' ? (a.k === 'elem' ? 'hand' : 'press') : ''; if (st.className !== c) st.className = c;
  }
  const portText = (a) => { const k = a.id + '.' + a.port.k + (a.port.pair ? '.4' : ''), tg = (item(a.id).tags || {})[a.port.k]; const c = contactKind(item(a.id).type, a.port.k); return `${item(a.id).name} ${a.port.label}`.trim() + (tg ? ` „${tg}”` : '') + (c ? `, ${c}` : '') + ': ' + (a.port.kind === 'air' ? fmt(Math.max(0, F.sim.press(k))) + ' bar' : a.port.kind === 'net' ? 'hálózati aljzat' : a.port.kind === 'bus' ? 'TáltosBus, A zöld, B piros' : voltText(F.sim.volt(k))); };
  const ends = (c) => ['a', 'b'].map((e) => { const p = Mo.portOf(F.doc, c[e]), k = Mo.chanOf(F.doc, c, e), l = k === 0 || k === 1 ? p.pair[k] : p.label; return item(c[e][0]).name + (l ? ' ' + l : ''); }).join(' – ');

  // ---------------- felület ----------------
  function renderTop() {
    const ex = h('div', { class: 'menu' }, h('button', { id: 'ex-btn', 'aria-haspopup': 'true', onclick: (e) => { e.stopPropagation(); const o = ex.querySelector('div'); if (o) { o.remove(); return; } ex.append(h('div', {}, EXAMPLES.map((x) => h('button', { 'data-ex': x.id, onclick: async () => { ex.querySelector('div').remove(); if (await confirmLose()) load(x.make()); } }, x.name, h('small', {}, x.desc))))); } }, 'Példák ▾'));
    const m = F.doc.mode, seg = (id, l, v, title) => h('button', { id, class: m === v ? 'on' : '', title, onclick: () => setMode(v) }, l);
    $('#top').replaceChildren(...[env.logo(), env.worlds('fal'),
      h('button', { onclick: async () => { if (await confirmLose()) load(Mo.createDoc()); } }, 'Új'), h('button', { onclick: open }, 'Megnyitás'), h('button', { id: 'save', onclick: () => save(), title: 'Ctrl+S' }, 'Mentés' + (F.dirty ? ' *' : '')), ex,
      h('button', { title: 'Visszavonás (Ctrl+Z)', 'aria-label': 'Visszavonás', disabled: !F.undo.length, onclick: () => stepUndo(F.undo, F.redo) }, '↶'), h('button', { title: 'Újra (Ctrl+Y)', 'aria-label': 'Újra', disabled: !F.redo.length, onclick: () => stepUndo(F.redo, F.undo) }, '↷'), h('span', { class: 'sp' }),
      h('button', { id: 'walk', class: 'go', title: 'Tab', onclick: () => { audio(); lock(); } }, 'Séta (Tab)'), document.fullscreenEnabled ? h('button', { id: 'full', title: 'A fal az egész képernyőn, a böngésző kerete nélkül', onclick: full }, 'Teljes képernyő') : null, h('button', { id: 'fal-reset', title: 'A levegő leszellőzik, a hengerek és a szelepek alaphelyzetbe állnak', onclick: () => { F.sim.reset(); F.sim.plc = ctl(); render(); } }, 'Alaphelyzet'), h('span', { class: 'sp' }),
      h('span', { class: 'seg', role: 'group', 'aria-label': 'A PLC programját futtatja' }, seg('m-studio', 'Studio (élő)', 'studio', 'A falon lévő PLC-t a TaltosPLC Studio szimulátora futtatja'), seg('m-plc', 'Beépített PLC', 'plc', 'A falhoz mentett programot a Táltos Gyár saját PLC-je futtatja')), h('span', { class: 'st ' + state(), id: 'plc-st' }, state()),
      h('button', { id: 'bekot', title: 'Minden csatlakozó és kötés listája (B)', onclick: () => wiring() }, 'Bekötések'), h('button', { onclick: help }, 'Súgó')].filter(Boolean));
  }
  // az összes csatlakozó és kötés áttekintése; closed: bezáráskor (a séta folytatásához), igaz, ha egy elemet mutatunk meg
  function wiring(closed) { if (F.wire || F.place || F.held) cancel(); openWiring({ h, doc: () => F.doc, tagAt, sim: () => F.sim, closed: closed || (() => {}), show: (id) => { if (H) { H.show(id); return; } const r = Mo.bodyRect(item(id)); Object.assign(F.me, { x: (r[0] + r[2]) / 2000, z: Math.max(0.9, (r[2] - r[0]) / 700), yaw: 0, pitch: 0 }); F.sel = { k: 'elem', id }; F.tab = 'elem'; render(); } }); }
  const wiringWalk = () => { const w = F.walk; if (w) document.exitPointerLock(); wiring((shown) => { if (w && !shown) lock(); }); };
  function state() { if (!Mo.plcItem(F.doc)) return 'NINCS PLC'; const s = F.sim.st.get(Mo.plcItem(F.doc).id); if (F.doc.mode === 'studio' && !link.online && link.state !== 'FOGLALT') return 'NINCS KAPCSOLAT'; return s && s.power === false ? 'NINCS TÁP' : ctl() ? ctl().state : 'NINCS PROGRAM'; }
  let sup = false;
  function catDown(ev, type) {
    if (ev.button) return; const x = ev.clientX, y = ev.clientY; let drag = false; const mv = (e) => { if (!drag && Math.hypot(e.clientX - x, e.clientY - y) > 6) { drag = true; startPlace(type, null, true); } if (drag) { const b = canvas.getBoundingClientRect(); F.ptr.x = (e.clientX - b.left) / b.width * 2 - 1; F.ptr.y = 1 - (e.clientY - b.top) / b.height * 2; F.ptr.in = Math.abs(F.ptr.x) < 1 && Math.abs(F.ptr.y) < 1; } };
    const end = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', end); if (!drag) return; sup = true; setTimeout(() => { sup = false; }, 0); if (F.ptr.in) { track(); putPlace(); } else cancel(); }; addEventListener('pointermove', mv); addEventListener('pointerup', end);
  }
  // a szekrénybe a szoba klímája nem kerülhet, sem a fal munkahengerei és a rúdjukat figyelő érzékelők (a gépen saját hengerek vannak), a falra a gépszekrény saját elemei nem
  const fits = (d) => (H ? d.cat !== CATS[7] && !d.cyl && !d.host && !d.probe && !d.old : !d.mester);
  const cards = (attr) => CATS.filter((c) => Object.values(PARTS).some((d) => d.cat === c && fits(d))).map((c) => h('div', {}, h('h3', {}, c), h('div', { class: 'cards' }, Object.entries(PARTS).filter(([, d]) => d.cat === c && fits(d)).map(([t, d]) => h('button', { class: 'card' + (F.place && F.place.type === t ? ' on' : ''), 'data-type': t, title: d.desc, ...attr(t) }, h('img', { src: thumbs[t] || '', alt: '' }), d.name.replace(/(Vezeték)(?=csatorna)/, '$1\u00AD'))))));
  const catCards = () => cards((t) => ({ onpointerdown: (e) => catDown(e, t), onclick: () => { if (!sup) startPlace(t); } }));
  function renderCat() {
    const keep = $('#cat').scrollTop; $('#cat').replaceChildren(...catCards()); $('#cat').scrollTop = keep;
  }
  function renderSide() {
    if (H) { H.side(); return; }
    const tab = (k, l) => h('button', { class: F.tab === k ? 'on' : '', 'data-tab': k, onclick: () => { F.tab = k; renderSide(); } }, l), old = $('#side .pane'), keep = old ? old.scrollTop : 0, p = h('div', { class: 'pane' }); live = [];
    (F.tab === 'plc' ? panePlc : paneSel)(p); $('#side').replaceChildren(h('div', { class: 'tabs' }, tab('elem', 'Tulajdonságok'), tab('plc', 'PLC')), p); p.scrollTop = keep;
  }
  const btn = (id, l, f, o) => h('button', Object.assign({ id, onclick: f }, o), l), check = (id, l, v, f) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', id, checked: v, onchange: (e) => f(e.target.checked) }), l);
  const ipOk = (v) => { const ok = CORE.IPV4_RE.test(v.trim()); if (!ok) toast('Ez nem IP-cím. Például: 192.168.0.11', 'err'); return ok; };
  const opts = (q, it) => (q.kind === 'hmi' ? hmiOptions(ctl(), it.p[q.key]) : Object.entries(q.options).filter(([k]) => !q.old || !q.old.includes(k) || it.p[q.key] === k));
  // élő értékek kétoszlopos listája
  const infoBox = (get) => { const e = h('div', { class: 'stat' }), f = () => { const l = get(), k = JSON.stringify(l); if (e.dataset.k !== k) { e.dataset.k = k; e.replaceChildren(...l.flatMap((r) => r.map((x) => h('span', {}, x)))); } }; f(); live.push(f); return e; };
  const label = (id, v) => change(() => { const it = item(id), n = Mo.cleanLabels(Object.assign({ note: it.note, tags: it.tags }, v)); delete it.note; delete it.tags; Object.assign(it, n); });
  function paneSel(p) {
    const s = F.sel;
    if (!s) {
      p.append(h('h2', {}, 'Gyakorlófal'), h('label', { class: 'f wide' }, 'Név', h('input', { id: 'fal-name', value: F.doc.name, onchange: (e) => change(() => { F.doc.name = e.target.value.trim() || 'Gyakorlófal'; }) })));
      if (!F.doc.items.length) p.append(h('p', {}, 'Válassz elemet balról, és tedd a falra. Levegőhöz levegő-előkészítő, áramhoz tápegység kell. Utána kattints egy csatlakozóra, majd a másikra: így kötsz csövet vagy vezetéket.'));
      p.append(h('h4', {}, 'Csövek és vezetékek'), h('div', { class: 'row' }, btn('tidy-all', 'Mindet elrendezi', tidyAll, { disabled: !F.doc.cables.length, title: 'Derékszögű nyomvonal az elemek között, bilincsekkel' }), btn('loose-all', 'Mind lógjon', () => loosen(), { disabled: !F.doc.cables.length })),
        check('fal-show', 'Nyomás mutatása a csövek színével', F.show, (v) => { F.show = v; }), check('fal-amps', 'Áram mutatása a vezetékeken (V)', F.amps, setAmps), check('fal-sound', 'Hang', snd.on, (v) => snd.set(v)), check('fal-fps', 'Képkockaszám mutatása a képen', F.fps, (v) => { F.fps = v; showFps(); }),
        h('label', { class: 'f wide' }, 'Képélesség', h('select', { id: 'fal-fine', onchange: (e) => setFine(e.target.value) }, Object.entries(FINES).map(([k, [, n]]) => h('option', { value: k, selected: k === Q.fine }, n)))));
      p.append(h('h4', {}, 'A szoba levegője'), infoBox(() => { const R = F.sim.room; return [['Hőmérséklet', fmt(R.t) + ' °C'], ['Páratartalom', Math.round(R.rh) + ' %'], ['Fűtés', F.sim.heat ? Math.round(F.sim.heat) + ' W' : 'ki'], ['Párásítás', F.sim.mist ? Math.round(F.sim.mist) + ' g/h' : 'ki'], ['Szellőztetés', F.sim.vent ? Math.round(F.sim.vent) + ' m³/h' : 'ki']]; }));
      for (const q of ROOM) p.append(h('label', { class: 'f' }, q.label, h('span', { class: 'u' }, h('input', { type: 'number', 'data-room': q.key, min: q.min, max: q.max, step: q.step, value: F.doc.room[q.key], onchange: (e) => { change(() => { F.doc.room = roomParams(Object.assign({}, F.doc.room, { [q.key]: e.target.value })); }); renderSide(); } }), h('span', {}, q.unit)))); return;
    }
    if (s.k === 'kabel') return paneCable(p, cable(s.id));
    const it = item(s.id), d = PARTS[it.type], cv = h('canvas', { width: 520, height: 210, class: 'jel', role: 'img', 'aria-label': 'Rajzjel' });
    p.append(h('h2', {}, d.name), h('p', {}, d.desc), cv, h('label', { class: 'f wide' }, 'Név', h('input', { id: 'el-name', value: it.name, maxlength: 24, onchange: (e) => { const v = e.target.value.trim(); if (!v || F.doc.items.some((x) => x !== it && x.name.toLowerCase() === v.toLowerCase())) { toast(v ? 'Ilyen nevű elem már van.' : 'A név nem lehet üres.', 'err'); e.target.value = it.name; return; } change(() => { it.name = v; }); } })));
    let was = ''; const sym = () => { const st = F.sim.st.get(it.id), k = JSON.stringify([st.pos, st.on, st.sw, st.press, Math.round(st.x / 3)]); if (k === was) return; was = k; const g = cv.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, 520, 210); g.translate(d.cyl ? 215 : 260, 105); g.scale(4.4, -4.4); g.strokeStyle = g.fillStyle = '#f1efe6'; g.lineWidth = 0.9; g.lineCap = g.lineJoin = 'round'; d.sym(g, it.p, st); }; sym(); live.push(sym);
    for (const q of d.params) { if (q.show && !q.show(it.p)) continue; const set = (v) => { setParams(it, Mo.normParams(it.type, Object.assign({}, it.p, { [q.key]: v }))); renderSide(); };
      p.append(q.kind === 'num' ? h('label', { class: 'f' }, q.label, h('span', { class: 'u' }, h('input', { type: 'number', 'data-p': q.key, min: q.min, max: q.max, step: q.step, value: it.p[q.key], onchange: (e) => set(e.target.value) }), h('span', {}, q.unit))) : q.kind === 'text' ? h('label', { class: 'f wide' }, q.label, h('input', { 'data-p': q.key, value: it.p[q.key], maxlength: q.max, onchange: (e) => set(e.target.value) })) : q.kind === 'ip' ? h('label', { class: 'f wide' }, q.label, h('input', { 'data-p': q.key, value: it.p[q.key], maxlength: 15, onchange: (e) => ipOk(e.target.value) && set(e.target.value) })) : h('label', { class: 'f wide' }, q.label, h('select', { 'data-p': q.key, onchange: (e) => set(e.target.value) }, opts(q, it).map(([k, l]) => h('option', { value: k, selected: it.p[q.key] === k }, l))))); }
    if (d.supply && F.sim.burnt.has(it.id)) p.append(h('p', { class: 'bad' }, 'Ez a tápegység kiégett, ezért sehol nincs 24 V. Válaszd szét a két táp +24 V-ját, aztán cseréld ki.'), h('div', { class: 'row' }, btn('tap-new', 'Csere új tápegységre', () => { F.sim.renew(it.id); render(); })));
    p.append(h('label', { class: 'f wide' }, 'Felirat az elem fölött', h('input', { id: 'el-note', maxlength: 40, value: it.note || '', placeholder: 'pl. Adagoló érzékelői', onchange: (e) => label(it.id, { note: e.target.value }) })));
    const socks = d.mester ? d.ports(it.p).filter((q) => Mo.PLUG_NAME[q.kind]) : []; if (socks.length) p.append(h('h4', {}, 'Az aljzatok felirata'), ...socks.map((q) => h('label', { class: 'f wide' }, /^x\d/.test(q.label) ? q.label : q.k + (q.label && q.label !== q.k ? ' (' + q.label + ')' : ''), h('input', { 'data-tag': q.k, maxlength: 18, value: (it.tags || {})[q.k] || '', onchange: (e) => label(it.id, { tags: Object.assign({}, item(it.id).tags, { [q.k]: e.target.value }) }) }))));
    if (d.info) p.append(infoBox(() => d.info(F.sim.st.get(it.id), F.sim)));
    if (d.screen) env.paneHmi(p, F.hmi, it.id, it.name, live);
    if (d.probe) p.append(h('p', {}, 'A henger rúdja alá tedd úgy, hogy a felső vége a bütyök helyére nézzen.'));
    p.append(h('div', { class: 'row' }, d.host ? null : btn('it-rot', 'Forgatás', rotate), only(d) ? null : btn('it-dup', 'Kettőzés', dup), btn('it-del', 'Törlés', () => del({ k: 'elem', id: it.id }))), h('h4', {}, 'Csatlakozók'));
    const st = h('div', { class: 'stat' }); p.append(st); for (const q of d.ports(it.p)) { const v = h('span', {}), cs = Mo.cablesAt(F.doc, [it.id, q.k]), to = cs.map((c) => { const r = Mo.sameRef(c.a, [it.id, q.k]) ? c.b : c.a, o = Mo.portOf(F.doc, r); return `${item(r[0]).name} ${o.label}`.trim(); }).join(', '); st.append(h('span', { title: contactKind(it.type, q.k) || null }, (q.label || 'csatlakozó') + ({ 'nyitó (NC)': ' NC', 'záró (NO)': ' NO' }[contactKind(it.type, q.k)] || '')), h('span', {}, v, to ? ' → ' + to : h('i', { class: 'dim' }, q.exh ? ' (kipufogó)' : ' szabad'))); const f = () => { const k = it.id + '.' + q.k, x = q.kind === 'air' ? fmt(Math.max(0, F.sim.press(k))) + ' bar' : q.kind === 'net' || q.kind === 'bus' ? '' : { 1: '24 V', 0: '0 V' }[F.sim.volt(k)] || '–'; if (v.textContent !== x) v.textContent = x; }; f(); live.push(f); }
  }
  const NAMES = Mo.PLUG_NAME, SIDES = { '': 'Automatikus', alul: 'Alul', bal: 'Bal oldalt', jobb: 'Jobb oldalt' };
  // melyik szekrényfalon lép ki a kábel; a pontos hely a képen a tömszelencét húzva állítható
  function paneHoles(p, c) {
    for (const e of ['a', 'b']) { const b = Mo.sideOf(F.doc, c[e]), g = b && F.doc.gland(c, e); if (!g || !Mo.leaves(F.doc, c)) continue;
      p.append(h('label', { class: 'f wide' }, 'Kivezetés: ' + (b.name || 'Szekrény'), h('select', { 'data-hole': e, onchange: (v) => { const w = v.target.value; change(() => { if (!w) delete c['g' + e]; else c['g' + e] = [w, w === 'alul' ? Math.round(g.wall === 'alul' ? g.at : 0) : Math.round(b.h * 0.3)]; }); } }, Object.entries(SIDES).map(([k, l]) => h('option', { value: k, selected: ((c['g' + e] || [''])[0]) === k }, l))))); }
  }
  function paneCable(p, c) {
    const air = Mo.isAir(F.doc, c), net = Mo.isNet(F.doc, c), bus = Mo.isBus(F.doc, c), n = h('span', {}); p.append(h('h2', {}, air ? 'Levegőcső' : net ? 'Hálózati kábel' : bus ? 'RS485-kábel (csavart érpár)' : NAMES[Mo.plugOf(F.doc, c)] || 'Vezeték'), h('p', {}, ends(c)));
    const two = Mo.outKey(F.doc, c) === 'kint', slide = (id, label, v, key) => h('label', { class: 'f wide' }, label, h('input', { type: 'range', id, min: 0, max: 100, value: v, oninput: (e) => { slackOf(c, +e.target.value, key); n.textContent = len(c); } }));
    p.append(slide('c-slack', two ? 'Lazaság a szekrényen belül' : 'Lazaság', c.slack, 'slack'), two ? slide('c-kint', 'Lazaság a szekrényen kívül', Mo.outSlack(F.doc, c), 'kint') : null, h('div', { class: 'stat' }, h('span', {}, 'Hossz'), n), bus ? null : h('h4', {}, 'Szín'), bus ? null : h('div', { class: 'sw' }, [''].concat(COLORS).map((k) => h('button', { class: c.color === k ? 'on' : '', style: k ? 'background:' + k : '', title: k ? '' : 'A bekötés szerinti szín', 'aria-label': k || 'Automatikus szín', 'data-c': k || 'auto', onclick: () => change(() => { c.color = k; }) }, k ? '' : 'A'))));
    if (H) paneHoles(p, c);
    if (bus) p.append(h('label', { class: 'f' }, 'A és B felcserélve az egyik végén', h('input', { type: 'checkbox', id: 'c-swap', checked: !!c.swap, onchange: (e) => { const v = e.target.checked; change(() => { if (v) c.swap = true; else delete c.swap; }); } })), h('p', {}, 'Az A a zöld, a B a piros ér. Egy csatlakozóba két kábel mehet, így a busz eszközről eszközre továbbfűzhető. A felcserélés hibakeresés gyakorlásához való.'));
    n.textContent = len(c); live.push(() => { const t = len(c); if (n.textContent !== t) n.textContent = t; });
    p.append(h('div', { class: 'row' }, btn('c-tidy', 'Elrendezés', () => change(() => comb([c.id]))), btn('c-loose', 'Lógjon', () => loosen([c.id])), btn('c-del', 'Kihúzás', () => del({ k: 'kabel', id: c.id }))), h('p', {}, 'Fogd meg bárhol, és húzd arrébb: ott bilincs rögzíti' + (H ? '' : ' a falhoz') + '. Felette a görgő a hosszát állítja.'));
  }
  const len = (c) => { const v = [c.id, c.id + '~', c.id + '^'].map((k) => F.ropes.map.get(k)).filter(Boolean).reduce((s, r) => s + r.rest.reduce((a, b) => a + b, 0), 0) / 10; return !v ? '' : v < 300 ? Math.round(v) + ' cm' : (v / 100).toFixed(1).replace('.', ',') + ' m'; };
  function panePlc(p) {
    const plc = Mo.plcItem(F.doc); if (!plc) p.append(h('ul', { class: 'errs' }, h('li', { class: 'w' }, (H ? 'Nincs PLC a gépszekrényben. Tégy be egyet' : 'Nincs PLC a falon. Tégy fel egyet') + ' a „Villamos ellátás és PLC” csoportból.')));
    if (F.doc.mode === 'studio') {
      const all = link.list(), c = link.cur, st = [...link.studios.values()]; p.append(h('h2', {}, 'Élő kapcsolat a Studióval'), h('p', {}, (H ? 'A gépszekrényben' : 'A falon') + ' lévő PLC programját a TaltosPLC Studio szimulátora vagy az USB-n kapcsolt valódi PLC futtatja, közben ott megy a megfigyelés. Csak az a jel jut át, amelyet itt vezetékkel bekötöttél.'));
      if (!c) { p.append(h('ul', { class: 'errs' }, h('li', { class: 'w' }, st.length ? 'A Studio nyitva van, de nincs benne PLC.' : env.studioHint)), h('div', { class: 'row' }, st.length ? btn('st-project', PROJ, () => sendProject(st[0].sid), { class: 'pri', disabled: !plc }) : env.openStudio ? btn('st-open', 'Studio megnyitása', env.openStudio, { class: 'pri' }) : null)); return; }
      const kk = (x) => x.sid + '|' + x.plc.id; p.append(h('div', { class: 'stat' }, h('span', {}, 'Projekt'), h('span', {}, c.project), h('span', {}, 'PLC'), all.length > 1 ? h('select', { id: 'st-plc', onchange: (e) => { const [sid, id] = e.target.value.split('|'); link.choose(sid, id); F.doc.studio = { id: link.cur.plc.id, name: link.cur.plc.name }; autosave(); } }, all.map((x) => h('option', { value: kk(x), selected: kk(x) === kk(c) }, `${x.plc.name} (${x.project})`))) : h('span', {}, c.plc.name), h('span', {}, 'Típus'), h('span', { id: 'st-cpu' }, cpuName(c.plc.cpu) || '–'), h('span', {}, 'Állapot'), h('span', { class: 'st ' + (link.online ? link.state : '') }, link.online ? link.state : 'nincs kapcsolat'), h('span', {}, 'Futtatja'), h('span', { id: 'st-driver' }, driverName(link))));
      const w = linkHint(link); if (w) p.append(h('ul', { class: 'errs' }, h('li', { class: link.state === 'HIBA' ? '' : 'w' }, w)));
      p.append(...env.growHint(link.pins, Mo.wallIo(F.doc).filter((r) => r.wired).map((r) => r.addr), (a) => link.grow(a)));
      const m = missing().length; p.append(h('div', { class: 'row' }, btn('st-tags', m ? `${m} jel felvétele PLC-változóként` : 'Minden bekötött jelnek van PLC-változója', sendTags, { class: m ? 'pri' : '', disabled: !m }), btn('st-project', PROJ, () => sendProject(c.sid), { disabled: !plc }))); return;
    }
    p.append(h('h2', {}, 'Beépített PLC'), h('p', {}, H ? 'Studio nélkül futtatja a géphez mentett programot. Akkor indul, amikor a PLC a gépszekrényben megkapja a 24 V-ot.' : 'Studio nélkül futtatja a falhoz mentett programot. Akkor indul, amikor a falon a PLC megkapja a 24 V-ot.')); const c = F.plc;
    if (c) { p.append(h('div', { class: 'stat' }, h('span', {}, 'Projekt'), h('span', {}, F.doc.plc.file || c.sol.name), h('span', {}, 'PLC'), h('span', {}, c.plc.device.name), h('span', {}, 'Állapot'), h('span', { class: 'st ' + c.state }, c.state))); if (c.fault || c.errors.length) p.append(h('ul', { class: 'errs' }, [c.fault, ...c.errors.slice(0, 20)].filter(Boolean).map((m) => h('li', {}, m)))); }
    p.append(h('div', { class: 'row' }, btn('plc-open', 'PLC-projekt megnyitása (.taltos)…', async () => { const f = await env.openFile('.taltos', 'TaltosPLC-projekt'); if (!f) return; try { if (loadPlc(env.parse(f.text), null, f.name)) { F.doc.mode = 'plc'; wire(); F.dirty = true; render(); autosave(); } } catch (e) { toast(e.message, 'err', 6000); } }), btn('plc-export', 'PLC-projekt mentése a Studióhoz…', async () => { const x = Mo.exportWall(F.doc); if (!x.plc.tags.length) { toast('Még egyik PLC-kapocs sincs bekötve.', 'warn'); return; } if (await env.saveFile(env.safe(F.doc.name) + '.taltos', JSON.stringify(x.sol, null, 1), '.taltos', 'TaltosPLC-projekt')) toast('PLC-projekt elmentve.'); })));
  }
  const problems = () => (H ? H.problems(F.sim) : F.sim.problems());
  function renderIo() {
    const pr = problems(), io = Mo.wallIo(F.doc).filter((r) => r.wired), t = tagAt(), old = $('#io .tbl'), keep = old ? old.scrollTop : 0; probKey = JSON.stringify(pr); F.ioLive = [];
    const tab = (k, l) => h('button', { class: F.ioTab === k ? 'on' : '', 'data-io-tab': k, onclick: () => { F.ioTab = k; F.ioOpen = true; renderIo(); env.resize(); } }, l);
    const body = F.ioTab === 'hiba' ? h('ul', { class: 'errs chk-list' }, pr.length ? pr.map((x) => h('li', { class: x.err ? '' : 'w' }, x.id ? h('button', { class: 'lnk', onclick: () => { if (H && !mine(x.id)) { H.select(x.id); return; } F.sel = { k: 'elem', id: x.id }; if (H) H.picked(); F.tab = 'elem'; render(); } }, x.text) : x.text)) : h('li', { class: 'ok' }, F.doc.items.length || H ? 'Nem találtam bekötési hibát.' : 'A fal még üres.')) : io.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Kapocs', 'Irány', 'Mi van rákötve', 'PLC-változó', 'Érték'].map((x) => h('th', {}, x)))), h('tbody', {}, io.map((r) => { const v = h('span', { class: 'val' }), f = () => { const s = F.sim.st.get(Mo.plcItem(F.doc).id), on = s && (r.dir === 'I' ? s.i[r.k] : s.power && s.q[r.k]) ? 1 : 0; v.className = 'val' + (on ? ' v1' : ''); v.textContent = String(on); }; f(); F.ioLive.push(f); return h('tr', { 'data-io': r.k }, h('td', {}, r.addr), h('td', {}, r.dir === 'I' ? 'Bemenet' : 'Kimenet'), h('td', {}, r.ends.map((e) => `${e.name} ${e.term}`).join(', ') || '–'), h('td', {}, t ? t.get(bitAddr(r.addr, r.dir).text) || '(nincs változója)' : ''), h('td', {}, v)); }))) : h('p', { style: 'padding:0 12px;color:var(--dim)' }, 'A PLC egyik kapcsára sincs még vezeték kötve.');
    $('#io').className = F.ioOpen ? 'fal' : 'fal closed'; $('#io').replaceChildren(h('div', { class: 'bar' }, h('button', { 'aria-expanded': String(F.ioOpen), 'aria-label': 'Alsó panel', onclick: () => { F.ioOpen = !F.ioOpen; renderIo(); env.resize(); } }, F.ioOpen ? '▾' : '▸'), h('span', { class: 'seg' }, tab('hiba', `Ellenőrzés (${pr.length})`), tab('plc', `PLC-jelek (${io.length})`))), h('div', { class: 'tbl' }, body)); const n = $('#io .tbl'); if (n) n.scrollTop = keep;
  }
  function help() {
    const r = (a, b) => h('tr', {}, h('td', {}, a), h('td', {}, b));
    modal('A gyakorlófal kezelése', h('table', {}, h('tbody', {}, r('Séta', 'Kattints a képre. W A S D: járás, egér: nézelődés, Shift: futás, Szóköz: ugrás (a fal alatti asztalra is), C: guggolás, újra C: felállás, Q nyomva tartva: ráközelítés. Tab vagy Esc: vissza a menükhöz.'), r('Elempaletta', 'A fal jobb oldalán álló tábláról kattintással veszed kézbe az elemet, majd a falon a helyére kattintasz. Görgő vagy R: forgatás. A palettára visszakattintva visszateszed. F: vissza a fal elé.'), r('Cső, vezeték', 'Kattints egy csatlakozóra, majd a másikra. Csövet a csatlakozójára kattintva, vezetéket jobb gombbal húzol ki, ez a kézben lévő kábelt is elengedi.'), r('Végállás', 'A kapcsolót vagy érzékelőt egy henger közelébe víve zöld mező mutatja a löketet, világosabban azt a szakaszt, ahol kapcsolna.'), r('HMI-panel', 'Kösd be a 24 V-ot, majd a NET aljzatot (vagy RS485-nél a lila keretes csatlakozót) a PLC-hez. A képernyőt a Studióban tervezed; itt kattintással kezeled. A beállításaihoz a keretére kattints.'), r('A szoba klímája', 'A faltól balra olajradiátor és párásító áll, a konnektoruk a paletta „A szoba klímája” részében van. A levegőt az XY-MD02 méri az RS485-buszon: a slave-címének és a sebességének egyeznie kell a Studióban beállítottal. Ha nincs semmi kijelölve, a Tulajdonságok lapon látod a szoba adatait és azt, hányszor gyorsabban telik ott az idő.'), r('Áramjelzés', 'A csíkok vándorolnak, ha a vezetéken áram folyik, és állnak, ha csak feszültség van rajta. A V billentyű ki- és bekapcsolja, a Tulajdonságok lapon is ott van.'), r('Másolás', 'Ctrl+C: a megcélzott vagy kijelölt elem másolása a beállításaival, Ctrl+V: a másolat a kezedbe kerül. Annyiszor illeszted be, ahányszor kell.'), r('Rendezés', 'A kábelt megfogva bilincset teszel rá; felette a görgő a hosszát állítja, a T elrendezi vagy újra lazára engedi.'), r('Kezelés', 'A gombokat, karokat, az elzárócsapot és a tápegység kapcsolóját kattintással működteted. A fal folyamatosan él, menet közben is szerelheted. Séta közben a beállítható elemekre kattintva kis ablakban nyílnak meg a beállításaik.'), r('R, X, Ctrl+D', 'Forgatás, törlés, kettőzés'), r('Ctrl+Z, Y, S', 'Visszavonás, újra, mentés'))), [{ label: 'Bezárás', value: 1, cls: 'pri' }]);
  }
  // ---------------- beállítóablak séta közben ----------------
  // Az egér felszabadul, de a nézet marad; bezárva a séta ott folytatódik, ahol abbamaradt.
  function openPop(id) {
    const it = item(id), d = PARTS[it.type]; F.pop = { id }; F.keys.clear(); F.zoom = false; if (H) H.pop(true); if (document.pointerLockElement === canvas) document.exitPointerLock();
    const put = (k, v) => { const c = item(id); if (!c) return; const p = Mo.normParams(c.type, Object.assign({}, c.p, { [k]: v })); if (JSON.stringify(p) !== JSON.stringify(c.p)) setParams(c, p); sync(); }, fields = [];
    const sync = () => { const c = item(id); if (c) for (const [el, k, q] of fields) { if (q && q.show) el.closest('.pf').hidden = !q.show(c.p); const v = String(k ? c.p[k] : c.name); if (el.value !== v) el.value = v; } if (c) nt.value = c.note || ''; }; F.pop.sync = sync;
    const box = h('div', { id: 'pop', role: 'dialog', 'aria-label': 'Beállítások: ' + it.name }, h('div', { class: 'ph' }, h('b', {}, d.name), h('button', { id: 'pop-x', title: 'Bezárás (Esc)', 'aria-label': 'Bezárás', onclick: () => closePop() }, '✕')));
    for (const q of d.params) {
      if (q.kind === 'num') { const n = h('input', { type: 'number', 'data-p': q.key, 'aria-label': q.label, min: q.min, max: q.max, step: q.step, onchange: (e) => put(q.key, e.target.value) }), r = h('input', { type: 'range', 'data-r': q.key, 'aria-label': q.label, min: q.min, max: q.max, step: q.step, oninput: (e) => { n.value = e.target.value; }, onchange: (e) => put(q.key, e.target.value) }); fields.push([n, q.key, q], [r, q.key, q]); box.append(h('div', { class: 'pf' }, h('span', {}, q.label), h('span', { class: 'u' }, n, h('span', {}, q.unit)), r)); } else if (q.kind === 'ip' || q.kind === 'text') { const s = h('input', { 'data-p': q.key, maxlength: q.max || 15, onchange: (e) => { if (q.kind === 'text' || ipOk(e.target.value)) put(q.key, e.target.value); else F.pop.sync(); } }); fields.push([s, q.key, q]); box.append(h('label', { class: 'pf one' }, h('span', {}, q.label), s)); } else { const s = h('select', { 'data-p': q.key, onchange: (e) => put(q.key, e.target.value) }, opts(q, it).map(([k, l]) => h('option', { value: k }, l))); fields.push([s, q.key, q]); box.append(h('label', { class: 'pf one' }, h('span', {}, q.label), s)); }
    }
    const nt = h('input', { 'data-note': '1', maxlength: 40, onchange: (e) => label(id, { note: e.target.value }) });
    const nm = h('input', { 'data-name': '1', maxlength: 24, onchange: (e) => { const v = e.target.value.trim(), c = item(id); if (c && v !== c.name) { if (!v || F.doc.items.some((x) => x !== c && x.name.toLowerCase() === v.toLowerCase())) toast(v ? 'Ilyen nevű elem már van.' : 'A név nem lehet üres.', 'err'); else change(() => { c.name = v; }); } sync(); } }); fields.push([nm, null]); box.append(h('label', { class: 'pf one' }, h('span', {}, 'Név'), nm), h('label', { class: 'pf one' }, h('span', {}, 'Felirat fölötte'), nt));
    if (it.type === 'plc') { const s = h('b', {}); F.popLive = () => { const t = state(); if (s.textContent !== t) s.textContent = t; }; F.popLive(); box.append(h('div', { class: 'pf one' }, h('span', {}, 'Állapot'), s)); }
    box.append(h('p', {}, 'Enter vagy kattintás a képre: vissza a ' + (H ? 'sétához' : 'falhoz'))); sync(); $('#stage').append(box); const f = fields[0][0]; f.focus(); if (f.select) f.select();
  }
  function shutPop(drop) {
    if (!F.pop) return; const e = $('#pop'), a = document.activeElement; if (drop) F.pop.sync(); else if (e && a && e.contains(a)) a.blur(); F.pop = null; F.popLive = null; if (e) e.remove();
  }
  function closePop(drop) { if (!F.pop) return; shutPop(drop); fails = 0; if (H) H.pop(false); if (F.walk) lock(); }

  function render() { if (H) { H.render(); return; } if (!F.on || !V) return; if (F.pop && !item(F.pop.id)) closePop(); if (F.pop) F.pop.sync(); if (F.walk) return;   // séta közben a panelek rejtve vannak, kilépéskor frissülnek
    renderTop(); renderCat(); renderSide(); renderIo(); $('#hint').textContent = ''; document.title = (F.dirty ? '* ' : '') + F.doc.name + ' – Gyakorlófal – Táltos Gyár'; }
  function refresh() { if (F.walk || !F.sim) return; for (const f of live) f(); for (const f of F.ioLive || []) f(); const s = $('#plc-st'), t = state(); if (s && s.textContent !== t) { if (H) H.render(); else { renderTop(); if (F.tab === 'plc') renderSide(); } } const now = performance.now(); if (now - probAt > 700) { probAt = now; if (JSON.stringify(problems()) !== probKey) renderIo(); } }
  function showFps() { const e = $('#fps'); if (!F.fps || !F.on) { if (e) e.remove(); return; } if (!e) $('#stage').append(h('div', { id: 'fps' }, 'mérés…')); }
  // szoftveres rajzolásnál semmilyen beállítás nem segít: ezt a felhasználónak kell tudnia
  // videokártya nélkül (a processzor rajzol) a finomabb kép túl drága
  const soft = (() => { const gl = env.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'), n = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); return /SwiftShader|llvmpipe|Basic Render/i.test(n); })();
  function slowGpu() { if (soft) toast('A böngésző videokártya nélkül rajzol, ezért akadozhat a kép. Kapcsold be a böngésző beállításaiban a hardveres (grafikus) gyorsítást.', 'warn', 9000); }
  function initView() {
    V = F.view = new FalView(env.renderer, $('#stage'), H && H.into); V.hmi = F.hmi; thumbs = F.thumbs = V.thumbs(Object.keys(PARTS).filter((t) => fits(PARTS[t])).map((t) => ({ type: t, name: PARTS[t].prefix, p: Object.assign(defaults(t), t.startsWith('henger') ? { stroke: 80 } : {}), rot: 0, x: 0, y: 0, sw: {} })));
    try { F.amps = localStorage.getItem(AMPS) !== '0'; } catch (e) { void e; }
  }
  function init() {
    initView(); bind(); slowGpu(); env.resize();
    let s = null; try { s = JSON.parse(localStorage.getItem(AUTOSAVE) || 'null'); } catch (e) { void e; } try { load(s && s.items && s.items.length ? s : EXAMPLES[0].make()); } catch (e) { load(EXAMPLES[0].make()); }
  }
  // eszköznév a Studióból; a 0.25 előtti gép állomása ettől kezdve a neve szerint érhető el
  function nameStation(id, name) { const it = item(id); if (!it || !PARTS[it.type].ios || (it.p.nev || '') === name) return; change(() => { const p = Object.assign({}, it.p, { nev: name }); delete p.regi; it.p = Mo.normParams(it.type, p); }); render(); }
  return Object.assign(F, {
    wiring,    nameStation, enter() { F.on = true; $('#app').classList.add('fal'); env.scale(FINES[Q.fine][0]); Q.was = 0; eco(Q.i); Q.all = -90; if (!V) init(); else { wire(); render(); } env.resize(); lastDraw = performance.now(); showFps(); },
    leave() { shutPop(); cancel(); if (document.pointerLockElement) document.exitPointerLock(); F.on = false; showFps(); env.scale(1); F.keys.clear(); F.sel = null; $('#app').classList.remove('fal', 'walk'); $('#hud').className = 'hud'; snd.quiet(); link.end(); },
    snap, restore, problemList: () => problems(), attach, sync, initView, putPlace, cancel, setAmps,  drawPanel, panelKey, wheel, chips, down, up, pull, hudText, cards, catCards, paneSel, panePlc, renderIo, closePop, state, unselect, startPlace, copy, paste, loadPlc, startLink: wire, ctl, pumpHmi, tidyAll, setLive: (l) => { live = l; },
    pump, draw, tune, refresh, render, key, load, confirmLose, setMode, setWalk, resize: () => V && V.resize(), linkChanged: () => { if (F.on && V) render(); }, live: () => !!Mo.plcItem(F.doc), model: Mo, parts: PARTS, examples: EXAMPLES, touched, track, pick: () => F.aim, neat, home,
  });
}
