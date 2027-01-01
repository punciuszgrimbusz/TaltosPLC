// Séta a csarnokban: belső nézet, járás a járószinteken, kezelés célkereszttel.
// Mértékek cellában (1 cella = 16 voxel); a látogató kb. két cella magas, így a gombok és a pályák derékmagasságban vannak.
import { ELEMENTS, signalsOf } from './elements.js';
import { boxTop, solidsOf } from './collide.js';
import { V } from './voxel.js';
import { DT } from './sim.js';
import { carry } from './grab.js';
import { why } from './scara.js';

export const BODY = { r: 0.21, stand: 1.95, duck: 1.1, step: 0.32, jump: 4.6, g: 12.5 };
const EYE = 0.17, EDGE = 19.7, REACH = 5, SPEED = 2.4, RUN = 5, FOV = 62, ZOOM = 20, E = 1e-4;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// A látogató mozgása, megjelenítés nélkül. m = { x, z, feet, vy, h, ground, on }
export class Walker {
  constructor() { this.m = { x: 0, z: 6, feet: 0, vy: 0, h: BODY.stand, ground: true, on: null }; this.solids = []; }
  top(x, z, y0, y1) { const r = BODY.r; return boxTop(this.solids, x - r, y0, z - r, x + r, y1, z + r); }
  // szabad hely a pont közelében, a padlón
  spot(x, z) {
    const m = this.m; m.feet = m.vy = 0; m.h = BODY.stand;
    for (let q = 0; q < 14; q += 0.35) for (let a = 0; a < (q ? 12 : 1); a++) { const px = clamp(x + q * Math.cos(a * Math.PI / 6), -EDGE, EDGE), pz = clamp(z + q * Math.sin(a * Math.PI / 6), -EDGE, EDGE); if (!this.top(px, pz, E, m.h)) { m.x = px; m.z = pz; return; } }
  }
  // ha közben odaépült valami
  unstick() { const m = this.m; if (this.top(m.x, m.z, m.feet + E, m.feet + BODY.duck)) this.spot(m.x, m.z); }
  shift(dx, dz) {
    const m = this.m;
    for (const [ax, az] of [[dx, 0], [0, dz]]) {
      if (!ax && !az) continue; const x = clamp(m.x + ax, -EDGE, EDGE), z = clamp(m.z + az, -EDGE, EDGE), t = this.top(x, z, m.feet + E, m.feet + m.h);
      if (t) { if (!m.ground || t.top > m.feet + BODY.step || this.top(x, z, t.top + E, t.top + m.h)) continue; m.feet = t.top; }
      m.x = x; m.z = z;
    }
  }
  step(dt, dx, dz, duck, jump) {
    const m = this.m, want = duck ? BODY.duck : BODY.stand;
    // felállni csak akkor lehet, ha van hely a fej fölött
    if (want <= m.h || !this.top(m.x, m.z, m.feet + E, m.feet + want)) m.h = want;
    if (jump && m.ground) { m.vy = BODY.jump; m.ground = false; }
    this.shift(dx, dz);
    if (m.vy > 0) {
      const up = m.vy * dt; if (this.top(m.x, m.z, m.feet + m.h, m.feet + m.h + up)) m.vy = 0; else m.feet += up;
      m.vy -= BODY.g * dt; m.ground = false; m.on = null; return;
    }
    // talaj: állva a lefelé eső fokot is követi, zuhanva az útjába kerülő első felületre érkezik
    const down = m.ground ? BODY.step : Math.max(0.02, -m.vy * dt), t = this.top(m.x, m.z, m.feet - down, m.feet + (m.ground ? BODY.step : E)), y = t ? t.top : 0;
    if (t && y > m.feet - down || !t && m.feet - down <= 0) { if (y <= m.feet || !this.top(m.x, m.z, y + E, y + m.h)) m.feet = Math.max(0, y); m.vy = 0; m.ground = true; m.on = t ? t.e : null; return; }
    m.ground = false; m.on = null; m.vy -= BODY.g * dt; m.feet = Math.max(0, m.feet + Math.max(m.vy * dt, -down));
  }
}

export function createWalk(env) {
  const { A, view, h, $, toast, grab } = env, canvas = view.r.domElement, w = new Walker(), m = w.m;
  const W = { on: false, pop: null, aim: null, mark: null, keys: new Set(), zoom: false, duck: false, yaw: 0, pitch: -0.08, fov: FOV, w };
  const P = () => (A.mester ? A.mester : null);      // Mester mód: a gépszekrény szerelése (mester/ui.js)
  let left = null, rev = -1, statics = [], eye = BODY.stand - EYE, foot = 0, aimAt = 0, held = null;
  const elem = (id) => A.scene.elems.find((e) => e.id === id);

  function lock() {
    const bad = () => { if (document.pointerLockElement !== canvas) { if (W.on) set(false); toast('A böngésző most nem engedi befogni az egeret. Próbáld újra egy másodperc múlva.', 'warn'); } };
    if (!canvas.requestPointerLock) { bad(); return; }
    try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(bad); } catch (e) { bad(); }
  }
  function solids() { if (rev !== view.rev) { rev = view.rev; const g = grab.on && grab.on.k === 'elem' ? grab.on.ids : []; statics = solidsOf((P() ? P().solid(A.scene.elems) : A.scene.elems).filter((e) => !g.includes(e.id))); w.solids = statics; w.unstick(); } }
  // Séta és szabad kamera közt a hely és a nézési irány megmarad, csak a magasság változik. Be: a kamera alá, ugyanarra a pontra nézve; ha közben a kamera nem mozdult, oda, ahol abbamaradt.
  const same = (a, b) => !!a && a.pos.every((v, i) => Math.abs(v - b.pos[i]) < 0.06) && a.target.every((v, i) => Math.abs(v - b.target[i]) < 0.06);
  function start() {
    const c = view.getCam(); solids(); if (left && left.out && same(left.out, c)) { Object.assign(m, left.m, { vy: 0 }); w.unstick(); W.yaw = left.yaw; W.pitch = left.pitch; foot = m.feet; return; }
    w.spot(clamp(c.pos[0], -EDGE, EDGE), clamp(c.pos[2], -EDGE, EDGE)); let dx = c.target[0] - m.x, dz = c.target[2] - m.z; const d = Math.hypot(dx, dz); if (d < 0.4) { dx = c.target[0] - c.pos[0]; dz = c.target[2] - c.pos[2]; }
    if (Math.hypot(dx, dz) > 1e-3) W.yaw = Math.atan2(-dx, -dz); W.pitch = clamp(Math.atan2(c.target[1] - m.feet - BODY.stand + EYE, Math.max(1.2, d)), -1, 0.6); foot = m.feet; left = { in: c, x: m.x, z: m.z, yaw: W.yaw, pitch: W.pitch };
  }
  // Ki: a kamera a látogató fölé emelkedik a korábbi magasságába, és arra néz, amire a látogató nézett
  function out() {
    const c = view.getCam(), l = left; if (l && l.in && Math.hypot(m.x - l.x, m.z - l.z) < 0.05 && Math.abs(W.pitch - l.pitch) + Math.abs(Math.sin(W.yaw - l.yaw)) < 0.01) { left = { out: c, ...now() }; return c; }
    const a = view.pick(null), e = view.cam.position, hd = clamp(a ? Math.hypot(a.point.x - e.x, a.point.z - e.z) : W.pitch < -0.05 ? e.y / Math.tan(-W.pitch) : 6, 1.5, 8), t = [e.x - Math.sin(W.yaw) * hd, 0, e.z - Math.cos(W.yaw) * hd];
    const y = Math.max(0, e.y + Math.tan(W.pitch) * hd), h = Math.max(e.y, Math.min(c.pos[1], y + hd * 1.5)); t[1] = Math.min(y, h - 0.1 * hd); return { pos: [e.x, h, e.z], target: t };
  }
  const now = () => ({ m: { x: m.x, z: m.z, feet: m.feet, h: m.h, ground: m.ground, on: null }, yaw: W.yaw, pitch: W.pitch });
  function set(v) {
    if (W.on === v) return; release(); const c = v ? null : out(), was = now(); W.on = v; W.keys.clear(); W.zoom = W.duck = false; $('#app').classList.toggle('walk', v); view.ctl.enabled = !v && A.world === 'gyar';
    if (v) { A.sel = []; view.select([]); start(); solids(); W.fov = FOV; camera(); view.resize(); } else { shut(); W.aim = W.mark = null; view.setBots([]); view.setHot(null); view.walkCam(null); view.setCam(c); left = { out: view.getCam(), ...was }; $('#hud').className = 'hud'; if ($('#tips')) $('#tips').remove(); view.resize(); if (!v && document.pointerLockElement === canvas) document.exitPointerLock(); }
    env.render();
  }
  const camera = () => view.walkCam({ x: m.x, y: foot + eye, z: m.z, yaw: W.yaw, pitch: W.pitch, fov: W.fov });

  // az emelő kocsija a szimuláció szerint mozog, fel lehet rá állni
  function movers() {
    if (!A.sim) { w.solids = statics.concat(A.scene.elems.filter((e) => e.type === 'emelo').map((e) => cage(e, 0))); return; }
    w.solids = statics.slice(); for (const e of A.scene.elems) if (e.type === 'emelo') { const i = A.sim.byId.get(e.id); w.solids.push(cage(e, i ? i.pos : 0)); }
  }
  const cage = (e, up) => { const L = e.p.len * 16, [a, b] = e.rot % 2 ? [16, L] : [L, 16]; return { e, x: Math.round(e.x / V) - a / 2, y: Math.round(e.p.h - 6 + up / V), z: Math.round(e.z / V) - b / 2, w: a, h: 6, d: b }; };
  // futó egyenes pályán állva a látogató is halad
  function carried(dt) {
    const e = m.on, i = e && A.sim && A.playing && /^(szalag|gorgos|lejto)$/.test(e.type) && A.sim.byId.get(e.id); if (!i) return [0, 0];
    const d = (i.move - i.prevMove) / DT * dt * A.speed, a = e.rot * Math.PI / 2; return [d * Math.cos(a), -d * Math.sin(a)];
  }
  function step(dt) {
    const k = W.keys, on = (...c) => c.some((x) => k.has(x)), f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), s = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), l = Math.hypot(f, s) || 1, v = W.pop ? 0 : (on('ShiftLeft', 'ShiftRight') ? RUN : SPEED) * (m.h < BODY.stand ? 0.6 : 1) * dt / l;
    solids(); movers(); const c = carried(dt);
    w.step(dt, (s * Math.cos(W.yaw) - f * Math.sin(W.yaw)) * v + c[0], (-f * Math.cos(W.yaw) - s * Math.sin(W.yaw)) * v + c[1], W.duck, k.has('jump')); k.delete('jump');
    eye += (m.h - EYE - eye) * Math.min(1, dt * 12); foot = m.ground ? foot + (m.feet - foot) * Math.min(1, dt * 14) : m.vy > 0 || foot < m.feet ? m.feet : Math.max(m.feet, foot + Math.min(0, m.vy * dt));
    const z = W.zoom ? ZOOM : FOV; W.fov += (z - W.fov) * Math.min(1, dt * 14); if (Math.abs(W.fov - z) < 0.05) W.fov = z;
    camera(); if (!W.pop) look();
  }
  // ---- célkereszt ----
  function look() {
    if (held && (held.k === 'elem' || held.k === 'mark')) {
      // rövid kattintás: beállítások; ha közben elfordulsz vagy továbbmész, viszed magaddal
      const g = held, c = view.cam.position; if (!grab.on && Math.abs(W.pitch - g.pitch) + Math.abs(Math.sin(W.yaw - g.yaw)) > 0.02 || !grab.on && Math.hypot(c.x - g.cam.x, c.z - g.cam.z) > 0.12) { if (g.k === 'mark') grab.mark(g.id, g.n, g.from); else { A.sel = [g.id]; view.select(A.sel); grab.elems([g.id], g.from); } }
      if (grab.on) grab.to(g.at(c, W.yaw, W.pitch)); hud(); return;
    }
    if (A.place) { env.movePlace(null); W.aim = null; hud(); return; }
    if (P() && (P().focus || A.unit) && !held) { W.aim = W.mark = null; view.setHot(null); hud(); return; }
    if (held && held.k === 'part') { const d = new (view.cam.position.constructor)(); view.cam.getWorldDirection(d); const c = view.cam.position; if (A.sim) A.sim.grab = { q: held.q, to: { x: clamp(c.x + d.x * held.d, -19, 19), y: clamp(c.y + d.y * held.d, 0.3, 7), z: clamp(c.z + d.z * held.d, -19, 19) } }; hud(); return; }
    const now = performance.now(); if (now - aimAt > 40) { aimAt = now; const a = view.pick(null); W.aim = a && a.dist < REACH ? a : null; mark(); if (held && held.k === 'touch' && W.aim && W.aim.uv && W.aim.id === held.id) held.c.move(...W.aim.uv); } hud();
  }
  // a megnézett robot pontjai addig látszanak, amíg a közelében vagy, vagy meg nem nézel egy másikat
  function mark() {
    const e = W.aim && W.aim.id && elem(W.aim.id), c = view.cam.position; if (e && e.type === 'scara') W.bot = e.id;
    const b = W.bot && elem(W.bot); if (!b || Math.hypot(b.x - c.x, b.z - c.z) > b.p.reach + 5) W.bot = null; view.setBots(W.bot ? [W.bot] : []);
    const k = view.pickMark(null); W.mark = k && k.dist < REACH + 1 ? k : null; view.setHot(W.mark);
  }
  const tunes = (k) => ELEMENTS[A.place.type].params.find((q) => q.key === k && (!q.show || q.show(A.place.free || A.place.p)));
  // állandó, halvány emlékeztető a kép alján
  function tips() {
    let o = $('#tips'); if (!o) { o = h('div', { id: 'tips' }); $('#stage').append(o); }
    const l = A.place && !W.pop ? [['T', 'beállítás'], ...(tunes('len') ? [['Shift + görgő', 'hossz']] : []), ...(tunes('h') ? [['Ctrl + görgő', 'magasság']] : []), ['R', 'forgatás'], ['Jobb gomb', 'mégse']] : W.pop || A.place || grab.on || A.unit || P() && P().held() ? [] : A.sim ? [['F5', A.playing ? 'szünet' : 'folytatás'], ['Shift+F5', 'leállítás és építés'], ['Tab', 'kilépés']] : [['E', 'új elem'], ['Kattintás', 'beállítás'], ['Nyomva tartva', 'áthelyezés'], ['R', 'forgatás'], ['F5', 'indítás'], ...(P() ? [['T', 'kábel elrendezése'], ['X', 'kihúzás']] : []), ['Tab', 'kilépés']], k = l.join();
    if (o.dataset.k !== k) { o.dataset.k = k; o.replaceChildren(...l.map(([a, b]) => h('span', {}, h('b', {}, a), ' ' + b))); }
  }
  const num = (v) => String(v).replace('.', ',').replace('-', '−');
  function hud() {
    tips();
    const e = $('#hud'), a = W.aim, el = a && a.id && elem(a.id), d = el && ELEMENTS[el.type]; let t = '', s = '', hit = false;
    if (W.pop) { /* a beállítóablak beszél */ } else if (P() && (A.unit || P().focus) && !held && !A.place) { [t, s] = P().hud(); hit = P().hot(); } else if (A.place) { { const q = tunes('len'); t = ELEMENTS[A.place.type].name + (q ? `, ${num(A.place.p.len)} ${q.unit}` : ''); } s = A.place.hit ? `Itt nem fér el: ütközik ezzel: ${A.place.hit.name}` : P() && P().placeTip(A.place) || ELEMENTS[A.place.type].tip || 'Kattints a helyére. R vagy görgő: forgatás, Shift + kattintás: több, jobb gomb: mégse'; }
    else if (grab.on && grab.on.k === 'mark') { const q = grab.point(), w = grab.why(); t = `${q.n}. ${q.name}`; s = w ? `Nem érhető el: ${w}` : `X ${num(q.x)}, Z ${num(q.z)}, ${num(q.rot)}°. R vagy görgő: forgatás, engedd el a helyén, jobb gomb: mégse`; hit = true; }
    else if (grab.on) { const o = grab.on, n = o.org[0].e; t = n.name; s = o.bad ? `Itt nem fér el: ütközik ezzel: ${(o.bad[0] === n ? o.bad[1] : o.bad[0]).name}` : 'R vagy görgő: forgatás, engedd el a helyén, jobb gomb: mégse'; hit = true; }
    else if (W.mark && elem(W.mark.id) && !held) { const b = elem(W.mark.id), q = b.p.points.find((x) => x.n === W.mark.n), w = q && why(b.p, q); if (q) { t = `${q.n}. ${q.name}`; s = (w ? `Nem érhető el: ${w}. ` : '') + 'Tartsd nyomva, és húzd a helyére'; hit = true; } }
    else if (held && held.k === 'part') { t = held.q.spec.name; s = 'Engedd el, ahová szánod'; hit = true; } else if (a && a.part) { t = a.part.spec.name; s = 'Tartsd nyomva a gombot: megfogod'; hit = true; }
    else if (d && A.sim && a.uv) { t = el.name; s = 'Kattintás: a képernyő kezelése'; hit = true; }
    else if (d && A.sim) { const sg = signalsOf(el).filter((q) => q.dir === 'I' || d.byPlace); t = el.name; s = d.press ? (d.press === 'hold' ? 'Tartsd nyomva' : 'Kattintás: átváltás') : sg.map((q) => `${q.label}: ${A.sim.value(el.id + '.' + q.key)}`).join(', ') || 'Kattintás: beállítások'; hit = !!d.press; }
    else if (d) { t = `${el.name}: ${d.name}`; s = 'Kattintás: beállítások, nyomva tartva: áthelyezés'; hit = true; }
    const cls = 'hud walk' + (hit ? ' hit' : ''), q = t + '\n' + s; if (e.className !== cls) e.className = cls; if (e.dataset.t !== q) { e.dataset.t = q; e.querySelector('.t').textContent = t; e.querySelector('.s').textContent = s; } if (P()) P().F.chips(e, !W.pop && !A.place && !held && P().focus);
  }
  function down(shift) {
    if (A.place) { env.movePlace(null); env.putPlace(shift); return; }
    if (P() && P().down(shift)) return;
    const hold = (k, a) => { const c = view.cam.position.clone(); held = { k, id: a.id, n: a.n, from: a.point.clone(), at: carry(a.point, c, W.pitch), cam: c, yaw: W.yaw, pitch: W.pitch }; };
    mark(); if (W.mark) { hold('mark', W.mark); return; }
    const a = view.pick(null); if (!a) return;
    if (a.part) { if (a.dist < REACH && A.sim) held = { k: 'part', q: a.part, d: Math.max(1.2, a.dist) }; return; }
    const d = ELEMENTS[elem(a.id).type]; if (A.sim) { const c = a.uv && a.dist < REACH && A.hmi.get(a.id); if (c) { if (c.press(...a.uv)) held = { k: 'touch', c, id: a.id }; return; } if (d.press && a.dist < REACH) { held = { k: 'press', id: a.id }; A.sim.press(a.id, true); } else if (!d.press && a.dist < REACH) open(a.id); return; }
    if (a.dist < REACH) hold('elem', a);
  }
  // click: az egérgomb rendes elengedése (különben kilépés, elvesztett fókusz: minden vissza a helyére)
  function release(click) {
    if (P() && !held && P().up(click)) return;
    const g = held; held = null;
    if (g && (g.k === 'elem' || g.k === 'mark')) { if (grab.on) { grab.end(click === true); rev = -1; A.sel = []; view.select([]); } else if (click === true) open(g.id); return; }
    if (g && g.k === 'touch') { g.c.release(); return; } if (!g || !A.sim) return; if (g.k === 'part') A.sim.grab = null; else A.sim.press(g.id, false);
  }
  // jobb gomb, Esc: a kézben lévő dolog elengedése
  function drop() { if (grab.on) release(); else if (A.place || !P() || !P().drop()) env.cancelPlace(); }

  // ---- beállítóablak: a Tulajdonságok lap ugyanazokkal a mezőkkel; az egér közben szabad, a nézet marad ----
  function open(id) {
    W.pop = id; W.keys.clear(); W.zoom = false; A.sel = [id]; if (document.pointerLockElement === canvas) document.exitPointerLock();
    $('#stage').append(h('div', { id: 'pop', class: 'gyar', role: 'dialog', 'aria-label': 'Beállítások: ' + elem(id).name })); fill(); hud();
    const f = $('#pop [data-p]') || $('#pop input'); if (f) { f.focus(); if (f.select) f.select(); }
  }
  // a kézben lévő elem beállítása lerakás előtt
  function openPlace() { W.pop = '+'; W.keys.clear(); W.zoom = false; if (document.pointerLockElement === canvas) document.exitPointerLock(); $('#stage').append(h('div', { id: 'pop', class: 'gyar', role: 'dialog', 'aria-label': 'Beállítás lerakás előtt' })); fill(); hud(); const f = $('#pop [data-p]'); if (f) { f.focus(); if (f.select) f.select(); } }
  // elempaletta: a kiválasztott elem a kézbe kerül
  function palette() {
    if (A.sim && !P()) { toast('Építeni álló gépnél lehet. Leállítás: Shift + F5.', 'warn'); return; } if (A.place) env.cancelPlace(); if (P()) P().drop0();
    W.pop = '*'; W.keys.clear(); W.zoom = false; if (document.pointerLockElement === canvas) document.exitPointerLock();
    const o = h('div', { id: 'pop', class: 'pal', role: 'dialog', 'aria-label': 'Elempaletta' }), cards = () => env.cards((t) => ({ onclick: () => { close(); env.startPlace(t); } }));
    const put = () => o.replaceChildren(h('button', { id: 'pop-x', title: 'Bezárás (Esc)', 'aria-label': 'Bezárás', onclick: () => close() }, '✕'), h('h2', {}, 'Mit tegyünk le?'), ...(P() ? P().palette(cards, close, put) : cards()));
    if (P()) P().palAt(); put(); $('#stage').append(o); hud();
  }
  function fill() {
    if (!W.pop || W.pop === '*' || W.pop === '#') return; const pl = W.pop === '+'; if (pl ? !A.place : !elem(W.pop) || A.sel[0] !== W.pop || A.place) { close(); return; }
    const o = $('#pop'), keep = o.scrollTop, act = o.contains(document.activeElement) ? document.activeElement.dataset.p : null, p = h('div', { class: 'pane' }); env.pane(p);
    o.replaceChildren(h('button', { id: 'pop-x', title: 'Bezárás (Esc)', 'aria-label': 'Bezárás', onclick: () => close() }, '✕'), p, h('p', { class: 'back' }, pl ? 'Esc vagy kattintás a képre: vissza, utána kattints a helyére' : 'Esc vagy kattintás a képre: vissza a sétához')); o.scrollTop = keep; const f = act && o.querySelector(`[data-p="${act}"]`); if (f) f.focus();
  }
  W.open = open;
  function shut() { if (!W.pop) return; if (W.pop === '#') { P().closePop(); return; } const a = document.activeElement, o = $('#pop'); if (o && a && o.contains(a)) a.blur(); W.pop = null; A.sel = []; view.select([]); if ($('#pop')) $('#pop').remove(); }
  // a szekrény elemének beállítóablaka (fal/ui.js) nyílik vagy csukódik
  function panelPop(v) { W.pop = v ? '#' : null; W.keys.clear(); W.zoom = false; hud(); }
  function close() { if (!W.pop) return; if (W.pop === '#') { P().closePop(); return; } shut(); if (W.on) lock(); }

  // ---- egér és billentyűk ----
  const active = () => W.on && A.world === 'gyar';
  canvas.addEventListener('mousedown', (e) => { if (!active()) return; env.audio(); if (W.pop) { e.preventDefault(); close(); return; } if (e.button === 0) { release(); down(e.shiftKey); } else if (e.button === 2) drop(); else e.preventDefault(); });
  window.addEventListener('mouseup', (e) => { if (active() && e.button === 0) release(true); });
  canvas.addEventListener('mousemove', (e) => { if (!active() || W.pop) return; const s = 0.0021 * W.fov / FOV, c = (v) => clamp(v, -250, 250); W.yaw = Math.atan2(Math.sin(W.yaw - c(e.movementX) * s), Math.cos(W.yaw - c(e.movementX) * s)); W.pitch = clamp(W.pitch - c(e.movementY) * s, -1.5, 1.5); });
  canvas.addEventListener('wheel', (e) => { if (!active()) return; e.preventDefault(); if (grab.on && e.deltaY) grab.turn(e.deltaY > 0 ? 1 : -1); else if (P() && !W.pop && !A.place && e.deltaY) P().wheel(Math.sign(e.deltaY)); else if (A.place && !W.pop && (e.shiftKey || e.ctrlKey || e.metaKey)) { const d = e.deltaY || e.deltaX; if (d) env.tune(e.shiftKey ? 'len' : 'h', d > 0 ? -1 : 1); } else if (A.place && e.deltaY) for (let i = e.deltaY > 0 ? 1 : 3; i; i--) env.rotate(); }, { passive: false });
  document.addEventListener('pointerlockchange', () => { if (A.world !== 'gyar') return; const l = document.pointerLockElement === canvas; if (!l && W.pop) return; if (l !== W.on) set(l); });
  window.addEventListener('keyup', (e) => { W.keys.delete(e.code); if (e.code === 'KeyQ') W.zoom = false; }); window.addEventListener('blur', () => { W.keys.clear(); W.zoom = false; release(); });
  // true: a billentyű a sétáé volt
  function key(e) {
    const k = e.key.toLowerCase(); if (W.pop === '#') return P().key(e); if (W.pop) { const a = document.activeElement, field = a && a.tagName === 'INPUT'; if (k === 'escape') { e.preventDefault(); if (field) a.value = a.defaultValue; close(); return true; } if (W.pop === '*' && k === 'e' || W.pop === '+' && k === 't') { e.preventDefault(); close(); return true; } if (k === 'enter' && field) { e.preventDefault(); close(); return true; } return false; }
    if ((e.ctrlKey || e.metaKey) && grab.on) { e.preventDefault(); return true; }
    if (P() && !grab.on && !A.place && !/^Key[WASDCQEF]$/.test(e.ctrlKey || e.metaKey ? '' : e.code) && P().key(e)) return true;
    if (e.ctrlKey || e.metaKey) { if (k === 'c' || k === 'd') A.sel = W.aim && W.aim.id ? [W.aim.id] : []; return false; }
    if (e.code === 'KeyC') { if (!e.repeat) W.duck = !W.duck; return true; }      // guggolás: egy nyomás le, a következő fel
    if (/^Key[WASD]$|^Shift|^Space$|^Arrow/.test(e.code)) { if (/^(Space|Arrow)/.test(e.code)) e.preventDefault(); if (e.code !== 'Space') W.keys.add(e.code); else if (!e.repeat) W.keys.add('jump'); return true; }
    if (e.code === 'KeyQ') { W.zoom = true; return true; } if (k === 'f') { left = null; start(); return true; }
    if (k === 't' && A.place) { e.preventDefault(); openPlace(); return true; }
    if (k === 'e' && !grab.on) { e.preventDefault(); palette(); return true; }
    if (grab.on) { if (k === 'r') grab.turn(); return k !== 'tab'; }
    // a célzott robotpont forgatása, törlése
    if (W.mark && !A.place && (k === 'r' || k === 'delete' || k === 'backspace')) { const m = W.mark; e.preventDefault(); if (k === 'r') { grab.mark(m.id, m.n, m.point); grab.turn(); grab.end(); } else { W.mark = null; env.dropPoint(m.id, m.n); } return true; }
    if ((k === 'r' || k === 'delete' || k === 'backspace') && !A.place) A.sel = W.aim && W.aim.id ? [W.aim.id] : [];
    return false;
  }
  return Object.assign(W, { set, lock, step, key, fill, close, open, panelPop, busy: () => !!held, palette, down, release, forget: () => { left = null; rev = -1; if (W.on) start(); } });
}
