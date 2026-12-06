// Véletlen programokkal ellenőrzi, hogy a JS szimulátor és a firmware C++ VM-je
// bitre azonosan működik. Futtatás: node tests/cross_check.js [darabszám]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const E = require('../app/src/core.js');

let seed = parseInt(process.env.SEED || "12345", 10);
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[ri(0, arr.length - 1)];

const bitIn = () => pick(['%I0.' + ri(0, 7), '%M0.' + ri(0, 7), '%M1.' + ri(0, 7), '%Q0.' + ri(0, 3)]);
const bitOut = () => pick(['%M0.' + ri(0, 7), '%M1.' + ri(0, 7), '%Q0.' + ri(0, 7), '%M2.' + ri(0, 7)]);
const intOp = () => pick(['%MW' + (20 + 2 * ri(0, 8)), String(ri(-40000, 40000) % 32768), String(ri(-5, 5))]);
const intOut = () => '%MW' + (20 + 2 * ri(0, 8));
const dintOp = () => pick(['%MD' + (40 + 4 * ri(0, 4)), String(ri(-100000, 100000)), String(ri(-3, 3) * 1000000000)]);
const dintOut = () => '%MD' + (40 + 4 * ri(0, 4));
const realOp = () => pick(['%MD' + (64 + 4 * ri(0, 4)), (ri(-1000, 1000) / 8).toFixed(3), '0.0']);
const realOut = () => '%MD' + (64 + 4 * ri(0, 4));
const wordOp = () => pick(['%MW' + (90 + 2 * ri(0, 4)), '16#' + ri(0, 65535).toString(16)]);
const wordOut = () => '%MW' + (90 + 2 * ri(0, 4));

let instN = 0;
function randBox() {
  const kind = pick(['TON', 'TOF', 'TP', 'TONR', 'CTU', 'CTD', 'CTUD', 'SR', 'RS', 'R_TRIG', 'F_TRIG', 'P_TRIG', 'N_TRIG',
    'ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'NEG', 'ABS', 'INC', 'DEC', 'MIN', 'MAX', 'LIMIT', 'MOVE', 'ADDR', 'MULR', 'DIVR', 'SQRT', 'SQR',
    'CONV', 'ROUND', 'TRUNC', 'CEIL', 'FLOOR', 'NORM_X', 'SCALE_X', 'AND_W', 'OR_W', 'XOR_W', 'INV', 'SHL', 'SHR', 'ROL', 'ROR', 'ADDD', 'MULD']);
  const b = (k, pins, x) => Object.assign({ t: 'B', k, dt: E.BOX[k].dt || '', dt2: E.BOX[k].dt2 || '', inst: E.BOX[k].inst ? 'I' + (instN++) : '', pins }, x || {});
  const time = () => 'T#' + ri(0, 800) + 'ms';
  switch (kind) {
    case 'TON': case 'TOF': case 'TP': return b(kind, { PT: time(), ET: pick(['', '%MD' + (100 + 4 * ri(0, 3))]) });
    case 'TONR': return b(kind, { R: bitIn(), PT: time(), ET: '%MD' + (100 + 4 * ri(0, 3)) });
    case 'CTU': return b(kind, { R: pick(['', bitIn()]), PV: String(ri(-2, 5)), CV: intOut() });
    case 'CTD': return b(kind, { LD: bitIn(), PV: String(ri(-2, 5)), CV: intOut() });
    case 'CTUD': return b(kind, { CD: bitIn(), R: pick(['', bitIn()]), LD: pick(['', bitIn()]), PV: String(ri(0, 4)), QD: pick(['', bitOut()]), CV: intOut() });
    case 'SR': case 'RS': return b(kind, { OP: bitOut(), [kind === 'SR' ? 'R1' : 'S1']: bitIn() });
    case 'R_TRIG': case 'F_TRIG': return b(kind, {});
    case 'P_TRIG': case 'N_TRIG': return b(kind, { M_BIT: pick(['', '%M3.' + ri(0, 7)]) });
    case 'ADD': case 'SUB': case 'MUL': case 'DIV': case 'MOD': case 'MIN': case 'MAX': return b(kind, { IN1: intOp(), IN2: intOp(), OUT: intOut() });
    case 'ADDD': return b('ADD', { IN1: dintOp(), IN2: dintOp(), OUT: dintOut() }, { dt: 'DInt' });
    case 'MULD': return b('MUL', { IN1: dintOp(), IN2: dintOp(), OUT: dintOut() }, { dt: 'DInt' });
    case 'ADDR': return b('ADD', { IN1: realOp(), IN2: realOp(), OUT: realOut() }, { dt: 'Real' });
    case 'MULR': return b('MUL', { IN1: realOp(), IN2: realOp(), OUT: realOut() }, { dt: 'Real' });
    case 'DIVR': return b('DIV', { IN1: realOp(), IN2: realOp(), OUT: realOut() }, { dt: 'Real' });
    case 'SQRT': case 'SQR': return b(kind, { IN: realOp(), OUT: realOut() });
    case 'NEG': case 'ABS': return b(kind, { IN: intOp(), OUT: intOut() });
    case 'INC': case 'DEC': return b(kind, { 'IN/OUT': intOut() });
    case 'LIMIT': return b(kind, { MN: intOp(), IN: intOp(), MX: intOp(), OUT: intOut() });
    case 'MOVE': return b(kind, { IN: intOp(), OUT1: intOut() });
    case 'CONV': return pick([b(kind, { IN: intOp(), OUT: realOut() }, { dt: 'Int', dt2: 'Real' }), b(kind, { IN: realOp(), OUT: intOut() }, { dt: 'Real', dt2: 'Int' }), b(kind, { IN: dintOp(), OUT: intOut() }, { dt: 'DInt', dt2: 'Int' })]);
    case 'ROUND': case 'TRUNC': case 'CEIL': case 'FLOOR': return b(kind, { IN: realOp(), OUT: dintOut() });
    case 'NORM_X': return b(kind, { MIN: '0', VALUE: intOp(), MAX: pick(['27648', '0', '100']), OUT: realOut() });
    case 'SCALE_X': return b(kind, { MIN: String(ri(-100, 0)), VALUE: realOp(), MAX: String(ri(0, 30000)), OUT: intOut() });
    case 'AND_W': case 'OR_W': case 'XOR_W': return b(kind, { IN1: wordOp(), IN2: wordOp(), OUT: wordOut() });
    case 'INV': return b(kind, { IN: wordOp(), OUT: wordOut() });
    default: return b(kind, { IN: wordOp(), N: String(ri(0, 18)), OUT: wordOut() }, { dt: pick(['Byte', 'Word', 'DWord']) === 'DWord' ? 'DWord' : 'Word' });
  }
}
function fixDw(el) { // DWord shift operandusok
  if (el.t === 'B' && el.dt === 'DWord') { el.pins.IN = '%MD' + (80 + 4 * ri(0, 1)); el.pins.OUT = '%MD' + (80 + 4 * ri(0, 1)); }
  return el;
}
function randLogic(depth) {
  const items = [];
  const n = ri(1, 3);
  for (let i = 0; i < n; i++) {
    const r = rnd();
    if (r < 0.15 && depth < 2) items.push({ t: 'P', branches: [{ t: 'S', items: randLogic(depth + 1) }, { t: 'S', items: randLogic(depth + 1) }] });
    else if (r < 0.25) items.push({ t: 'C', k: pick(['P', 'N']), op: bitIn(), mem: pick(['', '%M4.' + ri(0, 7)]) });
    else if (r < 0.3) items.push({ t: 'C', k: 'NOT', op: '' });
    else if (r < 0.38) items.push({ t: 'B', k: pick(['CMP_GT', 'CMP_EQ', 'CMP_LE', 'CMP_NE']), dt: 'Int', dt2: '', inst: '', pins: { IN1: intOp(), IN2: intOp() } });
    else if (r < 0.42) items.push({ t: 'B', k: 'IN_RANGE', dt: 'Int', dt2: '', inst: '', pins: { MIN: intOp(), VAL: intOp(), MAX: intOp() } });
    else items.push({ t: 'C', k: pick(['NO', 'NC']), op: bitIn() });
  }
  return items;
}
function randOutput() {
  const r = rnd();
  if (r < 0.45) return fixDw(randBox());
  return { t: 'O', k: pick(['=', '/', 'S', 'R', 'P', 'N', '=', '=']), op: bitOut(), mem: pick(['', '%M5.' + ri(0, 7)]) };
}
function randNetwork() {
  const items = randLogic(0);
  items.push(randOutput());
  if (rnd() < 0.3) items.push({ t: 'P', branches: [{ t: 'S', items: [randOutput()] }, { t: 'S', items: [{ t: 'C', k: 'NO', op: bitIn() }, randOutput()] }] });
  else if (rnd() < 0.3) items.push(randOutput());
  return items;
}

const host = path.join(__dirname, 'vm_host');
const N = parseInt(process.argv[2] || '300', 10);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-'));
const hexs = (a, n) => Array.from(a.slice(0, n)).map((x) => x.toString(16).padStart(2, '0')).join('');
let ok = 0, skipped = 0;
for (let k = 0; k < N; k++) {
  const p = E.createProject();
  p.tags = []; p.device.pins = [];
  p.blocks[0].networks = Array.from({ length: ri(2, 8) }, () => E.newNetwork(randNetwork()));
  const r = E.compileProject(p);
  if (!r.ok) { skipped++; if (skipped < 4) console.log('kihagyva:', r.errors[0].msg); continue; }
  const vm = new E.VM(); vm.load(r.image);
  const lines = [];
  const expect = [];
  let now = ri(0, 0xFFFFFFFF);
  for (let s = 0; s < 60; s++) {
    const writes = [[0, 0, ri(0, 255)]];
    if (rnd() < 0.2) for (let w = 0; w < 4; w++) writes.push([2, ri(20, 59), ri(0, 255)]);
    if (rnd() < 0.1) { const f = new Float32Array([ri(-20000, 20000) / pick([1, 3, 7, 0.5])]); const b = new Uint8Array(f.buffer); const off = 64 + 4 * ri(0, 4); for (let q = 0; q < 4; q++) writes.push([2, off + q, b[3 - q]]); }
    for (const [a, off, v] of writes) { vm.mem[a][off] = v; lines.push(`W ${a} ${off} ${v}`); }
    now = (now + ri(0, 300)) >>> 0;
    lines.push(`S ${now}`);
    const good = vm.scan(now);
    expect.push(`Q:${hexs(vm.mem[1], 8)} M:${hexs(vm.mem[2], 128)} X:${hexs(vm.mem[3], 256)} T:${hexs(vm.trace, 32)} F:${good ? 0 : 1}`);
    if (!good) break;
  }
  const imgF = path.join(tmp, 'p.bin'), scF = path.join(tmp, 's.txt');
  fs.writeFileSync(imgF, r.image); fs.writeFileSync(scF, lines.join('\n') + '\n');
  const out = execFileSync(host, [imgF, scF]).toString().trim().split('\n');
  for (let i = 0; i < expect.length; i++) {
    if (out[i] !== expect[i]) {
      console.log(`ELTÉRÉS a(z) ${k}. programban, ${i}. ciklus`);
      console.log(' JS :', expect[i].slice(0, 400)); console.log(' C++:', (out[i] || '').slice(0, 400));
      fs.writeFileSync(path.join(__dirname, 'mismatch_project.json'), JSON.stringify(p, null, 1));
      process.exit(1);
    }
  }
  ok++;
}
console.log(`Keresztellenőrzés: ${ok} véletlen program egyezik (${skipped} kihagyva fordítási hiba miatt).`);
