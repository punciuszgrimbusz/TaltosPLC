// Táltos Gyár – adatmodell, fizika és a beépített PLC együtt (Node, megjelenítés nélkül)
// Futtatás: cd factory && npm ci && cd .. && node tests/factory.test.js
const path = require('path'), assert = require('assert');
const { pathToFileURL } = require('url');
const src = (f) => import(pathToFileURL(path.join(__dirname, '..', 'factory', 'src', f)).href);
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
(async () => {
  const R = (await import(pathToFileURL(path.join(__dirname, '..', 'factory', 'node_modules', '@dimforge', 'rapier3d-compat', 'dist', 'rapier.mjs')).href));
  const RAPIER = R.default && R.default.World ? R.default : R;
  await RAPIER.init();
  const { Sim } = await src('sim.js'), { SoftPlc, T } = await src('plc.js'), S = await src('scene.js'), { EXAMPLES } = await src('examples.js');
  const { ELEMENTS, PARTS, partModel } = await src('elements.js'), { meshVox } = await src('voxel.js');
  const run = (sim, s) => { for (let i = 0; i < s * 100; i++) sim.step(); };

  // modellek: minden elem alap- és szélső paraméterekkel felépül
  for (const t of Object.keys(ELEMENTS)) for (const pick of ['def', 'min', 'max']) {
    const raw = {}; for (const d of ELEMENTS[t].params) raw[d.key] = d.kind === 'num' ? d[pick] : d.def;
    const p = S.normalizeParams(t, raw), gs = ELEMENTS[t].build(p);
    ok(gs.length && gs.every((g) => meshVox(g.vox).index.length > 0), `${t} (${pick}): üres modell`);
  }
  for (const k of Object.keys(PARTS)) ok(meshVox(partModel(k)).index.length > 0);

  // szalag: csak a Fut jelre visz, a beállított sebességgel; hátramenet; két szalag között átmegy a darab
  {
    const s = S.createScene(); const a = S.createElem(s, 'szalag', 0, 0, 0, { len: 6, speed: 1 }); s.elems.push(a);
    const b = S.createElem(s, 'szalag', 5, 0, 0, { len: 4, speed: 1 }); s.elems.push(b);
    const sim = new Sim(RAPIER, s, null), q = sim.addPart('kicsi', -2, 1.35, 0);
    run(sim, 1); ok(Math.abs(q.pos.x + 2) < 0.05, 'álló szalagon nem mozdul: ' + q.pos.x);
    sim.manual.set(a.id + '.Fut', 1); sim.manual.set(b.id + '.Fut', 1);
    const x0 = q.pos.x; run(sim, 2); ok(Math.abs(q.pos.x - x0 - 1.9) < 0.15, 'sebesség: ' + (q.pos.x - x0));
    run(sim, 4); ok(q.pos.x > 3.6 && Math.abs(q.pos.z) < 0.1 && q.pos.y > 1.1, 'átmenet a két szalag közt: ' + JSON.stringify(q.pos));
    sim.manual.set(b.id + '.Vissza', 1); const x1 = q.pos.x; run(sim, 1); ok(q.pos.x < x1 - 0.5, 'hátramenet');
    sim.free();
  }
  // forgatott elemek: minden irányba a nyíl felé visz
  for (let r = 0; r < 4; r++) {
    const s = S.createScene(), a = S.createElem(s, 'szalag', 2, -1, r, { len: 4 }); s.elems.push(a);
    const sim = new Sim(RAPIER, s, null), q = sim.addPart('kicsi', 2, 1.35, -1);
    sim.manual.set(a.id + '.Fut', 1); run(sim, 1.5);
    const l = sim.toLocal(a, q.pos), w = sim.toWorld(a, l.x, l.y, l.z);
    ok(l.x > 1 && Math.abs(l.z) < 0.05, `rot ${r}: ${JSON.stringify(l)}`); ok(Math.hypot(w.x - q.pos.x, w.z - q.pos.z) < 1e-6);
    sim.free();
  }
  // érzékelők: magasság, fém, NC, kényszer
  {
    const s = S.createScene(); s.elems.push(S.createElem(s, 'asztal', 0, 0, 0, {}));
    const lo = S.createElem(s, 'optikai', 0, 0.75, 1, { off: 4 }), hi = S.createElem(s, 'optikai', 0, 0.75, 1, { off: 10 }), nc = S.createElem(s, 'optikai', 0, 0.75, 1, { off: 10, contact: 'NC' }), fe = S.createElem(s, 'induktiv', 0, 0.75, 1, {});
    s.elems.push(lo, hi, nc, fe);
    for (const [kind, want] of [['kicsi', [1, 0, 1, 0]], ['magas', [1, 1, 0, 0]], ['fem', [1, 0, 1, 1]]]) {
      const sim = new Sim(RAPIER, s, null); ok(sim.value(lo.id + '.Jel') === 0 && sim.value(nc.id + '.Jel') === 1, 'üresen');
      sim.addPart(kind, 0, 1.45, 0); run(sim, 1);
      assert.deepStrictEqual([lo, hi, nc, fe].map((e) => sim.value(e.id + '.Jel')), want, kind); n++;
      sim.force.set(lo.id + '.Jel', 0); ok(sim.value(lo.id + '.Jel') === 0, 'kényszer');
      sim.free();
    }
  }
  // henger: egy- és kétoldali működés, véghelyzetek
  {
    const s = S.createScene(), a = S.createElem(s, 'henger', 0, 0, 0, { tout: 0.5 }), b = S.createElem(s, 'henger', 0, 3, 0, { kind: 'ket', tout: 0.5 }); s.elems.push(a, b);
    const sim = new Sim(RAPIER, s, null), v = (e, k) => sim.value(e.id + '.' + k);
    ok(v(a, 'Hatul') && !v(a, 'Elol'));
    sim.manual.set(a.id + '.Ki', 1); sim.manual.set(b.id + '.Ki', 1); run(sim, 0.25); ok(!v(a, 'Hatul') && !v(a, 'Elol'), 'félúton');
    run(sim, 0.3); ok(v(a, 'Elol') && v(b, 'Elol'));
    sim.manual.set(a.id + '.Ki', 0); sim.manual.set(b.id + '.Ki', 0); run(sim, 0.6); ok(v(a, 'Hatul') && v(b, 'Elol'), 'rugós vissza, bistabil marad');
    sim.manual.set(b.id + '.Be', 1); run(sim, 0.6); ok(v(b, 'Hatul')); sim.free();
  }
  // kapu megállítja a darabot, majd továbbengedi
  {
    const s = S.createScene(), a = S.createElem(s, 'szalag', 0, 0, 0, { len: 6 }), k = S.createElem(s, 'kapu', 1, 0, 0, {}); s.elems.push(a, k);
    const sim = new Sim(RAPIER, s, null), q = sim.addPart('kicsi', -2, 1.35, 0);
    sim.manual.set(a.id + '.Fut', 1); sim.manual.set(k.id + '.Zar', 1); run(sim, 5); ok(q.pos.x < 0.8 && q.pos.x > 0.5 && sim.value(k.id + '.Zarva'), 'feltartva: ' + q.pos.x);
    sim.manual.set(k.id + '.Zar', 0); run(sim, 1.2); ok(q.pos.x > 1.3, 'továbbengedve: ' + q.pos.x); sim.free();
  }
  // gombok: NC, vészleállító
  {
    const s = S.createScene(), a = S.createElem(s, 'gomb', 0, 0, 0, { contact: 'NC' }), v = S.createElem(s, 'vesz', 2, 0, 0, {}); s.elems.push(a, v);
    const sim = new Sim(RAPIER, s, null); ok(sim.value(a.id + '.Jel') === 1 && sim.value(v.id + '.Ok') === 1);
    sim.press(a.id, true); sim.press(v.id, true); run(sim, 0.02); ok(sim.value(a.id + '.Jel') === 0 && sim.value(v.id + '.Ok') === 0);
    sim.press(a.id, false); sim.press(v.id, false); run(sim, 0.02); ok(sim.value(a.id + '.Jel') === 1 && sim.value(v.id + '.Ok') === 0, 'a vészgomb reteszel'); sim.free();
  }
  // címek
  {
    const s = S.createScene(), a = S.createElem(s, 'gomb', 0, 0, 0, {}), b = S.createElem(s, 'gomb', 1, 0, 0, {}); s.elems.push(a, b);
    ok(S.bitAddr('%i0.3', 'I').text === '%I0.3' && !S.bitAddr('%Q0.3', 'I') && !S.bitAddr('%IW2', 'I') && !S.bitAddr('%IB2', 'I') && !S.bitAddr('%DB1.DBX0.0', 'I') && !S.bitAddr('', 'I'));
    a.io.Jel = '%I0.0'; ok(S.freeAddr(s, 'I') === '%I0.1'); b.io.Jel = '%I0.0'; ok(S.ioProblems(s).size === 1);
    b.io.Jel = ''; ok(S.assignFree(s, [b], ['%I0.0', '%I1.0']) === 1 && b.io.Jel === '%I1.0', 'a PLC lábai előbb');
  }
  // példák: betölthetők, mentés után is; a program hibátlanul fordul, minden cím a PLC valódi lába
  for (const ex of EXAMPLES) {
    const s = S.normalizeScene(JSON.parse(JSON.stringify(ex.make())));
    ok(s.elems.length === ex.make().elems.length);
    if (s.plc) { const p = new SoftPlc().load(s.plc.sol, s.plc.plcId); assert.deepStrictEqual(p.errors, []); assert.deepStrictEqual([...S.ioProblems(s, p.pins)], []); n += 2; }
  }
  // válogatószalag: a PLC-program végig jól válogat
  {
    const s = S.normalizeScene(EXAMPLES[0].make()), by = (nm) => s.elems.find((e) => e.name === nm);
    by('Lada_magas').p.empty = 4;
    const plc = new SoftPlc().load(s.plc.sol, s.plc.plcId), sim = new Sim(RAPIER, s, plc);
    plc.run(0); run(sim, 1); ok(sim.parts.length === 0 && sim.value(by('Jelzo').id + '.Piros') === 1, 'indításig áll');
    sim.press(by('Start').id, true); run(sim, 0.1); sim.press(by('Start').id, false); run(sim, 90);
    const hi = sim.byId.get(by('Lada_magas').id), lo = sim.byId.get(by('Lada_alacsony').id);
    console.log('  válogatás 90 s alatt – magas láda:', JSON.stringify(hi.kinds), 'alacsony láda:', JSON.stringify(lo.kinds), 'adagolt:', sim.spawned, 'elveszett:', sim.lost);
    ok(plc.state === 'RUN', plc.fault);
    ok(hi.kinds.magas >= 5 && !hi.kinds.kicsi && lo.kinds.kicsi >= 5 && !lo.kinds.magas, 'jól válogat');
    ok(hi.count + lo.count >= sim.spawned - 4, 'nem marad el darab a padlón');
    sim.press(by('Stop').id, true); run(sim, 0.1); sim.press(by('Stop').id, false); const c = sim.spawned; run(sim, 8); ok(sim.spawned === c && sim.value(by('Szalag').id + '.Fut') === 0, 'Stop');
    sim.free();
  }
  // átadás a Studiónak
  {
    const s = S.normalizeScene(EXAMPLES[1].make()), x = S.exportProject(s);
    ok(x.added === 11 && x.plc.tags.some((t) => t.name === 'Fem_Jel' && t.addr === '%I0.2')); T.normalizeSolution(JSON.parse(JSON.stringify(x.sol)));
    for (const e of s.elems) e.io = {}; ok(S.assignByName(s, x.plc.tags) === 11 && s.elems.find((e) => e.name === 'Fem').io.Jel === '%I0.2', 'címek név szerint');
    const s2 = EXAMPLES[0].make(); ok(S.exportProject(s2).added === 0, 'a meglévő változókhoz nem nyúl');
  }
  // ütközésvizsgálat: ami látszólag egymásba lóg, az ütközik; ami csak érintkezik vagy átnyúlik fölötte, az nem
  {
    const { overlaps, pairs } = await import('../factory/src/collide.js'), { defaultParams } = await import('../factory/src/elements.js');
    const E = (type, x, z, rot, p) => ({ id: type + x + z, type, x, z, rot: rot || 0, p: Object.assign(defaultParams(type), p) }), b = E('szalag', 0, 0);
    for (const o of [E('szalag', 0, 1), E('szalag', 4, 0), E('szalag', 0, 2.5, 1), E('kapu', 0, 0), E('adagolo', 0, 0), E('optikai', 0, 0.75, 1), E('henger', 0, 1, 1), E('csuszda', 3, 0)]) ok(!overlaps(b, o) && !overlaps(o, b), 'elfér: ' + o.type);
    for (const o of [E('szalag', 0, 0.75), E('szalag', 3.75, 0), E('kapu', 0, 0.5), E('optikai', 0, 0.5, 1), E('henger', 0, 0.75, 1), E('gomb', 1, 0.5), E('lada', 0, 0), E('kerites', 0, 0.25)]) ok(overlaps(b, o) && overlaps(o, b), 'ütközik: ' + o.type);
    ok(overlaps(E('henger', 0, 0), E('oszlop', 1, 0)), 'a tolólap útjában álló oszlop'); ok(!overlaps(E('henger', 0, 0), E('oszlop', 2, 0)));
    for (const ex of EXAMPLES) { const s = ex.make(); ok(pairs(s.elems, s.elems.map((e) => e.id)).size === 0, 'a példában nincs ütközés'); }
  }
  // élő kapcsolat: a Studio oldala (gyarlink.js) és a Gyár oldala együtt, valódi üzenetcsatornán
  {
    const { StudioLink } = await import('../factory/src/studio.js'), HOST = require('../app/src/gyarlink.js');
    const s = S.normalizeScene(EXAMPLES[0].make()), by = (nm) => s.elems.find((e) => e.name === nm), sol = T.normalizeSolution(s.plc.sol), plc = T.plcsOf(sol)[0];
    s.mode = 'studio'; ok(S.normalizeScene(JSON.parse(JSON.stringify(s))).mode === 'studio');
    let clock = 0, sims = {}, first = true, wall = 0; const events = [], x = { plc, get sim() { return sims[plc.id]; }, active: true, pins: ['%I0.0'], tags: plc.tags };
    const host = HOST.create({ now: () => wall, project: () => sol.name, plcs: () => [x], changed: (l, on) => events.push(on), tick: () => { const q = sims[plc.id]; if (q && q.state === 'RUN') { q.vm.scan(clock >>> 0, first); first = false; } }, addTags: () => ({ ok: true, msg: 'x' }), openProject: () => ({ ok: true, msg: 'y' }) });
    const link = new StudioLink({ now: () => wall }), settle = () => new Promise((r) => setTimeout(r, 4));
    link.start(); for (let i = 0; i < 50 && !link.cur; i++) await settle();
    ok(link.cur && link.cur.plc.id === plc.id && link.tagAt.get('%Q0.0') === 'Szalag', 'a Gyár megtalálja a Studiót');
    const sim = new Sim(RAPIER, s, link), go = async (sec) => { for (let i = Math.round(sec / 0.01); i > 0; i--) { clock += 10; wall += 10; sim.step(); const q = link.seq; for (let k = 0; k < 200 && link.got !== q; k++) await new Promise((r) => setImmediate(r)); } };
    await go(0.1); ok(link.state === 'NINCS PROGRAM' && events.join() === 'true');
    const vm = new T.VM(); vm.load(T.compileProject(plc, T.plcContext(sol, plc)).image); sims[plc.id] = { vm, state: 'RUN' };
    await go(0.2); ok(link.state === 'RUN' && vm.getBit(0, 0, 1) === 1, 'a Stop gomb nyugalmi 1-e a Studio bemenetén');
    vm.setBit(0, 1, 0, 1); await go(0.05); ok(vm.getBit(0, 1, 0) === 1 && !host.driven(plc.id, 1, 0) && host.driven(plc.id, 0, 0), 'a Gyár által nem hajtott bemenet a Studióé marad');
    sim.press(by('Start').id, true); await go(0.1); sim.press(by('Start').id, false); await go(30);
    const k = [sim.byId.get(by('Lada_magas').id).kinds, sim.byId.get(by('Lada_alacsony').id).kinds];
    ok(link.state === 'RUN' && vm.getBit(1, 0, 3) === 1 && sim.spawned >= 8 && k[0].magas > 0 && k[1].kicsi > 0 && !k[0].kicsi && !k[1].magas, 'a Studio programja hajtja a gépet: ' + sim.spawned + JSON.stringify(k));
    const g2 = new StudioLink({ now: () => wall }); g2.start(); for (let i = 0; i < 50 && !g2.cur; i++) await settle(); g2.flush(); await settle(); await settle(); ok(g2.state === 'FOGLALT', 'második Gyár: foglalt'); g2.close();
    sims[plc.id].state = 'STOP'; vm.mem[1].fill(0); await go(0.1); ok(link.state === 'STOP' && sim.value(by('Szalag').id + '.Fut') === 0);
    // megszakadás mindkét oldalon
    wall += 4000; host.poll(); ok(!host.linkOf(plc.id) && vm.getBit(0, 0, 1) === 0 && vm.getBit(0, 1, 0) === 1, 'kapcsolatvesztés: a hajtott bemenetek 0-ra esnek');
    ok(!link.online && link.out(S.bitAddr('%Q0.0', 'Q')) === 0); link.beat(true); ok(link.state === 'KERES');
    await settle(); await go(0.1); ok(link.online && host.linkOf(plc.id), 'magától visszakapcsolódik'); link.end(); await settle(); ok(!host.linkOf(plc.id), 'leválás');
    sim.free(); link.close(); host.close();
  }
  console.log(`Táltos Gyár: ${n} ellenőrzés rendben`);
})().catch((e) => { console.error(e); process.exit(1); });
