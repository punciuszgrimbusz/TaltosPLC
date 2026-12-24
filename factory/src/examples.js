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

function valogato() {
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
  add(s, 'felso', 'Magas', -2, 0, 0, { h: mid, min: 12 }, { Jel: '%I0.2' });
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
export const EXAMPLES = [
  { id: 'valogato', name: 'Válogatószalag', desc: 'Kész programmal: a magas darabokat a henger lelöki, az alacsonyak továbbmennek.', make: valogato },
  { id: 'hmi', name: 'Válogatószalag HMI-panellel', desc: 'Kész programmal és HMI-képpel: a gépet a panelről is indíthatod, és ott látod a darabszámot.', make: hmisValogato },
  { id: 'ketszint', name: 'Kétszintes válogató', desc: 'Kész programmal: az emelő a magas darabot fentre, a többit lentre viszi, a fémet a fordítóasztal oldalra adja.', make: ketszint },
  { id: 'nyolcsor', name: 'Nyolcsoros válogatóüzem', desc: 'Kész programmal, sok jellel: nyolc sort egyetlen szimulált PLC (Táltos SIM) vezérel, soronként ugyanazzal a függvényblokkal.', make: nyolcsoros },
  { id: 'setapalya', name: 'Sétapálya', desc: 'Lépcsők, hidak és ugrálható pódiumok egy szalag körül. Indítsd el a Séta gombbal, és járd végig.', make: setapalya },
  { id: 'fem', name: 'Fémválogató – feladat', desc: 'Kész gép, program nélkül: a fém darabokat kell a hengerrel kiválogatni. A programot a Studióban írd meg.', make: femValogato },
];
