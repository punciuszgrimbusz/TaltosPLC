// Táltos Gyár – HMI-elem: képek és értékek a szimulált PLC-ből, érintés, kapcsolatvesztés, bekötés a gyakorlófalon (Node, rajzolás nélkül)
const path = require('path'), assert = require('assert');
const { pathToFileURL } = require('url');
const src = (f) => import(pathToFileURL(path.join(__dirname, '..', 'factory', 'src', f)).href);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
// vászon helyett mindent elnyelő rajzfelület; a kiírt szövegeket megjegyzi
const said = []; const grad = { addColorStop() {} };
const ctx = () => new Proxy({ measureText: (s) => ({ width: s.length * 10 }), createLinearGradient: () => grad, createRadialGradient: () => grad, fillText: (s) => said.push(s) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
globalThis.document = { createElement: () => ({ getContext: ctx, style: {} }) };
(async () => {
  const { SoftPlc, T } = await src('plc.js'), H = await src('hmi.js'), S = await src('scene.js'), { EXAMPLES } = await src('examples.js'), F = await src('fal/examples.js'), M = await src('fal/model.js'), { WallSim } = await src('fal/sim.js'), { WallPlc } = await src('fal/plc.js'), { StudioLink } = await src('studio.js');

  // melyik panel melyik HMI-t mutatja
  { const l = [{ id: 'a' }, { id: 'b' }], e = (id, hmi) => ({ id, p: { hmi: hmi || '' } }), q = [e('1'), e('2', 'a'), e('3')]; ok(H.chooseHmi(l, q, q[0]).id === 'b' && H.chooseHmi(l, q, q[1]).id === 'a' && H.chooseHmi(l, q, q[2]).id === 'b' && H.chooseHmi(l, [e('9', 'x')], e('9', 'x')) === null && H.chooseHmi([], q, q[0]) === null, 'választás'); }

  // csarnok, beépített PLC: a panel gombja indítja a gépet, a számláló megjelenik
  const s = S.normalizeScene(JSON.parse(JSON.stringify(EXAMPLES.find((x) => x.id === 'hmi').make()))), plc = new SoftPlc().load(s.plc.sol, s.plc.plcId); assert.deepStrictEqual(plc.errors, []);
  const el = s.elems.find((e) => e.type === 'hmi'); ok(el && plc.hmis.length === 1 && plc.hmis[0].name === 'HMI_panel' && plc.hmis[0].status, 'HMI a jelenetben és a projektben');
  const set = new H.HmiSet(); let t = 1000, why = '', power = true; const stopIn = () => plc.setIn(S.bitAddr('%I0.1', 'I'), 1);
  const go = (ms) => { for (let i = 0; i < ms; i += 10) { t += 10; plc.begin && plc.begin(); stopIn(); plc.scanUntil(t - 10, t); set.pump(t, [el], plc, () => ({ power, why })); } };
  why = H.NO_PLC.stop; go(200); const c = set.get(el.id); ok(!c.online && !c.model && said.includes(H.NO_PLC.stop.split(' ')[0]) || said.some((x) => x.startsWith('A gép áll')), 'álló gépnél üzenet: ' + said);
  why = ''; plc.run(t); go(400); ok(c.online && c.model && c.screen.objects.length > 8, 'megjött a kép');
  const bit = (a) => { const x = S.bitAddr(a, 'M') || null; void x; const [, b, i] = /(\d+)\.(\d)/.exec(a); return plc.vm.getBit(2, +b, +i); }, st = +plc.hmis[0].status.slice(3), at = (type, text) => { const o = c.screen.objects.find((q) => q.type === type && (!text || q.text === text)), z = c.model.size, k = Math.min(H.CW / z.w, H.CH / z.h); return [((o.x + o.w / 2) * k + (H.CW - z.w * k) / 2) / H.CW, ((o.y + o.h / 2) * k + (H.CH - z.h * k) / 2) / H.CH]; };
  ok(plc.vm.mem[0][st] === 0, 'állapotbájt: rendben');
  ok(!bit('%M0.0') && c.press(...at('button', 'Start')), 'gomb lenyomva'); go(20); c.release(); go(400); ok(bit('%M0.0') === 1 && bit('%M1.0') === 0, 'rövid koppintás is indít, utána elenged');
  ok(c.press(...at('button', 'Stop')), 'Stop'); go(200); ok(!bit('%M0.0') && bit('%M1.1') === 1, 'nyomva tartva 1'); c.release(); go(300); ok(bit('%M1.1') === 0, 'elengedve 0');
  // kapcsolat vagy táp elvesztése lenyomott gombbal: utána nem maradhat 1-ben
  c.press(...at('button', 'Start')); go(200); ok(bit('%M1.0') === 1); power = false; go(300); c.release(); ok(!c.online && !c.press(...at('button', 'Stop')) && plc.vm.mem[0][st] === 1, 'táp nélkül nem kezelhető, állapot: nem válaszol'); power = true; go(600); ok(c.online && bit('%M1.0') === 0, 'visszatérve elengedi a gombot');
  // kijelzett érték követi a PLC-t
  plc.vm.mem[2][10] = 1; plc.vm.mem[2][11] = 5; go(300); ok([...c.vals.values()].includes(261), 'élő érték'); said.length = 0; c.paint(t, true); ok(said.includes('261'), 'kiírja: ' + said);
  set.pump(t, [], plc, () => ({ power, why })); ok(!set.get(el.id), 'törölt elem');

  // gyakorlófal: bekötés nélkül nem él, RS485 és hálózati kábel, kapcsoló, fordított vezetékek
  const X = F.EXAMPLES.find((x) => x.id === 'hmi').make(), d = M.normalizeDoc(JSON.parse(JSON.stringify(X))), w = new WallSim(d), id = (q) => d.items.find((i) => i.name === q).id, it = d.items.find((i) => i.type === 'hmi'), wp = new WallPlc().load(d.plc.sol, d.plc.plcId); w.plc = wp;
  const hs = new H.HmiSet(), run = (sec) => { for (let i = 0; i < sec * 100; i++) { w.step(); hs.pump(w.ms, [it], wp, (e, x) => ({ power: w.st.get(e.id).el.P, why: w.hmiWhy(e, x ? x.conn : '') })); } }, find = (a) => d.cables.find((k) => k.a.join('.') === a || k.b.join('.') === a), cut = (a) => { const k = find(a); d.cables.splice(d.cables.indexOf(k), 1); w.rebuild(); return k; };
  run(1); const p = hs.get(it.id), pos = (type, i) => { const o = p.screen.objects.filter((q) => q.type === type)[i], k = H.CW / 800; return [((o.x + o.w / 2) * k) / H.CW, (o.y + o.h / 2) / 480]; }; ok(p.online && p.screen, 'a falon bekötve él: ' + p.why);
  ok(p.model.size.w === 800, 'képméret'); p.press(...pos('button', 0)); run(0.1); p.release(); run(12); const cyl = w.st.get(id('A1')), vm = wp.vm, word = (b) => vm.mem[2][b] * 256 + vm.mem[2][b + 1]; ok(word(10) >= 2 && word(12) === 10, `a hengert a panel járatja: ${word(10)} löket`); void cyl;
  // számbillentyűzet: kért löketszám átírása, határon kívüli érték nem megy ki
  ok(p.press(...pos('input', 0)) && p.pad, 'számbillentyűzet'); for (const k of ['1', '2', '3', '4', 'OK']) p.type(k); ok(p.pad && p.pad.msg, 'határ'); p.type('C'); for (const k of ['2', '5', 'OK']) p.type(k); run(0.3); ok(!p.pad && word(12) === 25, 'beírt érték: ' + word(12));
  const net = cut('' + it.id + '.NET'); run(2); ok(!p.online && /hálózati kábel/.test(p.why), 'kihúzott kábel: ' + p.why); w.hmiConn = new Map([[it.id, 'wifi']]); ok(w.problems().some((q) => /nincs bekötve: hálózati kábel/.test(q.text)), 'ellenőrzés');
  // hálózati kapcsolón át, csak ha az is kap tápot
  const sw = M.createItem(d, 'halozat', -100, 150); d.items.push(sw); M.connect(d, [it.id, 'NET'], [sw.id, 'P1']); M.connect(d, [sw.id, 'P4'], [id('PLC'), 'NET']); w.rebuild(); run(1); ok(!p.online, 'táp nélküli kapcsoló'); M.connect(d, [sw.id, 'L+'], [id('G1'), 'L2']); M.connect(d, [sw.id, 'M'], [id('G1'), 'M2']); w.rebuild(); run(1); ok(p.online, 'kapcsolón át: ' + p.why); void net;
  ok(/már van hálózati kábel/.test(M.canPlug(d, [it.id, 'NET'], [sw.id, 'P2'])) && /csak hálózati aljzatba/.test(M.canPlug(d, [sw.id, 'P2'], [it.id, 'M'])), 'dugaszolási szabályok');
  // RS485
  const P = id('PLC'), R = [it.id, 'RS'], rs = () => { w.rebuild(); run(0.1); return w.hmiWhy(it, 'rtu'); }; ok(/Nincs bekötve az RS485/.test(rs()));
  const k5 = M.connect(d, R, [P, 'RS']); ok(rs() === '' && w.rtuWhy(it, M.itemOf(d, P)) === '', 'RS485 jó'); k5.swap = true; ok(/fel van cserélve/.test(rs()), 'felcserélve');
  { const r = M.normalizeDoc(JSON.parse(JSON.stringify(d))); ok(r.cables.filter((k) => k.swap).length === 1 && M.cableColor(r, r.cables.find((k) => k.swap)) === M.BUS_COLOR, 'a felcserélés mentődik, lila köpeny'); } delete k5.swap;
  // sorba fűzés: PLC → másik panel → panel; egy csatlakozóba két kábel mehet
  { const h2 = M.createItem(d, 'hmi', 0, 0); d.items.push(h2); d.cables = d.cables.filter((k) => k !== k5); M.connect(d, [P, 'RS'], [h2.id, 'RS']); ok(rs() !== ''); const l = M.connect(d, [h2.id, 'RS'], R); ok(rs() === '', 'átfűzve'); l.swap = true; ok(/felcser|fel van/.test(rs())); delete l.swap;
    const h3 = M.createItem(d, 'hmi', 0, 0); d.items.push(h3); ok(/már két kábel/.test(M.canPlug(d, [h3.id, 'RS'], [h2.id, 'RS'])) && /lila keret/.test(M.canPlug(d, [h3.id, 'RS'], [P, 'L+'])) && /lila keret/.test(M.canPlug(d, [h3.id, 'NET'], [P, 'RS'])), 'dugaszolási szabályok'); M.removeItems(d, [h2.id, h3.id]); }
  // a 0.9.0-s két külön vezeték egy érpárrá áll össze
  { const q = JSON.parse(JSON.stringify(d)), old = (a, b) => ({ a: [it.id, a], b: [P, b], slack: 20, clips: [] }), n = q.cables.length, load = (...l) => M.normalizeDoc(Object.assign({}, q, { cables: q.cables.concat(l) })).cables.slice(n); const g = load(old('A', 'A'), old('B', 'B')), x = load(old('A', 'B'), { a: [P, 'A'], b: [it.id, 'B'] }); ok(g.length === 1 && !g[0].swap && g[0].a[1] === 'RS' && x.length === 1 && x[0].swap && load(old('A', 'A')).length === 0, 'régi mentés'); }
  M.connect(d, R, [P, 'RS']); w.rebuild();
  // a falon lévő PLC nélkül áram
  cut(P + '.L+'); run(2); ok(!p.online && /nem kap 24 V/.test(p.why), p.why); cut(it.id + '.L+'); run(0.2); ok(!p.power, 'sötét kijelző');
  { const r = M.normalizeDoc(JSON.parse(JSON.stringify(d))); ok(r.items.length === d.items.length && r.cables.length === d.cables.length, 'mentés és visszatöltés'); }

  // élő kapcsolat: a Studio adja a képet és az értékeket; régi Studio, letöltetlen program, új képernyő
  {
    const HOST = require('../app/src/gyarlink.js'), sol = T.normalizeSolution(JSON.parse(JSON.stringify(s.plc.sol))), pl = T.plcsOf(sol)[0]; let wall = 0, sims = {}, mode = null, hc = T.compileHmiOf(sol, pl, T.hmisOf(sol, pl)[0].id); if (hc.hc) hc = hc.hc;
    const x = { plc: pl, get sim() { return sims[pl.id]; }, active: true, pins: [], tags: pl.tags, get hmis() { return T.hmisOf(sol, pl); } };
    const host = HOST.create({ now: () => wall, project: () => sol.name, plcs: () => [x], changed() {}, tick() {}, addTags: () => ({ ok: true }), openProject: () => ({ ok: true }), hmi: () => (mode ? { err: mode } : { hc }), serve: T.hmiServe });
    const link = new StudioLink({ now: () => wall }), nap = () => new Promise((r) => setTimeout(r, 2)), hset = new H.HmiSet(), spin = async (k) => { for (let i = 0; i < k; i++) { wall += 20; if (i % 10 === 0) link.beat(true); link.flush(); hset.pump(wall, [el], link, () => ({ power: true, why: link.online ? '' : 'x' })); await nap(); } };
    link.start(); await spin(30); const q = hset.get(el.id); ok(q.note === 'program', 'nincs program: ' + q.note);
    const vm = new T.VM(); vm.load(T.compileProject(pl, T.plcContext(sol, pl)).image); sims[pl.id] = { vm, state: 'RUN' }; vm.scan(0, true); await spin(40); ok(q.online && q.model, 'kép a Studióból: ' + q.note);
    ok(vm.mem[0][+x.hmis[0].status.slice(3)] === 0, 'panel-állapotbájt a Studióban'); q.press(...at('button', 'Start')); await spin(15); ok(vm.getBit(2, 1, 0) === 1, 'a gomb a Studio szimulátorát írja'); q.release(); await spin(15); ok(vm.getBit(2, 1, 0) === 0, 'elengedve');
    // a Gyár megakad (lassú gép) lenyomott gombbal: ez nem kapcsolatvesztés, a gombnyomás nem veszhet el; a Studio valódi hallgatása viszont az
    q.press(...at('button', 'Start')); wall += 2500; await spin(15); ok(q.online && vm.getBit(2, 1, 0) === 1, 'megakadás után is él, a gomb átért'); q.release(); wall += 2500; await spin(15); ok(vm.getBit(2, 1, 0) === 0, 'és el is enged');
    { const send = link.send; link.send = () => {}; await spin(100); ok(!link.online && !q.online, 'valódi hallgatás: megszakadt'); link.send = send; await spin(120); ok(link.online && q.online, 'magától visszakapcsolódik'); }
    mode = 'letoltes'; await spin(15); ok(q.note === 'letoltes' && !q.online && !q.press(0.5, 0.5), 'letöltetlen változás'); mode = null; await spin(20); ok(q.online, 'letöltés után újra él');
    link.end(); link.close(); host.close();
  }
  console.log(`Gyár HMI: ${n} ellenőrzés rendben`);
})().catch((e) => { console.error(e); process.exit(1); });
