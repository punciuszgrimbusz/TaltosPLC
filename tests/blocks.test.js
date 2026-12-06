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
console.log(`\n${passed} teszt sikeres` + (process.exitCode ? ', VAN HIBA!' : '.'));
