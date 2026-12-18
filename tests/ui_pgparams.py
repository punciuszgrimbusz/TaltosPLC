# GET / PUT blokkparaméterei (Studio 0.10.3): a kapcsolat (ID) és a távoli / helyi terület megadása mezőkben, a P#-mutatót a
# Studio rakja össze (a kézi beírás a lábakon megmarad). Megnyitás: Tulajdonságok → „Kapcsolat és területek…” és jobb klikk a dobozon.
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
      c.device.mbServer = Object.assign(T.mbServerOf(c.device), { tcp: true, putget: true });
      a.device.conns = [{ id: 1, name: 'PLC_C6C', conn: 'wifi', partner: c.id, host: '', ip: '', unit: 1 }];
      a.tags.push({ name: 'Para', type: 'Real', addr: '%MD100', comment: '' });
      a.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '%M0.0' }, { t: 'B', k: 'GET', inst: 'G1', pins: { ID: '1', ADDR_1: 'P#DB1.DBX0.0 BYTE 4', RD_1: 'P#M50.0 BYTE 4' } }]),
        T.newNetwork([{ t: 'C', k: 'NO', op: '%M0.1' }, { t: 'B', k: 'PUT', inst: 'P1', pins: { ID: '1', ADDR_1: '%MW200', SD_1: '%MW20' } }])];
      sol.devices.push(a, c); window.TaltosStudio.loadProject(sol, ''); }""")
    pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(300)
    gid = S('return S.project.blocks[0].networks[0].root.items[1].id')
    pg.locator(f'#editor [data-id="{gid}"]').first.click(); pg.wait_for_timeout(200)
    pg.click('#insp .tabs2 button:has-text("Tulajdonságok")'); pg.wait_for_timeout(200)
    ok(pg.locator('#pgp-open').count() == 1, 'a GET tulajdonságai között ott a „Kapcsolat és területek…” gomb')
    pg.click('#pgp-open'); pg.wait_for_timeout(300)
    ok(pg.locator('.modal .pgp').count() == 1, 'megnyílt a blokkparaméterek ablaka')
    ok(pg.locator('#pgp-r-area').input_value() == 'DB' and pg.locator('#pgp-r-db').input_value() == '1' and pg.locator('#pgp-r-n').input_value() == '4', 'a meglévő mutató a mezőkben (DB1, 4 bájt)')
    ok('PLC_C6C' in pg.locator('#pgp-id').inner_text() and 'A partner: PLC_C6C' in pg.locator('#pgp-partner').inner_text(), 'a kapcsolat a partner nevével')
    ok(pg.locator('#pgp-l-mode').input_value() == 'ptr', 'a helyi oldal P#-mutatóként jelenik meg')
    pg.fill('#pgp-r-db', '2'); pg.select_option('#pgp-r-unit', 'REAL'); pg.fill('#pgp-r-n', '1'); pg.wait_for_timeout(100)
    ok(pg.locator('#pgp-r-ptr').inner_text() == 'P#DB2.DBX0.0 REAL 1', 'a mutató élőben: ' + pg.locator('#pgp-r-ptr').inner_text())
    ok('eltér' not in pg.locator('#pgp-check').inner_text(), 'a hossz egyezik (4 = 4 bájt)')
    pg.select_option('#pgp-r-unit', 'INT'); pg.fill('#pgp-r-n', '1'); pg.wait_for_timeout(100)
    ok('eltér' in pg.locator('#pgp-check').inner_text(), 'eltérő hossznál figyelmeztet')
    pg.select_option('#pgp-r-unit', 'REAL')
    pg.select_option('#pgp-l-mode', 'var'); pg.wait_for_timeout(100)
    pg.fill('#pgp-l-var', '"Para"'); pg.wait_for_timeout(100)
    pg.screenshot(path=f'{out}/pgparams_get.png')
    pg.locator('.modal .mh').click()
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    pins = S('return S.project.blocks[0].networks[0].root.items[1].pins')
    ok(pins['ADDR_1'] == 'P#DB2.DBX0.0 REAL 1' and pins['RD_1'] == '"Para"' and pins['ID'] == '1', 'OK után a lábakon: ' + json.dumps(pins))
    # PUT: jobb klikk a dobozon; távolról csak M/DB
    pid = S('return S.project.blocks[0].networks[1].root.items[1].id')
    pg.locator(f'#editor [data-id="{pid}"]').first.click(button='right'); pg.wait_for_timeout(200)
    pg.click('.ctxmenu button:has-text("Kapcsolat és területek")'); pg.wait_for_timeout(300)
    opts = pg.eval_on_selector_all('#pgp-r-area option', 'o => o.map((x) => x.value)')
    ok(opts == ['DB', 'M'], 'PUT: a távoli terület csak DB vagy M: ' + json.dumps(opts))
    ok(pg.locator('#pgp-r-area').input_value() == 'M' and pg.locator('#pgp-r-off').input_value() == '200' and pg.locator('#pgp-r-unit').input_value() == 'WORD', 'egyszerű cím (%MW200) a mezőkben')
    ok(pg.locator('#pgp-l-mode').input_value() == 'var' and pg.locator('#pgp-l-var').input_value() == '%MW20', 'a helyi operandus változóként')
    pg.screenshot(path=f'{out}/pgparams_put.png')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    pins = S('return S.project.blocks[0].networks[1].root.items[1].pins')
    ok(pins['ADDR_1'] == 'P#M200.0 WORD 1' and pins['SD_1'] == '%MW20', 'PUT lábai: ' + json.dumps(pins))
    ok(S('return S.compiled && S.compiled.ok'), 'a fordítás rendben: ' + json.dumps(S('return S.compiled && S.compiled.errors.map((e) => e.msg)')))
    # Mégse: nem változik
    pg.locator(f'#editor [data-id="{pid}"]').first.click(button='right'); pg.wait_for_timeout(200)
    pg.click('.ctxmenu button:has-text("Kapcsolat és területek")'); pg.wait_for_timeout(200)
    pg.fill('#pgp-r-off', '300'); pg.click('.modal .btn:has-text("Mégse")'); pg.wait_for_timeout(200)
    ok(S('return S.project.blocks[0].networks[1].root.items[1].pins.ADDR_1') == 'P#M200.0 WORD 1', 'Mégse: a lábak változatlanok')
    ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
    b.close()
print('\nGET/PUT blokkparaméterek UI-teszt: ' + ('minden rendben.' if not fails else f'{len(fails)} HIBA'))
sys.exit(1 if fails else 0)
