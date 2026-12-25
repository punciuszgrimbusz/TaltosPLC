# Kezdőlap (portálnézet), új üres projekt, eszközök hozzáadása a katalógusból (PLC-k, webes HMI), korlátok,
# több PLC (aktív PLC váltása, PLC-nkénti szimulátor), Eszközök és hálózatok nézet, mentés/visszatöltés, régi fájl.
# Futtatás: python3 tests/ui_devices.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
    pg = b.new_page(viewport={'width': 1500, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(500)
    ok(pg.locator('#start .sp-card').count() == 2, 'indításkor a térválasztó látszik'); pg.click('#space-plc')
    ok(pg.locator('#start').is_visible(), 'a tér választása után a kezdőlap látszik')
    ok(pg.locator('#st-last').count() == 0, 'első indításkor nincs „legutóbbi munka”')
    ok(pg.locator('#start .st-act:has-text("Közlekedési lámpa")').count() == 1, 'példaprojektek a kezdőlapon')
    pg.screenshot(path=f'{out}/dev_01_start.png')

    # új üres projekt → rögtön az eszköz hozzáadása
    pg.click('#st-new'); pg.wait_for_timeout(200)
    pg.fill('.modal input', 'Tanya'); pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(pg.locator('.modal .cat-wrap').count() == 1, 'új projekt után megnyílik az „Új eszköz hozzáadása”')
    ok(pg.locator('.cat-it.on').inner_text().startswith('Táltos C6C'), 'alapból a Táltos C6C van kijelölve')
    ok(all(pg.locator(f'.cat-it[data-cat="{k}"]').count() == 1 for k in ('taltos-c6', 'taltos-c6c', 'taltos-s3', 'taltos-s3c', 'taltos-s3ec', 'esp32c3-supermini', 'esp32c6-supermini', 'esp32s3-devkit')), 'a katalógusban: minden Táltos CPU és a nyers lapok')
    ok(pg.locator('.cat-it.off').evaluate_all('(l) => l.map((e) => e.dataset.cat).join()') == 'taltos-c6,taltos-s3,taltos-s3c,taltos-s3ec', 'a tervezett CPU-k halványak')
    pg.click('.cat-it[data-cat="taltos-s3ec"]'); pg.wait_for_timeout(150)
    ok(pg.locator('.modal .btn.pri').is_disabled() and pg.locator('#cat-planned').count() == 1 and 'Ethernet' in pg.locator('.cat-info').inner_text() and 'null' not in pg.locator('.cat-info').inner_text(), 'a Táltos S3EC megnézhető, de nem vehető fel')
    pg.screenshot(path=f'{out}/dev_02a_planned.png'); pg.click('.cat-it[data-cat="taltos-c6c"]'); pg.wait_for_timeout(150)
    lim = pg.locator('.cat-lim li').all_inner_texts()
    ok(any('3,3 V' in x for x in lim), 'a PLC korlátai látszanak (%d)' % len(lim))
    pg.click('.cat-it[data-cat="webhmi"]'); pg.wait_for_timeout(150)
    ok(pg.locator('.modal .btn.pri').is_disabled() and 'Előbb adj hozzá egy PLC-t' in pg.locator('.cat-warn').inner_text(), 'PLC nélkül HMI nem adható hozzá')
    pg.click('.cat-it[data-cat="esp32c6-supermini"]'); pg.wait_for_timeout(150)
    ok(pg.locator('.modal .devform input').first.input_value() == 'PLC_1', 'javasolt név: PLC_1')
    pg.screenshot(path=f'{out}/dev_02_add_plc.png')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(S('return S.sol.devices.length') == 1 and S('return S.project.device.name') == 'PLC_1', 'PLC_1 hozzáadva, aktív')
    ok(S('return S.project.tags.length') == 0 and S('return S.project.blocks[0].networks.length') == 1, 'az új PLC programja üres (TIA-szerű)')
    ok(S('return S.project.hmi') is None, 'HMI nincs, amíg nem adod hozzá')
    ok(S('return S.active') == 'device', 'az eszközkonfiguráció nyílik meg')

    # második PLC (haladó lap) – a fa-ból
    pg.click('#tree .ti:has-text("Új eszköz hozzáadása")'); pg.wait_for_timeout(250)
    pg.click('.cat-it[data-cat="esp32-devkit"]'); pg.wait_for_timeout(150)
    ok(any('ADC1' in x for x in pg.locator('.cat-lim li').all_inner_texts()), 'ESP32 DevKit: ADC2/WiFi korlát látszik')
    ok(pg.locator('.modal .devform input').first.input_value() == 'PLC_2', 'javasolt név: PLC_2')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(S('return S.sol.devices.length') == 2 and S('return S.project.device.name') == 'PLC_2', 'PLC_2 hozzáadva és aktív')
    ok(S('return S.project.device.host') == 'taltos-plc-2', 'gépnév: taltos-plc-2')

    # HMI a PLC_1-re
    pg.click('#tree .ti:has-text("Új eszköz hozzáadása")'); pg.wait_for_timeout(250)
    pg.click('.cat-it[data-cat="webhmi"]'); pg.wait_for_timeout(150)
    opts = pg.locator('.modal .cat-form select option').all_inner_texts()
    ok(len(opts) == 2, 'HMI: két PLC közül választhatsz: %s' % opts)
    pg.locator('.modal .cat-form select').select_option(index=[i for i, t in enumerate(opts) if t.startswith('PLC_1')][0]); pg.wait_for_timeout(150)
    ok(any('1 mag' in x for x in pg.locator('.cat-lim li').all_inner_texts()), 'egymagos PLC-n futó HMI: ciklusidő-figyelmeztetés')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(S('return S.project.device.name') == 'PLC_1' and S('return S.project.hmi && S.project.hmi.name') == 'HMI_1', 'HMI_1 a PLC_1-en, PLC_1 lett aktív')
    ok(S('return S.active').startswith('hmi:'), 'megnyílt a HMI első képernyője')
    ok(pg.locator('#tree .ti:has-text("HMI_1 [Webes HMI – PLC_1]")').count() == 1, 'HMI_1 külön eszköz a fában')

    # PLC_1 programja: BOOT → Q0.0; letöltés a PLC_1 szimulátorába
    S('''const T = window.TPLC; S.project.tags.push({ name: 'Be', type: 'Bool', addr: '%I0.0' }, { name: 'Ki', type: 'Bool', addr: '%Q0.0' });
      S.project.blocks[0].networks = [T.newNetwork([{ t: 'C', k: 'NO', op: '"Be"' }, { t: 'O', k: '=', op: '"Ki"' }])]; window.TaltosStudio.renderAll();''')
    pg.click('#tree .ti:has-text("Main [OB1]") >> nth=0'); pg.wait_for_timeout(200)
    pg.keyboard.press('Control+l'); pg.wait_for_timeout(300); pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    ok(S('return S.sims[S.project.id].state') == 'RUN', 'PLC_1 szimulátora RUN')
    # aktív PLC váltása a fában: PLC_2 programja
    pg.locator('#tree .ti:has-text("Main [OB1]")').nth(1).click(); pg.wait_for_timeout(300)
    ok(S('return S.project.device.name') == 'PLC_2', 'a PLC_2 elemére kattintva PLC_2 lett aktív')
    ok(S('return S.sim.vm') is None, 'PLC_2-nek saját (üres) szimulátora van')
    tabs = pg.locator('#tabs .tab').all_inner_texts()
    ok(any('PLC_1' in t for t in tabs) and any('PLC_2' in t for t in tabs), 'a fülek jelzik a PLC-t: %s' % [t.replace('×', '').strip() for t in tabs])
    S('const p1 = S.sol.devices[0]; window.__s1 = S.sims[p1.id].scans;')
    pg.wait_for_timeout(400)
    ok(S('return S.sims[S.sol.devices[0].id].scans > window.__s1'), 'a PLC_1 szimulátora a háttérben is fut')
    # vissza PLC_1-re a fülön
    pg.locator('#tabs .tab:has-text("Main [OB1] – PLC_1")').click(); pg.wait_for_timeout(300)
    ok(S('return S.project.device.name') == 'PLC_1' and S('return S.sim.state') == 'RUN', 'fülről vissza PLC_1-re, szimulátora fut')
    ok('PLC_1' in pg.locator('#toolbar .chip').inner_text() and 'PLC_1' in pg.locator('#menubar').inner_text(), 'eszköztár és menü is az aktív PLC-t mutatja')
    ok(pg.locator('#tree .ti.act-plc:has-text("PLC_1")').count() == 1, 'az aktív PLC kiemelve a fában')

    # Eszközök és hálózatok
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    ok(pg.locator('.nv-plc').count() == 2 and 'HMI_1' in pg.locator('#nv-canvas').inner_text(), 'hálózati nézet: 2 PLC, a HMI a futtató PLC kártyáján')
    ok('192.168.0.1' in pg.locator('#nv-canvas').inner_text() and 'taltos-plc-1' in pg.locator('#nv-canvas').inner_text() and pg.locator('[data-port^="plc:"]').count() == 2, 'IP-címek, eszköznevek és PLC-nként RS485-port')
    pg.screenshot(path=f'{out}/dev_03_network.png')

    # névütközés: PLC átnevezése HMI_1-re → elutasítva
    pg.locator('#tree .ti:has-text("PLC_2")').first.click(button='right'); pg.wait_for_timeout(150)
    pg.click('.ctxmenu button:has-text("Átnevezés")'); pg.wait_for_timeout(150)
    pg.fill('.modal input', 'HMI_1'); pg.click('.modal .btn.pri'); pg.wait_for_timeout(200)
    ok(S('return S.sol.devices[1].device.name') == 'PLC_2', 'foglalt név elutasítva')

    # mentés/visszatöltés (v2 formátum)
    data = S('return JSON.stringify(S.sol)')
    sol = json.loads(data)
    ok(sol['version'] == 2 and len(sol['devices']) == 2 and sol['devices'][0]['hmi']['name'] == 'HMI_1', 'v2 projektfájl: 2 PLC, HMI a PLC_1-en')
    pg.evaluate('(d) => window.TaltosStudio.loadProject(JSON.parse(d), "tanya.taltos")', data); pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.length') == 2 and S('return S.sol.name') == 'Tanya' and not S('return S.dirty'), 'visszatöltés után ugyanaz')

    # HMI törlése, PLC törlése, visszavonás
    pg.locator('#tree .ti:has-text("HMI_1")').first.click(button='right'); pg.wait_for_timeout(150)
    pg.click('.ctxmenu button:has-text("Törlés")'); pg.wait_for_timeout(150); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok(S('return S.sol.devices[0].hmi') is None, 'HMI törölve (opcionális eszköz)')
    pg.locator('#tree .ti:has-text("PLC_2")').first.click(button='right'); pg.wait_for_timeout(150)
    pg.click('.ctxmenu button:has-text("Törlés")'); pg.wait_for_timeout(150); pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.length') == 1, 'PLC_2 törölve')
    pg.keyboard.press('Control+z'); pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.length') == 2, 'visszavonás: PLC_2 visszajött')

    # bezárás → kezdőlap, „legutóbbi munka”
    S('S.dirty = false;')
    pg.click('#menubar .menu > button:has-text("Projekt")'); pg.click('#menubar .menu.open .drop button:has-text("Projekt bezárása")'); pg.wait_for_timeout(400)
    ok(pg.locator('#start').is_visible() and pg.locator('#st-last').count() == 1, 'bezárás után kezdőlap, „legutóbbi munka” ajánlattal')
    ok('Tanya' in pg.locator('#st-last').inner_text(), 'a legutóbbi munka: Tanya')
    pg.click('#st-last'); pg.wait_for_timeout(400)
    ok(S('return S.sol && S.sol.name') == 'Tanya' and S('return S.sol.devices.length') == 2, 'a legutóbbi munka visszatöltve')

    # régi (v1, 0.3.0) projektfájl
    pg.evaluate('''() => { const p = window.TPLC.createProject(); p.hmi = { size: '800x480', screens: [{ id: 'a', name: 'Főképernyő', objects: [] }] };
      window.TaltosStudio.loadProject(JSON.parse(JSON.stringify(p)), 'regi.taltos'); }'''); pg.wait_for_timeout(300)
    ok(S('return S.sol.version') == 2 and S('return S.sol.devices.length') == 1 and S('return S.project.hmi') is None, 'régi fájl: 1 PLC, az üres alap-HMI nem lesz eszköz')
    ok(S('return S.dirty'), 'régi fájl: mentendőként jelölve (új formátum)')
    # 0.2.7-es (10 DI, BOOT = %I0.0) projekt: változatlanul töltődik be; „Alapértelmezett kiosztás” → címek átírása
    pg.evaluate('''() => { const T = window.TPLC; const p = T.createProject(); p.device.pins = T.cloneTree(T.PROFILES['esp32c6-supermini'].legacyTarget);
      window.TaltosStudio.loadProject(JSON.parse(JSON.stringify(p)), 'v027.taltos'); }'''); pg.wait_for_timeout(300)
    ok(S('return S.project.device.pins.filter(x => x.kind === "DI").length') == 10, '0.2.7-es projekt: 10 DI marad')
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    pg.click('button:has-text("Alapértelmezett kiosztás")'); pg.wait_for_timeout(300)
    ok('%I0.1 → %I0.0' in pg.locator('.modal').inner_text() and 'Megszűnik: %I0.0 (GPIO9)' in pg.locator('.modal').inner_text(), 'a párbeszéd mutatja a címeltolást és a megszűnő BOOT-bemenetet')
    pg.screenshot(path=f'{out}/dev_04_pin_reset.png')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok(S('return S.project.device.pins.filter(x => x.kind === "DI").length') == 9, 'új kiosztás: 9 DI')
    ok(S('return S.project.tags.map(t => t.name + "=" + t.addr).join(",")') == 'Start=,Stop=%I0.0,Motor=%Q0.0,Lampa=%Q0.1', 'Stop (GPIO18) → %I0.0, a BOOT-os Start címe kiürült')
    ok(S('return S.compiled.ok') is False, 'a fordító jelzi a kiürült címet')

    # 0.6.9: Táltos C6C régi (fordított) bemeneti sorrenddel – betöltéskor nem változik, a Studio felajánlja az átállást
    pg.evaluate('''() => { const T = window.TPLC; const sol = T.createSolution('C6Cregi'); const plc = T.createPlc('taltos-c6c', 'PLC_1'); sol.devices.push(plc);
      [14, 18, 19, 20, 21, 0, 17].forEach((g, i) => { plc.device.pins.find(x => x.addr === '%I0.' + i).gpio = g; });
      plc.tags.push({ name: 'Elso', type: 'Bool', addr: '%I0.0', comment: '' });
      window.TaltosStudio.loadProject(JSON.parse(JSON.stringify(sol)), 'c6c.taltos'); }'''); pg.wait_for_timeout(300)
    ok(S('return S.project.device.pins.find(x => x.addr === "%I0.0").gpio') == 14, 'régi C6C: betöltéskor a kiosztás nem változik')
    pg.click('#tree .ti:has-text("Eszközkonfiguráció")'); pg.wait_for_timeout(300)
    ok(pg.locator('#pins-outdated').count() == 1, 'régi C6C: figyelmeztetés a nyák sorrendjéről')
    pg.screenshot(path=f'{out}/dev_05_c6c_order.png')
    pg.click('#pins-fix'); pg.wait_for_timeout(300)
    ok('Nyák szerinti sorrend' in pg.locator('.modal').inner_text() and '%I0.0 → %I0.6' in pg.locator('.modal').inner_text(), 'a párbeszéd elmagyarázza a két lehetőséget')
    pg.click('.modal .btn:has-text("Csak a kiosztás")'); pg.wait_for_timeout(300)
    ok(S('return S.project.device.pins.filter(x => x.kind === "DI").map(x => x.addr + "=" + x.gpio).join(" ")') == '%I0.0=17 %I0.1=0 %I0.2=21 %I0.3=20 %I0.4=19 %I0.5=18 %I0.6=14', 'átállás: nyák szerinti sorrend')
    ok(S('return S.project.tags.find(t => t.name === "Elso").addr') == '%I0.0', 'Csak a kiosztás: a program címe marad (= az első nyákkapocs)')
    ok(pg.locator('#pins-outdated').count() == 0, 'átállás után nincs figyelmeztetés')
    b.close()
ok(not errors, 'JS-hibák: %s' % (errors or 'nincs'))
print('\n' + ('MINDEN RENDBEN' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
