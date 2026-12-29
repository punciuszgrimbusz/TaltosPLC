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
  const { ELEMENTS, PARTS, partModel } = await src('elements.js'), { meshVox } = await src('voxel.js'), E2 = await src('elements.js'), C = await src('collide.js');
  const run = (sim, s) => { for (let i = 0; i < s * 100; i++) sim.step(); };

  // modellek: minden elem alap- és szélső paraméterekkel felépül
  for (const t of Object.keys(ELEMENTS)) for (const pick of ['def', 'min', 'max']) {
    const raw = {}; for (const d of ELEMENTS[t].params) raw[d.key] = d.kind === 'num' ? d[pick] : d.def;
    const p = S.normalizeParams(t, raw), gs = ELEMENTS[t].build(p);
    ok(gs.length && gs.every((g) => meshVox(g.vox).index.length > 0), `${t} (${pick}): üres modell`);
  }
  for (const k of Object.keys(PARTS)) ok(meshVox(partModel(PARTS[k])).index.length > 0);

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
  // döntött pálya: sík pályáról fel, majd le (lefelé laposabban: a magas darab a meredek lejtő élén felborul); megállítva a lejtőn nem csúszik vissza; minden kivitelben és irányban
  for (const kind of ['szalag', 'gorgos']) for (const rot of [0, 1]) for (const up of [1, -1]) {
    const rise = kind === 'gorgos' ? up * 12 : up > 0 ? 22 : -14, h0 = up > 0 ? 16 : 16 - rise, s = S.createScene(), d = rot ? [0, -1] : [1, 0];
    const a = S.createElem(s, 'szalag', -3 * d[0], -3 * d[1], rot, { len: 2, h: h0 }), k = S.createElem(s, 'lejto', 0, 0, rot, { kind, len: 4, h: h0, rise, rail: 'ket' }), b = S.createElem(s, 'szalag', 3 * d[0], 3 * d[1], rot, { len: 2, h: h0 + rise });
    s.elems.push(a, k, b); const id = `döntött ${kind} ${rot} ${rise}: `;
    ok(k.p.rise === rise && !C.pairs(s.elems, s.elems.map((e) => e.id)).size, id + 'a csatlakozó pályákkal nem ütközik');
    for (const part of ['kicsi', 'magas']) {
      const sim = new Sim(RAPIER, s, null), q = sim.addPart(part, -3 * d[0], h0 / 16 + 0.45, -3 * d[1]), at = () => q.pos.x * d[0] + q.pos.z * d[1];
      for (const e of s.elems) sim.manual.set(e.id + '.Fut', 1);
      let t = 0; while (at() < 0 && t++ < 600) sim.step();
      ok(Math.abs(at()) < 0.05 && Math.abs(q.pos.y - (h0 + rise / 2) / 16 - PARTS[part].h / 32) < 0.08, id + part + ' a pálya közepén: ' + JSON.stringify(q.pos));
      sim.manual.set(k.id + '.Fut', 0); run(sim, 1); const p0 = at(); run(sim, 2); ok(Math.abs(at() - p0) < 0.03, id + part + ' megállítva a helyén marad: ' + (at() - p0));
      sim.manual.set(k.id + '.Fut', 1); t = 0; while (at() < 3 && t++ < 600) sim.step();
      const up1 = 1 - 2 * (q.rot.x ** 2 + q.rot.z ** 2);
      ok(at() >= 3 && up1 > 0.98 && Math.abs(q.pos.y - (h0 + rise) / 16 - PARTS[part].h / 32) < 0.05, id + part + ' állva átér a másik szintre: ' + JSON.stringify([q.pos, up1]));
      sim.free();
    }
  }
  {
    const f = (o) => S.normalizeParams('lejto', Object.assign({ len: 4, h: 16 }, o)).rise;
    ok(f({ rise: 60 }) === 22 && f({ rise: 60, kind: 'gorgos' }) === 12 && f({ rise: -60 }) === -10 && f({ rise: 22, h: 70 }) === 10, 'az emelkedés a dőlésszöghöz és a szintekhez igazodik');
  }
  // színérzékelő: kimenetenként egy szín, tűréssel; oldalról és felülről
  const FOOT = [[0, 1], [1, 0], [0, -1], [-1, 0]];      // felülről néző érzékelő: a talpa merre áll a fejétől
  for (const view of ['oldal', 'felul']) for (let rot = 0; rot < 4; rot++) {
    const s = S.createScene(), z = 0.75, w = (view === 'oldal' ? [[-1, 0], [0, 1], [1, 0], [0, -1]] : FOOT)[rot];      // rot 1: −z felé néz
    const belt = S.createElem(s, 'szalag', 0, 0, view === 'oldal' ? (rot + 1) % 4 : rot, { len: 2 });
    const e = S.createElem(s, 'szin', w[0] * z, w[1] * z, rot, { view, colors: [{ n: 1, color: '#2f74d6' }, { n: 4, color: '#e5761c', tol: 5 }, { n: 2, color: '#3a80e0', tol: 10 }] });
    e.p = S.normalizeParams('szin', e.p); s.elems.push(belt, e); ok(!C.overlaps(belt, e), 'színérzékelő elfér a pálya mellett');
    ok(E2.signalsOf(e).map((q) => q.key).join() === 'Szin1,Szin2,Szin4,Targy' && e.p.colors[0].name === 'Kék' && e.p.colors[2].name === 'Narancs', 'kimenetek és színnevek');
    const see = (part) => { const sim = new Sim(RAPIER, s, null); if (part) sim.addPart(part, 0, 1.35, 0); run(sim, 0.6); const r = ['Szin1', 'Szin2', 'Szin4', 'Targy'].map((k) => sim.input(e.id + '.' + k)).join(''); sim.free(); return r; };
    const id = `színérzékelő ${view} ${rot}: `;
    ok(see(null) === '0000', id + 'üres pálya'); ok(see('kicsi') === '1101', id + 'kék: két átfedő tartomány ' + see('kicsi')); ok(see('magas') === '0011', id + 'narancs'); ok(see('fem') === '0001', id + 'ismeretlen szín: csak a tárgyjel');
    ok(see(Object.assign({}, PARTS.magas, { color: '#f0962c' })) === '0001', id + 'más árnyalat a szűk tűrésen kívül');
  }
  {
    const c = S.normalizeParams('szin', { colors: [{ n: 3, color: 'x' }, { n: 3, color: '#ffffff', tol: 999 }, null] }).colors;
    ok(new Set(c.map((q) => q.n)).size === 3 && c.every((q) => q.tol <= 60 && /^#/.test(q.color)), 'hibás színlista rendbe hozva');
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
  // görgős ív: minden állásban, mindkét irányban, minden sugárral a kimenet közepén adja ki a darabot, vele fordulva
  for (let rot = 0; rot < 4; rot++) for (const turn of ['jobb', 'bal']) for (const r of ['1', '1.5', '2']) for (const rail of ['ket', 'nincs']) {
    const s = S.createScene(), a = S.createElem(s, 'iv', 1, 2, rot, { turn, r, rail }), k = turn === 'bal' ? -1 : 1, R = +r, h = (R + 0.5) / 2; s.elems.push(a);
    const sim = new Sim(RAPIER, s, null), w = sim.toWorld(a, -h + 0.05, 1.23, k * (h - R)), q = sim.addPart('kicsi', w.x, w.y, w.z, rot);
    run(sim, 0.3); sim.manual.set(a.id + '.Fut', 1); run(sim, R * Math.PI / 2 - 0.2);
    const l = sim.toLocal(a, q.pos), yaw = 2 * Math.atan2(q.rot.y, q.rot.w) - rot * Math.PI / 2, dy = Math.abs(Math.atan2(Math.sin(yaw + k * Math.PI / 2), Math.cos(yaw + k * Math.PI / 2)));
    ok(Math.abs(l.x - (R - h)) < 0.08 && k * l.z > h - 0.6 && q.pos.y > 1.1, `ív rot ${rot} ${turn} r${r} ${rail}: ${JSON.stringify(l)}`); ok(dy < 0.45, 'a darab együtt fordul: ' + dy);
    sim.manual.set(a.id + '.Vissza', 1); run(sim, 1); const b = sim.toLocal(a, q.pos); ok(k * b.z < k * l.z - 0.4, 'ív hátramenet'); sim.free();
  }
  // legnagyobb darab a legszűkebb, kétoldalt terelős íven, előtte-utána görgős pálya
  {
    const s = S.createScene(), a = S.createElem(s, 'gorgos', 0, 0, 0, { len: 2, rail: 'ket' }), b = S.createElem(s, 'iv', 1.75, 0.25, 0, {}), c = S.createElem(s, 'gorgos', 2, 2, 3, { len: 2, rail: 'ket' }); s.elems.push(a, b, c);
    const sim = new Sim(RAPIER, s, null), big = E2.normalizePart({ w: 12, d: 12, h: 15 }, 0), hord = E2.normalizePart({ w: 8, h: 12, shape: 'henger' }, 1); for (const e of s.elems) sim.manual.set(e.id + '.Fut', 1);
    for (const spec of [big, hord]) { const q = sim.addPart(spec, -0.6, 1.5, 0); let m = -9; for (let i = 0; i < 700 && !q.dead; i++) { sim.step(); if (q.pos.y > 1.1) m = Math.max(m, q.pos.z); } ok(m > 2.7, `${spec.shape} végigmegy a kanyaron: ${m}`); }
    sim.free();
  }
  // fordítóasztal: egyenesen átadja, elfordulva oldalra, mindkét irányban
  for (let rot = 0; rot < 4; rot++) for (const turn of ['jobb', 'bal']) {
    const s = S.createScene(), a = S.createElem(s, 'fordito', 0, 0, rot, { turn }), k = turn === 'bal' ? -1 : 1; s.elems.push(a);
    const sim = new Sim(RAPIER, s, null), v = (n) => sim.value(a.id + '.' + n), w = sim.toWorld(a, -0.6, 1.23, 0), q = sim.addPart('kicsi', w.x, w.y, w.z, rot);
    run(sim, 0.2); ok(v('Alap') && !v('Elfordulva') && !v('Darab')); sim.manual.set(a.id + '.Fut', 1);
    for (let i = 0; i < 200 && !v('Darab'); i++) sim.step(); ok(v('Darab'), 'a darab a közepén jelez'); sim.manual.set(a.id + '.Fut', 0); run(sim, 0.4);
    let l = sim.toLocal(a, q.pos); ok(Math.hypot(l.x, l.z) < 0.08, 'középen áll meg: ' + JSON.stringify(l));
    sim.manual.set(a.id + '.Fordul', 1); run(sim, 0.7); ok(!v('Alap') && !v('Elfordulva')); run(sim, 1); ok(v('Elfordulva') && v('Darab'));
    sim.manual.set(a.id + '.Fut', 1); run(sim, 0.6); l = sim.toLocal(a, q.pos); ok(k * l.z > 0.4 && Math.abs(l.x) < 0.1, `oldalra adja (${turn}, ${rot}): ${JSON.stringify(l)}`);
    sim.free();
  }
  // emelő: szintek, középső szinten pontosan megáll, a darabot viszi; a kocsi alatti darabra nem megy rá
  for (const rot of [0, 1]) {
    const s = S.createScene(), a = S.createElem(s, 'emelo', 0, 0, rot, { up: 32, mid: 14 }); s.elems.push(a);
    const sim = new Sim(RAPIER, s, null), v = (n) => sim.value(a.id + '.' + n), set = (n, x) => sim.manual.set(a.id + '.' + n, x), q = sim.addPart('magas', 0, 1.45, 0), i = sim.byId.get(a.id);
    run(sim, 0.3); ok(v('Lent') && v('Darab') && !v('Kozep') && !v('Fent')); set('Fel', 1); for (let n = 0; n < 300 && !v('Kozep'); n++) sim.step(); set('Fel', 0); run(sim, 0.6);
    ok(v('Kozep') && Math.abs(i.pos - 14 / 16) < 0.002, 'középső szint: ' + i.pos); set('Fel', 1); run(sim, 2); ok(v('Fent') && !v('Lent') && Math.abs(q.pos.y - (1 + 2 + 13 / 32)) < 0.03 && v('Darab'), 'felső szint: ' + q.pos.y);
    set('Le', 1); run(sim, 0.5); ok(v('Fent'), 'Fel és Le együtt: áll'); set('Fel', 0); run(sim, 3); ok(v('Lent') && Math.abs(q.pos.y - (1 + 13 / 32)) < 0.03, 'a darab együtt süllyed: ' + q.pos.y);
    set('Le', 0); set('Fel', 1); run(sim, 3); const u = sim.addPart('magas', 0, 0.45, 0); set('Fel', 0); set('Le', 1); run(sim, 4); ok(!v('Lent') && i.pos >= 0 && u.pos.y < 0.5 && Math.hypot(u.pos.x, u.pos.z) < 0.1, 'a kocsi megáll az alatta lévő darab fölött: ' + i.pos); sim.free();
  }
  // 3 szintű szétosztás: középről fel és le, az emelő egyik oldaláról a másikra
  for (const go of ['Fel', 'Le']) {
    const s = S.createScene(), a = S.createElem(s, 'gorgos', -1.5, 0, 0, { len: 2, h: 28 }), e = S.createElem(s, 'emelo', 0, 0, 0, {}), up = S.createElem(s, 'gorgos', 1.5, 0, 0, { len: 2, h: 40, legs: 'bak' }), lo = S.createElem(s, 'gorgos', 1.5, 0, 0, { len: 2 }); s.elems.push(a, e, up, lo);
    ok(C.pairs(s.elems, s.elems.map((x) => x.id)).size === 0, 'az emeletes pályák elférnek egymás fölött');
    const sim = new Sim(RAPIER, s, null), v = (n) => sim.value(e.id + '.' + n), set = (x, n, y) => sim.manual.set(x.id + '.' + n, y);
    set(e, 'Fel', 1); for (let n = 0; n < 300 && !v('Kozep'); n++) sim.step(); set(e, 'Fel', 0); run(sim, 0.5);
    const q = sim.addPart('kicsi', -1.5, 28 / 16 + 0.25, 0); set(a, 'Fut', 1); set(e, 'Fut', 1); for (let n = 0; n < 400 && !v('Darab'); n++) sim.step(); set(a, 'Fut', 0); set(e, 'Fut', 0); run(sim, 0.4); ok(v('Darab') && Math.abs(q.pos.x) < 0.1, 'középen áll a kocsin: ' + q.pos.x);
    set(e, go, 1); run(sim, 1.5); set(e, 'Fut', 1); set(up, 'Fut', 1); set(lo, 'Fut', 1); run(sim, 1.6); ok(q.pos.x > 1 && Math.abs(q.pos.y - ((go === 'Fel' ? 40 : 16) / 16 + 7 / 32)) < 0.05, `${go}: ${JSON.stringify(q.pos)}`); sim.free();
  }
  // terelősín: a ferdén érkező darabot a pályán tartja; anélkül leesik
  for (const rail of ['ket', 'nincs']) {
    const s = S.createScene(), a = S.createElem(s, 'szalag', 0, 0, 0, { len: 6, rail }); s.elems.push(a); const sim = new Sim(RAPIER, s, null), q = sim.addPart('kicsi', -2, 1.25, 0);
    sim.manual.set(a.id + '.Fut', 1); for (let i = 0; i < 90; i++) { const w = q.body.linvel(); if (q.pos.y > 1.15) q.body.setLinvel({ x: w.x, y: w.y, z: 0.6 }, true); sim.step(); } run(sim, 1); ok((q.pos.y > 1.1) === (rail === 'ket'), 'terelősín: ' + rail); sim.free();
  }
  // saját darabok az adagolóban: méret, alak, anyag, arány, sorrend; a régi keverék-beállítás átalakul
  {
    ok(S.normalizeParams('adagolo', { mix: 'anyag' }).items.map((q) => q.id).join() === 'kicsi,fem' && S.normalizeParams('adagolo', {}).items.length === 3, 'régi jelenet');
    const bad = S.normalizeParams('adagolo', { items: [{ w: 99, d: -4, h: 'x', color: 'red', share: 0, id: 'a' }, { id: 'a', shape: 'henger', w: 6, d: 9, name: ' <b> ' }, null] }).items;
    ok(bad.length === 3 && bad[0].w === 12 && bad[0].d === 3 && bad[0].h === 8 && bad[0].color === '#2f74d6' && bad[0].share === 1 && bad[1].d === 6 && bad[1].name === '<b>' && new Set(bad.map((q) => q.id)).size === 3, 'hibás adat: ' + JSON.stringify(bad));
    ok(S.normalizeParams('adagolo', { items: Array(20).fill({}) }).items.length === 6);
    const items = [{ name: 'Nagy', w: 12, d: 12, h: 15, share: 2 }, { name: 'Hordó', shape: 'henger', w: 6, h: 10, metal: true }, { name: 'Lapka', w: 5, d: 9, h: 3 }];
    const s = S.createScene(), a = S.createElem(s, 'adagolo', -2, 0, 0, S.normalizeParams('adagolo', { items, order: 'sor', mode: 'auto', ival: 1.5 })), b = S.createElem(s, 'szalag', 0, 0, 0, { len: 6 }), l = S.createElem(s, 'lada', 4.5, 0, 0, { empty: 2, size: 3, wall: 12 }), f = S.createElem(s, 'induktiv', 1, 0.75, 1, {}); s.elems.push(a, b, l, f);
    ok(C.pairs(s.elems, s.elems.map((x) => x.id)).size === 0); const other = S.createElem(s, 'adagolo', 0, 5, 0); other.p.items[0].w = 3; ok(PARTS.kicsi.w === 8 && S.createElem(s, 'adagolo', 0, 5, 0).p.items[0].w === 8, 'az adagolók darabjai függetlenek');
    const sim = new Sim(RAPIER, s, null), seen = []; let last = 0, metal = 0, m0 = 0; sim.manual.set(b.id + '.Fut', 1);
    for (let i = 0; i < 1600; i++) { sim.step(); for (const q of sim.parts) if (q.id > last) { last = q.id; seen.push(q.spec.name); } const m = sim.value(f.id + '.Jel'); if (m && !m0) metal++; m0 = m; }
    ok(seen.slice(0, 8).join() === 'Nagy,Nagy,Hordó,Lapka,Nagy,Nagy,Hordó,Lapka', 'sorban, arány szerint: ' + seen); ok(metal >= 1 && metal <= 3, 'a fém hordót látja az induktív: ' + metal);
    const n = sim.byId.get(l.id).names; ok(n.Nagy >= 3 && n['Hordó'] >= 1 && n.Lapka >= 1 && sim.lost === 0, 'láda számlálója név szerint: ' + JSON.stringify(n)); sim.free();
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
  // lefelé néző érzékelő: magasság, fém, NC; a pályát magát nem látja, és szalagra, ívre is elfér
  for (const rot of [0, 1, 2, 3]) {
    const s = S.createScene(); s.elems.push(S.createElem(s, 'szalag', 0, 0, rot, {}));
    const [fx, fz] = FOOT[rot].map((v) => v * 0.75), F = (p) => S.createElem(s, 'felso', fx, fz, rot, p), any = F({}), hi = F({ min: 10 }), nc = F({ min: 10, contact: 'NC' }), fe = F({ kind: 'ind' }), es = [any, hi, nc, fe]; s.elems.push(...es);
    ok(!C.overlaps(s.elems[0], any), 'elfér a szalag fölött'); ok(!C.overlaps(S.createElem(s, 'fordito', 0, 0, 0, {}), S.createElem(s, 'felso', 0, 0.9375, 0, { arm: 14 })), 'a fordítóasztal fölött hosszabb karral');
    // a kinyúlás a fejet viszi, a talp a helyén marad; a régi fájl feje is ott marad, ahol volt
    { const g = (arm) => C.gridOf(Object.assign({}, any, { p: Object.assign({}, any.p, { arm }) })), a = g(11), b = g(40), side = [['z', -1], ['x', -1], ['z', 1], ['x', 1]][rot], lo = (q) => (side[1] < 0 ? q[side[0]] + q[side[0] === 'x' ? 'w' : 'd'] : q[side[0]]); ok(lo(a) === lo(b), 'a talp nem mozdul'); const old = S.normalizeScene({ format: 'taltos-gyar', version: 1, elems: [{ type: 'felso', x: 2, z: 3, rot, p: { arm: 20 } }] }).elems[0], q = E2.rayOf(old), w = [old.x + FOOT[rot][0] * q.z / 16, old.z + FOOT[rot][1] * q.z / 16]; ok(Math.hypot(w[0] - 2, w[1] - 3) < 1e-9, 'régi fájl: a fej a helyén ' + w); }
    for (const [kind, want] of [[null, [0, 0, 1, 0]], ['kicsi', [1, 0, 1, 0]], ['magas', [1, 1, 0, 0]], ['fem', [1, 0, 1, 1]]]) { const sim = new Sim(RAPIER, s, null); if (kind) sim.addPart(kind, 0, 1 + PARTS[kind].h / 32 + 0.01, 0); run(sim, 0.3); assert.deepStrictEqual(es.map((e) => sim.value(e.id + '.Jel')), want, 'felső ' + kind); n++; sim.free(); }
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
  // kétszintes válogató: az emelő fentre és lentre, a fordítóasztal oldalra válogat
  {
    const s = S.normalizeScene(EXAMPLES.find((x) => x.id === 'ketszint').make()), by = (nm) => s.elems.find((e) => e.name === nm), plc = new SoftPlc().load(s.plc.sol, s.plc.plcId), sim = new Sim(RAPIER, s, plc);
    plc.run(0); run(sim, 1); sim.press(by('Start').id, true); run(sim, 0.1); sim.press(by('Start').id, false); run(sim, 240);
    const N = (nm) => sim.byId.get(by(nm).id).names, a = N('Lada_magas'), b = N('Lada_muanyag'), c = N('Lada_fem'); console.log('  kétszintes, 240 s:', JSON.stringify([a, b, c]), 'adagolt:', sim.spawned, 'elveszett:', sim.lost, 'pályán:', sim.parts.length);
    ok(plc.state === 'RUN' && Object.keys(a).join() === 'Narancs torony' && Object.keys(c).join() === 'Fémkocka' && Object.keys(b).sort().join() === 'Kék doboz,Zöld hordó' && a['Narancs torony'] >= 4 && c['Fémkocka'] >= 2, 'két szintre válogat');
    ok(Object.values(a).concat(Object.values(b), Object.values(c)).reduce((x, y) => x + y, 0) >= sim.spawned - 3, 'nem marad el darab'); sim.free();
  }
  // sok I/O: nyolc sor egyetlen szimulált PLC-n
  {
    const s = S.normalizeScene(EXAMPLES.find((x) => x.id === 'nyolcsor').make()), by = (nm) => s.elems.find((e) => e.name === nm), plc = new SoftPlc().load(s.plc.sol, s.plc.plcId), sim = new Sim(RAPIER, s, plc), t0 = Date.now();
    ok(T.isVirtual(plc.plc.device) && plc.pins.size === 128, 'szimulált PLC 64/64');
    plc.run(0); run(sim, 1); sim.press(by('Start').id, true); run(sim, 0.1); sim.press(by('Start').id, false); run(sim, 60);
    let good = 0; for (let n = 1; n <= 8; n++) { const a = sim.byId.get(by(`Sor${n}_Lada_magas`).id).kinds, b = sim.byId.get(by(`Sor${n}_Lada_alacsony`).id).kinds; if (a.magas >= 2 && !a.kicsi && b.kicsi >= 2 && !b.magas) good++; }
    console.log('  nyolcsoros, 60 s:', good, 'sor válogat jól, számítási idő', Date.now() - t0, 'ms'); ok(plc.state === 'RUN' && good === 8, 'mind a nyolc sor válogat'); sim.free();
  }
  // PLC-típus: a címek szerint, kézzel választva, a csatolt program megtartásával
  {
    const s = S.createScene('Nagy'), B = (a) => { const e = S.createElem(s, 'gomb', 0, 0, 0, {}); e.io.Jel = a; s.elems.push(e); }, cpu = () => S.exportProject(s).plc.device;
    ok(S.pickCpu(['%I0.0', '%Q0.5']) === 'esp32c6-supermini' && S.pickCpu(['%I1.5']) === 'taltos-s3' && S.pickCpu(['%I1.6']) === T.SIM_CPU);
    B('%I0.0'); ok(cpu().profile === 'esp32c6-supermini'); B('%I30.7'); ok(T.isVirtual(cpu()) && cpu().pins.some((p) => p.addr === '%I30.7'), 'a modulsor a címig bővül');
    s.cpu = 'taltos-s3'; ok(S.normalizeScene(JSON.parse(JSON.stringify(s))).cpu === 'taltos-s3' && cpu().profile === 'taltos-s3', 'kézi választás');
    ok(S.normalizeScene({ format: 'taltos-gyar', elems: [] }).cpu === 'auto' && S.missingPins(['%I0.0', '%I30.7'], new Set(['%I0.0'])).join() === '%I30.7');
    const v = S.normalizeScene(EXAMPLES[0].make()), w = S.withCpu(v.plc, T.SIM_CPU, ['%Q20.0']), p = new SoftPlc().load(w.sol, w.plc.id); assert.deepStrictEqual(p.errors, []); ok(p.pins.has('%Q20.0') && p.plc.tags.length === 13 && v.plc.sol.devices[0].device.profile === 'esp32c6-supermini', 'a program marad, az eredeti érintetlen');
  }
  // átadás a Studiónak
  {
    const s = S.normalizeScene(EXAMPLES.find((x) => x.id === 'fem').make()), x = S.exportProject(s);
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
  // jelzőoszlop: 1–5 lámpa szabad színekkel; a régi jelenet lámpái és címei változatlanok
  {
    const key = (p) => ELEMENTS.oszlop.signals(S.normalizeParams('oszlop', p)).map((x) => x.key).join(), H = (p) => ELEMENTS.oszlop.build(S.normalizeParams('oszlop', p));
    ok(key({ hgt: 24 }) === 'Zold,Sarga,Piros' && key({ n: 1 }) === 'Zold' && key({ n: 9 }) === 'Zold,Sarga,Piros,Kek,Feher', key({ n: 9 }));
    ok(key({ n: 4, c1: 'red', c2: 'red', c4: 'lila' }) === 'Piros,Piros2,Piros3,Kek', 'azonos színek sorszámmal, ismeretlen szín helyett az alap'); ok(H({ n: 5 }).filter((g) => g.lamp).length === 5 && H({ n: 1 })[0].vox.h === 30 && H({})[0].vox.h === 40);
    ok(ELEMENTS.oszlop.signals(S.normalizeParams('oszlop', { c1: 'blue' }))[0].label === 'Kék lámpa');
  }
  // séta: lépcső, híd, pódium, ugrás, guggolás, korlát
  {
    const { Walker, BODY } = await src('walk.js'), ex = S.normalizeScene(EXAMPLES.find((x) => x.id === 'setapalya').make()), at = (elems, x, z) => { const w = new Walker(); w.solids = C.solidsOf(elems); Object.assign(w.m, { x, z }); return w; };
    // egyenesen a célpont felé; jump: amint a talajon van, ugrik
    const go = (w, x, z, o = {}) => { let top = 0; for (let i = 0; i < 1200; i++) { const dx = x - w.m.x, dz = z - w.m.z, d = Math.hypot(dx, dz); if (d < 0.05 && w.m.ground) break; const v = Math.min(d, (o.v || 2.4) / 60) / (d || 1); w.step(1 / 60, dx * v, dz * v, o.duck, o.jump); top = Math.max(top, w.m.feet); } return top; };
    const near = (w, x, z, y) => Math.hypot(w.m.x - x, w.m.z - z) < 0.1 && Math.abs(w.m.feet - y) < 1e-6, st = (w) => JSON.stringify(w.m, (k, v) => (k === 'on' ? v && v.name : v));
    const w = at(ex.elems, 1, 7); go(w, 1, 0); ok(near(w, 1, 0, 2.5) && w.m.on.name === 'Hid_1', 'lépcsőn fel, a szalag fölé: ' + st(w)); go(w, 1, -3); go(w, -4, -3); ok(near(w, -4, -3, 2.5), 'pihenő, második híd: ' + st(w)); go(w, -10, -3); ok(near(w, -10, -3, 0), 'le a túloldalon: ' + st(w));
    { const r = at(ex.elems, 1, 7); go(r, 1, 0); go(r, 4, 0, { jump: true }); for (let i = 0; i < 90; i++) r.step(1 / 60, 0, 0); ok(r.m.x < 1.8 && r.m.feet === 2.5, 'a korlát ugrálva is megtart: ' + st(r)); }
    { const r = at(ex.elems, 2.5, -3); go(r, 4, -3); ok(r.m.x < 3.5 && r.m.feet === 0, 'a tömbre nem lehet csak úgy fellépni'); const hop = (x, z) => { for (let i = 0; i < 4 && Math.hypot(r.m.x - x, r.m.z - z) > 0.3; i++) go(r, x, z, { jump: true, v: 3 }); };
      [[4, -3], [5.75, -3.75], [7.5, -3], [9.25, -3.75], [12, -3.5]].forEach(([x, z], i) => { hop(x, z); go(r, x, z); ok(r.m.feet === Math.min(48, 12 * (i + 1)) / 16, `${i + 1}. ugrás: ` + st(r)); }); }
    const E = (type, x, z, rot, p) => ({ id: type + x + z, name: type, type, x, z, rot: rot || 0, p: S.normalizeParams(type, p || {}) });
    { const r = at([E('kerites', 0, 0, 0, { len: 10 })], 0, 2); go(r, 0, -2, { jump: true }); ok(r.m.z > 0.2, 'a kerítésen nem jut át'); }
    { const r = at([E('hid', 0, 0, 0, { top: 24, len: 3, wid: 2, hand: 'nincs' })], 0, 3); go(r, 0, 0); ok(r.m.z > 1.1, 'állva nem fér be az alacsony híd alá: ' + st(r)); go(r, 0, 0, { duck: true }); ok(near(r, 0, 0, 0), 'guggolva igen'); r.step(1 / 60, 0, 0, false, false); ok(r.m.h === BODY.duck, 'a híd alatt nem lehet felállni'); r.step(1 / 60, 0, 0, false, true); r.step(1 / 60, 0, 0, false, false); go(r, 0, 3); ok(r.m.h === BODY.stand && r.m.feet === 0); }
    { const r = at([E('podium', 0, 0, 0, { top: 40 })], 0, 0); r.unstick(); ok(!r.top(r.m.x, r.m.z, 1e-3, BODY.stand) || r.m.feet > 0, 'nem ragad be'); }
    for (const top of [4, 28, 96]) { const L = E2.stairLen({ top }) / 16, l = E('lepcso', 0, 0, 0, { top }), h = E('hid', L / 2 + 1.5, 0, 0, { top: Math.max(8, top) }), r = at([l, h], -L / 2 - 1, 0); ok(!C.overlaps(l, h) && L * 8 % 4 === 0, 'illeszkedik'); go(r, L / 2 + 1.5, 0); if (top >= 8) ok(near(r, L / 2 + 1.5, 0, top / 16), `${top} voxel magasra: ` + st(r)); }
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
  // hangok: induláskor csend, a szalag motorja szól, a gomb, a szelep, a megérkező henger és a ládába eső darab egyszer
  {
    const { HallEar } = await src('sound.js'), s = S.normalizeScene(EXAMPLES[0].make()), plc = new SoftPlc().load(s.plc.sol, s.plc.plcId), sim = new Sim(RAPIER, s, plc), ear = new HallEar(), c = {}, by = (nm) => s.elems.find((e) => e.name === nm); let motor = 0, x;
    const go = (sec, near = () => 1) => { for (let i = 0; i < sec * 50; i++) { sim.step(); sim.step(); x = ear.listen(sim, near); for (const [k, v] of x.hits) { c[k] = (c[k] || 0) + 1; ok(v >= 0 && Number.isFinite(v), k); } motor = Math.max(motor, x.lv.motor); } };
    plc.run(0); go(1); ok(!Object.keys(c).length && !motor, 'álló csarnok: csend ' + JSON.stringify(c)); sim.press(by('Start').id, true); go(0.1); sim.press(by('Start').id, false); go(30);
    const boxes = sim.insts.filter((i) => i.e.type === 'lada').reduce((a, i) => a + i.count, 0); ok(c.katt >= 2 && motor > 0 && c.ad >= 8 && c.valt >= 2 && c.pukk === c.valt && c.koppan > c.valt / 2 && c.koppan <= c.valt + 1, 'hangok: ' + JSON.stringify(c)); ok(boxes > 3 && c.lada <= boxes && c.lada >= boxes - 2, `láda: ${c.lada} / ${boxes}`);
    motor = 0; go(0.5, () => 0); ok(!motor && x.hits.every((h) => h[1] === 0), 'távolról nem hallatszik'); sim.free();
  }
  // SCARA robot: a kar geometriája, a pontok beolvasása
  const Z = await src('scara.js');
  {
    let done = 0;
    for (const hand of ['jobb', 'bal']) for (let x = -44; x <= 44; x += 4) for (let z = -44; z <= 44; z += 4) {
      const p = { reach: 2.5, hand, h: 16, lift: 20 }, j = Z.solve(p, { x, z, rot: 30 }), d = Math.hypot(x, z) / 16;
      if (!j) { ok(Z.why(p, { x, z }), 'az elérhetetlen pontnak van magyarázata'); if (d > 2.5) ok(Z.why(p, { x, z }).includes('messze')); continue; }
      const t = Z.tip(p, j); done++; ok(d <= 2.5 + 1e-6 && d >= Z.minReach(p) - 1e-6 && Math.hypot(t.x - x / 16, t.z - z / 16) < 1e-9 && (hand === 'bal' ? j[1] <= 0 : j[1] >= 0), `${hand} ${x},${z}`);
    }
    ok(done > 400, 'elérhető pontok: ' + done);
    const q = Z.normalizePoints([{ n: 2, name: ' A ', x: 999, z: '3.3', rot: 'x' }, { n: 2 }, null, { n: 77, x: -4 }]);
    ok(new Set(q.map((o) => o.n)).size === 4 && q.every((o) => o.name && o.n >= 1 && o.n <= 8), JSON.stringify(q)); const a = q.find((o) => o.name === 'A'); ok(a.x === 80 && a.z === 3.5 && a.rot === 0);
    ok(Z.normalizePoints(undefined).length === 2 && Z.normalizePoints(Array(20).fill({})).length === 8);
  }
  // felvétel és lerakás minden irányban, mindkét karállással; a fedél bepattan, a tartalom benne marad
  const { solidsOf } = C; ok(typeof solidsOf === 'function');
  const cell = (rot, hand, extra) => {
    const s = S.createScene(), w = (x, z) => { const a = rot * Math.PI / 2, c = Math.round(Math.cos(a)), k = Math.round(Math.sin(a)); return [(x * c + z * k) / 16, (-x * k + z * c) / 16]; };
    const r = S.createElem(s, 'scara', 0, 0, rot, { hand, points: [{ n: 1, name: 'A', x: 24, z: -20, rot: 0 }, { n: 2, name: 'B', x: 24, z: 20, rot: 0 }, { n: 3, name: 'Messze', x: 60, z: 0, rot: 0 }] }); s.elems.push(r);
    for (const z of [-20, 20]) { const [x, y] = w(24, z); s.elems.push(S.createElem(s, 'asztal', x, y, 0)); } if (extra) extra(s);
    const sim = new Sim(RAPIER, s, null), i = sim.byId.get(r.id), set = (k, v) => sim.manual.set(r.id + '.' + k, v), val = (k) => sim.value(r.id + '.' + k);
    const until = (k, v, sec = 6) => { for (let n = 0; n < sec * 100; n++) { if (!!val(k) === !!v) return true; sim.step(); } return false; };
    const go = (n) => { for (const q of [1, 2, 3]) set('P' + q, q === n ? 1 : 0); return until('Ott' + n, 1); };
    const move = (from, to) => { ok(go(from), 'odaér: ' + i.err + i.j); set('Le', 1); ok(until('Lent', 1), 'leér'); set('Fog', 1); ok(until('Fogva', 1), 'megfogja'); set('Le', 0); ok(until('Fent', 1), 'felemeli'); ok(go(to), 'átviszi'); set('Le', 1); ok(until('Lent', 1), 'lerakja'); set('Fog', 0); run(sim, 0.4); set('Le', 0); ok(until('Fent', 1), 'elengedi: ' + i.err); };
    return { s, sim, i, set, val, until, go, move, w, r };
  };
  for (const rot of [0, 1, 2, 3]) for (const hand of ['jobb', 'bal']) {
    const { sim, i, move, w } = cell(rot, hand), [ax, az] = w(24, -20), [bx, bz] = w(24, 20);
    sim.addPart(PARTS.alj, bx, 1.27, bz); const inner = sim.addPart(E2.normalizePart({ id: 't', name: 'Belső', w: 4, h: 4, d: 4 }), ax, 1.16, az); run(sim, 0.5);
    move(1, 2); run(sim, 0.3); ok(Math.hypot(inner.pos.x - bx, inner.pos.z - bz) < 0.06 && inner.pos.y < 1.35 && !i.err, `tárgy a dobozban (${rot}, ${hand}): ${inner.pos.x - bx} ${inner.pos.y}`);
    sim.addPart(PARTS.fedel, ax, 1.16, az); run(sim, 0.5); move(1, 2);
    ok(sim.joined === 1 && sim.parts.length === 1 && sim.parts[0].spec.name === 'Kész doboz (1 tárggyal)' && Math.hypot(sim.parts[0].pos.x - bx, sim.parts[0].pos.z - bz) < 0.08 && !i.err, `a doboz összeáll (${rot}, ${hand}): ` + sim.parts.map((q) => q.spec.name));
    move(2, 1); ok(Math.hypot(sim.parts[0].pos.x - ax, sim.parts[0].pos.z - az) < 0.08 && sim.lost === 0, 'a kész doboz egyben megfogható'); sim.free();
  }
  {
    // hibák: két célpont, elérhetetlen pont, vízszintes mozgás leengedett Z-vel, ütközés; megfogás nélkül nincs Fogva
    const { sim, i, set, val, until, go } = cell(0, 'jobb'); ok(go(1) && !i.err && val('Fent') && !val('Lent'));
    set('P2', 1); run(sim, 0.1); ok(val('Hiba') && /Egyszerre/.test(i.err)); set('P2', 0); run(sim, 0.1); ok(!val('Hiba'));
    set('Fog', 1); run(sim, 0.2); ok(!val('Fogva'), 'a levegőben nem fog'); set('Fog', 0);
    set('Le', 1); ok(until('Lent', 1)); const j0 = i.j.slice(0, 2); set('P1', 0); set('P2', 1); run(sim, 0.3); ok(val('Hiba') && Math.abs(i.j[0] - j0[0]) < 1e-9, 'lent nem indul el vízszintesen'); set('Le', 0); ok(until('Ott2', 1) && !i.err, 'felhúzás után magától odamegy');
    set('P2', 0); set('P3', 1); run(sim, 0.5); ok(val('Hiba') && /3\. pont/.test(i.err)); sim.free();
    const b = cell(0, 'jobb', (s) => { s.elems[0].p.lift = 10; s.elems.push(S.createElem(s, 'szekreny', 2.2, 0, 0)); }); ok(b.go(1)); b.set('P1', 0); b.set('P2', 1); run(b.sim, 3); ok(!b.val('Ott2') && /Ütközne/.test(b.i.err), 'magas elemnél megáll: ' + b.i.err); b.sim.free();
    // két egymástól eltérő méretű fél nem pattan össze; elcsúszva letett fedél sem
    const c = cell(0, 'jobb'), [x, z] = c.w(24, 20); c.sim.addPart(PARTS.alj, x, 1.27, z); c.sim.addPart(PARTS.fedel, x + 0.2, 1.75, z); run(c.sim, 1); ok(c.sim.joined === 0, 'elcsúszva nem pattan be'); c.sim.free();
  }
  {
    // pontonkénti magasság: alacsonyabbról magasabbra és vissza, minden állásban
    const mk = (rot, hi) => { const c = cell(rot, 'jobb', (s) => { s.elems[0].p = S.normalizeParams('scara', Object.assign({}, s.elems[0].p, { points: s.elems[0].p.points.map((q) => (q.n === 2 ? Object.assign({}, q, { h: hi }) : q)) })); s.elems[2].p.h = hi; }); return c; };
    for (const [rot, hi] of [[0, 40], [1, 64], [3, 8]]) {
      const { sim, i, move, w, r, set } = mk(rot, hi), [ax, az] = w(24, -20), [bx, bz] = w(24, 20); ok(Z.topOf(r.p) === Math.max(16, hi) + 20 && Z.strokeOf(r.p) === Math.abs(hi - 16) + 20);
      const q = sim.addPart(E2.normalizePart({ id: 't', name: 'Csomag', w: 7, h: 7, d: 7 }), ax, 1.25, az); run(sim, 0.5);
      move(1, 2); run(sim, 0.3); ok(Math.hypot(q.pos.x - bx, q.pos.z - bz) < 0.06 && Math.abs(q.pos.y - (hi + 3.5) / 16) < 0.06 && !i.err, `lerakva ${hi} voxelen: ${q.pos.y}`);
      move(2, 1); run(sim, 0.3); ok(Math.hypot(q.pos.x - ax, q.pos.z - az) < 0.06 && Math.abs(q.pos.y - 19.5 / 16) < 0.06, `vissza: ${q.pos.y}`); set('P1', 0); sim.free();
    }
    // darab nélkül a pont magasságáig ereszkedik; menet közben átírt magasságnál a szerszám nem ugrik
    const c = cell(0, 'jobb', (s) => { s.elems.length = 1; }); c.r.p.points[0].h = 30; ok(c.go(1)); c.set('Le', 1); ok(c.until('Lent', 1)); const y = c.sim.tool(c.i).y; ok(Math.abs(y - 30 / 16) < 1e-6, 'a pont magasságáig ' + y);
    c.r.p.points[1].h = 50; c.sim.step(); ok(Math.abs(c.sim.tool(c.i).y - y) < 1e-6, 'nem ugrik'); c.sim.free();
    ok(!('h' in Z.normalizePoints([{ h: null }])[0]) && Z.normalizePoints([{ h: '999' }])[0].h === 80 && Z.level({ h: 16 }, {}) === 16);
    // húzás: helyi és világkoordináta oda-vissza; célkereszttel nincs ugrás, és korlátos a távolság
    const K = await src('grab.js'); for (const rot of [0, 1, 2, 3]) { const e = { x: 1.5, z: -2, rot }, v = K.toLocal(e, K.toWorld(e, { x: 12, z: -7 })); ok(Math.abs(v.x - 12) < 1e-9 && Math.abs(v.z + 7) < 1e-9); }
    for (const from of [{ x: 0.5, y: 1, z: -2 }, { x: -1, y: 1.8, z: 3 }]) { const cam = { x: 0, y: 1.78, z: 0 }, yaw = Math.atan2(-from.x, -from.z), pitch = Math.atan2(from.y - cam.y, Math.hypot(from.x, from.z)), f = K.carry(from, cam, pitch), a = f(cam, yaw, pitch), b = f(cam, yaw, pitch + 1); ok(Math.hypot(a.x - from.x, a.z - from.z) < 1e-9 && Math.hypot(b.x, b.z) <= 12.001, 'a fogás helyéről indul'); }
  }
  // a két robotos példa: folyamatosan termel, hiba és elveszett darab nélkül
  for (const [id, min, name] of [['doboz', 6, 'Kész doboz'], ['dobozolo', 2, 'Kész doboz (2 tárggyal)'], ['atrako', 0, 'Csomag']]) {
    const s = S.normalizeScene(JSON.parse(JSON.stringify(EXAMPLES.find((x) => x.id === id).make()))), by = (nm) => s.elems.find((e) => e.name === nm), plc = new SoftPlc().load(s.plc.sol, s.plc.plcId);
    ok(!plc.errors.length && ![...S.ioProblems(s, plc.pins)].length && !C.pairs(s.elems, s.elems.map((e) => e.id)).size, id + ': hibátlan jelenet');
    const { HallEar } = await src('sound.js'), ear = new HallEar(), heard = {}; let emel = 0;
    const sim = new Sim(RAPIER, s, plc), r = sim.insts.find((q) => q.e.type === 'scara'); plc.run(0); run(sim, 0.5); sim.press(by('Start').id, true); run(sim, 0.1); sim.press(by('Start').id, false);
    for (let k = 0; k < 6500; k++) { sim.step(); if (r.err) ok(false, id + ': ' + r.err); if (k % 2) { const v = ear.listen(sim, () => 1); emel = Math.max(emel, v.lv.emel); for (const [h] of v.hits) heard[h] = 1; } }
    const got = Object.assign({}, ...sim.insts.filter((q) => q.e.type === 'lada').map((q) => q.names)); ok(plc.state === 'RUN' && sim.joined >= min && got[name] >= (id === 'atrako' ? 5 : 1) && Object.keys(got).length === 1 && sim.lost === 0, `${id}: ${sim.joined} ` + JSON.stringify(got)); ok(emel > 0 && (id === 'atrako' || heard.pukk && heard.koppan), 'a robot hangja');
    console.log(`  ${id}, 65 s: ${JSON.stringify(got)}`); sim.free();
  }
  console.log(`Táltos Gyár: ${n} ellenőrzés rendben`);
})().catch((e) => { console.error(e); process.exit(1); });
