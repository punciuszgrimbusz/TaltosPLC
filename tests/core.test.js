// Futtatás: node tests/core.test.js
const assert = require('assert');
const E = require('../app/src/core.js');
let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log('  ok  ' + name); } catch (e) { console.log('  HIBA ' + name + '\n       ' + (e.stack || e).toString().split('\n').slice(0, 3).join('\n       ')); process.exitCode = 1; } }

function proj(tags, nets, extra) {
  const p = E.createProject();
  p.tags = tags.map(([name, type, addr]) => ({ name, type, addr }));
  p.blocks[0].networks = nets.map((items) => {
    const n = E.newNetwork(Array.isArray(items) ? items : items.items);
    if (!Array.isArray(items)) Object.assign(n, { label: items.label || '' });
    return n;
  });
  p.device.pins = [];
  Object.assign(p, extra || {});
  return p;
}
const NO = (op) => ({ t: 'C', k: 'NO', op });
const NC = (op) => ({ t: 'C', k: 'NC', op });
const CO = (k, op, x) => Object.assign({ t: 'O', k, op }, x || {});
const BX = (k, pins, x) => Object.assign({ t: 'B', k, dt: E.BOX[k].dt || '', dt2: E.BOX[k].dt2 || '', inst: E.BOX[k].inst ? k + '_DB' : '', pins }, x || {});
const PAR = (...brs) => ({ t: 'P', branches: brs.map((items) => ({ t: 'S', items })) });

function mk(p) {
  const r = E.compileProject(p);
  assert.ok(r.ok, 'fordítási hiba: ' + JSON.stringify(r.errors));
  const vm = new E.VM(); vm.load(r.image);
  const sym = r.symCtx || r.symbols;
  const io = {
    vm, r,
    set(name, v) { const o = E.parseOperand(name, sym); if (o.type === E.T.BOOL) vm.setBit(o.area, o.offset, o.bit, v); else vm.wrVal({ area: o.area, off: o.offset, bit: o.bit, type: o.type }, v, o.type); },
    get(name) { const o = E.parseOperand(name, sym); return E.readOperandValue(vm.mem, o); },
    scan(t) { const ok = vm.scan(t); assert.ok(ok, 'VM hiba: ' + vm.fault); },
  };
  return io;
}

console.log('Operandusok');
test('időállandók', () => {
  assert.strictEqual(E.parseTime('T#5s'), 5000);
  assert.strictEqual(E.parseTime('T#1m30s'), 90000);
  assert.strictEqual(E.parseTime('T#250ms'), 250);
  assert.strictEqual(E.parseTime('t#1h2m3s4ms'), 3723004);
  assert.strictEqual(E.formatTime(90250), 'T#1m30s250ms');
});
test('címek', () => {
  assert.deepStrictEqual(E.parseAddress('%I0.3'), { area: 0, offset: 0, bit: 3, width: 0, text: '%I0.3' });
  assert.strictEqual(E.parseAddress('mw10').width, 2);
  assert.strictEqual(E.parseAddress('%Q1.8'), null);
});
test('változótábla típusellenőrzés', () => {
  const s = E.buildSymbols([{ name: 'A', type: 'Int', addr: '%M0.0' }, { name: 'B', type: 'Int', addr: '%MW2' }]);
  assert.strictEqual(s.errors.length, 1);
  assert.ok(s.map.has('b'));
});

console.log('Bitlogika');
test('öntartás', () => {
  const io = mk(proj([['Start', 'Bool', '%I0.0'], ['Stop', 'Bool', '%I0.1'], ['Motor', 'Bool', '%Q0.0']],
    [[PAR([NO('"Start"')], [NO('"Motor"')]), NC('"Stop"'), CO('=', '"Motor"')]]));
  io.scan(0); assert.strictEqual(io.get('"Motor"'), 0);
  io.set('"Start"', 1); io.scan(10); assert.strictEqual(io.get('"Motor"'), 1);
  io.set('"Start"', 0); io.scan(20); assert.strictEqual(io.get('"Motor"'), 1);
  io.set('"Stop"', 1); io.scan(30); assert.strictEqual(io.get('"Motor"'), 0);
  io.set('"Stop"', 0); io.scan(40); assert.strictEqual(io.get('"Motor"'), 0);
});
test('set / reset / negált tekercs, több kimenet', () => {
  const io = mk(proj([], [[NO('%I0.0'), PAR([CO('S', '%M0.0')], [CO('/', '%M0.1')])], [NO('%I0.1'), CO('R', '%M0.0')]]));
  io.scan(0); assert.strictEqual(io.get('%M0.0'), 0); assert.strictEqual(io.get('%M0.1'), 1);
  io.set('%I0.0', 1); io.scan(1); assert.strictEqual(io.get('%M0.0'), 1); assert.strictEqual(io.get('%M0.1'), 0);
  io.set('%I0.0', 0); io.scan(2); assert.strictEqual(io.get('%M0.0'), 1);
  io.set('%I0.1', 1); io.scan(3); assert.strictEqual(io.get('%M0.0'), 0);
});
test('P/N érintkező és tekercs, rejtett élbit', () => {
  const io = mk(proj([], [[{ t: 'C', k: 'P', op: '%I0.0', mem: '%M10.0' }, CO('=', '%M0.0')], [{ t: 'C', k: 'N', op: '%I0.0' }, CO('=', '%M0.1')], [NO('%I0.0'), CO('P', '%M0.2', { mem: '%M10.1' })]]));
  io.scan(0); assert.strictEqual(io.get('%M0.0'), 0);
  io.set('%I0.0', 1); io.scan(1); assert.strictEqual(io.get('%M0.0'), 1); assert.strictEqual(io.get('%M0.2'), 1);
  io.scan(2); assert.strictEqual(io.get('%M0.0'), 0); assert.strictEqual(io.get('%M0.2'), 0);
  io.set('%I0.0', 0); io.scan(3); assert.strictEqual(io.get('%M0.1'), 1);
  io.scan(4); assert.strictEqual(io.get('%M0.1'), 0);
});
test('SR / RS dominancia', () => {
  const io = mk(proj([], [[NO('%I0.0'), BX('SR', { OP: '%M0.0', R1: '%I0.1' }), CO('=', '%M0.1')], [NO('%I0.0'), BX('RS', { OP: '%M0.2', S1: '%I0.1' })]]));
  io.set('%I0.0', 1); io.set('%I0.1', 1); io.scan(0);
  assert.strictEqual(io.get('%M0.0'), 0); assert.strictEqual(io.get('%M0.2'), 1);
  io.set('%I0.1', 0); io.scan(1); assert.strictEqual(io.get('%M0.0'), 1); assert.strictEqual(io.get('%M0.1'), 1);
});
test('SET_BF / RESET_BF', () => {
  const io = mk(proj([], [[NO('%I0.0'), CO('SET_BF', '%M0.6', { n: 4 })], [NO('%I0.1'), CO('RESET_BF', '%M0.7', { n: 2 })]]));
  io.set('%I0.0', 1); io.scan(0); assert.strictEqual(io.get('%MB0'), 0xC0); assert.strictEqual(io.get('%MB1'), 0x03);
  io.set('%I0.1', 1); io.scan(1); assert.strictEqual(io.get('%MB0'), 0xC0 & 0x7F); assert.strictEqual(io.get('%MB1'), 0x02);
});

console.log('Időzítők');
test('TON', () => {
  const io = mk(proj([], [[NO('%I0.0'), BX('TON', { PT: 'T#1s', ET: '%MD4' }), CO('=', '%Q0.0')]]));
  io.set('%I0.0', 1); io.scan(1000); assert.strictEqual(io.get('%Q0.0'), 0);
  io.scan(1500); assert.strictEqual(io.get('%MD4'), 500);
  io.scan(1999); assert.strictEqual(io.get('%Q0.0'), 0);
  io.scan(2000); assert.strictEqual(io.get('%Q0.0'), 1); assert.strictEqual(io.get('%MD4'), 1000);
  io.scan(9000); assert.strictEqual(io.get('%MD4'), 1000);
  io.set('%I0.0', 0); io.scan(9001); assert.strictEqual(io.get('%Q0.0'), 0); assert.strictEqual(io.get('%MD4'), 0);
});
test('TON időtúlcsordulás (millis átfordulás)', () => {
  const io = mk(proj([], [[NO('%I0.0'), BX('TON', { PT: 'T#100ms' }), CO('=', '%Q0.0')]]));
  io.set('%I0.0', 1); io.scan(0xFFFFFFF0); io.scan(0x20); assert.strictEqual(io.get('%Q0.0'), 0);
  io.scan(0x60); assert.strictEqual(io.get('%Q0.0'), 1);
});
test('TOF', () => {
  const io = mk(proj([], [[NO('%I0.0'), BX('TOF', { PT: 'T#1s', ET: '%MD4' }), CO('=', '%Q0.0')]]));
  io.set('%I0.0', 1); io.scan(0); assert.strictEqual(io.get('%Q0.0'), 1);
  io.set('%I0.0', 0); io.scan(100); assert.strictEqual(io.get('%Q0.0'), 1);
  io.scan(1099); assert.strictEqual(io.get('%Q0.0'), 1);
  io.scan(1100); assert.strictEqual(io.get('%Q0.0'), 0); assert.strictEqual(io.get('%MD4'), 1000);
  io.set('%I0.0', 1); io.scan(1200); assert.strictEqual(io.get('%Q0.0'), 1); assert.strictEqual(io.get('%MD4'), 0);
});
test('TP', () => {
  const io = mk(proj([], [[NO('%I0.0'), BX('TP', { PT: 'T#1s' }), CO('=', '%Q0.0')]]));
  io.set('%I0.0', 1); io.scan(0); assert.strictEqual(io.get('%Q0.0'), 1);
  io.set('%I0.0', 0); io.scan(500); assert.strictEqual(io.get('%Q0.0'), 1);
  io.set('%I0.0', 1); io.scan(600); assert.strictEqual(io.get('%Q0.0'), 1);
  io.scan(1000); assert.strictEqual(io.get('%Q0.0'), 0);
  io.scan(3000); assert.strictEqual(io.get('%Q0.0'), 0);
});
test('TONR', () => {
  const io = mk(proj([], [[NO('%I0.0'), BX('TONR', { R: '%I0.1', PT: 'T#1s', ET: '%MD4' }), CO('=', '%Q0.0')]]));
  io.set('%I0.0', 1); io.scan(0); io.scan(600);
  io.set('%I0.0', 0); io.scan(700); assert.strictEqual(io.get('%MD4'), 600);
  io.set('%I0.0', 1); io.scan(5000); io.scan(5399); assert.strictEqual(io.get('%Q0.0'), 0);
  io.scan(5400); assert.strictEqual(io.get('%Q0.0'), 1);
  io.set('%I0.1', 1); io.scan(5500); assert.strictEqual(io.get('%Q0.0'), 0); assert.strictEqual(io.get('%MD4'), 0);
});

console.log('Számlálók');
test('CTU / CTD / CTUD', () => {
  const io = mk(proj([], [
    [NO('%I0.0'), BX('CTU', { R: '%I0.1', PV: '3', CV: '%MW10' }), CO('=', '%Q0.0')],
    [NO('%I0.0'), BX('CTD', { LD: '%I0.1', PV: '2', CV: '%MW12' }), CO('=', '%Q0.1')],
    [NO('%I0.0'), BX('CTUD', { CD: '%I0.2', R: '', LD: '', PV: '2', QD: '%M0.0', CV: '%MW14' }), CO('=', '%Q0.2')],
  ]));
  for (let i = 0; i < 3; i++) { io.set('%I0.0', 1); io.scan(i * 2); io.set('%I0.0', 0); io.scan(i * 2 + 1); }
  assert.strictEqual(io.get('%MW10'), 3); assert.strictEqual(io.get('%Q0.0'), 1);
  assert.strictEqual(io.vm.rdVal({ area: 2, off: 12, type: E.T.INT }, E.T.INT), -3); assert.strictEqual(io.get('%Q0.1'), 1);
  assert.strictEqual(io.get('%MW14'), 3); assert.strictEqual(io.get('%Q0.2'), 1);
  io.set('%I0.1', 1); io.scan(100); assert.strictEqual(io.get('%MW10'), 0); assert.strictEqual(io.get('%MW12'), 2);
  io.set('%I0.2', 1); io.scan(101); assert.strictEqual(io.get('%MW14'), 2);
  io.set('%I0.2', 0); io.scan(102); io.set('%I0.2', 1); io.scan(103); io.set('%I0.2', 0); io.scan(104); io.set('%I0.2', 1); io.scan(105);
  assert.strictEqual(io.get('%MW14'), 0); assert.strictEqual(io.get('%M0.0'), 1);
});

console.log('Összehasonlítás, matematika, mozgatás');
test('CMP és tartomány', () => {
  const io = mk(proj([['V', 'Int', '%MW0'], ['R', 'Real', '%MD4']], [
    [BX('CMP_GT', { IN1: '"V"', IN2: '10' }), CO('=', '%M10.0')],
    [BX('IN_RANGE', { MIN: '0', VAL: '"V"', MAX: '20' }), CO('=', '%M10.1')],
    [BX('CMP_LE', { IN1: '"R"', IN2: '2.5' }, { dt: 'Real' }), CO('=', '%M10.2')],
  ]));
  io.set('"V"', 15); io.set('"R"', 2.5); io.scan(0);
  assert.strictEqual(io.get('%M10.0'), 1); assert.strictEqual(io.get('%M10.1'), 1); assert.strictEqual(io.get('%M10.2'), 1);
  io.set('"V"', 25); io.scan(1); assert.strictEqual(io.get('%M10.1'), 0);
});
test('ADD túlcsordulás ENO, DIV nullával, MOD, MUL DInt', () => {
  const io = mk(proj([['A', 'Int', '%MW0'], ['D', 'DInt', '%MD10']], [
    [BX('ADD', { IN1: '"A"', IN2: '1', OUT: '%MW2' }), CO('=', '%M20.0')],
    [BX('DIV', { IN1: '"A"', IN2: '%MW30', OUT: '%MW4' }), CO('=', '%M20.1')],
    [BX('MOD', { IN1: '-7', IN2: '3', OUT: '%MW6' })],
    [BX('MUL', { IN1: '"D"', IN2: '100000', OUT: '%MD14' }, { dt: 'DInt' }), CO('=', '%M20.2')],
  ]));
  io.set('"A"', 32767); io.set('"D"', 30000); io.scan(0);
  assert.strictEqual(io.get('%MW2'), 0x8000); assert.strictEqual(io.get('%M20.0'), 0);
  assert.strictEqual(io.get('%M20.1'), 0);
  assert.strictEqual(io.vm.rdVal({ area: 2, off: 6, type: E.T.INT }, E.T.INT), -1);
  assert.strictEqual(io.get('%M20.2'), 0);
  assert.strictEqual(io.vm.rdVal({ area: 2, off: 14, type: E.T.DINT }, E.T.DINT), Math.imul(30000, 100000));
});
test('MOVE, CONV, ROUND, NORM_X, SCALE_X', () => {
  const io = mk(proj([['AI', 'Int', '%IW2'], ['N', 'Real', '%MD0'], ['S', 'Int', '%MW4'], ['R', 'Real', '%MD8'], ['K', 'DInt', '%MD12']], [
    [BX('NORM_X', { MIN: '0', VALUE: '"AI"', MAX: '27648', OUT: '"N"' })],
    [BX('SCALE_X', { MIN: '0', VALUE: '"N"', MAX: '100', OUT: '"S"' })],
    [BX('MOVE', { IN: '2.5', OUT1: '"R"' }, { dt: 'Real' })],
    [BX('ROUND', { IN: '"R"', OUT: '"K"' })],
    [BX('CONV', { IN: '"S"', OUT: '%MD16' }, { dt: 'Int', dt2: 'Real' })],
  ]));
  io.set('"AI"', 13824); io.scan(0);
  assert.strictEqual(io.get('"N"'), 0.5); assert.strictEqual(io.get('"S"'), 50);
  assert.strictEqual(io.get('"K"'), 2);
  assert.strictEqual(io.vm.rdVal({ area: 2, off: 16, type: E.T.REAL }, E.T.REAL), 50);
});
test('szó-logika és léptetés', () => {
  const io = mk(proj([], [
    [BX('AND_W', { IN1: '16#F0F0', IN2: '16#FF00', OUT: '%MW0' })],
    [BX('SHL', { IN: '16#0001', N: '4', OUT: '%MW2' })],
    [BX('ROR', { IN: '16#0001', N: '1', OUT: '%MW4' })],
    [BX('INV', { IN: '16#00FF', OUT: '%MW6' })],
  ]));
  io.scan(0);
  assert.strictEqual(io.get('%MW0'), 0xF000); assert.strictEqual(io.get('%MW2'), 0x10);
  assert.strictEqual(io.get('%MW4'), 0x8000); assert.strictEqual(io.get('%MW6'), 0xFF00);
});
test('EN=0 esetén nincs végrehajtás', () => {
  const io = mk(proj([], [[NO('%I0.0'), BX('MOVE', { IN: '5', OUT1: '%MW0' }), CO('=', '%M2.0')]]));
  io.scan(0); assert.strictEqual(io.get('%MW0'), 0); assert.strictEqual(io.get('%M2.0'), 0);
  io.set('%I0.0', 1); io.scan(1); assert.strictEqual(io.get('%MW0'), 5); assert.strictEqual(io.get('%M2.0'), 1);
});

console.log('Programvezérlés');
test('JMP / címke / RET', () => {
  const io = mk(proj([], [
    [NO('%I0.0'), CO('JMP', 'L1')],
    [CO('=', '%M0.0')],
    { label: 'L1', items: [NO('%I0.1'), CO('RET', '')] },
    [CO('=', '%M0.1')],
  ]));
  io.scan(0); assert.strictEqual(io.get('%M0.0'), 1); assert.strictEqual(io.get('%M0.1'), 1);
  io.vm.memReset(); io.set('%I0.0', 1); io.set('%I0.1', 1); io.scan(1);
  assert.strictEqual(io.get('%M0.0'), 0); assert.strictEqual(io.get('%M0.1'), 0);
});
test('végtelen ciklus -> hiba', () => {
  const p = proj([], [{ label: 'L1', items: [CO('JMP', 'L1')] }]);
  const r = E.compileProject(p); const vm = new E.VM(); vm.load(r.image);
  assert.strictEqual(vm.scan(0), false); assert.ok(/Ciklusidő/.test(vm.fault));
});

console.log('Fordítási hibák');
test('hiányzó operandus, ismeretlen változó, lezáratlan hálózat, típushiba', () => {
  const r = E.compileProject(proj([['X', 'Real', '%MD0']], [[NO('')], [NO('"Nincs"'), CO('=', '%M0.0')], [BX('ADD', { IN1: '"X"', IN2: '1', OUT: '%MW0' })]]));
  assert.ok(!r.ok);
  const msgs = r.errors.map((e) => e.msg).join('\n');
  assert.ok(/nincs lezárva/.test(msgs)); assert.ok(/Hiányzó operandus/.test(msgs)); assert.ok(/Ismeretlen változó/.test(msgs)); assert.ok(/típuseltérés/.test(msgs));
});
test('foglalt GPIO hibát ad', () => {
  const p = E.createProject(); p.device.pins.push({ addr: '%Q1.0', kind: 'DO', gpio: 12 });
  const r = E.compileProject(p); assert.ok(r.errors.some((e) => /foglalt/.test(e.msg)));
});

console.log('Fa-szerkesztés');
test('párhuzamos ág nyitása és törlés utáni rendrakás', () => {
  const root = E.ensureIds({ t: 'S', items: [NO('a'), NO('b'), CO('=', 'c')] });
  const [a, b] = root.items;
  E.wrapParallel(root, [a.id, b.id], NO('d'));
  assert.strictEqual(root.items[0].t, 'P'); assert.strictEqual(root.items[0].branches[0].items.length, 2);
  const d = root.items[0].branches[1].items[0];
  E.removeNode(root, d.id);
  assert.strictEqual(root.items.length, 3); assert.strictEqual(root.items[0].op, 'a');
});

console.log('Protokoll');
test('keretezés oda-vissza', () => {
  const got = [];
  const fp = new E.FrameParser((c, p) => got.push([c, Array.from(p)]));
  const f = E.frame(0x20, [1, 2, 3]);
  fp.push([0x00, 0xA5, 0x13, ...f.slice(0, 5)]); fp.push(f.slice(5));
  assert.deepStrictEqual(got, [[0x20, [1, 2, 3]]]);
});


test('ág húzása két pont között (több elem köré, párhuzamos kimenet a végén)', () => {
  const a = { t: 'C', k: 'NO', op: '"A"' }, b2 = { t: 'C', k: 'NO', op: '"B"' }, c = { t: 'C', k: 'NC', op: '"C"' }, q = { t: 'O', k: '=', op: '"Q"' };
  const root = E.ensureIds({ t: 'S', items: [a, b2, c, q] });
  const mk = (out) => (out ? { t: 'O', k: '=', op: '' } : { t: 'C', k: 'NO', op: '' });
  const r = E.branchBetween(root, root.id, 0, 2, mk);
  assert.ok(r && root.items[0].t === 'P' && root.items[0].branches[0].items.length === 2 && r.el.t === 'C');
  assert.strictEqual(root.items.length, 3);
  const r2 = E.branchBetween(root, root.id, 2, 3, mk); // a tekercs köré, a sor végéig → párhuzamos kimenet
  assert.strictEqual(r2.el.t, 'O');
  assert.strictEqual(E.branchBetween(root, root.id, 1, 1, mk), null);
});
test('ág végének áthelyezése: kiterjesztés és rövidítés, eleje is', () => {
  const it = (n) => ({ t: 'C', k: 'NO', op: '"' + n + '"' });
  const root = E.ensureIds({ t: 'S', items: [it('A'), it('B'), it('C'), it('D')] });
  const { par } = E.branchBetween(root, root.id, 1, 2, () => ({ t: 'C', k: 'NO', op: '"X"' })); // B körül
  const names = (s) => s.items.map((x) => (x.t === 'P' ? 'P' : x.op.replace(/"/g, ''))).join('');
  assert.strictEqual(names(root), 'APCD');
  const X = par.branches[1].id, blk = () => root.items.find((x) => x.t === 'P');
  const mv = (side, s, i) => { const br = blk().branches.find((b) => b.items[0].op === '"X"'); return E.moveBranchEnd(root, br.id, side, { s, i }); };
  assert.ok(X && mv('R', root.id, 4)); // vég a D után
  assert.strictEqual(names(root), 'AP'); assert.strictEqual(names(blk().branches[0]), 'BCD');
  assert.ok(mv('R', blk().branches[0].id, 1)); // vissza a B utánra
  assert.strictEqual(names(root), 'APCD'); assert.strictEqual(names(blk().branches[0]), 'B');
  assert.ok(mv('L', root.id, 0)); // eleje az A elé
  assert.strictEqual(names(root), 'PCD'); assert.strictEqual(names(blk().branches[0]), 'AB');
  const keep = E.cloneTree(root);
  assert.ok(!mv('R', blk().branches[0].id, 0), 'rövidzár: a két vége ugyanaz a csomópont lenne');
  Object.assign(root, keep);
  assert.ok(!mv('R', root.id, 0), 'jobbról balra nem folyhat áram');
});
// A hálózat mint irányított gráf (érintkező = él két villamos csomópont közt): az újrakötés után ugyanazt az
// igazságtáblát kell adnia, mint a gráfnak az áthelyezett éllel – bármilyen rajzú hálózatban.
test('ágak bekötése és áthelyezése: véletlen hálózatokon megegyezik a villamos gráffal', () => {
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  let names = 0;
  const C = () => ({ t: 'C', k: 'NO', op: 'x' + names++ });
  const gen = (d) => { const it = []; for (let n = 1 + rnd(3); n > 0; n--) it.push(d > 0 && rnd(3) === 0 ? { t: 'P', branches: Array.from({ length: 2 + rnd(2) }, () => gen(d - 1)) } : C()); return { t: 'S', items: it }; };
  const edges = (root) => { const nn = E.netNodes(root), o = []; for (const s of nn.series) s.items.forEach((x, i) => { if (x.t === 'C') o.push([nn.at({ s: s.id, i }), nn.at({ s: s.id, i: i + 1 }), x.op]); }); return { o, a: nn.at({ s: root.id, i: 0 }), b: nn.at({ s: root.id, i: root.items.length }) }; };
  const evG = (g, on) => { const seen = new Set([g.a]); for (let ch = true; ch;) { ch = false; for (const [u, v, x] of g.o) if (on.has(x) && seen.has(u) && !seen.has(v)) { seen.add(v); ch = true; } } return seen.has(g.b); };
  const evT = (s, on) => s.items.every((x) => (x.t === 'C' ? on.has(x.op) : x.branches.some((b) => !b.open && evT(b, on))));
  let done = 0, moved = 0, refused = 0;
  for (let r = 0; r < 600; r++) {
    names = 0;
    const root = E.normalize(E.ensureIds(gen(2)));
    const nn = E.netNodes(root), points = (n) => n.series.flatMap((s) => Array.from({ length: s.items.length + 1 }, (_, i) => ({ s: s.id, i }))), pts = points(nn);
    const all = Array.from({ length: names + 1 }, (_, i) => 'x' + i);
    const check = (g, t, what) => { for (let q = 0; q < 24; q++) { const on = new Set(all.filter(() => rnd(3))); assert.strictEqual(evT(t, on), evG(g, on), what + ' ' + JSON.stringify(t)); } };
    check(edges(root), root, 'alap');
    // 1) nyitott leágazás egy pontból, rajta egy érintkező, a vége egy másik pontba
    const from = pts[rnd(pts.length)], to = pts[rnd(pts.length)];
    const g = edges(root), t1 = E.cloneTree(root), ob = E.openBranchAt(t1, from.s, from.i);
    if (ob) {
      const el = C(); E.insertAt(ob.br, 0, el); E.normalize(t1);
      const g1 = edges(t1), n1 = E.netNodes(t1), p1 = points(n1).filter((p) => p.s !== ob.br.id), to1 = p1[rnd(p1.length)], end = n1.at(to1);
      if (E.closeOpenBranch(t1, null, ob.br.id, to1)) { done++; check(Object.assign({}, g1, { o: g1.o.map((e) => (e[2] === el.op ? [e[0], end, e[2]] : e)) }), t1, 'bekötés'); } else refused++;
    }
    // 2) egy meglévő ág végének vagy elejének áthelyezése
    const brs = nn.series.filter((s) => { const p = E.findParent(root, s.id); return p && p.branchOf && s.items.length === 1 && s.items[0].t === 'C'; });
    if (!brs.length) continue;
    const br = brs[rnd(brs.length)], side = rnd(2) ? 'R' : 'L', t2 = E.cloneTree(root);
    if (E.moveBranchEnd(t2, br.id, side, to)) {
      moved++;
      const g2 = { a: g.a, b: g.b, o: g.o.map((e) => (e[2] !== br.items[0].op ? e : side === 'R' ? [e[0], nn.at(to), e[2]] : [nn.at(to), e[1], e[2]])) };
      check(g2, t2, 'áthelyezés');
    }
  }
  assert.ok(done > 60 && moved > 40 && refused > 60, `bekötve ${done}, áthelyezve ${moved}, elutasítva ${refused}`);
});
test('ágak: a második sorba bekötött ág egy közös blokkba kerül, a sínre ejtett elem új áramút', () => {
  const it = (n) => ({ t: 'C', k: 'NO', op: '"' + n + '"' });
  const show = (s) => s.items.map((x) => (x.t === 'P' ? '(' + x.branches.map((b) => (b.open ? '>' : '') + show(b)).join('|') + ')' : x.op.replace(/"/g, ''))).join('');
  const root = E.ensureIds({ t: 'S', items: [{ t: 'P', branches: [{ t: 'S', items: [it('A')] }, { t: 'S', items: [it('B')] }] }, { t: 'O', k: '=', op: '"Q"' }] });
  E.addRung(root, [it('C')]); assert.strictEqual(show(root), '((A|B)Q|>C)');
  const par = root.items[0], c = par.branches[1], b = par.branches[0].items[0].branches[1];
  assert.ok(E.closeOpenBranch(root, par.id, c.id, { s: b.id, i: 1 })); assert.strictEqual(show(root), '(A|B|C)Q', 'nem egymásba ágyazva');
  const c2 = root.items[0].branches[2];
  assert.ok(E.detachBranchEnd(root, c2.id)); assert.strictEqual(show(root), '(A|B|>C)Q');
  E.closeOpenBranch(root, null, c2.id, { s: root.id, i: 1 }); assert.strictEqual(show(root), '(A|B|C)Q');
  E.insertAt(root.items[0].branches[1], 1, it('D')); E.ensureIds(root);
  const bd = root.items[0].branches[1];
  assert.ok(E.moveBranchEnd(root, root.items[0].branches[2].id, 'R', { s: bd.id, i: 1 })); assert.strictEqual(show(root), '(A|(B|C)D)Q');
  assert.ok(E.openBranchAt(root, bd.id, bd.items.length), 'egy ág végéből is nyitható (a blokk utáni csomópont)');
  const e2 = E.ensureIds({ t: 'S', items: [] }); E.addRung(e2, [it('Z')]); assert.strictEqual(show(e2), 'Z');
});
test('bemenet-logika forráspontja: csak a sín vagy a doboz előtti pont', () => {
  const a = { t: 'C', k: 'NO', op: '"A"' }, stop = { t: 'C', k: 'NO', op: '"S"' };
  const ps = { t: 'S', items: [{ t: 'P', branches: [{ t: 'S', items: [stop] }, { t: 'S', items: [{ t: 'C', k: 'NO', op: '"M"' }] }] }] };
  const box = { t: 'B', k: 'SR', pins: { OP: '"Q"' }, pinNets: { R1: ps } };
  const root = E.ensureIds({ t: 'S', items: [a, box] });
  assert.ok(E.validTapPoint(root, box.id, null), 'sín');
  assert.ok(E.validTapPoint(root, box.id, { s: root.id, i: 1 }), 'A és a doboz között');
  assert.ok(!E.validTapPoint(root, box.id, { s: root.id, i: 2 }), 'a doboz után nem');
  assert.ok(!E.validTapPoint(root, box.id, { s: ps.items[0].branches[0].id, i: 1 }), 'a saját logikájába nem');
});
test('ciklusbeállítás: szabadon futó alap, régi 5 ms átállítása, egyedi érték megmarad, programkép-fejléc', () => {
  const n = E.createProject();
  assert.strictEqual(n.device.minCycleMs, 0); assert.strictEqual(n.device.maxCycleMs, 150);
  const old = JSON.parse(JSON.stringify(n)); delete old.device.cycleCfg; delete old.device.maxCycleMs; old.device.minCycleMs = 5;
  E.normalizeProject(old);
  assert.strictEqual(old.device.minCycleMs, 0); assert.ok(old.cycleMigrated); assert.strictEqual(old.device.maxCycleMs, 150);
  const own = JSON.parse(JSON.stringify(n)); delete own.device.cycleCfg; own.device.minCycleMs = 10;
  E.normalizeProject(own); assert.strictEqual(own.device.minCycleMs, 10);
  own.device.maxCycleMs = 300;
  const r = E.compileProject(own);
  assert.strictEqual(r.image[5], 10); assert.strictEqual(r.image[46] | (r.image[47] << 8), 300);
  assert.strictEqual(E.readImageHeader(r.image).maxCycleMs, 300);
});
test('rendszer- és órajel-memória (TIA): bitek, verzió-összehasonlítás', () => {
  const p = E.createProject(); p.device.pins = []; p.tags = [];
  p.device.sysMem = { enabled: true, byte: 1 }; p.device.clockMem = { enabled: true, byte: 0 };
  p.blocks[0].networks = [E.newNetwork([{ t: 'C', k: 'NO', op: '%M0.5' }, { t: 'O', k: '=', op: '%Q0.0' }])];
  const r = E.compileProject(p); assert.ok(r.ok);
  const vm = new E.VM(); vm.load(r.image);
  vm.scan(0, true); assert.strictEqual(vm.mem[2][1], 0x07, 'első ciklus: FirstScan + DiagStatusUpdate + AlwaysTRUE');
  vm.scan(250, false); assert.strictEqual(vm.mem[2][1], 0x04);
  assert.strictEqual(vm.mem[2][0], 0b11110010, 'órajelbitek 250 ms-nál');
  assert.strictEqual(vm.mem[1][0] & 1, 1, '1 Hz: 0–499 ms között 1');
  vm.scan(700, false); assert.strictEqual(vm.mem[1][0] & 1, 0, '1 Hz: 500–999 ms között 0');
  p.device.clockMem.byte = 1; assert.ok(!E.compileProject(p).ok, 'ugyanaz a bájt: hiba');
  assert.ok(E.versionLess('0.2.4', '0.2.5') && !E.versionLess('0.2.10', '0.2.9') && !E.versionLess('0.2.5', '0.2.5'));
  p.device.clockMem.byte = 0; p.blocks[0].networks = [E.newNetwork([{ t: 'C', k: 'NO', op: '%I0.0' }, { t: 'O', k: '=', op: '%M0.3' }])];
  assert.ok(E.compileProject(p).warnings.some((w) => /órajel-memória bájtjába/.test(w.msg)), 'írás a rendszerbájtba: figyelmeztetés');
});
test('elemek áthelyezése / másolása (húzás, Ctrl)', () => {
  const it = (n) => ({ t: 'C', k: 'NO', op: '"' + n + '"' });
  const names = (ser) => ser.items.map((x) => (x.t === 'P' ? 'P(' + x.branches.map(names).join('|') + ')' : x.op ? x.op.replace(/"/g, '') : x.k)).join(',');
  const A = it('A'), B = it('B'), C = it('C'), Q = { t: 'O', k: '=', op: '"Q"' };
  const root = E.ensureIds({ t: 'S', items: [A, B, C, Q] });
  E.moveItems(root, [A.id], root, root.id, 3); assert.strictEqual(names(root), 'B,C,A,Q', 'előre-hátra ugyanabban a sorban');
  E.moveItems(root, [C.id, A.id], root, root.id, 0); assert.strictEqual(names(root), 'C,A,B,Q', 'két szomszédos elem együtt');
  const par = E.branchBetween(root, root.id, 2, 3, () => it('X')).par; // B köré ág, alsó ágban X
  E.moveItems(root, [A.id], root, par.branches[1].id, 1); assert.strictEqual(names(root), 'C,P(B|X,A),Q', 'át egy másik ágba');
  E.moveItems(root, [par.branches[1].items[0].id], root, root.id, 0); assert.ok(names(root).startsWith('X,'), 'ágból ki');
  assert.strictEqual(E.moveItems(root, [par.id], root, par.branches[0].id, 0), null, 'önmagába nem húzható');
  const cp = E.moveItems(root, [Q.id], root, root.id, root.items.length, true);
  assert.ok(cp && cp[0].id !== Q.id && root.items.filter((x) => x.op === '"Q"').length === 2, 'Ctrl: másolat új azonosítóval');
  // másik hálózatba
  const r2 = E.ensureIds({ t: 'S', items: [it('Z')] });
  E.moveItems(root, [C.id], r2, r2.id, 0); assert.ok(names(r2).startsWith('C,') && !names(root).includes('C,'));
  // doboz-bemenet logikája másoláskor új azonosítókat kap
  const sr = E.ensureIds({ t: 'B', k: 'SR', pins: {}, pinNets: { R1: { t: 'S', items: [it('R')] } } });
  const c2 = E.reIdTree(E.cloneTree(sr));
  assert.notStrictEqual(c2.pinNets.R1.items[0].id, sr.pinNets.R1.items[0].id);
});
test('kijelölés lefedése (lasszó → másolás/húzás)', () => {
  const it = (n) => ({ t: 'C', k: 'NO', op: '"' + n + '"' });
  const A = it('A'), B = it('B'), X = it('X'), C = it('C'), Q = { t: 'O', k: '=', op: '"Q"' };
  const par = { t: 'P', branches: [{ t: 'S', items: [B] }, { t: 'S', items: [X] }] };
  const root = E.ensureIds({ t: 'S', items: [A, par, C, Q] });
  let cv = E.coverItems(root, [B.id, C.id]); assert.deepStrictEqual(cv.items.map((x) => x.id), [par.id, C.id], 'ágon belüli + mögötte: a teljes ág és C');
  cv = E.coverItems(root, [B.id]); assert.strictEqual(cv.series, par.branches[0]);
  cv = E.coverItems(root, [B.id, X.id]); assert.deepStrictEqual(cv.items.map((x) => x.id), [par.id]);
  cv = E.coverItems(root, [A.id, C.id]); assert.strictEqual(cv.items.length, 3, 'a köztes elemek is');
});
test('tekercs után érintkező és újabb tekercs a sorban: nincs figyelmeztetés, S7-szerűen fut', () => {
  const p = E.createProject(); p.device.pins = []; p.tags = [];
  p.blocks[0].networks = [E.newNetwork([{ t: 'C', k: 'NO', op: '%I0.2' }, { t: 'O', k: '=', op: '%Q0.2' }, { t: 'C', k: 'NO', op: '%I0.3' }, { t: 'O', k: '=', op: '%Q0.0' }])];
  const r = E.compileProject(p); assert.ok(r.ok); assert.strictEqual(r.warnings.length, 0, JSON.stringify(r.warnings.map((w) => w.msg)));
  const vm = new E.VM(); vm.load(r.image);
  vm.mem[0][0] = 0b0100; vm.scan(0, true); assert.strictEqual(vm.mem[1][0] & 0b101, 0b100, 'I0.2 → Q0.2, Q0.0 = I0.2 ÉS I0.3');
  vm.mem[0][0] = 0b1100; vm.scan(10); assert.strictEqual(vm.mem[1][0] & 0b101, 0b101);
});
test('ág törlése; élbit nélküli P érintkező működik (rejtett élbit)', () => {
  const it = (n) => ({ t: 'C', k: 'NO', op: '"' + n + '"' });
  const A = it('A'), B = it('B');
  const par = { t: 'P', branches: [{ t: 'S', items: [A] }, { t: 'S', items: [B] }, { t: 'S', open: true, items: [] }] };
  const root = E.ensureIds({ t: 'S', items: [par, { t: 'O', k: '=', op: '"Q"' }] });
  assert.ok(E.removeBranch(root, par.branches[2].id)); assert.strictEqual(par.branches.length, 2);
  assert.ok(E.removeBranch(root, par.branches[1].id)); assert.strictEqual(root.items[0], A, 'egy ág maradt: feloldódik');
  const p = E.createProject(); p.device.pins = []; p.tags = [];
  p.blocks[0].networks = [E.newNetwork([{ t: 'C', k: 'P', op: '%I0.0' }, { t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': '%MW10' } }])];
  const r = E.compileProject(p); assert.ok(r.ok, JSON.stringify(r.errors));
  const vm = new E.VM(); vm.load(r.image);
  for (let i = 0; i < 6; i++) { vm.mem[0][0] = i % 2 ? 1 : 0; vm.scan(i * 10, i === 0); }
  assert.strictEqual((vm.mem[2][10] << 8) | vm.mem[2][11], 3, '3 felfutó él – segédváltozó nélkül');
});

test('bemeneti szűrés: a szűrési idő a láb flags 2..5. bitjében (alap 6,4 ms)', () => {
  assert.strictEqual(E.INPUT_FILTERS[E.filterIndex(undefined)], 6.4);
  assert.strictEqual(E.filterIndex(0), 0);
  assert.strictEqual(E.INPUT_FILTERS[E.filterIndex('3,2')], 3.2);
  assert.strictEqual(E.INPUT_FILTERS[E.filterIndex(20)], 20);
  const p = E.createProject(); p.tags = []; p.blocks[0].networks = [];
  p.device.pins = [{ addr: '%I0.0', kind: 'DI', gpio: 9, invert: true, pullup: true }, { addr: '%I0.1', kind: 'DI', gpio: 18, filter: 0 }, { addr: '%Q0.0', kind: 'DO', gpio: 15, filter: 20 }];
  const r = E.compileProject(p); assert.ok(r.ok, JSON.stringify(r.errors));
  assert.strictEqual(r.image[48 + 4], 1 | 2 | (7 << 2), 'DI: negált + felhúzó + 6,4 ms');
  assert.strictEqual(r.image[48 + 5 + 4], 0, 'DI szűrés nélkül');
  assert.strictEqual(r.image[48 + 10 + 4], 0, 'kimenetnek nincs szűrése');
  assert.strictEqual(r.minFirmware, '0.2.0', 'a szűrés régi firmware-rel is letölthető (ott hatástalan)');
});
test('remanens adatok: függelék, aláírás, szimulált tápkimaradás', () => {
  const p = E.createProject(); p.device.pins = []; p.tags = [];
  p.device.retainM = 2;
  p.blocks.push({ name: 'R', type: 'DB', number: 1, retain: true, vars: [{ name: 'A', type: 'Int', start: '7' }] });
  p.blocks.push({ name: 'N', type: 'DB', number: 2, vars: [{ name: 'A', type: 'Int', start: '9' }] });
  p.blocks[0].networks = [];
  const r = E.compileProject(p); assert.ok(r.ok, JSON.stringify(r.errors));
  assert.strictEqual(r.minFirmware, '0.2.6');
  const h = E.readImageHeader(r.image);
  assert.deepStrictEqual(h.retain.map((x) => [x.area, x.len]), [[2, 2], [6, r.dbs.get('r').size]]);
  assert.strictEqual(h.retainSig, r.retain.sig);
  assert.strictEqual(h.retainSaveS, 10);
  const vm = new E.VM(); vm.load(r.image);
  const ra = r.dbs.get('r').vars.get('a').abs, na = r.dbs.get('n').vars.get('a').abs;
  vm.mem[2][1] = 11; vm.mem[2][5] = 22; vm.mem[6][ra + 1] = 33; vm.mem[6][na + 1] = 44;
  assert.ok(vm.powerCycle());
  assert.strictEqual(vm.mem[2][1], 11, 'MB1 remanens'); assert.strictEqual(vm.mem[2][5], 0, 'MB5 nem');
  assert.strictEqual(vm.mem[6][ra + 1], 33, 'remanens DB megmarad'); assert.strictEqual(vm.mem[6][na + 1], 9, 'a többi DB kezdőértékre áll');
  // más elrendezés → más aláírás
  p.blocks[1].vars.push({ name: 'B', type: 'Int' });
  const r2 = E.compileProject(p); assert.notStrictEqual(r2.retain.sig, r.retain.sig);
  const vm2 = new E.VM(); vm2.load(r2.image);
  assert.strictEqual(vm2.retainRestore(vm.retainSnapshot()), false);
  // remanens nélküli kép: nincs függelék
  const q = E.createProject(); q.device.pins = []; q.tags = []; q.blocks[0].networks = [];
  const rq = E.compileProject(q); assert.strictEqual(E.readImageHeader(rq.image).retain.length, 0); assert.strictEqual(rq.minFirmware, '0.2.0');
});
test('tápkimaradás-érzékelő láb: cím nélkül, legfeljebb egy', () => {
  const p = E.createProject(); p.tags = []; p.blocks[0].networks = [];
  p.device.pins = [{ kind: 'PFAIL', gpio: 4, invert: true, pullup: true }];
  let r = E.compileProject(p); assert.ok(r.ok, JSON.stringify(r.errors));
  assert.strictEqual(r.image[48], 5); assert.strictEqual(r.minFirmware, '0.2.6');
  p.device.pins.push({ kind: 'PFAIL', gpio: 5 });
  r = E.compileProject(p); assert.ok(!r.ok);
});

test('C6 alapkiosztás: 9 DI + 6 DO (BOOT nélkül); régi kiosztások jelentéstartó átállítása, címek átírása', () => {
  const p = E.createProject();
  const prof = E.PROFILES['esp32c6-supermini'];
  const di = p.device.pins.filter((x) => x.kind === 'DI'), dout = p.device.pins.filter((x) => x.kind === 'DO');
  assert.strictEqual(di.length, 9); assert.strictEqual(dout.length, 6);
  assert.deepStrictEqual(di.map((x) => x.gpio), [18, 19, 20, 14, 17, 0, 6, 7, 21]);
  assert.deepStrictEqual(di.map((x) => x.addr), ['%I0.0', '%I0.1', '%I0.2', '%I0.3', '%I0.4', '%I0.5', '%I0.6', '%I0.7', '%I1.0']);
  assert.deepStrictEqual(dout.map((x) => x.gpio), [15, 1, 2, 3, 4, 5]);
  assert.ok(!p.device.pins.some((x) => +x.gpio === 9), 'GPIO9 (BOOT) nincs a kiosztásban');
  const r = E.compileProject(p); assert.ok(r.ok, JSON.stringify(r.errors));
  // 0.2.7-es (10 DI) projekt: változatlan marad, a címek jelentése nem változik
  const v027 = E.createProject(); v027.device.pins = E.cloneTree(prof.legacyTarget);
  E.normalizeProject(v027);
  assert.strictEqual(v027.device.pins.filter((x) => x.kind === 'DI').length, 10); assert.ok(!v027.pinsMigrated);
  // 0.2.2–0.2.6-os (7 DI + 8 DO) projekt, ami nem használja a megszűnő Q0.6/Q0.7-et → a 0.2.7-es kiosztásra (nem az újraszámozottra!)
  const old = E.createProject();
  old.device.pins = [9, 18, 19, 20, 14, 17, 0].map((g, i) => ({ addr: '%I0.' + i, kind: 'DI', gpio: g, invert: true, pullup: true })).concat(
    [15, 1, 2, 3, 4, 5, 6, 7].map((g, i) => ({ addr: '%Q0.' + i, kind: 'DO', gpio: g })), [{ addr: '', kind: 'STATUS', gpio: 8 }]);
  E.normalizeProject(old);
  assert.ok(old.pinsMigrated);
  assert.strictEqual(old.device.pins.find((x) => x.addr === '%I0.1').gpio, 18, 'a régi %I0.1 továbbra is GPIO18');
  // „Alapértelmezett kiosztás” a 0.2.7-es projekten: címek a lábakat követik, a megszűnő BOOT-cím kiürül
  v027.blocks[0].networks.push(E.newNetwork([{ t: 'C', k: 'NO', op: '%I0.2' }, { t: 'C', k: 'NO', op: 'I0.0' }, { t: 'O', k: '=', op: '%Q0.3' }]));
  v027.watch[0].rows.push({ op: '%I1.1', fmt: 'Bool' });
  const m = E.pinRemap(v027, prof.pins);
  assert.strictEqual(m.changes, 9); assert.deepStrictEqual(m.gone, ['%I0.0']); assert.deepStrictEqual(m.used.gone, ['%I0.0']);
  E.applyPinRemap(v027, m.map); v027.device.pins = E.cloneTree(prof.pins);
  const tag = (n) => v027.tags.find((t) => t.name === n).addr;
  assert.strictEqual(tag('Start'), '', 'a BOOT-ra kötött Start címe kiürül'); assert.strictEqual(tag('Stop'), '%I0.0', 'Stop (GPIO18) → %I0.0');
  assert.deepStrictEqual(v027.blocks[0].networks[2].root.items.map((x) => x.op), ['%I0.1', '', '%Q0.3']);
  assert.strictEqual(v027.watch[0].rows[v027.watch[0].rows.length - 1].op, '%I1.0');
  assert.ok(!E.compileProject(v027).ok, 'a kiürült címeket a fordító jelzi');
});
test('ADS1115 külső analóg bemenet: AIX1 függelék, I2C lábütközés, minFirmware', () => {
  const p = E.createProject(); p.tags = []; p.blocks[0].networks = [];
  p.device.pins.push({ addr: '%IW10', kind: 'AIX', ads: 0x48, ch: 2, gain: 101.5, offsetMv: -20 });
  let r = E.compileProject(p); assert.ok(r.ok, JSON.stringify(r.errors));
  assert.strictEqual(r.minFirmware, '0.2.7');
  const h = E.readImageHeader(r.image);
  assert.deepStrictEqual(h.i2c, { sda: 22, scl: 23 });
  assert.deepStrictEqual(h.aix, [{ ibyte: 10, ads: 0x48, ch: 2, mode: 1, gain: 10150, off: -20 }]);
  // remanens + AIX együtt
  p.device.retainM = 2; r = E.compileProject(p); assert.ok(r.ok);
  const h2 = E.readImageHeader(r.image); assert.strictEqual(h2.retain.length, 1); assert.strictEqual(h2.aix.length, 1);
  // I2C láb ütközik egy DI-vel
  p.device.i2c = { sda: 21, scl: 23 }; r = E.compileProject(p); assert.ok(!r.ok && /SDA/.test(r.errors[0].msg));
  // ugyanaz a csatorna kétszer
  p.device.i2c = undefined; p.device.pins.push({ addr: '%IW12', kind: 'AIX', ads: 0x48, ch: 2 }); r = E.compileProject(p); assert.ok(!r.ok);
});

test('HMI: fordítás, változótábla, hibák', () => {
  const p = E.createProject();
  p.tags = [{ name: 'Start', type: 'Bool', addr: '%M10.0' }, { name: 'Motor', type: 'Bool', addr: '%Q0.0' }, { name: 'Szint', type: 'Int', addr: '%MW20' }];
  p.blocks.push({ id: 'db1', type: 'DB', name: 'Beall', number: 1, vars: [{ name: 'Hofok', type: 'Real', init: 0 }] });
  E.normalizeProject(p);
  assert.strictEqual(p.hmi, null, 'a HMI opcionális: alapból nincs');
  assert.ok(E.compileHmi(p, E.compileProject(p)).ok);
  p.hmi = {}; E.normalizeProject(p);
  assert.ok(!E.hmiHasContent(p));
  const sc = p.hmi.screens[0];
  sc.objects = [
    { id: 'a', type: 'button', x: 0, y: 0, w: 100, h: 40, tag: '"Start"', mode: 'push' },
    { id: 'b', type: 'lamp', x: 0, y: 50, w: 40, h: 40, tag: '"Motor"' },
    { id: 'c', type: 'input', x: 0, y: 100, w: 100, h: 40, tag: '"Beall".Hofok' },
    { id: 'd', type: 'value', x: 0, y: 150, w: 100, h: 40, tag: '"Szint"' },
    { id: 'e', type: 'lamp', x: 0, y: 200, w: 40, h: 40, tag: '"Start"' },
  ];
  let rc = E.compileProject(p), h = E.compileHmi(p, rc);
  assert.ok(h.ok, JSON.stringify(h.errors));
  assert.strictEqual(h.tags.length, 4, 'azonos változó egyszer szerepel');
  const bin = h.tagsBin;
  assert.strictEqual(String.fromCharCode(bin[0], bin[1], bin[2], bin[3]), 'HTG1');
  const m = JSON.parse(h.json);
  assert.strictEqual(m.screens[0].objects[0].tag, m.screens[0].objects[4].tag);
  const w = h.tags.filter((t) => t.w).map((t) => t.name).sort();
  assert.deepStrictEqual(w, ['"Beall".Hofok', '"Start"']);
  // kimenetre nem írhat, Bool-lámpa Int-re nem köthető, hiányzó változó
  sc.objects.push({ id: 'f', type: 'button', x: 0, y: 250, w: 100, h: 40, tag: '"Motor"', mode: 'toggle' });
  sc.objects.push({ id: 'g', type: 'lamp', x: 0, y: 300, w: 40, h: 40, tag: '"Szint"' });
  sc.objects.push({ id: 'i', type: 'value', x: 0, y: 350, w: 40, h: 40, tag: '"Nincs"' });
  rc = E.compileProject(p); h = E.compileHmi(p, rc);
  assert.ok(!h.ok); assert.strictEqual(h.errors.length, 3, JSON.stringify(h.errors));
  assert.ok(h.errors.every((e) => e.where === 'hmi' && e.screen === sc.id));
  // régi projekt (hmi nélkül) betöltése: nincs HMI
  const old = JSON.parse(JSON.stringify(p)); delete old.hmi; E.normalizeProject(old);
  assert.strictEqual(old.hmi, null);
});
test('Projekt több eszközzel (v2): átalakítás, új PLC, ellenőrzés, katalógus', () => {
  // v1 (0.3.0) projekt üres alap-HMI-vel → v2, HMI nélkül
  const v1 = E.createProject(); v1.hmi = { size: '800x480', screens: [{ id: 'x', name: 'Főképernyő', objects: [] }] };
  let sol = E.normalizeSolution(JSON.parse(JSON.stringify(v1)));
  assert.ok(E.isSolution(sol) && sol.version === 2 && sol.devices.length === 1 && sol.converted);
  assert.strictEqual(sol.devices[0].hmi, null); assert.strictEqual(sol.devices[0].device.name, 'PLC_1');
  assert.strictEqual(sol.devices[0].device.host, 'taltos-plc-1');
  // tartalommal bíró HMI megmarad és nevet kap
  v1.hmi.screens[0].objects = [{ id: 'o', type: 'text', x: 0, y: 0, w: 10, h: 10, text: 'x' }];
  sol = E.normalizeSolution(JSON.parse(JSON.stringify(v1)));
  assert.strictEqual(sol.devices[0].hmi.name, 'HMI_1');
  // v2 újratöltése változatlan szerkezetű
  const again = E.normalizeSolution(JSON.parse(JSON.stringify(sol)));
  assert.strictEqual(again.devices[0].id, sol.devices[0].id); assert.strictEqual(again.devices[0].hmi.screens[0].objects.length, 1);
  // új, üres PLC
  const name = E.uniqueDeviceName(sol, 'PLC'); assert.strictEqual(name, 'PLC_2');
  const p2 = E.createPlc('esp32-devkit', name); sol.devices.push(p2); E.normalizeSolution(sol);
  assert.ok(E.compileProject(p2).ok); assert.strictEqual(p2.tags.length, 0); assert.strictEqual(p2.device.host, 'taltos-plc-2');
  assert.deepStrictEqual(E.checkSolution(sol), []);
  p2.device.host = 'taltos-plc-1'; p2.hmi = null;
  assert.strictEqual(E.checkSolution(sol).length, 1);
  p2.device.host = 'x'; p2.device.name = 'plc_1';
  assert.ok(/azonos/.test(E.checkSolution(sol)[0].msg));
  // katalógus: minden PLC-tételhez van profil, és mindnek vannak korlátai
  for (const c of E.DEVICE_CATALOG.plc) { assert.ok(E.PROFILES[c.profile], c.key); assert.ok(c.limits.length && c.specs.length); }
  assert.strictEqual(E.hostNameFor('Szivattyú PLC'), 'taltos-szivattyu-plc');
});
test('HMI: felhasználók és hálózati beállítás kódolása', () => {
  const u = E.encodeUsers([{ name: 'kezelo', saltHex: '00'.repeat(16), hashHex: 'ab'.repeat(32), role: 2 }]);
  assert.strictEqual(String.fromCharCode(u[0], u[1], u[2], u[3]), 'TUS1');
  assert.strictEqual(u[4], 1); assert.strictEqual(u.length, 5 + 65);
  assert.throws(() => E.encodeUsers([{ name: '', saltHex: '00'.repeat(16), hashHex: 'ab'.repeat(32), role: 2 }]));
  assert.throws(() => E.encodeUsers([{ name: 'kezelő', saltHex: '00'.repeat(16), hashHex: 'ab'.repeat(32), role: 2 }]));
  assert.throws(() => E.encodeUsers([{ name: 'a', saltHex: '00'.repeat(16), hashHex: 'ab'.repeat(32), role: 2 }, { name: 'a', saltHex: '00'.repeat(16), hashHex: 'ab'.repeat(32), role: 1 }]));
  const c = E.encodeNetCfg({ wifi: true, apFallback: true, ssid: 'Tanya', pass: 'titok123', host: 'taltos-ol', apPass: 'apjelszo1' });
  assert.strictEqual(c.length, 197); assert.strictEqual(c[0], 3);
  assert.throws(() => E.encodeNetCfg({ ssid: 'x'.repeat(33) }));
  // WiFi-módok → jelzők; a „csak saját hálózat” a 0.3.0-s firmware-nek is érthető (SSID nélkül + tartalék = azonnal AP)
  const fl = (m, o) => E.encodeNetCfg(E.netCfgFromMode(m, Object.assign({ ssid: 'Tanya', host: 'plc', apPass: 'apjelszo1' }, o)));
  assert.strictEqual(fl('off')[0], 0); assert.strictEqual(String.fromCharCode(...fl('off').slice(1, 6)), 'Tanya', 'kikapcsolva is megmarad a hálózat neve (és vele a jelszó)');
  assert.strictEqual(fl('sta')[0], 1); assert.strictEqual(fl('sta', { apFallback: true })[0], 1, 'nincs 30 s-os tartalék');
  assert.strictEqual(fl('ap')[0], 1 | 2 | 16); assert.strictEqual(fl('ap')[1], 0, 'saját hálózatnál nincs SSID');
  assert.strictEqual(fl('both')[0], 1 | 16); assert.strictEqual(String.fromCharCode(...fl('both').slice(1, 6)), 'Tanya');
  for (const m of ['off', 'sta', 'ap', 'both']) {
    const b = fl(m); const ni = { wifi: !!(b[0] & 1), apFallback: !!(b[0] & 2), apAlways: !!(b[0] & 16), ssid: b[1] ? 'Tanya' : '' };
    assert.strictEqual(E.wifiModeOf(ni), m, 'oda-vissza: ' + m);
  }
  assert.strictEqual(E.wifiModeOf({ wifi: true, apFallback: true, apAlways: false, ssid: '' }), 'ap', '0.3.0-s firmware „csak AP” beállítása');
});
test('Modbus RTU: fordítás, ütközések, függelék', () => {
  const mk = (items, extra) => { const p = E.createProject(); p.device.modbus = Object.assign(E.modbusDefaults(p.device.profile), { enabled: true, items }, extra || {}); return p; };
  // az alap C6-kiosztásban a GPIO6/7 bemenet → ütközés
  let r = E.compileProject(mk([{ slave: 1, fc: 4, reg: 1, qty: 2, addr: '%IW20', status: '%IB40' }]));
  assert.ok(r.errors.some((e) => /Modbus TX: a GPIO6 már/.test(e.msg)), 'TX-ütközés');
  const free = (p) => { p.device.pins = p.device.pins.filter((x) => +x.gpio !== 6 && +x.gpio !== 7); return p; };
  r = E.compileProject(free(mk([{ slave: 1, fc: 4, reg: 1, qty: 2, addr: '%IW20', status: '%IB40' }])));
  assert.ok(r.ok, JSON.stringify(r.errors)); assert.strictEqual(r.minFirmware, '0.3.9');
  const h = E.readImageHeader(r.image);
  assert.deepStrictEqual(h.modbus.items[0], { slave: 1, fc: 4, reg: 1, qty: 2, off: 20, st: 40, per: 1000 });
  assert.strictEqual(h.modbus.de, 0xFF, 'alapból nincs DE (automatikus irányváltású modul)');
  // DE láb + ütközés a GPIO21 bemenettel
  r = E.compileProject(free(mk([{ slave: 1, fc: 4, reg: 1, qty: 2, addr: '%IW20' }], { de: 21 })));
  assert.ok(r.errors.some((e) => /Modbus DE: a GPIO21 már/.test(e.msg)));
  // I-terület átfedés: a bemenetek bájtja (%IB0), egymás közt, állapotbájt
  r = E.compileProject(free(mk([{ slave: 1, fc: 4, reg: 1, qty: 1, addr: '%IW0' }])));
  assert.ok(r.errors.some((e) => /%IB0 bájtot már használja/.test(e.msg)));
  r = E.compileProject(free(mk([{ slave: 1, fc: 4, reg: 1, qty: 2, addr: '%IW20' }, { slave: 2, fc: 3, reg: 0, qty: 1, addr: '%IW22' }])));
  assert.ok(r.errors.some((e) => e.index === 1 && /%IB22/.test(e.msg)));
  r = E.compileProject(free(mk([{ slave: 1, fc: 4, reg: 1, qty: 2, addr: '%IW20', status: '%IB21' }])));
  assert.ok(r.errors.some((e) => /állapotbájt/.test(e.msg)));
  // írás: %QW kell, olvasás: %IW kell; határok
  r = E.compileProject(free(mk([{ slave: 1, fc: 6, reg: 1, addr: '%IW20' }])));
  assert.ok(r.errors.some((e) => /%QW10/.test(e.msg)));
  r = E.compileProject(free(mk([{ slave: 0, fc: 4, reg: 1, addr: '%IW20' }])));
  assert.ok(r.errors.some((e) => /slave-cím/.test(e.msg)));
  r = E.compileProject(free(mk([{ slave: 1, fc: 4, reg: 1, qty: 30, addr: '%IW20' }])));
  assert.ok(r.errors.some((e) => /nem fér el/.test(e.msg)));
  // kikapcsolva: nincs függelék, régi firmware is jó
  const off = free(mk([{ slave: 1, fc: 4, reg: 1, qty: 2, addr: '%IW20' }])); off.device.modbus.enabled = false;
  r = E.compileProject(off); assert.ok(r.ok); assert.ok(!E.readImageHeader(r.image).modbus); assert.notStrictEqual(r.minFirmware, '0.3.9');
  assert.strictEqual(E.mbStatusText(0x82), 'Modbus-kivétel 2 (érvénytelen regisztercím)');
});
test('Táltos IO-N (Arduino Nano/Uno távoli I/O): leíró, bitenkénti változók, Modbus-tételek', () => {
  const N = E.BUILTIN_TDD.find((x) => x.id === 'taltos-io-n');
  const v = E.validateTdd(N); assert.ok(v.ok, v.errors.join(' | '));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(v.tdd.points)), JSON.parse(JSON.stringify(N.points)), 'a beépített leíró már kiegészített alakú (szorzó, egység)');
  assert.deepStrictEqual(E.tddIoSize(N), { iBytes: 8, qBytes: 2, requests: 2 });
  const sol = E.createSolution('T'); const plc = E.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
  const d = E.createFieldDevice(sol, N); d.master = plc.id; sol.devices.push(d); E.assignFieldAddrs(sol, plc, d);
  assert.strictEqual(d.name, 'IO_N_1'); assert.strictEqual(d.periodMs, 100);
  assert.deepStrictEqual([d.iAddr, d.qAddr, d.statusAddr, d.scaleAddr], ['%IW20', '%QW10', '%IB40', ''], 'nincs skálázott érték');
  const tg = E.fieldDeviceTags(sol, d), by = (n) => tg.find((t) => t.name === n);
  assert.strictEqual(by('IO_N_1_DI0').addr, '%I20.0'); assert.strictEqual(by('IO_N_1_DI7').addr, '%I20.7'); assert.strictEqual(by('IO_N_1_DI0').type, 'Bool');
  assert.strictEqual(by('IO_N_1_DQ0').addr, '%Q10.0'); assert.strictEqual(by('IO_N_1_DQ7').addr, '%Q10.7');
  assert.strictEqual(by('IO_N_1_DI').addr, '%IW20'); assert.strictEqual(by('IO_N_1_AI0').addr, '%IW22'); assert.strictEqual(by('IO_N_1_Modulallapot').addr, '%IW26');
  assert.ok(tg.indexOf(by('IO_N_1_DI')) < tg.indexOf(by('IO_N_1_DI0')), 'a szó után jönnek a bitjei');
  plc.tags.push(...tg);
  plc.blocks[0].networks = [E.newNetwork([{ t: 'C', k: 'NO', op: '"IO_N_1_DI0"' }, { t: 'O', k: '=', op: '"IO_N_1_DQ0"' }])];
  const ctx = E.plcContext(sol, plc);
  assert.deepStrictEqual(ctx.fieldItems.map((x) => [x.slave, x.fc, x.reg, x.qty, x.addr, x.status, x.periodMs]), [[1, 4, 0, 4, '%IW20', '%IB40', 100], [1, 6, 0, 1, '%QW10', '%IB41', 100]]);
  const r = E.compileProject(plc, ctx); assert.ok(r.ok, JSON.stringify(r.errors));
  // a ciklus: távoli DI0 → távoli DQ0 (a Modbus-bájtok a folyamattükörben)
  const vm = new E.VM(); vm.load(r.image);
  vm.mem[E.AREA.I][20] = 0x01; assert.ok(vm.scan(0)); assert.strictEqual(vm.mem[E.AREA.Q][10] & 1, 1, '%I20.0 → %Q10.0');
  vm.mem[E.AREA.I][20] = 0; assert.ok(vm.scan(10)); assert.strictEqual(vm.mem[E.AREA.Q][10] & 1, 0);
  // XY-MD02-vel egy buszon: más slave-cím kell
  const x = E.createFieldDevice(sol, E.BUILTIN_TDD[0]); x.master = plc.id; sol.devices.push(x); E.assignFieldAddrs(sol, plc, x);
  assert.ok(E.plcContext(sol, plc).fieldErrors.some((e) => /slave-címet már/.test(e.msg)), 'mindkettő gyárilag 1-es');
  x.slave = 2; assert.ok(!E.plcContext(sol, plc).fieldErrors.length);
  assert.ok(!E.usedIoBytes(sol, plc, null).I.has(28) || x.iAddr !== '%IW20', 'nem fed át');
  // a bitnevek ellenőrzése
  const bad = JSON.parse(JSON.stringify(N)); bad.id = 'teszt.io'; bad.points[1].bits = ['X']; bad.points[0].bits[1] = 'AI0'; bad.points[0].bits[2] = '1rossz';
  const rb = E.validateTdd(bad);
  assert.ok(rb.errors.some((e) => /csak Word/.test(e)) && rb.errors.some((e) => /kétszer/.test(e)) && rb.errors.some((e) => /betűvel/.test(e)), rb.errors.join(' | '));
});
test('Eszközleírók (.tdd) és terepi eszközök a hálózaton', () => {
  const X = E.BUILTIN_TDD[0];
  assert.ok(E.validateTdd(X).ok, 'a beépített XY-MD02 leíró érvényes');
  assert.strictEqual(E.modbusFrameHex(1, 4, 1, 2), '01 04 00 01 00 02 20 0B', 'az adatlap mintakerete');
  assert.strictEqual(E.modbusFrameHex(1, 3, 0x0101, 1), '01 03 01 01 00 01 D4 36');
  // hibás leírók
  assert.ok(!E.validateTdd('{').ok); assert.ok(!E.validateTdd({ format: 'x' }).ok);
  const bad = JSON.parse(JSON.stringify(X)); bad.id = 'Rossz Azon'; bad.points.push({ name: 'Homerseklet', fc: 6, reg: 3, type: 'Real' });
  const rb = E.validateTdd(bad);
  assert.ok(rb.errors.some((e) => /Azonosító/.test(e)) && rb.errors.some((e) => /kétszer/.test(e)) && rb.errors.some((e) => /egy regisztert/.test(e)), rb.errors.join(' | '));
  // kérések csoportosítása: folytonos regiszterek egyben, típushossz szerint; írás külön
  const t = E.validateTdd({ format: 'taltosplc-device', id: 'teszt.x', model: 'X', points: [
    { name: 'A', fc: 4, reg: 0, type: 'Int' }, { name: 'B', fc: 4, reg: 1, type: 'Real' }, { name: 'C', fc: 4, reg: 10, type: 'Int' },
    { name: 'D', fc: 3, reg: 11, type: 'Word' }, { name: 'E', fc: 6, reg: 20, type: 'Int' }] }).tdd;
  const rq = E.tddRequests(t);
  assert.deepStrictEqual(rq.map((r) => [r.fc, r.reg, r.qty, r.off, !!r.write]), [[4, 0, 3, 0, false], [4, 10, 1, 6, false], [3, 11, 1, 8, false], [6, 20, 1, 0, true]]);
  assert.deepStrictEqual(E.tddIoSize(t), { iBytes: 10, qBytes: 2, requests: 4 });
  // projekt: PLC + két XY-MD02 a buszon
  const sol = E.createSolution('T'); const plc = E.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
  assert.ok(!plc.device.pins.some((x) => +x.gpio === 6 || +x.gpio === 7) && plc.device.pins.some((x) => +x.gpio === 21), 'C6C: GPIO6/7 az RS485-é, a GPIO21 bemenet marad');
  assert.deepStrictEqual(plc.device.pins.filter((x) => x.kind === 'DI').map((x) => x.addr + '=' + x.gpio).join(' '),
    '%I0.0=17 %I0.1=0 %I0.2=21 %I0.3=20 %I0.4=19 %I0.5=18 %I0.6=14', 'C6C: a nyák (v1.1) szerinti bemeneti sorrend');
  assert.ok(!E.pinsOutdated(plc.device), 'C6C: az új alapkiosztás nem elavult');
  { // régi (0.6.8-as) C6C-sorrend: felismerjük, de magától nem írjuk át; a pinRemap a lábakhoz igazítja a címeket
    const old = E.createSolution('O'); const q = E.createPlc('taltos-c6c', 'PLC_1'); old.devices.push(q);
    const di = q.device.pins.filter((x) => x.kind === 'DI').sort((a, b) => a.addr.localeCompare(b.addr));
    [14, 18, 19, 20, 21, 0, 17].forEach((g, i) => { di[i].gpio = g; });
    const n = E.normalizeSolution(JSON.parse(JSON.stringify(old))); const q2 = E.plcsOf(n)[0];
    assert.ok(E.pinsOutdated(q2.device), 'C6C: a régi bemeneti sorrend felismerve');
    assert.strictEqual(q2.device.pins.find((x) => x.addr === '%I0.0').gpio, 14, 'C6C: a régi projekt kiosztása betöltéskor nem változik');
    const r = E.pinRemap(q2, E.catalogPins(E.catalogPlc('taltos-c6c')));
    assert.strictEqual(r.map['%I0.0'], '%I0.6', 'C6C: címek átírásakor a GPIO14 (régi %I0.0) az új %I0.6');
    const c6 = E.createPlc('esp32c6-supermini', 'P'); assert.ok(!E.pinsOutdated(c6.device), 'C6: nincs régi sorrend');
  }
  assert.ok(!plc.device.pins.some((x) => x.kind === 'PFAIL'), 'C6C: a tápkimaradás-érzékelő opcionális, alapból nincs a kiosztásban');
  { const pf = E.pfailPinOf(plc.device); assert.ok(pf && pf.kind === 'PFAIL' && +pf.gpio === 16 && !pf.invert && !pf.pullup, 'C6C: bekapcsolható PFAIL a GPIO16-on, invertálás és felhúzó nélkül'); }
  assert.ok(!plc.device.pins.some((x) => +x.gpio === 16), 'C6C: a GPIO16 szabad a bekapcsoláshoz');
  for (const k of ['taltos-s3', 'taltos-s3c']) { const q = E.createPlc(k, 'S'); assert.ok(!q.device.pins.some((x) => x.kind === 'PFAIL') && E.pfailPinOf(q.device) && !q.device.pins.some((x) => +x.gpio === +E.pfailPinOf(q.device).gpio), k + ': PFAIL opcionális, a lába szabad'); }
  assert.strictEqual(E.pfailPinOf(E.createPlc('esp32c6-supermini', 'X').device), null, 'C6: nincs hordozólapos tápfigyelő');
  assert.strictEqual(plc.device.pins.filter((x) => x.kind === 'DO').length, 6);
  // Skálázás (0.5.4): a leíró szorzójával alapból be, a valós érték Real a %MD-ben, a nyers „_Nyers” néven
  {
    const s2 = E.createSolution('S'); const p2 = E.createPlc('taltos-c6c', 'P'); s2.devices.push(p2);
    p2.tags.push({ name: 'Foglalt', type: 'DInt', addr: '%MD0' });
    const f = E.createFieldDevice(s2, X); f.master = p2.id; s2.devices.push(f); E.assignFieldAddrs(s2, p2, f);
    assert.strictEqual(f.scaleAddr, '%MD4', 'az első szabad hely: a foglalt MD0 után');
    const tg = E.fieldDeviceTags(s2, f);
    assert.deepStrictEqual(tg.map((t) => t.name + ':' + t.type + '@' + t.addr).slice(0, 4), ['XY_MD02_1_Homerseklet:Real@%MD4', 'XY_MD02_1_Homerseklet_Nyers:Int@%IW20', 'XY_MD02_1_Paratartalom:Real@%MD8', 'XY_MD02_1_Paratartalom_Nyers:Int@%IW22']);
    p2.tags.push(...tg, { name: 'Masolat', type: 'Real', addr: '%MD200' });
    p2.blocks[0].networks = [E.newNetwork([{ t: 'B', k: 'MOVE', dt: 'Real', pins: { IN: '"XY_MD02_1_Homerseklet"', OUT1: '"Masolat"' } }])];
    const r2 = E.compileProject(p2, E.plcContext(s2, p2)); assert.ok(r2.ok, JSON.stringify(r2.errors));
    const vm = new E.VM(); vm.load(r2.image);
    const sym = r2.symbols, put = (n, v) => { const o = E.parseOperand(n, sym); vm.wrVal({ area: o.area, off: o.offset, bit: o.bit, type: o.type }, v, o.type); }, get = (n) => E.readOperandValue(vm.mem, E.parseOperand(n, sym));
    put('%IW20', -205); put('%IW22', 452); assert.ok(vm.scan(0));
    assert.strictEqual(get('"XY_MD02_1_Homerseklet"'), Math.fround(Math.fround(-205) * Math.fround(0.1)));
    assert.ok(Math.abs(get('"Masolat"') + 20.5) < 1e-5 && Math.abs(get('"XY_MD02_1_Paratartalom"') - 45.2) < 1e-5, 'a program már a valós értéket kapja (ugyanabban a ciklusban)');
    f.scaling = { Homerseklet: { on: true, mul: 0.5, off: -10 }, Paratartalom: { on: false } };
    const c3 = E.plcContext(s2, p2); assert.deepStrictEqual(c3.fieldScale.map((x) => [x.raw, x.out, x.mul, x.off]), [['%IW20', '%MD4', 0.5, -10]]);
    // automatikus címzés (0.5.5): ütközéskor (új változó, program, remanens terület) magától új helyre kerül
    assert.ok(E.scaleAreaFree(s2, p2, f) && !E.autoScaleAddrs(s2, p2).length, 'szabad helyen marad');
    p2.tags.push({ name: 'Uj', type: 'Int', addr: '%MW4' });
    assert.ok(E.plcContext(s2, p2).fieldErrors.some((e) => /"Uj"/.test(e.msg)), 'ütközés jelezve');
    let ch = E.autoScaleAddrs(s2, p2); assert.deepStrictEqual(ch.map((c) => [c.from, c.to]), [['%MD4', '%MD8']]);
    p2.blocks[0].networks.push(E.newNetwork([{ t: 'B', k: 'MOVE', dt: 'Int', pins: { IN: '5', OUT1: '%MW8' } }]));
    assert.ok(E.plcContext(s2, p2).fieldErrors.some((e) => /%MB8/.test(e.msg)), 'program általi ütközés jelezve');
    ch = E.autoScaleAddrs(s2, p2); assert.strictEqual(f.scaleAddr, '%MD12', 'a program %MW8-a után');
    p2.device.retainM = 20; E.autoScaleAddrs(s2, p2); assert.strictEqual(f.scaleAddr, '%MD20', 'a remanens terület (MB0–MB19) után');
    p2.device.clockMem = { enabled: true, byte: 21 }; E.autoScaleAddrs(s2, p2); assert.strictEqual(f.scaleAddr, '%MD24', 'az órajel-bájt kikerülve');
    // általános automatikus címzés: I/O-cím ütközés (kézi Modbus-tétel) és rendszerbájt-ütközés (saját változó)
    p2.device.modbus.enabled = true; p2.device.modbus.items = [{ slave: 9, fc: 3, reg: 0, qty: 2, addr: '%IW20', status: '%IB40' }];
    p2.device.sysMem = { enabled: true, byte: 1 }; E.setSysTagsOf(p2, 'sys', 1);
    p2.tags.push({ name: 'Ütköző', type: 'Byte', addr: '%MB1' });
    // 0.6.3: alapból kézi I/Q – az ütköző I-cím marad (a fordító jelzi), csak a (nem rögzített) állapotbájt mozdul
    const snapF = JSON.stringify(f), snapP = JSON.stringify(p2);
    const am = E.autoAddrs(s2, p2);
    assert.ok(f.iAddr === '%IW20' && f.statusAddr === '%IB41', 'kézi I-cím marad, állapot arrébb: ' + f.iAddr + ' ' + f.statusAddr);
    assert.ok(am.some((c) => c.kind === 'io' && c.to === '%IW20, %IB41'));
    Object.assign(f, JSON.parse(snapF)); Object.assign(p2, JSON.parse(snapP));
    f.autoAddr = true;
    const aa = E.autoAddrs(s2, p2);
    assert.deepStrictEqual(aa.map((c) => c.kind).sort(), ['io', 'sys'], JSON.stringify(aa.map((c) => [c.kind, c.from, c.to])));
    assert.ok(f.iAddr === '%IW24' && f.statusAddr === '%IB41', 'a terepi eszköz a kézi tétel mögé került: ' + f.iAddr + ' ' + f.statusAddr);
    assert.ok(p2.device.sysMem.byte !== 1 && p2.tags.find((t) => t.name === 'FirstScan').addr === `%M${p2.device.sysMem.byte}.0`, 'a rendszerbájt és a FirstScan együtt mozdult');
    assert.ok(!E.autoAddrs(s2, p2).length, 'második futásra nincs több változás');
    // „Fix cím” (0.5.6): a rögzített rendszerbájtot és a fix címes terepi eszközt nem mozdítja
    p2.device.sysMem.fixed = true; p2.tags.push({ name: 'Ütköző2', type: 'Byte', addr: `%MB${p2.device.sysMem.byte}` });
    f.autoAddr = false; f.statusFix = true; p2.device.modbus.items.push({ slave: 8, fc: 3, reg: 0, qty: 2, addr: '%IW24', status: '%IB41' });
    assert.ok(!E.autoAddrs(s2, p2).length, 'fix címek: nincs áthelyezés');
    assert.ok(f.iAddr === '%IW24', 'a fix címes eszköz maradt');
    delete p2.device.sysMem.fixed; delete f.statusFix; p2.device.modbus.items.pop(); p2.tags = p2.tags.filter((t) => t.name !== 'Ütköző2');
    p2.device.modbus.enabled = false; p2.device.sysMem.enabled = false;
    f.scaleAddr = '%MW50'; assert.ok(E.plcContext(s2, p2).fieldErrors.some((e) => /%MD-cím/.test(e.msg)));
    f.scaleAddr = ''; assert.ok(E.plcContext(s2, p2).fieldErrors.some((e) => e.warn && /nincs címe/.test(e.msg)), 'cím nélkül: figyelmeztetés, nem hiba'); E.autoScaleAddrs(s2, p2); assert.strictEqual(f.scaleAddr, '%MD24', 'régi projekt: magától kap címet');
    f.scaling = { Homerseklet: { on: false }, Paratartalom: { on: false } }; assert.ok(!E.plcContext(s2, p2).fieldErrors.length && !E.plcContext(s2, p2).fieldScale.length);
  }
  const d1 = E.createFieldDevice(sol, X); d1.master = plc.id; sol.devices.push(d1); E.assignFieldAddrs(sol, plc, d1);
  const d2 = E.createFieldDevice(sol, X); d2.master = plc.id; sol.devices.push(d2); E.assignFieldAddrs(sol, plc, d2);
  assert.deepStrictEqual([d1.iAddr, d1.statusAddr, d2.iAddr, d2.statusAddr], ['%IW20', '%IB40', '%IW24', '%IB41']);
  assert.ok(d1.name !== d2.name);
  let ctx = E.plcContext(sol, plc);
  assert.ok(ctx.fieldErrors.some((e) => /slave-címet már/.test(e.msg)), 'azonos slave-cím');
  assert.ok(!E.compileProject(plc, ctx).ok);
  d2.slave = 2; ctx = E.plcContext(sol, plc);
  let r = E.compileProject(plc, ctx);
  assert.ok(r.ok, JSON.stringify(r.errors)); assert.strictEqual(r.minFirmware, '0.8.0');
  assert.deepStrictEqual(E.readImageHeader(r.image).modbus.items.map((x) => [x.slave, x.off, x.st]), [[1, 20, 40], [2, 24, 41]]);
  // a busz sebessége, amit az eszköz nem tud → hiba
  plc.device.modbus = Object.assign(E.modbusDefaults(plc.device.profile), { baud: 4800 });
  assert.ok(E.plcContext(sol, plc).fieldErrors.some((e) => /4800 baudon/.test(e.msg)));
  plc.device.modbus.baud = 19200; assert.ok(E.compileProject(plc, E.plcContext(sol, plc)).ok, 'az XY-MD02 19200-at is tud');
  // RS485 nélküli CPU (Táltos C6) → a fordító jelzi; régi (típus nélküli) C6-on a GPIO6-os bemenet lábütközés
  const plc2 = E.createPlc('taltos-c6', 'PLC_2'); sol.devices.push(plc2);
  const d3 = E.createFieldDevice(sol, X); d3.master = plc2.id; sol.devices.push(d3); E.assignFieldAddrs(sol, plc2, d3);
  assert.ok(E.compileProject(plc2, E.plcContext(sol, plc2)).errors.some((e) => /Táltos C6 típusnak nincs RS485/.test(e.msg)));
  delete plc2.device.cpu;
  assert.ok(E.compileProject(plc2, E.plcContext(sol, plc2)).errors.some((e) => /Modbus TX: a GPIO6/.test(e.msg)));
  // migráció: típus nélküli C6, amelyre eszköz van kötve → Táltos C6C; anélkül a nyers lap
  const mig = E.normalizeSolution(JSON.parse(JSON.stringify(sol)));
  assert.strictEqual(E.plcsOf(mig).find((x) => x.id === plc2.id).device.cpu, 'taltos-c6c');
  const lone = E.toSolution(E.createProject()); E.normalizeSolution(lone);
  assert.strictEqual(E.plcsOf(lone)[0].device.cpu, 'esp32c6-supermini');
  assert.strictEqual(E.catalogOf(E.plcsOf(lone)[0].device).name, 'ESP32-C6 SuperMini');
  const s3c = E.createPlc('taltos-s3c', 'S3'); 
  assert.strictEqual(s3c.device.pins.filter((x) => x.kind === 'DI').length, 12); assert.strictEqual(s3c.device.pins.filter((x) => x.kind === 'DO').length, 10);
  assert.ok(E.compileProject(s3c).ok, 'az S3C alapkiosztása hibátlan');
  assert.strictEqual(E.createPlc('taltos-s3').device.pins.filter((x) => x.kind === 'DI').length, 14);
  // I-cím ütközés a kézi tétellel
  plc.device.modbus.enabled = true; plc.device.modbus.items = [{ slave: 9, fc: 3, reg: 0, qty: 1, addr: '%IW24' }];
  assert.ok(E.compileProject(plc, E.plcContext(sol, plc)).errors.some((e) => e.device === d2.id && /%IB24/.test(e.msg)));
  // PLC-változók
  const tags = E.fieldDeviceTags(sol, d1);
  assert.deepStrictEqual(tags.map((x) => [x.name, x.type, x.addr]), [['XY_MD02_1_Homerseklet', 'Real', '%MD0'], ['XY_MD02_1_Homerseklet_Nyers', 'Int', '%IW20'], ['XY_MD02_1_Paratartalom', 'Real', '%MD4'], ['XY_MD02_1_Paratartalom_Nyers', 'Int', '%IW22'], ['XY_MD02_1_Allapot', 'Byte', '%IB40']]);
  // mentés–betöltés: a terepi eszköz és a saját leíró megmarad; törölt PLC-re mutató kapcsolat bomlik
  sol.descriptors = [Object.assign(JSON.parse(JSON.stringify(t)), {})];
  const back = E.normalizeSolution(JSON.parse(JSON.stringify(sol)));
  assert.strictEqual(back.devices.filter((x) => x.type === 'mbdev').length, 3); assert.strictEqual(back.descriptors.length, 1);
  back.devices = back.devices.filter((x) => x.name !== 'PLC_2' && !(x.device && x.device.name === 'PLC_2'));
  assert.strictEqual(E.normalizeSolution(back).devices.find((x) => x.id === d3.id).master, null);
  assert.strictEqual(E.checkSolution(back).length, 0);
});
test('0.5.8 létra-utasítások: matematika, CALCULATE, mozgatás, szó-logika, ugrások, időzítő-tekercsek, példány-tagok', () => {
  const B = (k, pins, x) => Object.assign({ t: 'B', k, dt: E.BOX[k].dt || '', dt2: E.BOX[k].dt2 || '', inst: '', pins }, x || {});
  const run = (nets, scans, pre) => {
    const p = E.createProject(); p.tags = []; p.device.pins = [];
    p.blocks[0].networks = nets.map((n) => (Array.isArray(n) ? E.newNetwork(n) : n));
    const r = E.compileProject(p);
    assert.ok(r.ok, JSON.stringify(r.errors.map((e) => e.msg)));
    const vm = new E.VM(); vm.load(r.image); if (pre) pre(vm);
    let now = 1000; for (let i = 0; i < (scans || 1); i++) { assert.ok(vm.scan(now, i === 0), vm.fault); now += 100; }
    return { vm, r, v: (o) => E.readOperandValue(vm.mem, E.parseOperand(o, r.symCtx)) };
  };
  const errs = (nets) => { const p = E.createProject(); p.tags = []; p.device.pins = []; p.blocks[0].networks = nets.map((n) => E.newNetwork(n)); return E.compileProject(p).errors.map((e) => e.msg).join(' | '); };
  const near = (a, b) => Math.abs(a - b) < 1e-5;
  // Real függvények, EXPT, FRAC, ENO
  let t = run([[B('SIN', { IN: '0.5', OUT: '%MD0' }), { t: 'O', k: '=', op: '%M100.0' }], [B('LN', { IN: '-1.0', OUT: '%MD4' }), { t: 'O', k: '=', op: '%M100.1' }],
    [B('EXPT', { IN1: '2.0', IN2: '10', OUT: '%MD8' }, { dt2: 'Int' })], [B('FRAC', { IN: '-1.25', OUT: '%MD12' })]]);
  const rf = (o) => { const raw = t.v(o) >>> 0; const b = Buffer.alloc(4); b.writeUInt32BE(raw); return b.readFloatBE(0); };
  assert.ok(near(rf('%MD0'), Math.sin(0.5))); assert.strictEqual(t.v('%M100.0'), 1);
  assert.ok(Number.isNaN(rf('%MD4'))); assert.strictEqual(t.v('%M100.1'), 0, 'LN(-1): ENO = 0');
  assert.strictEqual(t.v('%MD4') >>> 0, 0x7FC00000, 'NaN mindig 0x7FC00000');
  assert.strictEqual(rf('%MD8'), 1024); assert.strictEqual(rf('%MD12'), -0.25);
  assert.strictEqual(t.r.minFirmware, '0.4.0');
  // CALCULATE: egész túlcsordulás → ENO 0, Real függvények, hibás képlet
  t = run([[B('CALCULATE', { IN1: '20000', IN2: '20000', OUT: '%MW0' }, { n: 2, expr: 'IN1 + IN2' }), { t: 'O', k: '=', op: '%M100.0' }],
    [B('CALCULATE', { IN1: '7', IN2: '-3', OUT: '%MW2' }, { n: 2, expr: '-IN1 / IN2 + IN1 MOD IN2 * 10 + MAX(IN1, 2)' })],
    [B('CALCULATE', { IN1: '3.0', IN2: '4.0', OUT: '%MD4' }, { n: 2, dt: 'Real', expr: 'SQRT(SQR(IN1) + IN2 ** 2) - 0.5' })]]);
  assert.strictEqual(t.v('%MW0'), 40000, '20000 + 20000 → -25536 (Word-ként 40000)'); assert.strictEqual(t.v('%M100.0'), 0, 'túlcsordulás: ENO = 0');
  assert.strictEqual(t.v('%MW2'), 2 + 10 + 7, '-7 / -3 = 2 (csonkol), 7 MOD -3 = 1');
  assert.ok(/IN3/.test(errs([[B('CALCULATE', { IN1: '1', IN2: '2', OUT: '%MW0' }, { n: 2, expr: 'IN1 + IN3' })]])));
  assert.ok(/Egész típusú képletben/.test(errs([[B('CALCULATE', { IN1: '1', IN2: '2', OUT: '%MW0' }, { n: 2, expr: 'SIN(IN1)' })]])));
  assert.ok(/záró zárójel/.test(errs([[B('CALCULATE', { IN1: '1', IN2: '2', OUT: '%MW0' }, { n: 2, expr: '(IN1 + IN2' })]])));
  assert.deepStrictEqual(E.parseCalc('IN1 ** 2 ** 3', 1, true).rpn.map((x) => x.op || x.in || x.num), [1, 2, 3, 0x86, 0x86], '** jobbra köt');
  assert.deepStrictEqual(E.parseCalc('-IN1 ** 2', 1, true).rpn.map((x) => x.op || x.in || x.num), [1, 2, 0x86, 0x85], '-a**b = -(a**b)');
  // OK / NOT_OK, SWAP, DECO/ENCO, SEL/MUX/DEMUX
  t = run([[B('OK', { IN: '%MD0' }), { t: 'O', k: '=', op: '%M100.0' }], [B('NOT_OK', { IN: '%MD4' }), { t: 'O', k: '=', op: '%M100.1' }],
    [B('SWAP', { IN: '16#11223344', OUT: '%MD8' }, { dt: 'DWord' })], [B('DECO', { IN: '17', OUT: '%MW12' })], [B('ENCO', { IN: '16#0', OUT: '%MW14' }), { t: 'O', k: '=', op: '%M100.2' }],
    [B('SEL', { G: '%M100.0', IN0: '1', IN1: '2', OUT: '%MW16' })], [B('MUX', { K: '9', IN0: '1', IN1: '2', ELSE: '77', OUT: '%MW18' }, { n: 2 }), { t: 'O', k: '=', op: '%M100.3' }],
    [B('DEMUX', { K: '1', IN: '5', OUT0: '%MW20', OUT1: '%MW22' }, { n: 2 })]], 1, (vm) => { vm.mem[2].set([0x7F, 0x80, 0, 0], 4); });
  assert.strictEqual(t.v('%M100.0'), 1); assert.strictEqual(t.v('%M100.1'), 1, 'végtelen → NOT_OK');
  assert.strictEqual(t.v('%MD8') >>> 0, 0x44332211); assert.strictEqual(t.v('%MW12'), 2, 'Word-nél 17 & 15 = 1. bit');
  assert.strictEqual(t.v('%MW14'), 0); assert.strictEqual(t.v('%M100.2'), 0, 'ENCO(0): ENO = 0');
  assert.strictEqual(t.v('%MW16'), 2); assert.strictEqual(t.v('%MW18'), 77); assert.strictEqual(t.v('%M100.3'), 0);
  assert.deepStrictEqual([t.v('%MW20'), t.v('%MW22')], [0, 5]);
  // MOVE_BLK átfedéssel (memmove), FILL_BLK, kilógó terület → ENO 0
  t = run([[B('FILL_BLK', { IN: '9', COUNT: '3', OUT: '%MW0' })], [B('MOVE', { IN: '4', OUT1: '%MW6' })], [B('MOVE_BLK', { IN: '%MW0', COUNT: '4', OUT: '%MW2' })],
    [B('MOVE_BLK', { IN: '%MW0', COUNT: '600', OUT: '%MW20' }), { t: 'O', k: '=', op: '%M100.0' }]]);
  assert.deepStrictEqual([0, 2, 4, 6, 8].map((o) => t.v('%MW' + o)), [9, 9, 9, 9, 4]); assert.strictEqual(t.v('%M100.0'), 0);
  assert.ok(/memóriacím kell/.test(errs([[B('MOVE_BLK', { IN: '5', COUNT: '1', OUT: '%MW0' })]])));
  // JMP_LIST / SWITCH: a régi opkódokra fordul (nem kell új firmware), nem létező címke → hiba
  const L = (lab, items) => Object.assign(E.newNetwork(items), { label: lab });
  t = run([[B('JMP_LIST', { K: '1', DEST0: 'A', DEST1: 'B' }, { n: 2 })], L('A', [B('MOVE', { IN: '1', OUT1: '%MW0' })]), L('B', [B('MOVE', { IN: '2', OUT1: '%MW2' })])]);
  assert.deepStrictEqual([t.v('%MW0'), t.v('%MW2')], [0, 2]); assert.strictEqual(t.r.minFirmware, '0.2.0');
  t = run([[B('SWITCH', { K: '7', IN0: '3', IN1: '10', DEST0: 'A', DEST1: 'B', ELSE: 'C' }, { n: 2, cmps: ['<', '>'] })], L('A', [B('MOVE', { IN: '1', OUT1: '%MW0' })]), L('B', [B('MOVE', { IN: '2', OUT1: '%MW2' })]), L('C', [B('MOVE', { IN: '3', OUT1: '%MW4' })])]);
  assert.deepStrictEqual([t.v('%MW0'), t.v('%MW2'), t.v('%MW4')], [0, 0, 3], 'egyik sem teljesül → ELSE');
  assert.ok(/nem létező ugrási címke/.test(errs([[B('JMP_LIST', { K: '0', DEST0: 'XX' }, { n: 2 })]])));
  // időzítő-tekercs, RT, példány-tagok (a hivatkozás megelőzheti a példányt), csak olvasható
  t = run([[{ t: 'C', k: 'NO', op: '"T1".Q' }, { t: 'O', k: '=', op: '%M100.0' }], [{ t: 'C', k: 'NO', op: '%M100.7' }, { t: 'O', k: 'TON', inst: 'T1', pt: 'T#250ms' }],
    [B('MOVE', { IN: '"T1".ET', OUT1: '%MD4' }, { dt: 'Time' })], [{ t: 'C', k: 'NO', op: '%I0.1' }, B('CTU', { R: '', PV: '2' }, { inst: 'Z1' })],
    [{ t: 'C', k: 'NO', op: '"Z1".Q' }, { t: 'O', k: '=', op: '%M100.1' }], [B('MOVE', { IN: '"Z1".CV', OUT1: '%MW8' })]], 5, (vm) => { vm.mem[2][100] = 0x80; });
  assert.strictEqual(t.v('%MD4'), 250); assert.strictEqual(t.v('%M100.0'), 1, 'a ciklus elején a "T1".Q már az előző ciklusé (1)');
  for (let i = 0; i < 2; i++) { t.vm.mem[0][0] = 2; t.vm.scan(2000 + i * 20); t.vm.mem[0][0] = 0; t.vm.scan(2010 + i * 20); }
  assert.strictEqual(t.v('%MW8'), 2); assert.strictEqual(t.v('%M100.1'), 1, '"Z1".Q = CV >= PV');
  assert.strictEqual(t.r.minFirmware, '0.4.0', 'a számláló Q tagja új firmware-t igényel');
  assert.ok(/csak olvasható/.test(errs([[B('MOVE', { IN: '5', OUT1: '"T1".ET' }, { dt: 'Time' })], [{ t: 'C', k: 'NO', op: '%M0.0' }, { t: 'O', k: 'TON', inst: 'T1', pt: '1s' }]])));
  assert.ok(/nincs PT tagja/.test(errs([[{ t: 'C', k: 'NO', op: '"T1".PT' }, { t: 'O', k: 'TON', inst: 'T1', pt: '1s' }]])));
  assert.ok(/nincs ilyen időzítő-példány/.test(errs([[{ t: 'C', k: 'NO', op: '%M0.0' }, { t: 'O', k: 'RT', inst: 'Nincs' }]])));
  const tr = run([[{ t: 'C', k: 'NO', op: '%M100.7' }, { t: 'O', k: 'TONR', inst: 'T2', pt: 'T#1s' }], [{ t: 'C', k: 'NO', op: '%M100.6' }, { t: 'O', k: 'RT', inst: 'T2' }], [B('MOVE', { IN: '"T2".ET', OUT1: '%MD0' }, { dt: 'Time' })]], 3, (vm) => { vm.mem[2][100] = 0x80; });
  assert.strictEqual(tr.v('%MD0'), 200);
  tr.vm.mem[2][100] = 0x40; tr.vm.scan(1400); assert.strictEqual(tr.v('%MD0'), 0, '-(RT)- nullázza a TONR-t');
});
test('0.5.9 tömbök: típus, elrendezés, kezdőértékek, állandó és változó index, blokkmásolás, HMI', () => {
  assert.deepStrictEqual(E.parseVarType('Array[1..5] of Real'), { type: E.T.REAL, arr: { lo: 1, hi: 5, n: 5 } });
  assert.deepStrictEqual(E.parseVarType(' array [ -2 .. 3 ] OF bool ').arr, { lo: -2, hi: 3, n: 6 });
  assert.strictEqual(E.parseVarType('Int').type, E.T.INT);
  for (const bad of ['Array[5..1] of Int', 'Array[0..9] of Foo', 'Array[0..4096] of Int', 'Array[0..9]']) assert.strictEqual(E.parseVarType(bad), null, bad);
  // elrendezés: a tömb páros címen kezdődik, Bool-tömb bitenként, utána páros címre igazít
  const lay = E.layoutVars([{ type: 'Bool' }, { type: 'Array[0..9] of Bool' }, { type: 'Byte' }, { type: 'Array[1..3] of Int' }, { type: 'Bool' }], 0);
  assert.deepStrictEqual(lay.entries.map((x) => x.off), [0, 2, 4, 6, 12]); assert.strictEqual(lay.size, 14);
  const p = E.createProject(); p.tags = [{ name: 'Ix', type: 'Int', addr: '%MW20' }];
  p.blocks.push({ name: 'D', type: 'DB', number: 1, vars: [{ name: 'x', type: 'Int', start: '3' }, { name: 'A', type: 'Array[1..5] of Int', start: '10; 20; 30' },
    { name: 'B', type: 'Array[0..9] of Bool', start: 'TRUE, FALSE, TRUE' }, { name: 'W', type: 'Array[0..7] of Int' }] });
  p.blocks.push({ name: 'Fb', type: 'FB', number: 1, lang: 'LAD', iface: { Input: [], Output: [{ name: 'O', type: 'Int' }], InOut: [], Static: [{ name: 'S', type: 'Array[0..3] of Int', default: '7;8;9;10' }], Temp: [{ name: 'i', type: 'Int' }] },
    networks: [E.newNetwork([{ t: 'B', k: 'MOVE', dt: 'Int', pins: { IN: '3', OUT1: '#i' } }]), E.newNetwork([{ t: 'B', k: 'MOVE', dt: 'Int', pins: { IN: '#S[#i]', OUT1: '#O' } }])] });
  p.blocks.push({ name: 'Fb_DB', type: 'DB', number: 2, instanceOf: 'Fb' });
  const B = (k, pins, x) => Object.assign({ t: 'B', k, dt: 'Int', dt2: '', inst: '', pins }, x || {});
  p.blocks[0].networks = [
    E.newNetwork([B('MOVE', { IN: '"D".A["D".x]', OUT1: '%MW0' })]),
    E.newNetwork([{ t: 'C', k: 'NO', op: '"D".B["Ix"]' }, { t: 'O', k: '=', op: '"D".B[9]' }]),
    E.newNetwork([B('MOVE_BLK', { IN: '"D".A[2]', COUNT: '4', OUT: '"D".W["Ix"]' }), { t: 'O', k: '=', op: '%M4.0' }]),
    E.newNetwork([B('FILL_BLK', { IN: '5', COUNT: '"D".x', OUT: '"D".W[6]' }), { t: 'O', k: '=', op: '%M4.1' }]),
    E.newNetwork([{ t: 'B', k: 'CALL', block: 'Fb', inst: 'Fb_DB', pins: { O: '"D".W[0]' } }]),
  ];
  const r = E.compileProject(p);
  assert.ok(r.ok, JSON.stringify(r.errors)); assert.strictEqual(r.minFirmware, '0.4.1');
  const vm = new E.VM(); vm.load(r.image);
  vm.mem[2][21] = 2; vm.scan(0, true);
  const sc = r.symCtx, v = (t) => E.readOperandValue(vm.mem, E.parseOperand(t, sc));
  assert.strictEqual(v('%MW0'), 30, 'A[x=3]');
  assert.strictEqual(v('"D".B[9]'), 1, 'B[Ix=2] = TRUE');
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map((i) => v(`"D".W[${i}]`)), [10, 0, 20, 30, 0, 0], 'MOVE_BLK A[2..5] → W[2..5]; az FB a W[0]-ba ír (S[3])');
  assert.strictEqual(v('"D".W[0]'), 10, 'FB: #S[#i] (statikus tömb, Temp index)');
  assert.strictEqual(v('%M4.0'), 1);
  assert.strictEqual(v('%M4.1'), 0, 'FILL_BLK W[6] 3 elem kilógna (8 elem) → ENO 0');
  assert.strictEqual(v('"D".A["D".x]'), 30, 'megfigyelés: változó index');
  assert.strictEqual(E.parseOperand('"D".A[2]', sc).addr, '%DB1.DBW4');
  vm.mem[2][21] = 7; vm.scan(10); assert.strictEqual(v('%M4.0'), 0, 'W[7]-től 4 elem kilógna → ENO 0');
  // tartományon kívüli index: a CPU RUN-ban marad, a doboz nem hajtódik végre (ENO 0), az érintkező 0-t olvas, számláló
  vm.mem[2][21] = 10;
  assert.strictEqual(vm.scan(20), true, vm.fault);
  assert.strictEqual(v('"D".B[9]'), 0, 'B[10] nem létezik → az érintkező 0');
  assert.strictEqual(v('%M4.0'), 0); assert.ok(vm.idxErrs >= 1); assert.deepStrictEqual(vm.idxLast, { ix: 10, lo: 0, hi: 7 });
  const t5 = JSON.parse(JSON.stringify(p)); t5.blocks[0].networks = [E.newNetwork([B('MOVE', { IN: '"D".A["Ix"]', OUT1: '%MW0' }), { t: 'O', k: '=', op: '%M4.2' }])];
  const r5 = E.compileProject(t5); const vm5 = new E.VM(); vm5.load(r5.image); vm5.mem[2][1] = 99; vm5.mem[2][21] = 9; vm5.scan(0, true);
  assert.strictEqual(vm5.mem[2][1], 99, 'MOVE nem hajtódott végre (OUT változatlan)'); assert.strictEqual((vm5.mem[2][4] >> 2) & 1, 0, 'ENO 0');
  vm5.mem[2][21] = 3; vm5.scan(10); assert.strictEqual(vm5.mem[2][1], 30); assert.strictEqual((vm5.mem[2][4] >> 2) & 1, 1);
  // hibák
  const errs = (op) => { const q = JSON.parse(JSON.stringify(p)); q.blocks[0].networks = [E.newNetwork([B('MOVE', { IN: op, OUT1: '%MW0' })])]; const rr = E.compileProject(q); return rr.errors.map((e) => e.msg).join(' | '); };
  assert.ok(/adj meg indexet/.test(errs('"D".A')));
  assert.ok(/kívül esik a tömb tartományán/.test(errs('"D".A[0]')));
  assert.ok(/nem tömb/.test(errs('"D".x[1]')));
  assert.ok(/egész típusú/.test(errs('"D".A[%MD4]') + errs('"D".A[1.5]')) || /egész típusú/.test(errs('"D".A[%M0.0]')));
  assert.ok(/újabb tömbelem/.test(errs('"D".A["D".A[1]]')));
  const q = JSON.parse(JSON.stringify(p)); q.blocks[0].networks = [E.newNetwork([B('MOVE_BLK', { IN: '"D".A[3]', COUNT: '4', OUT: '"D".W[0]' })])];
  assert.ok(/hátralévő elemei/.test(E.compileProject(q).errors.map((e) => e.msg).join()));
  const q2 = JSON.parse(JSON.stringify(p)); q2.blocks.find((b) => b.name === 'Fb').iface.Input = [{ name: 'P', type: 'Array[0..1] of Int' }];
  assert.ok(/csak Static vagy Temp/.test(E.compileProject(q2).errors.map((e) => e.msg).join()));
  const q3 = JSON.parse(JSON.stringify(p)); q3.blocks[0].networks = []; q3.blocks.find((b) => b.name === 'D').vars[1].start = '1;2;3;4;5;6';
  assert.ok(/több kezdőérték/.test(E.compileProject(q3).errors.map((e) => e.msg).join()));
  // HMI: állandó index köthető, változó nem
  const hp = JSON.parse(JSON.stringify(p)); hp.hmi = E.normalizeHmi({}); hp.hmi.screens[0].objects = [{ id: 'o1', type: 'value', x: 0, y: 0, w: 80, h: 30, tag: '"D".A[2]' }, { id: 'o2', type: 'value', x: 0, y: 40, w: 80, h: 30, tag: '"D".A["D".x]' }];
  const hc = E.compileHmi(hp, E.compileProject(hp));
  assert.strictEqual(hc.errors.length, 1); assert.ok(/állandó indexű/.test(hc.errors[0].msg));
});
test('0.5.13 HMI-panel saját HMI-vel: HPT1 (RTU + TCP sorrend), aláírás, régi projekt átalakítása', () => {
  const sol = E.createSolution('P'); const plc = E.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
  plc.tags.push({ name: 'A', type: 'Bool', addr: '%M0.0' }, { name: 'B', type: 'Int', addr: '%MW2' }, { name: 'C', type: 'Real', addr: '%MD4' });
  const p1 = E.createPanel(sol); p1.master = plc.id; p1.slave = 10; sol.devices.push(p1);
  const p2 = E.createPanel(sol); p2.master = plc.id; p2.conn = 'wifi'; sol.devices.push(p2);
  assert.ok(p1.hmi && p1.hmi.size === '800x480' && p1.hmi.reflow === false && !plc.hmi, 'a panelnek saját HMI-je van, a PLC-nek nincs');
  p1.hmi.screens[0].objects.push({ id: 'x', type: 'button', x: 0, y: 0, w: 80, h: 40, tag: '"A"', mode: 'push' });
  p2.hmi.screens[0].objects.push({ id: 'y', type: 'value', x: 0, y: 0, w: 80, h: 40, tag: '"C"' }, { id: 'z', type: 'input', x: 0, y: 50, w: 80, h: 40, tag: '"B"' });
  E.normalizeSolution(sol); E.autoAddrs(sol, plc);
  const c = E.compileProject(plc, E.plcContext(sol, plc));
  assert.ok(c.ok, JSON.stringify(c.errors)); assert.strictEqual(c.minFirmware, '0.8.0');
  const hd = E.readImageHeader(c.image);
  assert.deepStrictEqual(hd.panelTabs.map((t) => t.tags), [1, 2], 'RTU-panel, utána a hálózati');
  for (const [k, pn] of [[0, p1], [1, p2]]) { const r = E.compilePanel(sol, pn, c); assert.ok(r.ok); assert.strictEqual(r.project.sig, hd.panelTabs[k].sig); }
  // hibás panel-elem: a PLC-nek figyelmeztetés, a panelnek hiba
  p2.hmi.screens[0].objects.push({ id: 'w', type: 'lamp', x: 0, y: 100, w: 40, h: 40, tag: '"Nincs"' });
  const c2 = E.compileProject(plc, E.plcContext(sol, plc));
  assert.ok(c2.ok && c2.warnings.some((w) => w.where === 'hmi' && w.device === p2.id && w.screen));
  assert.ok(!E.compilePanel(sol, p2, c2).ok);
  // régi panel (hmi nélkül): a PLC webes HMI-jének másolata
  const old = E.createSolution('R'); const q = E.createPlc('taltos-c6c', 'PLC_1'); old.devices.push(q);
  q.hmi = { size: '1024x600', start: 's2', screens: [{ id: 's1', name: 'Egy', objects: [{ id: 'n', type: 'nav', x: 0, y: 0, w: 9, h: 9, target: 's2' }] }, { id: 's2', name: 'Ketto', objects: [] }] };
  const op = E.createPanel(old); delete op.hmi; op.master = q.id; old.devices.push(op);
  E.normalizeSolution(old);
  const sc = op.hmi.screens;
  assert.strictEqual(sc.length, 2); assert.ok(sc[0].id !== 's1' && sc[0].objects[0].target === sc[1].id && op.hmi.start === sc[1].id && op.hmi.size === '800x480');
  assert.strictEqual(q.hmi.screens[0].id, 's1', 'a webes HMI változatlan');
});
test('TáltosNet / TáltosBus: PLC–PLC kapcsolat, Modbus-szerver, GET/PUT (0.6.0)', () => {
  const sol = E.createSolution('K');
  const a = E.createPlc('taltos-c6c', 'PLC_1'), b = E.createPlc('taltos-c6c', 'PLC_2');
  sol.devices.push(a, b); E.normalizeSolution(sol);
  b.blocks.push({ type: 'DB', name: 'Adat', number: 1, vars: [{ name: 'x', type: 'Int' }, { name: 'buf', type: 'Array[0..9] of Byte' }] });
  b.device.mbServer = { tcp: true, rtu: false, unit: 1, putget: true, wdMs: 1000, statusAddr: '%IB44', areas: [{ name: 'Ki', dir: 'out', words: 2, addr: '%MW100' }, { name: 'Be', dir: 'in', words: 1, addr: '"Adat".x' }] };
  b.device.mbLink = { master: a.id, conn: 'wifi', periodMs: 100 };
  E.normalizeSolution(sol); E.assignLinkAddrs(sol, a, b);
  assert.deepStrictEqual([b.device.mbLink.iAddr, b.device.mbLink.qAddr, b.device.mbLink.statusAddr], ['%IW20', '%QW10', '%IB40']);
  assert.deepStrictEqual(E.linkTags(sol, b).map((t) => t.name + '@' + t.addr), ['PLC_2_Ki@%ID20', 'PLC_2_Be@%QW10', 'PLC_2_Allapot@%IB40']);
  const lr = E.linkRequests(b); assert.deepStrictEqual(lr.reqs.map((r) => [r.fc, r.reg, r.qty]), [[3, 0, 2], [16, 2, 1]]);
  a.blocks.push({ type: 'DB', name: 'Loc', number: 2, vars: [{ name: 'r', type: 'Array[0..9] of Byte' }] });
  a.device.conns = [{ id: 1, name: 'K1', conn: 'wifi', partner: b.id }];
  a.blocks[0].networks = [
    E.newNetwork([{ t: 'C', k: 'NO', op: '%M0.0' }, { t: 'B', k: 'GET', inst: 'G1', pins: { ID: '1', ADDR_1: 'P#DB1.DBX2.0 BYTE 10', RD_1: '"Loc".r', STATUS: '%MW10' } }]),
    E.newNetwork([{ t: 'C', k: 'NO', op: '%M0.4' }, { t: 'B', k: 'PUT', inst: 'P1', pins: { ID: '1', ADDR_1: '%MW100', SD_1: '%MW20' } }]),
  ];
  // hibák: hossz-eltérés, I-területre PUT, ismeretlen kapcsolat
  const bad = E.cloneTree(a); bad.blocks[0].networks.push(E.newNetwork([{ t: 'B', k: 'PUT', inst: 'P2', pins: { ID: '7', ADDR_1: '%IW0', SD_1: '%MD20' } }]));
  const rbad = E.compileProject(bad, E.plcContext(sol, bad));
  assert.ok(!rbad.ok && rbad.errors.some((e) => /W#16#7 \(7\) azonosítójú kapcsolat/.test(e.msg)) && rbad.errors.length >= 2, JSON.stringify(rbad.errors.map((e) => e.msg)));
  const ra = E.compileProject(a, E.plcContext(sol, a)), rb = E.compileProject(b, E.plcContext(sol, b));
  assert.ok(ra.ok, JSON.stringify(ra.errors)); assert.ok(rb.ok, JSON.stringify(rb.errors));
  assert.strictEqual(ra.minFirmware, '0.9.0', 'GET/PUT (TIA V20 szerint): fw 0.9.0'); assert.strictEqual(rb.minFirmware, '0.8.0'); { const q = E.cloneTree(b); q.device.netIf = { ipMode: 'device', nameMode: 'device' }; assert.strictEqual(E.compileProject(q, E.plcContext(sol, q)).minFirmware, '0.5.0', 'IP a projektben nélkül: 0.5.0'); };
  const ha = E.readImageHeader(ra.image), hb = E.readImageHeader(rb.image);
  assert.strictEqual(ha.tcpLinks.length, 1); assert.strictEqual(ha.pgConns.length, 1); assert.strictEqual(ha.pgConns[0].id, 1);
  assert.ok(hb.mbServer && hb.mbServer.flags === 5 && hb.mbServer.wins.length === 2 && hb.mbServer.dbs.length >= 1, JSON.stringify(hb.mbServer));
  assert.ok(rb.warnings.some((w) => /jelszó nélküli/.test(w.msg)), 'TáltosNet-szerver: biztonsági figyelmeztetés');
  // a JS-szerver közvetlenül: FC03, FC06 írásvédett területre → 02, FC65 (GET) az M-ből
  const vb = new E.VM(); vb.load(rb.image); vb.mem[2][100] = 0x12; vb.mem[2][101] = 0x34;
  const srv = Object.assign({ seen: false, lastMs: 0 }, hb.mbServer);
  assert.deepStrictEqual(Array.from(E.mbServe(vb, srv, [3, 0, 0, 0, 1], 0)), [3, 2, 0x12, 0x34]);
  assert.deepStrictEqual(Array.from(E.mbServe(vb, srv, [6, 0, 0, 0, 1], 0)), [0x86, 2]);
  assert.deepStrictEqual(Array.from(E.mbServe(vb, srv, [65, 2, 0, 0, 0, 100, 2], 0)), [65, 2, 0x12, 0x34]);
  assert.deepStrictEqual(Array.from(E.mbServe(vb, Object.assign({}, srv, { flags: 1 }), [65, 2, 0, 0, 0, 100, 2], 0)), [0xC1, 1], 'PUT/GET nélkül 01-es kivétel');
  // szimuláció: ciklikus csere + GET/PUT
  const va = new E.VM(); va.load(ra.image); vb.load(rb.image);
  vb.mem[2][100] = 0x12; vb.mem[2][101] = 0x34; vb.mem[2][102] = 0xAB; vb.mem[6][2 + 3] = 7;
  va.mem[1][10] = 0x55; va.mem[1][11] = 0x66; va.mem[2][20] = 0xCA; va.mem[2][21] = 0xFE;
  const list = [{ plc: a, vm: va, run: true }, { plc: b, vm: vb, run: true }];
  for (let t = 0; t < 6; t++) { if (t === 1) va.mem[2][0] |= 1 | 16; va.scan(t * 10, t === 0); vb.scan(t * 10, t === 0); E.simComm(list, 1000 + t * 200); }
  assert.deepStrictEqual(Array.from(va.mem[0].slice(20, 23)), [0xCA, 0xFE, 0xAB], 'a slave kiadott területe a master %IW20-ában (a PUT már átírta %MW100-at)');
  assert.deepStrictEqual([vb.mem[6][0], vb.mem[6][1]], [0x55, 0x66], 'a master %QW10-e a slave "Adat".x-ében');
  assert.strictEqual(va.mem[0][40], 0, 'kapcsolat állapota 0');
  assert.strictEqual(vb.mem[0][44], 0, 'a szerver felügyelete rendben');
  assert.deepStrictEqual([vb.mem[2][100], vb.mem[2][101]], [0xCA, 0xFE], 'PUT %MW20 → távoli %MW100');
  assert.strictEqual((va.mem[2][10] << 8) | va.mem[2][11], 0, 'GET STATUS 0');
  // Studio 0.10.6 / fw 0.9.0 (TIA V20): nincs BUSY, folyamatban STATUS 25, foglalt állapotban új REQ → 11, ipari hibakódok,
  // több területpár (ADDR_1..4 / RD_1..4) egymás után
  { const g = E.cloneTree(a);
    g.blocks.push({ type: 'DB', name: 'Loc2', number: 3, vars: [{ name: 'w', type: 'Word' }, { name: 'd', type: 'DInt' }] });
    g.blocks[0].networks = [E.newNetwork([{ t: 'C', k: 'NO', op: '%M0.0' }, { t: 'B', k: 'GET', inst: 'G1', n: 2, pins: { ID: '1', ADDR_1: '%MW100', ADDR_2: 'P#DB1.DBX2.0 BYTE 4', RD_1: '"Loc2".w', RD_2: '"Loc2".d', ERROR: '%M12.0', STATUS: '%MW10' } }]),
      E.newNetwork([{ t: 'C', k: 'NO', op: '%M0.1' }, { t: 'B', k: 'GET', inst: 'G2', pins: { ID: '9', ADDR_1: '%MW100', RD_1: '%MW30', ERROR: '%M12.1', STATUS: '%MW14' } }])];
    const sg = JSON.parse(JSON.stringify(sol)); sg.devices = sg.devices.map((x) => (x.id === a.id ? g : x));
    g.device.conns.push({ id: 9, name: 'K9', conn: 'wifi', partner: '', ip: '192.168.0.99' });
    const rgm = E.compileProject(g, E.plcContext(sg, g)); assert.ok(rgm.ok, JSON.stringify(rgm.errors.map((e) => e.msg)));
    const ga = new E.VM(); ga.load(rgm.image); const gb = new E.VM(); gb.load(rb.image);
    gb.mem[2][100] = 0x12; gb.mem[2][101] = 0x34; gb.mem[6][2] = 1; gb.mem[6][3] = 2; gb.mem[6][4] = 3; gb.mem[6][5] = 4;
    const st = () => (ga.mem[2][10] << 8) | ga.mem[2][11];
    const gl = [{ plc: g, vm: ga, run: true }, { plc: b, vm: gb, run: true }];
    ga.mem[2][0] |= 1; ga.scan(0, true);
    assert.strictEqual(st(), 25, 'REQ után STATUS 25 (folyamatban): ' + st());
    ga.mem[2][0] &= ~1; ga.scan(10); ga.mem[2][0] |= 1; ga.scan(20);
    assert.strictEqual(st(), 11, 'foglalt állapotban új REQ: STATUS 11');
    let seen = [];
    for (let t = 0; t < 8; t++) { E.simComm(gl, 1000 + t * 200); ga.scan(30 + t * 10); seen.push(st()); }
    assert.ok(seen.indexOf(0) >= 0, 'kész után STATUS 0: ' + seen);
    const dmem = ga.mem[6];
    assert.ok(Array.from(dmem).join(',').indexOf('18,52,1,2,3,4') >= 0, 'mindkét terület megérkezett (Loc2.w = 16#1234, Loc2.d = 16#01020304)');
    // ismeretlen partner (nincs hálózat / nem válaszol) → ERROR 1, STATUS 1
    ga.mem[2][0] |= 2; let s2 = [], e2 = [];
    for (let t = 0; t < 12; t++) { ga.scan(200 + t * 10); E.simComm(gl, 3000 + t * 400); s2.push((ga.mem[2][14] << 8) | ga.mem[2][15]); e2.push(ga.mem[2][12] & 2 ? 1 : 0); }
    assert.ok(s2.indexOf(1) >= 0 && e2.indexOf(1) >= 0, 'elérhetetlen partner: ERROR 1, STATUS 1: ' + s2 + ' / ' + e2);
    assert.deepStrictEqual([E.pgTiaStatus(0), E.pgTiaStatus(1), E.pgTiaStatus(3), E.pgTiaStatus(4), E.pgTiaStatus(5), E.pgTiaStatus(6), E.pgTiaStatus(7), E.pgTiaStatus(8), E.pgTiaStatus(0x83)], [0, 1, 1, 2, 8, 4, 20, 10, 2]);
    // régi projekt BUSY-lába: betöltéskor lekerül
    const old = { format: 'taltosplc-project', version: 2, name: 'x', devices: [E.cloneTree(a)] };
    old.devices[0].blocks[0].networks[0].root.items[1].pins.BUSY = '%M50.0';
    const ns = E.normalizeSolution(old); const op = E.plcsOf(ns)[0];
    assert.ok(!('BUSY' in op.blocks[0].networks[0].root.items[1].pins) && op.pgBusyDropped && op.pgBusyDropped.length === 1, 'BUSY lekerült és jelezve'); }
  // Studio 0.10.7 / fw 0.9.1 (ipari kézikönyv): adathossz a területpárok száma szerint (GET 222/218/214/210, PUT 212/196/180/164,
  // páratlan hosszú területenként −1), GET: RD_i ≥ ADDR_i, PUT: ADDR_i ≥ SD_i
  { const comp = (k, pins, n) => { const g = E.cloneTree(a); g.blocks[0].networks = [E.newNetwork([{ t: 'C', k: 'NO', op: '%M0.0' }, { t: 'B', k, inst: 'X1', n: n || 1, pins: Object.assign({ ID: '1' }, pins) }])];
      const sg = JSON.parse(JSON.stringify(sol)); sg.devices = sg.devices.map((x) => (x.id === a.id ? g : x)); return [E.compileProject(g, E.plcContext(sg, g)), g]; };
    const msgs = (r) => r.errors.map((e) => e.msg).join(' | ');
    let [r] = comp('GET', { ADDR_1: 'P#M0.0 BYTE 222', RD_1: 'P#M300.0 BYTE 222' });
    assert.ok(r.ok && r.minFirmware === '0.9.1', 'GET 222 bájt egy területtel: rendben, fw 0.9.1: ' + msgs(r));
    [r] = comp('GET', { ADDR_1: 'P#M0.0 BYTE 223', RD_1: 'P#M300.0 BYTE 223' }); assert.ok(!r.ok && /legfeljebb 221/.test(msgs(r)), 'GET 223 bájt: hiba: ' + msgs(r));
    [r] = comp('GET', { ADDR_1: 'P#M0.0 BYTE 110', RD_1: 'P#M300.0 BYTE 110', ADDR_2: 'P#M120.0 BYTE 109', RD_2: 'P#M420.0 BYTE 109' }, 2);
    assert.ok(!r.ok && /legfeljebb 217/.test(msgs(r)), 'GET két területtel, egy páratlan: 218 − 1 = 217: ' + msgs(r));
    [r] = comp('PUT', { ADDR_1: 'P#M0.0 BYTE 212', SD_1: 'P#M300.0 BYTE 212' }); assert.ok(r.ok, 'PUT 212 bájt: rendben');
    [r] = comp('PUT', { ADDR_1: 'P#M0.0 BYTE 214', SD_1: 'P#M300.0 BYTE 214' }); assert.ok(!r.ok && /legfeljebb 212/.test(msgs(r)), 'PUT 214 bájt: hiba');
    [r] = comp('GET', { ADDR_1: '%MW100', RD_1: '%MD40' }); assert.ok(r.ok && r.minFirmware === '0.9.0', 'GET: a tároló (RD_1) nagyobb is lehet: ' + msgs(r));
    [r] = comp('GET', { ADDR_1: '%MD100', RD_1: '%MW40' }); assert.ok(!r.ok && /kisebb, mint a kiolvasandó/.test(msgs(r)), 'GET: RD_1 < ADDR_1 hiba');
    [r] = comp('PUT', { ADDR_1: '%MD100', SD_1: '%MW40' }); assert.ok(r.ok, 'PUT: a partner területe (ADDR_1) nagyobb is lehet: ' + msgs(r));
    [r] = comp('PUT', { ADDR_1: '%MW100', SD_1: '%MD40' }); assert.ok(!r.ok && /nagyobb, mint a partner/.test(msgs(r)), 'PUT: SD_1 > ADDR_1 hiba');
    // 222 bájtos GET átvitele a szimulátorban
    let g; [r, g] = comp('GET', { ADDR_1: 'P#M0.0 BYTE 222', RD_1: 'P#M300.0 BYTE 222', STATUS: '%MW290' });
    const ga = new E.VM(); ga.load(r.image); const gb = new E.VM(); gb.load(rb.image);
    for (let i = 0; i < 222; i++) gb.mem[2][i] = (i * 7 + 3) & 0xFF;
    const gl = [{ plc: g, vm: ga, run: true }, { plc: b, vm: gb, run: true }];
    ga.mem[2][0] |= 1; ga.scan(0, true); gb.mem[2][0] = 3;
    for (let t = 0; t < 8; t++) { E.simComm(gl, 1000 + t * 200); ga.scan(30 + t * 10); }
    let okAll = true; for (let i = 1; i < 222; i++) if (ga.mem[2][300 + i] !== ((i * 7 + 3) & 0xFF)) okAll = false;
    assert.ok(okAll, '222 bájt megérkezett');
    // egy bit (BOOL, fw 0.9.1): GET %M5.3 → %M60.1, PUT %M61.6 → partner P#M7.2 BOOL 1; vegyes bit/bájt: hiba
    [r] = comp('GET', { ADDR_1: 'P#M5.3 BOOL 1', RD_1: '%MB60' }); assert.ok(!r.ok && /egyetlen bit/.test(msgs(r)), 'bit ↔ bájt: hiba');
    [r] = comp('PUT', { ADDR_1: '%MB7', SD_1: '%M61.6' }); assert.ok(!r.ok && /egyetlen bit/.test(msgs(r)), 'bájt ↔ bit: hiba');
    [r] = comp('GET', { ADDR_1: 'P#M5.3 BOOL 2', RD_1: '%M60.1' }); assert.ok(!r.ok && /bittömb/.test(msgs(r)), 'BOOL 2: hiba');
    const g2 = E.cloneTree(a); g2.blocks[0].networks = [
      E.newNetwork([{ t: 'C', k: 'NO', op: '%M0.0' }, { t: 'B', k: 'GET', inst: 'XG', pins: { ID: '1', ADDR_1: 'P#M5.3 BOOL 1', RD_1: '%M60.1' } }]),
      E.newNetwork([{ t: 'C', k: 'NO', op: '%M0.1' }, { t: 'B', k: 'PUT', inst: 'XP', pins: { ID: '1', ADDR_1: '%M7.2', SD_1: '%M61.6', STATUS: '%MW292' } }])];
    const sg2 = JSON.parse(JSON.stringify(sol)); sg2.devices = sg2.devices.map((x) => (x.id === a.id ? g2 : x));
    const r2 = E.compileProject(g2, E.plcContext(sg2, g2)); assert.ok(r2.ok && r2.minFirmware === '0.9.1', 'bites GET/PUT: rendben, fw 0.9.1: ' + msgs(r2));
    const ba = new E.VM(); ba.load(r2.image); const bb = new E.VM(); bb.load(rb.image);
    bb.mem[2][5] = 0x08; bb.mem[2][7] = 0xFF; ba.mem[2][61] = 0x00; ba.mem[2][60] = 0xFD;
    const bl = [{ plc: g2, vm: ba, run: true }, { plc: b, vm: bb, run: true }];
    ba.mem[2][0] |= 3; ba.scan(0, true);
    for (let t = 0; t < 8; t++) { E.simComm(bl, 1000 + t * 200); ba.scan(30 + t * 10); }
    assert.strictEqual(ba.mem[2][60], 0xFF, 'GET: a partner M5.3 (1) a saját M60.1-be, a többi bit érintetlen');
    assert.strictEqual(bb.mem[2][7], 0xFB, 'PUT: a saját M61.6 (0) a partner M7.2-be, a többi bit érintetlen'); }
  // optimalizált elérésű DB (Studio 0.10.3): abszolút cím és P#DB hibás, a DBD1-jegyzékből kimarad → a partner GET-je 02-es kivétel
  { const o = E.cloneTree(b); const odb = o.blocks.find((x) => x.type === 'DB' && !x.instanceOf); odb.optimized = true;
    const ro = E.compileProject(o, E.plcContext(sol, o)); assert.ok(ro.ok, JSON.stringify(ro.errors.map((e) => e.msg)));
    const ho = E.readImageHeader(ro.image); assert.ok(!ho.mbServer.dbs.some((d) => d.no === odb.number), 'az optimalizált DB nincs a DBD1-ben');
    const vo = new E.VM(); vo.load(ro.image);
    assert.deepStrictEqual(Array.from(E.mbServe(vo, Object.assign({ seen: false, lastMs: 0 }, ho.mbServer), [65, 6, 0, odb.number, 0, 0, 2], 0)), [0xC1, 2], 'GET optimalizált DB-re → 02');
    o.blocks[0].networks.push(E.newNetwork([{ t: 'B', k: 'MOVE', pins: { IN: '%DB' + odb.number + '.DBW0', OUT1: '%MW90' } }]));
    const ro2 = E.compileProject(o, E.plcContext(sol, o)); assert.ok(!ro2.ok && ro2.errors.some((e) => /optimalizált elérésű/.test(e.msg)), 'abszolút cím optimalizált DB-re: hiba');
    const og = E.cloneTree(a); og.blocks.push({ id: 'odb', type: 'DB', name: 'Fogad', number: 9, optimized: true, vars: [{ name: 'x', type: 'Word', start: '' }] });
    og.blocks[0].networks.push(E.newNetwork([{ t: 'C', k: 'NO', op: '%M0.5' }, { t: 'B', k: 'GET', inst: 'G9', pins: { ID: '1', ADDR_1: '%MW100', RD_1: 'P#DB9.DBX0.0 BYTE 2' } }]));
    const rg = E.compileProject(og, E.plcContext(sol, og)); assert.ok(!rg.ok && rg.errors.some((e) => /P#-mutatóval nem címezhető/.test(e.msg)), JSON.stringify(rg.errors.map((e) => e.msg)));
    og.blocks[0].networks[og.blocks[0].networks.length - 1].root.items[1].pins.RD_1 = '"Fogad".x';
    const rg2 = E.compileProject(og, E.plcContext(sol, og)); assert.ok(rg2.ok, 'szimbolikusan rendben: ' + JSON.stringify(rg2.errors.map((e) => e.msg))); }
  // Studio 0.10.5: kapcsolat-azonosító W#16#100-tól, az ID láb hexában is; a PUT/GET-engedély magában is elindítja a szervert
  assert.deepStrictEqual(['1', '256', '16#100', 'W#16#100', 'w#16#1F', 'WORD#16#100', 'X', '', '%MW2'].map(E.connIdOf), [1, 256, 256, 256, 31, 256, null, null, null]);
  assert.strictEqual(E.connIdText(256), 'W#16#100'); assert.strictEqual(E.nextConnId({ conns: [{ id: 256 }, { id: 1 }] }), 257); assert.strictEqual(E.nextConnId({}), 256);
  { const q = E.cloneTree(b); q.device.mbServer = { tcp: false, rtu: false, unit: 1, putget: true, areas: [] }; q.device.mbLink = null;
    const rq = E.compileProject(q, E.plcContext(sol, q)); assert.ok(rq.ok, JSON.stringify(rq.errors.map((e) => e.msg)));
    const hq = E.readImageHeader(rq.image); assert.ok(hq.mbServer && hq.mbServer.flags === 5, 'csak PUT/GET-engedély → TCP-szerver + PUT/GET: ' + JSON.stringify(hq.mbServer));
    assert.ok(rq.warnings.some((w) => /PUT\/GET-hozzáférés: .*jelszó nélküliek/.test(w.msg)), 'biztonsági figyelmeztetés');
    const sq = JSON.parse(JSON.stringify(sol)); const aq = sq.devices.find((x) => x.id === a.id); sq.devices = sq.devices.map((x) => (x.id === b.id ? q : x));
    aq.blocks[0].networks[0].root.items[1].pins.ID = 'W#16#1';
    const ctxq = E.plcContext(sq, aq); assert.ok(!ctxq.fieldErrors.some((e) => /szerver/.test(e.msg)), 'a kliens nem kér külön TáltosNet-szervert: ' + JSON.stringify(ctxq.fieldErrors));
    assert.ok(E.compileProject(aq, ctxq).ok, 'ID W#16#1 = 1. kapcsolat'); }
  assert.strictEqual(E.parsePtr('P#DB3.DBX4.0 INT 5').len, 10); assert.ok(E.parsePtr('P#M1.3 BYTE 2').error); assert.ok(E.parsePtr('%M0.3').isBit && E.parsePtr('%M0.3').bit === 3 && E.parsePtr('P#M1.2 BOOL 1').isBit && E.parsePtr('P#M1.2 BOOL 2').error && E.parsePtr('P#M1.2 BYTE 2').error);
  // RS485: egy port nem lehet egyszerre master és slave
  const c = E.createPlc('taltos-c6c', 'PLC_3'); c.device.mbServer = { rtu: true, unit: 3, areas: [{ name: 'A', dir: 'out', words: 1, addr: '%MW0' }] };
  c.device.modbus = Object.assign(E.modbusDefaults(c.device.profile), { enabled: true, items: [{ slave: 1, fc: 4, reg: 1, qty: 1, addr: '%IW20', status: '%IB40', periodMs: 100 }] });
  const rc = E.compileProject(c); assert.ok(!rc.ok, 'master + slave ugyanazon a porton → hiba');
  // régi projekt: alapértékek (visszafelé kompatibilis)
  const old = E.normalizeProject(JSON.parse(JSON.stringify({ format: 'taltosplc-project', version: 1, type: 'plc', device: { profile: 'esp32c6-supermini', pins: [] }, tags: [], blocks: [] })));
  assert.ok(old.device.mbServer && !old.device.mbServer.tcp && !old.device.mbServer.rtu && Array.isArray(old.device.conns));
});
test('bővíthető be- és kimenetek (Insert input/output, 0.7.0)', () => {
  const B = (k, pins, x) => Object.assign({ t: 'B', k, dt: E.BOX[k].dt || '', dt2: E.BOX[k].dt2 || '', inst: '', pins }, x || {});
  // beszúrás / törlés átszámozással; CALCULATE képlete és SWITCH összehasonlításai követik
  const calc = B('CALCULATE', { IN1: '1', IN2: '2', OUT: '%MW0' }, { n: 2, expr: 'IN1 * 10 + IN2' });
  assert.ok(E.insertVarPin(calc, 0));
  assert.deepStrictEqual([calc.n, calc.pins.IN1, calc.pins.IN2, calc.pins.IN3, calc.expr], [3, undefined, '1', '2', 'IN2 * 10 + IN3']);
  assert.ok(E.removeVarPin(calc, 0)); assert.strictEqual(calc.expr, 'IN1 * 10 + IN2');
  const sw = B('SWITCH', { K: '%MW0', IN0: '1', IN1: '5', DEST0: 'A', DEST1: 'B', ELSE: 'C' }, { n: 2, cmps: ['==', '>='] });
  assert.ok(E.insertVarPin(sw, 1));
  assert.deepStrictEqual([sw.n, sw.pins.IN2, sw.pins.DEST2, sw.pins.IN1, sw.cmps], [3, '5', 'B', undefined, ['==', '==', '>=']]);
  assert.strictEqual(E.varPinIndex(sw, 'DEST2'), 2); assert.strictEqual(E.varPinIndex(sw, 'ELSE'), -1);
  const add = B('ADD', { IN1: '1', IN2: '2', OUT: '%MW0' });
  assert.ok(!E.removeVarPin(add, 0), 'ADD: legalább 2 bemenet');
  for (let i = 0; i < 14; i++) assert.ok(E.insertVarPin(add));
  assert.ok(!E.insertVarPin(add), 'ADD: legfeljebb 16 bemenet');
  // fordítás + VM: ADD/MUL/MIN/MAX/AND/OR/XOR n bemenettel, MOVE n kimenettel; túlcsordulás → ENO = 0
  const p = E.createProject();
  p.blocks[0].networks = [
    E.newNetwork([B('ADD', { IN1: '1', IN2: '2', IN3: '3', IN4: '4', OUT: '%MW0' }, { n: 4 })]),
    E.newNetwork([B('MUL', { IN1: '2', IN2: '3', IN3: '-4', OUT: '%MW2' }, { n: 3 })]),
    E.newNetwork([B('MIN', { IN1: '7', IN2: '-3', IN3: '5', OUT: '%MW4' }, { n: 3 })]),
    E.newNetwork([B('MAX', { IN1: '1.5', IN2: '9.25', IN3: '-2.0', OUT: '%MD8' }, { n: 3, dt: 'Real' })]),
    E.newNetwork([B('OR_W', { IN1: '16#0001', IN2: '16#0010', IN3: '16#0100', OUT: '%MW12' }, { n: 3 })]),
    E.newNetwork([B('XOR_W', { IN1: '16#00FF', IN2: '16#0F0F', IN3: '16#0001', OUT: '%MW14' }, { n: 3 })]),
    E.newNetwork([B('MOVE', { IN: '42', OUT1: '%MW16', OUT3: '%MW18' }, { n: 3 })]),
    E.newNetwork([B('ADD', { IN1: '30000', IN2: '30000', IN3: '-30000', OUT: '%MW20' }, { n: 3 }), { t: 'O', k: '=', op: '%M30.0' }]),
  ];
  const r = E.compileProject(p);
  assert.ok(r.ok, JSON.stringify(r.errors)); assert.strictEqual(r.minFirmware, '0.5.1');
  const vm = new E.VM(); vm.load(r.image); vm.scan(0, true);
  const w = (o) => { const v = (vm.mem[2][o] << 8) | vm.mem[2][o + 1]; return v > 32767 ? v - 65536 : v; };
  assert.deepStrictEqual([w(0), w(2), w(4), w(12), w(14), w(16), w(18)], [10, -24, -3, 0x111, 0xFF1, 42, 42]);
  assert.strictEqual(new DataView(vm.mem[2].buffer, vm.mem[2].byteOffset).getFloat32(8), 9.25);
  assert.strictEqual(w(20), 30000, 'lépésenként körbefordul: 60000 → -5536, -35536 → 30000');
  assert.strictEqual(vm.mem[2][30] & 1, 0, 'túlcsordulás → ENO = 0');
  // két bemenetnél marad a régi kép (régi firmware is futtatja)
  p.blocks[0].networks = [E.newNetwork([B('ADD', { IN1: '1', IN2: '2', OUT: '%MW0' }, { n: 2 })]), E.newNetwork([B('MOVE', { IN: '1', OUT1: '%MW2' })])];
  assert.strictEqual(E.compileProject(p).minFirmware, '0.2.0');
});

test('Kereszthivatkozások és kiosztási lista (0.11.0)', () => {
  const p = proj([['Start', 'Bool', '%I0.0'], ['Motor', 'Bool', '%Q0.0'], ['Szam', 'Int', '%MW10'], ['Nemhasznalt', 'Bool', '%M5.0']], [
    [NO('"Start"'), NC('%M2.1'), CO('=', '"Motor"')],
    [NO('"Motor"'), BX('TON', { PT: 'T#2s' }), CO('S', '%Q0.1')],
    [BX('ADD', { IN1: '"Szam"', IN2: '1', OUT: '%MW10' })],
    [BX('INC', { 'IN/OUT': '%MW12' })],
  ]);
  const c = E.compileProject(p);
  assert.ok(c.ok, JSON.stringify(c.errors));
  const x = E.crossRefs(p, c);
  const of = (k) => x.filter((r) => r.key === k);
  const motor = of('1:0:0:0');
  assert.deepStrictEqual(motor.map((r) => r.access).sort(), ['R', 'W']);
  assert.strictEqual(motor[0].name, '"Motor"'); assert.strictEqual(motor[0].addr, '%Q0.0');
  // a %MW10 a "Szam" néven és abszolút címmel is ugyanaz az objektum
  const mw = of('2:10:-:2');
  assert.deepStrictEqual(mw.map((r) => r.access).sort(), ['R', 'W']);
  assert.ok(mw.every((r) => r.name === '"Szam"'));
  assert.deepStrictEqual(of('2:12:-:2').map((r) => r.access), ['RW'], 'INC: olvasás és írás');
  assert.strictEqual(x.filter((r) => r.kind === 'inst').length, 1, 'az időzítő példánya');
  assert.strictEqual(motor[0].net, 0); assert.strictEqual(motor[1].net, 1);
  const a = E.assignmentList(p, c);
  assert.ok(a.I.get(0).bits[0].r && !a.I.get(0).bits[0].w);
  assert.ok(a.Q.get(0).bits[0].w && a.Q.get(0).bits[1].w);
  assert.ok(a.M.get(10).byte.w && a.M.get(10).byte.sizes.has(2));
  assert.ok(a.M.get(5).tags.indexOf('Nemhasznalt') >= 0, 'a változótábla foglalása is látszik');
  assert.ok(!a.M.get(5).bits[0].r, 'de a program nem használja');
});
test('Új elemi típusok: SInt, USInt, UInt, UDInt, LReal, Char, Date, TOD (0.12.0)', () => {
  // típusos állandók
  const k = (t) => E.parseOperand(t, null);
  assert.strictEqual(k('SINT#-5').type, E.T.SINT); assert.strictEqual(k('SINT#-5').value, -5);
  assert.ok(k('SINT#200').error, 'SInt tartomány');
  assert.strictEqual(k('UDINT#4000000000').value, 4000000000);
  assert.strictEqual(k('4000000000').type, E.T.UDINT, 'int32 fölötti egész = UDInt');
  assert.strictEqual(k("'A'").value, 65); assert.strictEqual(k("CHAR#'$41'").value, 65);
  assert.strictEqual(k('D#1990-01-01').value, 0); assert.strictEqual(k('DATE#2000-01-01').value, 3652);
  assert.ok(k('D#2026-02-30').error, 'nem létező nap');
  assert.strictEqual(k('TOD#12:30:15.250').value, 45015250);
  assert.strictEqual(k('LREAL#0.1').exact, 0.1);
  assert.strictEqual(E.formatValue(65, E.T.CHAR), "'A'");
  assert.strictEqual(E.formatValue(3652, E.T.DATE), 'D#2000-01-01');
  assert.strictEqual(E.formatValue(45015250, E.T.TOD), 'TOD#12:30:15.250');
  assert.deepStrictEqual(E.encodeValue(E.T.LREAL, 1.5), [0x3F, 0xF8, 0, 0, 0, 0, 0, 0]);
  // PLC-változók: az LReal %MD címen 8 bájtot foglal
  const p = proj([['L', 'LReal', '%MD100'], ['L2', 'LReal', '%MD108'], ['U', 'UInt', '%MW10'], ['S', 'SInt', '%MB12'], ['C', 'Char', '%MB13'], ['Dt', 'Date', '%MW14'], ['Td', 'Time_Of_Day', '%MD16'], ['Ud', 'UDInt', '%MD20'], ['B', 'Bool', '%M0.0']], [
    [BX('ADD', { IN1: '"L"', IN2: 'LREAL#0.1', OUT: '"L"' }, { dt: 'LReal' })],
    [BX('MUL', { IN1: '"L"', IN2: '"L"', OUT: '"L2"' }, { dt: 'LReal' })],
    [BX('ADD', { IN1: '"U"', IN2: 'UINT#30000', OUT: '"U"' }, { dt: 'UInt' })],
    [BX('SUB', { IN1: '"S"', IN2: '100', OUT: '"S"' }, { dt: 'SInt' })],
    [BX('ADD', { IN1: '"Ud"', IN2: 'UDINT#3000000000', OUT: '"Ud"' }, { dt: 'UDInt' })],
    [BX('MOVE', { IN: "'Z'", OUT1: '"C"' }, { dt: 'Char' })],
    [BX('MOVE', { IN: 'D#2026-12-19', OUT1: '"Dt"' }, { dt: 'Date' })],
    [BX('CMP_GT', { IN1: '"Td"', IN2: 'TOD#10:00:00' }, { dt: 'Time_Of_Day' }), CO('=', '"B"')],
  ]);
  const io = mk(p);
  assert.strictEqual(io.r.minFirmware, '0.10.0');
  io.set('"Td"', 11 * 3600000);
  io.scan(0); io.scan(10);
  assert.strictEqual(io.get('"L"'), 0.1 + 0.1, 'LReal: dupla pontosság (nem float)');
  assert.strictEqual(io.get('"L2"'), (0.1 + 0.1) * (0.1 + 0.1));
  assert.strictEqual(io.get('"U"'), 60000);
  assert.strictEqual(io.get('"S"'), 56, 'SInt: túlcsordulás körbefordul (-200 → 56)');
  assert.strictEqual(io.get('"Ud"'), (6000000000 % 4294967296));
  assert.strictEqual(E.formatValue(io.get('"C"'), E.T.CHAR), "'Z'");
  assert.strictEqual(E.formatValue(io.get('"Dt"'), E.T.DATE), 'D#2026-12-19');
  assert.strictEqual(io.get('"B"'), 1);
  // típushiba: LReal-ba Int-et nem lehet MOVE-olni, a HMI nem köt új típust
  const bad = E.compileProject(proj([['L', 'LReal', '%MD100'], ['I', 'Int', '%MW0']], [[BX('MOVE', { IN: '"I"', OUT1: '"L"' }, { dt: 'Int' })]]));
  assert.ok(!bad.ok);
  const bad2 = E.compileProject(proj([['L', 'LReal', '%MW100']], []));
  assert.ok(!bad2.ok && /8 bájt/.test(bad2.errors[0].msg));
  // DB-ben: LReal kezdőérték, Char, Date
  const q = proj([], [[BX('CONV', { IN: '"D".l', OUT: '"D".s' }, { dt: 'LReal', dt2: 'SInt' })]]);
  q.blocks.push({ name: 'D', type: 'DB', number: 1, vars: [{ name: 's', type: 'SInt' }, { name: 'l', type: 'LReal', start: '-3.75' }, { name: 'c', type: 'Char', start: "'x'" }, { name: 'd', type: 'Date', start: 'D#2026-12-19' }] });
  const qi = mk(q); qi.scan(0);
  const dm = qi.vm.mem[6];
  assert.strictEqual(dm[0], 0xFC, 'CONV LReal → SInt kerekít (-3,75 → -4)');
  assert.ok(Array.from(dm.slice(0, 32)).indexOf(120) > 0, "Char kezdőérték 'x'");
  assert.strictEqual(E.parsePtr('P#DB1.DBX0.0 LREAL 2').len, 16);
});
test('Struktúrák: PLC-adattípus, Struct, DTL, tömb struktúrából (0.13.0)', () => {
  const p = proj([['I', 'Int', '%MW10'], ['X', 'Bool', '%M0.0']], []);
  p.types = [{ id: 'u1', name: 'Motor', members: [{ name: 'On', type: 'Bool', start: 'TRUE' }, { name: 'Speed', type: 'Int', start: '5' }, { name: 'T', type: 'DTL' }, { name: 'Hist', type: 'Array[0..3] of Int', start: '1;2' }] }];
  p.blocks.push({ name: 'D', type: 'DB', number: 1, vars: [{ name: 'M1', type: '"Motor"', starts: { Speed: '77', 'T.YEAR': '2026' } }, { name: 'M2', type: '"Motor"' }, { name: 'Ms', type: 'Array[1..3] of "Motor"' },
    { name: 'St', type: 'Struct', members: [{ name: 'a', type: 'Int', start: '3' }, { name: 'b', type: 'Bool' }, { name: 'In', type: 'Struct', members: [{ name: 'z', type: 'LReal', start: '0.5' }] }] }] });
  p.blocks.push({ name: 'Fb', type: 'FB', number: 1, lang: 'LAD', iface: { Input: [], Output: [], InOut: [], Static: [{ name: 'Mot', type: '"Motor"', starts: { Speed: '9' } }], Temp: [{ name: 'Tm', type: 'DTL' }] },
    networks: [E.newNetwork([BX('ADD', { IN1: '#Mot.Speed', IN2: '1', OUT: '#Mot.Speed' })]), E.newNetwork([BX('MOVE', { IN: '#Mot.T', OUT1: '#Tm' }), CO('=', '%M1.0')])] });
  p.blocks.push({ name: 'Fb_DB', type: 'DB', number: 2, instanceOf: 'Fb' });
  p.blocks[0].networks = [
    [BX('MOVE', { IN: '"D".M1', OUT1: '"D".Ms[2]' })],
    [BX('ADD', { IN1: '"D".Ms[2].Speed', IN2: '1', OUT: '"D".M2.Speed' })],
    [BX('MOVE', { IN: '"D".Ms["I"].Hist[1]', OUT1: '"D".St.a' })],
    [NO('"D".Ms[3].On'), CO('=', '"X"')],
    [{ t: 'B', k: 'CALL', block: 'Fb', inst: 'Fb_DB', pins: {} }],
  ].map((items) => E.newNetwork(items));
  const io = mk(p);
  io.set('"I"', 2);
  io.scan(0);
  assert.strictEqual(io.get('"D".M1.Speed'), 77, 'kezdőérték a DB-ben felülírva');
  assert.strictEqual(io.get('"D".M1.T.YEAR'), 2026);
  assert.strictEqual(io.get('"D".M2.T.YEAR'), 1970, 'DTL alapérték');
  assert.strictEqual(io.get('"D".Ms[2].Speed'), 77, 'MOVE: teljes struktúra');
  assert.strictEqual(io.get('"D".M2.Speed'), 78);
  assert.strictEqual(io.get('"D".St.a'), 2, 'változó indexű struktúraelem tagjának tömbeleme');
  assert.strictEqual(io.get('"D".St.In.z'), 0.5, 'beágyazott Struct');
  assert.strictEqual(io.get('"X"'), 1, 'Bool tag struktúratömbben');
  assert.strictEqual(io.get('"Fb_DB".Mot.Speed'), 10, 'FB Static UDT, alapérték felülírva, példány-DB-ből olvasva');
  assert.strictEqual(E.parseVarType('"Motor"').st.size, 24);
  // hibák
  const err = (pins) => { const q = JSON.parse(JSON.stringify(p)); q.blocks[0].networks = [E.newNetwork([BX('MOVE', pins)])]; return E.compileProject(q).errors.map((e) => e.msg).join(' | '); };
  assert.ok(/típusban nincs ilyen tag/.test(err({ IN: '"D".M1.Nincs', OUT1: '%MW0' })));
  assert.ok(/eltérő adattípus/.test(err({ IN: '"D".M1', OUT1: '"D".St' })));
  assert.ok(/típuseltérés/.test(err({ IN: '"D".M1', OUT1: '%MW0' })) || /struktúrát csak/.test(err({ IN: '"D".M1', OUT1: '%MW0' })));
  const q = JSON.parse(JSON.stringify(p)); q.types.push({ id: 'u2', name: 'Kor', members: [{ name: 'k', type: '"Kor"' }] });
  assert.ok(/önmagát/.test(E.compileProject(q).errors.map((e) => e.msg).join('|')), 'önhivatkozó típus');
  // lapított nevek a kereszthivatkozásban
  const x = E.crossRefs(p, io.r);
  assert.ok(x.some((r) => r.name === '"D".M1.Speed' || r.name === '"D".Ms[2].Speed'));
});
test('String és szövegutasítások (0.13.0, fw 0.11.0)', () => {
  const p = proj([['N', 'Int', '%MW10'], ['X', 'Bool', '%M0.0'], ['C', 'Char', '%MB20']], []);
  p.blocks.push({ name: 'D', type: 'DB', number: 1, vars: [{ name: 'a', type: 'String[10]', start: "'Hello'" }, { name: 'b', type: 'String', start: 'World' }, { name: 'c', type: 'String[8]' },
    { name: 'arr', type: 'Array[0..2] of String[4]', start: "'ab';'cd'" }, { name: 'n', type: 'Int' }, { name: 'p', type: 'Int' }, { name: 'm', type: 'String[20]' }] });
  const S = (k, pins, x) => BX(k, pins, x);
  p.blocks[0].networks = [
    [S('CONCAT', { IN1: '"D".a', IN2: "' & '", OUT: '"D".m' })], [S('CONCAT', { IN1: '"D".m', IN2: '"D".b', OUT: '"D".m' })],
    [S('S_MOVE', { IN: '"D".m', OUT: '"D".c' })], [S('LEN', { IN: '"D".m', OUT: '"D".n' })], [S('FIND', { IN1: '"D".m', IN2: "'Wor'", OUT: '"D".p' })],
    [S('S_CONV', { IN: '-123', OUT: '"D".arr[2]' }, { dt: 'Int', dt2: 'String' })], [S('S_CONV', { IN: "' 42x'", OUT: '"N"' }, { dt: 'String', dt2: 'Int' })],
    [S('CMP_LT', { IN1: '"D".arr[0]', IN2: '"D".arr[1]' }, { dt: 'String' }), CO('=', '"X"')], [S('S_CONV', { IN: '"D".b', OUT: '"C"' }, { dt: 'String', dt2: 'Char' })],
    [S('MID', { IN: '"D".m', L: '3', P: '2', OUT: '"D".arr[1]' })],
  ].map((items) => E.newNetwork(items));
  const io = mk(p);
  assert.strictEqual(io.r.minFirmware, '0.11.0');
  io.scan(0);
  const str = (t) => E.formatValue(io.get(t), E.T.STRING);
  assert.strictEqual(str('"D".m'), "'Hello & World'");
  assert.strictEqual(str('"D".c'), "'Hello & '", 'S_MOVE: a cél hosszára vágva');
  assert.strictEqual(str('"D".arr[2]'), "'-123'");
  assert.strictEqual(str('"D".arr[1]'), "'ell'");
  assert.strictEqual(io.get('"D".n'), 13); assert.strictEqual(io.get('"D".p'), 9);
  assert.strictEqual(io.get('"N"'), 42); assert.strictEqual(io.get('"X"'), 1); assert.strictEqual(io.get('"C"'), 87);
  // hibák: String PLC-változó, túl hosszú kezdőérték, Temp, S_CONV szám→szám
  assert.ok(!E.compileProject(proj([['S', 'String', '%MW0']], [])).ok);
  const q = proj([], []); q.blocks.push({ name: 'D', type: 'DB', number: 1, vars: [{ name: 's', type: 'String[2]', start: "'abc'" }] });
  assert.ok(/hosszabb/.test(E.compileProject(q).errors.map((e) => e.msg).join('|')));
  const r = proj([], [[S('S_CONV', { IN: '1', OUT: '%MW0' }, { dt: 'Int', dt2: 'Int' })]]);
  assert.ok(/String legyen/.test(E.compileProject(r).errors.map((e) => e.msg).join('|')));
  assert.strictEqual(E.parseOperand("'it''s'", null).bytes.length, 4);
  assert.strictEqual(E.formatString([104, 39, 10]), "'h$'$0A'");
});
test('Dátum- és időutasítások, PLC-óra (0.14.0, fw 0.12.0)', () => {
  const p = proj([['X', 'Bool', '%M0.0'], ['Y', 'Bool', '%M0.1'], ['R', 'Int', '%MW10'], ['T1', 'Time', '%MD20'], ['DA', 'Date', '%MW30'], ['TD', 'Time_Of_Day', '%MD32'], ['N', 'DInt', '%MD40'], ['TK', 'Time', '%MD44']], []);
  p.blocks.push({ name: 'D', type: 'DB', number: 1, vars: [{ name: 'now', type: 'DTL' }, { name: 'loc', type: 'DTL' }, { name: 'a', type: 'DTL' }, { name: 'b', type: 'DTL' }, { name: 'c', type: 'DTL' }, { name: 'set', type: 'DTL' }] });
  const S = (k, pins, x) => BX(k, pins, x);
  p.blocks[0].networks = [
    [S('RD_SYS_T', { RET_VAL: '"R"', OUT: '"D".now' })], [S('RD_LOC_T', { OUT: '"D".loc' })],
    [S('T_ADD', { IN1: 'DTL#2026-12-31-23:00:00', IN2: 'T#2h30m', OUT: '"D".a' }, { dt: 'DTL' })],
    [S('T_SUB', { IN1: 'TOD#01:00:00', IN2: 'T#2h', OUT: '"TD"' }, { dt: 'Time_Of_Day' })],
    [S('T_DIFF', { IN1: '"D".a', IN2: 'DTL#2026-12-31-23:00:00', OUT: '"T1"' }, { dt: 'DTL' })],
    [S('T_CONV', { IN: '"D".a', OUT: '"DA"' }, { dt: 'DTL', dt2: 'Date' })],
    [S('T_COMBINE', { IN1: 'D#2024-02-29', IN2: 'TOD#12:34:56.789', OUT: '"D".b' })],
    [S('T_CONV', { IN: '"T1"', OUT: '"N"' }, { dt: 'Time', dt2: 'DInt' })],
    [S('CMP_GT', { IN1: '"D".a', IN2: '"D".b' }, { dt: 'DTL' }), CO('=', '"X"')],
    [S('TIME_TCK', { RET_VAL: '"TK"' })],
    [{ t: 'C', k: 'NO', op: '"Y"' }, S('WR_SYS_T', { IN: 'DTL#2030-05-06-07:08:09', RET_VAL: '"R"' })],
  ].map((items) => E.newNetwork(items));
  const io = mk(p);
  assert.strictEqual(io.r.minFirmware, '0.12.0');
  const dtl = (t) => { const o = E.parseOperand(t, io.r.symCtx || io.r.symbols); return E.formatDtl(Array.from(io.vm.mem[6].subarray(o.offset, o.offset + 12))); };
  io.scan(1000);
  assert.strictEqual(dtl('"D".now'), 'DTL#2012-01-01-00:00:01', 'beállítatlan óra: 2012-01-01');
  assert.strictEqual(dtl('"D".loc'), 'DTL#2012-01-01-01:00:01', 'UTC+1 télen');
  assert.strictEqual(dtl('"D".a'), 'DTL#2027-01-01-01:30:00');
  assert.strictEqual(io.get('"TD"'), 23 * 3600000, 'TOD körbefordul');
  assert.strictEqual(io.get('"T1"'), 9000000); assert.strictEqual(io.get('"N"'), 9000000);
  assert.strictEqual(io.get('"DA"'), Math.round((Date.UTC(2027, 0, 1) - Date.UTC(1990, 0, 1)) / 86400000));
  assert.strictEqual(dtl('"D".b'), 'DTL#2024-02-29-12:34:56.789');
  assert.strictEqual(io.get('"X"'), 1);
  assert.strictEqual(io.get('"TK"'), 1000);
  // nyári idő (júliusban UTC+2), WR_SYS_T
  io.vm.setClock(Date.UTC(2026, 6, 1, 10, 0, 0), 2000);
  io.scan(2000);
  assert.strictEqual(dtl('"D".loc'), 'DTL#2026-07-01-12:00:00');
  io.set('"Y"', 1); io.scan(3000); io.set('"Y"', 0);
  assert.strictEqual(io.get('"R"'), 0); assert.ok(io.vm.clkWritten);
  io.scan(4000);
  assert.strictEqual(dtl('"D".now'), 'DTL#2030-05-06-07:08:10');
  // hibás DTL → RET_VAL 16#8082 (hónap)
  const q = proj([['R', 'Int', '%MW10']], []);
  q.blocks.push({ name: 'D', type: 'DB', number: 1, vars: [{ name: 'x', type: 'DTL' }] });
  q.blocks[0].networks = [E.newNetwork([S('WR_SYS_T', { IN: '"D".x', RET_VAL: '"R"' })])];
  const io2 = mk(q); io2.vm.mem[6][2] = 13; io2.scan(0);
  assert.strictEqual(io2.get('"R"') & 0xFFFF, 0x8082);
  // fordítási hibák: nem DTL a DTL lábon, rossz T_CONV-pár, hibás időzóna
  const bad = proj([['R', 'Int', '%MW10']], [[S('RD_SYS_T', { OUT: '"R"' })], [S('T_CONV', { IN: '1', OUT: '"R"' }, { dt: 'Date', dt2: 'Time' })]]);
  const msgs = E.compileProject(bad).errors.map((e) => e.msg).join('|');
  assert.ok(/DTL kell/.test(msgs) && /T_CONV/.test(msgs), msgs);
  const tzp = proj([], []); tzp.device.clock = { off: 900 };
  assert.ok(/Pontos idő/.test(E.compileProject(tzp).errors.map((e) => e.msg).join('|')));
  // időzóna a programképben (TMZ1) – a VM ezt használja
  const z = proj([], [[S('RD_LOC_T', { OUT: '"D".x' })]]); z.blocks.push({ name: 'D', type: 'DB', number: 1, vars: [{ name: 'x', type: 'DTL' }] });
  z.device.clock = { off: -300, dst: false, ntp: true, ntpServers: ['192.168.0.1'] };
  const zr = E.compileProject(z); assert.ok(zr.ok, JSON.stringify(zr.errors));
  const vm = new E.VM(); vm.load(zr.image); assert.strictEqual(vm.tz.off, -300); assert.strictEqual(vm.header.ntp.servers[0], '192.168.0.1');
});
test('Megszakítás-OB-k: ciklikus, késleltetett, hardveres, időhiba (0.15.0, fw 0.13.0)', () => {
  const p = proj([['Go', 'Bool', '%M0.0'], ['R', 'Int', '%MW10'], ['St', 'Word', '%MW12'], ['Cy', 'UDInt', '%MD14']], []);
  const S = (k, pins, x) => BX(k, pins, x);
  const ob = (name, number, nets, x) => Object.assign({ id: E.newId(), name, type: 'OB', number, lang: 'LAD', iface: {}, networks: nets.map((n) => E.newNetwork(n)) }, x || {});
  p.blocks.push(
    ob('Cyc', 30, [[S('INC', { 'IN/OUT': '%MW20' }, { dt: 'Int' })], [S('MOVE', { IN: '#Event_Count', OUT1: '%MW22' }, { dt: 'Int' })]], { cyclic: { cycleMs: 10, phaseMs: 0 } }),
    ob('Del', 20, [[S('INC', { 'IN/OUT': '%MW24' }, { dt: 'Int' })], [S('MOVE', { IN: '#Sign', OUT1: '%MW26' }, { dt: 'Word' })]]),
    ob('Hw', 40, [[S('INC', { 'IN/OUT': '%MW28' }, { dt: 'Int' })], [S('MOVE', { IN: '#IChannel', OUT1: '%MB30' }, { dt: 'USInt' })]]),
    ob('Terr', 80, [[S('INC', { 'IN/OUT': '%MW32' }, { dt: 'Int' })]]));
  p.device.pins = [{ addr: '%I0.3', kind: 'DI', gpio: 18, invert: false, pullup: false, hwRise: 40 }];
  p.blocks[0].networks = [
    E.newNetwork([{ t: 'C', k: 'P', op: '"Go"', mem: '%M1.0' }, S('SRT_DINT', { OB_NR: 'Del', DTIME: 'T#50ms', SIGN: 'W#16#ABCD', RET_VAL: '"R"' })]),
    E.newNetwork([S('QRY_DINT', { OB_NR: '20', STATUS: '"St"' })]),
    E.newNetwork([S('QRY_CINT', { OB_NR: '30', CYCLE: '"Cy"' })]),
  ];
  const io = mk(p);
  assert.strictEqual(io.r.minFirmware, '0.13.0');
  const W = (a) => io.get(a);
  io.vm.scan(1000, true);
  assert.strictEqual(W('%MW20'), 0, 'az első ciklikus hívás a ciklusidő után');
  io.scan(1010); assert.strictEqual(W('%MW20'), 1);
  io.scan(1045); assert.strictEqual(W('%MW20'), 2); assert.strictEqual(W('%MW22'), 2, 'Event_Count: 2 elmaradt indítás');
  assert.strictEqual(W('"Cy"'), 10000, 'QRY_CINT: 10 ms = 10000 µs');
  // késleltetett megszakítás
  io.set('"Go"', 1); io.scan(1050); assert.strictEqual(W('"R"'), 0); assert.strictEqual(W('"St"') & 4, 4, 'QRY_DINT: fut');
  io.scan(1090); assert.strictEqual(W('%MW24'), 0);
  io.scan(1101); assert.strictEqual(W('%MW24'), 1); assert.strictEqual(W('%MW26'), 0xABCD, 'Sign átadva');
  io.scan(1102); assert.strictEqual(W('"St"') & 4, 0, 'lejárt');
  // hardveres megszakítás: %I0.3 felfutó éle
  io.vm.mem[0][0] |= 8; io.scan(1103); assert.strictEqual(W('%MW28'), 1); assert.strictEqual(W('%MB30'), 3, 'IChannel = 3');
  io.scan(1104); assert.strictEqual(W('%MW28'), 1, 'csak élre');
  io.vm.mem[0][0] &= ~8; io.scan(1105); assert.strictEqual(W('%MW28'), 1, 'lefutó él nincs beállítva');
  // időhiba
  assert.ok(io.vm.timeError(1, 1)); io.scan(1106); assert.strictEqual(W('%MW32'), 1);
  // megszakítás ciklus közben (gazda órája): egy hosszú ciklusban többször is lefut
  const q = proj([], []);
  q.blocks.push(ob('Cyc', 31, [[S('INC', { 'IN/OUT': '%MW40' }, { dt: 'Int' })]], { cyclic: { cycleMs: 1, phaseMs: 0 } }));
  q.blocks[0].networks = Array.from({ length: 40 }, () => E.newNetwork([S('ADD', { IN1: '%MW50', IN2: '1', OUT: '%MW50' }, { dt: 'Int' })]));
  const io2 = mk(q); let clk = 0;
  io2.vm.irqHook = () => (clk += 1);
  io2.vm.scan(0, true); io2.scan(0);
  assert.ok(io2.get('%MW40') >= 2, 'ciklus közben is: ' + io2.get('%MW40'));
  // hibák: rossz OB-szám, ciklusidő
  const bad = proj([], []); bad.blocks.push(ob('X', 50, [[]]), ob('C', 32, [[]], { cyclic: { cycleMs: 5, phaseMs: 9 } }));
  const msgs = E.compileProject(bad).errors.map((e) => e.msg).join('|');
  assert.ok(/ilyen szervezőblokk nincs/.test(msgs) && /fáziseltolás/.test(msgs), msgs);
});
test('TIA-szerű példányok: látható IEC_Timer DB, multipéldány, FB az FB-ben, -(PT)- (0.16.0, fw 0.14.0)', () => {
  const p = proj([['Go', 'Bool', '%M0.0'], ['Up', 'Bool', '%M0.1']], []);
  const V = (name, type, x) => Object.assign({ name, type, default: '', comment: '' }, x || {});
  p.blocks.push(
    { id: E.newId(), name: 'IEC_Timer_0_DB', type: 'DB', number: 5, instanceOf: 'IEC_TIMER' },
    { id: E.newId(), name: 'Cnt_DB', type: 'DB', number: 6, instanceOf: 'IEC_COUNTER' },
    { id: E.newId(), name: 'Adat', type: 'DB', number: 7, vars: [V('T2', 'TON_TIME'), V('n', 'Int')] },
    { id: E.newId(), name: 'Motor', type: 'FB', number: 1, lang: 'LAD', iface: { Input: [V('Be', 'Bool')], Output: [V('Ki', 'Bool'), V('Db', 'Int')], InOut: [], Static: [V('T', 'TON_TIME'), V('C', 'IEC_COUNTER'), V('E', 'R_TRIG')], Temp: [] },
      networks: [E.newNetwork([NO('#Be'), BX('TON', { PT: 'T#50ms', ET: '' }, { inst: '#T' }), CO('=', '#Ki')]),
        E.newNetwork([NO('#Be'), BX('R_TRIG', {}, { inst: '#E' }), BX('CTU', { R: '', PV: '100', CV: '#Db' }, { inst: '#C', dt: 'Int' })])] },
    { id: E.newId(), name: 'Gep', type: 'FB', number: 2, lang: 'LAD', iface: { Input: [V('Start', 'Bool')], Output: [V('K1', 'Bool'), V('K2', 'Bool')], InOut: [], Static: [V('M1', '"Motor"'), V('M2', '"Motor"')], Temp: [] },
      networks: [E.newNetwork([{ t: 'B', k: 'CALL', block: 'Motor', inst: '#M1', pins: { Be: '#Start', Ki: '#K1' } }]),
        E.newNetwork([{ t: 'B', k: 'CALL', block: 'Motor', inst: '#M2', pins: { Be: '#M1.Ki', Ki: '#K2' } }])] },
    { id: E.newId(), name: 'Gep_DB', type: 'DB', number: 8, instanceOf: 'Gep' });
  p.blocks[0].networks = [
    E.newNetwork([NO('"Go"'), BX('TON', { PT: 'T#100ms', ET: '' }, { inst: 'IEC_Timer_0_DB' }), CO('=', '%M1.0')]),
    E.newNetwork([NO('"Up"'), BX('CTU', { R: '', PV: '3', CV: '' }, { inst: '"Cnt_DB"', dt: 'Int' }), CO('=', '%M1.1')]),
    E.newNetwork([NO('"Go"'), { t: 'O', k: 'TON', inst: '"Adat".T2', pt: 'T#30ms' }]),
    E.newNetwork([NO('%M2.0'), { t: 'O', k: 'PT', inst: 'IEC_Timer_0_DB', pt: 'T#20ms' }]),
    E.newNetwork([{ t: 'B', k: 'CALL', block: 'Gep', inst: 'Gep_DB', pins: { Start: '"Go"', K1: '%M3.0', K2: '%M3.1' } }]),
  ];
  const io = mk(p);
  assert.strictEqual(io.r.minFirmware, '0.14.0');
  io.vm.scan(1000, true);
  io.set('"Go"', 1); io.scan(1010);
  assert.strictEqual(io.get('"IEC_Timer_0_DB".PT'), 100, 'a PT a példányban');
  assert.strictEqual(io.get('"IEC_Timer_0_DB".IN'), 1);
  io.scan(1060); assert.strictEqual(io.get('"Adat".T2.Q'), 1, '-(TON)- a globális DB tagjában');
  assert.strictEqual(io.get('%M3.0'), 1, 'multipéldány: Gep.M1.T lejárt (50 ms)'); assert.strictEqual(io.get('%M3.1'), 0, 'M2 még nem');
  assert.strictEqual(io.get('"Gep_DB".M1.T.Q'), 1); assert.strictEqual(io.get('"Gep_DB".M2.T.IN'), 1);
  io.scan(1111); assert.strictEqual(io.get('%M3.1'), 1); assert.strictEqual(io.get('%M1.0'), 1);
  assert.strictEqual(io.get('"Gep_DB".M1.Db'), 1, 'R_TRIG + CTU a multipéldányban');
  assert.ok(io.get('"IEC_Timer_0_DB".ET') === 100);
  for (let k = 0; k < 3; k++) { io.set('"Up"', 1); io.scan(1200 + k * 2); io.set('"Up"', 0); io.scan(1201 + k * 2); }
  assert.strictEqual(io.get('"Cnt_DB".CV'), 3); assert.strictEqual(io.get('%M1.1'), 1);
  io.set('%M2.0', 1); io.scan(1300); assert.strictEqual(io.get('"IEC_Timer_0_DB".PT'), 20, '-(PT)- betöltötte az időtartamot');
  // hibák: rossz típus, FB-típus nem Static-ban, rejtett példány -(PT)-
  const q = proj([], [[NO('%M0.0'), BX('TON', { PT: 'T#1s', ET: '' }, { inst: 'Cnt_DB' })], [NO('%M0.0'), { t: 'O', k: 'PT', inst: 'Rejtett', pt: 'T#1s' }], [NO('%M0.0'), BX('TON', { PT: 'T#1s', ET: '' }, { inst: 'Rejtett' })]]);
  q.blocks.push({ id: E.newId(), name: 'Cnt_DB', type: 'DB', number: 6, instanceOf: 'IEC_COUNTER' }, { id: E.newId(), name: 'F', type: 'FB', number: 3, lang: 'LAD', iface: { Input: [V('X', '"F"')], Output: [], InOut: [], Static: [], Temp: [] }, networks: [] });
  const msgs = E.compileProject(q).errors.map((e) => e.msg).join(' | ');
  assert.ok(/IEC_TIMER kell/.test(msgs) && /rejtett példány/.test(msgs) && /csak FB Static/.test(msgs), msgs);
});
test('Szimulált CPU (Táltos SIM): modulsor, címek, CPU-váltás (0.18.0)', () => {
  const T = require('../app/src/core.js'), plc = T.createPlc(T.SIM_CPU, 'PLC_1'), d = plc.device;
  assert.ok(T.isVirtual(d) && T.hasRs485(d)); assert.strictEqual(d.pins.length, 128); assert.strictEqual(d.pins[63].addr, '%I7.7'); assert.strictEqual(d.pins[127].addr, '%Q7.7');
  const run = (nets, tags) => { plc.blocks[0].networks = nets.map((n) => T.newNetwork(n)); plc.tags = tags || []; return T.compileProject(plc); };
  // teljes kiépítés: 512 DI / 512 DQ, az utolsó csatorna is működik; több modul már nem fér el
  while (T.addModule(d, 'DI32')); while (T.addModule(d, 'DQ32'));
  assert.strictEqual(d.modules.length, 32); assert.strictEqual(d.pins.filter((p) => p.kind === 'DI').length, 512); assert.ok(d.pins.some((p) => p.addr === '%Q63.7')); assert.strictEqual(T.addModule(d, 'AI8'), null);
  let r = run([[NO('%I63.7'), CO('=', '%Q63.7')]]); assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.image[6] | r.image[7] << 8, 0, 'a programképben nincs láb');
  let vm = new T.VM(); vm.load(r.image); vm.setBit(0, 63, 7, 1); vm.scan(0, true); assert.strictEqual(vm.getBit(1, 63, 7), 1);
  // nagy program: a valódi lap korlátja fölött is lefordul és fut, az áramút-követéssel együtt
  const big = Array.from({ length: 1500 }, (_, i) => [NO(`%I${(i >> 3) % 64}.${i & 7}`), CO('=', `%Q${(i >> 3) % 64}.${i & 7}`)]);
  r = run(big); assert.deepStrictEqual(r.errors, []); assert.ok(r.image.length > 16384 && r.image.length < T.maxImageOf(d), String(r.image.length));
  vm = new T.VM(); vm.load(r.image); vm.setBit(0, 63, 3, 1); assert.ok(vm.scan(0, true)); assert.strictEqual(vm.getBit(1, 63, 3), 1);
  const real = T.createPlc('taltos-s3', 'R'); real.blocks[0].networks = big.map((n) => T.newNetwork(n)); assert.ok(T.compileProject(real).errors.some((e) => /túl nagy/.test(e.msg)), 'valódi lapon marad a korlát');
  // ütköző és kilógó modul: hiba a modul megjelölésével
  T.setCpu(plc, 'esp32c6-supermini'); assert.ok(!T.isVirtual(d) && !d.modules && d.pins.some((p) => p.addr === '%I0.0' && +p.gpio === 18));
  T.setCpu(plc, T.SIM_CPU, ['%I40.2', '%Q9.0', '%IW2', '%M3.0']);
  assert.ok(d.pins.some((p) => p.addr === '%I40.2') && d.pins.some((p) => p.addr === '%Q9.0') && d.modules.length === 6, 'a modulsor a használt címekig bővül');
  d.modules[1].at = 2; T.syncRack(d); r = run([[NO('%I0.0'), CO('=', '%Q0.0')]]); assert.ok(r.errors.some((e) => e.mod && /ütköznek/.test(e.msg)));
  d.modules[1].at = 62; T.syncRack(d); assert.ok(T.compileProject(plc).errors.some((e) => e.mod === d.modules[1].id && /nem fér el/.test(e.msg)));
  d.modules[1].at = 4; T.syncRack(d); assert.deepStrictEqual(T.compileProject(plc).errors, []);
  // mentés és megnyitás: a csatornák megjegyzése és megszakítása megmarad, a régi projekt CPU-ja nem változik
  d.pins.find((p) => p.addr === '%I4.1').comment = 'Szint'; const sol = T.createSolution('S'); sol.devices.push(plc);
  const q = T.normalizeSolution(JSON.parse(JSON.stringify(sol))).devices[0]; assert.strictEqual(q.device.pins.find((p) => p.addr === '%I4.1').comment, 'Szint'); assert.deepStrictEqual(T.compileProject(q).errors, []);
  // más CPU-n nem jelenik meg a modulsor
  assert.ok(!T.isVirtual(T.normalizeProject(T.createProject()).device));
});
test('Eszközök funkcióblokkjai: hardverazonosító, DPRD_DAT / DPWR_DAT, leíróból jövő FB (0.23.0, fw 0.15.0)', () => {
  const T = require('../app/src/core.js');
  const sol = T.normalizeSolution(T.createSolution('FB')); const plc = T.createPlc(T.SIM_CPU, 'PLC_1'); sol.devices.push(plc);
  const add = (id, conn) => { const d = T.createFieldDevice(sol, T.findTdd(sol, id)); d.conn = conn; d.ip = conn === 'eth' ? T.SIM_DEVS[id].ip : ''; d.master = plc.id; sol.devices.push(d); T.assignFieldAddrs(sol, plc, d); return d; };
  const f = add('taltos-sim-futes', 'eth'), p = add('taltos-sim-para', 'rtu'), xy = add('xy-md02', 'rtu');
  const hw = T.hwConstsOf(sol, plc);
  assert.deepStrictEqual(hw.map((h) => [h.name, h.id, h.iLen, h.qLen, h.rd, h.wr]), [[f.name + '~IO', 256, 4, 2, 1, 1], [p.name + '~IO', 257, 4, 2, 1, 2], [xy.name + '~IO', 258, 4, 0, 1, 0]]);
  xy.scaleAddr = '%MD100';
  // az azonosító átnevezéskor marad, másolatnál (azonos azonosító) új lesz
  assert.strictEqual(T.normalizeSolution(JSON.parse(JSON.stringify(sol))).devices.find((d) => d.id === p.id).hwId, 257);
  // minden beépített leíró blokkja érvényes és önálló
  for (const t of T.BUILTIN_TDD) { const v = T.validateTdd(JSON.parse(JSON.stringify(t))); assert.deepStrictEqual(v.errors || v, [], t.id); }
  const tdd = (d) => T.findTdd(sol, d.tdd);
  const b1 = T.addLibBlock(plc, tdd(f), 'SIMF_Futes'), b2 = T.addLibBlock(plc, tdd(p), 'SIMP_Parasitas'), b3 = T.addLibBlock(plc, tdd(xy), 'XYMD02_Homero');
  assert.ok(b1.added && !T.addLibBlock(plc, tdd(f), 'SIMF_Futes').added); assert.deepStrictEqual(b1.block.lib, { tdd: 'taltos-sim-futes', name: 'SIMF_Futes', version: '1.0' });
  const ob = plc.blocks.find((b) => b.type === 'OB');
  const db = (name, fb, number) => plc.blocks.push({ id: T.newId(), type: 'DB', name, number, instanceOf: fb.id, vars: [] });
  const ref = (fb) => fb.block.name;
  db('D1', b1.block, 11); db('D2', b2.block, 12); db('D3', b3.block, 13);
  plc.blocks.filter((b) => b.instanceOf).forEach((b) => { b.instanceOf = plc.blocks.find((x) => x.id === b.instanceOf).name; });
  const call = (fb, inst, pins) => T.newNetwork([{ t: 'B', k: 'CALL', id: T.newId(), dt: '', block: ref(fb), inst, pins }]);
  ob.networks = [call(b1, 'D1', { LADDR: `"${f.name}~IO"`, Enged: '%M0.0', Alapjel: '%MD10', Teljesitmeny: '%MD20', Allapot: '%MW30', DiagId: '%MW32', Uzem: '%M1.0', Hiba: '%M1.1' }),
    call(b2, 'D2', { LADDR: `"${p.name}~IO"`, Enged: '%M0.0', Alapjel: '50.0', Teljesitmeny: '%MD24', Allapot: '%MW34' }),
    call(b3, 'D3', { LADDR: `"${xy.name}~IO"`, Homerseklet: '%MD40', Paratartalom: '%MD44', Ervenyes: '%M1.2', Hiba: '%M1.3', DiagId: '%MW48' })];
  const c = T.compileProject(plc, T.plcContext(sol, plc));
  assert.deepStrictEqual(c.errors.map((e) => e.msg), []); assert.strictEqual(c.minFirmware, '0.15.0');
  const vm = new T.VM(); vm.load(c.image); assert.strictEqual(vm.header.hwi.length, 3);
  const M = vm.mem[2], w = (o) => M[o] << 8 | M[o + 1], rl = (o) => new DataView(M.buffer, M.byteOffset).getFloat32(o);
  const devs = [f, p].map((d) => ({ conn: d.conn, slave: d.slave, ip: d.ip, sim: T.simDevice(d.tdd) }));
  let now = 1000; const run = (s, o) => { for (let i = 0; i < s * 10; i++) { now += 100; for (const d of devs) T.simDevStep(d.sim, 0.1, Object.assign({ power: true, en: true }, o)); T.simComm([{ plc, vm, run: true, devs }], now); vm.scan(now * 1000); if (vm.error) throw new Error(vm.error); } };
  vm.mem[0][T.parseAddress(f.statusAddr).offset] = 0xFF;
  vm.scan(now * 1000); assert.deepStrictEqual([w(30), w(32), M[1] & 2], [0x7002, 0x80C0, 0]);     // még nincs adat
  M[0] = 1; new DataView(M.buffer, M.byteOffset).setFloat32(10, 150);                                 // 150 % → 100 %
  run(3); assert.deepStrictEqual([rl(20), rl(24), w(30), w(32), M[1] & 3], [3000, 1000, 0x7002, 0, 1]);
  run(2, { en: false }); assert.deepStrictEqual([rl(20), w(30), M[1] & 2], [0, 0x8402, 0]);
  run(8, { power: false }); assert.deepStrictEqual([w(30), w(32), M[1] & 2], [0x8600, 0x80A0, 2]);
  run(8); assert.strictEqual(w(30), 0x7002); M[0] = 0; run(5); assert.strictEqual(rl(20), 0);
  // XY-MD02: skálázás, hiba esetén az utolsó érték marad
  const xi = T.parseAddress(xy.iAddr).offset, xs = T.parseAddress(xy.statusAddr).offset;
  const set = (st) => { vm.mem[0].set([0xFF, 0xCE, 1, 0xC4], xi); vm.mem[0][xs] = st; vm.scan(now * 1000); };
  set(0); assert.ok(Math.abs(rl(40) + 5) < 1e-5 && Math.abs(rl(44) - 45.2) < 1e-4); assert.strictEqual(M[1] & 12, 4);
  set(1); assert.ok(Math.abs(rl(44) - 45.2) < 1e-4); assert.deepStrictEqual([M[1] & 12, w(48)], [8, 0x80A0]);
  // hibák és figyelmeztetések
  const comp = (nets) => { ob.networks = nets; return T.compileProject(plc, T.plcContext(sol, plc)); };
  const dp = (k, pins) => comp([T.newNetwork([{ t: 'B', k, id: T.newId(), dt: '', pins }])]).errors.map((e) => e.msg).join('|');
  assert.ok(comp([call(b1, 'D1', {})]).warnings.some((x) => /hardverazonosító/.test(x.msg)));
  assert.ok(comp([call(b1, 'D1', { LADDR: `"${p.name}~IO"` })]).warnings.some((x) => /SIM-F eszközhöz készült/.test(x.msg)));
  assert.ok(/rövidebb/.test(dp('DPRD_DAT', { LADDR: `"${f.name}~IO"`, RECORD: '%MW50' })));
  assert.ok(/nincs kimeneti adata/.test(dp('DPWR_DAT', { LADDR: `"${xy.name}~IO"`, RECORD: '%MD50' })));
  assert.ok(/nincs 999 hardver/.test(dp('DPRD_DAT', { LADDR: '999', RECORD: '%MD50' })));
  assert.ok(/nincs bekötve/.test(dp('DPRD_DAT', {}))); assert.ok(/rendszerállandó/.test(dp('DPRD_DAT', { LADDR: '"Nincs~IO"', RECORD: '%MD50' })));
  assert.strictEqual(dp('DPRD_DAT', { LADDR: `"${f.name}~IO"`, RECORD: 'P#M50.0 BYTE 4' }), '');
  // leíróba tehető blokk: csak önálló lehet
  assert.strictEqual(T.libBlockProblem(T.libBlockFrom(b1.block)), ''); assert.ok(/csak a saját/.test(T.libBlockProblem({ name: 'x', networks: [T.newNetwork([{ t: 'C', k: 'NO', op: '%M0.0' }])] })));
  assert.ok(T.crossRefs(plc, c).length > 0);
});
test('A Studio két tere: a projekt tere, fiktív eszközök (0.22.0)', () => {
  const mk = (cpu, space) => { const s = E.createSolution('P'); if (space) s.space = space; s.devices.push(E.createPlc(cpu, 'PLC_1')); return s; };
  assert.strictEqual(E.normalizeSolution(mk('taltos-c6c')).space, undefined, 'régi projekt: a UI dönt');
  assert.strictEqual(E.normalizeSolution(mk('taltos-c6c', 'xyz')).space, undefined);
  for (const k of ['sim', 'plc']) assert.strictEqual(E.normalizeSolution(mk('taltos-c6c', k)).space, k);
  // fiktív eszközzel mindig Gyakorlótér, és semmi nem vész el
  const a = mk('taltos-c6c', 'plc'); a.devices.push(E.createPlc(E.SIM_CPU, 'PLC_2'), E.createSwitch(a, 'sw5'));
  a.devices.push(E.createFieldDevice(a, E.BUILTIN_TDD.find((t) => t.id === 'taltos-sim-futes'), 'F1'), E.createFieldDevice(a, E.BUILTIN_TDD.find((t) => t.id === 'xy-md02'), 'E1'));
  const n = E.normalizeSolution(JSON.parse(JSON.stringify(a)));
  assert.strictEqual(n.space, 'sim'); assert.strictEqual(n.devices.length, 5);
  assert.deepStrictEqual(E.fictiveOf(n).map((d) => (d.device ? d.device.name : d.name)), ['PLC_2', a.devices[2].name, 'F1']);
});
test('Klímavezérlők: szimulációs eszköz RS485-ön és Etherneten, switch (0.21.0)', () => {
  const T = require('../app/src/core.js');
  const sol = T.normalizeSolution(T.createSolution('Klima'));
  const plc = T.createPlc(T.SIM_CPU, 'PLC_1'); sol.devices.push(plc);
  assert.strictEqual(T.netIfOf(plc.device).medium, 'eth');
  const add = (id, conn) => { const d = T.createFieldDevice(sol, T.findTdd(sol, id)); d.conn = conn; d.ip = conn === 'eth' ? (T.SIM_DEVS[id] || { ip: '' }).ip : ''; d.master = plc.id; sol.devices.push(d); T.assignFieldAddrs(sol, plc, d); return d; };
  const f = add('taltos-sim-futes', 'eth'), p = add('taltos-sim-para', 'rtu');
  plc.tags = [f, p].flatMap((d) => T.fieldDeviceTags(sol, d));
  // Etherneten egy állapotbájt van, RS485-ön kérésenként egy
  assert.deepStrictEqual([T.fieldStatusCount(f, T.findTdd(sol, f.tdd)), T.fieldStatusCount(p, T.findTdd(sol, p.tdd))], [1, 2]);
  assert.ok(plc.tags.some((t) => t.name === f.name + '_Kesz' && t.type === 'Bool'));
  assert.ok(T.isSolution(JSON.parse(JSON.stringify(sol))));
  const c = T.compileProject(plc, T.plcContext(sol, plc));
  assert.deepStrictEqual(c.errors, []);
  const vm = new T.VM(); vm.load(c.image);
  assert.deepStrictEqual(vm.header.tcpLinks.map((x) => [x.ip, x.host, x.items.map((i) => i.fc)]), [['192.168.0.11', '', [4, 6]]]);
  const bus = T.busOf(vm, []);
  assert.deepStrictEqual([bus.items.length, bus.tcp.length, bus.tcp[0].ip], [2, 1, '192.168.0.11']);
  // a Studio szimulátora: a vezérlők maguk válaszolnak
  const devs = [f, p].map((d) => ({ conn: d.conn, slave: d.slave, ip: d.ip, sim: T.simDevice(d.tdd) }));
  const off = (a) => T.parseAddress(a).offset;
  const run = (s, state, en = true) => { for (let t = 0; t < s * 10; t++) { now += 100; for (const d of devs) T.simDevStep(d.sim, 0.1, { power: true, en }); T.simComm([{ plc, vm, run: state, devs }], now); } };
  let now = 1000;
  const rd = (d) => { const o = off(d.iAddr) + 2; return vm.mem[0][o] << 8 | vm.mem[0][o + 1]; }, wr = (d, v) => { const o = off(d.qAddr); vm.mem[1][o] = v >> 8; vm.mem[1][o + 1] = v & 255; };
  wr(f, 2500); wr(p, 9000); run(4, true);
  assert.deepStrictEqual([rd(f), rd(p)], [2500, 2000]);                     // a névleges érték fölé nem megy
  assert.strictEqual(vm.mem[0][off(f.iAddr)], 0b00111);                      // Kesz, Uzem, Engedely
  assert.deepStrictEqual([vm.mem[0][off(f.statusAddr)], vm.mem[0][off(p.statusAddr)]], [0, 0]);
  run(1, true, false); assert.strictEqual(rd(f), 0);                         // engedélyező jel nélkül áll
  run(3, true); assert.strictEqual(rd(f), 2500);
  run(5, false); assert.strictEqual(rd(f), 0); assert.strictEqual(vm.mem[0][off(f.iAddr)] & 16, 16);   // PLC STOP: felügyeleti idő
  // táp nélkül nem válaszol, ismeretlen regiszterre kivétel
  const x = T.simDevice('taltos-sim-szell'); assert.strictEqual(T.simDevPdu(x, [4, 0, 0, 0, 2]), null);
  T.simDevStep(x, 0.1, { power: true }); assert.deepStrictEqual(T.simDevPdu(x, [4, 0, 9, 0, 1]), [0x84, 2]);
  // hibák: nincs IP, foglalt IP, más hálózat, nem tud Ethernetet
  const err = () => T.plcContext(sol, plc).fieldErrors.filter((e) => !e.warn).map((e) => e.msg).join('|');
  assert.strictEqual(err(), '');
  f.ip = ''; assert.ok(/nincs IP-címe/.test(err())); f.ip = '192.168.5.9'; assert.ok(/más alhálózatban/.test(err())); f.ip = '192.168.0.11';
  const v = add('taltos-sim-szell', 'eth'); v.ip = f.ip; assert.ok(/IP-címet/.test(err())); v.ip = '192.168.0.13';
  const xy = add('xy-md02', 'eth'); xy.ip = '192.168.0.20'; assert.ok(/nincs Ethernet-portja/.test(err())); sol.devices.pop();
  assert.notStrictEqual(T.freePlcIp(sol, null), '192.168.0.11');
  // switch: három vezetékes eszköznél kell, az öt port elfogyhat
  const sn = T.addSubnet(sol); plc.device.netIf.subnet = sn.id;
  assert.ok(/nincs switch/.test(T.switchProblem(sol, sn.id)));
  const sw = T.createSwitch(sol, 'sw5'); sw.subnet = sn.id; sol.devices.push(sw); assert.strictEqual(T.switchProblem(sol, sn.id), '');
  for (let k = 0; k < 3; k++) { const d = add('taltos-sim-futes', 'eth'); d.ip = '192.168.0.' + (30 + k); }
  assert.ok(/csak 5 port/.test(T.switchProblem(sol, sn.id)));
  const re = T.normalizeSolution(JSON.parse(JSON.stringify(sol)));
  assert.ok(re.devices.some((d) => d.type === 'netsw' && d.subnet === sn.id) && re.devices.some((d) => d.conn === 'eth' && d.ip === '192.168.0.11'));
  // valódi lapon a firmware kerete (4 partner) marad
  assert.deepStrictEqual([T.mbtLimits(plc.device), T.mbtLimits(T.createPlc('taltos-c6c', 'A').device)], [[16, 64], [4, 16]]);
});
// ---- Kommunikációs leírás (Studio 0.25.0): a kézikönyv adatai a kóddal egyeznek, a példa FB-je úgy működik, ahogy a leírás állítja ----
test('Kommunikációs leírás: mintakeretek, regiszterek, állapotszó', () => {
  const T = require('../app/src/core.js'), md = require('fs').readFileSync(require('path').join(__dirname, '../docs/Eszkozkommunikacio_kezikonyv.md'), 'utf8');
  const hex = (s) => s.split(' ').map((x) => parseInt(x, 16)), str = (b) => b.map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');
  const crc = (b) => { let c = 0xFFFF; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >> 1) ^ 0xA001 : c >> 1; } return [c & 0xFF, c >> 8]; };
  const rows = [...md.matchAll(/^\| ([^|]+) \| `((?:[0-9A-F]{2} )+[0-9A-F]{2})` \| `((?:[0-9A-F]{2} )+[0-9A-F]{2})` \|$/gm)].map((m) => [m[1], hex(m[2]), hex(m[3])]);
  assert.strictEqual(rows.length, 10);
  for (const [n, q, a] of rows) for (const f of [q, a]) assert.deepStrictEqual(f.slice(-2), crc(f.slice(0, -2)), n + ': CRC ' + str(crc(f.slice(0, -2))));
  // a SIM-F sorai a szimulált eszközön, sorban
  const d = T.simDevice('taltos-sim-futes'), step = (s, o) => { for (let i = 0; i < s * 10; i++) T.simDevStep(d, 0.1, Object.assign({ power: true, en: true }, o)); }, word = () => { const r = T.simDevPdu(d, [4, 0, 0, 0, 2]); return r[2] << 8 | r[3]; };
  step(0.1); T.simDevPdu(d, [6, 0, 0, 0, 0]);
  const sim = rows.filter((r) => r[1][0] === 11); assert.strictEqual(sim.length, 4);
  for (const [n, q, a] of sim) { assert.strictEqual(str(T.simDevPdu(d, q.slice(1, -2))), str(a.slice(1, -2)), n); step(2.5); }
  // állapotszó-táblázat
  const says = (w, t) => assert.ok(new RegExp('^\\| `16#' + w.toString(16).toUpperCase().padStart(4, '0') + '` \\| ' + t, 'm').test(md), t + ' ' + w.toString(16));
  T.simDevPdu(d, [6, 0, 0, 5, 0xDC]); step(1); says(word(), 'dolgozik'); step(4); says(word(), 'készen áll, de a PLC nem küld alapjelet');
  T.simDevPdu(d, [6, 0, 0, 0, 0]); says(word(), 'készen áll, engedélyezve'); step(0.1, { en: false }); says(word(), 'készen áll, de hiányzik az EN'); step(0.1, { hot: true }); says(word(), 'túlmelegedett');
  T.SIM_DEV_BITS.forEach((b, k) => assert.ok(md.includes(`| %In.${k} | \`16#${(1 << (8 + k)).toString(16).padStart(4, '0')}\` | ${b} |`), b));
  // gyári adatok, minden szimulációs eszköznek és az XY-MD02-nek van fejezete
  const io = T.SIM_DEVS['taltos-sim-io'], K = Object.values(T.SIM_DEVS).filter((k) => k !== io), row = (t, f) => assert.ok(md.includes(`| ${t} | ${K.map(f).join(' | ')} |`), t);
  row('Névleges érték', (k) => k.rated); row('Mértékegység', (k) => k.unit); row('Gyári slave-cím (RS485)', (k) => k.slave); row('Gyári IP-cím (Ethernet)', (k) => '`' + k.ip + '`'); row('Kész blokk', (k) => '`' + k.fb + '`');
  for (const m of K.map((k) => k.model).concat('XY-MD02', 'SIM-IO')) assert.ok(new RegExp('^## .*' + m, 'm').test(md), m);
  T.SIM_IO_BITS.forEach((b, k) => assert.ok(md.includes(`| %In.${k} | ${b} |`), b)); assert.ok(md.includes('`' + io.fb + '`') && md.includes('`' + io.ip + '`'));
  { const q = T.simDevice('taltos-sim-io'), f = rows.filter((r) => r[1][0] === io.slave); assert.strictEqual(f.length, 3); T.simDevStep(q, 0.1, { power: true, en: true, di: 1 | 1 << 9 }); for (const [n, a, b] of f) { assert.strictEqual(str(T.simDevPdu(q, a.slice(1, -2))), str(b.slice(1, -2)), n); T.simDevStep(q, 0.1, { power: true, en: true, di: 1 | 1 << 9 }); } }
  const xy = T.BUILTIN_TDD.find((t) => t.id === 'xy-md02'); for (const p of xy.points) assert.ok(md.includes(`| ${p.reg} | 0${p.fc} | ${p.label} |`), p.label);
  for (const c of ['8090', '80A0', '80A1', '80B1', '80C0']) assert.ok(md.includes('| `16#' + c + '` |'), c);
});
test('Példa: Fűtésvezérlő saját FB-vel (a kommunikációs leírás 5. fejezete)', () => {
  const T = require('../app/src/core.js'); global.TPLC = global.TPLC || T;
  const vmod = require('vm'), ctx = { self: { TPLC: T } }; vmod.runInNewContext(require('fs').readFileSync(require('path').join(__dirname, '../app/src/examples.js'), 'utf8'), ctx);
  const sol = T.normalizeSolution(JSON.parse(JSON.stringify(ctx.self.TPLC_EXAMPLES.find((x) => x.id === 'sajat-fb').make()))), plc = sol.devices[0], f = sol.devices[1];
  const c = T.compileProject(plc, T.plcContext(sol, plc)); assert.deepStrictEqual(c.errors.concat(c.warnings).map((e) => e.msg), []);
  const vm = new T.VM(); vm.load(c.image); const I = vm.mem[0], Q = vm.mem[1], M = vm.mem[2], w = (o) => M[o] << 8 | M[o + 1], set = (v) => { M[200] = v >> 8 & 255; M[201] = v & 255; };
  const devs = [{ conn: f.conn, slave: f.slave, sim: T.simDevice(f.tdd) }]; let now = 1000;
  const run = (s, o) => { for (let i = 0; i < s * 10; i++) { now += 100; T.simDevStep(devs[0].sim, 0.1, Object.assign({ power: true, en: true }, o)); T.simComm([{ plc, vm, run: true, devs }], now); I[0] = 1; vm.scan(now * 1000); if (vm.error) throw new Error(vm.error); } };
  const see = () => [w(204), Q[0] & 1, Q[0] >> 1 & 1, w(202)];   // Teljesitmeny, Uzem, Hiba, HibaKod
  run(4); assert.deepStrictEqual(see(), [1500, 1, 0, 0]);
  set(5000); run(4); assert.deepStrictEqual(see(), [3000, 1, 0, 0]);
  set(-1); run(4); assert.deepStrictEqual(see(), [0, 0, 0, 0]); set(1500); run(4);
  run(2, { en: false }); assert.deepStrictEqual(see(), [0, 0, 0, 0]);
  run(8, { power: false }); assert.deepStrictEqual(see(), [0, 0, 1, 0x80A0]);
  run(8); assert.deepStrictEqual(see(), [1500, 1, 0, 0]);
});
test('Szimulált távoli I/O (SIM-IO, 0.31.0): csatornák, felügyelet, terhelési táp, saját blokk', () => {
  const T = require('../app/src/core.js'), sol = T.createSolution('RIO'), plc = T.createPlc(T.SIM_CPU, 'PLC_1'); sol.space = 'sim'; sol.devices.push(plc);
  const tdd = T.findTdd(sol, 'taltos-sim-io'); assert.ok(T.validateTdd(JSON.parse(JSON.stringify(tdd))).ok, JSON.stringify(T.validateTdd(tdd).errors));
  const d = T.createFieldDevice(sol, tdd, 'SIM_IO_1'); d.conn = 'eth'; d.ip = '192.168.0.21'; d.master = plc.id; sol.devices.push(d); T.assignFieldAddrs(sol, plc, d); plc.tags.push(...T.fieldDeviceTags(sol, d)); assert.ok(T.isFictive(d));
  const tag = (n) => T.parseAddress(plc.tags.find((t) => t.name === 'SIM_IO_1_' + n).addr), b = T.addLibBlock(plc, tdd, 'SIMIO_Allomas').block;
  // DI0 → DQ0 és DI15 → DQ15 közvetlenül a PLC-változókkal
  plc.blocks[0].networks = [['DI0', 'DQ0'], ['DI15', 'DQ15']].map(([i, q]) => T.newNetwork([{ t: 'C', k: 'NO', op: `"SIM_IO_1_${i}"` }, { t: 'O', k: '=', op: `"SIM_IO_1_${q}"` }]));
  const comp = () => T.compileProject(plc, T.plcContext(sol, plc)); let c = comp(); assert.deepStrictEqual(c.errors.map((e) => e.msg), []);
  assert.deepStrictEqual([d.host, d.phys.name, T.normalizeSolution(JSON.parse(JSON.stringify(sol))).devices[1].phys.name], ['sim-io-1', '', ''], 'új állomás: nincs benne név');
  const devs = [{ conn: 'eth', ip: d.ip, slave: 21, name: d.host, sim: T.simDevice(d.tdd) }], q = devs[0].sim; let vm = new T.VM(), now = 1000; vm.load(c.image);
  const run = (s, inp, on = true) => { for (let i = 0; i < s * 50; i++) { now += 20; T.simDevStep(q, 0.02, Object.assign({ power: true, en: true, di: 0 }, inp)); T.simComm([{ plc, vm, run: on, devs }], now); if (on) vm.scan(now * 1000); if (vm.error) throw new Error(vm.error); } };
  const bit = (n, k) => vm.mem[k || 0][tag(n).offset] >> tag(n).bit & 1;
  run(1, { di: 1 }); assert.deepStrictEqual([q.out, bit('DI0'), bit('DI15'), bit('Uzem'), bit('Terheles_tap')], [1, 1, 0, 1, 1]);
  run(1, { di: 1 << 15 }); assert.strictEqual(q.out, 1 << 15);
  run(0.5, { di: 1, en: false }); assert.deepStrictEqual([q.out, bit('DI0'), bit('Terheles_tap')], [0, 1, 0], 'terhelési táp nélkül a bemenet él, a kimenet nem');
  run(1, { di: 1 }); assert.strictEqual(q.out, 1); run(0.1, { di: 1 }, false); assert.ok(q.out === 0 && q.stop && !q.late, 'STOP: a kimenetek alapból azonnal kikapcsolnak');
  // a kész blokk: szóval, hibajelzéssel
  plc.tags.push({ name: 'Be', type: 'Word', addr: '%MW100' }, { name: 'All', type: 'Word', addr: '%MW102' }, { name: 'Hiba', type: 'Bool', addr: '%M104.0' });
  const inst = { id: T.newId(), type: 'DB', name: 'SIMIO_DB', number: 9, instanceOf: b.name, vars: [] }; plc.blocks.push(inst);
  plc.blocks[0].networks = [T.newNetwork([{ t: 'B', k: 'CALL', block: b.name, inst: inst.name, pins: { LADDR: '"SIM_IO_1~IO"', Kimenetek: '16#0580', Bemenetek: '"Be"', Allapot: '"All"', Hiba: '"Hiba"' }, pinNets: { Enged: { t: 'S', items: [{ t: 'C', k: 'NC', op: '%M200.0' }] } } }])];
  c = comp(); assert.deepStrictEqual(c.errors.map((e) => e.msg), []); vm = new T.VM(); vm.load(c.image); const w = (o) => vm.mem[2][o] << 8 | vm.mem[2][o + 1];
  run(1, { di: 1 | 1 << 9 }); assert.deepStrictEqual([w(100), w(102), vm.mem[2][104] & 1, q.out], [0x0102, 0x7002, 0, 1 | 4 | 1 << 15]);
  run(1, { di: 1, en: false }); assert.strictEqual(w(102), 0x8402); run(1, { di: 1, short: true }); assert.strictEqual(w(102), 0x8401);
  run(6, { di: 1, power: false }); assert.deepStrictEqual([w(100), w(102), vm.mem[2][104] & 1], [0, 0x8600, 1], 'kapcsolat nélkül a bemenetek 0-k');
});
test('Távoli I/O-állomás ipari menettel (0.32.0): eszköznév, átadott beállítások, STOP-reakció, kiesés', () => {
  const T = require('../app/src/core.js'), sol = T.createSolution('ST'), plc = T.createPlc(T.SIM_CPU, 'PLC_1'); sol.space = 'sim'; sol.devices.push(plc);
  const tdd = T.findTdd(sol, 'taltos-sim-io'), add = (name, ip) => { const d = T.createFieldDevice(sol, tdd, name); d.conn = 'eth'; d.ip = ip; d.master = plc.id; sol.devices.push(d); T.assignFieldAddrs(sol, plc, d); return d; };
  const a = add('Szalag_IO', '192.168.0.21'), b = add('Robot_IO', '192.168.0.22'), A = (d, k) => T.parseAddress(d[k]).offset;
  assert.deepStrictEqual([a.host, b.host, a.phys.mac === b.phys.mac, plc.tags.length], ['szalag-io', 'robot-io', false, T.createPlc(T.SIM_CPU, 'X').tags.length]);
  a.station.delay[2] = 8; a.station.stop[1] = 1; a.station.stop[2] = 2; a.station.miss = 20; a.station.diag = [true, false]; a.periodMs = 50;
  const q = '%Q' + A(a, 'qAddr'); plc.blocks[0].networks = [0, 1].map((k) => T.newNetwork([{ t: 'C', k: 'NC', op: '%M200.0' }, { t: 'O', k: '=', op: q + '.' + k }]));
  const comp = () => T.compileProject(plc, T.plcContext(sol, plc)), msgs = (c) => c.errors.map((e) => e.msg).join('|'); let c = comp(); assert.strictEqual(msgs(c), '');
  const h = T.readImageHeader(c.image).stations; assert.deepStrictEqual(h.map((s) => [s.eth, s.ip, s.host, s.wd, s.pdu.length]), [[true, a.ip, 'szalag-io', 1000, 22], [true, b.ip, 'robot-io', 500, 22]]);
  // a neveket felcserélve kapták: a PLC a név szerint találja meg őket, az IP-t és a beállításokat is ő adja
  const sa = T.simDevice(a.tdd), sb = T.simDevice(b.tdd), devs = [{ conn: 'eth', ip: a.ip, name: '', sim: sa }, { conn: 'eth', ip: b.ip, name: '', sim: sb }], vm = new T.VM(); let now = 1000; vm.load(c.image);
  const run = (sec, on = true, ia = {}, ib = {}) => { for (let i = 0; i < sec * 100; i++) { now += 10; T.simDevStep(sa, 0.01, Object.assign({ power: true, en: true, di: 0 }, ia)); T.simDevStep(sb, 0.01, Object.assign({ power: true, en: true, di: 0 }, ib)); T.simComm([{ plc, vm, run: on, devs }], now); if (on) vm.scan(now * 1000); assert.ok(!vm.error, vm.error); } };
  const I = vm.mem[0], st = (d) => I[A(d, 'statusAddr')], di = (d) => I[A(d, 'iAddr') + 2] | I[A(d, 'iAddr') + 3] << 8;
  run(0.5); assert.deepStrictEqual([st(a), st(b), sa.par, sa.ip], [1, 1, null, ''], 'név nélkül egyik sem érhető el');
  devs[0].name = 'robot-io'; devs[1].name = 'szalag-io'; run(0.5, true, { di: 1 }, { di: 2 });
  assert.deepStrictEqual([st(a), st(b), di(a), di(b), sb.ip, sa.ip, sb.out, sa.out], [0, 0, 2, 1, a.ip, b.ip, 3, 0]); assert.deepStrictEqual([sb.par.wd, sb.par.delay[2], sb.par.stop.slice(0, 3), sb.par.diag, sa.par.delay[2]], [1000, 8, [0, 1, 2], [true, false], 6]);
  // bemeneti késleltetés: 20 ms-osnál a 10 ms-os impulzus elvész, 3,2 ms-osnál átjut
  run(0.01, true, {}, { di: 4 | 8 }); assert.strictEqual(sb.di, 8); run(0.02, true, {}, { di: 4 | 8 }); assert.strictEqual(sb.di, 12);
  // STOP: DQ0 kikapcsol, DQ1 tartja, DQ2 a helyettesítő értéket kapja; RUN-ban újra a program dönt
  run(0.2, false); assert.strictEqual(sb.out, 6); run(0.2); assert.strictEqual(sb.out, 3);
  // kiesés: a felügyeleti időig tart, utána a bemenet 0; tápvisszatérés után újra megkapja a beállításait
  run(0.3, true, {}, { di: 2 }); run(0.5, true, {}, { power: false, di: 2 }); assert.deepStrictEqual([st(a), di(a)], [0, 2]); run(0.8, true, {}, { power: false, di: 2 }); assert.deepStrictEqual([st(a), di(a), sb.par], [1, 0, null]);
  run(0.3, true, {}, { di: 2 }); assert.deepStrictEqual([st(a), di(a), sb.par.wd, sb.out], [0, 2, 1000, 3]);
  // zárlat: csatornánként kiolvasható
  run(0.1, true, {}, { short: 1 << 9 }); assert.deepStrictEqual(T.simDevPdu(sb, [4, 0, 2, 0, 1]), [4, 2, 0, 2]); assert.deepStrictEqual(T.simDevPdu(sb, [16, 1, 0, 0, 2, 4, 0, 0, 0, 0]), [0x90, 2]);
  // azonos és hibás eszköznév
  b.host = a.host; assert.ok(/eszköznevet .* is használja/.test(msgs(comp()))); b.host = 'Robot IO'; assert.ok(/érvénytelen eszköznév/.test(msgs(comp()))); b.host = 'robot-io';
  // 0.32.0 előtti projekt: az állomás úgy viselkedik, mintha a neve már ki lenne osztva
  const old = JSON.parse(JSON.stringify(sol)); for (const d of old.devices) for (const k of ['host', 'hostAuto', 'phys', 'station']) if (d.type === 'mbdev') delete d[k]; const o = T.normalizeSolution(old).devices[1]; assert.deepStrictEqual([o.host, o.phys.name, o.station.miss], ['szalag-io', 'szalag-io', 3]);
  // RS485-ön a slave-cím azonosít, a beállítások itt is átmennek
  sol.devices.pop(); a.conn = 'rtu'; a.slave = 21; plc.device.modbus = Object.assign(T.modbusDefaults(plc.device.profile), { enabled: true }); a.statusAddr = ''; T.autoAddrs(sol, plc); c = comp(); assert.strictEqual(msgs(c), '');
  const v2 = new T.VM(), s2 = T.simDevice(a.tdd); v2.load(c.image); const go = (n, on) => { for (let i = 0; i < n; i++) { now += 10; T.simDevStep(s2, 0.01, { power: true, en: true, di: 1 }); T.simComm([{ plc, vm: v2, run: on, devs: [{ conn: 'rtu', slave: 21, sim: s2 }] }], now); if (on) v2.scan(now * 1000); } };
  go(50, true); assert.deepStrictEqual([s2.par.wd, s2.out, v2.mem[0][A(a, 'iAddr') + 2]], [1000, 3, 1]); go(20, false); assert.strictEqual(s2.out, 6); assert.strictEqual(T.busOf(v2, []).stations[0].unit, 21);
});
test('Eszközpaletta és bővítők a nyers lapokon (0.26.0)', () => {
  const T = require('../app/src/core.js'), C = T.DEVICE_CATALOG.plc, free = C.filter((c) => !c.planned && !T.PROFILES[c.profile].virtual).map((c) => c.key);
  assert.deepStrictEqual(free, ['taltos-c6c', 'esp32c3-supermini', 'esp32c6-supermini', 'esp32s3-devkit', 'esp32-devkit']);
  assert.deepStrictEqual(C.filter((c) => c.planned).map((c) => c.key), ['taltos-c6', 'taltos-s3', 'taltos-s3c', 'taltos-s3ec']);
  const TYPES = Object.keys(T.EXT_MODULES), comp = (sol, p) => T.compileProject(p, T.plcContext(sol, p)), mk = (k) => { const s = T.createSolution('B'), p = T.createPlc(k, 'PLC_1'); s.devices.push(p); T.normalizeSolution(s); return [s, p]; };
  // tervezett CPU-s régi projekt változatlanul megnyílik
  { const [s, p] = mk('taltos-s3'), q = T.normalizeSolution(JSON.parse(JSON.stringify(s))).devices[0]; assert.strictEqual(q.device.cpu, 'taltos-s3'); assert.deepStrictEqual(q.device.pins, p.device.pins); }
  for (const c of C.filter((x) => x.raw)) {
    // bármilyen sorrendben, akár mind együtt: nincs lábütközés, és minden láb a lapon létezik
    const eth = T.extOffered('eth', { profile: c.profile }), types = TYPES.filter((t) => t !== 'eth' || eth);
    for (const order of [types, types.slice().reverse()]) {
      const [s, p] = mk(c.key), d = p.device, prof = T.PROFILES[c.profile];
      for (const t of order) { assert.ok(T.addExt(s, p, t), c.key + ' ' + t); const r = comp(s, p); assert.ok(r.ok, c.key + ' ' + t + JSON.stringify(r.errors)); }
      const bus = [...T.busPinsOf(d).keys()]; assert.strictEqual(bus.length, eth ? 8 : 4); for (const g of bus) assert.ok(prof.gpios.includes(g) && !prof.reserved[g] && !(prof.bootNoise || {})[g], c.key + ' GPIO' + g);
      if (eth) for (const [k] of T.ETH_LINES) if (k !== 'cs') assert.ok(!prof.strapping.includes(d.w5500[k]));
      assert.ok(T.hasEth(d) === eth && !T.extPlan(d, 'ai').full && T.extPlan(d, 'eth').full);
      // az I/O-bővítő nem kerül a programképbe, a többi láb igen
      const h = T.readImageHeader(comp(s, p).image); assert.strictEqual((h.tableAt - h.pinsAt) / 5, d.pins.filter((x) => x.gpio !== undefined).length);
      // mentés–betöltés és az alapértelmezett kiosztás megtartja
      const q = T.normalizeSolution(JSON.parse(JSON.stringify(s))).devices[0]; assert.deepStrictEqual([q.device.w5500, q.device.i2c, q.device.pins], [d.w5500, d.i2c, d.pins]);
      const n = T.extsOf(d).length; d.pins = T.defaultPins(d); assert.strictEqual(T.extsOf(d).length, n); assert.ok(comp(s, p).ok);
      for (const t of TYPES) for (const x of T.extsOf(d).filter((y) => y.t === t)) T.removeExt(p, t, x.adr);
      assert.deepStrictEqual([T.extsOf(d).length, T.hasEth(d)], [0, false]);
    }
  }
  const [s, p] = mk('esp32c6-supermini'), d = p.device;
  assert.deepStrictEqual(T.extPlan(d, 'rs485').clash.map((x) => x.addr), ['%I0.6', '%I0.7']);
  // két analóg modul és nyolc I/O-bővítő: egymás utáni címek; a szimulátorban az I/O-bővítő be- és kimenete él
  assert.ok(T.addExt(s, p, 'ai') && T.addExt(s, p, 'ai')); assert.deepStrictEqual(T.extsOf(d).map((x) => x.adr), [0x48, 0x49]);
  assert.ok(T.addExt(s, p, 'io')); const io = d.pins.filter(T.isMcp), i = io.find((x) => x.kind === 'DI'), q = io.find((x) => x.kind === 'DO');
  p.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: i.addr }, { t: 'O', k: '=', op: q.addr }])];
  let r = comp(s, p); assert.ok(r.ok && r.warnings.some((w) => /MCP23017/.test(w.msg)));
  const vm = new T.VM(); vm.load(r.image); const a = T.parseAddress(i.addr), b = T.parseAddress(q.addr); vm.mem[0][a.offset] |= 1 << a.bit; vm.scan(0); assert.ok(vm.mem[1][b.offset] >> b.bit & 1);
  for (const L of Object.keys(T.MCP_LAYOUTS)) { const rows = T.mcpRows(s, p, 0x20, L); assert.strictEqual(rows.length, 16); assert.ok(!rows.some((x) => x.kind === 'DI' && (x.ch & 7) === 7), 'GPA7 / GPB7 nem bemenet'); assert.strictEqual(new Set(rows.map((x) => x.addr)).size, 16); }
  // hibák: kézzel átírt, ütköző lábak
  d.pins = d.pins.filter((x) => ![14, 0, 17, 21].includes(x.gpio)); d.w5500 = { sclk: 14, miso: 0, mosi: 17, cs: 22 }; assert.ok(comp(s, p).errors.some((e) => /Ethernet CS: a GPIO22 az I2C lába/.test(e.msg)));
  d.w5500.cs = 15; assert.ok(comp(s, p).errors.some((e) => /Ethernet CS: a GPIO15 már a lábkiosztás/.test(e.msg)));
  T.addExt(s, p, 'rs485'); d.w5500.cs = 6; assert.ok(comp(s, p).errors.some((e) => /az RS485 lába/.test(e.msg)));
  // más lapra váltva a bővítők és az I2C-lábak nem öröklődnek
  T.setCpu(p, 'esp32c3-supermini'); assert.ok(!d.w5500 && !d.i2c && d.modbus.tx === 6 && !T.extsOf(d).some((x) => x.t !== 'rs485'));
});
test('Kommunikációs terhelés a programképben (COM1, fw 0.16.5)', () => {
  const T = require('../app/src/core.js');
  const mk = (k, v) => { const p = T.createPlc(k, 'PLC_1'); if (v !== undefined) p.device.commLoad = v; return T.compileProject(p); };
  const base = mk('esp32c6-supermini'), same = mk('esp32c6-supermini', 20);
  assert.strictEqual(T.readImageHeader(base.image).commLoad, 20); assert.strictEqual(same.image.length, base.image.length, 'az alapérték nem kerül a képbe');
  const r = mk('esp32c6-supermini', 35); assert.strictEqual(r.minFirmware, '0.16.5'); assert.strictEqual(r.image.length, base.image.length + 5);
  assert.strictEqual(T.readImageHeader(r.image).commLoad, 35); const vm = new T.VM(); vm.load(r.image); vm.scan(0);
  assert.deepStrictEqual([5, 99, 'x', 0].map((v) => T.commLoadOf({ commLoad: v })), [15, 50, 20, 20], 'korlátok');
  // két magnál nincs hatása: nem kerül a képbe
  const s3 = mk('esp32s3-devkit', 35); assert.strictEqual(T.readImageHeader(s3.image).commLoad, 20); assert.notStrictEqual(s3.minFirmware, '0.16.5');
});
test('Vezetékes Ethernet a programképben (ETH1, fw 0.16.0)', () => {
  const T = require('../app/src/core.js'), comp = (s, p) => T.compileProject(p, T.plcContext(s, p));
  const mk = (k) => { const s = T.createSolution('E'), p = T.createPlc(k, 'PLC_1'); s.devices.push(p); T.normalizeSolution(s); return [s, p]; };
  for (const k of ['esp32s3-devkit', 'esp32-devkit']) {
    const [s, p] = mk(k); assert.strictEqual(comp(s, p).eth, null); assert.ok(!T.readImageHeader(comp(s, p).image).eth);
    assert.ok(T.addExt(s, p, 'eth')); let r = comp(s, p); assert.ok(r.ok, JSON.stringify(r.errors));
    assert.strictEqual(r.minFirmware, '0.16.0'); assert.ok(!r.warnings.some((w) => /Ethernet/.test(w.msg)), 'nincs figyelmeztetés');
    assert.deepStrictEqual(T.readImageHeader(r.image).eth, Object.assign({ primary: false }, T.EXT_PINS[k].eth), 'a WiFi-porton él az interfész');
    p.device.netIf.medium = 'eth'; r = comp(s, p); assert.strictEqual(T.readImageHeader(r.image).eth.primary, true); assert.strictEqual(r.eth.primary, true);
    // a függelék után a kép pontosan véget ér, és a VM betölti
    const vm = new T.VM(); vm.load(r.image); vm.scan(0);
    T.removeExt(p, 'eth'); r = comp(s, p); assert.ok(!T.readImageHeader(r.image).eth && r.minFirmware !== '0.16.0');
  }
  // C6, C3: nem vehető fel; a 0.27.0-s projektben felvett megmarad (nincs függelék, figyelmeztetés van) és eltávolítható
  for (const [k, w] of [['esp32c6-supermini', { sclk: 14, miso: 0, mosi: 17, cs: 21 }], ['esp32c3-supermini', { sclk: 4, miso: 5, mosi: 3, cs: 10 }]]) {
    let [s, p] = mk(k); assert.strictEqual(T.addExt(s, p, 'eth'), false); assert.ok(!T.hasEth(p.device) && !T.EXT_PINS[k].eth);
    p.device.pins = p.device.pins.filter((x) => !Object.values(w).includes(x.gpio)); p.device.w5500 = w; p.device.netIf.medium = 'eth';
    s = T.normalizeSolution(JSON.parse(JSON.stringify(s))); p = s.devices[0]; assert.deepStrictEqual([p.device.w5500, p.device.netIf.medium], [w, 'eth']);
    const r = comp(s, p);
    assert.ok(r.ok && !T.readImageHeader(r.image).eth && r.warnings.some((w) => /nem fér bele/.test(w.msg))); assert.ok(!T.extFw('eth', p.device) && T.extFw('rs485', p.device));
    T.removeExt(p, 'eth'); assert.ok(!T.hasEth(p.device) && p.device.netIf.medium === 'wifi' && T.extPlan(p.device, 'eth').full);
  }
  // S3EC: van ETH-portja, de a végleges lábkiosztásig nem kerül a programképbe
  { const [s, p] = mk('taltos-s3ec'), r = comp(s, p); assert.ok(r.ok && !r.eth && r.warnings.some((w) => /végleges lábkiosztása/.test(w.msg))); }
  { const [s, p] = mk('taltos-sim'), r = comp(s, p); assert.ok(r.ok && !r.eth && !r.warnings.some((w) => /Ethernet/.test(w.msg))); }
  // nem létező láb
  { const [s, p] = mk('esp32-devkit'); T.addExt(s, p, 'eth'); p.device.w5500.mosi = 34; assert.ok(comp(s, p).errors.some((e) => /MOSI/.test(e.msg))); }
});
test('A webes Studio címét a firmware is elfogadja (CORS), a régi, felszabadult név sehol sem maradt', () => {
  const fs = require('fs'), path = require('path'), rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const ui = rd('app/src/ui.js'), net = rd('firmware/TaltosPLC_Runtime/tplc_net.h'), old = 'punciusz' + 'grimbusz';
  const origin = new URL(/FW_ONLINE = '([^']+)'/.exec(ui)[1]).origin;
  assert.ok(net.includes(`!strcmp(o, "${origin}")`), origin);
  for (const f of ['app/src/ui.js', 'firmware/TaltosPLC_Runtime/tplc_net.h', 'desktop/gyar-main.js', 'launcher/OLVASS_EL.txt', 'README.md', 'factory/README.md']) assert.ok(!rd(f).includes(old), f);
});
console.log(`\n${passed} teszt sikeres` + (process.exitCode ? ', VAN HIBA!' : '.'));
