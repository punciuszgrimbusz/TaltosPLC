// Véletlen programokkal ellenőrzi, hogy a JS szimulátor és a firmware C++ VM-je
// bitre azonosan működik. Futtatás: node tests/cross_check.js [darabszám]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const E = require('../app/src/core.js');
const T = E;

let seed = parseInt(process.env.SEED || "12345", 10);
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (arr) => arr[ri(0, arr.length - 1)];

// Hatókör: az aktuálisan fordított blokkban elérhető lokális operandusok (#...), és a DB-változók
let SC = { bits: [], bitsOut: [], ints: [], intsOut: [] };
let useDB = false;
// tömbök (0.5.9): állandó index, mindig érvényes változó index (%MB22: 0..255), ritkán tartományon kívüli is (CPU-hiba)
const DBB0 = ['"Adat".b0', '"Adat".b1', '"Adat".b2', { toString: () => `"Adat".Ab[${ri(0, 255)}]` }, '"Adat".Ab[%MB22]', '"Adat".Ab["Adat".Ai]'];
const DBI0 = ['"Adat".i0', '"Adat".i1', '"Adat".i2', '%DB1.DBW8', { toString: () => `"Adat".A[${ri(-2, 5)}]` }, '"Adat".A["Adat".Ai]', { toString: () => `"Adat".W[${ri(0, 255)}]` }, '"Adat".W[%MB22]'];
const DBB = { get length() { return 1; } };
const withSc = (base, extra) => String(extra.length && rnd() < 0.45 ? pick(extra) : base());
const bitIn = () => withSc(() => pick(['%I0.' + ri(0, 7), '%M0.' + ri(0, 7), '%M1.' + ri(0, 7), '%Q0.' + ri(0, 3), (useDB ? pick(DBB0) : '%M3.' + ri(0, 7))]), SC.bits);
const bitOut = () => withSc(() => pick(['%M0.' + ri(0, 7), '%M1.' + ri(0, 7), '%Q0.' + ri(0, 7), '%M2.' + ri(0, 7), (useDB ? pick(DBB0) : '%M3.' + ri(0, 7))]), SC.bitsOut);
const intOp = () => withSc(() => pick(['%MW' + (20 + 2 * ri(0, 8)), String(ri(-40000, 40000) % 32768), String(ri(-5, 5)), (useDB ? pick(DBI0) : '%MW' + (20 + 2 * ri(0, 8)))]), SC.ints);
const intOut = () => withSc(() => pick(['%MW' + (20 + 2 * ri(0, 8)), (useDB ? pick(DBI0) : '%MW' + (20 + 2 * ri(0, 8)))]), SC.intsOut);
const dintOp = () => pick(['%MD' + (40 + 4 * ri(0, 4)), String(ri(-100000, 100000)), String(ri(-2, 2) * 1000000000)]);
const dintOut = () => '%MD' + (40 + 4 * ri(0, 4));
const realOp = () => pick(['%MD' + (64 + 4 * ri(0, 4)), (ri(-1000, 1000) / 8).toFixed(3), '0.0']);
const realOut = () => '%MD' + (64 + 4 * ri(0, 4));
const wordOp = () => pick(['%MW' + (90 + 2 * ri(0, 4)), '16#' + ri(0, 65535).toString(16)]);
const wordOut = () => '%MW' + (90 + 2 * ri(0, 4));

let instN = 0, AI = 0;
// DPRD_DAT / DPWR_DAT (fw 0.15.0): 256 olvasható és írható, 257 csak olvasható, minden más azonosító ismeretlen
function randDp() {
  const rd = rnd() < 0.5, rec = rd ? [`P#M${ri(20, 90)}.0 BYTE ${ri(4, 8)}`, '%MD40', '"Nt".d0', '"Nt".x1'] : [`P#M${ri(20, 90)}.0 BYTE ${ri(2, 6)}`, '%MW42', '"Nt".w0', '"Nt".x1'];
  return { t: 'B', k: rd ? 'DPRD_DAT' : 'DPWR_DAT', dt: '', dt2: '', inst: '', pins: { LADDR: pick(['256', '256', rd ? '"XY~IO"' : '"Dev~IO"', '%MW20', '"Nt".w0']), RET_VAL: pick(['', intOut(), wordOut()]), RECORD: pick(rec) } };
}
function randBox() {
  const kind = pick(['TON', 'TOF', 'TP', 'TONR', 'CTU', 'CTD', 'CTUD', 'SR', 'RS', 'R_TRIG', 'F_TRIG', 'P_TRIG', 'N_TRIG',
    'ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'NEG', 'ABS', 'INC', 'DEC', 'MIN', 'MAX', 'LIMIT', 'MOVE', 'ADDR', 'MULR', 'DIVR', 'SQRT', 'SQR',
    'CONV', 'ROUND', 'TRUNC', 'CEIL', 'FLOOR', 'NORM_X', 'SCALE_X', 'AND_W', 'OR_W', 'XOR_W', 'INV', 'SHL', 'SHR', 'ROL', 'ROR', 'ADDD', 'MULD',
    // fw 0.4.0
    'RFN', 'RFN', 'EXPT', 'CALCI', 'CALCD', 'CALCR', 'SWAP', 'SWAPD', 'MOVE_BLK', 'FILL_BLK', 'SEL', 'MUX', 'DEMUX', 'XADD', 'XAND', 'XMOVE', 'DECO', 'ENCO', 'STP', 'RE_TRIGR', 'JMPB', 'TCOIL', 'RT', 'PG', 'PG',
    // fw 0.10.0: új elemi típusok
    'NT', 'NT', 'NT', 'NT', 'NT', 'NT', 'NT', 'NT']);
  const b = (k, pins, x) => {
    const el = Object.assign({ t: 'B', k, dt: E.BOX[k].dt || '', dt2: E.BOX[k].dt2 || '', inst: E.BOX[k].inst ? 'I' + (instN++) : '', pins }, x || {});
    if (el.inst && SC.bits.length === 0 && k !== 'GET' && k !== 'PUT') (E.TIMER_KINDS.indexOf(k) >= 0 ? TIMERS : k.startsWith('CT') ? COUNTERS : TRIGS).push([el.inst, k, el.dt]);
    return el;
  };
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
    case 'NT': return ntBox(b);
    // Studio 0.7.0 / fw 0.5.1: bővített bemenetek (Insert input) és MOVE több kimenettel
    case 'XADD': { const k = pick(['ADD', 'MUL', 'MIN', 'MAX']), dt = pick(['Int', 'DInt', 'Real']), n = ri(3, 6), pins = {};
      const op = dt === 'Int' ? intOp : dt === 'DInt' ? dintOp : realOp, out = dt === 'Int' ? intOut : dt === 'DInt' ? dintOut : realOut;
      for (let i = 1; i <= n; i++) pins['IN' + i] = op(); pins.OUT = out(); return b(k, pins, { dt, n }); }
    case 'XAND': { const n = ri(3, 6), pins = {}; for (let i = 1; i <= n; i++) pins['IN' + i] = wordOp(); pins.OUT = wordOut(); return b(pick(['AND_W', 'OR_W', 'XOR_W']), pins, { n }); }
    case 'XMOVE': { const n = ri(2, 5), pins = { IN: intOp() }; for (let i = 1; i <= n; i++) if (i === 1 || rnd() < 0.8) pins['OUT' + i] = intOut(); return b('MOVE', pins, { n }); }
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
    case 'RFN': return b(pick(['EXP', 'LN', 'SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN', 'FRAC']), { IN: pick([realOp(), (ri(-300, 300) / 100).toFixed(2)]), OUT: realOut() });
    case 'EXPT': return pick([b(kind, { IN1: realOp(), IN2: realOp(), OUT: realOut() }), b(kind, { IN1: realOp(), IN2: String(ri(-4, 6)), OUT: realOut() }, { dt2: 'Int' }), b(kind, { IN1: (ri(-30, 30) / 10).toFixed(1), IN2: intOp(), OUT: realOut() }, { dt2: 'Int' })]);
    case 'CALCI': case 'CALCD': case 'CALCR': {
      const real = kind === 'CALCR', n = ri(2, 4);
      const pins = { OUT: real ? realOut() : kind === 'CALCD' ? dintOut() : intOut() };
      for (let i = 1; i <= n; i++) pins['IN' + i] = real ? realOp() : kind === 'CALCD' ? dintOp() : intOp();
      return b('CALCULATE', pins, { n, dt: real ? 'Real' : kind === 'CALCD' ? 'DInt' : 'Int', expr: randExpr(n, real, 3) });
    }
    case 'SWAP': return b(kind, { IN: wordOp(), OUT: wordOut() });
    case 'SWAPD': return b('SWAP', { IN: '%MD' + (80 + 4 * ri(0, 1)), OUT: '%MD' + (80 + 4 * ri(0, 1)) }, { dt: 'DWord' });
    case 'MOVE_BLK': if (useDB && rnd() < 0.5) {
      const el = () => pick([`"Adat".W[${ri(0, 240)}]`, '"Adat".W[%MB22]', '"Adat".W[%MB23]', `"Adat".A[${ri(-2, 5)}]`, '"Adat".A["Adat".Ai]']);
      return b(pick(['MOVE_BLK', 'UMOVE_BLK']), { IN: el(), COUNT: pick([String(ri(-1, 9)), '"Adat".i0', '%MW20', '"Adat".A["Adat".Ai]']), OUT: el() }, { dt: 'Int' });
    } { const dt = pick(['Int', 'Word', 'Byte']), w = dt === 'Byte' ? '%MB' : '%MW';
      return b(pick(['MOVE_BLK', 'UMOVE_BLK']), { IN: w + (20 + 2 * ri(0, 20)), COUNT: pick([String(ri(-1, 6)), '600', intOp()]), OUT: pick([w + (20 + 2 * ri(0, 20)), w + '1022']) }, { dt }); }
    case 'FILL_BLK': if (useDB && rnd() < 0.5) return b(pick(['FILL_BLK', 'UFILL_BLK']), { IN: intOp(), COUNT: pick([String(ri(-1, 9)), '"Adat".i0', '%MW20', '"Adat".A["Adat".Ai]']), OUT: pick([`"Adat".W[${ri(0, 240)}]`, '"Adat".W[%MB22]', '"Adat".A["Adat".Ai]']) }, { dt: 'Int' });
    return b(pick(['FILL_BLK', 'UFILL_BLK']), { IN: intOp(), COUNT: pick([String(ri(-1, 6)), '2000']), OUT: '%MW' + (20 + 2 * ri(0, 20)) });
    case 'SEL': return b(kind, { G: bitIn(), IN0: intOp(), IN1: intOp(), OUT: intOut() });
    case 'MUX': { const n = ri(2, 5); const pins = { K: pick([String(ri(-1, 6)), intOp()]), OUT: intOut() }; for (let i = 0; i < n; i++) pins['IN' + i] = intOp(); if (rnd() < 0.6) pins.ELSE = intOp(); return b(kind, pins, { n }); }
    case 'DEMUX': { const n = ri(2, 5); const pins = { K: pick([String(ri(-1, 6)), intOp()]), IN: intOp() }; for (let i = 0; i < n; i++) if (rnd() < 0.8) pins['OUT' + i] = intOut(); if (rnd() < 0.6) pins.ELSE = intOut(); return b(kind, pins, { n }); }
    case 'DECO': return b(kind, { IN: intOp(), OUT: wordOut() }, { dt: pick(['Byte', 'Word']) === 'Byte' ? 'Word' : 'Word' });
    case 'ENCO': return b(kind, { IN: wordOp(), OUT: intOut() });
    case 'STP': case 'RE_TRIGR': return b(kind, {});
    case 'PG': { // PUT/GET (fw 0.5.0): az 1-es kapcsolat a „visszahurok” (saját memória), a 2-es ismeretlen
      // Studio 0.10.6 / fw 0.9.0: 1–4 területpár, BUSY nélkül, ipari STATUS-kódok
      const put = rnd() < 0.5, na = pick([1, 1, 2, 3, 4]);
      const pins = { ID: pick(['1', '1', '3', '%MW20']), ERROR: pick(['', bitOut()]), STATUS: pick(['', wordOut()]) };
      for (let q = 1; q <= na; q++) {
        const n = pick([1, 2, 4, 6]);
        pins['ADDR_' + q] = pick([`P#M${ri(20, 60)}.0 BYTE ${n}`, `P#M1020.0 BYTE ${n}`, n === 2 ? '%MW' + (20 + 2 * ri(0, 8)) : put ? `P#M${ri(20, 60)}.0 BYTE ${n}` : `P#I0.0 BYTE ${n}`, n === 4 ? '%MD40' : put ? `P#M1020.0 BYTE ${n}` : `P#Q0.0 BYTE ${n}`]);
        pins[(put ? 'SD_' : 'RD_') + q] = pick([`P#M${ri(20, 60)}.0 BYTE ${n}`, n === 2 ? '%MW' + (20 + 2 * ri(0, 8)) : `P#M${ri(70, 90)}.0 BYTE ${n}`]);
        if (rnd() < 0.3) {   // egy bit (fw 0.9.1)
          pins['ADDR_' + q] = pick([`P#M${ri(20, 60)}.${ri(0, 7)} BOOL 1`, `%M${ri(20, 60)}.${ri(0, 7)}`].concat(put ? [] : [`P#I0.${ri(0, 7)} BOOL 1`]));
          pins[(put ? 'SD_' : 'RD_') + q] = pick([`%M${ri(70, 90)}.${ri(0, 7)}`, `P#M${ri(70, 90)}.${ri(0, 7)} BOOL 1`]);
        }
      }
      return b(put ? 'PUT' : 'GET', pins, { n: na });
    }
    case 'JMPB': {
      if (!LABELS.length) return b('MOVE', { IN: intOp(), OUT1: intOut() });
      const n = ri(2, 4);
      if (rnd() < 0.5) { const pins = { K: pick([String(ri(-1, 4)), intOp()]) }; for (let i = 0; i < n; i++) if (rnd() < 0.8) pins['DEST' + i] = pick(LABELS); pins.DEST0 = pick(LABELS); return b('JMP_LIST', pins, { n }); }
      const pins = { K: intOp(), DEST0: pick(LABELS) }; const cmps = [];
      for (let i = 0; i < n; i++) { pins['IN' + i] = String(ri(-3, 3)); if (rnd() < 0.8) pins['DEST' + i] = pick(LABELS); cmps.push(pick(E.SWITCH_CMPS)); }
      if (rnd() < 0.5) pins.ELSE = pick(LABELS);
      return b('SWITCH', pins, { n, cmps });
    }
    case 'TCOIL': { const k = pick(['TP', 'TON', 'TOF', 'TONR']); const nm = 'C' + (instN++); if (SC.bits.length === 0) TIMERS.push(nm); return { t: 'O', k, inst: nm, pt: 'T#' + ri(0, 800) + 'ms' }; }
    case 'RT': return TIMERS.length && SC.bits.length === 0 ? { t: 'O', k: 'RT', inst: ((t) => (typeof t === 'string' ? t : t[0]))(pick(TIMERS)) } : b('MOVE', { IN: intOp(), OUT1: intOut() });
    default: return b(kind, { IN: wordOp(), N: String(ri(0, 18)), OUT: wordOut() }, { dt: pick(['Byte', 'Word', 'DWord']) === 'DWord' ? 'DWord' : 'Word' });
  }
}
// új elemi típusok (fw 0.10.0): a mindig jelen lévő "Nt" DB változóin
const NT_T = { SInt: ['s0', 's1'], USInt: ['u0', 'u1'], UInt: ['w0', 'w1'], UDInt: ['d0', 'd1'], LReal: ['l0', 'l1', 'l2'] };
const NT_K = { SInt: () => 'SINT#' + ri(-128, 127), USInt: () => String(ri(0, 255)), UInt: () => 'UINT#' + ri(0, 65535), UDInt: () => 'UDINT#' + ri(0, 4294967295), LReal: () => pick(['LREAL#' + (ri(-100000, 100000) / 7).toFixed(6), (ri(-500, 500) / 3).toFixed(4), '0.0', '1.0E200']) };
const NT_MEM = [{ name: 'a', type: 'Int', start: '7' }, { name: 'b', type: 'Bool', start: 'TRUE' }, { name: 'c', type: 'LReal', start: '2.5' }, { name: 's', type: 'String[3]', start: "'pq'" }];
const ntOp = (t) => rnd() < 0.7 ? '"Nt".' + pick(NT_T[t]) : NT_K[t]();
const ntOut = (t) => '"Nt".' + pick(NT_T[t]);
function ntBox(b) {
  const t = pick(Object.keys(NT_T)), ints = ['SInt', 'USInt', 'UInt', 'UDInt'];
  const r = rnd();
  // dátum és idő (Studio 0.14.0 / fw 0.12.0)
  if (rnd() < 0.25) {
    const xv = () => pick(['"Nt".x0', '"Nt".x1', '"Nt".x2']);
    const p2 = (v) => String(v).padStart(2, '0');
    const xk = () => `DTL#${ri(1970, 2262)}-${p2(ri(1, 12))}-${p2(ri(1, 28))}-${p2(ri(0, 23))}:${p2(ri(0, 59))}:${p2(ri(0, 59))}` + (rnd() < 0.3 ? '.' + ri(0, 999999999) : '');
    const xl = () => rnd() < 0.7 ? xv() : xk();
    const tk = () => pick(['"Nt".tim', 'T#' + ri(0, 50000) + 'ms', 'T#-' + ri(0, 5) + 'd', 'T#24d', '%MD' + (20 + 4 * ri(0, 3))]);
    const dk = () => pick(['"Nt".dat', 'D#' + ri(1990, 2168) + '-0' + ri(1, 9) + '-1' + ri(0, 9), '"Nt".w0']);
    const ok = () => pick(['"Nt".tod', 'TOD#' + p2(ri(0, 23)) + ':' + p2(ri(0, 59)) + ':00.' + ri(0, 999), '"Nt".d0']);
    const q = rnd();
    if (q < 0.1) return b(pick(['RD_SYS_T', 'RD_LOC_T']), { RET_VAL: pick(['', intOut()]), OUT: xv() });
    if (q < 0.16) return b('WR_SYS_T', { IN: xl(), RET_VAL: intOut() });
    if (q < 0.2) return b('WR_LOC_T', { LOCTIME: xl(), DST: pick(['', '%M2.1', 'TRUE']), RET_VAL: intOut() });
    if (q < 0.34) { const d = pick(['DTL', 'Time_Of_Day', 'Time']); return b(pick(['T_ADD', 'T_SUB']), { IN1: d === 'DTL' ? xl() : d === 'Time' ? tk() : ok(), IN2: tk(), OUT: d === 'DTL' ? xv() : d === 'Time' ? '"Nt".tim' : '"Nt".tod' }, { dt: d }); }
    if (q < 0.46) { const d = pick(['DTL', 'Date', 'Time_Of_Day']); return b('T_DIFF', { IN1: d === 'DTL' ? xl() : d === 'Date' ? dk() : ok(), IN2: d === 'DTL' ? xl() : d === 'Date' ? dk() : ok(), OUT: '"Nt".tim' }, { dt: d }); }
    if (q < 0.54) return b('T_COMBINE', { IN1: dk(), IN2: ok(), OUT: xv() });
    if (q < 0.7) {
      const pr = pick([['DTL', 'Date'], ['DTL', 'Time_Of_Day'], ['Date', 'DTL'], ['Time', 'DInt'], ['DInt', 'Time'], ['Time', 'Int'], ['UDInt', 'Time'], ['Date', 'Int'], ['Time_Of_Day', 'DInt'], ['UDInt', 'Time_Of_Day'], ['DInt', 'Date']]);
      const src = { DTL: xl, Date: dk, Time: tk, DInt: dintOp, Int: intOp, UDInt: () => ntOp('UDInt'), Time_Of_Day: ok }[pr[0]]();
      const dst = { DTL: xv, Date: () => '"Nt".dat', Time: () => '"Nt".tim', DInt: dintOut, Int: intOut, Time_Of_Day: () => '"Nt".tod' }[pr[1]]();
      return b('T_CONV', { IN: src, OUT: dst }, { dt: pr[0], dt2: pr[1] });
    }
    if (q < 0.78) return b('TIME_TCK', { RET_VAL: '"Nt".tim' });
    if (q < 0.86) return b('MOVE', { IN: String(ri(0, 32)), OUT1: xv() + '.' + pick(['MONTH', 'DAY', 'HOUR', 'SECOND']) }, { dt: 'USInt' });
    return b('T_COMBINE', { IN1: dk(), IN2: ok(), OUT: xv() });
  }
  // szövegek (Studio 0.13.0 / fw 0.11.0)
  if (rnd() < 0.3) {
    const sv = () => pick(['"Nt".t1', '"Nt".t2', `"Nt".ta[${ri(0, 2)}]`, '"Nt".ta[%MB22]', '"Nt".P.s']);
    const sl = () => pick([sv(), sv(), `'${pick(['', 'a', 'xy', 'Hello', 'abcdefghij', "b$'c"])}'`]);
    const iv = () => pick([String(ri(-2, 12)), String(ri(0, 6)), '%MW' + (20 + 2 * ri(0, 8))]);
    const q = rnd();
    if (q < 0.12) return b('S_MOVE', { IN: sl(), OUT: sv() });
    if (q < 0.2) return b('LEN', { IN: sl(), OUT: intOut() });
    if (q < 0.32) return b('CONCAT', { IN1: sl(), IN2: sl(), OUT: sv() });
    if (q < 0.42) return b(pick(['LEFT', 'RIGHT']), { IN: sl(), L: iv(), OUT: sv() });
    if (q < 0.52) return b(pick(['MID', 'DELETE']), { IN: sl(), L: iv(), P: iv(), OUT: sv() });
    if (q < 0.6) return b('FIND', { IN1: sl(), IN2: sl(), OUT: intOut() });
    if (q < 0.68) return b('INSERT', { IN1: sl(), IN2: sl(), P: iv(), OUT: sv() });
    if (q < 0.76) return b('REPLACE', { IN1: sl(), IN2: sl(), L: iv(), P: iv(), OUT: sv() });
    if (q < 0.84) { const t2 = pick(['Int', 'DInt', 'USInt', 'SInt', 'UDInt', 'Char']); return b('S_CONV', { IN: t2 === 'Char' ? '"Nt".c0' : t2 === 'Int' ? intOp() : NT_T[t2] ? ntOp(t2) : dintOp(), OUT: sv() }, { dt: t2, dt2: 'String' }); }
    if (q < 0.92) { const t2 = pick(['Int', 'USInt', 'SInt', 'UDInt', 'Char']); return b('S_CONV', { IN: pick([sv(), "' -42x'", "'+7'", "'300'", "'abc'"]), OUT: t2 === 'Char' ? '"Nt".c0' : t2 === 'Int' ? intOut() : ntOut(t2) }, { dt: 'String', dt2: t2 }); }
    return b('S_MOVE', { IN: sl(), OUT: sv() });
  }
  // struktúratömb (Studio 0.13.0): tagok állandó és változó indexszel, egész elem másolása
  if (rnd() < 0.3) {
    const ix = () => pick([String(ri(0, 3)), '%MB22', '"Nt".u0', String(ri(0, 3))]);
    const q = rnd();
    if (q < 0.4) return b('ADD', { IN1: `"Nt".S[${ix()}].a`, IN2: intOp(), OUT: `"Nt".S[${ix()}].a` }, { dt: 'Int' });
    if (q < 0.6) return b('MUL', { IN1: `"Nt".S[${ix()}].c`, IN2: ntOp('LReal'), OUT: `"Nt".S[${ix()}].c` }, { dt: 'LReal' });
    if (q < 0.8) return b('MOVE', { IN: `"Nt".S[${ri(0, 3)}]`, OUT1: `"Nt".S[${ri(0, 3)}]` }, { dt: 'Int' });
    return b('MOVE', { IN: `"Nt".P.a`, OUT1: `"Nt".S[${ix()}].a` }, { dt: 'Int' });
  }
  if (r < 0.35) { const k = pick(t === 'LReal' ? ['ADD', 'SUB', 'MUL', 'DIV', 'MIN', 'MAX'] : ['ADD', 'SUB', 'MUL', 'DIV', 'MOD', 'MIN', 'MAX']); return b(k, { IN1: ntOp(t), IN2: ntOp(t), OUT: ntOut(t) }, { dt: t }); }
  if (r < 0.5) { const t2 = pick([...ints, 'LReal', 'Int', 'DInt', 'Real']); const src = rnd() < 0.5 ? t : t2, dst = src === t ? t2 : t;
    const op = (x, o) => NT_T[x] ? (o ? ntOut(x) : ntOp(x)) : x === 'Int' ? (o ? intOut() : intOp()) : x === 'DInt' ? (o ? dintOut() : dintOp()) : (o ? realOut() : realOp());
    return b('CONV', { IN: op(src), OUT: op(dst, true) }, { dt: src, dt2: dst }); }
  if (r < 0.6) return b('MOVE', { IN: ntOp(t), OUT1: ntOut(t) }, { dt: t });
  if (r < 0.7 && t !== 'LReal') return b(pick(['INC', 'DEC']), { 'IN/OUT': ntOut(t) }, { dt: t });
  if (r < 0.8 && t === 'LReal') return pick([b(pick(['SQR', 'SQRT', 'ABS', 'NEG']), { IN: ntOp(t), OUT: ntOut(t) }, { dt: t }),
    (() => { const o = pick(ints); return b(pick(['ROUND', 'TRUNC', 'CEIL', 'FLOOR']), { IN: ntOp(t), OUT: ntOut(o) }, { dt: 'LReal', dt2: o }); })()]);
  if (r < 0.9 && (t === 'SInt' || t === 'LReal')) return b(pick(['ABS', 'NEG']), { IN: ntOp(t), OUT: ntOut(t) }, { dt: t });
  if (t === 'UDInt' || t === 'UInt') { const k = pick(['CTU', 'CTD']); return b(k, { [k === 'CTU' ? 'R' : 'LD']: bitIn(), PV: NT_K[t](), CV: ntOut(t) }, { dt: t }); }
  return b('LIMIT', { MN: ntOp(t), IN: ntOp(t), MX: ntOp(t), OUT: ntOut(t) }, { dt: t });
}
let LABELS = [], TIMERS = [], COUNTERS = [], TRIGS = [];
// PUT/GET „visszahurok” – a vm_host.cpp 'J' parancsával azonosan
function loopbackJobs(vm) {
  let i;
  while ((i = vm.jobTake()) >= 0) {
    const j = vm.jobs[i];
    if (j.conn !== 1) { vm.jobDone(i, 3); continue; }
    if (j.area & 0x80) {   // egy bit (fw 0.9.1): 0x80 | bit << 4 | terület
      const a = j.area & 15, bit = (j.area >> 4) & 7, m = vm.mem[a];
      if (!m || !(a <= 2 || a === 6) || j.off >= m.length || (j.put && a !== 2 && a !== 6)) { vm.jobDone(i, 5); continue; }
      if (j.put) { m[j.off] = j.data[0] & 1 ? m[j.off] | (1 << bit) : m[j.off] & ~(1 << bit); vm.jobDone(i, 0); }
      else vm.jobDone(i, 0, Uint8Array.of((m[j.off] >> bit) & 1));
      continue;
    }
    const m = vm.mem[j.area];
    if (!m || !(j.area <= 2 || j.area === 6) || j.off + j.len > m.length) { vm.jobDone(i, 5); continue; }
    if (j.put) { if (j.area !== 2 && j.area !== 6) { vm.jobDone(i, 5); continue; } m.set(j.data.subarray(0, j.len), j.off); vm.jobDone(i, 0); }
    else vm.jobDone(i, 0, m.subarray(j.off, j.off + j.len));
  }
}
function randExpr(n, real, depth) {
  const leaf = () => (rnd() < 0.7 ? 'IN' + ri(1, n) : real ? (ri(-50, 50) / 4).toFixed(2) : String(ri(-9, 9)).replace(/^-/, '0-'));
  if (depth <= 0 || rnd() < 0.3) return leaf();
  const a = randExpr(n, real, depth - 1), c = randExpr(n, real, depth - 1);
  const r = rnd();
  if (r < 0.5) return '(' + a + ' ' + pick(['+', '-', '*', '/', real ? '*' : 'MOD']) + ' ' + c + ')';
  if (r < 0.6) return '-' + a;
  if (r < 0.75) return pick(['MIN', 'MAX']) + '(' + a + ', ' + c + ')';
  if (r < 0.85) return pick(['ABS', 'SQR']) + '(' + a + ')';
  if (real) return rnd() < 0.3 ? '(' + a + ' ** ' + c + ')' : pick(['SQRT', 'EXP', 'LN', 'SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN', 'FRAC', 'TRUNC']) + '(' + a + ')';
  return a;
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
    else if (r < 0.45 && rnd() < 0.25) items.push({ t: 'B', k: pick(['CMP_EQ', 'CMP_NE', 'CMP_LT', 'CMP_GE', 'CMP_GT', 'CMP_LE']), dt: 'DTL', dt2: '', inst: '', pins: { IN1: pick(['"Nt".x0', '"Nt".x1', 'DTL#2012-01-01-00:00:05']), IN2: pick(['"Nt".x2', '"Nt".x1', 'DTL#2026-12-19-12:00:00']) } });
    else if (r < 0.45 && rnd() < 0.5) items.push({ t: 'B', k: pick(['CMP_EQ', 'CMP_NE', 'CMP_LT', 'CMP_GE', 'CMP_GT', 'CMP_LE']), dt: 'String', dt2: '', inst: '', pins: { IN1: pick(['"Nt".t1', '"Nt".t2', `"Nt".ta[${ri(0, 2)}]`, "'abc'", "'Hello'"]), IN2: pick(['"Nt".t1', '"Nt".ta[%MB22]', "'ab'", "''"]) } });
    else if (r < 0.45) items.push({ t: 'B', k: pick(['OK', 'NOT_OK']), dt: 'Real', dt2: '', inst: '', pins: { IN: realOp() } });
    else if (r < 0.52 && SC.bits.length === 0 && (TIMERS.length || COUNTERS.length || TRIGS.length)) items.push({ t: 'C', k: pick(['NO', 'NC']), op: memberBit() });
    else items.push({ t: 'C', k: pick(['NO', 'NC']), op: bitIn() });
  }
  return items;
}
// példány-tagok: "Példány".Q / .IN, számlálónál .QU / .QD / .CU / .CD
function memberBit() {
  const all = TIMERS.map((t) => [typeof t === 'string' ? t : t[0], 'T']).concat(COUNTERS.map((c) => [c[0], c[1]]), TRIGS.map((c) => [c[0], 'TRIG']));
  const [nm, k] = pick(all);
  const m = k === 'T' ? pick(['Q', 'IN']) : k === 'TRIG' ? pick(['Q', 'CLK']) : k === 'CTUD' ? pick(['QU', 'QD', 'CU', 'CD']) : pick(['Q', 'QU', 'QD', 'CU', 'CD']);
  return '"' + nm + '".' + m;
}
let allowCalls = false;
// Bool bemenetek elé véletlen logika (pinNets) – a bemenet a bal sínről indul
function withPinLogic(el) {
  if (el.t !== 'B' || rnd() < 0.6) return el;
  for (const pn of ['R', 'R1', 'S1', 'LD', 'CD', 'X', 'En']) {
    if (pn in el.pins && rnd() < 0.7) { el.pinNets = el.pinNets || {}; el.pinNets[pn] = { t: 'S', items: randLogic(1) }; if (rnd() < 0.5) delete el.pins[pn]; }
  }
  return el;
}
function randOutput() {
  const r = rnd();
  if (allowCalls && r < 0.12) return withPinLogic(callFC());
  if (allowCalls && r < 0.24) return withPinLogic(callFB());
  if (r < 0.45) return withPinLogic(fixDw(randBox()));
  return { t: 'O', k: pick(['=', '/', 'S', 'R', 'P', 'N', '=', '=']), op: bitOut(), mem: pick(['', '%M5.' + ri(0, 7)]) };
}
function randNetwork(calls) {
  allowCalls = calls !== false;
  const items = randLogic(0);
  items.push(randOutput());
  // nyitott leágazás egy köztes pontból, saját kimenettel (az eredménye nem VAGY-ol vissza)
  if (rnd() < 0.25 && items.length > 1) { const k = ri(0, items.length - 2); const rest = items.splice(k); items.push({ t: 'P', branches: [{ t: 'S', items: rest }, { t: 'S', open: true, items: randLogic(1).concat([randOutput()]) }] }); }
  if (rnd() < 0.3) items.push({ t: 'P', branches: [{ t: 'S', items: [randOutput()] }, { t: 'S', items: [{ t: 'C', k: 'NO', op: bitIn() }, randOutput()] }] });
  else if (rnd() < 0.3) items.push(randOutput());
  return items;
}

const V = (name, type, extra) => Object.assign({ name, type }, extra || {});
function scopeFC() {
  return { bits: ['#X', '#Z'], bitsOut: ['#Z', '#Tb'], ints: ['#A', '#T1', '#IO', '#Ret_Val', '#TA[2]', '#TA["Adat".Ti]'], intsOut: ['#T1', '#IO', '#Y', '#Ret_Val', '#TA[4]'] };
}
function scopeFB() {
  return { bits: ['#En', '#Q', '#S1', '#Tb', '#SB[%MB23]'], bitsOut: ['#Q', '#S1', '#Tb', '#SB[%MB22]'], ints: ['#N', '#Cnt', '#O', '#T1', '#SA[1]', '#SA[%MB22]'], intsOut: ['#Cnt', '#O', '#T1', '#SA[%MB23]', '#SA[0]'] };
}
function genBlocks() {
  const blocks = [];
  SC = scopeFC();
  blocks.push({ name: 'Fv', type: 'FC', number: 1, lang: 'LAD',
    iface: { Input: [V('A', 'Int'), V('X', 'Bool')], Output: [V('Y', 'Int'), V('Z', 'Bool')], InOut: [V('IO', 'Int')], Temp: [V('T1', 'Int'), V('Tb', 'Bool'), V('TA', 'Array[1..4] of Int')], Return: 'Int' },
    networks: Array.from({ length: ri(1, 4) }, () => T.newNetwork(randNetwork(false))) });
  SC = scopeFB();
  blocks.push({ name: 'Blk', type: 'FB', number: 1, lang: 'LAD',
    iface: { Input: [V('En', 'Bool'), V('N', 'Int', { default: String(ri(-5, 5)) })], Output: [V('Q', 'Bool'), V('O', 'Int')], InOut: [], Static: [V('Cnt', 'Int', { default: String(ri(0, 3)) }), V('S1', 'Bool'), V('SA', 'Array[0..255] of Int', { default: '1;2;3' }), V('SB', 'Array[0..255] of Bool', { default: 'TRUE;FALSE;TRUE' })], Temp: [V('T1', 'Int'), V('Tb', 'Bool')] },
    networks: Array.from({ length: ri(1, 4) }, () => T.newNetwork(randNetwork(false))) });
  SC = { bits: [], bitsOut: [], ints: [], intsOut: [] };
  blocks.push({ name: 'Adat', type: 'DB', number: 1, vars: [V('b0', 'Bool', { start: pick(['TRUE', 'FALSE']) }), V('b1', 'Bool'), V('b2', 'Bool'), V('i0', 'Int', { start: String(ri(-100, 100)) }), V('i1', 'Int'), V('i2', 'Int'), V('i3', 'Int'),
    V('Ti', 'Int', { start: String(ri(1, 4)) }), V('Ai', 'Int', { start: String(AI = pick([ri(-2, 5), ri(-2, 5), ri(-2, 5), 9])) }), V('A', 'Array[-2..5] of Int', { start: '7;-3;12' }), V('Ab', 'Array[0..255] of Bool', { start: 'TRUE;TRUE;FALSE;TRUE' }), V('W', 'Array[0..255] of Int')] });
  blocks.push({ name: 'Blk_DB1', type: 'DB', number: 2, instanceOf: 'Blk' }, { name: 'Blk_DB2', type: 'DB', number: 3, instanceOf: 'Blk' });
  // TIA-szerű példányok (fw 0.14.0): időzítő Static-ban (#VT), multipéldány (Outer.#In1 : "Blk")
  if (rnd() < 0.6) {
    const blk = blocks.find((x) => x.name === 'Blk');
    blk.iface.Static.push(V('VT', pick(['TON_TIME', 'IEC_TIMER'])));
    blk.networks.push(T.newNetwork([{ t: 'C', k: 'NO', op: pick(['#En', '#S1', '#Tb']) }, { t: 'B', k: 'TON', dt: '', dt2: '', inst: '#VT', pins: { PT: 'T#' + ri(0, 400) + 'ms', ET: '' } }, { t: 'O', k: '=', op: '#Q' }]));
    blocks.push({ name: 'Outer', type: 'FB', number: 2, lang: 'LAD', iface: { Input: [V('A', 'Bool')], Output: [V('B', 'Bool'), V('N', 'Int')], InOut: [], Static: [V('In1', '"Blk"'), V('Z', 'Int', { default: '5' })], Temp: [] },
      networks: [T.newNetwork([{ t: 'B', k: 'CALL', block: 'Blk', inst: '#In1', pins: { En: '#A', N: '#Z', Q: '#B', O: '#N' } }]), T.newNetwork([{ t: 'C', k: 'NO', op: '#In1.Q' }, { t: 'B', k: 'INC', dt: 'Int', dt2: '', inst: '', pins: { 'IN/OUT': '#Z' } }])] },
      { name: 'Outer_DB', type: 'DB', number: 4, instanceOf: 'Outer' });
    OUTER = true;
  }
  if (rnd() < 0.5) blocks.push({ name: 'Startup', type: 'OB', number: 100, lang: 'LAD', networks: [T.newNetwork([{ t: 'B', k: 'MOVE', dt: 'Int', dt2: '', inst: '', pins: { IN: String(ri(-9, 9)), OUT1: '"Adat".i1' } }])] });
  return blocks;
}
function callFC() {
  return { t: 'B', k: 'CALL', block: 'Fv', inst: '', pins: { A: intOp(), X: bitIn(), Y: pick(['', intOut()]), Z: pick(['', bitOut()]), IO: intOut(), Ret_Val: pick(['', intOut()]) } };
}
let OUTER = false;
function callOuter() { return { t: 'B', k: 'CALL', block: 'Outer', inst: 'Outer_DB', pins: { A: bitIn(), B: bitOut(), N: intOut() } }; }
function callFB() {
  const pins = {};
  if (rnd() < 0.8) pins.En = bitIn();
  if (rnd() < 0.5) pins.N = intOp();
  if (rnd() < 0.6) pins.Q = bitOut();
  if (rnd() < 0.6) pins.O = intOut();
  return { t: 'B', k: 'CALL', block: 'Blk', inst: pick(['Blk_DB1', 'Blk_DB2']), pins };
}

const host = path.join(__dirname, 'vm_host');
const N = parseInt(process.argv[2] || '300', 10);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tplc-'));
const hexs = (a, n) => Array.from(a.slice(0, n)).map((x) => x.toString(16).padStart(2, '0')).join('');
let ok = 0, skipped = 0, withCalls = 0, newInstr = 0, withArr = 0, newTypes = 0, withTime = 0, withIrqN = 0, withInst = 0, withDp = 0;
const seen = {};
for (let k = 0; k < N; k++) {
  const p = E.createProject();
  p.tags = []; p.device.pins = [];
  // rendszer- és órajel-memória (MB1 / MB0) – a véletlen programok %M0.x / %M1.x biteket is olvasnak
  if (rnd() < 0.5) p.device.sysMem = { enabled: true, byte: 1 };
  if (rnd() < 0.5) p.device.clockMem = { enabled: true, byte: 0 };
  const withBlocks = rnd() < 0.7;
  useDB = withBlocks;
  TIMERS = []; COUNTERS = []; TRIGS = []; LABELS = [];
  // az "Nt" DB elöl, hogy a D-terület összevetett 2048 bájtjába essen
  p.blocks.push({ name: 'Nt', type: 'DB', number: 9, vars: ['s0', 's1', 'u0', 'u1', 'w0', 'w1', 'd0', 'd1', 'l0', 'l1', 'l2'].map((n) => ({ name: n, type: { s: 'SInt', u: 'USInt', w: 'UInt', d: 'UDInt', l: 'LReal' }[n[0]], start: n[0] === 'l' ? String(ri(-9999, 9999) / 13) : String(ri(0, 127)), comment: '' }))
    .concat([{ name: 'S', type: 'Array[0..3] of Struct', members: NT_MEM }, { name: 'P', type: 'Struct', members: NT_MEM, starts: { a: String(ri(-50, 50)) } },
      { name: 't1', type: 'String[8]', start: "'abc'" }, { name: 't2', type: 'String[12]', start: "'Hello W'" }, { name: 'ta', type: 'Array[0..2] of String[5]', start: "'xy';'z'" }, { name: 'c0', type: 'Char', start: "'Q'" },
      { name: 'x0', type: 'DTL' }, { name: 'x1', type: 'DTL' }, { name: 'x2', type: 'DTL' }, { name: 'dat', type: 'Date', start: 'D#2026-12-19' }, { name: 'tod', type: 'Time_Of_Day', start: 'TOD#23:59:00' }, { name: 'tim', type: 'Time', start: 'T#1h' }]) });
  if (rnd() < 0.5) p.device.clock = { off: pick([60, -300, 330, 0, 840]), dst: rnd() < 0.7, dstOff: pick([60, 30]), start: [ri(1, 12), ri(1, 5), ri(1, 7), ri(0, 23), 0], end: [ri(1, 12), ri(1, 5), ri(1, 7), ri(0, 23), 30] };
  OUTER = false;
  if (withBlocks) p.blocks.push(...genBlocks());
  // megszakítás-OB-k (fw 0.13.0): ciklikus, késleltetett, hardveres – a VM-ek a folyamattükörből és a gazda órájából
  const withIrq = rnd() < 0.5;
  if (withIrq) {
    const X = (k, pins, dt) => ({ t: 'B', k, dt: dt || '', dt2: '', inst: '', pins });
    const ob = (name, number, nets, x) => Object.assign({ name, type: 'OB', number, lang: 'LAD', iface: {}, networks: nets.map((n) => E.newNetwork(n)) }, x || {});
    const cyc = ri(1, 40);
    p.blocks.push(ob('Cyc', 30 + ri(0, 2), [[X('INC', { 'IN/OUT': '%MW90' }, 'Int')], [X('MOVE', { IN: '#Event_Count', OUT1: '%MW92' }, 'Int')], [{ t: 'C', k: 'NO', op: '#Initial_Call' }, { t: 'O', k: 'S', op: '%M94.0' }]], { cyclic: { cycleMs: cyc, phaseMs: ri(0, cyc - 1) }, prio: pick([undefined, ri(2, 24)]) }),
      ob('Del', 20, [[X('INC', { 'IN/OUT': '%MW96' }, 'Int')], [X('MOVE', { IN: '#Sign', OUT1: '%MW98' }, 'Word')]], { prio: pick([undefined, ri(2, 24)]) }),
      ob('Hw', 40, [[X('INC', { 'IN/OUT': '%MW100' }, 'Int')], [X('MOVE', { IN: '#IChannel', OUT1: '%MB102' }, 'USInt'), X('MOVE', { IN: '#EventType', OUT1: '%MB103' }, 'Byte')]]));
    p.device.pins = [{ addr: '%I0.' + ri(0, 3), kind: 'DI', gpio: 18, invert: false, pullup: false, hwRise: 40, hwFall: pick([40, undefined]) }];
    const srt = X('SRT_DINT', { OB_NR: pick(['Del', '20', '21']), DTIME: 'T#' + ri(0, 60) + 'ms', SIGN: 'W#16#' + ri(0, 65535).toString(16), RET_VAL: '%MW104' });
    p.blocks[0].networks = [E.newNetwork([{ t: 'C', k: 'NO', op: '%I0.' + ri(4, 7) }, srt])];
    const extra = [X('CAN_DINT', { OB_NR: '20', RET_VAL: '%MW106' }), X('QRY_DINT', { OB_NR: '20', RET_VAL: '%MW108', STATUS: '%MW110' }),
      X('SET_CINT', { OB_NR: 'Cyc', CYCLE: String(1000 * ri(0, 30)), PHASE: '0', RET_VAL: '%MW112' }), X('QRY_CINT', { OB_NR: 'Cyc', RET_VAL: '%MW114', CYCLE: '%MD116', PHASE: '%MD120', STATUS: '%MW124' }),
      X('DETACH', { OB_NR: '40', EVENT: '', RET_VAL: '%MW126' }), X('ATTACH', { OB_NR: '40', EVENT: '1', ADD: 'TRUE', RET_VAL: '%MW126' }), X('DIS_AIRT', { RET_VAL: '%MW128' }), X('EN_AIRT', { RET_VAL: '%MW128' })];
    for (const b of extra) if (rnd() < 0.4) p.blocks[0].networks.push(E.newNetwork([{ t: 'C', k: pick(['NO', 'NC']), op: '%I0.' + ri(4, 7) }, b]));
  }
  TIMERS = []; COUNTERS = []; TRIGS = [];
  SC = { bits: [], bitsOut: [], ints: [], intsOut: [] };
  const nNet = ri(2, 8);
  const labelAt = new Map();
  for (let q = 1; q < nNet; q++) if (rnd() < 0.3) { const L = 'L' + q; labelAt.set(q, L); LABELS.push(L); }
  const irqNets = (withIrq ? p.blocks[0].networks : []).concat(OUTER ? [E.newNetwork([callOuter()])] : []);
  p.blocks[0].networks = Array.from({ length: nNet }, (_, q) => { const nw = E.newNetwork(randNetwork(withBlocks)); if (labelAt.has(q)) nw.label = labelAt.get(q); return nw; }).concat(irqNets);
  // tag-hivatkozás az utolsó hálózatban is (a példány a doboz előtt / után)
  if (TIMERS.length || COUNTERS.length || TRIGS.length) p.blocks[0].networks.unshift(E.newNetwork([{ t: 'C', k: 'NO', op: memberBit() }, { t: 'O', k: '=', op: bitOut() }]));
  if (COUNTERS.length && rnd() < 0.5) { const c = pick(COUNTERS); p.blocks[0].networks.push(E.newNetwork([{ t: 'B', k: 'MOVE', dt: NT_T[c[2]] ? c[2] : 'Int', dt2: '', inst: '', pins: { IN: '"' + c[0] + '".CV', OUT1: NT_T[c[2]] ? ntOut(c[2]) : intOut() } }])); }
  if (TIMERS.length && rnd() < 0.5) { const t = pick(TIMERS); p.blocks[0].networks.push(E.newNetwork([{ t: 'B', k: 'MOVE', dt: 'Time', dt2: '', inst: '', pins: { IN: '"' + (typeof t === 'string' ? t : t[0]) + '".ET', OUT1: '%MD' + (100 + 4 * ri(0, 3)) } }])); }
  // tömbhatár: blokkmásolás pont a tömb végéig / egy elemmel túl (ENO 0)
  if (withBlocks) { const bk = pick(['MOVE_BLK', 'FILL_BLK']); p.blocks[0].networks.push(E.newNetwork([{ t: 'B', k: bk, dt: 'Int', dt2: '', inst: '', pins: { IN: pick(['"Adat".A["Adat".Ai]', '"Adat".A[%MB21]', bk === 'FILL_BLK' ? '7' : '"Adat".A[-2]']), COUNT: pick([String(ri(0, 9)), '"Adat".i0', String(5 - AI + ri(0, 1)), String(5 - AI + ri(0, 1))]), OUT: pick(['"Adat".W[%MB23]', '"Adat".A["Adat".Ai]', '"Adat".W[%MB21]']) } }, { t: 'O', k: '=', op: '%M4.' + ri(0, 7) }])); }
  // látható példány-DB-k (TIA: IEC_Timer_0_DB): az OB1 időzítői/élei egy része saját DB-t kap ugyanazzal a névvel
  let withVis = false;
  if (rnd() < 0.5) {
    let dbn = 40;
    const made = new Set();
    for (const net of p.blocks[0].networks) E.walk(net.root, (el) => {
      if (!el.inst || made.has(el.inst.toLowerCase()) || rnd() < 0.3) return;
      const k = el.t === 'O' && E.COILS[el.k] && E.COILS[el.k].timer ? el.k : el.t === 'B' ? el.k : null;
      if (!k || !(E.TIMER_KINDS.indexOf(k) >= 0 || k === 'R_TRIG' || k === 'F_TRIG')) return;
      made.add(el.inst.toLowerCase());
      p.blocks.push({ name: el.inst, type: 'DB', number: dbn++, instanceOf: E.TIMER_KINDS.indexOf(k) >= 0 ? pick(['IEC_TIMER', k + '_TIME']) : k });
      withVis = true;
    });
    // -(PT)- egy látható időzítőre
    const tdb = p.blocks.find((b) => b.instanceOf && /TIME|TIMER/.test(b.instanceOf));
    if (tdb && tdb.instanceOf !== 'TONR_TIME') p.blocks[0].networks.push(E.newNetwork([{ t: 'C', k: 'NO', op: '%I0.' + ri(0, 7) }, { t: 'O', k: 'PT', inst: tdb.name, pt: 'T#' + ri(0, 500) + 'ms' }]));
  }
  // bemenet-logika forrása néha a fő sor egy korábbi pontja (megcsapolás)
  for (const net of p.blocks[0].networks) net.root.items.forEach((it, k) => { for (const [, ps] of E.pinSeriesList(it)) if (rnd() < 0.5) ps.tap = { s: net.root.id, i: ri(0, k) }; });
  if (rnd() < 0.6) for (let q = ri(1, 4); q > 0; q--) p.blocks[0].networks.push(E.newNetwork((rnd() < 0.5 ? [{ t: 'C', k: 'NO', op: '%I0.' + ri(0, 7) }] : []).concat([randDp(), { t: 'O', k: '=', op: '%Q7.' + ri(0, 7) }])));
  const hw = [{ id: 256, name: 'Dev~IO', devName: 'Dev', iOff: 8, iLen: 4, qOff: 4, qLen: 2, st: 40, rd: 1, wr: 2 }, { id: 257, name: 'XY~IO', devName: 'XY', iOff: 12, iLen: 3, qOff: 0, qLen: 0, st: 42, rd: 3, wr: 0 }];
  const r = E.compileProject(p, { hw, pgConns: [{ id: 1, kind: 0, unit: 1, ip: '', host: 'loop', tmo: 1000 }, { id: 3, kind: 1, unit: 5, ip: '', host: '', tmo: 1000 }] });
  if (!r.ok) { skipped++; if (skipped < 6 || process.env.SHOWALL) console.log('kihagyva:', r.errors[0].msg); continue; }
  if (withBlocks) withCalls++;
  const fwv = (v) => v.split('.').map(Number).reduce((a, x) => a * 1000 + x, 0);
  if (fwv(r.minFirmware) >= fwv('0.4.0')) newInstr++;
  if (fwv(r.minFirmware) >= fwv('0.10.0')) newTypes++;
  if (fwv(r.minFirmware) >= fwv('0.12.0')) withTime++;
  if (fwv(r.minFirmware) >= fwv('0.13.0')) withIrqN++;
  if (fwv(r.minFirmware) >= fwv('0.14.0')) withInst++;
  if (r.minFirmware === '0.15.0') withDp++;
  if (r.minFirmware === '0.4.1') withArr++;
  const js = JSON.stringify(p);
  for (const kw of ['CALCULATE', 'JMP_LIST', 'SWITCH', '"RT"', 'MOVE_BLK', '".Q"', 'STP', '"GET"', '"PUT"', '"DPRD_DAT"', '"DPWR_DAT"']) if (js.indexOf(kw) >= 0) seen[kw] = (seen[kw] || 0) + 1;
  const vm = new E.VM(); vm.load(r.image);
  const lines = [];
  const expect = [];
  let now = ri(0, 0xFFFFFFFF);
  // a gazda órája ciklus közben (64 lépésenként egy hívás): a ciklus idejétől lépésenként 1 ms
  let hc = 0;
  if (withIrq && rnd() < 0.5) { lines.push('H'); vm.irqHook = () => (hc = (hc + 1) >>> 0); }
  for (let s = 0; s < 60; s++) {
    const writes = [[0, 0, ri(0, 255)]];
    if (rnd() < 0.2) for (let w = 0; w < 4; w++) writes.push([2, ri(20, 59), ri(0, 255)]);
    if (rnd() < 0.1) { const f = new Float32Array([ri(-20000, 20000) / pick([1, 3, 7, 0.5])]); const b = new Uint8Array(f.buffer); const off = 64 + 4 * ri(0, 4); for (let q = 0; q < 4; q++) writes.push([2, off + q, b[3 - q]]); }
    for (const [a, off, v] of writes) { vm.mem[a][off] = v; lines.push(`W ${a} ${off} ${v}`); }
    if (r.minFirmware === '0.15.0') {
      if (rnd() < 0.5) lines.push(...[8, 9, 10, 11, 12, 13, 14].map((off) => { const v = vm.mem[0][off] = ri(0, 255); return `W 0 ${off} ${v}`; }));
      for (const off of [40, 41, 42, 43]) if (rnd() < 0.4) { const v = vm.mem[0][off] = pick([0, 0, 0, 1, 2, 0x82, 0xFF]); lines.push(`W 0 ${off} ${v}`); }
      if (rnd() < 0.2) { vm.mem[2][20] = 1; vm.mem[2][21] = ri(0, 2); lines.push('W 2 20 1', `W 2 21 ${vm.mem[2][21]}`); }
    }
    now = (now + ri(0, 300)) >>> 0;
    if (rnd() < 0.5) { lines.push('J'); loopbackJobs(vm); }
    lines.push(`${s === 0 ? 'R' : 'S'} ${now}`);
    hc = now;
    const good = vm.scan(now, s === 0);
    expect.push(`Q:${hexs(vm.mem[1], 8)} M:${hexs(vm.mem[2], 128)} X:${hexs(vm.mem[3], 256)} D:${hexs(vm.mem[6], 2048)} T:${hexs(vm.trace, 32)} F:${good ? 0 : 1} S:${vm.stopReq ? 1 : 0}${vm.retrig ? 1 : 0}`);
    if (!good) break;
  }
  const imgF = path.join(tmp, 'p.bin'), scF = path.join(tmp, 's.txt');
  fs.writeFileSync(imgF, r.image); fs.writeFileSync(scF, lines.join('\n') + '\n');
  const out = execFileSync(host, [imgF, scF]).toString().trim().split('\n');
  for (let i = 0; i < expect.length; i++) {
    if (out[i] !== expect[i]) {
      console.log(`ELTÉRÉS a(z) ${k}. programban, ${i}. ciklus`);
      console.log(' JS :', expect[i].slice(0, 400)); console.log(' C++:', (out[i] || '').slice(0, 400));
      fs.writeFileSync(path.join(__dirname, 'mismatch_project.json'), JSON.stringify(p, null, 1)); fs.writeFileSync(path.join(__dirname, 'mismatch_scen.txt'), lines.join('\n') + '\n');
      process.exit(1);
    }
  }
  ok++;
}
console.log(`Keresztellenőrzés: ${ok} véletlen program egyezik, ebből ${withCalls} FC/FB/DB hívásokkal, ${newInstr} 0.4.0-s utasításokkal, ${withArr} változó indexű tömbelemmel, ${withDp} DPRD_DAT / DPWR_DAT-tal, ${newTypes} új elemi típussal, ${withTime} dátum-/időutasítással, ${withIrqN} megszakítás-OB-val, ${withInst} látható példánnyal / multipéldánnyal (${skipped} kihagyva fordítási hiba miatt).`);
if (process.env.SHOWALL) console.log(seen);
