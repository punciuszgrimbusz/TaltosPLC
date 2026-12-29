// A Mester mód kész és félkész gépei
import { createElem, normalizeScene } from '../scene.js';
import { valogato, dobozOssze } from '../examples.js';
import { connect, createItem, tidy } from '../fal/model.js';
import { CABINET, cabinetOf, createMester, normalizeMester, fileData, syncField } from './model.js';
import { fitAll } from './rig.js';

class Machine {
  constructor(name, at) { this.s = createMester(name); const c = cabinetOf(this.s); c.name = 'Szekreny'; Object.assign(c, at); }
  // a csarnok egyik példája felszerelve; skip: a kimaradó elemek
  from(hall, skip = []) { const h = normalizeScene(JSON.parse(JSON.stringify(hall))); for (const e of h.elems) if (e.type !== 'szekreny' && !skip.includes(e.name)) { e.io = {}; this.s.elems.push(fitAll(e)); } this.s.plc = h.plc; this.s.mode = 'plc'; syncField(this.s); return this; }
  add(type, name, x, z, rot, p, bare) { const e = createElem(this.s, type, x, z, rot, p); e.name = name; e.fit = {}; if (!bare) fitAll(e); this.s.elems.push(e); syncField(this.s); return this; }
  put(type, name, x, y, p, on, rot = 0) { const i = createItem(this.s.panel, type, x, y, rot, p); i.name = name; if (on) i.sw.be = true; this.s.panel.items.push(i); return this; }
  id(n) { const i = this.s.panel.items.find((x) => x.name === n) || this.s.elems.find((x) => x.name === n); if (!i) throw new Error('Nincs ilyen elem: ' + n); return i.id; }
  link(...pairs) { for (const t of pairs) { const [a, b] = t.split(' > ').map((r) => { const [n, k] = r.split(':'); return [this.id(n), k]; }); connect(this.s.panel, a, b); } return this; }
  done() { tidy(this.s.panel); return normalizeMester(JSON.parse(fileData(this.s))); }
}
const powered = (m) => { for (const i of m.s.panel.items) i.sw.be = true; return m; };
function valogatoGep() {
  const hall = valogato(); Object.assign(hall.elems.find((e) => e.name === 'Jelzo').p, { n: 2, c2: 'red' });
  const m = powered(new Machine('Válogatószalag, teljes bekötéssel', { x: 0, z: -6 }).from(hall, ['Kerites_1']));
  // a kezelőszervek, az érzékelők és a két motor a gép melletti kötőszekrényen át, egyetlen gyűjtőkábellel jönnek
  m.add('kotodoboz', 'KD1', -3, 2.75, 0);
  m.put('plc', 'PLC', -500, 1050, { cpu: 'c6' }).put('sz32tek', 'V1', -1200, 760).put('m23kapocs', 'XR1', -720, 540).put('m12blokk', 'XD1', -340, 540);
  for (const [n, x, y, len, rot] of [['CS1', -500, 1260, 860], ['CS2', -500, 790, 860], ['CS3', -970, 1070, 700, 1]]) m.put('csatorna', n, x, y, { len }, false, rot);
  return m.link('X1:L2 > PLC:L+', 'X1:M2 > PLC:M', 'X1:L3 > XR1:1', 'X1:M3 > XR1:2', 'X1:L4 > XD1:L+', 'X1:M4 > XD1:M', 'KD1:X0 > XR1:X',
    'Start:X1 > KD1:X1', 'Stop:X1 > KD1:X2', 'Magas:X1 > KD1:X3', 'Hengernel:X1 > KD1:X4', 'Szalag:X1 > KD1:X5', 'Adagolo:X1 > KD1:X6', 'Henger:X1 > XD1:X1', 'Henger:X2 > XD1:X2', 'Jelzo:X1 > XD1:X3',
    'XR1:3 > PLC:I0.0', 'XR1:5 > PLC:I0.1', 'XR1:7 > PLC:I0.2', 'XR1:9 > PLC:I0.3', 'XR1:11 > PLC:Q0.0', 'XR1:13 > PLC:Q0.1', 'XD1:14 > PLC:I0.4', 'XD1:24 > PLC:I0.5', 'XD1:34 > PLC:Q0.3', 'XD1:32 > PLC:Q0.4',
    'PLC:Q0.2 > V1:Y1+', 'V1:Y1- > X1:M5', 'Z1:1 > V1:1', 'V1:2 > Henger:A').done();
}
// robotos cella: M23-as kábelek, vákuum a levegőből
function robotGep() {
  const m = powered(new Machine('Dobozoló robot, teljes bekötéssel', { x: 0, z: -6 }).from(dobozOssze()));
  // a szekrény rendje: vízszintes csatornák a sorok között, két függőleges gerinc
  for (const [n, x, y, len, rot] of [['CS1', -180, 1330, 1300], ['CS2', -180, 960, 1300], ['CS3', -180, 560, 1300], ['CS4', -880, 1000, 1160, 1], ['CS5', 520, 945, 830, 1]]) m.put('csatorna', n, x, y, { len }, false, rot);
  m.put('plc', 'PLC', -180, 1145, { cpu: 's3' }).put('m23kapocs', 'XR1', -480, 760).put('m23kapocs', 'XR2', 120, 760).put('m12blokk', 'XD1', -580, 400).put('m12blokk', 'XD2', -180, 400).put('m12blokk', 'XD3', 220, 400);
  m.link('X1:L2 > PLC:L+', 'X1:M2 > PLC:M', 'X1:L3 > XR1:1', 'X1:M3 > XR1:2', 'XR1:1 > XR2:1', 'XR1:2 > XR2:2', 'X1:L4 > XD1:L+', 'X1:M4 > XD1:M', 'XD1:L+ > XD2:L+', 'XD1:M > XD2:M', 'XD2:L+ > XD3:L+', 'XD2:M > XD3:M', 'Z1:1 > Robot:P', 'Robot:X1 > XR1:X', 'Robot:X2 > XR2:X',
    ...[0, 1, 2, 3, 4, 5].map((i) => `PLC:Q0.${i} > XR1:${i + 3}`), ...['I0.2', 'I0.3', 'I0.4', 'I0.5', 'I0.6', 'I0.7', 'I1.0'].map((t, i) => `XR2:${i + 3} > PLC:${t}`),
    'Start:X1 > XD1:X1', 'Stop:X1 > XD1:X2', 'Alj_itt:X1 > XD1:X3', 'Fedel_itt:X1 > XD1:X4', 'Kimenet_foglalt:X1 > XD2:X1', 'Jelzo:X1 > XD2:X2', 'Kimeno_szalag:X1 > XD2:X3', 'Alj_szalag:X1 > XD3:X1', 'Fedel_szalag:X1 > XD3:X2', 'Alj_adagolo:X1 > XD3:X3', 'Fedel_adagolo:X1 > XD3:X4',
    'XD1:14 > PLC:I0.0', 'XD1:24 > PLC:I0.1', 'XD1:34 > PLC:I1.1', 'XD1:44 > PLC:I1.2', 'XD2:14 > PLC:I1.3', 'PLC:Q1.0 > XD2:24', 'PLC:Q1.1 > XD2:22', 'PLC:Q0.7 > XD2:34', 'PLC:Q0.6 > XD3:14', 'XD3:14 > XD3:24', 'XD3:24 > XD3:34', 'XD3:34 > XD3:44');
  return m.done();
}
// félkész gép: a szalag és a kezelőszervek a helyükön, a felszerelés és a bekötés a felhasználóé
function felkesz() {
  const m = new Machine('Félkész gép: szereld össze és kösd be', { x: 0, z: -3.5 });
  m.add('szalag', 'Szalag', 0, 0, 0, { len: 4 }, true).add('optikai', 'Erzekelo', 1, 0.75, 1, {}, true).add('gomb', 'Start', -1.5, 1.5, 3, { color: 'green' }).add('gomb', 'Stop', -0.75, 1.5, 3, { color: 'red', contact: 'NC' });
  m.add('kotodoboz', 'KD1', 1.5, 1.75, 0).put('plc', 'PLC', -500, 1000, { cpu: 'c6' }).put('m23kapocs', 'XR1', -650, 450);
  return m.done();
}
export const MESTER_EXAMPLES = [
  { key: 'm-valogato', name: 'Válogatószalag, teljes bekötéssel', desc: 'Kész gép: szalag, adagoló, henger, érzékelők, jelzőoszlop, kötőszekrény a gép mellett, minden kábel a gépszekrényben. Indítsd el, aztán húzz ki egy vezetéket, és nézd meg, mi történik.', make: valogatoGep },
  { key: 'm-robot', name: 'Dobozoló robot, teljes bekötéssel', desc: 'SCARA robot M23-as kábelekkel, a megfogója a szekrényből kap levegőt.', make: robotGep },
  { key: 'm-felkesz', name: 'Félkész gép', desc: 'Szalag, érzékelő, két nyomógomb, egy kötőszekrény és a gépszekrény a PLC-vel, még bekötetlenül. Szereld fel a motort és az érzékelőfejet, aztán kösd be.', make: felkesz },
];
void CABINET;
