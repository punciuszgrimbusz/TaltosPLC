// Beépített példajelenetek a hozzájuk tartozó PLC-programmal
import T from '../../app/src/core.js';
import HM from '../../app/src/hmi.js';
import { partsOf } from './elements.js';
import { createScene, createElem } from './scene.js';

export const NO = (op) => ({ t: 'C', k: 'NO', op }), NC = (op) => ({ t: 'C', k: 'NC', op }), P = (op) => ({ t: 'C', k: 'P', op, mem: '' }), CO = (k, op) => ({ t: 'O', k, op });
export const PAR = (...brs) => ({ t: 'P', branches: brs.map((items) => ({ t: 'S', items })) });
export const net = (title, comment, items) => Object.assign(T.newNetwork(items), { title, comment });

// HMI-panel a példa PLC-jéhez: objs = [típus, x, y, szélesség, magasság, tulajdonságok] 800 × 480-as képernyőn
export function addPanel(scene, name, conn, objs) {
  const { sol, plcId } = scene.plc, plc = sol.devices.find((d) => d.id === plcId), d = T.createPanel(sol, 'tpanel7', name); d.master = plcId; d.conn = conn; sol.devices.push(d); T.assignPanelAddr(sol, plc, d);
  d.hmi.screens[0].objects = objs.map(([type, x, y, w, h, p], i) => Object.assign({ id: 'o' + (i + 1), type }, HM.TYPES[type].defaults, { x, y, w, h }, p)); T.normalizePanelHmi(d);
  for (const t of T.panelTags(d)) plc.tags.push(t); return d;
}
export function attach(scene, name, tags, nets, cpu, blocks) {
  const sol = T.createSolution(name), plc = T.createPlc(cpu || 'esp32c6-supermini', 'PLC_1');
  plc.tags = tags.map(([n, addr, comment, type]) => ({ name: n, type: type || 'Bool', addr, comment }));
  plc.blocks[0].networks = nets;
  if (blocks) plc.blocks.push(...blocks);
  sol.devices.push(plc);
  scene.plc = { sol: T.normalizeSolution(sol), plcId: plc.id, file: '' };
  scene.mode = 'plc';
}
function add(s, type, name, x, z, rot, p, io) { const e = createElem(s, type, x, z, rot, p); e.name = name; e.io = io || {}; s.elems.push(e); return e; }

export function valogato() {
  const s = createScene('Válogatószalag');
  add(s, 'szalag', 'Szalag', 0, 0, 0, { len: 8, speed: 1 }, { Fut: '%Q0.0' });
  add(s, 'adagolo', 'Adagolo', -3.25, 0, 0, { items: partsOf('kicsi', 'magas'), ival: 3 }, { Adagol: '%Q0.1' });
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
  s.elems.find((e) => e.name === 'Adagolo').p.items = partsOf('kicsi', 'fem');
  const old = s.elems.find((e) => e.name === 'Magas'), n = createElem(s, 'induktiv', old.x, old.z, old.rot, {});
  n.name = 'Fem'; n.io = { Jel: '%I0.2' };
  s.elems[s.elems.indexOf(old)] = n;
  s.elems.find((e) => e.name === 'Lada_magas').name = 'Lada_fem'; s.elems.find((e) => e.name === 'Lada_alacsony').name = 'Lada_muanyag';
  s.plc = null; s.mode = 'kezi';
  return s;
}
// nyolc egyforma válogatósor egyetlen szimulált PLC-n: soronként ugyanannak az FB-nek egy példánya
function nyolcsoros() {
  const s = createScene('Nyolcsoros válogatóüzem'), tags = [['Start', '%I0.6', 'Start nyomógomb (záró)'], ['Stop', '%I0.7', 'Stop nyomógomb (nyitó: nyugalomban 1)'], ['Uzem', '%M0.0', 'Az üzem fut']], dbs = [];
  const nets = [net('Üzem: öntartás', 'Közös Start és Stop gomb mind a nyolc sorhoz.', [PAR([NO('"Start"')], [NO('"Uzem"')]), NO('"Stop"'), CO('=', '"Uzem"')])];
  add(s, 'gomb', 'Start', -0.5, 17, 3, { color: 'green' }, { Jel: '%I0.6' });
  add(s, 'gomb', 'Stop', 0.5, 17, 3, { color: 'red', contact: 'NC' }, { Jel: '%I0.7' });
  for (let n = 1; n <= 8; n++) {
    const x = n % 2 ? -7 : 6, z = -11 + ((n - 1) >> 1) * 7, S = `Sor${n}_`, I = (b) => `%I${n - 1}.${b}`, Q = (b) => `%Q${n - 1}.${b}`;
    add(s, 'szalag', S + 'Szalag', x, z, 0, { len: 8, speed: 1 }, { Fut: Q(0) });
    add(s, 'adagolo', S + 'Adagolo', x - 3.25, z, 0, { items: partsOf('kicsi', 'magas'), ival: 3 }, { Adagol: Q(1) });
    add(s, 'optikai', S + 'Magas', x + 0.5, z + 0.75, 1, { off: 10, range: 1 }, { Jel: I(0) });
    add(s, 'optikai', S + 'Hengernel', x + 1.375, z + 0.75, 1, { off: 4, range: 1 }, { Jel: I(1) });
    add(s, 'henger', S + 'Henger', x + 1, z + 1, 1, { stroke: 1, tout: 0.4 }, { Ki: Q(2), Hatul: I(2), Elol: I(3) });
    add(s, 'csuszda', S + 'Csuszda', x + 1, z - 1.5, 1, { len: 2, drop: 8 });
    add(s, 'lada', S + 'Lada_magas', x + 1, z - 3.25, 1, { size: 1.5, wall: 6, empty: 6 });
    add(s, 'lada', S + 'Lada_alacsony', x + 4.75, z, 0, { size: 1.5, wall: 9, empty: 6 });
    add(s, 'oszlop', S + 'Jelzo', x - 2.5, z + 2, 0, {}, { Zold: Q(3), Piros: Q(4) });
    const pins = { Uzem: '"Uzem"' };
    for (const [k, t, a, c] of [['Magas', 'Magas', I(0), 'magas darab a szalagon'], ['Darab', 'Hengernel', I(1), 'darab a henger előtt'], ['Hatul', 'Henger_Hatul', I(2), 'henger hátsó véghelyzet'], ['Elol', 'Henger_Elol', I(3), 'henger első véghelyzet'],
      ['Szalag', 'Szalag', Q(0), 'szalagmotor'], ['Adagolo', 'Adagolo', Q(1), 'darabadagoló'], ['Henger', 'Henger', Q(2), 'hengerszelep (egyoldali)'], ['Zold', 'Zold', Q(3), 'zöld lámpa'], ['Piros', 'Piros', Q(4), 'piros lámpa']]) { tags.push([S + t, a, `${n}. sor: ${c}`]); pins[k] = `"${S + t}"`; }
    dbs.push({ name: `Sor${n}_DB`, type: 'DB', number: n, instanceOf: 'Valogatosor' });
    nets.push(net(`${n}. sor`, '', [{ t: 'B', k: 'CALL', block: 'Valogatosor', inst: `Sor${n}_DB`, pins }]));
  }
  const V = (name, comment) => ({ name, type: 'Bool', comment });
  attach(s, 'Nyolcsoros', tags, nets, T.SIM_CPU, [{
    name: 'Valogatosor', type: 'FB', number: 1, lang: 'LAD',
    iface: { Input: [V('Uzem', 'Az üzem fut'), V('Magas', 'Érzékelő a magas darab szintjén'), V('Darab', 'Darab a henger előtt'), V('Hatul', 'Henger hátul'), V('Elol', 'Henger elöl')], Output: [V('Szalag', ''), V('Adagolo', ''), V('Henger', ''), V('Zold', ''), V('Piros', '')], InOut: [], Static: [V('Magas_jon', 'Magas darab közeledik a hengerhez')], Temp: [] },
    networks: [
      net('Szalag', 'Áll, amíg a henger nincs hátul.', [NO('#Uzem'), NO('#Hatul'), NC('#Henger'), CO('=', '#Szalag')]), net('Adagoló', '', [NO('#Szalag'), CO('=', '#Adagolo')]),
      net('Magas darab megjegyzése', '', [NO('#Magas'), CO('S', '#Magas_jon')]), net('Kilökés indítása', '', [NO('#Uzem'), P('#Darab'), NO('#Magas_jon'), CO('S', '#Henger')]),
      net('Kilökés vége', '', [NO('#Elol'), CO('R', '#Henger'), CO('R', '#Magas_jon')]), net('Lámpák: üzem', '', [NO('#Uzem'), CO('=', '#Zold')]), net('Lámpák: áll', '', [NC('#Uzem'), CO('=', '#Piros')]),
    ],
  }, ...dbs]);
  return s;
}
// két szintre válogat az emelővel, az alsó soron a fémet a fordítóasztal oldalra adja
function ketszint() {
  const s = createScene('Kétszintes válogató'), hi = 40, mid = 28, lo = 16;
  add(s, 'szalag', 'Szalag', -2.5, 0, 0, { len: 4, h: mid }, { Fut: '%Q0.0' });
  add(s, 'adagolo', 'Adagolo', -3.75, 0, 0, { h: mid, ival: 2, items: [
    { id: 'd1', name: 'Kék doboz', shape: 'doboz', w: 8, d: 8, h: 7, color: '#2f74d6', metal: false, share: 1 }, { id: 'd2', name: 'Narancs torony', shape: 'doboz', w: 8, d: 8, h: 14, color: '#e5761c', metal: false, share: 1 },
    { id: 'd3', name: 'Fémkocka', shape: 'doboz', w: 8, d: 8, h: 8, color: '#b4bec6', metal: true, share: 1 }, { id: 'd4', name: 'Zöld hordó', shape: 'henger', w: 8, d: 8, h: 10, color: '#3fae5a', metal: false, share: 1 }] }, { Adagol: '%Q0.1' });
  add(s, 'optikai', 'Belepo', -2.75, 0.75, 1, { h: mid, off: 3 }, { Jel: '%I1.3' });
  add(s, 'optikai', 'Magas', -2, 0.75, 0, { h: mid, tarto: 'felul', min: 12 }, { Jel: '%I0.2' });
  add(s, 'induktiv', 'Fem', -1.25, 0.75, 1, { h: mid, off: 4 }, { Jel: '%I0.3' });
  add(s, 'emelo', 'Emelo', 0, 0, 0, { h: lo, up: hi - lo, mid: mid - lo }, { Fel: '%Q0.2', Le: '%Q0.3', Fut: '%Q0.4', Lent: '%I0.4', Kozep: '%I0.5', Fent: '%I0.6', Darab: '%I0.7' });
  add(s, 'gorgos', 'Felso_1', 1.5, 0, 0, { len: 2, h: hi, legs: 'nincs' }, { Fut: '%Q0.7' });
  add(s, 'gorgos', 'Felso_2', 3.5, 0, 0, { len: 2, h: hi }, { Fut: '%Q0.7' });
  add(s, 'csuszda', 'Csuszda', 6, 0, 0, { len: 3, drop: 28, h: hi });
  add(s, 'lada', 'Lada_magas', 8.25, 0, 0, { size: 1.5, wall: 7, empty: 6 });
  add(s, 'iv', 'Also_iv', 1.25, 0.25, 0, { h: lo }, { Fut: '%Q0.7' });
  add(s, 'gorgos', 'Also', 1.5, 2, 3, { len: 2, h: lo }, { Fut: '%Q0.7' });
  add(s, 'fordito', 'Asztal', 1.5, 3.75, 3, { h: lo, turn: 'bal' }, { Fut: '%Q0.5', Fordul: '%Q0.6', Alap: '%I1.0', Elfordulva: '%I1.1', Darab: '%I1.2' });
  add(s, 'lada', 'Lada_muanyag', 1.5, 5.25, 0, { size: 1.5, wall: 9, empty: 6 });
  add(s, 'lada', 'Lada_fem', 3, 3.75, 0, { size: 1.5, wall: 9, empty: 6 });
  add(s, 'gomb', 'Start', -2.5, 2.25, 3, { color: 'green' }, { Jel: '%I0.0' });
  add(s, 'gomb', 'Stop', -1.75, 2.25, 3, { color: 'red', contact: 'NC' }, { Jel: '%I0.1' });
  add(s, 'oszlop', 'Jelzo', -3.5, 2.25, 0, {}, { Zold: '%Q1.0', Piros: '%Q1.1' });
  add(s, 'szekreny', 'Szekreny', -4.75, 2.25, 3, {});
  const TON = (inst, pt) => ({ t: 'B', k: 'TON', dt: '', dt2: '', inst, pins: { PT: pt, ET: '' } }), n = (x) => NO('"' + x + '"'), c = (x) => NC('"' + x + '"'), o = (k, x) => CO(k, '"' + x + '"');
  attach(s, 'Ketszintes_valogato', [
    ['Start', '%I0.0', 'Start nyomógomb (záró)'], ['Stop', '%I0.1', 'Stop nyomógomb (nyitó: nyugalomban 1)'], ['Magas_erzekelo', '%I0.2', 'Csak a magas darab takarja'], ['Fem_erzekelo', '%I0.3', 'Induktív érzékelő'],
    ['Emelo_lent', '%I0.4', 'Emelő az alsó szinten'], ['Emelo_kozep', '%I0.5', 'Emelő a középső szinten (itt fogad)'], ['Emelo_fent', '%I0.6', 'Emelő a felső szinten'], ['Emelo_darab', '%I0.7', 'Darab a kocsin'],
    ['Asztal_alap', '%I1.0', 'Fordítóasztal alaphelyzetben'], ['Asztal_elfordulva', '%I1.1', 'Fordítóasztal 90°-on'], ['Asztal_darab', '%I1.2', 'Darab az asztal közepén'], ['Belepo', '%I1.3', 'Darab érkezett a szalagra'],
    ['Szalag', '%Q0.0', 'Érkező szalag'], ['Adagolo', '%Q0.1', 'Darabadagoló'], ['Emelo_fel', '%Q0.2', 'Emelés'], ['Emelo_le', '%Q0.3', 'Süllyesztés'], ['Emelo_gorgok', '%Q0.4', 'A kocsi görgői'],
    ['Asztal_gorgok', '%Q0.5', 'Az asztal görgői'], ['Asztal_fordul', '%Q0.6', 'Asztal elfordítása'], ['Palyak', '%Q0.7', 'Az alsó és a felső görgőspályák'], ['Zold_lampa', '%Q1.0', 'Üzem'], ['Piros_lampa', '%Q1.1', 'Áll'],
    ['Uzem', '%M0.0', 'A gép üzemel'], ['Darab_uton', '%M0.1', 'Darab van a szalagon'], ['Magas_darab', '%M0.2', 'Az aktuális darab magas'], ['Fem_darab', '%M0.3', 'Az aktuális darab fém'],
    ['Szallit', '%M0.4', 'A kocsin darab van, szállítás vagy kiadás'], ['Fentrol_jon', '%M0.5', 'Az emelő utoljára fent járt'], ['Kiad', '%M0.6', 'A kocsi a célszinten, kiadja a darabot'], ['Kiadva', '%M0.7', 'A darab elhagyta a kocsit'],
    ['Also_foglalt', '%M1.0', 'Darab van az alsó soron'], ['Asztal_fem', '%M1.1', 'Az alsó soron fém darab van'], ['Asztalon', '%M1.2', 'A darab elérte az asztal közepét'], ['Asztal_kesz', '%M1.3', 'A darab elhagyta az asztalt'],
  ], [
    net('Üzem: öntartás', 'A Stop gomb nyitó érintkezős, ezért nyugalomban 1.', [PAR([n('Start')], [n('Uzem')]), n('Stop'), o('=', 'Uzem')]),
    net('Érkező szalag', 'Csak akkor jár, ha az emelő a középső szinten fogadni tud.', [n('Uzem'), n('Emelo_kozep'), c('Szallit'), o('=', 'Szalag')]),
    net('Adagoló', 'Egyszerre egy darab van úton az emelőig.', [n('Szalag'), c('Darab_uton'), o('=', 'Adagolo')]),
    net('Darab úton', '', [n('Belepo'), o('S', 'Darab_uton')]),
    net('Magas darab megjegyzése', '', [n('Magas_erzekelo'), o('S', 'Magas_darab')]),
    net('Fém darab megjegyzése', '', [n('Fem_erzekelo'), o('S', 'Fem_darab')]),
    net('Darab a kocsin', 'Innen kezdve a kocsi szállít, a szalag megáll.', [n('Szalag'), n('Emelo_darab'), o('S', 'Szallit'), o('R', 'Darab_uton')]),
    net('Honnan jön az emelő: fentről', '', [n('Emelo_fent'), o('S', 'Fentrol_jon')]),
    net('Honnan jön az emelő: lentről', '', [n('Emelo_lent'), o('R', 'Fentrol_jon')]),
    net('Emelés', 'Magas darabbal a felső szintig, üresen lentről a középsőig.', [n('Uzem'), PAR([n('Szallit'), n('Magas_darab'), c('Emelo_fent')], [c('Szallit'), c('Emelo_kozep'), c('Fentrol_jon')]), o('=', 'Emelo_fel')]),
    net('Süllyesztés', 'A többi darabbal az alsó szintig, üresen fentről a középsőig.', [n('Uzem'), PAR([n('Szallit'), c('Magas_darab'), c('Emelo_lent')], [c('Szallit'), c('Emelo_kozep'), n('Fentrol_jon')]), o('=', 'Emelo_le')]),
    net('Kiadás a célszinten', 'Lent csak akkor, ha az alsó sor szabad.', [n('Uzem'), n('Szallit'), PAR([n('Magas_darab'), n('Emelo_fent')], [c('Magas_darab'), n('Emelo_lent'), c('Also_foglalt')]), o('=', 'Kiad')]),
    net('A kocsi görgői', 'Fogadáskor és kiadáskor járnak.', [PAR([n('Szalag')], [n('Kiad')]), o('=', 'Emelo_gorgok')]),
    net('A darab elhagyta a kocsit', 'Az érzékelő után még egy másodperc kell, hogy a darab teljesen átérjen.', [n('Kiad'), c('Emelo_darab'), TON('Kiadas_ido', 'T#1s'), o('=', 'Kiadva')]),
    net('Átadás az alsó sornak: fém', '', [n('Kiadva'), c('Magas_darab'), n('Fem_darab'), o('S', 'Asztal_fem')]),
    net('Átadás az alsó sornak', '', [n('Kiadva'), c('Magas_darab'), o('S', 'Also_foglalt')]),
    net('Szállítás vége', '', [n('Kiadva'), o('R', 'Szallit'), o('R', 'Magas_darab'), o('R', 'Fem_darab')]),
    net('Darab az asztal közepén', '', [n('Also_foglalt'), n('Asztal_darab'), o('S', 'Asztalon')]),
    net('Az asztal elfordítása', 'Csak a fém darabbal fordul.', [n('Uzem'), n('Asztalon'), n('Asztal_fem'), o('=', 'Asztal_fordul')]),
    net('Az asztal görgői', 'Fogadáskor alaphelyzetben; a műanyagot egyenesen, a fémet elfordulva adja tovább.', [n('Uzem'), n('Also_foglalt'), PAR([c('Asztalon'), n('Asztal_alap')], [n('Asztalon'), c('Asztal_fem')], [n('Asztalon'), n('Asztal_elfordulva')]), o('=', 'Asztal_gorgok')]),
    net('A darab elhagyta az asztalt', '', [n('Asztalon'), n('Asztal_gorgok'), c('Asztal_darab'), TON('Asztal_ido', 'T#1s200ms'), o('=', 'Asztal_kesz')]),
    net('Alsó sor szabad', '', [n('Asztal_kesz'), o('R', 'Asztalon'), o('R', 'Asztal_fem'), o('R', 'Also_foglalt')]),
    net('Görgőspályák és üzemlámpa', '', [n('Uzem'), o('=', 'Palyak'), o('=', 'Zold_lampa')]),
    net('Jelzőlámpa: áll', '', [c('Uzem'), o('=', 'Piros_lampa')]),
  ], 'taltos-s3');
  return s;
}
// a válogatószalag, HMI-panelről is kezelve: indítás, leállítás, darabszámlálás
function hmisValogato() {
  const s = valogato(), n = (x) => NO('"' + x + '"'), c = (x) => NC('"' + x + '"'); s.name = 'Válogatószalag HMI-panellel'; add(s, 'hmi', 'HMI', 1, 2.25, 3, {});
  const plc = s.plc.sol.devices[0], nets = plc.blocks[0].networks, tag = (name, type, addr, comment) => plc.tags.push({ name, type, addr, comment }), inc = (t) => ({ t: 'B', k: 'ADD', dt: 'Int', dt2: '', pins: { IN1: '"' + t + '"', IN2: '1', OUT: '"' + t + '"' } });
  tag('HMI_Start', 'Bool', '%M1.0', 'Start gomb a HMI-panelen'); tag('HMI_Stop', 'Bool', '%M1.1', 'Stop gomb a HMI-panelen'); tag('HMI_Nullaz', 'Bool', '%M1.2', 'Számlálók nullázása a HMI-panelről'); tag('Darab_osszes', 'Int', '%MW10', 'A hengerhez ért darabok száma'); tag('Darab_magas', 'Int', '%MW12', 'A kilökött magas darabok száma');
  nets[0] = net('Üzem: öntartás', 'Indítható a Start gombbal és a HMI-panelről is. A Stop gomb nyitó érintkezős, a HMI Stop gombja viszont lenyomva ad 1-et, ezért azt nyitóval kérdezzük.', [PAR([n('Start')], [n('HMI_Start')], [n('Uzem')]), n('Stop'), c('HMI_Stop'), CO('=', '"Uzem"')]);
  nets.push(net('Darabok számlálása', '', [n('Uzem'), P('"Darab_hengernel"'), inc('Darab_osszes')]), net('Magas darabok számlálása', '', [P('"Henger_elol"'), inc('Darab_magas')]),
    ...['Darab_osszes', 'Darab_magas'].map((t) => net('Nullázás: ' + t, '', [n('HMI_Nullaz'), { t: 'B', k: 'MOVE', dt: 'Int', dt2: '', pins: { IN: '0', OUT1: '"' + t + '"' } }])));
  addPanel(s, 'HMI_panel', 'wifi', [['rect', 0, 0, 800, 70, { fill: '#22313d', stroke: '#22313d', radius: 0 }], ['text', 24, 16, 500, 40, { text: 'Válogatószalag', size: 30, color: '#ffffff', bold: true }], ['lamp', 730, 13, 44, 44, { tag: '"Uzem"' }],
    ['button', 30, 100, 220, 110, { text: 'Start', tag: '"HMI_Start"', fb: '"Uzem"', color: '#56606b' }], ['button', 30, 230, 220, 110, { text: 'Stop', tag: '"HMI_Stop"', color: '#c8392e' }], ['button', 30, 360, 220, 90, { text: 'Nullázás', tag: '"HMI_Nullaz"', color: '#56606b' }],
    ['value', 290, 100, 230, 110, { tag: '"Darab_osszes"', label: 'Összes darab', size: 54 }], ['value', 540, 100, 230, 110, { tag: '"Darab_magas"', label: 'Magas darab', size: 54 }],
    ['lamp', 290, 240, 60, 60, { tag: '"Szalag"' }], ['text', 365, 250, 170, 40, { text: 'Szalag', size: 24 }], ['lamp', 540, 240, 60, 60, { tag: '"Henger"', on: '#e58a1c' }], ['text', 615, 250, 160, 40, { text: 'Henger', size: 24 }],
    ['lamp', 290, 330, 60, 60, { tag: '"Darab_hengernel"', on: '#2f8fe0' }], ['text', 365, 340, 170, 40, { text: 'Darab', size: 24 }], ['lamp', 540, 330, 60, 60, { tag: '"Magas_jon"', on: '#2f8fe0' }], ['text', 615, 340, 160, 40, { text: 'Magas jön', size: 24 }]]);
  return s;
}
// Sétapálya: lépcsők, hidak és pódiumok egy futó szalag fölött és körül. Program nem kell hozzá, a szalagot a két gomb kézi módban is mutatja.
function setapalya() {
  const s = createScene('Sétapálya');
  add(s, 'szalag', 'Szalag', 0, 0, 0, { len: 10, speed: 1 }, { Fut: '%Q0.0' });
  add(s, 'adagolo', 'Adagolo', -4.25, 0, 0, { items: partsOf('kicsi', 'magas', 'fem'), ival: 3 }, { Adagol: '%Q0.1' });
  add(s, 'lada', 'Lada', 5.75, 0, 0, { size: 1.5, wall: 9, empty: 6 });
  add(s, 'gomb', 'Start', -1.5, 2.25, 3, { color: 'green' }, { Jel: '%I0.0' });
  add(s, 'gomb', 'Stop', -0.75, 2.25, 3, { color: 'red', contact: 'NC' }, { Jel: '%I0.1' });
  add(s, 'oszlop', 'Jelzo', -2.25, 2.25, 0, { n: 4 }, { Zold: '%Q0.2', Piros: '%Q0.3' });
  // fel a lépcsőn, át a szalag fölött, pihenő, másik híd vissza
  add(s, 'lepcso', 'Lepcso_fel', 1, 4, 1, { top: 40 });
  add(s, 'hid', 'Hid_1', 1, 0, 1, { len: 4, top: 40 });
  add(s, 'podium', 'Pihenő', 1, -3, 0, { len: 2, wid: 2, top: 40, side: 'egy' });
  add(s, 'hid', 'Hid_2', -1.5, -3, 0, { len: 3, top: 40, wid: 2 });
  add(s, 'podium', 'Pihenő_2', -4, -3, 0, { len: 2, wid: 2, top: 40, side: 'egy' });
  add(s, 'lepcso', 'Lepcso_le', -7, -3, 0, { top: 40 });
  // ugrálható tömbök egyre magasabban, a végén kilátó
  for (const [i, top] of [12, 24, 36, 48].entries()) add(s, 'podium', 'Tomb_' + (i + 1), 4 + i * 1.75, -3 - (i % 2) * 0.75, 0, { len: 1, wid: 1, top });
  add(s, 'podium', 'Kilato', 12, -3.5, 0, { len: 3, wid: 3, top: 48, side: 'harom' });
  return s;
}
// ---- SCARA robot: lépéslánc egy Int változóban (Lepes) ----
const LEP = '"Lepes"', cmp = (k, n) => ({ t: 'B', k, dt: 'Int', dt2: '', pins: { IN1: LEP, IN2: String(n) } }), at = (n) => cmp('CMP_EQ', n), goTo = (n) => ({ t: 'B', k: 'MOVE', dt: 'Int', dt2: '', pins: { IN: String(n), OUT1: LEP } });
const on = (x) => NO('"' + x + '"'), off = (x) => NC('"' + x + '"');
// moves: [kezdő lépés, mozdulat, pont, magyarázat, feltétel a továbblépéshez]; last: ide lép az utolsó mozdulat után.
// 'fel' = felveszi, 'le' = lerakja, 'ra' = a fedelet rányomja, és az összeállt dobozt rögtön fogja is
function robotSteps(moves, last) {
  const nets = [], down = [], use = new Map(), U = on('Uzem');
  moves.forEach(([n, kind, pt, text, extra], i) => {
    const step = (k, t, c, cond, to = n + k + 1) => nets.push(net(`${n + k}. lépés: ${t}`, c, [U, at(n + k), ...cond, goTo(to)])), next = moves[i + 1] ? moves[i + 1][0] : last, up = [on('Robot_fent')].concat(extra || []), end = kind === 'le' ? 3 : 2;
    if (!use.has(pt)) use.set(pt, []); use.get(pt).push([n, n + end]); down.push(n + 1); if (kind === 'le') down.push(n + 2);
    step(0, `a robot a ${pt}. pont fölé áll`, text, [on('Robot_ott_' + pt)]);
    if (kind === 'fel') { nets.push(net(`${n + 1}. lépés: megfogó be`, '', [at(n + 1), CO('S', '"Robot_fog"')])); step(1, 'leereszkedik és megfogja', 'A Lent jel akkor is 1, amikor a szerszám felfekszik a darabra.', [on('Robot_lent'), on('Robot_fogva')]); }
    else step(1, kind === 'ra' ? 'rányomja a fedelet' : 'leereszkedik a darabbal', kind === 'ra' ? 'A két fél bepattan. A robot nem engedi el, így rögtön az egész dobozt fogja.' : '', [on('Robot_lent')]);
    if (kind === 'le') { nets.push(net(`${n + 2}. lépés: megfogó ki`, 'Még leeresztve engedi el, így a darab nem esik.', [at(n + 2), CO('R', '"Robot_fog"')])); step(2, 'elengedte', '', [off('Robot_fogva')]); }
    step(end, 'felhúzza a szerszámot', '', up, next);
  });
  for (const [pt, r] of [...use].sort((a, b) => a[0] - b[0])) { const w = r.map(([a, b]) => [cmp('CMP_GE', a), cmp('CMP_LE', b)]); nets.push(net(`Robot: menj a(z) ${pt}. pontra`, 'A jel végig él, amíg a robot ott dolgozik. Leállításkor elmegy a jel, és a robot megáll.', [U, ...(w.length > 1 ? [PAR(...w)] : w[0]), CO('=', `"Robot_pont_${pt}"`)])); }
  nets.push(net('Robot: süllyesztés', '', [PAR(...down.map((n) => [at(n)])), CO('=', '"Robot_le"')]));
  return nets;
}
const robotTags = (names, qp, le, fog, ip, fent, lent, fogva) => [...names.map((t, i) => [`Robot_pont_${i + 1}`, qp[i], `Robot: menj ide: ${t}`]), ['Robot_le', le, 'Robot: süllyesztés'], ['Robot_fog', fog, 'Robot: vákuumos megfogó'],
  ...names.map((t, i) => [`Robot_ott_${i + 1}`, ip[i], `Robot ott áll: ${t}`]), ['Robot_fent', fent, 'Robot: Z-tengely fent'], ['Robot_lent', lent, 'Robot: Z-tengely lent vagy felfeküdt'], ['Robot_fogva', fogva, 'Robot: darab a megfogón']];
const robotIo = (tags) => Object.fromEntries(tags.map(([n, a]) => [n.replace(/^Robot_pont_/, 'P').replace(/^Robot_ott_/, 'Ott').replace(/^Robot_(\w)/, (m, c) => c.toUpperCase()), a]));
const pt = (n, name, x, z, rot) => ({ n, name, x, z, rot: rot || 0 });
const uzem = net('Üzem: öntartás', 'A Stop gomb nyitó érintkezős, ezért nyugalomban 1. Leállításkor a lépés megmarad, újraindításkor onnan folytatja.', [PAR([on('Start')], [on('Uzem')]), on('Stop'), CO('=', '"Uzem"')]);

// két fél dobozt rak össze: alj az asztalra, rá a fedél, a kész doboz a kimenő szalagra
export function dobozOssze() {
  const s = createScene('Doboz összerakása robottal'), names = ['Alj felvétele', 'Fedél felvétele', 'Összerakás', 'Kész doboz lerakása'];
  const rt = robotTags(names, ['%Q0.0', '%Q0.1', '%Q0.2', '%Q0.3'], '%Q0.4', '%Q0.5', ['%I0.2', '%I0.3', '%I0.4', '%I0.5'], '%I0.6', '%I0.7', '%I1.0');
  add(s, 'scara', 'Robot', 0, 0, 0, { reach: 3, points: [pt(1, names[0], -6, -32), pt(2, names[1], -6, 32), pt(3, names[2], 28, 0), pt(4, names[3], 28, -32)] }, robotIo(rt));
  add(s, 'szalag', 'Alj_szalag', -2.5, -2, 0, { len: 5 }, { Fut: '%Q0.6' }); add(s, 'szalag', 'Fedel_szalag', -2.5, 2, 0, { len: 5 }, { Fut: '%Q0.6' });
  add(s, 'adagolo', 'Alj_adagolo', -4.25, -2, 0, { items: partsOf('alj'), ival: 4 }, { Adagol: '%Q0.6' }); add(s, 'adagolo', 'Fedel_adagolo', -4.25, 2, 0, { items: partsOf('fedel'), ival: 4 }, { Adagol: '%Q0.6' });
  add(s, 'utkozo', 'Alj_utkozo', 0, -2, 0, {}); add(s, 'utkozo', 'Fedel_utkozo', 0, 2, 0, {});
  add(s, 'optikai', 'Alj_itt', -0.25, -1.25, 1, { off: 4, range: 0.75 }, { Jel: '%I1.1' }); add(s, 'optikai', 'Fedel_itt', -0.25, 1.25, 3, { off: 2, range: 0.75 }, { Jel: '%I1.2' });
  add(s, 'asztal', 'Szerelőasztal', 1.75, 0, 0, {});
  add(s, 'szalag', 'Kimeno_szalag', 3.5, -2, 0, { len: 5 }, { Fut: '%Q0.7' }); add(s, 'optikai', 'Kimenet_foglalt', 1.75, -1.25, 1, { off: 4, range: 0.75 }, { Jel: '%I1.3' });
  add(s, 'lada', 'Kesz_dobozok', 6.75, -2, 0, { size: 1.5, wall: 8, empty: 8 });
  add(s, 'gomb', 'Start', 1.5, 3, 3, { color: 'green' }, { Jel: '%I0.0' }); add(s, 'gomb', 'Stop', 2.25, 3, 3, { color: 'red', contact: 'NC' }, { Jel: '%I0.1' });
  add(s, 'oszlop', 'Jelzo', 3, 3, 0, { n: 2, c1: 'green', c2: 'red' }, { Zold: '%Q1.0', Piros: '%Q1.1' }); add(s, 'szekreny', 'Szekreny', 4, 3, 3, {});
  attach(s, 'Doboz_osszerakas', [
    ['Start', '%I0.0', 'Start nyomógomb (záró)'], ['Stop', '%I0.1', 'Stop nyomógomb (nyitó: nyugalomban 1)'], ...rt, ['Alj_itt', '%I1.1', 'Doboz alja az ütközőnél'], ['Fedel_itt', '%I1.2', 'Fedél az ütközőnél'], ['Kimenet_foglalt', '%I1.3', 'Doboz van a kimenő szalag elején'],
    ['Bemeno_szalagok', '%Q0.6', 'Az alj és a fedél szalagja, adagolókkal'], ['Kimeno_szalag', '%Q0.7', 'A kész dobozok szalagja'], ['Zold_lampa', '%Q1.0', 'Üzem'], ['Piros_lampa', '%Q1.1', 'Áll'],
    ['Uzem', '%M0.0', 'A gép üzemel'], ['Lepes', '%MW10', 'A lépéslánc aktuális lépése', 'Int'], ['Kesz_db', '%MW12', 'Összerakott dobozok száma', 'Int'],
  ], [
    uzem,
    net('Bemenő szalagok', 'Folyamatosan járnak: az ütközőnél a darabok feltorlódnak, az első mindig ugyanott áll.', [on('Uzem'), CO('=', '"Bemeno_szalagok"')]),
    net('Kimenő szalag', 'Áll, amíg a robot rárakja a dobozt.', [on('Uzem'), PAR([cmp('CMP_LT', 50)], [cmp('CMP_GT', 53)]), CO('=', '"Kimeno_szalag"')]),
    net('0. lépés: indulás', 'Ha mindkét félből van egy az ütközőnél.', [on('Uzem'), at(0), on('Alj_itt'), on('Fedel_itt'), on('Robot_fent'), goTo(10)]),
    ...robotSteps([[10, 'fel', 1, 'A doboz alja az ütközőnél.'], [20, 'le', 3, 'Az alj az asztalra kerül.'], [30, 'fel', 2, 'A fedél az ütközőnél.'], [40, 'ra', 3, 'A fedél az alj fölé.', [off('Kimenet_foglalt')]], [50, 'le', 4, 'A kész doboz a kimenő szalagra kerül.']], 60),
    net('60. lépés: számlálás, elölről', '', [on('Uzem'), at(60), { t: 'B', k: 'ADD', dt: 'Int', dt2: '', pins: { IN1: '"Kesz_db"', IN2: '1', OUT: '"Kesz_db"' } }, goTo(0)]),
    net('Jelzőlámpa: üzem', '', [on('Uzem'), CO('=', '"Zold_lampa"')]), net('Jelzőlámpa: áll', '', [off('Uzem'), CO('=', '"Piros_lampa"')]),
  ], 'taltos-s3');
  return s;
}
// alacsony szalagról a magasra rak át: a lerakási pontnak saját magassága van
function atrako() {
  const s = createScene('Átrakás magasabb szalagra'), names = ['Felvétel lent', 'Lerakás fent'], LO = 12, HI = 40;
  const rt = robotTags(names, ['%Q0.0', '%Q0.1'], '%Q0.2', '%Q0.3', ['%I0.2', '%I0.3'], '%I0.4', '%I0.5', '%I0.6'), csomag = { id: 'csomag', name: 'Csomag', shape: 'doboz', w: 8, h: 7, d: 8, color: '#c98b4a', metal: false, share: 1 };
  add(s, 'scara', 'Robot', 0, 0, 0, { h: LO, reach: 2.75, points: [pt(1, names[0], -4, -28), Object.assign(pt(2, names[1], 12, 28), { h: HI })] }, robotIo(rt));
  add(s, 'szalag', 'Also_szalag', -2.5, -1.75, 0, { len: 5, h: LO }, { Fut: '%Q0.4' }); add(s, 'adagolo', 'Adagolo', -4.25, -1.75, 0, { h: LO, items: [csomag], ival: 4 }, { Adagol: '%Q0.4' }); add(s, 'utkozo', 'Utkozo', 0, -1.75, 0, { h: LO });
  add(s, 'optikai', 'Csomag_itt', -0.25, -1, 1, { h: LO, off: 4, range: 0.75 }, { Jel: '%I0.7' });
  add(s, 'szalag', 'Felso_szalag', 2.5, 1.75, 0, { len: 5, h: HI }, { Fut: '%Q0.5' }); add(s, 'optikai', 'Fent_foglalt', 0.75, 1, 3, { h: HI, off: 4, range: 0.75 }, { Jel: '%I1.0' });
  add(s, 'lada', 'Atrakott', 5.75, 1.75, 0, { size: 1.5, wall: 14, empty: 8 });
  add(s, 'gomb', 'Start', -2, 1.5, 3, { color: 'green' }, { Jel: '%I0.0' }); add(s, 'gomb', 'Stop', -1.25, 1.5, 3, { color: 'red', contact: 'NC' }, { Jel: '%I0.1' });
  attach(s, 'Atrakas', [
    ['Start', '%I0.0', 'Start nyomógomb (záró)'], ['Stop', '%I0.1', 'Stop nyomógomb (nyitó: nyugalomban 1)'], ...rt, ['Csomag_itt', '%I0.7', 'Csomag az ütközőnél'], ['Fent_foglalt', '%I1.0', 'Csomag van a felső szalag elején'],
    ['Also_szalag', '%Q0.4', 'Alsó szalag adagolóval'], ['Felso_szalag', '%Q0.5', 'Felső szalag'],
    ['Uzem', '%M0.0', 'A gép üzemel'], ['Lepes', '%MW10', 'A lépéslánc aktuális lépése', 'Int'], ['Kesz_db', '%MW12', 'Átrakott csomagok száma', 'Int'],
  ], [
    uzem,
    net('Alsó szalag', 'Folyamatosan jár: az ütközőnél a csomagok feltorlódnak.', [on('Uzem'), CO('=', '"Also_szalag"')]),
    net('Felső szalag', 'Áll, amíg a robot rárakja a csomagot.', [on('Uzem'), PAR([cmp('CMP_LT', 20)], [cmp('CMP_GT', 23)]), CO('=', '"Felso_szalag"')]),
    net('0. lépés: indulás', '', [on('Uzem'), at(0), on('Csomag_itt'), off('Fent_foglalt'), on('Robot_fent'), goTo(10)]),
    ...robotSteps([[10, 'fel', 1, 'Lent, az ütközőnél.'], [20, 'le', 2, 'Fent: a pont magassága a felső szalagé, ezért a robot a csomagot magasabban viszi át.']], 30),
    net('30. lépés: számlálás, elölről', '', [on('Uzem'), at(30), { t: 'B', k: 'ADD', dt: 'Int', dt2: '', pins: { IN1: '"Kesz_db"', IN2: '1', OUT: '"Kesz_db"' } }, goTo(0)]),
  ], 'taltos-s3');
  return s;
}
// tárgyakat pakol a szalagon érkező nyitott dobozba, majd rázárja a fedelet
function dobozolo() {
  const s = createScene('Dobozoló sor robottal'), names = ['Tárgy felvétele', 'Dobozba balra', 'Dobozba jobbra', 'Fedél felvétele', 'Doboz lezárása'], X = -1;      // X: a kapunál álló doboz közepe; a robot elölről fordul át, ezért a kapu a túloldalon van
  const rt = robotTags(names, ['%Q0.0', '%Q0.1', '%Q0.2', '%Q0.3', '%Q0.4'], '%Q0.5', '%Q0.6', ['%I0.2', '%I0.3', '%I0.4', '%I0.5', '%I0.6'], '%I0.7', '%I1.0', '%I1.1');
  const targy = { id: 'targy', name: 'Tárgy', shape: 'doboz', w: 3, h: 4, d: 7, color: '#2f74d6', metal: false, share: 1 };
  add(s, 'scara', 'Robot', 0, 0, 0, { reach: 2.75, lift: 28, points: [pt(1, names[0], -1.5, 28), pt(2, names[1], X - 2.5, -28), pt(3, names[2], X + 2.5, -28), pt(4, names[3], 14, 28), pt(5, names[4], X, -28)] }, robotIo(rt));
  add(s, 'szalag', 'Fosor', 0.5, -1.75, 2, { len: 9, speed: 1.5 }, { Fut: '%Q0.7' }); add(s, 'adagolo', 'Doboz_adagolo', 4.25, -1.75, 2, { items: partsOf('alj'), ival: 15 }, { Adagol: '%Q1.0' });
  add(s, 'kapu', 'Kapu', -0.5, -1.75, 0, {}, { Zar: '%Q1.1', Zarva: '%I1.2' }); add(s, 'optikai', 'Doboz_itt', 0, -1, 1, { off: 4, range: 0.75 }, { Jel: '%I1.3' }); add(s, 'optikai', 'Doboz_kiment', -1.75, -1, 1, { off: 4, range: 0.75 }, { Jel: '%I1.4' });
  add(s, 'lada', 'Kesz_dobozok', -4.75, -1.75, 0, { size: 1.5, wall: 8, empty: 8 });
  add(s, 'szalag', 'Targy_szalag', -2, 1.75, 0, { len: 4 }, { Fut: '%Q1.2' }); add(s, 'adagolo', 'Targy_adagolo', -3.5, 1.75, 0, { items: [targy], ival: 5 }, { Adagol: '%Q1.2' }); add(s, 'utkozo', 'Targy_utkozo', 0, 1.75, 0, { hgt: 3 }); add(s, 'optikai', 'Targy_itt', -0.125, 1, 3, { off: 2, range: 0.75 }, { Jel: '%I1.5' });
  add(s, 'szalag', 'Fedel_szalag', 2.5, 1.75, 2, { len: 4 }, { Fut: '%Q1.2' }); add(s, 'adagolo', 'Fedel_adagolo', 4, 1.75, 2, { items: partsOf('fedel'), ival: 4 }, { Adagol: '%Q1.2' }); add(s, 'utkozo', 'Fedel_utkozo', 0.5, 1.75, 2, {}); add(s, 'optikai', 'Fedel_itt', 0.75, 1, 3, { off: 2, range: 0.75 }, { Jel: '%I1.6' });
  add(s, 'gomb', 'Start', -1, 3.25, 3, { color: 'green' }, { Jel: '%I0.0' }); add(s, 'gomb', 'Stop', -0.25, 3.25, 3, { color: 'red', contact: 'NC' }, { Jel: '%I0.1' });
  add(s, 'oszlop', 'Jelzo', 0.5, 3.25, 0, { n: 2, c1: 'green', c2: 'red' }, { Zold: '%Q1.3', Piros: '%Q1.4' }); add(s, 'szekreny', 'Szekreny', 1.5, 3.25, 3, {});
  attach(s, 'Dobozolo_sor', [
    ['Start', '%I0.0', 'Start nyomógomb (záró)'], ['Stop', '%I0.1', 'Stop nyomógomb (nyitó: nyugalomban 1)'], ...rt, ['Kapu_zarva', '%I1.2', 'A kapu lent van'], ['Doboz_itt', '%I1.3', 'Nyitott doboz a kapunál'], ['Doboz_kiment', '%I1.4', 'Doboz a kapu után'], ['Targy_itt', '%I1.5', 'Tárgy az ütközőnél'], ['Fedel_itt', '%I1.6', 'Fedél az ütközőnél'],
    ['Fosor', '%Q0.7', 'A dobozok szalagja'], ['Doboz_adagolo', '%Q1.0', 'Új nyitott doboz'], ['Kapu', '%Q1.1', 'Megállító kapu zár'], ['Oldalso_szalagok', '%Q1.2', 'A tárgyak és a fedelek szalagja, adagolókkal'], ['Zold_lampa', '%Q1.3', 'Üzem'], ['Piros_lampa', '%Q1.4', 'Áll'],
    ['Uzem', '%M0.0', 'A gép üzemel'], ['Doboz_beert', '%M0.1', 'A doboz nekifeküdt a kapunak'], ['Lepes', '%MW10', 'A lépéslánc aktuális lépése', 'Int'], ['Kesz_db', '%MW12', 'Lezárt dobozok száma', 'Int'],
  ], [
    uzem,
    net('Oldalsó szalagok', 'Folyamatosan járnak: az ütközőnél a darabok feltorlódnak, az első mindig ugyanott áll.', [on('Uzem'), CO('=', '"Oldalso_szalagok"')]),
    net('Új doboz', 'Egyszerre egy doboz van úton.', [on('Uzem'), at(0), off('Doboz_itt'), CO('=', '"Doboz_adagolo"')]),
    net('Kapu', 'Csak a kész doboz kiengedésekor nyit.', [cmp('CMP_LT', 60), CO('=', '"Kapu"')]),
    net('A dobozok szalagja', 'Pakolás közben áll.', [on('Uzem'), PAR([at(0)], [cmp('CMP_GE', 60)]), CO('=', '"Fosor"')]),
    net('A doboz a helyén', 'Fél másodpercig még a kapuhoz tolja a szalag, így pontosan ott áll, ahová a robotot betanítottuk.', [at(0), on('Kapu_zarva'), on('Doboz_itt'), { t: 'B', k: 'TON', dt: '', dt2: '', inst: 'Beallas_ido', pins: { PT: 'T#500ms', ET: '' } }, CO('=', '"Doboz_beert"')]),
    net('0. lépés: indulás', 'Ha minden megvan egy dobozhoz.', [on('Uzem'), at(0), on('Doboz_beert'), on('Targy_itt'), on('Fedel_itt'), on('Robot_fent'), goTo(10)]),
    ...robotSteps([[10, 'fel', 1, 'Az első tárgy az ütközőnél.'], [15, 'le', 2, 'A doboz bal felébe.', [on('Targy_itt')]], [20, 'fel', 1, 'A második tárgy.'], [25, 'le', 3, 'A doboz jobb felébe.'], [30, 'fel', 4, 'A fedél az ütközőnél.'], [40, 'le', 5, 'A fedél a dobozra: a két fél bepattan.']], 60),
    net('60. lépés: a kész doboz kimegy', 'A kapu nyit, a szalag indul.', [on('Uzem'), at(60), on('Doboz_kiment'), goTo(61)]),
    net('61. lépés: számlálás, elölről', 'Amikor a doboz elhagyta a kapu utáni érzékelőt.', [on('Uzem'), at(61), off('Doboz_kiment'), { t: 'B', k: 'ADD', dt: 'Int', dt2: '', pins: { IN1: '"Kesz_db"', IN2: '1', OUT: '"Kesz_db"' } }, goTo(0)]),
    net('Jelzőlámpa: üzem', '', [on('Uzem'), CO('=', '"Zold_lampa"')]), net('Jelzőlámpa: áll', '', [off('Uzem'), CO('=', '"Piros_lampa"')]),
  ], T.SIM_CPU);
  return s;
}
export const EXAMPLES = [
  { id: 'valogato', name: 'Válogatószalag', desc: 'Kész programmal: a magas darabokat a henger lelöki, az alacsonyak továbbmennek.', make: valogato },
  { id: 'hmi', name: 'Válogatószalag HMI-panellel', desc: 'Kész programmal és HMI-képpel: a gépet a panelről is indíthatod, és ott látod a darabszámot.', make: hmisValogato },
  { id: 'ketszint', name: 'Kétszintes válogató', desc: 'Kész programmal: az emelő a magas darabot fentre, a többit lentre viszi, a fémet a fordítóasztal oldalra adja.', make: ketszint },
  { id: 'doboz', name: 'Doboz összerakása robottal', desc: 'Kész programmal: a SCARA robot a doboz aljára ráteszi a fedelet, a kész dobozt a kimenő szalagra rakja.', make: dobozOssze },
  { id: 'dobozolo', name: 'Dobozoló sor robottal', desc: 'Kész programmal, szimulált PLC-vel: a robot két tárgyat tesz a szalagon érkező dobozba, majd rázárja a fedelet.', make: dobozolo },
  { id: 'atrako', name: 'Átrakás magasabb szalagra', desc: 'Kész programmal: a robot az alacsony szalagról a magasra rakja a csomagokat, a lerakási pontnak saját magassága van.', make: atrako },
  { id: 'nyolcsor', name: 'Nyolcsoros válogatóüzem', desc: 'Kész programmal, sok jellel: nyolc sort egyetlen szimulált PLC (Táltos SIM) vezérel, soronként ugyanazzal a függvényblokkal.', make: nyolcsoros },
  { id: 'setapalya', name: 'Sétapálya', desc: 'Lépcsők, hidak és ugrálható pódiumok egy szalag körül. Indítsd el a Séta gombbal, és járd végig.', make: setapalya },
  { id: 'fem', name: 'Fémválogató – feladat', desc: 'Kész gép, program nélkül: a fém darabokat kell a hengerrel kiválogatni. A programot a Studióban írd meg.', make: femValogato },
];
