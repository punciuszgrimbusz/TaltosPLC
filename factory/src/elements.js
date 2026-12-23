// Elemkatalógus: paraméterek, jelek (I/O), voxelmodellek. A fizika a sim.js-ben, a rajz a view.js-ben van.
// Helyi koordináták: az elem alapterületének közepe a padlón = (0,0,0), +x = az elem iránya (szállítás, kitolás, sugár).
// A `h` (munkamagasság, voxel) a szalag síkja; minden, ami a szalaggal dolgozik, ugyanehhez a szinthez igazodik.
import { Vox } from './voxel.js';

const C = {
  frame: 0x5b6670, dark: 0x2f353a, leg: 0x474f56, belt: 0x23272b, steel: 0xaab4bc, light: 0xd3d9dc, amber: 0xf0a30a, yellow: 0xf2c200,
  red: 0xd0342c, green: 0x35a853, blue: 0x2f6fd0, white: 0xe9e7df, wood: 0xb98a52, wood2: 0x8f6536, orange: 0xe2711d, black: 0x17191b,
};
export const COLORS = C;

// Munkadarabok: méret voxelben
export const PARTS = {
  kicsi: { name: 'Alacsony (kék műanyag)', w: 8, h: 7, d: 8, color: 0x2f74d6, metal: false, mass: 1 },
  magas: { name: 'Magas (narancs műanyag)', w: 8, h: 13, d: 8, color: 0xe5761c, metal: false, mass: 1.6 },
  fem: { name: 'Fém (alacsony)', w: 8, h: 7, d: 8, color: 0xb4bec6, metal: true, mass: 3 },
};
export const MIXES = {
  vegyes: { name: 'Vegyes (mindhárom)', kinds: ['kicsi', 'magas', 'fem'] },
  magassag: { name: 'Alacsony és magas', kinds: ['kicsi', 'magas'] },
  anyag: { name: 'Műanyag és fém', kinds: ['kicsi', 'fem'] },
  kicsi: { name: 'Csak alacsony', kinds: ['kicsi'] },
  magas: { name: 'Csak magas', kinds: ['magas'] },
  fem: { name: 'Csak fém', kinds: ['fem'] },
};
export function partModel(kind) {
  const p = PARTS[kind], m = new Vox(p.w, p.h, p.d);
  const edge = kind === 'fem' ? 0x8b969f : kind === 'magas' ? 0xb85a10 : 0x2359ab;
  m.box(0, 0, 0, p.w, p.h, p.d, p.color, 0.05);
  for (let i = 0; i < p.w; i++) for (const y of [0, p.h - 1]) { m.set(i, y, 0, edge); m.set(i, y, p.d - 1, edge); m.set(0, y, i, edge); m.set(p.w - 1, y, i, edge); }
  if (kind === 'fem') m.box(3, p.h - 1, 3, 2, 1, 2, 0x5d676f);
  else m.box(2, p.h - 1, 2, 4, 1, 4, edge);
  return m;
}

const num = (key, label, def, min, max, step, unit) => ({ key, label, kind: 'num', def, min, max, step, unit: unit || '' });
const sel = (key, label, def, options) => ({ key, label, kind: 'select', def, options });
const LEVEL = num('h', 'Munkamagasság', 16, 6, 48, 1, 'voxel');
const QI = (dir) => (key, label, x) => Object.assign({ key, label, dir }, x || {});
const Q = QI('Q'), I = QI('I');

// lábak a padlóig (a modell alja = padló)
const leg = (m, x, z, h) => { m.box(x, 0, z, 2, h, 2, C.leg); m.box(x - 1, 0, z - 1, 4, 1, 4, C.dark); };
const g = (name, vox, x, y, z, more) => Object.assign({ name, vox, pos: [x, y, z] }, more || {});
const cube = (w, h, d, col, noise) => new Vox(w, h, d).box(0, 0, 0, w, h, d, col, noise);

export const ELEMENTS = {
  szalag: {
    name: 'Szállítószalag', cat: 'Anyagmozgatás', prefix: 'Szalag', desc: 'Motoros szalag. A Fut jelre a nyíl irányába viszi a darabokat.',
    params: [num('len', 'Hossz', 4, 1, 12, 1, 'cella'), num('speed', 'Sebesség', 1, 0.2, 3, 0.1, 'cella/s'), LEVEL],
    signals: () => [Q('Fut', 'Szalag fut'), Q('Vissza', 'Forgásirány vissza', { opt: true, hint: 'A Fut jellel együtt a szalag visszafelé megy.' })],
    size: (p) => [p.len, 1],
    build: (p) => {
      const L = p.len * 16, h = p.h, m = new Vox(L, h, 16);   // pontosan egy cella széles: két szalag hézag nélkül egymás mellé tehető
      m.box(2, h - 5, 0, L - 4, 4, 1, C.frame).box(2, h - 5, 15, L - 4, 4, 1, C.frame);
      m.box(1, h - 4, 1, L - 2, 3, 14, C.belt, 0.04);
      m.cyl('z', 2.5, h - 2.5, 2.5, 1, 14, C.belt, 0.04).cyl('z', L - 2.5, h - 2.5, 2.5, 1, 14, C.belt, 0.04);
      for (const x of [2, L - 3]) for (const z of [0, 15]) m.set(x, h - 3, z, C.steel);
      const n = Math.max(2, Math.round(p.len / 2) + 1);
      for (let i = 0; i < n; i++) { const x = Math.round(5 + i * (L - 12) / (n - 1)); leg(m, x, 1, h - 5); leg(m, x, 13, h - 5); if (h > 9) m.box(x, 3, 3, 2, 1, 10, C.leg); }
      // iránynyilak a kereten
      for (let x = 9; x < L - 8; x += 16) for (const z of [0, 15]) { m.set(x, h - 2, z, C.amber); m.set(x + 1, h - 3, z, C.amber); m.set(x, h - 4, z, C.amber); }
      m.box(L - 12, h - 7, 13, 7, 5, 3, C.blue);
      return [g('fix', m, -L / 2, 0, -8)];
    },
    belt: (p) => ({ len: p.len, y: p.h }),
  },
  csuszda: {
    name: 'Csúszda', cat: 'Anyagmozgatás', prefix: 'Csuszda', desc: 'Lejtős pálya, hajtás nélkül. A munkamagasság a felső vége.', passive: true,
    params: [num('len', 'Hossz', 2, 1, 4, 0.5, 'cella'), num('drop', 'Lejtés', 9, 3, 30, 1, 'voxel'), LEVEL],
    signals: () => [], size: (p) => [p.len, 1],
    slope: (p) => { const L = p.len * 16, dr = Math.min(p.drop, p.h - 3); return { L, dr, a: Math.atan2(dr, L), S: Math.hypot(L, dr) }; },
    build: (p) => {
      const { L, dr, a, S } = ELEMENTS.csuszda.slope(p), n = Math.round(S), t = new Vox(n, 5, 16);
      t.box(0, 0, 0, n, 1, 16, C.steel, 0.05).box(0, 1, 0, n, 4, 1, C.yellow).box(0, 1, 15, n, 4, 1, C.yellow);
      const legs = new Vox(L, p.h, 16);
      for (const x of [4, L - 6]) { const y = Math.max(1, Math.floor(p.h - 3 - dr * (x + 2) / L)); leg(legs, x, 1, y); leg(legs, x, 13, y); }
      return [g('fix', legs, -L / 2, 0, -8), g('talca', t, 0, 0, -8, { tilt: { angle: -a, x: -L / 2, y: p.h - 2 } })];
    },
  },
  asztal: {
    name: 'Asztal', cat: 'Anyagmozgatás', prefix: 'Asztal', desc: 'Álló munkafelület a szalag magasságában.', passive: true,
    params: [num('len', 'Hossz', 1, 1, 6, 1, 'cella'), num('wid', 'Szélesség', 1, 1, 4, 1, 'cella'), LEVEL],
    signals: () => [], size: (p) => [p.len, p.wid],
    build: (p) => {
      const L = p.len * 16, W = p.wid * 16, m = new Vox(L, p.h, W);
      m.box(0, p.h - 2, 0, L, 2, W, C.wood);
      for (let z = 3; z < W; z += 4) m.box(0, p.h - 1, z, L, 1, 1, C.wood2);
      for (const x of [2, L - 4]) for (const z of [2, W - 4]) leg(m, x, z, p.h - 2);
      return [g('fix', m, -L / 2, 0, -W / 2)];
    },
  },
  adagolo: {
    name: 'Darabadagoló', cat: 'Darabok', prefix: 'Adagolo', desc: 'A szalag fölé állítható tár: az Adagol jel alatt a megadott időközönként ejt egy darabot.',
    params: [sel('mix', 'Darabok', 'vegyes', Object.fromEntries(Object.entries(MIXES).map(([k, v]) => [k, v.name]))), num('ival', 'Időköz', 3, 0.5, 20, 0.5, 's'),
      sel('mode', 'Vezérlés', 'plc', { plc: 'Jelre adagol', auto: 'Folyamatosan (jel nélkül)' }), LEVEL],
    signals: (p) => (p.mode === 'auto' ? [] : [Q('Adagol', 'Adagolás')]),
    size: () => [0.875, 1.5],
    build: (p) => {
      const y = p.h + 15, m = new Vox(14, y + 15, 24);
      for (const x of [1, 11]) for (const z of [0, 22]) m.box(x, 0, z, 2, y, 2, C.leg).box(x - 1, 0, z, 4, 1, 2, C.dark);
      m.box(0, y, 0, 14, 2, 24, C.frame).box(2, y, 7, 10, 2, 10, null);
      m.box(0, y + 2, 5, 14, 11, 14, C.orange).box(2, y + 2, 7, 10, 11, 10, null);
      m.box(0, y + 11, 5, 14, 2, 14, C.dark).box(2, y + 11, 7, 10, 2, 10, null);
      return [g('fix', m, -7, 0, -12), g('led', cube(3, 2, 1, C.green, 0), -1, y + 6, 7, { glow: C.green })];
    },
  },
  lada: {
    name: 'Gyűjtőláda', cat: 'Darabok', prefix: 'Lada', desc: 'Összegyűjti és megszámolja a beleeső darabokat.', passive: true,
    params: [num('size', 'Méret', 1.5, 1, 3, 0.5, 'cella'), num('wall', 'Falmagasság', 8, 3, 20, 1, 'voxel'), num('empty', 'Ürítés ennyi idő után (0 = soha)', 4, 0, 60, 1, 's')],
    signals: () => [], size: (p) => [p.size, p.size],
    build: (p) => {
      const S = p.size * 16, H = p.wall, m = new Vox(S, H, S);
      m.box(0, 0, 0, S, H, S, C.wood).box(1, 1, 1, S - 2, H - 1, S - 2, null);
      for (let y = 2; y < H; y += 3) for (let i = 0; i < S; i++) { m.set(i, y, 0, C.wood2); m.set(i, y, S - 1, C.wood2); m.set(0, y, i, C.wood2); m.set(S - 1, y, i, C.wood2); }
      for (const x of [0, S - 2]) for (const z of [0, S - 1]) m.box(x, 0, z, 2, H, 1, C.leg);
      return [g('fix', m, -S / 2, 0, -S / 2)];
    },
    sign: (p) => ({ x: p.size / 2 + 0.01, y: p.wall / 32, z: 0 }),
  },
  henger: {
    name: 'Munkahenger', cat: 'Beavatkozók', prefix: 'Henger', desc: 'Pneumatikus henger tolólappal. Egyoldali működésűnél rugó húzza vissza, kétoldalinál (5/2-es bistabil szelep) külön jel kell a visszahúzáshoz.',
    params: [sel('kind', 'Működés', 'egy', { egy: 'Egyoldali (rugós visszatérítés)', ket: 'Kétoldali (5/2 bistabil szelep)' }), num('stroke', 'Löket', 1, 0.25, 2, 0.25, 'cella'), num('tout', 'Löketidő', 0.5, 0.1, 5, 0.1, 's'), LEVEL],
    signals: (p) => [Q('Ki', 'Kitolás')].concat(p.kind === 'ket' ? [Q('Be', 'Visszahúzás')] : [])
      .concat([I('Hatul', 'Hátsó véghelyzet', { opt: true }), I('Elol', 'Első véghelyzet')]),
    size: (p) => [p.stroke + 0.5, 0.5],
    // a behúzott tolólap homloklapja +8 voxelnél van; a henger hátrafelé nyúlik a löket szerint
    offset: (p) => (8 - (p.stroke * 16 + 8) / 2) / 16,
    build: (p) => {
      const S = p.stroke * 16, h = p.h, L = S + 5, m = new Vox(L, h + 10, 8);
      m.cyl('x', h + 4.5, 4, 2.6, 0, L, C.light, 0.04);
      m.box(0, h + 1, 1, 2, 7, 6, C.dark).box(L - 2, h + 1, 1, 2, 7, 6, C.dark);
      m.box(0, h, 1, L, 1, 6, C.frame);
      for (const x of [1, L - 3]) m.box(x, 0, 3, 2, h, 2, C.leg).box(x - 1, 0, 1, 4, 1, 6, C.dark);
      m.box(Math.floor(L / 2) - 2, h + 7, 2, 5, 3, 4, C.blue);
      const rod = new Vox(S + 3, 2, 2).box(0, 0, 0, S + 3, 2, 2, 0xc9d2d8, 0.03);
      const plate = new Vox(3, 8, 8).box(0, 0, 0, 1, 8, 8, C.dark).box(1, 0, 0, 2, 8, 8, C.amber);
      return [g('fix', m, -S, 0, -4), g('rud', rod, 5 - S - 3, h + 4, -1, { move: 'x' }), g('lap', plate, 5, h + 1, -4, { move: 'x' }),
        g('ledHatul', cube(1, 1, 1, C.yellow, 0), 1 - S, h + 8, 3, { glow: C.yellow }), g('ledElol', cube(1, 1, 1, C.yellow, 0), 3, h + 8, 3, { glow: C.yellow }),
        g('ledSzelep', cube(1, 1, 1, C.green, 0), Math.floor(L / 2) - S, h + 10, 0, { glow: C.green })];
    },
  },
  kapu: {
    name: 'Megállító kapu', cat: 'Beavatkozók', prefix: 'Kapu', desc: 'A szalag fölötti lap a Zar jelre leereszkedik és feltartja a darabokat.',
    params: [num('tout', 'Mozgásidő', 0.3, 0.1, 3, 0.1, 's'), LEVEL],
    signals: () => [Q('Zar', 'Kapu zár'), I('Zarva', 'Kapu zárva', { opt: true })], size: () => [0.375, 1.5],
    build: (p) => {
      const h = p.h, m = new Vox(6, h + 32, 24);
      for (const z of [0, 22]) m.box(2, 0, z, 2, h + 30, 2, C.leg).box(1, 0, z, 4, 1, 2, C.dark);
      m.box(1, h + 28, 0, 4, 3, 24, C.frame).box(1, h + 28, 9, 4, 4, 6, C.blue);
      const b = new Vox(2, 12, 16);
      for (let z = 0; z < 16; z++) for (let y = 0; y < 12; y++) for (let x = 0; x < 2; x++) b.set(x, y, z, ((z + y) >> 2) & 1 ? C.yellow : C.black);
      return [g('fix', m, -3, 0, -12), g('lap', b, -1, h + 16, -8, { move: 'y' }), g('led', cube(1, 1, 3, C.yellow, 0), 2, h + 29, -1, { glow: C.yellow })];
    },
  },
  optikai: {
    name: 'Optikai érzékelő', cat: 'Érzékelők', prefix: 'Optikai', desc: 'Fénysugaras érzékelő: jelez, ha tárgy van a hatótávon belül. Magasabbra állítva csak a magas darabot látja.',
    params: [num('off', 'Sugár a munkamagasság fölött', 4, 1, 30, 1, 'voxel'), num('range', 'Hatótáv', 1, 0.25, 6, 0.25, 'cella'), sel('contact', 'Kimenet', 'NO', { NO: 'Záró (NO): tárgynál 1', NC: 'Nyitó (NC): tárgynál 0' }), LEVEL],
    signals: () => [I('Jel', 'Tárgy érzékelve')], size: () => [0.25, 0.25], ray: { metal: false, color: 0xff3a2a },
    build: (p) => sensor(p, C.dark, C.red),
  },
  induktiv: {
    name: 'Induktív érzékelő', cat: 'Érzékelők', prefix: 'Induktiv', desc: 'Csak a fém darabot érzékeli, közelről.',
    params: [num('off', 'Érzékelés a munkamagasság fölött', 4, 1, 30, 1, 'voxel'), num('range', 'Hatótáv', 0.5, 0.25, 1, 0.25, 'cella'), sel('contact', 'Kimenet', 'NO', { NO: 'Záró (NO): fémnél 1', NC: 'Nyitó (NC): fémnél 0' }), LEVEL],
    signals: () => [I('Jel', 'Fém érzékelve')], size: () => [0.25, 0.25], ray: { metal: true, color: 0x39a0ff },
    build: (p) => sensor(p, C.steel, C.blue),
  },
  gomb: {
    name: 'Nyomógomb', cat: 'Kezelés és jelzés', prefix: 'Gomb', desc: 'Addig jelez, amíg nyomva tartod. A leállító gomb az iparban nyitó (NC) érintkezős.',
    params: [sel('color', 'Szín', 'green', { green: 'Zöld', red: 'Piros', blue: 'Kék', yellow: 'Sárga', white: 'Fehér' }), sel('contact', 'Érintkező', 'NO', { NO: 'Záró (NO)', NC: 'Nyitó (NC)' })],
    signals: () => [I('Jel', 'Gomb')], size: () => [0.5, 0.5], press: 'hold',
    build: (p) => [g('fix', post(C.frame), -4, 0, -4), g('sapka', new Vox(2, 4, 4).cyl('x', 2, 2, 2, 0, 2, C[p.color], 0), 3, 17, -2, { glow: C[p.color], move: 'x', dim: 0.12 })],
  },
  kapcsolo: {
    name: 'Kapcsoló', cat: 'Kezelés és jelzés', prefix: 'Kapcsolo', desc: 'Kétállású választókapcsoló, a helyzetét megtartja.',
    params: [sel('contact', 'Érintkező', 'NO', { NO: 'Záró (NO)', NC: 'Nyitó (NC)' })],
    signals: () => [I('Jel', 'Kapcsoló')], size: () => [0.5, 0.5], press: 'toggle',
    build: () => [g('fix', post(C.frame), -4, 0, -4), g('kar', new Vox(2, 2, 4).box(0, 0, 0, 2, 2, 4, C.black), 3, 18, -4, { move: 'z' })],
  },
  vesz: {
    name: 'Vészleállító', cat: 'Kezelés és jelzés', prefix: 'Vesz', desc: 'Reteszelődő gombafejű gomb, nyitó (NC) érintkezővel: megnyomva 0. Újabb kattintás oldja ki.',
    params: [], signals: () => [I('Ok', 'Vészkör zárt')], size: () => [0.5, 0.5], press: 'toggle', nc: true,
    build: () => [g('fix', post(C.yellow), -4, 0, -4), g('sapka', new Vox(3, 6, 6).cyl('x', 3, 3, 1.6, 0, 1, C.dark, 0).cyl('x', 3, 3, 3, 1, 2, C.red, 0.03), 3, 16, -3, { glow: C.red, move: 'x', dim: 0.1 })],
  },
  oszlop: {
    name: 'Jelzőoszlop', cat: 'Kezelés és jelzés', prefix: 'Jelzo', desc: 'Háromszínű jelzőlámpa: piros, sárga, zöld.',
    params: [num('hgt', 'Magasság', 24, 8, 64, 2, 'voxel')],
    signals: () => [Q('Zold', 'Zöld lámpa'), Q('Sarga', 'Sárga lámpa', { opt: true }), Q('Piros', 'Piros lámpa')], size: () => [0.375, 0.375],
    build: (p) => {
      const H = p.hgt, m = new Vox(6, H + 16, 6);
      m.box(0, 0, 0, 6, 1, 6, C.dark).box(2, 1, 2, 2, H - 1, 2, C.steel);
      for (const y of [H, H + 5, H + 10]) m.cyl('y', 3, 3, 3, y, 1, C.dark);
      m.cyl('y', 3, 3, 3, H + 15, 1, C.dark);
      const s = (col) => new Vox(6, 4, 6).cyl('y', 3, 3, 2.9, 0, 4, col, 0.02);
      return [g('fix', m, -3, 0, -3), g('Zold', s(C.green), -3, H + 1, -3, { glow: C.green }), g('Sarga', s(C.yellow), -3, H + 6, -3, { glow: C.yellow }), g('Piros', s(C.red), -3, H + 11, -3, { glow: C.red })];
    },
  },
  szekreny: {
    name: 'PLC-szekrény', cat: 'Kezelés és jelzés', prefix: 'Szekreny', desc: 'Kapcsolószekrény: a lámpái a PLC állapotát mutatják (zöld: RUN, sárga: STOP, piros: hiba).', passive: true,
    params: [], signals: () => [], size: () => [0.5, 1],
    build: () => {
      const m = new Vox(8, 34, 16);
      m.box(0, 0, 0, 8, 3, 16, C.dark).box(0, 3, 0, 7, 30, 16, C.light, 0.03).box(7, 4, 1, 1, 28, 14, 0xc3c9cc, 0.03).box(0, 33, 0, 8, 1, 16, C.frame);
      m.box(7, 14, 13, 1, 5, 1, C.black).box(7, 23, 3, 1, 6, 10, C.dark);
      const l = (c) => cube(1, 2, 2, c, 0);
      return [g('fix', m, -4, 0, -8), g('run', l(C.green), 4, 25, 2, { glow: C.green }), g('stop', l(C.yellow), 4, 25, -1, { glow: C.yellow }), g('hiba', l(C.red), 4, 25, -4, { glow: C.red })];
    },
  },
  kerites: {
    name: 'Védőkerítés', cat: 'Környezet', prefix: 'Kerites', desc: 'Elválasztja a gépet a kezelőtől. A darabok nem mennek át rajta.', passive: true,
    params: [num('len', 'Hossz', 2, 1, 10, 1, 'cella')], signals: () => [], size: (p) => [p.len, 0.125],
    build: (p) => {
      const L = p.len * 16, H = 28, m = new Vox(L, H, 2);
      for (let x = 0; x < L; x += 2) m.box(x, 3, 0, 1, H - 4, 1, C.black);
      for (let y = 5; y < H; y += 6) m.box(0, y, 0, L, 1, 1, C.black);
      m.box(0, H - 1, 0, L, 1, 2, C.yellow);
      for (let x = 0; x <= L; x += 32) m.box(Math.min(x, L - 2), 0, 0, 2, H, 2, C.yellow);
      m.box(L - 2, 0, 0, 2, H, 2, C.yellow);
      return [g('fix', m, -L / 2, 0, -1)];
    },
  },
};

function sensor(p, body, accent) {
  const y = p.h + p.off, m = new Vox(4, y + 3, 4);
  m.box(1, 0, 1, 2, y - 1, 2, C.leg).box(0, 0, 0, 4, 1, 4, C.dark);
  m.box(0, y - 2, 0, 4, 4, 4, body).box(3, y - 1, 1, 1, 2, 2, accent);
  return [g('fix', m, -2, 0, -2), g('led', cube(2, 1, 2, C.yellow, 0), -1, y + 2, -1, { glow: C.yellow })];
}
function post(col) {
  const m = new Vox(8, 24, 8);
  m.box(1, 0, 1, 6, 1, 6, C.dark).box(3, 1, 3, 2, 12, 2, C.leg).box(1, 13, 0, 6, 11, 8, col).box(1, 23, 0, 6, 1, 8, C.dark);
  return m;
}

export const CATEGORIES = ['Anyagmozgatás', 'Darabok', 'Beavatkozók', 'Érzékelők', 'Kezelés és jelzés', 'Környezet'];
export const defOf = (type) => ELEMENTS[type];
export function defaultParams(type) { const o = {}; for (const p of ELEMENTS[type].params) o[p.key] = p.def; return o; }
export const signalsOf = (e) => ELEMENTS[e.type].signals(e.p);
