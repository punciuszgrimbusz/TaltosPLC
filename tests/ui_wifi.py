# Online WiFi-felület a PC-n futó firmware ellen (tests/serial_bridge.js): élő állapot, módváltás (saját hálózat,
# meglévő hálózat keresésből, mindkettő), a beállítás a firmware-ben, HMI-felhasználók fül.
# Futtatás: python3 tests/ui_wifi.py [kimeneti_mappa]   (előtte: node tools/build.js és a fw_sim fordítása)
import sys, os, subprocess
import re as _re
FW_VER = _re.search(r'TPLC_FW_VERSION "([^"]+)"', open(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', 'firmware', 'TaltosPLC_Runtime', 'TaltosPLC_Runtime.ino'), encoding='utf-8').read()).group(1)
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)

FAKE_SERIAL = """
(() => {
  class BridgePort {
    getInfo() { return { usbVendorId: 0x303A, usbProductId: 0x1001 }; }
    async open() {
      if (window.__serialDown) throw new Error('A port nem érhető el');
      if (this.alive) throw Object.assign(new Error("Failed to execute 'open' on 'SerialPort': The port is already open."), { name: 'InvalidStateError' });
      this.alive = true; window.__opens = (window.__opens || 0) + 1;
      // gyors bezárás–újranyitás után az előző nyitás olvasója ne egye meg az új kapcsolat válaszait
      const gen = this.gen = (this.gen || 0) + 1;
      this.readable = new ReadableStream({ start: (c) => {
        const pump = async () => { while (this.alive && this.gen === gen) { try { const r = new Uint8Array(await (await fetch('/r')).arrayBuffer()); if (r.length) c.enqueue(r); } catch (e) { /* */ } await new Promise((ok) => setTimeout(ok, 10)); } };
        pump();
      } });
      this.writable = new WritableStream({ write: (ch) => { if (window.__serialDown) throw new Error('error writing data'); if (window.__serialMute) return; return fetch('/w', { method: 'POST', body: ch }); } });
    }
    async close() { if (this.readable && this.readable.locked || this.writable && this.writable.locked) throw new TypeError('Cannot cancel a locked stream'); this.alive = false; this.readable = null; this.writable = null; }
    get isOpen() { return !!this.alive; }
    async setSignals() { if (window.__serialHang) await new Promise(() => {}); }
  }
  const port = window.__port = new BridgePort();
  Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => port, getPorts: async () => [port], addEventListener() {} }, configurable: true });
})();
"""

br = subprocess.Popen(['node', os.path.join(here, 'serial_bridge.js')], stdout=subprocess.PIPE, text=True)
line = br.stdout.readline().strip()
port = int(line.split()[1]) if line.startswith('PORT') else None
ok(port is not None, 'teszthíd elindult (%s)' % line)
errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = b.new_page(viewport={'width': 1400, 'height': 1000})
        pg.add_init_script(FAKE_SERIAL)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto('http://127.0.0.1:%d/' % port); pg.wait_for_timeout(500)
        pg.evaluate("() => window.TaltosStudio.loadProject(window.TPLC.createProject(), '')"); pg.wait_for_timeout(200)
        pg.keyboard.press('Control+k'); pg.wait_for_timeout(1500)
        ok(pg.evaluate('() => !!window.TaltosStudio.S.link'), 'online kapcsolat a PC-s firmware-rel')
        fwv = pg.evaluate('() => window.TaltosStudio.S.plc && window.TaltosStudio.S.plc.firmware')
        ok(fwv == FW_VER, 'firmware-verzió: %s' % fwv)
        pg.click('#tree .ti:has-text("Hálózat és biztonság (online)")'); pg.wait_for_timeout(700)
        live = lambda: pg.locator('#net-live').inner_text()
        ok('WiFi kikapcsolva' in live(), 'élő állapot: WiFi kikapcsolva (alapállapot)')
        ok(pg.locator('#net-modes .wf-mode.on').inner_text() == 'Ki', 'mód: Ki')

        # saját hálózat
        pg.click('.wf-mode[data-mode="ap"]'); pg.wait_for_timeout(150)
        ok(pg.locator('#net-ssid').is_hidden() and pg.locator('#net-appass').is_visible(), 'Saját hálózat: csak az AP-mezők látszanak')
        ok(pg.locator('#net-apname').inner_text() == 'taltos-plc-1', 'a saját hálózat neve a gépnévből: %s' % pg.locator('#net-apname').inner_text())
        pg.fill('#net-appass', 'rovid'); pg.click('#net-save'); pg.wait_for_timeout(300)
        ok('legalább 8' in pg.locator('.toast').last.inner_text(), 'rövid AP-jelszó elutasítva')
        # Védelem fül (0.7.0): alapból teljes védelem, a mérnöki hozzáférés választható, alapból ki
        pg.click('#net-tab-sec'); pg.wait_for_timeout(150)
        ok(pg.locator('#net-levels .wf-mode.on').inner_text().startswith('Teljes védelem'), 'védelmi szint: alapból teljes védelem')
        ok(pg.locator('#net-eng').is_enabled() and not pg.locator('#net-eng').is_checked(), 'mérnöki hozzáférés WiFin: választható, alapból ki (fw 0.6.0)')
        pg.check('#net-eng')
        pg.click('.wf-tabs button[data-t="wifi"]'); pg.wait_for_timeout(150)
        pg.fill('#net-appass', 'tanya2026'); pg.click('#net-save'); pg.wait_for_timeout(2200)
        ok(pg.evaluate('async () => (await window.TaltosStudio.S.link.netInfo()).eng'), 'mérnöki hozzáférés bekapcsolva a firmware-ben')
        aps = ' '.join(pg.locator('#net-apstate').inner_text().split())
        ok('Saját hálózat: taltos-plc-1 · 192.168.4.1' in aps, 'élő állapot: saját hálózat fut (%s)' % pg.locator('#net-apstate').inner_text())
        ni = pg.evaluate('async () => window.TaltosStudio.S.link.netInfo()')
        ok(ni['wifi'] and ni['apAlways'] and ni['ssid'] == '' and ni['host'] == 'taltos-plc-1', 'a firmware-ben: WiFi be, saját hálózat mindig, nincs SSID')
        pg.screenshot(path=f'{out}/wifi_01_ap.png')
        # megbízható gépek (0.7.0): párosítás USB-n, a kulcs a böngészőben, a PLC csak a nevet listázza
        pg.click('#net-tab-trust'); pg.wait_for_timeout(800)
        ok('Még nincs megbízható gép' in pg.locator('#trust-list').inner_text(), 'megbízható gépek: üres lista')
        pg.fill('#trust-name', 'Tanari laptop'); pg.click('#trust-add'); pg.wait_for_timeout(1200)
        tl = pg.locator('#trust-list').inner_text()
        ok('Tanari laptop' in tl and 'ez a gép' in tl, 'párosítás USB-n: a lista ezt a gépet mutatja (%s)' % tl.replace('\n', ' | '))
        st = pg.evaluate("() => JSON.parse(localStorage.getItem('taltosplc.trust.v1') || '{}')")
        ok(len(st) == 1 and len(list(st.values())[0]['key']) == 64, 'a kulcs a böngésző tárolójában (PLC MAC szerint)')
        lst = pg.evaluate('async () => window.TaltosStudio.S.link.trustList()')
        ok(len(lst) == 1 and 'key' not in lst[0], 'a PLC a kulcsot nem adja vissza')
        pg.screenshot(path=f'{out}/wifi_01b_trust.png')
        # védelem nélküli (oktatási) mód: megerősítés után be, utána vissza teljes védelemre
        pg.click('#net-tab-sec'); pg.wait_for_timeout(150)
        pg.click('#net-levels .wf-mode[data-level="open"]'); pg.wait_for_timeout(100)
        ok('BÁRKI' in pg.locator('#net-level-info').inner_text() and pg.locator('#net-eng').is_disabled(), 'oktatási mód: figyelmeztetés, mérnöki hozzáférés vele jár')
        pg.click('#net-sec-save'); pg.wait_for_timeout(300)
        pg.click('.modal .btn.pri:has-text("Kikapcsolom a védelmet")'); pg.wait_for_timeout(2200)
        ok(pg.evaluate('async () => (await window.TaltosStudio.S.link.netInfo()).open'), 'védelem nélküli mód a firmware-ben')
        pg.screenshot(path=f'{out}/wifi_01c_open.png')
        pg.click('#net-levels .wf-mode[data-level="full"]'); pg.click('#net-sec-save'); pg.wait_for_timeout(2200)
        ok(not pg.evaluate('async () => (await window.TaltosStudio.S.link.netInfo()).open'), 'vissza teljes védelemre')
        # kísérleti mód egy gombbal (0.29.0): a WiFi, a jelszavak és a mérnöki hozzáférés megmarad
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        NI = "async () => { const n = await window.TaltosStudio.S.link.netInfo(); return [n.wifi, n.apAlways, n.apFallback, n.ssid, n.host, n.hasPass, n.hasApPass, n.eng, n.users]; }"
        was = pg.evaluate(NI)
        for want, btn in ((True, 'Kísérleti mód bekapcsolása'), (False, 'Vissza a teljes védelemre')):
            pg.evaluate('() => { window.TaltosStudio.HE.trialDialog(); }'); pg.wait_for_selector('#trial-dlg')
            pg.screenshot(path=f'{out}/wifi_01d_trial_{int(want)}.png')
            pg.click(f'.modal .btn.pri:has-text("{btn}")'); pg.wait_for_timeout(1200)
            ok(pg.evaluate('async () => (await window.TaltosStudio.S.link.netInfo()).open') is want and pg.evaluate(NI) == was, 'kísérleti mód %s, a többi beállítás változatlan' % ('be' if want else 'ki'))
            ok(('VÉDELEM NÉLKÜL' in pg.locator('#status').inner_text()) is want, 'állapotsor USB-n: %s' % ('VÉDELEM NÉLKÜL' if want else 'nincs jelzés'))
        pg.evaluate("() => { window.TaltosStudio.HE.netDialog(); }"); pg.wait_for_timeout(700)
        pg.click('.wf-tabs button[data-t="wifi"]'); pg.wait_for_timeout(150)

        # meglévő hálózat a keresésből
        pg.click('.wf-mode[data-mode="sta"]'); pg.wait_for_timeout(150)
        pg.click('#net-scan'); pg.wait_for_timeout(1200)
        nets = pg.locator('.wf-net .wf-ssid').all_inner_texts()
        ok(nets == ['Tanya-WiFi', 'Szomszed_5G', 'Vendeg'], 'keresés: erősség szerint, ismétlés és rejtett hálózat nélkül: %s' % nets)
        ok('nyílt' in pg.locator('.wf-net').nth(2).inner_text(), 'nyílt hálózat jelölve')
        pg.locator('.wf-net').first.click(); pg.wait_for_timeout(100)
        ok(pg.input_value('#net-ssid') == 'Tanya-WiFi', 'kattintásra kitölti a hálózat nevét')
        pg.screenshot(path=f'{out}/wifi_02_scan.png')
        pg.click('#net-save'); pg.wait_for_timeout(300)
        ok('jelszóval védett' in pg.locator('.toast').last.inner_text(), 'védett hálózat jelszó nélkül: figyelmeztet, nem menti')
        ok(pg.evaluate('async () => (await window.TaltosStudio.S.link.netInfo()).ssid') == '', 'a PLC-n nem változott semmi')
        ok(pg.locator('#net-ap').count() == 0 and pg.locator('#net-appass').is_hidden(), 'Meglévő hálózat: nincs 30 s-os tartalék, AP-mezők rejtve')
        pg.fill('#net-pass', 'wifijelszo')
        pg.click('#net-save'); pg.wait_for_timeout(2200)
        ni = pg.evaluate('async () => window.TaltosStudio.S.link.netInfo()')
        ok(ni['ssid'] == 'Tanya-WiFi' and ni['hasPass'] and not ni['apFallback'] and not ni['apAlways'] and ni['hasApPass'], 'a firmware-ben: Tanya-WiFi, saját hálózat ki, az AP-jelszó megmaradt')
        ok('Kapcsolódás ide: Tanya-WiFi' in live(), 'élő állapot: kapcsolódás')

        # mindkettő
        pg.click('.wf-mode[data-mode="both"]'); pg.wait_for_timeout(150)
        ok(pg.locator('#net-ssid').is_visible() and pg.locator('#net-appass').is_visible(), 'Mindkettő: mindkét rész látszik')
        pg.click('#net-save'); pg.wait_for_timeout(2200)
        ni = pg.evaluate('async () => window.TaltosStudio.S.link.netInfo()')
        ok(ni['ssid'] == 'Tanya-WiFi' and ni['apAlways'] and ni['hasPass'], 'a firmware-ben: hálózat + saját hálózat mindig (jelszó megmaradt)')

        # ki
        pg.click('.wf-mode[data-mode="off"]'); pg.click('#net-save'); pg.wait_for_timeout(2200)
        ok('WiFi kikapcsolva' in live(), 'kikapcsolás')
        ni = pg.evaluate('async () => window.TaltosStudio.S.link.netInfo()')
        ok(not ni['wifi'] and ni['ssid'] == 'Tanya-WiFi' and ni['hasPass'] and ni['hasApPass'], 'kikapcsolva is megmarad a hálózat neve és a jelszó')
        ok('null' not in live() and '00:00:00:00:00:00' not in live(), 'az élő állapotban nincs „null” sor és üres MAC')

        # felhasználók fül
        pg.click('#net-tab-users'); pg.wait_for_timeout(150)
        pg.locator('.net-urow input[type=password]').first.fill('Titok123'); pg.click('#net-users-save'); pg.wait_for_timeout(2000)
        ok('felhasználók: 1' in live(), 'felhasználó mentve, az élő állapot mutatja')
        pg.screenshot(path=f'{out}/wifi_03_users.png')
        pg.click('.modal .btn:has-text("Bezárás")'); pg.wait_for_timeout(200)

        # diagnosztikai napló: a Studio gyűjti, fájlba menthető
        pg.evaluate("() => { window.TaltosStudio.S.insp = 'diag'; window.TaltosStudio.renderAll(true); }"); pg.wait_for_timeout(3500)
        sec = pg.locator('#dg-sec').inner_text()
        ok('Diagnosztikai napló' in sec and 'Indulás' in sec, 'diagnosztikai napló a panelen: %s' % sec.replace('\n', ' | ')[:160])
        pg.screenshot(path=f'{out}/wifi_04_diag.png')
        with pg.expect_download() as dl:
            pg.click('#dg-save')
        path = dl.value.path()
        import json
        d = json.load(open(path, encoding='utf-8'))
        texts = [e.get('szoveg') or e.get('text') for e in d['esemenyek']]
        ok(d['tipus'] == 'TaltosPLC diagnosztikai napló' and d['plc']['firmware'] == FW_VER, 'diagnosztikai fájl: fejléc, PLC-adatok')
        ok(any(t and t.startswith('Indulás') for t in texts), 'indulás-esemény a fájlban')
        ok(len(d['mintak']) >= 2 and len(d['mintakOszlopai']) == len(d['mintak'][0]), 'Studio-minták a fájlban (%d)' % len(d['mintak']))
        ok(d['eszkoz']['nev'] == 'PLC_1' and len(d['studioNaplo']) > 0, 'eszközadatok és Studio-napló a fájlban')
        ok(dl.value.suggested_filename.startswith('TaltosPLC-diag-PLC_1-'), 'fájlnév: %s' % dl.value.suggested_filename)
        ok('Utolsó indulás oka' in pg.locator('#insp').inner_text() and d.get('inditasOka'), 'indulás oka a panelen és a fájlban: %s' % d.get('inditasOka'))

        # megszakadt USB-kapcsolat (pl. a PLC újraindult): a Studio nem mutat elavult RUN-t, és magától visszakapcsolódik
        pg.evaluate('() => { window.__serialDown = true; }'); pg.wait_for_timeout(2500)
        ok(not pg.evaluate('() => !!window.TaltosStudio.S.link') and pg.evaluate('() => window.TaltosStudio.S.plc') is None, 'írási hiba → a kapcsolat megszakadtnak jelölve, nincs elavult állapot')
        pg.evaluate('() => { window.__serialDown = false; }'); pg.wait_for_timeout(6000)
        ok(pg.evaluate('() => !!window.TaltosStudio.S.link'), 'a port visszatérése után magától visszakapcsolódott')
        logt = pg.evaluate("() => window.TaltosStudio.S.log.map((l) => l.msg).join(' | ')")
        ok('Visszakapcsolódva a PLC-hez' in logt and 'Utolsó indulás oka' in logt, 'napló: visszakapcsolódás és az indulás oka')

        # a lap néma (nem válaszol), de a port megnyílik: a háttérbeli visszakapcsolódás közben a kézi kapcsolódásnak is mennie kell
        # (2026-12-27: „The port is already open”, csak a Studio újraindítása segített)
        errs = lambda: pg.evaluate("() => window.__toasts.join(' | ')")
        pg.evaluate("""() => { window.__toasts = []; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { if (n.classList && n.classList.contains('toast')) window.__toasts.push(n.innerText); }))).observe(document.body, { childList: true, subtree: true }); }""")
        for flag, name in (('__serialMute', 'néma lap'), ('__serialHang', 'beragadt DTR/RTS-vezérlés')):
            pg.evaluate("(f) => { window.__serialMute = true; window[f] = true; window.__o = window.__opens; }", flag)
            pg.wait_for_function('() => !window.TaltosStudio.S.link', timeout=20000)
            pg.wait_for_function('() => window.__opens > window.__o && window.__port.isOpen', timeout=20000)
            pg.wait_for_timeout(300)
            pg.evaluate("() => { window.__serialMute = false; window.__serialHang = false; }")
            pg.keyboard.press('Control+k')
            try: pg.wait_for_function('() => !!window.TaltosStudio.S.link', timeout=9000); up = True
            except Exception: up = False
            ok(up and 'already open' not in errs(), name + ': a kézi kapcsolódás átveszi a portot a háttérbeli próbálkozástól (%s)' % errs())
            pg.wait_for_timeout(800)
            ok(pg.evaluate('() => !!window.TaltosStudio.S.link'), name + ': a kapcsolat él marad')
        b.close()
finally:
    br.kill()
ok(not errors, 'JS-hibák: %s' % (errors or 'nincs'))
print('\n' + ('MINDEN RENDBEN' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
