# Eszközök közti kommunikáció (Studio 0.6.0): két PLC összekötése a hálózati nézetben (WiFi ↔ WiFi = TáltosNet, RS485 ↔ RS485 =
# TáltosBus), a slave átadási területei az Eszközkonfigurációban, a master PLC-változói, PUT/GET-kapcsolat + GET/PUT utasítás,
# és a két szimulált PLC közötti adatcsere a szimulátorban.
# Futtatás: python3 tests/ui_comm.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os, json
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)
errors = []
def center(loc):
    b = loc.bounding_box(); return b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
def drag(pg, a, b):
    x1, y1 = center(a); pg.mouse.move(x1, y1); pg.mouse.down()
    x2, y2 = center(b)
    pg.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, steps=5); pg.mouse.move(x2, y2, steps=5); pg.mouse.up()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1600, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate("""() => { const T = window.TPLC; const sol = T.createSolution('Komm'); const a = T.createPlc('taltos-c6c', 'PLC_1'), b = T.createPlc('taltos-c6c', 'PLC_2');
      a.device.netPos = { x: 40, y: 30 }; b.device.netPos = { x: 460, y: 30 }; sol.devices.push(a, b); window.TaltosStudio.loadProject(sol, ''); }""")
    pg.wait_for_timeout(300)
    ids = S('return T.plcsOf(S.sol).map((p) => p.id)')
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    # WiFi ↔ WiFi: a húzás kezdete (PLC_1) a master
    drag(pg, pg.locator(f'[data-port="plcnet:{ids[0]}"]'), pg.locator(f'[data-port="plcnet:{ids[1]}"]'))
    pg.wait_for_timeout(400)
    L = S('return T.plcsOf(S.sol)[1].device.mbLink')
    ok(L['master'] == ids[0] and L['conn'] == 'wifi', 'PLC_2 slave-ként PLC_1-hez kötve, TáltosNet ' + json.dumps(L))
    ok(L['iAddr'] == '%IW20' and L['qAddr'] == '%QW10' and L['statusAddr'] == '%IB40', 'master-címek: IW20 / QW10 / IB40')
    srv = S('return T.mbServerOf(T.plcsOf(S.sol)[1].device)')
    ok(srv['tcp'] and len(srv['areas']) == 2, 'a slave-en bekapcsolt a TáltosNet-szerver, két alap átadási terület')
    tags = S('return T.plcsOf(S.sol)[0].tags.map((t) => t.name + "@" + t.addr)')
    ok('PLC_2_Kiad@%ID20' in tags and 'PLC_2_Fogad@%QD10' in tags and 'PLC_2_Allapot@%IB40' in tags, 'PLC-változók a masterben: ' + json.dumps(tags))
    ok(pg.locator('.nv-wires .nv-subnet').count() == 1 and pg.locator('.nv-wires .nv-drop.g.wifi').count() == 2, 'egy alhálózat, a két WiFi-port szaggatott leágazással')
    pg.click('[data-nvmode="conn"]'); pg.wait_for_timeout(300)
    ok(pg.locator('.nv-wires .nv-conn').count() == 1 and 'TáltosNet · PLC_1 → PLC_2' in pg.locator('.nv-wires').inner_html(), 'Kapcsolatok nézet: a PLC–PLC kapcsolat narancs vonala')
    pg.screenshot(path=os.path.join(out, 'comm_conn.png'))
    pg.click('[data-nvmode="net"]'); pg.wait_for_timeout(200)
    ok(pg.locator('#nv-link-areas tbody tr').count() == 2, 'a kapcsolat tulajdonságai: két terület')
    pg.screenshot(path=f'{out}/comm_01_net.png')
    # a slave Eszközkonfigurációja: átadási terület hozzáadása → a master címei és változói követik
    pg.evaluate(f"() => window.TaltosStudio.activatePlc('{ids[1]}', true)"); pg.wait_for_timeout(200)
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    ok(pg.locator('#comm-card').count() == 1 and pg.locator('#srv-tcp').is_checked(), 'Ipari kommunikáció: TáltosNet-szerver bejelölve')
    ok(pg.locator('#srv-linked').count() == 1, 'látszik, hogy a PLC slave-ként kötve')
    pg.click('#srv-add'); pg.wait_for_timeout(300)
    pg.locator('#srv-areas tbody tr').nth(2).locator('.srv-addr').fill('%MW130'); pg.locator('#srv-areas tbody tr').nth(2).locator('.srv-addr').press('Enter'); pg.wait_for_timeout(300)
    ok(pg.locator('#srv-areas tbody tr').count() == 3, 'harmadik terület felvéve')
    pg.check('#srv-pg'); pg.wait_for_timeout(300)
    ok(pg.locator('#comm-card .cat-warn').count() >= 1, 'PUT/GET engedélyezésekor biztonsági figyelmeztetés')
    pg.locator('#comm-card').scroll_into_view_if_needed()
    pg.screenshot(path=f'{out}/comm_02_server.png', full_page=True)
    ok(S('return S.compiled && S.compiled.ok'), 'a slave fordítása rendben: ' + json.dumps(S('return S.compiled && S.compiled.errors.map((e) => e.msg)')))
    # PLC_1: PUT/GET-kapcsolat a táblában, GET utasítás a programban
    pg.evaluate(f"() => window.TaltosStudio.activatePlc('{ids[0]}', true)"); pg.wait_for_timeout(200)
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    pg.click('#pg-add'); pg.wait_for_timeout(300)
    c = S('return S.project.device.conns[0]')
    ok(c and c['id'] == 256 and c['partner'] == ids[1] and c['conn'] == 'wifi', 'PUT/GET-kapcsolat: ID 256 (W#16#100) → PLC_2 (TáltosNet) ' + json.dumps(c))
    pg.evaluate("""() => { const st = window.TaltosStudio, T = window.TPLC; st.mutate(() => {
      st.S.project.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '%M0.0' }, { t: 'B', k: 'GET', inst: 'G1', pins: { ID: 'W#16#100', ADDR_1: 'P#M120.0 BYTE 2', RD_1: 'P#M50.0 BYTE 2', STATUS: '%MW60' } }, { t: 'O', k: '=', op: '%M0.1' }]),
        T.newNetwork([{ t: 'B', k: 'MOVE', dt: 'DWord', pins: { IN: '16#BEEF0000', OUT1: '"PLC_2_Fogad"' } }])]; }); st.renderAll(); }""")
    pg.wait_for_timeout(300)
    ok(S('return S.compiled && S.compiled.ok && S.compiled.minFirmware === "0.9.0"'), 'a master fordítása rendben, firmware 0.9.0 (GET/PUT a TIA V20 szerint): ' + json.dumps(S('return S.compiled && S.compiled.errors.map((e) => e.msg)')))
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    ok(pg.locator('#editor .box:has-text("GET")').count() >= 1 or 'GET' in pg.locator('#editor').inner_text(), 'GET doboz a szerkesztőben')
    pg.screenshot(path=f'{out}/comm_03_get.png')
    # szimulátor: mindkét PLC letöltése RUN-ba
    for i in (1, 0):
        pg.evaluate(f"() => window.TaltosStudio.activatePlc('{ids[i]}', true)"); pg.wait_for_timeout(200)
        pg.keyboard.press('Control+l'); pg.wait_for_timeout(400)
        if pg.locator('.modal .btn.pri').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(S('return T.plcsOf(S.sol).every((p) => S.sims[p.id] && S.sims[p.id].vm && S.sims[p.id].state === "RUN")'), 'mindkét szimulátor RUN')
    S(f'const v = S.sims["{ids[1]}"].vm; const a = T.parseAddress(T.mbServerOf(T.plcsOf(S.sol)[1].device).areas[0].addr); v.mem[2][a.offset] = 0x12; v.mem[2][a.offset + 3] = 0x34; v.mem[2][120] = 0xCA; v.mem[2][121] = 0xFE; return 1')
    pg.wait_for_timeout(600)
    r = S(f'const m = S.sims["{ids[0]}"].vm.mem; return {{ i: Array.from(m[0].slice(20, 24)), st: m[0][40] }}')
    ok(r['i'][0] == 0x12 and r['i'][3] == 0x34 and r['st'] == 0, 'a slave kiadott területe a master %ID20-ában, állapot 0: ' + json.dumps(r))
    w = S(f'const v = S.sims["{ids[1]}"].vm; const a = T.parseAddress(T.mbServerOf(T.plcsOf(S.sol)[1].device).areas[1].addr); return Array.from(v.mem[2].slice(a.offset, a.offset + 2))')
    ok(w == [0xBE, 0xEF], 'a master %QD10-e (16#BEEF0000) a slave fogadott területén: ' + json.dumps(w))
    S(f'S.sims["{ids[0]}"].vm.mem[2][0] |= 1; return 1'); pg.wait_for_timeout(400)
    g = S(f'const m = S.sims["{ids[0]}"].vm.mem[2]; return {{ d: [m[50], m[51]], st: m[60] << 8 | m[61] }}')
    ok(g['d'] == [0xCA, 0xFE] and g['st'] == 0, 'GET a szimulátorban: PLC_2 %MW120 → PLC_1 %MW50 ' + json.dumps(g))
    # RS485-re váltás a kapcsolat tulajdonságaiban
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    pg.locator('[data-lksel]').first.dispatch_event('pointerdown'); pg.wait_for_timeout(300)
    pg.select_option('select[data-lkp="conn"]', 'rtu'); pg.wait_for_timeout(400)
    for _ in range(3):
        if pg.locator('.modal .btn.pri').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    L = S('return T.plcsOf(S.sol)[1].device.mbLink')
    ok(L['conn'] == 'rtu' and S('return T.mbServerOf(T.plcsOf(S.sol)[1].device).rtu'), 'átváltva TáltosBus-ra (RS485), a slave TáltosBus-eszköz')
    ok(pg.locator('.nv-wires .nv-bus2').count() >= 1, 'a két PLC a master RS485-buszán')
    pg.screenshot(path=f'{out}/comm_04_bus.png')
    pg.keyboard.press('Delete'); pg.wait_for_timeout(300)
    ok(not S('return T.plcsOf(S.sol)[1].device.mbLink.master'), 'Delete: a kapcsolat bontva')
    ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
    b.close()
print('\nKommunikáció UI-teszt: ' + ('minden rendben.' if not fails else f'{len(fails)} HIBA'))
sys.exit(1 if fails else 0)
