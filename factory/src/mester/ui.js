// Mester mód – kezelőfelület: a csarnok (ui.js, walk.js) és a gépszekrény szerelése (fal/ui.js) közti összekötés
import * as THREE from 'three';
import { createFal } from '../fal/ui.js';
import { signalsOf } from '../elements.js';
import { normalizeParams } from '../scene.js';
import { PARTS } from '../fal/parts.js';
import { BASE, CABINET, PLATE, cabinetOf, isCabinet, cleanFit, createMester, fileData, fromPanel, normalizeMester, plcItem, syncField } from './model.js';
import { UNITS, airOf, fitAll, groove, missing, mounted, rig, sensorSpot, socketsOf } from './rig.js';
import { magnet } from './magnet.js';
import { clipOn, isPlate, liftOver, mountSpot, mountable, planeOf, raise, release, reseat, riders, settle, stackSpots, takeOff, slideSpot } from './mount.js';
import { faceOf, isLine, isSensor, nearest, perch, perched, turnOf, unperch } from './sense.js';
import { MODE_NAME, clipAt, isSide, isTray, modeOf, wallModes } from './tray.js';
import { fittings, legsOf, withLegs } from './legs.js';
import { dropClips, grabWay, holdClips, moveClips, neatWay, polish, routes, tidyWay } from './route.js';
import { ELEMENTS } from '../elements.js';
import { toLocal } from '../grab.js';
import { clash, sideOf } from '../fal/model.js';
import { MSim, fieldProblems } from './sim.js';
import { MESTER_EXAMPLES } from './examples.js';
import { Slots, alongGroove, decorate, dress, vec } from './view.js';

export { MESTER_EXAMPLES, createMester, fileData, normalizeMester };
const clashAllBoards = (doc) => { const i = doc.items.find((x) => clash(doc, x) === 'a szerelőlap széle'); return i && i.name; };
const REACH = 5500, THROTTLE = 120, clean = (t) => t.replace('a falon', 'a gépszekrényben');

export function createMesterUi(env) {
  const { A, view, h, $, toast, hall } = env, group = new THREE.Group(), M = { focus: false, pal: 'gep', aimed: null }; group.visible = false; view.scene.add(group);
  const W = () => env.walk(), G = () => env.grab(), S = () => A.scene; let rev = -1, at = 0, hit = null, hitAt = -1e9, unitAt = null;
  const vec3 = (a) => new THREE.Vector3(...a), slots = new Slots(view.scene), elem = (id) => S().elems.find((e) => e.id === id);
  const busy = () => !!(A.place || A.unit || G().on || W().busy() || W().pop && W().pop !== '#' || env.dragging());
  // ---- a gépszekrény szerelése ugyanaz a kód, mint a Gyakorlófalé ----
  const H = {
    into: { group, cam: view.cam },
    snap: () => JSON.stringify({ name: S().name, elems: S().elems, panel: { items: S().panel.items.map((i) => Object.assign({}, i, { sw: undefined })), cables: S().panel.cables } }),
    restore(s) { const o = JSON.parse(s), d = S().panel, sw = new Map(d.items.map((i) => [i.id, i.sw])); S().name = o.name; if (JSON.stringify(o.elems) !== JSON.stringify(S().elems)) S().elems = o.elems; d.items = o.panel.items.map((i) => Object.assign(i, { sw: sw.get(i.id) || {} })); d.cables = o.panel.cables; },
    touched: hall.touched, push: hall.push, saved: () => { A.dirty = true; hall.autosave(); }, render: hall.render, side: hall.renderSide, select: (id) => hall.select([id]),
    // a Bekötések ablakból kiválasztott elem: kijelölve, a kamera elé
    show(id) {
      const e = elem(id), q = !e && F.doc.items.find((i) => i.id === id); if (!e && !q) return; if (e) hall.select([id]); else { F.sel = { k: 'elem', id }; H.picked(); hall.render(); }
      // a szerelőlap pontja a lap saját helyén (kis szekrény, szerelőlap): out
      const b = q && sideOf(F.doc, [id]), wp = (z) => { const p = [q.x, q.y, z]; return F.view.root.localToWorld(new THREE.Vector3(...(b && b.out ? b.out(p) : p))); }, at = q ? wp(40) : new THREE.Vector3(e.x, 0.8, e.z), n = q ? wp(1100).sub(at) : new THREE.Vector3(2.2, 2.6, 3.4);
      view.setCam({ pos: at.clone().add(n).toArray(), target: at.toArray() });
    },
    hmis: () => S().elems.filter((e) => e.type === 'hmi'), problems: (sim) => fieldProblems(S(), sim).concat(sim.problems()).map((p) => Object.assign(p, { text: clean(p.text) })),
    picked: () => { A.sel = []; view.select([]); A.tab = 'elem'; }, copied: () => { A.clip = null; }, lock: () => W().lock(), pop: (v) => W().panelPop(v), say() {}, rest: () => !A.sim, stale: () => { stale = true; },
    routes: (ids) => { S().panel.routes = routes(S(), 1, ids); }, bend: (c, node) => grabWay(S(), c, node), laid: (c, i) => tidyWay(S(), c, i),
    neat: (ids) => neatWay(S(), ids),
    // a kábelbilincs helye ott, ahová a célkereszt mutat: kábelcsatorna vagy fal (tray.js), egy elem állványa vagy kerete (mount.js), különben a padló
    floor(o, d) {
      const l = look(), on = l && l.id && elem(l.id), q = on && (clipAt(on, l.point) || !isTray(on) && clipOn(on, l.point, l.n)); if (q) return q;
      const c = cabinetOf(S()), at = (y) => { const t = ((y - BASE) * 1000 - o[1]) / d[1]; if (!(t > 0) || t > 60000) return null; const w = fromPanel(c, [0, 1, 2].map((k) => o[k] + d[k] * t)); return [w[0], w[2], t]; }; let b = null;
      for (const e of S().elems) if (isTray(e) && !isSide(e) && e.p.h > 0) { const q = at(e.p.h + 0.06), [w, l] = ELEMENTS[e.type].size(e.p), [a, z] = e.rot & 1 ? [l, w] : [w, l]; if (q && Math.abs(q[0] - e.x) <= a / 2 + 0.05 && Math.abs(q[1] - e.z) <= z / 2 + 0.05 && (!b || q[2] < b[2])) b = [q[0], q[1], q[2], e.p.h]; }
      if (b) return [b[0], b[1], b[3]]; const g = at(0); return g && [g[0], g[1]];
    },
    // a kábel kézben lévő vége: a szerelőlap előtt, máshol a látogató előtt vagy a padló fölött
    hand(o, d, a) { if (a && a.over) { const q = [a.wall.x, a.wall.y, 60]; return a.over.out ? a.over.out(q) : q; } let t = F.walk ? 1500 : 9000; if (d[1] < -0.02) t = Math.min(t, (-430 - o[1]) / d[1]); t = Math.max(300, t); return [0, 1, 2].map((k) => o[k] + d[k] * t); },
    // ami egy gépelem takarásában vagy túl messze van, az nem célozható
    reach(a, held) { if (!a || held) return a; const lim = F.walk ? REACH : Infinity, q = look(), t = a.t === undefined ? Infinity : a.t; if (t > lim || q && q.id && t / 1000 > q.dist + (a.field ? 0.5 : a.floor ? (q.id && isTray(elem(q.id)) ? 0.6 : 0.12) : 0.08)) return a.over && q && a.over.id === q.id ? { k: 'fal', wall: a.wall, over: a.over } : null; return a; },
  };
  const look = () => { const now = performance.now(); if (now - hitAt > 40) { hitAt = now; hit = view.pick(F.walk ? null : M.ev || null); } return hit; };
  const F = M.F = createFal(Object.assign({}, env.fal, { host: H, resize: () => view.resize(), scale: () => {} }));
  Object.defineProperties(F, { walk: { get: () => W().on, set() {} }, mouse: { get: () => !W().on, set() {} }, dirty: { get: () => A.dirty, set: (v) => { if (v) A.dirty = true; } } });
  F.ioTab = 'hiba';

  // ---- a gép és a bekötése egyben: építés után a csatlakozók, a nyomvonalak és a szekrény helye is frissül ----
  // elem húzása közben a kábelek csak vázlatosan követik; a végleges útjuk az elengedés után, képkockánként pár ezredmásodpercben készül el
  let rough = false, slow = 0; function refresh(only) {
    const s = S(), c = cabinetOf(s); rev = view.rev; at = performance.now(); if (!c) return; group.position.set(c.x, 0, c.z); group.rotation.y = c.rot * Math.PI / 2; group.updateMatrixWorld(true);
    if (!only) for (const e of s.elems) { e.io = {}; const f = cleanFit(e, e.fit); if (JSON.stringify(f) !== JSON.stringify(e.fit)) e.fit = f; } syncField(s, !only); if (!only) dropClips(s); rough = !!only; s.panel.routes = routes(s, only ? 2 : 1); F.sync(); if (!only) stale = true; slow = performance.now() - at;
  }
  // a relék és a feszültség beállása, hogy az Ellenőrzés már az első pillanatban a valódi állapotot mutassa
  const prime = () => { for (let i = 0; i < 25; i++) F.sim.step(); };
  // Álló gépnél a szekrény sem működik: a szelepek, relék, lámpák nyugalomban vannak. A bekötés állapota (feszültség, nyomás, Ellenőrzés) egyszer számolódik ki,
  // minden változás után újra; idő közben nem telik.
  let stale = true, seen = ''; const still = () => { stale = false; for (const q of F.sim.st.values()) q.sig = null; F.sim.reset(); F.sim.pairs = null; F.sim.plc = F.ctl(); prime(); F.sim.sounds.length = 0; if (F.plc) F.plc.power(false, 0); };
  M.idle = () => { if (A.sim || !F.sim) return; const c = F.ctl(), k = c ? `${c.online}|${c === F.plc || c.state === 'FOGLALT' ? '' : c.state}|${JSON.stringify(c.modbus || 0)}` : ''; if (k !== seen) { seen = k; stale = true; } if (stale) still(); };
  M.refresh = () => refresh(); M.solid = withLegs;
  M.attach = () => { const s = S(), c = cabinetOf(s); if (!F.view) { F.initView(); F.view.root.position.z = PLATE; } group.position.set(c.x, 0, c.z); group.rotation.y = c.rot * Math.PI / 2; group.updateMatrixWorld(true); syncField(s, true); s.panel.routes = routes(s); F.attach(s.panel); still(); rev = view.rev; };
  M.enter = () => { F.on = true; group.visible = true; view.dress = (e, open) => { const d = dress(e, open); if (!open && isTray(e) && e.p.h > 0) d.p.labak = legsOf([...S().elems, Object.assign({ id: '#' }, e)]).get(e.id || '#'); return d; }; view.dressAll = fittings; view.decorate = decorate; $('#app').classList.add('mester'); };
  M.leave = () => { F.closePop(true); F.cancel(); setUnit(null); F.on = false; F.sel = null; group.visible = false; view.dress = view.dressAll = view.decorate = null; M.focus = false; $('#app').classList.remove('mester'); $('#hint').textContent = ''; };
  M.play = (R, seed) => { F.sim.reset(); F.sim.powerUp(); F.sim.plc = F.ctl(); prime(); return new MSim(R, S(), F.sim, seed); };
  M.stopped = () => { if (F.sim) still(); };
  M.live = () => !!A.sim && !!plcItem(S().panel);
  // ---- kézben lévő egység ----
  function setUnit(u) { A.unit = u; unitAt = null; if (!u) slots.show([], null); hall.render(); }
  M.takeUnit = (u) => { if (A.sim) { toast('Építeni álló gépnél lehet: előbb állítsd le a gépet.', 'warn'); return; } env.cancelPlace(); F.cancel(); F.sel = null; setUnit(u); slots.show(S().elems, u); if (!slots.n) { setUnit(null); toast(`Nincs olyan elem, amelyre még ${UNITS[u].name.toLowerCase()} kellene.`, 'warn'); } };
  const mount = (e, k, v) => hall.change(() => { e.fit = Object.assign({}, e.fit); if (v !== false) e.fit[k] = v; else delete e.fit[k]; });
  // érzékelő helye, fojtás nyitása: futó gépnél is állítható, mint a csavarhúzóval
  const tune = (e, k, v) => { if (A.sim) { e.fit[k] = v; e.fit = cleanFit(e, e.fit); A.dirty = true; view.sync(S().elems); refresh(); } else hall.change(() => { e.fit = cleanFit(e, Object.assign({}, e.fit, { [k]: v })); }); };
  M.mountAll = (es) => hall.change(() => es.forEach(fitAll));
  // ---- célzás, egér ----
  M.ptr = (ev) => { const b = view.r.domElement.getBoundingClientRect(); M.ev = ev; F.ptr.x = (ev.clientX - b.left) / b.width * 2 - 1; F.ptr.y = 1 - (ev.clientY - b.top) / b.height * 2; F.ptr.in = Math.abs(F.ptr.x) <= 1 && Math.abs(F.ptr.y) <= 1 && ev.target === view.r.domElement; };
  M.sensorPos = (e, pct) => { const [a, b] = groove(e).map((p) => vec(e, p)); const q = a.lerp(b, pct / 100); return [q.x, q.y, q.z]; };
  M.held = () => !!(F.place || F.wire || F.held || slide);
  // ---- felszerelt hengerérzékelő csúsztatása a horonyban ----
  let slide = null, over = null;      // over: a célkereszt alatti érzékelő { e, k }
  const sensorAt = () => { if (busy() || F.wire || F.place || F.aim && F.aim.k === 'port') return null; const a = look(), e = a && a.fit && a.id && elem(a.id); return e && mounted(e, a.fit) && (!W().on || a.dist < REACH / 1000) ? { e, k: a.fit } : null; };
  M.slideStart = () => { over = sensorAt(); if (!over) return false; const { e, k } = over; slide = { e, k, was: e.fit, before: H.snap(), d: null, moved: false }; view.setRay(W().on ? null : M.ev || null); slide.d = e.fit[k] - alongGroove(view.ray, e); if (!W().on) hall.select([e.id]); return true; };
  function slideTo() {
    const { e, k, d } = slide; view.setRay(W().on ? null : M.ev || null); const q = sensorSpot(e, alongGroove(view.ray, e) + d, k); if (q.pct === e.fit[k]) return;
    slide.moved = true; e.fit = Object.assign({}, e.fit, { [k]: q.pct }); view.sync(S().elems); refresh(S().panel.cables.filter((c) => c.a[0] === e.id || c.b[0] === e.id).map((c) => c.id));
  }
  function slideEnd(keep) { const g = slide; slide = null; if (!g.moved) return; if (!keep) g.e.fit = g.was; else if (A.sim) A.dirty = true; else hall.push(g.before); hall.touched(); hall.renderSide(); }
  // ---- kis szerelőlap és kábelcsatorna: bármely elem függőleges síkjára ----
  const mountOn = (ev, e, skip) => { const a = view.pick(ev, skip), o = a && a.id && a.dist < (W().on ? 14 : 200) && elem(a.id); return o ? mountSpot(o, a.point, a.n, e) : null; };
  // a csatorna a legutóbb választott módon kerül a falra (R váltja); a már fent lévő csatorna előtt célozva a mögötte lévő falhoz igazodik
  const lastMode = {}; const styled = (e, p, k) => { const l = wallModes(p.alak); return Object.assign({}, e, { p: normalizeParams(e.type, Object.assign({}, p, l[k % l.length])) }); };
  const trayOn = (ev, e, p, skip) => {
    const a = view.pick(ev, skip); let o = a && a.id && a.dist < (W().on ? 14 : 200) && elem(a.id); if (!o || !a.n) return null; let at = a.point;
    if (isTray(o)) { const h = o.on && elem(o.on.id); if (!h) return null; const f = planeOf(o), d = (at.x - f.at[0]) * f.n[0] + (at.z - f.at[2]) * f.n[2]; at = { x: at.x - f.n[0] * d, y: at.y, z: at.z - f.n[2] * d }; const w = styled(e, p, lastMode[p.alak] || 0); return raise(S().elems, h, w, mountSpot(h, at, { x: f.n[0], y: 0, z: f.n[2] }, w, S().elems)); }
    return mountSpot(o, at, a.n, styled(e, p, lastMode[p.alak] || 0), S().elems);
  };
  // Lerakáskor egy álló csatornára célozva: fölé, keresztbe vagy alá kerül (R váltja, a legutóbbi választás megmarad)
  let stack = null, lastStack = 'fel';
  const stackOn = (ev, g) => { stack = null; let a = view.pick(ev);
    // a padlón fekvő csatornának nincs feneke: a két oldala közt a padló látszik
    if (!a) { const q = view.onPlane(ev, 0), t = q && S().elems.find((e) => { if (!isTray(e) || isSide(e) || e.p.h) return false; const [w, d] = ELEMENTS[e.type].size(e.p), c = toLocal(e, q); return Math.abs(c.x) < w * 8 && Math.abs(c.z) < d * 8; }); if (t) a = { id: t.id, point: q, n: { y: 1 }, dist: q.distanceTo(view.cam.position) }; }
    const o = a && a.id && a.dist < (W().on ? 14 : 200) && elem(a.id); if (!o || !isTray(o) || o.on || !a.n || (g.free || g.p).mod === 'sik' && !isSide(o)) return null; const l = stackSpots(S().elems, o, a.point, Object.assign({}, g, { p: g.free || g.p }), a.n.y < -0.5); if (!l.length) return null; const i = Math.max(0, l.findIndex((q) => q.key === lastStack)); stack = { o, l, i: a.n.y < -0.5 && lastStack === 'fel' ? 0 : i, g }; return l[stack.i]; };
  const seat = (g, q) => { delete g.on; Object.assign(g, { x: q.x, z: q.z, rot: q.rot, p: q.p }); };
  // ---- érzékelő: a pálya szélére vagy konzolon bármely elem álló síkjára; R: másképp ----
  const LOOKS = { line: [['szel', 0], ['konzol', 0], ['konzol', 1], ['konzol', 3], ['konzol', 2]], other: [['konzol', 2], ['konzol', 1], ['konzol', 3], ['konzol', 0]] }, lastLook = { line: 0, other: 0 };
  const looksOf = (o) => (isLine(o) ? 'line' : 'other'), lookNo = (e, k) => LOOKS[k].findIndex(([m, t]) => m === e.p.tarto && t === turnOf(e));
  const perchAt = (ev, e, was, skip) => { const a = view.pick(ev, skip), o = a && a.id && a.n && a.dist < (W().on ? 14 : 200) && elem(a.id); if (!o) return null; const k = looksOf(o), l = LOOKS[k], n = was && lookNo(was, k), i = n >= 0 && was ? n : lastLook[k]; return perch(o, a.point, a.n, e, { mod: l[i][0], turn: l[i][1] }); };
  const perchAgain = (e, mod, turn) => { const f = faceOf(e), o = elem(e.on.id); return o && perch(o, { x: f.x, y: f.y, z: f.z }, { x: f.n[0], y: 0, z: f.n[1] }, e, { mod, turn }); };
  // a Rögzítés beállítása; false: nincs mire felszerelni
  M.seatSensor = (e, mod) => {
    if (mod !== 'szel' && mod !== 'konzol') { const was = e.on; unperch(e); e.p = normalizeParams(e.type, Object.assign({}, e.p, { tarto: mod })); return was || true; }
    const q = e.on ? perchAgain(e, mod, mod === 'szel' ? 0 : turnOf(e)) : nearest(S().elems, e, { mod, turn: 0 }); if (q) Object.assign(e, q); return !!q;
  };
  const SPOT = { szel: 'a szélére szerelve', konzol: 'konzolon' };
  M.placeTip = (g) => (isSensor(g) ? (g.on ? `${elem(g.on.id).name}: ${SPOT[g.p.tarto]}. R: másképp, kattintás: lerakod, jobb gomb: mégse` : 'A padlón állványon áll. Egy szalagra vagy más elem oldalára mutatva felszereled. R: forgatás') : stack && stack.g === g ? `${stack.o.name} csatornához: ${stack.l[stack.i].name}. ${stack.l.length > 1 ? 'R: másképp, ' : ''}kattintás: lerakod, jobb gomb: mégse` : line && line.e === g && !g.on ? `Egy vonalban ezzel: ${line.o.name}. R: forgatás, T: beállítás, kattintás: lerakod` : '');
  // szabadon álló csatorna helye: a rácson, vagy egy közeli csatornával egy vonalban; line: amelyikhez igazodott
  let line = null; M.spot = (e, x, z) => { if (!isTray(e) || e.on) return null; const m = magnet(S().elems, e, x, z); line = m.to && { e, o: m.to }; return m; };
  // lerakás előtt megválasztott elhelyezés: falra is így kerül
  M.placeSet = (g, key) => { if (isTray(g) && /^(mod|irany|allas|alak)$/.test(key)) { const p = g.free || g.p; if (key !== 'alak') lastMode[p.alak] = modeOf(p); } };
  M.lift = (e, o) => liftOver(S().elems, e, o);
  // R: a falra vagy csatornára kerülő csatorna következő módja; true, ha volt mit váltani
  M.turnMount = (e, k = 1) => {
    if (isSensor(e)) { const o = e.on && elem(e.on.id); if (!o) return false; const g = looksOf(o), l = LOOKS[g], n0 = Math.max(0, lookNo(e, g)); for (let i = 1; i < l.length; i++) { const n = (n0 + (k > 0 ? i : l.length - i)) % l.length, q = perchAgain(e, l[n][0], l[n][1]); if (q) { lastLook[g] = n; Object.assign(e, q); return true; } } return true; }
    if (stack && stack.g === e && A.place === e) { const n = stack.l.length; stack.i = (stack.i + (k > 0 ? 1 : n - 1)) % n; lastStack = stack.l[stack.i].key; seat(e, stack.l[stack.i]); return true; }
    if (!isTray(e) || !e.on) return false; const host = elem(e.on.id), l = wallModes(e.p.alak), m0 = modeOf(e.p); if (!host) return false;
    for (let i = 1; i < l.length; i++) { const m = (m0 + (k > 0 ? i : l.length - i)) % l.length, q = reseat(host, e, l[m]); if (q) { lastMode[e.p.alak] = m; Object.assign(e, q); return true; } } return true;
  };
  // beállítás a Tulajdonságok lapon: a felszerelt csatorna ugyanott marad a falon
  M.reseat = (e, was) => { const host = isTray(e) && was.on && elem(was.on.id); if (!host) return; const q = reseat(host, was, Object.assign({}, e.p, { tarto: 'fal', h: e.p.h === was.p.h ? was.p.h : e.p.h })); if (!q) { release(e); return; } if (e.p.h !== was.p.h) { const w = slideSpot(host, Object.assign({}, e, q), q.x, q.z, e.p.h, null); if (w) Object.assign(q, w); } Object.assign(e, q); if (e.p.mod !== was.p.mod || e.p.irany !== was.p.irany || e.p.allas !== was.p.allas) lastMode[e.p.alak] = modeOf(e.p); };
  M.riders = (ids) => riders(S().elems, ids); M.settle = (ids) => { settle(S().elems, ids); if (ids.length) moveClips(S(), held); };
  let held = []; M.hold = (ids) => { held = ids.length ? holdClips(S(), ids.concat(M.riders(ids))) : []; };      // a mozgatott elemekre tett bilincsek
  // másolat: ha a hordozó is a másolatok közt van, azon marad, különben állványra kerül
  M.copied = (from, ids) => { from.forEach((s, i) => { const k = s.on ? from.findIndex((q) => q.id === s.on.id) : -1; const c = elem(ids[i]); if (k >= 0) c.on = Object.assign({}, s.on, { id: ids[k] }); else if (isTray(c) && c.p.tarto === 'fal') release(c); else if (isSensor(c)) unperch(c); }); M.settle([]); };
  const hold = (g) => { if (!g.free) { g.free = g.p; g.freeRot = g.rot; } };      // falról, csatornáról elnézve ezt kapja vissza
  M.onWall = (ev, g) => {
    if (isPlate(g)) { const q = mountOn(ev, g); if (q) { Object.assign(g, q); return true; } if (g.on || g.p.tarto !== 'allvany') release(g); return false; }
    if (isSensor(g)) {
      if (perched(g.p) && !g.on) unperch(g); if (g.p.tarto === 'felul') return false; const q = perchAt(ev, Object.assign({}, g, { p: g.free || g.p })); if (q) { hold(g); Object.assign(g, q); return true; }
      if (g.free) { g.p = g.free; g.rot = g.freeRot; g.free = null; delete g.on; } return false;
    }
    if (!isTray(g)) return false; const st = stackOn(ev, g); if (st) { hold(g); seat(g, st); return true; } const q = trayOn(ev, g, g.free || g.p);
    if (!q) { if (g.free) { g.p = g.free; g.rot = g.freeRot; g.free = null; delete g.on; } return false; } hold(g); Object.assign(g, q); return true;
  };
  // o: { e, x, z, rot, p, d: a fogás pontjától mért eltérés }; → a felszerelt elem új helye, vagy null, ha nem falon marad
  const OFF = 0.4;      // ennyivel a fal széle mellé célozva még rajta marad, távolabb elengedi
  M.dragWall = (o) => {
    const { e } = o; if (isSensor(e)) {
      if (e.on) o.up = Object.assign({}, e); if (!o.up) return null; const ev = W().on ? null : M.ev || null, w = perchAt(ev, e, o.up, e.id); if (w || !e.on) return w;
      // a pálya mellé célozva még rajta marad, távolabb elengedi
      view.setRay(ev); const f = faceOf(e), q = view.ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(vec3([f.n[0], 0, f.n[1]]), vec3([f.x, 0, f.z])), new THREE.Vector3()), h = elem(e.on.id); if (!q || !h) return null;
      const v = perch(h, q, { x: f.n[0], y: 0, z: f.n[1] }, e, { mod: e.p.tarto, turn: turnOf(e) }); return v && Math.hypot(v.x - q.x, v.z - q.z) < OFF + 0.4 && Math.abs(q.y - v.p.h / 16) < 1 ? v : null;
    }
    if (!mountable(e)) return null; const ev = W().on ? null : M.ev || null, tray = isTray(e), host = e.on && elem(e.on.id);
    if (tray) { const a = view.pick(ev, e.id), h = a && a.id && elem(a.id); if (h && h !== host && !isTray(h)) { const w = trayOn(ev, e, e.p, e.id); if (w) { o.d = null; return w; } } }
    if (host) { view.setRay(ev); const f = planeOf(e), q = view.ray.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(vec3(f.n), vec3(f.at)), new THREE.Vector3()); if (q) { if (!o.d) o.d = [e.x - q.x, e.p.h - q.y, e.z - q.z]; const t = [q.x + o.d[0], q.y + o.d[1], q.z + o.d[2]], w = slideSpot(host, e, t[0], t[2], t[1], S().elems); if (w && Math.hypot(w.x - t[0], w.p.h - t[1], w.z - t[2]) < OFF) return w; } }
    const w = tray ? trayOn(ev, e, e.p, e.id) : mountOn(ev, e, e.id); if (w) o.d = null; return w;
  };
  M.aim = (ev) => { if (ev) M.ptr(ev); hitAt = -1e9; if (A.unit) { aimUnit(); return; } if (!busy()) F.track(); setFocus(); };
  // a robot betanított pontja előbbre való, mint a mögötte lévő kábel vagy csatlakozó
  const onMark = () => !!view.marks && (F.walk || !!M.ev) && !!view.pickMark(F.walk ? null : M.ev);
  const setFocus = () => { M.focus = M.held() || !busy() && !!F.aim && !(F.aim.k === 'fal' && F.aim.over && F.aim.over.open) && !onMark(); over = slide || (M.focus || !busy()) && !onMark() && sensorAt() || null; if (over) M.focus = true; };
  function aimUnit() { slots.show(S().elems, A.unit); view.setRay(F.walk ? null : M.ev || null); const q = slots.pick(view.ray, look()); unitAt = q && (!F.walk || q.dist < REACH / 1000) ? q : null; }
  // true: a kattintás a szekrényé (vagy a kézben lévő egységé) volt
  M.down = (shift) => { M.aim(); if (A.unit || over || !M.focus) F.unselect(); if (A.unit) { if (unitAt) { const e = elem(unitAt.id), l = unitAt.label; mount(e, unitAt.k, unitAt.pct === undefined ? true : unitAt.pct); env.snd.hit('katt'); slots.show(S().elems, A.unit); if (!slots.n) { setUnit(null); toast(`${e.name}: ${l.toLowerCase()} felszerelve. Nincs több szabad hely.`, '', 2500); } } return true; } if (M.slideStart()) return true; if (!M.focus) return false; if (A.sel.length) H.picked(); F.down(shift); return true; };
  M.up = (click) => { if (slide) { const g = slide; slideEnd(true); if (!g.moved && click && W().on) W().open(g.e.id); return true; } if (!F.held) return false; F.up(click); return true; };
  M.drop = () => { if (A.unit) { setUnit(null); return true; } if (slide) { slideEnd(false); return true; } if (M.held()) { F.cancel(); return true; } M.aim(); const a = F.aim; if (a && a.k === 'port') { F.pull(a); return true; } return false; };
  M.drop0 = () => { setUnit(null); if (slide) slideEnd(false); if (M.held()) F.cancel(); };
  M.wheel = (k) => (W().on ? (M.focus || F.place) && F.wheel(k) : (F.place || F.sel && F.sel.k === 'kabel' && F.aim && F.aim.id === F.sel.id) && F.wheel(k));
  M.key = (e) => { const k = e.key.toLowerCase(); if (A.unit && k === 'escape') { e.preventDefault(); setUnit(null); return true; } if (slide && k === 'escape') { e.preventDefault(); slideEnd(false); return true; } if (over && !slide && (k === 'delete' || k === 'x' && !e.ctrlKey && !e.metaKey)) { e.preventDefault(); if (A.sim) toast('Leszerelni álló gépnél lehet.', 'warn'); else { mount(over.e, over.k, false); env.snd.hit('katt'); hall.renderSide(); } return true; } if (F.pop || M.focus || F.sel || k === 'v' && !e.ctrlKey && !e.metaKey) return F.panelKey(e); return false; };
  // Ctrl+V: amit legutóbb a szekrényben másoltál
  M.paste = () => { if (A.clip || !F.clip) return false; F.paste(); return true; };
  M.closePop = () => F.closePop();
  // ---- képkocka ----
  M.draw = (dt) => {
    const busyOn = G().on && G().on.k === 'elem'; if (rough && !busyOn && rev === view.rev) refresh(); else if (!busyOn && !F.held && rev === view.rev) polish(S(), 5);
    if (rev !== view.rev) { const g = G().on; if (!g || g.k !== 'elem') refresh(); else if (performance.now() - at > Math.max(THROTTLE, slow * 5)) { const doc = S().panel, c = cabinetOf(S()), ids = g.ids.concat(M.riders(g.ids)), on = (r) => ids.includes(r[0]) || ids.includes((sideOf(doc, r) || {}).id); refresh(g.ids.includes(c.id) ? [] : doc.cables.filter((x) => on(x.a) || on(x.b) || held.some((q) => q.c === x.id)).map((x) => x.id)); } }
    if (A.unit) aimUnit(); if (slide) slideTo(); F.drawPanel(dt, busy()); setFocus(); if (W().on) return; const hd = $('#hud'), pair = !A.unit && !over && !A.place && !!(F.aim && F.aim.port && F.aim.port.pair); F.chips(hd, pair); if (hd.className !== (pair ? 'hud pick' : 'hud')) hd.className = pair ? 'hud pick' : 'hud';
    const a = F.aim, st = $('#stage'), txt = A.place ? (isTray(A.place) || isSensor(A.place) ? M.placeTip(A.place) || ELEMENTS[A.place.type].tip : null) : A.unit ? M.hud().join('. ') : over ? M.hud().join('. ') : M.held() || M.focus && a && a.k !== 'fal' ? F.hudText().filter(Boolean).join('. ') : ''; if (txt !== null && $('#hint').textContent !== txt) $('#hint').textContent = txt;
    const c = over ? (slide && slide.moved ? 'grab' : 'hand') : M.held() ? (F.held && F.held.moved ? 'grab' : 'press') : M.focus && a && a.k !== 'fal' ? (a.k === 'elem' ? 'hand' : 'press') : ''; if (c || M.cls) st.className = M.cls = c;
  };
  const overHud = () => { const { e, k } = over; return [`${e.name}: ${rig(e).slots.find((s) => s.k === k).label.toLowerCase()}, a löket ${e.fit[k]} %-ánál`, slide ? 'Engedd el a helyén. Jobb gomb: mégse' : 'Húzás: csúsztatás a hengeren, X: leszerelés']; };
  M.hud = () => (over && !A.unit ? overHud() : A.unit ? [unitAt ? `${elem(unitAt.id).name}: ${unitAt.label}` : UNITS[A.unit].name, unitAt ? 'Kattintás: felszereled. Jobb gomb: kész' : A.unit === 'hengererz' ? 'Mutass egy munkahenger zöld hornyára, oda pattan, ahová célzol. Jobb gomb: kész' : 'A zöld helyek valamelyikére szerelhető. Jobb gomb: kész'] : F.hudText());
  M.hot = () => !!(A.unit ? unitAt : over || F.aim && F.aim.k !== 'fal');
  // ---- katalógus: Gép | Szekrény ----
  const seg = (f) => h('span', { class: 'seg wide', role: 'group', 'aria-label': 'Mit teszünk le' }, [['gep', 'Gép'], ['panel', 'Szekrény']].map(([k, l]) => h('button', { 'data-pal': k, class: M.pal === k ? 'on' : '', onclick: () => { M.pal = k; f(); } }, l)));
  const unitCards = (go) => h('div', {}, h('h3', {}, 'Felszerelhető egységek'), h('div', { class: 'cards' }, Object.entries(UNITS).map(([k, u]) => h('button', { class: 'card' + (A.unit === k ? ' on' : ''), 'data-unit': k, title: u.desc, disabled: !!A.sim, onclick: () => go(k) }, h('img', { src: icon(k), alt: '' }), u.name))));
  const icons = {}; function icon(k) { if (!icons[k]) { const c = h('canvas', { width: 64, height: 48 }), g = c.getContext('2d'); g.imageSmoothingEnabled = false; const r = (x, y, w, q, col) => { g.fillStyle = col; g.fillRect(x, y, w, q); }; if (k === 'motor') { r(10, 12, 30, 26, '#2f6fb5'); for (const x of [15, 23, 31]) r(x, 12, 3, 26, '#24578f'); r(40, 15, 8, 20, '#23292e'); r(48, 22, 8, 6, '#b4bdc4'); r(14, 38, 22, 4, '#1b2023'); } else if (k === 'erzekelo') { r(16, 16, 26, 18, '#23292e'); r(16, 12, 26, 4, '#e5a01c'); r(42, 20, 7, 10, '#b4bdc4'); r(12, 20, 4, 10, '#d0342c'); } else if (k === 'hengererz') { r(12, 20, 34, 9, '#23292e'); r(12, 14, 12, 6, '#23292e'); r(37, 22, 5, 5, '#f0a020'); r(6, 23, 6, 3, '#101416'); } else if (k === 'fojto') { r(22, 18, 12, 24, '#23292e'); r(20, 38, 16, 5, '#c79a3a'); r(34, 23, 12, 9, '#2b7fd0'); r(25, 8, 6, 10, '#b4bdc4'); } else { r(28, 6, 8, 16, '#b4bdc4'); r(20, 22, 24, 8, '#2f6fb5'); r(24, 30, 16, 5, '#23292e'); r(20, 35, 24, 5, '#101416'); } icons[k] = c.toDataURL(); } return icons[k]; }
  const cats = (seg_, gep, panel, unit) => [seg_, ...(M.pal === 'gep' ? [unitCards(unit), ...gep()] : panel())];
  M.cat = (hallCards) => cats(seg(hall.renderCat), hallCards, () => F.catCards(), M.takeUnit);
  M.palette = (hallCards, close, redraw) => cats(seg(redraw), hallCards, () => F.cards((t) => ({ onclick: () => { close(); F.startPlace(t); } })), (u) => { close(); M.takeUnit(u); });
  M.palAt = () => { const p = view.cam.position; M.pal = S().elems.some((c) => isCabinet(c) && Math.hypot(p.x - c.x, p.z - c.z) < (c.type === CABINET ? 3.2 : 1.8)) ? 'panel' : 'gep'; };
  // ---- tulajdonságok: felszerelés és csatlakozók ----
  M.pane = (p, e, run, live) => {
    if (isPlate(e)) { const o = e.on && elem(e.on.id); p.append(h('h4', {}, 'Rögzítés'), h('p', { id: 'plate-on' }, o ? `Felszerelve erre: ${o.name}. Vele együtt mozog.` : 'Saját állványon áll. Húzd egy szalag lábára, henger állványára vagy falra, és felszereljük rá.'), ...(o ? [h('div', { class: 'row' }, h('button', { id: 'plate-off', disabled: run, onclick: () => hall.free(e.id, () => takeOff(e)) }, 'Leszerelés állványra'))] : [])); }
    if (isTray(e)) { const o = e.on && elem(e.on.id); p.append(h('h4', {}, 'Rögzítés'), h('p', { id: 'plate-on' }, o ? `Felszerelve erre: ${o.name}, ${MODE_NAME(e.p)}. Vele együtt mozog. Az R billentyű váltja, hogyan áll rajta.` : e.p.h > 0 ? 'Saját állványon áll. Falra vagy keretre húzva felszereljük rá.' : 'A padlón fekszik. Falra vagy keretre húzva felszereljük rá.'), ...(o ? [h('div', { class: 'row' }, h('button', { id: 'tray-turn', disabled: run, onclick: () => hall.free(e.id, () => M.turnMount(e)) }, 'Másképp (R)'), h('button', { id: 'plate-off', disabled: run, onclick: () => hall.free(e.id, () => takeOff(e)) }, 'Leszerelés állványra'))] : [])); }
    if (isSensor(e)) p.append(h('p', { id: 'plate-on' }, e.on ? `Felszerelve erre: ${elem(e.on.id).name}, ${SPOT[e.p.tarto]}. Vele együtt mozog, és húzva csúsztatható rajta. Az R billentyű váltja, hogyan áll.` : 'Lerakáskor egy szalagra vagy más elem oldalára mutatva állvány nélkül is felszereled.'));
    const r = rig(e), n = missing(e).length, doc = S().panel, own = r.slots.filter((s) => s.num); if (own.length) p.append(h('h4', {}, 'Felszerelés'), h('div', { class: 'stat fit' }, own.flatMap((s) => { const on = mounted(e, s.k); return [h('span', { class: on ? '' : 'bad' }, s.label), h('span', {}, h('button', { 'data-fit': s.k, disabled: run, onclick: () => { mount(e, s.k, !on); hall.renderSide(); } }, on ? 'Leszerelés' : 'Felszerelés')), ...(on && s.num ? [h('span', {}, s.what), h('span', { class: 'u' }, h('input', { type: 'number', 'data-num': s.k, min: s.num[0], max: s.num[1], step: s.step, value: e.fit[s.k], onchange: (ev) => { if (ev.target.value !== '') tune(e, s.k, +ev.target.value); ev.target.value = e.fit[s.k]; } }), h('span', {}, s.unitName))] : [])]; })),
      n > 1 ? h('div', { class: 'row' }, h('button', { id: 'fit-all', class: 'pri', disabled: run, onclick: () => { M.mountAll([e]); hall.renderSide(); } }, 'Minden felszerelése')) : '');
    const l = [...socketsOf(e), ...airOf(e).map((a) => Object.assign({ kind: 'air' }, a)), ...r.ports]; if (l.length) { const st = h('div', { class: 'stat' }); p.append(h('h4', {}, 'Csatlakozók'), st);
      for (const q of l) { const c = doc.cables.find((x) => (x.a[0] === e.id && x.a[1] === q.k) || (x.b[0] === e.id && x.b[1] === q.k)), v = h('span', {}); st.append(h('span', {}, `${q.k} ${q.kind === 'air' ? q.label.replace(/^\w+ /, '') : q.label || ''} (${{ air: 'levegő', m8: 'M8', m12: 'M12', m23: 'M23', hc: '26 pólus', pwr: '24 V táp', net: 'hálózat', bus: 'RS485' }[q.kind]})`), v); const f = () => { const w = F.sim.st.get(e.id), t = !c ? 'nincs bekötve' : q.kind === 'air' ? Math.max(0, F.sim.press(e.id + '.' + q.k)).toFixed(1).replace('.', ',') + ' bar' : q.sigs ? (w && w.el['P:' + q.k] ? '24 V rendben' : 'nincs 24 V') : 'bekötve'; if (v.textContent !== t) { v.textContent = t; v.className = !c || t === 'nincs 24 V' ? 'bad' : ''; } }; f(); live.push(f); } }
    const sg = signalsOf(e); if (sg.length) { const st = h('div', { class: 'stat' }); p.append(h('h4', {}, 'Jelek'), st); for (const s of sg) { const v = h('span', { class: 'val' }); st.append(h('span', {}, s.label), h('span', {}, v)); const f = () => hall.paint(v, e.id + '.' + s.key); f(); live.push(f); } }
  };
  M.scenePane = (p) => { const chk = (id, l, v, f) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', id, checked: v, onchange: (ev) => f(ev.target.checked) }), l), n = S().elems.filter((e) => missing(e).length);
    p.append(chk('m-show', 'Nyomás mutatása a csövek színével', F.show, (v) => { F.show = v; }), chk('m-amps', 'Áram mutatása a vezetékeken (V)', F.amps, F.setAmps), h('h4', {}, 'Kábelek és felszerelés'), h('div', { class: 'row' }, h('button', { id: 'm-tidy', disabled: !S().panel.cables.length, title: 'A szekrényben derékszögű, bilincselt nyomvonal, a szekrényeken kívül közös köteg vagy kábelcsatorna', onclick: () => F.tidyAll() }, 'Minden kábel elrendezése'), n.length ? h('button', { id: 'm-fit', disabled: !!A.sim, onclick: () => M.mountAll(n) }, `Hiányzó egységek felszerelése (${n.length} elem)`) : ''),
      h('p', {}, 'Tedd le a gép elemeit, szereld a hengerekre az érzékelőket és a fojtószelepeket, majd kösd be őket a gépszekrénybe vagy egy kis szekrény I/O szigetére: kattints egy csatlakozóra, utána a másikra. A szekrényen kívüli kábelt megfogva kábelenként rendezheted, a kábelátvezetőjét megfogva áthúzhatod. A hiányzó bekötéseket az Ellenőrzés sorolja fel.')); };
  // a kisebbre vett szekrényben is el kell férnie mindennek
  M.fits = () => { syncField(S()); const l = clashAllBoards(S().panel); return l ? `${l} nem férne el a szerelőlapon. Előbb tedd arrébb.` : ''; };
  M.isCab = (id) => { const e = elem(id); return !!e && e.type === CABINET; };
  M.catalog = (t, d) => (A.mester ? !d.hall && t !== CABINET : !d.mester);
  M.elemsChanged = (s) => JSON.stringify(JSON.parse(s).elems) !== JSON.stringify(S().elems);
  // tesztekhez: egy elem csatlakozói, a kézben lévő egység első szabad helye
  M.ports = (it) => PARTS[it.type].ports(it.p).map((q) => ({ k: q.k, kind: q.kind, x: q.x, y: q.y, z: q.z })); M.freeSlot = () => { const m = slots.g.children[0]; return m && { id: m.userData.id, k: m.userData.k, x: m.position.x, y: m.position.y, z: m.position.z }; };
  M.setMode = (m) => { if (m !== 'plc' || !F.plc) A.tab = 'plc'; F.setMode(m); };
  return M;
}
