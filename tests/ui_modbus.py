# Modbus RTU master az eszközkonfigurációban: bekapcsolás (lábak felszabadítása), XY-MD02 sablon (tétel + PLC-változók),
# hibás tétel jelölése, szimulátor (kézzel állítható Modbus-érték), mentés/visszatöltés.
# Futtatás: python3 tests/ui_modbus.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os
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
    pg = b.new_page(viewport={'width': 1500, 'height': 1100})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate("() => window.TaltosStudio.loadProject(window.TPLC.createProject(), '')"); pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    ok(pg.locator('#modbus-card').count() == 1 and not pg.locator('#mb-on').is_checked(), 'Modbus-kártya látszik, alapból kikapcsolva')
    n0 = S('return S.project.device.pins.length')
    pg.click('#mb-on'); pg.wait_for_timeout(250)
    ok(pg.locator('.modal').count() == 1 and 'Táltos C6C' in pg.locator('.modal').inner_text(), 'a Táltos C6-on felajánlja a C6C-t (RS485)')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok(S('return S.project.device.cpu') == 'taltos-c6c', 'CPU: Táltos C6C')
    ok(pg.locator('.modal').count() == 1 and 'GPIO6' in pg.locator('.modal').inner_text(), 'bekapcsoláskor felajánlja a GPIO6/7 felszabadítását')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok(S('return S.project.device.modbus.enabled') and S('return S.project.device.pins.length') == n0 - 2, 'a %I0.6 / %I0.7 sor törölve, Modbus bekapcsolva')
    ok(S('return S.project.device.pins.some((p) => +p.gpio === 21 && p.kind === "DI")'), 'a GPIO21 bemenet megmaradt (nincs DE láb)')
    ok(pg.locator('#mb-de').input_value() == '', 'DE: nincs – automatikus irányváltású modul')
    pg.click('#mb-add-xy'); pg.wait_for_timeout(300)
    it = S('return S.project.device.modbus.items[0]')
    ok(it['fc'] == 4 and it['reg'] == 1 and it['qty'] == 2 and it['addr'] == '%IW20' and it['status'] == '%IB40', 'XY-MD02 tétel: 04, reg 1, 2 db → %IW20, állapot %IB40')
    ok(S('return ["Homerseklet_1", "Paratartalom_1", "Modbus_Allapot_1"].every((n) => S.project.tags.some((t) => t.name === n))'), 'PLC-változók felvéve')
    pg.click('#mb-add-xy'); pg.wait_for_timeout(300)
    it2 = S('return S.project.device.modbus.items[1]')
    ok(it2['slave'] == 2 and it2['addr'] == '%IW24' and it2['status'] == '%IB41', 'második érzékelő: slave 2, %IW24, %IB41')
    ok(S('return S.compiled.ok') and S('return S.compiled.minFirmware') == '0.3.9', 'fordítás rendben, firmware 0.3.9 kell')
    # hibás tétel: átfedés
    pg.click('#mb-add'); pg.wait_for_timeout(250)
    S('S.project.device.modbus.items[2].addr = "%IW22"; window.TaltosStudio.recompile && window.TaltosStudio.recompile();')
    pg.locator('#mb-items tbody tr').nth(2).locator('input').nth(3).fill('%IW22'); pg.locator('#mb-items tbody tr').nth(2).locator('input').nth(3).press('Tab'); pg.wait_for_timeout(300)
    ok('bad' in (pg.locator('#mb-items tbody tr').nth(2).get_attribute('class') or ''), 'átfedő tétel pirossal jelölve')
    pg.locator('#mb-items tbody tr').nth(2).locator('button.del').click(); pg.wait_for_timeout(250)
    ok(S('return S.compiled.ok'), 'törlés után újra rendben')
    pg.locator('#modbus-card').scroll_into_view_if_needed()
    pg.screenshot(path=f'{out}/mb_01_config.png', full_page=True)
    # szimulátor: letöltés, kézzel állított érték
    pg.click('#tree .ti:has-text("Main")'); pg.wait_for_timeout(200)
    pg.evaluate("() => window.TaltosStudio.simDownload ? window.TaltosStudio.simDownload() : null"); pg.wait_for_timeout(200)
    if not S('return !!S.sim.vm'):
        pg.keyboard.press('Control+l'); pg.wait_for_timeout(500)
        if pg.locator('.modal .btn.pri').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(500)
    pg.click('.cards-tabs button:has-text("Online eszközök")'); pg.wait_for_timeout(300)
    inp = pg.locator('input.mb-sim[data-mbv="%IW20"]')
    ok(inp.count() == 1, 'szimulátorban állítható Modbus-érték (%IW20)')
    if inp.count() and S('return !!S.sim.vm'):
        inp.fill('235'); inp.press('Enter'); pg.wait_for_timeout(200)
        ok(S('const m = S.sim.vm.mem[0]; return (m[20] << 8 | m[21])') == 235, 'a szimulált érték a %IW20-ba került')
    pg.screenshot(path=f'{out}/mb_02_sim.png')
    # mentés / visszatöltés
    txt = pg.evaluate('() => window.TaltosStudio.serialize ? window.TaltosStudio.serialize() : JSON.stringify(window.TaltosStudio.S.sol)')
    ok('"modbus"' in txt and '"Homerseklet_1"' in txt, 'a projektfájlban benne van a Modbus-beállítás')
    b.close()
ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
print('\nModbus UI: ' + ('minden rendben.' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
