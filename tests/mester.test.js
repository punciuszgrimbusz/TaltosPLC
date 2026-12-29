// Mester mód – modell, felszerelés, bekötés, kábelek, példagépek (Node, megjelenítés nélkül)
// Futtatás: cd factory && npm ci && cd .. && node tests/mester.test.js
const path = require('path'), assert = require('assert'), { pathToFileURL } = require('url');
const url = (...f) => pathToFileURL(path.join(__dirname, '..', 'factory', ...f)).href, src = (f) => import(url('src', f));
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
    ok(new Set(keys).size === keys.length && keys.length, t + ': egyedi csatlakozók'); ok(Rig.missing(e).length === r.slots.length, t + ': felszerelés nélkül minden hiányzik'); Rig.fitAll(e); ok(!Rig.missing(e).length, t + ': felszerelve');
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
  { const t = run(make('m-felkesz')).go(0.3), p = t.problems(); ok(p.some((x) => /még nincs felszerelve/.test(x)) && p.some((x) => /KD1/.test(x)), 'a félkész gép hiányai'); ok(!sim(t).output(t.el('Szalag').id + '.Fut'), 'nem mozdul'); }

  // törölt gépelem kábele is eltűnik; a leszerelt egységé szintén
  { const s = make('m-valogato'), k = s.panel.cables.length, b = s.elems.find((e) => e.name === 'Szalag'); b.fit = {}; M.syncField(s, true); ok(s.panel.cables.length === k - 1, 'leszerelt motor kábele'); s.elems = s.elems.filter((e) => e.name !== 'Magas'); M.syncField(s, true); ok(s.panel.cables.length === k - 2, 'törölt érzékelő kábele'); }

  // vezetékcsatorna: a rendezés a csatornában vezet
  { const s = make('m-robot'), ducts = s.panel.items.filter((i) => i.type === 'csatorna'), inside = (q) => ducts.some((d) => { const [w, h] = d.rot & 1 ? [30, d.p.len / 2] : [d.p.len / 2, 30]; return Math.abs(q.x - d.x) <= w && Math.abs(q.y - d.y) <= h; }); W.tidy(s.panel); const clips = s.panel.cables.flatMap((c) => c.clips || []).map((q) => Array.isArray(q) ? { x: q[0], y: q[1] } : q); ok(clips.length > 40 && clips.filter(inside).length > clips.length * 0.3, `csatornában futó vezetékek (${clips.filter(inside).length}/${clips.length})`); }

  // átadás a Studiónak: csak a bekötött lábak, a gép neveivel
  { const s = make('m-valogato'), io = W.wallIo(s.panel).filter((r) => r.wired); ok(io.length === 11 && io.some((r) => r.addr === '%I0.0'), 'bekötött jelek'); const x = M.exportMester(s.panel); ok(x.plc.tags.length >= 11 && x.sol.devices.length >= 1, 'projekt a Studiónak'); }
  console.log(`Mester mód: ${n} ellenőrzés rendben.`);
})().catch((e) => { console.error(e); process.exit(1); });
