# Eszközök és hálózatok: Modbus RTU terepi eszköz behúzása a katalógusból, bekötése a PLC RS485-portjára (vonalhúzással),
# címkiosztás, PLC-változók, slave-cím ütközés, kapcsolat bontása; eszközleíró-szerkesztő (saját eszköz adatlapból).
# Futtatás: python3 tests/ui_netview.py [kimeneti_mappa]   (előtte: node tools/build.js)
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
    if isinstance(b, tuple): x2, y2 = b
    else: x2, y2 = center(b)
    pg.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, steps=5); pg.mouse.move(x2, y2, steps=5); pg.mouse.up()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1600, 'height': 1000})
    pg.on('pageerror', lambda e: errors.append(str(e)))
    S = lambda js: pg.evaluate('() => { const S = window.TaltosStudio.S; const T = window.TPLC; ' + js + ' }')
    pg.goto(url); pg.wait_for_timeout(400)
    pg.evaluate("() => { localStorage.removeItem('taltosplc.tdd.lib.v1'); localStorage.removeItem('taltosplc.tdd.draft'); window.TaltosStudio.loadProject(window.TPLC.createProject(), ''); }"); pg.wait_for_timeout(300)
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    ok(pg.locator('.nv-cat-it[data-tdd="xy-md02"]').count() == 1, 'a katalógusban ott a beépített XY-MD02')
    # behúzás a vászonra
    cv = pg.locator('#nv-canvas').bounding_box()
    drag(pg, pg.locator('.nv-cat-it[data-tdd="xy-md02"]'), (cv['x'] + 120, cv['y'] + 330))
    pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.filter((d) => d.type === "mbdev").length') == 1, 'eszköz a vásznon (bekötetlen)')
    ok(pg.locator('.nv-fd.free').count() == 1, 'bekötetlen eszköz szaggatott kerettel')
    # bekötés: az eszköz portjából a PLC RS485-portjára
    ok(pg.locator('.nv-port.none').count() == 1, 'a Táltos C6-on nincs RS485-port (szaggatott)')
    drag(pg, pg.locator('.nv-fd [data-port^="dev:"]'), pg.locator('[data-port^="plc:"]'))
    pg.wait_for_timeout(300)
    ok(pg.locator('.modal').count() == 1 and 'C6C' in pg.locator('.modal').inner_text(), 'C6-ra kötve felajánlja a Táltos C6C-t')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(300)
    ok(pg.locator('.modal').count() == 1 and 'GPIO6' in pg.locator('.modal').inner_text(), 'felajánlja a GPIO6/7 felszabadítását')
    pg.click('.modal .btn.pri'); pg.wait_for_timeout(400)
    d = S('return S.sol.devices.find((d) => d.type === "mbdev")')
    ok(d['master'] and d['iAddr'] == '%IW20' and d['statusAddr'] == '%IB40', 'bekötve, címek: IW20, állapot IB40 ' + json.dumps({k: d[k] for k in ('iAddr', 'statusAddr', 'slave')}))
    ok(S('return ["XY_MD02_1_Homerseklet", "XY_MD02_1_Paratartalom", "XY_MD02_1_Allapot"].every((n) => S.project.tags.some((t) => t.name === n))'), 'PLC-változók felvéve')
    ok(S('return S.compiled.ok && S.compiled.minFirmware === "0.3.9"'), 'fordítás rendben, firmware 0.3.9')
    h = S('const h = T.readImageHeader(S.compiled.image); return h.modbus')
    ok(h and len(h['items']) == 1 and h['items'][0]['fc'] == 4 and h['items'][0]['reg'] == 1 and h['items'][0]['qty'] == 2 and h['items'][0]['off'] == 20, 'a programképben a Modbus-tétel (04, reg 1, 2 db → %IW20)')
    ok(pg.locator('.nv-wires .nv-wire').count() == 1 and pg.locator('.nv-wires .nv-bus2').count() >= 1, 'buszvonal és leágazás kirajzolva')
    ok('01 04 00 01 00 02 20 0B' in pg.locator('.nv-frames').inner_text(), 'mintakeret a tulajdonságokban (01 04 00 01 00 02 20 0B)')
    # skálázás (0.5.4): a leíró szorzójával alapból be – a változó a valós értéket adja (Real, %MD), a nyers „_Nyers”
    tg = S('return Object.fromEntries(S.project.tags.map((t) => [t.name, t.type + "@" + t.addr]))')
    ok(tg.get('XY_MD02_1_Homerseklet') == 'Real@%MD0' and tg.get('XY_MD02_1_Homerseklet_Nyers') == 'Int@%IW20' and tg.get('XY_MD02_1_Paratartalom') == 'Real@%MD4', 'skálázott változók: ' + json.dumps(tg))
    ok(pg.locator('input[data-fdp="scaleAddr"]').input_value() == '%MD0', 'a skálázott értékek kezdőcíme a tulajdonságokban (első szabad hely)')
    # új PLC-változó a helyére → magától áthelyeződik, a változók követik
    pg.evaluate('() => { const st = window.TaltosStudio; st.mutate(() => { st.S.project.tags.push({ name: "Sajat", type: "Int", addr: "%MW2", comment: "" }); }); st.renderAll(); }'); pg.wait_for_timeout(300)
    tg = S('return Object.fromEntries(S.project.tags.map((t) => [t.name, t.type + "@" + t.addr]))')
    d = S('return S.sol.devices.find((d) => d.type === "mbdev")')
    ok(d['scaleAddr'] == '%MD4' and tg.get('XY_MD02_1_Homerseklet') == 'Real@%MD4' and tg.get('XY_MD02_1_Paratartalom') == 'Real@%MD8' and tg.get('Sajat') == 'Int@%MW2' and S('return S.compiled.ok'),
       'új változó (%MW2) a helyén → magától áthelyezve (%MD4), a változók követik ' + json.dumps(tg))
    pg.fill('input[data-fsc="Homerseklet|off"]', '-1,5'); pg.locator('input[data-fsc="Homerseklet|off"]').press('Tab'); pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.find((d) => d.type === "mbdev").scaling.Homerseklet.off') == -1.5 and S('return S.compiled.ok'), 'eltolás beállítva (−1,5), fordítás rendben')
    ok('− 1,5' in S('return S.project.tags.find((t) => t.name === "XY_MD02_1_Homerseklet").comment'), 'a változó megjegyzésében a skálázás')
    pg.locator('input[data-fsc="Paratartalom|on"]').uncheck(); pg.wait_for_timeout(300)
    tg = S('return Object.fromEntries(S.project.tags.map((t) => [t.name, t.type + "@" + t.addr]))')
    ok(tg.get('XY_MD02_1_Paratartalom') == 'Int@%IW22' and 'XY_MD02_1_Paratartalom_Nyers' not in tg and S('return S.compiled.ok'), 'skálázás kikapcsolva: a változó újra a nyers érték ' + json.dumps(tg))
    pg.locator('#nv-props').screenshot(path=f'{out}/nv_01b_scaling.png')
    pg.screenshot(path=f'{out}/nv_01_connected.png')
    # második érzékelő: dupla kattintás + a „Hálózat” választóval kötve → slave-ütközés
    pg.dblclick('.nv-cat-it[data-tdd="xy-md02"]'); pg.wait_for_timeout(300)
    pid = S('return S.project.id')
    pg.select_option('select[data-fdp="master"]', pid); pg.wait_for_timeout(400)
    d2 = S('return S.sol.devices.filter((d) => d.type === "mbdev")[1]')
    ok(d2['iAddr'] == '%IW24' and d2['statusAddr'] == '%IB41', 'második eszköz címei: %IW24, %IB41')
    ok(any('slave-címet már' in e['msg'] for e in S('return S.compiled.errors')), 'slave-cím ütközés jelezve')
    ok(pg.locator('.nv-errs li.err').count() >= 1, 'a hiba a tulajdonságoknál is látszik')
    pg.fill('input[data-fdp="slave"]', '2'); pg.locator('input[data-fdp="slave"]').press('Tab'); pg.wait_for_timeout(300)
    ok(S('return S.compiled.ok'), 'más slave-címmel rendben')
    h = S('return T.readImageHeader(S.compiled.image).modbus')
    ok(len(h['items']) == 2 and h['items'][1]['slave'] == 2, 'két tétel a programképben')
    # szimulátor: érték a tulajdonságoknál
    pg.screenshot(path=f'{out}/nv_02_two.png')
    # kapcsolat kijelölése + Delete = bontás
    pg.locator('.nv-wires .nv-hit[data-wk="wire"]').first.dispatch_event('pointerdown'); pg.wait_for_timeout(250)
    ok(pg.locator('#nv-unlink').count() == 1, 'kapcsolat kijelölve')
    pg.keyboard.press('Delete'); pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.filter((d) => d.type === "mbdev" && d.master).length') == 1, 'Delete: a kapcsolat bontva')
    # mentés/visszatöltés
    sol = pg.evaluate('() => JSON.stringify(window.TaltosStudio.S.sol)')
    pg.evaluate('(s) => window.TaltosStudio.loadProject(JSON.parse(s), "x.taltos")', sol); pg.wait_for_timeout(300)
    ok(S('return S.sol.devices.filter((d) => d.type === "mbdev").length') == 2 and S('return S.compiled.ok'), 'mentés/visszatöltés után is megvan, fordítás rendben')

    # --- eszközleíró-szerkesztő ---
    pg.click('#tree .ti:has-text("Eszközleíró-szerkesztő")'); pg.wait_for_timeout(300)
    ok(pg.locator('#tdd-points').count() == 1, 'a szerkesztő megnyílt')
    f = lambda k: pg.locator(f'[data-tdd-f="{k}"]').first
    f('vendor').fill('Oktató Kft.'); f('vendor').press('Tab'); pg.wait_for_timeout(150)
    f('model').fill('PT100-MB'); f('model').press('Tab'); pg.wait_for_timeout(150)
    f('name').fill('PT100 hőmérő Modbus-szal'); f('name').press('Tab'); pg.wait_for_timeout(150)
    f('id').fill('oktato.pt100-mb'); f('id').press('Tab'); pg.wait_for_timeout(150)
    row = pg.locator('#tdd-points tbody tr').first
    row.locator('input').nth(0).fill('Homerseklet'); row.locator('input').nth(0).press('Tab'); pg.wait_for_timeout(150)
    row = pg.locator('#tdd-points tbody tr').first
    row.locator('input.tdd-reg').fill('30003'); row.locator('input.tdd-reg').press('Tab'); pg.wait_for_timeout(200)
    pt = S('return S.tddDraft.points[0]')
    ok(pt['fc'] == 4 and pt['reg'] == 2, 'adatlapi 30003 → 04-es funkció, 2. regiszter')
    pg.click('#tdd-addpt'); pg.wait_for_timeout(150)
    r2 = pg.locator('#tdd-points tbody tr').nth(1)
    r2.locator('select').nth(1).select_option('Real'); pg.wait_for_timeout(150)
    pg.click('#tdd-addpt'); pg.wait_for_timeout(150)
    r3 = pg.locator('#tdd-points tbody tr').nth(2)
    r3.locator('select').nth(0).select_option('6'); pg.wait_for_timeout(150)
    r3 = pg.locator('#tdd-points tbody tr').nth(2)
    r3.locator('input.tdd-reg').fill('40011'); r3.locator('input.tdd-reg').press('Tab'); pg.wait_for_timeout(200)
    ok(pg.locator('#tdd-ok').count() == 1, 'a leíró érvényes')
    reqs = pg.locator('.tdd-req').all_inner_texts()
    ok(len(reqs) == 2 and '01 04 00 02 00 03' in reqs[0] and '01 06 00 0A' in reqs[1], 'kérések: 04 (3 regiszter egyben), 06 írás: ' + ' | '.join(r.split('\n')[1] for r in reqs))
    pg.screenshot(path=f'{out}/nv_03_tdd_editor.png', full_page=True)
    # hibás: dupla név
    r2 = pg.locator('#tdd-points tbody tr').nth(1)
    r2.locator('input').nth(0).fill('Homerseklet'); r2.locator('input').nth(0).press('Tab'); pg.wait_for_timeout(200)
    ok(pg.locator('#tdd-errs').count() == 1 and pg.locator('#tdd-install').is_disabled(), 'hibás leíró: hiba látszik, nem telepíthető')
    r2 = pg.locator('#tdd-points tbody tr').nth(1)
    r2.locator('input').nth(0).fill('Ellenallas'); r2.locator('input').nth(0).press('Tab'); pg.wait_for_timeout(200)
    pg.click('#tdd-install'); pg.wait_for_timeout(300)
    ok(any(x['id'] == 'oktato.pt100-mb' for x in pg.evaluate('() => window.TaltosStudio.tddLibrary()')), 'telepítve a katalógusba')
    pg.click('#tree .ti:has-text("Eszközök és hálózatok")'); pg.wait_for_timeout(300)
    ok(pg.locator('.nv-cat-it[data-tdd="oktato.pt100-mb"]').count() == 1, 'a saját eszköz megjelent a hardverkatalógusban')
    cv = pg.locator('#nv-canvas').bounding_box()
    drag(pg, pg.locator('.nv-cat-it[data-tdd="oktato.pt100-mb"]'), pg.locator('.nv-plc'))
    pg.wait_for_timeout(400)
    nd = S('return S.sol.devices.filter((d) => d.type === "mbdev" && d.tdd === "oktato.pt100-mb")[0]')
    ok(nd and nd['master'] and nd['qAddr'] == '%QW10', 'a PLC-re ejtve rögtön bekötődik, írási pont → %QW10')
    ok(S('return S.sol.descriptors.some((x) => x.id === "oktato.pt100-mb")'), 'a leíró a projektfájlba is bekerült')
    ok(S('return S.compiled.ok'), 'a bekötött eszközökkel a fordítás rendben (a gyári 1-es cím szabad, az XY_MD02_1 kapcsolata bontva)')
    pg.screenshot(path=f'{out}/nv_04_custom.png')
    # Új eszköz párbeszéd: terepi eszközök csoport
    pg.click('.edbar .btn.pri'); pg.wait_for_timeout(300)
    ok(pg.locator('.cat-it[data-cat="tdd:xy-md02"]').count() == 1, 'az „Új eszköz hozzáadása” ablakban is ott a terepi eszköz')
    pg.keyboard.press('Escape')
    b.close()
ok(not errors, 'nincs JS-hiba: ' + '; '.join(errors[:3]))
print('\nHálózati nézet: ' + ('minden rendben.' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
