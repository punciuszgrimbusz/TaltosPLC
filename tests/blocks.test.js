// FC / FB / DB / OB100 tesztek. Futtatás: node tests/blocks.test.js
const assert = require('assert');
const T = require('../app/src/core.js');
let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.log('  HIBA ' + name + '\n       ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n       ')); process.exitCode = 1; } }
const NO = (op) => ({ t: 'C', k: 'NO', op });
const NC = (op) => ({ t: 'C', k: 'NC', op });
const CO = (k, op, x) => Object.assign({ t: 'O', k, op }, x || {});
const BX = (k, pins, x) => Object.assign({ t: 'B', k, dt: T.BOX[k].dt || '', dt2: T.BOX[k].dt2 || '', inst: T.BOX[k].inst ? k + '_DB' : '', pins }, x || {});
const CALL = (block, pins, inst) => ({ t: 'B', k: 'CALL', block, inst: inst || '', pins });
const V = (name, type, extra) => Object.assign({ name, type }, extra || {});
function proj(blocks, tags) {
  const p = T.createProject();
  p.device.pins = [];
  p.tags = (tags || []).map(([name, type, addr]) => ({ name, type, addr }));
  p.blocks = blocks.map((b) => Object.assign({ lang: 'LAD' }, b, { networks: (b.nets || []).map((items) => T.newNetwork(items)) }));
  p.blocks.forEach((b) => delete b.nets);
  return p;
}
function run(p) {
  const r = T.compileProject(p);
  assert.ok(r.ok, 'fordítási hiba: ' + JSON.stringify(r.errors.map((e) => e.msg)));
  const vm = new T.VM(); vm.load(r.image);
  const io = {
    r, vm,
    get(op, di) { const o = T.parseOperand(op, Object.assign({}, r.symCtx)); if (o.error) throw new Error(o.error); return T.readOperandValue(vm.mem, o, di); },
    set(op, v) { const o = T.parseOperand(op, r.symCtx); if (o.type === T.T.BOOL) vm.setBit(o.area, o.offset, o.bit, v); else vm.wrVal({ area: o.area, off: o.offset, bit: o.bit, type: o.type }, v, o.type); },
    scan(t, first) { assert.ok(vm.scan(t, first), 'VM hiba: ' + vm.fault); },
  };
  return io;
}
const OB1 = (nets, extra) => Object.assign({ name: 'Main', type: 'OB', number: 1, nets }, extra || {});

console.log('Elrendezés');
test('S7 standard elrendezés (Bool bitenként, szavak páros címen)', () => {
  const l = T.layoutVars([V('a', 'Bool'), V('b', 'Bool'), V('c', 'Int'), V('d', 'Byte'), V('e', 'Real'), V('f', 'Bool')], 0);
  assert.deepStrictEqual(l.entries.map((x) => [x.off, x.bit]), [[0, 0], [0, 1], [2, 0], [4, 0], [6, 0], [10, 0]]);
  assert.strictEqual(l.size, 12);
});

console.log('Globális DB');
test('szimbolikus és abszolút DB-cím, kezdőértékek', () => {
  const p = proj([
    OB1([[BX('ADD', { IN1: '"Adatok".Alapjel', IN2: '%DB1.DBW4', OUT: '"Adatok".Eredmeny' })], [NO('"Adatok".Engedely'), CO('=', '%Q0.0')]]),
    { name: 'Adatok', type: 'DB', number: 1, vars: [V('Engedely', 'Bool', { start: 'TRUE' }), V('Alapjel', 'Int', { start: '100' }), V('Masik', 'Int', { start: '23' }), V('Eredmeny', 'Int'), V('Ar', 'Real', { start: '2.5' })] },
  ]);
  const io = run(p);
  io.scan(0);
  assert.strictEqual(io.get('"Adatok".Eredmeny'), 123);
  assert.strictEqual(io.get('%Q0.0'), 1);
  assert.strictEqual(io.get('"Adatok".Ar'), 2.5);
  assert.strictEqual(io.get('%DB1.DBX0.0'), 1);
});

console.log('FC');
test('FC paraméterekkel, Temp és Ret_Val', () => {
  const fc = { name: 'Atlag', type: 'FC', number: 1, iface: { Input: [V('A', 'Int'), V('B', 'Int')], Output: [V('Nagyobb', 'Bool')], Temp: [V('Osszeg', 'Int')], Return: 'Int' },
    nets: [
      [BX('ADD', { IN1: '#A', IN2: '#B', OUT: '#Osszeg' })],
      [BX('DIV', { IN1: '#Osszeg', IN2: '2', OUT: '#Ret_Val' })],
      [BX('CMP_GT', { IN1: '#A', IN2: '#B' }), CO('=', '#Nagyobb')],
    ] };
  const p = proj([OB1([[CALL('Atlag', { A: '%MW10', B: '%MW12', Nagyobb: '%M0.0', Ret_Val: '%MW14' })]]), fc]);
  const io = run(p);
  io.set('%MW10', 30); io.set('%MW12', 10); io.scan(0);
  assert.strictEqual(io.get('%MW14'), 20); assert.strictEqual(io.get('%M0.0'), 1);
  io.set('%MW10', 4); io.scan(1);
  assert.strictEqual(io.get('%MW14'), 7); assert.strictEqual(io.get('%M0.0'), 0);
});
test('EN=0 esetén az FC nem fut, ENO=0', () => {
  const fc = { name: 'Egy', type: 'FC', number: 1, iface: { Output: [V('Ki', 'Int')] }, nets: [[BX('MOVE', { IN: '7', OUT1: '#Ki' })]] };
  const io = run(proj([OB1([[NO('%I0.0'), CALL('Egy', { Ki: '%MW20' }), CO('=', '%M1.0')]]), fc]));
  io.scan(0); assert.strictEqual(io.get('%MW20'), 0); assert.strictEqual(io.get('%M1.0'), 0);
  io.set('%I0.0', 1); io.scan(1); assert.strictEqual(io.get('%MW20'), 7); assert.strictEqual(io.get('%M1.0'), 1);
});
test('FC-ből FC hívása (InOut)', () => {
  const inc = { name: 'Novel', type: 'FC', number: 2, iface: { InOut: [V('X', 'Int')] }, nets: [[BX('INC', { 'IN/OUT': '#X' })]] };
  const ket = { name: 'Ketszer', type: 'FC', number: 1, iface: { InOut: [V('Y', 'Int')] }, nets: [[CALL('Novel', { X: '#Y' })], [CALL('Novel', { X: '#Y' })]] };
  const io = run(proj([OB1([[CALL('Ketszer', { Y: '%MW30' })]]), ket, inc]));
  io.scan(0); io.scan(1); assert.strictEqual(io.get('%MW30'), 4);
});

console.log('FB és példány-DB');
const motorFB = () => ({
  name: 'Motor', type: 'FB', number: 1,
  iface: { Input: [V('Start', 'Bool'), V('Stop', 'Bool'), V('Kesleltetes', 'Time', { default: 'T#500ms' })], Output: [V('Fut', 'Bool'), V('Kesz', 'Bool')], Static: [V('Inditasok', 'Int')] },
  nets: [
    [{ t: 'P', branches: [{ t: 'S', items: [NO('#Start')] }, { t: 'S', items: [NO('#Fut')] }] }, NC('#Stop'), CO('=', '#Fut')],
    [NO('#Fut'), BX('TON', { PT: '#Kesleltetes' }, { inst: 'Idozito' }), CO('=', '#Kesz')],
    [{ t: 'C', k: 'P', op: '#Start' }, BX('INC', { 'IN/OUT': '#Inditasok' })],
  ],
});
test('két példány külön állapottal és külön időzítővel', () => {
  const p = proj([
    OB1([[CALL('Motor', { Start: '%I0.0', Stop: '%I0.1', Fut: '%Q0.0', Kesz: '%Q0.1' }, 'Motor1_DB')], [CALL('Motor', { Start: '%I0.2', Stop: '%I0.3', Fut: '%Q0.2', Kesz: '%Q0.3' }, 'Motor2_DB')]]),
    motorFB(), { name: 'Motor1_DB', type: 'DB', number: 1, instanceOf: 'Motor' }, { name: 'Motor2_DB', type: 'DB', number: 2, instanceOf: 'Motor' },
  ]);
  const io = run(p);
  io.set('%I0.0', 1); io.scan(1000); io.set('%I0.0', 0); io.scan(1010);
  assert.strictEqual(io.get('%Q0.0'), 1); assert.strictEqual(io.get('%Q0.2'), 0);
  io.set('%I0.2', 1); io.scan(1300); io.set('%I0.2', 0); io.scan(1310);
  io.scan(1500); assert.strictEqual(io.get('%Q0.1'), 1, 'az 1. motor kész'); assert.strictEqual(io.get('%Q0.3'), 0, 'a 2. még nem');
  io.scan(1800); assert.strictEqual(io.get('%Q0.3'), 1);
  assert.strictEqual(io.get('"Motor1_DB".Inditasok'), 1);
  assert.strictEqual(io.get('"Motor2_DB".Fut'), 1);
  io.set('%I0.1', 1); io.scan(1900); assert.strictEqual(io.get('%Q0.0'), 0); assert.strictEqual(io.get('%Q0.2'), 1);
  // #változó olvasása példány-bázissal (megfigyeléshez)
  const db2 = io.r.dbs.get('motor2_db');
  const loc = io.r.ifaces[p.blocks[1].id].locals.get('fut');
  assert.strictEqual(T.readOperandValue(io.vm.mem, { kind: 'mem', area: loc.area, offset: loc.offset, bit: loc.bit, type: loc.type }, db2.base), 1);
});
test('FB bemenet kezdőértéke és nem bekötött bemenet megtartja az értékét', () => {
  const p = proj([OB1([[CALL('Motor', { Start: '%I0.0' }, 'M_DB')]]), motorFB(), { name: 'M_DB', type: 'DB', number: 3, instanceOf: 'Motor' }]);
  const io = run(p);
  assert.strictEqual(io.get('"M_DB".Kesleltetes'), 500);
  io.set('"M_DB".Kesleltetes', 50);
  io.set('%I0.0', 1); io.scan(0); io.scan(60);
  assert.strictEqual(io.get('"M_DB".Kesz'), 1);
});

console.log('OB100, hibák');
test('OB100 csak az első ciklusban fut', () => {
  const p = proj([OB1([[NO('%M0.0'), BX('INC', { 'IN/OUT': '%MW2' })]]), { name: 'Startup', type: 'OB', number: 100, nets: [[CO('S', '%M0.0')], [BX('MOVE', { IN: '10', OUT1: '%MW2' })]] }]);
  const io = run(p);
  io.scan(0, true); assert.strictEqual(io.get('%MW2'), 11);
  io.scan(1); io.scan(2); assert.strictEqual(io.get('%MW2'), 13);
});
test('fordítási hibák: rekurzió, hiányzó példány-DB, be nem kötött FC paraméter, rossz DB', () => {
  const a = { name: 'A', type: 'FC', number: 1, nets: [[CALL('B', {})]] };
  const b = { name: 'B', type: 'FC', number: 2, nets: [[CALL('A', {})]] };
  const fcp = { name: 'P', type: 'FC', number: 3, iface: { Input: [V('X', 'Int')] }, nets: [[BX('MOVE', { IN: '#X', OUT1: '%MW0' })]] };
  const r = T.compileProject(proj([OB1([[CALL('A', {})], [CALL('Motor', {}, 'Nincs_DB')], [CALL('P', {})], [BX('MOVE', { IN: '"Nincs".X', OUT1: '%MW2' })]]), a, b, fcp, motorFB()]));
  const msgs = r.errors.map((e) => e.msg).join('\n');
  assert.ok(/Rekurzív/.test(msgs), msgs); assert.ok(/példány-DB/.test(msgs)); assert.ok(/nincs bekötve/.test(msgs)); assert.ok(/Ismeretlen adatblokk/.test(msgs));
});
test('#lokális csak a saját blokkjában érvényes', () => {
  const r = T.compileProject(proj([OB1([[NO('#Valami'), CO('=', '%M0.0')]])]));
  assert.ok(r.errors.some((e) => /Ismeretlen lokális/.test(e.msg)));
});
test('OB1 Temp változó', () => {
  const io = run(proj([OB1([[BX('MOVE', { IN: '42', OUT1: '#Seged' })], [BX('MOVE', { IN: '#Seged', OUT1: '%MW8' })]], { iface: { Temp: [V('Seged', 'Int')] } })]));
  io.scan(0); assert.strictEqual(io.get('%MW8'), 42);
});
test('régi (0.1) projekt betöltése és fordítása', () => {
  const old = { format: 'taltosplc-project', version: 1, name: 'Regi', device: { profile: 'esp32c6-supermini', pins: [] }, tags: [], blocks: [{ name: 'Main', type: 'OB', number: 1, lang: 'LAD', networks: [T.newNetwork([NO('%I0.0'), CO('=', '%Q0.0')])] }], watch: [] };
  const r = T.compileProject(old);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.ok(old.blocks[0].id && old.blocks[0].iface.Temp);
});

console.log('Logika a doboz bemenetei előtt (pinNets)');
const PS = (...items) => ({ t: 'S', items });
test('SR: R1 elé soros + párhuzamos logika (a sínről indul)', () => {
  const sr = BX('SR', { OP: '"Q"' }, { pinNets: { R1: PS({ t: 'P', branches: [PS(NO('"R_a"')), PS(NO('"R_b"'))] }, NC('"Tilt"')) } });
  const p = proj([OB1([[NO('"S"'), sr]])], [['S', 'Bool', '%I0.0'], ['R_a', 'Bool', '%I0.1'], ['R_b', 'Bool', '%I0.2'], ['Tilt', 'Bool', '%I0.3'], ['Q', 'Bool', '%Q0.0']]);
  T.normalizeProject(p);
  const io = run(p);
  io.set('"S"', 1); io.scan(0, true); assert.strictEqual(io.get('"Q"'), 1, 'S beállít');
  io.set('"S"', 0); io.scan(10); assert.strictEqual(io.get('"Q"'), 1, 'tárol');
  io.set('"R_b"', 1); io.set('"Tilt"', 1); io.scan(20); assert.strictEqual(io.get('"Q"'), 1, 'Tilt (NC) letiltja a resetet');
  io.set('"Tilt"', 0); io.scan(30); assert.strictEqual(io.get('"Q"'), 0, 'R_b VAGY R_a, ÉS NEM Tilt → reset');
  io.set('"R_b"', 0); io.set('"S"', 1); io.scan(40); assert.strictEqual(io.get('"Q"'), 1);
  io.set('"R_a"', 1); io.scan(50); assert.strictEqual(io.get('"Q"'), 0, 'reset domináns');
  // a fő áramút (S) nem befolyásolja a bemenet logikáját: S=0 mellett is resetel
  io.set('"S"', 0); io.scan(60); assert.strictEqual(io.get('"Q"'), 0);
});
test('CTU: R elé logika; a pinNets elsőbbséget élvez a szöveges operandussal szemben', () => {
  const ctu = BX('CTU', { PV: '3', CV: '"N"', R: '"Nemhasznalt"' }, { pinNets: { R: PS(NO('"Nullaz"')) } });
  const p = proj([OB1([[NO('"Imp"'), ctu, CO('=', '"Kesz"')]])], [['Imp', 'Bool', '%I0.0'], ['Nullaz', 'Bool', '%I0.1'], ['Kesz', 'Bool', '%Q0.0'], ['N', 'Int', '%MW10']]);
  T.normalizeProject(p);
  const io = run(p);
  for (let i = 0; i < 3; i++) { io.set('"Imp"', 1); io.scan(i * 20, i === 0); io.set('"Imp"', 0); io.scan(i * 20 + 10); }
  assert.strictEqual(io.get('"N"'), 3); assert.strictEqual(io.get('"Kesz"'), 1);
  io.set('"Nullaz"', 1); io.scan(100); assert.strictEqual(io.get('"N"'), 0); assert.strictEqual(io.get('"Kesz"'), 0);
});
test('FB-hívás Bool bemenete elé logika, FB-n belül SR R1 logikával (példánymemória)', () => {
  const fbSr = BX('SR', { OP: '#Q' }, { pinNets: { R1: PS(NO('#Stop')) } });
  const fb = { name: 'Tarto', type: 'FB', number: 1, iface: { Input: [V('Start', 'Bool'), V('Stop', 'Bool')], Output: [V('Q', 'Bool')], InOut: [], Static: [], Temp: [] }, nets: [[NO('#Start'), fbSr]] };
  const call = CALL('Tarto', { Q: '"Ki"' }, 'Tarto_DB');
  call.pinNets = { Start: PS(NO('"Be1"'), NO('"Be2"')), Stop: PS({ t: 'P', branches: [PS(NO('"Ki1"')), PS(NO('"Ki2"'))] }) };
  const p = proj([OB1([[call]]), fb, { name: 'Tarto_DB', type: 'DB', number: 1, instanceOf: 'Tarto' }],
    [['Be1', 'Bool', '%I0.0'], ['Be2', 'Bool', '%I0.1'], ['Ki1', 'Bool', '%I0.2'], ['Ki2', 'Bool', '%I0.3'], ['Ki', 'Bool', '%Q0.0']]);
  T.normalizeProject(p);
  const io = run(p);
  io.set('"Be1"', 1); io.scan(0, true); assert.strictEqual(io.get('"Ki"'), 0, 'csak Be1 – az ÉS nem teljesül');
  io.set('"Be2"', 1); io.scan(10); assert.strictEqual(io.get('"Ki"'), 1);
  io.set('"Be1"', 0); io.set('"Be2"', 0); io.scan(20); assert.strictEqual(io.get('"Ki"'), 1, 'tárol');
  io.set('"Ki2"', 1); io.scan(30); assert.strictEqual(io.get('"Ki"'), 0);
});
test('bemenet-logika forrása a fő sor egy pontja (két érintkező között)', () => {
  const a = NO('"A"'), b = NO('"B"');
  const sr = BX('SR', { OP: '"Q"' }, { pinNets: { R1: PS(NO('"R"')) } });
  const p = proj([OB1([[a, b, sr]])], [['A', 'Bool', '%I0.0'], ['B', 'Bool', '%I0.1'], ['R', 'Bool', '%I0.2'], ['Q', 'Bool', '%Q0.0']]);
  T.normalizeProject(p);
  const root = p.blocks[0].networks[0].root;
  root.items[2].pinNets.R1.tap = { s: root.id, i: 1 }; // A és B között
  const io = run(p);
  io.set('"A"', 1); io.set('"B"', 1); io.scan(0, true); assert.strictEqual(io.get('"Q"'), 1);
  io.set('"B"', 0); io.set('"R"', 1); io.set('"A"', 0); io.scan(10); assert.strictEqual(io.get('"Q"'), 1, 'A=0 → a megcsapolt pont 0 → nincs reset');
  io.set('"A"', 1); io.scan(20); assert.strictEqual(io.get('"Q"'), 0, 'A=1 és R=1 → reset (B-től függetlenül)');
  // a forráspont követi az elemet: elé beszúrt érintkező után is az A mögött marad
  root.items[2].pinNets.R1.tap = T.makeTap(root, root.id, 1);
  T.insertAt(root, 0, NO('"Uj"'));
  T.normalizeProject(p);
  assert.strictEqual(root.items[3].pinNets.R1.tap.i, 2, 'a pont az A mögött maradt');
  // érvénytelen pont: a doboz utáni pont
  root.items[3].pinNets.R1.tap = { s: root.id, i: 4 };
  const r = T.compileProject(p);
  assert.ok(!r.ok && r.errors.some((e) => /forráspontja/.test(e.msg)));
});
test('nyitott leágazás: zárás a sor egy pontjára, doboz-bemenetre (VAGY), párhuzamos kimenet', () => {
  // 1) A–B–Q sor, leágazás az A után; rá C; vége a B utánra → A ÉS (B VAGY C) → Q
  const a = NO('"A"'), bb = NO('"B"'), q = CO('=', '"Q"');
  const p = proj([OB1([[a, bb, q]])], [['A', 'Bool', '%I0.0'], ['B', 'Bool', '%I0.1'], ['C', 'Bool', '%I0.2'], ['R', 'Bool', '%I0.3'], ['Q', 'Bool', '%Q0.0'], ['Q2', 'Bool', '%Q0.1'], ['N', 'Int', '%MW10']]);
  T.normalizeProject(p);
  const root = p.blocks[0].networks[0].root;
  const ob = T.openBranchAt(root, root.id, 1);
  assert.ok(ob && ob.br.open);
  let r = T.compileProject(p); assert.ok(!r.ok && r.errors.some((e) => /Üres leágazás/.test(e.msg)), 'üres leágazás hiba');
  T.insertAt(ob.br, 0, NO('"C"'));
  r = T.compileProject(p); assert.ok(!r.ok && r.errors.some((e) => /nincs bekötve/.test(e.msg)), 'bekötetlen vég hiba');
  assert.ok(T.closeOpenBranch(root, ob.par.id, ob.br.id, { s: ob.par.branches[0].id, i: 1 }));
  T.normalizeProject(p);
  let io = run(p);
  io.set('"A"', 1); io.set('"C"', 1); io.scan(0, true); assert.strictEqual(io.get('"Q"'), 1, 'A és C');
  io.set('"A"', 0); io.scan(10); assert.strictEqual(io.get('"Q"'), 0);
  // 2) leágazás a sínről, rajta egy tekercs → párhuzamos kimenet (a fő ág eredményét nem befolyásolja)
  const ob2 = T.openBranchAt(root, root.id, 0);
  T.insertAt(ob2.br, 0, NO('"R"')); T.insertAt(ob2.br, 1, CO('=', '"Q2"'));
  io = run(p);
  io.set('"R"', 1); io.set('"A"', 0); io.scan(0, true); assert.strictEqual(io.get('"Q2"'), 1); assert.strictEqual(io.get('"Q"'), 0, 'a nyitott ág nem VAGY-ol vissza');
  // 3) CTU: R bemenetén már van logika a sínről; új leágazás a sínről, a vége az R-re → VAGY
  const ctu = BX('CTU', { PV: '5', CV: '"N"' }, { pinNets: { R: PS(NO('"B"')) } });
  const p3 = proj([OB1([[NO('"A"'), ctu, CO('=', '"Q"')]])], [['A', 'Bool', '%I0.0'], ['B', 'Bool', '%I0.1'], ['C', 'Bool', '%I0.2'], ['Q', 'Bool', '%Q0.0'], ['N', 'Int', '%MW10']]);
  T.normalizeProject(p3);
  const r3 = p3.blocks[0].networks[0].root;
  const ob3 = T.openBranchAt(r3, r3.id, 0);
  T.insertAt(ob3.br, 0, NO('"C"'));
  assert.ok(T.closeOpenBranch(r3, ob3.par.id, ob3.br.id, { pinOf: ctu.id, pin: 'R' }));
  T.normalizeProject(p3);
  assert.strictEqual(r3.items.length, 3, 'a leágazás feloldódott');
  io = run(p3);
  io.set('"A"', 1); io.scan(0, true); io.set('"A"', 0); io.scan(10); io.set('"A"', 1); io.scan(20);
  assert.strictEqual(io.get('"N"'), 2);
  io.set('"C"', 1); io.scan(30); assert.strictEqual(io.get('"N"'), 0, 'C (az új ág) is nulláz');
  io.set('"C"', 0); io.set('"A"', 0); io.scan(40); io.set('"A"', 1); io.scan(50); assert.strictEqual(io.get('"N"'), 1);
  io.set('"B"', 1); io.scan(60); assert.strictEqual(io.get('"N"'), 0, 'a régi B is nulláz');
  // eltérő forrású logikába nem köthető
  const ob4 = T.openBranchAt(r3, r3.id, 1);
  T.insertAt(ob4.br, 0, NO('"C"'));
  assert.ok(!T.closeOpenBranch(r3, ob4.par.id, ob4.br.id, { pinOf: ctu.id, pin: 'R' }));
});
test('hibás "DB".Változó" hivatkozás és ál-PLC-változó javítása betöltéskor', () => {
  const p = proj([OB1([[NO('"Data_block_1".Számláló"'), CO('=', '"Q"')]]), { name: 'Data_block_1', type: 'DB', number: 1, vars: [V('Számláló', 'Bool')] }], [['Q', 'Bool', '%Q0.0']]);
  p.tags.push({ name: 'Data_block_1".Számláló', type: 'Bool', addr: '%M0.3' });
  T.normalizeProject(p);
  assert.strictEqual(p.blocks[0].networks[0].root.items[0].op, '"Data_block_1".Számláló');
  assert.ok(!p.tags.some((t) => t.name.includes('".')), 'az ál-változó törölve');
  assert.ok(p.dbRefsFixed >= 2);
  const r = T.compileProject(p); assert.ok(r.ok, JSON.stringify(r.errors.map((e) => e.msg)));
});
test('kimenet a bemenet előtti logikában: fordítási hiba', () => {
  const sr = BX('SR', { OP: '"Q"' }, { pinNets: { R1: PS(NO('"S"'), CO('=', '"Q"')) } });
  const p = proj([OB1([[NO('"S"'), sr]])], [['S', 'Bool', '%I0.0'], ['Q', 'Bool', '%Q0.0']]);
  T.normalizeProject(p);
  const r = T.compileProject(p);
  assert.ok(!r.ok && r.errors.some((e) => /csak érintkező/.test(e.msg)));
});
test('fa-műveletek: findNode/findParent/removeNode/normalize a bemenet logikájában', () => {
  const c = NO('"A"');
  const sr = BX('SR', { OP: '"Q"' }, { pinNets: { R1: PS(c) } });
  const root = T.ensureIds({ t: 'S', items: [NO('"S"'), sr] });
  assert.strictEqual(T.findNode(root, c.id), c);
  const par = T.findParent(root, c.id);
  assert.strictEqual(par.series, sr.pinNets.R1);
  const ids = []; T.walk(root, (x) => ids.push(x.id)); assert.ok(ids.includes(c.id));
  T.removeNode(root, c.id);
  assert.strictEqual(sr.pinNets, undefined, 'üres logika törlődik → a láb újra operandust vár');
});
console.log(`\n${passed} teszt sikeres` + (process.exitCode ? ', VAN HIBA!' : '.'));
