# A Studio két tere (0.22.0): térválasztó induláskor, Gyakorlótér (csak szimulátor, szimulált eszközökkel) és PLC-tér (valódi
# eszközök, szimulátor és letöltés), régi projektek, átvitel a két tér között, terenkénti „legutóbbi munka”
# Futtatás: python3 tests/ui_spaces.py [kimeneti_mappa]   (előtte: node tools/build.js)
import sys, os
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
url = 'file://' + os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'dist', 'TaltosPLC.html'))
fails, errors = [], []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1500, 'height': 950}, device_scale_factor=2)
    pg.set_default_timeout(8000)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S, T = window.TPLC, st = window.TaltosStudio; ' + js + ' }')
    menu = lambda name: (pg.click(f'#menubar .menu > button:has-text("{name}")'), pg.inner_text('#menubar .menu.open .drop'))[1]
    def pick(name, item): menu(name); pg.click(f'#menubar .menu.open .drop button:has-text("{item}")'); pg.wait_for_timeout(250)
    esc = lambda: (pg.keyboard.press('Escape'), pg.mouse.click(700, 500), pg.wait_for_timeout(100))
    cats = lambda: S('return [...document.querySelectorAll(".cat-it")].map((e) => e.dataset.cat)')
    fict = lambda ks: [k for k in ks if k == 'taltos-sim' or k.startswith('sw:') or k.startswith('tdd:taltos-sim-')]
    pg.goto(url); pg.wait_for_timeout(400)

    # --- térválasztó ---
    ok(pg.locator('.sp-card').count() == 2 and pg.locator('#st-new').count() == 0, 'induláskor csak a térválasztó látszik')
    pg.screenshot(path=f'{out}/spaces_valaszto.png')

    # --- Gyakorlótér ---
    pg.click('#space-sim'); ok(pg.inner_text('#st-space') == 'Gyakorlótér' and pg.locator('#st-gyar').count() == 1, 'Gyakorlótér kezdőlapja, Táltos Gyár gombbal')
    ok('Firmware' not in pg.inner_text('.st-foot'), 'a Gyakorlótérben nincs firmware-telepítés')
    pg.click('#st-new'); pg.fill('.modal input', 'Gyak'); pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    c = cats(); ok(len(fict(c)) == 7 and 'taltos-c6c' in c, f'katalógus: szimulált PLC, 3 switch, 3 szimulációs eszköz, és a valódi típusok is ({len(fict(c))})')
    ok(S('return document.querySelector(".cat-it.on").dataset.cat') == 'taltos-sim', 'alapból a Táltos SIM van kijelölve')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(S('return S.sol.space') == 'sim' and pg.inner_text('#space-tag') == 'Gyakorlótér', 'a projekt a Gyakorlótéré')
    t = menu('PLC'); ok(not any(x in t for x in ('ESP32', 'USB', 'WiFi', 'Hálózati és')) and 'szimulátorba' in t and 'Táltos Gyár' in t, 'PLC menü: nincs valódi PLC-s művelet'); esc()
    ok(pg.locator('#toolbar .target').count() == 0 and 'Táltos Gyár' in pg.inner_text('#toolbar'), 'eszköztár: nincs célrendszer-váltó, van Táltos Gyár')
    ok('(online)' not in pg.inner_text('#tree'), 'a fában nincs online hálózati beállítás')
    pg.keyboard.press('Control+k'); pg.wait_for_timeout(200)
    ok(S('return S.target') == 'sim' and 'Átvitel a PLC-térbe' in pg.inner_text('body'), 'Ctrl+K: nem kapcsolódik, megmondja a teendőt')
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(250)
    ok(pg.locator('.nv-cat-it[data-swmodel]').count() == 3 and pg.locator('.nv-cat-it[data-tdd^="taltos-sim-"]').count() == 3, 'hálózati nézet: switchek és szimulációs eszközök')
    pg.locator('.nv-cat-it[data-swmodel="sw5"]').dblclick(); pg.wait_for_timeout(200)
    pg.locator('.nv-cat-it[data-tdd="taltos-sim-futes"]').dblclick(); pg.wait_for_timeout(200)
    pg.locator('.nv-cat-it[data-tdd="xy-md02"]').dblclick(); pg.wait_for_timeout(300)
    pg.screenshot(path=f'{out}/spaces_gyakorloter.png')
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(300); pg.locator('.modal .btn.pri').click(); pg.wait_for_timeout(400)
    ok(S('return S.sim.state') == 'RUN', 'letöltés a szimulátorba megy')

    # --- átvitel a PLC-térbe: a szimulált dolgok nélkül, új példányként ---
    S('S.fileName = "gyak.taltos"')
    pick('Projekt', 'Átvitel a PLC-térbe'); d = pg.inner_text('#move-drop')
    ok('Switch_1' in d and 'SIM_F_1' in d and 'XY' not in d and pg.locator('[data-mvcpu="PLC_1"]').input_value() == 'taltos-c6c', 'az ablak felsorolja, mi marad ki: ' + d)
    pg.screenshot(path=f'{out}/spaces_atvitel.png')
    pg.click('.modal .btn:has-text("Mégse")'); pg.wait_for_timeout(200); ok(S('return S.sol.space + S.sol.devices.length') == 'sim4', 'Mégse: semmi nem változik')
    pick('Projekt', 'Átvitel a PLC-térbe'); pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(S('return [S.sol.space, S.sol.devices.length, S.project.device.cpu, S.fileName, T.fictiveOf(S.sol).length].join()') == 'plc,2,taltos-c6c,,0', 'PLC-tér: valódi CPU, az XY-MD02 megmaradt, új fájlba ment')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(300)
    ok(S('return [S.sol.space, S.sol.devices.length, S.project.device.cpu].join()') == 'sim,4,taltos-sim', 'visszavonva: újra a Gyakorlótér, minden eszközzel')
    S('S.dirty = false; st.closeProject(true)'); pg.wait_for_timeout(300)
    ok(pg.locator('.sp-card').count() == 2 and 'Gyak' in pg.inner_text('#space-sim small'), 'térválasztó: a Gyakorlótér legutóbbi munkája')

    # --- PLC-tér ---
    pg.click('#space-plc'); pg.click('#st-new'); pg.fill('.modal input', 'Valodi'); pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    c = cats(); ok(fict(c) == [] and 'taltos-c6c' in c and 'tdd:xy-md02' in c and any(k.startswith('pnl:') for k in c), 'katalógus: csak valódi eszközök')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(S('return [...document.querySelectorAll("#cpu-sel option")].some((o) => o.value === "taltos-sim")') is False, 'CPU-választóban sincs szimulált PLC')
    ok(pg.locator('#toolbar .target button').count() == 2 and S('return S.target') == 'sim', 'célrendszer-váltó: a szimulátor itt is megvan')
    t = menu('PLC'); ok(all(x in t for x in ('Online kapcsolat USB-n', 'Firmware telepítése', 'Célrendszer: Szimulátor', 'Táltos Gyár')), 'PLC menü: letöltés, szimulátor és Táltos Gyár is'); esc()
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(250)
    ok(pg.locator('.nv-cat-it[data-swmodel]').count() == 0 and pg.locator('.nv-cat-it[data-tdd^="taltos-sim-"]').count() == 0 and pg.locator('.nv-cat-it[data-tdd="xy-md02"]').count() == 1, 'hálózati nézet: szimulált eszköz nincs')
    pg.screenshot(path=f'{out}/spaces_plcter.png')
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(300); pg.locator('.modal .btn.pri').click(); pg.wait_for_timeout(400)
    ok(S('return S.sim.state') == 'RUN', 'a program a szimulátorban itt is fut')

    # --- régi projektek ---
    S('''const a = T.createSolution('Regi'); a.devices.push(T.createPlc('taltos-c6c', 'PLC_1'), T.createPlc('taltos-sim', 'PLC_2')); st.loadProject(a, 'regi.taltos');'''); pg.wait_for_timeout(600)
    ok(S('return S.sol.space + S.sol.devices.length + S.fileName') == 'sim2regi.taltos' and 'PLC_2' in pg.inner_text('body') and 'Minden eszköz megmaradt' in pg.inner_text('body'), 'régi vegyes projekt: a Gyakorlótérben nyílik, minden megmarad, és szól')
    S('''S.dirty = false; const a = T.createSolution('Regi2'); a.devices.push(T.createPlc('taltos-c6c', 'PLC_1')); st.loadProject(a, '');'''); pg.wait_for_timeout(200)
    ok(S('return S.sol.space') == 'sim', 'régi projekt szimulált eszköz nélkül: ott nyílik, ahol épp vagy')
    pick('Projekt', 'Átvitel a PLC-térbe'); ok(pg.locator('#move-drop').count() == 0 and pg.locator('[data-mvcpu]').count() == 0, 'nincs mit kihagyni'); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok(S('return S.sol.space') == 'plc', 'egy kattintással a PLC-térben')
    pick('Projekt', 'Átvitel a Gyakorlótérbe'); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300); ok(S('return S.sol.space') == 'sim', 'és vissza')

    # --- a Táltos Gyár több I/O-t kér a PLC-térben: szimulált CPU csak a Gyakorlótérbe átvitt másolatban ---
    S("""const a = T.createSolution('Uzem'); a.space = 'plc'; a.devices.push(T.createPlc('taltos-c6c', 'PLC_1')); st.loadProject(a, 'uzem.taltos');
      const ch = window.__ch = new BroadcastChannel('taltos.gyar.v1'); ch.onmessage = (e) => { const m = e.data; if (m.from === 'studio' && m.t === 'info' && !window.__asked) { window.__asked = true; ch.postMessage({ v: 1, from: 'gyar', gid: 'teszt', sid: m.sid, t: 'grow', plc: S.project.id, addrs: ['%Q12.0'] }); } };
      ch.postMessage({ v: 1, from: 'gyar', gid: 'teszt', t: 'hello' });""")
    pg.wait_for_selector('.modal:has-text("Kérés a Táltos Gyárból")'); ok('a projekt másolata oda kerül át' in pg.inner_text('.modal'), 'a Gyár kérése: szól, hogy a Gyakorlótérbe kerül')
    pg.click('.modal .btn:has-text("Váltás")'); pg.wait_for_timeout(300)
    ok(S('return [S.sol.space, S.project.device.cpu, S.fileName].join()') == 'sim,taltos-sim,' and '"space":"plc"' in S('return localStorage.getItem("taltosplc.autosave.v1")'), 'átkerült, a PLC-térben lévő munka megmaradt')
    S('window.__ch.close()')

    # --- a 0.22.0 előtti közös mentés: szimulált eszközzel a Gyakorlótéré lesz ---
    S('S.dirty = false; S.sol = null; localStorage.clear(); const a = T.createSolution("Kozos"); a.devices.push(T.createPlc("taltos-sim", "PLC_1")); localStorage.setItem("taltosplc.autosave.v1", JSON.stringify({ project: a, fileName: "", at: new Date().toISOString() }));')
    pg.reload(); pg.wait_for_timeout(400)
    ok('Kozos' in pg.inner_text('#space-sim') and 'Kozos' not in pg.inner_text('#space-plc'), 'a régi „legutóbbi munka” a jó térben jelenik meg')
    pg.click('#space-sim'); pg.click('#st-last'); pg.wait_for_timeout(300); ok(S('return S.project.device.cpu') == 'taltos-sim', 'és folytatható')
    b.close()
ok(errors == [], 'nincs JS-hiba ' + str(errors[:3]))
print('\nHIBÁK: %d' % len(fails) if fails else '\nMinden teszt sikeres.')
sys.exit(1 if fails else 0)
