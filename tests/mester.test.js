// Mester mód – modell, felszerelés, bekötés, kábelek, példagépek (Node, megjelenítés nélkül)
// Futtatás: cd factory && npm ci && cd .. && node tests/mester.test.js
const path = require('path'), assert = require('assert'), { pathToFileURL } = require('url');
const url = (...f) => pathToFileURL(path.join(__dirname, '..', 'factory', ...f)).href, src = (f) => import(url('src', f));
const T = require('../app/src/core.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
(async () => {
  const R = (await import(url('node_modules', '@dimforge', 'rapier3d-compat', 'dist', 'rapier.mjs'))).default; await R.init();
  const M = await src('mester/model.js'), { MESTER_EXAMPLES } = await src('mester/examples.js'), { MSim, fieldProblems } = await src('mester/sim.js'), Rig = await src('mester/rig.js'), { routes, fieldCables } = await src('mester/route.js');
  const W = await src('fal/model.js'), { WallSim } = await src('fal/sim.js'), { WallPlc } = await src('fal/plc.js'), { pairs } = await src('collide.js'), { ELEMENTS } = await src('elements.js'), { createElem } = await src('scene.js');
  const run = (s, seed = 1) => { const ws = new WallSim(s.panel); if (s.plc) ws.plc = new WallPlc().load(s.plc.sol, s.plc.plcId); const sim = new MSim(R, s, ws, seed); return { s, ws, sim, go(t) { for (let i = 0; i < t * 100; i++) sim.step(); return this; }, el: (k) => s.elems.find((e) => e.name === k), problems: () => fieldProblems(s, ws).concat(ws.problems()).map((p) => p.text) }; };
  const press = (t, k) => { sim(t).press(t.el(k).id, true); t.go(0.2); sim(t).press(t.el(k).id, false); }, sim = (t) => t.sim, make = (k) => MESTER_EXAMPLES.find((x) => x.key === k).make();
  const count = (t, k) => sim(t).insts.find((i) => i.e.name === k).total || sim(t).insts.find((i) => i.e.name === k).count;

  // minden gépelem: csatlakozói egyediek, a felszerelés előtt hiányoznak, forgatva is a helyükön vannak
  for (const [t, d] of Object.entries(ELEMENTS)) { if (!Rig.hasRig(t) || d.hall) continue; const s = M.createMester('t'), e = createElem(s, t, 3, 3, 0); e.fit = {}; s.elems.push(e); const r = Rig.rig(e), keys = [...r.sockets, ...r.air, ...r.ports].map((q) => q.k);
    ok(new Set(keys).size === keys.length && keys.length, t + ': egyedi csatlakozók'); ok(Rig.missing(e).length === r.slots.filter((q) => !q.opt).length, t + ': felszerelés nélkül minden hiányzik'); Rig.fitAll(e); ok(!Rig.missing(e).length, t + ': felszerelve');
    for (const rot of [0, 1, 2, 3]) { e.rot = rot; M.syncField(s, true); for (const k of keys) { const q = M.portAt(s, e, k); ok(q && [q.x, q.y, q.z].every(Number.isFinite), `${t} ${k} helye (${rot})`); } } }

  // az új gép szekrényében bent van a közös ellátás, és ez nem jelez hibát a kikapcsolt állapoton kívül
  { const s = M.createMester('új'), it = s.panel.items; ok(['tap', 'sorkapocs', 'tapegyseg'].every((t) => it.some((i) => i.type === t)) && s.panel.cables.length === 2, 'közös ellátás'); ok(s.elems.filter((e) => e.type === M.CABINET).length === 1, 'egy gépszekrény'); }

  // szekrény ↔ világ koordináták oda-vissza
  { const c = { x: 2, z: -3, rot: 1 }, p = M.toPanel(c, M.fromPanel(c, [120, 340, 50])); ok(Math.hypot(p[0] - 120, p[1] - 340, p[2] - 50) < 1e-6, 'toPanel / fromPanel'); }

  for (const x of MESTER_EXAMPLES) {
    const s = x.make(), txt = M.fileData(s), b = M.normalizeMester(JSON.parse(txt));
    const id = (q) => q.replace(/"id":"c[a-z0-9]+"/g, ''); ok(id(M.fileData(b)) === id(txt), x.key + ': mentés és betöltés után azonos'); ok(!pairs(s.elems).length, x.key + ': az elemek nem lógnak egymásba'); for (const i of s.panel.items) ok(!W.clash(s.panel, i), `${x.key}: ${i.name} szabad helyen`);
    s.panel.routes = routes(s); ok(fieldCables(s).every((c) => s.panel.routes.get(c.id + '~')), x.key + ': minden gépkábelnek van útja a padlón');
    if (x.key !== 'm-felkesz') { const t = run(s).go(0.5); assert.deepStrictEqual(t.problems(), []); n++; }
  }
  assert.throws(() => M.normalizeMester({ format: 'taltos-gyar', elems: [] })); n++;

  // válogató: fut, válogat; kihúzott motorkábelnél csak a szalag áll meg; levegő nélkül a henger nem mozdul
  { const t = run(make('m-valogato')).go(0.5); press(t, 'Start'); t.go(40); ok(count(t, 'Lada_magas') >= 2 && count(t, 'Lada_alacsony') >= 2 && !sim(t).lost, 'a bekötött gép válogat');
    const belt = t.el('Szalag'), key = belt.id + '.Fut'; ok(sim(t).output(key) === 1, 'jár a szalag'); const cs = t.s.panel.cables, i = cs.findIndex((c) => c.a[0] === belt.id || c.b[0] === belt.id), [c] = cs.splice(i, 1); t.ws.rebuild(); t.go(0.2); ok(sim(t).output(key) === 0 && t.ws.plc.state === 'RUN', 'motorkábel nélkül áll, a PLC fut'); ok(t.problems().some((p) => /Szalag.*nincs bekötve/.test(p)), 'az Ellenőrzés jelzi');
    cs.push(c); t.ws.rebuild(); t.go(0.2); ok(sim(t).output(key) === 1, 'visszadugva jár'); belt.fit = {}; ok(sim(t).output(key) === 0, 'motor nélkül nem jár'); Rig.fitAll(belt);
    t.s.panel.items.find((q) => q.type === 'tap').sw.be = false; t.go(0.3); ok(sim(t).output(key) === 0 && t.ws.plc.state !== 'RUN', 'a tápegység kikapcsolva mindent megállít'); }
  { const s = make('m-valogato'); s.panel.items.find((q) => q.type === 'tapegyseg').sw.be = false; const t = run(s).go(0.5); press(t, 'Start'); t.go(30); ok(count(t, 'Lada_magas') === 0, 'levegő nélkül nincs válogatás'); }
  { const t = run(make('m-robot')).go(0.5); press(t, 'Start'); t.go(55); ok(sim(t).joined >= 4 && count(t, 'Kesz_dobozok') >= 2 && !sim(t).lost, 'a robot dobozokat rak össze'); }

  // a félkész gép: a hiányokat sorolja, és bekötés nélkül semmi nem mozdul
  { const t = run(make('m-felkesz')).go(0.3), p = t.problems(); ok(p.some((x) => /még nincs felszerelve/.test(x)) && p.some((x) => /IS1.*X0/.test(x)), 'a félkész gép hiányai'); ok(!sim(t).output(t.el('Szalag').id + '.Fut'), 'nem mozdul'); }

  // törölt gépelem kábele is eltűnik; a leszerelt egységé szintén
  { const s = make('m-valogato'), k = s.panel.cables.length, b = s.elems.find((e) => e.name === 'Szalag'); b.fit = {}; M.syncField(s, true); ok(s.panel.cables.length === k - 1, 'leszerelt motor kábele'); s.elems = s.elems.filter((e) => e.name !== 'Magas'); M.syncField(s, true); ok(s.panel.cables.length === k - 2, 'törölt érzékelő kábele'); }

  // vezetékcsatorna: a rendezés a csatornában vezet
  { const s = make('m-robot'), ducts = s.panel.items.filter((i) => i.type === 'csatorna'), inside = (q) => ducts.some((d) => { const [w, h] = d.rot & 1 ? [30, d.p.len / 2] : [d.p.len / 2, 30]; return Math.abs(q.x - d.x) <= w && Math.abs(q.y - d.y) <= h; }); W.tidy(s.panel); const clips = s.panel.cables.flatMap((c) => c.clips || []).map((q) => Array.isArray(q) ? { x: q[0], y: q[1] } : q); ok(clips.length > 40 && clips.filter(inside).length > clips.length * 0.3, `csatornában futó vezetékek (${clips.filter(inside).length}/${clips.length})`); }

  // ---- kis szekrények, I/O szigetek, tápok ----
  const cabin = (s, name, x, z, p) => { const e = createElem(s, 'kisszekreny', x, z, 0, p); e.name = name; e.fit = {}; s.elems.push(e); M.syncField(s, true); return e; };
  const put = (s, e, type, name, px, py, p) => { const i = W.createItem(s.panel, type, (e ? e.slot : 0) * W.STRIDE + px, py, 0, p); i.name = name; i.sw.be = true; s.panel.items.push(i); return i; };
  const base = () => { const s = M.createMester('t'); for (const i of s.panel.items) i.sw.be = true; return s; };
  // külön táp nélküli sziget a gépszekrényben, 26 pólusú kábel a kis szekrénybe, onnan M12
  { const s = base(), a = cabin(s, 'KS1', 4, 2, { w: 1.5, hh: 0.75, lab: 0.5 }), hc = put(s, null, 'hckapocs', 'XH', -300, 700), is = put(s, a, 'm12sziget', 'IS', 0, 300, { mod: 'hc12' }), g = createElem(s, 'gomb', 6, 5, 0); g.name = 'G'; Rig.fitAll(g); s.elems.push(g); M.syncField(s, true);
    ok(!W.clash(s.panel, is), 'a sziget elfér a kis szekrényben'); ok(W.connect(s.panel, [hc.id, 'X'], [is.id, 'X0']) !== false, '26 pólusú kábel'); W.connect(s.panel, [is.id, 'X3'], [g.id, 'X1']); const t = run(s).go(0.3), st = t.ws.st;
    ok(st.get(hc.id).v('X.1') === 1 && st.get(hc.id).v('X.2') === 0, 'a sziget táp bekötése nélkül is kap 24 V-ot'); ok(st.get(is.id).v('X0.1') === 1 && st.get(g.id).el['P:X1'], 'a kábelen a gépig jut a 24 V');
    t.ws.pressOp && sim(t).press(g.id, true); t.go(0.2); const lit = Array.from({ length: 24 }, (_, k) => k + 3).filter((k) => st.get(hc.id).v(String(k)) === 1); ok(lit.length === 1 && lit[0] === 7, 'a nyomógomb jele a 7-es éren: ' + lit);
    const cb = s.panel.cables.find((c) => c.b[0] === is.id || c.a[0] === is.id); ok(W.leaves(s.panel, cb), 'kilép a szekrényből'); const gl = s.panel.gland(cb, 'a'); ok(gl && gl.wall === 'alul', 'alapból alul lép ki'); cb.ga = ['bal', 300]; ok(s.panel.gland(cb, 'a').wall === 'bal', 'oldalra tett furat');
    ok(!W.canPlug(s.panel, [hc.id, '3'], [is.id, 'X0']) || W.canPlug(s.panel, [hc.id, '3'], [is.id, 'X0']) !== true, 'szál vezeték nem megy többpólusú aljzatba');
    M.syncField(s, true); const b = M.normalizeMester(JSON.parse(M.fileData(s))); ok(b.panel.items.some((i) => i.name === 'IS') && b.panel.cables.length === s.panel.cables.length && b.panel.cables.some((c) => c.ga && c.ga[0] === 'bal'), 'a kis szekrény tartalma mentve');
    s.elems = s.elems.filter((e) => e !== a); M.syncField(s, true); ok(!s.panel.items.some((i) => i.name === 'IS'), 'törölt szekrény tartalma is törlődik'); }
  // feliratok
  { const s = base(), i = put(s, null, 'm12blokk', 'XD', -300, 700); Object.assign(i, W.cleanLabels({ note: ' Adagoló ', tags: { X1: 'Motor', X2: '', rossz: 'x' } })); const b = M.normalizeMester(JSON.parse(M.fileData(s))).panel.items.find((q) => q.name === 'XD'); ok(b.note === 'Adagoló' && b.tags.X1 === 'Motor' && Object.keys(b.tags).length === 1, 'feliratok mentve'); }
  // 24 V-os tápkábel közvetlenül a HMI-nek
  { const s = base(), x = put(s, null, 'tapeloszto', 'XG', -300, 700), e = createElem(s, 'hmi', 3, 3, 0); e.fit = {}; s.elems.push(e); M.syncField(s, true); const id = (nm) => s.panel.items.find((i) => i.name === nm).id; W.connect(s.panel, [id('X1'), 'L3'], [x.id, 'L+']); W.connect(s.panel, [id('X1'), 'M3'], [x.id, 'M']); W.connect(s.panel, [x.id, 'P2'], [e.id, 'X1']); const t = run(s).go(0.1); ok(t.ws.st.get(e.id).el['P:X1'], 'a HMI 24 V-ot kap'); }
  // két tápegység: külön L+ mellett rendben, összekötve lefüstölhet az egyik; több közös M földhurok
  { const mk = (lp, ms) => { const s = base(), a = cabin(s, 'KS1', 4, 2, { w: 2, hh: 1.25, lab: 0.5 }), G2 = put(s, a, 'tap', 'G2', -350, 600), A = put(s, null, 'tapeloszto', 'XG1', -300, 700), B = put(s, a, 'tapeloszto', 'XG2', 0, 600), A2 = put(s, null, 'tapeloszto', 'XG3', 100, 700), B2 = put(s, a, 'tapeloszto', 'XG4', 0, 350), id = (nm) => s.panel.items.find((i) => i.name === nm).id, L = (x, k, y, q) => ok(W.connect(s.panel, [x, k], [y, q]) !== false, k + q);
      L(id('X1'), 'M3', A.id, 'M'); L(id('X1'), 'M4', A2.id, 'M'); L(G2.id, 'M2', B.id, 'M'); if (lp) { L(id('X1'), 'L3', A.id, 'L+'); L(G2.id, 'L2', B.id, 'L+'); } if (ms > 1) L(G2.id, 'M3', B2.id, 'M'); L(A.id, 'P1', B.id, 'P1'); if (ms > 1) L(A2.id, 'P1', B2.id, 'P1'); return s; };
    let t = run(mk(false, 1)); t.ws.rnd = () => 0; t.ws.powerUp(); t.go(0.1); ok(!t.ws.burnt.size && !t.ws.loop && !t.problems().some((x) => /24 V-juk|Földhurok/.test(x)), 'csak közös M: szabályos');
    t = run(mk(true, 1)); t.ws.rnd = () => 0; t.ws.powerUp(); t.go(0.1); ok(t.ws.burnt.size === 1 && t.problems().some((x) => /kiégett/.test(x)), 'összekötött +24 V: az egyik lefüstöl'); ok(t.ws.vl.every((v) => v === -1) && [...t.ws.st.values()].every((q) => Object.values(q.el).every((x) => !x)), 'a másik táp mellett is sehol nincs 24 V'); ok(!t.problems().some((x) => /nem kap 24 V/.test(x)), 'csak a valódi okot írja ki: ' + t.problems()); const [b] = t.ws.burnt; t.ws.renew(b); t.ws.rnd = () => 0.99; t.go(0.1); ok(!t.ws.burnt.size && t.problems().some((x) => /24 V-juk össze/.test(x)), 'szerencsével megússza, de az Ellenőrzés figyelmeztet');
    let k = 0; for (let i = 0; i < 400; i++) { const w = new WallSim(t.s.panel); w.powerUp(); w.step(); k += w.burnt.size; } ok(k > 90 && k < 190, `véletlen esély (${k}/400)`);
    t = run(mk(false, 2)).go(0.1); ok(t.ws.loop && t.problems().some((x) => /Földhurok/.test(x)), 'földhurok');
    // közös 0 V nélkül a másik táp jele nem értelmezhető
    const s = mk(false, 1); s.panel.cables = s.panel.cables.filter((c) => !(c.a[1] === 'P1')); t = run(s).go(0.1); const g1 = s.panel.items.find((i) => i.name === 'G1').id, g2 = s.panel.items.find((i) => i.name === 'G2').id; ok(!t.ws.same(g1 + '.M1', g2 + '.M1'), 'külön 0 V'); }
  // munkahenger: fojtás, érzékelőhely, állás
  { const time = (fit) => { const s = make('m-valogato'), h = s.elems.find((e) => e.name === 'Henger'); h.fit = M.cleanFit(h, Object.assign({}, h.fit, { fa: undefined }, fit)); M.syncField(s, true); const t = run(s).go(0.3), v = s.panel.items.find((i) => i.name === 'V1'), st = t.ws.st.get(h.id); let out = 0, back = 0; const q = t.ws.st.get(v.id); q.press.k1 = true; q.down = 1e9; while (st.x < st.it.p.stroke - 1 && out < 9) { t.go(0.01); out += 0.01; } q.press = {}; while (st.x > 1 && back < 9) { t.go(0.01); back += 0.01; } return [out, back]; };
    const a = time({}), b = time({ fa: 20 }), c = time({ fa: 60 }); ok(a[0] < 1 && Math.abs(b[0] - a[0]) < 0.15, `a fojtás a kitolást nem lassítja (${a[0].toFixed(2)} / ${b[0].toFixed(2)} s)`); ok(b[1] > 2 * a[1] && b[1] > c[1] && b[1] < 9, `a behúzást igen (${a[1].toFixed(2)} / ${c[1].toFixed(2)} / ${b[1].toFixed(2)} s)`); }
  for (const szog of [-90, -45, 45, 90]) { const s = base(), e = createElem(s, 'henger', 3, 3, 0, { szog, h: 6 }); const { normalizeParams } = await src('scene.js'); e.p = normalizeParams('henger', e.p); Rig.fitAll(e); s.elems.push(e); M.syncField(s, true); const { gridOf } = await src('collide.js'), g = gridOf(e); ok(g.y >= 0, `${szog} fok: nem ér a padló alá (${g.y})`); const q = M.portAt(s, e, 'X2'); ok(q && Number.isFinite(q.y), 'csatlakozó helye'); const t = run(s); t.go(0.1); ok(sim(t).input(e.id + '.Hatul') === (e.fit.hatul === 0 ? 1 : 0), 'véghelyzet'); }
  // 1-es változatú fájl: a kötődobozból kis szekrény lesz, a kábelei megmaradnak
  { const s = make('m-valogato'), j = JSON.parse(M.fileData(s)), ks = j.elems.find((e) => e.name === 'KS1'), is = j.panel.items.find((i) => i.name === 'IS1'); j.version = 1; Object.assign(ks, { type: 'kotodoboz', name: 'KD1', p: {} }); delete ks.slot; j.panel.items = j.panel.items.filter((i) => i !== is); for (const c of j.panel.cables) { delete c.way; for (const e of ['a', 'b']) if (c[e][0] === is.id) c[e][0] = ks.id; } const b = M.normalizeMester(j); ok(b.elems.some((e) => e.type === 'kisszekreny') && !b.elems.some((e) => e.type === 'kotodoboz') && b.panel.items.some((i) => i.type === 'm12sziget' && i.name === 'KD1') && b.panel.cables.length === s.panel.cables.length, `régi fájl átalakítva (${b.panel.cables.length}/${s.panel.cables.length})`); const t = run(b).go(0.5); assert.deepStrictEqual(t.problems(), []); }

  // kábelcsatorna: a rendezett gyűjtőkábel a függőleges elemen fel, a magas csatornában végig, majd le
  { const s = make('m-valogato'), is = s.panel.items.find((i) => i.name === 'IS1').id, c = s.panel.cables.find((q) => (q.a[0] === is && q.a[1] === 'X0') || (q.b[0] === is && q.b[1] === 'X0')); ok(c.way.filter((w) => w[3] === 11 && Math.abs(w[2] - 1.06) < 1e-6).length === 2, 'a gyűjtőkábel a magas csatornában: ' + JSON.stringify(c.way)); s.panel.routes = routes(s); const r = s.panel.routes.get(c.id + '~'); let hi = -1e9; for (let i = 1; i < r.pos.length; i += 3) hi = Math.max(hi, r.pos[i]); const lo = Math.min(...Array.from({ length: r.n }, (_, i) => r.pos[i * 3 + 1])); ok(hi - lo > 950 && hi - lo < 1300, 'a padlótól a csatornáig ér'); }

  // ---- távoli I/O: saját táp, hálózati kábel, felügyeleti idő ----
  { const t = run(make('m-tavoli')).go(1); press(t, 'Start'); t.go(40); ok(count(t, 'Lada_magas') >= 2 && count(t, 'Lada_alacsony') >= 2 && !sim(t).lost, `távoli I/O-n át is válogat (${count(t, 'Lada_magas')}, ${count(t, 'Lada_alacsony')})`);
    const it = t.s.panel.items.find((i) => i.name === 'RIO1'), st = () => t.ws.st.get(it.id), fut = () => sim(t).output(t.el('Szalag').id + '.Fut'), cs = t.s.panel.cables, pull = (k) => { const i = cs.findIndex((c) => [c.a, c.b].some((r) => r[0] === it.id && r[1] === k)), [c] = cs.splice(i, 1); t.ws.rebuild(); return () => { cs.push(c); t.ws.rebuild(); }; };
    ok(st().dev.set & 1 && st().via === 'Ethernet', 'a PLC Etherneten írja'); let back = pull('NET'); t.go(2); ok(st().dev.set & 1, 'a felügyeleti idő alatt még tart'); t.go(1.5); ok(!st().dev.out && !fut() && t.ws.plc.state === 'RUN' && t.problems().some((p) => /RIO1/.test(p)), 'hálózati kábel nélkül 3 s után minden kimenet 0'); back();
    t.go(1); ok(!st().dev.late, 'visszadugva újra él'); back = pull('L+'); t.go(0.3); ok(!st().dev.power && !fut() && t.problems().some((p) => /RIO1.*tápfeszültség/.test(p)), 'L+ nélkül nem él'); back(); back = pull('2L+'); t.go(0.3); ok(st().dev.power && !st().dev.en && !fut() && t.problems().some((p) => /RIO1.*2L\+/.test(p)), 'terhelési táp nélkül nincs kimenet'); back(); }
  // I/O szigeteken nincs tápkapocs; a kis szekrényben a tápelosztó ad külön +24 V-ot és 0 V-ot, és a szigetek is ezt kapják
  { const { PARTS } = await src('fal/parts.js'); for (const k of ['m12kapocs', 'm23kapocs', 'hckapocs', 'm12blokk', 'm12sziget']) for (const p of PARTS[k].ports({ mod: 'm23' })) ok(!/L\+|^M$/.test(p.label), `${k} ${p.k}: nem tápkapocs`);
    const s = base(), a = cabin(s, 'KS1', 4, 2, { w: 2, hh: 1, lab: 0.5 }), xg = put(s, null, 'tapeloszto', 'XG1', -300, 700), xt = put(s, a, 'tapbonto', 'XT1', -300, 600), xd = put(s, a, 'm12blokk', 'XD1', 100, 600), x1 = s.panel.items.find((i) => i.type === 'sorkapocs').id;
    W.connect(s.panel, [x1, 'L3'], [xg.id, 'L+']); W.connect(s.panel, [x1, 'M3'], [xg.id, 'M']); let t = run(s).go(0.1); ok(t.ws.st.get(xd.id).v('X1.1') === null, 'tápkábel nélkül nincs 24 V a kis szekrényben');
    W.connect(s.panel, [xg.id, 'P1'], [xt.id, 'X1']); t = run(s).go(0.1); ok(t.ws.st.get(xt.id).v('L3') === 1 && t.ws.st.get(xt.id).v('M4') === 0, 'külön +24 V és 0 V'); ok(t.ws.st.get(xd.id).v('X1.1') === 1 && t.ws.st.get(xd.id).v('X4.3') === 0, 'az M12-elosztó a szekrény tápjáról él'); }
  // csak gyűjtőkábellel ellátott kis szekrény: a többi sziget a kábelen érkező 24 V-ot kapja
  { const s = base(), a = cabin(s, 'KS1', 4, 2, { w: 2, hh: 1, lab: 0.5 }), h = put(s, null, 'hckapocs', 'XH1', -300, 700), k = put(s, a, 'hckapocs', 'XH2', -400, 600), xd = put(s, a, 'm12blokk', 'XD1', 200, 600); W.connect(s.panel, [h.id, 'X'], [k.id, 'X']); const t = run(s).go(0.1); ok(t.ws.st.get(xd.id).v('X1.1') === 1 && t.ws.st.get(xd.id).v('X1.3') === 0, 'a gyűjtőkábel 24 V-ja jut tovább'); }
  // 0.18-as fájl: a közvetlen tápkábel helyére tápelosztó kerül
  { const s = make('m-tavoli'), j = JSON.parse(M.fileData(s)), xt = j.panel.items.find((i) => i.type === 'tapbonto'), rio = j.panel.items.find((i) => i.type === 'taviom12'); j.panel.items = j.panel.items.filter((i) => i !== xt); rio.x -= 110; j.panel.cables = j.panel.cables.filter((c) => { for (const e of ['a', 'b']) if (c[e][0] === xt.id && c[e][1] === 'X1') { c[e] = [rio.id, 'X0']; return true; } return c.a[0] !== xt.id && c.b[0] !== xt.id; }); const b = M.normalizeMester(j); ok(b.panel.items.some((i) => i.type === 'tapbonto') && b.panel.cables.length === s.panel.cables.length, 'tápelosztó a régi fájlban'); assert.deepStrictEqual(run(b).go(0.5).problems(), []); }
  // a kapcsos kivitel RS485-ön, külön terhelési táppal; zárlat a kimenetén; a Studio projektjébe terepi eszközként kerül
  { const s = base(), rio = put(s, null, 'tavio', 'RIO1', -300, 600), plc = put(s, null, 'plc', 'PLC', -400, 1050, { cpu: 'sim32' }), g = put(s, null, 'kapcsolo', 'S1', 300, 600), x1 = s.panel.items.find((i) => i.type === 'sorkapocs').id, C = (a, k, b, q) => W.connect(s.panel, [a, k], [b, q]);
    C(x1, 'L2', plc.id, 'L+'); C(x1, 'M2', plc.id, 'M'); C(x1, 'L3', rio.id, 'L+'); C(x1, 'M3', rio.id, 'M'); C(plc.id, 'RS', rio.id, 'RS'); C(x1, 'L4', g.id, '13'); C(g.id, '14', rio.id, 'DI9');
    const x = M.exportMester(s.panel), d = x.sol.devices.find((q) => q.type === 'mbdev'); ok(d && d.tdd === 'taltos-sim-io' && d.conn !== 'eth' && d.slave === 21 && /^S1/.test(x.plc.tags.find((q) => q.name === 'RIO1_DI9').comment), 'átadás: SIM-IO az RS485-ön, a csatorna megjegyzésével');
    const tag = (n) => `"RIO1_${n}"`; x.plc.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: tag('DI9') }, { t: 'O', k: '=', op: tag('DQ10') }])]; s.panel.plc = { sol: x.sol, plcId: x.plc.id }; s.plc = s.panel.plc; s.mode = 'plc';
    const t = run(s).go(0.5), st = () => t.ws.st.get(rio.id), S1 = t.ws.st.get(g.id); ok(st().dev.power && !st().dev.en && st().via === 'RS485', 'RS485-ön válaszol, terhelési táp nélkül is'); ok(!t.ws.problems().some((p) => /RIO1/.test(p.text)), 'bekötött kimenet nélkül a 2L+ hiánya nem hiba: ' + t.ws.problems().map((p) => p.text).join(' | '));
    ok(S1.sw.be && st().dev.di === 1 << 9 && st().dev.set === 1 << 10 && !st().dev.out, 'DI9 beér, a DQ10 parancsa megvan, de terhelési táp nélkül nincs kimenet');
    C(x1, 'L5', rio.id, '2L+'); t.ws.rebuild(); t.go(0.2); ok(st().v('DQ10') === 1 && !st().dev.trip, 'terhelési táppal 24 V a kimeneten');
    C(rio.id, 'DQ10', x1, 'M6'); t.ws.rebuild(); t.go(0.5); ok(st().dev.trip && t.ws.problems().some((p) => /RIO1.*DQ10 kimenet zárlatos/.test(p.text)), 'zárlat jelezve'); s.panel.cables.pop(); t.ws.rebuild(); t.go(0.3); ok(!st().dev.trip && st().v('DQ10') === 1, 'a zárlat megszűntével újra él'); }

  // kis szerelőlap: bármely elem álló, függőleges síkjára felfekszik, vele mozog, a hordozó nélkül állványra kerül; mentés után is a helyén van
  { const { mountSpot, settle, riders, touches } = await src('mester/mount.js'), { hits, gridOf } = await src('collide.js'), dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    for (const [ty, sides] of [['szalag', 4], ['henger', 4], ['falszakasz', 4], ['emelo', 2], ['hmi', 4], ['kisszekreny', 4]]) for (const rot of [0, 1]) { const s = M.createMester('t'), e = createElem(s, ty, 3, 3, rot), pl = createElem(s, 'szerelolap', 0, 0, 0), g = gridOf(e); let found = 0;
      for (const [nx, nz] of dirs) { let any = false; for (let j = 2; j < g.h; j += 3) for (let i = 0; i < (nx ? g.d : g.w); i += 2) { const D = nx ? g.w : g.d; let at = -1; for (let q = 0; q < D && at < 0; q++) { const r = nx + nz > 0 ? D - 1 - q : q; if (g.c[(nx ? r : i) + g.w * (j + g.h * (nx ? i : r))]) at = r + (nx + nz > 0 ? 1 : 0); }
        if (at < 0) continue; const q = mountSpot(e, { x: 3 + (g.x + (nx ? at : i + 0.5)) / 16, y: (g.y + j + 0.5) / 16, z: 3 + (g.z + (nx ? i + 0.5 : at)) / 16 }, { x: nx, y: 0, z: nz }, pl); if (!q) continue; any = true; const z = Object.assign({}, pl, q); assert.ok(!hits(z, [e]).length && touches(e, z), ty + ': felfekszik, de nem lóg bele'); } if (any) found++; }
      ok(found === sides, `${ty} (${rot}): ${found} oldalára szerelhető lap`); }
    const s = M.createMester('t'), e = createElem(s, 'szalag', 3, 3, 0); s.elems.push(e); const pl = createElem(s, 'szerelolap', 0, 0, 0); Object.assign(pl, mountSpot(e, { x: 3, y: 0.9, z: 3.5 }, { x: 0, y: 0, z: 1 }, pl)); s.elems.push(pl); M.syncField(s); ok(pl.slot === 1 && W.boardOf(s.panel, W.STRIDE).open && riders(s.elems, [e.id])[0] === pl.id, 'a lap szerelőlap, és a szalagé');
    const v = put(s, pl, 'sz32tek', 'V1', 0, 190); ok(!W.clash(s.panel, v), 'szelep fér rá'); const b = M.normalizeMester(JSON.parse(M.fileData(s))), q = b.elems.find((x) => x.type === 'szerelolap'); ok(q.on.id === e.id && q.x === pl.x && q.z === pl.z && q.p.tarto === 'fal' && b.panel.items.some((i) => i.name === 'V1'), 'mentés után is fel van szerelve');
    const z0 = pl.z; e.z += 1; e.rot = 1; settle(s.elems, [e.id]); ok(pl.rot === 1 && pl.z === 4 && Math.abs(pl.x - 3 - (z0 - 3)) < 1e-9, 'a hordozóval együtt mozog és fordul: ' + [pl.x, pl.z]); s.elems = s.elems.filter((x) => x !== e); settle(s.elems, []); ok(!pl.on && pl.p.tarto === 'allvany', 'hordozó nélkül állványon áll'); }
  // a lapról a mellette lévő hengerre a cső közvetlenül, felül lép ki; messziről a padlón megy
  { const s = base(), h = createElem(s, 'henger', 3, 3, 0); h.fit = {}; Rig.fitAll(h); const pl = createElem(s, 'szerelolap', 3.1, 4, 0, { h: 0.3 }); s.elems.push(h, pl); M.syncField(s); const v = put(s, pl, 'sz32tek', 'V1', 0, 190), c = W.connect(s.panel, [v.id, '2'], [h.id, 'A']), low = () => { const r = routes(s).get(c.id + '~'); let m = 1e9; for (let i = 0; i < r.n; i++) m = Math.min(m, r.pos[i * 3 + 1]); return m + 600; };
    ok(s.panel.gland(c, 'a').wall === 'felul' && low() > 150, 'közvetlen cső: ' + low()); pl.x = 7; M.syncField(s); ok(s.panel.gland(c, 'a').wall === 'alul' && low() < 40, 'messzebbről a padlón: ' + low()); }

  // átadás a Studiónak: csak a bekötött lábak, a gép neveivel
  { const s = make('m-valogato'), io = W.wallIo(s.panel).filter((r) => r.wired); ok(io.length === 11 && io.some((r) => r.addr === '%I0.0'), 'bekötött jelek'); const x = M.exportMester(s.panel); ok(x.plc.tags.length >= 11 && x.sol.devices.length >= 1, 'projekt a Studiónak'); }
  console.log(`Mester mód: ${n} ellenőrzés rendben.`);
})().catch((e) => { console.error(e); process.exit(1); });
