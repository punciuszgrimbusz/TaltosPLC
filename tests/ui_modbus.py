# Modbus RTU master az eszközkonfigurációban: bekapcsolás (lábak felszabadítása), busz-beállítások, nincs eszköz-felvétel
# (az a hálózati nézetben van), régi kézi tételek átalakítása hálózati eszközzé, szimulátor (kézzel állítható Modbus-érték), mentés/visszatöltés.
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
    pg.evaluate("() => window.TaltosStudio.loadProject(((p) => { p.device.cpu = 'taltos-c6'; return p; })(window.TPLC.createProject()), '')"); pg.wait_for_timeout(300)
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
    # 0.5.6: a busz beállításai a PLC-nél maradnak, terepi eszközt csak az Eszközök és hálózatok nézetben lehet felvenni
    ok(pg.locator('#mb-add-xy').count() == 0 and pg.locator('#mb-add').count() == 0, 'az eszközkonfigurációban nincs eszköz-felvétel gomb')
    ok(pg.locator('#mb-baud').count() == 1 and pg.locator('#mb-tx').count() == 1, 'a busz beállításai (lábak, sebesség) itt maradtak')
    ok(pg.locator('#mb-open-net').count() == 1 and pg.locator('#mb-items').count() == 0, 'útmutató az Eszközök és hálózatok nézethez, nincs tételtáblázat')
    pg.select_option('#mb-baud', '19200'); pg.wait_for_timeout(250)
    ok(S('return S.project.device.modbus.baud') == 19200, 'sebesség állítható')
    pg.select_option('#mb-baud', '9600'); pg.wait_for_timeout(250)
    # régi projekt kézi XY-MD02 tételekkel → átalakítás hálózati eszközzé
    S("""const d = S.project.device;
      d.modbus.items = [{ slave: 1, fc: 4, reg: 1, qty: 2, addr: '%IW20', status: '%IB40', periodMs: 1000, comment: '' },
                        { slave: 2, fc: 4, reg: 1, qty: 2, addr: '%IW24', status: '%IB41', periodMs: 1000, comment: '' }];
      S.project.tags.push({ name: 'Homerseklet_1', type: 'Int', addr: '%IW20', comment: '' });
      window.TaltosStudio.renderAll();""")
    pg.wait_for_timeout(300)
    ok(pg.locator('#mb-legacy').count() == 1 and pg.locator('#mb-items tbody tr').count() == 2, 'régi kézi tételek látszanak, figyelmeztetéssel')
    pg.locator('#modbus-card').scroll_into_view_if_needed()
    pg.screenshot(path=f'{out}/mb_00_legacy.png', full_page=True)
    pg.click('#mb-convert'); pg.wait_for_timeout(400)
    devs = S('return S.sol.devices.filter((x) => x.type === "mbdev").map((x) => ({ m: x.master === S.project.id, s: x.slave, i: x.iAddr, st: x.statusAddr, f: x.statusFix }))')
    ok(len(devs) == 2 and devs[0]['m'] and devs[0]['i'] == '%IW20' and devs[0]['st'] == '%IB40' and devs[1]['s'] == 2 and devs[1]['i'] == '%IW24' and devs[0]['f'], 'két XY-MD02 hálózati eszköz, a régi címekkel (fix)')
    ok(S('return S.project.device.modbus.items.length') == 0 and pg.locator('#mb-items').count() == 0, 'a kézi tételek eltűntek')
    ok(S('return S.project.tags.some((t) => t.name === "Homerseklet_1")'), 'a régi PLC-változó megmaradt')
    ok(S('return S.compiled.ok') and S('return S.compiled.minFirmware') == '0.3.9', 'fordítás rendben, firmware 0.3.9 kell')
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
    ok('"modbus"' in txt and '"mbdev"' in txt, 'a projektfájlban benne van a busz és a terepi eszközök')
    b.close()
ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
print('\nModbus UI: ' + ('minden rendben.' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
