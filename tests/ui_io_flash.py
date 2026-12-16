# Táltos IO-N: firmware feltöltése az Arduinóra (STK500) és beállítás / I/O-próba USB-n, a Studióból – ál-Arduinóval
# (tests/avr_fake.js: bootloader + Modbus-válaszok) és álfirmware-csomaggal (manifest.json + .hex).
# Futtatás: python3 tests/ui_io_flash.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os, json, hashlib
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))
url = 'file://' + os.path.abspath(os.path.join(here, '..', 'dist', 'TaltosPLC.html'))
fails, errors = [], []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)
# kis tesztfirmware (Intel HEX)
data = bytes(((i * 37 + 11) & 0xFF) for i in range(3000))
lines = []
for o in range(0, len(data), 16):
    ch = data[o:o + 16]; b = [len(ch), o >> 8, o & 0xFF, 0] + list(ch); b.append((-sum(b)) & 0xFF)
    lines.append(':' + ''.join('%02X' % x for x in b))
hexs = '\r\n'.join(lines + [':00000001FF']) + '\r\n'
man = { 'name': 'TaltosPLC Runtime', 'version': '0.5.0', 'boards': {}, 'avr': {
    'uno': { 'name': 'Táltos IO-N – Arduino Uno', 'file': 'TaltosIO-N_uno.hex', 'size': len(hexs), 'md5': hashlib.md5(hexs.encode()).hexdigest(), 'version': '1.1' },
    'nano': { 'name': 'Táltos IO-N – Arduino Nano', 'file': 'TaltosIO-N_nano.hex', 'size': len(hexs), 'md5': hashlib.md5(hexs.encode()).hexdigest(), 'version': '1.1' } } }
fake = open(os.path.join(here, 'avr_fake.js')).read()
INIT = fake + """
window.__board = new FakeBoard({ bootBaud: 57600, fwBaud: 9600, bootMs: 400 });
window.__port = new FakePort(window.__board);
Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => window.__port, getPorts: async () => [window.__port], addEventListener() {} }, configurable: true });
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.route('**/firmware/manifest.json', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(man)))
    pg.route('**/firmware/TaltosIO-N_*.hex', lambda r: r.fulfill(status=200, content_type='text/plain', body=hexs))
    pg.goto(url); pg.wait_for_timeout(300)
    pg.add_script_tag(content=INIT)   # az avrflash.js már betöltve (window.TPLC_AVR)
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.evaluate("""() => { const T = window.TPLC, st = window.TaltosStudio; const sol = T.createSolution('IO'); const plc = T.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
      const d = T.createFieldDevice(sol, T.BUILTIN_TDD.find((x) => x.id === 'taltos-io-n')); d.master = plc.id; d.slave = 3; sol.devices.push(d); T.assignFieldAddrs(sol, plc, d);
      st.loadProject(sol, ''); }"""); pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    pg.click('.nv-fd'); pg.wait_for_timeout(300)
    ok(pg.locator('#nv-io-fw').count() == 1 and pg.locator('#nv-io-setup').count() == 1, 'az IO-N tulajdonságaiban ott a feltöltés és a beállítás gombja')
    # feltöltés (Nano, régi bootloader → 57600-on sikerül)
    pg.click('#nv-io-fw'); pg.wait_for_timeout(500)
    ok('D0' in pg.locator('.modal .io-warn').inner_text(), 'figyelmeztet a D0 kihúzására')
    ok('Uno 1.1' in pg.locator('.modal').inner_text(), 'a csomagban lévő firmware-ek látszanak')
    pg.select_option('#io-fw-board', 'nano')
    ok(pg.locator('#io-fw-slave').input_value() == '3' and pg.locator('#io-fw-cfg').is_checked(), 'a feltöltő ablakban a projekt szerinti cím (3) az alap')
    pg.fill('#io-fw-slave', '7')
    pg.click('#io-fw-go')
    pg.wait_for_function("() => /Siker|HIBA/.test(document.querySelector('#io-fw-log').textContent)", timeout=30000)
    logtxt = pg.locator('#io-fw-log').inner_text()
    ok('Siker' in logtxt and 'régi bootloader' in logtxt, 'Nano: 115200 nem megy → 57600-on (régi bootloader) feltöltve')
    ok(S('return Array.from(window.__board.flash.slice(0, 3000)).every((x, i) => x === ((i * 37 + 11) & 255))'), 'a firmware bájtra pontosan a lapon')
    ok(S('return window.__board.regs.slave') == 7 and 'cím 7' in logtxt, 'feltöltés után a 7-es cím beírva a modulba')
    ok(S("return S.sol.devices.find((d) => d.type === 'mbdev').slave") == 7, 'a projektben is 7 lett a cím')
    pg.locator('.modal').screenshot(path=f'{out}/iofw_01_flash.png')
    # beállítás és I/O-próba
    pg.click('.modal button:has-text("Beállítás és I/O-próba")'); pg.wait_for_timeout(300)
    pg.click('#io-conn')
    pg.wait_for_function("() => /Táltos IO-N –/.test(document.querySelector('#io-info').textContent)", timeout=20000)
    ok('Uno' in pg.locator('#io-info').inner_text() and 'cím 7' in pg.locator('#io-info').inner_text(), 'kapcsolódott, a modul adatai: ' + pg.locator('#io-info').inner_text())
    ok(pg.locator('#io-slave').input_value() == '7', 'a beállító ablakban a feltöltéskor adott cím (7) az alap')
    pg.fill('#io-slave', '3')
    pg.click('#io-write')
    pg.wait_for_function("() => window.__board.regs.slave === 3", timeout=5000)
    ok(S('return window.__board.regs.slave') == 3, 'a cím beírva a modulba (EEPROM)')
    pg.click('#io-livebtn'); pg.wait_for_timeout(900)
    ok(pg.locator('#io-live .io-lamp.on').count() == 2, 'élő próba: DI0 és DI2 világít (DI = 5)')
    pg.locator('#io-live input[data-dq="1"]').check(); pg.wait_for_timeout(800)
    ok(S('return window.__board.dq') == 2, 'DQ1 bekapcsolva a modulon')
    ok('AI0 = 1234' in pg.locator('#io-live').inner_text(), 'analóg érték látszik')
    pg.locator('.modal').screenshot(path=f'{out}/iofw_02_setup.png')
    pg.click('#io-close'); pg.wait_for_timeout(800)
    ok(S('return window.__board.dq') == 0, 'bezáráskor a kimenetek 0')
    ok(pg.locator('.modal').count() == 0, 'ablak bezárva')
    ok(pg.locator('.browser-warn').count() == 0, 'Chrome-ban nincs böngésző-figyelmeztetés')
    # Firefox: a Web Serial ott hiányos (Arduino-feltöltés nem megy) → figyelmeztetés az USB-s ablakokban és kapcsolódás előtt
    ff = b.new_page(viewport={'width': 1500, 'height': 1000}, user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:151.0) Gecko/20100101 Firefox/151.0')
    ff.on('pageerror', lambda e: errors.append(str(e)))
    ff.route('**/firmware/manifest.json', lambda r: r.fulfill(status=200, content_type='application/json', body=json.dumps(man)))
    ff.goto(url); ff.wait_for_timeout(300); ff.add_script_tag(content=INIT)
    ff.evaluate("""() => { const T = window.TPLC, st = window.TaltosStudio; const sol = T.createSolution('IO'); const plc = T.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
      const d = T.createFieldDevice(sol, T.BUILTIN_TDD.find((x) => x.id === 'taltos-io-n')); d.master = plc.id; sol.devices.push(d); T.assignFieldAddrs(sol, plc, d);
      st.loadProject(sol, ''); }"""); ff.wait_for_timeout(300)
    ff.click('#tree .ti:has-text("Eszközök és hálózatok")'); ff.wait_for_timeout(300)
    ff.click('.nv-fd'); ff.wait_for_timeout(300)
    ff.click('#nv-io-fw'); ff.wait_for_timeout(400)
    wt = ff.locator('.modal .browser-warn').inner_text() if ff.locator('.modal .browser-warn').count() else ''
    ok('Firefox 151' in wt and 'Chrome' in wt and 'Edge' in wt, 'Firefoxban a feltöltő ablak Chrome-ot/Edge-et ajánl')
    ff.locator('.modal').screenshot(path=f'{out}/iofw_03_firefox.png')
    ff.click('.modal button:has-text("Bezárás")'); ff.wait_for_timeout(300)
    ff.keyboard.press('Control+k')
    ff.wait_for_timeout(400)
    ok(ff.locator('.modal:has-text("Chrome vagy Edge ajánlott")').count() == 1, 'Firefoxban a PLC-kapcsolódás előtt is figyelmeztet')
    ff.click('.modal button:has-text("Mégse")'); ff.wait_for_timeout(300)
    ok(ff.locator('.modal').count() == 0 and not ff.evaluate('() => !!window.TaltosStudio.S.link'), 'Mégse: nem kapcsolódik')
    if fails or errors: print('HIBÁK:', fails, errors); sys.exit(1)
    print('\nTáltos IO-N feltöltés/beállítás UI: minden rendben.')
