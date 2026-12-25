# A PUT/GET kézikönyv (docs/PUT_GET_kezikonyv.md) képei: a kézikönyv mintaprojektje a Studióban, szimulátorral.
# Futtatás: node tools/build.js && python3 tools/docshots_putget.py [kimeneti_mappa]   (alap: docs/img/putget)
import sys, os
from playwright.sync_api import sync_playwright

root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(root, 'docs', 'img', 'putget')
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.join(root, 'dist', 'TaltosPLC.html')
PROJ = """() => { const T = window.TPLC; const sol = T.createSolution('PUT_GET_pelda');
  const k = T.createPlc('taltos-c6c', 'PLC_C6C'), s = T.createPlc('esp32s3-devkit', 'PLC_S3');
  sol.subnets = [{ id: 'sn1', name: 'TaltosNet_1' }];
  k.device.netIf = Object.assign(T.netIfOf(k.device), { ipMode: 'project', ip: '192.168.0.10', mask: '255.255.255.0', subnet: 'sn1' }); k.device.host = 'plc-c6c';
  s.device.netIf = Object.assign(T.netIfOf(s.device), { ipMode: 'project', ip: '192.168.0.20', mask: '255.255.255.0', subnet: 'sn1' }); s.device.host = 'plc-s3';
  for (const p of [k, s]) { p.device.clockMem = { enabled: true, byte: 0 }; T.setSysTagsOf(p, 'clk', 0); }
  // partner: PUT/GET-engedély, Adatok DB (szabványos elérés), számláló + távoli gomb → lámpa
  s.device.mbServer = Object.assign(T.mbServerOf(s.device), { putget: true });
  s.blocks.push({ id: 'sdb', type: 'DB', number: 1, name: 'Adatok', optimized: false, vars: [{ name: 'Szamlalo', type: 'Int', start: '0' }, { name: 'Homerseklet', type: 'Int', start: '215' }] });
  s.tags.push({ name: 'Tavoli_gomb', type: 'Bool', addr: '%M200.0', comment: 'ezt írja a PLC_C6C (PUT)' }, { name: 'Lampa', type: 'Bool', addr: '%Q0.0', comment: '' });
  s.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'P', op: '"Clock_1Hz"' }, { t: 'B', k: 'ADD', dt: 'Int', pins: { IN1: '"Adatok".Szamlalo', IN2: '1', OUT: '"Adatok".Szamlalo' } }]),
    T.newNetwork([{ t: 'C', k: 'NO', op: '"Tavoli_gomb"' }, { t: 'O', k: '=', op: '"Lampa"' }])];
  // kliens: kapcsolat W#16#100 a PLC_S3-hoz, S3_adatok DB, GET + PUT
  k.device.conns = [{ id: 256, name: 'Kapcsolat_1', conn: 'wifi', partner: s.id, host: '', ip: '', unit: 1 }];
  k.blocks.push({ id: 'kdb', type: 'DB', number: 1, name: 'S3_adatok', optimized: false, vars: [{ name: 'Szamlalo', type: 'Int', start: '0' }, { name: 'Homerseklet', type: 'Int', start: '0' }] });
  k.tags.push({ name: 'Gomb', type: 'Bool', addr: '%I0.0', comment: 'nyomógomb' }, { name: 'Kuldes', type: 'Byte', addr: '%MB20', comment: 'ezt a bájtot küldi a PUT' },
    { name: 'Kuldes_gomb', type: 'Bool', addr: '%M20.0', comment: '' }, { name: 'GET_hiba', type: 'Bool', addr: '%M30.0', comment: '' }, { name: 'PUT_hiba', type: 'Bool', addr: '%M30.1', comment: '' },
    { name: 'GET_kesz', type: 'Bool', addr: '%M30.2', comment: '' },
    { name: 'GET_status', type: 'Word', addr: '%MW32', comment: '' }, { name: 'PUT_status', type: 'Word', addr: '%MW34', comment: '' },
    { name: 'GET_hibakod', type: 'Word', addr: '%MW36', comment: 'az utolsó hibakód' }, { name: 'PUT_hibakod', type: 'Word', addr: '%MW38', comment: 'az utolsó hibakód' });
  k.blocks[0].networks = [
    T.newNetwork([{ t: 'C', k: 'NO', op: '"Clock_1Hz"' }, { t: 'B', k: 'GET', inst: 'GET_DB', pins: { ID: 'W#16#100', ADDR_1: 'P#DB1.DBX0.0 BYTE 4', RD_1: 'P#DB1.DBX0.0 BYTE 4', ERROR: '"GET_hiba"', STATUS: '"GET_status"' } }, { t: 'O', k: 'S', op: '"GET_kesz"' }]),
    T.newNetwork([{ t: 'C', k: 'NO', op: '"Gomb"' }, { t: 'O', k: '=', op: '"Kuldes_gomb"' }]),
    T.newNetwork([{ t: 'C', k: 'NO', op: '"Clock_10Hz"' }, { t: 'B', k: 'PUT', inst: 'PUT_DB', pins: { ID: 'W#16#100', ADDR_1: 'P#M200.0 BYTE 1', SD_1: '"Kuldes"', ERROR: '"PUT_hiba"', STATUS: '"PUT_status"' } }]),
    T.newNetwork([{ t: 'C', k: 'NO', op: '"GET_hiba"' }, { t: 'B', k: 'MOVE', dt: 'Word', pins: { IN: '"GET_status"', OUT1: '"GET_hibakod"' } }]),
    T.newNetwork([{ t: 'C', k: 'NO', op: '"PUT_hiba"' }, { t: 'B', k: 'MOVE', dt: 'Word', pins: { IN: '"PUT_status"', OUT1: '"PUT_hibakod"' } }])];
  k.blocks[0].networks[0].title = 'GET: a PLC_S3 „Adatok” DB-jének 4 bájtja másodpercenként'; k.blocks[0].networks[2].title = 'PUT: a „Kuldes” bájt a PLC_S3 %MB200-ába';
  k.device.netPos = { x: 40, y: 30 }; s.device.netPos = { x: 330, y: 30 };
  sol.devices.push(k, s); window.TaltosStudio.loadProject(sol, ''); }"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    shot = lambda name, **kw: pg.screenshot(path=os.path.join(out, name), **kw)
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate(PROJ); pg.wait_for_timeout(400)
    ids = S('return T.plcsOf(S.sol).map((p) => p.id)')
    act = lambda i: (pg.evaluate(f"() => window.TaltosStudio.activatePlc('{ids[i]}', true)"), pg.wait_for_timeout(250))
    tree = lambda i, txt: (pg.locator(f'#tree .ti:has-text("{txt}")').nth(i).click(), pg.wait_for_timeout(350))
    # 02: a partner védelmi beállítása
    act(1); tree(1, 'Eszközkonfiguráció')
    pg.locator('#prot-conn').scroll_into_view_if_needed(); pg.evaluate("() => { const e = document.querySelector('#prot-conn'); e.scrollIntoView({ block: 'center' }); }"); pg.wait_for_timeout(200)
    shot('02_partner_putget.png')
    # 04: a kliens programja
    act(0); tree(0, 'Main'); shot('04_program.png')
    gid = S('return S.project.blocks[0].networks[0].root.items[1].id')
    # 03 + 08: a GET konfigurációja
    pg.locator(f'#editor [data-pgcfg="{gid}"]').click(); pg.wait_for_timeout(300)
    pg.click('#pgp-tab-conn'); pg.wait_for_timeout(150); shot('03_kapcsolat.png')
    pg.click('#pgp-tab-blk'); pg.wait_for_timeout(150); shot('08_blokkparameterek.png')
    pg.click('.modal .btn:has-text("Mégse")'); pg.wait_for_timeout(200)
    # 09: Kapcsolatok nézet
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    pg.click('[data-nvmode="conn"]'); pg.wait_for_timeout(300)
    pg.locator('.nv-hit[data-wk="pgc"]').first.dispatch_event('pointerdown'); pg.wait_for_timeout(300)
    shot('09_kapcsolatok_nezet.png')
    pg.click('[data-nvmode="net"]'); pg.wait_for_timeout(300)
    S('S.netSel = null; return 1'); pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    shot('05_halozat.png')
    # szimulátor: mindkettő letöltése, RUN
    for i in (1, 0):
        act(i); pg.keyboard.press('Control+l'); pg.wait_for_timeout(500)
        for _ in range(2):
            if pg.locator('.modal .btn.pri').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    S(f'S.sims["{ids[0]}"].vm.mem[0][0] |= 1; return 1')   # a kliens Gomb (%I0.0) = 1
    pg.wait_for_timeout(3500)
    act(0); tree(0, 'Main'); pg.keyboard.press('Control+m'); pg.wait_for_timeout(1500); shot('06_megfigyeles.png')
    pg.keyboard.press('Control+m'); pg.wait_for_timeout(200)
    act(1); tree(1, 'Main'); pg.keyboard.press('Control+m'); pg.wait_for_timeout(1500); shot('07_partner_megfigyeles.png')
    print('kész:', out, S('return T.plcsOf(S.sol).map((p) => p.device.name + ":" + (S.sims[p.id] && S.sims[p.id].state)).join(", ")'))
    b.close()
