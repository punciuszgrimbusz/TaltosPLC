// Beépített példajelenetek a hozzájuk tartozó PLC-programmal
import T from '../../app/src/core.js';
import { createScene, createElem } from './scene.js';

const NO = (op) => ({ t: 'C', k: 'NO', op }), NC = (op) => ({ t: 'C', k: 'NC', op }), P = (op) => ({ t: 'C', k: 'P', op, mem: '' }), CO = (k, op) => ({ t: 'O', k, op });
const PAR = (...brs) => ({ t: 'P', branches: brs.map((items) => ({ t: 'S', items })) });
const net = (title, comment, items) => Object.assign(T.newNetwork(items), { title, comment });

function attach(scene, name, tags, nets) {
  const sol = T.createSolution(name), plc = T.createPlc('esp32c6-supermini', 'PLC_1');
  plc.tags = tags.map(([n, addr, comment]) => ({ name: n, type: 'Bool', addr, comment }));
  plc.blocks[0].networks = nets;
  sol.devices.push(plc);
  scene.plc = { sol: T.normalizeSolution(sol), plcId: plc.id, file: '' };
  scene.mode = 'plc';
}
function add(s, type, name, x, z, rot, p, io) { const e = createElem(s, type, x, z, rot, p); e.name = name; e.io = io || {}; s.elems.push(e); return e; }

function valogato() {
  const s = createScene('Válogatószalag');
  add(s, 'szalag', 'Szalag', 0, 0, 0, { len: 8, speed: 1 }, { Fut: '%Q0.0' });
  add(s, 'adagolo', 'Adagolo', -3.25, 0, 0, { mix: 'magassag', ival: 3 }, { Adagol: '%Q0.1' });
  add(s, 'optikai', 'Magas', 0.5, 0.75, 1, { off: 10, range: 1 }, { Jel: '%I0.2' });
  add(s, 'optikai', 'Hengernel', 1.375, 0.75, 1, { off: 4, range: 1 }, { Jel: '%I0.3' });
  add(s, 'henger', 'Henger', 1, 1, 1, { stroke: 1, tout: 0.4 }, { Ki: '%Q0.2', Hatul: '%I0.4', Elol: '%I0.5' });
  add(s, 'csuszda', 'Csuszda', 1, -1.5, 1, { len: 2, drop: 8 });
  add(s, 'lada', 'Lada_magas', 1, -3.25, 1, { size: 1.5, wall: 6, empty: 6 });
  add(s, 'lada', 'Lada_alacsony', 4.75, 0, 0, { size: 1.5, wall: 9, empty: 6 });
  add(s, 'gomb', 'Start', -1.5, 2, 3, { color: 'green' }, { Jel: '%I0.0' });
  add(s, 'gomb', 'Stop', -0.75, 2, 3, { color: 'red', contact: 'NC' }, { Jel: '%I0.1' });
  add(s, 'oszlop', 'Jelzo', -2.5, 2, 0, {}, { Zold: '%Q0.3', Piros: '%Q0.4' });
  add(s, 'szekreny', 'Szekreny', -4.25, 2, 3, {});
  add(s, 'kerites', 'Kerites_1', -2, -2, 0, { len: 4 });
  attach(s, 'Valogatoszalag', [
    ['Start', '%I0.0', 'Start nyomógomb (záró)'], ['Stop', '%I0.1', 'Stop nyomógomb (nyitó: nyugalomban 1)'],
    ['Magas_erzekelo', '%I0.2', 'Optikai érzékelő a magas darab szintjén'], ['Darab_hengernel', '%I0.3', 'Optikai érzékelő: darab a henger előtt'],
    ['Henger_hatul', '%I0.4', 'Henger hátsó véghelyzet'], ['Henger_elol', '%I0.5', 'Henger első véghelyzet'],
    ['Szalag', '%Q0.0', 'Szalagmotor'], ['Adagolo', '%Q0.1', 'Darabadagoló'], ['Henger', '%Q0.2', 'Hengerszelep (egyoldali)'],
    ['Zold_lampa', '%Q0.3', 'Üzem'], ['Piros_lampa', '%Q0.4', 'Áll'], ['Uzem', '%M0.0', 'A gép üzemel'], ['Magas_jon', '%M0.1', 'Magas darab közeledik a hengerhez'],
  ], [
    net('Üzem: öntartás', 'A Stop gomb nyitó érintkezős, ezért nyugalomban 1: záró érintkezővel kérdezzük. Vezetékszakadáskor is leáll a gép.', [PAR([NO('"Start"')], [NO('"Uzem"')]), NO('"Stop"'), CO('=', '"Uzem"')]),
    net('Szalag', 'A szalag áll, amíg a henger nincs hátul, így a darab nem csúszik el a tolólap elől.', [NO('"Uzem"'), NO('"Henger_hatul"'), NC('"Henger"'), CO('=', '"Szalag"')]),
    net('Adagoló', '', [NO('"Szalag"'), CO('=', '"Adagolo"')]),
    net('Magas darab megjegyzése', 'A felső érzékelőt csak a magas darab takarja el.', [NO('"Magas_erzekelo"'), CO('S', '"Magas_jon"')]),
    net('Kilökés indítása', 'Ha a megjegyzett magas darab odaért a hengerhez.', [NO('"Uzem"'), P('"Darab_hengernel"'), NO('"Magas_jon"'), CO('S', '"Henger"')]),
    net('Kilökés vége', 'Az első véghelyzetben a henger visszatér, a megjegyzés törlődik.', [NO('"Henger_elol"'), CO('R', '"Henger"'), CO('R', '"Magas_jon"')]),
    net('Jelzőlámpák: üzem', '', [NO('"Uzem"'), CO('=', '"Zold_lampa"')]),
    net('Jelzőlámpák: áll', '', [NC('"Uzem"'), CO('=', '"Piros_lampa"')]),
  ]);
  return s;
}
// ugyanaz a sor fém/műanyag válogatásra, program nélkül – feladatnak
function femValogato() {
  const s = valogato();
  s.name = 'Fémválogató (feladat)';
  s.elems.find((e) => e.name === 'Adagolo').p.mix = 'anyag';
  const old = s.elems.find((e) => e.name === 'Magas'), n = createElem(s, 'induktiv', old.x, old.z, old.rot, {});
  n.name = 'Fem'; n.io = { Jel: '%I0.2' };
  s.elems[s.elems.indexOf(old)] = n;
  s.elems.find((e) => e.name === 'Lada_magas').name = 'Lada_fem'; s.elems.find((e) => e.name === 'Lada_alacsony').name = 'Lada_muanyag';
  s.plc = null; s.mode = 'kezi';
  return s;
}
export const EXAMPLES = [
  { id: 'valogato', name: 'Válogatószalag', desc: 'Kész programmal: a magas darabokat a henger lelöki, az alacsonyak továbbmennek.', make: valogato },
  { id: 'fem', name: 'Fémválogató – feladat', desc: 'Kész gép, program nélkül: a fém darabokat kell a hengerrel kiválogatni. A programot a Studióban írd meg.', make: femValogato },
];
