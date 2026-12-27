# Két azonos gyártójú lap (pl. C6C és S3) egyszerre USB-n: a Studio csak a kiválasztott lapra kapcsolódhat (2026-12-27: a C6C
# nem válaszolt, és a Studio magától az S3-ra kapcsolódott). Kézi kapcsolódás, visszakapcsolódás, firmware-telepítés után.
# Futtatás: python3 tests/ui_twoboards.py [kimeneti_mappa]   (előtte: node tools/build.js és a fw_sim fordítása)
import sys, os, subprocess
from playwright.sync_api import sync_playwright

out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
os.makedirs(out, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))
fails = []
def ok(c, m):
    print(('  ok  ' if c else '  HIBA ') + m)
    if not c: fails.append(m)

# __ports = amit a böngésző listáz; __pick = amit a felhasználó választ. id: '' az első, '2' a második lap (serial_bridge.js --two)
FAKE_SERIAL = """
(() => {
  class BridgePort {
    constructor(id, mac) { this.id = id; this.mac = mac; this.opens = 0; this.gone = false; this.mute = false; }
    getInfo() { return { usbVendorId: 0x303A, usbProductId: 0x1001 }; }
    async open() {
      if (this.gone) throw new Error('Failed to open serial port.');
      this.alive = true; this.opens++;
      this.readable = new ReadableStream({ start: (c) => {
        const pump = async () => { while (this.alive) { try { const r = new Uint8Array(await (await fetch('/r' + this.id)).arrayBuffer()); if (r.length && this.alive) c.enqueue(r); } catch (e) { /* */ } await new Promise((ok) => setTimeout(ok, 10)); } };
        pump();
      } });
      this.writable = new WritableStream({ write: (ch) => { if (this.gone) throw new Error('error writing data'); if (this.mute) return; return fetch('/w' + this.id, { method: 'POST', body: ch }); } });
    }
    async close() { this.alive = false; this.readable = null; this.writable = null; }
    async setSignals(s) { if (s && s.requestToSend) this.resets = (this.resets || 0) + 1; if (this.onReset) { const f = this.onReset; this.onReset = null; f(); } }
  }
  window.__mk = (id, mac) => new BridgePort(id, mac);
  window.__reset = () => { (window.__ports || []).forEach((p) => { p.gone = true; }); window.A = window.__mk('', 'aa:aa'); window.B = window.__mk('2', 'bb:bb'); window.__ports = [window.B, window.A]; window.__pick = window.A; };
  window.__unplug = (p) => { p.gone = true; window.__ports = window.__ports.filter((x) => x !== p); };
  window.__reset();
  Object.defineProperty(navigator, 'serial', { value: { requestPort: async () => window.__pick, getPorts: async () => window.__ports.slice(), addEventListener() {} }, configurable: true });
})();
"""
# a két PC-s firmware MAC-je azonos, ezért a laponkénti MAC-et a port adja
FAKE_MAC = """() => { const L = window.TPLC_LINK, o = L.openWebSerial;
  L.openWebSerial = async (p, ...a) => { const l = await o(p, ...a), n = l.netInfo.bind(l); l.netInfo = async () => Object.assign(await n(), { mac: p.mac }); return l; }; }"""

br = subprocess.Popen(['node', os.path.join(here, 'serial_bridge.js'), '--two'], stdout=subprocess.PIPE, text=True)
port = int(br.stdout.readline().split()[1])
errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        def page():
            pg = b.new_page(viewport={'width': 1400, 'height': 1000})
            pg.add_init_script(FAKE_SERIAL)
            pg.on('pageerror', lambda e: errors.append(str(e)))
            pg.goto('http://127.0.0.1:%d/' % port); pg.wait_for_timeout(400)
            pg.evaluate(FAKE_MAC)
            pg.evaluate("() => window.TaltosStudio.loadProject(window.TPLC.createProject(), '')"); pg.wait_for_timeout(200)
            return pg
        linked = lambda: pg.evaluate('() => !!window.TaltosStudio.S.link')
        on = lambda name: pg.evaluate("(n) => !!window.TaltosStudio.S.link && window.TaltosStudio.S.port === window[n]", name)
        logt = lambda: pg.evaluate("() => window.TaltosStudio.S.log.map((l) => l.msg).join(' | ')")
        opens = lambda n: pg.evaluate('(n) => window[n].opens', n)
        def wait(js, ms):
            try: pg.wait_for_function(js, timeout=ms); return True
            except Exception: return False
        settled = "() => !!window.TaltosStudio.S.link || /nem válaszol|eltűnt/.test((document.querySelector('.modal') || {}).innerText || '')"

        def restart():  # a néma lapot a Studio csak kérésre indítja újra
            ok(wait("() => /nem válaszol/.test((document.querySelector('.modal') || {}).innerText || '')", 45000), 'néma lap: hibaablak, újraindítás nélkül')
            ok(pg.evaluate("() => window.__pick.resets || 0") == 0, 'a Studio magától nem indította újra a lapot')
            pg.click('.modal button:has-text("A lap újraindítása")')
            wait("() => !document.querySelector('.modal')", 3000)

        # --- kézi kapcsolódás ---
        for vanish in (False, True):
            pg = page()
            nm = 'a választott lap néma' + (' és az újraindításkor eltűnik' if vanish else '')
            pg.evaluate('(v) => { A.mute = true; if (v) A.onReset = () => __unplug(A); }', vanish)
            pg.keyboard.press('Control+k'); restart()
            wait(settled, 45000)
            ok(not linked() and opens('B') == 0, nm + ': a másik lapra nem kapcsolódik (B megnyitva: %d)' % opens('B'))
            ok(pg.locator('.modal').count() == 1 and 'másik lapra nem' in pg.locator('.modal').inner_text().lower(), nm + ': hibaablak')
            if vanish: pg.screenshot(path=out + '/twoboards_error.png')
            pg.close()

        pg = page()
        pg.evaluate("() => { A.mute = true; A.onReset = () => { __unplug(A); setTimeout(() => { window.A2 = __mk('', 'aa:aa'); __ports.push(A2); }, 2500); }; }")
        pg.keyboard.press('Control+k'); restart()
        wait(settled, 45000)
        ok(on('A2') and opens('B') == 0, 'az újraindítás után új portként visszatérő választott lapra kapcsolódik')
        ok('ESP32' in pg.locator('#status').inner_text() or 'SIM' in pg.locator('#status').inner_text(), 'az állapotsor mutatja a lapkát')

        # --- visszakapcsolódás ---
        pg.evaluate('() => __unplug(A2)')
        wait('() => !window.TaltosStudio.S.link', 9000); pg.wait_for_timeout(8000)
        ok(not linked() and opens('B') == 0, 'kihúzott lap: a visszakapcsolódás nem nyúl a másik laphoz (B megnyitva: %d)' % opens('B'))
        # a másik lap is újra megjelenik (új portként): a MAC-cím alapján kiderül, hogy nem az
        pg.evaluate("() => { __unplug(B); window.B2 = __mk('2', 'bb:bb'); __ports.push(B2); }"); pg.wait_for_timeout(9000)
        ok(not linked() and 'másik lap' in logt(), 'új portként megjelenő másik lap: elutasítva')
        ok(opens('B2') == 1, 'az elutasított lapot nem nyitja meg újra (%d)' % opens('B2'))
        pg.evaluate("() => { window.A3 = __mk('', 'aa:aa'); __ports.push(A3); }")
        ok(wait('() => !!window.TaltosStudio.S.link', 12000) and on('A3'), 'a visszadugott eredeti lapra visszakapcsolódik')
        # közben másik lapot választ a felhasználó: a háttér a régit már nem keresi
        pg.evaluate('() => { __unplug(A3); }'); wait('() => !window.TaltosStudio.S.link', 9000)
        pg.evaluate('() => { B2.mute = true; __pick = B2; }'); pg.keyboard.press('Control+k'); wait(settled, 45000)
        pg.evaluate("() => { window.A4 = __mk('', 'aa:aa'); __ports.push(A4); }"); pg.wait_for_timeout(6000)
        ok(not linked() and opens('A4') == 0, 'másik lap kézi választása után a régi lapra már nem kapcsolódik vissza')
        pg.close()

        # --- laponként külön diagnosztikai napló ---
        import json
        pg = page()
        def diag():
            pg.evaluate("() => { window.TaltosStudio.S.insp = 'diag'; window.TaltosStudio.renderAll(true); }"); pg.wait_for_timeout(3500)
            with pg.expect_download() as dl: pg.click('#dg-save')
            return json.load(open(dl.value.path(), encoding='utf-8'))
        pg.keyboard.press('Control+k'); wait(settled, 9000); da = diag()
        pg.evaluate('() => { __unplug(A); __pick = B; }'); wait('() => !window.TaltosStudio.S.link', 9000)
        pg.keyboard.press('Control+k'); wait("() => window.TaltosStudio.S.port === B && !!window.TaltosStudio.S.link", 15000); db = diag()
        boots = lambda d: sum(1 for e in d['esemenyek'] if (e.get('szoveg') or '').startswith('Indulás'))
        ok(da['lap'] != db['lap'] and da['lap'] and db['lap'], 'a fájl megnevezi a lapot: %s / %s' % (da['lap'], db['lap']))
        ok(boots(da) == 1 and boots(db) == 1, 'a két lap eseményei nem keverednek (%d / %d indulás)' % (boots(da), boots(db)))
        pg.close()

        # --- firmware-telepítés után ---
        pg = page()
        pg.evaluate("() => { window.TPLC_FLASH.flashWebSerial = async () => { __unplug(A); setTimeout(() => { window.A2 = __mk('', 'aa:aa'); __ports.push(A2); }, 4000); return { chip: 'ESP32-C6' }; }; window.TaltosStudio.firmwareHelp && 0; }")
        pg.click('.menu:has-text("PLC") >> nth=0'); pg.click('.menu .drop >> text=Firmware telepítése')
        pg.wait_for_timeout(600)
        pg.locator('.modal input[type=file]').first.set_input_files({'name': 'x.bin', 'mimeType': 'application/octet-stream', 'buffer': b'\xe9' + bytes(5000) + b'\x01'})
        pg.wait_for_timeout(200)
        pg.locator('.modal select').first.evaluate("(s) => { s.value = '@file'; }")
        pg.click('.modal button:has-text("Telepítés")')
        pg.locator('.modal button:has-text("Kapcsolódás most")').click(timeout=5000)
        wait(settled, 30000)
        ok(on('A2') and opens('B') == 0, 'firmware-telepítés után a frissített lapra kapcsolódik')
        pg.close()

        # --- nem a projekthez való lapka: csak rákérdezés után ---
        for go in (False, True):
            pg = page()
            pg.evaluate("() => { const P = window.TPLC.PROFILES; window.TaltosStudio.S.project.device.profile = Object.keys(P).find((k) => P[k].chip === 'ESP32-S3'); }")
            pg.keyboard.press('Control+k')
            q = wait("() => /Nem ez a lap/.test((document.querySelector('.modal') || {}).innerText || '')", 9000)
            ok(q and not linked(), 'eltérő lapka: kapcsolódás előtt rákérdez')
            if go: pg.screenshot(path=out + '/twoboards_chip.png')
            pg.click('.modal button:has-text("%s")' % ('Kapcsolódás így is' if go else 'Mégse')); pg.wait_for_timeout(500)
            ok(linked() == go, 'eltérő lapka: ' + ('kérésre kapcsolódik' if go else 'Mégse → nincs kapcsolat'))
            pg.close()
        b.close()
finally:
    br.terminate()
ok(not errors, 'JS-hibák: %s' % (errors or 'nincs'))
print('\n' + ('MINDEN RENDBEN' if not fails else '%d HIBA' % len(fails)))
sys.exit(1 if fails else 0)
