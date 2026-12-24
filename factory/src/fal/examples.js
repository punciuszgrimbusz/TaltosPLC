// A gyakorlófal kész kapcsolásai
import { NO, PAR, net, attach, addPanel } from '../examples.js';
import T from '../../../app/src/core.js';
import { createDoc, createItem, connect, itemOf, settle, tidy, bindField, bindSwitches } from './model.js';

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
// HMI-panel a hálózati aljzaton: egy henger kezelése a képernyőről
function hmis() {
  const b = new Build('Henger HMI-panelről');
  b.add('tapegyseg', 'Z1', -980, 480, 0, {}, true).add('sz52tek', 'V1', -620, 760).add('henger2', 'A1', -640, 1260, 0, { stroke: 200 }).add('fojto', 'F1', -715, 1060, 1, { k: 20 }).add('fojto', 'F2', -555, 1060, 1, { k: 20 }).reed('B1', 'A1', 0).reed('B2', 'A1', 1)
    .add('tap', 'G1', 60, 420, 0, {}, true).add('sorkapocs', 'X1', 360, 440).add('lampa', 'H1', -260, 440, 0, { color: 'green' }).add('plc', 'PLC', 180, 780).add('hmi', 'HMI', 700, 900);
  b.link('G1:L1 > X1:L1', 'G1:M1 > X1:M1', 'X1:L3 > PLC:L+', 'X1:M3 > PLC:M', 'X1:L8 > HMI:L+', 'X1:M8 > HMI:M', 'HMI:NET > PLC:NET', 'Z1:1 > V1:1', 'V1:4 > F1:1', 'F1:2 > A1:A', 'V1:2 > F2:1', 'F2:2 > A1:B',
    'PLC:Q0.0 > V1:Y1+', 'V1:Y1- > X1:M2', 'PLC:Q0.1 > H1:X1', 'H1:X2 > X1:M4', 'B1:BK > PLC:I0.0', 'B2:BK > PLC:I0.1', 'B1:BN > B2:BN', 'B1:BU > B2:BU', 'B2:BN > X1:L4', 'B2:BU > X1:M5');
  const n = (x) => NO(Q(x)), c = (x) => NC(Q(x)), o = (k, x) => CO(k, Q(x)), box = (k, pins) => ({ t: 'B', k, dt: 'Int', dt2: '', pins });
  attach(b.d, 'Henger_HMI', [['A1_hatul', '%I0.0', 'A1 henger behúzva'], ['A1_elol', '%I0.1', 'A1 henger kitolva'], ['V1', '%Q0.0', 'A1 henger szelepe'], ['H1', '%Q0.1', 'Automata üzem lámpája'],
    ['HMI_Kezi', '%M0.0', 'Henger kitolása kézzel (HMI, nyomva tartva)'], ['HMI_Auto', '%M0.1', 'Automata üzem kapcsolója (HMI)'], ['HMI_Nullaz', '%M0.2', 'Számláló nullázása (HMI)'], ['Ki', '%M0.3', 'Kitolási szakasz'], ['Lehet', '%M0.4', 'Még nincs meg a kért löketszám'], ['Loketek', '%MW10', 'Megtett löketek', 'Int'], ['Kert_loket', '%MW12', 'Kért löketszám (HMI)', 'Int']], [
    net('Kért löketszám alapértéke', 'Letöltés után 10, a HMI-panelen átírható.', [NC('%M0.5'), box('MOVE', { IN: '10', OUT1: '"Kert_loket"' }), CO('S', '%M0.5')]),
    net('Van még hátralévő löket', '', [{ t: 'B', k: 'CMP_LT', dt: 'Int', dt2: '', pins: { IN1: '"Loketek"', IN2: '"Kert_loket"' } }, o('=', 'Lehet')]),
    net('Kitolás kezdete', 'Automata üzemben, behúzott hengernél, amíg meg nincs a kért löketszám.', [n('HMI_Auto'), n('Lehet'), n('A1_hatul'), o('S', 'Ki')]), net('Kitolás vége', '', [PAR([n('A1_elol')], [c('HMI_Auto')]), o('R', 'Ki')]),
    net('Szelep', 'Automatából, vagy kézzel a panelről.', [PAR([n('Ki')], [c('HMI_Auto'), n('HMI_Kezi')]), o('=', 'V1')]), net('Löketszámláló', '', [n('HMI_Auto'), { t: 'C', k: 'P', op: '"A1_elol"', mem: '' }, box('ADD', { IN1: '"Loketek"', IN2: '1', OUT: '"Loketek"' })]),
    net('Nullázás', '', [n('HMI_Nullaz'), box('MOVE', { IN: '0', OUT1: '"Loketek"' })]), net('Automata lámpa', '', [n('HMI_Auto'), o('=', 'H1')])]);
  addPanel(b.d, 'HMI_panel', 'wifi', [['rect', 0, 0, 800, 70, { fill: '#22313d', stroke: '#22313d', radius: 0 }], ['text', 24, 16, 500, 40, { text: 'A1 henger', size: 30, color: '#ffffff', bold: true }],
    ['button', 30, 100, 230, 100, { text: 'Automata: KI', onText: 'Automata: BE', mode: 'toggle', tag: '"HMI_Auto"', color: '#56606b' }], ['button', 30, 220, 230, 100, { text: 'Kitolás kézzel', tag: '"HMI_Kezi"' }], ['button', 30, 350, 230, 90, { text: 'Nullázás', tag: '"HMI_Nullaz"', color: '#c8392e' }],
    ['value', 300, 100, 220, 100, { tag: '"Loketek"', label: 'Megtett löket', size: 48 }], ['input', 550, 100, 220, 100, { tag: '"Kert_loket"', label: 'Kért löketszám', size: 48, min: 0, max: 999 }],
    ['lamp', 300, 240, 64, 64, { tag: '"A1_hatul"', on: '#2f8fe0' }], ['text', 380, 252, 140, 40, { text: 'Behúzva', size: 24 }], ['lamp', 550, 240, 64, 64, { tag: '"A1_elol"', on: '#2f8fe0' }], ['text', 630, 252, 140, 40, { text: 'Kitolva', size: 24 }], ['bar', 300, 360, 470, 60, { tag: '"Loketek"', min: 0, max: 10, dec: 0, unit: 'löket' }]]);
  return b.done(true);
}
// A szoba klímája: XY-MD02 távadó és HMI-panel egy RS485-buszon, kétállásos szabályozás
function klima() {
  const b = new Build('A szoba klímája');
  b.add('radiator', 'RAD1', -1340, 760).add('parasito', 'PAR1', -1180, 760).add('szellozteto', 'SZ1', -1020, 760).add('xymd02', 'B1', 860, 1180).add('tap', 'G1', -760, 440, 0, {}, true).add('sorkapocs', 'X1', -420, 440).add('plc', 'PLC', -420, 800).add('hmi', 'HMI', 260, 800);
  b.link('G1:L1 > X1:L1', 'G1:M1 > X1:M1', 'X1:L3 > PLC:L+', 'X1:M3 > PLC:M', 'X1:L7 > HMI:L+', 'X1:M7 > HMI:M', 'HMI:L+ > B1:+', 'HMI:M > B1:-', 'PLC:Q0.0 > RAD1:A1', 'PLC:Q0.1 > PAR1:A1', 'RAD1:A2 > PAR1:A2', 'PLC:Q0.2 > SZ1:A1', 'PAR1:A2 > SZ1:A2', 'SZ1:A2 > X1:M2', 'PLC:RS > HMI:RS', 'HMI:RS > B1:RS');
  const n = (x) => NO(Q(x)), c = (x) => NC(Q(x)), o = (k, x) => CO(k, Q(x)), box = (k, dt, pins) => ({ t: 'B', k, dt, dt2: '', pins }), cmp = (k, a, d) => box(k, 'Real', { IN1: Q(a), IN2: Q(d) });
  attach(b.d, 'Szoba_klima', [['Futes', '%Q0.0', 'Olajradiátor konnektora'], ['Parasitas', '%Q0.1', 'Párásító konnektora'], ['Szelloztetes', '%Q0.2', 'Szellőztető konnektora'], ['Uzem', '%M0.0', 'Szabályozás be (HMI)'], ['Alap_kesz', '%M0.1', 'Az alapértékek beírva'], ['Mero_jo', '%M0.2', 'Az XY-MD02 válaszol'], ['Szell_kezi', '%M0.3', 'Szellőztetés kézzel (HMI)'], ['Szell_auto', '%M0.4', 'Túl meleg vagy túl párás: szellőztetni kell'],
    ['Kert_homerseklet', '%MD20', 'Kért hőmérséklet, °C (HMI)', 'Real'], ['Kert_paratartalom', '%MD24', 'Kért páratartalom, % (HMI)', 'Real'], ['Homerseklet_also', '%MD28', 'Fűtés bekapcsolási határa', 'Real'], ['Paratartalom_also', '%MD32', 'Párásítás bekapcsolási határa', 'Real'],
    ['Homerseklet_felso', '%MD36', 'E fölött szellőztet', 'Real'], ['Paratartalom_felso', '%MD40', 'E fölött szellőztet', 'Real']], [
    net('Alapértékek', 'Letöltés után 22 °C és 45 %, a HMI-panelen átírható.', [c('Alap_kesz'), box('MOVE', 'Real', { IN: '22.0', OUT1: '"Kert_homerseklet"' }), box('MOVE', 'Real', { IN: '45.0', OUT1: '"Kert_paratartalom"' }), o('S', 'Uzem'), o('S', 'Alap_kesz')]),
    net('Az érzékelő válaszol', 'A Modbus-állapotbájt 0, ha az XY-MD02 rendben válaszol. Hiba esetén a szabályozás minden készüléket kikapcsol.', [box('CMP_EQ', 'Byte', { IN1: '"B1_Allapot"', IN2: '16#00' }), o('=', 'Mero_jo')]),
    net('Fűtés bekapcsolási határa', 'Fél fokkal a kért érték alatt: ez a hiszterézis, így nem kapcsolgat folyton.', [box('SUB', 'Real', { IN1: '"Kert_homerseklet"', IN2: '0.5', OUT: '"Homerseklet_also"' })]),
    net('Fűtés be', '', [n('Uzem'), n('Mero_jo'), cmp('CMP_LT', 'B1_Homerseklet', 'Homerseklet_also'), o('S', 'Futes')]),
    net('Fűtés ki', 'A kért értéknél, kikapcsolt szabályozásnál vagy érzékelőhibánál. A forró olaj miatt még tovább melegszik a szoba.', [PAR([cmp('CMP_GE', 'B1_Homerseklet', 'Kert_homerseklet')], [c('Uzem')], [c('Mero_jo')]), o('R', 'Futes')]),
    net('Párásítás bekapcsolási határa', '', [box('SUB', 'Real', { IN1: '"Kert_paratartalom"', IN2: '2.0', OUT: '"Paratartalom_also"' })]),
    net('Szellőztetés bekapcsolási határai', 'Két fokkal, illetve 6 %-kal a kért érték fölött, hogy a fűtés túllendülésére még ne induljon.', [box('ADD', 'Real', { IN1: '"Kert_homerseklet"', IN2: '2.0', OUT: '"Homerseklet_felso"' }), box('ADD', 'Real', { IN1: '"Kert_paratartalom"', IN2: '6.0', OUT: '"Paratartalom_felso"' })]),
    net('Szellőztetés kell', '', [n('Uzem'), n('Mero_jo'), PAR([cmp('CMP_GT', 'B1_Homerseklet', 'Homerseklet_felso')], [cmp('CMP_GT', 'B1_Paratartalom', 'Paratartalom_felso')]), o('S', 'Szell_auto')]),
    net('Szellőztetés már nem kell', 'Ha a hőmérséklet és a páratartalom is visszaesett a kért értékre, vagy a szabályozás nem dolgozhat.', [PAR([cmp('CMP_LE', 'B1_Homerseklet', 'Kert_homerseklet'), cmp('CMP_LE', 'B1_Paratartalom', 'Kert_paratartalom')], [c('Uzem')], [c('Mero_jo')]), o('R', 'Szell_auto')]),
    net('Szellőztető', 'Magától, vagy a HMI-panel gombjával bármikor.', [PAR([n('Szell_auto')], [n('Szell_kezi')]), o('=', 'Szelloztetes')]),
    net('Párásítás be', 'Szellőztetés közben nem párásít: a pára úgyis kimenne.', [n('Uzem'), n('Mero_jo'), c('Szelloztetes'), cmp('CMP_LT', 'B1_Paratartalom', 'Paratartalom_also'), o('S', 'Parasitas')]),
    net('Párásítás ki', '', [PAR([cmp('CMP_GE', 'B1_Paratartalom', 'Kert_paratartalom')], [c('Uzem')], [c('Mero_jo')], [n('Szelloztetes')]), o('R', 'Parasitas')])], 'taltos-c6c');
  const { sol, plcId } = b.d.plc, plc = sol.devices.find((d) => d.id === plcId); plc.device.modbus.enabled = true;
  const dev = T.createFieldDevice(sol, T.findTdd(sol, 'xy-md02'), 'B1'); dev.master = plcId; sol.devices.push(dev); T.assignFieldAddrs(sol, plc, dev); plc.tags.push(...T.fieldDeviceTags(sol, dev));
  addPanel(b.d, 'HMI_panel', 'rtu', [['rect', 0, 0, 800, 70, { fill: '#22313d', stroke: '#22313d', radius: 0 }], ['text', 24, 16, 500, 40, { text: 'A szoba klímája', size: 30, color: '#ffffff', bold: true }],
    ['value', 30, 95, 350, 110, { tag: '"B1_Homerseklet"', label: 'Hőmérséklet', unit: '°C', dec: 1, size: 56 }], ['value', 420, 95, 350, 110, { tag: '"B1_Paratartalom"', label: 'Páratartalom', unit: '%', dec: 1, size: 56 }],
    ['input', 30, 230, 350, 90, { tag: '"Kert_homerseklet"', label: 'Kért hőmérséklet', unit: '°C', dec: 1, size: 40, min: 10, max: 28 }], ['input', 420, 230, 350, 90, { tag: '"Kert_paratartalom"', label: 'Kért páratartalom', unit: '%', dec: 0, size: 40, min: 20, max: 70 }],
    ['lamp', 40, 335, 50, 50, { tag: '"Futes"', on: '#ff7a2a' }], ['text', 105, 340, 120, 40, { text: 'Fűtés', size: 26 }], ['lamp', 270, 335, 50, 50, { tag: '"Parasitas"', on: '#2f8fe0' }], ['text', 335, 340, 150, 40, { text: 'Párásítás', size: 26 }], ['lamp', 530, 335, 50, 50, { tag: '"Szelloztetes"', on: '#3fbf6a' }], ['text', 595, 340, 180, 40, { text: 'Szellőztetés', size: 26 }],
    ['button', 30, 400, 350, 65, { text: 'Szabályozás: KI', onText: 'Szabályozás: BE', mode: 'toggle', tag: '"Uzem"', color: '#56606b' }], ['button', 420, 400, 350, 65, { text: 'Szellőztetés kézzel: KI', onText: 'Szellőztetés kézzel: BE', mode: 'toggle', tag: '"Szell_kezi"', color: '#56606b' }]]);
  return b.done(true);
}
// Ugyanez ipari hálózattal: a három vezérlő teljesítményét a PLC Etherneten írja, a kért értéktől mért eltéréssel arányosan
function klimabusz() {
  const b = new Build('A szoba klímája, ipari hálózattal');
  b.add('futesvez', 'KF1', -1440, 1060).add('paravez', 'KP1', -1220, 1060).add('szellvez', 'KV1', -1000, 1060).add('halozat', 'SW1', -660, 1100, 0, { n: '8' }).add('tap', 'G1', -1340, 440, 0, {}, true).add('sorkapocs', 'X1', -1020, 440).add('plc', 'PLC', -480, 760, 0, { cpu: 'sim32' }).add('hmi', 'HMI', 260, 980).add('xymd02', 'B1', 600, 980);
  b.link('G1:L1 > X1:L1', 'G1:M1 > X1:M1', 'X1:L2 > KF1:L+', 'X1:M2 > KF1:M', 'X1:L3 > KP1:L+', 'X1:M3 > KP1:M', 'X1:L4 > KV1:L+', 'X1:M4 > KV1:M', 'X1:L5 > PLC:L+', 'X1:M5 > PLC:M', 'X1:L6 > SW1:L+', 'X1:M6 > SW1:M', 'X1:L7 > HMI:L+', 'X1:M7 > HMI:M', 'HMI:L+ > B1:+', 'HMI:M > B1:-',
    'PLC:Q0.0 > KF1:EN', 'PLC:Q0.1 > KP1:EN', 'PLC:Q0.2 > KV1:EN', 'KF1:NET > SW1:P1', 'KP1:NET > SW1:P2', 'KV1:NET > SW1:P3', 'HMI:NET > SW1:P7', 'PLC:NET > SW1:P8', 'PLC:RS > B1:RS');
  const n = (x) => NO(Q(x)), c = (x) => NC(Q(x)), o = (k, x) => CO(k, Q(x)), box = (k, dt, pins, dt2) => ({ t: 'B', k, dt, dt2: dt2 || '', pins });
  // arányos szabályozó egy vezérlőhöz: eltérés → teljesítmény → korlát → alapjel (egész)
  const auto = (x, sub, k, max) => [n('Uzem'), n('Auto'), n('Mero_jo'), box('SUB', 'Real', Object.assign({ OUT: '"Szamol"' }, sub)), box('MUL', 'Real', { IN1: '"Szamol"', IN2: k, OUT: '"Szamol"' }), box('LIMIT', 'Real', { MN: '0.0', IN: '"Szamol"', MX: max, OUT: '"Szamol"' }), box('ROUND', 'Real', { IN: '"Szamol"', OUT: `"${x}_Alapjel"` }, 'Int')];
  const kezi = (tag, x, k) => box('MUL', 'Int', { IN1: Q(tag), IN2: String(k), OUT: `"${x}_Alapjel"` }), nulla = (x) => box('MOVE', 'Int', { IN: '0', OUT1: `"${x}_Alapjel"` });
  attach(b.d, 'Szoba_klima_halozat', [['KF1_EN', '%Q0.0', 'Fűtésvezérlő engedélyezése'], ['KP1_EN', '%Q0.1', 'Párásításvezérlő engedélyezése'], ['KV1_EN', '%Q0.2', 'Szellőztetésvezérlő engedélyezése'], ['Uzem', '%M0.0', 'Berendezés be (HMI)'], ['Alap_kesz', '%M0.1', 'Az alapértékek beírva'], ['Mero_jo', '%M0.2', 'Az XY-MD02 válaszol'], ['Auto', '%M0.3', '1 = automata szabályozás, 0 = kézi teljesítmény (HMI)'], 
    ['Kezi_futes', '%MW10', 'Kézi fűtés, % (HMI)', 'Int'], ['Kezi_para', '%MW12', 'Kézi párásítás, % (HMI)', 'Int'], ['Kezi_szell', '%MW14', 'Kézi szellőztetés, % (HMI)', 'Int'], ['Kert_homerseklet', '%MD20', 'Kért hőmérséklet, °C (HMI)', 'Real'], ['Kert_paratartalom', '%MD24', 'Kért páratartalom, % (HMI)', 'Real'], ['Szamol', '%MD28', 'Részeredmény', 'Real'], ['Szell_para', '%MD32', 'A pára miatt kért légáram', 'Real']], [
    net('Alapértékek', 'Letöltés után automata üzem, 22 °C és 45 %. A HMI-panelen átírható.', [c('Alap_kesz'), box('MOVE', 'Real', { IN: '22.0', OUT1: '"Kert_homerseklet"' }), box('MOVE', 'Real', { IN: '45.0', OUT1: '"Kert_paratartalom"' }), o('S', 'Uzem'), o('S', 'Auto'), o('S', 'Alap_kesz')]),
    net('Az érzékelő válaszol', 'A Modbus-állapotbájt 0, ha az XY-MD02 rendben válaszol.', [box('CMP_EQ', 'Byte', { IN1: '"B1_Allapot"', IN2: '16#00' }), o('=', 'Mero_jo')]),
    net('Fűtésvezérlő engedélyezése', 'Az EN jel külön vezeték: enélkül a vezérlő a hálózaton hiába kap alapjelet. Automata üzemben hibás érzékelőnél elvesszük.', [PAR([c('Auto')], [n('Mero_jo')]), n('Uzem'), o('=', 'KF1_EN')]), net('Párásításvezérlő engedélyezése', '', [PAR([c('Auto')], [n('Mero_jo')]), n('Uzem'), o('=', 'KP1_EN')]), net('Szellőztetésvezérlő engedélyezése', '', [PAR([c('Auto')], [n('Mero_jo')]), n('Uzem'), o('=', 'KV1_EN')]),
    net('Fűtés, automata', 'Arányos szabályozás: fokonként 1500 W, legfeljebb 3000 W. Minél közelebb a kért érték, annál kisebb a teljesítmény.', auto('KF1', { IN1: '"Kert_homerseklet"', IN2: '"B1_Homerseklet"' }, '1500.0', '3000.0')),
    net('Párásítás, automata', 'Százalékonként 200 g/h, legfeljebb 2000 g/h.', auto('KP1', { IN1: '"Kert_paratartalom"', IN2: '"B1_Paratartalom"' }, '200.0', '2000.0')),
    net('Szellőztetés a pára miatt', '4 % túllépés fölött, százalékonként 100 m³/h.', [n('Uzem'), n('Auto'), n('Mero_jo'), box('SUB', 'Real', { IN1: '"B1_Paratartalom"', IN2: '"Kert_paratartalom"', OUT: '"Szell_para"' }), box('SUB', 'Real', { IN1: '"Szell_para"', IN2: '4.0', OUT: '"Szell_para"' }), box('MUL', 'Real', { IN1: '"Szell_para"', IN2: '100.0', OUT: '"Szell_para"' })]),
    net('Szellőztetés, automata', '1 fok túllépés fölött, fokonként 400 m³/h. A két igény közül a nagyobb számít.', [n('Uzem'), n('Auto'), n('Mero_jo'), box('SUB', 'Real', { IN1: '"B1_Homerseklet"', IN2: '"Kert_homerseklet"', OUT: '"Szamol"' }), box('SUB', 'Real', { IN1: '"Szamol"', IN2: '1.0', OUT: '"Szamol"' }), box('MUL', 'Real', { IN1: '"Szamol"', IN2: '400.0', OUT: '"Szamol"' }), box('MAX', 'Real', { IN1: '"Szamol"', IN2: '"Szell_para"', OUT: '"Szamol"' }), box('LIMIT', 'Real', { MN: '0.0', IN: '"Szamol"', MX: '800.0', OUT: '"Szamol"' }), box('ROUND', 'Real', { IN: '"Szamol"', OUT: '"KV1_Alapjel"' }, 'Int')]),
    net('Kézi teljesítmény', 'A HMI csúszkáin beállított százalék a névleges teljesítményből.', [n('Uzem'), c('Auto'), kezi('Kezi_futes', 'KF1', 30), kezi('Kezi_para', 'KP1', 20), kezi('Kezi_szell', 'KV1', 8)]),
    net('Kikapcsolva minden alapjel 0', 'Kikapcsolt berendezésnél, vagy automata üzemben, ha az érzékelő nem válaszol.', [PAR([c('Uzem')], [n('Auto'), c('Mero_jo')]), nulla('KF1'), nulla('KP1'), nulla('KV1')])], 'taltos-sim');
  const { sol, plcId } = b.d.plc, plc = sol.devices.find((d) => d.id === plcId);
  for (const [name, conn] of [['KF1', 'eth'], ['KP1', 'eth'], ['KV1', 'eth'], ['B1', 'rtu']]) plc.tags.push(...T.fieldDeviceTags(sol, bindField(sol, plc, itemOf(b.d, b.id(name)), conn)));
  bindSwitches(b.d, sol, plc);
  const sav = (y, name, x, kez, max, unit, color) => [['text', 30, y + 8, 160, 34, { text: name, size: 24 }], ['value', 190, y, 170, 50, { tag: `"${x}_Teljesitmeny"`, unit, dec: 0, size: 26 }], ['bar', 375, y, 175, 50, { tag: `"${x}_Teljesitmeny"`, min: 0, max, dec: 0, color, showValue: false }], ['slider', 570, y, 200, 50, { tag: Q(kez), min: 0, max: 100 }]];
  addPanel(b.d, 'HMI_panel', 'eth', [['rect', 0, 0, 800, 60, { fill: '#22313d', stroke: '#22313d', radius: 0 }], ['text', 24, 12, 560, 40, { text: 'A szoba klímája, ipari hálózattal', size: 28, color: '#ffffff', bold: true }],
    ['value', 30, 75, 180, 85, { tag: '"B1_Homerseklet"', label: 'Hőmérséklet', unit: '°C', dec: 1, size: 34 }], ['input', 220, 75, 170, 85, { tag: '"Kert_homerseklet"', label: 'Kért', unit: '°C', dec: 1, size: 30, min: 10, max: 35 }], ['value', 410, 75, 180, 85, { tag: '"B1_Paratartalom"', label: 'Páratartalom', unit: '%', dec: 0, size: 34 }], ['input', 600, 75, 170, 85, { tag: '"Kert_paratartalom"', label: 'Kért', unit: '%', dec: 0, size: 30, min: 20, max: 90 }],
    ['text', 375, 172, 180, 26, { text: 'Teljesítmény', size: 18 }], ['text', 570, 172, 200, 26, { text: 'Kézi, 0–100 %', size: 18 }], ...sav(200, 'Fűtés', 'KF1', 'Kezi_futes', 3000, 'W', '#e58a1c'), ...sav(265, 'Párásítás', 'KP1', 'Kezi_para', 2000, 'g/h', '#2f8fe0'), ...sav(330, 'Szellőztetés', 'KV1', 'Kezi_szell', 800, 'm³/h', '#3fa35a'),
    ['button', 30, 400, 360, 65, { text: 'Kikapcsolva', onText: 'Bekapcsolva', mode: 'toggle', tag: '"Uzem"', color: '#56606b' }], ['button', 410, 400, 360, 65, { text: 'Kézi teljesítmény', onText: 'Automata szabályozás', mode: 'toggle', tag: '"Auto"', color: '#56606b' }]]);
  return b.done(true);
}
export const EXAMPLES = [
  { id: 'harom', name: 'Három henger, egy PLC', desc: 'Kész programmal: Start után egymás után tolnak ki, majd együtt húznak vissza.', make: harom },
  { id: 'hmi', name: 'Henger HMI-panelről', desc: 'Kész programmal és HMI-képpel: a panel 24 V-ot és hálózati kábelt kap, a hengert a képernyőről vezérled.', make: hmis },
  { id: 'klima', name: 'A szoba klímája', desc: 'Kész programmal: XY-MD02 érzékelő az RS485-buszon, a PLC olajradiátort, párásítót és szellőztetőt kapcsol a kért értékek szerint.', make: klima },
  { id: 'klimabusz', name: 'A szoba klímája, ipari hálózattal', desc: 'Kész programmal: a fűtés, a párásítás és a szellőztetés teljesítményét a PLC Etherneten, ipari switchen át állítja fokozatmentesen. A vezérlők saját tápot és engedélyező jelet kapnak.', make: klimabusz },
  { id: 'kozvetlen', name: 'Közvetlen vezérlés', desc: 'Egyszeres működésű henger egy nyomógombos 3/2-es szeleppel.', make: kozvetlen },
  { id: 'gorgos', name: 'Folyamatos járatás levegővel', desc: 'Áram nélkül: görgős végállásszelepek váltják az impulzusszelepet, a karral indítod.', make: gorgos },
  { id: 'reles', name: 'Öntartás relével', desc: 'PLC nélkül, törlésre domináns: Start és Stop gomb, relés öntartás, tekercses szelep.', make: reles },
  { id: 'levegos', name: 'Öntartás levegővel', desc: 'Áram nélkül, törlésre domináns: nyomógombos szelepek, „VAGY” szelep és pneumatikus szelep.', make: levegos },
];
