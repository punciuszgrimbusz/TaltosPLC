# Eszközpaletta és bővítők a nyers lapokon (Studio 0.26.0): felvétel ajánlott lábakra, lábütközés, ETH-port, eltávolítás, CPU-lista.
# Futtatás: node tools/build.js && python3 tests/ui_ext.py [képek_mappája]
import sys, os
from playwright.sync_api import sync_playwright

root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
os.makedirs(out, exist_ok=True)
fails = []; errors = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 1300})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; const d = S.project && S.project.device; ' + js + ' }')
    pg.goto('file://' + os.path.join(root, 'dist', 'TaltosPLC.html')); pg.wait_for_timeout(400)
    load = lambda k: (pg.evaluate("(k) => { const T = window.TPLC, s = T.createSolution('B'); s.devices.push(T.createPlc(k, 'PLC_1')); window.TaltosStudio.S.dirty = false; window.TaltosStudio.loadProject(s, ''); }", k), pg.wait_for_timeout(300),
                      pg.click('#tree .ti:has-text("Eszközkonfiguráció")'), pg.wait_for_timeout(300))
    load('taltos-c6c')
    ok(pg.locator('#ext-card').count() == 0, 'kész PLC-n (C6C) nincs Bővítők kártya')
    off = pg.locator('#cpu-sel option:disabled').evaluate_all('(l) => l.map((e) => e.value).join()')
    ok(off == 'taltos-c6,taltos-s3,taltos-s3c,taltos-s3ec', 'CPU típusa: a tervezettek nem választhatók (' + off + ')')
    load('esp32c6-supermini')
    ok(pg.locator('[data-extadd]').count() == 5 and pg.locator('.ext').count() == 0, 'nyers lapon öt felvehető bővítő')
    # RS485: az ajánlott lábakon bemenet van
    pg.click('[data-extadd=rs485]'); pg.wait_for_timeout(200)
    t = pg.locator('#ext-clash').inner_text(); ok('GPIO6' in t and '%I0.7' in t, 'felvétel előtt felsorolja, mi kerül ki')
    pg.click('.modal .btn:has-text("Mégse")'); pg.wait_for_timeout(200); ok(S('return d.pins.length') == 16 and not S('return !!(d.modbus && d.modbus.enabled)'), 'Mégse: semmi sem változik')
    pg.click('[data-extadd=rs485]'); pg.wait_for_timeout(200); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok(S('return d.modbus.enabled && d.pins.length === 14') and pg.locator('[data-ext=rs485]').count() == 1, 'RS485 felvéve, két bemenet kikerült')
    # Ethernet
    pg.click('[data-extadd=eth]'); pg.wait_for_timeout(200); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok(S('return JSON.stringify(d.w5500)') == '{"sclk":14,"miso":0,"mosi":17,"cs":21}' and pg.locator('[data-ext=eth] .ext-plan').count() == 1, 'Ethernet felvéve, látszik, hogy a C6-on csak a szimulátorban él')
    pg.click('[data-extadd=ai]'); pg.wait_for_timeout(300); pg.click('[data-extadd=io]'); pg.wait_for_timeout(300)
    ok(S('return S.compiled.errors.length') == 0 and S('return d.pins.filter(T.isMcp).length') == 16, 'analóg modul és I/O-bővítő felvéve, nincs fordítási hiba')
    ok(pg.locator('.mcp-ch').count() == 16 and 'ETH CS' in pg.locator('.board').inner_text(), 'a csatornák a táblázatban, a buszlábak a lap rajzán')
    pg.locator('#ext-card').screenshot(path=f'{out}/ext_01_card.png'); pg.screenshot(path=f'{out}/ext_02_full.png')
    pg.locator('[data-mcplay]').select_option('dq'); pg.wait_for_timeout(300); ok(S('return d.pins.filter((p) => T.isMcp(p) && p.kind === "DO").length') == 16, 'kiosztás: 16 kimenet')
    pg.locator('[data-eth=cs]').select_option('22'); pg.wait_for_timeout(300); ok('I2C' in pg.locator('#ext-card .cat-warn').inner_text(), 'ütköző láb: hibaüzenet a kártyán')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(300); ok(S('return d.w5500.cs') == 21, 'visszavonható')
    # ETH-port a hálózati nézetben, a bemenetpanelen az I/O-bővítő
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    ok(pg.locator('.nv-port.eth:not(.none)').count() == 1, 'az ETH-port köthető')
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    pg.locator('[data-extdel=io]').click(); pg.wait_for_timeout(300); pg.locator('[data-extdel=eth]').click(); pg.wait_for_timeout(300)
    ok(S('return !d.w5500 && !d.pins.some(T.isMcp) && T.extsOf(d).map((x) => x.t).join()') == 'rs485,ai', 'eltávolítás: marad az RS485 és az analóg modul')
    # váltás C6C-re ugyanazon a lapon
    pg.click('[data-extadd=eth]'); pg.wait_for_timeout(300)
    if pg.locator('.modal').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    pg.select_option('#cpu-sel', 'taltos-c6c'); pg.wait_for_timeout(300)
    ok(S('return d.cpu === "taltos-c6c" && !d.w5500') and pg.locator('#ext-card').count() == 0, 'C6C-re váltva a nyers lap Ethernet-bővítője kikerül')
    for k in ('esp32c3-supermini', 'esp32s3-devkit', 'esp32-devkit'):
        load(k)
        for t in ('rs485', 'eth', 'ai', 'io', 'pfail'):
            pg.click(f'[data-extadd={t}]'); pg.wait_for_timeout(200)
            if pg.locator('.modal').count(): pg.click('.modal .btn.pri'); pg.wait_for_timeout(200)
        ok(S('return S.compiled.errors.length') == 0 and pg.locator('.ext').count() == 5, k + ': mind az öt bővítő együtt is hibátlan')
        s3 = k != 'esp32c3-supermini'
        ok((pg.locator('[data-ext=eth] .ext-plan').count() == 0) == s3 and S('return !!S.compiled.eth') == s3, k + (': az Ethernet a valódi lapon is él' if s3 else ': az Ethernet csak a szimulátorban'))
        if k == 'esp32s3-devkit':
            pg.locator('[data-nif=medium]').select_option('eth'); pg.wait_for_timeout(300)
            ok(S('return S.compiled.eth.primary') and 'ezen a porton' in pg.locator('[data-ext=eth]').inner_text(), 'TáltosNet-interfész az Ethernet-portra téve')
            pg.screenshot(path=f'{out}/ext_03_s3.png')
    ok(not errors, 'nincs JavaScript-hiba ' + '; '.join(errors))
    b.close()
print('HIBA: ' + '; '.join(fails) if fails else 'Bővítők: rendben')
sys.exit(1 if fails else 0)
