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
    {
      id: 'szoba-klima', name: 'Szoba hőmérséklete és páratartalma (Modbus)', desc: 'XY-MD02 érzékelő Modbus RTU-n (RS485, GPIO6/7) – Eszközök és hálózatok: a PLC buszára kötve; fűtés és szellőzés kétállású szabályozással, hiszterézissel; érzékelőhiba esetén minden ki.',
      make: () => {
        const p = base('Szoba_klima', [
          ['Homerseklet', 'Int', '%IW20', 'XY-MD02 (Modbus 1): hőmérséklet ×10 °C, pl. 235 = 23,5 °C'],
          ['Paratartalom', 'Int', '%IW22', 'XY-MD02 (Modbus 1): páratartalom ×10 %, pl. 552 = 55,2 %'],
          ['Erzekelo_allapot', 'Byte', '%IB40', 'Modbus-állapot: 0 = rendben, 1 = nem válaszol, 2 = hibás keret, 16#8x = kivétel, 16#FF = még nincs adat'],
          ['Automatika', 'Bool', '%I0.0', 'Automatika kapcsoló (GPIO14 -> GND = be)'],
          ['Hiba_LED', 'Bool', '%Q0.0', 'Érzékelőhiba (kék LED a lapon)'],
          ['Futes', 'Bool', '%Q0.1', 'Fűtés reléje'],
          ['Szellozes', 'Bool', '%Q0.2', 'Szellőző / páramentesítő reléje'],
          ['Erzekelo_ok', 'Bool', '%M10.0', 'Az érzékelő válaszol (állapot = 0)'],
          ['Alapjel_hom', 'Int', '%MW20', 'Hőmérséklet-alapjel ×10 °C (remanens; 0 → 22,0 °C) – a HMI-ről is állítható'],
          ['Alapjel_para', 'Int', '%MW22', 'Páratartalom felső határa ×10 % (remanens; 0 → 60,0 %)'],
          ['Hiszterezis_hom', 'Int', '%MW24', 'Hőmérséklet-hiszterézis ×10 (remanens; 0 → 0,5 °C)'],
          ['Hiszterezis_para', 'Int', '%MW26', 'Pára-hiszterézis ×10 (remanens; 0 → 5,0 %)'],
          ['Hom_also', 'Int', '%MW30', 'Fűtés be ez alatt'],
          ['Hom_felso', 'Int', '%MW32', 'Fűtés ki e fölött'],
          ['Para_felso', 'Int', '%MW34', 'Szellőzés be e fölött'],
          ['Para_also', 'Int', '%MW36', 'Szellőzés ki ez alatt'],
        ], [
          net('Alapértékek', 'Ha a remanens beállítás még üres (0), alapértéket kap. Az alapjeleket a HMI-ről vagy a megfigyelőtáblából lehet átírni, és a tápkimaradást is túlélik.', [
            PAR([BX('CMP_EQ', { IN1: '"Alapjel_hom"', IN2: '0' }), BX('MOVE', { IN: '220', OUT1: '"Alapjel_hom"' })],
              [BX('CMP_EQ', { IN1: '"Alapjel_para"', IN2: '0' }), BX('MOVE', { IN: '600', OUT1: '"Alapjel_para"' })],
              [BX('CMP_EQ', { IN1: '"Hiszterezis_hom"', IN2: '0' }), BX('MOVE', { IN: '5', OUT1: '"Hiszterezis_hom"' })],
              [BX('CMP_EQ', { IN1: '"Hiszterezis_para"', IN2: '0' }), BX('MOVE', { IN: '50', OUT1: '"Hiszterezis_para"' })]),
          ]),
          net('Érzékelő rendben?', 'A Modbus-tétel állapotbájtja 0, ha az utolsó lekérdezés sikerült. Hibánál az utolsó jó érték maradna a %IW20-ban – ezért minden döntés ettől függ.', [
            BX('CMP_EQ', { IN1: '"Erzekelo_allapot"', IN2: '0' }, { dt: 'Byte' }), CO('=', '"Erzekelo_ok"'),
          ]),
          net('Kapcsolási pontok', 'Alapjel ± hiszterézis (tized fokban / tized százalékban).', [
            BX('SUB', { IN1: '"Alapjel_hom"', IN2: '"Hiszterezis_hom"', OUT: '"Hom_also"' }), BX('ADD', { IN1: '"Alapjel_hom"', IN2: '"Hiszterezis_hom"', OUT: '"Hom_felso"' }),
            BX('SUB', { IN1: '"Alapjel_para"', IN2: '"Hiszterezis_para"', OUT: '"Para_also"' }), BX('ADD', { IN1: '"Alapjel_para"', IN2: '"Hiszterezis_para"', OUT: '"Para_felso"' }),
          ]),
          net('Fűtés be', 'Automatikában, működő érzékelővel, ha hidegebb van az alsó pontnál.', [
            NO('"Automatika"'), NO('"Erzekelo_ok"'), BX('CMP_LT', { IN1: '"Homerseklet"', IN2: '"Hom_also"' }), CO('S', '"Futes"'),
          ]),
          net('Fűtés ki', 'Ha elérte a felső pontot – vagy nincs automatika, vagy az érzékelő nem válaszol (biztonságos állapot: ki).', [
            PAR([BX('CMP_GT', { IN1: '"Homerseklet"', IN2: '"Hom_felso"' })], [NC('"Automatika"')], [NC('"Erzekelo_ok"')]), CO('R', '"Futes"'),
          ]),
          net('Szellőzés be', 'Ha a páratartalom a felső pont fölött van.', [
            NO('"Automatika"'), NO('"Erzekelo_ok"'), BX('CMP_GT', { IN1: '"Paratartalom"', IN2: '"Para_felso"' }), CO('S', '"Szellozes"'),
          ]),
          net('Szellőzés ki', 'Ha a páratartalom az alsó pont alá ment – vagy nincs automatika, vagy érzékelőhiba.', [
            PAR([BX('CMP_LT', { IN1: '"Paratartalom"', IN2: '"Para_also"' })], [NC('"Automatika"')], [NC('"Erzekelo_ok"')]), CO('R', '"Szellozes"'),
          ]),
          net('Hibajelzés', '', [NC('"Erzekelo_ok"'), CO('=', '"Hiba_LED"')]),
        ], ['"Homerseklet"', '"Paratartalom"', '"Erzekelo_allapot"', '"Alapjel_hom"', '"Alapjel_para"', '"Futes"', '"Szellozes"']);
        const d = p.device;
        d.cpu = 'taltos-c6c'; d.pins = T.catalogPins(T.catalogPlc('taltos-c6c'));   // Táltos C6C: GPIO6/7 az RS485-é
        d.retainM = 30;                                                   // MB0..MB29: az alapjelek megmaradnak
        d.modbus = T.modbusDefaults(d.profile);                           // RS485-port: TX 6, RX 7, 9600 8N1, DE nélkül
        // az érzékelő terepi eszközként, a hálózati nézetben a PLC RS485-portjára kötve (mint a TIA-ban a GSD-s eszköz)
        const sol = T.toSolution(p); delete sol.converted;
        const plc = sol.devices[0];
        plc.device.netPos = { x: 30, y: 24 };
        const fd = T.createFieldDevice(sol, T.BUILTIN_TDD[0], 'Szoba_erzekelo');
        Object.assign(fd, { master: plc.id, iAddr: '%IW20', statusAddr: '%IB40', pos: { x: 40, y: 300 } });
        sol.devices.push(fd);
        return sol;
      },
    },
    {
      id: 'eszkozblokkok', space: 'sim', name: 'Klímavezérlők a saját funkcióblokkjukkal',
      desc: 'Fűtés-, párásítás- és szellőztetésvezérlő Etherneten, az eszközleírójukkal érkező FB-kkel vezérelve.',
      make: () => {
        const sol = T.createSolution('Klimavezerlok'), plc = T.createPlc(T.SIM_CPU, 'PLC_1');
        sol.space = 'sim'; sol.devices.push(plc);
        const sn = T.addSubnet(sol); plc.device.netIf.subnet = sn.id; plc.device.netPos = { x: 40, y: 24 };
        const sw = T.createSwitch(sol, 'sw5'); sw.subnet = sn.id; sw.pos = { x: 420, y: 24 }; sol.devices.push(sw);
        const devs = ['taltos-sim-futes', 'taltos-sim-para', 'taltos-sim-szell'].map((id, i) => {
          const d = T.createFieldDevice(sol, T.findTdd(sol, id));
          Object.assign(d, { conn: 'eth', ip: T.SIM_DEVS[id].ip, master: plc.id, pos: { x: 40 + i * 260, y: 300 } });
          sol.devices.push(d); T.assignFieldAddrs(sol, plc, d);
          return d;
        });
        const nm = [['Futes', 'Fűtés'], ['Para', 'Párásítás'], ['Szell', 'Szellőztetés']];
        const tag = (name, type, addr, comment) => plc.tags.push({ name, type, addr, comment });
        const calls = devs.map((d, i) => {
          const [k, t] = nm[i], fb = T.addLibBlock(plc, T.findTdd(sol, d.tdd), T.findTdd(sol, d.tdd).blocks[0].name).block, m = 200 + i * 20;
          plc.blocks.push({ id: T.newId(), type: 'DB', name: fb.name + '_DB', number: i + 1, instanceOf: fb.name });
          tag(k + '_Enged', 'Bool', `%I0.${i}`, t + ' engedélyezése');
          tag(k + '_Alapjel', 'Real', `%MD${m}`, t + ' alapjele [%]');
          tag(k + '_Teljesitmeny', 'Real', `%MD${m + 4}`, 'Pillanatnyi teljesítmény [' + T.SIM_DEVS[d.tdd].unit + ']');
          tag(k + '_Allapot', 'Word', `%MW${m + 8}`, '16#7002 = nincs hiba');
          tag(k + '_Uzem', 'Bool', `%Q0.${i}`, t + ' működik');
          tag(k + '_Hiba', 'Bool', `%Q1.${i}`, t + ' hibajelzése');
          return net(t, `Az FB a hardverazonosítóval találja meg az eszközt. A DB${i + 1} az FB példánya.`, [{ t: 'B', k: 'CALL', dt: '', block: fb.name, inst: fb.name + '_DB',
            pins: { LADDR: `"${T.hwConstName(d)}"`, Enged: `"${k}_Enged"`, Alapjel: `"${k}_Alapjel"`, Uzem: `"${k}_Uzem"`, Teljesitmeny: `"${k}_Teljesitmeny"`, Hiba: `"${k}_Hiba"`, Allapot: `"${k}_Allapot"` } }]);
        });
        plc.blocks[0].networks = [net('Alapjelek az első ciklusban', 'Induláskor 50 %, 40 % és 25 %. A megfigyelőtáblából átírhatók.', [
          NC('"Alapjel_beirva"'), ...[['Futes', '50.0'], ['Para', '40.0'], ['Szell', '25.0']].map(([k, v]) => BX('MOVE', { IN: v, OUT1: `"${k}_Alapjel"` }, { dt: 'Real' })), CO('S', '"Alapjel_beirva"')])].concat(calls);
        tag('Alapjel_beirva', 'Bool', '%M260.0', 'Az induló alapjelek már bekerültek');
        plc.watch = [{ name: 'Klima', rows: nm.flatMap(([k]) => ['Enged', 'Alapjel', 'Teljesitmeny', 'Allapot'].map((x) => ({ op: `"${k}_${x}"`, fmt: x === 'Allapot' ? 'HEX' : 'DEC', modify: '' }))) }];
        return sol;
      },
    },
    {
      // a kommunikációs leírás (docs/Eszkozkommunikacio_kezikonyv.md) 5. fejezetének megoldása – a kettő maradjon egyforma
      id: 'sajat-fb', space: 'sim', name: 'Fűtésvezérlő saját FB-vel',
      desc: 'A SIM-F regisztertáblájából megírt, saját funkcióblokk RS485-ön – a kommunikációs leírás gyakorlata.',
      make: () => {
        const sol = T.createSolution('Sajat_FB'), plc = T.createPlc(T.SIM_CPU, 'PLC_1'), v = (name, type, comment, x) => Object.assign({ name, type, comment }, x);
        sol.space = 'sim'; sol.devices.push(plc); plc.device.netPos = { x: 40, y: 24 };
        const d = T.createFieldDevice(sol, T.findTdd(sol, 'taltos-sim-futes'));
        Object.assign(d, { master: plc.id, pos: { x: 40, y: 300 } }); sol.devices.push(d); T.assignFieldAddrs(sol, plc, d);
        const zero = (b) => BX('CMP_EQ', { IN1: b, IN2: '0' }, { dt: 'Word' }), mov = (a, b, dt) => BX('MOVE', { IN: a, OUT1: b }, { dt });
        plc.blocks.push({ id: T.newId(), type: 'FB', name: 'Sajat_Futes', number: 1, lang: 'LAD', title: 'SIM-F fűtésvezérlő, saját blokk',
          comment: 'A kommunikációs leírás regisztertáblája alapján. Minden ciklusban hívd meg, eszközönként saját példánnyal.',
          iface: {
            Input: [v('LADDR', 'HW_IO', 'Melyik eszköz (hardverazonosító)'), v('Start', 'Bool', '1 = fűtés'), v('Watt', 'Int', 'Kívánt teljesítmény [W]')],
            Output: [v('Uzem', 'Bool', 'Az eszköz dolgozik'), v('Hiba', 'Bool', 'Bármilyen hiba'), v('HibaKod', 'Word', 'A hibás adatcsere kódja'), v('Teljesitmeny', 'Int', 'Pillanatnyi teljesítmény [W]')],
            InOut: [],
            Static: [v('Be', 'Struct', 'Bemeneti adat (4 bájt)', { members: ['Kesz', 'Uzem', 'Engedely', 'Hiba', 'Idotullepes'].map((n, i) => v(n, 'Bool', `Állapotszó, ${i}. bit`)).concat([v('Teljesitmeny', 'Int', '1. regiszter [W]')]) }),
              v('Ki', 'Struct', 'Kimeneti adat (2 bájt)', { members: [v('Alapjel', 'Int', 'Teljesítmény-alapjel [W]')] }),
              v('RetBe', 'Word', 'Az olvasás eredménye'), v('RetKi', 'Word', 'Az írás eredménye'), v('KommRendben', 'Bool', 'Az olvasás sikerült')],
            Temp: [],
          },
          networks: [
            net('Bemeneti adatok olvasása', '', [BX('DPRD_DAT', { LADDR: '#LADDR', RET_VAL: '#RetBe', RECORD: '#Be' })]),
            net('Sikerült az olvasás?', '', [zero('#RetBe'), CO('=', '#KommRendben')]),
            net('Alapállapot', 'Ha a következő hálózat feltételei nem teljesülnek, 0 megy ki.', [mov('0', '#Ki.Alapjel', 'Int'), mov('0', '#Teljesitmeny', 'Int')]),
            net('Alapjel', 'A határolás miatt negatív szám soha nem jut el az eszközhöz.', [NO('#Start'), NO('#KommRendben'), NO('#Be.Kesz'), BX('LIMIT', { MN: '0', IN: '#Watt', MX: '3000', OUT: '#Ki.Alapjel' }, { dt: 'Int' })]),
            net('Kimeneti adatok írása', 'Feltétel nélkül: a leállító 0-t is el kell küldeni.', [BX('DPWR_DAT', { LADDR: '#LADDR', RECORD: '#Ki', RET_VAL: '#RetKi' })]),
            net('Üzem', '', [NO('#KommRendben'), NO('#Be.Uzem'), CO('=', '#Uzem')]),
            net('Pillanatnyi teljesítmény', '', [NO('#KommRendben'), mov('#Be.Teljesitmeny', '#Teljesitmeny', 'Int')]),
            net('Hibajelzés', 'Olvasási hiba, az eszköz saját hibája vagy írási hiba.', [PAR([NC('#KommRendben')], [NO('#Be.Hiba')], [BX('CMP_NE', { IN1: '#RetKi', IN2: '0' }, { dt: 'Word' })]), CO('=', '#Hiba')]),
            net('Hibakód: olvasás', '', [mov('#RetBe', '#HibaKod', 'Word')]),
            net('Hibakód: írás', 'Csak akkor, ha az olvasás rendben volt.', [zero('#RetBe'), mov('#RetKi', '#HibaKod', 'Word')]),
          ] });
        plc.blocks.push({ id: T.newId(), type: 'DB', name: 'Sajat_Futes_DB', number: 1, instanceOf: 'Sajat_Futes' });
        const pins = { LADDR: `"${T.hwConstName(d)}"` };
        for (const [pin, type, addr, comment] of [['Start', 'Bool', '%I0.0', 'Fűtés indítása'], ['Watt', 'Int', '%MW200', 'Kívánt teljesítmény [W]'], ['Uzem', 'Bool', '%Q0.0', 'A fűtés működik'], ['Hiba', 'Bool', '%Q0.1', 'Hibajelzés'], ['HibaKod', 'Word', '%MW202', '0 = nincs hiba'], ['Teljesitmeny', 'Int', '%MW204', 'Pillanatnyi teljesítmény [W]']]) {
          plc.tags.push({ name: 'Futes_' + pin, type, addr, comment }); pins[pin] = `"Futes_${pin}"`;
        }
        plc.tags.push({ name: 'Alapjel_beirva', type: 'Bool', addr: '%M210.0', comment: 'Az induló alapjel már bekerült' });
        plc.blocks[0].networks = [net('Induló alapjel', '1500 W, a megfigyelőtáblából átírható.', [NC('"Alapjel_beirva"'), mov('1500', '"Futes_Watt"', 'Int'), CO('S', '"Alapjel_beirva"')]),
          net('Fűtés a saját blokkal', '', [{ t: 'B', k: 'CALL', dt: '', block: 'Sajat_Futes', inst: 'Sajat_Futes_DB', pins }])];
        plc.watch = [{ name: 'Futes', rows: ['Start', 'Watt', 'Teljesitmeny', 'Uzem', 'Hiba', 'HibaKod'].map((x) => ({ op: `"Futes_${x}"`, fmt: x === 'HibaKod' ? 'HEX' : 'DEC', modify: '' })) }];
        return sol;
      },
    },
  ];
  for (const e of EXAMPLES) {
    const orig = e.make;
    e.make = () => {
      const p = orig();
      const plc = p.devices ? p.devices.find((x) => x.type === 'plc') : p;
      // példánynevek kitöltése, ha üresek
      let n = 0;
      for (const nw of plc.blocks[0].networks) T.walk(nw.root, (el) => { if (el.t === 'B' && T.BOX[el.k] && T.BOX[el.k].inst && !el.inst) el.inst = T.BOX[el.k].instPrefix + (n++) + (T.BOX[el.k].instPrefix.endsWith('_') ? 'DB' : ''); });
      return p;
    };
  }
  root.TPLC_EXAMPLES = EXAMPLES;
})(typeof self !== 'undefined' ? self : this);
