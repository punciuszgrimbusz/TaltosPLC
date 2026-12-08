/*
 * TaltosPLC Studio - példaprojektek az órákhoz
 * Licenc: MIT
 */
(function (root) {
  'use strict';
  const T = root.TPLC;
  const NO = (op) => ({ t: 'C', k: 'NO', op });
  const NC = (op) => ({ t: 'C', k: 'NC', op });
  const CO = (k, op) => ({ t: 'O', k, op });
  const BX = (k, pins, x) => Object.assign({ t: 'B', k, dt: T.BOX[k].dt || '', dt2: T.BOX[k].dt2 || '', inst: '', pins }, x || {});
  const PAR = (...brs) => ({ t: 'P', branches: brs.map((items) => ({ t: 'S', items })) });
  const net = (title, comment, items, extra) => Object.assign(T.newNetwork(items), { title, comment }, extra || {});

  function base(name, tags, nets, watchRows) {
    const p = T.createProject();
    p.name = name;
    p.tags = tags.map(([n, type, addr, comment]) => ({ name: n, type, addr, comment: comment || '' }));
    p.blocks[0].networks = nets;
    p.watch = [{ name: 'Megfigyelőtábla_1', rows: (watchRows || []).map((op) => ({ op, fmt: 'DEC', modify: '' })) }];
    return p;
  }

  const EXAMPLES = [
    {
      id: 'start-stop', name: 'Öntartás és késleltetett lámpa', desc: 'Start-stop kapcsolás öntartással, TON késleltetés.',
      make: () => T.createProject(),
    },
    {
      id: 'blink', name: 'Villogó LED gombbal', desc: 'Külső LED (GPIO1) villog, amíg az 1. kapcsoló (GPIO18) be van kapcsolva; a 2. gomb (GPIO19) a lapi kék LED-et kapcsolja.',
      make: () => base('Villogo', [
        ['Gomb', 'Bool', '%I0.0', 'Kapcsoló: GPIO18 -> GND'],
        ['LED', 'Bool', '%Q0.1', 'Külső LED: GPIO1 -> 330 ohm -> LED -> GND'],
        ['Gomb2', 'Bool', '%I0.1', 'Nyomógomb: GPIO19 -> GND'],
        ['Kek_LED', 'Bool', '%Q0.0', 'Kék LED a lapon'],
        ['Utem', 'Bool', '%M0.0', 'Ütemjel: ciklusonként egy pillanatra 1'],
        ['Ido', 'Time', '%MD10', 'Eltelt idő a villogási perióduson belül'],
      ], [
        net('Ütemadó (1 s)', 'A TON önmagát indítja újra: lejáratkor egy ciklusra Utem = 1, ami nullázza az időzítőt.', [
          NC('"Utem"'), BX('TON', { PT: 'T#1s', ET: '"Ido"' }, { inst: 'Villogo_DB' }), CO('=', '"Utem"'),
        ]),
        net('Villogás', 'Ha a gomb be van nyomva: a periódus első felében (0–0,5 s) világít a LED.', [
          NO('"Gomb"'), BX('CMP_LT', { IN1: '"Ido"', IN2: 'T#500ms' }, { dt: 'Time' }), CO('=', '"LED"'),
        ]),
        net('Lapi LED', 'A 2. gomb nyomva tartása alatt világít a kék LED.', [NO('"Gomb2"'), CO('=', '"Kek_LED"')]),
      ], ['"Gomb"', '"LED"', '"Ido"']),
    },
    {
      id: 'traffic', name: 'Közlekedési lámpa', desc: '12 másodperces ciklus egyetlen TON időzítővel és összehasonlítókkal.',
      make: () => base('Lampa', [
        ['Piros', 'Bool', '%Q0.0', 'Piros lámpa (kék LED a lapon)'],
        ['Sarga', 'Bool', '%Q0.1', 'Sárga lámpa'],
        ['Zold', 'Bool', '%Q0.2', 'Zöld lámpa'],
        ['Ciklus_vege', 'Bool', '%M0.0', 'Ciklus újraindítása'],
        ['Ido', 'Time', '%MD10', 'Eltelt idő a ciklusban'],
        ['Uzemszunet', 'Bool', '%I0.0', 'Üzemszünet kapcsoló (GPIO18 -> GND): villogó sárga'],
      ], [
        net('Ciklusidőzítő', 'A TON önmagát indítja újra: a lejáratkor egy ciklusra Ciklus_vege = 1.', [
          NC('"Ciklus_vege"'), BX('TON', { PT: 'T#12s', ET: '"Ido"' }, { inst: 'Ciklus_DB' }), CO('=', '"Ciklus_vege"'),
        ]),
        net('Piros', '0–5 s', [NC('"Uzemszunet"'), BX('CMP_LT', { IN1: '"Ido"', IN2: 'T#5s' }, { dt: 'Time' }), CO('=', '"Piros"')]),
        net('Sárga', 'Piros+sárga 4–5 s, sárga 10–12 s, üzemszünetben villog', [
          PAR(
            [NC('"Uzemszunet"'), PAR([BX('CMP_GE', { IN1: '"Ido"', IN2: 'T#4s' }, { dt: 'Time' }), BX('CMP_LT', { IN1: '"Ido"', IN2: 'T#5s' }, { dt: 'Time' })], [BX('CMP_GE', { IN1: '"Ido"', IN2: 'T#10s' }, { dt: 'Time' })])],
            [NO('"Uzemszunet"'), BX('CMP_LT', { IN1: '"Ido"', IN2: 'T#6s' }, { dt: 'Time' })],
          ),
          CO('=', '"Sarga"'),
        ]),
        net('Zöld', '5–10 s', [NC('"Uzemszunet"'), BX('CMP_GE', { IN1: '"Ido"', IN2: 'T#5s' }, { dt: 'Time' }), BX('CMP_LT', { IN1: '"Ido"', IN2: 'T#10s' }, { dt: 'Time' }), CO('=', '"Zold"')]),
      ], ['"Ido"', '"Piros"', '"Sarga"', '"Zold"']),
    },
    {
      id: 'counter', name: 'Darabszámlálás', desc: 'CTU számláló: 5 darab után jelzés, nullázó gombbal.',
      make: () => base('Szamlalas', [
        ['Erzekelo', 'Bool', '%I0.0', 'Darab-érzékelő (GPIO18 -> GND)'],
        ['Nullazas', 'Bool', '%I0.1', 'Nullázó gomb (GPIO19 -> GND)'],
        ['Tele', 'Bool', '%Q0.0', 'Doboz megtelt (kék LED)'],
        ['Darab', 'Int', '%MW20', 'Aktuális darabszám'],
        ['Cel', 'Int', '%MW22', 'Darab / doboz'],
      ], [
        net('Célérték beállítása', 'Induláskor 5 darab / doboz.', [BX('MOVE', { IN: '5', OUT1: '"Cel"' })]),
        net('Számlálás', 'Minden felfutó élre növel, Tele, ha elérte a célt.', [
          NO('"Erzekelo"'), BX('CTU', { R: '"Nullazas"', PV: '"Cel"', CV: '"Darab"' }, { inst: 'Szamlalo_DB' }), CO('=', '"Tele"'),
        ]),
      ], ['"Darab"', '"Cel"', '"Tele"']),
    },
    {
      id: 'analog', name: 'Analóg jel skálázása', desc: 'NORM_X + SCALE_X: 0..27648 → 0..100 %, határérték-riasztás.',
      make: () => base('Analog', [
        ['Szint_nyers', 'Int', '%IW2', 'Analóg bemenet 0..27648'],
        ['Szint_norm', 'Real', '%MD30', '0.0 .. 1.0'],
        ['Szint_szazalek', 'Int', '%MW34', '0 .. 100 %'],
        ['Riasztas', 'Bool', '%Q0.0', 'Szint > 80 % (kék LED)'],
        ['Hatarertek', 'Int', '%MW36', 'Riasztási határ %'],
      ], [
        net('Határérték', '', [BX('MOVE', { IN: '80', OUT1: '"Hatarertek"' })]),
        net('Normálás', 'Nyers érték -> 0..1', [BX('NORM_X', { MIN: '0', VALUE: '"Szint_nyers"', MAX: '27648', OUT: '"Szint_norm"' })]),
        net('Skálázás', '0..1 -> 0..100 %', [BX('SCALE_X', { MIN: '0', VALUE: '"Szint_norm"', MAX: '100', OUT: '"Szint_szazalek"' })]),
        net('Riasztás', '', [BX('CMP_GT', { IN1: '"Szint_szazalek"', IN2: '"Hatarertek"' }), CO('=', '"Riasztas"')]),
      ], ['"Szint_nyers"', '"Szint_norm"', '"Szint_szazalek"', '"Riasztas"']),
    },
    {
      id: 'fb-motor', name: 'Motorvezérlés FB-vel (2 motor)', desc: 'Saját funkcióblokk két példánnyal: öntartás, késleltetett „üzemkész” jelzés és indításszámláló.',
      make: () => {
        const p = base('MotorFB', [
          ['Start1', 'Bool', '%I0.0', ''], ['Stop1', 'Bool', '%I0.1', ''], ['Start2', 'Bool', '%I0.2', ''], ['Stop2', 'Bool', '%I0.3', ''],
          ['Motor1', 'Bool', '%Q0.0', 'kék LED'], ['Motor2', 'Bool', '%Q0.1', ''], ['Kesz1', 'Bool', '%Q0.2', ''], ['Kesz2', 'Bool', '%Q0.3', ''],
        ], [], ['"Motor1_DB".Inditasok', '"Motor2_DB".Inditasok', '"Beallitas".Felfutas']);
        p.blocks.push({
          name: 'Motor', type: 'FB', number: 1, lang: 'LAD', comment: 'Egy motor start-stop vezérlése',
          iface: {
            Input: [{ name: 'Start', type: 'Bool', default: '', comment: 'indító gomb' }, { name: 'Stop', type: 'Bool', default: '', comment: 'leállító gomb' }, { name: 'Felfutas', type: 'Time', default: 'T#2s', comment: 'felfutási idő' }],
            Output: [{ name: 'Fut', type: 'Bool', default: '', comment: '' }, { name: 'Kesz', type: 'Bool', default: '', comment: 'felfutott' }],
            InOut: [], Static: [{ name: 'Inditasok', type: 'Int', default: '0', comment: 'hányszor indult' }], Temp: [],
          },
          networks: [
            net('Öntartás', '', [PAR([NO('#Start')], [NO('#Fut')]), NC('#Stop'), CO('=', '#Fut')]),
            net('Felfutás', 'A motor indulása után Felfutas idővel jelez „kész”-t.', [NO('#Fut'), BX('TON', { PT: '#Felfutas' }, { inst: 'Felfutas_Idozito' }), CO('=', '#Kesz')]),
            net('Indításszámláló', '', [{ t: 'C', k: 'P', op: '#Fut', mem: '' }, BX('INC', { 'IN/OUT': '#Inditasok' }, { dt: 'Int' })]),
          ],
        });
        p.blocks.push({ name: 'Beallitas', type: 'DB', number: 1, vars: [{ name: 'Felfutas', type: 'Time', start: 'T#3s', comment: 'közös felfutási idő' }] });
        p.blocks.push({ name: 'Motor1_DB', type: 'DB', number: 2, instanceOf: 'Motor' }, { name: 'Motor2_DB', type: 'DB', number: 3, instanceOf: 'Motor' });
        p.blocks[0].networks = [
          net('1. motor', '', [{ t: 'B', k: 'CALL', block: 'Motor', inst: 'Motor1_DB', pins: { Start: '"Start1"', Stop: '"Stop1"', Felfutas: '"Beallitas".Felfutas', Fut: '"Motor1"', Kesz: '"Kesz1"' } }]),
          net('2. motor', '', [{ t: 'B', k: 'CALL', block: 'Motor', inst: 'Motor2_DB', pins: { Start: '"Start2"', Stop: '"Stop2"', Fut: '"Motor2"', Kesz: '"Kesz2"' } }]),
        ];
        return T.normalizeProject(p);
      },
    },
  ];
  for (const e of EXAMPLES) {
    const orig = e.make;
    e.make = () => {
      const p = orig();
      // példánynevek kitöltése, ha üresek
      let n = 0;
      for (const nw of p.blocks[0].networks) T.walk(nw.root, (el) => { if (el.t === 'B' && T.BOX[el.k] && T.BOX[el.k].inst && !el.inst) el.inst = T.BOX[el.k].instPrefix + (n++) + (T.BOX[el.k].instPrefix.endsWith('_') ? 'DB' : ''); });
      return p;
    };
  }
  root.TPLC_EXAMPLES = EXAMPLES;
})(typeof self !== 'undefined' ? self : this);
