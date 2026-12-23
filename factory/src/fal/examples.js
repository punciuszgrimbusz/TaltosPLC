// A gyakorlófal kész kapcsolásai
import { NO, PAR, net, attach } from '../examples.js';
import { createDoc, createItem, connect, itemOf, settle, tidy } from './model.js';

const NC = (op) => ({ t: 'C', k: 'NC', op }), CO = (k, op) => ({ t: 'O', k, op }), Q = (x) => '"' + x + '"';
class Build {
  constructor(name) { this.d = createDoc(name); }
  add(type, name, x, y, rot, p, on) { const i = createItem(this.d, type, x, y, rot, p); i.name = name; if (on) i.sw.be = true; this.d.items.push(i); return this; }
  reed(name, host, end) { const h = this.id(host), i = createItem(this.d, 'reed'); i.name = name; i.host = h; i.u = (end ? 1 : -1) * itemOf(this.d, h).p.stroke / 2; this.d.items.push(i); settle(this.d); return this; }
  id(n) { return this.d.items.find((i) => i.name === n).id; }
  // „elem:csatlakozó” párok
  link(...pairs) { for (const s of pairs) { const [a, b] = s.split(' > ').map((r) => { const [n, k] = r.split(':'); return [this.id(n), k]; }); connect(this.d, a, b); } return this; }
  done(neat) { if (neat) tidy(this.d); return this.d; }
}
function kozvetlen() {
  const b = new Build('Közvetlen vezérlés');
  b.add('tapegyseg', 'Z1', -420, 800, 0, {}, true).add('sz32gomb', 'S1', -80, 800).add('henger1', 'A1', 60, 1120, 0, { stroke: 100 });
  return b.link('Z1:1 > S1:1', 'S1:2 > A1:A').done();
}
function gorgos() {
  const b = new Build('Folyamatos járatás, csak levegővel');
  b.add('tapegyseg', 'Z1', -760, 500, 0, {}, true).add('eloszto', 'E1', -400, 520).add('sz32kar', 'S0', -430, 860).add('sz52lev', 'V1', 0, 860).add('henger2', 'A1', -20, 1340, 0, { stroke: 200 })
    .add('fojto', 'F1', -145, 1140, 1, { k: 20 }).add('fojto', 'F2', 60, 1140, 1, { k: 20 }).add('sz32gorgo', 'S1', 150, 1260).add('sz32gorgo', 'S2', 340, 1260);
  return b.link('Z1:1 > E1:P', 'E1:1 > S0:1', 'S0:2 > S1:1', 'S1:2 > V1:14', 'E1:4 > S2:1', 'S2:2 > V1:12', 'E1:3 > V1:1', 'V1:4 > F1:1', 'F1:2 > A1:A', 'V1:2 > F2:1', 'F2:2 > A1:B').done();
}
function reles() {
  const b = new Build('Öntartás relével');
  b.add('tap', 'G1', -900, 1220, 0, {}, true).add('sorkapocs', 'X1', -640, 1240).add('gomb', 'S1', -860, 940, 0, { color: 'green' }).add('gomb', 'S2', -720, 940, 0, { color: 'red' }).add('rele', 'K1', -520, 940).add('lampa', 'H1', -360, 940, 0, { color: 'green' })
    .add('tapegyseg', 'Z1', -420, 560, 0, {}, true).add('sz52tek', 'V1', -60, 800).add('henger2', 'A1', -40, 1180, 0, { stroke: 160 }).add('fojto', 'F1', -145, 1000, 1, { k: 20 }).add('fojto', 'F2', 65, 1000, 1, { k: 20 });
  return b.link('G1:L1 > X1:L1', 'G1:M1 > X1:M1', 'X1:L2 > S2:21', 'S2:22 > S1:13', 'S1:14 > K1:A1', 'K1:A2 > X1:M4', 'S2:22 > K1:11', 'K1:14 > K1:A1', 'X1:L6 > K1:21', 'K1:24 > V1:Y1+', 'V1:Y1- > X1:M8', 'K1:24 > H1:X1', 'H1:X2 > X1:M7',
    'Z1:1 > V1:1', 'V1:4 > F1:1', 'F1:2 > A1:A', 'V1:2 > F2:1', 'F2:2 > A1:B').done();
}
function levegos() {
  const b = new Build('Öntartás levegővel');
  b.add('tapegyseg', 'Z1', -860, 460, 0, {}, true).add('eloszto', 'E1', -520, 480).add('sz32gomb', 'S1', -620, 740).add('sz32gomb', 'S2', -420, 1200, 0, { alap: 'nyitott' }).add('vagy', 'O1', -440, 980).add('sz52levr', 'K1', 60, 800)
    .add('tidom', 'T1', 30, 980, 1).add('henger2', 'A1', 160, 1300, 0, { stroke: 160 }).add('fojto', 'F1', 60, 1130, 1, { k: 20 }).add('fojto', 'F2', 265, 1130, 1, { k: 20 });
  return b.link('Z1:1 > E1:P', 'E1:1 > S1:1', 'S1:2 > O1:X', 'O1:2 > S2:1', 'S2:2 > K1:14', 'E1:6 > K1:1', 'K1:4 > T1:1', 'T1:3 > O1:Y', 'T1:2 > F1:1', 'F1:2 > A1:A', 'K1:2 > F2:1', 'F2:2 > A1:B').done(true);
}
function harom() {
  const b = new Build('Három henger, egy PLC');
  b.add('tapegyseg', 'Z1', -540, 380, 0, {}, true).add('eloszto', 'E1', -180, 400).add('tap', 'G1', 640, 420, 0, {}, true).add('sorkapocs', 'X1', 940, 440).add('gomb', 'S1', 180, 420, 0, { color: 'green' }).add('gomb', 'S2', 300, 420, 0, { color: 'red' }).add('lampa', 'H1', 420, 420, 0, { color: 'green' }).add('plc', 'PLC', 900, 760, 0, { cpu: 'c6' });
  [[-560, 1300, 760], [-120, 1300, 760], [320, 1300, 760]].forEach(([x, y, v], i) => { const n = i + 1; b.add('henger2', 'A' + n, x, y, 0, { stroke: 100 }).add('sz52tek', 'V' + n, x, v).add('fojto', `F${n}1`, x - 75, y - 180, 1, { k: 20 }).add('fojto', `F${n}2`, x + 75, y - 180, 1, { k: 20 }).reed(`B${n}1`, 'A' + n, 0).reed(`B${n}2`, 'A' + n, 1); });
  b.link('Z1:1 > E1:P', 'G1:L1 > X1:L1', 'G1:M1 > X1:M1', 'X1:L2 > PLC:L+', 'X1:M2 > PLC:M');
  for (const n of [1, 2, 3]) b.link(`E1:${n * 2 - 1} > V${n}:1`, `V${n}:4 > F${n}1:1`, `F${n}1:2 > A${n}:A`, `V${n}:2 > F${n}2:1`, `F${n}2:2 > A${n}:B`, `PLC:Q0.${n - 1} > V${n}:Y1+`, n > 1 ? `V${n}:Y1- > V${n - 1}:Y1-` : 'V1:Y1- > X1:M3',
    `B${n}1:BK > PLC:I0.${n * 2}`, `B${n}2:BK > PLC:${n * 2 + 1 > 7 ? 'I1.0' : 'I0.' + (n * 2 + 1)}`, `B${n}1:BN > B${n}2:BN`, `B${n}1:BU > B${n}2:BU`, n > 1 ? `B${n - 1}2:BN > B${n}1:BN` : 'B11:BN > X1:L4', n > 1 ? `B${n - 1}2:BU > B${n}1:BU` : 'B11:BU > X1:M4');
  b.link('X1:L5 > S1:13', 'S1:13 > S2:21', 'S1:14 > PLC:I0.0', 'S2:22 > PLC:I0.1', 'PLC:Q0.3 > H1:X1', 'H1:X2 > X1:M5');
  const n = (x) => NO(Q(x)), c = (x) => NC(Q(x)), o = (k, x) => CO(k, Q(x));
  attach(b.d, 'Harom_henger', [['Start', '%I0.0', 'Start nyomógomb S1 (záró)'], ['Stop', '%I0.1', 'Stop nyomógomb S2 (nyitó: nyugalomban 1)'],
    ...[1, 2, 3].flatMap((i) => [[`A${i}_hatul`, `%I0.${i * 2}`, `A${i} henger behúzva`], [`A${i}_elol`, i === 3 ? '%I0.7' : `%I0.${i * 2 + 1}`, `A${i} henger kitolva`]]),
    ...[1, 2, 3].map((i) => [`V${i}`, `%Q0.${i - 1}`, `A${i} henger szelepe`]), ['Uzem_lampa', '%Q0.3', 'Üzem'], ['Uzem', '%M0.0', 'A sor üzemel'], ['Ki', '%M0.1', 'Kitolási szakasz']], [
    net('Üzem: öntartás', 'A Stop gomb nyitó érintkezős, ezért nyugalomban 1.', [PAR([n('Start')], [n('Uzem')]), n('Stop'), o('=', 'Uzem')]),
    net('Kitolási szakasz kezdete', 'Mindhárom henger behúzva.', [n('Uzem'), n('A1_hatul'), n('A2_hatul'), n('A3_hatul'), o('S', 'Ki')]),
    net('Kitolási szakasz vége', 'Az utolsó henger is kint van, vagy megállították a sort.', [PAR([n('A3_elol')], [c('Uzem')]), o('R', 'Ki')]),
    net('Első henger', '', [n('Ki'), o('=', 'V1')]), net('Második henger', 'Csak akkor indul, ha az első kitolt.', [n('Ki'), n('A1_elol'), o('=', 'V2')]), net('Harmadik henger', 'Csak akkor indul, ha a második kitolt.', [n('Ki'), n('A2_elol'), o('=', 'V3')]),
    net('Üzem lámpa', '', [n('Uzem'), o('=', 'Uzem_lampa')])]);
  return b.done(true);
}
export const EXAMPLES = [
  { id: 'harom', name: 'Három henger, egy PLC', desc: 'Kész programmal: Start után egymás után tolnak ki, majd együtt húznak vissza.', make: harom },
  { id: 'kozvetlen', name: 'Közvetlen vezérlés', desc: 'Egyszeres működésű henger egy nyomógombos 3/2-es szeleppel.', make: kozvetlen },
  { id: 'gorgos', name: 'Folyamatos járatás levegővel', desc: 'Áram nélkül: görgős végállásszelepek váltják az impulzusszelepet, a karral indítod.', make: gorgos },
  { id: 'reles', name: 'Öntartás relével', desc: 'PLC nélkül, törlésre domináns: Start és Stop gomb, relés öntartás, tekercses szelep.', make: reles },
  { id: 'levegos', name: 'Öntartás levegővel', desc: 'Áram nélkül, törlésre domináns: nyomógombos szelepek, „VAGY” szelep és pneumatikus szelep.', make: levegos },
];
