# GET / PUT konfigurációja (Studio 0.10.3, TIA-szerűen 0.10.5-től): Kapcsolati paraméterek (partner, hálózat, ID 256-tól =
# W#16#100, a kapcsolat a kapcsolattáblába kerül) és Blokkparaméterek (kezdőcím + hossz → P#-mutató, helyi változó, kimenetek).
# A rajzon: a távoli ADDR_1 nem a saját változók közül oldódik fel (nincs piros hullám), a nem kötelező kimenet üresen „...”.
# Kapcsolatok nézet: a PUT/GET-kapcsolat narancs vonala.
# Futtatás: python3 tests/ui_pgparams.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 950})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate("""() => { const T = window.TPLC; const sol = T.createSolution('PG'); const a = T.createPlc('taltos-s3', 'PLC_S3'), c = T.createPlc('taltos-c6c', 'PLC_C6C');
      a.device.netIf = Object.assign(T.netIfOf(a.device), { ipMode: 'project', ip: '192.168.0.20', mask: '255.255.255.0' });
      c.device.netIf = Object.assign(T.netIfOf(c.device), { ipMode: 'project', ip: '192.168.0.10', mask: '255.255.255.0' });
      a.tags.push({ name: 'Para', type: 'Real', addr: '%MD100', comment: '' }, { name: 'Allapot', type: 'Word', addr: '%MW104', comment: '' });
      a.blocks.push({ id: 'dbl', type: 'DB', number: 2, name: 'Helyi', optimized: true, vars: [{ name: 'x', type: 'Real', start: '' }] });
      a.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '%M0.0' }, { t: 'B', k: 'GET', inst: 'G1', pins: { ADDR_1: '%DB2.DBD0', RD_1: '"Helyi".x' } }]),
        T.newNetwork([{ t: 'C', k: 'NO', op: '%M0.1' }, { t: 'B', k: 'PUT', inst: 'P1', pins: { ADDR_1: '%MW200', SD_1: '%MW20' } }])];
      sol.devices.push(a, c); window.TaltosStudio.loadProject(sol, ''); }""")
    pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    gid = S('return S.project.blocks[0].networks[0].root.items[1].id')
    # rajz: a távoli cím nem helyi operandus, a nem kötelező kimenetek nem hibák
    addr = pg.locator(f'#editor [data-op="{gid}|pin:ADDR_1"]')
    ok('op-remote' in (addr.get_attribute('class') or '') and 'Helyi' not in addr.text_content(), 'ADDR_1 (%DB2.DBD0): a partner címe, nem a helyi DB2 – nincs piros hullám: ' + (addr.get_attribute('class') or ''))
    busy = pg.locator(f'#editor [data-op="{gid}|pin:BUSY"]')
    ok('op-opt' in (busy.get_attribute('class') or '') and busy.locator('.op-name').text_content().strip() == '...', 'üres BUSY: „...”, nem piros <??.?>')
    ok('op-missing' in (pg.locator(f'#editor [data-op="{gid}|pin:ID"]').get_attribute('class') or ''), 'a kötelező ID üresen továbbra is hiányjel')
    pg.screenshot(path=f'{out}/pgparams_editor.png')
    # RD_1: ugyanaz a lenyíló változólista, mint a többi lábnál (0.10.6); ADDR_1 (partner címe): nincs helyi lista
    pg.locator(f'#editor [data-op="{gid}|pin:RD_1"]').click(); pg.wait_for_timeout(250)
    ok(pg.locator('.op-dd').count() == 1, 'RD_1 szerkesztésekor van lenyíló gomb')
    pg.locator('.op-dd').dispatch_event('mousedown'); pg.wait_for_timeout(200)
    ok(pg.locator('.op-suggest .sg-head:has-text("Helyi")').count() == 1, 'kitöltött mezőnél a lista az adatblokk belsejét mutatja')
    pg.keyboard.press('Control+a'); pg.keyboard.press('Backspace'); pg.wait_for_timeout(200)
    ok(pg.locator('.op-suggest .sg-item:has-text("Para")').count() >= 1 and pg.locator('.op-suggest .sg-item.folder[data-folder="Helyi"]').count() == 1, 'a listában a PLC-változók és az adatblokkok')
    pg.locator('.op-suggest .sg-item:has-text("Para")').first.click(); pg.wait_for_timeout(250)
    ok(S('return S.project.blocks[0].networks[0].root.items[1].pins.RD_1') == '"Para"', 'a listából választott változó az RD_1-en: ' + str(S('return S.project.blocks[0].networks[0].root.items[1].pins.RD_1')))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    pg.locator(f'#editor [data-op="{gid}|pin:ADDR_1"]').click(); pg.wait_for_timeout(250)
    ok(pg.locator('.op-dd').count() == 0 and pg.locator('.op-suggest:visible').count() == 0, 'ADDR_1-nél nincs helyi változólista (a partner címe)')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
    S('S.project.blocks[0].networks[0].root.items[1].pins.RD_1 = \'"Helyi".x\'; window.TaltosStudio.renderEditor && window.TaltosStudio.renderEditor()')
    # konfiguráció: a doboz ikonjáról
    pg.locator(f'#editor [data-pgcfg="{gid}"]').click(); pg.wait_for_timeout(300)
    ok(pg.locator('.modal .pgp').count() == 1 and pg.locator('#pgp-tab-conn.on').count() == 1, 'az ikonra megnyílik a konfiguráció, a Kapcsolati paraméterek fülön')
    ok(pg.locator('#pgp-conn').input_value() == 'new' and pg.locator('#pgp-idnum').input_value() == '256' and pg.locator('#pgp-idhex').inner_text() == 'W#16#100', 'új kapcsolat, ID 256 = W#16#100')
    ok('PLC_C6C' in pg.locator('#pgp-partner').evaluate('s => s.options[s.selectedIndex].text'), 'a partner alapból a projekt másik PLC-je')
    ok(pg.locator('#pgp-p-ad').inner_text().strip() == '192.168.0.10' and pg.locator('#pgp-l-ad').inner_text().strip() == '192.168.0.20', 'a címek a projektből')
    ok('nincs engedélyezve a PUT/GET' in pg.locator('#pgp-conn-msgs').inner_text(), 'figyelmeztet: a partneren nincs PUT/GET-engedély')
    pg.screenshot(path=f'{out}/pgparams_conn.png')
    pg.click('#pgp-tab-blk'); pg.wait_for_timeout(200)
    ok(pg.locator('#pgp-r-start').input_value() == 'DB2.DBX0.0' and pg.locator('#pgp-r-unit').input_value() == 'DWORD', 'a meglévő távoli cím a mezőkben (DB2.DBX0.0, 1 DWORD)')
    pg.fill('#pgp-r-start', 'DB1.DBX4.0'); pg.select_option('#pgp-r-unit', 'REAL'); pg.fill('#pgp-r-n', '1'); pg.wait_for_timeout(100)
    ok(pg.locator('#pgp-r-ptr').inner_text() == 'P#DB1.DBX4.0 REAL 1', 'a mutató élőben: ' + pg.locator('#pgp-r-ptr').inner_text())
    ok('Real, 4 bájt' in pg.locator('#pgp-l-msg').inner_text() and pg.locator('#pgp-l-n').is_disabled(), 'a helyi változó hossza a típusából (Real, 4 bájt), a Hossz mező tiltva')
    ok('Rendben' in pg.locator('#pgp-check').inner_text(), 'a hossz egyezik')
    pg.fill('#pgp-r-start', 'DB1.DBX4.3'); pg.wait_for_timeout(100)
    ok('bájthatáron' in pg.locator('#pgp-r-msg').inner_text(), 'bitre nem kezdődhet')
    pg.fill('#pgp-r-start', 'DB1.DBX4.0'); pg.fill('#pgp-r-n', '2'); pg.wait_for_timeout(100)
    ok('eltér' in pg.locator('#pgp-check').inner_text(), 'eltérő hossznál figyelmeztet')
    pg.fill('#pgp-r-n', '1')
    pg.fill('#pgp-o-status', '"Allapot"'); pg.wait_for_timeout(100)
    pg.screenshot(path=f'{out}/pgparams_get.png')
    pg.locator('.modal .mh').click()
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    pins = S('return S.project.blocks[0].networks[0].root.items[1].pins')
    ok(pins['ADDR_1'] == 'P#DB1.DBX4.0 REAL 1' and pins['RD_1'] == '"Helyi".x' and pins['ID'] == 'W#16#100' and pins['STATUS'] == '"Allapot"', 'OK után a lábakon: ' + json.dumps(pins))
    c = S('return S.project.device.conns')
    ok(len(c) == 1 and c[0]['id'] == 256 and c[0]['conn'] == 'wifi' and c[0]['partner'], 'a kapcsolat a kapcsolattáblába került: ' + json.dumps(c))
    # PUT: jobb klikk → Blokkparaméterek; a meglévő kapcsolat előre kiválasztva; távolról csak M/DB
    pid = S('return S.project.blocks[0].networks[1].root.items[1].id')
    pg.locator(f'#editor [data-id="{pid}"]').first.click(button='right'); pg.wait_for_timeout(200)
    pg.click('.ctxmenu button:has-text("Blokkparaméterek")'); pg.wait_for_timeout(300)
    ok(pg.locator('#pgp-tab-blk.on').count() == 1, 'a Blokkparaméterek fülön nyílik')
    ok(pg.locator('#pgp-r-start').input_value() == 'M200.0' and pg.locator('#pgp-r-unit').input_value() == 'WORD', 'egyszerű cím (%MW200) a mezőkben: M200.0, WORD')
    pg.fill('#pgp-r-start', 'I0.0'); pg.wait_for_timeout(100)
    ok('DB, M' in pg.locator('#pgp-r-msg').inner_text(), 'PUT: bemenetre nem írhat')
    pg.fill('#pgp-r-start', 'M200.0')
    ok(pg.locator('#pgp-l-start').input_value() == '%MW20', 'a helyi operandus változóként')
    pg.fill('#pgp-l-start', 'M20.0'); pg.select_option('#pgp-l-unit', 'WORD'); pg.fill('#pgp-l-n', '1'); pg.wait_for_timeout(100)
    ok(not pg.locator('#pgp-l-n').is_disabled() and pg.locator('#pgp-l-ptr').inner_text() == 'P#M20.0 WORD 1', 'helyi kezdőcímnél a hossz megadható: ' + pg.locator('#pgp-l-ptr').inner_text())
    pg.click('#pgp-tab-conn'); pg.wait_for_timeout(100)
    ok(pg.locator('#pgp-conn').input_value() == 'c256', 'üres ID-nél a meglévő kapcsolatot ajánlja')
    pg.screenshot(path=f'{out}/pgparams_put.png')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    pins = S('return S.project.blocks[0].networks[1].root.items[1].pins')
    ok(pins['ADDR_1'] == 'P#M200.0 WORD 1' and pins['SD_1'] == 'P#M20.0 WORD 1' and pins['ID'] == 'W#16#100', 'PUT lábai: ' + json.dumps(pins))
    ok(S('return S.project.device.conns.length') == 1, 'ugyanazt a kapcsolatot használja (nem lett új)')
    ok(S('return S.compiled && S.compiled.ok'), 'a fordítás rendben: ' + json.dumps(S('return S.compiled && S.compiled.errors.map((e) => e.msg)')))
    # ID módosítása a kapcsolati paramétereknél: minden GET/PUT követi
    pg.locator(f'#editor [data-pgcfg="{pid}"]').click(); pg.wait_for_timeout(300)
    pg.click('#pgp-tab-conn'); pg.fill('#pgp-idnum', '257'); pg.wait_for_timeout(100)
    ok('még 1 GET/PUT' in pg.locator('#pgp-conn-msgs').inner_text(), 'jelzi, hogy más utasítás is használja')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(S('return S.project.blocks[0].networks.map((n) => n.root.items[1].pins.ID).join()') == 'W#16#101,W#16#101' and S('return S.project.device.conns[0].id') == 257, 'az új ID mindkét dobozon és a táblában')
    # Mégse: nem változik
    pg.locator(f'#editor [data-pgcfg="{pid}"]').click(); pg.wait_for_timeout(300)
    pg.click('#pgp-tab-blk'); pg.fill('#pgp-r-start', 'M300.0'); pg.click('.modal .btn:has-text("Mégse")'); pg.wait_for_timeout(200)
    ok(S('return S.project.blocks[0].networks[1].root.items[1].pins.ADDR_1') == 'P#M200.0 WORD 1', 'Mégse: a lábak változatlanok')
    # a partner: PUT/GET-engedély a Védelem és biztonság részben (szerver-mód nélkül is)
    pg.evaluate("() => window.TaltosStudio.activatePlc(window.TPLC.plcsOf(window.TaltosStudio.S.sol)[1].id, true)"); pg.wait_for_timeout(200)
    pg.click('#tree .ti:has-text("Eszközkonfiguráció") >> nth=1'); pg.wait_for_timeout(300)
    ok(pg.locator('#prot-conn').count() == 1 and pg.locator('#srv-pg').is_visible() and not pg.locator('#srv-tcp').is_checked(), 'a partneren a PUT/GET-engedély külön látszik, a szerver bekapcsolása nélkül')
    pg.check('#srv-pg'); pg.wait_for_timeout(300)
    ok(S('return T.mbServerOf(S.project.device).putget') and S('return S.compiled && S.compiled.ok'), 'engedélyezve, a partner fordítása rendben')
    # Kapcsolatok nézet
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    pg.click('[data-nvmode="conn"]'); pg.wait_for_timeout(300)
    ok('PUT/GET · Kapcsolat_1 (ID W#16#101) · PLC_S3 → PLC_C6C' in pg.locator('.nv-wires').inner_html(), 'Kapcsolatok nézet: a PUT/GET-kapcsolat vonala')
    pg.locator('.nv-hit[data-wk="pgc"]').first.dispatch_event('pointerdown'); pg.wait_for_timeout(300)
    ok(pg.locator('#nv-pgc-tab').count() == 1 and 'engedélyezve' in pg.locator('#nv-pgc-tab').inner_text(), 'a kapcsolat tulajdonságai')
    pg.screenshot(path=f'{out}/pgparams_connview.png')
    ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
    b.close()
print('\nGET/PUT konfiguráció UI-teszt: ' + ('minden rendben.' if not fails else f'{len(fails)} HIBA'))
sys.exit(1 if fails else 0)
