// A Mester mód kész és félkész gépei
import { createElem, normalizeScene } from '../scene.js';
import { valogato, dobozOssze } from '../examples.js';
import { bindField, cleanLabels, connect, createItem, tidy } from '../fal/model.js';
import T from '../../../app/src/core.js';
import { neatWay } from './route.js';
import { STRIDE } from '../fal/model.js';
import { cabinetOf, createMester, normalizeMester, fileData, syncField } from './model.js';
import { fitAll } from './rig.js';

class Machine {
  constructor(name, at) { this.s = createMester(name); const c = cabinetOf(this.s); c.name = 'Szekreny'; Object.assign(c, at); }
  // a csarnok egyik példája felszerelve; skip: a kimaradó elemek
  from(hall, skip = []) { const h = normalizeScene(JSON.parse(JSON.stringify(hall))); for (const e of h.elems) if (e.type !== 'szekreny' && !skip.includes(e.name)) { e.io = {}; this.s.elems.push(fitAll(e)); } this.s.plc = h.plc; this.s.mode = 'plc'; syncField(this.s); return this; }
  add(type, name, x, z, rot, p, bare) { const e = createElem(this.s, type, x, z, rot, p); e.name = name; e.fit = {}; if (!bare) fitAll(e); this.s.elems.push(e); syncField(this.s); return this; }
  put(type, name, x, y, p, on, rot = 0) { const i = createItem(this.s.panel, type, x, y, rot, p); i.name = name; if (on) i.sw.be = true; this.s.panel.items.push(i); return this; }
  // kis szekrény a gép mellé; box: a szerelőlapjára kerülő elem, a hely a lap közepétől számít
  box(name, x, z, rot, p, parts) { this.add('kisszekreny', name, x, z, rot, p); const e = this.s.elems[this.s.elems.length - 1]; for (const [type, n, px, py, q, on] of parts) this.put(type, n, e.slot * STRIDE + px, py, q, on); return this; }
  // feliratok: elem fölött (note) és az aljzatok alatt (tags)
  tag(name, note, tags) { const i = this.s.panel.items.find((q) => q.name === name); Object.assign(i, cleanLabels({ note, tags })); return this; }
  tune(name, fit) { const e = this.s.elems.find((q) => q.name === name); e.fit = Object.assign({}, e.fit, fit); syncField(this.s); return this; }
  id(n) { const i = this.s.panel.items.find((x) => x.name === n) || this.s.elems.find((x) => x.name === n); if (!i) throw new Error('Nincs ilyen elem: ' + n); return i.id; }
  link(...pairs) { for (const t of pairs) { const [a, b] = t.split(' > ').map((r) => { const [n, k] = r.split(':'); return [this.id(n), k]; }); connect(this.s.panel, a, b); } return this; }
  done() { syncField(this.s); tidy(this.s.panel); neatWay(this.s); return normalizeMester(JSON.parse(fileData(this.s))); }
}
// a 24 V továbbfűzése egy sor M12-es átalakítón
const chain = (n, a, b) => Array.from({ length: b - a }, (_, i) => [1, 3].map((k) => `${n}${a + i}:${k} > ${n}${a + i + 1}:${k}`)).flat();
const powered = (m) => { for (const i of m.s.panel.items) i.sw.be = true; return m; };
function valogatoGep() {
  const hall = valogato(); Object.assign(hall.elems.find((e) => e.name === 'Jelzo').p, { n: 2, c2: 'red' });
  const m = powered(new Machine('Válogatószalag, teljes bekötéssel', { x: 0, z: -6 }).from(hall, ['Kerites_1']));
  // a kezelőszervek, az érzékelők és a két motor a gép melletti kis szekrényen át, egyetlen gyűjtőkábellel jönnek
  m.box('KS1', -3, 2.75, 0, { w: 1, hh: 0.5, lab: 0.375 }, [['m12sziget', 'IS1', 0, 250, { mod: 'm23' }]]).tune('Henger', { fa: 60 });
  // állványos kábelcsatorna a kis szekrénytől a gépszekrényig, a két végén függőleges elemmel
  const cs = (n, x, z, rot, p) => m.add('kabelcsatorna', n, x, z, rot, p), fugg = { mod: 'sik', irany: 'fugg', len: 1 };
  cs('KCS1', -4.75, 2.75, 2, fugg); cs('KCS2', -4.75, -0.75, 1, { len: 6.5, h: 1 }); cs('KCS3', -4.75, -4.25, 0, fugg);
  m.tag('IS1', 'Gép felőli jelek', { X1: 'Start', X2: 'Stop', X3: 'Magas doboz', X4: 'Hengernél', X5: 'Szalag', X6: 'Adagoló' });
  m.put('plc', 'PLC', -500, 1050, { cpu: 'c6' }).put('sz32tek', 'V1', -1200, 760).put('m23kapocs', 'XR1', -720, 540).put('m12bonto', 'XD1', -460, 540).put('m12bonto', 'XD2', -340, 540).put('m12bonto', 'XD3', -220, 540);
  for (const [n, x, y, len, rot] of [['CS1', -500, 1260, 860], ['CS2', -500, 790, 860], ['CS3', -970, 1070, 700, 1]]) m.put('csatorna', n, x, y, { len }, false, rot);
  m.tag('XR1', 'KS1 szekrény').tag('XD1', '', { X: 'Hátul' }).tag('XD2', '', { X: 'Elöl' }).tag('XD3', '', { X: 'Lámpák' }).tag('V1', 'Henger szelepe');
  // a 24 V az XR1 központi kapcsán és az XD1–XD3 1-es és 3-as kapcsán megy ki a gépre
  return m.link('X1:L2 > PLC:L+', 'X1:M2 > PLC:M', 'X1:L3 > XR1:L+', 'X1:M3 > XR1:M', 'X1:L4 > XD1:1', 'X1:M4 > XD1:3', ...chain('XD', 1, 3), 'IS1:X0 > XR1:X',
    'Start:X1 > IS1:X1', 'Stop:X1 > IS1:X2', 'Magas:X1 > IS1:X3', 'Hengernel:X1 > IS1:X4', 'Szalag:X1 > IS1:X5', 'Adagolo:X1 > IS1:X6', 'Henger:X1 > XD1:X', 'Henger:X2 > XD2:X', 'Jelzo:X1 > XD3:X',
    'XR1:3 > PLC:I0.0', 'XR1:5 > PLC:I0.1', 'XR1:7 > PLC:I0.2', 'XR1:9 > PLC:I0.3', 'XR1:11 > PLC:Q0.0', 'XR1:13 > PLC:Q0.1', 'XD1:4 > PLC:I0.4', 'XD2:4 > PLC:I0.5', 'XD3:4 > PLC:Q0.3', 'XD3:2 > PLC:Q0.4',
    'PLC:Q0.2 > V1:Y1+', 'V1:Y1- > X1:M5', 'Z1:1 > V1:1', 'V1:2 > Henger:A').done();
}
// ugyanaz a sor távoli I/O-val: a kis szekrényben álló állomás hálózati kábelen beszél a PLC-vel, a 24 V külön tápkábelen megy oda
function tavoliGep() {
  const hall = valogato(); Object.assign(hall.elems.find((e) => e.name === 'Jelzo').p, { n: 2, c2: 'red' });
  const m = powered(new Machine('Válogatószalag távoli I/O-val', { x: 0, z: -6 }).from(hall, ['Kerites_1']));
  m.box('KS1', -3, 2.75, 0, { w: 1.25, hh: 0.5, lab: 0.375 }, [['taviom12', 'RIO1', 110, 250, { nev: 'rio1' }], ['tapbonto', 'XT1', -230, 250]]).tune('Henger', { fa: 60 });
  m.tag('RIO1', 'Gép felőli jelek', { X1: 'Start', X2: 'Stop', X3: 'Magas', X4: 'Hengernél', X5: 'Szalag', X6: 'Adagoló', X7: 'Lámpák' });
  m.put('plc', 'PLC', -400, 1050, { cpu: 'sim32' }).put('sz32tek', 'V1', -1200, 760).put('m12bonto', 'XD1', -400, 540).put('m12bonto', 'XD2', -280, 540).put('tapeloszto', 'XG1', -720, 540);
  for (const [n, x, y, len, rot] of [['CS1', -400, 1280, 1060], ['CS2', -400, 790, 1060], ['CS3', -970, 1070, 700, 1]]) m.put('csatorna', n, x, y, { len }, false, rot);
  m.tag('XD1', '', { X: 'Hátul' }).tag('XD2', '', { X: 'Elöl' }).tag('XG1', '24 V kifelé', { P1: 'KS1' }).tag('V1', 'Henger szelepe');
  m.link('X1:L2 > PLC:L+', 'X1:M2 > PLC:M', 'X1:L3 > XG1:L+', 'X1:M3 > XG1:M', 'XG1:P1 > XT1:X1', 'XT1:L1 > RIO1:L+', 'XT1:M1 > RIO1:M', 'XT1:L2 > RIO1:2L+', 'XT1:M2 > RIO1:2M', 'PLC:NET > RIO1:NET', 'X1:L4 > XD1:1', 'X1:M4 > XD1:3', ...chain('XD', 1, 2),
    'Start:X1 > RIO1:X1', 'Stop:X1 > RIO1:X2', 'Magas:X1 > RIO1:X3', 'Hengernel:X1 > RIO1:X4', 'Szalag:X1 > RIO1:X5', 'Adagolo:X1 > RIO1:X6', 'Jelzo:X1 > RIO1:X7', 'Henger:X1 > XD1:X', 'Henger:X2 > XD2:X',
    'XD1:4 > PLC:I0.4', 'XD2:4 > PLC:I0.5', 'PLC:Q0.2 > V1:Y1+', 'V1:Y1- > X1:M5', 'Z1:1 > V1:1', 'V1:2 > Henger:A');
  // a program ugyanaz: csak a távoli jelek címe változik a SIM-IO állomás csatornáira
  const { sol, plcId } = m.s.plc, plc = sol.devices.find((d) => d.id === plcId); T.setCpu(plc, T.SIM_CPU, []); sol.space = 'sim';
  const own = T.fieldDeviceTags(sol, bindField(sol, plc, m.s.panel.items.find((i) => i.name === 'RIO1'), 'eth'));
  for (const [tag, ch] of [['Start', 'DI0'], ['Stop', 'DI2'], ['Magas_erzekelo', 'DI4'], ['Darab_hengernel', 'DI6'], ['Szalag', 'DQ0'], ['Adagolo', 'DQ2'], ['Zold_lampa', 'DQ4'], ['Piros_lampa', 'DQ5']]) plc.tags.find((x) => x.name === tag).addr = own.find((x) => x.name === 'RIO1_' + ch).addr;
  return m.done();
}
// robotos cella: M23-as kábelek, vákuum a levegőből
function robotGep() {
  const m = powered(new Machine('Dobozoló robot, teljes bekötéssel', { x: 0, z: -6 }).from(dobozOssze()));
  // a szekrény rendje: vízszintes csatornák a sorok között, két függőleges gerinc
  for (const [n, x, y, len, rot] of [['CS1', -180, 1330, 1300], ['CS2', -180, 960, 1300], ['CS3', -180, 560, 1300], ['CS4', -880, 1000, 1160, 1], ['CS5', 520, 945, 830, 1]]) m.put('csatorna', n, x, y, { len }, false, rot);
  m.put('plc', 'PLC', -180, 1145, { cpu: 's3' }).put('m23kapocs', 'XR1', -480, 760).put('m23kapocs', 'XR2', 120, 760);
  // M12-es kábelenként egy átalakító, egymás mellett; a 24 V kapocsról kapocsra megy végig rajtuk
  const xd = ['Start', 'Stop', 'Alj itt', 'Fedél itt', 'Kimenet', 'Lámpák', 'Kimenő sz.', 'Alj szalag', 'Fedél sz.', 'Alj ad.', 'Fedél ad.']; xd.forEach((t, i) => m.put('m12bonto', 'XD' + (i + 1), -730 + i * 110, 400).tag('XD' + (i + 1), '', { X: t }));
  m.tag('XR1', 'Robot, parancsok').tag('XR2', 'Robot, visszajelzések');
  m.link('X1:L2 > PLC:L+', 'X1:M2 > PLC:M', 'X1:L5 > XD1:1', 'X1:M5 > XD1:3', ...chain('XD', 1, 11), ...['XR1', 'XR2'].flatMap((n, i) => [`X1:L${i + 3} > ${n}:L+`, `X1:M${i + 3} > ${n}:M`]), 'Z1:1 > Robot:P', 'Robot:X1 > XR1:X', 'Robot:X2 > XR2:X',
    ...[0, 1, 2, 3, 4, 5].map((i) => `PLC:Q0.${i} > XR1:${i + 3}`), ...['I0.2', 'I0.3', 'I0.4', 'I0.5', 'I0.6', 'I0.7', 'I1.0'].map((t, i) => `XR2:${i + 3} > PLC:${t}`),
    ...['Start', 'Stop', 'Alj_itt', 'Fedel_itt', 'Kimenet_foglalt', 'Jelzo', 'Kimeno_szalag', 'Alj_szalag', 'Fedel_szalag', 'Alj_adagolo', 'Fedel_adagolo'].map((n, i) => `${n}:X1 > XD${i + 1}:X`),
    'XD1:4 > PLC:I0.0', 'XD2:4 > PLC:I0.1', 'XD3:4 > PLC:I1.1', 'XD4:4 > PLC:I1.2', 'XD5:4 > PLC:I1.3', 'PLC:Q1.0 > XD6:4', 'PLC:Q1.1 > XD6:2', 'PLC:Q0.7 > XD7:4', 'PLC:Q0.6 > XD8:4', 'XD8:4 > XD9:4', 'XD9:4 > XD10:4', 'XD10:4 > XD11:4');
  return m.done();
}
// félkész gép: a szalag és a kezelőszervek a helyükön, a felszerelés és a bekötés a felhasználóé
function felkesz() {
  const m = new Machine('Félkész gép: szereld össze és kösd be', { x: 0, z: -3.5 });
  m.add('szalag', 'Szalag', 0, 0, 0, { len: 4 }, true).add('optikai', 'Erzekelo', 1, 0.75, 1, {}, true).add('gomb', 'Start', -1.5, 1.5, 3, { color: 'green' }).add('gomb', 'Stop', -0.75, 1.5, 3, { color: 'red', contact: 'NC' });
  m.box('KS1', 1.5, 2, 0, { w: 1, hh: 0.5, lab: 0.375 }, [['m12sziget', 'IS1', 0, 250, { mod: 'm23' }]]).put('plc', 'PLC', -500, 1000, { cpu: 'c6' }).put('m23kapocs', 'XR1', -650, 450);
  return m.done();
}
export const MESTER_EXAMPLES = [
  { key: 'm-valogato', name: 'Válogatószalag, teljes bekötéssel', desc: 'Kész gép: szalag, adagoló, henger, érzékelők, jelzőoszlop, kis szekrény a gép mellett, kábelcsatorna a gépszekrényig. Indítsd el, aztán húzz ki egy vezetéket, és nézd meg, mi történik.', make: valogatoGep },
  { key: 'm-tavoli', name: 'Válogatószalag távoli I/O-val', desc: 'Ugyanaz a gép, de a jelek egy M12-es távoli I/O-állomásra futnak: a gépszekrénybe csak egy hálózati és egy tápkábel megy. A program a Táltos SIM PLC-n fut.', make: tavoliGep },
  { key: 'm-robot', name: 'Dobozoló robot, teljes bekötéssel', desc: 'SCARA robot M23-as kábelekkel, a megfogója a szekrényből kap levegőt.', make: robotGep },
  { key: 'm-felkesz', name: 'Félkész gép', desc: 'Szalag, érzékelő, két nyomógomb, egy kis szekrény I/O szigettel és a gépszekrény a PLC-vel, még bekötetlenül. Szereld fel a motort és az érzékelőfejet, aztán kösd be.', make: felkesz },
];
