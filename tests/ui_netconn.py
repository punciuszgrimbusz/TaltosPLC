# Online kapcsolat WiFin (Studio 0.8.0, fw 0.6.0): a Studio a PC-n futó firmware-rel HTTP-n beszél (tests/hmi_bridge.js --eng):
# kapcsolódás (rossz jelszó, kezelő → elutasítva, mérnök → rendben), letöltés + RUN, megfigyelés, a WiFi-beállítás WiFin tiltva,
# firmware-frissítés (OTA) fájlból, újraindulás után visszakapcsolódás és RUN.
# Futtatás: python3 tests/ui_netconn.py [kimeneti_mappa]
import sys, os, subprocess, struct, base64, hashlib
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)

br = subprocess.Popen(['node', os.path.join(here, 'hmi_bridge.js'), '--eng'], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
line = br.stdout.readline().strip()
port = int(line.split()[1]) if line.startswith('PORT') else None
ok(port is not None, 'teszthíd elindult (%s)' % line)
base = 'http://127.0.0.1:%d' % port
# ál-firmware (ESP-alkalmazáskép: 1 szegmens, SHA-256 nélkül) a frissítéshez
seg = bytes((i * 5) & 255 for i in range(3000))
img = bytearray([0xE9, 1, 2, 0x20]) + bytes(20) + struct.pack('<II', 0x42000020, len(seg)) + seg
while (len(img) + 1) % 16: img.append(0)
img.append(0xEF)
binf = os.path.join(out, 'ota_test.bin')
open(binf, 'wb').write(bytes(img))
errors = []

def connect(pg, user, pw):
    pg.click('button.tb:has-text("Hálózat")'); pg.wait_for_timeout(300)
    pg.fill('#net-addr', '127.0.0.1:%d' % port); pg.fill('#net-user', user); pg.fill('#net-pass2', pw)
    pg.click('.modal .btn.pri:has-text("Kapcsolódás")'); pg.wait_for_timeout(1500)

try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = b.new_page(viewport={'width': 1500, 'height': 900})
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(base + '/studio'); pg.wait_for_timeout(800)
        pg.evaluate("""() => { const p = window.TPLC.createProject(); p.device.pins = [];
          p.tags = [{ name: 'Start', type: 'Bool', addr: '%M10.0' }, { name: 'Motor', type: 'Bool', addr: '%Q0.0' }];
          p.blocks[0].networks = [window.TPLC.newNetwork([{ t: 'C', k: 'NO', op: '"Start"' }, { t: 'O', k: '=', op: '"Motor"' }])];
          window.TaltosStudio.loadProject(p, ''); }""")
        pg.wait_for_timeout(500)
        pg.click('.target button:has-text("ESP32")'); pg.wait_for_timeout(300)
        ok(pg.locator('button.tb:has-text("Hálózat")').count() == 1, 'eszköztár: hálózati kapcsolódás gomb')
        # elérhető eszközök (0.8.1, TIA „Accessible devices”): a keresés magától indul, a PLC a gépnevével jelenik meg
        pg.click('button.tb:has-text("Hálózat")')
        pg.wait_for_selector('.net-tab tr[data-addr]', timeout=8000)
        row = pg.locator('.net-tab tr[data-addr]').first
        ok('taltos-plc-1' in row.inner_text() and 'SIM-C6' in row.inner_text(), 'elérhető eszközök: gépnév és típus (%s)' % row.inner_text().replace('\n', ' | ')[:120])
        row.click(); pg.wait_for_timeout(150)
        ok(pg.input_value('#net-addr') == '127.0.0.1:%d' % port, 'sor kiválasztása → cím kitöltve')
        pg.click('#net-ident'); pg.wait_for_timeout(500)
        ok('villog' in pg.locator('body').inner_text(), 'LED villogtatása (visszajelzés)')
        pg.wait_for_timeout(2600)
        pg.screenshot(path=os.path.join(out, 'netconn_devices.png'))
        pg.select_option('#net-iface', 'usb'); pg.wait_for_timeout(150)
        ok(pg.locator('#net-usb-part').is_visible() and not pg.locator('#net-wifi-part').is_visible(), 'interfész: USB választható')
        pg.select_option('#net-iface', 'eth'); pg.wait_for_timeout(150)
        ok(pg.locator('#net-wifi-part').is_visible() and pg.locator('#net-eth-note').is_visible(), 'interfész: Ethernet választható (0.27.0)')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        connect(pg, 'mernok', 'rossz')
        ok(pg.locator('.modal .mh:has-text("Nem sikerült")').count() == 1 and 'Hibás' in pg.locator('.modal').inner_text(), 'rossz jelszó: hibaüzenet')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        connect(pg, 'kezelo', 'jelszo123')
        ok('mérnök szerepkörű' in pg.locator('.modal').inner_text(), 'kezelő szerepkörrel elutasítva')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        connect(pg, 'mernok', 'Titok123')
        st = pg.locator('#status').inner_text() if pg.locator('#status').count() else pg.locator('body').inner_text()
        ok('WiFi: 127.0.0.1' in st, 'állapotsor: WiFi-kapcsolat (%s)' % st.split('\n')[0][:80])
        ok(pg.evaluate("() => document.body.classList.contains('plc-online')"), 'online állapot: narancs jelzés')
        saved = pg.evaluate("() => localStorage.getItem('taltosplc.net.v1')")
        ok(saved and '127.0.0.1' in saved and 'Titok123' not in saved, 'cím és név megjegyezve, a jelszó nem')
        # letöltés WiFin + RUN
        pg.keyboard.press('Control+l'); pg.wait_for_timeout(600)
        pg.click('.modal .btn.pri:has-text("Betöltés")'); pg.wait_for_timeout(3500)
        logt = pg.evaluate("() => document.body.innerText")
        ok('Letöltés kész' in logt, 'letöltés WiFin kész')
        pg.wait_for_timeout(1500)
        # online állapot a kártyán
        ok('RUN' in pg.locator('body').inner_text(), 'CPU RUN (a letöltés után)')
        # megfigyelés: Start = 1 (WiFin írva) → Motor = 1
        r = pg.evaluate("""async () => { const r = await fetch('/api/hello'); return r.text(); }""")
        ok(r.split('\n')[3] == '1000', '/api/hello: mérnöki hozzáférés jelezve (%s)' % r.replace('\n', '|'))
        # 0.7.0: a WiFi-beállítás és a firmware-frissítés WiFin csak megbízható gépről
        pg.locator('button:has-text("Online eszközök")').first.click(); pg.wait_for_timeout(400)
        btn = pg.locator('button:visible:has-text("Firmware-frissítés hálózaton")')
        ok(btn.count() >= 1, 'online kártya: Firmware-frissítés hálózaton gomb')
        btn.first.click(); pg.wait_for_timeout(500)
        ok(pg.locator('.modal .mh:has-text("csak megbízható gépről")').count() == 1, 'nem párosított gép: OTA WiFin tiltva, magyarázattal')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        ok('nincs párosítva' in pg.evaluate("() => document.body.innerText"), 'napló: a gép nincs párosítva')
        # párosítás „USB-n” (a teszthíd a firmware USB-s parancsával veszi fel a kulcsot), a kulcs a böngésző tárolójába
        pr = pg.evaluate("""async () => { const t = window.TPLC_LINK.trustStore.make('Teszt laptop');
          const r = await fetch('/__pair', { method: 'POST', body: t.id + ' ' + t.key + ' Teszt_laptop' });
          window.TPLC_LINK.trustStore.set('54:32:04:11:a3:f2', t); return r.status; }""")
        ok(pr == 200, 'párosítás USB-n (teszthíd)')
        pg.evaluate("() => window.TaltosStudio.S.link.close()")
        pg.wait_for_function("() => !!window.TaltosStudio.S.link && window.TaltosStudio.S.link.trusted", timeout=30000)
        st = pg.locator('#status').inner_text() if pg.locator('#status').count() else pg.locator('body').inner_text()
        ok('megbízható gép' in st, 'visszakapcsolódás után: megbízható gép (állapotsor)')
        # WiFi és felhasználók WiFin: a Megbízható gépek fül listázza ezt a gépet, új gép felvétele nem kínált
        pg.evaluate("() => { window.TaltosStudio.HE.netDialog('trust'); }"); pg.wait_for_timeout(1200)
        tl = pg.locator('#trust-list').inner_text() if pg.locator('#trust-list').count() else ''
        ok('Teszt_laptop' in tl and 'ez a gép' in tl, 'megbízható gépek WiFin: lista, „ez a gép” (%s)' % tl.replace('\n', ' | ')[:100])
        ok(pg.locator('#trust-add').count() == 0, 'WiFin új gép nem párosítható')
        pg.screenshot(path=os.path.join(out, 'netconn_trust.png'))
        pg.click('.wf-tabs button[data-t="wifi"]'); pg.wait_for_timeout(200)
        pg.fill('#net-host', 'taltos-plc-2')
        pg.click('#net-save'); pg.wait_for_timeout(300)
        pg.locator('.modal .btn.pri:text-is("Mentés")').last.click(); pg.wait_for_timeout(1200)
        ok('gépnév: taltos-plc-2' in pg.evaluate("() => document.body.innerText"), 'WiFi-beállítás WiFin, megbízható gépről (gépnév mentve)')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        if pg.locator('.modal').count(): pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        # firmware-frissítés WiFin, fájlból (online kártya)
        btn = pg.locator('button:visible:has-text("Firmware-frissítés hálózaton")')
        btn.first.click(); pg.wait_for_timeout(500)
        pg.set_input_files('#ota-file', binf)
        pg.check('#ota-run')
        pg.screenshot(path=os.path.join(out, 'netconn_ota.png'))
        pg.click('.modal .btn.pri:has-text("Frissítés")')
        pg.wait_for_timeout(14000)
        logt = pg.evaluate("() => document.body.innerText")
        ok('Firmware elküldve és ellenőrizve' in logt, 'OTA: a kép elküldve és ellenőrizve')
        ok('A PLC új firmware-rel fut' in logt, 'OTA után visszakapcsolódás WiFin')
        ok('CPU: RUN.' in logt, 'OTA után RUN kérésre')
        pg.screenshot(path=os.path.join(out, 'netconn_after.png'))
        # frissítés a Studio saját firmware-csomagjából (2026-12-27: az ablak a „Firmware-csomag keresése…” állapotban megállt);
        # a csomagban összefésült kép van (az alkalmazás 0x10000-nél), a szimulált lap lapkáját a teszt C6-nak mutatja
        head = bytearray(b'\xE9' + b'\xFF' * 0xFFFF); head[0x8000:0x8002] = b'\xAA\x50'   # partíciós tábla jele
        merged = bytes(head) + bytes(img)
        pkg = {'version': '9.9.9', 'rev': 'teszt', 'boards': {'esp32c6': {'chip': 'ESP32-C6', 'file': 'TaltosPLC-esp32c6.bin', 'size': len(merged), 'md5': hashlib.md5(merged).hexdigest()}}}
        pg.evaluate("""([man, bin]) => { const dec = (x) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));
          window.taltosDesktop = { readFirmware: async (n) => { window.__fwRead = n; return n === 'manifest.json' ? new TextEncoder().encode(JSON.stringify(man)) : dec(bin); } };
          const L = window.TaltosStudio.S.link, info = L.info.bind(L); L.info = async () => ({ ...(await info()), chip: 'ESP32-C6' }); }""", [pkg, base64.b64encode(merged).decode()])
        pg.wait_for_function("() => window.TaltosStudio.S.plc && window.TaltosStudio.S.plc.chip === 'ESP32-C6'", timeout=8000)
        sent = pg.evaluate("() => document.body.innerText").count('Firmware elküldve és ellenőrizve')
        pg.locator('button:visible:has-text("Firmware-frissítés hálózaton")').first.click(); pg.wait_for_timeout(700)
        inf = pg.inner_text('#ota-info')
        ok('9.9.9' in inf and 'ESP32-C6' in inf and 'csomagolva' in inf, 'OTA: a saját firmware-csomag látszik (%s)' % inf)
        pg.click('.modal .btn.pri:has-text("Frissítés")'); pg.wait_for_timeout(14000)
        ok(pg.evaluate("() => window.__fwRead") == 'TaltosPLC-esp32c6.bin', 'OTA: a lapkához tartozó kép a csomagból')
        ok(pg.evaluate("() => document.body.innerText").count('Firmware elküldve és ellenőrizve') == sent + 1, 'OTA a saját csomagból: elküldve és ellenőrizve')
        ok(pg.evaluate("() => !!window.TaltosStudio.S.link"), 'OTA a saját csomagból: visszakapcsolódás')
        pg.evaluate("() => { delete window.taltosDesktop; }")
        # beragadás (2026-12-16): a PLC nem válaszol a kérésekre → a kérések időkorláttal megszakadnak, a kapcsolat megszakadtnak
        # számít, és amint a PLC újra válaszol, a Studio magától visszakapcsolódik (oldal-újratöltés nélkül)
        pg.route('**/api/eng', lambda r: None)
        pg.wait_for_function("() => !window.TaltosStudio.S.link", timeout=40000)
        ok(True, 'nem válaszoló PLC: a kapcsolat megszakadtnak számít')
        pg.unroute('**/api/eng')
        pg.wait_for_function("() => !!window.TaltosStudio.S.link", timeout=30000)
        ok('Visszakapcsolódva a PLC-hez WiFin' in pg.evaluate("() => document.body.innerText"), 'a PLC újra válaszol → visszakapcsolódás WiFin')
        # kísérleti mód (0.29.0): új böngészőből, név, jelszó és párosítás nélkül kapcsolódás és hálózati firmware-frissítés
        pg.close()
        c2 = b.new_context(viewport={'width': 1500, 'height': 900}); pg = c2.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.request.post(base + '/__open', data='1')
        pg.goto(base + '/studio'); pg.wait_for_timeout(800)
        pg.evaluate("() => { const p = window.TPLC.createProject(); p.device.pins = []; window.TaltosStudio.loadProject(p, ''); }"); pg.wait_for_timeout(400)
        pg.click('.target button:has-text("ESP32")'); pg.wait_for_timeout(300)
        pg.click('button.tb:has-text("Hálózat")')
        pg.wait_for_selector('.net-tab tr[data-addr]', timeout=8000); pg.locator('.net-tab tr[data-addr]').first.click(); pg.wait_for_timeout(200)
        ok(pg.locator('#net-open-note').is_visible() and pg.locator('#net-pass2').is_disabled(), 'kísérleti mód: a párbeszéd jelzi, hogy nem kell jelszó')
        pg.screenshot(path=os.path.join(out, 'netconn_open.png'))
        pg.click('.modal .btn.pri:has-text("Kapcsolódás")'); pg.wait_for_timeout(1500)
        ok('VÉDELEM NÉLKÜL' in pg.locator('#status').inner_text(), 'jelszó nélkül kapcsolódva, az állapotsor figyelmeztet')
        pg.locator('text=Online eszközök').first.click(); pg.wait_for_timeout(300)
        pg.locator('button:visible:has-text("Firmware-frissítés hálózaton")').first.click(); pg.wait_for_timeout(500)
        ok(pg.locator('#ota-file').count() == 1, 'firmware-frissítés párosítás nélkül elérhető')
        pg.set_input_files('#ota-file', binf); pg.click('.modal .btn.pri:has-text("Frissítés")'); pg.wait_for_timeout(14000)
        ok('A PLC új firmware-rel fut' in pg.evaluate("() => document.body.innerText"), 'firmware-frissítés jelszó és párosítás nélkül')
        # vissza teljes védelemre ugyanitt: a kapcsolat bomlik, jelszó nélkül nincs újra belépés
        pg.evaluate('() => { window.TaltosStudio.HE.trialDialog(); }'); pg.wait_for_selector('#trial-dlg')
        pg.click('.modal .btn.pri:has-text("Vissza a teljes védelemre")'); pg.wait_for_timeout(1200)
        ok(pg.evaluate('() => !window.TaltosStudio.S.link'), 'teljes védelem hálózaton visszakapcsolva: a kapcsolat bomlik')
        connect(pg, 'mernok', '')
        ok('Hibás' in pg.locator('.modal').inner_text(), 'utána jelszó nélkül nem enged be')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        connect(pg, 'mernok', 'Titok123')
        ok(pg.evaluate('() => !!window.TaltosStudio.S.link'), 'a korábbi felhasználóval, jelszóval igen')
        b.close()
finally:
    br.kill()
    try:
        rest = br.stdout.read()
    except Exception:
        rest = ''
ok('OTA_RESTART' in rest, 'a firmware újraindult a frissítés után')
ok(not errors, 'nincs JavaScript-hiba: %s' % errors[:3])
print('\nUI WiFi-kapcsolat teszt: ' + ('minden rendben.' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
